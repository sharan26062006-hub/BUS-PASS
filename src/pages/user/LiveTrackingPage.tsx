import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import { io, Socket } from 'socket.io-client';
import {
  ArrowLeftRight,
  ArrowRight,
  Bell,
  BellOff,
  BellRing,
  Bus,
  Clock,
  Compass,
  GitCommitHorizontal,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  Navigation,
  Pause,
  Play,
  Radio,
  Search,
} from 'lucide-react';
import { api, getInMemoryAuthToken } from '../../lib/api.ts';
import { getApiOrigin } from '../../lib/platform.ts';
import { useToast } from '../../context/ToastContext.tsx';
import {
  OFFICIAL_BUS_ROUTES,
  type OfficialBusRouteEntry,
  buildOfficialRouteEntry,
  normalizeLocationName,
} from '../../data/officialBusRoutes.ts';
import {
  type BusProximityAlertConfig,
  type OfficialBusOption,
  type TrackedBusRecord,
  buildGraphicalRoutePath,
  buildOfficialBusOptions,
  buildRouteMapTrack,
  buildVisibleTimelineSlots,
  computeActiveBusRouteProgress,
  computeStopArrivalEstimate,
  computeTimelineStopNodes,
  evaluateBusProximityForAlert,
  findMatchingTrackedBusForOfficialNumber,
  interpolateCoordAlongPolyline,
  mapStopIndexToSlotRatio,
} from '../../utils/busTrackingUtils.ts';

const ALERT_STORAGE_KEY = 'tnbus_notify_alert_v1';

type BrowserNotifyPermission = NotificationPermission | 'unsupported';

function readBrowserNotifyPermission(): BrowserNotifyPermission {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return 'unsupported';
  }
  return Notification.permission;
}

export default function LiveTrackingPage() {
  const { showToast } = useToast();
  const mapContainerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const layerGroupRef = useRef<L.LayerGroup | null>(null);

  const [trackedBuses, setTrackedBuses] = useState<TrackedBusRecord[]>([]);
  const [officialRoutes, setOfficialRoutes] = useState<readonly OfficialBusRouteEntry[]>(
    OFFICIAL_BUS_ROUTES
  );
  const [loadingRoutes, setLoadingRoutes] = useState(true);

  const desktopTimelineScrollRef = useRef<HTMLDivElement | null>(null);
  const desktopStopRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const desktopBusMarkerRef = useRef<HTMLDivElement | null>(null);
  const mobileStopRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const mobileBusMarkerRef = useRef<HTMLDivElement | null>(null);

  const [busSearch, setBusSearch] = useState('');
  const [selectedKey, setSelectedKey] = useState<string>('official:1');
  const [variantIndex, setVariantIndex] = useState<number>(0);
  const [direction, setDirection] = useState<'forward' | 'return'>('forward');
  const [selectedStopIndex, setSelectedStopIndex] = useState<number>(0);
  const [focusAroundSelected, setFocusAroundSelected] = useState<boolean>(false);
  const [centerTarget, setCenterTarget] = useState<'bus' | 'stop'>('bus');
  const [routeViewMode, setRouteViewMode] = useState<'timeline' | 'map'>('timeline');
  const [busMotionPlaying, setBusMotionPlaying] = useState<boolean>(() => {
    if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
      return !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
    return true;
  });

  const busMarkerRef = useRef<L.Marker | null>(null);
  const busAnimFractionRef = useRef<number>(0);
  const [animatedBusFraction, setAnimatedBusFraction] = useState<number>(0);

  const [passengerLoc, setPassengerLoc] = useState<{ lat: number; lng: number } | null>(null);
  const [broadcasting, setBroadcasting] = useState(false);
  const [clockTick, setClockTick] = useState<number>(() => Date.now());

  const [activeAlert, setActiveAlert] = useState<BusProximityAlertConfig | null>(() => {
    try {
      const raw = window.localStorage.getItem(ALERT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed.busKey === 'string' ? parsed : null;
    } catch {
      return null;
    }
  });
  const [notifyThresholdStops, setNotifyThresholdStops] = useState<number>(() =>
    activeAlert?.thresholdStops && activeAlert.thresholdStops >= 1 && activeAlert.thresholdStops <= 5
      ? activeAlert.thresholdStops
      : 2
  );
  const [notifyPermission, setNotifyPermission] = useState<BrowserNotifyPermission>(() =>
    readBrowserNotifyPermission()
  );
  const [lastTriggeredNotice, setLastTriggeredNotice] = useState<{
    title: string;
    body: string;
    firedAtLabel: string;
  } | null>(null);

  // Persist active alert safely across refreshes
  useEffect(() => {
    try {
      if (activeAlert) {
        window.localStorage.setItem(ALERT_STORAGE_KEY, JSON.stringify(activeAlert));
      } else {
        window.localStorage.removeItem(ALERT_STORAGE_KEY);
      }
    } catch {
      // Ignore storage quota errors in restricted frames
    }
  }, [activeAlert]);

  // Periodic refresh for scheduled & live ETA countdowns (faster while an alert is armed)
  useEffect(() => {
    const intervalMs = activeAlert ? 10_000 : 30_000;
    const timer = setInterval(() => setClockTick(Date.now()), intervalMs);
    return () => clearInterval(timer);
  }, [activeAlert]);

  // Load both tracked fleet buses (/tracking/buses) and official routes (/routes/official)
  useEffect(() => {
    let active = true;

    Promise.all([
      api.get('/tracking/buses').catch(() => ({ data: { buses: [] } })),
      api.get('/routes/official').catch(() => ({ data: { routes: [] } })),
    ])
      .then(([busesRes, officialRes]) => {
        if (!active) return;

        const busList: TrackedBusRecord[] = busesRes.data?.buses || [];
        setTrackedBuses(busList);

        const apiOfficial = officialRes.data?.routes;
        if (Array.isArray(apiOfficial) && apiOfficial.length > 0) {
          const mapped = apiOfficial.map((r: any) =>
            buildOfficialRouteEntry(r.routeOrder, r.busNo, r.from, r.to, {
              stops: Array.isArray(r.stops) ? r.stops : [],
              stopsVerified: Boolean(r.stopsVerified),
              isBidirectional: Boolean(r.isBidirectional),
              isCircular: Boolean(r.isCircular),
            })
          );
          setOfficialRoutes(mapped);
        }
      })
      .finally(() => {
        if (active) setLoadingRoutes(false);
      });

    const socket: Socket = io(getApiOrigin() || undefined, {
      auth: { token: getInMemoryAuthToken() || '' },
      withCredentials: true,
    });

    socket.on('bus:location', (updatedBus: Partial<TrackedBusRecord> & { id: number }) => {
      setTrackedBuses((prev) =>
        prev.map((b) => (b.id === updatedBus.id ? { ...b, ...updatedBus } : b))
      );
      setClockTick(Date.now());
    });

    return () => {
      active = false;
      socket.disconnect();
    };
  }, []);

  const officialBusOptions = useMemo<OfficialBusOption[]>(
    () => buildOfficialBusOptions(officialRoutes),
    [officialRoutes]
  );

  // Filter Bus Number options cleanly by search term (bus number, From, To, or stop name)
  const filteredOfficialOptions = useMemo(() => {
    const q = normalizeLocationName(busSearch);
    if (!q) return officialBusOptions;
    return officialBusOptions.filter((opt) => {
      if (normalizeLocationName(opt.busNumber).includes(q)) return true;
      return opt.variants.some(
        (v) =>
          normalizeLocationName(v.from).includes(q) ||
          normalizeLocationName(v.to).includes(q) ||
          v.normalizedStops.some((s) => s.includes(q))
      );
    });
  }, [officialBusOptions, busSearch]);

  const filteredFleetOptions = useMemo(() => {
    const q = normalizeLocationName(busSearch);
    if (!q) return trackedBuses;
    return trackedBuses.filter(
      (b) =>
        normalizeLocationName(b.routeCode).includes(q) ||
        normalizeLocationName(b.busNumber).includes(q) ||
        normalizeLocationName(b.routeName).includes(q) ||
        normalizeLocationName(b.source).includes(q) ||
        normalizeLocationName(b.destination).includes(q) ||
        b.stops.some((s) => normalizeLocationName(s.name).includes(q))
    );
  }, [trackedBuses, busSearch]);

  useEffect(() => {
    if (!busSearch.trim()) return;
    const matchesCurrent =
      filteredOfficialOptions.some((o) => `official:${o.busNumber}` === selectedKey) ||
      filteredFleetOptions.some((b) => `fleet:${b.id}` === selectedKey);
    if (!matchesCurrent) {
      if (filteredOfficialOptions.length > 0) {
        setSelectedKey(`official:${filteredOfficialOptions[0].busNumber}`);
        setVariantIndex(0);
        setDirection('forward');
        setSelectedStopIndex(0);
      } else if (filteredFleetOptions.length > 0) {
        setSelectedKey(`fleet:${filteredFleetOptions[0].id}`);
        setVariantIndex(0);
        setDirection('forward');
        setSelectedStopIndex(0);
      }
    }
  }, [busSearch, filteredOfficialOptions, filteredFleetOptions, selectedKey]);

  // Resolve active bus selection (Official Bus Number OR Fleet Corridor Bus)
  const resolvedSelection = useMemo(() => {
    if (selectedKey.startsWith('fleet:')) {
      const id = Number(selectedKey.slice('fleet:'.length));
      const fleetBus = trackedBuses.find((b) => b.id === id) || trackedBuses[0] || null;
      if (fleetBus) {
        const orderedStops = [...fleetBus.stops]
          .sort((a, b) => a.order - b.order)
          .map((s) => s.name);
        const canReverse = orderedStops.length >= 2;
        const directionalStops =
          direction === 'return' && canReverse ? [...orderedStops].reverse() : orderedStops;
        const fromLabel = directionalStops[0] || fleetBus.source;
        const toLabel = directionalStops[directionalStops.length - 1] || fleetBus.destination;

        return {
          type: 'FLEET' as const,
          busLabel: `${fleetBus.routeCode} (${fleetBus.busNumber})`,
          routeSubtitle: fleetBus.routeName,
          from: fromLabel,
          to: toLabel,
          stops: directionalStops.length > 0 ? directionalStops : [fleetBus.source, fleetBus.destination],
          stopsVerified: directionalStops.length >= 2,
          isBidirectional: canReverse,
          isCircular: false,
          variants: [] as OfficialBusRouteEntry[],
          matchedFleetBus: fleetBus,
          fleetRouteDistanceKm: fleetBus.distanceKm ?? null,
        };
      }
    }

    const targetBusNum = selectedKey.startsWith('official:')
      ? selectedKey.slice('official:'.length)
      : '1';
    const officialOpt =
      officialBusOptions.find((o) => o.busNumber === targetBusNum) || officialBusOptions[0];

    if (!officialOpt) {
      return null;
    }

    const activeVariant =
      officialOpt.variants[Math.min(variantIndex, officialOpt.variants.length - 1)] ||
      officialOpt.variants[0];

    const baseStops =
      activeVariant.stopsVerified && activeVariant.stops.length > 0
        ? [...activeVariant.stops]
        : activeVariant.isCircular
        ? [activeVariant.from]
        : [activeVariant.from, activeVariant.to];

    const canReverse = activeVariant.isBidirectional && !activeVariant.isCircular && baseStops.length >= 2;
    const directionalStops =
      direction === 'return' && canReverse ? [...baseStops].reverse() : baseStops;

    const fromLabel = directionalStops[0] || activeVariant.from;
    const toLabel = directionalStops[directionalStops.length - 1] || activeVariant.to;

    const matchedFleetBus = findMatchingTrackedBusForOfficialNumber(
      officialOpt.busNumber,
      trackedBuses
    );

    return {
      type: 'OFFICIAL' as const,
      busLabel: `Bus ${officialOpt.busNumber}`,
      routeSubtitle: `${activeVariant.from} — ${activeVariant.to}`,
      from: fromLabel,
      to: toLabel,
      stops: directionalStops,
      stopsVerified: activeVariant.stopsVerified,
      isBidirectional: canReverse,
      isCircular: activeVariant.isCircular,
      variants: officialOpt.variants,
      matchedFleetBus,
      fleetRouteDistanceKm: matchedFleetBus?.distanceKm ?? null,
    };
  }, [selectedKey, variantIndex, direction, officialBusOptions, trackedBuses]);

  // Keep selectedStopIndex strictly within the current bus route's stop list
  const activeStops = resolvedSelection?.stops || [];
  const safeStopIndex = Math.min(selectedStopIndex, Math.max(0, activeStops.length - 1));
  const selectedStopName = activeStops[safeStopIndex] || '';

  const handleSelectBusKey = (nextKey: string) => {
    setSelectedKey(nextKey);
    setVariantIndex(0);
    setDirection('forward');
    setSelectedStopIndex(0);
    setCenterTarget('bus');
  };

  const handleVariantChange = (idx: number) => {
    setVariantIndex(idx);
    setDirection('forward');
    setSelectedStopIndex(0);
    setCenterTarget('bus');
  };

  const handleDirectionToggle = (nextDir: 'forward' | 'return') => {
    setDirection(nextDir);
    setSelectedStopIndex(0);
    setCenterTarget('bus');
  };

  const handleSelectBoardingStop = (nextStopIndex: number) => {
    setSelectedStopIndex(nextStopIndex);
    setCenterTarget('stop');
  };

  // Compute arrival ETA (Live GPS if connected & recent, otherwise Scheduled Timetable)
  const arrivalEstimate = useMemo(() => {
    if (!resolvedSelection || activeStops.length === 0) return null;
    return computeStopArrivalEstimate({
      busLabel: resolvedSelection.busLabel.replace(/^Bus\s+/, ''),
      stops: activeStops,
      selectedStopIndex: safeStopIndex,
      matchedFleetBus: resolvedSelection.matchedFleetBus,
      fleetRouteDistanceKm: resolvedSelection.fleetRouteDistanceKm,
      now: new Date(clockTick),
    });
  }, [resolvedSelection, activeStops, safeStopIndex, clockTick]);

  // Dynamically compute per-stop states & responsive timeline slots anchored to selected boarding stop
  const timelineNodes = useMemo(
    () =>
      computeTimelineStopNodes({
        stops: activeStops,
        selectedStopIndex: safeStopIndex,
        arrivalEstimate,
        matchedFleetBus: resolvedSelection?.matchedFleetBus || null,
        fleetRouteDistanceKm: resolvedSelection?.fleetRouteDistanceKm ?? null,
        now: new Date(clockTick),
      }),
    [activeStops, safeStopIndex, arrivalEstimate, resolvedSelection, clockTick]
  );

  const visibleTimelineSlots = useMemo(
    () => buildVisibleTimelineSlots(timelineNodes, safeStopIndex, focusAroundSelected),
    [timelineNodes, safeStopIndex, focusAroundSelected]
  );

  // Compute real-time or scheduled active bus progress position along the route line
  const activeBusProgress = useMemo(() => {
    if (!resolvedSelection || activeStops.length === 0) return null;
    return computeActiveBusRouteProgress({
      busLabel: resolvedSelection.busLabel,
      stops: activeStops,
      selectedStopIndex: safeStopIndex,
      direction,
      matchedFleetBus: resolvedSelection.matchedFleetBus,
      fleetRouteDistanceKm: resolvedSelection.fleetRouteDistanceKm,
      now: new Date(clockTick),
    });
  }, [resolvedSelection, activeStops, safeStopIndex, direction, clockTick]);

  const activeBusSlotRatio = useMemo(() => {
    if (!activeBusProgress) return 0;
    return mapStopIndexToSlotRatio(activeBusProgress.fractionalStopIndex, visibleTimelineSlots);
  }, [activeBusProgress, visibleTimelineSlots]);

  const mapBus = resolvedSelection?.matchedFleetBus || null;

  const routeMapTrack = useMemo(
    () =>
      buildRouteMapTrack({
        stops: activeStops,
        matchedFleetBus: mapBus,
      }),
    [activeStops, mapBus]
  );

  // Sync baseline bus animation position when switching routes/directions
  useEffect(() => {
    const startFrac = activeBusProgress?.progressFraction ?? 0.08;
    const initial = startFrac > 0 ? startFrac : 0.06;
    busAnimFractionRef.current = initial;
    setAnimatedBusFraction(initial);
  }, [selectedKey, variantIndex, direction]);

  const animatedGraphicFractionalIndex = useMemo(() => {
    const lastIdx = Math.max(0, activeStops.length - 1);
    if (lastIdx === 0) return 0;
    if (activeBusProgress?.mode === 'LIVE_GPS') {
      return activeBusProgress.fractionalStopIndex;
    }
    return Math.max(0, Math.min(lastIdx, animatedBusFraction * lastIdx));
  }, [activeStops.length, activeBusProgress, animatedBusFraction]);

  const desktopGraphicalPath = useMemo(() => {
    if (activeStops.length === 0) return null;
    return buildGraphicalRoutePath({
      stopsCount: activeStops.length,
      selectedStopIndex: safeStopIndex,
      fractionalBusIndex: animatedGraphicFractionalIndex,
      columns: 4,
      width: 920,
      rowGap: 120,
      padX: 115,
      padY: 64,
    });
  }, [activeStops.length, safeStopIndex, animatedGraphicFractionalIndex]);

  const mobileGraphicalPath = useMemo(() => {
    if (activeStops.length === 0) return null;
    return buildGraphicalRoutePath({
      stopsCount: activeStops.length,
      selectedStopIndex: safeStopIndex,
      fractionalBusIndex: animatedGraphicFractionalIndex,
      columns: 2,
      width: 400,
      rowGap: 112,
      padX: 84,
      padY: 58,
    });
  }, [activeStops.length, safeStopIndex, animatedGraphicFractionalIndex]);

  const centerDesktopTimelineOn = (target: 'bus' | 'stop', stopIdx = safeStopIndex) => {
    const container = desktopTimelineScrollRef.current;
    if (!container) return;

    const targetEl =
      target === 'bus' ? desktopBusMarkerRef.current : desktopStopRefs.current[stopIdx];
    if (!targetEl) return;

    const cRect = container.getBoundingClientRect();
    const eRect = targetEl.getBoundingClientRect();
    const centerOffset = eRect.left - cRect.left + container.scrollLeft + eRect.width / 2;
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    const nextScrollLeft = Math.max(0, Math.min(maxScroll, centerOffset - container.clientWidth / 2));

    container.scrollTo({
      left: nextScrollLeft,
      behavior: 'smooth',
    });
  };

  // Smoothly center either the active bus progress or selected boarding stop inside the horizontal timeline
  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => {
      centerDesktopTimelineOn(centerTarget, safeStopIndex);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [
    centerTarget,
    safeStopIndex,
    selectedKey,
    variantIndex,
    direction,
    focusAroundSelected,
    activeBusSlotRatio,
  ]);

  // Evaluate armed 'Notify me' alert independently of current dropdown view
  const armedAlertStatus = useMemo(() => {
    if (!activeAlert) return null;

    if (activeAlert.busKey.startsWith('fleet:')) {
      const id = Number(activeAlert.busKey.slice('fleet:'.length));
      const fleetBus = trackedBuses.find((b) => b.id === id) || null;
      if (!fleetBus) return null;
      const ordered = [...fleetBus.stops].sort((a, b) => a.order - b.order).map((s) => s.name);
      const canReverse = ordered.length >= 2;
      const directional =
        activeAlert.direction === 'return' && canReverse ? [...ordered].reverse() : ordered;
      const stops = directional.length > 0 ? directional : [fleetBus.source, fleetBus.destination];
      return evaluateBusProximityForAlert({
        busKey: activeAlert.busKey,
        busLabel: `${fleetBus.routeCode} (${fleetBus.busNumber})`,
        variantIndex: 0,
        direction: activeAlert.direction,
        stops,
        stopIndex: activeAlert.stopIndex,
        thresholdStops: activeAlert.thresholdStops,
        matchedFleetBus: fleetBus,
        fleetRouteDistanceKm: fleetBus.distanceKm ?? null,
        now: new Date(clockTick),
      });
    }

    const targetBusNum = activeAlert.busKey.startsWith('official:')
      ? activeAlert.busKey.slice('official:'.length)
      : activeAlert.busKey;
    const officialOpt = officialBusOptions.find((o) => o.busNumber === targetBusNum);
    if (!officialOpt) return null;

    const variant =
      officialOpt.variants[Math.min(activeAlert.variantIndex, officialOpt.variants.length - 1)] ||
      officialOpt.variants[0];
    const baseStops =
      variant.stopsVerified && variant.stops.length > 0
        ? [...variant.stops]
        : variant.isCircular
        ? [variant.from]
        : [variant.from, variant.to];
    const canReverse = variant.isBidirectional && !variant.isCircular && baseStops.length >= 2;
    const stops =
      activeAlert.direction === 'return' && canReverse ? [...baseStops].reverse() : baseStops;
    const matchedFleetBus = findMatchingTrackedBusForOfficialNumber(
      officialOpt.busNumber,
      trackedBuses
    );

    return evaluateBusProximityForAlert({
      busKey: activeAlert.busKey,
      busLabel: `Bus ${officialOpt.busNumber}`,
      variantIndex: activeAlert.variantIndex,
      direction: activeAlert.direction,
      stops,
      stopIndex: activeAlert.stopIndex,
      thresholdStops: activeAlert.thresholdStops,
      matchedFleetBus,
      fleetRouteDistanceKm: matchedFleetBus?.distanceKm ?? null,
      now: new Date(clockTick),
    });
  }, [activeAlert, officialBusOptions, trackedBuses, clockTick]);

  // Trigger browser Notification + in-app toast once per approaching trip when threshold is met
  useEffect(() => {
    if (!activeAlert || !armedAlertStatus) return;
    if (!armedAlertStatus.shouldNotify) return;
    if (activeAlert.lastTriggeredTripKey === armedAlertStatus.tripKey) return;

    setActiveAlert((prev) =>
      prev ? { ...prev, lastTriggeredTripKey: armedAlertStatus.tripKey } : prev
    );

    const firedAtLabel = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    });

    setLastTriggeredNotice({
      title: armedAlertStatus.notificationTitle,
      body: armedAlertStatus.notificationBody,
      firedAtLabel,
    });

    showToast(
      armedAlertStatus.notificationTitle,
      armedAlertStatus.notificationBody,
      'success'
    );

    if (
      typeof window !== 'undefined' &&
      'Notification' in window &&
      Notification.permission === 'granted'
    ) {
      try {
        new Notification(armedAlertStatus.notificationTitle, {
          body: armedAlertStatus.notificationBody,
          tag: armedAlertStatus.tripKey,
        });
      } catch {
        // Fallback already shown via toast & inline notice
      }
    }
  }, [activeAlert, armedAlertStatus, showToast]);

  const isAlertArmedForCurrentSelection = Boolean(
    activeAlert &&
      activeAlert.busKey === selectedKey &&
      activeAlert.variantIndex === variantIndex &&
      activeAlert.direction === direction &&
      activeAlert.stopIndex === safeStopIndex
  );

  const handleActivateNotifyAlert = async () => {
    if (!resolvedSelection || activeStops.length === 0) return;

    let currentPerm = readBrowserNotifyPermission();
    if (currentPerm === 'default' && 'Notification' in window) {
      try {
        currentPerm = await Notification.requestPermission();
      } catch {
        currentPerm = readBrowserNotifyPermission();
      }
    }
    setNotifyPermission(currentPerm);

    const nextConfig: BusProximityAlertConfig = {
      busKey: selectedKey,
      busLabel: resolvedSelection.busLabel,
      variantIndex,
      direction,
      stopIndex: safeStopIndex,
      stopName: selectedStopName,
      thresholdStops: notifyThresholdStops,
      lastTriggeredTripKey: null,
      createdAtIso: new Date().toISOString(),
    };

    setLastTriggeredNotice(null);
    setActiveAlert(nextConfig);

    if (currentPerm === 'granted') {
      showToast(
        'Arrival Alert Armed',
        `Browser notifications enabled for ${resolvedSelection.busLabel} at ${selectedStopName} (${notifyThresholdStops} ${
          notifyThresholdStops === 1 ? 'stop' : 'stops'
        } away).`,
        'success'
      );
    } else if (currentPerm === 'denied') {
      showToast(
        'In-App Alert Armed',
        `Browser notifications are blocked in site settings; we will alert you inside this page when ${resolvedSelection.busLabel} is within ${notifyThresholdStops} ${
          notifyThresholdStops === 1 ? 'stop' : 'stops'
        }.`,
        'info'
      );
    } else {
      showToast(
        'In-App Alert Armed',
        `Alert set for ${resolvedSelection.busLabel} at ${selectedStopName} (${notifyThresholdStops} ${
          notifyThresholdStops === 1 ? 'stop' : 'stops'
        } away).`,
        'info'
      );
    }
  };

  const handleThresholdSelectChange = (nextThreshold: number) => {
    setNotifyThresholdStops(nextThreshold);
    if (isAlertArmedForCurrentSelection) {
      setActiveAlert((prev) =>
        prev
          ? {
              ...prev,
              thresholdStops: nextThreshold,
              lastTriggeredTripKey: null,
            }
          : prev
      );
      setLastTriggeredNotice(null);
    }
  };

  const handleCancelNotifyAlert = () => {
    setActiveAlert(null);
    setLastTriggeredNotice(null);
    showToast('Arrival Alert Cancelled', 'Boarding stop notification has been turned off.', 'info');
  };

  // Initialize Leaflet Map once
  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [11.0168, 76.9558],
      zoom: 12,
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap contributors',
      maxZoom: 19,
    }).addTo(map);

    layerGroupRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    return () => {
      map.remove();
      mapRef.current = null;
      layerGroupRef.current = null;
    };
  }, []);

  // Render map corridor polyline, clickable From/Between/To stop coordinates, and slow animated bus marker
  useEffect(() => {
    const map = mapRef.current;
    const group = layerGroupRef.current;
    if (!map || !group) return;

    group.clearLayers();
    busMarkerRef.current = null;

    const points = routeMapTrack.points;
    if (points.length > 0) {
      const latLngs = points.map((p) => [p.lat, p.lng] as [number, number]);

      if (latLngs.length > 1) {
        L.polyline(latLngs, {
          color: '#1D4ED8',
          weight: 4.5,
          opacity: 0.78,
        }).addTo(group);

        // Highlight approaching leg up to selected boarding stop
        if (safeStopIndex > 0 && safeStopIndex < latLngs.length) {
          L.polyline(latLngs.slice(0, safeStopIndex + 1), {
            color: '#0891B2',
            weight: 5,
            opacity: 0.9,
          }).addTo(group);
        }
      }

      points.forEach((pt, idx) => {
        const isFirst = idx === 0;
        const isLast = idx === points.length - 1;
        const isSelected = idx === safeStopIndex && idx < activeStops.length;
        const roleTag = isFirst ? 'From (Start)' : isLast ? 'To (Destination)' : `Between Stop #${idx + 1}`;

        const marker = L.circleMarker([pt.lat, pt.lng], {
          radius: isSelected ? 9 : isFirst || isLast ? 7 : 5.5,
          color: isSelected ? '#1D4ED8' : isFirst ? '#047857' : isLast ? '#0B1F3A' : '#0891B2',
          fillColor: isSelected ? '#1D4ED8' : isFirst ? '#10B981' : '#FFFFFF',
          fillOpacity: 1,
          weight: isSelected ? 3 : 2.5,
        });

        marker.bindPopup(
          `<strong>${pt.name}</strong><br/>${roleTag}${
            pt.estimated ? '<br/><em>Approximate corridor point</em>' : ''
          }`
        );

        if (idx < activeStops.length) {
          marker.on('click', () => {
            handleSelectBoardingStop(idx);
          });
        }

        marker.addTo(group);
      });

      const isLive = mapBus?.trackingSource === 'LIVE_GPS';
      const initialPos =
        isLive && mapBus
          ? { lat: mapBus.currentLat, lng: mapBus.currentLng }
          : interpolateCoordAlongPolyline(points, busAnimFractionRef.current);

      const labelText = resolvedSelection?.busLabel || mapBus?.routeCode || 'TN Bus';
      const busIcon = L.divIcon({
        className: 'tn-bus-marker',
        html: `<div style="display:flex;align-items:center;gap:5px;background:#0B1F3A;color:#fff;padding:4px 9px;border-radius:8px;font-size:11px;font-weight:700;border:2px solid ${
          isLive ? '#10B981' : '#06B6D4'
        };white-space:nowrap;box-shadow:0 4px 12px rgba(11,31,58,0.32);">
          <span style="display:inline-flex;width:16px;height:16px;border-radius:999px;background:${
            isLive ? '#10B981' : '#0891B2'
          };align-items:center;justify-content:center;font-size:10px;">🚌</span>
          <span>${labelText}</span>
        </div>`,
        iconSize: [128, 30],
        iconAnchor: [64, 15],
      });

      const busMarker = L.marker([initialPos.lat, initialPos.lng], {
        icon: busIcon,
        zIndexOffset: 500,
      })
        .bindPopup(
          `<strong>${resolvedSelection?.busLabel || mapBus?.busNumber || 'TN Bus'}</strong><br/>${
            resolvedSelection?.from || ''
          } → ${resolvedSelection?.to || ''}<br/>Mode: ${
            isLive ? 'Live Conductor GPS' : 'Slow Scheduled Corridor Motion'
          }`
        )
        .addTo(group);

      busMarkerRef.current = busMarker;

      if (latLngs.length > 1) {
        map.fitBounds(L.latLngBounds(latLngs), { padding: [36, 36], maxZoom: 13 });
      } else {
        map.setView(latLngs[0], 13, { animate: true });
      }
    } else {
      map.setView([11.0183, 76.9674], 12, { animate: true });
    }

    if (passengerLoc) {
      L.circleMarker([passengerLoc.lat, passengerLoc.lng], {
        radius: 8,
        color: '#0891B2',
        fillColor: '#06B6D4',
        fillOpacity: 0.85,
        weight: 2,
      })
        .bindPopup('Your Current Location')
        .addTo(group);
    }
  }, [
    routeMapTrack,
    mapBus,
    passengerLoc,
    safeStopIndex,
    activeStops.length,
    resolvedSelection?.busLabel,
    resolvedSelection?.from,
    resolvedSelection?.to,
  ]);

  // Very slow, smooth real-bus animation loop gliding gently along the route polyline
  useEffect(() => {
    if (!busMotionPlaying || routeMapTrack.points.length < 2) return;

    let rafId = 0;
    let lastTs = performance.now();
    let lastUiSyncTs = lastTs;
    const isLive = mapBus?.trackingSource === 'LIVE_GPS';

    const tick = (nowTs: number) => {
      const dtSec = Math.min(0.1, Math.max(0, (nowTs - lastTs) / 1000));
      lastTs = nowTs;

      if (isLive && activeBusProgress) {
        // Gently ease toward real live GPS position without abrupt jumps
        const target = activeBusProgress.progressFraction;
        const delta = target - busAnimFractionRef.current;
        busAnimFractionRef.current += delta * Math.min(1, dtSec * 1.4);
      } else {
        // Very slow real-bus cruise (~0.0048 fraction/sec => ~3.5 minutes per end-to-end route sweep)
        let next = busAnimFractionRef.current + dtSec * 0.0048;
        if (next >= 1) {
          next = 0;
        }
        busAnimFractionRef.current = next;
      }

      if (busMarkerRef.current) {
        const pt = interpolateCoordAlongPolyline(routeMapTrack.points, busAnimFractionRef.current);
        busMarkerRef.current.setLatLng([pt.lat, pt.lng]);
      }

      if (nowTs - lastUiSyncTs >= 120) {
        lastUiSyncTs = nowTs;
        setAnimatedBusFraction(busAnimFractionRef.current);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [busMotionPlaying, routeMapTrack, mapBus?.trackingSource, activeBusProgress]);

  const locatePassenger = () => {
    if (!navigator.geolocation) {
      showToast('Unsupported', 'Browser geolocation is not available.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setPassengerLoc(coords);
        mapRef.current?.setView([coords.lat, coords.lng], 13);
        showToast('Location updated', 'Centered on your current GPS coordinates.', 'success');
      },
      () => {
        showToast(
          'Location denied',
          'Enable location permission to view your position on the map.',
          'error'
        );
      }
    );
  };

  const broadcastConductorGps = () => {
    if (!mapBus) {
      showToast(
        'No Fleet GPS Unit Linked',
        'Select a fleet corridor bus (e.g., TN-21G or a mapped Coimbatore corridor) to broadcast conductor GPS.',
        'info'
      );
      return;
    }
    if (!navigator.geolocation) {
      showToast('GPS Unavailable', 'Browser geolocation is required to share live bus coordinates.', 'error');
      return;
    }
    setBroadcasting(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          const speedKmh = pos.coords.speed ? Math.round(pos.coords.speed * 3.6) : 28;
          await api.post('/tracking/update-gps', {
            busId: mapBus.id,
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
            speedKmh,
            heading: Math.round(pos.coords.heading || 0),
          });
          showToast(
            'Live GPS Broadcasted',
            `${mapBus.busNumber} updated in real time via Socket.IO.`,
            'success'
          );
        } catch (err: any) {
          showToast(
            'Broadcast failed',
            err?.response?.data?.error || 'Unable to push GPS update.',
            'error'
          );
        } finally {
          setBroadcasting(false);
        }
      },
      () => {
        setBroadcasting(false);
        showToast(
          'Permission required',
          'Allow GPS location access to share live bus position.',
          'error'
        );
      },
      { enableHighAccuracy: true }
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Bus Route &amp; Live Tracking</h1>
          <p className="text-sm text-slate-600 mt-1">
            Select a bus number to view its route stops in order, choose your boarding stop, and check arrival time.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={locatePassenger}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors"
          >
            <LocateFixed className="w-4 h-4 text-[#0891B2]" />
            <span>My GPS Location</span>
          </button>
          <button
            type="button"
            onClick={broadcastConductorGps}
            disabled={broadcasting || !mapBus}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors disabled:opacity-50"
          >
            <Radio className="w-4 h-4" />
            <span>{broadcasting ? 'Sharing GPS...' : 'Share Driver/Conductor GPS'}</span>
          </button>
        </div>
      </div>

      {/* Bus Number & Boarding Stop Selector Card */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end">
          {/* Quick Search Filter */}
          <div className="md:col-span-3">
            <label htmlFor="bus-route-filter" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Filter Bus or Stop
            </label>
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="bus-route-filter"
                type="text"
                value={busSearch}
                onChange={(e) => setBusSearch(e.target.value)}
                placeholder="e.g. 1, 70, S17, TN-21G..."
                className="w-full pl-9 pr-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          </div>

          {/* Bus Number Dropdown */}
          <div className="md:col-span-5">
            <label htmlFor="bus-number-select" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Select Bus Number ({officialBusOptions.length} Official + {trackedBuses.length} Fleet)
            </label>
            <select
              id="bus-number-select"
              value={selectedKey}
              onChange={(e) => handleSelectBusKey(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm font-medium border border-slate-300 rounded-lg bg-white text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            >
              {filteredOfficialOptions.length > 0 && (
                <optgroup label="Official Bus Numbers (Coimbatore Routes)">
                  {filteredOfficialOptions.map((opt) => {
                    const primary = opt.variants[0];
                    const multiNote =
                      opt.variants.length > 1 ? ` (${opt.variants.length} routes)` : '';
                    return (
                      <option key={`official:${opt.busNumber}`} value={`official:${opt.busNumber}`}>
                        Bus {opt.busNumber} — {primary.from} → {primary.to}
                        {multiNote}
                      </option>
                    );
                  })}
                </optgroup>
              )}
              {filteredFleetOptions.length > 0 && (
                <optgroup label="Statewide & Corridor Fleet Buses">
                  {filteredFleetOptions.map((bus) => (
                    <option key={`fleet:${bus.id}`} value={`fleet:${bus.id}`}>
                      {bus.routeCode} ({bus.busNumber}) — {bus.source} → {bus.destination}
                    </option>
                  ))}
                </optgroup>
              )}
              {filteredOfficialOptions.length === 0 && filteredFleetOptions.length === 0 && (
                <option value={selectedKey}>No matching bus number found — clear filter</option>
              )}
            </select>
          </div>

          {/* Boarding Stop Dropdown (strictly scoped to the selected bus route) */}
          <div className="md:col-span-4">
            <label htmlFor="boarding-stop-select" className="block text-xs font-semibold text-slate-700 mb-1.5">
              Select Your Boarding Stop ({activeStops.length} on this route)
            </label>
            <select
              id="boarding-stop-select"
              value={safeStopIndex}
              onChange={(e) => handleSelectBoardingStop(Number(e.target.value))}
              disabled={activeStops.length === 0}
              className="w-full px-3.5 py-2.5 text-sm font-medium border border-slate-300 rounded-lg bg-white text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8] disabled:bg-slate-100"
            >
              {activeStops.map((stop, idx) => (
                <option key={`${stop}-${idx}`} value={idx}>
                  {idx + 1}. {stop}
                  {idx === 0 ? ' (From)' : idx === activeStops.length - 1 ? ' (To)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Clickable Bus Numbers Strip: click any bus number to inspect its Between Stops & From/To route */}
        <div className="space-y-2 pt-1">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-slate-700">
              Quick Click Bus Number (view From, Between Stops &amp; To)
            </span>
            <span className="text-slate-500">
              Showing {Math.min(18, filteredOfficialOptions.length)} of {filteredOfficialOptions.length} matching buses
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {filteredOfficialOptions.slice(0, 18).map((opt) => {
              const key = `official:${opt.busNumber}`;
              const isActive = selectedKey === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => handleSelectBusKey(key)}
                  aria-pressed={isActive}
                  className={`px-2.5 py-1 text-xs font-mono font-semibold rounded-md border transition-colors ${
                    isActive
                      ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                      : 'bg-slate-50 border-slate-200 text-slate-700 hover:border-[#1D4ED8] hover:text-[#1D4ED8]'
                  }`}
                >
                  {opt.busNumber}
                </button>
              );
            })}
          </div>
        </div>

        {/* Route Variant & Travel Direction Controls (when applicable) */}
        {resolvedSelection && (resolvedSelection.variants.length > 1 || resolvedSelection.isBidirectional) && (
          <div className="flex flex-wrap items-center justify-between gap-4 pt-3 border-t border-slate-100">
            {resolvedSelection.variants.length > 1 && (
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="route-variant-select" className="text-xs font-semibold text-slate-600">
                  Route Variant:
                </label>
                <select
                  id="route-variant-select"
                  value={variantIndex}
                  onChange={(e) => handleVariantChange(Number(e.target.value))}
                  className="px-3 py-1.5 text-xs font-medium border border-slate-300 rounded-lg bg-slate-50 text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                >
                  {resolvedSelection.variants.map((v, idx) => (
                    <option key={`${v.routeOrder}-${idx}`} value={idx}>
                      {v.from} → {v.to} ({v.stopsVerified ? `${v.stops.length} verified stops` : 'Endpoints only'})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {resolvedSelection.isBidirectional && (
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => handleDirectionToggle('forward')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    direction === 'forward'
                      ? 'bg-white text-[#0B1F3A] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowRight className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>Forward Direction</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDirectionToggle('return')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    direction === 'return'
                      ? 'bg-white text-[#0B1F3A] shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <ArrowLeftRight className="w-3.5 h-3.5 text-[#0891B2]" />
                  <span>Return Direction</span>
                </button>
              </div>
            )}
          </div>
        )}

        {/* Selected Bus & Route Summary + Horizontal Straight-Line Timeline */}
        {loadingRoutes ? (
          <div className="py-10 text-center text-sm text-slate-500">
            Loading official bus routes and stop sequences...
          </div>
        ) : resolvedSelection ? (
          <div className="space-y-5 pt-2 border-t border-slate-200">
            {/* Highlighted Selected Bus & Route Header */}
            <div className="bg-[#0B1F3A] text-white rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start sm:items-center gap-3.5">
                <div className="w-11 h-11 rounded-lg bg-[#1D4ED8] flex items-center justify-center shrink-0">
                  <Bus className="w-5 h-5 text-white" />
                </div>
                <div>
                  <div className="text-xs text-cyan-300 font-medium">
                    Selected Bus Route · {activeStops.length}{' '}
                    {activeStops.length === 1 ? 'Stop' : 'Stops'}
                    {resolvedSelection.isCircular ? ' · Circular Service' : ''}
                  </div>
                  <div className="text-lg sm:text-xl font-bold tracking-tight mt-0.5 flex flex-wrap items-center gap-x-2">
                    <span>{resolvedSelection.busLabel}</span>
                    <span className="text-slate-400 font-normal" aria-hidden="true">
                      |
                    </span>
                    <span>
                      {resolvedSelection.from} → {resolvedSelection.to}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-200">
                <div>
                  <span className="text-slate-400">From: </span>
                  <span className="font-semibold text-white">{resolvedSelection.from}</span>
                </div>
                <div>
                  <span className="text-slate-400">To: </span>
                  <span className="font-semibold text-white">{resolvedSelection.to}</span>
                </div>
                <div>
                  <span className="text-slate-400">Tracking: </span>
                  <span
                    className={`font-semibold ${
                      arrivalEstimate?.mode === 'LIVE_GPS' ? 'text-emerald-300' : 'text-amber-300'
                    }`}
                  >
                    {arrivalEstimate?.mode === 'LIVE_GPS'
                      ? 'Live GPS Active'
                      : 'Scheduled Timetable'}
                  </span>
                </div>
              </div>
            </div>

            {/* Dynamic Stop-Relative Journey Summary + Responsive Route Timeline */}
            <div className="space-y-4">
              {/* Dynamic Leg Breakdown Bar & Responsive Timeline Controls */}
              <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 flex-1 text-xs">
                  <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 transition-colors duration-200">
                    <div className="text-slate-500 font-medium">Approaching Your Stop</div>
                    <div className="font-semibold text-[#0B1F3A] mt-0.5 tabular-nums">
                      {safeStopIndex === 0
                        ? `Starting Terminal (${resolvedSelection.from})`
                        : `${safeStopIndex} ${safeStopIndex === 1 ? 'stop' : 'stops'} before boarding`}
                    </div>
                  </div>
                  <div className="bg-blue-50/70 border border-blue-200 rounded-lg px-3.5 py-2.5 transition-colors duration-200">
                    <div className="text-[#1D4ED8] font-semibold">Selected Boarding Stop</div>
                    <div className="font-bold text-[#0B1F3A] mt-0.5 truncate">
                      {selectedStopName}
                      {arrivalEstimate ? ` · ~${arrivalEstimate.etaMinutes} min` : ''}
                    </div>
                  </div>
                  <div className="bg-cyan-50/60 border border-cyan-200 rounded-lg px-3.5 py-2.5 transition-colors duration-200">
                    <div className="text-[#0891B2] font-semibold">Remaining Journey to {resolvedSelection.to}</div>
                    <div className="font-semibold text-[#0B1F3A] mt-0.5 tabular-nums">
                      {activeStops.length - 1 - safeStopIndex === 0
                        ? 'Final Destination Stop'
                        : `${activeStops.length - 1 - safeStopIndex} ${
                            activeStops.length - 1 - safeStopIndex === 1 ? 'stop' : 'stops'
                          } after boarding`}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 self-start xl:self-center shrink-0">
                  {/* Optional Toggle: Horizontal Route Timeline vs Graphical Path Map */}
                  <div
                    role="group"
                    aria-label="Route visualization view"
                    className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg"
                  >
                    <button
                      type="button"
                      onClick={() => setRouteViewMode('timeline')}
                      aria-pressed={routeViewMode === 'timeline'}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        routeViewMode === 'timeline'
                          ? 'bg-white text-[#0B1F3A] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <GitCommitHorizontal className="w-3.5 h-3.5 text-[#1D4ED8]" />
                      <span>Route Timeline</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setRouteViewMode('map')}
                      aria-pressed={routeViewMode === 'map'}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                        routeViewMode === 'map'
                          ? 'bg-white text-[#0B1F3A] shadow-sm'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      <MapIcon className="w-3.5 h-3.5 text-[#0891B2]" />
                      <span>Graphical Map</span>
                    </button>
                  </div>

                  {routeViewMode === 'timeline' && (
                    <>
                      {/* Center Active Bus Progress vs Center Boarding Stop */}
                      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => {
                            setCenterTarget('bus');
                            centerDesktopTimelineOn('bus');
                            mobileBusMarkerRef.current?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'nearest',
                            });
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                            centerTarget === 'bus'
                              ? 'bg-white text-[#0B1F3A] shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Center Bus
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCenterTarget('stop');
                            centerDesktopTimelineOn('stop', safeStopIndex);
                            mobileStopRefs.current[safeStopIndex]?.scrollIntoView({
                              behavior: 'smooth',
                              block: 'nearest',
                            });
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                            centerTarget === 'stop'
                              ? 'bg-white text-[#1D4ED8] shadow-sm'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          Center My Stop
                        </button>
                      </div>

                      {activeStops.length > 6 && (
                        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                          <button
                            type="button"
                            onClick={() => setFocusAroundSelected(false)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                              !focusAroundSelected
                                ? 'bg-white text-[#0B1F3A] shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Full Route ({activeStops.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setFocusAroundSelected(true)}
                            className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                              focusAroundSelected
                                ? 'bg-white text-[#0B1F3A] shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            Around My Stop
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>

              {/* Active Bus Line Progress Strip */}
              {activeBusProgress && (
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600 px-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span
                      className={`font-semibold ${
                        activeBusProgress.mode === 'LIVE_GPS' ? 'text-emerald-700' : 'text-[#0891B2]'
                      }`}
                    >
                      {activeBusProgress.mode === 'LIVE_GPS'
                        ? 'Live GPS Bus Progress'
                        : 'Scheduled Bus Progress'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{activeBusProgress.detailText}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums font-semibold text-[#0B1F3A]">
                      {Math.round(activeBusProgress.progressFraction * 100)}% along route
                    </span>
                  </div>
                  {!resolvedSelection.stopsVerified && (
                    <span className="text-slate-500">
                      Endpoint schedule view (verified intermediate stops not listed)
                    </span>
                  )}
                </div>
              )}

              {/* Straight-Line Between-Stops Step Sequence (From -> Between Stops -> To) */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-bold text-[#0B1F3A]">
                    From → Between Stops → To (Click any stop step)
                  </div>
                  <div className="text-[11px] font-mono text-slate-500 tabular-nums">
                    From: <span className="font-semibold text-slate-800">{resolvedSelection.from}</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    Between: <span className="font-semibold text-slate-800">{Math.max(0, activeStops.length - 2)} stops</span>
                    <span className="mx-1.5" aria-hidden="true">·</span>
                    To: <span className="font-semibold text-slate-800">{resolvedSelection.to}</span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-y-2 gap-x-1.5">
                  {activeStops.map((stop, idx) => {
                    const isFirst = idx === 0;
                    const isLast = idx === activeStops.length - 1;
                    const isSelectedStop = idx === safeStopIndex;
                    return (
                      <React.Fragment key={`step-${stop}-${idx}`}>
                        <button
                          type="button"
                          onClick={() => handleSelectBoardingStop(idx)}
                          aria-pressed={isSelectedStop}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs transition-colors ${
                            isSelectedStop
                              ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white font-bold shadow-sm'
                              : isFirst || isLast
                              ? 'bg-white border-slate-300 text-[#0B1F3A] font-semibold hover:border-[#1D4ED8]'
                              : 'bg-white border-slate-200 text-slate-700 font-medium hover:border-[#0891B2]'
                          }`}
                        >
                          <span
                            className={`font-mono text-[10px] font-bold px-1 py-0.5 rounded tabular-nums ${
                              isSelectedStop
                                ? 'bg-white/20 text-white'
                                : isFirst
                                ? 'bg-emerald-50 text-emerald-700'
                                : isLast
                                ? 'bg-slate-100 text-[#0B1F3A]'
                                : 'bg-cyan-50 text-[#0891B2]'
                            }`}
                          >
                            {isFirst ? 'FROM' : isLast ? 'TO' : String(idx + 1).padStart(2, '0')}
                          </span>
                          <span>{stop}</span>
                        </button>
                        {!isLast && (
                          <ArrowRight
                            className="w-3.5 h-3.5 text-slate-400 shrink-0"
                            aria-hidden="true"
                          />
                        )}
                      </React.Fragment>
                    );
                  })}
                </div>
              </div>

              {routeViewMode === 'map' && desktopGraphicalPath && mobileGraphicalPath ? (
                /* Graphical Route Path Map View */
                <div className="border border-slate-200 rounded-xl bg-slate-50/70 p-4 sm:p-5 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-slate-700">
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span
                          className={`w-3 h-1.5 rounded-full inline-block ${
                            activeBusProgress?.mode === 'LIVE_GPS' ? 'bg-emerald-500' : 'bg-[#0891B2]'
                          }`}
                        />
                        {activeBusProgress?.mode === 'LIVE_GPS'
                          ? 'Live GPS Bus Path'
                          : 'Active Bus Progress'}
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span className="w-3 h-1.5 rounded-full bg-[#1D4ED8]/45 inline-block" />
                        Approaching Boarding Stop
                      </span>
                      <span className="inline-flex items-center gap-1.5 font-medium">
                        <span className="w-3 h-1.5 rounded-full bg-slate-300 inline-block" />
                        Remaining Corridor
                      </span>
                    </div>

                    {mapBus && (
                      <button
                        type="button"
                        onClick={() =>
                          mapContainerRef.current?.scrollIntoView({
                            behavior: 'smooth',
                            block: 'center',
                          })
                        }
                        className="text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
                      >
                        View Geographic GPS Map Below ↓
                      </button>
                    )}
                  </div>

                  {/* Desktop & Tablet Graphical Bus Path SVG (4-column serpentine corridor) */}
                  <div className="hidden md:block w-full overflow-hidden rounded-lg bg-white border border-slate-200">
                    <svg
                      viewBox={`0 0 ${desktopGraphicalPath.width} ${desktopGraphicalPath.height}`}
                      className="w-full h-auto block"
                      role="img"
                      aria-label={`Graphical bus path for ${resolvedSelection.busLabel} from ${resolvedSelection.from} to ${resolvedSelection.to}`}
                    >
                      {/* Full Route Base Path */}
                      <path
                        d={desktopGraphicalPath.fullPathD}
                        fill="none"
                        stroke="#E2E8F0"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {/* Approaching Leg up to Selected Boarding Stop */}
                      <path
                        d={desktopGraphicalPath.boardingLegPathD}
                        fill="none"
                        stroke="#93C5FD"
                        strokeWidth="8"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {/* Active Bus Progress along Path */}
                      {activeBusProgress && (
                        <path
                          d={desktopGraphicalPath.activeProgressPathD}
                          fill="none"
                          stroke={activeBusProgress.mode === 'LIVE_GPS' ? '#10B981' : '#0891B2'}
                          strokeWidth="8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}

                      {/* Stop Nodes along Path */}
                      {desktopGraphicalPath.nodes.map((pt) => {
                        const tNode = timelineNodes[pt.index];
                        if (!tNode) return null;
                        const isSelected = tNode.relation === 'BOARDING';
                        const isApproaching = tNode.relation === 'APPROACHING';
                        const shortName =
                          tNode.name.length > 22 ? `${tNode.name.slice(0, 20)}…` : tNode.name;

                        return (
                          <g
                            key={`gmap-d-${pt.index}`}
                            onClick={() => handleSelectBoardingStop(pt.index)}
                            className="cursor-pointer"
                            role="button"
                            tabIndex={0}
                            aria-label={`Select stop ${pt.index + 1}: ${tNode.name}`}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                handleSelectBoardingStop(pt.index);
                              }
                            }}
                          >
                            {isSelected && (
                              <circle
                                cx={pt.x}
                                cy={pt.y}
                                r="21"
                                fill="#DBEAFE"
                              />
                            )}
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={isSelected ? '15' : '13'}
                              fill={isSelected ? '#1D4ED8' : isApproaching ? '#0B1F3A' : '#FFFFFF'}
                              stroke={isSelected ? '#1D4ED8' : isApproaching ? '#0B1F3A' : '#0891B2'}
                              strokeWidth="2.5"
                            />
                            <text
                              x={pt.x}
                              y={pt.y + 4}
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight="700"
                              fontFamily="JetBrains Mono, monospace"
                              fill={isSelected || isApproaching ? '#FFFFFF' : '#0B1F3A'}
                            >
                              {pt.index + 1}
                            </text>
                            <text
                              x={pt.x}
                              y={pt.y + 32}
                              textAnchor="middle"
                              fontSize="12"
                              fontWeight={isSelected ? '700' : '600'}
                              fill={isSelected ? '#1D4ED8' : '#0F172A'}
                            >
                              {shortName}
                            </text>
                            <text
                              x={pt.x}
                              y={pt.y + 47}
                              textAnchor="middle"
                              fontSize="10.5"
                              fontFamily="JetBrains Mono, monospace"
                              fill={isSelected ? '#1D4ED8' : '#64748B'}
                            >
                              {tNode.timeOffsetLabel}
                            </text>
                          </g>
                        );
                      })}

                      {/* Active Bus Marker Centered Directly on the SVG Path */}
                      {activeBusProgress && (
                        <g
                          transform={`translate(${desktopGraphicalPath.busPoint.x}, ${desktopGraphicalPath.busPoint.y})`}
                          className="pointer-events-none"
                        >
                          <rect
                            x="-40"
                            y="-42"
                            width="80"
                            height="20"
                            rx="5"
                            fill={activeBusProgress.mode === 'LIVE_GPS' ? '#047857' : '#0B1F3A'}
                          />
                          <text
                            x="0"
                            y="-28.5"
                            textAnchor="middle"
                            fontSize="10"
                            fontWeight="700"
                            fill="#FFFFFF"
                          >
                            {activeBusProgress.markerLabel}
                          </text>
                          <circle
                            cx="0"
                            cy="0"
                            r="12"
                            fill={activeBusProgress.mode === 'LIVE_GPS' ? '#10B981' : '#0891B2'}
                            stroke="#FFFFFF"
                            strokeWidth="2.5"
                          />
                          <rect x="-5" y="-4" width="10" height="7" rx="1.5" fill="#FFFFFF" />
                        </g>
                      )}
                    </svg>
                  </div>

                  {/* Mobile Graphical Bus Path SVG (2-column serpentine corridor) */}
                  <div className="md:hidden w-full overflow-hidden rounded-lg bg-white border border-slate-200">
                    <svg
                      viewBox={`0 0 ${mobileGraphicalPath.width} ${mobileGraphicalPath.height}`}
                      className="w-full h-auto block"
                      role="img"
                      aria-label={`Mobile graphical bus path for ${resolvedSelection.busLabel}`}
                    >
                      <path
                        d={mobileGraphicalPath.fullPathD}
                        fill="none"
                        stroke="#E2E8F0"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <path
                        d={mobileGraphicalPath.boardingLegPathD}
                        fill="none"
                        stroke="#93C5FD"
                        strokeWidth="7"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {activeBusProgress && (
                        <path
                          d={mobileGraphicalPath.activeProgressPathD}
                          fill="none"
                          stroke={activeBusProgress.mode === 'LIVE_GPS' ? '#10B981' : '#0891B2'}
                          strokeWidth="7"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      )}

                      {mobileGraphicalPath.nodes.map((pt) => {
                        const tNode = timelineNodes[pt.index];
                        if (!tNode) return null;
                        const isSelected = tNode.relation === 'BOARDING';
                        const isApproaching = tNode.relation === 'APPROACHING';
                        const shortName =
                          tNode.name.length > 18 ? `${tNode.name.slice(0, 16)}…` : tNode.name;

                        return (
                          <g
                            key={`gmap-m-${pt.index}`}
                            onClick={() => handleSelectBoardingStop(pt.index)}
                            className="cursor-pointer"
                            role="button"
                            tabIndex={0}
                            aria-label={`Select stop ${pt.index + 1}: ${tNode.name}`}
                          >
                            {isSelected && <circle cx={pt.x} cy={pt.y} r="19" fill="#DBEAFE" />}
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={isSelected ? '14' : '12'}
                              fill={isSelected ? '#1D4ED8' : isApproaching ? '#0B1F3A' : '#FFFFFF'}
                              stroke={isSelected ? '#1D4ED8' : isApproaching ? '#0B1F3A' : '#0891B2'}
                              strokeWidth="2.5"
                            />
                            <text
                              x={pt.x}
                              y={pt.y + 4}
                              textAnchor="middle"
                              fontSize="10.5"
                              fontWeight="700"
                              fontFamily="JetBrains Mono, monospace"
                              fill={isSelected || isApproaching ? '#FFFFFF' : '#0B1F3A'}
                            >
                              {pt.index + 1}
                            </text>
                            <text
                              x={pt.x}
                              y={pt.y + 29}
                              textAnchor="middle"
                              fontSize="11"
                              fontWeight={isSelected ? '700' : '600'}
                              fill={isSelected ? '#1D4ED8' : '#0F172A'}
                            >
                              {shortName}
                            </text>
                            <text
                              x={pt.x}
                              y={pt.y + 43}
                              textAnchor="middle"
                              fontSize="10"
                              fontFamily="JetBrains Mono, monospace"
                              fill={isSelected ? '#1D4ED8' : '#64748B'}
                            >
                              {tNode.timeOffsetLabel}
                            </text>
                          </g>
                        );
                      })}

                      {activeBusProgress && (
                        <g
                          transform={`translate(${mobileGraphicalPath.busPoint.x}, ${mobileGraphicalPath.busPoint.y})`}
                          className="pointer-events-none"
                        >
                          <rect
                            x="-36"
                            y="-38"
                            width="72"
                            height="18"
                            rx="4"
                            fill={activeBusProgress.mode === 'LIVE_GPS' ? '#047857' : '#0B1F3A'}
                          />
                          <text
                            x="0"
                            y="-25.5"
                            textAnchor="middle"
                            fontSize="9.5"
                            fontWeight="700"
                            fill="#FFFFFF"
                          >
                            {activeBusProgress.markerLabel}
                          </text>
                          <circle
                            cx="0"
                            cy="0"
                            r="11"
                            fill={activeBusProgress.mode === 'LIVE_GPS' ? '#10B981' : '#0891B2'}
                            stroke="#FFFFFF"
                            strokeWidth="2"
                          />
                          <rect x="-4.5" y="-3.5" width="9" height="6.5" rx="1.5" fill="#FFFFFF" />
                        </g>
                      )}
                    </svg>
                  </div>
                </div>
              ) : (
                <>
                  {/* Desktop & Tablet View: Responsive Horizontal Straight-Line Timeline */}
                  <div
                    ref={desktopTimelineScrollRef}
                    className="hidden md:block overflow-x-auto pb-3 pt-2 -mx-1 px-1 scroll-smooth"
                  >
                {(() => {
                  const selectedSlotIdx = visibleTimelineSlots.findIndex(
                    (slot) => slot.kind === 'stop' && slot.node.index === safeStopIndex
                  );
                  const totalSlots = Math.max(1, visibleTimelineSlots.length);
                  const edgeInsetPct = 100 / (totalSlots * 2);
                  const trackSpanPct = 100 - 100 / totalSlots;
                  const approachingRatio =
                    totalSlots > 1 && selectedSlotIdx >= 0
                      ? selectedSlotIdx / (totalSlots - 1)
                      : 0;
                  const busProgressLeftPct = edgeInsetPct + activeBusSlotRatio * trackSpanPct;
                  const isLiveGpsBus = activeBusProgress?.mode === 'LIVE_GPS';
                  const isBusEnRoute = Boolean(activeBusProgress?.enRoute);

                  return (
                    <div
                      className="relative flex items-start justify-between pt-7"
                      style={{
                        minWidth:
                          visibleTimelineSlots.length > 5
                            ? `${visibleTimelineSlots.length * 144}px`
                            : '100%',
                      }}
                    >
                      {/* Continuous horizontal straight-line track with GPU-composited stop & bus progress transitions */}
                      {visibleTimelineSlots.length > 1 && (
                        <>
                          {/* Base downstream line (centered at 48px matching pt-7 + 20px stop circle center) */}
                          <div
                            className="absolute top-[45px] h-1.5 bg-slate-200 rounded-full"
                            style={{
                              left: `${edgeInsetPct}%`,
                              right: `${edgeInsetPct}%`,
                            }}
                            aria-hidden="true"
                          />
                          {/* Approaching leg up to Selected Boarding Stop (GPU scaleX transition) */}
                          <div
                            className="absolute top-[45px] h-1.5 bg-[#1D4ED8]/30 rounded-full origin-left transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform motion-reduce:transition-none"
                            style={{
                              left: `${edgeInsetPct}%`,
                              width: `${trackSpanPct}%`,
                              transform: `scaleX(${Math.max(0, Math.min(1, approachingRatio))})`,
                            }}
                            aria-hidden="true"
                          />
                          {/* Active Bus Progress along the line (GPU scaleX transition + directional transit sheen when en route) */}
                          {activeBusProgress && (
                            <div
                              className={`absolute top-[45px] h-1.5 rounded-full overflow-hidden origin-left transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-transform motion-reduce:transition-none ${
                                isLiveGpsBus ? 'bg-emerald-500' : 'bg-[#0891B2]'
                              }`}
                              style={{
                                left: `${edgeInsetPct}%`,
                                width: `${trackSpanPct}%`,
                                transform: `scaleX(${Math.max(0, Math.min(1, activeBusSlotRatio))})`,
                              }}
                              aria-hidden="true"
                            >
                              {isBusEnRoute && activeBusSlotRatio > 0.02 && (
                                <div className="bus-progress-sheen h-full w-2/5 bg-gradient-to-r from-transparent via-white/60 to-transparent" />
                              )}
                            </div>
                          )}
                        </>
                      )}

                      {/* Active Bus Progress Marker mathematically centered directly on the horizontal line */}
                      {activeBusProgress && (
                        <div
                          ref={desktopBusMarkerRef}
                          className="absolute top-[48px] z-20 -translate-x-1/2 -translate-y-1/2 pointer-events-none transition-[left,transform] duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] will-change-[left] motion-reduce:transition-none"
                          style={{
                            left: `${
                              visibleTimelineSlots.length > 1 ? busProgressLeftPct : 50
                            }%`,
                          }}
                        >
                          <span
                            className={`absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded text-[10px] font-bold tracking-tight text-white shadow-sm whitespace-nowrap transition-colors duration-300 ${
                              isLiveGpsBus ? 'bg-emerald-700' : 'bg-[#0B1F3A]'
                            }`}
                          >
                            {activeBusProgress.markerLabel}
                          </span>
                          <div
                            className={`w-7 h-7 rounded-full border-2 border-white shadow-md flex items-center justify-center transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                              isLiveGpsBus
                                ? 'bg-emerald-600 ring-4 ring-emerald-100'
                                : isBusEnRoute
                                ? 'bg-[#0891B2] ring-4 ring-cyan-100'
                                : 'bg-[#0891B2]'
                            }`}
                            title={activeBusProgress.detailText}
                          >
                            <Bus className="w-3.5 h-3.5 text-white" />
                          </div>
                        </div>
                      )}

                      {visibleTimelineSlots.map((slot, slotIdx) => {
                        if (slot.kind === 'gap') {
                          return (
                            <button
                              key={`gap-${slotIdx}-${slot.fromStopNumber}`}
                              type="button"
                              onClick={() => setFocusAroundSelected(false)}
                              title="Show all stops in full route view"
                              className="relative z-10 flex-1 min-w-[112px] px-2 flex flex-col items-center text-center group focus:outline-none"
                            >
                              <div className="w-10 h-10 rounded-full bg-slate-100 border-2 border-dashed border-slate-300 text-slate-600 group-hover:border-[#1D4ED8] group-hover:text-[#1D4ED8] flex items-center justify-center font-mono text-[11px] font-bold transition-colors duration-200">
                                +{slot.skippedCount}
                              </div>
                              <div className="mt-2.5 text-xs font-semibold text-slate-500 group-hover:text-[#1D4ED8]">
                                {slot.skippedCount} Stops
                              </div>
                              <div className="mt-0.5 text-[11px] text-slate-400">
                                Tap to expand
                              </div>
                            </button>
                          );
                        }

                        const { node } = slot;
                        const isSelected = node.relation === 'BOARDING';
                        const isApproaching = node.relation === 'APPROACHING';

                        return (
                          <button
                            key={`${node.name}-${node.index}`}
                            ref={(el) => {
                              desktopStopRefs.current[node.index] = el;
                            }}
                            type="button"
                            onClick={() => handleSelectBoardingStop(node.index)}
                            aria-pressed={isSelected}
                            className="relative z-10 flex-1 min-w-[128px] px-2 flex flex-col items-center text-center group focus:outline-none"
                          >
                            <div
                              className={`w-10 h-10 rounded-full flex items-center justify-center font-mono text-xs font-bold border-2 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                                isSelected
                                  ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white ring-4 ring-blue-100 scale-110'
                                  : isApproaching
                                  ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                                  : 'bg-white border-cyan-600 text-[#0B1F3A] group-hover:border-[#1D4ED8]'
                              }`}
                            >
                              {node.index + 1}
                            </div>

                            <div
                              className={`mt-2.5 text-xs leading-snug max-w-[132px] break-words transition-colors duration-200 ${
                                isSelected
                                  ? 'font-bold text-[#1D4ED8]'
                                  : 'font-semibold text-slate-800 group-hover:text-[#0B1F3A]'
                              }`}
                            >
                              {node.name}
                            </div>

                            <div className="mt-1 text-[11px] font-mono tabular-nums font-semibold text-slate-600">
                              {node.timeOffsetLabel}
                            </div>

                            <div
                              className={`mt-0.5 text-[11px] font-medium transition-colors duration-200 ${
                                isSelected ? 'text-[#1D4ED8]' : 'text-slate-500'
                              }`}
                            >
                              {isSelected
                                ? 'Board Here'
                                : node.isOrigin
                                ? 'From (Start)'
                                : node.isDestination
                                ? 'To (End)'
                                : node.relativeLabel}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  );
                })()}
              </div>

              {/* Mobile View: Responsive Vertical Straight-Line Transit Timeline with Centered Bus Marker */}
              <div className="md:hidden relative space-y-0">
                {(() => {
                  const isLiveGpsBus = activeBusProgress?.mode === 'LIVE_GPS';
                  const busNearestIdx = activeBusProgress?.nearestStopIndex ?? 0;

                  return visibleTimelineSlots.map((slot, slotIdx) => {
                    const isLastSlot = slotIdx === visibleTimelineSlots.length - 1;

                    if (slot.kind === 'gap') {
                      const busInGap =
                        activeBusProgress &&
                        busNearestIdx >= slot.fromStopNumber - 1 &&
                        busNearestIdx <= slot.toStopNumber - 1;

                      return (
                        <React.Fragment key={`m-gap-${slotIdx}`}>
                          {busInGap && (
                            <div
                              ref={mobileBusMarkerRef}
                              className="relative flex items-stretch gap-3.5 pl-1"
                            >
                              <div className="flex flex-col items-center w-8 shrink-0">
                                <div
                                  className={`w-7 h-7 rounded-full border-2 border-white shadow-sm flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                                    isLiveGpsBus ? 'bg-emerald-600' : 'bg-[#0891B2]'
                                  }`}
                                >
                                  <Bus className="w-3.5 h-3.5 text-white" />
                                </div>
                                <div
                                  className={`w-0.5 flex-1 min-h-[14px] my-1 ${
                                    isLiveGpsBus ? 'bg-emerald-400' : 'bg-[#0891B2]/50'
                                  }`}
                                />
                              </div>
                              <div
                                className={`flex-1 mb-2 rounded-lg px-3 py-2 border text-xs transition-all duration-300 ${
                                  isLiveGpsBus
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                    : 'bg-cyan-50/70 border-cyan-200 text-[#0B1F3A]'
                                }`}
                              >
                                <span className="font-bold">{activeBusProgress.markerLabel}</span>
                                <span className="mx-1.5 opacity-50" aria-hidden="true">
                                  ·
                                </span>
                                <span>{activeBusProgress.detailText}</span>
                              </div>
                            </div>
                          )}
                          <div className="relative flex items-stretch gap-3.5 pl-1">
                            <div className="flex flex-col items-center w-8 shrink-0">
                              <div className="w-7 h-7 rounded-full bg-slate-100 border-2 border-dashed border-slate-300 flex items-center justify-center font-mono text-[10px] font-bold text-slate-600">
                                +{slot.skippedCount}
                              </div>
                              {!isLastSlot && (
                                <div className="w-0.5 flex-1 min-h-[20px] bg-slate-200 my-1" />
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => setFocusAroundSelected(false)}
                              className="flex-1 text-left pb-4 pt-0.5 text-xs font-semibold text-[#1D4ED8]"
                            >
                              Show {slot.skippedCount} intermediate stops (#{slot.fromStopNumber}–#{slot.toStopNumber})
                            </button>
                          </div>
                        </React.Fragment>
                      );
                    }

                    const { node } = slot;
                    const isSelected = node.relation === 'BOARDING';
                    const isApproaching = node.relation === 'APPROACHING';
                    const showBusMarkerAtThisStop =
                      activeBusProgress && node.index === busNearestIdx;

                    return (
                      <React.Fragment key={`m-${node.name}-${node.index}`}>
                        {showBusMarkerAtThisStop && (
                          <div
                            ref={mobileBusMarkerRef}
                            className="relative flex items-stretch gap-3.5 pl-1"
                          >
                            <div className="flex flex-col items-center w-8 shrink-0">
                              <div
                                className={`w-7 h-7 rounded-full border-2 border-white shadow-sm flex items-center justify-center transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                                  isLiveGpsBus ? 'bg-emerald-600' : 'bg-[#0891B2]'
                                }`}
                              >
                                <Bus className="w-3.5 h-3.5 text-white" />
                              </div>
                              <div
                                className={`w-0.5 flex-1 min-h-[14px] my-1 ${
                                  isLiveGpsBus ? 'bg-emerald-400' : 'bg-[#0891B2]/50'
                                }`}
                              />
                            </div>
                            <div
                              className={`flex-1 mb-2 rounded-lg px-3 py-2 border text-xs transition-all duration-300 ${
                                isLiveGpsBus
                                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                  : 'bg-cyan-50/70 border-cyan-200 text-[#0B1F3A]'
                              }`}
                            >
                              <span className="font-bold">{activeBusProgress.markerLabel}</span>
                              <span className="mx-1.5 opacity-50" aria-hidden="true">
                                ·
                              </span>
                              <span>{activeBusProgress.detailText}</span>
                            </div>
                          </div>
                        )}

                        <button
                          ref={(el) => {
                            mobileStopRefs.current[node.index] = el;
                          }}
                          type="button"
                          onClick={() => handleSelectBoardingStop(node.index)}
                          aria-pressed={isSelected}
                          className="w-full text-left relative flex items-stretch gap-3.5 pl-1 focus:outline-none"
                        >
                          <div className="flex flex-col items-center w-8 shrink-0">
                            <div
                              className={`w-8 h-8 rounded-full flex items-center justify-center font-mono text-xs font-bold border-2 transition-all duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none ${
                                isSelected
                                  ? 'bg-[#1D4ED8] border-[#1D4ED8] text-white ring-4 ring-blue-100 scale-105'
                                  : isApproaching
                                  ? 'bg-[#0B1F3A] border-[#0B1F3A] text-white'
                                  : 'bg-white border-cyan-600 text-[#0B1F3A]'
                              }`}
                            >
                              {node.index + 1}
                            </div>
                            {!isLastSlot && (
                              <div
                                className={`w-0.5 flex-1 min-h-[24px] my-1 transition-colors duration-300 ${
                                  isApproaching ? 'bg-[#1D4ED8]' : 'bg-cyan-200'
                                }`}
                              />
                            )}
                          </div>

                          <div
                            className={`flex-1 mb-3 rounded-lg px-3.5 py-2.5 border transition-all duration-200 ease-[cubic-bezier(0.16,1,0.3,1)] ${
                              isSelected
                                ? 'bg-blue-50/70 border-[#1D4ED8]'
                                : 'bg-white border-slate-200'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span
                                className={`text-sm ${
                                  isSelected ? 'font-bold text-[#1D4ED8]' : 'font-semibold text-slate-900'
                                }`}
                              >
                                {node.name}
                              </span>
                              <span className="font-mono text-xs font-bold text-[#0B1F3A] tabular-nums shrink-0">
                                {node.timeOffsetLabel}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 mt-1 text-[11px] text-slate-500">
                              <span>
                                {isSelected
                                  ? 'Selected Boarding Stop'
                                  : node.isOrigin
                                  ? 'From (Start Terminal)'
                                  : node.isDestination
                                  ? 'To (End Terminal)'
                                  : node.relativeLabel}
                              </span>
                              {node.clockLabel && (
                                <span className="font-mono tabular-nums text-slate-600">
                                  {node.clockLabel}
                                </span>
                              )}
                            </div>
                          </div>
                        </button>
                      </React.Fragment>
                    );
                  });
                })()}
              </div>
                </>
              )}
            </div>

            {/* Selected Stop & Estimated Arrival Time Output */}
            {arrivalEstimate && (
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 bg-slate-50 border border-slate-200 rounded-xl p-4 sm:p-5">
                <div className="md:col-span-5 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    <MapPin className="w-5 h-5 text-[#1D4ED8]" />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-slate-500">
                      Selected Boarding Stop (Stop {safeStopIndex + 1} of {activeStops.length})
                    </div>
                    <div className="text-lg font-bold text-[#0B1F3A] mt-0.5 truncate">
                      {selectedStopName}
                    </div>
                    <div className="text-xs text-slate-600 mt-1">
                      Route: {resolvedSelection.busLabel} · {resolvedSelection.from} → {resolvedSelection.to}
                    </div>
                  </div>
                </div>

                <div className="md:col-span-4 flex items-start gap-3">
                  <div className="w-10 h-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    <Clock className="w-5 h-5 text-[#0891B2]" />
                  </div>
                  <div>
                    <div className="text-xs font-medium text-slate-500">
                      Estimated Arrival Time
                    </div>
                    <div className="text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums mt-0.5">
                      ~{arrivalEstimate.etaMinutes} min
                    </div>
                    <div className="text-xs text-slate-600 mt-0.5 font-mono tabular-nums">
                      Expected at {arrivalEstimate.nextArrivalClock}
                      {arrivalEstimate.originDepartureClock
                        ? ` · Departs ${resolvedSelection.from} at ${arrivalEstimate.originDepartureClock}`
                        : ''}
                    </div>
                  </div>
                </div>

                <div className="md:col-span-3 flex flex-col justify-center md:border-l md:border-slate-200 md:pl-4">
                  <div
                    className={`text-xs font-bold ${
                      arrivalEstimate.mode === 'LIVE_GPS' ? 'text-emerald-700' : 'text-amber-800'
                    }`}
                  >
                    {arrivalEstimate.statusLabel}
                  </div>
                  <p className="text-xs text-slate-600 mt-1 leading-relaxed">
                    {arrivalEstimate.sourceDetail}
                  </p>
                  {arrivalEstimate.mode === 'LIVE_GPS' && arrivalEstimate.lastUpdatedLabel && (
                    <div className="text-[11px] font-mono text-emerald-700 mt-1 tabular-nums">
                      Updated {arrivalEstimate.lastUpdatedLabel}
                      {arrivalEstimate.distanceRemainingKm !== null
                        ? ` · ${arrivalEstimate.distanceRemainingKm} km away`
                        : ''}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Boarding Stop Arrival Alert ('Notify Me') */}
            <div className="border border-slate-200 rounded-xl p-4 sm:p-5 bg-white space-y-3">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="flex items-start gap-3">
                  <div
                    className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${
                      isAlertArmedForCurrentSelection
                        ? 'bg-blue-50 border-blue-200 text-[#1D4ED8]'
                        : 'bg-slate-50 border-slate-200 text-[#0B1F3A]'
                    }`}
                  >
                    {isAlertArmedForCurrentSelection ? (
                      <BellRing className="w-5 h-5" />
                    ) : (
                      <Bell className="w-5 h-5" />
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-bold text-[#0B1F3A]">
                      Notify Me Before Bus Arrives
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Receive an alert for <span className="font-semibold text-slate-800">{resolvedSelection.busLabel}</span>{' '}
                      at <span className="font-semibold text-slate-800">{selectedStopName}</span> ·{' '}
                      <span className="text-slate-500">
                        {notifyPermission === 'granted'
                          ? 'Browser notifications allowed'
                          : notifyPermission === 'denied'
                          ? 'Browser notifications blocked (in-app alert active)'
                          : notifyPermission === 'unsupported'
                          ? 'In-app browser alert mode'
                          : 'Click Notify Me to allow browser alerts'}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <div className="flex items-center gap-2">
                    <label
                      htmlFor="notify-threshold-select"
                      className="text-xs font-semibold text-slate-700 whitespace-nowrap"
                    >
                      Alert when:
                    </label>
                    <select
                      id="notify-threshold-select"
                      value={notifyThresholdStops}
                      onChange={(e) => handleThresholdSelectChange(Number(e.target.value))}
                      className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-[#0B1F3A] focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
                    >
                      {[1, 2, 3, 4, 5].map((count) => (
                        <option key={count} value={count}>
                          {count} {count === 1 ? 'stop' : 'stops'} away
                        </option>
                      ))}
                    </select>
                  </div>

                  {isAlertArmedForCurrentSelection ? (
                    <button
                      type="button"
                      onClick={handleCancelNotifyAlert}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors whitespace-nowrap shrink-0"
                    >
                      <BellOff className="w-4 h-4" />
                      <span>Alert Active · Cancel</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleActivateNotifyAlert}
                      disabled={activeStops.length === 0}
                      className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors disabled:opacity-50 whitespace-nowrap shrink-0"
                    >
                      <Bell className="w-4 h-4" />
                      <span>{activeAlert ? 'Notify Me Here Instead' : 'Notify Me'}</span>
                    </button>
                  )}
                </div>
              </div>

              {activeAlert && armedAlertStatus && (
                <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="text-slate-700">
                    <span className="font-semibold text-[#0B1F3A]">
                      Watching {activeAlert.busLabel} → {activeAlert.stopName}
                    </span>{' '}
                    <span className="text-slate-500">
                      (Threshold: ≤ {activeAlert.thresholdStops}{' '}
                      {activeAlert.thresholdStops === 1 ? 'stop' : 'stops'} away)
                    </span>
                    <span className="text-slate-400 mx-1.5" aria-hidden="true">
                      ·
                    </span>
                    <span className="font-medium text-slate-700">{armedAlertStatus.summaryText}</span>
                  </div>
                  {!isAlertArmedForCurrentSelection && (
                    <button
                      type="button"
                      onClick={handleCancelNotifyAlert}
                      className="text-xs font-semibold text-slate-500 hover:text-slate-800 self-start sm:self-auto whitespace-nowrap shrink-0"
                    >
                      Turn off alert
                    </button>
                  )}
                </div>
              )}

              {lastTriggeredNotice && (
                <div
                  role="status"
                  className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 flex items-start justify-between gap-3 text-xs"
                >
                  <div>
                    <div className="font-bold text-emerald-900">
                      {lastTriggeredNotice.title}{' '}
                      <span className="font-mono font-normal text-emerald-700">
                        · {lastTriggeredNotice.firedAtLabel}
                      </span>
                    </div>
                    <div className="text-emerald-800 mt-0.5">{lastTriggeredNotice.body}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setLastTriggeredNotice(null)}
                    className="text-emerald-700 hover:text-emerald-950 font-semibold whitespace-nowrap shrink-0"
                  >
                    Dismiss
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </section>

      {/* OpenStreetMap Corridor View & Slow Animated Bus Marker */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[#0B1F3A]">
              Corridor Map &amp; Slow Bus Route Animation
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {mapBus
                ? mapBus.trackingSource === 'LIVE_GPS'
                  ? `Live GPS feed active for ${mapBus.busNumber}`
                  : `Mapped corridor ${mapBus.routeCode} · Bus glides slowly along stops (${resolvedSelection?.from} → ${resolvedSelection?.to})`
                : routeMapTrack.hasExactCorridorCoords
                ? `Coimbatore route path mapped (${resolvedSelection?.from} → ${resolvedSelection?.to}) · Click any stop pin on map`
                : `Schematic corridor preview (${resolvedSelection?.from} → ${resolvedSelection?.to}) · Slow scheduled motion preview`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setBusMotionPlaying((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0"
          >
            {busMotionPlaying ? (
              <>
                <Pause className="w-3.5 h-3.5 text-[#0891B2]" />
                <span>Pause Bus Motion</span>
              </>
            ) : (
              <>
                <Play className="w-3.5 h-3.5 text-[#1D4ED8]" />
                <span>Play Slow Bus Motion</span>
              </>
            )}
          </button>
        </div>

        <div
          ref={mapContainerRef}
          className="w-full h-[380px] rounded-xl border border-slate-200 overflow-hidden bg-slate-100"
        />

        {mapBus && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 grid grid-cols-2 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">Feed Source</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {mapBus.trackingSource === 'LIVE_GPS'
                  ? 'Live Conductor GPS'
                  : 'Scheduled Timetable (Demo Baseline)'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 flex items-center gap-1">
                <Compass className="w-3.5 h-3.5" /> Mapped Coordinates
              </div>
              <div className="font-mono text-xs text-slate-800 mt-1 tabular-nums">
                {mapBus.currentLat.toFixed(4)}, {mapBus.currentLng.toFixed(4)}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500 flex items-center gap-1">
                <Navigation className="w-3.5 h-3.5" /> Live Speed
              </div>
              <div className="font-mono font-semibold text-slate-900 mt-0.5 tabular-nums">
                {mapBus.trackingSource === 'LIVE_GPS'
                  ? `${mapBus.speedKmh} km/h`
                  : 'Live GPS Offline'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Corridor Bus &amp; Crew</div>
              <div className="font-mono text-xs font-semibold text-[#0B1F3A] mt-1">
                {mapBus.busNumber} · {mapBus.driverName}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
