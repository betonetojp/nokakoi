import {
  sanitizeSfxSong,
  getSfxSongEventInfo,
  rawSfxSongBpm,
  rawSfxSongCollab
} from './sfx-song.js';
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
// rawBpm は貼り付けた JSON に書かれたままの bpm（フォーク公開の JP-04
// 生値比較用。content に書かれる bpm は sanitize 済みの summary.bpm）。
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
  let rawBpm = null;
  if (kind === 'song') {
    const song = sanitizeSfxSong(inputObj);
    if (!song) return { ok: false, error: 'invalid-content' };
    rawBpm = (typeof inputObj.bpm === 'number' && Number.isFinite(inputObj.bpm)) ? inputObj.bpm : null;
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
    summary,
    rawBpm
  };
}

// ===== JP-04 フォーク公開 =====
// フォーク元 naddr を読み取る。decode は nip19.decode 相当の関数
// （{ type, data } を返し、不正なら例外）。'nostr:' 接頭辞も受け付ける。
export function parseForkSourceNaddr(text, decode) {
  const invalid = { ok: false, error: 'fork-invalid-naddr' };
  if (typeof decode !== 'function') return invalid;
  let raw = typeof text === 'string' ? text.trim() : '';
  if (/^nostr:/i.test(raw)) raw = raw.slice('nostr:'.length).trim();
  if (!raw) return invalid;
  let decoded;
  try {
    decoded = decode(raw);
  } catch (e) {
    return invalid;
  }
  if (!decoded || decoded.type !== 'naddr' || !decoded.data) return invalid;
  const data = decoded.data;
  if (Number(data.kind) !== 30078) return invalid;
  const pubkey = typeof data.pubkey === 'string' ? data.pubkey.toLowerCase() : '';
  if (!/^[0-9a-f]{64}$/.test(pubkey)) return invalid;
  const identifier = typeof data.identifier === 'string' ? data.identifier : '';
  if (!identifier.startsWith('sfx-song/')) return invalid;
  const name = identifier.slice('sfx-song/'.length);
  if (!name || name.includes('/')) return invalid;
  return {
    ok: true,
    pubkey,
    identifier,
    name,
    relays: Array.isArray(data.relays) ? data.relays.filter((r) => typeof r === 'string') : []
  };
}

function dTagValueOf(event) {
  if (!event || !Array.isArray(event.tags)) return '';
  const tag = event.tags.find((t) => Array.isArray(t) && t[0] === 'd' && typeof t[1] === 'string');
  return tag ? tag[1] : '';
}

// スタジオのフォーク公開と同じタグ列を作る（e root / e parent / a / p）。
// root と parent が同一イベントのときは root の p を重ねない。
export function buildForkTags(parentEv, rootEv, hint) {
  const parentD = dTagValueOf(parentEv);
  if (!parentEv || !rootEv || !parentD) return [];
  const relayHint = typeof hint === 'string' ? hint : '';
  const tags = [
    ['e', String(rootEv.id || '').toLowerCase(), relayHint, 'root'],
    ['e', String(parentEv.id || '').toLowerCase(), relayHint, 'parent'],
    ['a', '30078:' + parentEv.pubkey + ':' + parentD, relayHint],
    ['p', parentEv.pubkey]
  ];
  if (rootEv.pubkey !== parentEv.pubkey) tags.push(['p', rootEv.pubkey]);
  return tags;
}

// フォーク公開の検証（取得済みイベントに対する純粋判定）。
// ctx: { parentEv, rootEv, rootLatestEv, signerPubkey }
// - rootEv 省略時は parentEv が大元。rootLatestEv は「大元の最新版」
//   （明示的に null なら最新版を確認できなかったものとして collab 不成立）。
// bpm は JP-04 と同じく content の生値で比べる。公開される content の
// bpm（sanitize 済み）も大元の生値と一致しないと再生側で無効になるため、
// 丸め・クランプでずれる場合も不一致として弾く。
export function validateForkPublishInputs(prepared, ctx = {}) {
  const parentEv = ctx.parentEv || null;
  if (!prepared || prepared.type !== 'song') return { ok: false, error: 'fork-parent-invalid' };
  if (!parentEv) return { ok: false, error: 'fork-parent-not-found' };

  const parentInfo = getSfxSongEventInfo(parentEv);
  if (!parentInfo || !parentInfo.song || parentInfo.withdrawn) {
    return { ok: false, error: 'fork-parent-invalid' };
  }
  const rootEv = ctx.rootEv || parentEv;
  const rootInfo = getSfxSongEventInfo(rootEv);
  if (!rootInfo || !rootInfo.song || rootInfo.withdrawn) {
    return { ok: false, error: 'fork-parent-invalid' };
  }

  const latestRootEv = Object.prototype.hasOwnProperty.call(ctx, 'rootLatestEv')
    ? ctx.rootLatestEv
    : rootEv;
  if (!latestRootEv || !rawSfxSongCollab(latestRootEv)) {
    return { ok: false, error: 'fork-root-not-collab' };
  }

  const rootRawBpm = rawSfxSongBpm(rootEv);
  if (rootRawBpm === null) return { ok: false, error: 'fork-parent-invalid' };
  const parentRawBpm = rawSfxSongBpm(parentEv);
  const pastedRawBpm = typeof prepared.rawBpm === 'number' ? prepared.rawBpm : null;
  const publishedBpm = prepared.summary && typeof prepared.summary.bpm === 'number'
    ? prepared.summary.bpm
    : null;
  if (parentRawBpm !== rootRawBpm ||
      pastedRawBpm !== rootRawBpm || publishedBpm !== rootRawBpm) {
    return { ok: false, error: 'fork-bpm-mismatch', rootBpm: rootRawBpm };
  }

  const signer = typeof ctx.signerPubkey === 'string' ? ctx.signerPubkey.toLowerCase() : '';
  if (signer) {
    const sameAsParent = signer === String(parentEv.pubkey || '').toLowerCase() &&
      prepared.name === parentInfo.name;
    const sameAsRoot = signer === String(rootEv.pubkey || '').toLowerCase() &&
      prepared.name === rootInfo.name;
    if (sameAsParent || sameAsRoot) return { ok: false, error: 'fork-same-name' };
  }

  if (!prepared.summary || !(prepared.summary.trackCount > 0)) {
    return { ok: false, error: 'fork-no-tracks' };
  }

  return {
    ok: true,
    fork: {
      rootId: String(rootEv.id || '').toLowerCase(),
      parentId: String(parentEv.id || '').toLowerCase(),
      rootPubkey: rootEv.pubkey,
      parentPubkey: parentEv.pubkey,
      parentD: dTagValueOf(parentEv),
      rootName: rootInfo.name,
      rootTitle: rootInfo.title,
      parentName: parentInfo.name,
      parentTitle: parentInfo.title,
      rootBpm: rootRawBpm
    }
  };
}

export function buildSfxPublishDraft(prepared, pubkey, forkTags) {
  const tags = [['d', prepared.dTag], ['t', SFX_PUBLISH_MARKER]];
  // 曲は JP-NIPs JP-03 の発見タグ sfx-song を全曲に併記する
  // （nokakoi-sfx はパックと共通の互換マーカーとして残す）
  if (prepared.type === 'song') tags.push(['t', 'sfx-song']);
  // フォーク曲は JP-04 の参照タグ（buildForkTags）を後ろに足す
  if (Array.isArray(forkTags)) {
    for (const tag of forkTags) {
      if (Array.isArray(tag) && tag.length) tags.push(tag.slice());
    }
  }
  return {
    kind: 30078,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content: prepared.content,
    pubkey: pubkey || ''
  };
}
