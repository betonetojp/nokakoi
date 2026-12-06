// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  configureAppContext,
  resetAppContextForTests
} from '../../core/app-context.js';
import { enrichDraftTagsFromContent, buildContentWarningTag } from './actions.js';

describe('CW (content-warning) タグ付与', () => {
  const myPubkey = 'a'.repeat(64);

  beforeEach(() => {
    resetAppContextForTests();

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
    delete window.getComposerCw;

    const state = {
      signer: 'nip07',
      pubkey: myPubkey,
      relays: [{ url: 'wss://relay.example.com/', read: true, write: true }],
      profiles: new Map(),
      feeds: {
        home: { list: [], map: new Map() },
        global: { list: [], map: new Map() }
      },
      eventCache: new Map(),
      pool: { publish: vi.fn(() => []) }
    };
    configureAppContext({
      state,
      settingsManager: { get: () => undefined },
      customEmojis: new Map()
    });
  });

  afterEach(() => {
    delete window.getComposerCw;
  });

  it('buildContentWarningTag: 無効なら null、理由なしはタグのみ、理由は前後空白を除く', () => {
    expect(buildContentWarningTag(null)).toBe(null);
    expect(buildContentWarningTag({ enabled: false, reason: 'x' })).toBe(null);
    expect(buildContentWarningTag({ enabled: true, reason: '' })).toEqual(['content-warning']);
    expect(buildContentWarningTag({ enabled: true, reason: '  ネタバレ  ' })).toEqual(['content-warning', 'ネタバレ']);
  });

  it('enrichDraftTagsFromContent: コンポーザーで CW が有効ならタグが付く', () => {
    window.getComposerCw = () => ({ enabled: true, reason: 'カード表示用' });
    const draft = { kind: 1, content: 'nostr:naddr1...', tags: [] };
    enrichDraftTagsFromContent(draft);
    expect(draft.tags).toContainEqual(['content-warning', 'カード表示用']);
  });

  it('enrichDraftTagsFromContent: CW が無効ならタグは付かない', () => {
    window.getComposerCw = () => null;
    const draft = { kind: 1, content: 'ふつうの投稿', tags: [] };
    enrichDraftTagsFromContent(draft);
    expect(draft.tags.some(t => t[0] === 'content-warning')).toBe(false);
  });

  it('enrichDraftTagsFromContent: 既に CW タグがある場合は二重に付けない', () => {
    window.getComposerCw = () => ({ enabled: true, reason: 'あとから' });
    const draft = { kind: 1, content: '本文', tags: [['content-warning', '先にあった理由']] };
    enrichDraftTagsFromContent(draft);
    const cws = draft.tags.filter(t => t[0] === 'content-warning');
    expect(cws).toEqual([['content-warning', '先にあった理由']]);
  });
});
