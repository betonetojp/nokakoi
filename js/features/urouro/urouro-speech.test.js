import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  UROURO_SPEECH_SETTINGS_KEY,
  DEFAULT_SPEECH_VOLUME,
  DEFAULT_SPEECH_RATE,
  clampSpeechVolume,
  clampSpeechRate,
  loadSpeechSettings,
  saveSpeechSettings,
  isSpeechSynthesisSupported,
  formatSpeechText,
  detectSpeechLang,
  pitchForPubkey,
  pickVoiceForLang,
  UrouroSpeechReader
} from './urouro-speech.js';

function createFakeSpeechEnv({ voices = [] } = {}) {
  const spoken = [];
  const cancel = vi.fn();
  const listeners = new Map();

  class FakeUtterance {
    constructor(text) {
      this.text = text;
      this.lang = '';
      this.voice = null;
      this.pitch = 1;
      this.rate = 1;
      this.volume = 1;
      this.onend = null;
      this.onerror = null;
    }
  }

  const speechSynthesis = {
    speak: vi.fn((utt) => {
      spoken.push(utt);
    }),
    cancel,
    getVoices: vi.fn(() => voices),
    addEventListener: vi.fn((event, cb) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(cb);
    }),
    removeEventListener: vi.fn((event, cb) => {
      if (listeners.has(event)) listeners.get(event).delete(cb);
    })
  };

  return {
    win: {
      speechSynthesis,
      SpeechSynthesisUtterance: FakeUtterance
    },
    spoken,
    cancel,
    speechSynthesis,
    listeners
  };
}

describe('urouro-speech helpers', () => {
  it('checks speechSynthesis support safely', () => {
    expect(isSpeechSynthesisSupported(null)).toBe(false);
    expect(isSpeechSynthesisSupported({})).toBe(false);
    expect(isSpeechSynthesisSupported({ speechSynthesis: null, SpeechSynthesisUtterance: function () {} })).toBe(false);
    const { win } = createFakeSpeechEnv();
    expect(isSpeechSynthesisSupported(win)).toBe(true);
    expect(isSpeechSynthesisSupported({ ...win, SpeechSynthesisUtterance: null })).toBe(false);
  });

  it('formats speech text cleanly for reading aloud', () => {
    expect(formatSpeechText('こんにちは！\nいい天気ですね。')).toBe('こんにちは！ いい天気ですね。');
    expect(formatSpeechText('Hello world! How are you?')).toBe('Hello world! How are you?');
    expect(formatSpeechText('写真 https://example.com/a.png と https://example.com/page だよ')).toBe('写真 と だよ');
    expect(formatSpeechText('nostr:npub1abc123 こんにちは nostr:note1xyz789')).toBe('こんにちは');
    expect(formatSpeechText('テスト :neko: です :unknown:', [['emoji', 'neko', 'https://example.com/neko.png']]))
      .toBe('テスト です :unknown:');
    expect(formatSpeechText('今日は #nostr と #うろうろ の話')).toBe('今日は nostr と うろうろ の話');
    expect(formatSpeechText('https://example.com/only.png')).toBe('');
    expect(formatSpeechText('🎉✨❤️')).toBe('');
    expect(formatSpeechText('')).toBe('');
    expect(formatSpeechText(null)).toBe('');
  });

  it('hides content-warning body and only exposes reason if present', () => {
    expect(formatSpeechText('secret spoiler body', [['content-warning', 'ネタバレ注意']])).toBe('CW ネタバレ注意');
    expect(formatSpeechText('secret spoiler body', [['content-warning', '']])).toBe('');
    expect(formatSpeechText('secret spoiler body', [['content-warning']])).toBe('');
    expect(formatSpeechText('secret spoiler body', [['content-warning', 'spoiler']], { cwPrefix: 'Warning: ' }))
      .toBe('Warning: spoiler');
  });

  it('truncates text by graphemes without splitting surrogate pairs', () => {
    const emojis = '🎉'.repeat(10);
    const input = `あいうえお${emojis}かきくけこ`;
    expect(formatSpeechText(input, [], { maxLen: 8 })).toBe('あいうえお🎉🎉🎉');
    const longText = 'あ'.repeat(150);
    expect(formatSpeechText(longText).length).toBe(120);
  });

  it('detects speech language from script', () => {
    expect(detectSpeechLang('こんにちは')).toBe('ja-JP');
    expect(detectSpeechLang('カタカナ')).toBe('ja-JP');
    expect(detectSpeechLang('안녕하세요')).toBe('ko-KR');
    expect(detectSpeechLang('漢字', 'ja-JP')).toBe('ja-JP');
    expect(detectSpeechLang('汉字', 'en-US')).toBe('zh-CN');
    expect(detectSpeechLang('Hello world', 'ja-JP')).toBe('en-US');
    expect(detectSpeechLang('12345', 'en-US')).toBe('en-US');
  });

  it('computes deterministic gentle pitch values within [0.92, 1.12]', () => {
    const samples = ['a'.repeat(64), 'b'.repeat(64), 'c'.repeat(64), 'f'.repeat(64), ''];
    for (const pk of samples) {
      const p = pitchForPubkey(pk);
      expect(p).toBeGreaterThanOrEqual(0.92);
      expect(p).toBeLessThanOrEqual(1.12);
      expect(p).toBe(pitchForPubkey(pk));
      expect(Math.round(p * 100)).toBeCloseTo(p * 100, 10);
    }
  });

  it('picks voice preferring exact match, localService, and default before prefix', () => {
    const voices = [
      { name: 'Remote JA', lang: 'ja-JP', localService: false, default: false },
      { name: 'Local JA', lang: 'ja-JP', localService: true, default: false },
      { name: 'Prefix EN', lang: 'en-GB', localService: true, default: true },
      { name: 'Default EN-US', lang: 'en-US', localService: false, default: true }
    ];
    expect(pickVoiceForLang(voices, 'ja-JP').name).toBe('Local JA');
    expect(pickVoiceForLang(voices, 'en-US').name).toBe('Default EN-US');
    expect(pickVoiceForLang(voices, 'en-AU').name).toBe('Prefix EN');
    expect(pickVoiceForLang(voices, 'fr-FR')).toBeNull();
    expect(pickVoiceForLang([], 'ja-JP')).toBeNull();
  });
});

describe('UrouroSpeechReader', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('starts disabled and unlocks silently when toggled on with empty queue', () => {
    const env = createFakeSpeechEnv({
      voices: [{ name: 'Kyoko', lang: 'ja-JP', localService: true, default: true }]
    });
    const onStateChange = vi.fn();
    const reader = new UrouroSpeechReader({ windowObj: env.win, onStateChange });

    expect(reader.enabled).toBe(false);
    expect(reader.speaking).toBe(false);
    expect(reader.enqueue({ eventId: 'e1', text: 'skip me' })).toBe(false);
    expect(env.spoken).toHaveLength(0);

    expect(reader.setEnabled(true)).toBe(true);
    expect(reader.enabled).toBe(true);
    expect(env.spoken).toHaveLength(1);
    expect(env.spoken[0].text).toBe('');
    expect(env.spoken[0].volume).toBe(0);
    expect(env.speechSynthesis.addEventListener).toHaveBeenCalledWith('voiceschanged', expect.any(Function));
    expect(onStateChange).toHaveBeenCalled();

    reader.destroy();
    expect(env.speechSynthesis.removeEventListener).toHaveBeenCalledWith('voiceschanged', expect.any(Function));
  });

  it('plays utterances strictly FIFO across onend and onerror', () => {
    const env = createFakeSpeechEnv({
      voices: [{ name: 'Kyoko', lang: 'ja-JP', localService: true, default: true }]
    });
    const reader = new UrouroSpeechReader({ windowObj: env.win });
    reader.setEnabled(true, { unlock: false });

    reader.enqueue({ eventId: 'e1', text: 'いちばん', pubkey: '1'.repeat(64), lang: 'ja-JP' });
    reader.enqueue({ eventId: 'e2', text: 'にばん', pubkey: '2'.repeat(64), lang: 'ja-JP' });
    reader.enqueue({ eventId: 'e3', text: 'さんばん', pubkey: '3'.repeat(64), lang: 'ja-JP' });

    expect(env.spoken).toHaveLength(1);
    expect(env.spoken[0].text).toBe('いちばん');
    expect(env.spoken[0].voice.name).toBe('Kyoko');
    expect(env.spoken[0].volume).toBe(0.5);
    expect(env.spoken[0].rate).toBe(1.0);
    expect(reader.speaking).toBe(true);

    env.spoken[0].onend();
    expect(env.spoken).toHaveLength(2);
    expect(env.spoken[1].text).toBe('にばん');

    env.spoken[1].onerror();
    expect(env.spoken).toHaveLength(3);
    expect(env.spoken[2].text).toBe('さんばん');

    env.spoken[2].onend();
    expect(reader.speaking).toBe(false);
    reader.destroy();
  });

  it('deduplicates eventId and drops oldest items when queue overflows', () => {
    const env = createFakeSpeechEnv();
    const reader = new UrouroSpeechReader({ windowObj: env.win, maxQueueSize: 2, maxSpokenIds: 5 });
    reader.setEnabled(true, { unlock: false });

    expect(reader.enqueue({ eventId: 'dup', text: '最初' })).toBe(true);
    expect(reader.enqueue({ eventId: 'dup', text: '重複' })).toBe(false);
    reader.enqueue({ eventId: 'q1', text: 'one' });
    reader.enqueue({ eventId: 'q2', text: 'two' });
    reader.enqueue({ eventId: 'q3', text: 'three' });

    env.spoken[0].onend();
    expect(env.spoken[1].text).toBe('two');
    env.spoken[1].onend();
    expect(env.spoken[2].text).toBe('three');
    env.spoken[2].onend();
    expect(env.spoken).toHaveLength(3);
    reader.destroy();
  });

  it('ignores stale callbacks after clearQueue and setEnabled(false)', () => {
    const env = createFakeSpeechEnv();
    const reader = new UrouroSpeechReader({ windowObj: env.win });
    reader.setEnabled(true, { unlock: false });

    reader.enqueue({ eventId: 'e1', text: 'first' });
    reader.enqueue({ eventId: 'e2', text: 'second' });
    const firstUtt = env.spoken[0];

    reader.clearQueue();
    expect(env.cancel).toHaveBeenCalledTimes(1);
    expect(reader.speaking).toBe(false);
    expect(reader.enabled).toBe(true);

    // Stale callback should NOT advance anything
    firstUtt.onend();
    expect(env.spoken).toHaveLength(1);

    reader.enqueue({ eventId: 'e3', text: 'third' });
    expect(env.spoken).toHaveLength(2);
    expect(env.spoken[1].text).toBe('third');

    reader.setEnabled(false);
    expect(reader.enabled).toBe(false);
    expect(reader.speaking).toBe(false);
    env.spoken[1].onend();
    expect(env.spoken).toHaveLength(2);
    reader.destroy();
  });

  it('recovers via watchdog timeout when utterance stalls', () => {
    const env = createFakeSpeechEnv();
    const reader = new UrouroSpeechReader({ windowObj: env.win });
    reader.setEnabled(true, { unlock: false });

    reader.enqueue({ eventId: 'e1', text: 'stalled' });
    reader.enqueue({ eventId: 'e2', text: 'next' });
    expect(env.spoken).toHaveLength(1);

    // Timeout for 'stalled' (len 7): max(8000, 7*350+5000) = 8000ms
    vi.advanceTimersByTime(8_000);
    expect(env.cancel).toHaveBeenCalledTimes(1);
    expect(env.spoken).toHaveLength(2);
    expect(env.spoken[1].text).toBe('next');

    reader.destroy();
  });

  it('clamps and persists volume/rate settings safely', () => {
    expect(DEFAULT_SPEECH_VOLUME).toBe(0.5);
    expect(DEFAULT_SPEECH_RATE).toBe(1.0);
    expect(clampSpeechVolume(-1)).toBe(0);
    expect(clampSpeechVolume(2)).toBe(1);
    expect(clampSpeechVolume(0.756)).toBe(0.76);
    expect(clampSpeechVolume(NaN)).toBe(0.5);
    expect(clampSpeechRate(0.1)).toBe(0.5);
    expect(clampSpeechRate(3)).toBe(1.5);
    expect(clampSpeechRate(1.254)).toBe(1.25);
    expect(clampSpeechRate('bad')).toBe(1.0);

    const store = new Map();
    const fakeStorage = {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => { store.set(k, v); }
    };
    expect(loadSpeechSettings(fakeStorage)).toEqual({ volume: 0.5, rate: 1.0 });
    expect(saveSpeechSettings({ volume: 0.8, rate: 1.35 }, fakeStorage)).toEqual({ volume: 0.8, rate: 1.35 });
    expect(JSON.parse(store.get(UROURO_SPEECH_SETTINGS_KEY))).toEqual({ volume: 0.8, rate: 1.35 });
    expect(loadSpeechSettings(fakeStorage)).toEqual({ volume: 0.8, rate: 1.35 });

    // Corrupted JSON falls back cleanly to defaults
    store.set(UROURO_SPEECH_SETTINGS_KEY, '{broken');
    expect(loadSpeechSettings(fakeStorage)).toEqual({ volume: 0.5, rate: 1.0 });
  });

  it('applies setVolume/setRate and supports preview() while disabled', () => {
    const env = createFakeSpeechEnv({
      voices: [{ name: 'Kyoko', lang: 'ja-JP', localService: true, default: true }]
    });
    const reader = new UrouroSpeechReader({ windowObj: env.win });
    expect(reader.enabled).toBe(false);
    expect(reader.volume).toBe(0.5);
    expect(reader.rate).toBe(1.0);

    reader.setVolume(0.35);
    reader.setRate(1.4);
    expect(reader.preview({ text: 'てすと', lang: 'ja-JP' })).toBe(true);
    expect(env.spoken).toHaveLength(1);
    expect(env.spoken[0].text).toBe('てすと');
    expect(env.spoken[0].volume).toBe(0.35);
    expect(env.spoken[0].rate).toBe(1.4);
    expect(env.spoken[0].voice.name).toBe('Kyoko');
    env.spoken[0].onend();

    reader.setEnabled(true, { unlock: false });
    reader.enqueue({ eventId: 'vr1', text: 'ほんばん', lang: 'ja-JP' });
    expect(env.spoken[1].volume).toBe(0.35);
    expect(env.spoken[1].rate).toBe(1.4);
    reader.destroy();
  });
});
