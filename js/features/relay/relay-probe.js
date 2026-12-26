// ============================================================================
// リレー通信確認（手動プローブ）
// 既存の接続プールには触れず、一時的な WebSocket を開いて
// REQ に対する応答（EVENT / EOSE / AUTH / CLOSED）があるかを見る。
// 確認が終わった接続は必ず閉じる。
// ============================================================================

export const RELAY_PROBE_TIMEOUT_MS = 5000;
export const RELAY_PROBE_CONCURRENCY = 6;

/**
 * 1リレーの応答を確認する。
 * @param {string} url
 * @param {{ timeoutMs?: number, WebSocketImpl?: typeof WebSocket,
 *           registerSocket?: (ws: WebSocket) => void,
 *           unregisterSocket?: (ws: WebSocket) => void }} [options]
 * @returns {Promise<'ok'|'restricted'|'ng'>}
 *   EVENT / EOSE（subId一致）は AUTH 受信後でも 'ok'、
 *   CLOSED（subId一致）または AUTH 受信後に EVENT / EOSE なく切断・タイムアウトは 'restricted'、
 *   接続エラー・AUTH なしのタイムアウト・不正URL は 'ng'。
 */
export function probeRelay(url, options = {}) {
  const timeoutMs = options.timeoutMs ?? RELAY_PROBE_TIMEOUT_MS;
  const WebSocketImpl = options.WebSocketImpl
    || (typeof WebSocket !== 'undefined' ? WebSocket : null);
  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (!WebSocketImpl || !/^wss?:\/\//i.test(trimmed)) return Promise.resolve('ng');

  return new Promise((resolve) => {
    let settled = false;
    let sawAuth = false;
    let ws = null;
    const subId = 'probe-' + Math.random().toString(36).slice(2, 10);
    const finish = (status) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (ws && typeof options.unregisterSocket === 'function') {
        try { options.unregisterSocket(ws); } catch (e) { }
      }
      try {
        if (ws && ws.readyState === 1) ws.send(JSON.stringify(['CLOSE', subId]));
      } catch (e) { }
      try { if (ws) ws.close(); } catch (e) { }
      resolve(status);
    };
    const timer = setTimeout(() => finish(sawAuth ? 'restricted' : 'ng'), timeoutMs);
    try {
      ws = new WebSocketImpl(trimmed);
    } catch (e) {
      finish('ng');
      return;
    }
    if (typeof options.registerSocket === 'function') {
      try { options.registerSocket(ws); } catch (e) { }
    }
    ws.onopen = () => {
      try {
        ws.send(JSON.stringify(['REQ', subId, { kinds: [0], limit: 1 }]));
      } catch (e) {
        finish('ng');
      }
    };
    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (!Array.isArray(msg)) return;
        // 公開リレーでも接続直後に任意の AUTH を送ることがあるため、AUTH は記録だけして REQ 応答を待つ
        if ((msg[0] === 'EVENT' || msg[0] === 'EOSE') && msg[1] === subId) finish('ok');
        else if (msg[0] === 'AUTH') sawAuth = true;
        else if (msg[0] === 'CLOSED' && msg[1] === subId) finish('restricted');
      } catch (e) { }
    };
    ws.onerror = () => finish('ng');
    ws.onclose = () => finish(sawAuth ? 'restricted' : 'ng');
  });
}

/**
 * 複数リレーを並行数を制限して確認する。
 * @param {string[]} urls
 * @param {{ concurrency?: number, timeoutMs?: number, WebSocketImpl?: typeof WebSocket,
 *           onUpdate?: (index: number, status: 'checking'|'ok'|'restricted'|'ng') => void }} [options]
 * @returns {{ promise: Promise<Array<'ok'|'restricted'|'ng'>>, cancel: () => void }}
 *   cancel() で進行中の接続を閉じ、残りは開始しない（promise はその時点の結果で解決）。
 */
export function probeRelays(urls, options = {}) {
  const list = Array.isArray(urls) ? urls : [];
  const concurrency = Math.max(1, options.concurrency ?? RELAY_PROBE_CONCURRENCY);
  const onUpdate = typeof options.onUpdate === 'function' ? options.onUpdate : () => { };
  const results = new Array(list.length).fill('ng');
  const openSockets = new Set();
  let cancelled = false;
  let nextIndex = 0;
  let running = 0;
  let resolvePromise;
  const promise = new Promise((resolve) => { resolvePromise = resolve; });

  const maybeFinish = () => {
    if (running === 0 && (cancelled || nextIndex >= list.length)) {
      resolvePromise(results);
    }
  };

  const launch = () => {
    while (!cancelled && running < concurrency && nextIndex < list.length) {
      const index = nextIndex++;
      running++;
      onUpdate(index, 'checking');
      probeRelay(list[index], {
        timeoutMs: options.timeoutMs,
        WebSocketImpl: options.WebSocketImpl,
        registerSocket: (ws) => openSockets.add(ws),
        unregisterSocket: (ws) => openSockets.delete(ws)
      }).then((status) => {
        results[index] = status;
        running--;
        if (!cancelled) onUpdate(index, status);
        launch();
        maybeFinish();
      });
    }
    maybeFinish();
  };

  launch();

  return {
    promise,
    cancel: () => {
      if (cancelled) return;
      cancelled = true;
      openSockets.forEach((ws) => { try { ws.close(); } catch (e) { } });
      openSockets.clear();
      maybeFinish();
    }
  };
}
