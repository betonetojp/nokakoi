// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fetchMoreMock = vi.fn();

vi.mock('./feed-fetcher.js', () => ({
  fetchMore: (...args) => fetchMoreMock(...args),
  applyPerFilterUntil: (_state, _id, baseFilters) => baseFilters
}));

vi.mock('../../ui/renderer.js', () => ({
  renderEvent: (_state, ev) => {
    const div = document.createElement('div');
    div.className = 'event';
    div.dataset.eventId = ev.id;
    div.textContent = ev.content || ev.id;
    return div;
  },
  applyReactionToButton: vi.fn()
}));

vi.mock('../../utils/i18n.js', () => ({
  t: (key, params) => {
    if (key === 'feed.load_before' && params && params.time) {
      return `${params.time} 以前を読み込む`;
    }
    if (key === 'feed.load_more') return 'もっと読む';
    if (key === 'loading') return '読み込み中...';
    return key;
  }
}));

import {
  captureFeedUiStateFromDom,
  feedLoadState,
  flushPendingFeedRender,
  getLoadMoreLabel,
  initFeedRenderer,
  renderFeed,
  scheduleRender
} from './feed-renderer.js';

describe('getLoadMoreLabel', () => {
  it('returns default load more text when feed has no paginationUntil', () => {
    const state = {
      feeds: {
        home: { list: [] }
      }
    };
    expect(getLoadMoreLabel('home', state, {})).toBe('もっと読む');
  });

  it('returns formatted load before label when feed has paginationUntil', () => {
    const now = new Date();
    const d = new Date(now.getFullYear(), 9, 19, 14, 30);
    const ts = Math.floor(d.getTime() / 1000);
    const state = {
      feeds: {
        home: { list: [], paginationUntil: ts }
      }
    };
    expect(getLoadMoreLabel('home', state, {})).toBe('10/19 14:30 以前を読み込む');
  });

  it('returns formatted load before label for merged global when mergedPaginationUntil is set', () => {
    const d = new Date(2025, 11, 31, 23, 59);
    const ts = Math.floor(d.getTime() / 1000);
    const state = {
      feeds: {
        global: { list: [], mergedPaginationUntil: ts }
      }
    };
    const options = {
      settingsManager: {
        get: (k) => k === 'globalMergeHome'
      }
    };
    expect(getLoadMoreLabel('global', state, options)).toBe('2025/12/31 23:59 以前を読み込む');
  });

  it('falls back to default load more text if paginationUntil is invalid', () => {
    const state = {
      feeds: {
        home: { list: [], paginationUntil: 0 }
      }
    };
    expect(getLoadMoreLabel('home', state, {})).toBe('もっと読む');
  });
});

describe('scroll-time load more rendering', () => {
  let mockObserver;

  beforeEach(() => {
    vi.useFakeTimers();
    fetchMoreMock.mockReset();
    document.body.innerHTML = '<div class="tabs"></div><div id="feed-global" class="feed active"></div>';
    Object.defineProperty(window, 'scrollY', { value: 0, writable: true, configurable: true });
    window.scrollTo = vi.fn();
    delete feedLoadState.global;

    mockObserver = {
      observe: vi.fn(),
      unobserve: vi.fn(),
      disconnect: vi.fn()
    };
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    document.body.innerHTML = '';
  });

  it('renders load-more appended items immediately during active back-scrolling while deferring top live items until scroll idle', async () => {
    const state = {
      relays: [],
      feeds: {
        global: {
          list: [
            { id: 'ev-1', kind: 1, created_at: 1000, content: 'first' },
            { id: 'ev-2', kind: 1, created_at: 900, content: 'second' }
          ],
          map: new Map()
        }
      }
    };

    const options = {
      nip19: null,
      settingsManager: { get: () => false },
      getRenderSettingsWithUiState: () => ({}),
      ensureFeedUiState: () => ({}),
      findEventById: () => null,
      resolveGlobalRelays: () => ['wss://relay.example.com'],
      setupInfiniteScrollObserver: () => mockObserver,
      getInfiniteScrollObserver: () => mockObserver,
      addToFeed: vi.fn()
    };

    initFeedRenderer(state, options);
    renderFeed('global', true);

    const feedEl = document.getElementById('feed-global');
    feedEl.getBoundingClientRect = () => ({ top: -300, bottom: 500, height: 800 });
    expect(Array.from(feedEl.querySelectorAll('.event')).map(n => n.dataset.eventId)).toEqual(['ev-1', 'ev-2']);

    // Simulate active user back-scrolling
    window.scrollY = 300;
    window.dispatchEvent(new Event('wheel'));
    window.dispatchEvent(new Event('scroll'));

    // 1) A live event arrives at top during scroll -> buffered, not inserted yet
    state.feeds.global.list.unshift({ id: 'ev-live', kind: 1, created_at: 1100, content: 'live' });
    scheduleRender('global', 10);
    vi.advanceTimersByTime(50);
    expect(Array.from(feedEl.querySelectorAll('.event')).map(n => n.dataset.eventId)).toEqual(['ev-1', 'ev-2']);

    // 2) Infinite scroll triggers load-more while still scrolling!
    fetchMoreMock.mockImplementation(() => {
      state.feeds.global.list.push(
        { id: 'ev-3', kind: 1, created_at: 800, content: 'third' },
        { id: 'ev-4', kind: 1, created_at: 700, content: 'fourth' }
      );
      return Promise.resolve({ appendedCount: 2, totalCount: 5 });
    });

    const loadMoreBtn = feedEl.querySelector('.load-more-btn');
    expect(loadMoreBtn).not.toBeNull();
    mockObserver.observe.mockClear();
    mockObserver.unobserve.mockClear();

    loadMoreBtn.click();
    await Promise.resolve();
    vi.advanceTimersByTime(5); // still well within 280ms scroll-idle window!

    // Older items ev-3, ev-4 MUST already be rendered at the bottom while ev-live stays deferred!
    expect(Array.from(feedEl.querySelectorAll('.event')).map(n => n.dataset.eventId)).toEqual([
      'ev-1',
      'ev-2',
      'ev-3',
      'ev-4'
    ]);
    expect(window.scrollTo).not.toHaveBeenCalled();

    // Old sentinel/button unobserved, newly attached sentinel/button observed for next page preload!
    expect(mockObserver.unobserve).toHaveBeenCalled();
    const currentSentinel = feedEl.querySelector('.feed-scroll-sentinel');
    const currentBtn = feedEl.querySelector('.load-more-btn');
    expect(mockObserver.observe).toHaveBeenCalledWith(currentSentinel);
    expect(mockObserver.observe).toHaveBeenCalledWith(currentBtn);

    // 3) Once scrolling stops (280ms idle), deferred live item ev-live flushes at top!
    vi.advanceTimersByTime(300);
    expect(Array.from(feedEl.querySelectorAll('.event')).map(n => n.dataset.eventId)).toEqual([
      'ev-live',
      'ev-1',
      'ev-2',
      'ev-3',
      'ev-4'
    ]);
  });

  it('captures data-has-cw="1" expanded CWs and preserves expanded state when DOM is empty on tab return', () => {
    const uiState = {
      expandedCwEventIds: new Set(),
      expandedMutedEventIds: new Set(),
      selectedEventId: null
    };
    const state = {
      feeds: {
        home: { list: [] }
      }
    };
    initFeedRenderer(state, {
      nip19: {},
      settingsManager: { get: () => false },
      ensureFeedUiState: () => uiState,
      getRenderSettingsWithUiState: () => ({}),
      findEventById: () => null,
      setupInfiniteScrollObserver: vi.fn(),
      getInfiniteScrollObserver: () => mockObserver
    });

    const feedEl = document.getElementById('feed-global');
    feedEl.innerHTML = '<div class="event" data-event-id="cw-open" data-has-cw="1"><div class="cw-fold-bar cw-embedded-fold-bar"></div></div>' +
      '<div class="event" data-event-id="cw-closed" data-has-cw="1"><div class="cw-fold-bar"></div></div>';

    captureFeedUiStateFromDom('home', feedEl);
    expect(Array.from(uiState.expandedCwEventIds)).toEqual(['cw-open']);

    // Tab hide clears feedEl.innerHTML; captureFeedUiStateFromDom on empty DOM must NOT wipe expandedCwEventIds
    feedEl.innerHTML = '';
    captureFeedUiStateFromDom('home', feedEl);
    expect(Array.from(uiState.expandedCwEventIds)).toEqual(['cw-open']);
  });

  it('shows loading indicator and does not show load-more button when feed has 0 events and histLoaded is false', () => {
    const state = {
      relays: [],
      feeds: {
        global: {
          list: [],
          map: new Map()
        }
      }
    };
    initFeedRenderer(state, {
      nip19: null,
      settingsManager: { get: () => false },
      getRenderSettingsWithUiState: () => ({}),
      ensureFeedUiState: () => ({}),
      findEventById: () => null,
      setupInfiniteScrollObserver: vi.fn(),
      getInfiniteScrollObserver: () => mockObserver
    });

    feedLoadState.global = { histLoaded: false };
    renderFeed('global', true);

    const feedEl = document.getElementById('feed-global');
    expect(feedEl.textContent).toContain('読み込み中...');
    expect(feedEl.querySelector('.load-more-btn')).toBeNull();

    // Now events arrive: loading placeholder should disappear, events and load-more button rendered
    state.feeds.global.list.push({ id: 'ev-first', kind: 1, created_at: 1000, content: 'first post' });
    feedLoadState.global.histLoaded = true;
    renderFeed('global', false);

    expect(feedEl.querySelector('.muted.text-center')).toBeNull();
    expect(feedEl.querySelector('.load-more-btn')).not.toBeNull();
    expect(Array.from(feedEl.querySelectorAll('.event')).map(n => n.dataset.eventId)).toEqual(['ev-first']);
  });

  it('shows partial events as they arrive during initial history fetch', () => {
    const state = {
      relays: [],
      feeds: {
        global: {
          // 履歴バッファをバイパスして先に入った自分の古い分だけの状態
          list: [{ id: 'own-old', kind: 7, created_at: 1000, content: 'own' }],
          map: new Map()
        }
      }
    };
    initFeedRenderer(state, {
      nip19: null,
      settingsManager: { get: () => false },
      getRenderSettingsWithUiState: () => ({}),
      ensureFeedUiState: () => ({}),
      findEventById: () => null,
      setupInfiniteScrollObserver: vi.fn(),
      getInfiniteScrollObserver: () => mockObserver
    });

    // 通常フィードは取得中でも取れたものから表示する
    feedLoadState.global = { histLoading: true, histLoaded: false };
    renderFeed('global', true);
    const feedEl = document.getElementById('feed-global');
    expect(Array.from(feedEl.querySelectorAll('.event')).map(n => n.dataset.eventId))
      .toEqual(['own-old']);

    // 履歴確定で他人の分も揃ったら時系列順に表示される
    state.feeds.global.list.unshift({ id: 'other-new', kind: 1, created_at: 2000, content: 'other' });
    feedLoadState.global = { histLoading: false, histLoaded: true };
    renderFeed('global', true);
    expect(Array.from(feedEl.querySelectorAll('.event')).map(n => n.dataset.eventId))
      .toEqual(['other-new', 'own-old']);

    // histLoaded 後の再取得中は既存表示を維持する
    feedLoadState.global = { histLoading: true, histLoaded: true };
    renderFeed('global', true);
    expect(feedEl.querySelectorAll('.event').length).toBe(2);
    expect(feedEl.querySelector('.muted.text-center')).toBeNull();
  });

  it('lights scrollToTopBtn.has-new during scroll and flushes immediately on nokakoi:scrollToTop', () => {
    document.body.insertAdjacentHTML('beforeend', '<button id="scrollToTopBtn" hidden></button>');
    const state = {
      feeds: {
        global: {
          list: [{ id: 'ev-1', kind: 1, created_at: 1000, content: 'first' }],
          map: new Map()
        }
      }
    };
    initFeedRenderer(state, {
      nip19: {},
      settingsManager: { get: () => false },
      ensureFeedUiState: () => ({}),
      getRenderSettingsWithUiState: () => ({}),
      findEventById: () => null,
      setupInfiniteScrollObserver: vi.fn(),
      getInfiniteScrollObserver: () => mockObserver
    });

    renderFeed('global', true);
    const feedEl = document.getElementById('feed-global');
    feedEl.getBoundingClientRect = () => ({ top: -300, bottom: 500, height: 800 });
    const topBtn = document.getElementById('scrollToTopBtn');

    window.scrollY = 300;
    window.dispatchEvent(new Event('wheel'));
    window.dispatchEvent(new Event('scroll'));

    state.feeds.global.list.unshift({ id: 'ev-new-top', kind: 1, created_at: 1200, content: 'newest' });
    scheduleRender('global', 10);

    expect(topBtn.classList.contains('has-new')).toBe(true);
    expect(Array.from(feedEl.querySelectorAll('.event')).map(n => n.dataset.eventId)).toEqual(['ev-1']);

    flushPendingFeedRender('global');
    expect(Array.from(feedEl.querySelectorAll('.event')).map(n => n.dataset.eventId)).toEqual(['ev-new-top', 'ev-1']);
  });

  it('shows no_messages placeholder in bitchat when 0 events and histLoaded is true, and replaces it with event on arrival', () => {
    document.body.insertAdjacentHTML('beforeend', '<div id="feed-bitchat" class="feed active"></div>');
    const state = {
      relays: [],
      feeds: {
        bitchat: {
          list: [],
          map: new Map()
        }
      }
    };
    initFeedRenderer(state, {
      nip19: null,
      settingsManager: { get: () => false },
      getRenderSettingsWithUiState: () => ({}),
      ensureFeedUiState: () => ({}),
      findEventById: () => null,
      setupInfiniteScrollObserver: vi.fn(),
      getInfiniteScrollObserver: () => mockObserver
    });

    feedLoadState.bitchat = { histLoaded: false };
    renderFeed('bitchat', true);
    const feedEl = document.getElementById('feed-bitchat');
    expect(feedEl.textContent).toContain('読み込み中...');

    feedLoadState.bitchat.histLoaded = true;
    renderFeed('bitchat', false);
    expect(feedEl.textContent).not.toContain('読み込み中...');
    expect(feedEl.textContent).toContain('channel.no_messages');

    state.feeds.bitchat.list.push({ id: 'bitchat-ev-1', kind: 20000, created_at: 2000, content: 'hello omochat' });
    renderFeed('bitchat', false);
    expect(feedEl.textContent).not.toContain('channel.no_messages');
    expect(Array.from(feedEl.querySelectorAll('.event')).map(n => n.dataset.eventId)).toEqual(['bitchat-ev-1']);
  });

  it('defers DOM rendering for inactive feeds while updating topEventId and notify dot, then renders on tab:changed', () => {
    document.body.innerHTML = `
      <div class="tabs"><button class="tab" data-tab="home"></button></div>
      <div id="feed-home" class="feed"></div>
    `;
    window.__nokakoiFeedsReady = true;
    try {
      const state = {
        relays: [],
        feeds: {
          home: {
            list: [{ id: 'home-1', kind: 1, created_at: 3000, content: 'hidden post' }],
            map: new Map()
          }
        }
      };
      initFeedRenderer(state, {
        nip19: null,
        settingsManager: { get: () => false },
        getRenderSettingsWithUiState: () => ({}),
        ensureFeedUiState: () => ({}),
        findEventById: () => null,
        setupInfiniteScrollObserver: vi.fn(),
        getInfiniteScrollObserver: () => mockObserver
      });

      const homeFeedEl = document.getElementById('feed-home');
      const homeTabEl = document.querySelector('.tab[data-tab="home"]');
      feedLoadState.home = { histLoaded: true };

      renderFeed('home', false);
      expect(homeFeedEl.querySelectorAll('.event').length).toBe(0);
      expect(homeFeedEl.dataset.topEventId).toBe('home-1');
      expect(homeTabEl.classList.contains('has-new-dot')).toBe(true);

      // タブをアクティブにして tab:changed を飛ばすと遅延分が描画される
      homeFeedEl.classList.add('active');
      window.dispatchEvent(new CustomEvent('tab:changed', { detail: { tab: 'home' } }));
      vi.advanceTimersByTime(10);
      expect(Array.from(homeFeedEl.querySelectorAll('.event')).map(n => n.dataset.eventId)).toEqual(['home-1']);
    } finally {
      delete window.__nokakoiFeedsReady;
      delete feedLoadState.home;
    }
  });
});
