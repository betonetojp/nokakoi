// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const mocks = vi.hoisted(() => ({
  subOnce: vi.fn(),
  unsub: vi.fn(),
  unsubHome: vi.fn(),
  loadProfile: vi.fn().mockResolvedValue(null),
  evaluateMuteState: vi.fn(() => ({ isMuted: false, muteApply: false })),
  shouldDisplayGlobalEvent: vi.fn(() => true),
  resolveGlobalRelays: vi.fn(() => ['wss://relay-jp.nostr.wirednet.jp/']),
  getRenderSettingsWithUiState: vi.fn(() => ({})),
  setupSingleFeed: vi.fn(),
  isFeedHistLoaded: vi.fn(() => false),
  hasSubscriptionKey: vi.fn(() => true),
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
    window.dispatchEvent(new CustomEvent('urouro:composerStateChanged', { detail: { open: false } }));
  }),
  isUrouroComposerOpen: vi.fn(() => mocks.composerOpen),
  publishReplaceableEvent: vi.fn(async () => ({}))
}));

vi.mock('../../core/relay.js', () => ({
  defaultRelays: [
    { url: 'wss://relay-jp.nostr.wirednet.jp', read: true, write: true },
    { url: 'wss://yabu.me', read: true, write: true },
    { url: 'wss://relay.coinos.io', read: true, write: true },
    { url: 'wss://relay.primal.net', read: true, write: true }
  ],
  subOnce: mocks.subOnce,
  hasSubscriptionKey: mocks.hasSubscriptionKey,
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

vi.mock('../../core/replaceable-event.js', async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, publishReplaceableEvent: mocks.publishReplaceableEvent };
});

vi.mock('../profile/profile.js', () => ({
  loadProfile: mocks.loadProfile,
  renderProfileEmojiText: vi.fn((text, tags) => {
    const map = new Map((Array.isArray(tags) ? tags : [])
      .filter(tag => Array.isArray(tag) && tag[0] === 'emoji' && tag[1] && tag[2])
      .map(tag => [String(tag[1]), String(tag[2])]));
    return String(text ?? '')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replace(/:([A-Za-z0-9_+-]+):/g, (m, code) => map.has(code)
        ? `<img class="custom-emoji profile-inline-emoji" src="${map.get(code)}" alt=":${code}:">`
        : m);
  }),
  renderDisplayNameHtml: vi.fn((state, pubkey, text) => {
    const prof = state && state.profiles ? state.profiles.get(pubkey) : null;
    const tags = prof && Array.isArray(prof._tags) ? prof._tags : [];
    const map = new Map(tags.filter(tag => Array.isArray(tag) && tag[0] === 'emoji' && tag[1] && tag[2])
      .map(tag => [String(tag[1]), String(tag[2])]));
    return String(text ?? '')
      .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;')
      .replace(/:([A-Za-z0-9_+-]+):/g, (m, code) => map.has(code)
        ? `<img class="custom-emoji profile-inline-emoji" src="${map.get(code)}" alt=":${code}:">`
        : m);
  }),
  truncateNameWithEmoji: vi.fn((name) => String(name ?? '')),
  nameFromMeta: vi.fn((meta) => (meta && (meta.display_name || meta.name)) || ''),
  npubShort: vi.fn((pk) => `npub1${String(pk || '').slice(0, 6)}…`),
  isPetnameDisplayEnabled: vi.fn(() => {
    try {
      const saved = localStorage.getItem('appSettings');
      if (saved && JSON.parse(saved).showPetnames === false) return false;
    } catch (e) {}
    return true;
  })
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
  getRenderSettingsWithUiState: mocks.getRenderSettingsWithUiState,
  setupSingleFeed: mocks.setupSingleFeed,
  isFeedHistLoaded: mocks.isFeedHistLoaded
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
  _getUrouroControllerForTest,
  _resetUrouroControllerForTest,
  actionWheelVisibleCount,
  buildSignNewsBody,
  actionWheelRotateStart,
  actionWheelOrder,
  actionWheelAccumulate,
  actionWheelPeekTopIndex
} from './urouro-view.js';
import { getAppState, getSettingsManager } from '../../core/app-context.js';
import {
  computeSky,
  computeNextShootingStar,
  computeFlyingCompanionShadow,
  computeCompanionJumpHeight,
  computeCompanionLiftTarget,
  stepCompanionLift,
  nextCompanionYankState,
  computeCompanionYankLiftTarget,
  computeCompanionLeashSagTarget,
  stepCompanionLeashSag,
  COMPANION_LEASH_BULGE_START_PX,
  COMPANION_YANK_ENTER_PX,
  COMPANION_YANK_EXIT_PX,
  dashArmDirection,
  computeNormalArmVisibility,
  computeDashArmRoot
} from './urouro-avatar-dom.js';
import {
  recordUrouroChannelPost,
  recordUrouroChannelReact,
  urouroAchievementsStorageKey,
  recordUrouroChannelReact,
  UROURO_CHANNEL_ID,
  jstDateKey,
  recordPlazaEntry,
  readLastPlazaEntry,
  RETURN_BOOST_DURATION_MS
} from './urouro-equipment.js';
import {
  lotteryMonthState,
  lotteryNumberFor
} from './urouro-lottery.js';
import {
  investmentEntry,
  investmentMarketFor,
  investmentSettleDelta
} from './urouro-investment.js';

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
    mocks.isReadOnlyAccount.mockReturnValue(false);
    mocks.shouldDisplayGlobalEvent.mockReturnValue(true);
    mocks.getGlobalButtonDisplayText.mockReturnValue('日本リレー');
    mocks.resolveGlobalRelays.mockReturnValue(['wss://relay-jp.nostr.wirednet.jp/']);
    mocks.hasSubscriptionKey.mockReturnValue(true);
    mocks.isFeedHistLoaded.mockReturnValue(false);
    delete window.__mentionsInitialLoading;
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
    expect(container.querySelector('select:not(.urouro-speech-select)')).toBeNull();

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
    expect(filters[0].kinds).toEqual([1, 7, 20777, 20778]);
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

  it('counts urouro channel posts for the channel-post achievement even while paused', () => {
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
    // 広場を開いていない（pause 中）でもチャンネル投稿は数える
    const channelId = '41178cc45e20836972495b154252e7f48b9570af1668806fade09a60b8611fe0';
    const publish = (tags) => {
      // 発行フック（notifyPublishedEvent）が先にカウンタへ記録し、その後イベントが飛ぶ
      if (tags.some(tag => tag[0] === 'e' && tag[1] === UROURO_CHANNEL_ID)) {
        recordUrouroChannelPost(myPk);
      }
      window.dispatchEvent(new CustomEvent('nokakoi:eventPublished', {
        detail: {
          event: {
            id: `ev-${Math.random()}`, pubkey: myPk, kind: 42,
            created_at: Math.floor(Date.now() / 1000), content: 'こんにちは', tags
          }
        }
      }));
    };
    publish([['e', 'f'.repeat(64), '', 'root']]); // 別チャンネルは数えない
    publish([['e', channelId, '', 'root']]);

    let ach = JSON.parse(localStorage.getItem(`urouro-achievements:${myPk}`));
    expect(ach.counters.channelPosts).toBe(1);
    expect(ach.unlocked['channel-post']).toBeFalsy(); // 解除のお知らせは広場に来たとき

    resumeUrouroView();
    ach = JSON.parse(localStorage.getItem(`urouro-achievements:${myPk}`));
    expect(ach.unlocked['channel-post']).toBeTruthy();

    pauseUrouroView();
  });

  it('unlocks omochat hug and fish achievements from local activity counts', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    localStorage.setItem(`urouro-activity-counts:${myPk}`, JSON.stringify({
      zaps: 0, omochatHug: 2, omochatFish: 1
    }));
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

    const ach = JSON.parse(localStorage.getItem(`urouro-achievements:${myPk}`));
    expect(ach.unlocked['omochat-hug']).toBeTruthy();
    expect(ach.unlocked['omochat-fish']).toBeTruthy();

    pauseUrouroView();
  });

  it('backfills the channel-post achievement from a relay query on entry', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const channelId = '41178cc45e20836972495b154252e7f48b9570af1668806fade09a60b8611fe0';
    const subscribeMany = vi.fn((relays, filters, cbs) => {
      const f = filters[0];
      if (f.kinds.includes(42) && f['#e']?.includes(channelId)) {
        cbs.onevent({
          id: 'past-channel-post', pubkey: myPk, kind: 42,
          created_at: 100, content: 'わーい',
          tags: [['e', channelId, '', 'root']]
        });
      }
      cbs.oneose();
      return { close: vi.fn() };
    });
    const state = makeState({
      pubkey: myPk,
      pool: { publish: vi.fn(), subscribeMany },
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

    const ach = JSON.parse(localStorage.getItem(`urouro-achievements:${myPk}`));
    expect(ach.counters.channelPosts).toBe(1);
    expect(ach.unlocked['channel-post']).toBeTruthy();

    pauseUrouroView();
  });

  it('shows a channel button on the signboard news tab only', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    container.querySelector('.urouro-sign-btn').click();
    const channelBtn = container.querySelector('.urouro-sign-channel-btn');
    expect(channelBtn).toBeTruthy();
    expect(channelBtn.textContent).toContain('うろうろチャンネル');
    expect(container.querySelector('.urouro-sign-body').textContent)
      .toContain('更新情報はうろうろチャンネルで流してるよ');

    // 遊び方タブにはチャンネルボタンは出ず、統計リンクが出る
    const howtoTab = [...container.querySelectorAll('.urouro-sign-tab')]
      .find(el => el.textContent === '遊び方');
    howtoTab.click();
    expect(container.querySelector('.urouro-sign-stats-btn')).toBeTruthy();
    expect(container.querySelector('.urouro-sign-stats-btn').textContent)
      .toContain('統計');
    expect([...container.querySelectorAll('.urouro-sign-channel-btn')]
      .filter(el => el.textContent.includes('チャンネル'))).toHaveLength(0);

    pauseUrouroView();
  });

  it('shows only the active count with an icon in the status badge', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const badge = container.querySelector('.urouro-status');
    expect(badge).toBeTruthy();
    expect(badge.querySelector('.urouro-btn-icon')).toBeTruthy();
    expect(badge.querySelector('.urouro-status-dot')).toBeNull();
    expect(container.querySelector('.urouro-status-text')?.textContent).toBe('0人');
    expect(badge.title).toContain('うろうろ中 0人');

    // 20777 を送った人だけ「うろうろ中」に数える（投稿だけの人は数えない）
    const onEvent = mocks.subOnce.mock.calls[0][3];
    const nowSec = Math.floor(Date.now() / 1000);
    onEvent({
      id: 'ev-post',
      pubkey: 'c'.repeat(64),
      kind: 1,
      created_at: nowSec,
      content: '投稿だけの人',
      tags: []
    });
    expect(container.querySelector('.urouro-status-text')?.textContent).toBe('0人');

    onEvent({
      id: 'ev-act',
      pubkey: 'd'.repeat(64),
      kind: 20777,
      created_at: nowSec,
      content: '',
      tags: [['t', 'nokakoi-urouro'], ['action', 'wave']]
    });
    expect(container.querySelector('.urouro-status-text')?.textContent).toBe('1人');
    expect(badge.title).toContain('うろうろ中 1人');

    // ベータ広場（kind:20778）でアクションした人も「今アクションしてる人」
    // として数える。βマーク付きで広場に現れる
    onEvent({
      id: 'ev-act-beta',
      pubkey: 'e'.repeat(64),
      kind: 20778,
      created_at: nowSec,
      content: '',
      tags: [['t', 'nokakoi-urouro-beta'], ['action', 'wave']]
    });
    expect(container.querySelector('.urouro-status-text')?.textContent).toBe('2人');
    const betaAvatar = container.querySelector(`.urouro-avatar[data-pubkey="${'e'.repeat(64)}"]`);
    expect(betaAvatar).toBeTruthy();
    expect(betaAvatar.querySelector('.urouro-beta-chip')?.hidden).toBe(false);
    const prodAvatar = container.querySelector(`.urouro-avatar[data-pubkey="${'d'.repeat(64)}"]`);
    expect(prodAvatar.querySelector('.urouro-beta-chip')?.hidden).toBe(true);

    // 同じ人が投稿しても二重には数えない
    onEvent({
      id: 'ev-post-beta',
      pubkey: 'e'.repeat(64),
      kind: 1,
      created_at: nowSec,
      content: 'ベータから投稿',
      tags: []
    });
    expect(container.querySelector('.urouro-status-text')?.textContent).toBe('2人');

    pauseUrouroView();
  });

  it('explains the beta mark on the signboard how-to tab', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    container.querySelector('.urouro-sign-btn').click();
    const howtoTab = [...container.querySelectorAll('.urouro-sign-tab')]
      .find(el => el.textContent.includes('遊び方'));
    howtoTab.click();
    const body = container.querySelector('.urouro-sign-body');
    expect(body.textContent).toContain('βマークはベータ広場から来てるうろびとの印だよ');

    pauseUrouroView();
  });

  it('reflects equipment changes from another window via the storage event', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const balanceText = () => container.querySelector('.urouro-uro-balance')?.textContent || '';
    expect(balanceText()).toContain('0');

    const incoming = {
      equipped: {},
      owned: ['crown'],
      uro: { earned: 12, spent: 2 },
      achievements: [],
      counters: {},
      plazaPostReward: { '2026-12-21': 5 },
      updatedAt: Date.now() + 1000
    };
    window.dispatchEvent(new StorageEvent('storage', {
      key: `urouro-equipment:${myPk}`,
      newValue: JSON.stringify(incoming)
    }));
    expect(balanceText()).toContain('10');
    // 広場投稿ボーナスの支払い記録も別窓から取り込まれる（二重払い防止）
    expect(_getUrouroControllerForTest()._equipment.plazaPostReward)
      .toEqual({ '2026-12-21': 5 });

    // 別アカウントのキーは無視する
    window.dispatchEvent(new StorageEvent('storage', {
      key: `urouro-equipment:${'b'.repeat(64)}`,
      newValue: JSON.stringify({ ...incoming, uro: { earned: 99, spent: 0 } })
    }));
    expect(balanceText()).toContain('10');

    pauseUrouroView();
  });

  it('places an investment order from the invest tab and escrows the stake', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._equipment.uro = { earned: 120, spent: 0 };

    container.querySelector('.urouro-bag-btn').click();
    container.querySelector('.urouro-item-box-tab[data-mode="invest"]').click();
    // ヒント2つ（風向き・にぎわい）が出る
    expect(container.querySelectorAll('.urouro-invest-hint')).toHaveLength(2);
    // さがる＋100ウーロを選んで注文する
    const choices = [...container.querySelectorAll('.urouro-invest-choice')];
    choices.find(el => el.textContent.includes('さがる')).click();
    [...container.querySelectorAll('.urouro-invest-choice')]
      .find(el => el.textContent === '100').click();
    container.querySelector('.urouro-invest-order').click();

    const todayKey = jstDateKey(Date.now());
    expect(investmentEntry(view._equipment.investment, todayKey))
      .toMatchObject({ dir: 'down', stake: 100, escrow: 100, watch: false, settled: false });
    // 賭け金は spent へ預けられ、残高表示も減る
    expect(view._equipment.uro).toEqual({ earned: 120, spent: 100 });
    expect(container.querySelector('.urouro-invest-current')?.textContent).toContain('100');
    // 同じ内容のままでは注文ボタンが押せない
    expect(container.querySelector('.urouro-invest-order').disabled).toBe(true);

    // 投資タブは投資／うろくじの2ページ。ページャでめくれる
    const pageLabel = () => container.querySelector('.urouro-item-page-label').textContent;
    expect(pageLabel()).toContain('ウーロ投資');
    expect(container.querySelector('.urouro-lottery-box')).toBeNull();
    const pagerBtns = container.querySelectorAll('.urouro-item-pager .urouro-shop-pager-btn');
    pagerBtns[1].click();
    expect(pageLabel()).toContain('うろくじ抽選');
    expect(container.querySelector('.urouro-invest-order')).toBeNull();
    expect(container.querySelector('.urouro-lottery-box')).not.toBeNull();
    container.querySelectorAll('.urouro-item-pager .urouro-shop-pager-btn')[0].click();
    expect(pageLabel()).toContain('ウーロ投資');
    expect(container.querySelector('.urouro-invest-order')).not.toBeNull();

    pauseUrouroView();
  });

  it('settles yesterday investment on item box open and shows the result', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    const yesterdayKey = jstDateKey(Date.now() - 24 * 60 * 60 * 1000);
    view._equipment.uro = { earned: 200, spent: 100 };
    view._equipment.investment = {
      [yesterdayKey]: {
        dir: 'up', stake: 100, escrow: 100, watch: false,
        orderedAt: Date.now() - 24 * 60 * 60 * 1000, settled: false, delta: null, settledAt: null
      }
    };

    container.querySelector('.urouro-bag-btn').click();
    const market = investmentMarketFor(yesterdayKey);
    const expectedDelta = investmentSettleDelta(100, 'up', market.returnPct);
    expect(investmentEntry(view._equipment.investment, yesterdayKey).settled).toBe(true);
    expect(view._equipment.uro.earned - view._equipment.uro.spent).toBe(200 + expectedDelta);
    // 二度開いても二重精算しない
    const earnedAfter = view._equipment.uro.earned;
    view._settleInvestments();
    expect(view._equipment.uro.earned).toBe(earnedAfter);

    container.querySelector('.urouro-item-box-tab[data-mode="invest"]').click();
    expect(container.querySelector('.urouro-invest-result-line')?.textContent)
      .toContain(`${expectedDelta > 0 ? '+' : ''}${expectedDelta}`);
    expect(container.querySelectorAll('.urouro-invest-history-row')).toHaveLength(1);

    pauseUrouroView();
  });

  it('shows uro-kuji tickets in the invest tab during the December jumbo window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 21, 3, 0, 0)); // 2026-12-21 12:00 JST
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._equipment.uro = { earned: 120, spent: 0 };
    // さがる30の注文でうろくじ2枚
    expect(view._placeInvestmentOrder({ dir: 'down', stake: 30, watch: false })).toBe(true);

    container.querySelector('.urouro-bag-btn').click();
    container.querySelector('.urouro-item-box-tab[data-mode="invest"]').click();
    // うろくじは2ページ目
    container.querySelectorAll('.urouro-item-pager .urouro-shop-pager-btn')[1].click();
    expect(container.querySelector('.urouro-lottery-head')?.textContent).toContain('年末ジャンボうろくじ');
    const chips = [...container.querySelectorAll('.urouro-lottery-ticket')];
    expect(chips).toHaveLength(2);
    expect(chips[0].textContent).toContain(lotteryNumberFor(myPk, '2026-12', 0, 'invest'));
    expect(container.textContent).toContain('発表は大みそかの夜だよ');

    pauseUrouroView();
    vi.useRealTimers();
  });

  it('records a dropped uro-kuji ticket once per day', () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 22, 3, 0, 0)); // 2026-12-22 12:00 JST
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();

    view._onPickup('lottery-ticket');
    const month = lotteryMonthState(view._equipment.lottery, '2026-12');
    expect(month.drops).toEqual({ '2026-12-22': lotteryNumberFor(myPk, '2026-12', 0, 'drop') });
    // 同じ日に2回目は記録されない
    view._onPickup('lottery-ticket');
    expect(Object.keys(lotteryMonthState(view._equipment.lottery, '2026-12').drops)).toHaveLength(1);
    // 翌日はもう1枚
    vi.setSystemTime(Date.UTC(2026, 11, 23, 3, 0, 0));
    view._onPickup('lottery-ticket');
    expect(Object.keys(lotteryMonthState(view._equipment.lottery, '2026-12').drops)).toHaveLength(2);

    pauseUrouroView();
    vi.useRealTimers();
  });

  it('keeps December jumbo tickets and sign guide visible on announcement day before 21:00', () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 30, 15, 30, 0)); // 2026-12-31 00:30 JST
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._equipment.investment = {
      '2026-12-21': {
        dir: 'down', stake: 100, escrow: 100, watch: false,
        orderedAt: Date.UTC(2026, 11, 21, 3, 0, 0), settled: true, delta: 0,
        settledAt: Date.UTC(2026, 11, 22, 3, 0, 0)
      }
    };
    const grid = document.createElement('div');
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };
    view._renderLotterySection(grid, el);
    expect(grid.querySelector('.urouro-lottery-box')).not.toBeNull();
    expect(grid.querySelectorAll('.urouro-lottery-ticket')).toHaveLength(3);
    expect(grid.textContent).toContain('発表は大みそかの夜だよ');
    view._renderSignLottery();
    const signText = [...container.querySelectorAll('.urouro-sign-lottery')]
      .map(node => node.textContent).join('\n');
    expect(signText).toContain('年末ジャンボうろくじ');
    expect(signText).toContain('当選発表は今夜21時だよ');
    pauseUrouroView();
    vi.useRealTimers();
  });

  it('reveals the December jumbo result after the announcement and pays out once', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 31, 12, 30, 0)); // 2026-12-31 21:30 JST
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._equipment.uro = { earned: 100, spent: 0 };
    view._equipment.investment = {
      '2026-12-21': {
        dir: 'down', stake: 100, escrow: 100, watch: false,
        orderedAt: Date.UTC(2026, 11, 21, 3, 0, 0), settled: true, delta: 0, settledAt: Date.UTC(2026, 11, 22, 3, 0, 0)
      }
    };
    const myFirst = lotteryNumberFor(myPk, '2026-12', 0, 'invest');
    view._lotteryWinnersByMonth = {
      '2026-12': { 1: [myFirst], 2: ['0001', '0002', '0003'], 3: ['0004'] }
    };

    await view._maybeRevealLottery();
    const claimed = lotteryMonthState(view._equipment.lottery, '2026-12').claimed;
    expect(claimed).toMatchObject({ tier: 1, uro: 1000 });
    expect(claimed.tickets).toHaveLength(3);
    expect(view._equipment.uro.earned).toBe(1100);
    expect(view._equipment.owned).toContain('lottery-gold');
    // 二度判明しても二重払いにならない
    await view._maybeRevealLottery();
    expect(view._equipment.uro.earned).toBe(1100);

    // 看板のお知らせに当選番号が出る
    view._renderSignLottery();
    const signText = [...container.querySelectorAll('.urouro-sign-lottery')].map(el => el.textContent).join('\n');
    expect(signText).toContain('年末ジャンボうろくじ');
    expect(signText).toContain(myFirst);

    pauseUrouroView();
    vi.useRealTimers();
  });

  it('reveals a normal-month result with uro only and keeps December history visible', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2027, 0, 31, 12, 30, 0)); // 2027-01-31 21:30 JST
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._equipment.uro = { earned: 50, spent: 0 };
    view._equipment.investment = {
      '2027-01-10': {
        dir: 'up', stake: 30, escrow: 30, watch: false,
        orderedAt: Date.UTC(2027, 0, 10, 3, 0, 0), settled: true, delta: 0, settledAt: Date.UTC(2027, 0, 11, 3, 0, 0)
      }
    };
    // 12月分は受け取り済み（履歴表示の材料）
    view._equipment.lottery = {
      months: {
        '2026-12': {
          drops: {},
          claimed: {
            tier: 3, uro: 100, at: Date.UTC(2027, 0, 1, 0, 0, 0),
            winners: { 1: ['0001'], 2: ['0002'], 3: ['0003'] },
            tickets: ['0003']
          }
        }
      }
    };
    const myFirst = lotteryNumberFor(myPk, '2027-01', 0, 'invest');
    view._lotteryWinnersByMonth = {
      '2027-01': { 1: ['9999'], 2: [myFirst, '0002', '0003'], 3: ['0004'] }
    };

    await view._maybeRevealLottery();
    expect(lotteryMonthState(view._equipment.lottery, '2027-01').claimed)
      .toMatchObject({ tier: 2, uro: 100 });
    expect(view._equipment.uro.earned).toBe(150);
    // 通常月はアイテムなし
    expect(view._equipment.owned).not.toContain('lottery-silver');

    // 投資タブで12月の結果を見返せる
    container.querySelector('.urouro-bag-btn').click();
    container.querySelector('.urouro-item-box-tab[data-mode="invest"]').click();
    // うろくじは2ページ目
    container.querySelectorAll('.urouro-item-pager .urouro-shop-pager-btn')[1].click();
    expect(container.querySelector('.urouro-lottery-head')?.textContent).toContain('うろくじ抽選');
    const historyRows = [...container.querySelectorAll('.urouro-lottery-history-row')];
    expect(historyRows).toHaveLength(1);
    expect(historyRows[0].textContent).toContain('2026年12月');
    expect(historyRows[0].textContent).toContain('3等');

    pauseUrouroView();
    vi.useRealTimers();
  });

  it('keeps previous-month ticket chips through the 7th and hides them on the 8th', () => {
    vi.useFakeTimers();
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._equipment.lottery = {
      months: {
        '2026-12': {
          drops: {},
          claimed: {
            tier: 3, uro: 100, at: Date.UTC(2026, 11, 31, 12, 30, 0),
            winners: { 1: ['0001'], 2: ['0002'], 3: ['0003'] },
            tickets: ['0003', '1234']
          }
        }
      }
    };
    const el = (tag, className, text) => {
      const node = document.createElement(tag);
      if (className) node.className = className;
      if (text !== undefined) node.textContent = text;
      return node;
    };

    vi.setSystemTime(Date.UTC(2027, 0, 7, 3, 0, 0)); // 2027-01-07 12:00 JST
    const jan7 = document.createElement('div');
    view._renderLotterySection(jan7, el);
    const historyChips = jan7.querySelectorAll('.urouro-lottery-history-tickets .urouro-lottery-ticket');
    expect(historyChips).toHaveLength(2);
    expect(historyChips[0].textContent).toContain('0003');
    expect(historyChips[0].classList.contains('is-win')).toBe(true);
    expect(historyChips[1].classList.contains('is-win')).toBe(false);

    vi.setSystemTime(Date.UTC(2027, 0, 8, 3, 0, 0)); // 2027-01-08 12:00 JST
    const jan8 = document.createElement('div');
    view._renderLotterySection(jan8, el);
    expect(jan8.querySelector('.urouro-lottery-history-tickets')).toBeNull();
    expect(jan8.textContent).toContain('2026年12月');
    expect(jan8.textContent).toContain('3等');

    pauseUrouroView();
    vi.useRealTimers();
  });

  it('fetches lottery winners from state.relays plus common relays when other players exist', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 31, 12, 30, 0)); // 2026-12-31 21:30 JST
    const myPk = 'a'.repeat(64);
    const otherPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const queriedRelays = [];
    const subscribeMany = vi.fn((relays, _filters, handlers) => {
      queriedRelays.push(...relays);
      if (relays[0] === 'wss://custom.example') {
        handlers.onevent({
          pubkey: otherPk,
          created_at: 1000,
          content: JSON.stringify({
            v: 10,
            equipped: {},
            owned: [],
            uro: { earned: 100, spent: 100 },
            investment: {
              '2026-12-21': {
                dir: 'up', stake: 100, escrow: 100, watch: false,
                orderedAt: Date.UTC(2026, 11, 21, 3, 0, 0), settled: true, delta: 0, settledAt: Date.UTC(2026, 11, 22, 3, 0, 0)
              }
            },
            lottery: { months: {} }
          })
        });
      }
      handlers.oneose();
      return { close: vi.fn() };
    });
    const state = makeState({
      pubkey: myPk,
      relays: [{ url: 'wss://custom.example/', read: true, write: true }],
      pool: { publish: vi.fn(), subscribeMany }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._equipment.investment = {
      '2026-12-21': {
        dir: 'down', stake: 100, escrow: 100, watch: false,
        orderedAt: Date.UTC(2026, 11, 21, 3, 0, 0), settled: true, delta: 0, settledAt: Date.UTC(2026, 11, 22, 3, 0, 0)
      }
    };
    const winners = await view._fetchLotteryWinners(view._lotteryConfig());
    // うろくじ照会分（末尾5件）: 個人設定＋共通リレー（既定4件と同順）
    expect(queriedRelays.slice(-5)).toEqual([
      'wss://custom.example',
      'wss://relay-jp.nostr.wirednet.jp',
      'wss://yabu.me',
      'wss://relay.coinos.io',
      'wss://relay.primal.net'
    ]);
    expect(winners).toBeTruthy();
    expect(winners[1]).toHaveLength(1);

    pauseUrouroView();
    vi.useRealTimers();
  });

  it('returns null and does not claim a solo prize when relays return EOSE with no other players', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 31, 12, 30, 0)); // 2026-12-31 21:30 JST
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const subscribeMany = vi.fn((_relays, _filters, handlers) => {
      handlers.oneose();
      return { close: vi.fn() };
    });
    const state = makeState({
      pubkey: myPk,
      pool: { publish: vi.fn(), subscribeMany }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._equipment.uro = { earned: 100, spent: 0 };
    view._equipment.investment = {
      '2026-12-21': {
        dir: 'down', stake: 100, escrow: 100, watch: false,
        orderedAt: Date.UTC(2026, 11, 21, 3, 0, 0), settled: true, delta: 0, settledAt: Date.UTC(2026, 11, 22, 3, 0, 0)
      }
    };

    expect(await view._fetchLotteryWinners(view._lotteryConfig())).toBeNull();
    await view._maybeRevealLottery();
    expect(lotteryMonthState(view._equipment.lottery, '2026-12').claimed).toBeNull();
    expect(view._equipment.uro.earned).toBe(100);
    expect(view._equipment.owned).not.toContain('lottery-gold');

    pauseUrouroView();
    vi.useRealTimers();
  });

  it('records visit days from 2027-01-01 and completes the weekday medal on 2027-01-10', async () => {
    vi.useFakeTimers();
    // 2026年中は記録しない
    vi.setSystemTime(Date.UTC(2026, 11, 21, 3, 0, 0)); // 2026-12-21 12:00 JST
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    await view._performAction('wave');
    expect(view._equipment.visitDays).toEqual([]);

    // 1/1〜1/3 は来訪日数に入るが、メダルの1周目は1/4（月）から
    vi.setSystemTime(Date.UTC(2027, 0, 1, 3, 0, 0)); // 2027-01-01 12:00 JST
    await view._performAction('wave');
    expect(view._equipment.visitDays).toEqual(['2027-01-01']);
    expect(view._equipment.weekdayMedal).toEqual({ cycles: 0, since: '2027-01-04' });

    // 1/4〜1/9 を済ませて、1/10（日）のアクションで1周目がそろう
    view._equipment.visitDays = [
      '2027-01-01', '2027-01-04', '2027-01-05', '2027-01-06',
      '2027-01-07', '2027-01-08', '2027-01-09'
    ];
    vi.setSystemTime(Date.UTC(2027, 0, 10, 3, 0, 0)); // 2027-01-10 12:00 JST
    await view._performAction('wave');
    expect(view._equipment.visitDays).toContain('2027-01-10');
    expect(view._equipment.weekdayMedal).toEqual({ cycles: 1, since: '2027-01-10' });
    expect(container.textContent).toContain('曜日メダルがそろったよ');

    pauseUrouroView();
    vi.useRealTimers();
  });

  it('shows cumulative investment totals and picks up December 2026 into the monthly aggregate', () => {
    vi.useFakeTimers();
    vi.setSystemTime(Date.UTC(2026, 11, 21, 3, 0, 0)); // 2026-12-21 12:00 JST
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._equipment.uro = { earned: 200, spent: 30 };
    // 12/21 の注文（預け金30・賭け金10）を置く。精算前でも12月の器ができる
    expect(view._placeInvestmentOrder({ dir: 'down', stake: 10, watch: false })).toBe(true);
    expect(view._equipment.investmentMonthly['2026-12']).toMatchObject({ orders: 0, net: 0 });

    // 翌日の精算で12月の集計に積み上がる
    vi.setSystemTime(Date.UTC(2026, 11, 22, 3, 0, 0)); // 2026-12-22 12:00 JST
    view._settleInvestments();
    const market = investmentMarketFor('2026-12-21');
    const expectedDelta = investmentSettleDelta(10, 'down', market.returnPct);
    expect(view._equipment.investmentMonthly['2026-12']).toMatchObject({
      orders: 1,
      wins: expectedDelta > 0 ? 1 : 0,
      losses: expectedDelta < 0 ? 1 : 0,
      draws: expectedDelta === 0 ? 1 : 0,
      net: expectedDelta
    });

    container.querySelector('.urouro-bag-btn').click();
    container.querySelector('.urouro-item-box-tab[data-mode="invest"]').click();
    expect(container.textContent).toContain('累計: 注文1回');

    pauseUrouroView();
    vi.useRealTimers();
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

  it('switches plaza avatar names immediately when settings:showPetnamesUpdated fires', () => {
    const pk = 'c'.repeat(64);
    const state = makeState({
      pubkey: null,
      followPetnames: new Map([[pk, 'たなかさん']]),
      profiles: new Map([[pk, {
        display_name: 'べったん:bemu:',
        _tags: [['emoji', 'bemu', 'https://example.com/bemu.png']],
        loaded: true
      }]])
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const onEvent = mocks.subOnce.mock.calls[0][3];
    onEvent({
      id: 'ev-pet-toggle',
      pubkey: pk,
      kind: 1,
      created_at: Math.floor(Date.now() / 1000),
      content: 'hi',
      tags: []
    });

    expect(container.querySelector('.urouro-name')?.textContent).toBe('たなかさん');

    localStorage.setItem('appSettings', JSON.stringify({ showPetnames: false }));
    try {
      window.dispatchEvent(new CustomEvent('settings:showPetnamesUpdated'));
      expect(container.querySelector('.urouro-name .petname-badge')).toBeNull();
      expect(container.querySelector('.urouro-name-text')?.textContent).toBe('べったん');
      expect(container.querySelector('.urouro-name-text img.profile-inline-emoji')?.getAttribute('src')).toBe('https://example.com/bemu.png');

      localStorage.setItem('appSettings', JSON.stringify({ showPetnames: true }));
      window.dispatchEvent(new CustomEvent('settings:showPetnamesUpdated'));
      expect(container.querySelector('.urouro-name .petname-badge')).toBeTruthy();
      expect(container.querySelector('.urouro-name')?.textContent).toBe('たなかさん');
    } finally {
      localStorage.removeItem('appSettings');
      pauseUrouroView();
    }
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
        expect.objectContaining({ kinds: [1, 7, 20777, 20778], authors: ['b'.repeat(64), myPk] }),
        expect.objectContaining({ kinds: [1, 7, 20777, 20778], '#p': [myPk] })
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

    expect(['snow', 'rain']).toContain(computeSky(new Date(2026, 11, 15, 12, 0)).season);
    expect(['snow', 'rain']).toContain(computeSky(new Date(2026, 0, 15, 12, 0)).season);

    // 冬もたまに雨が降るが、雪のほうが多い
    let winterSnow = 0;
    let winterRain = 0;
    for (let day = 1; day <= 31; day += 1) {
      for (let min = 0; min < 24 * 60; min += 7) {
        const s = computeSky(new Date(2026, 11, day, 0, min));
        if (s.falling && s.season === 'snow') winterSnow += 1;
        if (s.falling && s.season === 'rain') winterRain += 1;
      }
    }
    expect(winterRain).toBeGreaterThan(0);
    expect(winterSnow).toBeGreaterThan(winterRain);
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

  it('action wheel: order cycles and the window never exceeds its size', () => {
    // 先頭が末尾へ回る循環
    expect(actionWheelOrder(7, 0, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(actionWheelOrder(7, 1, 7)).toEqual([1, 2, 3, 4, 5, 6, 0]);
    expect(actionWheelOrder(7, 6, 4)).toEqual([6, 0, 1, 2]);
    // 逆回転で戻る
    expect(actionWheelRotateStart(0, -1, 7)).toBe(6);
    expect(actionWheelRotateStart(6, 1, 7)).toBe(0);
    expect(actionWheelRotateStart(3, 9, 7)).toBe(5);
    // 窓の件数を超えない・重複しない
    for (let start = 0; start < 9; start++) {
      const order = actionWheelOrder(9, start, 5);
      expect(order.length).toBe(5);
      expect(new Set(order).size).toBe(5);
    }
    expect(actionWheelOrder(0, 0, 7)).toEqual([]);
  });

  it('action wheel: visible count follows stage height within 2..10', () => {
    // 縦に余裕がある画面では最大10件まで出す
    expect(actionWheelVisibleCount(800, 12)).toBe(10);
    expect(actionWheelVisibleCount(800, 9)).toBe(9);
    expect(actionWheelVisibleCount(600, 9)).toBe(9);
    // 溢れる時はピーク表示の分だけ窓を詰める
    expect(actionWheelVisibleCount(600, 12)).toBe(9);
    expect(actionWheelVisibleCount(420, 9)).toBe(6);
    expect(actionWheelVisibleCount(300, 9)).toBe(3);
    expect(actionWheelVisibleCount(240, 9)).toBe(2);
    // 件数が窓より少なければ全件
    expect(actionWheelVisibleCount(800, 5)).toBe(5);
    expect(actionWheelVisibleCount(300, 3)).toBe(3);
    expect(actionWheelVisibleCount(0, 12)).toBe(10);
    expect(actionWheelVisibleCount(600, 0)).toBe(0);
  });

  it('action wheel: top peek shows the previous item whenever the window overflows', () => {
    // 全件が窓に収まる時はピークなし
    expect(actionWheelPeekTopIndex(7, 0, 7)).toBe(-1);
    expect(actionWheelPeekTopIndex(5, 2, 7)).toBe(-1);
    // 溢れる時は窓の直前にある1件が上端ピークになる（循環込み）
    expect(actionWheelPeekTopIndex(6, 0, 5)).toBe(5);
    expect(actionWheelPeekTopIndex(9, 0, 5)).toBe(8);
    expect(actionWheelPeekTopIndex(9, 3, 5)).toBe(2);
    for (let start = 0; start < 9; start++) {
      const order = actionWheelOrder(9, start, 5);
      const top = actionWheelPeekTopIndex(9, start, 5);
      expect(order).not.toContain(top);
    }
  });

  it('action wheel: snowball joins the rotation when snow starts', () => {
    // 雪が降る時刻と降らない時刻を探す（決定的な空計算に合わせる）
    const findTime = (wantSnow) => {
      const base = new Date(2026, 11, 14, 0, 0, 0).getTime();
      for (let m = 0; m < 60 * 24; m += 7) {
        const t = new Date(base + m * 60 * 1000);
        const sky = computeSky(t);
        if ((sky.season === 'snow' && sky.falling) === wantSnow) return t;
      }
      return null;
    };
    const dryTime = findTime(false);
    const snowTime = findTime(true);
    expect(dryTime).not.toBeNull();
    expect(snowTime).not.toBeNull();

    vi.useFakeTimers();
    vi.setSystemTime(dryTime);
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    // 縦が狭いステージ（窓6件・全7件で1件隠れる状態）
    Object.defineProperty(view.stageEl, 'clientHeight', { value: 420, configurable: true });

    view._openActionMenu();
    // 雪が降っていない間は雪玉は回転に入らない
    expect(view._activeWheelItems()).not.toContain(view.snowballBtn);
    view._rotateActionWheel(2);

    // 雪が降り始めたら雪玉が回転に加わる
    vi.setSystemTime(snowTime);
    view._updateSnowballButton();
    expect(view._activeWheelItems()).toContain(view.snowballBtn);

    // 加わった直後から窓の中に入ってタップできる状態になる（ピークに埋もれない）
    expect(view.snowballBtn.classList.contains('is-wheel-hidden')).toBe(false);
    expect(view.snowballBtn.classList.contains('is-wheel-peek-top')).toBe(false);
    // 回転を続けても雪玉は窓へ出入りする
    let snowballShown = true;
    for (let i = 0; i < 10 && !snowballShown; i++) {
      view._rotateActionWheel(1);
      snowballShown = !view.snowballBtn.classList.contains('is-wheel-hidden')
        && !view.snowballBtn.classList.contains('is-wheel-peek-top');
    }
    expect(snowballShown).toBe(true);
    // さらに回すと雪玉は窓の外へ回り、ピークや非表示になる（固定されない）
    let snowballLeft = false;
    for (let i = 0; i < 10 && !snowballLeft; i++) {
      view._rotateActionWheel(1);
      snowballLeft = view.snowballBtn.classList.contains('is-wheel-hidden')
        || view.snowballBtn.classList.contains('is-wheel-peek-top');
    }
    expect(snowballLeft).toBe(true);

    // 雪が止んだら雪玉はピークにも残らず消える
    vi.setSystemTime(dryTime);
    view._updateSnowballButton();
    expect(view.snowballBtn.classList.contains('is-wheel-hidden')).toBe(true);
    expect(view.snowballBtn.classList.contains('is-wheel-peek-top')).toBe(false);
    vi.useRealTimers();
  });

  it('action wheel: omikuji appears only during the New Year window (JST) and unlocks hatsumode', async () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    vi.useFakeTimers();
    // 2026-12-25 12:00 JST（クリスマス期間中、正月はまだ）
    vi.setSystemTime(Date.UTC(2026, 11, 25, 3, 0));
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._openActionMenu();
    expect(view._activeWheelItems()).not.toContain(view.omikujiBtn);

    // 2026-12-26 00:00 JST で正月に入るとメニューに加わる
    vi.setSystemTime(Date.UTC(2026, 11, 25, 15, 0));
    view._updateOmikujiButton();
    expect(view._activeWheelItems()).toContain(view.omikujiBtn);

    // 引くとカウンタが増え、初詣が解除される（結果は決定的）
    await view._performAction('omikuji');
    const ach = JSON.parse(localStorage.getItem(`urouro-achievements:${myPk}`));
    expect(ach.counters.omikujiDraws).toBe(1);
    expect(ach.unlocked.hatsumode).toBeTruthy();
    // 吹き出しはエンジン側で決定的に付く（署名モックの id 重複を避けて直接確認）
    view.engine.handleAction(myPk, 'omikuji', Date.now());
    const self = view.engine.avatars.get(myPk);
    expect(self.speech.reason).toBe('omikuji');
    expect(self.speech.eventId).toBe('omikuji:2026-12-26');

    // 2027-01-08 JST で期間が終わるとメニューから消える
    vi.setSystemTime(Date.UTC(2027, 0, 7, 15, 0));
    view._updateOmikujiButton();
    expect(view._activeWheelItems()).not.toContain(view.omikujiBtn);
    expect(view.omikujiBtn.classList.contains('is-wheel-hidden')).toBe(true);
    vi.useRealTimers();
    pauseUrouroView();
  });

  it('sign news swaps the seasonal line at the Christmas/New Year boundary', () => {
    const base = '・ようこそ\n{seasonLine}\n・人数の話';
    expect(buildSignNewsBody(base, '・クリスマス行')).toBe('・ようこそ\n・クリスマス行\n・人数の話');
    expect(buildSignNewsBody(base, '・正月行')).toBe('・ようこそ\n・正月行\n・人数の話');
    // 開催中が無ければ季節行ごと消える（空行を残さない）
    expect(buildSignNewsBody(base, '')).toBe('・ようこそ\n・人数の話');

    vi.useFakeTimers();
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    // 12/25 はクリスマス行、12/26 で正月行に切り替わる
    vi.setSystemTime(new Date(2026, 11, 25, 12, 0));
    view._renderSignPanel();
    expect(container.querySelector('.urouro-sign-body').textContent)
      .toContain('12/25まではクリスマス限定');
    vi.setSystemTime(new Date(2026, 11, 26, 12, 0));
    view._renderSignPanel();
    const body26 = container.querySelector('.urouro-sign-body').textContent;
    expect(body26).toContain('1/7までは正月限定');
    expect(body26).not.toContain('クリスマス限定');
    // 1/8 以降は季節行なし
    vi.setSystemTime(new Date(2027, 0, 8, 12, 0));
    view._renderSignPanel();
    const bodyAfter = container.querySelector('.urouro-sign-body').textContent;
    expect(bodyAfter).not.toContain('正月限定');
    expect(bodyAfter).not.toContain('{seasonLine}');
    vi.useRealTimers();
    pauseUrouroView();
  });

  it('action wheel: wheel and swipe accumulation fire one step per threshold', () => {
    // マウスホイール: 小さい delta は蓄積し、閾値で1件回る
    let acc = 0;
    let result = actionWheelAccumulate(acc, 25, 40);
    expect(result.steps).toBe(0);
    acc = result.acc;
    result = actionWheelAccumulate(acc, 25, 40);
    expect(result.steps).toBe(1);
    expect(result.acc).toBe(10);
    // 大きい delta は複数件、逆向きも対称
    expect(actionWheelAccumulate(0, 130, 40).steps).toBe(3);
    expect(actionWheelAccumulate(0, -85, 40).steps).toBe(-2);
    // スワイプ: 上方向のドラッグ（-dy を渡す）で正のステップになる
    expect(actionWheelAccumulate(0, 36, 36).steps).toBe(1);
    expect(actionWheelAccumulate(20, 20, 36).steps).toBe(1);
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

  it('coin event end records the result and counters; test events are not recorded', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();

    view._onCoinEventEnd({
      eventId: 'coin-5', tally: 7, totalCoins: 27,
      startedAt: Date.now() - 30_000, endsAt: Date.now(), test: false
    });
    expect(view._equipment.coinEvents.results['coin-5']).toBe(7);
    const ach = view._ensureAchievements();
    expect(ach.counters.coinEventPlays).toBe(1);
    expect(ach.counters.coinEventCoins).toBe(7);
    // 拾った枚数分のウーロが払われる
    expect(view._equipment.uro.earned).toBe(7);
    // 結果行が出る
    expect(view.coinResultEl.hidden).toBe(false);
    expect(view.coinResultEl.textContent).toContain('7');
    expect(view.coinResultEl.textContent).toContain('+7ウーロ');

    // 同じイベントの再終了では二重に払わない
    view._onCoinEventEnd({
      eventId: 'coin-5', tally: 7, totalCoins: 27,
      startedAt: Date.now() - 30_000, endsAt: Date.now(), test: false
    });
    expect(view._equipment.uro.earned).toBe(7);
    expect(view.coinResultEl.textContent).not.toContain('+7ウーロ');

    // テスト用イベントの結果は記録されない
    view._onCoinEventEnd({
      eventId: 'coin-test-1', tally: 9, totalCoins: 27,
      startedAt: Date.now() - 30_000, endsAt: Date.now(), test: true
    });
    expect(view._equipment.coinEvents.results['coin-test-1']).toBeUndefined();
    // カウンタは終了回数を数える（coin-5 の再終了分を含む）。記録と報酬は max 規則
    expect(ach.counters.coinEventPlays).toBe(2);
    expect(ach.counters.coinEventCoins).toBe(14);
    // テスト用イベントではウーロも払われない
    expect(view._equipment.uro.earned).toBe(7);
  });

  it('coin event end unlocks coin achievements immediately', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    const ach = view._ensureAchievements();
    expect(ach.unlocked['coin-first']).toBeUndefined();

    // シャワー終了のその場ではじめてのシャワーが解除される
    view._onCoinEventEnd({
      eventId: 'coin-9', tally: 3, totalCoins: 27,
      startedAt: Date.now() - 30_000, endsAt: Date.now(), test: false
    });
    expect(ach.unlocked['coin-first']).toBeTruthy();
    // 解除フラグは装備データへ同期され、即時公開が予約される
    expect(view._equipment.achievements).toContain('coin-first');
    expect(view._equipmentPublishTimer).toBeTruthy();

    // 練習満点も練習終了のその場で解除される
    view._performAction = vi.fn();
    view._onCoinEventEnd({
      eventId: 'practice-20261221', tally: 40, totalCoins: 40,
      startedAt: Date.now() - 30_000, endsAt: Date.now(),
      test: false, practice: true, practiceDate: '2026-12-21'
    });
    expect(ach.unlocked['practice-perfect']).toBeTruthy();
  });

  it('anchor action unlocks the anchor achievement at 50 dashes', async () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    const ach = view._ensureAchievements();
    ach.counters.anchorDashes = 49;
    view._saveAchievements();
    expect(ach.unlocked['anchor-50']).toBeUndefined();

    await view._performAction('anchor', [['target', '0.5,0.5']]);
    expect(ach.counters.anchorDashes).toBe(50);
    expect(ach.unlocked['anchor-50']).toBeTruthy();
  });

  it('channel reaction counters recorded outside the plaza survive plaza saves', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    const ach = view._ensureAchievements();
    expect(ach.counters.channelReacts || 0).toBe(0);

    // チャンネル側の記録経路（localStorage 直接加算）を再現する
    recordUrouroChannelReact(myPk);
    recordUrouroChannelReact(myPk);
    // 広場へ戻ったときの保存（古いメモリ値）で加算が消えない
    view._bumpCounter('plazaVisits');
    const stored = JSON.parse(localStorage.getItem(`urouro-achievements:${myPk}`));
    expect(stored.counters.channelReacts).toBe(2);
    expect(ach.counters.channelReacts).toBe(2);

    // kind 7 の発行通知でも保存済みカウンタが取り込まれる
    recordUrouroChannelReact(myPk);
    view._onEventPublished({
      detail: { event: { kind: 7, id: 'r1', pubkey: myPk, tags: [], content: '❤️', created_at: 1 } }
    });
    expect(ach.counters.channelReacts).toBe(3);
  });

  it('daily practice end records only the best, publishes immediately, and shows the best', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    const perform = vi.fn();
    view._performAction = perform;

    view._onCoinEventEnd({
      eventId: 'practice-20261221', tally: 12, totalCoins: 60,
      startedAt: Date.now() - 30_000, endsAt: Date.now(),
      test: false, practice: true, practiceDate: '2026-12-21'
    });
    // ベスト更新のときだけ、みんなへの合図が送られる
    expect(perform).toHaveBeenCalledTimes(1);
    expect(perform.mock.calls[0][0]).toBe('practice-best');
    expect(perform.mock.calls[0][1]).toContainEqual(['tally', '12']);
    expect(perform.mock.calls[0][1]).toContainEqual(['practice-date', '2026-12-21']);
    // ベスト枚数とその回の総数（分母）が対で記録される
    expect(view._equipment.coinPractice['2026-12-21']).toEqual({ best: 12, total: 60 });
    // 本番集計とカウンタには混ざらない
    expect(view._equipment.coinEvents.results['practice-20261221']).toBeUndefined();
    const ach = view._ensureAchievements();
    expect(ach.counters.coinEventPlays || 0).toBe(0);
    expect(ach.counters.coinEventCoins || 0).toBe(0);
    // イベント系は即時公開（まとめ公開に回らない）
    expect(view._equipmentPublishDirty).toBe(true);
    expect(view._equipmentPublishTimer).not.toBeNull();
    expect(view._equipmentBatchTimer).toBeNull();
    // 結果に分母つき枚数とベスト更新が出る
    expect(view.coinResultEl.textContent).toContain('12/60');
    expect(view.coinResultEl.textContent).toContain('ベスト更新');
    // 初回はベスト分のウーロが払われる
    expect(view._equipment.uro.earned).toBe(12);
    expect(view.coinResultEl.textContent).toContain('+12ウーロ');

    // 低い記録では上書きされず、ベスト表示になる
    view._onCoinEventEnd({
      eventId: 'practice-20261221', tally: 5, totalCoins: 60,
      startedAt: Date.now() - 30_000, endsAt: Date.now(),
      test: false, practice: true, practiceDate: '2026-12-21'
    });
    expect(view._equipment.coinPractice['2026-12-21']).toEqual({ best: 12, total: 60 });
    expect(view.coinResultEl.textContent).toContain('5/60');
    expect(view.coinResultEl.textContent).toContain('練習ベスト 12');
    expect(view.coinResultEl.textContent).not.toContain('ベスト更新');
    // 更新でない終了では合図を送らない
    expect(perform).toHaveBeenCalledTimes(1);
    // 更新でない回はウーロも払われない
    expect(view._equipment.uro.earned).toBe(12);
    expect(view.coinResultEl.textContent).not.toContain('ウーロ');

    // 同点でも総数の大きい回の対に差し替わる（ベスト判定は枚数基準のまま）
    view._onCoinEventEnd({
      eventId: 'practice-20261221', tally: 12, totalCoins: 115,
      startedAt: Date.now() - 30_000, endsAt: Date.now(),
      test: false, practice: true, practiceDate: '2026-12-21'
    });
    expect(view._equipment.coinPractice['2026-12-21']).toEqual({ best: 12, total: 115 });
    expect(view.coinResultEl.textContent).toContain('12/115');
    expect(view.coinResultEl.textContent).not.toContain('ベスト更新');
    expect(perform).toHaveBeenCalledTimes(1);
    // 同点でもウーロは払われない
    expect(view._equipment.uro.earned).toBe(12);

    // ベストを更新したら差分だけ払われる
    view._onCoinEventEnd({
      eventId: 'practice-20261221', tally: 15, totalCoins: 60,
      startedAt: Date.now() - 30_000, endsAt: Date.now(),
      test: false, practice: true, practiceDate: '2026-12-21'
    });
    expect(view._equipment.coinPractice['2026-12-21']).toEqual({ best: 15, total: 60 });
    expect(view._equipment.uro.earned).toBe(15);
    expect(view.coinResultEl.textContent).toContain('+3ウーロ');
    expect(perform).toHaveBeenCalledTimes(2);

    // 0枚の初回記録でも合図は送らない（記録自体は総数つきで残る）
    view._onCoinEventEnd({
      eventId: 'practice-20261222', tally: 0, totalCoins: 60,
      startedAt: Date.now() - 30_000, endsAt: Date.now(),
      test: false, practice: true, practiceDate: '2026-12-22'
    });
    expect(view._equipment.coinPractice['2026-12-22']).toEqual({ best: 0, total: 60 });
    expect(perform).toHaveBeenCalledTimes(2);
    // 0枚の初回ではウーロも払われない
    expect(view._equipment.uro.earned).toBe(15);

    // 自由練習（テスト用）も分母つき。0枚でも分母が出る
    view._onCoinEventEnd({
      eventId: 'coin-test-2', tally: 0, totalCoins: 32,
      startedAt: Date.now() - 30_000, endsAt: Date.now(), test: true
    });
    expect(view.coinResultEl.textContent).toContain('0/32');

    // 本番イベントは分母なし（現行どおり）
    view._onCoinEventEnd({
      eventId: 'coin-11', tally: 4, totalCoins: 27,
      startedAt: Date.now() - 30_000, endsAt: Date.now(), test: false
    });
    expect(view.coinResultEl.textContent).toContain('4まい');
    expect(view.coinResultEl.textContent).not.toContain('4/27');
  });

  it('signboard how-to practice button starts the daily practice; daily URL works too', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();

    view._signTab = 'howto';
    view._renderSignPanel();
    expect(container.querySelector('.urouro-sign-practice-btn')).toBeNull();
    const practiceBtn = container.querySelector('.urouro-game-menu [data-game="coinPractice"]');
    expect(practiceBtn).not.toBeNull();
    expect(practiceBtn.textContent).toContain('コイン練習');
    view._openGameMenu();
    practiceBtn.click();
    expect(view.engine.coinEvent).not.toBeNull();
    expect(view.engine.coinEvent.practice).toBe(true);
    expect(view.gameMenu.hidden).toBe(true);
    view._syncCoinEventHud();
    expect(view.coinHudNameEl.textContent).toContain('コイン練習');

    // URL ?coin-event=daily でも始まる（別ページ読み込みを模して済みフラグを戻す）
    view.engine._endCoinEvent(Date.now());
    view._coinPracticeUrlDone = false;
    window.history.replaceState({}, '', '/?coin-event=daily');
    view._maybeStartCoinEventTest();
    expect(view.engine.coinEvent).not.toBeNull();
    expect(view.engine.coinEvent.practice).toBe(true);
    // 同じURLでは二重に始めない（終わった後は再開しない）
    view.engine._endCoinEvent(Date.now());
    view._maybeStartCoinEventTest();
    expect(view.engine.coinEvent).toBeNull();
    window.history.replaceState({}, '', '/');
  });

  // ---- v2.3.2: Gemini レビュー指摘の回帰テスト ----

  function initResumedView(myPk) {
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    return { view, container };
  }

  it('keeps channelReacts recorded directly in storage when the plaza saves on return (v2.3.2)', () => {
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    const ach = view._ensureAchievements();
    const visitsBefore = ach.counters.plazaVisits || 0;
    expect(ach.counters.channelReacts || 0).toBe(0);

    // チャンネルへのリアクション記録は localStorage へ直接書かれる
    // （メモリ側のカウンタは古いまま。同タブでは storage イベントも来ない）
    recordUrouroChannelReact(myPk);
    expect(JSON.parse(localStorage.getItem(urouroAchievementsStorageKey(myPk)))
      .counters.channelReacts).toBe(1);
    expect(ach.counters.channelReacts || 0).toBe(0);

    // 広場へ戻る保存（来訪カウンタの加算→保存）で巻き戻らない
    view._bumpCounter('plazaVisits');
    const stored = JSON.parse(localStorage.getItem(urouroAchievementsStorageKey(myPk)));
    expect(stored.counters.channelReacts).toBe(1);
    expect(stored.counters.plazaVisits).toBe(visitsBefore + 1);
    expect(ach.counters.channelReacts).toBe(1);
  });

  it('unlocks reacts-50 right away when a channel reaction is published in the same tab (v2.3.2)', () => {
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    const ach = view._ensureAchievements();
    ach.counters.plazaReacts = 49;
    view._saveAchievements();
    expect(ach.unlocked['reacts-50']).toBeFalsy();

    // reactToEvent は記録→通知の順。通知時点で保存済み分が取り込まれて解除される
    recordUrouroChannelReact(myPk);
    window.dispatchEvent(new CustomEvent('nokakoi:eventPublished', {
      detail: {
        event: {
          id: 'r'.repeat(64), pubkey: myPk, kind: 7,
          created_at: Math.floor(Date.now() / 1000), content: '+',
          tags: [['e', 'b'.repeat(64)], ['k', '42']]
        }
      }
    }));
    expect(ach.counters.channelReacts).toBe(1);
    expect(ach.unlocked['reacts-50']).toBeTruthy();
  });

  it('imports channelReacts written by another window via the storage event', () => {
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    view._ensureAchievements();
    expect(view._achievements.counters.channelReacts || 0).toBe(0);
    window.dispatchEvent(new StorageEvent('storage', {
      key: urouroAchievementsStorageKey(myPk),
      newValue: JSON.stringify({ unlocked: {}, bumps: {}, counters: { channelReacts: 3 } })
    }));
    expect(view._achievements.counters.channelReacts).toBe(3);
  });

  it('unlocks coin-first at shower end and carries the flag into the immediate publish (v2.3.2)', () => {
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    view._onCoinEventEnd({
      eventId: 'coin-5', tally: 3, totalCoins: 27,
      startedAt: Date.now() - 30_000, endsAt: Date.now(), test: false
    });
    const ach = view._ensureAchievements();
    expect(ach.unlocked['coin-first']).toBeTruthy();
    // 解除フラグは即時公開の内容に入っている（60秒のまとめ公開を待たない）
    expect(view._equipment.achievements).toContain('coin-first');
    expect(view._equipmentPublishTimer).not.toBeNull();
    expect(view._equipmentBatchTimer).toBeNull();
  });

  it('unlocks uro-500 at shower end when the reward crosses the balance (v2.3.2)', () => {
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    view._equipment.uro = { earned: 499, spent: 0 };
    view._onCoinEventEnd({
      eventId: 'coin-6', tally: 1, totalCoins: 27,
      startedAt: Date.now() - 30_000, endsAt: Date.now(), test: false
    });
    const ach = view._ensureAchievements();
    expect(ach.unlocked['uro-500']).toBeTruthy();
  });

  it('unlocks coin-month-100 at shower end when the month total crosses 100 (v2.3.2)', () => {
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    const [y, m] = jstDateKey(Date.now()).slice(0, 7).split('-').map(Number);
    const bucket = Math.floor(Date.UTC(y, m - 1, 15, 3, 0) / (30 * 60 * 1000));
    view._equipment.coinEvents = { results: { [`coin-${bucket}`]: 99 } };
    view._onCoinEventEnd({
      eventId: `coin-${bucket + 1}`, tally: 2, totalCoins: 27,
      startedAt: Date.now() - 30_000, endsAt: Date.now(), test: false
    });
    const ach = view._ensureAchievements();
    expect(ach.unlocked['coin-month-100']).toBeTruthy();
  });

  it('unlocks practice-perfect at practice end (v2.3.2)', () => {
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    view._onCoinEventEnd({
      eventId: 'practice-20261221', tally: 40, totalCoins: 40,
      startedAt: Date.now() - 30_000, endsAt: Date.now(),
      test: false, practice: true, practiceDate: '2026-12-21'
    });
    const ach = view._ensureAchievements();
    expect(ach.unlocked['practice-perfect']).toBeTruthy();
    expect(view._equipment.achievements).toContain('practice-perfect');
  });

  it('unlocks practice-streak-3 at practice end on the third day (v2.3.2)', () => {
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    view._equipment.coinPractice = {
      '2026-12-19': { best: 5, total: 40 },
      '2026-12-20': { best: 5, total: 40 }
    };
    view._onCoinEventEnd({
      eventId: 'practice-20261221', tally: 5, totalCoins: 40,
      startedAt: Date.now() - 30_000, endsAt: Date.now(),
      test: false, practice: true, practiceDate: '2026-12-21'
    });
    const ach = view._ensureAchievements();
    expect(ach.unlocked['practice-streak-3']).toBeTruthy();
  });

  it('unlocks anchor-50 on the 50th anchor dash (v2.3.2)', async () => {
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    const ach = view._ensureAchievements();
    ach.counters.anchorDashes = 49;
    view._saveAchievements();
    expect(ach.unlocked['anchor-50']).toBeFalsy();
    await view._performAction('anchor');
    expect(ach.counters.anchorDashes).toBe(50);
    expect(ach.unlocked['anchor-50']).toBeTruthy();
  });

  it('does not build URLSearchParams on test-trigger ticks without a query string (v2.3.2)', () => {
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    const Original = window.URLSearchParams;
    let built = 0;
    class CountingParams extends Original {
      constructor(...args) { super(...args); built += 1; }
    }
    vi.stubGlobal('URLSearchParams', CountingParams);
    try {
      window.history.replaceState({}, '', '/');
      view._maybeStartCoinEventTest();
      view._maybeStartCrossEnvTest();
      expect(built).toBe(0);
      // クエリがあるときは従来どおり動く
      window.history.replaceState({}, '', '/?coin-event=now&coin-event-seconds=5');
      view._coinEventTestDone = false;
      view._maybeStartCoinEventTest();
      expect(built).toBeGreaterThan(0);
      expect(view.engine.coinEvent).not.toBeNull();
      view.engine._endCoinEvent(Date.now());
    } finally {
      vi.unstubAllGlobals();
      window.history.replaceState({}, '', '/');
    }
  });

  it('signboard practice button explains itself when logged out (v2.3.2)', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._signTab = 'howto';
    view._renderSignPanel();
    expect(container.querySelector('.urouro-sign-practice-btn')).toBeNull();
    expect(container.querySelector('.urouro-sign-practice-note')).toBeNull();
    expect(view._coinPracticeBlockKey()).toBe('urouro.sign.practiceNeedLogin');
  });

  it('game menu practice button explains itself during a shower, also after a failed press', () => {
    const myPk = 'a'.repeat(64);
    const { view, container } = initResumedView(myPk);
    view._signTab = 'howto';
    view._renderSignPanel();
    expect(container.querySelector('.urouro-sign-practice-btn')).toBeNull();

    // 本番シャワー開催中は押せない＋理由ツールチップが出る
    view.engine.coinEvent = { test: false, practice: false };
    view._openGameMenu();
    const btn = container.querySelector('.urouro-game-menu [data-game="coinPractice"]');
    expect(btn.disabled).toBe(true);
    expect(btn.title).toContain('シャワー');

    // メニューを開いた後にシャワーが始まって押せなかった場合も、押下で理由が出てメニューは閉じない
    view.engine.coinEvent = null;
    view._syncGameMenuButtons();
    expect(btn.disabled).toBe(false);
    view.engine.coinEvent = { test: false, practice: false };
    btn.click();
    expect(view.gameMenu.hidden).toBe(false);
    expect(btn.disabled).toBe(true);
    expect(btn.title).toContain('シャワー');
    view.engine.coinEvent = null;
  });

  it('seasonal decoration follows JST at the Christmas/New Year boundary (v2.3.2)', () => {
    vi.useFakeTimers();
    // 2026-12-25 16:30 UTC = 12-26 01:30 JST（正月）。UTC 圏の端末ではまだクリスマス
    vi.setSystemTime(Date.UTC(2026, 11, 25, 16, 30));
    const myPk = 'a'.repeat(64);
    const { view } = initResumedView(myPk);
    view._updateSeasonalDecoration();
    expect(view.seasonalDecorEl.textContent).toBe('🎍');
    expect(view.seasonalGuideEl.textContent).toContain('正月');
    vi.useRealTimers();
  });

  it('counts plaza replies only when the publish signal carries detail.reply', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    const ach = view._ensureAchievements();
    expect(ach.counters.plazaReplies || 0).toBe(0);

    // 返信の合図（composer が detail.reply を付ける）
    window.dispatchEvent(new CustomEvent('urouro:plazaPublished', { detail: { reply: true } }));
    expect(ach.counters.plazaPosts).toBe(1);
    expect(ach.counters.plazaReplies).toBe(1);

    // 通常投稿は plazaPosts だけ増える
    window.dispatchEvent(new CustomEvent('urouro:plazaPublished', { detail: { reply: false } }));
    expect(ach.counters.plazaPosts).toBe(2);
    expect(ach.counters.plazaReplies).toBe(1);

    // detail の無い合図でも落ちず、返信としては数えない
    window.dispatchEvent(new CustomEvent('urouro:plazaPublished'));
    expect(ach.counters.plazaPosts).toBe(3);
    expect(ach.counters.plazaReplies).toBe(1);
  });

  it('publishes coin event results immediately and retries deferred publishes every 60s', async () => {
    vi.useFakeTimers();
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    mocks.publishReplaceableEvent.mockClear();

    // コインイベント終了 → まとめ公開ではなく即時公開（1.5秒デバウンス後）
    view._onCoinEventEnd({
      eventId: 'coin-9', tally: 2, totalCoins: 10,
      startedAt: Date.now() - 30_000, endsAt: Date.now(), test: false
    });
    expect(view._equipmentPublishDirty).toBe(true);
    expect(view._equipmentPublishTimer).not.toBeNull();
    expect(view._equipmentBatchTimer).toBeNull();

    // 同期でリレーの返事がない（pool に subscribeMany がない）ので見送り＋再試行予約
    await vi.advanceTimersByTimeAsync(1500);
    expect(mocks.publishReplaceableEvent).not.toHaveBeenCalled();
    expect(view._equipmentPublishDirty).toBe(true);
    expect(view._equipmentBatchTimer).not.toBeNull();

    // 60秒後に再試行し、今度は同期が返れば公開されて止まる
    view._syncOwnEquipment = vi.fn(async () => ({ responded: true }));
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mocks.publishReplaceableEvent).toHaveBeenCalledTimes(1);
    expect(view._equipmentPublishDirty).toBe(false);
    expect(view._equipmentBatchTimer).toBeNull();

    // batch は60秒で公開される（59秒ではまだ）
    mocks.publishReplaceableEvent.mockClear();
    view._scheduleEquipmentPublish({ batch: true });
    await vi.advanceTimersByTimeAsync(59_000);
    expect(mocks.publishReplaceableEvent).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(mocks.publishReplaceableEvent).toHaveBeenCalledTimes(1);
    expect(view._equipmentPublishDirty).toBe(false);
  });

  it('coin event HUD shows during the event and anchor taps perform the anchor action', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    expect(view.coinHudEl.hidden).toBe(true);

    const t0 = Date.now() - 1_000;
    expect(view.engine.startCoinEventForTest(t0, 40_000)).toBe(true);
    view._syncCoinEventHud();
    expect(view.coinHudEl.hidden).toBe(false);
    expect(view.coinHudCountEl.textContent).toContain('0');

    const anchor = view.engine.getCoinEventState(Date.now()).anchor;
    expect(anchor).not.toBeNull();
    const perform = vi.fn();
    view._performAction = perform;
    view._onCoinAnchorTap(anchor.id);
    expect(perform).toHaveBeenCalledTimes(1);
    const [action, tags, options] = perform.mock.calls[0];
    expect(action).toBe('anchor');
    expect(tags[0][0]).toBe('target');
    expect(options.anchorTarget).toEqual({ rx: anchor.rx, ry: anchor.ry });
    // 期限切れ・不明なアンカーでは何もしない
    view._onCoinAnchorTap('bogus');
    expect(perform).toHaveBeenCalledTimes(1);
  });

  it('coin event start closes open panels and modals; avatar taps open nothing during the event', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();

    // イベント詳細・プロフィールのモーダルを実物と同じ形で用意する
    const eventModal = document.createElement('div');
    eventModal.id = 'eventModal';
    const eventClose = document.createElement('button');
    eventClose.id = 'eventModalClose';
    const eventCloseClick = vi.fn(() => { eventModal.hidden = true; });
    eventClose.addEventListener('click', eventCloseClick);
    eventModal.appendChild(eventClose);
    document.body.appendChild(eventModal);
    const profileModal = document.createElement('div');
    profileModal.id = 'profileModal';
    const profileClose = document.createElement('button');
    profileClose.id = 'profileClose';
    const profileCloseOnclick = vi.fn(() => { profileModal.hidden = true; });
    profileClose.onclick = profileCloseOnclick;
    profileModal.appendChild(profileClose);
    document.body.appendChild(profileModal);
    const showProfile = vi.fn();
    window.showProfileModalProxy = showProfile;

    try {
      // パネル類とアクションメニューを開いた状態にする
      // （通知パネルを開くと他パネルが閉じるので、開く順序に注意）
      view._toggleNotifPanel(true);
      view._toggleItemBox(true);
      view._toggleHistoryPanel(true);
      view.signPanelEl.hidden = false;
      view.jukeboxPanelEl.hidden = false;
      if (view.seasonalGuideEl) view.seasonalGuideEl.hidden = false;
      view._openActionMenu();
      eventModal.hidden = false;
      profileModal.hidden = false;
      expect(view.itemBoxEl.hidden).toBe(false);
      expect(view.actionMenu.hidden).toBe(false);

      // 投稿コンポーザも開いて入力中にする（下書きは閉じても残る前提）
      const noteInput = document.createElement('textarea');
      noteInput.id = 'noteInput';
      document.body.appendChild(noteInput);
      mocks.openComposerForUrouro();
      expect(mocks.isUrouroComposerOpen()).toBe(true);
      noteInput.focus();
      expect(document.activeElement).toBe(noteInput);
      mocks.closeComposerForUrouro.mockClear();

      // コインイベント開始で全部閉じる
      expect(view.engine.startCoinEventForTest(Date.now(), 40_000)).toBe(true);
      // コンポーザは既存の閉じる経路で閉じ、入力欄のフォーカスも外れる
      expect(mocks.closeComposerForUrouro).toHaveBeenCalledTimes(1);
      expect(mocks.isUrouroComposerOpen()).toBe(false);
      expect(document.activeElement).not.toBe(noteInput);
      noteInput.remove();
      expect(view.itemBoxEl.hidden).toBe(true);
      expect(view.notifPanelEl.hidden).toBe(true);
      expect(view.historyPanelEl.hidden).toBe(true);
      expect(view.signPanelEl.hidden).toBe(true);
      expect(view.jukeboxPanelEl.hidden).toBe(true);
      if (view.seasonalGuideEl) expect(view.seasonalGuideEl.hidden).toBe(true);
      expect(view.actionMenu.hidden).toBe(true);
      // モーダルは閉じるボタン経由で閉じる（正式な閉じ方）
      expect(eventCloseClick).toHaveBeenCalledTimes(1);
      expect(eventModal.hidden).toBe(true);
      expect(profileCloseOnclick).toHaveBeenCalledTimes(1);
      expect(profileModal.hidden).toBe(true);

      // イベント中はアバタータップが消費され、プロフィール／イベント詳細は開かない
      expect(view._onAvatarTap('b'.repeat(64))).toBe(true);
      view._openProfile('b'.repeat(64));
      expect(showProfile).not.toHaveBeenCalled();
      view._openEvent({ id: 'ev1', pubkey: 'b'.repeat(64), kind: 1, content: 'hi', tags: [], created_at: 1 });
      expect(mocks.showEventModal).not.toHaveBeenCalled();

      // イベント中は季節の飾り（門松等）をタップしても案内が開かず、
      // ステージに is-coin-event が付いてタップが地面へ通る
      expect(view.stageEl.classList.contains('is-coin-event')).toBe(true);
      view.seasonalDecorEl.click();
      if (view.seasonalGuideEl) expect(view.seasonalGuideEl.hidden).toBe(true);

      // イベント中でもアクションメニューとパネルはボタンから開ける
      view._openActionMenu();
      expect(view.actionMenu.hidden).toBe(false);
      view._toggleItemBox(true);
      expect(view.itemBoxEl.hidden).toBe(false);

      // イベント終了後は通常通り開ける
      view.engine._endCoinEvent(Date.now());
      view._syncCoinEventHud();
      expect(view.stageEl.classList.contains('is-coin-event')).toBe(false);
      view.seasonalDecorEl.click();
      if (view.seasonalGuideEl) expect(view.seasonalGuideEl.hidden).toBe(false);
      expect(view._onAvatarTap('b'.repeat(64))).toBe(false);
      view._openProfile('b'.repeat(64));
      expect(showProfile).toHaveBeenCalledTimes(1);
      view._openEvent({ id: 'ev1', pubkey: 'b'.repeat(64), kind: 1, content: 'hi', tags: [], created_at: 1 });
      expect(mocks.showEventModal).toHaveBeenCalledTimes(1);
    } finally {
      eventModal.remove();
      profileModal.remove();
      delete window.showProfileModalProxy;
    }
  });

  it('うろずもう: 開くとNPC戦が始まり、乱入で即対人戦・勝ち残りで次へ進む', () => {
    const myPk = 'a'.repeat(64);
    const otherPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    const sent = [];
    view._sendSumoSignal = (signal, target) => sent.push([signal, target]);

    // 他パネルを開いた状態でうろずもうを選ぶと全部閉じ、NPC戦が即始まる
    view._toggleItemBox(true);
    view.signPanelEl.hidden = false;
    view._openActionMenu();
    view._openSumoPanel();
    // まず稼働中の筐体を尋ね（probe）、返信がなければ自分のNPC戦を始める
    expect(sent.some(([sig]) => sig === 'probe')).toBe(true);
    expect(view.sumoPanelEl.textContent).toContain('土俵を探しています');
    // 筐体が無ければコイン投入の確認。入れるまで徴収も開始もしない
    const sfxKinds = [];
    const origPlaySumoSfx = view._playSumoSfx.bind(view);
    view._playSumoSfx = (kind, vol) => { sfxKinds.push(kind); origPlaySumoSfx(kind, vol); };
    view._sumoSearching = false;
    view._sumoCoinConfirm = 'cabinet';
    view._renderSumoPanel();
    expect(view.sumoPanelEl.textContent).toContain('勝負開始（2ウーロ）');
    expect(view._equipment.uro.spent).toBe(0);
    expect(view._sumoMatch).toBeFalsy();
    view.sumoPanelEl.querySelector('[data-sumo="coin-cancel"]').click();
    expect(view._sumoCoinConfirm).toBeNull();
    expect(view.sumoPanelEl.querySelector('[data-sumo="again"]')).not.toBeNull();
    view.sumoPanelEl.querySelector('[data-sumo="again"]').click();
    expect(view.sumoPanelEl.textContent).toContain('勝負開始（2ウーロ）');
    view.sumoPanelEl.querySelector('[data-sumo="coin"]').click();
    expect(sfxKinds).toContain('urouroSumoCoin');
    expect(view.sumoPanelEl.hidden).toBe(false);
    expect(view.itemBoxEl.hidden).toBe(true);
    expect(view.signPanelEl.hidden).toBe(true);
    expect(view.actionMenu.hidden).toBe(true);
    expect(view._sumoMatch.finished).toBe(false);
    expect(view._sumoMatch.players).toEqual([myPk, 'npc-betamyu']);
    expect(sent.some(([s]) => s.startsWith('start:'))).toBe(true);
    // 初戦プレイ料2ウーロ徴収、ステージ1の番付名表示
    expect(view._equipment.uro.spent).toBe(2);
    expect(view.sumoPanelEl.textContent).toContain('ステージ 1/5 前頭うろ丸');
    // ステージ演出: 土俵の色がステージ1、開始バナー＋太鼓の開始音
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-dohyo')
      .classList.contains('is-stage-1')).toBe(true);
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-stage-banner')
      .textContent).toContain('ステージ 1/5 前頭うろ丸');
    expect(sfxKinds).toContain('urouroSumoStage');
    // 手ボタンは3つが主役。「なにもしない」と「やめる」は同じ行で、
    // やめるは右端（縦に並ばない）
    const mainHands = view.sumoPanelEl.querySelectorAll(
      '.urouro-sumo-hands:not(.urouro-sumo-subrow) [data-sumo-hand]');
    expect(mainHands.length).toBe(3);
    const subrow = view.sumoPanelEl.querySelector('.urouro-sumo-subrow');
    expect(subrow.querySelector('[data-sumo-hand="idle"]')).not.toBeNull();
    expect(subrow.querySelector('[data-sumo="quit"]')).not.toBeNull();
    expect(subrow.querySelector('[data-sumo="quit"]').textContent).toBe('退出');
    // 英語では退出=Exit、NPCの番付・名前も英語
    const enDict = JSON.parse(readFileSync(join(process.cwd(), 'public/i18n/en.json'), 'utf8'));
    const jaDict = JSON.parse(readFileSync(join(process.cwd(), 'public/i18n/ja.json'), 'utf8'));
    expect(enDict['urouro.sumo.quit']).toBe('Exit');
    expect(jaDict['urouro.sumo.quit']).toBe('退出');
    expect(enDict['urouro.sumo.npc1']).toBe('Maegashira Uromaru');
    expect(enDict['urouro.sumo.npc5']).toBe('Yokozuna Uro-no-Fuji');
    expect(jaDict['urouro.sumo.npc5']).toBe('横綱うろの富士');
    expect(enDict['urouro.sumo.npcRank1']).toBe('Maegashira');
    expect(enDict['urouro.sumo.npcRank2']).toBe('Komusubi');
    expect(enDict['urouro.sumo.npcRank3']).toBe('Sekiwake');
    expect(enDict['urouro.sumo.npcRank4']).toBe('Ozeki');
    expect(enDict['urouro.sumo.npcRank5']).toBe('Yokozuna');
    expect(jaDict['urouro.sumo.npcRank1']).toBe('前頭');
    expect(jaDict['urouro.sumo.npcRank2']).toBe('小結');
    expect(jaDict['urouro.sumo.npcRank3']).toBe('関脇');
    expect(jaDict['urouro.sumo.npcRank4']).toBe('大関');
    expect(jaDict['urouro.sumo.npcRank5']).toBe('横綱');
    // ネームプレートは階級のみ（フルネームは上のステージ表示）
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-name-plate.is-b .urouro-sumo-name-text')?.textContent).toBe('前頭');
    expect(view.sumoPanelEl.querySelectorAll('[data-sumo="quit"]').length).toBe(1);
    expect(view.sumoPanelEl.querySelector('[data-sumo="challenge"]')).toBeNull();
    // 力士はうろびと姿（顔＋体＋まわし）、NPCは番付の格で小さめ＋髷
    const rikishi = view.sumoPanelEl.querySelectorAll('.urouro-sumo-rikishi');
    expect(rikishi.length).toBe(2);
    expect(rikishi[0].querySelector('.urouro-sumo-face')).not.toBeNull();
    expect(rikishi[0].querySelector('.urouro-sumo-mawashi')).not.toBeNull();
    // 短い足（広場と同じ楕円2つ）は両力士に付く
    for (const r of rikishi) {
      expect(r.querySelectorAll('.urouro-sumo-foot').length).toBe(2);
    }
    expect(rikishi[1].querySelector('.urouro-sumo-topknot')).not.toBeNull();
    expect(rikishi[1].style.transform).toContain('scale(0.84)');
    // 影は力士の外、土俵のすぐ上の層。回転せず体の移動に追随する
    const dohyo = view.sumoPanelEl.querySelector('.urouro-sumo-dohyo');
    const shadows = dohyo.querySelectorAll(':scope > .urouro-sumo-shadow');
    expect(shadows.length).toBe(2);
    for (const r of rikishi) {
      expect(r.querySelector('.urouro-sumo-shadow')).toBeNull();
    }
    // 影は両力士より前に描かれる（土俵のすぐ上）＋位置・倍率・向きを持つ
    for (const s of shadows) {
      expect(s.compareDocumentPosition(rikishi[0])
        & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(s.style.getPropertyValue('--sumo-offset')).toMatch(/^-?\d+px$/);
      expect(s.style.getPropertyValue('--sumo-scale')).not.toBe('');
      expect(s.style.getPropertyValue('--sumo-dir')).toMatch(/^-?1$/);
    }
    // 両力士に腕（前・後）が付く。奥の腕は体の後ろ、手前の腕は体の前
    for (const r of rikishi) {
      expect(r.querySelectorAll('.urouro-sumo-arm').length).toBe(2);
      const backLayer = r.querySelector('.urouro-sumo-arms.is-back-layer');
      const frontLayer = r.querySelector('.urouro-sumo-arms.is-front-layer');
      const body = r.querySelector('.urouro-sumo-body');
      expect(backLayer.querySelector('.urouro-sumo-arm.is-back')).not.toBeNull();
      expect(frontLayer.querySelector('.urouro-sumo-arm.is-front')).not.toBeNull();
      // DOM順でも奥腕の層が体より前（＝後ろに描かれる）、手前腕の層が体より後
      expect(backLayer.compareDocumentPosition(body)
        & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(body.compareDocumentPosition(frontLayer)
        & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    }

    // tick 再描画で手ボタンが作り直されず、選んだ手が分かる。NPC戦でも手を知らせる
    // （NPCがなにもしないターンなので、がっぷりだと投げで決着してしまう。
    //   モーション確認はつっぱりで行う）
    const handBtn = view.sumoPanelEl.querySelector('[data-sumo-hand="tsuppari"]');
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('[data-sumo-hand="tsuppari"]')).toBe(handBtn);
    handBtn.click();
    // 両者選択で即解決して次のターンへ
    expect(view._sumoMatch.turn).toBe(2);
    // 直前ターンの手でモーションが付く（つっぱり=押し込む）
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-rikishi.is-a .urouro-sumo-fighter')
      .classList.contains('is-motion-tsuppari')).toBe(true);
    expect(sent.some(([s]) => s.startsWith('hand:') && s.endsWith(':1:tsuppari'))).toBe(true);

    // 観戦者が乱入するとNPC戦は中断されて即対人戦になる（決着待ちなし）
    const cabinetId = view._sumoCabinetId;
    view._sumoStage = 2; // ステージ2の途中で乱入された想定
    view._onRemoteSumo(otherPk, `join:${cabinetId}:${(1000).toString(36)}`, '');
    expect(view._sumoQueue).toEqual([]);
    expect(view._sumoNext.players).toEqual([myPk, otherPk]);
    expect(view._sumoNext.intrude).toBe(true);
    // 乱入されたステージをもう一度やるので再開ステージは2のまま
    expect(view._sumoNext.stage).toBe(2);
    expect(view.sumoPanelEl.textContent).toContain('挑戦者現る！');
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-dohyo .urouro-sumo-challenger')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-hud-bar .urouro-sumo-challenger')).toBeNull();
    const challengerCss = readFileSync(join(process.cwd(), 'src/styles/features/urouro.css'), 'utf8');
    const challengerBlock = challengerCss.match(/\.urouro-sumo-challenger\s*\{([^}]*)\}/)?.[1] || '';
    expect(challengerBlock).toContain('white-space: normal;');
    expect(challengerBlock).toContain('text-wrap: balance;');
    expect(challengerBlock).toContain('width: min(274px, calc(100% + 4px));');
    expect(challengerCss).toContain('.urouro-sumo-challenger:lang(en)');
    // 中断されたNPC戦では報酬も記録も付かない
    expect(view._equipment.uro.earned).toBe(10);
    const spentBeforeIntrude = view._equipment.uro.spent;
    view._sumoAdvanceToNext();
    expect(view._sumoStage).toBe(2);
    expect(view._sumoMatch.finished).toBe(false);
    expect(view._sumoMatch.players).toEqual([myPk, otherPk]);
    expect(view._sumoNpc).toBe(false);
    // 乱入された側は同じランなのでプレイ料の再徴収なし
    expect(view._equipment.uro.spent).toBe(spentBeforeIntrude);

    // 対人戦の手も知らせる。やめると不戦敗で、勝者はNPC戦に戻る
    const pvpBtn = view.sumoPanelEl.querySelector('[data-sumo-hand="tsuppari"]');
    pvpBtn.click();
    expect(view.sumoPanelEl.querySelector('[data-sumo-hand="tsuppari"]')
      .classList.contains('is-selected')).toBe(true);
    view.sumoPanelEl.querySelector('[data-sumo="quit"]').click();
    expect(sent.some(([s]) => s.startsWith('quit:'))).toBe(true);
    expect(view._sumoMatch.finished).toBe(true);
    expect(view._sumoMatch.winner).toBe(1);
    // 負け表示にウーロ加算は付かない
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-result').textContent).not.toContain('+');
    // 決まり手表示（やめる=不戦勝）と負けた側の倒れモーション
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-kimarite').textContent).toContain('不戦勝');
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-rikishi.is-a .urouro-sumo-fighter')
      .classList.contains('is-motion-fall')).toBe(true);
    expect(view._sumoNext.players).toEqual([otherPk, 'npc-betamyu']);
    // 乱入者が勝ったのでNPC戦はステージ1から
    expect(view._sumoNext.stage).toBe(1);
    // 負けた人も乱入し直せる。幕間（次はNPC戦）の乱入も即対人戦になる
    view.sumoPanelEl.hidden = false;
    view._renderSumoPanel();
    expect(view._sumoCanJoinQueue()).toBe(true);
    // 乱入もコイン投入の確認を挟む。やめておけば申告しない
    view.sumoPanelEl.querySelector('[data-sumo="join"]').click();
    expect(view.sumoPanelEl.textContent).toContain('乱入する（1ウーロ）');
    // 乱入の確認は土俵を見せたまま、乱入ボタンがあった下部に出る
    const joinDohyo = view.sumoPanelEl.querySelector('.urouro-sumo-dohyo');
    const joinCoinBox = view.sumoPanelEl.querySelector('.urouro-sumo-coin-box');
    expect(joinDohyo).not.toBeNull();
    expect(joinCoinBox).not.toBeNull();
    expect(joinDohyo.compareDocumentPosition(joinCoinBox)
      & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(sent.some(([s]) => s.startsWith('join:'))).toBe(false);
    view.sumoPanelEl.querySelector('[data-sumo="coin-cancel"]').click();
    expect(view.sumoPanelEl.querySelector('[data-sumo="join"]')).not.toBeNull();
    view.sumoPanelEl.querySelector('[data-sumo="join"]').click();
    view.sumoPanelEl.querySelector('[data-sumo="coin"]').click();
    expect(view._sumoQueue).toEqual([]);
    expect(view._sumoNext.players).toEqual([otherPk, myPk]);
    expect(view._sumoNext.intrude).toBe(true);
    expect(sent.some(([s]) => s.startsWith('join:'))).toBe(true);
    view._sumoAdvanceToNext();
    expect(view._sumoMatch.players).toEqual([otherPk, myPk]);
    // やめると不戦敗で、勝者（乱入された側）はNPC戦に戻る
    view.sumoPanelEl.querySelector('[data-sumo="quit"]').click();
    expect(view._sumoNext.players).toEqual([otherPk, 'npc-betamyu']);
    expect(view._sumoNext.stage).toBe(1);

    // NPCが勝って列も空なら筐体終了、「もう一回」で新しいNPC戦
    view._sumoAdvanceToNext();
    expect(view._sumoMatch.players).toEqual([otherPk, 'npc-betamyu']);
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 1 };
    view._onSumoMatchFinished();
    expect(view._sumoSessionEnded).toBe(true);
    view.sumoPanelEl.hidden = false;
    view._renderSumoPanel();
    const spentBefore = view._equipment.uro.spent;
    view.sumoPanelEl.querySelector('[data-sumo="again"]').click();
    expect(view.sumoPanelEl.textContent).toContain('勝負開始（2ウーロ）');
    expect(view._equipment.uro.spent).toBe(spentBefore);
    // 「もう一回」後の確認では直前の決着演出（決まり手・結果）を
    // 再表示しないが、土俵（NPC同士のプレビュー）は確認と一緒に出る
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-dohyo')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-kimarite')).toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-result')).toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-stage')).toBeNull();
    const coinBox = view.sumoPanelEl.querySelector('.urouro-sumo-coin-box');
    expect(coinBox).not.toBeNull();
    expect(coinBox.querySelector('[data-sumo="coin"]')).not.toBeNull();
    // やめておいても決着画面には戻らず、「もう一回」表示になる
    view.sumoPanelEl.querySelector('[data-sumo="coin-cancel"]').click();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-dohyo')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('[data-sumo="again"]')).not.toBeNull();
    view.sumoPanelEl.querySelector('[data-sumo="again"]').click();
    expect(view.sumoPanelEl.textContent).toContain('勝負開始（2ウーロ）');
    view.sumoPanelEl.querySelector('[data-sumo="coin"]').click();
    expect(view._sumoMatch.finished).toBe(false);
    expect(view._sumoMatch.players).toEqual([myPk, 'npc-betamyu']);
    expect(view._equipment.uro.spent).toBe(spentBefore + 2);
    expect(view._sumoStage).toBe(1);
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
  });

  it('うろずもう: 主でない端末は乱入を申告し、列と次試合は主の確定に従う', async () => {
    const myPk = 'c'.repeat(64);
    const hostPk = 'a'.repeat(64);
    const aheadPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    const sent = [];
    view._sendSumoSignal = (signal, target) => sent.push([signal, target]);
    // 主の筐体を観戦している状態（主 vs NPC）
    const { createSumoMatch, encodeSumoCabinetState } =
      await import('./urouro-sumo.js');
    view._sumoCabinetId = 'cab1';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 0;
    view._sumoNames = { [hostPk]: '主の人' };
    view._sumoRound = 1;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoSessionEnded = false;
    view._sumoMatch = createSumoMatch('cab1', hostPk, 'npc-betamyu', Date.now());
    view.sumoPanelEl.hidden = false;
    view._renderSumoPanel();

    // 乱入はコイン投入の確認をしてから申告。主の確定が来るまで列には入らない
    view.sumoPanelEl.querySelector('[data-sumo="join"]').click();
    expect(view.sumoPanelEl.textContent).toContain('乱入する（1ウーロ）');
    expect(sent.some(([sig]) => sig.startsWith('join:cab1:'))).toBe(false);
    view.sumoPanelEl.querySelector('[data-sumo="coin"]').click();
    expect(sent.some(([sig]) => sig.startsWith('join:cab1:'))).toBe(true);
    expect(view._sumoQueue).toEqual([]);
    expect(view._sumoJoinPending).toBe(true);

    // 主の確定: 前に1人（自分は見えていない人）＋自分。名前も分かる
    const payload = encodeSumoCabinetState({
      seq: 1, round: 1,
      q: [[aheadPk, '前の人'], [myPk, 'わたし']],
      next: null, ended: false,
      names: { [hostPk]: '主の人', [aheadPk]: '前の人', [myPk]: 'わたし' }
    });
    view._onRemoteSumo(hostPk, `state:cab1:${payload}`, '');
    expect(view._sumoQueue.map(e => e.pk)).toEqual([aheadPk, myPk]);
    expect(view._sumoJoinPending).toBe(false);
    expect(view.sumoPanelEl.textContent).toContain('前の人');
    expect(view.sumoPanelEl.textContent).toContain('2番目');

    // 主以外からの確定は無視。古い seq も無視
    view._onRemoteSumo(aheadPk, `state:cab1:${payload}`, '');
    expect(view._sumoQueue.map(e => e.pk)).toEqual([aheadPk, myPk]);

    // 決着しても次試合は自分では決めず、主の確定を待つ
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 0 };
    view._onSumoMatchFinished();
    expect(view._sumoNext).toBeNull();
    const payload2 = encodeSumoCabinetState({
      seq: 2, round: 1,
      q: [[myPk, 'わたし']],
      next: [hostPk, aheadPk], ended: false,
      names: { [hostPk]: '主の人', [aheadPk]: '前の人', [myPk]: 'わたし' }
    });
    view._onRemoteSumo(hostPk, `state:cab1:${payload2}`, '');
    expect(view._sumoNext.players).toEqual([hostPk, aheadPk]);
    expect(view._sumoNext.matchId).toBe('cab1-r2');
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
  });

  it('うろずもう: 対人戦中の乱入は列に入り、決着後に列の先頭と対戦、離脱もできる', async () => {
    const hostPk = 'a'.repeat(64);
    const rivalPk = 'b'.repeat(64);
    const queuePk = 'c'.repeat(64);
    const queue2Pk = 'd'.repeat(64);
    localStorage.setItem('pubkey', hostPk);
    const state = makeState({ pubkey: hostPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    const sent = [];
    view._sendSumoSignal = (signal) => sent.push(signal);
    const { createSumoMatch } = await import('./urouro-sumo.js');
    view._sumoCabinetId = 'cab1';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 0;
    view._sumoNames = {};
    view._sumoRound = 2;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoSessionEnded = false;
    view._sumoStage = 2;
    view._sumoPaidMatchIds = new Set(['cab1-r2']);
    // 主 vs 乱入者の対人戦中。第三者・第四者が乱入すると列に入る
    view._sumoMatch = createSumoMatch('cab1-r2', hostPk, rivalPk, Date.now());
    view._sumoHands = [null, null];
    view._sumoTurnDeadline = Date.now() + 5000;
    view.sumoPanelEl.hidden = false;
    view._onRemoteSumo(queuePk,
      `join:cab1:${Date.now().toString(36)}:${encodeURIComponent('三人目')}`, '');
    view._onRemoteSumo(queue2Pk,
      `join:cab1:${(Date.now() + 1).toString(36)}:${encodeURIComponent('四人目')}`, '');
    expect(view._sumoQueue.map(e => e.pk)).toEqual([queuePk, queue2Pk]);
    expect(view._sumoMatch.finished).toBe(false);
    // 広場表示: 対戦中2人は fighting、列は waiting
    const plaza = view._sumoPlazaStatus();
    expect(plaza.get(hostPk)).toBe('fighting');
    expect(plaza.get(rivalPk)).toBe('fighting');
    expect(plaza.get(queuePk)).toBe('waiting');
    expect(plaza.get(queue2Pk)).toBe('waiting');
    view._renderSumoPanel();
    expect(view.sumoPanelEl.textContent).toContain('三人目');
    expect(view.sumoPanelEl.textContent).toContain('四人目');

    // 四人目が列から抜ける
    view._onRemoteSumo(queue2Pk, 'leave:cab1', '');
    expect(view._sumoQueue.map(e => e.pk)).toEqual([queuePk]);

    // 主が勝つと、次は主 vs 列の先頭（挑戦者演出付き）。列は空になる
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 0 };
    view._onSumoMatchFinished();
    expect(view._sumoNext.players).toEqual([hostPk, queuePk]);
    expect(view._sumoNext.intrude).toBe(true);
    expect(view._sumoQueue).toEqual([]);
    view._sumoAdvanceToNext();
    expect(view._sumoMatch.players).toEqual([hostPk, queuePk]);
    // 主は勝ち残りなのでプレイ料の再徴収なし
    expect(view._equipment.uro.spent).toBe(0);
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
  });

  it('うろずもう: 乱入申告の確定待ちは10秒で切れて再申告でき、閉じると離脱を伝える', async () => {
    const myPk = 'c'.repeat(64);
    const hostPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    const sent = [];
    view._sendSumoSignal = (signal) => sent.push(signal);
    const { createSumoMatch } = await import('./urouro-sumo.js');
    view._sumoCabinetId = 'cab1';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 0;
    view._sumoNames = {};
    view._sumoRound = 1;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoSessionEnded = false;
    view._sumoMatch = createSumoMatch('cab1', hostPk, 'b'.repeat(64), Date.now());
    view.sumoPanelEl.hidden = false;

    expect(view._sumoJoinQueue()).toBe(true);
    expect(view._sumoJoinPending).toBe(true);
    expect(view._sumoCanJoinQueue()).toBe(false);
    // 確定が来ないまま10秒過ぎたら、もう一度乱入できる
    view._sumoJoinPendingAt = Date.now() - 10001;
    expect(view._sumoCanJoinQueue()).toBe(true);
    expect(view._sumoJoinPending).toBe(false);
    // 再申告して確定待ちのまま閉じると、離脱合図を送る
    expect(view._sumoJoinQueue()).toBe(true);
    view._closeSumoPanel();
    expect(view._sumoJoinPending).toBe(false);
    expect(sent).toContain('leave:cab1');
    expect(view.sumoPanelEl.hidden).toBe(true);
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
  });

  it('うろずもう: 即・乱入戦の確定でNPC戦を中断して切り替わる', async () => {
    const myPk = 'c'.repeat(64);
    const hostPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => { };
    const { createSumoMatch, encodeSumoCabinetState } =
      await import('./urouro-sumo.js');
    view._sumoCabinetId = 'cab1';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 0;
    view._sumoNames = { [hostPk]: '主の人' };
    view._sumoRound = 1;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoSessionEnded = false;
    view._sumoStage = 3;
    view._sumoMatch = createSumoMatch('cab1', hostPk, 'npc-betamyu', Date.now());
    view.sumoPanelEl.hidden = false;

    // 自分が乱入し、主が即・乱入戦を確定。NPC戦は未決着のまま切り替わる
    const payload = encodeSumoCabinetState({
      seq: 1, round: 1, q: [], next: [hostPk, myPk], intrude: true,
      nextId: 'cab1-r2', ended: false, stage: 3,
      cur: ['cab1', hostPk, 'npc-betamyu'],
      names: { [hostPk]: '主の人', [myPk]: 'わたし' }
    });
    view._onRemoteSumo(hostPk, `state:cab1:${payload}`, '');
    expect(view._sumoNext.intrude).toBe(true);
    expect(view._sumoNext.stage).toBe(3);
    expect(view.sumoPanelEl.textContent).toContain('挑戦者現る！');
    // 乱入が確定した当事者には、開始直前に観戦表示や乱入ボタンを再表示しない
    expect(view._sumoCanJoinQueue()).toBe(false);
    expect(view.sumoPanelEl.querySelector('[data-sumo="join"]')).toBeNull();
    expect(view.sumoPanelEl.textContent).toContain('対戦開始待ち…');
    expect(view.sumoPanelEl.textContent).not.toContain('観戦中');
    view._sumoAdvanceToNext();
    expect(view._sumoMatch.players).toEqual([hostPk, myPk]);
    expect(view._sumoMatch.finished).toBe(false);
    expect(view._sumoStage).toBe(3);
    // 乱入者は対戦開始時にプレイ料1ウーロ
    expect(view._equipment.uro.spent).toBe(1);

    // 乱入された側が勝ったら中断されたステージ3をもう一度
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 0 };
    view._onSumoMatchFinished();
    const payload2 = encodeSumoCabinetState({
      seq: 2, round: 2, q: [], next: [hostPk, 'npc-betamyu'],
      nextId: 'cab1-r3', ended: false, stage: 3,
      cur: ['cab1-r2', hostPk, myPk],
      names: { [hostPk]: '主の人', [myPk]: 'わたし' }
    });
    view._onRemoteSumo(hostPk, `state:cab1:${payload2}`, '');
    expect(view._sumoNext.players).toEqual([hostPk, 'npc-betamyu']);
    expect(view._sumoNext.stage).toBe(3);
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
  });

  it('うろずもう: 次試合の確定が決着より先に届いても列の先頭と対人戦になる', async () => {
    const myPk = 'c'.repeat(64);
    const hostPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => { };
    const { createSumoMatch, encodeSumoCabinetState } =
      await import('./urouro-sumo.js');
    view._sumoCabinetId = 'cab1';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 0;
    view._sumoNames = { [hostPk]: '主の人' };
    view._sumoRound = 1;
    view._sumoQueue = [{ pk: myPk, name: 'わたし' }];
    view._sumoNext = null;
    view._sumoSessionEnded = false;
    view._sumoMatch = createSumoMatch('cab1', hostPk, 'npc-betamyu', Date.now());
    view.sumoPanelEl.hidden = false;

    // 主が勝って次試合（主 vs 自分）が確定したが、手の合図が遅れて
    // こちらの試合はまだ決着していない。列は空になるが次試合は保持される
    const payload = encodeSumoCabinetState({
      seq: 1, round: 1, q: [], next: [hostPk, myPk], ended: false, stage: 1,
      cur: ['cab1', hostPk, 'npc-betamyu'],
      names: { [hostPk]: '主の人', [myPk]: 'わたし' }
    });
    view._onRemoteSumo(hostPk, `state:cab1:${payload}`, '');
    expect(view._sumoQueue).toEqual([]);
    expect(view._sumoNext.players).toEqual([hostPk, myPk]);

    // 遅れて決着しても次試合は消えず、幕間後に主との対人戦が始まる
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 0 };
    view._onSumoMatchFinished();
    expect(view._sumoNext.players).toEqual([hostPk, myPk]);
    view._sumoAdvanceToNext();
    expect(view._sumoMatch.players).toEqual([hostPk, myPk]);
    expect(view._sumoMatch.finished).toBe(false);
    expect(view._equipment.uro.spent).toBe(1);

    // 主の現在試合の再送（同じ試合）では再開も再徴収もしない
    const payload2 = encodeSumoCabinetState({
      seq: 2, round: 2, q: [], next: null, ended: false, stage: 1,
      cur: ['cab1-r2', hostPk, myPk],
      names: { [hostPk]: '主の人', [myPk]: 'わたし' }
    });
    view._onRemoteSumo(hostPk, `state:cab1:${payload2}`, '');
    expect(view._sumoMatch.matchId).toBe('cab1-r2');
    expect(view._equipment.uro.spent).toBe(1);

    // 次試合の確定を取りこぼしても、主の現在試合で再同期して対人戦に入る
    view._sumoMatch = createSumoMatch('cab1-r2', hostPk, 'npc-betamyu', Date.now());
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 0 };
    view._sumoQueue = [{ pk: myPk, name: 'わたし' }];
    view._sumoNext = null;
    const payload3 = encodeSumoCabinetState({
      seq: 3, round: 3, q: [], next: null, ended: false, stage: 1,
      cur: ['cab1-r3', hostPk, myPk],
      names: { [hostPk]: '主の人', [myPk]: 'わたし' }
    });
    view._onRemoteSumo(hostPk, `state:cab1:${payload3}`, '');
    expect(view._sumoMatch.matchId).toBe('cab1-r3');
    expect(view._sumoMatch.players).toEqual([hostPk, myPk]);
    expect(view._sumoMatch.finished).toBe(false);
    expect(view._equipment.uro.spent).toBe(2);
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
  });

  it('うろずもう: 横綱までクリアで5ウーロ、ステージ勝ちではもらえない', () => {
    const myPk = 'e'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => {};
    view._openSumoPanel();
    view._sumoStartCabinet();
    expect(view._equipment.uro.spent).toBe(2);
    // 横綱戦に勝って列も空ならクリア。報酬は+5だけ、ジャラジャラ音付き
    const sfxKinds = [];
    const origPlaySumoSfx = view._playSumoSfx.bind(view);
    view._playSumoSfx = (kind, vol) => { sfxKinds.push(kind); origPlaySumoSfx(kind, vol); };
    view._sumoStage = 5;
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 0 };
    view._onSumoMatchFinished();
    expect(view._sumoCleared).toBe(true);
    expect(view._sumoSessionEnded).toBe(true);
    expect(view._equipment.uro.earned).toBe(15);
    view._renderSumoPanel();
    expect(view.sumoPanelEl.textContent).toContain('クリア報酬 +5ウーロ');
    expect(sfxKinds.filter(k => k === 'urouroSumoReward').length).toBe(1);
    // 二重に渡らない（音も二重に鳴らない）
    view._onSumoMatchFinished();
    expect(view._equipment.uro.earned).toBe(15);
    expect(sfxKinds.filter(k => k === 'urouroSumoReward').length).toBe(1);
    // クリア直後の勝利ジングル中は誤タップで閉じない
    expect(view.sumoPanelEl.querySelector('[data-sumo="again"]')).toBeNull();
    expect(view._resolveSumoBgmCue()?.id).toBe('victory');
    view.sumoPanelEl.querySelector('.urouro-sumo-scroll').click();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-cleared')).not.toBeNull();
    // ジングル終了後はパネルタップでクリア演出を閉じてデモ＋確認へ戻る
    view._sumoStopClearFanfare();
    view._renderSumoPanel();
    expect(view._resolveSumoBgmCue()?.id).toBe('ending');
    view.sumoPanelEl.querySelector('.urouro-sumo-scroll').click();
    expect(view.sumoPanelEl.textContent).toContain('勝負開始（2ウーロ）');
    expect(view.sumoPanelEl.textContent).not.toContain('クリア報酬');
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-dohyo')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-cleared')).toBeNull();
    view._sumoStopAttract();
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
  });

  it('うろずもう: NPCに負けたらコンティニュー1ウーロで同じステージから再戦', () => {
    vi.useFakeTimers();
    const myPk = 'd'.repeat(64);
    const otherPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    const sent = [];
    view._sendSumoSignal = (signal) => sent.push(signal);
    view._openSumoPanel();
    // 初戦は2ウーロ
    view._sumoStartCabinet();
    expect(view._equipment.uro.spent).toBe(2);
    // ステージ3でNPCに負けて列も空なら「もう一回」ではなくコンティニュー
    view._sumoStage = 3;
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 1, kimarite: 'oshidashi' };
    view._onSumoMatchFinished();
    expect(view._sumoSessionEnded).toBe(true);
    expect(view._sumoContinueStage).toBe(3);
    view._renderSumoPanel();
    // 敗北直後の無音の間はまだ出ず、1.2秒後にコンティニューが出る
    expect(view.sumoPanelEl.querySelector('[data-sumo="continue"]')).toBeNull();
    vi.advanceTimersByTime(1200);
    expect(view.sumoPanelEl.querySelector('[data-sumo="continue"]')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('[data-sumo="again"]')).toBeNull();
    expect(view.sumoPanelEl.textContent).toContain('🪙 1ウーロ');
    // コイン確認はステージ名入り。やめておいてもコンティニューに戻る
    view.sumoPanelEl.querySelector('[data-sumo="continue"]').click();
    expect(view.sumoPanelEl.textContent)
      .toContain('ステージ3から再戦（1ウーロ）');
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-result')).toBeNull();
    expect(view._equipment.uro.spent).toBe(2);
    view.sumoPanelEl.querySelector('[data-sumo="coin-cancel"]').click();
    expect(view.sumoPanelEl.querySelector('[data-sumo="continue"]')).not.toBeNull();
    // コインを入れると1ウーロでステージ3から再戦。開始合図にもステージが載る
    view.sumoPanelEl.querySelector('[data-sumo="continue"]').click();
    view.sumoPanelEl.querySelector('[data-sumo="coin"]').click();
    expect(view._equipment.uro.spent).toBe(3);
    expect(view._sumoStage).toBe(3);
    expect(view._sumoMatch.finished).toBe(false);
    expect(view._sumoMatch.players).toEqual([myPk, 'npc-betamyu']);
    expect(sent.some((sig) => sig.startsWith('start:') && sig.endsWith(':3'))).toBe(true);
    expect(view.sumoPanelEl.textContent).toContain('ステージ 3/5 関脇ぼよ丸');
    // コンティニューでもステージ演出（土俵色・開始バナー）が出る
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-dohyo')
      .classList.contains('is-stage-3')).toBe(true);
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-stage-banner')
      .textContent).toContain('ステージ 3/5 関脇ぼよ丸');
    // 列に人がいる状態で負けたら次の人の番。コンティニューは出ない
    view._sumoQueue = [{ pk: otherPk, name: '次の人' }];
    view._sumoRewarded = false;
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 1 };
    view._onSumoMatchFinished();
    expect(view._sumoSessionEnded).toBeFalsy();
    expect(view._sumoNext.players).toEqual([otherPk, 'npc-betamyu']);
    expect(view._sumoNext.stage).toBe(1);
    expect(view._sumoContinueStage).toBeFalsy();
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('[data-sumo="continue"]')).toBeNull();
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
    view._sumoStopAttract();
    vi.useRealTimers();
  });

  it('うろずもう: 観戦していたNPC戦でプレイヤーが負けてもコンティニュー表示にならない', async () => {
    const myPk = 'c'.repeat(64);
    const hostPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => {};
    const { createSumoMatch, encodeSumoCabinetState } =
      await import('./urouro-sumo.js');
    // 主 vs NPCを観戦中。前の自分の負けの権利が残っていても持ち越さない
    view._sumoCabinetId = 'cab1';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 0;
    view._sumoNames = { [hostPk]: '主の人' };
    view._sumoRound = 1;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoSessionEnded = false;
    view._sumoStage = 3;
    view._sumoContinueStage = 3;
    view._sumoMatch = createSumoMatch('cab1', hostPk, 'npc-betamyu', Date.now());
    view.sumoPanelEl.hidden = false;
    // プレイヤーがNPCに負けて筐体終了（主の確定）
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 1 };
    view._onSumoMatchFinished();
    const payload = encodeSumoCabinetState({
      seq: 1, round: 1, q: [], next: null, ended: true, stage: 3,
      names: { [hostPk]: '主の人' }
    });
    view._onRemoteSumo(hostPk, `state:cab1:${payload}`, '');
    expect(view._sumoSessionEnded).toBe(true);
    expect(view._sumoContinueStage).toBeFalsy();
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('[data-sumo="continue"]')).toBeNull();
    expect(view.sumoPanelEl.querySelector('[data-sumo="again"]')).not.toBeNull();
    expect(view.sumoPanelEl.textContent).toContain('🪙 2ウーロ');
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
    view._sumoStopAttract();
  });

  it('うろずもう: 対人勝ち+3で報酬音、引き分けは報酬なしで再戦（再徴収なし）', () => {
    const myPk = 'f'.repeat(64);
    const otherPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => {};
    view._openSumoPanel();
    view._sumoStartCabinet();
    const sfxKinds = [];
    const origPlaySumoSfx = view._playSumoSfx.bind(view);
    view._playSumoSfx = (kind, vol) => { sfxKinds.push(kind); origPlaySumoSfx(kind, vol); };
    // 対人勝ち +3
    view._sumoNpc = false;
    view._sumoRewarded = false;
    view._sumoMatch = {
      ...view._sumoMatch, players: [myPk, otherPk], finished: true, winner: 0
    };
    view._onSumoMatchFinished();
    expect(view._equipment.uro.earned).toBe(13);
    expect(sfxKinds.filter(k => k === 'urouroSumoReward').length).toBe(1);
    // 引き分けは報酬なし。同じ相手との再戦が次に決まり、挑戦者演出は出ない
    view._sumoRewarded = false;
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 'draw' };
    view._onSumoMatchFinished();
    expect(view._equipment.uro.earned).toBe(13);
    expect(sfxKinds.filter(k => k === 'urouroSumoReward').length).toBe(1);
    expect(view._sumoNext.players).toEqual([myPk, otherPk]);
    expect(view._sumoNext.intrude).toBe(false);
    // 再戦開始でプレイ料は再徴収されない
    const spentBefore = view._equipment.uro.spent;
    view._sumoAdvanceToNext();
    expect(view._sumoMatch.players).toEqual([myPk, otherPk]);
    expect(view._sumoMatch.finished).toBe(false);
    expect(view._equipment.uro.spent).toBe(spentBefore);
    // 負けでは鳴らない
    view._sumoRewarded = false;
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 1 };
    view._onSumoMatchFinished();
    expect(view._equipment.uro.earned).toBe(13);
    expect(sfxKinds.filter(k => k === 'urouroSumoReward').length).toBe(1);
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
  });

  it('うろずもう: NPC戦引き分けはゲームオーバー（列の先頭が次、列が空なら終了）', () => {
    const myPk = 'f'.repeat(64);
    const otherPk = 'b'.repeat(64);
    const thirdPk = 'c'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => {};
    view._openSumoPanel();
    view._sumoStartCabinet();
    const sfxKinds = [];
    const origPlaySumoSfx = view._playSumoSfx.bind(view);
    view._playSumoSfx = (kind, vol) => { sfxKinds.push(kind); origPlaySumoSfx(kind, vol); };
    // ステージ3で引き分け。列があれば先頭がステージ1から挑み、自分は降りる
    view._sumoStage = 3;
    view._sumoQueue = [{ pk: otherPk }, { pk: thirdPk }];
    view._sumoStreak = { pk: myPk, count: 3 };
    view._sumoRewarded = false;
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 'draw' };
    view._onSumoMatchFinished();
    expect(view._sumoSessionEnded).toBeFalsy();
    expect(view._sumoNext.players).toEqual([otherPk, 'npc-betamyu']);
    expect(view._sumoNext.stage).toBe(1);
    expect(view._sumoNext.intrude).toBe(false);
    expect(view._sumoQueue.map(e => e.pk)).toEqual([thirdPk]);
    expect(view._sumoStreak).toBeNull();
    expect(view._equipment.uro.earned).toBe(10);
    expect(sfxKinds).toContain('urouroSumoLose');
    expect(sfxKinds.filter(k => k === 'urouroSumoReward').length).toBe(0);
    // 列が空なら筐体終了（コンティニュー表示になる）
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    view._sumoQueue = [];
    view._sumoRewarded = false;
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 'draw' };
    view._onSumoMatchFinished();
    expect(view._sumoSessionEnded).toBe(true);
    expect(view._sumoNext).toBeNull();
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
  });

  it('うろずもう: 連勝は対人戦だけ数えて表示し、NPC戦では増えない', () => {
    const myPk = 'f'.repeat(64);
    const otherPk = 'b'.repeat(64);
    const thirdPk = 'c'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => {};
    view._openSumoPanel();
    view._sumoStartCabinet();
    view._sumoRememberName(myPk, 'わたし');
    let matchSeq = 0;
    const finish = (players, winner) => {
      if (view._sumoNextTimer) {
        clearTimeout(view._sumoNextTimer);
        view._sumoNextTimer = null;
      }
      view._sumoQueue = [];
      view._sumoRewarded = false;
      matchSeq += 1;
      view._sumoMatch = {
        ...view._sumoMatch,
        matchId: `streak-test-${matchSeq}`,
        players,
        finished: true,
        winner
      };
      view._onSumoMatchFinished();
      view._renderSumoPanel();
    };

    // NPC戦に連勝しても連勝にはならず、表示も出ない
    finish([myPk, 'npc-betamyu'], 0);
    expect(view._sumoStreak).toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-streak')).toBeNull();
    view._sumoAdvanceToNext();
    finish([myPk, 'npc-betamyu'], 0);
    expect(view._sumoStreak).toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-streak')).toBeNull();

    // 対人戦1勝ではまだ表示せず、挟んだNPC戦の勝ちでも増えない
    view._sumoAdvanceToNext();
    finish([myPk, otherPk], 0);
    expect(view._sumoStreak).toEqual({ pk: myPk, count: 1 });
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-streak')).toBeNull();
    view._sumoAdvanceToNext();
    expect(view._sumoMatch.players).toEqual([myPk, 'npc-betamyu']);
    finish([myPk, 'npc-betamyu'], 0);
    expect(view._sumoStreak).toEqual({ pk: myPk, count: 1 });

    // 次の対人戦にも勝つと2連勝で表示される
    view._sumoAdvanceToNext();
    finish([myPk, thirdPk], 0);
    expect(view._sumoStreak).toEqual({ pk: myPk, count: 2 });
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-streak').textContent)
      .toContain('わたし 2連勝中');

    // NPC戦に戻ると表示は消えるが、対人連勝自体は保持される。
    // NPC戦に勝っても増えず、途中にNPC戦があっても連勝は継続する
    view._sumoAdvanceToNext();
    expect(view._sumoMatch.players).toEqual([myPk, 'npc-betamyu']);
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-streak')).toBeNull();
    expect(view._sumoStreak).toEqual({ pk: myPk, count: 2 });
    finish([myPk, 'npc-betamyu'], 0);
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-streak')).toBeNull();
    expect(view._sumoStreak).toEqual({ pk: myPk, count: 2 });

    // 対人戦で負けたら連勝はリセットされ、勝った側の1勝から始まる
    view._sumoAdvanceToNext();
    finish([myPk, otherPk], 1);
    expect(view._sumoStreak).toEqual({ pk: otherPk, count: 1 });
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-streak')).toBeNull();

    // 勝ち直して1勝に戻したあと、NPC戦でやめると連勝はリセットされる。
    // 勝敗カウンタは従来どおり対人・NPCで別々に残る
    finish([otherPk, myPk], 1);
    expect(view._sumoStreak).toEqual({ pk: myPk, count: 1 });
    view._sumoAdvanceToNext();
    expect(view._sumoMatch.players).toEqual([myPk, 'npc-betamyu']);
    view._sumoQuitMatch();
    expect(view._sumoStreak).toBeNull();
    expect(view._achievements.counters).toMatchObject({
      sumoWins: 3,
      sumoLosses: 1,
      sumoNpcWins: 4,
      sumoNpcLosses: 1
    });
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
  });

  it('うろずもう: probeへの状態再送で稼働中の筐体に観戦合流できる', async () => {
    const myPk = 'd'.repeat(64);
    const hostPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    const sent = [];
    view._sendSumoSignal = (signal, target) => sent.push([signal, target]);
    const { encodeSumoCabinetState } = await import('./urouro-sumo.js');

    // 開くとprobe。主の状態再送（現在の試合入り）で観戦合流し、乱入できる
    view._openSumoPanel();
    expect(sent.some(([sig]) => sig === 'probe')).toBe(true);
    const payload = encodeSumoCabinetState({
      seq: 3, round: 1, q: [], next: null, ended: false, stage: 2,
      cur: ['cab9', hostPk, 'npc-betamyu'],
      names: { [hostPk]: 'べたみゅ' }
    });
    view._onRemoteSumo(hostPk, `state:cab9:${payload}`, '');
    expect(view._sumoCabinetId).toBe('cab9');
    expect(view._sumoMatch.players).toEqual([hostPk, 'npc-betamyu']);
    expect(view._sumoSearching).toBe(false);
    expect(view._equipment.uro.spent).toBe(0);
    view._renderSumoPanel();
    expect(view.sumoPanelEl.textContent).toContain('観戦中');
    expect(view.sumoPanelEl.querySelector('[data-sumo="join"]')).not.toBeNull();

    // 主はprobeに状態再送で答える
    view._sumoHostPk = myPk;
    sent.length = 0;
    view._onRemoteSumo(hostPk, 'probe', '');
    expect(sent.some(([sig]) => sig.startsWith('state:cab9:'))).toBe(true);
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
  });

  it('うろずもう: 放置でアトラクト（NPC同士・無音・挑戦者求む）、コインで即開始、閉じて開き直しても決着演出は残らない', () => {
    const myPk = '9'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    const sent = [];
    view._sendSumoSignal = (signal) => sent.push(signal);
    const sfxKinds = [];
    view._playSumoSfx = (kind) => { sfxKinds.push(kind); };

    vi.useFakeTimers();
    try {
      // 開いた直後から土俵（NPC同士のプレビュー）が出て、探している間も見える
      view._openSumoPanel();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-dohyo')).not.toBeNull();
      expect(view.sumoPanelEl.textContent).toContain('土俵を探しています');
      expect(view.sumoPanelEl.textContent).toContain('小結');
      expect(view.sumoPanelEl.textContent).toContain('大関');
      // 筐体が無ければ土俵と一緒にコイン確認
      vi.advanceTimersByTime(2500);
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-dohyo')).not.toBeNull();
      expect(view.sumoPanelEl.textContent).toContain('勝負開始（2ウーロ）');
      expect(view._sumoAttractMatch).toBeFalsy();
      // 放置が続くとアトラクト開始。中央に「挑戦者求む！」、コイン投入口あり
      vi.advanceTimersByTime(5500);
      expect(view._sumoAttractMatch).toBeTruthy();
      expect(view._sumoAttractMatch.players).toEqual(['npc-betamyu', 'npc-betamyu']);
      const call = view.sumoPanelEl.querySelector('.urouro-sumo-attract-call');
      expect(call).not.toBeNull();
      expect(call.textContent).toContain('挑戦者求む！');
      expect(view.sumoPanelEl.querySelector('[data-sumo="coin"]')).not.toBeNull();
      // アトラクト中は「やめておく」を出さない（改行して2行になるため）
      expect(view.sumoPanelEl.querySelector('[data-sumo="coin-cancel"]')).toBeNull();
      // 前ターンの手・決まり手が無い間も行を確保し、パネルが縮まない
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-last.is-empty')).not.toBeNull();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-kimarite.is-empty')).not.toBeNull();
      // NPC同士が進む。音なし・合図なし・徴収なし・記録なし
      vi.advanceTimersByTime(900);
      expect(view._sumoAttractMatch.turn).toBe(2);
      expect(view._sumoAttractMatch.lastResult).toBeTruthy();
      expect(sfxKinds).toEqual([]);
      expect(sent).toEqual(['probe']);
      expect(view._equipment.uro.spent).toBe(0);
      expect(view._sumoMatch).toBeFalsy();
      // 中央表示が切り替わる: 挑戦者求む！→三すくみ（円形）→不戦敗の注意→戻る
      vi.advanceTimersByTime(1800);
      const cycle = view.sumoPanelEl.querySelector('.urouro-sumo-attract-cycle');
      expect(cycle).not.toBeNull();
      expect(cycle.textContent).toContain('三すくみ');
      expect(cycle.textContent).toContain('つっぱり');
      expect(cycle.textContent).toContain('がっぷり');
      expect(cycle.textContent).toContain('いなす');
      // 矢印はチップの外周を回し（案A）、色は勝つ手の色。
      // 中央ラベル・ピルと重ならず、矢じりも隠れない
      const arrows = cycle.querySelectorAll('.urouro-sumo-attract-arrows > path');
      expect([...arrows].map((el) => el.getAttribute('class')))
        .toEqual(['is-tsuppari', 'is-gappuri', 'is-inasu']);
      expect([...arrows].map((el) => el.getAttribute('marker-end'))).toEqual([
        'url(#sumo-attract-arrow-tsuppari)',
        'url(#sumo-attract-arrow-gappuri)',
        'url(#sumo-attract-arrow-inasu)',
      ]);
      const attractCss = readFileSync(
        join(process.cwd(), 'src/styles/features/urouro.css'), 'utf8');
      expect(attractCss).toContain(
        '.urouro-sumo-attract-arrows > path.is-tsuppari { stroke: #f87171; }');
      expect(attractCss).toContain(
        '.urouro-sumo-attract-arrows > path.is-gappuri { stroke: #60a5fa; }');
      expect(attractCss).toContain(
        '.urouro-sumo-attract-arrows > path.is-inasu { stroke: #34d399; }');
      const cycleBlock = attractCss
        .match(/\.urouro-sumo-attract-cycle \{([^}]*)\}/)?.[1] || '';
      expect(cycleBlock).toContain('width: 220px;');
      expect(cycleBlock).toContain('height: 148px;');
      const labelBlock = attractCss
        .match(/\.urouro-sumo-attract-cycle-label \{([^}]*)\}/)?.[1] || '';
      expect(labelBlock).toContain('color: #fde68a;');
      expect(labelBlock).not.toContain('background:');
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-attract-call')).toBeNull();
      vi.advanceTimersByTime(2700);
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-attract-cycle')).toBeNull();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-attract-call').textContent)
        .toContain('「なにもしない」3回で不戦敗');
      vi.advanceTimersByTime(2700);
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-attract-call').textContent)
        .toContain('挑戦者求む！');
      expect(sfxKinds).toEqual([]);
      expect(sent).toEqual(['probe']);
      // コインを入れれば即自分のNPC戦。アトラクトは止まる
      view.sumoPanelEl.querySelector('[data-sumo="coin"]').click();
      expect(view._sumoAttractMatch).toBeNull();
      expect(view._sumoMatch.players).toEqual([myPk, 'npc-betamyu']);
      expect(view._equipment.uro.spent).toBe(2);
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-attract-call')).toBeNull();
      // 試合の1手目も前ターンの手の行を確保し、2手目でボタン位置がずれない
      expect(view._sumoMatch.lastResult).toBeFalsy();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-last.is-empty')).not.toBeNull();
      expect(view.sumoPanelEl.querySelector('[data-sumo-hand="tsuppari"]')).not.toBeNull();

      // 負けて「コンティニュー」のまま放置してもアトラクトへ移り、決着演出は消える
      view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 1, kimarite: 'oshidashi' };
      view._onSumoMatchFinished();
      view._renderSumoPanel();
      expect(view._sumoSessionEnded).toBe(true);
      expect(view.sumoPanelEl.querySelector('[data-sumo="continue"]')).toBeNull();
      vi.advanceTimersByTime(1200);
      expect(view.sumoPanelEl.querySelector('[data-sumo="continue"]')).not.toBeNull();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-result')).not.toBeNull();
      vi.advanceTimersByTime(8000);
      expect(view._sumoAttractMatch).toBeTruthy();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-attract-call')).not.toBeNull();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-result')).toBeNull();

      // ×で閉じて開き直しても直前の決着演出は残らず、土俵プレビューから始まる
      view.sumoPanelEl.querySelector('[data-sumo="close"]').click();
      expect(view.sumoPanelEl.hidden).toBe(true);
      expect(view._sumoAttractMatch).toBeNull();
      expect(view._sumoMatch).toBeNull();
      view._openSumoPanel();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-dohyo')).not.toBeNull();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-result')).toBeNull();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-kimarite')).toBeNull();
      expect(view.sumoPanelEl.textContent).toContain('土俵を探しています');
    } finally {
      view._sumoStopAttract();
      if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
      if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
      if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
      vi.useRealTimers();
    }
  });

  it('うろずもう: 閉じるのは×・余白、他パネルでは閉じず、試合中だけ「退出」が残る', async () => {
    const myPk = 'e'.repeat(64);
    const hostPk = 'a'.repeat(64);
    const rivalPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    const sent = [];
    view._sendSumoSignal = (signal) => sent.push(signal);
    const { createSumoMatch } = await import('./urouro-sumo.js');
    view._sumoCabinetId = 'cab1';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 0;
    view._sumoNames = {};
    view._sumoRound = 1;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoSessionEnded = false;
    view._sumoStage = 1;
    view._sumoHands = [null, null];
    view._sumoTurnDeadline = Date.now() + 5000;

    // 観戦中: 下部の「やめる」は無く、×だけ。余白クリック相当で閉じるだけ
    view._sumoMatch = createSumoMatch('cab1', hostPk, rivalPk, Date.now());
    view.sumoPanelEl.hidden = false;
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('[data-sumo="quit"]')).toBeNull();
    expect(view.sumoPanelEl.querySelector('[data-sumo="close"]')).not.toBeNull();
    expect(view._cancelPlazaTransientUi({ includeHistory: true })).toBe(true);
    expect(view.sumoPanelEl.hidden).toBe(true);
    expect(view._sumoMatch.finished).toBe(false);
    expect(sent.some(s => s.startsWith('quit:'))).toBe(false);

    // 列にいる時に閉じると離脱する
    view._sumoQueue = [{ pk: myPk, name: '自分', at: 1 }];
    view.sumoPanelEl.hidden = false;
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('[data-sumo="quit"]')).toBeNull();
    view.sumoPanelEl.querySelector('[data-sumo="close"]').click();
    expect(view.sumoPanelEl.hidden).toBe(true);
    expect(sent).toContain('leave:cab1');
    view._sumoQueue = [];

    // コイン確認中に閉じると確認は取り消し（徴収なし）
    view._sumoMatch = null;
    view._sumoSessionEnded = true;
    view._sumoCoinConfirm = 'cabinet';
    view.sumoPanelEl.hidden = false;
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('[data-sumo="quit"]')).toBeNull();
    view.sumoPanelEl.querySelector('[data-sumo="close"]').click();
    expect(view.sumoPanelEl.hidden).toBe(true);
    expect(view._sumoCoinConfirm).toBeNull();
    expect(view._equipment.uro.spent).toBe(0);

    // 自分の試合中: 「やめる」が残る。×・余白では隠すだけで不戦敗に
    // ならず、開き直せば戻れる。他パネルを開いても閉じない
    view._sumoSessionEnded = false;
    view._sumoMatch = createSumoMatch('cab1-r2', myPk, rivalPk, Date.now());
    view.sumoPanelEl.hidden = false;
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('[data-sumo="quit"]')).not.toBeNull();
    view.sumoPanelEl.querySelector('[data-sumo="close"]').click();
    expect(view.sumoPanelEl.hidden).toBe(true);
    expect(view._sumoMatch.finished).toBe(false);
    expect(sent.some(s => s.startsWith('quit:'))).toBe(false);
    view._openSumoPanel();
    expect(view.sumoPanelEl.hidden).toBe(false);
    expect(view._cancelPlazaTransientUi({ includeHistory: true })).toBe(true);
    expect(view.sumoPanelEl.hidden).toBe(true);
    expect(view._sumoMatch.finished).toBe(false);
    view._openSumoPanel();
    view._toggleItemBox(true);
    expect(view.itemBoxEl.hidden).toBe(false);
    expect(view.sumoPanelEl.hidden).toBe(false);
    expect(view._sumoMatch.finished).toBe(false);
    view._toggleItemBox(false);
    expect(view.sumoPanelEl.hidden).toBe(false);
    // 「やめる」で初めて不戦敗
    view.sumoPanelEl.querySelector('[data-sumo="quit"]').click();
    expect(sent.some(s => s.startsWith('quit:'))).toBe(true);
    expect(view._sumoMatch.finished).toBe(true);
    expect(view._sumoMatch.winner).toBe(1);
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
  });

  it('うろずもう: state放送は現役参加者だけで4096文字以内に収まる', async () => {
    const hostPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', hostPk);
    const state = makeState({ pubkey: hostPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    const { createSumoMatch, decodeSumoCabinetState, SUMO_MAX_QUEUE } =
      await import('./urouro-sumo.js');
    const sent = [];
    view._sendSumoSignal = (sig) => sent.push(sig);
    view._sumoCabinetId = 'cab-size';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 0;
    view._sumoRound = 5;
    view._sumoSessionEnded = false;
    view._sumoMatch = createSumoMatch('cab-size-r5', hostPk, 'b'.repeat(64), Date.now());
    view._sumoNext = null;
    view._sumoNames = {};
    // すでに去った過去参加者10人（長いURL付き）
    for (let i = 0; i < 10; i++) {
      const oldPk = `e${String(i).padStart(63, '0')}`;
      view._sumoNames[oldPk] = `過去の対戦者${i}あいうえおかきくけこ`;
    }
    view._sumoQueue = [];
    for (let i = 0; i < SUMO_MAX_QUEUE; i++) {
      const qpk = `f${String(i).padStart(63, '0')}`;
      view._sumoQueue.push({ pk: qpk, name: `待ち人番号${i}とても長い名前ですテスト` });
    }
    const origResolve = view._resolveProfile.bind(view);
    view._resolveProfile = (pk) => ({
      ...origResolve(pk),
      picture: `https://example.com/avatar/${pk}/profile-image-long-path-name.png`
    });

    view._sumoBroadcastState();
    expect(sent.length).toBe(1);
    const sig = sent[0];
    expect(sig.length).toBeLessThanOrEqual(4096);
    const decoded = decodeSumoCabinetState(sig.split(':')[2]);
    expect(decoded.queue.length).toBe(SUMO_MAX_QUEUE);
    for (let i = 0; i < 10; i++) {
      const oldPk = `e${String(i).padStart(63, '0')}`;
      expect(decoded.names[oldPk]).toBeUndefined();
      expect(decoded.pics[oldPk]).toBeUndefined();
    }
  });

  it('うろずもう: 列は到着順FIFOで時計ズレの割込を防ぎ、上限12人で満席表示になる', async () => {
    const hostPk = 'a'.repeat(64);
    const rivalPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', hostPk);
    const state = makeState({ pubkey: hostPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._sendSumoSignal = () => { };
    const { createSumoMatch, SUMO_MAX_QUEUE } = await import('./urouro-sumo.js');
    view._sumoCabinetId = 'cab-fifo';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 0;
    view._sumoNames = {};
    view._sumoRound = 1;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoSessionEnded = false;
    view._sumoMatch = createSumoMatch('cab-fifo', hostPk, rivalPk, Date.now());
    view._sumoHands = [null, null];
    view._sumoTurnDeadline = Date.now() + 5000;
    view.sumoPanelEl.hidden = false;

    const firstPk = '1'.repeat(64);
    const secondPk = '2'.repeat(64);
    // 先着は新しいts、後着は古いtsでも到着順FIFOで後ろに並ぶ
    view._onRemoteSumo(firstPk, `join:cab-fifo:${(999999999).toString(36)}:${encodeURIComponent('先着')}`, '');
    view._onRemoteSumo(secondPk, `join:cab-fifo:${(1000).toString(36)}:${encodeURIComponent('後着')}`, '');
    expect(view._sumoQueue.map(e => e.pk)).toEqual([firstPk, secondPk]);

    // 上限まで埋めて13人目を弾く
    for (let i = 2; i < SUMO_MAX_QUEUE; i++) {
      const pk = (i + 1).toString(16).padStart(64, '0');
      view._onRemoteSumo(pk, `join:cab-fifo:${(1000 + i).toString(36)}:${encodeURIComponent(`人${i}`)}`, '');
    }
    expect(view._sumoQueue.length).toBe(SUMO_MAX_QUEUE);
    const extraPk = 'd'.repeat(64);
    view._onRemoteSumo(extraPk, `join:cab-fifo:${(500).toString(36)}:${encodeURIComponent('満員外')}`, '');
    expect(view._sumoQueue.length).toBe(SUMO_MAX_QUEUE);
    expect(view._sumoQueue.some(e => e.pk === extraPk)).toBe(false);

    // 非ホスト観戦者で満席のときは乱入ボタンが出ず満席メッセージが出る
    view._sumoHostPk = rivalPk;
    localStorage.setItem('pubkey', extraPk);
    view._sumoMyPk = () => extraPk;
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('[data-sumo="join"]')).toBeNull();
    expect(view.sumoPanelEl.textContent).toContain(`最大${SUMO_MAX_QUEUE}人`);
  });

  it('うろずもう: 無関係なstateで確定待ちが消えず、自分が列/次試合に入ったときだけ解除される', async () => {
    const myPk = 'c'.repeat(64);
    const hostPk = 'a'.repeat(64);
    const otherPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => { };
    const { createSumoMatch, encodeSumoCabinetState } = await import('./urouro-sumo.js');
    view._sumoCabinetId = 'cab-pend';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 1;
    view._sumoRound = 1;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoSessionEnded = false;
    view._sumoMatch = createSumoMatch('cab-pend', hostPk, otherPk, Date.now());
    view.sumoPanelEl.hidden = false;

    expect(view._sumoJoinQueue()).toBe(true);
    expect(view._sumoJoinPending).toBe(true);

    // 他人だけの seq=2 では確定待ちのまま
    const p1 = encodeSumoCabinetState({
      seq: 2, round: 1, q: [otherPk], next: null, ended: false,
      cur: ['cab-pend', hostPk, otherPk],
      names: { [hostPk]: '主', [otherPk]: '他' }
    });
    view._onRemoteSumo(hostPk, `state:cab-pend:${p1}`, '');
    expect(view._sumoJoinPending).toBe(true);

    // 自分が列に入った seq=3 で解除される
    const p2 = encodeSumoCabinetState({
      seq: 3, round: 1, q: [otherPk, myPk], next: null, ended: false,
      cur: ['cab-pend', hostPk, otherPk],
      names: { [hostPk]: '主', [otherPk]: '他', [myPk]: '自分' }
    });
    view._onRemoteSumo(hostPk, `state:cab-pend:${p2}`, '');
    expect(view._sumoJoinPending).toBe(false);

    // 乱入コイン確認中に ended が届いたら確認が消えて「もう一回」になる
    view._sumoCoinConfirm = 'join';
    const pEnd = encodeSumoCabinetState({
      seq: 4, round: 1, q: [], next: null, ended: true,
      cur: ['cab-pend', hostPk, otherPk],
      names: { [hostPk]: '主', [otherPk]: '他' }
    });
    view._onRemoteSumo(hostPk, `state:cab-pend:${pEnd}`, '');
    expect(view._sumoCoinConfirm).toBeNull();
    expect(view._sumoSessionEnded).toBe(true);
  });

  it('うろずもう: pタグ付与・クリア後の主切替・重複/終了joinの再同期・記号名エンコード', async () => {
    const myPk = 'a'.repeat(64);
    const hostPk = 'b'.repeat(64);
    const oppPk = 'c'.repeat(64);
    const extraPk = 'd'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 20, spent: 0 };
    const { createSumoMatch, encodeSumoCabinetState, SUMO_MAX_QUEUE } = await import('./urouro-sumo.js');

    // 1. _sendSumoSignal は重複・自分・NPCを除いた p タグを _performAction に渡す
    const performed = [];
    view._performAction = (action, tags) => performed.push([action, tags]);
    view._sendSumoSignal('probe', [hostPk, hostPk, myPk, 'npc-betamyu', oppPk, '']);
    expect(performed).toEqual([
      ['sumo', [['sumo', 'probe'], ['p', hostPk], ['p', oppPk]]]
    ]);

    // 2. 記号入りの表示名は start / join で %XX エンコードされ、旧正規表現も通り元に戻る
    const specialName = "foo.bar(1)!~*'";
    view._resolveProfile = () => ({ name: specialName, picture: '' });
    const sentWithTargets = [];
    view._sendSumoSignal = (signal, targets) => sentWithTargets.push([signal, targets]);
    expect(view._sumoStartCabinet(1)).toBe(true);
    const startSig = sentWithTargets.find(([s]) => s.startsWith('start:'))[0];
    expect(startSig).toMatch(/^[a-z0-9:_%-]+$/i);
    expect(decodeURIComponent(startSig.split(':')[2])).toBe(specialName);

    // 観戦中に join / leave / hand / quit / cancel を送ると適切な target p タグが付く
    sentWithTargets.length = 0;
    view._sumoCabinetId = 'cab-tags';
    view._sumoHostPk = hostPk;
    view._sumoSessionEnded = false;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoNames = {};
    view._sumoMatch = createSumoMatch('cab-tags', hostPk, oppPk, Date.now());
    view._sumoHands = [null, null];
    expect(view._sumoJoinQueue()).toBe(true);
    const [joinSig, joinTarget] = sentWithTargets[0];
    expect(joinSig).toMatch(/^[a-z0-9:_%-]+$/i);
    expect(decodeURIComponent(joinSig.split(':')[3])).toBe(specialName);
    expect(joinTarget).toBe(hostPk);

    sentWithTargets.length = 0;
    view._sumoQueue = [{ pk: myPk, ts: 1, name: 'me' }];
    view._sumoLeaveQueue();
    expect(sentWithTargets[0]).toEqual(['leave:cab-tags', hostPk]);

    sentWithTargets.length = 0;
    view._sumoMatch = createSumoMatch('cab-tags', myPk, oppPk, Date.now());
    view._sumoHands = [null, null];
    view._sumoChooseHand('tsuppari');
    expect(sentWithTargets[0][0]).toBe('hand:cab-tags:1:tsuppari');
    expect(sentWithTargets[0][1]).toEqual([hostPk, myPk, oppPk]);

    sentWithTargets.length = 0;
    view._sumoQuitMatch();
    expect(sentWithTargets[0][0]).toBe('quit:cab-tags');
    expect(sentWithTargets[0][1]).toEqual([hostPk, myPk, oppPk]);

    sentWithTargets.length = 0;
    view._sumoMatch = { ...createSumoMatch('cab-tags', myPk, oppPk, Date.now()), finished: true, winner: 0 };
    view._sumoLeftQueue = true;
    view._sumoPaidMatchIds = new Set();
    view._startSumoMatch('cab-cancel', myPk, oppPk);
    expect(sentWithTargets[0][0]).toBe('cancel:cab-cancel');
    expect(sentWithTargets[0][1]).toEqual([hostPk, myPk, oppPk]);

    // 3. クリア後（_sumoHostPk が自分のまま・_sumoSessionEnded=true）でも別主の state で乗り換え、ファンファーレを止める
    view._sumoCabinetId = 'cab-clear';
    view._sumoHostPk = myPk;
    view._sumoSessionEnded = true;
    view._sumoCleared = true;
    view._sumoStateSeq = 5;
    view._sumoEnterClearState();
    expect(view._sumoClearFanfareActive()).toBe(true);

    // 自分の古い/新しいエコー state は無視
    const selfEcho = encodeSumoCabinetState({
      seq: 6, round: 1, q: [], next: null, ended: true, cleared: true,
      cur: ['cab-clear', myPk, 'npc-betamyu'], names: { [myPk]: 'me' }
    });
    view._onRemoteSumo(myPk, `state:cab-clear:${selfEcho}`, '');
    expect(view._sumoCabinetId).toBe('cab-clear');
    expect(view._sumoSessionEnded).toBe(true);

    // 別主の稼働中 state で乗り換え成功＆クリアファンファーレ停止
    const otherCab = encodeSumoCabinetState({
      seq: 1, round: 1, q: [], next: null, ended: false, stage: 2,
      cur: ['cab-other', hostPk, 'npc-betamyu'], names: { [hostPk]: '相手主' }
    });
    view._onRemoteSumo(hostPk, `state:cab-other:${otherCab}`, '');
    expect(view._sumoCabinetId).toBe('cab-other');
    expect(view._sumoHostPk).toBe(hostPk);
    expect(view._sumoSessionEnded).toBe(false);
    expect(view._sumoCleared).toBe(false);
    expect(view._sumoClearFanfareActive()).toBe(false);

    // 4. 主が既に試合中/列内/満席/終了済みで join を受けても、クールダウン付きで state を再送して再同期する
    sentWithTargets.length = 0;
    view._sumoCabinetId = 'cab-resync';
    view._sumoHostPk = myPk;
    view._sumoSessionEnded = false;
    view._sumoCleared = false;
    view._sumoJoinResyncAt = 0;
    view._sumoNext = null;
    view._sumoQueue = [{ pk: extraPk, ts: 1, name: '並び' }];
    view._sumoMatch = createSumoMatch('cab-resync', myPk, oppPk, Date.now());
    // すでに対戦中の相手からの join
    view._onRemoteSumo(oppPk, `join:cab-resync:${(1000).toString(36)}:opp`, '');
    expect(sentWithTargets.length).toBe(1);
    expect(sentWithTargets[0][0]).toMatch(/^state:cab-resync:/);
    expect(sentWithTargets[0][1]).toContain(oppPk);
    // クールダウン中は連送しない
    view._onRemoteSumo(oppPk, `join:cab-resync:${(1001).toString(36)}:opp`, '');
    expect(sentWithTargets.length).toBe(1);

    // 列内済み
    view._sumoJoinResyncAt = 0;
    view._onRemoteSumo(extraPk, `join:cab-resync:${(1002).toString(36)}:extra`, '');
    expect(sentWithTargets.length).toBe(2);
    expect(sentWithTargets[1][1]).toContain(extraPk);

    // 満席時
    view._sumoJoinResyncAt = 0;
    view._sumoQueue = Array.from({ length: SUMO_MAX_QUEUE }, (_, i) => ({
      pk: (i + 1).toString(16).padStart(64, '0'), ts: i, name: `p${i}`
    }));
    view._onRemoteSumo(hostPk, `join:cab-resync:${(1003).toString(36)}:late`, '');
    expect(sentWithTargets.length).toBe(3);
    expect(sentWithTargets[2][1]).toContain(hostPk);

    // 終了済み
    view._sumoJoinResyncAt = 0;
    view._sumoSessionEnded = true;
    view._onRemoteSumo(hostPk, `join:cab-resync:${(1004).toString(36)}:ended`, '');
    expect(sentWithTargets.length).toBe(4);
    expect(sentWithTargets[3][1]).toContain(hostPk);

    // タイマー掃除
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    if (view._sumoStageBannerTimer) { clearTimeout(view._sumoStageBannerTimer); view._sumoStageBannerTimer = null; }
    view._sumoStopClearFanfare();
  });

  it('うろずもう: 観戦中の別端末は同アカウントがスマホで参戦しても課金・cancel・leave・報酬を動かさない', async () => {
    const myPk = 'a'.repeat(64);
    const hostPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 0, spent: 0 };
    view._equipment.counters = { ...(view._equipment.counters || {}), sumoPlays: 0, sumoWins: 0, sumoClears: 0, sumoBestStreak: 0 };
    const sent = [];
    view._sendSumoSignal = (sig, targets) => sent.push([sig, targets]);
    const { encodeSumoCabinetState } = await import('./urouro-sumo.js');

    // パネルは閉じておき、過去の離脱フラグも残っている状態を想定
    view.sumoPanelEl.hidden = true;
    view._sumoLeftQueue = true;

    // 1. 他人の筐体に state で観戦合流（_sumoPassiveView = true）
    const pSpectate = encodeSumoCabinetState({
      seq: 1, round: 1, q: [], next: null, ended: false, stage: 1,
      cur: ['cab-pc-m1', hostPk, 'npc-betamyu'],
      names: { [hostPk]: '相手主' }
    });
    view._onRemoteSumo(hostPk, `state:cab-pc:${pSpectate}`, '');
    expect(view._sumoPassiveView).toBe(true);
    expect(view._sumoMyIndex()).toBe(-1);

    // 2a. 別端末（スマホ）が次試合（next）に入った state が届いても leave を送らない
    const pPhoneNext = encodeSumoCabinetState({
      seq: 2, round: 1, q: [myPk], next: [hostPk, myPk], ended: false, stage: 1,
      cur: ['cab-pc-m1', hostPk, 'npc-betamyu'],
      names: { [hostPk]: '相手主', [myPk]: '自分' }
    });
    view._onRemoteSumo(hostPk, `state:cab-pc:${pPhoneNext}`, '');
    expect(sent).toEqual([]);
    // 幕間（次試合に同アカウントが入っている）でも、この端末は観戦中表示のまま
    // （「対戦開始待ち…」に一瞬ならない）。乱入演出中も同じ
    view.sumoPanelEl.hidden = false;
    view._renderSumoPanel();
    expect(view.sumoPanelEl.textContent).toContain('観戦中');
    expect(view.sumoPanelEl.textContent).not.toContain('対戦開始待ち');
    view._sumoNext = { players: [hostPk, myPk], stage: 1, intrude: true };
    view._renderSumoPanel();
    expect(view.sumoPanelEl.textContent).toContain('観戦中');
    expect(view.sumoPanelEl.textContent).not.toContain('対戦開始待ち');
    view._sumoNext = { players: [hostPk, myPk], stage: 1, intrude: false };
    view.sumoPanelEl.hidden = true;

    // 2b. スマホが参戦して cur に自分が載った state が届く
    const pPhoneJoined = encodeSumoCabinetState({
      seq: 3, round: 2, q: [myPk], next: null, ended: false, stage: 1,
      cur: ['cab-pc-m2', hostPk, myPk],
      names: { [hostPk]: '相手主', [myPk]: '自分' }
    });
    view._onRemoteSumo(hostPk, `state:cab-pc:${pPhoneJoined}`, '');
    expect(view._sumoMatch.matchId).toBe('cab-pc-m2');
    // cancel も leave も送らない／パネルも勝手に開かない／課金もプレイ数加算もされない
    expect(sent).toEqual([]);
    expect(view.sumoPanelEl.hidden).toBe(true);
    expect(view._equipment.uro.spent).toBe(0);
    expect(view._equipment.counters.sumoPlays).toBe(0);
    expect(view._sumoMyIndex()).toBe(-1);

    // パネルを開いて見ても「列から抜ける」ボタンや「退出」ボタンは出ない
    view.sumoPanelEl.hidden = false;
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('[data-sumo="leave"]')).toBeNull();
    expect(view.sumoPanelEl.querySelector('[data-sumo="quit"]')).toBeNull();
    expect(view.sumoPanelEl.textContent).toContain('観戦中');

    // 3. パネルを閉じても広場を離れても leave を送らない
    view._closeSumoPanel();
    expect(sent).toEqual([]);
    view._sumoOnLeavePlaza();
    expect(sent).toEqual([]);

    // 4. スマホ側が勝ってクリアしても、PC側では報酬・勝利数・連勝・クリア数を加算しない
    view._sumoSessionEnded = false;
    view._sumoCleared = true;
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 1, kimarite: 'oshidashi' };
    view._onSumoMatchFinished();
    expect(view._equipment.uro.earned).toBe(0);
    expect(view._equipment.counters.sumoWins).toBe(0);
    expect(view._equipment.counters.sumoClears).toBe(0);
    expect(view._equipment.counters.sumoBestStreak).toBe(0);

    // 5. この端末自身が明示的に乱入した場合は _sumoPassiveView が解除される
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sumoSessionEnded = false;
    view._sumoCleared = false;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoMatch = { ...view._sumoMatch, players: [hostPk, 'npc-betamyu'], finished: false };
    expect(view._sumoJoinQueue()).toBe(true);
    expect(view._sumoPassiveView).toBe(false);

    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
    if (view._sumoStageBannerTimer) { clearTimeout(view._sumoStageBannerTimer); view._sumoStageBannerTimer = null; }
    view._sumoStopClearFanfare();
  });

  it('うろずもう: 幕間・乱入演出中の離脱と辞退で強制開始や+3ウーロ発生を防ぐ', async () => {
    const hostPk = 'a'.repeat(64);
    const firstPk = 'b'.repeat(64);
    const secondPk = 'c'.repeat(64);
    localStorage.setItem('pubkey', hostPk);
    const state = makeState({ pubkey: hostPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    const sent = [];
    view._sendSumoSignal = (sig) => sent.push(sig);
    const { createSumoMatch } = await import('./urouro-sumo.js');

    // ケース1: 主のNPC戦へ乱入した直後に挑戦者が離脱 → 列が空なら乱入取消でNPC戦続行
    view._sumoCabinetId = 'cab-leave';
    view._sumoHostPk = hostPk;
    view._sumoStateSeq = 0;
    view._sumoRound = 1;
    view._sumoStage = 2;
    view._sumoQueue = [];
    view._sumoNext = null;
    view._sumoSessionEnded = false;
    view._sumoMatch = createSumoMatch('cab-leave', hostPk, 'npc-betamyu', Date.now());
    view._sumoHostAcceptJoin(firstPk, Date.now(), '挑戦1');
    expect(view._sumoNext.players).toEqual([hostPk, firstPk]);
    view._onRemoteSumo(firstPk, 'leave:cab-leave', '');
    expect(view._sumoNext).toBeNull();
    expect(view._sumoMatch.finished).toBe(false);

    // ケース2: 幕間で firstPk が昇格済みでも離脱したら secondPk が繰り上がる
    view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 0 };
    view._sumoQueue = [{ pk: secondPk, name: '挑戦2' }];
    view._sumoNext = { players: [hostPk, firstPk], stage: 2, matchId: 'cab-leave-r2', intrude: true };
    view._onRemoteSumo(firstPk, 'leave:cab-leave', '');
    expect(view._sumoNext.players).toEqual([hostPk, secondPk]);
    expect(view._sumoQueue).toEqual([]);

    // ケース3: 非ホストが幕間でパネルを閉じると辞退扱いになり、パネル再表示・プレイ数加算・+3報酬が起きない
    view._sumoHostPk = firstPk;
    view._sumoSessionEnded = false;
    view._sumoMatch = { ...createSumoMatch('cab-leave-r2', hostPk, 'npc-betamyu', Date.now()), finished: true, winner: 0 };
    view._sumoRound = 2;
    view._sumoNext = { players: [hostPk, firstPk], stage: 2, matchId: 'cab-leave-r3', intrude: true };
    view._sumoPaidMatchIds = new Set(['cab-leave-r2']);
    view.sumoPanelEl.hidden = false;
    const playsBefore = view._achievements.counters.sumoPlays || 0;
    const spentBefore = view._equipment.uro.spent;
    view._closeSumoPanel();
    expect(view.sumoPanelEl.hidden).toBe(true);
    expect(sent).toContain('leave:cab-leave');
    // すれ違いで試合IDが変わって開始しても cancel され、再表示・課金・加算されない
    sent.length = 0;
    view._sumoRound = 3;
    view._startSumoMatch('cab-leave-r3i123456', hostPk, firstPk);
    expect(view.sumoPanelEl.hidden).toBe(true);
    expect(view._equipment.uro.spent).toBe(spentBefore);
    expect(view._achievements.counters.sumoPlays || 0).toBe(playsBefore);
    expect(view._sumoMatch.kimarite).toBe('cancel');
    expect(sent).toContain('cancel:cab-leave-r3i123456');

    // cancel を受信した相手側も +3 ウーロは入らない
    view._sumoHostPk = hostPk;
    const earnedBefore = view._equipment.uro.earned;
    view._sumoRewarded = false;
    view._sumoMatch = createSumoMatch('cab-c', hostPk, firstPk, Date.now());
    view._onRemoteSumo(firstPk, 'cancel:cab-c', '');
    expect(view._sumoMatch.kimarite).toBe('cancel');
    expect(view._equipment.uro.earned).toBe(earnedBefore);
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
  });

  it('うろずもう: 主の無応答タイムアウト・pause終了通知・probe遅延返信が動く', async () => {
    vi.useFakeTimers();
    try {
      const myPk = 'c'.repeat(64);
      const hostPk = 'a'.repeat(64);
      localStorage.setItem('pubkey', myPk);
      const state = makeState({ pubkey: myPk });
      const sm = makeSettingsManager();
      getAppState.mockReturnValue(state);
      getSettingsManager.mockReturnValue(sm);
      initUrouroView(document.getElementById('feed-urouro'), state, sm);
      resumeUrouroView();
      const view = _getUrouroControllerForTest();
      const sent = [];
      view._sendSumoSignal = (sig) => sent.push(sig);
      const { createSumoMatch, decodeSumoCabinetState } = await import('./urouro-sumo.js');

      // 非ホストで決着後に主の state が来なければタイムアウトで終了・案内表示
      view._sumoCabinetId = 'cab-host';
      view._sumoHostPk = hostPk;
      view._sumoSessionEnded = false;
      view._sumoNext = null;
      view._sumoMatch = { ...createSumoMatch('cab-host', hostPk, myPk, Date.now()), finished: true, winner: 0 };
      view.sumoPanelEl.hidden = false;
      view._onSumoMatchFinished();
      expect(view._sumoSessionEnded).toBe(false);
      vi.advanceTimersByTime(10_000);
      expect(view._sumoSessionEnded).toBe(true);
      expect(view._sumoHostLost).toBe(true);
      expect(view.sumoPanelEl.textContent).toContain('主との接続が切れたため終了したよ');
      expect(view.sumoPanelEl.querySelector('[data-sumo="again"]')).not.toBeNull();

      // 主はクールダウン中の2回目probeにも遅延返信する
      view._sumoHostPk = myPk;
      view._sumoSessionEnded = false;
      view._sumoMatch = createSumoMatch('cab-host', myPk, 'npc-betamyu', Date.now());
      sent.length = 0;
      view._onRemoteSumo(hostPk, 'probe', '');
      expect(sent.filter(s => s.startsWith('state:cab-host:')).length).toBe(1);
      view._onRemoteSumo(hostPk, 'probe', '');
      expect(sent.filter(s => s.startsWith('state:cab-host:')).length).toBe(1);
      vi.advanceTimersByTime(850);
      expect(sent.filter(s => s.startsWith('state:cab-host:')).length).toBe(2);

      // 主が pause() で離れると ended: true を配る
      sent.length = 0;
      pauseUrouroView();
      const endedSig = sent.find(s => s.startsWith('state:cab-host:'));
      expect(endedSig).toBeTruthy();
      expect(decodeSumoCabinetState(endedSig.split(':')[2]).ended).toBe(true);
      expect(view._sumoSessionEnded).toBe(true);

      // 非ホストで列にいる時に pause() すると leave: を送る
      resumeUrouroView();
      view._sumoHostPk = hostPk;
      view._sumoCabinetId = 'cab-host2';
      view._sumoSessionEnded = false;
      view._sumoQueue = [{ pk: myPk, name: '自分' }];
      view._sumoMatch = createSumoMatch('cab-host2', hostPk, 'b'.repeat(64), Date.now());
      sent.length = 0;
      pauseUrouroView();
      expect(sent).toContain('leave:cab-host2');
    } finally {
      vi.useRealTimers();
    }
  });

  it('うろずもう: ドット絵NPC顔・タイトル画面・VSカットインを表示する', async () => {
    vi.useFakeTimers();
    try {
      const myPk = '7'.repeat(64);
      localStorage.setItem('pubkey', myPk);
      const state = makeState({ pubkey: myPk });
      const sm = makeSettingsManager();
      getAppState.mockReturnValue(state);
      getSettingsManager.mockReturnValue(sm);
      initUrouroView(document.getElementById('feed-urouro'), state, sm);
      resumeUrouroView();
      const view = _getUrouroControllerForTest();
      view._ensureOwnEquipment();
      view._equipment.uro = { earned: 10, spent: 0 };
      view._sendSumoSignal = () => { };

      // 探索完了後はタイトル画面（ARCADE / うろずもう / INSERT COIN）が出る
      view._openSumoPanel();
      vi.advanceTimersByTime(2500);
      const titleEl = view.sumoPanelEl.querySelector('.urouro-sumo-title-screen');
      expect(titleEl).not.toBeNull();
      expect(titleEl.textContent).toContain('INSERT COIN');
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-face.is-npc svg.urouro-sumo-npc-pixel')).not.toBeNull();

      // コイン投入でステージ開始VSカットイン（両者のポートレート・VS・掛け声）が出る
      view.sumoPanelEl.querySelector('[data-sumo="coin"]').click();
      const vs = view.sumoPanelEl.querySelector('.urouro-sumo-stage-banner');
      expect(vs).not.toBeNull();
      expect(vs.textContent).toContain('ステージ 1/5 前頭うろ丸');
      expect(vs.textContent).toContain('VS');
      expect(vs.textContent).toContain('いざ尋常に！');
      expect(vs.querySelectorAll('.urouro-sumo-vs-portrait').length).toBe(2);
      expect(vs.querySelector('.urouro-sumo-vs-portrait.is-b svg.urouro-sumo-npc-pixel')).not.toBeNull();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-face.is-npc.is-stage-1 svg.urouro-sumo-npc-pixel')).not.toBeNull();
      // 1650ms後にVSカットインは消える
      vi.advanceTimersByTime(1650);
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-stage-banner')).toBeNull();
      if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
      view._sumoStopAttract();
    } finally {
      vi.useRealTimers();
    }
  });

  it('うろずもう: VSカットイン中はカウントダウンを進めず、無関係な再描画で再生し直さず、手選択で即解除する', () => {
    vi.useFakeTimers();
    try {
      const myPk = '7'.repeat(64);
      localStorage.setItem('pubkey', myPk);
      const state = makeState({ pubkey: myPk });
      const sm = makeSettingsManager();
      getAppState.mockReturnValue(state);
      getSettingsManager.mockReturnValue(sm);
      initUrouroView(document.getElementById('feed-urouro'), state, sm);
      resumeUrouroView();
      const view = _getUrouroControllerForTest();
      view._ensureOwnEquipment();
      view._equipment.uro = { earned: 10, spent: 0 };
      view._sendSumoSignal = () => { };

      // 1) VSカットイン中はタイマー5のまま、無関係な再描画（BGM切替）でも同じDOM要素を再利用する
      view._openSumoPanel();
      view._sumoStartCabinet();
      const vsBefore = view.sumoPanelEl.querySelector('.urouro-sumo-stage-banner');
      expect(vsBefore).not.toBeNull();
      expect(view.sumoPanelEl.querySelector('[data-sumo-remain]')?.textContent).toBe('5');

      vi.advanceTimersByTime(1000);
      expect(view.sumoPanelEl.querySelector('[data-sumo-remain]')?.textContent).toBe('5');
      view.sumoPanelEl.querySelector('[data-sumo="bgm"]').click();
      const vsAfterBgm = view.sumoPanelEl.querySelector('.urouro-sumo-stage-banner');
      expect(vsAfterBgm).toBe(vsBefore);

      // 1650ms経過でカットインが消え、そこからカウントダウン開始（5000ms時点ではまだ1ターン目）
      vi.advanceTimersByTime(650);
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-stage-banner')).toBeNull();
      expect(view.sumoPanelEl.querySelector('[data-sumo-remain]')?.textContent).toBe('5');
      // 250ms周期tickの境界（t=2750ms）で 6600-2750=3850ms → 4秒表示になる
      vi.advanceTimersByTime(1100);
      expect(view.sumoPanelEl.querySelector('[data-sumo-remain]')?.textContent).toBe('4');
      vi.advanceTimersByTime(2250); // t = 5000ms
      expect(view._sumoMatch.turn).toBe(1);
      vi.advanceTimersByTime(1750); // t = 6750ms (> 1600 + 5000)
      expect(view._sumoMatch.turn).toBe(2);

      // 2) 新しい試合でVSカットイン中に手を選ぶと即カットイン解除・1ターン目解決・再表示なし
      if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
      view._sumoStopAttract();
      view._sumoMatch = null;
      view._sumoStartCabinet();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-stage-banner')).not.toBeNull();
      view._sumoChooseHand('tsuppari');
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-stage-banner')).toBeNull();
      expect(view._sumoMatch.turn).toBe(2);
      vi.advanceTimersByTime(2000);
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-stage-banner')).toBeNull();

      if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
      view._sumoStopAttract();
    } finally {
      vi.useRealTimers();
    }
  });

  it('うろずもう: コンティニューカウントダウン9→0でGAME OVERになり、操作で停止できる', () => {
    vi.useFakeTimers();
    try {
      const myPk = '6'.repeat(64);
      localStorage.setItem('pubkey', myPk);
      const state = makeState({ pubkey: myPk });
      const sm = makeSettingsManager();
      getAppState.mockReturnValue(state);
      getSettingsManager.mockReturnValue(sm);
      initUrouroView(document.getElementById('feed-urouro'), state, sm);
      resumeUrouroView();
      const view = _getUrouroControllerForTest();
      view._ensureOwnEquipment();
      view._equipment.uro = { earned: 10, spent: 0 };
      view._sendSumoSignal = () => { };
      const sfx = [];
      view._playSumoSfx = (kind) => sfx.push(kind);

      view._openSumoPanel();
      view._sumoStartCabinet();
      view._sumoStage = 2;
      view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 1, kimarite: 'oshidashi' };
      view._onSumoMatchFinished();
      view._renderSumoPanel();
      // 敗北直後は1.2秒、結果だけの無音の間（表示もボタンもまだ出ない）
      expect(view._sumoContinueCount).toBe(0);
      expect(view.sumoPanelEl.querySelector('[data-sumo-countdown]')).toBeNull();
      expect(view.sumoPanelEl.querySelector('[data-sumo="continue"]')).toBeNull();
      vi.advanceTimersByTime(1199);
      expect(view._sumoContinueCount).toBe(0);
      vi.advanceTimersByTime(1);
      expect(view._sumoContinueCount).toBe(9);
      const numEl = view.sumoPanelEl.querySelector('[data-sumo-countdown]');
      expect(numEl).not.toBeNull();
      expect(numEl.textContent).toBe('9');

      // 700msごとにカウントダウンし、continueBtnクリックで停止してもステージは保持
      vi.advanceTimersByTime(700);
      expect(view._sumoContinueCount).toBe(8);
      expect(sfx).toContain('urouroSumoCountdown');
      expect(view.sumoPanelEl.querySelector('[data-sumo-countdown]').textContent).toBe('8');
      view.sumoPanelEl.querySelector('[data-sumo="continue"]').click();
      expect(view._sumoContinueTimer).toBeNull();
      expect(view._sumoContinueStage).toBe(2);

      // やめておくで戻って改めて負けて0まで進むとGAME OVER → 少し置いてアトラクト
      view.sumoPanelEl.querySelector('[data-sumo="coin-cancel"]').click();
      sfx.length = 0;
      view._sumoStartCabinet();
      view._sumoStage = 2;
      view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 1, kimarite: 'oshidashi' };
      view._onSumoMatchFinished();
      view._renderSumoPanel();
      vi.advanceTimersByTime(7500);
      expect(view._sumoGameOver).toBe(true);
      expect(view._sumoContinueStage).toBeNull();
      expect(sfx).toContain('urouroSumoGameOver');
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-gameover')).not.toBeNull();
      vi.advanceTimersByTime(1700);
      expect(view._sumoAttractMatch).toBeTruthy();
      expect(view._sumoContinueStage).toBeNull();
      view._sumoStopAttract();
    } finally {
      vi.useRealTimers();
    }
  });

  it('うろずもう: 非ホスト側コンティニューでもGAME OVERを1.7秒見せてからアトラクトへ', async () => {
    vi.useFakeTimers();
    try {
      const myPk = '7'.repeat(64);
      const hostPk = '8'.repeat(64);
      localStorage.setItem('pubkey', myPk);
      const state = makeState({ pubkey: myPk });
      const sm = makeSettingsManager();
      getAppState.mockReturnValue(state);
      getSettingsManager.mockReturnValue(sm);
      initUrouroView(document.getElementById('feed-urouro'), state, sm);
      resumeUrouroView();
      const view = _getUrouroControllerForTest();
      view._ensureOwnEquipment();
      view._equipment.uro = { earned: 10, spent: 0 };
      view._sendSumoSignal = () => { };
      view._playSumoSfx = () => { };
      const { createSumoMatch, encodeSumoCabinetState } = await import('./urouro-sumo.js');
      // 主は別端末。自分 vs NPCで負け、主の確定（ended）で筐体終了を受ける
      view._sumoCabinetId = 'cab-nonhost';
      view._sumoHostPk = hostPk;
      view._sumoStateSeq = 0;
      view._sumoNames = { [hostPk]: '主の人', [myPk]: '自分' };
      view._sumoRound = 2;
      view._sumoQueue = [];
      view._sumoNext = null;
      view._sumoSessionEnded = false;
      view._sumoCleared = false;
      view._sumoPassiveView = false;
      view._sumoStage = 2;
      view._sumoRewarded = true;
      view._sumoMatch = {
        ...createSumoMatch('cab-nonhost-r2', myPk, 'npc-betamyu', Date.now()),
        finished: true, winner: 1, kimarite: 'oshidashi'
      };
      view.sumoPanelEl.hidden = false;
      view._onSumoMatchFinished();
      const payload = encodeSumoCabinetState({
        seq: 1, round: 2, q: [], next: null, ended: true, stage: 2,
        names: { [hostPk]: '主の人', [myPk]: '自分' }
      });
      view._onRemoteSumo(hostPk, `state:cab-nonhost:${payload}`, '');
      expect(view._sumoSessionEnded).toBe(true);
      expect(view._sumoContinueStage).toBe(2);
      // 無音1.2秒＋カウントダウン6.3秒でGAME OVER。8.0秒時点ではまだアトラクトにしない
      vi.advanceTimersByTime(8000);
      expect(view._sumoGameOver).toBe(true);
      expect(view._sumoAttractMatch).toBeFalsy();
      view._renderSumoPanel();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-gameover')).not.toBeNull();
      // GAME OVERを1.7秒見せたらアトラクトへ（合計9.2秒）
      vi.advanceTimersByTime(1200);
      expect(view._sumoAttractMatch).toBeTruthy();
      view._sumoStopAttract();
      if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
      if (view._sumoHostWaitTimer) { clearTimeout(view._sumoHostWaitTimer); view._sumoHostWaitTimer = null; }
    } finally {
      vi.useRealTimers();
    }
  });

  it('ハイタッチ対象選択中も読み上げボタンがアバター層より上にある', () => {
    const css = readFileSync(join(process.cwd(), 'src/styles/features/urouro.css'), 'utf8');
    const block = css.match(/\.urouro-stage\.is-highfive-targeting \.urouro-sign-btn,[^}]*\}/)?.[0] || '';
    expect(block).toContain('.urouro-stage.is-highfive-targeting .urouro-speech-btn');
    expect(block).toContain('z-index: 8');
  });

  it('うろずもう: 横綱撃破時にクリアリザルトカードとランク・5力士撃破スタンプを出す', () => {
    const myPk = '5'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => { };
    const sfx = [];
    view._playSumoSfx = (kind) => sfx.push(kind);

    vi.useFakeTimers();
    try {
      view._openSumoPanel();
      view._sumoStartCabinet();
      view._sumoRunStats = { totalTurns: 20, continues: 0, pvpWins: 1 };
      view._sumoStage = 5;
      view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 0, kimarite: 'throw' };
      view._onSumoMatchFinished();
      view._renderSumoPanel();
      expect(sfx).toContain('urouroSumoClear');
      const card = view.sumoPanelEl.querySelector('.urouro-sumo-clear-card');
      expect(card).not.toBeNull();
      expect(card.textContent).toContain('CONGRATULATIONS!');
      expect(card.textContent).toContain('RANK S');
      expect(card.textContent).toContain('総ターン 20');
      expect(card.textContent).toContain('ノーコンティニュー！');
      expect(card.textContent).toContain('乱入撃退 1勝');
      expect(card.querySelectorAll('.urouro-sumo-clear-slot').length).toBe(5);
      expect(card.querySelectorAll('.urouro-sumo-clear-slot svg.urouro-sumo-npc-pixel').length).toBe(5);
      expect(card.querySelectorAll('.urouro-sumo-clear-ko').length).toBe(5);
      expect(view.sumoPanelEl.querySelector('[data-sumo="again"]')).toBeNull();
      // 勝利ジングル再生中（3秒間）はタップしても進まない
      expect(view._resolveSumoBgmCue()?.id).toBe('victory');
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-scroll.is-clear-tap')).toBeNull();
      card.click();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-clear-card')).not.toBeNull();
      expect(view._sumoCleared).toBe(true);

      // 3秒経過でエンディング曲へ切り替わり、タップ復帰が有効になる
      vi.advanceTimersByTime(3000);
      expect(view._resolveSumoBgmCue()?.id).toBe('ending');
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-scroll.is-clear-tap')).not.toBeNull();

      // 放置しても（8秒以上たっても）自動でデモ画面には戻らない
      vi.advanceTimersByTime(15_000);
      expect(view._sumoCleared).toBe(true);
      expect(view._sumoAttractMatch).toBeFalsy();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-clear-card')).not.toBeNull();

      // ジングル後にクリア画面をタップすると即デモ画面（アトラクト）へ戻る
      view.sumoPanelEl.querySelector('.urouro-sumo-clear-card').click();
      expect(view.sumoPanelEl.querySelector('.urouro-sumo-clear-card')).toBeNull();
      expect(view._sumoCleared).toBe(false);
      expect(view._sumoAttractMatch).toBeTruthy();
      expect(view._sumoAttractIdleTimer).toBeNull();
      if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
      if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
      view._sumoStopAttract();
    } finally {
      vi.useRealTimers();
    }
  });

  it('うろずもう: 統一筐体レイアウト（HUDバー・1P/2Pネームプレート・操作デッキ）と最小高さを維持する', () => {
    const css = readFileSync(join(process.cwd(), 'src/styles/features/urouro.css'), 'utf8');
    const panelBlock = css.match(/\.urouro-sumo-panel\s*\{([^}]*)\}/)?.[1] || '';
    expect(panelBlock).toContain('min-height: min(528px, calc(100% - 70px));');
    expect(css).toContain('.urouro-sumo-hands:not(.urouro-sumo-subrow) {');
    expect(css).toContain('.urouro-sumo-hands:not(.urouro-sumo-subrow) button.is-tsuppari {');
    expect(css).toContain('.urouro-sumo-hands:not(.urouro-sumo-subrow) button.is-inasu {');
    expect(css).toContain('.urouro-sumo-hands:not(.urouro-sumo-subrow) button.is-gappuri {');
    expect(css).not.toContain('drop-shadow(');

    const myPk = '4'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => { };

    // プレビュー／コイン確認中は .urouro-sumo-stage を出さず、固定高HUDバーとモード表記を出す
    view._openSumoPanel();
    view._sumoCoinConfirm = 'cabinet';
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-hud-bar')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-stage')).toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-mode-tag')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-name-plate.is-a')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-name-plate.is-b')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-name-plate.is-a .urouro-sumo-name-text')?.textContent).toBe('小結');
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-name-plate.is-b .urouro-sumo-name-text')?.textContent).toBe('大関');
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-arena .urouro-sumo-dohyo')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-deck')).not.toBeNull();

    // プレイ中はステージ表示・手選択プロンプト（タイマー付き）・操作デッキが揃う
    view._sumoCoinConfirm = null;
    view._sumoStartCabinet();
    view._renderSumoPanel();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-hud-bar .urouro-sumo-stage')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-deck .urouro-sumo-prompt')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-deck .urouro-sumo-timer[data-sumo-remain]')).not.toBeNull();
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-name-plate.is-a .urouro-sumo-side-tag')?.textContent).toBe('1P');
    expect(view.sumoPanelEl.querySelector('.urouro-sumo-name-plate.is-b .urouro-sumo-side-tag')?.textContent).toBe('CPU');
    if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
    if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
    view._sumoStopAttract();
  });

  it('うろずもうBGM: 探索・タイトルは無音、コイン投入で鳴り、ジュークボックスは一時停止して閉じたら戻る', async () => {
    const myPk = '8'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager({ famicomSfx: true });
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => {};

    // 最小のAudioContextモック（sfx-song再生用）
    const param = () => ({
      value: 0,
      setValueAtTime: vi.fn(function (v) { this.value = v; }),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn()
    });
    const node = () => ({
      frequency: param(), gain: param(), type: 'sine',
      connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null
    });
    const prevAudioContext = window.AudioContext;
    window.AudioContext = class {
      constructor() {
        this.state = 'running';
        this.currentTime = 0;
        this.sampleRate = 44100;
        this.destination = {};
      }
      resume = vi.fn(() => Promise.resolve());
      addEventListener = vi.fn();
      createGain = vi.fn(node);
      createOscillator = vi.fn(node);
      createBiquadFilter = vi.fn(node);
      createBuffer = vi.fn((ch, len) => ({ getChannelData: () => new Float32Array(len) }));
      createBufferSource = vi.fn(node);
    };
    const { isSfxSongPlaybackWithButton, sanitizeSfxSong, stopSfxSongPlayback, _resetSfxSongForTest } =
      await import('../../utils/sfx-song.js');
    const { _resetFamicomSfxForTest } = await import('../../utils/famicom-sfx.js');
    _resetSfxSongForTest();
    _resetFamicomSfxForTest();

    vi.useFakeTimers();
    try {
      // ジュークボックスで曲が鳴っている状態を作る
      const jukeSong = sanitizeSfxSong({
        version: 1, title: '広場の曲', bpm: 120, loop: true,
        tracks: [{ wave: 'square', volume: 0.1, steps: [['C5', 4]] }]
      });
      view._enqueueJukebox({ naddr: 'naddr1juke', title: '広場の曲', song: jukeSong, by: myPk, own: true });
      expect(view._jukeboxCurrent.title).toBe('広場の曲');
      expect(isSfxSongPlaybackWithButton(view.jukeboxPlayBtnEl)).toBe(true);

      // パネルを開いただけ（探索中・タイトル）は無音で、ジュークボックスは鳴ったまま
      view._openSumoPanel();
      expect(view._sumoBgmOn).toBe(false);
      expect(view._sumoBgmTrackId).toBeNull();
      expect(isSfxSongPlaybackWithButton(view.sumoBgmBtnEl)).toBe(false);
      expect(isSfxSongPlaybackWithButton(view.jukeboxPlayBtnEl)).toBe(true);

      // コイン投入でStage 1 BGMに切り替わり、ジュークボックスは一時停止
      view._sumoAskCoin('cabinet');
      expect(view._sumoBgmOn).toBe(false);
      view._sumoConfirmCoin();
      expect(view._sumoBgmOn).toBe(true);
      expect(view._sumoBgmTrackId).toBe('stage1');
      expect(isSfxSongPlaybackWithButton(view.sumoBgmBtnEl)).toBe(true);
      expect(isSfxSongPlaybackWithButton(view.jukeboxPlayBtnEl)).toBe(false);
      expect(view._jukeboxSuspendedBySumo.title).toBe('広場の曲');

      // BGM中に入ったリクエストはキューに溜まるだけ
      view._enqueueJukebox({ naddr: 'naddr1next', title: '次の曲', song: jukeSong, by: myPk, own: true });
      expect(view._jukeboxQueue.map(e => e.title)).toEqual(['次の曲']);
      expect(isSfxSongPlaybackWithButton(view.sumoBgmBtnEl)).toBe(true);

      // BGMオフボタン: 止まってジュークボックスが戻り、設定が保存される
      const bgmBtn = view.sumoPanelEl.querySelector('[data-sumo="bgm"]');
      expect(bgmBtn).toBeTruthy();
      expect(bgmBtn.getAttribute('aria-pressed')).toBe('true');
      bgmBtn.click();
      expect(view._sumoBgmMuted).toBe(true);
      expect(localStorage.getItem('urouro-sumo-bgm')).toBe('off');
      expect(view._sumoBgmOn).toBe(false);
      expect(view._sumoBgmTrackId).toBeNull();
      expect(isSfxSongPlaybackWithButton(view.sumoBgmBtnEl)).toBe(false);
      expect(view._jukeboxCurrent.title).toBe('広場の曲');
      expect(isSfxSongPlaybackWithButton(view.jukeboxPlayBtnEl)).toBe(true);
      expect(view.sumoPanelEl.querySelector('[data-sumo="bgm"]')
        .getAttribute('aria-pressed')).toBe('false');
      // もう一度押すとStage 1 BGMに戻る
      view.sumoPanelEl.querySelector('[data-sumo="bgm"]').click();
      expect(view._sumoBgmMuted).toBe(false);
      expect(localStorage.getItem('urouro-sumo-bgm')).toBe('on');
      expect(view._sumoBgmOn).toBe(true);
      expect(view._sumoBgmTrackId).toBe('stage1');
      expect(isSfxSongPlaybackWithButton(view.sumoBgmBtnEl)).toBe(true);

      // 閉じるとBGMが止まり、一時停止していた曲が戻る
      view._sumoQuitMatch();
      view._closeSumoPanel();
      expect(view._sumoBgmOn).toBe(false);
      expect(view._sumoBgmTrackId).toBeNull();
      expect(isSfxSongPlaybackWithButton(view.sumoBgmBtnEl)).toBe(false);
      expect(view._jukeboxCurrent.title).toBe('広場の曲');
      expect(isSfxSongPlaybackWithButton(view.jukeboxPlayBtnEl)).toBe(true);
      expect(view._jukeboxQueue.map(e => e.title)).toEqual(['次の曲']);
    } finally {
      stopSfxSongPlayback();
      _resetSfxSongForTest();
      _resetFamicomSfxForTest();
      window.AudioContext = prevAudioContext;
      if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
      if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
      if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
      if (view._jukeboxAdvanceTimer) { clearTimeout(view._jukeboxAdvanceTimer); view._jukeboxAdvanceTimer = null; }
      vi.useRealTimers();
    }
  });

  it('ジュークボックス音量スライダー: 初期45%・変更時に保存され再生中の音量も即時反映・0%でミュート扱いになる', async () => {
    const myPk = '8'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));
    const prevAudioContext = window.AudioContext;
    const gainNodes = [];
    class FakeAudioContext {
      constructor() {
        this.currentTime = 0;
        this.state = 'running';
        this.destination = {};
      }
      resume() { return Promise.resolve(); }
      createOscillator() {
        return {
          type: 'square',
          frequency: { value: 440, setValueAtTime() {} },
          connect() {},
          start() {},
          stop() {},
          disconnect() {}
        };
      }
      createGain() {
        const g = {
          gain: {
            value: 1,
            setValueAtTime: vi.fn((v) => { g.gain.value = v; }),
            cancelScheduledValues: vi.fn(),
            linearRampToValueAtTime: vi.fn()
          },
          connect() {},
          disconnect() {}
        };
        gainNodes.push(g);
        return g;
      }
      createBuffer() { return { getChannelData: () => new Float32Array(1) }; }
      createBufferSource() { return { buffer: null, loop: false, connect() {}, start() {}, stop() {}, disconnect() {} }; }
    }
    window.AudioContext = FakeAudioContext;
    const { sanitizeSfxSong, stopSfxSongPlayback, _resetSfxSongForTest } =
      await import('../../utils/sfx-song.js');
    const { _resetFamicomSfxForTest } = await import('../../utils/famicom-sfx.js');
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager({ famicomSfx: true });
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    _resetSfxSongForTest();
    _resetFamicomSfxForTest();
    try {
      const jukeSong = sanitizeSfxSong({
        version: 1, title: '音量テスト曲', bpm: 120, loop: true,
        tracks: [{ wave: 'square', volume: 0.1, steps: [['C5', 4]] }]
      });
      view._enqueueJukebox({ naddr: 'naddr1voltest', title: '音量テスト曲', song: jukeSong, by: myPk, own: true });
      const masterGain = gainNodes[0];
      expect(masterGain.gain.value).toBe(0.45);

      view._renderJukeboxPanel();
      const modeBtns = view.jukeboxPanelEl.querySelectorAll('.urouro-jukebox-mode');
      expect(modeBtns.length).toBe(2);
      const slider = view.jukeboxPanelEl.querySelector('#urouro-jukebox-volume');
      const valEl = view.jukeboxPanelEl.querySelector('.urouro-jukebox-volume-value');
      expect(slider).not.toBeNull();
      expect(slider.value).toBe('45');
      expect(valEl.textContent).toBe('45%');

      slider.value = '80';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      expect(valEl.textContent).toBe('80%');
      expect(masterGain.gain.value).toBe(0.8);
      expect(JSON.parse(localStorage.getItem('urouro-jukebox')).volume).toBe(0.8);
      const jukeboxIcon = () => view.jukeboxBtnEl.querySelector('.urouro-btn-icon')?.dataset.icon;
      expect(jukeboxIcon()).toBe('icon/music.png');

      // 0% でミュートアイコンに切り替わり、他人のリクエスト取得もスキップされる
      slider.value = '0';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      expect(valEl.textContent).toBe('0%');
      expect(masterGain.gain.value).toBe(0);
      expect(jukeboxIcon()).toBe('icon/mute.png');
      const fetchSpy = vi.spyOn(view, '_fetchJukeboxSong');
      view._onRemoteJukebox('f'.repeat(64), 'naddr1remote');
      expect(fetchSpy).not.toHaveBeenCalled();

      // 5% に戻すと元のアイコンに戻る
      slider.value = '5';
      slider.dispatchEvent(new Event('input', { bubbles: true }));
      expect(jukeboxIcon()).toBe('icon/music.png');

      // リロード相当で保存値が復元され、範囲外の値はクランプ、旧 mode:'off' は volume:0 に移行される
      localStorage.setItem('urouro-jukebox', JSON.stringify({ mode: 'others', volume: 1.8, history: [], saved: [] }));
      view._jukeboxState = null;
      expect(view._ensureJukeboxState().volume).toBe(1);

      localStorage.setItem('urouro-jukebox', JSON.stringify({ mode: 'off', volume: 0.5, history: [], saved: [] }));
      view._jukeboxState = null;
      expect(view._ensureJukeboxState().mode).toBe('others');
      expect(view._ensureJukeboxState().volume).toBe(0);
    } finally {
      stopSfxSongPlayback();
      _resetSfxSongForTest();
      _resetFamicomSfxForTest();
      window.AudioContext = prevAudioContext;
      if (view._jukeboxAdvanceTimer) { clearTimeout(view._jukeboxAdvanceTimer); view._jukeboxAdvanceTimer = null; }
    }
  });

  it('うろずもうBGM: ステージ1〜5・乱入・勝利・エンディング・コンティニュー・ゲームオーバーが状態に連動する', async () => {
    const myPk = '9'.repeat(64);
    const otherPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager({ famicomSfx: true });
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    initUrouroView(document.getElementById('feed-urouro'), state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 20, spent: 0 };
    view._sendSumoSignal = () => {};

    const param = () => ({
      value: 0,
      setValueAtTime: vi.fn(function (v) { this.value = v; }),
      linearRampToValueAtTime: vi.fn(),
      exponentialRampToValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn()
    });
    const node = () => ({
      frequency: param(), gain: param(), type: 'sine',
      connect: vi.fn(), disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null
    });
    const prevAudioContext = window.AudioContext;
    const createGainSpy = vi.fn(node);
    window.AudioContext = class {
      constructor() {
        this.state = 'running';
        this.currentTime = 0;
        this.sampleRate = 44100;
        this.destination = {};
      }
      resume = vi.fn(() => Promise.resolve());
      addEventListener = vi.fn();
      createGain = createGainSpy;
      createOscillator = vi.fn(node);
      createBiquadFilter = vi.fn(node);
      createBuffer = vi.fn((ch, len) => ({ getChannelData: () => new Float32Array(len) }));
      createBufferSource = vi.fn(node);
    };
    const { stopSfxSongPlayback, _resetSfxSongForTest } = await import('../../utils/sfx-song.js');
    const { _resetFamicomSfxForTest } = await import('../../utils/famicom-sfx.js');
    const { createSumoMatch, SUMO_NPC_ID } = await import('./urouro-sumo.js');
    _resetSfxSongForTest();
    _resetFamicomSfxForTest();

    vi.useFakeTimers();
    try {
      // アトラクト・探索・コイン確認（新規）は無音
      view._openSumoPanel();
      expect(view._sumoBgmTrackId).toBeNull();
      view._sumoStartAttract();
      expect(view._sumoBgmTrackId).toBeNull();
      expect(view._sumoBgmOn).toBe(false);

      // ステージ1開始 → stage1
      view._sumoAskCoin('cabinet');
      expect(view._sumoBgmTrackId).toBeNull();
      view._sumoConfirmCoin();
      expect(view._sumoBgmTrackId).toBe('stage1');

      // ステージ1勝利（幕間） → victory（再描画しても再生し直さない）
      view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 0, kimarite: 'oshidashi' };
      view._sumoSessionEnded = false;
      view._renderSumoPanel();
      expect(view._sumoBgmTrackId).toBe('victory');
      const gainsAfterVictory = createGainSpy.mock.calls.length;
      view._renderSumoPanel();
      expect(createGainSpy.mock.calls.length).toBe(gainsAfterVictory);

      // ステージ2〜5 → stage2..stage5
      for (let st = 2; st <= 5; st++) {
        view._sumoStage = st;
        view._sumoMatch = { ...createSumoMatch(`m-st-${st}`, myPk, SUMO_NPC_ID, 0), finished: false };
        view._renderSumoPanel();
        expect(view._sumoBgmTrackId).toBe(`stage${st}`);
      }

      // 横綱撃破クリア → ending
      view._sumoCleared = true;
      view._sumoSessionEnded = true;
      view._sumoMatch = { ...view._sumoMatch, finished: true, winner: 0, kimarite: 'throw' };
      view._renderSumoPanel();
      expect(view._sumoBgmTrackId).toBe('ending');

      // 対人戦・乱入 → intrude
      view._sumoCleared = false;
      view._sumoSessionEnded = false;
      view._sumoMatch = createSumoMatch('m-pvp', myPk, otherPk, 0);
      view._renderSumoPanel();
      expect(view._sumoBgmTrackId).toBe('intrude');

      // NPC敗北 → 1.2秒の無音の後、カウントダウン中は continue、確認画面も同じキーで継続
      view._sumoCabinetId = 'cab-cont';
      view._sumoStage = 3;
      view._sumoMatch = { ...createSumoMatch('m-lose', myPk, SUMO_NPC_ID, 0), finished: true, winner: 1, kimarite: 'oshidashi' };
      view._sumoSessionEnded = true;
      view._sumoUpdateContinueStage();
      view._sumoStartContinueCountdown();
      view._renderSumoPanel();
      expect(view._sumoBgmOn).toBe(false);
      expect(view._sumoBgmTrackId).toBeNull();
      vi.advanceTimersByTime(1200);
      expect(view._sumoBgmTrackId).toBe('continue');
      const contKey = view._sumoBgmKey;
      const gainsDuringCont = createGainSpy.mock.calls.length;
      view._sumoAskCoin('continue');
      expect(view._sumoBgmTrackId).toBe('continue');
      expect(view._sumoBgmKey).toBe(contKey);
      expect(createGainSpy.mock.calls.length).toBe(gainsDuringCont);

      // カウント0 (GAME OVER) → gameover
      view._sumoCoinConfirm = null;
      view._sumoGameOver = true;
      view._sumoContinueCount = 0;
      view._renderSumoPanel();
      expect(view._sumoBgmTrackId).toBe('gameover');

      // アトラクト遷移 → 無音
      view._sumoStartAttract();
      expect(view._sumoBgmOn).toBe(false);
      expect(view._sumoBgmTrackId).toBeNull();
    } finally {
      stopSfxSongPlayback();
      _resetSfxSongForTest();
      _resetFamicomSfxForTest();
      window.AudioContext = prevAudioContext;
      view._sumoStopAttract();
      view._sumoStopContinueCountdown();
      if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
      if (view._sumoNextTimer) { clearTimeout(view._sumoNextTimer); view._sumoNextTimer = null; }
      if (view._sumoTimer) { clearInterval(view._sumoTimer); view._sumoTimer = null; }
      vi.useRealTimers();
    }
  });

  it('computeFlyingCompanionShadow: ground Y is fixed and higher means smaller and lighter', () => {
    const low = computeFlyingCompanionShadow(20);
    const usual = computeFlyingCompanionShadow(36);
    const high = computeFlyingCompanionShadow(56);
    // 影はアバターの足元と同じ地面に残る
    expect(low.groundOffsetY).toBe(-2);
    expect(usual.groundOffsetY).toBe(-2);
    expect(high.groundOffsetY).toBe(-2);
    expect(low.scale).toBeGreaterThan(usual.scale);
    expect(usual.scale).toBeGreaterThan(high.scale);
    expect(low.opacity).toBeGreaterThan(usual.opacity);
    expect(usual.opacity).toBeGreaterThan(high.opacity);
    // 範囲外・不正値でも暴れない
    expect(computeFlyingCompanionShadow(-100)).toEqual(low);
    expect(computeFlyingCompanionShadow(1000)).toEqual(high);
    expect(computeFlyingCompanionShadow(Number.NaN).groundOffsetY).toBe(-2);
  });

  it('companion jumps a little after the avatar, and flying companions only bob up', () => {
    const jump = { type: 'jump', startedAt: 1000 };
    expect(computeCompanionJumpHeight(jump, 1000)).toBe(0);
    expect(computeCompanionJumpHeight(jump, 1150)).toBe(0);
    expect(computeCompanionJumpHeight(jump, 1460)).toBeCloseTo(22, 5);
    expect(computeCompanionJumpHeight(jump, 1460, true)).toBeCloseTo(10, 5);
    expect(computeCompanionJumpHeight(jump, 1770)).toBe(0);

    const highfive = { type: 'highfive', startedAt: 2000 };
    expect(computeCompanionJumpHeight(highfive, 2450)).toBeCloseTo(22, 5);
    expect(computeCompanionJumpHeight({ type: 'wave', startedAt: 2000 }, 2450)).toBe(0);

    // ダンス中は小ジャンプを繰り返す（地上12px／浮遊7px、着地で0に戻る）
    const dance = { type: 'dance', startedAt: 1000, until: 9000 };
    expect(computeCompanionJumpHeight(dance, 1150)).toBe(0);
    expect(computeCompanionJumpHeight(dance, 1470)).toBeCloseTo(12, 5);
    expect(computeCompanionJumpHeight(dance, 1470, true)).toBeCloseTo(7, 5);
    expect(computeCompanionJumpHeight(dance, 1790)).toBeCloseTo(0, 5);
    expect(computeCompanionJumpHeight(dance, 2110)).toBeCloseTo(12, 5);
    expect(computeCompanionJumpHeight(dance, 9000)).toBe(0);
  });

  it('rubber-band tension lifts a ground companion, then lets it fall back', () => {
    expect(computeCompanionLiftTarget(40)).toBe(0);
    expect(computeCompanionLiftTarget(52)).toBe(0);
    expect(computeCompanionLiftTarget(82)).toBeCloseTo(6.6, 5);
    expect(computeCompanionLiftTarget(1000)).toBe(12);

    const lift = { height: 0, velocity: 0 };
    for (let i = 0; i < 30; i += 1) stepCompanionLift(lift, 12);
    expect(lift.height).toBeGreaterThan(8);
    expect(lift.height).toBeLessThanOrEqual(13);

    let sawFall = false;
    let previous = lift.height;
    for (let i = 0; i < 90; i += 1) {
      stepCompanionLift(lift, 0);
      expect(lift.height).toBeGreaterThanOrEqual(0);
      if (lift.height < previous) sawFall = true;
      previous = lift.height;
    }
    expect(sawFall).toBe(true);
    expect(lift.height).toBeLessThan(0.5);
  });

  it('companion yank state has hysteresis and the arc grows with distance', () => {
    // 入るのは180px以上、抜けるのは90px以下。その間は状態を維持する
    expect(nextCompanionYankState(false, COMPANION_YANK_ENTER_PX - 1)).toBe(false);
    expect(nextCompanionYankState(false, COMPANION_YANK_ENTER_PX)).toBe(true);
    expect(nextCompanionYankState(true, COMPANION_YANK_EXIT_PX + 1)).toBe(true);
    expect(nextCompanionYankState(true, COMPANION_YANK_EXIT_PX)).toBe(false);
    expect(nextCompanionYankState(true, NaN)).toBe(false);
    expect(nextCompanionYankState(false, NaN)).toBe(false);

    // 弧の高さ: 抜ける距離で0、遠いほど高く、上限64px
    expect(computeCompanionYankLiftTarget(COMPANION_YANK_EXIT_PX)).toBe(0);
    expect(computeCompanionYankLiftTarget(180)).toBeCloseTo(31.5, 5);
    expect(computeCompanionYankLiftTarget(1000)).toBe(64);
    expect(computeCompanionYankLiftTarget(NaN)).toBe(0);

    // 引っ張られ飛行の弧: 高い目標へ持ち上がり、目標が下がれば着地して跳ねて止まる
    const lift = { height: 0, velocity: 0 };
    for (let i = 0; i < 40; i += 1) stepCompanionLift(lift, computeCompanionYankLiftTarget(300));
    expect(lift.height).toBeGreaterThan(30);
    let bounced = false;
    let previousVelocity = lift.velocity;
    for (let i = 0; i < 240; i += 1) {
      stepCompanionLift(lift, 0);
      expect(lift.height).toBeGreaterThanOrEqual(0);
      if (previousVelocity < 0 && lift.velocity > 0) bounced = true;
      previousVelocity = lift.velocity;
    }
    expect(bounced).toBe(true);
    expect(lift.height).toBeLessThan(0.5);
  });

  it('leash sags down nearby, stays taut far away, then bulges up as a yank slackens', () => {
    // 通常時: 近いほど下へ撓み、遠いと直線
    expect(computeCompanionLeashSagTarget({ distancePx: 42 })).toBeCloseTo(12.56, 5);
    expect(computeCompanionLeashSagTarget({ distancePx: 100 })).toBe(0);
    expect(computeCompanionLeashSagTarget({ distancePx: NaN })).toBe(26);

    // 引っ張られ飛行: 長く張り切っている間は直線、緩むほど上へ膨らむ
    const taut = computeCompanionLeashSagTarget({
      distancePx: COMPANION_LEASH_BULGE_START_PX, yanked: true, liftHeightPx: 64
    });
    const entering = computeCompanionLeashSagTarget({
      distancePx: COMPANION_YANK_ENTER_PX, yanked: true, liftHeightPx: 20
    });
    const slack = computeCompanionLeashSagTarget({
      distancePx: 110, yanked: true, liftHeightPx: 12
    });
    const exit = computeCompanionLeashSagTarget({
      distancePx: COMPANION_YANK_EXIT_PX, yanked: true, liftHeightPx: 0
    });
    expect(taut).toBe(0);
    expect(entering).toBeLessThan(0);
    expect(slack).toBeLessThan(entering);
    expect(exit).toBeLessThan(slack);
    expect(exit).toBeGreaterThanOrEqual(-50);

    // reduced-motion では上膨らみを付けず、通常の撓みだけにする
    expect(computeCompanionLeashSagTarget({
      distancePx: 110, yanked: true, liftHeightPx: 12, reducedMotion: true
    })).toBe(0);
    expect(computeCompanionLeashSagTarget({
      distancePx: 42, yanked: true, reducedMotion: true
    })).toBeCloseTo(12.56, 5);

    // 中点のバネ: 上膨らみへ寄り、通常撓みへ戻ると一度行き過ぎてから収まる
    const sag = { offset: 0, velocity: 0 };
    for (let i = 0; i < 20; i += 1) stepCompanionLeashSag(sag, -40);
    expect(sag.offset).toBeLessThan(-35);
    expect(sag.offset).toBeGreaterThanOrEqual(-64);

    let overshotDown = false;
    for (let i = 0; i < 90; i += 1) {
      stepCompanionLeashSag(sag, 10);
      expect(sag.offset).toBeLessThanOrEqual(40);
      if (sag.offset > 15) overshotDown = true;
    }
    expect(overshotDown).toBe(true);
    expect(sag.offset).toBeCloseTo(10, 0);
    expect(Math.abs(sag.velocity)).toBeLessThan(0.1);
  });

  it('hides only the normal arms replaced by leash or dash arms', () => {
    const visible = { leftHidden: false, rightHidden: false };
    // お供なし・ダッシュなしは両腕とも通常表示。ダッシュ側だけ隠れる
    expect(computeNormalArmVisibility({ facing: 1, companionKind: 'none', dashDirection: 0 })).toEqual(visible);
    expect(computeNormalArmVisibility({ facing: 1, companionKind: 'none', dashDirection: 1 }))
      .toEqual({ leftHidden: false, rightHidden: true });
    expect(computeNormalArmVisibility({ facing: -1, companionKind: 'none', dashDirection: -1 }))
      .toEqual({ leftHidden: true, rightHidden: false });

    // 地上お供: リード側（進行方向の逆）を隠す。ダッシュが反対側なら通常腕は両方隠れ、
    // 同じ側なら反対の通常腕が残る
    expect(computeNormalArmVisibility({ facing: 1, companionKind: 'ground', dashDirection: 1 }))
      .toEqual({ leftHidden: true, rightHidden: true });
    expect(computeNormalArmVisibility({ facing: 1, companionKind: 'ground', dashDirection: -1 }))
      .toEqual({ leftHidden: true, rightHidden: false });
    expect(computeNormalArmVisibility({ facing: -1, companionKind: 'ground', dashDirection: -1 }))
      .toEqual({ leftHidden: true, rightHidden: true });
    expect(computeNormalArmVisibility({ facing: -1, companionKind: 'ground', dashDirection: 1 }))
      .toEqual({ leftHidden: false, rightHidden: true });

    // 浮遊お供はリード腕を出さないので、ダッシュ側だけ隠れる
    expect(computeNormalArmVisibility({ facing: 1, companionKind: 'flying', dashDirection: 1 }))
      .toEqual({ leftHidden: false, rightHidden: true });
    expect(computeNormalArmVisibility({ facing: 1, companionKind: 'flying', dashDirection: 0 })).toEqual(visible);

    // 方向判定: 目標方向を優先し、真上・真下は向きの側。ダッシュ終了後は0で通常表示に戻る
    expect(dashArmDirection({ state: 'coin_dash', x: 100, dashX: 220, facing: -1 })).toBe(1);
    expect(dashArmDirection({ state: 'coin_dash', x: 100, dashX: 20, facing: 1 })).toBe(-1);
    expect(dashArmDirection({ state: 'coin_dash', x: 100, dashX: 100, facing: -1 })).toBe(-1);
    expect(dashArmDirection({ state: 'idle', x: 100, dashX: 220, facing: 1 })).toBe(0);

    // 付け根は体中心ではなく肩（標準幅24なら中心から左右14px・足元から17px上）
    expect(computeDashArmRoot({ state: 'coin_dash', x: 100, y: 200, dashX: 220, facing: 1, bodyWidth: 24, enterProgress: 1 }))
      .toEqual({ x: 114, y: 183, direction: 1 });
    expect(computeDashArmRoot({ state: 'coin_dash', x: 100, y: 200, dashX: 20, facing: -1, bodyWidth: 24, enterProgress: 1 }))
      .toEqual({ x: 86, y: 183, direction: -1 });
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
    // パネルは手元分だけ表示し、履歴取得はしない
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

  it('counts only entry-time and live mentions in the badge, not history backfill', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    const live1 = { id: 'live1', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 10, content: 'やっほー', tags: [['p', myPk]] };
    localStorage.setItem(`mentions_last_viewed_at.${myPk}`, String(nowSec - 7200));
    const mentionsList = [live1];
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: mentionsList, map: new Map([[live1.id, live1]]) }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const badge = container.querySelector('.urouro-notif-badge');
    expect(badge.textContent).toBe('1');

    // 通知タブ側の履歴取得で古い未読が後から入ってもバッジは増えない
    for (const [id, ago] of [['hist1', 3600], ['hist2', 4000], ['hist3', 5000]]) {
      const ev = { id, pubkey: 'c'.repeat(64), kind: 1, created_at: nowSec - ago, content: '過去分', tags: [['p', myPk]] };
      mentionsList.push(ev);
      state.feeds.mentions.map.set(id, ev);
    }
    // 購読が生きている状態の resume（背景復帰相当）で再同期させる
    resumeUrouroView();
    expect(badge.textContent).toBe('1');

    // 入場後に受信した新着は数える
    const live2 = { id: 'live2', pubkey: 'b'.repeat(64), kind: 7, created_at: Math.floor(Date.now() / 1000), content: '🧸', tags: [['p', myPk]] };
    mentionsList.unshift(live2);
    state.feeds.mentions.map.set(live2.id, live2);
    resumeUrouroView();
    expect(badge.textContent).toBe('2');

    pauseUrouroView();
  });

  it('counts cold-start initial-batch mentions in the badge', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    localStorage.setItem(`mentions_last_viewed_at.${myPk}`, String(nowSec - 7200));
    // 冷起動直後: mentions の初期バッチはまだ届いていない
    const mentionsList = [];
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: mentionsList, map: new Map() }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const badge = container.querySelector('.urouro-notif-badge');
    expect(badge.hidden).toBe(true);

    // 初期バッチで入場前の未読（1時間前）が届く。手元分として数える
    const initial = { id: 'initial1', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 3600, content: 'やっほー', tags: [['p', myPk]] };
    mentionsList.push(initial);
    state.feeds.mentions.map.set(initial.id, initial);
    resumeUrouroView();
    expect(badge.textContent).toBe('1');

    pauseUrouroView();
  });

  it('shows hand-held mentions immediately without fetching history', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    // home 経由で手元にある直近分（自分の古い分含む）をそのまま出す
    const ownOld = { id: 'own-old', pubkey: myPk, kind: 7, created_at: nowSec - 3600, content: '🧸', tags: [['p', myPk]] };
    const other = { id: 'other-new', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 10, content: 'やっほー', tags: [['p', myPk]] };
    localStorage.setItem(`mentions_last_viewed_at.${myPk}`, String(nowSec - 7200));
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: [other, ownOld], map: new Map([[other.id, other], [ownOld.id, ownOld]]) }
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
    // 読み込み中表示なしで即一覧＋既読化
    const rows = panel.querySelectorAll('.urouro-notif-list .event');
    expect(rows.length).toBe(2);
    expect(rows[0].dataset.eventId).toBe('other-new');
    expect(rows[1].dataset.eventId).toBe('own-old');
    expect(panel.querySelector('.urouro-notif-empty')).toBeNull();
    // 履歴未取得の間は一覧の下に取得ボタンが出る（開いただけでは取得しない）
    expect(panel.querySelector('.urouro-notif-fetch-btn')?.textContent).toBe('過去の通知を取得');
    expect(mocks.setupSingleFeed).not.toHaveBeenCalled();
    expect(localStorage.getItem(`mentions_last_viewed_at.${myPk}`)).toBe(String(nowSec - 10));
    expect(container.querySelector('.urouro-notif-badge').hidden).toBe(true);

    pauseUrouroView();
    expect(panel.hidden).toBe(true);
  });

  it('fetches past notifications from the empty panel and keeps live subscription', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    localStorage.setItem(`mentions_last_viewed_at.${myPk}`, String(nowSec - 7200));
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
    expect(panel.querySelector('.urouro-notif-empty')?.textContent).toBe('通知はまだないよ');
    const fetchBtn = panel.querySelector('.urouro-notif-fetch-btn');
    expect(fetchBtn?.textContent).toBe('過去の通知を取得');
    // 開いただけでは履歴取得しない
    expect(mocks.setupSingleFeed).not.toHaveBeenCalled();

    fetchBtn.click();
    expect(mocks.setupSingleFeed).toHaveBeenCalledTimes(1);
    expect(mocks.setupSingleFeed.mock.calls[0][0]).toBe('mentions');
    // 通知タブと同じ優先度で取得する
    expect(mocks.setupSingleFeed.mock.calls[0][1].priority).toBe(true);
    expect(panel.querySelector('.urouro-notif-loading')?.textContent).toBe('読み込み中…');
    expect(panel.querySelector('.urouro-notif-fetch-btn')).toBeNull();
    // 過去分で点滅・ブラウザ通知が暴発しないよう抑制中
    expect(window.__mentionsInitialLoading).toBe(true);

    // 履歴が入って完了したら反映＋既読化＋抑制解除
    const past = { id: 'past1', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 3600, content: '昔の通知', tags: [['p', myPk]] };
    state.feeds.mentions.list.push(past);
    state.feeds.mentions.map.set(past.id, past);
    mocks.isFeedHistLoaded.mockReturnValue(true);
    const onHistFinalize = mocks.setupSingleFeed.mock.calls[0][1].onHistFinalize;
    onHistFinalize();
    const rows = panel.querySelectorAll('.urouro-notif-list .event');
    expect(rows.length).toBe(1);
    expect(rows[0].dataset.eventId).toBe('past1');
    expect(panel.querySelector('.urouro-notif-loading')).toBeNull();
    expect(panel.querySelector('.urouro-notif-fetch-btn')).toBeNull();
    expect(localStorage.getItem(`mentions_last_viewed_at.${myPk}`)).toBe(String(nowSec - 3600));
    expect(container.querySelector('.urouro-notif-badge').hidden).toBe(true);
    expect(window.__mentionsInitialLoading).toBe(false);
    // live 購読が生きていれば張り直さない
    expect(mocks.hasSubscriptionKey).toHaveBeenCalledWith(state, 'urouro_live');
    expect(mocks.subOnce.mock.calls.filter(([, key]) => key === 'urouro_live')).toHaveLength(1);

    pauseUrouroView();
  });

  it('shows fetch button below live-only notifications until history is loaded', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    localStorage.setItem(`mentions_last_viewed_at.${myPk}`, String(nowSec - 7200));
    const live = { id: 'live1', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 10, content: '新着', tags: [['p', myPk]] };
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: [live], map: new Map([[live.id, live]]) }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const panel = container.querySelector('.urouro-notif-panel');
    container.querySelector('.urouro-notif-btn').click();
    expect(panel.hidden).toBe(false);
    expect(panel.querySelectorAll('.urouro-notif-list .event').length).toBe(1);
    // live 分だけの間は一覧の下に取得ボタン（最後の要素）
    const listEl = panel.querySelector('.urouro-notif-list');
    const fetchBtn = panel.querySelector('.urouro-notif-fetch-btn');
    expect(fetchBtn?.textContent).toBe('過去の通知を取得');
    expect(listEl.lastElementChild).toBe(fetchBtn);
    expect(mocks.setupSingleFeed).not.toHaveBeenCalled();

    fetchBtn.click();
    expect(mocks.setupSingleFeed).toHaveBeenCalledTimes(1);
    expect(mocks.setupSingleFeed.mock.calls[0][1].priority).toBe(true);
    // 取得中は一覧を残したまま下に読み込み中表示
    expect(panel.querySelectorAll('.urouro-notif-list .event').length).toBe(1);
    expect(panel.querySelector('.urouro-notif-loading')?.textContent).toBe('読み込み中…');
    expect(panel.querySelector('.urouro-notif-fetch-btn')).toBeNull();

    // 履歴が入って取得済みになったらボタンは出ない
    const past = { id: 'past1', pubkey: 'c'.repeat(64), kind: 1, created_at: nowSec - 3600, content: '昔の通知', tags: [['p', myPk]] };
    state.feeds.mentions.list.push(past);
    state.feeds.mentions.map.set(past.id, past);
    mocks.isFeedHistLoaded.mockReturnValue(true);
    mocks.setupSingleFeed.mock.calls[0][1].onHistFinalize();
    const rows = panel.querySelectorAll('.urouro-notif-list .event');
    expect(rows.length).toBe(2);
    expect(rows[0].dataset.eventId).toBe('live1');
    expect(rows[1].dataset.eventId).toBe('past1');
    expect(panel.querySelector('.urouro-notif-loading')).toBeNull();
    expect(panel.querySelector('.urouro-notif-fetch-btn')).toBeNull();
    expect(container.querySelector('.urouro-notif-badge').hidden).toBe(true);

    pauseUrouroView();
  });

  it('does not show fetch button when notification history is already loaded', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    const ev = { id: 'n1', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 10, content: '通知', tags: [['p', myPk]] };
    const state = makeState({
      pubkey: myPk,
      feeds: {
        home: { follows: ['b'.repeat(64)] },
        mentions: { list: [ev], map: new Map([[ev.id, ev]]) }
      }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    mocks.isFeedHistLoaded.mockReturnValue(true);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const panel = container.querySelector('.urouro-notif-panel');
    container.querySelector('.urouro-notif-btn').click();
    expect(panel.querySelectorAll('.urouro-notif-list .event').length).toBe(1);
    expect(panel.querySelector('.urouro-notif-fetch-btn')).toBeNull();
    expect(mocks.setupSingleFeed).not.toHaveBeenCalled();

    pauseUrouroView();
  });

  it('resubscribes urouro live when it died during past notification fetch', () => {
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
    expect(mocks.subOnce.mock.calls.filter(([, key]) => key === 'urouro_live')).toHaveLength(1);

    container.querySelector('.urouro-notif-btn').click();
    const panel = container.querySelector('.urouro-notif-panel');
    panel.querySelector('.urouro-notif-fetch-btn').click();
    // 取得中に live が死んだ想定
    mocks.hasSubscriptionKey.mockReturnValue(false);
    mocks.setupSingleFeed.mock.calls[0][1].onHistFinalize();
    // 張り直しで urouro_live がもう1回張られる
    expect(mocks.subOnce.mock.calls.filter(([, key]) => key === 'urouro_live')).toHaveLength(2);
    // まだ空ならボタンが戻る
    expect(panel.querySelector('.urouro-notif-fetch-btn')).not.toBeNull();

    pauseUrouroView();
  });

  it('defers notification panel rendering until opened and clears DOM on pause', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const nowSec = Math.floor(Date.now() / 1000);
    const first = { id: 'n1', pubkey: 'b'.repeat(64), kind: 1, created_at: nowSec - 100, content: 'ひとつめ', tags: [['p', myPk]] };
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
    // 閉じている間は描画しない（新着が来ても同様）
    expect(panel.hidden).toBe(true);
    expect(panel.querySelectorAll('.urouro-notif-list .event').length).toBe(0);
    expect(mocks.renderEvent).not.toHaveBeenCalled();

    const second = { id: 'n2', pubkey: 'c'.repeat(64), kind: 1, created_at: nowSec - 10, content: 'ふたつめ', tags: [['p', myPk]] };
    state.feeds.mentions.list.unshift(second);
    state.feeds.mentions.map.set(second.id, second);
    window.dispatchEvent(new CustomEvent('nokakoi:followsUpdated'));
    expect(panel.querySelectorAll('.urouro-notif-list .event').length).toBe(0);
    expect(mocks.renderEvent).not.toHaveBeenCalled();

    // 開いた瞬間にまとめて描画される
    bell.click();
    expect(panel.hidden).toBe(false);
    const rows = panel.querySelectorAll('.urouro-notif-list .event');
    expect(rows.length).toBe(2);
    expect(rows[0].dataset.eventId).toBe('n2');
    const callsAfterOpen = mocks.renderEvent.mock.calls.length;
    expect(callsAfterOpen).toBeGreaterThan(0);

    // 閉じて開き直しても変化がなければ再描画しない
    bell.click();
    expect(panel.hidden).toBe(true);
    bell.click();
    expect(panel.hidden).toBe(false);
    expect(mocks.renderEvent.mock.calls.length).toBe(callsAfterOpen);

    // pause() で DOM が解放される
    pauseUrouroView();
    expect(panel.hidden).toBe(true);
    expect(panel.querySelectorAll('.urouro-notif-list .event').length).toBe(0);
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

  it('accumulates plaza posts into history overlay in newest-first order', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const nowSec = Math.floor(Date.now() / 1000);
    const onEvent = mocks.subOnce.mock.calls[0][3];
    const post = (id, at, content) => ({
      id, pubkey: 'b'.repeat(64), kind: 1, created_at: at, content, tags: []
    });
    onEvent(post('h1', nowSec - 30, 'ひとつめ'));
    onEvent(post('h2', nowSec - 3, 'ふたつめ'));
    // 重複と kind:7 は履歴に入らない
    onEvent(post('h2', nowSec - 3, 'ふたつめ'));
    onEvent({ id: 'r1', pubkey: 'b'.repeat(64), kind: 7, created_at: nowSec - 5, content: '🧸', tags: [] });

    const btn = container.querySelector('.urouro-history-btn');
    const panel = container.querySelector('.urouro-history-panel');
    expect(btn).toBeTruthy();
    expect(panel.hidden).toBe(true);

    btn.click();
    expect(panel.hidden).toBe(false);
    let rows = panel.querySelectorAll('.urouro-history-row');
    expect(rows.length).toBe(2);
    expect(rows[0].dataset.eventId).toBe('h2');
    expect(rows[1].dataset.eventId).toBe('h1');
    // 1行表示（名前: 本文）で、投稿者ごとの色が付く。枠・ヘッダーはない
    expect(rows[0].textContent).toContain(': ふたつめ');
    expect(rows[0].style.color).not.toBe('');
    expect(panel.querySelector('.urouro-history-header')).toBeNull();
    expect(panel.querySelector('.urouro-history-close')).toBeNull();

    // 開いている間に新着が来たら先頭に追従する
    onEvent(post('h3', nowSec, 'みっつめ'));
    rows = panel.querySelectorAll('.urouro-history-row');
    expect(rows.length).toBe(3);
    expect(rows[0].dataset.eventId).toBe('h3');

    // 通知パネルと履歴オーバーレイは開いたまま共存する
    const notifBtn = container.querySelector('.urouro-notif-btn');
    const notifPanel = container.querySelector('.urouro-notif-panel');
    notifBtn.click();
    expect(panel.hidden).toBe(false);
    expect(notifPanel.hidden).toBe(false);
    btn.click();
    expect(panel.hidden).toBe(true);
    expect(notifPanel.hidden).toBe(false);
    btn.click();
    expect(panel.hidden).toBe(false);
    expect(notifPanel.hidden).toBe(false);
    notifBtn.click();
    expect(notifPanel.hidden).toBe(true);

    // トグル再押しと Esc で閉じる
    btn.click();
    expect(panel.hidden).toBe(true);
    btn.click();
    expect(panel.hidden).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(panel.hidden).toBe(true);

    // 余白（一覧の空き部分）クリックでは閉じない。投稿自体のクリックでも閉じない
    btn.click();
    expect(panel.hidden).toBe(false);
    panel.querySelector('.urouro-history-row').click();
    expect(mocks.showEventModal).toHaveBeenCalledWith(
      expect.objectContaining({ id: 'h3' }), state, expect.anything(),
      expect.any(Function), expect.any(Function), expect.any(Function),
      expect.anything(), sm
    );
    expect(panel.hidden).toBe(false);
    panel.querySelector('.urouro-history-list').click();
    expect(panel.hidden).toBe(false);
    // 上半分の空き（広場の空きスペース）クリックで閉じる
    container.querySelector('.urouro-stage').click();
    expect(panel.hidden).toBe(true);

    // タブを離れて戻っても履歴は保持される
    pauseUrouroView();
    resumeUrouroView();
    btn.click();
    rows = panel.querySelectorAll('.urouro-history-row');
    expect(rows.length).toBe(3);
    expect(rows[0].dataset.eventId).toBe('h3');

    pauseUrouroView();
    expect(panel.hidden).toBe(true);
  });

  it('shows empty history message and keeps button next to compose when bell is hidden', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const btn = container.querySelector('.urouro-history-btn');
    const panel = container.querySelector('.urouro-history-panel');
    // 未ログインでは通知ベルが出ない。履歴ボタンは投稿ボタンの左のまま動かない
    expect(container.querySelector('.urouro-notif-btn').hidden).toBe(true);
    expect(btn.classList.contains('is-raised')).toBe(false);

    btn.click();
    expect(panel.hidden).toBe(false);
    expect(panel.querySelector('.urouro-history-empty')?.textContent).toBe('まだ投稿がないよ');

    // 閉じる×はなく、トグル再押しで閉じる
    expect(panel.querySelector('.urouro-history-close')).toBeNull();
    btn.click();
    expect(panel.hidden).toBe(true);

    pauseUrouroView();
  });

  it('aligns plaza icons in the top row with level and uro below them', () => {
    const css = readFileSync(
      join(process.cwd(), 'src/styles/features/urouro.css'),
      'utf8'
    );
    const declaration = (selector, property) => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const block = css.match(new RegExp(`${escaped} \\{([^}]*)\\}`))?.[1] || '';
      return block.match(new RegExp(`${property}:\\s*([^;]+);`))?.[1];
    };

    // もちもの・ジュークボックス・読み上げ・看板・通知は上部アイコン行に揃える
    for (const selector of [
      '.urouro-sign-btn',
      '.urouro-bag-btn',
      '.urouro-jukebox-btn',
      '.urouro-speech-btn',
      '.urouro-notif-btn'
    ]) {
      expect(declaration(selector, 'top')).toBe('8px');
    }
    // 左上にもちもの・ジュークボックス・停止ボタン、右上に読み上げ・看板（お知らせ）・通知、履歴ボタンは投稿の左へ配置
    expect(declaration('.urouro-bag-btn', 'left')).toBe('10px');
    expect(declaration('.urouro-jukebox-btn', 'left')).toBe('60px');
    expect(declaration('.urouro-jukebox-stop-btn', 'left')).toBe('110px');
    expect(declaration('.urouro-speech-btn', 'right')).toBe('110px');
    expect(declaration('.urouro-sign-btn', 'right')).toBe('60px');
    expect(declaration('.urouro-sign-btn', 'left')).toBeUndefined();
    expect(declaration('.urouro-notif-btn', 'right')).toBe('10px');
    expect(declaration('.urouro-history-btn', 'position')).toBe('fixed');
    expect(declaration('.urouro-history-btn', 'right')).toBe('max(85px, calc(50vw - 345px))');
    expect(declaration('.urouro-history-btn', 'width')).toBe('44px');
    expect(declaration('.urouro-history-btn', 'height')).toBe('44px');
    expect(declaration('.urouro-action-btn', 'width')).toBe('48px');
    expect(declaration('.urouro-action-btn', 'height')).toBe('48px');
    expect(declaration('.urouro-compose-btn', 'width')).toBe('48px');
    expect(declaration('.urouro-compose-btn', 'height')).toBe('48px');
    expect(declaration('.urouro-bottom-left', 'position')).toBe('fixed');
    expect(declaration('.urouro-bottom-left', 'left')).toBe('max(27px, calc(50vw - 403px))');
    expect(declaration('.urouro-compose-btn', 'right')).toBe('max(27px, calc(50vw - 403px))');
    // 上部ボタンは白背景統一・線色のみほんのり差別化、履歴は黒半透明・白アイコン
    expect(declaration('.urouro-bag-btn', 'background')).toBe('rgba(255, 255, 255, 0.92)');
    expect(declaration('.urouro-jukebox-btn', 'background')).toBe('rgba(255, 255, 255, 0.92)');
    expect(declaration('.urouro-sign-btn', 'background')).toBe('rgba(255, 255, 255, 0.92)');
    expect(declaration('.urouro-notif-btn', 'background')).toBe('rgba(255, 255, 255, 0.92)');
    expect(declaration('.urouro-speech-btn', 'background')).toBe('rgba(255, 255, 255, 0.92)');
    expect(declaration('.urouro-bag-btn', 'color')).toBe('#2f6f5e');
    expect(declaration('.urouro-jukebox-btn', 'color')).toBe('#5b4b8a');
    expect(declaration('.urouro-sign-btn', 'color')).toBe('#7c5836');
    expect(declaration('.urouro-notif-btn', 'color')).toBe('#9a6714');
    expect(declaration('.urouro-history-btn', 'background')).toBe('rgba(0, 0, 0, 0.45)');
    expect(declaration('.urouro-history-btn.is-active', 'background')).toBe('rgba(0, 0, 0, 0.45)');
    expect(declaration('.urouro-history-panel', 'background')).toBe('rgba(0, 0, 0, 0.45)');
    expect(declaration('.urouro-history-btn', 'color')).toBe('#ffffff');
    // パネルはボタンの下あたり（もちもの・ジュークボックスは左、看板・通知は右）
    expect(declaration('.urouro-item-box', 'left')).toBe('10px');
    expect(declaration('.urouro-item-box', 'top')).toBe('54px');
    expect(declaration('.urouro-jukebox-panel', 'left')).toBe('10px');
    expect(declaration('.urouro-jukebox-panel', 'top')).toBe('54px');
    expect(declaration('.urouro-sign-panel', 'right')).toBe('10px');
    expect(declaration('.urouro-sign-panel', 'left')).toBeUndefined();
    expect(declaration('.urouro-sign-panel', 'top')).toBe('54px');
    expect(declaration('.urouro-notif-panel', 'right')).toBe('10px');
    // Lv・ウーロはアイコン行の下（右上）
    expect(declaration('.urouro-plaza-balance', 'top')).toBe('56px');
    expect(declaration('.urouro-plaza-balance', 'bottom')).toBeUndefined();
    expect(declaration('.urouro-plaza-balance', 'right')).toBe('14px');
    // 残高（z2） < 履歴オーバーレイ（z3） < うろずもう（z4） < パネル類5種（z5）
    const balanceZ = Number(declaration('.urouro-plaza-balance', 'z-index'));
    const historyZ = Number(declaration('.urouro-history-panel', 'z-index'));
    expect(balanceZ).toBeLessThan(historyZ);
    for (const panelSel of [
      '.urouro-item-box',
      '.urouro-notif-panel',
      '.urouro-seasonal-guide',
      '.urouro-jukebox-panel',
      '.urouro-sign-panel'
    ]) {
      expect(historyZ).toBeLessThan(Number(declaration(panelSel, 'z-index')));
    }
    // うろずもう（z4）は履歴オーバーレイ（z3）より上、
    // パネル類（z5）・上部ボタン（z6）より一段下
    const sumoZ = Number(declaration('.urouro-sumo-panel', 'z-index'));
    expect(historyZ).toBeLessThan(sumoZ);
    for (const panelSel of [
      '.urouro-item-box',
      '.urouro-notif-panel',
      '.urouro-seasonal-guide',
      '.urouro-jukebox-panel',
      '.urouro-sign-panel'
    ]) {
      expect(sumoZ).toBeLessThan(Number(declaration(panelSel, 'z-index')));
    }
    for (const btnSel of [
      '.urouro-bag-btn',
      '.urouro-jukebox-btn',
      '.urouro-sign-btn',
      '.urouro-notif-btn'
    ]) {
      expect(sumoZ).toBeLessThan(Number(declaration(btnSel, 'z-index')));
    }
    // 履歴オーバーレイは既定で下半分、上端ドラッグで高さ変更。
    // 最大でもアイコン行・曲名表示・残高行（上96px）に被らない
    expect(declaration('.urouro-history-panel', 'height')).toBe('calc(50% - 74px)');
    expect(declaration('.urouro-history-panel', 'min-height')).toBe('96px');
    expect(declaration('.urouro-history-panel', 'max-height')).toBe('calc(100% - 74px - 96px)');
    expect(declaration('.urouro-history-panel', 'bottom')).toBe('74px');
    expect(declaration('.urouro-history-handle', 'cursor')).toBe('ns-resize');
    expect(declaration('.urouro-history-handle', 'touch-action')).toBe('none');
    // 通知パネルも他のパネルと共通で、ボタン列のすぐ下54pxから
    // （開いている間はレベル・残高表示に被るが、一時的なパネルなので許容）
    expect(declaration('.urouro-notif-panel', 'top')).toBe('54px');
    // 通知パネル内はライト固定。引用・リアクション対象などのカード配色と
    // アクセントが漏れるとダークテーマで黒地に暗い文字になる
    for (const property of [
      '--text', '--muted', '--border', '--panel', '--bg', '--accent',
      '--reply-bg', '--reply-border', '--reaction-bg', '--reaction-border',
      '--repost-bg', '--repost-border', '--quote-bg', '--quote-border',
      '--channel-bg', '--channel-border'
    ]) {
      expect(declaration('.urouro-notif-panel', property)).toBeDefined();
    }
    expect(declaration('.urouro-notif-panel', '--quote-bg'))
      .toBe('rgba(107, 76, 154, 0.05)');
    expect(declaration('.urouro-notif-panel', '--reaction-bg'))
      .toBe('rgba(196, 91, 40, 0.05)');
    // 読み上げ設定パネルとスライダーのバーはライトテーマ固定（--accent はカラーテーマを引き継ぐ）
    expect(declaration('.urouro-speech-panel', 'color-scheme')).toBe('light');
    expect(declaration('.urouro-speech-panel', '--border')).toBe('#e2e8f0');
    expect(declaration('.urouro-speech-panel', '--bg-base')).toBe('#ffffff');
    expect(declaration('.urouro-speech-panel', '--accent')).toBeUndefined();
    expect(declaration('.urouro-speech-panel input[type="range"].urouro-speech-range', 'background'))
      .toBe('#e2e8f0');
    expect(declaration('.urouro-speech-panel input[type="range"].urouro-speech-range', 'color-scheme'))
      .toBe('light');
    expect(declaration('.urouro-speech-panel input[type="range"].urouro-speech-range', 'accent-color'))
      .toBe('var(--accent)');
    expect(declaration('.urouro-history-panel', 'border-radius')).toBe('14px');
    // PC全画面でも上部ボタン・パネル・履歴は最大幅860pxの枠に揃える
    expect(declaration('.urouro-shell.urouro-fullscreen', '--urouro-plaza-edge'))
      .toBe('max(0px, calc(50vw - 430px))');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-bag-btn', 'left'))
      .toBe('calc(var(--urouro-plaza-edge) + 10px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-jukebox-btn', 'left'))
      .toBe('calc(var(--urouro-plaza-edge) + 60px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-jukebox-stop-btn', 'left'))
      .toBe('calc(var(--urouro-plaza-edge) + 110px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-item-box', 'left'))
      .toBe('calc(var(--urouro-plaza-edge) + 10px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-sign-btn', 'right'))
      .toBe('calc(var(--urouro-plaza-edge) + 60px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-notif-btn', 'right'))
      .toBe('calc(var(--urouro-plaza-edge) + 10px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-bottom-left', 'left'))
      .toBe('calc(var(--urouro-plaza-edge) + 10px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-compose-btn', 'right'))
      .toBe('calc(var(--urouro-plaza-edge) + 10px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-plaza-balance', 'right'))
      .toBe('calc(var(--urouro-plaza-edge) + 14px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-jukebox-panel', 'left'))
      .toBe('calc(var(--urouro-plaza-edge) + 10px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-sign-panel', 'right'))
      .toBe('calc(var(--urouro-plaza-edge) + 10px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-notif-panel', 'right'))
      .toBe('calc(var(--urouro-plaza-edge) + 10px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-history-panel', 'left'))
      .toBe('var(--urouro-plaza-edge)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-history-panel', 'right'))
      .toBe('var(--urouro-plaza-edge)');
    // ツールバー（ホーム／リレー切替・人数・全画面ボタン）も同じ枠内
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-toolbar', 'padding-left'))
      .toBe('calc(var(--urouro-plaza-edge) + 14px)');
    expect(declaration('.urouro-shell.urouro-fullscreen .urouro-toolbar', 'padding-right'))
      .toBe('calc(var(--urouro-plaza-edge) + 14px)');
    // 全画面切替で上部ボタンが滑らない（全体の button transition:all を打ち消す）
    for (const sel of ['.urouro-bag-btn', '.urouro-jukebox-btn', '.urouro-jukebox-stop-btn', '.urouro-sign-btn', '.urouro-notif-btn']) {
      expect(declaration(sel, 'transition')).toBe('none');
    }
  });

it('resizes history overlay by dragging its top handle within min/max', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const stage = container.querySelector('.urouro-stage');
    Object.defineProperty(stage, 'clientHeight', { value: 600, configurable: true });
    const panel = container.querySelector('.urouro-history-panel');
    const handle = panel.querySelector('.urouro-history-handle');
    expect(handle).toBeTruthy();
    container.querySelector('.urouro-history-btn').click();
    expect(panel.hidden).toBe(false);

    const pointer = (type, clientY) => {
      const e = new Event(type, { bubbles: true, cancelable: true });
      e.clientY = clientY;
      e.pointerId = 1;
      handle.dispatchEvent(e);
    };

    // 既定は下半分（600/2-74=226）。上へ100pxドラッグで326px
    pointer('pointerdown', 300);
    pointer('pointermove', 200);
    expect(panel.style.height).toBe('326px');
    expect(panel.hidden).toBe(false);
    // 上げすぎてもアイコン行・曲名表示に被らない最大（600-74-96=430）で止まる
    pointer('pointermove', -1000);
    expect(panel.style.height).toBe('430px');
    pointer('pointerup', -1000);
    expect(localStorage.getItem('urouro-history-height')).toBe('430');
    expect(panel.hidden).toBe(false);

    // 下げすぎても最小96pxで止まる
    pointer('pointerdown', 100);
    pointer('pointermove', 1000);
    expect(panel.style.height).toBe('96px');
    pointer('pointerup', 1000);
    expect(localStorage.getItem('urouro-history-height')).toBe('96');
    // ハンドルのクリックでは閉じない（地面扱いの余白ではない）
    handle.click();
    expect(panel.hidden).toBe(false);

    pauseUrouroView();
  });

  it('shows a small note only while the stage is too short for drops', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const controller = _getUrouroControllerForTest();
    const stage = container.querySelector('.urouro-stage');
    const note = container.querySelector('.urouro-small-stage-note');
    let stageHeight = 300;
    Object.defineProperty(stage, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        width: 800,
        height: stageHeight,
        top: 0,
        left: 0,
        right: 800,
        bottom: stageHeight
      })
    });
    controller.isFullscreen = true;

    controller._measureStage();
    expect(controller.engine.height).toBe(300);
    expect(controller.engine.isDropPaused()).toBe(true);
    expect(note.hidden).toBe(false);
    expect(note.textContent).toBe('広場が小さい間はアイテムは落ちてこないよ');

    stageHeight = 500;
    controller._measureStage();
    expect(controller.engine.height).toBe(500);
    expect(controller.engine.isDropPaused()).toBe(false);
    expect(note.hidden).toBe(true);

    const ja = JSON.parse(readFileSync(join(process.cwd(), 'public/i18n/ja.json'), 'utf8'));
    const en = JSON.parse(readFileSync(join(process.cwd(), 'public/i18n/en.json'), 'utf8'));
    expect(ja['urouro.smallStageDropsPaused']).toBe('広場が小さい間はアイテムは落ちてこないよ');
    expect(en['urouro.smallStageDropsPaused']).toBe("Items won't drop while the plaza is this small");

    const css = readFileSync(join(process.cwd(), 'src/styles/features/urouro.css'), 'utf8');
    const noteBlock = css.match(/\.urouro-small-stage-note \{([^}]*)\}/)?.[1] || '';
    expect(noteBlock).toContain('pointer-events: none;');
    expect(css).toContain('.urouro-small-stage-note[hidden]');

    pauseUrouroView();
  });

  it('caps plaza history at 50 posts', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const nowSec = Math.floor(Date.now() / 1000);
    const onEvent = mocks.subOnce.mock.calls[0][3];
    for (let i = 0; i < 55; i += 1) {
      onEvent({
        id: `cap${i}`,
        pubkey: 'b'.repeat(64),
        kind: 1,
        created_at: nowSec - 89 + i,
        content: `投稿${i}`,
        tags: []
      });
    }

    container.querySelector('.urouro-history-btn').click();
    const rows = container.querySelectorAll('.urouro-history-row');
    expect(rows.length).toBe(50);
    expect(rows[0].dataset.eventId).toBe('cap54');
    expect(rows[49].dataset.eventId).toBe('cap5');

    pauseUrouroView();
  });

  it('treats history overlay margin as plaza empty space for cancel', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const stage = container.querySelector('.urouro-stage');
    const panel = container.querySelector('.urouro-history-panel');
    const itemBox = container.querySelector('.urouro-item-box');
    const highfiveBtn = container.querySelector('.urouro-highfive-item');
    expect(stage).toBeTruthy();
    expect(highfiveBtn).toBeTruthy();

    // 履歴を開いたままハイタッチ対象選択に入れる（相手選択はオーバーレイより上）
    container.querySelector('.urouro-history-btn').click();
    expect(panel.hidden).toBe(false);
    highfiveBtn.click();
    expect(stage.classList.contains('is-highfive-targeting')).toBe(true);
    expect(panel.hidden).toBe(false);

    // オーバーレイ余白クリックは空きスペース扱いで選択をキャンセルするが、
    // 履歴自体は閉じない
    panel.querySelector('.urouro-history-list').click();
    expect(stage.classList.contains('is-highfive-targeting')).toBe(false);
    expect(panel.hidden).toBe(false);

    // もちものパネル等が開いていても、オーバーレイ余白でそちらは閉じる。
    // 履歴自体は開いたまま
    container.querySelector('.urouro-bag-btn').click();
    expect(itemBox.hidden).toBe(false);
    panel.click();
    expect(panel.hidden).toBe(false);
    expect(itemBox.hidden).toBe(true);

    // ハイタッチ対象選択中の空きクリックは選択キャンセルだけで履歴は閉じない。
    // 選択中でなければ上半分の空きクリックで履歴が閉じる
    highfiveBtn.click();
    expect(stage.classList.contains('is-highfive-targeting')).toBe(true);
    stage.click();
    expect(stage.classList.contains('is-highfive-targeting')).toBe(false);
    expect(panel.hidden).toBe(false);
    stage.click();
    expect(panel.hidden).toBe(true);

    pauseUrouroView();
  });

  it('links to easy compose next to the song gallery in the jukebox panel', () => {
    const view = readFileSync(
      join(process.cwd(), 'js/features/urouro/urouro-view.js'),
      'utf8'
    );
    const ja = JSON.parse(readFileSync(join(process.cwd(), 'public/i18n/ja.json'), 'utf8'));
    const en = JSON.parse(readFileSync(join(process.cwd(), 'public/i18n/en.json'), 'utf8'));
    expect(view).toContain('https://nokakoi.com/docs/sfx/studio/?mode=beginner');
    expect(view).toContain("tr('urouro.jukebox.easyCompose')");
    expect(ja['urouro.jukebox.easyCompose']).toBe('かんたん作曲');
    expect(en['urouro.jukebox.easyCompose']).toBe('Easy compose');
  });

  it('has a description for every achievement in both dictionaries', () => {
    const view = readFileSync(
      join(process.cwd(), 'js/features/urouro/urouro-view.js'),
      'utf8'
    );
    const ja = JSON.parse(readFileSync(join(process.cwd(), 'public/i18n/ja.json'), 'utf8'));
    const en = JSON.parse(readFileSync(join(process.cwd(), 'public/i18n/en.json'), 'utf8'));
    const catalog = view.split('const UROURO_ACHIEVEMENTS = [')[1].split('];')[0];
    const ids = [...catalog.matchAll(/\{ id: '([a-z0-9-]+)'/g)].map(m => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(ja[`urouro.ach.${id}.desc`], `ja ${id}`).toBeTruthy();
      expect(en[`urouro.ach.${id}.desc`], `en ${id}`).toBeTruthy();
      expect(view, `fallback ${id}`).toContain(`'urouro.ach.${id}.desc':`);
    }
  });

  it('shows the song author next to the title under the jukebox button', () => {
    const authorPk = 'c'.repeat(64);
    const requesterPk = 'd'.repeat(64);
    const state = makeState({
      profiles: new Map([
        [authorPk, { display_name: 'べたみゅ', loaded: true }],
        [requesterPk, { display_name: 'たけし', loaded: true }]
      ])
    });
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(makeSettingsManager());
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, makeSettingsManager());
    resumeUrouroView();
    const controller = _getUrouroControllerForTest();
    const label = container.querySelector('.urouro-jukebox-now-label');

    controller._jukeboxCurrent = {
      naddr: 'naddr1test', title: 'ツリーに天使を飾る夜',
      author: authorPk, by: requesterPk
    };
    controller._syncJukeboxUi();
    expect(label.textContent).toBe('♪ ツリーに天使を飾る夜 by べたみゅ\nたけしのリクエスト');

    // 作者＝リクエスト者でもリクエスト名は常に出す
    controller._jukeboxCurrent = {
      naddr: 'naddr1test', title: 'ツリーに天使を飾る夜',
      author: authorPk, by: authorPk
    };
    controller._syncJukeboxUi();
    expect(label.textContent).toBe('♪ ツリーに天使を飾る夜 by べたみゅ\nべたみゅのリクエスト');

    // 作者名が取れなければ省略する（npub短縮形は出さない）
    controller._jukeboxCurrent = {
      naddr: 'naddr1test', title: 'ツリーに天使を飾る夜',
      author: 'e'.repeat(64), by: requesterPk
    };
    controller._syncJukeboxUi();
    expect(label.textContent).toBe('♪ ツリーに天使を飾る夜\nたけしのリクエスト');

    pauseUrouroView();
  });

  it('unlocks tutorial achievements and lists them before harder ones', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    // 既にリクエストしたことがある人は履歴から遡って解除される
    localStorage.setItem('urouro-jukebox', JSON.stringify({
      mode: 'others',
      history: [{ naddr: 'naddr1test', title: '曲', at: 1, by: myPk }],
      saved: []
    }));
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

    container.querySelector('.urouro-sign-btn').click();
    container.querySelector('.urouro-history-btn').click();
    container.querySelector('.urouro-notif-btn').click();
    container.querySelector('.urouro-jukebox-btn').click();
    const easyCompose = container.querySelector('.urouro-jukebox-easy-compose');
    easyCompose.addEventListener('click', (e) => e.preventDefault());
    easyCompose.click();

    const ach = JSON.parse(localStorage.getItem(`urouro-achievements:${myPk}`));
    for (const id of ['sign-read', 'history-open', 'notif-open', 'jukebox-request', 'easy-compose']) {
      expect(ach.unlocked[id]).toBeTruthy();
    }
    expect(ach.counters).toMatchObject({
      signReads: 1, historyOpens: 1, notifOpens: 1, easyComposeClicks: 1
    });

    // 実績帳: もちものボタン→実績タブ。チュートリアル系が先、条件秘密・隠しは後ろ（隠しは未達成で出ない）
    container.querySelector('.urouro-bag-btn').click();
    container.querySelector('.urouro-item-box-tab[data-mode="achievements"]').click();
    const titles = [];
    for (let pg = 0; pg < 10; pg++) {
      titles.push(...[...container.querySelectorAll('.urouro-ach-title')].map(el => el.textContent));
      const nextBtn = container.querySelectorAll('.urouro-item-pager .urouro-shop-pager-btn')[1];
      if (!nextBtn || nextBtn.disabled) break;
      nextBtn.click();
    }
    expect(titles.slice(0, 11)).toEqual([
      '看板を読んだ', '広場の履歴を開いた', '通知パネルを開いた',
      '広場からこんにちは', '広場からリアクション',
      'はじめてのリクエスト', 'かんたん作曲を開いた', 'チャンネルで一言',
      'バッジを掲げて', 'ぎゅっとハグ', '魚でぺちん'
    ]);
    expect(titles.slice(-3)).toEqual([
      '雨宿り', 'ダンスの輪', 'お供ドロップ率アップを体験した'
    ]);
    expect(titles).not.toContain('ウーロ長者');
    // 初詣（正月のおみくじ）を足して表示実績は35件（隠し4件は未達成で出ない）。
    // 消費系は段階公開: 常連（100）未達成なので太っ腹・大盤振る舞いは出ず、分母は33
    expect(titles).toContain('初詣');
    expect(titles).toContain('はじめてのシャワー');
    expect(titles).toContain('シャワーコレクター');
    expect(titles).toContain('お店の常連');
    expect(titles).not.toContain('太っ腹');
    expect(titles).not.toContain('大盤振る舞い');
    expect(titles).not.toContain('ウーロ大長者');
    expect(titles).not.toContain('ウーロ王');
    expect(container.querySelector('.urouro-item-box-title').textContent)
      .toContain('5 / 40');

    pauseUrouroView();
  });

  it('unlocks the new coin, spending and counter achievements retroactively', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._performAction = vi.fn();

    const ach = view._ensureAchievements();
    Object.assign(ach.counters, {
      pickups: 50, plazaReacts: 30, channelReacts: 20, shootingStars: 10,
      fireworks: 4, bonfires: 3, crackers: 3, anchorDashes: 50, coinEventPlays: 1
    });
    // 残高600・累計消費1000
    view._equipment.uro = { earned: 1600, spent: 1000 };
    // 過去月だけでも月間100まいに届いていれば解除される（月替わりで戻らない）
    const bucketOf = (iso) => Math.floor(Date.parse(iso) / (30 * 60 * 1000));
    const nov = bucketOf('2026-11-15T00:00:00+09:00');
    view._equipment.coinEvents = { results: { [`coin-${nov}`]: 60, [`coin-${nov + 1}`]: 40 } };
    view._equipment.coinPractice = {
      '2026-12-19': { best: 10, total: 40 },
      '2026-12-20': { best: 40, total: 40 },
      '2026-12-21': { best: 3, total: 40 }
    };

    view._checkAchievements();
    for (const id of [
      'coin-first', 'coin-month-100', 'practice-perfect', 'practice-streak-3',
      'anchor-50', 'spent-100', 'spent-500', 'spent-1000', 'uro-500',
      'pickups-50', 'reacts-50', 'stars-10', 'festive-10'
    ]) {
      expect(ach.unlocked[id], id).toBeTruthy();
    }
    // 残高600では最上位はまだ開かない
    expect(ach.unlocked['uro-1000']).toBeFalsy();
    // 隠し実績は解除されると一覧に出る
    container.querySelector('.urouro-bag-btn').click();
    container.querySelector('.urouro-item-box-tab[data-mode="achievements"]').click();
    const titles = [];
    for (let pg = 0; pg < 10; pg++) {
      titles.push(...[...container.querySelectorAll('.urouro-ach-title')].map(el => el.textContent));
      const nextBtn = container.querySelectorAll('.urouro-item-pager .urouro-shop-pager-btn')[1];
      if (!nextBtn || nextBtn.disabled) break;
      nextBtn.click();
    }
    expect(titles).toContain('ウーロ大長者');
    expect(titles).not.toContain('ウーロ王');
    expect(titles).toContain('シャワーコレクター');
    // 消費1000で一気に達成した分は段階公開でも全部見える
    expect(titles).toContain('お店の常連');
    expect(titles).toContain('太っ腹');
    expect(titles).toContain('大盤振る舞い');

    pauseUrouroView();
  });

  it('reveals spending achievements in stages as the previous tier unlocks', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._performAction = vi.fn();
    const ach = view._ensureAchievements();

    container.querySelector('.urouro-bag-btn').click();
    container.querySelector('.urouro-item-box-tab[data-mode="achievements"]').click();
    const titles = () => {
      const all = [];
      for (let pg = 0; pg < 10; pg++) {
        all.push(...[...container.querySelectorAll('.urouro-ach-title')].map(el => el.textContent));
        const nextBtn = container.querySelectorAll('.urouro-item-pager .urouro-shop-pager-btn')[1];
        if (!nextBtn || nextBtn.disabled) break;
        nextBtn.click();
      }
      view._itemBoxPageIndex = 1; view._renderItemBox();
      return all;
    };
    const titleText = () =>
      container.querySelector('.urouro-item-box-title').textContent;

    // 消費50: 常連だけ見えて、太っ腹・大盤振る舞いは出ない（分母33）
    view._equipment.uro = { earned: 50, spent: 50 };
    view._checkAchievements({ silent: true });
    view._renderItemBox();
    expect(ach.unlocked['spent-100']).toBeFalsy();
    expect(titles()).toContain('お店の常連');
    expect(titles()).not.toContain('太っ腹');
    expect(titles()).not.toContain('大盤振る舞い');
    expect(titleText()).toContain('/ 40');

    // 消費150: 常連が解除され、太っ腹が出る（大盤振る舞いはまだ。分母34）
    view._equipment.uro = { earned: 150, spent: 150 };
    view._checkAchievements({ silent: true });
    view._renderItemBox();
    expect(ach.unlocked['spent-100']).toBeTruthy();
    expect(ach.unlocked['spent-500']).toBeFalsy();
    expect(titles()).toContain('太っ腹');
    expect(titles()).not.toContain('大盤振る舞い');
    expect(titleText()).toContain('/ 41');

    // 消費600: 太っ腹が解除され、大盤振る舞いが出る（分母35）
    view._equipment.uro = { earned: 600, spent: 600 };
    view._checkAchievements({ silent: true });
    view._renderItemBox();
    expect(ach.unlocked['spent-500']).toBeTruthy();
    expect(ach.unlocked['spent-1000']).toBeFalsy();
    expect(titles()).toContain('大盤振る舞い');
    expect(titleText()).toContain('/ 42');

    // 消費1200: 3件とも解除済みで全部見える
    view._equipment.uro = { earned: 1200, spent: 1200 };
    view._checkAchievements({ silent: true });
    view._renderItemBox();
    for (const id of ['spent-100', 'spent-500', 'spent-1000']) {
      expect(ach.unlocked[id], id).toBeTruthy();
    }
    expect(titles()).toContain('お店の常連');
    expect(titles()).toContain('太っ腹');
    expect(titles()).toContain('大盤振る舞い');

    pauseUrouroView();
  });

  it('unlocks sumo achievements, grants reward hats, pages and sorts achievements', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._performAction = vi.fn();
    const ach = view._ensureAchievements();
    Object.assign(ach.counters, {
      sumoPlays: 3, sumoNpcWins: 5, sumoMaxStage: 5, sumoClears: 1,
      sumoIntrudeWins: 1, sumoBestStreak: 3,
      sumoKimariteThrow: 1, sumoKimariteOshidashi: 1, sumoKimariteSukashi: 1
    });
    view._checkAchievements({ silent: true });
    for (const id of ['sumo-debut','sumo-first-win','sumo-makuuchi','sumo-yokozuna-challenge','sumo-yokozuna-win','sumo-intruder','sumo-champion','sumo-kimarite']) {
      expect(ach.unlocked[id], id).toBeTruthy();
    }
    expect(view._equipment.owned).toEqual(expect.arrayContaining(['sumo-hachimaki','sumo-eboshi','sumo-tsuna']));
    container.querySelector('.urouro-bag-btn').click();
    container.querySelector('.urouro-item-box-tab[data-mode="achievements"]').click();
    // 1ページ目はまとめ（実績一覧は出ない）
    expect(container.querySelectorAll('.urouro-ach-title')).toHaveLength(0);
    expect(container.querySelector('.urouro-item-page-label').textContent).toContain('まとめ');
    const sortBtn = container.querySelector('.urouro-zukan-sort-btn');
    expect(sortBtn.textContent).toBe('システム順');
    sortBtn.click();
    expect(sortBtn.textContent).toBe('未取得を上');
    expect(localStorage.getItem('urouro-ach-sort')).toBe('lockedFirst');
    const titles = [...container.querySelectorAll('.urouro-ach-title')].map(el => el.textContent);
    // 一覧は件数で区切らず1ページに全部（まとめ＋一覧の2ページだけ）
    expect(titles.length).toBeGreaterThan(12);
    expect(container.querySelector('.urouro-item-page-label').textContent).toContain('2 / 2');
    expect(container.querySelector('.urouro-ach-row').classList.contains('is-locked')).toBe(true);
    pauseUrouroView();
  });

  it('pays the plaza post bonus once per day and shows the reward toast', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._performAction = vi.fn();

    const today = jstDateKey(Date.now());
    view._onPlazaPublished({ detail: {} });
    expect(view._equipment.uro.earned).toBe(5);
    expect(view._equipment.plazaPostReward[today]).toBe(5);
    expect(view.rewardToastEl.hidden).toBe(false);
    expect(view.rewardToastEl.textContent).toContain('+5ウーロ');
    expect(view.rewardToastEl.textContent).toContain('広場投稿ボーナス');
    // 報酬系は即時公開に回る
    expect(view._equipmentPublishDirty).toBe(true);
    expect(view._equipmentPublishTimer).not.toBeNull();

    // 同日の2回目の投稿では払わない
    view._onPlazaPublished({ detail: {} });
    expect(view._equipment.uro.earned).toBe(5);

    // 日付が変わればまた払える（昨日の記録だけの状態を作る）
    const yesterday = jstDateKey(Date.now() - 24 * 60 * 60 * 1000);
    view._equipment.plazaPostReward = { [yesterday]: 5 };
    view._onPlazaPublished({ detail: {} });
    expect(view._equipment.uro.earned).toBe(10);
    expect(view._equipment.plazaPostReward[today]).toBe(5);

    pauseUrouroView();
  });

  it('judges the welcome-back boost once at entry and expires it after 15 minutes', async () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();

    const entryAt = Date.now();
    view._returnBoostEntryAt = entryAt;
    // リモートプロフィールの最終発行が5日前 → 発動する
    view._judgeReturnBoost({ created_at: Math.floor((entryAt - 5 * 24 * 60 * 60 * 1000) / 1000) });
    expect(view._returnBoostActive()).toBe(true);
    expect(view.returnBoostEl.hidden).toBe(false);
    expect(view.returnBoostEl.textContent).toContain('おかえりブースト中');
    expect(view.engine._dropContext.returnBoost).toBe(2);
    // 最終入場が今に更新される
    expect(readLastPlazaEntry(myPk)).toBe(entryAt);

    // 判定は一度だけ（期限切れ後に古い情報で再判定しても発動しない）
    view._returnBoostUntil = 0;
    view._judgeReturnBoost({ created_at: Math.floor((entryAt - 30 * 24 * 60 * 60 * 1000) / 1000) });
    expect(view._returnBoostActive()).toBe(false);

    // 期限を過ぎたら表示とドロップ文脈が戻る
    view._returnBoostUntil = entryAt + RETURN_BOOST_DURATION_MS;
    view._updateSky();
    expect(view.engine._dropContext.returnBoost).toBe(2);
    view._returnBoostUntil = Date.now() - 1;
    view._updateSky();
    expect(view._returnBoostActive()).toBe(false);
    expect(view.returnBoostEl.hidden).toBe(true);
    expect(view.engine._dropContext.returnBoost).toBe(1);

    pauseUrouroView();
  });

  it('does not boost when the last play was recent, and falls back to the local entry record', () => {
    const myPk = 'a'.repeat(64);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();

    const entryAt = Date.now();
    view._returnBoostEntryAt = entryAt;
    // 昨日プレイしていたら発動しない
    view._judgeReturnBoost({ created_at: Math.floor((entryAt - 24 * 60 * 60 * 1000) / 1000) });
    expect(view._returnBoostActive()).toBe(false);
    expect(view.returnBoostEl.hidden).toBe(true);

    // リモートが無ければ端末ローカルの最終入場で見る
    view._returnBoostJudgedFor = '';
    recordPlazaEntry(myPk, entryAt - 4 * 24 * 60 * 60 * 1000);
    view._judgeReturnBoost(null);
    expect(view._returnBoostActive()).toBe(true);

    pauseUrouroView();
  });

  it('masks NIP-36 content-warning posts in history overlay and ignores shop clicks during cooldown', () => {
    const myPk = 'a'.repeat(64);
    const otherPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    localStorage.setItem(`urouro-equipment:${myPk}`, JSON.stringify({
      version: 1,
      owned: [],
      equipped: {},
      uro: { earned: 20, spent: 0 },
      updatedAt: 1
    }));
    const state = makeState({
      pubkey: myPk,
      follows: [otherPk]
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const controller = _getUrouroControllerForTest();
    controller._handleEngineEvent({
      id: 'cw-ev-1',
      pubkey: otherPk,
      kind: 1,
      created_at: Math.floor(Date.now() / 1000),
      tags: [['content-warning', 'ネタバレ注意']],
      content: '秘密のテキスト'
    }, Date.now());
    container.querySelector('.urouro-history-btn').click();
    const historyText = container.querySelector('.urouro-history-text')?.textContent || '';
    expect(historyText).toContain('CW: ネタバレ注意');
    expect(historyText).not.toContain('秘密のテキスト');

    // クールダウン中は購入を弾きウーロを減らさない
    controller._actionCooldownUntil.set('cracker', Date.now() + 3000);
    controller._buyShopItem(3, 'cracker');
    expect(controller._equipment.uro.spent).toBe(0);

    pauseUrouroView();
  });

  it('rejects forged NIP-58 badges and sanitizes javascript: badge images', async () => {
    const myPk = 'a'.repeat(64);
    const attackerPk = 'e'.repeat(64);
    const issuerPk = '21ac29561b5de90cdc21995fc0707525cd78c8a52d87721ab681d3d609d1e2df';
    localStorage.setItem('pubkey', myPk);
    const subscribeMany = vi.fn((relays, filters, cbs) => {
      const f = filters[0];
      if (f.kinds.includes(8)) {
        // 偽装者による kind:8 は除外される
        cbs.onevent({
          id: 'forged-award',
          pubkey: attackerPk,
          kind: 8,
          created_at: 100,
          tags: [['a', `30009:${issuerPk}:urouro-forged`], ['p', myPk]]
        });
        cbs.onevent({
          id: 'real-award',
          pubkey: issuerPk,
          kind: 8,
          created_at: 100,
          tags: [['a', `30009:${issuerPk}:urouro-real`], ['p', myPk]]
        });
      } else if (f.kinds.includes(30009)) {
        cbs.onevent({
          id: 'real-def',
          pubkey: issuerPk,
          kind: 30009,
          created_at: 100,
          tags: [
            ['d', 'urouro-real'],
            ['name', '公式バッジ'],
            ['image', 'javascript:alert(1)']
          ]
        });
      }
      cbs.oneose();
      return { close: vi.fn() };
    });
    const state = makeState({
      pubkey: myPk,
      pool: { subscribeMany }
    });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    container.querySelector('.urouro-bag-btn').click();
    container.querySelector('.urouro-item-box-tab[data-mode="achievements"]').click();

    await vi.waitFor(() => {
      const names = [...container.querySelectorAll('.urouro-badge-name')].map(el => el.textContent);
      expect(names).toEqual(['公式バッジ']);
    });
    expect(container.querySelector('.urouro-badge-img')).toBeNull();

    pauseUrouroView();
  });

  it('switches jukebox panel between saved songs and history tabs with ARIA and keyboard support', () => {
    const myPk = 'a'.repeat(64);
    const otherPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    localStorage.setItem('urouro-jukebox', JSON.stringify({
      mode: 'others',
      saved: [{ naddr: 'naddr1savedone', title: '保存した曲A' }],
      history: [
        { naddr: 'naddr1histone', title: '履歴の曲B', at: 100, by: otherPk },
        { naddr: 'naddr1savedone', title: '保存した曲A', at: 90, by: myPk }
      ]
    }));

    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    container.querySelector('.urouro-jukebox-btn').click();
    const panel = container.querySelector('.urouro-jukebox-panel');
    expect(panel.hidden).toBe(false);

    // 初期状態: 保存した曲があるときは「保存した曲」タブがアクティブ
    let savedTab = panel.querySelector('.urouro-jukebox-tab[data-tab="saved"]');
    let historyTab = panel.querySelector('.urouro-jukebox-tab[data-tab="history"]');
    expect(savedTab.getAttribute('aria-selected')).toBe('true');
    expect(historyTab.getAttribute('aria-selected')).toBe('false');
    expect(savedTab.textContent).toContain('(1)');
    expect(historyTab.textContent).toContain('(2)');
    expect(panel.querySelectorAll('.urouro-jukebox-row-title').length).toBe(1);
    expect(panel.querySelector('.urouro-jukebox-row-title').textContent).toBe('保存した曲A');

    // 履歴タブをクリックすると履歴が表示され、保存ボタンを押しても履歴タブのまま維持される
    historyTab.click();
    savedTab = panel.querySelector('.urouro-jukebox-tab[data-tab="saved"]');
    historyTab = panel.querySelector('.urouro-jukebox-tab[data-tab="history"]');
    expect(savedTab.getAttribute('aria-selected')).toBe('false');
    expect(historyTab.getAttribute('aria-selected')).toBe('true');
    const historyTitles = [...panel.querySelectorAll('.urouro-jukebox-row-title')].map(el => el.textContent);
    expect(historyTitles[0]).toContain('履歴の曲B');
    expect(historyTitles[1]).toContain('保存した曲A');

    const saveBtns = [...panel.querySelectorAll('.urouro-jukebox-row-action')];
    expect(saveBtns.map(el => el.textContent)).toEqual(['保存']);
    saveBtns[0].click();

    savedTab = panel.querySelector('.urouro-jukebox-tab[data-tab="saved"]');
    historyTab = panel.querySelector('.urouro-jukebox-tab[data-tab="history"]');
    expect(historyTab.getAttribute('aria-selected')).toBe('true');
    expect(savedTab.textContent).toContain('(2)');
    expect(panel.querySelectorAll('.urouro-jukebox-row-action').length).toBe(0);

    // ArrowLeft で保存した曲タブへ戻りフォーカスが移動する
    historyTab.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    savedTab = panel.querySelector('.urouro-jukebox-tab[data-tab="saved"]');
    expect(savedTab.getAttribute('aria-selected')).toBe('true');
    expect(document.activeElement).toBe(savedTab);
    expect(panel.querySelectorAll('.urouro-jukebox-row-title').length).toBe(2);

    pauseUrouroView();
    _resetUrouroControllerForTest();

    // 保存が空で履歴のみある場合は初回表示時に「履歴」タブが開く
    localStorage.setItem('urouro-jukebox', JSON.stringify({
      mode: 'others',
      saved: [],
      history: [{ naddr: 'naddr1onlyhist', title: '履歴だけの曲', at: 100, by: myPk }]
    }));
    initUrouroView(container, state, sm);
    resumeUrouroView();
    container.querySelector('.urouro-jukebox-btn').click();
    expect(container.querySelector('.urouro-jukebox-tab[data-tab="history"]').getAttribute('aria-selected')).toBe('true');
    expect(container.querySelector('.urouro-jukebox-row-title').textContent).toContain('履歴だけの曲');
    pauseUrouroView();
  });

  it('places history button next to compose button and renders PNG icons on plaza buttons', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const bottomLeft = container.querySelector('.urouro-bottom-left');
    const actionWrap = container.querySelector('.urouro-action-wrap');
    const gameWrap = container.querySelector('.urouro-game-wrap');
    const gameBtn = container.querySelector('.urouro-game-btn');
    const historyBtn = container.querySelector('.urouro-history-btn');
    const actionBtn = container.querySelector('.urouro-action-btn');
    const composeBtn = container.querySelector('.urouro-compose-btn');
    const signBtn = container.querySelector('.urouro-sign-btn');
    const bagBtn = container.querySelector('.urouro-bag-btn');
    const jukeboxBtn = container.querySelector('.urouro-jukebox-btn');
    const stopBtn = container.querySelector('.urouro-jukebox-stop-btn');
    const notifBtn = container.querySelector('.urouro-notif-btn');

    expect(bottomLeft).not.toBeNull();
    expect(historyBtn.parentElement).toBe(container.querySelector('.urouro-shell'));
    expect(gameWrap.parentElement).toBe(bottomLeft);
    expect(actionWrap.parentElement).toBe(bottomLeft);
    expect(bottomLeft.children[0]).toBe(actionWrap);
    expect(bottomLeft.children[1]).toBe(gameWrap);
    expect(bottomLeft.children).toHaveLength(2);
    // 読み上げは右上のアイコン行で、お知らせ看板より左（DOM順も看板より前）
    const speechBtn = container.querySelector('.urouro-speech-btn');
    expect(speechBtn.parentElement).toBe(container.querySelector('.urouro-stage'));
    const stageKids = [...container.querySelector('.urouro-stage').children];
    expect(stageKids.indexOf(speechBtn)).toBeLessThan(stageKids.indexOf(signBtn));
    // アクションメニューからアイテム・実績・うろずもうが外れ、左上のジュークボックス左に bagBtn がある
    expect(container.querySelector('.urouro-action-menu .urouro-itembox-item')).toBeNull();
    expect(container.querySelector('.urouro-action-menu .urouro-achievements-item')).toBeNull();
    expect(container.querySelector('.urouro-action-menu [data-action="sumo"]')).toBeNull();
    const stageChildren = [...container.querySelector('.urouro-stage').children];
    expect(stageChildren.indexOf(bagBtn)).toBeGreaterThanOrEqual(0);
    expect(stageChildren.indexOf(bagBtn)).toBeLessThan(stageChildren.indexOf(jukeboxBtn));

    const iconSrc = (el) => {
      const icon = el.querySelector('.urouro-btn-icon');
      return icon ? icon.dataset.icon : undefined;
    };
    expect(iconSrc(actionBtn)).toBe('icon/action.png');
    expect(actionBtn.querySelector('.urouro-btn-icon').style.maskImage).toContain('icon/action.png');
    expect(iconSrc(gameBtn)).toBe('icon/arcade.png');
    expect(gameBtn.querySelector('.urouro-btn-icon').style.maskImage).toContain('icon/arcade.png');
    expect(iconSrc(composeBtn)).toBe('icon/edit.png');
    expect(iconSrc(historyBtn)).toBe('icon/history.png');
    expect(iconSrc(signBtn)).toBe('icon/signboard.png');
    expect(iconSrc(bagBtn)).toBe('icon/bag.png');
    expect(iconSrc(jukeboxBtn)).toBe('icon/music.png');
    expect(iconSrc(stopBtn)).toBe('icon/stop.png');
    expect(iconSrc(notifBtn)).toBe('icon/bell.png');

    // もちものボタンからタブを切り替えられる。バッジタブは最初の拾いもので
    // 解放されるため、未所持のうちは出ない
    bagBtn.click();
    expect(bagBtn.classList.contains('is-active')).toBe(true);
    expect(bagBtn.getAttribute('aria-pressed')).toBe('true');
    const bagTabs = [...container.querySelectorAll('.urouro-item-box-tab')].map(el => el.dataset.mode);
    expect(bagTabs).toEqual(['items', 'zukan', 'achievements', 'invest']);
    // アイテムを1つ所持するとバッジタブが解放される
    const view = _getUrouroControllerForTest();
    view._equipment.owned = [...view._equipment.owned, 'balloon'];
    view._renderItemBox();
    const bagTabsAfter = [...container.querySelectorAll('.urouro-item-box-tab')].map(el => el.dataset.mode);
    expect(bagTabsAfter).toEqual(['items', 'zukan', 'badges', 'achievements', 'invest']);
    container.querySelector('.urouro-item-box-tab[data-mode="badges"]').click();
    expect(container.querySelector('.urouro-item-box-tab[data-mode="badges"]').getAttribute('aria-selected')).toBe('true');
    container.querySelector('.urouro-item-box-tab[data-mode="items"]').click();
    // お店（買い物アイテム）はアイテムタブだけ。図鑑・実績タブの下には出さない
    const shopEl = container.querySelector('.urouro-item-box-shop');
    const balanceEl = container.querySelector('.urouro-shop-balance');
    expect(shopEl.hidden).toBe(false);
    container.querySelector('.urouro-item-box-tab[data-mode="zukan"]').click();
    expect(container.querySelector('.urouro-item-box-tab[data-mode="zukan"]').getAttribute('aria-selected')).toBe('true');
    expect(shopEl.hidden).toBe(true);
    expect(balanceEl).not.toBeNull();
    container.querySelector('.urouro-item-box-tab[data-mode="achievements"]').click();
    expect(container.querySelector('.urouro-item-box-tab[data-mode="achievements"]').getAttribute('aria-selected')).toBe('true');
    expect(shopEl.hidden).toBe(true);
    container.querySelector('.urouro-item-box-tab[data-mode="items"]').click();
    expect(shopEl.hidden).toBe(false);
    // お店は1ページ3枠で左右切り替え。1ページ目は消費3種、顔枠は次のページ
    const shopBtns = [...shopEl.querySelectorAll('.urouro-shop-page .urouro-shop-firework')];
    expect(shopBtns.map(b => b.hidden)).toEqual([false, false, false, true, true, true]);
    const shopDots = [...shopEl.querySelectorAll('.urouro-shop-dot')];
    expect(shopDots).toHaveLength(2);
    // 新着（まる顔枠）のページには New! が付き、そのページを見るまで消えない
    expect(shopDots[1].querySelector('.urouro-shop-dot-new')?.textContent).toBe('New!');
    shopEl.querySelectorAll('.urouro-shop-pager-btn')[1].click();
    expect(shopBtns.map(b => b.hidden)).toEqual([true, true, true, false, false, false]);
    expect(shopBtns[3].querySelector('.urouro-shop-new')?.textContent).toBe('New!');
    expect(JSON.parse(localStorage.getItem('urouro-shop-seen-new'))).toContain('faceFrameCircle');
    const shopDotsAfter = [...shopEl.querySelectorAll('.urouro-shop-dot')];
    expect(shopDotsAfter[1].querySelector('.urouro-shop-dot-new')).toBeNull();
    shopEl.querySelectorAll('.urouro-shop-pager-btn')[0].click();
    expect(shopBtns.map(b => b.hidden)).toEqual([false, false, false, true, true, true]);
    // お店の横スワイプでもページがめくれる（左で次・右で前）。
    // 縦方向が勝つ動きはめくらず、めくれた直後の click は購入に化けない
    const shopSwipe = (startX, startY, endX, endY) => {
      for (const [type, x, y] of [['touchstart', startX, startY], ['touchend', endX, endY]]) {
        const ev = new Event(type, { bubbles: true, cancelable: true });
        Object.defineProperty(ev, 'changedTouches', { value: [{ screenX: x, screenY: y }] });
        shopEl.dispatchEvent(ev);
      }
    };
    shopSwipe(250, 100, 170, 108);
    expect(shopBtns.map(b => b.hidden)).toEqual([true, true, true, false, false, false]);
    shopBtns[3].click();
    expect(view._equipment.faceFrame.owned).not.toContain('circle');
    shopSwipe(100, 100, 180, 92);
    expect(shopBtns.map(b => b.hidden)).toEqual([false, false, false, true, true, true]);
    shopSwipe(250, 100, 200, 190);
    expect(shopBtns.map(b => b.hidden)).toEqual([false, false, false, true, true, true]);
    // 顔枠: 買うのはお店、付け替えは装備アイテム側（外すとデフォルトの四角）
    expect(container.querySelectorAll('.urouro-face-frame-cell')).toHaveLength(0);
    view._equipment.faceFrame = { owned: ['circle'], current: 'circle' };
    view._renderItemBox();
    const frameCells = [...container.querySelectorAll('.urouro-face-frame-cell')];
    expect(frameCells.map(c => c.dataset.faceFrame)).toEqual(['circle']);
    expect(frameCells[0].getAttribute('aria-pressed')).toBe('true');
    expect(frameCells[0].classList.contains('is-equipped')).toBe(true);
    // お店側は所持済み表示で押せない（付け替えボタンではない）
    expect(shopBtns[5].disabled).toBe(true);
    expect(shopBtns[5].textContent).toContain('所持済み');
    // 装備側でまる顔を外すとデフォルトの四角になる
    frameCells[0].click();
    expect(view._equipment.faceFrame).toEqual({ owned: ['circle'], current: 'square' });
    const frameCellsAfter = [...container.querySelectorAll('.urouro-face-frame-cell')];
    expect(frameCellsAfter[0].getAttribute('aria-pressed')).toBe('false');
    expect(frameCellsAfter[0].classList.contains('is-equipped')).toBe(false);
    // もう一度押すとまる顔に戻る
    frameCellsAfter[0].click();
    expect(view._equipment.faceFrame.current).toBe('circle');
    // カバンは部位カテゴリページ（顔枠はあたまページの末尾）。個数で区切らず空き枠も出さない
    const pageLabel = () => container.querySelector('.urouro-item-page-label').textContent;
    expect(pageLabel()).toContain('あたま');
    expect(container.querySelectorAll('.urouro-item-box-grid .is-empty-slot')).toHaveLength(0);
    // 図鑑は並び順を切り替えられる（追加順→カテゴリ順→名前順→レア度順）
    container.querySelector('.urouro-item-box-tab[data-mode="zukan"]').click();
    const sortBtn = container.querySelector('.urouro-zukan-sort-btn');
    expect(sortBtn.hidden).toBe(false);
    expect(sortBtn.textContent).toBe('追加順');
    // 追加順は個数で区切らず1ページ全部（縦スクロール）
    expect(pageLabel()).toContain('1 / 1');
    expect(container.querySelectorAll('.urouro-item-box-grid .urouro-item-box-item').length)
      .toBeGreaterThan(9);
    sortBtn.click();
    expect(sortBtn.textContent).toBe('カテゴリ順');
    expect(pageLabel()).toContain('あたま');
    expect(pageLabel()).toContain('1 / 3');
    expect(localStorage.getItem('urouro-zukan-sort')).toBe('category');
    // グリッドの横スワイプでページめくり（左で次）
    const gridEl = container.querySelector('.urouro-item-box-grid');
    for (const [type, x, y] of [['touchstart', 250, 100], ['touchend', 170, 108]]) {
      const ev = new Event(type, { bubbles: true, cancelable: true });
      Object.defineProperty(ev, 'changedTouches', { value: [{ screenX: x, screenY: y }] });
      gridEl.dispatchEvent(ev);
    }
    expect(pageLabel()).toContain('て');
    expect(pageLabel()).toContain('2 / 3');
    sortBtn.click();
    expect(sortBtn.textContent).toBe('名前順');
    expect(pageLabel()).toContain('1 / 1');
    const firstName = container.querySelector('.urouro-item-box-name').textContent;
    expect(['いぬ', '？？？']).toContain(firstName);
    sortBtn.click();
    expect(sortBtn.textContent).toBe('レア度順');
    sortBtn.click();
    expect(sortBtn.textContent).toBe('追加順');
    container.querySelector('.urouro-item-box-tab[data-mode="items"]').click();
    expect(container.querySelector('.urouro-zukan-sort-btn').hidden).toBe(true);
    bagBtn.click();
    expect(bagBtn.classList.contains('is-active')).toBe(false);
    expect(bagBtn.getAttribute('aria-pressed')).toBe('false');

    // ジュークボックスモード・キュー状態により PNG アイコンが切り替わる
    const controller = _getUrouroControllerForTest();
    controller._ensureJukeboxState().mode = 'own';
    controller._jukeboxQueue = [{ naddr: 'naddr1q', title: 'next', song: {} }];
    controller._syncJukeboxUi();
    expect(iconSrc(jukeboxBtn)).toBe('icon/headphones.png');
    expect(iconSrc(stopBtn)).toBe('icon/skip.png');

    controller._ensureJukeboxState().volume = 0;
    controller._jukeboxQueue = [];
    controller._syncJukeboxUi();
    expect(iconSrc(jukeboxBtn)).toBe('icon/mute.png');
    expect(iconSrc(stopBtn)).toBe('icon/stop.png');

    // 履歴ボタンの is-active / aria-pressed と他パネル開時の保持・再押下解除、多言語更新後の PNG 保持
    expect(historyBtn.getAttribute('aria-pressed')).toBe('false');
    historyBtn.click();
    expect(historyBtn.classList.contains('is-active')).toBe(true);
    expect(historyBtn.getAttribute('aria-pressed')).toBe('true');

    signBtn.click();
    expect(historyBtn.classList.contains('is-active')).toBe(true);
    expect(historyBtn.getAttribute('aria-pressed')).toBe('true');
    signBtn.click();

    historyBtn.click();
    expect(historyBtn.classList.contains('is-active')).toBe(false);
    expect(historyBtn.getAttribute('aria-pressed')).toBe('false');

    controller._refreshTranslations();
    expect(iconSrc(actionBtn)).toBe('icon/action.png');
    expect(iconSrc(composeBtn)).toBe('icon/edit.png');
    expect(actionBtn.getAttribute('aria-label')).toBeTruthy();
    expect(composeBtn.getAttribute('aria-label')).toBeTruthy();

    // ゲスト（未ログイン）でアクション枠・もちものボタンが隠れても履歴ボタンは使える
    localStorage.removeItem('pubkey');
    state.pubkey = null;
    controller._syncComposeButtonState();
    expect(actionWrap.hidden).toBe(true);
    expect(bagBtn.hidden).toBe(true);
    expect(historyBtn.hidden).toBe(false);

    pauseUrouroView();
  });

  it('toggles history overlay with H and action menu with Z while respecting typing/modifier guards', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const historyPanel = container.querySelector('.urouro-history-panel');
    const historyBtn = container.querySelector('.urouro-history-btn');
    const actionMenu = container.querySelector('.urouro-action-menu');
    const actionBtn = container.querySelector('.urouro-action-btn');
    const actionWrap = container.querySelector('.urouro-action-wrap');

    expect(historyPanel.hidden).toBe(true);
    expect(actionMenu.hidden).toBe(true);

    // H キーで履歴オーバーレイ開閉
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true }));
    expect(historyPanel.hidden).toBe(false);
    expect(historyBtn.classList.contains('is-active')).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'H', bubbles: true }));
    expect(historyPanel.hidden).toBe(true);
    expect(historyBtn.classList.contains('is-active')).toBe(false);

    // Z キーでアクションメニュー開閉
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }));
    expect(actionMenu.hidden).toBe(false);
    expect(actionBtn.getAttribute('aria-expanded')).toBe('true');

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Z', bubbles: true }));
    expect(actionMenu.hidden).toBe(true);
    expect(actionBtn.getAttribute('aria-expanded')).toBe('false');

    // Ctrl 修飾や入力フォーカス中は反応しない
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', ctrlKey: true, bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
    expect(historyPanel.hidden).toBe(true);
    expect(actionMenu.hidden).toBe(true);

    const input = document.createElement('input');
    document.body.appendChild(input);
    input.focus();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }));
    expect(historyPanel.hidden).toBe(true);
    expect(actionMenu.hidden).toBe(true);
    input.remove();

    // 開いたモーダルがあるときも反応しない
    const modal = document.createElement('div');
    modal.className = 'modal';
    document.body.appendChild(modal);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }));
    expect(historyPanel.hidden).toBe(true);
    expect(actionMenu.hidden).toBe(true);
    modal.remove();

    // アクション枠が非表示（ゲスト等）のときは Z で開かない
    localStorage.removeItem('pubkey');
    state.pubkey = null;
    _getUrouroControllerForTest()._syncComposeButtonState();
    expect(actionWrap.hidden).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', bubbles: true }));
    expect(actionMenu.hidden).toBe(true);

    pauseUrouroView();
  });

  it('ゲームボタン・メニュー: クリックとGキーで開閉し、アクションと排他・コイン練習・稼働中ドット・非ログイン非表示が動く', async () => {
    const myPk = 'b'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();

    const stage = container.querySelector('.urouro-stage');
    const actionBtn = container.querySelector('.urouro-action-btn');
    const actionMenu = container.querySelector('.urouro-action-menu');
    const gameWrap = container.querySelector('.urouro-game-wrap');
    const gameBtn = container.querySelector('.urouro-game-btn');
    const gameMenu = container.querySelector('.urouro-game-menu');
    const practiceBtn = container.querySelector('.urouro-game-menu [data-game="coinPractice"]');

    expect(gameWrap).not.toBeNull();
    expect(gameBtn.getAttribute('aria-expanded')).toBe('false');
    expect(gameMenu.hidden).toBe(true);
    expect(container.querySelector('.urouro-game-menu [data-game="sumo"]')).not.toBeNull();
    expect(practiceBtn).not.toBeNull();

    // クリックで開閉し、アクションメニューとは排他
    actionBtn.click();
    expect(actionMenu.hidden).toBe(false);
    gameBtn.click();
    expect(gameMenu.hidden).toBe(false);
    expect(gameBtn.getAttribute('aria-expanded')).toBe('true');
    expect(gameWrap.classList.contains('is-open')).toBe(true);
    expect(actionMenu.hidden).toBe(true);

    actionBtn.click();
    expect(actionMenu.hidden).toBe(false);
    expect(gameMenu.hidden).toBe(true);

    // G キーで開閉（アクションも閉じる）
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }));
    expect(gameMenu.hidden).toBe(false);
    expect(actionMenu.hidden).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'G', bubbles: true }));
    expect(gameMenu.hidden).toBe(true);

    // 余白クリック・Esc で閉じる
    gameBtn.click();
    stage.click();
    expect(gameMenu.hidden).toBe(true);
    gameBtn.click();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(gameMenu.hidden).toBe(true);

    // コイン練習がブロックされている時は disabled + 理由ツールチップ
    const origBlock = view._coinPracticeBlockKey;
    view._coinPracticeBlockKey = () => 'urouro.sign.practiceSmallStage';
    gameBtn.click();
    expect(practiceBtn.disabled).toBe(true);
    expect(practiceBtn.title.length).toBeGreaterThan(0);
    gameBtn.click();

    // 開始可能な時はクリックでコイン練習を起動してメニューを閉じる
    view._coinPracticeBlockKey = () => null;
    const startSpy = vi.spyOn(view, '_startCoinPractice').mockReturnValue(true);
    gameBtn.click();
    expect(practiceBtn.disabled).toBe(false);
    expect(practiceBtn.title).toBe('');
    practiceBtn.click();
    expect(startSpy).toHaveBeenCalledTimes(1);
    expect(gameMenu.hidden).toBe(true);
    startSpy.mockRestore();
    view._coinPracticeBlockKey = origBlock;

    // 稼働中ドット .is-live が試合中ON・終了後OFF
    const { createSumoMatch, SUMO_NPC_ID } = await import('./urouro-sumo.js');
    expect(gameBtn.classList.contains('is-live')).toBe(false);
    view._sumoSessionEnded = false;
    view._sumoMatch = createSumoMatch('live-dot-1', myPk, SUMO_NPC_ID, 0);
    view._syncGameButtonLiveDot();
    expect(gameBtn.classList.contains('is-live')).toBe(true);
    view._sumoSessionEnded = true;
    view._syncGameButtonLiveDot();
    expect(gameBtn.classList.contains('is-live')).toBe(false);

    // 読み取り専用・未ログイン時は非表示で G でも開かない
    mocks.isReadOnlyAccount.mockReturnValue(true);
    view._syncComposeButtonState();
    expect(gameWrap.hidden).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }));
    expect(gameMenu.hidden).toBe(true);
    mocks.isReadOnlyAccount.mockReturnValue(false);

    localStorage.removeItem('pubkey');
    state.pubkey = null;
    view._syncComposeButtonState();
    expect(gameWrap.hidden).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', bubbles: true }));
    expect(gameMenu.hidden).toBe(true);

    // pause() でメニューが閉じる
    localStorage.setItem('pubkey', myPk);
    state.pubkey = myPk;
    view._syncComposeButtonState();
    gameBtn.click();
    expect(gameMenu.hidden).toBe(false);
    pauseUrouroView();
    expect(gameMenu.hidden).toBe(true);
  });

  it('うろずもうCSS: 固定ヘッダ＋内側の細い暗色スクロールバーにし、arena/dohyo は overflow:hidden を使わない', () => {
    const css = readFileSync(join(process.cwd(), 'src/styles/features/urouro.css'), 'utf8');
    const ruleBody = (selector) => {
      const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const m = css.match(new RegExp(`${escaped}\\s*\\{([^}]*)\\}`));
      return m ? m[1] : '';
    };
    const panelBody = ruleBody('.urouro-sumo-panel');
    const bodyScroll = ruleBody('.urouro-sumo-scroll');
    const queueBody = ruleBody('.urouro-sumo-queue');
    const arenaBody = ruleBody('.urouro-sumo-arena');
    const dohyoBody = ruleBody('.urouro-sumo-dohyo');

    expect(panelBody).toMatch(/overflow:\s*hidden/);
    expect(panelBody).toMatch(/padding:\s*0\b/);
    expect(bodyScroll).toMatch(/overflow-x:\s*hidden/);
    expect(bodyScroll).toMatch(/overflow-y:\s*auto/);
    expect(bodyScroll).toMatch(/scrollbar-width:\s*thin/);
    expect(queueBody).toMatch(/overflow-x:\s*hidden/);
    expect(queueBody).toMatch(/overflow-y:\s*auto/);
    expect(queueBody).toMatch(/scrollbar-width:\s*thin/);
    expect(arenaBody).not.toMatch(/overflow:\s*hidden/);
    expect(dohyoBody).not.toMatch(/overflow:\s*hidden/);
    // 力士の胴体クラス .urouro-sumo-body と重複しないこと
    expect((css.match(/\.urouro-sumo-body\s*\{/g) || []).length).toBe(1);

    const myPk = 'c'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._openSumoPanel();
    const panel = container.querySelector('.urouro-sumo-panel');
    const title = panel.querySelector(':scope > .urouro-sumo-title');
    const scrollBody = panel.querySelector(':scope > .urouro-sumo-scroll');
    expect(title).not.toBeNull();
    expect(scrollBody).not.toBeNull();
    expect(scrollBody.contains(title)).toBe(false);
    expect(scrollBody.querySelector('.urouro-sumo-arena')).not.toBeNull();
    view._closeSumoPanel();
    pauseUrouroView();
  });

  it('うろずもう: 手を選んで再描画してもアイコン img 要素を再利用し loading=lazy を使わない', async () => {
    const myPk = 'd'.repeat(64);
    const otherPk = 'e'.repeat(64);
    const myPic = 'https://example.com/me.png';
    const queuePic = 'https://example.com/queue.png';
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);
    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._ensureOwnEquipment();
    view._equipment.uro = { earned: 10, spent: 0 };
    view._sendSumoSignal = () => {};
    view._sumoPics = { [myPk]: myPic, [otherPk]: queuePic };

    const { createSumoMatch, SUMO_NPC_ID } = await import('./urouro-sumo.js');
    view._openSumoPanel();
    view._sumoMatch = createSumoMatch('img-reuse-1', myPk, SUMO_NPC_ID, 0);
    view._sumoHands = [null, null];
    view._sumoTurnDeadline = Date.now() + 10_000;
    view._sumoSessionEnded = false;
    view._sumoQueue = [{ pk: otherPk, name: '待機中', ts: 1 }];
    view._sumoPics = { [myPk]: myPic, [otherPk]: queuePic };
    view._renderSumoPanel();

    const panel = container.querySelector('.urouro-sumo-panel');
    const beforeFaceImg = panel.querySelector('.urouro-sumo-face img');
    const beforeQueueImg = panel.querySelector('.urouro-sumo-queue-face');
    expect(beforeFaceImg).not.toBeNull();
    expect(beforeQueueImg).not.toBeNull();
    expect(beforeFaceImg.getAttribute('loading')).toBeNull();
    expect(beforeFaceImg.getAttribute('decoding')).toBe('sync');
    expect(beforeQueueImg.getAttribute('loading')).toBeNull();
    expect(beforeQueueImg.getAttribute('decoding')).toBe('sync');
    expect(beforeQueueImg.getAttribute('referrerpolicy')).toBe('no-referrer');

    // 手を選んで再描画しても同じ img 要素ノードを使い回す
    view._sumoChooseHand('tsuppari');
    const afterFaceImg = panel.querySelector('.urouro-sumo-face img');
    const afterQueueImg = panel.querySelector('.urouro-sumo-queue-face');
    expect(afterFaceImg).toBe(beforeFaceImg);
    expect(afterQueueImg).toBe(beforeQueueImg);

    view._closeSumoPanel();
    pauseUrouroView();
  });

  it('closes transient plaza layers one at a time in descending Z-order on whitespace click and Escape', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const stage = container.querySelector('.urouro-stage');
    const historyBtn = container.querySelector('.urouro-history-btn');
    const historyPanel = container.querySelector('.urouro-history-panel');
    const bagBtn = container.querySelector('.urouro-bag-btn');
    const itemBox = container.querySelector('.urouro-item-box');
    const jukeboxBtn = container.querySelector('.urouro-jukebox-btn');
    const jukeboxPanel = container.querySelector('.urouro-jukebox-panel');
    const signBtn = container.querySelector('.urouro-sign-btn');
    const signPanel = container.querySelector('.urouro-sign-panel');
    const notifBtn = container.querySelector('.urouro-notif-btn');
    const notifPanel = container.querySelector('.urouro-notif-panel');
    const seasonalDecor = container.querySelector('.urouro-seasonal-decor');
    const seasonalGuide = container.querySelector('.urouro-seasonal-guide');
    const actionBtn = container.querySelector('.urouro-action-btn');
    const actionMenu = container.querySelector('.urouro-action-menu');

    // 1. 履歴 + アクションメニュー: 1回目でアクションメニューのみ閉じ、2回目で履歴が閉じる
    historyBtn.click();
    actionBtn.click();
    expect(historyPanel.hidden).toBe(false);
    expect(actionMenu.hidden).toBe(false);

    stage.click();
    expect(actionMenu.hidden).toBe(true);
    expect(historyPanel.hidden).toBe(false);

    stage.click();
    expect(historyPanel.hidden).toBe(true);

    // 2. 履歴 + もちもの + アクションメニュー: 表から1種ずつ (アクションメニュー → もちもの → 履歴)
    historyBtn.click();
    bagBtn.click();
    actionBtn.click();
    expect(historyPanel.hidden).toBe(false);
    expect(itemBox.hidden).toBe(false);
    expect(actionMenu.hidden).toBe(false);

    stage.click();
    expect(actionMenu.hidden).toBe(true);
    expect(itemBox.hidden).toBe(false);
    expect(historyPanel.hidden).toBe(false);

    stage.click();
    expect(itemBox.hidden).toBe(true);
    expect(historyPanel.hidden).toBe(false);

    stage.click();
    expect(historyPanel.hidden).toBe(true);

    // 3. 履歴オーバーレイ内の余白クリックでも上から1種ずつ閉じ、履歴自身は閉じない
    historyBtn.click();
    bagBtn.click();
    actionBtn.click();
    historyPanel.click();
    expect(actionMenu.hidden).toBe(true);
    expect(itemBox.hidden).toBe(false);
    expect(historyPanel.hidden).toBe(false);

    historyPanel.click();
    expect(itemBox.hidden).toBe(true);
    expect(historyPanel.hidden).toBe(false);

    historyPanel.click();
    expect(historyPanel.hidden).toBe(false);
    stage.click();
    expect(historyPanel.hidden).toBe(true);

    // 4. ジュークボックス + アクションメニュー: アクションメニューが先に閉じ、次でジュークボックスが閉じる
    jukeboxBtn.click();
    actionBtn.click();
    expect(jukeboxPanel.hidden).toBe(false);
    expect(actionMenu.hidden).toBe(false);

    stage.click();
    expect(actionMenu.hidden).toBe(true);
    expect(jukeboxPanel.hidden).toBe(false);

    stage.click();
    expect(jukeboxPanel.hidden).toBe(true);

    // 5. 5種パネルすべて: 履歴を開いたまま切替でき、パネル内クリックで閉じず、余白クリックはパネル→履歴の順に1種ずつ閉じる
    const panels = [
      { btn: bagBtn, panel: itemBox },
      { btn: notifBtn, panel: notifPanel },
      { btn: seasonalDecor, panel: seasonalGuide },
      { btn: jukeboxBtn, panel: jukeboxPanel },
      { btn: signBtn, panel: signPanel }
    ];

    historyBtn.click();
    expect(historyPanel.hidden).toBe(false);
    for (const entry of panels) {
      entry.btn.click();
      expect(entry.panel.hidden).toBe(false);
      expect(historyPanel.hidden).toBe(false);
      for (const other of panels) {
        if (other !== entry) expect(other.panel.hidden).toBe(true);
      }
    }
    stage.click();
    expect(signPanel.hidden).toBe(true);
    expect(historyPanel.hidden).toBe(false);
    stage.click();
    expect(historyPanel.hidden).toBe(true);

    for (const entry of panels) {
      entry.btn.click();
      expect(entry.panel.hidden).toBe(false);
      historyBtn.click();
      expect(entry.panel.hidden).toBe(false);
      expect(historyPanel.hidden).toBe(false);

      entry.panel.click();
      expect(entry.panel.hidden).toBe(false);
      expect(historyPanel.hidden).toBe(false);

      stage.click();
      expect(entry.panel.hidden).toBe(true);
      expect(historyPanel.hidden).toBe(false);

      stage.click();
      expect(historyPanel.hidden).toBe(true);
    }

    // 6. Esc キーでも同様に Z順で1種ずつ (アクションメニュー → もちもの → 履歴) 閉じる
    historyBtn.click();
    bagBtn.click();
    actionBtn.click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(actionMenu.hidden).toBe(true);
    expect(itemBox.hidden).toBe(false);
    expect(historyPanel.hidden).toBe(false);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(itemBox.hidden).toBe(true);
    expect(historyPanel.hidden).toBe(false);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(historyPanel.hidden).toBe(true);

    // 7. ハイタッチを選んでもアクションメニューを閉じず、トグル・Z順キャンセルが効く
    const highfiveBtn = container.querySelector('.urouro-highfive-item');
    actionBtn.click();
    expect(actionMenu.hidden).toBe(false);

    highfiveBtn.click();
    expect(stage.classList.contains('is-highfive-targeting')).toBe(true);
    expect(highfiveBtn.classList.contains('is-active')).toBe(true);
    expect(actionMenu.hidden).toBe(false);

    highfiveBtn.click();
    expect(stage.classList.contains('is-highfive-targeting')).toBe(false);
    expect(highfiveBtn.classList.contains('is-active')).toBe(false);
    expect(actionMenu.hidden).toBe(false);

    highfiveBtn.click();
    expect(stage.classList.contains('is-highfive-targeting')).toBe(true);
    stage.click();
    expect(actionMenu.hidden).toBe(true);
    expect(stage.classList.contains('is-highfive-targeting')).toBe(true);

    stage.click();
    expect(stage.classList.contains('is-highfive-targeting')).toBe(false);

    pauseUrouroView();
  });

  it('うろずもうは他のパネルを開いても閉じず、開くときに履歴も閉じない', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const view = _getUrouroControllerForTest();
    view._sendSumoSignal = () => {};

    const stage = container.querySelector('.urouro-stage');
    const historyPanel = container.querySelector('.urouro-history-panel');
    const sumoPanel = container.querySelector('.urouro-sumo-panel');

    // 履歴を開いたままうろずもうを開いても、履歴は自動で閉じない
    container.querySelector('.urouro-history-btn').click();
    expect(historyPanel.hidden).toBe(false);
    view._openSumoPanel();
    expect(sumoPanel.hidden).toBe(false);
    expect(historyPanel.hidden).toBe(false);

    // 上部ボタン・季節イベントのパネルを開いても、うろずもうは下の層に残る
    const panels = [
      { btn: '.urouro-bag-btn', panel: '.urouro-item-box' },
      { btn: '.urouro-jukebox-btn', panel: '.urouro-jukebox-panel' },
      { btn: '.urouro-sign-btn', panel: '.urouro-sign-panel' },
      { btn: '.urouro-notif-btn', panel: '.urouro-notif-panel' },
      { btn: '.urouro-seasonal-decor', panel: '.urouro-seasonal-guide' }
    ];
    for (const entry of panels) {
      container.querySelector(entry.btn).click();
      expect(container.querySelector(entry.panel).hidden).toBe(false);
      expect(sumoPanel.hidden).toBe(false);
      expect(historyPanel.hidden).toBe(false);
    }

    // 余白クリックは上の層から1種ずつ: 季節案内 → うろずもう → 履歴
    stage.click();
    expect(container.querySelector('.urouro-seasonal-guide').hidden).toBe(true);
    expect(historyPanel.hidden).toBe(false);
    expect(sumoPanel.hidden).toBe(false);
    stage.click();
    expect(sumoPanel.hidden).toBe(true);
    expect(historyPanel.hidden).toBe(false);
    stage.click();
    expect(historyPanel.hidden).toBe(true);

    if (view._sumoProbeTimer) { clearTimeout(view._sumoProbeTimer); view._sumoProbeTimer = null; }
    pauseUrouroView();
  });

  it('看板・ジュークボックス・季節案内は右上の×で閉じられる', () => {
    const myPk = 'a'.repeat(64);
    localStorage.setItem('pubkey', myPk);
    const state = makeState({ pubkey: myPk });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const cases = [
      { btn: '.urouro-sign-btn', panel: '.urouro-sign-panel', close: '.urouro-sign-close' },
      { btn: '.urouro-jukebox-btn', panel: '.urouro-jukebox-panel', close: '.urouro-jukebox-close' },
      { btn: '.urouro-seasonal-decor', panel: '.urouro-seasonal-guide', close: '.urouro-seasonal-guide-close' }
    ];
    for (const entry of cases) {
      container.querySelector(entry.btn).click();
      const panel = container.querySelector(entry.panel);
      expect(panel.hidden).toBe(false);
      const closeBtn = panel.querySelector(entry.close);
      expect(closeBtn).not.toBeNull();
      expect(closeBtn.textContent).toBe('×');
      expect(closeBtn.getAttribute('aria-label')).toBe('閉じる');
      closeBtn.click();
      expect(panel.hidden).toBe(true);
    }
    // 季節案内の本文は×を付けても残る（本文spanだけ更新される）
    const guide = container.querySelector('.urouro-seasonal-guide');
    expect(guide.querySelector('.urouro-seasonal-guide-text')).not.toBeNull();
    expect(guide.querySelector('.urouro-seasonal-guide-close')).not.toBeNull();

    pauseUrouroView();
  });

  it('coalesces incoming events onto the active rAF loop once ticked', () => {
    const rafCallbacks = [];
    window.requestAnimationFrame = vi.fn((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const controller = _getUrouroControllerForTest();
    const syncSpy = vi.spyOn(controller.renderer, 'sync');

    // 最初の rAF コールバックを1回実行し、ループ稼働済みにする
    expect(rafCallbacks.length).toBeGreaterThan(0);
    const tick = rafCallbacks.shift();
    tick(1000);
    syncSpy.mockClear();

    const onEvent = mocks.subOnce.mock.calls[0][3];
    const nowSec = Math.floor(Date.now() / 1000);
    onEvent({ id: 'coal-1', pubkey: '1'.repeat(64), kind: 1, created_at: nowSec, content: 'one', tags: [] });
    onEvent({ id: 'coal-2', pubkey: '2'.repeat(64), kind: 1, created_at: nowSec, content: 'two', tags: [] });

    // ループ稼働中はイベントごとに同期されない
    expect(syncSpy).not.toHaveBeenCalled();

    // 次の rAF ティック（+40ms）でまとめて1回だけ同期される
    const nextTick = rafCallbacks.shift();
    nextTick(1040);
    expect(syncSpy).toHaveBeenCalledTimes(1);
    expect(container.querySelectorAll('.urouro-avatar').length).toBe(2);

    pauseUrouroView();
  });

  it('keeps scheduling rAF ticks even if engine.step throws once', () => {
    const rafCallbacks = [];
    window.requestAnimationFrame = vi.fn((cb) => {
      rafCallbacks.push(cb);
      return rafCallbacks.length;
    });
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();
    const controller = _getUrouroControllerForTest();
    const stepSpy = vi.spyOn(controller.engine, 'step').mockImplementationOnce(() => {
      throw new Error('boom');
    });

    const tick = rafCallbacks.shift();
    expect(() => tick(1000)).not.toThrow();
    expect(stepSpy).toHaveBeenCalledTimes(1);
    expect(rafCallbacks.length).toBe(1);

    pauseUrouroView();
  });

  it('toggles body.urouro-active on resume and pause', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    expect(document.body.classList.contains('urouro-active')).toBe(false);

    resumeUrouroView();
    expect(document.body.classList.contains('urouro-active')).toBe(true);

    pauseUrouroView();
    expect(document.body.classList.contains('urouro-active')).toBe(false);
  });

  it('enforces CSS regressions for sky canvas, mesh glows, zero drop-shadow, and urouro-active glass-off', () => {
    const urouroCss = readFileSync(join(process.cwd(), 'src/styles/features/urouro.css'), 'utf8');
    const composerCss = readFileSync(join(process.cwd(), 'src/styles/features/composer.css'), 'utf8');
    const ptrCss = readFileSync(join(process.cwd(), 'src/styles/components/pull-to-refresh.css'), 'utf8');
    const topbarCss = readFileSync(join(process.cwd(), 'src/styles/layout/topbar.css'), 'utf8');
    const tabCss = readFileSync(join(process.cwd(), 'src/styles/layout/tab.css'), 'utf8');
    const modalCss = readFileSync(join(process.cwd(), 'src/styles/components/modal.css'), 'utf8');

    expect(urouroCss).toContain('.urouro-sky-canvas');
    expect(urouroCss).not.toContain('.urouro-sky-particle');
    expect(urouroCss).not.toContain('@keyframes urouro-sky-fall');
    expect(urouroCss).not.toContain('@keyframes urouro-rain-fall');
    expect(urouroCss).not.toContain('drop-shadow(');

    const skyIdleBlock = urouroCss.match(/\.urouro-sky-layer\.is-idle \{([^}]*)\}/)?.[1] || '';
    expect(skyIdleBlock).toContain('display: none;');

    const lanternBeforeBlock = urouroCss.match(/\.urouro-stage\[data-sky='night'\] \.urouro-equip\.is-lantern::before \{([^}]*)\}/)?.[1] || '';
    expect(lanternBeforeBlock).toContain('radial-gradient');
    expect(lanternBeforeBlock).toContain('urouro-lantern-flicker');
    expect(lanternBeforeBlock).not.toContain('filter:');

    const starBlock = urouroCss.match(/\.urouro-stage\[data-sky='night'\] \.urouro-equip\.is-star-hairpin \{([^}]*)\}/)?.[1] || '';
    expect(starBlock).not.toContain('animation:');
    const starBeforeBlock = urouroCss.match(/\.urouro-stage\[data-sky='night'\] \.urouro-equip\.is-star-hairpin::before \{([^}]*)\}/)?.[1] || '';
    expect(starBeforeBlock).toContain('radial-gradient');
    expect(starBeforeBlock).toContain('urouro-star-halo-twinkle');
    expect(starBeforeBlock).not.toContain('filter:');

    const equipSvgBlock = urouroCss.match(/\.urouro-equip svg \{([^}]*)\}/)?.[1] || '';
    expect(equipSvgBlock).not.toContain('filter:');
    // 報酬帽子SVGは装備枠いっぱい（1.5emだと枠からはみ出して右にずれる）
    expect(urouroCss).toContain('.urouro-equip.is-sumo-eboshi svg');
    expect(urouroCss).toMatch(/\.urouro-equip\.is-sumo-tsuna svg \{\s*width: 100%;/);

    const urouroHiddenComposer = urouroCss.match(/body:has\(#feed-urouro\.active\):not\(\.urouro-composer-open\) #composer \{([^}]*)\}/)?.[1] || '';
    expect(urouroHiddenComposer).toContain('backdrop-filter: none !important;');
    expect(urouroHiddenComposer).toContain('-webkit-backdrop-filter: none !important;');

    const composerHiddenBlock = composerCss.match(/#composer\[hidden\] \{([^}]*)\}/)?.[1] || '';
    expect(composerHiddenBlock).toContain('backdrop-filter: none !important;');
    expect(composerHiddenBlock).toContain('-webkit-backdrop-filter: none !important;');

    const topbarBtnBlock = topbarCss.match(/\.topbar button, \.topbar \.secondary, \.topbar a\.secondary \{([^}]*)\}/)?.[1] || '';
    expect(topbarBtnBlock).not.toContain('backdrop-filter');

    const composerSecBlock = composerCss.match(/#composer\.composer-floating button\.secondary,\s*#composer\.floating button\.secondary \{([^}]*)\}/)?.[1] || '';
    expect(composerSecBlock).not.toContain('backdrop-filter');

    expect(topbarCss).toContain('body.urouro-active .topbar');
    expect(tabCss).toContain('body.urouro-active .tabs');
    expect(composerCss).toContain('body.urouro-active #composer.composer-floating');
    expect(ptrCss).toContain('.ptr-indicator:not(.ptr-pulling):not(.ptr-refreshing)');
    expect(ptrCss).toContain('body.no-glass-effect .ptr-indicator');
    expect(ptrCss).toContain('body.urouro-active .ptr-indicator');
    expect(modalCss).toContain('body.urouro-active .modal');
    const ptrBaseBlock = ptrCss.match(/\.ptr-indicator \{([^}]*)\}/)?.[1] || '';
    expect(ptrBaseBlock).not.toContain('backdrop-filter');
  });
});

describe('urouro bubble speech button', () => {
  let origSpeechSynthesis;
  let origUtterance;

  function installFakeSpeech() {
    const spoken = [];
    const cancel = vi.fn();
    class FakeUtterance {
      constructor(text) {
        this.text = text;
        this.lang = '';
        this.voice = null;
        this.pitch = 1;
        this.rate = 1;
        this.volume = 1;
        this.onend = null;
        this.onerror = null;
      }
    }
    const speechSynthesis = {
      speak: vi.fn((utt) => spoken.push(utt)),
      cancel,
      getVoices: vi.fn(() => [{ name: 'Kyoko', lang: 'ja-JP', localService: true, default: true }]),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn()
    };
    window.speechSynthesis = speechSynthesis;
    window.SpeechSynthesisUtterance = FakeUtterance;
    return { spoken, cancel, speechSynthesis };
  }

  beforeEach(() => {
    origSpeechSynthesis = window.speechSynthesis;
    origUtterance = window.SpeechSynthesisUtterance;
    document.body.innerHTML = '';
    localStorage.removeItem('urouro-speech-settings');
    _resetUrouroControllerForTest();
  });

  afterEach(() => {
    _resetUrouroControllerForTest();
    document.body.innerHTML = '';
    document.body.className = '';
    localStorage.removeItem('urouro-speech-settings');
    vi.useRealTimers();
    if (origSpeechSynthesis === undefined) delete window.speechSynthesis;
    else window.speechSynthesis = origSpeechSynthesis;
    if (origUtterance === undefined) delete window.SpeechSynthesisUtterance;
    else window.SpeechSynthesisUtterance = origUtterance;
  });

  it('hides speaker button when speechSynthesis is unsupported', () => {
    delete window.speechSynthesis;
    delete window.SpeechSynthesisUtterance;
    const container = document.createElement('div');
    document.body.appendChild(container);
    const state = makeState({ pubkey: null });
    initUrouroView(container, state, makeSettingsManager());
    resumeUrouroView();

    const speechBtn = container.querySelector('.urouro-speech-btn');
    expect(speechBtn).not.toBeNull();
    expect(speechBtn.hidden).toBe(true);
    pauseUrouroView();
  });

  it('mounts default-OFF speaker button for guests, reads live and visible bubbles, skips backfill, and clears on pause/hide/source switch', () => {
    const speech = installFakeSpeech();
    const myPk = 'a'.repeat(64);
    const bobPk = 'b'.repeat(64);
    const container = document.createElement('div');
    document.body.appendChild(container);
    const state = makeState({ pubkey: null });
    initUrouroView(container, state, makeSettingsManager());
    resumeUrouroView();

    const composeBtn = container.querySelector('.urouro-compose-btn');
    const speechBtn = container.querySelector('.urouro-speech-btn');
    const iconSrc = (el) => el.querySelector('.urouro-btn-icon')?.dataset.icon;

    expect(speechBtn.parentElement).toBe(container.querySelector('.urouro-stage'));
    expect(composeBtn.nextElementSibling).not.toBe(speechBtn);
    expect(speechBtn.hidden).toBe(false);
    expect(speechBtn.getAttribute('aria-pressed')).toBe('false');
    expect(speechBtn.classList.contains('is-active')).toBe(false);
    expect(iconSrc(speechBtn)).toBe('icon/voice-off.png');

    const controller = _getUrouroControllerForTest();
    const nowSec = Math.floor(Date.now() / 1000);

    // 既定オフの間は読み上げない（画面上の吹き出しとしては保持される）
    controller._handleEngineEvent({
      id: 'vis1',
      kind: 1,
      pubkey: bobPk,
      created_at: nowSec,
      content: 'はじめまして！',
      tags: []
    }, Date.now());
    expect(speech.spoken).toHaveLength(0);

    // ON にすると今出ている吹き出しを即座に読み上げる（初期値: 音量50% / 速度1.0x）
    speechBtn.click();
    expect(speechBtn.getAttribute('aria-pressed')).toBe('true');
    expect(speechBtn.classList.contains('is-active')).toBe(true);
    expect(iconSrc(speechBtn)).toBe('icon/voice-on.png');
    expect(speech.spoken).toHaveLength(1);
    expect(speech.spoken[0].text).toBe('はじめまして！');
    expect(speech.spoken[0].volume).toBe(0.5);
    expect(speech.spoken[0].rate).toBe(1);

    // バックフィル投稿は読み上げない
    controller._handleEngineEvent({
      id: 'bf1',
      kind: 1,
      pubkey: bobPk,
      created_at: nowSec - 60,
      content: '過去の投稿',
      tags: [],
      __backfill: true
    }, Date.now());
    speech.spoken[0].onend();
    expect(speech.spoken).toHaveLength(1);

    // ライブ kind:1 は自動で読み上げる
    controller._handleEngineEvent({
      id: 'live1',
      kind: 1,
      pubkey: bobPk,
      created_at: nowSec + 1,
      content: 'こんにちは https://example.com',
      tags: []
    }, Date.now());
    expect(speech.spoken).toHaveLength(2);
    expect(speech.spoken[1].text).toBe('こんにちは');
    expect(speech.spoken[1].volume).toBe(0.5);
    expect(speech.spoken[1].rate).toBe(1);

    // 多言語更新後もアイコンと aria-label が保たれる
    controller._refreshTranslations();
    expect(iconSrc(speechBtn)).toBe('icon/voice-on.png');
    expect(speechBtn.getAttribute('aria-label')).toBeTruthy();

    // ソース切替（_keepStageAndResubscribe）でキューを止めてクリア
    speech.cancel.mockClear();
    controller._keepStageAndResubscribe();
    expect(speech.cancel).toHaveBeenCalledTimes(1);

    // visibilitychange (hidden) でもクリア
    speech.cancel.mockClear();
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(speech.cancel).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, 'hidden', { value: false, configurable: true });

    // OFF でキャンセル＆状態リセット
    speech.cancel.mockClear();
    speechBtn.click();
    expect(speechBtn.getAttribute('aria-pressed')).toBe('false');
    expect(speechBtn.classList.contains('is-active')).toBe(false);
    expect(iconSrc(speechBtn)).toBe('icon/voice-off.png');
    expect(speech.cancel).toHaveBeenCalledTimes(1);

    // 再度 ON → pause() でもクリアされる
    speechBtn.click();
    speech.cancel.mockClear();
    pauseUrouroView();
    expect(speech.cancel).toHaveBeenCalledTimes(1);

    // 念のためログイン済み状態変数の参照
    expect(myPk).toHaveLength(64);
  });

  it('opens speech settings via right-click and long-press, persists volume/rate, previews while OFF, resets, and closes on stage/Esc/pause', () => {
    vi.useFakeTimers();
    const speech = installFakeSpeech();
    const container = document.createElement('div');
    document.body.appendChild(container);
    const state = makeState({ pubkey: null });
    initUrouroView(container, state, makeSettingsManager());
    resumeUrouroView();

    const speechBtn = container.querySelector('.urouro-speech-btn');
    const panel = container.querySelector('.urouro-speech-panel');
    const stage = container.querySelector('.urouro-stage');
    const volInput = container.querySelector('#urouro-speech-volume');
    const rateInput = container.querySelector('#urouro-speech-rate');
    const voiceField = container.querySelector('.urouro-speech-voice-field');
    const previewBtn = container.querySelector('.urouro-speech-preview-btn');
    const resetBtn = container.querySelector('.urouro-speech-reset-btn');
    const values = () => [...container.querySelectorAll('.urouro-speech-value')].map(el => el.textContent);

    expect(panel).not.toBeNull();
    expect(panel.hidden).toBe(true);
    expect(voiceField.hidden).toBe(true);
    expect(volInput.value).toBe('50');
    expect(rateInput.value).toBe('1');
    expect(values()).toEqual(['50%', '1.0×']);

    // 右クリックで開閉できる
    speechBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(panel.hidden).toBe(false);
    speechBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(panel.hidden).toBe(true);

    // 長押し（600ms）で開き、直後の click では読み上げ ON にしない
    speechBtn.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    vi.advanceTimersByTime(600);
    expect(panel.hidden).toBe(false);
    speechBtn.click();
    expect(speechBtn.getAttribute('aria-pressed')).toBe('false');

    // スライダー変更で表示・localStorage・試聴に反映（OFFのまま試聴できる）
    volInput.value = '80';
    volInput.dispatchEvent(new Event('input', { bubbles: true }));
    rateInput.value = '1.25';
    rateInput.dispatchEvent(new Event('input', { bubbles: true }));
    expect(values()).toEqual(['80%', '1.25×']);
    expect(JSON.parse(localStorage.getItem('urouro-speech-settings'))).toEqual({
      volume: 0.8,
      rate: 1.25,
      voices: { ja: '', en: '' }
    });

    previewBtn.click();
    expect(speech.spoken).toHaveLength(1);
    expect(speech.spoken[0].volume).toBe(0.8);
    expect(speech.spoken[0].rate).toBe(1.25);

    // 通常のライブ読み上げにも反映される
    const controller = _getUrouroControllerForTest();
    speechBtn.click();
    controller._handleEngineEvent({
      id: 'styled1',
      kind: 1,
      pubkey: 'c'.repeat(64),
      created_at: Math.floor(Date.now() / 1000),
      content: 'テスト発話',
      tags: []
    }, Date.now());
    expect(speech.spoken[speech.spoken.length - 1].volume).toBe(0.8);
    expect(speech.spoken[speech.spoken.length - 1].rate).toBe(1.25);

    // リセットで 50% / 1.0× に戻る
    resetBtn.click();
    expect(volInput.value).toBe('50');
    expect(rateInput.value).toBe('1');
    expect(values()).toEqual(['50%', '1.0×']);
    expect(JSON.parse(localStorage.getItem('urouro-speech-settings'))).toEqual({
      volume: 0.5,
      rate: 1,
      voices: { ja: '', en: '' }
    });

    // ステージクリック・Esc・pause() で閉じる
    stage.click();
    expect(panel.hidden).toBe(true);

    speechBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(panel.hidden).toBe(false);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(panel.hidden).toBe(true);

    speechBtn.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    expect(panel.hidden).toBe(false);
    pauseUrouroView();
    expect(panel.hidden).toBe(true);
  });

  it('shows voice selector when >= 2 voices exist, filters ja vs en-US, persists per language, and resets', () => {
    const origLang = document.documentElement.lang;
    const voices = [
      { name: 'Kyoko', voiceURI: 'ja-kyoko', lang: 'ja-JP', localService: true, default: true },
      { name: 'Google 日本語', voiceURI: 'ja-google', lang: 'ja-JP', localService: false, default: false },
      { name: 'Samantha', voiceURI: 'en-samantha', lang: 'en-US', localService: true, default: true },
      { name: 'Alex', voiceURI: 'en-alex', lang: 'en-US', localService: true, default: false },
      { name: 'Daniel', voiceURI: 'en-daniel', lang: 'en-GB', localService: true, default: false }
    ];
    const speech = installFakeSpeech();
    speech.speechSynthesis.getVoices.mockReturnValue(voices);

    try {
      document.documentElement.lang = 'ja';
      const container = document.createElement('div');
      document.body.appendChild(container);
      initUrouroView(container, makeState({ pubkey: null }), makeSettingsManager());
      resumeUrouroView();

      const voiceField = container.querySelector('.urouro-speech-voice-field');
      const voiceSelect = container.querySelector('#urouro-speech-voice');
      const previewBtn = container.querySelector('.urouro-speech-preview-btn');
      const resetBtn = container.querySelector('.urouro-speech-reset-btn');
      const speechBtn = container.querySelector('.urouro-speech-btn');

      expect(voiceField.hidden).toBe(false);
      expect([...voiceSelect.options].map(o => o.value)).toEqual(['', 'ja-kyoko', 'ja-google']);

      // 日本語音声を選んで保存・試聴・ライブ発話に反映
      voiceSelect.value = 'ja-google';
      voiceSelect.dispatchEvent(new Event('change', { bubbles: true }));
      expect(JSON.parse(localStorage.getItem('urouro-speech-settings')).voices).toEqual({
        ja: 'ja-google',
        en: ''
      });
      previewBtn.click();
      expect(speech.spoken[0].voice.voiceURI).toBe('ja-google');

      // 英語 UI に切り替えると en-US のみ表示（en-GB は除外）
      const controller = _getUrouroControllerForTest();
      document.documentElement.lang = 'en';
      controller._refreshTranslations();
      expect([...voiceSelect.options].map(o => o.value)).toEqual(['', 'en-samantha', 'en-alex']);

      voiceSelect.value = 'en-alex';
      voiceSelect.dispatchEvent(new Event('change', { bubbles: true }));
      expect(JSON.parse(localStorage.getItem('urouro-speech-settings')).voices).toEqual({
        ja: 'ja-google',
        en: 'en-alex'
      });

      speechBtn.click();
      controller._handleEngineEvent({
        id: 'en1',
        kind: 1,
        pubkey: 'd'.repeat(64),
        created_at: Math.floor(Date.now() / 1000),
        content: 'Hello world',
        tags: []
      }, Date.now());
      expect(speech.spoken[speech.spoken.length - 1].voice.voiceURI).toBe('en-alex');

      // リセットで両言語とも自動に戻る
      resetBtn.click();
      expect(voiceSelect.value).toBe('');
      expect(JSON.parse(localStorage.getItem('urouro-speech-settings')).voices).toEqual({
        ja: '',
        en: ''
      });
    } finally {
      document.documentElement.lang = origLang;
    }
  });
});

