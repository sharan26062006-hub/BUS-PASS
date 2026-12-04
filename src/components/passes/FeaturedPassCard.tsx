import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  Download,
  ExternalLink,
  KeyRound,
  Phone,
  QrCode,
  ShieldCheck,
  UserCheck,
} from 'lucide-react';
import { downloadDigitalPassPdf } from '../../utils/pdfGenerator.ts';
import { getFixedPassPrice } from '../../data/passPricing.ts';
import { isNativePlatform, openExternalUrlInAppBrowser, resolveApiUrl } from '../../lib/platform.ts';
import { StatusIndicator } from '../ui/CommonUI.tsx';

export interface FeaturedPassData {
  id?: number;
  passCode?: string | null;
  applicationCode?: string | null;
  passengerName: string;
  phone: string;
  photoUrl?: string | null;
  guardianName?: string | null;
  guardianPhone?: string | null;
  category: string;
  source: string;
  destination: string;
  validity: string;
  applyDate?: string | null;
  issueDate?: string | null;
  expiryDate?: string | null;
  status: string;
  applicationStatus?: string | null;
  paymentStatus?: string | null;
  amount?: number;
  routeCode?: string | null;
  routeName?: string | null;
  busNumber?: string | null;
  qrGuardHash?: string | null;
  cardPassword?: string | null;
  qrDataUrl?: string | null;
  verifyUrl?: string | null;
  qrBaseConfigured?: boolean;
  dateOfBirth?: string | null;
  dobMasked?: boolean;
  institutionName?: string | null;
}

export function formatPassDateTime(value?: string | null): string {
  if (!value) return 'Pending Issuance';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return 'Pending Issuance';
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

export default function FeaturedPassCard({
  pass,
  titleLabel = 'DIGITAL TRANSIT PASS CARD',
  onPayClick,
  isVerificationView = false,
}: {
  pass: FeaturedPassData;
  titleLabel?: string;
  onPayClick?: () => void;
  isVerificationView?: boolean;
}) {
  const displayCode = pass.passCode || pass.applicationCode || 'TNDP-PENDING';
  const isRejected = pass.status === 'Rejected' || pass.applicationStatus === 'Rejected';
  const isPending = pass.status === 'Pending' || pass.applicationStatus === 'Pending';
  const isSuspendedOrCancelled =
    pass.status === 'Cancelled' || pass.status === 'Revoked' || pass.status === 'Suspended';
  const isApprovedPass =
    !isPending && !isRejected && !isSuspendedOrCancelled && Boolean(pass.passCode);
  const hasPassCode = Boolean(pass.passCode);
  const hasIssuedQr = isApprovedPass && Boolean(pass.qrDataUrl);
  const displayAmount =
    typeof pass.amount === 'number' && pass.amount > 0
      ? pass.amount
      : getFixedPassPrice(pass.validity);
  const [photoSrc, setPhotoSrc] = useState<string>(resolveApiUrl(pass.photoUrl || ''));
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setPhotoSrc(resolveApiUrl(pass.photoUrl || ''));
  }, [pass.photoUrl, pass.passCode]);

  const handlePhotoError = () => {
    const code = pass.passCode || pass.applicationCode;
    if (code && !photoSrc.includes('/api/passes/photo-proxy/')) {
      setPhotoSrc(resolveApiUrl(`/api/passes/photo-proxy/${encodeURIComponent(code)}`));
    } else {
      setPhotoSrc('');
    }
  };

  const handleDownloadQrPng = () => {
    if (!pass.qrDataUrl || !pass.passCode) return;
    const link = document.createElement('a');
    link.href = pass.qrDataUrl;
    link.download = `${pass.passCode}-QR.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleDownloadPdf = async () => {
    if (!pass.passCode) return;
    setDownloading(true);
    try {
      await downloadDigitalPassPdf({
        passCode: pass.passCode,
        passengerName: pass.passengerName,
        phone: pass.phone,
        photoUrl: pass.photoUrl,
        guardianName: pass.guardianName,
        guardianPhone: pass.guardianPhone,
        category: pass.category,
        source: pass.source,
        destination: pass.destination,
        validity: pass.validity,
        applyDate: pass.applyDate,
        issueDate: pass.issueDate || pass.applyDate || new Date().toISOString(),
        expiryDate: pass.expiryDate || new Date().toISOString(),
        status: pass.status,
        qrGuardHash: pass.qrGuardHash,
        cardPassword: pass.cardPassword,
        routeCode: pass.routeCode,
        routeName: pass.routeName,
        busNumber: pass.busNumber,
        qrDataUrl: pass.qrDataUrl,
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-sm">
      {/* Top Civic Navy Header */}
      <div className="bg-[#0B1F3A] text-white px-6 py-4 border-b-2 border-[#0891B2] flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-semibold tracking-wider text-cyan-300 uppercase">
            {titleLabel}
          </div>
          <div className="text-lg sm:text-xl font-bold font-mono tracking-wide mt-0.5 flex flex-wrap items-center gap-2">
            <span>{displayCode}</span>
            {pass.routeCode && (
              <span className="text-xs font-mono text-slate-300 font-normal">
                · {pass.routeCode}
              </span>
            )}
          </div>
        </div>
        <StatusIndicator status={pass.status} />
      </div>

      {/* Main Card Grid */}
      <div className="p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Photo & Identity */}
        <div className="lg:col-span-3 flex sm:flex-row lg:flex-col items-start gap-4">
          <div className="w-28 h-32 rounded-lg border border-slate-300 bg-slate-100 overflow-hidden shrink-0 flex items-center justify-center">
            {photoSrc ? (
              <img
                src={photoSrc}
                alt={pass.passengerName}
                onError={handlePhotoError}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <UserCheck className="w-10 h-10 text-slate-400" />
            )}
          </div>
          <div className="min-w-0">
            <div className="text-xs text-slate-500">Passenger Name</div>
            <div className="text-base font-bold text-[#0B1F3A] break-words">
              {pass.passengerName}
            </div>
            <div className="mt-2 text-xs text-slate-500">Phone Number</div>
            <div className="text-sm font-mono font-semibold text-slate-800 tabular-nums inline-flex items-center gap-1.5 mt-0.5">
              <Phone className="w-3.5 h-3.5 text-[#0891B2]" />
              <span>{pass.phone}</span>
            </div>
            <div className="mt-2 text-xs text-slate-600">
              {pass.category} · {pass.validity} Pass
            </div>
            <div className="mt-1 inline-flex items-center gap-1.5 text-xs text-slate-600">
              <span>Pass Fee:</span>
              <span className="font-mono font-bold text-[#0B1F3A] tabular-nums">
                ₹{displayAmount}
              </span>
            </div>
            {pass.dateOfBirth && (
              <div className="mt-2 text-xs text-slate-500">
                DOB:{' '}
                <span className="font-mono font-semibold text-slate-800">
                  {pass.dateOfBirth}
                </span>
                {pass.dobMasked && (
                  <span className="ml-1 text-[10px] text-slate-400">(Masked)</span>
                )}
              </div>
            )}
            {pass.institutionName && (
              <div className="mt-1.5 text-xs text-slate-600 break-words">
                Institution: <span className="font-semibold text-slate-800">{pass.institutionName}</span>
              </div>
            )}
          </div>
        </div>

        {/* Route, Timestamps, Guardian, QR Guard */}
        <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
          <div className="sm:col-span-2 p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Selected Bus Route
                </div>
                <div className="text-sm font-bold text-[#0B1F3A] mt-0.5">
                  {pass.routeCode
                    ? `${pass.routeCode}${pass.routeName ? ` — ${pass.routeName}` : ''}`
                    : pass.routeName || 'TN BUS SEVAI Route'}
                </div>
              </div>
              {pass.busNumber && (
                <div className="text-left sm:text-right">
                  <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                    Bus Number(s)
                  </div>
                  <div className="text-sm font-mono font-bold text-[#1D4ED8] mt-0.5">
                    {pass.busNumber}
                  </div>
                </div>
              )}
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200/80">
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  From / Boarding Point
                </div>
                <div className="text-sm font-bold text-[#0B1F3A] mt-0.5">
                  {pass.source?.trim() || 'Not Specified (All Route Stops)'}
                </div>
              </div>
              <div>
                <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  To Location
                </div>
                <div className="text-sm font-bold text-[#0B1F3A] mt-0.5">
                  {pass.destination?.trim() || 'Not Specified (All Route Stops)'}
                </div>
              </div>
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Valid From (Issued)</div>
            <div className="font-mono text-xs font-semibold text-slate-900 mt-0.5 tabular-nums">
              {formatPassDateTime(pass.issueDate || pass.applyDate)}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-500">Expiry Date &amp; Time</div>
            <div className="font-mono text-xs font-semibold text-slate-900 mt-0.5 tabular-nums">
              {formatPassDateTime(pass.expiryDate)}
            </div>
          </div>

          {pass.applyDate && pass.issueDate && pass.applyDate !== pass.issueDate && (
            <div className="sm:col-span-2">
              <div className="text-xs text-slate-500">Application Date &amp; Time</div>
              <div className="font-mono text-xs font-semibold text-slate-700 mt-0.5 tabular-nums">
                {formatPassDateTime(pass.applyDate)}
              </div>
            </div>
          )}

          <div className="sm:col-span-2">
            <div className="text-xs text-slate-500">Guardian / Emergency Guard Contact</div>
            <div className="text-xs font-semibold text-slate-800 mt-0.5">
              {pass.guardianName || pass.guardianPhone ? (
                <span>
                  {pass.guardianName || 'Guardian'}
                  {pass.guardianPhone && (
                    <span className="font-mono text-slate-600 ml-2">· {pass.guardianPhone}</span>
                  )}
                </span>
              ) : (
                <span className="text-slate-500 font-normal">Self-certified commuter</span>
              )}
            </div>
          </div>

          {/* QR Guard Security Strip */}
          <div
            className={`sm:col-span-2 grid grid-cols-1 ${
              isVerificationView ? '' : 'sm:grid-cols-2'
            } gap-3 pt-2 border-t border-slate-200`}
          >
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 uppercase">
                <ShieldCheck className="w-3.5 h-3.5 text-[#0891B2]" />
                <span>QR Guard Hash</span>
              </div>
              <div className="font-mono text-xs font-bold text-[#0B1F3A] mt-1 break-all tabular-nums">
                {pass.qrGuardHash || 'Generated upon approval'}
              </div>
            </div>

            {!isVerificationView && (
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-600 uppercase">
                  <KeyRound className="w-3.5 h-3.5 text-[#1D4ED8]" />
                  <span>Card Password (Conductor Scan)</span>
                </div>
                <div className="font-mono text-sm font-bold text-[#1D4ED8] mt-1 tracking-wider tabular-nums">
                  {isApprovedPass && pass.cardPassword ? pass.cardPassword : 'Pending Approval'}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* QR Code Box */}
        <div className="lg:col-span-3 flex flex-col items-center justify-center bg-slate-50 border border-slate-200 rounded-xl p-4">
          {hasIssuedQr ? (
            <>
              <div className="p-2 bg-white border border-slate-200 rounded-lg">
                <img
                  src={pass.qrDataUrl!}
                  alt={`QR Code for ${displayCode}`}
                  className="w-32 h-32"
                />
              </div>
              <div className="text-[11px] font-medium text-slate-600 mt-2 text-center">
                Scan with Google Lens, Camera, or Conductor Portal
              </div>
              {pass.qrBaseConfigured === false && (
                <div className="text-[10px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-2 py-1 mt-2 text-center leading-snug">
                  Preview QR active for testing. Production passes use PUBLIC_APP_URL once deployed.
                </div>
              )}
              {onPayClick && pass.paymentStatus !== 'Paid' && !isRejected && (
                <button
                  type="button"
                  onClick={onPayClick}
                  className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Pay ₹{displayAmount} Now</span>
                </button>
              )}
            </>
          ) : (
            <div className="py-6 flex flex-col items-center text-center">
              <QrCode className="w-16 h-16 text-slate-300" />
              <div className="text-xs font-medium text-slate-600 mt-2">
                {isRejected
                  ? 'Application rejected — no QR pass issued'
                  : isPending
                    ? pass.paymentStatus && pass.paymentStatus !== 'Paid'
                      ? 'Pending payment & approval — QR code will be generated once approved'
                      : 'Pending approval — QR code will be generated once approved'
                    : isSuspendedOrCancelled
                      ? `Pass ${pass.status.toLowerCase()} — QR pass disabled`
                      : hasPassCode
                        ? 'Public TN BUS SEVAI website URL (PUBLIC_APP_URL) is not configured yet. QR generation paused.'
                        : 'Pending approval — QR code will generate upon approval'}
              </div>
              {onPayClick && pass.paymentStatus !== 'Paid' && !isRejected && (
                <button
                  type="button"
                  onClick={onPayClick}
                  className="mt-3 inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                >
                  <CreditCard className="w-3.5 h-3.5" />
                  <span>Pay ₹{displayAmount} Now</span>
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Footer Actions */}
      {isApprovedPass && hasPassCode && (
        <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
          {!isVerificationView ? (
            <a
              href={pass.verifyUrl || `/verify/${encodeURIComponent(pass.passCode!)}`}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => {
                if (isNativePlatform() && pass.verifyUrl) {
                  e.preventDefault();
                  void openExternalUrlInAppBrowser(pass.verifyUrl);
                }
              }}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#1D4ED8] hover:underline"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open Conductor QR Verification View</span>
            </a>
          ) : (
            <span
              className={`inline-flex items-center gap-1.5 text-xs font-semibold ${
                pass.status === 'Active' ? 'text-emerald-700' : 'text-slate-600'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Official TN BUS SEVAI Registry Record</span>
            </span>
          )}

          <div className="flex flex-wrap items-center gap-2">
            {hasIssuedQr && (
              <button
                type="button"
                onClick={handleDownloadQrPng}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-100 rounded-lg"
              >
                <QrCode className="w-3.5 h-3.5 text-[#0891B2]" />
                <span>Download QR Code</span>
              </button>
            )}
            {isApprovedPass && (
              <button
                type="button"
                disabled={downloading}
                onClick={handleDownloadPdf}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-slate-800 rounded-lg disabled:opacity-60"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{downloading ? 'Preparing PDF...' : 'Download PDF Pass Card'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
