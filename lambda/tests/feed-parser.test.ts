import { parseFeed } from '../src/utils/feed-parser';

const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:content="http://purl.org/rss/1.0/modules/content/">
  <channel>
    <title>Example Outlet</title>
    <link>https://example.com</link>
    <description>Channel description, not a story</description>
    <item>
      <title>Plain title &amp; an entity</title>
      <description>Plain description.</description>
      <pubDate>Tue, 29 Dec 2026 15:40:14 -0500</pubDate>
      <link>https://example.com/one?a=1&amp;b=2</link>
      <content:encoded><![CDATA[<p>Full text that must be ignored.</p>]]></content:encoded>
    </item>
    <item>
      <title><![CDATA[CDATA title with <b>markup</b> & a bare ampersand]]></title>
      <description><![CDATA[ <p class="lead">HTML   description&nbsp;here.</p> ]]></description>
      <pubDate>Tue, 29 Dec 2026 20:40:58 GMT</pubDate>
      <link>https://example.com/two</link>
    </item>
    <item>
      <title>No date or description</title>
      <link>https://example.com/three</link>
    </item>
    <item>
      <title>  </title>
      <link>https://example.com/untitled</link>
    </item>
    <item>
      <title>Unreadable date</title>
      <pubDate>sometime last week</pubDate>
    </item>
  </channel>
</rss>`;

const atom = `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Example Atom</title>
  <entry>
    <title type="html">Atom &#8217;curly&#8217; title</title>
    <link rel="self" href="https://example.org/self.xml"/>
    <link rel="alternate" type="text/html" href="https://example.org/a?x=1&amp;y=2"/>
    <published>2026-12-29T18:00:00Z</published>
    <updated>2026-12-29T19:30:00Z</updated>
    <summary type="html">&lt;p&gt;Escaped &lt;em&gt;HTML&lt;/em&gt; summary.&lt;/p&gt;</summary>
  </entry>
  <entry>
    <title>Only updated</title>
    <link href="https://example.org/b"/>
    <updated>2026-12-29T19:30:00+01:00</updated>
  </entry>
</feed>`;

describe('parseFeed', () => {
  it('reads RSS items in order and ignores the channel title', () => {
    const items = parseFeed(rss);
    expect(items.map((item) => item.title)).toEqual([
      'Plain title & an entity',
      'CDATA title with markup & a bare ampersand',
      'No date or description',
      'Unreadable date',
    ]);
  });

  it('decodes entities and converts dates to UTC', () => {
    expect(parseFeed(rss)[0]).toEqual({
      title: 'Plain title & an entity',
      description: 'Plain description.',
      url: 'https://example.com/one?a=1&b=2',
      publishedAt: '2026-12-29T20:40:14.000Z',
    });
  });

  it('unwraps CDATA and strips HTML from descriptions', () => {
    const item = parseFeed(rss)[1];
    expect(item.description).toBe('HTML description here.');
    expect(item.publishedAt).toBe('2026-12-29T20:40:58.000Z');
  });

  it('leaves the date and description empty when the feed gives none', () => {
    const items = parseFeed(rss);
    expect(items[2]).toEqual({
      title: 'No date or description',
      description: '',
      url: 'https://example.com/three',
      publishedAt: '',
    });
    expect(items[3].publishedAt).toBe('');
  });

  it('reads Atom entries, preferring the alternate link and the published date', () => {
    const items = parseFeed(atom);
    expect(items).toEqual([
      {
        title: 'Atom \u2019curly\u2019 title',
        description: 'Escaped HTML summary.',
        url: 'https://example.org/a?x=1&y=2',
        publishedAt: '2026-12-29T18:00:00.000Z',
      },
      {
        title: 'Only updated',
        description: '',
        url: 'https://example.org/b',
        publishedAt: '2026-12-29T18:30:00.000Z',
      },
    ]);
  });

  it('returns nothing for text that is not a feed', () => {
    expect(parseFeed('<html><body>Access denied</body></html>')).toEqual([]);
    expect(parseFeed('')).toEqual([]);
  });
});
