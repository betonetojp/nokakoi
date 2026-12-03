import { getSettingsManager } from '../core/app-context.js';

const SFX_PATTERNS = {
  tab: [[523.25, 0.035], [659.25, 0.045]],
  react: [[987.77, 0.045], [1318.51, 0.09]],
  publish: [[523.25, 0.045], [659.25, 0.045], [783.99, 0.09]],
  toggle: [[659.25, 0.05]]
};

let _audioCtx = null;

function readFamicomSfxFromStorage() {
  try {
    if (typeof localStorage === 'undefined') return false;
    const raw = localStorage.getItem('appSettings');
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return !!(parsed && parsed.famicomSfx === true);
  } catch (e) {
    return false;
  }
}

export function isFamicomSfxEnabled(settingsManagerOverride = null) {
  try {
    if (typeof document === 'undefined' || !document.body || !document.body.classList.contains('famicom-mode')) {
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
    if (!(options && options.force === true) && !isFamicomSfxEnabled()) {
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
