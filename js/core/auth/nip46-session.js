// ============================================================================
// NIP-46 ローカル通信鍵の保管
// appSettings には混ぜず、専用 localStorage キーで永続化する（ログアウト時に消去）
// ============================================================================

const STORAGE_KEY = 'nokakoi.nip46.localSecretKey';
const PROTECTED_SESSION_KEY = 'nokakoi.nip46.protectedSession';
/** 旧 sessionStorage 限定実装からの移行用 */
const LEGACY_SESSION_KEY = 'nip46LocalSecretKey';

/**
 * NIP-46 ローカル秘密鍵を取得
 * @param {string} [pubkey]
 * @returns {string|null}
 */
export function getNip46LocalSecretKey(pubkey = null) {
  try {
    if (pubkey && typeof pubkey === 'string') {
      const accountKey = localStorage.getItem(`${STORAGE_KEY}.${pubkey.toLowerCase()}`);
      if (accountKey) return accountKey;
    }

    const fromLocal = localStorage.getItem(STORAGE_KEY);
    if (fromLocal) return fromLocal;

    // 旧 sessionStorage 実装からのワンショット移行
    const fromSession = sessionStorage.getItem(LEGACY_SESSION_KEY);
    if (fromSession) {
      localStorage.setItem(STORAGE_KEY, fromSession);
      try { sessionStorage.removeItem(LEGACY_SESSION_KEY); } catch (e) { }
      return fromSession;
    }
  } catch (e) { }
  return null;
}

/**
 * NIP-46 ローカル秘密鍵を保存（リロード・再起動後の自動再接続用）
 * @param {string} keyHex
 * @param {string} [pubkey]
 */
export function setNip46LocalSecretKey(keyHex, pubkey = null) {
  try {
    if (keyHex) {
      localStorage.setItem(STORAGE_KEY, keyHex);
      if (pubkey && typeof pubkey === 'string') {
        localStorage.setItem(`${STORAGE_KEY}.${pubkey.toLowerCase()}`, keyHex);
      }
    } else {
      localStorage.removeItem(STORAGE_KEY);
      if (pubkey && typeof pubkey === 'string') {
        localStorage.removeItem(`${STORAGE_KEY}.${pubkey.toLowerCase()}`);
      }
    }
    try { sessionStorage.removeItem(LEGACY_SESSION_KEY); } catch (e) { }
  } catch (e) {
    console.warn('[NIP-46] localStorage への鍵保存に失敗:', e);
  }
}

export function getNip46ProtectedSession(pubkey = null) {
  try {
    if (pubkey && typeof pubkey === 'string') {
      return localStorage.getItem(`${PROTECTED_SESSION_KEY}.${pubkey.toLowerCase()}`);
    }
    return localStorage.getItem(PROTECTED_SESSION_KEY);
  } catch (e) { }
  return null;
}

export function setNip46ProtectedSession(encryptedSession, pubkey) {
  if (!encryptedSession || !pubkey || typeof pubkey !== 'string') return;
  try {
    const accountKey = `${PROTECTED_SESSION_KEY}.${pubkey.toLowerCase()}`;
    localStorage.setItem(PROTECTED_SESSION_KEY, encryptedSession);
    localStorage.setItem(accountKey, encryptedSession);
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(`${STORAGE_KEY}.${pubkey.toLowerCase()}`);
  } catch (e) {
    console.warn('[NIP-46] 保護済みセッションの保存に失敗:', e);
  }
}

/**
 * NIP-46 ローカル秘密鍵を消去
 * @param {string} [pubkey]
 */
export function clearNip46LocalSecretKey(pubkey = null) {
  try {
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(PROTECTED_SESSION_KEY);
    if (pubkey && typeof pubkey === 'string') {
      localStorage.removeItem(`${STORAGE_KEY}.${pubkey.toLowerCase()}`);
      localStorage.removeItem(`${PROTECTED_SESSION_KEY}.${pubkey.toLowerCase()}`);
    }
  } catch (e) { }
  try { sessionStorage.removeItem(LEGACY_SESSION_KEY); } catch (e) { }
}

function normalizeRelayKeyList(relays = []) {
  return relays.map(u => String(u).trim().replace(/\/+$/, '').toLowerCase());
}

function areRelayListsEquivalent(a = [], b = []) {
  const left = normalizeRelayKeyList(a);
  const right = normalizeRelayKeyList(b);
  if (left.length !== right.length) return false;
  const rightSet = new Set(right);
  return left.every(item => rightSet.has(item));
}

/**
 * 復元済み NIP-46 セッションに対して switch_relays を非同期確認し、
 * サイナー推奨リレーが変更されていれば設定へ永続化する。
 */
export function syncNip46SwitchedRelays(client, targetPubkey, state, settingsManager, timeoutMs = 5000) {
  if (!client || typeof client.switchRelays !== 'function' || !targetPubkey) {
    return Promise.resolve(null);
  }
  const normalizedPk = String(targetPubkey).toLowerCase();
  const previousRelays = Array.isArray(client.relays) ? client.relays.slice() : [];

  return client.switchRelays(timeoutMs).then((nextRelays) => {
    if (!Array.isArray(nextRelays) || nextRelays.length === 0) return null;
    if (areRelayListsEquivalent(previousRelays, nextRelays)) return nextRelays;
    if (!state || !state.nip46 || state.nip46.client !== client) return null;
    if (state.pubkey && String(state.pubkey).toLowerCase() !== normalizedPk) return null;

    try {
      if (settingsManager && typeof settingsManager.set === 'function') {
        settingsManager.set('nip46Relays', nextRelays);
        if (typeof settingsManager.saveForAccount === 'function') {
          settingsManager.saveForAccount(normalizedPk);
        } else if (typeof settingsManager.save === 'function') {
          settingsManager.save();
        }
      }
      const raw = localStorage.getItem(`appSettings.${normalizedPk}`);
      if (raw) {
        const parsed = JSON.parse(raw);
        parsed.nip46Relays = nextRelays;
        localStorage.setItem(`appSettings.${normalizedPk}`, JSON.stringify(parsed));
      }
    } catch (e) {
      console.warn('[NIP-46] switch_relays 結果の永続化に失敗:', e);
    }
    return nextRelays;
  }).catch(() => null);
}

