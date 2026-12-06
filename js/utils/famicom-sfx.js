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

const SFX_WAVES = ['square', 'triangle', 'sine', 'sawtooth'];
const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

// 音名表記（"C5", "F#4", "Bb3"）を周波数に変換する。変換できなければ null。
function noteNameToFreq(name) {
  const m = /^([A-G])(#|b)?(-?\d)$/.exec(String(name).trim());
  if (!m) return null;
  let semi = NOTE_OFFSETS[m[1]];
  if (m[2] === '#') semi += 1;
  if (m[2] === 'b') semi -= 1;
  const midi = (parseInt(m[3], 10) + 1) * 12 + semi;
  if (midi < 0 || midi > 127) return null;
  return Math.round(440 * Math.pow(2, (midi - 69) / 12) * 100) / 100;
}

// サウンドパック（kind:30078 の content、またはイベント JSON 丸ごと）を
// 検証・正規化する。鳴らして安全な範囲に丸めた {version,title,wave,volume,sounds}
// を返し、パックとして成立しなければ null。
// 制限は仕様ページ（docs/sfx）と同じ: 音名32種まで、1音32音まで、
// 1音の合計4秒まで、周波数は休符(0)か 20〜8000Hz、音量は 0.01〜0.3 に丸める。
export function sanitizeSfxPack(input) {
  try {
    let obj = input;
    if (obj && typeof obj === 'object' && typeof obj.content === 'string' && !obj.sounds) {
      obj = JSON.parse(obj.content);
    }
    if (!obj || typeof obj !== 'object') return null;
    const wave = SFX_WAVES.includes(obj.wave) ? obj.wave : 'square';
    let volume = (typeof obj.volume === 'number' && Number.isFinite(obj.volume)) ? obj.volume : 0.06;
    volume = Math.min(Math.max(volume, 0.01), 0.3);
    let title = '';
    if (typeof obj.title === 'string') {
      title = Array.from(obj.title)
        .filter((ch) => {
          const c = ch.codePointAt(0);
          return c > 0x1f && c !== 0x7f;
        })
        .join('')
        .trim()
        .slice(0, 64);
    }
    const sounds = {};
    if (obj.sounds && typeof obj.sounds === 'object') {
      for (const key of Object.keys(obj.sounds).slice(0, 32)) {
        if (!/^[A-Za-z0-9_-]{1,32}$/.test(key)) continue;
        const seq = obj.sounds[key];
        if (!Array.isArray(seq)) continue;
        const clean = [];
        let total = 0;
        for (const pair of seq.slice(0, 32)) {
          if (!Array.isArray(pair)) continue;
          let freq = pair[0];
          if (typeof freq === 'string') freq = noteNameToFreq(freq);
          const dur = pair[1];
          if (typeof freq !== 'number' || !Number.isFinite(freq)) continue;
          if (typeof dur !== 'number' || !Number.isFinite(dur)) continue;
          if (freq !== 0 && (freq < 20 || freq > 8000)) continue;
          const d = Math.min(Math.max(dur, 0.01), 1);
          total += d;
          if (total > 4) break;
          clean.push([Math.round(freq * 100) / 100, d]);
        }
        if (clean.length) sounds[key] = clean;
      }
    }
    if (!Object.keys(sounds).length) return null;
    return { version: 1, title, wave, volume, sounds };
  } catch (e) {
    return null;
  }
}

function readSfxPackFromStorage() {
  const parsed = readAppSettingsFromStorage();
  return parsed ? parsed.sfxPack : null;
}

// 適用中のサウンドパック（検証済み）を返す。未適用・不正なら null。
export function getAppliedSfxPack(settingsManagerOverride = null) {
  try {
    let raw = null;
    const sm = settingsManagerOverride || (typeof getSettingsManager === 'function' ? getSettingsManager() : null);
    if (sm && typeof sm.get === 'function') {
      raw = sm.get('sfxPack');
    } else if (sm && sm.settings) {
      raw = sm.settings.sfxPack;
    }
    if (raw == null) raw = readSfxPackFromStorage();
    if (!raw || typeof raw !== 'object') return null;
    return sanitizeSfxPack(raw);
  } catch (e) {
    return null;
  }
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

function resumeAudioContext(ctx) {
  if (ctx && ctx.state !== 'running' && typeof ctx.resume === 'function') {
    try {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
      return p;
    } catch (e) { }
  }
  return undefined;
}

// iOS Safari では、スワイプのような操作の途中で鳴らす音はユーザー操作の
// 文脈から外れて AudioContext を resume できないことがある。画面のどこを
// 触っても（スワイプの開始時点でも）あらかじめ resume を試みておくことで、
// 後からプログラム的に鳴らす音も出るようにする。あわせてジェスチャの中で
// 無音バッファを一度再生する定番のアンロックも行う。
//
// 他タブへ行って戻ると、iOS では AudioContext が interrupted のまま
// resume() を受け付けなくなることがある（タップもリロードも効かない）。
// ジェスチャ内 resume で復帰しなかった context は作り直して復旧を試みる。
let _resumeAttemptCtx = null;
let _resumeAttemptTimer = null;
let _resumeStuckCtx = null;

function clearResumeAttempt() {
  if (_resumeAttemptTimer !== null) {
    clearTimeout(_resumeAttemptTimer);
    _resumeAttemptTimer = null;
  }
  _resumeAttemptCtx = null;
}

function playPrimerBuffer(ctx) {
  try {
    if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.connect(ctx.destination);
      src.start(0);
    }
  } catch (e) { }
}

function attemptAudioUnlock() {
  let ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'running') {
    _resumeStuckCtx = null;
    clearResumeAttempt();
    return;
  }
  if (_resumeStuckCtx === ctx) {
    try {
      if (typeof ctx.close === 'function') {
        const closing = ctx.close();
        if (closing && typeof closing.catch === 'function') closing.catch(() => {});
      }
    } catch (e) { }
    _audioCtx = null;
    _sfxStateWatchCtx = null;
    _resumeStuckCtx = null;
    clearResumeAttempt();
    ctx = getAudioContext();
    if (!ctx) return;
    watchSfxState(ctx);
  }
  const p = resumeAudioContext(ctx);
  playPrimerBuffer(ctx);
  if (p && typeof p.then === 'function') p.then(flushPendingSfx, () => {});
  if (_resumeAttemptCtx !== ctx) {
    _resumeAttemptCtx = ctx;
    const target = ctx;
    _resumeAttemptTimer = setTimeout(() => {
      _resumeAttemptTimer = null;
      if (_audioCtx === target && target.state !== 'running') {
        _resumeStuckCtx = target;
      } else if (target.state === 'running' && _resumeAttemptCtx === target) {
        // 正常に running へ遷移した試行は記録を消す。残しておくと、同じ
        // context が後で（他タブ復帰など）固着したときに固着判定タイマーを
        // 張り直せず、作り直し復旧が発動しなくなる。
        _resumeAttemptCtx = null;
      }
    }, 400);
  }
}

let _unlockInstalled = false;
function installAudioUnlock() {
  if (_unlockInstalled || typeof document === 'undefined' || !document.addEventListener) return;
  _unlockInstalled = true;
  const unlock = () => { attemptAudioUnlock(); };
  document.addEventListener('pointerdown', unlock, { passive: true });
  document.addEventListener('touchstart', unlock, { passive: true });
  document.addEventListener('touchend', unlock, { passive: true });
  document.addEventListener('click', unlock, { passive: true });
  // バックグラウンドから戻った直後にも復帰を試みる（ジェスチャ外なので
  // 通らないこともあるが、保留中の音の flush につながる場合がある）
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      const ctx = getAudioContext();
      if (ctx && ctx.state !== 'running') resumeAudioContext(ctx);
    }
  });
}
installAudioUnlock();

// AudioContext が running でないときに現在時刻で予約すると、凍結した
// タイムラインに音が残り、後で resume された瞬間に文脈の違う音が鳴る
// （起動時のタブ音が最初のタップで鳴る）うえ、iOS では最初のスワイプの
// 音のようにそもそも鳴らないこともある。running になるまで保留し、
// 間に合わなければ捨てる（保留は最新1件のみ・短時間で失効）。
let _pendingSfx = null;
let _sfxStateWatchCtx = null;

function flushPendingSfx() {
  const ctx = _audioCtx;
  const pending = _pendingSfx;
  if (!ctx || !pending || ctx.state !== 'running') return;
  _pendingSfx = null;
  if (Date.now() > pending.expiresAt) return;
  scheduleSfxNow(ctx, pending.notes, pending.wave, pending.vol);
}

function watchSfxState(ctx) {
  if (_sfxStateWatchCtx === ctx) return;
  _sfxStateWatchCtx = ctx;
  if (typeof ctx.addEventListener === 'function') {
    ctx.addEventListener('statechange', flushPendingSfx);
  } else if ('onstatechange' in ctx) {
    ctx.onstatechange = flushPendingSfx;
  }
}

function scheduleSfxNotes(notes, wave, vol) {
  const ctx = getAudioContext();
  if (!ctx || !Array.isArray(notes) || !notes.length) return false;

  if (!ctx.state || ctx.state === 'running') {
    return scheduleSfxNow(ctx, notes, wave, vol);
  }

  const p = resumeAudioContext(ctx);
  if (p && typeof p.then === 'function') p.then(flushPendingSfx, () => {});
  _pendingSfx = { notes, wave, vol, expiresAt: Date.now() + 600 };
  watchSfxState(ctx);
  return true;
}

function scheduleSfxNow(ctx, notes, wave, vol) {
  let cursor = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
  for (const [freq, duration] of notes) {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, cursor);

    gain.gain.setValueAtTime(vol, cursor);
    gain.gain.linearRampToValueAtTime(0.0001, cursor + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(cursor);
    osc.stop(cursor + duration);

    cursor += duration;
  }
  return true;
}

// 指定したパックの音を試聴する。効果音のマスター／種類別設定には従わない
// （カード上の明示的な試聴操作のため）。
export function playSfxPackSound(packInput, kind) {
  try {
    const pack = sanitizeSfxPack(packInput);
    if (!pack || !Array.isArray(pack.sounds[kind]) || !pack.sounds[kind].length) return false;
    return scheduleSfxNotes(pack.sounds[kind], pack.wave, pack.volume);
  } catch (e) {
    return false;
  }
}

export function playFamicomSfx(kind = 'tab', options = {}) {
  try {
    if (!(options && options.force === true) && (!isFamicomSfxEnabled() || !isFamicomSfxKindEnabled(kind))) {
      return false;
    }

    // 適用中のパックがその音を定義していればパックの楽譜・波形・音量で、
    // なければ内蔵パターン（square / 0.06）で鳴らす
    const pack = getAppliedSfxPack();
    let notes;
    let wave = 'square';
    let vol = 0.06;
    if (pack && pack.sounds && Array.isArray(pack.sounds[kind]) && pack.sounds[kind].length) {
      notes = pack.sounds[kind];
      wave = pack.wave;
      vol = pack.volume;
    } else {
      notes = SFX_PATTERNS[kind] || SFX_PATTERNS.tab;
    }
    return scheduleSfxNotes(notes, wave, vol);
  } catch (e) {
    return false;
  }
}

export function _resetFamicomSfxForTest() {
  _audioCtx = null;
  _pendingSfx = null;
  _sfxStateWatchCtx = null;
  clearResumeAttempt();
  _resumeStuckCtx = null;
}
