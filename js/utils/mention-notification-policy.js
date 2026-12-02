// 通知タブの点灯判定ポリシー。
// 「表示しない（実効 hide）」設定のミュート対象だけは点灯させず、
// 折りたたみ（collapse）やグレー表示（ミュート適用OFFの soft/dim）は点灯してよい、
// という仕様（2026-12-02 べったん指定）をここに集約する。

/**
 * evaluateMuteState の結果が「表示しない」状態かどうか。
 * 実効モードは呼び出し側で解決済みの前提:
 * - muteDisplayMode === 'hide'（設定が hide、または公開ミュートを隠す設定で collapse→hide に化けた場合）
 * - かつミュート適用ON（muteApply）のときだけ実際に非表示になる。
 * 折りたたみや、適用OFF時のグレー表示は false（=点灯してよい）。
 */
export function isMutedHiddenForNotification(muteState) {
  return !!(
    muteState &&
    muteState.isMuted &&
    muteState.muteApply &&
    muteState.muteDisplayMode === 'hide'
  );
}

/**
 * イベント単体の点灯可否。evaluate は (ev) => muteState を返す関数。
 * 判定に失敗した場合は「点灯してよい」側に倒す（通知の取りこぼし防止）。
 */
export function shouldLightForMentionEvent(ev, evaluate) {
  if (!ev || typeof evaluate !== 'function') return true;
  try {
    return !isMutedHiddenForNotification(evaluate(ev));
  } catch (_e) {
    return true;
  }
}

/**
 * イベント一覧から「点灯判定に使う最新イベント」を探す。
 * 実効 hide のミュート対象を除外し、残りの中で created_at が最大のものを返す。
 * 該当がなければ null。
 */
export function findLatestLightableMention(events, evaluate) {
  if (!Array.isArray(events) || typeof evaluate !== 'function') return null;
  let best = null;
  for (const ev of events) {
    if (!ev || !ev.created_at) continue;
    if (!shouldLightForMentionEvent(ev, evaluate)) continue;
    if (!best || ev.created_at > best.created_at) best = ev;
  }
  return best;
}
