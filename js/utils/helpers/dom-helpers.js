import { t } from '../i18n.js';
import { getSettingsManager } from '../../core/app-context.js';

export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

export function setStatus(el, msg) {
  if (el) el.textContent = msg || '';
}

export function escapeHtml(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[&<>'"]/g, m => {
    switch (m) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case "'": return '&#39;';
      case '"': return '&quot;';
      default: return m;
    }
  });
}

export function showToast(message, options = {}) {
  try {
    if (!message) return;
    const duration = (options && typeof options.duration === 'number') ? options.duration : 4500;
    const type = (options && options.type) ? options.type : 'info';

    let container = document.getElementById('nokakoi-toast-container');
    if (!container) {
      container = document.createElement('div');
      container.id = 'nokakoi-toast-container';
      document.body.appendChild(container);
    }

    const toast = document.createElement('div');
    toast.className = 'nokakoi-toast ' + ('nokakoi-toast-' + type);
    toast.textContent = message;

    container.appendChild(toast);

    requestAnimationFrame(() => {
      try { toast.classList.add('is-visible'); } catch (e) { }
    });

    const dismiss = () => {
      try {
        toast.classList.remove('is-visible');
        setTimeout(() => { try { toast.parentNode && toast.parentNode.removeChild(toast); } catch (e) { } }, 220);
      } catch (e) { }
    };

    const to = setTimeout(dismiss, duration);

    toast.addEventListener('click', () => {
      try { clearTimeout(to); dismiss(); } catch (e) { }
    });
  } catch (e) { console.warn('[Utils] showToast に失敗', e); }
}

export function processHiddenTagChars(el, options = {}) {
  if (!el) return;
  const TAG_RE = /[\u{E00F0}-\u{E01EF}]/u;

  let shouldAutoExpand = false;
  if (options && typeof options.autoExpand === 'boolean') {
    shouldAutoExpand = options.autoExpand;
  } else {
    try {
      const sm = typeof getSettingsManager === 'function' ? getSettingsManager() : null;
      if (sm && sm.settings) {
        shouldAutoExpand = sm.settings.autoExpandSteganography === true;
      }
    } catch (e) { }
  }

  function decodeTagChars(tagStr) {
    try {
      const bytes = [];
      for (const ch of tagStr) {
        const cp = ch.codePointAt(0);
        if (cp >= 0xE00F0 && cp <= 0xE01EF) bytes.push(cp - 0xE00F0);
      }
      if (bytes.length === 0) return null;
      return new TextDecoder('utf-8').decode(new Uint8Array(bytes));
    } catch (e) { return null; }
  }

  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, null);
  const textNodes = [];
  let node;
  while ((node = walker.nextNode())) {
    if (TAG_RE.test(node.textContent)) textNodes.push(node);
  }

  for (const textNode of textNodes) {
    const text = textNode.textContent;
    const PATTERN = /([\u{1F1E6}-\u{1F1FF}]{2}|[\p{Emoji_Presentation}\p{Extended_Pictographic}](?:[\u{FE0E}\u{FE0F}]?(?:\u200D[\p{Emoji_Presentation}\p{Extended_Pictographic}][\u{FE0E}\u{FE0F}]?)*)(?:[\u{1F3FB}-\u{1F3FF}])?|[^\u{E0000}-\u{E01FF}\s])?([\u{E00F0}-\u{E01EF}]+)/gu;
    let match;
    let lastIndex = 0;
    const fragment = document.createDocumentFragment();
    let found = false;

    while ((match = PATTERN.exec(text)) !== null) {
      found = true;
      if (match.index > lastIndex) {
        fragment.appendChild(document.createTextNode(text.slice(lastIndex, match.index)));
      }
      const visibleEmoji = match[1] || '🥟';
      const decoded = decodeTagChars(match[2]);
      if (decoded) {
        const span = document.createElement('span');
        span.className = 'steganography-emoji';
        span.dataset.hidden = decoded;
        span.title = t('steganography.click_to_reveal');
        span.textContent = visibleEmoji;

        function mountPopup() {
          const popup = document.createElement('span');
          popup.className = 'steganography-revealed';
          popup.textContent = decoded;
          popup.addEventListener('click', function (e) {
            e.stopPropagation();
          });
          processHiddenTagChars(popup, { autoExpand: shouldAutoExpand });
          span.appendChild(popup);
          span.classList.add('steganography-open');
        }

        span.addEventListener('click', function (e) {
          e.stopPropagation();
          const existing = span.querySelector('.steganography-revealed');
          if (existing) {
            existing.remove();
            span.classList.remove('steganography-open');
          } else {
            mountPopup();
          }
        });

        if (shouldAutoExpand) {
          mountPopup();
        }

        fragment.appendChild(span);
      } else {
        fragment.appendChild(document.createTextNode(visibleEmoji));
      }
      lastIndex = match.index + match[0].length;
    }

    if (found) {
      if (lastIndex < text.length) {
        fragment.appendChild(document.createTextNode(text.slice(lastIndex)));
      }
      textNode.parentNode.replaceChild(fragment, textNode);
    }
  }
}
