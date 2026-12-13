// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  subOnce: vi.fn(),
  unsub: vi.fn(),
  unsubHome: vi.fn(),
  loadProfile: vi.fn().mockResolvedValue(null),
  evaluateMuteState: vi.fn(() => ({ isMuted: false, muteApply: false })),
  shouldDisplayGlobalEvent: vi.fn(() => true),
  resolveGlobalRelays: vi.fn(() => ['wss://relay-jp.nostr.wirednet.jp/']),
  setupSingleFeed: vi.fn(),
  getRenderSettingsWithUiState: vi.fn(() => ({})),
  feedLoadState: {},
  renderEvent: vi.fn((state, ev) => {
    const el = document.createElement('div');
    el.className = 'event';
    el.dataset.eventId = ev.id;
    el.textContent = ev.content || '';
    return el;
  }),
  getGlobalButtonDisplayText: vi.fn(() => '日本リレー'),
  showGlobalRelaySelector: vi.fn(),
  isReadOnlyAccount: vi.fn(() => false),
  showEventModal: vi.fn(),
  cacheEvent: vi.fn(),
  setReplyTarget: vi.fn(),
  reactToEvent: vi.fn(async () => true),
  repostEvent: vi.fn(),
  composerOpen: false,
  openComposerForUrouro: vi.fn(() => {
    mocks.composerOpen = true;
    window.dispatchEvent(new CustomEvent('urouro:composerStateChanged', { detail: { open: true } }));
  }),
  closeComposerForUrouro: vi.fn(() => {
    mocks.composerOpen = false;
    for (const k of Object.keys(mocks.feedLoadState)) delete mocks.feedLoadState[k];
    window.dispatchEvent(new CustomEvent('urouro:composerStateChanged', { detail: { open: false } }));
  }),
  isUrouroComposerOpen: vi.fn(() => mocks.composerOpen)
}));

vi.mock('../../core/relay.js', () => ({
  subOnce: mocks.subOnce,
  getReadRelays: vi.fn((relays) => (relays || []).filter(r => r && r.read !== false).map(r => typeof r === 'string' ? r : r.url)),
  getWriteRelays: vi.fn((relays) => (relays || []).filter(r => r && r.write !== false).map(r => typeof r === 'string' ? r : r.url))
}));

vi.mock('../../core/app-context.js', () => ({
  getAppState: vi.fn(() => null),
  getSettingsManager: vi.fn(() => null)
}));

vi.mock('../../core/nostr-compat.js', () => ({
  getNip19: vi.fn(() => ({ npubEncode: pk => `npub1${pk.slice(0, 8)}` }))
}));

vi.mock('../../core/state.js', () => ({
  cacheEvent: mocks.cacheEvent
}));

vi.mock('../../core/account-manager.js', () => ({
  isReadOnlyAccount: mocks.isReadOnlyAccount
}));

vi.mock('../profile/profile.js', () => ({
  loadProfile: mocks.loadProfile,
  nameFromMeta: vi.fn((meta) => (meta && (meta.display_name || meta.name)) || ''),
  npubShort: vi.fn((pk) => `npub1${String(pk || '').slice(0, 6)}…`)
}));

vi.mock('../../ui/renderers/render-helpers.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    evaluateMuteState: mocks.evaluateMuteState
  };
});

vi.mock('../timeline/lang-filter.js', () => ({
  shouldDisplayGlobalEvent: mocks.shouldDisplayGlobalEvent
}));

vi.mock('../timeline/feed-manager.js', () => ({
  resolveGlobalRelays: mocks.resolveGlobalRelays,
  setupSingleFeed: mocks.setupSingleFeed,
  getRenderSettingsWithUiState: mocks.getRenderSettingsWithUiState
}));

vi.mock('../timeline/feed-renderer.js', () => ({
  feedLoadState: mocks.feedLoadState
}));

vi.mock('../../ui/renderer.js', () => ({
  renderEvent: mocks.renderEvent
}));

vi.mock('../relay/global-relay.js', () => ({
  getGlobalButtonDisplayText: mocks.getGlobalButtonDisplayText,
  showGlobalRelaySelector: mocks.showGlobalRelaySelector
}));

vi.mock('../../ui/modals/event-modal.js', () => ({
  showEventModal: mocks.showEventModal
}));

vi.mock('../post/actions.js', () => ({
  reactToEvent: mocks.reactToEvent,
  repostEvent: mocks.repostEvent,
  signEventWithMode: vi.fn(async (_state, draft) => ({
    ...draft,
    id: 'signed-action-id',
    pubkey: 'a'.repeat(64),
    sig: 'sig'
  }))
}));

vi.mock('../post/composer.js', () => ({
  setReplyTarget: mocks.setReplyTarget,
  openComposerForUrouro: mocks.openComposerForUrouro,
  closeComposerForUrouro: mocks.closeComposerForUrouro,
  isUrouroComposerOpen: mocks.isUrouroComposerOpen
}));

vi.mock('../../utils/i18n.js', () => ({
  t: (key) => key
}));

import {
  initUrouroView,
  resumeUrouroView,
  pauseUrouroView,
  isUrouroActive,
  _resetUrouroControllerForTest
} from './urouro-view.js';
import { getAppState, getSettingsManager } from '../../core/app-context.js';
import { computeSky, computeNextShootingStar } from './urouro-avatar-dom.js';

function makeState(overrides = {}) {
  return {
    pubkey: null,
    pool: { publish: vi.fn() },
    relays: [
      { url: 'wss://yabu.me', read: true, write: true },
      { url: 'wss://nos.lol', read: true, write: true }
    ],
    profiles: new Map(),
    followPetnames: new Map(),
    feeds: {
      home: {
        follows: ['b'.repeat(64)]
      }
    },
    ...overrides
  };
}

function makeSettingsManager(overrides = {}) {
  const settings = { ...overrides };
  return {
    settings,
    get: vi.fn((key) => (key in settings ? settings[key] : null))
  };
}

describe('urouro-view', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.composerOpen = false;
    for (const k of Object.keys(mocks.feedLoadState)) delete mocks.feedLoadState[k];
    mocks.isReadOnlyAccount.mockReturnValue(false);
    mocks.shouldDisplayGlobalEvent.mockReturnValue(true);
    mocks.getGlobalButtonDisplayText.mockReturnValue('日本リレー');
    mocks.resolveGlobalRelays.mockReturnValue(['wss://relay-jp.nostr.wirednet.jp/']);
    localStorage.clear();
    document.body.innerHTML = '<div id="feed-urouro" class="feed active"></div>';
    window.requestAnimationFrame = vi.fn(() => 1);
    window.cancelAnimationFrame = vi.fn();

    mocks.subOnce.mockImplementation((_state, key) => (
      key === 'urouro_live_home' ? mocks.unsubHome : mocks.unsub
    ));
  });

  afterEach(() => {
    _resetUrouroControllerForTest();
    document.body.className = '';
    window.history.replaceState({}, '', '/');
    vi.useRealTimers();
  });

  it('defaults to global mode when logged out with no single-relay select, and unsubscribes on pause', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    expect(isUrouroActive()).toBe(true);
    expect(container.querySelector('.urouro-relay-select')).toBeNull();
    expect(container.querySelector('.urouro-custom-input')).toBeNull();
    expect(container.querySelector('select')).toBeNull();

    const homeBtn = container.querySelector('.urouro-source-btn[data-source="home"]');
    const globalBtn = container.querySelector('.urouro-source-btn[data-source="global"]');
    expect(container.querySelector('.urouro-relay-settings-btn')).toBeNull();
    expect(homeBtn.disabled).toBe(true);
    expect(globalBtn.classList.contains('is-active')).toBe(true);
    expect(globalBtn.textContent).toBe('日本リレー');

    expect(mocks.subOnce).toHaveBeenCalledTimes(1);
    const [subState, subKey, filters, onEvent] = mocks.subOnce.mock.calls[0];
    expect(subState).toBe(state);
    expect(subKey).toBe('urouro_live');
    expect(filters[0].kinds).toEqual([1, 7, 20777]);
    expect(typeof filters[0].since).toBe('number');

    const nowSec = Math.floor(Date.now() / 1000);
    onEvent({
      id: 'ev1',
      pubkey: 'c'.repeat(64),
      kind: 1,
      created_at: nowSec,
      content: 'うろうろテスト投稿',
      tags: []
    });

    expect(container.querySelectorAll('.urouro-avatar').length).toBe(1);
    expect(container.querySelector('.urouro-bubble-text')?.textContent).toBe('うろうろテスト投稿');
    expect(container.querySelector('.urouro-empty-hint')?.hidden).toBe(true);

    pauseUrouroView();
    expect(isUrouroActive()).toBe(false);
    expect(mocks.unsub).toHaveBeenCalledTimes(1);
  });

  it('uses the first petname character as the fallback face, not the 📛 badge', () => {
    const pk = 'c'.repeat(64);
    const state = makeState({
      pubkey: null,
      followPetnames: new Map([[pk, 'たなかさん']])
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const onEvent = mocks.subOnce.mock.calls[0][3];
    onEvent({
      id: 'ev-pet',
      pubkey: pk,
      kind: 1,
      created_at: Math.floor(Date.now() / 1000),
      content: 'ペットネームの人',
      tags: []
    });

    expect(container.querySelector('.urouro-name .petname-badge')).toBeTruthy();
    expect(container.querySelector('.urouro-name')?.textContent).toBe('たなかさん');
    expect(container.querySelector('.urouro-face-fallback')?.textContent).toBe('た');

    pauseUrouroView();
  });

  it('uses global relay settings without gear button, opens selector on right-click, and reacts to nokakoi:globalRelayUpdated', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const homeBtn = container.querySelector('.urouro-source-btn[data-source="home"]');
    const globalBtn = container.querySelector('.urouro-source-btn[data-source="global"]');

    expect(container.querySelector('.urouro-relay-settings-btn')).toBeNull();
    expect(homeBtn.disabled).toBe(false);
    expect(homeBtn.classList.contains('is-active')).toBe(true);
    expect(globalBtn.textContent).toBe('日本リレー');
    expect(mocks.subOnce).toHaveBeenCalledWith(
      state,
      'urouro_live',
      expect.arrayContaining([
        expect.objectContaining({ kinds: [1, 7, 20777], authors: ['b'.repeat(64), myPk] }),
        expect.objectContaining({ kinds: [1, 7, 20777], '#p': [myPk] })
      ]),
      expect.any(Function),
      ['wss://yabu.me', 'wss://nos.lol']
    );

    // Switch to global
    globalBtn.click();
    expect(mocks.subOnce.mock.calls.at(-1)[4]).toEqual(['wss://relay-jp.nostr.wirednet.jp/']);

    // Right-click on globalBtn opens showGlobalRelaySelector
    globalBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(mocks.showGlobalRelaySelector).toHaveBeenCalledTimes(1);
    expect(mocks.showGlobalRelaySelector).toHaveBeenLastCalledWith(state, sm);

    // Global relay updated event updates label and resubscribes
    mocks.getGlobalButtonDisplayText.mockReturnValue('example.relay');
    mocks.resolveGlobalRelays.mockReturnValue(['wss://example.relay/']);
    window.dispatchEvent(new CustomEvent('nokakoi:globalRelayUpdated'));

    expect(globalBtn.textContent).toBe('example.relay');
    expect(mocks.subOnce.mock.calls.at(-1)[4]).toEqual(['wss://example.relay/']);
  });

  it('supports globalMergeHome with home-only relays and alongside selected global relays', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager({ globalMergeHome: true });
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    mocks.resolveGlobalRelays.mockReturnValue([]);
    mocks.shouldDisplayGlobalEvent.mockReturnValue(false);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    // Switch to global when globalRelays is [] and globalMergeHome is true
    mocks.subOnce.mockClear();
    container.querySelector('.urouro-source-btn[data-source="global"]').click();

    expect(mocks.subOnce).toHaveBeenCalledTimes(1);
    expect(mocks.subOnce.mock.calls[0][1]).toBe('urouro_live');
    expect(mocks.subOnce.mock.calls[0][2][0].authors).toEqual(['b'.repeat(64), myPk]);
    expect(mocks.subOnce.mock.calls[0][4]).toEqual(['wss://yabu.me', 'wss://nos.lol']);

    // Home-merged event bypasses shouldDisplayGlobalEvent
    const nowSec = Math.floor(Date.now() / 1000);
    mocks.subOnce.mock.calls[0][3]({
      id: 'home_only_ev',
      pubkey: 'b'.repeat(64),
      kind: 1,
      created_at: nowSec,
      content: 'ホーム統合投稿',
      tags: []
    });
    expect(container.querySelector('.urouro-bubble-text')?.textContent).toBe('ホーム統合投稿');

    // When globalRelays is also present alongside globalMergeHome, subscribes both urouro_live and urouro_live_home
    mocks.subOnce.mockClear();
    mocks.resolveGlobalRelays.mockReturnValue(['wss://relay-jp.nostr.wirednet.jp/']);
    window.dispatchEvent(new CustomEvent('nokakoi:globalRelayUpdated'));

    expect(mocks.subOnce).toHaveBeenCalledTimes(2);
    expect(mocks.subOnce.mock.calls[0][1]).toBe('urouro_live');
    expect(mocks.subOnce.mock.calls[0][4]).toEqual(['wss://relay-jp.nostr.wirednet.jp/']);
    expect(mocks.subOnce.mock.calls[1][1]).toBe('urouro_live_home');
    expect(mocks.subOnce.mock.calls[1][2][0].authors).toEqual(['b'.repeat(64), myPk]);
    expect(mocks.subOnce.mock.calls[1][4]).toEqual(['wss://yabu.me', 'wss://nos.lol']);

    // Merged home stream still bypasses shouldDisplayGlobalEvent, whereas global stream respects it.
    // People already in the plaza stay across relay/source switches (no stage reset).
    mocks.subOnce.mock.calls[0][3]({
      id: 'filtered_global_ev',
      pubkey: 'c'.repeat(64),
      kind: 1,
      created_at: nowSec,
      content: '除外される投稿',
      tags: []
    });
    expect(container.querySelectorAll('.urouro-avatar').length).toBe(1);

    mocks.subOnce.mock.calls[1][3]({
      id: 'merged_home_ev',
      pubkey: 'b'.repeat(64),
      kind: 1,
      created_at: nowSec,
      content: '合流ホーム投稿',
      tags: []
    });
    expect(container.querySelectorAll('.urouro-avatar').length).toBe(1);
    expect(container.querySelector('.urouro-bubble-text')?.textContent).toBe('合流ホーム投稿');

    pauseUrouroView();
    expect(mocks.unsubHome).toHaveBeenCalledTimes(1);
  });

  it('toggles compose button, hides it for read-only accounts, and handles Escape priority over modals/composer/fullscreen', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const shell = container.querySelector('.urouro-shell');
    const toolbar = container.querySelector('.urouro-toolbar');
    const composeBtn = container.querySelector('.urouro-compose-btn');
    const fsBtn = container.querySelector('.urouro-fullscreen-btn');
    expect(composeBtn.parentElement).toBe(shell);
    expect(toolbar.contains(composeBtn)).toBe(false);
    expect(composeBtn.hidden).toBe(false);
    expect(composeBtn.classList.contains('is-active')).toBe(false);

    // Click compose button opens & toggles off
    composeBtn.click();
    expect(mocks.openComposerForUrouro).toHaveBeenCalledWith(state, { focus: true });
    expect(composeBtn.classList.contains('is-active')).toBe(true);
    expect(composeBtn.getAttribute('aria-pressed')).toBe('true');

    composeBtn.click();
    expect(mocks.closeComposerForUrouro).toHaveBeenCalledTimes(1);
    expect(composeBtn.classList.contains('is-active')).toBe(false);

    // Fullscreen + open composer + open modal: Escape skips while modal open, closes composer first, then exits fullscreen
    fsBtn.click();
    composeBtn.click();
    expect(shell.classList.contains('urouro-fullscreen')).toBe(true);
    expect(mocks.composerOpen).toBe(true);

    const modal = document.createElement('div');
    modal.className = 'modal';
    document.body.appendChild(modal);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(mocks.composerOpen).toBe(true);
    expect(shell.classList.contains('urouro-fullscreen')).toBe(true);

    modal.hidden = true;
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(mocks.composerOpen).toBe(false);
    expect(shell.classList.contains('urouro-fullscreen')).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(shell.classList.contains('urouro-fullscreen')).toBe(false);

    // Pause closes open composer
    composeBtn.click();
    expect(mocks.composerOpen).toBe(true);
    pauseUrouroView();
    expect(mocks.composerOpen).toBe(false);

    // Read-only account hides compose button
    mocks.isReadOnlyAccount.mockReturnValue(true);
    resumeUrouroView();
    expect(composeBtn.hidden).toBe(true);
  });

  it('renders locally published events immediately via nokakoi:eventPublished', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    window.dispatchEvent(new CustomEvent('nokakoi:eventPublished', {
      detail: {
        event: {
          id: 'local_ev',
          pubkey: myPk,
          kind: 1,
          created_at: Math.floor(Date.now() / 1000),
          content: 'いま投稿したよ！',
          tags: []
        }
      }
    }));

    expect(container.querySelectorAll('.urouro-avatar').length).toBe(1);
    expect(container.querySelector('.urouro-bubble-text')?.textContent).toBe('いま投稿したよ！');
  });

  it('remembers home/global source selection across sessions', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    localStorage.setItem('urouro-source', 'global');
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    // ログイン中でも記憶したグローバルが優先される
    expect(container.querySelector('.urouro-source-btn[data-source="global"]').classList.contains('is-active')).toBe(true);
    expect(container.querySelector('.urouro-source-btn[data-source="home"]').classList.contains('is-active')).toBe(false);

    // ホームへ切り替えると記憶が更新される
    container.querySelector('.urouro-source-btn[data-source="home"]').click();
    expect(localStorage.getItem('urouro-source')).toBe('home');
    expect(container.querySelector('.urouro-source-btn[data-source="home"]').classList.contains('is-active')).toBe(true);

    pauseUrouroView();
  });

  it('computeSky: sky by hour, season by month, intermittent falling', () => {
    expect(computeSky(new Date(2026, 5, 15, 6, 0)).sky).toBe('dawn');
    expect(computeSky(new Date(2026, 5, 15, 12, 0)).sky).toBe('day');
    expect(computeSky(new Date(2026, 5, 15, 17, 0)).sky).toBe('dusk');
    expect(computeSky(new Date(2026, 5, 15, 22, 0)).sky).toBe('night');
    expect(computeSky(new Date(2026, 5, 15, 3, 0)).sky).toBe('night');

    expect(computeSky(new Date(2026, 11, 15, 12, 0)).season).toBe('snow');
    expect(computeSky(new Date(2026, 0, 15, 12, 0)).season).toBe('snow');
    expect(computeSky(new Date(2026, 2, 25, 12, 0)).season).toBe('sakura');
    expect(computeSky(new Date(2026, 3, 10, 12, 0)).season).toBe('sakura');
    expect(computeSky(new Date(2026, 5, 15, 12, 0)).season).toBe('rain');

    // 間欠: 冬の1日を通して、降る時間と降らない時間の両方がある
    let fallingCount = 0;
    for (let min = 0; min < 24 * 60; min += 7) {
      if (computeSky(new Date(2026, 11, 15, 0, min)).falling) fallingCount += 1;
    }
    expect(fallingCount).toBeGreaterThan(0);
    expect(fallingCount).toBeLessThan(24 * 60 / 7);

    // 雨も間欠で、雪より控えめ
    let rainCount = 0;
    for (let min = 0; min < 24 * 60; min += 7) {
      if (computeSky(new Date(2026, 5, 15, 0, min)).falling) rainCount += 1;
    }
    expect(rainCount).toBeGreaterThan(0);
    expect(rainCount).toBeLessThan(fallingCount);
  });

  it('computeNextShootingStar: deterministic, night only, not while falling', () => {
    const from = new Date(2026, 11, 11, 12, 0);
    const next = computeNextShootingStar(from);
    expect(next).toBeInstanceOf(Date);
    expect(next.getTime()).toBeGreaterThan(from.getTime());
    // 同じ入力なら同じ時刻（みんなの空に同じ星が流れる）
    expect(computeNextShootingStar(from).getTime()).toBe(next.getTime());
    const sky = computeSky(next);
    expect(sky.sky).toBe('night');
    expect(sky.falling).toBe(false);
    // 次の星はその星より後
    const after = computeNextShootingStar(next);
    expect(after.getTime()).toBeGreaterThan(next.getTime());
    expect(computeSky(after).sky).toBe('night');
  });

  it('shows notification bell with unread badge and opens panel from mentions feed', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    const mentions = [
      { id: 'n2', pubkey: 'b'.repeat(64), kind: 7, created_at: nowSec - 10, content: '🧸', tags: [['p', myPk]] },
      { id: 'n1', pubkey: 'c'.repeat(64), kind: 1, created_at: nowSec - 100, content: 'こんにちは', tags: [['p', myPk]] },
      { id: 'n0', pubkey: 'c'.repeat(64), kind: 1, created_at: nowSec - 1000, content: '既読分', tags: [['p', myPk]] }
    ];
    localStorage.setItem(`mentions_last_viewed_at.${myPk}`, String(nowSec - 500));
    mocks.feedLoadState.mentions = { histLoaded: true };
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: mentions, map: new Map(mentions.map(ev => [ev.id, ev])) }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const bell = container.querySelector('.urouro-notif-btn');
    const badge = container.querySelector('.urouro-notif-badge');
    const panel = container.querySelector('.urouro-notif-panel');
    expect(bell.hidden).toBe(false);
    expect(badge.hidden).toBe(false);
    expect(badge.textContent).toBe('2');
    expect(panel.hidden).toBe(true);

    bell.click();
    expect(panel.hidden).toBe(false);
    // 履歴取得済みなら新規購読・履歴取得はしない
    expect(mocks.setupSingleFeed).not.toHaveBeenCalled();
    const rows = panel.querySelectorAll('.urouro-notif-list .event');
    expect(rows.length).toBe(3);
    expect(rows[0].dataset.eventId).toBe('n2');
    expect(mocks.renderEvent).toHaveBeenCalledWith(
      state, mentions[0], expect.anything(), expect.anything(), sm,
      expect.any(Function), expect.any(Function), expect.any(Function), 'mentions'
    );
    // 開いたら既読になりバッジが消える
    expect(localStorage.getItem(`mentions_last_viewed_at.${myPk}`)).toBe(String(nowSec - 10));
    expect(badge.hidden).toBe(true);

    // Esc で閉じる
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(panel.hidden).toBe(true);

    pauseUrouroView();
  });

  it('fetches mentions history once on first panel open when not loaded', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: [], map: new Map() }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const bell = container.querySelector('.urouro-notif-btn');
    const panel = container.querySelector('.urouro-notif-panel');
    bell.click();
    expect(panel.hidden).toBe(false);
    expect(mocks.setupSingleFeed).toHaveBeenCalledTimes(1);
    expect(mocks.setupSingleFeed).toHaveBeenCalledWith('mentions');
    expect(window.__mentionsInitialLoading).toBe(true);
    expect(panel.querySelector('.urouro-notif-empty')?.textContent).toBe('読み込み中…');

    // 取得中に閉じて開き直しても再取得しない
    mocks.feedLoadState.mentions = { histLoading: true, histLoaded: false };
    bell.click();
    bell.click();
    expect(mocks.setupSingleFeed).toHaveBeenCalledTimes(1);
    expect(panel.querySelector('.urouro-notif-empty')?.textContent).toBe('読み込み中…');

    // 取得が中断され histLoaded も立っていない場合は取り直す
    mocks.feedLoadState.mentions = { histLoading: false, histLoaded: false };
    bell.click();
    bell.click();
    expect(mocks.setupSingleFeed).toHaveBeenCalledTimes(2);

    pauseUrouroView();
    expect(panel.hidden).toBe(true);
    delete window.__mentionsInitialLoading;
  });

  it('does not restart mentions history fetch when prefetch is already loading', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    // 裏の先読みで取得中の状態
    mocks.feedLoadState.mentions = { histLoading: true, histLoaded: false };
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: [], map: new Map() }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const bell = container.querySelector('.urouro-notif-btn');
    const panel = container.querySelector('.urouro-notif-panel');
    bell.click();
    expect(panel.hidden).toBe(false);
    // 取得を再起動せず、確定まで読み込み中表示で待つ
    expect(mocks.setupSingleFeed).not.toHaveBeenCalled();
    expect(panel.querySelector('.urouro-notif-empty')?.textContent).toBe('読み込み中…');

    pauseUrouroView();
    delete window.__mentionsInitialLoading;
  });

  it('hides partial mentions behind loading until history is loaded, then lists and marks read', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    // 履歴未確定の間に先に入っている自分の古いリアクションだけの状態
    const ownOld = { id: 'own-old', pubkey: myPk, kind: 7, created_at: nowSec - 3600, content: '🧸', tags: [['p', myPk]] };
    localStorage.setItem(`mentions_last_viewed_at.${myPk}`, String(nowSec - 7200));
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: [ownOld], map: new Map([[ownOld.id, ownOld]]) }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const bell = container.querySelector('.urouro-notif-btn');
    const panel = container.querySelector('.urouro-notif-panel');
    bell.click();
    expect(panel.hidden).toBe(false);
    // 部分表示は隠れて読み込み中だけ。既読にもしない
    expect(panel.querySelectorAll('.urouro-notif-list .event').length).toBe(0);
    expect(panel.querySelector('.urouro-notif-empty')?.textContent).toBe('読み込み中…');
    expect(localStorage.getItem(`mentions_last_viewed_at.${myPk}`)).toBe(String(nowSec - 7200));

    // 履歴が確定して他人の通知も揃ったら、一覧表示＋既読化に切り替わる
    const other = { id: 'other-new', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 10, content: 'やっほー', tags: [['p', myPk]] };
    state.feeds.mentions.list.unshift(other);
    state.feeds.mentions.map.set(other.id, other);
    mocks.feedLoadState.mentions = { histLoaded: true };
    window.dispatchEvent(new CustomEvent('nokakoi:followsUpdated'));

    const rows = panel.querySelectorAll('.urouro-notif-list .event');
    expect(rows.length).toBe(2);
    expect(rows[0].dataset.eventId).toBe('other-new');
    expect(rows[1].dataset.eventId).toBe('own-old');
    expect(localStorage.getItem(`mentions_last_viewed_at.${myPk}`)).toBe(String(nowSec - 10));
    expect(container.querySelector('.urouro-notif-badge').hidden).toBe(true);

    pauseUrouroView();
    delete window.__mentionsInitialLoading;
  });

  it('keeps loading past 3s while mentions history fetch is still in flight', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    const ownOld = { id: 'own-old', pubkey: myPk, kind: 9735, created_at: nowSec - 3600, content: '', tags: [['p', myPk]] };
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: [ownOld], map: new Map([[ownOld.id, ownOld]]) }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    // リレーの EOSE が揃わず取り直し中（histLoading のまま）の状態
    mocks.feedLoadState.mentions = { histLoading: true, histLoaded: false };

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const bell = container.querySelector('.urouro-notif-btn');
    const panel = container.querySelector('.urouro-notif-panel');
    const realNow = Date.now;
    let nowMs = realNow();
    const nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => nowMs);
    try {
      bell.click();
      expect(panel.querySelector('.urouro-notif-empty')?.textContent).toBe('読み込み中…');

      // 旧来の3秒フォールバックを過ぎても、取得中は部分表示しない
      nowMs += 4000;
      bell.click();
      bell.click();
      expect(panel.querySelectorAll('.urouro-notif-list .event').length).toBe(0);
      expect(panel.querySelector('.urouro-notif-empty')?.textContent).toBe('読み込み中…');

      // 履歴が確定したら他人の分とまとめて表示される
      const other = { id: 'other-new', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 10, content: 'やっほー', tags: [['p', myPk]] };
      state.feeds.mentions.list.unshift(other);
      state.feeds.mentions.map.set(other.id, other);
      mocks.feedLoadState.mentions = { histLoading: false, histLoaded: true };
      window.dispatchEvent(new CustomEvent('nokakoi:followsUpdated'));
      const rows = panel.querySelectorAll('.urouro-notif-list .event');
      expect(rows.length).toBe(2);
      expect(rows[0].dataset.eventId).toBe('other-new');
    } finally {
      nowSpy.mockRestore();
    }

    pauseUrouroView();
    delete window.__mentionsInitialLoading;
  });

  it('pre-renders notifications while panel is closed and updates on new arrivals', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    const first = { id: 'n1', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 100, content: 'ひとつめ', tags: [['p', myPk]] };
    mocks.feedLoadState.mentions = { histLoaded: true };
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: [first], map: new Map([[first.id, first]]) }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const bell = container.querySelector('.urouro-notif-btn');
    const panel = container.querySelector('.urouro-notif-panel');
    // 閉じている間に事前描画されている
    expect(panel.hidden).toBe(true);
    let rows = panel.querySelectorAll('.urouro-notif-list .event');
    expect(rows.length).toBe(1);
    expect(rows[0].dataset.eventId).toBe('n1');
    const callsAfterPrerender = mocks.renderEvent.mock.calls.length;

    // 新着が来たら閉じたまま事前描画が更新される
    const second = { id: 'n2', pubkey: 'c'.repeat(64), kind: 1, created_at: nowSec - 10, content: 'ふたつめ', tags: [['p', myPk]] };
    state.feeds.mentions.list.unshift(second);
    state.feeds.mentions.map.set(second.id, second);
    window.dispatchEvent(new CustomEvent('nokakoi:followsUpdated'));
    rows = panel.querySelectorAll('.urouro-notif-list .event');
    expect(rows.length).toBe(2);
    expect(rows[0].dataset.eventId).toBe('n2');

    // 開いても描き直さない（事前描画をそのまま見せる）
    const callsBeforeOpen = mocks.renderEvent.mock.calls.length;
    expect(callsBeforeOpen).toBeGreaterThan(callsAfterPrerender);
    bell.click();
    expect(panel.hidden).toBe(false);
    expect(mocks.renderEvent.mock.calls.length).toBe(callsBeforeOpen);
    expect(panel.querySelectorAll('.urouro-notif-list .event').length).toBe(2);

    pauseUrouroView();
  });

  it('shows confirmed live arrivals above loading while history is not ready', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    // 履歴バイパスで先に入った自分の古い分（__receivedAt なし）は出さない
    const ownOld = { id: 'own-old', pubkey: myPk, kind: 7, created_at: nowSec - 3600, content: '🧸', tags: [['p', myPk]] };
    // live で受け取った確定している新着は上に積む
    const liveNew = { id: 'live-new', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 5, content: '新着', tags: [['p', myPk]], __receivedAt: Date.now() };
    localStorage.setItem(`mentions_last_viewed_at.${myPk}`, String(nowSec - 7200));
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: [liveNew, ownOld], map: new Map([[liveNew.id, liveNew], [ownOld.id, ownOld]]) }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const bell = container.querySelector('.urouro-notif-btn');
    const panel = container.querySelector('.urouro-notif-panel');
    bell.click();
    expect(panel.hidden).toBe(false);
    // 新着だけが上に表示され、その下に読み込み中。自分の古い分は出ない
    let rows = panel.querySelectorAll('.urouro-notif-list .event');
    expect(rows.length).toBe(1);
    expect(rows[0].dataset.eventId).toBe('live-new');
    const listEl = panel.querySelector('.urouro-notif-list');
    expect(listEl.lastElementChild.textContent).toBe('読み込み中…');
    // 履歴未確定の間は既読にしない
    expect(localStorage.getItem(`mentions_last_viewed_at.${myPk}`)).toBe(String(nowSec - 7200));

    // 履歴が確定したら全部まとめて表示され、読み込み中は消えて既読化
    mocks.feedLoadState.mentions = { histLoaded: true };
    window.dispatchEvent(new CustomEvent('nokakoi:followsUpdated'));
    rows = panel.querySelectorAll('.urouro-notif-list .event');
    expect(rows.length).toBe(2);
    expect(rows[0].dataset.eventId).toBe('live-new');
    expect(rows[1].dataset.eventId).toBe('own-old');
    expect(panel.querySelector('.urouro-notif-empty')).toBeNull();
    expect(localStorage.getItem(`mentions_last_viewed_at.${myPk}`)).toBe(String(nowSec - 5));

    pauseUrouroView();
    delete window.__mentionsInitialLoading;
  });

  it('hides notification bell when logged out or read-only', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    expect(container.querySelector('.urouro-notif-btn').hidden).toBe(true);
    pauseUrouroView();

    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    mocks.isReadOnlyAccount.mockReturnValue(true);
    const state2 = makeState({ pubkey: myPk });
    getAppState.mockReturnValue(state2);
    initUrouroView(container, state2, sm);
    resumeUrouroView();
    expect(container.querySelector('.urouro-notif-btn').hidden).toBe(true);
    pauseUrouroView();
  });

  it('reacts from notification panel as plaza reaction and closes open event modal', async () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    const target = { id: 'n1', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec, content: 'hi', tags: [['p', myPk]] };
    mocks.feedLoadState.mentions = { histLoaded: true };
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: [target], map: new Map([[target.id, target]]) }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    container.querySelector('.urouro-notif-btn').click();

    const modal = document.createElement('div');
    modal.id = 'eventModal';
    const closeBtn = document.createElement('button');
    closeBtn.id = 'eventModalClose';
    let closed = false;
    closeBtn.addEventListener('click', () => { closed = true; modal.hidden = true; });
    modal.appendChild(closeBtn);
    document.body.appendChild(modal);

    const reactFn = mocks.renderEvent.mock.calls[0][5];
    const ok = await reactFn(target, '🧸');
    expect(ok).toBe(true);
    expect(mocks.reactToEvent).toHaveBeenCalledWith(state, target, '🧸');
    expect(closed).toBe(true);

    pauseUrouroView();
  });
});
