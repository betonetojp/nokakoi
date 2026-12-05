import { escapeHtml, replaceBadgeEmoji } from './utils.js';
import { t } from './i18n.js';

const SFX_SONG_WAVES = ['square', 'triangle', 'sine', 'sawtooth', 'noise'];
const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SCHEDULE_AHEAD_SEC = 1.5;
const SCHEDULER_INTERVAL_MS = 250;

function sanitizeTitle(value) {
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

// sfx-song（kind:30078 の content、またはイベント JSON 丸ごと）を
// 検証・正規化する。制限は曲仕様（docs/sfx/song）と同じ:
// 最大4トラック、1トラック8192 steps、1トラック4800拍まで、
// BPM 40〜300、周波数は休符(0)か 20〜8000Hz、音量は 0.01〜0.3。
export function sanitizeSfxSong(input) {
  try {
    let obj = input;
    if (obj && typeof obj === 'object' && typeof obj.content === 'string' && !obj.tracks) {
      obj = JSON.parse(obj.content);
    }
    if (!obj || typeof obj !== 'object') return null;
    if (obj.version !== undefined && obj.version !== 1) return null;
    if (!Array.isArray(obj.tracks)) return null;

    const bpmRaw = (typeof obj.bpm === 'number' && Number.isFinite(obj.bpm)) ? obj.bpm : 120;
    const bpm = Math.round(Math.min(Math.max(bpmRaw, 40), 300) * 10) / 10;
    const tracks = [];

    for (const tr of obj.tracks.slice(0, 4)) {
      if (!tr || typeof tr !== 'object' || !Array.isArray(tr.steps)) continue;
      const wave = SFX_SONG_WAVES.includes(tr.wave) ? tr.wave : 'square';
      const volumeRaw = (typeof tr.volume === 'number' && Number.isFinite(tr.volume)) ? tr.volume : 0.15;
      const volume = Math.min(Math.max(volumeRaw, 0.01), 0.3);
      const steps = [];
      let totalBeats = 0;

      for (const pair of tr.steps.slice(0, 8192)) {
        if (!Array.isArray(pair)) continue;
        let freq = pair[0];
        if (typeof freq === 'string') freq = noteNameToFreq(freq);
        const beats = pair[1];
        if (typeof freq !== 'number' || !Number.isFinite(freq)) continue;
        if (typeof beats !== 'number' || !Number.isFinite(beats)) continue;
        const d = Math.min(Math.max(beats, 0.01), 32);
        if (wave === 'noise') {
          freq = freq > 0 ? 1 : 0;
        } else if (freq !== 0 && (freq < 20 || freq > 8000)) {
          continue;
        }
        totalBeats += d;
        if (totalBeats > 4800) break;
        steps.push([
          wave === 'noise' ? freq : Math.round(freq * 100) / 100,
          Math.round(d * 1000) / 1000
        ]);
      }

      if (steps.length) tracks.push({ wave, volume, steps });
    }

    if (!tracks.length) return null;
    const beats = Math.max(...tracks.map((tr) => tr.steps.reduce((sum, step) => sum + step[1], 0)));
    return {
      version: 1,
      title: sanitizeTitle(obj.title),
      bpm,
      loop: obj.loop === true,
      tracks,
      beats,
      durationSec: beats * 60 / bpm
    };
  } catch (e) {
    return null;
  }
}

// kind:30078 かつ d=sfx-song/<名前> のイベントなら曲情報を返す。
// 取り下げ（tracks が空）や不正な曲でも、JSON をそのまま出さないため
// カード表示用の情報は返す（song は null）。
export function getSfxSongEventInfo(event) {
  if (!event || Number(event.kind) !== 30078 || !Array.isArray(event.tags)) return null;
  const dTag = event.tags.find((tag) => Array.isArray(tag) && tag[0] === 'd' && typeof tag[1] === 'string');
  const identifier = dTag ? dTag[1] : '';
  if (!identifier.startsWith('sfx-song/')) return null;
  const name = identifier.slice('sfx-song/'.length).trim();
  if (!name) return null;

  let parsed = null;
  try {
    parsed = JSON.parse(event.content || '');
  } catch (e) { }
  const song = parsed ? sanitizeSfxSong(parsed) : null;
  const withdrawn = !!(parsed && Array.isArray(parsed.tracks) && parsed.tracks.length === 0);
  const title = (song && song.title) || sanitizeTitle(parsed && parsed.title) || name;
  return { name, title, song, withdrawn };
}

export function formatSfxSongDuration(durationSec) {
  const total = Math.max(0, Math.round(Number(durationSec) || 0));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes + ':' + String(seconds).padStart(2, '0');
}

export function renderSfxSongBodyHtml(event, options = {}) {
  const info = getSfxSongEventInfo(event);
  if (!info) return '';
  const song = info.song;
  const title = info.title || t('sfxSong.untitled');
  const titleHtml = (options && options.includeTitleIcon ? '🎵 ' : '') + replaceBadgeEmoji(escapeHtml(title));
  let metaHtml;
  if (song) {
    metaHtml = escapeHtml(t('sfxSong.meta', {
      bpm: Number.isInteger(song.bpm) ? String(song.bpm) : String(song.bpm),
      duration: formatSfxSongDuration(song.durationSec),
      tracks: song.tracks.length
    }));
    if (song.loop) metaHtml += ' · ' + escapeHtml(t('sfxSong.loop'));
  } else {
    metaHtml = escapeHtml(t(info.withdrawn ? 'sfxSong.withdrawn' : 'sfxSong.unavailable'));
  }
  const playLabel = escapeHtml(t('sfxSong.play'));
  return '<div class="sfx-song-body">' +
    '<button type="button" class="sfx-song-play" aria-label="' + playLabel + '" title="' + playLabel + '" aria-pressed="false"' + (song ? '' : ' disabled') + '>▶</button>' +
    '<div class="sfx-song-info">' +
    '<div class="sfx-song-title">' + titleHtml + '</div>' +
    '<div class="sfx-song-meta">' + metaHtml + '</div>' +
    '</div>' +
    '</div>';
}

let _audioCtx = null;
let _noiseBuffer = null;
let _currentPlayback = null;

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
  if (ctx && ctx.state === 'suspended' && typeof ctx.resume === 'function') {
    try {
      const p = ctx.resume();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (e) { }
  }
}

function getNoiseBuffer(ctx) {
  if (!_noiseBuffer) {
    _noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = _noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  return _noiseBuffer;
}

function setPlayButtonState(button, playing) {
  if (!button) return;
  const label = t(playing ? 'sfxSong.stop' : 'sfxSong.play');
  button.textContent = playing ? '⏹' : '▶';
  button.setAttribute('aria-label', label);
  button.setAttribute('title', label);
  button.setAttribute('aria-pressed', playing ? 'true' : 'false');
  button.classList.toggle('playing', playing);
}

export function stopSfxSongPlayback() {
  const state = _currentPlayback;
  if (!state) return false;
  _currentPlayback = null;
  if (state.timer) clearTimeout(state.timer);
  for (const node of state.nodes) {
    try { node.stop(); } catch (e) { }
    try { node.disconnect(); } catch (e) { }
  }
  state.nodes.clear();
  setPlayButtonState(state.button, false);
  return true;
}

export function stopSfxSongPlaybackIn(root) {
  if (!_currentPlayback || !root || !_currentPlayback.button) return false;
  if (root === _currentPlayback.button || (typeof root.contains === 'function' && root.contains(_currentPlayback.button))) {
    return stopSfxSongPlayback();
  }
  return false;
}

function flattenSongNotes(song) {
  const beatSec = 60 / song.bpm;
  const notes = [];
  for (const track of song.tracks) {
    let beat = 0;
    for (const [freq, beats] of track.steps) {
      if (freq > 0) {
        notes.push({
          startSec: beat * beatSec,
          durationSec: beats * beatSec,
          freq,
          wave: track.wave,
          volume: Math.min(track.volume, 0.3)
        });
      }
      beat += beats;
    }
  }
  notes.sort((a, b) => a.startSec - b.startSec);
  return notes;
}

function scheduleTone(state, note, when, durationSec) {
  const ctx = state.ctx;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = note.wave;
  osc.frequency.setValueAtTime(note.freq, when);
  gain.gain.setValueAtTime(note.volume, when);
  gain.gain.linearRampToValueAtTime(0.0001, when + durationSec);
  osc.connect(gain);
  gain.connect(ctx.destination);
  state.nodes.add(osc);
  osc.onended = () => {
    state.nodes.delete(osc);
    try { osc.disconnect(); } catch (e) { }
    try { gain.disconnect(); } catch (e) { }
  };
  osc.start(when);
  osc.stop(when + durationSec);
}

function scheduleNoise(state, note, when, durationSec) {
  const ctx = state.ctx;
  const src = ctx.createBufferSource();
  const gain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const d = Math.max(durationSec, 0.03);
  src.buffer = getNoiseBuffer(ctx);
  src.loop = true;
  filter.type = 'lowpass';
  filter.frequency.value = 4000;
  gain.gain.setValueAtTime(note.volume, when);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + d);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(ctx.destination);
  state.nodes.add(src);
  src.onended = () => {
    state.nodes.delete(src);
    try { src.disconnect(); } catch (e) { }
    try { filter.disconnect(); } catch (e) { }
    try { gain.disconnect(); } catch (e) { }
  };
  src.start(when, Math.random() * 1.5);
  src.stop(when + d + 0.02);
}

function schedulePlayback(state) {
  if (_currentPlayback !== state) return;
  if (state.button && !state.button.isConnected) {
    stopSfxSongPlayback();
    return;
  }

  const ctx = state.ctx;
  const horizon = ctx.currentTime + SCHEDULE_AHEAD_SEC;

  while (true) {
    if (state.index >= state.notes.length) {
      const cycleEnd = state.cycleStart + state.durationSec;
      if (!state.song.loop || cycleEnd > horizon) break;
      state.cycleStart = cycleEnd;
      state.index = 0;
      continue;
    }

    const note = state.notes[state.index];
    const when = state.cycleStart + note.startSec;
    if (when > horizon) break;
    state.index += 1;

    const startAt = Math.max(when, ctx.currentTime + 0.01);
    const remaining = note.durationSec - (startAt - when);
    if (remaining <= 0) continue;
    if (note.wave === 'noise') scheduleNoise(state, note, startAt, remaining);
    else scheduleTone(state, note, startAt, remaining);
  }

  const endAt = state.cycleStart + state.durationSec;
  if (!state.song.loop && ctx.currentTime >= endAt + 0.05) {
    stopSfxSongPlayback();
    return;
  }
  state.timer = setTimeout(() => schedulePlayback(state), SCHEDULER_INTERVAL_MS);
}

export function toggleSfxSongPlayback(song, button) {
  if (!song || !button) return false;
  if (_currentPlayback && _currentPlayback.button === button) {
    stopSfxSongPlayback();
    return false;
  }
  stopSfxSongPlayback();
  const ctx = getAudioContext();
  if (!ctx) return false;
  resumeAudioContext(ctx);

  const state = {
    song,
    button,
    ctx,
    notes: flattenSongNotes(song),
    durationSec: Math.max(song.durationSec || 0, 0.01),
    cycleStart: ctx.currentTime + 0.05,
    index: 0,
    nodes: new Set(),
    timer: null
  };
  _currentPlayback = state;
  setPlayButtonState(button, true);
  schedulePlayback(state);
  return _currentPlayback === state;
}

export function bindSfxSongCard(root, event) {
  if (!root || typeof root.querySelector !== 'function') return false;
  const info = getSfxSongEventInfo(event);
  const button = root.querySelector('.sfx-song-play');
  if (!info || !info.song || !button || button.disabled) return false;
  if (button.dataset.sfxSongBound === '1') return true;
  button.dataset.sfxSongBound = '1';
  button.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    toggleSfxSongPlayback(info.song, button);
  });
  return true;
}

export function _resetSfxSongForTest() {
  stopSfxSongPlayback();
  _audioCtx = null;
  _noiseBuffer = null;
}
