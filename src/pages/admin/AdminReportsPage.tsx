import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../../lib/api.ts';
import { SkeletonRows } from '../../components/ui/CommonUI.tsx';

export default function AdminReportsPage() {
  const [dashboard, setDashboard] = useState<any | null>(null);
  const [applications, setApplications] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.get('/admin/dashboard'), api.get('/admin/applications')])
      .then(([dRes, aRes]) => {
        setDashboard(dRes.data);
        setApplications(aRes.data.applications || []);
      })
      .finally(() => setLoading(false));
  }, []);

  const exportCsv = () => {
    const header = [
      'ApplicationCode',
      'FullName',
      'Category',
      'Source',
      'Destination',
      'Validity',
      'AmountINR',
      'PaymentStatus',
      'ApplicationStatus',
      'CreatedAt',
    ];
    const rows = applications.map((a) =>
      [
        a.applicationCode,
        `"${String(a.fullName).replace(/"/g, '""')}"`,
        a.category,
        `"${a.source}"`,
        `"${a.destination}"`,
        a.validity,
        a.amount,
        a.paymentStatus,
        a.applicationStatus,
        new Date(a.createdAt).toISOString(),
      ].join(',')
    );
    const csv = [header.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `TN_Digital_Pass_Report_${Date.now()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Reports and Analytics</h1>
        <SkeletonRows rows={4} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Reports and Analytics</h1>
          <p className="text-sm text-slate-600 mt-1">
            Revenue distribution by validity plan and downloadable CSV audit reports.
          </p>
        </div>
        <button
          type="button"
          onClick={exportCsv}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-slate-800 rounded-lg"
        >
          <Download className="w-4 h-4" />
          <span>Export Applications CSV</span>
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <h2 className="text-base font-bold text-[#0B1F3A] mb-4">Revenue (₹) by Pass Validity</h2>
        <div className="h-72 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dashboard?.validityBreakdown || []}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="validity" tick={{ fontSize: 12 }} />
              <YAxis tick={{ fontSize: 12 }} />
              <Tooltip />
              <Bar dataKey="revenue" name="Collected Revenue (₹)" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </div>
  );
}
