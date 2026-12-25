// ============================================================================
// NIP-47 Nostr Wallet Connect (NWC) 実装
// ============================================================================

import { getSimplePool, getPublicKey as getPublicKeyFn, getFinalizeEvent, getNip04, getNip44 } from './nostr-compat.js';
import { hexToBytes } from './crypto.js';
import { awaitAny } from '../utils/helpers/misc-helpers.js';

const INFO_TIMEOUT_MS = 2500;

/**
 * NWC 接続URIのパース
 * nostr+walletconnect://<wallet_pubkey>?relay=<relay>[&relay=<relay2>]&secret=<secret>[&lud16=<lud16>]
 */
export function parseNwcUri(uri) {
  try {
    if (!uri) return null;
    const cleanUri = uri
      .replace('nostr+walletconnect://', 'http://')
      .replace('nostrwalletconnect://', 'http://')
      .replace('walletconnect://', 'http://');
    const url = new URL(cleanUri);
    const walletPubkey = url.hostname;
    const relays = url.searchParams.getAll('relay').map(r => r.trim()).filter(Boolean);
    const relay = relays[0] || null;
    const secret = url.searchParams.get('secret');
    const lud16 = url.searchParams.get('lud16');
    if (!walletPubkey || !relay || !secret) {
      return null;
    }
    return { walletPubkey, relay, relays, secret, lud16 };
  } catch (e) {
    return null;
  }
}

export function hasConfiguredNwc(settingsOrUri) {
  let uri = '';
  if (typeof settingsOrUri === 'string') {
    uri = settingsOrUri;
  } else if (settingsOrUri && typeof settingsOrUri === 'object') {
    uri = (settingsOrUri.settings && settingsOrUri.settings.nwcUri) || settingsOrUri.nwcUri || '';
  } else {
    try {
      const sm = (typeof window !== 'undefined') ? window.settingsManager : null;
      uri = (sm && sm.settings && sm.settings.nwcUri) || '';
    } catch (_e) {}
  }
  return !!parseNwcUri(uri);
}

/**
 * NWCクライアントクラス
 */
export class NwcClient {
  constructor(nwcUri) {
    const parsed = parseNwcUri(nwcUri);
    if (!parsed) {
      throw new Error('Invalid NWC URI');
    }
    this.walletPubkey = parsed.walletPubkey;
    this.relays = (Array.isArray(parsed.relays) && parsed.relays.length > 0) ? parsed.relays.slice() : [parsed.relay];
    this.relay = this.relays[0];
    this.secret = parsed.secret;
    this._encryptionScheme = null;

    const getPublicKey = getPublicKeyFn();
    if (!getPublicKey) {
      throw new Error('Nostr tools getPublicKey not available');
    }
    this.clientPubkey = getPublicKey(hexToBytes(this.secret));
  }

  /**
   * kind:13194 info イベントから利用可能な暗号化方式を判定（NIP-47: nip44_v2 優先、未記載時は nip04）
   */
  async _detectEncryption(pool, nip44) {
    if (this._encryptionScheme) return this._encryptionScheme;
    const canNip44 = !!(nip44 && nip44.v2 && typeof nip44.v2.encrypt === 'function'
      && nip44.v2.utils && typeof nip44.v2.utils.getConversationKey === 'function');
    if (!canNip44 || !pool || typeof pool.get !== 'function') {
      this._encryptionScheme = 'nip04';
      return this._encryptionScheme;
    }

    let timer = null;
    try {
      const infoEv = await Promise.race([
        pool.get(this.relays, { kinds: [13194], authors: [this.walletPubkey] }),
        new Promise((resolve) => { timer = setTimeout(() => resolve(null), INFO_TIMEOUT_MS); })
      ]);
      const encTag = infoEv && Array.isArray(infoEv.tags)
        ? infoEv.tags.find(t => Array.isArray(t) && t[0] === 'encryption' && typeof t[1] === 'string')
        : null;
      const schemes = encTag ? encTag[1].trim().split(/\s+/) : [];
      this._encryptionScheme = schemes.includes('nip44_v2') ? 'nip44_v2' : 'nip04';
    } catch (_e) {
      this._encryptionScheme = 'nip04';
    } finally {
      if (timer) clearTimeout(timer);
    }
    return this._encryptionScheme;
  }

  async _encryptPayload(plaintext, scheme, nip04, nip44) {
    if (scheme === 'nip44_v2') {
      const convKey = nip44.v2.utils.getConversationKey(hexToBytes(this.secret), this.walletPubkey);
      return nip44.v2.encrypt(plaintext, convKey);
    }
    return await nip04.encrypt(this.secret, this.walletPubkey, plaintext);
  }

  async _decryptPayload(ciphertext, preferredScheme, nip04, nip44) {
    const looksNip04 = typeof ciphertext === 'string' && ciphertext.includes('?iv=');
    const canNip44 = !!(nip44 && nip44.v2 && typeof nip44.v2.decrypt === 'function'
      && nip44.v2.utils && typeof nip44.v2.utils.getConversationKey === 'function');
    const tryOrder = looksNip04
      ? ['nip04', 'nip44_v2']
      : (preferredScheme === 'nip44_v2' ? ['nip44_v2', 'nip04'] : ['nip04', 'nip44_v2']);

    let lastErr = null;
    for (const scheme of tryOrder) {
      try {
        if (scheme === 'nip44_v2' && canNip44) {
          const convKey = nip44.v2.utils.getConversationKey(hexToBytes(this.secret), this.walletPubkey);
          return nip44.v2.decrypt(ciphertext, convKey);
        }
        if (scheme === 'nip04' && nip04 && typeof nip04.decrypt === 'function') {
          return await nip04.decrypt(this.secret, this.walletPubkey, ciphertext);
        }
      } catch (e) {
        lastErr = e;
      }
    }
    throw lastErr || new Error('Failed to decrypt NWC response');
  }

  /**
   * ボルト11インボイスを支払う
   * @param {string} invoice BOLT11
   * @param {number} timeoutMs タイムアウト (ミリ秒)
   * @returns {Promise<string>} preimage (支払い証明)
   */
  async payInvoice(invoice, timeoutMs = 60000) {
    const SimplePool = getSimplePool();
    const pool = new SimplePool();
    const nip04 = getNip04();
    const nip44 = getNip44();
    const finalizeEvent = getFinalizeEvent();

    if (!pool || (!nip04 && !nip44) || !finalizeEvent) {
      throw new Error('Nostr tools, nip04/nip44, or finalizeEvent function not available');
    }

    const scheme = await this._detectEncryption(pool, nip44);
    if (scheme === 'nip04' && !nip04) {
      throw new Error('NIP-04 unavailable for NWC wallet');
    }

    // リクエストの組み立て
    const reqPayload = {
      method: 'pay_invoice',
      params: { invoice }
    };

    // 暗号化 (接続用ephemeral秘密鍵とウォレットの公開鍵を使用)
    const encryptedContent = await this._encryptPayload(JSON.stringify(reqPayload), scheme, nip04, nip44);

    const tags = scheme === 'nip44_v2'
      ? [['p', this.walletPubkey], ['encryption', 'nip44_v2']]
      : [['p', this.walletPubkey]];

    const draft = {
      kind: 23194,
      created_at: Math.floor(Date.now() / 1000),
      tags,
      content: encryptedContent,
      pubkey: this.clientPubkey
    };

    // 署名
    const reqEvent = finalizeEvent(draft, hexToBytes(this.secret));
    const reqEventId = reqEvent.id;

    return new Promise((resolve, reject) => {
      let sub = null;
      let timeout = null;
      let isSettled = false;

      const cleanup = () => {
        isSettled = true;
        if (timeout) clearTimeout(timeout);
        if (sub) {
          try { sub.close(); } catch (e) {}
        }
        try {
          if (typeof pool.close === 'function') pool.close(this.relays);
        } catch (_e) {}
      };

      // タイムアウト設定
      timeout = setTimeout(() => {
        if (isSettled) return;
        cleanup();
        reject(new Error('NWC payment timeout'));
      }, timeoutMs);

      // レスポンス購読用フィルター（リレー側のマッチングを確実にするため最小限のクエリにする）
      const filter = {
        kinds: [23195],
        '#e': [reqEventId]
      };

      try {
        sub = pool.subscribeMany(this.relays, [filter], {
          onevent: async (event) => {
            if (isSettled) return;

            // 安全性の検証：送信者がウォレット公開鍵と一致することを確認
            if (event.pubkey !== this.walletPubkey) {
              console.warn('[NWC] Ignore response from unexpected pubkey:', event.pubkey);
              return;
            }

            try {
              // 復号
              const decrypted = await this._decryptPayload(event.content, scheme, nip04, nip44);
              const payload = JSON.parse(decrypted);

              if (payload.error) {
                cleanup();
                const errMsg = payload.error.message || 'NWC payment failed';
                reject(new Error(errMsg));
              } else if (payload.result && payload.result.preimage) {
                cleanup();
                resolve(payload.result.preimage);
              } else {
                cleanup();
                reject(new Error('Invalid response payload from NWC wallet'));
              }
            } catch (e) {
              console.error('[NWC] Failed to process response event:', e);
              cleanup();
              reject(e);
            }
          }
        });

        // リクエストのパブリッシュ
        const pubs = pool.publish(this.relays, reqEvent);
        awaitAny(pubs)
          .then(() => {
            console.debug('[NWC] Payment request published:', reqEventId);
          })
          .catch(err => {
            console.error('[NWC] Failed to publish NWC request event:', err);
            cleanup();
            reject(err);
          });

      } catch (err) {
        cleanup();
        reject(err);
      }
    });
  }
}
