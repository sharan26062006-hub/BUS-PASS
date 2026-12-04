import React, { useEffect, useState } from 'react';
import { Megaphone, Newspaper } from 'lucide-react';
import { api } from '../../lib/api.ts';
import { EmptyState, SkeletonRows } from '../../components/ui/CommonUI.tsx';
import DailyNewsFeed from '../../components/news/DailyNewsFeed.tsx';

const noticeCategories = [
  'All',
  'Announcement',
  'Route Change',
  'Service Interruption',
  'Holiday Schedule',
  'Important Notice',
];

export default function BusNewsPage() {
  const [activeTab, setActiveTab] = useState<'daily-news' | 'notices'>('daily-news');
  const [items, setItems] = useState<any[]>([]);
  const [loadingNotices, setLoadingNotices] = useState(true);
  const [noticeFilter, setNoticeFilter] = useState('All');

  useEffect(() => {
    api
      .get('/community/news')
      .then((res) => setItems(res.data.announcements || []))
      .catch(() => {})
      .finally(() => setLoadingNotices(false));
  }, []);

  const visibleNotices =
    noticeFilter === 'All' ? items : items.filter((item) => item.category === noticeFilter);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#0B1F3A]">Daily News &amp; Bus Notices</h1>
          <p className="text-sm text-slate-600 mt-1">
            Live daily news updates across 7 categories plus official TN bus service bulletins.
          </p>
        </div>

        <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setActiveTab('daily-news')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors ${
              activeTab === 'daily-news'
                ? 'bg-white text-[#0B1F3A] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Newspaper className="w-3.5 h-3.5 text-[#0891B2]" />
            <span>Daily News</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('notices')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-md transition-colors ${
              activeTab === 'notices'
                ? 'bg-white text-[#0B1F3A] shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5 text-[#1D4ED8]" />
            <span>Transit Notices ({items.length})</span>
          </button>
        </div>
      </div>

      {activeTab === 'daily-news' ? (
        <DailyNewsFeed compactHeader={true} />
      ) : (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5 p-1 bg-slate-200/70 rounded-lg w-fit">
            {noticeCategories.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setNoticeFilter(c)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                  noticeFilter === c
                    ? 'bg-white text-[#0B1F3A] shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {c}
              </button>
            ))}
          </div>

          {loadingNotices ? (
            <SkeletonRows rows={4} />
          ) : visibleNotices.length === 0 ? (
            <EmptyState
              title="No Announcements Found"
              description="There are currently no published transit announcements in this category."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {visibleNotices.map((news) => (
                <article
                  key={news.id}
                  className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs text-slate-500">
                      <Megaphone className="w-3.5 h-3.5 text-[#0891B2]" />
                      <span className="font-semibold text-[#0891B2]">{news.category}</span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">
                        {new Date(news.publishedAt).toLocaleDateString('en-IN', {
                          day: '2-digit',
                          month: 'short',
                          year: 'numeric',
                        })}
                      </span>
                    </div>
                    <h2 className="mt-2.5 text-lg font-bold text-[#0B1F3A]">{news.title}</h2>
                    <p className="mt-1.5 text-sm font-medium text-slate-700">{news.summary}</p>
                    <p className="mt-3 text-sm text-slate-600 leading-relaxed">{news.content}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
