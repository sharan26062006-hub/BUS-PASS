import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { EmptyState, SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';

export default function AdminPaymentsPage() {
  const { showToast } = useToast();
  const [payments, setPayments] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const loadPayments = async () => {
    try {
      const res = await api.get('/admin/payments');
      setPayments(res.data.payments || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPayments();
  }, []);

  const markRefund = async (id: number) => {
    try {
      await api.patch(`/admin/payments/${id}/refund`);
      showToast('Refund Processed', 'Payment record marked as Refunded.', 'success');
      loadPayments();
    } catch (err: any) {
      showToast('Error', err?.response?.data?.error || 'Could not process refund.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Payments & Transactions</h1>
        <p className="text-sm text-slate-600 mt-1">
          Audit Razorpay test-mode orders, verified payment signatures, and process refunds.
        </p>
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : payments.length === 0 ? (
        <EmptyState
          title="No Payment Records"
          description="Razorpay payment orders initiated by commuters will appear here."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="px-4 py-3 font-semibold">Order ID</th>
                  <th className="px-4 py-3 font-semibold">Passenger</th>
                  <th className="px-4 py-3 font-semibold">App ID</th>
                  <th className="px-4 py-3 font-semibold">Gateway Mode</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payments.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs">{p.orderId}</td>
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{p.userName}</div>
                      <div className="text-xs text-slate-500">{p.userEmail}</div>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs">{p.applicationCode}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{p.gatewayMode}</td>
                    <td className="px-4 py-3 text-right font-mono font-semibold tabular-nums">
                      ₹{p.amount}
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={p.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {p.status === 'Success' ? (
                        <button
                          type="button"
                          onClick={() => markRefund(p.id)}
                          className="px-3 py-1 text-xs font-semibold text-red-700 border border-red-200 rounded hover:bg-red-50"
                        >
                          Issue Refund
                        </button>
                      ) : (
                        <span className="text-xs text-slate-400">{p.refundStatus}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
