import React, { useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { AlertOctagon, Clock, ExternalLink, MapPin } from 'lucide-react';
import { api, getInMemoryAuthToken } from '../../lib/api.ts';
import { getApiOrigin } from '../../lib/platform.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { EmptyState, SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';

export default function AdminSOSPage() {
  const { showToast } = useToast();
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Record<number, string>>({});

  const loadAlerts = async () => {
    try {
      const res = await api.get('/admin/sos');
      setAlerts(res.data.alerts || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
    const socket = io(getApiOrigin() || undefined, {
      auth: { token: getInMemoryAuthToken() || '' },
      withCredentials: true,
    });
    socket.on('sos:new', (alert: any) => {
      setAlerts((prev) => (prev.some((x) => x.id === alert.id) ? prev : [alert, ...prev]));
      showToast(
        alert.priority === 'High' ? 'HIGH-PRIORITY SOS Alert' : 'Incoming SOS Alert',
        `${alert.userName} transmitted an emergency alert${alert.routeName ? ` (${alert.routeName})` : ''}.`,
        'error'
      );
    });
    return () => {
      socket.disconnect();
    };
  }, [showToast]);

  const sortedAlerts = useMemo(() => {
    return [...alerts].sort((a, b) => {
      const aUrgent = a.status === 'Pending' && a.priority === 'High' ? 1 : 0;
      const bUrgent = b.status === 'Pending' && b.priority === 'High' ? 1 : 0;
      if (aUrgent !== bUrgent) return bUrgent - aUrgent;

      const aPending = a.status === 'Pending' ? 1 : 0;
      const bPending = b.status === 'Pending' ? 1 : 0;
      if (aPending !== bPending) return bPending - aPending;

      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [alerts]);

  const updateAlert = async (id: number, status: 'Acknowledged' | 'Resolved') => {
    try {
      await api.patch(`/admin/sos/${id}`, {
        status,
        adminNote: notes[id] || undefined,
      });
      showToast('SOS Updated', `Alert #${id} marked ${status}.`, 'success');
      loadAlerts();
    } catch {
      showToast('Error', 'Could not update SOS alert.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">SOS Emergency Queue</h1>
          <p className="text-sm text-slate-600 mt-1">
            Real-time passenger emergency alerts received via Socket.IO and persisted in PostgreSQL.
          </p>
        </div>
        {!loading && alerts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="px-2.5 py-1 font-semibold bg-red-50 text-red-800 border border-red-200 rounded">
              Pending High-Priority:{' '}
              {alerts.filter((a) => a.status === 'Pending' && a.priority === 'High').length}
            </span>
            <span className="px-2.5 py-1 font-semibold bg-amber-50 text-amber-800 border border-amber-200 rounded">
              Total Pending: {alerts.filter((a) => a.status === 'Pending').length}
            </span>
          </div>
        )}
      </div>

      {loading ? (
        <SkeletonRows rows={4} />
      ) : sortedAlerts.length === 0 ? (
        <EmptyState
          title="No Active SOS Alerts"
          description="Passenger SOS emergency alerts will appear here immediately when submitted."
        />
      ) : (
        <div className="space-y-4">
          {sortedAlerts.map((a) => {
            const isHigh = a.priority === 'High';
            const isActiveHigh = isHigh && a.status !== 'Resolved';
            return (
              <div
                key={a.id}
                className={`bg-white border rounded-xl p-5 space-y-3 ${
                  isActiveHigh
                    ? 'border-red-300 border-l-4 border-l-red-600 shadow-sm'
                    : 'border-slate-200'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-[#0B1F3A]">
                        Alert #{a.id} · {a.userName} ({a.userPhone})
                      </span>
                      {isHigh && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-800 bg-red-50 border border-red-300 rounded">
                          <AlertOctagon className="w-3 h-3 text-red-600" />
                          <span>HIGH PRIORITY</span>
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 mt-1 tabular-nums">
                      <span>{a.routeName || 'Unspecified Corridor'}</span>
                      <span className="inline-flex items-center gap-1 font-mono text-slate-600">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>
                          {new Date(a.createdAt).toLocaleString('en-IN', {
                            day: '2-digit',
                            month: 'short',
                            year: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                            second: '2-digit',
                            hour12: true,
                          })}
                        </span>
                      </span>
                    </div>
                  </div>
                  <StatusIndicator status={a.status} />
                </div>

                <p className="text-sm text-slate-700">{a.note}</p>

                {a.latitude != null && a.longitude != null ? (
                  <div className="flex flex-wrap items-center gap-3 text-xs font-mono text-[#0891B2] tabular-nums">
                    <span className="inline-flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      <span>
                        GPS: {Number(a.latitude).toFixed(5)}, {Number(a.longitude).toFixed(5)}
                      </span>
                    </span>
                    <a
                      href={`https://www.openstreetmap.org/?mlat=${a.latitude}&mlon=${a.longitude}#map=16/${a.latitude}/${a.longitude}`}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 font-sans font-semibold text-[#1D4ED8] hover:underline"
                    >
                      <span>View Location on Map</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                ) : (
                  <div className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                    <MapPin className="w-3.5 h-3.5" />
                    <span>GPS coordinates unavailable</span>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    value={notes[a.id] ?? a.adminNote ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [a.id]: e.target.value }))}
                    placeholder="Control room action note..."
                    className="flex-1 min-w-[200px] px-3 py-1.5 text-xs border border-slate-300 rounded-lg"
                  />
                {a.status === 'Pending' && (
                  <button
                    type="button"
                    onClick={() => updateAlert(a.id, 'Acknowledged')}
                    className="px-3.5 py-1.5 text-xs font-semibold text-amber-800 border border-amber-300 rounded-lg hover:bg-amber-50"
                  >
                    Acknowledge
                  </button>
                )}
                {a.status !== 'Resolved' && (
                  <button
                    type="button"
                    onClick={() => updateAlert(a.id, 'Resolved')}
                    className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                  >
                    Mark Resolved
                  </button>
                )}
              </div>
            </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
