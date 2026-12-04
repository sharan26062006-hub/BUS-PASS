import React, { useEffect, useState } from 'react';
import { api } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { SkeletonRows } from '../../components/ui/CommonUI.tsx';

export default function AdminPricingPage() {
  const { showToast } = useToast();
  const [routes, setRoutes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState<number | null>(null);

  useEffect(() => {
    api
      .get('/admin/routes')
      .then((res) => setRoutes(res.data.routes || []))
      .finally(() => setLoading(false));
  }, []);

  const updateLocal = (id: number, field: string, value: number) => {
    setRoutes((prev) =>
      prev.map((r) => (r.id === id ? { ...r, [field]: Math.max(1, value) } : r))
    );
  };

  const saveRoutePricing = async (r: any) => {
    setSavingId(r.id);
    try {
      await api.put(`/admin/routes/${r.id}`, {
        dailyPricePublic: Number(r.dailyPricePublic),
        weeklyPricePublic: Number(r.weeklyPricePublic),
        monthlyPricePublic: Number(r.monthlyPricePublic),
        yearlyPricePublic: Number(r.yearlyPricePublic),
        dailyPriceStudent: Number(r.dailyPriceStudent),
        weeklyPriceStudent: Number(r.weeklyPriceStudent),
        monthlyPriceStudent: Number(r.monthlyPriceStudent),
        yearlyPriceStudent: Number(r.yearlyPriceStudent),
      });
      showToast('Pricing Updated', `Tariffs saved for ${r.routeCode}.`, 'success');
    } catch (err: any) {
      showToast('Save failed', err?.response?.data?.error || 'Could not save pricing.', 'error');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Pass Pricing Configuration</h1>
        <p className="text-sm text-slate-600 mt-1">
          Configure Public and Student pass fees (INR) across Daily, Weekly, Monthly, and Yearly plans.
        </p>
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : (
        <div className="space-y-4">
          {routes.map((r) => (
            <div key={r.id} className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <span className="font-mono text-xs font-bold text-[#0891B2]">{r.routeCode}</span>
                  <h2 className="text-base font-bold text-[#0B1F3A]">{r.routeName}</h2>
                </div>
                <button
                  type="button"
                  onClick={() => saveRoutePricing(r)}
                  disabled={savingId === r.id}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
                >
                  {savingId === r.id ? 'Saving...' : 'Save Tariffs'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-xs font-bold text-slate-700 mb-3">Public Category (₹)</div>
                  <div className="grid grid-cols-4 gap-2">
                    {(['dailyPricePublic', 'weeklyPricePublic', 'monthlyPricePublic', 'yearlyPricePublic'] as const).map(
                      (field) => (
                        <div key={field}>
                          <label className="block text-[11px] text-slate-500 capitalize mb-1">
                            {field.replace('PricePublic', '')}
                          </label>
                          <input
                            type="number"
                            value={r[field]}
                            onChange={(e) => updateLocal(r.id, field, Number(e.target.value))}
                            className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                          />
                        </div>
                      )
                    )}
                  </div>
                </div>

                <div className="p-4 bg-slate-50 rounded-lg border border-slate-200">
                  <div className="text-xs font-bold text-slate-700 mb-3">Student Category (₹)</div>
                  <div className="grid grid-cols-4 gap-2">
                    {(['dailyPriceStudent', 'weeklyPriceStudent', 'monthlyPriceStudent', 'yearlyPriceStudent'] as const).map(
                      (field) => (
                        <div key={field}>
                          <label className="block text-[11px] text-slate-500 capitalize mb-1">
                            {field.replace('PriceStudent', '')}
                          </label>
                          <input
                            type="number"
                            value={r[field]}
                            onChange={(e) => updateLocal(r.id, field, Number(e.target.value))}
                            className="w-full px-2 py-1.5 text-xs font-mono bg-white border border-slate-300 rounded"
                          />
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
