import React, { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { useToast } from '../../context/ToastContext.tsx';
import { SkeletonRows, StatusIndicator } from '../../components/ui/CommonUI.tsx';

export default function AdminNewsPage() {
  const { showToast } = useToast();
  const [items, setItems] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Announcement');
  const [summary, setSummary] = useState('');
  const [content, setContent] = useState('');

  const loadNews = async () => {
    try {
      const res = await api.get('/admin/news');
      setItems(res.data.announcements || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNews();
  }, []);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await api.post('/admin/news', { title, category, summary, content, isPublished: true });
      showToast('Published', 'Transit announcement created.', 'success');
      setShowForm(false);
      setTitle('');
      setSummary('');
      setContent('');
      loadNews();
    } catch (err: any) {
      showToast('Error', err?.response?.data?.error || 'Could not publish announcement.', 'error');
    }
  };

  const togglePublish = async (item: any) => {
    await api.put(`/admin/news/${item.id}`, { isPublished: !item.isPublished });
    showToast('Updated', 'Visibility updated.', 'info');
    loadNews();
  };

  const deleteItem = async (id: number) => {
    await api.delete(`/admin/news/${id}`);
    showToast('Deleted', 'Announcement removed.', 'info');
    loadNews();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Bus News & Announcements</h1>
          <p className="text-sm text-slate-600 mt-1">
            Create, publish, unpublish, and remove official commuter bulletins.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
        >
          <Plus className="w-4 h-4" />
          <span>{showForm ? 'Close Editor' : 'New Announcement'}</span>
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleCreate} className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <input
              type="text"
              required
              placeholder="Headline Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="sm:col-span-2 px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
            />
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3.5 py-2 text-sm border border-slate-300 rounded-lg bg-white"
            >
              <option value="Announcement">Announcement</option>
              <option value="Route Change">Route Change</option>
              <option value="Service Interruption">Service Interruption</option>
              <option value="Holiday Schedule">Holiday Schedule</option>
              <option value="Important Notice">Important Notice</option>
            </select>
          </div>
          <input
            type="text"
            required
            placeholder="One-line summary"
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <textarea
            rows={4}
            required
            placeholder="Full bulletin details..."
            value={content}
            onChange={(e) => setContent(e.target.value)}
            className="w-full px-3.5 py-2 text-sm border border-slate-300 rounded-lg"
          />
          <button
            type="submit"
            className="px-5 py-2 text-xs font-semibold text-white bg-[#0B1F3A] hover:bg-slate-800 rounded-lg"
          >
            Publish Announcement
          </button>
        </form>
      )}

      {loading ? (
        <SkeletonRows rows={4} />
      ) : (
        <div className="space-y-3">
          {items.map((item) => (
            <div key={item.id} className="bg-white border border-slate-200 rounded-xl p-5 flex flex-wrap items-start justify-between gap-4">
              <div className="max-w-2xl">
                <div className="text-xs font-semibold text-[#0891B2]">
                  {item.category} · {new Date(item.publishedAt).toLocaleDateString('en-IN')}
                </div>
                <h2 className="text-base font-bold text-[#0B1F3A] mt-1">{item.title}</h2>
                <p className="text-sm text-slate-600 mt-1">{item.summary}</p>
              </div>
              <div className="flex items-center gap-2.5">
                <StatusIndicator status={item.isPublished ? 'Active' : 'Pending'} />
                <button
                  type="button"
                  onClick={() => togglePublish(item)}
                  className="px-3 py-1.5 text-xs font-semibold border border-slate-300 rounded-lg hover:bg-slate-50"
                >
                  {item.isPublished ? 'Unpublish' : 'Publish'}
                </button>
                <button
                  type="button"
                  onClick={() => deleteItem(item.id)}
                  aria-label="Delete announcement"
                  className="p-2 text-red-600 hover:bg-red-50 rounded-lg border border-red-200"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
