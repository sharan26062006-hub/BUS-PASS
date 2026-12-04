import React, { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';

export default function AdminUsersPage() {
  const { showToast } = useToast();
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');

  const loadUsers = async () => {
    try {
      const res = await api.get('/admin/users');
      setUsers(res.data.users || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const updateUser = async (id: number, patch: { role?: string; isVerified?: boolean }) => {
    try {
      await api.patch(`/admin/users/${id}/role`, patch);
      showToast('Updated', 'User permissions updated.', 'success');
      loadUsers();
    } catch (err: any) {
      showToast('Update failed', err?.response?.data?.error || 'Could not update user.', 'error');
    }
  };

  const filtered = users.filter((u) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      u.fullName.toLowerCase().includes(q) ||
      u.email.toLowerCase().includes(q) ||
      (u.phone && u.phone.includes(q))
    );
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#0B1F3A]">Manage Users</h1>
        <p className="text-sm text-slate-600 mt-1">
          Inspect registered commuters, verify accounts, and assign Transit Administrator roles.
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-4">
        <div className="relative max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, or phone..."
            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg"
          />
        </div>
      </div>

      {loading ? (
        <SkeletonRows rows={5} />
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
                  <th className="px-4 py-3 font-semibold">Name</th>
                  <th className="px-4 py-3 font-semibold">Email</th>
                  <th className="px-4 py-3 font-semibold">Mobile</th>
                  <th className="px-4 py-3 font-semibold">Role</th>
                  <th className="px-4 py-3 font-semibold">Verified</th>
                  <th className="px-4 py-3 font-semibold text-right">Points</th>
                  <th className="px-4 py-3 font-semibold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filtered.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-slate-900">{u.fullName}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{u.email}</td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">{u.phone || '—'}</td>
                    <td className="px-4 py-3 text-xs font-semibold">{u.role}</td>
                    <td className="px-4 py-3">
                      <StatusIndicator status={u.isVerified ? 'Active' : 'Pending'} />
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">{u.rewardPoints}</td>
                    <td className="px-4 py-3 text-right space-x-2 whitespace-nowrap">
                      {!u.isVerified && (
                        <button
                          type="button"
                          onClick={() => updateUser(u.id, { isVerified: true })}
                          className="px-2.5 py-1 text-xs font-semibold text-emerald-700 border border-emerald-300 rounded hover:bg-emerald-50"
                        >
                          Verify
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => updateUser(u.id, { role: u.role === 'ADMIN' ? 'USER' : 'ADMIN' })}
                        className="px-2.5 py-1 text-xs font-semibold text-[#1D4ED8] border border-blue-200 rounded hover:bg-blue-50"
                      >
                        {u.role === 'ADMIN' ? 'Set Passenger' : 'Make Admin'}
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
