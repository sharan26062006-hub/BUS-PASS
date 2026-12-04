import React, { useEffect, useMemo, useState } from 'react';
import { CreditCard, Download, Search } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { downloadPassHistoryPdf } from '../../utils/pdfGenerator.ts';
import { EmptyState, SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';
import PaymentCheckoutModal from '../../components/payments/PaymentCheckoutModal.tsx';
import FeaturedPassCard, { FeaturedPassData } from '../../components/passes/FeaturedPassCard.tsx';
import { syncPublicPassToFirestore } from '../../lib/firestorePasses.ts';

export default function PassHistoryPage() {
  const { user } = useAuth();
  const [applications, setApplications] = useState<any[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest' | 'amount'>('newest');
  const [payApp, setPayApp] = useState<any | null>(null);

  const loadHistory = async () => {
    setLoading(true);
    try {
      const res = await api.get('/applications/my');
      const list = res.data.applications || [];
      setApplications(list);
      list.forEach((a: any) => {
        if (a?.passCode && a?.qrGuardHash) {
          void syncPublicPassToFirestore({
            ...a,
            passengerName: a.fullName,
            status: a.passStatus || a.applicationStatus,
          }).catch(() => undefined);
        }
      });
      if (list.length > 0) {
        const firstWithPass = list.find((a: any) => a.passCode);
        setSelectedId((prev) => {
          if (prev && list.some((a: any) => a.id === prev)) return prev;
          return firstWithPass ? firstWithPass.id : list[0].id;
        });
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistory();
  }, [user?.id]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return applications
      .filter((a) => {
        if (statusFilter !== 'All' && a.applicationStatus !== statusFilter && a.passStatus !== statusFilter) {
          return false;
        }
        if (!q) return true;
        return (
          a.applicationCode.toLowerCase().includes(q) ||
          (a.passCode && a.passCode.toLowerCase().includes(q)) ||
          (a.busNumber && a.busNumber.toLowerCase().includes(q)) ||
          (a.routeCode && a.routeCode.toLowerCase().includes(q)) ||
          (a.source && a.source.toLowerCase().includes(q)) ||
          (a.destination && a.destination.toLowerCase().includes(q))
        );
      })
      .sort((a, b) => {
        if (sortOrder === 'amount') return b.amount - a.amount;
        const tA = new Date(a.createdAt).getTime();
        const tB = new Date(b.createdAt).getTime();
        return sortOrder === 'newest' ? tB - tA : tA - tB;
      });
  }, [applications, search, statusFilter, sortOrder]);

  const activeItem =
    applications.find((a) => a.id === selectedId) || filtered[0] || applications[0] || null;

  const featuredPass: FeaturedPassData | null = activeItem
    ? {
        id: activeItem.id,
        passCode: activeItem.passCode,
        applicationCode: activeItem.applicationCode,
        passengerName: activeItem.fullName,
        phone: activeItem.phone,
        photoUrl: activeItem.photoUrl,
        guardianName: activeItem.guardianName,
        guardianPhone: activeItem.guardianPhone,
        category: activeItem.category,
        source: activeItem.source,
        destination: activeItem.destination,
        validity: activeItem.validity,
        applyDate: activeItem.applyDate || activeItem.createdAt,
        issueDate: activeItem.issueDate,
        expiryDate: activeItem.expiryDate,
        status: activeItem.passStatus || activeItem.applicationStatus,
        applicationStatus: activeItem.applicationStatus,
        paymentStatus: activeItem.paymentStatus,
        amount: activeItem.amount,
        routeCode: activeItem.routeCode,
        routeName: activeItem.routeName,
        busNumber: activeItem.busNumber,
        qrGuardHash: activeItem.qrGuardHash,
        cardPassword: activeItem.cardPassword,
        qrDataUrl: activeItem.qrDataUrl,
        verifyUrl: activeItem.verifyUrl,
        qrBaseConfigured: activeItem.qrBaseConfigured,
        dateOfBirth: activeItem.dateOfBirth || null,
        dobMasked: false,
        institutionName: activeItem.institutionName || null,
      }
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Pass History & Digital Card</h1>
          <p className="text-sm text-slate-600 mt-1">
            Inspect your digital pass card with QR Guard, review apply & expiry timestamps, and download PDF statements.
          </p>
        </div>
        <button
          type="button"
          disabled={filtered.length === 0}
          onClick={() => downloadPassHistoryPdf(user?.fullName || 'Commuter', filtered)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-slate-800 rounded-lg disabled:opacity-50"
        >
          <Download className="w-4 h-4" />
          <span>Download PDF Statement</span>
        </button>
      </div>

      {/* Top Card-Type Showcase */}
      {!loading && featuredPass && (
        <div className="space-y-3">
          {applications.length > 1 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Select Pass Card:</span>
              {applications.slice(0, 6).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSelectedId(item.id)}
                  className={`px-3 py-1.5 text-xs font-mono rounded-lg border transition-colors ${
                    activeItem?.id === item.id
                      ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {item.passCode || item.applicationCode} · {item.routeCode || item.validity}
                </button>
              ))}
            </div>
          )}
          <FeaturedPassCard
            pass={featuredPass}
            titleLabel="PASS HISTORY — DIGITAL TRANSIT CARD"
            onPayClick={activeItem ? () => setPayApp(activeItem) : undefined}
          />
        </div>
      )}

      {/* Filters Toolbar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Application ID, Pass ID, or stop..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="All">All Statuses</option>
          <option value="Pending">Pending</option>
          <option value="Approved">Approved</option>
          <option value="Rejected">Rejected</option>
          <option value="Active">Active Pass</option>
        </select>
        <select
          value={sortOrder}
          onChange={(e) => setSortOrder(e.target.value as any)}
          className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
        >
          <option value="newest">Newest First</option>
          <option value="oldest">Oldest First</option>
          <option value="amount">Highest Fee</option>
        </select>
      </div>

      {loading ? (
        <SkeletonRows rows={5} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No Matching Pass Records"
          description="No bus pass applications match your current search or filter criteria."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="px-4 py-3 font-semibold">Application / Pass ID</th>
                  <th className="px-4 py-3 font-semibold">Route &amp; Stops</th>
                  <th className="px-4 py-3 font-semibold">Validity</th>
                  <th className="px-4 py-3 font-semibold">Apply Date & Time</th>
                  <th className="px-4 py-3 font-semibold">Expiry Date & Time</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((item) => (
                  <tr
                    key={item.id}
                    onClick={() => setSelectedId(item.id)}
                    className={`cursor-pointer transition-colors ${
                      activeItem?.id === item.id ? 'bg-blue-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="px-4 py-3">
                      <div className="font-mono text-xs font-semibold text-slate-900">
                        {item.passCode || item.applicationCode}
                      </div>
                      {item.passCode && (
                        <div className="font-mono text-[11px] text-slate-500">
                          {item.applicationCode}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700 space-y-0.5">
                      {item.busNumber ? (
                        <div className="font-mono font-bold text-[#1D4ED8]">
                          Bus No: {item.busNumber}
                        </div>
                      ) : (
                        item.routeCode && (
                          <div className="font-semibold text-[#0B1F3A]">{item.routeCode}</div>
                        )
                      )}
                      <div>From: {item.source?.trim() || 'All Route Stops'}</div>
                      <div>To: {item.destination?.trim() || 'All Route Stops'}</div>
                      {item.qrGuardHash && (
                        <div className="font-mono text-[11px] text-[#0891B2] mt-0.5">
                          QR Guard: {item.qrGuardHash.slice(0, 12)}…
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {item.category} · {item.validity}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 font-mono tabular-nums">
                      {new Date(item.applyDate || item.createdAt).toLocaleString('en-IN', {
                        day: '2-digit',
                        month: 'short',
                        year: 'numeric',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600 font-mono tabular-nums">
                      {item.expiryDate
                        ? new Date(item.expiryDate).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : '—'}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      ₹{item.amount}
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={item.passStatus || item.applicationStatus} />
                    </td>
                    <td className="px-4 py-3 text-right" onClick={(e) => e.stopPropagation()}>
                      {item.paymentStatus !== 'Paid' && item.applicationStatus !== 'Rejected' ? (
                        <button
                          type="button"
                          onClick={() => setPayApp(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded"
                        >
                          <CreditCard className="w-3 h-3" />
                          <span>Pay</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setSelectedId(item.id)}
                          className="text-xs font-semibold text-[#1D4ED8] hover:underline"
                        >
                          View Card
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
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
            loadHistory();
          }}
        />
      )}
    </div>
  );
}
