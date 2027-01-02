// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  __resetRelayProgressForTest,
  activeFeedVisibleWhen,
  createRelayProgressSession,
  relayDisplayName,
  relayProgressSlowLevel,
  relayProgressStatus
} from './relay-progress.js';

describe('relay progress helpers', () => {
  it('strips scheme and trailing slashes from relay names', () => {
    expect(relayDisplayName('wss://yabu.me/')).toBe('yabu.me');
    expect(relayDisplayName('wss://relay.example.com/path')).toBe('relay.example.com/path');
  });

  it('derives status from entry and connection state', () => {
    const base = { count: 0, done: false, timedOut: false, startedAt: 0 };
    expect(relayProgressStatus(base, false)).toBe('connecting');
    expect(relayProgressStatus(base, true)).toBe('fetching');
    expect(relayProgressStatus({ ...base, count: 3 }, false)).toBe('fetching');
    expect(relayProgressStatus({ ...base, done: true }, false)).toBe('done');
    expect(relayProgressStatus({ ...base, timedOut: true }, false)).toBe('timeout');
  });

  it('marks slow relays by elapsed time only while pending', () => {
    const entry = { count: 0, done: false, timedOut: false, startedAt: 1000 };
    expect(relayProgressSlowLevel(entry, 3999)).toBe('');
    expect(relayProgressSlowLevel(entry, 4000)).toBe('is-slow');
    expect(relayProgressSlowLevel(entry, 7000)).toBe('is-very-slow');
    expect(relayProgressSlowLevel({ ...entry, done: true }, 9000)).toBe('');
  });
});

describe('relay progress card', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '';
    __resetRelayProgressForTest();
  });

  afterEach(() => {
    __resetRelayProgressForTest();
    vi.useRealTimers();
  });

  it('shows after the delay, counts events, and hides after finish linger', () => {
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me', 'wss://relay.example.com'],
      visibleWhen: () => true
    });
    session.event('wss://yabu.me');
    session.event('wss://yabu.me/');

    // 表示遅延の間は出ない（速い読み込みでちらつかせない）
    vi.advanceTimersByTime(200);
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();

    vi.advanceTimersByTime(400);
    const card = document.querySelector('.relay-progress-card.is-visible');
    expect(card).not.toBeNull();
    const rows = card.querySelectorAll('.relay-progress-row');
    expect(rows.length).toBe(2);
    expect(rows[0].querySelector('.relay-progress-name').textContent).toBe('yabu.me');
    expect(rows[0].querySelector('.relay-progress-count').textContent).toBe('2');
    expect(rows[0].className).toContain('is-fetching');
    expect(rows[1].className).toContain('is-connecting');

    session.done('wss://yabu.me');
    session.finish();
    const afterRows = document.querySelectorAll('.relay-progress-row');
    expect(afterRows[0].className).toContain('is-done');
    expect(afterRows[1].className).toContain('is-timeout');

    vi.advanceTimersByTime(1000);
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();
  });

  it('stays hidden while visibleWhen is false and appears when it turns true', () => {
    let atBottom = false;
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me'],
      visibleWhen: () => atBottom
    });
    vi.advanceTimersByTime(1000);
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();

    // 先読み中に下端へ到達したら表示される
    atBottom = true;
    vi.advanceTimersByTime(200);
    expect(document.querySelector('.relay-progress-card.is-visible')).not.toBeNull();

    session.abort();
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();
  });

  it('roundStart resets done state but keeps counts', () => {
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me'],
      visibleWhen: () => true
    });
    session.event('wss://yabu.me');
    session.done('wss://yabu.me');
    vi.advanceTimersByTime(600);
    expect(document.querySelector('.relay-progress-row').className).toContain('is-done');

    session.roundStart();
    const row = document.querySelector('.relay-progress-row');
    expect(row.className).toContain('is-fetching');
    expect(row.querySelector('.relay-progress-count').textContent).toBe('1');
    session.finish();
  });

  it('uses live socket status over the stale connected flag', () => {
    // relayStates.connected は8秒間隔の監視でしか更新されないため、
    // 接続済みでも false のままのことがある。実ソケット状態を優先する。
    window.__nostrState = {
      pool: {
        listConnectionStatus: () => new Map([['wss://r.example.com', true]])
      }
    };
    try {
      const session = createRelayProgressSession({
        feedId: 'home',
        relays: ['wss://r.example.com'],
        visibleWhen: () => true
      });
      vi.advanceTimersByTime(600);
      const row = document.querySelector('.relay-progress-row');
      expect(row.className).toContain('is-fetching');
      expect(row.querySelector('.relay-progress-count').textContent).toBe('0');
      session.finish();
    } finally {
      delete window.__nostrState;
    }
  });

  it('roundStart restarts the elapsed clock for retried relays', () => {
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me'],
      visibleWhen: () => true
    });
    vi.advanceTimersByTime(4000);
    expect(document.querySelector('.relay-progress-row').className).toContain('is-slow');

    session.roundStart();
    const row = document.querySelector('.relay-progress-row');
    expect(row.className).not.toContain('is-slow');
    expect(row.querySelector('.relay-progress-elapsed').textContent).toBe('0.0s');
    session.finish();
  });

  it('activeFeedVisibleWhen matches only the active tab', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button></div>';
    expect(activeFeedVisibleWhen('home')()).toBe(true);
    expect(activeFeedVisibleWhen('mentions')()).toBe(false);
  });
});
