import { NewsArticle, NewsResponse } from '../models/news';
import { NEWS_SOURCES, NewsSource } from '../config/news-sources';
import { parseFeed } from '../utils/feed-parser';
import { toDisplayText, truncateAtWord } from '../utils/display-text';
import { looksLikeTeaser } from '../utils/headline-rules';
import { logger } from '../utils/logger';
import { readEdition, saveEdition } from './edition.service';
import { pickHeadlines } from './headline-picker.service';

const NEWS_MAX_ARTICLES = 12;
const DESCRIPTION_MAX_LENGTH = 260;
const FEED_TIMEOUT_MS = 6000;
/** An edition is chosen from stories at most this old, and this many per feed. */
const EDITION_STORY_AGE_MS = 30 * 60 * 60 * 1000;
const EDITION_STORIES_PER_FEED = 20;
/** Fewer picks than this is treated as a bad answer. */
const MIN_PICKS = 3;
/** Stories older than this are left out, so a quiet outlet does not show last week's news. */
const MAX_STORY_AGE_MS = 72 * 60 * 60 * 1000;
/** How long a fetched set of headlines is reused while the Lambda stays warm. */
const CACHE_TTL_MS = 10 * 60 * 1000;

export class NewsService {
  private cached: { articles: NewsArticle[]; fetchedAt: number } | null = null;

  /**
   * Returns the saved edition (see publishEdition). Without a recent one it
   * returns the leading stories of the backup outlets, taken in turn: the
   * first story of each outlet, then the second of each, and so on, with
   * those that look like teasers last.
   *
   * An outlet that cannot be reached is left out. If none can be reached,
   * the last set fetched is returned if there is one; otherwise this throws.
   */
  async getNewsData(now: Date = new Date()): Promise<NewsResponse> {
    const edition = await readEdition(now);
    if (edition) return this.respond(edition.articles, now);

    if (this.cached && now.getTime() - this.cached.fetchedAt < CACHE_TTL_MS) {
      return this.respond(this.cached.articles, now);
    }

    const sources = NEWS_SOURCES.filter((source) => source.backup);
    const perSource = await this.fetchSources(sources, now);

    if (perSource.length === 0) {
      if (this.cached) {
        logger.warn('No news source reachable; returning the last headlines fetched');
        return this.respond(this.cached.articles, now);
      }
      throw new Error('No news source could be reached');
    }

    const articles = this.chooseByRules(perSource);
    this.cached = { articles, fetchedAt: now.getTime() };

    logger.info('News fetched', {
      sourcesReached: perSource.length,
      sourcesConfigured: sources.length,
      articles: articles.length,
    });

    return this.respond(articles, now);
  }

  /**
   * Chooses the headlines to show until the next edition and saves them.
   * The AI chooses from every outlet; if it cannot, the word rules do.
   * Run on a schedule, never by a display refresh.
   */
  async publishEdition(now: Date = new Date()): Promise<{ chosenBy: 'ai' | 'rules'; headlines: number }> {
    const perSource = await this.fetchSources(NEWS_SOURCES, now);
    const recent = this.editionCandidates(perSource, now);
    // Obvious teasers are dropped before the AI is asked: fewer to pay for
    const informative = recent.filter((article) => !looksLikeTeaser(article.title));
    const candidates = informative.length >= NEWS_MAX_ARTICLES ? informative : recent;
    if (candidates.length === 0) throw new Error('No news source could be reached');

    let chosenBy: 'ai' | 'rules' = 'ai';
    let articles: NewsArticle[] = [];
    try {
      articles = await pickHeadlines(candidates, NEWS_MAX_ARTICLES, now);
      if (articles.length < Math.min(MIN_PICKS, candidates.length)) {
        throw new Error(`Only ${articles.length} headlines picked`);
      }
    } catch (error) {
      logger.error('AI could not choose the headlines; using the word rules', error as Error);
      chosenBy = 'rules';
      articles = this.chooseByRules(perSource);
    }

    await saveEdition({ createdAt: now.toISOString(), articles });
    return { chosenBy, headlines: articles.length };
  }

  /** Every recent story, without exact repeats. */
  editionCandidates(perSource: NewsArticle[][], now: Date): NewsArticle[] {
    const seen = new Set<string>();
    return perSource
      .flatMap((articles) =>
        articles
          .filter((a) => !a.publishedAt || now.getTime() - Date.parse(a.publishedAt) <= EDITION_STORY_AGE_MS)
          .slice(0, EDITION_STORIES_PER_FEED)
      )
      .filter((article) => {
        const key = headlineKey(article.title);
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
  }

  /** The stories of each source that answers; a source that does not is left out. */
  async fetchSources(sources: NewsSource[], now: Date): Promise<NewsArticle[][]> {
    const results = await Promise.allSettled(sources.map((source) => this.fetchSource(source, now)));
    const perSource: NewsArticle[][] = [];
    results.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        perSource.push(result.value);
      } else {
        logger.warn('News source unavailable', {
          source: sources[index].name,
          topic: sources[index].topic,
          reason: String(result.reason),
        });
      }
    });
    return perSource;
  }

  /** Stories that say something first; teasers only fill what is left. */
  private chooseByRules(perSource: NewsArticle[][]): NewsArticle[] {
    const informative = perSource.map((articles) => articles.filter((a) => !looksLikeTeaser(a.title)));
    const teasers = perSource.map((articles) => articles.filter((a) => looksLikeTeaser(a.title)));
    return [...this.takeInTurn(informative), ...this.takeInTurn(teasers)].slice(0, NEWS_MAX_ARTICLES);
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

        const key = headlineKey(article.title);
        if (seen.has(key)) continue;
        seen.add(key);
        taken.push(article);
      }
    }

    return taken;
  }
}

/** The same for headlines that differ only in case or punctuation. */
function headlineKey(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Singleton instance
export const newsService = new NewsService();
