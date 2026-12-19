// ============================================================================
// うろうろ突発コインイベント: 決定的スケジュール・コイン配置・アンカー計画
// ============================================================================
// 30分バケットのハッシュで開始有無と開始秒を決める（空・流れ星と同じ
// 決定的スケジュールの流儀）。全クライアントが同じ時刻に始まり、予兆は
// ない（予兆があると広い画面が構えられるため）。
//
// コインは個人別フィールド（v1）: 開始時点のステージ面積で枚数を確定し、
// 位置はステージ比（0〜1）で保持する。途中で広げても増えず、リサイズで
// 増減もしない。アンカーは外周に決定的に現れる（全員同じ時刻・同じ場所）。
//
// ここにある数字はすべて調整可能な試作値。頻度・密度・持続は
// 「頻度×密度×持続」がインフレの調整つまみになる。

/** スケジュールの単位（30分） */
export const COIN_EVENT_BUCKET_MS = 30 * 60 * 1000;
/** バケットごとに開始する確率の分母（1/32 → 期待値 1.5回/日） */
export const COIN_EVENT_BUCKET_DENOMINATOR = 32;
/** 持続時間の下限と幅（30〜45秒） */
export const COIN_EVENT_MIN_DURATION_MS = 30_000;
export const COIN_EVENT_DURATION_SPAN_MS = 15_000;
/** バケット先頭・末尾に残す余裕（イベントがバケットを跨がないように） */
const COIN_EVENT_BUCKET_MARGIN_SEC = 60;

/** コイン密度: 1枚あたりのステージ面積 px²（目安 12,000〜18,000 の中間） */
export const COIN_EVENT_DENSITY_PX2 = 15_000;
/** コイン枚数の上限（描画負荷の天井） */
export const COIN_EVENT_MAX_COINS = 240;

/** アンカー出現間隔（3〜4秒）と寿命（約2.5秒） */
export const COIN_ANCHOR_INTERVAL_MIN_MS = 3_000;
export const COIN_ANCHOR_INTERVAL_SPAN_MS = 1_000;
export const COIN_ANCHOR_LIFETIME_MS = 2_500;
/** 最初のアンカーまでの間隔（コインが見えてから少し置く） */
export const COIN_ANCHOR_FIRST_DELAY_MS = 900;

/** アンカー直線移動の速度（px/秒。画面比ではなく絶対速度） */
export const COIN_DASH_SPEED_PX_S = 260;
/** ダッシュ到着とみなす距離 */
export const COIN_DASH_ARRIVE_PX = 10;

/** バックグラウンド復帰など、ステップ間隔がこれを超えたら「離れていた」とみなす */
export const COIN_EVENT_GAP_MS = 3_000;
/** 離れている間に始まったイベントへ途中参加できる最小残り時間 */
export const COIN_EVENT_JOIN_LATE_MIN_REMAINING_MS = 10_000;

/** 文字列から安定した 32bit ハッシュを作る（FNV-1a。既存の流儀に合わせる） */
export function coinEventHash32(text) {
  let hash = 2166136261;
  const src = String(text || '');
  for (let i = 0; i < src.length; i++) {
    hash ^= src.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** 決定的な疑似乱数（mulberry32）。seed が同じなら誰の画面でも同じ列になる */
export function coinEventRng(seed) {
  let state = (Number(seed) || 0) >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * バケット（30分単位）のイベント予定。開始しないバケットは null。
 * @returns {{ eventId: string, bucket: number, startMs: number, durationMs: number, endMs: number } | null}
 */
export function coinEventForBucket(bucket) {
  const b = Math.floor(Number(bucket));
  if (!Number.isFinite(b) || b < 0) return null;
  const hash = coinEventHash32(`urouro-coin-event:${b}`);
  if (hash % COIN_EVENT_BUCKET_DENOMINATOR !== 0) return null;
  const bucketSec = COIN_EVENT_BUCKET_MS / 1000;
  const maxOffsetSec = bucketSec - COIN_EVENT_BUCKET_MARGIN_SEC * 2
    - (COIN_EVENT_MIN_DURATION_MS + COIN_EVENT_DURATION_SPAN_MS) / 1000;
  const offsetSec = COIN_EVENT_BUCKET_MARGIN_SEC + ((hash >>> 5) % Math.max(1, Math.floor(maxOffsetSec)));
  const durationMs = COIN_EVENT_MIN_DURATION_MS
    + ((hash >>> 11) % (COIN_EVENT_DURATION_SPAN_MS / 1000 + 1)) * 1000;
  const startMs = b * COIN_EVENT_BUCKET_MS + offsetSec * 1000;
  return {
    eventId: `coin-${b}`,
    bucket: b,
    startMs,
    durationMs,
    endMs: startMs + durationMs
  };
}

/** 指定時刻に開催中のイベント予定（なければ null） */
export function coinEventAt(nowMs) {
  const now = Number(nowMs);
  if (!Number.isFinite(now)) return null;
  const bucket = Math.floor(now / COIN_EVENT_BUCKET_MS);
  const schedule = coinEventForBucket(bucket);
  if (!schedule) return null;
  if (now < schedule.startMs || now >= schedule.endMs) return null;
  return schedule;
}

/** ステージ面積からコイン枚数を決める（開始時点で確定） */
export function coinCountForArea(width, height) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (w <= 0 || h <= 0) return 0;
  const count = Math.floor((w * h) / COIN_EVENT_DENSITY_PX2);
  return Math.min(COIN_EVENT_MAX_COINS, Math.max(0, count));
}

/**
 * コイン配置（ステージ比 0〜1）。ジッタ付き格子で偏りを抑えつつ、
 * イベントIDシードで決定的に決める。枚数が違う画面でも格子は比で引くため、
 * リサイズで増減しない。
 * @returns {{ rx: number, ry: number }[]}
 */
export function coinPositions(eventId, count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n === 0) return [];
  const rng = coinEventRng(coinEventHash32(`urouro-coin-pos:${eventId}`));
  const cols = Math.ceil(Math.sqrt(n));
  const rows = Math.ceil(n / cols);
  const positions = [];
  for (let i = 0; i < n; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    // セル中央寄りのジッタ（端に寄りすぎないよう 0.18〜0.82）
    const jx = 0.18 + rng() * 0.64;
    const jy = 0.18 + rng() * 0.64;
    positions.push({
      rx: (col + jx) / cols,
      ry: (row + jy) / rows
    });
  }
  return positions;
}

/**
 * アンカー計画。外周（ステージ比の辺）に 3〜4 秒間隔で現れ、約2.5秒で消える。
 * 時刻・場所ともイベントIDシードで決定的（全員同じアンカーを見る）。
 * @returns {{ id: string, spawnOffsetMs: number, expiresOffsetMs: number, rx: number, ry: number }[]}
 */
export function coinAnchorSchedule(eventId, durationMs) {
  const duration = Math.max(0, Number(durationMs) || 0);
  const rng = coinEventRng(coinEventHash32(`urouro-coin-anchor:${eventId}`));
  const anchors = [];
  let at = COIN_ANCHOR_FIRST_DELAY_MS;
  let index = 0;
  while (at + 600 <= duration) {
    const edge = Math.floor(rng() * 4); // 0:上 1:右 2:下 3:左
    const t = 0.06 + rng() * 0.88;
    const rx = edge === 1 ? 1 : edge === 3 ? 0 : t;
    const ry = edge === 2 ? 1 : edge === 0 ? 0 : t;
    anchors.push({
      id: `${eventId}:a${index}`,
      spawnOffsetMs: at,
      expiresOffsetMs: at + COIN_ANCHOR_LIFETIME_MS,
      rx,
      ry
    });
    index += 1;
    at += COIN_ANCHOR_INTERVAL_MIN_MS + Math.floor(rng() * COIN_ANCHOR_INTERVAL_SPAN_MS);
  }
  return anchors;
}

/** 点と線分の距離（拾い判定: 移動経路とコインの距離） */
export function segmentDistance(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq <= 0) return Math.hypot(px - x1, py - y1);
  let t = ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

/** ステージ比 → px（bounds はエンジンの getStageBounds 形） */
export function coinRatioToPx(rx, ry, bounds) {
  const x = bounds.minX + clampRatio(rx) * Math.max(1, bounds.maxX - bounds.minX);
  const y = bounds.minY + clampRatio(ry) * Math.max(1, bounds.maxY - bounds.minY);
  return { x, y };
}

function clampRatio(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return 0.5;
  return Math.max(0, Math.min(1, n));
}
