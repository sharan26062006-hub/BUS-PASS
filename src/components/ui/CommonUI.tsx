import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ShieldAlert,
  X,
  XCircle,
} from 'lucide-react';

export function StatusIndicator({ status }: { status: string }) {
  const s = status || 'Pending';
  let classes = 'text-slate-700 border-slate-200 bg-slate-50';
  let Icon = Clock;

  if (['Active', 'ACTIVE', 'Approved', 'Success', 'Paid', 'Resolved', 'Claimed', 'VALID'].includes(s)) {
    classes = 'text-emerald-800 border-emerald-200 bg-emerald-50';
    Icon = CheckCircle2;
  } else if (['Cancelled', 'Revoked', 'Suspended', 'CANCELLED'].includes(s)) {
    classes = 'text-orange-800 border-orange-200 bg-orange-50';
    Icon = ShieldAlert;
  } else if (['Pending', 'Acknowledged', 'Initiated', 'PENDING'].includes(s)) {
    classes = 'text-amber-800 border-amber-200 bg-amber-50';
    Icon = Clock;
  } else if (['Expired', 'Rejected', 'REJECTED', 'Failed', 'Invalid', 'Refunded', 'EXPIRED', 'INVALID'].includes(s)) {
    classes = 'text-red-800 border-red-200 bg-red-50';
    Icon = XCircle;
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium rounded border whitespace-nowrap ${classes}`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" />
      <span>{s}</span>
    </span>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  variant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[2px] p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-md w-full p-6">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            {variant === 'danger' && (
              <div className="w-10 h-10 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-5 h-5 text-red-600" />
              </div>
            )}
            <h3 className="text-lg font-semibold text-slate-900">{title}</h3>
          </div>
          <button
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-700 p-1 rounded"
            aria-label="Close dialog"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <p className="text-sm text-slate-600 mt-3 leading-relaxed">{description}</p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={loading}
            className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 transition-colors"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`px-4 py-2 text-sm font-semibold text-white rounded-lg transition-colors disabled:opacity-60 ${
              variant === 'danger'
                ? 'bg-red-600 hover:bg-red-700'
                : 'bg-[#1D4ED8] hover:bg-[#1E40AF]'
            }`}
          >
            {loading ? 'Processing...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="bg-white border border-slate-200 rounded-xl p-10 text-center">
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      <p className="text-sm text-slate-500 mt-1.5 max-w-md mx-auto">{description}</p>
      {actionLabel && onAction && (
        <button
          onClick={onAction}
          className="mt-5 px-4 py-2 text-sm font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors"
        >
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3">
      {Array.from({ length: rows }).map((_, idx) => (
        <div
          key={idx}
          className="h-11 bg-slate-100 rounded-lg animate-pulse border border-slate-200/70"
        />
      ))}
    </div>
  );
}

export function CivicTransitIllustration() {
  return (
    <svg
      viewBox="0 0 640 380"
      className="w-full h-full object-cover rounded-xl"
      role="img"
      aria-label="Tamil Nadu Modern Transit Corridor Illustration"
    >
      <defs>
        <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#0B1F3A" />
          <stop offset="65%" stopColor="#163561" />
          <stop offset="100%" stopColor="#1E4B85" />
        </linearGradient>
        <linearGradient id="busBody" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#E2E8F0" />
        </linearGradient>
      </defs>
      <rect width="640" height="380" fill="url(#skyGrad)" />
      {/* Subtle geometric Tamil Nadu skyline & transit grid */}
      <circle cx="510" cy="84" r="42" fill="#0891B2" fillOpacity="0.22" />
      <circle cx="510" cy="84" r="24" fill="#22D3EE" fillOpacity="0.35" />
      <path d="M0 280 L640 280 L640 380 L0 380 Z" fill="#071529" />
      <line x1="0" y1="280" x2="640" y2="280" stroke="#0891B2" strokeWidth="2" strokeOpacity="0.6" />
      <line x1="30" y1="330" x2="120" y2="330" stroke="#38BDF8" strokeWidth="3" strokeDasharray="18 14" strokeOpacity="0.4" />
      <line x1="160" y1="330" x2="480" y2="330" stroke="#38BDF8" strokeWidth="3" strokeDasharray="18 14" strokeOpacity="0.4" />
      <line x1="510" y1="330" x2="620" y2="330" stroke="#38BDF8" strokeWidth="3" strokeDasharray="18 14" strokeOpacity="0.4" />

      {/* City silhouettes */}
      <rect x="44" y="180" width="54" height="100" rx="3" fill="#112A4B" />
      <rect x="108" y="150" width="64" height="130" rx="3" fill="#153259" />
      <rect x="184" y="196" width="48" height="84" rx="3" fill="#112A4B" />
      <rect x="455" y="168" width="70" height="112" rx="3" fill="#153259" />
      <rect x="536" y="190" width="58" height="90" rx="3" fill="#112A4B" />

      {/* Modern Electric Transit Bus */}
      <g transform="translate(135, 162)">
        <rect x="0" y="14" width="360" height="102" rx="14" fill="url(#busBody)" />
        <rect x="0" y="76" width="360" height="14" fill="#1D4ED8" />
        <rect x="0" y="90" width="360" height="5" fill="#0891B2" />
        {/* Windows */}
        <rect x="18" y="26" width="66" height="40" rx="6" fill="#0B1F3A" />
        <rect x="94" y="26" width="66" height="40" rx="6" fill="#0B1F3A" />
        <rect x="170" y="26" width="66" height="40" rx="6" fill="#0B1F3A" />
        <rect x="246" y="26" width="66" height="40" rx="6" fill="#0B1F3A" />
        <path d="M322 26 L346 26 Q354 26 354 36 L354 66 L322 66 Z" fill="#0B1F3A" />
        {/* Destination LED strip */}
        <rect x="260" y="18" width="84" height="6" rx="2" fill="#22D3EE" />
        {/* Wheels */}
        <circle cx="78" cy="116" r="21" fill="#0F172A" stroke="#94A3B8" strokeWidth="4" />
        <circle cx="78" cy="116" r="8" fill="#CBD5E1" />
        <circle cx="284" cy="116" r="21" fill="#0F172A" stroke="#94A3B8" strokeWidth="4" />
        <circle cx="284" cy="116" r="8" fill="#CBD5E1" />
        {/* Headlight */}
        <rect x="349" y="96" width="11" height="10" rx="3" fill="#FBBF24" />
      </g>

      {/* QR Verification Card Inset */}
      <g transform="translate(46, 56)">
        <rect x="0" y="0" width="168" height="76" rx="10" fill="#0F294D" stroke="#38BDF8" strokeOpacity="0.45" />
        <rect x="14" y="14" width="48" height="48" rx="6" fill="#FFFFFF" />
        <rect x="20" y="20" width="14" height="14" fill="#0B1F3A" />
        <rect x="42" y="20" width="14" height="14" fill="#0B1F3A" />
        <rect x="20" y="42" width="14" height="14" fill="#0B1F3A" />
        <rect x="38" y="38" width="18" height="18" fill="#0891B2" />
        <text x="74" y="32" fill="#FFFFFF" fontSize="11" fontWeight="700">TN-21G PASS</text>
        <text x="74" y="49" fill="#93C5FD" fontSize="9.5">QR Verified Boarding</text>
      </g>
    </svg>
  );
}
