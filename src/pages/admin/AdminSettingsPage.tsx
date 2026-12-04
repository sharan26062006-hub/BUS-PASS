import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api.ts';
import { SkeletonRows } from '../../components/ui/CommonUI.tsx';

export default function AdminSettingsPage() {
  const [settings, setSettings] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/admin/settings')
      .then((res) => setSettings(res.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Admin Settings</h1>
        <SkeletonRows rows={3} />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Admin Settings</h1>
        <p className="text-sm text-slate-600 mt-1">
          Environment integration status for Razorpay, Email OTP delivery, and PostgreSQL persistence.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold text-[#0B1F3A]">Payment Gateway</div>
            <div className="text-xs text-slate-500 mt-0.5">
              Configured via RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in server environment
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-800">{settings?.paymentGatewayMode}</span>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold text-[#0B1F3A]">Email OTP Delivery (Nodemailer)</div>
            <div className="text-xs text-slate-500 mt-0.5">
              Configured via SMTP_HOST, SMTP_USER, and SMTP_PASS
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-800">
            {settings?.smtpConfigured ? 'SMTP Active' : 'Preview Fallback (SMTP Unset)'}
          </span>
        </div>

        <div className="p-5 flex items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold text-[#0B1F3A]">Primary Database Engine</div>
            <div className="text-xs text-slate-500 mt-0.5">
              Drizzle ORM relational persistence with pg connection pooling
            </div>
          </div>
          <span className="text-xs font-semibold text-slate-800">{settings?.databaseEngine}</span>
        </div>

        <div className="p-5 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="text-sm font-semibold text-[#0B1F3A]">QR Verification Base URL (PUBLIC_APP_URL)</div>
            <div className="text-xs text-slate-500 mt-0.5">
              {settings?.isPublicDomainConfigured
                ? 'Public HTTPS TN BUS SEVAI domain active for Google Lens & mobile QR scanners'
                : settings?.qrVerificationBaseUrl
                  ? 'Preview HTTPS origin active for development testing — set PUBLIC_APP_URL before Cloud Run deployment'
                  : 'Not configured — set PUBLIC_APP_URL to your independent HTTPS website domain to enable QR generation'}
            </div>
          </div>
          <span className="text-xs font-mono font-semibold text-slate-800">
            {settings?.qrVerificationBaseUrl || 'Not configured'}
          </span>
        </div>
      </div>
    </div>
  );
}
