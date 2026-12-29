import { jsonResponse } from './helpers';

jest.mock('../src/services/secrets.service', () => ({
  getSecret: jest.fn(async () => 'test-gnews-key'),
}));

import { newsService } from '../src/services/news.service';
import { getSecret } from '../src/services/secrets.service';

const fetchMock = jest.fn();
global.fetch = fetchMock as unknown as typeof fetch;

const gnewsPayload = {
  totalArticles: 2,
  articles: [
    {
      title: 'First headline',
      description: 'First blurb',
      content: 'ignored',
      url: 'https://example.com/1',
      image: 'https://example.com/1.png',
      publishedAt: '2026-01-31T06:31:20Z',
      source: { name: 'Example News', url: 'https://example.com' },
    },
    {
      title: 'Second headline',
      description: null,
      content: 'ignored',
      url: 'https://example.com/2',
      image: 'https://example.com/2.png',
      publishedAt: '2026-01-31T07:00:00Z',
      source: { name: 'Other Source', url: 'https://example.org' },
    },
  ],
};

describe('newsService', () => {
  it('maps GNews articles to the shape the display expects', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(gnewsPayload));

    const result = await newsService.getNewsData();

    expect(result.viewType).toBe('news');
    expect(result.articles).toEqual([
      {
        title: 'First headline',
        description: 'First blurb',
        source: 'Example News',
        url: 'https://example.com/1',
        publishedAt: '2026-01-31T06:31:20Z',
      },
      {
        title: 'Second headline',
        description: '',
        source: 'Other Source',
        url: 'https://example.com/2',
        publishedAt: '2026-01-31T07:00:00Z',
      },
    ]);
  });

  it('sends the key it got from the secret store', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse(gnewsPayload));

    await newsService.getNewsData();

    expect(getSecret).toHaveBeenCalledTimes(1);
    const url = fetchMock.mock.calls[0][0] as string;
    expect(url).toContain('apikey=test-gnews-key');
    expect(url).toContain('max=10');
  });

  it('throws when GNews answers with an error status', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ errors: ['nope'] }, 403));

    await expect(newsService.getNewsData()).rejects.toThrow('GNews API error: 403');
  });
});
