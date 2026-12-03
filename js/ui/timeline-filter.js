import { t } from '../utils/i18n.js';

let _windowBound = false;
let _scheduledReapply = false;

/**
 * 絞り込みクエリを小文字トークン配列へ分解する（半角/全角スペース対応）
 */
export function parseFilterTokens(query) {
  if (!query || typeof query !== 'string') return [];
  return query
    .trim()
    .toLowerCase()
    .split(/[\s\u3000]+/)
    .filter(Boolean);
}

/**
 * 投稿カード要素がトークン・メディア条件を満たすか判定する
 */
export function matchesEventFilter(eventEl, tokens, mediaOnly) {
  if (!eventEl) return false;
  if (mediaOnly) {
    const hasMedia = !!eventEl.querySelector('.media-inline, a.media-link, video, img.media-viewer-img');
    if (!hasMedia) return false;
  }
  if (Array.isArray(tokens) && tokens.length > 0) {
    const haystack = (eventEl.textContent || '').toLowerCase();
    for (const tok of tokens) {
      if (!haystack.includes(tok)) return false;
    }
  }
  return true;
}

function getFilterState() {
  const input = document.getElementById('timelineFilterInput');
  const mediaBtn = document.getElementById('timelineFilterMediaBtn');
  const tokens = parseFilterTokens(input ? input.value : '');
  const mediaOnly = !!(mediaBtn && mediaBtn.getAttribute('aria-pressed') === 'true');
  return { input, mediaBtn, tokens, mediaOnly, isActive: tokens.length > 0 || mediaOnly };
}

/**
 * 現在のフィルタ条件を表示中フィードへ適用する
 */
export function applyTimelineFilter() {
  try {
    const bar = document.getElementById('timelineFilterBar');
    const toggleBtn = document.getElementById('timelineFilterToggleBtn');
    const countEl = document.getElementById('timelineFilterCount');
    const { tokens, mediaOnly, isActive } = getFilterState();

    // 非アクティブタブに残った隠し状態を解除
    document.querySelectorAll('.feed:not(.active) .event.feed-filter-hidden').forEach(el => {
      el.classList.remove('feed-filter-hidden');
    });

    const activeFeed = document.querySelector('.feed.active');
    let total = 0;
    let matched = 0;

    if (activeFeed) {
      const events = activeFeed.querySelectorAll('.event');
      events.forEach(ev => {
        if (ev.classList.contains('muted-hidden')) {
          ev.classList.remove('feed-filter-hidden');
          return;
        }
        total++;
        if (!isActive) {
          ev.classList.remove('feed-filter-hidden');
          matched++;
          return;
        }
        const ok = matchesEventFilter(ev, tokens, mediaOnly);
        ev.classList.toggle('feed-filter-hidden', !ok);
        if (ok) matched++;
      });
    }

    if (countEl) {
      if (isActive) {
        const formatted = t('timelineFilter.count', { matched, total });
        countEl.textContent = formatted !== 'timelineFilter.count' ? formatted : `${matched} / ${total}`;
      } else {
        countEl.textContent = '';
      }
    }

    if (toggleBtn) {
      const barOpen = !!(bar && !bar.hidden);
      toggleBtn.classList.toggle('is-active', barOpen || isActive);
      toggleBtn.setAttribute('aria-expanded', barOpen ? 'true' : 'false');
    }
  } catch (e) { }
}

export function getTimelineFilterStickyTop() {
  try {
    const tabsEl = document.querySelector('.tabs');
    const topbarEl = document.querySelector('.topbar');
    const tabsHeight = tabsEl ? tabsEl.getBoundingClientRect().height : 0;
    let topbarStuckBottom = 0;
    if (topbarEl) {
      const rect = topbarEl.getBoundingClientRect();
      topbarStuckBottom = rect.top <= 0 ? Math.max(0, rect.bottom) : Math.max(0, rect.height - 50);
    }
    return Math.ceil(Math.max(tabsHeight, topbarStuckBottom));
  } catch (e) {
    return 0;
  }
}

export function syncTimelineFilterStickyOffset() {
  try {
    const bar = document.getElementById('timelineFilterBar');
    if (!bar) return 0;
    const top = getTimelineFilterStickyTop();
    bar.style.setProperty('--timeline-filter-top', `${top}px`);
    return top;
  } catch (e) {
    return 0;
  }
}

export function isTimelineFilterOpen() {
  const bar = document.getElementById('timelineFilterBar');
  return !!(bar && !bar.hidden);
}

export function openTimelineFilter() {
  const bar = document.getElementById('timelineFilterBar');
  const input = document.getElementById('timelineFilterInput');
  if (!bar) return false;
  bar.hidden = false;
  const stickyTop = syncTimelineFilterStickyOffset();
  applyTimelineFilter();
  if (input) {
    try {
      input.focus({ preventScroll: true });
    } catch (e) {
      input.focus();
    }
    if (typeof input.select === 'function' && input.value) {
      input.select();
    }
  }
  try {
    const topbarEl = document.querySelector('.topbar');
    const tabsEl = document.querySelector('.tabs');
    const topbarBottom = topbarEl ? Math.max(0, topbarEl.getBoundingClientRect().bottom) : 0;
    const tabsRect = tabsEl ? tabsEl.getBoundingClientRect() : null;
    const tabsBottom = (tabsRect && tabsRect.top <= topbarBottom + 1) ? Math.max(0, tabsRect.bottom) : 0;
    const minVisibleTop = Math.ceil(Math.max(stickyTop, topbarBottom, tabsBottom));
    const barRect = bar.getBoundingClientRect();
    if (barRect.height > 0 && barRect.top < minVisibleTop && typeof window.scrollTo === 'function') {
      window.scrollTo({
        top: Math.max(0, Math.round(barRect.top + window.scrollY - minVisibleTop)),
        behavior: 'auto'
      });
    }
  } catch (e) { }
  return true;
}

export function closeTimelineFilter({ clear = true } = {}) {
  const bar = document.getElementById('timelineFilterBar');
  const input = document.getElementById('timelineFilterInput');
  const mediaBtn = document.getElementById('timelineFilterMediaBtn');
  if (!bar) return false;

  if (clear) {
    if (input) input.value = '';
    if (mediaBtn) {
      mediaBtn.setAttribute('aria-pressed', 'false');
      mediaBtn.classList.remove('is-active');
    }
  }

  if (input && document.activeElement === input) {
    input.blur();
  }
  bar.hidden = true;
  applyTimelineFilter();
  return true;
}

function scheduleFilterReapply() {
  if (_scheduledReapply) return;
  _scheduledReapply = true;
  queueMicrotask(() => {
    _scheduledReapply = false;
    const { isActive } = getFilterState();
    if (isActive) {
      applyTimelineFilter();
    }
  });
}

export function setupTimelineFilter() {
  const bar = document.getElementById('timelineFilterBar');
  const input = document.getElementById('timelineFilterInput');
  const mediaBtn = document.getElementById('timelineFilterMediaBtn');
  const closeBtn = document.getElementById('timelineFilterCloseBtn');
  const toggleBtn = document.getElementById('timelineFilterToggleBtn');
  const feeds = document.getElementById('feeds');

  if (bar && bar.dataset && bar.dataset.filterBound === '1') {
    return;
  }
  if (bar && bar.dataset) {
    bar.dataset.filterBound = '1';
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      if (isTimelineFilterOpen()) {
        closeTimelineFilter({ clear: true });
      } else {
        openTimelineFilter();
      }
    });
  }

  if (input) {
    input.addEventListener('input', () => {
      applyTimelineFilter();
    });
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeTimelineFilter({ clear: true });
      }
    });
  }

  if (mediaBtn) {
    mediaBtn.addEventListener('click', () => {
      const next = mediaBtn.getAttribute('aria-pressed') !== 'true';
      mediaBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
      mediaBtn.classList.toggle('is-active', next);
      applyTimelineFilter();
    });
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      closeTimelineFilter({ clear: true });
    });
  }

  if (feeds && typeof MutationObserver !== 'undefined') {
    const mo = new MutationObserver(() => {
      const { isActive } = getFilterState();
      if (isActive) scheduleFilterReapply();
    });
    mo.observe(feeds, { childList: true, subtree: true });
  }

  if (typeof window !== 'undefined' && !_windowBound) {
    _windowBound = true;
    window.addEventListener('tab:changed', () => {
      const { isActive } = getFilterState();
      if (isTimelineFilterOpen() || isActive) {
        syncTimelineFilterStickyOffset();
        applyTimelineFilter();
      }
    });
    const syncIfOpen = () => {
      if (isTimelineFilterOpen()) syncTimelineFilterStickyOffset();
    };
    window.addEventListener('resize', syncIfOpen);
    window.addEventListener('nokakoi:themechange', syncIfOpen);
  }
}
