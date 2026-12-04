import crypto from 'node:crypto';
import { Router } from 'express';
import { and, asc, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import {
  busRoutes,
  digitalPasses,
  notifications,
  passApplications,
  rewardTransactions,
  rewards,
} from '../../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import { calculateRouteFare, loadOfficialRouteEntries } from './routeRoutes.ts';
import {
  computeExpiryDate,
  createPendingDigitalPassForApplication,
  ensurePassQrPersisted,
  ensurePassSecurityFields,
  isPassApprovedForQr,
  resolvePublicFrontendBaseUrl,
} from './passRoutes.ts';
import { ensureSeeded } from '../services/seedService.ts';
import {
  findMatchingOfficialRoutes,
  formatDetectedBusNumbers,
  normalizeLocationName,
  resolveCanonicalLocation,
} from '../../data/officialBusRoutes.ts';

const router = Router();

const applicationSchema = z
  .object({
    routeId: z.number().int().positive().optional().nullable(),
    fullName: z.string().trim().min(2).max(100),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit mobile number'),
    email: z.string().trim().email(),
    gender: z.enum(['Male', 'Female', 'Other']),
    dateOfBirth: z.string().trim().min(4),
    photoUrl: z.string().min(10, 'Passenger photograph is required').max(1500000),
    guardianName: z.string().trim().max(100).optional().nullable(),
    guardianPhone: z
      .string()
      .trim()
      .regex(/^[6-9]\d{9}$/, 'Enter a valid 10-digit guardian mobile number')
      .optional()
      .nullable()
      .or(z.literal('')),
    category: z.enum(['Student', 'Public']),
    institutionName: z.string().trim().max(150).optional().nullable(),
    studentIdNumber: z.string().trim().max(60).optional().nullable(),
    studentDocUrl: z.string().max(1500000).optional().nullable(),
    source: z.string().trim().max(120).optional().nullable().default(''),
    destination: z.string().trim().max(120).optional().nullable().default(''),
    validity: z.enum(['Daily', 'Weekly', 'Monthly', 'Yearly']),
    voucherCode: z.string().trim().optional().nullable(),
  })
  .superRefine((data, ctx) => {
    const cleanFrom = (data.source || '').trim();
    const cleanTo = (data.destination || '').trim();
    if (cleanFrom && cleanTo && normalizeLocationName(cleanFrom) === normalizeLocationName(cleanTo)) {
      const hasCircularRoute = findMatchingOfficialRoutes(cleanFrom, cleanTo).length > 0;
      if (!hasCircularRoute) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'From Location and To Location cannot be the same unless a circular bus route exists.',
          path: ['destination'],
        });
      }
    }
    if (data.category === 'Student') {
      if (!data.institutionName || data.institutionName.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Institution name is required for Student passes.',
          path: ['institutionName'],
        });
      }
      if (!data.studentIdNumber || data.studentIdNumber.length < 2) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Student ID number is required for Student passes.',
          path: ['studentIdNumber'],
        });
      }
      if (!data.studentDocUrl || data.studentDocUrl.length < 10) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Student ID document upload is required for Student passes.',
          path: ['studentDocUrl'],
        });
      }
    }
  });

router.post('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const parsed = applicationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid application form data.' });
    }

    const d = parsed.data;
    const rawFrom = (d.source || '').trim();
    const rawTo = (d.destination || '').trim();
    if (!rawFrom || !rawTo) {
      return res.status(400).json({
        error: 'Please select both a From Location and a To Location from the available bus routes.',
      });
    }

    const canonicalFrom = resolveCanonicalLocation(rawFrom) || rawFrom;
    const canonicalTo = resolveCanonicalLocation(rawTo) || rawTo;

    const officialEntries = await loadOfficialRouteEntries();
    const officialMatches = findMatchingOfficialRoutes(
      canonicalFrom,
      canonicalTo,
      officialEntries
    );

    if (officialMatches.length === 0) {
      return res.status(400).json({
        error: `No bus route is available from ${canonicalFrom} to ${canonicalTo}. Please select a valid destination for your starting location.`,
      });
    }

    const detectedBusNumber: string | null = formatDetectedBusNumbers(officialMatches) || null;

    let route: typeof busRoutes.$inferSelect | undefined;
    if (d.routeId) {
      const foundRoutes = await db
        .select()
        .from(busRoutes)
        .where(and(eq(busRoutes.id, d.routeId), eq(busRoutes.isActive, true)))
        .limit(1);
      route = foundRoutes[0];
    }

    if (!route) {
      const allActiveRoutes = await db
        .select()
        .from(busRoutes)
        .where(eq(busRoutes.isActive, true))
        .orderBy(asc(busRoutes.id));
      const cbeRoutes = allActiveRoutes.filter((r) => r.routeCode.startsWith('CBE-'));
      const normFrom = normalizeLocationName(canonicalFrom);
      const normTo = normalizeLocationName(canonicalTo);
      route =
        cbeRoutes.find(
          (r) =>
            (normFrom && r.stopsJson.toLowerCase().includes(normFrom)) ||
            (normTo && r.stopsJson.toLowerCase().includes(normTo))
        ) ||
        cbeRoutes[0] ||
        allActiveRoutes[0];
    }

    if (!route) {
      return res.status(404).json({ error: 'Selected bus route is unavailable.' });
    }

    let finalAmount = calculateRouteFare(route, d.category, d.validity);

    if (d.voucherCode && d.voucherCode.trim().length > 0) {
      const code = d.voucherCode.trim().toUpperCase();
      const claims = await db
        .select({
          tx: rewardTransactions,
          reward: rewards,
        })
        .from(rewardTransactions)
        .innerJoin(rewards, eq(rewardTransactions.rewardId, rewards.id))
        .where(
          and(
            eq(rewardTransactions.userId, req.authUser!.id),
            eq(rewardTransactions.voucherCode, code),
            eq(rewardTransactions.status, 'Claimed')
          )
        )
        .limit(1);

      if (claims.length === 0) {
        return res.status(400).json({ error: 'Invalid or already redeemed voucher code.' });
      }
      finalAmount = Math.max(10, finalAmount - claims[0].reward.discountAmount);
      await db
        .update(rewardTransactions)
        .set({ status: 'Applied' })
        .where(eq(rewardTransactions.id, claims[0].tx.id));
    }

    const appCode = `APP-TN-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
    const now = new Date();
    const expectedExpiryDate = computeExpiryDate(now, d.validity);

    const [created] = await db
      .insert(passApplications)
      .values({
        applicationCode: appCode,
        userId: req.authUser!.id,
        routeId: route.id,
        fullName: d.fullName,
        phone: d.phone,
        email: d.email,
        gender: d.gender,
        dateOfBirth: d.dateOfBirth,
        photoUrl: d.photoUrl,
        guardianName: d.guardianName?.trim() || null,
        guardianPhone: d.guardianPhone?.trim() || null,
        expectedExpiryDate,
        category: d.category,
        institutionName: d.category === 'Student' ? d.institutionName || null : null,
        studentIdNumber: d.category === 'Student' ? d.studentIdNumber || null : null,
        studentDocUrl: d.category === 'Student' ? d.studentDocUrl || null : null,
        source: canonicalFrom,
        destination: canonicalTo,
        busNumber: detectedBusNumber,
        validity: d.validity,
        amount: finalAmount,
        applicationStatus: 'Pending',
        paymentStatus: 'Pending',
      })
      .returning();

    const createdPass = await createPendingDigitalPassForApplication(created);
    const { isPublicDomainConfigured } = resolvePublicFrontendBaseUrl(req);
    // Applications start as Pending — QR code is generated only once approved.
    const verifyUrl: string | null = null;
    const qrDataUrl: string | null = null;

    const stopSummary = [
      canonicalFrom ? `From: ${canonicalFrom}` : null,
      canonicalTo ? `To: ${canonicalTo}` : null,
      detectedBusNumber ? `Bus No: ${detectedBusNumber}` : null,
    ]
      .filter(Boolean)
      .join(' · ');

    await db.insert(notifications).values({
      userId: req.authUser!.id,
      title: 'Bus Pass Application Submitted',
      message: `Application ${created.applicationCode} · Pass ID ${createdPass.passCode}${stopSummary ? ` (${stopSummary})` : ''} (${d.validity}) submitted. Complete payment and administrator approval to generate your QR pass.`,
      type: 'info',
    });

    return res.status(201).json({
      message: 'Application submitted successfully.',
      application: {
        ...created,
        passCode: createdPass.passCode,
        passStatus: createdPass.status,
        qrGuardHash: createdPass.qrGuardHash,
        qrDataUrl,
        verifyUrl,
        qrBaseConfigured: isPublicDomainConfigured,
      },
      pass: {
        ...createdPass,
        cardPassword: null,
        applicationCode: created.applicationCode,
        applicationStatus: created.applicationStatus,
        paymentStatus: created.paymentStatus,
        amount: created.amount,
        institutionName: created.institutionName || null,
        dateOfBirth: created.dateOfBirth || null,
        routeCode: route.routeCode,
        routeName: route.routeName,
        verifyUrl,
        qrDataUrl,
        qrBaseConfigured: isPublicDomainConfigured,
      },
    });
  } catch (error) {
    console.error('Submit application error:', error);
    return res.status(500).json({ error: 'Failed to submit bus pass application.' });
  }
});

router.get('/my', requireAuth, async (req: AuthRequest, res) => {
  try {
    await ensureSeeded();
    const userId = req.authUser!.id;
    const rows = await db
      .select({
        application: passApplications,
        routeCode: busRoutes.routeCode,
        routeName: busRoutes.routeName,
        pass: digitalPasses,
      })
      .from(passApplications)
      .leftJoin(busRoutes, eq(passApplications.routeId, busRoutes.id))
      .leftJoin(digitalPasses, eq(passApplications.id, digitalPasses.applicationId))
      .where(eq(passApplications.userId, userId))
      .orderBy(desc(passApplications.createdAt));

    const applications = await Promise.all(
      rows.map(async (r) => {
        let enrichedPass: any = null;
        if (r.pass) {
          const secured = await ensurePassSecurityFields(r.pass);
          let effectiveStatus = secured.status;
          if (effectiveStatus === 'Active' && secured.expiryDate.getTime() < Date.now()) {
            effectiveStatus = 'Expired';
            await db
              .update(digitalPasses)
              .set({ status: 'Expired' })
              .where(eq(digitalPasses.id, secured.id));
          }
          const approvedForQr = isPassApprovedForQr(
            effectiveStatus,
            r.application.applicationStatus
          );
          const persistedQr = await ensurePassQrPersisted(
            secured,
            effectiveStatus,
            r.application.applicationStatus,
            req
          );
          enrichedPass = {
            ...persistedQr.pass,
            cardPassword: approvedForQr ? persistedQr.pass.cardPassword : null,
            status: effectiveStatus,
            routeCode: r.routeCode,
            routeName: r.routeName,
            verifyUrl: persistedQr.verifyUrl,
            qrDataUrl: persistedQr.qrDataUrl,
            qrBaseConfigured: persistedQr.isPublicDomainConfigured,
          };
        }

        const resolvedBusNumber =
          r.application.busNumber ||
          enrichedPass?.busNumber ||
          formatDetectedBusNumbers(
            findMatchingOfficialRoutes(r.application.source, r.application.destination)
          ) ||
          null;

        return {
          ...r.application,
          busNumber: resolvedBusNumber,
          routeCode: r.routeCode,
          routeName: r.routeName,
          passCode: enrichedPass?.passCode || null,
          passStatus: enrichedPass?.status || null,
          verificationToken: enrichedPass?.verificationToken || null,
          qrGuardHash: enrichedPass?.qrGuardHash || null,
          cardPassword: enrichedPass?.cardPassword || null,
          qrDataUrl: enrichedPass?.qrDataUrl || null,
          verifyUrl: enrichedPass?.verifyUrl || null,
          qrBaseConfigured: enrichedPass?.qrBaseConfigured ?? false,
          issueDate: enrichedPass?.issueDate || null,
          expiryDate: enrichedPass?.expiryDate || r.application.expectedExpiryDate || null,
          applyDate: enrichedPass?.applyDate || r.application.createdAt,
        };
      })
    );

    return res.json({ applications });
  } catch (error) {
    console.error('List my applications error:', error);
    return res.status(500).json({ error: 'Failed to fetch pass history.' });
  }
});

export default router;
