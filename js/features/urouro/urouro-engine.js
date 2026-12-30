// ============================================================================
// うろうろ: アバター移動・接近・退場・リアクション飛翔シミュレーション
// ============================================================================

import { pickETagWithHint } from '../../ui/renderers/render-helpers.js';
import { getGraphemeClusterEnd, resolveReactionCustomEmoji } from '../../utils/utils.js';
import { sanitizeUrlCandidate } from '../../utils/sanitize-url.js';
import { extractMatchWords, findSharedWordTarget } from './urouro-words.js';
import { pickDropItem, sanitizeEquipped, sanitizeFaceFrame, URO_COIN_DROP_ID, jstDateKey, activeSeasonalEventsJst, omikujiResultFor } from './urouro-equipment.js';
import { LOTTERY_DROP_ID } from './urouro-lottery.js';
import {
  UROURO_ACTION_KIND as UROURO_ACTION_KIND_ENV,
  UROURO_ACTION_KINDS,
  UROURO_T_TAGS,
  UROURO_LOCAL_ORIGIN,
  urouroOriginForKind
} from './urouro-env.js';
import {
  coinEventAt,
  coinCountForArea,
  coinPositions,
  coinAnchorSchedule,
  coinRatioToPx,
  segmentDistance,
  COIN_DASH_ARRIVE_PX,
  coinDashSpeedPxS,
  coinPracticeDashSpeedPxS,
  COIN_ANCHOR_LIFETIME_MS,
  COIN_EVENT_GAP_MS,
  COIN_EVENT_JOIN_LATE_MIN_REMAINING_MS,
  COIN_PRACTICE_DURATION_MS,
  COIN_PRACTICE_COINS,
  coinPracticeEventId
} from './urouro-coin-event.js';

export const REPLY_DISTANCE = 78;
export const WORD_DISTANCE = 175;
export const REACT_DISTANCE = 145;
export const SEPARATION_DISTANCE = 58;
/** 反発が始まる距離のうち胴体幅によらない分（頭・腕まわり＋少しの間合い）。
 *  デフォルト体型（幅18）同士で従来の58pxになる: 40 + (18+18)/2 = 58 */
export const SEPARATION_BASE_GAP = 40;
/** 完全に重なったときの反発速度（同体型同士では1体あたりこの速さで離れる） */
export const SEPARATION_PUSH_SPEED = 44;
/** 反発の配分比率の下限・上限（痩せ側が弾かれすぎず、太い側も少しは動く） */
export const SEPARATION_SHARE_MIN = 0.15;
export const SEPARATION_SHARE_MAX = 0.85;
/** 1体が受ける反発速度の合計上限（混雑時に弾き飛ばされないため） */
export const SEPARATION_MAX_SPEED = 110;
/** 走り回る衝突のエネルギー係数: キック初速（2体合計）= 衝突軸方向の相対速度 × この係数。
 *  相対速度は両者の速さの和に比例するので、走行同士の正面衝突が一番派手になる */
export const RUN_BOUNCE_CLOSING_FACTOR = 2.4;
/** キック初速（2体合計）の下限・上限（上限はステージ外へ飛ばない範囲） */
export const RUN_BOUNCE_MIN_SPEED = 120;
export const RUN_BOUNCE_MAX_SPEED = 640;
/** キックが発動する相対速度の下限（かすめただけでは弾かない） */
export const RUN_BOUNCE_MIN_CLOSING_SPEED = 50;
/** 弾かれて飛んでいる体が次を弾ける速さの下限（集団への連鎖） */
export const RUN_BOUNCE_CHAIN_MIN_SPEED = 120;
/** ぼよーんのバネ定数（1/s^2）と減衰（1/s）。行き過ぎて少し戻り、約1秒で収まる */
export const RUN_BOUNCE_SPRING_K = 60;
export const RUN_BOUNCE_SPRING_C = 5.5;
/** 弾かれ状態の最長持続時間と、弾かれた直後の再キック防止時間 */
export const RUN_BOUNCE_DURATION_MS = 1000;
export const RUN_BOUNCE_COOLDOWN_MS = 400;
/** 弾かれ速度の上限（1体あたり） */
export const RUN_BOUNCE_MAX_KNOCK_SPEED = 460;
/** 雪玉: 飛ぶ速さ（px/s）・既定の飛距離・着弾点で当たる半径 */
export const SNOWBALL_SPEED = 380;
export const SNOWBALL_DEFAULT_DIST = 220;
export const SNOWBALL_MAX_DIST = 420;
export const SNOWBALL_HIT_RADIUS = 56;
/** 雪玉が当たったときのキック初速（ぼよーんの弱い版。体型比で配分される） */
export const SNOWBALL_KICK_SPEED = 150;
/** バネの変位として扱う上限（ステージ端で引っ張られすぎないため） */
export const RUN_BOUNCE_MAX_OFFSET = 140;
/** 太り具合バランスの基準幅（デフォルト体型。ここでは従来どおりの速さ・範囲） */
export const BODY_WIDTH_REFERENCE = 18;
/** 移動速度倍率: 最も痩せたとき（幅6） */
export const BODY_SPEED_MULTIPLIER_SLIM = 1.12;
/** 移動速度倍率: 最も太いとき（幅46） */
export const BODY_SPEED_MULTIPLIER_FAT = 0.88;
/** 拾い範囲: 幅1pxあたりの増減（基準42px、34〜58pxに丸める） */
export const DROP_PICKUP_RADIUS_PER_WIDTH = 0.5;
export const DROP_PICKUP_RADIUS_MIN = 34;
export const DROP_PICKUP_RADIUS_MAX = 58;
/** ハイタッチ範囲: 基準240px、幅1pxあたり3px増減（幅6で204px、幅46で324px。メリハリ強め） */
export const HIGHFIVE_RANGE = 240;
export const HIGHFIVE_RANGE_PER_WIDTH = 3;
/** ハイタッチ範囲の画面比率連動: ステージ短辺520pxで係数1.0、0.6〜1.15に丸める */
export const HIGHFIVE_RANGE_STAGE_REFERENCE = 520;
export const HIGHFIVE_RANGE_SCALE_MIN = 0.6;
export const HIGHFIVE_RANGE_SCALE_MAX = 1.15;
export const DEFAULT_STAY_MS = 72_000;
// バックフィルで新規に現れる人の出現間隔（復帰直後の集中を避ける）
export const BACKFILL_SPAWN_INTERVAL_MS = 200;
export const REACTOR_ONLY_STAY_MS = 32_000;
export const SPEECH_MIN_MS = 12_000;
export const SPEECH_MAX_MS = 22_000;
export const REACTION_PROJECTILE_MIN_MS = 700;
export const REACTION_PROJECTILE_MAX_MS = 900;
export const POP_DURATION_MS = 550;
/** 胴体の最小幅（投稿1回目） */
export const BODY_MIN_WIDTH = 18;
/** 胴体の最大幅（投稿を重ねると近づく） */
export const BODY_MAX_WIDTH = 46;
/** 走って痩せたときの胴体の最小幅（デフォルトより細い） */
export const BODY_SLIM_MIN_WIDTH = 6;
/** 胴体が太っていく速さ（大きいほどゆっくり） */
const BODY_GROWTH_SCALE = 4.5;
/** 退場後もこの時間内に戻ってきたら投稿数（太さ）を引き継ぐ */
export const RETURN_GRACE_MS = 5 * 60_000;
const MAX_DEPARTED_STATS = 500;
/** 着弾したリアクションが頭の周りを回る時間 */
export const ORBIT_DURATION_MS = 9_000;
/** 1人の頭の周りを回るリアクションの最大数 */
export const MAX_ORBITERS = 6;
/** 周回速度（rad/s） */
const ORBIT_SPIN_SPEED = 2.4;
/** 画面内が少人数のときの滞在時間倍率（のんびり居座る） */
export const CROWD_STAY_MAX_MULTIPLIER = 2.5;
/** 画面内が混雑しているときの滞在時間倍率 */
export const CROWD_STAY_MIN_MULTIPLIER = 1;
/** この人数以下なら最大倍率 */
const CROWD_STAY_FEW_COUNT = 3;
/** maxAvatars に対してこの割合以上埋まっていれば最小倍率 */
const CROWD_STAY_FULL_RATIO = 0.8;

const STAGE_PAD_X = 56;
const STAGE_PAD_TOP = 144;
const STAGE_PAD_BOTTOM = 48;
const LEAVE_OFFSCREEN_MARGIN = 64;
const WORD_CONTEXT_WINDOW_MS = 90_000;
const MAX_SEEN_EVENT_IDS = 2000;
const MAX_RECENT_AUTHORS = 1000;

/** 広場アクションのエフェメラル kind（yabu.me は約5分保持するので古いものは無視する）。
 * 送信は環境ごとの kind、受信は両 kind を受け付けて起源で振り分ける。 */
export const UROURO_ACTION_KIND = UROURO_ACTION_KIND_ENV;
export { UROURO_ACTION_KINDS, UROURO_LOCAL_ORIGIN };
/** βマーク（ベータ起源アクションの印）が最後のベータ合図から残る時間 */
export const BETA_MARK_TTL_MS = 30_000;
/** 本番合図が直近のときにβチップを薄くする濃さ（ベータ在席はほんのり残る） */
export const BETA_MARK_DIM_OPACITY = 0.4;

/** そのアバターに今βマークが出るか */
export function betaMarkActive(av, now = Date.now()) {
  return !!av && (av.betaMarkUntil || 0) > now;
}

/** βマークが薄い状態か（直近の合図が本番起源で、ベータ在席だけ残っている） */
export function betaMarkDimmed(av, now = Date.now()) {
  return betaMarkActive(av, now) && av.lastActionOrigin === 'production';
}
export const UROURO_ACTIONS = {
  jump: { durationMs: 700, cooldownMs: 1_000 },
  wave: { durationMs: 1_600, cooldownMs: 3_000 },
  // 拍手（伝播・連鎖なしの単発）
  clap: { durationMs: 1_200, cooldownMs: 2_000 },
  // 雪玉（雪が降っている時間帯だけ。向き・距離はタグで渡す）
  snowball: { durationMs: 900, cooldownMs: 3_000 },
  run: { durationMs: 5_000, cooldownMs: 10_000 },
  dance: { durationMs: 8_000, cooldownMs: 15_000 },
  firework: { durationMs: 2_600, cooldownMs: 3_000 },
  bonfire: { durationMs: 2_600, cooldownMs: 3_000 },
  cracker: { durationMs: 1_800, cooldownMs: 3_000 },
  // 広場から投稿・リアクションした合図（キラキラ＋名前ピルの強調）
  post: { durationMs: 1_600, cooldownMs: 1_000 },
  react: { durationMs: 1_600, cooldownMs: 1_000 },
  // 装備の付け替え合図（タグに現在の装備を載せて即時反映する）
  equip: { durationMs: 1_600, cooldownMs: 500 },
  // ハイタッチ（相手の pubkey を p タグに載せる。離れていれば歩いて近寄る）
  highfive: { durationMs: 1_600, cooldownMs: 10_000 },
  // 実績解除の合図（隠し・条件秘密のものだけ送る）
  achievement: { durationMs: 1_600, cooldownMs: 1_000 },
  // ジュークボックスで曲を流す合図（naddr タグに曲のアドレス）
  jukebox: { durationMs: 1_600, cooldownMs: 30_000 },
  // おみくじ（正月期間だけ。結果は pubkey＋JST日付で決定的に決まる）
  omikuji: { durationMs: 2_600, cooldownMs: 15_000 },
  // コインイベントのアンカー直線移動（目標は target タグのステージ比）。
  // 走り回るのクールダウンとは別枠なので、先に走ってもアンカー移動は使える
  anchor: { durationMs: 6_000, cooldownMs: 600 },
  // 日替わり練習の自己ベスト更新合図（tally タグに更新後のベスト枚数。
  // 受信側はその人のアバターに吹き出しを出す。音は鳴らさない）
  'practice-best': { durationMs: 2_600, cooldownMs: 10_000 },
  // うろずもう（試作）: 対戦の合図。sumo タグに局面を載せる
  sumo: { durationMs: 1_600, cooldownMs: 0 } // 合図は落とせない（start直後のstate等）のでクールダウンなし
};
/** うろずもう合図の鮮度許容幅（端末間の時計ズレで乱入が落ちないよう他アクションより広く取る） */
const SUMO_ACTION_FRESHNESS_SEC = 60;
/** ダンスが伝播する半径 */
const DANCE_SPREAD_RADIUS = 160;
/** 装備ドロップ: 同時最大数・寿命・拾える半径 */
export const DROP_MAX = 2;
export const DROP_LIFETIME_MS = 60_000;
export const DROP_PICKUP_RADIUS = 42;
/** ドロップ間隔（本番レート。初期優遇の45〜90秒から2倍に絞った） */
export const DROP_INTERVAL_BASE_MS = 90_000;
export const DROP_INTERVAL_SPAN_MS = 90_000;
export const DROP_INTERVAL_CROWD_BASE_MS = 60_000;
export const DROP_INTERVAL_CROWD_SPAN_MS = 60_000;
/**
 * ドロップを遊べる最小ステージ高さ。
 * ドロップY範囲は上余白（最大144px）から「高さ-90px」までで、
 * 420pxなら186px、360pxで126px、240pxでは約49pxになる。拾い半径42px（直径84px）に対して
 * 186pxあれば縦方向にも十分な逃げ場があり、狭い帯へ全ドロップが寄る状態を避けられる。
 * 480pxまで上げるとiPhone SE縦持ち（ステージ約430px前後）でも止まってしまうため420pxとした。
 */
export const MIN_DROP_STAGE_HEIGHT = 420;
/**
 * ドロップを遊べる最小ステージ幅。
 * ドロップX範囲は左右余白（幅の14%、最大56px）の内側で、幅300pxなら約216px、
 * engine最小の240pxでも約174pxある。拾い直径84pxに対して横方向の逃げ場は
 * 縦より十分にあり、横のチート余地は小さい。それでも念のため、極端に狭い
 * ウィンドウ／分割画面では止める。420pxにしないのは、スマホ縦持ちのステージ幅が
 * 360〜430px程度で、420pxだとスマホ縦持ちでも止まってしまうため。
 * 300pxなら現代のスマホ（最小360px前後）は全て通る。
 */
export const MIN_DROP_STAGE_WIDTH = 300;

/**
 * pubkey から可愛らしいパステルカラーを安定生成する
 * @param {string} pubkey
 * @returns {{ bodyBg: string, bodyStroke: string, bodyHighlight: string }}
 */
export function pubkeyToPastelColor(pubkey) {
  let hash = 2166136261;
  const src = String(pubkey || 'nokakoi');
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hue = Math.abs(hash) % 360;
  return {
    bodyBg: `hsl(${hue}, 74%, 85%)`,
    bodyStroke: `hsl(${hue}, 52%, 64%)`,
    bodyHighlight: `hsl(${hue}, 88%, 94%)`
  };
}

function normalizePubkey(pk) {
  return typeof pk === 'string' && pk ? pk.trim().toLowerCase() : '';
}

function clamp(val, min, max) {
  if (min > max) return (min + max) / 2;
  return Math.max(min, Math.min(max, val));
}

function getStageBounds(width, height) {
  const safeW = Math.max(240, Number(width) || 800);
  const safeH = Math.max(220, Number(height) || 520);
  const padX = Math.min(STAGE_PAD_X, Math.floor(safeW * 0.14));
  const padTop = Math.min(STAGE_PAD_TOP, Math.floor(safeH * 0.42));
  const padBottom = Math.min(STAGE_PAD_BOTTOM, Math.floor(safeH * 0.16));
  return {
    width: safeW,
    height: safeH,
    minX: padX,
    maxX: Math.max(padX + 1, safeW - padX),
    minY: padTop,
    maxY: Math.max(padTop + 1, safeH - padBottom)
  };
}

/**
 * 返信先ユーザーの pubkey を解決する（eタグによる返信がある場合のみ）
 * @param {object} ev
 * @param {Map<string, string>} recentEventAuthors
 * @returns {string|null}
 */
export function resolveReplyTargetPubkey(ev, recentEventAuthors) {
  if (!ev || !Array.isArray(ev.tags)) return null;
  const picked = pickETagWithHint(ev);
  if (!picked || !picked.eventId) return null;

  const selfPk = normalizePubkey(ev.pubkey);
  if (recentEventAuthors && recentEventAuthors.has(picked.eventId)) {
    const cachedAuthor = normalizePubkey(recentEventAuthors.get(picked.eventId));
    if (cachedAuthor && cachedAuthor !== selfPk) return cachedAuthor;
  }

  const hintPk = normalizePubkey(picked.pubkey);
  if (hintPk && hintPk !== selfPk) return hintPk;

  for (const tag of ev.tags) {
    if (!Array.isArray(tag) || tag[0] !== 'p' || !tag[1]) continue;
    const pk = normalizePubkey(tag[1]);
    if (pk && pk !== selfPk) return pk;
  }

  return null;
}

/**
 * リアクション対象イベント作成者の pubkey を解決する
 */
function resolveReactionTargetPubkey(ev, recentEventAuthors) {
  if (!ev || !Array.isArray(ev.tags)) return null;
  const picked = pickETagWithHint(ev);
  const selfPk = normalizePubkey(ev.pubkey);

  if (picked && picked.eventId) {
    if (recentEventAuthors && recentEventAuthors.has(picked.eventId)) {
      const cachedAuthor = normalizePubkey(recentEventAuthors.get(picked.eventId));
      if (cachedAuthor) return cachedAuthor;
    }
    const hintPk = normalizePubkey(picked.pubkey);
    if (hintPk) return hintPk;
  }

  const pTags = ev.tags
    .filter(tag => Array.isArray(tag) && tag[0] === 'p' && tag[1])
    .map(tag => normalizePubkey(tag[1]))
    .filter(Boolean);

  if (pTags.length === 0) return null;
  // 最後の p タグを優先しつつ、自分以外がいればそちらを選ぶ
  for (let i = pTags.length - 1; i >= 0; i--) {
    if (pTags[i] !== selfPk) return pTags[i];
  }
  return pTags[pTags.length - 1];
}

function firstTwoGraphemes(text) {
  if (!text) return '';
  const firstEnd = getGraphemeClusterEnd(text) || 1;
  const first = text.slice(0, firstEnd);
  if (firstEnd >= text.length) return first;
  const rest = text.slice(firstEnd);
  const secondEnd = getGraphemeClusterEnd(rest) || 1;
  const second = rest.slice(0, secondEnd);
  // 絵文字1文字のみなら1グラフェム、ASCII 2文字なら2文字まで返す
  if (/^[\u0020-\u007E]+$/.test(first) && /^[\u0020-\u007E]+$/.test(second)) {
    return first + second;
  }
  return first;
}

/**
 * kind:7 イベントから表示用絵文字またはカスタム絵文字情報を抽出する
 * @param {object} ev
 * @returns {{ type: 'emoji', text: string } | { type: 'custom', shortcode: string, url: string, fallbackText: string }}
 */
export function resolveReactionVisual(ev) {
  const raw = ev && typeof ev.content === 'string' ? ev.content.trim() : '';
  const shortcodeMatch = raw.match(/^:([a-zA-Z0-9_+-]+):$/);
  if (shortcodeMatch) {
    const shortcode = shortcodeMatch[1];
    const tags = Array.isArray(ev?.tags) ? ev.tags : [];
    const emojiTags = tags.filter(tag => Array.isArray(tag) && tag[0] === 'emoji' && tag[1] && tag[2]);
    const exactTag = emojiTags.find(tag => String(tag[1]) === shortcode);
    if (exactTag) {
      const safeUrl = sanitizeUrlCandidate(String(exactTag[2]));
      if (safeUrl) {
        return {
          type: 'custom',
          shortcode,
          url: safeUrl,
          fallbackText: '✨'
        };
      }
    }
    try {
      const resolved = resolveReactionCustomEmoji({ content: raw, emojiTags });
      if (resolved && resolved.url) {
        const safeUrl = sanitizeUrlCandidate(resolved.url);
        if (safeUrl) {
          return {
            type: 'custom',
            shortcode: resolved.shortcode || shortcode,
            url: safeUrl,
            fallbackText: '✨'
          };
        }
      }
    } catch (_e) { }
    return { type: 'emoji', text: '✨' };
  }

  if (!raw || raw === '+') {
    return { type: 'emoji', text: '❤️' };
  }
  if (raw === '-') {
    return { type: 'emoji', text: '👎' };
  }
  return { type: 'emoji', text: firstTwoGraphemes(raw) || '❤️' };
}

function addBoundedSet(set, key, maxSize) {
  if (set.has(key)) return;
  set.add(key);
  while (set.size > maxSize) {
    const oldest = set.values().next().value;
    if (oldest === undefined) break;
    set.delete(oldest);
  }
}

function setBoundedMap(map, key, val, maxSize) {
  if (map.has(key)) map.delete(key);
  map.set(key, val);
  while (map.size > maxSize) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
}

/**
 * 画面内の人数に応じた滞在時間倍率を返す（少ないほど長く、多いほど短く）
 * @param {number} activeCount 退場中でないアバター数
 * @param {number} maxAvatars ステージの最大アバター数
 * @returns {number}
 */
export function getCrowdStayMultiplier(activeCount, maxAvatars) {
  const count = Math.max(0, Number(activeCount) || 0);
  const fullCount = Math.max(CROWD_STAY_FEW_COUNT + 1, (Number(maxAvatars) || 0) * CROWD_STAY_FULL_RATIO);
  if (count <= CROWD_STAY_FEW_COUNT) return CROWD_STAY_MAX_MULTIPLIER;
  if (count >= fullCount) return CROWD_STAY_MIN_MULTIPLIER;
  const t = (count - CROWD_STAY_FEW_COUNT) / (fullCount - CROWD_STAY_FEW_COUNT);
  return CROWD_STAY_MAX_MULTIPLIER - (CROWD_STAY_MAX_MULTIPLIER - CROWD_STAY_MIN_MULTIPLIER) * t;
}

// 滞在の終わりが近づくとアバターを少し透けさせる（退場の唐突さを和らげる）。
// 滞在の最初から少しずつ薄くなり、終わりで 0.55 になる。早めに薄くなる分、
// リアクションや返信で滞在が戻ったときの濃さの変化も分かりやすい。
export const STAY_FADE_START_RATIO = 0;
export const STAY_FADE_MIN_OPACITY = 0.55;

/**
 * 滞在の経過割合から透け具合（opacity係数）を返す。
 * 退場判定と同じ「経過時間 ÷（滞在時間 × 人数倍率）」で数えるため、
 * 投稿・アクションで滞在がリセットされれば濃さも自動で戻る。
 * 書き込みを減らすため 0.01 刻みに丸める。
 * @param {number} elapsedMs 最後の活動からの経過ミリ秒
 * @param {number} stayMs 倍率込みの滞在ミリ秒
 * @returns {number} 0.55〜1
 */
export function getStayFadeOpacity(elapsedMs, stayMs) {
  const stay = Number(stayMs) || 0;
  if (stay <= 0) return 1;
  const ratio = clamp((Number(elapsedMs) || 0) / stay, 0, 1);
  if (ratio <= STAY_FADE_START_RATIO) return 1;
  const t = (ratio - STAY_FADE_START_RATIO) / (1 - STAY_FADE_START_RATIO);
  const opacity = 1 - (1 - STAY_FADE_MIN_OPACITY) * t;
  return Math.round(opacity * 100) / 100;
}

/**
 * 投稿数から胴体の幅を返す（少しずつ太り、上限に近づくほど緩やか）
 * @param {number} postCount
 * @returns {number}
 */
export function getBodyWidth(postCount) {
  const n = Number(postCount) || 0;
  if (n < 1) {
    // 走って痩せるとデフォルトより細くなる（下限あり）
    return Math.max(BODY_SLIM_MIN_WIDTH, BODY_MIN_WIDTH - (1 - n) * 2);
  }
  const t = 1 - Math.exp(-(n - 1) / BODY_GROWTH_SCALE);
  return BODY_MIN_WIDTH + (BODY_MAX_WIDTH - BODY_MIN_WIDTH) * t;
}

/** アバターの現在の胴体幅（表示中の幅があればそれ、なければ投稿数から推定） */
export function getAvatarBodyWidth(av) {
  const w = av && typeof av.bodyWidth === 'number' && Number.isFinite(av.bodyWidth)
    ? av.bodyWidth
    : getBodyWidth(av ? av.postCount : 0);
  return clamp(w, BODY_SLIM_MIN_WIDTH, BODY_MAX_WIDTH);
}

/** 反発計算に使う胴体幅 */
export function getSeparationWidth(av) {
  return getAvatarBodyWidth(av);
}

function clampBodyWidth(width) {
  const w = Number(width);
  return clamp(Number.isFinite(w) ? w : BODY_WIDTH_REFERENCE, BODY_SLIM_MIN_WIDTH, BODY_MAX_WIDTH);
}

/**
 * 胴体幅から移動速度の倍率を返す。
 * 基準幅18で1.0、幅6で1.12、幅46で0.88（基準の前後で線形に補間）。
 * 痩せているほど速く、太いほど少しゆっくり。
 */
export function getBodySpeedMultiplier(width) {
  const w = clampBodyWidth(width);
  if (w <= BODY_WIDTH_REFERENCE) {
    const t = (BODY_WIDTH_REFERENCE - w) / (BODY_WIDTH_REFERENCE - BODY_SLIM_MIN_WIDTH);
    return 1 + (BODY_SPEED_MULTIPLIER_SLIM - 1) * t;
  }
  const t = (w - BODY_WIDTH_REFERENCE) / (BODY_MAX_WIDTH - BODY_WIDTH_REFERENCE);
  return 1 - (1 - BODY_SPEED_MULTIPLIER_FAT) * t;
}

/**
 * 胴体幅からドロップの拾い範囲（半径px）を返す。
 * 基準幅18で従来の42px、太いほど広く、痩せているほど狭い。
 * stageShortSide（ステージの短い辺）を渡すと画面比率で係数がかかる
 * （小さい画面では出現帯に対する拾い円の面積比が大きくなるため）。
 */
export function getDropPickupRadius(width, stageShortSide) {
  const w = clampBodyWidth(width);
  const base = clamp(
    DROP_PICKUP_RADIUS + (w - BODY_WIDTH_REFERENCE) * DROP_PICKUP_RADIUS_PER_WIDTH,
    DROP_PICKUP_RADIUS_MIN,
    DROP_PICKUP_RADIUS_MAX
  );
  return Math.round(base * getStageShortSideScale(stageShortSide));
}

/** コイン拾い範囲のアスペクト比補正: この比までは従来どおり、超えた分だけ広げる */
export const COIN_PICKUP_ASPECT_REFERENCE = 1.4;
/** アスペクト比補正の上限（触れてないのに拾う見た目にならない範囲） */
export const COIN_PICKUP_ASPECT_SCALE_MAX = 1.4;

/**
 * コイン拾い範囲（半径px）。ドロップと違い係数に上限・下限を付けず、
 * 短辺に比例させる。ダッシュ速度も短辺比例なので、ステージ比で測った
 * 拾い回廊の幅と到達時間が画面の大きさによらず揃い、途中圧縮で
 * 拾いやすくなる得が残らない。
 *
 * ただし横に長いステージでは、短辺比例だけだと面積あたりの回廊カバー率が
 * アスペクト比（長辺/短辺）に反比例して落ちる（横断に時間がかかるため）。
 * stageLongSide を渡すと、基準比を超えた分だけ sqrt で半径を広げて補正する
 * （短辺×sqrt(比) は面積の平方根比例と同等）。補正は1以上のみで、
 * どの画面でも従来半径を下回らない（ナーフなし）。
 */
export function getCoinPickupRadius(width, stageShortSide, stageLongSide) {
  const w = clampBodyWidth(width);
  const base = clamp(
    DROP_PICKUP_RADIUS + (w - BODY_WIDTH_REFERENCE) * DROP_PICKUP_RADIUS_PER_WIDTH,
    DROP_PICKUP_RADIUS_MIN,
    DROP_PICKUP_RADIUS_MAX
  );
  const shortSide = Number(stageShortSide);
  if (!Number.isFinite(shortSide) || shortSide <= 0) return Math.round(base);
  let scale = shortSide / HIGHFIVE_RANGE_STAGE_REFERENCE;
  const longSide = Number(stageLongSide);
  if (Number.isFinite(longSide) && longSide > shortSide) {
    const aspect = longSide / shortSide;
    if (aspect > COIN_PICKUP_ASPECT_REFERENCE) {
      scale *= Math.min(
        COIN_PICKUP_ASPECT_SCALE_MAX,
        Math.sqrt(aspect / COIN_PICKUP_ASPECT_REFERENCE)
      );
    }
  }
  return Math.round(base * scale);
}

/**
 * コイン拾い範囲（楕円の半径px {x, y}）。
 * 日替わり練習（practice=true）は順位を画面によらない同条件にするため、
 * 配置と同じ相対座標で円になるよう軸ごとにステージ寸法へ比例させる
 * （基準520pxで42px＝相対比8.1%）。広い画面では見た目かなり離れていても
 * 拾えるが、練習は同条件を優先する（べったん判断 2026-12-23）。
 * シャワー・自由練習は枚数が面積比例で同条件の必要がなく、報酬も
 * 拾った分だけ増えるため、見た目の自然さを優先して円のまま
 * アスペクト比の sqrt 補正（getCoinPickupRadius）に留める。
 * 練習は下限なしの純比例（下限を付けると小さいウィンドウほど相対半径が
 * 膨らみ、縮めるほど有利になるため。べったん判断 2026-12-23）。
 * シャワーは従来半径が下限で、どの画面でもナーフにならない。
 * stageWidth/stageHeight はステージ寸法、
 * boundsWidth/boundsHeight はコイン配置が写る範囲の寸法（比例の基準）。
 */
export function getCoinPickupRadii(
  width, stageWidth, stageHeight, practice = false,
  boundsWidth = stageWidth, boundsHeight = stageHeight
) {
  const w = clampBodyWidth(width);
  const base = clamp(
    DROP_PICKUP_RADIUS + (w - BODY_WIDTH_REFERENCE) * DROP_PICKUP_RADIUS_PER_WIDTH,
    DROP_PICKUP_RADIUS_MIN,
    DROP_PICKUP_RADIUS_MAX
  );
  const sw = Number(stageWidth);
  const sh = Number(stageHeight);
  const bw = Number(boundsWidth);
  const bh = Number(boundsHeight);
  if (!practice || !Number.isFinite(bw) || !Number.isFinite(bh) || bw <= 0 || bh <= 0) {
    const r = getCoinPickupRadius(width, Math.min(sw, sh), Math.max(sw, sh));
    return { x: r, y: r };
  }
  // 練習は下限なしの純比例（配置マトリクス共通なので相対比を全画面で揃える。
  // 下限を付けると小さいウィンドウほど相対半径が膨らみ、縮めるほど有利になる）
  // 0除算防止のため 1px 未満にだけしない
  return {
    x: Math.max(1, Math.round(base * (bw / HIGHFIVE_RANGE_STAGE_REFERENCE))),
    y: Math.max(1, Math.round(base * (bh / HIGHFIVE_RANGE_STAGE_REFERENCE)))
  };
}

/** ステージ短辺から画面比率の係数を返す（小さい画面ほど範囲も小さく、相対的な広さを揃える） */
export function getStageShortSideScale(stageShortSide) {
  const shortSide = Number(stageShortSide);
  if (!Number.isFinite(shortSide) || shortSide <= 0) return 1;
  return clamp(
    shortSide / HIGHFIVE_RANGE_STAGE_REFERENCE,
    HIGHFIVE_RANGE_SCALE_MIN,
    HIGHFIVE_RANGE_SCALE_MAX
  );
}

/** ステージ短辺からハイタッチ範囲の係数を返す */
export function getHighfiveRangeScale(stageShortSide) {
  return getStageShortSideScale(stageShortSide);
}

/**
 * 胴体幅からハイタッチの選択範囲（半径px）を返す。
 * 基準幅18で従来の240px、太いほど遠くの相手を選べる。
 * stageShortSide（ステージの短い辺）を渡すと画面比率で係数がかかる。
 */
export function getHighfiveRange(width, stageShortSide) {
  const w = clampBodyWidth(width);
  const base = HIGHFIVE_RANGE + (w - BODY_WIDTH_REFERENCE) * HIGHFIVE_RANGE_PER_WIDTH;
  return Math.round(base * getHighfiveRangeScale(stageShortSide));
}

/**
 * 2体の反発が始まる中心間距離。胴体の半幅どうしの和に、
 * 頭・腕まわりの間合い（SEPARATION_BASE_GAP）を足したもの。
 * 太い同士は少し早めに、痩せ同士はもう少し近づける。
 */
export function getSeparationDistance(widthA, widthB) {
  const wa = clamp(Number(widthA) || BODY_MIN_WIDTH, BODY_SLIM_MIN_WIDTH, BODY_MAX_WIDTH);
  const wb = clamp(Number(widthB) || BODY_MIN_WIDTH, BODY_SLIM_MIN_WIDTH, BODY_MAX_WIDTH);
  return SEPARATION_BASE_GAP + (wa + wb) / 2;
}

/**
 * 反発の押し戻し配分。太い側はあまり動かず、痩せた側が多く押し出される。
 * 戻り値の a は「a が受ける割合」（相手の幅が大きいほど大きくなる）。
 */
export function getSeparationShares(widthA, widthB) {
  const wa = clamp(Number(widthA) || BODY_MIN_WIDTH, BODY_SLIM_MIN_WIDTH, BODY_MAX_WIDTH);
  const wb = clamp(Number(widthB) || BODY_MIN_WIDTH, BODY_SLIM_MIN_WIDTH, BODY_MAX_WIDTH);
  const shareA = clamp(wb / (wa + wb), SEPARATION_SHARE_MIN, SEPARATION_SHARE_MAX);
  return { a: shareA, b: 1 - shareA };
}

/**
 * 走り回る衝突で弾くキックの初速（2体合計、px/s）。
 * 衝突軸方向の相対速度に比例する（走行同士の正面衝突では両者の速さの和になる）。
 * 配分は getSeparationShares と同じで、細い側が大きく弾かれ、太い側は少しだけ動く。
 */
export function getRunBounceSpeed(closingSpeed) {
  const closing = Number.isFinite(closingSpeed) ? Math.max(0, closingSpeed) : 0;
  return clamp(
    closing * RUN_BOUNCE_CLOSING_FACTOR,
    RUN_BOUNCE_MIN_SPEED,
    RUN_BOUNCE_MAX_SPEED
  );
}

/** 食べ物・飲み物の絵文字か（カスタム絵文字は対象外）。Unicodeの食品ブロック中心に判定する */
export function isFoodEmoji(text) {
  if (!text) return false;
  const cp = String(text).codePointAt(0);
  if (!cp) return false;
  // 食器は食べない
  if (cp === 0x1F374 || cp === 0x1F37D || cp === 0x1F944 || cp === 0x1F962) return false;
  return (
    (cp >= 0x1F345 && cp <= 0x1F37F) || // 🍅〜🍿 食品・飲料ブロック
    (cp >= 0x1F950 && cp <= 0x1F96F) || // 🥐〜🥯
    (cp >= 0x1F9C0 && cp <= 0x1F9CB) || // 🧀🧁🧂🧃🧄🧅🧆🧇🧈🧉🧊🧋
    cp === 0x1F32D || cp === 0x1F32E || cp === 0x1F32F || // 🌭🌮🌯
    cp === 0x1F330 || cp === 0x1F33D || cp === 0x1F336 || // 🌰🌽🌶
    cp === 0x1F382 || cp === 0x2615 || // 🎂☕
    cp === 0x1F9AA || // 🦪
    (cp >= 0x1FAD0 && cp <= 0x1FAD2) // 🫐🫑🫒
  );
}

function responsiveMaxAvatars(width) {
  if (width < 520) return 14;
  if (width > 1000) return 30;
  return 22;
}

function responsiveMaxBubbles(width) {
  return width < 520 ? 4 : 7;
}

export class UrouroEngine {
  /**
   * @param {{ width?: number, height?: number, maxAvatars?: number, maxBubbles?: number, random?: () => number, now?: number }} [options]
   */
  constructor(options = {}) {
    this.random = typeof options.random === 'function' ? options.random : Math.random;
    // 広場の空気音（吹き出し・到着）の通知先。エンジン自体は音を鳴らさない
    this.onSound = typeof options.onSound === 'function' ? options.onSound : null;
    // 装備ドロップを拾ったときの通知先（装備・保存・公開はビュー側）
    this.onPickup = typeof options.onPickup === 'function' ? options.onPickup : null;
    // アイテムドロップが自分の画面に現れたときの通知先（拾い率カウンタ用）
    this.onDropSpawn = typeof options.onDropSpawn === 'function' ? options.onDropSpawn : null;
    // 自分の近くに来た人の通知先（実績帳のすれ違いカウント用）
    this.onBump = typeof options.onBump === 'function' ? options.onBump : null;
    this.onDanceSpread = typeof options.onDanceSpread === 'function' ? options.onDanceSpread : null;
    // あいさつ連鎖が成立したときの通知先（実績帳用。参加者全員の pubkey を渡す）
    this.onWaveChain = typeof options.onWaveChain === 'function' ? options.onWaveChain : null;
    this.onRemoteAchievement = typeof options.onRemoteAchievement === 'function' ? options.onRemoteAchievement : null;
    this.onRemoteJukebox = typeof options.onRemoteJukebox === 'function' ? options.onRemoteJukebox : null;
    this.onRemoteSumo = typeof options.onRemoteSumo === 'function' ? options.onRemoteSumo : null;
    // 突発コインイベントの通知先（音・HUD・結果の保存はビュー側）
    this.onCoinEventStart = typeof options.onCoinEventStart === 'function' ? options.onCoinEventStart : null;
    this.onCoinEventEnd = typeof options.onCoinEventEnd === 'function' ? options.onCoinEventEnd : null;
    this.onCoinPickup = typeof options.onCoinPickup === 'function' ? options.onCoinPickup : null;
    this._nearSelf = new Set();
    this.fixedMaxAvatars = typeof options.maxAvatars === 'number' ? options.maxAvatars : null;
    this.fixedMaxBubbles = typeof options.maxBubbles === 'number' ? options.maxBubbles : null;
    this.width = Math.max(240, Number(options.width) || 800);
    this.height = Math.max(220, Number(options.height) || 520);
    this.maxAvatars = this.fixedMaxAvatars ?? responsiveMaxAvatars(this.width);
    this.maxBubbles = this.fixedMaxBubbles ?? responsiveMaxBubbles(this.width);

    this.avatars = new Map();
    this.projectiles = [];
    this.snowballs = [];
    this.pops = [];
    this.seenEventIds = new Set();
    this.recentEventAuthors = new Map();
    /** 退場したアバターの投稿数（RETURN_GRACE_MS 内の再登場で引き継ぐ） */
    this.departedStats = new Map();
    this._nextEntityId = 1;
    const initialNow = typeof options.now === 'number' ? options.now : Date.now();
    this.startedAtSec = Math.floor(initialNow / 1000);
    // 装備ドロップ（端末ローカル）。自分のアバターが近づいたときだけ拾える
    this.drops = [];
    // 焚き火（消費アイテム）。置かれるとみんなが周りに集まってくる。夜ほど強い
    this.bonfires = [];
    // 走り回る衝突の再キック防止はペア単位（太いランナーが集団を次々弾けるように）
    this._runBouncePairs = new Map();
    this.selfPubkey = '';
    this.equipmentByPubkey = new Map();
    this.faceFrameByPubkey = new Map();
    this._dropContext = { sky: 'day', season: 'rain', falling: false };
    this._ownedItemIds = new Set();
    this._equippedItemIds = new Set();
    // 最初の1個は少し早めに落として「拾えるものがある」と気づけるように
    this._nextDropAt = initialNow + 20_000;
    this._lastDropStepAt = initialNow;
    // 同じブラウザの複数窓ではドロップ担当の1窓だけが抽選・拾いを行う。
    // 担当でない窓では出現・拾い・寿命を止め、ドロップも表示しない
    this._dropLeaderEnabled = true;
    // 突発コインイベント（個人別フィールド）。開催中だけ保持する
    this.coinEvent = null;
    // 終了・見送り済みのイベントID（再開・再生防止）
    this._coinEventHandled = new Set();
    this._coinEventLastStepAt = initialNow;
  }

  /** 拾える人（ログイン中・署名できる自分）を設定する。空なら誰も拾えない */
  setSelfPubkey(pubkey) {
    const next = normalizePubkey(pubkey) || '';
    if (next !== this.selfPubkey) {
      this._nearSelf.clear();
    }
    this.selfPubkey = next;
  }

  /** 空・季節・天気をドロップ抽選へ渡す */
  setDropContext(context) {
    if (context && typeof context === 'object') {
      this._dropContext = { ...this._dropContext, ...context };
    }
  }

  /** 所持・装備中アイテム（抽選で少し出にくくするため） */
  setOwnedItems(ownedIds, equipped) {
    this._ownedItemIds = new Set(Array.isArray(ownedIds) ? ownedIds : []);
    this._equippedItemIds = new Set(Object.values(sanitizeEquipped(equipped)));
  }

  /** アバターの装備見た目を設定する（出現前でも保持し、退場後も覚えている） */
  setAvatarEquipment(pubkey, equipped) {
    const pk = normalizePubkey(pubkey);
    if (!pk) return;
    const clean = sanitizeEquipped(equipped);
    this.equipmentByPubkey.delete(pk);
    this.equipmentByPubkey.set(pk, clean);
    while (this.equipmentByPubkey.size > 300) {
      this.equipmentByPubkey.delete(this.equipmentByPubkey.keys().next().value);
    }
    const av = this.avatars.get(pk);
    if (av) av.equipment = clean;
  }

  /** アバターの顔枠の形を設定する（出現前でも保持する） */
  setAvatarFaceFrame(pubkey, shape) {
    const pk = normalizePubkey(pubkey);
    if (!pk) return;
    const clean = sanitizeFaceFrame({ owned: [shape], current: shape }).current;
    this.faceFrameByPubkey.delete(pk);
    this.faceFrameByPubkey.set(pk, clean);
    while (this.faceFrameByPubkey.size > 300) {
      this.faceFrameByPubkey.delete(this.faceFrameByPubkey.keys().next().value);
    }
    const av = this.avatars.get(pk);
    if (av) av.faceFrame = clean;
  }

  /**
   * ステージサイズを更新し、表示中アバターを安全な領域に収める
   */
  setStageSize(width, height) {
    const w = Math.max(240, Number(width) || this.width);
    const h = Math.max(220, Number(height) || this.height);
    const oldB = getStageBounds(this.width, this.height);
    this.width = w;
    this.height = h;
    this.maxAvatars = this.fixedMaxAvatars ?? responsiveMaxAvatars(w);
    this.maxBubbles = this.fixedMaxBubbles ?? responsiveMaxBubbles(w);

    const b = getStageBounds(w, h);
    // コインイベント中はアバターの相対位置を保つ。端へ寄せるだけだと
    // 圧縮で端へ寄って得をするため、旧ステージ比のまま新しい範囲へ移す
    const remap = (v, min, max, nMin, nMax) => {
      const ratio = clamp((v - min) / Math.max(1, max - min), 0, 1);
      return nMin + ratio * Math.max(1, nMax - nMin);
    };
    for (const av of this.avatars.values()) {
      if (av.state === 'leaving') {
        if (av.targetX > 0 && av.targetX < w + LEAVE_OFFSCREEN_MARGIN
          && av.targetY > 0 && av.targetY < h + LEAVE_OFFSCREEN_MARGIN) {
          this._startLeaving(av);
        }
        continue;
      }
      if (this.coinEvent) {
        av.x = remap(av.x, oldB.minX, oldB.maxX, b.minX, b.maxX);
        av.y = remap(av.y, oldB.minY, oldB.maxY, b.minY, b.maxY);
        av.homeX = remap(av.homeX, oldB.minX, oldB.maxX, b.minX, b.maxX);
        av.homeY = remap(av.homeY, oldB.minY, oldB.maxY, b.minY, b.maxY);
        av.targetX = remap(av.targetX, oldB.minX, oldB.maxX, b.minX, b.maxX);
        av.targetY = remap(av.targetY, oldB.minY, oldB.maxY, b.minY, b.maxY);
        av._prevX = av.x;
        av._prevY = av.y;
      } else {
        av.x = clamp(av.x, b.minX, b.maxX);
        av.y = clamp(av.y, b.minY, b.maxY);
        av.homeX = clamp(av.homeX, b.minX, b.maxX);
        av.homeY = clamp(av.homeY, b.minY, b.maxY);
        av.targetX = clamp(av.targetX, b.minX, b.maxX);
        av.targetY = clamp(av.targetY, b.minY, b.maxY);
      }
    }
    // 小さい間はドロップを狭い帯へ寄せない。サイズが戻ったとき元の位置で再開する
    if (!this.isDropPaused()) {
      for (const drop of this.drops) {
        drop.x = clamp(drop.x, b.minX, b.maxX);
        drop.y = clamp(drop.y, b.minY, Math.max(b.minY, h - 90));
      }
    }
    // コインイベントのコイン・アンカーはステージ比で保持するのでリサイズで
    // 増減しない。ダッシュ目標だけ px を引き直す
    for (const av of this.avatars.values()) {
      if (av.state !== 'coin_dash') continue;
      const pt = coinRatioToPx(av.dashRx, av.dashRy, b);
      av.dashX = pt.x;
      av.dashY = pt.y;
      // 速度も現在のステージで再計算されるので、到着予定の保険も引き直す
      // （短くはしない。圧縮で到達時間が縮まないことの裏付けになる）
      if (Number.isFinite(this._lastStepNow)) {
        const dx = av.dashX - av.x;
        const dy = av.dashY - av.y;
        const dist = Math.hypot(dx, dy);
        const until = this._lastStepNow + (dist / this._coinDashSpeedPxS(dx, dy)) * 1000 + 1_500;
        if (until > (av.dashUntil || 0)) av.dashUntil = until;
      }
    }
  }

  /** ステージが小さく、ドロップの範囲が狭すぎる間は出現・拾い・寿命を止める */
  isDropPaused() {
    return this.height < MIN_DROP_STAGE_HEIGHT || this.width < MIN_DROP_STAGE_WIDTH;
  }

  /**
   * この窓がドロップ担当かどうかを設定する。担当でない窓（同じブラウザの別窓が担当中）では
   * 出現・拾い・寿命を止め、ドロップも表示しない。担当が移ってくれば止まっていた分から再開する
   */
  setDropLeaderEnabled(enabled) {
    this._dropLeaderEnabled = !!enabled;
  }

  isDropLeaderEnabled() {
    return this._dropLeaderEnabled !== false;
  }

  /** 表示してよいドロップ。担当でない窓では拾えないドロップを見せない */
  getVisibleDrops() {
    return this.isDropLeaderEnabled() ? this.drops : [];
  }

  /**
   * セッション状態をリセットし、現在時刻をライブ基準点にする
   */
  reset(now = Date.now()) {
    this.avatars.clear();
    this.projectiles = [];
    this.snowballs = [];
    this.pops = [];
    this.seenEventIds.clear();
    this.recentEventAuthors.clear();
    this.departedStats.clear();
    this.drops = [];
    this.bonfires = [];
    this.coinEvent = null;
    this._coinEventHandled.clear();
    this._coinEventLastStepAt = now;
    this._nearSelf.clear();
    this._waveChain = null;
    this._nextDropAt = now + 20_000;
    this._lastDropStepAt = now;
    this._backfillSinceSec = null;
    this._backfillUntilMs = 0;
    this.startedAtSec = Math.floor(now / 1000);
  }

  _pickSpawnPoint(avoidPubkey = null) {
    const b = getStageBounds(this.width, this.height);
    let bestPt = null;
    let bestMinDist = -1;

    for (let attempt = 0; attempt < 8; attempt++) {
      const x = b.minX + this.random() * Math.max(1, b.maxX - b.minX);
      const y = b.minY + this.random() * Math.max(1, b.maxY - b.minY);
      let minDist = Infinity;
      for (const other of this.avatars.values()) {
        if (other.pubkey === avoidPubkey || other.state === 'leaving') continue;
        const d = Math.hypot(other.x - x, other.y - y);
        if (d < minDist) minDist = d;
      }
      if (minDist === Infinity) return { x, y };
      if (minDist > bestMinDist) {
        bestMinDist = minDist;
        bestPt = { x, y };
      }
    }

    return bestPt || {
      x: (b.minX + b.maxX) / 2,
      y: (b.minY + b.maxY) / 2
    };
  }

  _pickWanderTarget(av, now = Date.now()) {
    const b = getStageBounds(this.width, this.height);
    // 焚き火があると、行き先がその周りの輪に寄る（夜ほど集まる）
    const fire = this.bonfires.find(f => f.until > now);
    if (fire) {
      const sky = this._dropContext.sky;
      const pull = sky === 'night' ? 0.85 : sky === 'dusk' ? 0.7 : 0.5;
      if (this.random() < pull) {
        const angle = this.random() * Math.PI * 2;
        const radius = 62 + this.random() * 55;
        av.targetX = clamp(fire.x + Math.cos(angle) * radius, b.minX, b.maxX);
        av.targetY = clamp(fire.y + Math.sin(angle) * radius * 0.55, b.minY, b.maxY);
        return;
      }
    }
    const angle = this.random() * Math.PI * 2;
    const radius = 32 + this.random() * 68;
    av.targetX = clamp(av.homeX + Math.cos(angle) * radius, b.minX, b.maxX);
    av.targetY = clamp(av.homeY + Math.sin(angle) * radius, b.minY, b.maxY);
  }

  /**
   * 走り回る衝突のキックを1体へ与える。弾かれ速度はバネ運動として
   * step 内で積分され、行き過ぎて少し戻ってから収まる（ぼよーん）。
   */
  _applyRunBounce(av, kickVx, kickVy, now, followRate = 0) {
    const kickSpeed = Math.hypot(kickVx, kickVy);
    if (kickSpeed <= 0) return;
    if (!av.knockUntil || now >= av.knockUntil) {
      // 新しい弾かれ: アンカーは今の位置（ここから行き過ぎて戻ってくる）。
      // アンカーの追従率は配分で決まる: 大きく弾かれる細い側ほど追従が弱く
      // 強く弾き戻り、少しだけ動く太い側はほぼ止まらず進み続ける
      av.knockAnchorX = av.x;
      av.knockAnchorY = av.y;
      av.knockVx = 0;
      av.knockVy = 0;
      av.knockFollow = clamp(followRate, 0, 1);
    }
    av.knockVx += kickVx;
    av.knockVy += kickVy;
    const speed = Math.hypot(av.knockVx, av.knockVy);
    if (speed > RUN_BOUNCE_MAX_KNOCK_SPEED) {
      const scale = RUN_BOUNCE_MAX_KNOCK_SPEED / speed;
      av.knockVx *= scale;
      av.knockVy *= scale;
    }
    av.knockUntil = now + RUN_BOUNCE_DURATION_MS;
    // 弾かれた瞬間に小さく跳ねる（既存の hop 表現を流用）
    if (kickSpeed > 80) {
      av.hopTimer = Math.max(av.hopTimer || 0, 320);
    }
  }

  /** 雪が降っている時間帯か（雪玉が使える条件） */
  isSnowing() {
    return this._dropContext.season === 'snow' && !!this._dropContext.falling;
  }

  /**
   * 雪玉を投げる。位置は各端末ローカルなので、20777 には向きと距離だけを
   * 載せ、各端末で投げた人の現在位置から再現する。
   */
  _throwSnowball(av, now, options = {}) {
    if (!this.isSnowing()) return false;
    const dir = options.snowballDir;
    let dx = dir && Number.isFinite(dir.x) ? dir.x : (av.facing || 1);
    let dy = dir && Number.isFinite(dir.y) ? dir.y : 0;
    const len = Math.hypot(dx, dy);
    if (len < 0.01) { dx = av.facing || 1; dy = 0; } else { dx /= len; dy /= len; }
    const dist = clamp(
      Number.isFinite(options.snowballDist) ? options.snowballDist : SNOWBALL_DEFAULT_DIST,
      40, SNOWBALL_MAX_DIST
    );
    const b = getStageBounds(this.width, this.height);
    // 狙った相手がいる場合は、その人の現在位置へ着弾させる（端末ごとの位置ずれを吸収）
    const target = options.snowballTarget ? this.avatars.get(options.snowballTarget) : null;
    const hasTarget = !!(target && target.state !== 'leaving' && target.pubkey !== av.pubkey);
    const endX = clamp(hasTarget ? target.x : av.x + dx * dist, b.minX, b.maxX);
    const endY = clamp(hasTarget ? target.y : av.y + dy * dist, b.minY, b.maxY);
    const actualDist = Math.hypot(endX - av.x, endY - av.y);
    this.snowballs.push({
      id: `snow_${this._nextEntityId++}`,
      fromPubkey: av.pubkey,
      targetPubkey: hasTarget ? target.pubkey : null,
      startX: av.x,
      startY: av.y - 30,
      endX,
      endY,
      x: av.x,
      y: av.y - 30,
      progress: 0,
      durationMs: Math.max(180, (actualDist / SNOWBALL_SPEED) * 1000),
      arcHeight: 26 + actualDist * 0.12
    });
    return true;
  }

  /** 雪玉の飛行と着弾。着弾点の近くのアバターに当たると軽く弾く */
  _stepSnowballs(safeDtMs, now) {
    for (let i = this.snowballs.length - 1; i >= 0; i--) {
      const s = this.snowballs[i];
      // 狙った相手がいる間は着弾点をその人の現在位置へ追従させる
      if (s.targetPubkey) {
        const target = this.avatars.get(s.targetPubkey);
        if (target && target.state !== 'leaving') {
          s.endX = target.x;
          s.endY = target.y;
        }
      }
      s.progress += safeDtMs / s.durationMs;
      const t = Math.min(1, Math.max(0, s.progress));
      s.x = s.startX + (s.endX - s.startX) * t;
      s.y = s.startY + (s.endY - s.startY) * t - Math.sin(t * Math.PI) * s.arcHeight;
      if (s.progress < 1) continue;
      this.snowballs.splice(i, 1);
      // 狙った相手がいればその人に当たる。いなければ着弾点に一番近いアバター
      let hit = null;
      let hitDist = Infinity;
      if (s.targetPubkey) {
        const target = this.avatars.get(s.targetPubkey);
        if (target && target.state !== 'leaving') {
          hit = target;
          hitDist = Math.hypot(target.x - s.endX, target.y - s.endY);
        }
      }
      if (!hit) {
        for (const av of this.avatars.values()) {
          if (av.pubkey === s.fromPubkey || av.state === 'leaving') continue;
          const d = Math.hypot(av.x - s.endX, av.y - s.endY);
          if (d < hitDist) { hitDist = d; hit = av; }
        }
      }
      this.pops.push({
        id: `pop_${this._nextEntityId++}`,
        x: s.endX,
        y: s.endY,
        ageMs: 0,
        durationMs: POP_DURATION_MS,
        visual: { type: 'emoji', text: '❄️' }
      });
      if (hit && hitDist <= SNOWBALL_HIT_RADIUS) {
        // ぼよーんの弱い版: 飛んできた向きへ、体型比で配分して軽く弾く
        const dirLen = Math.hypot(s.endX - s.startX, s.endY - s.startY) || 1;
        const ux = (s.endX - s.startX) / dirLen;
        const uy = (s.endY - s.startY) / dirLen;
        const shares = getSeparationShares(getSeparationWidth(hit), BODY_WIDTH_REFERENCE);
        const kick = SNOWBALL_KICK_SPEED * (0.5 + shares.a);
        this._applyRunBounce(hit, ux * kick, uy * kick, now, 1 - shares.a);
        this._emitSound('urouroSnowball', s.fromPubkey, { targetPubkey: hit.pubkey });
      }
    }
  }

  _startLeaving(av) {
    av.state = 'leaving';
    av.approachTargetPubkey = null;
    av.approachDesiredDist = 0;
    av.knockVx = 0;
    av.knockVy = 0;
    av.knockUntil = 0;
    av.dashUntil = 0;

    const dLeft = av.x;
    const dRight = this.width - av.x;
    const dTop = av.y;
    const dBottom = this.height - av.y;
    const minEdge = Math.min(dLeft, dRight, dTop, dBottom);

    if (minEdge === dLeft) {
      av.targetX = -LEAVE_OFFSCREEN_MARGIN;
      av.targetY = av.y;
    } else if (minEdge === dRight) {
      av.targetX = this.width + LEAVE_OFFSCREEN_MARGIN;
      av.targetY = av.y;
    } else if (minEdge === dTop) {
      av.targetX = av.x;
      av.targetY = -LEAVE_OFFSCREEN_MARGIN;
    } else {
      av.targetX = av.x;
      av.targetY = this.height + LEAVE_OFFSCREEN_MARGIN;
    }
  }

  _enforceAvatarCapacity(protectedPubkeys = new Set()) {
    const active = [];
    for (const av of this.avatars.values()) {
      if (av.state !== 'leaving') active.push(av);
    }
    if (active.length <= this.maxAvatars) return;

    active.sort((a, b) => a.lastActiveAt - b.lastActiveAt);
    let excess = active.length - this.maxAvatars;
    for (const av of active) {
      if (excess <= 0) break;
      if (protectedPubkeys.has(av.pubkey)) continue;
      this._startLeaving(av);
      excess -= 1;
    }
    // 退場中も含めた総数に硬い上限を置く。step が止まっている間（バックグラウンド）に
    // 退場中アバターが溜まって復帰時に一斉表示されるのを防ぐ
    const hardCap = this.maxAvatars + 12;
    if (this.avatars.size > hardCap) {
      const leaving = [...this.avatars.values()]
        .filter(av => av.state === 'leaving' && !protectedPubkeys.has(av.pubkey))
        .sort((a, b) => a.lastActiveAt - b.lastActiveAt);
      for (const av of leaving) {
        if (this.avatars.size <= hardCap) break;
        this.avatars.delete(av.pubkey);
      }
    }
  }

  _enforceBubbleLimit(preferredPubkey) {
    const speakers = [];
    for (const av of this.avatars.values()) {
      if (av.speech) speakers.push(av);
    }
    if (speakers.length <= this.maxBubbles) return;

    speakers.sort((a, b) => a.speech.createdAt - b.speech.createdAt);
    let excess = speakers.length - this.maxBubbles;
    for (const av of speakers) {
      if (excess <= 0) break;
      if (av.pubkey === preferredPubkey) continue;
      av.speech = null;
      excess -= 1;
    }
  }

  _createAvatar(pubkey, x, y, now, stayDurationMs = DEFAULT_STAY_MS) {
    const palette = pubkeyToPastelColor(pubkey);
    let postCount = 0;
    let betaMarkUntil = 0;
    let lastActionOrigin = null;
    const departed = this.departedStats.get(pubkey);
    if (departed) {
      this.departedStats.delete(pubkey);
      if (now - departed.leftAt <= RETURN_GRACE_MS) postCount = departed.postCount;
      // βマークは退場しても期限内なら引き継ぐ（「あっちにいる」気配を切らない）。
      // 薄い／濃いの状態もそのまま引き継ぐ
      if ((departed.betaMarkUntil || 0) > now) {
        betaMarkUntil = departed.betaMarkUntil;
        lastActionOrigin = departed.lastActionOrigin || null;
      }
    }
    const av = {
      pubkey,
      x,
      y,
      homeX: x,
      homeY: y,
      targetX: x,
      targetY: y,
      vx: 0,
      vy: 0,
      facing: this.random() < 0.5 ? 1 : -1,
      state: 'wander',
      idleTimer: 0,
      walkPhase: this.random() * Math.PI * 2,
      hopTimer: 0,
      enterProgress: 0,
      opacity: 1,
      palette,
      createdAt: now,
      lastActiveAt: now,
      lastSpokenAt: 0,
      lastSentActionAt: 0,
      stayDurationMs,
      approachTargetPubkey: null,
      approachDesiredDist: 0,
      recentTokens: new Set(),
      speech: null,
      practiceBestShown: null,
      lastEvent: null,
      postCount,
      bodyWidth: getBodyWidth(postCount),
      orbiters: [],
      orbitSpin: this.random() * Math.PI * 2,
      equipment: this.equipmentByPubkey.get(pubkey) || {},
      faceFrame: this.faceFrameByPubkey.get(pubkey) || 'square',
      action: null,
      pendingDanceAt: 0,
      // クロス環境の合図: 直近アクションの起源とβマークの期限。
      // crossSummoned は「相手環境の合図だけで現れた人」（ドロップの
      // 人数勘定など環境内効果の対象から外す）
      lastActionOrigin,
      lastBetaActionAt: 0,
      betaMarkUntil,
      crossSummoned: false,
      // 走り回る衝突で弾かれたときのバネ運動（ぼよーん）。アンカーは
      // 「弾かれなければ居たはずの位置」で、本来の移動に追従する
      knockVx: 0,
      knockVy: 0,
      knockAnchorX: x,
      knockAnchorY: y,
      knockFollow: 0,
      knockUntil: 0,
      // コインイベントのアンカー直線移動（目標はステージ比＋px）
      dashRx: 0,
      dashRy: 0,
      dashX: x,
      dashY: y,
      dashUntil: 0,
      // 拾い判定（移動経路の線分）用の前フレーム位置
      _prevX: x,
      _prevY: y
    };
    this._pickWanderTarget(av, now);
    this.avatars.set(pubkey, av);
    return av;
  }

  /**
   * 受信イベントをライブ判定してアバター・リアクション状態へ反映する
   * @param {object} ev
   * @param {number} [now]
   * @returns {boolean}
   */
  handleEvent(ev, now = Date.now()) {
    if (!ev || typeof ev !== 'object' || !ev.id || !ev.pubkey) return false;
    const pk = normalizePubkey(ev.pubkey);
    if (!pk) return false;

    if (this.seenEventIds.has(ev.id)) return false;
    // アクションは「いま」のものだけ。リレーが保持していた過去分を再生しない。
    // 相手環境の合図も同じ鮮度で切る（復帰時の滞留で古い動きや
    // 期限切れのβマークが蘇らないように）
    const isActionKind = UROURO_ACTION_KINDS.includes(ev.kind);
    const actionTag = isActionKind && Array.isArray(ev.tags)
      ? ev.tags.find(t => Array.isArray(t) && t[0] === 'action')
      : null;
    const action = actionTag ? String(actionTag[1] || '') : '';
    const isSumoAction = isActionKind && action === 'sumo';
    const maxActionAgeSec = isSumoAction ? SUMO_ACTION_FRESHNESS_SEC : 10;
    if (isActionKind
      && typeof ev.created_at === 'number'
      && ev.created_at < Math.floor(now / 1000) - maxActionAgeSec) {
      return false;
    }
    // バックフィル（切替・入場時に拾う直近の投稿）は、許可ウィンドウ内だけ過去分を受け付ける
    const isBackfill = ev.__backfill === true
      && typeof ev.created_at === 'number'
      && ev.created_at >= (this._backfillSinceSec ?? Infinity)
      && now <= (this._backfillUntilMs ?? 0);
    const startedSkewSec = isSumoAction ? SUMO_ACTION_FRESHNESS_SEC : 5;
    if (typeof ev.created_at === 'number' && ev.created_at < this.startedAtSec - startedSkewSec && !ev.__localPublished && !isBackfill) {
      return false;
    }

    addBoundedSet(this.seenEventIds, ev.id, MAX_SEEN_EVENT_IDS);

    if (ev.kind === 1) {
      this._handlePost(ev, pk, now, isBackfill);
      return true;
    }
    if (ev.kind === 7) {
      // 過去のリアクションが飛んでくるのは不自然なのでバックフィルでは扱わない
      if (isBackfill) return false;
      // バックグラウンド中に新しいリアクターを出現させない（溜まるため）
      if (this._backgroundMode && !this.avatars.has(pk)) return false;
      this._handleReaction(ev, pk, now);
      return true;
    }
    if (isActionKind) {
      if (!UROURO_ACTIONS[action]) return false;
      // t タグがある場合はうろうろのもの（両環境分）だけ受け付ける。
      // t タグなしは従来どおり受け付ける（古い送信・テスト互換）
      const tTags = Array.isArray(ev.tags)
        ? ev.tags.filter(t => Array.isArray(t) && t[0] === 't')
        : [];
      if (tTags.length > 0 && !tTags.some(t => UROURO_T_TAGS.includes(String(t[1] || '')))) {
        return false;
      }
      const origin = urouroOriginForKind(ev.kind);
      const options = { origin, cross: origin !== UROURO_LOCAL_ORIGIN };
      if (action === 'equip' && Array.isArray(ev.tags)) {
        const equipped = {};
        for (const slot of ['head', 'hand', 'companion']) {
          const tag = ev.tags.find(t => Array.isArray(t) && t[0] === slot);
          if (tag && tag[1]) equipped[slot] = String(tag[1]);
        }
        options.equipment = equipped;
        const faceTag = ev.tags.find(t => Array.isArray(t) && t[0] === 'face');
        if (faceTag && faceTag[1]) options.faceFrame = String(faceTag[1]);
      }
      if (action === 'highfive' && Array.isArray(ev.tags)) {
        const tag = ev.tags.find(t => Array.isArray(t) && t[0] === 'p');
        if (tag) options.targetPubkey = normalizePubkey(tag[1]);
      }
      if (action === 'achievement' && Array.isArray(ev.tags)) {
        const tag = ev.tags.find(t => Array.isArray(t) && t[0] === 'achievement');
        if (tag && /^[a-z0-9-]{1,40}$/.test(String(tag[1] || ''))) {
          options.achievementId = String(tag[1]);
        }
      }
      if (action === 'snowball' && Array.isArray(ev.tags)) {
        // 向き（単位ベクトル）と距離だけを相対情報として受け取る
        const dirTag = ev.tags.find(t => Array.isArray(t) && t[0] === 'dir');
        const distTag = ev.tags.find(t => Array.isArray(t) && t[0] === 'dist');
        if (dirTag) {
          const [dxRaw, dyRaw] = String(dirTag[1] || '').split(',');
          const dx = Number(dxRaw);
          const dy = Number(dyRaw);
          if (Number.isFinite(dx) && Number.isFinite(dy) && Math.hypot(dx, dy) > 0.01) {
            options.snowballDir = { x: dx, y: dy };
          }
        }
        const dist = Number(distTag ? distTag[1] : NaN);
        if (Number.isFinite(dist)) options.snowballDist = dist;
        const pTag = ev.tags.find(t => Array.isArray(t) && t[0] === 'p');
        if (pTag) {
          const target = normalizePubkey(pTag[1]);
          if (target) options.snowballTarget = target;
        }
      }
      if (action === 'jukebox' && Array.isArray(ev.tags)) {
        const tag = ev.tags.find(t => Array.isArray(t) && t[0] === 'naddr');
        const naddr = tag ? String(tag[1] || '') : '';
        if (naddr.length <= 512 && /^naddr1[0-9a-z]+$/.test(naddr)) {
          options.jukeboxNaddr = naddr;
        }
      }
      if (action === 'omikuji') {
        // 結果の日付はイベント時刻の JST 日付で決める（全員の画面でそろう）。
        // 期間外のおみくじは受け付けない
        const eventMs = (Number(ev.created_at) || 0) * 1000;
        if (!activeSeasonalEventsJst(eventMs).has('newyear')) return false;
        options.omikujiDateKey = jstDateKey(eventMs);
      }
      if (action === 'practice-best' && Array.isArray(ev.tags)) {
        // 更新後のベスト枚数だけを受け取る（0枚・不正値は合図として扱わない）
        const tallyTag = ev.tags.find(t => Array.isArray(t) && t[0] === 'tally');
        const tally = Math.floor(Number(tallyTag ? tallyTag[1] : NaN));
        if (!Number.isFinite(tally) || tally <= 0 || tally > 9999) return false;
        options.practiceBestTally = tally;
        const dateTag = ev.tags.find(t => Array.isArray(t) && t[0] === 'practice-date');
        if (dateTag && /^\d{4}-\d{2}-\d{2}$/.test(String(dateTag[1] || ''))) {
          options.practiceBestDate = String(dateTag[1]);
        }
        options.practiceBestEventId = ev.id;
      }
      if (action === 'anchor' && Array.isArray(ev.tags)) {
        // 目標はステージ比（雪玉の向き・距離と同じく相対情報で渡す）
        const targetTag = ev.tags.find(t => Array.isArray(t) && t[0] === 'target');
        if (targetTag) {
          const [rxRaw, ryRaw] = String(targetTag[1] || '').split(',');
          const rx = Number(rxRaw);
          const ry = Number(ryRaw);
          if (Number.isFinite(rx) && Number.isFinite(ry)) {
            options.anchorTarget = { rx, ry };
          }
        }
        const eventTag = ev.tags.find(t => Array.isArray(t) && t[0] === 'coin-event');
        if (eventTag) options.coinEventId = String(eventTag[1] || '').slice(0, 64);
      }
      if (action === 'sumo' && Array.isArray(ev.tags)) {
        const tag = ev.tags.find(t => Array.isArray(t) && t[0] === 'sumo');
        const raw = tag ? String(tag[1] || '') : '';
        // 名前は encodeURIComponent 済み（%XX）で来る。旧端末の未エンコード記号も通し、state は長くなる
        if (raw.length <= 4096 && /^[a-z0-9:_%.!~*'()-]+$/i.test(raw)) options.sumoSignal = raw;
        const pTag = ev.tags.find(t => Array.isArray(t) && t[0] === 'p');
        if (pTag) options.sumoTarget = normalizePubkey(pTag[1]);
      }
      this.handleAction(pk, action, now, options);
      return true;
    }
    return false;
  }

  /**
   * 広場アクションを実行する。まだいない人はその場に現れる。
   * ダンスは近くの人へ少し遅れて伝播する（再発行はしない、見た目だけの伝播）。
   */
  handleAction(pubkey, action, now = Date.now(), options = {}) {
    const pk = normalizePubkey(pubkey);
    const def = UROURO_ACTIONS[action];
    if (!pk || !def) return false;
    // 起源: イベント経由は kind から決まる。直接実行（自分の操作）は自環境。
    // 相手環境の合図（cross）は見た目だけ映し、環境内効果は持ち込まない
    const origin = (options.origin === 'beta' || options.origin === 'production')
      ? options.origin
      : UROURO_LOCAL_ORIGIN;
    const cross = origin !== UROURO_LOCAL_ORIGIN;
    // バックグラウンド中に新しい人を出現させない（復帰時に溜まって一斉表示になるため）
    if (this._backgroundMode && !this.avatars.has(pk)) {
      if (action === 'sumo' && options.sumoSignal && this.onRemoteSumo && !cross) {
        try { this.onRemoteSumo(pk, options.sumoSignal, options.sumoTarget || ''); } catch (_e) { }
      }
      return false;
    }
    let av = this.avatars.get(pk);
    if (!av) {
      const pt = this._pickSpawnPoint(pk);
      av = this._createAvatar(pk, pt.x, pt.y, now, DEFAULT_STAY_MS);
      av.crossSummoned = cross;
    } else if (!cross) {
      av.crossSummoned = false;
    }
    if (av.state === 'leaving') {
      av.state = 'wander';
      av.opacity = 1;
      this._pickWanderTarget(av, now);
    }
    // 合図を送った本人だけ記録する（伝播・連鎖で巻き込まれた人は数えない）。
    // 「うろうろ中」の人数表示に使う。相手環境で合図した人も「今アクション
    // してる人」として数える（1人1回だけ。アバターは pubkey で一意）
    av.lastSentActionAt = now;
    av.lastActionOrigin = origin;
    if (origin === 'beta') {
      // βマークはベータ合図で更新され、本番合図では消えずに薄くなる
      // （2窓で遊んでる人が「ベータにもいる」とほんのり読めるように。
      // 薄い状態の判定は betaMarkDimmed が lastActionOrigin で行う）
      av.lastBetaActionAt = now;
      av.betaMarkUntil = now + BETA_MARK_TTL_MS;
    }
    // 装備の付け替えは環境ごとの姿で見せる。相手環境の装備合図では
    // こちらの装備表示を上書きしない
    if (action === 'equip' && options.equipment && !cross) {
      this.setAvatarEquipment(pk, options.equipment);
      if (options.faceFrame) this.setAvatarFaceFrame(pk, options.faceFrame);
    }
    // 実績の知らせとジュークボックスは環境内だけ。相手環境の分は
    // こちらの広場に持ち込まない（動き自体は下で描かれる）
    if (action === 'achievement' && options.achievementId && this.onRemoteAchievement && !cross) {
      try { this.onRemoteAchievement(pk, options.achievementId); } catch (_e) { }
    }
    if (action === 'jukebox' && options.jukeboxNaddr && this.onRemoteJukebox && !cross) {
      try { this.onRemoteJukebox(pk, options.jukeboxNaddr); } catch (_e) { }
    }
    if (action === 'sumo' && options.sumoSignal && this.onRemoteSumo && !cross) {
      try { this.onRemoteSumo(pk, options.sumoSignal, options.sumoTarget || ''); } catch (_e) { }
    }
    if (action === 'omikuji') {
      // 期間外は引けない（メニュー側でも消すが、受信側でも守る）。
      // イベント経由はイベント時刻で判定済みなので、ローカル実行時だけ見る
      if (!options.omikujiDateKey && !activeSeasonalEventsJst(now).has('newyear')) return false;
      const dateKey = options.omikujiDateKey || jstDateKey(now);
      const result = omikujiResultFor(pk, dateKey);
      // 箱を振る間（約0.9秒）は結果を伏せて、吹き出しは少し遅れて出す
      av.speech = {
        eventId: `omikuji:${dateKey}`,
        content: '',
        tags: [],
        tokens: new Set(),
        createdAt: now,
        visibleAt: now + 900,
        expiresAt: now + 7_000,
        reason: 'omikuji',
        matchedLabel: '',
        event: null,
        omikujiResult: result.id
      };
      this._enforceBubbleLimit(pk);
      this._emitSound('urouroOmikuji', pk, { omikujiResult: result.id });
    }
    if (action === 'practice-best') {
      const tally = Math.floor(Number(options.practiceBestTally) || 0);
      if (tally <= 0) return false;
      // 同一人物の連続更新は最新の1件だけ見せる。短時間に同じ以下の
      // 枚数が来たら吹き出しは差し替えない（合図の滞在延長だけ効く）
      const shown = av.practiceBestShown;
      if (!(shown && now - shown.at < 3_000 && tally <= shown.tally)) {
        // 自分の吹き出しは結果表示と重ならないよう、表示が消えてから出す
        const visibleAt = pk === this.selfPubkey ? now + 4_600 : now;
        av.speech = {
          eventId: options.practiceBestEventId
            || `practice-best:${options.practiceBestDate || jstDateKey(now)}:${tally}:${now}`,
          content: '',
          tags: [],
          tokens: new Set(),
          createdAt: now,
          visibleAt,
          expiresAt: visibleAt + 5_000,
          reason: 'practice-best',
          matchedLabel: '',
          event: null,
          practiceBestTally: tally
        };
        av.practiceBestShown = { tally, at: now };
        this._enforceBubbleLimit(pk);
      }
      // 受動側の音は鳴らさない（本人の結果表示側の音で足りる）
    }
    let highfiveEstablished = false;
    // 相手環境のハイタッチは本人の動きだけ。こちら側の相手と組ませたり
    // 相手の滞在を延ばしたりしない
    if (action === 'highfive' && !cross) {
      const target = options.targetPubkey && options.targetPubkey !== pk
        ? this.avatars.get(options.targetPubkey) : null;
      if (target && target.state !== 'leaving'
        && Math.hypot(av.x - target.x, av.y - target.y) > 56) {
        // 相手の画面では離れていることがある。歩いて近寄ってから成立させる
        av.state = 'approach_highfive';
        av.approachTargetPubkey = target.pubkey;
        av.approachDesiredDist = 44;
        av.action = null;
        av.lastActiveAt = now;
        av.stayDurationMs = DEFAULT_STAY_MS;
        av.pendingDanceAt = 0;
        av.touchedUntil = now + 30_000;
        this._enforceAvatarCapacity(new Set([pk, target.pubkey]));
        return true;
      }
      if (target && target.state !== 'leaving') {
        // された側は触ってないので名前ピルの強調は付けない（✋の動きだけ）。
        // 滞在はリアクションされた側と同じく少しだけ延ばす（濃さも少し戻る）
        target.action = { type: 'highfive', startedAt: now, until: now + def.durationMs };
        target.lastActiveAt = Math.max(
          target.lastActiveAt,
          now - target.stayDurationMs + 20_000
        );
        highfiveEstablished = true;
      }
    }
    if (action === 'anchor') {
      // アンカー直線移動。目標が読めなければ何もしない（出現だけは済んでいる）
      const rx = options.anchorTarget ? Number(options.anchorTarget.rx) : NaN;
      const ry = options.anchorTarget ? Number(options.anchorTarget.ry) : NaN;
      if (!Number.isFinite(rx) || !Number.isFinite(ry)) return false;
      av.state = 'coin_dash';
      av.approachTargetPubkey = null;
      av.dashRx = clamp(rx, 0, 1);
      av.dashRy = clamp(ry, 0, 1);
      const b = getStageBounds(this.width, this.height);
      const pt = coinRatioToPx(av.dashRx, av.dashRy, b);
      av.dashX = pt.x;
      av.dashY = pt.y;
      const dx = pt.x - av.x;
      const dy = pt.y - av.y;
      const dist = Math.hypot(dx, dy);
      // 押し合い等で届かない場合の保険（到着しなくてもダッシュは終わる）
      av.dashUntil = now + (dist / this._coinDashSpeedPxS(dx, dy)) * 1000 + 1_500;
    }
    av.lastActiveAt = now;
    av.stayDurationMs = DEFAULT_STAY_MS;
    // 「今触ってるかも」の気配。30秒だけ名前の背景色が変わる
    av.touchedUntil = now + 30_000;
    av.action = { type: action, startedAt: now, until: now + def.durationMs, origin, cross };
    av.pendingDanceAt = 0;
    // アクション音。能動側だけ鳴らす（ダンス伝播・あいさつ連鎖の受動側は
    // ここを通らない）。ハイタッチは成立した瞬間に1回だけ
    if (action === 'jump') this._emitSound('urouroJump', pk);
    else if (action === 'wave') this._emitSound('urouroWave', pk);
    else if (action === 'clap') this._emitSound('urouroClap', pk);
    else if (action === 'highfive' && highfiveEstablished) {
      this._emitSound('urouroHighfive', pk, { targetPubkey: options.targetPubkey });
    }
    // 消費アイテムの物音。焚き火は点火の瞬間だけ（燃えている間は鳴らさない）
    else if (action === 'cracker') this._emitSound('urouroCracker', pk);
    else if (action === 'firework') this._emitSound('urouroFireworks', pk);
    else if (action === 'bonfire') this._emitSound('urouroBonfire', pk);
    else if (action === 'anchor') this._emitSound('urouroAnchorDash', pk);
    // 運動したら痩せる。無言で動き続けるとデフォルトより細くなる
    const SLIM_AMOUNT = { run: 0.75, dance: 0.4, jump: 0.15, anchor: 0.3 };
    if (SLIM_AMOUNT[action]) {
      av.postCount = Math.max(-6, (av.postCount || 0) - SLIM_AMOUNT[action]);
    }
    // あいさつ連鎖とダンス伝播は環境内の社交効果。相手環境の合図は
    // 本人の動きだけ映し、こちら側の連鎖・伝播・実績には数えない
    if (action === 'wave' && !cross) {
      // あいさつの連鎖: 5秒以内に別の人が振ったら成立し、連鎖した全員が振り直す
      if (!this._waveChain || now > this._waveChain.until) {
        this._waveChain = { pks: new Set([pk]), until: now + 5_000 };
      } else if (!this._waveChain.pks.has(pk)) {
        this._waveChain.pks.add(pk);
        this._waveChain.until = now + 5_000;
        for (const otherPk of this._waveChain.pks) {
          const other = this.avatars.get(otherPk);
          if (other && other.state !== 'leaving') {
            other.action = { type: 'wave', startedAt: now, until: now + def.durationMs };
            other.touchedUntil = now + 30_000;
          }
        }
        if (this.onWaveChain) {
          try { this.onWaveChain([...this._waveChain.pks]); } catch (_e) { }
        }
      }
    }
    if (action === 'run') {
      if (av.state === 'idle') {
        av.state = 'wander';
        this._pickWanderTarget(av, now);
      }
    }
    if (action === 'snowball') {
      this._throwSnowball(av, now, options);
    }
    if (action === 'bonfire') {
      this.bonfires = this.bonfires.filter(f => f.owner !== pk && f.until > now);
      this.bonfires.push({ x: av.x, y: av.y, owner: pk, until: now + 180_000 });
      if (this.bonfires.length > 3) this.bonfires.shift();
      // 座ってた人もそろそろ焚き火のほうへ動き出す
      for (const other of this.avatars.values()) {
        if (other.state === 'idle') {
          other.idleTimer = Math.min(other.idleTimer || 0, 300 + this.random() * 1_500);
        }
      }
    }
    if (action === 'dance' && options.spread !== false && !cross) {
      let spreadCount = 0;
      for (const other of this.avatars.values()) {
        if (other.pubkey === pk || other.state === 'leaving') continue;
        if (other.action && other.action.type === 'dance' && other.action.until > now) continue;
        const dist = Math.hypot(other.x - av.x, other.y - av.y);
        if (dist > DANCE_SPREAD_RADIUS) continue;
        // pubkey ハッシュで決定的な遅延にし、画面ごとに似た広がり方にする
        let hash = 0;
        for (let i = 0; i < other.pubkey.length; i++) {
          hash = ((hash * 31) + other.pubkey.charCodeAt(i)) >>> 0;
        }
        other.pendingDanceAt = now + 300 + (hash % 700);
        spreadCount += 1;
      }
      if (this.onDanceSpread && spreadCount > 0) {
        try { this.onDanceSpread(pk, spreadCount); } catch (_e) { }
      }
    }
    this._enforceAvatarCapacity(new Set([pk]));
    return true;
  }

  /**
   * 直近 windowSec 秒の投稿をバックフィルとして受け付ける許可を出す。
   * 許可自体は短時間で失効し、通常のライブ判定に戻る。
   */
  /** バックグラウンド中は新規アバターを出現させず、復帰時のキューに回す */
  setBackgroundMode(enabled) {
    this._backgroundMode = !!enabled;
  }

  beginBackfill(now = Date.now(), windowSec = 90) {
    this._backfillSinceSec = Math.floor(now / 1000) - windowSec;
    this._backfillUntilMs = now + 15_000;
    // 離れている間に滞在時間が切れたアバターは「不在の間に退場した」ものとして
    // 復帰時に描画せず片付ける（退場アニメーションを一斉に再生して重くしない）。
    // 体型（投稿数）は通常の退場と同じく departedStats に残す
    let activeCount = 0;
    for (const av of this.avatars.values()) {
      if (av.state !== 'leaving') activeCount += 1;
    }
    const stayMultiplier = getCrowdStayMultiplier(activeCount, this.maxAvatars);
    for (const av of [...this.avatars.values()]) {
      if (av.pubkey === this.selfPubkey) continue;
      if ((now - av.lastActiveAt) >= av.stayDurationMs * stayMultiplier) {
        this._rememberDeparted(av, now);
        this._nearSelf.delete(av.pubkey);
        this.avatars.delete(av.pubkey);
      }
    }
    // 復帰直後に全員が一斉に現れると描画と取得が集中して重くなるため、
    // バックフィルで新規に現れる人は新しい投稿順に少しずつ出す。
    // アバターとして描くのは表示上限人数まででよい（履歴・通知は別に残る）
    const sinceMs = this._backfillSinceSec * 1000;
    this._backfillSpawnQueue = (this._backfillSpawnQueue || [])
      .filter(item => item.evMs >= sinceMs);
    this._nextBackfillSpawnAt = now;
  }

  _releaseBackfillSpawn(now) {
    const queue = this._backfillSpawnQueue;
    if (!queue || queue.length === 0) return;
    let activeCount = 0;
    for (const av of this.avatars.values()) {
      if (av.state !== 'leaving') activeCount += 1;
    }
    if (activeCount >= this.maxAvatars) {
      this._backfillSpawnQueue = [];
      return;
    }
    // 退場中を含めた総数が硬い上限に達している間は、退場が終わるまで待つ（キューは捨てない）
    if (this.avatars.size >= this.maxAvatars + 12) return;
    if (now < (this._nextBackfillSpawnAt || 0)) return;
    queue.sort((a, b) => b.evMs - a.evMs);
    // 出しても滞在時間が切れていて即退場する分は出さない
    const stayMultiplier = getCrowdStayMultiplier(activeCount, this.maxAvatars);
    this._backfillSpawnQueue = queue.filter(
      item => (now - item.evMs) < DEFAULT_STAY_MS * stayMultiplier
    );
    if (this._backfillSpawnQueue.length === 0) return;
    const item = this._backfillSpawnQueue.shift();
    this._nextBackfillSpawnAt = now + BACKFILL_SPAWN_INTERVAL_MS;
    if (this.avatars.has(item.pk)) return;
    const pt = this._pickSpawnPoint(item.pk);
    const av = this._createAvatar(item.pk, pt.x, pt.y, now, DEFAULT_STAY_MS);
    av.lastActiveAt = item.evMs;
    av.lastSpokenAt = item.evMs;
    av.postCount = Math.max(av.postCount || 0, item.postCount || 1);
    av.recentTokens = item.tokens;
    av.lastEvent = item.ev;
    this._enforceAvatarCapacity(new Set([item.pk]));
  }

  _emitSound(kind, pubkey, detail = null) {
    if (!this.onSound) return;
    try { this.onSound(kind, pubkey, detail); } catch (_e) { }
  }

  _handlePost(ev, pk, now, isBackfill = false) {
    setBoundedMap(this.recentEventAuthors, ev.id, pk, MAX_RECENT_AUTHORS);
    const tokens = extractMatchWords(ev);
    // バックグラウンド中は吹き出し・出現をせず、復帰時に新しい順で出すキューへ回す
    const treatAsBackfill = isBackfill || this._backgroundMode === true;

    if (treatAsBackfill) {
      // 直近の投稿から「今ここにいるはずの人」を復元する。
      // 滞在時間は投稿時刻から数え、吹き出し・音・接近行動は付けない。
      const rawEvMs = typeof ev.created_at === 'number' ? ev.created_at * 1000 : now;
      const evMs = Math.min(rawEvMs, now);
      let av = this.avatars.get(pk);
      if (!av) {
        // 新規出現はキューへ回し、step で少しずつ出す（復帰直後の集中を避ける）
        const queue = this._backfillSpawnQueue || (this._backfillSpawnQueue = []);
        const queued = queue.find(item => item.pk === pk);
        if (queued) {
          queued.postCount = (queued.postCount || 1) + 1;
          if (evMs >= queued.evMs) {
            queued.evMs = evMs;
            queued.tokens = tokens;
            queued.ev = ev;
          }
        } else {
          queue.push({ pk, evMs, tokens, ev, postCount: 1 });
          // キューは新しい順に上限まで（古い分は復帰時に出してもすぐ退場する）
          if (queue.length > 40) {
            queue.sort((a, b) => b.evMs - a.evMs);
            queue.length = 40;
          }
        }
        return;
      } else {
        // 投稿は両環境共通の在場。クロス合図だけで来た人ではなくなる
        av.crossSummoned = false;
        av.postCount = (av.postCount || 0) + 1;
        if (evMs >= av.lastActiveAt) {
          if (av.state === 'leaving') {
            av.state = 'wander';
            av.opacity = 1;
            this._pickWanderTarget(av, now);
          }
          av.lastActiveAt = evMs;
          av.stayDurationMs = DEFAULT_STAY_MS;
        }
        if (evMs >= av.lastSpokenAt) {
          av.lastSpokenAt = evMs;
          av.recentTokens = tokens;
          av.lastEvent = ev;
        }
      }
      this._enforceAvatarCapacity(new Set([pk]));
      return;
    }

    let av = this.avatars.get(pk);
    const isNewAvatar = !av;
    if (!av) {
      const pt = this._pickSpawnPoint(pk);
      av = this._createAvatar(pk, pt.x, pt.y, now, DEFAULT_STAY_MS);
    } else {
      if (av.state === 'leaving') {
        av.state = 'wander';
        av.opacity = 1;
        this._pickWanderTarget(av, now);
      }
      av.lastActiveAt = now;
      av.stayDurationMs = DEFAULT_STAY_MS;
    }

    const content = typeof ev.content === 'string' ? ev.content : '';
    const speechDuration = clamp(
      SPEECH_MIN_MS + content.length * 80,
      SPEECH_MIN_MS,
      SPEECH_MAX_MS
    );

    av.lastSpokenAt = now;
    av.lastActiveAt = now;
    av.crossSummoned = false;
    av.postCount = (av.postCount || 0) + 1;
    av.hopTimer = Math.max(av.hopTimer, 320);
    av.recentTokens = tokens;
    av.lastEvent = ev;
    av.speech = {
      eventId: ev.id,
      content,
      tags: Array.isArray(ev.tags) ? ev.tags : [],
      tokens,
      createdAt: now,
      expiresAt: now + speechDuration,
      reason: 'normal',
      matchedLabel: '',
      event: ev
    };

    const protectedPks = new Set([pk]);

    // 1. 返信先ユーザーが画面内にいるなら近くまで歩いていく
    const replyTargetPk = resolveReplyTargetPubkey(ev, this.recentEventAuthors);
    const replyTarget = replyTargetPk ? this.avatars.get(replyTargetPk) : null;

    if (replyTarget && replyTarget.state !== 'leaving' && replyTarget.pubkey !== pk) {
      av.state = 'approach_reply';
      av.approachTargetPubkey = replyTarget.pubkey;
      av.approachDesiredDist = REPLY_DISTANCE;
      av.speech.reason = 'reply';
      // 返信先が少しその場に留まるように滞在時間を延長
      replyTarget.lastActiveAt = Math.max(
        replyTarget.lastActiveAt,
        now - replyTarget.stayDurationMs + 25_000
      );
      if (replyTarget.state === 'idle') {
        replyTarget.facing = av.x >= replyTarget.x ? 1 : -1;
      }
      protectedPks.add(replyTarget.pubkey);
    } else if (tokens.size > 0) {
      // 2. 同じワードを話しているユーザーが画面内にいるなら遠巻きに近づく
      const candidates = [];
      for (const cand of this.avatars.values()) {
        if (cand.pubkey === pk || cand.state === 'leaving') continue;
        if (!cand.recentTokens || cand.recentTokens.size === 0) continue;
        if (now - cand.lastSpokenAt > WORD_CONTEXT_WINDOW_MS) continue;
        candidates.push({
          pubkey: cand.pubkey,
          tokens: cand.recentTokens,
          lastSpokenAt: cand.lastSpokenAt,
          leaving: false
        });
      }
      const match = findSharedWordTarget(tokens, candidates, pk);
      if (match) {
        av.state = 'approach_word';
        av.approachTargetPubkey = match.pubkey;
        av.approachDesiredDist = WORD_DISTANCE;
        av.speech.reason = 'word';
        av.speech.matchedLabel = match.label;
        protectedPks.add(match.pubkey);
      } else if (av.state === 'idle') {
        av.state = 'wander';
        this._pickWanderTarget(av, now);
      }
    } else if (av.state === 'idle') {
      av.state = 'wander';
      this._pickWanderTarget(av, now);
    }

    this._enforceAvatarCapacity(protectedPks);
    this._enforceBubbleLimit(pk);

    // 広場の空気音: 新顔の到着が優先。既にいる人の発言は吹き出し音＋太る音
    // （吹き出し上限で消えた場合は吹き出し音を鳴らさない）
    if (isNewAvatar) {
      this._emitSound('urouroArrive', pk);
    } else {
      if (av.speech) this._emitSound('urouroBubble', pk);
      this._emitSound('urouroGrow', pk);
    }
  }

  _handleReaction(ev, pk, now) {
    const targetPk = resolveReactionTargetPubkey(ev, this.recentEventAuthors);
    if (!targetPk) return;

    const targetAvatar = this.avatars.get(targetPk);
    if (!targetAvatar || targetAvatar.state === 'leaving') return;

    let reactor = this.avatars.get(pk);
    const b = getStageBounds(this.width, this.height);

    if (!reactor) {
      const baseAngle = this.random() * Math.PI * 2;
      const dist = 190 + this.random() * 70;
      let sx = b.minX;
      let sy = b.minY;
      let bestDist = -1;
      for (let k = 0; k < 4; k++) {
        const ang = baseAngle + (k * Math.PI) / 2;
        const cx = clamp(targetAvatar.x + Math.cos(ang) * dist, b.minX, b.maxX);
        const cy = clamp(targetAvatar.y + Math.sin(ang) * dist, b.minY, b.maxY);
        const d = Math.hypot(cx - targetAvatar.x, cy - targetAvatar.y);
        if (d > bestDist) {
          bestDist = d;
          sx = cx;
          sy = cy;
        }
      }
      reactor = this._createAvatar(pk, sx, sy, now, REACTOR_ONLY_STAY_MS);
      // リアクションで初めて現れた人も「到着」として知らせる
      this._emitSound('urouroArrive', pk);
    } else {
      if (reactor.state === 'leaving') {
        reactor.state = 'wander';
        reactor.opacity = 1;
      }
      reactor.crossSummoned = false;
      reactor.lastActiveAt = now;
      reactor.stayDurationMs = reactor.lastSpokenAt > 0
        ? Math.max(reactor.stayDurationMs, DEFAULT_STAY_MS)
        : Math.max(reactor.stayDurationMs, REACTOR_ONLY_STAY_MS);
    }

    reactor.hopTimer = Math.max(reactor.hopTimer, 220);

    if (reactor.pubkey !== targetAvatar.pubkey) {
      reactor.facing = targetAvatar.x >= reactor.x ? 1 : -1;
      const dist = Math.hypot(targetAvatar.x - reactor.x, targetAvatar.y - reactor.y);
      if (dist > REACT_DISTANCE + 20) {
        reactor.state = 'approach_react';
        reactor.approachTargetPubkey = targetAvatar.pubkey;
        reactor.approachDesiredDist = REACT_DISTANCE;
      }
    }

    targetAvatar.lastActiveAt = Math.max(
      targetAvatar.lastActiveAt,
      now - targetAvatar.stayDurationMs + 20_000
    );

    const visual = resolveReactionVisual(ev);
    const durationMs =
      REACTION_PROJECTILE_MIN_MS +
      this.random() * (REACTION_PROJECTILE_MAX_MS - REACTION_PROJECTILE_MIN_MS);

    this.projectiles.push({
      id: `proj_${this._nextEntityId++}`,
      fromPubkey: reactor.pubkey,
      toPubkey: targetAvatar.pubkey,
      startX: reactor.x,
      startY: reactor.y - 24,
      x: reactor.x,
      y: reactor.y - 24,
      lastEndX: targetAvatar.x,
      lastEndY: targetAvatar.y - 28,
      progress: 0,
      durationMs,
      arcHeight: 54 + this.random() * 28,
      rotation: 0,
      visual
    });

    this._enforceAvatarCapacity(new Set([reactor.pubkey, targetAvatar.pubkey]));
  }

  _rememberDeparted(av, now) {
    // 体型（投稿数）が無くても、期限内のβマークだけは引き継ぐ。
    // 薄い／濃いの状態も切れないよう直近の起源も一緒に残す
    if (!av.postCount && !(av.betaMarkUntil > now)) return;
    setBoundedMap(this.departedStats, av.pubkey, { postCount: av.postCount, leftAt: now, betaMarkUntil: av.betaMarkUntil || 0, lastActionOrigin: av.lastActionOrigin || null }, MAX_DEPARTED_STATS);
  }

  _addOrbiter(av, visual) {
    if (!Array.isArray(av.orbiters)) av.orbiters = [];
    while (av.orbiters.length >= MAX_ORBITERS) av.orbiters.shift();
    av.orbiters.push({
      id: `orb_${this._nextEntityId++}`,
      visual,
      ageMs: 0,
      durationMs: ORBIT_DURATION_MS,
      // 新入りは手前（正面）から合流
      offset: Math.PI / 2 - (av.orbitSpin || 0)
    });
  }

  _stepBodyAndOrbiters(av, safeDtMs, dt) {
    const targetWidth = getBodyWidth(av.postCount);
    if (typeof av.bodyWidth !== 'number') av.bodyWidth = targetWidth;
    av.bodyWidth += (targetWidth - av.bodyWidth) * Math.min(1, dt * 5);

    if (!Array.isArray(av.orbiters) || av.orbiters.length === 0) return;
    av.orbitSpin = (av.orbitSpin || 0) + dt * ORBIT_SPIN_SPEED;
    for (let i = av.orbiters.length - 1; i >= 0; i--) {
      av.orbiters[i].ageMs += safeDtMs;
      if (av.orbiters[i].ageMs >= av.orbiters[i].durationMs) av.orbiters.splice(i, 1);
    }
    // 等間隔に並ぶよう各リアクションの位相をなめらかに寄せる
    const n = av.orbiters.length;
    if (n === 0) return;
    const base = av.orbiters[0].offset;
    for (let i = 1; i < n; i++) {
      const orb = av.orbiters[i];
      const desired = base - (i * Math.PI * 2) / n;
      let diff = desired - orb.offset;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      orb.offset += diff * Math.min(1, dt * 3);
    }
  }

  /**
   * 1フレーム分の物理・ステート更新
   * @param {number} dtMs
   * @param {number} [now]
   */
  step(dtMs, now = Date.now()) {
    this._lastStepNow = now;
    this._releaseBackfillSpawn(now);
    const safeDtMs = Math.min(Math.max(Number(dtMs) || 0, 0), 50);
    const dt = safeDtMs / 1000;
    const b = getStageBounds(this.width, this.height);

    const avatarList = Array.from(this.avatars.values());
    let activeCount = 0;
    // ドロップの人数勘定は環境内だけ（相手環境の合図だけで現れた人は除く）。
    // 数える時点は activeCount と同じステップ開始時にそろえる
    let dropCrowdCount = 0;
    for (const av of avatarList) {
      if (av.state !== 'leaving') {
        activeCount += 1;
        if (!av.crossSummoned) dropCrowdCount += 1;
      }
    }
    const stayMultiplier = getCrowdStayMultiplier(activeCount, this.maxAvatars);

    // 1. 各アバターの状態・タイマー・目的地への操舵
    for (const av of avatarList) {
      av.enterProgress = Math.min(1, av.enterProgress + dt * 4.5);
      this._stepBodyAndOrbiters(av, safeDtMs, dt);
      av.hopTimer = Math.max(0, av.hopTimer - safeDtMs);

      if (av.action && now >= av.action.until) {
        av.action = null;
      }
      if (av.pendingDanceAt && now >= av.pendingDanceAt) {
        av.pendingDanceAt = 0;
        // ダッシュ中はダンスで足を止めない（直線移動を完走させる）
        if (av.state !== 'leaving' && av.state !== 'coin_dash') {
          av.action = { type: 'dance', startedAt: now, until: now + UROURO_ACTIONS.dance.durationMs };
          av.postCount = Math.max(-6, (av.postCount || 0) - 0.4);
          av.lastActiveAt = Math.max(av.lastActiveAt, now - av.stayDurationMs + UROURO_ACTIONS.dance.durationMs + 5_000);
        }
      }
      const isDancing = !!(av.action && av.action.type === 'dance');
      const isRunning = !!(av.action && av.action.type === 'run');

      if (av.speech && now >= av.speech.expiresAt) {
        av.speech = null;
      }

      if (av.state !== 'leaving' && (now - av.lastActiveAt) >= av.stayDurationMs * stayMultiplier) {
        this._startLeaving(av);
      }

      let desiredVx = 0;
      let desiredVy = 0;
      // 太り具合で足の速さが変わる（痩せているほど速い）。徘徊・接近・退場の
      // どの移動にも同じ倍率を掛け、体型と動きがずれないようにする
      const speedMultiplier = getBodySpeedMultiplier(getAvatarBodyWidth(av));

      if (!isDancing && (
        av.state === 'approach_reply' ||
        av.state === 'approach_word' ||
        av.state === 'approach_react' ||
        av.state === 'approach_highfive'
      )) {
        const target = av.approachTargetPubkey ? this.avatars.get(av.approachTargetPubkey) : null;
        if (!target || target.state === 'leaving') {
          av.state = 'wander';
          av.approachTargetPubkey = null;
          this._pickWanderTarget(av, now);
        } else {
          let dx = av.x - target.x;
          let dy = av.y - target.y;
          let dist = Math.hypot(dx, dy);
          if (dist < 1) {
            const fallbackAngle = (av.pubkey.charCodeAt(0) || 1) * 0.7;
            dx = Math.cos(fallbackAngle);
            dy = Math.sin(fallbackAngle);
            dist = 1;
          }
          const goalX = clamp(target.x + (dx / dist) * av.approachDesiredDist, b.minX, b.maxX);
          const goalY = clamp(target.y + (dy / dist) * av.approachDesiredDist, b.minY, b.maxY);

          const gdx = goalX - av.x;
          const gdy = goalY - av.y;
          const gDist = Math.hypot(gdx, gdy);

          if (gDist <= 10) {
            if (av.state === 'approach_highfive') {
              const until = now + UROURO_ACTIONS.highfive.durationMs;
              av.action = { type: 'highfive', startedAt: now, until };
              target.action = { type: 'highfive', startedAt: now, until };
              // された側の滞在も少しだけ延ばす（即時成立時と同じ扱い）
              target.lastActiveAt = Math.max(
                target.lastActiveAt,
                now - target.stayDurationMs + 20_000
              );
              // 近寄って成立した瞬間に1回だけ
              this._emitSound('urouroHighfive', av.pubkey, { targetPubkey: target.pubkey });
            }
            av.state = 'idle';
            av.idleTimer = 1800 + this.random() * 1800;
            av.homeX = av.x;
            av.homeY = av.y;
            av.approachTargetPubkey = null;
            av.facing = target.x >= av.x ? 1 : -1;
          } else {
            const speed = (av.state === 'approach_reply' || av.state === 'approach_highfive'
              ? 78
              : av.state === 'approach_react'
                ? 66
                : 54) * speedMultiplier;
            desiredVx = (gdx / gDist) * speed;
            desiredVy = (gdy / gDist) * speed;
          }
        }
      }

      if (isDancing) {
        // 踊っている間はその場で
      } else if (av.state === 'coin_dash') {
        // アンカー直線移動。速さは現在のステージ短辺に連動する（体型倍率は
        // 既存の公平さに合わせる）。リサイズのたびに再計算されるので、
        // 途中圧縮で距離が縮んでも速度も落ちて到達時間は変わらない。
        // イベントが終わっても移動は最後まで完走する（拾いだけ止まる）
        const dx = av.dashX - av.x;
        const dy = av.dashY - av.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= COIN_DASH_ARRIVE_PX || now >= (av.dashUntil || 0)) {
          av.state = 'idle';
          av.idleTimer = 900 + this.random() * 900;
          av.homeX = av.x;
          av.homeY = av.y;
        } else {
          // 速いステージでも目標を行き過ぎないよう、1フレーム分で抑える
          const baseSpeed = this._coinDashSpeedPxS(dx, dy) * speedMultiplier;
          const speed = dt > 0 ? Math.min(baseSpeed, dist / dt) : baseSpeed;
          desiredVx = (dx / dist) * speed;
          desiredVy = (dy / dist) * speed;
        }
      } else if (av.state === 'wander') {
        const dx = av.targetX - av.x;
        const dy = av.targetY - av.y;
        const dist = Math.hypot(dx, dy);
        if (dist <= 8) {
          if (isRunning) {
            this._pickWanderTarget(av, now);
          } else {
            av.state = 'idle';
            av.idleTimer = 1400 + this.random() * 2200;
          }
        } else {
          const speed = (isRunning ? 118 : 42) * speedMultiplier;
          desiredVx = (dx / dist) * speed;
          desiredVy = (dy / dist) * speed;
        }
      } else if (av.state === 'idle') {
        av.idleTimer -= safeDtMs;
        if (isRunning || av.idleTimer <= 0) {
          av.state = 'wander';
          this._pickWanderTarget(av, now);
        }
      } else if (av.state === 'leaving') {
        const dx = av.targetX - av.x;
        const dy = av.targetY - av.y;
        const dist = Math.hypot(dx, dy);
        if (dist > 1) {
          const speed = 54 * speedMultiplier;
          desiredVx = (dx / dist) * speed;
          desiredVy = (dy / dist) * speed;
        }
      }

      av.vx = desiredVx;
      av.vy = desiredVy;
    }

    // 2. 重なり防止の軽い反発（非退場アバター同士）
    // 太り具合で配分が変わる: 太い側はあまり動かず、痩せた側が多く押し出される。
    // 反発が始まる距離も胴体幅に応じて少し変わる（同体型のデフォルト同士は従来どおり58px）。
    for (const av of avatarList) {
      av._sepVx = 0;
      av._sepVy = 0;
    }
    for (let i = 0; i < avatarList.length; i++) {
      const a = avatarList[i];
      if (a.state === 'leaving') continue;
      const widthA = getSeparationWidth(a);
      for (let j = i + 1; j < avatarList.length; j++) {
        const c = avatarList[j];
        if (c.state === 'leaving') continue;
        let dx = a.x - c.x;
        let dy = a.y - c.y;
        let dist = Math.hypot(dx, dy);
        const widthC = getSeparationWidth(c);
        const sepDist = getSeparationDistance(widthA, widthC);
        if (dist >= sepDist) continue;
        if (dist < 0.5) {
          dx = (i % 2 === 0 ? 1 : -1) * 0.7;
          dy = (j % 2 === 0 ? 1 : -1) * 0.7;
          dist = Math.hypot(dx, dy);
        }
        const shares = getSeparationShares(widthA, widthC);
        const ux = dx / dist;
        const uy = dy / dist;
        // 走り回る中の衝突は、弱い押し合いではなくインパルスでぼよーんと弾く。
        // エネルギーは衝突軸方向の相対速度に比例する（正面衝突では両者の速さの和）。
        // 接近中（返信・ハイタッチ等）やダンス中の相手は巻き込まない
        const aRunning = !!(a.action && a.action.type === 'run');
        const cRunning = !!(c.action && c.action.type === 'run');
        const aBusy = a.state.startsWith('approach_') || a.state === 'coin_dash' || !!(a.action && a.action.type === 'dance');
        const cBusy = c.state.startsWith('approach_') || c.state === 'coin_dash' || !!(c.action && c.action.type === 'dance');
        // 弾かれて飛んでいる体も運動量を持つ（集団への連鎖）。相対速度に含める
        const aKnockSpeed = Math.hypot(a.knockVx || 0, a.knockVy || 0);
        const cKnockSpeed = Math.hypot(c.knockVx || 0, c.knockVy || 0);
        const aEffVx = a.vx + (a.knockVx || 0);
        const aEffVy = a.vy + (a.knockVy || 0);
        const cEffVx = c.vx + (c.knockVx || 0);
        const cEffVy = c.vy + (c.knockVy || 0);
        // 近づく速さ（衝突方向への相対速度。離れていくときは負）
        const closingSpeed = -((aEffVx - cEffVx) * ux + (aEffVy - cEffVy) * uy);
        const pairKey = a.pubkey < c.pubkey ? `${a.pubkey}|${c.pubkey}` : `${c.pubkey}|${a.pubkey}`;
        const pairCooldownUntil = this._runBouncePairs.get(pairKey) || 0;
        if (
          (aRunning || cRunning ||
            aKnockSpeed > RUN_BOUNCE_CHAIN_MIN_SPEED || cKnockSpeed > RUN_BOUNCE_CHAIN_MIN_SPEED) &&
          !aBusy && !cBusy &&
          closingSpeed > RUN_BOUNCE_MIN_CLOSING_SPEED &&
          now >= pairCooldownUntil
        ) {
          const totalKick = getRunBounceSpeed(closingSpeed);
          this._applyRunBounce(a, ux * totalKick * shares.a, uy * totalKick * shares.a, now, 1 - shares.a);
          this._applyRunBounce(c, -ux * totalKick * shares.b, -uy * totalKick * shares.b, now, 1 - shares.b);
          this._runBouncePairs.set(pairKey, now + RUN_BOUNCE_COOLDOWN_MS);
          // ぼよーん成立時のみ1回発音（通常の押し合いでは鳴らさない）。
          // 強さは相対速度由来の totalKick を上限で割った 0〜1
          this._emitSound('urouroBounce', shares.a >= shares.b ? a.pubkey : c.pubkey, {
            aPubkey: a.pubkey,
            cPubkey: c.pubkey,
            strength: totalKick / RUN_BOUNCE_MAX_SPEED
          });
          continue;
        }
        if (pairCooldownUntil && now >= pairCooldownUntil) {
          this._runBouncePairs.delete(pairKey);
        }
        // 同体型同士では従来どおり1体あたり SEPARATION_PUSH_SPEED × 重なり率
        const totalPush = ((sepDist - dist) / sepDist) * SEPARATION_PUSH_SPEED * 2;
        a._sepVx += ux * totalPush * shares.a;
        a._sepVy += uy * totalPush * shares.a;
        c._sepVx -= ux * totalPush * shares.b;
        c._sepVy -= uy * totalPush * shares.b;
      }
    }
    for (const av of avatarList) {
      if (av.state === 'leaving') continue;
      const sepSpeed = Math.hypot(av._sepVx, av._sepVy);
      if (sepSpeed > SEPARATION_MAX_SPEED) {
        const scale = SEPARATION_MAX_SPEED / sepSpeed;
        av._sepVx *= scale;
        av._sepVy *= scale;
      }
      av.vx += av._sepVx;
      av.vy += av._sepVy;
    }

    // 2.2 走り回る衝突で弾かれたバネ運動（ぼよーん）
    // アンカーは「弾かれなければ居たはずの位置」で本来の移動に追従し、
    // 変位に対してバネ＋減衰を掛ける。行き過ぎて少し戻り、約1秒で収まる
    for (const av of avatarList) {
      if (av.state === 'leaving' || !av.knockUntil) continue;
      if (now >= av.knockUntil) {
        av.knockVx = 0;
        av.knockVy = 0;
        av.knockUntil = 0;
        continue;
      }
      const follow = av.knockFollow || 0;
      av.knockAnchorX = clamp(av.knockAnchorX + av.vx * follow * dt, b.minX, b.maxX);
      av.knockAnchorY = clamp(av.knockAnchorY + av.vy * follow * dt, b.minY, b.maxY);
      let ox = av.x - av.knockAnchorX;
      let oy = av.y - av.knockAnchorY;
      const offsetDist = Math.hypot(ox, oy);
      if (offsetDist > RUN_BOUNCE_MAX_OFFSET) {
        const scale = RUN_BOUNCE_MAX_OFFSET / offsetDist;
        ox *= scale;
        oy *= scale;
      }
      av.knockVx += (-RUN_BOUNCE_SPRING_K * ox - RUN_BOUNCE_SPRING_C * av.knockVx) * dt;
      av.knockVy += (-RUN_BOUNCE_SPRING_K * oy - RUN_BOUNCE_SPRING_C * av.knockVy) * dt;
      const knockSpeed = Math.hypot(av.knockVx, av.knockVy);
      if (knockSpeed > RUN_BOUNCE_MAX_KNOCK_SPEED) {
        const scale = RUN_BOUNCE_MAX_KNOCK_SPEED / knockSpeed;
        av.knockVx *= scale;
        av.knockVy *= scale;
      }
      if (offsetDist < 1.5 && knockSpeed < 8) {
        av.knockVx = 0;
        av.knockVy = 0;
        av.knockUntil = 0;
        continue;
      }
      // 弾かれている間は足がもつれて本来の移動が弱まる（運動量が勝つ）。
      // 弾かれ速度が収まるにつれて通常の移動へ戻る
      const blend = clamp(knockSpeed / 220, 0, 0.92);
      av.vx = av.vx * (1 - blend) + av.knockVx;
      av.vy = av.vy * (1 - blend) + av.knockVy;
    }

    // 2.5 焚き火の当たり判定（火の中に入らないよう押し返す）
    for (const av of avatarList) {
      if (av.state === 'leaving') continue;
      for (const fire of this.bonfires) {
        const dx = av.x - fire.x;
        const dy = av.y - fire.y;
        const dist = Math.hypot(dx, dy);
        const radius = 52;
        if (dist >= radius) continue;
        const ux = dist < 0.5 ? 1 : dx / dist;
        const uy = dist < 0.5 ? 0 : dy / dist;
        const push = ((radius - dist) / radius) * 90;
        av.vx += ux * push;
        av.vy += uy * push;
      }
    }

    // 3. 位置更新・向き・歩行位相・退場完了チェック
    for (const av of avatarList) {
      av._prevX = av.x;
      av._prevY = av.y;
      av.x += av.vx * dt;
      av.y += av.vy * dt;

      const speed = Math.hypot(av.vx, av.vy);
      if (speed > 6) {
        av.walkPhase += dt * (speed * 0.22);
        // 足音: 26px 歩くごとに1歩（足跡と同じ間隔）
        av.stepDistance = (av.stepDistance || 0) + speed * dt;
        if (av.stepDistance >= 26) {
          av.stepDistance = 0;
          if (av.state !== 'leaving') {
            this._emitSound('urouroStep', av.pubkey, { x: av.x, y: av.y });
          }
        }
        if (Math.abs(av.vx) > 6) {
          av.facing = av.vx >= 0 ? 1 : -1;
        }
      }

      if (av.state === 'leaving') {
        const edgeDist = Math.min(
          av.x + LEAVE_OFFSCREEN_MARGIN,
          this.width + LEAVE_OFFSCREEN_MARGIN - av.x,
          av.y + LEAVE_OFFSCREEN_MARGIN,
          this.height + LEAVE_OFFSCREEN_MARGIN - av.y
        );
        // 端フェード × 滞在フェード。滞在フェードを掛けないと退場開始の瞬間に
        // 濃さが戻ってしまう（滞在切れ退場では 0.55 のまま端で消える）
        av.opacity = clamp(edgeDist / 40, 0, 1)
          * getStayFadeOpacity(now - av.lastActiveAt, av.stayDurationMs * stayMultiplier);

        if (
          av.x <= -LEAVE_OFFSCREEN_MARGIN + 6 ||
          av.x >= this.width + LEAVE_OFFSCREEN_MARGIN - 6 ||
          av.y <= -LEAVE_OFFSCREEN_MARGIN + 6 ||
          av.y >= this.height + LEAVE_OFFSCREEN_MARGIN - 6
        ) {
          this._rememberDeparted(av, now);
          this._nearSelf.delete(av.pubkey);
          this.avatars.delete(av.pubkey);
        }
      } else {
        av.x = clamp(av.x, b.minX, b.maxX);
        av.y = clamp(av.y, b.minY, b.maxY);
        // 入場フェード × 滞在フェード。滞在の残りは退場判定と同じ倍率で数える
        av.opacity = av.enterProgress
          * getStayFadeOpacity(now - av.lastActiveAt, av.stayDurationMs * stayMultiplier);
      }
    }

    // 4. 飛んでいくリアクション絵文字の更新
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.progress += safeDtMs / p.durationMs;
      const target = this.avatars.get(p.toPubkey);
      const endX = target ? target.x : p.lastEndX;
      const endY = target ? (target.y - 28) : p.lastEndY;
      p.lastEndX = endX;
      p.lastEndY = endY;

      const t = Math.min(1, Math.max(0, p.progress));
      p.x = p.startX + (endX - p.startX) * t;
      p.y = p.startY + (endY - p.startY) * t - Math.sin(t * Math.PI) * p.arcHeight;
      p.rotation = Math.sin(t * Math.PI * 2) * 16;

      if (p.progress >= 1) {
        if (target) {
          target.hopTimer = Math.max(target.hopTimer, 380);
          if (p.visual && p.visual.type === 'emoji' && isFoodEmoji(p.visual.text)) {
            // 食べ物のリアクションは周回せず、食べて少し太る
            target.postCount = (target.postCount || 0) + 2;
            target.eating = { emoji: p.visual.text, startedAt: now, until: now + 1100 };
            this._emitSound('urouroGrow', p.toPubkey, { fromPubkey: p.fromPubkey });
          } else {
            this._addOrbiter(target, p.visual);
            // 着弾して周回を始めた瞬間の音（誰から誰へかも渡す）
            this._emitSound('urouroReact', p.toPubkey, { fromPubkey: p.fromPubkey });
          }
        }
        this.pops.push({
          id: `pop_${this._nextEntityId++}`,
          x: endX,
          y: endY,
          ageMs: 0,
          durationMs: POP_DURATION_MS,
          visual: p.visual
        });
        this.projectiles.splice(i, 1);
      }
    }

    // 4.5 雪玉の飛行と着弾
    this._stepSnowballs(safeDtMs, now);

    // 5. 着弾ポップ演出の寿命更新
    for (let i = this.pops.length - 1; i >= 0; i--) {
      const pop = this.pops[i];
      pop.ageMs += safeDtMs;
      if (pop.ageMs >= pop.durationMs) {
        this.pops.splice(i, 1);
      }
    }

    // 6. 装備ドロップの出現・寿命・拾い判定（人数は環境内だけ）
    this._stepDrops(now, dropCrowdCount);

    // 6.2 突発コインイベントの開始・終了・拾い判定
    this._stepCoinEvent(now);

    // 6.5 自分の近くに来た人を数える（入った瞬間に1回、離れるまで次は数えない）
    if (this.onBump && this.selfPubkey) {
      const self = this.avatars.get(this.selfPubkey);
      if (self && self.state !== 'leaving') {
        for (const av of this.avatars.values()) {
          if (av.pubkey === this.selfPubkey || av.state === 'leaving') continue;
          // 相手環境の合図だけで現れた人との接近は実績に数えない
          if (av.crossSummoned) continue;
          const d = Math.hypot(av.x - self.x, av.y - self.y);
          if (d < 42 && !this._nearSelf.has(av.pubkey)) {
            this._nearSelf.add(av.pubkey);
            try { this.onBump(av.pubkey); } catch (_e) { }
          } else if (d > 72) {
            this._nearSelf.delete(av.pubkey);
          }
        }
      }
    }

    // 7. 焚き火の寿命
    if (this.bonfires.length) {
      this.bonfires = this.bonfires.filter(f => f.until > now);
    }
  }

  _spawnDrop(now, activeCount) {
    const b = getStageBounds(this.width, this.height);
    const maxY = Math.max(b.minY, this.height - 90);
    const self = this.selfPubkey ? this.avatars.get(this.selfPubkey) : null;
    let x = (b.minX + b.maxX) / 2;
    let y = (b.minY + maxY) / 2;
    // 自分の足元に即落ちて即拾いにならないよう、少し離れた場所を選ぶ（じらす）
    for (let attempt = 0; attempt < 8; attempt++) {
      x = b.minX + this.random() * Math.max(1, b.maxX - b.minX);
      y = b.minY + this.random() * Math.max(1, maxY - b.minY);
      if (!self || Math.hypot(self.x - x, self.y - y) >= 90) break;
    }
    let dancing = false;
    for (const av of this.avatars.values()) {
      // ドロップ抽選の「踊ってる」条件も環境内だけ（相手環境のダンスは数えない）
      if (av.action && av.action.type === 'dance' && av.action.until > now && !av.action.cross) {
        dancing = true;
        break;
      }
    }
    // 年末宝くじ: 対象期間だけ、かなり希少に落ちる（1日1枚までの判定は
    // ビュー側が lotteryChance を 0 にして行う。秘密条件とは独立）
    const lotteryChance = Number(this._dropContext.lotteryChance) || 0;
    if (lotteryChance > 0 && this.random() < lotteryChance) {
      this.drops.push({
        id: `drop_${this._nextEntityId++}`,
        itemId: LOTTERY_DROP_ID,
        x,
        y,
        spawnedAt: now,
        expiresAt: now + DROP_LIFETIME_MS
      });
      return;
    }
    const coinChance = Number(this._dropContext.coinChance) || 0;
    if (coinChance > 0 && this.random() < coinChance) {      const boost = !!this._dropContext.coinBoost;
      const amount = boost
        ? 3 + Math.floor(this.random() * 3)
        : 1 + Math.floor(this.random() * 2);
      this.drops.push({
        id: `drop_${this._nextEntityId++}`,
        itemId: URO_COIN_DROP_ID,
        amount,
        x,
        y,
        spawnedAt: now,
        expiresAt: now + DROP_LIFETIME_MS
      });
      return;
    }
    const item = pickDropItem({
      ...this._dropContext,
      crowd: activeCount,
      dancing,
      ownedIds: this._ownedItemIds,
      equippedIds: this._equippedItemIds
    }, this.random);
    this.drops.push({
      id: `drop_${this._nextEntityId++}`,
      itemId: item.id,
      x,
      y,
      spawnedAt: now,
      expiresAt: now + DROP_LIFETIME_MS
    });
    // ウーロコインは拾い率の分母に入れない（pickups がアイテムだけを数えるため）
    if (this.onDropSpawn) {
      try { this.onDropSpawn(item.id); } catch (_e) { }
    }
  }

  _stepDrops(now, activeCount) {
    const lastStepAt = Number.isFinite(this._lastDropStepAt) ? this._lastDropStepAt : now;
    const elapsedMs = Math.max(0, now - lastStepAt);
    this._lastDropStepAt = now;

    if (this.isDropPaused() || !this.isDropLeaderEnabled()) {
      // 小さい間・ドロップ担当でない間の経過時間を寿命と次回出現から差し引かず、
      // 両方を同じだけ後ろへずらす。これで再開したとき、停止前と同じ残り時間から続けられる。
      if (elapsedMs > 0) {
        this._nextDropAt += elapsedMs;
        for (const drop of this.drops) {
          drop.spawnedAt += elapsedMs;
          drop.expiresAt += elapsedMs;
        }
      }
      return;
    }

    // 寿命切れを片付ける
    for (let i = this.drops.length - 1; i >= 0; i--) {
      if (now >= this.drops[i].expiresAt) this.drops.splice(i, 1);
    }

    if (now >= this._nextDropAt) {
      if (activeCount > 0 && this.drops.length < DROP_MAX) {
        this._spawnDrop(now, activeCount);
        // 人が多いほど少し頻繁に落ちる
        const base = activeCount >= 8 ? DROP_INTERVAL_CROWD_BASE_MS : DROP_INTERVAL_BASE_MS;
        const span = activeCount >= 8 ? DROP_INTERVAL_CROWD_SPAN_MS : DROP_INTERVAL_SPAN_MS;
        this._nextDropAt = now + base + this.random() * span;
      } else {
        // 誰もいない／上限いっぱいの間は少し待って再判定
        this._nextDropAt = now + 10_000;
      }
    }

    // 拾えるのは自分だけ。近づく（走る・会話で寄る・徘徊で偶然）のが本筋で、
    // タップで歩いていく誘導はしない
    if (!this.selfPubkey || this.drops.length === 0) return;
    const self = this.avatars.get(this.selfPubkey);
    if (!self || self.state === 'leaving') return;
    // 太いほど拾える範囲が少し広い（足の遅さのバランス）
    const pickupRadius = getDropPickupRadius(
      getAvatarBodyWidth(self),
      Math.min(this.width, this.height)
    );
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const drop = this.drops[i];
      const dist = Math.hypot(self.x - drop.x, (self.y - 24) - drop.y);
      if (dist > pickupRadius) continue;
      this.drops.splice(i, 1);
      this.pops.push({
        id: `pop_${this._nextEntityId++}`,
        x: drop.x,
        y: drop.y - 10,
        ageMs: 0,
        durationMs: POP_DURATION_MS,
        visual: { type: 'emoji', text: '✨' }
      });
      if (this.onPickup) {
        try { this.onPickup(drop.itemId, drop); } catch (_e) { }
      }
    }
  }

  // ---- 突発コインイベント（個人別フィールド） ----
  // 開始時刻は決定的スケジュール（urouro-coin-event.js）。コインは自分の
  // アバターの移動経路（線分）でだけ拾える。他人のダッシュは見た目だけで、
  // 自分のコインは減らない。報酬はウーロ残高とは別のイベント集計。

  /** 現在のステージ寸法に連動したダッシュ速度（px/秒）。日替わり練習は軸ごと相対比例 */
  _coinDashSpeedPxS(dx = 0, dy = 0) {
    if (this.coinEvent && this.coinEvent.practice) {
      const b = getStageBounds(this.width, this.height);
      return coinPracticeDashSpeedPxS(b.maxX - b.minX, b.maxY - b.minY, dx, dy);
    }
    return coinDashSpeedPxS(Math.min(this.width, this.height));
  }

  _startCoinEvent(schedule, now, test = false, practice = false) {
    // 枚数: 日替わり練習は面積によらず固定（全員同じ配置列の先頭）。
    // シャワーと自由練習は開始時点のステージ面積で決まる（下限あり）。
    // 配置列はイベントIDシードで全員共通
    const count = practice
      ? COIN_PRACTICE_COINS
      : coinCountForArea(this.width, this.height);
    if (count <= 0) {
      this._coinEventHandled.add(schedule.eventId);
      return false;
    }
    this.coinEvent = {
      eventId: schedule.eventId,
      startedAt: schedule.startMs,
      endsAt: schedule.endMs,
      durationMs: schedule.durationMs,
      test: !!test,
      practice: !!practice,
      practiceDate: practice ? (schedule.practiceDate || null) : null,
      paused: false,
      tally: 0,
      coins: coinPositions(schedule.eventId, count).map(p => ({ ...p, taken: false })),
      anchors: coinAnchorSchedule(schedule.eventId, schedule.durationMs)
    };
    if (this.onCoinEventStart) {
      try { this.onCoinEventStart(this.getCoinEventState(now)); } catch (_e) { }
    }
    return true;
  }

  _endCoinEvent(now) {
    const ev = this.coinEvent;
    if (!ev) return;
    this.coinEvent = null;
    this._coinEventHandled.add(ev.eventId);
    while (this._coinEventHandled.size > 64) {
      this._coinEventHandled.delete(this._coinEventHandled.keys().next().value);
    }
    const result = {
      eventId: ev.eventId,
      tally: ev.tally,
      totalCoins: ev.coins.length,
      startedAt: ev.startedAt,
      endsAt: ev.endsAt,
      test: ev.test,
      practice: !!ev.practice,
      practiceDate: ev.practiceDate || null
    };
    if (this.onCoinEventEnd) {
      try { this.onCoinEventEnd(result); } catch (_e) { }
    }
  }

  /**
   * テスト用に今すぐイベントを始める（試作用。結果は test フラグ付きで返る）。
   * ステージが小さい間は始まらない（通常イベントと同じ見送り）。
   */
  startCoinEventForTest(now = Date.now(), durationMs = 40_000) {
    if (this.isDropPaused()) return false;
    if (this.coinEvent) this._endCoinEvent(now);
    const duration = Math.max(5_000, Math.min(120_000, Number(durationMs) || 40_000));
    return this._startCoinEvent({
      eventId: `coin-test-${now}`,
      startMs: now,
      durationMs: duration,
      endMs: now + duration
    }, now, true);
  }

  /**
   * 日替わり練習を今すぐ始める。同じ JST 日付なら全員同じイベントID＝
   * 同じ配置列・アンカー順序で、30秒で競う。枚数は面積によらず固定で、
   * 全員が配置列の同じ先頭を取る（枚数順位を腕比べにする）。
   * ダッシュ速度と拾い範囲はステージ短辺に連動するので、画面の大きさで
   * 動きの感触は変わる。試行錯誤の実験場は自由練習（面積比例）の役目。
   * 本番イベント開催中は始めない（本番を潰さない）。テスト・練習中なら
   * 終わらせてから始める。何回でも挑戦できる（記録はベストだけ残る）。
   */
  startCoinPractice(dateKey, now = Date.now()) {
    const eventId = coinPracticeEventId(dateKey);
    if (!eventId) return false;
    if (this.isDropPaused()) return false;
    if (this.coinEvent && !this.coinEvent.test && !this.coinEvent.practice) {
      return false;
    }
    if (this.coinEvent) this._endCoinEvent(now);
    return this._startCoinEvent({
      eventId,
      practiceDate: String(dateKey),
      startMs: now,
      durationMs: COIN_PRACTICE_DURATION_MS,
      endMs: now + COIN_PRACTICE_DURATION_MS
    }, now, false, true);
  }

  _currentCoinAnchor(now) {
    const ev = this.coinEvent;
    if (!ev || ev.paused) return null;
    const elapsed = now - ev.startedAt;
    for (const anchor of ev.anchors) {
      if (elapsed >= anchor.spawnOffsetMs && elapsed < anchor.expiresOffsetMs) {
        return anchor;
      }
    }
    return null;
  }

  /**
   * アンカーの px 位置。外周の少し内側に置く。下辺だけはボタン列より
   * 上へ大きく持ち上げ、左右のボタン数や配置に出現範囲が左右されない
   * ようにする（52pxの本体がボタン列に重ならない高さ）。
   */
  _coinAnchorPx(anchor, bounds) {
    const inset = 20;
    const bottomInset = anchor.ry === 1 ? 72 : inset;
    const inner = {
      minX: bounds.minX + inset,
      maxX: Math.max(bounds.minX + inset + 1, bounds.maxX - inset),
      minY: bounds.minY + inset,
      maxY: Math.max(bounds.minY + inset + 1, bounds.maxY - bottomInset)
    };
    return coinRatioToPx(anchor.rx, anchor.ry, inner);
  }

  /**
   * アンカーをタップしたときの検証。生きているアンカーなら目標（ステージ比）を
   * 返し、期限切れ・停止中なら null（何も起きない）。
   */
  tapCoinAnchor(anchorId, now = Date.now()) {
    const ev = this.coinEvent;
    if (!ev || ev.paused) return null;
    const anchor = this._currentCoinAnchor(now);
    if (!anchor || anchor.id !== anchorId) return null;
    const b = getStageBounds(this.width, this.height);
    const pt = this._coinAnchorPx(anchor, b);
    return {
      rx: clamp((pt.x - b.minX) / Math.max(1, b.maxX - b.minX), 0, 1),
      ry: clamp((pt.y - b.minY) / Math.max(1, b.maxY - b.minY), 0, 1),
      eventId: ev.eventId
    };
  }

  /** 描画・HUD 用のスナップショット（コイン・アンカーは px に展開済み） */
  getCoinEventState(now = Date.now()) {
    const ev = this.coinEvent;
    if (!ev) {
      return {
        active: false, eventId: null, tally: 0, totalCoins: 0,
        remainingMs: 0, durationMs: 0, paused: false, test: false,
        practice: false, practiceDate: null,
        coins: [], anchor: null
      };
    }
    const b = getStageBounds(this.width, this.height);
    const coins = [];
    for (const coin of ev.coins) {
      if (coin.taken) continue;
      coins.push(coinRatioToPx(coin.rx, coin.ry, b));
    }
    let anchor = null;
    const current = this._currentCoinAnchor(now);
    if (current) {
      const pt = this._coinAnchorPx(current, b);
      anchor = {
        id: current.id,
        x: pt.x,
        y: pt.y,
        rx: clamp((pt.x - b.minX) / Math.max(1, b.maxX - b.minX), 0, 1),
        ry: clamp((pt.y - b.minY) / Math.max(1, b.maxY - b.minY), 0, 1),
        remainingMs: Math.max(0, ev.startedAt + current.expiresOffsetMs - now),
        lifetimeMs: COIN_ANCHOR_LIFETIME_MS
      };
    }
    return {
      active: true,
      eventId: ev.eventId,
      tally: ev.tally,
      totalCoins: ev.coins.length,
      remainingMs: Math.max(0, ev.endsAt - now),
      durationMs: ev.durationMs,
      paused: ev.paused,
      test: ev.test,
      practice: !!ev.practice,
      practiceDate: ev.practiceDate || null,
      coins,
      anchor
    };
  }

  _stepCoinEvent(now) {
    const prevStepAt = Number.isFinite(this._coinEventLastStepAt) ? this._coinEventLastStepAt : now;
    const gapMs = Math.max(0, now - prevStepAt);
    this._coinEventLastStepAt = now;

    if (!this.coinEvent) {
      const schedule = coinEventAt(now);
      if (!schedule || this._coinEventHandled.has(schedule.eventId)) return;
      // ステージが小さい間は開始を遅らせる（狭い帯で拾い放題にしない）。
      // 見送り確定にはしない: 広げ直せば残り時間で参加できる
      if (this.isDropPaused()) return;
      // 離れている間に始まっていたら、残りが短い場合は見送る（古いイベントの再生をしない）
      const remainingMs = schedule.endMs - now;
      if (gapMs > COIN_EVENT_GAP_MS
        && now - schedule.startMs > 5_000
        && remainingMs < COIN_EVENT_JOIN_LATE_MIN_REMAINING_MS) {
        this._coinEventHandled.add(schedule.eventId);
        return;
      }
      if (!this._startCoinEvent(schedule, now, false)) return;
    }

    const ev = this.coinEvent;
    if (this.isDropPaused()) {
      // 小さい間は時計を止める（ドロップの寿命停止と同じ流儀）。
      // ただし離れていた分（大きな gap）は経過として扱い、止め直さない
      if (gapMs > 0 && gapMs <= COIN_EVENT_GAP_MS) {
        ev.startedAt += gapMs;
        ev.endsAt += gapMs;
      }
      ev.paused = true;
      if (now >= ev.endsAt) this._endCoinEvent(now);
      return;
    }
    ev.paused = false;
    if (now >= ev.endsAt) {
      this._endCoinEvent(now);
      return;
    }
    this._stepCoinPickup(now);
  }

  _stepCoinPickup(now) {
    const ev = this.coinEvent;
    if (!ev || !this.selfPubkey) return;
    const self = this.avatars.get(this.selfPubkey);
    if (!self || self.state === 'leaving') return;
    const b = getStageBounds(this.width, this.height);
    // 拾い範囲: 日替わり練習は配置と同じ相対座標で同条件になる楕円比例、
    // シャワー・自由練習は円＋アスペクト比の sqrt 補正（詳細は
    // getCoinPickupRadii）。練習は純比例、シャワーは従来半径が下限
    const radii = getCoinPickupRadii(
      getAvatarBodyWidth(self),
      this.width,
      this.height,
      !!ev.practice,
      b.maxX - b.minX,
      b.maxY - b.minY
    );
    // 移動経路（線分）で判定する。中心はドロップ拾いと同じく胴体の高さ。
    // 楕円判定は座標を半径で割って単位円との距離に直す
    const x1 = Number.isFinite(self._prevX) ? self._prevX : self.x;
    const y1 = (Number.isFinite(self._prevY) ? self._prevY : self.y) - 24;
    const x2 = self.x;
    const y2 = self.y - 24;
    for (const coin of ev.coins) {
      if (coin.taken) continue;
      const pt = coinRatioToPx(coin.rx, coin.ry, b);
      if (segmentDistance(
        pt.x / radii.x, pt.y / radii.y,
        x1 / radii.x, y1 / radii.y,
        x2 / radii.x, y2 / radii.y
      ) > 1) continue;
      coin.taken = true;
      ev.tally += 1;
      this.pops.push({
        id: `pop_${this._nextEntityId++}`,
        x: pt.x,
        y: pt.y - 8,
        ageMs: 0,
        durationMs: POP_DURATION_MS,
        visual: { type: 'emoji', text: '✨' }
      });
      if (this.onCoinPickup) {
        try { this.onCoinPickup(ev.tally, { x: pt.x, y: pt.y }); } catch (_e) { }
      }
    }
  }
}
