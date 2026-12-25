import { RECONNECT_DELAY, MAX_RECONNECT_DELAY, DOWN_PERSIST_MS, KEEPALIVE_INTERVAL, RESUME_RESTART_MS, RELAY_MONITOR_INTERVAL } from '../../config/constants.js';
import { getRelayFromPool } from './relay-connection.js';
import { getAllRelayUrls } from './relay-helpers.js';
import { sanitizeRelayActiveCounts, processSubscribeQueue } from './relay-subscription.js';

/**
 * リレー接続状態
 */
export const relayStates = new Map();

const observedRelaySockets = new WeakSet();
const RELAY_FRAME_TYPE_RE = /^\s*\[\s*"(EVENT|EOSE|AUTH|CLOSED)"/;
const RESTRICTED_CLOSED_REASON_RE = /^\s*(?:auth-required|restricted|payment-required)(?:\s*:|\b)/i;

// ダミーの pubkey
const KEEPALIVE_DUMMY_AUTHOR = '0000000000000000000000000000000000000000000000000000000000000000';

function findRelayStateKey(url) {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (!trimmed) return '';
  if (relayStates.has(trimmed)) return trimmed;
  const noSlash = trimmed.replace(/\/+$/, '');
  if (noSlash && relayStates.has(noSlash)) return noSlash;
  if (noSlash && relayStates.has(noSlash + '/')) return noSlash + '/';
  return noSlash || trimmed;
}

function ensureRelayStateEntry(url) {
  const key = findRelayStateKey(url);
  if (!key) return null;
  let entry = relayStates.get(key);
  if (!entry) {
    entry = {};
    relayStates.set(key, entry);
  }
  return entry;
}

/**
 * 末尾スラッシュ差異を吸収して relayStates エントリを取得
 */
export function getRelayStateEntry(url) {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (!trimmed) return null;
  const noSlash = trimmed.replace(/\/+$/, '');
  return relayStates.get(trimmed)
    || (noSlash ? relayStates.get(noSlash) : null)
    || (noSlash ? relayStates.get(noSlash + '/') : null)
    || null;
}

/**
 * CLOSED の理由文字列が認証必須・制限・有料などのアクセス制限か判定
 */
export function isRestrictionClosedReason(reason) {
  return typeof reason === 'string' && RESTRICTED_CLOSED_REASON_RE.test(reason);
}

/**
 * 接続失敗時などに認証・制限フラグをクリアする
 */
export function clearRelayRestriction(url) {
  const entry = getRelayStateEntry(url);
  if (!entry) return;
  entry.authChallenge = false;
  entry.closedRestricted = false;
  entry.receivedData = false;
}

/**
 * 既存 SimplePool リレーの WebSocket から AUTH / CLOSED / EVENT / EOSE を受動的に観測する
 */
export function observePoolRelay(relay, url) {
  if (!relay) return;
  const targetUrl = (typeof url === 'string' && url.trim())
    ? url.trim()
    : (typeof relay.url === 'string' ? relay.url.trim() : '');
  if (!targetUrl) return;

  const hasChallenge = typeof relay.challenge === 'string' && relay.challenge.length > 0;
  if (hasChallenge) {
    const entry = ensureRelayStateEntry(targetUrl);
    if (entry) entry.authChallenge = true;
  }

  const ws = relay.ws;
  if (!ws || typeof ws.addEventListener !== 'function' || observedRelaySockets.has(ws)) return;
  observedRelaySockets.add(ws);

  const entry = ensureRelayStateEntry(targetUrl);
  if (!entry) return;
  entry.authChallenge = hasChallenge;
  entry.closedRestricted = false;
  entry.receivedData = false;

  try {
    ws.addEventListener('message', (event) => {
      try {
        const raw = event && event.data;
        if (typeof raw !== 'string') return;
        const m = RELAY_FRAME_TYPE_RE.exec(raw);
        if (!m) return;
        const frameType = m[1];
        const current = ensureRelayStateEntry(targetUrl);
        if (!current) return;
        if (frameType === 'EVENT' || frameType === 'EOSE') {
          current.receivedData = true;
          return;
        }
        if (frameType === 'AUTH') {
          current.authChallenge = true;
          return;
        }
        if (frameType === 'CLOSED') {
          const msg = JSON.parse(raw);
          if (Array.isArray(msg) && msg[0] === 'CLOSED') {
            if (isRestrictionClosedReason(msg[2]) || (current.authChallenge && !current.receivedData)) {
              current.closedRestricted = true;
            }
          }
        }
      } catch (_e) { }
    });
  } catch (_e) { }
}

/**
 * SimplePool.ensureRelay をラップし、プールが開いた全リレー接続を観測する
 */
export function attachPoolRelayObservers(pool) {
  if (!pool || typeof pool.ensureRelay !== 'function' || pool.__nokakoiObserversAttached) return;
  pool.__nokakoiObserversAttached = true;
  const origEnsureRelay = pool.ensureRelay.bind(pool);
  pool.ensureRelay = async function (url, params) {
    try {
      const relay = await origEnsureRelay(url, params);
      observePoolRelay(relay, url);
      return relay;
    } catch (err) {
      clearRelayRestriction(url);
      throw err;
    }
  };
}

/**
 * 既存接続の観測状態から、認証必須・制限・有料リレーか判定する
 * （AUTH を送っても公開 REQ に EVENT/EOSE を返すリレーは制限扱いしない）
 */
export function isRelayRestricted(poolRelay, rs) {
  if (rs && rs.closedRestricted) return true;
  const hasAuthChallenge = Boolean((rs && rs.authChallenge) || (poolRelay && poolRelay.challenge));
  return hasAuthChallenge && !(rs && rs.receivedData);
}

export function debugRelay(...args) {
  try {
    if (typeof window !== 'undefined' && window.__nokakoiDebug) {
      console.debug(...args);
    }
  } catch (e) { }
}

/**
 * リレー状態更新ヘルパー
 */
export function updateRelayState(url, connected) {
  try {
    const prev = relayStates.get(url) || {};
    const state = Object.assign({ connected: false, reconnectAttempts: 0, reconnectTimer: null, lastSeenDown: null }, prev);
    state.connected = !!connected;
    if (state.connected) {
      state.reconnectAttempts = 0;
      if (state.reconnectTimer) {
        try { clearTimeout(state.reconnectTimer); } catch (e) { }
        state.reconnectTimer = null;
      }
      state.lastSeenDown = null;
    } else {
      if (!state.lastSeenDown) state.lastSeenDown = Date.now();
      try {
        sanitizeRelayActiveCounts();
        processSubscribeQueue();
      } catch (e) { }
    }
    relayStates.set(url, state);
  } catch (e) {
    console.warn('[Relay] updateRelayState に失敗:', url, e);
  }
}

/**
 * 単一リレーへの接続を再試行する（フィード全体は再起動しない）
 */
export async function reconnectSingleRelay(state, url) {
  if (!state || !state.pool || !url) return false;
  try {
    debugRelay(`[Relay] 単一リレー ${url} への再接続を試行`);
    if (typeof state.pool.ensureRelay === 'function') {
      const relay = await state.pool.ensureRelay(url);
      const isConnected = relay && relay.ws && relay.ws.readyState === WebSocket.OPEN;
      updateRelayState(url, !!isConnected);
      return !!isConnected;
    }
  } catch (e) {
    debugRelay(`[Relay] ${url} の再接続に失敗:`, e);
    updateRelayState(url, false);
  }
  return false;
}

/**
 * リレーの再接続をスケジュール（指数バックオフ、上限なし）
 */
export function scheduleReconnect(state, url) {
  try {
    const relayState = relayStates.get(url);
    if (!relayState) return;

    if (relayState.reconnectTimer) return;

    relayState.reconnectAttempts++;
    const delay = Math.min(RECONNECT_DELAY * Math.pow(2, relayState.reconnectAttempts - 1), MAX_RECONNECT_DELAY);
    debugRelay(`[Relay] ${url} の再接続をスケジュール中 (試行: ${relayState.reconnectAttempts}, 遅延: ${delay}ms)`);

    relayState.reconnectTimer = setTimeout(() => {
      try {
        relayState.reconnectTimer = null;
        debugRelay(`[Relay] ${url} へ再接続を試行中`);
        reconnectSingleRelay(state, url).catch(() => {});
      } catch (e) {
        console.warn(`[Relay] ${url} の再接続タイマー処理に失敗しました:`, e);
      }
    }, delay);

    relayStates.set(url, relayState);
  } catch (e) {
    console.warn(`[Relay] ${url} の scheduleReconnect に失敗しました:`, e);
  }
}

/**
 * WebSocket keepalive
 */
export function startKeepalive(state) {
  stopKeepalive(state);
  state._keepaliveInterval = setInterval(() => {
    try {
      if (!state.pool || !state.pool.relays) return;
      for (const [url, relay] of state.pool.relays.entries()) {
        try {
          const ws = relay && relay.ws;
          if (!ws || ws.readyState !== WebSocket.OPEN) continue;
          const kaId = 'ka_' + Date.now().toString(36);
          ws.send(JSON.stringify(["REQ", kaId, { "kinds": [0], "authors": [KEEPALIVE_DUMMY_AUTHOR], "limit": 1 }]));
          ws.send(JSON.stringify(["CLOSE", kaId]));
          debugRelay('[Relay] keepalive 送信先:', url);
        } catch (e) { }
      }
    } catch (e) {
      console.warn('[Relay] keepalive 送信失敗:', e);
    }
  }, KEEPALIVE_INTERVAL);
}

export function stopKeepalive(state) {
  if (state._keepaliveInterval) {
    try { clearInterval(state._keepaliveInterval); } catch (e) { }
    state._keepaliveInterval = null;
  }
}

/**
 * 画面表示・復帰時のリレー接続チェック及びフィード再起動
 */
export function setupVisibilityHandler(state, restartFeedsCallback) {
  removeVisibilityHandler(state);
  if (!restartFeedsCallback) return;

  state._feedHiddenAt = (typeof document !== 'undefined' && document.hidden) ? Date.now() : null;

  const triggerResumeCheck = (inferredHiddenFor = 0) => {
    try {
      if (typeof document !== 'undefined' && document.hidden) {
        return;
      }

      const now = Date.now();
      if (state._lastResumeHandledAt && (now - state._lastResumeHandledAt) < 2000) {
        return;
      }
      state._lastResumeHandledAt = now;

      const hiddenFor = state._feedHiddenAt
        ? (now - state._feedHiddenAt)
        : inferredHiddenFor;
      state._feedHiddenAt = null;

      debugRelay('[Relay] 画面が表示状態になりました。接続状態を確認中', { hiddenFor });
      if (!state.pool || !state.pool.relays) return;

      const allRelays = getAllRelayUrls(state.relays);

      allRelays.forEach(url => {
        try {
          const relay = getRelayFromPool(state.pool, url);
          const ws = relay && relay.ws;
          const isConnected = ws && ws.readyState === WebSocket.OPEN;
          if (!isConnected) {
            const rs = relayStates.get(url);
            if (rs) {
              rs.reconnectAttempts = 0;
              rs.lastSeenDown = null;
              relayStates.set(url, rs);
            }
            reconnectSingleRelay(state, url).catch(() => {});
          }
          updateRelayState(url, !!isConnected);
        } catch (e) { }
      });

      const forceRestart = hiddenFor >= RESUME_RESTART_MS;
      if (forceRestart) {
        debugRelay('[Relay] 長時間離脱後のフィード再起動をトリガー', { forceRestart, hiddenFor });
        setTimeout(() => {
          try { if (restartFeedsCallback) restartFeedsCallback(false); } catch (e) { }
        }, 500);
      }
    } catch (e) {
      console.warn('[Relay] resume ハンドラーでエラー:', e);
    }
  };

  state._visibilityHandler = () => {
    try {
      if (typeof document !== 'undefined' && document.hidden) {
        state._feedHiddenAt = Date.now();
        return;
      }
      triggerResumeCheck();
    } catch (e) {
      console.warn('[Relay] visibilitychange ハンドラーでエラー:', e);
    }
  };

  state._pageHideHandler = () => {
    try {
      if (!state._feedHiddenAt) {
        state._feedHiddenAt = Date.now();
      }
    } catch (e) { }
  };

  state._pageshowHandler = () => {
    try {
      triggerResumeCheck();
    } catch (e) { }
  };

  state._focusHandler = () => {
    try {
      triggerResumeCheck();
    } catch (e) { }
  };

  state._onlineHandler = () => {
    try {
      triggerResumeCheck();
    } catch (e) { }
  };

  try {
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', state._visibilityHandler);
    }
  } catch (e) { }

  try {
    if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
      window.addEventListener('pageshow', state._pageshowHandler);
      window.addEventListener('focus', state._focusHandler);
      window.addEventListener('online', state._onlineHandler);
      window.addEventListener('pagehide', state._pageHideHandler);
      window.addEventListener('blur', state._pageHideHandler);
    }
  } catch (e) { }

  // iOS PWA等のサスペンド復帰検知用ハートビート（タイマージャンプ検知）
  let lastHeartbeat = Date.now();
  state._resumeHeartbeatInterval = setInterval(() => {
    try {
      const current = Date.now();
      const elapsed = current - lastHeartbeat;
      lastHeartbeat = current;
      if (elapsed >= RESUME_RESTART_MS) {
        debugRelay('[Relay] ハートビートギャップを検知 (サスペンド復帰):', elapsed);
        triggerResumeCheck(elapsed);
      }
    } catch (e) { }
  }, 2000);
}

export function removeVisibilityHandler(state) {
  if (state._visibilityHandler) {
    try {
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', state._visibilityHandler);
      }
    } catch (e) { }
    state._visibilityHandler = null;
  }
  if (state._pageshowHandler) {
    try {
      if (typeof window !== 'undefined' && typeof window.removeEventListener === 'function') {
        window.removeEventListener('pageshow', state._pageshowHandler);
        window.removeEventListener('focus', state._focusHandler);
        window.removeEventListener('online', state._onlineHandler);
        window.removeEventListener('pagehide', state._pageHideHandler);
        window.removeEventListener('blur', state._pageHideHandler);
      }
    } catch (e) { }
    state._pageshowHandler = null;
    state._focusHandler = null;
    state._onlineHandler = null;
    state._pageHideHandler = null;
  }
  if (state._resumeHeartbeatInterval) {
    try { clearInterval(state._resumeHeartbeatInterval); } catch (e) { }
    state._resumeHeartbeatInterval = null;
  }
  try { state._feedHiddenAt = null; } catch (e) { }
  try { state._lastResumeHandledAt = null; } catch (e) { }
}


/**
 * リレー接続監視
 */
export function monitorRelayConnections(state) {
  if (!state.pool) return;
  const allRelays = getAllRelayUrls(state.relays);
  allRelays.forEach(url => {
    if (!relayStates.has(url)) {
      updateRelayState(url, false);
    }
  });

  const checkInterval = setInterval(() => {
    if (!state.pool) {
      clearInterval(checkInterval);
      return;
    }
    allRelays.forEach(url => {
      try {
        const relay = getRelayFromPool(state.pool, url);
        const now = Date.now();
        if (relay && relay.ws) {
          observePoolRelay(relay, url);
          const isConnected = relay.ws.readyState === WebSocket.OPEN;
          const wasConnected = relayStates.get(url)?.connected || false;
          if (isConnected && !wasConnected) {
            debugRelay(`[Relay] 接続: ${url}`);
            updateRelayState(url, true);
          } else if (!isConnected && wasConnected) {
            debugRelay(`[Relay] 切断: ${url}`);
            updateRelayState(url, false);
            const rs = relayStates.get(url);
            if (rs.lastSeenDown && (now - rs.lastSeenDown) >= DOWN_PERSIST_MS) {
              scheduleReconnect(state, url);
              rs.lastSeenDown = null;
              relayStates.set(url, rs);
            }
          }
        } else {
          const wasConnected = relayStates.get(url)?.connected || false;
          if (wasConnected) {
            debugRelay(`[Relay] 接続喪失: ${url}`);
            updateRelayState(url, false);
            const rs = relayStates.get(url);
            if (rs.lastSeenDown && (now - rs.lastSeenDown) >= DOWN_PERSIST_MS) {
              scheduleReconnect(state, url);
              rs.lastSeenDown = null;
              relayStates.set(url, rs);
            }
          }
        }
      } catch (e) {
        console.warn(`[Relay] 接続確認エラー: ${url}`, e);
      }
    });
  }, RELAY_MONITOR_INTERVAL);

  if (!state.relayMonitorInterval) {
    state.relayMonitorInterval = checkInterval;
  } else {
    clearInterval(state.relayMonitorInterval);
    state.relayMonitorInterval = checkInterval;
  }
}

/**
 * リレー接続監視停止
 */
export function stopMonitoringRelays(state) {
  if (state.relayMonitorInterval) {
    clearInterval(state.relayMonitorInterval);
    state.relayMonitorInterval = null;
  }
  stopKeepalive(state);
  removeVisibilityHandler(state);
  relayStates.forEach((relayState) => {
    if (relayState.reconnectTimer) {
      clearTimeout(relayState.reconnectTimer);
      relayState.reconnectTimer = null;
    }
  });
  relayStates.clear();
}
