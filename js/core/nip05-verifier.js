/**
 * NIP-05 Identifier Verification Helper
 * NIP-05 アドレスの検証を行うモジュール
 */

const nip05Cache = new Map();
const LOCAL_PART_RE = /^[a-z0-9._-]+$/;
const DOMAIN_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;
const HEX64_RE = /^[0-9a-f]{64}$/i;

export function clearNip05CacheForTests() {
  nip05Cache.clear();
}

/**
 * NIP-05 アドレスを parse して { name, domain } を返す
 * @param {string} nip05Str
 * @returns {{ name: string, domain: string } | null}
 */
export function parseNip05(nip05Str) {
  if (!nip05Str || typeof nip05Str !== 'string') return null;
  const trimmed = nip05Str.trim().toLowerCase();
  if (!trimmed) return null;

  let name = '_';
  let domain = trimmed;
  if (trimmed.includes('@')) {
    const parts = trimmed.split('@');
    if (parts.length !== 2) return null;
    name = parts[0].trim();
    domain = parts[1].trim();
    if (!name || !domain) return null;
  }

  // NIP-05: <local-part> は a-z0-9-_. のみ、<domain> は不正なパス/クエリ等を拒否
  if (!LOCAL_PART_RE.test(name)) return null;
  if (domain.length > 253 || !DOMAIN_RE.test(domain)) return null;
  return { name, domain };
}

/**
 * NIP-05 表示用文字列の成形
 * NIP-05 仕様に従い `_@domain.com` の場合は `domain.com` として表示
 * @param {string} nip05Str
 * @returns {string}
 */
export function formatNip05Display(nip05Str) {
  if (!nip05Str || typeof nip05Str !== 'string') return '';
  const trimmed = nip05Str.trim();
  if (trimmed.startsWith('_@')) {
    return trimmed.slice(2);
  }
  return trimmed;
}

/**
 * NIP-05 アドレスが pubkey と一致するか検証
 * @param {string} nip05Str
 * @param {string} pubkey
 * @returns {Promise<{ valid: boolean, error?: string }>}
 */
export async function verifyNip05(nip05Str, pubkey) {
  if (!nip05Str || !pubkey) return { valid: false, error: 'invalid_params' };

  const parsed = parseNip05(nip05Str);
  if (!parsed) return { valid: false, error: 'invalid_format' };

  const cacheKey = `${pubkey.toLowerCase()}:${nip05Str.toLowerCase()}`;
  if (nip05Cache.has(cacheKey)) {
    return nip05Cache.get(cacheKey);
  }

  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    const url = `https://${parsed.domain}/.well-known/nostr.json?name=${encodeURIComponent(parsed.name)}`;
    let res;
    try {
      res = await fetch(url, {
        method: 'GET',
        headers: { 'Accept': 'application/json' },
        redirect: 'error',
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeoutId);
    }

    // NIP-05 Security Constraints: リダイレクト応答は必ず無視（失敗扱い）
    if (res.redirected || (res.status >= 300 && res.status < 400)) {
      const result = { valid: false, error: 'redirect_not_allowed' };
      nip05Cache.set(cacheKey, result);
      return result;
    }

    if (!res.ok) {
      const result = { valid: false, error: `HTTP ${res.status}` };
      nip05Cache.set(cacheKey, result);
      return result;
    }

    const data = await res.json();
    if (data && data.names && typeof data.names === 'object'
      && Object.prototype.hasOwnProperty.call(data.names, parsed.name)) {
      const expectedPubkey = data.names[parsed.name];
      if (typeof expectedPubkey === 'string' && HEX64_RE.test(expectedPubkey)
        && expectedPubkey.toLowerCase() === String(pubkey).toLowerCase()) {
        const result = { valid: true };
        nip05Cache.set(cacheKey, result);
        return result;
      }
    }

    const result = { valid: false, error: 'mismatch' };
    nip05Cache.set(cacheKey, result);
    return result;
  } catch (err) {
    const result = { valid: false, error: err && err.name === 'AbortError' ? 'timeout' : 'fetch_error' };
    nip05Cache.set(cacheKey, result);
    return result;
  }
}
