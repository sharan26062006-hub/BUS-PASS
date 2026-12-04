import React, { useEffect, useState } from 'react';
import { Plus } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';
import { FIXED_PASS_PRICES } from '../../data/passPricing.ts';

export default function AdminRoutesPage() {
  const { showToast } = useToast();
  const [routes, setRoutes] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);

  const [routeCode, setRouteCode] = useState('');
  const [routeName, setRouteName] = useState('');
  const [source, setSource] = useState('');
  const [destination, setDestination] = useState('');
  const [distanceKm, setDistanceKm] = useState(20);
  const [monthlyPricePublic, setMonthlyPricePublic] = useState<number>(FIXED_PASS_PRICES.Monthly);
  const [monthlyPriceStudent, setMonthlyPriceStudent] = useState<number>(FIXED_PASS_PRICES.Monthly);

  const loadRoutes = async () => {
    try {
      const res = await api.get('/admin/routes');
      setRoutes(res.data.routes || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRoutes();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/routes', {
        routeCode,
        routeName,
        source,
        destination,
        distanceKm: Number(distanceKm),
        dailyPricePublic: FIXED_PASS_PRICES.Daily,
        weeklyPricePublic: FIXED_PASS_PRICES.Weekly,
        monthlyPricePublic: Number(monthlyPricePublic) || FIXED_PASS_PRICES.Monthly,
        yearlyPricePublic: FIXED_PASS_PRICES.Yearly,
        dailyPriceStudent: FIXED_PASS_PRICES.Daily,
        weeklyPriceStudent: FIXED_PASS_PRICES.Weekly,
        monthlyPriceStudent: Number(monthlyPriceStudent) || FIXED_PASS_PRICES.Monthly,
        yearlyPriceStudent: FIXED_PASS_PRICES.Yearly,
        isActive: true,
      });
      showToast('Route Added', `${routeCode} created successfully.`, 'success');
      setShowCreate(false);
      setRouteCode('');
      setRouteName('');
      setSource('');
      setDestination('');
      loadRoutes();
    } catch (err: any) {
      showToast('Failed', err?.response?.data?.error || 'Could not create route.', 'error');
    }
  };

  const toggleActive = async (r: any) => {
    try {
      await api.put(`/admin/routes/${r.id}`, { isActive: !r.isActive });
      showToast('Updated', `${r.routeCode} status updated.`, 'info');
      loadRoutes();
    } catch {
      showToast('Error', 'Could not update route.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Bus Routes</h1>
          <p className="text-sm text-slate-600 mt-1">
            Manage Tamil Nadu bus corridors, distance metadata, and active status.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
        >
          <Plus className="w-4 h-4" />
          <span>{showCreate ? 'Close Form' : 'Add Bus Route'}</span>
        </button>
      </div>

      {showCreate && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-[#0B1F3A]">Create New Corridor</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <input
              type="text"
              required
              placeholder="Route Code (e.g. TN-57X)"
              value={routeCode}
              onChange={(e) => setRouteCode(e.target.value)}
              className="px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Route Name"
              value={routeName}
              onChange={(e) => setRouteName(e.target.value)}
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg sm:col-span-2"
            />
            <input
              type="text"
              required
              placeholder="Source Stop"
              value={source}
              onChange={(e) => setSource(e.target.value)}
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              required
              placeholder="Destination Stop"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <input
              type="number"
              required
              min={1}
              placeholder="Distance (km)"
              value={distanceKm}
              onChange={(e) => setDistanceKm(Number(e.target.value))}
              className="px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
            />
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Public Monthly (₹)</label>
              <input
                type="number"
                required
                min={50}
                value={monthlyPricePublic}
                onChange={(e) => setMonthlyPricePublic(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Student Monthly (₹)</label>
              <input
                type="number"
                required
                min={20}
                value={monthlyPriceStudent}
                onChange={(e) => setMonthlyPriceStudent(Number(e.target.value))}
                className="w-full px-3.5 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>
          <button
            type="submit"
            className="px-5 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-slate-800 rounded-lg"
          >
            Save Route
          </button>
        </form>
      )}

      {loading ? (
        <SkeletonRows rows={4} />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="px-4 py-3 font-semibold">Code</th>
                  <th className="px-4 py-3 font-semibold">Route Name</th>
                  <th className="px-4 py-3 font-semibold">Source → Destination</th>
                  <th className="px-4 py-3 font-semibold text-right">Distance</th>
                  <th className="px-4 py-3 font-semibold">Status</th>
                  <th className="px-4 py-3 font-semibold text-right">Toggle</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {routes.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-mono text-xs font-bold text-[#0B1F3A]">
                      {r.routeCode}
                    </td>
                    <td className="px-4 py-3 font-medium text-slate-900">{r.routeName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">
                      {r.source} → {r.destination}
                    </td>
                    <td className="px-4 py-3 text-right font-mono text-xs tabular-nums">
                      {r.distanceKm} km
                    </td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={r.isActive ? 'Active' : 'Suspended'} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => toggleActive(r)}
                        className="px-3 py-1 text-xs font-semibold border border-slate-300 rounded hover:bg-slate-50"
                      >
                        {r.isActive ? 'Disable' : 'Enable'}
                      </button>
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
