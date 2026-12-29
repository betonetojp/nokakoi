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
 * Argus へ 1 回だけ検索 REQ を送り、EOSE で結果を返す。
 * 新着購読は続けない（EOSE で CLOSE して切断）。
 * 戻り値: { events: 新しい順, closedMessage: CLOSED の理由 or null }
 */
export function searchArgus(query, { WebSocketImpl, timeoutMs = SEARCH_TIMEOUT_MS, limit = SEARCH_LIMIT, sort = DEFAULT_SEARCH_SORT } = {}) {
  const filter = buildSearchFilter(query, limit, sort);
  if (!filter) return Promise.resolve({ events: [], closedMessage: null });
  const WS = WebSocketImpl || (typeof WebSocket !== 'undefined' ? WebSocket : null);
  if (!WS) return Promise.reject(new Error('websocket_unavailable'));

  return new Promise((resolve, reject) => {
    const subId = 'nokakoi-search-' + Math.random().toString(36).slice(2, 10);
    const byId = new Map();
    let settled = false;
    let ws;
    try {
      ws = new WS(SEARCH_RELAY_URL);
    } catch (e) {
      reject(e);
      return;
    }

    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ws.send(JSON.stringify(['CLOSE', subId])); } catch (e) { }
      try { ws.close(); } catch (e) { }
      fn(value);
    };
    const sorted = () => {
      const events = Array.from(byId.values());
      // 関連度順・反応順はサーバの並びが答えなので、日付で並べ直さない
      if (normalizeSearchSort(sort) !== 'newest') return events;
      return events.sort((a, b) => (Number(b.created_at) || 0) - (Number(a.created_at) || 0));
    };
    const timer = setTimeout(() => {
      // 部分結果があればそれを返し、無ければタイムアウトとして扱う
      if (byId.size > 0) finish(resolve, { events: sorted(), closedMessage: null });
      else finish(reject, new Error('search_timeout'));
    }, timeoutMs);

    ws.onopen = () => {
      try {
        ws.send(JSON.stringify(['REQ', subId, filter]));
      } catch (e) {
        finish(reject, e);
      }
    };
    ws.onmessage = (msg) => {
      let data;
      try { data = JSON.parse(msg.data); } catch (e) { return; }
      if (!Array.isArray(data)) return;
      const [type, id, payload] = data;
      if (type === 'EVENT' && id === subId && payload && payload.id) {
        if (!byId.has(payload.id)) byId.set(payload.id, payload);
      } else if (type === 'EOSE' && id === subId) {
        finish(resolve, { events: sorted(), closedMessage: null });
      } else if (type === 'CLOSED' && id === subId) {
        const message = typeof payload === 'string' ? payload : '';
        if (byId.size > 0) finish(resolve, { events: sorted(), closedMessage: message || null });
        else finish(resolve, { events: [], closedMessage: message || 'closed' });
      }
    };
    ws.onerror = () => {
      if (byId.size > 0) finish(resolve, { events: sorted(), closedMessage: null });
      else finish(reject, new Error('search_connection_error'));
    };
    ws.onclose = () => {
      if (settled) return;
      if (byId.size > 0) finish(resolve, { events: sorted(), closedMessage: null });
      else finish(reject, new Error('search_connection_closed'));
    };
  });
}

let _context = null;
let _searchSeq = 0;
let _lastEvents = [];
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
    sortBtns: Array.from(document.querySelectorAll('.search-modal-sort-btn'))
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
  if (toggleBtn) toggleBtn.setAttribute('aria-expanded', 'false');
  return true;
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

function renderResults(events) {
  const { results } = els();
  if (!results || !_context) return;
  results.innerHTML = '';
  const settings = typeof _context.getSettings === 'function' ? _context.getSettings() : _context.settings;
  for (const ev of events) {
    try {
      const node = renderEvent(
        _context.state,
        ev,
        _context.nip19,
        { ...(settings || {}) },
        _context.settingsManager,
        _context.reactToEvent,
        _context.replyToEvent,
        _context.repostEvent
      );
      if (node) results.appendChild(node);
    } catch (e) { }
  }
}

async function runSearch() {
  const { input } = els();
  const query = input ? input.value.trim() : '';
  if (!query) return;
  const seq = ++_searchSeq;
  setStatus(t('search.searching'));
  let outcome;
  try {
    outcome = await searchArgus(query, { sort: _sort });
  } catch (e) {
    if (seq !== _searchSeq) return;
    _lastEvents = [];
    renderResults([]);
    setStatus(t('search.error'));
    return;
  }
  if (seq !== _searchSeq) return;
  _lastEvents = outcome.events;
  renderResults(_lastEvents);
  if (outcome.closedMessage && /rate/i.test(outcome.closedMessage)) {
    setStatus(t('search.rate_limited'));
  } else if (_lastEvents.length === 0) {
    setStatus(t('search.no_results'));
  } else {
    const label = t('search.results_count', { count: _lastEvents.length });
    setStatus(label !== 'search.results_count' ? label : `${_lastEvents.length}`);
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
  for (const btn of els().sortBtns) {
    btn.addEventListener('click', () => {
      const next = normalizeSearchSort(btn.dataset.sort);
      if (next === _sort) return;
      _sort = next;
      try { localStorage.setItem('nokakoi.searchSort', _sort); } catch (e) { }
      syncSortButtons();
      // 検索語があれば新しい並びで探し直す
      const { input: inp } = els();
      if (inp && inp.value.trim()) runSearch();
    });
  }

  const closeBtn = document.getElementById('searchModalClose');
  if (closeBtn) closeBtn.addEventListener('click', () => closeSearchModal());

  // 背景タップで閉じる
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeSearchModal();
  });
}
