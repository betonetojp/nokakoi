// @vitest-environment jsdom

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('./i18n.js', () => ({
  t: (key, params) => {
    const dict = {
      'sfxSong.untitled': '無題の曲',
      'sfxSong.play': '曲を再生',
      'sfxSong.stop': '曲を停止',
      'sfxSong.playLabel': '{title} を再生',
      'sfxSong.stopLabel': '{title} を停止',
      'sfxSong.meta': '{bpm} BPM · {duration} · {tracks}トラック',
      'sfxSong.loop': '全体ループ',
      'sfxSong.unavailable': '再生できません',
      'sfxSong.withdrawn': '取り下げられています',
      'sfxSong.fork': 'フォーク',
      'sfxSong.forkMissing': 'フォーク（欠けあり）',
      'sfxSong.forkModeRoot': '原曲',
      'sfxSong.forkModeAll': 'セッション',
      'sfxSong.forkModeAdded': '追加トラック'
    };
    let s = dict[key] || key;
    if (params && typeof params === 'object') {
      for (const [k, v] of Object.entries(params)) s = s.replaceAll('{' + k + '}', String(v));
    }
    return s;
  }
}));

import {
  sanitizeSfxSong,
  getSfxSongEventInfo,
  getSfxSongForkTags,
  mergeSfxSongForkSongs,
  buildSfxSongForkModes,
  setSfxSongForkMode,
  resolveSfxSongFork,
  renderSfxSongBodyHtml,
  bindSfxSongCard,
  toggleSfxSongPlayback,
  startSfxSongPlayback,
  fadeOutSfxSongPlayback,
  setSfxSongPlaybackVolume,
  stopSfxSongPlayback,
  _resetSfxSongForTest
} from './sfx-song.js';
import { encodeSfxNaddr, buildSfxGalleryUrl } from './sfx-gallery-link.js';
import { configureAppContext } from '../core/app-context.js';
import { nip19 } from 'nostr-tools';

function songEvent(overrides = {}) {
  return {
    id: 'song-event-id',
    pubkey: 'author-pk',
    kind: 30078,
    tags: [['d', 'sfx-song/test-song']],
    content: JSON.stringify({
      version: 1,
      title: 'テスト曲',
      bpm: 120,
      loop: true,
      tracks: [
        { wave: 'square', volume: 0.12, steps: [['C5', 1], [0, 1], [659.25, 2]] },
        { wave: 'noise', volume: 0.1, steps: [[1, 1], [0, 3]] }
      ]
    }),
    ...overrides
  };
}

class FakeAudioParam {
  constructor() { this.value = 0; }
  setValueAtTime = vi.fn((value) => { this.value = value; });
  linearRampToValueAtTime = vi.fn();
  exponentialRampToValueAtTime = vi.fn();
}

class FakeNode {
  constructor() {
    this.frequency = new FakeAudioParam();
    this.gain = new FakeAudioParam();
    this.connect = vi.fn();
    this.disconnect = vi.fn();
    this.start = vi.fn();
    this.stop = vi.fn();
    this.onended = null;
  }
}

class FakeAudioContext {
  static instances = [];

  constructor() {
    this.state = 'running';
    this.currentTime = 0;
    this.sampleRate = 44100;
    this.destination = {};
    this.oscillators = [];
    this.bufferSources = [];
    FakeAudioContext.instances.push(this);
  }

  resume = vi.fn(() => Promise.resolve());
  createGain = vi.fn(() => new FakeNode());
  createBiquadFilter = vi.fn(() => new FakeNode());
  createBuffer = vi.fn((channels, length) => ({
    getChannelData: () => new Float32Array(length)
  }));
  createOscillator = vi.fn(() => {
    const node = new FakeNode();
    this.oscillators.push(node);
    return node;
  });
  createBufferSource = vi.fn(() => {
    const node = new FakeNode();
    this.bufferSources.push(node);
    return node;
  });
}

describe('sanitizeSfxSong', () => {
  it('normalizes note names, noise, loop and duration', () => {
    const song = sanitizeSfxSong(JSON.parse(songEvent().content));
    expect(song.title).toBe('テスト曲');
    expect(song.bpm).toBe(120);
    expect(song.loop).toBe(true);
    expect(song.tracks).toHaveLength(2);
    expect(song.tracks[0].steps[0]).toEqual([523.25, 1]);
    expect(song.tracks[1].steps[0]).toEqual([1, 1]);
    expect(song.beats).toBe(4);
    expect(song.durationSec).toBe(2);
  });

  it('rejects unsupported versions and empty tracks, and clamps unsafe values', () => {
    expect(sanitizeSfxSong({ version: 2, tracks: [{ steps: [[440, 1]] }] })).toBeNull();
    expect(sanitizeSfxSong({ version: 1, tracks: [] })).toBeNull();
    const song = sanitizeSfxSong({
      version: 1,
      bpm: 999,
      tracks: [{ wave: 'unknown', volume: 9, steps: [[440, 99], [99999, 1]] }]
    });
    expect(song.bpm).toBe(300);
    expect(song.tracks[0].wave).toBe('square');
    expect(song.tracks[0].volume).toBe(0.3);
    expect(song.tracks[0].steps).toEqual([[440, 32]]);
  });
});

describe('getSfxSongEventInfo / renderSfxSongBodyHtml', () => {
  it('recognizes only sfx-song kind:30078 events', () => {
    expect(getSfxSongEventInfo(songEvent()).title).toBe('テスト曲');
    expect(getSfxSongEventInfo(songEvent({ kind: 1 }))).toBeNull();
    expect(getSfxSongEventInfo(songEvent({ tags: [['d', 'sfx-pack/test']] }))).toBeNull();
    expect(getSfxSongEventInfo(songEvent({ tags: [['d', 'sfx-song/']] }))).toBeNull();
  });

  it('renders title, BPM, duration, track count, loop and mini piano roll without raw JSON', () => {
    const html = renderSfxSongBodyHtml(songEvent());
    expect(html).toContain('sfx-song-play');
    expect(html).toContain('テスト曲');
    expect(html).toContain('120 BPM · 0:02 · 2トラック · 全体ループ');
    expect(html).toContain('sfx-song-roll');
    expect(html).toContain('sfx-song-roll-svg');
    expect(html).toContain('sfx-song-roll-tr0');
    expect(html).toContain('sfx-song-roll-tr1');
    expect(html).toContain('sfx-song-roll-playhead');
    expect(html).not.toContain('NaN');
    expect(html).not.toContain('"tracks"');
  });

  it('renders noise-only songs cleanly without NaN', () => {
    const ev = songEvent({
      content: JSON.stringify({
        version: 1,
        title: 'リズムだけ',
        bpm: 120,
        tracks: [{ wave: 'noise', volume: 0.15, steps: [[1, 0.5], [0, 0.5], [1, 1]] }]
      })
    });
    const html = renderSfxSongBodyHtml(ev);
    expect(html).toContain('sfx-song-roll');
    expect(html).toContain('sfx-song-roll-tr0');
    expect(html).not.toContain('NaN');
  });

  it('renders withdrawn songs as a disabled card without piano roll', () => {
    const ev = songEvent({ content: JSON.stringify({ version: 1, title: '消えた曲', tracks: [] }) });
    const info = getSfxSongEventInfo(ev);
    expect(info.song).toBeNull();
    expect(info.withdrawn).toBe(true);
    const html = renderSfxSongBodyHtml(ev);
    expect(html).toContain('消えた曲');
    expect(html).toContain('取り下げられています');
    expect(html).toContain('disabled');
    expect(html).not.toContain('sfx-song-roll');
  });
});

describe('sfx song playback', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeAudioContext.instances = [];
    window.AudioContext = FakeAudioContext;
    document.body.innerHTML = '';
    _resetSfxSongForTest();
  });

  afterEach(() => {
    stopSfxSongPlayback();
    _resetSfxSongForTest();
    vi.useRealTimers();
    delete window.AudioContext;
  });

  function makeButton() {
    const button = document.createElement('button');
    button.className = 'sfx-song-play';
    button.textContent = '▶';
    document.body.appendChild(button);
    return button;
  }

  it('fork playback routes tracks through per-track gains and switches live', () => {
    const mk = (n) => ({
      title: 't', bpm: 120, loop: true,
      tracks: Array.from({ length: n }, () => ({ wave: 'square', volume: 0.2, steps: [[440, 1]] }))
    });
    const merged = mergeSfxSongForkSongs([mk(2), mk(1)]);
    const btn = document.createElement('button');
    btn.className = 'sfx-song-play';
    btn.dataset.sfxSongEventId = 'fork-ev';
    document.body.appendChild(btn);
    expect(startSfxSongPlayback(merged, btn, { eventId: 'fork-ev', forkMode: 'root' })).toBe(true);
    const ctx = FakeAudioContext.instances[0];
    // master + 3 track gains come first; root mode mutes the added track
    const gains = ctx.createGain.mock.results.map((r) => r.value);
    const trackGains = gains.slice(1, 4);
    expect(trackGains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, expect.any(Number));
    expect(trackGains[2].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.0001, expect.any(Number));
    // live switch to added-only flips the ramps without restarting
    trackGains.forEach((g) => g.gain.linearRampToValueAtTime.mockClear());
    expect(setSfxSongForkMode('added')).toBe(true);
    expect(trackGains[0].gain.linearRampToValueAtTime).toHaveBeenCalledWith(0.0001, expect.any(Number));
    expect(trackGains[2].gain.linearRampToValueAtTime).toHaveBeenCalledWith(1, expect.any(Number));
    stopSfxSongPlayback();
    expect(setSfxSongForkMode('all')).toBe(false);
  });

  it('shows fork mode buttons on the current card when re-rendered during resolution', async () => {
    const ROOT_ID = 'a'.repeat(64);
    const CHILD_ID = 'c'.repeat(64);
    const ROOT_PK = '1'.repeat(64);
    const CHILD_PK = '2'.repeat(64);
    const mkEv = (id, pubkey, name, content, tags = []) => ({
      id, pubkey, kind: 30078, created_at: 1765000000,
      tags: [['d', 'sfx-song/' + name], ['t', 'nokakoi-sfx'], ['t', 'sfx-song'], ...tags],
      content: JSON.stringify(content)
    });
    const rootEv = mkEv(ROOT_ID, ROOT_PK, 'root-song', {
      version: 1, title: '大元', bpm: 140, loop: true, collab: true,
      tracks: [{ wave: 'square', volume: 0.2, steps: [[440, 1], [0, 1]] }]
    });
    const childEv = mkEv(CHILD_ID, CHILD_PK, 'child-song', {
      version: 1, title: '重ねた', bpm: 140, loop: false,
      tracks: [{ wave: 'triangle', volume: 0.2, steps: [[220, 2]] }]
    }, [
      ['e', ROOT_ID, 'wss://relay.example.com', 'root'],
      ['e', ROOT_ID, 'wss://relay.example.com', 'parent'],
      ['a', '30078:' + ROOT_PK + ':sfx-song/root-song', 'wss://relay.example.com'],
      ['p', ROOT_PK]
    ]);
    let releaseFetch;
    const fetchGate = new Promise((resolve) => { releaseFetch = resolve; });
    configureAppContext({
      state: {
        relays: ['wss://relay.example.com'],
        pool: { querySync: async () => { await fetchGate; return [rootEv]; } }
      }
    });
    try {
      const firstRoot = document.createElement('div');
      firstRoot.innerHTML = renderSfxSongBodyHtml(childEv);
      document.body.appendChild(firstRoot);
      bindSfxSongCard(firstRoot, childEv);
      firstRoot.querySelector('.sfx-song-play').click();
      // 解決中にフィードが再描画され、カードが新しい要素に差し替わる
      const secondRoot = document.createElement('div');
      secondRoot.innerHTML = renderSfxSongBodyHtml(childEv);
      firstRoot.replaceWith(secondRoot);
      bindSfxSongCard(secondRoot, childEv);
      releaseFetch();
      await vi.waitFor(() => {
        expect(secondRoot.querySelector('.sfx-song-play').textContent).toBe('⏹');
      });
      const holder = secondRoot.querySelector('.sfx-song-fork-modes');
      expect(holder.hidden).toBe(false);
      expect(holder.querySelectorAll('.sfx-song-fork-mode')).toHaveLength(3);
      // 現在のカードの切替ボタンで再生中モードが変わる
      const addedBtn = [...holder.querySelectorAll('.sfx-song-fork-mode')]
        .find((el) => el.textContent === '追加トラック');
      addedBtn.click();
      expect(addedBtn.getAttribute('aria-pressed')).toBe('true');
      secondRoot.querySelector('.sfx-song-play').click();
      expect(secondRoot.querySelector('.sfx-song-play').textContent).toBe('▶');
    } finally {
      configureAppContext({ state: null });
    }
  });

  it('binds a card button and toggles playback', () => {
    const root = document.createElement('div');
    root.innerHTML = renderSfxSongBodyHtml(songEvent());
    document.body.appendChild(root);
    expect(bindSfxSongCard(root, songEvent())).toBe(true);
    const button = root.querySelector('.sfx-song-play');
    button.click();
    expect(button.textContent).toBe('⏹');
    expect(button.getAttribute('aria-pressed')).toBe('true');
    const ctx = FakeAudioContext.instances[0];
    expect(ctx.oscillators.length).toBeGreaterThan(0);
    expect(ctx.bufferSources.length).toBeGreaterThan(0);
    button.click();
    expect(button.textContent).toBe('▶');
    expect(button.getAttribute('aria-pressed')).toBe('false');
  });

  it('resumes an interrupted AudioContext (iOS Safari) before playback', () => {
    const song = sanitizeSfxSong(JSON.parse(songEvent().content));
    const button = makeButton();
    expect(toggleSfxSongPlayback(song, button)).toBe(true);
    const ctx = FakeAudioContext.instances[0];
    stopSfxSongPlayback();
    ctx.state = 'interrupted';
    ctx.resume.mockClear();
    expect(toggleSfxSongPlayback(song, button)).toBe(true);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
  });

  it('stops the previous song when another card starts', () => {
    const song = sanitizeSfxSong(JSON.parse(songEvent().content));
    const first = makeButton();
    const second = makeButton();
    expect(toggleSfxSongPlayback(song, first)).toBe(true);
    expect(first.textContent).toBe('⏹');
    expect(toggleSfxSongPlayback(song, second)).toBe(true);
    expect(first.textContent).toBe('▶');
    expect(second.textContent).toBe('⏹');
  });

  it('loops loop songs and stops non-loop songs at the end', () => {
    const loopSong = sanitizeSfxSong({
      version: 1,
      bpm: 120,
      loop: true,
      tracks: [{ wave: 'square', volume: 0.1, steps: [[440, 1]] }]
    });
    const button = makeButton();
    toggleSfxSongPlayback(loopSong, button);
    const ctx = FakeAudioContext.instances[0];
    const firstCount = ctx.oscillators.length;
    ctx.currentTime = 0.6;
    vi.advanceTimersByTime(250);
    expect(ctx.oscillators.length).toBeGreaterThan(firstCount);
    expect(button.textContent).toBe('⏹');
    stopSfxSongPlayback();

    const onceSong = sanitizeSfxSong({
      version: 1,
      bpm: 120,
      loop: false,
      tracks: [{ wave: 'square', volume: 0.1, steps: [[440, 1]] }]
    });
    toggleSfxSongPlayback(onceSong, button);
    ctx.currentTime = 1.2;
    vi.advanceTimersByTime(250);
    expect(button.textContent).toBe('▶');
  });

  it('calls onEnded only on natural end, and fade-out stops without onEnded', () => {
    const onceSong = sanitizeSfxSong({
      version: 1,
      bpm: 120,
      loop: false,
      tracks: [{ wave: 'square', volume: 0.1, steps: [[440, 1]] }]
    });
    const button = makeButton();
    const onEnded = vi.fn();
    expect(startSfxSongPlayback(onceSong, button, { onEnded })).toBe(true);
    const ctx = FakeAudioContext.instances[0];
    ctx.currentTime = 1.2;
    vi.advanceTimersByTime(250);
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(button.textContent).toBe('▶');

    const loopSong = sanitizeSfxSong({
      version: 1,
      bpm: 120,
      loop: true,
      tracks: [{ wave: 'square', volume: 0.1, steps: [[440, 1]] }]
    });
    const onFadeEnded = vi.fn();
    expect(startSfxSongPlayback(loopSong, button, { onEnded: onFadeEnded })).toBe(true);
    expect(button.textContent).toBe('⏹');
    expect(fadeOutSfxSongPlayback(2000)).toBe(true);
    // フェード中はまだ止まらない
    vi.advanceTimersByTime(1000);
    expect(button.textContent).toBe('⏹');
    vi.advanceTimersByTime(1000);
    expect(button.textContent).toBe('▶');
    expect(onFadeEnded).not.toHaveBeenCalled();
    expect(fadeOutSfxSongPlayback(2000)).toBe(false);
  });

  it('stops when the playing card is removed from the document', () => {
    const song = sanitizeSfxSong(JSON.parse(songEvent().content));
    const button = makeButton();
    toggleSfxSongPlayback(song, button);
    button.remove();
    vi.advanceTimersByTime(250);
    expect(button.textContent).toBe('▶');
  });

  it('animates mini piano roll playhead across loop and resets on card switch/stop', () => {
    const ev = songEvent();
    const firstRoot = document.createElement('div');
    firstRoot.innerHTML = renderSfxSongBodyHtml(ev);
    document.body.appendChild(firstRoot);
    bindSfxSongCard(firstRoot, ev);

    const secondRoot = document.createElement('div');
    secondRoot.innerHTML = renderSfxSongBodyHtml(ev);
    document.body.appendChild(secondRoot);
    bindSfxSongCard(secondRoot, ev);

    const firstBtn = firstRoot.querySelector('.sfx-song-play');
    const firstMeta = firstRoot.querySelector('.sfx-song-meta');
    const firstRoll = firstRoot.querySelector('.sfx-song-roll');
    const firstLine = firstRoot.querySelector('.sfx-song-roll-playhead');
    const secondBtn = secondRoot.querySelector('.sfx-song-play');
    const secondMeta = secondRoot.querySelector('.sfx-song-meta');
    const secondRoll = secondRoot.querySelector('.sfx-song-roll');
    const secondLine = secondRoot.querySelector('.sfx-song-roll-playhead');

    expect(firstBtn.getAttribute('aria-label')).toBe('テスト曲 を再生');
    firstBtn.click();
    expect(firstRoll.classList.contains('playing')).toBe(true);
    expect(firstBtn.getAttribute('aria-label')).toBe('テスト曲 を停止');
    expect(firstLine.getAttribute('x1')).toBe('0');
    expect(firstMeta.textContent).toBe('120 BPM · 0:00 / 0:02 · 2トラック · 全体ループ');

    const ctx = FakeAudioContext.instances[0];
    ctx.currentTime = 1.0;
    vi.advanceTimersByTime(250);
    expect(firstLine.getAttribute('x1')).toBe('475');
    expect(firstLine.getAttribute('x2')).toBe('475');
    expect(firstMeta.textContent).toBe('120 BPM · 0:00 / 0:02 · 2トラック · 全体ループ');

    ctx.currentTime = 1.2;
    vi.advanceTimersByTime(250);
    expect(firstMeta.textContent).toBe('120 BPM · 0:01 / 0:02 · 2トラック · 全体ループ');

    ctx.currentTime = 2.55;
    vi.advanceTimersByTime(250);
    expect(firstLine.getAttribute('x1')).toBe('250');
    expect(firstMeta.textContent).toBe('120 BPM · 0:00 / 0:02 · 2トラック · 全体ループ');

    secondBtn.click();
    expect(firstRoll.classList.contains('playing')).toBe(false);
    expect(firstLine.getAttribute('x1')).toBe('0');
    expect(firstLine.getAttribute('x2')).toBe('0');
    expect(firstBtn.getAttribute('aria-label')).toBe('テスト曲 を再生');
    expect(firstMeta.textContent).toBe('120 BPM · 0:02 · 2トラック · 全体ループ');
    expect(secondRoll.classList.contains('playing')).toBe(true);
    expect(secondMeta.textContent).toBe('120 BPM · 0:00 / 0:02 · 2トラック · 全体ループ');

    secondBtn.click();
    expect(secondRoll.classList.contains('playing')).toBe(false);
    expect(secondLine.getAttribute('x1')).toBe('0');
    expect(secondMeta.textContent).toBe('120 BPM · 0:02 · 2トラック · 全体ループ');
  });

  it('shares a single AudioContext instance with famicom-sfx', async () => {
    const { playFamicomSfx, _resetFamicomSfxForTest } = await import('./famicom-sfx.js');
    localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));
    try {
      expect(playFamicomSfx('tab')).toBe(true);
      expect(FakeAudioContext.instances).toHaveLength(1);

      const song = sanitizeSfxSong(JSON.parse(songEvent().content));
      const button = makeButton();
      expect(toggleSfxSongPlayback(song, button)).toBe(true);
      expect(FakeAudioContext.instances).toHaveLength(1);
    } finally {
      _resetFamicomSfxForTest();
      localStorage.clear();
    }
  });

  it('renders optional gallery link for valid 64-hex song events and omits it otherwise', () => {
    const validEvent = songEvent({ pubkey: 'a'.repeat(64) });
    const withoutOptionHtml = renderSfxSongBodyHtml(validEvent);
    expect(withoutOptionHtml).not.toContain('sfx-gallery-link');
    expect(withoutOptionHtml).not.toContain('has-gallery-link');

    const root = document.createElement('div');
    root.innerHTML = renderSfxSongBodyHtml(validEvent, { includeTitleIcon: true, includeGalleryLink: true });
    expect(root.querySelector('.sfx-song-body').classList.contains('has-gallery-link')).toBe(true);
    const link = root.querySelector('.sfx-gallery-link');
    expect(link).not.toBeNull();
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.textContent).toBe('↗');
    expect(link.getAttribute('aria-label')).toBe('テスト曲 を nokakoi SFX ギャラリーで開く');

    const href = link.getAttribute('href');
    expect(href).toBe(buildSfxGalleryUrl(validEvent));
    expect(href.startsWith('https://nokakoi.com/docs/sfx/gallery/?song=naddr1')).toBe(true);
    const decoded = nip19.decode(encodeSfxNaddr(validEvent));
    expect(decoded.type).toBe('naddr');
    expect(decoded.data).toEqual({
      kind: 30078,
      pubkey: 'a'.repeat(64),
      identifier: 'sfx-song/test-song',
      relays: []
    });

    const dummyPubkeyHtml = renderSfxSongBodyHtml(songEvent({ pubkey: 'author-pk' }), { includeGalleryLink: true });
    expect(dummyPubkeyHtml).not.toContain('sfx-gallery-link');
    expect(dummyPubkeyHtml).not.toContain('has-gallery-link');

    const withdrawnHtml = renderSfxSongBodyHtml(
      songEvent({ pubkey: 'a'.repeat(64), content: JSON.stringify({ version: 1, title: '取り下げ曲', tracks: [] }) }),
      { includeGalleryLink: true }
    );
    expect(withdrawnHtml).not.toContain('sfx-gallery-link');
    expect(buildSfxGalleryUrl(validEvent, { baseUrl: 'javascript:alert(1)' })).toBe('');
  });

  it('clears onEnded during fadeOutSfxSongPlayback and sets initial gain value', () => {
    vi.useFakeTimers();
    try {
      const song = sanitizeSfxSong(JSON.parse(songEvent({
        content: JSON.stringify({
          version: 1,
          title: '短曲',
          bpm: 120,
          loop: false,
          tracks: [{ wave: 'square', volume: 0.12, steps: [['C5', 1]] }]
        })
      }).content));
      const button = makeButton();
      const onEnded = vi.fn();
      expect(startSfxSongPlayback(song, button, { volume: 0.1, onEnded })).toBe(true);
      const ctx = FakeAudioContext.instances[0];
      expect(ctx.createGain).toHaveBeenCalled();

      expect(fadeOutSfxSongPlayback(500)).toBe(true);
      ctx.currentTime = 10;
      vi.advanceTimersByTime(600);
      expect(onEnded).not.toHaveBeenCalled();
    } finally {
      stopSfxSongPlayback();
      vi.useRealTimers();
    }
  });

  it('setSfxSongPlaybackVolume updates gain only for matching button and not during fade', () => {
    vi.useFakeTimers();
    try {
      const song = sanitizeSfxSong(JSON.parse(songEvent({
        content: JSON.stringify({
          version: 1,
          title: '音量テスト',
          bpm: 120,
          loop: true,
          tracks: [{ wave: 'square', volume: 0.12, steps: [['C5', 4]] }]
        })
      }).content));
      const button = makeButton();
      const otherBtn = makeButton();
      expect(setSfxSongPlaybackVolume(button, 0.5)).toBe(false);
      expect(startSfxSongPlayback(song, button, { volume: 0.45 })).toBe(true);
      const ctx = FakeAudioContext.instances[0];
      const masterGain = ctx.createGain.mock.results[0].value;
      expect(masterGain.gain.value).toBe(0.45);

      expect(setSfxSongPlaybackVolume(otherBtn, 0.9)).toBe(false);
      expect(masterGain.gain.value).toBe(0.45);

      expect(setSfxSongPlaybackVolume(button, 0.75)).toBe(true);
      expect(masterGain.gain.value).toBe(0.75);

      expect(setSfxSongPlaybackVolume(button, 1.5)).toBe(true);
      expect(masterGain.gain.value).toBe(1);

      expect(fadeOutSfxSongPlayback(500)).toBe(true);
      const callsBefore = masterGain.gain.setValueAtTime.mock.calls.length;
      expect(setSfxSongPlaybackVolume(button, 0.2)).toBe(true);
      expect(masterGain.gain.setValueAtTime.mock.calls.length).toBe(callsBefore);
    } finally {
      stopSfxSongPlayback();
      vi.useRealTimers();
    }
  });
});

describe('JP-04 fork helpers', () => {
  const ROOT_ID = 'a'.repeat(64);
  const MID_ID = 'b'.repeat(64);
  const CHILD_ID = 'c'.repeat(64);
  const ROOT_PK = '1'.repeat(64);
  const CHILD_PK = '2'.repeat(64);

  function forkEvent(id, pubkey, name, content, tags = []) {
    return {
      id,
      pubkey,
      kind: 30078,
      created_at: 1765000000,
      tags: [['d', 'sfx-song/' + name], ['t', 'nokakoi-sfx'], ['t', 'sfx-song'], ...tags],
      content: JSON.stringify(content)
    };
  }
  const rootContent = {
    version: 1, title: '大元', bpm: 140, loop: true, collab: true,
    tracks: [{ wave: 'square', volume: 0.2, steps: [[440, 1], [0, 1]] }]
  };
  const childContent = {
    version: 1, title: '重ねた', bpm: 140, loop: false,
    tracks: [{ wave: 'triangle', volume: 0.2, steps: [[220, 2]] }]
  };
  const rootEv = forkEvent(ROOT_ID, ROOT_PK, 'root-song', rootContent);
  const childEv = forkEvent(CHILD_ID, CHILD_PK, 'child-song', childContent, [
    ['e', ROOT_ID, 'wss://relay.example.com', 'root'],
    ['e', ROOT_ID, 'wss://relay.example.com', 'parent'],
    ['a', '30078:' + ROOT_PK + ':sfx-song/root-song', 'wss://relay.example.com'],
    ['p', ROOT_PK]
  ]);
  const byId = (map) => async (id) => map[id] || null;

  it('getSfxSongForkTags extracts root/parent/a/p', () => {
    const tags = getSfxSongForkTags(childEv);
    expect(tags.rootId).toBe(ROOT_ID);
    expect(tags.parentId).toBe(ROOT_ID);
    expect(tags.address).toBe('30078:' + ROOT_PK + ':sfx-song/root-song');
    expect(tags.pubkeys).toEqual([ROOT_PK]);
    expect(tags.relays).toEqual(['wss://relay.example.com']);
    expect(getSfxSongForkTags(rootEv)).toBeNull();
  });

  it('resolves a two-level fork and layers tracks with root bpm/loop', async () => {
    const result = await resolveSfxSongFork(childEv, byId({ [ROOT_ID]: rootEv }));
    expect(result.status).toBe('ok');
    expect(result.song.tracks).toHaveLength(2);
    expect(result.song.tracks[0].wave).toBe('square');
    expect(result.song.tracks[1].wave).toBe('triangle');
    expect(result.song.bpm).toBe(140);
    expect(result.song.loop).toBe(true);
    expect(result.song.title).toBe('重ねた');
    expect(result.song.fork.missing).toBe(false);
  });

  it('returns partial when an intermediate song is missing', async () => {
    const midEv = forkEvent(MID_ID, CHILD_PK, 'mid-song', childContent, [
      ['e', ROOT_ID, '', 'root'],
      ['e', ROOT_ID, '', 'parent']
    ]);
    const topEv = forkEvent(CHILD_ID, CHILD_PK, 'top-song', childContent, [
      ['e', ROOT_ID, '', 'root'],
      ['e', MID_ID, '', 'parent']
    ]);
    const result = await resolveSfxSongFork(topEv, byId({ [MID_ID]: midEv }));
    expect(result.status).toBe('partial');
    expect(result.missing).toBe(true);
    expect(result.song.tracks).toHaveLength(2);
  });

  it('rejects bpm mismatch on raw values', async () => {
    const badChild = forkEvent(CHILD_ID, CHILD_PK, 'child-song', { ...childContent, bpm: 141 }, [
      ['e', ROOT_ID, '', 'root'],
      ['e', ROOT_ID, '', 'parent']
    ]);
    const result = await resolveSfxSongFork(badChild, byId({ [ROOT_ID]: rootEv }));
    expect(result.status).toBe('invalid');
  });

  it('rejects when the root does not allow collab', async () => {
    const noCollabRoot = forkEvent(ROOT_ID, ROOT_PK, 'root-song', { ...rootContent, collab: false });
    const result = await resolveSfxSongFork(childEv, byId({ [ROOT_ID]: noCollabRoot }));
    expect(result.status).toBe('invalid');
  });

  it('rejects cycles', async () => {
    const aEv = forkEvent(ROOT_ID, ROOT_PK, 'a-song', childContent, [
      ['e', MID_ID, '', 'root'],
      ['e', MID_ID, '', 'parent']
    ]);
    const bEv = forkEvent(MID_ID, CHILD_PK, 'b-song', childContent, [
      ['e', ROOT_ID, '', 'root'],
      ['e', ROOT_ID, '', 'parent']
    ]);
    const result = await resolveSfxSongFork(aEv, byId({ [ROOT_ID]: aEv, [MID_ID]: bEv }));
    expect(result.status).toBe('invalid');
  });

  it('rejects chains deeper than 16 levels', async () => {
    const map = {};
    let prevId = ROOT_ID;
    map[ROOT_ID] = rootEv;
    for (let i = 0; i < 17; i++) {
      const id = String(i).padStart(2, '0').repeat(32);
      map[id] = forkEvent(id, CHILD_PK, 'song-' + i, childContent, [
        ['e', ROOT_ID, '', 'root'],
        ['e', prevId, '', 'parent']
      ]);
      prevId = id;
    }
    const topId = prevId;
    const result = await resolveSfxSongFork(map[topId], byId(map));
    expect(result.status).toBe('invalid');
  });

  it('merge caps layered tracks at 8', () => {
    const mk = (n) => ({
      title: 't', bpm: 120, loop: false,
      tracks: Array.from({ length: n }, () => ({ wave: 'square', volume: 0.2, steps: [[440, 1]] }))
    });
    const merged = mergeSfxSongForkSongs([mk(4), mk(4), mk(4)]);
    expect(merged.tracks).toHaveLength(8);
  });

  it('renderSfxSongBodyHtml labels fork songs', () => {
    const html = renderSfxSongBodyHtml(childEv);
    expect(html).toContain('フォーク');
    expect(html).toContain('sfx-song-fork-modes');
  });

  it('merge keeps fork layer boundaries under the 8-track cap', () => {
    const mk = (n, title) => ({
      title, bpm: 120, loop: false,
      tracks: Array.from({ length: n }, () => ({ wave: 'square', volume: 0.2, steps: [[440, 1]] }))
    });
    const merged = mergeSfxSongForkSongs([mk(3, 'root'), mk(4, 'mid'), mk(4, 'child')]);
    expect(merged.tracks).toHaveLength(8);
    expect(merged.forkLayers).toEqual([
      { start: 0, count: 3, title: 'root' },
      { start: 3, count: 4, title: 'mid' },
      { start: 7, count: 1, title: 'child' }
    ]);
  });

  it('buildSfxSongForkModes masks all / root / added', () => {
    const mk = (n) => ({
      title: 't', bpm: 120, loop: false,
      tracks: Array.from({ length: n }, () => ({ wave: 'square', volume: 0.2, steps: [[440, 1]] }))
    });
    const merged = mergeSfxSongForkSongs([mk(2), mk(1)]);
    const modes = buildSfxSongForkModes(merged);
    expect(modes.map((m) => m.id)).toEqual(['all', 'root', 'added']);
    expect(modes[0].mask).toEqual([true, true, true]);
    expect(modes[1].mask).toEqual([true, true, false]);
    expect(modes[2].mask).toEqual([false, false, true]);
    expect(buildSfxSongForkModes(mk(2))).toEqual([]);
  });


  it('legacy embedded-parent forks still sanitize and play as normal songs', () => {
    const legacy = forkEvent(CHILD_ID, CHILD_PK, 'legacy-song', {
      version: 1, title: '旧形', bpm: 120, collab: false,
      parent: JSON.stringify(rootEv),
      tracks: [
        { wave: 'square', volume: 0.2, steps: [[440, 1]] },
        { wave: 'triangle', volume: 0.2, steps: [[220, 1]] }
      ]
    });
    const info = getSfxSongEventInfo(legacy);
    expect(info.song.tracks).toHaveLength(2);
    expect(getSfxSongForkTags(legacy)).toBeNull();
  });
});
