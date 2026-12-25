import { escapeHtml, replaceBadgeEmoji, processHiddenTagChars, renderIconHtml } from '../utils.js';
import { sanitizeUrlCandidate } from '../sanitize-url.js';
import { showMediaViewer } from '../../ui/media-viewer.js';
import { t } from '../i18n.js';
import { MAX_PREVIEW_LENGTH, MAX_PREVIEW_LINES } from '../../config/constants.js';
import { findEventById } from '../../core/state.js';
import { getNip19, linkifyText } from './linkifier.js';
import { followUpTimelineAnchor, replaceElementPreservingAnchor } from './timeline-anchor.js';
import { resolveQuoteRelays, fetchQuoteEventById, fetchQuoteEventByNaddr, prefetchQuotesForElements, sanitizeRelays } from './quote-resolver.js';
import { getEffectiveTextLength, getPreviewWithFullLinksAndEmojis } from './text-preview.js';
import { evaluateMuteState, updateEventMuteDom, wrapWithEmbeddedCwHtml, bindEmbeddedCwHandlers, invokeShowProfileModalProxy } from '../../ui/renderers/render-helpers.js';
import { renderArticleMarkdownPreviewSync } from '../markdown.js';
import { getSfxSongEventInfo, renderSfxSongBodyHtml, bindSfxSongCard } from '../sfx-song.js';
import { getSfxPackEventInfo, renderSfxPackBodyHtml, bindSfxPackCard } from '../sfx-pack-card.js';
import { renderSfxGalleryLinkHtml } from '../sfx-gallery-link.js';

export const NOSTR_QUOTE_RECURSION_MAX_DEPTH = 2;

export function setupMediaLinkHandlers(container) {
  container.addEventListener('click', function (e) {
    const target = e.target;
    const btn = target.classList.contains('open-media') ? target : target.closest('.open-media');
    if (btn) {
      e.preventDefault();
      const url = btn.dataset.url;
      const type = btn.dataset.type || 'auto';
      if (url) {
        showMediaViewer(url, type);
      }
      return false;
    }
    const link = target.classList.contains('media-link') ?
      target : target.closest('.media-link');
    if (link) {
      e.preventDefault();
      const url = link.dataset.url;
      const type = link.dataset.type || 'auto';
      if (url) {
        showMediaViewer(url, type);
      }
      return false;
    }

    const nostrLink = target.classList.contains('nostr-link') ?
      target : target.closest('.nostr-link');

    if (nostrLink && nostrLink.classList.contains('nostr-note')) {
      e.preventDefault();
      const uri = nostrLink.dataset.uri;
      if (uri) {
        handleNostrUri(uri);
      }
      return false;
    }

    const npubLink = target.classList.contains('nostr-npub') ?
      target : target.closest('.nostr-npub');

    if (npubLink) {
      e.preventDefault();
      const uri = npubLink.dataset.uri;
      if (uri) {
        handleNostrUri(uri);
      }
      return false;
    }
  });
}

export async function handleNostrUri(uri) {
  const nip19 = getNip19();
  if (!nip19) {
    alert(t('nostrtools.not_loaded'));
    return;
  }

  try {
    const bech32 = uri.replace(/^nostr:/, '');
    const decoded = nip19.decode(bech32);

    const state = window.__nostrState;

    switch (decoded.type) {
      case 'npub':
        if (state) {
          if (typeof window !== 'undefined' && typeof window.showProfileModalProxy === 'function') {
            window.showProfileModalProxy(decoded.data);
          } else {
            try {
              const mod = await import('../../main.js');
              if (mod && mod.showProfileModalProxy) {
                mod.showProfileModalProxy(decoded.data);
              }
            } catch (e) { }
          }
        }
        break;
      case 'nprofile':
        if (state) {
          if (typeof window !== 'undefined' && typeof window.showProfileModalProxy === 'function') {
            window.showProfileModalProxy(decoded.data.pubkey);
          } else {
            try {
              const mod = await import('../../main.js');
              if (mod && mod.showProfileModalProxy) {
                mod.showProfileModalProxy(decoded.data.pubkey);
              }
            } catch (e) { }
          }
        }
        break;
      case 'note':
        if (state && state.pool) {
          try {
            const eventId = decoded.type === 'note' ? decoded.data : decoded.data.id;
            const { findEventById: findEventByIdLocal } = await import('../../core/state.js');
            const { getReadRelays } = await import('../../core/relay.js');
            const { showJsonModal } = await import('../../ui/modals/json-modal.js');

            let event = findEventByIdLocal(state, eventId);

            if (!event) {
              const rawRelays = decoded.type === 'nevent' && decoded.data.relays && decoded.data.relays.length > 0
                ? decoded.data.relays
                : getReadRelays(state.relays);
              const relays = sanitizeRelays(rawRelays);

              if (relays && relays.length > 0) {
                event = await fetchQuoteEventById(state, relays, eventId);
              }
            }

            if (event) {
              showJsonModal(event);
            } else {
              alert(t('error.event_not_found'));
            }
          } catch (e) {
            console.error('[UrlParser] イベント取得に失敗:', e);
            alert(t('error.event_fetch_failed', { msg: (e && e.message) }));
          }
        }
        break;
      case 'naddr': {
        const { showJsonModal } = await import('../../ui/modals/json-modal.js');
        showJsonModal(decoded.data);
        break;
      }
    }
  } catch (e) {
    console.error('[UrlParser] Nostr URIの処理に失敗:', e);
    alert(t('error.nostr_uri_failed', { msg: (e && e.message) }));
  }
}

export async function updateNostrNpubLinks(container) {
  if (!container) return;

  const state = window.__nostrState;
  if (!state) return;

  let isPetnameDisplayEnabled = () => true;
  let renderDisplayNameHtml = null;
  try {
    const profileMod = await import('../../features/profile/profile.js');
    if (typeof profileMod.isPetnameDisplayEnabled === 'function') isPetnameDisplayEnabled = profileMod.isPetnameDisplayEnabled;
    if (typeof profileMod.renderDisplayNameHtml === 'function') renderDisplayNameHtml = profileMod.renderDisplayNameHtml;
  } catch (e) { }

  const npubLinks = container.querySelectorAll('.nostr-npub[data-pubkey]');

  for (const link of npubLinks) {
    const pubkey = link.dataset.pubkey;
    if (!pubkey) continue;

    if (isPetnameDisplayEnabled() && state.followPetnames && state.followPetnames.has(pubkey)) {
      const pet = state.followPetnames.get(pubkey);
      if (pet) {
        link.innerHTML = replaceBadgeEmoji(escapeHtml('\u200B📛' + pet));
        continue;
      }
    }

    const lowerPk = typeof pubkey === 'string' ? pubkey.toLowerCase() : '';
    const profile = state.profiles.get(pubkey) || (lowerPk ? state.profiles.get(lowerPk) : null);
    if (profile) {
      const displayNameVal = (profile.display_name || profile.name || '').trim();
      if (displayNameVal) {
        link.innerHTML = '@' + (renderDisplayNameHtml ? renderDisplayNameHtml(state, pubkey, displayNameVal) : escapeHtml(displayNameVal));
      }
      if (profile.fromCache && !profile.loading && Date.now() - (profile.lastAttempt || 0) > 5000) {
        try {
          const { loadProfile } = await import('../../features/profile/profile.js');
          Promise.resolve(loadProfile(state, pubkey)).catch(() => { });
        } catch (e) { }
      }
    } else {
      try {
        const { loadProfile } = await import('../../features/profile/profile.js');
        loadProfile(state, pubkey).then(() => {
          if (isPetnameDisplayEnabled() && state.followPetnames && state.followPetnames.has(pubkey)) {
            const pet = state.followPetnames.get(pubkey);
            if (pet) {
              link.innerHTML = replaceBadgeEmoji(escapeHtml('\u200B📛' + pet));
              return;
            }
          }
          const prof = state.profiles.get(pubkey) || (lowerPk ? state.profiles.get(lowerPk) : null);
          if (prof) {
            const displayNameVal = (prof.display_name || prof.name || '').trim();
            if (displayNameVal) {
              link.innerHTML = '@' + (renderDisplayNameHtml ? renderDisplayNameHtml(state, pubkey, displayNameVal) : escapeHtml(displayNameVal));
            }
          }
        });
      } catch (e) {
        console.warn('[UrlParser] npubリンクのプロフィール取得に失敗:', e);
      }
    }
  }
}

let _replyUpdateDebounceTimer = null;

export async function updateNostrNoteLinks(container, showEventModal, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager, recursionState = null) {
  if (!container) return;

  const ownerEventEl = container.closest ? container.closest('.event') : (container.querySelector ? container.querySelector('.event') : null);
  if (ownerEventEl) {
    const pk = ownerEventEl.dataset.pubkey || ownerEventEl.querySelector('.name[data-pubkey]')?.dataset?.pubkey;
    const content = ownerEventEl.querySelector('.content')?.textContent || '';
    if (pk) {
      const muteState = evaluateMuteState(state, pk, content, settings);
      if (muteState.isMuted) return;
    }
  }

  const globalState = window.__nostrState;
  if (!state) state = globalState;
  if (!state || !state.pool) return;
  if (!nip19) nip19 = getNip19();
  const depth = recursionState && typeof recursionState.depth === 'number' ? recursionState.depth : 0;
  const maxDepth = recursionState && typeof recursionState.maxDepth === 'number'
    ? recursionState.maxDepth
    : NOSTR_QUOTE_RECURSION_MAX_DEPTH;
  if (depth > maxDepth) return;

  const scheduleLiveUpdate = () => {
    if (_replyUpdateDebounceTimer) return;
    _replyUpdateDebounceTimer = setTimeout(async () => {
      _replyUpdateDebounceTimer = null;
      try {
        await updateReplyContexts(container.ownerDocument || document, state, nip19, settings, settingsManager, showEventModal, reactToEvent, replyToEvent, repostEvent);
      } catch (e) { }
    }, 150);
  };

  const rawQuoteElements = Array.from(container.querySelectorAll('.nostr-quote:not([data-prefetch-queued])'));
  if (container.matches && container.matches('.nostr-quote:not([data-prefetch-queued])')) {
    rawQuoteElements.push(container);
  }
  const rawReplyElements = Array.from(container.querySelectorAll('.reply-to-author[data-event-id]:not([data-prefetch-queued])'));
  if (container.matches && container.matches('.reply-to-author[data-event-id]:not([data-prefetch-queued])')) {
    rawReplyElements.push(container);
  }

  // 処理済みフラグを立てて二重クエリを防止
  const quoteElements = rawQuoteElements.filter(el => {
    if (el.dataset.prefetchQueued) return false;
    el.dataset.prefetchQueued = '1';
    return true;
  });
  const replyElements = rawReplyElements.filter(el => {
    if (el.dataset.prefetchQueued) return false;
    el.dataset.prefetchQueued = '1';
    return true;
  });

  if (quoteElements.length > 0 || replyElements.length > 0) {
    await prefetchQuotesForElements(state, [...quoteElements, ...replyElements], {
      onEvent: () => scheduleLiveUpdate()
    });
  }

  for (const quoteEl of quoteElements) {
    const eventId = quoteEl.dataset.eventId;
    const naddrKind = quoteEl.dataset.naddrKind;
    const ownerEventEl = quoteEl.closest && quoteEl.closest('.event[data-event-id]');
    const ownerEventId = ownerEventEl && ownerEventEl.dataset ? ownerEventEl.dataset.eventId : null;

    if (eventId && ownerEventId && ownerEventId === eventId) continue;

    if (!eventId && !naddrKind) continue;

    const resolved = await resolveAndRenderQuote(
      quoteEl, container, showEventModal, state, nip19,
      reactToEvent, replyToEvent, repostEvent, settings, settingsManager,
      depth, maxDepth
    );
    if (!resolved) {
      attachQuoteRetryHandler(
        quoteEl, container, showEventModal, state, nip19,
        reactToEvent, replyToEvent, repostEvent, settings, settingsManager,
        depth, maxDepth
      );
    }
  }

  await updateReplyContexts(container, state, nip19, settings, settingsManager, showEventModal, reactToEvent, replyToEvent, repostEvent);

  // 初回かつ未解決要素がある場合のみ単一のリトライタイマーを発行（1.5s後に1回だけ、タイマーの乱立・再帰を防止）
  if (depth === 0 && !container.dataset.autoRetryDone) {
    const hasUnresolved = (container.matches && container.matches('.reply-to[data-owner-event-id]')) ||
      container.querySelector('.reply-to[data-owner-event-id]');
    if (hasUnresolved) {
      container.dataset.autoRetryDone = '1';
      setTimeout(async () => {
        try {
          const stillUnresolved = (container.matches && container.matches('.reply-to[data-owner-event-id]')) ||
            container.querySelector('.reply-to[data-owner-event-id]');
          if (stillUnresolved) {
            await updateReplyContexts(container, state, nip19, settings, settingsManager, showEventModal, reactToEvent, replyToEvent, repostEvent);
          }
        } catch (e) { }
      }, 1800);
    }
  }
}

export async function updateReplyContexts(container, state, nip19, settings, settingsManager, showEventModal = null, reactToEvent = null, replyToEvent = null, repostEvent = null) {
  if (!container || !state) return;
  let replyContainers = Array.from(container.querySelectorAll('.reply-to[data-owner-event-id]'));
  if (container.matches && container.matches('.reply-to[data-owner-event-id]')) {
    replyContainers.push(container);
  }
  if (replyContainers.length === 0) return;

  try {
    const { renderReplyContext } = await import('../../ui/renderer.js');
    if (typeof renderReplyContext !== 'function') return;

    for (const replyEl of replyContainers) {
      try {
        const ownerEventId = replyEl.getAttribute('data-owner-event-id');
        const authorEl = replyEl.querySelector('.reply-to-author[data-event-id]');
        const refEventId = authorEl ? authorEl.getAttribute('data-event-id') : null;

        if (!ownerEventId || !refEventId) continue;

        const refEv = findEventById(state, refEventId);
        if (!refEv) continue;

        const ownerEv = findEventById(state, ownerEventId);
        if (!ownerEv) continue;

        const inEventModal = !!(replyEl.closest && replyEl.closest('#eventModal'));
        const newHtml = renderReplyContext(state, ownerEv, nip19, {
          ...(settings || {}),
          settingsManager,
          isModal: inEventModal,
          showTimelineMedia: true
        });

        if (!newHtml) continue;

        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = newHtml;
        const newReplyEl = tempDiv.firstElementChild;
        if (newReplyEl && replyEl.parentNode) {
          const ownerEventEl = replyEl.closest ? replyEl.closest('.event') : null;
          const isFolded = replyEl.classList.contains('d-none') || (ownerEventEl && (ownerEventEl.classList.contains('muted-event') || !!ownerEventEl.querySelector('.muted-fold-bar:not(.cw-fold-bar)')));
          if (isFolded) {
            newReplyEl.classList.add('d-none');
          }
          replaceElementPreservingAnchor(replyEl, newReplyEl, container);
          if (ownerEventEl) {
            try { updateEventMuteDom(ownerEventEl, state, settings); } catch (e) { }
          }
          try { updateNostrNpubLinks(newReplyEl); } catch (e) { }
          try { processHiddenTagChars(newReplyEl); } catch (e) { }
          try { fitCustomEmoji(newReplyEl, 18); } catch (e) { }
          try { bindEmbeddedCwHandlers(newReplyEl, settings, (bodyEl) => { try { fitCustomEmoji(bodyEl, 18); } catch (_e) { } }); } catch (e) { }

          // 差し替えられた要素にクリックハンドラをバインド
          try {
            const authorPkEls = newReplyEl.querySelectorAll('.reply-to-author[data-pubkey]:not([data-event-id])');
            authorPkEls.forEach(el => {
              el.style.cursor = 'pointer';
              el.onclick = function (e) {
                e.stopPropagation();
                const pk = el.getAttribute('data-pubkey');
                if (pk) {
                  invokeShowProfileModalProxy(pk);
                }
              };
            });

            const eventRefEls = newReplyEl.querySelectorAll('.reply-to-author[data-event-id], .reply-to-content[data-event-id]');
            eventRefEls.forEach(el => {
              el.style.cursor = 'pointer';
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
                const refId = el.getAttribute('data-event-id');
                const refRelayHint = el.getAttribute('data-relay-hint') || '';
                if (!refId) return;
                const referencedEvent = findEventById(state, refId);
                if (referencedEvent && typeof showEventModal === 'function') {
                  showEventModal(referencedEvent, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
                } else if (typeof showEventModal === 'function') {
                  import('../../core/relay.js').then(m => {
                    const hintRelays = refRelayHint ? [refRelayHint].filter(r => /^wss?:\/\//i.test(r)) : [];
                    const readRelays = m.getReadRelays(state.relays) || [];
                    const relays = [...new Set([...hintRelays, ...readRelays])];
                    if (state && state.pool && relays.length > 0) {
                      state.pool.get(relays, { ids: [refId] }).then(fetched => {
                        if (fetched) showEventModal(fetched, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
                      });
                    }
                  });
                }
              };
            });
          } catch (e) { }
        }
      } catch (e) { }
    }
  } catch (e) { }
}

export async function resolveAndRenderQuote(quoteEl, container, showEventModal, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager, depth, maxDepth) {
  const eventId = quoteEl.dataset.eventId;
  const naddrKind = quoteEl.dataset.naddrKind;

  try {
    const nip19local = getNip19();

    let event = null;
    if (eventId) {
      event = findEventById(state, eventId);
    }

    if (!event) {
      const relays = resolveQuoteRelays(quoteEl, state);
      if (relays.length > 0) {
        if (eventId) {
          event = await fetchQuoteEventById(state, relays, eventId);
        } else if (naddrKind) {
          const kind = parseInt(naddrKind, 10);
          const pubkey = quoteEl.dataset.naddrPubkey;
          const identifier = quoteEl.dataset.naddrIdentifier;
          if (!isNaN(kind) && pubkey && identifier !== undefined) {
            event = await fetchQuoteEventByNaddr(state, relays, kind, pubkey, identifier);
          }
        }
      }
    }

    if (event && (getSfxSongEventInfo(event) || getSfxPackEventInfo(event))) {
      const quoteHtml = getSfxSongEventInfo(event)
        ? await renderSfxSongQuote(state, event, nip19local, settings)
        : await renderSfxPackQuote(state, event, nip19local, settings, settingsManager);
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = quoteHtml;
      const quoteDiv = tempDiv.firstChild;
      if (quoteDiv) {
        replaceElementPreservingAnchor(quoteEl, quoteDiv, container);
        bindSfxSongCard(quoteDiv, event);
        bindSfxPackCard(quoteDiv, event, settingsManager);
        try { if (typeof fitCustomEmoji === 'function') fitCustomEmoji(quoteDiv, 18); } catch (e) { }
        try { bindEmbeddedCwHandlers(quoteDiv, settings, (bodyEl) => { try { fitCustomEmoji(bodyEl, 18); } catch (_e) { } }); } catch (e) { }
        const labelEl = quoteDiv.querySelector('.event-quote-label[data-pubkey]');
        if (labelEl) {
          labelEl.onclick = function (e) {
            e.preventDefault();
            e.stopPropagation();
            const pubkey = labelEl.getAttribute('data-pubkey');
            if (pubkey) invokeShowProfileModalProxy(pubkey);
          };
        }
        quoteDiv.onclick = function (e) {
          if (e.target.closest('.sfx-song-play') || e.target.closest('.sfx-song-fork-mode') || e.target.closest('.sfx-pack-sound') || e.target.closest('.sfx-pack-apply') || e.target.closest('.sfx-gallery-link') || e.target.closest('.event-quote-label') || e.target.closest('.cw-fold-bar')) return;
          e.stopPropagation();
          if (typeof showEventModal === 'function') {
            showEventModal(event, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
          }
        };
      }
      return true;
    } else if (event && event.kind !== 30023 && (event.kind === 1 || event.kind === 1111 || event.kind === 42 || event.kind === 20000 || (naddrKind && event.content))) {
      const quoteHtml = await renderEventQuote(state, event, nip19local, settings);
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = quoteHtml;
      const quoteDiv = tempDiv.firstChild;
      if (quoteDiv) {
        replaceElementPreservingAnchor(quoteEl, quoteDiv, container);
        try { updateNostrNpubLinks(quoteDiv); } catch (e) { }
        if (depth < maxDepth) {
          try {
            await updateNostrNoteLinks(
              quoteDiv,
              showEventModal,
              state,
              nip19,
              reactToEvent,
              replyToEvent,
              repostEvent,
              settings,
              settingsManager,
              { depth: depth + 1, maxDepth }
            );
          } catch (e) { }
        }
        try { if (typeof fitCustomEmoji === 'function') fitCustomEmoji(quoteDiv, 18); } catch (e) { }
        try { bindEmbeddedCwHandlers(quoteDiv, settings, (bodyEl) => { try { fitCustomEmoji(bodyEl, 18); } catch (_e) { } }); } catch (e) { }
        const labelEls = quoteDiv.querySelectorAll('.event-quote-label[data-pubkey]');
        labelEls.forEach(labelEl => {
          labelEl.onclick = function () {
            const pubkey = labelEl.getAttribute('data-pubkey');
            if (pubkey) {
              import('../../main.js').then(mod => {
                if (mod.showProfileModalProxy) mod.showProfileModalProxy(pubkey);
              });
            }
          };
        });
        const contentEl = quoteDiv.querySelector('.event-quote-content');
        if (contentEl && typeof showEventModal === 'function') {
          contentEl.onclick = function (e) {
            try {
              if (e.target.closest('.cw-fold-bar')) return;
              const btn = e.target.classList.contains('open-media') ? e.target : e.target.closest('.open-media');
              if (btn) {
                e.preventDefault();
                const url = btn.dataset.url;
                const type = btn.dataset.type || 'auto';
                if (url) {
                  showMediaViewer(url, type);
                }
                return false;
              }

              const link = e.target.classList.contains('media-link') ? e.target : e.target.closest('.media-link');
              if (link) {
                e.preventDefault();
                const url = link.dataset.url;
                const type = link.dataset.type || 'auto';
                if (url) showMediaViewer(url, type);
                return false;
              }
            } catch (err) { }
            e.stopPropagation();
            showEventModal(event, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
          };
        }
      }
      return true;
    } else if (event && (event.kind === 40 || event.kind === 41)) {
      const quoteHtml = await renderChannelQuote(state, event, nip19local);
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = quoteHtml;
      const quoteDiv = tempDiv.firstChild;
      if (quoteDiv) {
        replaceElementPreservingAnchor(quoteEl, quoteDiv, container);

        const rootId = (event.kind === 41)
          ? (event.tags.find(t => Array.isArray(t) && t[0] === 'e')?.[1] || event.id)
          : event.id;

        const openBtn = quoteDiv.querySelector('.channel-quote-open-btn');
        if (openBtn) {
          openBtn.onclick = function (e) {
            e.preventDefault();
            e.stopPropagation();
            import('../../features/channel/channel-ui.js').then(mod => {
              if (mod && typeof mod.openChannelFromExternal === 'function') {
                mod.openChannelFromExternal(rootId, state);
              }
            });
          };
        }
        quoteDiv.onclick = function (e) {
          if (e.target.closest('.channel-quote-open-btn')) return;
          e.stopPropagation();
          if (typeof showEventModal === 'function') {
            showEventModal(event, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
          }
        };
      }
      return true;
    } else if (event && event.kind === 30030) {
      const quoteHtml = await renderEmojiPackQuote(state, event, nip19local);
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = quoteHtml;
      const quoteDiv = tempDiv.firstChild;
      if (quoteDiv) {
        replaceElementPreservingAnchor(quoteEl, quoteDiv, container);

        quoteDiv.onclick = function (e) {
          e.stopPropagation();
          if (typeof showEventModal === 'function') {
            showEventModal(event, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
          }
        };
      }
      return true;
    } else if (event && event.kind === 30023) {
      const quoteHtml = await renderArticleQuote(state, event, nip19local, settings);
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = quoteHtml;
      const quoteDiv = tempDiv.firstChild;
      if (quoteDiv) {
        replaceElementPreservingAnchor(quoteEl, quoteDiv, container);

        try {
          if (typeof fitCustomEmoji === 'function') fitCustomEmoji(quoteDiv, 24);
        } catch (e) { }
        try { bindEmbeddedCwHandlers(quoteDiv, settings, (bodyEl) => { try { fitCustomEmoji(bodyEl, 24); } catch (_e) { } }); } catch (e) { }

        quoteDiv.onclick = function (e) {
          if (e.target.closest('a') || e.target.closest('.cw-fold-bar')) {
            return;
          }
          e.stopPropagation();
          if (typeof showEventModal === 'function') {
            showEventModal(event, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
          }
        };
      }
      return true;
    } else if (event && (event.kind === 6 || event.kind === 7 || event.kind === 16)) {
      const { renderReplyContext, bindYoReplyButtonHandlers } = await import('../../ui/renderer.js');
      const referenceHtml = (typeof renderReplyContext === 'function')
        ? renderReplyContext(state, event, nip19local, { ...(settings || {}), isModal: false, showTimelineMedia: false, settingsManager })
        : '';
      if (referenceHtml) {
        const tempDiv = document.createElement('div');
        tempDiv.innerHTML = referenceHtml;
        const referenceDiv = tempDiv.firstChild;
        if (referenceDiv) {
          const { showEventModal: showEventModalLocal } = await import('../../ui/modals/event-modal.js');
          const authorPkEls = referenceDiv.querySelectorAll('.reply-to-author[data-pubkey]:not([data-event-id])');
          authorPkEls.forEach((el) => {
            const pk = el.getAttribute('data-pubkey');
            if (!pk) return;
            el.style.cursor = 'pointer';
            el.onclick = function (e) {
              try {
                e.preventDefault();
                e.stopPropagation();
              } catch (_) { }
              invokeShowProfileModalProxy(pk);
            };
          });
          const clickableRefs = referenceDiv.querySelectorAll('.reply-to-author[data-event-id], .reply-to-content[data-event-id]');
          clickableRefs.forEach((el) => {
            const refEventId = el.getAttribute('data-event-id');
            if (!refEventId) return;
            const referencedEvent = findEventById(state, refEventId);
            if (!referencedEvent) return;
            el.style.cursor = 'pointer';
            el.onclick = function (e) {
              try {
                if (e.target.closest('.cw-fold-bar')) return;
                e.preventDefault();
                e.stopPropagation();
              } catch (_) { }
              showEventModalLocal(referencedEvent, state, nip19local, reactToEvent, replyToEvent, repostEvent, settings, settingsManager);
            };
          });

          replaceElementPreservingAnchor(quoteEl, referenceDiv, container);
          try { if (typeof bindYoReplyButtonHandlers === 'function') bindYoReplyButtonHandlers(referenceDiv, state, event); } catch (e) { }
          try { updateNostrNpubLinks(referenceDiv); } catch (e) { }
          try { bindEmbeddedCwHandlers(referenceDiv, settings, (bodyEl) => { try { fitCustomEmoji(bodyEl, 18); } catch (_e) { } }); } catch (e) { }
          if (depth < maxDepth) {
            try {
              await updateNostrNoteLinks(
                referenceDiv,
                showEventModal,
                state,
                nip19,
                reactToEvent,
                replyToEvent,
                repostEvent,
                settings,
                settingsManager,
                { depth: depth + 1, maxDepth }
              );
            } catch (e) { }
          }
        }
      } else {
        const { showJsonModal } = await import('../../ui/modals/json-modal.js');
        const link = document.createElement('a');
        link.href = '#';
        link.className = 'nostr-link nostr-event-json';
        link.textContent = `[kind ${event.kind} event]`;
        link.style.cssText = 'color: var(--kind); text-decoration: none; border-bottom: 1px solid transparent; font-size: 0.9em;';
        link.onclick = function (e) {
          e.preventDefault();
          showJsonModal(event);
          return false;
        };
        quoteEl.parentNode.replaceChild(link, quoteEl);
      }
      return true;
    } else if (event) {
      const { showJsonModal } = await import('../../ui/modals/json-modal.js');
      const link = document.createElement('a');
      link.href = '#';
      link.className = 'nostr-link nostr-event-json';
      link.textContent = `[kind ${event.kind} event]`;
      link.style.cssText = 'color: var(--kind); text-decoration: none; border-bottom: 1px solid transparent; font-size: 0.9em;';
      link.onclick = function (e) {
        e.preventDefault();
        showJsonModal(event);
        return false;
      };
      quoteEl.parentNode.replaceChild(link, quoteEl);
      return true;
    }

    return false;
  } catch (e) {
    console.warn('[UrlParser] 引用イベント取得に失敗:', e);
    return false;
  }
}

export function attachQuoteRetryHandler(quoteEl, container, showEventModal, state, nip19, reactToEvent, replyToEvent, repostEvent, settings, settingsManager, depth, maxDepth) {
  if (!quoteEl || quoteEl.dataset.retryHandlerInstalled === '1') return;
  quoteEl.dataset.retryHandlerInstalled = '1';
  quoteEl.classList.add('nostr-quote-clickable');
  quoteEl.setAttribute('role', 'button');
  quoteEl.tabIndex = 0;

  const placeholderText = quoteEl.textContent;

  const handleActivate = async (e) => {
    try { e.stopPropagation(); } catch (_) { }
    if (quoteEl.dataset.retryLoading === '1') return;
    if (!quoteEl.isConnected) return;
    quoteEl.dataset.retryLoading = '1';
    quoteEl.textContent = t('quote.loading', '取得中...');
    let resolved;
    try {
      resolved = await resolveAndRenderQuote(
        quoteEl, container, showEventModal, state, nip19,
        reactToEvent, replyToEvent, repostEvent, settings, settingsManager,
        depth, maxDepth
      );
    } catch (err) { resolved = false; }
    if (!resolved && quoteEl.isConnected) {
      quoteEl.textContent = placeholderText;
      delete quoteEl.dataset.retryLoading;
    }
  };

  quoteEl.addEventListener('click', handleActivate);
  quoteEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
      e.preventDefault();
      handleActivate(e);
    }
  });
}

/**
 * kind:40 / kind:41 チャンネルの引用カードを描画
 */
export async function renderChannelQuote(state, event, nip19) {
  let fields = null;
  try {
    fields = JSON.parse(event.content);
  } catch (_) { }

  const rootId = (event.kind === 41)
    ? (event.tags.find(t => Array.isArray(t) && t[0] === 'e')?.[1] || event.id)
    : event.id;

  const rawName = (fields && (fields.name || fields.title || fields.label)) || '';
  const name = rawName ? String(rawName).trim() : (t('channel.unknown') || 'チャンネル');
  const about = (fields && fields.about) ? String(fields.about).trim() : '';
  const rawPic = (fields && fields.picture) ? String(fields.picture).trim() : '';
  const picture = rawPic ? sanitizeUrlCandidate(rawPic) : '';

  const picHtml = picture
    ? `<img src="${escapeHtml(picture)}" class="channel-quote-picture" alt="" loading="lazy" />`
    : `<div class="channel-quote-picture-placeholder">${renderIconHtml('reply', { className: 'icon' })}</div>`;

  const { displayName, npubShort, renderDisplayNameHtml } = await import('../../features/profile/profile.js');
  let author = displayName(state, event.pubkey, nip19);
  if (!author || (typeof author === 'string' && /^[0-9a-f]{64}$/i.test(author))) {
    author = npubShort(event.pubkey, nip19);
  }

  const baseLabel = replaceBadgeEmoji(t('channel.quote_label') || 'チャンネル');
  const labelText = author ? `${baseLabel} <small class="muted">by ${renderDisplayNameHtml(state, event.pubkey, author)}</small>` : baseLabel;
  const openBtnText = escapeHtml(t('channel.open_btn') || 'チャンネルを開く');
  const aboutHtml = about ? linkifyText(about, event.tags || [], { inlineMedia: false }) : '';

  return '<div class="event-quote channel-quote" data-channel-id="' + escapeHtml(rootId) + '" data-event-id="' + escapeHtml(event.id || '') + '">' +
    '<div class="event-quote-header">' +
    '<span class="reply-marker">' + renderIconHtml('reply', { className: 'icon' }) + '</span>' +
    '<span class="event-quote-label" data-pubkey="' + escapeHtml(event.pubkey || '') + '">' + labelText + '</span>' +
    '</div>' +
    '<div class="channel-quote-body">' +
    picHtml +
    '<div class="channel-quote-info">' +
    '<div class="channel-quote-title">' + replaceBadgeEmoji(escapeHtml(name)) + '</div>' +
    (about ? '<div class="channel-quote-about">' + replaceBadgeEmoji(aboutHtml) + '</div>' : '') +
    '</div>' +
    '<button type="button" class="channel-quote-open-btn secondary" data-channel-id="' + escapeHtml(rootId) + '">' + openBtnText + '</button>' +
    '</div>' +
    '</div>';
}

/**
 * kind:30030 カスタム絵文字パックの引用カードを描画
 */
export async function renderEmojiPackQuote(state, event, nip19) {
  const { displayName, npubShort, renderDisplayNameHtml } = await import('../../features/profile/profile.js');
  let author = displayName(state, event.pubkey, nip19);
  if (!author || (typeof author === 'string' && /^[0-9a-f]{64}$/i.test(author))) {
    author = npubShort(event.pubkey, nip19);
  }

  const titleTag = Array.isArray(event.tags) ? event.tags.find(t => Array.isArray(t) && t[0] === 'title') : null;
  const dTag = Array.isArray(event.tags) ? event.tags.find(t => Array.isArray(t) && t[0] === 'd') : null;
  const rawTitle = (titleTag && titleTag[1]) || (dTag && dTag[1]) || '';
  const title = rawTitle ? String(rawTitle).trim() : (t('emoji.pack_quote_label') || '絵文字パック');

  const descTag = Array.isArray(event.tags) ? event.tags.find(t => Array.isArray(t) && t[0] === 'description') : null;
  const desc = (descTag && descTag[1]) ? String(descTag[1]).trim() : (event.content ? String(event.content).trim() : '');

  const emojiTags = (Array.isArray(event.tags) ? event.tags : []).filter(t => Array.isArray(t) && t[0] === 'emoji' && t[1] && t[2]);
  const maxDisplay = 16;
  const displayEmojis = emojiTags.slice(0, maxDisplay);
  const remainingCount = emojiTags.length - maxDisplay;

  let gridHtml = '';
  if (emojiTags.length > 0) {
    const items = displayEmojis.map(t => {
      const shortcode = String(t[1]);
      const rawUrl = String(t[2]);
      const url = sanitizeUrlCandidate(rawUrl);
      if (!url) return '';
      return `<div class="emoji-pack-item" title=":${escapeHtml(shortcode)}:"><img src="${escapeHtml(url)}" alt=":${escapeHtml(shortcode)}:" loading="lazy" /></div>`;
    }).join('');
    const moreHtml = remainingCount > 0 ? `<div class="emoji-pack-more muted">+${remainingCount}</div>` : '';
    gridHtml = `<div class="emoji-pack-grid">${items}${moreHtml}</div>`;
  }

  const labelText = replaceBadgeEmoji(escapeHtml(title)) + ' <small class="muted">by ' + renderDisplayNameHtml(state, event.pubkey, author) + '</small>';

  return '<div class="event-quote emoji-pack-quote" data-event-id="' + escapeHtml(event.id || '') + '">' +
    '<div class="event-quote-header">' +
    '<span class="reply-marker">' + renderIconHtml('palette', { className: 'icon' }) + '</span>' +
    '<span class="event-quote-label" data-pubkey="' + escapeHtml(event.pubkey || '') + '">' + labelText + '</span>' +
    '</div>' +
    '<div class="emoji-pack-body">' +
    (desc ? '<div class="emoji-pack-desc">' + escapeHtml(desc) + '</div>' : '') +
    gridHtml +
    '</div>' +
    '</div>';
}

/**
 * kind:30023 記事のミニMarkdownプレビューHTMLを同期的に生成
 * 引用カードや返信・リアクション先プレビューで共通利用
 *
 * @param {Object} event
 * @param {Object} [options]
 * @param {boolean} [options.inlineMedia=true]
 * @param {number} [options.maxChars=1500]
 * @returns {string}
 */
export function renderArticlePreviewHtml(event, options = {}) {
  if (!event) return '';
  const inlineMedia = options && options.inlineMedia === false ? false : true;

  const titleTag = Array.isArray(event.tags) ? event.tags.find(t => Array.isArray(t) && t[0] === 'title' && t[1]) : null;
  let title = (titleTag && titleTag[1]) ? String(titleTag[1]).trim() : '';
  if (!title) {
    const firstLine = (event.content || '').split('\n').find(l => l.trim().length > 0) || '';
    const headingMatch = firstLine.match(/^#+\s*(.+)/);
    title = (headingMatch && headingMatch[1]) ? headingMatch[1].trim() : (t('article.untitled') || '無題の記事');
  }

  const summaryTag = Array.isArray(event.tags) ? event.tags.find(t => Array.isArray(t) && t[0] === 'summary' && t[1]) : null;
  const summary = (summaryTag && summaryTag[1]) ? String(summaryTag[1]).trim() : '';

  const imageTag = Array.isArray(event.tags) ? event.tags.find(t => Array.isArray(t) && t[0] === 'image' && t[1]) : null;
  const rawImage = (imageTag && imageTag[1]) ? String(imageTag[1]).trim() : '';
  const image = rawImage ? sanitizeUrlCandidate(rawImage) : '';

  // メディア非表示設定時はサムネイル画像を表示しない
  const imageHtml = (inlineMedia && image)
    ? `<img src="${escapeHtml(image)}" class="article-quote-image" alt="" loading="lazy" />`
    : '';

  const contentToRender = event.content || '';
  const bodyHtml = contentToRender
    ? renderArticleMarkdownPreviewSync(contentToRender, event.tags || [], {
        inlineMedia,
        maxChars: typeof options.maxChars === 'number' ? options.maxChars : 1500
      })
    : '';

  const readMoreText = escapeHtml(t('see_detail'));
  const previewHtml = bodyHtml
    ? '<div class="article-quote-preview">' +
      '<div class="article-quote-markdown">' + bodyHtml + '</div>' +
      '<div class="article-quote-fade">' +
      '<button type="button" class="read-more-btn secondary article-quote-read-more">' + readMoreText + '</button>' +
      '</div>' +
      '</div>'
    : '';

  return '<div class="article-quote-inner">' +
    '<div class="article-quote-body">' +
    imageHtml +
    '<div class="article-quote-info">' +
    '<div class="article-quote-title">' + replaceBadgeEmoji(escapeHtml(title)) + '</div>' +
    (summary ? '<div class="article-quote-summary">' + replaceBadgeEmoji(escapeHtml(summary)) + '</div>' : '') +
    '</div>' +
    '</div>' +
    previewHtml +
    '</div>';
}

/**
 * kind:30023 長文記事（NIP-23）の引用カードを描画
 *
 * @param {Object} state
 * @param {Object} event
 * @param {Object} nip19
 * @param {Object} [settings]
 * @returns {Promise<string>}
 */
export async function renderArticleQuote(state, event, nip19, settings) {
  const { displayName, npubShort, renderDisplayNameHtml } = await import('../../features/profile/profile.js');
  let author = displayName(state, event.pubkey, nip19);
  if (!author || (typeof author === 'string' && /^[0-9a-f]{64}$/i.test(author))) {
    author = npubShort(event.pubkey, nip19);
  }

  const baseLabel = replaceBadgeEmoji(t('article.quote_label') || '記事');
  const labelText = author ? `${baseLabel} <small class="muted">by ${renderDisplayNameHtml(state, event.pubkey, author)}</small>` : baseLabel;

  // settings で showTimelineMedia が明示的に false の場合のみ非表示（未指定・未設定時は許可）
  const inlineMedia = settings && settings.showTimelineMedia === false ? false : true;
  const innerHtml = wrapWithEmbeddedCwHtml(event, renderArticlePreviewHtml(event, { inlineMedia }), settings);

  return '<div class="event-quote article-quote" data-event-id="' + escapeHtml(event.id || '') + '">' +
    '<div class="event-quote-header">' +
    '<span class="reply-marker">' + renderIconHtml('note', { className: 'icon' }) + '</span>' +
    '<span class="event-quote-label" data-pubkey="' + escapeHtml(event.pubkey || '') + '">' + labelText + '</span>' +
    '</div>' +
    innerHtml +
    '</div>';
}

/**
 * kind:30078 の sfx-song 曲カードを描画
 */
export async function renderSfxSongQuote(state, event, nip19, settings) {
  const { displayName, npubShort, renderDisplayNameHtml } = await import('../../features/profile/profile.js');
  let author = displayName(state, event.pubkey, nip19);
  if (!author || (typeof author === 'string' && /^[0-9a-f]{64}$/i.test(author))) {
    author = npubShort(event.pubkey, nip19);
  }

  const songInfo = getSfxSongEventInfo(event);
  const galleryLinkHtml = (songInfo && songInfo.song && !songInfo.withdrawn)
    ? renderSfxGalleryLinkHtml(event, { info: songInfo, title: songInfo.title })
    : '';
  const baseLabel = 'sfx-song';
  const labelText = author ? `${baseLabel} <small class="muted">by ${renderDisplayNameHtml(state, event.pubkey, author)}</small>` : baseLabel;
  const innerHtml = wrapWithEmbeddedCwHtml(event, renderSfxSongBodyHtml(event), settings);

  return '<div class="event-quote sfx-song-quote" data-event-id="' + escapeHtml(event.id || '') + '">' +
    '<div class="event-quote-header">' +
    '<span class="reply-marker" aria-hidden="true">🎵</span>' +
    '<span class="event-quote-label" data-pubkey="' + escapeHtml(event.pubkey || '') + '">' + labelText + '</span>' +
    galleryLinkHtml +
    '</div>' +
    innerHtml +
    '</div>';
}

/**
 * kind:30078 の sfx-pack 効果音パックカードを描画
 */
export async function renderSfxPackQuote(state, event, nip19, settings, settingsManager) {
  const { displayName, npubShort, renderDisplayNameHtml } = await import('../../features/profile/profile.js');
  let author = displayName(state, event.pubkey, nip19);
  if (!author || (typeof author === 'string' && /^[0-9a-f]{64}$/i.test(author))) {
    author = npubShort(event.pubkey, nip19);
  }

  const packInfo = getSfxPackEventInfo(event);
  const galleryLinkHtml = (packInfo && packInfo.pack && !packInfo.withdrawn)
    ? renderSfxGalleryLinkHtml(event, { info: packInfo, title: packInfo.title })
    : '';
  const baseLabel = 'sfx-pack';
  const labelText = author ? `${baseLabel} <small class="muted">by ${renderDisplayNameHtml(state, event.pubkey, author)}</small>` : baseLabel;
  const innerHtml = wrapWithEmbeddedCwHtml(
    event,
    renderSfxPackBodyHtml(event, { settingsManager }),
    settings
  );

  return '<div class="event-quote sfx-pack-quote" data-event-id="' + escapeHtml(event.id || '') + '">' +
    '<div class="event-quote-header">' +
    '<span class="reply-marker" aria-hidden="true">🎧</span>' +
    '<span class="event-quote-label" data-pubkey="' + escapeHtml(event.pubkey || '') + '">' + labelText + '</span>' +
    galleryLinkHtml +
    '</div>' +
    innerHtml +
    '</div>';
}

export async function renderEventQuote(state, event, nip19, _settings = {}) {
  const { displayName, npubShort, renderDisplayNameHtml } = await import('../../features/profile/profile.js');
  let author;
  if (event && event.kind === 20000) {
    const pk = event.pubkey || '';
    const hash = (pk && pk.length >= 4) ? '#' + pk.slice(-4) : '';
    const nTag = Array.isArray(event.tags) ? event.tags.find(t => t && t[0] === 'n') : null;
    const nName = (nTag && nTag[1]) ? String(nTag[1]).trim() : '';
    author = nName || hash;
  } else {
    author = displayName(state, event.pubkey, nip19);
    if (!author || (typeof author === 'string' && /^[0-9a-f]{64}$/i.test(author))) {
      author = npubShort(event.pubkey, nip19);
    }
  }
  const content = event.content || '';
  let quoteContentHtml;
  let previewMaxLength = MAX_PREVIEW_LENGTH;
  try {
    const sm = (typeof window !== 'undefined' && window.settingsManager) ? window.settingsManager : null;
    if (sm && typeof sm.get === 'function') {
      const v = sm.get('previewMaxLength');
      if (v && !isNaN(v)) previewMaxLength = parseInt(v, 10);
    }
  } catch {}
  if (getEffectiveTextLength(content) > previewMaxLength || content.split('\n').length > MAX_PREVIEW_LINES) {
    const previewText = getPreviewWithFullLinksAndEmojis(content, previewMaxLength, MAX_PREVIEW_LINES);
    quoteContentHtml = `<span class="reply-preview-text">${linkifyText(previewText, event.tags || [], { inlineMedia: false })}</span>`;
    if (previewText.length < content.length) {
      quoteContentHtml += `<button type="button" class="read-more-btn secondary quote-read-more">${t('see_detail')}</button>`;
    }
  } else {
    quoteContentHtml = `<span class="reply-preview-text">${linkifyText(content, event.tags || [], { inlineMedia: false })}</span>`;
  }
  quoteContentHtml = wrapWithEmbeddedCwHtml(event, quoteContentHtml, _settings);
  const quotedLabel = replaceBadgeEmoji(t('quote.label', { author: (event && event.kind === 20000) ? escapeHtml(author) : renderDisplayNameHtml(state, event.pubkey, author) }));
  return '<div class="event-quote">' +
    '<div class="event-quote-header">' +
    '<span class="reply-marker"><img src="icon/note.png" alt="' + escapeHtml(t('quote.icon_alt') || '引用') + '" class="icon"/></span>' +
    '<span class="event-quote-label" data-pubkey="' + event.pubkey + '">' + quotedLabel + '</span>' +
    '</div>' +
    `<div class="event-quote-content" data-event-id="${event.id || ''}">${quoteContentHtml}</div>` +
    '</div>';
}

export function fitCustomEmoji(container, shortSidePx = 28) {
  if (!container) return;
  try {
    const effectiveShort = Math.max(1, Math.round(shortSidePx || 0));
    const inlineEnlargeFactor = 1.0;
    const inlineShort = Math.max(1, Math.round(effectiveShort * inlineEnlargeFactor));

    // 名前内のカスタム絵文字（profile-inline-emoji）は CSS で文字サイズに
    // 合わせてインライン配置するもの。ここで display:block 等を付けると
    // 投稿者名の後ろの絵文字が改行して次の行に落ちるため対象外にする
    const imgs = container.querySelectorAll('img.custom-emoji:not(.profile-inline-emoji)');
    imgs.forEach(img => {
      try {
        const wrap = img.closest('.emoji-wrap');
        const applySizing = () => {
          try {
            const inlineGroup = img.closest('.emoji-inline-group');
            const emojiLineAncestor = img.closest('.emoji-line');
            const isReaction = img.closest('.reply-marker') || img.closest('.btn-react') || img.closest('.event-actions-react');
            if (isReaction) {
              img.style.height = 'auto';
              img.style.maxHeight = '18px';
              img.style.width = 'auto';
              img.style.maxWidth = '100%';
              img.style.display = 'inline-block';
              img.style.verticalAlign = '-0.15em';
              img.style.margin = '0';
              img.style.padding = '0';
              img.style.lineHeight = '1';
            } else if (inlineGroup) {
              const targetShort = inlineShort;
              img.style.height = 'auto';
              img.style.maxHeight = targetShort + 'px';
              img.style.width = 'auto';
              img.style.maxWidth = '100%';
              img.style.display = 'inline-block';
              img.style.verticalAlign = 'middle';
              img.style.margin = '0';
              img.style.padding = '0';
              img.style.lineHeight = '1';
              if (wrap) {
                wrap.style.height = '';
                wrap.style.maxWidth = '100%';
                wrap.style.display = 'inline-block';
                wrap.style.margin = '0';
                wrap.style.padding = '0';
                wrap.style.lineHeight = '1';
                wrap.style.verticalAlign = 'middle';
              }
            } else if (emojiLineAncestor) {
              const nw = img.naturalWidth || img.width || 0;
              const nh = img.naturalHeight || img.height || 0;
              if (!nw || !nh) {
                img.style.height = 'auto';
                img.style.maxHeight = effectiveShort + 'px';
                img.style.width = 'auto';
              } else if (nw <= nh) {
                img.style.width = effectiveShort + 'px';
                img.style.height = 'auto';
                img.style.maxHeight = '';
              } else {
                img.style.height = 'auto';
                img.style.maxHeight = effectiveShort + 'px';
                img.style.width = 'auto';
              }
              img.style.display = 'block';
              img.style.margin = '0';
              img.style.padding = '0';
              img.style.lineHeight = '1';
              img.style.objectFit = 'contain';
              img.style.maxWidth = '100%';
              if (wrap) {
                wrap.style.height = '';
                wrap.style.maxWidth = '100%';
                wrap.style.display = 'inline-block';
                wrap.style.margin = '0';
                wrap.style.padding = '0';
                wrap.style.lineHeight = '0';
                wrap.style.verticalAlign = 'top';
              }
            } else {
              const maxEmH = 3.6;
              const nw = img.naturalWidth || img.width || 0;
              const nh = img.naturalHeight || img.height || 0;
              if (!nw || !nh) {
                img.style.height = 'auto';
                img.style.maxHeight = (effectiveShort * 1.0) + 'px';
                img.style.width = 'auto';
              } else if (nw <= nh) {
                img.style.width = effectiveShort + 'px';
                img.style.height = 'auto';
                img.style.maxHeight = maxEmH + 'em';
              } else {
                img.style.height = 'auto';
                img.style.maxHeight = effectiveShort + 'px';
                img.style.width = 'auto';
              }
              img.style.display = 'block';
              img.style.objectFit = 'contain';
              img.style.maxWidth = '100%';
              if (wrap) {
                wrap.style.height = '';
                wrap.style.maxWidth = '100%';
                wrap.style.display = 'inline-block';
                wrap.style.lineHeight = '0';
                wrap.style.verticalAlign = 'top';
              }
            }
          } catch (e) { }
          try { followUpTimelineAnchor(container); } catch (e) { }
        };

        if (img.complete && (img.naturalWidth || img.naturalHeight)) {
          applySizing();
        } else {
          img.addEventListener('load', applySizing, { once: true });
          setTimeout(applySizing, 300);
        }
      } catch (e) { }
    });
  } catch (e) { }
}
