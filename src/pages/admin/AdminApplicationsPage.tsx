import React, { useEffect, useState } from 'react';
import { Check, Eye, X } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { EmptyState, SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';
import { syncPublicPassToFirestore } from '../../lib/firestorePasses.ts';

export default function AdminApplicationsPage() {
  const { showToast } = useToast();
  const [applications, setApplications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('All');
  const [selected, setSelected] = useState<any | null>(null);
  const [remarks, setRemarks] = useState('');
  const [processing, setProcessing] = useState(false);

  const loadApps = async () => {
    try {
      const res = await api.get('/admin/applications');
      setApplications(res.data.applications || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadApps();
  }, []);

  const handleDecision = async (id: number, decision: 'Approved' | 'Rejected') => {
    setProcessing(true);
    try {
      const res = await api.patch(`/admin/applications/${id}/review`, {
        decision,
        adminRemarks: remarks.trim() || undefined,
      });
      const passToSync = res.data?.issuedPass || res.data?.syncPass;
      if (passToSync?.passCode) {
        void syncPublicPassToFirestore(passToSync).catch(() => undefined);
      }
      showToast('Review Saved', res.data.message, 'success');
      setSelected(null);
      setRemarks('');
      loadApps();
    } catch (err: any) {
      showToast('Error', err?.response?.data?.error || 'Could not save review.', 'error');
    } finally {
      setProcessing(false);
    }
  };

  const visible =
    filter === 'All'
      ? applications
      : applications.filter((a) => a.applicationStatus === filter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Pass Applications</h1>
          <p className="text-sm text-slate-600 mt-1">
            Review passenger photographs, student documents, and approve or reject applications.
          </p>
        </div>

        <div className="flex gap-1 p-1 bg-slate-200/70 rounded-lg">
          {['All', 'Pending', 'Approved', 'Rejected'].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setFilter(s)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                filter === s ? 'bg-white text-[#0B1F3A] shadow-sm' : 'text-slate-600'
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={5} />
      ) : visible.length === 0 ? (
        <EmptyState
          title="No Applications in Queue"
          description="No bus pass applications match the selected filter."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="px-4 py-3 font-semibold">App ID</th>
                  <th className="px-4 py-3 font-semibold">Passenger</th>
                  <th className="px-4 py-3 font-semibold">Category · Plan</th>
                  <th className="px-4 py-3 font-semibold">Route &amp; Stops</th>
                  <th className="px-4 py-3 font-semibold text-right">Fee</th>
                  <th className="px-4 py-3 font-semibold">Payment</th>
                  <th className="px-4 py-3 font-semibold">Approval</th>
                  <th className="px-4 py-3 font-semibold text-right">Review</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visible.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs">{a.applicationCode}</td>
                    <td className="px-4 py-3">
                      <div className="font-semibold text-slate-900">{a.fullName}</div>
                      <div className="text-xs text-slate-500 font-mono">{a.phone}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {a.category} · {a.validity}
                    </td>
                    <td className="px-4 py-3 text-xs space-y-0.5">
                      {a.busNumber ? (
                        <div className="font-mono font-bold text-[#1D4ED8]">
                          Bus No: {a.busNumber}
                        </div>
                      ) : (
                        a.routeCode && (
                          <div className="font-semibold text-[#0B1F3A]">{a.routeCode}</div>
                        )
                      )}
                      <div>From: {a.source?.trim() || 'All Route Stops'}</div>
                      <div>To: {a.destination?.trim() || 'All Route Stops'}</div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      ₹{a.amount}
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={a.paymentStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={a.applicationStatus} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setSelected(a);
                          setRemarks(a.adminRemarks || '');
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-[#1D4ED8] border border-blue-200 rounded-lg hover:bg-blue-50"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Inspect</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Inspection Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white border border-slate-200 rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-start justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#0B1F3A]">
                  Application {selected.applicationCode}
                </h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  Submitted {new Date(selected.createdAt).toLocaleString('en-IN')}
                </p>
              </div>
              <button
                onClick={() => setSelected(null)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
              <div>
                <div className="text-xs text-slate-500 mb-1">Passenger Photograph</div>
                <img
                  src={selected.photoUrl}
                  alt={selected.fullName}
                  className="w-32 h-36 object-cover rounded-lg border border-slate-200"
                />
              </div>
              {selected.category === 'Student' && selected.studentDocUrl && (
                <div>
                  <div className="text-xs text-slate-500 mb-1">Student ID Document</div>
                  <img
                    src={selected.studentDocUrl}
                    alt="Student ID"
                    className="w-full max-h-36 object-contain rounded-lg border border-slate-200 bg-slate-50"
                  />
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm bg-slate-50 p-4 rounded-lg border border-slate-200">
              <div>
                <span className="text-xs text-slate-500 block">Name</span>
                <span className="font-semibold">{selected.fullName}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Category & Validity</span>
                <span className="font-semibold">
                  {selected.category} · {selected.validity} (₹{selected.amount})
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Selected Route</span>
                <span className="font-semibold">
                  {selected.routeCode
                    ? `${selected.routeCode}${selected.routeName ? ` — ${selected.routeName}` : ''}`
                    : selected.routeName || 'Assigned Route'}
                </span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">Payment Status</span>
                <StatusIndicator status={selected.paymentStatus} />
              </div>
              <div>
                <span className="text-xs text-slate-500 block">From Location</span>
                <span>{selected.source?.trim() || 'Not Selected (All Route Stops)'}</span>
              </div>
              <div>
                <span className="text-xs text-slate-500 block">To Location</span>
                <span>{selected.destination?.trim() || 'Not Selected (All Route Stops)'}</span>
              </div>
              {selected.busNumber && (
                <div className="col-span-2">
                  <span className="text-xs text-slate-500 block">Detected Bus Number(s)</span>
                  <span className="font-mono font-bold text-[#1D4ED8]">
                    {selected.busNumber}
                  </span>
                </div>
              )}
              {selected.category === 'Student' && (
                <div className="col-span-2">
                  <span className="text-xs text-slate-500 block">Institution & Student ID</span>
                  <span className="font-medium">
                    {selected.institutionName} · {selected.studentIdNumber}
                  </span>
                </div>
              )}
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1.5">
                Administrator Remarks
              </label>
              <input
                type="text"
                value={remarks}
                onChange={(e) => setRemarks(e.target.value)}
                placeholder="Optional approval note or rejection reason..."
                className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>

            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                disabled={processing}
                onClick={() => handleDecision(selected.id, 'Rejected')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-red-700 border border-red-300 hover:bg-red-50 rounded-lg"
              >
                <X className="w-4 h-4" />
                <span>Reject</span>
              </button>
              <button
                type="button"
                disabled={processing}
                onClick={() => handleDecision(selected.id, 'Approved')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
              >
                <Check className="w-4 h-4" />
                <span>Approve Application</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
