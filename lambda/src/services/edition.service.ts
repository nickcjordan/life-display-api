import { GetParameterCommand, ParameterNotFound, PutParameterCommand, SSMClient } from '@aws-sdk/client-ssm';
import { NewsArticle } from '../models/news';
import { logger } from '../utils/logger';

/**
 * The saved news edition: the headlines chosen by the last scheduled run,
 * shown by every refresh until the next one. It is one Parameter Store
 * value, so it survives between Lambda containers without a database.
 */
export interface Edition {
  createdAt: string;
  articles: NewsArticle[];
}

/** Editions are made twice a day. One older than this means a run was missed. */
const MAX_EDITION_AGE_MS = 20 * 60 * 60 * 1000;
const CACHE_TTL_MS = 5 * 60 * 1000;
/** Parameter Store's limit for a standard (free) parameter, in bytes. */
const MAX_VALUE_BYTES = 4096;
const DESCRIPTION_STEP = 20;

const client = new SSMClient({});
let cached: { edition: Edition; readAt: number } | null = null;

/**
 * Makes the edition fit in one parameter. The display shows a description only
 * for the first story of each topic, so the others go without; if that is not
 * enough, the rest are shortened evenly.
 */
export function serialiseEdition(edition: Edition): string {
  const topics = new Set<string>();
  const leads = edition.articles.map((article) => !topics.has(article.topic) && !!topics.add(article.topic));
  let limit = Math.max(0, ...edition.articles.map((article) => article.description.length));
  for (;;) {
    const articles = edition.articles.map((article, index) => ({
      ...article,
      // The display does not use links, and they are long
      url: '',
      description: leads[index] ? shorten(article.description, limit) : '',
    }));
    const value = JSON.stringify({ ...edition, articles });
    if (Buffer.byteLength(value) <= MAX_VALUE_BYTES) return value;
    if (limit === 0) throw new Error('News edition is too large to save');
    limit = Math.max(0, limit - DESCRIPTION_STEP);
  }
}

function shorten(text: string, limit: number): string {
  if (text.length <= limit) return text;
  if (limit < 40) return '';
  const cut = text.slice(0, limit - 3);
  return cut.slice(0, Math.max(cut.lastIndexOf(' '), 1)).replace(/[\s.,;:-]+$/, '') + '...';
}

export async function saveEdition(edition: Edition): Promise<void> {
  await client.send(
    new PutParameterCommand({
      Name: parameterName(),
      Value: serialiseEdition(edition),
      Type: 'String',
      Overwrite: true,
    })
  );
  cached = null;
}

/** The current edition, or null if there is none recent enough. Never throws. */
export async function readEdition(now: Date): Promise<Edition | null> {
  if (!cached || now.getTime() - cached.readAt >= CACHE_TTL_MS) {
    try {
      const result = await client.send(new GetParameterCommand({ Name: parameterName() }));
      const edition = JSON.parse(result.Parameter?.Value ?? '') as Edition;
      if (!Array.isArray(edition.articles) || edition.articles.length === 0) throw new Error('Edition is empty');
      cached = { edition, readAt: now.getTime() };
    } catch (error) {
      if (!(error instanceof ParameterNotFound)) {
        logger.warn('News edition could not be read', { reason: String(error) });
      }
      // An edition read earlier is still good until it is too old
      if (!cached) return null;
    }
  }

  const age = now.getTime() - Date.parse(cached.edition.createdAt);
  if (!(age <= MAX_EDITION_AGE_MS)) {
    logger.warn('News edition is too old', { createdAt: cached.edition.createdAt });
    return null;
  }
  return cached.edition;
}

/** Forgets the edition held in memory. For tests. */
export function clearEditionCache(): void {
  cached = null;
}

function parameterName(): string {
  const name = process.env.NEWS_EDITION_PARAM;
  if (!name) throw new Error('NEWS_EDITION_PARAM is not configured');
  return name;
}
