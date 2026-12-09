import { describe, expect, it } from 'vitest';
import {
  extractMatchWords,
  findSharedWordTarget,
  formatMatchTokenLabel
} from './urouro-words.js';

describe('urouro-words', () => {
  it('extracts hashtags, custom emojis, Unicode emojis, and meaningful Japanese/English words', () => {
    const tokens = extractMatchWords({
      content: 'これはラーメンがとてもおいしい🍜 https://example.com/ramen nostr:npub1abcdef :nokakoi: #Nostr',
      tags: [
        ['t', 'Nostr'],
        ['emoji', 'nokakoi', 'https://example.com/nokakoi.png']
      ]
    });

    expect(tokens.has('tag:nostr')).toBe(true);
    expect(tokens.has('emoji:nokakoi')).toBe(true);
    expect(tokens.has('em:🍜')).toBe(true);
    expect(tokens.has('w:ラーメン')).toBe(true);

    // ストップワード・URL・1文字・nostr URI は除外される
    expect(tokens.has('w:これ')).toBe(false);
    expect(tokens.has('w:example')).toBe(false);
    expect(tokens.has('w:npub1abcdef')).toBe(false);
  });

  it('filters out single-character kanji, short hiragana, and English stopwords', () => {
    const tokens = extractMatchWords({
      content: '人 日 あ い the and for this with Nostr coffee',
      tags: []
    });

    expect(tokens.has('w:人')).toBe(false);
    expect(tokens.has('w:日')).toBe(false);
    expect(tokens.has('w:あ')).toBe(false);
    expect(tokens.has('w:the')).toBe(false);
    expect(tokens.has('w:and')).toBe(false);
    expect(tokens.has('w:nostr')).toBe(true);
    expect(tokens.has('w:coffee')).toBe(true);
  });

  it('formats labels cleanly by token prefix', () => {
    expect(formatMatchTokenLabel('tag:nostr')).toBe('#nostr');
    expect(formatMatchTokenLabel('emoji:cat')).toBe(':cat:');
    expect(formatMatchTokenLabel('em:🌸')).toBe('🌸');
    expect(formatMatchTokenLabel('w:ラーメン')).toBe('ラーメン');
  });

  it('scores shared hashtags/emojis higher than plain words and skips self/leaving candidates', () => {
    const myTokens = extractMatchWords({
      content: 'ラーメン食べてきた #nostr',
      tags: [['t', 'nostr']]
    });

    const candidates = [
      {
        pubkey: 'self',
        tokens: new Set(['tag:nostr', 'w:ラーメン']),
        lastSpokenAt: 9999
      },
      {
        pubkey: 'leaving_user',
        tokens: new Set(['tag:nostr', 'w:ラーメン']),
        lastSpokenAt: 9999,
        leaving: true
      },
      {
        pubkey: 'word_only',
        tokens: new Set(['w:ラーメン']),
        lastSpokenAt: 5000
      },
      {
        pubkey: 'tag_user',
        tokens: new Set(['tag:nostr']),
        lastSpokenAt: 4000
      }
    ];

    const match = findSharedWordTarget(myTokens, candidates, 'self');
    expect(match).toEqual({
      pubkey: 'tag_user',
      token: 'tag:nostr',
      label: '#nostr',
      score: 2
    });
  });

  it('breaks score ties by most recent lastSpokenAt', () => {
    const myTokens = new Set(['w:coffee']);
    const match = findSharedWordTarget(myTokens, [
      { pubkey: 'older', tokens: new Set(['w:coffee']), lastSpokenAt: 1000 },
      { pubkey: 'newer', tokens: new Set(['w:coffee']), lastSpokenAt: 2000 }
    ], 'me');

    expect(match?.pubkey).toBe('newer');
  });
});
