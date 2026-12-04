import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  busRoutes,
  digitalPasses,
  notifications,
  passApplications,
  passengerProfiles,
  payments,
  users,
} from '../../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import { ensureSeeded } from '../services/seedService.ts';
import {
  ensurePassQrPersisted,
  ensurePassSecurityFields,
  isPassApprovedForQr,
} from './passRoutes.ts';
import {
  findMatchingOfficialRoutes,
  formatDetectedBusNumbers,
} from '../../data/officialBusRoutes.ts';
import { getFixedPassPrice } from '../../data/passPricing.ts';

const router = Router();

router.get('/dashboard', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.authUser!.id;

    const [userPassRows, userApps, userPayments, userNotifications] = await Promise.all([
      db
        .select({
          pass: digitalPasses,
          routeCode: busRoutes.routeCode,
          routeName: busRoutes.routeName,
          applicationCode: passApplications.applicationCode,
          applicationStatus: passApplications.applicationStatus,
          paymentStatus: passApplications.paymentStatus,
          amount: passApplications.amount,
          institutionName: passApplications.institutionName,
          dateOfBirth: passApplications.dateOfBirth,
        })
        .from(digitalPasses)
        .leftJoin(busRoutes, eq(digitalPasses.routeId, busRoutes.id))
        .leftJoin(passApplications, eq(digitalPasses.applicationId, passApplications.id))
        .where(eq(digitalPasses.userId, userId))
        .orderBy(desc(digitalPasses.createdAt)),
      db
        .select()
        .from(passApplications)
        .where(eq(passApplications.userId, userId))
        .orderBy(desc(passApplications.createdAt)),
      db
        .select()
        .from(payments)
        .where(eq(payments.userId, userId))
        .orderBy(desc(payments.createdAt))
        .limit(6),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, userId))
        .orderBy(desc(notifications.createdAt))
        .limit(8),
    ]);

    const now = Date.now();
    const normalizedPasses = await Promise.all(
      userPassRows.map(async (row) => {
        let effectiveStatus = row.pass.status;
        if (effectiveStatus === 'Active' && row.pass.expiryDate.getTime() < now) {
          effectiveStatus = 'Expired';
          await db
            .update(digitalPasses)
            .set({ status: 'Expired' })
            .where(eq(digitalPasses.id, row.pass.id));
        }
        return {
          ...row,
          effectiveStatus,
          applicationStatus: row.applicationStatus || 'Approved',
        };
      })
    );

    const stats = {
      totalPasses: normalizedPasses.length,
      activePasses: normalizedPasses.filter((p) => p.effectiveStatus === 'Active').length,
      expiredPasses: normalizedPasses.filter((p) => p.effectiveStatus === 'Expired').length,
      pendingApplications: userApps.filter((a) => a.applicationStatus === 'Pending').length,
    };

    const selectedRow =
      normalizedPasses.find(
        (p) => p.effectiveStatus === 'Active' && p.applicationStatus === 'Approved'
      ) ||
      normalizedPasses.find((p) =>
        isPassApprovedForQr(p.effectiveStatus, p.applicationStatus)
      ) ||
      normalizedPasses[0] ||
      null;

    let activePass: any = null;
    if (selectedRow) {
      try {
        const secured = await ensurePassSecurityFields(selectedRow.pass);
        const approvedForQr = isPassApprovedForQr(
          selectedRow.effectiveStatus,
          selectedRow.applicationStatus
        );
        const persistedQr = await ensurePassQrPersisted(
          secured,
          selectedRow.effectiveStatus,
          selectedRow.applicationStatus,
          req
        );
        activePass = {
          ...persistedQr.pass,
          cardPassword: approvedForQr ? persistedQr.pass.cardPassword : null,
          applicationCode: selectedRow.applicationCode || persistedQr.pass.passCode,
          applicationStatus: selectedRow.applicationStatus,
          paymentStatus: selectedRow.paymentStatus || 'Paid',
          amount: selectedRow.amount ?? getFixedPassPrice(persistedQr.pass.validity),
          institutionName: selectedRow.institutionName || null,
          dateOfBirth: selectedRow.dateOfBirth || null,
          dobMasked: false,
          busNumber:
            persistedQr.pass.busNumber ||
            formatDetectedBusNumbers(
              findMatchingOfficialRoutes(persistedQr.pass.source, persistedQr.pass.destination)
            ) ||
            null,
          status: selectedRow.effectiveStatus,
          routeCode: selectedRow.routeCode,
          routeName: selectedRow.routeName,
          verifyUrl: persistedQr.verifyUrl,
          qrDataUrl: persistedQr.qrDataUrl,
          qrBaseConfigured: persistedQr.isPublicDomainConfigured,
        };
      } catch (passErr) {
        console.error('Active pass dashboard enrichment error:', passErr);
        activePass = {
          ...selectedRow.pass,
          cardPassword: null,
          applicationCode: selectedRow.applicationCode || selectedRow.pass.passCode,
          applicationStatus: selectedRow.applicationStatus,
          paymentStatus: selectedRow.paymentStatus || 'Paid',
          amount: selectedRow.amount ?? getFixedPassPrice(selectedRow.pass.validity),
          institutionName: selectedRow.institutionName || null,
          dateOfBirth: selectedRow.dateOfBirth || null,
          dobMasked: false,
          status: selectedRow.effectiveStatus,
          routeCode: selectedRow.routeCode,
          routeName: selectedRow.routeName,
          verifyUrl: selectedRow.pass.qrVerifyUrl || null,
          qrDataUrl: selectedRow.pass.qrDataUrl || null,
          qrBaseConfigured: true,
        };
      }
    }

    return res.json({
      stats,
      recentApplications: userApps.slice(0, 5),
      recentTransactions: userPayments,
      notifications: userNotifications,
      activePass,
    });
  } catch (error) {
    console.error('User dashboard error:', error);
    return res.status(500).json({ error: 'Failed to load dashboard overview.' });
  }
});

router.get('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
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
    console.error('Get profile error:', error);
    return res.status(500).json({ error: 'Failed to load profile.' });
  }
});

router.put('/profile', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      fullName: z.string().trim().min(2).max(100),
      phone: z.string().trim().max(15).optional().nullable(),
      gender: z.string().trim().max(20).optional().nullable(),
      dateOfBirth: z.string().trim().max(20).optional().nullable(),
      address: z.string().trim().max(300).optional().nullable(),
      district: z.string().trim().max(80).optional().nullable(),
      institutionName: z.string().trim().max(150).optional().nullable(),
      studentIdNumber: z.string().trim().max(60).optional().nullable(),
      photoUrl: z.string().max(1500000).optional().nullable(),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields.' });
    }

    const userId = req.authUser!.id;
    const [updatedUser] = await db
      .update(users)
      .set({
        fullName: parsed.data.fullName,
        phone: parsed.data.phone ?? req.authUser!.phone,
        avatarUrl: parsed.data.photoUrl ?? req.authUser!.avatarUrl,
        updatedAt: new Date(),
      })
      .where(eq(users.id, userId))
      .returning();

    const [updatedProfile] = await db
      .insert(passengerProfiles)
      .values({
        userId,
        gender: parsed.data.gender || null,
        dateOfBirth: parsed.data.dateOfBirth || null,
        address: parsed.data.address || null,
        district: parsed.data.district || null,
        institutionName: parsed.data.institutionName || null,
        studentIdNumber: parsed.data.studentIdNumber || null,
        photoUrl: parsed.data.photoUrl || null,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: passengerProfiles.userId,
        set: {
          gender: parsed.data.gender || null,
          dateOfBirth: parsed.data.dateOfBirth || null,
          address: parsed.data.address || null,
          district: parsed.data.district || null,
          institutionName: parsed.data.institutionName || null,
          studentIdNumber: parsed.data.studentIdNumber || null,
          photoUrl: parsed.data.photoUrl || null,
          updatedAt: new Date(),
        },
      })
      .returning();

    return res.json({
      message: 'Profile updated successfully.',
      user: {
        id: updatedUser.id,
        uid: updatedUser.uid,
        fullName: updatedUser.fullName,
        email: updatedUser.email,
        phone: updatedUser.phone,
        role: updatedUser.role,
        isVerified: updatedUser.isVerified,
        avatarUrl: updatedUser.avatarUrl,
        rewardPoints: updatedUser.rewardPoints,
      },
      profile: updatedProfile,
    });
  } catch (error) {
    console.error('Update profile error:', error);
    return res.status(500).json({ error: 'Failed to update profile.' });
  }
});

router.put('/password', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z
      .object({
        currentPassword: z.string().optional(),
        newPassword: z.string().min(6),
        confirmPassword: z.string(),
      })
      .refine((d) => d.newPassword === d.confirmPassword, {
        message: 'New passwords do not match',
        path: ['confirmPassword'],
      });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input.' });
    }

    const userId = req.authUser!.id;
    const found = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (found.length === 0) return res.status(404).json({ error: 'User not found.' });

    if (found[0].passwordHash) {
      if (!parsed.data.currentPassword) {
        return res.status(400).json({ error: 'Current password is required.' });
      }
      const ok = await bcrypt.compare(parsed.data.currentPassword, found[0].passwordHash);
      if (!ok) {
        return res.status(400).json({ error: 'Current password is incorrect.' });
      }
    }

    const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
    await db
      .update(users)
      .set({ passwordHash, updatedAt: new Date() })
      .where(eq(users.id, userId));

    return res.json({ message: 'Password updated successfully.' });
  } catch (error) {
    console.error('Update password error:', error);
    return res.status(500).json({ error: 'Failed to update password.' });
  }
});

router.patch('/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid notification ID.' });
    await db
      .update(notifications)
      .set({ isRead: true })
      .where(eq(notifications.id, id));
    return res.json({ success: true });
  } catch (error) {
    console.error('Mark notification read error:', error);
    return res.status(500).json({ error: 'Failed to update notification.' });
  }
});

export default router;
