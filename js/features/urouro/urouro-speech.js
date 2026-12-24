// ============================================================================
// うろうろ: Web Speech API による吹き出し自動読み上げモジュール
// ============================================================================

import { getGraphemeClusterEnd } from '../../utils/utils.js';

export const UROURO_SPEECH_SETTINGS_KEY = 'urouro-speech-settings';
export const DEFAULT_SPEECH_VOLUME = 0.5;
export const MIN_SPEECH_VOLUME = 0;
export const MAX_SPEECH_VOLUME = 1;
export const DEFAULT_SPEECH_RATE = 1.0;
export const MIN_SPEECH_RATE = 0.5;
export const MAX_SPEECH_RATE = 1.5;

export function clampSpeechVolume(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_SPEECH_VOLUME;
  return Math.round(Math.min(MAX_SPEECH_VOLUME, Math.max(MIN_SPEECH_VOLUME, num)) * 100) / 100;
}

export function clampSpeechRate(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_SPEECH_RATE;
  return Math.round(Math.min(MAX_SPEECH_RATE, Math.max(MIN_SPEECH_RATE, num)) * 100) / 100;
}

export function sanitizeSpeechVoices(raw) {
  return {
    ja: raw && typeof raw.ja === 'string' ? raw.ja.trim() : '',
    en: raw && typeof raw.en === 'string' ? raw.en.trim() : ''
  };
}

export function loadSpeechSettings(storage = globalThis.localStorage) {
  try {
    const raw = storage ? storage.getItem(UROURO_SPEECH_SETTINGS_KEY) : null;
    if (!raw) {
      return {
        volume: DEFAULT_SPEECH_VOLUME,
        rate: DEFAULT_SPEECH_RATE,
        voices: { ja: '', en: '' }
      };
    }
    const parsed = JSON.parse(raw);
    return {
      volume: clampSpeechVolume(parsed && parsed.volume),
      rate: clampSpeechRate(parsed && parsed.rate),
      voices: sanitizeSpeechVoices(parsed && parsed.voices)
    };
  } catch (_e) {
    return {
      volume: DEFAULT_SPEECH_VOLUME,
      rate: DEFAULT_SPEECH_RATE,
      voices: { ja: '', en: '' }
    };
  }
}

export function saveSpeechSettings({ volume, rate, voices } = {}, storage = globalThis.localStorage) {
  const payload = {
    volume: clampSpeechVolume(volume),
    rate: clampSpeechRate(rate),
    voices: sanitizeSpeechVoices(voices)
  };
  try {
    if (storage) {
      storage.setItem(UROURO_SPEECH_SETTINGS_KEY, JSON.stringify(payload));
    }
  } catch (_e) { }
  return payload;
}

const MEDIA_URL_RE = /https?:\/\/[^\s<>"'`]+\.(?:png|jpe?g|gif|webp|avif|svg|mp4|webm|mov)(?:\?[^\s<>"'`]*)?/gi;
const ANY_URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
const NOSTR_URI_RE = /nostr:(?:npub1|nprofile1|note1|nevent1|naddr1)[a-z0-9]+/gi;
const CUSTOM_EMOJI_RE = /:([a-zA-Z0-9_+-]+):/g;
const HASHTAG_RE = /(^|\s)#([^\s#]+)/g;
const READABLE_CHAR_RE = /[\p{L}\p{N}]/u;

const KANA_RE = /[\u3040-\u309F\u30A0-\u30FF]/;
const HANGUL_RE = /[\uAC00-\uD7AF\u1100-\u11FF]/;
const HAN_RE = /[\u4E00-\u9FFF]/;
const LATIN_RE = /[A-Za-z]/;

function truncateGraphemes(text, maxLen) {
  if (!text || maxLen <= 0) return '';
  let pos = 0;
  let count = 0;
  while (pos < text.length && count < maxLen) {
    const step = getGraphemeClusterEnd(text.slice(pos)) || 1;
    pos += step;
    count += 1;
  }
  return text.slice(0, pos).trim();
}

export function isSpeechSynthesisSupported(win = globalThis.window) {
  return !!(
    win
    && typeof win.speechSynthesis === 'object'
    && win.speechSynthesis !== null
    && typeof win.speechSynthesis.speak === 'function'
    && typeof win.speechSynthesis.cancel === 'function'
    && typeof win.SpeechSynthesisUtterance === 'function'
  );
}

export function formatSpeechText(content, tags = [], options = {}) {
  const maxLen = Number.isFinite(options.maxLen) && options.maxLen > 0 ? Math.floor(options.maxLen) : 120;
  const cwPrefix = typeof options.cwPrefix === 'string' ? options.cwPrefix : 'CW ';
  const safeTags = Array.isArray(tags) ? tags : [];

  const cwTag = safeTags.find(tag => Array.isArray(tag) && tag[0] === 'content-warning');
  if (cwTag) {
    const reason = cwTag[1] ? String(cwTag[1]).replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
    if (!reason) return '';
    return truncateGraphemes(`${cwPrefix}${reason}`, maxLen);
  }

  if (!content || typeof content !== 'string') return '';

  const emojiShortcodes = new Set();
  for (const tag of safeTags) {
    if (Array.isArray(tag) && tag[0] === 'emoji' && tag[1]) {
      emojiShortcodes.add(String(tag[1]));
    }
  }

  let text = content
    .replace(MEDIA_URL_RE, ' ')
    .replace(ANY_URL_RE, ' ')
    .replace(NOSTR_URI_RE, ' ');

  if (emojiShortcodes.size > 0) {
    text = text.replace(CUSTOM_EMOJI_RE, (full, sc) => (emojiShortcodes.has(sc) ? ' ' : full));
  }

  text = text
    .replace(HASHTAG_RE, '$1$2')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!text || !READABLE_CHAR_RE.test(text)) return '';
  return truncateGraphemes(text, maxLen);
}

export function detectSpeechLang(text, fallbackLang = 'ja-JP') {
  const src = typeof text === 'string' ? text : '';
  if (KANA_RE.test(src)) return 'ja-JP';
  if (HANGUL_RE.test(src)) return 'ko-KR';
  if (HAN_RE.test(src)) {
    return String(fallbackLang || '').toLowerCase().startsWith('ja') ? 'ja-JP' : 'zh-CN';
  }
  if (LATIN_RE.test(src)) return 'en-US';
  return fallbackLang || 'ja-JP';
}

export function pitchForPubkey(pubkey) {
  let hash = 2166136261;
  const src = String(pubkey || 'nokakoi');
  for (let i = 0; i < src.length; i += 1) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const normalized = (hash >>> 0) / 0xFFFFFFFF;
  return Math.round((0.92 + normalized * 0.20) * 100) / 100;
}

function voiceScore(voice) {
  return (voice && voice.localService ? 2 : 0) + (voice && voice.default ? 1 : 0);
}

export function listVoicesForUiLang(voices, uiLang = 'ja') {
  if (!Array.isArray(voices) || voices.length === 0) return [];
  const isEn = String(uiLang || 'ja').toLowerCase().startsWith('en');
  const normalized = voices
    .filter(v => v && typeof v.lang === 'string' && v.name)
    .map(v => ({ voice: v, lang: String(v.lang).toLowerCase().replace(/_/g, '-') }));

  let matched;
  if (isEn) {
    matched = normalized.filter(item => item.lang === 'en-us');
    if (matched.length === 0) {
      matched = normalized.filter(item => item.lang === 'en' || item.lang.startsWith('en-'));
    }
  } else {
    matched = normalized.filter(item => item.lang === 'ja' || item.lang.startsWith('ja-'));
  }

  const seen = new Set();
  const deduped = [];
  for (const { voice } of matched) {
    const key = voice.voiceURI || voice.name;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    deduped.push(voice);
  }

  deduped.sort((a, b) => {
    const diff = voiceScore(b) - voiceScore(a);
    if (diff !== 0) return diff;
    return String(a.name).localeCompare(String(b.name));
  });
  return deduped;
}

export function pickVoiceForLang(voices, lang, preferredVoiceUri = '') {
  if (!Array.isArray(voices) || voices.length === 0 || !lang) return null;
  if (preferredVoiceUri && typeof preferredVoiceUri === 'string') {
    const preferred = voices.find(
      v => v && (v.voiceURI === preferredVoiceUri || v.name === preferredVoiceUri)
    );
    if (preferred) return preferred;
  }

  const target = String(lang).toLowerCase().replace(/_/g, '-');
  const prefix = target.split('-')[0];

  const exact = voices.filter(v => v && typeof v.lang === 'string' && v.lang.toLowerCase().replace(/_/g, '-') === target);
  if (exact.length > 0) {
    return exact.reduce((best, curr) => (voiceScore(curr) > voiceScore(best) ? curr : best));
  }

  const partial = voices.filter(v => {
    if (!v || typeof v.lang !== 'string') return false;
    const vLang = v.lang.toLowerCase().replace(/_/g, '-');
    return vLang === prefix || vLang.startsWith(`${prefix}-`);
  });
  if (partial.length > 0) {
    return partial.reduce((best, curr) => (voiceScore(curr) > voiceScore(best) ? curr : best));
  }

  return null;
}

export class UrouroSpeechReader {
  constructor({
    windowObj = globalThis.window,
    maxQueueSize = 12,
    maxSpokenIds = 120,
    volume = DEFAULT_SPEECH_VOLUME,
    rate = DEFAULT_SPEECH_RATE,
    voices = null,
    onStateChange = null
  } = {}) {
    this._win = windowObj;
    this._maxQueueSize = maxQueueSize;
    this._maxSpokenIds = maxSpokenIds;
    this.volume = clampSpeechVolume(volume);
    this.rate = clampSpeechRate(rate);
    this.voiceByLang = sanitizeSpeechVoices(voices);
    this._onStateChange = typeof onStateChange === 'function' ? onStateChange : null;

    this.enabled = false;
    this.speaking = false;
    this._queue = [];
    this._spokenIds = new Set();
    this._currentUtterance = null;
    this._previewUtterance = null;
    this._utteranceToken = 0;
    this._watchdogTimer = null;
    this._voices = [];
    this._voicesListenerBound = false;
    this._onVoicesChanged = () => {
      this._refreshVoices();
      this._notify();
    };
  }

  setVolume(value) {
    this.volume = clampSpeechVolume(value);
    return this.volume;
  }

  setRate(value) {
    this.rate = clampSpeechRate(value);
    return this.rate;
  }

  _voiceLangKey(uiLang) {
    return String(uiLang || 'ja').toLowerCase().startsWith('en') ? 'en' : 'ja';
  }

  setVoice(uiLang, voiceUri) {
    const key = this._voiceLangKey(uiLang);
    this.voiceByLang[key] = typeof voiceUri === 'string' ? voiceUri.trim() : '';
    return this.voiceByLang[key];
  }

  getVoice(uiLang) {
    return this.voiceByLang[this._voiceLangKey(uiLang)] || '';
  }

  getAvailableVoices(uiLang = 'ja') {
    this._refreshVoices();
    this._bindVoicesListener();
    return listVoicesForUiLang(this._voices, uiLang);
  }

  _preferredVoiceUriForLang(lang) {
    const prefix = String(lang || '').toLowerCase().split(/[-_]/)[0];
    if (prefix === 'en') return this.voiceByLang.en || '';
    if (prefix === 'ja') return this.voiceByLang.ja || '';
    return '';
  }

  isSupported() {
    return isSpeechSynthesisSupported(this._win);
  }

  _notify() {
    if (this._onStateChange) {
      try {
        this._onStateChange({ enabled: this.enabled, speaking: this.speaking });
      } catch (_e) { }
    }
  }

  _refreshVoices() {
    if (!this.isSupported()) return [];
    const synth = this._win.speechSynthesis;
    if (typeof synth.getVoices === 'function') {
      try {
        const list = synth.getVoices();
        if (Array.isArray(list)) this._voices = list;
      } catch (_e) { }
    }
    return this._voices;
  }

  _getVoices() {
    if (this._voices.length > 0) return this._voices;
    return this._refreshVoices();
  }

  _bindVoicesListener() {
    if (this._voicesListenerBound || !this.isSupported()) return;
    const synth = this._win.speechSynthesis;
    if (typeof synth.addEventListener === 'function') {
      try {
        synth.addEventListener('voiceschanged', this._onVoicesChanged);
        this._voicesListenerBound = true;
      } catch (_e) { }
    }
  }

  _unbindVoicesListener() {
    if (!this._voicesListenerBound || !this._win || !this._win.speechSynthesis) return;
    const synth = this._win.speechSynthesis;
    if (typeof synth.removeEventListener === 'function') {
      try {
        synth.removeEventListener('voiceschanged', this._onVoicesChanged);
      } catch (_e) { }
    }
    this._voicesListenerBound = false;
  }

  _clearWatchdog() {
    if (this._watchdogTimer != null) {
      clearTimeout(this._watchdogTimer);
      this._watchdogTimer = null;
    }
  }

  setEnabled(next, { unlock = true } = {}) {
    if (!next) {
      const changed = this.enabled || this.speaking;
      this.enabled = false;
      this.clearQueue();
      if (changed) this._notify();
      return false;
    }

    if (!this.isSupported()) return false;

    const wasEnabled = this.enabled;
    this.enabled = true;
    this._refreshVoices();
    this._bindVoicesListener();
    if (!wasEnabled) this._notify();

    if (unlock && this._queue.length === 0 && !this._currentUtterance) {
      try {
        const utt = new this._win.SpeechSynthesisUtterance('');
        utt.volume = 0;
        utt.rate = this.rate;
        this._win.speechSynthesis.speak(utt);
      } catch (_e) { }
    }
    return true;
  }

  preview({ text, lang = 'ja-JP' } = {}) {
    if (!this.isSupported() || !text) return false;
    this.clearQueue();
    this._refreshVoices();
    this._bindVoicesListener();

    let utt;
    try {
      utt = new this._win.SpeechSynthesisUtterance(text);
    } catch (_e) {
      return false;
    }

    utt.lang = lang || 'ja-JP';
    const voice = pickVoiceForLang(this._getVoices(), utt.lang, this._preferredVoiceUriForLang(utt.lang));
    if (voice) {
      utt.voice = voice;
      if (voice.lang) utt.lang = voice.lang;
    }
    utt.volume = this.volume;
    utt.rate = this.rate;
    utt.pitch = 1;

    this._previewUtterance = utt;
    const clearPreview = () => {
      if (this._previewUtterance === utt) this._previewUtterance = null;
    };
    utt.onend = clearPreview;
    utt.onerror = clearPreview;

    try {
      this._win.speechSynthesis.speak(utt);
      return true;
    } catch (_e) {
      clearPreview();
      return false;
    }
  }

  enqueue({ eventId, text, pubkey = '', lang = 'ja-JP' } = {}) {
    if (!this.enabled || !this.isSupported() || !text) return false;

    if (eventId) {
      if (this._spokenIds.has(eventId)) return false;
      this._spokenIds.add(eventId);
      while (this._spokenIds.size > this._maxSpokenIds) {
        const oldest = this._spokenIds.values().next().value;
        this._spokenIds.delete(oldest);
      }
    }

    while (this._queue.length >= this._maxQueueSize) {
      this._queue.shift();
    }

    this._queue.push({ eventId: eventId || '', text, pubkey, lang });
    this._drain();
    return true;
  }

  _finishCurrent(token) {
    if (token !== this._utteranceToken) return;
    this._clearWatchdog();
    this._currentUtterance = null;
    this._drain();
  }

  _drain() {
    if (!this.enabled) {
      if (this.speaking) {
        this.speaking = false;
        this._notify();
      }
      return;
    }
    if (this._currentUtterance) return;
    if (this._queue.length === 0) {
      if (this.speaking) {
        this.speaking = false;
        this._notify();
      }
      return;
    }

    if (!this.isSupported()) {
      this.clearQueue();
      return;
    }

    const item = this._queue.shift();
    let utt;
    try {
      utt = new this._win.SpeechSynthesisUtterance(item.text);
    } catch (_e) {
      this._drain();
      return;
    }

    utt.lang = item.lang || 'ja-JP';
    const voice = pickVoiceForLang(this._getVoices(), utt.lang, this._preferredVoiceUriForLang(utt.lang));
    if (voice) {
      utt.voice = voice;
      if (voice.lang) utt.lang = voice.lang;
    }
    utt.volume = this.volume;
    utt.pitch = pitchForPubkey(item.pubkey);
    utt.rate = this.rate;

    this._utteranceToken += 1;
    const token = this._utteranceToken;
    this._currentUtterance = utt;

    const finish = () => this._finishCurrent(token);
    utt.onend = finish;
    utt.onerror = finish;

    const wasSpeaking = this.speaking;
    this.speaking = true;
    if (!wasSpeaking) this._notify();

    this._clearWatchdog();
    const rateFactor = 1 / Math.max(0.5, this.rate);
    const timeoutMs = Math.min(45_000, Math.max(8_000, Math.round(item.text.length * 350 * rateFactor) + 5_000));
    this._watchdogTimer = setTimeout(() => {
      if (token !== this._utteranceToken) return;
      try {
        this._win.speechSynthesis.cancel();
      } catch (_e) { }
      this._finishCurrent(token);
    }, timeoutMs);

    try {
      this._win.speechSynthesis.speak(utt);
    } catch (_e) {
      this._finishCurrent(token);
    }
  }

  clearQueue() {
    this._utteranceToken += 1;
    this._clearWatchdog();
    this._queue = [];
    this._currentUtterance = null;
    this._previewUtterance = null;
    if (this.isSupported()) {
      try {
        this._win.speechSynthesis.cancel();
      } catch (_e) { }
    }
    if (this.speaking) {
      this.speaking = false;
      this._notify();
    }
  }

  destroy() {
    this.enabled = false;
    this.clearQueue();
    this._unbindVoicesListener();
  }
}
