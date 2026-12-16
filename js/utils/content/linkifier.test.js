import { describe, it, expect } from 'vitest';
import { NOSTR_URI_REGEX, URL_REGEX, trimUrlTrailing } from './text-preview.js';
import { linkifyText, isImageUrl } from './linkifier.js';

describe('NOSTR_URI_REGEX', () => {
  it('matches nostr:npub1 surrounded by Japanese characters', () => {
    const text = '作者：nostr:npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6です。';
    const matches = Array.from(text.matchAll(NOSTR_URI_REGEX));
    expect(matches).toHaveLength(1);
    expect(matches[0][0]).toBe('nostr:npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6');
  });

  it('does not match standalone npub1 without nostr: prefix (kept as plain text)', () => {
    const text = '作者：npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6です。';
    const matches = Array.from(text.matchAll(NOSTR_URI_REGEX));
    expect(matches).toHaveLength(0);
  });
});

describe('linkifyText', () => {
  const npub = 'npub180cvv07tjdrrgpa0j7j7tmnyl2yr6yr7l8j4s3evf6u64th6gkwsyjh6w6';
  const nevent = 'nevent1qqsqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqgaffult';
  const note = 'note1qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqsxthhhz';

  it('converts nostr:npub1 to a mention link', () => {
    const result = linkifyText(`hello nostr:${npub} world`);
    expect(result).toContain('nostr-link nostr-npub');
    expect(result).toContain(`data-uri="nostr:${npub}"`);
  });

  it('leaves standalone npub1 as plain text without linkifying', () => {
    const result = linkifyText(`hello ${npub} world`);
    expect(result).not.toContain('nostr-link');
    expect(result).not.toContain('data-uri');
    expect(result).toContain(npub);
  });

  it('converts nostr:nevent1 to a quote span', () => {
    const result = linkifyText(`Check this nostr:${nevent}`);
    expect(result).toContain('nostr-quote');
    expect(result).toContain(`data-uri="nostr:${nevent}"`);
  });

  it('leaves standalone nevent1 as plain text without quote span', () => {
    const result = linkifyText(`Check this ${nevent}`);
    expect(result).not.toContain('nostr-quote');
    expect(result).not.toContain('data-uri');
    expect(result).toContain(nevent);
  });

  it('converts nostr:note1 to a quote span', () => {
    const result = linkifyText(`Check this nostr:${note}`);
    expect(result).toContain('nostr-quote');
    expect(result).toContain(`data-uri="nostr:${note}"`);
  });

  it('leaves standalone note1 as plain text without quote span', () => {
    const result = linkifyText(`Check this ${note}`);
    expect(result).not.toContain('nostr-quote');
    expect(result).not.toContain('data-uri');
    expect(result).toContain(note);
  });
});

describe('URL trailing punctuation', () => {
  it('URL_REGEX does not swallow a closing 」 bracket', () => {
    const text = '『https://nokakoi.com/docs/relays/』を見て';
    const matches = Array.from(text.matchAll(URL_REGEX));
    expect(matches).toHaveLength(1);
    expect(matches[0][0]).toBe('https://nokakoi.com/docs/relays/');
  });

  it('linkifyText keeps 」 outside the link', () => {
    const result = linkifyText('「https://nokakoi.com/docs/relays/」');
    expect(result).toContain('href="https://nokakoi.com/docs/relays/"');
    expect(result).not.toContain('relays/」');
  });

  it('linkifyText excludes 。、！？ after a URL', () => {
    expect(linkifyText('これ https://example.com/a 。'))
      .toContain('href="https://example.com/a"');
    expect(linkifyText('これ https://example.com/a、次'))
      .toContain('href="https://example.com/a"');
    expect(linkifyText('すごい https://example.com/a！'))
      .toContain('href="https://example.com/a"');
  });

  it('trimUrlTrailing strips a trailing period but keeps balanced parens', () => {
    expect(trimUrlTrailing('https://example.com/a.')).toBe('https://example.com/a');
    expect(trimUrlTrailing('https://example.com/a)')).toBe('https://example.com/a');
    expect(trimUrlTrailing('https://en.wikipedia.org/wiki/Foo_(bar)'))
      .toBe('https://en.wikipedia.org/wiki/Foo_(bar)');
    expect(trimUrlTrailing('https://example.com/a）')).toBe('https://example.com/a');
  });

  it('linkifyText excludes an unbalanced closing paren', () => {
    const result = linkifyText('（https://example.com/a）');
    expect(result).toContain('href="https://example.com/a"');
  });
});


describe('isImageUrl', () => {
  it('detects image extensions on the pathname', () => {
    expect(isImageUrl('https://example.com/a.png')).toBe(true);
    expect(isImageUrl('https://example.com/a.AVIF')).toBe(true);
    expect(isImageUrl('https://example.com/a.jpg?size=large')).toBe(true);
    expect(isImageUrl('https://example.com/a.webp#frag')).toBe(true);
  });

  it('does not treat a query ending in an extension as an image', () => {
    expect(isImageUrl('https://example.com/page?file=a.png')).toBe(false);
    expect(isImageUrl('https://example.com/a.png/evil')).toBe(false);
    expect(isImageUrl('not a url')).toBe(false);
  });
});
