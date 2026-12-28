// ============================================================================
// うろうろ: 軽量 DOM + SVG 1.5頭身アバター・吹き出し・飛翔リアクション描画
// ============================================================================

import { truncateByGraphemeVisible, truncateName, getGraphemeClusterEnd, createIconEl } from '../../utils/utils.js';
import { sanitizeUrlCandidate } from '../../utils/sanitize-url.js';
import { getUrouroItem, isBadgeHandRef, BADGE_MEDAL_HAND, URO_COIN_DROP_ID, URO_COIN_IMAGE_SRC, URO_COIN_RED_IMAGE_SRC, OMIKUJI_RESULTS, sumoHatSvg } from './urouro-equipment.js';
import { LOTTERY_DROP_ID, lotteryTicketSvg } from './urouro-lottery.js';
import { betaMarkDimmed, BETA_MARK_DIM_OPACITY } from './urouro-engine.js';
import { t } from '../../utils/i18n.js';
import { renderProfileEmojiText, truncateNameWithEmoji } from '../profile/profile.js';

const MEDIA_URL_RE = /https?:\/\/[^\s<>"'`]+\.(?:png|jpe?g|gif|webp|avif|svg|mp4|webm|mov)(?:\?[^\s<>"'`]*)?/gi;
const ANY_URL_RE = /https?:\/\/[^\s<>"'`]+/gi;
const NOSTR_URI_RE = /nostr:(?:npub1|nprofile1|note1|nevent1|naddr1)[a-z0-9]+/gi;
// 吹き出し内のアイコン置換用センチネル（本文に現れない私用領域文字で挟む）
const ICON_TOKEN_RE = /(\uE000(?:camera|link)\uE000|:[a-zA-Z0-9_+-]+:)/g;

const SVG_NS = 'http://www.w3.org/2000/svg';

// 星・ハート顔枠の縁取り線（44px正方形に合わせた形。CSSのclip-pathと同じ）
const FACE_FRAME_OUTLINE_PATHS = {
  star: 'M19.7 4.4 Q22.0 1.1 24.3 4.4 L26.5 7.6 Q30.3 12.8 36.4 14.8 L40.2 15.9 Q44.0 17.1 41.6 20.3 L39.3 23.4 Q35.3 28.5 35.5 35.0 L35.5 38.9 Q35.6 42.9 31.8 41.6 L28.1 40.4 Q22.0 38.3 15.9 40.4 L12.2 41.6 Q8.4 42.9 8.5 38.9 L8.5 35.0 Q8.7 28.5 4.7 23.4 L2.4 20.3 Q0.0 17.1 3.8 15.9 L7.6 14.8 Q13.7 12.8 17.5 7.6 Z',
  heart: 'M22.0 41.9 Q19.9 41.9 17.8 39.8 Q2.1 27.2 1.0 16.8 Q0.0 4.7 11.0 3.1 Q18.9 2.1 22.0 10.0 Q25.1 2.1 33.0 3.1 Q44.0 4.7 43.0 16.8 Q41.9 27.2 26.2 39.8 Q24.1 41.9 22.0 41.9 Z'
};

// 絵文字の向きが機種で違うもの用（かたつむりは Apple 系だけ右向き）
const IS_APPLE = typeof navigator !== 'undefined'
  && /iPhone|iPad|iPod|Macintosh/i.test(navigator.userAgent || '');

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
    viewBox: '0 0 64 26',
    width: '64',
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

  const makeArm = (cls) => {
    const g = createSvgEl('g', { class: cls });
    const outline = createSvgEl('path', {
      fill: 'none', stroke: palette.bodyStroke, 'stroke-width': '8', 'stroke-linecap': 'round'
    });
    const inner = createSvgEl('path', {
      fill: 'none', stroke: palette.bodyBg, 'stroke-width': '5.4', 'stroke-linecap': 'round'
    });
    g.appendChild(outline);
    g.appendChild(inner);
    return { g, outline, inner };
  };
  const armLParts = makeArm('urouro-arm-l');
  const armRParts = makeArm('urouro-arm-r');
  const armL = armLParts.g;
  const armR = armRParts.g;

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
    cx: '32',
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

  const parts = { svg, armL, armR, armLParts, armRParts, footL, footR, torso, highlight, width: 0 };
  applyBodyWidth(parts, 24);
  return parts;
}


// --- 描画の書き込み削減（電池対策） ---
// 同じ値を毎フレーム書き直すとスタイル再計算・再描画が走るため、
// 前回書いた値と同じなら書かない。値は要素ごとの WeakMap に保持する。
const _styleWriteCache = new WeakMap();
export function writeStyleCached(el, prop, value) {
  if (!el || !el.style) return false;
  let cache = _styleWriteCache.get(el);
  if (!cache) { cache = Object.create(null); _styleWriteCache.set(el, cache); }
  if (cache[prop] === value) return false;
  cache[prop] = value;
  if (prop.startsWith('--')) el.style.setProperty(prop, value);
  else el.style[prop] = value;
  return true;
}

const _attrWriteCache = new WeakMap();
export function writeAttrCached(el, name, value) {
  if (!el || typeof el.setAttribute !== 'function') return false;
  let cache = _attrWriteCache.get(el);
  if (!cache) { cache = Object.create(null); _attrWriteCache.set(el, cache); }
  if (cache[name] === value) return false;
  cache[name] = value;
  el.setAttribute(name, value);
  return true;
}

// 人数が多い時は描画量を少し抑える（足跡・空の粒子・リアクション周回・腕の更新）。
// 混雑の判定はステージの上限人数に対する割合で見る。スマホは上限14人なので、
// 固定の16人では混雑扱いに永遠にならず、発熱対策が効かなかった。
export const UROURO_CROWD_THRESHOLD = 16;
export function crowdThresholdFor(maxAvatars) {
  const cap = Number(maxAvatars);
  if (!Number.isFinite(cap) || cap <= 0) return UROURO_CROWD_THRESHOLD;
  return Math.min(UROURO_CROWD_THRESHOLD, Math.max(8, Math.ceil(cap * 0.7)));
}
export function isCrowdedPlaza(avatarCount, maxAvatars) {
  return avatarCount >= crowdThresholdFor(maxAvatars);
}
export function footprintCapFor(avatarCount, maxAvatars) {
  return isCrowdedPlaza(avatarCount, maxAvatars) ? 60 : 120;
}
export function orbiterRenderLimitFor(avatarCount, maxAvatars) {
  return isCrowdedPlaza(avatarCount, maxAvatars) ? 3 : 6;
}
export function skyParticleVisibleCount(season, crowded) {
  if (!crowded) return season === 'rain' ? 28 : 20;
  return season === 'rain' ? 16 : 12;
}
// 描画は常に30fps。混雑時の発熱対策は fps ではなく腕の更新の間引きで行う
// （体の移動を落とすと走りやぼよーんがカクつくため）。
export function frameIntervalMsFor(_avatarCount) {
  return 33;
}

/** 腕パスを何フレームに1回更新するか。常時3フレームに1回でよい
 * （べったん実機確認: 気にならず味がある。アクション中の腕は毎フレーム） */
export function armUpdateStrideFor(_avatarCount, _maxAvatars) {
  return 3;
}

/** 腕を波打つパスで描く（伸びるほど波が大きくなる） */
// 角度・長さ・波・位相を量子化し、止まっている腕は数フレームに1回しか
// パスが変わらないようにする（SVG の再描画を減らすため）。
const ARM_ANGLE_QUANTUM = 0.75;
const ARM_LENGTH_QUANTUM = 0.5;
const ARM_WAVE_QUANTUM = 0.2;
const ARM_PHASE_QUANTUM = 0.35;
function quantizeTo(value, quantum) {
  return Math.round(value / quantum) * quantum;
}
export function buildArmPathPoints(pivotX, angleDeg, length, waveAmp, phase) {
  const a = quantizeTo(angleDeg, ARM_ANGLE_QUANTUM) * Math.PI / 180;
  const len = quantizeTo(length, ARM_LENGTH_QUANTUM);
  const waveAmpQ = quantizeTo(waveAmp, ARM_WAVE_QUANTUM);
  const phaseQ = quantizeTo(phase, ARM_PHASE_QUANTUM);
  const dx = -Math.sin(a);
  const dy = Math.cos(a);
  const px = -dy;
  const py = dx;
  const seg = 10;
  const points = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const wave = Math.sin(t * Math.PI * 2.2 - phaseQ) * waveAmpQ * t;
    const sag = Math.sin(t * Math.PI) * Math.abs(dx) * 2.2;
    points.push([
      pivotX + dx * len * t + px * wave,
      9 + dy * len * t + py * wave + sag
    ]);
  }
  return points;
}
export function buildArmPathD(pivotX, angleDeg, length, waveAmp, phase) {
  return buildArmPathPoints(pivotX, angleDeg, length, waveAmp, phase)
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join('');
}
// 前回書いたパスから全ての点がこの距離未満しか動いていなければ書かない
const ARM_WRITE_MIN_MOVE_PX = 0.6;
function setArmPath(armParts, pivotX, angleDeg, length, waveAmp, phase) {
  const points = buildArmPathPoints(pivotX, angleDeg, length, waveAmp, phase);
  const last = armParts.lastPoints;
  if (last && last.length === points.length) {
    let maxMove = 0;
    for (let i = 0; i < points.length; i++) {
      const move = Math.hypot(points[i][0] - last[i][0], points[i][1] - last[i][1]);
      if (move > maxMove) maxMove = move;
    }
    if (maxMove < ARM_WRITE_MIN_MOVE_PX) return;
  }
  armParts.lastPoints = points;
  const d = points
    .map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)} ${y.toFixed(1)}`)
    .join('');
  armParts.outline.setAttribute('d', d);
  armParts.inner.setAttribute('d', d);
}

/**
 * 胴体の幅に合わせて胴・腕・足・ハイライトを配置し直す（viewBox 中心 x=32）
 * @param {{ armL: SVGElement, armR: SVGElement, footL: SVGElement, footR: SVGElement, torso: SVGElement, highlight: SVGElement, width: number }} parts
 * @param {number} width
 */
function applyBodyWidth(parts, width) {
  const w = Math.max(6, Math.min(46, Number(width) || 24));
  if (Math.abs(w - parts.width) < 0.05) return;
  parts.width = w;
  const half = w / 2;
  parts.torso.setAttribute('x', (32 - half).toFixed(2));
  parts.torso.setAttribute('width', w.toFixed(2));
  parts.torso.setAttribute('rx', Math.min(10, half).toFixed(2));
  parts.highlight.setAttribute('rx', Math.max(3, w * 0.31).toFixed(2));
  const armLX = 32 - half - 5;
  const armRX = 32 + half - 1.5;
  parts.armPivotL = armLX + 3;
  parts.armPivotR = armRX + 3.5;
  const footOffset = Math.max(3.5, half - 5.5);
  parts.footL.setAttribute('cx', (32 - footOffset).toFixed(2));
  parts.footR.setAttribute('cx', (32 + footOffset).toFixed(2));
}

/**
 * 広場の名前ラベル用切り詰め（表示幅16）。
 * emoji タグのある :shortcode: は画像1個分（幅2）として数え、途中で切らない。
 * 通常の truncateName だと「べったん:betamyu:」が幅17で末尾のコロンが切れ、
 * ショートコードとして描画できなくなるため。
 */
export function truncatePlazaName(name, emojiTags) {
  return truncateNameWithEmoji(name, emojiTags, 16);
}

function getFallbackGlyph(name, pubkey) {
  // ペットネームの📛バッジは顔にしない（みんな📛になってしまうため）
  const clean = String(name || '').replace(/^[\u200B\s]*📛\s*/u, '').trim();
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
    .replace(MEDIA_URL_RE, ' \uE000camera\uE000 ')
    .replace(ANY_URL_RE, ' \uE000link\uE000 ')
    .replace(NOSTR_URI_RE, ' @… ')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return '…';
  let truncated = truncateByGraphemeVisible(text, 74);
  // 内部アイコン用センチネル (\uE000camera\uE000 / \uE000link\uE000) の途中で切れた場合、
  // 閉じられていない末尾の \uE000... を除去して豆腐文字を防ぐ
  const openSentinelIdx = truncated.lastIndexOf('\uE000');
  if (openSentinelIdx >= 0) {
    const tokens = truncated.match(/\uE000/g);
    if (tokens && tokens.length % 2 === 1) {
      truncated = truncated.slice(0, openSentinelIdx).trimEnd();
      if (!truncated) return '…';
      if (!truncated.endsWith('…')) truncated += '…';
    }
  }
  return truncated;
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

  bubbleEl.classList.remove('is-reply', 'is-word', 'is-omikuji', 'is-practice-best');
  if (speech.reason === 'practice-best') {
    // 日替わり練習の自己ベスト更新。枚数だけを言語に合わせて出す
    bubbleEl.classList.add('is-practice-best');
    const key = 'urouro.coinPractice.bestBubble';
    const translated = t(key, { count: speech.practiceBestTally });
    textEl.textContent = translated && translated !== key
      ? translated
      : `ベスト更新！ ${speech.practiceBestTally}まい`;
    return;
  }
  if (speech.reason === 'omikuji') {
    // おみくじの結果吹き出し。結果は決定的に決まっているので、
    // 表示文だけを言語に合わせて作る（凶には添え書きを付ける）
    bubbleEl.classList.add('is-omikuji');
    const result = OMIKUJI_RESULTS.find(r => r.id === speech.omikujiResult);
    const labelKey = `urouro.omikuji.${speech.omikujiResult || ''}`;
    const translated = t(labelKey);
    const label = translated && translated !== labelKey
      ? translated
      : (result ? result.labelJa : '');
    let text = `${label}🧸`;
    if (speech.omikujiResult === 'kyou') {
      const note = t('urouro.omikuji.kyouNote');
      text += ` ${note && note !== 'urouro.omikuji.kyouNote' ? note : '持ち帰ると吉に転じるよ'}`;
    }
    textEl.textContent = text;
    return;
  }
  if (speech.reason === 'reply') {
    bubbleEl.classList.add('is-reply');
    badgeEl.appendChild(createIconEl('reply', { className: 'urouro-inline-icon' }));
    badgeEl.hidden = false;
  } else if (speech.reason === 'word' && speech.matchedLabel) {
    bubbleEl.classList.add('is-word');
    badgeEl.textContent = speech.matchedLabel;
    badgeEl.hidden = false;
  }

  const cwReason = hasCwTag(speech.tags);
  if (cwReason !== null) {
    textEl.appendChild(createIconEl('warn', { className: 'urouro-inline-icon' }));
    const cwText = cwReason ? ` CW: ${truncateByGraphemeVisible(cwReason, 32)}` : ' CW';
    textEl.appendChild(document.createTextNode(cwText));
    return;
  }

  const formatted = formatBubbleText(speech.content);
  const emojiMap = buildEmojiTagMap(speech.tags);

  const parts = formatted.split(ICON_TOKEN_RE);
  for (const part of parts) {
    if (!part) continue;
    if (part.startsWith('\uE000') && part.endsWith('\uE000')) {
      const iconName = part.slice(1, -1);
      textEl.appendChild(createIconEl(iconName, { className: 'urouro-inline-icon' }));
      continue;
    }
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

/**
 * 広場の空: 時刻で朝焼け/昼/夕方/夜、季節で雪/桜。
 * 雪・桜は降りっぱなしではなく、7分ブロック単位の決定的な間欠（約4割の時間だけ降る）。
 * 同じ時刻なら誰の広場でも同じ天気が共有される。
 */
export function computeSky(date = new Date()) {
  const h = date.getHours() + date.getMinutes() / 60;
  const sky = (h >= 5 && h < 7) ? 'dawn'
    : (h >= 7 && h < 16) ? 'day'
    : (h >= 16 && h < 18.5) ? 'dusk'
    : 'night';
  const month = date.getMonth() + 1;
  const day = date.getDate();
  let season = 'rain';
  if (month === 12 || month === 1 || month === 2) season = 'snow';
  else if ((month === 3 && day >= 20) || (month === 4 && day <= 20)) season = 'sakura';
  const block = Math.floor(date.getTime() / (7 * 60 * 1000));
  const hash = (block * 2654435761) >>> 0;
  // 雪・桜は約4割、雨は約2割の時間だけ降る
  const falling = season === 'rain' ? (hash % 5) === 0 : (hash % 5) < 2;
  // 冬もたまに雨: 雪の降る時間帯のうち約5分の1は雨になる（全体の約8%）
  if (season === 'snow' && falling && ((hash >>> 5) % 5) === 0) season = 'rain';
  return { sky, season, falling };
}

/**
 * 次の流れ星の時刻。12分ブロック単位の決定的スケジュールで、
 * 夜で何も降っていないときだけ流れる（平均すると夜に1時間に1回くらい）。
 * 同じ時刻なら誰の広場でも同じ星が流れる。
 */
export function computeNextShootingStar(from = new Date()) {
  const BLOCK_MS = 12 * 60 * 1000;
  const startBlock = Math.floor(from.getTime() / BLOCK_MS);
  for (let i = 0; i < 12 * 24 * 3; i++) {
    const block = startBlock + i;
    const hash = (block * 2246822519) >>> 0;
    if (hash % 4 !== 0) continue;
    const offsetMs = 60_000 + (hash % 10) * 60_000 + ((hash >>> 8) % 60) * 1000;
    const at = new Date(block * BLOCK_MS + offsetMs);
    if (at.getTime() <= from.getTime()) continue;
    const sky = computeSky(at);
    if (sky.sky !== 'night' || sky.falling) continue;
    return at;
  }
  return null;
}

/**
 * 浮遊お供の地面影。アバター本体の影（足元中心が root から約 -2px）と
 * 同じ地面に置き、お供の上下動には追従させない。高く浮くほど小さく薄くする。
 * @param {number} altitudePx お供の下端から地面までの距離
 */
export function computeFlyingCompanionShadow(altitudePx) {
  const altitude = Number.isFinite(altitudePx) ? altitudePx : 36;
  const t = Math.min(1, Math.max(0, (altitude - 20) / 36));
  return {
    groundOffsetY: -2,
    scale: 1.06 - t * 0.34,
    opacity: 0.52 - t * 0.26
  };
}

/**
 * アバターのジャンプ／ハイタッチに、お供が少し遅れて付いて跳ぶ高さ。
 * ダンス中は喜んで小ジャンプを繰り返す。
 * 浮遊お供は跳ぶというより、ふわっと浮き上がる／上下に弾む程度にする。
 */
export function computeCompanionJumpHeight(action, nowMs, flying = false) {
  if (!action || (action.type !== 'jump' && action.type !== 'highfive' && action.type !== 'dance')) return 0;
  const startedAt = Number(action.startedAt);
  const now = Number(nowMs);
  if (!Number.isFinite(startedAt) || !Number.isFinite(now)) return 0;
  if (action.type === 'dance') {
    const until = Number(action.until);
    if (Number.isFinite(until) && now >= until) return 0;
    const elapsed = now - startedAt - 150;
    if (elapsed <= 0) return 0;
    // 約0.64秒ごとに小さく跳ねる。影は呼び出し側で地面に残して連動させる
    const phase = (elapsed % 640) / 640;
    return Math.sin(phase * Math.PI) * (flying ? 7 : 12);
  }
  const delayMs = 150;
  const durationMs = action.type === 'jump' ? 620 : 600;
  const progress = (now - startedAt - delayMs) / durationMs;
  if (progress <= 0 || progress >= 1) return 0;
  return Math.sin(progress * Math.PI) * (flying ? 10 : 22);
}

/** ゴムバンド（腕）が張ったとき、地上お供が持ち上がる目標の高さ */
export function computeCompanionLiftTarget(armDistancePx) {
  const distance = Number.isFinite(armDistancePx) ? armDistancePx : 0;
  return Math.min(12, Math.max(0, (distance - 52) * 0.22));
}

/**
 * アンカーダッシュ等で置いていかれたお供が「ピョーン」と引っ張られ始める
 * リード距離。通常の追従距離（約42px）の4倍超で、最小ステージ幅でも
 * 全幅ダッシュなら届く絶対値にする。
 */
export const COMPANION_YANK_ENTER_PX = 180;
/** 引っ張られ状態を抜ける距離。入る距離より短くして状態のちらつきを防ぐ */
export const COMPANION_YANK_EXIT_PX = 90;

/** 引っ張られ状態の遷移（ヒステリシス付き） */
export function nextCompanionYankState(yanked, armDistancePx) {
  const distance = Number.isFinite(armDistancePx) ? armDistancePx : 0;
  return yanked
    ? distance > COMPANION_YANK_EXIT_PX
    : distance >= COMPANION_YANK_ENTER_PX;
}

/**
 * 引っ張られ飛行中の持ち上がり目標の高さ。遠いほど高く弧を描き、
 * 近づくにつれて下りてきて、着地は stepCompanionLift のバウンドに任せる。
 */
export function computeCompanionYankLiftTarget(armDistancePx) {
  const distance = Number.isFinite(armDistancePx) ? armDistancePx : 0;
  return Math.min(64, Math.max(0, (distance - COMPANION_YANK_EXIT_PX) * 0.35));
}

/** 引っ張られ飛行でリードが緩み始める距離。これより遠い間は張り切って直線 */
export const COMPANION_LEASH_BULGE_START_PX = 230;

/**
 * リード二次ベジェ制御点の上下オフセット目標（正=下へ撓む、負=上へ膨らむ）。
 * 通常は近いほど下へ撓む。引っ張られ飛行では、長く張り切っている間は直線で、
 * 距離が縮んで緩むにつれて上へ膨らむ弧に転じる。実際の曲線中央の膨らみは
 * 制御点オフセットの約半分になる。
 */
export function computeCompanionLeashSagTarget({
  distancePx,
  yanked = false,
  liftHeightPx = 0,
  reducedMotion = false
} = {}) {
  const distance = Number.isFinite(distancePx) ? Math.max(0, distancePx) : 0;
  const normalSag = Math.max(0, 26 - distance * 0.32);
  if (!yanked || reducedMotion) return normalSag;

  const slack = Math.min(1, Math.max(0,
    (COMPANION_LEASH_BULGE_START_PX - distance)
      / (COMPANION_LEASH_BULGE_START_PX - COMPANION_YANK_EXIT_PX)));
  // 端で急に膨らみ始めないよう、緩み具合を滑らかに効かせる
  const easedSlack = slack * slack * (3 - 2 * slack);
  const lift = Number.isFinite(liftHeightPx)
    ? Math.min(64, Math.max(0, liftHeightPx)) : 0;
  if (slack === 0) return 0;
  return -Math.min(50, 46 * easedSlack + lift * 0.1 * slack);
}

/**
 * リード制御点のバネ＋慣性を1フレーム（30fps想定）進める。
 * 目標が上膨らみから通常の下撓みへ戻るとき、一度だけ行き過ぎて
 * ゴムがグニャッと揺れてから収まる。
 */
export function stepCompanionLeashSag(state, target) {
  const safeTarget = Number.isFinite(target) ? target : 0;
  if (!Number.isFinite(state.offset)) state.offset = safeTarget;
  if (!Number.isFinite(state.velocity)) state.velocity = 0;
  state.velocity = (state.velocity + (safeTarget - state.offset) * 0.08) * 0.78;
  state.velocity = Math.min(12, Math.max(-12, state.velocity));
  state.offset = Math.min(40, Math.max(-64, state.offset + state.velocity));
  return state;
}

/**
 * アンカーダッシュで伸ばす腕の左右。目標が真上・真下なら向きの側を使う
 * （通常腕をどちらか1本だけ置き換えるため）。ダッシュ中でなければ0。
 */
export function dashArmDirection(av) {
  if (!av || av.state !== 'coin_dash') return 0;
  const dx = Number(av.dashX) - Number(av.x);
  if (Number.isFinite(dx) && dx !== 0) return dx > 0 ? 1 : -1;
  return Number(av.facing) < 0 ? -1 : 1;
}

/**
 * 通常腕の表示判定を一元化する。地上お供のリード腕が出ている側と、
 * アンカーダッシュで伸ばした腕の側は、通常腕を隠して手の本数を揃える。
 * 両方が反対側なら通常腕は両方隠れ、伸びた腕2本だけになる。
 */
export function computeNormalArmVisibility({ facing = 1, companionKind = 'none', dashDirection = 0 } = {}) {
  let leftHidden = false;
  let rightHidden = false;
  if (companionKind === 'ground') {
    if (Number(facing) > 0) leftHidden = true;
    else rightHidden = true;
  }
  if (dashDirection > 0) rightHidden = true;
  else if (dashDirection < 0) leftHidden = true;
  return { leftHidden, rightHidden };
}

/**
 * ダッシュ腕の付け根を、隠す通常腕の肩位置（SVGの腕パス開始点）に合わせる。
 * 体中心から出すより、伸ばした腕が通常腕の代わりだと読み取りやすい。
 * bodyWrap の上下動・傾きと、入場時の拡大率も反映する。
 */
export function computeDashArmRoot(av, entry = null) {
  const direction = dashArmDirection(av) || (Number(av && av.facing) < 0 ? -1 : 1);
  const rawWidth = Number(entry && entry.bodyParts && entry.bodyParts.width)
    || Number(av && av.bodyWidth) || 24;
  const bodyWidth = Math.max(6, Math.min(46, rawWidth));
  const shoulderX = direction * (bodyWidth / 2 + 2);
  const shoulderY = -17;
  const tilt = Number(entry && entry.bodyTilt) || 0;
  const tiltRad = tilt * Math.PI / 180;
  const rotatedX = shoulderX * Math.cos(tiltRad) - shoulderY * Math.sin(tiltRad);
  const rotatedY = shoulderX * Math.sin(tiltRad) + shoulderY * Math.cos(tiltRad);
  const enterProgress = Number.isFinite(Number(av && av.enterProgress))
    ? Math.max(0, Math.min(1, Number(av.enterProgress))) : 1;
  const scale = 0.72 + 0.28 * enterProgress;
  const bodyOffsetY = Number(entry && entry.bodyOffsetY) || 0;
  return {
    x: Number(av && av.x || 0) + rotatedX * scale,
    y: Number(av && av.y || 0) + (bodyOffsetY + rotatedY) * scale,
    direction
  };
}

/**
 * ゴムバンドの浮き上がりを1フレーム進める。
 * 張りが抜けたら重力っぽく落ち、地面で小さく跳ね返って止まる。
 * @param {{ height: number, velocity: number }} state
 * @param {number} targetHeight
 */
export function stepCompanionLift(state, targetHeight) {
  const target = Number.isFinite(targetHeight) ? Math.max(0, targetHeight) : 0;
  state.velocity = (state.velocity + (target - state.height) * 0.03) * 0.8;
  state.height += state.velocity;
  if (state.height < 0) {
    state.height = 0;
    state.velocity = state.velocity < -0.45 ? -state.velocity * 0.18 : 0;
  }
  return state;
}

export class UrouroRenderer {
  /**
   * @param {HTMLElement} stageEl
   * @param {{ onOpenEvent?: (ev: object) => void, onOpenProfile?: (pubkey: string) => void, resolveProfile?: (pubkey: string) => { name: string, picture: string } }} callbacks
   */
  constructor(stageEl, callbacks = {}) {
    this.stageEl = stageEl;
    this.callbacks = callbacks;
    this.reducedMotion = typeof window !== 'undefined'
      && typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.footprintsLayer = document.createElement('div');
    this.footprintsLayer.className = 'urouro-footprints-layer';

    this.dropsLayer = document.createElement('div');
    this.dropsLayer.className = 'urouro-drops-layer';

    this.avatarsLayer = document.createElement('div');
    this.avatarsLayer.className = 'urouro-avatars-layer';

    this.skyLayer = document.createElement('div');
    this.skyLayer.className = 'urouro-sky-layer';
    this.skyLayer.setAttribute('aria-hidden', 'true');
    this.skyCanvas = document.createElement('canvas');
    this.skyCanvas.className = 'urouro-sky-canvas';
    this.skyCanvas.setAttribute('aria-hidden', 'true');
    this.skyCanvas.width = 0;
    this.skyCanvas.height = 0;
    this.skyCanvas.hidden = true;
    this.skyLayer.appendChild(this.skyCanvas);
    this._skyCtx = typeof this.skyCanvas.getContext === 'function'
      ? this.skyCanvas.getContext('2d') : null;
    this._skyCanvasW = 0;
    this._skyCanvasH = 0;
    this._skyAlpha = 0;
    this._skyLastSyncMs = 0;
    this._skyVisibleCount = 0;

    this.fxLayer = document.createElement('div');
    this.fxLayer.className = 'urouro-fx-layer';

    this.stageEl.appendChild(this.footprintsLayer);
    this.stageEl.appendChild(this.dropsLayer);
    this.stageEl.appendChild(this.avatarsLayer);
    this.stageEl.appendChild(this.skyLayer);
    this.stageEl.appendChild(this.fxLayer);

    this.avatarEntries = new Map();
    this._sumoStatus = new Map(); // pubkey -> 'fighting' | 'waiting'
    this.dropEls = new Map();
    this.bonfireEls = new Map();
    this.projectileEls = new Map();
    this.snowballEls = new Map();
    this.popEls = new Map();
    this.footprintEls = [];
    this.symbolEls = [];
    this._fxTimers = new Set();
    this._transientFxEls = [];
    this._skySeason = 'none';
    this._skyFalling = false;
    this._skyParticles = [];
    this.skyLayer.classList.add('is-idle');
    this._crowded = false;
    this._avatarCount = 0;

    // 突発コインイベント: コインは canvas 1枚に描く（DOM 量産しない）。
    // アンカーはタップ対象なのでボタン1つだけを fx 層に置く
    this.coinCanvas = document.createElement('canvas');
    this.coinCanvas.className = 'urouro-coin-canvas';
    this.coinCanvas.setAttribute('aria-hidden', 'true');
    this.coinCanvas.hidden = true;
    this.dropsLayer.appendChild(this.coinCanvas);
    this._coinCtx = typeof this.coinCanvas.getContext === 'function'
      ? this.coinCanvas.getContext('2d') : null;
    this._coinImg = null;
    if (typeof Image === 'function') {
      this._coinImg = new Image();
      this._coinImg.src = URO_COIN_IMAGE_SRC;
      // コインシャワーは赤コイン画像（残高コインと見分ける）
      this._coinRedImg = new Image();
      this._coinRedImg.src = URO_COIN_RED_IMAGE_SRC;
    }
    this._coinCanvasW = 0;
    this._coinCanvasH = 0;
    this._coinDrawn = false;
    this.coinAnchorEl = document.createElement('button');
    this.coinAnchorEl.type = 'button';
    this.coinAnchorEl.className = 'urouro-coin-anchor';
    this.coinAnchorEl.hidden = true;
    this.coinAnchorEl.textContent = '⚓';
    this.coinAnchorEl.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this._coinAnchorId && typeof this.callbacks.onCoinAnchorTap === 'function') {
        this.callbacks.onCoinAnchorTap(this._coinAnchorId);
      }
    });
    this.fxLayer.appendChild(this.coinAnchorEl);
    this._coinAnchorId = null;
  }

  _resetSkyCanvas() {
    this._skyAlpha = 0;
    this._skyLastSyncMs = 0;
    if (this.skyLayer) {
      this.skyLayer.classList.remove('is-falling');
      this.skyLayer.classList.add('is-idle');
    }
    if (this.skyCanvas) {
      if (this._skyCtx && this.skyCanvas.width > 0 && this.skyCanvas.height > 0) {
        try { this._skyCtx.clearRect(0, 0, this.skyCanvas.width, this.skyCanvas.height); } catch (_e) { }
      }
      this.skyCanvas.width = 0;
      this.skyCanvas.height = 0;
      this._skyCanvasW = 0;
      this._skyCanvasH = 0;
      this.skyCanvas.hidden = true;
    }
  }

  /** 空の状態を反映する（時刻・季節・間欠の降雪/桜吹雪） */
  setSky({ sky, season, falling }) {
    if (this.stageEl.dataset.sky !== sky) {
      this.stageEl.dataset.sky = sky;
    }
    const weather = falling ? season : 'clear';
    if (this.stageEl.dataset.weather !== weather) {
      this.stageEl.dataset.weather = weather;
    }
    const hasParticles = season === 'snow' || season === 'sakura' || season === 'rain';
    if (this._skySeason !== season) {
      this._skySeason = season;
      this._skyParticles = [];
      if (hasParticles) {
        const count = season === 'rain' ? 28 : 20;
        for (let i = 0; i < count; i++) {
          if (season === 'rain') {
            this._skyParticles.push({
              x: Math.random(),
              y: Math.random(),
              len: 10 + Math.random() * 7,
              speed: 1.0 + Math.random() * 0.65
            });
          } else if (season === 'snow') {
            this._skyParticles.push({
              x: Math.random(),
              y: Math.random(),
              size: 2.5 + Math.random() * 2.5,
              speed: 0.06 + Math.random() * 0.07,
              swayAmp: 8 + Math.random() * 14,
              swayFreq: 0.8 + Math.random() * 0.8,
              phase: Math.random() * Math.PI * 2,
              sparkle: i % 4 === 0
            });
          } else {
            this._skyParticles.push({
              x: Math.random(),
              y: Math.random(),
              size: 4.5 + Math.random() * 2.5,
              speed: 0.07 + Math.random() * 0.06,
              swayAmp: 12 + Math.random() * 16,
              swayFreq: 1.0 + Math.random() * 0.8,
              phase: Math.random() * Math.PI * 2,
              rot: Math.random() * Math.PI * 2,
              rotSpeed: 1.2 + Math.random() * 1.2
            });
          }
        }
      }
      this._applySkyParticleCrowd();
    }
    const isFalling = !!falling && hasParticles && !this.reducedMotion;
    this._skyFalling = isFalling;
    if (isFalling) {
      this.skyLayer.classList.remove('is-idle');
      this.skyLayer.classList.add('is-falling');
      if (this._skyAlpha <= 0) this._skyAlpha = 0.02;
    } else {
      this.skyLayer.classList.remove('is-falling');
      if (!hasParticles || this.reducedMotion || this._skyAlpha <= 0) {
        this._resetSkyCanvas();
      }
    }
  }

  /** 混雑時は空の粒子描画数を間引く */
  _applySkyParticleCrowd() {
    this._skyVisibleCount = Math.min(
      this._skyParticles.length,
      skyParticleVisibleCount(this._skySeason, this._crowded)
    );
  }

  /** アクションの漫符（🎵🎶✨💨👋）を頭の上あたりにふわっと出す */
  /** 食べ物リアクションを食べたときの😋漫符 */
  _spawnEatSymbol(av, entry, nowMs) {
    if (this.reducedMotion) return;
    const eating = av.eating;
    if (!eating || eating.until <= nowMs) return;
    if (entry.lastEatStartedAt === eating.startedAt) return;
    entry.lastEatStartedAt = eating.startedAt;
    if (!this.symbolEls) this.symbolEls = [];
    for (const [symbol, dx, dy] of [[eating.emoji, 18, -52], ['😋', -20, -78]]) {
      const el = document.createElement('div');
      el.className = 'urouro-action-symbol';
      el.textContent = symbol;
      el.style.left = `${(av.x + dx).toFixed(0)}px`;
      el.style.top = `${(av.y + dy).toFixed(0)}px`;
      el.style.setProperty('--urouro-symbol-drift', '0px');
      el.addEventListener('animationend', () => {
        try { el.remove(); } catch (_e) { }
        const idx = this.symbolEls.indexOf(el);
        if (idx >= 0) this.symbolEls.splice(idx, 1);
      });
      this.fxLayer.appendChild(el);
      this.symbolEls.push(el);
    }
    while (this.symbolEls.length > 60) {
      const old = this.symbolEls.shift();
      try { old.remove(); } catch (_e) { }
    }
  }

  _spawnActionSymbol(av, entry, act, nowMs) {
    if (this.reducedMotion) return;
    if (!act) {
      entry.lastActionStartedAt = 0;
      return;
    }
    const SYMBOLS = {
      jump: ['✨'],
      wave: ['👋', '✨'],
      clap: ['👏', '👏', '👏', '👏', '✨'],
      snowball: ['❄️', '✨'],
      run: ['💨'],
      dance: ['🎵', '🎶', '✨'],
      post: ['✨', '✨'],
      react: ['✨', '✨'],
      equip: ['✨', '✨'],
      highfive: ['✋', '✨'],
      cracker: ['🎉', '✨'],
      achievement: ['🏅', '✨'],
      jukebox: ['🎵', '✨'],
      omikuji: ['🎍', '✨']
    };
    const INTERVALS = { jump: 0, wave: 520, clap: 220, snowball: 380, run: 300, dance: 430, post: 380, react: 380, equip: 380, highfive: 380, cracker: 420, achievement: 380, jukebox: 380, omikuji: 420 };
    const symbols = SYMBOLS[act.type];
    if (!symbols) return;
    if (entry.lastActionStartedAt !== act.startedAt) {
      entry.lastActionStartedAt = act.startedAt;
      entry.lastSymbolAt = 0;
      entry.symbolIndex = 0;
    }
    const interval = INTERVALS[act.type];
    if (interval === 0 && entry.lastSymbolAt) return;
    if (nowMs - (entry.lastSymbolAt || 0) < interval) return;
    entry.lastSymbolAt = nowMs;
    const symbol = symbols[(entry.symbolIndex || 0) % symbols.length];
    entry.symbolIndex = (entry.symbolIndex || 0) + 1;

    if (!this.symbolEls) this.symbolEls = [];
    const el = document.createElement('div');
    el.className = 'urouro-action-symbol';
    el.textContent = symbol;
    if (act.type === 'run') {
      // 💨は頭上ではなく足元・後ろへ
      el.classList.add('is-ground');
      el.style.left = `${(av.x - av.facing * 20).toFixed(0)}px`;
      el.style.top = `${(av.y - 6).toFixed(0)}px`;
      el.style.setProperty('--urouro-symbol-drift', `${(-av.facing * 26).toFixed(0)}px`);
    } else {
      // 頭上の真ん中・左・右からランダムに
      const offsetX = [-30, 0, 30][Math.floor(Math.random() * 3)];
      el.style.left = `${(av.x + offsetX).toFixed(0)}px`;
      el.style.top = `${(av.y - 84).toFixed(0)}px`;
      el.style.setProperty('--urouro-symbol-drift', `${(Math.random() * 24 - 12).toFixed(0)}px`);
    }
    el.addEventListener('animationend', () => {
      try { el.remove(); } catch (_e) { }
      const idx = this.symbolEls.indexOf(el);
      if (idx >= 0) this.symbolEls.splice(idx, 1);
    });
    this.fxLayer.appendChild(el);
    this.symbolEls.push(el);
    while (this.symbolEls.length > 60) {
      const old = this.symbolEls.shift();
      try { old.remove(); } catch (_e) { }
    }
  }

  _spawnFootprint(av, entry) {
    const speed = Math.hypot(av.vx, av.vy);
    if (speed <= 6) return;
    const last = entry.lastFootprint;
    if (last && Math.hypot(av.x - last.x, av.y - last.y) < 26) return;
    const side = last ? -last.side : 1;
    entry.lastFootprint = { x: av.x, y: av.y, side };
    const angle = Math.atan2(av.vy, av.vx);
    const perp = angle + Math.PI / 2;
    const fx = av.x + Math.cos(perp) * 5 * side;
    const fy = av.y + 2 + Math.sin(perp) * 2 * side;
    const el = document.createElement('div');
    el.className = 'urouro-footprint';
    el.style.transform = `translate(${fx.toFixed(1)}px, ${fy.toFixed(1)}px) translate(-50%, -50%) rotate(${(angle * 180 / Math.PI + 90).toFixed(0)}deg)`;
    el.addEventListener('animationend', () => {
      try { el.remove(); } catch (_e) { }
      const idx = this.footprintEls.indexOf(el);
      if (idx >= 0) this.footprintEls.splice(idx, 1);
    });
    this.footprintsLayer.appendChild(el);
    this.footprintEls.push(el);
    while (this.footprintEls.length > footprintCapFor(this._avatarCount, this._maxAvatars)) {
      const old = this.footprintEls.shift();
      try { old.remove(); } catch (_e) { }
    }
  }

  destroy() {
    this.clear();
    try { this.footprintsLayer.remove(); } catch (_e) { }
    try { this.dropsLayer.remove(); } catch (_e) { }
    try { this.avatarsLayer.remove(); } catch (_e) { }
    try { this.skyLayer.remove(); } catch (_e) { }
    try { this.fxLayer.remove(); } catch (_e) { }
  }

  clear() {
    this._resetSkyCanvas();

    for (const tid of this._fxTimers) {
      clearTimeout(tid);
    }
    this._fxTimers.clear();

    if (Array.isArray(this._transientFxEls)) {
      for (const el of this._transientFxEls) {
        try { el.remove(); } catch (_e) { }
      }
      this._transientFxEls = [];
    }

    for (const entry of this.avatarEntries.values()) {
      try { entry.root.remove(); } catch (_e) { }
    }
    this.avatarEntries.clear();

    for (const el of this.dropEls.values()) {
      try { el.remove(); } catch (_e) { }
    }
    this.dropEls.clear();

    for (const el of this.bonfireEls.values()) {
      try { el.remove(); } catch (_e) { }
    }
    this.bonfireEls.clear();

    for (const el of this.projectileEls.values()) {
      try { el.remove(); } catch (_e) { }
    }
    this.projectileEls.clear();

    for (const el of this.snowballEls.values()) {
      try { el.remove(); } catch (_e) { }
    }
    this.snowballEls.clear();

    for (const el of this.popEls.values()) {
      try { el.remove(); } catch (_e) { }
    }
    this.popEls.clear();

    for (const el of this.footprintEls) {
      try { el.remove(); } catch (_e) { }
    }
    this.footprintEls = [];

    for (const el of this.symbolEls) {
      try { el.remove(); } catch (_e) { }
    }
    this.symbolEls = [];

    if (this.coinCanvas) {
      this.coinCanvas.width = 0;
      this.coinCanvas.height = 0;
      this._coinCanvasW = 0;
      this._coinCanvasH = 0;
      this._coinDrawn = false;
      this.coinCanvas.hidden = true;
    }

    if (this.fxLayer && typeof this.fxLayer.replaceChildren === 'function') {
      try { this.fxLayer.replaceChildren(); } catch (_e) { }
    }
  }

  _resolveProfileInfo(pubkey) {
    if (typeof this.callbacks.resolveProfile === 'function') {
      return this.callbacks.resolveProfile(pubkey) || { name: pubkey.slice(0, 8), picture: '' };
    }
    return { name: pubkey.slice(0, 8), picture: '' };
  }

  _applyProfileToEntry(entry, pubkey, profileInfo) {
    const info = profileInfo || this._resolveProfileInfo(pubkey);
    const rawName = info.name || pubkey.slice(0, 8);
    const emojiTags = Array.isArray(info.tags)
      ? info.tags.filter(tag => Array.isArray(tag) && tag[0] === 'emoji')
      : [];
    const isPetname = /^[\u200B\s]*📛\s*/u.test(rawName);
    // petnameは絵文字化しないので従来の切り詰め、本来の表示名は
    // ショートコードを途中で切らない切り詰めを使う
    const display = isPetname ? truncateName(rawName) : truncatePlazaName(rawName, emojiTags);
    // 名前が同じでも emoji タグが後から届いたら描画し直すため、タグもキャッシュキーに入れる
    const displayKey = display + '\0' + emojiTags.map(tag => tag.join('\0')).join('\0');
    if (entry.lastDisplayName !== displayKey) {
      entry.lastDisplayName = displayKey;
      // ペットネームの📛は他の画面と同じバッジアイコンで表示する
      const badgeMatch = display.match(/^[\u200B\s]*📛\s*/u);
      if (badgeMatch) {
        const badge = document.createElement('span');
        badge.className = 'icon petname-badge urouro-petname-badge';
        badge.setAttribute('role', 'img');
        badge.setAttribute('aria-label', '📛');
        entry.nameTextEl.replaceChildren(badge, document.createTextNode(display.slice(badgeMatch[0].length)));
      } else {
        // 表示名内のカスタム絵文字（:betamyu: 等）をタイムラインと同じ描画で画像化する
        entry.nameTextEl.innerHTML = renderProfileEmojiText(display, emojiTags);
      }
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

    const faceWrap = document.createElement('span');
    faceWrap.className = 'urouro-face-wrap';
    faceWrap.style.setProperty('--urouro-plate-edge', av.palette.bodyStroke);
    faceWrap.appendChild(face);
    const faceOutline = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    faceOutline.setAttribute('class', 'urouro-face-outline');
    faceOutline.setAttribute('viewBox', '0 0 44 44');
    faceOutline.setAttribute('aria-hidden', 'true');
    faceOutline.setAttribute('hidden', '');
    const faceOutlineDefs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
    const faceOutlineClip = document.createElementNS('http://www.w3.org/2000/svg', 'clipPath');
    const clipId = `urouro-face-edge-${Math.random().toString(36).slice(2, 9)}`;
    faceOutlineClip.setAttribute('id', clipId);
    const faceOutlineClipRect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    faceOutlineClipRect.setAttribute('x', '-4');
    faceOutlineClipRect.setAttribute('y', '24');
    faceOutlineClipRect.setAttribute('width', '52');
    faceOutlineClipRect.setAttribute('height', '28');
    faceOutlineClip.appendChild(faceOutlineClipRect);
    faceOutlineDefs.appendChild(faceOutlineClip);
    faceOutline.appendChild(faceOutlineDefs);
    const faceOutlineEdge = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    faceOutlineEdge.setAttribute('clip-path', `url(#${clipId})`);
    faceOutlineEdge.setAttribute('class', 'urouro-face-outline-edge');
    faceOutlineEdge.setAttribute('transform', 'translate(0 2.5)');
    faceOutline.appendChild(faceOutlineEdge);
    const faceOutlinePath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    faceOutline.appendChild(faceOutlinePath);
    faceWrap.appendChild(faceOutline);
    bodyWrap.appendChild(faceWrap);
    bodyWrap.appendChild(bodyBox);

    // 装備オーバーレイ（絵文字）。体の揺れに付いてくるよう bodyWrap の中
    const equipHead = document.createElement('span');
    equipHead.className = 'urouro-equip is-head';
    equipHead.setAttribute('aria-hidden', 'true');
    equipHead.hidden = true;
    const equipHand = document.createElement('span');
    equipHand.className = 'urouro-equip is-hand';
    equipHand.setAttribute('aria-hidden', 'true');
    equipHand.hidden = true;
    bodyWrap.appendChild(equipHead);
    bodyWrap.appendChild(equipHand);

    // お供へ伸びる腕（体の色）。近いとたるみ、離れると張る
    const armSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    armSvg.setAttribute('class', 'urouro-companion-arm');
    armSvg.setAttribute('aria-hidden', 'true');
    const armOutline = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    armOutline.setAttribute('fill', 'none');
    armOutline.setAttribute('stroke', av.palette.bodyStroke);
    armOutline.setAttribute('stroke-width', '7');
    armOutline.setAttribute('stroke-linecap', 'round');
    const armPath = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    armPath.setAttribute('fill', 'none');
    armPath.setAttribute('stroke', av.palette.bodyBg);
    armPath.setAttribute('stroke-width', '4.5');
    armPath.setAttribute('stroke-linecap', 'round');
    armSvg.appendChild(armOutline);
    armSvg.appendChild(armPath);
    armSvg.hidden = true;
    root.appendChild(armSvg);

    // お供の影は地面に残す（お供より先に置いて下に描く）
    const companionShadowEl = document.createElement('span');
    companionShadowEl.className = 'urouro-companion-shadow';
    companionShadowEl.setAttribute('aria-hidden', 'true');
    companionShadowEl.hidden = true;
    root.appendChild(companionShadowEl);

    // お供は体の揺れとは別に、少し遅れて付いてくる
    const companionEl = document.createElement('span');
    companionEl.className = 'urouro-companion';
    companionEl.setAttribute('aria-hidden', 'true');
    companionEl.hidden = true;
    root.appendChild(companionEl);

    const nameEl = document.createElement('span');
    nameEl.className = 'urouro-name';
    // βマーク: ベータ広場から来てる人の印。名前の後ろに小さく出す。
    // ピルの外側に絶対配置するので、チップの出入りで名前テキストの
    // 左端もピルの幅も動かない（チカチカ感を出さない）。
    // 吹き出し（上）・周回リアクション（頭まわり）とは場所が分かれる。
    // グリフは CSS の ::before で描き、名前の textContent を汚さない
    const betaChipEl = document.createElement('span');
    betaChipEl.className = 'urouro-beta-chip';
    betaChipEl.setAttribute('aria-hidden', 'true');
    betaChipEl.hidden = true;
    const nameTextEl = document.createElement('span');
    nameTextEl.className = 'urouro-name-text';
    // うろずもう中表示: 名前ピルの下に小さく絶対配置するので、
    // 名前の幅・位置は動かない。対戦中／順番待ちの人だけに出る
    const sumoStatusEl = document.createElement('span');
    sumoStatusEl.className = 'urouro-sumo-status';
    sumoStatusEl.setAttribute('aria-hidden', 'true');
    sumoStatusEl.hidden = true;
    nameEl.appendChild(nameTextEl);
    nameEl.appendChild(betaChipEl);
    nameEl.appendChild(sumoStatusEl);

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
      faceEl: face,
      faceWrapEl: faceWrap,
      faceOutlineEl: faceOutline,
      faceOutlinePathEl: faceOutlinePath,
      faceOutlineEdgeEl: faceOutlineEdge,
      fallbackEl,
      nameEl,
      nameTextEl,
      betaChipEl,
      sumoStatusEl,
      shadow,
      bodyParts,
      lastSpeechEventId: null,
      lastSpeechReason: null,
      lastDisplayName: '',
      lastPictureUrl: '',
      lastProfileCheckAt: Date.now(),
      currentAvatarRef: av,
      orbiterEls: new Map(),
      equipEls: { head: equipHead, hand: equipHand },
      companionEl,
      companionShadowEl,
      armSvg,
      armPath,
      armOutline,
      companionOffset: { x: 0, y: 0 },
      lastCompanionId: '',
      lastEquipKey: '',
      lastFaceFrame: ''
    };

    bubble.addEventListener('click', (e) => {
      e.stopPropagation();
      // おみくじの吹き出しは投稿ではないので、タップではプロフィールを開く
      if (entry.currentAvatarRef?.speech?.reason === 'omikuji') {
        if (typeof this.callbacks.onOpenProfile === 'function') {
          this.callbacks.onOpenProfile(av.pubkey);
        }
        return;
      }
      const targetEv = entry.currentAvatarRef?.speech?.event || entry.currentAvatarRef?.lastEvent;
      if (targetEv && typeof this.callbacks.onOpenEvent === 'function') {
        this.callbacks.onOpenEvent(targetEv);
      } else if (typeof this.callbacks.onOpenProfile === 'function') {
        this.callbacks.onOpenProfile(av.pubkey);
      }
    });

    charBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof this.callbacks.onAvatarTap === 'function'
        && this.callbacks.onAvatarTap(av.pubkey)) return;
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

  _syncOrbiters(entry, av, bodyOffsetY) {
    const orbiters = Array.isArray(av.orbiters) ? av.orbiters : [];
    const activeIds = new Set(orbiters.map(o => o.id));
    for (const [id, el] of entry.orbiterEls.entries()) {
      if (!activeIds.has(id)) {
        try { el.remove(); } catch (_e) { }
        entry.orbiterEls.delete(id);
      }
    }
    const centerY = -70 + bodyOffsetY;
    // 混雑時は新しいものから上限まで描く（古いものは隠すだけ）
    const renderLimit = orbiterRenderLimitFor(this._avatarCount, this._maxAvatars);
    const renderFrom = Math.max(0, orbiters.length - renderLimit);
    orbiters.forEach((orb, orbIndex) => {
      let el = entry.orbiterEls.get(orb.id);
      if (!el) {
        el = document.createElement('span');
        el.className = 'urouro-orbiter';
        el.setAttribute('aria-hidden', 'true');
        el.appendChild(renderVisualNode(orb.visual, 'urouro-orbiter-img', 'urouro-orbiter-emoji'));
        entry.root.appendChild(el);
        entry.orbiterEls.set(orb.id, el);
      }
      if (orbIndex < renderFrom) {
        writeStyleCached(el, 'display', 'none');
        return;
      }
      writeStyleCached(el, 'display', '');
      const angle = (av.orbitSpin || 0) + orb.offset;
      const depth = Math.sin(angle); // 1 = 手前, -1 = 奥
      const x = Math.cos(angle) * 30;
      const y = centerY + depth * 8;
      const appear = Math.min(1, orb.ageMs / 260);
      const remain = orb.durationMs - orb.ageMs;
      const fade = Math.min(1, Math.max(0, remain / 900));
      const scale = (0.78 + 0.22 * (depth + 1) / 2) * (0.4 + 0.6 * appear);
      writeStyleCached(el, 'opacity', ((0.7 + 0.3 * (depth + 1) / 2) * fade).toFixed(3));
      writeStyleCached(el, 'zIndex', depth >= 0 ? '2' : '-1');
      writeStyleCached(el, 'transform', `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -50%) scale(${scale.toFixed(3)})`);
    });
  }

  /** 装備オーバーレイの同期（絵文字・位置はカタログの render 指定） */
  _syncEquipment(entry, av) {
    const faceFrame = av.faceFrame || 'square';
    if (entry.faceEl && entry.lastFaceFrame !== faceFrame) {
      entry.lastFaceFrame = faceFrame;
      entry.faceEl.className = `urouro-face is-${faceFrame}`;
      if (entry.faceOutlineEl && entry.faceOutlinePathEl) {
        const outlinePath = FACE_FRAME_OUTLINE_PATHS[faceFrame];
        // SVG要素は hidden プロパティが属性に反映されないので属性で切り替える
        if (outlinePath) entry.faceOutlineEl.removeAttribute('hidden');
        else entry.faceOutlineEl.setAttribute('hidden', '');
        if (outlinePath) {
          entry.faceOutlinePathEl.setAttribute('d', outlinePath);
          if (entry.faceOutlineEdgeEl) entry.faceOutlineEdgeEl.setAttribute('d', outlinePath);
        }
      }
    }
    const equipped = av.equipment || {};
    const weather = this.stageEl.dataset.weather || 'clear';
    const umbrellaOpen = equipped.hand === 'umbrella' && (weather === 'rain' || weather === 'snow');
    // バッジを手に持っている場合は画像の解決状態もキーに含める
    // （解決が進んだら描き直す。読めない間は🏅で代用）
    const badgeRef = isBadgeHandRef(equipped.hand) ? equipped.hand : '';
    const badgeMedal = equipped.hand === BADGE_MEDAL_HAND;
    const badgeUrl = badgeRef && this.callbacks.resolveBadgeImage
      ? (this.callbacks.resolveBadgeImage(badgeRef) || '')
      : '';
    const key = `${equipped.head || ''}|${equipped.hand || ''}|${equipped.companion || ''}|${av.facing}|${umbrellaOpen ? 'open' : ''}|${badgeUrl}`;
    if (entry.lastEquipKey === key) return;
    entry.lastEquipKey = key;

    for (const slot of ['head', 'hand']) {
      const el = entry.equipEls[slot];
      if (slot === 'hand' && (badgeRef || badgeMedal)) {
        el.hidden = false;
        el.className = 'urouro-equip is-hand is-badge';
        el.style.fontSize = '28px';
        el.replaceChildren();
        if (badgeRef && badgeUrl) {
          const img = document.createElement('img');
          img.className = 'urouro-equip-img';
          img.src = badgeUrl;
          img.alt = '';
          img.loading = 'lazy';
          img.addEventListener('error', () => {
            // 画像が読めなければ🏅に差し替える
            el.replaceChildren();
            el.textContent = '🏅';
          }, { once: true });
          el.appendChild(img);
        } else {
          el.textContent = '🏅';
        }
        const sideX = av.facing * 30;
        el.style.transform = `translate(calc(-50% + ${sideX}px), calc(50% + 0px)) rotate(${6 * av.facing}deg) scaleX(${av.facing})`;
        continue;
      }
      const item = getUrouroItem(equipped[slot]);
      if (!item || item.slot !== slot) {
        el.hidden = true;
        el.textContent = '';
        continue;
      }
      const r = item.render || {};
      el.hidden = false;
      if (item.draw) {
        // 年末宝くじの券は描画で色分けする（絵文字では金銀銅が出せない）
        el.innerHTML = item.draw.startsWith('sumo-') ? sumoHatSvg(item.draw) : lotteryTicketSvg(item.draw);
      } else {
        el.textContent = item.emoji;
      }
      el.className = `urouro-equip is-${slot} is-${item.id}`;
      el.style.fontSize = `${r.size || 28}px`;
      el.style.width = item.draw && item.draw.startsWith('sumo-') ? `${r.size || 48}px` : '';
      if (slot === 'head') {
        el.style.transform = `translate(calc(-50% + ${r.dx || 0}px), calc(50% + ${r.dy || 0}px)) rotate(${r.rotate || 0}deg)`;
      } else if (umbrellaOpen) {
        // 雨・雪のときだけ頭上で開く
        el.classList.add('is-open');
        el.style.fontSize = '52px';
        el.style.setProperty('--umbrella-x', `${av.facing * 9}px`);
        el.style.transform = 'translate(calc(-50% + var(--umbrella-x, 0px)), 50%)';
      } else {
        const sideX = av.facing * 30 + (r.dx || 0) * av.facing;
        // 風船は紐が体側に来るよう反転する
        const isWindows = typeof navigator !== 'undefined' && /Windows/.test(navigator.userAgent || '');
        const flipX = item.id === 'balloon' && !isWindows ? -av.facing : av.facing;
        el.style.transform = `translate(calc(-50% + ${sideX}px), calc(50% + ${r.dy || 0}px)) rotate(${(r.rotate || 0) * av.facing}deg) scaleX(${flipX})`;
      }
    }
  }

  /** バッジ画像の解決が進んだときに手持ち描画をやり直す */
  refreshBadgeHands() {
    for (const entry of this.avatarEntries.values()) {
      entry.lastEquipKey = '';
    }
  }

  /** 通常腕の表示はここだけで書く（リード腕とダッシュ腕の競合を防ぐ） */
  _syncNormalArmVisibility(entry, av, companionKind) {
    if (!entry.bodyParts) return;
    const visibility = computeNormalArmVisibility({
      facing: av.facing,
      companionKind,
      dashDirection: dashArmDirection(av)
    });
    writeStyleCached(entry.bodyParts.armL, 'display', visibility.leftHidden ? 'none' : '');
    writeStyleCached(entry.bodyParts.armR, 'display', visibility.rightHidden ? 'none' : '');
  }

  /** お供の追従（進行方向の逆側に、少し遅れて付いてくる） */
  _syncCompanion(entry, av, nowMs = Date.now()) {
    const equipped = av.equipment || {};
    const item = getUrouroItem(equipped.companion);
    const el = entry.companionEl;
    if (!item || item.slot !== 'companion') {
      el.hidden = true;
      if (entry.companionShadowEl) entry.companionShadowEl.hidden = true;
      if (entry.armSvg) { entry.armSvg.hidden = true; writeStyleCached(entry.armSvg, 'display', 'none'); }
      this._syncNormalArmVisibility(entry, av, 'none');
      entry.lastCompanionId = '';
      entry.companionWorld = null;
      entry.companionLift = { height: 0, velocity: 0 };
      entry.companionYanked = false;
      entry.companionLeashSag = null;
      return;
    }
    if (entry.lastCompanionId !== item.id) {
      entry.lastCompanionId = item.id;
      el.textContent = item.emoji;
      el.style.fontSize = `${(item.render && item.render.size) || 26}px`;
      entry.companionOffset = { x: -av.facing * 36, y: 0 };
      entry.companionWorld = null;
      entry.companionLift = { height: 0, velocity: 0 };
      entry.companionYanked = false;
      entry.companionLeashSag = null;
    }
    if (el.hidden) el.hidden = false;
    const flying = item.id === 'bird' || item.id === 'owl';
    // 紐／ダッシュで伸びた腕が出てる側の通常腕は消す（手が3本に見えないように）
    this._syncNormalArmVisibility(entry, av, flying ? 'flying' : 'ground');
    // お供自身もうろうろする: 数秒ごとに目標位置を少しずらす
    let wander = entry.companionWander;
    if (!wander) wander = entry.companionWander = { x: 0, y: 0, nextAt: 0 };
    if (nowMs >= wander.nextAt) {
      wander.x = (Math.random() * 2 - 1) * 22;
      wander.y = flying ? (Math.random() * 2 - 1) * 10 : (Math.random() * 2 - 1) * 5;
      wander.nextAt = nowMs + 2600 + Math.random() * 3600;
    }
    const targetX = -av.facing * 42 + wander.x;
    const targetY = (flying ? -36 : 0) + wander.y;
    const off = entry.companionOffset;
    const speed = Math.hypot(av.vx, av.vy);
    const now = nowMs;
    // 生き物っぽい間: たまに立ち止まってからダッシュで追いつく／止まってる時に反対を向く
    let mood = entry.companionMood;
    if (!mood) {
      mood = entry.companionMood = { kind: 'follow', until: 0, nextAt: now + 6000 + Math.random() * 8000 };
    }
    if (mood.kind === 'follow' && now >= mood.nextAt) {
      if (speed > 6 && Math.random() < 0.6) {
        mood.kind = 'pause';
        mood.until = now + 900 + Math.random() * 1600;
      } else if (speed <= 6) {
        mood.kind = 'look';
        mood.until = now + 1400 + Math.random() * 1800;
      } else {
        mood.nextAt = now + 3000 + Math.random() * 4000;
      }
    } else if ((mood.kind === 'pause' || mood.kind === 'look') && now >= mood.until) {
      mood.kind = mood.kind === 'pause' ? 'dash' : 'follow';
      mood.nextAt = now + 7000 + Math.random() * 9000;
    } else if (mood.kind === 'dash' && Math.hypot(targetX - off.x, targetY - off.y) < 8) {
      mood.kind = 'follow';
    }
    // ゴムバンド: ワールド座標のバネで引っ張られる。速度上限があるので
    // 走るとスタートが遅れて、紐に引っ張られて付いてくる感じになる
    let world = entry.companionWorld;
    if (!world) {
      world = entry.companionWorld = { x: av.x + off.x, y: av.y + off.y, vx: 0, vy: 0 };
    }
    const tx = av.x + targetX;
    const ty = av.y + targetY;
    // 腕の付け根（リード距離と引っ張られ判定に使う）
    const tiltRad = ((entry.bodyTilt || 0) * Math.PI) / 180;
    const bodyHalf = ((entry.bodyParts && entry.bodyParts.width) || 24) / 2;
    const armStartX = -av.facing * Math.max(4, bodyHalf + 3) + Math.sin(tiltRad) * 17;
    const armStartY = -15 + (entry.bodyOffsetY || 0);
    // 置いていかれてリードが張り切ったら「ピョーン」と引っ張られて飛んでくる。
    // 判定は移動前の距離で、抜ける距離を短くしてちらつきを防ぐ
    const preArmDistance = Math.hypot(off.x - armStartX, (off.y - 14) - armStartY);
    entry.companionYanked = nextCompanionYankState(entry.companionYanked, preArmDistance);
    const yanked = entry.companionYanked;
    const spring = yanked ? 0.08
      : mood.kind === 'pause' ? 0.004 : mood.kind === 'dash' ? 0.05 : 0.016;
    world.vx = (world.vx + (tx - world.x) * spring) * 0.86;
    world.vy = (world.vy + (ty - world.y) * spring) * 0.86;
    const maxSpeed = yanked ? 560 : mood.kind === 'dash' ? 150 : 64;
    const wsp = Math.hypot(world.vx, world.vy);
    const frameCap = maxSpeed / 30;
    if (wsp > frameCap) {
      world.vx *= frameCap / wsp;
      world.vy *= frameCap / wsp;
    }
    world.x += world.vx;
    world.y += world.vy;
    off.x = world.x - av.x;
    off.y = world.y - av.y;
    const bob = flying
      ? Math.sin(now / 280) * 3
      : ((speed > 6 || mood.kind === 'dash') ? -Math.abs(Math.sin(av.walkPhase * 1.4)) * 3.5 : 0);
    // アバターが跳んだら、お供も少し遅れて跳ぶ（浮遊系はふわっと浮く程度）
    const jumpHeight = this.reducedMotion
      ? 0
      : computeCompanionJumpHeight(av.action, now, flying);
    // 腕の付け根と、浮き上がる前のお供の位置からゴムバンドの張り具合を見る。
    // 張りが強いと地上お供が少し持ち上がり、抜けると落ちてくる。
    // 引っ張られ飛行中は距離に応じた高い弧を目標にし、近づくと下りてくる
    const armDistance = Math.hypot(off.x - armStartX, (off.y + bob - 14) - armStartY);
    if (!entry.companionLift) entry.companionLift = { height: 0, velocity: 0 };
    if (flying || this.reducedMotion) {
      entry.companionLift.height = 0;
      entry.companionLift.velocity = 0;
    } else {
      const liftTarget = yanked
        ? Math.max(computeCompanionLiftTarget(armDistance), computeCompanionYankLiftTarget(armDistance))
        : computeCompanionLiftTarget(armDistance);
      stepCompanionLift(entry.companionLift, liftTarget);
    }
    const vertical = bob - jumpHeight - entry.companionLift.height;
    // 絵文字の既定向き（render.face）に合わせて、進行方向（飼い主のほう）を向くよう反転する。
    // ねこ・いぬ・ことりは左向き、かたつむりは右向き、ふくろう・雪だるまは正面。
    const render = item.render || {};
    const nativeFace = (IS_APPLE && render.faceApple) || render.face || 'left';
    let flip = nativeFace === 'right' ? av.facing : -av.facing;
    if (mood.kind === 'look') flip = -flip;
    if (yanked && Math.abs(tx - world.x) > 4) {
      // 飛んでいく先（飼い主のほう）を向く
      const dir = tx > world.x ? 1 : -1;
      flip = nativeFace === 'right' ? dir : -dir;
    }
    writeStyleCached(el, 'transform', `translate(${off.x.toFixed(1)}px, ${(off.y + vertical).toFixed(1)}px) translate(-50%, -100%) scaleX(${flip})`);
    // 地上・浮遊どちらのお供にも地面影を出す。X はお供に合わせ、
    // Y は浮遊系ならアバターの足元、地上系ならお供の足元の地面に残す。
    // reduced-motion では上下動を影の濃淡・大きさに反映しない。
    if (entry.companionShadowEl) {
      const shadowEl = entry.companionShadowEl;
      if (shadowEl.hidden) shadowEl.hidden = false;
      const altitude = flying
        ? -(off.y + (this.reducedMotion ? 0 : vertical))
        : (this.reducedMotion ? 0 : -vertical);
      const shadow = computeFlyingCompanionShadow(altitude);
      const groundY = (flying ? 0 : off.y) + shadow.groundOffsetY;
      writeStyleCached(shadowEl, 'opacity', shadow.opacity.toFixed(3));
      writeStyleCached(shadowEl, 'transform', `translate(${off.x.toFixed(1)}px, ${groundY.toFixed(1)}px) translate(-50%, -50%) scale(${shadow.scale.toFixed(3)})`);
    }
    // 腕: 体の横からお供へ。通常は近いほど下へ撓み、引っ張られ飛行で
    // 緩んでくると上へ膨らむ。浮遊系は引っ張らない
    if (entry.armSvg && flying) {
      if (!entry.armSvg.hidden) entry.armSvg.hidden = true;
      writeStyleCached(entry.armSvg, 'display', 'none');
      entry.companionLeashSag = null;
    } else if (entry.armSvg) {
      const sx = armStartX;
      const sy = armStartY;
      const ex = off.x;
      const ey = off.y + vertical - 14;
      const dist = Math.hypot(ex - sx, ey - sy);
      // 引っ張られ判定と同じ「持ち上がる前の距離」で緩み具合を見る。
      // 持ち上がり自体で距離が伸びて膨らみが消えるのを防ぐため
      const sagTarget = computeCompanionLeashSagTarget({
        distancePx: yanked ? armDistance : dist,
        yanked,
        liftHeightPx: entry.companionLift.height,
        reducedMotion: this.reducedMotion
      });
      if (!entry.companionLeashSag) {
        entry.companionLeashSag = { offset: sagTarget, velocity: 0 };
      } else if (this.reducedMotion) {
        entry.companionLeashSag.offset = sagTarget;
        entry.companionLeashSag.velocity = 0;
      } else {
        stepCompanionLeashSag(entry.companionLeashSag, sagTarget);
      }
      const mx = (sx + ex) / 2;
      const my = (sy + ey) / 2 + entry.companionLeashSag.offset;
      // 座標を0.5px刻みに丸め、止まっている紐は書き直さない
      const q = (v) => (Math.round(v * 2) / 2).toFixed(1);
      const d = `M ${q(sx)} ${q(sy)} Q ${q(mx)} ${q(my)} ${q(ex)} ${q(ey)}`;
      if (entry.lastLeashD !== d) {
        entry.lastLeashD = d;
        entry.armPath.setAttribute('d', d);
        entry.armOutline.setAttribute('d', d);
      }
      if (entry.armSvg.hidden) entry.armSvg.hidden = false;
      writeStyleCached(entry.armSvg, 'display', '');
    }
  }

  _attachTransientFx(el, fallbackMs, { matchSelf = false, maxCount = 24 } = {}) {
    if (!this.fxLayer) return;
    if (!Array.isArray(this._transientFxEls)) this._transientFxEls = [];
    let cleaned = false;
    let tid = null;
    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      if (tid != null) {
        clearTimeout(tid);
        this._fxTimers.delete(tid);
        tid = null;
      }
      const idx = this._transientFxEls.indexOf(el);
      if (idx >= 0) this._transientFxEls.splice(idx, 1);
      try { el.remove(); } catch (_e) { }
    };
    el._fxCleanup = cleanup;
    el.addEventListener('animationend', (e) => {
      if (matchSelf && e.target !== el) return;
      cleanup();
    });
    tid = setTimeout(cleanup, fallbackMs);
    this._fxTimers.add(tid);
    this.fxLayer.appendChild(el);
    this._transientFxEls.push(el);
    while (this._transientFxEls.length > maxCount) {
      const oldest = this._transientFxEls[0];
      if (oldest && typeof oldest._fxCleanup === 'function') {
        oldest._fxCleanup();
      } else {
        this._transientFxEls.shift();
        try { oldest?.remove?.(); } catch (_e) { }
      }
    }
  }

  /** 花火を3発、少しずらして打ち上げる */
  _launchFireworks(x, y) {
    const colors = ['#f472b6', '#fbbf24', '#38bdf8', '#a78bfa', '#34d399', '#fb7185'];
    for (let burst = 0; burst < 3; burst++) {
      const bx = x + (burst - 1) * 70 + (Math.random() * 30 - 15);
      const by = Math.max(70, y - 190 - burst * 26 + (Math.random() * 24 - 12));
      const color = colors[Math.floor(Math.random() * colors.length)];
      const tid = setTimeout(() => {
        this._fxTimers.delete(tid);
        if (!this.fxLayer) return;
        const wrap = document.createElement('div');
        wrap.className = 'urouro-firework';
        wrap.style.left = `${bx.toFixed(0)}px`;
        wrap.style.top = `${by.toFixed(0)}px`;
        for (let i = 0; i < 26; i++) {
          const p = document.createElement('span');
          p.className = 'urouro-firework-particle';
          const angle = (i / 26) * Math.PI * 2 + Math.random() * 0.2;
          const dist = 52 + Math.random() * 46;
          p.style.setProperty('--fw-x', `${(Math.cos(angle) * dist).toFixed(0)}px`);
          p.style.setProperty('--fw-y', `${(Math.sin(angle) * dist).toFixed(0)}px`);
          p.style.background = i % 4 === 0 ? '#fff7ed' : color;
          wrap.appendChild(p);
        }
        this._attachTransientFx(wrap, 2200, { matchSelf: true });
      }, burst * 420);
      this._fxTimers.add(tid);
    }
  }

  /** クラッカーの紙吹雪を頭上から舞わせる */
  _launchCracker(x, y) {
    if (!this.fxLayer) return;
    const colors = ['#f472b6', '#fbbf24', '#38bdf8', '#a78bfa', '#34d399', '#fb7185', '#facc15'];
    const wrap = document.createElement('div');
    wrap.className = 'urouro-cracker';
    wrap.style.left = `${x.toFixed(0)}px`;
    wrap.style.top = `${(y - 96).toFixed(0)}px`;
    for (let i = 0; i < 38; i++) {
      const p = document.createElement('span');
      p.className = 'urouro-cracker-piece';
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.0;
      const dist = 46 + Math.random() * 86;
      p.style.setProperty('--cr-x', `${(Math.cos(angle) * dist).toFixed(0)}px`);
      p.style.setProperty('--cr-y', `${(Math.sin(angle) * dist).toFixed(0)}px`);
      p.style.setProperty('--cr-rot', `${(Math.random() * 540 - 270).toFixed(0)}deg`);
      p.style.background = colors[Math.floor(Math.random() * colors.length)];
      p.style.animationDelay = `${(Math.random() * 0.12).toFixed(2)}s`;
      wrap.appendChild(p);
    }
    this._attachTransientFx(wrap, 2600, { matchSelf: true });
  }

  /** 流れ星を空に流す（位置はその場のランダムでよい） */
  showShootingStar() {
    if (!this.fxLayer) return;
    const el = document.createElement('div');
    el.className = 'urouro-shooting-star';
    const width = this.stageEl ? this.stageEl.clientWidth : 600;
    el.style.left = `${(width * (0.35 + Math.random() * 0.5)).toFixed(0)}px`;
    el.style.top = `${(36 + Math.random() * 70).toFixed(0)}px`;
    this._attachTransientFx(el, 2200);
  }

  /** 拾った瞬間のきらめき＋アイテム名 */
  showPickup(x, y, emoji, label) {
    if (!this.symbolEls) this.symbolEls = [];
    const el = document.createElement('div');
    el.className = 'urouro-pickup-label';
    el.textContent = `${emoji} ${label}`;
    el.style.left = `${x.toFixed(0)}px`;
    el.style.top = `${(y - 92).toFixed(0)}px`;
    el.addEventListener('animationend', () => {
      try { el.remove(); } catch (_e) { }
      const idx = this.symbolEls.indexOf(el);
      if (idx >= 0) this.symbolEls.splice(idx, 1);
    });
    this.fxLayer.appendChild(el);
    this.symbolEls.push(el);
    while (this.symbolEls.length > 60) {
      const old = this.symbolEls.shift();
      try { old.remove(); } catch (_e) { }
    }
  }

  /**
   * エンジン状態を DOM に同期する
   * @param {import('./urouro-engine.js').UrouroEngine} engine
   */
  // うろずもうの在席表示（対戦中／順番待ち）。観戦者は合図が無いので出ない
  setSumoStatus(status) {
    this._sumoStatus = status instanceof Map ? status : new Map(Object.entries(status || {}));
  }

  sync(engine) {
    if (!engine) return;
    const nowMs = Date.now();
    this._syncFrame = (this._syncFrame || 0) + 1;
    this._avatarCount = engine.avatars.size;
    this._maxAvatars = engine.maxAvatars;
    const crowded = isCrowdedPlaza(this._avatarCount, this._maxAvatars);
    if (crowded !== this._crowded) {
      this._crowded = crowded;
      this._applySkyParticleCrowd();
    }
    this._syncSkyCanvas(engine, nowMs);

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

      // 初期表示でプロフィール取得が間に合わなかったアバターは、
      // 取得完了後にここで拾ってアイコン・名前を反映する（500ms間引き）。
      // 他のタブが先に取得を始めた場合、完了通知は広場に来ないため。
      if (!entry.lastPictureUrl) {
        const nowCheck = Date.now();
        if (!entry.lastProfileCheckAt || nowCheck - entry.lastProfileCheckAt >= 500) {
          entry.lastProfileCheckAt = nowCheck;
          this._applyProfileToEntry(entry, av.pubkey);
        }
      }

      const scale = 0.72 + 0.28 * av.enterProgress;
      writeStyleCached(entry.root, 'transform', `translate3d(${av.x.toFixed(1)}px, ${av.y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`);
      writeStyleCached(entry.root, 'opacity', av.opacity.toFixed(3));
      writeStyleCached(entry.root, 'zIndex', String(Math.round(av.y / 8) * 8 + (av.speech ? 25 : 0)));

      const speed = Math.hypot(av.vx, av.vy);
      const isWalking = speed > 6;
      this._spawnFootprint(av, entry);
      const walkBob = isWalking ? -Math.abs(Math.sin(av.walkPhase)) * 3.4 : 0;
      const walkTilt = isWalking ? Math.sin(av.walkPhase) * 3.2 : 0;
      const hopY = av.hopTimer > 0 ? -Math.sin((av.hopTimer / 380) * Math.PI) * 12 : 0;

      // 広場アクションの見た目
      const act = (av.action && av.action.until > nowMs) ? av.action : null;
      let actionY = 0;
      let actionTilt = 0;
      let armOverrideL = null;
      let armOverrideR = null;
      if (act) {
        const t = (nowMs - act.startedAt) / 1000;
        if (act.type === 'jump') {
          const progress = Math.min(1, (nowMs - act.startedAt) / (act.until - act.startedAt));
          actionY = -Math.sin(progress * Math.PI) * 36;
        } else if (act.type === 'dance') {
          actionY = -Math.abs(Math.sin(t * 6.2)) * 8;
          actionTilt = Math.sin(t * 6.2) * 9;
          armOverrideL = 120 - Math.sin(t * 6.2) * 45;
          armOverrideR = -120 + Math.sin(t * 6.2) * 45;
        } else if (act.type === 'highfive') {
          // 成立の瞬間にふたりで跳ねて、頂点でハイタッチする
          const progress = Math.min(1, (nowMs - act.startedAt) / 700);
          actionY = -Math.sin(progress * Math.PI) * 36;
          armOverrideL = 140;
          armOverrideR = -140;
        } else if (act.type === 'wave') {
          // 空いてる手（お供の紐と反対側）を横に伸ばして揺らす
          const sway = Math.sin(nowMs / 90) * 24;
          if (av.facing > 0) armOverrideR = -82 - sway;
          else armOverrideL = 82 + sway;
        } else if (act.type === 'cracker') {
          armOverrideL = 140;
          armOverrideR = -140;
          if (entry.lastCrackerAt !== act.startedAt) {
            entry.lastCrackerAt = act.startedAt;
            this._launchCracker(av.x, av.y);
          }
        } else if (act.type === 'firework') {
          armOverrideL = 140;
          armOverrideR = -140;
          if (entry.lastFireworkAt !== act.startedAt) {
            entry.lastFireworkAt = act.startedAt;
            this._launchFireworks(av.x, av.y);
          }
        } else if (act.type === 'omikuji') {
          // おみくじ箱を振る: 最初の約0.9秒だけ両手を上げて小刻みに揺れる
          const elapsed = nowMs - act.startedAt;
          if (elapsed < 900) {
            const shake = Math.sin(nowMs / 45) * 5;
            actionTilt = shake;
            armOverrideL = 130 + shake * 2;
            armOverrideR = -130 - shake * 2;
          }
        }
      }
      if (av.state === 'coin_dash') {
        // アンカー直線移動: 進行方向へ身を傾け、先行する腕を伸ばす
        // （腕そのものの伸びは canvas 側で目標まで引く）
        actionTilt = Math.max(-12, Math.min(12, av.vx * 0.045));
        if (av.facing > 0) armOverrideR = -92;
        else armOverrideL = 92;
      }
      const totalY = walkBob + hopY + actionY;
      this._spawnActionSymbol(av, entry, act, nowMs);
      this._spawnEatSymbol(av, entry, nowMs);

      writeStyleCached(entry.bodyWrap, 'transform', `translateY(${totalY.toFixed(1)}px) rotate(${(walkTilt + actionTilt).toFixed(2)}deg)`);
      entry.bodyOffsetY = totalY;
      entry.bodyTilt = walkTilt + actionTilt;
      // アクション後30秒、名前の背景色が変わる（最後の10秒で戻っていく）
      if (entry.nameEl) {
        const remain = (av.touchedUntil || 0) - nowMs;
        const strength = remain > 0 ? Math.min(1, remain / 10_000) : 0;
        writeStyleCached(entry.nameEl, '--urouro-touch', strength.toFixed(3));
      }
      // βマーク: ベータ起源の合図が期限内なら出す。本番合図が直近なら
      // 消えずに薄くなり（ベータ在席はほんのり残る）、期限の最後2秒で
      // さらに薄くなって消える。濃さの切り替えはなめらかに寄せる
      if (entry.betaChipEl) {
        const betaRemain = (av.betaMarkUntil || 0) - nowMs;
        if (betaRemain > 0) {
          // 濃さ（濃い／薄い）だけなめらかに寄せ、期限フェードは遅れなく掛ける
          const base = betaMarkDimmed(av, nowMs) ? BETA_MARK_DIM_OPACITY : 1;
          if (entry.betaChipEl.hidden) {
            entry.betaChipEl.hidden = false;
            entry._betaChipBase = base;
          } else {
            const dt = Math.max(0, nowMs - (entry._betaChipAt ?? nowMs));
            const k = 1 - Math.exp(-dt / 120);
            entry._betaChipBase = (entry._betaChipBase ?? base) + (base - (entry._betaChipBase ?? base)) * k;
            if (Math.abs(base - entry._betaChipBase) < 0.001) entry._betaChipBase = base;
          }
          entry._betaChipAt = nowMs;
          const opacity = entry._betaChipBase * Math.min(1, betaRemain / 2_000);
          writeStyleCached(entry.betaChipEl, 'opacity', opacity.toFixed(3));
        } else if (!entry.betaChipEl.hidden) {
          entry.betaChipEl.hidden = true;
          entry._betaChipBase = null;
          entry._betaChipAt = null;
        }
      }
      if (entry.sumoStatusEl) {
        const status = this._sumoStatus.get(av.pubkey) || '';
        const key = status === 'fighting' ? 'urouro.sumo.plazaFighting'
          : status === 'waiting' ? 'urouro.sumo.plazaWaiting' : '';
        const translated = key ? t(key) : '';
        const label = !key ? '' : (translated && translated !== key ? translated
          : (status === 'fighting' ? 'うろずもう中…' : 'うろずもう待ち…'));
        if (entry._sumoStatusLabel !== label) {
          entry._sumoStatusLabel = label;
          entry.sumoStatusEl.textContent = label;
          entry.sumoStatusEl.hidden = !label;
          entry.sumoStatusEl.classList.toggle('is-waiting', status === 'waiting');
        }
      }
      this._syncEquipment(entry, av);
      this._syncCompanion(entry, av, nowMs);

      // 手足のてくてくアニメーション
      const stride = isWalking ? Math.sin(av.walkPhase) : 0;
      const footLiftL = isWalking ? Math.max(0, stride) * -2.6 : 0;
      const footLiftR = isWalking ? Math.max(0, -stride) * -2.6 : 0;
      const armSwing = isWalking ? stride * 12 : 0;
      writeAttrCached(entry.bodyParts.footL, 'transform', `translate(0 ${footLiftL.toFixed(2)})`);
      writeAttrCached(entry.bodyParts.footR, 'transform', `translate(0 ${footLiftR.toFixed(2)})`);
      applyBodyWidth(entry.bodyParts, av.bodyWidth);
      // 待機中は左右別々にゆらゆら。たまに片手を伸ばして揺らす
      let idleL = 0;
      let idleR = 0;
      entry.idleStretchL = 1;
      entry.idleStretchR = 1;
      if (!isWalking) {
        if (entry.idleSeed == null) {
          entry.idleSeed = (av.pubkey || '').split('').reduce((a, c) => a + c.charCodeAt(0), 0);
        }
        const seed = entry.idleSeed;
        const tSec = nowMs / 1000;
        idleL = Math.sin(tSec * 1.7 + seed) * 7;
        idleR = Math.sin(tSec * 1.3 + seed * 1.7) * 7;
        const cyclePos = tSec + seed % 5;
        const cycle = cyclePos % 7;
        if (cycle < 2.4) {
          const lift = Math.sin((cycle / 2.4) * Math.PI);
          const sway = Math.sin(tSec * 5 + seed) * 14 * lift;
          const compId = av.equipment && av.equipment.companion;
          const hasLeash = !!compId && compId !== 'bird' && compId !== 'owl';
          const freeLeft = av.facing < 0;
          const pattern = (Math.floor(cyclePos / 7) + seed) % 4;
          if (pattern === 2 && !hasLeash) {
            // 両手ウェーブ
            idleL = 78 * lift + Math.sin(tSec * 5 + seed) * 20 * lift;
            idleR = -78 * lift - Math.sin(tSec * 5 + seed + Math.PI) * 20 * lift;
          } else if (pattern === 3 && !hasLeash) {
            // タコみたいに両手グニャグニャ
            idleL = 70 * lift + Math.sin(tSec * 3.1 + seed) * 30 * lift;
            idleR = -70 * lift + Math.sin(tSec * 2.7 + seed * 2) * 30 * lift;
            entry.idleStretchL = 1 + lift * 1.2;
            entry.idleStretchR = 1 + lift * 1.2;
          } else {
            const raiseLeft = hasLeash ? freeLeft : seed % 2 === 0;
            const long = pattern === 1;
            if (raiseLeft) {
              idleL = 78 * lift + sway * (long ? 1.6 : 1);
              if (long) entry.idleStretchL = 1 + lift * 2;
            } else {
              idleR = -78 * lift + sway * (long ? 1.6 : 1);
              if (long) entry.idleStretchR = 1 + lift * 2;
            }
          }
        }
      }
      const armL = armOverrideL !== null ? armOverrideL : armSwing + idleL;
      const armR = armOverrideR !== null ? armOverrideR : -armSwing + idleR;
      const armLenL = (11 + Math.abs(Math.sin(armL * Math.PI / 180)) * 12) * (entry.idleStretchL || 1);
      const armLenR = (11 + Math.abs(Math.sin(armR * Math.PI / 180)) * 12) * (entry.idleStretchR || 1);
      const waveL = Math.min(4.5, Math.max(0, (armLenL - 14) * 0.16));
      const waveR = Math.min(4.5, Math.max(0, (armLenR - 14) * 0.16));
      // 混雑時は腕の形の更新を間引く（体の移動は毎フレームのまま）。
      // アクション中の腕（手を振る等）は反応が鈍らないよう毎フレーム更新する。
      // 間引きの位相は人ごとにずらし、全員の腕が同じフレームに集中しないようにする。
      const armStride = armUpdateStrideFor(this._avatarCount, this._maxAvatars);
      const armPhase = entry.armPhaseOffset ?? (entry.armPhaseOffset = (parseInt(av.pubkey.slice(0, 2), 16) || 0) % 3);
      const armDue = armStride <= 1 || (this._syncFrame + armPhase) % armStride === 0;
      if (armDue || armOverrideL !== null) {
        setArmPath(entry.bodyParts.armLParts, entry.bodyParts.armPivotL, armL, armLenL, waveL, nowMs / 130);
      }
      if (armDue || armOverrideR !== null) {
        setArmPath(entry.bodyParts.armRParts, entry.bodyParts.armPivotR, armR, armLenR, waveR, nowMs / 130 + 2);
      }

      // 頭の周りを回るリアクション
      this._syncOrbiters(entry, av, totalY);

      const shadowScale = Math.max(0.68, 1 - Math.abs(hopY) * 0.025);
      writeStyleCached(entry.shadow, 'transform', `translateX(-50%) scale(${shadowScale.toFixed(2)})`);

      // 吹き出し同期（おみくじは箱を振る間だけ結果を伏せる）
      if (av.speech && !(av.speech.visibleAt && nowMs < av.speech.visibleAt)) {
        if (entry.bubble.hidden) entry.bubble.hidden = false;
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
        writeStyleCached(entry.bubble, '--urouro-bubble-shift', `${shiftX.toFixed(1)}px`);
        const tailOffset = Math.max(-halfBubble + 20, Math.min(halfBubble - 20, -shiftX));
        writeStyleCached(entry.bubble._tailEl, 'transform', `translateX(${tailOffset.toFixed(1)}px) rotate(45deg)`);
      } else {
        if (!entry.bubble.hidden) entry.bubble.hidden = true;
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
      writeStyleCached(el, 'transform', `translate3d(${proj.x.toFixed(1)}px, ${proj.y.toFixed(1)}px, 0) scale(${arcScale.toFixed(2)}) rotate(${proj.rotation.toFixed(1)}deg)`);
    }

    // 3.5 雪玉の同期
    const activeSnowIds = new Set((engine.snowballs || []).map(s => s.id));
    for (const [id, el] of this.snowballEls.entries()) {
      if (!activeSnowIds.has(id)) {
        try { el.remove(); } catch (_e) { }
        this.snowballEls.delete(id);
      }
    }
    for (const s of engine.snowballs || []) {
      let el = this.snowballEls.get(s.id);
      if (!el) {
        el = document.createElement('div');
        el.className = 'urouro-snowball';
        // 絵文字は環境でグレーの丸になることがあるため、CSSの白い丸で描く
        const ball = document.createElement('span');
        ball.className = 'urouro-snowball-ball';
        el.appendChild(ball);
        this.fxLayer.appendChild(el);
        this.snowballEls.set(s.id, el);
      }
      const arcScale = 0.8 + Math.sin(Math.min(1, s.progress) * Math.PI) * 0.35;
      writeStyleCached(el, 'transform', `translate3d(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px, 0) translate(-50%, -50%) scale(${arcScale.toFixed(2)})`);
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
      writeStyleCached(el, 'opacity', popOpacity.toFixed(3));
      writeStyleCached(el, 'transform', `translate3d(${pop.x.toFixed(1)}px, ${(pop.y + liftY).toFixed(1)}px, 0) scale(${popScale.toFixed(2)})`);
    }

    // 4.5 焚き火の同期（炎＋光の輪。消える前は小さくなる）
    const bonfires = Array.isArray(engine.bonfires) ? engine.bonfires : [];
    const activeFireOwners = new Set(bonfires.map(f => f.owner));
    for (const [owner, el] of this.bonfireEls.entries()) {
      if (!activeFireOwners.has(owner)) {
        try { el.remove(); } catch (_e) { }
        this.bonfireEls.delete(owner);
      }
    }
    for (const fire of bonfires) {
      let el = this.bonfireEls.get(fire.owner);
      if (!el) {
        el = document.createElement('div');
        el.className = 'urouro-bonfire';
        const glow = document.createElement('span');
        glow.className = 'urouro-bonfire-glow';
        const flame = document.createElement('span');
        flame.className = 'urouro-bonfire-flame';
        flame.textContent = '🔥';
        const logs = document.createElement('span');
        logs.className = 'urouro-bonfire-logs';
        logs.textContent = '🪵';
        el.appendChild(glow);
        el.appendChild(flame);
        el.appendChild(logs);
        this.dropsLayer.appendChild(el);
        this.bonfireEls.set(fire.owner, el);
      }
      const remainMs = fire.until - Date.now();
      const shrink = remainMs < 12_000 ? Math.max(0.35, remainMs / 12_000) : 1;
      writeStyleCached(el, 'transform', `translate3d(${fire.x.toFixed(1)}px, ${fire.y.toFixed(1)}px, 0) scale(${shrink.toFixed(2)})`);
    }

    // 5. 装備ドロップの同期（地面できらめく。消える前は点滅）
    // ドロップ担当でない窓では拾えないドロップを表示しない
    const drops = (typeof engine.getVisibleDrops === 'function')
      ? engine.getVisibleDrops()
      : (Array.isArray(engine.drops) ? engine.drops : []);
    const activeDropIds = new Set(drops.map(d => d.id));
    for (const [id, el] of this.dropEls.entries()) {
      if (!activeDropIds.has(id)) {
        try { el.remove(); } catch (_e) { }
        this.dropEls.delete(id);
      }
    }
    for (const drop of drops) {
      const isCoin = drop.itemId === URO_COIN_DROP_ID;
      const isLottery = drop.itemId === LOTTERY_DROP_ID;
      const item = isCoin || isLottery ? null : getUrouroItem(drop.itemId);
      if (!isCoin && !isLottery && !item) continue;
      let el = this.dropEls.get(drop.id);
      if (!el) {
        el = document.createElement('div');
        el.className = isCoin ? 'urouro-drop is-coin' : isLottery ? 'urouro-drop is-lottery' : `urouro-drop is-${item.rarity}`;
        const ring = document.createElement('span');
        ring.className = 'urouro-drop-ring';
        const icon = document.createElement(isCoin ? 'img' : 'span');
        icon.className = isCoin ? 'urouro-drop-coin' : isLottery ? 'urouro-drop-ticket' : 'urouro-drop-emoji';
        if (isCoin) {
          icon.src = URO_COIN_IMAGE_SRC;
          icon.alt = '';
        } else if (isLottery) {
          icon.innerHTML = lotteryTicketSvg('ticket-hazure');
        } else {
          icon.textContent = item.emoji;
        }
        const sparkle = document.createElement('span');
        sparkle.className = 'urouro-drop-sparkle';
        sparkle.textContent = '✨';
        el.appendChild(ring);
        el.appendChild(icon);
        el.appendChild(sparkle);
        this.dropsLayer.appendChild(el);
        this.dropEls.set(drop.id, el);
      }
      const expiring = drop.expiresAt - nowMs < 8_000;
      if (el._expiring !== expiring) {
        el._expiring = expiring;
        el.classList.toggle('is-expiring', expiring);
      }
      writeStyleCached(el, 'transform', `translate3d(${drop.x.toFixed(1)}px, ${drop.y.toFixed(1)}px, 0)`);
    }

    // 6. 突発コインイベント（canvas のコイン＋腕の伸び、アンカーボタン）
    this._syncCoinEvent(engine, nowMs);
  }

  _syncCoinEvent(engine, nowMs) {
    const state = typeof engine.getCoinEventState === 'function'
      ? engine.getCoinEventState(nowMs) : null;
    const eventActive = !!(state && state.active);
    // ダッシュ中の腕はコインイベントの有無にかかわらず描く
    // （自由練習中や相手環境のダッシュでも「引っ張られてる」が伝わるように）。
    // コインとアンカーボタンは従来どおりイベント中のみ
    const dashers = [];
    for (const av of engine.avatars.values()) {
      if (av.state === 'coin_dash') dashers.push(av);
    }
    if (!eventActive && dashers.length === 0) {
      if (this._coinDrawn) {
        this._coinDrawn = false;
        if (this._coinCtx) {
          this._coinCtx.clearRect(0, 0, this.coinCanvas.width, this.coinCanvas.height);
        }
        this.coinCanvas.width = 0;
        this.coinCanvas.height = 0;
        this._coinCanvasW = 0;
        this._coinCanvasH = 0;
        this.coinCanvas.hidden = true;
      }
      if (this._coinAnchorId !== null) {
        this._coinAnchorId = null;
        this.coinAnchorEl.hidden = true;
      }
      return;
    }

    // canvas サイズをステージに合わせる（DPR は2で頭打ち）
    const w = Math.max(1, Math.round(engine.width));
    const h = Math.max(1, Math.round(engine.height));
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (this._coinCanvasW !== w || this._coinCanvasH !== h) {
      this._coinCanvasW = w;
      this._coinCanvasH = h;
      this.coinCanvas.width = Math.round(w * dpr);
      this.coinCanvas.height = Math.round(h * dpr);
    }
    this.coinCanvas.hidden = false;
    this._coinDrawn = true;
    const ctx = this._coinCtx;
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      if (eventActive) {
        const imgReady = this._coinRedImg && this._coinRedImg.complete && this._coinRedImg.naturalWidth > 0;
        const sparklePhase = Math.floor(nowMs / 220);
        let coinIndex = 0;
        for (const coin of state.coins) {
          // 地面の影
          ctx.beginPath();
          ctx.ellipse(coin.x, coin.y + 9, 9, 3.2, 0, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(100, 116, 139, 0.22)';
          ctx.fill();
          if (imgReady) {
            ctx.drawImage(this._coinRedImg, coin.x - 11, coin.y - 11, 22, 22);
          } else {
            // 画像が読めるまでの代替: 赤い円＋「の」
            ctx.beginPath();
            ctx.arc(coin.x, coin.y, 10, 0, Math.PI * 2);
            ctx.fillStyle = '#ef4444';
            ctx.fill();
            ctx.lineWidth = 2;
            ctx.strokeStyle = '#991b1b';
            ctx.stroke();
            ctx.fillStyle = '#fff7ed';
            ctx.font = 'bold 11px sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText('の', coin.x, coin.y + 0.5);
          }
          // きらめきは間引く（全コインを毎フレーム光らせない）
          if (!this.reducedMotion && (coinIndex + sparklePhase) % 7 === 0) {
            ctx.beginPath();
            ctx.arc(coin.x + 7, coin.y - 7, 1.8, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
            ctx.fill();
          }
          coinIndex += 1;
        }
      }
      // ダッシュ中の腕の伸び（体からアンカー目標まで、先は round cap で終わる）。
      // お供のリード腕と同じ2層（輪郭7px＋中身4.5px）で「同じ腕が伸びてる」見た目にする
      ctx.lineCap = 'round';
      for (const av of dashers) {
        const outline = av.palette ? av.palette.bodyStroke : 'rgba(100, 116, 139, 0.8)';
        const inner = av.palette ? av.palette.bodyBg : 'rgba(226, 232, 240, 0.9)';
        // 付け根は体中心ではなく、隠した通常腕の肩位置から出す
        const root = computeDashArmRoot(av, this.avatarEntries.get(av.pubkey));
        ctx.beginPath();
        ctx.moveTo(root.x, root.y);
        ctx.lineTo(av.dashX, av.dashY - 10);
        ctx.lineWidth = 7;
        ctx.strokeStyle = outline;
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(root.x, root.y);
        ctx.lineTo(av.dashX, av.dashY - 10);
        ctx.lineWidth = 4.5;
        ctx.strokeStyle = inner;
        ctx.stroke();
      }
    }

    // アンカーボタン（寿命の残りをリングで見せる）。イベント中のみ
    const anchor = eventActive ? state.anchor : null;
    if (!anchor) {
      if (this._coinAnchorId !== null) {
        this._coinAnchorId = null;
        this.coinAnchorEl.hidden = true;
      }
      return;
    }
    if (this.coinAnchorEl.parentNode !== this.fxLayer) {
      this.fxLayer.appendChild(this.coinAnchorEl);
    }
    this._coinAnchorId = anchor.id;
    this.coinAnchorEl.hidden = false;
    const progress = anchor.lifetimeMs > 0
      ? Math.max(0, Math.min(1, anchor.remainingMs / anchor.lifetimeMs)) : 0;
    writeStyleCached(this.coinAnchorEl, 'transform',
      `translate3d(${anchor.x.toFixed(1)}px, ${anchor.y.toFixed(1)}px, 0) translate(-50%, -50%)`);
    writeStyleCached(this.coinAnchorEl, '--anchor-progress', progress.toFixed(3));
  }

  /** 雨・雪・桜を canvas 1枚で描く（DPR 1.5 上限、晴天時は 0x0 解放して停止） */
  _syncSkyCanvas(engine, nowMs) {
    if (this.reducedMotion || this._skyParticles.length === 0 || (!this._skyFalling && this._skyAlpha <= 0)) {
      if (this.skyCanvas && (!this.skyCanvas.hidden || this.skyCanvas.width > 0 || this.skyCanvas.height > 0)) {
        this._resetSkyCanvas();
      }
      return;
    }

    const dtSec = this._skyLastSyncMs
      ? Math.min(0.1, Math.max(0, (nowMs - this._skyLastSyncMs) / 1000))
      : 0.033;
    this._skyLastSyncMs = nowMs;

    if (this._skyFalling) {
      this._skyAlpha = Math.min(1, this._skyAlpha + dtSec / 8);
    } else {
      this._skyAlpha = Math.max(0, this._skyAlpha - dtSec / 8);
      if (this._skyAlpha <= 0) {
        this._resetSkyCanvas();
        return;
      }
    }

    const w = Math.max(1, Math.round(engine.width));
    const h = Math.max(1, Math.round(engine.height));
    const dpr = Math.min(1.5, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    if (this._skyCanvasW !== w || this._skyCanvasH !== h) {
      this._skyCanvasW = w;
      this._skyCanvasH = h;
      this.skyCanvas.width = Math.round(w * dpr);
      this.skyCanvas.height = Math.round(h * dpr);
    }
    this.skyCanvas.hidden = false;
    this.skyLayer.classList.remove('is-idle');

    const count = Math.min(
      this._skyParticles.length,
      this._skyVisibleCount || skyParticleVisibleCount(this._skySeason, this._crowded)
    );
    const season = this._skySeason;
    for (let i = 0; i < count; i++) {
      const p = this._skyParticles[i];
      p.y += p.speed * dtSec;
      if (p.y > 1.05) {
        p.y -= 1.1;
        p.x = Math.random();
      }
      if (season === 'rain') {
        p.x -= 0.16 * p.speed * dtSec;
        if (p.x < -0.05) p.x += 1.1;
      } else if (season === 'sakura') {
        p.rot += p.rotSpeed * dtSec;
      }
    }

    const ctx = this._skyCtx;
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = this._skyAlpha;
    if (season === 'rain') {
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const p = this._skyParticles[i];
        const px = p.x * w;
        const py = p.y * h;
        ctx.moveTo(px, py);
        ctx.lineTo(px - p.len * 0.22, py + p.len);
      }
      ctx.strokeStyle = 'rgba(125, 170, 220, 0.72)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    } else if (season === 'snow') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
      const tSec = nowMs * 0.001;
      for (let i = 0; i < count; i++) {
        const p = this._skyParticles[i];
        const px = p.x * w + Math.sin(tSec * p.swayFreq + p.phase) * p.swayAmp;
        const py = p.y * h;
        if (p.sparkle) {
          const rx = Math.round(px);
          const ry = Math.round(py);
          const arm = Math.round(p.size + 2);
          ctx.fillRect(rx - Math.floor(arm / 2), ry, arm, 1.5);
          ctx.fillRect(rx, ry - Math.floor(arm / 2), 1.5, arm);
        } else {
          const sz = Math.round(p.size);
          ctx.fillRect(Math.round(px), Math.round(py), sz, sz);
        }
      }
    } else if (season === 'sakura') {
      ctx.fillStyle = 'rgba(249, 183, 205, 0.88)';
      const tSec = nowMs * 0.001;
      for (let i = 0; i < count; i++) {
        const p = this._skyParticles[i];
        const px = p.x * w + Math.sin(tSec * p.swayFreq + p.phase) * p.swayAmp;
        const py = p.y * h;
        ctx.save();
        ctx.translate(px, py);
        ctx.rotate(p.rot);
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size * 0.65, p.size * 0.35, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
    ctx.restore();
  }
}
