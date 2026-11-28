// ============================================================================
// NIP-07 (window.nostr) 直列実行キュー + タイムアウトラッパー
// ============================================================================
// Safari 用 NIP-07 拡張機能（Nostash 等）の既知バグ対策:
// 1. 並列呼び出しで返答先 (sendResponse) が上書きされ内容がずれる／片方が返らない問題
// 2. nip44/nip04 復号例外時に sendResponse が呼ばれず Promise が永遠に返らない問題
// すべての window.nostr 呼び出しを単一の Promise キューで 1 件ずつ直列実行し、
// 各リクエストの実行開始時点からタイムアウトを計測する。

export const DEFAULT_NIP07_TIMEOUT_MS = 20000;
export const SIGN_EVENT_TIMEOUT_MS = 60000;

let queue = Promise.resolve();

function getWindowNostr() {
  return typeof window !== 'undefined' ? window.nostr : undefined;
}

function runWithTimeout(fn, timeoutMs, label) {
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer = null;

    if (typeof timeoutMs === 'number' && Number.isFinite(timeoutMs) && timeoutMs > 0) {
      timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        reject(new Error(`NIP-07 ${label} timed out after ${timeoutMs}ms`));
      }, timeoutMs);
    }

    const cleanup = () => {
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
    };

    let result;
    try {
      result = fn();
    } catch (err) {
      if (!settled) {
        settled = true;
        cleanup();
        reject(err);
      }
      return;
    }

    Promise.resolve(result).then(
      (value) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve(value);
      },
      (err) => {
        if (settled) return;
        settled = true;
        cleanup();
        reject(err);
      }
    );
  });
}

/**
 * NIP-07 リクエストを直列キューに積み、実行開始時点からタイムアウト付きで実行する
 * @template T
 * @param {() => T | Promise<T>} fn
 * @param {{ timeoutMs?: number, label?: string }} [options]
 * @returns {Promise<T>}
 */
export function callNip07(fn, options = {}) {
  const {
    timeoutMs = DEFAULT_NIP07_TIMEOUT_MS,
    label = 'nip07'
  } = options || {};

  const next = queue.then(() => runWithTimeout(fn, timeoutMs, label));
  queue = next.catch(() => {});
  return next;
}

export function getNip07PublicKey(options = {}) {
  const {
    timeoutMs = DEFAULT_NIP07_TIMEOUT_MS,
    label = 'getPublicKey'
  } = options || {};

  return callNip07(() => {
    const nostr = getWindowNostr();
    if (!nostr || typeof nostr.getPublicKey !== 'function') {
      throw new Error('NIP-07 window.nostr.getPublicKey is unavailable');
    }
    return nostr.getPublicKey();
  }, { timeoutMs, label });
}

export function signNip07Event(event, options = {}) {
  const {
    timeoutMs = SIGN_EVENT_TIMEOUT_MS,
    label = 'signEvent'
  } = options || {};

  return callNip07(() => {
    const nostr = getWindowNostr();
    if (!nostr || typeof nostr.signEvent !== 'function') {
      throw new Error('NIP-07 window.nostr.signEvent is unavailable');
    }
    return nostr.signEvent(event);
  }, { timeoutMs, label });
}

export function nip07Nip44Decrypt(pubkey, ciphertext, options = {}) {
  const {
    timeoutMs = DEFAULT_NIP07_TIMEOUT_MS,
    label = 'nip44.decrypt'
  } = options || {};

  return callNip07(() => {
    const nostr = getWindowNostr();
    if (!nostr || !nostr.nip44 || typeof nostr.nip44.decrypt !== 'function') {
      throw new Error('NIP-07 window.nostr.nip44.decrypt is unavailable');
    }
    return nostr.nip44.decrypt(pubkey, ciphertext);
  }, { timeoutMs, label });
}

export function nip07Nip04Decrypt(pubkey, ciphertext, options = {}) {
  const {
    timeoutMs = DEFAULT_NIP07_TIMEOUT_MS,
    label = 'nip04.decrypt'
  } = options || {};

  return callNip07(() => {
    const nostr = getWindowNostr();
    if (!nostr || !nostr.nip04 || typeof nostr.nip04.decrypt !== 'function') {
      throw new Error('NIP-07 window.nostr.nip04.decrypt is unavailable');
    }
    return nostr.nip04.decrypt(pubkey, ciphertext);
  }, { timeoutMs, label });
}

export function nip07Nip44Encrypt(pubkey, plaintext, options = {}) {
  const {
    timeoutMs = DEFAULT_NIP07_TIMEOUT_MS,
    label = 'nip44.encrypt'
  } = options || {};

  return callNip07(() => {
    const nostr = getWindowNostr();
    if (!nostr || !nostr.nip44 || typeof nostr.nip44.encrypt !== 'function') {
      throw new Error('NIP-07 window.nostr.nip44.encrypt is unavailable');
    }
    return nostr.nip44.encrypt(pubkey, plaintext);
  }, { timeoutMs, label });
}

export function nip07Nip04Encrypt(pubkey, plaintext, options = {}) {
  const {
    timeoutMs = DEFAULT_NIP07_TIMEOUT_MS,
    label = 'nip04.encrypt'
  } = options || {};

  return callNip07(() => {
    const nostr = getWindowNostr();
    if (!nostr || !nostr.nip04 || typeof nostr.nip04.encrypt !== 'function') {
      throw new Error('NIP-07 window.nostr.nip04.encrypt is unavailable');
    }
    return nostr.nip04.encrypt(pubkey, plaintext);
  }, { timeoutMs, label });
}
