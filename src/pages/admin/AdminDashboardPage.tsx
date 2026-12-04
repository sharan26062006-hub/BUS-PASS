import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { io } from 'socket.io-client';
import { AlertOctagon, MapPin } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, getInMemoryAuthToken } from '../../lib/api.ts';
import { getApiOrigin } from '../../lib/platform.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';

export default function AdminDashboardPage() {
  const { showToast } = useToast();
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadAdminDashboard = () => {
    setLoadError(null);
    setLoading(true);
    api
      .get('/admin/dashboard')
      .then((res) => setData(res.data))
      .catch((err: any) => {
        setLoadError(
          err?.response?.data?.error || 'Unable to load Transit Authority dashboard metrics.'
        );
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadAdminDashboard();

    const socket = io(getApiOrigin() || undefined, {
      auth: { token: getInMemoryAuthToken() || '' },
      withCredentials: true,
    });

    socket.on('sos:new', (alert: any) => {
      setData((prev: any) => {
        if (!prev) return prev;
        const existing = prev.recentSosAlerts || [];
        const alreadyPresent = existing.some((s: any) => s.id === alert.id);
        return {
          ...prev,
          stats: {
            ...prev.stats,
            pendingSosAlerts: alreadyPresent
              ? prev.stats?.pendingSosAlerts ?? 0
              : (prev.stats?.pendingSosAlerts ?? 0) + 1,
          },
          recentSosAlerts: alreadyPresent
            ? existing
            : [alert, ...existing].slice(0, 5),
        };
      });

      showToast(
        alert.priority === 'High' ? 'HIGH-PRIORITY SOS Alert' : 'Incoming SOS Alert',
        `${alert.userName} · ${alert.routeName || 'Transit Corridor'}`,
        'error'
      );
    });

    return () => {
      socket.disconnect();
    };
  }, [showToast]);

  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Admin Dashboard</h1>
        <SkeletonRows rows={5} />
      </div>
    );
  }

  const stats = data?.stats || {};

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Transit Authority Overview</h1>
        <p className="text-sm text-slate-600 mt-1">
          Live operational metrics across commuters, pass approvals, revenue, and SOS alerts.
        </p>
      </div>

      {loadError && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs text-red-900"
        >
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadAdminDashboard}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* 7 Required Admin Metrics */}
      <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-4">
        {[
          { label: 'Total Users', value: stats.totalUsers ?? 0 },
          { label: 'Total Applications', value: stats.totalApplications ?? 0 },
          { label: 'Active Passes', value: stats.activePasses ?? 0 },
          { label: 'Expired Passes', value: stats.expiredPasses ?? 0 },
          { label: 'Pending Apps', value: stats.pendingApplications ?? 0 },
          { label: 'Total Payments', value: `₹${stats.totalPayments ?? 0}` },
          { label: 'Pending SOS', value: stats.pendingSosAlerts ?? 0 },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-4">
            <div className="text-xs text-slate-500 truncate">{kpi.label}</div>
            <div className="mt-2 text-xl sm:text-2xl font-bold text-[#0B1F3A] font-mono tabular-nums">
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-[#0B1F3A] mb-4">Applications & Revenue by Plan</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.validityBreakdown || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="validity" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="applications" name="Applications" fill="#1D4ED8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <h2 className="text-base font-bold text-[#0B1F3A] mb-4">Applications by Category</h2>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data?.categoryBreakdown || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="name" tick={{ fontSize: 12 }} />
                <YAxis tick={{ fontSize: 12 }} />
                <Tooltip />
                <Bar dataKey="count" name="Applications" fill="#0891B2" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Recent Queues */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-[#0B1F3A]">Recent Pass Applications</h2>
            <Link to="/admin/applications" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
              Review Queue
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.recentApplications || []).length === 0 ? (
              <p className="text-sm text-slate-500 py-4">No applications submitted yet.</p>
            ) : (
              data.recentApplications.map((a: any) => (
                <div key={a.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-slate-900">
                      {a.fullName} · <span className="font-mono text-xs">{a.applicationCode}</span>
                    </div>
                    <div className="text-xs text-slate-500">
                      {a.category} · {a.validity} · ₹{a.amount}
                    </div>
                  </div>
                  <StatusIndicator status={a.applicationStatus} />
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-base font-bold text-[#0B1F3A]">Recent SOS Alerts</h2>
            <Link to="/admin/sos" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
              Open SOS Queue
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {(data?.recentSosAlerts || []).length === 0 ? (
              <p className="text-sm text-slate-500 py-4">No SOS alerts reported.</p>
            ) : (
              data.recentSosAlerts.map((s: any) => (
                <div key={s.id} className="py-3 flex items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900">
                        {s.userName} · {s.routeName || 'Transit'}
                      </span>
                      {s.priority === 'High' && (
                        <span className="inline-flex items-center gap-1 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-800 bg-red-50 border border-red-300 rounded">
                          <AlertOctagon className="w-3 h-3 text-red-600" />
                          <span>HIGH</span>
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-500">{s.note}</div>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400 font-mono tabular-nums pt-0.5">
                      <span>{new Date(s.createdAt).toLocaleString('en-IN')}</span>
                      {s.latitude != null && s.longitude != null && (
                        <span className="inline-flex items-center gap-1 text-[#0891B2]">
                          <MapPin className="w-3 h-3" />
                          <span>
                            {Number(s.latitude).toFixed(4)}, {Number(s.longitude).toFixed(4)}
                          </span>
                        </span>
                      )}
                    </div>
                  </div>
                  <StatusIndicator status={s.status} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
