// @vitest-environment jsdom

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

vi.mock('./i18n.js', () => ({
  t: (key, params) => {
    const dict = {
      'sfxSong.untitled': '無題の曲',
      'sfxSong.play': '曲を再生',
      'sfxSong.stop': '曲を停止',
      'sfxSong.meta': '{bpm} BPM · {duration} · {tracks}トラック',
      'sfxSong.loop': '全体ループ',
      'sfxSong.unavailable': '再生できません',
      'sfxSong.withdrawn': '取り下げられています',
      'sfxPack.unnamed': '名称未設定',
      'sfxPack.cardMeta': '{count}音 · {wave}',
      'sfxPack.applyCard': 'このパックを適用',
      'sfxPack.appliedCard': '適用中',
      'sfxPack.unavailable': '試聴できません',
      'sfxPack.withdrawn': '取り下げられています',
      'sfx.preview': '試聴'
    };
    let s = dict[key] || key;
    if (params && typeof params === 'object') {
      for (const [k, v] of Object.entries(params)) s = s.replaceAll('{' + k + '}', String(v));
    }
    return s;
  }
}));

import {
  sanitizeSfxSong as refSanitizeSfxSong,
  getSfxSongEventInfo as refGetSfxSongEventInfo
} from './sfx-song.js';
import { sanitizeSfxPack as refSanitizeSfxPack } from './famicom-sfx.js';
import { getSfxPackEventInfo as refGetSfxPackEventInfo } from './sfx-pack-card.js';

import {
  sanitizeSfxSong,
  sanitizeSfxPack,
  getSfxSongEventInfo,
  getSfxSongForkTags,
  mergeSfxSongForkSongs,
  resolveSfxSongFork,
  getSfxPackEventInfo,
  isSfxEvent,
  getSfxEventInfo,
  formatSfxSongDuration,
  renderSfxSongRollSvg,
  playSfxSong,
  stopSfxSong,
  playSfxPackSound,
  setSharedAudioContextProvider,
  encodeSfxNaddr,
  buildSfxGalleryUrl,
  _resetForTest
} from '../../docs/sfx/cards/nokakoi-sfx-card.js';
import { nip19 } from 'nostr-tools';

function songEvent(overrides = {}) {
  return {
    id: 'song-event-id',
    pubkey: 'a'.repeat(64),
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

function packEvent(overrides = {}) {
  return {
    id: 'pack-event-id',
    pubkey: 'b'.repeat(64),
    kind: 30078,
    tags: [['d', 'sfx-pack/test-pack']],
    content: JSON.stringify({
      version: 1,
      title: 'テストパック',
      wave: 'triangle',
      volume: 0.12,
      sounds: {
        zap: [[1318.51, 0.06]],
        customZ: [[440, 0.05]],
        customA: [['A4', 0.05]],
        tab: [[523.25, 0.04], [659.25, 0.04]]
      }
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
  close = vi.fn(() => Promise.resolve());
  addEventListener = vi.fn();
  createGain = vi.fn(() => new FakeNode());
  createBiquadFilter = vi.fn(() => new FakeNode());
  createBuffer = vi.fn((_channels, length) => ({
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

describe('nokakoi-sfx-card spec parity & pure helpers', () => {
  it('matches nokakoi sanitizeSfxSong across valid, clamped, and invalid inputs', () => {
    const cases = [
      JSON.parse(songEvent().content),
      songEvent(),
      { version: 2, tracks: [{ steps: [[440, 1]] }] },
      { version: 1, tracks: [] },
      {
        version: 1,
        title: '  \x00Hello\x7fWorld  ',
        bpm: 999,
        loop: 'yes',
        tracks: [
          { wave: 'unknown', volume: 9, steps: [[440, 99], [99999, 1], ['Bb3', 0.25]] },
          { wave: 'noise', volume: 0.001, steps: [[500, 0.5], [0, 0.5]] }
        ]
      },
      null,
      'not-an-object'
    ];
    for (const input of cases) {
      expect(sanitizeSfxSong(input)).toEqual(refSanitizeSfxSong(input));
    }
  });

  it('matches nokakoi sanitizeSfxPack across valid, clamped, and invalid inputs', () => {
    const cases = [
      JSON.parse(packEvent().content),
      packEvent(),
      { version: 1, wave: 'noise', volume: 5, sounds: { 'bad key!': [[440, 0.1]], ok_1: [['C5', 2], [99999, 0.2], [440, 0.5]] } },
      { version: 1, sounds: {} },
      null
    ];
    for (const input of cases) {
      expect(sanitizeSfxPack(input)).toEqual(refSanitizeSfxPack(input));
    }
  });

  it('matches nokakoi getSfxSongEventInfo and getSfxPackEventInfo', () => {
    const songCases = [
      songEvent(),
      songEvent({ kind: 1 }),
      songEvent({ tags: [['d', 'sfx-pack/test']] }),
      songEvent({ tags: [['d', 'sfx-song/']] }),
      songEvent({ content: JSON.stringify({ version: 1, title: '消えた曲', tracks: [] }) }),
      songEvent({ content: '{broken' })
    ];
    for (const ev of songCases) {
      const actual = getSfxSongEventInfo(ev);
      const expected = refGetSfxSongEventInfo(ev);
      if (expected === null) expect(actual).toBeNull();
      else expect(actual).toEqual({ type: 'song', ...expected });
    }

    const packCases = [
      packEvent(),
      packEvent({ kind: 1 }),
      packEvent({ tags: [['d', 'sfx-song/test']] }),
      packEvent({ tags: [['d', 'sfx-pack/']] }),
      packEvent({ content: JSON.stringify({ version: 1, title: '消えたパック', sounds: {} }) }),
      packEvent({ content: '{broken' })
    ];
    for (const ev of packCases) {
      const actual = getSfxPackEventInfo(ev);
      const expected = refGetSfxPackEventInfo(ev);
      if (expected === null) expect(actual).toBeNull();
      else expect(actual).toEqual({ type: 'pack', ...expected });
    }
  });

  it('provides isSfxEvent, getSfxEventInfo, formatSfxSongDuration, and safe renderSfxSongRollSvg', () => {
    expect(isSfxEvent(songEvent())).toBe('song');
    expect(isSfxEvent(packEvent())).toBe('pack');
    expect(isSfxEvent({ kind: 1, tags: [] })).toBeNull();
    expect(getSfxEventInfo(songEvent()).type).toBe('song');
    expect(getSfxEventInfo(packEvent()).type).toBe('pack');
    expect(getSfxEventInfo({ kind: 1, tags: [] })).toBeNull();
    expect(formatSfxSongDuration(65)).toBe('1:05');

    const pitchAndNoise = sanitizeSfxSong({
      version: 1,
      title: '<script>alert(1)</script>',
      bpm: 120,
      tracks: [
        { wave: 'square', volume: 0.1, steps: [['C5', 1], ['E5', 1]] },
        { wave: 'noise', volume: 0.1, steps: [[1, 1], [0, 1]] }
      ]
    });
    const svg = renderSfxSongRollSvg(pitchAndNoise);
    expect(svg).toContain('sfx-roll-svg');
    expect(svg).toContain('sfx-roll-tr0');
    expect(svg).toContain('sfx-roll-tr1');
    expect(svg).toContain('sfx-roll-playhead');
    expect(svg).not.toContain('NaN');
    expect(svg).not.toContain('<script>');

    const noiseOnly = sanitizeSfxSong({
      version: 1,
      bpm: 120,
      tracks: [{ wave: 'noise', volume: 0.1, steps: [[1, 0.5], [0, 0.5], [1, 1]] }]
    });
    expect(renderSfxSongRollSvg(noiseOnly)).toContain('sfx-roll-tr0');
    expect(renderSfxSongRollSvg(noiseOnly)).not.toContain('NaN');

    const pitchOnly = sanitizeSfxSong({
      version: 1,
      bpm: 120,
      tracks: [{ wave: 'triangle', volume: 0.1, steps: [['A4', 2]] }]
    });
    expect(renderSfxSongRollSvg(pitchOnly)).toContain('sfx-roll-tr0');
    expect(renderSfxSongRollSvg(pitchOnly)).not.toContain('NaN');
  });
});

describe('<nokakoi-sfx-card> Web Component', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeAudioContext.instances = [];
    window.AudioContext = FakeAudioContext;
    document.documentElement.lang = 'ja';
    document.body.innerHTML = '';
    _resetForTest();
  });

  afterEach(() => {
    stopSfxSong();
    _resetForTest();
    vi.useRealTimers();
    delete window.AudioContext;
  });

  it('renders song card in Shadow DOM, toggles playback, animates playhead, and stops at end', () => {
    const card = document.createElement('nokakoi-sfx-card');
    const onceEv = songEvent({
      content: JSON.stringify({
        version: 1,
        title: 'ワンショット曲',
        bpm: 120,
        loop: false,
        tracks: [{ wave: 'square', volume: 0.12, steps: [['C5', 2]] }]
      })
    });
    card.event = onceEv;
    document.body.appendChild(card);

    expect(FakeAudioContext.instances).toHaveLength(0);
    const root = card.shadowRoot;
    expect(root.querySelector('.title').textContent).toBe('ワンショット曲');
    expect(root.querySelector('.meta').textContent).toBe('120 BPM · 0:01 · 1トラック');
    expect(root.querySelector('.sfx-roll-svg')).not.toBeNull();

    const onPlay = vi.fn();
    const onStop = vi.fn();
    card.addEventListener('nokakoi-sfx-play', onPlay);
    card.addEventListener('nokakoi-sfx-stop', onStop);

    const playBtn = root.querySelector('.play-btn');
    expect(playBtn.getAttribute('aria-label')).toBe('ワンショット曲 を再生');
    playBtn.click();
    expect(FakeAudioContext.instances).toHaveLength(1);
    expect(card.playing).toBe(true);
    expect(playBtn.textContent).toBe('⏹');
    expect(playBtn.getAttribute('aria-pressed')).toBe('true');
    expect(playBtn.getAttribute('aria-label')).toBe('ワンショット曲 を停止');
    expect(root.querySelector('.meta').textContent).toBe('120 BPM · 0:00 / 0:01 · 1トラック');
    expect(onPlay).toHaveBeenCalledTimes(1);

    const ctx = FakeAudioContext.instances[0];
    ctx.currentTime = 0.55;
    vi.advanceTimersByTime(250);
    expect(root.querySelector('.sfx-roll-playhead').getAttribute('x1')).toBe('500');

    ctx.currentTime = 1.2;
    vi.advanceTimersByTime(250);
    expect(card.playing).toBe(false);
    expect(playBtn.textContent).toBe('▶');
    expect(playBtn.getAttribute('aria-pressed')).toBe('false');
    expect(playBtn.getAttribute('aria-label')).toBe('ワンショット曲 を再生');
    expect(root.querySelector('.meta').textContent).toBe('120 BPM · 0:01 · 1トラック');
    expect(onStop).toHaveBeenCalledTimes(1);
  });

  it('animates playhead across loops, updates elapsed time, and stops previous card when another starts', () => {
    const card1 = document.createElement('nokakoi-sfx-card');
    card1.event = songEvent();
    const card2 = document.createElement('nokakoi-sfx-card');
    card2.event = songEvent();
    document.body.append(card1, card2);

    const stopEvents1 = [];
    card1.addEventListener('nokakoi-sfx-stop', (e) => stopEvents1.push(e));

    card1.shadowRoot.querySelector('.play-btn').click();
    const ctx = FakeAudioContext.instances[0];
    ctx.currentTime = 1.0;
    vi.advanceTimersByTime(250);
    expect(card1.shadowRoot.querySelector('.sfx-roll-playhead').getAttribute('x1')).toBe('475');
    expect(card1.shadowRoot.querySelector('.meta').textContent).toBe('120 BPM · 0:00 / 0:02 · 2トラック · 全体ループ');

    ctx.currentTime = 1.2;
    vi.advanceTimersByTime(250);
    expect(card1.shadowRoot.querySelector('.meta').textContent).toBe('120 BPM · 0:01 / 0:02 · 2トラック · 全体ループ');

    ctx.currentTime = 2.55;
    vi.advanceTimersByTime(250);
    expect(card1.shadowRoot.querySelector('.sfx-roll-playhead').getAttribute('x1')).toBe('250');
    expect(card1.shadowRoot.querySelector('.meta').textContent).toBe('120 BPM · 0:00 / 0:02 · 2トラック · 全体ループ');

    card2.shadowRoot.querySelector('.play-btn').click();
    expect(card1.playing).toBe(false);
    expect(card1.shadowRoot.querySelector('.play-btn').textContent).toBe('▶');
    expect(card1.shadowRoot.querySelector('.sfx-roll-playhead').getAttribute('x1')).toBe('0');
    expect(card1.shadowRoot.querySelector('.meta').textContent).toBe('120 BPM · 0:02 · 2トラック · 全体ループ');
    expect(stopEvents1).toHaveLength(1);
    expect(card2.playing).toBe(true);
    expect(card2.shadowRoot.querySelector('.play-btn').textContent).toBe('⏹');
  });

  it('stops playback when disconnected or event changes, but preserves playback on theme/lang updates', () => {
    const card = document.createElement('nokakoi-sfx-card');
    card.event = songEvent();
    document.body.appendChild(card);

    card.play();
    expect(card.playing).toBe(true);

    card.setAttribute('theme', 'light');
    card.setAttribute('lang', 'en');
    card.setAttribute('author', 'alice');
    card.setAttribute('hide-header', '');
    card.setAttribute('frameless', '');
    expect(card.playing).toBe(true);
    expect(card.shadowRoot.querySelector('.play-btn').textContent).toBe('⏹');
    expect(card.shadowRoot.querySelector('.play-btn').getAttribute('aria-label')).toBe('Stop テスト曲');
    expect(card.shadowRoot.querySelector('.meta').textContent).toContain('Loop all');

    card.event = packEvent();
    expect(card.playing).toBe(false);

    card.event = songEvent();
    card.play();
    expect(card.playing).toBe(true);
    card.remove();
    expect(card.playing).toBe(false);
  });

  it('renders withdrawn and invalid songs/packs as disabled cards without raw JSON', () => {
    const card = document.createElement('nokakoi-sfx-card');
    document.body.appendChild(card);

    card.event = songEvent({ content: JSON.stringify({ version: 1, title: '取り下げ曲', tracks: [] }) });
    expect(card.shadowRoot.querySelector('.title').textContent).toBe('取り下げ曲');
    expect(card.shadowRoot.querySelector('.meta').textContent).toBe('取り下げられています');
    expect(card.shadowRoot.querySelector('.play-btn').disabled).toBe(true);
    expect(card.shadowRoot.querySelector('.roll')).toBeNull();

    card.event = songEvent({ content: '{broken' });
    expect(card.shadowRoot.querySelector('.meta').textContent).toBe('再生できません');
    expect(card.shadowRoot.textContent).not.toContain('broken');

    card.event = packEvent({ content: JSON.stringify({ version: 1, title: '消えたパック', sounds: {} }) });
    expect(card.shadowRoot.querySelector('.meta').textContent).toBe('取り下げられています');
    expect(card.shadowRoot.querySelector('.sound-btn')).toBeNull();

    card.event = packEvent({ content: '{broken' });
    expect(card.shadowRoot.querySelector('.meta').textContent).toBe('試聴できません');
    expect(card.shadowRoot.textContent).not.toContain('broken');
  });

  it('renders pack card with ordered sounds, audition highlight, and optional show-apply/applied', () => {
    const card = document.createElement('nokakoi-sfx-card');
    card.event = packEvent();
    document.body.appendChild(card);

    const soundsGroup = card.shadowRoot.querySelector('.sounds');
    expect(soundsGroup.getAttribute('role')).toBe('group');
    expect(soundsGroup.getAttribute('aria-label')).toBe('試聴: テストパック');
    const soundNames = Array.from(card.shadowRoot.querySelectorAll('.sound-btn')).map((b) => b.dataset.sound);
    expect(soundNames).toEqual(['tab', 'zap', 'customA', 'customZ']);
    expect(card.shadowRoot.querySelector('.apply-btn')).toBeNull();

    const auditions = [];
    card.addEventListener('nokakoi-sfx-audition', (e) => auditions.push(e.detail));
    const tabBtn = card.shadowRoot.querySelector('[data-sound="tab"]');
    const zapBtn = card.shadowRoot.querySelector('[data-sound="zap"]');
    tabBtn.click();
    expect(FakeAudioContext.instances).toHaveLength(1);
    const ctx = FakeAudioContext.instances[0];
    expect(ctx.oscillators).toHaveLength(2);
    expect(ctx.oscillators[0].type).toBe('triangle');
    expect(auditions[0].sound).toBe('tab');
    expect(tabBtn.classList.contains('playing')).toBe(true);

    zapBtn.click();
    expect(tabBtn.classList.contains('playing')).toBe(false);
    expect(zapBtn.classList.contains('playing')).toBe(true);
    vi.advanceTimersByTime(200);
    expect(zapBtn.classList.contains('playing')).toBe(false);

    card.setAttribute('show-apply', '');
    const applies = [];
    card.addEventListener('nokakoi-sfx-apply', (e) => applies.push(e.detail));
    const applyBtn = card.shadowRoot.querySelector('.apply-btn');
    expect(applyBtn).not.toBeNull();
    expect(applyBtn.disabled).toBe(false);
    applyBtn.click();
    expect(applies).toHaveLength(1);
    expect(applies[0].pack.title).toBe('テストパック');

    card.setAttribute('applied', '');
    const appliedBtn = card.shadowRoot.querySelector('.apply-btn');
    expect(appliedBtn.disabled).toBe(true);
    expect(appliedBtn.textContent).toBe('適用中');
  });

  it('parses inline <script type="application/json"> for both event JSON and raw content JSON', () => {
    const songEl = document.createElement('nokakoi-sfx-card');
    const sScript = document.createElement('script');
    sScript.type = 'application/json';
    sScript.textContent = JSON.stringify({
      version: 1,
      title: 'Inline Raw Song',
      bpm: 140,
      tracks: [{ wave: 'square', volume: 0.1, steps: [['C5', 1], ['E5', 1]] }]
    });
    songEl.appendChild(sScript);
    document.body.appendChild(songEl);
    expect(songEl.info.type).toBe('song');
    expect(songEl.shadowRoot.querySelector('.title').textContent).toBe('Inline Raw Song');

    const packEl = document.createElement('nokakoi-sfx-card');
    const pScript = document.createElement('script');
    pScript.type = 'application/json';
    pScript.textContent = JSON.stringify(packEvent());
    packEl.appendChild(pScript);
    document.body.appendChild(packEl);
    expect(packEl.info.type).toBe('pack');
    expect(packEl.shadowRoot.querySelector('.title').textContent).toBe('テストパック');
  });

  it('sanitizes XSS payloads, validates author-href, stops click propagation, and supports lang/labels', () => {
    const wrapper = document.createElement('div');
    const wrapperClicks = vi.fn();
    wrapper.addEventListener('click', wrapperClicks);

    const card = document.createElement('nokakoi-sfx-card');
    card.setAttribute('author', '<img src=x onerror=alert(1)>');
    card.setAttribute('author-href', 'javascript:alert(1)');
    card.setAttribute('show-apply', '');
    card.event = songEvent({
      tags: [['d', 'sfx-song/<script>bad</script>']],
      content: JSON.stringify({
        version: 1,
        title: '<img src=x onerror=alert(1)>',
        bpm: 120,
        tracks: [{ wave: 'square', volume: 0.1, steps: [['C5', 1]] }]
      })
    });
    wrapper.appendChild(card);
    document.body.appendChild(wrapper);

    expect(card.shadowRoot.querySelector('img')).toBeNull();
    expect(card.shadowRoot.querySelector('script')).toBeNull();
    expect(card.shadowRoot.querySelector('.title').textContent).toBe('<img src=x onerror=alert(1)>');
    expect(card.shadowRoot.querySelector('.author-link')).toBeNull();

    card.setAttribute('author-href', '//evil.example.com');
    expect(card.shadowRoot.querySelector('.author-link')).toBeNull();

    card.setAttribute('author-href', 'https://example.com/npub1');
    const link = card.shadowRoot.querySelector('.author-link');
    expect(link).not.toBeNull();
    expect(link.getAttribute('href')).toBe('https://example.com/npub1');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');

    link.click();
    card.shadowRoot.querySelector('.play-btn').click();
    expect(wrapperClicks).not.toHaveBeenCalled();

    card.event = packEvent();
    card.shadowRoot.querySelector('.sound-btn').click();
    card.shadowRoot.querySelector('.apply-btn').click();
    expect(wrapperClicks).not.toHaveBeenCalled();

    card.setAttribute('lang', 'en');
    expect(card.shadowRoot.querySelector('.apply-btn').textContent).toBe('Apply this pack');
    card.labels = { apply: 'Use Sound Pack' };
    expect(card.shadowRoot.querySelector('.apply-btn').textContent).toBe('Use Sound Pack');
  });

  it('shares a single AudioContext across song/pack playback, resumes interrupted ctx, and supports custom provider', () => {
    const song = sanitizeSfxSong(JSON.parse(songEvent().content));
    const pack = sanitizeSfxPack(JSON.parse(packEvent().content));

    expect(playSfxPackSound(pack, 'tab')).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(1);

    const handle = playSfxSong(song);
    expect(handle.isPlaying()).toBe(true);
    expect(FakeAudioContext.instances).toHaveLength(1);

    const ctx = FakeAudioContext.instances[0];
    ctx.state = 'interrupted';
    ctx.resume.mockClear();
    playSfxSong(song);
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    stopSfxSong();

    const customCtx = new FakeAudioContext();
    const provider = vi.fn(() => customCtx);
    setSharedAudioContextProvider(provider);
    expect(playSfxPackSound(pack, 'zap')).toBe(true);
    expect(provider).toHaveBeenCalled();
    expect(customCtx.oscillators.length).toBeGreaterThan(0);
  });

  it('limits network access to the JP-04 fork fetcher in nokakoi-sfx-card.js', () => {
    const source = readFileSync(resolve(process.cwd(), 'docs/sfx/cards/nokakoi-sfx-card.js'), 'utf8');
    expect(source).not.toMatch(/\bfetch\s*\(/);
    expect(source).not.toMatch(/\bXMLHttpRequest\b/);
    expect(source).not.toMatch(/\bsendBeacon\b/);
    // WebSocket appears only inside fetchSfxEventFromRelay (fork chain fetch).
    const wsUses = source.match(/\bWebSocket\b/g) || [];
    expect(wsUses.length).toBeGreaterThan(0);
    const fetcherStart = source.indexOf('function fetchSfxEventFromRelay');
    const fetcherEnd = source.indexOf('export async function fetchSfxSongEventById');
    expect(fetcherStart).toBeGreaterThan(-1);
    expect(fetcherEnd).toBeGreaterThan(fetcherStart);
    const outside = source.slice(0, fetcherStart) + source.slice(fetcherEnd);
    expect(outside).not.toMatch(/new WebSocket/);
  });

  it('encodes NIP-19 naddr matching nostr-tools and manages .gallery-link visibility and overrides', () => {
    const utf8Song = songEvent({
      tags: [['d', 'sfx-song/星空メロディ']],
      content: JSON.stringify({
        version: 1,
        title: '星空メロディ',
        bpm: 120,
        tracks: [{ wave: 'square', volume: 0.1, steps: [['C5', 1]] }]
      })
    });
    const songNaddr = encodeSfxNaddr(utf8Song);
    const decodedSong = nip19.decode(songNaddr);
    expect(decodedSong.type).toBe('naddr');
    expect(decodedSong.data).toEqual({
      kind: 30078,
      pubkey: 'a'.repeat(64),
      identifier: 'sfx-song/星空メロディ',
      relays: []
    });

    const songUrl = buildSfxGalleryUrl(songEvent());
    expect(songUrl.startsWith('https://nokakoi.com/docs/sfx/gallery/?song=naddr1')).toBe(true);
    const packUrl = buildSfxGalleryUrl(packEvent());
    expect(packUrl.startsWith('https://nokakoi.com/docs/sfx/gallery/?pack=naddr1')).toBe(true);
    expect(nip19.decode(packUrl.split('pack=')[1]).data).toEqual({
      kind: 30078,
      pubkey: 'b'.repeat(64),
      identifier: 'sfx-pack/test-pack',
      relays: []
    });

    expect(buildSfxGalleryUrl(songEvent({ pubkey: 'demo' }))).toBe('');
    expect(buildSfxGalleryUrl(songEvent({ kind: 1 }))).toBe('');
    expect(buildSfxGalleryUrl(songEvent({ tags: [['d', 'other/foo']] }))).toBe('');
    expect(buildSfxGalleryUrl(songEvent({ content: JSON.stringify({ version: 1, tracks: [] }) }))).toBe('');
    expect(buildSfxGalleryUrl(packEvent({ content: JSON.stringify({ version: 1, sounds: {} }) }))).toBe('');
    expect(buildSfxGalleryUrl({ title: 'Raw Only', bpm: 120, tracks: [{ wave: 'square', steps: [['C5', 1]] }] })).toBe('');
    expect(buildSfxGalleryUrl(songEvent(), 'javascript:alert(1)')).toBe('');
    expect(buildSfxGalleryUrl(songEvent(), '//evil.example/gallery/')).toBe('');

    const wrapper = document.createElement('div');
    const wrapperClicks = vi.fn();
    wrapper.addEventListener('click', wrapperClicks);

    const card = document.createElement('nokakoi-sfx-card');
    card.event = songEvent();
    wrapper.appendChild(card);
    document.body.appendChild(wrapper);

    const link = card.shadowRoot.querySelector('.gallery-link');
    expect(link).not.toBeNull();
    expect(link.getAttribute('part')).toBe('gallery-link');
    expect(link.getAttribute('href')).toBe(songUrl);
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    expect(link.textContent).toBe('↗');
    expect(link.getAttribute('title')).toBe('nokakoi SFX ギャラリーで開く');
    expect(link.getAttribute('aria-label')).toBe('テスト曲 を nokakoi SFX ギャラリーで開く');

    link.click();
    expect(wrapperClicks).not.toHaveBeenCalled();

    card.setAttribute('lang', 'en');
    const enLink = card.shadowRoot.querySelector('.gallery-link');
    expect(enLink.textContent).toBe('↗');
    expect(enLink.getAttribute('title')).toBe('Open in nokakoi SFX Gallery');
    expect(enLink.getAttribute('aria-label')).toBe('Open テスト曲 in nokakoi SFX Gallery');

    card.setAttribute('hide-gallery-link', '');
    expect(card.shadowRoot.querySelector('.gallery-link')).toBeNull();

    card.removeAttribute('hide-gallery-link');
    card.setAttribute('gallery-href', '../gallery/');
    expect(card.shadowRoot.querySelector('.gallery-link').getAttribute('href')).toBe('../gallery/');

    card.setAttribute('gallery-href', '');
    expect(card.shadowRoot.querySelector('.gallery-link')).toBeNull();

    card.setAttribute('gallery-href', 'javascript:alert(1)');
    expect(card.shadowRoot.querySelector('.gallery-link')).toBeNull();

    card.setAttribute('gallery-href', '//evil.example');
    expect(card.shadowRoot.querySelector('.gallery-link')).toBeNull();

    card.removeAttribute('gallery-href');
    card.event = JSON.stringify({
      version: 1,
      title: 'Content Only',
      bpm: 120,
      tracks: [{ wave: 'square', volume: 0.1, steps: [['C5', 1]] }]
    });
    expect(card.shadowRoot.querySelector('.gallery-link')).toBeNull();

    card.event = songEvent({ pubkey: 'demo' });
    expect(card.shadowRoot.querySelector('.gallery-link')).toBeNull();

    card.event = songEvent({ content: JSON.stringify({ version: 1, title: '取り下げ曲', tracks: [] }) });
    expect(card.shadowRoot.querySelector('.gallery-link')).toBeNull();
  });
});

describe('JP-04 fork helpers (card parity)', () => {
  const ROOT_ID = 'a'.repeat(64);
  const CHILD_ID = 'c'.repeat(64);
  const ROOT_PK = '1'.repeat(64);
  const CHILD_PK = '2'.repeat(64);
  function forkEvent(id, pubkey, name, content, tags = []) {
    return {
      id, pubkey, kind: 30078, created_at: 1765000000,
      tags: [['d', 'sfx-song/' + name], ['t', 'nokakoi-sfx'], ['t', 'sfx-song'], ...tags],
      content: JSON.stringify(content)
    };
  }
  const rootEv = forkEvent(ROOT_ID, ROOT_PK, 'root-song', {
    version: 1, title: '大元', bpm: 140, loop: true, collab: true,
    tracks: [{ wave: 'square', volume: 0.2, steps: [[440, 1], [0, 1]] }]
  });
  const childEv = forkEvent(CHILD_ID, CHILD_PK, 'child-song', {
    version: 1, title: '重ねた', bpm: 140, loop: false,
    tracks: [{ wave: 'triangle', volume: 0.2, steps: [[220, 2]] }]
  }, [
    ['e', ROOT_ID, 'wss://relay.example.com', 'root'],
    ['e', ROOT_ID, 'wss://relay.example.com', 'parent'],
    ['p', ROOT_PK]
  ]);

  it('extracts fork tags and resolves a layered fork', async () => {
    expect(getSfxSongForkTags(childEv).parentId).toBe(ROOT_ID);
    const result = await resolveSfxSongFork(childEv, async (id) => (id === ROOT_ID ? rootEv : null));
    expect(result.status).toBe('ok');
    expect(result.song.tracks).toHaveLength(2);
    expect(result.song.bpm).toBe(140);
    expect(result.song.loop).toBe(true);
  });

  it('reports partial when the parent cannot be fetched', async () => {
    const result = await resolveSfxSongFork(childEv, async () => null);
    expect(result.status).toBe('partial');
    expect(result.song.fork.missing).toBe(true);
    expect(result.song.tracks).toHaveLength(1);
  });

  it('merge caps at 8 tracks', () => {
    const mk = (n) => ({
      title: 't', bpm: 120, loop: false,
      tracks: Array.from({ length: n }, () => ({ wave: 'square', volume: 0.2, steps: [[440, 1]] }))
    });
    expect(mergeSfxSongForkSongs([mk(4), mk(4), mk(2)]).tracks).toHaveLength(8);
  });
});

describe('nokakoi-sfx-card author truncation', () => {
  it('truncates long Japanese and ASCII author names with ellipsis and keeps full name in title', () => {
    const longJa = 'あいうえおかきくけこさしすせそ';
    const cardJa = document.createElement('nokakoi-sfx-card');
    cardJa.setAttribute('author', longJa);
    cardJa.event = packEvent();
    document.body.appendChild(cardJa);
    const authorJa = cardJa.shadowRoot.querySelector('.author');
    expect(authorJa.textContent).toContain('あいうえおかきくけこ…');
    expect(authorJa.textContent).not.toContain(longJa);
    expect(authorJa.getAttribute('title')).toBe(longJa);

    const longAscii = 'abcdefghijklmnopqrstuvwxyz';
    const cardAscii = document.createElement('nokakoi-sfx-card');
    cardAscii.setAttribute('author', longAscii);
    cardAscii.setAttribute('author-href', 'https://example.com/npub1');
    cardAscii.event = packEvent();
    document.body.appendChild(cardAscii);
    const linkAscii = cardAscii.shadowRoot.querySelector('.author-link');
    expect(linkAscii.textContent).toBe('abcdefghijklmnopqrst…');
    expect(linkAscii.getAttribute('title')).toBe(longAscii);

    const cardShort = document.createElement('nokakoi-sfx-card');
    cardShort.setAttribute('author', 'alice');
    cardShort.event = packEvent();
    document.body.appendChild(cardShort);
    const authorShort = cardShort.shadowRoot.querySelector('.author');
    expect(authorShort.textContent).toContain('alice');
    expect(authorShort.getAttribute('title')).toBeNull();
  });
});
