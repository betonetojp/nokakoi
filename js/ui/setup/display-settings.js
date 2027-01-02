import { t, applyTranslations } from '../../utils/i18n.js';
import { showToast, debounce, escapeHtml, replaceBadgeEmoji } from '../../utils/utils.js';
import { parseNwcUri } from '../../core/nwc.js';
import { displayName, refreshAllZapButtons, renderDisplayNameHtml } from '../../features/profile/profile.js';
import { getNip19 } from '../../core/nostr-compat.js';
import { POSTLINK_DEFAULT_TITLE, POSTLINK_DEFAULT_URL, EVENTLINK_DEFAULT_TITLE, EVENTLINK_DEFAULT_URL, MAX_PREVIEW_LENGTH, EVENTS_MAX, setEventsMax } from '../../config/constants.js';
import { ensureNotificationPermission } from '../../utils/notification.js';
import { renderFeed } from '../../features/timeline/feed-renderer.js';
import { applyTheme, applyColorTheme, applyBgBrightness, getBrightnessForCurrentTheme, getCurrentThemeMode, applyFontSize, clampFontSize, FONT_SIZE_DEFAULT } from './theme-manager.js';
import { setMentionBlink, checkMentionBlink } from './mention-blink.js';
import { renderTabSettingsUI, setupTabs } from './tab-manager.js';
import { bringModalToFront } from './modal-helper.js';
import { clearGeoRelayCache } from '../../features/relay/geo-relay-directory.js';
import { getMuteSetting, setMuteSetting } from '../../features/mute/mute.js';
import { refreshEventsMuteState, invalidateMuteConfigCache } from '../renderers/render-helpers.js';
import { setupSettingsSummarySync, updateSettingsGroupSummaries } from './settings-summary.js';
import { playFamicomSfx, sanitizeSfxPack } from '../../utils/famicom-sfx.js';
import { classifySfxPackUpdate, getSfxPackSource } from '../../utils/sfx-pack-update.js';
import { fetchSfxPackSearchResults } from '../../utils/sfx-pack-search.js';
import {
  prepareSfxPublish,
  buildSfxPublishDraft,
  parseForkSourceNaddr,
  buildForkTags,
  validateForkPublishInputs
} from '../../utils/sfx-publish.js';
import {
  getSfxSongEventInfo,
  getSfxSongForkTags,
  resolveSfxSongFork,
  fetchSfxSongEventById
} from '../../utils/sfx-song.js';
import { getReadRelays, getWriteRelays, getBestRelayHint } from '../../core/relay.js';
import { bindSfxPackCard, isSfxPackApplied, renderSfxPackBodyHtml } from '../../utils/sfx-pack-card.js';
import { setRelayProgressAlwaysShow } from '../../features/timeline/relay-progress.js';

export let _settingsManagerRef = null;
export let _restartFeedsRef = null;
let _sfxPackUpdatedListenerBound = false;
let _pendingSfxPackUpdate = null;

export function applySimpleDisplayMode(enabled) {
  try {
    if (enabled) document.body.classList.add('simple-display-mode');
    else document.body.classList.remove('simple-display-mode');
  } catch (e) { }
}

// 表示モード (見た目の着せ替え)。設定は displayMode ('normal' | 'famicom')
// で保持し、body クラスで切り替える。ゲームボーイ/白黒モードは v1.154.31 で
// 廃止したため、それらが保存されている場合は 'normal' にフォールバックする。
// 旧 famicomMode (真偽値) は移行用フォールバックとして読み続ける。
export const DISPLAY_MODES = ['normal', 'famicom'];
const DISPLAY_MODE_CLASSES = ['famicom-mode'];
const FAMICOM_FONT_LINK_ID = 'famicomFontLink';
const FAMICOM_FONT_URL = 'https://fonts.googleapis.com/css2?family=DotGothic16&display=swap';

export function ensureFamicomFontLoaded() {
  try {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(FAMICOM_FONT_LINK_ID)) return;
    const link = document.createElement('link');
    link.id = FAMICOM_FONT_LINK_ID;
    link.rel = 'stylesheet';
    link.href = FAMICOM_FONT_URL;
    document.head.appendChild(link);
  } catch (_e) { }
}

export function resolveDisplayMode(settings) {
  const mode = settings && typeof settings.displayMode === 'string' ? settings.displayMode : '';
  if (DISPLAY_MODES.includes(mode)) return mode;
  if (settings && settings.famicomMode === true) return 'famicom';
  return 'normal';
}

export function applyDisplayMode(mode) {
  try {
    for (const cls of DISPLAY_MODE_CLASSES) document.body.classList.remove(cls);
    const isFamicom = mode === 'famicom';
    if (isFamicom) {
      document.body.classList.add('famicom-mode');
      ensureFamicomFontLoaded();
    }
  } catch (e) { }
}

export function applyFamicomMode(enabled) {
  applyDisplayMode(enabled ? 'famicom' : 'normal');
}

export function syncDisplayModeRadios(mode) {
  // UI は単一チェックボックス (famicomModeCheck) に戻ったため、
  // ファミコンの ON/OFF としてチェック状態を同期する
  const isFamicom = mode === 'famicom';
  syncDisplayCheckbox('famicomModeCheck', isFamicom);
}

export function setDisplayMode(settingsManager, mode) {
  const next = DISPLAY_MODES.includes(mode) ? mode : 'normal';
  settingsManager.set('displayMode', next);
  // 旧キーはブート時のフォールバック用に追随させる
  settingsManager.set('famicomMode', next === 'famicom');
  applyDisplayMode(next);
  syncDisplayModeRadios(next);
  updateSettingsGroupSummaries(settingsManager);
}

export function syncColorThemePicker(colorTheme) {
  try {
    const picker = document.getElementById('colorThemePicker');
    if (!picker) return;
    const activeTheme = colorTheme || 'pink';
    const buttons = Array.from(picker.querySelectorAll('.color-theme-swatch'));
    let matchedAny = false;
    buttons.forEach(btn => {
      const isMatch = btn.dataset && btn.dataset.colorTheme === activeTheme;
      if (isMatch) matchedAny = true;
      btn.classList.toggle('is-active', isMatch);
      btn.setAttribute('aria-checked', isMatch ? 'true' : 'false');
      btn.tabIndex = isMatch ? 0 : -1;
    });
    if (!matchedAny && buttons.length > 0) {
      buttons[0].tabIndex = 0;
    }
  } catch (e) { }
}

export function syncDisplayCheckbox(id, checked) {
  try {
    const el = document.getElementById(id);
    if (el) el.checked = checked;
  } catch (e) { }
}

export function setSimpleDisplayModeEnabled(settingsManager, enabled) {
  settingsManager.set('simpleDisplayMode', enabled);
  applySimpleDisplayMode(enabled);
  syncDisplayCheckbox('simpleDisplayModeCheck', enabled);
  syncDisplayCheckbox('homeDisplayQuickCompactCheck', enabled);
  updateSettingsGroupSummaries(settingsManager);
}

export function setFamicomModeEnabled(settingsManager, enabled) {
  setDisplayMode(settingsManager, enabled ? 'famicom' : 'normal');
}

export function applyGlassEffect(enabled) {
  try {
    if (enabled) {
      document.body.classList.remove('no-glass-effect');
      document.body.classList.add('glass-effect');
    } else {
      document.body.classList.remove('glass-effect');
      document.body.classList.add('no-glass-effect');
    }
  } catch (e) { }
}

export function setGlassEffectEnabled(settingsManager, enabled) {
  settingsManager.set('glassEffect', enabled);
  applyGlassEffect(enabled);
  syncDisplayCheckbox('glassEffectCheck', enabled);
  syncDisplayCheckbox('homeDisplayQuickGlassEffectCheck', enabled);
}

export function setShowTimelineMediaEnabled(settingsManager, enabled, restartFeeds) {
  settingsManager.set('showTimelineMedia', enabled);
  syncDisplayCheckbox('showTimelineMediaCheck', enabled);
  syncDisplayCheckbox('homeDisplayQuickMediaCheck', enabled);
  updateSettingsGroupSummaries(settingsManager);
  try {
    const feedIds = ['home', 'global', 'mentions', 'me', 'bitchat'];
    let renderedAny = false;
    feedIds.forEach(id => {
      try {
        const el = document.getElementById('feed-' + id);
        if (el && el.children.length > 0) {
          renderFeed(id, true);
          renderedAny = true;
        }
      } catch (e) { }
    });
    if (!renderedAny) {
      const fn = restartFeeds || _restartFeedsRef;
      try { if (typeof fn === 'function') fn(true); } catch (e) { }
    }
  } catch (e) {
    const fn = restartFeeds || _restartFeedsRef;
    try { if (typeof fn === 'function') fn(true); } catch (ee) { }
  }
}

export function setShowHomeReactionsEnabled(settingsManager, enabled, restartFeeds) {
  settingsManager.set('showHomeReactions', enabled);
  syncDisplayCheckbox('showHomeReactionsCheck', enabled);
  syncDisplayCheckbox('homeDisplayQuickReactionsCheck', enabled);
  const fn = restartFeeds || _restartFeedsRef;
  try { if (typeof fn === 'function') fn(true); } catch (e) { }
}

export function setShowReceivedDeltaEnabled(settingsManager, enabled) {
  settingsManager.set('showReceivedDelta', enabled);
  syncDisplayCheckbox('showReceivedDeltaCheck', enabled);
  try { window.dispatchEvent(new Event('softReloadRequest')); } catch (e) { }
}

export function setAlwaysShowRelayProgressEnabled(settingsManager, enabled) {
  settingsManager.set('alwaysShowRelayProgress', enabled);
  syncDisplayCheckbox('alwaysShowRelayProgressCheck', enabled);
  syncDisplayCheckbox('homeDisplayQuickAlwaysShowRelayProgressCheck', enabled);
  setRelayProgressAlwaysShow(enabled);
}

export function setMuteApplyEnabled(settingsManager, enabled, restartFeeds) {
  try {
    const pk = localStorage.getItem('pubkey');
    if (pk) localStorage.setItem(`mute_apply.${pk.toLowerCase()}`, enabled ? '1' : '0');
    localStorage.setItem('mute_apply', enabled ? '1' : '0');
  } catch (e) { }
  syncDisplayCheckbox('applyMuteCheckbox', enabled);
  syncDisplayCheckbox('homeDisplayQuickMuteCheck', enabled);
  updateSettingsGroupSummaries(settingsManager);

  try {
    const applyMuteCheckbox = document.getElementById('applyMuteCheckbox');
    const modeWrap = document.getElementById('muteModeWrap')
      || (applyMuteCheckbox && applyMuteCheckbox.closest && applyMuteCheckbox.closest('.flex-row')?.nextElementSibling)
      || (applyMuteCheckbox && applyMuteCheckbox.parentElement?.parentElement?.nextElementSibling);
    if (modeWrap && modeWrap.classList) {
      modeWrap.classList.toggle('d-none', !enabled);
    }
  } catch (e) { }

  try {
    const quickChildren = document.getElementById('homeDisplayQuickMuteChildren');
    if (quickChildren) {
      quickChildren.hidden = !enabled;
      quickChildren.classList.toggle('d-none', !enabled);
    }
  } catch (e) { }

  try {
    invalidateMuteConfigCache();
    refreshEventsMuteState();
  } catch (e) { }

  const fn = restartFeeds || _restartFeedsRef;
  try {
    if (typeof fn === 'function') {
      fn(true);
    } else if (typeof renderFeed === 'function') {
      ['home', 'global', 'mentions', 'me'].forEach(id => { try { renderFeed(id); } catch (_e) { } });
    }
  } catch (e) { }
}

export function toggleAllSteganographyInDocument(enabled) {
  try {
    const emojis = document.querySelectorAll('.steganography-emoji');
    emojis.forEach(span => {
      const existing = span.querySelector('.steganography-revealed');
      if (enabled) {
        if (!existing && span.dataset.hidden) {
          const popup = document.createElement('span');
          popup.className = 'steganography-revealed';
          popup.textContent = span.dataset.hidden;
          span.appendChild(popup);
          span.classList.add('steganography-open');
        }
      } else {
        if (existing) {
          existing.remove();
          span.classList.remove('steganography-open');
        }
      }
    });
  } catch (e) {
    console.warn('[DisplaySettings] toggleAllSteganographyInDocument 失敗:', e);
  }
}

export function setAutoExpandSteganographyEnabled(settingsManager, enabled) {
  if (!settingsManager) return;
  settingsManager.set('autoExpandSteganography', enabled);
  syncDisplayCheckbox('autoExpandSteganographyCheck', enabled);
  syncDisplayCheckbox('homeDisplayQuickAutoExpandSteganographyCheck', enabled);
  toggleAllSteganographyInDocument(enabled);
}

export function showHomeDisplayQuickModal() {
  const settingsManager = _settingsManagerRef;
  if (!settingsManager) return;

  const modal = document.getElementById('homeDisplayQuickModal');
  const compactCheck = document.getElementById('homeDisplayQuickCompactCheck');
  const mediaCheck = document.getElementById('homeDisplayQuickMediaCheck');
  const autoExpandCheck = document.getElementById('homeDisplayQuickAutoExpandSteganographyCheck');
  const reactionsCheck = document.getElementById('homeDisplayQuickReactionsCheck');
  const alwaysShowRelayProgressCheck = document.getElementById('homeDisplayQuickAlwaysShowRelayProgressCheck');
  const muteCheck = document.getElementById('homeDisplayQuickMuteCheck');
  const muteChildren = document.getElementById('homeDisplayQuickMuteChildren');
  const muteKind0Check = document.getElementById('homeDisplayQuickMuteKind0Check');
  const muteModeHide = document.getElementById('homeDisplayQuickMuteModeHide');
  const muteModeCollapse = document.getElementById('homeDisplayQuickMuteModeCollapse');
  const muteHidePublicLabel = document.getElementById('homeDisplayQuickMuteHidePublicLabel');
  const muteHidePublicCheck = document.getElementById('homeDisplayQuickMuteHidePublicCheck');
  const closeBtn = document.getElementById('homeDisplayQuickCloseBtn');
  if (!modal || !compactCheck || !mediaCheck || !reactionsCheck || !muteCheck) return;

  compactCheck.checked = settingsManager.settings.simpleDisplayMode === true;
  const quickGlassCheck = document.getElementById('homeDisplayQuickGlassEffectCheck');
  if (quickGlassCheck) {
    quickGlassCheck.checked = settingsManager.settings.glassEffect !== false;
  }
  mediaCheck.checked = settingsManager.settings.showTimelineMedia === true;
  if (autoExpandCheck) autoExpandCheck.checked = settingsManager.settings.autoExpandSteganography === true;
  reactionsCheck.checked = settingsManager.settings.showHomeReactions === true;
  if (alwaysShowRelayProgressCheck) {
    alwaysShowRelayProgressCheck.checked = settingsManager.settings.alwaysShowRelayProgress === true;
  }

  const isMuteApplied = getMuteSetting('mute_apply', '1') === '1';
  muteCheck.checked = isMuteApplied;
  if (muteChildren) {
    muteChildren.hidden = !isMuteApplied;
    muteChildren.classList.toggle('d-none', !isMuteApplied);
  }

  if (muteKind0Check) {
    muteKind0Check.checked = getMuteSetting('mute_apply_kind0', '0') === '1';
  }

  const storedMuteMode = getMuteSetting('mute_display_mode', 'collapse');
  if (muteModeHide) muteModeHide.checked = storedMuteMode === 'hide';
  if (muteModeCollapse) muteModeCollapse.checked = storedMuteMode === 'collapse';

  if (muteHidePublicCheck) {
    muteHidePublicCheck.checked = getMuteSetting('mute_hide_public', '0') === '1';
  }

  const updateQuickHidePublicState = () => {
    if (muteHidePublicCheck && muteHidePublicLabel) {
      const isCollapse = muteModeCollapse ? muteModeCollapse.checked : false;
      muteHidePublicCheck.disabled = !isCollapse;
      muteHidePublicLabel.style.opacity = isCollapse ? '1' : '0.5';
      muteHidePublicLabel.style.pointerEvents = isCollapse ? 'auto' : 'none';
    }
  };
  updateQuickHidePublicState();

  const refreshMuteStateAndFeeds = () => {
    try {
      invalidateMuteConfigCache();
      refreshEventsMuteState();
      const fn = _restartFeedsRef;
      if (typeof fn === 'function') {
        fn(true);
      } else if (typeof renderFeed === 'function') {
        ['home', 'global', 'mentions', 'me'].forEach(id => { try { renderFeed(id); } catch (e) { } });
      }
    } catch (e) {
      console.warn('[DisplaySettings] ミュート更新後の再描画に失敗', e);
    }
  };

  compactCheck.onchange = function () {
    setSimpleDisplayModeEnabled(settingsManager, compactCheck.checked);
  };
  if (quickGlassCheck) {
    quickGlassCheck.onchange = function () {
      setGlassEffectEnabled(settingsManager, quickGlassCheck.checked);
    };
  }
  mediaCheck.onchange = function () {
    setShowTimelineMediaEnabled(settingsManager, mediaCheck.checked);
  };
  if (autoExpandCheck) {
    autoExpandCheck.onchange = function () {
      setAutoExpandSteganographyEnabled(settingsManager, autoExpandCheck.checked);
    };
  }
  reactionsCheck.onchange = function () {
    setShowHomeReactionsEnabled(settingsManager, reactionsCheck.checked);
  };
  if (alwaysShowRelayProgressCheck) {
    alwaysShowRelayProgressCheck.onchange = function () {
      setAlwaysShowRelayProgressEnabled(settingsManager, alwaysShowRelayProgressCheck.checked);
    };
  }
  muteCheck.onchange = function () {
    setMuteApplyEnabled(settingsManager, muteCheck.checked);
    if (muteChildren) {
      muteChildren.hidden = !muteCheck.checked;
      muteChildren.classList.toggle('d-none', !muteCheck.checked);
    }
  };

  if (muteKind0Check) {
    muteKind0Check.onchange = function () {
      setMuteSetting('mute_apply_kind0', muteKind0Check.checked ? '1' : '0');
      syncDisplayCheckbox('muteApplyKind0Checkbox', muteKind0Check.checked);
      refreshMuteStateAndFeeds();
    };
  }

  if (muteModeHide) {
    muteModeHide.onchange = function () {
      if (muteModeHide.checked) {
        setMuteSetting('mute_display_mode', 'hide');
        const normalHide = document.getElementById('muteModeHide');
        if (normalHide) normalHide.checked = true;
        updateQuickHidePublicState();
        refreshMuteStateAndFeeds();
      }
    };
  }

  if (muteModeCollapse) {
    muteModeCollapse.onchange = function () {
      if (muteModeCollapse.checked) {
        setMuteSetting('mute_display_mode', 'collapse');
        const normalCollapse = document.getElementById('muteModeCollapse');
        if (normalCollapse) normalCollapse.checked = true;
        updateQuickHidePublicState();
        refreshMuteStateAndFeeds();
      }
    };
  }

  if (muteHidePublicCheck) {
    muteHidePublicCheck.onchange = function () {
      setMuteSetting('mute_hide_public', muteHidePublicCheck.checked ? '1' : '0');
      syncDisplayCheckbox('muteHidePublicCheckbox', muteHidePublicCheck.checked);
      refreshMuteStateAndFeeds();
    };
  }

  modal.hidden = false;
  try { applyTranslations(modal, true); } catch (e) { }
  bringModalToFront(modal);

  const close = () => {
    modal.hidden = true;
    try { modal.style.zIndex = ''; } catch (e) { }
  };

  if (closeBtn) closeBtn.onclick = close;
  modal.onclick = (e) => {
    if (e.target === modal) close();
  };
}

// 効果音の種類別リストの表示とチェック状態を settings に同期する
export function syncFamicomSfxKindsUI(s) {
  try {
    const container = document.getElementById('famicomSfxKinds');
    if (container) container.hidden = !(s && s.famicomSfx === true);
    const kinds = (s && s.famicomSfxKinds && typeof s.famicomSfxKinds === 'object') ? s.famicomSfxKinds : {};
    document.querySelectorAll('[data-sfx-kind]').forEach((box) => {
      box.checked = kinds[box.dataset.sfxKind] !== false;
    });
  } catch (e) { }
}

// サウンドパックの適用状態を settings に同期する
export function syncSfxPackUI(s) {
  try {
    const status = document.getElementById('sfxPackStatus');
    const clearBtn = document.getElementById('sfxPackClearBtn');
    const checkBtn = document.getElementById('sfxPackCheckUpdateBtn');
    const updateBtn = document.getElementById('sfxPackUpdateBtn');
    const raw = (s && s.sfxPack && typeof s.sfxPack === 'object') ? s.sfxPack : null;
    const pack = raw ? sanitizeSfxPack(raw) : null;
    if (status) {
      if (pack) {
        const name = pack.title || (raw.source && raw.source.name) || t('sfxPack.unnamed');
        status.textContent = t('sfxPack.statusApplied', { name, count: Object.keys(pack.sounds).length });
      } else {
        status.textContent = t('sfxPack.statusNone');
      }
    }
    if (clearBtn) clearBtn.hidden = !pack;
    if (checkBtn) checkBtn.hidden = !(pack && getSfxPackSource(raw));
    if (updateBtn) updateBtn.hidden = !_pendingSfxPackUpdate;
  } catch (e) { }
}

export function setupDisplaySettings(settingsManager, restartFeeds, resetScrollToTopButtonPosition, updatePostLinkButtonAndModal) {
  _settingsManagerRef = settingsManager;
  _restartFeedsRef = restartFeeds;

  const $ = (s) => document.getElementById(s);
  const showAvatarsCheck = $('showAvatarsCheck');
  if (!showAvatarsCheck) return;

  const showTimelineMediaCheck = $('showTimelineMediaCheck');
  const showCustomEmojiCheck = $('showCustomEmojiCheck');
  const showPetnamesCheck = $('showPetnamesCheck');
  const showMusicStatusCheck = $('showMusicStatusCheck');
  const showHomeOmochatCheck = $('showHomeOmochatCheck');
  if (showHomeOmochatCheck) {
    showHomeOmochatCheck.checked = settingsManager.settings.showHomeOmochat === true;
    showHomeOmochatCheck.onchange = function () {
      settingsManager.set('showHomeOmochat', showHomeOmochatCheck.checked);
      try { restartFeeds(true); } catch (e) { }
    };
  }
  const showHomeReactionsCheck = $('showHomeReactionsCheck');
  const showProfileReactionsCheck = $('showProfileReactionsCheck');
  const showProfileBannerCheck = $('showProfileBannerCheck');

  const simpleDisplayModeCheck = $('simpleDisplayModeCheck');
  if (simpleDisplayModeCheck) {
    simpleDisplayModeCheck.checked = settingsManager.settings.simpleDisplayMode === true;
    applySimpleDisplayMode(simpleDisplayModeCheck.checked);
    simpleDisplayModeCheck.onchange = function () {
      setSimpleDisplayModeEnabled(settingsManager, simpleDisplayModeCheck.checked);
    };
  }

  const glassEffectCheck = $('glassEffectCheck');
  if (glassEffectCheck) {
    glassEffectCheck.checked = settingsManager.settings.glassEffect !== false;
    applyGlassEffect(glassEffectCheck.checked);
    glassEffectCheck.onchange = function () {
      setGlassEffectEnabled(settingsManager, glassEffectCheck.checked);
    };
  }

  const famicomModeCheck = document.getElementById('famicomModeCheck');
  const famicomSfxCheck = document.getElementById('famicomSfxCheck');
  if (famicomModeCheck) {
    const currentMode = resolveDisplayMode(settingsManager.settings);
    applyDisplayMode(currentMode);
    famicomModeCheck.checked = currentMode === 'famicom';
    famicomModeCheck.onchange = function () {
      setDisplayMode(settingsManager, famicomModeCheck.checked ? 'famicom' : 'normal');
    };
  }
  if (famicomSfxCheck) {
    famicomSfxCheck.checked = settingsManager.settings.famicomSfx === true;
    famicomSfxCheck.onchange = function () {
      const enabled = famicomSfxCheck.checked;
      settingsManager.set('famicomSfx', enabled);
      if (enabled) playFamicomSfx('toggle', { force: true });
      syncFamicomSfxKindsUI(settingsManager.settings);
    };
  }
  syncFamicomSfxKindsUI(settingsManager.settings);
  syncSfxPackUI(settingsManager.settings);
  if (!_sfxPackUpdatedListenerBound && typeof window !== 'undefined') {
    _sfxPackUpdatedListenerBound = true;
    window.addEventListener('nokakoi:sfx-pack-updated', () => {
      _pendingSfxPackUpdate = null;
      const sm = _settingsManagerRef;
      if (!sm || !sm.settings) return;
      syncDisplayCheckbox('famicomSfxCheck', sm.settings.famicomSfx === true);
      syncFamicomSfxKindsUI(sm.settings);
      syncSfxPackUI(sm.settings);
    });
  }
  const sfxPackSearchBtn = $('sfxPackSearchBtn');
  if (sfxPackSearchBtn) {
    sfxPackSearchBtn.onclick = async function () {
      const msg = $('sfxPackMsg');
      const resultsEl = $('sfxPackSearchResults');
      const showMsg = (key, isError, params) => {
        if (!msg) return;
        msg.hidden = false;
        msg.textContent = t(key, params);
        msg.classList.toggle('is-error', !!isError);
      };
      sfxPackSearchBtn.disabled = true;
      sfxPackSearchBtn.textContent = t('sfxPack.searchingRelay');
      if (resultsEl) {
        resultsEl.hidden = true;
        resultsEl.innerHTML = '';
      }
      try {
        const state = typeof window !== 'undefined' ? window.__nostrState : null;
        const results = await fetchSfxPackSearchResults(state);
        if (!results.length) {
          showMsg('sfxPack.searchNotFound', true);
          return;
        }
        if (resultsEl) {
          for (const item of results) {
            const itemEl = document.createElement('div');
            itemEl.className = 'sfx-pack-search-item';
            const authorEl = document.createElement('div');
            authorEl.className = 'sfx-pack-search-author';
            const authorName = state
              ? displayName(state, item.event.pubkey, getNip19())
              : item.event.pubkey.slice(0, 8) + '…';
            authorEl.innerHTML = '🎧 sfx-pack by <span class="name" data-pubkey="' +
              escapeHtml(item.event.pubkey) + '">' +
              (state ? renderDisplayNameHtml(state, item.event.pubkey, authorName) : replaceBadgeEmoji(escapeHtml(authorName))) + '</span>';
            itemEl.appendChild(authorEl);
            const bodyEl = document.createElement('div');
            bodyEl.innerHTML = renderSfxPackBodyHtml(item.event, { settingsManager });
            itemEl.appendChild(bodyEl);
            resultsEl.appendChild(itemEl);
            bindSfxPackCard(itemEl, item.event, settingsManager);
            const applyBtn = itemEl.querySelector('.sfx-pack-apply');
            if (applyBtn) {
              applyBtn.addEventListener('click', () => {
                if (isSfxPackApplied(item.event, settingsManager)) {
                  _pendingSfxPackUpdate = null;
                  showMsg('sfxPack.appliedMsg', false);
                }
              });
            }
          }
          resultsEl.hidden = false;
        }
        showMsg('sfxPack.searchFound', false, { count: results.length });
      } catch (e) {
        showMsg('sfxPack.searchError', true);
      } finally {
        sfxPackSearchBtn.disabled = false;
        sfxPackSearchBtn.textContent = t('sfxPack.searchRelay');
      }
    };
  }
  const sfxPackApplyBtn = $('sfxPackApplyBtn');
  if (sfxPackApplyBtn) {
    sfxPackApplyBtn.onclick = function () {
      const msg = $('sfxPackApplyMsg');
      const showMsg = (key, isError) => {
        if (!msg) return;
        msg.hidden = false;
        msg.textContent = t(key);
        msg.classList.toggle('is-error', !!isError);
      };
      try {
        const rawText = (($('sfxPackInput') && $('sfxPackInput').value) || '').trim();
        if (!rawText) { showMsg('sfxPack.errorEmpty', true); return; }
        let obj = JSON.parse(rawText);
        let source = null;
        // イベント JSON 丸ごと貼られた場合は content と出所を取り出す
        if (obj && typeof obj === 'object' && typeof obj.content === 'string' && !obj.sounds) {
          const dtag = Array.isArray(obj.tags) ? obj.tags.find((tg) => tg[0] === 'd') : null;
          source = {
            pubkey: typeof obj.pubkey === 'string' ? obj.pubkey : '',
            name: (dtag && String(dtag[1]).startsWith('sfx-pack/')) ? String(dtag[1]).slice('sfx-pack/'.length) : '',
            eventId: typeof obj.id === 'string' ? obj.id : '',
            createdAt: Number.isFinite(obj.created_at) ? obj.created_at : 0
          };
          obj = JSON.parse(obj.content);
        }
        const pack = sanitizeSfxPack(obj);
        if (!pack) { showMsg('sfxPack.errorInvalid', true); return; }
        _pendingSfxPackUpdate = null;
        settingsManager.set('sfxPack', { ...pack, source });
        syncSfxPackUI(settingsManager.settings);
        window.dispatchEvent(new CustomEvent('nokakoi:sfx-pack-updated'));
        window.dispatchEvent(new CustomEvent('nokakoi:settings-summary-dirty'));
        showMsg('sfxPack.appliedMsg', false);
        playFamicomSfx('publish', { force: true });
      } catch (e) {
        showMsg('sfxPack.errorInvalid', true);
      }
    };
  }
  const sfxPackClearBtn = $('sfxPackClearBtn');
  if (sfxPackClearBtn) {
    sfxPackClearBtn.onclick = function () {
      _pendingSfxPackUpdate = null;
      settingsManager.set('sfxPack', null);
      syncSfxPackUI(settingsManager.settings);
      window.dispatchEvent(new CustomEvent('nokakoi:sfx-pack-updated'));
      window.dispatchEvent(new CustomEvent('nokakoi:settings-summary-dirty'));
      const msg = $('sfxPackClearMsg');
      if (msg) {
        msg.hidden = false;
        msg.textContent = t('sfxPack.clearedMsg');
        msg.classList.remove('is-error');
      }
    };
  }
  const sfxPackCheckUpdateBtn = $('sfxPackCheckUpdateBtn');
  if (sfxPackCheckUpdateBtn) {
    sfxPackCheckUpdateBtn.onclick = async function () {
      const msg = $('sfxPackCheckMsg');
      const showMsg = (key, isError) => {
        if (!msg) return;
        msg.hidden = false;
        msg.textContent = t(key);
        msg.classList.toggle('is-error', !!isError);
      };
      const raw = settingsManager.settings && settingsManager.settings.sfxPack;
      const source = getSfxPackSource(raw);
      if (!source) { showMsg('sfxPack.updateNotFound', true); return; }
      sfxPackCheckUpdateBtn.disabled = true;
      sfxPackCheckUpdateBtn.textContent = t('sfxPack.checkingUpdate');
      try {
        const state = typeof window !== 'undefined' ? window.__nostrState : null;
        const { fetchLatestEvent } = await import('../../core/replaceable-event.js');
        const latest = await fetchLatestEvent(state, 30078, source.pubkey, {
          dTag: `sfx-pack/${source.name}`,
          timeout: 5000
        });
        const result = classifySfxPackUpdate(raw, latest);
        if (result.status === 'update') {
          _pendingSfxPackUpdate = result;
          showMsg('sfxPack.updateAvailable', false);
        } else if (result.status === 'latest') {
          _pendingSfxPackUpdate = null;
          // 同じ内容で再公開されていたら出所だけ最新に寄せる
          if (result.source && result.source.eventId && result.source.eventId !== source.eventId) {
            settingsManager.set('sfxPack', { ...raw, source: result.source });
            window.dispatchEvent(new CustomEvent('nokakoi:sfx-pack-updated'));
          }
          showMsg('sfxPack.updateLatest', false);
        } else if (result.status === 'withdrawn') {
          _pendingSfxPackUpdate = null;
          showMsg('sfxPack.updateWithdrawn', true);
        } else {
          _pendingSfxPackUpdate = null;
          showMsg('sfxPack.updateNotFound', true);
        }
      } catch (e) {
        _pendingSfxPackUpdate = null;
        showMsg('sfxPack.updateNotFound', true);
      } finally {
        sfxPackCheckUpdateBtn.disabled = false;
        sfxPackCheckUpdateBtn.textContent = t('sfxPack.checkUpdate');
        syncSfxPackUI(settingsManager.settings);
      }
    };
  }
  const sfxPackUpdateBtn = $('sfxPackUpdateBtn');
  if (sfxPackUpdateBtn) {
    sfxPackUpdateBtn.onclick = function () {
      if (!_pendingSfxPackUpdate || !_pendingSfxPackUpdate.pack) return;
      const pending = _pendingSfxPackUpdate;
      _pendingSfxPackUpdate = null;
      settingsManager.set('sfxPack', { ...pending.pack, source: pending.source });
      syncSfxPackUI(settingsManager.settings);
      window.dispatchEvent(new CustomEvent('nokakoi:sfx-pack-updated'));
      window.dispatchEvent(new CustomEvent('nokakoi:settings-summary-dirty'));
      const msg = $('sfxPackUpdateMsg');
      if (msg) {
        msg.hidden = false;
        msg.textContent = t('sfxPack.updatedMsg');
        msg.classList.remove('is-error');
      }
      playFamicomSfx('publish', { force: true });
    };
  }
  const SFX_PUBLISH_RIGHTS_KEY = 'nokakoi:sfx-publish-rights-seen';
  let _sfxPrepared = null;
  let _sfxFork = null; // チェックで検証済みのフォーク情報（公開時に再検証する）
  let _sfxCheckSeq = 0; // 非同期チェックの競合ガード
  const sfxPublishCheckBtn = $('sfxPublishCheckBtn');
  const sfxPublishBtn = $('sfxPublishBtn');
  if (sfxPublishCheckBtn && sfxPublishBtn) {
    const checkMsg = $('sfxPublishCheckMsg');
    const pubMsg = $('sfxPublishMsg');
    const summaryEl = $('sfxPublishSummary');
    const rightsEl = $('sfxPublishRights');
    const resultEl = $('sfxPublishResult');
    const forkRow = $('sfxPublishForkRow');
    const forkInput = $('sfxPublishForkNaddr');
    const showLine = (el, key, isError, params) => {
      if (!el) return;
      el.hidden = false;
      el.textContent = t(key, params);
      el.classList.toggle('is-error', !!isError);
    };
    const getPublishType = () => {
      const checked = document.querySelector('input[name="sfxPublishType"]:checked');
      return checked && checked.value === 'pack' ? 'pack' : 'song';
    };
    const getState = () => (typeof window !== 'undefined' ? window.__nostrState : null);
    const getPubkey = () => {
      try { return localStorage.getItem('pubkey') || ''; } catch (e) { return ''; }
    };
    const invalidatePrepared = () => {
      _sfxPrepared = null;
      _sfxFork = null;
      _sfxCheckSeq += 1;
      sfxPublishBtn.disabled = true;
      if (summaryEl) summaryEl.hidden = true;
      if (resultEl) resultEl.hidden = true;
    };
    const syncForkRowVisibility = () => {
      if (forkRow) forkRow.hidden = getPublishType() !== 'song';
    };
    document.querySelectorAll('input[name="sfxPublishType"]').forEach((radio) => {
      radio.addEventListener('change', () => {
        const prefix = $('sfxPublishPrefix');
        if (prefix) prefix.textContent = getPublishType() === 'pack' ? 'sfx-pack/' : 'sfx-song/';
        syncForkRowVisibility();
        invalidatePrepared();
      });
    });
    syncForkRowVisibility();
    const nameInput = $('sfxPublishName');
    const jsonInput = $('sfxPublishInput');
    if (nameInput) nameInput.addEventListener('input', invalidatePrepared);
    if (jsonInput) jsonInput.addEventListener('input', invalidatePrepared);
    if (forkInput) forkInput.addEventListener('input', invalidatePrepared);

    const forkErrorKey = (error) => {
      if (error === 'fork-invalid-naddr') return 'sfxPublish.errorForkInvalidNaddr';
      if (error === 'fork-parent-not-found') return 'sfxPublish.errorForkParentNotFound';
      if (error === 'fork-root-not-collab') return 'sfxPublish.errorForkRootNotCollab';
      if (error === 'fork-bpm-mismatch') return 'sfxPublish.errorForkBpmMismatch';
      if (error === 'fork-same-name') return 'sfxPublish.errorForkSameName';
      if (error === 'fork-no-tracks') return 'sfxPublish.errorForkNoTracks';
      return 'sfxPublish.errorForkParentInvalid';
    };
    // スタジオと同じく公開先リレーをヒントにする。親が見えたリレーが
    // 分かればそちらを優先する（解決側が親を見つけやすくなる）。
    const forkRelayHint = (state, parentEv) => {
      try {
        const seen = getBestRelayHint(state, parentEv);
        if (seen) return seen;
      } catch (e) { }
      const writeRelays = getWriteRelays(state.relays);
      if (writeRelays && writeRelays.length) return writeRelays[0];
      const readRelays = getReadRelays(state.relays);
      return readRelays && readRelays.length ? readRelays[0] : '';
    };
    // フォーク元 naddr から親・大元を取得して検証する（チェック時と公開時の両方）。
    const resolveForkForPublish = async (prepared, forkText) => {
      const nip19 = getNip19();
      const parsed = parseForkSourceNaddr(
        forkText,
        nip19 && typeof nip19.decode === 'function' ? (s) => nip19.decode(s) : null
      );
      if (!parsed.ok) return parsed;
      const state = getState();
      if (!state || !state.pool) return { ok: false, error: 'fork-no-state' };
      const { fetchLatestEvent } = await import('../../core/replaceable-event.js');
      const parentEv = await fetchLatestEvent(state, 30078, parsed.pubkey, {
        dTag: parsed.identifier,
        timeout: 4000
      });
      if (!parentEv) return { ok: false, error: 'fork-parent-not-found' };
      let rootEv = parentEv;
      const parentForkTags = getSfxSongForkTags(parentEv);
      if (parentForkTags) {
        rootEv = await fetchSfxSongEventById(parentForkTags.rootId);
        if (!rootEv) return { ok: false, error: 'fork-parent-invalid' };
      }
      const rootInfo = getSfxSongEventInfo(rootEv);
      const rootLatestEv = rootInfo
        ? await fetchLatestEvent(state, 30078, rootEv.pubkey, {
            dTag: 'sfx-song/' + rootInfo.name,
            timeout: 4000
          })
        : null;
      const validated = validateForkPublishInputs(prepared, {
        parentEv,
        rootEv,
        rootLatestEv,
        signerPubkey: getPubkey()
      });
      if (!validated.ok) return validated;
      if (parentForkTags) {
        // 中間のチェーン（循環・中間の bpm ずれ等）は再生側と同じ解決で確かめる
        const resolved = await resolveSfxSongFork(parentEv, fetchSfxSongEventById);
        if (resolved.status !== 'ok') return { ok: false, error: 'fork-parent-invalid' };
      }
      return { ok: true, fork: validated.fork, parentEv, rootEv };
    };

    sfxPublishCheckBtn.onclick = async function () {
      const type = getPublishType();
      const prepared = prepareSfxPublish(type, nameInput ? nameInput.value : '', jsonInput ? jsonInput.value : '');
      if (!prepared.ok) {
        _sfxPrepared = null;
        _sfxFork = null;
        sfxPublishBtn.disabled = true;
        if (summaryEl) summaryEl.hidden = true;
        const key = prepared.error === 'invalid-json' ? 'sfxPublish.errorInvalidJson'
          : prepared.error === 'invalid-name' ? 'sfxPublish.errorInvalidName'
          : 'sfxPublish.errorInvalidContent';
        showLine(checkMsg, key, true);
        return;
      }
      // フォーク元が入っていれば、親・大元を取得して検証する（曲のみ）
      let fork = null;
      const forkText = type === 'song' && forkInput ? forkInput.value.trim() : '';
      if (forkText) {
        const seq = ++_sfxCheckSeq;
        sfxPublishBtn.disabled = true;
        const forkRes = await resolveForkForPublish(prepared, forkText);
        if (seq !== _sfxCheckSeq) return; // 入力が変わったので古い結果は捨てる
        if (!forkRes.ok) {
          _sfxPrepared = null;
          _sfxFork = null;
          sfxPublishBtn.disabled = true;
          if (summaryEl) summaryEl.hidden = true;
          if (forkRes.error === 'fork-no-state') {
            showLine(checkMsg, 'sfxPublish.errorNoState', true);
          } else {
            showLine(checkMsg, forkErrorKey(forkRes.error), true, { bpm: forkRes.rootBpm });
          }
          return;
        }
        fork = forkRes.fork;
      }
      _sfxPrepared = prepared;
      _sfxFork = fork;
      if (checkMsg) checkMsg.hidden = true;
      if (summaryEl) {
        const s = prepared.summary;
        summaryEl.hidden = false;
        summaryEl.textContent = prepared.type === 'song'
          ? t(s.title ? 'sfxPublish.summarySong' : 'sfxPublish.summarySongNoTitle',
              { title: s.title, bpm: s.bpm, beats: s.beats, sec: Math.round(s.durationSec), tracks: s.trackCount })
          : t(s.title ? 'sfxPublish.summaryPack' : 'sfxPublish.summaryPackNoTitle',
              { title: s.title, count: s.soundCount });
        if (fork) {
          summaryEl.textContent += ' / ' + t('sfxPublish.forkSummary', { title: fork.rootTitle || fork.rootName });
        }
        if (prepared.normalized) summaryEl.textContent += '（' + t('sfxPublish.normalized') + '）';
      }
      // 権利の注意書きは初回のみ、公開ボタンの直前に出す
      try {
        if (!localStorage.getItem(SFX_PUBLISH_RIGHTS_KEY) && rightsEl) {
          rightsEl.hidden = false;
          rightsEl.textContent = t('sfxPublish.rights');
          localStorage.setItem(SFX_PUBLISH_RIGHTS_KEY, '1');
        }
      } catch (e) { }
      const state = getState();
      if (state && state.signer === 'read-only') {
        sfxPublishBtn.disabled = true;
        showLine(pubMsg, 'sfxPublish.errorReadonly', true);
        return;
      }
      if (pubMsg) pubMsg.hidden = true;
      sfxPublishBtn.disabled = false;
      // 同名の既存公開があれば上書き警告を出す
      const pubkey = getPubkey();
      if (state && pubkey) {
        try {
          const { fetchLatestEvent } = await import('../../core/replaceable-event.js');
          const existing = await fetchLatestEvent(state, 30078, pubkey, { dTag: prepared.dTag, timeout: 4000 });
          if (existing && _sfxPrepared === prepared) {
            showLine(checkMsg, 'sfxPublish.overwriteWarn', false);
          }
        } catch (e) { }
      }
    };

    sfxPublishBtn.onclick = async function () {
      if (!_sfxPrepared) return;
      const prepared = _sfxPrepared;
      const state = getState();
      if (!state) { showLine(pubMsg, 'sfxPublish.errorNoState', true); return; }
      if (state.signer === 'read-only') { showLine(pubMsg, 'sfxPublish.errorReadonly', true); return; }
      const pubkey = getPubkey();
      sfxPublishBtn.disabled = true;
      showLine(pubMsg, 'sfxPublish.publishing', false);
      if (resultEl) resultEl.hidden = true;
      try {
        const { publishReplaceableEvent, fetchLatestEvent } = await import('../../core/replaceable-event.js');
        // フォーク公開は公開直前に再検証する（大元の collab が外れていたら止める）
        let forkTags = null;
        if (_sfxFork) {
          const forkText = forkInput ? forkInput.value.trim() : '';
          const forkRes = await resolveForkForPublish(prepared, forkText);
          if (!forkRes.ok) {
            if (forkRes.error === 'fork-no-state') {
              showLine(pubMsg, 'sfxPublish.errorNoState', true);
            } else {
              showLine(pubMsg, forkErrorKey(forkRes.error), true, { bpm: forkRes.rootBpm });
            }
            sfxPublishBtn.disabled = false;
            return;
          }
          forkTags = buildForkTags(forkRes.parentEv, forkRes.rootEv, forkRelayHint(state, forkRes.parentEv));
          if (!forkTags.length) {
            showLine(pubMsg, 'sfxPublish.errorForkParentInvalid', true);
            sfxPublishBtn.disabled = false;
            return;
          }
        }
        const draft = buildSfxPublishDraft(prepared, pubkey, forkTags);
        const res = await publishReplaceableEvent(state, draft);
        if (!res || !res.ok) {
          showLine(pubMsg, 'sfxPublish.publishFailed', true);
          sfxPublishBtn.disabled = false;
          return;
        }
        showLine(pubMsg, 'sfxPublish.published', false);
        playFamicomSfx('publish', { force: true });
        if (resultEl) {
          resultEl.hidden = false;
          let naddr = '';
          try {
            const nip19 = getNip19();
            if (nip19 && typeof nip19.naddrEncode === 'function') {
              naddr = nip19.naddrEncode({ kind: 30078, pubkey, identifier: prepared.dTag, relays: [] });
            }
          } catch (e) { }
          resultEl.textContent = (naddr ? 'nostr:' + naddr + ' / ' : '') + t('sfxPublish.confirming');
        }
        // 読み取りリレーから1件でも返れば確認できたことにする（全応答は待たない）
        if (pubkey) {
          let confirmed = false;
          const latest = await fetchLatestEvent(state, 30078, pubkey, {
            dTag: prepared.dTag,
            timeout: 8000,
            onEvent: (ev) => {
              if (ev && res.event && ev.id === res.event.id && resultEl) {
                confirmed = true;
                resultEl.textContent = resultEl.textContent.replace(t('sfxPublish.confirming'), t('sfxPublish.confirmed'));
              }
            }
          });
          if (!confirmed && latest && res.event && latest.id === res.event.id && resultEl) {
            confirmed = true;
            resultEl.textContent = resultEl.textContent.replace(t('sfxPublish.confirming'), t('sfxPublish.confirmed'));
          }
          if (!confirmed && resultEl) {
            // タイムアウトまでに応答が無ければ「確認中…」を残さず、その旨に差し替える
            resultEl.textContent = resultEl.textContent.replace(t('sfxPublish.confirming'), t('sfxPublish.confirmTimeout'));
          }
        }
      } catch (e) {
        showLine(pubMsg, 'sfxPublish.publishFailed', true);
        sfxPublishBtn.disabled = false;
      }
    };
  }
  document.querySelectorAll('[data-sfx-kind]').forEach((box) => {
    box.onchange = function () {
      const current = settingsManager.settings.famicomSfxKinds;
      const next = (current && typeof current === 'object') ? { ...current } : {};
      next[box.dataset.sfxKind] = box.checked === true;
      settingsManager.set('famicomSfxKinds', next);
    };
  });
  document.querySelectorAll('[data-sfx-preview]').forEach((btn) => {
    btn.onclick = function () {
      playFamicomSfx(btn.dataset.sfxPreview, { force: true });
    };
  });

  showAvatarsCheck.checked = settingsManager.settings.showAvatars !== false;
  if (showTimelineMediaCheck) showTimelineMediaCheck.checked = settingsManager.settings.showTimelineMedia === true;
  if (showCustomEmojiCheck) showCustomEmojiCheck.checked = settingsManager.settings.showCustomEmoji !== false;
  if (showPetnamesCheck) showPetnamesCheck.checked = settingsManager.settings.showPetnames !== false;
  const autoExpandSteganographyCheck = $('autoExpandSteganographyCheck');
  if (autoExpandSteganographyCheck) autoExpandSteganographyCheck.checked = settingsManager.settings.autoExpandSteganography === true;

  if (showMusicStatusCheck) {
    showMusicStatusCheck.checked = settingsManager.settings.showMusicStatus !== false;
  }

  renderTabSettingsUI(settingsManager, $('tabSettingsList'));

  if (showHomeReactionsCheck) showHomeReactionsCheck.checked = settingsManager.settings.showHomeReactions === true;
  const showHomeChannelCheck = $('showHomeChannelCheck');
  if (showHomeChannelCheck) showHomeChannelCheck.checked = settingsManager.settings.showHomeChannel === true;
  const showHomeRepost16Check = $('showHomeRepost16Check');
  if (showHomeRepost16Check) showHomeRepost16Check.checked = settingsManager.settings.showHomeRepost16 === true;
  const disableBlinkCheck = $('disableBlinkCheck');
  if (disableBlinkCheck) disableBlinkCheck.checked = settingsManager.settings.disableBlink === true;
  const mentionBackgroundNotificationCheck = $('mentionBackgroundNotificationCheck');
  if (mentionBackgroundNotificationCheck) {
    mentionBackgroundNotificationCheck.checked = settingsManager.settings.mentionNotificationMode === 'background';
  }
  const fetchFollowEmojiCheck = $('fetchFollowEmojiCheck');
  if (fetchFollowEmojiCheck) fetchFollowEmojiCheck.checked = settingsManager.settings.fetchFollowEmoji === true;
  const showReceivedDeltaCheck = $('showReceivedDeltaCheck');
  if (showReceivedDeltaCheck) showReceivedDeltaCheck.checked = settingsManager.settings.showReceivedDelta !== false;
  const alwaysShowRelayProgressCheck = $('alwaysShowRelayProgressCheck');
  const alwaysShowRelayProgress = settingsManager.settings.alwaysShowRelayProgress === true;
  if (alwaysShowRelayProgressCheck) alwaysShowRelayProgressCheck.checked = alwaysShowRelayProgress;
  setRelayProgressAlwaysShow(alwaysShowRelayProgress);
  if (showProfileReactionsCheck) showProfileReactionsCheck.checked = settingsManager.settings.showProfileReactions === true;
  const showProfileChannelCheck = $('showProfileChannelCheck');
  if (showProfileChannelCheck) showProfileChannelCheck.checked = settingsManager.settings.showProfileChannel === true;
  const showProfileRepost16Check = $('showProfileRepost16Check');
  if (showProfileRepost16Check) showProfileRepost16Check.checked = settingsManager.settings.showProfileRepost16 === true;
  if (showProfileBannerCheck) showProfileBannerCheck.checked = settingsManager.settings.showProfileBanner === true;

  const showClientNameCheck = $('showClientNameCheck');
  const attachClientNameCheck = $('attachClientNameCheck');
  const alwaysUseNip22CommentCheck = $('alwaysUseNip22CommentCheck');
  const clientNameInput = $('clientNameInput');
  if (showClientNameCheck) showClientNameCheck.checked = settingsManager.settings.showClientName !== false;
  if (attachClientNameCheck) attachClientNameCheck.checked = settingsManager.settings.attachClientName !== false;
  if (alwaysUseNip22CommentCheck) alwaysUseNip22CommentCheck.checked = settingsManager.settings.alwaysUseNip22Comment === true;
  if (clientNameInput) clientNameInput.value = settingsManager.settings.clientName || 'nokakoi';

  try { if (window && window.settingsComposerManager) window.settingsComposerManager.registerContainer(document.getElementById('settingsPanel')); } catch (e) { }

  if (showClientNameCheck) {
    showClientNameCheck.onchange = function () {
      settingsManager.set('showClientName', showClientNameCheck.checked);
      try { restartFeeds(true); } catch (e) { }
    };
  }
  if (attachClientNameCheck) {
    attachClientNameCheck.onchange = function () {
      settingsManager.set('attachClientName', attachClientNameCheck.checked);
    };
  }
  if (alwaysUseNip22CommentCheck) {
    alwaysUseNip22CommentCheck.onchange = function () {
      settingsManager.set('alwaysUseNip22Comment', alwaysUseNip22CommentCheck.checked);
    };
  }
  if (clientNameInput) {
    clientNameInput.onchange = function () {
      settingsManager.set('clientName', clientNameInput.value || 'nokakoi');
    };
  }

  if (showHomeReactionsCheck) {
    showHomeReactionsCheck.onchange = function () {
      setShowHomeReactionsEnabled(settingsManager, showHomeReactionsCheck.checked, restartFeeds);
    };
  }

  if (showHomeChannelCheck) {
    showHomeChannelCheck.onchange = function () {
      settingsManager.set('showHomeChannel', showHomeChannelCheck.checked);
      try { restartFeeds(true); } catch (e) { }
    };
  }

  if (showHomeRepost16Check) {
    showHomeRepost16Check.onchange = function () {
      settingsManager.set('showHomeRepost16', showHomeRepost16Check.checked);
      try { restartFeeds(true); } catch (e) { }
    };
  }

  if (fetchFollowEmojiCheck) {
    fetchFollowEmojiCheck.onchange = function () {
      settingsManager.set('fetchFollowEmoji', fetchFollowEmojiCheck.checked);
      try { window.dispatchEvent(new Event('softReloadRequest')); } catch (e) { }
    };
  }

  if (showReceivedDeltaCheck) {
    showReceivedDeltaCheck.onchange = function () {
      setShowReceivedDeltaEnabled(settingsManager, showReceivedDeltaCheck.checked);
    };
  }

  if (alwaysShowRelayProgressCheck) {
    alwaysShowRelayProgressCheck.onchange = function () {
      setAlwaysShowRelayProgressEnabled(settingsManager, alwaysShowRelayProgressCheck.checked);
    };
  }

  if (disableBlinkCheck) {
    disableBlinkCheck.onchange = function () {
      settingsManager.set('disableBlink', disableBlinkCheck.checked);
      if (disableBlinkCheck.checked) {
        setMentionBlink(false);
        try {
          const topBtn = document.getElementById('scrollToTopBtn');
          if (topBtn) topBtn.classList.remove('has-new');
        } catch (e) { }
      }
    };
  }

  if (mentionBackgroundNotificationCheck) {
    mentionBackgroundNotificationCheck.onchange = async function () {
      const enabled = mentionBackgroundNotificationCheck.checked;
      if (!enabled) {
        settingsManager.set('mentionNotificationMode', 'off');
        return;
      }
      try {
        const permOk = await ensureNotificationPermission();
        if (!permOk) {
          mentionBackgroundNotificationCheck.checked = false;
          settingsManager.set('mentionNotificationMode', 'off');
          try {
            showToast(t('mentionBackgroundNotification.permission_denied'), { type: 'info', duration: 4000 });
          } catch (e) { }
          return;
        }
        settingsManager.set('mentionNotificationMode', 'background');
      } catch (e) {
        mentionBackgroundNotificationCheck.checked = false;
        settingsManager.set('mentionNotificationMode', 'off');
      }
    };
  }

  if (showProfileReactionsCheck) {
    showProfileReactionsCheck.onchange = function () {
      settingsManager.set('showProfileReactions', showProfileReactionsCheck.checked);
    };
  }

  if (showProfileChannelCheck) {
    showProfileChannelCheck.onchange = function () {
      settingsManager.set('showProfileChannel', showProfileChannelCheck.checked);
    };
  }

  if (showProfileRepost16Check) {
    showProfileRepost16Check.onchange = function () {
      settingsManager.set('showProfileRepost16', showProfileRepost16Check.checked);
    };
  }

  if (showProfileBannerCheck) {
    showProfileBannerCheck.onchange = function () {
      settingsManager.set('showProfileBanner', showProfileBannerCheck.checked);
    };
  }

  showAvatarsCheck.onchange = function () {
    settingsManager.set('showAvatars', showAvatarsCheck.checked);
    try {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('settings:showAvatarsUpdated'));
      }
    } catch (_e) { }
    try {
      import('../../core/auth/auth-core.js').then(m => {
        if (m && typeof m.updateHeaderName === 'function') {
          const state = (typeof window !== 'undefined' && window.__nostrState) || null;
          m.updateHeaderName(state);
        }
      });
    } catch (e) { }
    try { restartFeeds(true); } catch (e) { }
  };

  if (showTimelineMediaCheck) {
    showTimelineMediaCheck.onchange = function () {
      setShowTimelineMediaEnabled(settingsManager, showTimelineMediaCheck.checked, restartFeeds);
    };
  }

  if (showCustomEmojiCheck) {
    showCustomEmojiCheck.addEventListener('change', () => {
       settingsManager.set('showCustomEmoji', showCustomEmojiCheck.checked);
    });
  }

  if (showPetnamesCheck) {
    showPetnamesCheck.addEventListener('change', () => {
      settingsManager.set('showPetnames', showPetnamesCheck.checked);
      try {
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('settings:showPetnamesUpdated'));
        }
      } catch (_e) { }
      try {
        import('../../core/auth/auth-core.js').then(m => {
          if (m && typeof m.updateHeaderName === 'function') {
            const state = (typeof window !== 'undefined' && window.__nostrState) || null;
            m.updateHeaderName(state);
          }
        });
      } catch (e) { }
      // 名前表示を切り替えるためタイムラインを再描画する
      try { restartFeeds(true); } catch (e) { }
    });
  }

  if (autoExpandSteganographyCheck) {
    autoExpandSteganographyCheck.addEventListener('change', () => {
      setAutoExpandSteganographyEnabled(settingsManager, autoExpandSteganographyCheck.checked);
    });
  }

  if (showMusicStatusCheck) {
    showMusicStatusCheck.onchange = function() {
      settingsManager.set('showMusicStatus', showMusicStatusCheck.checked);
      try { restartFeeds(true); } catch (e) { }
    };
  }


  const themeSelect = $('themeSelect');
  if (themeSelect) {
    const current = settingsManager.settings.theme || 'light';
    themeSelect.value = current;
    const resolveInitial = (val) => {
      if (val === 'system') {
        if (window.matchMedia && typeof window.matchMedia === 'function') {
          return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
        }
        return 'light';
      }
      return val || 'light';
    };
    applyTheme(resolveInitial(current));

    let mq = null;
    const systemListener = (e) => { if (settingsManager.get('theme') === 'system') applyTheme(e.matches ? 'light' : 'dark'); };
    const setupSystemListener = () => {
      if (mq) mq.removeEventListener('change', systemListener);
      if (window.matchMedia) {
        mq = window.matchMedia('(prefers-color-scheme: light)');
        mq.addEventListener('change', systemListener);
      }
    };
    if (current === 'system') setupSystemListener();

    themeSelect.onchange = function () {
      const v = themeSelect.value;
      settingsManager.set('theme', v);
      if (v === 'system') { applyTheme(resolveInitial('system')); setupSystemListener(); }
      else { applyTheme(v); if (mq) { try { mq.removeEventListener('change', systemListener); } catch (e) { try { mq.removeListener(systemListener); } catch { } } mq = null; } }
    };
  }

  const colorThemePicker = $('colorThemePicker');
  if (colorThemePicker) {
    const currentColor = settingsManager.settings.colorTheme || 'pink';
    applyColorTheme(currentColor);
    syncColorThemePicker(currentColor);

    const activateColorTheme = (nextColor) => {
      if (!nextColor) return;
      settingsManager.set('colorTheme', nextColor);
      applyColorTheme(nextColor);
      syncColorThemePicker(nextColor);
      updateSettingsGroupSummaries(settingsManager);
    };

    const swatches = Array.from(colorThemePicker.querySelectorAll('.color-theme-swatch'));
    swatches.forEach(btn => {
      btn.onclick = function () {
        activateColorTheme(btn.dataset.colorTheme);
      };
    });

    colorThemePicker.onkeydown = function (e) {
      const idx = swatches.indexOf(document.activeElement);
      if (idx === -1 || !swatches.length) return;
      let nextIdx = -1;
      if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
        nextIdx = (idx + 1) % swatches.length;
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
        nextIdx = (idx - 1 + swatches.length) % swatches.length;
      } else if (e.key === 'Home') {
        nextIdx = 0;
      } else if (e.key === 'End') {
        nextIdx = swatches.length - 1;
      }
      if (nextIdx >= 0) {
        e.preventDefault();
        const target = swatches[nextIdx];
        target.focus();
        activateColorTheme(target.dataset.colorTheme);
      }
    };
  }

  const bgBrightnessInput = $('bgBrightnessInput');
  if (bgBrightnessInput) {
    const currentBrightness = getBrightnessForCurrentTheme(settingsManager);
    bgBrightnessInput.value = currentBrightness;
    applyBgBrightness(currentBrightness);
    bgBrightnessInput.oninput = function () {
      applyBgBrightness(bgBrightnessInput.value);
    };
    bgBrightnessInput.onchange = function () {
      const v = parseInt(bgBrightnessInput.value, 10) || 100;
      const mode = getCurrentThemeMode();
      settingsManager.set(`bgBrightness_${mode}`, v);
      applyBgBrightness(v);
    };
  }

  const fontSizeInput = $('fontSizeInput');
  const fontSizeResetBtn = $('fontSizeResetBtn');
  const currentFontSize = clampFontSize(settingsManager.get('fontSize'));
  applyFontSize(currentFontSize);
  if (fontSizeInput) {
    fontSizeInput.value = String(currentFontSize);
    fontSizeInput.oninput = function () {
      applyFontSize(fontSizeInput.value);
    };
    fontSizeInput.onchange = function () {
      const v = clampFontSize(fontSizeInput.value);
      fontSizeInput.value = String(v);
      settingsManager.set('fontSize', v);
      applyFontSize(v);
    };
  }
  if (fontSizeResetBtn) {
    fontSizeResetBtn.onclick = function () {
      settingsManager.set('fontSize', FONT_SIZE_DEFAULT);
      if (fontSizeInput) fontSizeInput.value = String(FONT_SIZE_DEFAULT);
      applyFontSize(FONT_SIZE_DEFAULT);
    };
  }

  const eventLinkTitleInput = $('eventLinkTitleInput');
  const eventLinkUrlInput = $('eventLinkUrlInput');
  const eventLinkSaveStatus = $('eventLinkSaveStatus');

  if (eventLinkTitleInput && eventLinkUrlInput) {
    const rawTitle = (typeof settingsManager.getRaw === 'function') ? settingsManager.getRaw('eventLinkTitle') : null;
    const rawUrl = (typeof settingsManager.getRaw === 'function') ? settingsManager.getRaw('eventLinkUrl') : null;

    const effectiveTitle = (rawTitle === null || typeof rawTitle === 'undefined') ? (settingsManager.get('eventLinkTitle') || EVENTLINK_DEFAULT_TITLE) : rawTitle;
    const effectiveUrl = (rawUrl === null || typeof rawUrl === 'undefined') ? (settingsManager.get('eventLinkUrl') || EVENTLINK_DEFAULT_URL) : rawUrl;

    eventLinkTitleInput.value = effectiveTitle;
    eventLinkUrlInput.value = effectiveUrl;

    const persistEventLink = debounce(() => {
      try {
        const tval = eventLinkTitleInput.value || '';
        const uval = eventLinkUrlInput.value || '';

        settingsManager.set('eventLinkTitle', tval);
        settingsManager.set('eventLinkUrl', uval);

        if (eventLinkSaveStatus) {
          eventLinkSaveStatus.textContent = t('eventlink.saved');
          setTimeout(() => {
            try { if (eventLinkSaveStatus && eventLinkSaveStatus.textContent === t('eventlink.saved')) eventLinkSaveStatus.textContent = ''; } catch (e) { }
          }, 1200);
        }
      } catch (e) {
        console.warn('[UI] event link 設定の保存に失敗', e);
      }
    }, 400);

    eventLinkTitleInput.addEventListener('input', persistEventLink);
    eventLinkUrlInput.addEventListener('input', persistEventLink);
  }

  const clearCacheBtn = $('clearCacheBtn');
  const clearCacheStatus = $('clearCacheStatus');
  if (clearCacheBtn) {
    clearCacheBtn.onclick = async function () {
      try {
        if (clearCacheStatus) {
          clearCacheStatus.dataset.i18nKey = 'clear.inprogress';
          try { clearCacheStatus.dataset.i18nParams = ''; } catch (e) { }
          clearCacheStatus.textContent = t('clear.inprogress');
        }
        settingsManager.set('postLinkTitle', POSTLINK_DEFAULT_TITLE);
        settingsManager.set('postLinkUrl', POSTLINK_DEFAULT_URL);
        settingsManager.set('eventLinkTitle', EVENTLINK_DEFAULT_TITLE);
        settingsManager.set('eventLinkUrl', EVENTLINK_DEFAULT_URL);
        try {
          settingsManager.set('showClientName', true);
          settingsManager.set('attachClientName', true);
          settingsManager.set('clientName', 'nokakoi');
        } catch (e) { }
        try {
          settingsManager.set('bgBrightness', 100);
          settingsManager.set('bgBrightness_light', 100);
          settingsManager.set('bgBrightness_dark', 100);
          applyBgBrightness(100);
          const bgInput = $('bgBrightnessInput');
          if (bgInput) bgInput.value = 100;
        } catch (e) { }
        try {
          settingsManager.set('fontSize', FONT_SIZE_DEFAULT);
          applyFontSize(FONT_SIZE_DEFAULT);
          const fsInput = $('fontSizeInput');
          if (fsInput) fsInput.value = String(FONT_SIZE_DEFAULT);
        } catch (e) { }
        try { clearGeoRelayCache(); } catch (e) { }
        try { localStorage.removeItem('nokakoi:sfx-publish-rights-seen'); } catch (e) { }
        if (typeof updatePostLinkButtonAndModal === 'function') updatePostLinkButtonAndModal(POSTLINK_DEFAULT_TITLE, POSTLINK_DEFAULT_URL);
        if (typeof resetScrollToTopButtonPosition === 'function') resetScrollToTopButtonPosition();
        const registrations = await navigator.serviceWorker.getRegistrations();
        for (const registration of registrations) await registration.unregister();
        const cacheNames = await caches.keys();
        await Promise.all(cacheNames.map(name => caches.delete(name)));
        if (clearCacheStatus) {
          clearCacheStatus.dataset.i18nKey = 'clear.done';
          try { clearCacheStatus.dataset.i18nParams = ''; } catch (e) { }
          clearCacheStatus.textContent = t('clear.done');
        }
        try {
          const toastDur = 3000;
          showToast(t('clear.done'), { type: 'success', duration: toastDur });
          setTimeout(() => { try { window.location.reload(true); } catch (e) { } }, toastDur + 200);
        } catch (e) { try { window.location.reload(true); } catch (ee) { } }
      } catch (e) {
        console.error('[UI] キャッシュクリア失敗:', e);
        if (clearCacheStatus) {
          try { clearCacheStatus.dataset.i18nKey = 'clear.error'; clearCacheStatus.dataset.i18nParams = JSON.stringify({ msg: (e && e.message) }); } catch (ee) { }
          try { clearCacheStatus.textContent = t('clear.error', { msg: (e && e.message) }); } catch (ee) { clearCacheStatus.textContent = (e && e.message) || String(e); }
        }
        try { showToast(t('clear.error', { msg: (e && e.message) }), { type: 'error', duration: 5000 }); } catch (ee) { }
      }
    };
  }

  try {
    const langSelect = document.getElementById('langSelect');
    if (langSelect) {
      try { langSelect.value = (localStorage.getItem('lang') || 'ja'); } catch (e) { }
      langSelect.onchange = function () {
        try {
          const v = langSelect.value || 'ja';
          import('../../utils/i18n.js').then(m => {
            try {
              if (m && m.setLang) m.setLang(v);
            } catch (e) { }
            try {
              const toastDur = 3000;
              showToast(t('lang.changed_reload'), { type: 'info', duration: toastDur });
              setTimeout(() => { try { window.location.reload(); } catch (e) { } }, toastDur);
            } catch (e) {
              try { window.location.reload(); } catch (e) { }
            }
          }).catch(() => { try { window.location.reload(); } catch (e) { } });
        } catch (e) { try { window.location.reload(); } catch (e) { } }
      };
    }
  } catch (e) { }

  const previewMaxLengthInput = document.getElementById('previewMaxLengthInput');
  if (previewMaxLengthInput) {
    const val = settingsManager.get('previewMaxLength');
    previewMaxLengthInput.value = val && !isNaN(val) ? val : MAX_PREVIEW_LENGTH;
    previewMaxLengthInput.onchange = function () {
      let v = parseInt(previewMaxLengthInput.value, 10);
      if (isNaN(v) || v < 1) v = 1;
      if (v > 100000) v = 100000;
      settingsManager.set('previewMaxLength', v);
    };
  }

  const maxEventsInput = document.getElementById('maxEventsInput');
  if (maxEventsInput) {
    const val = settingsManager.get('maxEvents');
    maxEventsInput.value = val && !isNaN(val) ? val : EVENTS_MAX;
    maxEventsInput.onchange = function () {
      let v = parseInt(maxEventsInput.value, 10);
      if (isNaN(v) || v < 50) v = 50;
      if (v > 5000) v = 5000;
      settingsManager.set('maxEvents', v);
    };
  }

  // NWC 設定バインド
  const nwcUriInput = $('nwcUriInput');
  const saveNwcBtn = $('saveNwcBtn');
  const deleteNwcBtn = $('deleteNwcBtn');
  const nwcSettingsForm = $('nwcSettingsForm');

  if (nwcSettingsForm) {
    nwcSettingsForm.addEventListener('submit', function (e) {
      e.preventDefault();
      if (saveNwcBtn) saveNwcBtn.click();
    });
  }

  if (nwcUriInput && saveNwcBtn && deleteNwcBtn) {
    nwcUriInput.value = settingsManager.settings.nwcUri || '';

    saveNwcBtn.onclick = function () {
      const uri = (nwcUriInput.value || '').trim();
      if (!uri) {
        settingsManager.set('nwcUri', null);
        const pk = localStorage.getItem('pubkey');
        if (pk) settingsManager.saveForAccount(pk);
        else settingsManager.save();
        showToast(t('settings.nwc.cleared'));
        refreshAllDisplaySettingsUI(settingsManager);
        refreshAllZapButtons();
        return;
      }
      const parsed = parseNwcUri(uri);
      if (!parsed) {
        showToast(t('settings.nwc.invalid'));
        return;
      }
      settingsManager.set('nwcUri', uri);
      const pk = localStorage.getItem('pubkey');
      if (pk) {
        settingsManager.saveForAccount(pk);
      } else {
        settingsManager.save();
      }
      showToast(t('settings.nwc.saved'));
      refreshAllDisplaySettingsUI(settingsManager);
      refreshAllZapButtons();
    };

    deleteNwcBtn.onclick = function () {
      nwcUriInput.value = '';
      settingsManager.set('nwcUri', null);
      const pk = localStorage.getItem('pubkey');
      if (pk) {
        settingsManager.saveForAccount(pk);
      } else {
        settingsManager.save();
      }
      showToast(t('settings.nwc.deleted'));
      refreshAllDisplaySettingsUI(settingsManager);
      refreshAllZapButtons();
    };
  }

  setupSettingsSummarySync(settingsManager);
}

export function refreshAllDisplaySettingsUI(settingsManager) {
  if (!settingsManager || !settingsManager.settings) return;
  const s = settingsManager.settings;

  const syncVal = (id, val) => {
    try {
      const el = document.getElementById(id);
      if (el && val !== undefined && val !== null) el.value = String(val);
    } catch (e) {}
  };

  try {
    // 1. 簡易表示モードと body クラス
    const compact = s.simpleDisplayMode === true;
    applySimpleDisplayMode(compact);
    syncDisplayCheckbox('simpleDisplayModeCheck', compact);
    syncDisplayCheckbox('homeDisplayQuickCompactCheck', compact);

    // 1-2. すりガラス（半透明）モード
    const glass = s.glassEffect !== false;
    applyGlassEffect(glass);
    syncDisplayCheckbox('glassEffectCheck', glass);
    syncDisplayCheckbox('homeDisplayQuickGlassEffectCheck', glass);

    // 1-3. 表示モード
    const displayMode = resolveDisplayMode(s);
    applyDisplayMode(displayMode);
    syncDisplayModeRadios(displayMode);
    syncDisplayCheckbox('famicomSfxCheck', s.famicomSfx === true);
    syncFamicomSfxKindsUI(s);
    syncSfxPackUI(s);

    // 2. タイムラインメディア
    const media = s.showTimelineMedia === true;
    syncDisplayCheckbox('showTimelineMediaCheck', media);
    syncDisplayCheckbox('homeDisplayQuickMediaCheck', media);

    // 3. ホームリアクション
    const reactions = s.showHomeReactions === true;
    syncDisplayCheckbox('showHomeReactionsCheck', reactions);
    syncDisplayCheckbox('homeDisplayQuickReactionsCheck', reactions);

    // 4. 受領差分
    const delta = s.showReceivedDelta !== false;
    syncDisplayCheckbox('showReceivedDeltaCheck', delta);

    // 4-2. リレー進捗カードの常時表示
    const alwaysShowRelayProgress = s.alwaysShowRelayProgress === true;
    syncDisplayCheckbox('alwaysShowRelayProgressCheck', alwaysShowRelayProgress);
    syncDisplayCheckbox('homeDisplayQuickAlwaysShowRelayProgressCheck', alwaysShowRelayProgress);
    setRelayProgressAlwaysShow(alwaysShowRelayProgress);

    // 5. 各種トグルチェックボックス
    syncDisplayCheckbox('showAvatarsCheck', s.showAvatars !== false);
    syncDisplayCheckbox('showCustomEmojiCheck', s.showCustomEmoji !== false);
    syncDisplayCheckbox('showPetnamesCheck', s.showPetnames !== false);
    syncDisplayCheckbox('autoExpandSteganographyCheck', s.autoExpandSteganography === true);
    syncDisplayCheckbox('homeDisplayQuickAutoExpandSteganographyCheck', s.autoExpandSteganography === true);
    syncDisplayCheckbox('showHomeOmochatCheck', s.showHomeOmochat === true);
    syncDisplayCheckbox('showMusicStatusCheck', s.showMusicStatus !== false);
    syncDisplayCheckbox('showClientNameCheck', s.showClientName !== false);
    syncDisplayCheckbox('attachClientNameCheck', s.attachClientName !== false);
    syncDisplayCheckbox('showProfileReactionsCheck', s.showProfileReactions === true);
    syncDisplayCheckbox('showProfileBannerCheck', s.showProfileBanner !== false);
    syncDisplayCheckbox('disableBlinkCheck', s.disableBlink === true);
    syncDisplayCheckbox('alwaysUseNip22CommentCheck', s.alwaysUseNip22Comment === true);
    syncDisplayCheckbox('fetchFollowEmojiCheck', s.fetchFollowEmoji === true);
    syncDisplayCheckbox('postLinkOpenInNewTabCheck', s.postLinkOpenInNewTab === true);

    // 6. ドロップダウン・テキスト入力項目
    syncVal('themeSelect', s.theme || 'system');
    syncColorThemePicker(s.colorTheme || 'gray');
    syncVal('mentionNotificationSelect', s.mentionNotificationMode || 'off');
    syncVal('maxEventsSelect', s.maxEvents || 500);
    syncVal('previewMaxLengthSelect', s.previewMaxLength || MAX_PREVIEW_LENGTH);
    syncVal('reactionDefaultInput', s.reactionDefault || '+');
    syncVal('clientNameInput', s.clientName || 'nokakoi');
    syncVal('postLinkUrlInput', s.postLinkUrl || POSTLINK_DEFAULT_URL);
    syncVal('postLinkTitleInput', s.postLinkTitle || POSTLINK_DEFAULT_TITLE);
    syncVal('eventLinkUrlInput', s.eventLinkUrl || EVENTLINK_DEFAULT_URL);
    syncVal('eventLinkTitleInput', s.eventLinkTitle || EVENTLINK_DEFAULT_TITLE);

    // NWC設定の同期とステータス表示
    const nwcUriInput = document.getElementById('nwcUriInput');
    const nwcStatus = document.getElementById('nwcStatus');
    if (nwcUriInput) {
      nwcUriInput.value = s.nwcUri || '';
    }
    if (nwcStatus) {
      if (s.nwcUri) {
        const parsed = parseNwcUri(s.nwcUri);
        if (parsed) {
          nwcStatus.textContent = t('settings.nwc.status_connected', { pubkey: parsed.walletPubkey.slice(0, 8) });
          nwcStatus.style.color = 'var(--success)';
        } else {
          nwcStatus.textContent = t('settings.nwc.status_invalid');
          nwcStatus.style.color = 'var(--danger)';
        }
      } else {
        nwcStatus.textContent = t('settings.nwc.status_unconfigured');
        nwcStatus.style.color = '';
      }
    }

    // 7. テーマ・カラー・明るさ・文字サイズの反映
    try {
      const mode = s.theme || 'system';
      const initialMode = mode === 'system'
        ? (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
        : mode;
      applyTheme(initialMode);
      applyColorTheme(s.colorTheme || 'gray');
      applyBgBrightness(getBrightnessForCurrentTheme(settingsManager));
      const safeFontSize = applyFontSize(s.fontSize);
      syncVal('fontSizeInput', safeFontSize);
    } catch (e) {}

    // 8. タブ配置の再描画とメンション点滅制御
    try {
      setupTabs(settingsManager, true);
    } catch (e) {}
    try {
      if (typeof setEventsMax === 'function') setEventsMax(s.maxEvents || 500);
    } catch (e) {}
    try {
      if (s.disableBlink) {
        setMentionBlink(false);
      } else {
        if (typeof checkMentionBlink === 'function') checkMentionBlink();
      }
    } catch (e) {}
    try {
      const tabSettingsContainer = document.getElementById('tabSettingsList');
      if (tabSettingsContainer && typeof renderTabSettingsUI === 'function') {
        renderTabSettingsUI(settingsManager, tabSettingsContainer);
      }
    } catch (e) {}

    updateSettingsGroupSummaries(settingsManager);

  } catch (e) {
    console.warn('[Settings] refreshAllDisplaySettingsUI エラー:', e);
  }
}


