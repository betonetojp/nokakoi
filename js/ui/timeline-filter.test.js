// @vitest-environment jsdom

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  parseFilterTokens,
  matchesEventFilter,
  applyTimelineFilter,
  getTimelineFilterStickyTop,
  syncTimelineFilterStickyOffset,
  openTimelineFilter,
  closeTimelineFilter,
  setupTimelineFilter,
  isTimelineFilterOpen
} from './timeline-filter.js';

describe('local timeline filter', () => {
  beforeEach(() => {
    document.body.innerHTML = `
      <button id="timelineFilterToggleBtn" aria-expanded="false"></button>
      <section id="timelineFilterBar" hidden>
        <input type="text" id="timelineFilterInput">
        <button type="button" id="timelineFilterMediaBtn" aria-pressed="false"></button>
        <span id="timelineFilterCount"></span>
        <button type="button" id="timelineFilterCloseBtn"></button>
      </section>
      <section id="feeds">
        <div id="feed-home" class="feed active">
          <div class="event" id="ev1">
            <span class="name">Alice</span>
            <div class="content">Hello #nostr world</div>
            <div class="media-inline"><img src="a.jpg"></div>
          </div>
          <div class="event" id="ev2">
            <span class="name">Bob</span>
            <div class="content">Just coffee today</div>
          </div>
          <div class="event muted-hidden" id="ev3">
            <span class="name">Muted</span>
            <div class="content">Muted #nostr note</div>
          </div>
        </div>
        <div id="feed-global" class="feed">
          <div class="event feed-filter-hidden" id="ev4">Global post</div>
        </div>
      </section>
    `;
  });

  it('parseFilterTokens splits by ASCII and full-width spaces case-insensitively', () => {
    expect(parseFilterTokens('')).toEqual([]);
    expect(parseFilterTokens('  #Nostr\u3000Alice  ')).toEqual(['#nostr', 'alice']);
  });

  it('matchesEventFilter handles multi-keyword AND matching and mediaOnly', () => {
    const ev1 = document.getElementById('ev1');
    const ev2 = document.getElementById('ev2');

    expect(matchesEventFilter(ev1, ['alice', '#nostr'], false)).toBe(true);
    expect(matchesEventFilter(ev1, ['alice', '#nostr'], true)).toBe(true);
    expect(matchesEventFilter(ev2, ['coffee'], false)).toBe(true);
    expect(matchesEventFilter(ev2, ['coffee'], true)).toBe(false);
    expect(matchesEventFilter(ev2, ['coffee', '#nostr'], false)).toBe(false);
  });

  it('applyTimelineFilter toggles feed-filter-hidden, preserves muted-hidden, and updates count', () => {
    const input = document.getElementById('timelineFilterInput');
    const countEl = document.getElementById('timelineFilterCount');
    input.value = '#nostr';

    applyTimelineFilter();

    expect(document.getElementById('ev1').classList.contains('feed-filter-hidden')).toBe(false);
    expect(document.getElementById('ev2').classList.contains('feed-filter-hidden')).toBe(true);
    // muted-hidden is skipped from count & not marked feed-filter-hidden
    expect(document.getElementById('ev3').classList.contains('feed-filter-hidden')).toBe(false);
    expect(document.getElementById('ev3').classList.contains('muted-hidden')).toBe(true);
    // inactive feed stale class cleared
    expect(document.getElementById('ev4').classList.contains('feed-filter-hidden')).toBe(false);
    expect(countEl.textContent).toBe('1 / 2');
  });

  it('openTimelineFilter and closeTimelineFilter toggle visibility and clear state', () => {
    setupTimelineFilter();
    expect(isTimelineFilterOpen()).toBe(false);

    openTimelineFilter();
    expect(isTimelineFilterOpen()).toBe(true);
    expect(document.activeElement).toBe(document.getElementById('timelineFilterInput'));

    document.getElementById('timelineFilterInput').value = 'coffee';
    document.getElementById('timelineFilterMediaBtn').click();
    expect(document.getElementById('timelineFilterMediaBtn').getAttribute('aria-pressed')).toBe('true');

    closeTimelineFilter({ clear: true });
    expect(isTimelineFilterOpen()).toBe(false);
    expect(document.getElementById('timelineFilterInput').value).toBe('');
    expect(document.getElementById('timelineFilterMediaBtn').getAttribute('aria-pressed')).toBe('false');
    expect(document.getElementById('timelineFilterCount').textContent).toBe('');
  });

  it('computes sticky offset below tabs/topbar and avoids hiding filter bar on open', () => {
    document.body.insertAdjacentHTML(
      'afterbegin',
      '<header class="topbar"></header><section class="tabs"></section>'
    );
    const topbar = document.querySelector('.topbar');
    const tabs = document.querySelector('.tabs');
    const bar = document.getElementById('timelineFilterBar');
    const input = document.getElementById('timelineFilterInput');

    topbar.getBoundingClientRect = () => ({ top: -50, bottom: 8, height: 58 });
    tabs.getBoundingClientRect = () => ({ top: 0, bottom: 46, height: 46 });
    bar.getBoundingClientRect = () => ({ top: 10, bottom: 54, height: 44 });

    expect(getTimelineFilterStickyTop()).toBe(46);
    expect(syncTimelineFilterStickyOffset()).toBe(46);
    expect(bar.style.getPropertyValue('--timeline-filter-top')).toBe('46px');

    const focusSpy = vi.spyOn(input, 'focus');
    const scrollSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });

    openTimelineFilter();

    expect(focusSpy).toHaveBeenCalledWith({ preventScroll: true });
    expect(scrollSpy).toHaveBeenCalledWith({ top: 84, behavior: 'auto' });

    scrollSpy.mockRestore();
  });
});
