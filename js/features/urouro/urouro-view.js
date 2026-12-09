// ============================================================================
// うろうろ: ライブ専用アバター広場ビュー & ライフサイクル管理
// ============================================================================

import {
  subOnce,
  getReadRelays,
  normalizeRelayUrl,
  defaultJaRelayUrl,
  defaultIntlRelayUrl,
  defaultRelays
} from '../../core/relay.js';
import { getAppState, getSettingsManager } from '../../core/app-context.js';
import { getNip19 } from '../../core/nostr-compat.js';
import { cacheEvent } from '../../core/state.js';
import { loadProfile, nameFromMeta, npubShort } from '../profile/profile.js';
import { evaluateMuteState } from '../../ui/renderers/render-helpers.js';
import { shouldDisplayGlobalEvent } from '../timeline/lang-filter.js';
import { resolveGlobalRelays } from '../timeline/feed-manager.js';
import { showEventModal } from '../../ui/modals/event-modal.js';
import { reactToEvent, repostEvent } from '../post/actions.js';
import { setReplyTarget } from '../post/composer.js';
import { t } from '../../utils/i18n.js';
import { UrouroEngine } from './urouro-engine.js';
import { UrouroRenderer } from './urouro-avatar-dom.js';

const PRESET_RELAYS = [
  defaultJaRelayUrl,
  'wss://yabu.me',
  defaultIntlRelayUrl
];

const MODE_GLOBAL = '__global__';
const MODE_CUSTOM = '__custom__';

const FALLBACK_TEXT = {
  'urouro.source.home': 'ホーム',
  'urouro.source.relay': 'リレー',
  'urouro.relay.global': 'グローバル設定',
  'urouro.relay.custom': 'カスタムリレー…',
  'urouro.relay.customPlaceholder': 'wss://relay.example.com',
  'urouro.relay.connect': '接続',
  'urouro.relay.invalidUrl': 'wss:// または ws:// で始まるリレーURLを入力してください',
  'urouro.live': 'LIVE',
  'urouro.count': '{count}人',
  'urouro.waiting': 'だれかが話すのを待っています…（ライブのみ）',
  'urouro.loadingFollows': 'フォロー一覧を読み込み中…',
  'urouro.noFollows': 'フォロー中のアカウントがまだいません',
  'urouro.switchToRelay': 'リレーで見てみる',
  'urouro.fullscreen': '全画面',
  'urouro.exitFullscreen': 'もどる',
  'urouro.loginRequiredForHome': 'ホーム表示にはログインが必要です'
};

function tr(key, params) {
  const val = t(key, params);
  if (val && val !== key) return val;
  let fallback = FALLBACK_TEXT[key] || key;
  if (params && typeof params === 'object') {
    for (const k of Object.keys(params)) {
      fallback = fallback.split(`{${k}}`).join(String(params[k]));
    }
  }
  return fallback;
}

function getCurrentPubkey(state) {
  try {
    const pk = (state && state.pubkey) || (typeof localStorage !== 'undefined' ? localStorage.getItem('pubkey') : '');
    return pk ? String(pk).trim().toLowerCase() : '';
  } catch (_e) {
    return '';
  }
}

function normalizeWsUrl(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!/^wss?:\/\//i.test(trimmed)) return '';
  try {
    const u = new URL(trimmed);
    if (u.protocol !== 'wss:' && u.protocol !== 'ws:') return '';
    return normalizeRelayUrl(u.toString()) || u.toString();
  } catch (_e) {
    return '';
  }
}

function parseQueryRelayParam() {
  try {
    if (typeof window === 'undefined' || !window.location) return '';
    const params = new URLSearchParams(window.location.search || '');
    const relay = params.get('relay');
    return relay ? normalizeWsUrl(relay) : '';
  } catch (_e) {
    return '';
  }
}

function collectRelayOptions(state) {
  const seen = new Set();
  const list = [];

  const pushRelay = (url) => {
    const norm = normalizeRelayUrl(url) || String(url || '').trim();
    if (!norm || !/^wss?:\/\//i.test(norm)) return;
    const key = norm.replace(/\/+$/, '').toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    list.push(norm);
  };

  const stateRelays = state && Array.isArray(state.relays) ? state.relays : [];
  for (const r of stateRelays) {
    const obj = typeof r === 'string' ? { url: r, read: true } : r;
    if (obj && obj.read !== false && obj.url) {
      pushRelay(obj.url);
    }
  }

  for (const r of PRESET_RELAYS) {
    if (r) pushRelay(r);
  }

  if (Array.isArray(defaultRelays)) {
    for (const r of defaultRelays) {
      if (r && r.url) pushRelay(r.url);
    }
  }

  return list;
}

class UrouroController {
  constructor() {
    this.container = null;
    this.state = null;
    this.settingsManager = null;

    this.shellEl = null;
    this.stageEl = null;
    this.emptyHintEl = null;
    this.emptyTextEl = null;
    this.emptySwitchBtn = null;
    this.statusTextEl = null;
    this.homeBtn = null;
    this.relayBtn = null;
    this.relayControlsEl = null;
    this.relaySelect = null;
    this.customWrapEl = null;
    this.customInput = null;
    this.customApplyBtn = null;
    this.customErrorEl = null;
    this.fullscreenBtn = null;

    this.engine = null;
    this.renderer = null;

    this.active = false;
    this.isFullscreen = false;
    this.source = 'relay';
    this.userChoseSource = false;
    this.selectedRelayOption = MODE_GLOBAL;
    this.customRelayUrl = '';

    this._unsub = null;
    this._poolRetryTimer = null;
    this._poolRetryCount = 0;
    this._rafId = null;
    this._lastFrameTs = 0;
    this._resizeObserver = null;
    this._boundListeners = false;
    this._profileFetchInFlight = new Set();
    this._lastStatusCount = -1;
    this._lastEmptyState = null;

    this._onResize = () => this._measureStage();
    this._onKeyDown = (e) => {
      if (e.key === 'Escape' && this.isFullscreen) {
        this.setFullscreen(false);
      }
    };
    this._onVisibilityChange = () => {
      if (!this.active) return;
      if (typeof document !== 'undefined' && document.hidden) {
        this._stopLoop();
      } else {
        this._lastFrameTs = 0;
        this._startLoop();
      }
    };
    this._onFollowsUpdated = () => {
      if (!this.active) return;
      this._syncToolbarState();
      if (this.source === 'home') {
        this._resubscribe();
      }
    };
    this._onEventPublished = (e) => {
      if (!this.active || !this.engine) return;
      const ev = e && e.detail ? e.detail.event : null;
      if (!ev) return;
      const copy = { ...ev, __localPublished: true };
      if (this.engine.handleEvent(copy, Date.now())) {
        this._requestProfileForPubkey(copy.pubkey);
        this._syncUiAfterStep();
      }
    };
    this._onI18nUpdated = () => {
      this._refreshTranslations();
    };
  }

  init(container, state, settingsManager) {
    if (!container) return;
    this.container = container;
    this.state = state || getAppState();
    this.settingsManager = settingsManager || getSettingsManager();

    const queryRelay = parseQueryRelayParam();
    const loggedIn = !!getCurrentPubkey(this.state);

    if (queryRelay) {
      this.source = 'relay';
      this.userChoseSource = true;
      const options = collectRelayOptions(this.state);
      const matched = options.find(u => u.replace(/\/+$/, '').toLowerCase() === queryRelay.replace(/\/+$/, '').toLowerCase());
      if (matched) {
        this.selectedRelayOption = matched;
      } else {
        this.selectedRelayOption = MODE_CUSTOM;
        this.customRelayUrl = queryRelay;
      }
    } else if (!this.userChoseSource) {
      this.source = loggedIn ? 'home' : 'relay';
    }

    if (!this.shellEl || !container.contains(this.shellEl)) {
      this._buildDom(container);
    }

    if (!this.engine) {
      this.engine = new UrouroEngine({ width: 800, height: 520 });
    }
    if (!this.renderer || this.renderer.stageEl !== this.stageEl) {
      if (this.renderer) this.renderer.destroy();
      this.renderer = new UrouroRenderer(this.stageEl, {
        resolveProfile: (pk) => this._resolveProfile(pk),
        onOpenEvent: (ev) => this._openEvent(ev),
        onOpenProfile: (pk) => this._openProfile(pk)
      });
    }

    this._bindGlobalListeners();
    this._populateRelaySelect();
    this._syncToolbarState();
    this._refreshTranslations();
    this._measureStage();
  }

  _buildDom(container) {
    container.innerHTML = '';

    const shell = document.createElement('div');
    shell.className = 'urouro-shell';

    const toolbar = document.createElement('div');
    toolbar.className = 'urouro-toolbar';

    const leftGroup = document.createElement('div');
    leftGroup.className = 'urouro-toolbar-left';

    const sourceGroup = document.createElement('div');
    sourceGroup.className = 'urouro-source-switch';
    sourceGroup.setAttribute('role', 'group');

    const homeBtn = document.createElement('button');
    homeBtn.type = 'button';
    homeBtn.className = 'urouro-source-btn';
    homeBtn.dataset.source = 'home';

    const relayBtn = document.createElement('button');
    relayBtn.type = 'button';
    relayBtn.className = 'urouro-source-btn';
    relayBtn.dataset.source = 'relay';

    sourceGroup.appendChild(homeBtn);
    sourceGroup.appendChild(relayBtn);
    leftGroup.appendChild(sourceGroup);

    const relayControls = document.createElement('div');
    relayControls.className = 'urouro-relay-controls';

    const relaySelect = document.createElement('select');
    relaySelect.className = 'urouro-relay-select';
    relayControls.appendChild(relaySelect);

    const customWrap = document.createElement('div');
    customWrap.className = 'urouro-custom-relay';
    customWrap.hidden = true;

    const customInput = document.createElement('input');
    customInput.type = 'text';
    customInput.className = 'urouro-custom-input';
    customInput.autocomplete = 'off';
    customInput.spellcheck = false;

    const customApplyBtn = document.createElement('button');
    customApplyBtn.type = 'button';
    customApplyBtn.className = 'urouro-custom-apply';

    const customError = document.createElement('span');
    customError.className = 'urouro-custom-error';
    customError.hidden = true;

    customWrap.appendChild(customInput);
    customWrap.appendChild(customApplyBtn);
    customWrap.appendChild(customError);
    relayControls.appendChild(customWrap);
    leftGroup.appendChild(relayControls);

    const rightGroup = document.createElement('div');
    rightGroup.className = 'urouro-toolbar-right';

    const statusBadge = document.createElement('div');
    statusBadge.className = 'urouro-status';
    const statusDot = document.createElement('span');
    statusDot.className = 'urouro-status-dot';
    statusDot.setAttribute('aria-hidden', 'true');
    const statusText = document.createElement('span');
    statusText.className = 'urouro-status-text';
    statusBadge.appendChild(statusDot);
    statusBadge.appendChild(statusText);

    const fullscreenBtn = document.createElement('button');
    fullscreenBtn.type = 'button';
    fullscreenBtn.className = 'urouro-fullscreen-btn';

    rightGroup.appendChild(statusBadge);
    rightGroup.appendChild(fullscreenBtn);

    toolbar.appendChild(leftGroup);
    toolbar.appendChild(rightGroup);

    const stageWrap = document.createElement('div');
    stageWrap.className = 'urouro-stage-wrap';

    const stage = document.createElement('div');
    stage.className = 'urouro-stage';

    const emptyHint = document.createElement('div');
    emptyHint.className = 'urouro-empty-hint';

    const emptyCloud = document.createElement('div');
    emptyCloud.className = 'urouro-empty-cloud';

    const emptyText = document.createElement('p');
    emptyText.className = 'urouro-empty-text';

    const emptySwitchBtn = document.createElement('button');
    emptySwitchBtn.type = 'button';
    emptySwitchBtn.className = 'urouro-empty-switch';
    emptySwitchBtn.hidden = true;

    emptyCloud.appendChild(emptyText);
    emptyCloud.appendChild(emptySwitchBtn);
    emptyHint.appendChild(emptyCloud);
    stage.appendChild(emptyHint);
    stageWrap.appendChild(stage);

    shell.appendChild(toolbar);
    shell.appendChild(stageWrap);
    container.appendChild(shell);

    this.shellEl = shell;
    this.stageEl = stage;
    this.emptyHintEl = emptyHint;
    this.emptyTextEl = emptyText;
    this.emptySwitchBtn = emptySwitchBtn;
    this.statusTextEl = statusText;
    this.homeBtn = homeBtn;
    this.relayBtn = relayBtn;
    this.relayControlsEl = relayControls;
    this.relaySelect = relaySelect;
    this.customWrapEl = customWrap;
    this.customInput = customInput;
    this.customApplyBtn = customApplyBtn;
    this.customErrorEl = customError;
    this.fullscreenBtn = fullscreenBtn;

    homeBtn.addEventListener('click', () => {
      if (!getCurrentPubkey(this.state)) return;
      this.userChoseSource = true;
      if (this.source !== 'home') {
        this.source = 'home';
        this._syncToolbarState();
        this._resetStageAndResubscribe();
      }
    });

    relayBtn.addEventListener('click', () => {
      this.userChoseSource = true;
      if (this.source !== 'relay') {
        this.source = 'relay';
        this._syncToolbarState();
        this._resetStageAndResubscribe();
      }
    });

    emptySwitchBtn.addEventListener('click', () => {
      this.userChoseSource = true;
      this.source = 'relay';
      this._syncToolbarState();
      this._resetStageAndResubscribe();
    });

    relaySelect.addEventListener('change', () => {
      this.selectedRelayOption = relaySelect.value;
      this.customErrorEl.hidden = true;
      this._syncToolbarState();
      if (this.selectedRelayOption !== MODE_CUSTOM) {
        this._resetStageAndResubscribe();
      } else if (this.customInput) {
        this.customInput.focus();
      }
    });

    const applyCustom = () => {
      const normalized = normalizeWsUrl(this.customInput.value);
      if (!normalized) {
        this.customErrorEl.textContent = tr('urouro.relay.invalidUrl');
        this.customErrorEl.hidden = false;
        return;
      }
      this.customErrorEl.hidden = true;
      this.customRelayUrl = normalized;
      this.customInput.value = normalized;
      this._resetStageAndResubscribe();
    };

    customApplyBtn.addEventListener('click', applyCustom);
    customInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        applyCustom();
      }
    });

    fullscreenBtn.addEventListener('click', () => {
      this.setFullscreen(!this.isFullscreen);
    });

    if (typeof ResizeObserver !== 'undefined') {
      try {
        if (this._resizeObserver) this._resizeObserver.disconnect();
        this._resizeObserver = new ResizeObserver(() => this._measureStage());
        this._resizeObserver.observe(stage);
      } catch (_e) { }
    }
  }

  _bindGlobalListeners() {
    if (this._boundListeners || typeof window === 'undefined') return;
    this._boundListeners = true;
    window.addEventListener('resize', this._onResize);
    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('nokakoi:followsUpdated', this._onFollowsUpdated);
    window.addEventListener('nokakoi:eventPublished', this._onEventPublished);
    window.addEventListener('i18n:updated', this._onI18nUpdated);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this._onVisibilityChange);
    }
  }

  _populateRelaySelect() {
    if (!this.relaySelect) return;
    const prevValue = this.selectedRelayOption;
    const relays = collectRelayOptions(this.state);

    this.relaySelect.innerHTML = '';

    const globalOpt = document.createElement('option');
    globalOpt.value = MODE_GLOBAL;
    globalOpt.textContent = tr('urouro.relay.global');
    this.relaySelect.appendChild(globalOpt);

    for (const url of relays) {
      const opt = document.createElement('option');
      opt.value = url;
      opt.textContent = url.replace(/^wss?:\/\//i, '').replace(/\/+$/, '');
      this.relaySelect.appendChild(opt);
    }

    const customOpt = document.createElement('option');
    customOpt.value = MODE_CUSTOM;
    customOpt.textContent = tr('urouro.relay.custom');
    this.relaySelect.appendChild(customOpt);

    const hasPrev = Array.from(this.relaySelect.options).some(o => o.value === prevValue);
    this.selectedRelayOption = hasPrev ? prevValue : MODE_GLOBAL;
    this.relaySelect.value = this.selectedRelayOption;

    if (this.customInput && this.customRelayUrl && !this.customInput.value) {
      this.customInput.value = this.customRelayUrl;
    }
  }

  _refreshTranslations() {
    if (this.homeBtn) this.homeBtn.textContent = tr('urouro.source.home');
    if (this.relayBtn) this.relayBtn.textContent = tr('urouro.source.relay');
    if (this.customInput) this.customInput.placeholder = tr('urouro.relay.customPlaceholder');
    if (this.customApplyBtn) this.customApplyBtn.textContent = tr('urouro.relay.connect');
    if (this.emptySwitchBtn) this.emptySwitchBtn.textContent = tr('urouro.switchToRelay');
    if (this.fullscreenBtn) {
      this.fullscreenBtn.textContent = this.isFullscreen ? tr('urouro.exitFullscreen') : tr('urouro.fullscreen');
    }
    this._populateRelaySelect();
    this._syncEmptyAndStatus(true);
  }

  _syncToolbarState() {
    const loggedIn = !!getCurrentPubkey(this.state);
    if (!loggedIn && this.source === 'home') {
      this.source = 'relay';
    } else if (loggedIn && !this.userChoseSource && this.source !== 'home') {
      this.source = 'home';
    }

    if (this.homeBtn) {
      this.homeBtn.disabled = !loggedIn;
      this.homeBtn.classList.toggle('is-active', this.source === 'home');
      this.homeBtn.title = loggedIn ? '' : tr('urouro.loginRequiredForHome');
    }
    if (this.relayBtn) {
      this.relayBtn.classList.toggle('is-active', this.source === 'relay');
    }
    if (this.relayControlsEl) {
      this.relayControlsEl.hidden = this.source !== 'relay';
    }
    if (this.customWrapEl) {
      this.customWrapEl.hidden = this.source !== 'relay' || this.selectedRelayOption !== MODE_CUSTOM;
    }
    if (this.fullscreenBtn) {
      this.fullscreenBtn.textContent = this.isFullscreen ? tr('urouro.exitFullscreen') : tr('urouro.fullscreen');
      this.fullscreenBtn.setAttribute('aria-pressed', this.isFullscreen ? 'true' : 'false');
    }

    this._syncEmptyAndStatus(true);
  }

  _measureStage() {
    if (!this.stageEl || !this.engine) return;
    const rect = this.stageEl.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      this.engine.setStageSize(rect.width, rect.height);
    }
  }

  setFullscreen(enabled) {
    this.isFullscreen = !!enabled;
    if (this.shellEl) {
      this.shellEl.classList.toggle('urouro-fullscreen', this.isFullscreen);
    }
    if (typeof document !== 'undefined' && document.body) {
      document.body.classList.toggle('urouro-fullscreen-open', this.isFullscreen);
    }
    this._syncToolbarState();
    setTimeout(() => this._measureStage(), 20);
  }

  _resolveProfile(pubkey) {
    const state = this.state;
    const pk = String(pubkey || '').toLowerCase();
    let petname = '';
    try {
      if (state && state.followPetnames) {
        petname = state.followPetnames.get(pk) || state.followPetnames.get(pubkey) || '';
      }
    } catch (_e) { }

    const prof = state && state.profiles ? (state.profiles.get(pk) || state.profiles.get(pubkey)) : null;
    const metaName = nameFromMeta(prof);
    const name = petname ? `📛 ${petname}` : (metaName || npubShort(pk, getNip19()));
    const picture = prof && typeof prof.picture === 'string' ? prof.picture : '';

    return { name, picture };
  }

  _requestProfileForPubkey(pubkey) {
    const state = this.state;
    if (!state || !state.pool || !pubkey) return;
    const pk = String(pubkey).toLowerCase();
    const prof = state.profiles ? (state.profiles.get(pk) || state.profiles.get(pubkey)) : null;
    const needsLoad = !prof || (!prof.loading && (!prof.loaded || prof.fromCache));
    if (!needsLoad || this._profileFetchInFlight.has(pk)) return;

    this._profileFetchInFlight.add(pk);
    Promise.resolve(loadProfile(state, pk))
      .then(() => {
        if (this.renderer) {
          this.renderer.updateAvatarProfile(pk, this._resolveProfile(pk));
        }
      })
      .catch(() => { })
      .finally(() => {
        this._profileFetchInFlight.delete(pk);
      });
  }

  _openEvent(ev) {
    if (!ev) return;
    const state = this.state || getAppState();
    const sm = this.settingsManager || getSettingsManager();
    const nip19 = getNip19();
    try {
      showEventModal(
        ev,
        state,
        nip19,
        (targetEv, sym) => reactToEvent(state, targetEv, sym),
        (targetEv) => {
          const modal = document.getElementById('eventModal');
          if (modal) modal.hidden = true;
          if (this.isFullscreen) this.setFullscreen(false);
          setReplyTarget(state, targetEv, nip19);
        },
        (targetEv) => repostEvent(state, targetEv),
        (sm && sm.settings) || {},
        sm
      );
    } catch (_e) { }
  }

  _openProfile(pubkey) {
    if (!pubkey) return;
    try {
      if (typeof window !== 'undefined' && typeof window.showProfileModalProxy === 'function') {
        window.showProfileModalProxy(pubkey);
      }
    } catch (_e) { }
  }

  _resetStageAndResubscribe() {
    if (this.engine) {
      this.engine.reset(Date.now());
    }
    if (this.renderer) {
      this.renderer.clear();
    }
    this._syncUiAfterStep(true);
    if (this.active) {
      this._resubscribe();
    }
  }

  _buildSubscriptionSpec() {
    const state = this.state || getAppState();
    const sm = this.settingsManager || getSettingsManager();
    const since = Math.floor(Date.now() / 1000);
    const myPubkey = getCurrentPubkey(state);

    if (this.source === 'home') {
      const follows = (state && state.feeds && state.feeds.home && Array.isArray(state.feeds.home.follows))
        ? state.feeds.home.follows
        : [];
      const authors = Array.from(new Set([...follows, ...(myPubkey ? [myPubkey] : [])].filter(Boolean)));
      if (!authors.length) {
        return { ready: false, reason: myPubkey ? 'waiting-follows' : 'no-follows', filters: [], relays: [] };
      }
      const filters = [{ kinds: [1, 7], authors: authors.slice(0, 500), since }];
      if (myPubkey) {
        filters.push({ kinds: [1, 7], '#p': [myPubkey], since });
      }
      const relays = getReadRelays(state.relays) || [];
      return { ready: relays.length > 0, reason: relays.length > 0 ? 'ok' : 'no-relays', filters, relays };
    }

    let targetRelays;
    if (this.selectedRelayOption === MODE_GLOBAL) {
      const resolved = sm ? resolveGlobalRelays(sm, state.relays) : [];
      targetRelays = resolved && resolved.length ? resolved : (getReadRelays(state.relays) || []);
    } else if (this.selectedRelayOption === MODE_CUSTOM) {
      const normalized = normalizeWsUrl(this.customRelayUrl || (this.customInput ? this.customInput.value : ''));
      if (!normalized) {
        return { ready: false, reason: 'awaiting-custom-relay', filters: [], relays: [] };
      }
      targetRelays = [normalized];
    } else {
      targetRelays = [this.selectedRelayOption];
    }

    return {
      ready: targetRelays.length > 0,
      reason: targetRelays.length > 0 ? 'ok' : 'no-relays',
      filters: [{ kinds: [1, 7], since }],
      relays: targetRelays
    };
  }

  _clearPoolRetry() {
    if (this._poolRetryTimer) {
      clearTimeout(this._poolRetryTimer);
      this._poolRetryTimer = null;
    }
  }

  _unsubscribe() {
    this._clearPoolRetry();
    if (typeof this._unsub === 'function') {
      try { this._unsub(); } catch (_e) { }
    }
    this._unsub = null;
  }

  _resubscribe() {
    this._unsubscribe();
    if (!this.active) return;

    const state = this.state || getAppState();
    this.state = state;
    if (!state) return;

    if (!state.pool) {
      if (this._poolRetryCount < 30) {
        this._poolRetryCount += 1;
        this._poolRetryTimer = setTimeout(() => this._resubscribe(), 250);
      }
      return;
    }
    this._poolRetryCount = 0;

    const spec = this._buildSubscriptionSpec();
    this._syncEmptyAndStatus(true);
    if (!spec.ready || !spec.filters.length || !spec.relays.length) {
      return;
    }

    this._unsub = subOnce(
      state,
      'urouro_live',
      spec.filters,
      (ev) => this._handleIncomingEvent(ev),
      spec.relays
    );
  }

  _handleIncomingEvent(ev) {
    if (!this.active || !ev || !this.engine) return;
    const state = this.state || getAppState();
    const sm = this.settingsManager || getSettingsManager();
    const settings = (sm && sm.settings) || {};

    try {
      const mute = evaluateMuteState(state, ev.pubkey, ev.content || '', settings, ev);
      if (mute && mute.isMuted && mute.muteApply) return;
    } catch (_e) { }

    if (this.source === 'relay' && ev.kind === 1) {
      try {
        if (!shouldDisplayGlobalEvent(ev, state, sm)) return;
      } catch (_e) { }
    }

    if (ev.kind === 1) {
      try { cacheEvent(state, ev); } catch (_e) { }
    }

    if (this.engine.handleEvent(ev, Date.now())) {
      this._requestProfileForPubkey(ev.pubkey);
      this._syncUiAfterStep();
    }
  }

  _syncEmptyAndStatus(force = false) {
    if (!this.engine) return;
    const count = this.engine.avatars.size;
    const state = this.state;

    let emptyKey = 'waiting';
    let showSwitchBtn = false;
    if (count === 0 && this.source === 'home') {
      const homeFeed = state && state.feeds && state.feeds.home;
      if (!homeFeed || homeFeed.follows == null) {
        emptyKey = 'loadingFollows';
      } else if (Array.isArray(homeFeed.follows) && homeFeed.follows.length === 0) {
        emptyKey = 'noFollows';
        showSwitchBtn = true;
      }
    }

    if (force || this._lastStatusCount !== count) {
      this._lastStatusCount = count;
      if (this.statusTextEl) {
        this.statusTextEl.textContent = `${tr('urouro.live')} · ${tr('urouro.count', { count })}`;
      }
    }

    const emptySig = `${count > 0 ? 'has' : emptyKey}:${showSwitchBtn}`;
    if (force || this._lastEmptyState !== emptySig) {
      this._lastEmptyState = emptySig;
      if (this.emptyHintEl) {
        this.emptyHintEl.hidden = count > 0;
      }
      if (this.emptyTextEl) {
        if (emptyKey === 'loadingFollows') this.emptyTextEl.textContent = tr('urouro.loadingFollows');
        else if (emptyKey === 'noFollows') this.emptyTextEl.textContent = tr('urouro.noFollows');
        else this.emptyTextEl.textContent = tr('urouro.waiting');
      }
      if (this.emptySwitchBtn) {
        this.emptySwitchBtn.hidden = !showSwitchBtn;
      }
    }
  }

  _syncUiAfterStep(force = false) {
    if (this.renderer && this.engine) {
      this.renderer.sync(this.engine);
    }
    this._syncEmptyAndStatus(force);
  }

  _startLoop() {
    if (this._rafId != null || !this.active) return;
    if (typeof requestAnimationFrame !== 'function') return;

    const tick = (ts) => {
      if (!this.active) {
        this._rafId = null;
        return;
      }
      const dt = this._lastFrameTs ? Math.min(50, Math.max(0, ts - this._lastFrameTs)) : 16;
      this._lastFrameTs = ts;
      if (this.engine) {
        this.engine.step(dt, Date.now());
        this._syncUiAfterStep();
      }
      this._rafId = requestAnimationFrame(tick);
    };

    this._lastFrameTs = 0;
    this._rafId = requestAnimationFrame(tick);
  }

  _stopLoop() {
    if (this._rafId != null && typeof cancelAnimationFrame === 'function') {
      try { cancelAnimationFrame(this._rafId); } catch (_e) { }
    }
    this._rafId = null;
    this._lastFrameTs = 0;
  }

  resume() {
    this.state = getAppState() || this.state;
    this.settingsManager = getSettingsManager() || this.settingsManager;
    const wasActiveWithSub = this.active && typeof this._unsub === 'function';
    this.active = true;

    this._populateRelaySelect();
    this._syncToolbarState();
    this._measureStage();
    if (!wasActiveWithSub) {
      if (this.engine) {
        this.engine.startedAtSec = Math.floor(Date.now() / 1000);
      }
      this._resubscribe();
    }
    this._startLoop();
  }

  pause() {
    if (!this.active && !this._unsub) return;
    this.active = false;
    this._unsubscribe();
    this._stopLoop();
    if (this.isFullscreen) {
      this.setFullscreen(false);
    }
  }
}

let controller = new UrouroController();

export function initUrouroView(container, state = null, settingsManager = null) {
  controller.init(container, state, settingsManager);
}

export function resumeUrouroView() {
  controller.resume();
}

export function pauseUrouroView() {
  controller.pause();
}

export function isUrouroActive() {
  return controller.active;
}

export function _resetUrouroControllerForTest() {
  try { controller.pause(); } catch (_e) { }
  if (controller._resizeObserver) {
    try { controller._resizeObserver.disconnect(); } catch (_e) { }
  }
  if (typeof window !== 'undefined' && controller._boundListeners) {
    window.removeEventListener('resize', controller._onResize);
    window.removeEventListener('keydown', controller._onKeyDown);
    window.removeEventListener('nokakoi:followsUpdated', controller._onFollowsUpdated);
    window.removeEventListener('nokakoi:eventPublished', controller._onEventPublished);
    window.removeEventListener('i18n:updated', controller._onI18nUpdated);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', controller._onVisibilityChange);
    }
  }
  controller = new UrouroController();
  return controller;
}
