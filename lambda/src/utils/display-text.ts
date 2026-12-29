/**
 * Text clean-up for the display. Its fonts hold only the printable ASCII
 * characters; anything else is silently dropped by the firmware, so
 * "Tribune’s" would be drawn as "Tribunes".
 */

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
  ndash: '-',
  mdash: '-',
  hellip: '...',
  lsquo: "'",
  rsquo: "'",
  ldquo: '"',
  rdquo: '"',
};

const REPLACEMENTS: Array<[RegExp, string]> = [
  [/[\u2018\u2019\u201A\u2032]/g, "'"], // curly single quotes, prime
  [/[\u201C\u201D\u201E\u2033]/g, '"'], // curly double quotes
  [/[\u2010-\u2015\u2212]/g, '-'], // hyphens, en and em dashes, minus
  [/\u2026/g, '...'], // ellipsis
  [/[\u00A0\u2000-\u200A\u202F\u205F\u3000]/g, ' '], // non-breaking and other spaces
  [/\u2022/g, '*'], // bullet
  [/\u00DF/g, 'ss'],
  [/[\u00C6]/g, 'AE'],
  [/[\u00E6]/g, 'ae'],
  [/[\u00D8]/g, 'O'],
  [/[\u00F8]/g, 'o'],
  [/[\u0141]/g, 'L'],
  [/[\u0142]/g, 'l'],
];

/** Replaces XML and HTML character references ("&amp;", "&#8217;", "&#x2014;") with the characters. */
export function decodeEntities(text: string): string {
  return text.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (match, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
    }
    const named = NAMED_ENTITIES[body.toLowerCase()];
    return named === undefined ? match : named;
  });
}

/** Removes HTML tags, leaving their text. */
export function stripHtml(text: string): string {
  return text.replace(/<[^>]*>/g, ' ');
}

/**
 * Returns text the display can draw: typographic punctuation becomes its
 * ASCII form, accented letters lose their accents, anything else outside
 * printable ASCII is removed, and runs of whitespace become one space.
 */
export function toDisplayText(text: string): string {
  let result = text;
  for (const [pattern, replacement] of REPLACEMENTS) {
    result = result.replace(pattern, replacement);
  }
  return result
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '') // the accents split off by NFKD
    .replace(/[^\x20-\x7E\s]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Shortens text to at most maxLength characters, cutting at a word and ending in "...". */
export function truncateAtWord(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength - 3);
  const lastSpace = cut.lastIndexOf(' ');
  const base = lastSpace > maxLength / 2 ? cut.slice(0, lastSpace) : cut;
  return base.replace(/[\s.,;:!?-]+$/, '') + '...';
}
