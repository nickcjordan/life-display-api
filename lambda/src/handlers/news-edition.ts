import { newsService } from '../services/news.service';
import { logger } from '../utils/logger';

/** What the schedule in terraform/news-schedule.tf sends. */
export interface NewsEditionEvent {
  job: 'news-edition';
}

export interface NewsEditionResult {
  chosenBy: 'ai' | 'rules';
  headlines: number;
}

export function isNewsEditionEvent(event: unknown): event is NewsEditionEvent {
  return typeof event === 'object' && event !== null && (event as { job?: unknown }).job === 'news-edition';
}

/** Makes and saves a new edition. Throws on failure, so the schedule tries again. */
export async function newsEditionHandler(): Promise<NewsEditionResult> {
  const edition = await newsService.publishEdition();
  logger.info('News edition published', { ...edition });
  return edition;
}
