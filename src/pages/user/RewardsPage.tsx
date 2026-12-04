import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Copy } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';

export default function RewardsPage() {
  const { refreshUser } = useAuth();
  const { showToast } = useToast();
  const [points, setPoints] = useState(0);
  const [offers, setOffers] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [claimingId, setClaimingId] = useState<number | null>(null);

  const loadRewards = async () => {
    try {
      const res = await api.get('/community/rewards');
      setPoints(res.data.rewardPoints ?? 0);
      setOffers(res.data.offers || []);
      setHistory(res.data.history || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRewards();
  }, []);

  const handleClaim = async (rewardId: number) => {
    setClaimingId(rewardId);
    try {
      const res = await api.post('/community/rewards/claim', { rewardId });
      showToast('Reward Claimed', `Voucher code: ${res.data.voucherCode}`, 'success');
      await Promise.all([loadRewards(), refreshUser()]);
    } catch (err: any) {
      showToast('Cannot claim', err?.response?.data?.error || 'Claim failed.', 'error');
    } finally {
      setClaimingId(null);
    }
  };

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    showToast('Copied', `${code} copied to clipboard.`, 'info');
  };

  return (
    <div className="space-y-6">
      <div className="bg-[#0B1F3A] text-white rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs text-cyan-300 font-semibold">COMMUTER REWARDS BALANCE</div>
          <div className="text-3xl font-bold font-mono tabular-nums mt-1">{points} Points</div>
          <p className="text-xs text-slate-300 mt-1">
            Earn +20 points on every confirmed pass payment. Redeem vouchers on your next pass application.
          </p>
        </div>
        <Award className="w-10 h-10 text-cyan-300 shrink-0" />
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : (
        <>
          <div>
            <h2 className="text-lg font-bold text-[#0B1F3A] mb-3">Available Offers</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {offers.map((offer) => {
                const canAfford = points >= offer.pointsRequired;
                return (
                  <div
                    key={offer.id}
                    className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-base font-bold text-[#0B1F3A]">{offer.title}</h3>
                        <span className="font-mono text-sm font-bold text-emerald-700 tabular-nums">
                          ₹{offer.discountAmount} OFF
                        </span>
                      </div>
                      <p className="text-sm text-slate-600 mt-1.5">{offer.description}</p>
                    </div>

                    <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                      <span className="font-mono text-xs font-semibold text-slate-600 tabular-nums">
                        Requires {offer.pointsRequired} pts
                      </span>
                      {offer.alreadyClaimed ? (
                        <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" /> Already Claimed
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={!canAfford || claimingId === offer.id}
                          onClick={() => handleClaim(offer.id)}
                          className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-45"
                        >
                          {claimingId === offer.id
                            ? 'Claiming...'
                            : canAfford
                              ? 'Claim Offer'
                              : 'Insufficient Points'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <h2 className="text-base font-bold text-[#0B1F3A] mb-4">Redemption History</h2>
            {history.length === 0 ? (
              <p className="text-sm text-slate-500">No vouchers redeemed yet.</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {history.map((h) => (
                  <div key={h.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <div className="text-sm font-semibold text-slate-900">
                        {h.title} (₹{h.discountAmount} discount)
                      </div>
                      <div className="text-xs text-slate-500 mt-0.5 tabular-nums">
                        Spent {h.pointsSpent} pts · {new Date(h.createdAt).toLocaleDateString('en-IN')}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => copyCode(h.voucherCode)}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-mono font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 rounded"
                      >
                        <span>{h.voucherCode}</span>
                        <Copy className="w-3 h-3" />
                      </button>
                      <StatusIndicator status={h.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
