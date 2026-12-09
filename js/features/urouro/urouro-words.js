// ============================================================================
// うろうろ: 投稿テキストからのトピックワード抽出・近接マッチング
// ============================================================================

const JA_STOPWORDS = new Set([
  'これ', 'それ', 'あれ', 'どれ', 'ここ', 'そこ', 'あそこ', 'どこ',
  'この', 'その', 'あの', 'どの', 'こう', 'そう', 'ああ', 'どう',
  'こと', 'もの', 'ところ', 'ため', 'よう', 'はず', 'わけ',
  'です', 'ます', 'でした', 'ました', 'ません', 'でしょ', 'だろう',
  'する', 'して', 'した', 'しない', 'します', 'できる', 'できた', 'なる', 'なっ', 'ない', 'なく', 'なかっ',
  'いる', 'ある', 'あり', 'あっ', 'おる', 'いるん', 'てる', 'てた', 'ている', 'ていた', 'てない',
  'から', 'まで', 'より', 'ほど', 'だけ', 'しか', 'ばかり', 'など', 'とか', 'かも', 'かな',
  'のに', 'ので', 'けど', 'けれど', 'けれども', 'でも', 'しかし', 'そして', 'それに', 'それで',
  'または', 'あるいは', 'つまり', 'ちなみに', 'ところで',
  'もう', 'まだ', 'ちょっと', 'なんか', 'なんだか', 'ほんと', 'ほんとう', '本当', 'マジ', 'まじ',
  'すごく', 'すごい', 'とても', 'かなり', 'けっこう', '結構', 'だいぶ', '少し', 'ちょっとだけ',
  'わたし', 'あなた', 'みんな', 'だれ', 'なに', 'なん', '自分', '相手',
  'いい', 'よい', 'よく', 'わるい', 'わるく',
  'っぽい', 'みたい', 'らしい', '感じ', '気', '今'
]);

const EN_STOPWORDS = new Set([
  'the', 'and', 'for', 'that', 'this', 'with', 'you', 'your', 'are', 'was', 'were',
  'have', 'has', 'had', 'from', 'not', 'but', 'what', 'when', 'where', 'who', 'why',
  'how', 'just', 'like', 'can', 'could', 'would', 'should', 'will', 'all', 'out',
  'one', 'two', 'get', 'got', 'its', 'too', 'now', 'good', 'very', 'more', 'some',
  'about', 'into', 'than', 'then', 'them', 'they', 'their', 'there', 'here', 'been',
  'being', 'also', 'only', 'really', 'much', 'lol', 'lmao', 'http', 'https', 'www'
]);

const MAX_TOKENS_PER_EVENT = 24;
const PURE_HIRAGANA_RE = /^[\u3040-\u309Fー]+$/;
const ASCII_WORD_RE = /^[A-Za-z0-9_-]+$/;
const PURE_DIGITS_RE = /^\d+$/;
const HAS_LETTER_OR_KANA_KANJI_RE = /[\p{L}]/u;
const EXTENDED_PICTOGRAPHIC_SEQ_RE = /(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)/gu;

let wordSegmenter = null;
function getWordSegmenter() {
  if (wordSegmenter !== undefined && wordSegmenter !== null) return wordSegmenter;
  if (typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function') {
    try {
      wordSegmenter = new Intl.Segmenter('ja', { granularity: 'word' });
      return wordSegmenter;
    } catch (_e) {
      wordSegmenter = null;
    }
  } else {
    wordSegmenter = null;
  }
  return wordSegmenter;
}

function cleanTextForWords(content) {
  if (!content || typeof content !== 'string') return '';
  return content
    .replace(/https?:\/\/[^\s<>"'`]+/gi, ' ')
    .replace(/nostr:(?:npub1|nprofile1|note1|nevent1|naddr1|nsec1)[a-z0-9]+/gi, ' ')
    .replace(/:[a-zA-Z0-9_+-]+:/g, ' ')
    .replace(/<[^>]+>/g, ' ')
    .normalize('NFKC');
}

function segmentWords(text) {
  const seg = getWordSegmenter();
  if (seg) {
    const out = [];
    for (const part of seg.segment(text)) {
      if (part && part.isWordLike && part.segment) {
        out.push(part.segment);
      }
    }
    return out;
  }
  return text.match(/[A-Za-z0-9_-]+|[\u3040-\u309F\u30A0-\u30FF\u4E00-\u9FFF\u3400-\u4DBF]+/g) || [];
}

function addToken(set, token) {
  if (!token || set.size >= MAX_TOKENS_PER_EVENT) return;
  set.add(token);
}

/**
 * Nostr イベントからマッチング用トークン集合を抽出する
 * @param {object} ev
 * @returns {Set<string>}
 */
export function extractMatchWords(ev) {
  const tokens = new Set();
  if (!ev || typeof ev !== 'object') return tokens;

  const content = typeof ev.content === 'string' ? ev.content : '';
  const tags = Array.isArray(ev.tags) ? ev.tags : [];

  // 1. ハッシュタグ (t タグ)
  for (const tag of tags) {
    if (!Array.isArray(tag) || tag[0] !== 't' || !tag[1]) continue;
    const cleaned = String(tag[1]).trim().replace(/^#+/, '').normalize('NFKC').toLowerCase();
    if (!cleaned || PURE_DIGITS_RE.test(cleaned)) continue;
    addToken(tokens, `tag:${cleaned}`);
  }

  // 2. NIP-30 カスタム絵文字 (emoji タグが本文に現れるもの)
  for (const tag of tags) {
    if (!Array.isArray(tag) || tag[0] !== 'emoji' || !tag[1]) continue;
    const shortcode = String(tag[1]).trim();
    if (!shortcode) continue;
    if (content.includes(`:${shortcode}:`)) {
      addToken(tokens, `emoji:${shortcode.toLowerCase()}`);
    }
  }

  // 3. Unicode 絵文字
  try {
    const emojis = content.match(EXTENDED_PICTOGRAPHIC_SEQ_RE);
    if (emojis) {
      for (const em of emojis) {
        const cleanEm = em.replace(/\uFE0F/g, '');
        if (cleanEm) addToken(tokens, `em:${cleanEm}`);
      }
    }
  } catch (_e) { }

  // 4. 本文ワード (Intl.Segmenter)
  const cleaned = cleanTextForWords(content);
  if (cleaned) {
    const segments = segmentWords(cleaned);
    for (const rawSeg of segments) {
      if (tokens.size >= MAX_TOKENS_PER_EVENT) break;
      const seg = rawSeg.trim();
      if (!seg) continue;
      if (PURE_DIGITS_RE.test(seg)) continue;
      if (!HAS_LETTER_OR_KANA_KANJI_RE.test(seg)) continue;

      if (ASCII_WORD_RE.test(seg)) {
        const lower = seg.toLowerCase();
        if (lower.length < 3) continue;
        if (EN_STOPWORDS.has(lower)) continue;
        addToken(tokens, `w:${lower}`);
        continue;
      }

      if (PURE_HIRAGANA_RE.test(seg) && seg.length < 3) continue;
      if (seg.length < 2) continue;
      if (JA_STOPWORDS.has(seg)) continue;

      addToken(tokens, `w:${seg.toLowerCase()}`);
    }
  }

  return tokens;
}

/**
 * 内部トークンをバッジ表示用の文字列に整形する
 * @param {string} token
 * @returns {string}
 */
export function formatMatchTokenLabel(token) {
  if (!token || typeof token !== 'string') return '';
  if (token.startsWith('tag:')) return `#${token.slice(4)}`;
  if (token.startsWith('emoji:')) return `:${token.slice(6)}:`;
  if (token.startsWith('em:')) return token.slice(3);
  if (token.startsWith('w:')) return token.slice(2);
  return token;
}

function tokenWeight(token) {
  if (token.startsWith('tag:') || token.startsWith('emoji:') || token.startsWith('em:')) {
    return 2;
  }
  return 1;
}

/**
 * 画面内の候補ユーザーから同じワードで話している最適な相手を探す
 * @param {Set<string>} tokens
 * @param {Iterable<{pubkey: string, tokens?: Set<string>, lastSpokenAt?: number, leaving?: boolean}>} candidates
 * @param {string} excludePubkey
 * @returns {{pubkey: string, token: string, label: string, score: number}|null}
 */
export function findSharedWordTarget(tokens, candidates, excludePubkey) {
  if (!tokens || tokens.size === 0 || !candidates) return null;

  let best = null;
  for (const cand of candidates) {
    if (!cand || !cand.pubkey || cand.pubkey === excludePubkey) continue;
    if (cand.leaving) continue;
    const candTokens = cand.tokens;
    if (!candTokens || candTokens.size === 0) continue;

    let score = 0;
    let bestToken = null;
    let bestTokenScore = 0;

    for (const tok of tokens) {
      if (!candTokens.has(tok)) continue;
      const w = tokenWeight(tok);
      score += w;
      if (w > bestTokenScore) {
        bestTokenScore = w;
        bestToken = tok;
      }
    }

    if (score <= 0 || !bestToken) continue;

    const spokenAt = Number(cand.lastSpokenAt || 0);
    if (
      !best ||
      score > best.score ||
      (score === best.score && spokenAt > best.spokenAt)
    ) {
      best = {
        pubkey: cand.pubkey,
        token: bestToken,
        label: formatMatchTokenLabel(bestToken),
        score,
        spokenAt
      };
    }
  }

  if (!best) return null;
  return {
    pubkey: best.pubkey,
    token: best.token,
    label: best.label,
    score: best.score
  };
}
