// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  __resetRelayProgressForTest,
  activeFeedVisibleWhen,
  createRelayProgressSession,
  getRelayProgressAlwaysShow,
  relayDisplayName,
  relayProgressSlowLevel,
  relayProgressStatus,
  setRelayProgressAlwaysShow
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

  it('marks slow relays by elapsed time including completed rows using endedAt', () => {
    const entry = { count: 0, done: false, timedOut: false, startedAt: 1000 };
    expect(relayProgressSlowLevel(entry, 2999)).toBe('');
    expect(relayProgressSlowLevel(entry, 3000)).toBe('is-slow');
    expect(relayProgressSlowLevel(entry, 5000)).toBe('is-very-slow');
    expect(relayProgressSlowLevel({ ...entry, done: true, endedAt: 2500 }, 9000)).toBe('');
    expect(relayProgressSlowLevel({ ...entry, done: true, endedAt: 3200 }, 9000)).toBe('is-slow');
    expect(relayProgressSlowLevel({ ...entry, done: true, endedAt: 5200 }, 9000)).toBe('is-very-slow');
    expect(relayProgressSlowLevel({ ...entry, timedOut: true, endedAt: 6000 }, 9000)).toBe('');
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

    // 完了後も読み取れる時間（2秒）は残る
    vi.advanceTimersByTime(1200);
    expect(document.querySelector('.relay-progress-card.is-visible')).not.toBeNull();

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
    vi.advanceTimersByTime(2500);
    expect(document.querySelector('.relay-progress-row').className).toContain('is-slow');

    session.roundStart();
    const row = document.querySelector('.relay-progress-row');
    expect(row.className).not.toContain('is-slow');
    expect(row.querySelector('.relay-progress-elapsed').textContent).toBe('0.0s');
    session.finish();
  });

  it('keeps fixed CSS bottom position even when the composer is visible', () => {
    document.body.innerHTML = '<section id="composer"></section>';
    const composer = document.getElementById('composer');
    const viewportH = window.innerHeight;
    composer.getBoundingClientRect = () => ({
      top: viewportH - 190, bottom: viewportH, height: 190, left: 0, right: 0, width: 0
    });

    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://relay.damus.io'],
      visibleWhen: () => true
    });
    vi.advanceTimersByTime(600);
    const card = document.querySelector('.relay-progress-card.is-visible');
    expect(card).not.toBeNull();
    expect(card.style.bottom).toBe('');
    session.finish();
  });

  it('does not flash the card when a fast session finishes before SHOW_DELAY_MS', () => {
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me'],
      visibleWhen: () => true
    });
    vi.advanceTimersByTime(150);
    session.done('wss://yabu.me');
    session.finish();

    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();
    vi.advanceTimersByTime(600);
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();
  });

  it('does not show a finished off-screen prefetch when scrolling to bottom afterward', () => {
    let atBottom = false;
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me'],
      visibleWhen: () => atBottom
    });
    vi.advanceTimersByTime(1000);
    session.done('wss://yabu.me');
    session.finish();

    atBottom = true;
    vi.advanceTimersByTime(200);
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();
  });

  it('freezes elapsed time for done and timed-out relays and restarts on roundStart', () => {
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://fast.example.com', 'wss://slow.example.com'],
      visibleWhen: () => true
    });
    vi.advanceTimersByTime(600);
    session.done('wss://fast.example.com');

    vi.advanceTimersByTime(1000);
    let rows = document.querySelectorAll('.relay-progress-row');
    expect(rows[0].querySelector('.relay-progress-elapsed').textContent).toBe('0.6s');
    expect(rows[1].querySelector('.relay-progress-elapsed').textContent).toBe('1.6s');

    // 重複 done 呼び出しでも完了時刻を上書きしない
    session.done('wss://fast.example.com');
    expect(document.querySelectorAll('.relay-progress-row')[0].querySelector('.relay-progress-elapsed').textContent).toBe('0.6s');

    // finish 後の linger 中もタイムアウト時刻で固定される
    session.finish();
    vi.advanceTimersByTime(400);
    rows = document.querySelectorAll('.relay-progress-row');
    expect(rows[0].querySelector('.relay-progress-elapsed').textContent).toBe('0.6s');
    expect(rows[1].querySelector('.relay-progress-elapsed').textContent).toBe('1.6s');

    // roundStart で再び計測開始する
    const session2 = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://retry.example.com'],
      visibleWhen: () => true
    });
    vi.advanceTimersByTime(600);
    session2.done('wss://retry.example.com');
    vi.advanceTimersByTime(400);
    expect(document.querySelector('.relay-progress-elapsed').textContent).toBe('0.6s');

    session2.roundStart();
    vi.advanceTimersByTime(200);
    expect(document.querySelector('.relay-progress-elapsed').textContent).toBe('0.2s');
    session2.finish();
  });

  it('keeps lingering for 2s on load-more even after appended posts push bottomBar off-screen', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button><button class="tab" data-tab="global"></button></div>';
    let atBottom = true;
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me'],
      visibleWhen: () => atBottom
    });

    vi.advanceTimersByTime(600);
    expect(document.querySelector('.relay-progress-card.is-visible')).not.toBeNull();

    // 遡り完了直後に追加投稿が描画され、下端バーが画面外へ押し出される
    session.done('wss://yabu.me');
    session.finish();
    atBottom = false;

    vi.advanceTimersByTime(1400);
    expect(document.querySelector('.relay-progress-card.is-visible')).not.toBeNull();

    // 2秒経過後に閉じる
    vi.advanceTimersByTime(800);
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();
  });

  it('hides a lingering card immediately when switching to another tab', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button><button class="tab" data-tab="global"></button></div>';
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me'],
      visibleWhen: () => true
    });

    vi.advanceTimersByTime(600);
    session.done('wss://yabu.me');
    session.finish();
    expect(document.querySelector('.relay-progress-card.is-visible')).not.toBeNull();

    const tabs = document.querySelectorAll('.tab');
    tabs[0].classList.remove('active');
    tabs[1].classList.add('active');
    vi.advanceTimersByTime(200);
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();
  });

  it('activeFeedVisibleWhen matches only the active tab', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button></div>';
    expect(activeFeedVisibleWhen('home')()).toBe(true);
    expect(activeFeedVisibleWhen('mentions')()).toBe(false);
  });

  it('keeps card visible past LINGER_MS in always-show mode and stops idle timers', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button></div>';
    setRelayProgressAlwaysShow(true);
    expect(getRelayProgressAlwaysShow()).toBe(true);

    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me'],
      visibleWhen: () => true
    });
    vi.advanceTimersByTime(600);
    session.event('wss://yabu.me');
    session.done('wss://yabu.me');
    session.finish();

    // LINGER_MS（2秒）を大きく過ぎても表示されたままで、余計なタイマーも止まる
    vi.advanceTimersByTime(10000);
    const card = document.querySelector('.relay-progress-card.is-visible');
    expect(card).not.toBeNull();
    expect(card.querySelector('.relay-progress-count').textContent).toBe('1');
    expect(card.querySelector('.relay-progress-row').className).toContain('is-done');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows off-screen prefetch immediately and retains fast-finish result in always-show mode', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button></div>';
    setRelayProgressAlwaysShow(true);

    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://prefetch.example.com'],
      visibleWhen: () => false
    });

    // SHOW_DELAY_MS 未満・visibleWhen=false でも即時表示される
    expect(document.querySelector('.relay-progress-card.is-visible')).not.toBeNull();
    expect(document.querySelector('.relay-progress-name').textContent).toBe('prefetch.example.com');

    vi.advanceTimersByTime(150);
    session.event('wss://prefetch.example.com');
    session.done('wss://prefetch.example.com');
    session.finish();

    vi.advanceTimersByTime(5000);
    const card = document.querySelector('.relay-progress-card.is-visible');
    expect(card).not.toBeNull();
    expect(card.querySelector('.relay-progress-name').textContent).toBe('prefetch.example.com');
    expect(card.querySelector('.relay-progress-count').textContent).toBe('1');
    expect(card.querySelector('.relay-progress-row').className).toContain('is-done');
  });

  it('switches retained card on tab:changed and hides on tabs without a session', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button><button class="tab" data-tab="global"></button><button class="tab" data-tab="urouro"></button></div>';
    setRelayProgressAlwaysShow(true);

    const homeSession = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://home.example.com'],
      visibleWhen: () => true
    });
    homeSession.done('wss://home.example.com');
    homeSession.finish();

    const tabs = document.querySelectorAll('.tab');
    // global タブへ切り替え → global のセッションを取得完了
    tabs[0].classList.remove('active');
    tabs[1].classList.add('active');
    window.dispatchEvent(new CustomEvent('tab:changed', { detail: { tab: 'global' } }));
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();

    const globalSession = createRelayProgressSession({
      feedId: 'global',
      relays: ['wss://global.example.com'],
      visibleWhen: () => true
    });
    globalSession.done('wss://global.example.com');
    globalSession.finish();
    expect(document.querySelector('.relay-progress-name').textContent).toBe('global.example.com');

    // home タブへ戻る → home の結果に戻る
    tabs[1].classList.remove('active');
    tabs[0].classList.add('active');
    window.dispatchEvent(new CustomEvent('tab:changed', { detail: { tab: 'home' } }));
    expect(document.querySelector('.relay-progress-name').textContent).toBe('home.example.com');

    // セッションを持たないタブ（urouro 等）→ 非表示
    tabs[0].classList.remove('active');
    tabs[2].classList.add('active');
    window.dispatchEvent(new CustomEvent('tab:changed', { detail: { tab: 'urouro' } }));
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();
  });

  it('shows last finished result when toggled ON and hides immediately when toggled OFF', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button></div>';
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me'],
      visibleWhen: () => false
    });
    vi.advanceTimersByTime(100);
    session.event('wss://yabu.me');
    session.done('wss://yabu.me');
    session.finish();
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();

    // 後から ON にすると直近の結果が即表示される
    setRelayProgressAlwaysShow(true);
    const card = document.querySelector('.relay-progress-card.is-visible');
    expect(card).not.toBeNull();
    expect(card.querySelector('.relay-progress-name').textContent).toBe('yabu.me');
    expect(card.querySelector('.relay-progress-count').textContent).toBe('1');

    // OFF にすると即座に閉じる
    setRelayProgressAlwaysShow(false);
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();
  });

  it('reports error status for errored entries and suppresses slow level', () => {
    const entry = { count: 0, done: false, timedOut: false, errored: true, startedAt: 1000 };
    expect(relayProgressStatus(entry, true)).toBe('error');
    expect(relayProgressSlowLevel(entry, 9000)).toBe('');
  });

  it('overrides done + finish with .is-error when error() fires afterward while preserving endedAt', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button></div>';
    setRelayProgressAlwaysShow(true);

    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://broken.example.com'],
      visibleWhen: () => true
    });
    vi.advanceTimersByTime(500);
    // nostr-tools の handleClose 順: oneose(done) -> finish -> onclose(error)
    session.done('wss://broken.example.com');
    session.finish();
    vi.advanceTimersByTime(300);
    session.error('wss://broken.example.com', 'WebSocket error');

    const row = document.querySelector('.relay-progress-row');
    expect(row.className).toContain('is-error');
    expect(row.className).not.toContain('is-done');
    expect(row.querySelector('.relay-progress-elapsed').textContent).toBe('0.5s');

    // エラー後もイベント件数は増えない
    session.event('wss://broken.example.com');
    vi.advanceTimersByTime(200);
    expect(document.querySelector('.relay-progress-count').textContent).toBe('0');
  });

  it('marks timeout reason as .is-timeout and clears errored on roundStart', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button></div>';
    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://slow.example.com', 'wss://fail.example.com'],
      visibleWhen: () => true
    });
    vi.advanceTimersByTime(600);
    session.error('wss://slow.example.com', 'connection timed out');
    session.error('wss://fail.example.com', 'WebSocket error');

    let rows = document.querySelectorAll('.relay-progress-row');
    expect(rows[0].className).toContain('is-timeout');
    expect(rows[1].className).toContain('is-error');

    session.roundStart();
    rows = document.querySelectorAll('.relay-progress-row');
    expect(rows[0].className).toContain('is-connecting');
    expect(rows[1].className).toContain('is-connecting');
    session.finish();
  });

  it('hides the card while #settingsPanel is open even with alwaysShow ON and restores on close', () => {
    document.body.innerHTML = [
      '<details id="settingsPanel"></details>',
      '<div class="tabs"><button class="tab active" data-tab="home"></button></div>'
    ].join('');
    const panel = document.getElementById('settingsPanel');
    setRelayProgressAlwaysShow(true);

    const session = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://yabu.me'],
      visibleWhen: () => true
    });
    session.event('wss://yabu.me');
    session.done('wss://yabu.me');
    session.finish();
    expect(document.querySelector('.relay-progress-card.is-visible')).not.toBeNull();

    // 設定パネル展開中は常時表示オンでも非表示
    panel.open = true;
    panel.dispatchEvent(new Event('toggle'));
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();

    // 進行中セッションでも設定パネル展開中は非表示（かつ shown を立てない）
    const activeSession = createRelayProgressSession({
      feedId: 'home',
      relays: ['wss://nos.lol'],
      visibleWhen: () => true
    });
    vi.advanceTimersByTime(500);
    expect(document.querySelector('.relay-progress-card.is-visible')).toBeNull();

    // 設定パネルを閉じると即座に再表示
    panel.open = false;
    panel.dispatchEvent(new Event('toggle'));
    const card = document.querySelector('.relay-progress-card.is-visible');
    expect(card).not.toBeNull();
    expect(card.querySelector('.relay-progress-name').textContent).toBe('nos.lol');

    activeSession.finish();
  });

  it('keeps slow classes on completed rows by frozen duration and omits them on timeout/error', () => {
    document.body.innerHTML = '<div class="tabs"><button class="tab active" data-tab="home"></button></div>';
    setRelayProgressAlwaysShow(true);

    const session = createRelayProgressSession({
      feedId: 'home',
      relays: [
        'wss://fast.example.com',
        'wss://slow.example.com',
        'wss://very-slow.example.com',
        'wss://error.example.com',
        'wss://timeout.example.com'
      ],
      visibleWhen: () => true
    });

    vi.advanceTimersByTime(1000);
    session.done('wss://fast.example.com');
    vi.advanceTimersByTime(1500);
    session.done('wss://slow.example.com');
    session.error('wss://error.example.com', 'WebSocket error');
    vi.advanceTimersByTime(2000);
    session.done('wss://very-slow.example.com');
    session.finish();

    // さらに時間が進んでも確定時の所要時間で判定される
    vi.advanceTimersByTime(5000);
    const rows = document.querySelectorAll('.relay-progress-row');
    expect(rows[0].className).toContain('is-done');
    expect(rows[0].className).not.toContain('is-slow');
    expect(rows[0].className).not.toContain('is-very-slow');

    expect(rows[1].className).toContain('is-done');
    expect(rows[1].className).toContain('is-slow');
    expect(rows[1].className).not.toContain('is-very-slow');

    expect(rows[2].className).toContain('is-done');
    expect(rows[2].className).toContain('is-very-slow');

    expect(rows[3].className).toContain('is-error');
    expect(rows[3].className).not.toContain('is-slow');
    expect(rows[3].className).not.toContain('is-very-slow');

    expect(rows[4].className).toContain('is-timeout');
    expect(rows[4].className).not.toContain('is-slow');
    expect(rows[4].className).not.toContain('is-very-slow');
  });
});
