import { insertEventSorted, findEventById, clearFeed } from '../../core/state.js';
import { playFamicomSfx } from '../../utils/famicom-sfx.js';
import { getReadRelays, subOnce, relayConnect, unsubscribeAll, cancelInactiveTabOneshots } from '../../core/relay.js';
import { EVENTS_MAX, EVENTS_INITIAL_LIMIT, EVENTS_FETCH_LIMIT, EVENTS_TIMEOUT } from '../../config/constants.js';
import { setupFeedFetcher, updatePerFilterUntil, abortAllFetchMore } from '../../features/timeline/feed-fetcher.js';
import { unsubscribeAllChannelFeeds } from '../channel/channel-feed.js';
import { scheduleCustomEmojiSubscription } from '../../features/emoji/custom-emoji-sub.js';
import { renderFeed, scheduleRender, userKind7Memory, feedLoadState } from '../../features/timeline/feed-renderer.js';
import { pickChannelRootId, prefetchChannelMetadata } from '../../features/channel/channel.js';
import { updateUserStatusDom, updateNameDom, loadProfile } from '../../features/profile/profile.js';
import {
  applyZapReceiptToZappedState,
  isIncomingZapReceiptFor,
  isOutgoingZapReceiptFor,
  validateZapReceipt,
  getCachedRecipientNostrPubkey,
  getZapReceiptRecipientPubkey,
  verifyZapReceiptNostrPubkey
} from '../../features/zap/zap.js';
import { applyReactionToButton } from '../../ui/renderer.js';
import { showFeedNotification, sanitizeNotificationBody, ensureNotificationPermission, shouldShowBrowserNotification, normalizeMentionNotificationMode, _notifiedEventIds } from '../../utils/notification.js';
import { t } from '../../utils/i18n.js';
import { getNip19, getSimplePool, getNostrTools } from '../../core/nostr-compat.js';
import { checkMentionBlink } from '../../ui/ui-setup.js';
import { setStatus } from '../../utils/utils.js';
import { shouldConnectOmochatOnBoot, shouldLoadOmochatHistory } from './omochat-lifecycle.js';
import { resetAutoMoreState } from './feed-more-policy.js';
import { createRelayProgressSession } from './relay-progress.js';
import {
  readMentionLastViewed,
  writeMentionLastViewed,
} from '../../utils/mention-last-viewed.js';
import {
  buildHomeLoadMoreFiltersForGlobalMerge as buildHomeLoadMoreFiltersForGlobalMergeImpl,
  getFeedBaseFilters as getFeedBaseFiltersImpl,
  buildHomeLoadMoreFilters as buildHomeLoadMoreFiltersImpl,
  buildOutgoingZapReceiptFilter
} from './feed-filters.js';
import { shouldDisplayGlobalEvent } from './lang-filter.js';
import { pickETagEventId, evaluateMuteState } from '../../ui/renderers/render-helpers.js';
import { shouldLightForMentionEvent } from '../../utils/mention-notification-policy.js';

// モジュール内の状態管理用変数
let state = null;
let settingsManager = null;
let settings = null;
let nip19 = null;

const SimplePoolProvider = function () {
  try {
    if (typeof getSimplePool === 'function') {
      try {
        const sp = getSimplePool();
        if (sp) return sp;
      } catch (e) { }
    }
  } catch (e) { }
  try {
    const NT = getNostrTools() || {};
    return NT.SimplePool || null;
  } catch (e) {
    return null;
  }
};

const _feedUiStateById = new Map();
let _feedGeneration = 0;
let _delayedBitchatTimer = null;
const _poolIds = new WeakMap();
let _nextPoolId = 1;

function poolIdentity(pool) {
  if (!pool || (typeof pool !== 'object' && typeof pool !== 'function')) return 0;
  if (!_poolIds.has(pool)) _poolIds.set(pool, _nextPoolId++);
  return _poolIds.get(pool);
}

function stableConfig(value) {
  if (Array.isArray(value)) return value.map(stableConfig).sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  if (value && typeof value === 'object') {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = stableConfig(value[key]);
    return out;
  }
  return value;
}

function feedConfigKey(config) {
  try { return JSON.stringify(stableConfig(config)); } catch (_e) { return ''; }
}

function sameFetcherConfig(fetcher, configKey) {
  return !!(fetcher && fetcher.__configKey === configKey);
}

function shouldMulticastToMentions(ev, pubkey) {
  if (!ev || !pubkey) return false;
  if (ev.kind !== 1 && ev.kind !== 6 && ev.kind !== 7 && ev.kind !== 16 && ev.kind !== 42 && ev.kind !== 1111 && ev.kind !== 9735) return false;
  const tags = Array.isArray(ev.tags) ? ev.tags : [];
  // kind:1111 (NIP-22) は親作者が P。9735 の P は送信者なので通知に使わない
  if (ev.kind === 1111) {
    return tags.some((t) => (t[0] === 'p' || t[0] === 'P') && t[1] === pubkey);
  }
  return tags.some((t) => t[0] === 'p' && t[1] === pubkey);
}

function markFetcherConfig(fetcher, configKey) {
  try { if (fetcher) fetcher.__configKey = configKey; } catch (_e) { }
  return fetcher;
}

// 外部から利用するために export する
export { _feedUiStateById };

/**
 * 既存 fetcher の hist / live を停止する（差し替え前に呼ぶ。live 増殖防止）
 */
function stopFetcherSlot(slotKey) {
  try {
    const prev = state && state[slotKey];
    if (prev) {
      try { if (typeof prev.stopHist === 'function') prev.stopHist(); } catch (e) { }
      try { if (typeof prev.stopLive === 'function') prev.stopLive(); } catch (e) { }
    }
  } catch (e) { }
  try { if (state) state[slotKey] = null; } catch (e) { }
}

/**
 * フィードマネージャーの初期化
 */
export function initFeedManager(appState, appSettingsManager) {
  state = appState;
  settingsManager = appSettingsManager;
  settings = appSettingsManager.settings;
  nip19 = getNip19();
}

/**
 * フィードのUI表示状態を保証して返す
 */
export function ensureFeedUiState(feedId) {
  if (!_feedUiStateById.has(feedId)) {
    _feedUiStateById.set(feedId, {
      selectedEventId: null,
      expandedMutedEventIds: new Set(),
      expandedCwEventIds: new Set()
    });
  }
  return _feedUiStateById.get(feedId);
}

/**
 * フィードイベントの展開（ミュート/Content Warningなど）状態をマークする
 */
export function markFeedEventExpanded(feedId, eventId, type, expanded) {
  try {
    if (!feedId || !eventId) return;
    const uiState = ensureFeedUiState(feedId);
    const setRef = type === 'cw' ? uiState.expandedCwEventIds : uiState.expandedMutedEventIds;
    if (expanded) setRef.add(eventId);
    else setRef.delete(eventId);
  } catch (e) { }
}

/**
 * UI状態を含んだ描画設定を取得する
 */
export function getRenderSettingsWithUiState(feedId) {
  const uiState = ensureFeedUiState(feedId);
  const currentSettings = (settingsManager && settingsManager.settings) || settings || {};
  return {
    ...currentSettings,
    __timelineUiState: uiState,
    __timelineMarkMutedExpanded: (eventId, expanded) => markFeedEventExpanded(feedId, eventId, 'muted', expanded),
    __timelineMarkCwExpanded: (eventId, expanded) => markFeedEventExpanded(feedId, eventId, 'cw', expanded)
  };
}

/**
 * 履歴バッファリング開始時のフック
 */
export function markFeedHistBufferStart(feedId) {
  try {
    if (!feedLoadState[feedId]) feedLoadState[feedId] = {};
    feedLoadState[feedId].histLoading = true;
    resetAutoMoreState(feedLoadState[feedId], Date.now(), false);
  } catch (e) { }
}

/**
 * 履歴バッファリング終了時のフック
 */
export function markFeedHistBufferEnd(feedId, actuallyLoaded = false) {
  try {
    if (!feedLoadState[feedId]) feedLoadState[feedId] = {};
    feedLoadState[feedId].histLoading = false;
    resetAutoMoreState(feedLoadState[feedId], Date.now(), true);
    if (actuallyLoaded) {
      feedLoadState[feedId].histLoaded = true;
    }
  } catch (e) { }
}

/**
 * フィードの履歴取得が完了しているか（通知パネルの取得ボタン表示判定等）
 */
export function isFeedHistLoaded(feedId) {
  return !!(feedLoadState[feedId] && feedLoadState[feedId].histLoaded === true);
}

/**
 * フルレンダリングを優先させるフラグを立てる
 */
export function markFeedPreferFullRender(feedId) {
  try {
    if (!feedLoadState[feedId]) feedLoadState[feedId] = {};
    feedLoadState[feedId].preferFullRender = true;
  } catch (e) { }
}

/**
 * フィードフェッチャー用履歴ロード関連のフック設定オブジェクトを返す
 */
export function feedFetcherHistHooks(generation = null) {
  return {
    generation: (typeof generation === 'number') ? generation : (state?._feedGeneration ?? null),
    onHistBufferStart: markFeedHistBufferStart,
    onHistBufferEnd: markFeedHistBufferEnd
  };
}

/**
 * グローバルフィード用リレーを解決する
 */
export function resolveGlobalRelays(settingsManager, stateRelays) {
  const mergeHome = settingsManager.get('globalMergeHome') === true;
  const globalRelay = settingsManager.get('globalRelay');
  if (mergeHome && Array.isArray(globalRelay) && globalRelay.length === 0) {
    return [];
  }
  if (!globalRelay || (Array.isArray(globalRelay) && globalRelay.length === 0)) {
    return getReadRelays(stateRelays) || [];
  }
  if (Array.isArray(globalRelay)) return globalRelay.slice();
  return [globalRelay];
}

/**
 * 認証済みホームの live 購読先リレーを解決する。
 * （リレー分断によるフォロイー投稿の受信漏れを防ぐため全Readリレーを対象とする）
 */
export function selectHomeLiveRelays(readRelays, _globalRelays = null) {
  return Array.from(new Set((Array.isArray(readRelays) ? readRelays : []).filter(Boolean)));
}

/**
 * グローバルマージが有効な場合のホーム追加取得用フィルターを構築する
 */
export function buildHomeLoadMoreFiltersForGlobalMerge(until) {
  return buildHomeLoadMoreFiltersForGlobalMergeImpl(state, until);
}

/**
 * フィードのデフォルトベースフィルターを構築して返す
 */
export function getFeedBaseFilters(feedId) {
  return getFeedBaseFiltersImpl(state, settingsManager, feedId);
}

/**
 * ホームタイムラインの追加取得用フィルターを構築する
 */
export function buildHomeLoadMoreFilters(until) {
  return buildHomeLoadMoreFiltersImpl(state, settingsManager, until);
}

/**
 * フィードリストを最大件数制限にトリミングする
 */
export function trimFeedToMax(feedId, maxCount = EVENTS_MAX) {
  const feed = state.feeds[feedId];
  const list = feed?.list;
  if (!Array.isArray(list) || list.length <= maxCount) return;
  const removed = list.splice(maxCount);
  for (const e of removed) feed.map.delete(e.id);
  delete feed.paginationUntil;
  delete feed.mergedPaginationUntil;
  if (feedLoadState[feedId]) {
    feedLoadState[feedId].autoFetchFailed = false;
    feedLoadState[feedId].noMoreEvents = false;
  }
  try {
    const baseFilters = getFeedBaseFilters(feedId);
    updatePerFilterUntil(state, feedId, baseFilters, feed.list);
  } catch (e) { }
}

/**
 * イベントがグローバルフィードにマージされる対象の kind か判定
 */
export function isGlobalMergeKind(ev) {
  const k = ev?.kind;
  return k === 1 || k === 6 || k === 1111;
}

/**
 * ホームのイベントをグローバルに複製する
 */
export function mirrorHomeEventToGlobal(ev) {
  if (settingsManager.get('globalMergeHome') !== true) return false;
  if (!ev?.id || !isGlobalMergeKind(ev)) return false;
  if (!shouldDisplayGlobalEvent(ev, state, settingsManager)) return false;
  const gfeed = state.feeds['global'];
  if (!gfeed?.map || gfeed.map.has(ev.id)) return false;
  insertEventSorted(state, 'global', ev);
  return true;
}

/**
 * マージ後のグローバルフィードを制限件数にトリミングする
 */
export function trimGlobalMergedToLimit(maxCount) {
  const gfeed = state.feeds['global'];
  if (!gfeed || !Array.isArray(gfeed.list) || gfeed.list.length <= maxCount) return;
  gfeed.list.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
  const keep = gfeed.list.slice(0, maxCount);
  const keepIds = new Set(keep.map(e => e && e.id));
  gfeed.list = keep;
  try {
    for (const id of Array.from(gfeed.map.keys())) {
      if (!keepIds.has(id)) gfeed.map.delete(id);
    }
  } catch (e) { }
}

/**
 * ホームの kind=1,6 由来データをグローバルに流し込む
 */
export function seedGlobalFromHomeKind16() {
  if (settingsManager.get('globalMergeHome') !== true) return false;
  const homeList = state.feeds['home']?.list || [];
  let added = false;
  for (const ev of homeList) {
    if (mirrorHomeEventToGlobal(ev)) added = true;
  }
  return added;
}

/**
 * マージ後のグローバルタイムラインを確定して描画スケジュールを走らせる
 */
export function finalizeMergedGlobalFeed(render = true, limit = EVENTS_INITIAL_LIMIT) {
  if (settingsManager.get('globalMergeHome') !== true) return;
  seedGlobalFromHomeKind16();
  trimGlobalMergedToLimit(limit);
  if (render) {
    markFeedPreferFullRender('global');
    scheduleRender('global');
  }
}

/**
 * 取得したイベントリストをグローバルフィードバッファへマージする
 */
export function mergeFetchedIntoGlobalList(moreBuffer, startListLength) {
  const gfeed = state.feeds['global'];
  if (!gfeed) return 0;
  const existing = Array.isArray(gfeed.list) ? gfeed.list.slice() : [];
  let existingIds = new Set();
  try {
    for (const k of gfeed.map.keys()) existingIds.add(k);
  } catch (e) {
    for (const e of existing) if (e?.id) existingIds.add(e.id);
  }
  for (const ev of moreBuffer.values()) {
    if (!ev?.id || !isGlobalMergeKind(ev) || existingIds.has(ev.id)) continue;
    if (!shouldDisplayGlobalEvent(ev, state, settingsManager)) continue;
    existing.push(ev);
    existingIds.add(ev.id);
  }
  existing.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
  const baseLen = Math.max(startListLength || 0, Array.isArray(gfeed.list) ? gfeed.list.length : 0);
  const keepCount = Math.min(baseLen + EVENTS_FETCH_LIMIT, EVENTS_MAX);
  const keep = existing.slice(0, keepCount);
  gfeed.list = keep.slice();
  const m = new Map();
  for (const ev of keep) {
    try { if (ev?.id) m.set(ev.id, ev); } catch (e) { }
  }
  gfeed.map = m;
  return gfeed.list.length;
}

/**
 * マージ有効時のグローバル追加ロード処理を実行
 */
export function runMergedGlobalLoadMore({ mergeUntil, startListLength, progressVisibleWhen = null }) {
  const generation = state?._feedGeneration;
  return new Promise((resolve) => {
    const gfeed = state.feeds['global'];
    if (!gfeed || mergeUntil == null) {
      resolve({ madeProgress: false });
      return;
    }
    const listBeforeLen = gfeed.list?.length || 0;
    const oldestBefore = getFeedOldestCreatedAt(gfeed.list);
    const globalRelays = resolveGlobalRelays(settingsManager, state.relays);
    const readRelays = getReadRelays(state.relays) || [];
    const moreProgress = (typeof progressVisibleWhen === 'function')
      ? createRelayProgressSession({
        feedId: 'global',
        // ホーム分フィルターが無い時は readRelays へ問い合わせないので出さない
        relays: Array.from(new Set([
          ...globalRelays,
          ...(buildHomeLoadMoreFiltersForGlobalMerge(mergeUntil).length ? readRelays : [])
        ])),
        visibleWhen: progressVisibleWhen
      })
      : null;
    const perRelayTimeout = Math.max(EVENTS_TIMEOUT, 10000);
    const moreBuffer = new Map();
    const perRelayUnsubs = new Set();
    let settled = false;
    let globalMinScannedTs = null;

    const cleanupAll = () => {
      try {
        for (const u of Array.from(perRelayUnsubs)) {
          try { if (typeof u === 'function') u(); } catch (e) { }
        }
        perRelayUnsubs.clear();
      } catch (e) { }
    };

    const finalize = () => {
      if (settled) return;
      settled = true;
      if (generation != null && state?._feedGeneration !== generation) {
        try { if (moreProgress) moreProgress.abort(); } catch (e) { }
        cleanupAll();
        resolve({ madeProgress: false, minScannedTs: null, appendedCount: 0 });
        return;
      }
      try { if (moreProgress) moreProgress.finish(); } catch (e) { }
      try { mergeFetchedIntoGlobalList(moreBuffer, startListLength); } catch (e) { }
      const listAfterLen = gfeed.list?.length || 0;
      const oldestAfter = getFeedOldestCreatedAt(gfeed.list);
      const madeProgress = listAfterLen > listBeforeLen || listAfterLen > startListLength || (
        oldestAfter != null && (oldestBefore == null || oldestAfter < oldestBefore)
      );
      if (madeProgress) {
        delete gfeed.mergedPaginationUntil;
      } else if (typeof globalMinScannedTs === 'number') {
        gfeed.mergedPaginationUntil = globalMinScannedTs - 1;
      }
      cleanupAll();
      resolve({
        madeProgress,
        minScannedTs: globalMinScannedTs,
        appendedCount: Math.max(0, listAfterLen - listBeforeLen)
      });
    };

    let currentMergeUntil = mergeUntil;
    let round = 0;
    const isLangFilterActive = settingsManager.get('globalLangFilterEnabled') === true;
    const maxRounds = isLangFilterActive ? 5 : 1;

    const runRound = () => {
      if (settled) {
        finalize();
        return;
      }
      round += 1;
      if (round > 1) {
        try { if (moreProgress) moreProgress.roundStart(); } catch (e) { }
      }
      let roundRawCount = 0;
      let roundMinScannedTs = null;
      const roundRawMap = new Map();

      const homeFilters = buildHomeLoadMoreFiltersForGlobalMerge(currentMergeUntil);
      const relayToFilters = new Map();
      if (globalRelays.length > 0) {
        globalRelays.forEach((relay) => {
          if (!relayToFilters.has(relay)) relayToFilters.set(relay, []);
          relayToFilters.get(relay).push({ kinds: [1, 6, 1111], limit: EVENTS_FETCH_LIMIT, until: currentMergeUntil });
        });
      }
      if (homeFilters.length > 0 && readRelays.length > 0) {
        readRelays.forEach((relay) => {
          if (!relayToFilters.has(relay)) relayToFilters.set(relay, []);
          const arr = relayToFilters.get(relay);
          homeFilters.forEach((filter) => arr.push(filter));
        });
      }
      if (relayToFilters.size === 0) {
        finalize();
        return;
      }

      let finishedSubs = 0;
      const expected = relayToFilters.size;
      let roundTimer = null;

      const checkRoundDone = () => {
        if (settled) return;
        if (roundTimer) { clearTimeout(roundTimer); roundTimer = null; }
        cleanupAll();

        const rawEvents = Array.from(roundRawMap.values());
        roundRawCount = rawEvents.length;

        // ページは limit 件だけ使う。同秒の残りは次の until を境界秒のままにして再取得し、既出 id は足さない。
        rawEvents.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
        const topBatch = rawEvents.slice(0, EVENTS_FETCH_LIMIT);

        if (topBatch.length > 0) {
          const lastEv = topBatch[topBatch.length - 1];
          if (typeof lastEv.created_at === 'number') {
            roundMinScannedTs = lastEv.created_at;
          }
        }

        for (const ev of topBatch) {
          if (ev?.id) moreBuffer.set(ev.id, ev);
        }

        if (roundMinScannedTs != null) {
          globalMinScannedTs = (globalMinScannedTs == null)
            ? roundMinScannedTs
            : Math.min(globalMinScannedTs, roundMinScannedTs);
        }

        // フィルタ通過イベントがあるかチェック
        let acceptedCount = 0;
        for (const ev of moreBuffer.values()) {
          if (ev && shouldDisplayGlobalEvent(ev, state, settingsManager)) acceptedCount += 1;
        }

        if (acceptedCount > 0 || roundRawCount === 0 || round >= maxRounds || roundMinScannedTs == null) {
          finalize();
        } else {
          currentMergeUntil = roundMinScannedTs - 1;
          runRound();
        }
      };

      for (const [relay, filtersList] of relayToFilters.entries()) {
        try {
          const key = (round === 1) ? ('merged_global_more_' + relay) : ('merged_global_more_' + relay + '_' + round);
          const unsub = subOnce(state, key, filtersList, (ev, r, done, meta) => {
            if (meta && meta.error) {
              try { if (moreProgress) moreProgress.error(relay, meta.reason); } catch (e) { }
              return;
            }
            if (ev?.id && isGlobalMergeKind(ev)) {
              roundRawMap.set(ev.id, ev);
              try { if (moreProgress) moreProgress.event(relay); } catch (e) { }
            }
            if (done) {
              try { if (moreProgress) moreProgress.done(relay); } catch (e) { }
              finishedSubs += 1;
              if (finishedSubs >= expected) checkRoundDone();
            }
          }, [relay]);
          if (typeof unsub === 'function') perRelayUnsubs.add(unsub);
        } catch (e) {
          try { if (moreProgress) moreProgress.error(relay); } catch (ee) { }
          finishedSubs += 1;
          if (finishedSubs >= expected) checkRoundDone();
        }
      }

      roundTimer = setTimeout(() => {
        checkRoundDone();
      }, perRelayTimeout);
    };

    runRound();
  });
}

/**
 * フィード内の最も古い created_at タイムスタンプを取得する
 */
export function getFeedOldestCreatedAt(list, kindFilter = null) {
  const src = Array.isArray(list) ? list : [];
  for (let i = src.length - 1; i >= 0; i--) {
    const ev = src[i];
    if (!ev?.created_at) continue;
    if (kindFilter && !kindFilter(ev)) continue;
    return ev.created_at;
  }
  return null;
}

/**
 * 補助関数: 点滅ステータスのセットアップ（main.js からインポートされた UI 関数へのブリッジ）
 */
function setMentionBlink(active) {
  try {
    if (typeof window !== 'undefined' && typeof window.__setMentionBlink === 'function') {
      window.__setMentionBlink(active);
    }
  } catch (e) { }
}

/**
 * 既読位置の kind:30078 同期公開を予約する（notification-sync は動的 import で循環回避）
 */
function scheduleMentionSyncPublish(value) {
  try {
    import('../notifications/notification-sync.js')
      .then(m => {
        if (m && typeof m.scheduleMentionLastViewedPublish === 'function') {
          m.scheduleMentionLastViewedPublish(state, value);
        }
      })
      .catch(() => { });
  } catch (e) { }
}

/**
 * リレー上の既読位置（kind:30078）を取り込んで、進んだら点灯判定をやり直す
 */
function syncMentionLastViewedFromRelay() {
  try {
    const pubkey = localStorage.getItem('pubkey');
    if (!pubkey) return;
    import('../notifications/notification-sync.js')
      .then(m => {
        if (m && typeof m.syncMentionLastViewedFromRelay === 'function') {
          return m.syncMentionLastViewedFromRelay(state, pubkey);
        }
        return false;
      })
      .then(changed => {
        if (changed) {
          try { checkMentionBlink(); } catch (e) { }
        }
      })
      .catch(() => { });
  } catch (e) { }
}

/**
 * フィードにイベントを追加する
 */
export function addToFeed(feedId, ev, keepLatestCount = null, _relay = null) {
  if (ev != null) {
    // kind:30315（User Status）の処理
    if (ev.kind === 30315) {
      if (typeof updateUserStatusDom === 'function') {
        const dTag = Array.isArray(ev.tags) ? ev.tags.find(t => t[0] === 'd') : null;
        if (dTag && dTag[1] === 'music') {
          const evCreatedAt = Number(ev.created_at) || 0;
          const evId = typeof ev.id === 'string' ? ev.id : '';
          const prevStatus = state.userStatuses && typeof state.userStatuses.get === 'function'
            ? state.userStatuses.get(ev.pubkey)
            : null;
          if (prevStatus && prevStatus.timestamp != null) {
            const prevTs = Number(prevStatus.timestamp) || 0;
            if (evCreatedAt < prevTs) return;
            if (evCreatedAt === prevTs && prevStatus.eventId && evId && evId >= prevStatus.eventId) return;
          }

          let content = (ev.content || '').trim();
          const expTag = ev.tags.find(t => t[0] === 'expiration');
          if (expTag && expTag[1]) {
            const exp = parseInt(expTag[1], 10);
            if (!isNaN(exp) && Date.now() / 1000 > exp) {
              content = null;
            }
          }
          if (content) {
            state.userStatuses.set(ev.pubkey, {
              content: content,
              loaded: true,
              loading: false,
              timestamp: evCreatedAt,
              eventId: evId,
              fetchedAt: Date.now()
            });
          } else {
            state.userStatuses.set(ev.pubkey, {
              content: null,
              loaded: true,
              loading: false,
              timestamp: evCreatedAt,
              eventId: evId,
              fetchedAt: Date.now()
            });
          }
          updateUserStatusDom(state, ev.pubkey);
        }
      }
      return;
    }

    if (ev.kind === 9735) {
      if (Array.isArray(ev.tags) && typeof validateZapReceipt === 'function') {
        const cached = (typeof getCachedRecipientNostrPubkey === 'function' && typeof getZapReceiptRecipientPubkey === 'function')
          ? getCachedRecipientNostrPubkey(getZapReceiptRecipientPubkey(ev))
          : null;
        const check = validateZapReceipt(ev, {
          expectedNostrPubkey: (cached && cached.nostrPubkey) || '',
          expectedLnurl: (cached && cached.lnurl) || ''
        });
        if (!check || !check.valid) return;
      }
      try { applyZapReceiptToZappedState(state, ev); } catch (e) { }
      let myPub = '';
      try { myPub = localStorage.getItem('pubkey') || ''; } catch (e) { }
      const isIncoming = isIncomingZapReceiptFor(ev, myPub);
      const isOutgoing = isOutgoingZapReceiptFor(ev, myPub);

      if (feedId === 'mentions') {
        if (!isIncoming) return;
      } else if (feedId === 'me') {
        if (!isOutgoing) return;
      } else if (feedId === 'home') {
        if (!isIncoming && !isOutgoing) return;
      } else {
        return;
      }

      if (Array.isArray(ev.tags) && typeof verifyZapReceiptNostrPubkey === 'function') {
        Promise.resolve(verifyZapReceiptNostrPubkey(state, ev)).then((res) => {
          if (!res || res.status !== 'invalid') return;
          const targetFeed = state && state.feeds && state.feeds[feedId];
          if (!targetFeed || !ev.id) return;
          let removed = false;
          if (targetFeed.map && typeof targetFeed.map.delete === 'function') {
            removed = targetFeed.map.delete(ev.id) || removed;
          }
          if (Array.isArray(targetFeed.list)) {
            const nextList = targetFeed.list.filter(item => item && item.id !== ev.id);
            if (nextList.length !== targetFeed.list.length) {
              targetFeed.list = nextList;
              removed = true;
            }
          }
          if (removed) {
            scheduleRender(feedId);
          }
        }).catch(() => { });
      }
    }

    if (feedId === 'global') {
      if (!shouldDisplayGlobalEvent(ev, state, settingsManager)) {
        return;
      }
    }

    const feed = state.feeds[feedId];
    const wasEmpty = Array.isArray(feed?.list) && feed.list.length === 0;
    const histLoading = feedLoadState[feedId]?.histLoading === true;
    const listBeforeLen = feed.list?.length || 0;
    const bottomBefore = listBeforeLen > 0 ? feed.list[listBeforeLen - 1] : null;
    
    if (histLoading) {
      insertEventSorted(state, feedId, ev);
    } else {
      if (feed && ev.id && !feed.map.has(ev.id)) {
        const nowSec = Math.floor(Date.now() / 1000);
        const evTs = ev.created_at || 0;
        // 2010年以降(1262304000)の有効なタイムスタンプの場合のみ過去ログ判定を行う (テスト等の小さな値は新着扱い)
        const isPastEvent = evTs > 1262304000 && evTs < (nowSec - 600);

        const headTs = feed.list[0]?.created_at || 0;
        if (feed.list.length === 0 || evTs >= headTs) {
          // 最新（未来日付含む）、またはフィードが空の場合のみ先頭に追加
          feed.map.set(ev.id, ev);
          feed.list.unshift(ev);
          if (ev.created_at && ev.created_at > (feed.lastSeen || 0)) {
            feed.lastSeen = ev.created_at;
          }
        } else if (!isPastEvent) {
          // 先頭より古いリアルタイム受信（遅延到着・自分の古いリアクション等）は
          // 到着順で先頭に積まず、時系列の位置に差し込む
          insertEventSorted(state, feedId, ev);
        } else {
          // 10分以上前の過去イベント (遅延到着した過去ログなど):
          // 表示中の最古イベントより新しい場合のみ時系列の途中に挿入
          const bottomTs = feed.list[feed.list.length - 1]?.created_at || 0;
          if (evTs >= bottomTs) {
            insertEventSorted(state, feedId, ev);
          }
          // 表示中の最古イベントよりさらに古い過去イベントは画面に追加しない (Zap済み状態の反映等のみ)
        }

        // 通知の着信音（mentions に新規で届いた分だけ。自分の投稿・リアクションも含む =
        // 通知タブに出るものは鳴らす。このブロック自体が hist 読込中は通らず、
        // 過去イベントも isPastEvent で除かれる）
        if (feedId === 'mentions' && !isPastEvent) {
          if (ev.kind === 9735) {
            playFamicomSfx('zap');
          } else if (ev.kind === 1 || ev.kind === 6 || ev.kind === 7 || ev.kind === 16 || ev.kind === 42 || ev.kind === 1111) {
            playFamicomSfx('notify');
          }
        }
      }
    }
    
    if (ev.kind === 42) {
      try {
        const channelRootId = pickChannelRootId(ev);
        if (channelRootId) prefetchChannelMetadata(state, channelRootId);
      } catch (e) { }
    }
    
    const listAfterLen = feed.list?.length || 0;
    if (listAfterLen > listBeforeLen && !histLoading) {
      const idx = feed.list.findIndex(e => e?.id === ev.id);
      const ts = ev.created_at || 0;
      const bottomTs = bottomBefore?.created_at || 0;
      const isPrepend = idx === 0;
      const isAppend = idx === listAfterLen - 1 && ts <= bottomTs;
      if (!isPrepend && !isAppend) markFeedPreferFullRender(feedId);
    }

    // 自分が送信したリアクション（kind=7）の即時適用処理
    try {
      if (ev && ev.kind === 7) {
        const myPub = localStorage.getItem('pubkey');
        if (myPub && ev.pubkey === myPub) {
          const targetId = pickETagEventId(ev);
          if (targetId) {
            const reactionEmojiTags = (ev.tags || []).filter(t => Array.isArray(t) && t[0] === 'emoji' && t.length >= 3);
            const storedReaction = reactionEmojiTags.length ? { content: ev.content || '', emojiTags: reactionEmojiTags } : (ev.content || '');
            try { settingsManager.saveUserReaction(targetId, storedReaction); } catch (e) { }
            try {
              userKind7Memory.set(targetId, {
                content: ev.content || '',
                emojiTags: reactionEmojiTags
              });
            } catch (e) { }
            try {
              const btn = document.querySelector('.event[data-event-id="' + targetId + '"] .btn-react');
              if (btn) {
                try {
                  const targetEv = findEventById(state, targetId) || null;
                  const emojiTags = reactionEmojiTags.length ? reactionEmojiTags : ((targetEv && targetEv.tags) ? targetEv.tags : []);
                  try { applyReactionToButton(btn, storedReaction, emojiTags); } catch (e) {
                    if (ev.content === '+') btn.textContent = '★';
                    else btn.textContent = ev.content || '';
                  }
                  btn.dataset.reacted = 'true';
                } catch (e) { }
              }
            } catch (e) { }
          }
        }
      }
    } catch (e) { }

    if (!histLoading && wasEmpty && feed.list.length === 1) {
      renderFeed(feedId);
    }

    // mentions フィード宛て新着通知/点滅処理
    if (feedId === 'mentions') {
      try {
        if (typeof window !== 'undefined' && window.__mentionsInitialLoading) {
          // 初期ロード時は処理スキップ
        } else {
          const { at: lastViewed, id: lastViewedId } = readMentionLastViewed();
          let activeTab = null;
          try {
            const activeTabEl = document.querySelector('.tab.active');
            activeTab = activeTabEl && activeTabEl.dataset ? activeTabEl.dataset.tab : null;
          } catch (e) { }

          if (activeTab === 'mentions') {
            try {
              const created = ev && ev.created_at ? ev.created_at : Math.floor(Date.now() / 1000);
              const id = ev && ev.id ? ev.id : '';
              writeMentionLastViewed({ at: created, id });
              scheduleMentionSyncPublish({ at: created, id });
              setMentionBlink(false);
            } catch (e) { }
          } else {
            if (ev && ev.created_at) {
              // 表示しない（実効 hide）設定のミュート対象は点灯もブラウザ通知もしない。
              // 折りたたみ・グレー表示のミュート対象は従来どおり点灯する。
              const mutedHidden = !shouldLightForMentionEvent(ev, (target) =>
                evaluateMuteState(state, target.pubkey, target.content || '', null, target));
              if (mutedHidden) {
                // 点灯させない。既読位置も進めない（後ろの非ミュート未読を取りこぼさないため）
              } else if (lastViewedId && ev.id && ev.id === lastViewedId) {
                // 重複処理回避
              } else if (ev.created_at > lastViewed) {
                setMentionBlink(true);
                try {
                  const notifMode = normalizeMentionNotificationMode(
                    settingsManager && settingsManager.get('mentionNotificationMode')
                  );
                  if (notifMode === 'background') {
                    (async () => {
                      try {
                        if (!shouldShowBrowserNotification(notifMode)) return;
                        const permOk = await ensureNotificationPermission();
                        if (!permOk) return;
                        if (ev && ev.id && _notifiedEventIds.has(ev.id)) return;
                        let authorLabel = '';
                        try {
                          if (ev && ev.pubkey && state && state.profiles && state.profiles.get(ev.pubkey)) {
                            const p = state.profiles.get(ev.pubkey) || {};
                            authorLabel = (p.display_name || p.name || '');
                          }
                        } catch (e) { }
                        if (!authorLabel && ev && ev.pubkey && typeof nip19 === 'object' && typeof nip19.npubEncode === 'function') {
                          try { const np = nip19.npubEncode(ev.pubkey); authorLabel = np && np.length > 0 ? (np.length > 12 ? np.slice(0,12) + '…' : np) : ev.pubkey.slice(0,8); } catch (e) { authorLabel = ev.pubkey.slice(0,8); }
                        }
                        const title = authorLabel
                          ? t('notification.new_from', { name: authorLabel })
                          : t('notification.new_title');
                        const body = sanitizeNotificationBody(ev && ev.content ? ev.content : t('notification.new_item'));
                        showFeedNotification(title, { body, icon: 'icon/nokakoi-192.png' }, ev && ev.id ? ev.id : null, 'mentions', notifMode);
                      } catch (e) {
                        console.warn('[Feed] 通知の表示に失敗', e);
                      }
                    })();
                  }
                } catch (e) { }
              }
            }
          }
        }
      } catch (e) { }
    }
  }
  
  const list = state.feeds && state.feeds[feedId] && state.feeds[feedId].list;
  if (keepLatestCount && Array.isArray(list) && list.length > keepLatestCount) {
    const keep = list.slice(0, keepLatestCount);
    const keepIds = new Set(keep.map(e => e.id));
    state.feeds[feedId].list = keep;
    for (const id of Array.from(state.feeds[feedId].map.keys())) {
      if (!keepIds.has(id)) state.feeds[feedId].map.delete(id);
    }
  }
  
  // 非アクティブなタブ（且つ bitchat 以外）への追加の場合、トリム上限を EVENTS_FETCH_LIMIT に制限する
  try {
    let isActive = false;
    if (typeof document !== 'undefined') {
      const activeTabEl = document.querySelector('.tab.active');
      const activeTab = activeTabEl && activeTabEl.dataset ? activeTabEl.dataset.tab : 'home';
      isActive = feedId === activeTab;
    } else {
      isActive = true;
    }
    if (!isActive && feedId !== 'bitchat') {
      trimFeedToMax(feedId, EVENTS_FETCH_LIMIT);
    } else {
      trimFeedToMax(feedId);
    }
  } catch (e) {
    trimFeedToMax(feedId);
  }
  
  if (!feedLoadState[feedId]?.histLoading) scheduleRender(feedId);
  
  if (feedId === 'home' && settingsManager.get('globalMergeHome') === true && ev != null && isGlobalMergeKind(ev)) {
    const gfeed = state.feeds['global'];
    const gBeforeLen = gfeed?.list?.length || 0;
    const gTopBefore = gfeed?.list?.[0] || null;
    const gBottomBefore = gBeforeLen > 0 ? gfeed.list[gBeforeLen - 1] : null;
    if (mirrorHomeEventToGlobal(ev) && !feedLoadState['global']?.histLoading) {
      const gAfterLen = gfeed?.list?.length || 0;
      if (gAfterLen > gBeforeLen) {
        const gIdx = gfeed.list.findIndex(e => e?.id === ev.id);
        const ts = ev.created_at || 0;
        const isPrepend = gIdx === 0 && (gBeforeLen === 0 || ts >= (gTopBefore?.created_at || 0));
        const isAppend = gIdx === gAfterLen - 1 && ts <= (gBottomBefore?.created_at || 0);
        if (!isPrepend && !isAppend) markFeedPreferFullRender('global');
      }
      try {
        let isGlobalActive = true;
        if (typeof document !== 'undefined') {
          const activeTabEl = document.querySelector('.tab.active');
          const activeTab = activeTabEl && activeTabEl.dataset ? activeTabEl.dataset.tab : 'home';
          isGlobalActive = activeTab === 'global';
        }
        trimFeedToMax('global', isGlobalActive ? EVENTS_MAX : EVENTS_FETCH_LIMIT);
      } catch (e) {
        trimFeedToMax('global');
      }
      scheduleRender('global');
    }
  }
}

/**
 * グローバルフィードのセットアップ
 */
export function setupGlobalFeed() {
  const relays = resolveGlobalRelays(settingsManager, state.relays);
  const mergeHome = settingsManager.get('globalMergeHome') === true;

  if (mergeHome && !state._homeFetcher && !state._homeFetcherPending && localStorage.getItem('pubkey')) {
    console.log('[FeedManager] globalMergeHome が有効ですがホームフィードがセットアップされていません。ホームフィードをセットアップ中...');
    try { setupSingleFeed('home'); } catch (e) { console.warn('[FeedManager] マージ用ホームフィードの自動セットアップに失敗しました:', e); }
  }

  if (!relays || relays.length === 0) {
    if (!mergeHome) {
      console.warn('[警告] グローバルフィード用リレーがありません');
    } else {
      try {
        if (!state.feeds['global']) state.feeds['global'] = { list: [], map: new Map() };
        delete state.feeds['global'].mergedPaginationUntil;
        finalizeMergedGlobalFeed(true);
      } catch (e) { }
    }
    return;
  }
  try {
    if (!state.feeds['global']) state.feeds['global'] = { list: [], map: new Map() };
    if (mergeHome) delete state.feeds['global'].mergedPaginationUntil;
        const activeTabEl = document.querySelector('.tab.active');
    const activeTab = activeTabEl && activeTabEl.dataset ? activeTabEl.dataset.tab : 'home';
    const isActive = activeTab === 'global';
    const histFilters = isActive ? [{ kinds: [1, 6, 1111], limit: EVENTS_INITIAL_LIMIT }] : [];
    const since = Math.floor(Date.now() / 1000);
    const liveFilters = [
      { kinds: [1, 6, 1111], since }
    ];
    try {
      if (settingsManager.get('showMusicStatus') !== false) {
        liveFilters.push({ kinds: [30315], '#d': ['music'], since });
      }
    } catch (e) { }
    const configKey = feedConfigKey({
      feedId: 'global',
      relays,
      histEnabled: isActive,
      mergeHome,
      showMusicStatus: settingsManager.get('showMusicStatus') !== false,
      globalLangFilterEnabled: settingsManager.get('globalLangFilterEnabled'),
      globalLangFilterSelected: settingsManager.get('globalLangFilterSelected')
    });
    if (sameFetcherConfig(state._globalFetcher, configKey)) return state._globalFetcher;
        stopFetcherSlot('_globalFetcher');
    const fetcher = markFetcherConfig(setupFeedFetcher({
      state,
      feedId: 'global',
      histFilters,
      liveFilters,
      relays: relays,
      addToFeed,
      acceptHistEvent: (ev) => shouldDisplayGlobalEvent(ev, state, settingsManager),
      scheduleRender,
      eventsFetchLimit: EVENTS_INITIAL_LIMIT,
      eventsTimeout: Math.max(EVENTS_TIMEOUT, 3000),
      eventsKeepLimit: EVENTS_INITIAL_LIMIT,
      histKeepLimit: EVENTS_INITIAL_LIMIT,
      ...feedFetcherHistHooks(),
      onHistFinalize: mergeHome ? () => {
        try { finalizeMergedGlobalFeed(true); } catch (e) { }
      } : null
    }), configKey);
    try { state._globalFetcher = fetcher; } catch (e) { }
    return fetcher;
  } catch (e) {
    console.warn('[Main] setupGlobalFeed に失敗したため元の挙動へフォールバック', e);
  }
}

/**
 * ユーザー設定の omochat リレーを返す
 */
export function getOmochatRelays() {
  const isAuto = settingsManager.get('omochatAutoRelays') !== false;
  if (isAuto) {
    const computed = settingsManager.get('omochatComputedRelays');
    const extra = settingsManager.get('omochatExtraRelays');
    const base = Array.isArray(computed) ? computed : [];
    const plus = Array.isArray(extra) ? extra : [];
    const combined = Array.from(new Set([...base, ...plus].map(r => (r || '').trim()).filter(Boolean)));
    if (combined.length > 0) {
      return combined;
    }
  }
  const saved = settingsManager.get('omochatRelays');
  const DEFAULT_OMOCHAT_RELAYS = ['wss://relay.yabu.me']; // デフォルトフォールバック
  return Array.isArray(saved) && saved.length > 0 ? saved.slice() : DEFAULT_OMOCHAT_RELAYS.slice();
}

/**
 * Bitchat (Omochat) フィードを live-only または履歴付きでセットアップする
 */
export function setupBitchatFeed({ mode: requestedMode } = {}) {
  if (!shouldConnectOmochatOnBoot(settingsManager)) {
    stopFetcherSlot('_bitchatFetcher');
    return null;
  }

  const mode = requestedMode === 'full' || requestedMode === 'live-only'
    ? requestedMode
    : (shouldLoadOmochatHistory(settingsManager) ? 'full' : 'live-only');
  if (!state.feeds['bitchat']) state.feeds['bitchat'] = { list: [], map: new Map() };
  const relays = getOmochatRelays();
  const geohash = settingsManager.get('omochatGeohash') || 'xn';
  const subordinate = settingsManager.get('omochatSubordinate') === true;
  const includeHomeOmochat = settingsManager.get('showHomeOmochat') === true;
  const configKey = feedConfigKey({
    feedId: 'bitchat',
    mode,
    relays,
    geohash,
    subordinate,
    includeHomeOmochat
  });
  if (sameFetcherConfig(state._bitchatFetcher, configKey)) {
    try { scheduleRender('bitchat'); } catch (e) { }
    return state._bitchatFetcher;
  }

  try {
        const fiveMinAgo = Math.floor(Date.now() / 1000) - (5 * 60);
    const histFilters = mode === 'full'
      ? [{ kinds: [20000], limit: EVENTS_INITIAL_LIMIT, since: fiveMinAgo }]
      : [];
    const since = Math.floor(Date.now() / 1000);
    const liveFilters = [{ kinds: [20000], since }];

    const matchesGeohash = (ev) => {
      if (!ev || ev.kind !== 20000) return false;
      if (ev.created_at && ev.created_at < fiveMinAgo) return false;
      const gTag = ev.tags && ev.tags.find(t => t[0] === 'g');
      const gVal = gTag ? gTag[1] : '';
      if (!gVal) return false;
      if (subordinate) {
        return gVal.startsWith(geohash);
      } else {
        return gVal === geohash;
      }
    };

    const feedAdder = (fid, ev, limit, r) => {
      try {
        if (matchesGeohash(ev)) addToFeed(fid, ev, limit, r);
      } catch (e) { }
      try {
        if (includeHomeOmochat && ev && ev.pubkey) {
          const followSet = state.feeds['home'] && state.feeds['home'].followSet;
          if (followSet && followSet.has(ev.pubkey)) {
            addToFeed('home', ev, null, r);
          }
        }
      } catch (e) { }
    };

    stopFetcherSlot('_bitchatFetcher');
    const fetcher = markFetcherConfig(setupFeedFetcher({
      state,
      feedId: 'bitchat',
      histFilters,
      liveFilters,
      relays,
      addToFeed: feedAdder,
      scheduleRender,
      eventsFetchLimit: EVENTS_INITIAL_LIMIT,
      eventsTimeout: Math.max(EVENTS_TIMEOUT, 3000),
      histKeepLimit: EVENTS_MAX,
      acceptHistEvent: matchesGeohash,
      ...feedFetcherHistHooks()
    }), configKey);
    try { state._bitchatFetcher = fetcher; } catch (e) { }
    return fetcher;
  } catch (e) {
    console.warn('[Main] setupBitchatFeed に失敗', e);
  }
}

/**
 * 認証情報に基づくフォローフィードなどのセットアップ
 */
let _followWatch = null;

function parseFollowTags(ev) {
  const follows = [];
  const petnames = [];
  const tags = ev && ev.tags ? ev.tags : [];
  for (const tag of tags) {
    try {
      if (!tag || tag.length < 2 || tag[0] !== 'p' || !tag[1]) continue;
      follows.push(tag[1]);
      let pet = null;
      if (tag.length >= 4 && tag[3]) pet = String(tag[3]);
      else if (tag.length >= 3 && tag[2]) {
        const maybe = String(tag[2]);
        if (!maybe.startsWith('wss://') && !maybe.startsWith('ws://') && !maybe.startsWith('http://') && !maybe.startsWith('https://')) {
          pet = maybe;
        }
      }
      if (pet) petnames.push([tag[1], pet]);
    } catch (e) { }
  }
  return { follows, petnames };
}

function hasStoredMuteList() {
  try {
    const list = window.__nokakoiMuteList;
    return !!(list && typeof list === 'object' && (list.pubkeys || list.words));
  } catch (e) {
    return false;
  }
}

function watchFollowList(generation, pubkey) {
  if (_followWatch && _followWatch.generation === generation && _followWatch.pubkey === pubkey) return;
  if (_followWatch && typeof _followWatch.unsub === 'function') {
    try { _followWatch.unsub(); } catch (e) { }
  }
  const watch = { generation, pubkey, event: null, createdAt: -1, unsub: null };
  _followWatch = watch;
  watch.unsub = subOnce(state, 'follows', [{ kinds: [3], authors: [pubkey], limit: 1 }], (ev) => {
    if (_followWatch !== watch || generation !== _feedGeneration || !ev) return;
    const created = Number(ev.created_at) || 0;
    if (watch.event && created <= watch.createdAt) return;
    watch.event = ev;
    watch.createdAt = created;
    if (state && state._homeFollowReadyGeneration === generation && typeof state._applyFollowEvent === 'function') {
      try { state._applyFollowEvent(ev); } catch (e) { }
    }
  });
}

export function setupAuthedFeeds(generation = _feedGeneration) {
  const pubkey = localStorage.getItem('pubkey');
  if (!pubkey) return false;
  const pendingToken = pubkey + '|' + generation;
  if (state._authedFeedsPendingToken === pendingToken) return false;
  state._authedFeedsPendingToken = pendingToken;
  state._homeFetcherPending = true;
  state._applyFollowEvent = null;

  try {
    const activeTabEl = document.querySelector('.tab.active');
    const activeTab = activeTabEl && activeTabEl.dataset ? activeTabEl.dataset.tab : 'home';
    if (!state.feeds['mentions']) state.feeds['mentions'] = { list: [], map: new Map() };
    try { window.__mentionsInitialLoading = true; } catch (e) { }
    const isMentionsActive = activeTab === 'mentions';
    const mentionsHist = isMentionsActive ? [
      { kinds: [1, 6, 7, 16, 42, 1111, 9735], '#p': [pubkey], limit: EVENTS_INITIAL_LIMIT },
      { kinds: [1111], '#P': [pubkey], limit: EVENTS_INITIAL_LIMIT }
    ] : [];
    stopFetcherSlot('_mentionsFetcher');
    const mentionsFetcher = setupFeedFetcher({
      state,
      feedId: 'mentions',
      histFilters: mentionsHist,
      liveFilters: null,
      relays: getReadRelays(state.relays),
      addToFeed,
      scheduleRender,
      eventsFetchLimit: EVENTS_INITIAL_LIMIT,
      eventsTimeout: Math.max(EVENTS_TIMEOUT, 3000),
      histKeepLimit: EVENTS_INITIAL_LIMIT,
      ...feedFetcherHistHooks()
    });
    try { state._mentionsFetcher = mentionsFetcher; } catch (e) { }
    syncMentionLastViewedFromRelay();
    setTimeout(() => { try { window.__mentionsInitialLoading = false; checkMentionBlink(); } catch (e) { } }, 3000);
  } catch (e) {
    try {
      subOnce(state, 'mentions_hist', [
        { kinds: [1, 6, 7, 16, 42, 1111, 9735], '#p': [pubkey], limit: EVENTS_FETCH_LIMIT },
        { kinds: [1111], '#P': [pubkey], limit: EVENTS_FETCH_LIMIT }
      ], (ev2, relay, done) => {
        if (ev2) addToFeed('mentions', ev2);
        if (done) {
          try { window.__mentionsInitialLoading = false; checkMentionBlink(); } catch (ee) { }
        }
      });
    } catch (ee) { }
  }

  try {
    const activeTabEl = document.querySelector('.tab.active');
    const activeTab = activeTabEl && activeTabEl.dataset ? activeTabEl.dataset.tab : 'home';
    if (!state.feeds['me']) state.feeds['me'] = { list: [], map: new Map() };
    const isMeActive = activeTab === 'me';
    const meHist = isMeActive ? [
      { kinds: [1, 6, 7, 42, 16, 1111], authors: [pubkey], limit: EVENTS_INITIAL_LIMIT },
      buildOutgoingZapReceiptFilter(pubkey, { limit: EVENTS_INITIAL_LIMIT })
    ].filter(Boolean) : [];
    stopFetcherSlot('_meFetcher');
    const meFetcher = setupFeedFetcher({
      state,
      feedId: 'me',
      histFilters: meHist,
      liveFilters: null,
      relays: getReadRelays(state.relays),
      addToFeed,
      scheduleRender,
      eventsFetchLimit: EVENTS_INITIAL_LIMIT,
      eventsTimeout: Math.max(EVENTS_TIMEOUT, 3000),
      histKeepLimit: EVENTS_INITIAL_LIMIT,
      ...feedFetcherHistHooks()
    });
    try { state._meFetcher = meFetcher; } catch (e) { }
  } catch (e) {
    try {
      subOnce(state, 'me_hist', [
        { kinds: [1, 6, 7, 42, 16, 1111], authors: [pubkey], limit: EVENTS_FETCH_LIMIT },
        buildOutgoingZapReceiptFilter(pubkey, { limit: EVENTS_FETCH_LIMIT })
      ].filter(Boolean), (ev3, relay, done) => {
        if (ev3) addToFeed('me', ev3);
        if (done) {
          const list = state.feeds['me'] && state.feeds['me'].list;
          if (Array.isArray(list)) {
            list.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
            const keep = list.slice(0, EVENTS_FETCH_LIMIT);
            const keepIds = new Set(keep.map(e => e.id));
            state.feeds['me'].list = keep;
            for (const id of Array.from(state.feeds['me'].map.keys())) {
              if (!keepIds.has(id)) state.feeds['me'].map.delete(id);
            }
            scheduleRender('me');
          }
        }
      });
      setTimeout(() => {
        const list = state.feeds['me'] && state.feeds['me'].list;
        if (Array.isArray(list)) {
          list.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
          const keep = list.slice(0, EVENTS_FETCH_LIMIT);
          const keepIds = new Set(keep.map(e => e.id));
          state.feeds['me'].list = keep;
          for (const id of Array.from(state.feeds['me'].map.keys())) {
            if (!keepIds.has(id)) state.feeds['me'].map.delete(id);
          }
          scheduleRender('me');
        }
      }, 3000);
      subOnce(state, 'me_live', [{ kinds: [1, 6, 7, 42, 16, 1111], authors: [pubkey], since: Math.floor(Date.now() / 1000) }], ev3 => {
        if (ev3 && typeof ev3 === 'object' && !ev3.__receivedAt) ev3.__receivedAt = Date.now();
        addToFeed('me', ev3);
      });
    } catch (ee) { }
  }

  try {
    if (typeof window !== 'undefined') {
      if (typeof window.scheduleCustomEmojiSubscription === 'function') {
        window.scheduleCustomEmojiSubscription(2000);
      } else if (typeof window.setupCustomEmojiSubscription === 'function') {
        window.setupCustomEmojiSubscription();
      }
    } else {
      scheduleCustomEmojiSubscription(2000);
    }
  } catch (e) { }

  let appliedCreatedAt = -1;
  let appliedKey = null;
  state._applyFollowEvent = function (ev) {
    if (generation !== _feedGeneration) return;
    if (!ev) {
      state._homeFetcherPending = false;
      return;
    }
    const created = Number(ev.created_at) || 0;
    if (appliedCreatedAt >= 0 && created <= appliedCreatedAt) return;
    const parsed = parseFollowTags(ev);
    const follows = parsed.follows;
    const followKey = follows.join('\n');
    if (appliedKey === followKey && state._homeFetcher) {
      appliedCreatedAt = created;
      return;
    }
    const replacing = appliedKey !== null;
    appliedCreatedAt = created;
    appliedKey = followKey;
    const followSeq = (state._homeFollowSeq || 0) + 1;
    state._homeFollowSeq = followSeq;
    if (replacing) {
      stopFetcherSlot('_homeFetcher');
      try { clearFeed(state, 'home'); } catch (e) { }
    }
    for (const [fpk, pet] of parsed.petnames) {
      try { state.followPetnames.set(fpk, pet); } catch (e) { }
    }

    if (!state.feeds['home']) {
      state.feeds['home'] = { list: [], map: new Map(), follows: follows, followSet: new Set(follows) };
    } else {
      state.feeds['home'].follows = follows;
      state.feeds['home'].followSet = new Set(follows);
    }
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('nokakoi:followsUpdated'));
      }
    } catch (_e) { }

    try {
      for (const pk of follows) {
        try {
          if (state.followPetnames && state.followPetnames.has(pk)) {
            try { updateNameDom(state, pk, nip19); } catch (e) { }
          }
        } catch (e) { }
      }
    } catch (e) { }

    if (!follows.length) {
      state._homeFetcherPending = false;
      return;
    }

    const includeHomeReactions = settingsManager.get('showHomeReactions') === true;
    const includeHomeOmochat = settingsManager.get('showHomeOmochat') === true;

    if (includeHomeOmochat && state.feeds['bitchat'] && Array.isArray(state.feeds['bitchat'].list)) {
      const followSet = state.feeds['home'].followSet;
      if (followSet) {
        for (const ev of state.feeds['bitchat'].list) {
          try {
            if (ev && ev.pubkey && followSet.has(ev.pubkey)) {
              addToFeed('home', ev);
            }
          } catch (e) { }
        }
      }
    }
    const includeHomeChannel = settingsManager.get('showHomeChannel') === true;
    const includeHomeRepost16 = settingsManager.get('showHomeRepost16') === true;
    const optionalHomeFollowKinds = [];
    if (includeHomeReactions) optionalHomeFollowKinds.push(7);
    if (includeHomeChannel) optionalHomeFollowKinds.push(42);
    if (includeHomeRepost16) optionalHomeFollowKinds.push(16);

    try {
      const activeTabEl = document.querySelector('.tab.active');
      const activeTab = activeTabEl && activeTabEl.dataset ? activeTabEl.dataset.tab : 'home';
      const mergeHome = settingsManager.get('globalMergeHome') === true;
      const isHomeActive = activeTab === 'home';
      const shouldFetchHomeHist = isHomeActive || (mergeHome && activeTab === 'global');
            const homeHist = shouldFetchHomeHist ? [
        { kinds: [1, 6, 1111, ...optionalHomeFollowKinds], authors: follows, limit: EVENTS_INITIAL_LIMIT },
        { kinds: [1, 6, 7, 16, 42, 1111, 9735], '#p': [pubkey], limit: EVENTS_INITIAL_LIMIT },
        { kinds: [1111], '#P': [pubkey], limit: EVENTS_INITIAL_LIMIT },
        buildOutgoingZapReceiptFilter(pubkey, { limit: EVENTS_INITIAL_LIMIT }),
        { kinds: [7, 42, 16, 1111], authors: [pubkey], limit: EVENTS_INITIAL_LIMIT }
      ].filter(Boolean) : [];
      const sinceLive = Math.floor(Date.now() / 1000);
      const homeLive = [
        { kinds: [1, 6, 1111, ...optionalHomeFollowKinds], authors: follows, since: sinceLive },
        { kinds: [1, 6, 7, 16, 42, 1111, 9735], '#p': [pubkey], since: sinceLive },
        { kinds: [1111], '#P': [pubkey], since: sinceLive },
        buildOutgoingZapReceiptFilter(pubkey, { since: sinceLive }),
        { kinds: [7, 42, 16, 1111], authors: [pubkey], since: sinceLive }
      ].filter(Boolean);
      try {
        if (settingsManager.get('showMusicStatus') !== false) {
          homeLive.push({ kinds: [30315], authors: follows, '#d': ['music'], since: sinceLive });
        }
      } catch (e) { }

      (function createHomeFetcher(attempts) {
        try {
          if (generation !== _feedGeneration || state._homeFollowSeq !== followSeq) return;
          const relaysForHist = getReadRelays(state.relays) || [];
          const liveRelays = selectHomeLiveRelays(
            relaysForHist,
            resolveGlobalRelays(settingsManager, state.relays)
          );
          if ((!relaysForHist || relaysForHist.length === 0) && attempts < 5) {
            setTimeout(() => createHomeFetcher(attempts + 1), 300);
            return;
          }

                    const multicastAddToFeed = (fid, ev, keepCount, relay) => {
            addToFeed('home', ev, keepCount, relay);
            if (ev && typeof ev === 'object') {
              if (shouldMulticastToMentions(ev, pubkey)) {
                addToFeed('mentions', ev, keepCount, relay);
              }
              if (
                (ev.pubkey === pubkey && [1, 6, 7, 42, 16, 1111, 30315].includes(ev.kind)) ||
                (ev.kind === 9735 && isOutgoingZapReceiptFor(ev, pubkey))
              ) {
                addToFeed('me', ev, keepCount, relay);
              }
            }
          };

          stopFetcherSlot('_homeFetcher');
          const fetcher = setupFeedFetcher({
            state,
            feedId: 'home',
            histFilters: homeHist,
            liveFilters: homeLive,
            relays: relaysForHist,
            liveRelays,
            addToFeed: multicastAddToFeed,
            scheduleRender,
            eventsFetchLimit: EVENTS_INITIAL_LIMIT,
            eventsTimeout: EVENTS_TIMEOUT,
            histKeepLimit: EVENTS_INITIAL_LIMIT,
            ...feedFetcherHistHooks()
          });
          try {
            state._homeFetcher = fetcher;
            state._homeFetcherPending = false;
            state._authedFeedsPendingToken = null;
          } catch (e) { }
        } catch (e) {
          try { state._homeFetcherPending = false; } catch (err) { }
          try { state._authedFeedsPendingToken = null; } catch (err) { }
          console.warn('[Main] createHomeFetcher に失敗したため元の挙動へフォールバック', e);
        }
      })(0);

      // フォロイーのプロフィールキャッシュをバッチ処理で非同期ロード
      const batchSize = 10;
      const delay = 500;
      for (let i = 0; i < Math.min(follows.length, 100); i += batchSize) {
        setTimeout(() => {
          const batch = follows.slice(i, i + batchSize);
          batch.forEach(pk => loadProfile(state, pk));
        }, (i / batchSize) * delay);
      }
    } catch (e) {
      try {
        state._homeFetcherPending = false;
        state._authedFeedsPendingToken = null;
      } catch (_err) { }
      console.warn('[Main] setupAuthedFeeds setupFeedFetcher に失敗', e);
    }
  };

  watchFollowList(generation, pubkey);
  state._homeFollowReadyGeneration = generation;
  if (_followWatch && _followWatch.generation === generation && _followWatch.event) {
    state._applyFollowEvent(_followWatch.event);
  }
  // mentions 履歴は通知タブを開いたときに取得する（うろうろ通知パネルは
  // 手元の直近分＋新着だけ表示するので履歴取得も先読みもしない）。
  return true;
}

/**
 * フィードの再起動
 */
export function scheduleBitchatFeedSetup(delayMs = 1500, generation = _feedGeneration) {
  if (_delayedBitchatTimer) {
    clearTimeout(_delayedBitchatTimer);
    _delayedBitchatTimer = null;
  }
  _delayedBitchatTimer = setTimeout(() => {
    _delayedBitchatTimer = null;
    if (generation !== _feedGeneration) return;
    try { setupBitchatFeed(); } catch (e) { console.warn('[FeedManager] 遅延 bitchat セットアップ失敗:', e); }
  }, delayMs);
  return _delayedBitchatTimer;
}

export function restartFeeds(fullReset = false) {
  const restartSignature = feedConfigKey({
    fullReset,
    pubkey: localStorage.getItem('pubkey') || '',
    relays: state && state.relays,
    pool: poolIdentity(state && state.pool),
    globalRelay: settingsManager && settingsManager.get('globalRelay'),
    globalMergeHome: settingsManager && settingsManager.get('globalMergeHome'),
    showHomeOmochat: settingsManager && settingsManager.get('showHomeOmochat'),
    showHomeReactions: settingsManager && settingsManager.get('showHomeReactions'),
    showHomeChannel: settingsManager && settingsManager.get('showHomeChannel'),
    showHomeRepost16: settingsManager && settingsManager.get('showHomeRepost16'),
    showMusicStatus: settingsManager && settingsManager.get('showMusicStatus'),
    showTimelineMedia: settingsManager && settingsManager.get('showTimelineMedia'),
    showOmochat: settingsManager && settingsManager.get('showOmochat'),
    omochatRelays: getOmochatRelays(),
    globalLangFilterEnabled: settingsManager && settingsManager.get('globalLangFilterEnabled'),
    globalLangFilterSelected: settingsManager && settingsManager.get('globalLangFilterSelected')
  });
  const now = Date.now();
  if (state && state._lastFeedRestart &&
      state._lastFeedRestart.signature === restartSignature &&
      now - state._lastFeedRestart.at < 1000) {
    return false;
  }
  if (state) state._lastFeedRestart = { signature: restartSignature, at: now };
  const generation = ++_feedGeneration;
  if (state) {
    state._feedGeneration = generation;
    state._authedFeedsPendingToken = null;
    state._homeFetcherPending = false;
  }
  try { abortAllFetchMore(state); } catch (e) { }
  try { unsubscribeAllChannelFeeds(); } catch (e) { }
  try {
    Object.keys(feedLoadState).forEach(fid => {
      if (feedLoadState[fid]) {
        feedLoadState[fid].loadingMore = false;
        feedLoadState[fid].histLoading = false;
        feedLoadState[fid].autoFetchFailed = false;
      }
    });
  } catch (e) { }
  if (_delayedBitchatTimer) {
    clearTimeout(_delayedBitchatTimer);
    _delayedBitchatTimer = null;
  }
  try {
    const fetcherKeys = ['_globalFetcher', '_homeFetcher', '_homeOmochatFetcher', '_mentionsFetcher', '_meFetcher', '_bitchatFetcher'];
    for (const k of fetcherKeys) {
      try {
        const f = state && state[k];
        if (f) {
          try { if (f.controller && typeof f.controller.abort === 'function') f.controller.abort(); } catch (e) { }
          try { if (typeof f.stopHist === 'function') f.stopHist(); } catch (e) { }
          try { if (typeof f.stopLive === 'function') f.stopLive(); } catch (e) { }
        }
      } catch (e) { }
      try { if (state && state[k]) delete state[k]; } catch (e) { }

      // 対応する feedId の histLoaded をクリアして、次回アクティブ時に過去ログを取得させる
      try {
        const feedId = k.replace('_', '').replace('Fetcher', '').replace('homeOmochat', 'home');
        if (feedLoadState[feedId]) {
          feedLoadState[feedId].histLoaded = false;
        }
      } catch (e) { }
    }
  } catch (e) { }

  try { unsubscribeAll(state); } catch (e) { }

  if (fullReset) {
    try {
      import('../channel/channel-ui.js').then((m) => {
        if (m && typeof m.reloadChannelView === 'function') {
          m.reloadChannelView(state);
        } else if (m && typeof m.resetChannelViewForAccount === 'function') {
          m.resetChannelViewForAccount(state);
        }
      }).catch(() => {});
    } catch (_e) { }
    ['home', 'global', 'mentions', 'me', 'bitchat'].forEach(id => {
      try {
        clearFeed(state, id);
        if (feedLoadState[id]) {
          feedLoadState[id].histLoaded = false;
        }
      } catch (e) { }
    });
  }

  ['home', 'global', 'mentions', 'me', 'bitchat'].forEach(id => {
    const el = document.getElementById('feed-' + id);
    if (el) el.innerHTML = '<div class="muted p-12 text-center">' + (t('loading') || '読み込み中...') + '</div>';
  });

  try {
    const channelFeedEls = document.querySelectorAll('.feed[id^="feed-channel-"]');
    channelFeedEls.forEach(el => {
      el.innerHTML = '<div class="muted p-12 text-center">' + (t('channel.fetching') || 'メッセージを取得中...') + '</div>';
      delete el.__channelEventsMap;
    });
  } catch (_e) { }

  const SimplePool = SimplePoolProvider();
  if (!state.pool && !relayConnect(state, SimplePool, restartFeeds)) {
    const statusEl = document.getElementById('relayStatus');
    if (statusEl) setStatus(statusEl, t('nostrtools.not_loaded'));
    return;
  }

  function startFeeds() {
    if (generation !== _feedGeneration) return;
    const isAuthed = !!localStorage.getItem('pubkey');
    if (isAuthed) {
      setupAuthedFeeds(generation);
    } else {
      scheduleCustomEmojiSubscription(2000);
    }
    setupGlobalFeed();
    // 通知ドット用 live は起動するが、非表示なら履歴 oneshot は作らない
    if (shouldConnectOmochatOnBoot(settingsManager)) {
      scheduleBitchatFeedSetup(1500, generation);
    }
    try {
      const activeTabBtn = document.querySelector('.tabs .tab.active');
      const activeTabId = activeTabBtn ? activeTabBtn.dataset.tab : null;
      if (activeTabId && activeTabId.startsWith('channel-')) {
        const rootId = activeTabId.slice('channel-'.length);
        const targetFeed = document.getElementById('feed-' + activeTabId);
        if (targetFeed) {
          import('../../ui/setup/tab-manager.js').then(m => {
            if (m && typeof m.ensureChannelFeedForTab === 'function') {
              m.ensureChannelFeedForTab(rootId, targetFeed, settingsManager, { resume: false });
            }
          }).catch(() => {});
        }
      } else if (activeTabId === 'urouro') {
        const targetFeed = document.getElementById('feed-urouro');
        if (targetFeed) {
          import('../../ui/setup/tab-manager.js').then(m => {
            if (m && typeof m.ensureUrouroViewForTab === 'function') {
              m.ensureUrouroViewForTab(targetFeed, settingsManager);
            }
          }).catch(() => {});
        }
      }
    } catch (_e) { }
    window.__nokakoiFeedsReady = false;
    setTimeout(() => { window.__nokakoiFeedsReady = true; }, 5000);
  }

  if (fullReset && localStorage.getItem('pubkey')) {
    if (!hasStoredMuteList()) {
      try {
        const stored = localStorage.getItem('muteList_expanded');
        if (stored) {
          const parsed = JSON.parse(stored);
          if (parsed && typeof parsed === 'object') window.__nokakoiMuteList = parsed;
        }
      } catch (e) { }
    }
    const pubkey = localStorage.getItem('pubkey');
    if (pubkey) watchFollowList(generation, pubkey);
    const cachedMute = hasStoredMuteList();
    let feedsStarted = false;
    const startFeedsOnce = () => {
      if (feedsStarted) return;
      feedsStarted = true;
      startFeeds();
    };
    const fallbackTimer = setTimeout(startFeedsOnce, 5000);
    try {
      const fetchMute = (typeof window !== 'undefined' && typeof window.__nokakoiFetchMuteList === 'function')
        ? window.__nokakoiFetchMuteList
        : null;
      if (fetchMute) {
        fetchMute(state, SimplePoolProvider, renderFeed)
          .catch((e) => { console.warn('[Main] 起動時ミュート取得に失敗', e); })
          .finally(() => {
            try { clearTimeout(fallbackTimer); } catch (e) { }
            startFeedsOnce();
          });
      } else {
        const onMuteFetched = () => {
          window.removeEventListener('muteListFetched', onMuteFetched);
          try { clearTimeout(fallbackTimer); } catch (e) { }
          startFeedsOnce();
        };
        window.addEventListener('muteListFetched', onMuteFetched);
        const muteBtn = document.getElementById('fetchMuteListBtn');
        if (muteBtn && typeof muteBtn.click === 'function') muteBtn.click();
      }
    } catch (e) {
      try { clearTimeout(fallbackTimer); } catch (ee) { }
      startFeedsOnce();
    }
    if (cachedMute) startFeedsOnce();
  } else {
    startFeeds();
  }
  // unsubscribeAll でフィード以外の購読（うろうろ等）も解除されているので、
  // 再購読の機会を通知する（復帰時のフィード再起動でうろうろが死んだままになる対策）
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('nokakoi:feedsRestarted'));
    }
  } catch (e) { }
  return true;
}

/**
 * 特定のフィードを個別にセットアップする
 */
export function setupSingleFeed(feedId, options = {}) {
  const pubkey = localStorage.getItem('pubkey');
  if (feedId === 'global') {
    setupGlobalFeed();
  } else if (feedId === 'bitchat') {
    setupBitchatFeed();
  } else if (pubkey) {
    if (feedId === 'home') {
      const follows = (state.feeds['home'] && state.feeds['home'].follows) || [];
      const includeHomeReactions = settingsManager.get('showHomeReactions') === true;
      const includeHomeOmochat = settingsManager.get('showHomeOmochat') === true;
      const includeHomeChannel = settingsManager.get('showHomeChannel') === true;
      const includeHomeRepost16 = settingsManager.get('showHomeRepost16') === true;
      const optionalHomeFollowKinds = [];
      if (includeHomeReactions) optionalHomeFollowKinds.push(7);
      if (includeHomeChannel) optionalHomeFollowKinds.push(42);
      if (includeHomeRepost16) optionalHomeFollowKinds.push(16);

            const homeHist = [
        { kinds: [1, 6, 1111, ...optionalHomeFollowKinds], authors: follows, limit: EVENTS_INITIAL_LIMIT },
        { kinds: [1, 6, 7, 16, 42, 1111, 9735], '#p': [pubkey], limit: EVENTS_INITIAL_LIMIT },
        { kinds: [1111], '#P': [pubkey], limit: EVENTS_INITIAL_LIMIT },
        buildOutgoingZapReceiptFilter(pubkey, { limit: EVENTS_INITIAL_LIMIT }),
        { kinds: [7, 42, 16, 1111], authors: [pubkey], limit: EVENTS_INITIAL_LIMIT }
      ].filter(Boolean);
      const sinceLive = Math.floor(Date.now() / 1000);
      const homeLive = [
        { kinds: [1, 6, 1111, ...optionalHomeFollowKinds], authors: follows, since: sinceLive },
        { kinds: [1, 6, 7, 16, 42, 1111, 9735], '#p': [pubkey], since: sinceLive },
        { kinds: [1111], '#P': [pubkey], since: sinceLive },
        buildOutgoingZapReceiptFilter(pubkey, { since: sinceLive }),
        { kinds: [7, 42, 16, 1111], authors: [pubkey], since: sinceLive }
      ].filter(Boolean);
      try {
        if (settingsManager.get('showMusicStatus') !== false) {
          homeLive.push({ kinds: [30315], authors: follows, '#d': ['music'], since: sinceLive });
        }
      } catch (e) { }

      const multicastAddToFeed = (fid, ev, keepCount, relay) => {
        addToFeed('home', ev, keepCount, relay);
        if (ev && typeof ev === 'object') {
          if (shouldMulticastToMentions(ev, pubkey)) {
            addToFeed('mentions', ev, keepCount, relay);
          }
          if (
            (ev.pubkey === pubkey && [1, 6, 7, 42, 16, 1111, 30315].includes(ev.kind)) ||
            (ev.kind === 9735 && isOutgoingZapReceiptFor(ev, pubkey))
          ) {
            addToFeed('me', ev, keepCount, relay);
          }
        }
      };

      const relaysForHist = getReadRelays(state.relays) || [];
      const liveRelays = selectHomeLiveRelays(
        relaysForHist,
        resolveGlobalRelays(settingsManager, state.relays)
      );
            stopFetcherSlot('_homeFetcher');
      const fetcher = setupFeedFetcher({
        state,
        feedId: 'home',
        histFilters: homeHist,
        liveFilters: homeLive,
        relays: relaysForHist,
        liveRelays,
        addToFeed: multicastAddToFeed,
        scheduleRender,
        eventsFetchLimit: EVENTS_INITIAL_LIMIT,
        eventsTimeout: EVENTS_TIMEOUT,
        histKeepLimit: EVENTS_INITIAL_LIMIT,
        ...feedFetcherHistHooks(),
        onHistFinalize: () => {
          try {
            if (settingsManager.get('globalMergeHome') === true) {
              finalizeMergedGlobalFeed(true);
            }
          } catch (e) { }
        }
      });
      state._homeFetcher = fetcher;

      if (includeHomeOmochat && state.feeds['bitchat'] && Array.isArray(state.feeds['bitchat'].list)) {
        const followSet = state.feeds['home'] && state.feeds['home'].followSet;
        if (followSet) {
          for (const ev of state.feeds['bitchat'].list) {
            try {
              if (ev && ev.pubkey && followSet.has(ev.pubkey)) {
                addToFeed('home', ev);
              }
            } catch (e) { }
          }
        }
      }
        } else if (feedId === 'mentions') {
      const mentionsHist = [
        { kinds: [1, 6, 7, 16, 42, 1111, 9735], '#p': [pubkey], limit: EVENTS_INITIAL_LIMIT },
        { kinds: [1111], '#P': [pubkey], limit: EVENTS_INITIAL_LIMIT }
      ];
      stopFetcherSlot('_mentionsFetcher');
      const mentionsFetcher = setupFeedFetcher({
        state,
        feedId: 'mentions',
        histFilters: mentionsHist,
        liveFilters: null, // home_live に統合されたため個別の live 購読は作成しない
        relays: getReadRelays(state.relays),
        addToFeed,
        scheduleRender,
        eventsFetchLimit: EVENTS_INITIAL_LIMIT,
        eventsTimeout: Math.max(EVENTS_TIMEOUT, 3000),
        histKeepLimit: EVENTS_INITIAL_LIMIT,
        ...feedFetcherHistHooks(),
        onHistFinalize: typeof options.onHistFinalize === 'function' ? options.onHistFinalize : null,
        histPriority: options.priority === true
      });
      state._mentionsFetcher = mentionsFetcher;
    } else if (feedId === 'me') {
      const meHist = [
        { kinds: [1, 6, 7, 42, 16, 1111], authors: [pubkey], limit: EVENTS_INITIAL_LIMIT },
        buildOutgoingZapReceiptFilter(pubkey, { limit: EVENTS_INITIAL_LIMIT })
      ].filter(Boolean);
      stopFetcherSlot('_meFetcher');
      const meFetcher = setupFeedFetcher({
        state,
        feedId: 'me',
        histFilters: meHist,
        liveFilters: null, // home_live に統合されたため個別の live 購読は作成しない
        relays: getReadRelays(state.relays),
        addToFeed,
        scheduleRender,
        eventsFetchLimit: EVENTS_INITIAL_LIMIT,
        eventsTimeout: Math.max(EVENTS_TIMEOUT, 3000),
        histKeepLimit: EVENTS_INITIAL_LIMIT,
        ...feedFetcherHistHooks()
      });
      state._meFetcher = meFetcher;
    }
  }
}

function isPinnedChannelTab(tabId) {
  return typeof tabId === 'string' && tabId.startsWith('channel-');
}

/**
 * タブ切り替え時のフィードクリアとソフトリロード処理
 */
export function handleTabChange(oldTab, newTab) {
  if (!state) return;

  // 1. 切り替え元 (oldTab) のクリア処理および非アクティブタブの進行中 ONESHOT REQ (過去ログ取得) のキャンセル
  // live は維持（裏タブ通知用）。hist / more のみ止める。
  ['home', 'global', 'mentions', 'me'].forEach(tabId => {
    if (tabId !== newTab) {
      // globalMergeHome 設定で global タブ表示中に home の過去ログ取得が必要な場合は除く
      if (tabId === 'home' && newTab === 'global' && settingsManager.get('globalMergeHome') === true) {
        return;
      }
      const fetcherKey = `_${tabId}Fetcher`;
      const fetcher = state[fetcherKey];
      if (fetcher && typeof fetcher.stopHist === 'function') {
        try { fetcher.stopHist(); } catch (e) { }
      }
      try {
        const st = feedLoadState[tabId];
        if (st && st.moreController && typeof st.moreController.abort === 'function') {
          st.moreController.abort();
        }
        if (st) {
          st.moreController = null;
          st.loadingMore = false;
        }
      } catch (e) { }
    }
  });

  try { cancelInactiveTabOneshots(newTab); } catch (e) { }
  // urouro, bitchat, channels, ピン留めチャンネル以外の非アクティブ化したタブについて、
  // メモリを完全クリアせず、EVENTS_FETCH_LIMIT 件にトリムして保持する。
  // channel-* / urouro の DOM と購読はそれぞれのビュー管理が持つ。
  if (oldTab && oldTab !== newTab && oldTab !== 'urouro' && oldTab !== 'bitchat' && oldTab !== 'channels' && !isPinnedChannelTab(oldTab)) {
    // フィードデータを EVENTS_FETCH_LIMIT 件にトリムしてメモリに保持し、過去遡りカーソルや失敗状態をリセット
    trimFeedToMax(oldTab, EVENTS_FETCH_LIMIT);
    const oldFeed = state.feeds[oldTab];
    if (oldFeed) {
      delete oldFeed.paginationUntil;
      delete oldFeed.mergedPaginationUntil;
      try {
        const baseFilters = getFeedBaseFilters(oldTab);
        updatePerFilterUntil(state, oldTab, baseFilters, oldFeed.list);
      } catch (e) { }
    }
    if (feedLoadState[oldTab]) {
      feedLoadState[oldTab].autoFetchFailed = false;
      feedLoadState[oldTab].noMoreEvents = false;
    }

    // DOMはメモリ節約のためクリアする
    const el = document.getElementById('feed-' + oldTab);
    if (el) {
      el.innerHTML = '';
      // 注意: ドット点灯のために el.dataset.topEventId は削除しない
    }
    console.log(`[FeedManager] 切り替え元タブ (${oldTab}) のフィードを整頓しました`);
  }

  // 2. 切り替え先 (newTab) の処理
  if (newTab && newTab !== 'urouro' && newTab !== 'bitchat' && newTab !== 'channels') {
    // どんなタブ（mentions, me, global 等）に切り替える時でも、万が一 _homeFetcher (home_live) が死んでいれば即座に自動復旧する
    if (localStorage.getItem('pubkey') && !state._homeFetcher && !state._homeFetcherPending) {
      console.log('[FeedManager] タブ切り替え時に _homeFetcher (home_live) が存在しません。ホームフィードを自動復旧します');
      try { setupSingleFeed('home'); } catch (e) { console.warn('[FeedManager] ホームフィードの自動復旧に失敗しました:', e); }
    }

    if (isPinnedChannelTab(newTab)) return;

    const fetcherKey = `_${newTab === 'global' ? 'global' : newTab}Fetcher`;
    const f = state[fetcherKey];
    const isHistLoaded = feedLoadState[newTab] && feedLoadState[newTab].histLoaded === true;

    // すでに fetcher が存在し、live 購読等が動いており、且つ過去ログもロード済みの場合は再ロードをスキップ
    if (f && isHistLoaded) {
      markFeedPreferFullRender(newTab);
      scheduleRender(newTab);
      console.log(`[FeedManager] 切り替え先タブ (${newTab}) をメモリから再描画しました`);
    } else {
      console.log(`[FeedManager] 切り替え先タブ (${newTab}) のソフトリロードを開始します`);

      // フィードデータをクリア
      clearFeed(state, newTab);
      if (feedLoadState[newTab]) {
        feedLoadState[newTab].histLoaded = false;
        feedLoadState[newTab].autoFetchFailed = false;
        feedLoadState[newTab].noMoreEvents = false;
      }

      // DOMとtopEventIdをクリア
      const el = document.getElementById('feed-' + newTab);
      if (el) {
        el.innerHTML = '';
        delete el.dataset.topEventId;
      }

      // 新規にセットアップ（履歴＆ライブ取得開始）
      setupSingleFeed(newTab);
    }
  }
}

