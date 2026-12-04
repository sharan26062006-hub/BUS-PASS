import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeftRight,
  Bus,
  CheckCircle2,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import PaymentCheckoutModal from '../../components/payments/PaymentCheckoutModal.tsx';
import SearchableLocationSelect from '../../components/ui/SearchableLocationSelect.tsx';
import { syncPublicPassToFirestore } from '../../lib/firestorePasses.ts';
import {
  type OfficialBusRouteEntry,
  type OfficialRouteMatch,
  buildOfficialRouteEntry,
  extractIndividualBusNumbers,
  findMatchingOfficialRoutes,
  getAvailableDestinationsForFrom,
  getAvailableFromLocations,
  normalizeLocationName,
} from '../../data/officialBusRoutes.ts';
import {
  FIXED_PASS_PRICES,
  PASS_PLAN_LABELS,
  PASS_VALIDITY_OPTIONS,
  type PassValidity,
  getFixedPassPrice,
} from '../../data/passPricing.ts';

interface RouteOption {
  id: number;
  routeCode: string;
  routeName: string;
  source: string;
  destination: string;
  stopsJson: string;
  dailyPricePublic: number;
  weeklyPricePublic: number;
  monthlyPricePublic: number;
  yearlyPricePublic: number;
  dailyPriceStudent: number;
  weeklyPriceStudent: number;
  monthlyPriceStudent: number;
  yearlyPriceStudent: number;
}

function readImageAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 1200000) {
      reject(new Error('File must be smaller than 1.2 MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(file);
  });
}

export default function ApplyPassPage() {
  const { user, profile } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [routes, setRoutes] = useState<RouteOption[]>([]);
  const [officialRoutes, setOfficialRoutes] = useState<readonly OfficialBusRouteEntry[]>([]);
  const [fromLocations, setFromLocations] = useState<readonly string[]>([]);
  const [totalStopsCount, setTotalStopsCount] = useState<number>(0);
  const [routesLoading, setRoutesLoading] = useState<boolean>(true);
  const [routesLoadError, setRoutesLoadError] = useState<string | null>(null);

  // Personal Details
  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [email, setEmail] = useState(user?.email || '');
  const [gender, setGender] = useState<'Male' | 'Female' | 'Other'>(
    (profile?.gender as any) || 'Male'
  );
  const [dateOfBirth, setDateOfBirth] = useState(profile?.dateOfBirth || '2004-06-15');
  const [photoUrl, setPhotoUrl] = useState(profile?.photoUrl || user?.avatarUrl || '');
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhone, setGuardianPhone] = useState('');

  // Pass Type (Strictly Student or Public)
  const [category, setCategory] = useState<'Student' | 'Public'>('Public');
  const [institutionName, setInstitutionName] = useState(profile?.institutionName || '');
  const [studentIdNumber, setStudentIdNumber] = useState(profile?.studentIdNumber || '');
  const [studentDocUrl, setStudentDocUrl] = useState('');

  // Dynamic Location Selection & Duration
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [apiDestinations, setApiDestinations] = useState<string[] | null>(null);
  const [destinationsLoading, setDestinationsLoading] = useState<boolean>(false);
  const [apiDetectResult, setApiDetectResult] = useState<{
    matched: boolean;
    busNumbers: string[];
    routes: OfficialRouteMatch[];
  } | null>(null);
  const [routeValidating, setRouteValidating] = useState<boolean>(false);
  const [validity, setValidity] = useState<PassValidity>('Monthly');
  const [voucherCode, setVoucherCode] = useState('');

  const destRequestIdRef = useRef(0);
  const detectRequestIdRef = useRef(0);

  const [submitting, setSubmitting] = useState(false);
  const [createdApp, setCreatedApp] = useState<{
    id: number;
    applicationCode: string;
    amount: number;
    validity: string;
    category: string;
  } | null>(null);

  const loadRouteCatalog = useCallback(async () => {
    setRoutesLoading(true);
    setRoutesLoadError(null);
    try {
      const [tariffRes, officialRes] = await Promise.all([
        api.get('/routes'),
        api.get('/routes/official'),
      ]);

      setRoutes(tariffRes.data?.routes || []);

      const list = Array.isArray(officialRes.data?.routes) ? officialRes.data.routes : [];
      const builtEntries: OfficialBusRouteEntry[] = list.map((r: any) =>
        buildOfficialRouteEntry(r.routeOrder, r.busNo, r.from, r.to, {
          stops: Array.isArray(r.stops) ? r.stops : [],
          stopsVerified: Boolean(r.stopsVerified),
          isBidirectional: Boolean(r.isBidirectional),
          isCircular: Boolean(r.isCircular),
        })
      );
      setOfficialRoutes(builtEntries);

      const apiFromList: string[] = Array.isArray(officialRes.data?.fromLocations)
        ? officialRes.data.fromLocations
        : getAvailableFromLocations(builtEntries);
      setFromLocations(apiFromList);

      const locationsList = Array.isArray(officialRes.data?.locations) ? officialRes.data.locations : [];
      setTotalStopsCount(locationsList.length);
    } catch {
      setRoutesLoadError('Unable to load bus routes from the database. Please retry.');
    } finally {
      setRoutesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadRouteCatalog();
  }, [loadRouteCatalog]);

  const localDestinations = useMemo<string[]>(() => {
    if (!source.trim() || officialRoutes.length === 0) return [];
    return getAvailableDestinationsForFrom(source, officialRoutes);
  }, [source, officialRoutes]);

  const availableToLocations = useMemo<string[]>(() => {
    if (!source.trim()) return [];
    return apiDestinations ?? localDestinations;
  }, [source, apiDestinations, localDestinations]);

  // Fetch filtered reachable destinations from backend API whenever From Location changes
  useEffect(() => {
    const reqId = ++destRequestIdRef.current;
    const cleanFrom = source.trim();
    if (!cleanFrom) {
      setApiDestinations(null);
      setDestinationsLoading(false);
      return;
    }

    setDestinationsLoading(true);
    api
      .get('/routes/destinations', { params: { from: cleanFrom } })
      .then((res) => {
        if (destRequestIdRef.current !== reqId) return;
        const fallbackList = getAvailableDestinationsForFrom(cleanFrom, officialRoutes);
        const list = Array.isArray(res.data?.destinations)
          ? (res.data.destinations as string[])
          : fallbackList;
        setApiDestinations(list);
        setDestination((prevDest) => {
          if (!prevDest) return '';
          const normPrev = normalizeLocationName(prevDest);
          const matchedDest = list.find((d) => normalizeLocationName(d) === normPrev);
          return matchedDest || '';
        });
      })
      .catch(() => {
        if (destRequestIdRef.current !== reqId) return;
        const fallbackList = getAvailableDestinationsForFrom(cleanFrom, officialRoutes);
        setApiDestinations(fallbackList);
        setDestination((prevDest) => {
          if (!prevDest) return '';
          const normPrev = normalizeLocationName(prevDest);
          const matchedDest = fallbackList.find((d) => normalizeLocationName(d) === normPrev);
          return matchedDest || '';
        });
      })
      .finally(() => {
        if (destRequestIdRef.current === reqId) {
          setDestinationsLoading(false);
        }
      });
  }, [source, officialRoutes]);

  const handleFromLocationChange = (nextFrom: string) => {
    setSource(nextFrom);
    setApiDestinations(null);
    if (!nextFrom) {
      setDestination('');
      return;
    }
    const nextDests = getAvailableDestinationsForFrom(nextFrom, officialRoutes);
    if (destination) {
      const normCurrentDest = normalizeLocationName(destination);
      const validDest = nextDests.find((d) => normalizeLocationName(d) === normCurrentDest);
      setDestination(validDest || '');
    }
  };

  const hasBothStops = Boolean(source.trim() && destination.trim());

  // Step 3: Fetch matching bus numbers only AFTER both From and To locations are selected
  useEffect(() => {
    const reqId = ++detectRequestIdRef.current;
    if (!hasBothStops) {
      setApiDetectResult(null);
      setRouteValidating(false);
      return;
    }

    setRouteValidating(true);
    api
      .get('/routes/detect-bus', { params: { from: source, to: destination } })
      .then((res) => {
        if (detectRequestIdRef.current !== reqId) return;
        const apiRoutes: OfficialRouteMatch[] = Array.isArray(res.data?.routes)
          ? (res.data.routes as any[]).map((r) => ({
              ...buildOfficialRouteEntry(r.routeOrder, r.busNo, r.from, r.to, {
                stops: Array.isArray(r.stops) ? r.stops : [],
                stopsVerified: Boolean(r.stopsVerified),
                isBidirectional: Boolean(r.isBidirectional),
                isCircular: Boolean(r.isCircular),
              }),
              matchKind: r.matchKind,
              matchedSegmentStops: Array.isArray(r.matchedSegmentStops) ? r.matchedSegmentStops : [],
            }))
          : [];
        setApiDetectResult({
          matched: Boolean(res.data?.matched),
          busNumbers: Array.isArray(res.data?.busNumbers) ? res.data.busNumbers : [],
          routes: apiRoutes,
        });
      })
      .catch(() => {
        if (detectRequestIdRef.current !== reqId) return;
        setApiDetectResult(null);
      })
      .finally(() => {
        if (detectRequestIdRef.current === reqId) {
          setRouteValidating(false);
        }
      });
  }, [hasBothStops, source, destination]);

  const matchingOfficialRoutes = useMemo(() => {
    if (!hasBothStops) return [];
    if (apiDetectResult) return apiDetectResult.routes;
    return findMatchingOfficialRoutes(source, destination, officialRoutes);
  }, [hasBothStops, apiDetectResult, source, destination, officialRoutes]);

  const detectedBusNumbers = useMemo(() => {
    if (!hasBothStops) return [];
    if (apiDetectResult) return apiDetectResult.busNumbers;
    return extractIndividualBusNumbers(matchingOfficialRoutes);
  }, [hasBothStops, apiDetectResult, matchingOfficialRoutes]);

  const isRouteConnected = useMemo(() => {
    if (!hasBothStops) return false;
    if (apiDetectResult) return apiDetectResult.matched && apiDetectResult.busNumbers.length > 0;
    return matchingOfficialRoutes.length > 0;
  }, [hasBothStops, apiDetectResult, matchingOfficialRoutes]);

  // Select tariff route row from DB (preferring Coimbatore corridor matching selected stops)
  const tariffRoute = useMemo(() => {
    if (routes.length === 0) return undefined;
    const cbeRoutes = routes.filter((r) => r.routeCode.startsWith('CBE-'));
    const normFrom = normalizeLocationName(source);
    const normTo = normalizeLocationName(destination);
    return (
      cbeRoutes.find(
        (r) =>
          (normFrom && r.stopsJson.toLowerCase().includes(normFrom)) ||
          (normTo && r.stopsJson.toLowerCase().includes(normTo))
      ) ||
      cbeRoutes[0] ||
      routes[0]
    );
  }, [routes, source, destination]);

  const calculatedPrice = getFixedPassPrice(validity);

  const handleSwapLocations = () => {
    if (!source && !destination) return;
    if (!destination) {
      showToast('Select destination', 'Choose a To Location before swapping.', 'info');
      return;
    }

    const normDest = normalizeLocationName(destination);
    const canonicalDestAsFrom = fromLocations.find((loc) => normalizeLocationName(loc) === normDest);
    if (!canonicalDestAsFrom) {
      showToast(
        'Reverse route unavailable',
        `No departing service is available from ${destination} back to ${source}.`,
        'info'
      );
      return;
    }

    const reverseDestinations = getAvailableDestinationsForFrom(canonicalDestAsFrom, officialRoutes);
    const normSource = normalizeLocationName(source);
    const canonicalSourceAsTo = reverseDestinations.find(
      (loc) => normalizeLocationName(loc) === normSource
    );

    setSource(canonicalDestAsFrom);
    setApiDestinations(null);
    setDestination(canonicalSourceAsTo || '');
    if (!canonicalSourceAsTo) {
      showToast(
        'Destination cleared',
        `Swapped From Location to ${canonicalDestAsFrom}. Please select an available To Location from the dropdown.`,
        'info'
      );
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      setPhotoUrl(dataUrl);
      showToast('Photo attached', 'Passenger photograph ready.', 'success');
    } catch (err: any) {
      showToast('Upload error', err.message, 'error');
    }
  };

  const handleStudentDocUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await readImageAsDataUrl(file);
      setStudentDocUrl(dataUrl);
      showToast('Document attached', 'Student ID document uploaded.', 'success');
    } catch (err: any) {
      showToast('Upload error', err.message, 'error');
    }
  };

  const validateForm = () => {
    if (!fullName.trim() || !/^[6-9]\d{9}$/.test(phone.trim()) || !email.trim() || !dateOfBirth) {
      showToast(
        'Missing fields',
        'Enter valid passenger name, 10-digit mobile number, email, and date of birth.',
        'error'
      );
      return false;
    }
    if (guardianPhone.trim() && !/^[6-9]\d{9}$/.test(guardianPhone.trim())) {
      showToast(
        'Invalid guardian phone',
        'Enter a valid 10-digit guardian mobile number or leave blank.',
        'error'
      );
      return false;
    }
    if (!photoUrl) {
      showToast('Photo required', 'Please upload a passenger photograph.', 'error');
      return false;
    }
    if (!source || !destination) {
      showToast(
        'Select locations',
        'Please select both From Location and To Location from the dropdowns.',
        'error'
      );
      return false;
    }
    if (destinationsLoading || routeValidating) {
      showToast('Checking route', 'Verifying available buses for your selected journey.', 'info');
      return false;
    }
    if (!isRouteConnected || detectedBusNumbers.length === 0) {
      showToast(
        'No direct bus available',
        `No direct bus connects ${source} to ${destination}. Please select a connected destination.`,
        'error'
      );
      return false;
    }
    if (category === 'Student') {
      if (!institutionName.trim() || !studentIdNumber.trim() || !studentDocUrl) {
        showToast(
          'Student details required',
          'Provide institution name, student ID number, and upload your student ID document.',
          'error'
        );
        return false;
      }
    }
    return true;
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateForm()) return;
    setSubmitting(true);
    try {
      const res = await api.post('/applications', {
        routeId: tariffRoute?.id || null,
        fullName,
        phone,
        email,
        gender,
        dateOfBirth,
        photoUrl,
        guardianName: guardianName.trim() || null,
        guardianPhone: guardianPhone.trim() || null,
        category,
        institutionName: category === 'Student' ? institutionName : null,
        studentIdNumber: category === 'Student' ? studentIdNumber : null,
        studentDocUrl: category === 'Student' ? studentDocUrl : null,
        source,
        destination,
        validity,
        voucherCode: voucherCode.trim() || null,
      });

      const app = res.data.application;
      const issuedPendingPass = res.data.pass;
      if (issuedPendingPass?.passCode && issuedPendingPass?.qrGuardHash) {
        void syncPublicPassToFirestore(issuedPendingPass).catch(() => undefined);
      }
      showToast(
        'Application Submitted',
        `${app.applicationCode}${issuedPendingPass?.passCode ? ` · Pass ID ${issuedPendingPass.passCode}` : ''} saved. Complete payment next.`,
        'success'
      );
      setCreatedApp({
        id: app.id,
        applicationCode: app.applicationCode,
        amount: app.amount,
        validity: app.validity || validity,
        category: app.category || category,
      });
    } catch (err: any) {
      showToast(
        'Submission failed',
        err?.response?.data?.error || 'Could not submit application.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Apply for Bus Pass</h1>
        <p className="text-sm text-slate-600 mt-1">
          Select your From Location and an available To Location, choose your pass type and duration, and submit your application.
        </p>
      </div>

      <form onSubmit={handleSubmitApplication} className="space-y-6">
        {/* Section 1: Dynamic From & To Location Dropdowns */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-7 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-[#0B1F3A]">
                From &amp; To Location Selection
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {routesLoading
                  ? 'Loading Coimbatore locations from database...'
                  : `${fromLocations.length} starting locations · ${totalStopsCount} total stops`}
              </p>
            </div>
            {routesLoadError && (
              <button
                type="button"
                onClick={() => void loadRouteCatalog()}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Retry Loading Routes</span>
              </button>
            )}
          </div>

          {routesLoadError && (
            <div className="flex items-start gap-2 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span>{routesLoadError}</span>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-start">
            <SearchableLocationSelect
              id="apply-from-location"
              label="From Location"
              placeholder="Choose From Location"
              chooseOptionLabel="Choose From Location"
              value={source}
              locations={fromLocations}
              onChange={handleFromLocationChange}
              disabled={routesLoading || fromLocations.length === 0}
              loading={routesLoading}
              helperText={
                routesLoading
                  ? 'Loading Coimbatore bus stops...'
                  : source
                    ? `Selected: ${source} · ${availableToLocations.length} ${
                        availableToLocations.length === 1 ? 'destination' : 'destinations'
                      } reachable`
                    : `Search and choose from ${fromLocations.length} Coimbatore bus stops`
              }
              errorText={
                !routesLoading && fromLocations.length === 0
                  ? 'No starting locations available'
                  : undefined
              }
            />

            <div className="flex justify-center md:pt-6">
              <button
                type="button"
                onClick={handleSwapLocations}
                disabled={!source && !destination}
                aria-label="Swap From and To locations"
                title="Swap From and To locations"
                className="inline-flex items-center gap-1.5 px-3 py-2.5 text-xs font-semibold text-[#0B1F3A] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg transition-colors disabled:opacity-50"
              >
                <ArrowLeftRight className="w-4 h-4 text-[#0891B2]" />
                <span className="md:hidden">Swap Locations</span>
              </button>
            </div>

            <SearchableLocationSelect
              id="apply-to-location"
              label="To Location"
              placeholder="Choose To Location"
              chooseOptionLabel="Choose To Location"
              value={destination}
              locations={availableToLocations}
              onChange={setDestination}
              disabled={!source || routesLoading || (availableToLocations.length === 0 && !destinationsLoading)}
              loading={destinationsLoading}
              helperText={
                !source
                  ? 'Select From Location first to search reachable destinations'
                  : destinationsLoading
                    ? 'Loading reachable destinations...'
                    : destination
                      ? `Selected: ${destination}`
                      : `Showing ${availableToLocations.length} ${
                          availableToLocations.length === 1 ? 'destination' : 'destinations'
                        } reachable from ${source}`
              }
              errorText={
                source && availableToLocations.length === 0 && !destinationsLoading
                  ? `No destinations are available from ${source}.`
                  : undefined
              }
            />
          </div>

          {/* Step 3: Show Available Bus Numbers ONLY after To Location is selected */}
          {hasBothStops && (
            <div className="pt-2">
              {routeValidating && detectedBusNumbers.length === 0 ? (
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 flex items-center gap-2">
                  <Bus className="w-4 h-4 text-[#0891B2] shrink-0" />
                  <span>Finding buses connecting {source} to {destination}...</span>
                </div>
              ) : detectedBusNumbers.length > 0 ? (
                <div
                  data-testid="available-buses-section"
                  className="p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Bus className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span className="text-xs font-bold text-[#0B1F3A]">
                        Available Bus {detectedBusNumbers.length === 1 ? 'Number' : 'Numbers'} (
                        {detectedBusNumbers.length})
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-slate-700">
                      {source} → {destination}
                    </span>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {detectedBusNumbers.map((busNum) => (
                      <span
                        key={busNum}
                        className="inline-flex items-center px-2.5 py-1 rounded-md text-xs font-mono font-bold bg-[#0B1F3A] text-white"
                      >
                        {busNum}
                      </span>
                    ))}
                  </div>

                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    {matchingOfficialRoutes.map((m) => (
                      <div
                        key={m.routeOrder}
                        className="p-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700 space-y-1"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <span className="font-semibold text-[#0B1F3A]">
                              Bus {m.individualBusNumbers.join(', ')}
                            </span>{' '}
                            <span className="text-slate-500">
                              ({m.from} {m.isBidirectional ? '⇄' : '→'} {m.to})
                            </span>
                          </div>
                          <span className="text-[11px] font-medium text-emerald-700">
                            {source} → {destination}
                          </span>
                        </div>
                        {m.matchedSegmentStops.length >= 2 && (
                          <div className="text-[11px] text-slate-500 leading-relaxed">
                            <span className="font-medium text-slate-700">Journey stops:</span>{' '}
                            {m.matchedSegmentStops.join(' → ')}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div
                  data-testid="no-direct-bus-alert"
                  className="flex items-start gap-2 p-3.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-800"
                >
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-bold">No direct bus available</span> between{' '}
                    <span className="font-semibold">{source}</span> and{' '}
                    <span className="font-semibold">{destination}</span>. Please choose another reachable To Location.
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Section 2: Passenger Details & Pass Type */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-7 space-y-6">
          <h2 className="text-lg font-bold text-[#0B1F3A]">Passenger Details &amp; Pass Type</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="passenger-name" className="block text-xs font-medium text-slate-700 mb-1.5">
                Passenger Name
              </label>
              <input
                id="passenger-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Enter full name"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="passenger-mobile" className="block text-xs font-medium text-slate-700 mb-1.5">
                Mobile Number
              </label>
              <input
                id="passenger-mobile"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="10-digit mobile"
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>

            <div>
              <label htmlFor="passenger-email" className="block text-xs font-medium text-slate-700 mb-1.5">
                Email Address
              </label>
              <input
                id="passenger-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Gender</label>
                <select
                  value={gender}
                  onChange={(e) => setGender(e.target.value as any)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">Date of Birth</label>
                <input
                  type="date"
                  value={dateOfBirth}
                  onChange={(e) => setDateOfBirth(e.target.value)}
                  className="w-full px-3 py-2.5 text-sm border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Guardian / Guard Name (Optional)
              </label>
              <input
                type="text"
                value={guardianName}
                onChange={(e) => setGuardianName(e.target.value)}
                placeholder="Parent or Emergency Guardian Name"
                className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Guardian Mobile Number (Optional)
              </label>
              <input
                type="tel"
                value={guardianPhone}
                onChange={(e) => setGuardianPhone(e.target.value)}
                placeholder="10-digit guardian mobile"
                className="w-full px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
            </div>
          </div>

          {/* Passenger Photo Upload */}
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">
              Passenger Photograph (Passport size, max 1.2 MB)
            </label>
            <div className="flex items-center gap-4">
              <div className="w-20 h-24 rounded-lg border border-slate-300 bg-slate-50 overflow-hidden flex items-center justify-center shrink-0">
                {photoUrl ? (
                  <img src={photoUrl} alt="Passenger preview" className="w-full h-full object-cover" />
                ) : (
                  <span className="text-[11px] text-slate-400">No photo</span>
                )}
              </div>
              <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg">
                <Upload className="w-4 h-4 text-[#1D4ED8]" />
                <span>{photoUrl ? 'Change Photograph' : 'Upload Photograph'}</span>
                <input type="file" accept="image/*" onChange={handlePhotoUpload} className="hidden" />
              </label>
            </div>
          </div>

          {/* Pass Type */}
          <div className="pt-4 border-t border-slate-200">
            <label className="block text-xs font-medium text-slate-700 mb-2">Pass Type</label>
            <div className="grid grid-cols-2 gap-3 max-w-md">
              {(['Public', 'Student'] as const).map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setCategory(cat)}
                  className={`py-3 px-4 rounded-lg border text-sm font-semibold text-left transition-colors ${
                    category === cat
                      ? 'border-[#1D4ED8] bg-blue-50 text-[#0B1F3A]'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <div>{cat}</div>
                  <div className="text-xs font-normal text-slate-500 mt-0.5">
                    {cat === 'Student' ? 'Student verification pass' : 'Standard commuter pass'}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {category === 'Student' && (
            <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
              <h3 className="text-sm font-bold text-[#0B1F3A]">Student Verification Details</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Institution Name
                  </label>
                  <input
                    type="text"
                    value={institutionName}
                    onChange={(e) => setInstitutionName(e.target.value)}
                    placeholder="PSG College of Technology, Coimbatore"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Student ID Number
                  </label>
                  <input
                    type="text"
                    value={studentIdNumber}
                    onChange={(e) => setStudentIdNumber(e.target.value)}
                    placeholder="2023103542"
                    className="w-full px-3.5 py-2.5 text-sm font-mono bg-white border border-slate-300 rounded-lg"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-2">
                  Student ID Card / Bonafide Document
                </label>
                <div className="flex items-center gap-3">
                  <label className="cursor-pointer inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg">
                    <Upload className="w-4 h-4 text-[#1D4ED8]" />
                    <span>{studentDocUrl ? 'Replace ID Document' : 'Upload Student ID Image'}</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleStudentDocUpload}
                      className="hidden"
                    />
                  </label>
                  {studentDocUrl && (
                    <span className="text-xs text-emerald-700 font-medium inline-flex items-center gap-1">
                      <CheckCircle2 className="w-4 h-4" /> Document attached
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Section 3: Duration, Summary & Submit Application */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-7 space-y-6">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <label className="block text-xs font-medium text-slate-700">
                Select Pass Plan
              </label>
              <span className="text-[11px] text-slate-500">
                Project-defined proposed pass pricing
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {PASS_VALIDITY_OPTIONS.map((v) => {
                const fee = FIXED_PASS_PRICES[v];
                return (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setValidity(v)}
                    className={`p-3.5 rounded-lg border text-left transition-colors ${
                      validity === v
                        ? 'border-[#1D4ED8] bg-blue-50 text-[#0B1F3A]'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="text-sm font-semibold">{PASS_PLAN_LABELS[v]}</div>
                    <div className="text-base font-bold font-mono tabular-nums text-[#0B1F3A] mt-1">
                      ₹{fee}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Reward Voucher Code (Optional)
            </label>
            <input
              type="text"
              value={voucherCode}
              onChange={(e) => setVoucherCode(e.target.value)}
              placeholder="Paste claimed voucher code from Rewards"
              className="w-full max-w-sm px-3.5 py-2.5 text-sm font-mono uppercase border border-slate-300 rounded-lg"
            />
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 grid grid-cols-1 sm:grid-cols-4 gap-4 text-sm">
            <div>
              <div className="text-xs text-slate-500">From Location</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {source || 'Not Selected'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">To Location</div>
              <div className="font-semibold text-slate-900 mt-0.5">
                {destination || 'Not Selected'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">Available Bus Numbers</div>
              <div className="font-mono font-bold text-[#0B1F3A] mt-0.5">
                {!hasBothStops
                  ? '—'
                  : routeValidating
                    ? 'Checking...'
                    : detectedBusNumbers.length > 0
                      ? detectedBusNumbers.join(', ')
                      : 'No direct bus available'}
              </div>
            </div>
            <div>
              <div className="text-xs text-slate-500">
                Pass Fee ({PASS_PLAN_LABELS[validity]} · {category})
              </div>
              <div className="text-xl font-bold font-mono tabular-nums text-[#0B1F3A] mt-0.5">
                ₹{calculatedPrice}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-3 pt-2 border-t border-slate-200">
            <button
              type="submit"
              disabled={submitting}
              className="w-full sm:w-auto px-6 py-3 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors disabled:opacity-60"
            >
              {submitting ? 'Submitting Application...' : 'Submit Application'}
            </button>
          </div>
        </div>
      </form>

      {createdApp && (
        <PaymentCheckoutModal
          open={true}
          applicationId={createdApp.id}
          applicationCode={createdApp.applicationCode}
          amount={createdApp.amount}
          validity={createdApp.validity}
          category={createdApp.category}
          onClose={() => {
            setCreatedApp(null);
            navigate('/dashboard/history');
          }}
          onSuccess={() => {
            setCreatedApp(null);
            showToast(
              'Digital QR Pass Card Ready',
              'Your pass card with QR Guard and Card Password is now shown in Pass History and Wallet.',
              'success'
            );
            navigate('/dashboard/history');
          }}
        />
      )}
    </div>
  );
}
