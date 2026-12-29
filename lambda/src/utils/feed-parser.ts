/**
 * A small reader for RSS 2.0 and Atom feeds: just the fields the display
 * uses. It is written here, without a library, because the Lambda package is
 * the compiled TypeScript alone, with no node_modules.
 */
import { decodeEntities, stripHtml } from './display-text';

export interface FeedItem {
  title: string;
  /** Plain text; empty if the feed gave none. */
  description: string;
  url: string;
  /** ISO 8601 UTC; empty if the feed's date could not be read. */
  publishedAt: string;
}

/** The text inside the first <tag>...</tag> in xml, with CDATA unwrapped; undefined if absent. */
function tagText(xml: string, tag: string): string | undefined {
  const match = xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`, 'i'));
  if (!match) return undefined;
  return unwrap(match[1]);
}

/** Removes CDATA wrappers; text outside CDATA has its entities decoded once. */
function unwrap(raw: string): string {
  const cdata = /<!\[CDATA\[([\s\S]*?)\]\]>/g;
  if (!cdata.test(raw)) return decodeEntities(raw).trim();
  return raw.replace(cdata, (_match, inner: string) => inner).trim();
}

/** Turns markup that may itself hold HTML into plain text. */
function plainText(raw: string): string {
  return decodeEntities(stripHtml(raw)).replace(/\s+/g, ' ').trim();
}

/** An Atom link is an attribute (<link href="..."/>); an RSS link is the element's text. */
function linkOf(item: string): string {
  const atom =
    item.match(/<link\b[^>]*\brel=["']alternate["'][^>]*\bhref=["']([^"']+)["']/i) ||
    item.match(/<link\b[^>]*\bhref=["']([^"']+)["']/i);
  if (atom) return decodeEntities(atom[1]).trim();
  return tagText(item, 'link') ?? '';
}

function isoDate(raw: string | undefined): string {
  if (!raw) return '';
  const time = Date.parse(raw);
  return Number.isNaN(time) ? '' : new Date(time).toISOString();
}

/**
 * Returns the feed's items in the feed's own order. Items without a title
 * are skipped. Text that is not a feed gives an empty list.
 */
export function parseFeed(xml: string): FeedItem[] {
  const blocks = xml.match(/<(item|entry)(?:\s[^>]*)?>[\s\S]*?<\/\1>/gi) ?? [];
  const items: FeedItem[] = [];

  for (const block of blocks) {
    const title = plainText(tagText(block, 'title') ?? '');
    if (!title) continue;

    const description = plainText(tagText(block, 'description') ?? tagText(block, 'summary') ?? '');
    const publishedAt = isoDate(
      tagText(block, 'pubDate') ?? tagText(block, 'published') ?? tagText(block, 'updated') ?? tagText(block, 'dc:date')
    );

    items.push({ title, description, url: linkOf(block), publishedAt });
  }

  return items;
}
