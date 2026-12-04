import { Router } from 'express';
import { eq } from 'drizzle-orm';
import { z } from 'zod';
import { db } from '../../db/index.ts';
import { busRoutes, buses } from '../../db/schema.ts';
import { type AuthRequest, requireAuth } from '../middleware/auth.ts';
import { ensureSeeded } from '../services/seedService.ts';
import { getIO } from '../sockets/socketHandler.ts';

const router = Router();

router.get('/buses', async (_req, res) => {
  try {
    await ensureSeeded();
    const rows = await db
      .select({
        bus: buses,
        routeCode: busRoutes.routeCode,
        routeName: busRoutes.routeName,
        source: busRoutes.source,
        destination: busRoutes.destination,
        distanceKm: busRoutes.distanceKm,
        stopsJson: busRoutes.stopsJson,
      })
      .from(buses)
      .innerJoin(busRoutes, eq(buses.routeId, busRoutes.id));

    return res.json({
      buses: rows.map((r) => ({
        ...r.bus,
        routeCode: r.routeCode,
        routeName: r.routeName,
        source: r.source,
        destination: r.destination,
        distanceKm: r.distanceKm,
        stops: JSON.parse(r.stopsJson),
      })),
    });
  } catch (error) {
    console.error('Fetch tracking buses error:', error);
    return res.status(500).json({ error: 'Failed to load bus tracking data.' });
  }
});

router.post('/update-gps', requireAuth, async (req: AuthRequest, res) => {
  try {
    const schema = z.object({
      busId: z.number().int().positive(),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      speedKmh: z.number().min(0).max(140).default(28),
      heading: z.number().min(0).max(360).default(0),
    });

    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid GPS coordinates payload.' });
    }

    const [updated] = await db
      .update(buses)
      .set({
        currentLat: parsed.data.latitude,
        currentLng: parsed.data.longitude,
        speedKmh: Math.round(parsed.data.speedKmh),
        heading: Math.round(parsed.data.heading),
        trackingSource: 'LIVE_GPS',
        lastUpdatedAt: new Date(),
      })
      .where(eq(buses.id, parsed.data.busId))
      .returning();

    if (!updated) {
      return res.status(404).json({ error: 'Bus not found.' });
    }

    const io = getIO();
    io?.to('tracking:public').emit('bus:location', updated);
    io?.to(`tracking:route:${updated.routeId}`).emit('bus:location', updated);

    return res.json({ message: 'Live GPS location broadcasted.', bus: updated });
  } catch (error) {
    console.error('Update GPS error:', error);
    return res.status(500).json({ error: 'Failed to update bus GPS coordinates.' });
  }
});

export default router;
