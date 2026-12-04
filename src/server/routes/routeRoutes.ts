import { Router } from 'express';
import { asc, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { busRoutes, officialBusRoutes } from '../../db/schema.ts';
import { ensureSeeded } from '../services/seedService.ts';
import {
  type OfficialBusRouteEntry,
  buildOfficialRouteEntry,
  extractIndividualBusNumbers,
  findMatchingOfficialRoutes,
  getAvailableFromLocations,
  getRouteBasedDestinationsForFrom,
  normalizeLocationName,
} from '../../data/officialBusRoutes.ts';
import { getFixedPassPrice } from '../../data/passPricing.ts';

const router = Router();

function safeParseStopsJson(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map((s) => String(s)) : [];
  } catch {
    return [];
  }
}

export async function loadOfficialRouteEntries(): Promise<OfficialBusRouteEntry[]> {
  const rows = await db
    .select()
    .from(officialBusRoutes)
    .orderBy(asc(officialBusRoutes.routeOrder));

  return rows.map((r) =>
    buildOfficialRouteEntry(r.routeOrder, r.busNumber, r.fromLocation, r.toLocation, {
      stops: safeParseStopsJson(r.stopsJson),
      stopsVerified: r.stopsVerified,
      isBidirectional: r.isBidirectional,
      isCircular: r.isCircular,
    })
  );
}

export function calculateRouteFare(
  _route: typeof busRoutes.$inferSelect | undefined,
  _category: 'Student' | 'Public',
  validity: 'Daily' | 'Weekly' | 'Monthly' | 'Yearly'
): number {
  return getFixedPassPrice(validity);
}

router.get('/', async (_req, res) => {
  try {
    await ensureSeeded();
    const list = await db
      .select()
      .from(busRoutes)
      .where(eq(busRoutes.isActive, true))
      .orderBy(asc(busRoutes.routeCode));
    return res.json({ routes: list });
  } catch (error) {
    console.error('Fetch routes error:', error);
    return res.status(500).json({ error: 'Failed to load bus routes.' });
  }
});

router.get('/official', async (_req, res) => {
  try {
    await ensureSeeded();
    const entries = await loadOfficialRouteEntries();

    const locMap = new Map<string, string>();
    for (const entry of entries) {
      for (const loc of [entry.from, entry.to, ...entry.stops]) {
        const norm = normalizeLocationName(loc);
        if (norm && !locMap.has(norm)) {
          locMap.set(norm, loc);
        }
      }
    }
    const locations = Array.from(locMap.values()).sort((a, b) =>
      a.localeCompare(b, 'en', { sensitivity: 'base' })
    );

    const verifiedStopsRoutesCount = entries.filter((e) => e.stopsVerified).length;
    const fromLocations = getAvailableFromLocations(entries);

    return res.json({
      routes: entries.map((r) => ({
        routeOrder: r.routeOrder,
        busNo: r.busNo,
        individualBusNumbers: r.individualBusNumbers,
        from: r.from,
        to: r.to,
        stops: r.stops,
        stopsVerified: r.stopsVerified,
        isBidirectional: r.isBidirectional,
        isCircular: r.isCircular,
      })),
      locations,
      fromLocations,
      totalRoutes: entries.length,
      verifiedStopsRoutesCount,
      unverifiedRoutesCount: entries.length - verifiedStopsRoutesCount,
    });
  } catch (error) {
    console.error('Fetch official bus routes error:', error);
    return res.status(500).json({ error: 'Failed to load official bus routes.' });
  }
});

router.get('/destinations', async (req, res) => {
  try {
    await ensureSeeded();
    const fromParam = String(req.query.from || '').trim();
    if (!fromParam) {
      return res.json({
        from: '',
        destinations: [],
        count: 0,
      });
    }

    const entries = await loadOfficialRouteEntries();
    const summary = getRouteBasedDestinationsForFrom(fromParam, entries);

    return res.json({
      from: summary.fromLocation || fromParam,
      destinations: summary.destinations,
      count: summary.destinations.length,
    });
  } catch (error) {
    console.error('Fetch available destinations error:', error);
    return res.status(500).json({ error: 'Failed to load destinations for the selected starting location.' });
  }
});

router.get('/detect-bus', async (req, res) => {
  try {
    await ensureSeeded();
    const fromParam = String(req.query.from || '').trim();
    const toParam = String(req.query.to || '').trim();

    if (!fromParam || !toParam) {
      return res.json({
        matched: false,
        busNumbers: [],
        busNumberDisplay: '',
        routes: [],
      });
    }

    const entries = await loadOfficialRouteEntries();
    const matches = findMatchingOfficialRoutes(fromParam, toParam, entries);
    const busNumbers = extractIndividualBusNumbers(matches);

    return res.json({
      matched: matches.length > 0,
      busNumbers,
      busNumberDisplay: busNumbers.join(', '),
      routes: matches.map((m) => ({
        routeOrder: m.routeOrder,
        busNo: m.busNo,
        individualBusNumbers: m.individualBusNumbers,
        from: m.from,
        to: m.to,
        stops: m.stops,
        stopsVerified: m.stopsVerified,
        isBidirectional: m.isBidirectional,
        isCircular: m.isCircular,
        matchKind: m.matchKind,
        matchedSegmentStops: m.matchedSegmentStops,
      })),
    });
  } catch (error) {
    console.error('Detect bus route error:', error);
    return res.status(500).json({ error: 'Failed to detect bus routes.' });
  }
});

router.get('/calculate-fare', async (req, res) => {
  try {
    await ensureSeeded();
    const routeId = Number(req.query.routeId);
    const category = req.query.category === 'Student' ? 'Student' : 'Public';
    const validity = String(req.query.validity || 'Monthly') as
      | 'Daily'
      | 'Weekly'
      | 'Monthly'
      | 'Yearly';

    if (!Number.isFinite(routeId)) {
      return res.status(400).json({ error: 'Invalid routeId.' });
    }
    if (!['Daily', 'Weekly', 'Monthly', 'Yearly'].includes(validity)) {
      return res.status(400).json({ error: 'Invalid validity option.' });
    }

    const found = await db.select().from(busRoutes).where(eq(busRoutes.id, routeId)).limit(1);
    if (found.length === 0) {
      return res.status(404).json({ error: 'Route not found.' });
    }

    const amount = calculateRouteFare(found[0], category, validity);
    return res.json({ amount, route: found[0] });
  } catch (error) {
    console.error('Calculate fare error:', error);
    return res.status(500).json({ error: 'Failed to calculate fare.' });
  }
});

export default router;
