import crypto from 'node:crypto';
import { and, desc, eq, gte, ilike, lt, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { dailyNewsArticles, dailyNewsSyncState } from '../../db/schema.ts';
import {
  DAILY_NEWS_CATEGORIES,
  type DailyNewsArticleDTO,
  type DailyNewsCategory,
  type DailyNewsSyncInfoDTO,
} from '../../data/newsCategories.ts';

const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const STANDARD_MAX_AGE_MS = 4 * DAY_MS; // 4 days max for high-volume categories
const TRANSPORT_MAX_AGE_MS = 7 * DAY_MS; // up to 7 days for specific Bus & Transport queries
const MANUAL_REFRESH_COOLDOWN_MS = 20 * 1000;
const SYNC_KEY = 'global';

interface RssSourceConfig {
  id: string;
  sourceName: string;
  url: string;
  category: DailyNewsCategory;
  keywordFilter?: RegExp;
  excludeFilter?: RegExp;
  maxItems?: number;
  maxAgeMs?: number;
}

const TRANSPORT_KEYWORDS =
  /\b(bus|buses|tnstc|mtc|setc|cmrl|metro rail|city bus|town bus|mofussil|bus stand|bus terminus|bus pass|public transport|electric bus|e-bus|commuter|highway|nhai|toll plaza|expressway|railway|vande bharat|suburban train|train service|flyover|road traffic|transport department|transport minister|fleet)\b/i;

const TN_POLITICS_KEYWORDS =
  /\b(stalin|dmk|aiadmk|edappadi|palaniswami|bjp|annamalai|seeman|ntk|vijay|tvk|pmk|mdmk|vck|congress|assembly|governor|ravi|chief minister|minister|election|mla|mp|cabinet|bill|secretariat|chennai|tamil nadu|corporation|civic|budget|scheme|policy|opposition|alliance|udhayanidhi|duraimurugan|panneerselvam)\b/i;

const TRUSTED_RSS_FEEDS: readonly RssSourceConfig[] = [
  // 1. Bus & Transport News
  {
    id: 'gnews-tn-bus',
    sourceName: 'Google News',
    url: 'https://news.google.com/rss/search?q=(Tamil+Nadu+bus+OR+TNSTC+OR+MTC+OR+SETC+OR+Coimbatore+bus+OR+Chennai+Metro+OR+public+transport)+when:7d&hl=en-IN&gl=IN&ceid=IN:en',
    category: 'Bus & Transport News',
    maxItems: 20,
    maxAgeMs: TRANSPORT_MAX_AGE_MS,
  },
  {
    id: 'gnews-india-bus-transport',
    sourceName: 'Google News',
    url: 'https://news.google.com/rss/search?q=(electric+bus+OR+city+bus+OR+state+transport+OR+metro+rail+India)+when:5d&hl=en-IN&gl=IN&ceid=IN:en',
    category: 'Bus & Transport News',
    maxItems: 15,
    maxAgeMs: TRANSPORT_MAX_AGE_MS,
  },
  {
    id: 'hindu-tn-transport',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/news/national/tamil-nadu/feeder/default.rss',
    category: 'Bus & Transport News',
    keywordFilter: TRANSPORT_KEYWORDS,
    maxItems: 25,
    maxAgeMs: TRANSPORT_MAX_AGE_MS,
  },
  {
    id: 'hindu-chennai-transport',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/news/cities/chennai/feeder/default.rss',
    category: 'Bus & Transport News',
    keywordFilter: TRANSPORT_KEYWORDS,
    maxItems: 25,
    maxAgeMs: TRANSPORT_MAX_AGE_MS,
  },
  {
    id: 'hindu-cbe-transport',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/news/cities/Coimbatore/feeder/default.rss',
    category: 'Bus & Transport News',
    keywordFilter: TRANSPORT_KEYWORDS,
    maxItems: 25,
    maxAgeMs: TRANSPORT_MAX_AGE_MS,
  },
  {
    id: 'ndtv-india-transport',
    sourceName: 'NDTV',
    url: 'https://feeds.feedburner.com/ndtvnews-india-news',
    category: 'Bus & Transport News',
    keywordFilter: TRANSPORT_KEYWORDS,
    maxItems: 15,
    maxAgeMs: TRANSPORT_MAX_AGE_MS,
  },

  // 2. Tamil Nadu Politics
  {
    id: 'gnews-tn-politics',
    sourceName: 'Google News',
    url: 'https://news.google.com/rss/search?q=(Tamil+Nadu+politics+OR+Stalin+OR+DMK+OR+AIADMK+OR+Tamil+Nadu+Assembly+OR+EPS)+when:3d&hl=en-IN&gl=IN&ceid=IN:en',
    category: 'Tamil Nadu Politics',
    maxItems: 22,
  },
  {
    id: 'hindu-tn-politics',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/news/national/tamil-nadu/feeder/default.rss',
    category: 'Tamil Nadu Politics',
    keywordFilter: TN_POLITICS_KEYWORDS,
    excludeFilter: TRANSPORT_KEYWORDS,
    maxItems: 30,
  },
  {
    id: 'ndtv-south-tn-politics',
    sourceName: 'NDTV',
    url: 'https://feeds.feedburner.com/ndtvnews-south',
    category: 'Tamil Nadu Politics',
    keywordFilter: /\b(tamil nadu|chennai|coimbatore|madurai|dmk|aiadmk|stalin|tvk|vijay|governor)\b/i,
    maxItems: 15,
  },

  // 3. India & World Politics
  {
    id: 'hindu-national',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/news/national/feeder/default.rss',
    category: 'India & World Politics',
    maxItems: 18,
  },
  {
    id: 'hindu-international',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/news/international/feeder/default.rss',
    category: 'India & World Politics',
    maxItems: 18,
  },
  {
    id: 'ndtv-india',
    sourceName: 'NDTV',
    url: 'https://feeds.feedburner.com/ndtvnews-india-news',
    category: 'India & World Politics',
    maxItems: 14,
  },
  {
    id: 'ndtv-world',
    sourceName: 'NDTV',
    url: 'https://feeds.feedburner.com/ndtvnews-world-news',
    category: 'India & World Politics',
    maxItems: 14,
  },
  {
    id: 'bbc-world',
    sourceName: 'BBC News',
    url: 'https://feeds.bbci.co.uk/news/world/rss.xml',
    category: 'India & World Politics',
    maxItems: 14,
  },
  {
    id: 'bbc-india',
    sourceName: 'BBC News',
    url: 'https://feeds.bbci.co.uk/news/world/asia/india/rss.xml',
    category: 'India & World Politics',
    maxItems: 12,
  },

  // 4. Sports News
  {
    id: 'hindu-sport',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/sport/feeder/default.rss',
    category: 'Sports News',
    maxItems: 22,
  },
  {
    id: 'ndtv-sports',
    sourceName: 'NDTV Sports',
    url: 'https://feeds.feedburner.com/ndtvsports-latest',
    category: 'Sports News',
    maxItems: 16,
  },
  {
    id: 'toi-sports',
    sourceName: 'Times of India',
    url: 'https://timesofindia.indiatimes.com/rssfeeds/4719148.cms',
    category: 'Sports News',
    maxItems: 14,
  },
  {
    id: 'bbc-sport',
    sourceName: 'BBC Sport',
    url: 'https://feeds.bbci.co.uk/sport/rss.xml',
    category: 'Sports News',
    maxItems: 14,
  },

  // 5. Cinema & Entertainment News
  {
    id: 'hindu-entertainment',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/entertainment/feeder/default.rss',
    category: 'Cinema & Entertainment News',
    maxItems: 20,
  },
  {
    id: 'ndtv-movies',
    sourceName: 'NDTV Movies',
    url: 'https://feeds.feedburner.com/ndtvmovies-latest',
    category: 'Cinema & Entertainment News',
    maxItems: 20,
  },
  {
    id: 'toi-entertainment',
    sourceName: 'Times of India',
    url: 'https://timesofindia.indiatimes.com/rssfeeds/1081479906.cms',
    category: 'Cinema & Entertainment News',
    maxItems: 14,
  },
  {
    id: 'bbc-entertainment',
    sourceName: 'BBC News',
    url: 'https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml',
    category: 'Cinema & Entertainment News',
    maxItems: 12,
  },

  // 6. General News
  {
    id: 'ndtv-top',
    sourceName: 'NDTV',
    url: 'https://feeds.feedburner.com/ndtvnews-top-stories',
    category: 'General News',
    maxItems: 18,
  },
  {
    id: 'toi-top',
    sourceName: 'Times of India',
    url: 'https://timesofindia.indiatimes.com/rssfeedstopstories.cms',
    category: 'General News',
    maxItems: 16,
  },
  {
    id: 'hindu-chennai',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/news/cities/chennai/feeder/default.rss',
    category: 'General News',
    excludeFilter: TRANSPORT_KEYWORDS,
    maxItems: 16,
  },
  {
    id: 'hindu-coimbatore',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/news/cities/Coimbatore/feeder/default.rss',
    category: 'General News',
    excludeFilter: TRANSPORT_KEYWORDS,
    maxItems: 16,
  },
  {
    id: 'hindu-business',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/business/feeder/default.rss',
    category: 'General News',
    maxItems: 12,
  },

  // 7. Technology & Science News
  {
    id: 'hindu-scitech',
    sourceName: 'The Hindu',
    url: 'https://www.thehindu.com/sci-tech/feeder/default.rss',
    category: 'Technology & Science News',
    maxItems: 22,
  },
  {
    id: 'ndtv-gadgets360',
    sourceName: 'Gadgets 360',
    url: 'https://feeds.feedburner.com/gadgets360-latest',
    category: 'Technology & Science News',
    maxItems: 20,
  },
  {
    id: 'bbc-tech',
    sourceName: 'BBC News',
    url: 'https://feeds.bbci.co.uk/news/technology/rss.xml',
    category: 'Technology & Science News',
    maxItems: 14,
  },
  {
    id: 'bbc-science',
    sourceName: 'BBC News',
    url: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml',
    category: 'Technology & Science News',
    maxItems: 14,
  },
];

let schedulerTimer: NodeJS.Timeout | null = null;
let inFlightRefresh: Promise<DailyNewsSyncInfoDTO> | null = null;

export function getIstDateString(date: Date = new Date()): string {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const day = String(ist.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function getIstMinutesSinceMidnight(date: Date = new Date()): number {
  const ist = new Date(date.getTime() + IST_OFFSET_MS);
  return ist.getUTCHours() * 60 + ist.getUTCMinutes();
}

export function getNextSixAmIst(fromDate: Date = new Date()): Date {
  const ist = new Date(fromDate.getTime() + IST_OFFSET_MS);
  const targetIst = Date.UTC(
    ist.getUTCFullYear(),
    ist.getUTCMonth(),
    ist.getUTCDate(),
    6,
    0,
    0,
    0
  );
  let targetUtcMs = targetIst - IST_OFFSET_MS;
  if (targetUtcMs <= fromDate.getTime() + 1000) {
    targetUtcMs += DAY_MS;
  }
  return new Date(targetUtcMs);
}

function decodeHtmlEntities(input: string): string {
  if (!input) return '';
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&#x0*27;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&rsquo;|&lsquo;/gi, "'")
    .replace(/&ldquo;|&rdquo;/gi, '"')
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&hellip;/gi, '...')
    .replace(/&#(\d+);/g, (_m, dec) => {
      const code = Number(dec);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    })
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
      const code = parseInt(hex, 16);
      return Number.isFinite(code) && code > 0 && code < 0x10ffff
        ? String.fromCodePoint(code)
        : '';
    });
}

function stripHtmlToPlainText(raw: string): string {
  if (!raw) return '';
  const decoded = decodeHtmlEntities(raw);
  return decoded
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function sanitizeExternalHttpUrl(rawUrl?: string | null): string | null {
  const trimmed = decodeHtmlEntities(String(rawUrl || '')).trim();
  if (!trimmed) return null;
  const candidate = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }
    if (!parsed.hostname || parsed.hostname === 'localhost') {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function isBlockedImageUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.includes('1x1') ||
    lower.includes('spacer') ||
    lower.includes('doubleclick') ||
    lower.includes('pixel') ||
    lower.includes('feedburner.com/~')
  );
}

function extractXmlTag(block: string, tagName: string): string {
  const escaped = tagName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = block.match(new RegExp(`<${escaped}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${escaped}>`, 'i'));
  return match ? match[1].trim() : '';
}

function extractXmlAttribute(tagHtml: string, attrName: string): string | null {
  const escaped = attrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = tagHtml.match(new RegExp(`${escaped}\\s*=\\s*["']([^"']+)["']`, 'i'));
  return match ? match[1] : null;
}

function extractImageUrlFromItem(itemXml: string, rawDescription: string): string | null {
  const mediaTags = itemXml.match(/<(?:media:content|media:thumbnail|enclosure)\b[^>]*>/gi) || [];
  for (const tag of mediaTags) {
    const rawUrl = extractXmlAttribute(tag, 'url');
    const typeAttr = extractXmlAttribute(tag, 'type') || '';
    const mediumAttr = extractXmlAttribute(tag, 'medium') || '';
    if (!rawUrl) continue;
    const isImageTag =
      !typeAttr ||
      typeAttr.toLowerCase().startsWith('image/') ||
      mediumAttr.toLowerCase() === 'image' ||
      /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(rawUrl) ||
      /\/photo\/|thgim\.com|ndtvimg\.com|bbci\.co\.uk|indiatimes\.com/i.test(rawUrl);
    if (!isImageTag) continue;
    const clean = sanitizeExternalHttpUrl(rawUrl);
    if (clean && !isBlockedImageUrl(clean)) {
      return clean;
    }
  }

  const decodedDesc = decodeHtmlEntities(rawDescription);
  const imgMatch = decodedDesc.match(/<img\b[^>]*\bsrc\s*=\s*["']([^"']+)["'][^>]*>/i);
  if (imgMatch) {
    const clean = sanitizeExternalHttpUrl(imgMatch[1]);
    if (clean && !isBlockedImageUrl(clean)) {
      return clean;
    }
  }

  return null;
}

function normalizeTitleKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function computeDedupeKey(title: string, articleUrl: string): string {
  const normTitle = normalizeTitleKey(title);
  let canonicalUrl = articleUrl;
  try {
    const parsed = new URL(articleUrl);
    canonicalUrl = `${parsed.origin}${parsed.pathname.replace(/\/+$/, '')}`.toLowerCase();
  } catch {
    canonicalUrl = articleUrl.toLowerCase();
  }
  const basis = normTitle.length >= 12 ? normTitle : canonicalUrl;
  return crypto.createHash('sha256').update(basis).digest('hex');
}

function truncateDescription(text: string, maxLen = 220): string {
  if (!text) return '';
  if (text.length <= maxLen) return text;
  const sliced = text.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  return `${(lastSpace > 120 ? sliced.slice(0, lastSpace) : sliced).trim()}...`;
}

interface ParsedCandidateArticle {
  dedupeKey: string;
  category: DailyNewsCategory;
  title: string;
  description: string;
  imageUrl: string | null;
  sourceName: string;
  articleUrl: string;
  publishedAt: Date;
}

function parseRssFeed(xml: string, config: RssSourceConfig, nowMs: number): ParsedCandidateArticle[] {
  const itemMatches = xml.match(/<item\b[\s\S]*?<\/item>/gi) || [];
  const results: ParsedCandidateArticle[] = [];
  const maxAgeMs = config.maxAgeMs ?? STANDARD_MAX_AGE_MS;
  const maxItems = config.maxItems ?? 20;

  for (const itemXml of itemMatches) {
    const rawTitle = extractXmlTag(itemXml, 'title');
    const rawLink = extractXmlTag(itemXml, 'link');
    const rawDesc =
      extractXmlTag(itemXml, 'description') || extractXmlTag(itemXml, 'content:encoded');
    const rawPubDate =
      extractXmlTag(itemXml, 'pubDate') ||
      extractXmlTag(itemXml, 'dc:date') ||
      extractXmlTag(itemXml, 'updated');
    const rawSourceTag = extractXmlTag(itemXml, 'source');

    const articleUrl = sanitizeExternalHttpUrl(rawLink);
    if (!articleUrl) continue;

    let sourceName = stripHtmlToPlainText(rawSourceTag) || config.sourceName;
    let title = stripHtmlToPlainText(rawTitle);
    if (!title || title.length < 8) continue;

    // Google News appends " - Publisher Name" at the end of <title>
    if (config.sourceName === 'Google News' && sourceName && sourceName !== 'Google News') {
      const suffix = ` - ${sourceName}`;
      if (title.endsWith(suffix)) {
        title = title.slice(0, -suffix.length).trim();
      }
    }

    const publishedAt = rawPubDate ? new Date(stripHtmlToPlainText(rawPubDate)) : null;
    if (!publishedAt || Number.isNaN(publishedAt.getTime())) continue;

    const pubMs = publishedAt.getTime();
    // Reject future-glitched timestamps (>2h ahead) or stale articles
    if (pubMs > nowMs + 2 * 60 * 60 * 1000) continue;
    if (nowMs - pubMs > maxAgeMs) continue;

    let description = stripHtmlToPlainText(rawDesc);
    if (description) {
      // Remove trailing publisher tag from Google News descriptions if it repeats the headline
      const titleNorm = normalizeTitleKey(title);
      const descWithoutSource = description
        .replace(new RegExp(`\\s*${sourceName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'i'), '')
        .trim();
      const descNorm = normalizeTitleKey(descWithoutSource);
      if (!descNorm || descNorm === titleNorm || titleNorm.includes(descNorm)) {
        description = '';
      } else {
        description = truncateDescription(description);
      }
    }

    const combinedText = `${title} ${description}`;
    if (config.keywordFilter && !config.keywordFilter.test(combinedText)) continue;
    if (config.excludeFilter && config.excludeFilter.test(combinedText)) continue;

    const imageUrl = extractImageUrlFromItem(itemXml, rawDesc);

    results.push({
      dedupeKey: computeDedupeKey(title, articleUrl),
      category: config.category,
      title,
      description,
      imageUrl,
      sourceName,
      articleUrl,
      publishedAt,
    });

    if (results.length >= maxItems) break;
  }

  return results;
}

async function fetchSingleFeed(config: RssSourceConfig, nowMs: number): Promise<ParsedCandidateArticle[]> {
  try {
    const res = await fetch(config.url, {
      headers: {
        'User-Agent': 'TNDigitalPassNewsBot/1.0 (+https://tn-digital-pass.ai.studio)',
        Accept: 'application/rss+xml, application/xml, text/xml, */*',
      },
      signal: AbortSignal.timeout(9000),
    });
    if (!res.ok) {
      return [];
    }
    const xml = await res.text();
    if (!xml || !xml.includes('<item')) {
      return [];
    }
    return parseRssFeed(xml, config, nowMs);
  } catch {
    return [];
  }
}

async function upsertSyncState(patch: {
  lastRefreshAt?: Date | null;
  lastScheduledDateIst?: string | null;
  lastStatus: string;
  lastError?: string | null;
  articleCount: number;
}) {
  const existing = await db
    .select()
    .from(dailyNewsSyncState)
    .where(eq(dailyNewsSyncState.syncKey, SYNC_KEY))
    .limit(1);

  if (existing.length === 0) {
    await db.insert(dailyNewsSyncState).values({
      syncKey: SYNC_KEY,
      lastRefreshAt: patch.lastRefreshAt ?? new Date(),
      lastScheduledDateIst: patch.lastScheduledDateIst ?? null,
      lastStatus: patch.lastStatus,
      lastError: patch.lastError ?? null,
      articleCount: patch.articleCount,
      updatedAt: new Date(),
    });
  } else {
    await db
      .update(dailyNewsSyncState)
      .set({
        ...(patch.lastRefreshAt !== undefined ? { lastRefreshAt: patch.lastRefreshAt } : {}),
        ...(patch.lastScheduledDateIst !== undefined
          ? { lastScheduledDateIst: patch.lastScheduledDateIst }
          : {}),
        lastStatus: patch.lastStatus,
        lastError: patch.lastError ?? null,
        articleCount: patch.articleCount,
        updatedAt: new Date(),
      })
      .where(eq(dailyNewsSyncState.syncKey, SYNC_KEY));
  }
}

export async function getDailyNewsSyncInfo(): Promise<DailyNewsSyncInfoDTO> {
  const rows = await db
    .select()
    .from(dailyNewsSyncState)
    .where(eq(dailyNewsSyncState.syncKey, SYNC_KEY))
    .limit(1);
  const state = rows[0];
  const now = new Date();
  const countRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(dailyNewsArticles);

  return {
    lastRefreshAt: state?.lastRefreshAt ? state.lastRefreshAt.toISOString() : null,
    lastScheduledDateIst: state?.lastScheduledDateIst || null,
    nextScheduledRefreshAt: getNextSixAmIst(now).toISOString(),
    scheduleLabel: 'Daily at 6:00 AM IST',
    lastStatus: state?.lastStatus || 'idle',
    lastError: state?.lastError || null,
    todayIstDate: getIstDateString(now),
    totalArticles: countRows[0]?.count ?? 0,
  };
}

export async function refreshDailyNews(
  trigger: 'startup' | 'scheduled_6am_ist' | 'manual' = 'manual'
): Promise<DailyNewsSyncInfoDTO> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  if (trigger === 'manual') {
    const syncRows = await db
      .select()
      .from(dailyNewsSyncState)
      .where(eq(dailyNewsSyncState.syncKey, SYNC_KEY))
      .limit(1);
    const lastRefresh = syncRows[0]?.lastRefreshAt;
    if (
      lastRefresh &&
      Date.now() - lastRefresh.getTime() < MANUAL_REFRESH_COOLDOWN_MS &&
      (syncRows[0]?.articleCount ?? 0) > 0
    ) {
      return getDailyNewsSyncInfo();
    }
  }

  inFlightRefresh = (async () => {
    const now = new Date();
    const nowMs = now.getTime();
    const todayIst = getIstDateString(now);

    try {
      const feedResults = await Promise.all(
        TRUSTED_RSS_FEEDS.map((cfg) => fetchSingleFeed(cfg, nowMs))
      );

      // Combine & deduplicate (preferring items with images & richer descriptions,
      // and prioritizing specialized categories over General News on collisions)
      const categoryPriority = new Map<DailyNewsCategory, number>([
        ['Bus & Transport News', 7],
        ['Tamil Nadu Politics', 6],
        ['Technology & Science News', 5],
        ['Sports News', 4],
        ['Cinema & Entertainment News', 3],
        ['India & World Politics', 2],
        ['General News', 1],
      ]);

      const deduped = new Map<string, ParsedCandidateArticle>();
      for (const batch of feedResults) {
        for (const item of batch) {
          const existing = deduped.get(item.dedupeKey);
          if (!existing) {
            deduped.set(item.dedupeKey, item);
            continue;
          }
          const existingScore =
            (categoryPriority.get(existing.category) || 0) * 10 +
            (existing.imageUrl ? 3 : 0) +
            (existing.description ? 2 : 0);
          const candidateScore =
            (categoryPriority.get(item.category) || 0) * 10 +
            (item.imageUrl ? 3 : 0) +
            (item.description ? 2 : 0);
          if (candidateScore > existingScore) {
            deduped.set(item.dedupeKey, item);
          }
        }
      }

      const uniqueArticles = Array.from(deduped.values()).sort(
        (a, b) => b.publishedAt.getTime() - a.publishedAt.getTime()
      );

      if (uniqueArticles.length === 0) {
        const currentCountRows = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(dailyNewsArticles);
        const existingCount = currentCountRows[0]?.count ?? 0;
        await upsertSyncState({
          lastStatus: existingCount > 0 ? 'partial_cached' : 'error',
          lastError: 'Live news sources were temporarily unreachable.',
          articleCount: existingCount,
        });
        return getDailyNewsSyncInfo();
      }

      // Prune outdated news older than 7 days
      const pruneCutoff = new Date(nowMs - TRANSPORT_MAX_AGE_MS);
      await db.delete(dailyNewsArticles).where(lt(dailyNewsArticles.publishedAt, pruneCutoff));

      // Upsert fresh articles into PostgreSQL
      for (const art of uniqueArticles) {
        await db
          .insert(dailyNewsArticles)
          .values({
            dedupeKey: art.dedupeKey,
            category: art.category,
            title: art.title,
            description: art.description,
            imageUrl: art.imageUrl,
            sourceName: art.sourceName,
            articleUrl: art.articleUrl,
            publishedAt: art.publishedAt,
            fetchedAt: now,
          })
          .onConflictDoUpdate({
            target: dailyNewsArticles.dedupeKey,
            set: {
              category: art.category,
              title: art.title,
              description: art.description,
              imageUrl: art.imageUrl,
              sourceName: art.sourceName,
              articleUrl: art.articleUrl,
              publishedAt: art.publishedAt,
              fetchedAt: now,
            },
          });
      }

      const countRows = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(dailyNewsArticles);

      const shouldMarkScheduledDate =
        trigger === 'scheduled_6am_ist' || getIstMinutesSinceMidnight(now) >= 360;

      await upsertSyncState({
        lastRefreshAt: now,
        ...(shouldMarkScheduledDate ? { lastScheduledDateIst: todayIst } : {}),
        lastStatus: 'ok',
        lastError: null,
        articleCount: countRows[0]?.count ?? uniqueArticles.length,
      });

      return getDailyNewsSyncInfo();
    } catch (err: any) {
      console.error('[DailyNews] Refresh error:', err);
      const countRows = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(dailyNewsArticles);
      await upsertSyncState({
        lastStatus: 'error',
        lastError: 'Failed to refresh live news feeds.',
        articleCount: countRows[0]?.count ?? 0,
      });
      return getDailyNewsSyncInfo();
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export async function ensureFreshDailyNewsIfNeeded(): Promise<void> {
  const now = new Date();
  const todayIst = getIstDateString(now);
  const pastSixAmIst = getIstMinutesSinceMidnight(now) >= 360;

  const [syncRows, countRows] = await Promise.all([
    db.select().from(dailyNewsSyncState).where(eq(dailyNewsSyncState.syncKey, SYNC_KEY)).limit(1),
    db.select({ count: sql<number>`count(*)::int` }).from(dailyNewsArticles),
  ]);

  const totalCount = countRows[0]?.count ?? 0;
  const sync = syncRows[0];

  if (totalCount === 0 || !sync?.lastRefreshAt) {
    await refreshDailyNews('startup');
    return;
  }

  // If today's 6:00 AM IST has already passed and we haven't synced for today's 6 AM IST schedule yet
  if (pastSixAmIst && sync.lastScheduledDateIst !== todayIst) {
    await refreshDailyNews('scheduled_6am_ist');
    return;
  }

  // Also ensure the database cache isn't older than 12 hours
  if (now.getTime() - sync.lastRefreshAt.getTime() > 12 * 60 * 60 * 1000) {
    await refreshDailyNews('startup');
  }
}

export async function getDailyNews(options: {
  category?: string;
  q?: string;
  limit?: number;
}): Promise<{
  articles: DailyNewsArticleDTO[];
  countsByCategory: Record<string, number>;
  totalCount: number;
  sync: DailyNewsSyncInfoDTO;
}> {
  await ensureFreshDailyNewsIfNeeded();

  const now = new Date();
  const todayIst = getIstDateString(now);
  const maxStandardCutoff = new Date(now.getTime() - TRANSPORT_MAX_AGE_MS);

  const conditions = [gte(dailyNewsArticles.publishedAt, maxStandardCutoff)];
  const trimmedCategory = (options.category || '').trim();
  const isAllCategory = !trimmedCategory || trimmedCategory === 'All';

  if (
    !isAllCategory &&
    DAILY_NEWS_CATEGORIES.includes(trimmedCategory as DailyNewsCategory)
  ) {
    conditions.push(eq(dailyNewsArticles.category, trimmedCategory));
  }

  const keyword = (options.q || '').trim();
  if (keyword) {
    const pattern = `%${keyword}%`;
    conditions.push(
      or(
        ilike(dailyNewsArticles.title, pattern),
        ilike(dailyNewsArticles.description, pattern),
        ilike(dailyNewsArticles.sourceName, pattern)
      )!
    );
  }

  const limit = Math.min(Math.max(Number(options.limit) || 120, 1), 200);

  const [rows, categoryCountRows, sync] = await Promise.all([
    db
      .select()
      .from(dailyNewsArticles)
      .where(and(...conditions))
      .orderBy(desc(dailyNewsArticles.publishedAt))
      .limit(limit),
    db
      .select({
        category: dailyNewsArticles.category,
        count: sql<number>`count(*)::int`,
      })
      .from(dailyNewsArticles)
      .where(gte(dailyNewsArticles.publishedAt, maxStandardCutoff))
      .groupBy(dailyNewsArticles.category),
    getDailyNewsSyncInfo(),
  ]);

  const countsByCategory: Record<string, number> = {};
  for (const cat of DAILY_NEWS_CATEGORIES) {
    countsByCategory[cat] = 0;
  }
  let totalCount = 0;
  for (const r of categoryCountRows) {
    countsByCategory[r.category] = r.count;
    totalCount += r.count;
  }
  countsByCategory['All'] = totalCount;

  const articles: DailyNewsArticleDTO[] = rows.map((row) => ({
    id: row.id,
    category: row.category,
    title: row.title,
    description: row.description,
    imageUrl: sanitizeExternalHttpUrl(row.imageUrl),
    sourceName: row.sourceName,
    articleUrl: sanitizeExternalHttpUrl(row.articleUrl) || '#',
    publishedAt: row.publishedAt.toISOString(),
    fetchedAt: row.fetchedAt.toISOString(),
    isTodayIst: getIstDateString(row.publishedAt) === todayIst,
  }));

  return {
    articles,
    countsByCategory,
    totalCount,
    sync,
  };
}

function scheduleNextSixAmIstRun() {
  if (schedulerTimer) {
    clearTimeout(schedulerTimer);
    schedulerTimer = null;
  }

  const now = new Date();
  const nextRun = getNextSixAmIst(now);
  const delayMs = Math.max(1000, nextRun.getTime() - now.getTime());

  // Cap single setTimeout delay under 2^31 - 1 (~24.8 days), always safe for 24h
  schedulerTimer = setTimeout(async () => {
    try {
      await refreshDailyNews('scheduled_6am_ist');
    } catch (err) {
      console.error('[DailyNews] Scheduled 6:00 AM IST refresh failed:', err);
    } finally {
      scheduleNextSixAmIstRun();
    }
  }, delayMs);

  schedulerTimer.unref?.();
}

export function initDailyNewsScheduler() {
  // Run catch-up / startup sync asynchronously so HTTP server listens immediately
  void ensureFreshDailyNewsIfNeeded().catch((err) => {
    console.error('[DailyNews] Initial news sync failed:', err);
  });
  scheduleNextSixAmIstRun();
}
