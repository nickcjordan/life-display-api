/**
 * News data models
 */

export interface NewsResponse {
  viewType: 'news';
  articles: NewsArticle[];
  timestamp: string;
}

export interface NewsArticle {
  title: string;
  description: string;
  /** The outlet's name, as set in config/news-sources.ts. */
  source: string;
  /** The outlet's subject area, as set in config/news-sources.ts. */
  topic: string;
  url: string;
  /** ISO 8601 UTC; empty if the outlet's feed gave no readable date. */
  publishedAt: string;
}
