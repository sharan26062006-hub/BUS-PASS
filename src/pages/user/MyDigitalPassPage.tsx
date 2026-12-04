import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CreditCard } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { EmptyState, SkeletonRows } from '../../components/ui/CommonUI.tsx';
import PaymentCheckoutModal from '../../components/payments/PaymentCheckoutModal.tsx';
import FeaturedPassCard from '../../components/passes/FeaturedPassCard.tsx';
import { syncPublicPassToFirestore } from '../../lib/firestorePasses.ts';

export default function MyDigitalPassPage() {
  const navigate = useNavigate();
  const [passes, setPasses] = useState<any[]>([]);
  const [pendingApps, setPendingApps] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [payApp, setPayApp] = useState<any | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const [passRes, appRes] = await Promise.all([
        api.get('/passes/my'),
        api.get('/applications/my'),
      ]);
      const loadedPasses = passRes.data.passes || [];
      setPasses(loadedPasses);
      const apps = appRes.data.applications || [];
      setPendingApps(
        apps.filter((a: any) => a.paymentStatus !== 'Paid' && a.applicationStatus !== 'Rejected')
      );

      // Background sync of issued passes to Firestore registry (non-blocking)
      loadedPasses.forEach((p: any) => {
        if (p?.passCode && p?.qrGuardHash) {
          void syncPublicPassToFirestore(p).catch(() => undefined);
        }
      });
    } catch {
      // Handled gracefully
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-[#0B1F3A]">My Digital Pass</h1>
        <SkeletonRows rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">My Digital Pass</h1>
          <p className="text-sm text-slate-600 mt-1">
            Official QR transit cards secured with QR Guard hashes and conductor-verifiable card passwords.
          </p>
        </div>
      </div>

      {pendingApps.length > 0 && (
        <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-bold text-[#0B1F3A]">Applications Awaiting Payment</h2>
          <div className="divide-y divide-slate-100">
            {pendingApps.map((app) => (
              <div key={app.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold text-slate-900">
                    <span className="font-mono">{app.applicationCode}</span>
                    {app.routeCode ? ` · ${app.routeCode}` : ''}
                  </div>
                  <div className="text-xs text-slate-600 mt-0.5">
                    From: {app.source?.trim() || 'All Route Stops'} · To:{' '}
                    {app.destination?.trim() || 'All Route Stops'}
                  </div>
                  <div className="text-xs text-slate-500 mt-0.5">
                    {app.category} · {app.validity} · ₹{app.amount} · Approval: {app.applicationStatus} · Payment: {app.paymentStatus}
                  </div>
                </div>
                {app.paymentStatus !== 'Paid' && (
                  <button
                    type="button"
                    onClick={() => setPayApp(app)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                  >
                    <CreditCard className="w-3.5 h-3.5" />
                    <span>Complete Payment (₹{app.amount})</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {passes.length === 0 ? (
        <EmptyState
          title="No Issued Digital Pass Yet"
          description="Submit a bus pass application and complete payment to generate your official QR Digital Pass card."
          actionLabel="Apply for Bus Pass"
          onAction={() => navigate('/dashboard/apply')}
        />
      ) : (
        <div className="space-y-6">
          {passes.map((pass) => (
            <FeaturedPassCard
              key={pass.id}
              pass={pass}
              titleLabel="TAMIL NADU DIGITAL BUS PASS"
            />
          ))}
        </div>
      )}

      {payApp && (
        <PaymentCheckoutModal
          open={true}
          applicationId={payApp.id}
          applicationCode={payApp.applicationCode}
          amount={payApp.amount}
          validity={payApp.validity}
          category={payApp.category}
          onClose={() => setPayApp(null)}
          onSuccess={() => {
            setPayApp(null);
            loadData();
          }}
        />
      )}
    </div>
  );
}
