jest.mock('../src/config/news-sources', () => ({
  NEWS_SOURCES: [
    { name: 'Alpha', topic: 'National', feedUrl: 'https://alpha.example/rss', backup: true },
    { name: 'Beta', topic: 'World', feedUrl: 'https://beta.example/rss', backup: true },
    { name: 'Gamma', topic: 'Technology', feedUrl: 'https://gamma.example/rss', backup: true },
    { name: 'Delta', topic: 'Science', feedUrl: 'https://delta.example/rss' },
  ],
}));
jest.mock('../src/services/edition.service', () => ({ readEdition: jest.fn(), saveEdition: jest.fn() }));
jest.mock('../src/services/headline-picker.service', () => ({ pickHeadlines: jest.fn() }));

import { newsService } from '../src/services/news.service';
import { readEdition, saveEdition } from '../src/services/edition.service';
import { pickHeadlines } from '../src/services/headline-picker.service';
import { NewsArticle } from '../src/models/news';

const readMock = readEdition as jest.Mock;
const saveMock = saveEdition as jest.Mock;
const pickMock = pickHeadlines as jest.Mock;

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

const NOW = new Date('2026-12-29T21:00:00.000Z');

interface Story {
  title: string;
  description?: string;
  date?: string;
}

function feed(stories: Story[]): string {
  const items = stories
    .map(
      (story) => `<item>
        <title><![CDATA[${story.title}]]></title>
        <description><![CDATA[${story.description ?? 'About ' + story.title}]]></description>
        <pubDate>${story.date ?? 'Tue, 29 Dec 2026 18:00:00 GMT'}</pubDate>
        <link>https://example.com/${encodeURIComponent(story.title)}</link>
      </item>`
    )
    .join('\n');
  return `<?xml version="1.0"?><rss version="2.0"><channel><title>Feed</title>${items}</channel></rss>`;
}

function xmlResponse(body: string, status = 200): Response {
  return { ok: status === 200, status, statusText: status === 200 ? 'OK' : 'Error', text: async () => body } as unknown as Response;
}

/** Answers each outlet's feed URL with the given body, status or error. */
function serve(feeds: Record<string, string | number | Error>): void {
  fetchMock.mockImplementation(async (url: string) => {
    const host = new URL(url).hostname.split('.')[0];
    const answer = feeds[host];
    if (answer instanceof Error) throw answer;
    if (typeof answer === 'number') return xmlResponse('', answer);
    return xmlResponse(answer);
  });
}

const numbered = (prefix: string, count: number): Story[] =>
  Array.from({ length: count }, (_, i) => ({ title: `${prefix} story ${i + 1}` }));

describe('newsService', () => {
  beforeEach(() => {
    fetchMock.mockReset();
    readMock.mockReset().mockResolvedValue(null);
    saveMock.mockReset().mockResolvedValue(undefined);
    pickMock.mockReset();
    newsService.clearCache();
  });

  it('takes one story from each outlet in turn, twelve in all', async () => {
    serve({ alpha: feed(numbered('Alpha', 5)), beta: feed(numbered('Beta', 5)), gamma: feed(numbered('Gamma', 5)) });

    const news = await newsService.getNewsData(NOW);

    expect(news.viewType).toBe('news');
    expect(news.timestamp).toBe(NOW.toISOString());
    expect(news.articles.map((article) => article.title)).toEqual([
      'Alpha story 1',
      'Beta story 1',
      'Gamma story 1',
      'Alpha story 2',
      'Beta story 2',
      'Gamma story 2',
      'Alpha story 3',
      'Beta story 3',
      'Gamma story 3',
      'Alpha story 4',
      'Beta story 4',
      'Gamma story 4',
    ]);
  });

  it('labels each story with its outlet and topic', async () => {
    serve({ alpha: feed(numbered('Alpha', 1)), beta: feed(numbered('Beta', 1)), gamma: feed(numbered('Gamma', 1)) });

    const news = await newsService.getNewsData(NOW);

    expect(news.articles[1]).toEqual({
      title: 'Beta story 1',
      description: 'About Beta story 1',
      source: 'Beta',
      topic: 'World',
      url: 'https://example.com/Beta%20story%201',
      publishedAt: '2026-12-29T18:00:00.000Z',
    });
  });

  it('sends text the display can draw', async () => {
    serve({
      alpha: feed([{ title: 'Ant\u00F3nio\u2019s \u201Cbig\u201D day \u2014 live', description: '<p>Caf\u00E9 &amp; more\u2026</p>' }]),
      beta: feed(numbered('Beta', 1)),
      gamma: feed(numbered('Gamma', 1)),
    });

    const [first] = (await newsService.getNewsData(NOW)).articles;

    expect(first.title).toBe('Antonio\'s "big" day - live');
    expect(first.description).toBe('Cafe & more...');
  });

  it('shortens a long description at a word', async () => {
    const long = 'word '.repeat(120).trim();
    serve({ alpha: feed([{ title: 'Long one', description: long }]), beta: 500, gamma: 500 });

    const [first] = (await newsService.getNewsData(NOW)).articles;

    expect(first.description.length).toBeLessThanOrEqual(260);
    expect(first.description.endsWith('word...')).toBe(true);
  });

  it('leaves out stories more than three days old', async () => {
    serve({
      alpha: feed([
        { title: 'Old news', date: 'Fri, 25 Dec 2026 12:00:00 GMT' },
        { title: 'Fresh news', date: 'Tue, 29 Dec 2026 12:00:00 GMT' },
      ]),
      beta: 500,
      gamma: 500,
    });

    const news = await newsService.getNewsData(NOW);
    expect(news.articles.map((article) => article.title)).toEqual(['Fresh news']);
  });

  it('does not repeat a headline two outlets both carry', async () => {
    serve({
      alpha: feed([{ title: 'Storm hits the coast' }, { title: 'Alpha second' }]),
      beta: feed([{ title: 'STORM HITS THE COAST!' }, { title: 'Beta second' }]),
      gamma: 500,
    });

    const news = await newsService.getNewsData(NOW);
    expect(news.articles.map((article) => article.title)).toEqual(['Storm hits the coast', 'Alpha second', 'Beta second']);
  });

  it('carries on without an outlet that fails, times out or sends something else', async () => {
    serve({ alpha: 403, beta: new Error('The operation was aborted due to timeout'), gamma: feed(numbered('Gamma', 2)) });

    const news = await newsService.getNewsData(NOW);
    expect(news.articles.map((article) => article.source)).toEqual(['Gamma', 'Gamma']);

    newsService.clearCache();
    serve({ alpha: '<html>Access denied</html>', beta: feed(numbered('Beta', 1)), gamma: 500 });
    expect((await newsService.getNewsData(NOW)).articles.map((article) => article.source)).toEqual(['Beta']);
  });

  it('throws when no outlet can be reached and nothing was fetched before', async () => {
    serve({ alpha: 500, beta: 500, gamma: 500 });
    await expect(newsService.getNewsData(NOW)).rejects.toThrow('No news source could be reached');
  });

  it('reuses the headlines for ten minutes, then fetches again', async () => {
    serve({ alpha: feed(numbered('Alpha', 1)), beta: feed(numbered('Beta', 1)), gamma: feed(numbered('Gamma', 1)) });

    await newsService.getNewsData(NOW);
    expect(fetchMock).toHaveBeenCalledTimes(3);

    const nineMinutesOn = new Date(NOW.getTime() + 9 * 60 * 1000);
    const again = await newsService.getNewsData(nineMinutesOn);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(again.timestamp).toBe(nineMinutesOn.toISOString());

    await newsService.getNewsData(new Date(NOW.getTime() + 11 * 60 * 1000));
    expect(fetchMock).toHaveBeenCalledTimes(6);
  });

  it('falls back to the last headlines when every outlet fails later', async () => {
    serve({ alpha: feed(numbered('Alpha', 1)), beta: 500, gamma: 500 });
    await newsService.getNewsData(NOW);

    serve({ alpha: 500, beta: 500, gamma: 500 });
    const later = await newsService.getNewsData(new Date(NOW.getTime() + 60 * 60 * 1000));

    expect(later.articles.map((article) => article.title)).toEqual(['Alpha story 1']);
  });

  it('asks each outlet with a generic user agent and a time limit', async () => {
    serve({ alpha: feed(numbered('Alpha', 1)), beta: feed(numbered('Beta', 1)), gamma: feed(numbered('Gamma', 1)) });
    await newsService.getNewsData(NOW);

    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://alpha.example/rss');
    expect((options.headers as Record<string, string>)['User-Agent']).toBe('life-display/1.0');
    expect(options.signal).toBeDefined();
  });

  it('shows the saved edition without reading any outlet or asking the AI', async () => {
    readMock.mockResolvedValue({ createdAt: NOW.toISOString(), articles: [{ title: 'Chosen earlier' }] });

    const news = await newsService.getNewsData(NOW);

    expect(news.articles.map((article) => article.title)).toEqual(['Chosen earlier']);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(pickMock).not.toHaveBeenCalled();
  });

  it('without an edition reads only the backup outlets, never the AI, and puts teasers last', async () => {
    serve({
      alpha: feed([{ title: 'Texas 2026: Year in Photos' }, { title: 'Senate passes budget' }]),
      beta: feed([{ title: 'Why is the sky blue?' }]),
      gamma: feed([{ title: 'Chip maker opens plant' }]),
    });

    const news = await newsService.getNewsData(NOW);

    expect(news.articles.map((article) => article.title)).toEqual([
      'Senate passes budget',
      'Chip maker opens plant',
      'Texas 2026: Year in Photos',
      'Why is the sky blue?',
    ]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(pickMock).not.toHaveBeenCalled();
  });

  describe('publishEdition', () => {
    const everyOutlet = () =>
      serve({
        alpha: feed([...numbered('Alpha', 4), { title: 'Two days old', date: 'Sun, 27 Dec 2026 18:00:00 GMT' }]),
        beta: feed([{ title: 'ALPHA story 1!' }, ...numbered('Beta', 2)]),
        gamma: 500,
        delta: feed(numbered('Delta', 30)),
      });

    it('has the AI choose from every outlet, without old stories or repeats', async () => {
      everyOutlet();
      pickMock.mockImplementation(async (all: NewsArticle[]) => [all[25], all[0], all[5]]);

      expect(await newsService.publishEdition(NOW)).toEqual({ chosenBy: 'ai', headlines: 3 });

      // 4 from Alpha, 2 from Beta, and Delta's first 20
      const offered = pickMock.mock.calls[0][0] as NewsArticle[];
      expect(offered).toHaveLength(26);
      expect(offered.map((article) => article.title)).not.toContain('Two days old');
      const saved = saveMock.mock.calls[0][0] as { createdAt: string; articles: NewsArticle[] };
      expect(saved.createdAt).toBe(NOW.toISOString());
      expect(saved.articles.map((article) => article.title)).toEqual(['Delta story 20', 'Alpha story 1', 'Beta story 2']);
    });

    it('drops obvious teasers before asking the AI', async () => {
      serve({ alpha: feed([{ title: 'Why is the sky blue?' }, ...numbered('Alpha', 13)]), beta: 500, gamma: 500, delta: 500 });
      pickMock.mockImplementation(async (all: NewsArticle[]) => all.slice(0, 12));
      await newsService.publishEdition(NOW);
      expect(pickMock.mock.calls[0][0]).toHaveLength(13);
    });

    it('uses the word rules when the AI fails or picks too few', async () => {
      for (const answer of [Promise.reject(new Error('AccessDenied')), Promise.resolve([])]) {
        everyOutlet();
        saveMock.mockClear();
        pickMock.mockReturnValueOnce(answer);
        expect(await newsService.publishEdition(NOW)).toEqual({ chosenBy: 'rules', headlines: 12 });
        expect(saveMock).toHaveBeenCalledTimes(1);
      }
    });

    it('keeps the last edition when no outlet can be reached', async () => {
      serve({ alpha: 500, beta: 500, gamma: 500, delta: 500 });
      await expect(newsService.publishEdition(NOW)).rejects.toThrow('No news source could be reached');
      expect(saveMock).not.toHaveBeenCalled();
    });
  });
});
