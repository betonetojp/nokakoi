// ============================================================================
// 投稿検索モーダル（Argus / search.yabu.me、NIP-50 WebSocket）
// HTTP API は CORS ヘッダーを返さないため、ブラウザからは WebSocket を使う。
// ============================================================================

import { t } from '../utils/i18n.js';
import { renderEvent } from './renderers/post-renderer.js';
import { loadProfile } from '../features/profile/profile.js';
import { bringModalToFront } from './setup/modal-helper.js';

export const SEARCH_RELAY_URL = 'wss://search.yabu.me/';
export const SEARCH_LIMIT = 50;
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

export function buildSearchFilter(query, limit = SEARCH_LIMIT, sort = DEFAULT_SEARCH_SORT) {
  // 検索文中の sort: は UI の並び替えで上書きする（競合エラー回避）
  const q = (typeof query === 'string' ? query : '')
    .replace(/(^|\s)sort:\S+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!q) return null;
  const lim = Math.max(1, Math.min(100, Math.floor(limit) || SEARCH_LIMIT));
  return { search: `${q} sort:${normalizeSearchSort(sort)}`, kinds: [1], limit: lim };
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

export function buildExternalSearchUrl(query) {
  const q = (typeof query === 'string' ? query : '').trim();
  return q ? 'https://search.yabu.me/#q=' + encodeURIComponent(q) : 'https://search.yabu.me/';
}

/**
 * Argus へ検索 REQ を送り、EOSE で結果を返す。
 * live（新しい順のみ）なら EOSE 後も購読を維持し、新着 EVENT を
 * onEvent へ渡す（重複は除く）。stop() で CLOSE して切断する。
 * 戻り値: { promise, stop }
 *   promise: { events, closedMessage: CLOSED の理由 or null, live: 購読継続中か }
 */
export function startArgusSearch(query, { WebSocketImpl, timeoutMs = SEARCH_TIMEOUT_MS, limit = SEARCH_LIMIT, sort = DEFAULT_SEARCH_SORT, live = false, onEvent, onLiveClosed } = {}) {
  const filter = buildSearchFilter(query, limit, sort);
  const wantLive = !!live && normalizeSearchSort(sort) === 'newest';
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

let _context = null;
let _searchSeq = 0;
let _lastEvents = [];
let _liveStop = null;
const LIVE_MAX_EVENTS = 200;
let _sort = DEFAULT_SEARCH_SORT;
try {
  _sort = normalizeSearchSort(localStorage.getItem('nokakoi.searchSort'));
} catch (e) { }

export function getSearchSort() { return _sort; }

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
    externalLink: document.getElementById('searchExternalLink'),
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
  stopLive(true); // 閉じたら新着購読も切断
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
  return true;
}

/** 新着購読を止める。uncheck ならスイッチも OFF に戻す。 */
function stopLive(uncheck = false) {
  if (_liveStop) {
    const stop = _liveStop;
    _liveStop = null;
    try { stop(); } catch (e) { }
  }
  if (uncheck) {
    const { liveToggle } = els();
    if (liveToggle) liveToggle.checked = false;
  }
}

function liveWanted() {
  const { liveToggle } = els();
  return !!(liveToggle && liveToggle.checked && _sort === 'newest');
}

/** 新着スイッチは新しい順のときだけ使える。 */
function syncLiveToggle() {
  const { liveToggle } = els();
  if (!liveToggle) return;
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
  results.innerHTML = '';
  for (const ev of events) {
    const node = renderOne(ev);
    if (node) results.appendChild(node);
  }
}

function setCountStatus(live) {
  const key = live ? 'search.live_receiving' : 'search.results_count';
  const label = t(key, { count: _lastEvents.length });
  setStatus(label !== key ? label : `${_lastEvents.length}`);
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
    while (_lastEvents.length > LIVE_MAX_EVENTS) {
      _lastEvents.pop();
      if (results.lastElementChild) results.lastElementChild.remove();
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

function updateExternalLink() {
  const { externalLink } = els();
  if (externalLink) externalLink.href = buildExternalSearchUrl(currentQuery());
}

async function runSearch() {
  const query = currentQuery();
  if (!query) return;
  updateExternalLink();
  stopLive(false); // 前の購読は止めてから探し直す（スイッチ状態は保つ）
  const seq = ++_searchSeq;
  const live = liveWanted();
  setStatus(t('search.searching'));
  const handle = startArgusSearch(query, {
    sort: _sort,
    live,
    onEvent: (ev) => prependLiveEvent(ev, seq),
    onLiveClosed: () => {
      if (seq !== _searchSeq) return;
      _liveStop = null;
      const { liveToggle } = els();
      if (liveToggle) liveToggle.checked = false;
      const label = t('search.live_stopped', { count: _lastEvents.length });
      setStatus(label !== 'search.live_stopped' ? label : `${_lastEvents.length}`);
    }
  });
  if (live) _liveStop = handle.stop;
  let outcome;
  try {
    outcome = await handle.promise;
  } catch (e) {
    if (seq !== _searchSeq) return;
    _liveStop = null;
    stopLive(true);
    _lastEvents = [];
    renderResults([]);
    setStatus(t('search.error'));
    return;
  }
  if (seq !== _searchSeq) return;
  _lastEvents = outcome.events;
  renderResults(_lastEvents);
  if (!outcome.live) _liveStop = null;
  if (outcome.closedMessage && /rate/i.test(outcome.closedMessage)) {
    stopLive(true);
    setStatus(t('search.rate_limited'));
  } else if (_lastEvents.length === 0 && !outcome.live) {
    setStatus(t('search.no_results'));
  } else {
    setCountStatus(outcome.live);
  }
  // 未知の作者プロフィールを取得して名前を出し直す（失敗しても結果は残る）
  if (_context && _context.state && _lastEvents.length > 0) {
    const unknown = [...new Set(_lastEvents.map(ev => ev.pubkey).filter(Boolean))]
      .filter(pk => {
        const prof = _context.state.profiles && _context.state.profiles.get(pk);
        return !prof || !prof.loaded;
      });
    if (unknown.length > 0) {
      Promise.allSettled(unknown.map(pk => loadProfile(_context.state, pk))).then(() => {
        if (seq === _searchSeq && isSearchModalOpen()) renderResults(_lastEvents);
      }).catch(() => { });
    }
  }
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
      // 新着は新しい順だけ。ほかの並びでは購読を止めてスイッチも戻す
      if (_sort !== 'newest') stopLive(true);
      syncLiveToggle();
      // 検索語があれば新しい並びで探し直す
      if (currentQuery()) runSearch();
    });
  }

  const { liveToggle } = els();
  if (liveToggle) {
    liveToggle.addEventListener('change', () => {
      if (liveToggle.checked) {
        // ON: 条件があれば購読付きで探し直す（無ければ次の検索から）
        if (currentQuery()) runSearch();
      } else {
        stopLive(false);
        if (_lastEvents.length > 0) setCountStatus(false);
      }
    });
  }

  const { advToggle, advPanel } = els();
  if (advToggle && advPanel) {
    advToggle.addEventListener('click', () => {
      advPanel.hidden = !advPanel.hidden;
      advToggle.setAttribute('aria-expanded', advPanel.hidden ? 'false' : 'true');
      advToggle.classList.toggle('is-active', !advPanel.hidden);
    });
  }
  for (const id of ['searchAdvExclude','searchAdvTag','searchAdvSince','searchAdvUntil','searchAdvLikes','searchAdvImage','searchAdvVideo','searchAdvUrl','searchAdvNoBot']) {
    const el = document.getElementById(id);
    if (el) { el.addEventListener('input', updateExternalLink); el.addEventListener('change', updateExternalLink); }
  }
  if (input) input.addEventListener('input', updateExternalLink);
  const advClear = document.getElementById('searchAdvClear');
  if (advClear) {
    advClear.addEventListener('click', () => {
      for (const id of ['searchAdvExclude','searchAdvTag','searchAdvSince','searchAdvUntil','searchAdvLikes']) {
        const el = document.getElementById(id); if (el) el.value = '';
      }
      for (const id of ['searchAdvImage','searchAdvVideo','searchAdvUrl','searchAdvNoBot']) {
        const el = document.getElementById(id); if (el) el.checked = false;
      }
      updateExternalLink();
    });
  }
  updateExternalLink();

  const closeBtn = document.getElementById('searchModalClose');
  if (closeBtn) closeBtn.addEventListener('click', () => closeSearchModal());

  // 背景タップで閉じる
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeSearchModal();
  });
}
