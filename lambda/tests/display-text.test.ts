import { decodeEntities, stripHtml, toDisplayText, truncateAtWord } from '../src/utils/display-text';

describe('toDisplayText', () => {
  it('turns typographic punctuation into ASCII', () => {
    expect(toDisplayText('The Tribune\u2019s \u201Cbest\u201D work \u2014 so far\u2026')).toBe(
      'The Tribune\'s "best" work - so far...'
    );
  });

  it('removes accents but keeps the letters', () => {
    expect(toDisplayText('Ant\u00F3nio Guterres, S\u00E3o Paulo, Z\u00FCrich, Stra\u00DFe, \u0141\u00F3d\u017A')).toBe(
      'Antonio Guterres, Sao Paulo, Zurich, Strasse, Lodz'
    );
  });

  it('drops what the display cannot draw and tidies the spacing', () => {
    expect(toDisplayText('  Launch \uD83D\uDE80  day\u00A0one \u4E2D\u6587\n next ')).toBe('Launch day one next');
  });

  it('leaves plain ASCII alone', () => {
    const text = 'Rates hold at 4.25% - "no change", says Fed (again) & more: $5 ~ #1!';
    expect(toDisplayText(text)).toBe(text);
  });

  it('gives only printable ASCII whatever it is given', () => {
    const result = toDisplayText('\u00C6on \u00D8re \u2022 na\u00EFve \u00B0C \u20AC5 \u00BD cup\tTab');
    expect(result).toMatch(/^[\x20-\x7E]*$/);
    expect(result).toContain('AEon Ore * naive');
  });
});

describe('decodeEntities', () => {
  it('decodes named, decimal and hexadecimal references', () => {
    expect(decodeEntities('A &amp; B &lt;c&gt; &quot;d&quot; &#8217; &#x2014; &nbsp;|')).toBe('A & B <c> "d" \u2019 \u2014  |');
  });

  it('leaves unknown names as they are', () => {
    expect(decodeEntities('&notathing; and AT&T')).toBe('&notathing; and AT&T');
  });
});

describe('stripHtml', () => {
  it('removes tags and keeps their text', () => {
    expect(stripHtml('<p class="x">One <a href="#">two</a></p>').replace(/\s+/g, ' ').trim()).toBe('One two');
  });
});

describe('truncateAtWord', () => {
  it('leaves short text alone', () => {
    expect(truncateAtWord('Short text.', 40)).toBe('Short text.');
  });

  it('cuts at a word and ends in an ellipsis, within the limit', () => {
    const result = truncateAtWord('The quick brown fox jumps over the lazy dog near the river bank', 30);
    expect(result).toBe('The quick brown fox jumps...');
    expect(result.length).toBeLessThanOrEqual(30);
  });

  it('does not leave punctuation before the ellipsis', () => {
    expect(truncateAtWord('First sentence here. Second sentence follows it closely.', 26)).toBe('First sentence here...');
  });
});
