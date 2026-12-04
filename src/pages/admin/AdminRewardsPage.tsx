import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';

export default function AdminRewardsPage() {
  const { showToast } = useToast();
  const [offers, setOffers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [pointsRequired, setPointsRequired] = useState(50);
  const [discountAmount, setDiscountAmount] = useState(30);
  const [promoCode, setPromoCode] = useState('');

  const loadOffers = async () => {
    try {
      const res = await api.get('/admin/rewards');
      setOffers(res.data.rewards || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadOffers();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/rewards', {
        title,
        description,
        pointsRequired: Number(pointsRequired),
        discountAmount: Number(discountAmount),
        promoCode,
      });
      showToast('Offer Created', `${promoCode.toUpperCase()} added.`, 'success');
      setShowForm(false);
      setTitle('');
      setDescription('');
      setPromoCode('');
      loadOffers();
    } catch (err: any) {
      showToast('Error', err?.response?.data?.error || 'Could not create reward offer.', 'error');
    }
  };

  const toggleActive = async (offer: any) => {
    await api.patch(`/admin/rewards/${offer.id}/toggle`, { isActive: !offer.isActive });
    showToast('Updated', 'Offer availability updated.', 'info');
    loadOffers();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Rewards & Offers</h1>
          <p className="text-sm text-slate-600 mt-1">
            Configure loyalty point redemption offers and promo vouchers for commuters.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
        >
          <Plus className="w-4 h-4" />
          <span>{showForm ? 'Close Form' : 'Create Reward Offer'}</span>
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="text"
              required
              placeholder="Offer Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Promo Prefix (e.g. FESTIVAL40)"
              value={promoCode}
              onChange={(e) => setPromoCode(e.target.value.toUpperCase())}
              className="px-3.5 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
            />
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Points Required</label>
              <input
                type="number"
                required
                min={10}
                value={pointsRequired}
                onChange={(e) => setPointsRequired(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Discount Amount (₹)</label>
              <input
                type="number"
                required
                min={5}
                value={discountAmount}
                onChange={(e) => setDiscountAmount(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <input
            type="text"
            required
            placeholder="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="px-5 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-slate-800 rounded-lg"
          >
            Save Reward Offer
          </button>
        </form>
      )}

      {loading ? (
        <SkeletonRows rows={3} />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {offers.map((o) => (
            <div key={o.id} className="bg-white border border-slate-200 rounded-xl p-5 flex items-start justify-between gap-4">
              <div>
                <div className="font-mono text-xs font-bold text-[#0891B2]">{o.promoCode}</div>
                <h2 className="text-base font-bold text-[#0B1F3A] mt-0.5">{o.title}</h2>
                <p className="text-xs text-slate-600 mt-1">{o.description}</p>
                <div className="text-xs font-mono text-slate-700 mt-2 tabular-nums">
                  {o.pointsRequired} pts · ₹{o.discountAmount} discount
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <StatusIndicator status={o.isActive ? 'Active' : 'Suspended'} />
                <button
                  type="button"
                  onClick={() => toggleActive(o)}
                  className="px-3 py-1 text-xs font-semibold border border-slate-300 rounded hover:bg-slate-50"
                >
                  {o.isActive ? 'Deactivate' : 'Activate'}
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
