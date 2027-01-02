// リレー進捗カード: 読み込み中（初期表示・下端での追加読み込み）に、
// 各リレーの状態を画面下部へ控えめに表示する。
//
// 表示条件は呼び出し側が visibleWhen で決める:
// - 初期表示: そのフィードがアクティブタブのときだけ
// - 追加読み込み: 手動クリック、または下端バーが画面内に入ったときだけ
//   （画面外の先読みでは出さない。先読み中に下端へ到達したら出る）
// 速く終わる読み込みでちらつかないよう、表示は少し遅らせる。
// カードは pointer-events: none でタップ操作を邪魔しない。

import { t } from '../../utils/i18n.js';
import { relayStates } from '../../core/relay/relay-state.js';

const SHOW_DELAY_MS = 400;
const TICK_MS = 200;
const LINGER_MS = 600;
const SLOW_MS = 3000;
const VERY_SLOW_MS = 6000;

const sessions = new Set();
let cardEl = null;
let tickTimer = null;

export function relayDisplayName(url) {
  try {
    return String(url || '').replace(/^wss?:\/\//, '').replace(/\/+$/, '');
  } catch (e) {
    return String(url || '');
  }
}

function normalizeKey(url) {
  return String(url || '').trim().replace(/\/+$/, '');
}

// 状態判定: done / timeout は確定。未確定は接続済みかイベント受信済みなら
// 取得中、そうでなければ接続中。
export function relayProgressStatus(entry, connected) {
  if (!entry) return 'connecting';
  if (entry.done) return 'done';
  if (entry.timedOut) return 'timeout';
  if (entry.count > 0 || connected) return 'fetching';
  return 'connecting';
}

export function relayProgressSlowLevel(entry, now) {
  if (!entry || entry.done || entry.timedOut) return '';
  const elapsed = now - entry.startedAt;
  if (elapsed >= VERY_SLOW_MS) return 'is-very-slow';
  if (elapsed >= SLOW_MS) return 'is-slow';
  return '';
}

function isConnected(url) {
  // relayStates.connected は監視タイマー（8秒間隔）でしか更新されず、
  // 実際は接続済みでも「接続中」と出続けることがある。実ソケットの
  // 状態（pool.listConnectionStatus）を優先し、取れない時だけフラグを見る。
  try {
    const pool = (typeof window !== 'undefined' && window.__nostrState)
      ? window.__nostrState.pool : null;
    if (pool && typeof pool.listConnectionStatus === 'function') {
      const status = pool.listConnectionStatus();
      if (status && typeof status.get === 'function') {
        const key = normalizeKey(url);
        if (status.has(key)) return !!status.get(key);
        if (status.has(key + '/')) return !!status.get(key + '/');
      }
    }
  } catch (e) { }
  try {
    const entry = relayStates.get(url) || relayStates.get(normalizeKey(url));
    return !!(entry && entry.connected);
  } catch (e) {
    return false;
  }
}

function statusLabel(status) {
  const key = 'relayProgress.' + status;
  const label = t(key);
  return label === key ? status : label;
}

// 投稿欄（#composer）は通常時も下部に常駐し、スクロールで
// translateY(100%) に隠れる。カードを隠すと常時出なくなるため、
// 投稿欄が見えている分だけカードをその上へ逃がす。
// 戻り値はカードの bottom（px）。投稿欄が見えていない時は null で、
// CSS の既定位置（64px + safe-area）に任せる。
export function relayProgressCardBottomPx() {
  try {
    const composer = document.getElementById('composer');
    if (!composer || composer.hidden) return null;
    const rect = composer.getBoundingClientRect();
    if (!rect || !(rect.height > 0)) return null;
    const viewportH = (typeof window !== 'undefined' && window.innerHeight) || 0;
    if (!(viewportH > 0)) return null;
    const visibleH = Math.min(rect.height, viewportH - rect.top);
    if (!(visibleH > 0)) return null;
    return Math.round(visibleH) + 12;
  } catch (e) {
    return null;
  }
}

function ensureCard() {
  if (cardEl && cardEl.isConnected) return cardEl;
  if (typeof document === 'undefined' || !document.body) return null;
  cardEl = document.createElement('div');
  cardEl.className = 'relay-progress-card';
  cardEl.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cardEl);
  return cardEl;
}

function visibleSession(now) {
  // 表示条件を満たすセッションのうち、最も新しいものを出す。
  let chosen = null;
  for (const session of sessions) {
    if (session.finishedAt) {
      // 一度も表示されずに完了した（高速完了／画面外先読みなど）場合は
      // 完了後に一瞬だけ出ないようにする。
      if (!session.shown) continue;
    } else if (now - session.startedAt < SHOW_DELAY_MS) {
      continue;
    }
    let visible = false;
    try { visible = typeof session.visibleWhen === 'function' ? !!session.visibleWhen() : true; } catch (e) { }
    if (!visible) continue;
    if (!chosen || session.startedAt >= chosen.startedAt) chosen = session;
  }
  return chosen;
}

function render() {
  const now = Date.now();
  // 終了後 linger を過ぎたセッションを片付ける
  for (const session of Array.from(sessions)) {
    if (session.finishedAt && now - session.finishedAt >= LINGER_MS) {
      sessions.delete(session);
    }
  }
  const session = visibleSession(now);
  if (!session) {
    if (cardEl) cardEl.classList.remove('is-visible');
    if (sessions.size === 0 && tickTimer) {
      clearInterval(tickTimer);
      tickTimer = null;
    }
    return;
  }
  const card = ensureCard();
  if (!card) return;
  session.shown = true;
  const rows = session.relays.map((entry) => {
    const status = relayProgressStatus(entry, isConnected(entry.url));
    const slow = relayProgressSlowLevel(entry, now);
    const endTime = entry.endedAt !== null ? entry.endedAt : now;
    const elapsedSec = Math.max(0, (endTime - entry.startedAt) / 1000);
    const row = document.createElement('div');
    row.className = 'relay-progress-row is-' + status + (slow ? ' ' + slow : '');

    const name = document.createElement('span');
    name.className = 'relay-progress-name';
    name.textContent = relayDisplayName(entry.url);
    const state = document.createElement('span');
    state.className = 'relay-progress-state';
    state.textContent = statusLabel(status);
    const count = document.createElement('span');
    count.className = 'relay-progress-count';
    count.textContent = String(entry.count);
    const elapsed = document.createElement('span');
    elapsed.className = 'relay-progress-elapsed';
    elapsed.textContent = elapsedSec.toFixed(1) + 's';

    row.append(name, state, count, elapsed);
    return row;
  });
  card.replaceChildren(...rows);
  const bottomPx = relayProgressCardBottomPx();
  card.style.bottom = bottomPx === null ? '' : bottomPx + 'px';
  card.classList.add('is-visible');
}

function ensureTicker() {
  if (tickTimer || typeof setInterval === 'undefined') return;
  tickTimer = setInterval(render, TICK_MS);
}

// relays: リレーURL配列。visibleWhen: () => boolean（省略時は常時表示可）。
// 戻り値の event/done/finish/abort/roundStart を取得側から呼ぶ。
export function createRelayProgressSession({ feedId = '', relays = [], visibleWhen = null } = {}) {
  const now = Date.now();
  const entries = new Map();
  for (const url of Array.isArray(relays) ? relays : []) {
    const key = normalizeKey(url);
    if (!key || entries.has(key)) continue;
    entries.set(key, { url: key, count: 0, done: false, timedOut: false, startedAt: now, endedAt: null });
  }
  const session = {
    feedId,
    relays: Array.from(entries.values()),
    visibleWhen,
    startedAt: now,
    finishedAt: null,
    shown: false
  };
  if (session.relays.length === 0) {
    return { event() { }, done() { }, roundStart() { }, finish() { }, abort() { } };
  }
  sessions.add(session);
  ensureTicker();
  render();

  const entryFor = (relay) => entries.get(normalizeKey(relay)) || null;

  return {
    event(relay) {
      const entry = entryFor(relay);
      if (entry && !entry.done) entry.count += 1;
    },
    done(relay) {
      const entry = entryFor(relay);
      if (entry && !entry.done) {
        entry.done = true;
        entry.endedAt = Date.now();
      }
      render();
    },
    // 追加取得の次ラウンド／初期取得の取り直し: 対象リレーの完了状態だけ
    // 戻し、件数は累積する。relays 省略時は全リレー。
    roundStart(relays = null) {
      const targets = Array.isArray(relays) && relays.length
        ? relays.map(entryFor).filter(Boolean)
        : session.relays;
      const now = Date.now();
      for (const entry of targets) {
        entry.done = false;
        entry.timedOut = false;
        entry.endedAt = null;
        // 取り直し／次ラウンドの経過はそのラウンドから数える
        // （前ラウンドの待ち時間まで警告色に含めない）
        entry.startedAt = now;
      }
      render();
    },
    finish() {
      if (session.finishedAt) return;
      const now = Date.now();
      for (const entry of session.relays) {
        if (!entry.done) {
          entry.timedOut = true;
          entry.endedAt = now;
        }
      }
      session.finishedAt = now;
      if (!session.shown) sessions.delete(session);
      render();
    },
    abort() {
      sessions.delete(session);
      render();
    }
  };
}

// 初期表示用: そのフィードがアクティブタブのときだけ表示する判定。
export function activeFeedVisibleWhen(feedId) {
  return () => {
    try {
      const activeTab = document.querySelector('.tabs .tab.active, .tab.active');
      const tabId = activeTab && activeTab.dataset ? activeTab.dataset.tab : null;
      return tabId === feedId;
    } catch (e) {
      return false;
    }
  };
}

export function __resetRelayProgressForTest() {
  sessions.clear();
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  if (cardEl) {
    try { cardEl.remove(); } catch (e) { }
    cardEl = null;
  }
}
