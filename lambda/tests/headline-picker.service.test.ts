const createMock = jest.fn();
const clientOptions = jest.fn();

jest.mock('@anthropic-ai/sdk', () => ({
  __esModule: true,
  default: jest.fn((options) => {
    clientOptions(options);
    return { messages: { create: createMock } };
  }),
}));
jest.mock('../src/services/secrets.service', () => ({ getSecret: jest.fn(async () => 'test-key') }));

import { pickHeadlines } from '../src/services/headline-picker.service';
import { NewsArticle } from '../src/models/news';

const NOW = new Date('2026-12-31T15:00:00.000Z');
const candidates: NewsArticle[] = Array.from({ length: 6 }, (_, i) => ({
  title: `Headline ${i + 1}`,
  description: 'word '.repeat(60),
  source: 'Alpha',
  topic: 'World',
  url: 'https://example.com/',
  publishedAt: '2026-12-31T12:00:00.000Z',
}));

function answer(text: string, stopReason = 'end_turn'): void {
  createMock.mockResolvedValue({
    stop_reason: stopReason,
    content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }],
    usage: { input_tokens: 1, output_tokens: 1 },
  });
}

describe('pickHeadlines', () => {
  beforeEach(() => createMock.mockReset());

  it('returns the picked articles in the order picked, under the topic given', async () => {
    answer('{"picks":[{"id":4,"topic":"Texas"},{"id":1,"topic":"World"},{"id":6,"topic":"Gossip"}]}');
    expect(await pickHeadlines(candidates, 8, NOW)).toEqual([{ ...candidates[3], topic: 'Texas' }, candidates[0], candidates[5]]);

    expect(clientOptions).toHaveBeenCalledWith(expect.objectContaining({ apiKey: 'test-key' }));
    const { content } = createMock.mock.calls[0][0].messages[0];
    expect(content).toContain('Choose 8 headlines');
    expect(content).toContain('\n6 | Alpha | World | 3h ago | Headline 6');
    expect(content).not.toContain('word word');
  });

  it('ignores ids that are unknown or repeated, and extra picks', async () => {
    const ids = [2, 2, 0, 99, -1, '3', 5, 1, 3];
    answer(JSON.stringify({ picks: ids.map((id) => ({ id, topic: 'World' })) }));
    const picked = await pickHeadlines(candidates, 3, NOW);
    expect(picked.map((article) => article.title)).toEqual(['Headline 2', 'Headline 5', 'Headline 1']);
  });

  it('throws on a cut-off, refused or unreadable answer', async () => {
    answer('{"picks":[1', 'max_tokens');
    await expect(pickHeadlines(candidates, 8, NOW)).rejects.toThrow('max_tokens');
    answer('', 'refusal');
    await expect(pickHeadlines(candidates, 8, NOW)).rejects.toThrow('refusal');
    answer('not json');
    await expect(pickHeadlines(candidates, 8, NOW)).rejects.toThrow();
    answer('{}');
    await expect(pickHeadlines(candidates, 8, NOW)).rejects.toThrow('no picks');
  });
});
