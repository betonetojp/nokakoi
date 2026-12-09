// ============================================================================
// うろうろ: 軽量 DOM + SVG 1.5頭身アバター・吹き出し・飛翔リアクション描画
// ============================================================================

import { truncateByGraphemeVisible, truncateName, getGraphemeClusterEnd } from '../../utils/utils.js';
import { sanitizeUrlCandidate } from '../../utils/sanitize-url.js';

const MEDIA_URL_RE = /https?:\/\/[^\s<>"'`]+\.(?:png|jpe?g|gif|webp|avif|svg|mp4|webm|mov)(?:\?[^\s<>"'`]*)?/gi;
const ANY_URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
const NOSTR_URI_RE = /nostr:(?:npub1|nprofile1|note1|nevent1|naddr1)[a-z0-9]+/gi;
const SHORTCODE_SPLIT_RE = /(:[a-zA-Z0-9_+-]+:)/g;

const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

function createBodySvg(palette) {
  const svg = createSvgEl('svg', {
    class: 'urouro-body-svg',
    viewBox: '0 0 44 26',
    width: '44',
    height: '26',
    'aria-hidden': 'true'
  });

  const footL = createSvgEl('ellipse', {
    class: 'urouro-foot-l',
    cx: '15.5',
    cy: '21.5',
    rx: '4.2',
    ry: '3',
    fill: palette.bodyStroke
  });
  const footR = createSvgEl('ellipse', {
    class: 'urouro-foot-r',
    cx: '28.5',
    cy: '21.5',
    rx: '4.2',
    ry: '3',
    fill: palette.bodyStroke
  });

  const armL = createSvgEl('rect', {
    class: 'urouro-arm-l',
    x: '5',
    y: '7',
    width: '6.5',
    height: '10',
    rx: '3.25',
    fill: palette.bodyBg,
    stroke: palette.bodyStroke,
    'stroke-width': '1.4'
  });
  const armR = createSvgEl('rect', {
    class: 'urouro-arm-r',
    x: '32.5',
    y: '7',
    width: '6.5',
    height: '10',
    rx: '3.25',
    fill: palette.bodyBg,
    stroke: palette.bodyStroke,
    'stroke-width': '1.4'
  });

  // ちっちゃな 1.5 頭身胴体
  const torso = createSvgEl('rect', {
    x: '10',
    y: '2',
    width: '24',
    height: '19',
    rx: '10',
    fill: palette.bodyBg,
    stroke: palette.bodyStroke,
    'stroke-width': '1.5'
  });
  const highlight = createSvgEl('ellipse', {
    cx: '22',
    cy: '8',
    rx: '7.5',
    ry: '3.6',
    fill: palette.bodyHighlight,
    opacity: '0.8'
  });

  svg.appendChild(footL);
  svg.appendChild(footR);
  svg.appendChild(armL);
  svg.appendChild(armR);
  svg.appendChild(torso);
  svg.appendChild(highlight);

  return { svg, armL, armR, footL, footR };
}

function getFallbackGlyph(name, pubkey) {
  const clean = String(name || '').trim();
  if (clean) {
    const end = getGraphemeClusterEnd(clean) || 1;
    return clean.slice(0, end);
  }
  const ch = String(pubkey || 'n').slice(0, 1).toUpperCase();
  return ch || '☺';
}

function hasCwTag(tags) {
  if (!Array.isArray(tags)) return null;
  const cw = tags.find(t => Array.isArray(t) && t[0] === 'content-warning');
  if (!cw) return null;
  return cw[1] ? String(cw[1]).trim() : '';
}

function formatBubbleText(content) {
  if (!content || typeof content !== 'string') return '';
  let text = content
    .replace(MEDIA_URL_RE, ' 📷 ')
    .replace(ANY_URL_RE, ' 🔗 ')
    .replace(NOSTR_URI_RE, ' @… ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '…';
  return truncateByGraphemeVisible(text, 74);
}

function buildEmojiTagMap(tags) {
  const map = new Map();
  if (!Array.isArray(tags)) return map;
  for (const t of tags) {
    if (!Array.isArray(t) || t[0] !== 'emoji' || !t[1] || !t[2]) continue;
    const safeUrl = sanitizeUrlCandidate(String(t[2]));
    if (safeUrl) map.set(String(t[1]), safeUrl);
  }
  return map;
}

function populateSpeechBubble(bubbleEl, speech) {
  const textEl = bubbleEl._textEl;
  const badgeEl = bubbleEl._badgeEl;
  textEl.textContent = '';
  badgeEl.textContent = '';
  badgeEl.hidden = true;

  bubbleEl.classList.remove('is-reply', 'is-word');
  if (speech.reason === 'reply') {
    bubbleEl.classList.add('is-reply');
    badgeEl.textContent = '↩';
    badgeEl.hidden = false;
  } else if (speech.reason === 'word' && speech.matchedLabel) {
    bubbleEl.classList.add('is-word');
    badgeEl.textContent = speech.matchedLabel;
    badgeEl.hidden = false;
  }

  const cwReason = hasCwTag(speech.tags);
  if (cwReason !== null) {
    const cwText = cwReason ? `⚠️ CW: ${truncateByGraphemeVisible(cwReason, 32)}` : '⚠️ CW';
    textEl.textContent = cwText;
    return;
  }

  const formatted = formatBubbleText(speech.content);
  const emojiMap = buildEmojiTagMap(speech.tags);

  if (emojiMap.size === 0) {
    textEl.textContent = formatted;
    return;
  }

  const parts = formatted.split(SHORTCODE_SPLIT_RE);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith(':') && part.endsWith(':') && part.length > 2) {
      const sc = part.slice(1, -1);
      const url = emojiMap.get(sc);
      if (url) {
        const img = document.createElement('img');
        img.className = 'urouro-inline-emoji';
        img.src = url;
        img.alt = part;
        img.loading = 'lazy';
        img.decoding = 'async';
        img.referrerPolicy = 'no-referrer';
        textEl.appendChild(img);
        continue;
      }
    }
    textEl.appendChild(document.createTextNode(part));
  }
}

function renderVisualNode(visual, imgClass, textClass) {
  if (visual && visual.type === 'custom' && visual.url) {
    const img = document.createElement('img');
    img.className = imgClass;
    img.src = visual.url;
    img.alt = `:${visual.shortcode || 'emoji'}:`;
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.onerror = () => {
      const span = document.createElement('span');
      span.className = textClass;
      span.textContent = visual.fallbackText || '✨';
      if (img.parentNode) img.parentNode.replaceChild(span, img);
    };
    return img;
  }
  const span = document.createElement('span');
  span.className = textClass;
  span.textContent = (visual && visual.text) ? visual.text : '❤️';
  return span;
}

export class UrouroRenderer {
  /**
   * @param {HTMLElement} stageEl
   * @param {{ onOpenEvent?: (ev: object) => void, onOpenProfile?: (pubkey: string) => void, resolveProfile?: (pubkey: string) => { name: string, picture: string } }} callbacks
   */
  constructor(stageEl, callbacks = {}) {
    this.stageEl = stageEl;
    this.callbacks = callbacks;

    this.avatarsLayer = document.createElement('div');
    this.avatarsLayer.className = 'urouro-avatars-layer';

    this.fxLayer = document.createElement('div');
    this.fxLayer.className = 'urouro-fx-layer';

    this.stageEl.appendChild(this.avatarsLayer);
    this.stageEl.appendChild(this.fxLayer);

    this.avatarEntries = new Map();
    this.projectileEls = new Map();
    this.popEls = new Map();
  }

  destroy() {
    this.clear();
    try { this.avatarsLayer.remove(); } catch (_e) { }
    try { this.fxLayer.remove(); } catch (_e) { }
  }

  clear() {
    for (const entry of this.avatarEntries.values()) {
      try { entry.root.remove(); } catch (_e) { }
    }
    this.avatarEntries.clear();

    for (const el of this.projectileEls.values()) {
      try { el.remove(); } catch (_e) { }
    }
    this.projectileEls.clear();

    for (const el of this.popEls.values()) {
      try { el.remove(); } catch (_e) { }
    }
    this.popEls.clear();
  }

  _resolveProfileInfo(pubkey) {
    if (typeof this.callbacks.resolveProfile === 'function') {
      return this.callbacks.resolveProfile(pubkey) || { name: pubkey.slice(0, 8), picture: '' };
    }
    return { name: pubkey.slice(0, 8), picture: '' };
  }

  _applyProfileToEntry(entry, pubkey, profileInfo) {
    const info = profileInfo || this._resolveProfileInfo(pubkey);
    const display = truncateName(info.name || pubkey.slice(0, 8), 16);
    if (entry.lastDisplayName !== display) {
      entry.lastDisplayName = display;
      entry.nameEl.textContent = display;
      entry.charBtn.setAttribute('aria-label', display);
      entry.fallbackEl.textContent = getFallbackGlyph(display, pubkey);
    }

    const safePic = sanitizeUrlCandidate(info.picture || '');
    if (entry.lastPictureUrl !== (safePic || '')) {
      entry.lastPictureUrl = safePic || '';
      if (safePic) {
        entry.faceImg.src = safePic;
        entry.faceImg.hidden = false;
        entry.fallbackEl.hidden = true;
      } else {
        entry.faceImg.removeAttribute('src');
        entry.faceImg.hidden = true;
        entry.fallbackEl.hidden = false;
      }
    }
  }

  /**
   * プロフィール非同期解決時に既存アバターの見た目だけ差し替える
   */
  updateAvatarProfile(pubkey, profileInfo) {
    const entry = this.avatarEntries.get(pubkey);
    if (!entry) return;
    this._applyProfileToEntry(entry, pubkey, profileInfo);
  }

  _createAvatarEntry(av) {
    const root = document.createElement('div');
    root.className = 'urouro-avatar';
    root.dataset.pubkey = av.pubkey;

    const bubble = document.createElement('button');
    bubble.type = 'button';
    bubble.className = 'urouro-bubble';
    bubble.hidden = true;

    const badgeEl = document.createElement('span');
    badgeEl.className = 'urouro-bubble-badge';
    badgeEl.hidden = true;

    const textEl = document.createElement('span');
    textEl.className = 'urouro-bubble-text';

    const tailEl = document.createElement('span');
    tailEl.className = 'urouro-bubble-tail';
    tailEl.setAttribute('aria-hidden', 'true');

    bubble.appendChild(badgeEl);
    bubble.appendChild(textEl);
    bubble.appendChild(tailEl);
    bubble._badgeEl = badgeEl;
    bubble._textEl = textEl;
    bubble._tailEl = tailEl;

    const charBtn = document.createElement('button');
    charBtn.type = 'button';
    charBtn.className = 'urouro-character';

    const shadow = document.createElement('span');
    shadow.className = 'urouro-shadow';
    shadow.setAttribute('aria-hidden', 'true');

    const bodyWrap = document.createElement('span');
    bodyWrap.className = 'urouro-body-wrap';

    const face = document.createElement('span');
    face.className = 'urouro-face';
    face.style.setProperty('--urouro-plate-edge', av.palette.bodyStroke);
    face.style.setProperty('--urouro-plate-bg', av.palette.bodyHighlight);

    const faceImg = document.createElement('img');
    faceImg.className = 'urouro-face-img';
    faceImg.alt = '';
    faceImg.decoding = 'async';
    faceImg.loading = 'lazy';
    faceImg.referrerPolicy = 'no-referrer';
    faceImg.hidden = true;

    const fallbackEl = document.createElement('span');
    fallbackEl.className = 'urouro-face-fallback';
    fallbackEl.style.background = av.palette.bodyBg;
    fallbackEl.textContent = getFallbackGlyph('', av.pubkey);

    faceImg.onerror = () => {
      faceImg.hidden = true;
      fallbackEl.hidden = false;
    };

    face.appendChild(faceImg);
    face.appendChild(fallbackEl);

    const bodyParts = createBodySvg(av.palette);
    const bodyBox = document.createElement('span');
    bodyBox.className = 'urouro-body';
    bodyBox.appendChild(bodyParts.svg);

    bodyWrap.appendChild(face);
    bodyWrap.appendChild(bodyBox);

    const nameEl = document.createElement('span');
    nameEl.className = 'urouro-name';

    charBtn.appendChild(shadow);
    charBtn.appendChild(bodyWrap);
    charBtn.appendChild(nameEl);

    root.appendChild(bubble);
    root.appendChild(charBtn);

    const entry = {
      root,
      bubble,
      charBtn,
      bodyWrap,
      faceImg,
      fallbackEl,
      nameEl,
      shadow,
      bodyParts,
      lastSpeechEventId: null,
      lastSpeechReason: null,
      lastDisplayName: '',
      lastPictureUrl: '',
      currentAvatarRef: av
    };

    bubble.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetEv = entry.currentAvatarRef?.speech?.event || entry.currentAvatarRef?.lastEvent;
      if (targetEv && typeof this.callbacks.onOpenEvent === 'function') {
        this.callbacks.onOpenEvent(targetEv);
      } else if (typeof this.callbacks.onOpenProfile === 'function') {
        this.callbacks.onOpenProfile(av.pubkey);
      }
    });

    charBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetEv = entry.currentAvatarRef?.speech?.event || entry.currentAvatarRef?.lastEvent;
      if (targetEv && typeof this.callbacks.onOpenEvent === 'function') {
        this.callbacks.onOpenEvent(targetEv);
      } else if (typeof this.callbacks.onOpenProfile === 'function') {
        this.callbacks.onOpenProfile(av.pubkey);
      }
    });

    this._applyProfileToEntry(entry, av.pubkey);
    this.avatarsLayer.appendChild(root);
    this.avatarEntries.set(av.pubkey, entry);
    return entry;
  }

  /**
   * エンジン状態を DOM に同期する
   * @param {import('./urouro-engine.js').UrouroEngine} engine
   */
  sync(engine) {
    if (!engine) return;

    // 1. 退場済みアバターを DOM から削除
    for (const [pk, entry] of this.avatarEntries.entries()) {
      if (!engine.avatars.has(pk)) {
        try { entry.root.remove(); } catch (_e) { }
        this.avatarEntries.delete(pk);
      }
    }

    // 2. 現存アバターの生成・更新
    for (const av of engine.avatars.values()) {
      let entry = this.avatarEntries.get(av.pubkey);
      if (!entry) {
        entry = this._createAvatarEntry(av);
      }
      entry.currentAvatarRef = av;

      const scale = 0.72 + 0.28 * av.enterProgress;
      entry.root.style.transform = `translate3d(${av.x.toFixed(1)}px, ${av.y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
      entry.root.style.opacity = av.opacity.toFixed(3);
      entry.root.style.zIndex = String(Math.round(av.y) + (av.speech ? 25 : 0));

      const speed = Math.hypot(av.vx, av.vy);
      const isWalking = speed > 6;
      const walkBob = isWalking ? -Math.abs(Math.sin(av.walkPhase)) * 3.4 : 0;
      const walkTilt = isWalking ? Math.sin(av.walkPhase) * 3.2 : 0;
      const hopY = av.hopTimer > 0 ? -Math.sin((av.hopTimer / 380) * Math.PI) * 12 : 0;
      const totalY = walkBob + hopY;

      entry.bodyWrap.style.transform = `translate3d(0, ${totalY.toFixed(1)}px, 0) rotate(${walkTilt.toFixed(2)}deg)`;

      // 手足のてくてくアニメーション
      const stride = isWalking ? Math.sin(av.walkPhase) : 0;
      const footLiftL = isWalking ? Math.max(0, stride) * -2.6 : 0;
      const footLiftR = isWalking ? Math.max(0, -stride) * -2.6 : 0;
      const armSwing = isWalking ? stride * 12 : 0;
      entry.bodyParts.footL.setAttribute('transform', `translate(0 ${footLiftL.toFixed(2)})`);
      entry.bodyParts.footR.setAttribute('transform', `translate(0 ${footLiftR.toFixed(2)})`);
      entry.bodyParts.armL.setAttribute('transform', `rotate(${armSwing.toFixed(1)} 8 9)`);
      entry.bodyParts.armR.setAttribute('transform', `rotate(${(-armSwing).toFixed(1)} 36 9)`);

      const shadowScale = Math.max(0.68, 1 - Math.abs(hopY) * 0.025);
      entry.shadow.style.transform = `translateX(-50%) scale(${shadowScale.toFixed(2)})`;

      // 吹き出し同期
      if (av.speech) {
        entry.bubble.hidden = false;
        const speechKey = `${av.speech.eventId}:${av.speech.reason}`;
        if (entry.lastSpeechEventId !== speechKey) {
          entry.lastSpeechEventId = speechKey;
          populateSpeechBubble(entry.bubble, av.speech);
        }
        // 画面端で吹き出しが見切れないよう水平補正
        const halfBubble = Math.min(108, Math.max(72, engine.width * 0.22));
        const minCenter = halfBubble + 8;
        const maxCenter = Math.max(minCenter, engine.width - halfBubble - 8);
        const clampedCenter = Math.max(minCenter, Math.min(maxCenter, av.x));
        const shiftX = clampedCenter - av.x;
        entry.bubble.style.setProperty('--urouro-bubble-shift', `${shiftX.toFixed(1)}px`);
        const tailOffset = Math.max(-halfBubble + 20, Math.min(halfBubble - 20, -shiftX));
        entry.bubble._tailEl.style.transform = `translateX(${tailOffset.toFixed(1)}px) rotate(45deg)`;
      } else {
        entry.bubble.hidden = true;
        entry.lastSpeechEventId = null;
      }
    }

    // 3. 飛んでいくリアクション絵文字の同期
    const activeProjIds = new Set(engine.projectiles.map(p => p.id));
    for (const [id, el] of this.projectileEls.entries()) {
      if (!activeProjIds.has(id)) {
        try { el.remove(); } catch (_e) { }
        this.projectileEls.delete(id);
      }
    }
    for (const proj of engine.projectiles) {
      let el = this.projectileEls.get(proj.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'urouro-projectile';
        el.appendChild(renderVisualNode(proj.visual, 'urouro-projectile-img', 'urouro-projectile-emoji'));
        this.fxLayer.appendChild(el);
        this.projectileEls.set(proj.id, el);
      }
      const arcScale = 0.92 + Math.sin(Math.min(1, proj.progress) * Math.PI) * 0.42;
      el.style.transform = `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) scale(${arcScale.toFixed(2)}) rotate(${proj.rotation.toFixed(1)}deg)`;
    }

    // 4. 着弾ポップ演出の同期
    const activePopIds = new Set(engine.pops.map(p => p.id));
    for (const [id, el] of this.popEls.entries()) {
      if (!activePopIds.has(id)) {
        try { el.remove(); } catch (_e) { }
        this.popEls.delete(id);
      }
    }
    for (const pop of engine.pops) {
      let el = this.popEls.get(pop.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'urouro-pop';
        const ring = document.createElement('span');
        ring.className = 'urouro-pop-ring';
        const iconWrap = document.createElement('span');
        iconWrap.className = 'urouro-pop-icon';
        iconWrap.appendChild(renderVisualNode(pop.visual, 'urouro-pop-img', 'urouro-pop-emoji'));
        el.appendChild(ring);
        el.appendChild(iconWrap);
        this.fxLayer.appendChild(el);
        this.popEls.set(pop.id, el);
      }
      const pRatio = Math.min(1, Math.max(0, pop.ageMs / pop.durationMs));
      const popOpacity = Math.max(0, 1 - pRatio);
      const liftY = -pRatio * 22;
      const popScale = 0.8 + pRatio * 0.55;
      el.style.opacity = popOpacity.toFixed(3);
      el.style.transform = `translate3d(${pop.x.toFixed(1)}px, ${(pop.y + liftY).toFixed(1)}px, 0) scale(${popScale.toFixed(2)})`;
    }
  }
}
