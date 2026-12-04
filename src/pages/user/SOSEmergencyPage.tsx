import React, { useEffect, useState } from 'react';
import { AlertOctagon, MapPin, ShieldAlert } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { ConfirmDialog, SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';

export default function SOSEmergencyPage() {
  const { showToast } = useToast();
  const [alerts, setAlerts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [routeName, setRouteName] = useState('');
  const [note, setNote] = useState('');
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const loadAlerts = async () => {
    try {
      const res = await api.get('/sos/my');
      setAlerts(res.data.alerts || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAlerts();
  }, []);

  const captureGps = () => {
    if (!navigator.geolocation) {
      showToast('Unavailable', 'Browser geolocation is not supported.', 'error');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setCoords({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        showToast('GPS Attached', 'Current coordinates captured for SOS alert.', 'success');
      },
      () => {
        showToast('Permission needed', 'Allow location access to attach coordinates.', 'error');
      },
      { enableHighAccuracy: true }
    );
  };

  const submitSos = async () => {
    setSubmitting(true);
    try {
      const res = await api.post('/sos', {
        routeName: routeName.trim() || undefined,
        note: note.trim() || undefined,
        latitude: coords?.lat ?? null,
        longitude: coords?.lng ?? null,
      });
      showToast('SOS Alert Sent', res.data.message, 'success');
      setConfirmOpen(false);
      setNote('');
      loadAlerts();
    } catch (err: any) {
      showToast('Failed', err?.response?.data?.error || 'Could not submit SOS alert.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">SOS Emergency Assistance</h1>
        <p className="text-sm text-slate-600 mt-1">
          Notify the TN Digital Pass Transit Control Room immediately during on-board emergencies.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 sm:p-8 grid grid-cols-1 md:grid-cols-12 gap-8 items-center">
        <div className="md:col-span-5 flex flex-col items-center text-center">
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="w-44 h-44 rounded-full bg-red-600 hover:bg-red-700 active:scale-[0.98] text-white shadow-lg border-4 border-red-200 flex flex-col items-center justify-center gap-2 transition-all"
          >
            <AlertOctagon className="w-12 h-12" />
            <span className="text-xl font-bold tracking-wider">SEND SOS</span>
            <span className="text-[11px] text-red-100">Tap to confirm alert</span>
          </button>
          <p className="text-xs text-slate-500 mt-4 leading-relaxed">
            This alerts TN Digital Pass Transit Administrators directly. For medical or law-enforcement emergencies, dial 112 / 108 directly.
          </p>
        </div>

        <div className="md:col-span-7 space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Bus Route / Stop Name (Optional)
            </label>
            <input
              type="text"
              value={routeName}
              onChange={(e) => setRouteName(e.target.value)}
              placeholder="e.g. TN-21G near Guindy"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Emergency Note (Optional)
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Describe the situation briefly..."
              className="w-full px-3.5 py-2.5 text-sm border border-slate-300 rounded-lg"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={captureGps}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-[#0B1F3A] bg-slate-50 border border-slate-300 hover:bg-slate-100 rounded-lg"
            >
              <MapPin className="w-4 h-4 text-[#0891B2]" />
              <span>{coords ? 'Update GPS Location' : 'Attach GPS Location'}</span>
            </button>
            {coords && (
              <span className="text-xs font-mono text-emerald-700 tabular-nums">
                GPS: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* SOS History */}
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-bold text-[#0B1F3A] flex items-center gap-2 mb-4">
          <ShieldAlert className="w-4 h-4 text-red-600" />
          <span>My SOS Alert History</span>
        </h2>

        {loading ? (
          <SkeletonRows rows={3} />
        ) : alerts.length === 0 ? (
          <p className="text-sm text-slate-500 py-4">No SOS alerts submitted.</p>
        ) : (
          <div className="divide-y divide-slate-100">
            {alerts.map((a) => (
              <div key={a.id} className="py-3.5 flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2 text-sm font-semibold text-slate-900">
                    <span>
                      Alert #{a.id} · {a.routeName || 'Transit Corridor'}
                    </span>
                    {a.priority === 'High' && (
                      <span className="px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-red-800 bg-red-50 border border-red-300 rounded">
                        HIGH PRIORITY
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600 mt-0.5">{a.note}</p>
                  {a.adminNote && (
                    <p className="text-xs text-[#1D4ED8] mt-1">Control Room Note: {a.adminNote}</p>
                  )}
                  <div className="text-[11px] text-slate-400 mt-1 font-mono tabular-nums">
                    {new Date(a.createdAt).toLocaleString('en-IN')}
                    {a.latitude != null && a.longitude != null
                      ? ` · GPS ${a.latitude.toFixed(4)}, ${a.longitude.toFixed(4)}`
                      : ''}
                  </div>
                </div>
                <StatusIndicator status={a.status} />
              </div>
            ))}
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Confirm SOS Emergency Alert"
        description="This will immediately notify TN Digital Pass Transit Control Room administrators with your contact details and attached GPS coordinates. Proceed?"
        confirmLabel="Transmit SOS Alert"
        variant="danger"
        loading={submitting}
        onConfirm={submitSos}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
}
