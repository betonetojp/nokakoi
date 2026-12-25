// ============================================================================
// 投稿欄管理
// ============================================================================

import { $, escapeHtml, replaceBadgeEmoji, renderIconHtml, showToast } from '../../utils/utils.js';
import { displayName, renderDisplayNameHtml } from '../profile/profile.js';
import { t, applyTranslations } from '../../utils/i18n.js';
import { attachEmojiShortcodeSuggest } from '../emoji/emoji-shortcode-suggest.js';
import {
  ensureComposerScrollBehavior,
  revealComposer,
  syncComposerViewport
} from './composer-scroll.js';
import { publishNote, replyToEvent } from './actions.js';
import { playFamicomSfx } from '../../utils/famicom-sfx.js';
import {
  buildEmojiUrlMapFromText,
  clearTextShortcodeRegistry,
  extractEmojiTagsFromText
} from '../emoji/custom-emoji-store.js';
import { sendChannelMessage } from '../channel/channel-feed.js';
import { pickChannelRootId } from '../channel/channel.js';
import { getCustomEmojis, getSettingsManager } from '../../core/app-context.js';
import { setupComposerNostrPreview } from './composer-nostr-preview.js';
import { getReplyRecipientsManager } from './reply-recipients.js';
import { getEventCwReason, formatEventCwLabel, isCwExpandedForEvent, isProtectedEvent } from '../../ui/renderers/render-helpers.js';
import { isReadOnlyAccount } from '../../core/account-manager.js';
import { getSfxSongEventInfo } from '../../utils/sfx-song.js';
import { getSfxPackEventInfo } from '../../utils/sfx-pack-card.js';
export { isReadOnlyAccount };

function updateQuoteProtectedNotice(visible) {
  try {
    let el = document.getElementById('quoteProtectedNotice');
    if (!el && visible) {
      const replyContext = document.getElementById('replyContext') || $('#replyContext');
      if (replyContext && replyContext.parentNode) {
        el = document.createElement('div');
        el.id = 'quoteProtectedNotice';
        el.className = 'composer-protected-notice';
        el.setAttribute('role', 'note');
        replyContext.parentNode.insertBefore(el, replyContext.nextSibling);
      }
    }
    if (!el) return;
    if (visible) {
      el.innerHTML = renderIconHtml('lock', { alt: '', className: 'icon icon-sm icon-inline' }) + '<span>' + escapeHtml(t('protected.quote_notice')) + '</span>';
      el.hidden = false;
    } else {
      el.hidden = true;
      el.textContent = '';
    }
  } catch (_e) {}
}

function getComposerTargetPreviewText(ev) {
  if (!ev) return '';
  const cwReason = getEventCwReason(ev);
  if (cwReason !== null && !(ev.id && isCwExpandedForEvent(ev.id))) {
    return '[' + formatEventCwLabel(cwReason) + ']';
  }
  const sfxSongInfo = getSfxSongEventInfo(ev);
  if (sfxSongInfo) return '🎵 ' + (sfxSongInfo.title || t('sfxSong.untitled'));
  const sfxPackInfo = getSfxPackEventInfo(ev);
  if (sfxPackInfo) return '🎧 ' + (sfxPackInfo.title || t('sfxPack.unnamed'));
  const content = (ev.content || '').split('\n')[0];
  return content.length > 100 ? content.substring(0, 100) + '...' : content;
}

let nostrPreviewHandler = null;

let currentReplyTarget = null;
let currentGeohashTarget = null;
let currentChannelTarget = null;
let currentQuoteMode = false;
let currentCwEnabled = false;
let currentCwReason = '';
let __composerLastState = null;
let __composerLastNip19 = null;
function isUserLoggedIn(state) {
  try {
    const pk = (typeof localStorage !== 'undefined') ? localStorage.getItem('pubkey') : null;
    return !!(pk || (state && state.pubkey) || (__composerLastState && __composerLastState.pubkey));
  } catch (_e) {
    return false;
  }
}

let __urouroComposerOpen = false;
// 未ログイン時のログイン案内バーは、どのタブでも常時表示し、スクロールでは
// 引っ込まない（composer-scroll 側で対象外）。消えるのは×・Esc・コイン
// イベント開始時の自動クローズだけ。閉じたらタブを切り替えるまで再表示
// しない（タブ切替・投稿ボタンでの明示オープン・ログイン→ログアウトで解除）。
let __loginPromptDismissed = false;
let __loginPromptEscBound = false;

function getCloseComposerButton() {
  return (typeof document !== 'undefined' && typeof document.getElementById === 'function')
    ? document.getElementById('closeComposerBtn')
    : $('#closeComposerBtn');
}

function isUrouroTabActive() {
  try {
    const activeTabBtn = (typeof document !== 'undefined' && typeof document.querySelector === 'function')
      ? document.querySelector('.tabs .tab.active')
      : null;
    return !!(activeTabBtn && activeTabBtn.dataset && activeTabBtn.dataset.tab === 'urouro');
  } catch (_e) {
    return false;
  }
}

export function isUrouroComposerOpen() {
  return __urouroComposerOpen;
}

function emitUrouroComposerState() {
  const isOpen = !!(__urouroComposerOpen && isUrouroTabActive());
  try {
    if (typeof document !== 'undefined' && document.body && document.body.classList) {
      document.body.classList.toggle('urouro-composer-open', isOpen);
    }
  } catch (_e) {}
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
      window.dispatchEvent(new CustomEvent('urouro:composerStateChanged', {
        detail: { open: __urouroComposerOpen }
      }));
    }
  } catch (_e) {}
}

export function openComposerForUrouro(state = null, options = {}) {
  const { focus = true } = options || {};
  if (state) __composerLastState = state;
  // 明示的に開く操作（投稿ボタン等）では、閉じた案内バーも再び出してよい
  __loginPromptDismissed = false;
  __urouroComposerOpen = true;
  const composer = syncComposerAuthState(state || __composerLastState);
  if (!composer || composer.hidden) {
    __urouroComposerOpen = false;
  }
  emitUrouroComposerState();
  if (__urouroComposerOpen && composer && !composer.hidden && isUrouroTabActive()) {
    revealComposer();
  }
  if (__urouroComposerOpen && focus) {
    const formBody = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
      ? document.getElementById('composerFormBody')
      : $('#composerFormBody');
    const noteInput = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
      ? document.getElementById('noteInput')
      : $('#noteInput');
    if (noteInput && (!formBody || !formBody.hidden) && typeof noteInput.focus === 'function') {
      try {
        noteInput.focus();
      } catch (_e) {}
    }
  }
  return composer;
}

export function closeComposerForUrouro(options = {}) {
  const { clearReply = false, dismissLoginPrompt = true } = options || {};
  const composerEl = (typeof document !== 'undefined' && typeof document.getElementById === 'function')
    ? document.getElementById('composer')
    : $('#composer');
  // 未ログインの案内バーを閉じたら、タブを切り替えるまで自動で出し直さない
  // （×・Esc・コインイベント開始時の自動クローズ等。バーが出ていない状態での
  // close や、タブ離脱時の自動クローズでは立てない。タブ切替時に
  // notifyTabChangeForLoginPrompt / syncComposerForTabChange が解除する）
  if (dismissLoginPrompt && !isUserLoggedIn() && composerEl && !composerEl.hidden) {
    __loginPromptDismissed = true;
  }
  if (clearReply) {
    // clearReplyTarget は内部で syncComposerAuthState を呼ぶため、
    // 閉じた状態の確定（__urouroComposerOpen = false）はその後に行う
    try { clearReplyTarget(); } catch (_e) {}
  }
  __urouroComposerOpen = false;
  const composer = composerEl;
  const closeBtn = getCloseComposerButton();
  // ログイン済みでは従来どおりうろうろタブでのみ隠す。未ログインの案内バーは
  // どのタブでも×で閉じられるので、タブによらず隠す
  if (composer && (isUrouroTabActive() || !isUserLoggedIn())) {
    composer.hidden = true;
    if (typeof composer.setAttribute === 'function') {
      composer.setAttribute('hidden', '');
    }
  }
  if (closeBtn) {
    closeBtn.hidden = true;
  }
  emitUrouroComposerState();
}

export function syncComposerForTabChange(tabId, state = null) {
  if (state) __composerLastState = state;
  if (!isUserLoggedIn(state)) {
    // タブ切替が案内バーの再表示きっかけ。×等で閉じていても、タブを
    // 切り替えれば再び出す（滞在中の同期では開き直さない）
    __loginPromptDismissed = false;
  }
  __urouroComposerOpen = false;
  const closeBtn = getCloseComposerButton();
  if (closeBtn) {
    closeBtn.hidden = true;
  }
  const result = syncComposerAuthState(state || __composerLastState);
  if (tabId !== 'urouro') {
    try {
      if (typeof document !== 'undefined' && document.body && document.body.classList) {
        document.body.classList.remove('urouro-composer-open');
      }
    } catch (_e) {}
  }
  if (result && !result.hidden) {
    // 他タブでスクロールして引っ込んだ状態（translateY(100%)）のまま
    // うろうろに戻ると、案内バーが消えたままになる。タブ入場の時点で
    // 引っ込み状態をリセットして、見える状態に戻す
    // （ログイン済みで閉じている場合は result が null なので影響しない）
    revealComposer();
  }
  emitUrouroComposerState();
  return result;
}

/**
 * タブ切替の通知（未ログイン時の案内バー専用）。
 * うろうろの出入り以外では syncComposerForTabChange が呼ばれないため、
 * どのタブへ切り替えても、閉じた案内バーが再び出るようここで受ける。
 * ログイン済みの投稿窓には一切触れない。
 */
export function notifyTabChangeForLoginPrompt(tabId, state = null) {
  if (state) __composerLastState = state;
  if (isUserLoggedIn(state)) return null;
  __loginPromptDismissed = false;
  if (tabId !== 'urouro') {
    __urouroComposerOpen = false;
  }
  const result = syncComposerAuthState(state || __composerLastState);
  if (result && !result.hidden) {
    revealComposer();
  }
  emitUrouroComposerState();
  return result;
}

export function syncComposerAuthState(state) {
  if (state) __composerLastState = state;
  const composer = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('composer') : $('#composer');
  if (!composer) return null;

  const formBody = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('composerFormBody') : $('#composerFormBody');
  const loginPrompt = (typeof document !== 'undefined' && document.getElementById) ? document.getElementById('composerLoginPrompt') : $('#composerLoginPrompt');

  const loggedIn = isUserLoggedIn(state);
  const readOnly = isReadOnlyAccount(state || __composerLastState);

  if (!loggedIn) {
    if (formBody) formBody.hidden = true;
    if (loginPrompt) loginPrompt.hidden = false;
    if (composer.classList && typeof composer.classList.add === 'function') {
      composer.classList.add('composer--login-prompt');
    }
    const closeBtn = getCloseComposerButton();
    if (__loginPromptDismissed) {
      // ×・Esc・コインイベントで閉じた案内バーは、タブを切り替えるまで
      // どのタブでも出し直さない
      __urouroComposerOpen = false;
      composer.hidden = true;
      if (typeof composer.setAttribute === 'function') {
        composer.setAttribute('hidden', '');
      }
      if (closeBtn) closeBtn.hidden = true;
      try {
        if (typeof document !== 'undefined' && document.body && document.body.classList) {
          document.body.classList.remove('urouro-composer-open');
        }
      } catch (_e) {}
      emitUrouroComposerState();
      return null;
    }
    if (isUrouroTabActive() && !isUrouroComposerOpen()) {
      // 未ログインなら、うろうろでも最初から案内バーを出す（×で閉じられる）
      __urouroComposerOpen = true;
      emitUrouroComposerState();
    }
    // 案内バーはどのタブでも×で閉じられる
    if (closeBtn) closeBtn.hidden = false;
    composer.hidden = false;
    if (typeof composer.removeAttribute === 'function') {
      composer.removeAttribute('hidden');
    }
    ensureComposerScrollBehavior();
    // 案内バーはスクロールで引っ込まない。ログイン済み投稿窓の引っ込み状態が
    // 残ったままログアウトした場合などに備え、見える位置へ戻す
    // （設定オーバーレイ表示中は revealComposer 側で何もしない）
    revealComposer();
    return composer;
  }

  __loginPromptDismissed = false;
  if (formBody) formBody.hidden = false;
  if (loginPrompt) loginPrompt.hidden = true;
  if (composer.classList && typeof composer.classList.remove === 'function') {
    composer.classList.remove('composer--login-prompt');
  }

  if (readOnly) {
    composer.hidden = true;
    return null;
  }

  try {
    const activeTabBtn = (typeof document !== 'undefined' && document.querySelector) ? document.querySelector('.tabs .tab.active') : null;
    const tabName = activeTabBtn && activeTabBtn.dataset ? activeTabBtn.dataset.tab : '';
    const closeBtn = getCloseComposerButton();
    if (closeBtn) {
      closeBtn.hidden = !(tabName === 'urouro' && isUrouroComposerOpen());
    }
    if (tabName === 'urouro' && !isUrouroComposerOpen()) {
      composer.hidden = true;
      if (typeof composer.setAttribute === 'function') {
        composer.setAttribute('hidden', '');
      }
      try {
        if (typeof document !== 'undefined' && document.body && document.body.classList) {
          document.body.classList.remove('urouro-composer-open');
        }
      } catch (_e) {}
      return null;
    }
    if (tabName === 'channels' && !isChannelChatOpen()) {
      composer.hidden = true;
      return null;
    }
  } catch (_e) {}

  composer.hidden = false;
  if (typeof composer.removeAttribute === 'function') {
    composer.removeAttribute('hidden');
  }
  ensureComposerScrollBehavior();
  return composer;
}

function showComposerAndEnsureScroll() {
  const composer = $('#composer');
  if (!composer) return null;
  if (!isUserLoggedIn()) {
    return syncComposerAuthState(__composerLastState);
  }
  if (isReadOnlyAccount(__composerLastState)) {
    composer.hidden = true;
    return null;
  }
  const formBody = $('#composerFormBody');
  const loginPrompt = $('#composerLoginPrompt');
  if (formBody) formBody.hidden = false;
  if (loginPrompt) loginPrompt.hidden = true;
  if (composer.classList && typeof composer.classList.remove === 'function') {
    composer.classList.remove('composer--login-prompt');
  }
  composer.hidden = false;
  ensureComposerScrollBehavior();
  return composer;
}

/**
 * 返信対象をセットし投稿欄UIを更新
 */
export function setReplyTarget(state, event, nip19) {
  if (isReadOnlyAccount(state)) {
    showToast(t('readonly.action_blocked') || '閲覧専用アカウントのため返信できません', { type: 'error' });
    return false;
  }
  currentReplyTarget = event;
  currentQuoteMode = false;
  try { if (typeof window !== 'undefined') window.__nokakoiQuoteMode = false; } catch (e) {}
  currentGeohashTarget = null;
  __composerLastState = state;
  __composerLastNip19 = nip19;

  const replyContext = $('#replyContext');
  const replyContextContent = $('#replyContextContent');
  const composerTitle = $('#composerTitle');
  const noteInput = $('#noteInput');

  if (!replyContext || !replyContextContent || !composerTitle || !noteInput) return;

  // 返信ラベルを既定表示に戻す
  const labelEl = replyContext.querySelector('.reply-context-label');
  if (labelEl) {
    labelEl.style.display = ''; // 表示を復元
    labelEl.setAttribute('data-i18n', 'composer.replyLabel');
    labelEl.textContent = t('composer.replyLabel');
  }

  // ×ボタン（キャンセルボタン）を必ず再表示
  const cancelBtn = replyContext.querySelector('#cancelReply');
  if (cancelBtn) {
    cancelBtn.style.display = '';
  }

// （quote target用関数は setReplyTarget の後方に移動済み）
  // 「geohash変更」ラベルは非表示
  const changeLabel = replyContext.querySelector('#changeGeohashLabel');
  if (changeLabel) {
    changeLabel.style.display = 'none';
  }

  // 返信コンテキスト表示
  replyContext.hidden = false;
  updateQuoteProtectedNotice(false);

  // タイトル更新
  composerTitle.textContent = t('composer.replyTitle');

  let authorName;
  if (event && event.kind === 20000) {
    const pk = event.pubkey || '';
    const hash = (pk && pk.length >= 4) ? '#' + pk.slice(-4) : '';
    const nTag = Array.isArray(event.tags) ? event.tags.find(t => t && t[0] === 'n') : null;
    const nName = (nTag && nTag[1]) ? String(nTag[1]).trim() : '';
    authorName = nName || hash;
  } else {
    authorName = displayName(state, event.pubkey, nip19);
  }
  const contentShort = getComposerTargetPreviewText(event);

  const replyAuthorAttr = (event && event.kind !== 20000 && event.pubkey)
    ? ' data-pubkey="' + escapeHtml(event.pubkey) + '"'
    : '';
  replyContextContent.innerHTML =
    '<span class="reply-author"' + replyAuthorAttr + '>' + (event && event.kind === 20000 ? replaceBadgeEmoji(escapeHtml(authorName)) : renderDisplayNameHtml(state, event.pubkey, authorName)) + '</span>: ' +
    escapeHtml(contentShort);

  // プレースホルダー更新
  try { noteInput.placeholder = t('composer.reply_placeholder', { name: authorName }); } catch (e) { noteInput.placeholder = 'Reply to ' + authorName + '...'; }

  // 返信先通知トグルUIをセットアップ
  try {
    const recipientsMgr = getReplyRecipientsManager();
    if (recipientsMgr) {
      recipientsMgr.setTarget(state, event, nip19);
    }
  } catch (e) {
    console.warn('[Composer] setReplyTarget recipients error:', e);
  }

  // 投稿欄が隠れていれば先に表示してからフォーカスする（display:none 中は focus() が効かないため）
  if (isUrouroTabActive()) {
    openComposerForUrouro(state, { focus: true });
  }
  revealComposer();
  if (typeof noteInput.focus === 'function') {
    try { noteInput.focus(); } catch (_e) {}
  }
}

/**
 * 引用対象をセット（NIP-18 qタグモード）
 */
export function setQuoteTarget(state, event, nip19) {
  if (isReadOnlyAccount(state)) {
    showToast(t('readonly.action_blocked') || '閲覧専用アカウントのため引用できません', { type: 'error' });
    return false;
  }
  currentReplyTarget = event;
  currentQuoteMode = true;
  try { if (typeof window !== 'undefined') window.__nokakoiQuoteMode = true; } catch (e) {}
  currentGeohashTarget = null;
  __composerLastState = state;
  __composerLastNip19 = nip19;

  try {
    const recipientsMgr = getReplyRecipientsManager();
    if (recipientsMgr) {
      recipientsMgr.setTarget(state, event, nip19, true);
    }
  } catch (_e) {}

  const replyContext = $('#replyContext');
  const replyContextContent = $('#replyContextContent');
  const composerTitle = $('#composerTitle');
  const noteInput = $('#noteInput');

  if (!replyContext || !replyContextContent || !composerTitle || !noteInput) return;

  // 返信ラベルを引用ラベルへ切り替え
  const labelEl = replyContext.querySelector('.reply-context-label');
  if (labelEl) {
    labelEl.style.display = '';
    try { labelEl.setAttribute('data-i18n', 'composer.quoteLabel'); } catch (e) {}
    try { labelEl.textContent = t('composer.quoteLabel'); } catch (e) { labelEl.textContent = '引用元:'; }
  }
  const changeLabel = replyContext.querySelector('#changeGeohashLabel');
  if (changeLabel) changeLabel.style.display = 'none';

  const cancelBtn = replyContext.querySelector('#cancelReply');
  if (cancelBtn) cancelBtn.style.display = '';

  replyContext.hidden = false;
  updateQuoteProtectedNotice(isProtectedEvent(event));
  composerTitle.textContent = t('composer.title');

  let authorName;
  if (event && event.kind === 20000) {
    const pk = event.pubkey || '';
    const hash = (pk && pk.length >= 4) ? '#' + pk.slice(-4) : '';
    const nTag = Array.isArray(event.tags) ? event.tags.find(t => t && t[0] === 'n') : null;
    const nName = (nTag && nTag[1]) ? String(nTag[1]).trim() : '';
    authorName = nName || hash;
  } else {
    authorName = displayName(state, event.pubkey, nip19);
  }
  const contentShort = getComposerTargetPreviewText(event);
  const quoteAuthorAttr = (event && event.kind !== 20000 && event.pubkey)
    ? ' data-pubkey="' + escapeHtml(event.pubkey) + '"'
    : '';

  replyContextContent.innerHTML = '<span class="reply-author"' + quoteAuthorAttr + '>' + (event && event.kind === 20000 ? replaceBadgeEmoji(escapeHtml(authorName)) : renderDisplayNameHtml(state, event.pubkey, authorName)) + '</span>: ' + escapeHtml(contentShort);

  if (isUrouroTabActive()) {
    openComposerForUrouro(null, { focus: false });
  }
  noteInput.focus();
}

/**
 * Geohash投稿対象をセットし投稿欄UIを更新
 */
export function setGeohashTarget(geohash) {
  currentReplyTarget = null;
  currentChannelTarget = null;
  currentGeohashTarget = (geohash || '').trim();

  // geohash履歴に追加・保存
  try {
    const sm = getSettingsManager();
    if (sm && typeof sm.get === 'function' && typeof sm.set === 'function') {
      let hist = sm.get('omochatGeohashHistory');
      if (!Array.isArray(hist)) hist = [];
      const val = currentGeohashTarget;
      if (val && val.length > 0) {
        hist = hist.filter(v => v !== val);
        hist.unshift(val);
        if (hist.length > 20) hist = hist.slice(0, 20);
        sm.set('omochatGeohashHistory', hist);
      }
    }
  } catch (e) {}

  // 投稿欄UIの更新
  const replyContext = $('#replyContext');
  const replyContextContent = $('#replyContextContent');
  const composerTitle = $('#composerTitle');
  const noteInput = $('#noteInput');

  if (!replyContext || !replyContextContent || !composerTitle || !noteInput) return;

  // geohash投稿時は返信ラベルを隠す
  const labelEl = replyContext.querySelector('.reply-context-label');
  if (labelEl) {
    labelEl.style.display = 'none';
  }
  // geohash変更ラベルを表示
  const changeLabel = replyContext.querySelector('#changeGeohashLabel');
  if (changeLabel) {
    changeLabel.style.display = '';
  }

  // コンテキスト表示
  replyContext.hidden = false;
  updateQuoteProtectedNotice(false);

  // タイトル更新
  composerTitle.textContent = t('composer.title'); // 通常投稿タイトル

  // 詳細表示（例: "📍{geohash}に投稿"）
  const format = (t('composer.geohash_target_format') || '{geohash}に投稿').replace(/^📍\s*/, '');
  const displayHtml = renderIconHtml('location', { className: 'icon icon-sm icon-inline' }) + format.replace('{geohash}', `<b>${escapeHtml(currentGeohashTarget)}</b>`);
  replyContextContent.innerHTML = displayHtml;

  // プレースホルダー更新
  noteInput.placeholder = `geohash: ${currentGeohashTarget}`;

  // テキストエリアにフォーカス
  noteInput.focus();

  try {
    const recipientsMgr = getReplyRecipientsManager();
    if (recipientsMgr) recipientsMgr.clear();
  } catch (_e) {}

  // 投稿欄が隠れていれば表示
  revealComposer();
}

/**
 * チャンネル投稿ターゲットをセットし共通投稿欄UIを更新
 * チャンネルタブ非アクティブ時は無視（メタデータ取得の遅延完了による sticky 復活を防ぐ）
 */
export function setChannelTarget(channelInfo) {
  if (!channelInfo || !channelInfo.rootId) return;
  try {
    const activeTabBtn = document.querySelector('.tabs .tab.active');
    const tabName = activeTabBtn ? activeTabBtn.dataset.tab : '';
    const isCustomChannelTab = tabName && tabName.startsWith('channel-');
    if (!activeTabBtn || (tabName !== 'channels' && !isCustomChannelTab)) return;

    if (tabName === 'channels' && !isChannelChatOpen()) return;
    if (isCustomChannelTab) {
      const activeRootId = tabName.slice('channel-'.length);
      if (activeRootId !== channelInfo.rootId) return;
    }
  } catch (_e) {
    return;
  }
  currentReplyTarget = null;
  currentGeohashTarget = null;
  currentQuoteMode = false;
  currentChannelTarget = channelInfo;

  try {
    const recipientsMgr = getReplyRecipientsManager();
    if (recipientsMgr) recipientsMgr.clear();
  } catch (_e) {}

  showComposerAndEnsureScroll();

  const replyContext = $('#replyContext');
  const replyContextContent = $('#replyContextContent');
  const composerTitle = $('#composerTitle');
  const noteInput = $('#noteInput');

  if (!replyContext || !replyContextContent || !composerTitle || !noteInput) return;

  const labelEl = replyContext.querySelector('.reply-context-label');
  if (labelEl) {
    labelEl.style.display = '';
    labelEl.removeAttribute('data-i18n');
    labelEl.textContent = t('composer.postTarget') || '投稿先:';
  }

  // チャンネル選択時は手動×ボタンを非表示にする（他タブ切替時にのみ解除）
  const cancelBtn = replyContext.querySelector('#cancelReply');
  if (cancelBtn) {
    cancelBtn.style.display = 'none';
  }

  const changeLabel = replyContext.querySelector('#changeGeohashLabel');
  if (changeLabel) {
    changeLabel.style.display = 'none';
  }

  replyContext.hidden = false;
  updateQuoteProtectedNotice(false);
  const channelName = channelInfo.name || t('composer.channelFallback') || 'チャンネル';
  composerTitle.textContent = t('composer.title') || '投稿';

  replyContextContent.innerHTML = `<span class="font-bold"># ${escapeHtml(channelName)}</span>`;

  try { noteInput.placeholder = t('composer.channelPlaceholder', { name: channelName }) || `# ${channelName} に投稿...`; } catch (_e) {}
}

export function getChannelTarget() {
  return currentChannelTarget;
}

export function clearChannelTarget() {
  currentChannelTarget = null;
  clearReplyTarget();
}

export function isChannelChatOpen() {
  try {
    const activeTabBtn = document.querySelector('.tabs .tab.active');
    const tabName = activeTabBtn ? activeTabBtn.dataset.tab : '';
    if (tabName && tabName.startsWith('channel-')) {
      return true;
    }
    const wrapper = document.querySelector('.channel-portal-wrapper');
    return !!(wrapper && wrapper.classList.contains('show-chat'));
  } catch (_e) {
    return false;
  }
}

/**
 * チャンネルタブで未選択時の投稿窓非表示処理
 */
export function hideComposerForUnselectedChannel() {
  currentChannelTarget = null;
  currentReplyTarget = null;
  currentQuoteMode = false;

  const composer = document.getElementById('composer') || $('#composer');
  if (composer) {
    if (!isUserLoggedIn()) {
      syncComposerAuthState(__composerLastState);
    } else {
      composer.hidden = true;
      if (typeof composer.setAttribute === 'function') {
        composer.setAttribute('hidden', '');
      }
    }
  }

  const replyContext = document.getElementById('replyContext') || $('#replyContext');
  if (replyContext) {
    replyContext.hidden = true;
    const replyContextContent = document.getElementById('replyContextContent') || $('#replyContextContent');
    if (replyContextContent) replyContextContent.innerHTML = '';
  }
  updateQuoteProtectedNotice(false);

  const noteInput = document.getElementById('noteInput') || $('#noteInput');
  if (noteInput) {
    try { noteInput.placeholder = t('composer.placeholder'); } catch (_e) {
      noteInput.placeholder = 'What are you up to?';
    }
  }
}

/**
 * 投稿窓表示処理
 */
export function revealComposerForSelectedChannel() {
  showComposerAndEnsureScroll();
}

/**
 * 返信対象をクリアし投稿欄を通常モードに戻す
 */
export function clearReplyTarget(options = {}) {
  currentReplyTarget = null;
  currentGeohashTarget = null;
  if (!options || options.preserveChannel !== true) {
    currentChannelTarget = null;
  }
  currentQuoteMode = false;
  try { if (typeof window !== 'undefined') window.__nokakoiQuoteMode = false; } catch (e) {}
  __composerLastState = null;
  __composerLastNip19 = null;

  try {
    const recipientsMgr = getReplyRecipientsManager();
    if (recipientsMgr) recipientsMgr.clear();
  } catch (_e) {}

  showComposerAndEnsureScroll();

  if (currentChannelTarget) {
    setChannelTarget(currentChannelTarget);
    return;
  }

  const replyContext = $('#replyContext');
  const composerTitle = $('#composerTitle');
  const noteInput = $('#noteInput');

  if (replyContext) {
    replyContext.hidden = true;
    const replyContextContent = $('#replyContextContent');
    if (replyContextContent) replyContextContent.innerHTML = '';
    updateQuoteProtectedNotice(false);
    // ラベルを既定状態へ戻す
    const labelEl = replyContext.querySelector('.reply-context-label');
    if (labelEl) {
      labelEl.style.display = ''; // 表示を復元
      labelEl.setAttribute('data-i18n', 'composer.replyLabel');
      labelEl.textContent = t('composer.replyLabel');
    }
    // ×ボタンの表示を復元
    const cancelBtn = replyContext.querySelector('#cancelReply');
    if (cancelBtn) {
      cancelBtn.style.display = '';
    }
    // geohash変更ラベルは非表示へ戻す
    const changeLabel = replyContext.querySelector('#changeGeohashLabel');
    if (changeLabel) {
      changeLabel.style.display = 'none';
    }
  }
  if (composerTitle) composerTitle.textContent = t('composer.title');
  if (noteInput) try { noteInput.placeholder = t('composer.placeholder'); } catch(e) { noteInput.placeholder = 'What are you up to?'; }
}

/**
 * 現在の返信対象を取得
 */
export function getReplyTarget() {
  return currentReplyTarget;
}

export function getComposerCw() {
  if (!currentCwEnabled) return null;
  return { enabled: true, reason: currentCwReason };
}

export function getQuoteMode() {
  return !!currentQuoteMode;
}

export function getGeohashTarget() {
  return currentGeohashTarget;
}

/**
 * 返信キャンセルボタンのセットアップ
 */
export function setupCancelReplyButton() {
  const cancelBtn = $('#cancelReply');
  if (cancelBtn) {
    cancelBtn.onclick = () => {
      // チャンネル投稿モード中の返信キャンセルはチャンネル選択を維持
      clearReplyTarget({ preserveChannel: !!currentChannelTarget });
      const noteInput = $('#noteInput');
      if (noteInput) {
        noteInput.value = '';
        clearTextShortcodeRegistry();
        noteInput.dispatchEvent(new Event('input'));
        noteInput.focus();
      }
    };
  }
}

// 言語変更時に投稿欄UIを再反映
try {
  if (typeof window !== 'undefined') {
    window.addEventListener('i18n:updated', () => {
      try {
        const composerTitle = $('#composerTitle');
        const noteInput = $('#noteInput');
        const replyContext = $('#replyContext');
        const replyContextContent = $('#replyContextContent');
        if (composerTitle) {
          composerTitle.textContent = currentReplyTarget ? t('composer.replyTitle') : t('composer.title');
        }
        if (noteInput) {
          if (currentReplyTarget && __composerLastState && __composerLastNip19) {
            try {
              let authorName;
              if (currentReplyTarget.kind === 20000) {
                const pk = currentReplyTarget.pubkey || '';
                const hash = (pk && pk.length >= 4) ? '#' + pk.slice(-4) : '';
                const nTag = Array.isArray(currentReplyTarget.tags) ? currentReplyTarget.tags.find(t => t && t[0] === 'n') : null;
                const nName = (nTag && nTag[1]) ? String(nTag[1]).trim() : '';
                authorName = nName || hash;
              } else {
                authorName = displayName(__composerLastState, currentReplyTarget.pubkey, __composerLastNip19);
              }
              noteInput.placeholder = t('composer.reply_placeholder', { name: authorName });
            } catch (e) {
              noteInput.placeholder = t('composer.placeholder');
            }
          } else {
            try { noteInput.placeholder = t('composer.placeholder'); } catch (e) { }
          }
        }
        if (replyContext && replyContextContent && currentReplyTarget && __composerLastState && __composerLastNip19) {
          try {
            let authorName;
            if (currentReplyTarget.kind === 20000) {
              const pk = currentReplyTarget.pubkey || '';
              const hash = (pk && pk.length >= 4) ? '#' + pk.slice(-4) : '';
              const nTag = Array.isArray(currentReplyTarget.tags) ? currentReplyTarget.tags.find(t => t && t[0] === 'n') : null;
              const nName = (nTag && nTag[1]) ? String(nTag[1]).trim() : '';
              authorName = nName || hash;
            } else {
              authorName = displayName(__composerLastState, currentReplyTarget.pubkey, __composerLastNip19);
            }
            const contentShort = getComposerTargetPreviewText(currentReplyTarget);
            const targetAuthorAttr = (currentReplyTarget && currentReplyTarget.kind !== 20000 && currentReplyTarget.pubkey)
              ? ' data-pubkey="' + escapeHtml(currentReplyTarget.pubkey) + '"'
              : '';
            replyContextContent.innerHTML = '<span class="reply-author"' + targetAuthorAttr + '>' + (currentReplyTarget.kind === 20000 ? replaceBadgeEmoji(escapeHtml(authorName)) : renderDisplayNameHtml(__composerLastState, currentReplyTarget.pubkey, authorName)) + '</span>: ' + escapeHtml(contentShort);
            replyContext.hidden = false;
          } catch (e) { }
        }
        // 投稿欄内の data-i18n も再適用（再dispatchなし）
        updateQuoteProtectedNotice(!!(currentQuoteMode && isProtectedEvent(currentReplyTarget)));
        try { if (typeof applyTranslations === 'function') applyTranslations(document.getElementById('composer') || document, true); } catch (e) { }
        try {
          const recipientsMgr = getReplyRecipientsManager();
          if (recipientsMgr) recipientsMgr.updateTranslations();
        } catch (_e) { }
      } catch (e) { }
    });
  }
} catch (e) { }

// ============================================================================
// NIP-30 カスタム絵文字プレビュー
// ============================================================================

let currentEmojiPreviewTags = []; // 投稿欄で検出されたショートコード → emoji タグ

/**
 * 投稿欄から使用されているカスタム絵文字の emoji タグを抽出
 * @param {string} text - 投稿テキスト
 * @returns {Array} emoji タグの配列
 */
export function extractUsedEmojiTags(text) {
  const customEmojis = getCustomEmojis();
  return extractEmojiTagsFromText(text, customEmojis);
}

/**
 * 投稿欄のカスタム絵文字プレビューを更新
 * フィードと同じように改行や画像配置を反映
 */
function updateEmojiPreview() {
  try {
    const noteInput = $('#noteInput');
    const composer = $('#composer');
    if (!noteInput || !composer) return;

    const text = noteInput.value || '';
    const emojiTags = extractUsedEmojiTags(text);
    currentEmojiPreviewTags = emojiTags;

    // プレビューコンテナを取得または作成
    // composer 内で noteInput の上に配置
    let previewContainer = composer.querySelector('.emoji-preview-container');
    if (!previewContainer) {
      previewContainer = document.createElement('div');
      previewContainer.className = 'emoji-preview-container compose-preview d-none';
      const suggestEl = composer.querySelector('.emoji-shortcode-suggest');
      const insertAnchor = suggestEl || noteInput;
      noteInput.parentNode.insertBefore(previewContainer, insertAnchor);
    }

    if (!text.trim() || emojiTags.length === 0) {
      previewContainer.classList.add('d-none');
      previewContainer.innerHTML = '';
      return;
    }

    previewContainer.classList.remove('d-none');
    previewContainer.innerHTML = ''; // クリア

    // テキストから emoji 関連要素のみを抽出してプレビュー生成
    const customEmojis = getCustomEmojis();
    const emojiMap = buildEmojiUrlMapFromText(text, customEmojis);

    const lines = text.split('\n');
    const emojiOnlyRegex = /^\s*(?::[A-Za-z0-9_+-]+:\s*)+$/;
    const emojiShortcodeRegex = /:([a-zA-Z0-9_+-]+):/g;

    for (const line of lines) {
      const isEmojiOnly = emojiOnlyRegex.test(line);

      // 行から絵文字アイコンを抽出（出現順、重複あり）
      const lineEmojis = [];
      let match;
      emojiShortcodeRegex.lastIndex = 0;
      while ((match = emojiShortcodeRegex.exec(line)) !== null) {
        const shortcode = match[1];
        const url = emojiMap.get(shortcode);
        if (url) {
          lineEmojis.push({ shortcode, url, index: match.index });
        }
      }

      if (lineEmojis.length === 0) continue; // 絵文字なし行はスキップ

      const lineDiv = document.createElement('div');
      lineDiv.className = 'compose-line';

      if (isEmojiOnly) {
        // 絵文字のみの行: flex で隙間なく並べる
        lineDiv.className = 'compose-line compose-line--emoji';

        for (const emoji of lineEmojis) {
          const imgWrapper = document.createElement('span');
          imgWrapper.className = 'emoji-wrapper';

          const img = document.createElement('img');
          img.src = emoji.url;
          img.alt = `:${emoji.shortcode}:`;
          img.title = `:${emoji.shortcode}:`;
          img.className = 'emoji-inline-img';

          imgWrapper.appendChild(img);
          lineDiv.appendChild(imgWrapper);
        }
      } else {
        // テキスト+絵文字の混在行: テキストと絵文字を一緒に inline で表示
        lineDiv.className = 'compose-line compose-text-block';

        // テキストを構築（絵文字ショートコードをimg タグに置換）
        let lastIndex = 0;
        emojiShortcodeRegex.lastIndex = 0;

        let match;
        while ((match = emojiShortcodeRegex.exec(line)) !== null) {
          // マッチ前のテキスト部分
          if (match.index > lastIndex) {
            const textPart = line.substring(lastIndex, match.index);
            const span = document.createElement('span');
            span.textContent = textPart;
            lineDiv.appendChild(span);
          }

          // 絵文字
          const shortcode = match[1];
          const emojiData = lineEmojis.find(e => e.shortcode === shortcode);
          if (emojiData) {
            const imgWrapper = document.createElement('span');
            imgWrapper.className = 'emoji-wrapper';

            const img = document.createElement('img');
            img.src = emojiData.url;
            img.alt = `:${shortcode}:`;
            img.title = `:${shortcode}:`;
            img.className = 'emoji-inline-img';

            imgWrapper.appendChild(img);
            lineDiv.appendChild(imgWrapper);
          }

          lastIndex = match.index + match[0].length;
        }

        // 残りのテキスト
        if (lastIndex < line.length) {
          const textPart = line.substring(lastIndex);
          const span = document.createElement('span');
          span.textContent = textPart;
          lineDiv.appendChild(span);
        }
      }

      previewContainer.appendChild(lineDiv);
    }
  } catch (e) {
    console.warn('[Composer] emoji プレビュー更新に失敗:', e);
  }
}

/**
 * 投稿欄の emoji プレビュー機能をセットアップ
 */
export function setupEmojiPreview() {
  try {
    const noteInput = $('#noteInput');
    if (!noteInput) return;

    // input イベントでプレビューを更新
    noteInput.addEventListener('input', updateEmojiPreview);

    // custom emoji 更新時もプレビューを再描画
    if (typeof window !== 'undefined') {
      window.addEventListener('customEmoji:updated', updateEmojiPreview);
    }
  } catch (e) {
    console.warn('[Composer] emoji プレビューセットアップに失敗:', e);
  }
}

/**
 * 投稿欄のカスタム絵文字ショートコードサジェストをセットアップ
 */
export function setupEmojiShortcodeSuggest() {
  try {
    const noteInput = $('#noteInput');
    if (!noteInput) return;
    attachEmojiShortcodeSuggest(noteInput);
  } catch (e) {
    console.warn('[Composer] emoji ショートコードサジェストセットアップに失敗:', e);
  }
}

/**
 * 投稿欄の Nostr メンション/引用プレビューおよび nostr: 付与アシストをセットアップ
 */
export function setupNostrPreview(state) {
  try {
    const noteInput = $('#noteInput');
    const composer = $('#composer');
    if (!noteInput || !composer) return;
    nostrPreviewHandler = setupComposerNostrPreview(state, noteInput, composer);
  } catch (e) {
    console.warn('[Composer] nostr プレビューセットアップに失敗:', e);
  }
}

export function clearNostrPreview() {
  try {
    if (nostrPreviewHandler && typeof nostrPreviewHandler.clear === 'function') {
      nostrPreviewHandler.clear();
    }
  } catch (_e) { }
}

/**
 * 投稿欄で使用されている emoji タグを取得
 */
export function getEmojiPreviewTags() {
  return currentEmojiPreviewTags;
}
/**
 * 隠し文字埋め込みモーダルを表示
 */
export async function openHiddenTagCharModal() {
  try {
    const { showHiddenTagCharModal } = await import('../../ui/modals/modals.js');
    const noteInput = $('#noteInput');
    if (!noteInput) {
      console.warn('[Composer] #noteInput が見つかりません');
      return;
    }

    showHiddenTagCharModal((encoded) => {
      // テキストエリアのカーソル位置に挿入
      const textarea = noteInput;
      const start = textarea.selectionStart || 0;
      const end = textarea.selectionEnd || 0;
      const before = textarea.value.substring(0, start);
      const after = textarea.value.substring(end);
      textarea.value = before + encoded + after;
      textarea.selectionStart = textarea.selectionEnd = start + encoded.length;
      textarea.focus();

      // change イベントを手動発火（UI 更新など）
      textarea.dispatchEvent(new Event('input', { bubbles: true }));
    });
  } catch (e) {
    console.warn('[Composer] openHiddenTagCharModal に失敗', e);
  }
}

/**
 * 投稿入力エリアおよび送信ボタンのUIイベントをバインド
 */
export function setupComposerUI(state, { getOmochatRelays, consumeShareText }) {
  function blurComposerAfterPublish() {
    try {
      const ni = $('#noteInput');
      if (ni) ni.blur();
      const pb = $('#publishBtn');
      if (pb) pb.blur();
      setTimeout(() => {
        try { syncComposerViewport(); } catch (e) { }
      }, 200);
    } catch (e) { }
  }

  let resetComposerCw = () => {};
  let publishResultClearTimer = null;
  let lastSuccessResultText = '';
  function clearPublishResultAutoTimer() {
    if (publishResultClearTimer !== null) {
      clearTimeout(publishResultClearTimer);
      publishResultClearTimer = null;
    }
  }
  function scheduleClearSuccessPublishResult() {
    const el = $('#publishResult');
    const text = el ? el.textContent : '';
    clearPublishResultAutoTimer();
    if (!text) {
      lastSuccessResultText = '';
      return;
    }
    lastSuccessResultText = text;
    publishResultClearTimer = setTimeout(() => {
      const cur = $('#publishResult');
      if (cur && cur.textContent === text) cur.textContent = '';
      if (lastSuccessResultText === text) lastSuccessResultText = '';
      publishResultClearTimer = null;
    }, 3000);
  }

  async function executePublishAction() {
    const noteInput = $('#noteInput');
    const content = (noteInput && noteInput.value || '').trim();
    if (!content) return;
    clearPublishResultAutoTimer();
    lastSuccessResultText = '';
    playFamicomSfx('press');

    // nsec投稿防止チェック（nsec1+58文字のみ警告）
    if (/nsec1[0-9a-z]{58}/i.test(content)) {
      const result = $('#publishResult');
      if (result) result.textContent = t('publish.nsec_warning');
      return;
    }

    const replyTarget = currentReplyTarget;
    const geohashTarget = currentGeohashTarget;
    const isChannelOpen = isChannelChatOpen();
    const channelTarget = (currentChannelTarget && isChannelOpen) ? currentChannelTarget : null;
    const channelRootFromReply = (replyTarget && replyTarget.kind === 42) ? pickChannelRootId(replyTarget) : null;
    // チャンネル外（他タブ）での引用投稿は kind:1（通常引用ポスト）として扱う。通常返信は kind:42 を維持
    const shouldSendAsChannel = isChannelOpen
      ? (channelTarget || channelRootFromReply)
      : (!currentQuoteMode && channelRootFromReply);
    let success;

    if (shouldSendAsChannel) {
      // チャンネル投稿として送信 (kind:42, 返信・引用含む)
      const rootId = (channelTarget && channelTarget.rootId) || channelRootFromReply;
      let includedPubkeys = null;
      try {
        const recipientsMgr = getReplyRecipientsManager();
        if (recipientsMgr && recipientsMgr.hasOthers()) {
          includedPubkeys = recipientsMgr.getActivePubkeys();
        }
      } catch (_e) { }
      try {
        await sendChannelMessage(rootId, content, state, {
          replyToEvent: replyTarget,
          isQuote: currentQuoteMode,
          relays: (channelTarget && channelTarget.relays) || undefined,
          includedPubkeys
        });
        success = true;
      } catch (err) {
        console.error('[composer] Failed to send channel message', err);
        const result = $('#publishResult');
        if (result) result.textContent = t('publish.send_failed', { msg: err.message || err }) || ('送信失敗: ' + (err.message || err));
        success = false;
      }
      if (success) {
        // チャンネルタブ選択中は投稿モードを維持。通知等からの kind:42 返信はクリア
        clearReplyTarget({ preserveChannel: !!channelTarget });
        clearTextShortcodeRegistry();
        if (noteInput) {
          noteInput.value = '';
          noteInput.dispatchEvent(new Event('input'));
        }
        const result = $('#publishResult');
        if (result) result.textContent = t('publish.sent') || '送信しました';
        blurComposerAfterPublish();
      }
    } else if (replyTarget) {
      // 返信として送信 (kind:1 または NIP-22)
      let includedPubkeys = null;
      try {
        const recipientsMgr = getReplyRecipientsManager();
        if (recipientsMgr && recipientsMgr.hasOthers()) {
          includedPubkeys = recipientsMgr.getActivePubkeys();
        }
      } catch (_e) { }
      success = await replyToEvent(state, replyTarget, content, { includedPubkeys });
      if (success) {
        clearReplyTarget();
        clearTextShortcodeRegistry();
        if (noteInput) {
          noteInput.value = '';
          noteInput.dispatchEvent(new Event('input'));
        }
        blurComposerAfterPublish();
      }
    } else if (geohashTarget) {
      // Geohash投稿として送信 (kind:20000)
      success = await publishNote(state, content, $('#publishResult'), {
        kind: 20000,
        relays: getOmochatRelays(),
        tags: [['g', geohashTarget]]
      });
      if (success) {
        clearReplyTarget();
        clearTextShortcodeRegistry();
        if (noteInput) {
          noteInput.value = '';
          noteInput.dispatchEvent(new Event('input'));
        }
        blurComposerAfterPublish();
      }
    } else {
      // 通常投稿として送信 (kind:1 または kind:20000)
      const activeTabBtn = document.querySelector('.tab.active');
      const activeTab = activeTabBtn ? activeTabBtn.dataset.tab : null;
      if (activeTab === 'channels') {
        console.warn('[composer] チャンネル未選択のため kind:1 送信をキャンセルしました');
        return;
      }
      let extraTags = [];
      try {
        const recipientsMgr = getReplyRecipientsManager();
        if (recipientsMgr) {
          const activePubkeys = recipientsMgr.getActivePubkeys();
          for (const pk of activePubkeys) {
            extraTags.push(['p', pk]);
          }
        }
      } catch (_e) { }

      if (activeTab === 'bitchat') {
        success = await publishNote(state, content, $('#publishResult'), {
          kind: 20000,
          relays: getOmochatRelays(),
          tags: extraTags.length > 0 ? extraTags : undefined
        });
      } else {
        success = await publishNote(state, content, $('#publishResult'), {
          tags: extraTags.length > 0 ? extraTags : undefined
        });
      }
      if (success) {
        clearReplyTarget();
        clearTextShortcodeRegistry();
        if (noteInput) {
          noteInput.value = '';
          noteInput.dispatchEvent(new Event('input'));
        }
        blurComposerAfterPublish();
      }
    }

    if (success) {
      resetComposerCw();
      scheduleClearSuccessPublishResult();
      if (isUrouroTabActive()) {
        closeComposerForUrouro();
        // 広場から投稿した合図をうろうろへ（キラキラ＋実績カウント）。
        // 返信かどうかだけを添える（誰への返信かは含めない）
        try {
          window.dispatchEvent(new CustomEvent('urouro:plazaPublished', {
            detail: { reply: !!replyTarget }
          }));
        } catch (_e) { }
      }
    }
  }

  // CW（閲覧注意）: トグルで理由入力欄を開き、状態は actions が window 経由で読む
  const cwToggleBtn = $('#cwToggleBtn');
  const cwReasonRow = $('#cwReasonRow');
  const cwReasonInput = $('#cwReasonInput');
  function syncCwUi() {
    if (cwToggleBtn) {
      cwToggleBtn.setAttribute('aria-pressed', currentCwEnabled ? 'true' : 'false');
      cwToggleBtn.classList.toggle('cw-active', currentCwEnabled);
    }
    if (cwReasonRow) cwReasonRow.hidden = !currentCwEnabled;
  }
  resetComposerCw = () => {
    currentCwEnabled = false;
    currentCwReason = '';
    if (cwReasonInput) cwReasonInput.value = '';
    syncCwUi();
  };
  try { if (typeof window !== 'undefined') window.getComposerCw = getComposerCw; } catch (e) { }
  if (cwToggleBtn) {
    cwToggleBtn.onclick = () => {
      currentCwEnabled = !currentCwEnabled;
      syncCwUi();
      if (currentCwEnabled && cwReasonInput) cwReasonInput.focus();
    };
  }
  if (cwReasonInput) {
    cwReasonInput.addEventListener('input', () => { currentCwReason = cwReasonInput.value; });
    cwReasonInput.addEventListener('keydown', async function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        await executePublishAction();
      }
    });
  }
  syncCwUi();

  const closeComposerBtn = getCloseComposerButton();
  if (closeComposerBtn) {
    closeComposerBtn.onclick = () => {
      closeComposerForUrouro({ clearReply: true });
    };
  }

  // 未ログイン案内バーはEscでも閉じられる（うろうろタブは urouro-view 側の
  // Esc処理が担当するので、ここではそれ以外のタブだけ。ログイン済みの
  // 投稿窓のEsc挙動には触れない）
  if (!__loginPromptEscBound && typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    __loginPromptEscBound = true;
    document.addEventListener('keydown', (e) => {
      if (!e || e.key !== 'Escape' || e.isComposing) return;
      if (isUserLoggedIn() || isUrouroTabActive()) return;
      const composer = document.getElementById ? document.getElementById('composer') : null;
      if (!composer || composer.hidden) return;
      if (!composer.classList || !composer.classList.contains('composer--login-prompt')) return;
      try {
        if (document.querySelector && document.querySelector('.modal:not([hidden])')) return;
      } catch (_e) {}
      e.preventDefault();
      closeComposerForUrouro({ clearReply: true });
    });
  }

  const publishBtn = $('#publishBtn');
  if (publishBtn) {
    publishBtn.onclick = async () => {
      await executePublishAction();
    };
  }

  const noteInput = $('#noteInput');
  if (noteInput) {
    // 本文中の引用などの通知トグル同期
    noteInput.addEventListener('input', () => {
      if (noteInput.value && lastSuccessResultText) {
        const cur = $('#publishResult');
        if (cur && cur.textContent === lastSuccessResultText) cur.textContent = '';
        lastSuccessResultText = '';
        clearPublishResultAutoTimer();
      }
      try {
        const recipientsMgr = getReplyRecipientsManager();
        if (recipientsMgr) recipientsMgr.updateFromComposer();
      } catch (_e) { }
    });

    const initialShareText = consumeShareText();
    if (initialShareText && (!noteInput.value || !noteInput.value.trim())) {
      noteInput.value = initialShareText;
      try { noteInput.dispatchEvent(new Event('input', { bubbles: true })); } catch (e) { }
    }
    noteInput.addEventListener('keydown', async function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        await executePublishAction();
      }
    });
  }
}

