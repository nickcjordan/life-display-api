import { NewsArticle, NewsResponse } from '../models/news';
import { NEWS_SOURCES, NewsSource } from '../config/news-sources';
import { parseFeed } from '../utils/feed-parser';
import { toDisplayText, truncateAtWord } from '../utils/display-text';
import { logger } from '../utils/logger';

const NEWS_MAX_ARTICLES = 8;
const DESCRIPTION_MAX_LENGTH = 260;
const FEED_TIMEOUT_MS = 6000;
/** Stories older than this are left out, so a quiet outlet does not show last week's news. */
const MAX_STORY_AGE_MS = 72 * 60 * 60 * 1000;
/** How long a fetched set of headlines is reused while the Lambda stays warm. */
const CACHE_TTL_MS = 10 * 60 * 1000;

export class NewsService {
  private cached: { articles: NewsArticle[]; fetchedAt: number } | null = null;

  /**
   * Returns the leading stories of the outlets in config/news-sources.ts,
   * taken in turn: the first story of each outlet, then the second of each,
   * and so on.
   *
   * An outlet that cannot be reached is left out. If none can be reached,
   * the last set fetched is returned if there is one; otherwise this throws.
   */
  async getNewsData(now: Date = new Date()): Promise<NewsResponse> {
    if (this.cached && now.getTime() - this.cached.fetchedAt < CACHE_TTL_MS) {
      return this.respond(this.cached.articles, now);
    }

    const results = await Promise.allSettled(NEWS_SOURCES.map((source) => this.fetchSource(source, now)));

    const perSource: NewsArticle[][] = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        perSource.push(result.value);
      } else {
        logger.warn('News source unavailable', {
          source: NEWS_SOURCES[index].name,
          reason: String(result.reason),
        });
      }
    });

    if (perSource.length === 0) {
      if (this.cached) {
        logger.warn('No news source reachable; returning the last headlines fetched');
        return this.respond(this.cached.articles, now);
      }
      throw new Error('No news source could be reached');
    }

    const articles = this.takeInTurn(perSource);
    this.cached = { articles, fetchedAt: now.getTime() };

    logger.info('News fetched', {
      sourcesReached: perSource.length,
      sourcesConfigured: NEWS_SOURCES.length,
      articles: articles.length,
    });

    return this.respond(articles, now);
  }

  /** Forgets the cached headlines. For tests. */
  clearCache(): void {
    this.cached = null;
  }

  private respond(articles: NewsArticle[], now: Date): NewsResponse {
    return { viewType: 'news', articles, timestamp: now.toISOString() };
  }

  private async fetchSource(source: NewsSource, now: Date): Promise<NewsArticle[]> {
    const response = await fetch(source.feedUrl, {
      headers: { 'User-Agent': 'life-display/1.0', Accept: 'application/rss+xml, application/atom+xml, text/xml' },
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
    });

    if (!response.ok) {
      throw new Error(`${source.name} feed answered ${response.status}`);
    }

    const items = parseFeed(await response.text());
    if (items.length === 0) {
      throw new Error(`${source.name} feed held no stories`);
    }

    return items
      .filter((item) => {
        if (!item.publishedAt) return true;
        return now.getTime() - Date.parse(item.publishedAt) <= MAX_STORY_AGE_MS;
      })
      .map((item) => ({
        title: toDisplayText(item.title),
        description: truncateAtWord(toDisplayText(item.description), DESCRIPTION_MAX_LENGTH),
        source: source.name,
        topic: source.topic,
        url: item.url,
        publishedAt: item.publishedAt,
      }))
      .filter((article) => article.title.length > 0);
  }

  /** One story from each outlet in turn, skipping a headline already taken. */
  private takeInTurn(perSource: NewsArticle[][]): NewsArticle[] {
    const taken: NewsArticle[] = [];
    const seen = new Set<string>();
    const longest = Math.max(...perSource.map((articles) => articles.length));

    for (let rank = 0; rank < longest && taken.length < NEWS_MAX_ARTICLES; rank++) {
      for (const articles of perSource) {
        if (taken.length >= NEWS_MAX_ARTICLES) break;
        const article = articles[rank];
        if (!article) continue;

        const key = article.title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (seen.has(key)) continue;
        seen.add(key);
        taken.push(article);
      }
    }

    return taken;
  }
}

// Singleton instance
export const newsService = new NewsService();
