export const DAILY_NEWS_CATEGORIES = [
  'Bus & Transport News',
  'Tamil Nadu Politics',
  'India & World Politics',
  'Sports News',
  'Cinema & Entertainment News',
  'General News',
  'Technology & Science News',
] as const;

export type DailyNewsCategory = (typeof DAILY_NEWS_CATEGORIES)[number];

export interface DailyNewsArticleDTO {
  id: number;
  category: DailyNewsCategory | string;
  title: string;
  description: string;
  imageUrl: string | null;
  sourceName: string;
  articleUrl: string;
  publishedAt: string;
  fetchedAt: string;
  isTodayIst: boolean;
}

export interface DailyNewsSyncInfoDTO {
  lastRefreshAt: string | null;
  lastScheduledDateIst: string | null;
  nextScheduledRefreshAt: string;
  scheduleLabel: string;
  lastStatus: string;
  lastError: string | null;
  todayIstDate: string;
  totalArticles: number;
}

export interface DailyNewsApiResponse {
  articles: DailyNewsArticleDTO[];
  countsByCategory: Record<string, number>;
  totalCount: number;
  sync: DailyNewsSyncInfoDTO;
}
