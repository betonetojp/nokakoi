// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  subOnce: vi.fn(),
  unsub: vi.fn(),
  loadProfile: vi.fn().mockResolvedValue(null),
  evaluateMuteState: vi.fn(() => ({ isMuted: false, muteApply: false })),
  shouldDisplayGlobalEvent: vi.fn(() => true),
  resolveGlobalRelays: vi.fn(() => ['wss://relay-jp.nostr.wirednet.jp/']),
  showEventModal: vi.fn(),
  cacheEvent: vi.fn()
}));

vi.mock('../../core/relay.js', () => ({
  subOnce: mocks.subOnce,
  getReadRelays: vi.fn((relays) => (relays || []).filter(r => r && r.read !== false).map(r => typeof r === 'string' ? r : r.url)),
  normalizeRelayUrl: vi.fn((u) => {
    const s = String(u || '').trim();
    return s.endsWith('/') ? s : `${s}/`;
  }),
  defaultJaRelayUrl: 'wss://relay-jp.nostr.wirednet.jp',
  defaultIntlRelayUrl: 'wss://nos.lol',
  defaultRelays: [
    { url: 'wss://nos.lol', read: true, write: true },
    { url: 'wss://relay-jp.nostr.wirednet.jp', read: true, write: true },
    { url: 'wss://yabu.me', read: true, write: true }
  ]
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
  resolveGlobalRelays: mocks.resolveGlobalRelays
}));

vi.mock('../../ui/modals/event-modal.js', () => ({
  showEventModal: mocks.showEventModal
}));

vi.mock('../post/actions.js', () => ({
  reactToEvent: vi.fn(),
  repostEvent: vi.fn()
}));

vi.mock('../post/composer.js', () => ({
  setReplyTarget: vi.fn()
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

function makeSettingsManager() {
  return {
    settings: {},
    get: vi.fn(() => null)
  };
}

describe('urouro-view', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    document.body.innerHTML = '<div id="feed-urouro" class="feed active"></div>';
    window.requestAnimationFrame = vi.fn(() => 1);
    window.cancelAnimationFrame = vi.fn();

    mocks.subOnce.mockImplementation(() => mocks.unsub);
  });

  afterEach(() => {
    _resetUrouroControllerForTest();
    document.body.className = '';
    window.history.replaceState({}, '', '/');
  });

  it('defaults to relay mode when logged out with home button disabled, and unsubscribes on pause', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    expect(isUrouroActive()).toBe(true);
    const homeBtn = container.querySelector('.urouro-source-btn[data-source="home"]');
    const relayBtn = container.querySelector('.urouro-source-btn[data-source="relay"]');
    expect(homeBtn.disabled).toBe(true);
    expect(relayBtn.classList.contains('is-active')).toBe(true);

    expect(mocks.subOnce).toHaveBeenCalledTimes(1);
    const [subState, subKey, filters, onEvent] = mocks.subOnce.mock.calls[0];
    expect(subState).toBe(state);
    expect(subKey).toBe('urouro_live');
    expect(filters[0].kinds).toEqual([1, 7]);
    expect(typeof filters[0].since).toBe('number');

    // ライブ投稿が届くとアバターがステージに表示される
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

  it('defaults to home mode when logged in and supports switching to single or custom relay', () => {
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
    expect(homeBtn.disabled).toBe(false);
    expect(homeBtn.classList.contains('is-active')).toBe(true);
    expect(mocks.subOnce).toHaveBeenCalledWith(
      state,
      'urouro_live',
      expect.arrayContaining([
        expect.objectContaining({ kinds: [1, 7], authors: ['b'.repeat(64), myPk] }),
        expect.objectContaining({ kinds: [1, 7], '#p': [myPk] })
      ]),
      expect.any(Function),
      ['wss://yabu.me', 'wss://nos.lol']
    );

    // リレーモードへ切り替え + 単一リレー選択
    container.querySelector('.urouro-source-btn[data-source="relay"]').click();
    const select = container.querySelector('.urouro-relay-select');
    select.value = 'wss://yabu.me/';
    select.dispatchEvent(new Event('change'));

    const lastCall = mocks.subOnce.mock.calls.at(-1);
    expect(lastCall[4]).toEqual(['wss://yabu.me/']);

    // カスタムリレーバリデーションと接続
    select.value = '__custom__';
    select.dispatchEvent(new Event('change'));
    const customInput = container.querySelector('.urouro-custom-input');
    const applyBtn = container.querySelector('.urouro-custom-apply');
    const errorEl = container.querySelector('.urouro-custom-error');

    customInput.value = 'http://invalid.example.com';
    applyBtn.click();
    expect(errorEl.hidden).toBe(false);

    customInput.value = 'wss://custom.relay.example';
    applyBtn.click();
    expect(errorEl.hidden).toBe(true);
    expect(mocks.subOnce.mock.calls.at(-1)[4]).toEqual(['wss://custom.relay.example/']);
  });

  it('toggles fullscreen and exits on Escape or pause', () => {
    const state = makeState({ pubkey: null });
    const sm = makeSettingsManager();
    getAppState.mockReturnValue(state);
    getSettingsManager.mockReturnValue(sm);

    const container = document.getElementById('feed-urouro');
    initUrouroView(container, state, sm);
    resumeUrouroView();

    const shell = container.querySelector('.urouro-shell');
    const fsBtn = container.querySelector('.urouro-fullscreen-btn');
    fsBtn.click();
    expect(shell.classList.contains('urouro-fullscreen')).toBe(true);
    expect(document.body.classList.contains('urouro-fullscreen-open')).toBe(true);

    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(shell.classList.contains('urouro-fullscreen')).toBe(false);
    expect(document.body.classList.contains('urouro-fullscreen-open')).toBe(false);

    fsBtn.click();
    expect(shell.classList.contains('urouro-fullscreen')).toBe(true);
    pauseUrouroView();
    expect(shell.classList.contains('urouro-fullscreen')).toBe(false);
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
});
