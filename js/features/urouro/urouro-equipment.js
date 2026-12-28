// ============================================================================
// うろうろ装備ドロップ: アイテムカタログと状態の検証・抽選
//
// ドロップは端末ローカル（位置シミュレーションが端末ごとに違うため、
// 他のユーザーと取り合いにならない）。拾うとその場で装備し、装備の見た目
// だけを kind:30078 d=urouro/profile で共有する。
// 描画は絵文字オーバーレイ。機種で絵柄は変わるので、シルエットが安定した
// 絵文字だけを選び、位置・大きさはスロットごとに固定する。
// ============================================================================

import { UROURO_BETA, UROURO_PROFILE_D_TAG, UROURO_STORAGE_SUFFIX } from './urouro-env.js';
import {
  mergeInvestment,
  mergeInvestmentMonthly,
  refreshInvestmentMonthly,
  sanitizeInvestment
} from './urouro-investment.js';
import {
  mergeLottery,
  mergeLotteryCumulative,
  refreshLotteryCumulative,
  sanitizeLottery
} from './urouro-lottery.js';

export const UROURO_EQUIPMENT_KIND = 30078;
// kind:30078 は他アプリと共用なので、d タグはアプリ名で名前空間を切る。
// 旧名は読み取りだけ対応し、公開は新名のみ（移行は自然に進む）。
// ベータ環境は別の d タグに保存し、本番データと混ぜない。
export const UROURO_EQUIPMENT_D_TAG = UROURO_PROFILE_D_TAG;
export const UROURO_EQUIPMENT_LEGACY_D_TAG = UROURO_BETA
  ? UROURO_PROFILE_D_TAG
  : 'urouro/profile';

// 端末ローカルの装備キャッシュキー。ベータは接尾辞で分けて新規スタートにする。
export function urouroEquipmentStorageKey(pubkey) {
  return `urouro-equipment${UROURO_STORAGE_SUFFIX}:${pubkey}`;
}

// 端末ローカルの実績帳キー。ベータは接尾辞で分けて新規スタートにする
// （分けないと、分離前のテスト環境で解除した実績とカウンタが
// ベータへ持ち込まれ、profile-beta へも書き込まれてしまう）。
export function urouroAchievementsStorageKey(pubkey) {
  return `urouro-achievements${UROURO_STORAGE_SUFFIX}:${pubkey}`;
}
export const UROURO_EQUIPMENT_SLOTS = ['head', 'hand', 'companion'];

// 顔枠（買い切りで付け替えできる見た目）。square は既定で全員所持扱い。
// 形を増やすときはここに足す（価格・描画クラス is-<id> を対応させる）。
export const UROURO_FACE_FRAMES = [
  { id: 'square', price: 0 },
  { id: 'heart', price: 300 },
  { id: 'star', price: 500 },
  { id: 'circle', price: 1000 }
];
export const UROURO_FACE_FRAME_DEFAULT = 'square';

export function getUrouroFaceFrame(frameId) {
  return UROURO_FACE_FRAMES.find(f => f.id === String(frameId || '')) || null;
}

/** 顔枠状態を検証する。current は所持している形（square は常に可）だけ */
export function sanitizeFaceFrame(input) {
  const owned = [];
  if (input && Array.isArray(input.owned)) {
    for (const id of input.owned) {
      const frame = getUrouroFaceFrame(id);
      if (frame && frame.id !== UROURO_FACE_FRAME_DEFAULT && !owned.includes(frame.id)) {
        owned.push(frame.id);
      }
    }
  }
  const wanted = input && typeof input.current === 'string' ? input.current : '';
  const current = wanted === UROURO_FACE_FRAME_DEFAULT || owned.includes(wanted)
    ? wanted
    : UROURO_FACE_FRAME_DEFAULT;
  return { owned, current };
}

/** 顔枠を端末間で統合する。所持は和集合、現在の形は新しい方 */
export function mergeFaceFrame(local, remote, localAt = 0, remoteAt = 0) {
  const l = sanitizeFaceFrame(local);
  const r = sanitizeFaceFrame(remote);
  const owned = [...l.owned];
  for (const id of r.owned) if (!owned.includes(id)) owned.push(id);
  const wanted = remoteAt > localAt ? r.current : l.current;
  return sanitizeFaceFrame({ owned, current: wanted });
}

// 季節イベント: 期間中だけ限定アイテムがドロップする。逃すと次は1年後。
// from / to は [月, 日]（両端含む）。年をまたぐ期間（正月など）も書ける。
export const UROURO_SEASONAL_EVENTS = [
  { id: 'christmas', from: [12, 20], to: [12, 25] },
  // 正月（12/26〜1/7）。干支のお供（ひつじ＝2027年未年）は年替わりで差し替える
  { id: 'newyear', from: [12, 26], to: [1, 7] }
];

/** その日に開催中の季節イベント id の集合 */
export function activeSeasonalEvents(date = new Date()) {
  const md = (date.getMonth() + 1) * 100 + date.getDate();
  const active = new Set();
  for (const ev of UROURO_SEASONAL_EVENTS) {
    const from = ev.from[0] * 100 + ev.from[1];
    const to = ev.to[0] * 100 + ev.to[1];
    const inWindow = from <= to
      ? md >= from && md <= to
      : md >= from || md <= to;
    if (inWindow) active.add(ev.id);
  }
  return active;
}

// rarity: common / rare / super / epic / legendary。条件で重みが変わる（pickDropItem 参照）。
// 5段階: ★グレー / ★★空色 / ★★★黄色 / ★★★★紫（お供） / ★★★★★橙（王冠だけ）
// event: 季節イベント限定（期間外はドロップしない。拾ったものは装備し続けられる）
// render: 装備時の位置微調整（dx, dy は px、size は font-size、rotate は deg）
export const UROURO_ITEMS = [
  // --- 頭 ---
  { id: 'straw-hat', yomi: 'むぎわらぼうし', slot: 'head', emoji: '👒', rarity: 'common', render: { dx: 0, dy: 0, size: 34, rotate: -6 } },
  { id: 'cap', yomi: 'きゃっぷ', slot: 'head', emoji: '🧢', rarity: 'common', render: { dx: 2, dy: 2, size: 30, rotate: 4 } },
  { id: 'sakura', yomi: 'さくらのかみかざり', slot: 'head', emoji: '🌸', rarity: 'common', render: { dx: 14, dy: 4, size: 22, rotate: 0 } },
  { id: 'star-hairpin', yomi: 'ほしのかみかざり', slot: 'head', emoji: '⭐', rarity: 'super', render: { dx: -14, dy: 2, size: 22, rotate: -12 } },
  { id: 'top-hat', yomi: 'しるくはっと', slot: 'head', emoji: '🎩', rarity: 'rare', render: { dx: 0, dy: -2, size: 32, rotate: -4 } },
  { id: 'crown', yomi: 'おうかん', slot: 'head', emoji: '👑', rarity: 'legendary', render: { dx: 0, dy: 0, size: 32, rotate: 0 } },
  // --- 手持ち ---
  { id: 'balloon', yomi: 'ふうせん', slot: 'hand', emoji: '🎈', rarity: 'common', render: { dx: 0, dy: -16, size: 30, rotate: 0 } },
  { id: 'flag', yomi: 'はた', slot: 'hand', emoji: '🚩', rarity: 'common', render: { dx: 0, dy: -6, size: 28, rotate: 0 } },
  { id: 'umbrella', yomi: 'かさ', slot: 'hand', emoji: '☂️', rarity: 'common', render: { dx: 0, dy: -4, size: 30, rotate: -24 } },
  { id: 'lantern', yomi: 'らんたん', slot: 'hand', emoji: '🏮', rarity: 'super', render: { dx: 0, dy: -2, size: 30, rotate: 0 } },
  { id: 'microphone', yomi: 'まいく', slot: 'hand', emoji: '🎤', rarity: 'super', render: { dx: 0, dy: 0, size: 26, rotate: -10 } },
  { id: 'teddy', yomi: 'ちいさいくま', slot: 'hand', emoji: '🧸', rarity: 'super', render: { dx: 0, dy: 0, size: 28, rotate: 0 } },
  // --- お供（1匹だけ連れて歩ける） ---
  { id: 'cat', yomi: 'ねこ', slot: 'companion', emoji: '🐈', rarity: 'epic', render: { size: 27, face: 'left' } },
  { id: 'dog', yomi: 'いぬ', slot: 'companion', emoji: '🐕', rarity: 'epic', render: { size: 27, face: 'left' } },
  { id: 'bird', yomi: 'ことり', slot: 'companion', emoji: '🐦', rarity: 'epic', render: { size: 23, face: 'left' } },
  { id: 'owl', yomi: 'ふくろう', slot: 'companion', emoji: '🦉', rarity: 'epic', render: { size: 25, face: 'front' } },
  // かたつむりは Windows/Android が左向き、Apple 系だけ右向き（実機確認済み）
  { id: 'snail', yomi: 'かたつむり', slot: 'companion', emoji: '🐌', rarity: 'epic', render: { size: 25, face: 'left', faceApple: 'right' } },
  // --- クリスマス限定（12/20〜12/25） ---
  { id: 'reindeer-hat', yomi: 'となかいぼうし', slot: 'head', emoji: '🦌', rarity: 'rare', event: 'christmas', render: { dx: 0, dy: -2, size: 28, rotate: 0 } },
  { id: 'christmas-tree', yomi: 'くりすますつりー', slot: 'hand', emoji: '🎄', rarity: 'common', event: 'christmas', render: { dx: 0, dy: -8, size: 30, rotate: 0 } },
  { id: 'present', yomi: 'ぷれぜんと', slot: 'hand', emoji: '🎁', rarity: 'common', event: 'christmas', render: { dx: 0, dy: 0, size: 28, rotate: 0 } },
  { id: 'bell', yomi: 'べる', slot: 'hand', emoji: '🔔', rarity: 'rare', event: 'christmas', render: { dx: 0, dy: 0, size: 26, rotate: 10 } },
  { id: 'snowman', yomi: 'ゆきだるま', slot: 'companion', emoji: '⛄', rarity: 'epic', event: 'christmas', render: { size: 27, face: 'front' } },
  // --- 正月限定（12/26〜1/7）。クリスマスと同型: 頭rare／手持ちcommon×2／手持ちrare／お供epic ---
  { id: 'kagami-mochi', yomi: 'かがみもち', slot: 'head', emoji: '🍊', rarity: 'rare', event: 'newyear', render: { dx: 0, dy: -2, size: 28, rotate: 0 } },
  { id: 'hagoita', yomi: 'はごいた', slot: 'hand', emoji: '🏸', rarity: 'common', event: 'newyear', render: { dx: 0, dy: -4, size: 28, rotate: -10 } },
  { id: 'fukubukuro', yomi: 'ふくぶくろ', slot: 'hand', emoji: '🛍️', rarity: 'common', event: 'newyear', render: { dx: 0, dy: 0, size: 28, rotate: 0 } },
  { id: 'hamaya', yomi: 'はまや', slot: 'hand', emoji: '🏹', rarity: 'rare', event: 'newyear', render: { dx: 0, dy: 0, size: 28, rotate: 0 } },
  { id: 'sheep', yomi: 'ひつじ', slot: 'companion', emoji: '🐑', rarity: 'epic', event: 'newyear', render: { size: 27, face: 'left' } },
  // --- 年末宝くじの景品（ドロップには出ない。描画は券の形＋色分け） ---
  { id: 'lottery-gold', yomi: 'きんのうろくじ', slot: 'hand', emoji: '🎫', rarity: 'legendary', lottery: true, draw: 'ticket-gold', render: { dx: 0, dy: 0, size: 30, rotate: -8 } },
  { id: 'lottery-silver', yomi: 'ぎんのうろくじ', slot: 'hand', emoji: '🎫', rarity: 'epic', lottery: true, draw: 'ticket-silver', render: { dx: 0, dy: 0, size: 30, rotate: -8 } },
  { id: 'lottery-bronze', yomi: 'どうのうろくじ', slot: 'hand', emoji: '🎫', rarity: 'super', lottery: true, draw: 'ticket-bronze', render: { dx: 0, dy: 0, size: 30, rotate: -8 } },
  { id: 'lottery-hazure', yomi: 'はずれうろくじ', slot: 'hand', emoji: '🎫', rarity: 'common', lottery: true, draw: 'ticket-hazure', render: { dx: 0, dy: 0, size: 30, rotate: -8 } },
  // --- うろずもう報酬帽子（ドロップには出ない。描画SVG、位置は試作初版から8px下げ） ---
  { id: 'sumo-hachimaki', yomi: 'はちまき', slot: 'head', emoji: '🎌', rarity: 'super', reward: true, draw: 'sumo-hachimaki', render: { dx: 0, dy: 8, size: 56, rotate: 0 } },
  { id: 'sumo-eboshi', yomi: 'えぼし', slot: 'head', emoji: '🎩', rarity: 'epic', reward: true, draw: 'sumo-eboshi', render: { dx: 0, dy: -8, size: 46, rotate: 0 } },
  { id: 'sumo-tsuna', yomi: 'よこづなのつな', slot: 'head', emoji: '⛩️', rarity: 'legendary', reward: true, draw: 'sumo-tsuna', render: { dx: 0, dy: 8, size: 54, rotate: 0 } }
];

// うろずもう報酬帽子の描画（絵文字ではなくSVG。顔44pxに合わせた形）
export function sumoHatSvg(draw) {
  if (draw === 'sumo-hachimaki') return '<svg viewBox="0 0 60 24" width="100%" height="100%" aria-hidden="true"><path d="M6 9 Q30 5 50 9 L50 16 Q30 12 6 16 Z" fill="#2f6fb2" stroke="#1d4e7e" stroke-width="1.8"/><circle cx="28" cy="12" r="5" fill="#fff"/><text x="28" y="15.5" text-anchor="middle" font-size="8" font-weight="700" fill="#2f6fb2">う</text><path d="M50 10 l8-3 -2 5 2 5 -8-3" fill="#2f6fb2" stroke="#1d4e7e" stroke-width="1.5" stroke-linejoin="round"/></svg>';
  if (draw === 'sumo-eboshi') return '<svg viewBox="0 0 48 48" width="100%" height="100%" aria-hidden="true"><path d="M11 40 L17 8 Q24 2 31 8 L37 40 Z" fill="#22242a" stroke="#000" stroke-width="1.8"/><path d="M6 40 Q24 35 42 40 L42 44 Q24 40 6 44 Z" fill="#22242a"/><path d="M16 38 Q24 42 32 38" fill="none" stroke="#c9a227" stroke-width="2.2"/></svg>';
  if (draw === 'sumo-tsuna') return '<svg viewBox="0 0 60 28" width="100%" height="100%" aria-hidden="true"><path d="M4 9 Q30 3 56 9 L56 17 Q30 11 4 17 Z" fill="#f3e8c8" stroke="#a98f4e" stroke-width="2"/><path d="M8 13 l2 7 M52 13 l-2 7" stroke="#e8d9ae" stroke-width="4.5" stroke-linecap="round"/><path d="M10 20 l-4 6 8 0 Z M50 20 l-4 6 8 0 Z" fill="#fff" stroke="#a98f4e" stroke-width="1.4"/><circle cx="30" cy="11" r="4" fill="#c9a227" stroke="#8f7214" stroke-width="1.3"/></svg>';
  return '';
}


// --- カバン・図鑑のページ分けと並び順 ---
export const UROURO_ITEM_PAGE_SIZE = 9;
export const UROURO_ITEM_CATEGORIES = ['head', 'hand', 'companion'];
export const UROURO_ZUKAN_SORTS = ['added', 'category', 'name', 'rarity'];
const UROURO_RARITY_RANK = { common: 0, rare: 1, super: 2, epic: 3, legendary: 4 };

/** 図鑑の並び替え。added=カタログ（追加）順、category=部位順（部位内は追加順）、
 *  name=名前順（日本語は読み仮名の50音順、英語は英名順）、rarity=レア度の高い順 */
export function sortZukanItems(items, mode, nameOf, lang = 'ja') {
  const list = [...items];
  if (mode === 'category') {
    return list.sort((a, b) =>
      UROURO_ITEM_CATEGORIES.indexOf(a.slot) - UROURO_ITEM_CATEGORIES.indexOf(b.slot));
  }
  if (mode === 'name') {
    const key = lang === 'en' ? (item) => nameOf(item) : (item) => item.yomi || nameOf(item);
    return list.sort((a, b) => key(a).localeCompare(key(b), lang === 'en' ? 'en' : 'ja'));
  }
  if (mode === 'rarity') {
    return list.sort((a, b) => (UROURO_RARITY_RANK[b.rarity] || 0) - (UROURO_RARITY_RANK[a.rarity] || 0));
  }
  return list;
}

/** 9枠ずつのページに割る（空なら空配列） */
export function paginateItems(entries, size = UROURO_ITEM_PAGE_SIZE) {
  const pages = [];
  for (let i = 0; i < entries.length; i += size) pages.push(entries.slice(i, i + size));
  return pages;
}

/** 部位カテゴリごとのページ。entries は slot を持つこと。空カテゴリは出さない */
export function categoryItemPages(entries) {
  const pages = [];
  for (const slot of UROURO_ITEM_CATEGORIES) {
    const inSlot = entries.filter(e => e.slot === slot);
    for (const chunk of paginateItems(inSlot)) pages.push({ slot, entries: chunk });
  }
  return pages;
}

const ITEM_BY_ID = new Map(UROURO_ITEMS.map(item => [item.id, item]));

export function getUrouroItem(itemId) {
  return ITEM_BY_ID.get(String(itemId || '')) || null;
}

// --- バッジを手に持つ ---
// 手持ち欄にはカタログのアイテム id の代わりにバッジ参照を入れられる。
// 形式: badge:30009:<発行者pubkey hex>:<dタグ>。画像は描画側が定義から解決する。
export const BADGE_HAND_PREFIX = 'badge:';
const BADGE_D_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;
const HEX64_PATTERN = /^[0-9a-f]{64}$/;

export function makeBadgeHandRef(issuerPubkey, d) {
  const issuer = String(issuerPubkey || '').toLowerCase();
  const dd = String(d || '');
  if (!HEX64_PATTERN.test(issuer) || !BADGE_D_PATTERN.test(dd)) return '';
  return `${BADGE_HAND_PREFIX}30009:${issuer}:${dd}`;
}

/** バッジ参照を { issuer, d } に分解する。不正なら null */
export function parseBadgeHandRef(value) {
  const s = String(value || '');
  if (!s.startsWith(BADGE_HAND_PREFIX)) return null;
  const parts = s.slice(BADGE_HAND_PREFIX.length).split(':');
  if (parts.length !== 3 || parts[0] !== '30009') return null;
  const issuer = parts[1].toLowerCase();
  const d = parts[2];
  if (!HEX64_PATTERN.test(issuer) || !BADGE_D_PATTERN.test(d)) return null;
  return { issuer, d };
}

export function isBadgeHandRef(value) {
  return parseBadgeHandRef(value) !== null;
}

/** バッジを持っている人が画像の代わりに🏅で表示するための手持ち値 */
export const BADGE_MEDAL_HAND = 'badge-medal';

/** kind:30008 の a タグ値（30009:<発行者pubkey>:<dタグ>）。不正なら '' */
export function profileBadgeATagValue(issuerPubkey, d) {
  const issuer = String(issuerPubkey || '').toLowerCase();
  const dd = String(d || '');
  if (!HEX64_PATTERN.test(issuer) || !BADGE_D_PATTERN.test(dd)) return '';
  return `30009:${issuer}:${dd}`;
}

function _isProfileBadgeATag(tag, aVal) {
  if (!Array.isArray(tag) || tag[0] !== 'a' || !tag[1]) return false;
  const parts = String(tag[1]).split(':');
  if (parts.length < 3 || parts[0] !== '30009') return false;
  return `30009:${parts[1].toLowerCase()}:${parts.slice(2).join(':')}` === aVal;
}

/**
 * 既存 kind:30008 のタグへバッジの a/e の組を足した新しいタグ列を返す。
 * 既存タグ（他のバッジ・未知のタグ）はそのまま残す。
 * 既に載っている・入力が不正な場合は null（発行不要）。
 */
export function addProfileBadgeTags(currentTags, badge) {
  const aVal = profileBadgeATagValue(badge && badge.issuer, badge && badge.d);
  const awardId = String((badge && badge.awardId) || '');
  if (!aVal || !HEX64_PATTERN.test(awardId)) return null;
  const tags = Array.isArray(currentTags)
    ? currentTags.filter(t => Array.isArray(t)).map(t => [...t])
    : [['d', 'profile_badges']];
  if (!tags.some(t => t[0] === 'd')) tags.unshift(['d', 'profile_badges']);
  if (tags.some(t => _isProfileBadgeATag(t, aVal))) return null;
  tags.push(['a', aVal]);
  tags.push(['e', awardId]);
  return tags;
}

/**
 * 既存 kind:30008 のタグからバッジの a/e の組をすべて外した新しいタグ列を返す。
 * 載っていない・入力が不正な場合は null（発行不要）。
 */
export function removeProfileBadgeTags(currentTags, badge) {
  const aVal = profileBadgeATagValue(badge && badge.issuer, badge && badge.d);
  if (!aVal || !Array.isArray(currentTags)) return null;
  const src = currentTags.filter(t => Array.isArray(t));
  const tags = [];
  let removed = false;
  for (let i = 0; i < src.length; i++) {
    if (_isProfileBadgeATag(src[i], aVal)) {
      removed = true;
      if (src[i + 1] && src[i + 1][0] === 'e') i += 1;
      continue;
    }
    tags.push([...src[i]]);
  }
  if (!removed) return null;
  if (!tags.some(t => t[0] === 'd')) tags.unshift(['d', 'profile_badges']);
  return tags;
}

/**
 * kind:30008 のバッジの並び順で、表示中のバッジ1件を前後へ1つ動かした新しいタグ列を返す。
 * direction は -1（前へ）/ +1（後へ）。表示中の並び（visibleBadges の順）で隣と入れ替える。
 * 表示されていない組（裏取りできなかった組など）と未知のタグは位置も中身もそのまま残す。
 * 端で動かせない・表示と土台が食い違う・入力が不正な場合は null（発行不要）。
 */
export function moveProfileBadgeTags(currentTags, badge, direction, visibleBadges) {
  const aVal = profileBadgeATagValue(badge && badge.issuer, badge && badge.d);
  if (!aVal || !Array.isArray(currentTags)) return null;
  if (direction !== -1 && direction !== 1) return null;
  const visibleVals = (Array.isArray(visibleBadges) ? visibleBadges : [])
    .map(b => profileBadgeATagValue(b && b.issuer, b && b.d))
    .filter(Boolean);
  const idx = visibleVals.indexOf(aVal);
  if (idx < 0) return null;
  const neighborIdx = idx + direction;
  if (neighborIdx < 0 || neighborIdx >= visibleVals.length) return null;
  const nextVals = [...visibleVals];
  [nextVals[idx], nextVals[neighborIdx]] = [nextVals[neighborIdx], nextVals[idx]];
  const visibleSet = new Set(visibleVals);
  // タグ列を「バッジの組（a＋続く e）」と「それ以外」に分ける
  const src = currentTags.filter(t => Array.isArray(t));
  const segments = [];
  for (let i = 0; i < src.length; i++) {
    const tag = src[i];
    let pairVal = '';
    if (tag[0] === 'a' && tag[1]) {
      const parts = String(tag[1]).split(':');
      if (parts.length >= 3 && parts[0] === '30009') {
        pairVal = `30009:${parts[1].toLowerCase()}:${parts.slice(2).join(':')}`;
      }
    }
    if (pairVal) {
      const pairTags = [[...tag]];
      if (src[i + 1] && src[i + 1][0] === 'e') {
        pairTags.push([...src[i + 1]]);
        i += 1;
      }
      segments.push({ pairVal, pairTags });
    } else {
      segments.push({ other: [...tag] });
    }
  }
  // 表示中の組が占める枠に、新しい並びの組を順に詰める
  const pairByVal = new Map();
  for (const seg of segments) {
    if (seg.pairVal && visibleSet.has(seg.pairVal) && !pairByVal.has(seg.pairVal)) {
      pairByVal.set(seg.pairVal, seg.pairTags);
    }
  }
  for (const val of visibleVals) {
    if (!pairByVal.has(val)) return null;
  }
  let fill = 0;
  const tags = [];
  for (const seg of segments) {
    if (seg.pairVal && visibleSet.has(seg.pairVal) && fill < nextVals.length) {
      for (const t of pairByVal.get(nextVals[fill])) tags.push([...t]);
      fill += 1;
    } else if (seg.pairVal) {
      for (const t of seg.pairTags) tags.push([...t]);
    } else {
      tags.push([...seg.other]);
    }
  }
  if (fill < nextVals.length) return null;
  if (!tags.some(t => t[0] === 'd')) tags.unshift(['d', 'profile_badges']);
  const same = tags.length === src.length
    && tags.every((t, i) => t.length === src[i].length && t.every((v, j) => v === src[i][j]));
  return same ? null : tags;
}

/** 授与イベント（kind:8）がそのバッジ定義を指しているか。a タグが無い授与は落とさない */
export function awardReferencesBadge(awardEvent, issuerPubkey, d) {
  const aVal = profileBadgeATagValue(issuerPubkey, d);
  if (!aVal) return false;
  const aTags = ((awardEvent && awardEvent.tags) || []).filter(t => Array.isArray(t) && t[0] === 'a' && t[1]);
  if (aTags.length === 0) return true;
  return aTags.some(t => _isProfileBadgeATag(t, aVal));
}

/** 装備状態を検証する。未知アイテム・スロット不一致は落とす（手持ちのバッジ参照は通す） */
export function sanitizeEquipped(input) {
  const equipped = {};
  if (!input || typeof input !== 'object') return equipped;
  for (const slot of UROURO_EQUIPMENT_SLOTS) {
    const item = getUrouroItem(input[slot]);
    if (item && item.slot === slot) {
      equipped[slot] = item.id;
    } else if (slot === 'hand' && (isBadgeHandRef(input[slot]) || input[slot] === BADGE_MEDAL_HAND)) {
      equipped[slot] = String(input[slot]);
    }
  }
  return equipped;
}

/** 所持リストを検証する（未知アイテム除去・重複除去） */
export const URO_COIN_DROP_ID = 'uro-coin';
// コイン画像（128px・量子化済みPNGを埋め込み。バイナリファイル追加なしで配れる）
export const URO_COIN_IMAGE_SRC =
  'data:image/png;base64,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';

// コインシャワー用コイン（赤。ウーロ残高のコインと見分けるため色違い）
export const URO_COIN_RED_IMAGE_SRC =
  'data:image/png;base64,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' +
  'AElFTkSuQmCC';
export const URO_CRACKER_PRICE = 3;
export const URO_FIREWORK_PRICE = 5;
export const URO_BONFIRE_PRICE = 10;

/** ウーロ残高のカウンタを検証する（異常値・Infinity の伝播を防ぐ上限付き） */
export const URO_COUNTER_MAX = 1_000_000_000;
export function sanitizeUro(input) {
  const clamp = (value) => {
    const n = Number(value);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.min(URO_COUNTER_MAX, Math.floor(n));
  };
  const earned = clamp(input && input.earned);
  const spent = clamp(input && input.spent);
  return { earned, spent: Math.min(spent, earned) };
}

export function uroBalance(uro) {
  const clean = sanitizeUro(uro);
  return clean.earned - clean.spent;
}

/** 重複アイテムを拾ったときのウーロ変換額 */
export function duplicateUroValue(item) {
  if (!item) return 1;
  if (item.rarity === 'epic' || item.rarity === 'legendary') return 3;
  if (item.rarity === 'rare' || item.rarity === 'super') return 2;
  return 1;
}

export function sanitizeAchievements(input) {
  if (!Array.isArray(input)) return [];
  const ids = [];
  for (const id of input) {
    if (typeof id !== 'string' || !/^[a-z0-9-]{1,40}$/.test(id)) continue;
    if (!ids.includes(id)) ids.push(id);
    if (ids.length >= 100) break;
  }
  return ids;
}

// 実績カウンタのうち端末間同期するもの（すれ違い回数は誰と何回かが
// 公開されてしまうので同期しない）。増えるだけの数字をキーごと max で統合する。
export const UROURO_COUNTER_KEYS = [
  'pickups', 'fireworks', 'bonfires', 'crackers',
  'plazaPosts', 'plazaReacts', 'shootingStars',
  'rainShelter', 'danceCircle', 'waveChain',
  // チュートリアル系（やったかどうかだけ。誰に・何を、は含まない）
  'signReads', 'historyOpens', 'notifOpens', 'jukeboxRequests', 'easyComposeClicks',
  'channelPosts', 'badgeEquips',
  // --- 遊び方カウンタ束（2026-12-18 決定）。数えるのは回数だけ。
  // 誰に・何を・どの投稿に、は一切含めない。Zap回数・金額、対人関係、
  // 投稿内容・曲名、言語・地域は数えない（既存の線引きを束全体に適用）。
  // A. スコープ（そのときの表示スコープで振り分ける）
  'homeActions', 'globalActions', 'scopeToggles',
  // B. アクション人気（送信した回数だけ。相手は含まない）
  'jumps', 'waves', 'runs', 'dances', 'highTouches', 'claps', 'snowballThrows', 'omikujiDraws',
  // C. 来訪・端末（滞在秒数は max 統合と相性が悪いので数えない）
  'plazaVisits', 'activeDays', 'visitsMobile', 'visitsDesktop',
  // D. 時間帯（空フェーズ別。時刻そのものは残さない）
  'actionsDawn', 'actionsDay', 'actionsDusk', 'actionsNight',
  // E. ジュークボックス（リクエスト時のモード別。既存 jukeboxRequests は互換で残す）
  'jukeboxRequestsAll', 'jukeboxRequestsMine',
  // F. パネル利用（もちもの4タブの表示回数）
  'itemsOpens', 'catalogOpens', 'badgesOpens', 'achievementsOpens',
  // G. ドロップ（自分の画面に表示されたアイテムドロップ数。pickups と合わせて拾い率）
  'dropsSeen',
  // H. 会話（返信・チャンネルリアクションの回数だけ）
  'plazaReplies', 'channelReacts',
  // I. 装備（付け替え回数）
  'equipChanges',
  // J. 突発コインイベント（参加回数・拾った枚数・アンカー移動回数だけ）
  'coinEventPlays', 'coinEventCoins', 'anchorDashes',
  // K. うろずもう（対人・NPCべたみゅ戦の勝敗回数だけ。相手は含めない）
  'sumoWins', 'sumoLosses', 'sumoDraws',
  'sumoNpcWins', 'sumoNpcLosses', 'sumoNpcDraws',
  // 連勝記録（対人戦の最高連勝。max統合）・投入／獲得ウーロ・クリア回数
  'sumoBestStreak', 'sumoFeesPaid', 'sumoRewardsEarned', 'sumoClears',
  'sumoPlays', 'sumoMaxStage', 'sumoIntrudeWins',
  'sumoKimariteThrow', 'sumoKimariteOshidashi', 'sumoKimariteSukashi'
];
export const UROURO_COUNTER_MAX = 10_000_000;

export function sanitizeCounters(input) {
  const counters = {};
  if (!input || typeof input !== 'object') return counters;
  for (const key of UROURO_COUNTER_KEYS) {
    const n = Number(input[key]);
    if (Number.isFinite(n) && n > 0) {
      counters[key] = Math.min(UROURO_COUNTER_MAX, Math.floor(n));
    }
  }
  return counters;
}

/** カウンタ同士をキーごと max で統合する（巻き戻らない） */
export function mergeCounters(a, b) {
  const left = sanitizeCounters(a);
  const right = sanitizeCounters(b);
  const merged = { ...left };
  for (const key of Object.keys(right)) {
    merged[key] = Math.max(merged[key] || 0, right[key]);
  }
  return merged;
}

// ---- 突発コインイベントの集計（ウーロ残高とは別枠） ----
// イベントID単位で「そのイベントで何枚拾ったか」を記録し、統合時は
// イベントごとに max を取る。スマホ+PC で同じイベントに参加しても
// 1回分（多い方）だけが数えられ、二重取りにならない。
// 期間集計は JST の月単位で、結果一覧からその場で算出する（保存しない）。
// 一覧は新しい順に上限まで保持し、それより古い分は期間集計から外れる。

/** 保持するイベント結果の上限（1日2回でも約100日分） */
export const COIN_EVENT_RESULT_MAX = 200;
/** 1イベントの枚数の上限（異常値の伝播防止） */
export const COIN_EVENT_COUNT_MAX = 10_000;
const COIN_EVENT_ID_PATTERN = /^coin-(\d{1,12})$/;

/** イベントIDからバケット番号を取り出す（不正なら -1） */
export function coinEventBucketOf(eventId) {
  const m = COIN_EVENT_ID_PATTERN.exec(String(eventId || ''));
  return m ? Number(m[1]) : -1;
}

export function sanitizeCoinEvents(input) {
  const results = {};
  const raw = input && typeof input === 'object' ? input.results : null;
  if (!raw || typeof raw !== 'object') return { results };
  const entries = [];
  for (const [eventId, countRaw] of Object.entries(raw)) {
    if (coinEventBucketOf(eventId) < 0) continue;
    const count = Number(countRaw);
    if (!Number.isFinite(count) || count <= 0) continue;
    entries.push([eventId, Math.min(COIN_EVENT_COUNT_MAX, Math.floor(count))]);
  }
  entries.sort((a, b) => coinEventBucketOf(b[0]) - coinEventBucketOf(a[0]));
  for (const [eventId, count] of entries.slice(0, COIN_EVENT_RESULT_MAX)) {
    results[eventId] = count;
  }
  return { results };
}

/** 結果同士をイベントごと max で統合する（同じイベントは1回だけ数える） */
export function mergeCoinEvents(a, b) {
  const left = sanitizeCoinEvents(a).results;
  const right = sanitizeCoinEvents(b).results;
  const merged = { ...left };
  for (const [eventId, count] of Object.entries(right)) {
    merged[eventId] = Math.max(merged[eventId] || 0, count);
  }
  return sanitizeCoinEvents({ results: merged });
}

/** 1イベントの結果を記録した新しい集計を返す（同じIDは max で上書き） */
export function recordCoinEventResult(coinEvents, eventId, count) {
  if (coinEventBucketOf(eventId) < 0) return sanitizeCoinEvents(coinEvents);
  const n = Number(count);
  if (!Number.isFinite(n) || n <= 0) return sanitizeCoinEvents(coinEvents);
  return mergeCoinEvents(coinEvents, { results: { [eventId]: Math.floor(n) } });
}

/**
 * コインシャワーのウーロ報酬。拾った枚数＝ウーロ（1:1）。
 * 同じイベントの再記録では、記録済み枚数からの増分だけを払う（二重払い防止）。
 */
export function coinEventUroReward(coinEvents, eventId, count) {
  if (coinEventBucketOf(eventId) < 0) return 0;
  const n = Number(count);
  if (!Number.isFinite(n) || n <= 0) return 0;
  const prev = sanitizeCoinEvents(coinEvents).results[eventId] || 0;
  return Math.max(0, Math.floor(n) - prev);
}

/**
 * 日替わり練習のウーロ報酬。ベスト更新の差分だけを払う（初回はベスト分）。
 * 更新しない再プレイは 0 なので、周回稼ぎにならない。
 */
export function coinPracticeUroReward(prevBest, tally) {
  const t = Number(tally);
  if (!Number.isFinite(t) || t <= 0) return 0;
  const prev = prevBest === null || prevBest === undefined
    ? 0
    : Math.max(0, Math.floor(Number(prevBest) || 0));
  return Math.max(0, Math.floor(t) - prev);
}

/** ウーロを稼いだ新しい残高カウンタを返す */
export function gainUro(uro, amount) {
  const clean = sanitizeUro(uro);
  const add = Math.max(0, Math.floor(Number(amount) || 0));
  return { earned: Math.min(URO_COUNTER_MAX, clean.earned + add), spent: clean.spent };
}

/** 保持している全イベントの合計枚数 */
export function coinEventTotal(coinEvents) {
  const { results } = sanitizeCoinEvents(coinEvents);
  let total = 0;
  for (const count of Object.values(results)) total += count;
  return total;
}

/** JST の月（'YYYY-MM'）に始まったイベントだけの合計（期間リセットは月替わりで自然に起きる） */
export function coinEventPeriodTotal(coinEvents, periodKey) {
  const { results } = sanitizeCoinEvents(coinEvents);
  let total = 0;
  for (const [eventId, count] of Object.entries(results)) {
    const bucket = coinEventBucketOf(eventId);
    if (bucket < 0) continue;
    if (jstDateKey(bucket * 30 * 60 * 1000).slice(0, 7) === periodKey) total += count;
  }
  return total;
}

/**
 * いずれかの月で到達した月間合計の最大（実績判定用）。
 * 当月基準だと月替わりで未到達に戻ってしまうため、月別合計の最大で見る。
 * 保持上限で古い月が切り捨てられると遡及判定は効かないが、解除フラグは
 * 一度立てば残るので実害は小さい。
 */
export function coinEventMaxMonthTotal(coinEvents) {
  const { results } = sanitizeCoinEvents(coinEvents);
  const byMonth = new Map();
  for (const [eventId, count] of Object.entries(results)) {
    const bucket = coinEventBucketOf(eventId);
    if (bucket < 0) continue;
    const month = jstDateKey(bucket * 30 * 60 * 1000).slice(0, 7);
    byMonth.set(month, (byMonth.get(month) || 0) + count);
  }
  let max = 0;
  for (const total of byMonth.values()) max = Math.max(max, total);
  return max;
}

// ---- 日替わりコイン練習の記録 ----
// JST日付ごとに「その日のベスト枚数」だけを保持する。何回でも挑戦でき、
// 低い記録では上書きされない。統合は日付ごと max。本番イベントの
// 集計（coinEvents）とは混ぜない。0枚の挑戦も「今日やった」として残す。

/** 練習記録を保持する日数（直近分だけ残す） */
export const COIN_PRACTICE_KEEP_DAYS = 14;
const COIN_PRACTICE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 練習記録の1件を { best, total } に整える。読めなければ null。
 * total はベスト回の総コイン数（分母）。旧形式（数値のみ）は total: null。
 * 総数が枚数を下回る・0以下など信用できない値は null に落とす。
 */
function sanitizeCoinPracticeEntry(raw) {
  if (raw === null || raw === undefined || typeof raw === 'boolean') return null;
  let bestRaw = raw;
  let totalRaw = null;
  if (raw && typeof raw === 'object') {
    bestRaw = raw.best;
    totalRaw = raw.total;
  }
  const bestNum = Number(bestRaw);
  if (!Number.isFinite(bestNum) || bestNum < 0) return null;
  const best = Math.min(COIN_EVENT_COUNT_MAX, Math.floor(bestNum));
  let total = null;
  if (totalRaw !== null && totalRaw !== undefined && typeof totalRaw !== 'boolean') {
    const totalNum = Number(totalRaw);
    if (Number.isFinite(totalNum)) {
      const t = Math.min(COIN_EVENT_COUNT_MAX, Math.floor(totalNum));
      if (t >= 1 && t >= best) total = t;
    }
  }
  return { best, total };
}

/** 2件のうち残す方。枚数の大きい方、同点なら総数の大きい方（null は最下位） */
function betterCoinPracticeEntry(a, b) {
  if (!a) return b;
  if (!b) return a;
  if (b.best !== a.best) return b.best > a.best ? b : a;
  return (b.total ?? -1) > (a.total ?? -1) ? b : a;
}

export function sanitizeCoinPractice(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  const entries = [];
  for (const [dateKey, entryRaw] of Object.entries(input)) {
    if (!COIN_PRACTICE_DATE_PATTERN.test(String(dateKey))) continue;
    const entry = sanitizeCoinPracticeEntry(entryRaw);
    if (!entry) continue;
    entries.push([dateKey, entry]);
  }
  entries.sort((a, b) => (a[0] < b[0] ? 1 : -1));
  for (const [dateKey, entry] of entries.slice(0, COIN_PRACTICE_KEEP_DAYS)) {
    out[dateKey] = entry;
  }
  return out;
}

/**
 * 練習記録同士を日付ごとに統合する。枚数の大きい方を勝ちとし、
 * その回の総数を対で保持する。同点なら総数の大きい方を残す。
 */
export function mergeCoinPractice(a, b) {
  const merged = { ...sanitizeCoinPractice(a) };
  for (const [dateKey, entry] of Object.entries(sanitizeCoinPractice(b))) {
    merged[dateKey] = betterCoinPracticeEntry(merged[dateKey], entry);
  }
  return sanitizeCoinPractice(merged);
}

/** 1回の練習結果（枚数とその回の総数）をベストとして記録した新しい記録を返す */
export function recordCoinPracticeBest(practice, dateKey, count, total = null) {
  if (!COIN_PRACTICE_DATE_PATTERN.test(String(dateKey || ''))) {
    return sanitizeCoinPractice(practice);
  }
  const n = Number(count);
  if (!Number.isFinite(n) || n < 0) return sanitizeCoinPractice(practice);
  return mergeCoinPractice(practice, { [dateKey]: { best: Math.floor(n), total } });
}

/** その日の記録 { best, total }（記録がなければ null） */
export function coinPracticeEntry(practice, dateKey) {
  const clean = sanitizeCoinPractice(practice);
  return Object.prototype.hasOwnProperty.call(clean, dateKey) ? clean[dateKey] : null;
}

/** その日のベスト枚数（記録がなければ null） */
export function coinPracticeBest(practice, dateKey) {
  const entry = coinPracticeEntry(practice, dateKey);
  return entry ? entry.best : null;
}

/** 練習記録にある最大ベスト（記録がなければ 0） */
export function coinPracticeMaxBest(practice) {
  let max = 0;
  for (const entry of Object.values(sanitizeCoinPractice(practice))) {
    max = Math.max(max, entry.best);
  }
  return max;
}

/**
 * 練習記録内の最大連続日数（保持範囲内）。
 * 0枚の挑戦も日付キーが残るので「挑戦した日」として数える。
 */
export function coinPracticeMaxStreak(practice) {
  const days = Object.keys(sanitizeCoinPractice(practice)).sort();
  let best = 0;
  let run = 0;
  let prevMs = null;
  for (const key of days) {
    const ms = Date.parse(`${key}T00:00:00Z`);
    if (!Number.isFinite(ms)) continue;
    run = (prevMs !== null && ms - prevMs === 24 * 60 * 60 * 1000) ? run + 1 : 1;
    prevMs = ms;
    if (run > best) best = run;
  }
  return best;
}

// ---- 広場投稿ボーナス ----
// その日（JST）の広場初投稿で1回だけ払う。日付ごとに払った額を記録し、
// 統合は日付ごと max。記録済みとの差分だけ払うので、複数端末・再投稿でも
// 二重払いにならない。保持は練習記録と同じ直近14日。

/** 広場投稿ボーナスの額（1日1回） */
export const PLAZA_POST_REWARD_AMOUNT = 5;
/** 投稿ボーナス記録を保持する日数 */
export const PLAZA_POST_REWARD_KEEP_DAYS = 14;

export function sanitizePlazaPostReward(input) {
  const out = {};
  if (!input || typeof input !== 'object') return out;
  const entries = [];
  for (const [dateKey, amountRaw] of Object.entries(input)) {
    if (!COIN_PRACTICE_DATE_PATTERN.test(String(dateKey))) continue;
    const n = Number(amountRaw);
    if (!Number.isFinite(n) || n <= 0) continue;
    entries.push([dateKey, Math.min(COIN_EVENT_COUNT_MAX, Math.floor(n))]);
  }
  entries.sort((a, b) => (a[0] < b[0] ? 1 : -1));
  for (const [dateKey, amount] of entries.slice(0, PLAZA_POST_REWARD_KEEP_DAYS)) {
    out[dateKey] = amount;
  }
  return out;
}

/** 投稿ボーナス記録同士を日付ごとに統合する（多い方に収束する） */
export function mergePlazaPostReward(a, b) {
  const merged = { ...sanitizePlazaPostReward(a) };
  for (const [dateKey, amount] of Object.entries(sanitizePlazaPostReward(b))) {
    merged[dateKey] = Math.max(merged[dateKey] || 0, amount);
  }
  return sanitizePlazaPostReward(merged);
}

/** その日にまだ払っていない分の報酬額（払い済みなら 0） */
export function plazaPostUroReward(rewardMap, dateKey, amount = PLAZA_POST_REWARD_AMOUNT) {
  if (!COIN_PRACTICE_DATE_PATTERN.test(String(dateKey || ''))) return 0;
  const target = Math.max(0, Math.floor(Number(amount) || 0));
  const paid = sanitizePlazaPostReward(rewardMap)[dateKey] || 0;
  return Math.max(0, target - paid);
}

/** その日の支払いを記録した新しい記録を返す */
export function recordPlazaPostReward(rewardMap, dateKey, amount = PLAZA_POST_REWARD_AMOUNT) {
  if (!COIN_PRACTICE_DATE_PATTERN.test(String(dateKey || ''))) {
    return sanitizePlazaPostReward(rewardMap);
  }
  return mergePlazaPostReward(rewardMap, { [dateKey]: amount });
}

// ---- 来訪日数と曜日メダル（記録パック） ----
// 来訪日数は JST 日付の集合で持ち、統合は和集合。記録は 2027-01-01 から
// （来年1年分を丸ごと取るため。それ以前は数えない）。
// 曜日メダルは月曜始まりの周回で、1周目は 2027-01-04（月）から。
// 1/1〜1/3 の来訪は来訪日数には数えるが、メダルの1周目には数えない。
// 7曜日そろったら周回達成とし、そろった日の曜日は新周回に持ち越す。

/** 来訪日数の記録開始日（JST） */
export const VISIT_RECORD_START = '2027-01-01';
/** 曜日メダルの1周目の開始日（2027-01-04 月曜） */
export const WEEKDAY_MEDAL_START = '2027-01-04';
/** 来訪日数を保持する日数（直近分だけ残す） */
export const VISIT_DAYS_KEEP = 400;

function isValidDateKey(dateKey) {
  const key = String(dateKey || '');
  if (!COIN_PRACTICE_DATE_PATTERN.test(key)) return false;
  const y = Number(key.slice(0, 4));
  const m = Number(key.slice(5, 7));
  const d = Number(key.slice(8, 10));
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** 日付キーの曜日（0=日曜〜6=土曜）。不正なら -1 */
export function weekdayOfDateKey(dateKey) {
  if (!isValidDateKey(dateKey)) return -1;
  const y = Number(dateKey.slice(0, 4));
  const m = Number(dateKey.slice(5, 7));
  const d = Number(dateKey.slice(8, 10));
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

export function sanitizeVisitDays(input) {
  if (!Array.isArray(input)) return [];
  const days = new Set();
  for (const raw of input) {
    const key = String(raw || '');
    if (!isValidDateKey(key)) continue;
    if (key < VISIT_RECORD_START) continue;
    days.add(key);
  }
  return [...days].sort().slice(-VISIT_DAYS_KEEP);
}

/** 来訪日数同士を和集合で統合する */
export function mergeVisitDays(a, b) {
  return sanitizeVisitDays([...sanitizeVisitDays(a), ...sanitizeVisitDays(b)]);
}

/** その日を来訪として記録する（記録開始前は記録しない） */
export function recordVisitDay(visitDays, dateKey) {
  const clean = sanitizeVisitDays(visitDays);
  if (!isValidDateKey(dateKey) || dateKey < VISIT_RECORD_START) return clean;
  if (clean.includes(dateKey)) return clean;
  return sanitizeVisitDays([...clean, dateKey]);
}

export function sanitizeWeekdayMedal(input) {
  const raw = input && typeof input === 'object' ? input : {};
  const cyclesNum = Number(raw.cycles);
  const cycles = Number.isFinite(cyclesNum)
    ? Math.max(0, Math.min(1_000_000, Math.floor(cyclesNum)))
    : 0;
  const since = isValidDateKey(raw.since) && raw.since >= WEEKDAY_MEDAL_START
    ? String(raw.since)
    : WEEKDAY_MEDAL_START;
  return { cycles, since };
}

/** 曜日メダル同士を統合する（周回数は多い方、開始日は遅い方） */
export function mergeWeekdayMedal(a, b) {
  const ca = sanitizeWeekdayMedal(a);
  const cb = sanitizeWeekdayMedal(b);
  return {
    cycles: Math.max(ca.cycles, cb.cycles),
    since: ca.since >= cb.since ? ca.since : cb.since
  };
}

/** 今の周回で集まっている曜日の集合（0=日曜〜6=土曜） */
export function weekdayMedalWeekdays(visitDays, medal) {
  const cleanMedal = sanitizeWeekdayMedal(medal);
  const set = new Set();
  for (const dateKey of sanitizeVisitDays(visitDays)) {
    if (dateKey < cleanMedal.since) continue;
    const wd = weekdayOfDateKey(dateKey);
    if (wd >= 0) set.add(wd);
  }
  return set;
}

/**
 * 7曜日そろった分を周回達成として繰り上げる。達成日は「その周回の
 * 7曜日目がそろった日」で、その日の曜日は新周回の1枚目に持ち越す。
 * 和集合同期でそろった場合も同じ計算で決定的に繰り上がる。
 */
export function normalizeWeekdayMedal(visitDays, medal) {
  const days = sanitizeVisitDays(visitDays);
  let current = sanitizeWeekdayMedal(medal);
  for (;;) {
    const set = new Set();
    let completion = null;
    for (const dateKey of days) {
      if (dateKey < current.since) continue;
      const wd = weekdayOfDateKey(dateKey);
      if (wd < 0) continue;
      set.add(wd);
      if (set.size >= 7) {
        completion = dateKey;
        break;
      }
    }
    if (!completion) return current;
    current = { cycles: current.cycles + 1, since: completion };
  }
}

/**
 * その日の来訪を記録し、曜日メダルの繰り上げまで行う。
 * 返り値: { visitDays, weekdayMedal, completed, changed }
 */
export function recordVisitAndMedal(visitDays, medal, dateKey) {
  const beforeDays = sanitizeVisitDays(visitDays);
  const beforeMedal = sanitizeWeekdayMedal(medal);
  const nextDays = recordVisitDay(beforeDays, dateKey);
  const nextMedal = normalizeWeekdayMedal(nextDays, beforeMedal);
  return {
    visitDays: nextDays,
    weekdayMedal: nextMedal,
    completed: nextMedal.cycles > beforeMedal.cycles,
    changed: nextDays.length !== beforeDays.length
      || nextMedal.cycles !== beforeMedal.cycles
      || nextMedal.since !== beforeMedal.since
  };
}

export function sanitizeOwned(input) {
  if (!Array.isArray(input)) return [];
  const owned = [];
  for (const id of input) {
    const item = getUrouroItem(id);
    if (item && !owned.includes(item.id)) owned.push(item.id);
  }
  return owned;
}

/** kind:30078 の content を装備＋所持状態として読む。読めなければ null */
export function parseEquipmentState(content) {
  if (typeof content !== 'string' || !content) return null;
  try {
    const parsed = JSON.parse(content);
    if (!parsed || typeof parsed !== 'object') return null;
    const equipped = sanitizeEquipped(parsed.equipped);
    const owned = sanitizeOwned(parsed.owned);
    // 装備中のものは所持にも含める（v:1 の旧形式は owned が無い）
    for (const id of Object.values(equipped)) {
      if (!owned.includes(id)) owned.push(id);
    }
    const investment = sanitizeInvestment(parsed.investment);
    const lottery = sanitizeLottery(parsed.lottery);
    const visitDays = sanitizeVisitDays(parsed.visitDays);
    return {
      equipped,
      owned,
      uro: sanitizeUro(parsed.uro),
      achievements: sanitizeAchievements(parsed.achievements),
      counters: sanitizeCounters(parsed.counters),
      coinEvents: sanitizeCoinEvents(parsed.coinEvents),
      coinPractice: sanitizeCoinPractice(parsed.coinPractice),
      plazaPostReward: sanitizePlazaPostReward(parsed.plazaPostReward),
      investment,
      lottery,
      visitDays,
      weekdayMedal: normalizeWeekdayMedal(visitDays, parsed.weekdayMedal),
      investmentMonthly: refreshInvestmentMonthly(parsed.investmentMonthly, investment),
      lotteryCumulative: refreshLotteryCumulative(parsed.lotteryCumulative, lottery),
      faceFrame: sanitizeFaceFrame(parsed.faceFrame)
    };
  } catch (_e) {
    return null;
  }
}

/** kind:30078 の content を装備状態として読む。読めなければ null */
export function parseEquipmentContent(content) {
  const state = parseEquipmentState(content);
  return state ? state.equipped : null;
}

export function buildEquipmentContent(equipped, owned = [], uro = null, achievements = [], counters = null, coinEvents = null, coinPractice = null, plazaPostReward = null, investment = null, lottery = null, records = null) {
  const cleanEquipped = sanitizeEquipped(equipped);
  const cleanOwned = sanitizeOwned(owned);
  for (const id of Object.values(cleanEquipped)) {
    if (!cleanOwned.includes(id)) cleanOwned.push(id);
  }
  const cleanInvestment = sanitizeInvestment(investment);
  const cleanLottery = sanitizeLottery(lottery);
  const cleanVisitDays = sanitizeVisitDays(records && records.visitDays);
  return JSON.stringify({
    // v:8 で投資記録（investment）、v:9 で年末宝くじ（lottery）、
    // v:10 で記録パック（visitDays / weekdayMedal / investmentMonthly /
    // lotteryCumulative）、v:11 で顔枠（faceFrame）を追加。
    // 旧版は未知フィールドを無視して読む
    v: 11,
    equipped: cleanEquipped,
    owned: cleanOwned,
    uro: sanitizeUro(uro),
    achievements: sanitizeAchievements(achievements),
    counters: sanitizeCounters(counters),
    coinEvents: sanitizeCoinEvents(coinEvents),
    coinPractice: sanitizeCoinPractice(coinPractice),
    plazaPostReward: sanitizePlazaPostReward(plazaPostReward),
    investment: cleanInvestment,
    lottery: cleanLottery,
    visitDays: cleanVisitDays,
    weekdayMedal: normalizeWeekdayMedal(cleanVisitDays, records && records.weekdayMedal),
    investmentMonthly: refreshInvestmentMonthly(records && records.investmentMonthly, cleanInvestment),
    lotteryCumulative: refreshLotteryCumulative(records && records.lotteryCumulative, cleanLottery),
    faceFrame: sanitizeFaceFrame(records && records.faceFrame)
  });
}

/**
 * 自分の装備状態を端末ローカルとリモート（他端末の公開分）で統合する。
 * 所持は和集合（どちらで拾っても消えない）、装備は新しい方を採用する。
 * localAt / remoteAt は ms。differsFromRemote は統合結果を公開し直すべきか。
 */
export function mergeEquipmentState(local, remote, localAt = 0, remoteAt = 0) {
  const localEquipped = sanitizeEquipped(local && local.equipped);
  const remoteEquipped = sanitizeEquipped(remote && remote.equipped);
  const equipped = remoteAt > localAt ? remoteEquipped : localEquipped;
  const owned = sanitizeOwned([
    ...sanitizeOwned(local && local.owned),
    ...sanitizeOwned(remote && remote.owned),
    ...Object.values(equipped)
  ]);
  const remoteOwned = sanitizeOwned([
    ...sanitizeOwned(remote && remote.owned),
    ...Object.values(remoteEquipped)
  ]);
  const achievements = sanitizeAchievements([
    ...sanitizeAchievements(local && local.achievements),
    ...sanitizeAchievements(remote && remote.achievements)
  ]);
  const remoteAchievements = sanitizeAchievements(remote && remote.achievements);
  const localUro = sanitizeUro(local && local.uro);
  const remoteUro = sanitizeUro(remote && remote.uro);
  const uro = sanitizeUro({
    earned: Math.max(localUro.earned, remoteUro.earned),
    spent: Math.max(localUro.spent, remoteUro.spent)
  });
  const counters = mergeCounters(local && local.counters, remote && remote.counters);
  const remoteCounters = sanitizeCounters(remote && remote.counters);
  const countersDiffer = UROURO_COUNTER_KEYS.some(
    key => (counters[key] || 0) !== (remoteCounters[key] || 0)
  );
  const coinEvents = mergeCoinEvents(local && local.coinEvents, remote && remote.coinEvents);
  const remoteCoinEvents = sanitizeCoinEvents(remote && remote.coinEvents);
  const coinEventsDiffer = JSON.stringify(coinEvents.results) !== JSON.stringify(remoteCoinEvents.results);
  const coinPractice = mergeCoinPractice(local && local.coinPractice, remote && remote.coinPractice);
  const remoteCoinPractice = sanitizeCoinPractice(remote && remote.coinPractice);
  const coinPracticeDiffer = JSON.stringify(coinPractice) !== JSON.stringify(remoteCoinPractice);
  const plazaPostReward = mergePlazaPostReward(local && local.plazaPostReward, remote && remote.plazaPostReward);
  const remotePlazaPostReward = sanitizePlazaPostReward(remote && remote.plazaPostReward);
  const plazaPostRewardDiffer = JSON.stringify(plazaPostReward) !== JSON.stringify(remotePlazaPostReward);
  const investment = mergeInvestment(local && local.investment, remote && remote.investment);
  const remoteInvestment = sanitizeInvestment(remote && remote.investment);
  const investmentDiffer = JSON.stringify(investment) !== JSON.stringify(remoteInvestment);
  const lottery = mergeLottery(local && local.lottery, remote && remote.lottery);
  const remoteLottery = sanitizeLottery(remote && remote.lottery);
  const lotteryDiffer = JSON.stringify(lottery) !== JSON.stringify(remoteLottery);
  const visitDays = mergeVisitDays(local && local.visitDays, remote && remote.visitDays);
  const remoteVisitDays = sanitizeVisitDays(remote && remote.visitDays);
  const visitDaysDiffer = JSON.stringify(visitDays) !== JSON.stringify(remoteVisitDays);
  const weekdayMedal = normalizeWeekdayMedal(
    visitDays,
    mergeWeekdayMedal(local && local.weekdayMedal, remote && remote.weekdayMedal)
  );
  const remoteWeekdayMedal = normalizeWeekdayMedal(remoteVisitDays, remote && remote.weekdayMedal);
  const weekdayMedalDiffer = JSON.stringify(weekdayMedal) !== JSON.stringify(remoteWeekdayMedal);
  const investmentMonthly = mergeInvestmentMonthly(
    local && local.investmentMonthly,
    remote && remote.investmentMonthly,
    investment
  );
  const remoteInvestmentMonthly = refreshInvestmentMonthly(
    remote && remote.investmentMonthly,
    remoteInvestment
  );
  const investmentMonthlyDiffer = JSON.stringify(investmentMonthly)
    !== JSON.stringify(remoteInvestmentMonthly);
  const lotteryCumulative = refreshLotteryCumulative(
    mergeLotteryCumulative(local && local.lotteryCumulative, remote && remote.lotteryCumulative),
    lottery
  );
  const remoteLotteryCumulative = refreshLotteryCumulative(
    remote && remote.lotteryCumulative,
    remoteLottery
  );
  const lotteryCumulativeDiffer = JSON.stringify(lotteryCumulative)
    !== JSON.stringify(remoteLotteryCumulative);
  const faceFrame = mergeFaceFrame(local && local.faceFrame, remote && remote.faceFrame, localAt, remoteAt);
  const remoteFaceFrame = sanitizeFaceFrame(remote && remote.faceFrame);
  const faceFrameDiffer = JSON.stringify(faceFrame) !== JSON.stringify(remoteFaceFrame);
  const differsFromRemote = owned.length !== remoteOwned.length
    || owned.some(id => !remoteOwned.includes(id))
    || JSON.stringify(equipped) !== JSON.stringify(remoteEquipped)
    || uro.earned !== remoteUro.earned
    || uro.spent !== remoteUro.spent
    || achievements.length !== remoteAchievements.length
    || achievements.some(id => !remoteAchievements.includes(id))
    || countersDiffer
    || coinEventsDiffer
    || coinPracticeDiffer
    || plazaPostRewardDiffer
    || investmentDiffer
    || lotteryDiffer
    || visitDaysDiffer
    || weekdayMedalDiffer
    || investmentMonthlyDiffer
    || lotteryCumulativeDiffer
    || faceFrameDiffer;
  return {
    equipped,
    owned,
    uro,
    achievements,
    counters,
    coinEvents,
    coinPractice,
    plazaPostReward,
    investment,
    lottery,
    visitDays,
    weekdayMedal,
    investmentMonthly,
    lotteryCumulative,
    faceFrame,
    updatedAt: Math.max(localAt || 0, remoteAt || 0),
    differsFromRemote
  };
}

const RARITY_WEIGHT = { common: 10, rare: 4, super: 4, epic: 1, legendary: 0.22 };

/**
 * ドロップ抽選の重み。時間帯・季節・天気・人数・ダンスで寄る。
 * context: { sky, season, falling, crowd, dancing, ownedIds, equippedIds }
 */
export function dropWeight(item, context = {}) {
  // 年末宝くじの景品アイテムはドロップには出ない（景品専用）
  if (item.lottery || item.reward) return 0;
  // 季節イベント限定は期間外に落ちない。期間中は短い窓でも揃えられるよう出やすくする
  if (item.event) {
    const events = context.events instanceof Set
      ? context.events
      : activeSeasonalEventsJst(context.date ? new Date(context.date).getTime() : Date.now());
    if (!events.has(item.event)) return 0;
  }
  let weight = RARITY_WEIGHT[item.rarity] || 1;
  if (item.event) weight *= item.slot === 'companion' ? 2 : 3;
  const { sky, season, falling, crowd = 0, dancing = false } = context;

  switch (item.id) {
    case 'straw-hat':
      if (sky === 'day') weight *= 2;
      if (sky === 'night') weight *= 0.3;
      break;
    case 'sakura':
      weight *= season === 'sakura' ? 4 : 0.25;
      break;
    case 'star-hairpin':
      if (sky === 'night') weight *= 3.5;
      else if (sky === 'dusk') weight *= 1.5;
      else weight *= 0.4;
      break;
    case 'crown':
      // 大人数のお祭りほど出やすい
      if (crowd >= 8) weight *= 3;
      else if (crowd >= 5) weight *= 1.8;
      break;
    case 'umbrella':
      if (falling && (season === 'rain' || season === 'snow')) weight *= 4;
      else weight *= 0.5;
      break;
    case 'lantern':
      if (sky === 'night') weight *= 3.5;
      else if (sky === 'dusk') weight *= 2;
      else weight *= 0.4;
      break;
    case 'microphone':
      if (dancing) weight *= 4;
      break;
    case 'owl':
      if (sky === 'night') weight *= 4;
      else weight *= 0.4;
      break;
    case 'snail':
      if (falling && season === 'rain') weight *= 4;
      else weight *= 0.5;
      break;
    default:
      break;
  }

  if (item.slot === 'companion') {
    weight *= context.activityBoost ? 3 : 0.12;
  }

  // おかえりブースト: 久しぶりの入場直後は全アイテムに独立に掛ける
  // （お供の倍率とは乗算で併存する）
  const returnBoost = Number(context.returnBoost);
  if (Number.isFinite(returnBoost) && returnBoost > 1) {
    weight *= Math.min(returnBoost, 10);
  }

  // 既に持っているもの・装備中のものは少し出にくくして、新しい出会いを優先する
  if (context.equippedIds && context.equippedIds.has(item.id)) weight *= 0.15;
  else if (context.ownedIds && context.ownedIds.has(item.id)) weight *= 0.4;

  return weight;
}

/** 重み付き抽選でドロップアイテムを1つ選ぶ */
export function pickDropItem(context = {}, random = Math.random) {
  let total = 0;
  let lastPositive = null;
  const weights = UROURO_ITEMS.map(item => {
    const w = dropWeight(item, context);
    if (w > 0) lastPositive = item;
    total += w;
    return w;
  });
  let roll = random() * total;
  for (let i = 0; i < UROURO_ITEMS.length; i++) {
    if (weights[i] <= 0) continue;
    roll -= weights[i];
    if (roll <= 0) return UROURO_ITEMS[i];
  }
  return lastPositive || UROURO_ITEMS[0];
}

const ACTIVITY_KEY_PREFIX = `urouro-activity${UROURO_STORAGE_SUFFIX}:`;
const ACTIVITY_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function recordLocalActivity(pubkey) {
  if (!pubkey) return;
  try {
    localStorage.setItem(
      `${ACTIVITY_KEY_PREFIX}${String(pubkey).toLowerCase()}`,
      String(Date.now())
    );
  } catch (_e) { }
}

export function hasLocalActivity(pubkey, now = Date.now()) {
  if (!pubkey) return false;
  try {
    const at = Number(localStorage.getItem(
      `${ACTIVITY_KEY_PREFIX}${String(pubkey).toLowerCase()}`
    )) || 0;
    return at > 0 && now - at < ACTIVITY_TTL_MS;
  } catch (_e) {
    return false;
  }
}

const ACTIVITY_COIN_KEY_PREFIX = `urouro-activity-coin${UROURO_STORAGE_SUFFIX}:`;

function localActivityAt(pubkey) {
  if (!pubkey) return 0;
  try {
    return Number(localStorage.getItem(
      `${ACTIVITY_KEY_PREFIX}${String(pubkey).toLowerCase()}`
    )) || 0;
  } catch (_e) {
    return 0;
  }
}

/** 活動記録が新しく、まだコインを受け取っていないか */
export function hasPendingActivityCoin(pubkey, now = Date.now()) {
  const at = localActivityAt(pubkey);
  if (!at || now - at >= ACTIVITY_TTL_MS) return false;
  try {
    const claimed = Number(localStorage.getItem(
      `${ACTIVITY_COIN_KEY_PREFIX}${String(pubkey).toLowerCase()}`
    )) || 0;
    return claimed < at;
  } catch (_e) {
    return false;
  }
}

export function markActivityCoinClaimed(pubkey) {
  const at = localActivityAt(pubkey);
  if (!at) return;
  try {
    localStorage.setItem(
      `${ACTIVITY_COIN_KEY_PREFIX}${String(pubkey).toLowerCase()}`,
      String(at)
    );
  } catch (_e) { }
}

export function clearLocalActivity(pubkey) {
  if (!pubkey) return;
  try {
    localStorage.removeItem(`${ACTIVITY_KEY_PREFIX}${String(pubkey).toLowerCase()}`);
  } catch (_e) { }
}

// わかり手レベル: 同期カウンタ＋所持＋実績数からその場で算出する（保存しない）。
// 広場でやることほど重く、単一行動の稼ぎは平方根で頭打ちにする。
export const WAKARI_LEVEL_THRESHOLDS = [0, 12, 30, 55, 85, 125, 175, 240, 320, 420];

export function computeWakariLevel(counters, ownedCount = 0, achievementCount = 0) {
  const c = sanitizeCounters(counters);
  const shop = (c.fireworks || 0) + (c.bonfires || 0) + (c.crackers || 0);
  const owned = Math.max(0, Math.floor(Number(ownedCount) || 0));
  const ach = Math.max(0, Math.floor(Number(achievementCount) || 0));
  const score = 6 * Math.sqrt(c.plazaPosts || 0)
    + 4 * Math.sqrt(c.plazaReacts || 0)
    + 2 * Math.sqrt(c.pickups || 0)
    + 3 * Math.sqrt(shop)
    + 2 * Math.sqrt(c.shootingStars || 0)
    + 1.5 * owned
    + 2 * ach;
  let level = 1;
  for (let i = 0; i < WAKARI_LEVEL_THRESHOLDS.length; i += 1) {
    if (score >= WAKARI_LEVEL_THRESHOLDS[i]) level = i + 1;
  }
  const nextAt = level < WAKARI_LEVEL_THRESHOLDS.length
    ? WAKARI_LEVEL_THRESHOLDS[level] : null;
  return {
    level,
    score,
    nextAt,
    toNext: nextAt === null ? 0 : Math.max(0, Math.ceil(nextAt - score))
  };
}

// わかり手タイプ: スコア内訳の偏りから「どういうタイプか」を判定する。
// 実績数は結果なので内訳には入れない。
export const WAKARI_TYPE_KEYS = ['posts', 'reacts', 'collect', 'festive', 'night'];

export function computeWakariType(counters, ownedCount = 0) {
  const c = sanitizeCounters(counters);
  const shop = (c.fireworks || 0) + (c.bonfires || 0) + (c.crackers || 0);
  const owned = Math.max(0, Math.floor(Number(ownedCount) || 0));
  const parts = {
    posts: 6 * Math.sqrt(c.plazaPosts || 0),
    reacts: 4 * Math.sqrt(c.plazaReacts || 0),
    collect: 2 * Math.sqrt(c.pickups || 0) + 1.5 * owned,
    festive: 3 * Math.sqrt(shop),
    night: 2 * Math.sqrt(c.shootingStars || 0)
  };
  const total = WAKARI_TYPE_KEYS.reduce((sum, key) => sum + parts[key], 0);
  const shares = {};
  for (const key of WAKARI_TYPE_KEYS) {
    shares[key] = total > 0 ? parts[key] / total : 0;
  }
  let type = 'balanced';
  if (total < 12) {
    type = 'newcomer';
  } else {
    const top = WAKARI_TYPE_KEYS.reduce(
      (best, key) => (shares[key] > shares[best] ? key : best), 'posts'
    );
    if (shares[top] >= 0.38) type = top;
  }
  return { type, shares, total };
}

// 活動カウントの土台: Zap と omochat を端末ローカルで数える（将来材料）。
// 投稿・リアクションは同期カウンタ（plazaPosts/plazaReacts）に寄せたので数えない。
// 公開も同期もしない。
const ACTIVITY_COUNT_KEY_PREFIX = `urouro-activity-counts${UROURO_STORAGE_SUFFIX}:`;
export const UROURO_ACTIVITY_KINDS = ['zaps', 'omochatHug', 'omochatFish'];

export function getActivityCounts(pubkey) {
  const counts = {};
  for (const kind of UROURO_ACTIVITY_KINDS) counts[kind] = 0;
  if (!pubkey) return counts;
  try {
    const raw = localStorage.getItem(
      `${ACTIVITY_COUNT_KEY_PREFIX}${String(pubkey).toLowerCase()}`
    );
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed && typeof parsed === 'object') {
      for (const kind of UROURO_ACTIVITY_KINDS) {
        const n = Number(parsed[kind]);
        if (Number.isFinite(n) && n > 0) counts[kind] = Math.floor(n);
      }
    }
  } catch (_e) { }
  return counts;
}

export function recordActivityCount(pubkey, kind) {
  if (!pubkey || !UROURO_ACTIVITY_KINDS.includes(kind)) return;
  try {
    const counts = getActivityCounts(pubkey);
    counts[kind] += 1;
    localStorage.setItem(
      `${ACTIVITY_COUNT_KEY_PREFIX}${String(pubkey).toLowerCase()}`,
      JSON.stringify(counts)
    );
  } catch (_e) { }
}

// うろうろチャンネル（kind:40）。チャンネル投稿の実績判定に使う
export const UROURO_CHANNEL_ID = '41178cc45e20836972495b154252e7f48b9570af1668806fade09a60b8611fe0';

/** うろうろチャンネルの投稿（kind:42 でチャンネルへの e タグを持つ）か */
export function isUrouroChannelMessage(ev) {
  return !!(ev && ev.kind === 42 && Array.isArray(ev.tags)
    && ev.tags.some(tag => tag[0] === 'e' && tag[1] === UROURO_CHANNEL_ID));
}

/**
 * うろうろチャンネルへの投稿・リアクションを実績カウンタへ記録する。
 * うろうろビューがまだ初期化されていない（広場を一度も開いていない）
 * 状態でも数えられるよう、localStorage の実績レコードへ直接書く。
 * 解除のお知らせは次に広場へ来たときに出る。
 */
function bumpStoredCounter(pubkey, counterKey) {
  if (!pubkey) return;
  try {
    const key = urouroAchievementsStorageKey(String(pubkey).toLowerCase());
    let data = null;
    try {
      const raw = localStorage.getItem(key);
      if (raw) data = JSON.parse(raw);
    } catch (_e) { }
    const record = (data && typeof data === 'object') ? data : {};
    const counters = sanitizeCounters(record.counters);
    counters[counterKey] = Math.min(UROURO_COUNTER_MAX, (counters[counterKey] || 0) + 1);
    localStorage.setItem(key, JSON.stringify({
      unlocked: (record.unlocked && typeof record.unlocked === 'object') ? record.unlocked : {},
      bumps: (record.bumps && typeof record.bumps === 'object') ? record.bumps : {},
      counters
    }));
  } catch (_e) { }
}

export function recordUrouroChannelPost(pubkey) {
  bumpStoredCounter(pubkey, 'channelPosts');
}

/** うろうろチャンネルの投稿へのリアクション回数を記録する（回数だけ） */
export function recordUrouroChannelReact(pubkey) {
  bumpStoredCounter(pubkey, 'channelReacts');
}

/**
 * JST の日付キー（YYYY-MM-DD）。来訪日数とおみくじの決定的結果で使う。
 * 端末のタイムゾーンに依らず全端末で同じ日にそろう。
 */
export function jstDateKey(nowMs = Date.now()) {
  const ms = Number.isFinite(nowMs) ? nowMs : Date.now();
  const jst = new Date(ms + 9 * 60 * 60 * 1000);
  const y = jst.getUTCFullYear();
  const m = String(jst.getUTCMonth() + 1).padStart(2, '0');
  const d = String(jst.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

const ACTIVE_DAY_KEY_PREFIX = `urouro-active-day${UROURO_STORAGE_SUFFIX}:`;

/**
 * JST で日が変わって最初の行動なら true（呼び出し側で activeDays を +1 する）。
 * 最後に数えた日付を端末ローカルに保持し、過去日付（端末時計のずれ）では
 * 数えない。複数端末では max 統合のため下限値になる（同日複数端末は
 * 1日として数えられる方向に寄るので、むしろ正確側）。
 */
/** JST の日付で開催中の季節イベント id の集合（おみくじの期間判定用） */
export function activeSeasonalEventsJst(nowMs = Date.now()) {
  const ms = Number.isFinite(nowMs) ? nowMs : Date.now();
  const jst = new Date(ms + 9 * 60 * 60 * 1000);
  return activeSeasonalEvents(new Date(
    jst.getUTCFullYear(), jst.getUTCMonth(), jst.getUTCDate()
  ));
}

// おみくじ: 結果は pubkey＋JST日付のハッシュで決定的に決める。
// 同じ人は同じ日は全端末で同じ結果になり、引き直しで大吉を狙えない。
// 確率: 大吉10 / 中吉15 / 吉25 / 小吉20 / 末吉20 / 凶10（%）。
// 凶には「持ち帰ると吉に転じるよ」の添え書きを付ける（2026-12-18 決定）。
export const OMIKUJI_RESULTS = [
  { id: 'daikichi', weight: 10, labelJa: '大吉' },
  { id: 'choukichi', weight: 15, labelJa: '中吉' },
  { id: 'kichi', weight: 25, labelJa: '吉' },
  { id: 'shoukichi', weight: 20, labelJa: '小吉' },
  { id: 'suekichi', weight: 20, labelJa: '末吉' },
  { id: 'kyou', weight: 10, labelJa: '凶' }
];

export function omikujiResultFor(pubkey, dateKey) {
  const src = `${String(pubkey || '').toLowerCase()}:${String(dateKey || '')}`;
  let hash = 2166136261;
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  // FNV-1a の下位ビットの偏りを避けるため、乗算で散らしてから 0〜999 に落とす
  const roll = ((hash >>> 0) * 2654435761 >>> 0) % 1000;
  let acc = 0;
  for (const result of OMIKUJI_RESULTS) {
    acc += result.weight * 10;
    if (roll < acc) return result;
  }
  return OMIKUJI_RESULTS[OMIKUJI_RESULTS.length - 1];
}

export function consumeActiveDay(pubkey, nowMs = Date.now()) {
  if (!pubkey) return false;
  const today = jstDateKey(nowMs);
  try {
    const key = `${ACTIVE_DAY_KEY_PREFIX}${String(pubkey).toLowerCase()}`;
    const last = localStorage.getItem(key) || '';
    if (last >= today) return false;
    localStorage.setItem(key, today);
    return true;
  } catch (_e) {
    return false;
  }
}

// ---- おかえりブースト ----
// しばらく来ていなかった人が戻ってきたとき、入場直後のドロップを
// 出やすくする。お供の秘密条件とは独立で、公言できる素直な仕組み。
// 判定は入場時に一度だけ（最終プレイはリモートプロフィールの発行時刻が
// あればそれ、無ければ端末ローカルの最終入場で見る）。

/** ブーストが発動する空き期間（前回プレイからこれ以上） */
export const RETURN_BOOST_GAP_MS = 3 * 24 * 60 * 60 * 1000;
/** ブーストの持続（入場から） */
export const RETURN_BOOST_DURATION_MS = 15 * 60 * 1000;
/** ブースト中のドロップ重み倍率 */
export const RETURN_BOOST_MULTIPLIER = 2;

/** 前回プレイから十分空いていれば true（記録がなければ false） */
export function judgeReturnBoost(lastPlayAtMs, entryAtMs) {
  const last = Number(lastPlayAtMs);
  const entry = Number(entryAtMs);
  if (!Number.isFinite(last) || last <= 0 || !Number.isFinite(entry)) return false;
  return entry - last >= RETURN_BOOST_GAP_MS;
}

const LAST_ENTRY_KEY_PREFIX = `urouro-last-entry${UROURO_STORAGE_SUFFIX}:`;

/** 端末ローカルの最終入場時刻（ms。記録がなければ 0） */
export function readLastPlazaEntry(pubkey) {
  if (!pubkey) return 0;
  try {
    const raw = localStorage.getItem(
      `${LAST_ENTRY_KEY_PREFIX}${String(pubkey).toLowerCase()}`
    );
    const n = Number(raw);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (_e) {
    return 0;
  }
}

/** 最終入場時刻を端末ローカルに残す（おかえりブースト判定の控え） */
export function recordPlazaEntry(pubkey, atMs = Date.now()) {
  if (!pubkey) return;
  try {
    localStorage.setItem(
      `${LAST_ENTRY_KEY_PREFIX}${String(pubkey).toLowerCase()}`,
      String(Math.floor(Number(atMs) || Date.now()))
    );
  } catch (_e) { }
}

/** うろうろタブが今開いているか（活動カウントを広場経由に絞る判定） */
export function isUrouroTabActive() {
  try {
    const btn = document.querySelector('.tabs .tab.active');
    return !!(btn && btn.dataset && btn.dataset.tab === 'urouro');
  } catch (_e) {
    return false;
  }
}
