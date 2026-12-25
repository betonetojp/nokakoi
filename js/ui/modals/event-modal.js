// ============================================================================
// 単一イベント詳細モーダル表示
// ============================================================================

import { escapeHtml, fmtTime, processHiddenTagChars, replaceBadgeEmoji, renderIconHtml, showToast } from '../../utils/utils.js';
import { sanitizeUrlCandidate } from '../../utils/sanitize-url.js';
import { displayNameWithUsername, renderDisplayNameHtml } from '../../features/profile/profile.js';
import { getEventDisplayPubkey } from '../../features/zap/zap.js';
import { showJsonModal, encodeEventToNevent } from './json-modal.js';
import { linkifyText, fitCustomEmoji, updateNostrNpubLinks, updateNostrNoteLinks, linkifyNostrUri } from '../../utils/url-parser.js';
import { renderMarkdownWithCustomEmojis } from '../../utils/markdown.js';
import { setupReactButton, setupRepostButton, setupReplyButton, setupZapButton, renderReplyContext, bindYoReplyButtonHandlers, applyClientBadgeToContainer } from '../renderer.js';
import { renderChannelContext, bindChannelLabelClickHandler } from '../renderers/channel-renderer.js';
import { wrapWithEmbeddedCwHtml, bindEmbeddedCwHandlers, isProtectedEvent } from '../renderers/render-helpers.js';
import { pickChannelRootId, scheduleChannelLabelUpdate } from '../../features/channel/channel.js';
import { findEventById, cacheEvent } from '../../core/state.js';
import { getNip19 as getNip19Compat } from '../../core/nostr-compat.js';
import { t } from '../../utils/i18n.js';
import { isReadOnlyAccount } from '../../core/account-manager.js';
import { detectLanguage, getLanguageFlag } from '../../features/timeline/lang-filter.js';
import { getSfxSongEventInfo, renderSfxSongBodyHtml, bindSfxSongCard, stopSfxSongPlaybackIn } from '../../utils/sfx-song.js';
import { getSfxPackEventInfo, renderSfxPackBodyHtml, bindSfxPackCard } from '../../utils/sfx-pack-card.js';

/**
 * イベント詳細モーダルを表示（タイムラインのkind:1表示と同じレイアウト・アクション）
 */
export function showEventModal(event, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager) {
  // フォールバックでグローバルstate/nip19を使う
  if (!state) state = window.__nostrState;
  if (!nip19) nip19 = getNip19Compat() || null;
  if (state && event && event.id && !findEventById(state, event.id)) {
    try { cacheEvent(state, event); } catch (_e) { }
  }
  try { window.__nokakoiEventModalEvent = event || null; } catch (e) { }

  async function openReferencedEventById(eventId, relayHints) {
    try {
      if (!eventId || !state) return;
      const cached = findEventById(state, eventId);
      if (cached) {
        showEventModal(cached, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
        return;
      }
      if (!state.pool) return;
      const { getReadRelays } = await import('../../core/relay.js');
      const hintRelays = Array.isArray(relayHints) ? relayHints.filter(r => r && /^wss?:\/\//i.test(r)) : [];
      const readRelays = getReadRelays(state.relays) || [];
      const relays = [...new Set([...hintRelays, ...readRelays])];
      if (!relays || relays.length === 0) return;
      const fetched = await state.pool.get(relays, { ids: [eventId] });
      if (fetched) {
        try { cacheEvent(state, fetched); } catch (_e) { }
        showEventModal(fetched, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
      }
    } catch (e) { }
  }

  function openProfileByPubkey(pubkey) {
    try {
      if (!pubkey) return;
      if (window && typeof window.showProfileModalProxy === 'function') window.showProfileModalProxy(pubkey);
      else import('../../main.js').then(mod => { if (mod.showProfileModalProxy) mod.showProfileModalProxy(pubkey); }).catch(() => { });
    } catch (e) { }
  }

  function attachReplyPreviewHandlers(root) {
    try {
      if (!root) return;

      const replyAuthorEls = root.querySelectorAll('.reply-to-author[data-pubkey], .reply-to-author[data-event-id]');
      replyAuthorEls.forEach(el => {
        el.onclick = function (e) {
          e.stopPropagation();
          const eventId = el.getAttribute('data-event-id');
          const relayHint = el.getAttribute('data-relay-hint') || '';
          if (eventId) {
            openReferencedEventById(eventId, relayHint ? [relayHint] : []);
            return;
          }
          const pubkey = el.getAttribute('data-pubkey');
          if (pubkey) {
            openProfileByPubkey(pubkey);
          }
        };
      });

      const replyContentEls = root.querySelectorAll('.reply-to-content[data-event-id]');
      replyContentEls.forEach(el => {
        el.onclick = function (e) {
          try {
            if (e.target.closest('.cw-fold-bar')) return;
            const a = e.target.closest('a');
            if (a) return;
            const btn = e.target.classList.contains('open-media') ? e.target : e.target.closest('.open-media');
            if (btn) return;
            const link = e.target.classList.contains('media-link') ? e.target : e.target.closest('.media-link');
            if (link) return;
          } catch (err) { }
          e.stopPropagation();
          const eventId = el.getAttribute('data-event-id');
          if (eventId) openReferencedEventById(eventId, (() => { try { const h = el.getAttribute('data-relay-hint'); return h ? [h] : []; } catch (e) { return []; } })());
        };
      });
    } catch (e) { }
  }

  function normalizeNostrUrisInMarkdownRoot(root) {
    try {
      if (!root) return;
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
      const textNodes = [];
      while (walker.nextNode()) textNodes.push(walker.currentNode);

      const nostrUriRegex = /(nostr:(npub|note|nprofile|nevent|naddr|nsec)[a-z0-9]+)/gi;
      for (const textNode of textNodes) {
        try {
          const txt = textNode && typeof textNode.nodeValue === 'string' ? textNode.nodeValue : '';
          if (!txt || !nostrUriRegex.test(txt)) continue;
          nostrUriRegex.lastIndex = 0;
          const html = txt.replace(nostrUriRegex, (m) => {
            try { return linkifyNostrUri(m); } catch (e) { return m; }
          });
          const frag = document.createElement('span');
          frag.innerHTML = html;
          textNode.parentNode.replaceChild(frag, textNode);
        } catch (e) { }
      }

      const anchorEls = root.querySelectorAll('a[href^="nostr:"]');
      anchorEls.forEach((a) => {
        try {
          const href = a.getAttribute('href') || '';
          if (!href) return;
          const span = document.createElement('span');
          span.innerHTML = linkifyNostrUri(href);
          const replacement = span.firstChild;
          if (replacement) a.parentNode.replaceChild(replacement, a);
        } catch (e) { }
      });
    } catch (e) { }
  }

  const modal = document.getElementById('eventModal');
  if (!modal) return;
  try {
    if (modal._eventModalAbortController) {
      modal._eventModalAbortController.abort();
      modal._eventModalAbortController = null;
    }
  } catch (e) { }
  const modalAbortController = typeof AbortController !== 'undefined' ? new AbortController() : null;
  modal._eventModalAbortController = modalAbortController;
  const listenerSignal = modalAbortController ? modalAbortController.signal : undefined;
  let cancelLongPressRef = null;
  const closeEventModal = () => {
    try { stopSfxSongPlaybackIn(modal); } catch (_e) { }
    try { if (typeof cancelLongPressRef === 'function') cancelLongPressRef(); } catch (_e) { }
    try {
      if (modal._eventModalAbortController === modalAbortController && modalAbortController) {
        modalAbortController.abort();
        modal._eventModalAbortController = null;
      }
    } catch (_e) { }
    try { window.__nokakoiEventModalEvent = null; } catch (_e) { }
    modal.hidden = true;
  };
  try { modal.dataset.eventId = event && event.id ? event.id : ''; } catch (e) { }
  const displayPk = getEventDisplayPubkey(event) || (event && event.pubkey) || '';
  try { modal.dataset.pubkey = displayPk; } catch (e) { }

  // アバター・名前・ユーザー名
  const authorWrap = modal.querySelector('#eventModalAuthorWrap');
  if (authorWrap) {
    authorWrap.innerHTML = '';
    let avatarHtml = '';
    if (state && displayPk) {
      const profile = state.profiles.get(displayPk);
      const avatarUrl = sanitizeUrlCandidate((profile && profile.picture) || '') || '';
      if (avatarUrl) {
        avatarHtml = '<img src="' + escapeHtml(avatarUrl) + '" alt="avatar" class="avatar" loading="lazy" style="width:32px;height:32px;border-radius:50%;object-fit:cover;background:var(--border);margin-right:6px;">';
      }
    }
    // kind:20000 はタイムライン表示と同じく n タグ優先、空なら pubkey 末尾ハッシュを即時表示
    let names;
    if (event && event.kind === 20000) {
      const pk = event.pubkey || '';
      const hash = (pk && pk.length >= 4) ? '#' + pk.slice(-4) : '';
      const nTag = Array.isArray(event.tags) ? event.tags.find(t => t && t[0] === 'n') : null;
      const nName = (nTag && nTag[1]) ? String(nTag[1]).trim() : '';
      if (nName) {
        names = { main: nName, sub: hash };
      } else {
        names = { main: hash, sub: '' };
      }
    } else {
      names = displayPk && state ? displayNameWithUsername(state, displayPk, nip19, { noTruncate: true }) : { main: displayPk, sub: '' };
    }
    const isOmochat = !!(event && event.kind === 20000);
    let nameHtml = '<span class="name" data-pubkey="' + escapeHtml(displayPk) + '" style="font-weight:600;font-size:0.95em;cursor:pointer;">' + (isOmochat ? replaceBadgeEmoji(escapeHtml(names.main)) : renderDisplayNameHtml(state, displayPk, names.main)) + '</span>';
    if (names.sub) {
      nameHtml += '<span class="username" style="font-weight:400;font-size:0.85em;color:var(--muted);margin-left:4px;">@' + (isOmochat ? escapeHtml(names.sub) : renderDisplayNameHtml(state, displayPk, names.sub)) + '</span>';
    }
    authorWrap.innerHTML = avatarHtml + nameHtml;
    // 名前クリックでプロフィールモーダル
    const nameEl = authorWrap.querySelector('.name');
    if (nameEl && displayPk) {
      nameEl.onclick = function () {
        try {
          if (window && typeof window.showProfileModalProxy === 'function') window.showProfileModalProxy(displayPk);
          else import('../../main.js').then(mod => { if (mod.showProfileModalProxy) mod.showProfileModalProxy(displayPk); }).catch(() => { });
        } catch (e) { }
      };
    }
  }

  // 返信先表示（タイムラインと同じ）
  const contentEl = modal.querySelector('#eventModalContent');
  if (contentEl) {
    // 返信イベント/リアクション/リポストなら参照先を表示
    let replyHtml = '';
    const modalReplySettings = { ...(settings || {}), isModal: true };
    if (event.kind === 9735 && typeof renderReplyContext === 'function') {
      replyHtml = renderReplyContext(state, event, nip19, modalReplySettings);
    } else if ((event.kind === 1 || event.kind === 1111 || event.kind === 7 || event.kind === 6 || event.kind === 16) && Array.isArray(event.tags)) {
      const hasReplyTag = event.tags.some(t => t && (t[0] === 'e' || t[0] === 'E') && t[1]);
      const isKind0Reaction = event.kind === 7 && event.tags.some(t => Array.isArray(t) && (t[0] === 'k' || t[0] === 'K') && String(t[1]).trim() === '0');
      if ((hasReplyTag || isKind0Reaction) && typeof renderReplyContext === 'function') {
        replyHtml = renderReplyContext(state, event, nip19, modalReplySettings);
      }
    }
    const channelHtml = event.kind === 42 ? renderChannelContext(state, event) : '';

    function afterContentMounted() {
      attachReplyPreviewHandlers(contentEl);
      try { bindYoReplyButtonHandlers(contentEl, state, event); } catch (e) { }
      try { bindEmbeddedCwHandlers(contentEl, settings, (bodyEl) => { try { fitCustomEmoji(bodyEl, 28); } catch (_e) { } }); } catch (e) { }
      if (event.kind === 42) {
        try {
          const channelRootId = pickChannelRootId(event);
          if (channelRootId) scheduleChannelLabelUpdate(state, channelRootId, contentEl);
        } catch (e) { }
        try { bindChannelLabelClickHandler(contentEl, event, state); } catch (e) { }
      }
      import('../../utils/url-parser.js').then(mod => {
        if (mod.setupMediaLinkHandlers) mod.setupMediaLinkHandlers(contentEl);
      });
      try {
        try { updateNostrNpubLinks(contentEl); } catch (e) { }
        try {
          updateNostrNoteLinks(contentEl, showEventModal, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
        } catch (e) { }
      } catch (e) { }
      try { processHiddenTagChars(contentEl); } catch (e) { }
      try { if (typeof fitCustomEmoji === 'function') fitCustomEmoji(contentEl, 28); } catch (e) { }
      try {
        const contentImgs = contentEl.querySelectorAll('img:not(.custom-emoji):not(.icon):not(.avatar):not(.client-badge-icon):not(.channel-quote-picture):not(.article-quote-image)');
        contentImgs.forEach(img => {
          img.onclick = (e) => {
            e.stopPropagation();
            import('../media-viewer.js').then(m => {
              if (m && typeof m.showMediaViewer === 'function') {
                m.showMediaViewer(img.src, 'image');
              }
            });
          };
        });
      } catch (e) { }
    }

    // kind:40 / kind:41 チャンネル
    if (event.kind === 40 || event.kind === 41) {
      import('../../utils/content/dom-utils.js').then(async ({ renderChannelQuote }) => {
        const quoteHtml = await renderChannelQuote(state, event, nip19);
        contentEl.innerHTML = quoteHtml;

        const openBtn = contentEl.querySelector('.channel-quote-open-btn');
        if (openBtn) {
          openBtn.onclick = function (e) {
            e.preventDefault();
            e.stopPropagation();
            modal.hidden = true;
            try { window.__nokakoiEventModalEvent = null; } catch (_e) { }
            const rootId = (event.kind === 41)
              ? (event.tags.find(t => Array.isArray(t) && t[0] === 'e')?.[1] || event.id)
              : event.id;
            import('../../features/channel/channel-ui.js').then(mod => {
              if (mod && typeof mod.openChannelFromExternal === 'function') {
                mod.openChannelFromExternal(rootId, state);
              }
            });
          };
        }
        afterContentMounted();
      });
    } else if (event.kind === 30030) {
      import('../../utils/content/dom-utils.js').then(async ({ renderEmojiPackQuote }) => {
        const quoteHtml = await renderEmojiPackQuote(state, event, nip19);
        contentEl.innerHTML = quoteHtml;
        afterContentMounted();
      });
    } else if (getSfxSongEventInfo(event)) {
      const bodyHtml = wrapWithEmbeddedCwHtml(event, renderSfxSongBodyHtml(event, { includeTitleIcon: true, includeGalleryLink: true }), settings);
      contentEl.innerHTML = bodyHtml;
      bindSfxSongCard(contentEl, event);
      afterContentMounted();
    } else if (getSfxPackEventInfo(event)) {
      const bodyHtml = wrapWithEmbeddedCwHtml(
        event,
        renderSfxPackBodyHtml(event, { includeTitleIcon: true, includeGalleryLink: true, settingsManager }),
        settings
      );
      contentEl.innerHTML = bodyHtml;
      bindSfxPackCard(contentEl, event, settingsManager);
      afterContentMounted();
    } else if (event.kind == 30023) {
      renderMarkdownWithCustomEmojis(event.content || '', event.tags || []).then(html => {
        const bodyHtml = wrapWithEmbeddedCwHtml(event, html, settings);
        contentEl.innerHTML = channelHtml + (replyHtml ? replyHtml : '') + bodyHtml;
        normalizeNostrUrisInMarkdownRoot(contentEl);
        afterContentMounted();
      });
    } else {
      // event.tags を linkifyText に渡し、絵文字ショートコードを画像へ置換
      const rawBodyHtml = linkifyText(event.content || '', event.tags || []);
      const bodyHtml = (event.kind === 6 || event.kind === 16 || event.kind === 7 || event.kind === 9735)
        ? rawBodyHtml
        : wrapWithEmbeddedCwHtml(event, rawBodyHtml, settings);
      contentEl.innerHTML = channelHtml + (replyHtml ? replyHtml : '') + bodyHtml;
      afterContentMounted();
    }
  }

  // 日時
  const timeEl = modal.querySelector('#eventModalTime');
  timeEl.textContent = event.created_at ? fmtTime(event.created_at) : '';

  // 古いクライアント名バッジ・言語バッジ・保護イベントバッジがあれば削除
  try {
    const existingBadges = modal.querySelectorAll('.client-badge, .lang-flag-badge, .protected-event-badge');
    existingBadges.forEach(b => b.remove());
  } catch (e) { }

  // kind（ボタンスタイル）
  const kindEl = modal.querySelector('#eventModalKind');
  kindEl.textContent = 'kind: ' + (event.kind ?? '');

  // クライアント名表示設定が有効かつイベントに client タグが存在する場合にバッジを生成
  try {
    const showClientName = !settings || settings.showClientName !== false;
    if (showClientName) {
      const clientTag = (event.tags || []).find(t => t && t[0] === 'client' && t[1]);
      if (clientTag) {
        const clientName = clientTag[1];
        if (kindEl && kindEl.parentNode) {
          const span = document.createElement('span');
          span.className = 'client-badge';
          span.setAttribute('data-client', clientName);
          kindEl.parentNode.insertBefore(span, kindEl.nextSibling);
          if (typeof applyClientBadgeToContainer === 'function') {
            applyClientBadgeToContainer(modal);
          }
        }
      }
    }
  } catch (e) { }

  // kindバッジの右に判定言語の国旗絵文字を表示
  try {
    let contentToDetect = event.content || '';
    if ((event.kind === 6 || event.kind === 16) && typeof contentToDetect === 'string' && contentToDetect.trim().startsWith('{')) {
      try {
        const parsed = JSON.parse(contentToDetect.trim());
        if (parsed && typeof parsed.content === 'string') contentToDetect = parsed.content;
      } catch (e) { }
    }
    const detectedLang = detectLanguage(contentToDetect);
    const flag = getLanguageFlag(detectedLang);
    if (flag) {
      if (kindEl && kindEl.parentNode) {
        const flagSpan = document.createElement('span');
        flagSpan.className = 'lang-flag-badge';
        flagSpan.textContent = flag;
        flagSpan.title = detectedLang;
        flagSpan.style.marginLeft = '4px';
        flagSpan.style.marginRight = '2px';
        flagSpan.style.cursor = 'default';
        flagSpan.style.fontSize = '0.9em';
        flagSpan.style.verticalAlign = 'middle';
        kindEl.parentNode.insertBefore(flagSpan, kindEl.nextSibling);
      }
    }
  } catch (e) { }

  // NIP-70 保護イベントバッジを kind の右に表示
  try {
    if (isProtectedEvent(event) && kindEl && kindEl.parentNode) {
      const badge = document.createElement('span');
      badge.className = 'protected-event-badge';
      badge.setAttribute('data-i18n-title', 'protected.badge.title');
      badge.setAttribute('data-i18n-aria-label', 'protected.badge.label');
      badge.title = t('protected.badge.title');
      badge.setAttribute('aria-label', t('protected.badge.label'));
      badge.innerHTML = renderIconHtml('lock', { alt: '', className: 'icon icon-sm' });
      kindEl.parentNode.insertBefore(badge, kindEl.nextSibling);
    }
  } catch (e) { }

  // クリックでJSONモーダル、長押し/右クリックでlumilumi
  let longPressTimer = null;
  let longPressTriggered = false;
  let suppressClickUntil = 0;

  // モバイル長押しでlumilumiを開く
  kindEl.addEventListener('touchstart', function (e) {
    longPressTriggered = false;
    try { if (longPressTimer) clearTimeout(longPressTimer); } catch { }

    longPressTimer = setTimeout(function () {
      longPressTriggered = true;
      try { e.preventDefault(); } catch { }

      // 確認ダイアログを表示
      import('./modals.js').then(mod => {
        if (mod.showConfirmModal) {
          import('../../utils/i18n.js').then(i18nMod => {
            const t = i18nMod.t || ((k) => k);
            const sm = window.settingsManager;
            const appTitle = (sm && typeof sm.get === 'function') ? (sm.get('eventLinkTitle') || 'lumilumi') : 'lumilumi';
            const appUrl = (sm && typeof sm.get === 'function') ? (sm.get('eventLinkUrl') || 'https://lumilumi.app/') : 'https://lumilumi.app/';

            mod.showConfirmModal(
              '',
              t('eventlink.confirm', { title: appTitle }),
              () => {
                try {
                  let nevent = null;
                  if (nip19) {
                    try {
                      if (nip19.neventEncode && typeof nip19.neventEncode === 'function') {
                        nevent = nip19.neventEncode({ id: event.id, relays: [] });
                      } else if (nip19.nevent && typeof nip19.nevent.encode === 'function') {
                        nevent = nip19.nevent.encode({ id: event.id, relays: [] });
                      }
                    } catch (ex) { }
                  }
                  if (!nevent) nevent = 'nevent1' + event.id;
                  const separator = appUrl.endsWith('/') ? '' : '/';
                  window.open(appUrl + separator + nevent, '_blank', 'noopener,noreferrer');
                } catch (ex) { }
              }
            );
          });
        }
      });

      suppressClickUntil = Date.now() + 700;
    }, 600);
  }, listenerSignal ? { passive: false, signal: listenerSignal } : { passive: false });

  const cancelLongPress = function () {
    try { if (longPressTimer) clearTimeout(longPressTimer); } catch { }
    longPressTimer = null;
  };
  cancelLongPressRef = cancelLongPress;

  kindEl.addEventListener('touchend', function (e) {
    const wasTriggered = longPressTriggered;
    cancelLongPress();
    if (wasTriggered) {
      try {
        e.preventDefault();
        e.stopPropagation();
      } catch { }
      return false;
    }
  }, listenerSignal ? { passive: false, signal: listenerSignal } : { passive: false });

  kindEl.addEventListener('touchmove', cancelLongPress, listenerSignal ? { passive: true, signal: listenerSignal } : { passive: true });
  kindEl.addEventListener('touchcancel', cancelLongPress, listenerSignal ? { passive: true, signal: listenerSignal } : { passive: true });

  kindEl.onclick = function () {
    if (Date.now() < suppressClickUntil) return;
    showJsonModal(event);
  };

  // 右クリックでlumilumiで開く確認ダイアログ
  kindEl.oncontextmenu = function (e) {
    e.preventDefault();
    import('./modals.js').then(mod => {
      if (mod.showConfirmModal) {
        import('../../utils/i18n.js').then(i18nMod => {
          const t = i18nMod.t || ((k) => k);
          const sm = window.settingsManager;
          const appTitle = (sm && typeof sm.get === 'function') ? (sm.get('eventLinkTitle') || 'lumilumi') : 'lumilumi';
          const appUrl = (sm && typeof sm.get === 'function') ? (sm.get('eventLinkUrl') || 'https://lumilumi.app/') : 'https://lumilumi.app/';

          mod.showConfirmModal(
            '',
            t('eventlink.confirm', { title: appTitle }),
            () => {
              try {
                let nevent = null;
                if (nip19) {
                  try {
                    if (nip19.neventEncode && typeof nip19.neventEncode === 'function') {
                      nevent = nip19.neventEncode({ id: event.id, relays: [] });
                    } else if (nip19.nevent && typeof nip19.nevent.encode === 'function') {
                      nevent = nip19.nevent.encode({ id: event.id, relays: [] });
                    }
                  } catch (ex) { }
                }
                if (!nevent) nevent = 'nevent1' + event.id;
                const separator = appUrl.endsWith('/') ? '' : '/';
                window.open(appUrl + separator + nevent, '_blank', 'noopener,noreferrer');
              } catch (ex) { }
            }
          );
        });
      }
    });
    return false;
  };

  // nevent コピーボタンのセットアップ
  const eventCopyNeventBtn = modal.querySelector('#eventModalCopyNevent');
  if (eventCopyNeventBtn) {
    const nevent = encodeEventToNevent(event, state, nip19);
    if (nevent) {
      eventCopyNeventBtn.classList.remove('d-none');
      eventCopyNeventBtn.textContent = t('event.copy_nevent') || 'neventをコピー';
      eventCopyNeventBtn.onclick = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        try {
          await navigator.clipboard.writeText(nevent);
          showToast(t('json.copy_nevent.done') || 'neventをコピーしました', { type: 'success' });
        } catch (_err) { }
      };
    } else {
      eventCopyNeventBtn.classList.add('d-none');
    }
  }

  // タイムラインと同じボタン配置・動作
  const isReadOnly = isReadOnlyAccount(state);
  const isGuest = !localStorage.getItem('pubkey');

  // Zap・リアクション（名前右、タイムラインと同じ並び）
  const reactWrap = modal.querySelector('#eventModalReactWrap');
  if (reactWrap) {
    if (isGuest || isReadOnly) {
      reactWrap.innerHTML = '';
      reactWrap.classList.add('d-none');
    } else {
      reactWrap.classList.remove('d-none');
      const isZapped = !!(state && state.zappedEventIds && state.zappedEventIds.has(event.id));
      const zappedAttr = isZapped ? ' class="btn-zap d-none zapped" data-zapped="true"' : ' class="btn-zap d-none"';
      reactWrap.innerHTML =
        (Number(event && event.kind) !== 20000
          ? '<button' + zappedAttr + ' type="button" title="' + escapeHtml(t('zap.button.title')) + '"><img src="icon/zap.png" alt="' + escapeHtml(t('zap.button.title')) + '" class="icon-btn"></button>'
          : '') +
        '<button class="btn-react" type="button" title="' + escapeHtml(t('reaction.button.title')) + '"><img src="icon/star.png" alt="' + escapeHtml(t('reaction.button.title')) + '" class="icon-btn"></button>';
      if (typeof setupZapButton === 'function') {
        setupZapButton(modal, event, state, settings, settingsManager);
      }
      if (typeof setupReactButton === 'function') {
        setupReactButton(modal, event, settings, settingsManager, reactToEvent);
      }
    }
  }
  // リポスト・返信（下部右）
  const actionsBottom = modal.querySelector('#eventModalActionsBottom');
  if (actionsBottom) {
    const isKind1 = Number(event && event.kind) === 1 || Number(event && event.kind) === 1111;
    actionsBottom.classList.toggle('d-none', !isKind1 || isGuest || isReadOnly);
    if (isKind1 && !isGuest && !isReadOnly) {
      actionsBottom.innerHTML = '<button class="btn-repost" type="button" title="' + escapeHtml(t('repost')) + '"><img src="icon/repost.png" alt="' + escapeHtml(t('repost')) + '" class="icon-btn"></button>' +
        '<button class="btn-reply" type="button" title="' + escapeHtml(t('reply')) + '"><img src="icon/reply.png" alt="' + escapeHtml(t('reply')) + '" class="icon-btn"></button>';
      setupRepostButton(modal, event, repostEvent, state);
      // 返信ボタン: モーダルを閉じてからreplyToEventを呼ぶ
      const replyBtn = actionsBottom.querySelector('.btn-reply');
      if (replyBtn && typeof replyToEvent === 'function') {
        replyBtn.onclick = function (e) {
          if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
          if (isReadOnlyAccount(state)) {
            showToast(t('readonly.action_blocked') || '閲覧専用アカウントのため返信できません', { type: 'error' });
            return;
          }
          closeEventModal();
          replyToEvent(event);
        };
      } else {
        setupReplyButton(modal, event, replyToEvent, state);
      }
    } else {
      actionsBottom.innerHTML = '';
    }
  }

  // モーダル表示
  modal.hidden = false;
  // 最前面に持ってくる
  try {
    if (window.bringModalToFront) window.bringModalToFront(modal);
    else if (window.require && typeof window.require === 'function') {
      // 万一ESMでwindowに無い場合
      import('../../main.js').then(mod => {
        if (mod.bringModalToFront) mod.bringModalToFront(modal);
      });
    }
  } catch (e) { }

  // 閉じるボタン
  const closeBtn = modal.querySelector('#eventModalClose');
  if (closeBtn) {
    closeBtn.onclick = closeEventModal;
  }

  // モーダル外クリックで閉じる（AbortController によりモーダルクローズ／再オープン時に確実に解除）
  function handleOutsideClick(e) {
    if (e.target === modal) {
      closeEventModal();
    }
  }
  modal.addEventListener('mousedown', handleOutsideClick, listenerSignal ? { signal: listenerSignal } : undefined);
}
