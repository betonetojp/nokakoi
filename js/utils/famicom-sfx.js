import { getSettingsManager } from '../core/app-context.js';

const SFX_PATTERNS = {
  tab: [[523.25, 0.035], [659.25, 0.045]],
  react: [[987.77, 0.045], [1318.51, 0.09]],
  publish: [[523.25, 0.045], [659.25, 0.045], [783.99, 0.09]],
  toggle: [[659.25, 0.05]],
  select: [[1046.5, 0.03]],
  selectDown: [[987.77, 0.03]],
  selectUp: [[1174.66, 0.03]],
  press: [[783.99, 0.04]],
  zap: [[987.77, 0.07], [1318.51, 0.32]],
  notify: [[1318.51, 0.05], [1567.98, 0.09]],
  error: [[233.08, 0.09], [155.56, 0.16]]
};

// 設定 UI で個別に ON/OFF できるグループ（select 系は1グループ）
const SFX_KIND_GROUPS = {
  select: 'select',
  selectDown: 'select',
  selectUp: 'select'
};

export function sfxKindGroup(kind) {
  return SFX_KIND_GROUPS[kind] || kind;
}

let _audioCtx = null;

function readAppSettingsFromStorage() {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem('appSettings');
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (e) {
    return null;
  }
}

function readFamicomSfxFromStorage() {
  const parsed = readAppSettingsFromStorage();
  return !!(parsed && parsed.famicomSfx === true);
}

function readSfxKindsFromStorage() {
  const parsed = readAppSettingsFromStorage();
  const kinds = parsed && parsed.famicomSfxKinds;
  return kinds && typeof kinds === 'object' ? kinds : null;
}

export function isFamicomSfxKindEnabled(kind, settingsManagerOverride = null) {
  try {
    const group = sfxKindGroup(kind);
    const sm = settingsManagerOverride || (typeof getSettingsManager === 'function' ? getSettingsManager() : null);
    let kinds = null;
    if (sm && typeof sm.get === 'function') {
      kinds = sm.get('famicomSfxKinds');
    } else if (sm && sm.settings) {
      kinds = sm.settings.famicomSfxKinds;
    }
    if (!kinds || typeof kinds !== 'object') kinds = readSfxKindsFromStorage();
    if (!kinds || typeof kinds !== 'object') return true;
    // 未指定のグループは有効（既定は全部ON）
    return kinds[group] !== false;
  } catch (e) {
    return true;
  }
}

export function isFamicomSfxEnabled(settingsManagerOverride = null) {
  try {
    // 8-bit 効果音はファミコンモード以外でも使える（音色が 8-bit という意味の名前）
    if (typeof document === 'undefined' || !document.body) {
      return false;
    }
    const sm = settingsManagerOverride || (typeof getSettingsManager === 'function' ? getSettingsManager() : null);
    if (sm && typeof sm.get === 'function') {
      return sm.get('famicomSfx') === true;
    }
    if (sm && sm.settings) {
      return sm.settings.famicomSfx === true;
    }
    return readFamicomSfxFromStorage();
  } catch (e) {
    return false;
  }
}

function getAudioContext() {
  try {
    if (_audioCtx && _audioCtx.state !== 'closed') return _audioCtx;
    if (typeof window === 'undefined') return null;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    _audioCtx = new Ctor();
    return _audioCtx;
  } catch (e) {
    return null;
  }
}

export function playFamicomSfx(kind = 'tab', options = {}) {
  try {
    if (!(options && options.force === true) && (!isFamicomSfxEnabled() || !isFamicomSfxKindEnabled(kind))) {
      return false;
    }
    const ctx = getAudioContext();
    if (!ctx) return false;

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      try {
        const p = ctx.resume();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } catch (e) { }
    }

    const notes = SFX_PATTERNS[kind] || SFX_PATTERNS.tab;
    let cursor = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;

    for (const [freq, duration] of notes) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, cursor);

      gain.gain.setValueAtTime(0.06, cursor);
      gain.gain.linearRampToValueAtTime(0.0001, cursor + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(cursor);
      osc.stop(cursor + duration);

      cursor += duration;
    }
    return true;
  } catch (e) {
    return false;
  }
}

export function _resetFamicomSfxForTest() {
  _audioCtx = null;
}
