const sendMock = jest.fn();

jest.mock('@aws-sdk/client-ssm', () => ({
  SSMClient: jest.fn(() => ({ send: sendMock })),
  GetParameterCommand: jest.fn((input) => ({ input })),
  PutParameterCommand: jest.fn((input) => ({ input })),
  ParameterNotFound: class ParameterNotFound extends Error {},
}));
process.env.NEWS_EDITION_PARAM = '/life-display/news-edition';

import { clearEditionCache, readEdition, saveEdition, serialiseEdition, Edition } from '../src/services/edition.service';

const NOW = new Date('2026-12-31T18:00:00.000Z');
const hoursLater = (hours: number) => new Date(NOW.getTime() + hours * 60 * 60 * 1000);

function edition(descriptionLength: number): Edition {
  return {
    createdAt: NOW.toISOString(),
    articles: Array.from({ length: 12 }, (_, i) => ({
      title: `A headline of ordinary length, about as long as most of them are, number ${i + 1}`,
      description: 'word '.repeat(descriptionLength / 5).trim(),
      source: 'Texas Tribune',
      topic: ['National', 'World', 'Texas', 'Tech and science'][i % 4],
      url: 'https://example.com/' + 'x'.repeat(150),
      publishedAt: NOW.toISOString(),
    })),
  };
}

describe('news edition', () => {
  beforeEach(() => {
    sendMock.mockReset();
    clearEditionCache();
  });

  it('fits in one parameter, with a description for the first story of each topic', () => {
    expect((JSON.parse(serialiseEdition(edition(260))) as Edition).articles.map((a) => a.description.length)).toEqual([
      259, 259, 259, 259, 0, 0, 0, 0, 0, 0, 0, 0,
    ]);

    const long = serialiseEdition(edition(800));
    expect(Buffer.byteLength(long)).toBeLessThanOrEqual(4096);
    const { articles } = JSON.parse(long) as Edition;
    expect(articles).toHaveLength(12);
    expect(articles[3].description).toMatch(/word\.\.\.$/);
    expect(articles[3].description.length).toBeGreaterThan(150);
  });

  it('is read once, then reused for five minutes', async () => {
    sendMock.mockResolvedValue({ Parameter: { Value: serialiseEdition(edition(100)) } });
    expect((await readEdition(NOW))?.articles).toHaveLength(12);
    await readEdition(new Date(NOW.getTime() + 4 * 60 * 1000));
    expect(sendMock).toHaveBeenCalledTimes(1);
    await readEdition(new Date(NOW.getTime() + 6 * 60 * 1000));
    expect(sendMock).toHaveBeenCalledTimes(2);
  });

  it('is not used once a run has been missed', async () => {
    sendMock.mockResolvedValue({ Parameter: { Value: serialiseEdition(edition(100)) } });
    expect(await readEdition(hoursLater(19))).not.toBeNull();
    expect(await readEdition(hoursLater(21))).toBeNull();
  });

  it('is null when missing, empty, damaged or unreadable', async () => {
    for (const reply of [{ Parameter: {} }, { Parameter: { Value: '{"articles":[]}' } }, { Parameter: { Value: '{' } }]) {
      sendMock.mockResolvedValueOnce(reply);
      expect(await readEdition(NOW)).toBeNull();
    }
    sendMock.mockRejectedValueOnce(new Error('AccessDenied'));
    expect(await readEdition(NOW)).toBeNull();
  });

  it('is saved over the previous one', async () => {
    sendMock.mockResolvedValue({});
    await saveEdition(edition(100));
    expect(sendMock.mock.calls[0][0].input).toMatchObject({
      Name: '/life-display/news-edition',
      Type: 'String',
      Overwrite: true,
    });
  });
});
