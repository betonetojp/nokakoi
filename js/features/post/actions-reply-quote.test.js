// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { nip19 } from 'nostr-tools';
import {
  configureAppContext,
  resetAppContextForTests,
  setCustomEmojis
} from '../../core/app-context.js';
import { addCustomEmojiVariant } from '../emoji/custom-emoji-store.js';
import { enrichDraftTagsFromContent, replyToEvent, reactToEvent, repostEvent } from './actions.js';

describe('replyToEvent & enrichDraftTagsFromContent (Quote Mode, NIP-30 Emojis, NIP-10/22 Threading)', () => {
  const myPubkey = 'a'.repeat(64);
  const bobPubkey = 'b'.repeat(64);
  const carolPubkey = 'c'.repeat(64);
  const rootPubkey = 'd'.repeat(64);
  let publishedEvents;
  let state;
  let settingsMap;

  beforeEach(() => {
    resetAppContextForTests();
    publishedEvents = [];
    settingsMap = new Map();

    const storageMap = new Map([['pubkey', myPubkey]]);
    Object.defineProperty(window, 'localStorage', {
      value: {
        getItem: vi.fn((k) => storageMap.has(k) ? storageMap.get(k) : null),
        setItem: vi.fn((k, v) => storageMap.set(k, String(v))),
        removeItem: vi.fn((k) => storageMap.delete(k)),
        clear: vi.fn(() => storageMap.clear())
      },
      configurable: true,
      writable: true
    });

    window.nostr = {
      getPublicKey: vi.fn(async () => myPubkey),
      signEvent: vi.fn(async (draft) => ({
        ...draft,
        pubkey: myPubkey,
        id: 'f'.repeat(64),
        sig: 'e'.repeat(128)
      }))
    };
    window.__nokakoiQuoteMode = false;
    delete window.getQuoteMode;
    delete window.__nostrState;
    window.alert = vi.fn();

    const emojis = new Map();
    addCustomEmojiVariant(emojis, 'blobcat', 'https://example.com/blobcat.png');
    setCustomEmojis(emojis);

    const settingsManager = {
      get: (k) => settingsMap.get(k)
    };

    state = {
      signer: 'nip07',
      pubkey: myPubkey,
      relays: [{ url: 'wss://relay.example.com/', read: true, write: true }],
      profiles: new Map(),
      feeds: {
        home: { list: [], map: new Map() },
        global: { list: [], map: new Map() }
      },
      eventCache: new Map(),
      pool: {
        publish: vi.fn((_relays, ev) => {
          publishedEvents.push(ev);
          return [Promise.resolve('ok')];
        })
      }
    };

    configureAppContext({ state, settingsManager, customEmojis: emojis });
  });

  afterEach(() => {
    resetAppContextForTests();
    delete window.nostr;
    delete window.getQuoteMode;
    window.__nokakoiQuoteMode = false;
    vi.restoreAllMocks();
  });

  it('sends kind:1 quote with q tag and NIP-30 emoji tag even when alwaysUseNip22Comment is true or target is kind:1111', async () => {
    settingsMap.set('alwaysUseNip22Comment', true);
    window.getQuoteMode = () => true;

    const targetEv = {
      id: '1'.repeat(64),
      pubkey: bobPubkey,
      kind: 1111,
      content: 'NIP-22 comment',
      tags: [['E', '2'.repeat(64), 'wss://relay.example.com/', rootPubkey]]
    };

    const ok = await replyToEvent(state, targetEv, 'Look at this :blobcat: #nostr');
    expect(ok).toBe(true);
    expect(publishedEvents).toHaveLength(1);

    const sent = publishedEvents[0];
    expect(sent.kind).toBe(1);
    expect(sent.tags).toContainEqual(['q', targetEv.id, '', bobPubkey]);
    expect(sent.tags).toContainEqual(['emoji', 'blobcat', 'https://example.com/blobcat.png']);
    expect(sent.tags).toContainEqual(['t', 'nostr']);
    expect(sent.tags.some(t => t[0] === 'E')).toBe(false);
  });

  it('sends kind:1 quote when quoting a kind:42 channel message outside an open channel chat', async () => {
    window.getQuoteMode = () => true;
    window.isChannelChatOpen = () => false;

    const channelMsg = {
      id: '3'.repeat(64),
      pubkey: bobPubkey,
      kind: 42,
      content: 'channel hello',
      tags: [['e', '4'.repeat(64), 'wss://relay.example.com/', 'root']]
    };

    const ok = await replyToEvent(state, channelMsg, 'Quoting channel msg :blobcat:');
    expect(ok).toBe(true);
    expect(publishedEvents).toHaveLength(1);
    expect(publishedEvents[0].kind).toBe(1);
    expect(publishedEvents[0].tags).toContainEqual(['q', channelMsg.id, '', bobPubkey]);
    expect(publishedEvents[0].tags).toContainEqual(['emoji', 'blobcat', 'https://example.com/blobcat.png']);
    delete window.isChannelChatOpen;
  });

  it('enriches kind:1111 NIP-22 comments with hashtag and custom emoji tags', () => {
    const draft = {
      kind: 1111,
      content: 'Nice comment :blobcat: #NIP22',
      tags: []
    };
    enrichDraftTagsFromContent(draft);

    expect(draft.tags).toContainEqual(['t', 'nip22']);
    expect(draft.tags).toContainEqual(['emoji', 'blobcat', 'https://example.com/blobcat.png']);
  });

  it('omits NIP-22 root P when root author is toggled off via includedPubkeys', async () => {
    settingsMap.set('alwaysUseNip22Comment', true);
    const rootId = '2'.repeat(64);
    const targetEv = {
      id: '1'.repeat(64),
      pubkey: bobPubkey,
      kind: 1,
      content: 'Parent note',
      tags: [
        ['e', rootId, 'wss://relay.example.com/', 'root', rootPubkey],
        ['p', rootPubkey]
      ]
    };
    state.eventCache.set(rootId, {
      id: rootId,
      pubkey: rootPubkey,
      kind: 1,
      content: 'Root',
      tags: []
    });

    const ok = await replyToEvent(state, targetEv, 'reply without root notify', {
      includedPubkeys: new Set([bobPubkey])
    });
    expect(ok).toBe(true);
    const sent = publishedEvents[0];
    expect(sent.kind).toBe(1111);
    expect(sent.tags.some(t => t[0] === 'P' && t[1] === rootPubkey)).toBe(false);
    expect(sent.tags).toContainEqual(expect.arrayContaining(['p', bobPubkey]));
  });

  it('adds NIP-22 root P and extra p when toggled on via includedPubkeys', async () => {
    settingsMap.set('alwaysUseNip22Comment', true);
    const rootId = '2'.repeat(64);
    const targetEv = {
      id: '1'.repeat(64),
      pubkey: bobPubkey,
      kind: 1,
      content: 'Parent note',
      tags: [
        ['e', rootId, 'wss://relay.example.com/', 'root', rootPubkey],
        ['p', rootPubkey],
        ['p', carolPubkey]
      ]
    };
    state.eventCache.set(rootId, {
      id: rootId,
      pubkey: rootPubkey,
      kind: 1,
      content: 'Root',
      tags: []
    });

    const ok = await replyToEvent(state, targetEv, 'reply with notifies', {
      includedPubkeys: new Set([bobPubkey, rootPubkey, carolPubkey])
    });
    expect(ok).toBe(true);
    const sent = publishedEvents[0];
    expect(sent.kind).toBe(1111);
    expect(sent.tags.some(t => t[0] === 'P' && t[1] === rootPubkey)).toBe(true);
    expect(sent.tags.some(t => t[0] === 'p' && t[1] === bobPubkey)).toBe(true);
    expect(sent.tags.some(t => t[0] === 'p' && t[1] === carolPubkey)).toBe(true);
  });

  it('does not promote parent mention e-tag to root in NIP-10 reply and inherits thread p tags', async () => {
    const citedId = '9'.repeat(64);
    const parentTopLevelWithMention = {
      id: '5'.repeat(64),
      pubkey: bobPubkey,
      kind: 1,
      content: 'Top-level post citing another note',
      tags: [
        ['e', citedId, 'wss://relay.example.com/', 'mention'],
        ['p', carolPubkey]
      ]
    };

    const ok = await replyToEvent(state, parentTopLevelWithMention, 'Replying to top-level :blobcat:');
    expect(ok).toBe(true);
    expect(publishedEvents).toHaveLength(1);

    const sent = publishedEvents[0];
    expect(sent.kind).toBe(1);
    const eTags = sent.tags.filter(t => t[0] === 'e');
    expect(eTags).toEqual([
      ['e', parentTopLevelWithMention.id, '', 'root', bobPubkey]
    ]);
    expect(sent.tags).toContainEqual(['p', carolPubkey]);
    expect(sent.tags).toContainEqual(['p', bobPubkey, '']);
    expect(sent.tags).toContainEqual(['emoji', 'blobcat', 'https://example.com/blobcat.png']);
  });

  it('keeps NIP-22 root P when rootPubkey equals target author even with includedPubkeys', async () => {
    settingsMap.set('alwaysUseNip22Comment', true);
    const rootId = '2'.repeat(64);
    const targetEv = {
      id: '1'.repeat(64),
      pubkey: bobPubkey,
      kind: 1111,
      content: 'Self-reply comment',
      tags: [
        ['E', rootId, 'wss://relay.example.com/', ''],
        ['P', bobPubkey],
        ['K', '1']
      ]
    };

    const ok = await replyToEvent(state, targetEv, 'replying to self-comment', {
      includedPubkeys: new Set([bobPubkey])
    });
    expect(ok).toBe(true);
    const sent = publishedEvents[0];
    expect(sent.kind).toBe(1111);
    expect(sent.tags).toContainEqual(expect.arrayContaining(['E', rootId, expect.any(String), bobPubkey]));
    expect(sent.tags).toContainEqual(expect.arrayContaining(['K', '1']));
    expect(sent.tags).toContainEqual(expect.arrayContaining(['P', bobPubkey]));
    expect(sent.tags).toContainEqual(expect.arrayContaining(['p', bobPubkey]));
  });

  it('defaults NIP-22 K to 1 for uncached 3-element NIP-10 root e-tag and emits A/a tags for addressable targets and nested comments', async () => {
    settingsMap.set('alwaysUseNip22Comment', true);
    const rootId = '7'.repeat(64);
    const nip10Target = {
      id: '6'.repeat(64),
      pubkey: bobPubkey,
      kind: 1,
      content: 'NIP-10 reply',
      tags: [['e', rootId, 'root']]
    };

    expect(await replyToEvent(state, nip10Target, 'comment on nip10')).toBe(true);
    expect(publishedEvents[0].tags).toContainEqual(['K', '1']);

    const articleEv = {
      id: '8'.repeat(64),
      pubkey: bobPubkey,
      kind: 30023,
      content: 'Long-form article',
      tags: [['d', 'hello-world']]
    };
    const coord = `30023:${bobPubkey}:hello-world`;

    expect(await replyToEvent(state, articleEv, 'top-level comment on article')).toBe(true);
    const topComment = publishedEvents[1];
    expect(topComment.kind).toBe(1111);
    expect(topComment.tags).toContainEqual(['A', coord, '']);
    expect(topComment.tags).toContainEqual(['K', '30023']);
    expect(topComment.tags).toContainEqual(['P', bobPubkey, '']);
    expect(topComment.tags).toContainEqual(['a', coord, '']);
    expect(topComment.tags).toContainEqual(['e', articleEv.id, '', bobPubkey]);
    expect(topComment.tags).toContainEqual(['k', '30023']);
    expect(topComment.tags).toContainEqual(['p', bobPubkey, '']);

    const nestedComment = {
      id: '9'.repeat(64),
      pubkey: carolPubkey,
      kind: 1111,
      content: 'Comment on article',
      tags: [['A', coord, 'wss://relay.example.com/']]
    };
    expect(await replyToEvent(state, nestedComment, 'reply to article comment')).toBe(true);
    const nestedReply = publishedEvents[2];
    expect(nestedReply.kind).toBe(1111);
    expect(nestedReply.tags).toContainEqual(['A', coord, 'wss://relay.example.com/']);
    expect(nestedReply.tags).toContainEqual(['K', '30023']);
    expect(nestedReply.tags).toContainEqual(['P', bobPubkey, 'wss://relay.example.com/']);
    expect(nestedReply.tags).toContainEqual(['e', nestedComment.id, '', carolPubkey]);
    expect(nestedReply.tags).toContainEqual(['k', '1111']);
    expect(nestedReply.tags).toContainEqual(['p', carolPubkey, '']);
  });

  it('handles NIP-18 naddr quote tags, quoteMode addressable q-tag, and kind:16 repost a-tag with empty content', async () => {
    const coord = `30023:${bobPubkey}:my-post`;
    const naddr = nip19.naddrEncode({
      kind: 30023,
      pubkey: bobPubkey,
      identifier: 'my-post',
      relays: ['wss://relay.example.com/']
    });
    const draft = { kind: 1, content: `Check nostr:${naddr}`, tags: [] };
    enrichDraftTagsFromContent(draft);
    expect(draft.tags).toContainEqual(['q', coord, 'wss://relay.example.com/']);

    const articleEv = {
      id: '8'.repeat(64),
      pubkey: bobPubkey,
      kind: 30023,
      content: 'Article',
      tags: [['d', 'my-post']]
    };
    window.getQuoteMode = () => true;
    expect(await replyToEvent(state, articleEv, 'Quoting article')).toBe(true);
    expect(publishedEvents[0].tags).toContainEqual(['q', coord]);

    expect(await repostEvent(state, articleEv)).toBe(true);
    const repost = publishedEvents[1];
    expect(repost.kind).toBe(16);
    expect(repost.content).toBe('');
    expect(repost.tags).toContainEqual(['k', '30023']);
    expect(repost.tags).toContainEqual(['a', coord, '']);
  });

  it('emits 4-element e-tag with pubkey and a-tag for addressable events in NIP-25 reactions', async () => {
    const articleEv = {
      id: '8'.repeat(64),
      pubkey: bobPubkey,
      kind: 30023,
      content: 'Article',
      tags: [['d', 'react-me']]
    };
    const coord = `30023:${bobPubkey}:react-me`;
    expect(await reactToEvent(state, articleEv, '+')).toBe(true);
    expect(publishedEvents[0].kind).toBe(7);
    expect(publishedEvents[0].tags).toContainEqual(['e', articleEv.id, '', bobPubkey]);
    expect(publishedEvents[0].tags).toContainEqual(['a', coord, '']);
    expect(publishedEvents[0].tags).toContainEqual(['k', '30023']);
  });
});
