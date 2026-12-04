import React, { useEffect, useState } from 'react';
import { CreditCard } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { EmptyState, SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';
import FeaturedPassCard, { FeaturedPassData } from '../../components/passes/FeaturedPassCard.tsx';

export default function DigitalWalletPage() {
  const [latestPass, setLatestPass] = useState<FeaturedPassData | null>(null);
  const [summary, setSummary] = useState({
    totalSpent: 0,
    successfulCount: 0,
    pendingCount: 0,
    failedCount: 0,
    refundedCount: 0,
  });
  const [transactions, setTransactions] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get('/payments/wallet')
      .then((res) => {
        setLatestPass(res.data.latestPass || null);
        setSummary(res.data.summary);
        setTransactions(res.data.transactions || []);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Digital Wallet & Transit Card</h1>
        <p className="text-sm text-slate-600 mt-1">
          Your active digital transit pass card, QR Guard credentials, and Razorpay transaction ledger.
        </p>
      </div>

      {/* Top Wallet Pass Card Showcase */}
      {!loading && latestPass && (
        <FeaturedPassCard
          pass={latestPass}
          titleLabel="DIGITAL WALLET — ACTIVE PASS CARD"
        />
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5 col-span-2 lg:col-span-1">
          <div className="text-xs text-slate-500">Total Amount Spent</div>
          <div className="text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums mt-1.5">
            ₹{summary.totalSpent}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Successful</div>
          <div className="text-2xl font-bold text-emerald-700 font-mono tabular-nums mt-1.5">
            {summary.successfulCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Pending</div>
          <div className="text-2xl font-bold text-amber-700 font-mono tabular-nums mt-1.5">
            {summary.pendingCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Failed</div>
          <div className="text-2xl font-bold text-red-700 font-mono tabular-nums mt-1.5">
            {summary.failedCount}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <div className="text-xs text-slate-500">Refunds</div>
          <div className="text-2xl font-bold text-slate-900 font-mono tabular-nums mt-1.5">
            {summary.refundedCount}
          </div>
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : transactions.length === 0 ? (
        <EmptyState
          title="No Payment Transactions Yet"
          description="Your Razorpay pass fee payments and digital pass card will appear here once you complete a pass payment."
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#0891B2]" />
            <h2 className="text-base font-bold text-[#0B1F3A]">Transaction Ledger</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="px-4 py-3 font-semibold">Order ID</th>
                  <th className="px-4 py-3 font-semibold">Payment ID</th>
                  <th className="px-4 py-3 font-semibold">Application / Route</th>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold text-right">Amount</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold">Refund</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {transactions.map((tx) => (
                  <tr key={tx.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs text-slate-800">{tx.orderId}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600">
                      {tx.razorpayPaymentId || '—'}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      <span className="font-mono font-semibold">{tx.applicationCode}</span>
                      {(tx.source?.trim() || tx.destination?.trim()) && (
                        <span>
                          {' '}
                          · From: {tx.source?.trim() || 'All Stops'} · To:{' '}
                          {tx.destination?.trim() || 'All Stops'}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500 tabular-nums">
                      {new Date(tx.createdAt).toLocaleString('en-IN')}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                      ₹{tx.amount}
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={tx.status} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-600">{tx.refundStatus}</td>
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
