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
/**
 * シャワー（本番イベント・自由練習）のコイン枚数の下限。
 * 小さい画面でも総数で頭打ちになりすぎないようにする。
 */
export const COIN_EVENT_MIN_COINS = 24;
/**
 * 日替わり練習のコイン枚数（面積によらず全員同じ）。
 * 枚数順位を画面の大きさではなく腕比べにするための固定値。
 */
export const COIN_PRACTICE_COINS = 40;

/** アンカー出現間隔（3〜4秒）と寿命（約2.5秒） */
export const COIN_ANCHOR_INTERVAL_MIN_MS = 3_000;
export const COIN_ANCHOR_INTERVAL_SPAN_MS = 1_000;
export const COIN_ANCHOR_LIFETIME_MS = 2_500;
/** 最初のアンカーまでの間隔（コインが見えてから少し置く） */
export const COIN_ANCHOR_FIRST_DELAY_MS = 900;

/** アンカー直線移動の基準速度（px/秒。基準短辺のときの速度） */
export const COIN_DASH_SPEED_PX_S = 260;
/** ダッシュ速度の基準ステージ短辺（この短辺で基準速度になる） */
export const COIN_DASH_SPEED_REFERENCE_SHORT_SIDE = 520;

/**
 * ステージ短辺に連動したダッシュ速度（px/秒）。
 * 速度を短辺に比例させることで、ステージ比で測った到達時間が画面の
 * 大きさによらずほぼ一定になる。途中リサイズでステージを圧縮しても、
 * 距離が縮む分だけ速度も落ちるため、圧縮の得はない。
 * クランプはしない（クランプの外側では圧縮の得が残るため）。
 * 速すぎる場合の到着の行き過ぎは、エンジン側で1フレームの移動量を
 * 残り距離で抑えて防ぐ。
 */
export function coinDashSpeedPxS(stageShortSide) {
  const shortSide = Number(stageShortSide);
  if (!Number.isFinite(shortSide) || shortSide <= 0) return COIN_DASH_SPEED_PX_S;
  return COIN_DASH_SPEED_PX_S * (shortSide / COIN_DASH_SPEED_REFERENCE_SHORT_SIDE);
}

/**
 * 日替わり練習のダッシュ速度（px/秒）。
 * コイン配置と拾い範囲が軸ごとの相対座標なので、移動ベクトル方向についても
 * 相対空間での到達速度を基準（520px で 260px/秒＝0.5/秒）に揃える。
 */
export function coinPracticeDashSpeedPxS(boundsWidth, boundsHeight, dx = 0, dy = 0) {
  const bw = Number(boundsWidth);
  const bh = Number(boundsHeight);
  if (!Number.isFinite(bw) || !Number.isFinite(bh) || bw <= 0 || bh <= 0) {
    return COIN_DASH_SPEED_PX_S;
  }
  const dist = Math.hypot(Number(dx) || 0, Number(dy) || 0);
  const relDist = Math.hypot((Number(dx) || 0) / bw, (Number(dy) || 0) / bh);
  if (dist <= 0 || relDist <= 0) {
    return coinDashSpeedPxS(Math.min(bw, bh));
  }
  return (dist / relDist) * (COIN_DASH_SPEED_PX_S / COIN_DASH_SPEED_REFERENCE_SHORT_SIDE);
}

/** 日替わり練習の持続（30秒固定。枚数とダッシュ速度は本番と同じ条件） */
export const COIN_PRACTICE_DURATION_MS = 30_000;

const PRACTICE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/**
 * 日替わり練習のイベントID。JST日付キー（'YYYY-MM-DD'）から作る。
 * 同じ日なら全員同じID＝同じコイン配置・アンカー順序になる。
 * 不正な日付キーは null。
 */
export function coinPracticeEventId(dateKey) {
  const key = String(dateKey || '');
  if (!PRACTICE_DATE_PATTERN.test(key)) return null;
  return `practice-${key.replace(/-/g, '')}`;
}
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

/**
 * ステージ面積からコイン枚数を決める（開始時点で確定）。
 * シャワーと自由練習用。下限 COIN_EVENT_MIN_COINS が効く。
 * 日替わり練習は面積によらず COIN_PRACTICE_COINS 固定（エンジン側）。
 */
export function coinCountForArea(width, height) {
  const w = Number(width) || 0;
  const h = Number(height) || 0;
  if (w <= 0 || h <= 0) return 0;
  const count = Math.floor((w * h) / COIN_EVENT_DENSITY_PX2);
  return Math.min(COIN_EVENT_MAX_COINS, Math.max(COIN_EVENT_MIN_COINS, count));
}

/**
 * コイン配置（ステージ比 0〜1）。イベントIDシードで決定的な「配置列」を
 * 先に作り、枚数はその先頭から取る。だから枚数が違う画面でも小さい画面の
 * 配置は大きい画面の配置の先頭と一致し、大きい画面ほど同じ列から多く取る。
 *
 * 配置列は 16×16 格子のセルを、粗い区画の中心から細かい区画へ広げる順で
 * 並べる（区画の中心候補と回る順番はシードで決める）。先頭の数枚でも
 * ステージ全体に散り、枚数が増えるほど格子が埋まっていく。
 * @returns {{ rx: number, ry: number }[]}
 */
const COIN_POSITION_GRID = 16;

function coinPositionSequence(eventId) {
  const rng = coinEventRng(coinEventHash32(`urouro-coin-pos:${eventId}`));
  const cells = [];
  for (let row = 0; row < COIN_POSITION_GRID; row++) {
    for (let col = 0; col < COIN_POSITION_GRID; col++) {
      cells.push({
        col,
        row,
        // セル中央寄りのジッタ（端に寄りすぎないよう 0.18〜0.82）
        jx: 0.18 + rng() * 0.64,
        jy: 0.18 + rng() * 0.64
      });
    }
  }
  const cellAt = (col, row) => cells[row * COIN_POSITION_GRID + col];
  const emitted = new Set();
  const order = [];
  const emit = (cell) => {
    const key = cell.row * COIN_POSITION_GRID + cell.col;
    if (emitted.has(key)) return;
    emitted.add(key);
    order.push(cell);
  };
  const shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  // 区画を粗い順に回り、中心寄りのセルを1つずつ出す（階層ごとの幅優先）。
  // 次の階層は親区画ごとに1つずつ回して混ぜるので、途中の枚数でも
  // 特定の区画だけ先に埋まらない。回る順番はシードで混ぜる
  let level = [{ x0: 0, y0: 0, x1: COIN_POSITION_GRID, y1: COIN_POSITION_GRID }];
  while (level.length > 0) {
    const childGroups = [];
    for (const region of level) {
      const cxOptions = [...new Set([
        Math.floor((region.x0 + region.x1 - 1) / 2),
        Math.ceil((region.x0 + region.x1 - 1) / 2)
      ])];
      const cyOptions = [...new Set([
        Math.floor((region.y0 + region.y1 - 1) / 2),
        Math.ceil((region.y0 + region.y1 - 1) / 2)
      ])];
      const candidates = [];
      for (const cy of cyOptions) {
        for (const cx of cxOptions) {
          const cell = cellAt(cx, cy);
          if (!emitted.has(cell.row * COIN_POSITION_GRID + cell.col)) candidates.push(cell);
        }
      }
      if (candidates.length > 0) emit(candidates[Math.floor(rng() * candidates.length)]);
      const width = region.x1 - region.x0;
      const height = region.y1 - region.y0;
      if (width <= 1 && height <= 1) continue;
      const parts = [];
      if (width > 1 && height > 1) {
        const mx = region.x0 + Math.floor(width / 2);
        const my = region.y0 + Math.floor(height / 2);
        parts.push(
          { x0: region.x0, y0: region.y0, x1: mx, y1: my },
          { x0: mx, y0: region.y0, x1: region.x1, y1: my },
          { x0: region.x0, y0: my, x1: mx, y1: region.y1 },
          { x0: mx, y0: my, x1: region.x1, y1: region.y1 }
        );
      } else if (width > 1) {
        const mx = region.x0 + Math.floor(width / 2);
        parts.push(
          { x0: region.x0, y0: region.y0, x1: mx, y1: region.y1 },
          { x0: mx, y0: region.y0, x1: region.x1, y1: region.y1 }
        );
      } else {
        const my = region.y0 + Math.floor(height / 2);
        parts.push(
          { x0: region.x0, y0: region.y0, x1: region.x1, y1: my },
          { x0: region.x0, y0: my, x1: region.x1, y1: region.y1 }
        );
      }
      childGroups.push(shuffle(parts));
    }
    const nextLevel = [];
    const maxChildren = Math.max(0, ...childGroups.map(g => g.length));
    for (let i = 0; i < maxChildren; i++) {
      for (const group of childGroups) {
        if (group[i]) nextLevel.push(group[i]);
      }
    }
    level = nextLevel;
  }
  // 念のため、出し切れていないセルがあれば末尾に足す
  for (const cell of shuffle(cells.filter(c => !emitted.has(c.row * COIN_POSITION_GRID + c.col)))) {
    emit(cell);
  }
  return order.map(cell => ({
    rx: (cell.col + cell.jx) / COIN_POSITION_GRID,
    ry: (cell.row + cell.jy) / COIN_POSITION_GRID
  }));
}

export function coinPositions(eventId, count) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  if (n === 0) return [];
  return coinPositionSequence(eventId).slice(0, n);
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
    // 下辺のボタン周辺を除外する（下=アクション/ゲーム/履歴/投稿、左右=下の隅）。
    // アンカーを狙ってボタンを誤タップしないため。上辺はステージ上端が
    // ツールバーより十分下（padTop）なので除外不要。
    // 比率で決めるので決定的・全員同じ位置のまま。
    const range = edge === 0 ? [0.06, 0.94]
      : edge === 2 ? [0.28, 0.60]
        : [0.06, 0.80];
    const t = range[0] + rng() * (range[1] - range[0]);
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
