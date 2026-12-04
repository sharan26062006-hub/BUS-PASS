import crypto from 'node:crypto';
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { otpVerifications, passengerProfiles, users } from '../../db/schema.ts';
import { adminAuth } from '../../lib/firebase-admin.ts';
import {
  requireAuth,
  type AuthRequest,
  signAuthToken,
  upsertFirebaseUser,
} from '../middleware/auth.ts';
import { sendOtpEmail } from '../services/emailService.ts';
import { ensureSeeded } from '../services/seedService.ts';

const router = Router();

const registerSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Full name is required').max(100),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit Indian mobile number'),
    email: z.string().trim().email('Enter a valid email address'),
    password: z.string().min(6, 'Password must be at least 6 characters').max(100),
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

function generateOtpCode(): string {
  return String(crypto.randomInt(100000, 999999));
}

function isHttpsRequest(req?: any): boolean {
  if (!req) return process.env.NODE_ENV === 'production';
  const proto = String(req.headers?.['x-forwarded-proto'] || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  return Boolean(req.secure || proto === 'https' || process.env.NODE_ENV === 'production');
}

function setAuthCookie(res: any, token: string, req?: any) {
  const secure = isHttpsRequest(req);
  res.cookie('tn_token', token, {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    partitioned: secure,
    maxAge: 7 * 24 * 60 * 60 * 1000,
  } as any);
}

function clearAuthCookie(res: any, req?: any) {
  const secure = isHttpsRequest(req);
  res.clearCookie('tn_token', {
    httpOnly: true,
    sameSite: secure ? 'none' : 'lax',
    secure,
    partitioned: secure,
  } as any);
}

router.post('/register', async (req, res) => {
  try {
    await ensureSeeded();
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing.length > 0 && existing[0].isVerified) {
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    const adminEmails = (process.env.ADMIN_EMAILS || 'admin@tndigitalpass.gov.in')
      .split(',')
      .map((s) => s.trim().toLowerCase());
    const role = adminEmails.includes(email) ? 'ADMIN' : 'USER';

    if (existing.length > 0) {
      await db
        .update(users)
        .set({
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          passwordHash,
          updatedAt: new Date(),
        })
        .where(eq(users.id, existing[0].id));
    } else {
      const [created] = await db
        .insert(users)
        .values({
          uid: `local_${crypto.randomUUID()}`,
          fullName: parsed.data.fullName,
          email,
          phone: parsed.data.phone,
          passwordHash,
          role,
          isVerified: false,
          rewardPoints: 50,
        })
        .returning();

      await db.insert(passengerProfiles).values({ userId: created.id }).onConflictDoNothing();
    }

    const otpCode = generateOtpCode();
    const otpHash = await bcrypt.hash(otpCode, 10);
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await db.insert(otpVerifications).values({
      email,
      purpose: 'REGISTER_VERIFY',
      otpHash,
      expiresAt,
    });

    const dispatch = await sendOtpEmail(email, otpCode, 'REGISTER_VERIFY');

    return res.status(201).json({
      message: dispatch.deliveredViaSmtp
        ? 'Verification OTP sent to your email.'
        : 'Account created. SMTP is not configured in environment; use the verification code shown below.',
      email,
      smtpConfigured: dispatch.smtpConfigured,
      previewOtp: dispatch.previewCode,
    });
  } catch (error) {
    console.error('Register error:', error);
    return res.status(500).json({ error: 'Registration failed. Please try again.' });
  }
});

router.post('/verify-otp', async (req, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      email: z.string().trim().email(),
      otp: z.string().trim().length(6, 'Enter the 6-digit OTP'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid OTP input' });
    }

    const email = parsed.data.email.toLowerCase();
    const records = await db
      .select()
      .from(otpVerifications)
      .where(
        and(
          eq(otpVerifications.email, email),
          eq(otpVerifications.purpose, 'REGISTER_VERIFY'),
          eq(otpVerifications.used, false)
        )
      )
      .orderBy(desc(otpVerifications.createdAt))
      .limit(1);

    if (records.length === 0) {
      return res.status(400).json({ error: 'No active OTP found. Request a new code.' });
    }

    const otpRecord = records[0];
    if (otpRecord.expiresAt.getTime() < Date.now()) {
      return res.status(400).json({ error: 'OTP has expired. Please request a new code.' });
    }
    if (otpRecord.attempts >= 5) {
      return res.status(429).json({ error: 'Too many invalid attempts. Request a new OTP.' });
    }

    const match = await bcrypt.compare(parsed.data.otp, otpRecord.otpHash);
    if (!match) {
      await db
        .update(otpVerifications)
        .set({ attempts: otpRecord.attempts + 1 })
        .where(eq(otpVerifications.id, otpRecord.id));
      return res.status(400).json({ error: 'Incorrect verification OTP.' });
    }

    await db
      .update(otpVerifications)
      .set({ used: true })
      .where(eq(otpVerifications.id, otpRecord.id));

    const [verifiedUser] = await db
      .update(users)
      .set({ isVerified: true, updatedAt: new Date() })
      .where(eq(users.email, email))
      .returning();

    if (!verifiedUser) {
      return res.status(404).json({ error: 'User account not found.' });
    }

    const token = signAuthToken({
      id: verifiedUser.id,
      uid: verifiedUser.uid,
      email: verifiedUser.email,
      role: verifiedUser.role,
    });
    setAuthCookie(res, token, req);

    return res.json({
      message: 'Email verified successfully.',
      token,
      user: {
        id: verifiedUser.id,
        uid: verifiedUser.uid,
        fullName: verifiedUser.fullName,
        email: verifiedUser.email,
        phone: verifiedUser.phone,
        role: verifiedUser.role,
        isVerified: verifiedUser.isVerified,
        avatarUrl: verifiedUser.avatarUrl,
        rewardPoints: verifiedUser.rewardPoints,
      },
    });
  } catch (error) {
    console.error('Verify OTP error:', error);
    return res.status(500).json({ error: 'Failed to verify OTP.' });
  }
});

router.post('/resend-otp', async (req, res) => {
  try {
    const schema = z.object({
      email: z.string().trim().email(),
      purpose: z.enum(['REGISTER_VERIFY', 'RESET_PASSWORD']).default('REGISTER_VERIFY'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid email is required.' });
    }

    const email = parsed.data.email.toLowerCase();
    const existing = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (existing.length === 0) {
      return res.status(404).json({ error: 'No account registered with this email.' });
    }

    const otpCode = generateOtpCode();
    const otpHash = await bcrypt.hash(otpCode, 10);
    await db.insert(otpVerifications).values({
      email,
      purpose: parsed.data.purpose,
      otpHash,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    const dispatch = await sendOtpEmail(email, otpCode, parsed.data.purpose);
    return res.json({
      message: dispatch.deliveredViaSmtp
        ? 'A new OTP has been sent to your email.'
        : 'New OTP generated (SMTP not configured in environment).',
      smtpConfigured: dispatch.smtpConfigured,
      previewOtp: dispatch.previewCode,
    });
  } catch (error) {
    console.error('Resend OTP error:', error);
    return res.status(500).json({ error: 'Could not resend OTP.' });
  }
});

router.post('/login', async (req, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      email: z.string().trim().email(),
      password: z.string().min(1),
      portal: z.enum(['USER', 'ADMIN']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Valid email and password are required.' });
    }

    const email = parsed.data.email.toLowerCase();
    const found = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (found.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    const user = found[0];
    if (!user.passwordHash) {
      return res.status(400).json({
        error:
          'This email is registered with Google Sign-In. Click "Continue with Google" above, or use "Forgot password?" to set an email password.',
        googleAccountOnly: true,
      });
    }

    const validPassword = await bcrypt.compare(parsed.data.password, user.passwordHash);
    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        error: 'Email verification pending. Please verify your OTP.',
        requiresVerification: true,
        email: user.email,
      });
    }

    if (parsed.data.portal === 'ADMIN' && user.role !== 'ADMIN') {
      return res.status(403).json({ error: 'This portal is restricted to Transit Administrators.' });
    }

    await db.insert(passengerProfiles).values({ userId: user.id }).onConflictDoNothing();

    const token = signAuthToken({
      id: user.id,
      uid: user.uid,
      email: user.email,
      role: user.role,
    });
    setAuthCookie(res, token, req);

    const profiles = await db
      .select()
      .from(passengerProfiles)
      .where(eq(passengerProfiles.userId, user.id))
      .limit(1);

    return res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        fullName: user.fullName,
        email: user.email,
        phone: user.phone,
        role: user.role,
        isVerified: user.isVerified,
        avatarUrl: user.avatarUrl,
        rewardPoints: user.rewardPoints,
      },
      profile: profiles[0] || null,
    });
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Sign in failed. Please try again.' });
  }
});

router.post('/google', async (req, res) => {
  try {
    await ensureSeeded();
    const schema = z.object({
      idToken: z.string().min(20, 'Google ID token is required.'),
      portal: z.enum(['USER', 'ADMIN']).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Google login request.' });
    }

    let decodedFirebase;
    try {
      decodedFirebase = await adminAuth.verifyIdToken(parsed.data.idToken);
    } catch (verifyErr) {
      console.error(
        'Google ID token verification error:',
        verifyErr instanceof Error ? verifyErr.message : String(verifyErr)
      );
      return res.status(401).json({
        error: 'Google authentication token could not be verified. Please sign in with Google again.',
      });
    }

    const authUser = await upsertFirebaseUser({
      uid: decodedFirebase.uid,
      email: decodedFirebase.email,
      name: decodedFirebase.name,
      picture: decodedFirebase.picture,
    });

    if (parsed.data.portal === 'ADMIN' && authUser.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Your Google account has Passenger privileges only. Administrator access is required.',
      });
    }

    const token = signAuthToken({
      id: authUser.id,
      uid: authUser.uid,
      email: authUser.email,
      role: authUser.role,
    });
    setAuthCookie(res, token, req);

    const profiles = await db
      .select()
      .from(passengerProfiles)
      .where(eq(passengerProfiles.userId, authUser.id))
      .limit(1);

    return res.json({
      token,
      user: authUser,
      profile: profiles[0] || null,
    });
  } catch (error) {
    console.error('Google auth exchange error:', error);
    return res.status(500).json({ error: 'Failed to complete Google sign-in session. Please try again.' });
  }
});

router.post('/forgot-password', async (req, res) => {
  try {
    const schema = z.object({ email: z.string().trim().email() });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Enter a valid email address.' });
    }

    const email = parsed.data.email.toLowerCase();
    const found = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (found.length === 0) {
      return res.status(404).json({ error: 'No account found with that email address.' });
    }

    const otpCode = generateOtpCode();
    const otpHash = await bcrypt.hash(otpCode, 10);
    await db.insert(otpVerifications).values({
      email,
      purpose: 'RESET_PASSWORD',
      otpHash,
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    const dispatch = await sendOtpEmail(email, otpCode, 'RESET_PASSWORD');
    return res.json({
      message: dispatch.deliveredViaSmtp
        ? 'Password reset OTP sent to your email.'
        : 'Password reset OTP generated (SMTP not configured in environment).',
      smtpConfigured: dispatch.smtpConfigured,
      previewOtp: dispatch.previewCode,
    });
  } catch (error) {
    console.error('Forgot password error:', error);
    return res.status(500).json({ error: 'Could not process password reset request.' });
  }
});

router.post('/reset-password', async (req, res) => {
  try {
    const schema = z
      .object({
        email: z.string().trim().email(),
        otp: z.string().trim().length(6),
        newPassword: z.string().min(6),
        confirmPassword: z.string(),
      })
      .refine((d) => d.newPassword === d.confirmPassword, {
        message: 'Passwords do not match',
        path: ['confirmPassword'],
      });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request' });
    }

    const email = parsed.data.email.toLowerCase();
    const records = await db
      .select()
      .from(otpVerifications)
      .where(
        and(
          eq(otpVerifications.email, email),
          eq(otpVerifications.purpose, 'RESET_PASSWORD'),
          eq(otpVerifications.used, false)
        )
      )
      .orderBy(desc(otpVerifications.createdAt))
      .limit(1);

    if (records.length === 0) {
      return res.status(400).json({ error: 'No active reset OTP found.' });
    }

    const otpRecord = records[0];
    if (otpRecord.expiresAt.getTime() < Date.now()) {
      return res.status(400).json({ error: 'Reset OTP has expired.' });
    }
    if (otpRecord.attempts >= 5) {
      return res.status(429).json({ error: 'Too many invalid attempts.' });
    }

    const match = await bcrypt.compare(parsed.data.otp, otpRecord.otpHash);
    if (!match) {
      await db
        .update(otpVerifications)
        .set({ attempts: otpRecord.attempts + 1 })
        .where(eq(otpVerifications.id, otpRecord.id));
      return res.status(400).json({ error: 'Incorrect reset OTP.' });
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await db
      .update(otpVerifications)
      .set({ used: true })
      .where(eq(otpVerifications.id, otpRecord.id));

    await db
      .update(users)
      .set({ passwordHash, isVerified: true, updatedAt: new Date() })
      .where(eq(users.email, email));

    return res.json({ message: 'Password updated successfully. You may now sign in.' });
  } catch (error) {
    console.error('Reset password error:', error);
    return res.status(500).json({ error: 'Failed to reset password.' });
  }
});

router.get('/me', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.authUser!.id;
    const profiles = await db
      .select()
      .from(passengerProfiles)
      .where(eq(passengerProfiles.userId, userId))
      .limit(1);

    return res.json({
      user: req.authUser,
      profile: profiles[0] || null,
    });
  } catch (error) {
    console.error('Fetch me error:', error);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
});

router.post('/logout', (req, res) => {
  clearAuthCookie(res, req);
  return res.json({ message: 'Logged out.' });
});

export default router;
