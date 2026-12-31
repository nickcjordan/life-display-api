const sendMock = jest.fn();

jest.mock('@aws-sdk/client-bedrock-runtime', () => ({
  BedrockRuntimeClient: jest.fn(() => ({ send: sendMock })),
  InvokeModelCommand: jest.fn((input) => ({ input })),
}));

import { pickHeadlines } from '../src/services/headline-picker.service';
import { NewsArticle } from '../src/models/news';

const candidates: NewsArticle[] = Array.from({ length: 6 }, (_, i) => ({
  title: `Headline ${i + 1}`,
  description: 'word '.repeat(60),
  source: 'Alpha',
  topic: 'World',
  url: 'https://example.com/',
  publishedAt: '2026-12-31T12:00:00.000Z',
}));

function answer(text: string, stopReason = 'end_turn'): void {
  const body = { stop_reason: stopReason, content: [{ type: 'thinking', thinking: '' }, { type: 'text', text }] };
  sendMock.mockResolvedValue({ body: new TextEncoder().encode(JSON.stringify(body)) });
}

describe('pickHeadlines', () => {
  beforeEach(() => sendMock.mockReset());

  it('returns the picked articles unchanged, in the order picked', async () => {
    answer('{"picks":[4,1,6]}');
    expect(await pickHeadlines(candidates, 8)).toEqual([candidates[3], candidates[0], candidates[5]]);

    const body = JSON.parse(sendMock.mock.calls[0][0].input.body);
    expect(body.messages[0].content).toContain('Choose 8 headlines');
    expect(body.messages[0].content).toContain('Headline 6');
  });

  it('ignores ids that are unknown or repeated, and extra picks', async () => {
    answer('{"picks":[2,2,0,99,-1,"3",5,1,3]}');
    const picked = await pickHeadlines(candidates, 3);
    expect(picked.map((article) => article.title)).toEqual(['Headline 2', 'Headline 5', 'Headline 1']);
  });

  it('throws on a cut-off, refused or unreadable answer', async () => {
    answer('{"picks":[1', 'max_tokens');
    await expect(pickHeadlines(candidates, 8)).rejects.toThrow('max_tokens');
    answer('', 'refusal');
    await expect(pickHeadlines(candidates, 8)).rejects.toThrow('refusal');
    answer('not json');
    await expect(pickHeadlines(candidates, 8)).rejects.toThrow();
    answer('{}');
    await expect(pickHeadlines(candidates, 8)).rejects.toThrow('no picks');
  });
});
