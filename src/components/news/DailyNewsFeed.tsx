import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Clock,
  ExternalLink,
  Newspaper,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { api } from '../../lib/api.ts';
import { isNativePlatform, openExternalUrlInAppBrowser } from '../../lib/platform.ts';
import {
  DAILY_NEWS_CATEGORIES,
  type DailyNewsApiResponse,
  type DailyNewsArticleDTO,
  type DailyNewsSyncInfoDTO,
} from '../../data/newsCategories.ts';
import { EmptyState } from '../ui/CommonUI.tsx';

function formatIstDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Recent';
  return (
    d.toLocaleString('en-IN', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
      timeZone: 'Asia/Kolkata',
    }) + ' IST'
  );
}

function getSafeExternalUrl(raw?: string | null): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function NewsArticleCard({ article }: { article: DailyNewsArticleDTO }) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeImageUrl = !imgFailed ? getSafeExternalUrl(article.imageUrl) : null;
  const safeArticleUrl = getSafeExternalUrl(article.articleUrl);

  return (
    <article
      data-testid="daily-news-card"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between shadow-sm hover:border-slate-300 transition-colors"
    >
      <div>
        {safeImageUrl && (
          <div className="aspect-[16/9] w-full bg-slate-100 border-b border-slate-200 overflow-hidden">
            <img
              src={safeImageUrl}
              alt={article.title}
              loading="lazy"
              referrerPolicy="no-referrer"
              onError={() => setImgFailed(true)}
              className="w-full h-full object-cover"
            />
          </div>
        )}

        <div className="p-5 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="font-semibold text-[#0891B2]">{article.category}</span>
            <span className="font-semibold text-slate-700 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded">
              {article.sourceName}
            </span>
          </div>

          <h2 className="text-base font-bold text-[#0B1F3A] leading-snug line-clamp-3">
            {article.title}
          </h2>

          {article.description && (
            <p className="text-xs sm:text-sm text-slate-600 leading-relaxed line-clamp-3">
              {article.description}
            </p>
          )}
        </div>
      </div>

      <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-500 tabular-nums">
          <Clock className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span>
            {article.isTodayIst ? (
              <span className="font-semibold text-emerald-700 mr-1">Today ·</span>
            ) : null}
            {formatIstDateTime(article.publishedAt)}
          </span>
        </div>

        {safeArticleUrl ? (
          <a
            href={safeArticleUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => {
              if (isNativePlatform()) {
                e.preventDefault();
                void openExternalUrlInAppBrowser(safeArticleUrl);
              }
            }}
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#1D4ED8] hover:underline whitespace-nowrap"
          >
            <span>Read Full News</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </a>
        ) : (
          <span className="text-xs text-slate-400">Source Link Unavailable</span>
        )}
      </div>
    </article>
  );
}

export default function DailyNewsFeed({ compactHeader = false }: { compactHeader?: boolean }) {
  const [articles, setArticles] = useState<DailyNewsArticleDTO[]>([]);
  const [countsByCategory, setCountsByCategory] = useState<Record<string, number>>({});
  const [sync, setSync] = useState<DailyNewsSyncInfoDTO | null>(null);
  const [selectedCategory, setSelectedCategory] = useState<string>('All');
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchNews = useCallback(async (category: string, q: string) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.get<DailyNewsApiResponse>('/daily-news', {
        params: {
          category,
          ...(q ? { q } : {}),
          limit: 120,
        },
      });
      setArticles(res.data.articles || []);
      setCountsByCategory(res.data.countsByCategory || {});
      setSync(res.data.sync || null);
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.error ||
          'Unable to fetch latest daily news right now. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchNews(selectedCategory, debouncedQuery);
  }, [selectedCategory, debouncedQuery, fetchNews]);

  const handleManualRefresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    setErrorMsg(null);
    try {
      const res = await api.post<DailyNewsApiResponse>('/daily-news/refresh', {
        category: selectedCategory,
        q: debouncedQuery,
      });
      setArticles(res.data.articles || []);
      setCountsByCategory(res.data.countsByCategory || {});
      setSync(res.data.sync || null);
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.error ||
          'Could not refresh live news feeds right now. Showing available news.'
      );
    } finally {
      setRefreshing(false);
    }
  };

  const categoryTabs = useMemo(
    () => ['All', ...DAILY_NEWS_CATEGORIES],
    []
  );

  return (
    <div className="space-y-5">
      {/* Header & Auto-Schedule Status + Refresh Action */}
      <div className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Newspaper className="w-5 h-5 text-[#0891B2]" />
            {compactHeader ? (
              <h2 className="text-lg font-bold text-[#0B1F3A]">Daily News Headlines</h2>
            ) : (
              <h1 className="text-2xl font-bold text-[#0B1F3A]">Daily News</h1>
            )}
          </div>
          <p className="text-xs sm:text-sm text-slate-600">
            Live news aggregated from verified news outlets across Tamil Nadu, India, World, Sports, Cinema, and Tech.
          </p>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-500 pt-0.5 tabular-nums">
            <span>Auto-refresh: Daily at 6:00 AM IST</span>
            {sync?.lastRefreshAt && (
              <span>Last updated: {formatIstDateTime(sync.lastRefreshAt)}</span>
            )}
            {sync?.nextScheduledRefreshAt && (
              <span>Next 6:00 AM IST update: {formatIstDateTime(sync.nextScheduledRefreshAt)}</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg transition-colors disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>{refreshing ? 'Refreshing News...' : 'Refresh News'}</span>
          </button>
        </div>
      </div>

      {/* Search Bar & Category Filter Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-xl">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              id="daily-news-search"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search news by keyword, headline, or source..."
              className="w-full pl-9 pr-9 py-2.5 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-[#1D4ED8]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                aria-label="Clear news search"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-700 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          <div className="text-xs text-slate-500 tabular-nums shrink-0">
            Showing <span className="font-semibold text-[#0B1F3A]">{articles.length}</span>{' '}
            {articles.length === 1 ? 'article' : 'articles'} · Sorted by latest first
          </div>
        </div>

        <div
          role="tablist"
          aria-label="News categories"
          className="flex flex-wrap gap-1.5 pt-1 border-t border-slate-100"
        >
          {categoryTabs.map((cat) => {
            const active = selectedCategory === cat;
            const count = countsByCategory[cat];
            return (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedCategory(cat)}
                className={`px-3 py-2 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-[#0B1F3A] text-white border-[#0B1F3A]'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-[#0B1F3A]'
                }`}
              >
                <span>{cat === 'All' ? 'All News' : cat}</span>
                {typeof count === 'number' && (
                  <span
                    className={`ml-1.5 font-mono text-[11px] tabular-nums ${
                      active ? 'text-cyan-300' : 'text-slate-500'
                    }`}
                  >
                    ({count})
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* API Error Notice */}
      {errorMsg && (
        <div
          role="alert"
          className="bg-red-50 border border-red-200 rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-red-900"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => void fetchNews(selectedCategory, debouncedQuery)}
            className="px-3 py-1.5 text-xs font-semibold text-white bg-red-600 hover:bg-red-700 rounded-lg shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* Loading / Empty / News Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="bg-white border border-slate-200 rounded-xl overflow-hidden animate-pulse"
            >
              <div className="aspect-[16/9] bg-slate-200" />
              <div className="p-5 space-y-3">
                <div className="h-3 w-1/2 bg-slate-200 rounded" />
                <div className="h-4 w-full bg-slate-200 rounded" />
                <div className="h-4 w-5/6 bg-slate-200 rounded" />
                <div className="h-3 w-full bg-slate-100 rounded" />
              </div>
            </div>
          ))}
        </div>
      ) : articles.length === 0 ? (
        <EmptyState
          title="No News Articles Found"
          description={
            debouncedQuery
              ? `No recent articles matched "${debouncedQuery}" in ${
                  selectedCategory === 'All' ? 'any category' : selectedCategory
                }.`
              : `No recent articles are currently available in ${
                  selectedCategory === 'All' ? 'the news feed' : selectedCategory
                }.`
          }
          actionLabel={
            debouncedQuery || selectedCategory !== 'All'
              ? 'Reset Filters'
              : 'Refresh News'
          }
          onAction={() => {
            if (debouncedQuery || selectedCategory !== 'All') {
              setSearchInput('');
              setDebouncedQuery('');
              setSelectedCategory('All');
            } else {
              void handleManualRefresh();
            }
          }}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {articles.map((article) => (
            <NewsArticleCard key={article.id} article={article} />
          ))}
        </div>
      )}
    </div>
  );
}
