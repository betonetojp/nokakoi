// ============================================================================
// タイムライン診断: フィードごとの保持状態とページングカーソルを集計する。
// デバッグモーダルの JSON と情報ハブの表示から使う純粋関数群。
// 集計はモーダルを開いた時だけ走るため、通常時のオーバーヘッドはない。
// 「歯抜け」の切り分けでは、底 (oldestAt) とカーソル (perFilterUntil) が
// どの時刻を指しているかを画面から確認できることが要点になる。
// ============================================================================

function toIso(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) return null;
  try {
    return new Date(sec * 1000).toISOString();
  } catch (e) {
    return null;
  }
}

function tsOrNull(v) {
  return (typeof v === 'number' && Number.isFinite(v) && v > 0) ? v : null;
}

function summarizeFeed(feed) {
  const list = feed && Array.isArray(feed.list) ? feed.list : [];
  const kindBreakdown = {};
  let newestAt = null;
  let oldestAt = null;
  for (const ev of list) {
    if (!ev) continue;
    if (typeof ev.kind === 'number') {
      kindBreakdown[ev.kind] = (kindBreakdown[ev.kind] || 0) + 1;
    }
    const ts = tsOrNull(ev.created_at);
    if (ts != null) {
      if (newestAt == null || ts > newestAt) newestAt = ts;
      if (oldestAt == null || ts < oldestAt) oldestAt = ts;
    }
  }

  const perFilterUntil = Array.isArray(feed?.perFilterUntil)
    ? feed.perFilterUntil.map(ts => {
      const v = tsOrNull(ts);
      return v == null ? null : { until: v, untilIso: toIso(v) };
    })
    : null;

  const paginationUntil = tsOrNull(feed?.paginationUntil);
  const mergedPaginationUntil = tsOrNull(feed?.mergedPaginationUntil);

  return {
    count: list.length,
    mapSize: feed && feed.map && typeof feed.map.size === 'number' ? feed.map.size : null,
    kindBreakdown,
    newestAt,
    newestAtIso: toIso(newestAt),
    oldestAt,
    oldestAtIso: toIso(oldestAt),
    spanSec: (newestAt != null && oldestAt != null) ? (newestAt - oldestAt) : null,
    lastSeen: tsOrNull(feed?.lastSeen),
    perFilterUntil,
    paginationUntil,
    paginationUntilIso: toIso(paginationUntil),
    mergedPaginationUntil,
    mergedPaginationUntilIso: toIso(mergedPaginationUntil),
    followsCount: Array.isArray(feed?.follows) ? feed.follows.length : null
  };
}

/**
 * state.feeds 全体の診断スナップショットを返す。壊れた入力でも例外にしない。
 */
export function buildFeedDiagnostics(state) {
  const feeds = {};
  try {
    const src = state && state.feeds ? state.feeds : {};
    for (const feedId of Object.keys(src)) {
      try {
        feeds[feedId] = summarizeFeed(src[feedId]);
      } catch (e) { }
    }
  } catch (e) { }
  return {
    generatedAt: new Date().toISOString(),
    feeds
  };
}

function formatLocal(sec) {
  if (typeof sec !== 'number' || !Number.isFinite(sec) || sec <= 0) return '-';
  try {
    return new Date(sec * 1000).toLocaleString('ja-JP', {
      month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit'
    });
  } catch (e) {
    return '-';
  }
}

function formatSpan(spanSec) {
  if (typeof spanSec !== 'number' || spanSec < 0) return '-';
  if (spanSec < 3600) return Math.round(spanSec / 60) + '分';
  if (spanSec < 86400) return (spanSec / 3600).toFixed(1) + '時間';
  return (spanSec / 86400).toFixed(1) + '日';
}

/**
 * デバッグモーダル向けの人間可読テキスト。
 * 項目名（ヘッダ）を付け、フィードごとに何を表しているか分かる形にする。
 */
export function formatFeedDiagnostics(diag) {
  const feeds = diag && diag.feeds ? diag.feeds : {};
  const order = ['home', 'global', 'mentions', 'me'];
  const ids = Object.keys(feeds).sort((a, b) => {
    const ia = order.indexOf(a);
    const ib = order.indexOf(b);
    return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
  });
  const lines = [];
  for (const id of ids) {
    const f = feeds[id];
    if (!f) continue;
    const kinds = Object.entries(f.kindBreakdown || {})
      .sort((a, b) => b[1] - a[1])
      .map(([k, c]) => `kind ${k}×${c}`)
      .join(', ');
    const follows = f.followsCount != null ? `（フォロー ${f.followsCount}人）` : '';
    lines.push(`■ ${id}${follows}`);
    lines.push(`  保持件数: ${f.count}件${kinds ? `（${kinds}）` : ''}`);
    lines.push(`  保持範囲: ${formatLocal(f.oldestAt)} 〜 ${formatLocal(f.newestAt)}（${formatSpan(f.spanSec)}）`);
    let cursor = '-';
    if (Array.isArray(f.perFilterUntil) && f.perFilterUntil.length) {
      cursor = f.perFilterUntil.map(p => (p ? formatLocal(p.until) : '-')).join(', ');
    } else if (f.mergedPaginationUntil != null) {
      cursor = formatLocal(f.mergedPaginationUntil);
    } else if (f.paginationUntil != null) {
      cursor = formatLocal(f.paginationUntil);
    }
    lines.push(`  次回カーソル: ${cursor}`);
  }
  return lines.join('\n');
}
