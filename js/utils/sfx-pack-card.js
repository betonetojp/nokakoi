import { escapeHtml, replaceBadgeEmoji } from './utils.js';
import { t } from './i18n.js';
import { getSettingsManager } from '../core/app-context.js';
import { playFamicomSfx, playSfxPackSound, sanitizeSfxPack } from './famicom-sfx.js';
import { renderSfxGalleryLinkHtml } from './sfx-gallery-link.js';

export const SFX_PACK_UPDATED_EVENT = 'nokakoi:sfx-pack-updated';

const KNOWN_SOUND_ORDER = [
  'tab',
  'select',
  'selectDown',
  'selectUp',
  'toggle',
  'press',
  'publish',
  'react',
  'zap',
  'notify',
  'error'
];

const _applyButtons = new Set();
let _updatedListenerBound = false;
let _activeAudition = null;

function clearActiveAudition() {
  const prev = _activeAudition;
  _activeAudition = null;
  if (prev && prev.button && prev.button.classList) {
    prev.button.classList.remove('playing');
  }
}

function cleanTitle(value) {
  if (typeof value !== 'string') return '';
  return Array.from(value)
    .filter((ch) => {
      const c = ch.codePointAt(0);
      return c > 0x1f && c !== 0x7f;
    })
    .join('')
    .trim()
    .slice(0, 64);
}

function orderedSoundNames(pack) {
  if (!pack || !pack.sounds) return [];
  const names = Object.keys(pack.sounds);
  const known = KNOWN_SOUND_ORDER.filter((name) => names.includes(name));
  const custom = names.filter((name) => !KNOWN_SOUND_ORDER.includes(name)).sort();
  return [...known, ...custom];
}

// kind:30078 かつ d=sfx-pack/<名前> のイベントならパック情報を返す。
// 取り下げ（sounds が空）や不正なパックでも、JSON をそのまま出さないため
// カード表示用の情報は返す（pack は null）。
export function getSfxPackEventInfo(event) {
  if (!event || Number(event.kind) !== 30078 || !Array.isArray(event.tags)) return null;
  const dTag = event.tags.find((tag) => Array.isArray(tag) && tag[0] === 'd' && typeof tag[1] === 'string');
  const identifier = dTag ? dTag[1] : '';
  if (!identifier.startsWith('sfx-pack/')) return null;
  const name = identifier.slice('sfx-pack/'.length).trim();
  if (!name) return null;

  let parsed = null;
  try {
    parsed = JSON.parse(event.content || '');
  } catch (e) { }
  const pack = parsed ? sanitizeSfxPack(parsed) : null;
  const withdrawn = !!(
    parsed &&
    parsed.sounds &&
    typeof parsed.sounds === 'object' &&
    !Array.isArray(parsed.sounds) &&
    Object.keys(parsed.sounds).length === 0
  );
  const title = (pack && pack.title) || cleanTitle(parsed && parsed.title) || name;
  return {
    name,
    title,
    pack,
    withdrawn,
    soundNames: orderedSoundNames(pack)
  };
}

function resolveSettingsManager(override = null) {
  if (override) return override;
  try {
    return typeof getSettingsManager === 'function' ? getSettingsManager() : null;
  } catch (e) {
    return null;
  }
}

function readRawAppliedPack(settingsManagerOverride = null) {
  const sm = resolveSettingsManager(settingsManagerOverride);
  try {
    if (sm && typeof sm.get === 'function') return sm.get('sfxPack');
    if (sm && sm.settings) return sm.settings.sfxPack;
  } catch (e) { }
  try {
    if (typeof localStorage === 'undefined') return null;
    const parsed = JSON.parse(localStorage.getItem('appSettings') || '{}');
    return parsed && typeof parsed === 'object' ? parsed.sfxPack : null;
  } catch (e) {
    return null;
  }
}

function canonicalPackString(pack) {
  if (!pack || !pack.sounds) return '';
  const sounds = {};
  for (const name of Object.keys(pack.sounds).sort()) sounds[name] = pack.sounds[name];
  return JSON.stringify({
    title: pack.title || '',
    wave: pack.wave,
    volume: pack.volume,
    sounds
  });
}

export function isSfxPackApplied(event, settingsManagerOverride = null) {
  const info = getSfxPackEventInfo(event);
  if (!info || !info.pack) return false;
  const raw = readRawAppliedPack(settingsManagerOverride);
  if (!raw || typeof raw !== 'object') return false;
  const source = raw.source && typeof raw.source === 'object' ? raw.source : null;
  if (source && source.pubkey === event.pubkey && source.name === info.name) return true;
  const applied = sanitizeSfxPack(raw);
  return !!applied && canonicalPackString(applied) === canonicalPackString(info.pack);
}

function soundLabel(name) {
  const key = 'sfxKind.' + name;
  const label = t(key);
  return label && label !== key ? label : name;
}

export function renderSfxPackBodyHtml(event, options = {}) {
  const info = getSfxPackEventInfo(event);
  if (!info) return '';
  const title = info.title || t('sfxPack.unnamed');
  const titleHtml = (options && options.includeTitleIcon ? '🎧 ' : '') + replaceBadgeEmoji(escapeHtml(title));
  let metaHtml;
  if (info.pack) {
    metaHtml = escapeHtml(t('sfxPack.cardMeta', {
      count: info.soundNames.length,
      wave: info.pack.wave
    }));
  } else {
    metaHtml = escapeHtml(t(info.withdrawn ? 'sfxPack.withdrawn' : 'sfxPack.unavailable'));
  }

  const applied = info.pack ? isSfxPackApplied(event, options && options.settingsManager) : false;
  const applyHtml = info.pack
    ? '<button type="button" class="sfx-pack-apply" data-sfx-pack-apply="1"' + (applied ? ' disabled' : '') + '>' +
      escapeHtml(t(applied ? 'sfxPack.appliedCard' : 'sfxPack.applyCard')) +
      '</button>'
    : '';
  const galleryLinkHtml = (options && options.includeGalleryLink && info.pack && !info.withdrawn)
    ? renderSfxGalleryLinkHtml(event, { info, title })
    : '';
  const actionsHtml = galleryLinkHtml
    ? '<div class="sfx-pack-card-actions">' + galleryLinkHtml + applyHtml + '</div>'
    : applyHtml;
  const soundsHtml = info.pack
    ? '<div class="sfx-pack-sounds" role="group" aria-label="' + escapeHtml(t('sfx.preview') + ': ' + title) + '">' + info.soundNames.map((name) => {
        const label = escapeHtml(t('sfx.preview') + ': ' + soundLabel(name));
        return '<button type="button" class="sfx-pack-sound" data-sfx-pack-sound="' + escapeHtml(name) +
          '" aria-label="' + label + '" title="' + label + '">▶ ' + escapeHtml(name) + '</button>';
      }).join('') + '</div>'
    : '';

  return '<div class="sfx-pack-card-body">' +
    '<div class="sfx-pack-card-head">' +
    '<div class="sfx-pack-card-info">' +
    '<div class="sfx-pack-card-title">' + titleHtml + '</div>' +
    '<div class="sfx-pack-card-meta">' + metaHtml + '</div>' +
    '</div>' + actionsHtml +
    '</div>' + soundsHtml +
    '</div>';
}

function refreshApplyButtons() {
  for (const entry of Array.from(_applyButtons)) {
    if (!entry.button || entry.button.isConnected === false) {
      _applyButtons.delete(entry);
      continue;
    }
    const applied = isSfxPackApplied(entry.event, entry.settingsManager);
    entry.button.disabled = applied;
    entry.button.textContent = t(applied ? 'sfxPack.appliedCard' : 'sfxPack.applyCard');
  }
}

function ensureUpdatedListener() {
  if (_updatedListenerBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  _updatedListenerBound = true;
  window.addEventListener(SFX_PACK_UPDATED_EVENT, refreshApplyButtons);
}

export function applySfxPackEvent(event, settingsManagerOverride = null) {
  const info = getSfxPackEventInfo(event);
  const sm = resolveSettingsManager(settingsManagerOverride);
  if (!info || !info.pack || !sm || typeof sm.set !== 'function') return false;
  try {
    sm.set('sfxPack', {
      ...info.pack,
      source: {
        pubkey: typeof event.pubkey === 'string' ? event.pubkey : '',
        name: info.name,
        eventId: typeof event.id === 'string' ? event.id : '',
        createdAt: Number.isFinite(event.created_at) ? event.created_at : 0
      }
    });
    const sfxEnabled = typeof sm.get === 'function'
      ? sm.get('famicomSfx') === true
      : !!(sm.settings && sm.settings.famicomSfx === true);
    if (!sfxEnabled) sm.set('famicomSfx', true);
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(SFX_PACK_UPDATED_EVENT));
      window.dispatchEvent(new CustomEvent('nokakoi:settings-summary-dirty'));
    }
    refreshApplyButtons();
    playFamicomSfx('publish', { force: true });
    return true;
  } catch (e) {
    return false;
  }
}

export function bindSfxPackCard(root, event, settingsManager = null) {
  if (!root || typeof root.querySelectorAll !== 'function') return false;
  const info = getSfxPackEventInfo(event);
  if (!info || !info.pack) return false;
  ensureUpdatedListener();

  let bound = false;
  root.querySelectorAll('.sfx-pack-sound').forEach((button) => {
    bound = true;
    if (button.dataset.sfxPackBound === '1') return;
    button.dataset.sfxPackBound = '1';
    button.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      clearActiveAudition();
      const entry = { button };
      _activeAudition = entry;
      const ok = playSfxPackSound(info.pack, button.dataset.sfxPackSound, {
        onEnd: () => {
          if (_activeAudition === entry) clearActiveAudition();
        }
      });
      if (ok) {
        button.classList.add('playing');
      } else if (_activeAudition === entry) {
        clearActiveAudition();
      }
    });
  });

  const applyButton = typeof root.querySelector === 'function'
    ? root.querySelector('.sfx-pack-apply')
    : null;
  if (applyButton) {
    bound = true;
    _applyButtons.add({ button: applyButton, event, settingsManager });
    if (applyButton.dataset.sfxPackBound !== '1') {
      applyButton.dataset.sfxPackBound = '1';
      applyButton.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        applySfxPackEvent(event, settingsManager);
      });
    }
    refreshApplyButtons();
  }
  return bound;
}

export function _resetSfxPackCardForTest() {
  clearActiveAudition();
  _applyButtons.clear();
}
