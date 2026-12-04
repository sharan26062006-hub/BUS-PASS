import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, QrCode, Search, X } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { EmptyState, SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';
import FeaturedPassCard from '../../components/passes/FeaturedPassCard.tsx';
import { syncPublicPassToFirestore } from '../../lib/firestorePasses.ts';

export default function AdminPassesPage() {
  const { showToast } = useToast();
  const [passes, setPasses] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [inspectPass, setInspectPass] = useState<any | null>(null);

  const loadPasses = async () => {
    try {
      const res = await api.get('/admin/passes');
      const loaded = res.data.passes || [];
      setPasses(loaded);
      // Background sync of passes to Firestore registry (non-blocking)
      loaded.forEach((p: any) => {
        if (p?.passCode && p?.qrGuardHash) {
          void syncPublicPassToFirestore(p).catch(() => undefined);
        }
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPasses();
  }, []);

  const filteredPasses = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return passes;
    return passes.filter((p) => {
      return (
        String(p.passCode || '').toLowerCase().includes(q) ||
        String(p.passengerName || '').toLowerCase().includes(q) ||
        String(p.busNumber || '').toLowerCase().includes(q) ||
        String(p.phone || '').toLowerCase().includes(q)
      );
    });
  }, [passes, searchQuery]);

  const changeStatus = async (
    id: number,
    status: 'Active' | 'Cancelled' | 'Revoked' | 'Suspended' | 'Expired'
  ) => {
    try {
      const res = await api.patch(`/admin/passes/${id}/status`, { status });
      const target = passes.find((item) => item.id === id);
      if (target) {
        void syncPublicPassToFirestore({ ...target, ...(res.data?.pass || {}), status }).catch(
          () => undefined
        );
      }
      showToast('Pass Updated', `Digital pass marked as ${status}.`, 'success');
      loadPasses();
    } catch (err: any) {
      showToast('Failed', err?.response?.data?.error || 'Could not update pass.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Digital Passes</h1>
          <p className="text-sm text-slate-600 mt-1">
            Monitor issued QR bus passes, inspect individual QR pass cards, search passengers, or update pass status.
          </p>
        </div>

        <div className="relative w-full sm:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by Pass ID, name, or bus..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          />
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : filteredPasses.length === 0 ? (
        <EmptyState
          title={passes.length === 0 ? 'No Issued Digital Passes' : 'No Matching Passes'}
          description={
            passes.length === 0
              ? 'Approved and paid applications generate digital QR passes listed here.'
              : 'Try a different Pass ID, passenger name, or bus number.'
          }
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="px-4 py-3 font-semibold">Pass ID</th>
                  <th className="px-4 py-3 font-semibold">Passenger</th>
                  <th className="px-4 py-3 font-semibold">Category · Plan</th>
                  <th className="px-4 py-3 font-semibold">Route &amp; Stops</th>
                  <th className="px-4 py-3 font-semibold">Expiry Date</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredPasses.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-semibold">
                      <a
                        href={`/verify/${encodeURIComponent(p.passCode)}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[#1D4ED8] hover:underline"
                      >
                        <span>{p.passCode}</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                      {p.cardPassword && (
                        <div className="text-[11px] font-mono text-slate-500 mt-0.5">
                          PW: {p.cardPassword}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{p.passengerName}</div>
                      <div className="text-[11px] font-mono text-slate-500">{p.phone}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {p.category} · {p.validity}
                    </td>
                    <td className="px-4 py-3 text-xs space-y-0.5">
                      {p.busNumber ? (
                        <div className="font-mono font-bold text-[#1D4ED8]">
                          Bus No: {p.busNumber}
                        </div>
                      ) : (
                        p.routeCode && (
                          <div className="font-semibold text-[#0B1F3A]">{p.routeCode}</div>
                        )
                      )}
                      <div>From: {p.source?.trim() || 'All Route Stops'}</div>
                      <div>To: {p.destination?.trim() || 'All Route Stops'}</div>
                      {p.qrGuardHash && (
                        <div className="text-[11px] font-mono text-[#0891B2] mt-0.5">
                          Guard: {p.qrGuardHash.slice(0, 12)}…
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {new Date(p.expiryDate).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setInspectPass(p)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-[#0B1F3A] border border-slate-300 rounded hover:bg-slate-100"
                      >
                        <QrCode className="w-3.5 h-3.5 text-[#0891B2]" />
                        <span>View QR</span>
                      </button>
                      {p.status === 'Active' ? (
                        <>
                          <button
                            type="button"
                            onClick={() => changeStatus(p.id, 'Cancelled')}
                            className="px-2.5 py-1 text-xs font-semibold text-orange-800 border border-orange-300 rounded hover:bg-orange-50"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => changeStatus(p.id, 'Revoked')}
                            className="px-2.5 py-1 text-xs font-semibold text-amber-800 border border-amber-300 rounded hover:bg-amber-50"
                          >
                            Revoke
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => changeStatus(p.id, 'Active')}
                          className="px-2.5 py-1 text-xs font-semibold text-emerald-700 border border-emerald-300 rounded hover:bg-emerald-50"
                        >
                          Activate
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => changeStatus(p.id, 'Expired')}
                        className="px-2.5 py-1 text-xs font-semibold text-red-700 border border-red-200 rounded hover:bg-red-50"
                      >
                        Expire
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Individual Pass & QR Inspection Modal */}
      {inspectPass && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-slate-50 border border-slate-200 rounded-xl shadow-xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#0B1F3A]">
                  Individual Pass &amp; QR Verification Card — {inspectPass.passCode}
                </h3>
                <p className="text-xs text-slate-500">
                  {inspectPass.verifyUrl
                    ? `Verification URL: ${inspectPass.verifyUrl}`
                    : 'Verification URL pending PUBLIC_APP_URL configuration'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectPass(null)}
                aria-label="Close pass modal"
                className="p-1.5 text-slate-500 hover:text-slate-900 bg-white border border-slate-200 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <FeaturedPassCard
              pass={{
                ...inspectPass,
                dobMasked: false,
              }}
              titleLabel="TAMIL NADU DIGITAL BUS PASS"
            />
          </div>
        </div>
      )}
    </div>
  );
}
