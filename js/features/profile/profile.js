// ============================================================================
// プロフィール管理
// ============================================================================

import { profileIndexerRelays } from '../../core/relay.js';
import { truncateName, escapeHtml, replaceBadgeEmoji } from '../../utils/utils.js';
import { sanitizeUrlCandidate } from '../../utils/sanitize-url.js';
import { t } from '../../utils/i18n.js';

import { getNip19 as getNip19Compat } from '../../core/nostr-compat.js';
import { updateEventMuteDom } from '../../ui/renderers/render-helpers.js';

const PROFILE_CACHE_KEY = 'nostr_profiles_cache';
const CACHE_EXPIRY_MS = 24 * 60 * 60 * 1000; //24時間

// リレー過負荷を避けるためプロフィール取得の同時実行数を制限
const MAX_CONCURRENT_PROFILE_LOADS = 1;
let _profileLoadActive = 0;
const _profileLoadQueue = [];
function _enqueueProfileLoad(fn) {
  return new Promise((resolve, reject) => {
    _profileLoadQueue.push({ fn, resolve, reject });
    _dequeueProfileLoad();
  });
}
function _dequeueProfileLoad() {
  if (_profileLoadActive >= MAX_CONCURRENT_PROFILE_LOADS) return;
  const item = _profileLoadQueue.shift();
  if (!item) return;
  _profileLoadActive++;
  (async () => {
    try {
      const res = await item.fn();
      _profileLoadActive--;
      item.resolve(res);
    } catch (err) {
      _profileLoadActive--;
      item.reject(err);
    } finally {
      // 深い再帰を避けるため次ティックで再実行
      try { setTimeout(_dequeueProfileLoad, 0); } catch (e) { _dequeueProfileLoad(); }
    }
  })();
}

let _inMemoryProfileCache = null;
let _flushProfilesTimer = null;

/**
 * キャッシュ用に最小限の軽量フィールドのみ抽出
 */
export function sanitizeProfileForCache(profile, now = Date.now()) {
  if (!profile) return null;
  return {
    name: profile.name || '',
    display_name: profile.display_name || '',
    picture: profile.picture || '',
    nip05: profile.nip05 || '',
    lud16: profile.lud16 || '',
    cachedAt: now
  };
}

function getProfileCacheData() {
  if (_inMemoryProfileCache) return _inMemoryProfileCache;
  try {
    const cached = typeof localStorage !== 'undefined' ? localStorage.getItem(PROFILE_CACHE_KEY) : null;
    _inMemoryProfileCache = cached ? JSON.parse(cached) : {};
  } catch (e) {
    _inMemoryProfileCache = {};
  }
  return _inMemoryProfileCache;
}

/**
 * インメモリのプロフィールキャッシュを localStorage に遅延書き込み
 */
export function flushProfilesCacheToStorage() {
  if (_flushProfilesTimer) {
    clearTimeout(_flushProfilesTimer);
    _flushProfilesTimer = null;
  }
  if (!_inMemoryProfileCache || typeof localStorage === 'undefined') return;
  try {
    const allEntries = Object.entries(_inMemoryProfileCache);
    if (allEntries.length > 1000) {
      allEntries.sort((a, b) => (b[1].cachedAt || 0) - (a[1].cachedAt || 0));
      const limited = Object.fromEntries(allEntries.slice(0, 1000));
      _inMemoryProfileCache = limited;
      localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(limited));
    } else {
      localStorage.setItem(PROFILE_CACHE_KEY, JSON.stringify(_inMemoryProfileCache));
    }
  } catch (e) {
    console.warn('[Profile] プロフィールキャッシュ書き込み失敗:', e);
    try { localStorage.removeItem(PROFILE_CACHE_KEY); } catch (_) { }
  }
}

function scheduleFlushProfilesCache() {
  if (_flushProfilesTimer) return;
  _flushProfilesTimer = setTimeout(() => {
    _flushProfilesTimer = null;
    flushProfilesCacheToStorage();
  }, 1000);
}

try {
  if (typeof window !== 'undefined') {
    window.addEventListener('beforeunload', flushProfilesCacheToStorage);
  }
} catch (e) { }

/**
 * localStorageからプロフィールキャッシュを読み込む
 */
function loadProfileCache() {
  try {
    const data = getProfileCacheData();
    const profiles = new Map();

    // 有効期限切れを除外
    const now = Date.now();
    for (const [pubkey, entry] of Object.entries(data)) {
      if (entry && entry.cachedAt && (now - entry.cachedAt) < CACHE_EXPIRY_MS) {
        profiles.set(pubkey, entry);
      }
    }

    return profiles;
  } catch (e) {
    console.warn('[Profile] プロフィールキャッシュの読み込み失敗:', e);
    return new Map();
  }
}

/**
 * 複数プロフィールを一括でキャッシュに保存（軽量化 & デバウンス書き込み）
 */
export function saveProfilesBatchToCache(entries) {
  if (!Array.isArray(entries) || !entries.length) return;
  try {
    const data = getProfileCacheData();
    const now = Date.now();

    for (const item of entries) {
      if (item && item.pubkey && item.profile) {
        const sanitized = sanitizeProfileForCache(item.profile, now);
        if (sanitized) {
          data[item.pubkey] = sanitized;
        }
      }
    }

    scheduleFlushProfilesCache();
  } catch (e) {
    console.warn('[Profile] プロフィール一括キャッシュ保存失敗:', e);
  }
}

/**
 * プロフィールをキャッシュに保存
 */
export function saveProfileToCache(pubkey, profile) {
  saveProfilesBatchToCache([{ pubkey, profile }]);
}

/**
 * stateにプロフィールキャッシュを初期化
 */
export function initializeProfileCache(state) {
  const cached = loadProfileCache();

  // キャッシュをstateにマージ
  for (const [pubkey, profile] of cached.entries()) {
    const entry = {
      ...profile,
      loaded: true,
      loading: false,
      fromCache: true
    };
    if (!state.profiles.has(pubkey)) {
      state.profiles.set(pubkey, entry);
    }
    const lowerPk = typeof pubkey === 'string' ? pubkey.toLowerCase() : null;
    if (lowerPk && lowerPk !== pubkey && !state.profiles.has(lowerPk)) {
      state.profiles.set(lowerPk, entry);
    }
  }

  try {
    if (typeof window !== 'undefined' && window.__nokakoiDebug) {
      console.debug('[Profile] キャッシュから', cached.size, '件のプロフィールを読み込みました');
    }
  } catch (e) { }
}

/**
 * プロフィールメタデータから名前取得
 */
export function nameFromMeta(meta) {
  if (!meta) return '';
  const dn = meta.display_name;
  const nm = meta.name;
  return (dn && dn.trim()) || (nm && nm.trim()) || '';
}

/**
 * プロフィールメタデータから表示名・ユーザー名取得
 * { displayName: string, username: string } を返す
 */
export function getNamesFromMeta(meta) {
  if (!meta) return { displayName: '', username: '' };

  const dn = (meta.display_name || '').trim();
  const nm = (meta.name || '').trim();

  // 両方あれば両方返す（同じでも）
  if (dn && nm) {
    return { displayName: dn, username: nm };
  }
  // どちらかのみならdisplayNameとして返す
  return { displayName: dn || nm, username: '' };
}

/**
 * pubkeyをnpub形式にエンコード
 */
export function npubEncode(pk, nip19) {
  try {
    return (nip19 && nip19.npubEncode) ? nip19.npubEncode(pk) : pk;
  } catch (e) {
    return pk;
  }
}

/**
 * npubの短縮表示
 */
export function npubShort(pk, nip19) {
  const np = npubEncode(pk, nip19) || '';
  return (np.length > 12) ? np.slice(0, 12) + '…' : np;
}

/**
 * リレーからプロフィールをロード
 */
export async function loadProfile(state, pubkey) {
  // pubkeyが未指定ならlocalStorageから取得
  if (!pubkey) pubkey = localStorage.getItem('pubkey');
  if (!pubkey) return null;
  const lowerPk = typeof pubkey === 'string' ? pubkey.toLowerCase() : null;
  const cached = (state && state.profiles) ? (state.profiles.get(pubkey) || (lowerPk ? state.profiles.get(lowerPk) : null)) : null;

  // 新鮮なキャッシュ（localStorage由来でない）は再ロードしない
  if (cached && cached.loaded && !cached.fromCache) return cached;
  // ロード中なら再ロードしない
  if (cached && cached.loading) return null;
  if (!state.pool) return null;

  // ロード中マーク
  const updatedEntry = Object.assign({}, cached || {}, {
    loading: true,
    lastAttempt: Date.now()
  });
  state.profiles.set(pubkey, updatedEntry);
  if (lowerPk && lowerPk !== pubkey) {
    state.profiles.set(lowerPk, updatedEntry);
  }

  // キュー投入できるようネットワーク取得処理を関数化
  const doFetch = async () => {
    try {
      // インデクサ・通常リレーを並列で取得（タイムアウト短め）
      // const indexerPromise = state.pool.get([profileIndexerRelay], {
      //   kinds: [0],
      //   authors: [pubkey]
      // });
      // const regularPromise = state.pool.get(readRelays, {
      //   kinds: [0],
      //   authors: [pubkey]
      // });

      // const ev = await Promise.race([
      //   Promise.race([indexerPromise, regularPromise]),
      //   new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')),800))
      // ]);

      // querySync は全リレーの EOSE/maxWait を待つため、通常は最速のプライマリ
      // （directory.yabu.me）のみ問い合わせ、未ヒット・失敗時のみフォールバック
      // （purplepag.es 等）へ順次問い合わせる。
      const filter = {
        kinds: [0],
        authors: [pubkey],
        limit: 20
      };
      const pickLatestKind0 = (list) => (Array.isArray(list) ? list : [])
        .filter((event) => event && event.kind === 0 && event.pubkey === pubkey)
        .sort((a, b) => {
          const diff = Number(b.created_at || 0) - Number(a.created_at || 0);
          if (diff !== 0) return diff;
          const aId = typeof a.id === 'string' ? a.id : '';
          const bId = typeof b.id === 'string' ? b.id : '';
          if (aId && bId && aId !== bId) return aId < bId ? -1 : 1;
          return 0;
        })[0] || null;
      const primaryRelays = profileIndexerRelays.slice(0, 1);
      const fallbackRelays = profileIndexerRelays.slice(1);
      const PRIMARY_INDEXER_MAX_WAIT_MS = 800;
      const FALLBACK_INDEXER_MAX_WAIT_MS = 1500;

      let ev = null;
      if (primaryRelays.length > 0) {
        try {
          const primaryEvents = await state.pool.querySync(primaryRelays, filter, { maxWait: PRIMARY_INDEXER_MAX_WAIT_MS });
          ev = pickLatestKind0(primaryEvents);
        } catch (_e) { }
      }
      if (!ev && fallbackRelays.length > 0) {
        const fallbackEvents = await state.pool.querySync(fallbackRelays, filter, { maxWait: FALLBACK_INDEXER_MAX_WAIT_MS });
        ev = pickLatestKind0(fallbackEvents);
      }

      if (ev && ev.content) {
        try {
          const meta = JSON.parse(ev.content);
          const profile = Object.assign({}, meta, {
            created_at: Number(ev.created_at) || 0,
            _tags: Array.isArray(ev.tags)
              ? ev.tags.filter(tag => Array.isArray(tag) && tag.length > 0).map(tag => [...tag])
              : [],
            loaded: true,
            loading: false,
            fromCache: false,
            lastAttempt: Date.now()
          });

          state.profiles.set(pubkey, profile);
          // キャッシュ保存
          saveProfileToCache(pubkey, meta);
          // DOM更新
          updateNameDom(state, pubkey, getNip19());
          const activePk = (state && state.pubkey) || localStorage.getItem('pubkey');
          if (activePk && activePk.toLowerCase() === pubkey.toLowerCase()) {
            try {
              import('../../core/auth/auth-core.js').then(m => {
                if (m && typeof m.updateHeaderName === 'function') {
                  m.updateHeaderName(state, getNip19());
                }
              });
            } catch (e) { }
          }
          return profile;
        } catch (e) {
          state.profiles.set(pubkey, {
            loaded: true,
            loading: false,
            fromCache: false,
            lastAttempt: Date.now()
          });
        }
      } else {
        state.profiles.set(pubkey, {
          loaded: true,
          loading: false,
          fromCache: false,
          lastAttempt: Date.now()
        });
      }
    } catch (e) {
      // サイレント失敗（キャッシュがあれば保持）
      if (cached && cached.fromCache) {
        state.profiles.set(pubkey, Object.assign({}, cached, {
          loading: false,
          lastAttempt: Date.now()
        }));
      } else {
        state.profiles.set(pubkey, {
          loaded: true,
          loading: false,
          lastAttempt: Date.now()
        });
      }
    }

    return state.profiles.get(pubkey);
  };

  try {
    // indexer は同一接続上の重複 subscription に厳しいため、キューで完全に直列化する。
    const res = await _enqueueProfileLoad(doFetch);
    return res;
  } catch (e) {
    // 失敗時も state の整合性を保ち、キャッシュまたはプレースホルダを返す
    try {
      if (cached && cached.fromCache) {
        state.profiles.set(pubkey, Object.assign({}, cached, { loading: false, lastAttempt: Date.now() }));
      } else {
        state.profiles.set(pubkey, { loaded: true, loading: false, lastAttempt: Date.now() });
      }
    } catch (ee) { }
    return state.profiles.get(pubkey);
  }
}

/**
 * petname表示設定（既定オン）。設定画面でオフにすると本来の表示名を出す。
 * SettingsManager の保存先 appSettings を直接読む（showMusicStatus と同じ方式）。
 */
export function isPetnameDisplayEnabled() {
  try {
    const saved = localStorage.getItem('appSettings');
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && parsed.showPetnames === false) return false;
    }
  } catch (e) {}
  return true;
}

/**
 * pubkeyの表示名取得
 */
export function displayName(state, pubkey, nip19) {
  // follow一覧に petname があれば優先表示（設定オフ時は本来の表示名）
  try {
    if (isPetnameDisplayEnabled() && state && state.followPetnames && state.followPetnames.has(pubkey)) {
      const pet = state.followPetnames.get(pubkey);
      if (pet) return '\u200B📛' + pet;
    }
  } catch (e) { }

  const prof = state.profiles.get(pubkey);
  const name = nameFromMeta(prof);

  // 名前がなくロード中でなければプロフィールロード
  if (!name && (!prof || (!prof.loading && !prof.loaded))) {
    loadProfile(state, pubkey);
  }
  // キャッシュ由来ならバックグラウンドで再ロード
  if (prof && prof.fromCache && !prof.loading) {
    const now = Date.now();
    const lastAttempt = prof.lastAttempt || 0;
    //5秒以上経過で再ロード
    if (now - lastAttempt > 5000) {
      loadProfile(state, pubkey);
    }
  }
  // プロフィールはあるが名前なし、かつしばらく経過なら再試行
  if (!name && prof && prof.loaded && !prof.loading && !prof.fromCache) {
    const now = Date.now();
    const lastAttempt = prof.lastAttempt || 0;
    //60秒以上経過で再試行
    if (now - lastAttempt > 60000) {
      state.profiles.set(pubkey, Object.assign({}, prof, {
        lastAttempt: now,
        loaded: false
      }));
      loadProfile(state, pubkey);
    }
  }
  return name || npubShort(pubkey, nip19);
}

const PROFILE_EMOJI_RE = /:([A-Za-z0-9_+-]+):/g;

/**
 * 表示名用切り詰め（emoji タグのある :shortcode: は画像1個分・幅2として数え、途中で切らない）。
 * 通常の truncateName だと「べったん:betamyu:」が幅17で末尾のコロンが切れ、
 * ショートコードとして描画できなくなるため。
 */
export function truncateNameWithEmoji(name, emojiTags, maxWidth = 16) {
  const str = String(name || '');
  const codes = new Set(
    (Array.isArray(emojiTags) ? emojiTags : [])
      .filter(tag => Array.isArray(tag) && tag[0] === 'emoji' && tag[1])
      .map(tag => String(tag[1]))
  );
  if (codes.size === 0) return truncateName(str);

  const tokenRe = new RegExp(PROFILE_EMOJI_RE.source, 'g');
  let out = '';
  let width = 0;
  let lastIndex = 0;
  let truncated = false;

  const appendText = (text) => {
    for (let i = 0; i < text.length;) {
      const c = text.charCodeAt(i);
      const isSurrogatePair = c >= 0xD800 && c <= 0xDBFF && i + 1 < text.length;
      const step = isSurrogatePair ? 2 : 1;
      const w = isSurrogatePair ? 2 : (c <= 0x7F ? 1 : 2);
      if (width + w > maxWidth) {
        truncated = true;
        return false;
      }
      out += text.slice(i, i + step);
      width += w;
      i += step;
    }
    return true;
  };

  let match;
  while ((match = tokenRe.exec(str)) !== null) {
    if (!codes.has(match[1])) continue;
    if (!appendText(str.slice(lastIndex, match.index))) break;
    if (width + 2 > maxWidth) {
      truncated = true;
      break;
    }
    out += match[0];
    width += 2;
    lastIndex = match.index + match[0].length;
  }
  if (!truncated) {
    appendText(str.slice(lastIndex));
  }
  return truncated ? out + '...' : out;
}

/**
 * NIP-30: kind:0 の emoji タグに基づき文字列内の :shortcode: を安全に <img> 化する
 */
export function renderProfileEmojiText(text, tags) {
  const str = text == null ? '' : String(text);
  if (!str) return '';
  let showCustomEmoji = true;
  try {
    if (typeof window !== 'undefined' && window.localStorage && window.localStorage.getItem('showCustomEmoji') === '0') {
      showCustomEmoji = false;
    }
  } catch (_e) {}
  if (!showCustomEmoji || !Array.isArray(tags) || tags.length === 0) {
    return escapeHtml(str);
  }
  const emojiMap = new Map();
  for (const tag of tags) {
    if (!Array.isArray(tag) || tag[0] !== 'emoji' || !tag[1] || !tag[2]) continue;
    const code = String(tag[1]);
    const safeUrl = sanitizeUrlCandidate(String(tag[2]));
    if (code && safeUrl && !emojiMap.has(code)) {
      emojiMap.set(code, safeUrl);
    }
  }
  if (emojiMap.size === 0) {
    return escapeHtml(str);
  }
  let out = '';
  let lastIndex = 0;
  PROFILE_EMOJI_RE.lastIndex = 0;
  let match;
  while ((match = PROFILE_EMOJI_RE.exec(str)) !== null) {
    const code = match[1];
    const safeUrl = emojiMap.get(code);
    if (!safeUrl) continue;
    out += escapeHtml(str.slice(lastIndex, match.index));
    const escapedCode = escapeHtml(code);
    out += `<img class="custom-emoji profile-inline-emoji" src="${escapeHtml(safeUrl)}" alt=":${escapedCode}:" title=":${escapedCode}:" loading="lazy">`;
    lastIndex = match.index + match[0].length;
  }
  out += escapeHtml(str.slice(lastIndex));
  return out;
}

/**
 * 表示名テキストを、その人の kind:0 emoji タグでカスタム絵文字描画した HTML にする。
 * タイムライン等の投稿者名・通知/返信カードの名前表示用。
 * petname（📛マーカー付き）は従来通りバッジ置換のみ。emojiタグが無い・
 * URL不正な場合は renderProfileEmojiText 側でテキスト表示にフォールバックする。
 */
export function renderDisplayNameHtml(state, pubkey, text) {
  const str = text == null ? '' : String(text);
  if (!str) return '';
  if (str.includes('\u200B📛')) {
    return replaceBadgeEmoji(escapeHtml(str));
  }
  const prof = lookupProfile(state, pubkey);
  const tags = prof && Array.isArray(prof._tags) ? prof._tags : [];
  return renderProfileEmojiText(str, tags);
}

/**
 * pubkeyの名前をDOMに反映
 */
export function updateNameDom(state, pubkey, nip19) {
  if (!pubkey) return;
  const lowerPk = typeof pubkey === 'string' ? pubkey.toLowerCase() : '';
  const pkFilter = (el) => {
    const attr = el.getAttribute('data-pubkey');
    return attr === pubkey || (lowerPk && attr && attr.toLowerCase() === lowerPk);
  };

  const nodes = Array.from(document.querySelectorAll('.name[data-pubkey]')).filter(pkFilter);
  const names = displayNameWithUsername(state, pubkey, nip19, { noTruncate: true });

  nodes.forEach(function (el) {
    // kind:20000(omochat) は nタグ/ハッシュ表示を優先するため、
    // プロフィール由来の updateNameDom で上書きしない
    const eventEl = el.closest('.event[data-kind]');
    if (eventEl && String(eventEl.dataset.kind || '') === '20000') {
      return;
    }

    const isNpubLink = el.classList.contains('nostr-npub');

    // メイン名更新（kind:0 の emoji タグでカスタム絵文字描画）
    if (isNpubLink) {
      const cleanName = names.main ? names.main.replace(/^@/, '') : '';
      el.innerHTML = '@' + renderDisplayNameHtml(state, pubkey, cleanName);
    } else {
      el.innerHTML = renderDisplayNameHtml(state, pubkey, names.main);
    }

    // ユーザー名更新または追加（インラインリンクの場合はサブユーザー名要素を別個追加しない）
    if (!isNpubLink) {
      let usernameSpan = el.nextElementSibling;
      if (usernameSpan && usernameSpan.classList.contains('username')) {
        if (names.sub) {
          usernameSpan.innerHTML = '@' + renderDisplayNameHtml(state, pubkey, names.sub);
        } else {
          usernameSpan.remove();
        }
      } else if (names.sub) {
        usernameSpan = document.createElement('span');
        usernameSpan.className = 'username';
        usernameSpan.innerHTML = '@' + renderDisplayNameHtml(state, pubkey, names.sub);
        el.parentNode.insertBefore(usernameSpan, el.nextSibling);
      }
    }

    const pk = localStorage.getItem('pubkey');
    const kind0Val = pk ? (localStorage.getItem(`mute_apply_kind0.${pk.toLowerCase()}`) || localStorage.getItem('mute_apply_kind0') || '0') : (localStorage.getItem('mute_apply_kind0') || '0');
    if (eventEl && kind0Val === '1') {
      try {
        updateEventMuteDom(eventEl, state);
      } catch (e) { }
    }
  });

  // リポスト / 返信 / リアクションの作者名 (.reply-to-author[data-pubkey]) の更新
  const replyAuthorNodes = Array.from(document.querySelectorAll('.reply-to-author[data-pubkey]')).filter(pkFilter);
  replyAuthorNodes.forEach(function (el) {
    const parent = el.closest('.reply-to');
    if (!parent || parent.classList.contains('zap')) return;
    const authorName = names.main || '';
    if (!authorName) return;

    let label;
    if (parent.classList.contains('repost')) {
      label = t('repost.label', { author: renderDisplayNameHtml(state, pubkey, authorName) });
    } else if (parent.classList.contains('yo-reaction')) {
      label = t('reaction.yo_label', { author: renderDisplayNameHtml(state, pubkey, authorName) });
    } else if (parent.classList.contains('profile-reaction')) {
      label = t('reaction.profile_label', { author: renderDisplayNameHtml(state, pubkey, authorName) });
    } else if (parent.classList.contains('reaction')) {
      label = t('reaction.label', { author: renderDisplayNameHtml(state, pubkey, authorName) });
    } else {
      label = t('reply.label', { author: renderDisplayNameHtml(state, pubkey, authorName) });
    }
    el.innerHTML = '<span>' + replaceBadgeEmoji(label) + '</span>';
  });

  // 引用ヘッダー (.event-quote-label[data-pubkey]) の更新
  const quoteLabelNodes = Array.from(document.querySelectorAll('.event-quote-label[data-pubkey]')).filter(pkFilter);
  quoteLabelNodes.forEach(function (el) {
    const quoteEl = el.closest('.event-quote');
    const authorName = names.main || '';
    if (!authorName) return;

    if (quoteEl && quoteEl.classList.contains('article-quote')) {
      const baseLabel = replaceBadgeEmoji(t('article.quote_label') || '記事');
      el.innerHTML = `${baseLabel} <small class="muted">by ${renderDisplayNameHtml(state, pubkey, authorName)}</small>`;
    } else if (quoteEl && quoteEl.classList.contains('channel-quote')) {
      const baseLabel = replaceBadgeEmoji(t('channel.quote_label') || 'チャンネル');
      el.innerHTML = `${baseLabel} <small class="muted">by ${renderDisplayNameHtml(state, pubkey, authorName)}</small>`;
    } else if (quoteEl && quoteEl.classList.contains('sfx-song-quote')) {
      const baseLabel = 'sfx-song';
      el.innerHTML = `${baseLabel} <small class="muted">by ${renderDisplayNameHtml(state, pubkey, authorName)}</small>`;
    } else if (quoteEl && quoteEl.classList.contains('sfx-pack-quote')) {
      const baseLabel = 'sfx-pack';
      el.innerHTML = `${baseLabel} <small class="muted">by ${renderDisplayNameHtml(state, pubkey, authorName)}</small>`;
    } else if (quoteEl && quoteEl.classList.contains('emoji-pack-quote')) {
      const titleEl = quoteEl.querySelector('.emoji-pack-title');
      const title = titleEl ? titleEl.textContent.replace(/^✨\s*/, '').trim() : (t('emoji.pack_quote_label') || '絵文字パック');
      el.innerHTML = replaceBadgeEmoji(escapeHtml(title)) + ' <small class="muted">by ' + renderDisplayNameHtml(state, pubkey, authorName) + '</small>';
    } else {
      const quotedLabel = replaceBadgeEmoji(t('quote.label', { author: renderDisplayNameHtml(state, pubkey, authorName) }));
      el.innerHTML = quotedLabel;
    }
  });

  // チャンネル作成者情報 (#channelInfoCreatorRow[data-pubkey]) の更新
  const creatorRows = Array.from(document.querySelectorAll('.channel-info-creator-row[data-pubkey]')).filter(pkFilter);
  creatorRows.forEach(function (row) {
    const mainEl = row.querySelector('.channel-info-creator-main');
    if (mainEl && names.main) mainEl.innerHTML = renderDisplayNameHtml(state, pubkey, names.main);
    let subEl = row.querySelector('.channel-info-creator-sub');
    if (names.sub) {
      if (!subEl) {
        subEl = document.createElement('span');
        subEl.className = 'channel-info-creator-sub';
        const namesContainer = row.querySelector('.channel-info-creator-names');
        if (namesContainer) namesContainer.appendChild(subEl);
      }
      subEl.innerHTML = '@' + renderDisplayNameHtml(state, pubkey, names.sub);
    } else if (subEl) {
      subEl.remove();
    }
  });

  // 投稿欄の返信/引用コンテキスト作者名 (.reply-author[data-pubkey]) の更新
  try {
    const composerAuthors = Array.from(document.querySelectorAll('#replyContextContent .reply-author[data-pubkey]')).filter(pkFilter);
    composerAuthors.forEach(function (el) {
      if (names.main) {
        el.innerHTML = renderDisplayNameHtml(state, pubkey, names.main);
      }
    });
  } catch (e) { }

  // 開いているプロフィールモーダル (#profileModal[data-pubkey]) の動的更新
  try {
    const profileModal = document.getElementById('profileModal');
    if (profileModal && !profileModal.hidden && pkFilter(profileModal)) {
      const prof = lookupProfile(state, pubkey);
      const modalTags = prof && Array.isArray(prof._tags) ? prof._tags : [];
      const modalDisplayNameEl = document.getElementById('profileDisplayName');
      if (modalDisplayNameEl && prof) {
        const dName = prof.display_name || prof.name || 'Unknown';
        let html = '';
        try {
          const pet = isPetnameDisplayEnabled() ? ((state && state.followPetnames && state.followPetnames.get && (state.followPetnames.get(pubkey) || (lowerPk ? state.followPetnames.get(lowerPk) : ''))) || '') : '';
          if (pet && String(pet).trim()) {
            html += '<span class="petname"><span class="icon petname-badge" role="img" aria-label="Badge"></span>' + escapeHtml(String(pet).trim()) + '</span>';
          }
        } catch (_e) {}
        html += '<span class="profile-display-name-text" title="' + escapeHtml(dName) + '">' + renderProfileEmojiText(dName, modalTags) + '</span>';
        if (prof.bot === true) {
          html += '<span class="profile-bot-badge" title="' + escapeHtml(t('profile.bot_badge_title')) + '">' + escapeHtml(t('profile.bot_badge')) + '</span>';
        }
        modalDisplayNameEl.innerHTML = html;
      }
      const modalUsernameEl = document.getElementById('profileUsername');
      if (modalUsernameEl && prof) {
        const uName = prof.name || '';
        if (uName) {
          modalUsernameEl.innerHTML = '@' + renderProfileEmojiText(uName, modalTags);
          modalUsernameEl.title = uName;
          modalUsernameEl.classList.remove('d-none');
        } else {
          modalUsernameEl.textContent = '';
          modalUsernameEl.removeAttribute('title');
          modalUsernameEl.classList.add('d-none');
        }
      }
    }
  } catch (e) { }

  try {
    updateAvatarDom(state, pubkey);
  } catch (e) { }
  try {
    updateZapButtonDom(state, pubkey);
  } catch (e) { }
}

/**
 * プロフィールの Lightning Address / LNURL
 */
export function getProfileLightningAddress(prof) {
  if (!prof) return '';
  const lud16 = typeof prof.lud16 === 'string' ? prof.lud16.trim() : '';
  const lud06 = typeof prof.lud06 === 'string' ? prof.lud06.trim() : '';
  return lud16 || lud06;
}

function lookupProfile(state, pubkey) {
  if (!state || !state.profiles || !pubkey) return null;
  const lowerPk = typeof pubkey === 'string' ? pubkey.toLowerCase() : '';
  return state.profiles.get(pubkey) || (lowerPk ? state.profiles.get(lowerPk) : null) || null;
}

/**
 * 対象pubkeyの投稿のZapボタン表示を更新
 * 本文中の npub メンション (.name) ではなく、投稿作者 (.event[data-pubkey]) だけを見る
 */
export function updateZapButtonDom(state, pubkey) {
  if (!pubkey) return;
  const show = !!getProfileLightningAddress(lookupProfile(state, pubkey));
  const keys = new Set([pubkey]);
  if (typeof pubkey === 'string') keys.add(pubkey.toLowerCase());

  keys.forEach(function (pk) {
    const eventEls = document.querySelectorAll('.event[data-pubkey="' + pk + '"]');
    eventEls.forEach(function (eventEl) {
      const zapBtn = eventEl.querySelector(':scope > .event-top-row .btn-zap');
      if (!zapBtn) return;
      if (show) {
        zapBtn.classList.remove('d-none');
      } else {
        zapBtn.classList.add('d-none');
      }
    });
  });
}

/**
 * 画面上の Zap ボタン表示を NWC / Lightning アドレスに合わせて一括更新
 */
export function refreshAllZapButtons(state) {
  if (!state) {
    try { state = (typeof window !== 'undefined') ? window.__nostrState : null; } catch (e) { state = null; }
  }
  if (!state) return;
  document.querySelectorAll('.event[data-pubkey]').forEach(function (eventEl) {
    const zapBtn = eventEl.querySelector(':scope > .event-top-row .btn-zap');
    if (!zapBtn) return;
    const lud = getProfileLightningAddress(lookupProfile(state, eventEl.dataset.pubkey));
    if (lud) zapBtn.classList.remove('d-none');
    else zapBtn.classList.add('d-none');
  });
}

/**
 * アプリ設定のプロフィール画像表示フラグを取得
 */
export function isAvatarsEnabled(state) {
  if (state && state.settings && typeof state.settings.get === 'function') {
    return state.settings.get('showAvatars') !== false;
  }
  try {
    const saved = localStorage.getItem('appSettings');
    if (saved) {
      const s = JSON.parse(saved);
      if (s.showAvatars === false) return false;
    }
  } catch (e) { }
  return true;
}

/**
 * pubkeyのアバター画像をDOMに反映
 */
export function updateAvatarDom(state, pubkey) {
  if (!pubkey) return;
  const lowerPk = typeof pubkey === 'string' ? pubkey.toLowerCase() : '';
  const pkFilter = (el) => {
    const attr = el.getAttribute('data-pubkey');
    return attr === pubkey || (lowerPk && attr && attr.toLowerCase() === lowerPk);
  };

  const prof = lookupProfile(state, pubkey);
  const avatarUrl = sanitizeUrlCandidate((prof && prof.picture) || '') || '';
  if (!avatarUrl) return;

  // プロフィールモーダル自体のアイコンは showAvatars 設定に関わらず更新
  try {
    const profileModal = document.getElementById('profileModal');
    if (profileModal && !profileModal.hidden && pkFilter(profileModal)) {
      const picEl = document.getElementById('profilePicture');
      if (picEl) {
        if (picEl.src !== avatarUrl) picEl.src = avatarUrl;
        picEl.classList.remove('d-none');
        picEl.onerror = function () { picEl.classList.add('d-none'); };
      }
    }
  } catch (e) { }

  // チャンネル情報モーダル作成者アイコン (#channelInfoCreatorRow[data-pubkey]) の更新
  try {
    const creatorRows = Array.from(document.querySelectorAll('.channel-info-creator-row[data-pubkey]')).filter(pkFilter);
    creatorRows.forEach(function (row) {
      const curAvatar = row.querySelector('.channel-info-creator-avatar');
      if (!curAvatar) return;
      if (curAvatar.tagName === 'IMG') {
        if (curAvatar.src !== avatarUrl) curAvatar.src = avatarUrl;
      } else {
        const img = document.createElement('img');
        img.src = avatarUrl;
        img.alt = 'avatar';
        img.className = 'channel-info-creator-avatar';
        img.loading = 'lazy';
        row.replaceChild(img, curAvatar);
      }
    });
  } catch (e) { }

  if (!isAvatarsEnabled(state)) return;

  const nodes = Array.from(document.querySelectorAll('.name[data-pubkey]')).filter(pkFilter);
  nodes.forEach(function (el) {
    // kind:20000(omochat) はアバター画像を表示しない
    const eventEl = el.closest('.event[data-kind]');
    if (eventEl && String(eventEl.dataset.kind || '') === '20000') {
      return;
    }

    const eventNameEl = el.closest('.event-name');
    if (eventNameEl) {
      let avatarImg = eventNameEl.querySelector(':scope > .avatar');
      if (avatarImg) {
        if (avatarImg.src !== avatarUrl) {
          avatarImg.src = avatarUrl;
        }
        avatarImg.classList.remove('d-none');
      } else {
        avatarImg = document.createElement('img');
        avatarImg.src = avatarUrl;
        avatarImg.alt = 'avatar';
        avatarImg.className = 'avatar';
        avatarImg.loading = 'lazy';
        avatarImg.onerror = function () {
          this.classList.add('d-none');
        };
        eventNameEl.insertBefore(avatarImg, eventNameEl.firstChild);
      }
    }

    // イベントモーダルの作者欄 (#eventModalAuthorWrap) のアバター更新
    const authorWrap = el.closest('#eventModalAuthorWrap');
    if (authorWrap) {
      let avatarImg = authorWrap.querySelector('.avatar');
      if (avatarImg) {
        if (avatarImg.src !== avatarUrl) {
          avatarImg.src = avatarUrl;
        }
        avatarImg.style.display = '';
      } else {
        avatarImg = document.createElement('img');
        avatarImg.src = avatarUrl;
        avatarImg.alt = 'avatar';
        avatarImg.className = 'avatar';
        avatarImg.loading = 'lazy';
        avatarImg.style.cssText = 'width:32px;height:32px;border-radius:50%;object-fit:cover;background:var(--border);margin-right:6px;';
        avatarImg.onerror = function () {
          this.style.display = 'none';
        };
        authorWrap.insertBefore(avatarImg, authorWrap.firstChild);
      }
    }
  });
}

export function displayNameWithUsername(state, pubkey, nip19, options = {}) {
  const lowerPk = typeof pubkey === 'string' ? pubkey.toLowerCase() : null;
  const prof = (state && state.profiles) ? (state.profiles.get(pubkey) || (lowerPk ? state.profiles.get(lowerPk) : null)) : null;
  const names = getNamesFromMeta(prof);
  const usePetname = options.usePetname !== false;
  const noTruncate = options.noTruncate === true;
  const noLoad = options.noLoad === true;

  if (!noLoad) {
    // 名前がなくロード中でなければプロフィールロード
    if (!names.displayName && (!prof || (!prof.loading && !prof.loaded))) {
      loadProfile(state, pubkey);
    }
    // キャッシュ由来ならバックグラウンドで再ロード
    if (prof && prof.fromCache && !prof.loading) {
      const now = Date.now();
      const lastAttempt = prof.lastAttempt || 0;
      //5秒以上経過で再ロード
      if (now - lastAttempt > 5000) {
        loadProfile(state, pubkey);
      }
    }
    // プロフィールはあるが名前なし、かつしばらく経過なら再試行
    if (!names.displayName && prof && prof.loaded && !prof.loading && !prof.fromCache) {
      const now = Date.now();
      const lastAttempt = prof.lastAttempt || 0;
      //60秒以上経過で再試行
      if (now - lastAttempt > 60000) {
        state.profiles.set(pubkey, Object.assign({}, prof, {
          lastAttempt: now,
          loaded: false
        }));
        loadProfile(state, pubkey);
      }
    }
  }

  // follow一覧に petname があれば優先表示（設定オフ時は本来の表示名）
  if (usePetname && isPetnameDisplayEnabled()) {
    try {
      if (state && state.followPetnames && state.followPetnames.has(pubkey)) {
        const pet = state.followPetnames.get(pubkey);
        if (pet) {
          // 特殊マーカー付きで petname を表示
          const displayPet = noTruncate ? pet : truncateName(pet);
          return { main: '\u200B📛' + displayPet, sub: '' };
        }
      }
    } catch (e) { }
  }

  const fallback = npubShort(pubkey, nip19);
  const profTags = prof && Array.isArray(prof._tags) ? prof._tags : [];
  if (names.displayName && names.username) {
    return {
      main: noTruncate ? names.displayName : truncateNameWithEmoji(names.displayName, profTags),
      sub: noTruncate ? names.username : truncateNameWithEmoji(names.username, profTags)
    };
  } else if (names.displayName) {
    return {
      main: noTruncate ? names.displayName : truncateNameWithEmoji(names.displayName, profTags),
      sub: ''
    };
  } else {
    return {
      main: noTruncate ? fallback : truncateName(fallback),
      sub: ''
    };
  }
}

/**
 * nip19インスタンス取得
 */
function getNip19() {
  try {
    return getNip19Compat() || null;
  } catch (e) { }
  return null;
}

/**
 * ユーザーステータスをDOMに反映
 */
export function updateUserStatusDom(state, pubkey) {
  // 設定チェック: showMusicStatusがfalseなら表示しない
  let show = true;
  // 設定マネージャへのアクセス手段がない場合があるので、localStorageを直接見るか、
  // stateにsettingsが含まれていればそれを使う。
  // main.jsなどで設定はグローバル管理されているが、ここでは簡易的にlocalStorageを見る。
  try {
     const saved = localStorage.getItem('appSettings');
     if (saved) {
       const s = JSON.parse(saved);
       if (s.showMusicStatus === false) show = false;
     }
  } catch(e) {}

  const nodes = document.querySelectorAll('.user-status[data-pubkey="' + pubkey + '"]');
  const status = state.userStatuses.get(pubkey);

  if (!show || !status || !status.content) {
    // ステータスがない、または削除された、あるいは設定でOFFの場合は非表示に
    nodes.forEach(el => {
      el.style.display = 'none';
      el.textContent = '';
      el.removeAttribute('title');
    });
    return;
  }

  const displayContent = '♫ ' + (status.content || '');

  nodes.forEach(el => {
    if (el.textContent !== displayContent) {
      el.textContent = displayContent;
      el.style.display = 'block';
      el.title = status.content;
    } else {
      // 内容が同じでも非表示だった場合は表示
      if (el.style.display === 'none') el.style.display = 'block';
    }
  });
}
