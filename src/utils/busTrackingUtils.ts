import {
  type OfficialBusRouteEntry,
  normalizeLocationName,
} from '../data/officialBusRoutes.ts';

export interface FleetStopPoint {
  name: string;
  lat: number;
  lng: number;
  order: number;
}

export interface TrackedBusRecord {
  id: number;
  busNumber: string;
  routeId: number;
  routeCode: string;
  routeName: string;
  source: string;
  destination: string;
  distanceKm?: number;
  driverName: string;
  conductorName: string;
  currentLat: number;
  currentLng: number;
  speedKmh: number;
  heading: number;
  trackingSource: 'DEMO' | 'LIVE_GPS';
  lastUpdatedAt: string;
  stops: FleetStopPoint[];
}

export interface OfficialBusOption {
  kind: 'OFFICIAL';
  busNumber: string;
  variants: OfficialBusRouteEntry[];
}

export interface FleetBusOption {
  kind: 'FLEET';
  busKey: string;
  bus: TrackedBusRecord;
}

export type BusSelectionKey = string; // "official:<busNo>" or "fleet:<bus.id>"

export interface StopArrivalEstimate {
  mode: 'LIVE_GPS' | 'SCHEDULED';
  etaMinutes: number;
  statusLabel: string;
  sourceDetail: string;
  nextArrivalClock: string;
  originDepartureClock: string | null;
  headwayMinutes: number | null;
  operatingHours: string;
  distanceRemainingKm: number | null;
  speedKmh: number | null;
  lastUpdatedLabel: string | null;
  activeServiceWindow: boolean;
}

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function compareBusNumbers(a: string, b: string): number {
  const parse = (val: string) => {
    const m = val.match(/^([A-Za-z]*)(\d+)([A-Za-z]*)$/);
    if (!m) return { prefix: 'Z', num: 99999, suffix: val };
    return {
      prefix: m[1] || '',
      num: Number(m[2]),
      suffix: m[3] || '',
    };
  };
  const pa = parse(a);
  const pb = parse(b);
  if (pa.prefix !== pb.prefix) return pa.prefix.localeCompare(pb.prefix);
  if (pa.num !== pb.num) return pa.num - pb.num;
  return pa.suffix.localeCompare(pb.suffix);
}

export function buildOfficialBusOptions(
  routes: readonly OfficialBusRouteEntry[]
): OfficialBusOption[] {
  const map = new Map<string, OfficialBusRouteEntry[]>();
  for (const route of routes) {
    for (const num of route.individualBusNumbers) {
      const list = map.get(num) || [];
      list.push(route);
      map.set(num, list);
    }
  }

  return Array.from(map.entries())
    .sort(([a], [b]) => compareBusNumbers(a, b))
    .map(([busNumber, variants]) => ({
      kind: 'OFFICIAL',
      busNumber,
      // Prefer verified multi-stop variants first
      variants: [...variants].sort((x, y) => {
        if (x.stopsVerified !== y.stopsVerified) return x.stopsVerified ? -1 : 1;
        return y.stops.length - x.stops.length;
      }),
    }));
}

/**
 * Matches a TrackedBusRecord (from /api/tracking/buses) to an official bus number
 * strictly using the bus numbers explicitly listed in the corridor's routeName prefix.
 */
export function findMatchingTrackedBusForOfficialNumber(
  busNumber: string,
  trackedBuses: readonly TrackedBusRecord[]
): TrackedBusRecord | null {
  const target = busNumber.trim().toUpperCase();
  if (!target) return null;

  for (const bus of trackedBuses) {
    const prefixPart = String(bus.routeName || '').split('·')[0] || '';
    const listedNumbers = prefixPart
      .split(',')
      .map((s) => s.trim().toUpperCase())
      .filter(Boolean);
    if (listedNumbers.includes(target)) {
      return bus;
    }
  }
  return null;
}

function formatClockTime(date: Date): string {
  return date.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

const HIGH_FREQUENCY_BUS_NUMBERS = new Set([
  '1',
  '1A',
  '1C',
  '1D',
  '1E',
  '10',
  '11',
  '12',
  '16B',
  '38A',
  '46',
  '48',
  '70',
  'S17',
  'TN-21G',
  'TN-102X',
  'TN-M70',
]);

export function computeStopArrivalEstimate(params: {
  busLabel: string;
  stops: readonly string[];
  selectedStopIndex: number;
  matchedFleetBus: TrackedBusRecord | null;
  fleetRouteDistanceKm?: number | null;
  now?: Date;
}): StopArrivalEstimate {
  const {
    busLabel,
    stops,
    selectedStopIndex,
    matchedFleetBus,
    fleetRouteDistanceKm,
    now = new Date(),
  } = params;

  const totalStops = Math.max(1, stops.length);
  const clampedIdx = Math.max(0, Math.min(selectedStopIndex, totalStops - 1));
  const selectedStopName = stops[clampedIdx] || stops[0] || '';
  const normSelectedStop = normalizeLocationName(selectedStopName);

  // 1. Live GPS mode: ONLY when an actual fleet bus with trackingSource === 'LIVE_GPS' is matched
  if (matchedFleetBus && matchedFleetBus.trackingSource === 'LIVE_GPS') {
    const matchingCoordStop = matchedFleetBus.stops.find(
      (s) => normalizeLocationName(s.name) === normSelectedStop
    );

    const lastUpdatedDate = new Date(matchedFleetBus.lastUpdatedAt);
    const ageSeconds = Math.max(0, Math.round((now.getTime() - lastUpdatedDate.getTime()) / 1000));
    const lastUpdatedLabel =
      ageSeconds < 60 ? `${ageSeconds}s ago` : `${Math.round(ageSeconds / 60)} min ago`;

    let distanceKm: number | null = null;
    if (matchingCoordStop) {
      distanceKm = haversineKm(
        matchedFleetBus.currentLat,
        matchedFleetBus.currentLng,
        matchingCoordStop.lat,
        matchingCoordStop.lng
      );
    } else if (matchedFleetBus.stops.length >= 2) {
      // Estimate remaining distance along the tracked corridor toward the selected stop ratio
      const firstStop = matchedFleetBus.stops[0];
      const lastStop = matchedFleetBus.stops[matchedFleetBus.stops.length - 1];
      const totalCorridorKm = Math.max(
        1,
        fleetRouteDistanceKm ||
          matchedFleetBus.distanceKm ||
          haversineKm(firstStop.lat, firstStop.lng, lastStop.lat, lastStop.lng)
      );
      const busDistFromOrigin = haversineKm(
        firstStop.lat,
        firstStop.lng,
        matchedFleetBus.currentLat,
        matchedFleetBus.currentLng
      );
      const targetProgressKm =
        totalStops > 1 ? (clampedIdx / (totalStops - 1)) * totalCorridorKm : 0;
      distanceKm = Math.max(0.2, Math.abs(targetProgressKm - busDistFromOrigin));
    }

    const effectiveSpeed = matchedFleetBus.speedKmh > 0 ? matchedFleetBus.speedKmh : 24;
    const rawMinutes =
      distanceKm !== null ? Math.max(1, Math.round((distanceKm / effectiveSpeed) * 60)) : 2;
    const etaDate = new Date(now.getTime() + rawMinutes * 60_000);

    return {
      mode: 'LIVE_GPS',
      etaMinutes: rawMinutes,
      statusLabel:
        matchedFleetBus.speedKmh > 0
          ? `Live GPS Tracking (${matchedFleetBus.busNumber})`
          : `Live GPS Connected — Bus Stationary (${matchedFleetBus.busNumber})`,
      sourceDetail: matchingCoordStop
        ? 'Calculated directly from live conductor GPS coordinates and speed.'
        : 'Calculated from live conductor GPS along this corridor.',
      nextArrivalClock: formatClockTime(etaDate),
      originDepartureClock: null,
      headwayMinutes: null,
      operatingHours: '05:30 AM – 10:30 PM',
      distanceRemainingKm: distanceKm !== null ? Number(distanceKm.toFixed(1)) : null,
      speedKmh: matchedFleetBus.speedKmh,
      lastUpdatedLabel,
      activeServiceWindow: true,
    };
  }

  // 2. Scheduled Timetable Estimate (when Live GPS is unavailable)
  const routeDistanceKm =
    fleetRouteDistanceKm ||
    matchedFleetBus?.distanceKm ||
    Math.min(28, Math.max(6, Math.round((totalStops - 1) * 2.2)));

  // Standard TNSTC city/town scheduled average speed (~24 km/h) + 1 min per intermediate stop
  const fullTripMinutes = Math.max(
    12,
    Math.round((routeDistanceKm / 24) * 60 + Math.max(0, totalStops - 2))
  );
  const travelMinutesFromOrigin =
    totalStops > 1 ? Math.round((clampedIdx / (totalStops - 1)) * fullTripMinutes) : 0;

  const normalizedBusKey = busLabel.trim().toUpperCase();
  const headwayMinutes = HIGH_FREQUENCY_BUS_NUMBERS.has(normalizedBusKey) ? 15 : 20;

  const serviceStart = new Date(now);
  serviceStart.setHours(5, 30, 0, 0);

  const serviceEnd = new Date(now);
  serviceEnd.setHours(22, 30, 0, 0);

  // Build daily scheduled departures from 05:30 to 22:30 at `headwayMinutes` intervals
  let nextTripOriginDeparture: Date | null = null;
  let nextStopArrival: Date | null = null;
  let activeServiceWindow = true;

  for (
    let depMs = serviceStart.getTime();
    depMs <= serviceEnd.getTime();
    depMs += headwayMinutes * 60_000
  ) {
    const arrMs = depMs + travelMinutesFromOrigin * 60_000;
    if (arrMs >= now.getTime()) {
      nextTripOriginDeparture = new Date(depMs);
      nextStopArrival = new Date(arrMs);
      break;
    }
  }

  if (!nextStopArrival || !nextTripOriginDeparture) {
    // After 22:30 service close — point honestly to tomorrow's 05:30 AM first service
    activeServiceWindow = false;
    const tomorrowStart = new Date(serviceStart.getTime() + 24 * 60 * 60_000);
    nextTripOriginDeparture = tomorrowStart;
    nextStopArrival = new Date(tomorrowStart.getTime() + travelMinutesFromOrigin * 60_000);
  } else if (now.getTime() < serviceStart.getTime()) {
    activeServiceWindow = false;
  }

  const etaMinutes = Math.max(
    1,
    Math.round((nextStopArrival.getTime() - now.getTime()) / 60_000)
  );

  return {
    mode: 'SCHEDULED',
    etaMinutes,
    statusLabel: 'Scheduled Estimate (Live GPS Unavailable)',
    sourceDetail: activeServiceWindow
      ? `Calculated from route timetable (every ${headwayMinutes} min, ~${travelMinutesFromOrigin} min from ${stops[0] || 'origin'}).`
      : 'Outside daily town bus hours (05:30 AM – 10:30 PM); showing next first scheduled service.',
    nextArrivalClock: formatClockTime(nextStopArrival),
    originDepartureClock: formatClockTime(nextTripOriginDeparture),
    headwayMinutes,
    operatingHours: '05:30 AM – 10:30 PM',
    distanceRemainingKm:
      totalStops > 1
        ? Number(((clampedIdx / (totalStops - 1)) * routeDistanceKm).toFixed(1))
        : 0,
    speedKmh: null,
    lastUpdatedLabel: null,
    activeServiceWindow,
  };
}

export interface TimelineStopNode {
  index: number;
  name: string;
  isOrigin: boolean;
  isDestination: boolean;
  relation: 'APPROACHING' | 'BOARDING' | 'DOWNSTREAM';
  relativeLabel: string;
  timeOffsetLabel: string;
  clockLabel: string | null;
  hasLiveBusHere: boolean;
}

export type VisibleTimelineSlot =
  | { kind: 'stop'; node: TimelineStopNode }
  | { kind: 'gap'; skippedCount: number; fromStopNumber: number; toStopNumber: number };

export function computeTimelineStopNodes(params: {
  stops: readonly string[];
  selectedStopIndex: number;
  arrivalEstimate: StopArrivalEstimate | null;
  matchedFleetBus: TrackedBusRecord | null;
  fleetRouteDistanceKm?: number | null;
  now?: Date;
}): TimelineStopNode[] {
  const {
    stops,
    selectedStopIndex,
    arrivalEstimate,
    matchedFleetBus,
    fleetRouteDistanceKm,
    now = new Date(),
  } = params;

  const totalStops = stops.length;
  if (totalStops === 0) return [];

  const clampedIdx = Math.max(0, Math.min(selectedStopIndex, totalStops - 1));
  const routeDistanceKm =
    fleetRouteDistanceKm ||
    matchedFleetBus?.distanceKm ||
    Math.min(28, Math.max(6, Math.round((totalStops - 1) * 2.2)));
  const fullTripMinutes = Math.max(
    12,
    Math.round((routeDistanceKm / 24) * 60 + Math.max(0, totalStops - 2))
  );

  // Only identify a live bus stop index when LIVE_GPS is genuinely active
  let liveBusStopIndex: number | null = null;
  if (matchedFleetBus && matchedFleetBus.trackingSource === 'LIVE_GPS' && matchedFleetBus.stops.length > 0) {
    let bestFleetStopName = '';
    let bestDist = Infinity;
    for (const fs of matchedFleetBus.stops) {
      const d = haversineKm(matchedFleetBus.currentLat, matchedFleetBus.currentLng, fs.lat, fs.lng);
      if (d < bestDist) {
        bestDist = d;
        bestFleetStopName = normalizeLocationName(fs.name);
      }
    }
    const matchedIdx = stops.findIndex((s) => normalizeLocationName(s) === bestFleetStopName);
    if (matchedIdx !== -1) {
      liveBusStopIndex = matchedIdx;
    }
  }

  const baseEtaMinutes = arrivalEstimate?.etaMinutes ?? 0;
  const boardingMinuteRatio = totalStops > 1 ? (clampedIdx / (totalStops - 1)) * fullTripMinutes : 0;

  return stops.map((name, idx) => {
    const isOrigin = idx === 0;
    const isDestination = idx === totalStops - 1;
    const relation: TimelineStopNode['relation'] =
      idx < clampedIdx ? 'APPROACHING' : idx === clampedIdx ? 'BOARDING' : 'DOWNSTREAM';

    const stopTripMinute = totalStops > 1 ? (idx / (totalStops - 1)) * fullTripMinutes : 0;
    const deltaFromBoarding = Math.round(stopTripMinute - boardingMinuteRatio);

    let relativeLabel = '';
    let timeOffsetLabel = '';
    let clockLabel: string | null = null;

    if (relation === 'BOARDING') {
      relativeLabel = 'Your Boarding Stop';
      timeOffsetLabel = arrivalEstimate ? `~${baseEtaMinutes} min` : 'Selected';
      clockLabel = arrivalEstimate?.nextArrivalClock ?? null;
    } else if (relation === 'APPROACHING') {
      const stopsBefore = clampedIdx - idx;
      relativeLabel =
        stopsBefore === 1 ? '1 stop before you' : `${stopsBefore} stops before you`;
      const estLegMin = Math.max(1, Math.abs(deltaFromBoarding));
      timeOffsetLabel = `${estLegMin} min to board`;
    } else {
      const stopsAfter = idx - clampedIdx;
      relativeLabel =
        isDestination
          ? `Destination (+${stopsAfter} ${stopsAfter === 1 ? 'stop' : 'stops'})`
          : `+${stopsAfter} ${stopsAfter === 1 ? 'stop' : 'stops'} ahead`;
      const rideMin = Math.max(1, deltaFromBoarding);
      timeOffsetLabel = `+${rideMin} min ride`;
      if (arrivalEstimate) {
        const projected = new Date(now.getTime() + (baseEtaMinutes + rideMin) * 60_000);
        clockLabel = formatClockTime(projected);
      }
    }

    return {
      index: idx,
      name,
      isOrigin,
      isDestination,
      relation,
      relativeLabel,
      timeOffsetLabel,
      clockLabel,
      hasLiveBusHere: liveBusStopIndex === idx,
    };
  });
}

export function buildVisibleTimelineSlots(
  nodes: readonly TimelineStopNode[],
  selectedStopIndex: number,
  focusAroundSelected: boolean
): VisibleTimelineSlot[] {
  if (!focusAroundSelected || nodes.length <= 6) {
    return nodes.map((node) => ({ kind: 'stop', node }));
  }

  const lastIdx = nodes.length - 1;
  const keepIndices = new Set<number>([0, lastIdx]);
  for (let offset = -1; offset <= 2; offset++) {
    const candidate = selectedStopIndex + offset;
    if (candidate >= 0 && candidate <= lastIdx) {
      keepIndices.add(candidate);
    }
  }

  const sorted = Array.from(keepIndices).sort((a, b) => a - b);
  const slots: VisibleTimelineSlot[] = [];

  for (let i = 0; i < sorted.length; i++) {
    const currentIdx = sorted[i];
    if (i > 0) {
      const prevIdx = sorted[i - 1];
      const skipped = currentIdx - prevIdx - 1;
      if (skipped === 1) {
        slots.push({ kind: 'stop', node: nodes[prevIdx + 1] });
      } else if (skipped > 1) {
        slots.push({
          kind: 'gap',
          skippedCount: skipped,
          fromStopNumber: prevIdx + 2,
          toStopNumber: currentIdx,
        });
      }
    }
    slots.push({ kind: 'stop', node: nodes[currentIdx] });
  }

  return slots;
}

export interface BusProximityAlertConfig {
  busKey: string;
  busLabel: string;
  variantIndex: number;
  direction: 'forward' | 'return';
  stopIndex: number;
  stopName: string;
  thresholdStops: number;
  lastTriggeredTripKey: string | null;
  createdAtIso: string;
}

export interface BusProximityStatus {
  mode: 'LIVE_GPS' | 'SCHEDULED';
  stopsAway: number | null;
  etaMinutes: number;
  busPassedStop: boolean;
  shouldNotify: boolean;
  tripKey: string;
  summaryText: string;
  notificationTitle: string;
  notificationBody: string;
}

export function evaluateBusProximityForAlert(params: {
  busKey: string;
  busLabel: string;
  variantIndex: number;
  direction: 'forward' | 'return';
  stops: readonly string[];
  stopIndex: number;
  thresholdStops: number;
  matchedFleetBus: TrackedBusRecord | null;
  fleetRouteDistanceKm?: number | null;
  now?: Date;
}): BusProximityStatus {
  const {
    busKey,
    busLabel,
    variantIndex,
    direction,
    stops,
    stopIndex,
    thresholdStops,
    matchedFleetBus,
    fleetRouteDistanceKm,
    now = new Date(),
  } = params;

  const totalStops = Math.max(1, stops.length);
  const clampedStopIdx = Math.max(0, Math.min(stopIndex, totalStops - 1));
  const targetStopName = stops[clampedStopIdx] || stops[0] || 'your stop';
  const cleanBusLabel = busLabel.startsWith('Bus ') ? busLabel : `Bus ${busLabel}`;

  const arrivalEstimate = computeStopArrivalEstimate({
    busLabel: busLabel.replace(/^Bus\s+/, ''),
    stops,
    selectedStopIndex: clampedStopIdx,
    matchedFleetBus,
    fleetRouteDistanceKm,
    now,
  });

  // 1. Live GPS Mode: measure exact stop separation along the route
  if (matchedFleetBus && matchedFleetBus.trackingSource === 'LIVE_GPS') {
    let liveBusStopIdx = 0;

    if (matchedFleetBus.stops.length > 0) {
      let bestFleetIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < matchedFleetBus.stops.length; i++) {
        const fs = matchedFleetBus.stops[i];
        const d = haversineKm(matchedFleetBus.currentLat, matchedFleetBus.currentLng, fs.lat, fs.lng);
        if (d < bestDist) {
          bestDist = d;
          bestFleetIdx = i;
        }
      }
      const bestFleetStopName = normalizeLocationName(matchedFleetBus.stops[bestFleetIdx].name);
      const exactStopMatch = stops.findIndex(
        (s) => normalizeLocationName(s) === bestFleetStopName
      );
      if (exactStopMatch !== -1) {
        liveBusStopIdx = exactStopMatch;
      } else if (matchedFleetBus.stops.length > 1 && totalStops > 1) {
        const forwardRatio = bestFleetIdx / (matchedFleetBus.stops.length - 1);
        const directionalRatio = direction === 'return' ? 1 - forwardRatio : forwardRatio;
        liveBusStopIdx = Math.round(
          Math.max(0, Math.min(1, directionalRatio)) * (totalStops - 1)
        );
      }
    }

    const diff = clampedStopIdx - liveBusStopIdx;
    const busPassedStop = diff < 0;
    const stopsAway = busPassedStop ? null : diff;
    const shouldNotify = !busPassedStop && stopsAway !== null && stopsAway <= thresholdStops;

    const currentStopLabel = stops[liveBusStopIdx] || 'current route position';
    const tripKey = `LIVE:${matchedFleetBus.id}:${busKey}:${variantIndex}:${direction}:${clampedStopIdx}`;

    const summaryText = busPassedStop
      ? `Live GPS bus (${currentStopLabel}) has already passed ${targetStopName}.`
      : stopsAway === 0
      ? `Live GPS bus is currently at or arriving at ${targetStopName} (~${arrivalEstimate.etaMinutes} min).`
      : `Live GPS bus is ${stopsAway} ${stopsAway === 1 ? 'stop' : 'stops'} away at ${currentStopLabel} (~${arrivalEstimate.etaMinutes} min).`;

    const notificationTitle = `${cleanBusLabel} approaching ${targetStopName}`;
    const notificationBody =
      stopsAway === 0
        ? `${cleanBusLabel} is arriving at ${targetStopName} now (Live GPS).`
        : `${cleanBusLabel} is ${stopsAway} ${stopsAway === 1 ? 'stop' : 'stops'} away near ${currentStopLabel} (ETA ~${arrivalEstimate.etaMinutes} min).`;

    return {
      mode: 'LIVE_GPS',
      stopsAway,
      etaMinutes: arrivalEstimate.etaMinutes,
      busPassedStop,
      shouldNotify,
      tripKey,
      summaryText,
      notificationTitle,
      notificationBody,
    };
  }

  // 2. Scheduled Timetable Mode: estimate stops-equivalent from scheduled headway & segment speed
  const routeDistanceKm =
    fleetRouteDistanceKm ||
    matchedFleetBus?.distanceKm ||
    Math.min(28, Math.max(6, Math.round((totalStops - 1) * 2.2)));
  const fullTripMinutes = Math.max(
    12,
    Math.round((routeDistanceKm / 24) * 60 + Math.max(0, totalStops - 2))
  );
  const minutesPerStop = totalStops > 1 ? Math.max(1.5, fullTripMinutes / (totalStops - 1)) : 3;

  const estimatedStopsAway =
    arrivalEstimate.etaMinutes <= 1
      ? 0
      : Math.max(1, Math.ceil(arrivalEstimate.etaMinutes / minutesPerStop));

  const shouldNotify =
    arrivalEstimate.activeServiceWindow && estimatedStopsAway <= thresholdStops;

  const tripKey = `SCHED:${busKey}:${variantIndex}:${direction}:${clampedStopIdx}:${arrivalEstimate.nextArrivalClock}`;

  const summaryText = !arrivalEstimate.activeServiceWindow
    ? `Outside daily service hours (05:30 AM – 10:30 PM). Next scheduled arrival at ${arrivalEstimate.nextArrivalClock}.`
    : `Scheduled bus is ~${estimatedStopsAway} ${
        estimatedStopsAway === 1 ? 'stop' : 'stops'
      } away (~${arrivalEstimate.etaMinutes} min · Expected ${arrivalEstimate.nextArrivalClock}).`;

  const notificationTitle = `${cleanBusLabel} scheduled soon at ${targetStopName}`;
  const notificationBody = `${cleanBusLabel} is scheduled ~${estimatedStopsAway} ${
    estimatedStopsAway === 1 ? 'stop' : 'stops'
  } away (~${arrivalEstimate.etaMinutes} min, expected ${arrivalEstimate.nextArrivalClock}).`;

  return {
    mode: 'SCHEDULED',
    stopsAway: estimatedStopsAway,
    etaMinutes: arrivalEstimate.etaMinutes,
    busPassedStop: false,
    shouldNotify,
    tripKey,
    summaryText,
    notificationTitle,
    notificationBody,
  };
}

export interface ActiveBusRouteProgress {
  mode: 'LIVE_GPS' | 'SCHEDULED';
  progressFraction: number;
  fractionalStopIndex: number;
  nearestStopIndex: number;
  markerLabel: string;
  detailText: string;
  enRoute: boolean;
}

export function computeActiveBusRouteProgress(params: {
  busLabel: string;
  stops: readonly string[];
  selectedStopIndex: number;
  direction: 'forward' | 'return';
  matchedFleetBus: TrackedBusRecord | null;
  fleetRouteDistanceKm?: number | null;
  now?: Date;
}): ActiveBusRouteProgress {
  const {
    busLabel,
    stops,
    selectedStopIndex,
    direction,
    matchedFleetBus,
    fleetRouteDistanceKm,
    now = new Date(),
  } = params;

  const totalStops = Math.max(1, stops.length);
  const lastIdx = totalStops - 1;
  const clampedSelected = Math.max(0, Math.min(selectedStopIndex, lastIdx));

  // 1. Live GPS mode: project actual GPS coordinates onto the ordered route line
  if (matchedFleetBus && matchedFleetBus.trackingSource === 'LIVE_GPS') {
    let fractionalStopIndex = 0;

    if (matchedFleetBus.stops.length > 0 && lastIdx > 0) {
      let bestFleetIdx = 0;
      let bestDist = Infinity;
      for (let i = 0; i < matchedFleetBus.stops.length; i++) {
        const fs = matchedFleetBus.stops[i];
        const d = haversineKm(matchedFleetBus.currentLat, matchedFleetBus.currentLng, fs.lat, fs.lng);
        if (d < bestDist) {
          bestDist = d;
          bestFleetIdx = i;
        }
      }

      // Refine sub-segment offset between bestFleetIdx and its closer neighbor
      let fleetFractional = bestFleetIdx;
      const prevIdx = bestFleetIdx > 0 ? bestFleetIdx - 1 : null;
      const nextIdx = bestFleetIdx < matchedFleetBus.stops.length - 1 ? bestFleetIdx + 1 : null;
      if (prevIdx !== null || nextIdx !== null) {
        const prevDist =
          prevIdx !== null
            ? haversineKm(
                matchedFleetBus.currentLat,
                matchedFleetBus.currentLng,
                matchedFleetBus.stops[prevIdx].lat,
                matchedFleetBus.stops[prevIdx].lng
              )
            : Infinity;
        const nextDist =
          nextIdx !== null
            ? haversineKm(
                matchedFleetBus.currentLat,
                matchedFleetBus.currentLng,
                matchedFleetBus.stops[nextIdx].lat,
                matchedFleetBus.stops[nextIdx].lng
              )
            : Infinity;

        if (nextIdx !== null && nextDist <= prevDist) {
          const segLen = Math.max(
            0.05,
            haversineKm(
              matchedFleetBus.stops[bestFleetIdx].lat,
              matchedFleetBus.stops[bestFleetIdx].lng,
              matchedFleetBus.stops[nextIdx].lat,
              matchedFleetBus.stops[nextIdx].lng
            )
          );
          const ratio = Math.max(0, Math.min(0.49, bestDist / segLen));
          fleetFractional = bestFleetIdx + ratio;
        } else if (prevIdx !== null) {
          const segLen = Math.max(
            0.05,
            haversineKm(
              matchedFleetBus.stops[prevIdx].lat,
              matchedFleetBus.stops[prevIdx].lng,
              matchedFleetBus.stops[bestFleetIdx].lat,
              matchedFleetBus.stops[bestFleetIdx].lng
            )
          );
          const ratio = Math.max(0, Math.min(0.49, bestDist / segLen));
          fleetFractional = bestFleetIdx - ratio;
        }
      }

      const bestFleetName = normalizeLocationName(matchedFleetBus.stops[bestFleetIdx].name);
      const exactStopIdx = stops.findIndex((s) => normalizeLocationName(s) === bestFleetName);

      if (exactStopIdx !== -1) {
        const subOffset = fleetFractional - bestFleetIdx;
        const orientedOffset = direction === 'return' ? -subOffset : subOffset;
        fractionalStopIndex = Math.max(0, Math.min(lastIdx, exactStopIdx + orientedOffset));
      } else if (matchedFleetBus.stops.length > 1) {
        const forwardRatio = fleetFractional / (matchedFleetBus.stops.length - 1);
        const orientedRatio = direction === 'return' ? 1 - forwardRatio : forwardRatio;
        fractionalStopIndex = Math.max(0, Math.min(lastIdx, orientedRatio * lastIdx));
      }
    }

    const nearestStopIndex = Math.max(0, Math.min(lastIdx, Math.round(fractionalStopIndex)));
    const progressFraction = lastIdx > 0 ? fractionalStopIndex / lastIdx : 0;

    return {
      mode: 'LIVE_GPS',
      progressFraction,
      fractionalStopIndex,
      nearestStopIndex,
      markerLabel: 'Live Bus',
      detailText: `Live GPS near ${stops[nearestStopIndex] || 'corridor'}`,
      enRoute: true,
    };
  }

  // 2. Scheduled Timetable Mode: project active scheduled trip progress along the route
  const routeDistanceKm =
    fleetRouteDistanceKm ||
    matchedFleetBus?.distanceKm ||
    Math.min(28, Math.max(6, Math.round(Math.max(1, totalStops - 1) * 2.2)));
  const fullTripMinutes = Math.max(
    12,
    Math.round((routeDistanceKm / 24) * 60 + Math.max(0, totalStops - 2))
  );
  const travelMinutesFromOrigin =
    lastIdx > 0 ? Math.round((clampedSelected / lastIdx) * fullTripMinutes) : 0;

  const normalizedBusKey = busLabel.replace(/^Bus\s+/, '').trim().toUpperCase();
  const headwayMinutes = HIGH_FREQUENCY_BUS_NUMBERS.has(normalizedBusKey) ? 15 : 20;

  const serviceStart = new Date(now);
  serviceStart.setHours(5, 30, 0, 0);
  const serviceEnd = new Date(now);
  serviceEnd.setHours(22, 30, 0, 0);

  let nextTripDepMs: number | null = null;
  for (
    let depMs = serviceStart.getTime();
    depMs <= serviceEnd.getTime();
    depMs += headwayMinutes * 60_000
  ) {
    const arrMs = depMs + travelMinutesFromOrigin * 60_000;
    if (arrMs >= now.getTime()) {
      nextTripDepMs = depMs;
      break;
    }
  }

  if (
    nextTripDepMs !== null &&
    now.getTime() >= nextTripDepMs &&
    now.getTime() <= serviceEnd.getTime() + fullTripMinutes * 60_000
  ) {
    const elapsedMin = Math.max(0, (now.getTime() - nextTripDepMs) / 60_000);
    const progressFraction = Math.max(0, Math.min(1, elapsedMin / fullTripMinutes));
    const fractionalStopIndex = progressFraction * lastIdx;
    const nearestStopIndex = Math.max(0, Math.min(lastIdx, Math.round(fractionalStopIndex)));

    return {
      mode: 'SCHEDULED',
      progressFraction,
      fractionalStopIndex,
      nearestStopIndex,
      markerLabel: 'Sched. Bus',
      detailText: `Scheduled trip en route near ${stops[nearestStopIndex] || stops[0] || 'route'}`,
      enRoute: true,
    };
  }

  const nextClock =
    nextTripDepMs !== null
      ? formatClockTime(new Date(nextTripDepMs))
      : formatClockTime(new Date(serviceStart.getTime() + 24 * 60 * 60_000));

  return {
    mode: 'SCHEDULED',
    progressFraction: 0,
    fractionalStopIndex: 0,
    nearestStopIndex: 0,
    markerLabel: 'At Terminal',
    detailText: `Next scheduled departure from ${stops[0] || 'origin'} at ${nextClock}`,
    enRoute: false,
  };
}

/**
 * Maps any continuous stop index [0 .. totalStops - 1] onto the normalized [0 .. 1] span
 * of `visibleTimelineSlots`, accounting cleanly for collapsed 'gap' slots in Around-My-Stop mode.
 */
export function mapStopIndexToSlotRatio(
  fractionalStopIndex: number,
  slots: readonly VisibleTimelineSlot[]
): number {
  if (slots.length <= 1) return 0;

  const stopPositions: Array<{ stopIndex: number; slotIndex: number }> = [];
  slots.forEach((slot, slotIdx) => {
    if (slot.kind === 'stop') {
      stopPositions.push({ stopIndex: slot.node.index, slotIndex: slotIdx });
    }
  });

  if (stopPositions.length === 0) return 0;
  if (fractionalStopIndex <= stopPositions[0].stopIndex) {
    return stopPositions[0].slotIndex / (slots.length - 1);
  }
  const last = stopPositions[stopPositions.length - 1];
  if (fractionalStopIndex >= last.stopIndex) {
    return last.slotIndex / (slots.length - 1);
  }

  for (let i = 0; i < stopPositions.length - 1; i++) {
    const left = stopPositions[i];
    const right = stopPositions[i + 1];
    if (fractionalStopIndex >= left.stopIndex && fractionalStopIndex <= right.stopIndex) {
      const stopSpan = Math.max(1, right.stopIndex - left.stopIndex);
      const t = (fractionalStopIndex - left.stopIndex) / stopSpan;
      const interpolatedSlot = left.slotIndex + t * (right.slotIndex - left.slotIndex);
      return Math.max(0, Math.min(1, interpolatedSlot / (slots.length - 1)));
    }
  }

  return 0;
}

export interface GraphicalPathNode {
  index: number;
  x: number;
  y: number;
  row: number;
  rowReversed: boolean;
}

export interface GraphicalPathLayout {
  width: number;
  height: number;
  nodes: GraphicalPathNode[];
  fullPathD: string;
  boardingLegPathD: string;
  activeProgressPathD: string;
  busPoint: { x: number; y: number };
}

export function buildGraphicalRoutePath(params: {
  stopsCount: number;
  selectedStopIndex: number;
  fractionalBusIndex: number;
  columns?: number;
  width?: number;
  rowGap?: number;
  padX?: number;
  padY?: number;
}): GraphicalPathLayout {
  const {
    stopsCount,
    selectedStopIndex,
    fractionalBusIndex,
    columns = 4,
    width = 920,
    rowGap = 116,
    padX = 110,
    padY = 64,
  } = params;

  const count = Math.max(1, stopsCount);
  const cols = Math.max(2, Math.min(columns, count));
  const usableWidth = Math.max(120, width - padX * 2);
  const colStep = cols > 1 ? usableWidth / (cols - 1) : 0;

  const nodes: GraphicalPathNode[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const colInRow = i % cols;
    const rowReversed = row % 2 === 1;
    const visualCol = rowReversed ? cols - 1 - colInRow : colInRow;
    const x = count === 1 ? width / 2 : padX + visualCol * colStep;
    const y = padY + row * rowGap;
    nodes.push({ index: i, x, y, row, rowReversed });
  }

  const totalRows = Math.max(1, Math.ceil(count / cols));
  const height = padY + (totalRows - 1) * rowGap + 74;
  const arcRadius = rowGap / 2;

  const interpolateBetweenNodes = (
    a: GraphicalPathNode,
    b: GraphicalPathNode,
    t: number
  ): { x: number; y: number; isArc: boolean; sweepFlag: 0 | 1 } => {
    if (a.row === b.row) {
      return {
        x: a.x + (b.x - a.x) * t,
        y: a.y + (b.y - a.y) * t,
        isArc: false,
        sweepFlag: 1,
      };
    }
    // Row transition U-turn semicircle centered at (a.x, a.y + arcRadius)
    const sweepRight = !a.rowReversed; // row 0 (even) turns on right side; row 1 (odd) turns on left side
    const theta = sweepRight
      ? -Math.PI / 2 + t * Math.PI
      : -Math.PI / 2 - t * Math.PI;
    return {
      x: a.x + arcRadius * Math.cos(theta),
      y: a.y + arcRadius + arcRadius * Math.sin(theta),
      isArc: true,
      sweepFlag: sweepRight ? 1 : 0,
    };
  };

  const buildPathUpTo = (targetFloatIndex: number): { d: string; endPoint: { x: number; y: number } } => {
    const clamped = Math.max(0, Math.min(count - 1, targetFloatIndex));
    if (count === 1) {
      return {
        d: `M ${nodes[0].x.toFixed(1)} ${nodes[0].y.toFixed(1)}`,
        endPoint: { x: nodes[0].x, y: nodes[0].y },
      };
    }

    const parts: string[] = [`M ${nodes[0].x.toFixed(1)} ${nodes[0].y.toFixed(1)}`];
    const wholeSteps = Math.floor(clamped);
    const remainder = clamped - wholeSteps;

    for (let i = 0; i < wholeSteps; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      if (a.row === b.row) {
        parts.push(`L ${b.x.toFixed(1)} ${b.y.toFixed(1)}`);
      } else {
        const sweepFlag = !a.rowReversed ? 1 : 0;
        parts.push(
          `A ${arcRadius.toFixed(1)} ${arcRadius.toFixed(1)} 0 0 ${sweepFlag} ${b.x.toFixed(1)} ${b.y.toFixed(1)}`
        );
      }
    }

    let endPoint = { x: nodes[wholeSteps].x, y: nodes[wholeSteps].y };
    if (remainder > 0.001 && wholeSteps < count - 1) {
      const a = nodes[wholeSteps];
      const b = nodes[wholeSteps + 1];
      const pt = interpolateBetweenNodes(a, b, remainder);
      endPoint = { x: pt.x, y: pt.y };
      if (pt.isArc) {
        parts.push(
          `A ${arcRadius.toFixed(1)} ${arcRadius.toFixed(1)} 0 0 ${pt.sweepFlag} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`
        );
      } else {
        parts.push(`L ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`);
      }
    }

    return { d: parts.join(' '), endPoint };
  };

  const full = buildPathUpTo(count - 1);
  const boarding = buildPathUpTo(selectedStopIndex);
  const active = buildPathUpTo(fractionalBusIndex);

  return {
    width,
    height,
    nodes,
    fullPathD: full.d,
    boardingLegPathD: boarding.d,
    activeProgressPathD: active.d,
    busPoint: active.endPoint,
  };
}

const KNOWN_COIMBATORE_STOP_COORDS: Record<string, { lat: number; lng: number }> = {
  maruthamalai: { lat: 11.0456, lng: 76.8511 },
  'law college': { lat: 11.0422, lng: 76.8725 },
  'bharathiyar university': { lat: 11.0389, lng: 76.8809 },
  kalveerampalayam: { lat: 11.0324, lng: 76.8902 },
  vadavalli: { lat: 11.0247, lng: 76.9016 },
  'pn pudur': { lat: 11.0218, lng: 76.9188 },
  tnau: { lat: 11.0156, lng: 76.9312 },
  gct: { lat: 11.0185, lng: 76.9362 },
  'gandhi park': { lat: 11.0048, lng: 76.9522 },
  'poo market': { lat: 11.0038, lng: 76.9577 },
  'flower market': { lat: 11.0038, lng: 76.9577 },
  gandhipuram: { lat: 11.0183, lng: 76.9674 },
  'ramakrishna hospital': { lat: 11.0235, lng: 76.9742 },
  avarampalayam: { lat: 11.0258, lng: 76.9765 },
  ondipudur: { lat: 11.0053, lng: 77.0615 },
  singanallur: { lat: 11.0014, lng: 77.0282 },
  ramanathapuram: { lat: 10.9985, lng: 76.9958 },
  'railway station': { lat: 10.9968, lng: 76.9669 },
  'town hall': { lat: 10.9963, lng: 76.9614 },
  'esi hospital': { lat: 11.0048, lng: 77.0184 },
  'hope college': { lat: 11.0254, lng: 77.0159 },
  peelamedu: { lat: 11.0244, lng: 77.0029 },
  'lakshmi mills': { lat: 11.0124, lng: 76.9854 },
  'saibaba colony': { lat: 11.0285, lng: 76.9482 },
  'north coimbatore': { lat: 11.0176, lng: 76.9562 },
  'vellakinar pirivu': { lat: 11.0641, lng: 76.9433 },
  thudiyalur: { lat: 11.0801, lng: 76.9412 },
  'press colony': { lat: 11.1489, lng: 76.9395 },
  perur: { lat: 10.9766, lng: 76.9147 },
  telungupalayam: { lat: 10.9852, lng: 76.9355 },
  kannapanagar: { lat: 11.0402, lng: 76.9609 },
  polytechnic: { lat: 11.0283, lng: 77.0124 },
  ganapathy: { lat: 11.0357, lng: 76.9788 },
  ukkadam: { lat: 10.9896, lng: 76.9628 },
  kuniamuthur: { lat: 10.9589, lng: 76.9522 },
  sundakamuthur: { lat: 10.9542, lng: 76.9389 },
  kovaipudur: { lat: 10.9317, lng: 76.9325 },
  madukkarai: { lat: 10.9032, lng: 76.9465 },
  thirumalayampalayam: { lat: 10.8548, lng: 76.9056 },
  podanur: { lat: 10.9623, lng: 76.9937 },
  selvapuram: { lat: 10.9885, lng: 76.9438 },
  chettipalayam: { lat: 10.9016, lng: 77.0319 },
  chinthamanipudur: { lat: 11.0061, lng: 77.0785 },
  edayarpalayam: { lat: 11.0459, lng: 76.9159 },
  kanuvai: { lat: 11.0748, lng: 76.9041 },
  'anuvavi subramani temple': { lat: 11.1035, lng: 76.8672 },
  'premier mills': { lat: 10.9094, lng: 76.9892 },
  arisipalayam: { lat: 10.8691, lng: 77.0015 },
  kinathukadavu: { lat: 10.8224, lng: 77.0188 },
  kasturipalayam: { lat: 11.1585, lng: 76.9522 },
  vellamadai: { lat: 11.1782, lng: 76.9854 },
  'state bank colony': { lat: 11.0061, lng: 76.9693 },
  'nggo colony': { lat: 11.0879, lng: 76.9462 },
  kommandamparai: { lat: 10.8924, lng: 76.8672 },
  velanthavalam: { lat: 10.8712, lng: 76.8354 },
  saravanampatti: { lat: 11.0797, lng: 77.0012 },
  keeranatham: { lat: 11.1069, lng: 77.0031 },
  kallipalayam: { lat: 11.1195, lng: 77.0284 },
  sungam: { lat: 10.9924, lng: 76.9781 },
  uppilipalayam: { lat: 11.0091, lng: 76.9936 },
  sitra: { lat: 11.0329, lng: 77.0378 },
  airport: { lat: 11.03, lng: 77.0434 },
  aerodrome: { lat: 11.03, lng: 77.0434 },
  chinniampalayam: { lat: 11.0486, lng: 77.0642 },
  kalapatti: { lat: 11.0695, lng: 77.0342 },
  'psg arts college': { lat: 11.0334, lng: 77.0337 },
  sulur: { lat: 11.0287, lng: 77.1258 },
  'kovai medical center': { lat: 11.0371, lng: 77.0384 },
  'sivananda colony': { lat: 11.0238, lng: 76.9609 },
  perianaickanpalayam: { lat: 11.1489, lng: 76.9412 },
  eachanari: { lat: 10.9278, lng: 76.9815 },
  vellalore: { lat: 10.9691, lng: 77.0258 },
  nanjundapuram: { lat: 10.9762, lng: 76.9951 },
  thondamuthur: { lat: 10.9899, lng: 76.8442 },
  sowripalayam: { lat: 11.0088, lng: 77.0046 },
  'tambaram sanatorium': { lat: 12.9317, lng: 80.1277 },
  chromepet: { lat: 12.9516, lng: 80.1462 },
  'guindy kathipara': { lat: 13.0067, lng: 80.2039 },
  'anna university': { lat: 13.0115, lng: 80.2363 },
  adyar: { lat: 13.0012, lng: 80.2565 },
  mylapore: { lat: 13.0368, lng: 80.2676 },
  'broadway terminus': { lat: 13.0894, lng: 80.2837 },
  kelambakkam: { lat: 12.7897, lng: 80.2211 },
  sholinganallur: { lat: 12.901, lng: 80.2279 },
  'tidel park taramani': { lat: 12.9896, lng: 80.2485 },
  santhome: { lat: 13.0338, lng: 80.2775 },
  'koyambedu cmbt': { lat: 13.0694, lng: 80.1948 },
  vadapalani: { lat: 13.0508, lng: 80.2121 },
  guindy: { lat: 13.0067, lng: 80.2206 },
  velachery: { lat: 12.9815, lng: 80.218 },
  thiruvanmiyur: { lat: 12.983, lng: 80.2594 },
  'periyar bus stand': { lat: 9.9143, lng: 78.1135 },
  goripalayam: { lat: 9.9301, lng: 78.1286 },
  'kk nagar': { lat: 9.9355, lng: 78.1445 },
  'mattuthavani integrated terminal': { lat: 9.9442, lng: 78.1618 },
  'trichy central bus stand': { lat: 10.7995, lng: 78.6808 },
  'chathram bus stand': { lat: 10.8322, lng: 78.6939 },
  thiruvanaikaval: { lat: 10.854, lng: 78.7042 },
  'srirangam rajagopuram': { lat: 10.8625, lng: 78.6931 },
};

export interface RouteMapPoint {
  index: number;
  name: string;
  lat: number;
  lng: number;
  estimated: boolean;
}

export interface RouteMapTrack {
  points: RouteMapPoint[];
  hasExactCorridorCoords: boolean;
}

export function buildRouteMapTrack(params: {
  stops: readonly string[];
  matchedFleetBus: TrackedBusRecord | null;
}): RouteMapTrack {
  const { stops, matchedFleetBus } = params;
  if (stops.length === 0) {
    return { points: [], hasExactCorridorCoords: false };
  }

  const fleetCoordByName = new Map<string, { lat: number; lng: number }>();
  if (matchedFleetBus) {
    for (const fs of matchedFleetBus.stops) {
      fleetCoordByName.set(normalizeLocationName(fs.name), { lat: fs.lat, lng: fs.lng });
    }
  }

  let exactMatches = 0;
  const wasKnown: boolean[] = new Array(stops.length).fill(false);
  const rawCoords: Array<{ lat: number; lng: number } | null> = stops.map((stopName, idx) => {
    const norm = normalizeLocationName(stopName);
    const fleetHit = fleetCoordByName.get(norm);
    if (fleetHit) {
      exactMatches += 1;
      wasKnown[idx] = true;
      return fleetHit;
    }
    const knownHit = KNOWN_COIMBATORE_STOP_COORDS[norm];
    if (knownHit) {
      exactMatches += 1;
      wasKnown[idx] = true;
      return knownHit;
    }
    return null;
  });

  // Ensure endpoints have coordinates (fallback to Gandhipuram -> Singanallur corridor if unmapped rural stop)
  if (!rawCoords[0] && !rawCoords[rawCoords.length - 1]) {
    rawCoords[0] = { lat: 11.0183, lng: 76.9674 }; // Gandhipuram
    if (rawCoords.length > 1) {
      rawCoords[rawCoords.length - 1] = { lat: 11.0014, lng: 77.0282 }; // Singanallur
    }
  } else if (!rawCoords[0]) {
    const last = rawCoords[rawCoords.length - 1]!;
    rawCoords[0] = { lat: last.lat + 0.018, lng: last.lng - 0.028 };
  } else if (!rawCoords[rawCoords.length - 1] && rawCoords.length > 1) {
    const first = rawCoords[0]!;
    rawCoords[rawCoords.length - 1] = { lat: first.lat - 0.018, lng: first.lng + 0.028 };
  }

  // Linearly fill any missing intermediate stop coordinates between nearest known neighbors
  const resolved: RouteMapPoint[] = new Array(stops.length);
  let lastKnownIdx = 0;
  for (let i = 0; i < stops.length; i++) {
    if (rawCoords[i]) {
      if (i > lastKnownIdx + 1) {
        const start = rawCoords[lastKnownIdx]!;
        const end = rawCoords[i]!;
        const span = i - lastKnownIdx;
        for (let k = lastKnownIdx + 1; k < i; k++) {
          const t = (k - lastKnownIdx) / span;
          resolved[k] = {
            index: k,
            name: stops[k],
            lat: start.lat + (end.lat - start.lat) * t,
            lng: start.lng + (end.lng - start.lng) * t,
            estimated: true,
          };
        }
      }
      resolved[i] = {
        index: i,
        name: stops[i],
        lat: rawCoords[i]!.lat,
        lng: rawCoords[i]!.lng,
        estimated: !wasKnown[i],
      };
      lastKnownIdx = i;
    }
  }

  // For circular 1-stop routes, generate a gentle small loop around the hub so the bus glides smoothly
  if (resolved.length === 1) {
    const center = resolved[0];
    return {
      points: [
        center,
        { index: 1, name: `${center.name} Loop East`, lat: center.lat + 0.004, lng: center.lng + 0.005, estimated: true },
        { index: 2, name: `${center.name} Loop South`, lat: center.lat - 0.004, lng: center.lng + 0.003, estimated: true },
        { index: 3, name: center.name, lat: center.lat, lng: center.lng, estimated: true },
      ],
      hasExactCorridorCoords: exactMatches >= 1,
    };
  }

  return {
    points: resolved,
    hasExactCorridorCoords: exactMatches >= 2 || Boolean(matchedFleetBus && matchedFleetBus.stops.length >= 2),
  };
}

export function interpolateCoordAlongPolyline(
  points: readonly RouteMapPoint[],
  progressFraction: number
): { lat: number; lng: number; headingDeg: number; nearestStopIndex: number } {
  if (points.length === 0) {
    return { lat: 11.0183, lng: 76.9674, headingDeg: 90, nearestStopIndex: 0 };
  }
  if (points.length === 1) {
    return { lat: points[0].lat, lng: points[0].lng, headingDeg: 90, nearestStopIndex: 0 };
  }

  const clamped = Math.max(0, Math.min(1, progressFraction));
  const scaled = clamped * (points.length - 1);
  const segIdx = Math.min(points.length - 2, Math.floor(scaled));
  const t = scaled - segIdx;

  const a = points[segIdx];
  const b = points[segIdx + 1];
  const lat = a.lat + (b.lat - a.lat) * t;
  const lng = a.lng + (b.lng - a.lng) * t;

  const dLat = b.lat - a.lat;
  const dLng = b.lng - a.lng;
  const headingDeg = (Math.atan2(dLng, dLat) * 180) / Math.PI;
  const nearestStopIndex = Math.round(scaled);

  return { lat, lng, headingDeg, nearestStopIndex };
}




