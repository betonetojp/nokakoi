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
const LINGER_MS = 2000;
const SLOW_MS = 2000;
const VERY_SLOW_MS = 4000;

const sessions = new Set();
const lastFinishedByFeed = new Map();
let alwaysShow = false;
let sessionSeq = 0;
let windowListenersBound = false;
let boundSettingsPanel = null;
let cardEl = null;
let tickTimer = null;

function feedKey(feedId) {
  return feedId || '__default__';
}

function getActiveTabId() {
  try {
    const activeTab = document.querySelector('.tabs .tab.active, .tab.active');
    return (activeTab && activeTab.dataset && activeTab.dataset.tab) || null;
  } catch (e) {
    return null;
  }
}

function isSettingsPanelOpen() {
  try {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return false;
    const panel = document.getElementById('settingsPanel');
    return !!(panel && panel.open);
  } catch (e) {
    return false;
  }
}

function ensureSettingsPanelListener() {
  try {
    if (typeof document === 'undefined' || typeof document.getElementById !== 'function') return;
    const panel = document.getElementById('settingsPanel');
    if (panel === boundSettingsPanel) return;
    if (boundSettingsPanel && typeof boundSettingsPanel.removeEventListener === 'function') {
      boundSettingsPanel.removeEventListener('toggle', render);
    }
    boundSettingsPanel = panel || null;
    if (boundSettingsPanel && typeof boundSettingsPanel.addEventListener === 'function') {
      boundSettingsPanel.addEventListener('toggle', render);
    }
  } catch (e) { }
}

function isNewerSession(candidate, current) {
  if (!current) return true;
  if (candidate.startedAt > current.startedAt) return true;
  return candidate.startedAt === current.startedAt && candidate.seq >= current.seq;
}

function ensureWindowListeners() {
  ensureSettingsPanelListener();
  if (windowListenersBound || typeof window === 'undefined' || typeof window.addEventListener !== 'function') return;
  window.addEventListener('tab:changed', render);
  window.addEventListener('i18n:updated', render);
  windowListenersBound = true;
}

export function getRelayProgressAlwaysShow() {
  return alwaysShow;
}

export function setRelayProgressAlwaysShow(enabled) {
  const next = !!enabled;
  if (next === alwaysShow) return;
  alwaysShow = next;
  if (alwaysShow) {
    ensureWindowListeners();
  } else {
    for (const session of Array.from(sessions)) {
      if (session.finishedAt) sessions.delete(session);
    }
  }
  render();
}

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

// 状態判定: error / done / timeout は確定。未確定は接続済みかイベント受信済みなら
// 取得中、そうでなければ接続中。
export function relayProgressStatus(entry, connected) {
  if (!entry) return 'connecting';
  if (entry.errored) return 'error';
  if (entry.done) return 'done';
  if (entry.timedOut) return 'timeout';
  if (entry.count > 0 || connected) return 'fetching';
  return 'connecting';
}

export function relayProgressSlowLevel(entry, now) {
  if (!entry || entry.timedOut || entry.errored) return '';
  const endTime = entry.endedAt != null ? entry.endedAt : now;
  const elapsed = endTime - entry.startedAt;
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

function ensureCard() {
  if (cardEl && cardEl.isConnected) return cardEl;
  if (typeof document === 'undefined' || !document.body) return null;
  cardEl = document.createElement('div');
  cardEl.className = 'relay-progress-card';
  cardEl.setAttribute('aria-hidden', 'true');
  document.body.appendChild(cardEl);
  return cardEl;
}

function isTabActiveOrUnknown(feedId) {
  try {
    const activeTab = document.querySelector('.tabs .tab.active, .tab.active');
    if (!activeTab) return true;
    const tabId = activeTab.dataset ? activeTab.dataset.tab : null;
    return tabId === feedId;
  } catch (e) {
    return true;
  }
}

function visibleSession(now) {
  // 表示条件を満たすセッションのうち、最も新しいものを出す。
  let chosen = null;
  if (alwaysShow) {
    for (const session of sessions) {
      if (session.feedId && !isTabActiveOrUnknown(session.feedId)) continue;
      if (isNewerSession(session, chosen)) chosen = session;
    }
    const activeTabId = getActiveTabId();
    if (activeTabId !== null) {
      const retained = lastFinishedByFeed.get(activeTabId);
      if (retained && isNewerSession(retained, chosen)) chosen = retained;
    } else {
      for (const retained of lastFinishedByFeed.values()) {
        if (isNewerSession(retained, chosen)) chosen = retained;
      }
    }
    return chosen;
  }
  for (const session of sessions) {
    if (session.finishedAt) {
      // 一度も表示されずに完了した（高速完了／画面外先読みなど）場合は
      // 完了後に一瞬だけ出ないようにする。
      if (!session.shown) continue;
      // 一度表示された後に完了したセッションは、遡りの追加描画で下端バーが
      // 画面外へ押し出されても LINGER_MS（2秒）の間はそのまま表示し続ける。
      // ただし別タブへ切り替えた場合は隠す。
      if (session.feedId && !isTabActiveOrUnknown(session.feedId)) continue;
    } else {
      if (now - session.startedAt < SHOW_DELAY_MS) continue;
      let visible = false;
      try { visible = typeof session.visibleWhen === 'function' ? !!session.visibleWhen() : true; } catch (e) { }
      if (!visible) continue;
    }
    if (isNewerSession(session, chosen)) chosen = session;
  }
  return chosen;
}

function render() {
  ensureSettingsPanelListener();
  const now = Date.now();
  // 終了後 linger を過ぎたセッションを片付ける
  for (const session of Array.from(sessions)) {
    if (session.finishedAt && now - session.finishedAt >= LINGER_MS) {
      sessions.delete(session);
    }
  }
  if (sessions.size === 0 && tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  if (isSettingsPanelOpen()) {
    if (cardEl) cardEl.classList.remove('is-visible');
    return;
  }
  const session = visibleSession(now);
  if (!session) {
    if (cardEl) cardEl.classList.remove('is-visible');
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
    entries.set(key, { url: key, count: 0, done: false, timedOut: false, errored: false, startedAt: now, endedAt: null });
  }
  const session = {
    feedId,
    relays: Array.from(entries.values()),
    visibleWhen,
    startedAt: now,
    seq: ++sessionSeq,
    finishedAt: null,
    shown: false
  };
  if (session.relays.length === 0) {
    return { event() { }, done() { }, error() { }, roundStart() { }, finish() { }, abort() { } };
  }
  ensureWindowListeners();
  sessions.add(session);
  ensureTicker();
  render();

  const entryFor = (relay) => entries.get(normalizeKey(relay)) || null;

  return {
    event(relay) {
      const entry = entryFor(relay);
      if (entry && !entry.done && !entry.errored) entry.count += 1;
    },
    done(relay) {
      const entry = entryFor(relay);
      if (entry && !entry.done) {
        entry.done = true;
        entry.endedAt = Date.now();
      }
      render();
    },
    error(relay, reason = '') {
      const entry = entryFor(relay);
      if (entry) {
        entry.done = false;
        if (/timed?\s*out/i.test(String(reason || ''))) {
          entry.timedOut = true;
          entry.errored = false;
        } else {
          entry.errored = true;
          entry.timedOut = false;
        }
        if (entry.endedAt === null) {
          entry.endedAt = Date.now();
        }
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
        entry.errored = false;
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
        if (!entry.done && !entry.errored) {
          entry.timedOut = true;
          entry.endedAt = now;
        }
      }
      session.finishedAt = now;
      lastFinishedByFeed.set(feedKey(session.feedId), session);
      if (!session.shown && !alwaysShow) sessions.delete(session);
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
  lastFinishedByFeed.clear();
  alwaysShow = false;
  sessionSeq = 0;
  if (windowListenersBound && typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
    window.removeEventListener('tab:changed', render);
    window.removeEventListener('i18n:updated', render);
    windowListenersBound = false;
  }
  if (boundSettingsPanel && typeof boundSettingsPanel.removeEventListener === 'function') {
    boundSettingsPanel.removeEventListener('toggle', render);
  }
  boundSettingsPanel = null;
  if (tickTimer) {
    clearInterval(tickTimer);
    tickTimer = null;
  }
  if (cardEl) {
    try { cardEl.remove(); } catch (e) { }
    cardEl = null;
  }
}
