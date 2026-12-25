// ============================================================================
// 認証・イベントアクション
// ============================================================================

import { getPublicKey as getPublicKeyFn, getFinalizeEvent, getKinds, getNip19 } from '../../core/nostr-compat.js';
import { awaitAny, buildReactionEmojiTags, getReactionContent, getReactionEmojiTags, showToast, isRelativeOrLocalEmojiUrl } from '../../utils/utils.js';
import { extractEmojiTagsFromText } from '../emoji/custom-emoji-store.js';
import { t } from '../../utils/i18n.js';
import { DEFAULT_OMOCHAT_RELAYS } from '../../config/constants.js';
import { signer } from '../../core/signer.js';
import { getCustomEmojis, getSettingsManager } from '../../core/app-context.js';
import { isReadOnlyAccount } from '../../core/account-manager.js';
import { cacheEvent } from '../../core/state.js';
import { isValidHex64, parseNostrYoEvent, canReplyNostrYo } from '../../utils/helpers/nostr-yo.js';
import { getNip07PublicKey, signNip07Event } from '../../core/nip07.js';
import { playFamicomSfx } from '../../utils/famicom-sfx.js';
import { recordActivityCount, recordUrouroChannelPost, recordUrouroChannelReact, isUrouroChannelMessage, UROURO_CHANNEL_ID } from '../urouro/urouro-equipment.js';

function reportActionFailure(message, statusEl) {
  if (statusEl) statusEl.textContent = message || '';
  if (!message) return;
  playFamicomSfx('error');
  try { showToast(message, { type: 'error', duration: 6000 }); } catch (_e) {}
}

export function notifyPublishedEvent(ev) {
  // omochat の活動を端末ローカルで数える（将来材料。投稿・リアクションは
  // うろうろの同期カウンタ側で数える）
  try {
    if (ev && ev.pubkey && (ev.kind === 1 || ev.kind === 42 || ev.kind === 1111 || ev.kind === 20000)) {
      const content = String(ev.content || '');
      if (content.startsWith('* 🫂')) recordActivityCount(ev.pubkey, 'omochatHug');
      if (content.startsWith('* 🐟')) recordActivityCount(ev.pubkey, 'omochatFish');
    }
    // うろうろチャンネルへの投稿は実績カウンタへ直接記録する
    // （広場を開いていない間・うろうろビュー未初期化でも数える）
    if (ev && ev.pubkey && ev.kind === 42 && Array.isArray(ev.tags)
      && ev.tags.some(tag => tag[0] === 'e' && tag[1] === UROURO_CHANNEL_ID)) {
      recordUrouroChannelPost(ev.pubkey);
    }
  } catch (_e) {}
  try {
    if (ev && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('nokakoi:eventPublished', { detail: { event: ev } }));
    }
  } catch (_e) {}
}

/**
 * サインイン順序を解決（署名モードに応じて）
 */
export function resolveLoginOrder(state) {
  if (state.signer === 'nip07') return ['nip07'];
  if (state.signer === 'nsec') return ['nsec'];
  if (state.signer === 'nip46') return ['nip46'];
  // autoモード: nip07→nsec→nip46の優先順
  return ['nip07', 'nsec', 'nip46'];
}

/**
 * 本文中の nostr:npub1... や nostr:nprofile1... から pubkey を抽出し、p タグを追加
 */
function addMentionTags(draft) {
  if (!draft || !draft.content) return;
  if (draft.kind !== 1 && draft.kind !== 42 && draft.kind !== 1111) return;

  try {
    const nip19 = getNip19();
    if (!nip19) return;

    // nostr:(npub|nprofile) にマッチする正規表現
    const regex = /nostr:(npub1[a-z0-9]+|nprofile1[a-z0-9]+)/gi;
    let match;
    const foundPubkeys = new Set();

    while ((match = regex.exec(draft.content)) !== null) {
      try {
        const bech32 = match[1];
        const decoded = nip19.decode(bech32);
        let pubkey = null;
        if (decoded.type === 'npub') {
          pubkey = decoded.data;
        } else if (decoded.type === 'nprofile') {
          pubkey = decoded.data.pubkey;
        }

        if (pubkey && !foundPubkeys.has(pubkey)) {
          foundPubkeys.add(pubkey);
          if (!draft.tags) draft.tags = [];
          const alreadyExists = draft.tags.some(t => Array.isArray(t) && t[0] === 'p' && t[1] === pubkey);
          if (!alreadyExists) {
            draft.tags.push(['p', pubkey]);
          }
        }
      } catch (e) {
        console.warn('[Actions] メンションタグの解析に失敗:', match[0], e);
      }
    }
  } catch (e) {
    console.warn('[Actions] メンションタグ抽出処理全体でエラー:', e);
  }
}

/**
 * 本文中の #ハッシュタグ から t タグを追加 (半角#のみ対象、小文字統一)
 */
function addHashtagTags(draft) {
  if (!draft || !draft.content) return;
  if (draft.kind !== 1 && draft.kind !== 42 && draft.kind !== 1111) return;

  try {
    const regex = /(?:^|\s)#([^\s#!"$%&'()*+,\-./:;<=>?@[\\\]^`{|}~]+)/g;
    let match;
    const foundTags = new Set();

    while ((match = regex.exec(draft.content)) !== null) {
      try {
        let tag = match[1];
        if (!tag) continue;
        if (/^\d+$/.test(tag)) continue; // 数字のみは除外

        tag = tag.toLowerCase();

        if (!foundTags.has(tag)) {
          foundTags.add(tag);
          if (!draft.tags) draft.tags = [];
          const alreadyExists = draft.tags.some(t => Array.isArray(t) && t[0] === 't' && t[1] && t[1].toLowerCase() === tag);
          if (!alreadyExists) {
            draft.tags.push(['t', tag]);
          }
        }
      } catch (e) {
        console.warn('[Actions] ハッシュタグの解析に失敗:', match[0], e);
      }
    }
  } catch (e) {
    console.warn('[Actions] ハッシュタグ抽出処理全体でエラー:', e);
  }
}

/**
 * アドレス可能イベント (kind 30000-39999) の座標文字列 kind:pubkey:d-tag を返す
 */
function getAddressableCoordinate(ev) {
  if (!ev || typeof ev !== 'object') return null;
  const kind = Number(ev.kind);
  if (!Number.isInteger(kind) || kind < 30000 || kind >= 40000) return null;
  const pubkey = ensureHexPubkey(ev.pubkey);
  if (!pubkey) return null;
  const dTag = Array.isArray(ev.tags) ? ev.tags.find(t => Array.isArray(t) && t[0] === 'd') : null;
  const identifier = (dTag && dTag[1] != null) ? String(dTag[1]) : '';
  return `${kind}:${pubkey}:${identifier}`;
}

/**
 * 本文中の nostr:nevent1... / nostr:note1... / nostr:naddr1... から q タグを追加 (NIP-18)
 */
function addQuoteTags(draft) {
  if (!draft || !draft.content) return;
  if (draft.kind !== 1 && draft.kind !== 42 && draft.kind !== 1111) return;

  try {
    const nip19 = getNip19();
    if (!nip19 || typeof nip19.decode !== 'function') return;

    const regex = /nostr:(nevent1[a-z0-9]+|note1[a-z0-9]+|naddr1[a-z0-9]+)/gi;
    let match;
    const foundRefs = new Set();

    while ((match = regex.exec(draft.content)) !== null) {
      try {
        const decoded = nip19.decode(match[1]);
        let eventId = null;
        let coord = null;
        let relayHint = '';
        let author = '';

        if (decoded && decoded.type === 'nevent' && decoded.data) {
          eventId = decoded.data.id || null;
          if (Array.isArray(decoded.data.relays) && decoded.data.relays[0]) {
            relayHint = String(decoded.data.relays[0]);
          }
          if (decoded.data.author) author = String(decoded.data.author);
        } else if (decoded && decoded.type === 'note') {
          eventId = typeof decoded.data === 'string' ? decoded.data : (decoded.data && decoded.data.id) || null;
        } else if (decoded && decoded.type === 'naddr' && decoded.data) {
          const kindNum = Number(decoded.data.kind);
          const pk = ensureHexPubkey(decoded.data.pubkey);
          const identifier = decoded.data.identifier != null ? String(decoded.data.identifier) : '';
          if (Number.isInteger(kindNum) && kindNum >= 0 && pk) {
            coord = `${kindNum}:${pk}:${identifier}`;
            if (Array.isArray(decoded.data.relays) && decoded.data.relays[0]) {
              relayHint = String(decoded.data.relays[0]);
            }
          }
        }

        if (coord) {
          if (foundRefs.has(coord)) continue;
          foundRefs.add(coord);
          if (!draft.tags) draft.tags = [];
          const alreadyExists = draft.tags.some(t => Array.isArray(t) && t[0] === 'q' && t[1] === coord);
          if (alreadyExists) continue;
          draft.tags.push(relayHint ? ['q', coord, relayHint] : ['q', coord]);
          continue;
        }

        if (!eventId || !/^[0-9a-f]{64}$/i.test(eventId) || foundRefs.has(eventId)) continue;
        foundRefs.add(eventId);

        if (!draft.tags) draft.tags = [];
        const alreadyExists = draft.tags.some(t => Array.isArray(t) && t[0] === 'q' && t[1] === eventId);
        if (alreadyExists) continue;

        const tag = ['q', eventId];
        if (relayHint || author) {
          tag.push(relayHint || '');
          if (author) tag.push(author);
        }
        draft.tags.push(tag);
      } catch (e) {
        console.warn('[Actions] 引用タグの解析に失敗:', match[0], e);
      }
    }
  } catch (e) {
    console.warn('[Actions] 引用タグ抽出処理全体でエラー:', e);
  }
}

/**
 * NIP-30: 本文中の :shortcode: から emoji タグを自動追加
 */
function addCustomEmojiTags(draft) {
  if (!draft || !draft.content) return;
  const supportedKinds = [1, 6, 7, 16, 42, 1111, 20000];
  if (!supportedKinds.includes(draft.kind)) return;

  try {
    const customEmojis = getCustomEmojis();
    if (!customEmojis) return;
    const emojiTags = extractEmojiTagsFromText(draft.content, customEmojis);
    if (!Array.isArray(emojiTags) || emojiTags.length === 0) return;
    if (!draft.tags) draft.tags = [];
    for (const emojiTag of emojiTags) {
      const textShortcode = emojiTag[1];
      const alreadyExists = draft.tags.some(t =>
        Array.isArray(t) && t[0] === 'emoji' && t[1] === textShortcode
      );
      if (!alreadyExists) {
        draft.tags.push(emojiTag.slice(0, 4));
      }
    }
  } catch (e) {
    console.warn('[Actions] カスタム絵文字タグ追加に失敗:', e);
  }
}

/**
 * コンポーザーの CW 状態から content-warning タグを作る（NIP-36）
 */
export function buildContentWarningTag(cw) {
  if (!cw || !cw.enabled) return null;
  const reason = typeof cw.reason === 'string' ? cw.reason.trim() : '';
  return reason ? ['content-warning', reason] : ['content-warning'];
}

function addContentWarningTag(draft) {
  try {
    const cw = (typeof window !== 'undefined' && typeof window.getComposerCw === 'function')
      ? window.getComposerCw()
      : null;
    const tag = buildContentWarningTag(cw);
    if (!tag) return;
    if (!Array.isArray(draft.tags)) draft.tags = [];
    if (draft.tags.some(t => Array.isArray(t) && t[0] === 'content-warning')) return;
    draft.tags.push(tag);
  } catch (e) {
    console.warn('[Actions] CW タグ追加に失敗:', e);
  }
}

/**
 * 本文から p / t / q / emoji タグを補完（kind:1, 42, 1111 等）
 */
export function enrichDraftTagsFromContent(draft) {
  addMentionTags(draft);
  addHashtagTags(draft);
  addQuoteTags(draft);
  addCustomEmojiTags(draft);
  addContentWarningTag(draft);
}

// NIP-07 用のドラフト検証・補完 (aka-profiles / nostr-tools 等の厳格な検証エラーを防止)
function ensureHexPubkey(pk) {
  if (!pk || typeof pk !== 'string') return null;
  const clean = pk.trim();
  if (/^[0-9a-f]{64}$/i.test(clean)) return clean.toLowerCase();
  if (clean.startsWith('npub1')) {
    try {
      const nip19 = getNip19();
      if (nip19 && typeof nip19.decode === 'function') {
        const decoded = nip19.decode(clean);
        if (decoded && decoded.type === 'npub' && decoded.data) {
          return decoded.data;
        }
      }
    } catch (_e) {}
  }
  return null;
}

function sanitizeTags(tags) {
  if (!Array.isArray(tags)) return [];
  // null/undefined を文字列化し、配列でない要素を除外するだけ。
  // 末尾の空文字は NIP-10/22 のプレースホルダとして意味があるため除去しない。
  return tags
    .filter(t => Array.isArray(t) && t.length > 0)
    .map(t => t.map(val => (val === null || val === undefined) ? '' : String(val)));
}

/**
 * 現在の署名モードでイベントに署名
 */
export async function signEventWithMode(state, draft) {
  if (state && state.signer === 'read-only') {
    throw new Error(t('readonly.action_blocked') || 'Action blocked for read-only accounts');
  }
  if (draft && draft.tags) {
    draft.tags = sanitizeTags(draft.tags);
    for (const tag of draft.tags) {
      if (Array.isArray(tag) && tag[0] === 'emoji' && isRelativeOrLocalEmojiUrl(tag[2])) {
        console.warn(`[Emoji Warning] カスタム絵文字 :${tag[1]}: の画像URLが外部から参照できない形式です (${tag[2]})。外部クライアントで画像が表示されない可能性があります。`);
      }
    }
  }
  const getPublicKey = getPublicKeyFn();
  const finalizeEvent = getFinalizeEvent();

  // 実効署名者を決定（local sk があれば nsec 署名を優先）
  const effectiveSigner = signer.hasKey() ? 'nsec' : (state && state.signer) || 'auto';

  // デバッグ: 署名者選択と利用可否を追跡
  try {
    console.debug('[signEventWithMode] 設定署名者:', state && state.signer);
    console.debug('[signEventWithMode] 実効署名者:', effectiveSigner);
    console.debug('[signEventWithMode] state.sk の有無:', signer.hasKey());
    console.debug('[signEventWithMode] window.nostr 利用可否:', !!(window && window.nostr));
    console.debug('[signEventWithMode] window.nostr.signEvent 利用可否:', !!(window && window.nostr && window.nostr.signEvent));
    console.debug('[signEventWithMode] finalizeEvent 利用可否:', !!finalizeEvent);
    console.debug('[signEventWithMode] getPublicKey 利用可否:', !!getPublicKey);
    console.debug('[signEventWithMode] nip46 client 利用可否:', !!(state && state.nip46 && state.nip46.client));
  } catch (e) {
    // ログ出力エラーを無視
  }

  // NIP-46 署名（リモート署名者）
  // state.nip46.connected がずれる可能性があるため client.connected を直接確認
  if (state.signer === 'nip46' && state.nip46 && state.nip46.client) {
    const client = state.nip46.client;
    try {
      await client.ensureConnected();
    } catch (e) {
      console.warn('[signEventWithMode] NIP-46 ensureConnected 失敗:', e);
      throw new Error((e && e.message) || '署名者が利用できません', { cause: e });
    }
    if (client.connected && client.remotePubkey) {
      return await client.signEvent(draft);
    }
    throw new Error('署名者が利用できません');
  }

  // local 秘密鍵がある場合は拡張依存を避けるため local 署名を優先
  if (effectiveSigner === 'nsec' && signer.hasKey()) {
    return signer.sign(draft);
  }

  const signWithNip07 = async (d) => {
    let hexPk = ensureHexPubkey(d.pubkey);
    if (!hexPk) {
      if (state && state.pubkey) hexPk = ensureHexPubkey(state.pubkey);
      if (!hexPk) hexPk = ensureHexPubkey(localStorage.getItem('pubkey'));
    }

    // 事前チェック: 拡張機能の現在の公開鍵を取得してログイン中アカウントとの一致を検証
    if (window.nostr && typeof window.nostr.getPublicKey === 'function') {
      let extPk = null;
      try {
        extPk = await getNip07PublicKey();
      } catch (e) {
        console.warn('[signEventWithMode] window.nostr.getPublicKey 失敗:', e);
      }
      const normExtPk = extPk ? ensureHexPubkey(extPk) : null;
      if (normExtPk) {
        if (hexPk && normExtPk.toLowerCase() !== hexPk.toLowerCase()) {
          const shortExt = normExtPk.substring(0, 8) + '...';
          const shortTarget = hexPk.substring(0, 8) + '...';
          const errMsg = t('account.modal.nip07_mismatch') || `ブラウザ拡張機能側のアカウント (${shortExt}) が、ログイン中のアカウント (${shortTarget}) と一致しません。拡張機能側でアカウントを切り替えてからお試しください。`;
          throw new Error(errMsg);
        }
        if (!hexPk) {
          hexPk = normExtPk;
        }
      }
    }

    // nostr-tools/pure serializeEvent が厳格に求める 5 大要素プロパティ型 (tags内の全要素がstring型) で構成
    const validDraft = {
      kind: Number(d.kind),
      created_at: Number(d.created_at || Math.floor(Date.now() / 1000)),
      tags: sanitizeTags(d.tags),
      content: String(d.content || ''),
      pubkey: hexPk || ''
    };

    const signedEvent = await signNip07Event(validDraft);

    // 事後チェック: 返却された署名済みイベントの pubkey を検証
    if (signedEvent && signedEvent.pubkey) {
      const signedHex = ensureHexPubkey(signedEvent.pubkey);
      if (hexPk && signedHex && signedHex.toLowerCase() !== hexPk.toLowerCase()) {
        const shortExt = signedHex.substring(0, 8) + '...';
        const shortTarget = hexPk.substring(0, 8) + '...';
        const errMsg = t('account.modal.nip07_mismatch') || `ブラウザ拡張機能側のアカウント (${shortExt}) が、ログイン中のアカウント (${shortTarget}) と一致しません。拡張機能側でアカウントを切り替えてからお試しください。`;
        throw new Error(errMsg);
      }
    }

    return signedEvent;
  };

  // NIP-07 明示指定
  if ((state && state.signer === 'nip07' || effectiveSigner === 'nip07') && window.nostr && window.nostr.signEvent) {
    return await signWithNip07(draft);
  }

  // フォールバック: 拡張が利用可能なら試す
  if (window.nostr && window.nostr.signEvent) {
    return await signWithNip07(draft);
  }

  // 最後の手段として、local sk があれば finalizeEvent を再試行
  if (signer.hasKey()) {
    return signer.sign(draft);
  }

  throw new Error('署名者が利用できません');
}

// 署名済みイベントが id と sig を持つか検証
function ensureSignedEvent(ev) {
  if (!ev || typeof ev !== 'object') return false;
  if (!ev.id) return false;
  // 実装によって 'sig' または 'signature' を使う
  if (!ev.sig && !ev.signature) return false;
  return true;
}

// 重複トリガー防止のための簡易ランタイムロック（重複ハンドラ対策）
if (typeof window !== 'undefined') {
  window.__nokakoiActionLocks = window.__nokakoiActionLocks || {};
}

function acquireLock(name, ttl = 2000) {
  try {
    if (typeof window === 'undefined') return false;
    const locks = window.__nokakoiActionLocks || (window.__nokakoiActionLocks = {});
    const now = Date.now();
    if (locks[name] && (now - locks[name]) < ttl) return false;
    locks[name] = now;
    return true;
  } catch (e) {
    return true;
  }
}

function releaseLock(name) {
  try {
    if (typeof window === 'undefined') return;
    const locks = window.__nokakoiActionLocks || (window.__nokakoiActionLocks = {});
    delete locks[name];
  } catch (e) { }
}

// client タグ付与設定を localStorage/appSettings から取得するヘルパー
export function getClientAttachInfo() {
  try {
    const appSettings = JSON.parse(localStorage.getItem('appSettings') || '{}');
    const attach = (appSettings.attachClientName !== undefined) ? appSettings.attachClientName : true;
    const name = appSettings.clientName || 'nokakoi';

    // 指定どおり固定の handler event id と relay を使用
    const handlerEventId = '31990:21ac29561b5de90cdc21995fc0707525cd78c8a52d87721ab681d3d609d1e2df:1760607697586';
    const relay = 'wss://yabu.me/';

    return { attach, name, handlerEventId, relay };
  } catch (e) {
    return { attach: true, name: 'nokakoi', handlerEventId: '31990:21ac29561b5de90cdc21995fc0707525cd78c8a52d87721ab681d3d609d1e2df:1760607697586', relay: 'wss://yabu.me/' };
  }
}

/**
 * ノート投稿
 * @param {object} options - { kind, relays, tags }
 */
export async function publishNote(state, content, statusEl, options) {
  // 重複トリガー防止
  if (!acquireLock('publishNote')) {
    console.warn('[publishNote] 重複トリガーを無視');
    return false;
  }


  // race/stale state 回避のため、可能ならグローバル state を使用
  const effectiveState = (typeof window !== 'undefined' && window.__nostrState) ? window.__nostrState : state;

  window.__nokakoiLastAction = {
    type: 'publishNote',
    time: new Date().toISOString(),
    state: {
      signer: effectiveState.signer,
      sk: '[closure]',
      pubkey: localStorage.getItem('pubkey')
    },
    content,
    status: statusEl ? statusEl.textContent : undefined
  };

  try {
    if (!content || !content.trim()) return false;

    if (effectiveState.signer === 'read-only') {
      reportActionFailure(t('readonly.action_blocked'), statusEl);
      return false;
    }

    // 署名者チェック（skがなければエラー）
    if (effectiveState.signer === 'nsec' && !signer.hasKey()) {
      reportActionFailure(t('publish.nsec_error'), statusEl);
      return false;
    }

    if (!effectiveState.pool) {
      reportActionFailure(t('publish.no_lib'), statusEl);
      return false;
    }

    const { getWriteRelays } = await import('../../core/relay.js');
    const writeRelays = (options && options.relays && Array.isArray(options.relays) && options.relays.length > 0)
      ? options.relays
      : getWriteRelays(effectiveState.relays);

    if (!writeRelays.length) {
      reportActionFailure(t('publish.no_write_relays'), statusEl);
      return false;
    }

    const kinds = getKinds();
    const draft = {
      kind: (options && options.kind) ? options.kind : ((kinds && kinds.Text) || 1),
      created_at: Math.floor(Date.now() / 1000),
      tags: (options && options.tags) ? options.tags : [],
      content: content.trim(),
      pubkey: localStorage.getItem('pubkey') || ''
    };

    // NIP-30 カスタム絵文字タグは enrichDraftTagsFromContent(draft) で一括付与

    // bitchat（kind 20000）専用処理
    if (draft.kind === 20000) {
      if (!draft.tags.some(t => t[0] === 'g')) {
        let geohash = 'xn';
        try { const s = JSON.parse(localStorage.getItem('appSettings')); if(s && s.omochatGeohash) geohash = s.omochatGeohash; } catch(e){}
        draft.tags.push(['g', geohash]);
      }
      if (!draft.tags.some(t => t[0] === 'n')) {
        let name = 'Guest';
        try {
          const pk = draft.pubkey;
          const profiles = effectiveState.profiles;
          if (profiles && profiles.get) {
             const p = profiles.get(pk);
             if (p) {
               name = p.display_name || p.name || 'Guest';
             }
          }
        } catch(e) {}
        draft.tags.push(['n', name]);
      }
    }

    // 設定有効時のみ client タグ付与
    try {
      const ci = getClientAttachInfo();
      if (ci.attach && ci.name) {
        const third = ci.handlerEventId || '';
        const fourth = ci.relay || '';
        draft.tags.push(['client', ci.name, third, fourth]);
      }
    } catch (e) { }

    // 署名者に応じたメッセージ表示
    if (effectiveState.signer === 'nip07') {
      if (statusEl) statusEl.textContent = t('publish.signed_ext');
    } else {
      if (statusEl) statusEl.textContent = t('publish.signed');
    }

    enrichDraftTagsFromContent(draft);

    const ev = await signEventWithMode(effectiveState, draft);

    // 返却イベントが適切に署名済みか検証
    if (!ensureSignedEvent(ev)) {
      throw new Error(t('publish.failed', { msg: t('publish.sign_failed') }));
    }

    const pubs = await effectiveState.pool.publish(writeRelays, ev);

    if (statusEl) statusEl.textContent = t('publish.sending');
    await awaitAny(pubs);
    playFamicomSfx('publish');
    notifyPublishedEvent(ev);

    if (statusEl) statusEl.textContent = t('publish.posted');
    return true;
  } catch (e) {
    reportActionFailure(t('publish.failed', { msg: ((e && e.message) || e) }), statusEl);
    return false;
  } finally {
    // 重複イベント駆動を吸収するため少し遅延してロック解放
    setTimeout(() => releaseLock('publishNote'), 500);
  }
}

/**
 * イベントにリアクション
 */
export async function reactToEvent(state, targetEv, sym = '+') {
  const effectiveState = (typeof window !== 'undefined' && window.__nostrState) ? window.__nostrState : state;
  const reactionContent = getReactionContent(sym) || '+';
  const reactionEmojiTags = getReactionEmojiTags(sym).length ? getReactionEmojiTags(sym) : buildReactionEmojiTags(sym);
  window.__nokakoiLastAction = {
    type: 'reactToEvent',
    time: new Date().toISOString(),
    state: {
      signer: effectiveState.signer,
      sk: '[closure]',
      pubkey: localStorage.getItem('pubkey')
    },
    targetEv,
    sym
  };
  try {
    if (effectiveState.signer === 'read-only') {
      reportActionFailure(t('readonly.action_blocked'));
      return false;
    }
    if (!effectiveState.pool) {
      reportActionFailure(t('mute.no_pool'));
      return false;
    }

    // 署名者チェック（skがなければエラー）
    if (effectiveState.signer === 'nsec' && !signer.hasKey()) {
      reportActionFailure(t('publish.nsec_error'));
      return false;
    }

    const { getWriteRelays, getBestRelayHint } = await import('../../core/relay.js');
    const writeRelays = getWriteRelays(effectiveState.relays);

    if (!writeRelays.length) {
      reportActionFailure(t('publish.no_write_relays'));
      return false;
    }

    const targetRelayHint = getBestRelayHint(effectiveState, targetEv);
    const targetPubkey = ensureHexPubkey(targetEv.pubkey) || targetEv.pubkey || '';
    const tags = [
      targetPubkey ? ['e', targetEv.id, targetRelayHint, targetPubkey] : ['e', targetEv.id, targetRelayHint],
      ['p', targetEv.pubkey, targetRelayHint]
    ];
    const targetCoord = getAddressableCoordinate(targetEv);
    if (targetCoord) {
      tags.push(['a', targetCoord, targetRelayHint]);
    }

    // 対象イベントの kind を表す 'k' タグを追加（取得不可時は付与しない）
    try {
      if (targetEv && typeof targetEv.kind !== 'undefined' && targetEv.kind !== null) {
        tags.push(['k', String(targetEv.kind)]);
      }
    } catch (e) { }

    // NIP-30: カスタム絵文字の場合emojiタグ追加
    for (const emojiTag of reactionEmojiTags) {
      if (Array.isArray(emojiTag) && emojiTag[0] === 'emoji' && emojiTag[1] && emojiTag[2]) {
        tags.push(emojiTag.slice(0, 4));
      }
    }
    // 設定有効時のみ client タグ付与
    try {
      const ci = getClientAttachInfo();
      if (ci.attach && ci.name) {
        const third = ci.handlerEventId || '';
        const fourth = ci.relay || '';
        tags.push(['client', ci.name, third, fourth]);
      }
    } catch (e) { }

    const draft = {
      kind: 7,
      created_at: Math.floor(Date.now() / 1000),
      tags,
      content: reactionContent,
      pubkey: localStorage.getItem('pubkey') || ''
    };

    const ev = await signEventWithMode(effectiveState, draft);

    if (!ensureSignedEvent(ev)) {
      throw new Error(t('publish.sign_failed'));
    }

    const pubs = await effectiveState.pool.publish(writeRelays, ev);
    await awaitAny(pubs);
    playFamicomSfx('react');
    // うろうろチャンネルの投稿へのリアクション回数だけを数える
    // （どの投稿か・誰の投稿かは含めない）。リアクションの入口は
    // 複数ある（フィード委譲・絵文字モーダル・広場詳細）ため、
    // 全経路が通るここで記録する。発行通知より先に書く
    // （通知側の取り込みが古いカウンタで上書きしないように）
    try {
      if (isUrouroChannelMessage(targetEv)) {
        recordUrouroChannelReact(localStorage.getItem('pubkey') || '');
      }
    } catch (_e) { }
    notifyPublishedEvent(ev);
    return true;
  } catch (e) {
    console.warn('[Actions] リアクション送信失敗', e);
    reportActionFailure(t('publish.failed', { msg: ((e && e.message) || e) }));
    return false;
  }
}

function findCachedKind0Events(state, pubkey) {
  const results = [];
  if (!state || !isValidHex64(pubkey)) return results;
  const targetLower = pubkey.toLowerCase();
  const seenIds = new Set();

  const pushIfMatch = (ev) => {
    if (!ev || Number(ev.kind) !== 0) return;
    if (!isValidHex64(ev.id) || !isValidHex64(ev.pubkey)) return;
    if (ev.pubkey.toLowerCase() !== targetLower) return;
    const idLower = ev.id.toLowerCase();
    if (seenIds.has(idLower)) return;
    seenIds.add(idLower);
    results.push(ev);
  };

  try {
    if (state.eventCache && typeof state.eventCache.values === 'function') {
      for (const ev of state.eventCache.values()) pushIfMatch(ev);
    }
  } catch (_e) { }

  try {
    if (state.feeds && typeof state.feeds === 'object') {
      for (const feedName of Object.keys(state.feeds)) {
        const feed = state.feeds[feedName];
        if (feed && feed.map && typeof feed.map.values === 'function') {
          for (const ev of feed.map.values()) pushIfMatch(ev);
        }
      }
    }
  } catch (_e) { }

  return results;
}

function pickLatestValidKind0(events, pubkey) {
  if (!Array.isArray(events) || !isValidHex64(pubkey)) return null;
  const targetLower = pubkey.toLowerCase();
  const valid = events.filter(
    (ev) => ev && Number(ev.kind) === 0 && isValidHex64(ev.id) && isValidHex64(ev.pubkey) && ev.pubkey.toLowerCase() === targetLower
  );
  if (valid.length === 0) return null;
  valid.sort((a, b) => {
    const diff = Number(b.created_at || 0) - Number(a.created_at || 0);
    if (diff !== 0) return diff;
    return String(a.id).localeCompare(String(b.id));
  });
  return valid[0];
}

async function fetchLatestKind0ForPubkey(state, recipientPubkey, readRelays, fallbackRelays = []) {
  const candidates = findCachedKind0Events(state, recipientPubkey);

  const queryRelays = async (relays) => {
    if (!state || !state.pool || !Array.isArray(relays) || relays.length === 0) return;
    try {
      if (typeof state.pool.querySync === 'function') {
        const fetched = await state.pool.querySync(
          relays,
          { kinds: [0], authors: [recipientPubkey], limit: 10 },
          { maxWait: 3000 }
        );
        if (Array.isArray(fetched)) candidates.push(...fetched);
      } else if (typeof state.pool.get === 'function') {
        const fetched = await state.pool.get(relays, { kinds: [0], authors: [recipientPubkey] });
        if (fetched) candidates.push(fetched);
      }
    } catch (_e) { }
  };

  if (Array.isArray(readRelays) && readRelays.length > 0) {
    await queryRelays(readRelays);
  }

  let latest = pickLatestValidKind0(candidates, recipientPubkey);
  if (!latest && Array.isArray(fallbackRelays) && fallbackRelays.length > 0) {
    const extraRelays = fallbackRelays.filter(r => !Array.isArray(readRelays) || !readRelays.includes(r));
    if (extraRelays.length > 0) {
      await queryRelays(extraRelays);
      latest = pickLatestValidKind0(candidates, recipientPubkey);
    }
  }

  return latest;
}

/**
 * 受信した nostr-yo イベントに SPEC.md 準拠の Yo! を返す
 */
export async function replyWithNostrYo(state, receivedEv) {
  const effectiveState = (typeof window !== 'undefined' && window.__nostrState) ? window.__nostrState : state;
  const myPubkey = (effectiveState && effectiveState.pubkey)
    || (typeof localStorage !== 'undefined' ? localStorage.getItem('pubkey') : '')
    || '';

  try {
    if ((effectiveState && effectiveState.signer === 'read-only') || isReadOnlyAccount(effectiveState)) {
      reportActionFailure(t('readonly.action_blocked'));
      return false;
    }

    const parsedYo = parseNostrYoEvent(receivedEv);
    if (!parsedYo || !canReplyNostrYo(receivedEv, myPubkey, false)) {
      reportActionFailure(t('yo.invalid_target'));
      return false;
    }

    if (!effectiveState || !effectiveState.pool) {
      reportActionFailure(t('mute.no_pool'));
      return false;
    }

    if (effectiveState.signer === 'nsec' && !signer.hasKey()) {
      reportActionFailure(t('publish.nsec_error'));
      return false;
    }

    const { getWriteRelays, getReadRelays, getBestRelayHint, profileIndexerRelays } = await import('../../core/relay.js');
    const writeRelays = getWriteRelays(effectiveState.relays);
    if (!writeRelays.length) {
      reportActionFailure(t('publish.no_write_relays'));
      return false;
    }

    // 宛先 pubkey は必ず受信イベントの送信者（receivedEv.pubkey）を使う
    const recipientPubkey = receivedEv.pubkey;
    const readRelays = getReadRelays(effectiveState.relays);
    const latestKind0 = await fetchLatestKind0ForPubkey(
      effectiveState,
      recipientPubkey,
      readRelays,
      profileIndexerRelays
    );

    if (!latestKind0 || !isValidHex64(latestKind0.id)) {
      reportActionFailure(t('yo.profile_not_found'));
      return false;
    }

    try { cacheEvent(effectiveState, latestKind0); } catch (_e) { }

    const targetRelayHint = getBestRelayHint(effectiveState, latestKind0)
      || getBestRelayHint(effectiveState, receivedEv)
      || '';

    // SPEC.md 準拠の厳格タグ構成（a タグや余計な e/p/emoji タグは一切混ぜない）
    const tags = [
      ['e', latestKind0.id, targetRelayHint, recipientPubkey],
      ['p', recipientPubkey, targetRelayHint],
      ['k', '0'],
      ['emoji', 'yo', parsedYo.emojiUrl],
      ['t', 'yo']
    ];

    // 設定有効時のみ client タグ付与
    try {
      const ci = getClientAttachInfo();
      if (ci.attach && ci.name) {
        const third = ci.handlerEventId || '';
        const fourth = ci.relay || '';
        tags.push(['client', ci.name, third, fourth]);
      }
    } catch (_e) { }

    const draft = {
      kind: 7,
      created_at: Math.floor(Date.now() / 1000),
      tags,
      content: ':yo:',
      pubkey: myPubkey
    };

    const signedEv = await signEventWithMode(effectiveState, draft);
    if (!ensureSignedEvent(signedEv)) {
      throw new Error(t('publish.sign_failed'));
    }

    const pubs = await effectiveState.pool.publish(writeRelays, signedEv);
    await awaitAny(pubs);
    return true;
  } catch (e) {
    console.warn('[Actions] Yo! 返信送信失敗', e);
    reportActionFailure(t('publish.failed', { msg: ((e && e.message) || e) }));
    return false;
  }
}

/**
 * イベントに返信
 */
export async function replyToEvent(state, targetEv, text, options = {}) {
  const effectiveState = (typeof window !== 'undefined' && window.__nostrState) ? window.__nostrState : state;
  window.__nokakoiLastAction = {
    type: 'replyToEvent',
    time: new Date().toISOString(),
    state: {
      signer: effectiveState.signer,
      sk: '[closure]',
      pubkey: localStorage.getItem('pubkey')
    },
    text,
    targetEv,
  };

  try {
    if (!text || !text.trim()) return false;
    if (!effectiveState.pool) {
      reportActionFailure(t('mute.no_pool'));
      return false;
    }

    const { getWriteRelays } = await import('../../core/relay.js');

    // 署名者チェック（skがなければエラー）
    if (effectiveState.signer === 'nsec' && !signer.hasKey()) {
      reportActionFailure(t('publish.nsec_error'));
      return false;
    }

    const kinds = getKinds();
    let tags = [];
    let replyKind = (kinds && kinds.Text) || 1;

    // 設定管理から NIP-22 常時使用オプションと引用モード状態を取得
    const sm = getSettingsManager();
    const alwaysUseComment = sm && typeof sm.get === 'function' && sm.get('alwaysUseNip22Comment') === true;
    const quoteMode = Boolean(
      (typeof window !== 'undefined' && typeof window.getQuoteMode === 'function')
        ? window.getQuoteMode()
        : (typeof window !== 'undefined' && window.__nokakoiQuoteMode)
    );
    const isChannelChatOpen = (targetEv.kind === 42) && (
      (typeof window !== 'undefined' && typeof window.isChannelChatOpen === 'function')
        ? window.isChannelChatOpen()
        : (() => {
          try {
            const wrapper = document.querySelector('.channel-portal-wrapper');
            return !!(wrapper && wrapper.classList.contains('show-chat'));
          } catch (_e) { return false; }
        })()
    );

    if (targetEv.kind === 20000 && !quoteMode) {
      // kind:20000 omochat の返信は e/p タグを使用しない
      replyKind = 20000;
      tags = [];

      // 対象イベントの g タグを継承
      const targetG = (targetEv.tags || []).find(t => t[0] === 'g');
      if (targetG && targetG[1]) {
        tags.push(['g', targetG[1]]);
      }

      if (!tags.some(t => t[0] === 'g')) {
        let geohash = 'xn';
        try { const s = JSON.parse(localStorage.getItem('appSettings')); if(s && s.omochatGeohash) geohash = s.omochatGeohash; } catch(_e){}
        tags.push(['g', geohash]);
      }

      if (!tags.some(t => t[0] === 'n')) {
        let name = 'Guest';
        try {
          const pk = localStorage.getItem('pubkey');
          const profiles = effectiveState.profiles;
          if (profiles && profiles.get && pk) {
             const p = profiles.get(pk);
             if (p) {
               name = p.display_name || p.name || 'Guest';
             }
          }
        } catch(e) {}
        tags.push(['n', name]);
      }
    } else if (targetEv.kind === 42 && (isChannelChatOpen || !quoteMode)) {
      // チャンネル画面が開いている場合、または通常返信の場合は NIP-28 kind:42 で送信
      const { pickChannelRootId } = await import('../channel/channel.js');
      const { sendChannelMessage } = await import('../channel/channel-feed.js');
      const rootId = pickChannelRootId(targetEv);
      if (!rootId) {
        reportActionFailure(t('publish.failed', { msg: t('channel.resolve_root_failed') }));
        return false;
      }
      await sendChannelMessage(rootId, text, effectiveState, {
        replyToEvent: targetEv,
        isQuote: !!quoteMode
      });
      return true;
    } else if (quoteMode) {
      // 引用モード時は alwaysUseComment や対象 kind (1111 / 42 等) に関わらず NIP-18 の kind:1 引用ポストとして送信
      let targetRelayHint = '';
      const targetCoord = getAddressableCoordinate(targetEv);
      try {
        const { getBestRelayHint } = await import('../../core/relay.js');
        targetRelayHint = getBestRelayHint(effectiveState, targetEv) || '';
      } catch (e) { }
      if (targetCoord) {
        tags = [targetRelayHint ? ['q', targetCoord, targetRelayHint] : ['q', targetCoord]];
      } else {
        tags = [['q', targetEv.id, targetRelayHint, targetEv.pubkey || '']];
      }

      if (options && options.includedPubkeys) {
        const incSet = options.includedPubkeys instanceof Set
          ? options.includedPubkeys
          : new Set(Array.isArray(options.includedPubkeys) ? options.includedPubkeys : []);
        for (const pk of incSet) {
          if (!tags.some(t => t[0] === 'p' && t[1] === pk)) {
            const hint = (pk === targetEv.pubkey) ? targetRelayHint : '';
            tags.push(hint ? ['p', pk, hint] : ['p', pk]);
          }
        }
      }
    } else if (alwaysUseComment || targetEv.kind === 1111) {
      // NIP-22 (kind: 1111) コメント送信
      replyKind = 1111;
      try {
        const { getBestRelayHint, normalizeRelayUrl } = await import('../../core/relay.js');
        const { findEventById } = await import('../../core/state.js');
        const targetRelayHint = getBestRelayHint(effectiveState, targetEv);

        let rootId = null;
        let rootAddr = null;
        let rootKind = null;
        let rootPubkey = null;
        let rootRelayHint = '';

        if (Array.isArray(targetEv.tags)) {
          const KTag = targetEv.tags.find(t => Array.isArray(t) && t[0] === 'K' && t[1]);
          const PTag = targetEv.tags.find(t => Array.isArray(t) && t[0] === 'P' && t[1]);
          // 1. NIP-22 A / E タグ
          const ATag = targetEv.tags.find(t => Array.isArray(t) && t[0] === 'A' && t[1]);
          const ETag = targetEv.tags.find(t => Array.isArray(t) && t[0] === 'E' && t[1]);
          if (ATag) {
            rootAddr = ATag[1];
            if (ATag[2]) rootRelayHint = normalizeRelayUrl(ATag[2]);
            if (KTag) rootKind = KTag[1];
            if (PTag) rootPubkey = PTag[1];
            const parts = String(rootAddr).split(':');
            if (parts.length >= 3) {
              if (!rootKind && parts[0]) rootKind = parts[0];
              if (!rootPubkey && parts[1]) rootPubkey = ensureHexPubkey(parts[1]) || parts[1];
            }
          } else if (ETag) {
            rootId = ETag[1];
            if (ETag[2]) rootRelayHint = normalizeRelayUrl(ETag[2]);
            if (ETag[3]) rootPubkey = ETag[3];
            else if (PTag) rootPubkey = PTag[1];
            if (KTag) rootKind = KTag[1];
          } else {
            // 2. NIP-10 e タグ (mention タグを除外して root を解決)
            const isMentionETag = (t) => Array.isArray(t) && (t[3] === 'mention' || t[4] === 'mention' || t[2] === 'mention');
            const rootETag = targetEv.tags.find(t => Array.isArray(t) && t[0] === 'e' && t[1] && (t[2] === 'root' || t[3] === 'root' || t[4] === 'root'));
            if (rootETag) {
              rootId = rootETag[1];
              if (rootETag[2] && rootETag[2] !== 'root') rootRelayHint = normalizeRelayUrl(rootETag[2]);
              const pkCandidate = ensureHexPubkey(rootETag[4] || (rootETag[3] !== 'root' ? rootETag[3] : ''));
              if (pkCandidate) rootPubkey = pkCandidate;
            } else {
              const firste = targetEv.tags.find(t => Array.isArray(t) && t[0] === 'e' && t[1] && !isMentionETag(t));
              if (firste && firste[1] !== targetEv.id) {
                rootId = firste[1];
                if (firste[2] && firste[2] !== 'reply') rootRelayHint = normalizeRelayUrl(firste[2]);
              }
            }
          }
        }

        tags = [];
        const incSet = (options && options.includedPubkeys)
          ? (options.includedPubkeys instanceof Set
            ? options.includedPubkeys
            : new Set(Array.isArray(options.includedPubkeys) ? options.includedPubkeys : []))
          : null;
        const shouldNotify = (pk) => {
          if (!pk) return false;
          // includedPubkeys 未指定時は従来どおり通知。指定時はトグル ON のものだけ。
          return !incSet || incSet.has(pk);
        };
        const targetCoord = getAddressableCoordinate(targetEv);

        if (rootAddr || (rootId && rootId !== targetEv.id)) {
          // 親がルートとは別
          if (rootId && !rootAddr) {
            const rootEv = findEventById(effectiveState, rootId);
            if (rootEv) {
              if (!rootKind) rootKind = String(rootEv.kind);
              if (!rootPubkey) rootPubkey = rootEv.pubkey;
              if (!rootRelayHint) rootRelayHint = getBestRelayHint(effectiveState, rootEv);
            }
          }
          if (!rootKind && Number(targetEv.kind) === 1) {
            rootKind = '1';
          }

          const effectiveRootRelayHint = rootRelayHint || targetRelayHint;
          if (rootAddr) {
            tags.push(['A', rootAddr, effectiveRootRelayHint]);
          } else {
            tags.push(['E', rootId, effectiveRootRelayHint, rootPubkey || '']);
          }
          if (rootKind) tags.push(['K', String(rootKind)]);
          // ルート作者の P は通知トグル ON のときだけ（返信先本人と同一なら NIP-22 に従い保持）
          if (rootPubkey && (rootPubkey === targetEv.pubkey || shouldNotify(rootPubkey))) {
            tags.push(['P', rootPubkey, effectiveRootRelayHint]);
          }

          if (targetCoord) tags.push(['a', targetCoord, targetRelayHint]);
          tags.push(['e', targetEv.id, targetRelayHint, targetEv.pubkey]);
          tags.push(['k', String(targetEv.kind)]);
          tags.push(['p', targetEv.pubkey, targetRelayHint]);
        } else if (targetCoord) {
          // 親自体がアドレス可能イベントのルート
          tags.push(['A', targetCoord, targetRelayHint]);
          tags.push(['K', String(targetEv.kind)]);
          tags.push(['P', targetEv.pubkey, targetRelayHint]);
          tags.push(['a', targetCoord, targetRelayHint]);
          tags.push(['e', targetEv.id, targetRelayHint, targetEv.pubkey]);
          tags.push(['k', String(targetEv.kind)]);
          tags.push(['p', targetEv.pubkey, targetRelayHint]);
        } else {
          // 親自体がルート（トップレベルノート）— 返信先本人は常に通知
          tags.push(['E', targetEv.id, targetRelayHint, targetEv.pubkey]);
          tags.push(['K', String(targetEv.kind)]);
          tags.push(['P', targetEv.pubkey, targetRelayHint]);
          tags.push(['e', targetEv.id, targetRelayHint, targetEv.pubkey]);
          tags.push(['k', String(targetEv.kind)]);
          tags.push(['p', targetEv.pubkey, targetRelayHint]);
        }

        if (incSet) {
          for (const pk of incSet) {
            if (!pk || pk === targetEv.pubkey) continue;
            if (tags.some(t => (t[0] === 'p' || t[0] === 'P') && t[1] === pk)) continue;
            tags.push(['p', pk]);
          }
        }
      } catch (e) {
        tags = [
          ['E', targetEv.id, '', targetEv.pubkey],
          ['K', String(targetEv.kind)],
          ['P', targetEv.pubkey, ''],
          ['e', targetEv.id, '', targetEv.pubkey],
          ['k', String(targetEv.kind)],
          ['p', targetEv.pubkey, '']
        ];
      }
    } else {
      // NIP-10 の e タグ返信（mention マークの e タグは root に昇格させず、親の p タグを引き継ぐ）
      try {
        const { getBestRelayHint, normalizeRelayUrl } = await import('../../core/relay.js');
        const { findEventById } = await import('../../core/state.js');
        const targetRelayHint = getBestRelayHint(effectiveState, targetEv);
        const isMentionETag = (t) => Array.isArray(t) && (t[3] === 'mention' || t[4] === 'mention' || t[2] === 'mention');

        const parentETags = (targetEv.tags || []).filter(t => Array.isArray(t) && t[0] === 'e' && t[1] && !isMentionETag(t));
        let rootId = null;
        let rootTagRelayHint = '';
        let rootTagPubkey = null;
        if (parentETags.length > 0) {
          const rootTag = parentETags.find(t => t[3] === 'root' || t[4] === 'root');
          const picked = rootTag || parentETags[0];
          if (picked && picked[1] !== targetEv.id) {
            rootId = picked[1];
            if (picked[2] && /^wss?:\/\//i.test(picked[2])) {
              rootTagRelayHint = normalizeRelayUrl(picked[2]);
            }
            rootTagPubkey = ensureHexPubkey(picked[4] || (picked[3] !== 'root' && picked[3] !== 'reply' ? picked[3] : ''));
          }
        }

        const myPubkey = ensureHexPubkey((effectiveState && effectiveState.pubkey) || localStorage.getItem('pubkey') || '');
        const seenPTags = new Set();
        const threadPTags = [];
        for (const t of (targetEv.tags || [])) {
          if (!Array.isArray(t) || t[0] !== 'p' || !t[1]) continue;
          const pk = ensureHexPubkey(t[1]);
          if (!pk || pk === targetEv.pubkey || (myPubkey && pk === myPubkey) || seenPTags.has(pk)) continue;
          seenPTags.add(pk);
          threadPTags.push(t[2] ? ['p', pk, t[2]] : ['p', pk]);
        }

        const targetAuthorPk = ensureHexPubkey(targetEv.pubkey);
        if (rootId && rootId !== targetEv.id) {
          const rootEv = findEventById(effectiveState, rootId);
          const rootRelayHint = (rootEv ? getBestRelayHint(effectiveState, rootEv) : '') || rootTagRelayHint || targetRelayHint;
          const resolvedRootPk = ensureHexPubkey((rootEv && rootEv.pubkey) || rootTagPubkey || '');
          if (resolvedRootPk && resolvedRootPk !== targetAuthorPk && (!myPubkey || resolvedRootPk !== myPubkey) && !seenPTags.has(resolvedRootPk)) {
            seenPTags.add(resolvedRootPk);
            threadPTags.push(['p', resolvedRootPk, rootRelayHint]);
          }
          let effectiveThreadPTags = threadPTags;
          if (options && options.includedPubkeys) {
            const incSet = options.includedPubkeys instanceof Set
              ? options.includedPubkeys
              : new Set(Array.isArray(options.includedPubkeys) ? options.includedPubkeys : []);
            effectiveThreadPTags = threadPTags.filter(t => incSet.has(t[1]));
            for (const pk of incSet) {
              if (pk !== targetAuthorPk && !effectiveThreadPTags.some(t => t[1] === pk)) {
                effectiveThreadPTags.push(['p', pk]);
              }
            }
          }
          if (targetEv.pubkey) {
            effectiveThreadPTags.push(['p', targetEv.pubkey, targetRelayHint]);
          }
          const rootETagOut = resolvedRootPk
            ? ['e', rootId, rootRelayHint, 'root', resolvedRootPk]
            : ['e', rootId, rootRelayHint, 'root'];
          const replyETagOut = targetAuthorPk
            ? ['e', targetEv.id, targetRelayHint, 'reply', targetAuthorPk]
            : ['e', targetEv.id, targetRelayHint, 'reply'];
          tags = [rootETagOut, replyETagOut, ...effectiveThreadPTags];
        } else {
          let effectiveThreadPTags = threadPTags;
          if (options && options.includedPubkeys) {
            const incSet = options.includedPubkeys instanceof Set
              ? options.includedPubkeys
              : new Set(Array.isArray(options.includedPubkeys) ? options.includedPubkeys : []);
            effectiveThreadPTags = threadPTags.filter(t => incSet.has(t[1]));
            for (const pk of incSet) {
              if (pk !== targetAuthorPk && !effectiveThreadPTags.some(t => t[1] === pk)) {
                effectiveThreadPTags.push(['p', pk]);
              }
            }
          }
          if (targetEv.pubkey) {
            effectiveThreadPTags.push(['p', targetEv.pubkey, targetRelayHint]);
          }
          const rootETagOut = targetAuthorPk
            ? ['e', targetEv.id, targetRelayHint, 'root', targetAuthorPk]
            : ['e', targetEv.id, targetRelayHint, 'root'];
          tags = [rootETagOut, ...effectiveThreadPTags];
        }
      } catch (e) {
        tags = [
          ['e', targetEv.id, '', 'root'],
          ['p', targetEv.pubkey, '']
        ];
      }
    }

    // 投稿先リレーを決定: kind:20000 は omochat リレー、その他は通常 write リレー
    let writeRelays;
    if (replyKind === 20000) {
      try {
        const s = JSON.parse(localStorage.getItem('appSettings'));
        const isAuto = s && s.omochatAutoRelays !== false;
        if (isAuto) {
          const base = Array.isArray(s.omochatComputedRelays) ? s.omochatComputedRelays : [];
          const extra = Array.isArray(s.omochatExtraRelays) ? s.omochatExtraRelays : [];
          const combined = Array.from(new Set([...base, ...extra].map(r => (r || '').trim()).filter(Boolean)));
          if (combined.length > 0) {
            writeRelays = combined;
          } else if (s && Array.isArray(s.omochatRelays) && s.omochatRelays.length > 0) {
            writeRelays = s.omochatRelays.slice();
          } else {
            writeRelays = DEFAULT_OMOCHAT_RELAYS.slice();
          }
        } else if (s && Array.isArray(s.omochatRelays) && s.omochatRelays.length > 0) {
          writeRelays = s.omochatRelays.slice();
        } else {
          writeRelays = DEFAULT_OMOCHAT_RELAYS.slice();
        }
      } catch (e) {
        writeRelays = DEFAULT_OMOCHAT_RELAYS.slice();
      }
    } else {
      writeRelays = getWriteRelays(effectiveState.relays);
    }

    if (!writeRelays.length) {
      reportActionFailure(t('publish.no_write_relays'));
      return false;
    }

    try {
      const ci = getClientAttachInfo();
      if (ci.attach && ci.name) {
        const third = ci.handlerEventId || '';
        const fourth = ci.relay || '';
        tags.push(['client', ci.name, third, fourth]);
      }
    } catch (e) { }
    const draft = {
      kind: replyKind,
      created_at: Math.floor(Date.now() / 1000),
      tags,
      content: text.trim(),
      pubkey: localStorage.getItem('pubkey') || ''
    };

    // デバッグ: 署名前の signer 状態を記録
    try {
      console.debug('[replyToEvent] 署名前状態: state.signer=', effectiveState.signer, 'hasKey=', signer.hasKey(), 'pubkey=', localStorage.getItem('pubkey'));
    } catch (dbe) {
      // エラーを無視
    }

    enrichDraftTagsFromContent(draft);

    const ev = await signEventWithMode(effectiveState, draft);

    if (!ensureSignedEvent(ev)) {
      throw new Error(t('publish.sign_failed'));
    }

    const pubs = await effectiveState.pool.publish(writeRelays, ev);
    await awaitAny(pubs);
    playFamicomSfx('publish');
    notifyPublishedEvent(ev);
    return true;
  } catch (e) {
    // signer 利用可否の障害解析向け追加ログ
    try {
      console.error('[replyToEvent] 送信失敗時のstate:', {
        signer: effectiveState && effectiveState.signer,
        hasSk: signer.hasKey(),
        pubkey: localStorage.getItem('pubkey'),
        lastAction: window.__nokakoiLastAction
      });
    } catch (logErr) {
      console.error('[replyToEvent] デバッグログ出力に失敗', logErr);
    }

    console.warn('[Actions] 返信送信失敗', e);
    reportActionFailure(t('publish.failed', { msg: ((e && e.message) || e) }));
    return false;
  }
}

/**
 * イベントをリポスト（kind 6）
 */
export async function repostEvent(state, targetEv) {
  const effectiveState = (typeof window !== 'undefined' && window.__nostrState) ? window.__nostrState : state;
  window.__nokakoiLastAction = {
    type: 'repostEvent',
    time: new Date().toISOString(),
    state: {
      signer: effectiveState.signer,
      sk: '[closure]',
      pubkey: localStorage.getItem('pubkey')
    },
    targetEv
  };
  try {
    if (!effectiveState.pool) {
      reportActionFailure(t('mute.no_pool'));
      return false;
    }

    const { getWriteRelays, getBestRelayHint } = await import('../../core/relay.js');
    const writeRelays = getWriteRelays(effectiveState.relays);

    if (!writeRelays.length) {
      reportActionFailure(t('publish.no_write_relays'));
      return false;
    }

    const targetRelayHint = getBestRelayHint(effectiveState, targetEv);

    const kinds = getKinds();

    // kind:6 は kind:1 専用。それ以外は kind:16（Generic Repost）を使用
    let repostKind = 16;
    if (Number(targetEv && targetEv.kind) === 1) {
      repostKind = (kinds && kinds.Repost) || 6;
    }

    // NIP-18: リポスト（kind 6 / 16）
    // タグは'e'（イベントID）と'p'（投稿者pubkey）
    const tags = [
      ['e', targetEv.id, targetRelayHint],
      ['p', targetEv.pubkey, targetRelayHint]
    ];

    // kind:16（Generic Repost）では 'k' タグが必須。アドレス可能イベントは 'a' タグも付与
    if (repostKind === 16) {
      tags.push(['k', String(targetEv.kind)]);
      const targetCoord = getAddressableCoordinate(targetEv);
      if (targetCoord) {
        tags.push(['a', targetCoord, targetRelayHint]);
      }
    }

    try {
      const ci = getClientAttachInfo();
      if (ci.attach && ci.name) {
        const third = ci.handlerEventId || '';
        const fourth = ci.relay || '';
        tags.push(['client', ci.name, third, fourth]);
      }
    } catch (e) { }

    // contentは空文字にする
    const content = '';

    const draft = {
      kind: repostKind,
      created_at: Math.floor(Date.now() / 1000),
      tags,
      content: content,
      pubkey: localStorage.getItem('pubkey') || ''
    };

    const ev = await signEventWithMode(effectiveState, draft);

    if (!ensureSignedEvent(ev)) {
      throw new Error(t('publish.sign_failed'));
    }

    const pubs = await effectiveState.pool.publish(writeRelays, ev);
    await awaitAny(pubs);

    return true;
  } catch (e) {
    console.warn('[Actions] リポスト送信失敗', e);
    reportActionFailure(t('publish.failed', { msg: ((e && e.message) || e) }));
    return false;
  }
}
