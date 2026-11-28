// ============================================================================
// nostr-yo (SPEC.md 準拠) 判定・パースヘルパー
// ============================================================================

const HEX64_RE = /^[0-9a-f]{64}$/i;
const MAX_YO_EMOJI_URL_LENGTH = 2048;

export function isValidHex64(value) {
  return typeof value === 'string' && HEX64_RE.test(value);
}

/**
 * nostr-yo の emoji タグ画像 URL 検証
 * - https:// プロトコルのみ許可
 * - 認証情報（username / password）が空
 * - 2048 文字以下、空白文字なし
 */
export function isValidYoEmojiUrl(url) {
  if (typeof url !== 'string' || url.length === 0 || url.length > MAX_YO_EMOJI_URL_LENGTH) {
    return false;
  }
  if (/\s/.test(url)) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username !== '' || parsed.password !== '') return false;
    if (!parsed.hostname) return false;
    return true;
  } catch (_e) {
    return false;
  }
}

/**
 * nostr-yo 形式イベント（宛先 p が任意の有効な 64 桁 hex）を検証・抽出
 * 条件（SPEC.md 準拠）:
 * - ev.kind === 7 かつ ev.content === ':yo:'
 * - emoji タグがちょうど 1 つで、t[1] === 'yo' かつ t[2] が有効な https URL
 * - p タグがちょうど 1 つで、値が有効な 64 桁 hex
 * - e タグがちょうど 1 つで、値が有効な 64 桁 hex（第 4 要素 t[3] にヒントがある場合は p タグと一致）
 * - k タグに "0" があり、a タグが存在しない
 * - ["t", "yo"] は旧バージョン互換のため必須条件に含めない
 */
export function parseNostrYoEvent(ev) {
  if (!ev || typeof ev !== 'object') return null;
  if (Number(ev.kind) !== 7 || ev.content !== ':yo:') return null;
  if (!Array.isArray(ev.tags)) return null;

  const emojiTags = [];
  const pTags = [];
  const eTags = [];
  let hasK0 = false;

  for (const tag of ev.tags) {
    if (!Array.isArray(tag) || tag.length === 0) continue;
    const name = tag[0];
    if (name === 'a') return null;
    if (name === 'emoji') emojiTags.push(tag);
    else if (name === 'p') pTags.push(tag);
    else if (name === 'e') eTags.push(tag);
    else if (name === 'k' && tag[1] === '0') hasK0 = true;
  }

  if (!hasK0) return null;
  if (emojiTags.length !== 1) return null;
  if (pTags.length !== 1) return null;
  if (eTags.length !== 1) return null;

  const emojiTag = emojiTags[0];
  if (emojiTag[1] !== 'yo' || !isValidYoEmojiUrl(emojiTag[2])) return null;

  const pTag = pTags[0];
  if (!isValidHex64(pTag[1])) return null;
  const targetPubkey = pTag[1];
  const targetPubkeyLower = targetPubkey.toLowerCase();

  const eTag = eTags[0];
  if (!isValidHex64(eTag[1])) return null;

  // 第 4 要素（index 3）に pubkey ヒントがある場合は宛先 pubkey と一致必須
  if (eTag.length >= 4 && eTag[3] !== undefined && eTag[3] !== null && eTag[3] !== '') {
    if (!isValidHex64(eTag[3]) || eTag[3].toLowerCase() !== targetPubkeyLower) {
      return null;
    }
  }

  return {
    targetPubkey,
    targetEventId: eTag[1],
    emojiUrl: emojiTag[2],
    relayHint: typeof eTag[2] === 'string' ? eTag[2] : ''
  };
}

/**
 * 宛先不問で nostr-yo 形式イベントかどうか判定（ラベル表示用）
 */
export function isNostrYoEvent(ev) {
  return parseNostrYoEvent(ev) !== null;
}

/**
 * 自分宛てに受信した nostr-yo イベントかどうか判定（SPEC.md 準拠）
 */
export function isNostrYo(ev, myPubkey) {
  if (!isValidHex64(myPubkey)) return false;
  const parsed = parseNostrYoEvent(ev);
  if (!parsed) return false;
  return parsed.targetPubkey.toLowerCase() === myPubkey.toLowerCase();
}

/**
 * 「Yo! を返す」ボタンを表示・実行可能か判定
 * - 読み取り専用ではない
 * - isNostrYo(ev, myPubkey) を満たす
 * - 自分自身からの送信ではなく、送信者 pubkey が有効な 64 桁 hex
 */
export function canReplyNostrYo(ev, myPubkey, isReadOnly = false) {
  if (isReadOnly) return false;
  if (!isNostrYo(ev, myPubkey)) return false;
  if (!isValidHex64(ev.pubkey)) return false;
  return ev.pubkey.toLowerCase() !== myPubkey.toLowerCase();
}
