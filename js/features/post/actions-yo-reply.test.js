// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  showToast: vi.fn(),
  signerHasKey: vi.fn(() => true),
  signerSign: vi.fn(),
  getWriteRelays: vi.fn(() => ['wss://write.example.com']),
  getReadRelays: vi.fn(() => ['wss://read.example.com']),
  getBestRelayHint: vi.fn(() => 'wss://hint.example.com/')
}));

vi.mock('../../utils/i18n.js', () => ({
  t: (k) => k
}));

vi.mock('../../utils/utils.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    showToast: mocks.showToast,
    awaitAny: vi.fn(async (pubs) => Promise.all(pubs))
  };
});

vi.mock('../../core/signer.js', () => ({
  signer: {
    hasKey: mocks.signerHasKey,
    sign: mocks.signerSign
  }
}));

vi.mock('../../core/relay.js', () => ({
  getWriteRelays: mocks.getWriteRelays,
  getReadRelays: mocks.getReadRelays,
  getBestRelayHint: mocks.getBestRelayHint,
  profileIndexerRelays: ['wss://indexer.example.com']
}));

import { replyWithNostrYo } from './actions.js';

const MY_PK = '1'.repeat(64);
const SENDER_PK = '2'.repeat(64);
const OLD_KIND0_ID = 'a'.repeat(64);
const LATEST_KIND0_ID = 'b'.repeat(64);
const RECEIVED_KIND0_ID = 'c'.repeat(64);
const YO_EMOJI_URL = 'https://example.com/emoji/yo.png';

function makeReceivedYo() {
  return {
    id: 'd'.repeat(64),
    kind: 7,
    pubkey: SENDER_PK,
    created_at: 1700000100,
    content: ':yo:',
    tags: [
      ['e', RECEIVED_KIND0_ID, 'wss://relay.example.com', MY_PK],
      ['p', MY_PK, 'wss://relay.example.com'],
      ['k', '0'],
      ['emoji', 'yo', YO_EMOJI_URL]
    ]
  };
}

describe('replyWithNostrYo', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    delete window.__nostrState;
    localStorage.setItem('pubkey', MY_PK);
    mocks.signerHasKey.mockReturnValue(true);
    mocks.signerSign.mockImplementation((draft) => ({
      ...draft,
      id: 'f'.repeat(64),
      sig: '0'.repeat(128)
    }));
  });

  it('builds and publishes a SPEC.md compliant kind:7 Yo! reply targeting the sender latest kind:0', async () => {
    localStorage.setItem('appSettings', JSON.stringify({ attachClientName: true, clientName: 'nokakoi' }));

    const querySync = vi.fn().mockResolvedValue([
      { id: OLD_KIND0_ID, kind: 0, pubkey: SENDER_PK, created_at: 1700000000, content: '{"name":"old"}', tags: [] },
      { id: LATEST_KIND0_ID, kind: 0, pubkey: SENDER_PK, created_at: 1700000500, content: '{"name":"latest"}', tags: [] },
      // 無関係なユーザーの kind:0 や不正 ID は無視されるべき
      { id: 'e'.repeat(64), kind: 0, pubkey: '9'.repeat(64), created_at: 1800000000, content: '{}', tags: [] },
      { id: 'not-hex', kind: 0, pubkey: SENDER_PK, created_at: 1900000000, content: '{}', tags: [] }
    ]);
    const publish = vi.fn().mockReturnValue([Promise.resolve()]);

    const state = {
      pubkey: MY_PK,
      signer: 'nsec',
      relays: [],
      eventCache: new Map(),
      feeds: {},
      pool: { querySync, publish }
    };

    const ok = await replyWithNostrYo(state, makeReceivedYo());
    expect(ok).toBe(true);
    expect(querySync).toHaveBeenCalledWith(
      ['wss://read.example.com'],
      { kinds: [0], authors: [SENDER_PK], limit: 10 },
      { maxWait: 3000 }
    );
    expect(publish).toHaveBeenCalledTimes(1);

    const [relaysArg, signedEvent] = publish.mock.calls[0];
    expect(relaysArg).toEqual(['wss://write.example.com']);
    expect(signedEvent.kind).toBe(7);
    expect(signedEvent.content).toBe(':yo:');
    expect(signedEvent.pubkey).toBe(MY_PK);

    const eTags = signedEvent.tags.filter((tag) => tag[0] === 'e');
    const pTags = signedEvent.tags.filter((tag) => tag[0] === 'p');
    const kTags = signedEvent.tags.filter((tag) => tag[0] === 'k');
    const emojiTags = signedEvent.tags.filter((tag) => tag[0] === 'emoji');
    const tTags = signedEvent.tags.filter((tag) => tag[0] === 't');
    const aTags = signedEvent.tags.filter((tag) => tag[0] === 'a');
    const clientTags = signedEvent.tags.filter((tag) => tag[0] === 'client');

    expect(eTags).toEqual([['e', LATEST_KIND0_ID, 'wss://hint.example.com/', SENDER_PK]]);
    expect(pTags).toEqual([['p', SENDER_PK, 'wss://hint.example.com/']]);
    expect(kTags).toEqual([['k', '0']]);
    expect(emojiTags).toEqual([['emoji', 'yo', YO_EMOJI_URL]]);
    expect(tTags).toEqual([['t', 'yo']]);
    expect(aTags).toEqual([]);
    expect(clientTags.length).toBe(1);
    expect(clientTags[0][1]).toBe('nokakoi');
  });

  it('omits client tag when attachClientName setting is false', async () => {
    localStorage.setItem('appSettings', JSON.stringify({ attachClientName: false }));

    const publish = vi.fn().mockReturnValue([Promise.resolve()]);
    const state = {
      pubkey: MY_PK,
      signer: 'nsec',
      relays: [],
      eventCache: new Map([
        [LATEST_KIND0_ID, { id: LATEST_KIND0_ID, kind: 0, pubkey: SENDER_PK, created_at: 1700000500, content: '{}', tags: [] }]
      ]),
      feeds: {},
      pool: { querySync: vi.fn().mockResolvedValue([]), publish }
    };

    const ok = await replyWithNostrYo(state, makeReceivedYo());
    expect(ok).toBe(true);
    const signedEvent = publish.mock.calls[0][1];
    expect(signedEvent.tags.some((tag) => tag[0] === 'client')).toBe(false);
  });

  it('aborts and notifies error when recipient kind:0 cannot be fetched', async () => {
    const querySync = vi.fn().mockResolvedValue([]);
    const publish = vi.fn();
    const state = {
      pubkey: MY_PK,
      signer: 'nsec',
      relays: [],
      eventCache: new Map(),
      feeds: {},
      pool: { querySync, publish }
    };

    const ok = await replyWithNostrYo(state, makeReceivedYo());
    expect(ok).toBe(false);
    expect(publish).not.toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenCalledWith('yo.profile_not_found', expect.objectContaining({ type: 'error' }));
  });

  it('blocks sending for read-only accounts', async () => {
    const publish = vi.fn();
    const state = {
      pubkey: MY_PK,
      signer: 'read-only',
      relays: [],
      eventCache: new Map(),
      feeds: {},
      pool: { querySync: vi.fn(), publish }
    };

    const ok = await replyWithNostrYo(state, makeReceivedYo());
    expect(ok).toBe(false);
    expect(publish).not.toHaveBeenCalled();
    expect(mocks.showToast).toHaveBeenCalledWith('readonly.action_blocked', expect.objectContaining({ type: 'error' }));
  });
});
