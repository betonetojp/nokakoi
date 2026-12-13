import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getReadRelays: vi.fn(() => ['wss://relay.example']),
  setupFeedFetcher: vi.fn(),
  subOnce: vi.fn(),
  unsubscribeAll: vi.fn(),
  isIncomingZapReceiptFor: vi.fn(() => false),
  isOutgoingZapReceiptFor: vi.fn(() => false)
}));

vi.mock('../../core/state.js', () => ({
  insertEventSorted: vi.fn(),
  findEventById: vi.fn(),
  clearFeed: vi.fn()
}));
vi.mock('../../core/relay.js', () => ({
  getReadRelays: mocks.getReadRelays,
  subOnce: mocks.subOnce,
  relayConnect: vi.fn(() => true),
  unsubscribeAll: mocks.unsubscribeAll,
  cancelInactiveTabOneshots: vi.fn()
}));
vi.mock('./feed-fetcher.js', () => ({
  setupFeedFetcher: mocks.setupFeedFetcher,
  updatePerFilterUntil: vi.fn()
}));
vi.mock('../emoji/custom-emoji-sub.js', () => ({
  setupCustomEmojiSubscription: vi.fn(),
  scheduleCustomEmojiSubscription: vi.fn()
}));
vi.mock('./feed-renderer.js', () => ({
  renderFeed: vi.fn(),
  scheduleRender: vi.fn(),
  userKind7Memory: new Map(),
  feedLoadState: {}
}));
vi.mock('../channel/channel.js', () => ({ pickChannelRootId: vi.fn(), prefetchChannelMetadata: vi.fn() }));
vi.mock('../profile/profile.js', () => ({
  updateUserStatusDom: vi.fn(),
  updateNameDom: vi.fn(),
  loadProfile: vi.fn()
}));
vi.mock('../../ui/renderer.js', () => ({ applyReactionToButton: vi.fn() }));
vi.mock('../../utils/notification.js', () => ({
  showFeedNotification: vi.fn(),
  sanitizeNotificationBody: vi.fn(),
  ensureNotificationPermission: vi.fn(),
  shouldShowBrowserNotification: vi.fn(),
  normalizeMentionNotificationMode: vi.fn(),
  _notifiedEventIds: new Set()
}));
vi.mock('../../utils/i18n.js', () => ({ t: vi.fn((key) => key) }));
vi.mock('../../core/nostr-compat.js', () => ({
  getNip19: vi.fn(() => ({ npubEncode: vi.fn() })),
  getSimplePool: vi.fn(),
  getNostrTools: vi.fn(() => ({}))
}));
vi.mock('../../ui/ui-setup.js', () => ({ checkMentionBlink: vi.fn() }));
vi.mock('../../utils/utils.js', () => ({ setStatus: vi.fn() }));
vi.mock('./omochat-lifecycle.js', () => ({
  shouldConnectOmochatOnBoot: vi.fn(() => true),
  shouldLoadOmochatHistory: vi.fn(() => false)
}));
vi.mock('./feed-filters.js', () => ({
  buildHomeLoadMoreFiltersForGlobalMerge: vi.fn(() => []),
  getFeedBaseFilters: vi.fn(() => []),
  buildHomeLoadMoreFilters: vi.fn(() => []),
  buildOutgoingZapReceiptFilter: vi.fn((pubkey, extra = {}) => (
    pubkey ? { kinds: [9735], '#P': [pubkey], ...extra } : null
  ))
}));
vi.mock('../zap/zap.js', () => ({
  applyZapReceiptToZappedState: vi.fn(),
  isIncomingZapReceiptFor: mocks.isIncomingZapReceiptFor,
  isOutgoingZapReceiptFor: mocks.isOutgoingZapReceiptFor
}));

import { clearFeed } from '../../core/state.js';
import { feedLoadState } from './feed-renderer.js';
import { checkMentionBlink } from '../../ui/ui-setup.js';
import {
  initFeedManager,
  restartFeeds,
  setupBitchatFeed,
  setupGlobalFeed,
  setupSingleFeed,
  scheduleMentionsPrefetch,
  getRenderSettingsWithUiState,
  addToFeed,
  finalizeMergedGlobalFeed,
  handleTabChange
} from './feed-manager.js';

// notification-sync は feed-manager から動的 import される。実物は
// state.pool.subscribeMany 前提で非同期にリレー取得を行い、失敗時の
// console.warn がテスト終了後 (ワーカー teardown 中) に届くと vitest の
// ログ転送競合 (EnvironmentTeardownError) で CI が落ちることがあるため、
// このファイルでは同期処理をモックにして検証対象から外す。
vi.mock('../notifications/notification-sync.js', () => ({
  NOTIFICATION_SYNC_KIND: 30078,
  NOTIFICATION_SYNC_D_TAG: 'nokakoi/notifications',
  parseMentionLastViewedContent: vi.fn(() => null),
  buildMentionLastViewedContent: vi.fn(() => ''),
  isNotificationSyncEvent: vi.fn(() => false),
  mergeMentionLastViewed: vi.fn((local) => local),
  syncMentionLastViewedFromRelay: vi.fn(() => Promise.resolve(false)),
  scheduleMentionLastViewedPublish: vi.fn(),
  markMentionLastViewedSynced: vi.fn()
}));

function createSettings(values) {
  return {
    settings: values,
    get: vi.fn((key) => values[key]),
    set: vi.fn((key, val) => { values[key] = val; }),
    saveUserReaction: vi.fn()
  };
}

function createFeed() {
  return { list: [], map: new Map() };
}

function createStartupState() {
  return {
    pool: {},
    relays: ['wss://relay.example'],
    subs: new Map(),
    feeds: {
      home: createFeed(),
      global: createFeed(),
      mentions: createFeed(),
      me: createFeed(),
      bitchat: createFeed()
    },
    followPetnames: new Map(),
    profiles: new Map(),
    userStatuses: new Map()
  };
}

describe('feed manager startup lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    mocks.getReadRelays.mockReturnValue(['wss://relay.example']);
    const values = new Map([['pubkey', 'me']]);
    globalThis.localStorage = {
      getItem: vi.fn((key) => values.get(key) ?? null),
      setItem: vi.fn((key, value) => values.set(key, String(value))),
      removeItem: vi.fn((key) => values.delete(key))
    };
    globalThis.window = {
      __nokakoiMuteList: {},
      __mentionsInitialLoading: false,
      dispatchEvent: vi.fn()
    };
    globalThis.document = {
      querySelector: vi.fn(() => ({ dataset: { tab: 'global' } })),
      getElementById: vi.fn(() => null)
    };
    mocks.setupFeedFetcher.mockImplementation((opts) => ({
      feedId: opts.feedId,
      stopHist: vi.fn(),
      stopLive: vi.fn(),
      controller: { abort: vi.fn() }
    }));
    mocks.subOnce.mockImplementation((_state, key, _filters, callback) => {
      if (key === 'follows') {
        callback({ id: 'follows', tags: [['p', 'friend']] });
      }
      return vi.fn();
    });
  });

  it('keeps one global, home, and bitchat fetcher when startup events overlap', () => {
    const state = {
      pool: {},
      relays: ['wss://relay.example'],
      subs: new Map(),
      feeds: {
        home: createFeed(),
        global: createFeed(),
        mentions: createFeed(),
        me: createFeed(),
        bitchat: createFeed()
      },
      followPetnames: new Map(),
      profiles: new Map(),
      userStatuses: new Map()
    };
    const settings = createSettings({
      globalMergeHome: false,
      globalRelay: ['wss://global.example'],
      showMusicStatus: false,
      showOmochat: true,
      showHomeOmochat: false,
      omochatAutoRelays: true,
      omochatComputedRelays: ['wss://omochat.example'],
      omochatGeohash: 'xn'
    });
    initFeedManager(state, settings);

    expect(restartFeeds(false)).toBe(true);
    expect(restartFeeds(false)).toBe(false);
    setupGlobalFeed();
    setupBitchatFeed();
    setupBitchatFeed();
    vi.advanceTimersByTime(1500);

    const feedIds = mocks.setupFeedFetcher.mock.calls.map(([opts]) => opts.feedId);
    expect(feedIds.filter((id) => id === 'global')).toHaveLength(1);
    expect(feedIds.filter((id) => id === 'home')).toHaveLength(1);
    expect(feedIds.filter((id) => id === 'bitchat')).toHaveLength(1);
    const bitchatOptions = mocks.setupFeedFetcher.mock.calls.find(([opts]) => opts.feedId === 'bitchat')[0];
    expect(bitchatOptions.histFilters).toEqual([]);
    expect(bitchatOptions.liveFilters).toHaveLength(1);
  });

  it('replaces bitchat only when its effective settings change', () => {
    const state = {
      pool: {},
      relays: ['wss://relay.example'],
      subs: new Map(),
      feeds: { home: createFeed(), global: createFeed(), bitchat: createFeed() }
    };
    const values = {
      showOmochat: true,
      showHomeOmochat: false,
      omochatAutoRelays: true,
      omochatComputedRelays: ['wss://one.example'],
      omochatGeohash: 'xn'
    };
    const settings = createSettings(values);
    initFeedManager(state, settings);

    const first = setupBitchatFeed();
    expect(setupBitchatFeed()).toBe(first);
    expect(mocks.setupFeedFetcher).toHaveBeenCalledTimes(1);

    values.omochatComputedRelays = ['wss://two.example'];
    const second = setupBitchatFeed();
    expect(second).not.toBe(first);
    expect(mocks.setupFeedFetcher).toHaveBeenCalledTimes(2);
    expect(first.stopHist).toHaveBeenCalledTimes(1);
    expect(first.stopLive).toHaveBeenCalledTimes(1);
  });

  it('boots bitchat live-only and upgrades once to full history', () => {
    const state = {
      pool: {},
      relays: ['wss://relay.example'],
      subs: new Map(),
      feeds: { home: createFeed(), global: createFeed(), bitchat: createFeed() }
    };
    const settings = createSettings({
      showOmochat: true,
      showHomeOmochat: false,
      omochatAutoRelays: true,
      omochatComputedRelays: ['wss://omochat.example'],
      omochatGeohash: 'xn'
    });
    initFeedManager(state, settings);

    const liveOnly = setupBitchatFeed();
    expect(mocks.setupFeedFetcher).toHaveBeenCalledTimes(1);
    expect(mocks.setupFeedFetcher.mock.calls[0][0].histFilters).toEqual([]);
    expect(mocks.setupFeedFetcher.mock.calls[0][0].liveFilters).toHaveLength(1);

    const full = setupBitchatFeed({ mode: 'full' });
    expect(full).not.toBe(liveOnly);
    expect(mocks.setupFeedFetcher).toHaveBeenCalledTimes(2);
    expect(mocks.setupFeedFetcher.mock.calls[1][0].histFilters).toHaveLength(1);
    expect(liveOnly.stopLive).toHaveBeenCalledTimes(1);

    expect(setupBitchatFeed({ mode: 'full' })).toBe(full);
    expect(mocks.setupFeedFetcher).toHaveBeenCalledTimes(2);
    expect(full.stopLive).not.toHaveBeenCalled();
  });

  it('keeps home history and live on all read relays even when global relay is specified', () => {
    const relayJp = 'wss://relay-jp.example';
    const relayUs = 'wss://relay-us.example';
    mocks.getReadRelays.mockReturnValue([relayJp, relayUs]);
    const state = {
      pool: {},
      relays: [relayJp, relayUs],
      subs: new Map(),
      feeds: {
        home: { ...createFeed(), follows: ['friend'], followSet: new Set(['friend']) },
        global: createFeed(),
        mentions: createFeed(),
        me: createFeed()
      }
    };
    const settings = createSettings({
      globalMergeHome: false,
      globalRelay: [relayJp],
      showHomeReactions: false,
      showHomeOmochat: false,
      showHomeChannel: false,
      showHomeRepost16: false,
      showMusicStatus: true
    });
    initFeedManager(state, settings);

    setupSingleFeed('home');

    const homeOptions = mocks.setupFeedFetcher.mock.calls.find(([opts]) => opts.feedId === 'home')[0];
    expect(homeOptions.relays).toEqual([relayJp, relayUs]);
    expect(homeOptions.liveRelays).toEqual([relayJp, relayUs]);

    const pFilter = homeOptions.liveFilters.find(f => Array.isArray(f['#p']));
    expect(pFilter.kinds).toContain(16);
    expect(pFilter.kinds).toContain(42);

    const capPFilter = homeOptions.liveFilters.find(f => Array.isArray(f['#P']));
    expect(capPFilter.kinds).toEqual([1111]);

    setupSingleFeed('mentions');
    const mentionsOptions = mocks.setupFeedFetcher.mock.calls.find(([opts]) => opts.feedId === 'mentions')[0];
    expect(mentionsOptions.histFilters[0].kinds).toEqual([1, 6, 7, 16, 42, 1111, 9735]);
    expect(mentionsOptions.histFilters[1].kinds).toEqual([1111]);

    setupSingleFeed('me');
    const meOptions = mocks.setupFeedFetcher.mock.calls.find(([opts]) => opts.feedId === 'me')[0];
    expect(meOptions.histFilters[0].kinds).toEqual([1, 6, 7, 42, 16, 1111]);
    expect(meOptions.histFilters[1].kinds).toEqual([9735]);
    expect(meOptions.histFilters[1]['#P']).toBeDefined();
  });

  it('reflects updated settings in getRenderSettingsWithUiState even if settingsManager.settings object is replaced', () => {
    const state = {
      pool: {},
      relays: ['wss://relay.example'],
      subs: new Map(),
      feeds: { home: createFeed(), global: createFeed() }
    };
    const settingsObj = createSettings({
      showTimelineMedia: false
    });
    initFeedManager(state, settingsObj);

    let renderSettings = getRenderSettingsWithUiState('home');
    expect(renderSettings.showTimelineMedia).toBe(false);

    // settingsManager.settings オブジェクト自体が loadForAccount 等で置換されたケース
    settingsObj.settings = {
      showTimelineMedia: true
    };
    renderSettings = getRenderSettingsWithUiState('home');
    expect(renderSettings.showTimelineMedia).toBe(true);
  });

  it('routes kind:9735 properly to home, me, and mentions feeds', () => {
    const state = {
      pool: {},
      relays: ['wss://relay.example'],
      subs: new Map(),
      feeds: {
        home: createFeed(),
        mentions: createFeed(),
        me: createFeed(),
        global: createFeed()
      }
    };
    initFeedManager(state, createSettings({}));

    const incomingZap = { id: 'zap-in', kind: 9735, created_at: 100 };
    const outgoingZap = { id: 'zap-out', kind: 9735, created_at: 101 };
    const unrelatedZap = { id: 'zap-other', kind: 9735, created_at: 102 };

    mocks.isIncomingZapReceiptFor.mockImplementation((ev) => ev.id === 'zap-in');
    mocks.isOutgoingZapReceiptFor.mockImplementation((ev) => ev.id === 'zap-out');

    // mentions: Incoming only
    addToFeed('mentions', incomingZap);
    addToFeed('mentions', outgoingZap);
    addToFeed('mentions', unrelatedZap);
    expect(state.feeds.mentions.list.map(e => e.id)).toEqual(['zap-in']);

    // me: Outgoing only
    addToFeed('me', incomingZap);
    addToFeed('me', outgoingZap);
    addToFeed('me', unrelatedZap);
    expect(state.feeds.me.list.map(e => e.id)).toEqual(['zap-out']);

    // home: Both incoming and outgoing, no unrelated
    addToFeed('home', incomingZap);
    addToFeed('home', outgoingZap);
    addToFeed('home', unrelatedZap);
    expect(state.feeds.home.list.map(e => e.id)).toContain('zap-in');
    expect(state.feeds.home.list.map(e => e.id)).toContain('zap-out');
    expect(state.feeds.home.list.map(e => e.id)).not.toContain('zap-other');

    // global: None
    addToFeed('global', incomingZap);
    addToFeed('global', outgoingZap);
    expect(state.feeds.global.list).toHaveLength(0);
  });

  it('does not prepend past events to feed header during live reception', () => {
    const createFeed = () => ({ list: [], map: new Map() });
    const state = {
      pool: { ensureRelay: vi.fn() },
      relays: ['wss://relay.example'],
      subs: new Map(),
      feeds: {
        me: createFeed()
      }
    };
    initFeedManager(state, createSettings({}));

    const nowSec = Math.floor(Date.now() / 1000);
    // 既存の最新投稿
    const currentPost = { id: 'current-post', kind: 1, created_at: nowSec - 60 };
    // 数ヶ月前の過去Zap (例: 2026年2月)
    const oldZap = { id: 'old-zap', kind: 9735, created_at: 1772084588 };
    // さらに新しい投稿 (時計が少し進んでいる)
    const futurePost = { id: 'future-post', kind: 1, created_at: nowSec + 120 };

    mocks.isOutgoingZapReceiptFor.mockImplementation((ev) => ev.id === 'old-zap');

    // 1. まず現在の投稿が存在する
    addToFeed('me', currentPost);
    expect(state.feeds.me.list.map(e => e.id)).toEqual(['current-post']);

    // 2. 数ヶ月前のZapがライブ受信で届いた場合、最上部(先頭)に追加されない
    addToFeed('me', oldZap);
    expect(state.feeds.me.list[0].id).toBe('current-post');
    expect(state.feeds.me.list.map(e => e.id)).not.toContain('old-zap');

    // 3. 新しいリアルタイム投稿が届いた場合は、ちゃんと先頭に追加される
    addToFeed('me', futurePost);
    expect(state.feeds.me.list[0].id).toBe('future-post');
  });

  it('inserts live events older than the head at their chronological position', async () => {
    const { insertEventSorted } = await import('../../core/state.js');
    const { feedLoadState } = await import('./feed-renderer.js');
    // 実物の insertEventSorted と同じ時系列挿入を再現する
    insertEventSorted.mockImplementation((st, fid, ev) => {
      const feed = st.feeds[fid];
      if (feed.map.has(ev.id)) return;
      feed.map.set(ev.id, ev);
      const ts = ev.created_at || 0;
      let lo = 0, hi = feed.list.length;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if ((feed.list[mid].created_at || 0) > ts) lo = mid + 1;
        else hi = mid;
      }
      feed.list.splice(lo, 0, ev);
    });
    delete feedLoadState.home;

    const state = {
      pool: { ensureRelay: vi.fn() },
      relays: ['wss://relay.example'],
      subs: new Map(),
      feeds: { home: createFeed() }
    };
    initFeedManager(state, createSettings({}));

    const nowSec = Math.floor(Date.now() / 1000);
    const head = { id: 'head', kind: 1, created_at: nowSec - 60 };
    const bottom = { id: 'bottom', kind: 1, created_at: nowSec - 300 };
    addToFeed('home', bottom);
    addToFeed('home', head);
    expect(state.feeds.home.list.map(e => e.id)).toEqual(['head', 'bottom']);

    // 先頭より古いリアルタイム受信（10分以内）は先頭に積まず途中に差し込む
    const middle = { id: 'middle', kind: 1, created_at: nowSec - 180 };
    addToFeed('home', middle);
    expect(state.feeds.home.list.map(e => e.id)).toEqual(['head', 'middle', 'bottom']);
    // 途中差し込みは差分描画で壊れないようフルレンダリング優先になる
    expect(feedLoadState.home?.preferFullRender).toBe(true);

    // 最新のものは従来どおり先頭へ
    const newest = { id: 'newest', kind: 1, created_at: nowSec - 30 };
    addToFeed('home', newest);
    expect(state.feeds.home.list.map(e => e.id)).toEqual(['newest', 'head', 'middle', 'bottom']);

    // 最古より古くても10分以内なら末尾に時系列で入る
    const tail = { id: 'tail', kind: 1, created_at: nowSec - 400 };
    addToFeed('home', tail);
    expect(state.feeds.home.list.map(e => e.id)).toEqual(['newest', 'head', 'middle', 'bottom', 'tail']);

    insertEventSorted.mockReset();
    delete feedLoadState.home;
  });
  it('finalizeMergedGlobalFeed merges home kind:1/6 into global and trims to EVENTS_INITIAL_LIMIT by default', async () => {
    const state = {
      feeds: {
        home: {
          list: Array.from({ length: 20 }, (_, i) => ({
            id: 'home_' + i,
            kind: 1,
            created_at: 2000 - i,
            pubkey: 'author_' + i
          })),
          map: new Map()
        },
        global: {
          list: Array.from({ length: 20 }, (_, i) => ({
            id: 'global_' + i,
            kind: 1,
            created_at: 1950 - i,
            pubkey: 'author_g_' + i
          })),
          map: new Map()
        }
      }
    };
    state.feeds.home.list.forEach(e => state.feeds.home.map.set(e.id, e));
    state.feeds.global.list.forEach(e => state.feeds.global.map.set(e.id, e));

    const settings = createSettings({ globalMergeHome: true });
    initFeedManager(state, settings);

    const { insertEventSorted } = await import('../../core/state.js');
    insertEventSorted.mockImplementation((st, fid, ev) => {
      st.feeds[fid].list.push(ev);
      st.feeds[fid].map.set(ev.id, ev);
    });

    finalizeMergedGlobalFeed(false);

    // Initial limit should be 25 by default, not 50
    expect(state.feeds.global.list.length).toBe(25);
    expect(state.feeds.global.map.size).toBe(25);
  });

  it('leaves a pinned channel feed in place when switching tabs', () => {
    const channelHtml = '<article class="event">kept</article>';
    const homeEl = { innerHTML: '<article class="event">home</article>', dataset: { topEventId: 'home1' } };
    const channelEl = { innerHTML: channelHtml, dataset: { topEventId: 'chan1', channelRootId: 'abc' } };
    const elements = new Map([
      ['feed-home', homeEl],
      ['feed-channel-abc', channelEl]
    ]);
    document.getElementById = vi.fn(id => elements.get(id) || null);
    const state = {
      pool: {},
      relays: ['wss://relay.example'],
      subs: new Map(),
      feeds: {
        home: createFeed(),
        global: createFeed(),
        mentions: createFeed(),
        me: createFeed()
      }
    };
    const settings = createSettings({ globalMergeHome: false });
    initFeedManager(state, settings);
    state._homeFetcher = { stopHist: vi.fn(), stopLive: vi.fn() };

    handleTabChange('home', 'channel-abc');

    expect(channelEl.innerHTML).toBe(channelHtml);
    expect(channelEl.dataset.topEventId).toBe('chan1');
    expect(clearFeed).not.toHaveBeenCalled();
    expect(homeEl.innerHTML).toBe('');

    handleTabChange('channel-abc', 'home');

    expect(channelEl.innerHTML).toBe(channelHtml);
    expect(channelEl.dataset.topEventId).toBe('chan1');
  });

  it('starts feeds from a stored mute list while refreshing kind 10000 in the background', async () => {
    window.__nokakoiMuteList = {
      pubkeys: { public: ['muted'], private: [] },
      words: { public: [], private: [] }
    };
    let resolveMute;
    window.__nokakoiFetchMuteList = vi.fn(() => new Promise((resolve) => { resolveMute = resolve; }));
    const settings = createSettings({
      globalMergeHome: false,
      globalRelay: ['wss://global.example'],
      showMusicStatus: false,
      showOmochat: false,
      showHomeOmochat: false
    });
    initFeedManager(createStartupState(), settings);

    expect(restartFeeds(true)).toBe(true);
    const idsBeforeMute = mocks.setupFeedFetcher.mock.calls.map(([opts]) => opts.feedId);
    expect(idsBeforeMute).toContain('global');
    expect(idsBeforeMute).toContain('home');
    expect(mocks.subOnce.mock.calls.some(([, key]) => key === 'follows')).toBe(true);

    resolveMute({ ok: true });
    await Promise.resolve();
    expect(idsBeforeMute.filter((id) => id === 'home')).toHaveLength(1);
  });

  it('prefetches the follow list but waits to show feeds on the first login without a mute list', async () => {
    window.__nokakoiMuteList = null;
    let resolveMute;
    window.__nokakoiFetchMuteList = vi.fn(() => new Promise((resolve) => { resolveMute = resolve; }));
    const settings = createSettings({
      globalMergeHome: false,
      globalRelay: ['wss://global.example'],
      showMusicStatus: false,
      showOmochat: false,
      showHomeOmochat: false
    });
    initFeedManager(createStartupState(), settings);

    expect(restartFeeds(true)).toBe(true);
    expect(mocks.setupFeedFetcher).not.toHaveBeenCalled();
    expect(mocks.subOnce.mock.calls.some(([, key]) => key === 'follows')).toBe(true);

    resolveMute({ ok: true });
    await Promise.resolve();
    await Promise.resolve();
    const ids = mocks.setupFeedFetcher.mock.calls.map(([opts]) => opts.feedId);
    expect(ids).toContain('global');
    expect(ids).toContain('home');
  });

  const mentionsHistCalls = () => mocks.setupFeedFetcher.mock.calls
    .filter(([opts]) => opts.feedId === 'mentions' && opts.histFilters.length > 0);

  function startupSettings() {
    return createSettings({
      globalMergeHome: false,
      globalRelay: ['wss://global.example'],
      showMusicStatus: false,
      showOmochat: false,
      showHomeOmochat: false
    });
  }

  it('prefetches mentions history once after a delay, guarded until loaded', () => {
    delete feedLoadState.mentions;
    initFeedManager(createStartupState(), startupSettings());
    expect(restartFeeds(false)).toBe(true);
    // 起動直後は履歴取得しない（初期表示と競合させない）
    expect(mentionsHistCalls()).toHaveLength(0);
    vi.advanceTimersByTime(14_999);
    expect(mentionsHistCalls()).toHaveLength(0);

    vi.advanceTimersByTime(1);
    expect(mentionsHistCalls()).toHaveLength(1);
    expect(mentionsHistCalls()[0][0].liveFilters).toBeNull();
    // 取得中は点滅・ブラウザ通知ガードが張られている
    expect(window.__mentionsInitialLoading).toBe(true);

    feedLoadState.mentions = { histLoading: true, histLoaded: false };
    vi.advanceTimersByTime(1000);
    expect(window.__mentionsInitialLoading).toBe(true);

    feedLoadState.mentions = { histLoading: false, histLoaded: true };
    checkMentionBlink.mockClear();
    vi.advanceTimersByTime(1000);
    expect(window.__mentionsInitialLoading).toBe(false);
    expect(checkMentionBlink).toHaveBeenCalled();
    // 一度だけ
    vi.advanceTimersByTime(30_000);
    expect(mentionsHistCalls()).toHaveLength(1);
    delete feedLoadState.mentions;
  });

  it('defers mentions prefetch while the tab is hidden until it returns', () => {
    delete feedLoadState.mentions;
    const listeners = {};
    document.visibilityState = 'hidden';
    document.addEventListener = vi.fn((type, fn) => { listeners[type] = fn; });
    document.removeEventListener = vi.fn((type) => { delete listeners[type]; });
    initFeedManager(createStartupState(), startupSettings());
    expect(restartFeeds(false)).toBe(true);

    vi.advanceTimersByTime(15_000);
    expect(mentionsHistCalls()).toHaveLength(0);
    expect(listeners.visibilitychange).toBeTypeOf('function');

    document.visibilityState = 'visible';
    listeners.visibilitychange();
    vi.advanceTimersByTime(1000);
    expect(mentionsHistCalls()).toHaveLength(1);
    delete feedLoadState.mentions;
  });

  it('does not prefetch mentions history for read-only or logged-out sessions', () => {
    delete feedLoadState.mentions;
    const state = createStartupState();
    state.signer = 'read-only';
    initFeedManager(state, startupSettings());
    expect(restartFeeds(false)).toBe(true);
    vi.advanceTimersByTime(20_000);
    expect(mentionsHistCalls()).toHaveLength(0);

    localStorage.removeItem('pubkey');
    expect(scheduleMentionsPrefetch(1000)).toBeNull();
    vi.advanceTimersByTime(20_000);
    expect(mentionsHistCalls()).toHaveLength(0);
    delete feedLoadState.mentions;
  });

  it('skips mentions prefetch when already loaded or the account switched', () => {
    delete feedLoadState.mentions;
    initFeedManager(createStartupState(), startupSettings());
    expect(restartFeeds(false)).toBe(true);
    feedLoadState.mentions = { histLoading: false, histLoaded: true };
    vi.advanceTimersByTime(15_000);
    expect(mentionsHistCalls()).toHaveLength(0);

    // 再起動後にアカウントが切り替わったら古い予約は実行しない
    delete feedLoadState.mentions;
    expect(restartFeeds(false)).toBe(true);
    localStorage.setItem('pubkey', 'other');
    vi.advanceTimersByTime(15_000);
    expect(mentionsHistCalls()).toHaveLength(0);
    delete feedLoadState.mentions;
  });
});
