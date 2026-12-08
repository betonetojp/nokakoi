// iOS Safari / PWA を含む複数モジュール間で単一の AudioContext を共有し、
// タブ・アプリ往復後の「見かけ上 running のまま無音（currentTime 停止）」や
// interrupted 固着からの自動復旧を一元管理する。

const RESUME_STUCK_MS = 400;
const LIVENESS_PROBE_MS = 250;
const INTERRUPTED_LIVENESS_MS = 300;
const POST_HIDE_QUICK_CHECK_MS = 80;
const RECREATE_COOLDOWN_MS = 1500;
const VERTICAL_SCROLL_THRESHOLD_PX = 12;

let _audioCtx = null;
let _watchedCtx = null;
let _prevState = null;
let _stuckCtx = null;
let _lastRecreateAt = -Infinity;
let _resumeAttemptCtx = null;
let _resumeAttemptTimer = null;
let _livenessTimer = null;
let _livenessCtx = null;
let _postHideCheckCtx = null;
let _postHideTime = 0;
let _postHideAt = 0;
let _wasBlurred = false;
let _touchStartX = 0;
let _touchStartY = 0;
let _touchTracking = false;
let _touchIsVerticalScroll = false;

const _autoCreatePredicates = new Set();
const _stateChangeListeners = new Set();
const _resetListeners = new Set();
let _listenersInstalled = false;

function isIOS() {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent || '') ||
    ((navigator.platform || '') === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1);
}

function clearResumeAttempt() {
  if (_resumeAttemptTimer !== null) {
    clearTimeout(_resumeAttemptTimer);
    _resumeAttemptTimer = null;
  }
  _resumeAttemptCtx = null;
}

function clearLivenessProbe() {
  if (_livenessTimer !== null) {
    clearTimeout(_livenessTimer);
    _livenessTimer = null;
  }
  _livenessCtx = null;
}

function clearPostHideCheck() {
  _postHideCheckCtx = null;
  _postHideTime = 0;
  _postHideAt = 0;
}

function shouldAutoCreate() {
  for (const fn of _autoCreatePredicates) {
    try {
      if (fn()) return true;
    } catch (e) { }
  }
  return false;
}

function notifyStateChange() {
  for (const fn of _stateChangeListeners) {
    try {
      fn();
    } catch (e) { }
  }
}

function watchContext(ctx) {
  if (!ctx || _watchedCtx === ctx) return;
  _watchedCtx = ctx;
  _prevState = ctx.state || null;

  const onStateChange = () => {
    if (_audioCtx !== ctx) return;
    const prev = _prevState;
    const next = ctx.state || null;
    _prevState = next;
    if (next === 'running') {
      clearResumeAttempt();
      if (_stuckCtx === ctx) _stuckCtx = null;
      if (prev === 'interrupted') {
        probeAudioContextLiveness(ctx, INTERRUPTED_LIVENESS_MS);
      }
    }
    notifyStateChange();
  };

  if (typeof ctx.addEventListener === 'function') {
    ctx.addEventListener('statechange', onStateChange);
  } else if ('onstatechange' in ctx) {
    ctx.onstatechange = onStateChange;
  }
}

function playPrimerBuffer(ctx) {
  try {
    if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.onended = () => {
        try { src.disconnect(); } catch (e) { }
      };
      src.connect(ctx.destination);
      src.start(0);
    }
  } catch (e) { }
}

function suspendAudioContext(ctx) {
  if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
    try {
      const p = ctx.suspend();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) { }
  }
}

function recreateAudioContext(oldCtx) {
  if (Date.now() - _lastRecreateAt < RECREATE_COOLDOWN_MS) {
    return oldCtx;
  }
  _lastRecreateAt = Date.now();
  try {
    if (oldCtx && typeof oldCtx.close === 'function') {
      const closing = oldCtx.close();
      if (closing && typeof closing.catch === 'function') closing.catch(() => {});
    }
  } catch (e) { }
  _audioCtx = null;
  _watchedCtx = null;
  _prevState = null;
  _stuckCtx = null;
  clearResumeAttempt();
  clearLivenessProbe();
  clearPostHideCheck();
  for (const fn of _resetListeners) {
    try {
      fn();
    } catch (e) { }
  }
  return getSharedAudioContext({ create: true });
}

function armPostHideCheck(ctx) {
  if (!ctx || _audioCtx !== ctx || ctx.state !== 'running') return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  _postHideCheckCtx = ctx;
  _postHideTime = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
  _postHideAt = Date.now();
  probeAudioContextLiveness(ctx, LIVENESS_PROBE_MS);
}

export function registerAutoCreatePredicate(fn) {
  if (typeof fn === 'function') _autoCreatePredicates.add(fn);
}

export function onSharedAudioContextStateChange(fn) {
  if (typeof fn === 'function') _stateChangeListeners.add(fn);
}

export function onSharedAudioContextReset(fn) {
  if (typeof fn === 'function') _resetListeners.add(fn);
}

export function getSharedAudioContext({ create = true } = {}) {
  try {
    if (_audioCtx && _audioCtx.state !== 'closed') return _audioCtx;
    if (!create) return null;
    if (typeof window === 'undefined') return null;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    _audioCtx = new Ctor();
    watchContext(_audioCtx);
    return _audioCtx;
  } catch (e) {
    return null;
  }
}

export function resumeSharedAudioContext(ctx) {
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && typeof ctx.resume === 'function') {
    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (_audioCtx === ctx && ctx.state === 'running') {
            clearResumeAttempt();
            if (_stuckCtx === ctx) _stuckCtx = null;
          }
          notifyStateChange();
        }, () => {});
      }
      return p;
    } catch (e) { }
  }
  return undefined;
}

export function isSharedAudioContextStuck(ctx = _audioCtx) {
  return !!(ctx && _stuckCtx === ctx);
}

export function probeAudioContextLiveness(ctx = _audioCtx, delayMs = LIVENESS_PROBE_MS) {
  if (!ctx || _audioCtx !== ctx || ctx.state !== 'running' || _stuckCtx === ctx) return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  if (typeof ctx.currentTime !== 'number') return;
  if (_livenessTimer !== null && _livenessCtx === ctx) return;

  clearLivenessProbe();
  const startTime = ctx.currentTime;
  _livenessCtx = ctx;
  _livenessTimer = setTimeout(() => {
    _livenessTimer = null;
    _livenessCtx = null;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (_audioCtx !== ctx || ctx.state !== 'running') return;
    if (ctx.currentTime <= startTime) {
      _stuckCtx = ctx;
    } else {
      if (_postHideCheckCtx === ctx) clearPostHideCheck();
      if (_stuckCtx === ctx) _stuckCtx = null;
    }
  }, delayMs);
}

export function attemptAudioUnlock({ allowRecreate = true } = {}) {
  let ctx = getSharedAudioContext({ create: shouldAutoCreate() });
  if (!ctx) return;

  if (_stuckCtx === ctx) {
    if (!allowRecreate) return;
    ctx = recreateAudioContext(ctx);
    if (!ctx) return;
  } else if (ctx.state === 'running') {
    if (_postHideCheckCtx === ctx) {
      const nowTime = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
      if (nowTime > _postHideTime) {
        clearPostHideCheck();
        clearLivenessProbe();
        clearResumeAttempt();
        _stuckCtx = null;
        return;
      }
      if (allowRecreate && (Date.now() - _postHideAt >= POST_HIDE_QUICK_CHECK_MS)) {
        ctx = recreateAudioContext(ctx);
        if (!ctx) return;
      } else {
        playPrimerBuffer(ctx);
        probeAudioContextLiveness(ctx, LIVENESS_PROBE_MS);
        return;
      }
    } else {
      _stuckCtx = null;
      clearResumeAttempt();
      return;
    }
  }

  resumeSharedAudioContext(ctx);
  playPrimerBuffer(ctx);
  if (allowRecreate && _resumeAttemptCtx !== ctx) {
    _resumeAttemptCtx = ctx;
    const target = ctx;
    _resumeAttemptTimer = setTimeout(() => {
      _resumeAttemptTimer = null;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        _resumeAttemptCtx = null;
        return;
      }
      if (_audioCtx === target && target.state !== 'running') {
        _stuckCtx = target;
      } else if (target.state === 'running' && _resumeAttemptCtx === target) {
        _resumeAttemptCtx = null;
      }
    }, RESUME_STUCK_MS);
  }
}

function installAudioUnlockListeners() {
  if (_listenersInstalled || typeof document === 'undefined' || !document.addEventListener) return;
  _listenersInstalled = true;

  // capture フェーズで登録することで e.stopPropagation() するボタンよりも先に
  // アンロックおよび固着コンテキストの作り直しを実行できるようにする。
  document.addEventListener('pointerdown', () => {
    attemptAudioUnlock({ allowRecreate: false });
  }, { capture: true, passive: true });

  document.addEventListener('touchstart', (e) => {
    const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (t && typeof t.clientX === 'number' && typeof t.clientY === 'number') {
      _touchStartX = t.clientX;
      _touchStartY = t.clientY;
      _touchTracking = true;
      _touchIsVerticalScroll = false;
    }
    attemptAudioUnlock({ allowRecreate: false });
  }, { capture: true, passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!_touchTracking) return;
    const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (t && typeof t.clientX === 'number' && typeof t.clientY === 'number') {
      const dx = Math.abs(t.clientX - _touchStartX);
      const dy = Math.abs(t.clientY - _touchStartY);
      if (dy > VERTICAL_SCROLL_THRESHOLD_PX && dy > dx) {
        _touchIsVerticalScroll = true;
      }
    }
  }, { capture: true, passive: true });

  document.addEventListener('touchcancel', () => {
    _touchTracking = false;
    _touchIsVerticalScroll = false;
  }, { capture: true, passive: true });

  document.addEventListener('touchend', () => {
    const wasVerticalScroll = _touchIsVerticalScroll;
    _touchTracking = false;
    _touchIsVerticalScroll = false;
    if (!wasVerticalScroll) {
      attemptAudioUnlock({ allowRecreate: true });
    }
  }, { capture: true, passive: true });

  document.addEventListener('click', () => {
    attemptAudioUnlock({ allowRecreate: true });
  }, { capture: true, passive: true });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      clearResumeAttempt();
      clearLivenessProbe();
      clearPostHideCheck();
      if (_audioCtx && _audioCtx.state === 'running' && isIOS()) {
        suspendAudioContext(_audioCtx);
      }
    } else if (document.visibilityState === 'visible') {
      if (_audioCtx && _audioCtx.state !== 'closed') {
        if (_audioCtx.state === 'running') {
          armPostHideCheck(_audioCtx);
        } else if (_audioCtx.state === 'suspended') {
          resumeSharedAudioContext(_audioCtx);
        }
      }
    }
  });

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pageshow', () => {
      if (_audioCtx && _audioCtx.state !== 'closed') {
        if (_audioCtx.state === 'running') {
          armPostHideCheck(_audioCtx);
        } else if (_audioCtx.state === 'suspended') {
          resumeSharedAudioContext(_audioCtx);
        }
      }
    });

    window.addEventListener('blur', () => {
      _wasBlurred = true;
    });

    window.addEventListener('focus', () => {
      if (_wasBlurred) {
        _wasBlurred = false;
        if (_audioCtx && _audioCtx.state === 'running') {
          armPostHideCheck(_audioCtx);
        }
      }
    });
  }
}
installAudioUnlockListeners();

export function _resetSharedAudioContextForTest() {
  _audioCtx = null;
  _watchedCtx = null;
  _prevState = null;
  _stuckCtx = null;
  _lastRecreateAt = -Infinity;
  _wasBlurred = false;
  _touchTracking = false;
  _touchIsVerticalScroll = false;
  clearResumeAttempt();
  clearLivenessProbe();
  clearPostHideCheck();
}
