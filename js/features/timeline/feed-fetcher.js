import { subOnce, getReadRelays } from '../../core/relay.js';
import { EVENTS_MAX } from '../../config/constants.js';
import { createRelayProgressSession, activeFeedVisibleWhen } from './relay-progress.js';

const moreInFlightByState = new WeakMap();

export function abortAllFetchMore(state) {
  try {
    const inFlightMap = getMoreInFlightMap(state);
    if (inFlightMap) {
      for (const p of Array.from(inFlightMap.values())) {
        try {
          if (p && p.controller && typeof p.controller.abort === 'function') {
            p.controller.abort();
          }
        } catch (e) { }
      }
      inFlightMap.clear();
      try { moreInFlightByState.delete(state); } catch (e) { }
    }
  } catch (e) { }
}

function getMoreInFlightMap(state) {
  if (!state || (typeof state !== 'object' && typeof state !== 'function')) return null;
  let map = moreInFlightByState.get(state);
  if (!map) {
    map = new Map();
    moreInFlightByState.set(state, map);
  }
  return map;
}

function matchesFilter(ev, filter) {
  if (!ev || !filter) return false;
  if (filter.kinds && Array.isArray(filter.kinds) && filter.kinds.length > 0) {
    if (!filter.kinds.includes(ev.kind)) return false;
  }
  if (filter.authors && Array.isArray(filter.authors) && filter.authors.length > 0) {
    if (!filter.authors.includes(ev.pubkey)) return false;
  }
  if (filter['#p'] && Array.isArray(filter['#p']) && filter['#p'].length > 0) {
    const pTags = Array.isArray(ev.tags) ? ev.tags.filter(t => Array.isArray(t) && t[0] === 'p').map(t => t[1]) : [];
    if (!pTags.some(p => filter['#p'].includes(p))) return false;
  }
  if (filter['#P'] && Array.isArray(filter['#P']) && filter['#P'].length > 0) {
    const capPTags = Array.isArray(ev.tags) ? ev.tags.filter(t => Array.isArray(t) && t[0] === 'P').map(t => t[1]) : [];
    if (!capPTags.some(p => filter['#P'].includes(p))) return false;
  }
  if (filter['#d'] && Array.isArray(filter['#d']) && filter['#d'].length > 0) {
    const dTags = Array.isArray(ev.tags) ? ev.tags.filter(t => Array.isArray(t) && (t[0] === 'd' || t[0] === 'D')).map(t => t[1]) : [];
    if (!dTags.some(d => filter['#d'].includes(d))) return false;
  }
  if (filter['#e'] && Array.isArray(filter['#e']) && filter['#e'].length > 0) {
    const eTags = Array.isArray(ev.tags) ? ev.tags.filter(t => Array.isArray(t) && (t[0] === 'e' || t[0] === 'E')).map(t => t[1]) : [];
    if (!eTags.some(e => filter['#e'].includes(e))) return false;
  }
  if (filter.until != null && typeof ev.created_at === 'number' && ev.created_at > filter.until) return false;
  if (filter.since != null && typeof ev.created_at === 'number' && ev.created_at < filter.since) return false;
  return true;
}

// 不変条件: この「底に揃える」方式が歯抜けを起こさないのは、初期取得で
// 各フィルターの limit と保持件数 (histKeepLimit) が一致している
// (ともに EVENTS_INITIAL_LIMIT) ため。フィルターごとに新しい順 limit 件を
// 取り、union の新しい順 limit 件だけを保持する限り、底より新しい未取得の
// 投稿は存在しない。どちらか一方だけを変えると、疎なフィルターの古い単発
// イベントが底を引きずり 9735 事故が再発する。回帰テストは
// feed-fetcher-lifecycle.test.js の 'paging invariant' を参照。
export function updatePerFilterUntil(state, feedId, filters, eventsList) {
  try {
    if (!state || !state.feeds || !state.feeds[feedId] || !Array.isArray(filters) || !filters.length) return;
    const feed = state.feeds[feedId];
    const events = Array.isArray(eventsList) ? eventsList : (eventsList && typeof eventsList.values === 'function' ? Array.from(eventsList.values()) : []);

    // 底の計算から Zap レシート (kind:9735) を除外する。9735 は専用フィルター
    // （#P: 送信分、#p: 受信分）で limit 件まで時間無制限に遡って取得されるため、
    // めったに Zap しないと1件のレシートが何ヶ月も前の時刻を持ちうる。その時刻を
    // 全体の底にすると、下のクランプで全フィルターの until がそこまで飛び、
    // 底から そのレシートまでの間の投稿が取得されず歯抜けになる。
    // リストに 9735 しか無い場合も、9735 以外を対象とするフィルターの底は
    // レシートで決めない（null のままにし、投稿が届いてから底を確定させる）。
    // レシートの底が要るのは Zap 専用フィルターだけで、そちらは下で個別に拾う。
    const nonZapEvents = events.filter(ev => ev && ev.kind !== 9735);
    const bottomEvents = nonZapEvents;

    // フィードに表示されているイベント（9735 を除く）の中で、最も古い created_at（底）を基準境界とする
    let globalOldestTs = null;
    for (const ev of bottomEvents) {
      if (!ev || typeof ev.created_at !== 'number') continue;
      if (globalOldestTs == null || ev.created_at < globalOldestTs) {
        globalOldestTs = ev.created_at;
      }
    }

    const perFilter = new Array(filters.length).fill(null);
    for (let i = 0; i < filters.length; i++) {
      const filter = filters[i];
      let minTs = null;
      for (const ev of bottomEvents) {
        if (!ev || typeof ev.created_at !== 'number') continue;
        if (matchesFilter(ev, filter)) {
          if (minTs == null || ev.created_at < minTs) {
            minTs = ev.created_at;
          }
        }
      }
      // 単一フィルターが飛び抜けて古い時刻（何日も前の単発リアクション等）を持っていても、
      // または逆に最新側にしか一致が残っていない場合でも、タイムライン全体の表示底（globalOldestTs）
      // と一致させて空区間の再走査や時系列ジャンプを防止。
      // なお表示底は 9735 を除いて計算してあるので、古い Zap レシートが底を引っ張ることはない。
      // Zap 専用フィルターは一致が 9735 のみで minTs が null になるため、底（globalOldestTs）から
      // 遡る形になり、レシート単独で他フィルターより先に過去へ進むこともない。
      if (minTs != null || globalOldestTs != null) {
        perFilter[i] = (minTs != null && globalOldestTs != null)
          ? Math.min(minTs, globalOldestTs)
          : (minTs != null ? minTs : globalOldestTs);
      } else if (Array.isArray(filter.kinds) && filter.kinds.length > 0 && filter.kinds.every(k => k === 9735)) {
        // 9735 以外のイベントがまだ無いリストでは、Zap 専用フィルターに限り
        // レシート自身の最古を底にする（自分タブで投稿が無くレシートだけの
        // 場合にレシート側のページングを進めるため）。それ以外のフィルターは
        // null のままにし、古いレシートで底が飛ぶ事故を防ぐ。
        let zapMinTs = null;
        for (const ev of events) {
          if (!ev || typeof ev.created_at !== 'number') continue;
          if (matchesFilter(ev, filter)) {
            if (zapMinTs == null || ev.created_at < zapMinTs) {
              zapMinTs = ev.created_at;
            }
          }
        }
        perFilter[i] = zapMinTs;
      } else {
        perFilter[i] = null;
      }
    }
    feed.perFilterUntil = perFilter;
  } catch (e) { }
}

export function applyPerFilterUntil(state, feedId, baseFilters, fallbackUntil = null) {
  try {
    if (!Array.isArray(baseFilters) || !baseFilters.length) return [];
    const feed = state && state.feeds && state.feeds[feedId];
    const perFilterUntil = feed && Array.isArray(feed.perFilterUntil) ? feed.perFilterUntil : [];
    return baseFilters.map((filter, i) => {
      // NIP-01 の until は inclusive。画面下端と同じ秒を再度取り、既出 id は挿入時に捨てる。
      // 1件も増えなかったページの paginationUntil だけは、同じ応答を繰り返さないよう既に 1 秒戻してある。
      let filterUntil = (perFilterUntil[i] != null) ? perFilterUntil[i] : (fallbackUntil != null ? fallbackUntil : null);
      if (typeof feed?.paginationUntil === 'number' && (filterUntil == null || feed.paginationUntil < filterUntil)) {
        filterUntil = feed.paginationUntil;
      }
      const updated = Object.assign({}, filter);
      if (filterUntil != null) {
        updated.until = filterUntil;
      }
      return updated;
    });
  } catch (e) {
    return Array.isArray(baseFilters) ? baseFilters.slice() : [];
  }
}

function normalizeRelayKey(url) {
  return (typeof url === 'string') ? url.trim().replace(/\/+$/, '') : '';
}

// 追加取得ラウンドの「走査済み境界」(scan floor) をフィルターごとに求める。
//
// updatePerFilterUntil は全フィルターの until を保持リストの底に揃える。
// 初期取得では「フィルターの limit = 保持件数」の不変条件がこれを安全に
// しているが、追加取得のラウンドではその前提が崩れる: 過疎リレーが古い
// ページ (何ヶ月も前の投稿や Zap レシート) を返し、それが保持リストの底に
// なると、密なリレー側がまだ走査していない区間まで底が飛んで歯抜けになる
// (2026-12-02 再発分。kind:9735 の底除外だけでは防げない経路)。
//
// v1.154.20 の単一 floor (全フィルター共通・フルページのみが証拠) では、
// (1) フルページが別フィルターのものだけの時にそのフィルターが守られない、
// (2) 密なリレーが EOSE 前に切れてフルページが無い時に証拠なしとして
// 底揃えが素通しになる、の2経路が残った (2026-12-02 再々発分)。
// そこでフィルターごとに、そのラウンドで実際に証明できた走査範囲だけを
// 信用する。各リレーの寄与は次のとおり:
// - EOSE まで完了し limit 件返した (フルページ): 最古イベントまで走査済み。
// - EOSE まで完了し limit 未満 (0件を含む): そのフィルターは返し尽くした
//   (枯渇)。制約にならない。
// - EOSE 前に切れたがイベントは届いた: イベントは新しい順に届くため、
//   届いた最古イベントまでは走査済みとみなせる。
// - EOSE 前に切れ、イベントも届いていない: そのリレーの区間は未走査。
//   カーソルはラウンド開始時の until より先へは進めない。
// フィルターの floor は全リレーの寄与の最大値 (最も浅い境界)。全リレーが
// 枯渇したフィルターは制約なし (null) で、従来の底揃えに任せる (union が
// 完全なので安全)。表示への追加自体は従来どおり行われるため、古い
// イベントは見えたままになり、次のページで間の区間が再走査されて穴が
// 埋まる。
export function computeMoreScanFloors(rawEntries, completedRelays, filters, queriedRelays) {
  try {
    if (!Array.isArray(filters) || !filters.length) return [];
    const completed = new Set();
    if (completedRelays) {
      for (const r of completedRelays) {
        const k = normalizeRelayKey(r);
        if (k) completed.add(k);
      }
    }
    const universe = new Set();
    if (Array.isArray(queriedRelays)) {
      for (const r of queriedRelays) {
        const k = normalizeRelayKey(r);
        if (k) universe.add(k);
      }
    }
    const entries = Array.isArray(rawEntries) ? rawEntries : [];
    for (const entry of entries) {
      const k = normalizeRelayKey(entry && entry.relay);
      if (k) universe.add(k);
    }
    return filters.map((filter) => {
      const limit = filter && typeof filter.limit === 'number' && filter.limit > 0 ? filter.limit : null;
      const until = filter && typeof filter.until === 'number' ? filter.until : null;
      const byRelay = new Map();
      for (const entry of entries) {
        const ev = entry && entry.ev;
        const relayKey = normalizeRelayKey(entry && entry.relay);
        if (!ev || !relayKey) continue;
        if (!matchesFilter(ev, filter)) continue;
        let agg = byRelay.get(relayKey);
        if (!agg) { agg = { count: 0, minTs: null }; byRelay.set(relayKey, agg); }
        agg.count += 1;
        if (typeof ev.created_at === 'number' && (agg.minTs == null || ev.created_at < agg.minTs)) {
          agg.minTs = ev.created_at;
        }
      }
      let floor = null;
      for (const relayKey of universe) {
        const agg = byRelay.get(relayKey);
        const count = agg ? agg.count : 0;
        const minTs = agg ? agg.minTs : null;
        let constraint = null; // null = 制約なし (枯渇)
        if (completed.has(relayKey)) {
          if (limit != null && count >= limit && minTs != null) constraint = minTs;
        } else if (count > 0 && minTs != null) {
          constraint = minTs;
        } else if (until != null) {
          constraint = until;
        }
        if (constraint != null && (floor == null || constraint > floor)) floor = constraint;
      }
      return floor;
    });
  } catch (e) {
    return [];
  }
}

function mergeHistBufferIntoFeed(state, feedId, histBuffer, histKeepLimit) {
  const feed = state.feeds[feedId];
  if (!feed) return;
  if (!feed.map) feed.map = new Map();
  if (!Array.isArray(feed.list)) feed.list = [];

  let existingIds = new Set();
  try {
    for (const k of feed.map.keys()) existingIds.add(k);
  } catch (e) {
    for (const e of feed.list) if (e?.id) existingIds.add(e.id);
  }

  const merged = feed.list.slice();
  for (const ev of histBuffer.values()) {
    if (!ev?.id || existingIds.has(ev.id)) continue;
    merged.push(ev);
    existingIds.add(ev.id);
  }
  merged.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));

  let keep = merged;
  if (histKeepLimit != null) {
    keep = merged.slice(0, histKeepLimit);
  }
  feed.list = keep.slice();
  const m = new Map();
  for (const ev of keep) {
    try {
      if (ev?.id) {
        m.set(ev.id, ev);
        if (ev.created_at && ev.created_at > (feed.lastSeen || 0)) {
          feed.lastSeen = ev.created_at;
        }
      }
    } catch (e) { }
  }
  feed.map = m;
}

// 最小構成のフィード取得器: 履歴（oneshot）と live 購読を開始する。
// 呼び出し側は addToFeed(feedId, ev) と scheduleRender(feedId) を提供すること。
// 戻り値: { stopHist(), stopLive() }
export function setupFeedFetcher(opts) {
  const {
    state,
    feedId,
    histFilters = [],
    liveFilters = null,
    relays = null,
    liveRelays = null,
    addToFeed,
    scheduleRender,
    eventsFetchLimit = 60,
    eventsTimeout = 3000,
    histKeepLimit = eventsFetchLimit,
    histBufferMode = true,
    histPriority = false,
    onHistFinalize = null,
    onHistBufferStart = null,
    onHistBufferEnd = null,
    acceptHistEvent = null
  } = opts || {};

  // live 受信のみ: 投稿者時計と閲覧者時計のずれ把握用（履歴・追加取得では付けない）
  const stampReceivedAtOnLiveEvent = (ev) => {
    try {
      if (ev && typeof ev === 'object' && !ev.__receivedAt) ev.__receivedAt = Date.now();
    } catch (e) { }
  };

  const usedRelays = Array.isArray(relays) && relays.length ? relays.slice() : getReadRelays(state.relays);
  const usedLiveRelays = Array.isArray(liveRelays) ? liveRelays.slice() : usedRelays;
  // リレー進捗カード（初期表示）: アクティブタブのフィードだけ表示する。
  const histProgress = (Array.isArray(histFilters) && histFilters.length)
    ? createRelayProgressSession({
      feedId,
      relays: usedRelays,
      visibleWhen: activeFeedVisibleWhen(feedId)
    })
    : null;
  const perRelayUnsubs = new Set();
  const histBuffer = new Map();
  // hist 購読のみを宣言的に停止できるよう AbortController を使用（live は維持）
  const controller = new AbortController();
  const onAbort = () => {
    try {
      for (const u of Array.from(perRelayUnsubs)) {
        try { if (typeof u === 'function') u(); } catch (e) { }
      }
      perRelayUnsubs.clear();
    } catch (e) { }
  };
  try { controller.signal.addEventListener('abort', onAbort); } catch (e) { }

  let histFinished = false;
  let liveUnsub = null;
  // 初期取得の自己回復: 全リレーの EOSE が揃わないまま finalize すると、
  // 届いた分だけでマージ+底揃えされ、密なリレーのページが欠けたまま
  // リストの内側に歯抜けが残る (アプデ直後の初回ロード等、遅い取得で発生。
  // fetchMore 側は scan floor で守られているが初期取得にはその仕組みがない)。
  // 不完全な時は未完了リレーだけを対象に1回だけ取り直して完了を待つ。
  // バッファと直接挿入済みの状態イベントは蓄積を続けるため、取り直し分は
  // union に足されるだけでよい。
  let histRetryUsed = false;
  let histIncompleteCheck = null; // () => boolean (取得側が設定)
  let histRetryFetch = null;      // () => void    (取得側が設定)

  const absorbHistEvent = (ev, relay) => {
    if (!ev) return;
    try { if (histProgress && relay) histProgress.event(relay); } catch (e) { }
    // 状態データとして使う kind はバッファを経由せず addToFeed へ直接渡す。
    // バッファ経由だと保持件数で切り捨てられたイベントの状態適用が走らず、
    // マークが欠ける (30315: 音楽ステータス / 9735: Zap 済み状態 /
    // 自分の kind:7: リアクション済み状態。Zap レシートに揃えた扱い)。
    let isOwnReaction = false;
    try { isOwnReaction = ev.kind === 7 && !!ev.pubkey && ev.pubkey === (localStorage.getItem('pubkey') || ''); } catch (e) { }
    if (ev.kind === 30315 || ev.kind === 9735 || isOwnReaction) {
      try { if (typeof addToFeed === 'function') addToFeed(feedId, ev, null, relay); } catch (e) { }
      return;
    }
    if (!histBufferMode) {
      try { if (typeof addToFeed === 'function') addToFeed(feedId, ev, null, relay); } catch (e) { }
      return;
    }
    if (typeof acceptHistEvent === 'function' && !acceptHistEvent(ev, relay)) return;
    if (ev.id) histBuffer.set(ev.id, ev);
  };

  try { if (histBufferMode && typeof onHistBufferStart === 'function') onHistBufferStart(feedId); } catch (e) { }

  const finalize = () => {
    if (histFinished) return;
    histFinished = true;
    if (controller.signal.aborted || (opts?.generation != null && state?._feedGeneration !== opts.generation)) {
      try { if (histProgress) histProgress.abort(); } catch (e) { }
      try { histBuffer.clear(); } catch (e) { }
      try {
        for (const u of Array.from(perRelayUnsubs)) {
          try { if (typeof u === 'function' && !u.__invoked) { u.__invoked = true; u(); } } catch (e) { }
        }
        perRelayUnsubs.clear();
      } catch (e) { }
      return;
    }
    // 不完全な初期取得は1回だけ取り直す (自己回復)。ここでは確定させず、
    // histFinished を戻して未完了リレーの取り直しに委ねる。
    if (!histRetryUsed && typeof histIncompleteCheck === 'function' && typeof histRetryFetch === 'function') {
      let incomplete = false;
      try { incomplete = histIncompleteCheck(); } catch (e) { }
      if (incomplete) {
        histRetryUsed = true;
        histFinished = false;
        try { histRetryFetch(); } catch (e) { }
        return;
      }
    }
    try {
      if (histBufferMode && histBuffer.size > 0) {
        mergeHistBufferIntoFeed(state, feedId, histBuffer, histKeepLimit);
        histBuffer.clear();
      } else if (histKeepLimit != null) {
        const list = state.feeds[feedId] && state.feeds[feedId].list ? state.feeds[feedId].list.slice() : [];
        list.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
        const keep = list.slice(0, histKeepLimit);
        const keepIds = new Set(keep.map(e => e && e.id));
        state.feeds[feedId].list = keep;
        try {
          for (const id of Array.from(state.feeds[feedId].map.keys())) {
            if (!keepIds.has(id)) state.feeds[feedId].map.delete(id);
          }
        } catch (e) { }
      }
    } catch (e) { }
    try { updatePerFilterUntil(state, feedId, histFilters, state.feeds[feedId]?.list || []); } catch (e) { }
    try { if (typeof onHistBufferEnd === 'function') onHistBufferEnd(feedId, histFilters && histFilters.length > 0); } catch (e) { }
    try { if (typeof scheduleRender === 'function') scheduleRender(feedId); } catch (e) { }
    try { if (typeof onHistFinalize === 'function') onHistFinalize(); } catch (e) { }
    try { if (histProgress) histProgress.finish(); } catch (e) { }
    try {
      // unsubscribe 関数を安全に実行してクリア
      for (const u of Array.from(perRelayUnsubs)) {
        try { if (typeof u === 'function' && !u.__invoked) { u.__invoked = true; u(); } } catch (e) { }
      }
      perRelayUnsubs.clear();
    } catch (e) { }
  };

  // 履歴取得開始
  try {
    if (!histFilters || histFilters.length === 0) {
      finalize();
    } else {
      const relayList = Array.isArray(usedRelays) ? usedRelays.slice() : [];
    const histTimeout = Math.max(eventsTimeout || 3000, 3000);

    if (!relayList.length) {
      // フォールバック: 複数リレー oneshot
      let unsubAll = null;
      const doneRelays = new Set();
      const relayCount = Array.isArray(getReadRelays(state.relays)) ? getReadRelays(state.relays).length : 0;
      const subscribeHistAll = () => {
        let rawUnsub = null;
        try {
          rawUnsub = subOnce(state, feedId + '_hist', histFilters, (ev, relay, done, meta) => {
            if (meta && meta.error) {
              try { if (histProgress && relay) histProgress.error(relay, meta.reason); } catch (e) { }
              return;
            }
            try { absorbHistEvent(ev, relay); } catch (e) { }
            try {
              if (done && relay) {
                doneRelays.add(relay);
                try { if (histProgress) histProgress.done(relay); } catch (e) { }
                if (relayCount === 0 || doneRelays.size >= relayCount) finalize();
              }
            } catch (e) { }
          }, getReadRelays(state.relays), histPriority ? { priority: true } : null);
        } catch (e) { }
        const to = setTimeout(() => { try { finalize(); if (typeof unsubAll === 'function') unsubAll(); } catch (e) { } }, histTimeout);
        const orig = rawUnsub;
        unsubAll = function () { try { if (orig) orig(); } catch (e) { } try { clearTimeout(to); } catch (e) { } };
        perRelayUnsubs.add(unsubAll);
      };
      subscribeHistAll();
      histIncompleteCheck = () => relayCount > 0 && doneRelays.size < relayCount;
      histRetryFetch = () => {
        try { if (histProgress) histProgress.roundStart(); } catch (e) { }
        try { if (typeof unsubAll === 'function') unsubAll(); } catch (e) { }
        subscribeHistAll();
      };
    } else {
      // リレーごとに個別購読（フィルタは統合）
      const doneRelays = new Set();
      const expected = relayList.length;
      const unsubByRelay = new Map();
      if (expected === 0) {
        finalize();
        return;
      }
      const subscribeHistRelay = (relay) => {
        const key = feedId + '_hist_' + relay;
        const unsub = subOnce(state, key, histFilters, (ev, r, done, meta) => {
          if (meta && meta.error) {
            try { if (histProgress) histProgress.error(relay, meta.reason); } catch (e) { }
            return;
          }
          // nostr-tools の onevent は relay を渡さないため、リレー帰属は
          // このクロージャの relay を使う（進捗カードの件数・addToFeed 用）。
          try { absorbHistEvent(ev, relay); } catch (e) { }
          try {
            if (done) {
              doneRelays.add(relay);
              try { if (histProgress) histProgress.done(relay); } catch (e) { }
              if (doneRelays.size >= expected) {
                finalize();
              }
            }
          } catch (e) { }
        }, [relay], histPriority ? { priority: true } : null);
        unsubByRelay.set(relay, unsub);
        perRelayUnsubs.add(unsub);
      };
      relayList.forEach(relay => {
        try { subscribeHistRelay(relay); } catch (e) {
          try { if (histProgress) histProgress.error(relay); } catch (ee) { }
        }
      });
      // セーフティタイムアウト
      const armSafetyTimeout = () => {
        const to = setTimeout(() => { try { finalize(); } catch (e) { } }, histTimeout);
        perRelayUnsubs.add(() => { try { clearTimeout(to); } catch (e) { } });
      };
      armSafetyTimeout();
      histIncompleteCheck = () => expected > 0 && doneRelays.size < expected;
      histRetryFetch = () => {
        // EOSE が来なかったリレーだけを取り直す。古い購読はプール側の
        // oneshot タイマーで閉じられているが、残っていれば畳んでから張る。
        try {
          if (histProgress) histProgress.roundStart(relayList.filter(relay => !doneRelays.has(relay)));
        } catch (e) { }
        for (const relay of relayList) {
          if (doneRelays.has(relay)) continue;
          try {
            const stale = unsubByRelay.get(relay);
            if (typeof stale === 'function' && !stale.__invoked) { stale.__invoked = true; stale(); }
          } catch (e) { }
          try { subscribeHistRelay(relay); } catch (e) { }
        }
        armSafetyTimeout();
      };
    }
    }
  } catch (e) {
    try {
      subOnce(state, feedId + '_hist', histFilters, (ev, relay, done) => {
        absorbHistEvent(ev, relay);
        if (done) finalize();
      }, usedRelays, histPriority ? { priority: true } : null);
    } catch (ee) { }
    setTimeout(finalize, 3000);
  }

  // live 購読開始
  try {
    if (liveFilters && Array.isArray(liveFilters) && liveFilters.length) {
      try {
        liveUnsub = subOnce(state, feedId + '_live', liveFilters, (ev, relay) => {
          stampReceivedAtOnLiveEvent(ev);
          try { if (ev) addToFeed(feedId, ev, null, relay); } catch (e) { }
        }, usedLiveRelays.length ? usedLiveRelays : null);
      } catch (e) {
        try {
          liveUnsub = subOnce(state, feedId + '_live', liveFilters, (ev, relay) => {
            stampReceivedAtOnLiveEvent(ev);
            try { if (ev) addToFeed(feedId, ev, null, relay); } catch (ee) { }
          }, usedLiveRelays.length ? usedLiveRelays : null); } catch (ee) { }
      }
    }
  } catch (e) { }

  return {
    stopHist: () => {
      try { if (histProgress) histProgress.abort(); } catch (e) { }
      try { controller.abort(); } catch (e) { }
    },
    stopLive: () => {
      try {
        if (typeof liveUnsub === 'function') {
          const fn = liveUnsub;
          liveUnsub = null;
          fn();
        }
      } catch (e) { }
    },
    controller
  };
}

// フィードの追加履歴取得: eventsFetchLimit 件まで古いイベントを収集
export function fetchMore(opts) {
  const {
    state,
    feedId,
    filters = [],
    relays = null,
    startListLength = 0,
    eventsFetchLimit = 60,
    eventsTimeout = 10000,
    onCollect = null,
    acceptEvent = null,
    generation: explicitGeneration = null,
    progressVisibleWhen = null
  } = opts || {};

  const generation = explicitGeneration ?? state?._feedGeneration;
    const inFlightMap = getMoreInFlightMap(state);
  const existing = inFlightMap && inFlightMap.get(feedId);
  if (existing) return existing;

  // 呼び出し側が中断できるよう AbortController を作成し、返却 Promise に紐づける
  const controller = new AbortController();
  let abortListener = null;

  // Promise を作成し、controller を関連付けて返す
  const p = new Promise((resolve) => {
    const moreBuffer = new Map();
    const relayList = Array.isArray(relays) && relays.length ? relays.slice() : getReadRelays(state.relays) || [];
    // リレー進捗カード（追加読み込み）: 表示判定が渡された時だけ作る。
    // 画面外の先読みでは呼び出し側が判定を渡さない／false になる。
    const moreProgress = (typeof progressVisibleWhen === 'function')
      ? createRelayProgressSession({ feedId, relays: relayList, visibleWhen: progressVisibleWhen })
      : null;
    const perRelayUnsubs = new Set();
    const perRelayTimeout = Math.max(eventsTimeout || 10000, 3000);
    let settled = false;
    let globalMinScannedTs = null;
    // 最終ラウンドの生返却 (リレー帰属つき) と完了リレー集合。
    // finalizeMore で scan floor を計算するために保持する。
    let lastRoundScan = null;

    // 再入を避けつつ収集済み unsubscribe を安全に実行
    const cleanupAll = () => {
      try {
        const arr = Array.from(perRelayUnsubs);
        perRelayUnsubs.clear();
        for (const u of arr) {
          try { if (typeof u === 'function') u(); } catch (e) { }
        }
      } catch (e) { }
    };

    const finalizeMore = () => {
      if (settled) return;
      settled = true;
      if (controller.signal.aborted || (generation != null && state?._feedGeneration !== generation)) {
        try { if (moreProgress) moreProgress.abort(); } catch (e) { }
        cleanupAll();
        try { if (abortListener && controller && controller.signal) controller.signal.removeEventListener('abort', abortListener); } catch (e) { }
        resolve({ appendedCount: 0, totalCount: startListLength });
        return;
      }
      try { if (moreProgress) moreProgress.finish(); } catch (e) { }
      let appended = 0;
      let total = 0;
      try {
        // 既知ID判定は map を優先使用。live 更新と競合した重複追加を回避する。
        const existing = Array.isArray(state.feeds[feedId] && state.feeds[feedId].list) ? state.feeds[feedId].list.slice() : [];
        let existingIds = new Set();
        try {
          const fm = state.feeds[feedId] && state.feeds[feedId].map;
          if (fm && typeof fm.keys === 'function') {
            // Map キーを走査
            for (const k of fm.keys()) existingIds.add(k);
          } else {
            // フォールバック: 現在リストを走査
            for (const e of existing) if (e && e.id) existingIds.add(e.id);
          }
        } catch (e) {
          for (const e of existing) if (e && e.id) existingIds.add(e.id);
        }
        for (const ev of Array.from(moreBuffer.values())) {
          try {
            if (ev && ev.id && !existingIds.has(ev.id)) {
              if (typeof acceptEvent === 'function' && !acceptEvent(ev)) continue;
              existing.push(ev);
              existingIds.add(ev.id);
            }
          } catch (e) { }
        }
        existing.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));

        // このページは limit 件まで。同秒の残りは次の inclusive until で取り、既出 id は上で捨てる。
        const cap = (typeof EVENTS_MAX === 'number' ? EVENTS_MAX : Math.max(eventsFetchLimit, existing.length));
        const keepCount = Math.min(startListLength + eventsFetchLimit, cap);
        const keep = existing.slice(0, keepCount);
        try {
          state.feeds[feedId].list = keep.slice();
          const m = new Map();
          for (const ev of keep) { try { if (ev && ev.id) m.set(ev.id, ev); } catch (e) { } }
          state.feeds[feedId].map = m;
        } catch (e) { }
        appended = Math.max(0, keep.length - startListLength);
        total = keep.length;
      } catch (e) { }
      try { updatePerFilterUntil(state, feedId, filters, state.feeds[feedId]?.list || []); } catch (e) { }
      try {
        const feed = state && state.feeds && state.feeds[feedId];
        if (feed) {
          if (appended > 0) {
            delete feed.paginationUntil;
          } else if (typeof globalMinScannedTs === 'number') {
            feed.paginationUntil = globalMinScannedTs - 1;
          }
        }
      } catch (e) { }
      // 走査済み境界より下へカーソルを進めない (computeMoreScanFloors 参照)。
      // 底揃えで perFilterUntil がフィルターごとの証拠のある境界より古く
      // なっていたら引き戻す。paginationUntil は perFilterUntil の最小値の
      // 1秒下までは許す (それより古いと、applyPerFilterUntil の上限として
      // 引き戻したカーソルまで下げてしまう)。
      try {
        const feed = state && state.feeds && state.feeds[feedId];
        const floors = lastRoundScan
          ? computeMoreScanFloors(lastRoundScan.entries, lastRoundScan.completedRelays, lastRoundScan.filters, lastRoundScan.queriedRelays)
          : null;
        if (feed && Array.isArray(floors) && floors.length) {
          if (Array.isArray(feed.perFilterUntil)) {
            feed.perFilterUntil = feed.perFilterUntil.map((t, i) => {
              const f = floors[i];
              return (typeof f === 'number' && (typeof t !== 'number' || t < f)) ? f : t;
            });
          }
          if (typeof feed.paginationUntil === 'number' && Array.isArray(feed.perFilterUntil)) {
            const cursors = feed.perFilterUntil.filter(t => typeof t === 'number');
            if (cursors.length) {
              const minCursor = Math.min.apply(null, cursors);
              if (feed.paginationUntil < minCursor - 1) feed.paginationUntil = minCursor - 1;
            }
          }
        }
      } catch (e) { }
      cleanupAll();
      // abort リスナーを解除
      try { if (abortListener && controller && controller.signal) controller.signal.removeEventListener('abort', abortListener); } catch (e) { }
      resolve({ appendedCount: appended, totalCount: total });
    };

    // 中断時はクリーンアップ後に Promise を resolve
    abortListener = () => {
      try {
        if (!settled) {
          settled = true;
          try { if (moreProgress) moreProgress.abort(); } catch (e) { }
          cleanupAll();
          try { if (abortListener && controller && controller.signal) controller.signal.removeEventListener('abort', abortListener); } catch (e) { }
          resolve({ appendedCount: 0, totalCount: startListLength });
        }
      } catch (e) { }
    };
    try { controller.signal.addEventListener('abort', abortListener); } catch (e) { }

    let currentFilters = filters;
    let round = 0;
    const maxRounds = (typeof acceptEvent === 'function') ? 5 : 1;

    const runRound = () => {
      if (settled || controller.signal.aborted) {
        finalizeMore();
        return;
      }
      round += 1;
      if (round > 1) {
        try { if (moreProgress) moreProgress.roundStart(); } catch (e) { }
      }
      let roundRawCount = 0;
      let roundMinScannedTs = null;
      const roundRawMap = new Map();
      const roundRelayById = new Map();
      const roundCompletedRelays = new Set();
      let finishedSubs = 0;
      let roundTimer = null;

      const checkRoundDone = () => {
        if (settled) return;
        if (roundTimer) { clearTimeout(roundTimer); roundTimer = null; }
        cleanupAll();

        const rawEvents = Array.from(roundRawMap.values());
        roundRawCount = rawEvents.length;

        // 全リレーから集まった生イベントを新しい順にソートし、上位 eventsFetchLimit 件の時刻を次の境界にする
        rawEvents.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
        const topBatch = rawEvents.slice(0, eventsFetchLimit);

        if (topBatch.length > 0) {
          const lastEv = topBatch[topBatch.length - 1];
          if (typeof lastEv.created_at === 'number') {
            roundMinScannedTs = lastEv.created_at;
          }
        }

        for (const ev of topBatch) {
          if (typeof acceptEvent !== 'function' || acceptEvent(ev)) {
            try { moreBuffer.set(ev.id, ev); } catch (e) { }
            try { if (typeof onCollect === 'function') onCollect(ev); } catch (e) { }
          }
        }

        if (roundMinScannedTs != null) {
          globalMinScannedTs = (globalMinScannedTs == null)
            ? roundMinScannedTs
            : Math.min(globalMinScannedTs, roundMinScannedTs);
        }

        // フィルタ通過イベントが1件以上あるか、リレーからの返却が0件（枯渇）、または最大走査ラウンドに達した場合は完了
        if (moreBuffer.size > 0 || roundRawCount === 0 || round >= maxRounds || controller.signal.aborted || roundMinScannedTs == null) {
          try {
            lastRoundScan = {
              entries: rawEvents.map(ev => ({ ev, relay: roundRelayById.get(ev && ev.id) })),
              completedRelays: roundCompletedRelays,
              filters: currentFilters,
              queriedRelays: relayList.length ? relayList.slice() : (getReadRelays(state.relays) || [])
            };
          } catch (e) { }
          finalizeMore();
        } else {
          // 次のラウンド: until を roundMinScannedTs - 1 に更新してさらに過去を探索
          currentFilters = currentFilters.map(f => {
            const upd = Object.assign({}, f);
            upd.until = roundMinScannedTs - 1;
            return upd;
          });
          runRound();
        }
      };

      if (!relayList.length) {
        let unsubAll = null;
        const doneRelays = new Set();
        const relayCount = 0;
        try {
          const key = (round === 1) ? (feedId + '_more_multi') : (feedId + '_more_multi_' + round);
          unsubAll = subOnce(state, key, currentFilters, (ev, relay, done, meta) => {
            if (meta && meta.error) {
              try { if (moreProgress && relay) moreProgress.error(relay, meta.reason); } catch (e) { }
              return;
            }
            if (ev && ev.id) {
              roundRawMap.set(ev.id, ev);
              if (relay) roundRelayById.set(ev.id, relay);
              try { if (moreProgress && relay) moreProgress.event(relay); } catch (e) { }
            }
            if (done && relay) {
              doneRelays.add(relay);
              roundCompletedRelays.add(relay);
              try { if (moreProgress) moreProgress.done(relay); } catch (e) { }
              if (relayCount === 0 || doneRelays.size >= relayCount) {
                checkRoundDone();
              }
            }
          }, getReadRelays(state.relays));
        } catch (e) { }
        roundTimer = setTimeout(() => {
          checkRoundDone();
        }, perRelayTimeout);
        if (typeof unsubAll === 'function') perRelayUnsubs.add(unsubAll);
        return;
      }

      const expected = relayList.length;
      relayList.forEach(relay => {
        try {
          const key = (round === 1) ? (feedId + '_more_' + relay) : (feedId + '_more_' + relay + '_' + round);
          const unsub = subOnce(state, key, currentFilters, (ev, r, done, meta) => {
            if (meta && meta.error) {
              try { if (moreProgress) moreProgress.error(relay, meta.reason); } catch (e) { }
              return;
            }
            if (ev && ev.id) {
              roundRawMap.set(ev.id, ev);
              // onevent は relay を渡さないためクロージャで帰属させる
              roundRelayById.set(ev.id, relay);
              try { if (moreProgress) moreProgress.event(relay); } catch (e) { }
            }
            if (done) {
              roundCompletedRelays.add(relay);
              try { if (moreProgress) moreProgress.done(relay); } catch (e) { }
              finishedSubs += 1;
              if (finishedSubs >= expected) {
                checkRoundDone();
              }
            }
          }, [relay]);
          if (typeof unsub === 'function') perRelayUnsubs.add(unsub);
        } catch (e) {
          try { if (moreProgress) moreProgress.error(relay); } catch (ee) { }
          finishedSubs += 1;
          if (finishedSubs >= expected) checkRoundDone();
        }
      });

      roundTimer = setTimeout(() => {
        checkRoundDone();
      }, perRelayTimeout);
    };

    runRound();
  });
  // 呼び出し側が abort できるよう controller を返却 Promise に付与
  try { p.controller = controller; } catch (e) { }
  if (inFlightMap) {
    inFlightMap.set(feedId, p);
    const release = () => {
      if (inFlightMap.get(feedId) === p) inFlightMap.delete(feedId);
      if (inFlightMap.size === 0) moreInFlightByState.delete(state);
    };
    p.then(release, release);
  }
  return p;
}
