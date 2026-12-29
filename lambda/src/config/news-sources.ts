/**
 * The outlets the display's news comes from. Each is the outlet's own public
 * RSS or Atom feed, so there is no API key and no request quota.
 *
 * Order matters: headlines are taken in turn, one from each outlet, starting
 * at the top. The home screen shows the first three, so it gets the leading
 * story of the first three outlets here.
 *
 * To change what the display shows, edit this list.
 */
export interface NewsSource {
  /** Shown on the display next to each headline. Keep it short. */
  name: string;
  topic: string;
  feedUrl: string;
}

export const NEWS_SOURCES: NewsSource[] = [
  { name: 'NPR', topic: 'National', feedUrl: 'https://feeds.npr.org/1001/rss.xml' },
  { name: 'BBC News', topic: 'World', feedUrl: 'https://feeds.bbci.co.uk/news/rss.xml' },
  { name: 'Texas Tribune', topic: 'Texas', feedUrl: 'https://feeds.texastribune.org/feeds/main/' },
  { name: 'Ars Technica', topic: 'Technology and science', feedUrl: 'https://feeds.arstechnica.com/arstechnica/index' },
];
