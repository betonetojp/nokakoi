import { getLang, t } from '../../utils/i18n.js';
import { getCurrentThemeMode } from './theme-manager.js';
import { getAppState } from '../../core/app-context.js';
import { signer as localSigner } from '../../core/signer.js';

let _loadPromise = null;
let _windowListenersBound = false;

const DEFAULT_HEADINGS = {
  ja: 'nokakoi への応援 Zap',
  en: 'Zaps for nokakoi'
};

function normalizeAnyZapLang(lang) {
  const code = String(lang || '').trim().toLowerCase().split('-')[0];
  return code === 'ja' || code === 'en' ? code : null;
}

export function normalizeHexColor(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;

  const hexMatch = raw.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (hexMatch) {
    const hex = hexMatch[1].toLowerCase();
    if (hex.length === 3) {
      return `#${hex[0]}${hex[0]}${hex[1]}${hex[1]}${hex[2]}${hex[2]}`;
    }
    return `#${hex}`;
  }

  const rgbMatch = raw.match(/^rgba?\(\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})\s*[,\s]\s*(\d{1,3})(?:\s*[,/]\s*[\d.]+%?)?\s*\)$/i);
  if (rgbMatch) {
    const channels = rgbMatch.slice(1, 4).map(Number);
    if (channels.every((n) => Number.isInteger(n) && n >= 0 && n <= 255)) {
      return `#${channels.map((n) => n.toString(16).padStart(2, '0')).join('')}`;
    }
  }

  return null;
}

function resolveAnyZapHeading(lang) {
  try {
    if (!lang || normalizeAnyZapLang(getLang()) === lang) {
      const translated = t('support.zap.heading');
      if (translated && translated !== 'support.zap.heading') {
        return translated;
      }
    }
  } catch (e) { }
  return DEFAULT_HEADINGS[lang] || DEFAULT_HEADINGS.ja;
}

function resolveAnyZapTheme(theme) {
  if (theme === 'light' || theme === 'dark') return theme;
  return getCurrentThemeMode();
}

function resolveAnyZapColor(color) {
  const explicit = normalizeHexColor(color);
  if (explicit) return explicit;
  try {
    if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function' || typeof document === 'undefined') {
      return null;
    }
    const targets = [document.body, document.documentElement].filter(Boolean);
    for (const target of targets) {
      const val = window.getComputedStyle(target).getPropertyValue('--accent');
      const hex = normalizeHexColor(val);
      if (hex) return hex;
    }
  } catch (e) { }
  return null;
}

export function syncAnyZapLang(lang) {
  try {
    if (typeof document === 'undefined') return;
    const normalized = normalizeAnyZapLang(lang || getLang());
    if (!normalized) return;
    const heading = resolveAnyZapHeading(normalized);
    for (const el of document.querySelectorAll('any-zap')) {
      try {
        if (el.getAttribute('lang') !== normalized) {
          el.setAttribute('lang', normalized);
        }
        if (heading && el.getAttribute('heading') !== heading) {
          el.setAttribute('heading', heading);
        }
      } catch (e) { }
    }
  } catch (e) { }
}

export function syncAnyZapTheme(theme) {
  try {
    if (typeof document === 'undefined') return;
    const mode = resolveAnyZapTheme(theme);
    for (const el of document.querySelectorAll('any-zap')) {
      try {
        if (el.getAttribute('theme') !== mode) {
          el.setAttribute('theme', mode);
        }
      } catch (e) { }
    }
  } catch (e) { }
}

export function syncAnyZapColor(color) {
  try {
    if (typeof document === 'undefined') return;
    const hex = resolveAnyZapColor(color);
    for (const el of document.querySelectorAll('any-zap')) {
      try {
        if (hex) {
          if (el.getAttribute('color') !== hex) {
            el.setAttribute('color', hex);
          }
        } else if (el.hasAttribute('color')) {
          el.removeAttribute('color');
        }
      } catch (e) { }
    }
  } catch (e) { }
}

function normalizeHexPubkey(value) {
  const raw = String(value || '').trim().toLowerCase();
  return /^[0-9a-f]{64}$/.test(raw) ? raw : null;
}

export function createAnyZapSigner(
  state = getAppState(),
  {
    hasLocalKey = () => localSigner.hasKey(),
    hasNip07 = () => typeof window !== 'undefined' && typeof window.nostr?.signEvent === 'function',
    signEventFn = null
  } = {}
) {
  if (!state || state.signer === 'read-only') return undefined;
  const pubkey = normalizeHexPubkey(state.pubkey);
  if (!pubkey) return undefined;

  const canLocal = !!hasLocalKey();
  const canNip46 = state.signer === 'nip46' && !!(state.nip46 && state.nip46.client);
  const canNip07 = (state.signer === 'nip07' || state.signer === 'auto' || !state.signer) && !!hasNip07();
  if (!(canLocal || canNip46 || canNip07)) return undefined;

  return {
    pubkey,
    async signEvent(event) {
      const activeState = state;
      if (!activeState || activeState.signer === 'read-only' || normalizeHexPubkey(activeState.pubkey) !== pubkey) {
        throw new Error('ログインアカウントが変更されました。ダイアログを開き直してください。');
      }
      const draft = {
        kind: event.kind,
        created_at: event.created_at,
        tags: Array.isArray(event.tags) ? event.tags.map((tag) => (Array.isArray(tag) ? [...tag] : tag)) : [],
        content: event.content ?? ''
      };
      if (signEventFn) {
        return await signEventFn(activeState, draft);
      }
      const { signEventWithMode } = await import('../../features/post/actions.js');
      return await signEventWithMode(activeState, draft);
    }
  };
}

export function syncAnyZapSigner(state, options = {}) {
  const targetState = state !== undefined ? state : getAppState();
  const zapSigner = createAnyZapSigner(targetState, options);
  try {
    if (typeof document === 'undefined') return zapSigner;
    for (const el of document.querySelectorAll('any-zap')) {
      try {
        el.signer = zapSigner;
      } catch (e) { }
    }
  } catch (e) { }
  return zapSigner;
}

export function syncAnyZapAttributes({ lang, theme, color, state } = {}) {
  syncAnyZapLang(lang);
  syncAnyZapTheme(theme);
  syncAnyZapColor(color);
  syncAnyZapSigner(state);
}

function bindWindowSyncListeners() {
  if (_windowListenersBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') {
    return;
  }
  _windowListenersBound = true;
  window.addEventListener('i18n:updated', (ev) => {
    syncAnyZapLang(ev?.detail?.lang);
  });
  window.addEventListener('nokakoi:themechange', () => {
    syncAnyZapTheme();
    syncAnyZapColor();
  });
  window.addEventListener('nokakoi:authchange', (ev) => {
    syncAnyZapSigner(ev?.detail?.state);
  });
}

export function loadAnyZap(loader = () => import('anyzap')) {
  if (_loadPromise) return _loadPromise;
  _loadPromise = Promise.resolve()
    .then(() => loader())
    .catch((err) => {
      _loadPromise = null;
      try { console.warn('[Settings] anyzap の読み込みに失敗しました:', err); } catch (e) { }
      return null;
    });
  return _loadPromise;
}

export function ensureAnyZapLoaded({ loader = () => import('anyzap') } = {}) {
  bindWindowSyncListeners();
  syncAnyZapAttributes();
  return loadAnyZap(loader);
}

export function setupSettingsAnyZap({
  panel = (typeof document !== 'undefined' ? document.getElementById('settingsPanel') : null),
  loader = () => import('anyzap')
} = {}) {
  try {
    if (!panel) return;
    if (!panel.querySelector('any-zap')) return;

    bindWindowSyncListeners();
    syncAnyZapAttributes();

    const triggerLoad = () => {
      if (!panel.open) return;
      ensureAnyZapLoaded({ loader });
    };

    if (panel.dataset?.anyzapBound !== '1') {
      if (panel.dataset) panel.dataset.anyzapBound = '1';
      panel.addEventListener('toggle', triggerLoad);
    }

    if (panel.open) {
      triggerLoad();
    }
  } catch (e) { }
}

export function _resetAnyZapLoaderForTest() {
  _loadPromise = null;
  _windowListenersBound = false;
}
