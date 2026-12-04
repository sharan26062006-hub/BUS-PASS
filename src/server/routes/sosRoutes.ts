import { Router } from 'express';
import { desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { digitalPasses, notifications, sosAlerts } from '../../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import { getIO } from '../sockets/socketHandler.ts';

const router = Router();

router.post('/', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      routeName: z.string().trim().max(150).optional().nullable(),
      latitude: z.number().min(-90).max(90).optional().nullable(),
      longitude: z.number().min(-180).max(180).optional().nullable(),
      note: z.string().trim().max(400).optional().nullable(),
      priority: z.enum(['High', 'Normal']).optional().default('Normal'),
      triggeredAt: z.string().datetime().optional().nullable(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid SOS alert payload.' });
    }

    const user = req.authUser!;
    let resolvedRouteName = parsed.data.routeName?.trim() || '';

    // Automatically attach the passenger's latest active pass route/bus info if not manually specified
    if (!resolvedRouteName) {
      const latestPasses = await db
        .select({
          source: digitalPasses.source,
          destination: digitalPasses.destination,
          busNumber: digitalPasses.busNumber,
        })
        .from(digitalPasses)
        .where(eq(digitalPasses.userId, user.id))
        .orderBy(desc(digitalPasses.createdAt))
        .limit(1);

      if (latestPasses.length > 0) {
        const p = latestPasses[0];
        const stops = p.source && p.destination ? `${p.source} → ${p.destination}` : '';
        const bus = p.busNumber ? `Bus ${p.busNumber}` : '';
        resolvedRouteName = [bus, stops].filter(Boolean).join(' · ');
      }
    }

    const alertTimestamp = parsed.data.triggeredAt ? new Date(parsed.data.triggeredAt) : new Date();
    const isHighPriority = parsed.data.priority === 'High';

    const [created] = await db
      .insert(sosAlerts)
      .values({
        userId: user.id,
        userName: user.fullName,
        userPhone: user.phone || 'Not provided',
        routeName: resolvedRouteName || 'Unspecified Corridor',
        latitude: parsed.data.latitude ?? null,
        longitude: parsed.data.longitude ?? null,
        note:
          parsed.data.note ||
          (isHighPriority
            ? 'QUICK SOS: Passenger triggered high-priority emergency alert from dashboard.'
            : 'Passenger requested urgent transit assistance.'),
        priority: isHighPriority ? 'High' : 'Normal',
        status: 'Pending',
        createdAt: Number.isNaN(alertTimestamp.getTime()) ? new Date() : alertTimestamp,
      })
      .returning();

    await db.insert(notifications).values({
      userId: user.id,
      title: isHighPriority ? 'High-Priority Quick SOS Logged' : 'SOS Emergency Alert Logged',
      message: `Your transit alert #${created.id} has been transmitted to the TN BUS SEVAI Control Room.`,
      type: 'alert',
    });

    const io = getIO();
    io?.to('admin:alerts').emit('sos:new', created);

    return res.status(201).json({
      message: isHighPriority
        ? 'High-priority Quick SOS alert transmitted with timestamp to Transit Control Room.'
        : 'SOS emergency alert transmitted to Transit Control Room.',
      alert: created,
    });
  } catch (error) {
    console.error('Create SOS alert error:', error);
    return res.status(500).json({ error: 'Failed to submit SOS alert.' });
  }
});

router.get('/my', requireAuth, async (req: AuthRequest, res) => {
  try {
    const rows = await db
      .select()
      .from(sosAlerts)
      .where(eq(sosAlerts.userId, req.authUser!.id))
      .orderBy(desc(sosAlerts.createdAt));

    return res.json({ alerts: rows });
  } catch (error) {
    console.error('Get user SOS alerts error:', error);
    return res.status(500).json({ error: 'Failed to load your SOS history.' });
  }
});

export default router;
