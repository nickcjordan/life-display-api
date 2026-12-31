/**
 * The outlets the display's news comes from. Each is the outlet's own public
 * RSS or Atom feed, so there is no API key and no request quota.
 *
 * Twice a day an edition is put together from all of them (see
 * services/edition.service.ts). The sources marked `backup` are the ones read
 * directly, in this order, when there is no recent edition: few enough to
 * answer the display quickly.
 *
 * To change what the display can choose from, edit this list.
 */
export interface NewsSource {
  /** Shown on the display next to each headline. Keep it short. */
  name: string;
  topic: string;
  feedUrl: string;
  backup?: boolean;
}

export const NEWS_SOURCES: NewsSource[] = [
  { name: 'NPR', topic: 'National', feedUrl: 'https://feeds.npr.org/1001/rss.xml', backup: true },
  { name: 'BBC News', topic: 'World', feedUrl: 'https://feeds.bbci.co.uk/news/world/rss.xml', backup: true },
  { name: 'Texas Tribune', topic: 'Texas', feedUrl: 'https://feeds.texastribune.org/feeds/main/', backup: true },
  { name: 'Ars Technica', topic: 'Tech and science', feedUrl: 'https://feeds.arstechnica.com/arstechnica/index', backup: true },

  { name: 'WFAA', topic: 'Dallas area', feedUrl: 'https://www.wfaa.com/feeds/syndication/rss/news/local' },
  { name: 'NBC 5 DFW', topic: 'Dallas area', feedUrl: 'https://www.nbcdfw.com/news/local/feed/' },

  { name: 'NPR', topic: 'National', feedUrl: 'https://feeds.npr.org/1003/rss.xml' },
  { name: 'PBS News', topic: 'National', feedUrl: 'https://www.pbs.org/newshour/feeds/rss/headlines' },
  { name: 'CBS News', topic: 'National', feedUrl: 'https://www.cbsnews.com/latest/rss/main' },
  { name: 'ABC News', topic: 'National', feedUrl: 'https://abcnews.go.com/abcnews/topstories' },
  { name: 'BBC News', topic: 'National', feedUrl: 'https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml' },
  { name: 'The Guardian', topic: 'National', feedUrl: 'https://www.theguardian.com/us-news/rss' },

  { name: 'NPR', topic: 'World', feedUrl: 'https://feeds.npr.org/1004/rss.xml' },
  { name: 'Al Jazeera', topic: 'World', feedUrl: 'https://www.aljazeera.com/xml/rss/all.xml' },

  { name: 'CNBC', topic: 'Business', feedUrl: 'https://www.cnbc.com/id/100003114/device/rss/rss.html' },
  { name: 'NPR', topic: 'Business', feedUrl: 'https://feeds.npr.org/1006/rss.xml' },

  { name: 'The Verge', topic: 'Technology', feedUrl: 'https://www.theverge.com/rss/index.xml' },
  { name: 'TechCrunch', topic: 'Technology', feedUrl: 'https://techcrunch.com/feed/' },
  { name: 'Wired', topic: 'Technology', feedUrl: 'https://www.wired.com/feed/rss' },
  { name: 'BBC News', topic: 'Technology', feedUrl: 'https://feeds.bbci.co.uk/news/technology/rss.xml' },

  { name: 'BBC News', topic: 'Science', feedUrl: 'https://feeds.bbci.co.uk/news/science_and_environment/rss.xml' },
  { name: 'NPR', topic: 'Science', feedUrl: 'https://feeds.npr.org/1007/rss.xml' },
  { name: 'Phys.org', topic: 'Science', feedUrl: 'https://phys.org/rss-feed/breaking/' },
  { name: 'Science News', topic: 'Science', feedUrl: 'https://www.sciencenews.org/feed' },
  { name: 'SpaceNews', topic: 'Space', feedUrl: 'https://spacenews.com/feed/' },
];
