import { getZapReceiptAmountSats, getZapReceiptSenderPubkey, getZapReceiptRecipientPubkey, isOutgoingZapReceiptFor } from '../../features/zap/zap.js';
import { findEventById } from '../../core/state.js';
import { displayName, npubShort, renderDisplayNameHtml, isPetnameDisplayEnabled } from '../../features/profile/profile.js';
import { escapeHtml, replaceBadgeEmoji, renderIconHtml, showToast } from '../../utils/utils.js';
import { linkifyText, getEffectiveTextLength, getPreviewWithFullLinksAndEmojis, getNip19 } from '../../utils/url-parser.js';
import { t } from '../../utils/i18n.js';
import { MAX_PREVIEW_LINES } from '../../config/constants.js';
import { pickETagWithHint, pickReplyTargetPubkey, resolvePreviewMaxLength, wrapWithEmbeddedCwHtml } from './render-helpers.js';
import { formatReaction } from './reaction-renderer.js';
import { renderArticlePreviewHtml } from '../../utils/content/dom-utils.js';
import { sanitizeUrlCandidate } from '../../utils/sanitize-url.js';
import { isReadOnlyAccount } from '../../core/account-manager.js';
import { parseNostrYoEvent, canReplyNostrYo } from '../../utils/helpers/nostr-yo.js';
import { getSfxSongEventInfo } from '../../utils/sfx-song.js';
import { getSfxPackEventInfo } from '../../utils/sfx-pack-card.js';

function getZapRequestComment(ev) {
  try {
    const descTag = (ev.tags || []).find((t) => Array.isArray(t) && t[0] === 'description' && t[1]);
    if (descTag) {
      const zapReq = JSON.parse(descTag[1]);
      if (zapReq && zapReq.content) return String(zapReq.content);
    }
  } catch (_e) {}
  return (ev && ev.content) ? String(ev.content) : '';
}

export function renderZapReceiptAuthorLinkHtml(state, pubkey, nip19) {
  if (!pubkey) return '';
  const effectiveNip19 = nip19 || getNip19();
  let npub = '';
  try {
    if (effectiveNip19 && typeof effectiveNip19.npubEncode === 'function' && /^[0-9a-f]{64}$/i.test(pubkey)) {
      npub = effectiveNip19.npubEncode(pubkey);
    }
  } catch (_e) {}

  const uri = npub ? `nostr:${npub}` : `nostr:${pubkey}`;
  const href = npub ? `#npub:${npub}` : `#npub:${pubkey}`;
  const title = npub || pubkey;

  // petname 優先で表示名を解決
  let initialLabel = '';
  let isPetname = false;
  try {
    if (isPetnameDisplayEnabled() && state && state.followPetnames && state.followPetnames.has(pubkey)) {
      const pet = state.followPetnames.get(pubkey);
      if (pet) {
        initialLabel = '\u200B📛' + pet;
        isPetname = true;
      }
    }
  } catch (_e) {}

  if (!initialLabel && state && state.profiles) {
    const prof = state.profiles.get(pubkey);
    if (prof) {
      const name = (prof.display_name || prof.name || '').trim();
      if (name) {
        initialLabel = '@' + name;
      }
    }
  }

  if (!initialLabel) {
    initialLabel = npub ? `@${npub.substring(0, 12)}...` : `@${pubkey.substring(0, 8)}...`;
  }

  const labelHtml = isPetname
    ? replaceBadgeEmoji(escapeHtml(initialLabel))
    : (initialLabel.startsWith('@')
      ? '@' + renderDisplayNameHtml(state, pubkey, initialLabel.slice(1))
      : renderDisplayNameHtml(state, pubkey, initialLabel));

  return '<a href="' + escapeHtml(href) + '" class="nostr-link nostr-npub name" data-uri="' +
    escapeHtml(uri) + '" data-pubkey="' + escapeHtml(pubkey) +
    '" title="' + escapeHtml(title) + '">' +
    labelHtml + '</a>';
}

function formatZapComment(comment) {
  if (!comment || !comment.trim()) return '';
  const lines = comment.split(/\r\n|\r|\n/);
  return lines.map((line) => (line.trim() === '' ? '💬' : `💬 ${line}`)).join('\n');
}

export function formatZapReceiptLabel(state, ev, nip19) {
  const myPubkey = (typeof window !== 'undefined' && window.localStorage) ? window.localStorage.getItem('pubkey') : '';
  const isOutgoing = !!(myPubkey && isOutgoingZapReceiptFor(ev, myPubkey));
  const senderPubkey = getZapReceiptSenderPubkey(ev) || (ev && ev.pubkey) || '';
  const recipientPubkey = getZapReceiptRecipientPubkey(ev);
  const targetPubkey = isOutgoing ? recipientPubkey : senderPubkey;
  const direction = isOutgoing ? 'to' : 'from';

  const sats = getZapReceiptAmountSats(ev);
  const amountStr = sats > 0 ? (sats === 1 ? '1sat' : `${sats}sats`) : 'Zap';

  const effectiveNip19 = nip19 || getNip19();
  let npub = '';
  try {
    if (effectiveNip19 && typeof effectiveNip19.npubEncode === 'function' && targetPubkey && /^[0-9a-f]{64}$/i.test(targetPubkey)) {
      npub = effectiveNip19.npubEncode(targetPubkey);
    }
  } catch (_e) {}
  const mention = npub ? `nostr:${npub}` : (targetPubkey ? `nostr:${targetPubkey}` : '');

  const header = mention ? `⚡ ${amountStr} ${direction} ${mention}` : `⚡ ${amountStr} ${direction}`;
  const rawComment = getZapRequestComment(ev);
  const formattedComment = formatZapComment(rawComment);
  const fullLabel = formattedComment ? `${header}\n${formattedComment}` : header;

  return {
    senderPubkey,
    recipientPubkey,
    targetPubkey,
    direction,
    sats,
    header,
    comment: formattedComment,
    rawComment,
    label: fullLabel
  };
}

function renderZapReceiptBannerHtml(state, ev, nip19, extraAttrs, extraInner) {
  const { senderPubkey, targetPubkey, direction, sats, comment } = formatZapReceiptLabel(state, ev, nip19);
  const attrs = extraAttrs ? extraAttrs : '';
  const extra = extraInner || '';

  const amountStr = sats > 0 ? (sats === 1 ? '1sat' : `${sats}sats`) : 'Zap';
  const prefixText = `${amountStr} ${direction} `;
  const authorLinkHtml = renderZapReceiptAuthorLinkHtml(state, targetPubkey || senderPubkey, nip19);

  const commentHtml = comment ? linkifyText(comment, ev && ev.tags ? ev.tags : [], { inlineMedia: false }) : '';

  let html = '<div class="reply-to zap"' + attrs + '>';
  html += '<div class="zap-header">';
  html += '<span class="zap-header-prefix">' + renderIconHtml('zap', { alt: '⚡', className: 'icon icon-sm icon-inline' }) + escapeHtml(prefixText) + '</span>';
  html += authorLinkHtml;
  html += '</div>';

  if (commentHtml) {
    html += '<div class="zap-comment">' + replaceBadgeEmoji(commentHtml) + '</div>';
  }

  html += extra;
  html += '</div>';
  return html;
}

// 引用・返信・リアクションの本文プレビューとしてそのまま描画可能なテキスト系 kind
const TEXT_CONTENT_KINDS = new Set([
  1, 11, 12, 20, 21, 22, 42, 1111, 1311, 1984, 9802, 20000, 30024, 30315
]);

function hasKind0Tag(ev) {
  return !!(ev && Array.isArray(ev.tags) && ev.tags.some(
    (tag) => Array.isArray(tag) && (tag[0] === 'k' || tag[0] === 'K') && String(tag[1]).trim() === '0'
  ));
}

function renderProfileReactionHtml(state, ev, targetPubkey, nip19) {
  let authorDisplay = '';
  if (targetPubkey) {
    const authorName = displayName(state, targetPubkey, nip19);
    authorDisplay = (!authorName || (typeof authorName === 'string' && /^[0-9a-f]{64}$/i.test(authorName)))
      ? npubShort(targetPubkey, nip19)
      : authorName;
  }
  const pubkeyAttr = targetPubkey ? ' data-pubkey="' + escapeHtml(targetPubkey) + '"' : '';
  const reactionDisplay = formatReaction(ev.content, ev.tags || []);
  const label = authorDisplay
    ? t('reaction.profile_label', { author: renderDisplayNameHtml(state, targetPubkey, authorDisplay) })
    : t('reaction.profile_label_fallback');
  return '<div class="reply-to reaction profile-reaction"><span class="reply-marker">' + reactionDisplay + '</span><span class="reply-to-author"' + pubkeyAttr + '><span>' + replaceBadgeEmoji(label) + '</span></span></div>';
}

function getCurrentMyPubkey(state) {
  if (state && typeof state.pubkey === 'string' && state.pubkey) return state.pubkey;
  try {
    if (typeof localStorage !== 'undefined') {
      return localStorage.getItem('pubkey') || '';
    }
  } catch (_e) { }
  return '';
}

function renderYoReactionHtml(state, ev, parsedYo, nip19) {
  const targetPubkey = parsedYo && parsedYo.targetPubkey ? parsedYo.targetPubkey : '';
  let authorDisplay = '';
  if (targetPubkey) {
    const authorName = displayName(state, targetPubkey, nip19);
    authorDisplay = (!authorName || (typeof authorName === 'string' && /^[0-9a-f]{64}$/i.test(authorName)))
      ? npubShort(targetPubkey, nip19)
      : authorName;
  }
  const pubkeyAttr = targetPubkey ? ' data-pubkey="' + escapeHtml(targetPubkey) + '"' : '';
  const reactionDisplay = formatReaction(ev.content, ev.tags || []);
  const label = authorDisplay
    ? t('reaction.yo_label', { author: renderDisplayNameHtml(state, targetPubkey, authorDisplay) })
    : t('reaction.yo_label_fallback');

  const myPubkey = getCurrentMyPubkey(state);
  const readOnly = Boolean((state && state.signer === 'read-only') || isReadOnlyAccount(state));
  const showYoBackBtn = canReplyNostrYo(ev, myPubkey, readOnly);
  const yoBackBtnHtml = showYoBackBtn
    ? '<button type="button" class="btn-yo-back secondary" data-event-id="' + escapeHtml(ev.id || '') + '" data-target-pubkey="' + escapeHtml(ev.pubkey || '') + '">' + escapeHtml(t('yo.reply_btn')) + '</button>'
    : '';

  return '<div class="reply-to reaction profile-reaction yo-reaction"><span class="reply-marker">' + reactionDisplay + '</span><span class="reply-to-author"' + pubkeyAttr + '><span>' + replaceBadgeEmoji(label) + '</span></span>' + yoBackBtnHtml + '</div>';
}

export function bindYoReplyButtonHandlers(root, state, evOverride = null) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const buttons = root.querySelectorAll('.btn-yo-back');
  buttons.forEach((btn) => {
    if (btn.dataset && btn.dataset.yoListenerInstalled === '1') return;
    if (btn.dataset) btn.dataset.yoListenerInstalled = '1';

    btn.onclick = async function (e) {
      try {
        if (e && typeof e.preventDefault === 'function') e.preventDefault();
        if (e && typeof e.stopPropagation === 'function') e.stopPropagation();
      } catch (_e) { }

      if (btn.disabled || btn.dataset.yoState === 'sending' || btn.dataset.yoState === 'sent') return;

      const effectiveState = (typeof window !== 'undefined' && window.__nostrState) ? window.__nostrState : state;
      if ((effectiveState && effectiveState.signer === 'read-only') || isReadOnlyAccount(effectiveState)) {
        try { showToast(t('readonly.action_blocked'), { type: 'error' }); } catch (_e) { }
        return;
      }

      const targetEventId = btn.getAttribute('data-event-id') || '';
      const targetYoEv = (evOverride && (!targetEventId || evOverride.id === targetEventId))
        ? evOverride
        : (targetEventId && effectiveState ? findEventById(effectiveState, targetEventId) : evOverride);
      if (!targetYoEv) return;

      btn.disabled = true;
      btn.dataset.yoState = 'sending';
      btn.textContent = t('yo.reply_sending');

      try {
        const { replyWithNostrYo } = await import('../../features/post/actions.js');
        const ok = await replyWithNostrYo(effectiveState, targetYoEv);
        if (ok) {
          btn.dataset.yoState = 'sent';
          btn.textContent = t('yo.reply_sent');
          btn.disabled = true;
          try { showToast(t('yo.reply_sent'), { type: 'success' }); } catch (_e) { }
        } else {
          delete btn.dataset.yoState;
          btn.disabled = false;
          btn.textContent = t('yo.reply_btn');
        }
      } catch (err) {
        delete btn.dataset.yoState;
        btn.disabled = false;
        btn.textContent = t('yo.reply_btn');
        try { showToast(t('publish.failed', { msg: (err && err.message) || err }), { type: 'error', duration: 6000 }); } catch (_e) { }
      }
    };
  });
}

export function renderReplyContext(state, ev, nip19, settings) {
  const isModal = !!settings && settings.isModal === true;
  const inlineMedia = settings && settings.showTimelineMedia === true;
  if (ev.kind !== 1 && ev.kind !== 42 && ev.kind !== 1111 && ev.kind !== 7 && ev.kind !== 6 && ev.kind !== 16 && ev.kind !== 9735) return '';

  // nostr-yo 形式イベント（宛先 p が任意の有効 64 桁 hex）は専用ラベルで描画する
  if (ev.kind === 7) {
    const parsedYo = parseNostrYoEvent(ev);
    if (parsedYo) {
      return renderYoReactionHtml(state, ev, parsedYo, nip19);
    }
  }

  const eTags = (ev.tags || []).filter(t => t && (t[0] === 'e' || t[0] === 'E') && t[1]);
  if (eTags.length === 0) {
    if (Number(ev.kind) === 9735) return renderZapReceiptBannerHtml(state, ev, nip19);
    if (ev.kind === 7 && hasKind0Tag(ev)) {
      const targetPubkey = pickReplyTargetPubkey(ev, state, nip19 || getNip19());
      return renderProfileReactionHtml(state, ev, targetPubkey, nip19);
    }
    return '';
  }

  const { eventId: replyToEventId, relayHint: replyToRelayHint } = pickETagWithHint(ev);
  if (!replyToEventId) {
    if (ev.kind === 7 && hasKind0Tag(ev)) {
      const targetPubkey = pickReplyTargetPubkey(ev, state, nip19 || getNip19());
      return renderProfileReactionHtml(state, ev, targetPubkey, nip19);
    }
    return '';
  }
  const effectiveReplyToEventId = replyToEventId;
  const replyToEvent = findEventById(state, effectiveReplyToEventId);

  // kind:0（プロフィール）への kind:7 リアクションは引用本文枠ごと省略しラベル行のみ描画する
  if (ev.kind === 7 && ((replyToEvent && Number(replyToEvent.kind) === 0) || hasKind0Tag(ev))) {
    const targetPubkey = (replyToEvent && replyToEvent.pubkey)
      || pickReplyTargetPubkey(ev, state, nip19 || getNip19());
    return renderProfileReactionHtml(state, ev, targetPubkey, nip19);
  }

  if (!replyToEvent) {
    const ownerAttr = ' data-owner-event-id="' + escapeHtml(ev.id || '') + '"';
    if (ev.kind === 9735) {
      return renderZapReceiptBannerHtml(
        state,
        ev,
        nip19,
        ownerAttr,
        '<span class="reply-to-author" data-event-id="' + replyToEventId + '" data-relay-hint="' + escapeHtml(replyToRelayHint) + '" hidden></span>'
      );
    }

    const targetPubkey = pickReplyTargetPubkey(ev, state, nip19 || getNip19());
    let authorDisplay = '';
    if (targetPubkey) {
      const authorName = displayName(state, targetPubkey, nip19);
      authorDisplay = (!authorName || (typeof authorName === 'string' && /^[0-9a-f]{64}$/i.test(authorName)))
        ? npubShort(targetPubkey, nip19)
        : authorName;
    }
    const pubkeyAttr = targetPubkey ? ' data-pubkey="' + escapeHtml(targetPubkey) + '"' : '';

    if (ev.kind === 7) {
      const reactionDisplay = formatReaction(ev.content, ev.tags || []);
      const label = authorDisplay ? t('reaction.label', { author: renderDisplayNameHtml(state, targetPubkey, authorDisplay) }) : t('reaction.button.title');
      return '<div class="reply-to reaction"' + ownerAttr + '><span class="reply-marker">' + reactionDisplay + '</span><span class="reply-to-author"' + pubkeyAttr + ' data-event-id="' + replyToEventId + '" data-relay-hint="' + escapeHtml(replyToRelayHint) + '"><span>' + replaceBadgeEmoji(label) + '</span></span></div>';
    } else if (ev.kind === 6 || ev.kind === 16) {
      const label = authorDisplay ? t('repost.label', { author: renderDisplayNameHtml(state, targetPubkey, authorDisplay) }) : t('repost');
      return '<div class="reply-to repost"' + ownerAttr + '><span class="reply-marker"><img src="icon/repost.png" alt="' + escapeHtml(t('repost')) + '" class="icon"/></span><span class="reply-to-author"' + pubkeyAttr + ' data-event-id="' + replyToEventId + '" data-relay-hint="' + escapeHtml(replyToRelayHint) + '"><span>' + replaceBadgeEmoji(label) + '</span></span></div>';
    } else {
      const label = authorDisplay ? t('reply.label', { author: renderDisplayNameHtml(state, targetPubkey, authorDisplay) }) : t('reply');
      return '<div class="reply-to"' + ownerAttr + '><span class="reply-marker"><img src="icon/reply.png" alt="' + escapeHtml(t('reply')) + '" class="icon"/></span><span class="reply-to-author"' + pubkeyAttr + ' data-event-id="' + replyToEventId + '" data-relay-hint="' + escapeHtml(replyToRelayHint) + '"><span>' + replaceBadgeEmoji(label) + '</span></span></div>';
    }
  }

  const replyToAuthor = displayName(state, replyToEvent.pubkey, nip19);
  const replyToContent = replyToEvent.content || '';
  const replyToPubkey = replyToEvent.pubkey;

  let effectiveAuthor = replyToAuthor;
  if (!effectiveAuthor || (typeof effectiveAuthor === 'string' && /^[0-9a-f]{64}$/i.test(effectiveAuthor))) {
    effectiveAuthor = npubShort(replyToPubkey, nip19);
  }

  const replyToKind = Number(replyToEvent && replyToEvent.kind);
  let replyContentHtml;
  const sfxSongInfo = replyToEvent ? getSfxSongEventInfo(replyToEvent) : null;
  const sfxPackInfo = replyToEvent ? getSfxPackEventInfo(replyToEvent) : null;
  if (sfxSongInfo) {
    replyContentHtml = '<span class="reply-preview-text">🎵 ' + replaceBadgeEmoji(escapeHtml(sfxSongInfo.title || t('sfxSong.untitled'))) + '</span>';
  } else if (sfxPackInfo) {
    replyContentHtml = '<span class="reply-preview-text">🎧 ' + replaceBadgeEmoji(escapeHtml(sfxPackInfo.title || t('sfxPack.unnamed'))) + '</span>';
  } else if (replyToEvent && replyToKind === 30023) {
    replyContentHtml = renderArticlePreviewHtml(replyToEvent, { inlineMedia });
  } else if (replyToEvent && (replyToKind === 40 || replyToKind === 41)) {
    try {
      const meta = JSON.parse(replyToEvent.content || '{}');
      const channelName = meta.name ? String(meta.name).trim() : (t('channel.untitled') || '無題のチャンネル');
      const about = meta.about ? String(meta.about).trim() : '';
      const picture = meta.picture ? sanitizeUrlCandidate(meta.picture) : '';
      const pictureHtml = picture ? `<img src="${escapeHtml(picture)}" class="channel-quote-picture" alt="" loading="lazy" />` : '';
      replyContentHtml = '<div class="channel-quote-inner">' +
        '<div class="channel-quote-body">' +
        pictureHtml +
        '<div class="channel-quote-info">' +
        '<div class="channel-quote-title">' + renderIconHtml('megaphone', { className: 'icon icon-sm icon-inline' }) + replaceBadgeEmoji(escapeHtml(channelName)) + '</div>' +
        (about ? '<div class="channel-quote-about">' + replaceBadgeEmoji(escapeHtml(about)) + '</div>' : '') +
        '</div>' +
        '</div>' +
        '</div>';
    } catch (_e) {
      replyContentHtml = `<span class="reply-preview-text">${escapeHtml(replyToEvent.content || '')}</span>`;
    }
  } else if (replyToEvent && replyToKind === 30030) {
    const titleTag = Array.isArray(replyToEvent.tags) ? replyToEvent.tags.find(t => Array.isArray(t) && t[0] === 'title' && t[1]) : null;
    const packTitle = (titleTag && titleTag[1]) ? String(titleTag[1]).trim() : (t('emoji_pack.title') || '絵文字パック');
    const emojis = Array.isArray(replyToEvent.tags) ? replyToEvent.tags.filter(t => Array.isArray(t) && t[0] === 'emoji' && t[1] && t[2]) : [];
    const previewEmojis = emojis.slice(0, 8);
    const gridHtml = previewEmojis.map(t => {
      const code = escapeHtml(t[1]);
      const url = sanitizeUrlCandidate(t[2]);
      if (!url) return '';
      return `<span class="emoji-pack-item" title=":${code}:"><img src="${escapeHtml(url)}" alt=":${code}:" loading="lazy" /></span>`;
    }).join('');
    replyContentHtml = '<div class="emoji-pack-inner">' +
      '<div class="emoji-pack-title">' + renderIconHtml('sparkle', { className: 'icon icon-sm icon-inline' }) + replaceBadgeEmoji(escapeHtml(packTitle)) + '</div>' +
      (gridHtml ? '<div class="emoji-pack-grid" style="margin-top:4px;">' + gridHtml + '</div>' : '') +
      '</div>';
  } else if (!Number.isFinite(replyToKind) || !TEXT_CONTENT_KINDS.has(replyToKind)) {
    const fallbackText = replyToKind === 0
      ? t('profile.title')
      : t('reply.non_text_event', { kind: Number.isFinite(replyToKind) ? replyToKind : '?' });
    replyContentHtml = `<span class="reply-preview-text">${escapeHtml(fallbackText)}</span>`;
  } else if (isModal) {
    replyContentHtml = linkifyText(replyToContent, replyToEvent && replyToEvent.tags ? replyToEvent.tags : [], { inlineMedia });
  } else {
    const tags = replyToEvent && replyToEvent.tags ? replyToEvent.tags : [];
    const previewMaxLength = resolvePreviewMaxLength(settings);
    if (getEffectiveTextLength(replyToContent) > previewMaxLength || replyToContent.split('\n').length > MAX_PREVIEW_LINES) {
      const previewText = getPreviewWithFullLinksAndEmojis(replyToContent, previewMaxLength, MAX_PREVIEW_LINES);
      replyContentHtml = `<span class="reply-preview-text">${linkifyText(previewText, tags, { inlineMedia: false })}</span>`;
      if (previewText.length < replyToContent.length) {
        replyContentHtml += `<button type="button" class="read-more-btn secondary reply-read-more">${t('see_detail')}</button>`;
      }
    } else {
      replyContentHtml = `<span class="reply-preview-text">${linkifyText(replyToContent, tags, { inlineMedia: false })}</span>`;
    }
  }

  replyContentHtml = wrapWithEmbeddedCwHtml(replyToEvent, replyContentHtml, settings);

  if (ev.kind === 7) {
    const reactionDisplay = formatReaction(ev.content, ev.tags || []);
    const isReferenceReaction = replyToEvent && (replyToEvent.kind === 6 || replyToEvent.kind === 16 || replyToEvent.kind === 7);
    const repostReferenceHtml = isReferenceReaction
      ? renderReplyContext(state, replyToEvent, nip19, settings)
      : '';
    const reactionContentHtml = repostReferenceHtml || replyContentHtml;
    const reactionContentEventId = (replyToEvent && replyToEvent.id) ? replyToEvent.id : '';
    const label = t('reaction.label', { author: renderDisplayNameHtml(state, replyToPubkey, effectiveAuthor) });
    return '<div class="reply-to reaction"><span class="reply-marker">' + reactionDisplay + '</span><span class="reply-to-author" data-pubkey="' + replyToPubkey + '"><span>' + replaceBadgeEmoji(label) + '</span></span><div class="reply-to-content" data-event-id="' + reactionContentEventId + '">' + reactionContentHtml + '</div></div>';
  } else if (ev.kind === 6 || ev.kind === 16) {
    const label = t('repost.label', { author: renderDisplayNameHtml(state, replyToPubkey, effectiveAuthor) });
    return '<div class="reply-to repost"><span class="reply-marker"><img src="icon/repost.png" alt="' + escapeHtml(t('repost')) + '" class="icon"/></span><span class="reply-to-author" data-pubkey="' + replyToPubkey + '"><span>' + replaceBadgeEmoji(label) + '</span></span><div class="reply-to-content" data-event-id="' + (replyToEvent.id || '') + '">' + replyContentHtml + '</div></div>';
  } else if (ev.kind === 9735) {
    return renderZapReceiptBannerHtml(
      state,
      ev,
      nip19,
      '',
      '<div class="reply-to-content" data-event-id="' + (replyToEvent.id || '') + '">' + replyContentHtml + '</div>'
    );
  } else {
    const label = t('reply.label', { author: renderDisplayNameHtml(state, replyToPubkey, effectiveAuthor) });
    return '<div class="reply-to"><span class="reply-marker"><img src="icon/reply.png" alt="' + escapeHtml(t('reply')) + '" class="icon"/></span><span class="reply-to-author" data-pubkey="' + replyToPubkey + '"><span>' + replaceBadgeEmoji(label) + '</span></span><div class="reply-to-content" data-event-id="' + (replyToEvent.id || '') + '">' + replyContentHtml + '</div></div>';
  }
}
