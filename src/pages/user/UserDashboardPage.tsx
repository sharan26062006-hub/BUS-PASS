import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertOctagon,
  ArrowRight,
  Bell,
  Bus,
  Check,
  CheckCircle2,
  ExternalLink,
  FilePlus2,
  Loader2,
  MapPin,
  QrCode,
  X,
} from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useAuth } from '../../context/AuthContext.tsx';
import { useToast } from '../../context/ToastContext.tsx';
import { SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';
import FeaturedPassCard from '../../components/passes/FeaturedPassCard.tsx';

interface DashboardData {
  stats: {
    totalPasses: number;
    activePasses: number;
    expiredPasses: number;
    pendingApplications: number;
  };
  recentApplications: any[];
  recentTransactions: any[];
  notifications: any[];
  activePass: any | null;
}

interface QuickSosReceipt {
  id: number;
  priority: string;
  status: string;
  createdAt: string;
  latitude: number | null;
  longitude: number | null;
  routeName?: string | null;
  gpsFallbackReason?: string | null;
}

export default function UserDashboardPage() {
  const { user, profile, refreshUser } = useAuth();
  const { showToast } = useToast();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [dashboardError, setDashboardError] = useState<string | null>(null);
  const [sosStage, setSosStage] = useState<'idle' | 'gps' | 'sending'>('idle');
  const [lastQuickSos, setLastQuickSos] = useState<QuickSosReceipt | null>(null);

  const loadDashboard = async () => {
    setDashboardError(null);
    setLoading(true);
    try {
      const res = await api.get('/user/dashboard');
      setData(res.data);
    } catch (err: any) {
      if (err?.response?.status === 401) {
        await refreshUser();
      }
      setDashboardError(
        err?.response?.data?.error ||
          'Unable to load your dashboard data right now. Please click Retry or sign in again.'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (user?.id) {
      loadDashboard();
    }
  }, [user?.id]);

  const captureCurrentPosition = (): Promise<{
    latitude: number | null;
    longitude: number | null;
    fallbackReason?: string;
  }> => {
    return new Promise((resolve) => {
      if (typeof navigator === 'undefined' || !navigator.geolocation) {
        resolve({
          latitude: null,
          longitude: null,
          fallbackReason: 'Geolocation unavailable in this browser',
        });
        return;
      }

      navigator.geolocation.getCurrentPosition(
        (pos) => {
          resolve({
            latitude: pos.coords.latitude,
            longitude: pos.coords.longitude,
          });
        },
        (err) => {
          let fallbackReason = 'GPS signal unavailable';
          if (err.code === err.PERMISSION_DENIED) {
            fallbackReason = 'Location permission denied';
          } else if (err.code === err.TIMEOUT) {
            fallbackReason = 'GPS lookup timed out';
          }
          resolve({
            latitude: null,
            longitude: null,
            fallbackReason,
          });
        },
        { enableHighAccuracy: true, timeout: 8000, maximumAge: 0 }
      );
    });
  };

  const triggerQuickSos = async () => {
    if (sosStage !== 'idle') return;
    setSosStage('gps');

    try {
      const gps = await captureCurrentPosition();
      const triggeredAt = new Date().toISOString();

      if (gps.fallbackReason) {
        showToast(
          'GPS Unavailable',
          `${gps.fallbackReason}. Sending high-priority SOS alert immediately.`,
          'info'
        );
      }

      setSosStage('sending');
      const res = await api.post('/sos', {
        latitude: gps.latitude,
        longitude: gps.longitude,
        priority: 'High',
        triggeredAt,
        note: gps.fallbackReason
          ? `QUICK SOS: High-priority emergency alert triggered from dashboard (${gps.fallbackReason}).`
          : 'QUICK SOS: High-priority emergency alert triggered from dashboard with live GPS coordinates.',
      });

      const alert = res.data?.alert;
      if (alert) {
        setLastQuickSos({
          id: alert.id,
          priority: alert.priority || 'High',
          status: alert.status || 'Pending',
          createdAt: alert.createdAt || triggeredAt,
          latitude: alert.latitude ?? gps.latitude,
          longitude: alert.longitude ?? gps.longitude,
          routeName: alert.routeName,
          gpsFallbackReason: gps.fallbackReason || null,
        });
      }

      showToast(
        'Quick SOS Transmitted',
        res.data?.message || 'High-priority SOS alert sent to Admin Control Room.',
        'success'
      );
      await loadDashboard();
    } catch (err: any) {
      showToast(
        'Quick SOS Failed',
        err?.response?.data?.error || 'Could not transmit Quick SOS alert. Please try again.',
        'error'
      );
    } finally {
      setSosStage('idle');
    }
  };

  const markRead = async (id: number) => {
    try {
      await api.patch(`/user/notifications/${id}/read`);
      setData((prev) =>
        prev
          ? {
              ...prev,
              notifications: prev.notifications.map((n) =>
                n.id === id ? { ...n, isRead: true } : n
              ),
            }
          : prev
      );
    } catch {
      // Ignore
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome & Profile Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 rounded-xl bg-[#0B1F3A] text-white font-bold text-lg flex items-center justify-center overflow-hidden shrink-0">
            {profile?.photoUrl || user?.avatarUrl ? (
              <img
                src={profile?.photoUrl || user?.avatarUrl || ''}
                alt={user?.fullName || 'Passenger'}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
            ) : (
              <span>{(user?.fullName || 'TN').slice(0, 2).toUpperCase()}</span>
            )}
          </div>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#0B1F3A]">
              Welcome, {user?.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
              {user?.email}
              {user?.phone ? ` · ${user.phone}` : ''}
              <span aria-hidden="true"> · </span>
              <span className="font-mono font-semibold text-[#0891B2] tabular-nums">
                {user?.rewardPoints ?? 0} Reward Points
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={triggerQuickSos}
            disabled={sosStage !== 'idle'}
            aria-label="Send Quick SOS emergency alert with live GPS location"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 active:scale-[0.99] border border-red-700 rounded-lg shadow-sm transition-all disabled:opacity-75 disabled:cursor-wait"
          >
            {sosStage !== 'idle' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <AlertOctagon className="w-4 h-4" />
            )}
            <span>
              {sosStage === 'gps'
                ? 'Capturing GPS...'
                : sosStage === 'sending'
                ? 'Sending Quick SOS...'
                : 'Quick SOS'}
            </span>
          </button>
          <Link
            to="/dashboard/my-pass"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-[#0B1F3A] bg-white border border-slate-300 hover:bg-slate-50 rounded-lg"
          >
            <QrCode className="w-4 h-4 text-[#0891B2]" />
            <span>My Digital Pass</span>
          </Link>
          <Link
            to="/dashboard/apply"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>Apply Bus Pass</span>
          </Link>
        </div>
      </section>

      {dashboardError && (
        <section
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-red-900"
        >
          <span>{dashboardError}</span>
          <button
            type="button"
            onClick={loadDashboard}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg shrink-0"
          >
            Retry
          </button>
        </section>
      )}

      {/* Quick SOS Confirmation Receipt */}
      {lastQuickSos && (
        <section
          role="status"
          className="bg-red-50 border border-red-200 rounded-xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
        >
          <div className="flex items-start gap-3">
            <div className="w-9 h-9 rounded-lg bg-red-600 text-white flex items-center justify-center shrink-0 mt-0.5">
              <CheckCircle2 className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-bold text-red-950">
                  Quick SOS Alert #{lastQuickSos.id} Sent to Control Room
                </span>
                <span className="px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-800 bg-white border border-red-300 rounded">
                  {lastQuickSos.priority} Priority
                </span>
                <StatusIndicator status={lastQuickSos.status} />
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-red-900">
                <span className="font-mono tabular-nums">
                  Timestamp:{' '}
                  {new Date(lastQuickSos.createdAt).toLocaleString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                    second: '2-digit',
                    hour12: true,
                  })}
                </span>
                {lastQuickSos.routeName && (
                  <span>Corridor: {lastQuickSos.routeName}</span>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-xs">
                {lastQuickSos.latitude != null && lastQuickSos.longitude != null ? (
                  <span className="inline-flex items-center gap-1.5 font-mono text-red-900 tabular-nums">
                    <MapPin className="w-3.5 h-3.5 text-red-700" />
                    <span>
                      GPS: {lastQuickSos.latitude.toFixed(5)}, {lastQuickSos.longitude.toFixed(5)}
                    </span>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${lastQuickSos.latitude}&mlon=${lastQuickSos.longitude}#map=16/${lastQuickSos.latitude}/${lastQuickSos.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-sans font-semibold text-red-700 hover:underline ml-1"
                    >
                      <span>View Map</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-red-800">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>
                      {lastQuickSos.gpsFallbackReason || 'GPS coordinates unavailable'} — alert delivered with timestamp.
                    </span>
                  </span>
                )}
                <Link
                  to="/dashboard/sos"
                  className="font-semibold text-[#0B1F3A] hover:underline"
                >
                  Open SOS History
                </Link>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setLastQuickSos(null)}
            aria-label="Dismiss Quick SOS receipt"
            className="self-end sm:self-start p-1 text-red-700 hover:text-red-900 rounded"
          >
            <X className="w-4 h-4" />
          </button>
        </section>
      )}

      {/* KPI Metrics Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Passes', value: data?.stats.totalPasses ?? 0 },
          { label: 'Active Passes', value: data?.stats.activePasses ?? 0 },
          { label: 'Expired Passes', value: data?.stats.expiredPasses ?? 0 },
          { label: 'Pending Applications', value: data?.stats.pendingApplications ?? 0 },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-slate-200 rounded-xl p-5">
            <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
            <div className="mt-2 text-3xl font-bold text-[#0B1F3A] font-mono tabular-nums">
              {loading ? '—' : kpi.value}
            </div>
          </div>
        ))}
      </section>

      {/* Active Digital Pass & Unique QR Code */}
      {!loading && data?.activePass && (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <QrCode className="w-4 h-4 text-[#0891B2]" />
              <span>My Digital Bus Pass &amp; QR Code</span>
            </h2>
            <div className="flex items-center gap-4 text-xs font-semibold">
              <Link to="/dashboard/history" className="text-[#1D4ED8] hover:underline">
                View Pass History
              </Link>
              <Link to="/dashboard/my-pass" className="text-[#0B1F3A] hover:underline">
                Open My Digital Pass
              </Link>
            </div>
          </div>
          <FeaturedPassCard
            pass={data.activePass}
            titleLabel="DASHBOARD — ACTIVE TRANSIT PASS CARD"
          />
        </section>
      )}

      {/* Quick Actions Strip */}
      <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          to="/dashboard/tracking"
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 flex items-center justify-between transition-colors"
        >
          <div>
            <div className="text-sm font-semibold text-[#0B1F3A]">Live Bus Tracking</div>
            <div className="text-xs text-slate-500 mt-1">View OpenStreetMap corridors & bus markers</div>
          </div>
          <Bus className="w-5 h-5 text-[#1D4ED8] shrink-0" />
        </Link>
        <Link
          to="/dashboard/sos"
          className="bg-white border border-slate-200 hover:border-red-300 rounded-xl p-5 flex items-center justify-between transition-colors"
        >
          <div>
            <div className="text-sm font-semibold text-[#0B1F3A]">SOS Emergency</div>
            <div className="text-xs text-slate-500 mt-1">Transmit urgent GPS transit alert to control room</div>
          </div>
          <AlertOctagon className="w-5 h-5 text-red-600 shrink-0" />
        </Link>
        <Link
          to="/dashboard/rewards"
          className="bg-white border border-slate-200 hover:border-slate-300 rounded-xl p-5 flex items-center justify-between transition-colors"
        >
          <div>
            <div className="text-sm font-semibold text-[#0B1F3A]">Rewards & Offers</div>
            <div className="text-xs text-slate-500 mt-1">Redeem points for pass renewal discounts</div>
          </div>
          <ArrowRight className="w-5 h-5 text-[#0891B2] shrink-0" />
        </Link>
      </section>

      {/* Recent Transactions & Notifications */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#0B1F3A]">Recent Transactions</h2>
            <Link to="/dashboard/wallet" className="text-xs font-semibold text-[#1D4ED8] hover:underline">
              View Digital Wallet
            </Link>
          </div>

          {loading ? (
            <SkeletonRows rows={3} />
          ) : !data?.recentTransactions.length ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              No payment transactions recorded yet. Apply for a bus pass to initiate your first transaction.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-xs text-slate-500">
                    <th className="py-2.5 font-medium">Order ID</th>
                    <th className="py-2.5 font-medium">Date</th>
                    <th className="py-2.5 font-medium text-right">Amount</th>
                    <th className="py-2.5 font-medium text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.recentTransactions.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50">
                      <td className="py-3 font-mono text-xs text-slate-800">{tx.orderId}</td>
                      <td className="py-3 text-xs text-slate-500 tabular-nums">
                        {new Date(tx.createdAt).toLocaleDateString('en-IN')}
                      </td>
                      <td className="py-3 text-right font-mono font-semibold text-slate-900 tabular-nums">
                        ₹{tx.amount}
                      </td>
                      <td className="py-3 text-right">
                        <StatusIndicator status={tx.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#0891B2]" />
              <span>Notifications</span>
            </h2>
          </div>

          {loading ? (
            <SkeletonRows rows={3} />
          ) : !data?.notifications.length ? (
            <p className="text-sm text-slate-500 py-6 text-center">
              You have no new alerts or application updates.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {data.notifications.map((n) => (
                <div key={n.id} className="py-3 flex items-start justify-between gap-3">
                  <div>
                    <div className={`text-sm ${n.isRead ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>
                      {n.title}
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5 leading-relaxed">{n.message}</p>
                    <div className="text-[11px] text-slate-400 mt-1 tabular-nums">
                      {new Date(n.createdAt).toLocaleString('en-IN')}
                    </div>
                  </div>
                  {!n.isRead && (
                    <button
                      type="button"
                      onClick={() => markRead(n.id)}
                      title="Mark as read"
                      className="p-1.5 text-slate-400 hover:text-[#1D4ED8] rounded border border-slate-200 shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
