import { escapeHtml } from './utils.js';
import { t } from './i18n.js';

export const SFX_GALLERY_BASE_URL = 'https://nokakoi.com/docs/sfx/gallery/';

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

function findDTagValue(event) {
  if (!event || !Array.isArray(event.tags)) return '';
  for (const tag of event.tags) {
    if (Array.isArray(tag) && tag[0] === 'd' && typeof tag[1] === 'string') {
      return tag[1];
    }
  }
  return '';
}

function inspectSfxTypeFromTag(event) {
  if (!event || Number(event.kind) !== 30078 || !Array.isArray(event.tags)) return null;
  const identifier = findDTagValue(event);
  if (identifier.startsWith('sfx-song/')) {
    const name = identifier.slice('sfx-song/'.length).trim();
    return name ? { type: 'song', identifier, name } : null;
  }
  if (identifier.startsWith('sfx-pack/')) {
    const name = identifier.slice('sfx-pack/'.length).trim();
    return name ? { type: 'pack', identifier, name } : null;
  }
  return null;
}

function hasPlayableContent(event, type) {
  if (!event || typeof event.content !== 'string') return false;
  let parsed;
  try {
    parsed = JSON.parse(event.content);
  } catch (_e) {
    return false;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return false;
  if (type === 'song') {
    return Array.isArray(parsed.tracks) && parsed.tracks.length > 0;
  }
  if (type === 'pack') {
    return !!(parsed.sounds && typeof parsed.sounds === 'object' && !Array.isArray(parsed.sounds) && Object.keys(parsed.sounds).length > 0);
  }
  return false;
}

function resolveI18nText(key, fallback, params) {
  const translated = t(key, params);
  if (typeof translated === 'string' && translated && translated !== key) {
    return translated;
  }
  let out = String(fallback || '');
  if (params && typeof params === 'object') {
    for (const [k, v] of Object.entries(params)) {
      out = out.replaceAll('{' + k + '}', String(v));
    }
  }
  return out;
}

function sanitizeRelayHints(relays) {
  const out = [];
  if (!Array.isArray(relays)) return out;
  for (const r of relays) {
    const url = typeof r === 'string' ? r.trim() : (r && typeof r === 'object' ? String(r.url || r.relay || '').trim() : '');
    if (/^wss?:\/\//i.test(url) && url.length <= 255 && !out.includes(url)) out.push(url);
    if (out.length >= 3) break;
  }
  return out;
}

/**
 * kind:30078 の sfx-song / sfx-pack イベントから NIP-19 naddr を生成する。
 * リレーヒントは options.relays、無ければ event.seenOn（実際に見えたリレー）から最大3つ。
 * ヒントなしだと作者リレーにしかない曲が解決できないことがある。
 */
export function encodeSfxNaddr(event, options = {}) {
  const tagInfo = inspectSfxTypeFromTag(event);
  if (!tagInfo) return '';
  const pubkeyBytes = hexToBytes(event.pubkey);
  if (!pubkeyBytes) return '';
  const idBytes = encodeUtf8Bytes(tagInfo.identifier);
  if (idBytes.length > 255) return '';

  const kind = 30078;
  const tlv = [];
  tlv.push(0, idBytes.length);
  for (let i = 0; i < idBytes.length; i++) tlv.push(idBytes[i]);
  const hints = sanitizeRelayHints(
    (options && Array.isArray(options.relays) && options.relays.length) ? options.relays : (event && event.seenOn)
  );
  for (const hint of hints) {
    const rb = encodeUtf8Bytes(hint);
    if (rb.length > 255) continue;
    tlv.push(1, rb.length);
    for (let i = 0; i < rb.length; i++) tlv.push(rb[i]);
  }
  tlv.push(2, 32);
  for (let i = 0; i < 32; i++) tlv.push(pubkeyBytes[i]);
  tlv.push(3, 4, (kind >>> 24) & 0xff, (kind >>> 16) & 0xff, (kind >>> 8) & 0xff, kind & 0xff);

  const words = convertBits(tlv, 8, 5, true);
  if (!words) return '';
  return bech32Encode('naddr', words);
}

/**
 * 再生可能な kind:30078 sfx-song / sfx-pack イベントのギャラリー単曲 URL を組み立てる
 */
export function buildSfxGalleryUrl(event, options = {}) {
  const baseUrl = (options && typeof options.baseUrl === 'string' && options.baseUrl.trim()) || SFX_GALLERY_BASE_URL;
  if (!/^https?:\/\//i.test(baseUrl)) return '';
  const tagInfo = inspectSfxTypeFromTag(event);
  if (!tagInfo) return '';
  const info = options && options.info;
  if (info) {
    if (info.withdrawn || (!info.song && !info.pack)) return '';
  } else if (!hasPlayableContent(event, tagInfo.type)) {
    return '';
  }
  const naddr = encodeSfxNaddr(event, options);
  if (!naddr) return '';
  const paramName = tagInfo.type === 'pack' ? 'pack' : 'song';
  const sep = baseUrl.includes('?') ? '&' : '?';
  return baseUrl + sep + paramName + '=' + encodeURIComponent(naddr);
}

/**
 * カード右上用のギャラリーリンク <a> HTML を生成する
 */
export function renderSfxGalleryLinkHtml(event, options = {}) {
  const url = buildSfxGalleryUrl(event, options);
  if (!url) return '';
  const labelText = resolveI18nText('sfx.galleryLink', '↗');
  const titleAttr = resolveI18nText('sfx.openInGallery', 'nokakoi SFX ギャラリーで開く');
  const itemTitle = options && typeof options.title === 'string' ? options.title.trim() : '';
  const ariaLabel = itemTitle
    ? resolveI18nText('sfx.openInGalleryLabel', '{title} を nokakoi SFX ギャラリーで開く', { title: itemTitle })
    : titleAttr;
  const extraClass = options && typeof options.className === 'string' && options.className.trim()
    ? ' ' + escapeHtml(options.className.trim())
    : '';
  return '<a class="sfx-gallery-link' + extraClass + '"' +
    ' href="' + escapeHtml(url) + '"' +
    ' target="_blank"' +
    ' rel="noopener noreferrer"' +
    ' title="' + escapeHtml(titleAttr) + '"' +
    ' aria-label="' + escapeHtml(ariaLabel) + '">' +
    escapeHtml(labelText) +
    '</a>';
}
