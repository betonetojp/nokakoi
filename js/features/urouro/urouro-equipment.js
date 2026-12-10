// ============================================================================
// うろうろ装備ドロップ: アイテムカタログと状態の検証・抽選
//
// ドロップは端末ローカル（位置シミュレーションが端末ごとに違うため、
// 他のユーザーと取り合いにならない）。拾うとその場で装備し、装備の見た目
// だけを kind:30078 d=urouro/profile で共有する。
// 描画は絵文字オーバーレイ。機種で絵柄は変わるので、シルエットが安定した
// 絵文字だけを選び、位置・大きさはスロットごとに固定する。
// ============================================================================

export const UROURO_EQUIPMENT_KIND = 30078;
export const UROURO_EQUIPMENT_D_TAG = 'urouro/profile';
export const UROURO_EQUIPMENT_SLOTS = ['head', 'hand', 'companion'];

// rarity: common / rare / super。条件で重みが変わる（pickDropItem 参照）。
// render: 装備時の位置微調整（dx, dy は px、size は font-size、rotate は deg）
export const UROURO_ITEMS = [
  // --- 頭 ---
  { id: 'straw-hat', slot: 'head', emoji: '👒', rarity: 'common', render: { dx: 0, dy: 0, size: 34, rotate: -6 } },
  { id: 'cap', slot: 'head', emoji: '🧢', rarity: 'common', render: { dx: 2, dy: 2, size: 30, rotate: 4 } },
  { id: 'sakura', slot: 'head', emoji: '🌸', rarity: 'common', render: { dx: 14, dy: 4, size: 22, rotate: 0 } },
  { id: 'star-hairpin', slot: 'head', emoji: '⭐', rarity: 'rare', render: { dx: -14, dy: 2, size: 22, rotate: -12 } },
  { id: 'top-hat', slot: 'head', emoji: '🎩', rarity: 'rare', render: { dx: 0, dy: -2, size: 32, rotate: -4 } },
  { id: 'crown', slot: 'head', emoji: '👑', rarity: 'super', render: { dx: 0, dy: 0, size: 32, rotate: 0 } },
  // --- 手持ち ---
  { id: 'balloon', slot: 'hand', emoji: '🎈', rarity: 'common', render: { dx: 0, dy: -16, size: 30, rotate: 0 } },
  { id: 'flag', slot: 'hand', emoji: '🚩', rarity: 'common', render: { dx: 0, dy: -6, size: 28, rotate: 0 } },
  { id: 'umbrella', slot: 'hand', emoji: '☂️', rarity: 'common', render: { dx: 0, dy: -4, size: 30, rotate: -24 } },
  { id: 'lantern', slot: 'hand', emoji: '🏮', rarity: 'rare', render: { dx: 0, dy: -2, size: 30, rotate: 0 } },
  { id: 'microphone', slot: 'hand', emoji: '🎤', rarity: 'rare', render: { dx: 0, dy: 0, size: 26, rotate: -10 } },
  { id: 'teddy', slot: 'hand', emoji: '🧸', rarity: 'rare', render: { dx: 0, dy: 0, size: 28, rotate: 0 } },
  // --- お供（1匹だけ連れて歩ける） ---
  { id: 'cat', slot: 'companion', emoji: '🐈', rarity: 'super', render: { size: 27 } },
  { id: 'dog', slot: 'companion', emoji: '🐕', rarity: 'super', render: { size: 27 } },
  { id: 'bird', slot: 'companion', emoji: '🐦', rarity: 'super', render: { size: 23 } },
  { id: 'owl', slot: 'companion', emoji: '🦉', rarity: 'super', render: { size: 25 } },
  { id: 'snail', slot: 'companion', emoji: '🐌', rarity: 'super', render: { size: 25 } }
];

const ITEM_BY_ID = new Map(UROURO_ITEMS.map(item => [item.id, item]));

export function getUrouroItem(itemId) {
  return ITEM_BY_ID.get(String(itemId || '')) || null;
}

/** 装備状態を検証する。未知アイテム・スロット不一致は落とす */
export function sanitizeEquipped(input) {
  const equipped = {};
  if (!input || typeof input !== 'object') return equipped;
  for (const slot of UROURO_EQUIPMENT_SLOTS) {
    const item = getUrouroItem(input[slot]);
    if (item && item.slot === slot) equipped[slot] = item.id;
  }
  return equipped;
}

/** 所持リストを検証する（未知アイテム除去・重複除去） */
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
    return { equipped, owned };
  } catch (_e) {
    return null;
  }
}

/** kind:30078 の content を装備状態として読む。読めなければ null */
export function parseEquipmentContent(content) {
  const state = parseEquipmentState(content);
  return state ? state.equipped : null;
}

export function buildEquipmentContent(equipped, owned = []) {
  const cleanEquipped = sanitizeEquipped(equipped);
  const cleanOwned = sanitizeOwned(owned);
  for (const id of Object.values(cleanEquipped)) {
    if (!cleanOwned.includes(id)) cleanOwned.push(id);
  }
  return JSON.stringify({ v: 2, equipped: cleanEquipped, owned: cleanOwned });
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
  const differsFromRemote = owned.length !== remoteOwned.length
    || owned.some(id => !remoteOwned.includes(id))
    || JSON.stringify(equipped) !== JSON.stringify(remoteEquipped);
  return {
    equipped,
    owned,
    updatedAt: Math.max(localAt || 0, remoteAt || 0),
    differsFromRemote
  };
}

const RARITY_WEIGHT = { common: 10, rare: 4, super: 1 };

/**
 * ドロップ抽選の重み。時間帯・季節・天気・人数・ダンスで寄る。
 * context: { sky, season, falling, crowd, dancing, ownedIds, equippedIds }
 */
export function dropWeight(item, context = {}) {
  let weight = RARITY_WEIGHT[item.rarity] || 1;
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

  // 既に持っているもの・装備中のものは少し出にくくして、新しい出会いを優先する
  if (context.equippedIds && context.equippedIds.has(item.id)) weight *= 0.15;
  else if (context.ownedIds && context.ownedIds.has(item.id)) weight *= 0.4;

  return weight;
}

/** 重み付き抽選でドロップアイテムを1つ選ぶ */
export function pickDropItem(context = {}, random = Math.random) {
  let total = 0;
  const weights = UROURO_ITEMS.map(item => {
    const w = dropWeight(item, context);
    total += w;
    return w;
  });
  let roll = random() * total;
  for (let i = 0; i < UROURO_ITEMS.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return UROURO_ITEMS[i];
  }
  return UROURO_ITEMS[UROURO_ITEMS.length - 1];
}

const ACTIVITY_KEY_PREFIX = 'urouro-activity:';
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

export function clearLocalActivity(pubkey) {
  if (!pubkey) return;
  try {
    localStorage.removeItem(`${ACTIVITY_KEY_PREFIX}${String(pubkey).toLowerCase()}`);
  } catch (_e) { }
}
