import type { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../../lib/firebase-admin.ts';
import { db } from '../../db/index.ts';
import { passengerProfiles, users } from '../../db/schema.ts';

const JWT_SECRET = process.env.JWT_SECRET || 'tn-digital-pass-local-jwt-signing-key-2026';

export interface AuthUserRecord {
  id: number;
  uid: string;
  fullName: string;
  email: string;
  phone: string | null;
  role: string;
  isVerified: boolean;
  avatarUrl: string | null;
  rewardPoints: number;
}

export interface AuthRequest extends Request {
  authUser?: AuthUserRecord;
}

interface LocalJwtPayload {
  type: 'tn_local';
  userId: number;
  uid: string;
  email: string;
  role: string;
}

export function signAuthToken(user: { id: number; uid: string; email: string; role: string }): string {
  return jwt.sign(
    {
      type: 'tn_local',
      userId: user.id,
      uid: user.uid,
      email: user.email,
      role: user.role,
    },
    JWT_SECRET,
    { expiresIn: '7d' }
  );
}

function getAdminEmails(): Set<string> {
  const raw = process.env.ADMIN_EMAILS || 'admin@tndigitalpass.gov.in';
  return new Set(
    raw
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
}

function toAuthUserRecord(u: typeof users.$inferSelect): AuthUserRecord {
  return {
    id: u.id,
    uid: u.uid,
    fullName: u.fullName,
    email: u.email,
    phone: u.phone,
    role: u.role,
    isVerified: u.isVerified,
    avatarUrl: u.avatarUrl,
    rewardPoints: u.rewardPoints,
  };
}

export async function upsertFirebaseUser(decoded: {
  uid: string;
  email?: string;
  name?: string;
  picture?: string;
}): Promise<AuthUserRecord> {
  const email = (decoded.email || `${decoded.uid}@firebase.local`).trim().toLowerCase();
  const isAdminEmail = getAdminEmails().has(email);

  const existingByUid = await db.select().from(users).where(eq(users.uid, decoded.uid)).limit(1);
  if (existingByUid.length > 0) {
    let u = existingByUid[0];
    const shouldPromote = isAdminEmail && u.role !== 'ADMIN';
    const shouldFillAvatar = !u.avatarUrl && Boolean(decoded.picture);
    if (shouldPromote || shouldFillAvatar || !u.isVerified) {
      const [updated] = await db
        .update(users)
        .set({
          ...(shouldPromote ? { role: 'ADMIN' } : {}),
          ...(shouldFillAvatar ? { avatarUrl: decoded.picture || null } : {}),
          isVerified: true,
          updatedAt: new Date(),
        })
        .where(eq(users.id, u.id))
        .returning();
      if (updated) u = updated;
    }
    await db.insert(passengerProfiles).values({ userId: u.id }).onConflictDoNothing();
    return toAuthUserRecord(u);
  }

  const existingByEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
  if (existingByEmail.length > 0) {
    const [updated] = await db
      .update(users)
      .set({
        uid: decoded.uid,
        role: isAdminEmail ? 'ADMIN' : existingByEmail[0].role,
        isVerified: true,
        avatarUrl: existingByEmail[0].avatarUrl || decoded.picture || null,
        updatedAt: new Date(),
      })
      .where(eq(users.id, existingByEmail[0].id))
      .returning();

    await db.insert(passengerProfiles).values({ userId: updated.id }).onConflictDoNothing();
    return toAuthUserRecord(updated);
  }

  try {
    const [created] = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        fullName: decoded.name?.trim() || email.split('@')[0] || 'Commuter',
        email,
        role: isAdminEmail ? 'ADMIN' : 'USER',
        isVerified: true,
        avatarUrl: decoded.picture || null,
        rewardPoints: 50,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          isVerified: true,
          updatedAt: new Date(),
        },
      })
      .returning();

    await db.insert(passengerProfiles).values({ userId: created.id }).onConflictDoNothing();
    return toAuthUserRecord(created);
  } catch (err) {
    // Handle concurrent first-time login conflict on unique email
    const retryByEmail = await db.select().from(users).where(eq(users.email, email)).limit(1);
    if (retryByEmail.length > 0) {
      await db.insert(passengerProfiles).values({ userId: retryByEmail[0].id }).onConflictDoNothing();
      return toAuthUserRecord(retryByEmail[0]);
    }
    throw err;
  }
}

export async function resolveAuthFromToken(token: string): Promise<AuthUserRecord | null> {
  if (!token) return null;

  try {
    const decodedLocal = jwt.verify(token, JWT_SECRET) as LocalJwtPayload;
    if (decodedLocal && decodedLocal.type === 'tn_local') {
      const found = await db.select().from(users).where(eq(users.id, decodedLocal.userId)).limit(1);
      if (found.length === 0) return null;
      return toAuthUserRecord(found[0]);
    }
  } catch {
    // Not a local JWT, try Firebase ID token
  }

  try {
    const decodedFirebase = await adminAuth.verifyIdToken(token);
    return await upsertFirebaseUser({
      uid: decodedFirebase.uid,
      email: decodedFirebase.email,
      name: decodedFirebase.name,
      picture: decodedFirebase.picture,
    });
  } catch (error) {
    console.warn(
      'Token verification failed:',
      error instanceof Error ? error.message : String(error)
    );
    return null;
  }
}

export const requireAuth = async (req: AuthRequest, res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookieToken = typeof req.cookies?.tn_token === 'string' ? req.cookies.tn_token : '';
  const token = bearerToken || cookieToken;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  try {
    const authUser = await resolveAuthFromToken(token);
    if (!authUser) {
      return res.status(401).json({ error: 'Invalid or expired session token.' });
    }
    req.authUser = authUser;
    return next();
  } catch (error) {
    console.error('Authentication middleware error:', error);
    return res.status(401).json({ error: 'Authentication failed.' });
  }
};

export const optionalAuth = async (req: AuthRequest, _res: Response, next: NextFunction) => {
  const authHeader = req.headers.authorization;
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const cookieToken = typeof req.cookies?.tn_token === 'string' ? req.cookies.tn_token : '';
  const token = bearerToken || cookieToken;

  if (!token) {
    return next();
  }

  try {
    const authUser = await resolveAuthFromToken(token);
    if (authUser) {
      req.authUser = authUser;
    }
  } catch {
    // Public fallback continues unauthenticated
  }
  return next();
};

export const requireAdmin = (req: AuthRequest, res: Response, next: NextFunction) => {
  if (!req.authUser) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  if (req.authUser.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  return next();
};
