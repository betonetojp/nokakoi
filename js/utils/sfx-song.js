import { escapeHtml, replaceBadgeEmoji } from './utils.js';
import { t } from './i18n.js';
import { renderSfxGalleryLinkHtml } from './sfx-gallery-link.js';
import { getAppState } from '../core/app-context.js';
import { getReadRelays } from '../core/relay.js';
import {
  getSharedAudioContext,
  resumeSharedAudioContext,
  onSharedAudioContextReset,
  _resetSharedAudioContextForTest
} from './sfx-audio-context.js';

const SFX_SONG_WAVES = ['square', 'triangle', 'sine', 'sawtooth', 'noise'];
const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const SCHEDULE_AHEAD_SEC = 1.5;
const SCHEDULER_INTERVAL_MS = 250;
const ROLL_VIEW_WIDTH = 1000;
const ROLL_VIEW_HEIGHT = 36;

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
      collab: obj.collab === true,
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

// ===== JP-04 フォーク =====
// フォーク曲は足したトラックだけを持ち、e タグ（root / parent）で
// 元の曲を参照する。再生時はチェーンをたどって大元から順に
// トラックを重ねる。nokakoi は重ねた合計の先頭8本まで鳴らす。
export const SFX_SONG_FORK_MAX_LEVELS = 16;
export const SFX_SONG_FORK_MAX_TRACKS = 8;
const SFX_SONG_FORK_FETCH_TIMEOUT_MS = 4000;

function isHex64(value) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value);
}

// イベントのフォーク参照タグを取り出す。parent の e が無ければ
// フォークではないので null。
export function getSfxSongForkTags(event) {
  if (!event || !Array.isArray(event.tags)) return null;
  let rootId = '';
  let parentId = '';
  let address = '';
  const pubkeys = [];
  const relays = [];
  for (const tag of event.tags) {
    if (!Array.isArray(tag)) continue;
    if (tag[0] === 'e' && isHex64(tag[1])) {
      if (tag[3] === 'root' && !rootId) rootId = tag[1].toLowerCase();
      if (tag[3] === 'parent' && !parentId) parentId = tag[1].toLowerCase();
      if (typeof tag[2] === 'string' && tag[2].startsWith('wss://') && !relays.includes(tag[2])) relays.push(tag[2]);
    } else if (tag[0] === 'a' && typeof tag[1] === 'string' && !address) {
      address = tag[1];
      if (typeof tag[2] === 'string' && tag[2].startsWith('wss://') && !relays.includes(tag[2])) relays.push(tag[2]);
    } else if (tag[0] === 'p' && isHex64(tag[1])) {
      const pk = tag[1].toLowerCase();
      if (!pubkeys.includes(pk)) pubkeys.push(pk);
    }
  }
  if (!parentId) return null;
  return { rootId: rootId || parentId, parentId, address, pubkeys, relays };
}

function parseSfxSongRawContent(event) {
  try {
    const obj = JSON.parse((event && event.content) || '');
    return obj && typeof obj === 'object' ? obj : null;
  } catch (e) {
    return null;
  }
}

// bpm は content に書かれたままの値で比べる（JP-04）。数でないものは null。
export function rawSfxSongBpm(event) {
  const obj = parseSfxSongRawContent(event);
  return obj && typeof obj.bpm === 'number' && Number.isFinite(obj.bpm) ? obj.bpm : null;
}

export function rawSfxSongCollab(event) {
  const obj = parseSfxSongRawContent(event);
  return !!(obj && obj.collab === true);
}

// 大元→…→子の順の sanitize 済み曲列を1曲に統合する。
// bpm / loop は大元の値、タイトルは子のもの。トラックは合計8本まで。
export function mergeSfxSongForkSongs(songs) {
  if (!Array.isArray(songs) || !songs.length) return null;
  const root = songs[0];
  const child = songs[songs.length - 1];
  const tracks = [];
  const forkLayers = [];
  for (const song of songs) {
    if (!song || !Array.isArray(song.tracks)) return null;
    const start = tracks.length;
    for (const tr of song.tracks) {
      if (tracks.length >= SFX_SONG_FORK_MAX_TRACKS) break;
      tracks.push(tr);
    }
    if (tracks.length > start) {
      forkLayers.push({ start, count: tracks.length - start, title: song.title || '' });
    }
    if (tracks.length >= SFX_SONG_FORK_MAX_TRACKS) break;
  }
  if (!tracks.length) return null;
  const beats = Math.max(...tracks.map((tr) => tr.steps.reduce((sum, step) => sum + step[1], 0)));
  return {
    version: 1,
    title: child.title || root.title || '',
    bpm: root.bpm,
    loop: root.loop === true,
    collab: root.collab === true,
    tracks,
    forkLayers,
    beats,
    durationSec: beats * 60 / root.bpm
  };
}

// フォークのチェーンを解決する。fetchEventById(id) はイベントか null を
// 返す（署名検証は取得側の前提。アプリでは pool が検証済みのものだけ返す）。
// 戻り値: { status: 'not-fork'|'ok'|'partial'|'invalid', song, missing }
// - ok: 大元まで検証でき、統合した曲を返す
// - partial: 途中の曲が見つからない。見つかった部分を統合し missing=true
// - invalid: 検証できない（循環・bpm不一致・大元collabでない等）。
//   song は null で、呼び出し側はその曲自身を通常再生する
export async function resolveSfxSongFork(childEvent, fetchEventById) {
  const childTags = getSfxSongForkTags(childEvent);
  if (!childTags) return { status: 'not-fork', song: null, missing: false };
  if (typeof fetchEventById !== 'function') return { status: 'invalid', song: null, missing: false };

  const chain = [childEvent]; // 子→…→大元 の順に積む
  const seen = new Set([String(childEvent.id || '').toLowerCase()]);
  let current = childEvent;
  let missing = false;
  let reachedRoot = false;

  while (true) {
    const tags = getSfxSongForkTags(current);
    if (!tags) {
      reachedRoot = true;
      break;
    }
    if (chain.length >= SFX_SONG_FORK_MAX_LEVELS) {
      return { status: 'invalid', song: null, missing: false };
    }
    if (seen.has(tags.parentId)) {
      return { status: 'invalid', song: null, missing: false };
    }
    let parent;
    try {
      parent = await fetchEventById(tags.parentId);
    } catch (e) {
      parent = null;
    }
    if (!parent || String(parent.id || '').toLowerCase() !== tags.parentId) {
      missing = true;
      break;
    }
    seen.add(tags.parentId);
    chain.push(parent);
    current = parent;
  }

  const ordered = chain.slice().reverse(); // 大元→…→子
  const topmost = ordered[0];

  // 見つかった全曲が JP-03 曲として読め、bpm 生値が一致すること
  const songs = [];
  let bpm = null;
  for (const ev of ordered) {
    const info = getSfxSongEventInfo(ev);
    if (!info || !info.song) return { status: 'invalid', song: null, missing: false };
    const rawBpm = rawSfxSongBpm(ev);
    if (rawBpm === null) return { status: 'invalid', song: null, missing: false };
    if (bpm === null) bpm = rawBpm;
    else if (rawBpm !== bpm) return { status: 'invalid', song: null, missing: false };
    songs.push(info.song);
  }

  if (reachedRoot) {
    if (String(topmost.id || '').toLowerCase() !== childTags.rootId) {
      return { status: 'invalid', song: null, missing: false };
    }
    if (!rawSfxSongCollab(topmost)) {
      return { status: 'invalid', song: null, missing: false };
    }
  }

  const merged = mergeSfxSongForkSongs(songs);
  if (!merged) return { status: 'invalid', song: null, missing: false };
  merged.fork = { missing, levels: ordered.length };
  return { status: missing ? 'partial' : 'ok', song: merged, missing };
}

// フォーク重ね聴きのモード。mask はトラックごとの可聴フラグ。
export function buildSfxSongForkModes(song) {
  if (!song || !Array.isArray(song.forkLayers) || song.forkLayers.length < 2) return [];
  const n = song.tracks.length;
  const layers = song.forkLayers;
  const mask = (start, end) => Array.from({ length: n }, (_, i) => i >= start && i < end);
  const last = layers[layers.length - 1];
  return [
    { id: 'all', labelKey: 'sfxSong.forkModeAll', mask: mask(0, n) },
    { id: 'root', labelKey: 'sfxSong.forkModeRoot', mask: mask(0, layers[0].count) },
    { id: 'added', labelKey: 'sfxSong.forkModeAdded', mask: mask(last.start, last.start + last.count) }
  ];
}

function collectSfxSongEventViaSubscribe(state, relays, filter, timeoutMs) {
  return new Promise((resolve) => {
    let found = null;
    let finished = false;
    let sub = null;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        if (sub && typeof sub.close === 'function') sub.close();
      } catch (e) { }
      resolve(found);
    };
    const timer = setTimeout(finish, timeoutMs);
    try {
      sub = state.pool.subscribeMany(relays, [filter], {
        onevent(event) {
          if (event && event.id) {
            found = event;
            finish();
          }
        },
        oneose() {
          finish();
        }
      });
    } catch (e) {
      finish();
    }
  });
}

// アプリのリレー基盤で event id 指定の取得を行う（フォークのチェーン解決用）。
export async function fetchSfxSongEventById(eventId) {
  const state = getAppState();
  if (!state || !state.pool || !isHex64(eventId)) return null;
  const relays = getReadRelays(state.relays);
  if (!relays.length) return null;
  const filter = { ids: [eventId.toLowerCase()] };
  if (typeof state.pool.querySync === 'function') {
    const events = await state.pool.querySync(relays, filter, { maxWait: SFX_SONG_FORK_FETCH_TIMEOUT_MS });
    const hit = (Array.isArray(events) ? events : []).find(
      (ev) => ev && String(ev.id || '').toLowerCase() === eventId.toLowerCase()
    );
    return hit || null;
  }
  if (typeof state.pool.subscribeMany === 'function') {
    return collectSfxSongEventViaSubscribe(state, relays, filter, SFX_SONG_FORK_FETCH_TIMEOUT_MS);
  }
  return null;
}

export function formatSfxSongDuration(durationSec) {
  const total = Math.max(0, Math.round(Number(durationSec) || 0));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes + ':' + String(seconds).padStart(2, '0');
}

export function formatSfxSongElapsed(elapsedSec, totalDurationSec) {
  const total = Math.max(0, Math.round(Number(totalDurationSec) || 0));
  const sec = Math.min(total, Math.floor(Math.max(0, Number(elapsedSec) || 0)));
  const minutes = Math.floor(sec / 60);
  const seconds = sec % 60;
  return minutes + ':' + String(seconds).padStart(2, '0');
}

function formatSfxSongMetaText(song, elapsedSec = null) {
  const total = formatSfxSongDuration(song.durationSec);
  const duration = elapsedSec == null
    ? total
    : formatSfxSongElapsed(elapsedSec, song.durationSec) + ' / ' + total;
  let text = t('sfxSong.meta', {
    bpm: Number.isInteger(song.bpm) ? String(song.bpm) : String(song.bpm),
    duration,
    tracks: song.tracks.length
  });
  if (song.loop) text += ' · ' + t('sfxSong.loop');
  if (song.fork) text += ' · ' + t(song.fork.missing ? 'sfxSong.forkMissing' : 'sfxSong.fork');
  return text;
}

function resolvePlayAriaLabel(playing, title) {
  const key = playing ? 'sfxSong.stopLabel' : 'sfxSong.playLabel';
  if (title) {
    const translated = t(key, { title });
    if (translated && translated !== key) return translated;
  }
  return t(playing ? 'sfxSong.stop' : 'sfxSong.play');
}

function roundSvg(value) {
  return Math.round(value * 10) / 10;
}

function freqToMidi(freq) {
  return 69 + 12 * Math.log2(freq / 440);
}

function renderSfxSongRollHtml(song, mutedTracks) {
  if (!song || !Array.isArray(song.tracks) || !song.tracks.length || !(song.beats > 0)) {
    return '';
  }
  const totalBeats = Math.max(song.beats, 0.01);
  let hasPitch = false;
  let minMidi = 84;
  let maxMidi = 48;
  let hasNoise = false;

  for (const tr of song.tracks) {
    if (tr.wave === 'noise') {
      if (tr.steps.some((step) => step[0] > 0)) hasNoise = true;
      continue;
    }
    for (const step of tr.steps) {
      if (step[0] > 0) {
        const m = Math.round(freqToMidi(step[0]));
        if (!hasPitch) {
          minMidi = m;
          maxMidi = m;
          hasPitch = true;
        } else {
          if (m < minMidi) minMidi = m;
          if (m > maxMidi) maxMidi = m;
        }
      }
    }
  }

  if (!hasPitch) {
    minMidi = 54;
    maxMidi = 78;
  } else {
    minMidi -= 1;
    maxMidi += 1;
  }
  if (maxMidi - minMidi < 12) {
    const mid = Math.round((minMidi + maxMidi) / 2);
    minMidi = mid - 6;
    maxMidi = mid + 6;
  }

  let drumH = 0;
  let pitchTop = 2.5;
  let pitchH = 31;
  if (hasNoise && hasPitch) {
    drumH = 8;
    pitchTop = 2;
    pitchH = 23;
  } else if (hasNoise && !hasPitch) {
    drumH = ROLL_VIEW_HEIGHT;
    pitchTop = 0;
    pitchH = 0;
  }

  const gridSegs = [];
  const barStep = totalBeats > 128 ? 16 : (totalBeats > 64 ? 8 : 4);
  for (let bb = barStep; bb < totalBeats; bb += barStep) {
    const gx = roundSvg((bb / totalBeats) * ROLL_VIEW_WIDTH);
    gridSegs.push('M' + gx + ' 0V' + ROLL_VIEW_HEIGHT);
  }
  if (hasNoise && hasPitch) {
    gridSegs.push('M0 27.5H' + ROLL_VIEW_WIDTH);
  }
  const gridPath = gridSegs.length
    ? '<path class="sfx-song-roll-grid" d="' + gridSegs.join('') + '"/>'
    : '';

  const trackPaths = [];
  const pitchSpan = Math.max(maxMidi - minMidi, 1);
  for (let ti = song.tracks.length - 1; ti >= 0; ti--) {
    const tr = song.tracks[ti];
    const segs = [];
    const seen = tr.steps.length > 512 ? new Set() : null;
    let beat = 0;
    for (const [freq, dur] of tr.steps) {
      if (freq > 0) {
        const x = (beat / totalBeats) * ROLL_VIEW_WIDTH;
        const rawW = (dur / totalBeats) * ROLL_VIEW_WIDTH;
        const gap = Math.min(2, rawW * 0.16);
        const w = Math.min(Math.max(1.5, rawW - gap), Math.max(0.5, ROLL_VIEW_WIDTH - x));
        let nh;
        let ny;
        if (tr.wave === 'noise') {
          nh = hasPitch ? (dur >= 0.25 ? 4.5 : 2.5) : (dur >= 0.25 ? 12 : 6);
          ny = hasPitch
            ? (ROLL_VIEW_HEIGHT - drumH) + (drumH - nh) / 2
            : (ROLL_VIEW_HEIGHT - nh) / 2;
        } else {
          const midi = Math.round(freqToMidi(freq));
          const ratio = Math.min(Math.max((midi - minMidi) / pitchSpan, 0), 1);
          nh = ti === 0 ? 3.2 : 2.4;
          ny = pitchTop + (1 - ratio) * Math.max(pitchH - nh, 0);
        }
        let skip = false;
        if (seen) {
          const key = Math.round(x * 0.5) * 64 + Math.round(ny);
          if (seen.has(key)) skip = true;
          else seen.add(key);
        }
        if (!skip) {
          segs.push('M' + roundSvg(x) + ' ' + roundSvg(ny) + 'h' + roundSvg(w) + 'v' + roundSvg(nh) + 'h' + roundSvg(-w) + 'Z');
        }
      }
      beat += dur;
    }
    if (segs.length) {
      const mutedCls = mutedTracks && mutedTracks.has(ti) ? ' is-muted' : '';
      trackPaths.push('<path class="sfx-song-roll-note sfx-song-roll-tr' + (ti % 4) + mutedCls + '" d="' + segs.join('') + '"/>');
    }
  }

  return '<div class="sfx-song-roll" aria-hidden="true">' +
    '<svg class="sfx-song-roll-svg" viewBox="0 0 ' + ROLL_VIEW_WIDTH + ' ' + ROLL_VIEW_HEIGHT + '" preserveAspectRatio="none">' +
    gridPath +
    trackPaths.join('') +
    '<line class="sfx-song-roll-playhead" x1="0" y1="0" x2="0" y2="' + ROLL_VIEW_HEIGHT + '" vector-effect="non-scaling-stroke"/>' +
    '</svg></div>';
}

export function renderSfxSongBodyHtml(event, options = {}) {
  const info = getSfxSongEventInfo(event);
  if (!info) return '';
  const song = info.song;
  const title = info.title || t('sfxSong.untitled');
  const titleHtml = (options && options.includeTitleIcon ? '🎵 ' : '') + replaceBadgeEmoji(escapeHtml(title));
  let metaHtml;
  if (song) {
    metaHtml = escapeHtml(formatSfxSongMetaText(song, null));
    if (getSfxSongForkTags(event)) metaHtml += ' · ' + escapeHtml(t('sfxSong.fork'));
  } else {
    metaHtml = escapeHtml(t(info.withdrawn ? 'sfxSong.withdrawn' : 'sfxSong.unavailable'));
  }
  const playLabel = escapeHtml(t('sfxSong.play'));
  const playAria = escapeHtml(resolvePlayAriaLabel(false, title));
  const rollHtml = song ? renderSfxSongRollHtml(song) : '';
  const galleryLinkHtml = (options && options.includeGalleryLink && song && !info.withdrawn)
    ? renderSfxGalleryLinkHtml(event, { info, title })
    : '';
  const bodyClass = galleryLinkHtml ? 'sfx-song-body has-gallery-link' : 'sfx-song-body';
  return '<div class="' + bodyClass + '">' +
    '<button type="button" class="sfx-song-play" aria-label="' + playAria + '" title="' + playLabel + '" data-sfx-song-title="' + escapeHtml(title) + '" data-sfx-song-event-id="' + escapeHtml(event && event.id ? event.id : '') + '" aria-pressed="false"' + (song ? '' : ' disabled') + '>▶</button>' +
    '<div class="sfx-song-info">' +
    '<div class="sfx-song-title">' + titleHtml + '</div>' +
    '<div class="sfx-song-meta">' + metaHtml + '</div>' +
    '</div>' +
    galleryLinkHtml +
    (song && getSfxSongForkTags(event) ? '<div class="sfx-song-fork-modes" hidden></div>' : '') +
    rollHtml +
    '</div>';
}

let _noiseBuffer = null;
let _noiseBufferCtx = null;
let _currentPlayback = null;

onSharedAudioContextReset(() => {
  stopSfxSongPlayback();
  _noiseBuffer = null;
  _noiseBufferCtx = null;
});

function getNoiseBuffer(ctx) {
  if (!_noiseBuffer || _noiseBufferCtx !== ctx) {
    _noiseBuffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const data = _noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    _noiseBufferCtx = ctx;
  }
  return _noiseBuffer;
}

function setPlayButtonState(button, playing, titleOverride = '') {
  if (!button) return;
  const title = titleOverride || (button.dataset && button.dataset.sfxSongTitle) || '';
  const label = t(playing ? 'sfxSong.stop' : 'sfxSong.play');
  const ariaLabel = resolvePlayAriaLabel(playing, title);
  button.textContent = playing ? '⏹' : '▶';
  button.setAttribute('aria-label', ariaLabel);
  button.setAttribute('title', label);
  button.setAttribute('aria-pressed', playing ? 'true' : 'false');
  button.classList.toggle('playing', playing);
}

function setRollPlayhead(rollEl, playheadEl, playing, x = 0) {
  if (rollEl && rollEl.classList) {
    rollEl.classList.toggle('playing', playing);
  }
  if (playheadEl && typeof playheadEl.setAttribute === 'function') {
    const val = String(roundSvg(x));
    playheadEl.setAttribute('x1', val);
    playheadEl.setAttribute('x2', val);
  }
}

function computeRollPlayheadX(state) {
  const elapsed = state.ctx.currentTime - state.playStart;
  if (!(elapsed > 0)) return 0;
  const progress = state.song.loop
    ? ((elapsed % state.durationSec) / state.durationSec)
    : Math.min(elapsed / state.durationSec, 1);
  return roundSvg(progress * ROLL_VIEW_WIDTH);
}

function computeElapsedSec(state) {
  const elapsed = state.ctx.currentTime - state.playStart;
  if (!(elapsed > 0)) return 0;
  return state.song.loop
    ? (elapsed % state.durationSec)
    : Math.min(elapsed, state.durationSec);
}

function updateMetaElapsed(state, elapsedSec) {
  if (!state.metaEl || !state.song) return;
  const nextText = formatSfxSongMetaText(state.song, elapsedSec);
  if (nextText !== state.lastMetaText) {
    state.lastMetaText = nextText;
    state.metaEl.textContent = nextText;
  }
}

function scheduleRollFrame(state) {
  if ((!state.rollEl || !state.playheadEl) && !state.metaEl) return;
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
  const tick = () => {
    if (_currentPlayback !== state) return;
    if ((state.rollEl && !state.rollEl.isConnected) || (!state.rollEl && state.metaEl && !state.metaEl.isConnected)) return;
    if (state.rollEl && state.playheadEl) {
      setRollPlayhead(state.rollEl, state.playheadEl, true, computeRollPlayheadX(state));
    }
    updateMetaElapsed(state, computeElapsedSec(state));
    state.rafId = window.requestAnimationFrame(tick);
  };
  state.rafId = window.requestAnimationFrame(tick);
}

export function stopSfxSongPlayback() {
  const state = _currentPlayback;
  if (!state) return false;
  _currentPlayback = null;
  if (state.timer) clearTimeout(state.timer);
  if (state.fadeTimer) {
    clearTimeout(state.fadeTimer);
    state.fadeTimer = null;
  }
  if (state.rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(state.rafId);
  }
  state.rafId = null;
  for (const node of state.nodes) {
    try { node.stop(); } catch (e) { }
    try { node.disconnect(); } catch (e) { }
  }
  state.nodes.clear();
  if (state.trackGains) {
    for (const g of state.trackGains) { try { g.disconnect(); } catch (e) { } }
    state.trackGains = null;
  }
  if (state.masterGain) {
    try { state.masterGain.disconnect(); } catch (e) { }
    state.masterGain = null;
  }
  setPlayButtonState(state.button, false, state.title);
  setRollPlayhead(state.rollEl, state.playheadEl, false, 0);
  if (state.metaEl && state.song) {
    state.metaEl.textContent = formatSfxSongMetaText(state.song, null);
    state.lastMetaText = '';
  }
  return true;
}

// このボタンで始めた再生が今も鳴っているか（うろずもうBGMのように、
// 止める側が自分の再生だけを止めたいときの判定）
export function isSfxSongPlaybackWithButton(button) {
  return !!(_currentPlayback && button && _currentPlayback.button === button);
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
  song.tracks.forEach((track, trackIndex) => {
    let beat = 0;
    for (const [freq, beats] of track.steps) {
      if (freq > 0) {
        notes.push({
          startSec: beat * beatSec,
          durationSec: beats * beatSec,
          freq,
          wave: track.wave,
          volume: Math.min(track.volume, 0.3),
          trackIndex
        });
      }
      beat += beats;
    }
  });
  notes.sort((a, b) => a.startSec - b.startSec);
  return notes;
}

function trackGainOf(state, note) {
  if (!state.trackGains || typeof note.trackIndex !== 'number') return null;
  return state.trackGains[note.trackIndex] || null;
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
  gain.connect(trackGainOf(state, note) || state.masterGain || ctx.destination);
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
  gain.connect(trackGainOf(state, note) || state.masterGain || ctx.destination);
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
    const onEnded = state.onEnded;
    stopSfxSongPlayback();
    // 自然終了のときだけ通知する（停止・フェードでは呼ばない）
    if (typeof onEnded === 'function') {
      try { onEnded(); } catch (e) { }
    }
    return;
  }
  updateMetaElapsed(state, computeElapsedSec(state));
  state.timer = setTimeout(() => schedulePlayback(state), SCHEDULER_INTERVAL_MS);
}

export function startSfxSongPlayback(song, button, options = {}) {
  if (!song || !button) return false;
  stopSfxSongPlayback();
  const ctx = getSharedAudioContext({ create: true });
  if (!ctx) return false;
  resumeSharedAudioContext(ctx);

  const cardBody = typeof button.closest === 'function' ? button.closest('.sfx-song-body') : null;
  const metaEl = cardBody ? cardBody.querySelector('.sfx-song-meta') : null;
  const rollEl = cardBody ? cardBody.querySelector('.sfx-song-roll') : null;
  const playheadEl = rollEl ? rollEl.querySelector('.sfx-song-roll-playhead') : null;
  const title = (button.dataset && button.dataset.sfxSongTitle) || (song && song.title) || '';
  const startAt = ctx.currentTime + 0.05;

  // マスターゲイン経由にして、フェードアウトできるようにする
  let masterGain = null;
  const volume = options && typeof options.volume === 'number'
    ? Math.min(1, Math.max(0, options.volume)) : 1;
  try {
    masterGain = ctx.createGain();
    masterGain.gain.value = volume;
    masterGain.gain.setValueAtTime(volume, ctx.currentTime);
    masterGain.connect(ctx.destination);
  } catch (e) { }

  // フォーク曲はトラック別ゲインで重ね聴きモードを再生中に切り替える
  let trackGains = null;
  if (Array.isArray(song.forkLayers) && song.forkLayers.length >= 2 && masterGain) {
    try {
      trackGains = song.tracks.map(() => {
        const g = ctx.createGain();
        g.gain.value = 1;
        g.connect(masterGain);
        return g;
      });
    } catch (e) { trackGains = null; }
  }

  const state = {
    song,
    button,
    trackGains,
    forkMode: (options && options.forkMode) || 'all',
    eventId: (options && options.eventId) || (button.dataset && button.dataset.sfxSongEventId) || null,
    title,
    ctx,
    masterGain,
    volume,
    fadeTimer: null,
    onEnded: options && typeof options.onEnded === 'function' ? options.onEnded : null,
    notes: flattenSongNotes(song),
    durationSec: Math.max(song.durationSec || 0, 0.01),
    playStart: startAt,
    cycleStart: startAt,
    index: 0,
    nodes: new Set(),
    timer: null,
    metaEl,
    lastMetaText: '',
    rollEl,
    playheadEl,
    rafId: null
  };
  _currentPlayback = state;
  applyForkModeGains(state);
  setPlayButtonState(button, true, title);
  updateMetaElapsed(state, 0);
  setRollPlayhead(rollEl, playheadEl, true, 0);
  scheduleRollFrame(state);
  schedulePlayback(state);
  return _currentPlayback === state;
}

function applyForkModeGains(state) {
  if (!state.trackGains) return;
  const modes = buildSfxSongForkModes(state.song);
  const mode = modes.find((m) => m.id === state.forkMode) || modes.find((m) => m.id === 'all');
  if (!mode) return;
  const now = state.ctx.currentTime;
  state.trackGains.forEach((g, i) => {
    try {
      if (typeof g.gain.cancelScheduledValues === 'function') g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.linearRampToValueAtTime(mode.mask[i] ? 1 : 0.0001, now + 0.03);
    } catch (e) { }
  });
}

// 再生中のフォーク曲の重ね聴きモードを切り替える（再生位置は保つ）
export function setSfxSongForkMode(modeId) {
  const state = _currentPlayback;
  if (!state || !state.trackGains) return false;
  state.forkMode = modeId;
  applyForkModeGains(state);
  return true;
}

export function toggleSfxSongPlayback(song, button) {
  if (!song || !button) return false;
  if (_currentPlayback && _currentPlayback.button === button) {
    stopSfxSongPlayback();
    return false;
  }
  return startSfxSongPlayback(song, button);
}

// マスターゲインを絞ってから止める。onEnded は呼ばない（自然終了ではないため）
export function fadeOutSfxSongPlayback(fadeMs = 2000) {
  const state = _currentPlayback;
  if (!state) return false;
  state.onEnded = null;
  if (state.fadeTimer) {
    clearTimeout(state.fadeTimer);
    state.fadeTimer = null;
  }
  const ms = Math.max(0, Number(fadeMs) || 0);
  if (ms === 0 || !state.masterGain) {
    stopSfxSongPlayback();
    return true;
  }
  try {
    const param = state.masterGain.gain;
    const now = state.ctx.currentTime;
    if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(now);
    const startVol = typeof param.value === 'number' ? param.value : (typeof state.volume === 'number' ? state.volume : 1);
    param.setValueAtTime(startVol, now);
    param.linearRampToValueAtTime(0.0001, now + ms / 1000);
  } catch (e) { }
  state.fadeTimer = setTimeout(() => {
    state.fadeTimer = null;
    if (_currentPlayback === state) stopSfxSongPlayback();
  }, ms);
  return true;
}

// 再生中の曲のマスターゲインだけを即時変更する（ボタン一致時・フェード中は触らない）
export function setSfxSongPlaybackVolume(button, volume) {
  const state = _currentPlayback;
  if (!state || !button || state.button !== button) return false;
  if (typeof volume !== 'number' || !Number.isFinite(volume)) return false;
  const vol = Math.min(1, Math.max(0, volume));
  state.volume = vol;
  if (state.fadeTimer || !state.masterGain) return true;
  try {
    const param = state.masterGain.gain;
    const now = state.ctx.currentTime;
    if (typeof param.cancelScheduledValues === 'function') param.cancelScheduledValues(now);
    param.setValueAtTime(vol, now);
    param.value = vol;
  } catch (e) { }
  return true;
}

// フォーク解決結果と重ね聴きモードをイベントごとに覚えて、
// フィード再描画後もボタンとロール表示を引き継ぐ
const _forkCardCache = new Map(); // eventId -> { song, mode }

function mutedTracksForMode(song, modeId) {
  const modes = buildSfxSongForkModes(song);
  const mode = modes.find((m) => m.id === modeId) || modes.find((m) => m.id === 'all');
  if (!mode) return null;
  const muted = new Set();
  mode.mask.forEach((audible, i) => { if (!audible) muted.add(i); });
  return muted;
}

// 同じイベントのカードが複数（タイムラインと詳細モーダル等）ある場合に、
// 現在つながっているカード側のボタンと本文を取り直す
function currentForkCard(event) {
  if (typeof document === 'undefined' || !event || !event.id) return null;
  const button = document.querySelector('.sfx-song-play[data-sfx-song-event-id="' + event.id + '"]');
  if (!button) return null;
  const body = typeof button.closest === 'function' ? button.closest('.sfx-song-body') : null;
  return { button, body };
}

// 同じイベントの他カードへモード表示（ボタンの on とロールの薄表示）をそろえる
function syncForkModeUi(event, song, modeId, exceptBody) {
  if (typeof document === 'undefined' || !event || !event.id) return;
  document.querySelectorAll('.sfx-song-play[data-sfx-song-event-id="' + event.id + '"]').forEach((btn) => {
    const body = typeof btn.closest === 'function' ? btn.closest('.sfx-song-body') : null;
    if (!body || body === exceptBody) return;
    const holder = body.querySelector('.sfx-song-fork-modes');
    if (holder && !holder.hidden && holder.querySelector('.sfx-song-fork-mode')) {
      const modes = buildSfxSongForkModes(song);
      holder.querySelectorAll('.sfx-song-fork-mode').forEach((el, i) => {
        const on = modes[i] && modes[i].id === modeId;
        el.classList.toggle('on', !!on);
        el.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    } else {
      renderForkModeButtons(body, event, song, modeId);
    }
    swapForkRoll(body, song, modeId);
  });
}

function renderForkModeButtons(cardBody, event, song, modeId) {
  const holder = cardBody ? cardBody.querySelector('.sfx-song-fork-modes') : null;
  if (!holder) return;
  const modes = buildSfxSongForkModes(song);
  if (!modes.length) { holder.hidden = true; holder.innerHTML = ''; return; }
  holder.hidden = false;
  holder.innerHTML = '';
  for (const mode of modes) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sfx-song-fork-mode' + (mode.id === modeId ? ' on' : '');
    b.setAttribute('aria-pressed', mode.id === modeId ? 'true' : 'false');
    b.textContent = t(mode.labelKey);
    b.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const cached = _forkCardCache.get(event.id);
      if (cached) cached.mode = mode.id;
      holder.querySelectorAll('.sfx-song-fork-mode').forEach((el) => {
        const on = el === b;
        el.classList.toggle('on', on);
        el.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      swapForkRoll(cardBody, song, mode.id);
      syncForkModeUi(event, song, mode.id, cardBody);
      if (_currentPlayback && _currentPlayback.eventId === event.id) {
        setSfxSongForkMode(mode.id);
      }
    });
    holder.appendChild(b);
  }
}

function swapForkRoll(cardBody, song, modeId) {
  if (!cardBody) return;
  const rollEl = cardBody.querySelector('.sfx-song-roll');
  if (!rollEl) return;
  const html = renderSfxSongRollHtml(song, mutedTracksForMode(song, modeId));
  if (!html) return;
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  const next = tpl.content.firstElementChild;
  if (!next) return;
  rollEl.replaceWith(next);
  // 再生中ならプレイヘッド参照を新しいロールへ付け替える
  if (_currentPlayback && _currentPlayback.rollEl === rollEl) {
    _currentPlayback.rollEl = next;
    _currentPlayback.playheadEl = next.querySelector('.sfx-song-roll-playhead');
    setRollPlayhead(next, _currentPlayback.playheadEl, true, computeElapsedSec(_currentPlayback));
  }
}

export function bindSfxSongCard(root, event) {
  if (!root || typeof root.querySelector !== 'function') return false;
  const info = getSfxSongEventInfo(event);
  const button = root.querySelector('.sfx-song-play');
  if (!info || !info.song || !button || button.disabled) return false;
  // A feed re-render may have replaced the button while this song plays;
  // adopt the new button so its label and stop-on-click stay correct.
  if (_currentPlayback && _currentPlayback.eventId && event && _currentPlayback.eventId === event.id) {
    _currentPlayback.button = button;
    setPlayButtonState(button, true, _currentPlayback.title);
  }
  if (button.dataset.sfxSongBound === '1') return true;
  button.dataset.sfxSongBound = '1';
  const forkTags = getSfxSongForkTags(event);
  const cardBody = typeof button.closest === 'function' ? button.closest('.sfx-song-body') : null;
  let resolvedSong = null; // フォーク解決済みの再生用曲（null は未解決）
  let forkMode = 'all';
  if (forkTags && event && event.id && _forkCardCache.has(event.id)) {
    const cached = _forkCardCache.get(event.id);
    resolvedSong = cached.song;
    forkMode = cached.mode || 'all';
    renderForkModeButtons(cardBody, event, resolvedSong, forkMode);
    swapForkRoll(cardBody, resolvedSong, forkMode);
  }
  let resolving = false;
  button.addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (_currentPlayback && _currentPlayback.button === button) {
      stopSfxSongPlayback();
      return;
    }
    if (!forkTags) {
      toggleSfxSongPlayback(info.song, button);
      return;
    }
    // 別のカード（再描画後の新しいボタン等）が先に解決していたら、
    // その結果を再利用して二重の解決（リレー取得）を避ける
    if (!resolvedSong && event && event.id && _forkCardCache.has(event.id)) {
      resolvedSong = _forkCardCache.get(event.id).song;
    }
    if (resolvedSong) {
      if (_currentPlayback && _currentPlayback.button === button) { stopSfxSongPlayback(); return; }
      const cachedMode = event && event.id && _forkCardCache.has(event.id)
        ? _forkCardCache.get(event.id).mode : forkMode;
      startSfxSongPlayback(resolvedSong, button, { eventId: event && event.id, forkMode: cachedMode });
      return;
    }
    if (resolving) return;
    resolving = true;
    const prevText = button.textContent;
    button.textContent = '⏳';
    button.disabled = true;
    try {
      const result = await resolveSfxSongFork(event, fetchSfxSongEventById);
      resolvedSong = (result.status === 'ok' || result.status === 'partial') && result.song
        ? result.song
        : info.song;
      if (event && event.id && resolvedSong !== info.song) {
        _forkCardCache.set(event.id, { song: resolvedSong, mode: forkMode });
      }
    } catch (err) {
      resolvedSong = info.song;
    } finally {
      resolving = false;
      button.disabled = false;
      if (!_currentPlayback || _currentPlayback.button !== button) button.textContent = prevText;
    }
    // 解決中に再描画されていたら、モードボタンとロールは現在のカードへ出す
    // （古いカード本文へ出すと、再生中のカードに切替ボタンが出ない）
    let playButton = button;
    let playBody = cardBody;
    if (button.isConnected === false) {
      const current = currentForkCard(event);
      if (!current) return;
      playButton = current.button;
      playBody = current.body;
    }
    if (event && event.id && resolvedSong !== info.song) {
      renderForkModeButtons(playBody, event, resolvedSong, forkMode);
      swapForkRoll(playBody, resolvedSong, forkMode);
      syncForkModeUi(event, resolvedSong, forkMode, playBody);
    }
    startSfxSongPlayback(resolvedSong, playButton, { eventId: event && event.id, forkMode });
  });
  return true;
}

export function _resetSfxSongForTest() {
  stopSfxSongPlayback();
  _forkCardCache.clear();
  _noiseBuffer = null;
  _noiseBufferCtx = null;
  _resetSharedAudioContextForTest();
}
