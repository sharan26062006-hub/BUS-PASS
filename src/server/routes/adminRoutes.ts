import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  announcements,
  busRoutes,
  digitalPasses,
  notifications,
  passApplications,
  payments,
  rewards,
  sosAlerts,
  users,
} from '../../db/schema.ts';
import { type AuthRequest, requireAdmin, requireAuth } from '../middleware/auth.ts';
import {
  ensurePassQrPersisted,
  ensurePassSecurityFields,
  isPassApprovedForQr,
  issueDigitalPassIfEligible,
  resolvePublicFrontendBaseUrl,
} from './passRoutes.ts';
import { ensureSeeded } from '../services/seedService.ts';
import { syncPassRecordToProductionDb } from '../services/productionPassSync.ts';
import { getIO } from '../sockets/socketHandler.ts';
import { isSmtpConfigured } from '../services/emailService.ts';
import { isRazorpayLiveConfigured } from '../services/paymentService.ts';

const router = Router();

router.use(requireAuth, requireAdmin);

router.get('/dashboard', async (_req, res) => {
  try {
    await ensureSeeded();
    const [allUsers, allApps, allPasses, allPayments, allSos] = await Promise.all([
      db.select().from(users),
      db.select().from(passApplications).orderBy(desc(passApplications.createdAt)),
      db.select().from(digitalPasses),
      db.select().from(payments),
      db.select().from(sosAlerts).orderBy(desc(sosAlerts.createdAt)),
    ]);

    const now = Date.now();
    const activePasses = allPasses.filter(
      (p) => p.status === 'Active' && p.expiryDate.getTime() >= now
    ).length;
    const expiredPasses = allPasses.filter(
      (p) => p.status === 'Expired' || (p.status === 'Active' && p.expiryDate.getTime() < now)
    ).length;

    const totalRevenue = allPayments
      .filter((p) => p.status === 'Success')
      .reduce((sum, p) => sum + p.amount, 0);

    // Chart breakdown by category & validity
    const categoryBreakdown = [
      { name: 'Student', count: allApps.filter((a) => a.category === 'Student').length },
      { name: 'Public', count: allApps.filter((a) => a.category === 'Public').length },
    ];

    const validityBreakdown = ['Daily', 'Weekly', 'Monthly', 'Yearly'].map((v) => ({
      validity: v,
      applications: allApps.filter((a) => a.validity === v).length,
      revenue: allApps
        .filter((a) => a.validity === v && a.paymentStatus === 'Paid')
        .reduce((s, a) => s + a.amount, 0),
    }));

    return res.json({
      stats: {
        totalUsers: allUsers.length,
        totalApplications: allApps.length,
        activePasses,
        expiredPasses,
        pendingApplications: allApps.filter((a) => a.applicationStatus === 'Pending').length,
        totalPayments: totalRevenue,
        successfulPaymentCount: allPayments.filter((p) => p.status === 'Success').length,
        pendingSosAlerts: allSos.filter((s) => s.status === 'Pending').length,
      },
      categoryBreakdown,
      validityBreakdown,
      recentApplications: allApps.slice(0, 5),
      recentSosAlerts: allSos.slice(0, 5),
    });
  } catch (error) {
    console.error('Admin dashboard error:', error);
    return res.status(500).json({ error: 'Failed to load admin analytics.' });
  }
});

router.get('/users', async (_req, res) => {
  try {
    const rows = await db
      .select({
        id: users.id,
        uid: users.uid,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        role: users.role,
        isVerified: users.isVerified,
        rewardPoints: users.rewardPoints,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(desc(users.createdAt));

    return res.json({ users: rows });
  } catch (error) {
    console.error('Admin users error:', error);
    return res.status(500).json({ error: 'Failed to load users.' });
  }
});

router.patch('/users/:id/role', async (req: AuthRequest, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      role: z.enum(['USER', 'ADMIN']).optional(),
      isVerified: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid user update request.' });
    }

    const [updated] = await db
      .update(users)
      .set({
        ...(parsed.data.role ? { role: parsed.data.role } : {}),
        ...(parsed.data.isVerified !== undefined ? { isVerified: parsed.data.isVerified } : {}),
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        role: users.role,
        isVerified: users.isVerified,
      });

    return res.json({ user: updated });
  } catch (error) {
    console.error('Admin update user error:', error);
    return res.status(500).json({ error: 'Failed to update user.' });
  }
});

router.get('/applications', async (_req, res) => {
  try {
    const rows = await db
      .select({
        application: passApplications,
        routeCode: busRoutes.routeCode,
        routeName: busRoutes.routeName,
        passCode: digitalPasses.passCode,
      })
      .from(passApplications)
      .leftJoin(busRoutes, eq(passApplications.routeId, busRoutes.id))
      .leftJoin(digitalPasses, eq(passApplications.id, digitalPasses.applicationId))
      .orderBy(desc(passApplications.createdAt));

    return res.json({
      applications: rows.map((r) => ({
        ...r.application,
        routeCode: r.routeCode,
        routeName: r.routeName,
        passCode: r.passCode,
      })),
    });
  } catch (error) {
    console.error('Admin applications error:', error);
    return res.status(500).json({ error: 'Failed to load applications.' });
  }
});

router.patch('/applications/:id/review', async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const id = Number(req.params.id);
    const schema = z.object({
      decision: z.enum(['Approved', 'Rejected']),
      adminRemarks: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid application review request.' });
    }

    const [updatedApp] = await db
      .update(passApplications)
      .set({
        applicationStatus: parsed.data.decision,
        adminRemarks: parsed.data.adminRemarks || null,
        reviewedBy: req.authUser!.id,
        reviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(passApplications.id, id))
      .returning();

    if (!updatedApp) {
      return res.status(404).json({ error: 'Application not found.' });
    }

    let issuedPass: any = null;
    let syncPass: any = null;
    if (parsed.data.decision === 'Approved') {
      const rawIssued = await issueDigitalPassIfEligible(updatedApp.id, req);
      if (rawIssued) {
        const secured = await ensurePassSecurityFields(rawIssued);
        const approvedForQr = isPassApprovedForQr(secured.status, updatedApp.applicationStatus);
        const persistedQr = await ensurePassQrPersisted(
          secured,
          secured.status,
          updatedApp.applicationStatus,
          req
        );
        issuedPass = {
          ...persistedQr.pass,
          cardPassword: approvedForQr ? persistedQr.pass.cardPassword : null,
          applicationCode: updatedApp.applicationCode,
          applicationStatus: updatedApp.applicationStatus,
          institutionName: updatedApp.institutionName || null,
          dateOfBirth: updatedApp.dateOfBirth || null,
          verifyUrl: persistedQr.verifyUrl,
          qrDataUrl: persistedQr.qrDataUrl,
          qrBaseConfigured: persistedQr.isPublicDomainConfigured,
        };
        syncPass = issuedPass;
      } else {
        const existingPending = await db
          .select()
          .from(digitalPasses)
          .where(eq(digitalPasses.applicationId, updatedApp.id))
          .limit(1);
        if (existingPending.length > 0) {
          syncPass = {
            ...existingPending[0],
            applicationCode: updatedApp.applicationCode,
            applicationStatus: updatedApp.applicationStatus,
            institutionName: updatedApp.institutionName || null,
            dateOfBirth: updatedApp.dateOfBirth || null,
          };
        }
      }
    } else if (parsed.data.decision === 'Rejected') {
      const [rejectedRow] = await db
        .update(digitalPasses)
        .set({ status: 'Rejected' })
        .where(eq(digitalPasses.applicationId, updatedApp.id))
        .returning();
      if (rejectedRow) {
        await syncPassRecordToProductionDb(rejectedRow.passCode);
        syncPass = {
          ...rejectedRow,
          applicationCode: updatedApp.applicationCode,
          applicationStatus: 'Rejected',
          institutionName: updatedApp.institutionName || null,
          dateOfBirth: updatedApp.dateOfBirth || null,
        };
      }
    }

    await db.insert(notifications).values({
      userId: updatedApp.userId,
      title: `Pass Application ${parsed.data.decision}`,
      message:
        parsed.data.decision === 'Approved'
          ? issuedPass
            ? `Your pass ${issuedPass.passCode} is now Active and ready in My Digital Pass.`
            : `Application ${updatedApp.applicationCode} approved. Complete payment to activate your QR pass.`
          : `Application ${updatedApp.applicationCode} was rejected.${parsed.data.adminRemarks ? ` Remarks: ${parsed.data.adminRemarks}` : ''}`,
      type: parsed.data.decision === 'Approved' ? 'success' : 'warning',
    });

    getIO()?.to(`user:${updatedApp.userId}`).emit('notification:new', {
      title: `Application ${parsed.data.decision}`,
    });

    return res.json({
      message: `Application ${parsed.data.decision.toLowerCase()}.`,
      application: updatedApp,
      issuedPass,
      syncPass,
    });
  } catch (error) {
    console.error('Review application error:', error);
    return res.status(500).json({ error: 'Failed to review application.' });
  }
});

router.get('/passes', async (req, res) => {
  try {
    await ensureSeeded();
    const rows = await db
      .select({
        pass: digitalPasses,
        routeCode: busRoutes.routeCode,
        routeName: busRoutes.routeName,
        applicationCode: passApplications.applicationCode,
        applicationStatus: passApplications.applicationStatus,
        institutionName: passApplications.institutionName,
        dateOfBirth: passApplications.dateOfBirth,
      })
      .from(digitalPasses)
      .leftJoin(busRoutes, eq(digitalPasses.routeId, busRoutes.id))
      .leftJoin(passApplications, eq(digitalPasses.applicationId, passApplications.id))
      .orderBy(desc(digitalPasses.createdAt));

    const now = Date.now();

    const enriched = await Promise.all(
      rows.map(async (r) => {
        const secured = await ensurePassSecurityFields(r.pass);
        let effectiveStatus = secured.status;
        if (effectiveStatus === 'Active' && secured.expiryDate.getTime() < now) {
          effectiveStatus = 'Expired';
          await db
            .update(digitalPasses)
            .set({ status: 'Expired' })
            .where(eq(digitalPasses.id, secured.id));
          void syncPassRecordToProductionDb(secured.passCode);
        }
        const applicationStatus = r.applicationStatus || 'Approved';
        const approvedForQr = isPassApprovedForQr(effectiveStatus, applicationStatus);
        const persistedQr = await ensurePassQrPersisted(
          secured,
          effectiveStatus,
          applicationStatus,
          req
        );

        return {
          ...persistedQr.pass,
          cardPassword: approvedForQr ? persistedQr.pass.cardPassword : null,
          status: effectiveStatus,
          routeCode: r.routeCode,
          routeName: r.routeName,
          applicationCode: r.applicationCode || persistedQr.pass.passCode,
          applicationStatus,
          institutionName: r.institutionName || null,
          dateOfBirth: r.dateOfBirth || null,
          verifyUrl: persistedQr.verifyUrl,
          qrDataUrl: persistedQr.qrDataUrl,
          qrBaseConfigured: persistedQr.isPublicDomainConfigured,
        };
      })
    );

    return res.json({ passes: enriched });
  } catch (error) {
    console.error('Admin passes error:', error);
    return res.status(500).json({ error: 'Failed to load digital passes.' });
  }
});

router.patch('/passes/:id/status', async (req, res) => {
  try {
    await ensureSeeded();
    const id = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['Active', 'Cancelled', 'Revoked', 'Suspended', 'Expired', 'Pending']),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid status update request.' });
    }

    const [updated] = await db
      .update(digitalPasses)
      .set({ status: parsed.data.status })
      .where(eq(digitalPasses.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Pass not found.' });

    let returnedPass = updated;
    if (parsed.data.status === 'Active') {
      await db
        .update(passApplications)
        .set({ applicationStatus: 'Approved', reviewedAt: new Date(), updatedAt: new Date() })
        .where(eq(passApplications.id, updated.applicationId));
      const secured = await ensurePassSecurityFields(updated);
      const persistedQr = await ensurePassQrPersisted(secured, 'Active', 'Approved', req);
      returnedPass = persistedQr.pass;
    }

    await syncPassRecordToProductionDb(returnedPass.passCode);

    await db.insert(notifications).values({
      userId: returnedPass.userId,
      title: `Digital Pass ${parsed.data.status}`,
      message: `Pass ${returnedPass.passCode} status updated to ${parsed.data.status} by Transit Administration.`,
      type: parsed.data.status === 'Active' ? 'success' : 'warning',
    });

    return res.json({ pass: returnedPass });
  } catch (error) {
    console.error('Admin update pass status error:', error);
    return res.status(500).json({ error: 'Failed to update pass status.' });
  }
});

// Routes & Pricing CRUD
router.get('/routes', async (_req, res) => {
  try {
    const rows = await db.select().from(busRoutes).orderBy(busRoutes.routeCode);
    return res.json({ routes: rows });
  } catch (error) {
    console.error('Admin routes error:', error);
    return res.status(500).json({ error: 'Failed to load routes.' });
  }
});

const routeUpsertSchema = z.object({
  routeCode: z.string().trim().min(2).max(20),
  routeName: z.string().trim().min(3).max(120),
  source: z.string().trim().min(2).max(100),
  destination: z.string().trim().min(2).max(100),
  distanceKm: z.number().int().positive(),
  dailyPricePublic: z.number().int().positive(),
  weeklyPricePublic: z.number().int().positive(),
  monthlyPricePublic: z.number().int().positive(),
  yearlyPricePublic: z.number().int().positive(),
  dailyPriceStudent: z.number().int().positive(),
  weeklyPriceStudent: z.number().int().positive(),
  monthlyPriceStudent: z.number().int().positive(),
  yearlyPriceStudent: z.number().int().positive(),
  stopsJson: z.string().optional(),
  isActive: z.boolean().default(true),
});

router.post('/routes', async (req, res) => {
  try {
    const parsed = routeUpsertSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid route payload.' });
    }
    const d = parsed.data;
    const defaultStops = JSON.stringify([
      { name: d.source, lat: 13.0827, lng: 80.2707, order: 1 },
      { name: d.destination, lat: 13.0067, lng: 80.2206, order: 2 },
    ]);

    const [created] = await db
      .insert(busRoutes)
      .values({
        ...d,
        stopsJson: d.stopsJson || defaultStops,
      })
      .returning();

    return res.status(201).json({ route: created });
  } catch (error) {
    console.error('Create route error:', error);
    return res.status(500).json({ error: 'Failed to create route. Ensure route code is unique.' });
  }
});

router.put('/routes/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const parsed = routeUpsertSchema.partial().safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid route update payload.' });
    }

    const [updated] = await db
      .update(busRoutes)
      .set(parsed.data)
      .where(eq(busRoutes.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Route not found.' });
    return res.json({ route: updated });
  } catch (error) {
    console.error('Update route error:', error);
    return res.status(500).json({ error: 'Failed to update route.' });
  }
});

// Payments & Refunds
router.get('/payments', async (_req, res) => {
  try {
    const rows = await db
      .select({
        payment: payments,
        userName: users.fullName,
        userEmail: users.email,
        applicationCode: passApplications.applicationCode,
      })
      .from(payments)
      .leftJoin(users, eq(payments.userId, users.id))
      .leftJoin(passApplications, eq(payments.applicationId, passApplications.id))
      .orderBy(desc(payments.createdAt));

    return res.json({
      payments: rows.map((r) => ({
        ...r.payment,
        userName: r.userName,
        userEmail: r.userEmail,
        applicationCode: r.applicationCode,
      })),
    });
  } catch (error) {
    console.error('Admin payments error:', error);
    return res.status(500).json({ error: 'Failed to load payments.' });
  }
});

router.patch('/payments/:id/refund', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid payment ID.' });

    const [updated] = await db
      .update(payments)
      .set({
        status: 'Refunded',
        refundStatus: 'Processed',
        updatedAt: new Date(),
      })
      .where(eq(payments.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Payment not found.' });

    await db
      .update(passApplications)
      .set({ paymentStatus: 'Refunded', updatedAt: new Date() })
      .where(eq(passApplications.id, updated.applicationId));

    return res.json({ payment: updated });
  } catch (error) {
    console.error('Refund error:', error);
    return res.status(500).json({ error: 'Failed to mark refund.' });
  }
});

// SOS Emergency Alerts
router.get('/sos', async (_req, res) => {
  try {
    const rows = await db.select().from(sosAlerts).orderBy(desc(sosAlerts.createdAt));
    return res.json({ alerts: rows });
  } catch (error) {
    console.error('Admin SOS error:', error);
    return res.status(500).json({ error: 'Failed to load SOS alerts.' });
  }
});

router.patch('/sos/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      status: z.enum(['Pending', 'Acknowledged', 'Resolved']),
      adminNote: z.string().trim().max(300).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid SOS update payload.' });
    }

    const [updated] = await db
      .update(sosAlerts)
      .set({
        status: parsed.data.status,
        adminNote: parsed.data.adminNote || null,
        updatedAt: new Date(),
      })
      .where(eq(sosAlerts.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'SOS alert not found.' });

    await db.insert(notifications).values({
      userId: updated.userId,
      title: `SOS Alert ${parsed.data.status}`,
      message: `Control Room updated SOS Alert #${updated.id} to ${parsed.data.status}.`,
      type: 'info',
    });

    getIO()?.to(`user:${updated.userId}`).emit('sos:updated', updated);
    return res.json({ alert: updated });
  } catch (error) {
    console.error('Update SOS error:', error);
    return res.status(500).json({ error: 'Failed to update SOS alert.' });
  }
});

// Announcements CRUD
router.get('/news', async (_req, res) => {
  try {
    const rows = await db.select().from(announcements).orderBy(desc(announcements.createdAt));
    return res.json({ announcements: rows });
  } catch (error) {
    console.error('Admin news error:', error);
    return res.status(500).json({ error: 'Failed to load announcements.' });
  }
});

router.post('/news', async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      title: z.string().trim().min(3).max(160),
      category: z.enum([
        'Announcement',
        'Route Change',
        'Service Interruption',
        'Holiday Schedule',
        'Important Notice',
      ]),
      summary: z.string().trim().min(5).max(300),
      content: z.string().trim().min(10).max(4000),
      isPublished: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement payload.' });
    }

    const [created] = await db
      .insert(announcements)
      .values({
        ...parsed.data,
        createdBy: req.authUser!.id,
      })
      .returning();

    return res.status(201).json({ announcement: created });
  } catch (error) {
    console.error('Create news error:', error);
    return res.status(500).json({ error: 'Failed to publish announcement.' });
  }
});

router.put('/news/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({
      title: z.string().trim().min(3).max(160).optional(),
      category: z
        .enum([
          'Announcement',
          'Route Change',
          'Service Interruption',
          'Holiday Schedule',
          'Important Notice',
        ])
        .optional(),
      summary: z.string().trim().min(5).max(300).optional(),
      content: z.string().trim().min(10).max(4000).optional(),
      isPublished: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid announcement update.' });
    }

    const [updated] = await db
      .update(announcements)
      .set({ ...parsed.data, updatedAt: new Date() })
      .where(eq(announcements.id, id))
      .returning();

    if (!updated) return res.status(404).json({ error: 'Announcement not found.' });
    return res.json({ announcement: updated });
  } catch (error) {
    console.error('Update news error:', error);
    return res.status(500).json({ error: 'Failed to update announcement.' });
  }
});

router.delete('/news/:id', async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isFinite(id)) return res.status(400).json({ error: 'Invalid ID.' });
    await db.delete(announcements).where(eq(announcements.id, id));
    return res.json({ success: true });
  } catch (error) {
    console.error('Delete news error:', error);
    return res.status(500).json({ error: 'Failed to delete announcement.' });
  }
});

// Rewards Management
router.get('/rewards', async (_req, res) => {
  try {
    const rows = await db.select().from(rewards).orderBy(rewards.pointsRequired);
    return res.json({ rewards: rows });
  } catch (error) {
    console.error('Admin rewards error:', error);
    return res.status(500).json({ error: 'Failed to load rewards.' });
  }
});

router.post('/rewards', async (req, res) => {
  try {
    const schema = z.object({
      title: z.string().trim().min(3).max(120),
      description: z.string().trim().min(5).max(300),
      pointsRequired: z.number().int().positive(),
      discountAmount: z.number().int().positive(),
      promoCode: z.string().trim().min(3).max(30).transform((s) => s.toUpperCase()),
      isActive: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reward offer.' });
    }

    const [created] = await db.insert(rewards).values(parsed.data).returning();
    return res.status(201).json({ reward: created });
  } catch (error) {
    console.error('Create reward error:', error);
    return res.status(500).json({ error: 'Failed to create reward offer.' });
  }
});

router.patch('/rewards/:id/toggle', async (req, res) => {
  try {
    const id = Number(req.params.id);
    const schema = z.object({ isActive: z.boolean() });
    const parsed = schema.safeParse(req.body);
    if (!Number.isFinite(id) || !parsed.success) {
      return res.status(400).json({ error: 'Invalid request.' });
    }
    const [updated] = await db
      .update(rewards)
      .set({ isActive: parsed.data.isActive })
      .where(eq(rewards.id, id))
      .returning();
    return res.json({ reward: updated });
  } catch (error) {
    console.error('Toggle reward error:', error);
    return res.status(500).json({ error: 'Failed to toggle reward.' });
  }
});

// System Config Status (never leaks secret keys)
router.get('/settings', (req, res) => {
  const { baseUrl, isPublicDomainConfigured } = resolvePublicFrontendBaseUrl(req);
  return res.json({
    smtpConfigured: isSmtpConfigured(),
    razorpayLiveConfigured: isRazorpayLiveConfigured(),
    paymentGatewayMode: isRazorpayLiveConfigured() ? 'Razorpay Test Keys Active' : 'Razorpay Sandbox Test Mode',
    databaseEngine: 'PostgreSQL (Cloud SQL)',
    qrVerificationBaseUrl: baseUrl,
    isPublicDomainConfigured,
  });
});

export default router;
