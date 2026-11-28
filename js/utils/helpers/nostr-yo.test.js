import { describe, expect, it } from 'vitest';
import {
  isValidYoEmojiUrl,
  parseNostrYoEvent,
  isNostrYoEvent,
  isNostrYo,
  canReplyNostrYo
} from './nostr-yo.js';

const MY_PK = '1'.repeat(64);
const OTHER_PK = '2'.repeat(64);
const THIRD_PK = '3'.repeat(64);
const KIND0_ID = 'a'.repeat(64);
const KIND0_ID_2 = 'b'.repeat(64);
const VALID_URL = 'https://example.com/assets/yo.png';

function makeValidYo(overrides = {}) {
  return {
    id: 'c'.repeat(64),
    kind: 7,
    pubkey: OTHER_PK,
    created_at: 1700000000,
    content: ':yo:',
    tags: [
      ['e', KIND0_ID, 'wss://relay.example.com', MY_PK],
      ['p', MY_PK, 'wss://relay.example.com'],
      ['k', '0'],
      ['emoji', 'yo', VALID_URL],
      ['t', 'yo']
    ],
    ...overrides
  };
}

describe('nostr-yo SPEC.md validation helpers', () => {
  it('accepts a valid nostr-yo event directed to myPubkey', () => {
    const ev = makeValidYo();
    expect(isNostrYoEvent(ev)).toBe(true);
    expect(isNostrYo(ev, MY_PK)).toBe(true);
    expect(canReplyNostrYo(ev, MY_PK, false)).toBe(true);

    const parsed = parseNostrYoEvent(ev);
    expect(parsed).toEqual({
      targetPubkey: MY_PK,
      targetEventId: KIND0_ID,
      emojiUrl: VALID_URL,
      relayHint: 'wss://relay.example.com'
    });
  });

  it('accepts legacy nostr-yo events without ["t", "yo"] tag and without e tag 4th element', () => {
    const legacyEv = makeValidYo({
      tags: [
        ['e', KIND0_ID],
        ['p', MY_PK],
        ['k', '0'],
        ['emoji', 'yo', VALID_URL]
      ]
    });
    expect(isNostrYoEvent(legacyEv)).toBe(true);
    expect(isNostrYo(legacyEv, MY_PK)).toBe(true);
    expect(canReplyNostrYo(legacyEv, MY_PK, false)).toBe(true);
  });

  it('validates emoji URL strictly (https only, no credentials, max 2048 chars)', () => {
    expect(isValidYoEmojiUrl('https://example.com/yo.png')).toBe(true);
    expect(isValidYoEmojiUrl('http://example.com/yo.png')).toBe(false);
    expect(isValidYoEmojiUrl('javascript:alert(1)')).toBe(false);
    expect(isValidYoEmojiUrl('https://user:pass@example.com/yo.png')).toBe(false);
    expect(isValidYoEmojiUrl('https://user@example.com/yo.png')).toBe(false);
    expect(isValidYoEmojiUrl('https://:pass@example.com/yo.png')).toBe(false);
    expect(isValidYoEmojiUrl('https://example.com/yo.png ')).toBe(false);

    const exact2048 = 'https://example.com/' + 'x'.repeat(2048 - 'https://example.com/'.length);
    expect(exact2048.length).toBe(2048);
    expect(isValidYoEmojiUrl(exact2048)).toBe(true);

    const over2048 = exact2048 + 'x';
    expect(over2048.length).toBe(2049);
    expect(isValidYoEmojiUrl(over2048)).toBe(false);

    const badUrlEv = makeValidYo({
      tags: [
        ['e', KIND0_ID],
        ['p', MY_PK],
        ['k', '0'],
        ['emoji', 'yo', 'https://user:pass@example.com/yo.png']
      ]
    });
    expect(isNostrYoEvent(badUrlEv)).toBe(false);
    expect(isNostrYo(badUrlEv, MY_PK)).toBe(false);

    const overLenEv = makeValidYo({
      tags: [
        ['e', KIND0_ID],
        ['p', MY_PK],
        ['k', '0'],
        ['emoji', 'yo', over2048]
      ]
    });
    expect(isNostrYo(overLenEv, MY_PK)).toBe(false);
  });

  it('rejects multiple p, e, or emoji tags', () => {
    const multiP = makeValidYo({
      tags: [
        ['e', KIND0_ID],
        ['p', MY_PK],
        ['p', THIRD_PK],
        ['k', '0'],
        ['emoji', 'yo', VALID_URL]
      ]
    });
    expect(isNostrYoEvent(multiP)).toBe(false);

    const multiE = makeValidYo({
      tags: [
        ['e', KIND0_ID],
        ['e', KIND0_ID_2],
        ['p', MY_PK],
        ['k', '0'],
        ['emoji', 'yo', VALID_URL]
      ]
    });
    expect(isNostrYoEvent(multiE)).toBe(false);

    const multiEmoji = makeValidYo({
      tags: [
        ['e', KIND0_ID],
        ['p', MY_PK],
        ['k', '0'],
        ['emoji', 'yo', VALID_URL],
        ['emoji', 'other', VALID_URL]
      ]
    });
    expect(isNostrYoEvent(multiEmoji)).toBe(false);
  });

  it('rejects events with an "a" tag, missing k="0", mismatched e tag pubkey hint, or wrong content/kind', () => {
    const withATag = makeValidYo({
      tags: [
        ['e', KIND0_ID],
        ['p', MY_PK],
        ['k', '0'],
        ['a', `30023:${MY_PK}:slug`],
        ['emoji', 'yo', VALID_URL]
      ]
    });
    expect(isNostrYoEvent(withATag)).toBe(false);

    const wrongK = makeValidYo({
      tags: [
        ['e', KIND0_ID],
        ['p', MY_PK],
        ['k', '1'],
        ['emoji', 'yo', VALID_URL]
      ]
    });
    expect(isNostrYoEvent(wrongK)).toBe(false);

    const mismatchedEHint = makeValidYo({
      tags: [
        ['e', KIND0_ID, 'wss://relay.example.com', THIRD_PK],
        ['p', MY_PK],
        ['k', '0'],
        ['emoji', 'yo', VALID_URL]
      ]
    });
    expect(isNostrYoEvent(mismatchedEHint)).toBe(false);

    expect(isNostrYoEvent(makeValidYo({ content: 'yo' }))).toBe(false);
    expect(isNostrYoEvent(makeValidYo({ kind: 1 }))).toBe(false);
  });

  it('distinguishes self-sent Yo!, third-party Yo!, and read-only mode', () => {
    // 自分自身から自分宛ての Yo!
    const selfSent = makeValidYo({ pubkey: MY_PK });
    expect(isNostrYoEvent(selfSent)).toBe(true);
    expect(isNostrYo(selfSent, MY_PK)).toBe(true);
    expect(canReplyNostrYo(selfSent, MY_PK, false)).toBe(false);

    // 他人同士の Yo!（ホーム上のイベント等）
    const thirdParty = makeValidYo({
      pubkey: OTHER_PK,
      tags: [
        ['e', KIND0_ID, 'wss://relay.example.com', THIRD_PK],
        ['p', THIRD_PK],
        ['k', '0'],
        ['emoji', 'yo', VALID_URL]
      ]
    });
    expect(isNostrYoEvent(thirdParty)).toBe(true);
    expect(isNostrYo(thirdParty, MY_PK)).toBe(false);
    expect(canReplyNostrYo(thirdParty, MY_PK, false)).toBe(false);

    // 読み取り専用アカウント
    const validIncoming = makeValidYo();
    expect(canReplyNostrYo(validIncoming, MY_PK, true)).toBe(false);

    // 未ログイン
    expect(isNostrYo(validIncoming, '')).toBe(false);
    expect(canReplyNostrYo(validIncoming, '', false)).toBe(false);
  });
});
