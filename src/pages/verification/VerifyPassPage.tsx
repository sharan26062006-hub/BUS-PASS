import React, { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import jsQR from 'jsqr';
import {
  AlertTriangle,
  ArrowLeft,
  Bus,
  Camera,
  CheckCircle2,
  Clock,
  ImageUp,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  X,
  XCircle,
} from 'lucide-react';
import { Camera as CapacitorCamera } from '@capacitor/camera';
import { api } from '../../lib/api.ts';
import { isNativePlatform } from '../../lib/platform.ts';
import FeaturedPassCard, { type FeaturedPassData } from '../../components/passes/FeaturedPassCard.tsx';

interface VerifyResult {
  valid: boolean;
  isServiceError?: boolean;
  qrGuardVerified?: boolean;
  qrGuardHash?: string;
  cardPassword?: string | null;
  qrBaseConfigured?: boolean;
  status: string;
  statusLabel?: string;
  statusColor?: 'green' | 'red' | 'orange' | 'amber';
  message: string;
  pass?: {
    passCode: string;
    applicationCode?: string | null;
    passengerName: string;
    phone?: string;
    photoUrl?: string;
    gender?: string | null;
    dateOfBirth?: string | null;
    dobMasked?: boolean;
    institutionName?: string | null;
    guardianName?: string | null;
    guardianPhone?: string | null;
    category: string;
    validity: string;
    source: string;
    boardingLocation?: string;
    destination: string;
    busNumber?: string | null;
    routeCode?: string | null;
    routeName?: string | null;
    applyDate?: string | null;
    issueDate?: string | null;
    expiryDate?: string | null;
    applicationStatus?: string;
    currentPassStatus?: string;
    status?: string;
    qrGuardHash?: string;
    cardPassword?: string | null;
    qrDataUrl?: string | null;
    verifyUrl?: string | null;
    qrBaseConfigured?: boolean;
    photoToken?: string;
  };
}

function extractTokenFromQrText(rawText: string): { token: string; guard?: string } | null {
  const trimmed = rawText.replace(/[\s\u200B-\u200D\uFEFF]+/g, '').trim();
  if (!trimmed) return null;

  try {
    if (
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('/verify-pass/') ||
      trimmed.startsWith('/verify/') ||
      trimmed.startsWith('/pass-card/')
    ) {
      const url = new URL(trimmed, window.location.origin);
      const cleanPathname = url.pathname.replace(/\/+$/, '');
      const match = cleanPathname.match(/\/(?:verify-pass|verify|pass-card)\/([^/?#]+)$/i);
      if (match && match[1]) {
        const token = decodeURIComponent(match[1]).trim();
        const guard = url.searchParams.get('guard')?.trim().toUpperCase() || undefined;
        if (token) return { token, guard };
      }
      const queryToken =
        url.searchParams.get('passId') ||
        url.searchParams.get('passCode') ||
        url.searchParams.get('id') ||
        url.searchParams.get('code');
      if (queryToken && queryToken.trim()) {
        const guard = url.searchParams.get('guard')?.trim().toUpperCase() || undefined;
        return { token: queryToken.trim(), guard };
      }
    }
  } catch {
    // Fallback to raw identifier
  }

  return { token: trimmed };
}

export default function VerifyPassPage() {
  const { token } = useParams();
  const [searchParams] = useSearchParams();
  const guardParam = searchParams.get('guard') || '';
  const navigate = useNavigate();

  const isTokenView = Boolean(token);

  const [query, setQuery] = useState(token || '');
  const [loading, setLoading] = useState(Boolean(token));
  const [result, setResult] = useState<VerifyResult | null>(null);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [scanError, setScanError] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setScannerOpen(false);
  };

  useEffect(() => {
    const previousTitle = document.title;
    document.title = 'TN BUS SEVAI | Passenger Verification';
    return () => {
      document.title = previousTitle;
      stopCamera();
    };
  }, []);

  const performVerify = async (identifier: string, guard?: string) => {
    const clean = identifier.trim();
    if (!clean) return;
    setLoading(true);
    try {
      const qs = guard ? `?guard=${encodeURIComponent(guard)}` : '';
      let apiResult:
        | { ok: true; data: any }
        | { ok: false; status: number | null; data: any };

      try {
        const res = await api.get(`/passes/verify/${encodeURIComponent(clean)}${qs}`);
        apiResult = { ok: true, data: res.data };
      } catch (err: any) {
        apiResult = {
          ok: false,
          status: typeof err?.response?.status === 'number' ? err.response.status : null,
          data: err?.response?.data,
        };
      }

      if (apiResult.ok) {
        const payload = apiResult.data;
        if (
          payload &&
          typeof payload === 'object' &&
          !payload.isServiceError &&
          payload.status !== 'ServiceError' &&
          (typeof payload.statusLabel === 'string' || typeof payload.status === 'string')
        ) {
          setResult(payload as VerifyResult);
          return;
        }

        setResult({
          valid: false,
          isServiceError: true,
          qrGuardVerified: false,
          cardPassword: null,
          status: 'ServiceError',
          statusLabel: 'VERIFICATION ERROR',
          statusColor: 'amber',
          message:
            (typeof payload?.message === 'string' && payload.message) ||
            'Unexpected verification service response. Please retry.',
        });
        return;
      }

      // Only treat explicit JSON 400 / 404 responses containing a structured verification payload
      // as authoritative database verdicts; never let 5xx, 429, 408, or network/proxy errors appear as INVALID.
      const isAuthoritativeClientVerdict =
        (apiResult.status === 400 || apiResult.status === 404) &&
        apiResult.data &&
        typeof apiResult.data === 'object' &&
        !apiResult.data.isServiceError &&
        (typeof apiResult.data.statusLabel === 'string' || typeof apiResult.data.status === 'string');

      if (isAuthoritativeClientVerdict) {
        const data = apiResult.data;
        setResult({
          valid: false,
          qrGuardVerified: data.qrGuardVerified ?? false,
          qrGuardHash: data.qrGuardHash,
          cardPassword: null,
          status: data.status || 'Invalid',
          statusLabel: data.statusLabel || 'INVALID',
          statusColor: data.statusColor || 'red',
          message:
            data.message ||
            data.error ||
            'Invalid verification Pass ID or token. No TN BUS SEVAI digital pass matches this code.',
          pass: data.pass,
        });
        return;
      }

      setResult({
        valid: false,
        isServiceError: true,
        qrGuardVerified: false,
        cardPassword: null,
        status: 'ServiceError',
        statusLabel: 'VERIFICATION ERROR',
        statusColor: 'amber',
        message:
          (typeof apiResult.data === 'object' && (apiResult.data?.message || apiResult.data?.error)) ||
          'Unable to connect to the TN BUS SEVAI verification server. Please check your internet connection and retry.',
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (token) {
      setQuery(token);
      performVerify(token, guardParam);
    } else {
      setResult(null);
      setLoading(false);
    }
  }, [token, guardParam]);

  const handleQrDecoded = (rawText: string) => {
    const parsed = extractTokenFromQrText(rawText);
    if (!parsed) {
      setScanError('Could not read a valid TN BUS SEVAI Pass ID or verification token from this QR code.');
      return;
    }
    stopCamera();
    setScanError('');
    const target = parsed.guard
      ? `/verify/${encodeURIComponent(parsed.token)}?guard=${encodeURIComponent(parsed.guard)}`
      : `/verify/${encodeURIComponent(parsed.token)}`;
    navigate(target);
  };

  const startCameraScan = async () => {
    setScanError('');
    try {
      if (isNativePlatform()) {
        const perm = await CapacitorCamera.checkPermissions();
        if (perm.camera !== 'granted') {
          const requested = await CapacitorCamera.requestPermissions({ permissions: ['camera'] });
          if (requested.camera !== 'granted') {
            setScanError(
              'Camera permission is required to scan QR codes. Allow Camera access in Android App Settings or use "Scan QR Image".'
            );
            setScannerOpen(false);
            return;
          }
        }
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScannerOpen(true);

      const scanFrame = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(imgData.data, imgData.width, imgData.height, {
              inversionAttempts: 'attemptBoth',
            });
            if (code?.data) {
              handleQrDecoded(code.data);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(scanFrame);
      };

      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => undefined);
          rafRef.current = requestAnimationFrame(scanFrame);
        }
      }, 80);
    } catch {
      setScanError('Camera access unavailable or denied. Use "Scan QR Image" or enter Pass ID.');
      setScannerOpen(false);
    }
  };

  const handleQrImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setScanError('');

    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setScanError('Could not inspect image.');
          return;
        }
        ctx.drawImage(img, 0, 0);
        const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
        const code = jsQR(imgData.data, imgData.width, imgData.height);
        if (code?.data) {
          handleQrDecoded(code.data);
        } else {
          setScanError('No readable QR code found in the uploaded image.');
        }
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setScanError('Invalid image file.');
    };
    img.src = url;
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    navigate(`/verify/${encodeURIComponent(query.trim())}`);
  };

  const statusTheme = (() => {
    if (!result) return null;
    if (result.isServiceError || result.status === 'ServiceError') {
      return {
        banner: 'bg-amber-700 text-white',
        border: 'border-amber-300',
        Icon: AlertTriangle,
        label: 'VERIFICATION ERROR',
      };
    }
    if (result.valid && (result.statusColor === 'green' || result.status === 'Active')) {
      return {
        banner: 'bg-emerald-600 text-white',
        border: 'border-emerald-300',
        Icon: CheckCircle2,
        label: 'ACTIVE',
      };
    }
    if (
      result.statusColor === 'orange' ||
      result.status === 'Cancelled' ||
      result.status === 'Revoked' ||
      result.status === 'Suspended' ||
      result.statusLabel === 'CANCELLED'
    ) {
      return {
        banner: 'bg-orange-600 text-white',
        border: 'border-orange-300',
        Icon: AlertTriangle,
        label: 'CANCELLED',
      };
    }
    if (result.statusColor === 'amber' || result.status === 'Pending') {
      return {
        banner: 'bg-amber-600 text-white',
        border: 'border-amber-300',
        Icon: Clock,
        label: 'PENDING',
      };
    }
    if (result.status === 'Rejected' || result.statusLabel === 'REJECTED') {
      return {
        banner: 'bg-red-600 text-white',
        border: 'border-red-300',
        Icon: XCircle,
        label: 'REJECTED',
      };
    }
    if (result.status === 'Expired' || result.statusLabel === 'EXPIRED') {
      return {
        banner: 'bg-red-600 text-white',
        border: 'border-red-300',
        Icon: XCircle,
        label: 'EXPIRED',
      };
    }
    return {
      banner: 'bg-red-600 text-white',
      border: 'border-red-300',
      Icon: XCircle,
      label: 'INVALID',
    };
  })();

  const featuredCardData: FeaturedPassData | null = result?.pass
    ? {
        passCode: result.pass.passCode,
        applicationCode: result.pass.applicationCode || result.pass.passCode,
        passengerName: result.pass.passengerName,
        phone: result.pass.phone || 'Not Provided',
        photoUrl: result.pass.photoUrl,
        dateOfBirth: result.pass.dateOfBirth || null,
        dobMasked: result.pass.dobMasked ?? true,
        institutionName: result.pass.institutionName || null,
        guardianName: result.pass.guardianName,
        guardianPhone: result.pass.guardianPhone,
        category: result.pass.category,
        source: result.pass.boardingLocation || result.pass.source,
        destination: result.pass.destination,
        validity: result.pass.validity,
        applyDate: result.pass.applyDate,
        issueDate: result.pass.issueDate,
        expiryDate: result.pass.expiryDate,
        status: result.pass.currentPassStatus || result.pass.status || result.status,
        paymentStatus: 'Paid',
        routeCode: result.pass.routeCode,
        routeName: result.pass.routeName,
        busNumber: result.pass.busNumber,
        qrGuardHash: result.qrGuardHash || result.pass.qrGuardHash,
        cardPassword: null,
        qrDataUrl: result.pass.qrDataUrl,
        verifyUrl: result.pass.verifyUrl,
        qrBaseConfigured: result.pass.qrBaseConfigured ?? result.qrBaseConfigured,
      }
    : null;

  return (
    <div className="min-h-screen bg-[#F1F5F9] flex flex-col">
      {/* Government-Style Official Header */}
      <header className="bg-[#0B1F3A] text-white border-b-2 border-[#0891B2]">
        <div className="max-w-4xl mx-auto px-4 py-3.5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#0891B2] flex items-center justify-center shrink-0">
              <Bus className="w-5 h-5 text-white" />
            </div>
            <div>
              <div className="text-base sm:text-lg font-bold tracking-wide leading-tight">
                TN BUS SEVAI
              </div>
              <div className="text-[11px] sm:text-xs text-cyan-200 font-medium">
                Tamil Nadu State Transport Corporation (TNSTC)
              </div>
            </div>
          </div>

          {!isTokenView && (
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-cyan-200 hover:text-white"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Home</span>
            </Link>
          )}
        </div>
      </header>

      <main className="flex-1 w-full max-w-4xl mx-auto px-4 py-6 sm:py-8 space-y-5">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-[#0B1F3A]">
            Public Digital Bus Pass Verification
          </h1>
          <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
            {isTokenView
              ? 'Live passenger transit pass verification from TN BUS SEVAI official registry.'
              : 'Scan a passenger QR code or enter a unique Bus Pass ID (e.g. TNDP-2026-152829) to verify travel authorization.'}
          </p>
        </div>

        {/* Scanner & Manual Lookup Box */}
        {!isTokenView && (
          <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 shadow-sm">
            <form onSubmit={handleSubmit} className="flex flex-wrap gap-2">
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Enter Pass ID or Verification Token (e.g. TNDP-2026-849201)"
                className="flex-1 min-w-[200px] px-3.5 py-2.5 text-sm font-mono border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
              />
              <button
                type="submit"
                disabled={loading}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors inline-flex items-center gap-2 disabled:opacity-60"
              >
                <Search className="w-4 h-4" />
                <span>{loading ? 'Checking...' : 'Verify'}</span>
              </button>
            </form>

            <div className="mt-3 flex flex-wrap items-center gap-2.5">
              {!scannerOpen ? (
                <button
                  type="button"
                  onClick={startCameraScan}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg"
                >
                  <Camera className="w-4 h-4 text-[#0891B2]" />
                  <span>Scan with Camera</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={stopCamera}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg"
                >
                  <X className="w-4 h-4" />
                  <span>Stop Camera</span>
                </button>
              )}

              <label className="cursor-pointer inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded-lg">
                <ImageUp className="w-4 h-4 text-[#1D4ED8]" />
                <span>Scan QR Image</span>
                <input type="file" accept="image/*" onChange={handleQrImageUpload} className="hidden" />
              </label>
            </div>

            {scanError && (
              <div className="mt-3 text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {scanError}
              </div>
            )}

            {scannerOpen && (
              <div className="mt-4 rounded-xl overflow-hidden border border-slate-300 bg-black relative max-w-md">
                <video ref={videoRef} className="w-full h-64 object-cover" muted playsInline />
                <canvas ref={canvasRef} className="hidden" />
                <div className="absolute bottom-2 inset-x-2 text-center text-[11px] font-medium text-white bg-black/60 py-1 rounded">
                  Point camera at the passenger TN BUS SEVAI QR code
                </div>
              </div>
            )}
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center shadow-sm">
            <QrCode className="w-8 h-8 text-[#0891B2] mx-auto" />
            <div className="text-sm font-semibold text-[#0B1F3A] mt-3">
              Verifying Digital Bus Pass Record...
            </div>
          </div>
        )}

        {/* Verification Verdict Banner */}
        {!loading && result && statusTheme && (
          <div
            className={`rounded-xl border ${statusTheme.border} overflow-hidden shadow-sm`}
          >
            <div
              className={`px-5 py-4 flex flex-wrap items-center justify-between gap-3 ${statusTheme.banner}`}
            >
              <div className="flex items-center gap-3">
                <statusTheme.Icon className="w-7 h-7 shrink-0" />
                <div>
                  <div className="text-lg sm:text-xl font-extrabold tracking-wide leading-tight">
                    PASS STATUS: {statusTheme.label}
                  </div>
                  <div className="text-xs sm:text-sm opacity-95 mt-0.5">{result.message}</div>
                </div>
              </div>

              <div className="inline-flex items-center gap-1.5 text-xs font-bold bg-black/20 px-3 py-1.5 rounded-lg">
                {result.qrGuardVerified ? (
                  <>
                    <ShieldCheck className="w-4 h-4 text-emerald-200" />
                    <span>QR Guard Verified</span>
                  </>
                ) : (
                  <>
                    <ShieldAlert className="w-4 h-4 text-red-100" />
                    <span>Verification Alert</span>
                  </>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Identical Original Digital Bus Pass Card */}
        {!loading && featuredCardData && (
          <FeaturedPassCard
            pass={featuredCardData}
            titleLabel="TAMIL NADU DIGITAL BUS PASS"
            isVerificationView={true}
          />
        )}

        {/* Fallback when Pass ID / QR token does not exist or verification server is unreachable */}
        {!loading && result && !featuredCardData && (
          result.isServiceError ? (
            <div className="bg-white border border-amber-200 rounded-xl p-8 text-center shadow-sm space-y-3">
              <AlertTriangle className="w-10 h-10 text-amber-600 mx-auto" />
              <div className="text-base font-bold text-slate-900">
                Verification Service Temporarily Unavailable
              </div>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                {result.message}
              </p>
              {token && (
                <button
                  type="button"
                  onClick={() => performVerify(token, guardParam)}
                  className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                >
                  Retry Verification
                </button>
              )}
            </div>
          ) : (
            <div className="bg-white border border-red-200 rounded-xl p-8 text-center shadow-sm space-y-2">
              <XCircle className="w-10 h-10 text-red-600 mx-auto" />
              <div className="text-base font-bold text-slate-900">
                Invalid or Unknown Bus Pass
              </div>
              <p className="text-xs sm:text-sm text-slate-600 max-w-md mx-auto">
                No passenger digital bus pass matches the scanned QR code or Pass ID in the TN BUS SEVAI database.
              </p>
            </div>
          )
        )}
      </main>

      {/* Official Verification Portal Footer */}
      <footer className="bg-white border-t border-slate-200 py-4 px-4 text-center">
        <p className="text-xs font-medium text-slate-600">
          TN BUS SEVAI — Official Digital Bus Pass Verification Portal (Tamil Nadu State Transport Corporation).
        </p>
      </footer>
    </div>
  );
}
