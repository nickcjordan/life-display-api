/**
 * Word rules that recognise headlines which say nothing on their own:
 * teasers, galleries, roundups and lists. They are the backup for when the
 * AI in services/headline-picker.service.ts cannot be asked, and will miss
 * some teasers that it would not.
 */
const TEASER_PATTERNS: RegExp[] = [
  /\?$/,
  /\b(in photos|in pictures|photos of|year in|gallery|podcast|quiz|newsletter|crossword)\b/i,
  /^(watch|listen|video|photos|opinion|analysis|review)\b\s*[:|]/i,
  /\b(news brief|live updates|(what|things) to know|takeaways|recap|look ahead|look back|to watch)\b/i,
  /\b(best|top picks|most popular|stories that)\b/i,
  /^(how|why|what|where|when|who|meet|see|read|inside|greetings|here'?s)\b/i,
  /^\d+ (\w+ ){0,2}(ways|tips|things|tweaks|reasons|books|movies|films|gadgets|settings)\b/i,
];

export function looksLikeTeaser(title: string): boolean {
  return TEASER_PATTERNS.some((pattern) => pattern.test(title.trim()));
}
