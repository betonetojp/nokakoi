import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ subOnce: vi.fn() }));

vi.mock('../../core/relay.js', () => ({
  subOnce: mocks.subOnce,
  getReadRelays: vi.fn(() => ['wss://relay.example'])
}));

import { fetchMore, setupFeedFetcher, updatePerFilterUntil, applyPerFilterUntil, abortAllFetchMore, computeMoreScanFloors } from './feed-fetcher.js';

describe('feed fetcher logical keys', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.subOnce.mockReset();
    mocks.subOnce.mockReturnValue(vi.fn());
    globalThis.localStorage = { getItem: vi.fn(() => null) };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses a stable per-relay history key across repeated setup', () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { home: { list: [], map: new Map() } }
    };
    const options = {
      state,
      feedId: 'home',
      histFilters: [{ kinds: [1], limit: 20 }],
      liveFilters: null,
      relays: ['wss://relay.example'],
      addToFeed: vi.fn(),
      scheduleRender: vi.fn()
    };

    setupFeedFetcher(options);
    setupFeedFetcher(options);

    expect(mocks.subOnce).toHaveBeenCalledTimes(2);
    expect(mocks.subOnce.mock.calls.map((call) => call[1])).toEqual([
      'home_hist_wss://relay.example',
      'home_hist_wss://relay.example'
    ]);
  });

  it('passes histPriority through to history subOnce only', () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { mentions: { list: [], map: new Map() } }
    };
    setupFeedFetcher({
      state,
      feedId: 'mentions',
      histFilters: [{ kinds: [1], limit: 20 }],
      liveFilters: null,
      relays: ['wss://relay.example'],
      histPriority: true,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn()
    });
    expect(mocks.subOnce).toHaveBeenCalledTimes(1);
    expect(mocks.subOnce.mock.calls[0][1]).toBe('mentions_hist_wss://relay.example');
    expect(mocks.subOnce.mock.calls[0][5]).toEqual({ priority: true });
  });

  it('uses all history relays but only the configured live relay', () => {
    const state = {
      relays: ['wss://one.example', 'wss://two.example'],
      feeds: { home: { list: [], map: new Map() } }
    };

    setupFeedFetcher({
      state,
      feedId: 'home',
      histFilters: [{ kinds: [1], limit: 20 }],
      liveFilters: [{ kinds: [1], since: 100 }],
      relays: ['wss://one.example', 'wss://two.example'],
      liveRelays: ['wss://two.example'],
      addToFeed: vi.fn(),
      scheduleRender: vi.fn()
    });

    expect(mocks.subOnce.mock.calls.map((call) => [call[1], call[4]])).toEqual([
      ['home_hist_wss://one.example', ['wss://one.example']],
      ['home_hist_wss://two.example', ['wss://two.example']],
      ['home_live', ['wss://two.example']]
    ]);
  });

  it('shares one in-flight fetchMore per state and feed, then releases it on abort', async () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { home: { list: [], map: new Map() } }
    };
    const options = {
      state,
      feedId: 'home',
      filters: [{ kinds: [1], until: 100 }],
      relays: ['wss://relay.example'],
      startListLength: 0,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn()
    };

    const first = fetchMore(options);
    const duplicate = fetchMore(options);
    expect(duplicate).toBe(first);
    expect(mocks.subOnce).toHaveBeenCalledTimes(1);

    first.controller.abort();
    await expect(first).resolves.toEqual({ appendedCount: 0, totalCount: 0 });
    await Promise.resolve();

    const next = fetchMore(options);
    expect(next).not.toBe(first);
    expect(mocks.subOnce).toHaveBeenCalledTimes(2);
    const nextCallback = mocks.subOnce.mock.calls[1][3];
    nextCallback(null, 'wss://relay.example', true);
    await expect(next).resolves.toEqual({ appendedCount: 0, totalCount: 0 });
    await Promise.resolve();

    const afterSettle = fetchMore(options);
    expect(afterSettle).not.toBe(next);
    expect(mocks.subOnce).toHaveBeenCalledTimes(3);
    afterSettle.controller.abort();
    await afterSettle;
  });

  it('filters events using acceptEvent when provided', async () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { global: { list: [], map: new Map() } }
    };
    const options = {
      state,
      feedId: 'global',
      filters: [{ kinds: [1], until: 100 }],
      relays: ['wss://relay.example'],
      startListLength: 0,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      acceptEvent: (ev) => ev && ev.content === 'allowed'
    };

    const promise = fetchMore(options);
    const cb = mocks.subOnce.mock.calls[mocks.subOnce.mock.calls.length - 1][3];

    // Emit one rejected event and one allowed event, then done
    cb({ id: 'ev1', content: 'disallowed', created_at: 50 }, 'wss://relay.example', false);
    cb({ id: 'ev2', content: 'allowed', created_at: 60 }, 'wss://relay.example', true);

    const res = await promise;
    expect(res.appendedCount).toBe(1);
    expect(res.totalCount).toBe(1);
    expect(state.feeds.global.list).toHaveLength(1);
    expect(state.feeds.global.list[0].id).toBe('ev2');
  });

  it('advances until and scans next round when all events are filtered out by acceptEvent', async () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { global: { list: [], map: new Map() } }
    };
    const options = {
      state,
      feedId: 'global',
      filters: [{ kinds: [1], until: 100 }],
      relays: ['wss://relay.example'],
      startListLength: 0,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      acceptEvent: (ev) => ev && ev.content === 'allowed'
    };

    const promise = fetchMore(options);
    const cb1 = mocks.subOnce.mock.calls[mocks.subOnce.mock.calls.length - 1][3];

    // Round 1 returns only rejected events (created_at: 80)
    cb1({ id: 'ev1', content: 'disallowed', created_at: 80 }, 'wss://relay.example', true);

    // This should trigger round 2 with until: 79
    expect(mocks.subOnce).toHaveBeenCalledTimes(2);
    expect(mocks.subOnce.mock.calls[1][2][0].until).toBe(79);

    const cb2 = mocks.subOnce.mock.calls[1][3];
    cb2({ id: 'ev2', kind: 1, content: 'allowed', created_at: 70 }, 'wss://relay.example', true);

    const res = await promise;
    expect(res.appendedCount).toBe(1);
    expect(state.feeds.global.list).toHaveLength(1);
    expect(state.feeds.global.list[0].id).toBe('ev2');
    expect(state.feeds.global.perFilterUntil[0]).toBe(70);
  });
  it('keeps only the limit window and sets the next until to that boundary second', async () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { home: { list: [], map: new Map() } }
    };
    const filters = [{ kinds: [1], until: 200 }];
    const options = {
      state,
      feedId: 'home',
      filters,
      relays: ['wss://relay.example'],
      startListLength: 0,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      eventsFetchLimit: 2
    };

    const promise = fetchMore(options);
    const cb = mocks.subOnce.mock.calls[0][3];
    const relay = 'wss://relay.example';
    cb({ id: 'a', kind: 1, created_at: 100 }, relay, false);
    cb({ id: 'b', kind: 1, created_at: 90 }, relay, false);
    cb({ id: 'c', kind: 1, created_at: 90 }, relay, false);
    cb({ id: 'd', kind: 1, created_at: 80 }, relay, true);

    const res = await promise;
    expect(res.appendedCount).toBe(2);
    expect(state.feeds.home.list.map((ev) => ev.id)).toEqual(['a', 'b']);
    expect(state.feeds.home.perFilterUntil[0]).toBe(90);

    const nextFilters = applyPerFilterUntil(state, 'home', filters, 90);
    expect(nextFilters[0].until).toBe(90);
  });

  it('skips events already on screen when the next page reuses the boundary second', async () => {
    const shown = [
      { id: 'a', kind: 1, created_at: 100 },
      { id: 'b', kind: 1, created_at: 90 }
    ];
    const state = {
      relays: ['wss://relay.example'],
      feeds: { home: { list: shown.slice(), map: new Map(shown.map((ev) => [ev.id, ev])) } }
    };
    const options = {
      state,
      feedId: 'home',
      filters: [{ kinds: [1], until: 90 }],
      relays: ['wss://relay.example'],
      startListLength: shown.length,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      eventsFetchLimit: 2
    };

    const promise = fetchMore(options);
    const cb = mocks.subOnce.mock.calls[0][3];
    const relay = 'wss://relay.example';
    cb({ id: 'b', kind: 1, created_at: 90 }, relay, false);
    cb({ id: 'c', kind: 1, created_at: 90 }, relay, false);
    cb({ id: 'd', kind: 1, created_at: 80 }, relay, true);

    const res = await promise;
    expect(res.appendedCount).toBe(1);
    expect(state.feeds.home.list.map((ev) => ev.id)).toEqual(['a', 'b', 'c']);
    expect(state.feeds.home.paginationUntil).toBeUndefined();
  });

  it('steps until back one second when an inclusive page adds nothing new', async () => {
    const shown = [
      { id: 'b', kind: 1, created_at: 90 },
      { id: 'c', kind: 1, created_at: 90 }
    ];
    const state = {
      relays: ['wss://relay.example'],
      feeds: { home: { list: shown.slice(), map: new Map(shown.map((ev) => [ev.id, ev])) } }
    };
    const filters = [{ kinds: [1], until: 90 }];
    const options = {
      state,
      feedId: 'home',
      filters,
      relays: ['wss://relay.example'],
      startListLength: shown.length,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      eventsFetchLimit: 2
    };

    const promise = fetchMore(options);
    const cb = mocks.subOnce.mock.calls[0][3];
    const relay = 'wss://relay.example';
    cb({ id: 'b', kind: 1, created_at: 90 }, relay, false);
    cb({ id: 'c', kind: 1, created_at: 90 }, relay, true);

    const res = await promise;
    expect(res.appendedCount).toBe(0);
    expect(state.feeds.home.paginationUntil).toBe(89);
    const nextFilters = applyPerFilterUntil(state, 'home', filters, 90);
    expect(nextFilters[0].until).toBe(89);
  });

  it('bounds round until by the 30th raw event, ignoring outlier events beyond limit', async () => {
    const state = {
      relays: ['wss://busy.example', 'wss://deserted.example'],
      feeds: { global: { list: [], map: new Map() } }
    };
    const options = {
      state,
      feedId: 'global',
      filters: [{ kinds: [1], until: 1000 }],
      relays: ['wss://busy.example', 'wss://deserted.example'],
      startListLength: 0,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      eventsFetchLimit: 5,
      acceptEvent: (ev) => ev && ev.content === 'allowed'
    };

    const promise = fetchMore(options);

    const cbBusy = mocks.subOnce.mock.calls[0][3];
    const cbDeserted = mocks.subOnce.mock.calls[1][3];

    for (let i = 0; i < 5; i++) {
      cbBusy({ id: 'busy_' + i, content: 'disallowed', created_at: 900 - i * 10 }, 'wss://busy.example', false);
    }
    cbDeserted({ id: 'deserted_1', content: 'disallowed', created_at: 100 }, 'wss://deserted.example', true);
    cbBusy(null, 'wss://busy.example', true);

    expect(mocks.subOnce).toHaveBeenCalledTimes(4);
    const round2Filter = mocks.subOnce.mock.calls[2][2][0];
    expect(round2Filter.until).toBe(859);

    const cbBusy2 = mocks.subOnce.mock.calls[2][3];
    const cbDeserted2 = mocks.subOnce.mock.calls[3][3];
    cbBusy2({ id: 'ev_win', kind: 1, content: 'allowed', created_at: 800 }, 'wss://busy.example', true);
    cbDeserted2(null, 'wss://deserted.example', true);

    const res = await promise;
    expect(res.appendedCount).toBe(1);
    expect(state.feeds.global.list[0].id).toBe('ev_win');
  });

  it('saves paginationUntil when all rounds return 0 accepted events, and applyPerFilterUntil uses it', async () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { global: { list: [], map: new Map() } }
    };
    const options = {
      state,
      feedId: 'global',
      filters: [{ kinds: [1], until: 1000 }],
      relays: ['wss://relay.example'],
      startListLength: 0,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      eventsFetchLimit: 2,
      acceptEvent: () => false
    };

    const promise = fetchMore(options);

    for (let r = 0; r < 5; r++) {
      const cb = mocks.subOnce.mock.calls[r][3];
      cb({ id: 'ev_r' + r, content: 'rejected', created_at: 900 - r * 100 }, 'wss://relay.example', true);
    }

    const res = await promise;
    expect(res.appendedCount).toBe(0);
    expect(state.feeds.global.paginationUntil).toBe(499);

    const nextFilters = applyPerFilterUntil(state, 'global', [{ kinds: [1] }], 1000);
    expect(nextFilters[0].until).toBe(499);
  });
  it('updatePerFilterUntil correctly aligns sparse or missing filter boundaries to globalOldestTs', () => {
    const state = {
      feeds: {
        home: {
          list: [
            { id: 'ev1', kind: 1, created_at: 5000, tags: [] },
            { id: 'ev2', kind: 1, created_at: 3000, tags: [] },
            { id: 'ev3', kind: 9735, created_at: 4000, tags: [['P', 'my_pubkey']] }, // zap is newer than bottom
            { id: 'ev4', kind: 1, created_at: 1000, tags: [] } // oldest is 1000
          ]
        }
      }
    };
    const filters = [
      { kinds: [1] }, // has events down to 1000
      { kinds: [9735], '#P': ['my_pubkey'] }, // only has 4000 (newer than 1000)
      { kinds: [1111] } // has no events (null)
    ];

    updatePerFilterUntil(state, 'home', filters, state.feeds.home.list);

    // Filter 0 should have 1000 (minTs = 1000, globalOldestTs = 1000)
    expect(state.feeds.home.perFilterUntil[0]).toBe(1000);
    // Filter 1 should be clamped to globalOldestTs (1000), not stuck at 4000
    expect(state.feeds.home.perFilterUntil[1]).toBe(1000);
    // Filter 2 should fallback to globalOldestTs (1000)
    expect(state.feeds.home.perFilterUntil[2]).toBe(1000);

    const nextFilters = applyPerFilterUntil(state, 'home', filters, 1000);
    expect(nextFilters[0].until).toBe(1000);
    expect(nextFilters[1].until).toBe(1000);
    expect(nextFilters[2].until).toBe(1000);
  });

  it('updatePerFilterUntil does not let an old zap receipt drag every filter back', () => {
    // 回帰: 送った Zap のレシート (kind:9735, #P) は limit 件まで時間無制限に
    // 遡って取得されるため、投稿の底より何ヶ月も古いレシートがリストに
    // 残ることがある。その時刻が全体の底になると全フィルターの until が
    // 飛び、間の投稿が歯抜けになっていた。
    const state = {
      feeds: {
        home: {
          list: [
            { id: 'ev1', kind: 1, pubkey: 'someone', created_at: 5000, tags: [] },
            { id: 'ev2', kind: 1, pubkey: 'someone', created_at: 3000, tags: [] }, // 投稿の底は 3000
            { id: 'ev3', kind: 9735, created_at: 500, tags: [['P', 'my_pubkey']] } // 古い送信 Zap
          ]
        }
      }
    };
    const filters = [
      { kinds: [1, 6, 1111], authors: ['someone'] },
      { kinds: [9735], '#P': ['my_pubkey'] },
      { kinds: [1, 6, 7, 16, 42, 1111, 9735], '#p': ['my_pubkey'] }
    ];

    updatePerFilterUntil(state, 'home', filters, state.feeds.home.list);

    // どのフィルターもレシートの 500 まで引きずられず、投稿の底 3000 に揃う
    expect(state.feeds.home.perFilterUntil[0]).toBe(3000);
    expect(state.feeds.home.perFilterUntil[1]).toBe(3000);
    expect(state.feeds.home.perFilterUntil[2]).toBe(3000);

    const nextFilters = applyPerFilterUntil(state, 'home', filters, 3000);
    expect(nextFilters[0].until).toBe(3000);
    expect(nextFilters[1].until).toBe(3000);
    expect(nextFilters[2].until).toBe(3000);
  });

  it('updatePerFilterUntil does not let zap receipts set cursors for non-zap filters when the list has only receipts', () => {
    // 回帰: 初期取得の途中など、リストにレシートしか無い状態で finalize が
    // 走ると、フォールバックが全フィルターの底を古いレシートに合わせてしまい、
    // 投稿フィルターの次回取得が何ヶ月も前から始まって歯抜けになっていた。
    // Zap 専用フィルターだけはレシートの底を使い、それ以外は null のままにする。
    const state = {
      feeds: {
        home: {
          list: [
            { id: 'z1', kind: 9735, created_at: 4000, tags: [['P', 'my_pubkey']] },
            { id: 'z2', kind: 9735, created_at: 500, tags: [['P', 'my_pubkey']] }
          ]
        }
      }
    };
    const filters = [
      { kinds: [1, 6, 1111], authors: ['someone'] },
      { kinds: [1, 6, 7, 16, 42, 1111, 9735], '#p': ['my_pubkey'] },
      { kinds: [9735], '#P': ['my_pubkey'] }
    ];

    updatePerFilterUntil(state, 'home', filters, state.feeds.home.list);

    expect(state.feeds.home.perFilterUntil[0]).toBeNull();
    expect(state.feeds.home.perFilterUntil[1]).toBeNull();
    expect(state.feeds.home.perFilterUntil[2]).toBe(500);
  });

  it('updatePerFilterUntil falls back to zap receipts when the list has only receipts', () => {
    const state = {
      feeds: {
        me: {
          list: [
            { id: 'z1', kind: 9735, created_at: 4000, tags: [['P', 'my_pubkey']] },
            { id: 'z2', kind: 9735, created_at: 2000, tags: [['P', 'my_pubkey']] }
          ]
        }
      }
    };
    const filters = [{ kinds: [9735], '#P': ['my_pubkey'] }];

    updatePerFilterUntil(state, 'me', filters, state.feeds.me.list);

    expect(state.feeds.me.perFilterUntil[0]).toBe(2000);
  });

  it('abortAllFetchMore drops in-flight fetchMore requests and prevents feed modification', async () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { home: { list: [], map: new Map() } },
      _feedGeneration: 1
    };
    const promise = fetchMore({
      state,
      feedId: 'home',
      filters: [{ kinds: [1] }],
      relays: ['wss://relay.example']
    });

    expect(mocks.subOnce).toHaveBeenCalled();
    abortAllFetchMore(state);

    // 回答が遅れて届いてもフィードには追加されない
    const cb = mocks.subOnce.mock.calls[0][3];
    cb({ id: 'late_ev', kind: 1, created_at: 100 }, 'wss://relay.example', true);

    const res = await promise;
    expect(res.appendedCount).toBe(0);
    expect(state.feeds.home.list).toEqual([]);
    expect(state.feeds.home.map.size).toBe(0);
  });

  it('fetchMore drops results if feed generation changed before completion', async () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { home: { list: [], map: new Map() } },
      _feedGeneration: 1
    };
    const promise = fetchMore({
      state,
      feedId: 'home',
      filters: [{ kinds: [1] }],
      relays: ['wss://relay.example']
    });

    expect(mocks.subOnce).toHaveBeenCalled();
    // 世代が進む（リロード等）
    state._feedGeneration = 2;

    const cb = mocks.subOnce.mock.calls[0][3];
    cb({ id: 'late_ev2', kind: 1, created_at: 100 }, 'wss://relay.example', true);

    const res = await promise;
    expect(res.appendedCount).toBe(0);
    expect(state.feeds.home.list).toEqual([]);
    expect(state.feeds.home.map.size).toBe(0);
  });

  it('setupFeedFetcher drops histBuffer if generation changed before finalize', async () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { home: { list: [], map: new Map() } },
      _feedGeneration: 1
    };
    setupFeedFetcher({
      state,
      feedId: 'home',
      histFilters: [{ kinds: [1] }],
      relays: ['wss://relay.example'],
      generation: 1,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn()
    });

    expect(mocks.subOnce).toHaveBeenCalled();
    const cb = mocks.subOnce.mock.calls[0][3];
    // イベント受信（バッファに蓄積）
    cb({ id: 'hist_ev', kind: 1, created_at: 100 }, 'wss://relay.example', false);

    // 世代が進む
    state._feedGeneration = 2;

    // EOSE
    cb(null, 'wss://relay.example', true);

    expect(state.feeds.home.list).toEqual([]);
    expect(state.feeds.home.map.size).toBe(0);
  });
});

// ページングの不変条件（回帰固定）:
// updatePerFilterUntil は全フィルターの until を「保持リストの底」に揃えるため、
// 保持リストに疎なフィルターの古い単発イベント（kind:7 等）が混ざると底が
// 引きずられ、間の投稿が歯抜けになりうる（kind:9735 で実際に起きた事故）。
// それが再発しないのは、初期取得で「各フィルターの limit」と「保持件数
// (histKeepLimit)」がともに EVENTS_INITIAL_LIMIT で一致しているため:
// フィルターごとに新しい順 limit 件を取り、union の新しい順 limit 件だけを
// 保持する限り、底より新しいイベントは保持リスト内に最大 limit-1 件しか
// 存在せず、「底より新しいのに未取得の投稿」は生まれない。
// どちらか一方だけを変えるとこの不変条件が崩れるので、ここで固定する。
describe('paging invariant: sparse auxiliary events cannot drag the bottom', () => {
  const ME = 'me_pubkey';
  const FOLLOW = 'follow_pubkey';
  const homeFilters = [
    { kinds: [1, 6, 1111], authors: [FOLLOW], limit: 25 },
    { kinds: [1, 6, 7, 16, 42, 1111, 9735], '#p': [ME], limit: 25 },
    { kinds: [1111], '#P': [ME], limit: 25 },
    { kinds: [9735], '#P': [ME], limit: 25 },
    { kinds: [7, 42, 16, 1111], authors: [ME], limit: 25 }
  ];

  const matchesSimple = (ev, f) => {
    if (f.kinds && !f.kinds.includes(ev.kind)) return false;
    if (f.authors && !f.authors.includes(ev.pubkey)) return false;
    if (f['#p'] && !(ev.tags || []).some(t => t[0] === 'p' && f['#p'].includes(t[1]))) return false;
    if (f['#P'] && !(ev.tags || []).some(t => t[0] === 'P' && f['#P'].includes(t[1]))) return false;
    return true;
  };

  // リレー＋ mergeHistBufferIntoFeed の模擬: フィルターごとに新しい順
  // perFilterLimit 件を取得し、union の新しい順 histKeepLimit 件を保持する。
  const simulateInitialLoad = (allEvents, perFilterLimit = 25, histKeepLimit = 25) => {
    const union = new Map();
    for (const f of homeFilters) {
      const matched = allEvents.filter(ev => matchesSimple(ev, f))
        .sort((a, b) => b.created_at - a.created_at)
        .slice(0, perFilterLimit);
      for (const ev of matched) union.set(ev.id, ev);
    }
    return Array.from(union.values())
      .sort((a, b) => b.created_at - a.created_at)
      .slice(0, histKeepLimit);
  };

  const cursorFor = (list) => {
    const state = { feeds: { home: { list } } };
    updatePerFilterUntil(state, 'home', homeFilters, list);
    return state.feeds.home.perFilterUntil[0];
  };

  it('keeps a sparse old reaction out of the retained list so it cannot drag the cursor', () => {
    const events = [];
    for (let i = 0; i < 25; i++) {
      events.push({ id: 'post' + i, kind: 1, pubkey: FOLLOW, created_at: 3000 + i * 100, tags: [] });
    }
    events.push({ id: 'm1', kind: 1, pubkey: 'someone', created_at: 5300, tags: [['p', ME]] });
    events.push({ id: 'm2', kind: 1, pubkey: 'someone', created_at: 5200, tags: [['p', ME]] });
    events.push({ id: 'old-react', kind: 7, pubkey: 'someone', created_at: 500, tags: [['p', ME]] });

    const kept = simulateInitialLoad(events);
    expect(kept.some(e => e.id === 'old-react')).toBe(false);

    const cursor = cursorFor(kept);
    expect(cursor).toBeGreaterThan(500);
    const keptIds = new Set(kept.map(e => e.id));
    const hole = events.filter(e => e.pubkey === FOLLOW && e.created_at > cursor && !keptIds.has(e.id));
    expect(hole).toEqual([]);
  });

  it('leaves no unfetched posts above the cursor even when every filter is sparse', () => {
    const events = [];
    for (let i = 0; i < 10; i++) {
      events.push({ id: 'post' + i, kind: 1, pubkey: FOLLOW, created_at: 100 + i * 100, tags: [] });
    }
    events.push({ id: 'old-react', kind: 7, pubkey: 'someone', created_at: 50, tags: [['p', ME]] });

    const kept = simulateInitialLoad(events);
    const cursor = cursorFor(kept);
    // カーソルはリアクションの 50 まで下がってよいが、その上に未取得の投稿はない
    const keptIds = new Set(kept.map(e => e.id));
    const hole = events.filter(e => e.pubkey === FOLLOW && e.created_at > cursor && !keptIds.has(e.id));
    expect(hole).toEqual([]);
  });
});

// 回帰 (2026-12-02 再発分): 過疎で遅いリレーを追加していると、追加取得の
// ラウンドにそのリレーの古いイベント（古いメンション投稿や Zap レシート）が
// 混ざり、保持リストの底が何ヶ月も前まで飛んで全フィルターの until が
// そこに揃ってしまう。密なリレー側のフォロー投稿はその区間をまだ走査
// しきっていない（limit 件のページが底まで届いていない）ため、間の投稿が
// 二度と取得されず歯抜けになる。
// 対策: EOSE まで完了したリレーについて「フィルター × リレー」で limit 件
// ちょうど返ってきたページは、その最古イベントまで走査済みとみなせる。
// カーソルの底はその証拠のある境界より下へは進めない（表示への追加は従来
// どおり行い、古いイベント自体は見えるままとする）。
// v1.154.25: 単一 floor では (1) フルページが別フィルターのものだけの時、
// (2) 密なリレーが EOSE 前に切れてフルページ自体が無い時、に防げなかった
// ため、フィルターごとの走査証拠に厳密化した。EOSE 前に切れたリレーでも
// 届いた分は新しい順の途中まで走査済みとみなし、1件も届いていないリレーは
// そのフィルターのカーソルをラウンド開始位置に留める。
describe('fetchMore scan floor: sparse relay cannot drag cursors past scanned ground', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.subOnce.mockReset();
    mocks.subOnce.mockReturnValue(vi.fn());
    globalThis.localStorage = { getItem: vi.fn(() => null) };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  const ME = 'me_pubkey';
  const FOLLOW = 'follow_pubkey';
  const DENSE = 'wss://dense.example';
  const SPARSE = 'wss://sparse.example';

  const makeFilters = () => ([
    { kinds: [1], authors: [FOLLOW], limit: 2, until: 9000 },
    { kinds: [1, 9735], '#p': [ME], limit: 2, until: 9000 },
    { kinds: [9735], '#P': [ME], limit: 2, until: 9000 }
  ]);

  const makeState = () => {
    const shown = [{ id: 'p0', kind: 1, pubkey: FOLLOW, created_at: 9000, tags: [] }];
    return {
      relays: [DENSE, SPARSE],
      feeds: { home: { list: shown.slice(), map: new Map(shown.map((ev) => [ev.id, ev])) } }
    };
  };

  it('keeps cursors at the dense relay scan boundary even when a sparse relay adds old events', async () => {
    const state = makeState();
    const filters = makeFilters();
    const promise = fetchMore({
      state,
      feedId: 'home',
      filters,
      relays: [DENSE, SPARSE],
      startListLength: 1,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      eventsFetchLimit: 50
    });

    const cbDense = mocks.subOnce.mock.calls[0][3];
    const cbSparse = mocks.subOnce.mock.calls[1][3];

    // 密なリレー: フォローフィルターは limit ちょうど (2件) を返し EOSE。
    // 走査済みの境界は 8800 まで。
    cbDense({ id: 'p1', kind: 1, pubkey: FOLLOW, created_at: 8900, tags: [] }, DENSE, false);
    cbDense({ id: 'p2', kind: 1, pubkey: FOLLOW, created_at: 8800, tags: [] }, DENSE, true);

    // 過疎リレー: 古いメンション投稿と古い Zap レシートだけを返し EOSE。
    // このリレーにはフォロー投稿も残っている想定だが、このラウンドの
    // 返却には含まれていない（遅延・上限での切捨てを模擬）。
    cbSparse({ id: 'old-mention', kind: 1, pubkey: 'someone', created_at: 1000, tags: [['p', ME]] }, SPARSE, false);
    cbSparse({ id: 'old-zap', kind: 9735, pubkey: 'wallet', created_at: 900, tags: [['P', ME]] }, SPARSE, true);

    const res = await promise;
    // 古いイベントも表示には追加される
    expect(res.appendedCount).toBe(4);
    const ids = state.feeds.home.list.map((ev) => ev.id);
    expect(ids).toContain('old-mention');
    expect(ids).toContain('old-zap');

    // フォローフィルターのカーソルは走査済み境界 8800 より下へは進まない。
    // メンション / Zap フィルターは両リレーとも EOSE で返し尽くしている
    // (枯渇 = union が完全) ため制約がなく、自分たちの底 1000 まで進んでよい。
    expect(state.feeds.home.perFilterUntil).toEqual([8800, 1000, 1000]);
    const nextFilters = applyPerFilterUntil(state, 'home', makeFilters(), 9000);
    expect(nextFilters[0].until).toBe(8800);
  });

  it('keeps the legacy alignment when no relay returned a full page for any filter', async () => {
    const state = makeState();
    const filters = makeFilters();
    const promise = fetchMore({
      state,
      feedId: 'home',
      filters,
      relays: [DENSE, SPARSE],
      startListLength: 1,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      eventsFetchLimit: 50
    });

    const cbDense = mocks.subOnce.mock.calls[0][3];
    const cbSparse = mocks.subOnce.mock.calls[1][3];

    // 密なリレーも limit 未満しか返さない（= そのフィルターは走査し尽くした）
    cbDense({ id: 'p1', kind: 1, pubkey: FOLLOW, created_at: 8900, tags: [] }, DENSE, true);
    cbSparse({ id: 'old-mention', kind: 1, pubkey: 'someone', created_at: 1000, tags: [['p', ME]] }, SPARSE, true);

    await promise;
    // フルページの証拠が無いので、従来どおりリストの底 (1000) に揃う
    expect(state.feeds.home.perFilterUntil).toEqual([1000, 1000, 1000]);
  });

  it('holds cursors when a busy relay never completes and a sparse relay returns an old page', async () => {
    // 再々発の実形 (2026-12-02): 密なリレーは EOSE 前に切れて (プールの
    // oneshot タイマー等) フォロー投稿を途中までしか返せず、過疎リレーだけが
    // EOSE して古いページ (古いメンション投稿 + limit 件ちょうどの古い Zap
    // レシート) を返す。旧実装では唯一のフルページが Zap フィルターのもの
    // (底 900) で floor が底揃え (1000) より古く、クランプが効かずに全
    // カーソルが 1000 まで落ちていた。
    const state = makeState();
    const filters = makeFilters();
    const promise = fetchMore({
      state,
      feedId: 'home',
      filters,
      relays: [DENSE, SPARSE],
      startListLength: 1,
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      eventsFetchLimit: 50,
      eventsTimeout: 3000
    });

    const cbDense = mocks.subOnce.mock.calls[0][3];
    const cbSparse = mocks.subOnce.mock.calls[1][3];

    // 密なリレー: フォロー投稿を1件返したところで切れる (EOSE なし)。
    // 届いた分で走査済みなのは 8900 まで。
    cbDense({ id: 'p1', kind: 1, pubkey: FOLLOW, created_at: 8900, tags: [] }, DENSE, false);

    // 過疎リレー: 古いメンション投稿と、limit 件ちょうどの古い Zap
    // レシートを返して EOSE。
    cbSparse({ id: 'old-mention', kind: 1, pubkey: 'someone', created_at: 1000, tags: [['p', ME]] }, SPARSE, false);
    cbSparse({ id: 'old-zap1', kind: 9735, pubkey: 'wallet', created_at: 950, tags: [['P', ME]] }, SPARSE, false);
    cbSparse({ id: 'old-zap2', kind: 9735, pubkey: 'wallet', created_at: 900, tags: [['P', ME]] }, SPARSE, true);

    // 密なリレーは完了しないので、ラウンドはタイムアウトで確定する
    vi.advanceTimersByTime(3000);
    const res = await promise;

    // 古いイベントも表示には追加される
    expect(res.appendedCount).toBe(4);
    const ids = state.feeds.home.list.map((ev) => ev.id);
    expect(ids).toContain('old-mention');
    expect(ids).toContain('old-zap1');
    expect(ids).toContain('old-zap2');

    // フォローは届いた分 (8900) まで、メンションと Zap は密なリレーが
    // 1件も返していないのでラウンド開始位置 (9000) に留まる。
    // 過疎リレーのフルページ (Zap, 底 900) は他フィルターを守らないし、
    // 自分のフィルターも開始位置より先へは進めない。
    expect(state.feeds.home.perFilterUntil).toEqual([8900, 9000, 9000]);
    const nextFilters = applyPerFilterUntil(state, 'home', makeFilters(), 9000);
    expect(nextFilters.map((f) => f.until)).toEqual([8900, 9000, 9000]);
  });

  it('computeMoreScanFloors judges coverage per filter and per relay', () => {
    const filters = makeFilters();
    const entries = [
      { ev: { id: 'a', kind: 1, pubkey: FOLLOW, created_at: 8900, tags: [] }, relay: DENSE },
      { ev: { id: 'b', kind: 1, pubkey: FOLLOW, created_at: 8800, tags: [] }, relay: DENSE },
      { ev: { id: 'c', kind: 1, pubkey: FOLLOW, created_at: 500, tags: [] }, relay: SPARSE }
    ];
    // DENSE だけ EOSE: フォローは DENSE のフルページ (8800) が境界。
    // SPARSE の古い1件は途中まで届いた分として 500 を主張するが最大値で負ける。
    // 他フィルターは SPARSE が未完了で0件 = 未走査なので開始位置 9000 に留まる。
    expect(computeMoreScanFloors(entries, new Set([DENSE]), filters, [DENSE, SPARSE]))
      .toEqual([8800, 9000, 9000]);
    // 両方 EOSE: SPARSE のフォローは limit 未満 = 枯渇で制約なし。
    // 他フィルターも両リレー枯渇 (0件) なので制約なし (null = 底揃えに任せる)。
    expect(computeMoreScanFloors(entries, new Set([DENSE, SPARSE]), filters, [DENSE, SPARSE]))
      .toEqual([8800, null, null]);
    // どちらも EOSE なし: 届いた分は新しい順の途中まで走査済みとみなす。
    // フォローは DENSE の届いた最古 (8800) が境界、他は0件で開始位置に留まる。
    expect(computeMoreScanFloors(entries, new Set(), filters, [DENSE, SPARSE]))
      .toEqual([8800, 9000, 9000]);
  });
});

// 回帰: 初期取得で自分の kind:7 がバッファ経由になると、保持件数で
// 切り捨てられたリアクションの状態適用 (addToFeed 内の saveUserReaction 等)
// が走らず、リロード後に自分のリアクションマークが欠けることがあった。
// Zap レシート (9735) に揃えて、自分の kind:7 も addToFeed へ直接渡す。
describe('setupFeedFetcher hist absorb routing', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.subOnce.mockReset();
    mocks.subOnce.mockReturnValue(vi.fn());
    globalThis.localStorage = {
      getItem: vi.fn((key) => (key === 'pubkey' ? 'me_pubkey' : null))
    };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('routes own reactions straight to addToFeed and buffers normal posts and others reactions', () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { home: { list: [], map: new Map() } }
    };
    const addToFeed = vi.fn();
    setupFeedFetcher({
      state,
      feedId: 'home',
      histFilters: [{ kinds: [1, 7, 9735, 30315] }],
      liveFilters: null,
      relays: ['wss://relay.example'],
      addToFeed,
      scheduleRender: vi.fn()
    });

    const cb = mocks.subOnce.mock.calls[0][3];
    const relay = 'wss://relay.example';

    // 通常の投稿と他人のリアクションはバッファ行き (addToFeed は呼ばれない)
    cb({ id: 'post1', kind: 1, pubkey: 'someone', created_at: 100, tags: [] }, relay, false);
    cb({ id: 'react-other', kind: 7, pubkey: 'someone', created_at: 101, tags: [['e', 'post1']] }, relay, false);
    expect(addToFeed).not.toHaveBeenCalled();

    // 自分のリアクション・Zap レシート・ステータスは状態適用のため直接渡す
    cb({ id: 'react-me', kind: 7, pubkey: 'me_pubkey', created_at: 102, tags: [['e', 'post1']] }, relay, false);
    cb({ id: 'zap1', kind: 9735, pubkey: 'wallet', created_at: 103, tags: [] }, relay, false);
    cb({ id: 'status1', kind: 30315, pubkey: 'someone', created_at: 104, tags: [] }, relay, false);

    expect(addToFeed.mock.calls.map((call) => call[1] && call[1].id)).toEqual(['react-me', 'zap1', 'status1']);
  });
});

// 初期取得の自己回復 (回帰固定):
// fetchMore 側の歯抜けは scan floor で守られているが、初期取得の finalize は
// 「届いた分だけでマージ+底揃え」するため、全リレーの EOSE が揃わないまま
// タイムアウトで確定すると、密なリレーのページが欠けたままリストの内側に
// 歯抜けが残る (v1.154.26 テスト環境、アプデ直後の初回ロードで発生)。
// 不完全な時は未完了リレーだけを1回だけ取り直し、union をマージしてから
// 確定することをここで固定する。
describe('setupFeedFetcher hist self-recovery', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    mocks.subOnce.mockReset();
    mocks.subOnce.mockReturnValue(vi.fn());
    globalThis.localStorage = { getItem: vi.fn(() => null) };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('re-fetches only the relays that never EOSEd and merges their events', () => {
    const state = {
      relays: ['wss://dense.example', 'wss://sparse.example'],
      feeds: { home: { list: [], map: new Map() } }
    };
    const onHistFinalize = vi.fn();
    setupFeedFetcher({
      state,
      feedId: 'home',
      histFilters: [{ kinds: [1], limit: 25 }],
      liveFilters: null,
      relays: ['wss://dense.example', 'wss://sparse.example'],
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      onHistFinalize
    });
    expect(mocks.subOnce).toHaveBeenCalledTimes(2);
    const denseCb = mocks.subOnce.mock.calls[0][3];
    const sparseCb = mocks.subOnce.mock.calls[1][3];

    // 密なリレーは完走、過疎リレーは無応答 (EOSE なし)
    denseCb({ id: 'd1', kind: 1, pubkey: 'x', created_at: 1000, tags: [] }, 'wss://dense.example', false);
    denseCb({ id: 'd2', kind: 1, pubkey: 'x', created_at: 900, tags: [] }, 'wss://dense.example', false);
    denseCb(null, 'wss://dense.example', true);
    expect(onHistFinalize).not.toHaveBeenCalled();

    // セーフティタイムアウト → 不完全なので未完了リレーだけ取り直す
    vi.advanceTimersByTime(3000);
    expect(mocks.subOnce).toHaveBeenCalledTimes(3);
    expect(mocks.subOnce.mock.calls[2][1]).toBe('home_hist_wss://sparse.example');
    expect(mocks.subOnce.mock.calls[2][4]).toEqual(['wss://sparse.example']);
    expect(onHistFinalize).not.toHaveBeenCalled();

    // 取り直し分が届いて EOSE → union がマージされて確定する
    const retryCb = mocks.subOnce.mock.calls[2][3];
    retryCb({ id: 's1', kind: 1, pubkey: 'y', created_at: 950, tags: [] }, 'wss://sparse.example', false);
    retryCb(null, 'wss://sparse.example', true);

    expect(onHistFinalize).toHaveBeenCalledTimes(1);
    expect(state.feeds.home.list.map((e) => e.id)).toEqual(['d1', 's1', 'd2']);
    // 取り直し前の古いコールバックから遅れて done が来ても二重確定しない
    sparseCb(null, 'wss://sparse.example', true);
    expect(onHistFinalize).toHaveBeenCalledTimes(1);
  });

  it('retries at most once and finalizes with what arrived when a relay stays silent', () => {
    const state = {
      relays: ['wss://silent.example'],
      feeds: { home: { list: [], map: new Map() } }
    };
    const onHistFinalize = vi.fn();
    setupFeedFetcher({
      state,
      feedId: 'home',
      histFilters: [{ kinds: [1], limit: 25 }],
      liveFilters: null,
      relays: ['wss://silent.example'],
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      onHistFinalize
    });
    const cb = mocks.subOnce.mock.calls[0][3];
    cb({ id: 'only', kind: 1, pubkey: 'x', created_at: 500, tags: [] }, 'wss://silent.example', false);

    vi.advanceTimersByTime(3000);
    expect(mocks.subOnce).toHaveBeenCalledTimes(2);
    expect(onHistFinalize).not.toHaveBeenCalled();

    // 2回目のタイムアウトで確定する (3回目の購読はしない)
    vi.advanceTimersByTime(3000);
    expect(mocks.subOnce).toHaveBeenCalledTimes(2);
    expect(onHistFinalize).toHaveBeenCalledTimes(1);
    expect(state.feeds.home.list.map((e) => e.id)).toEqual(['only']);
  });

  it('does not retry when every relay EOSEd', () => {
    const state = {
      relays: ['wss://relay.example'],
      feeds: { home: { list: [], map: new Map() } }
    };
    const onHistFinalize = vi.fn();
    setupFeedFetcher({
      state,
      feedId: 'home',
      histFilters: [{ kinds: [1], limit: 25 }],
      liveFilters: null,
      relays: ['wss://relay.example'],
      addToFeed: vi.fn(),
      scheduleRender: vi.fn(),
      onHistFinalize
    });
    const cb = mocks.subOnce.mock.calls[0][3];
    cb({ id: 'p1', kind: 1, pubkey: 'x', created_at: 700, tags: [] }, 'wss://relay.example', false);
    cb(null, 'wss://relay.example', true);
    expect(onHistFinalize).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(10000);
    expect(mocks.subOnce).toHaveBeenCalledTimes(1);
  });
});
