/**
 * nokakoi-sfx-card.js
 * Standalone, zero-dependency Web Component & ES module for
 * validating, rendering, and playing Nostr sfx-song / sfx-pack (kind:30078) cards.
 * Network access happens only to resolve JP-04 fork chains (fetching ancestor
 * songs by event id); ordinary songs and packs never touch the network.
 *
 * Copyright (c) 2026 betonetojp
 * SPDX-License-Identifier: MIT
 */

const SFX_SONG_WAVES = ['square', 'triangle', 'sine', 'sawtooth', 'noise'];
const SFX_PACK_WAVES = ['square', 'triangle', 'sine', 'sawtooth'];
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
const NOTE_OFFSETS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

const ROLL_VIEW_WIDTH = 1000;
const ROLL_VIEW_HEIGHT = 36;
const SCHEDULE_AHEAD_SEC = 1.5;
const SCHEDULER_INTERVAL_MS = 250;
const MIN_AUDITION_HIGHLIGHT_MS = 180;

const RESUME_STUCK_MS = 400;
const LIVENESS_PROBE_MS = 250;
const INTERRUPTED_LIVENESS_MS = 300;
const POST_HIDE_QUICK_CHECK_MS = 80;
const RECREATE_COOLDOWN_MS = 1500;
const VERTICAL_SCROLL_THRESHOLD_PX = 12;
const DEFAULT_GALLERY_BASE_URL = 'https://nokakoi.com/docs/sfx/gallery/';

const DEFAULT_LABELS = {
  ja: {
    untitled: '無題の曲',
    unnamed: '名称未設定',
    play: '曲を再生',
    stop: '曲を停止',
    playLabel: '{title} を再生',
    stopLabel: '{title} を停止',
    loop: '全体ループ',
    fork: 'フォーク',
    forkMissing: 'フォーク（欠けあり）',
    unavailable: '再生できません',
    packUnavailable: '試聴できません',
    withdrawn: '取り下げられています',
    apply: 'このパックを適用',
    applied: '適用中',
    preview: '試聴',
    by: 'by',
    gallery: '↗',
    galleryTitle: 'nokakoi SFX ギャラリーで開く',
    galleryLabel: '{title} を nokakoi SFX ギャラリーで開く',
    songMeta: '{bpm} BPM · {duration} · {tracks}トラック',
    packMeta: '{count}音 · {wave}',
    soundLabels: {
      tab: 'タブ切替',
      select: '投稿の選択',
      selectDown: '選択・下',
      selectUp: '選択・上',
      toggle: 'トグル',
      press: '投稿ボタン',
      publish: '投稿の成功',
      react: 'リアクション送信',
      zap: 'Zap 送信',
      notify: '自分宛ての通知',
      error: 'エラー'
    }
  },
  en: {
    untitled: 'Untitled Song',
    unnamed: 'Untitled',
    play: 'Play song',
    stop: 'Stop song',
    playLabel: 'Play {title}',
    stopLabel: 'Stop {title}',
    loop: 'Loop all',
    fork: 'Fork',
    forkMissing: 'Fork (incomplete)',
    unavailable: 'Cannot play',
    packUnavailable: 'Cannot preview',
    withdrawn: 'Withdrawn',
    apply: 'Apply this pack',
    applied: 'Applied',
    preview: 'Preview',
    by: 'by',
    gallery: '↗',
    galleryTitle: 'Open in nokakoi SFX Gallery',
    galleryLabel: 'Open {title} in nokakoi SFX Gallery',
    songMeta: '{bpm} BPM · {duration} · {tracks} tracks',
    packMeta: '{count} sounds · {wave}',
    soundLabels: {
      tab: 'Tab switch',
      select: 'Post selection',
      selectDown: 'Selection down',
      selectUp: 'Selection up',
      toggle: 'Toggle',
      press: 'Post button',
      publish: 'Post success',
      react: 'Reaction sent',
      zap: 'Zap sent',
      notify: 'Notifications for you',
      error: 'Error'
    }
  }
};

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

function truncateAuthorName(value, maxWidth = 20) {
  const s = String(value || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  let units = [];
  if (typeof Intl !== 'undefined' && Intl.Segmenter) {
    try {
      const seg = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
      units = Array.from(seg.segment(s), (item) => item.segment);
    } catch {
      units = [];
    }
  }
  if (!units.length) units = Array.from(s);
  let out = '';
  let w = 0;
  for (const u of units) {
    const cw = (u.length === 1 && u.charCodeAt(0) <= 0x7f) ? 1 : 2;
    if (w + cw > maxWidth) return out + '…';
    out += u;
    w += cw;
  }
  return s;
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

function orderedSoundNames(pack) {
  if (!pack || !pack.sounds) return [];
  const names = Object.keys(pack.sounds);
  const known = KNOWN_SOUND_ORDER.filter((name) => names.includes(name));
  const custom = names.filter((name) => !KNOWN_SOUND_ORDER.includes(name)).sort();
  return [...known, ...custom];
}

function findDTagValue(event) {
  if (!event || !Array.isArray(event.tags)) return '';
  const dTag = event.tags.find((tag) => Array.isArray(tag) && tag[0] === 'd' && typeof tag[1] === 'string');
  return dTag ? dTag[1] : '';
}

function roundSvg(value) {
  return Math.round(value * 10) / 10;
}

function freqToMidi(freq) {
  return 69 + 12 * Math.log2(freq / 440);
}

function formatTemplate(template, params) {
  let out = String(template || '');
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) {
      out = out.replaceAll('{' + k + '}', String(v));
    }
  }
  return out;
}

function normalizeSafeHref(href) {
  if (typeof href !== 'string') return '';
  const trimmed = href.trim();
  if (!trimmed || trimmed.startsWith('//')) return '';
  if (/^(https?:\/\/|\.\/|\.\.\/|\/(?!\/))/i.test(trimmed)) return trimmed;
  return '';
}

/**
 * Validate and normalize an sfx-song payload (content object or full Nostr event).
 */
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
  } catch (_e) {
    return null;
  }
}

/**
 * Validate and normalize an sfx-pack payload (content object or full Nostr event).
 */
export function sanitizeSfxPack(input) {
  try {
    let obj = input;
    if (obj && typeof obj === 'object' && typeof obj.content === 'string' && !obj.sounds) {
      obj = JSON.parse(obj.content);
    }
    if (!obj || typeof obj !== 'object') return null;
    const wave = SFX_PACK_WAVES.includes(obj.wave) ? obj.wave : 'square';
    let volume = (typeof obj.volume === 'number' && Number.isFinite(obj.volume)) ? obj.volume : 0.06;
    volume = Math.min(Math.max(volume, 0.01), 0.3);
    const title = sanitizeTitle(obj.title);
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
  } catch (_e) {
    return null;
  }
}

/**
 * Inspect a Nostr event for sfx-song (kind:30078, d=sfx-song/<name>).
 */
export function getSfxSongEventInfo(event) {
  if (!event || Number(event.kind) !== 30078 || !Array.isArray(event.tags)) return null;
  const identifier = findDTagValue(event);
  if (!identifier.startsWith('sfx-song/')) return null;
  const name = identifier.slice('sfx-song/'.length).trim();
  if (!name) return null;

  let parsed = null;
  try {
    parsed = JSON.parse(event.content || '');
  } catch (_e) { }
  const song = parsed ? sanitizeSfxSong(parsed) : null;
  const withdrawn = !!(parsed && Array.isArray(parsed.tracks) && parsed.tracks.length === 0);
  const title = (song && song.title) || sanitizeTitle(parsed && parsed.title) || name;
  return { type: 'song', name, title, song, withdrawn };
}

/**
 * Inspect a Nostr event for sfx-pack (kind:30078, d=sfx-pack/<name>).
 */
export function getSfxPackEventInfo(event) {
  if (!event || Number(event.kind) !== 30078 || !Array.isArray(event.tags)) return null;
  const identifier = findDTagValue(event);
  if (!identifier.startsWith('sfx-pack/')) return null;
  const name = identifier.slice('sfx-pack/'.length).trim();
  if (!name) return null;

  let parsed = null;
  try {
    parsed = JSON.parse(event.content || '');
  } catch (_e) { }
  const pack = parsed ? sanitizeSfxPack(parsed) : null;
  const withdrawn = !!(
    parsed &&
    parsed.sounds &&
    typeof parsed.sounds === 'object' &&
    !Array.isArray(parsed.sounds) &&
    Object.keys(parsed.sounds).length === 0
  );
  const title = (pack && pack.title) || sanitizeTitle(parsed && parsed.title) || name;
  return {
    type: 'pack',
    name,
    title,
    pack,
    withdrawn,
    soundNames: orderedSoundNames(pack)
  };
}

/**
 * Return 'song', 'pack', or null for a Nostr event.
 */
export function isSfxEvent(event) {
  if (getSfxSongEventInfo(event)) return 'song';
  if (getSfxPackEventInfo(event)) return 'pack';
  return null;
}

/**
 * Return parsed info for either an sfx-song or sfx-pack Nostr event, or null.
 */
export function getSfxEventInfo(event) {
  return getSfxSongEventInfo(event) || getSfxPackEventInfo(event);
}

// ===== JP-04 forks =====
// A fork song carries only its added tracks and references the original
// by e tags (root / parent). Playback resolves the chain and layers the
// tracks from the root down; nokakoi sounds at most 8 layered tracks.
export const SFX_SONG_FORK_MAX_LEVELS = 16;
export const SFX_SONG_FORK_MAX_TRACKS = 8;
export const SFX_SONG_FORK_DEFAULT_RELAYS = [
  'wss://relay-jp.nostr.wirednet.jp',
  'wss://yabu.me',
  'wss://relay.coinos.io',
  'wss://relay.primal.net'
];

function isHex64(value) {
  return typeof value === 'string' && /^[0-9a-f]{64}$/i.test(value);
}

/**
 * Extract JP-04 fork reference tags from an event, or null when the
 * event has no parent e tag (not a fork).
 */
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
  } catch (_e) {
    return null;
  }
}

// Fork bpm comparison uses the raw written values (JP-04).
function rawSfxSongBpm(event) {
  const obj = parseSfxSongRawContent(event);
  return obj && typeof obj.bpm === 'number' && Number.isFinite(obj.bpm) ? obj.bpm : null;
}

function rawSfxSongCollab(event) {
  const obj = parseSfxSongRawContent(event);
  return !!(obj && obj.collab === true);
}

/**
 * Merge sanitized songs ordered root..child into one playable song:
 * tracks layered in order (at most 8), bpm/loop from the root,
 * title from the child.
 */
export function mergeSfxSongForkSongs(songs) {
  if (!Array.isArray(songs) || !songs.length) return null;
  const root = songs[0];
  const child = songs[songs.length - 1];
  const tracks = [];
  for (const song of songs) {
    if (!song || !Array.isArray(song.tracks)) return null;
    for (const tr of song.tracks) {
      if (tracks.length >= SFX_SONG_FORK_MAX_TRACKS) break;
      tracks.push(tr);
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
    beats,
    durationSec: beats * 60 / root.bpm
  };
}

/**
 * Resolve a JP-04 fork chain. fetchEventById(id) returns an event or
 * null (signature verification is the fetcher's job; the built-in
 * fetcher verifies the event id hash). Returns
 * { status: 'not-fork'|'ok'|'partial'|'invalid', song, missing }.
 * 'partial' plays the found layers with missing=true; 'invalid' means
 * the caller should play the song itself as an ordinary song.
 */
export async function resolveSfxSongFork(childEvent, fetchEventById) {
  const childTags = getSfxSongForkTags(childEvent);
  if (!childTags) return { status: 'not-fork', song: null, missing: false };
  if (typeof fetchEventById !== 'function') return { status: 'invalid', song: null, missing: false };

  const chain = [childEvent];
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
    let parent = null;
    try {
      parent = await fetchEventById(tags.parentId);
    } catch (_e) {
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

  const ordered = chain.slice().reverse();
  const topmost = ordered[0];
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

// Verify that an event's id is the SHA-256 of its NIP-01 serialization.
// This binds id to content; full Schnorr signature verification is left
// to hosts that inject their own fetchEventById.
async function verifySfxEventIdHash(event) {
  try {
    if (!event || !isHex64(event.id) || typeof crypto === 'undefined' || !crypto.subtle) return false;
    const serialized = JSON.stringify([0, event.pubkey, event.created_at, event.kind, event.tags, event.content]);
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(serialized));
    const hex = Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, '0')).join('');
    return hex === String(event.id).toLowerCase();
  } catch (_e) {
    return false;
  }
}

function fetchSfxEventFromRelay(url, eventId, timeoutMs) {
  return new Promise((resolve) => {
    let ws = null;
    let finished = false;
    const finish = (ev) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try { if (ws) ws.close(); } catch (_e) { }
      resolve(ev || null);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    try {
      ws = new WebSocket(url);
    } catch (_e) {
      finish(null);
      return;
    }
    ws.onopen = () => {
      try { ws.send(JSON.stringify(['REQ', 'sfx-fork', { ids: [eventId] }])); } catch (_e) { finish(null); }
    };
    ws.onmessage = (m) => {
      try {
        const data = JSON.parse(m.data);
        if (Array.isArray(data) && data[0] === 'EVENT' && data[2] && String(data[2].id || '').toLowerCase() === eventId) {
          finish(data[2]);
        } else if (Array.isArray(data) && data[0] === 'EOSE') {
          finish(null);
        }
      } catch (_e) { }
    };
    ws.onerror = () => finish(null);
    ws.onclose = () => finish(null);
  });
}

/**
 * Built-in event fetcher for fork resolution: tries the given relays
 * (plus e-tag hints collected by the caller) and returns the first
 * event whose id hash verifies.
 */
export async function fetchSfxSongEventById(eventId, relays = SFX_SONG_FORK_DEFAULT_RELAYS, timeoutMs = 4000) {
  if (!isHex64(eventId) || typeof WebSocket === 'undefined') return null;
  const id = eventId.toLowerCase();
  const urls = (Array.isArray(relays) ? relays : []).filter((u) => typeof u === 'string' && u.startsWith('wss://'));
  if (!urls.length) return null;
  const results = await Promise.all(urls.map((u) => fetchSfxEventFromRelay(u, id, timeoutMs)));
  for (const ev of results) {
    if (ev && await verifySfxEventIdHash(ev)) return ev;
  }
  return null;
}

/**
 * Format duration in seconds as m:ss.
 */
export function formatSfxSongDuration(durationSec) {
  const total = Math.max(0, Math.round(Number(durationSec) || 0));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return minutes + ':' + String(seconds).padStart(2, '0');
}

function formatSfxSongElapsed(elapsedSec, totalDurationSec) {
  const total = Math.max(0, Math.round(Number(totalDurationSec) || 0));
  const sec = Math.min(total, Math.floor(Math.max(0, Number(elapsedSec) || 0)));
  const minutes = Math.floor(sec / 60);
  const seconds = sec % 60;
  return minutes + ':' + String(seconds).padStart(2, '0');
}

const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const BECH32_GENERATOR = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function bech32Polymod(values) {
  let chk = 1;
  for (let p = 0; p < values.length; p++) {
    const top = chk >>> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ values[p];
    for (let i = 0; i < 5; i++) {
      if ((top >>> i) & 1) chk ^= BECH32_GENERATOR[i];
    }
  }
  return chk >>> 0;
}

function bech32HrpExpand(hrp) {
  const ret = [];
  for (let p = 0; p < hrp.length; p++) {
    ret.push(hrp.charCodeAt(p) >>> 5);
  }
  ret.push(0);
  for (let p = 0; p < hrp.length; p++) {
    ret.push(hrp.charCodeAt(p) & 31);
  }
  return ret;
}

function bech32CreateChecksum(hrp, data) {
  const values = bech32HrpExpand(hrp).concat(data).concat([0, 0, 0, 0, 0, 0]);
  const mod = bech32Polymod(values) ^ 1;
  const ret = [];
  for (let p = 0; p < 6; p++) {
    ret.push((mod >>> (5 * (5 - p))) & 31);
  }
  return ret;
}

function convertBits(data, fromBits, toBits, pad = true) {
  let acc = 0;
  let bits = 0;
  const ret = [];
  const maxv = (1 << toBits) - 1;
  for (let p = 0; p < data.length; p++) {
    const value = data[p];
    if (value < 0 || (value >> fromBits) !== 0) return null;
    acc = (acc << fromBits) | value;
    bits += fromBits;
    while (bits >= toBits) {
      bits -= toBits;
      ret.push((acc >> bits) & maxv);
    }
  }
  if (pad) {
    if (bits > 0) ret.push((acc << (toBits - bits)) & maxv);
  } else if (bits >= fromBits || ((acc << (toBits - bits)) & maxv)) {
    return null;
  }
  return ret;
}

function bech32Encode(hrp, data) {
  const combined = data.concat(bech32CreateChecksum(hrp, data));
  let out = hrp + '1';
  for (let p = 0; p < combined.length; p++) {
    out += BECH32_CHARSET[combined[p]];
  }
  return out;
}

function hexToBytes(hex) {
  if (typeof hex !== 'string' || !/^[0-9a-f]{64}$/i.test(hex)) return null;
  const out = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function encodeUtf8Bytes(text) {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const encoded = unescape(encodeURIComponent(text));
  const out = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) {
    out[i] = encoded.charCodeAt(i);
  }
  return out;
}

/**
 * Encode a NIP-19 naddr (relays: []) for a kind:30078 sfx-song or sfx-pack event.
 */
export function encodeSfxNaddr(event) {
  if (!event || Number(event.kind) !== 30078 || !Array.isArray(event.tags)) return '';
  const pubkeyBytes = hexToBytes(event.pubkey);
  if (!pubkeyBytes) return '';
  const identifier = findDTagValue(event);
  if (!identifier.startsWith('sfx-song/') && !identifier.startsWith('sfx-pack/')) return '';
  const name = identifier.startsWith('sfx-song/')
    ? identifier.slice('sfx-song/'.length).trim()
    : identifier.slice('sfx-pack/'.length).trim();
  if (!name) return '';
  const idBytes = encodeUtf8Bytes(identifier);
  if (idBytes.length > 255) return '';

  const kind = 30078;
  const tlv = [];
  tlv.push(0, idBytes.length);
  for (let i = 0; i < idBytes.length; i++) tlv.push(idBytes[i]);
  tlv.push(2, 32);
  for (let i = 0; i < 32; i++) tlv.push(pubkeyBytes[i]);
  tlv.push(3, 4, (kind >>> 24) & 0xff, (kind >>> 16) & 0xff, (kind >>> 8) & 0xff, kind & 0xff);

  const words = convertBits(tlv, 8, 5, true);
  if (!words) return '';
  return bech32Encode('naddr', words);
}

/**
 * Build a single-item nokakoi SFX Gallery URL for a valid playable sfx-song or sfx-pack event.
 */
export function buildSfxGalleryUrl(event, baseUrl = DEFAULT_GALLERY_BASE_URL) {
  const safeBase = normalizeSafeHref(baseUrl);
  if (!safeBase) return '';
  const info = getSfxEventInfo(event);
  if (!info || info.withdrawn || (!info.song && !info.pack)) return '';
  const naddr = encodeSfxNaddr(event);
  if (!naddr) return '';
  const paramName = info.type === 'pack' ? 'pack' : 'song';
  const hashIdx = safeBase.indexOf('#');
  const beforeHash = hashIdx >= 0 ? safeBase.slice(0, hashIdx) : safeBase;
  const hash = hashIdx >= 0 ? safeBase.slice(hashIdx) : '';
  const sep = beforeHash.includes('?') ? '&' : '?';
  return beforeHash + sep + paramName + '=' + encodeURIComponent(naddr) + hash;
}

/**
 * Render the mini piano-roll SVG for a sanitized song (pure numeric geometry only).
 */
export function renderSfxSongRollSvg(song) {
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
    ? '<path class="sfx-roll-grid" d="' + gridSegs.join('') + '"/>'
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
      trackPaths.push('<path class="sfx-roll-note sfx-roll-tr' + (ti % 4) + '" d="' + segs.join('') + '"/>');
    }
  }

  return '<svg class="sfx-roll-svg" viewBox="0 0 ' + ROLL_VIEW_WIDTH + ' ' + ROLL_VIEW_HEIGHT + '" preserveAspectRatio="none">' +
    gridPath +
    trackPaths.join('') +
    '<line class="sfx-roll-playhead" x1="0" y1="0" x2="0" y2="' + ROLL_VIEW_HEIGHT + '" vector-effect="non-scaling-stroke"/>' +
    '</svg>';
}

/* ================= Shared Web Audio engine (iOS Safari / PWA resilient) ================= */

let _customCtxProvider = null;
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
let _listenersInstalled = false;

let _noiseBuffer = null;
let _noiseBufferCtx = null;
let _currentPlayback = null;
let _pendingPackSfx = null;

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

function playPrimerBuffer(ctx) {
  try {
    if (typeof ctx.createBuffer === 'function' && typeof ctx.createBufferSource === 'function') {
      const src = ctx.createBufferSource();
      src.buffer = ctx.createBuffer(1, 1, 22050);
      src.onended = () => {
        try { src.disconnect(); } catch (_e) { }
      };
      src.connect(ctx.destination);
      src.start(0);
    }
  } catch (_e) { }
}

function suspendAudioContext(ctx) {
  if (ctx && ctx.state === 'running' && typeof ctx.suspend === 'function') {
    try {
      const p = ctx.suspend();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } catch (_e) { }
  }
}

function clearPendingPackSfx() {
  const prev = _pendingPackSfx;
  _pendingPackSfx = null;
  if (prev && typeof prev.onEnd === 'function') {
    try { prev.onEnd(); } catch (_e) { }
  }
}

function handleAudioContextReset() {
  stopSfxSong();
  _noiseBuffer = null;
  _noiseBufferCtx = null;
  clearPendingPackSfx();
}

function probeAudioContextLiveness(ctx = _audioCtx, delayMs = LIVENESS_PROBE_MS) {
  if (_customCtxProvider) return;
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

function resumeAudioContext(ctx) {
  if (ctx && ctx.state !== 'running' && ctx.state !== 'closed' && typeof ctx.resume === 'function') {
    try {
      const p = ctx.resume();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          if (_audioCtx === ctx && ctx.state === 'running') {
            clearResumeAttempt();
            if (_stuckCtx === ctx) _stuckCtx = null;
          }
          flushPendingPackSfx();
        }, () => {});
      }
      return p;
    } catch (_e) { }
  }
  return undefined;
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
    flushPendingPackSfx();
  };

  if (typeof ctx.addEventListener === 'function') {
    ctx.addEventListener('statechange', onStateChange);
  } else if ('onstatechange' in ctx) {
    ctx.onstatechange = onStateChange;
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
  } catch (_e) { }
  _audioCtx = null;
  _watchedCtx = null;
  _prevState = null;
  _stuckCtx = null;
  clearResumeAttempt();
  clearLivenessProbe();
  clearPostHideCheck();
  handleAudioContextReset();
  return getAudioContext({ create: true });
}

function armPostHideCheck(ctx) {
  if (!ctx || _audioCtx !== ctx || ctx.state !== 'running') return;
  if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
  _postHideCheckCtx = ctx;
  _postHideTime = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
  _postHideAt = Date.now();
  probeAudioContextLiveness(ctx, LIVENESS_PROBE_MS);
}

function attemptAudioUnlock({ allowRecreate = true } = {}) {
  if (_customCtxProvider) return;
  let ctx = getAudioContext({ create: false });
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

  resumeAudioContext(ctx);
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

  document.addEventListener('pointerdown', () => {
    attemptAudioUnlock({ allowRecreate: false });
  }, { capture: true, passive: true });

  document.addEventListener('touchstart', (e) => {
    const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (touch && typeof touch.clientX === 'number' && typeof touch.clientY === 'number') {
      _touchStartX = touch.clientX;
      _touchStartY = touch.clientY;
      _touchTracking = true;
      _touchIsVerticalScroll = false;
    }
    attemptAudioUnlock({ allowRecreate: false });
  }, { capture: true, passive: true });

  document.addEventListener('touchmove', (e) => {
    if (!_touchTracking) return;
    const touch = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]);
    if (touch && typeof touch.clientX === 'number' && typeof touch.clientY === 'number') {
      const dx = Math.abs(touch.clientX - _touchStartX);
      const dy = Math.abs(touch.clientY - _touchStartY);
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
    if (_customCtxProvider) return;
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
          resumeAudioContext(_audioCtx);
        }
      }
    }
  });

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('pageshow', () => {
      if (_customCtxProvider) return;
      if (_audioCtx && _audioCtx.state !== 'closed') {
        if (_audioCtx.state === 'running') {
          armPostHideCheck(_audioCtx);
        } else if (_audioCtx.state === 'suspended') {
          resumeAudioContext(_audioCtx);
        }
      }
    });

    window.addEventListener('blur', () => {
      _wasBlurred = true;
    });

    window.addEventListener('focus', () => {
      if (_customCtxProvider) return;
      if (_wasBlurred) {
        _wasBlurred = false;
        if (_audioCtx && _audioCtx.state === 'running') {
          armPostHideCheck(_audioCtx);
        }
      }
    });
  }
}

function getAudioContext({ create = true } = {}) {
  if (_customCtxProvider) {
    try {
      const ctx = _customCtxProvider({ create });
      return ctx || null;
    } catch (_e) {
      return null;
    }
  }
  try {
    if (_audioCtx && _audioCtx.state !== 'closed') return _audioCtx;
    if (!create) return null;
    if (typeof window === 'undefined') return null;
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return null;
    _audioCtx = new Ctor();
    watchContext(_audioCtx);
    installAudioUnlockListeners();
    return _audioCtx;
  } catch (_e) {
    return null;
  }
}

/**
 * Optionally supply an external AudioContext provider `({ create }) => AudioContext`.
 * Pass `null` to restore built-in shared AudioContext management.
 */
export function setSharedAudioContextProvider(fn) {
  _customCtxProvider = typeof fn === 'function' ? fn : null;
}

function getNoiseBuffer(ctx) {
  if (!_noiseBuffer || _noiseBufferCtx !== ctx) {
    const rate = ctx.sampleRate || 44100;
    _noiseBuffer = ctx.createBuffer(1, rate * 2, rate);
    const data = _noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    _noiseBufferCtx = ctx;
  }
  return _noiseBuffer;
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
    try { osc.disconnect(); } catch (_e) { }
    try { gain.disconnect(); } catch (_e) { }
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
    try { src.disconnect(); } catch (_e) { }
    try { filter.disconnect(); } catch (_e) { }
    try { gain.disconnect(); } catch (_e) { }
  };
  src.start(when, Math.random() * 1.5);
  src.stop(when + d + 0.02);
}

function computeSongProgress(state) {
  const now = typeof state.ctx.currentTime === 'number' ? state.ctx.currentTime : 0;
  const elapsed = now - state.playStart;
  if (!(elapsed > 0)) return 0;
  return state.song.loop
    ? ((elapsed % state.durationSec) / state.durationSec)
    : Math.min(elapsed / state.durationSec, 1);
}

function computeSongElapsed(state) {
  const now = typeof state.ctx.currentTime === 'number' ? state.ctx.currentTime : 0;
  const elapsed = now - state.playStart;
  if (!(elapsed > 0)) return 0;
  return state.song.loop
    ? (elapsed % state.durationSec)
    : Math.min(elapsed, state.durationSec);
}

function scheduleRollFrame(state) {
  if (typeof state.onProgress !== 'function') return;
  if (typeof window === 'undefined' || typeof window.requestAnimationFrame !== 'function') return;
  const tick = () => {
    if (_currentPlayback !== state) return;
    if (typeof state.isConnected === 'function' && !state.isConnected()) {
      stopSfxSong();
      return;
    }
    try { state.onProgress(computeSongProgress(state), computeSongElapsed(state)); } catch (_e) { }
    state.rafId = window.requestAnimationFrame(tick);
  };
  state.rafId = window.requestAnimationFrame(tick);
}

function schedulePlayback(state) {
  if (_currentPlayback !== state) return;
  if (typeof state.isConnected === 'function' && !state.isConnected()) {
    stopSfxSong();
    return;
  }

  const ctx = state.ctx;
  const now = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
  const horizon = now + SCHEDULE_AHEAD_SEC;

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

    const startAt = Math.max(when, now + 0.01);
    const remaining = note.durationSec - (startAt - when);
    if (remaining <= 0) continue;
    if (note.wave === 'noise') scheduleNoise(state, note, startAt, remaining);
    else scheduleTone(state, note, startAt, remaining);
  }

  const endAt = state.cycleStart + state.durationSec;
  if (!state.song.loop && now >= endAt + 0.05) {
    stopSfxSong();
    return;
  }
  if (state.onProgress) {
    try { state.onProgress(computeSongProgress(state), computeSongElapsed(state)); } catch (_e) { }
  }
  state.timer = setTimeout(() => schedulePlayback(state), SCHEDULER_INTERVAL_MS);
}

/**
 * Stop any currently playing sfx-song.
 */
export function stopSfxSong() {
  const state = _currentPlayback;
  if (!state) return false;
  _currentPlayback = null;
  if (state.timer) clearTimeout(state.timer);
  if (state.rafId && typeof window !== 'undefined' && typeof window.cancelAnimationFrame === 'function') {
    window.cancelAnimationFrame(state.rafId);
  }
  state.rafId = null;
  for (const node of state.nodes) {
    try { node.stop(); } catch (_e) { }
    try { node.disconnect(); } catch (_e) { }
  }
  state.nodes.clear();
  if (typeof state.onStop === 'function') {
    try { state.onStop(); } catch (_e) { }
  }
  return true;
}

/**
 * Play an sfx-song (sanitized song object, raw content object, or Nostr event).
 * Stops any previously playing song first. Returns a playback handle or null.
 */
export function playSfxSong(songInput, options = {}) {
  const song = sanitizeSfxSong(songInput);
  if (!song) return null;
  return startSongPlayback(song, options);
}

// Play an already-sanitized song (fork merges may carry up to 8 tracks,
// beyond the 4-track sanitize cap for single songs).
function startSongPlayback(song, options = {}) {
  stopSfxSong();

  let ctx = getAudioContext({ create: true });
  if (!ctx) return null;
  if (!_customCtxProvider && _stuckCtx === ctx) {
    ctx = recreateAudioContext(ctx);
    if (!ctx) return null;
  }
  if (ctx.state && ctx.state !== 'running' && ctx.state !== 'closed') {
    resumeAudioContext(ctx);
  }

  const now = typeof ctx.currentTime === 'number' ? ctx.currentTime : 0;
  const startAt = now + 0.05;
  const state = {
    song,
    ctx,
    notes: flattenSongNotes(song),
    durationSec: Math.max(song.durationSec || 0, 0.01),
    playStart: startAt,
    cycleStart: startAt,
    index: 0,
    nodes: new Set(),
    timer: null,
    rafId: null,
    onProgress: typeof options.onProgress === 'function' ? options.onProgress : null,
    onStop: typeof options.onStop === 'function' ? options.onStop : null,
    isConnected: typeof options.isConnected === 'function' ? options.isConnected : null
  };

  _currentPlayback = state;
  if (state.onProgress) {
    try { state.onProgress(0, 0); } catch (_e) { }
  }
  scheduleRollFrame(state);
  schedulePlayback(state);

  if (_currentPlayback !== state) return null;
  return {
    stop() {
      if (_currentPlayback === state) return stopSfxSong();
      return false;
    },
    isPlaying() {
      return _currentPlayback === state;
    }
  };
}

function schedulePackSfxNow(ctx, notes, wave, vol, onEnd = null) {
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
      try { osc.disconnect(); } catch (_e) { }
      try { gain.disconnect(); } catch (_e) { }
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
      try { onEnd(); } catch (_e) { }
    }, Math.max(Math.ceil(totalDuration * 1000), MIN_AUDITION_HIGHLIGHT_MS));
  }
  return true;
}

function flushPendingPackSfx() {
  const ctx = getAudioContext({ create: false });
  const pending = _pendingPackSfx;
  if (!ctx || !pending || ctx.state !== 'running' || (!_customCtxProvider && _stuckCtx === ctx)) return;
  _pendingPackSfx = null;
  if (Date.now() > pending.expiresAt) {
    if (typeof pending.onEnd === 'function') {
      try { pending.onEnd(); } catch (_e) { }
    }
    return;
  }
  schedulePackSfxNow(ctx, pending.notes, pending.wave, pending.vol, pending.onEnd);
}

/**
 * Play one sound from an sfx-pack (pack object or Nostr event).
 */
export function playSfxPackSound(packInput, soundName, options = {}) {
  try {
    const pack = sanitizeSfxPack(packInput);
    if (!pack || !pack.sounds || !Array.isArray(pack.sounds[soundName]) || !pack.sounds[soundName].length) {
      return false;
    }
    let ctx = getAudioContext({ create: true });
    if (!ctx) return false;
    if (!_customCtxProvider && _stuckCtx === ctx) {
      ctx = recreateAudioContext(ctx);
      if (!ctx) return false;
    }
    const onEnd = options && typeof options.onEnd === 'function' ? options.onEnd : null;
    const notes = pack.sounds[soundName];
    if ((!ctx.state || ctx.state === 'running') && (_customCtxProvider || _stuckCtx !== ctx)) {
      return schedulePackSfxNow(ctx, notes, pack.wave, pack.volume, onEnd);
    }
    clearPendingPackSfx();
    resumeAudioContext(ctx);
    _pendingPackSfx = { notes, wave: pack.wave, vol: pack.volume, expiresAt: Date.now() + 600, onEnd };
    return true;
  } catch (_e) {
    return false;
  }
}

/**
 * Reset internal audio state (for unit tests).
 */
export function _resetForTest() {
  stopSfxSong();
  _noiseBuffer = null;
  _noiseBufferCtx = null;
  clearPendingPackSfx();
  _customCtxProvider = null;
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

/* ================= Web Component (<nokakoi-sfx-card>) ================= */

const CARD_STYLES = `
:host {
  display: block;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Hiragino Sans", "Noto Sans JP", sans-serif;
  line-height: 1.45;
  --_bg: var(--nokakoi-sfx-bg, #141620);
  --_border: var(--nokakoi-sfx-border, #262a3a);
  --_text: var(--nokakoi-sfx-text, #e2e8f0);
  --_muted: var(--nokakoi-sfx-muted, #8492a6);
  --_accent: var(--nokakoi-sfx-accent, #e287b2);
  --_accent-fg: var(--nokakoi-sfx-accent-fg, #0b0c10);
  --_pill-bg: var(--nokakoi-sfx-pill-bg, #1a1d29);
  --_roll-bg: var(--nokakoi-sfx-roll-bg, rgba(255, 255, 255, 0.04));
  --_roll-max-w: var(--nokakoi-sfx-roll-max-width, 440px);
  --_radius: var(--nokakoi-sfx-radius, 10px);
  --_padding: var(--nokakoi-sfx-padding, 10px 12px);
  --_tr1: var(--nokakoi-sfx-tr1, #e287b2);
  --_tr2: var(--nokakoi-sfx-tr2, #60a5fa);
  --_tr3: var(--nokakoi-sfx-tr3, #7bc47f);
  --_tr4: var(--nokakoi-sfx-tr4, #f5b963);
  color: var(--_text);
}

@media (prefers-color-scheme: light) {
  :host(:not([theme="dark"])) {
    --_bg: var(--nokakoi-sfx-bg, #ffffff);
    --_border: var(--nokakoi-sfx-border, #e2e8f0);
    --_text: var(--nokakoi-sfx-text, #0f172a);
    --_muted: var(--nokakoi-sfx-muted, #64748b);
    --_accent: var(--nokakoi-sfx-accent, #c24172);
    --_accent-fg: var(--nokakoi-sfx-accent-fg, #ffffff);
    --_pill-bg: var(--nokakoi-sfx-pill-bg, #f8fafc);
    --_roll-bg: var(--nokakoi-sfx-roll-bg, rgba(15, 23, 42, 0.04));
    --_tr1: var(--nokakoi-sfx-tr1, #b45425);
    --_tr2: var(--nokakoi-sfx-tr2, #2563eb);
    --_tr3: var(--nokakoi-sfx-tr3, #2e7d32);
    --_tr4: var(--nokakoi-sfx-tr4, #a16207);
  }
}

:host([theme="light"]) {
  --_bg: var(--nokakoi-sfx-bg, #ffffff);
  --_border: var(--nokakoi-sfx-border, #e2e8f0);
  --_text: var(--nokakoi-sfx-text, #0f172a);
  --_muted: var(--nokakoi-sfx-muted, #64748b);
  --_accent: var(--nokakoi-sfx-accent, #c24172);
  --_accent-fg: var(--nokakoi-sfx-accent-fg, #ffffff);
  --_pill-bg: var(--nokakoi-sfx-pill-bg, #f8fafc);
  --_roll-bg: var(--nokakoi-sfx-roll-bg, rgba(15, 23, 42, 0.04));
  --_tr1: var(--nokakoi-sfx-tr1, #b45425);
  --_tr2: var(--nokakoi-sfx-tr2, #2563eb);
  --_tr3: var(--nokakoi-sfx-tr3, #2e7d32);
  --_tr4: var(--nokakoi-sfx-tr4, #a16207);
}

:host([theme="dark"]) {
  --_bg: var(--nokakoi-sfx-bg, #141620);
  --_border: var(--nokakoi-sfx-border, #262a3a);
  --_text: var(--nokakoi-sfx-text, #e2e8f0);
  --_muted: var(--nokakoi-sfx-muted, #8492a6);
  --_accent: var(--nokakoi-sfx-accent, #e287b2);
  --_accent-fg: var(--nokakoi-sfx-accent-fg, #0b0c10);
  --_pill-bg: var(--nokakoi-sfx-pill-bg, #1a1d29);
  --_roll-bg: var(--nokakoi-sfx-roll-bg, rgba(255, 255, 255, 0.04));
  --_tr1: var(--nokakoi-sfx-tr1, #e287b2);
  --_tr2: var(--nokakoi-sfx-tr2, #60a5fa);
  --_tr3: var(--nokakoi-sfx-tr3, #7bc47f);
  --_tr4: var(--nokakoi-sfx-tr4, #f5b963);
}

*, *::before, *::after {
  box-sizing: border-box;
}

.card {
  background: var(--_bg);
  border: 1px solid var(--_border);
  border-radius: var(--_radius);
  padding: var(--_padding);
  color: var(--_text);
}

:host([frameless]) .card {
  background: transparent;
  border: none;
  border-radius: 0;
  padding: 0;
}

.header {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 6px;
  font-size: 0.78rem;
  color: var(--_muted);
  margin-bottom: 6px;
}

:host([hide-header]) .header {
  display: none;
}

.badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-weight: 600;
  color: var(--_text);
}

.author {
  min-width: 0;
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.author-link {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: var(--_border);
  text-underline-offset: 2px;
}

.author-link:hover {
  color: var(--_accent);
  text-decoration-color: currentColor;
}

.gallery-link {
  margin-left: auto;
  flex-shrink: 0;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border: 1px solid var(--_border);
  border-radius: 999px;
  background: var(--_pill-bg);
  color: var(--_muted);
  font-size: 0.8rem;
  font-weight: 500;
  line-height: 1;
  text-decoration: none;
  white-space: nowrap;
  box-sizing: border-box;
}

.gallery-link:hover {
  border-color: var(--_accent);
  color: var(--_accent);
}

.author-link:focus-visible,
.gallery-link:focus-visible,
.play-btn:focus-visible,
.apply-btn:focus-visible,
.sound-btn:focus-visible {
  outline: 2px solid var(--_accent);
  outline-offset: 2px;
}

.song-body {
  display: grid;
  grid-template-columns: 38px minmax(0, 1fr);
  align-items: center;
  column-gap: 10px;
  row-gap: 6px;
}

.play-btn {
  flex-shrink: 0;
  width: 38px;
  height: 38px;
  border: 1px solid var(--_border);
  border-radius: 999px;
  background: var(--_accent);
  color: var(--_accent-fg);
  cursor: pointer;
  font: inherit;
  font-size: 1rem;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
}

.play-btn:hover:not(:disabled) {
  opacity: 0.88;
}

.play-btn.playing {
  box-shadow: 0 0 0 2px var(--_bg), 0 0 0 4px var(--_accent);
}

.play-btn:disabled {
  background: var(--_border);
  color: var(--_muted);
  cursor: default;
  opacity: 0.65;
}

.info {
  min-width: 0;
}

.title {
  font-weight: 700;
  font-size: 0.95rem;
  color: var(--_text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.meta {
  font-size: 0.8rem;
  color: var(--_muted);
  margin-top: 2px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  font-variant-numeric: tabular-nums;
}

.roll {
  grid-column: 1 / -1;
  width: 100%;
  max-width: var(--_roll-max-w);
  height: 34px;
  border: 1px solid var(--_border);
  border-radius: 6px;
  background: var(--_roll-bg);
  overflow: hidden;
}

.roll.playing {
  border-color: var(--_accent);
}

.sfx-roll-svg {
  display: block;
  width: 100%;
  height: 100%;
}

.sfx-roll-grid {
  fill: none;
  stroke: var(--_muted);
  stroke-width: 1;
  opacity: 0.22;
}

.sfx-roll-note {
  fill-opacity: 0.86;
}

.sfx-roll-tr0 { fill: var(--_tr1); }
.sfx-roll-tr1 { fill: var(--_tr2); }
.sfx-roll-tr2 { fill: var(--_tr3); }
.sfx-roll-tr3 { fill: var(--_tr4); }

.sfx-roll-playhead {
  stroke: var(--_text);
  stroke-width: 1.5;
  opacity: 0;
  pointer-events: none;
}

.roll.playing .sfx-roll-playhead {
  opacity: 0.95;
}

.pack-head {
  display: flex;
  align-items: center;
  gap: 10px;
}

.pack-head .info {
  flex: 1;
}

.apply-btn {
  flex-shrink: 0;
  border: 1px solid var(--_border);
  border-radius: 999px;
  background: var(--_accent);
  color: var(--_accent-fg);
  cursor: pointer;
  font: inherit;
  font-size: 0.82rem;
  line-height: 1.2;
  padding: 6px 12px;
}

.apply-btn:hover:not(:disabled) {
  opacity: 0.88;
}

.apply-btn:disabled {
  background: var(--_border);
  color: var(--_muted);
  cursor: default;
  opacity: 0.75;
}

.sounds {
  display: flex;
  flex-wrap: wrap;
  gap: 5px;
  margin-top: 7px;
}

.sound-btn {
  border: 1px solid var(--_border);
  border-radius: 999px;
  background: var(--_pill-bg);
  color: var(--_text);
  cursor: pointer;
  font: inherit;
  font-size: 0.78rem;
  line-height: 1.2;
  padding: 4px 8px;
}

.sound-btn:hover {
  border-color: var(--_accent);
  color: var(--_accent);
}

.sound-btn.playing {
  border-color: var(--_accent);
  background: var(--_accent);
  color: var(--_accent-fg);
}
`;

function resolveCardInput(raw) {
  if (raw == null || raw === '') return null;
  let obj = raw;
  if (typeof raw === 'string') {
    try {
      obj = JSON.parse(raw);
    } catch (_e) {
      return { type: 'unknown', name: '', title: '', withdrawn: false, invalid: true };
    }
  }
  if (!obj || typeof obj !== 'object') {
    return { type: 'unknown', name: '', title: '', withdrawn: false, invalid: true };
  }
  if ('kind' in obj || Array.isArray(obj.tags)) {
    const evInfo = getSfxEventInfo(obj);
    if (!evInfo) {
      return { type: 'unknown', name: '', title: '', withdrawn: false, invalid: true };
    }
    return { ...evInfo, invalid: false };
  }
  if (Array.isArray(obj.tracks)) {
    const song = sanitizeSfxSong(obj);
    const withdrawn = obj.tracks.length === 0;
    const title = (song && song.title) || sanitizeTitle(obj.title) || '';
    return {
      type: 'song',
      name: '',
      title,
      song,
      withdrawn,
      invalid: !song && !withdrawn
    };
  }
  if (obj.sounds && typeof obj.sounds === 'object' && !Array.isArray(obj.sounds)) {
    const pack = sanitizeSfxPack(obj);
    const withdrawn = Object.keys(obj.sounds).length === 0;
    const title = (pack && pack.title) || sanitizeTitle(obj.title) || '';
    return {
      type: 'pack',
      name: '',
      title,
      pack,
      withdrawn,
      soundNames: orderedSoundNames(pack),
      invalid: !pack && !withdrawn
    };
  }
  return { type: 'unknown', name: '', title: '', withdrawn: false, invalid: true };
}

const BaseElement = typeof HTMLElement !== 'undefined' ? HTMLElement : class {};

export class NokakoiSfxCardElement extends BaseElement {
  static get observedAttributes() {
    return ['author', 'author-href', 'gallery-href', 'hide-gallery-link', 'lang', 'theme', 'hide-header', 'frameless', 'show-apply', 'applied', 'relays'];
  }

  constructor() {
    super();
    this._eventRaw = null;
    this._eventSet = false;
    this._resolved = null;
    this._customLabels = null;
    this._playbackHandle = null;
    this._lastProgress = 0;
    this._lastElapsedSec = 0;
    this._playButtonEl = null;
    this._metaEl = null;
    this._lastMetaText = '';
    this._rollEl = null;
    this._playheadEl = null;
    this._auditionSound = null;
    this._auditionToken = null;
    this._forkSong = null;
    this._forkResolving = false;
    this._fetchEventById = null;
    this._relays = null;
    this._observer = null;
    this._domReadyHandler = null;
    if (typeof this.attachShadow === 'function') {
      this.attachShadow({ mode: 'open' });
    }
  }

  get event() {
    return this._eventRaw;
  }

  set event(value) {
    this.stop();
    this._auditionSound = null;
    this._auditionToken = null;
    this._forkSong = null;
    this._forkResolving = false;
    this._disconnectObservers();
    if (value == null || value === '') {
      this._eventRaw = null;
      this._eventSet = false;
      this._resolved = null;
      this._render();
      return;
    }
    this._eventRaw = value;
    this._eventSet = true;
    this._resolved = resolveCardInput(value);
    this._render();
  }

  // Hosts may inject their own event fetcher for JP-04 fork resolution
  // (e.g. one backed by a signature-verifying relay pool).
  get fetchEventById() {
    return this._fetchEventById;
  }

  set fetchEventById(fn) {
    this._fetchEventById = typeof fn === 'function' ? fn : null;
  }

  get relays() {
    if (Array.isArray(this._relays) && this._relays.length) return this._relays;
    const attr = typeof this.getAttribute === 'function' ? this.getAttribute('relays') : '';
    const fromAttr = String(attr || '').split(',').map((u) => u.trim()).filter((u) => u.startsWith('wss://'));
    return fromAttr.length ? fromAttr : SFX_SONG_FORK_DEFAULT_RELAYS;
  }

  set relays(value) {
    this._relays = Array.isArray(value) ? value.filter((u) => typeof u === 'string' && u.startsWith('wss://')) : null;
  }

  get labels() {
    return this._customLabels;
  }

  set labels(value) {
    this._customLabels = value && typeof value === 'object' ? value : null;
    this._render();
  }

  get info() {
    if (!this._resolved || this._resolved.invalid || this._resolved.type === 'unknown') {
      return null;
    }
    const { invalid: _invalid, ...rest } = this._resolved;
    return rest;
  }

  get playing() {
    return !!(this._playbackHandle && this._playbackHandle.isPlaying());
  }

  connectedCallback() {
    if (!this._eventSet && !this._resolved) {
      this._loadFromInlineScript({ allowInvalid: typeof document === 'undefined' || document.readyState !== 'loading' });
      if (!this._resolved) {
        this._observeInlineScript();
      }
    }
    this._render();
  }

  disconnectedCallback() {
    this._disconnectObservers();
    this._auditionSound = null;
    this._auditionToken = null;
    this.stop();
  }

  attributeChangedCallback(_name, oldValue, newValue) {
    if (oldValue === newValue) return;
    if (this.shadowRoot) {
      this._render();
    }
  }

  _forkTags() {
    const ev = this._getEventObject();
    return ev ? getSfxSongForkTags(ev) : null;
  }

  async _resolveForkSong() {
    const ev = this._getEventObject();
    if (!ev) return null;
    const tags = getSfxSongForkTags(ev);
    if (!tags) return null;
    const fetcher = this._fetchEventById || ((id) => {
      const relays = [...new Set([...(tags.relays || []), ...this.relays])];
      return fetchSfxSongEventById(id, relays);
    });
    const result = await resolveSfxSongFork(ev, fetcher);
    return (result.status === 'ok' || result.status === 'partial') ? result.song : null;
  }

  play() {
    const info = this._resolved;
    if (!info || info.type !== 'song' || !info.song) return false;
    if (this.playing) return true;

    if (this._forkTags() && !this._forkSong) {
      if (this._forkResolving) return false;
      this._forkResolving = true;
      if (this._playButtonEl) {
        this._playButtonEl.textContent = '⏳';
        this._playButtonEl.disabled = true;
      }
      const eventAtStart = this._eventRaw;
      this._resolveForkSong().then((merged) => {
        this._forkResolving = false;
        if (this._eventRaw !== eventAtStart) return;
        this._forkSong = merged || info.song;
        this._render();
        this._startSongPlayback(this._forkSong);
      }).catch(() => {
        this._forkResolving = false;
        if (this._eventRaw !== eventAtStart) return;
        this._forkSong = info.song;
        this._render();
        this._startSongPlayback(this._forkSong);
      });
      return true;
    }
    return this._startSongPlayback(this._forkSong || info.song);
  }

  _startSongPlayback(playSong) {
    const info = this._resolved;
    if (!info || info.type !== 'song' || !playSong) return false;
    const eventPayload = this._eventRaw;
    const handle = startSongPlayback(playSong, {
      isConnected: () => this.isConnected,
      onProgress: (progress, elapsedSec = 0) => {
        this._lastProgress = progress;
        this._lastElapsedSec = elapsedSec;
        this._updatePlayhead(progress);
        this._updateSongMeta(playSong, elapsedSec);
      },
      onStop: () => {
        this._playbackHandle = null;
        this._lastProgress = 0;
        this._lastElapsedSec = 0;
        this._syncPlaybackUi(false, 0, null);
        this._emit('nokakoi-sfx-stop', {
          type: 'song',
          info: this.info,
          song: playSong,
          event: eventPayload
        });
      }
    });

    if (!handle) return false;
    this._playbackHandle = handle;
    this._lastProgress = 0;
    this._lastElapsedSec = 0;
    this._syncPlaybackUi(true, 0, 0);
    this._emit('nokakoi-sfx-play', {
      type: 'song',
      info: this.info,
      song: info.song,
      event: eventPayload
    });
    return true;
  }

  stop() {
    if (this._playbackHandle && this._playbackHandle.isPlaying()) {
      return this._playbackHandle.stop();
    }
    return false;
  }

  toggle() {
    if (this.playing) {
      this.stop();
      return false;
    }
    return this.play();
  }

  playSound(name) {
    const info = this._resolved;
    if (!info || info.type !== 'pack' || !info.pack || !Array.isArray(info.pack.sounds[name])) {
      return false;
    }
    const token = {};
    this._auditionToken = token;
    this._auditionSound = name;
    const ok = playSfxPackSound(info.pack, name, {
      onEnd: () => {
        if (this._auditionToken === token) {
          this._auditionToken = null;
          this._auditionSound = null;
          this._syncAuditionUi();
        }
      }
    });
    if (!ok && this._auditionToken === token) {
      this._auditionToken = null;
      this._auditionSound = null;
    }
    this._syncAuditionUi();
    this._emit('nokakoi-sfx-audition', {
      type: 'pack',
      sound: name,
      info: this.info,
      pack: info.pack,
      event: this._eventRaw
    });
    return ok;
  }

  _emit(name, detail) {
    if (typeof CustomEvent !== 'function' || typeof this.dispatchEvent !== 'function') return;
    this.dispatchEvent(new CustomEvent(name, {
      bubbles: true,
      composed: true,
      detail
    }));
  }

  _resolveLabels() {
    let langRaw = this.getAttribute('lang');
    if (!langRaw && typeof document !== 'undefined' && document.documentElement) {
      langRaw = document.documentElement.lang || '';
    }
    const baseKey = String(langRaw || '').toLowerCase().startsWith('en') ? 'en' : 'ja';
    const base = DEFAULT_LABELS[baseKey];
    if (!this._customLabels) return base;
    return {
      ...base,
      ...this._customLabels,
      soundLabels: {
        ...base.soundLabels,
        ...(this._customLabels.soundLabels && typeof this._customLabels.soundLabels === 'object'
          ? this._customLabels.soundLabels
          : {})
      }
    };
  }

  _formatSongMeta(song, L, elapsedSec = null) {
    const total = formatSfxSongDuration(song.durationSec);
    const duration = elapsedSec == null
      ? total
      : formatSfxSongElapsed(elapsedSec, song.durationSec) + ' / ' + total;
    let metaText = formatTemplate(L.songMeta, {
      bpm: String(song.bpm),
      duration,
      tracks: song.tracks.length
    });
    if (song.loop) metaText += ' · ' + L.loop;
    if (song.fork) metaText += ' · ' + (song.fork.missing ? L.forkMissing : L.fork);
    return metaText;
  }

  _resolvePlayAriaLabel(L, isPlaying, title) {
    const template = isPlaying ? L.stopLabel : L.playLabel;
    if (title && typeof template === 'string' && template.includes('{title}')) {
      return formatTemplate(template, { title });
    }
    return isPlaying ? L.stop : L.play;
  }

  _getEventObject() {
    let raw = this._eventRaw;
    if (typeof raw === 'string') {
      try {
        raw = JSON.parse(raw);
      } catch (_e) {
        return null;
      }
    }
    return raw && typeof raw === 'object' ? raw : null;
  }

  _resolveGalleryHref(info) {
    if (!info || info.invalid || info.type === 'unknown' || info.withdrawn) return '';
    if (this.hasAttribute('hide-gallery-link')) return '';
    if (this.hasAttribute('gallery-href')) {
      return normalizeSafeHref(this.getAttribute('gallery-href'));
    }
    return buildSfxGalleryUrl(this._getEventObject());
  }

  _resolveGalleryAriaLabel(L, info) {
    const title = info && info.title;
    if (title) {
      if (typeof L.galleryLabel === 'string' && L.galleryLabel.includes('{title}')) {
        return formatTemplate(L.galleryLabel, { title });
      }
      return L.galleryLabel || L.galleryTitle || L.gallery;
    }
    return L.galleryTitle || L.gallery;
  }

  _updateSongMeta(song, elapsedSec = null) {
    if (!this._metaEl || !song) return;
    const L = this._resolveLabels();
    const nextText = this._formatSongMeta(song, L, elapsedSec);
    if (nextText !== this._lastMetaText) {
      this._lastMetaText = nextText;
      this._metaEl.textContent = nextText;
    }
  }

  _syncAuditionUi() {
    if (!this.shadowRoot || typeof this.shadowRoot.querySelectorAll !== 'function') return;
    this.shadowRoot.querySelectorAll('.sound-btn').forEach((btn) => {
      btn.classList.toggle('playing', !!this._auditionSound && btn.dataset.sound === this._auditionSound);
    });
  }

  _disconnectObservers() {
    if (this._observer) {
      this._observer.disconnect();
      this._observer = null;
    }
    if (this._domReadyHandler && typeof document !== 'undefined' && document.removeEventListener) {
      document.removeEventListener('DOMContentLoaded', this._domReadyHandler);
      this._domReadyHandler = null;
    }
  }

  _loadFromInlineScript({ allowInvalid = true } = {}) {
    if (this._eventSet || typeof this.querySelector !== 'function') return false;
    const scriptEl = this.querySelector('script[type="application/json"]');
    if (!scriptEl) return false;
    const text = (scriptEl.textContent || '').trim();
    if (!text) return false;
    try {
      const parsed = JSON.parse(text);
      this._eventRaw = parsed;
      this._resolved = resolveCardInput(parsed);
      this._disconnectObservers();
      return true;
    } catch (_e) {
      if (!allowInvalid && !this.nextSibling && !scriptEl.nextSibling) {
        return false;
      }
      this._eventRaw = text;
      this._resolved = resolveCardInput(text);
      this._disconnectObservers();
      return true;
    }
  }

  _observeInlineScript() {
    if (this._observer || typeof MutationObserver === 'undefined') return;
    this._observer = new MutationObserver(() => {
      if (this._loadFromInlineScript({ allowInvalid: typeof document === 'undefined' || document.readyState !== 'loading' })) {
        this._render();
      }
    });
    this._observer.observe(this, { childList: true, subtree: true, characterData: true });
    if (typeof document !== 'undefined' && document.readyState === 'loading' && document.addEventListener) {
      this._domReadyHandler = () => {
        if (this._loadFromInlineScript({ allowInvalid: true })) {
          this._render();
        }
        this._disconnectObservers();
      };
      document.addEventListener('DOMContentLoaded', this._domReadyHandler, { once: true });
    }
  }

  _updatePlayhead(progress) {
    if (this._playheadEl && typeof this._playheadEl.setAttribute === 'function') {
      const x = String(roundSvg(Math.min(Math.max(progress, 0), 1) * ROLL_VIEW_WIDTH));
      this._playheadEl.setAttribute('x1', x);
      this._playheadEl.setAttribute('x2', x);
    }
  }

  _syncPlaybackUi(isPlaying, progress = 0, elapsedSec = null) {
    const info = this._resolved;
    const L = this._resolveLabels();
    const displayTitle = (info && info.title) || L.untitled;
    if (this._playButtonEl) {
      const titleLabel = isPlaying ? L.stop : L.play;
      const ariaLabel = this._resolvePlayAriaLabel(L, isPlaying, displayTitle);
      this._playButtonEl.textContent = isPlaying ? '⏹' : '▶';
      this._playButtonEl.setAttribute('aria-label', ariaLabel);
      this._playButtonEl.setAttribute('title', titleLabel);
      this._playButtonEl.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
      this._playButtonEl.classList.toggle('playing', isPlaying);
    }
    if (this._rollEl) {
      this._rollEl.classList.toggle('playing', isPlaying);
    }
    this._updatePlayhead(isPlaying ? progress : 0);
    if (info && info.type === 'song' && info.song) {
      this._updateSongMeta(this._forkSong || info.song, isPlaying ? (elapsedSec == null ? 0 : elapsedSec) : null);
    }
  }

  _render() {
    const root = this.shadowRoot;
    if (!root || typeof document === 'undefined') return;

    root.textContent = '';
    const style = document.createElement('style');
    style.textContent = CARD_STYLES;
    root.appendChild(style);

    this._playButtonEl = null;
    this._metaEl = null;
    this._lastMetaText = '';
    this._rollEl = null;
    this._playheadEl = null;

    const info = this._resolved;
    if (!info) return;

    const L = this._resolveLabels();
    const card = document.createElement('div');
    card.className = 'card';
    card.setAttribute('part', 'card');

    const header = document.createElement('div');
    header.className = 'header';
    header.setAttribute('part', 'header');

    const badge = document.createElement('span');
    badge.className = 'badge';
    badge.setAttribute('part', 'badge');
    const iconSpan = document.createElement('span');
    iconSpan.setAttribute('aria-hidden', 'true');
    iconSpan.textContent = info.type === 'pack' ? '🎧' : '🎵';
    const badgeLabel = info.type === 'song'
      ? 'sfx-song'
      : (info.type === 'pack' ? 'sfx-pack' : 'nokakoi-sfx');
    badge.appendChild(iconSpan);
    badge.appendChild(document.createTextNode(' ' + badgeLabel));
    header.appendChild(badge);

    const fullAuthor = (this.getAttribute('author') || '').trim();
    const author = truncateAuthorName(fullAuthor, 20);
    if (author) {
      const authorEl = document.createElement('span');
      authorEl.className = 'author';
      authorEl.setAttribute('part', 'author');
      authorEl.appendChild(document.createTextNode(L.by + ' '));
      const safeHref = normalizeSafeHref(this.getAttribute('author-href'));
      if (safeHref) {
        const link = document.createElement('a');
        link.className = 'author-link';
        link.setAttribute('part', 'author-link');
        link.setAttribute('href', safeHref);
        link.setAttribute('target', '_blank');
        link.setAttribute('rel', 'noopener noreferrer');
        link.textContent = author;
        if (author !== fullAuthor) link.title = fullAuthor;
        link.addEventListener('click', (e) => e.stopPropagation());
        authorEl.appendChild(link);
      } else {
        authorEl.appendChild(document.createTextNode(author));
        if (author !== fullAuthor) authorEl.title = fullAuthor;
      }
      header.appendChild(authorEl);
    }

    const galleryHref = this._resolveGalleryHref(info);
    if (galleryHref) {
      const galleryLink = document.createElement('a');
      galleryLink.className = 'gallery-link';
      galleryLink.setAttribute('part', 'gallery-link');
      galleryLink.setAttribute('href', galleryHref);
      galleryLink.setAttribute('target', '_blank');
      galleryLink.setAttribute('rel', 'noopener noreferrer');
      galleryLink.setAttribute('aria-label', this._resolveGalleryAriaLabel(L, info));
      galleryLink.setAttribute('title', L.galleryTitle || L.gallery);
      galleryLink.textContent = L.gallery;
      galleryLink.addEventListener('click', (e) => e.stopPropagation());
      header.appendChild(galleryLink);
    }

    card.appendChild(header);

    const body = document.createElement('div');
    body.className = 'body';
    body.setAttribute('part', 'body');

    if (info.type === 'pack') {
      this._renderPackBody(body, info, L);
    } else {
      this._renderSongOrUnknownBody(body, info, L);
    }

    card.appendChild(body);
    root.appendChild(card);

    if (this.playing) {
      this._syncPlaybackUi(true, this._lastProgress, this._lastElapsedSec);
    }
  }

  _renderSongOrUnknownBody(body, info, L) {
    const song = info.type === 'song' ? (this._forkSong || info.song) : null;
    const isPlaying = this.playing && !!song;
    const displayTitle = info.title || L.untitled;
    const statusText = info.withdrawn ? L.withdrawn : L.unavailable;

    const songBody = document.createElement('div');
    songBody.className = 'song-body';

    const playBtn = document.createElement('button');
    playBtn.type = 'button';
    playBtn.className = 'play-btn';
    playBtn.setAttribute('part', 'play-button');
    const titleLabel = song ? (isPlaying ? L.stop : L.play) : statusText;
    const ariaLabel = song
      ? this._resolvePlayAriaLabel(L, isPlaying, displayTitle)
      : (displayTitle + ' — ' + statusText);
    playBtn.setAttribute('aria-label', ariaLabel);
    playBtn.setAttribute('title', titleLabel);
    playBtn.setAttribute('aria-pressed', isPlaying ? 'true' : 'false');
    if (!song) {
      playBtn.disabled = true;
    }
    playBtn.textContent = isPlaying ? '⏹' : '▶';
    playBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.toggle();
    });
    this._playButtonEl = playBtn;
    songBody.appendChild(playBtn);

    const infoBox = document.createElement('div');
    infoBox.className = 'info';

    const titleEl = document.createElement('div');
    titleEl.className = 'title';
    titleEl.setAttribute('part', 'title');
    titleEl.textContent = displayTitle;
    infoBox.appendChild(titleEl);

    const metaEl = document.createElement('div');
    metaEl.className = 'meta';
    metaEl.setAttribute('part', 'meta');
    if (song) {
      metaEl.textContent = this._formatSongMeta(song, L, isPlaying ? this._lastElapsedSec : null);
      if (!song.fork && this._forkTags()) metaEl.textContent += ' · ' + L.fork;
    } else {
      metaEl.textContent = statusText;
    }
    this._metaEl = metaEl;
    this._lastMetaText = metaEl.textContent;
    infoBox.appendChild(metaEl);
    songBody.appendChild(infoBox);

    if (song) {
      const svgMarkup = renderSfxSongRollSvg(song);
      if (svgMarkup) {
        const rollEl = document.createElement('div');
        rollEl.className = 'roll';
        rollEl.setAttribute('part', 'roll');
        rollEl.setAttribute('aria-hidden', 'true');
        rollEl.innerHTML = svgMarkup;
        this._rollEl = rollEl;
        this._playheadEl = rollEl.querySelector('.sfx-roll-playhead');
        songBody.appendChild(rollEl);
      }
    }

    body.appendChild(songBody);
  }

  _renderPackBody(body, info, L) {
    const pack = info.pack;
    const displayTitle = info.title || L.unnamed;

    const head = document.createElement('div');
    head.className = 'pack-head';

    const infoBox = document.createElement('div');
    infoBox.className = 'info';

    const titleEl = document.createElement('div');
    titleEl.className = 'title';
    titleEl.setAttribute('part', 'title');
    titleEl.textContent = displayTitle;
    infoBox.appendChild(titleEl);

    const metaEl = document.createElement('div');
    metaEl.className = 'meta';
    metaEl.setAttribute('part', 'meta');
    if (pack) {
      metaEl.textContent = formatTemplate(L.packMeta, {
        count: info.soundNames.length,
        wave: pack.wave
      });
    } else {
      metaEl.textContent = info.withdrawn ? L.withdrawn : L.packUnavailable;
    }
    infoBox.appendChild(metaEl);
    head.appendChild(infoBox);

    if (pack && this.hasAttribute('show-apply')) {
      const applied = this.hasAttribute('applied');
      const applyBtn = document.createElement('button');
      applyBtn.type = 'button';
      applyBtn.className = 'apply-btn';
      applyBtn.setAttribute('part', 'apply-button');
      applyBtn.disabled = applied;
      applyBtn.textContent = applied ? L.applied : L.apply;
      applyBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (applyBtn.disabled) return;
        this._emit('nokakoi-sfx-apply', {
          type: 'pack',
          info: this.info,
          pack,
          event: this._eventRaw
        });
      });
      head.appendChild(applyBtn);
    }

    body.appendChild(head);

    if (pack && info.soundNames.length) {
      const soundsEl = document.createElement('div');
      soundsEl.className = 'sounds';
      soundsEl.setAttribute('part', 'sounds');
      soundsEl.setAttribute('role', 'group');
      soundsEl.setAttribute('aria-label', L.preview + ': ' + displayTitle);

      for (const name of info.soundNames) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sound-btn';
        if (this._auditionSound === name) btn.classList.add('playing');
        btn.setAttribute('part', 'sound-button');
        btn.dataset.sound = name;
        const soundTitle = (L.soundLabels && L.soundLabels[name]) || name;
        const aria = L.preview + ': ' + soundTitle;
        btn.setAttribute('aria-label', aria);
        btn.setAttribute('title', aria);
        btn.textContent = '▶ ' + name;
        btn.addEventListener('click', (e) => {
          e.preventDefault();
          e.stopPropagation();
          this.playSound(name);
        });
        soundsEl.appendChild(btn);
      }

      body.appendChild(soundsEl);
    }
  }
}

/**
 * Register the <nokakoi-sfx-card> custom element (idempotent).
 */
export function defineNokakoiSfxCard(tagName = 'nokakoi-sfx-card') {
  if (typeof customElements === 'undefined') return null;
  const existing = customElements.get(tagName);
  if (!existing) {
    customElements.define(tagName, NokakoiSfxCardElement);
    return NokakoiSfxCardElement;
  }
  return existing;
}

defineNokakoiSfxCard();
