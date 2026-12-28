import { getSettingsManager } from '../core/app-context.js';
import {
  getSharedAudioContext,
  resumeSharedAudioContext,
  isSharedAudioContextStuck,
  probeAudioContextLiveness,
  registerAutoCreatePredicate,
  onSharedAudioContextStateChange,
  _resetSharedAudioContextForTest
} from './sfx-audio-context.js';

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
  error: [[233.08, 0.09], [155.56, 0.16]],
  // うろうろ（アバター広場）の空気音。自分関連は notify / publish 等の既存音に
  // 一本化し、こちらは他人同士の出来事と広場の気配に使う
  urouroBubble: [[659.25, 0.04], [987.77, 0.06]],
  urouroArrive: [[783.99, 0.06], [1046.5, 0.06], [1318.51, 0.1]],
  urouroGrow: [[392, 0.05], [261.63, 0.09]],
  urouroReact: [[1567.98, 0.04], [2093, 0.07]],
  urouroPickup: [[1046.5, 0.05], [1318.51, 0.05], [1567.98, 0.05], [2093, 0.12]],
  urouroStep: [[880, 0.03], [1174.66, 0.045]],
  // アクション音。ジャンプは跳ね上がる上昇音、手を振るは軽い2音、
  // ハイタッチは成立の瞬間に弾ける高音（人ごとの音程は呼び出し側で付ける）
  urouroJump: [[523.25, 0.04], [783.99, 0.04], [1046.5, 0.07]],
  urouroWave: [[987.77, 0.04], [1174.66, 0.04], [987.77, 0.04], [1174.66, 0.06]],
  urouroHighfive: [[1318.51, 0.03], [2093, 0.05], [2637.02, 0.09]],
  // 拍手: 短い破裂音を2回（人ごとの音程は呼び出し側で付ける）
  urouroClap: [[1567.98, 0.02], [0, 0.03], [1567.98, 0.02], [0, 0.03], [1567.98, 0.02], [0, 0.03], [1567.98, 0.02], [2093, 0.05]],
  // 雪玉が当たったときの小さな「ぽふ」（固定の物音）
  urouroSnowball: [[196, 0.03], [147, 0.05], [98, 0.07]],
  // 消費アイテムの物音。人ごとの音程は付けず固定で鳴らす。
  // クラッカーは低い破裂＋紙吹雪のきらめき、花火は打ち上がる上昇音のあと
  // 見た目の3連発（0/420/840ms）に合わせて開く音を3回、焚き火は点火の
  // 短い音だけ（燃え続ける間のループ音は付けない）
  urouroCracker: [[147, 0.03], [294, 0.02], [0, 0.02], [1567.98, 0.03], [2093, 0.03], [2637.02, 0.06]],
  urouroFireworks: [
    [659.25, 0.04], [783.99, 0.04], [1046.5, 0.04],
    [196, 0.03], [1567.98, 0.03], [2093, 0.05],
    [0, 0.18],
    [196, 0.03], [1318.51, 0.03], [2093, 0.05],
    [0, 0.31],
    [196, 0.03], [1567.98, 0.03], [2637.02, 0.08]
  ],
  urouroBonfire: [[130.81, 0.05], [196, 0.06], [261.63, 0.08], [392, 0.1]],
  // 走り回る衝突のぼよーん反発。バネのように音程が一度沈んで戻る固定の物音
  // （人ごとの音程は付けない。強さは呼び出し側の音量で表す）
  urouroBounce: [[523.25, 0.03], [392, 0.03], [293.66, 0.04], [392, 0.03], [523.25, 0.03], [659.25, 0.06]],
  // アクションメニューのホイール回転。初代iPodのクリックホイール風の短いカチッ
  urouroWheelTick: [[2637.02, 0.008], [0, 0.004]],
  // おみくじ: 箱を振るカラカラ（約0.9秒）のあと結果の小さなチャイム。
  // 凶だけ最後を少し低く落として、優しく締める
  urouroOmikuji: [
    [2093, 0.03], [0, 0.06], [2637.02, 0.03], [0, 0.06],
    [2093, 0.03], [0, 0.06], [2637.02, 0.03], [0, 0.06],
    [2093, 0.03], [0, 0.24], [1567.98, 0.06], [2093, 0.12]
  ],
  urouroOmikujiKyou: [
    [2093, 0.03], [0, 0.06], [2637.02, 0.03], [0, 0.06],
    [2093, 0.03], [0, 0.06], [2637.02, 0.03], [0, 0.06],
    [2093, 0.03], [0, 0.24], [987.77, 0.07], [783.99, 0.14]
  ],
  // 突発コインイベント: 開始のファンファーレ、拾いの短いブリップ
  // （連続で拾うほど呼び出し側で音程を少し上げる）、終了の締め、
  // アンカー直線移動の上昇スイープ
  urouroCoinEventStart: [[523.25, 0.05], [659.25, 0.05], [783.99, 0.05], [1046.5, 0.08], [1318.51, 0.14]],
  urouroCoinPickup: [[1567.98, 0.03], [2093, 0.05]],
  urouroCoinEventEnd: [[783.99, 0.05], [1046.5, 0.05], [1318.51, 0.16]],
  urouroAnchorDash: [[392, 0.03], [523.25, 0.03], [659.25, 0.03], [783.99, 0.05]],
  // ウーロ投資の精算: 勝ちはコインの跳ねる上昇音、負けは罰にならない
  // よう優しく下がって締める（しょんぼり演出用）
  urouroInvestWin: [[1046.5, 0.05], [1318.51, 0.05], [1567.98, 0.05], [2093, 0.07], [2637.02, 0.14]],
  urouroInvestLose: [[783.99, 0.07], [659.25, 0.07], [523.25, 0.1], [392, 0.16]],
  // 年末宝くじ: 入手は小さなキラキラ、当選はファンファーレ風の上昇
  urouroLotteryGet: [[1318.51, 0.04], [1760, 0.04], [2093, 0.09]],
  urouroLotteryWin: [[523.25, 0.06], [659.25, 0.06], [783.99, 0.06], [1046.5, 0.08], [783.99, 0.05], [1046.5, 0.08], [1318.51, 0.18]],
  // うろずもう（ゲーセン筐体）: 乱入の警報、手の選択、ぶつかる低い音、
  // すかしの空振り、投げの回転、決着の勝ち／負け。パネル中は他の
  // うろうろ音をダッキングして小さくする（setUrouroSfxDucked）
  urouroSumoChallenger: [[880, 0.07], [0, 0.03], [880, 0.07], [0, 0.03], [1174.66, 0.07], [0, 0.03], [1567.98, 0.16]],
  urouroSumoHand: [[1046.5, 0.03], [1567.98, 0.04]],
  urouroSumoPush: [[196, 0.04], [147, 0.06]],
  urouroSumoSukashi: [[1567.98, 0.03], [1174.66, 0.03], [783.99, 0.05]],
  urouroSumoThrow: [[392, 0.04], [523.25, 0.04], [659.25, 0.04], [196, 0.05], [98, 0.1]],
  urouroSumoWin: [[523.25, 0.06], [659.25, 0.06], [783.99, 0.06], [1046.5, 0.16]],
  urouroSumoLose: [[392, 0.07], [329.63, 0.07], [261.63, 0.14]],
  // ステージ開始の太鼓（ドン・ドン・ジャーン）。決着音の後に鳴って
  // 次のステージとの区切りになる。BGMは同じ曲が続く
  urouroSumoStage: [[98, 0.14], [0, 0.04], [98, 0.1], [0, 0.04], [392, 0.08], [523.25, 0.14]],
  urouroSumoCountdown: [[880, 0.04], [0, 0.02], [1174.66, 0.05]],
  urouroSumoGameOver: [[392, 0.1], [349.23, 0.1], [329.63, 0.1], [261.63, 0.24]],
  urouroSumoClear: [[523.25, 0.07], [659.25, 0.07], [783.99, 0.07], [1046.5, 0.12], [783.99, 0.06], [1046.5, 0.24]],
  // コイン投入のチャリン（確認ボタンで鳴らす）と、報酬のジャラジャラ
  // （決着音の後に続くよう冒頭に休符を置く）
  urouroSumoCoin: [[2093, 0.03], [2637.02, 0.03], [0, 0.03], [2637.02, 0.025], [3520, 0.07]],
  urouroSumoReward: [
    [0, 0.32],
    [2637.02, 0.035], [2093, 0.035], [3135.96, 0.035], [2637.02, 0.035],
    [2093, 0.035], [3135.96, 0.035], [2637.02, 0.035], [3520, 0.035],
    [2637.02, 0.035], [2093, 0.035], [3135.96, 0.035], [3520, 0.1]
  ]
};

// 設定 UI で個別に ON/OFF できるグループ（select 系・うろうろ系は1グループ）
const SFX_KIND_GROUPS = {
  select: 'select',
  selectDown: 'select',
  selectUp: 'select',
  urouroBubble: 'urouro',
  urouroArrive: 'urouro',
  urouroGrow: 'urouro',
  urouroReact: 'urouro',
  urouroPickup: 'urouro',
  urouroJump: 'urouro',
  urouroWave: 'urouro',
  urouroHighfive: 'urouro',
  urouroClap: 'urouro',
  urouroSnowball: 'urouro',
  urouroCracker: 'urouro',
  urouroFireworks: 'urouro',
  urouroBonfire: 'urouro',
  urouroBounce: 'urouro',
  urouroWheelTick: 'urouro',
  urouroOmikuji: 'urouro',
  urouroOmikujiKyou: 'urouro',
  urouroCoinEventStart: 'urouro',
  urouroCoinPickup: 'urouro',
  urouroCoinEventEnd: 'urouro',
  urouroAnchorDash: 'urouro',
  urouroInvestWin: 'urouro',
  urouroInvestLose: 'urouro',
  urouroLotteryGet: 'urouro',
  urouroLotteryWin: 'urouro',
  urouroSumoChallenger: 'urouro',
  urouroSumoHand: 'urouro',
  urouroSumoPush: 'urouro',
  urouroSumoSukashi: 'urouro',
  urouroSumoThrow: 'urouro',
  urouroSumoWin: 'urouro',
  urouroSumoLose: 'urouro',
  urouroSumoStage: 'urouro',
  urouroSumoCountdown: 'urouro',
  urouroSumoGameOver: 'urouro',
  urouroSumoClear: 'urouro',
  urouroSumoCoin: 'urouro',
  urouroSumoReward: 'urouro',
  // BGMはパターンではなく sfx-song 再生だが、ON/OFFはうろうろ音グループに従う
  urouroSumoBgm: 'urouro'
};

export function sfxKindGroup(kind) {
  return SFX_KIND_GROUPS[kind] || kind;
}

// pubkey から人ごとの音程倍率を安定生成する（うろうろの吹き出し・到着音用）。
// ペンタトニックに量子化するので、複数人が同時に鳴っても濁りにくい。
const SFX_PITCH_SEMITONES = [-5, -3, 0, 2, 4, 7];
export function sfxPitchForPubkey(pubkey) {
  let hash = 2166136261;
  const src = String(pubkey || 'nokakoi');
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const semi = SFX_PITCH_SEMITONES[Math.abs(hash) % SFX_PITCH_SEMITONES.length];
  return Math.pow(2, semi / 12);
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

// AudioContext が running でないときに現在時刻で予約すると、凍結した
// タイムラインに音が残り、後で resume された瞬間に文脈の違う音が鳴る
// （起動時のタブ音が最初のタップで鳴る）うえ、iOS では最初のスワイプの
// 音のようにそもそも鳴らないこともある。running になるまで保留し、
// 間に合わなければ捨てる（保留は最新1件のみ・短時間で失効）。
const MIN_AUDITION_HIGHLIGHT_MS = 180;
let _pendingSfx = null;

function clearPendingSfx() {
  const prev = _pendingSfx;
  _pendingSfx = null;
  if (prev && typeof prev.onEnd === 'function') {
    try { prev.onEnd(); } catch (e) { }
  }
}

function flushPendingSfx() {
  const ctx = getSharedAudioContext({ create: false });
  const pending = _pendingSfx;
  if (!ctx || !pending || ctx.state !== 'running' || isSharedAudioContextStuck(ctx)) return;
  _pendingSfx = null;
  if (Date.now() > pending.expiresAt) {
    if (typeof pending.onEnd === 'function') {
      try { pending.onEnd(); } catch (e) { }
    }
    return;
  }
  scheduleSfxNow(ctx, pending.notes, pending.wave, pending.vol, pending.onEnd);
}

registerAutoCreatePredicate(() => isFamicomSfxEnabled());
onSharedAudioContextStateChange(flushPendingSfx);

function scheduleSfxNotes(notes, wave, vol, onEnd = null) {
  const ctx = getSharedAudioContext({ create: true });
  if (!ctx || !Array.isArray(notes) || !notes.length) return false;

  if ((!ctx.state || ctx.state === 'running') && !isSharedAudioContextStuck(ctx)) {
    return scheduleSfxNow(ctx, notes, wave, vol, onEnd);
  }

  clearPendingSfx();
  if (!isSharedAudioContextStuck(ctx)) {
    resumeSharedAudioContext(ctx);
  }
  _pendingSfx = { notes, wave, vol, expiresAt: Date.now() + 600, onEnd };
  return true;
}

function scheduleSfxNow(ctx, notes, wave, vol, onEnd = null) {
  let cursor = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
  let totalDuration = 0;
  for (const [freq, duration] of notes) {
    if (!(freq > 0)) {
      cursor += duration;
      totalDuration += duration;
      continue;
    }
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = wave;
    osc.frequency.setValueAtTime(freq, cursor);

    gain.gain.setValueAtTime(vol, cursor);
    gain.gain.linearRampToValueAtTime(0.0001, cursor + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try { osc.disconnect(); } catch (e) { }
      try { gain.disconnect(); } catch (e) { }
    };
    osc.start(cursor);
    osc.stop(cursor + duration);

    cursor += duration;
    totalDuration += duration;
  }
  probeAudioContextLiveness(
    ctx,
    Math.min(600, Math.max(250, Math.ceil(totalDuration * 1000) + 100))
  );
  if (typeof onEnd === 'function') {
    setTimeout(() => {
      try { onEnd(); } catch (e) { }
    }, Math.max(Math.ceil(totalDuration * 1000), MIN_AUDITION_HIGHLIGHT_MS));
  }
  return true;
}

// 指定したパックの音を試聴する。効果音のマスター／種類別設定には従わない
// （カード上の明示的な試聴操作のため）。
export function playSfxPackSound(packInput, kind, options = {}) {
  try {
    const pack = sanitizeSfxPack(packInput);
    if (!pack || !Array.isArray(pack.sounds[kind]) || !pack.sounds[kind].length) return false;
    const onEnd = options && typeof options.onEnd === 'function' ? options.onEnd : null;
    return scheduleSfxNotes(pack.sounds[kind], pack.wave, pack.volume, onEnd);
  } catch (e) {
    return false;
  }
}

// ゲーセンパネル（うろずもう）表示中は、他のうろうろ音を小さくする。
// うろずもう自身の音（urouroSumo*）はそのまま。閉じたら戻す。
let _urouroSfxDucked = false;
export function setUrouroSfxDucked(ducked) {
  _urouroSfxDucked = !!ducked;
}
export function isUrouroSfxDucked() {
  return _urouroSfxDucked;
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
    // うろうろ用: 人ごとの音程（pitch 倍率）と控えめな音量（volumeScale）
    const pitchRaw = options && typeof options.pitch === 'number' ? options.pitch : 1;
    const pitch = Number.isFinite(pitchRaw) ? Math.min(Math.max(pitchRaw, 0.5), 2) : 1;
    if (pitch !== 1) {
      notes = notes.map(([freq, dur]) => [
        freq > 0 ? Math.min(Math.max(freq * pitch, 20), 8000) : freq,
        dur
      ]);
    }
    const scaleRaw = options && typeof options.volumeScale === 'number' ? options.volumeScale : 1;
    let scale = Number.isFinite(scaleRaw) ? Math.min(Math.max(scaleRaw, 0), 1.5) : 1;
    if (_urouroSfxDucked && String(kind).startsWith('urouro')
      && !String(kind).startsWith('urouroSumo')) {
      scale *= 0.25;
    }
    vol = Math.min(vol * scale, 0.3);
    if (vol <= 0) return false;
    return scheduleSfxNotes(notes, wave, vol);
  } catch (e) {
    return false;
  }
}

export function _resetFamicomSfxForTest() {
  _urouroSfxDucked = false;
  clearPendingSfx();
  _resetSharedAudioContextForTest();
}
