// ============================================================================
// 投稿検索モーダル（Argus / search.yabu.me、NIP-50 WebSocket）
// HTTP API は CORS ヘッダーを返さないため、ブラウザからは WebSocket を使う。
// ============================================================================

import { t } from '../utils/i18n.js';
import { renderEvent } from './renderers/post-renderer.js';
import { loadProfile } from '../features/profile/profile.js';
import { bringModalToFront } from './setup/modal-helper.js';

export const SEARCH_RELAY_URL = 'wss://search.yabu.me/';
export const SEARCH_SITE_URL = 'https://search.yabu.me/';
// 1 ページ 20 件。続きはスクロールで offset を進めて読む
// （本家 search.yabu.me と同じ件数・見せ方）。
export const SEARCH_LIMIT = 20;
// Argus の sort 文法（sort:newest / sort:relevance / sort:top）。
// 反応順は top（反応数順）。hot は勢い順で別物なので使わない。
export const SEARCH_SORTS = ['newest', 'relevance', 'top'];
export const DEFAULT_SEARCH_SORT = 'newest';
const SEARCH_TIMEOUT_MS = 10000;

/**
 * 検索クエリから NIP-50 フィルタを作る。空クエリは null。
 * Argus は全フィルタに search 必須。
 */
export function normalizeSearchSort(sort) {
  return SEARCH_SORTS.includes(sort) ? sort : DEFAULT_SEARCH_SORT;
}

/** 検索文中の sort: / offset: は UI 側の指定で上書きする（競合回避）。 */
function cleanSearchQuery(query) {
  return (typeof query === 'string' ? query : '')
    .replace(/(^|\s)(sort|offset):\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildSearchFilter(query, limit = SEARCH_LIMIT, sort = DEFAULT_SEARCH_SORT, offset = 0) {
  const q = cleanSearchQuery(query);
  if (!q) return null;
  const lim = Math.max(1, Math.min(100, Math.floor(limit) || SEARCH_LIMIT));
  // offset 文法は /api/query/parse で確認済み（canonical: "… sort:newest offset:20"）。
  // offset 指定の REQ は一度きりで CLOSED が返る（新着購読にはならない）。
  const off = Math.max(0, Math.floor(offset) || 0);
  const search = `${q} sort:${normalizeSearchSort(sort)}` + (off > 0 ? ` offset:${off}` : '');
  return { search, kinds: [1], limit: lim };
}

/** COUNT 用フィルタ（並び・位置は件数に関係ないので付けない）。 */
export function buildCountFilter(query) {
  const q = cleanSearchQuery(query);
  if (!q) return null;
  return { search: q, kinds: [1] };
}

/**
 * 詳細検索の条件を Argus 文法に変換して基本クエリへ足す。
 * 文法は /api/query/parse で確認済み:
 *   -語 / #タグ / since:YYYY-MM-DD / until:YYYY-MM-DD /
 *   has:image / has:video / has:url / -is:bot / likes:>=N
 */
export function composeAdvancedQuery(base, adv = {}) {
  const parts = [];
  const q = (typeof base === 'string' ? base : '').trim();
  if (q) parts.push(q);
  const words = (v) => (typeof v === 'string' ? v : '').split(/\s+/).map(w => w.trim()).filter(Boolean);
  for (const w of words(adv.exclude)) parts.push('-' + w.replace(/^-+/, ''));
  for (const w of words(adv.tag)) parts.push('#' + w.replace(/^#+/, ''));
  const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);
  if (date(adv.since)) parts.push('since:' + adv.since);
  if (date(adv.until)) parts.push('until:' + adv.until);
  if (adv.image) parts.push('has:image');
  if (adv.video) parts.push('has:video');
  if (adv.url) parts.push('has:url');
  if (adv.noBot) parts.push('-is:bot');
  const likes = Math.floor(Number(adv.likes));
  if (Number.isFinite(likes) && likes > 0) parts.push('likes:>=' + likes);
  return parts.join(' ');
}

/**
 * 本家 search.yabu.me へのリンク。入力中の条件（キーワード＋詳細＋並び）を
 * #q= に付けて、同じ検索を向こうでも続けられるようにする。
 * 条件が無ければトップへのリンク。
 */
export function buildSearchExternalUrl(query, sort = DEFAULT_SEARCH_SORT) {
  const q = cleanSearchQuery(query);
  if (!q) return SEARCH_SITE_URL;
  return SEARCH_SITE_URL + '#q=' + encodeURIComponent(`${q} sort:${normalizeSearchSort(sort)}`);
}

/**
 * Argus へ検索 REQ を送り、EOSE で結果を返す。
 * live（新しい順のみ）なら EOSE 後も購読を維持し、新着 EVENT を
 * onEvent へ渡す（重複は除く）。stop() で CLOSE して切断する。
 * 戻り値: { promise, stop }
 *   promise: { events, closedMessage: CLOSED の理由 or null, live: 購読継続中か }
 */
export function startArgusSearch(query, { WebSocketImpl, timeoutMs = SEARCH_TIMEOUT_MS, limit = SEARCH_LIMIT, sort = DEFAULT_SEARCH_SORT, offset = 0, live = false, onEvent, onLiveClosed } = {}) {
  const filter = buildSearchFilter(query, limit, sort, offset);
  // offset ページは一度きり（サーバも購読にしない）。新着は先頭ページだけ。
  const wantLive = !!live && normalizeSearchSort(sort) === 'newest' && !(Math.floor(offset) > 0);
  if (!filter) return { promise: Promise.resolve({ events: [], closedMessage: null, live: false }), stop: () => { } };
  const WS = WebSocketImpl || (typeof WebSocket !== 'undefined' ? WebSocket : null);
  if (!WS) return { promise: Promise.reject(new Error('websocket_unavailable')), stop: () => { } };

  let ws = null;
  let subId = null;
  let stopped = false;
  let forceSettle = null;
  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (ws) {
      try { ws.send(JSON.stringify(['CLOSE', subId])); } catch (e) { }
      try { ws.close(); } catch (e) { }
    }
    if (forceSettle) forceSettle();
  };

  const promise = new Promise((resolve, reject) => {
    subId = 'nokakoi-search-' + Math.random().toString(36).slice(2, 10);
    const byId = new Map();
    let settled = false;
    let eoseSeen = false;
    try {
      ws = new WS(SEARCH_RELAY_URL);
    } catch (e) {
      reject(e);
      return;
    }

    const sorted = () => {
      const events = Array.from(byId.values());
      // 関連度順・反応順はサーバの並びが答えなので、日付で並べ直さない
      if (normalizeSearchSort(sort) !== 'newest') return events;
      return events.sort((a, b) => (Number(b.created_at) || 0) - (Number(a.created_at) || 0));
    };
    // EOSE 前の確定: live でなければ切断する
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (!value.live) stop();
      fn(value);
    };
    // 購読が終わった（CLOSED / 切断）: EOSE 前なら結果として返し、後なら通知
    const subscriptionEnded = (message) => {
      if (!eoseSeen) {
        if (byId.size > 0) finish(resolve, { events: sorted(), closedMessage: message || null, live: false });
        else if (message) finish(resolve, { events: [], closedMessage: message, live: false });
        else finish(reject, new Error('search_connection_closed'));
      } else if (!stopped) {
        stopped = true;
        try { ws.close(); } catch (e) { }
        if (typeof onLiveClosed === 'function') onLiveClosed(message || null);
      }
    };
    // EOSE 前に stop() されたら部分結果で確定させる（await が残らないように）
    forceSettle = () => finish(resolve, { events: sorted(), closedMessage: null, live: false });
    const timer = setTimeout(() => {
      // 部分結果があればそれを返し、無ければタイムアウトとして扱う
      if (byId.size > 0) finish(resolve, { events: sorted(), closedMessage: null, live: false });
      else finish(reject, new Error('search_timeout'));
    }, timeoutMs);

    ws.onopen = () => {
      if (stopped) return;
      try {
        ws.send(JSON.stringify(['REQ', subId, filter]));
      } catch (e) {
        finish(reject, e);
      }
    };
    ws.onmessage = (msg) => {
      if (stopped) return;
      let data;
      try { data = JSON.parse(msg.data); } catch (e) { return; }
      if (!Array.isArray(data)) return;
      const [type, id, payload] = data;
      if (type === 'EVENT' && id === subId && payload && payload.id) {
        if (byId.has(payload.id)) return; // 重複は除く
        byId.set(payload.id, payload);
        if (eoseSeen && typeof onEvent === 'function') onEvent(payload);
      } else if (type === 'EOSE' && id === subId) {
        eoseSeen = true;
        finish(resolve, { events: sorted(), closedMessage: null, live: wantLive });
      } else if (type === 'CLOSED' && id === subId) {
        subscriptionEnded(typeof payload === 'string' ? payload : '');
      }
    };
    ws.onerror = () => {
      if (!eoseSeen && byId.size === 0) finish(reject, new Error('search_connection_error'));
      else subscriptionEnded(null);
    };
    ws.onclose = () => {
      if (stopped) return;
      subscriptionEnded(null);
    };
  });
  return { promise, stop };
}

/** 1 回だけ検索して EOSE で切断する（新着購読なし）。 */
export function searchArgus(query, options = {}) {
  return startArgusSearch(query, { ...options, live: false }).promise;
}

/**
 * 一致件数（概数）を COUNT で取る。取れなければ null（表示は件数だけになる）。
 * 検索本体とは別接続の 1 回きりで、新着購読とは競合しない。
 */
export function startCountArgus(query, { WebSocketImpl, timeoutMs = SEARCH_TIMEOUT_MS } = {}) {
  const filter = buildCountFilter(query);
  if (!filter) return { promise: Promise.resolve(null), stop: () => { } };
  const WS = WebSocketImpl || (typeof WebSocket !== 'undefined' ? WebSocket : null);
  if (!WS) return { promise: Promise.resolve(null), stop: () => { } };
  let finishCount = null;
  const promise = new Promise((resolve) => {
    const countId = 'nokakoi-count-' + Math.random().toString(36).slice(2, 10);
    let ws = null;
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ws) { try { ws.close(); } catch (e) { } }
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    finishCount = finish;
    try {
      ws = new WS(SEARCH_RELAY_URL);
    } catch (e) {
      finish(null);
      return;
    }
    ws.onopen = () => {
      try { ws.send(JSON.stringify(['COUNT', countId, filter])); } catch (e) { finish(null); }
    };
    ws.onmessage = (msg) => {
      let data;
      try { data = JSON.parse(msg.data); } catch (e) { return; }
      if (!Array.isArray(data)) return;
      const [type, id, payload] = data;
      if (type === 'COUNT' && id === countId) {
        const count = payload && Number(payload.count);
        finish(Number.isFinite(count) && count >= 0 ? Math.floor(count) : null);
      } else if (type === 'CLOSED' && id === countId) {
        finish(null);
      }
    };
    ws.onerror = () => finish(null);
    ws.onclose = () => finish(null);
  });
  return { promise, stop: () => { if (finishCount) finishCount(null); } };
}

export function countArgus(query, options = {}) {
  return startCountArgus(query, options).promise;
}

let _context = null;
let _searchSeq = 0;
let _lastEvents = [];
let _liveStop = null;
// 進行中の検索・総数・続き読み込みの停止用（閉じる／再検索で旧接続を残さない）
let _searchStop = null;
let _countStop = null;
let _loadMoreStop = null;
const LIVE_MAX_EVENTS = 200;
// 続き読み込みの状態。nextOffset はサーバから受け取った件数の累計で、
// 新着で先頭に足した分は含めない（新着と競合しないため）。
let _page = null; // { query, sort, nextOffset, total, hasMore, loadingMore, loadFailed }
let _sort = DEFAULT_SEARCH_SORT;
// 新着スイッチも並び替えと同じく記憶する。閉じる・並び替え・切断では
// 購読だけ止めて設定は残し、次に新しい順で検索したとき再開する。
let _live = false;
try {
  _sort = normalizeSearchSort(localStorage.getItem('nokakoi.searchSort'));
  _live = localStorage.getItem('nokakoi.searchLive') === '1';
} catch (e) { }

export function getSearchSort() { return _sort; }
export function getSearchLive() { return _live; }

function els() {
  return {
    modal: document.getElementById('searchModal'),
    input: document.getElementById('searchModalInput'),
    status: document.getElementById('searchModalStatus'),
    results: document.getElementById('searchModalResults'),
    toggleBtn: document.getElementById('searchToggleBtn'),
    sortBtns: Array.from(document.querySelectorAll('.search-modal-sort-btn')),
    advToggle: document.getElementById('searchAdvToggle'),
    advPanel: document.getElementById('searchAdvPanel'),
    advExternal: document.getElementById('searchAdvExternal'),
    liveToggle: document.getElementById('searchLiveToggle')
  };
}

export function isSearchModalOpen() {
  const { modal } = els();
  return !!(modal && !modal.hidden);
}

export function openSearchModal() {
  const { modal, input, toggleBtn } = els();
  if (!modal) return false;
  modal.hidden = false;
  syncLiveToggle(); // 記憶した新着設定を表示へ反映
  try { bringModalToFront(modal); } catch (e) { }
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'true');
  if (input) {
    try { input.focus({ preventScroll: true }); } catch (e) { input.focus(); }
    if (typeof input.select === 'function' && input.value) input.select();
  }
  return true;
}

export function closeSearchModal() {
  const { modal, toggleBtn } = els();
  if (!modal) return false;
  modal.hidden = true;
  _searchSeq++; // 進行中の検索結果を捨てる
  const wasLive = !!_liveStop;
  stopLive(); // 閉じたら新着購読は切断（スイッチ設定は記憶したまま）
  stopPendingSearch(); // 非ライブの検索・総数・続き読み込みも切断する
  // 開き直したとき「新着受信中」と嘘にならないよう件数表示へ戻す
  if (wasLive && _lastEvents.length > 0) setCountStatus(false);
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
  return true;
}

/** 新着購読を止める。スイッチ設定（_live）は変えない。 */
function stopLive() {
  if (_liveStop) {
    const stop = _liveStop;
    _liveStop = null;
    try { stop(); } catch (e) { }
  }
}

/** 進行中の検索・総数・続き読み込みを止める（新着購読は stopLive 側）。 */
function stopPendingSearch() {
  const stops = [_searchStop, _countStop, _loadMoreStop];
  _searchStop = null;
  _countStop = null;
  _loadMoreStop = null;
  for (const stop of stops) {
    if (stop) { try { stop(); } catch (e) { } }
  }
}

function liveWanted() {
  return _live && _sort === 'newest';
}

/** 新着スイッチは新しい順のときだけ使える。表示は記憶した設定どおり。 */
function syncLiveToggle() {
  const { liveToggle } = els();
  if (!liveToggle) return;
  liveToggle.checked = _live;
  liveToggle.disabled = _sort !== 'newest';
  const label = liveToggle.closest('.search-modal-live');
  if (label) label.classList.toggle('is-disabled', liveToggle.disabled);
}

function syncSortButtons() {
  for (const btn of els().sortBtns) {
    const active = btn.dataset.sort === _sort;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-checked', active ? 'true' : 'false');
  }
}

function setStatus(text) {
  const { status } = els();
  if (status) status.textContent = text || '';
}

function renderOne(ev) {
  if (!_context) return null;
  const settings = typeof _context.getSettings === 'function' ? _context.getSettings() : _context.settings;
  try {
    return renderEvent(
      _context.state,
      ev,
      _context.nip19,
      { ...(settings || {}) },
      _context.settingsManager,
      _context.reactToEvent,
      _context.replyToEvent,
      _context.repostEvent
    );
  } catch (e) { return null; }
}

function renderResults(events) {
  const { results } = els();
  if (!results || !_context) return;
  const scrollTop = results.scrollTop;
  results.innerHTML = '';
  for (const ev of events) {
    const node = renderOne(ev);
    if (node) results.appendChild(node);
  }
  syncMoreRow();
  results.scrollTop = scrollTop;
}

/** 結果末尾の「続きを読む」行。スクロールでも押しても次ページを読む。 */
function syncMoreRow() {
  const { results } = els();
  if (!results) return;
  let row = results.querySelector('.search-modal-more');
  if (!_page || !_page.hasMore) {
    if (row) row.remove();
    return;
  }
  if (!row) {
    row = document.createElement('div');
    row.className = 'search-modal-more';
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'secondary search-modal-more-btn';
    btn.addEventListener('click', () => loadMore());
    row.appendChild(btn);
    results.appendChild(row);
  } else if (row !== results.lastElementChild) {
    results.appendChild(row); // 常に末尾へ
  }
  const btn = row.querySelector('.search-modal-more-btn');
  if (btn) {
    const key = _page.loadingMore ? 'search.loading_more'
      : _page.loadFailed ? 'search.load_more_retry' : 'search.load_more';
    const label = t(key);
    btn.textContent = label !== key ? label : '…';
    btn.disabled = !!_page.loadingMore;
  }
}

function formatCount(n) {
  try { return Number(n).toLocaleString(); } catch (e) { return String(n); }
}

function setCountStatus(live) {
  const count = formatCount(_lastEvents.length);
  const total = _page && _page.total != null ? formatCount(_page.total) : null;
  const hasMore = !!(_page && _page.hasMore);
  let key;
  if (live) key = total != null ? 'search.live_receiving_total' : 'search.live_receiving';
  else if (total != null) key = hasMore ? 'search.results_count_total_more' : 'search.results_count_total';
  else key = hasMore ? 'search.results_count_more' : 'search.results_count';
  const label = t(key, { count, total: total || '' });
  setStatus(label !== key ? label : (total != null ? `${count} / ~${total}` : `${count}`));
}

/** 新着 1 件を結果の先頭へ足す（重複除去・上限で末尾を落とす）。 */
function prependLiveEvent(ev, seq) {
  if (seq !== _searchSeq || !isSearchModalOpen()) return;
  if (_lastEvents.some(e => e.id === ev.id)) return;
  _lastEvents.unshift(ev);
  const { results } = els();
  if (results) {
    const node = renderOne(ev);
    if (node) {
      // 下を読んでいる最中に画面が跳ねないようスクロール位置を保つ
      const keepScroll = results.scrollTop > 0;
      const before = results.scrollHeight;
      results.prepend(node);
      if (keepScroll) results.scrollTop += results.scrollHeight - before;
      // 未知の作者はプロフィール取得後にその行だけ出し直す
      if (_context && _context.state && ev.pubkey) {
        const prof = _context.state.profiles && _context.state.profiles.get(ev.pubkey);
        if (!prof || !prof.loaded) {
          loadProfile(_context.state, ev.pubkey).then(() => {
            if (seq === _searchSeq && node.isConnected) {
              const fresh = renderOne(ev);
              if (fresh) node.replaceWith(fresh);
            }
          }).catch(() => { });
        }
      }
    }
    // 続き読み込みで増えた分は落とさない（offset とずれるため）。
    // 末尾の「続きを読む」行は消さず、最後の投稿行を落とす。
    const cap = Math.max(LIVE_MAX_EVENTS, (_page ? _page.nextOffset : 0) + 50);
    while (_lastEvents.length > cap) {
      _lastEvents.pop();
      const rows = results.querySelectorAll('.event');
      const last = rows[rows.length - 1];
      if (last) last.remove();
    }
  } else if (_lastEvents.length > LIVE_MAX_EVENTS) {
    _lastEvents.length = LIVE_MAX_EVENTS;
  }
  setCountStatus(true);
}

function readAdvanced() {
  const val = (id) => { const el = document.getElementById(id); return el ? el.value : ''; };
  const chk = (id) => { const el = document.getElementById(id); return !!(el && el.checked); };
  return {
    exclude: val('searchAdvExclude'), tag: val('searchAdvTag'),
    since: val('searchAdvSince'), until: val('searchAdvUntil'),
    likes: val('searchAdvLikes'),
    image: chk('searchAdvImage'), video: chk('searchAdvVideo'),
    url: chk('searchAdvUrl'), noBot: chk('searchAdvNoBot')
  };
}

function currentQuery() {
  const { input } = els();
  return composeAdvancedQuery(input ? input.value : '', readAdvanced());
}

/** 詳細パネル下部の本家リンクを、入力中の条件に追従させる。 */
function syncExternalLink() {
  const { advExternal } = els();
  if (advExternal) advExternal.href = buildSearchExternalUrl(currentQuery(), _sort);
}

/** 未知の作者プロフィールを取得して名前を出し直す（失敗しても結果は残る）。 */
function refreshProfiles(events, seq) {
  if (!_context || !_context.state || events.length === 0) return;
  const unknown = [...new Set(events.map(ev => ev.pubkey).filter(Boolean))]
    .filter(pk => {
      const prof = _context.state.profiles && _context.state.profiles.get(pk);
      return !prof || !prof.loaded;
    });
  if (unknown.length === 0) return;
  Promise.allSettled(unknown.map(pk => loadProfile(_context.state, pk))).then(() => {
    if (seq === _searchSeq && isSearchModalOpen()) renderResults(_lastEvents);
  }).catch(() => { });
}

async function runSearch() {
  const query = currentQuery();
  if (!query) return;
  stopLive(); // 前の購読は止めてから探し直す（スイッチ設定は保つ）
  stopPendingSearch(); // 前の検索・総数・続き読み込みの接続も残さない
  const seq = ++_searchSeq;
  const live = liveWanted();
  _page = { query, sort: _sort, nextOffset: 0, total: null, hasMore: false, loadingMore: false, loadFailed: false, resultsReady: false };
  const page = _page;
  setStatus(t('search.searching'));
  // 総数（概数）は別接続で並行に取り、届いたら件数表示へ足す。
  // 検索結果が届く前に総数だけ来ても「検索中…」を前回の件数で上書きしない
  const countHandle = startCountArgus(query);
  _countStop = countHandle.stop;
  countHandle.promise.then((total) => {
    if (_countStop === countHandle.stop) _countStop = null;
    if (seq !== _searchSeq || _page !== page || total == null) return;
    page.total = total;
    if (page.nextOffset >= total) page.hasMore = false;
    syncMoreRow();
    if (page.resultsReady && _lastEvents.length > 0) setCountStatus(!!_liveStop);
  }).catch(() => { });
  const handle = startArgusSearch(query, {
    sort: _sort,
    live,
    onEvent: (ev) => prependLiveEvent(ev, seq),
    onLiveClosed: () => {
      if (seq !== _searchSeq) return;
      _liveStop = null; // 設定は残す。次の検索で再開を試みる
      const label = t('search.live_stopped', { count: _lastEvents.length });
      setStatus(label !== 'search.live_stopped' ? label : `${_lastEvents.length}`);
    }
  });
  _searchStop = handle.stop;
  if (live) _liveStop = handle.stop;
  let outcome;
  try {
    outcome = await handle.promise;
  } catch (e) {
    if (_searchStop === handle.stop) _searchStop = null;
    if (seq !== _searchSeq) return;
    _liveStop = null;
    stopLive();
    _lastEvents = [];
    page.hasMore = false;
    page.resultsReady = true;
    renderResults([]);
    setStatus(t('search.error'));
    return;
  }
  if (_searchStop === handle.stop) _searchStop = null;
  if (seq !== _searchSeq) return;
  page.resultsReady = true;
  _lastEvents = outcome.events;
  page.nextOffset = outcome.events.length;
  page.hasMore = outcome.events.length >= SEARCH_LIMIT
    && (page.total == null || page.nextOffset < page.total);
  renderResults(_lastEvents);
  if (!outcome.live) _liveStop = null;
  if (outcome.closedMessage && /rate/i.test(outcome.closedMessage)) {
    page.hasMore = false;
    syncMoreRow();
    stopLive();
    setStatus(t('search.rate_limited'));
  } else if (_lastEvents.length === 0 && !outcome.live) {
    setStatus(t('search.no_results'));
  } else {
    setCountStatus(outcome.live);
  }
  refreshProfiles(_lastEvents, seq);
}

/**
 * 次の 20 件を offset で読んで末尾へ足す。
 * 新着購読（先頭ページ）とは別接続の 1 回きりで、offset は
 * サーバから受け取った累計だけを進めるので新着と競合しない。
 */
export async function loadMore() {
  const page = _page;
  if (!page || !page.hasMore || page.loadingMore || !isSearchModalOpen()) return;
  const seq = _searchSeq;
  page.loadingMore = true;
  page.loadFailed = false;
  syncMoreRow();
  const handle = startArgusSearch(page.query, { sort: page.sort, offset: page.nextOffset });
  _loadMoreStop = handle.stop;
  let outcome;
  try {
    outcome = await handle.promise;
  } catch (e) {
    if (_loadMoreStop === handle.stop) _loadMoreStop = null;
    if (_page === page) {
      page.loadingMore = false;
      page.loadFailed = seq === _searchSeq;
      syncMoreRow();
    }
    return;
  }
  if (_loadMoreStop === handle.stop) _loadMoreStop = null;
  if (seq !== _searchSeq || _page !== page) {
    // 通信中に閉じた／再検索した。同じページが残っている場合は
    // 「読み込み中…」のまま固まらないよう必ず解除する
    if (_page === page) {
      page.loadingMore = false;
      syncMoreRow();
    }
    return;
  }
  page.loadingMore = false;
  if (outcome.closedMessage && /rate/i.test(outcome.closedMessage) && outcome.events.length === 0) {
    page.loadFailed = true;
    syncMoreRow();
    setStatus(t('search.rate_limited'));
    return;
  }
  // offset は受け取った件数ぶん進める（重複で表示が増えなくても位置は進む）
  page.nextOffset += outcome.events.length;
  page.hasMore = outcome.events.length >= SEARCH_LIMIT
    && (page.total == null || page.nextOffset < page.total);
  const known = new Set(_lastEvents.map(ev => ev.id));
  const fresh = outcome.events.filter(ev => !known.has(ev.id));
  _lastEvents = _lastEvents.concat(fresh);
  const { results } = els();
  if (results) {
    const row = results.querySelector('.search-modal-more');
    for (const ev of fresh) {
      const node = renderOne(ev);
      if (!node) continue;
      if (row) results.insertBefore(node, row);
      else results.appendChild(node);
    }
  }
  syncMoreRow();
  // 新着購読が実際に続いているときだけ「新着受信中」と出す
  // （切断・タイムアウト後に設定だけで戻さない）
  setCountStatus(!!_liveStop);
  refreshProfiles(fresh, seq);
}

/**
 * context: { state, nip19, getSettings|settings, settingsManager,
 *            reactToEvent, replyToEvent, repostEvent }
 */
export function setupSearchModal(context) {
  _context = context || _context;
  const { modal, input, toggleBtn } = els();
  if (!modal || modal.dataset.searchBound === '1') return;
  modal.dataset.searchBound = '1';

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      if (isSearchModalOpen()) closeSearchModal();
      else openSearchModal();
    });
  }

  const form = document.getElementById('searchModalForm');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runSearch();
    });
  }
  if (input) {
    input.addEventListener('input', () => syncExternalLink());
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeSearchModal();
      }
    });
  }

  syncSortButtons();
  syncLiveToggle();
  for (const btn of els().sortBtns) {
    btn.addEventListener('click', () => {
      const next = normalizeSearchSort(btn.dataset.sort);
      if (next === _sort) return;
      _sort = next;
      try { localStorage.setItem('nokakoi.searchSort', _sort); } catch (e) { }
      syncSortButtons();
      syncExternalLink();
      // 新着は新しい順だけ。ほかの並びでは購読を止める（設定は記憶したまま）
      if (_sort !== 'newest') stopLive();
      syncLiveToggle();
      // 検索語があれば新しい並びで探し直す
      if (currentQuery()) runSearch();
    });
  }

  const { liveToggle } = els();
  if (liveToggle) {
    liveToggle.addEventListener('change', () => {
      _live = liveToggle.checked;
      try { localStorage.setItem('nokakoi.searchLive', _live ? '1' : '0'); } catch (e) { }
      if (_live) {
        // ON: 条件があれば購読付きで探し直す（無ければ次の検索から）
        if (currentQuery()) runSearch();
      } else {
        stopLive();
        if (_lastEvents.length > 0) setCountStatus(false);
      }
    });
  }

  const { advToggle, advPanel } = els();
  if (advPanel) {
    advPanel.addEventListener('input', () => syncExternalLink());
    advPanel.addEventListener('change', () => syncExternalLink());
  }
  syncExternalLink();
  if (advToggle && advPanel) {
    advToggle.addEventListener('click', () => {
      advPanel.hidden = !advPanel.hidden;
      advToggle.setAttribute('aria-expanded', advPanel.hidden ? 'false' : 'true');
      advToggle.classList.toggle('is-active', !advPanel.hidden);
    });
  }
  const advClear = document.getElementById('searchAdvClear');
  if (advClear) {
    advClear.addEventListener('click', () => {
      for (const id of ['searchAdvExclude','searchAdvTag','searchAdvSince','searchAdvUntil','searchAdvLikes']) {
        const el = document.getElementById(id); if (el) el.value = '';
      }
      for (const id of ['searchAdvImage','searchAdvVideo','searchAdvUrl','searchAdvNoBot']) {
        const el = document.getElementById(id); if (el) el.checked = false;
      }
      syncExternalLink();
    });
  }

  // 結果の下の方までスクロールしたら続きを読む
  const { results } = els();
  if (results) {
    results.addEventListener('scroll', () => {
      if (!_page || !_page.hasMore || _page.loadingMore) return;
      const remain = results.scrollHeight - results.scrollTop - results.clientHeight;
      if (remain < 300) loadMore();
    }, { passive: true });
  }

  const closeBtn = document.getElementById('searchModalClose');
  if (closeBtn) closeBtn.addEventListener('click', () => closeSearchModal());

  // 背景タップで閉じる
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeSearchModal();
  });
}
