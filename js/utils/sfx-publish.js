import { sanitizeSfxSong } from './sfx-song.js';
import { sanitizeSfxPack } from './famicom-sfx.js';

// nokakoi から sfx-pack / sfx-song を直接公開するための準備処理。
// 検証はカード表示と同じ sanitize 関数を再利用し、公開イベントの下書きまでを
// 純粋関数で組み立てる（署名・送信は js/core/replaceable-event.js が担う）。

export const SFX_PUBLISH_MARKER = 'nokakoi-sfx';
export const SFX_PUBLISH_NAME_RE = /^[a-z0-9]+([-_]+[a-z0-9]+)*$/;

function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (value && typeof value === 'object') {
    return '{' + Object.keys(value).sort().map((k) => JSON.stringify(k) + ':' + canonical(value[k])).join(',') + '}';
  }
  return JSON.stringify(value);
}

function extractContentObject(parsed) {
  if (parsed && typeof parsed === 'object' && typeof parsed.content === 'string' &&
      !parsed.tracks && !parsed.sounds) {
    try { return JSON.parse(parsed.content); } catch (e) { return null; }
  }
  return parsed;
}

// type: 'song' | 'pack'。name は d 識別子の <名前> 部分。
// 成功時は公開に使える要約と content 文字列を返し、失敗時は理由キーを返す。
export function prepareSfxPublish(type, name, rawText) {
  const kind = type === 'pack' ? 'pack' : 'song';
  const trimmedName = typeof name === 'string' ? name.trim() : '';
  if (!SFX_PUBLISH_NAME_RE.test(trimmedName)) return { ok: false, error: 'invalid-name' };

  let parsed;
  try {
    parsed = JSON.parse(String(rawText || ''));
  } catch (e) {
    return { ok: false, error: 'invalid-json' };
  }
  const inputObj = extractContentObject(parsed);
  if (!inputObj || typeof inputObj !== 'object') return { ok: false, error: 'invalid-content' };

  let contentObj;
  let summary;
  if (kind === 'song') {
    const song = sanitizeSfxSong(inputObj);
    if (!song) return { ok: false, error: 'invalid-content' };
    contentObj = { version: 1, title: song.title, bpm: song.bpm, loop: song.loop, tracks: song.tracks };
    if (song.collab) contentObj.collab = true;
    summary = {
      title: song.title,
      bpm: song.bpm,
      beats: song.beats,
      durationSec: song.durationSec,
      trackCount: song.tracks.length
    };
  } else {
    const pack = sanitizeSfxPack(inputObj);
    if (!pack) return { ok: false, error: 'invalid-content' };
    contentObj = pack;
    summary = {
      title: pack.title,
      soundCount: Object.keys(pack.sounds).length,
      wave: pack.wave
    };
  }

  return {
    ok: true,
    type: kind,
    name: trimmedName,
    dTag: (kind === 'song' ? 'sfx-song/' : 'sfx-pack/') + trimmedName,
    content: JSON.stringify(contentObj),
    normalized: canonical(inputObj) !== canonical(contentObj),
    summary
  };
}

export function buildSfxPublishDraft(prepared, pubkey) {
  const tags = [['d', prepared.dTag], ['t', SFX_PUBLISH_MARKER]];
  // コラボ可の曲は JP-NIPs JP-03 の発見タグも併記する（nokakoi-sfx は発見の正本のまま）
  if (prepared.type === 'song') {
    try {
      if (JSON.parse(prepared.content).collab === true) tags.push(['t', 'sfx-song']);
    } catch { /* content は prepare 側で検証済み */ }
  }
  return {
    kind: 30078,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content: prepared.content,
    pubkey: pubkey || ''
  };
}
