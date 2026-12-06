// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isFamicomSfxEnabled, playFamicomSfx, sanitizeSfxPack, getAppliedSfxPack, _resetFamicomSfxForTest } from './famicom-sfx.js';

describe('famicom 8-bit sound effects', () => {
  let originalAudioContext;
  let originalWebkitAudioContext;

  beforeEach(() => {
    _resetFamicomSfxForTest();
    document.body.className = '';
    localStorage.clear();
    originalAudioContext = window.AudioContext;
    originalWebkitAudioContext = window.webkitAudioContext;
  });

  afterEach(() => {
    window.AudioContext = originalAudioContext;
    window.webkitAudioContext = originalWebkitAudioContext;
  });

  it('is disabled by default and enabled by the famicomSfx setting alone (no famicom-mode required)', () => {
    expect(isFamicomSfxEnabled()).toBe(false);
    expect(isFamicomSfxEnabled({ get: () => false })).toBe(false);
    expect(isFamicomSfxEnabled({ get: () => true })).toBe(true);

    localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));
    expect(isFamicomSfxEnabled()).toBe(true);
  });

  it('defers scheduling while the context is not running, flushes when it runs, and drops stale requests', () => {
    const oscs = [];
    const resume = vi.fn().mockResolvedValue();
    let stateChangeHandler = null;
    let ctxRef = null;
    window.AudioContext = vi.fn(function () {
      this.state = 'interrupted';
      this.currentTime = 1.0;
      this.destination = {};
      this.resume = resume;
      this.addEventListener = (type, fn) => { if (type === 'statechange') stateChangeHandler = fn; };
      this.createOscillator = () => {
        const o = {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn()
        };
        oscs.push(o);
        return o;
      };
      this.createGain = () => ({
        gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
        connect: vi.fn()
      });
      ctxRef = this;
    });

    localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

    // Not running: resume is attempted but nothing is scheduled into the
    // frozen timeline (no zombie sound later).
    expect(playFamicomSfx('tab')).toBe(true);
    expect(resume).toHaveBeenCalled();
    expect(oscs.length).toBe(0);

    // Once running, the pending sound is scheduled.
    ctxRef.state = 'running';
    stateChangeHandler();
    expect(oscs.length).toBe(2);
    expect(oscs[0].type).toBe('square');

    // A request that stays unresumed past its expiry is dropped, not played.
    ctxRef.state = 'interrupted';
    expect(playFamicomSfx('tab')).toBe(true);
    expect(oscs.length).toBe(2);
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 10000);
    ctxRef.state = 'running';
    stateChangeHandler();
    nowSpy.mockRestore();
    expect(oscs.length).toBe(2);
  });

  it('recreates a stuck AudioContext on the next gesture when resume never revives it', () => {
    vi.useFakeTimers();
    try {
      const instances = [];
      window.AudioContext = vi.fn(function () {
        this.state = 'interrupted';
        this.currentTime = 0;
        this.destination = {};
        this.resume = vi.fn().mockResolvedValue();
        this.close = vi.fn().mockResolvedValue();
        this.addEventListener = vi.fn();
        this.createBuffer = vi.fn(() => ({}));
        this.createBufferSource = vi.fn(() => ({ buffer: null, connect: vi.fn(), start: vi.fn() }));
        this.createOscillator = vi.fn(() => ({
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn()
        }));
        this.createGain = vi.fn(() => ({
          gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
          connect: vi.fn()
        }));
        instances.push(this);
      });

      localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

      // First gesture: resume is attempted on the original context.
      document.dispatchEvent(new Event('click'));
      expect(instances.length).toBe(1);
      expect(instances[0].resume).toHaveBeenCalled();

      // It never reaches running, so it is judged stuck; the next gesture
      // closes it and creates a fresh context instead of retrying forever.
      vi.advanceTimersByTime(500);
      document.dispatchEvent(new Event('click'));
      expect(instances[0].close).toHaveBeenCalled();
      expect(instances.length).toBe(2);
      expect(instances[1].resume).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('recreates the context when it gets stuck after a tab switch, even though it ran fine before', () => {
    vi.useFakeTimers();
    try {
      const instances = [];
      window.AudioContext = vi.fn(function () {
        this.state = 'suspended';
        this.currentTime = 0;
        this.destination = {};
        this.reviveOnResume = true;
        const self = this;
        this.resume = vi.fn(() => {
          if (self.reviveOnResume) self.state = 'running';
          return Promise.resolve();
        });
        this.close = vi.fn().mockResolvedValue();
        this.addEventListener = vi.fn();
        this.createBuffer = vi.fn(() => ({}));
        this.createBufferSource = vi.fn(() => ({ buffer: null, connect: vi.fn(), start: vi.fn() }));
        this.createOscillator = vi.fn(() => ({
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn()
        }));
        this.createGain = vi.fn(() => ({
          gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
          connect: vi.fn()
        }));
        instances.push(this);
      });

      localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

      // First gesture: the context is created suspended and resume() revives
      // it to running, as on a normal first tap.
      document.dispatchEvent(new Event('click'));
      expect(instances.length).toBe(1);
      expect(instances[0].resume).toHaveBeenCalled();
      expect(instances[0].state).toBe('running');

      // The 400ms stuck check fires while running; the context keeps being
      // used normally afterwards.
      vi.advanceTimersByTime(500);
      document.dispatchEvent(new Event('click'));
      expect(instances.length).toBe(1);
      expect(instances[0].close).not.toHaveBeenCalled();

      // After switching to another tab and back, the same context is stuck
      // in interrupted and resume() no longer revives it.
      instances[0].reviveOnResume = false;
      instances[0].state = 'interrupted';

      // First gesture after returning: resume is attempted again, and the
      // stuck judgement needs a fresh 400ms window (no recreation yet).
      const resumeCallsBefore = instances[0].resume.mock.calls.length;
      document.dispatchEvent(new Event('click'));
      expect(instances[0].resume.mock.calls.length).toBeGreaterThan(resumeCallsBefore);
      expect(instances[0].close).not.toHaveBeenCalled();
      vi.advanceTimersByTime(500);
      expect(instances[0].close).not.toHaveBeenCalled();
      expect(instances.length).toBe(1);

      // The next gesture closes the stuck context and creates a fresh one.
      document.dispatchEvent(new Event('click'));
      expect(instances[0].close).toHaveBeenCalled();
      expect(instances.length).toBe(2);
      expect(instances[1].resume).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('schedules square-wave tones for tab, react, publish, and toggle when enabled', () => {
    const createMockOsc = () => ({
      type: 'sine',
      frequency: { setValueAtTime: vi.fn() },
      connect: vi.fn(),
      start: vi.fn(),
      stop: vi.fn()
    });
    const createMockGain = () => ({
      gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
      connect: vi.fn()
    });
    const oscs = [];
    const resume = vi.fn().mockResolvedValue();
    window.AudioContext = vi.fn(function () {
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
      this.resume = resume;
      this.createOscillator = () => {
        const o = createMockOsc();
        oscs.push(o);
        return o;
      };
      this.createGain = () => createMockGain();
    });

    // Disabled -> does not play
    expect(playFamicomSfx('tab')).toBe(false);
    expect(oscs.length).toBe(0);

    // Enabled -> plays square-wave notes
    localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

    expect(playFamicomSfx('tab')).toBe(true);
    expect(oscs.length).toBe(2);
    expect(oscs[0].type).toBe('square');

    expect(playFamicomSfx('react')).toBe(true);
    expect(oscs.length).toBe(4);

    expect(playFamicomSfx('publish')).toBe(true);
    expect(oscs.length).toBe(7);

    expect(playFamicomSfx('toggle')).toBe(true);
    expect(oscs.length).toBe(8);

    expect(playFamicomSfx('select')).toBe(true);
    expect(oscs.length).toBe(9);

    expect(playFamicomSfx('selectDown')).toBe(true);
    expect(oscs.length).toBe(10);

    expect(playFamicomSfx('selectUp')).toBe(true);
    expect(oscs.length).toBe(11);

    expect(playFamicomSfx('press')).toBe(true);
    expect(oscs.length).toBe(12);

    expect(playFamicomSfx('zap')).toBe(true);
    expect(oscs.length).toBe(14);

    expect(playFamicomSfx('error')).toBe(true);
    expect(oscs.length).toBe(16);

    expect(playFamicomSfx('notify')).toBe(true);
    expect(oscs.length).toBe(18);
  });

  it('honors per-kind toggles (famicomSfxKinds) with select grouped, and force bypasses them', () => {
    const oscs = [];
    window.AudioContext = vi.fn(function () {
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
      this.createOscillator = () => {
        const o = {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn()
        };
        oscs.push(o);
        return o;
      };
      this.createGain = () => ({
        gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
        connect: vi.fn()
      });
    });

    localStorage.setItem('appSettings', JSON.stringify({
      famicomSfx: true,
      famicomSfxKinds: { zap: false, select: false }
    }));

    // Disabled kinds stay silent (selectDown/selectUp follow the select group)
    expect(playFamicomSfx('zap')).toBe(false);
    expect(playFamicomSfx('selectDown')).toBe(false);
    expect(playFamicomSfx('selectUp')).toBe(false);
    expect(oscs.length).toBe(0);

    // Other kinds still play
    expect(playFamicomSfx('tab')).toBe(true);
    expect(oscs.length).toBe(2);

    // Preview (force) bypasses the per-kind toggle
    expect(playFamicomSfx('zap', { force: true })).toBe(true);
    expect(oscs.length).toBe(4);
  });

  it('fails safely without throwing when AudioContext is unavailable', () => {
    delete window.AudioContext;
    delete window.webkitAudioContext;
    localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

    expect(() => playFamicomSfx('tab')).not.toThrow();
    expect(playFamicomSfx('tab')).toBe(false);
  });

describe('sound packs (Phase 1)', () => {
  let originalAudioContext;

  beforeEach(() => {
    _resetFamicomSfxForTest();
    localStorage.clear();
    originalAudioContext = window.AudioContext;
  });

  afterEach(() => {
    window.AudioContext = originalAudioContext;
  });

  function installMockAudio() {
    const oscs = [];
    const gains = [];
    window.AudioContext = vi.fn(function () {
      this.state = 'running';
      this.currentTime = 0;
      this.destination = {};
      this.createOscillator = () => {
        const o = {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn()
        };
        oscs.push(o);
        return o;
      };
      this.createGain = () => {
        const g = {
          gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
          connect: vi.fn()
        };
        gains.push(g);
        return g;
      };
    });
    return { oscs, gains };
  }

  it('sanitizeSfxPack normalizes a valid pack and converts note names', () => {
    const pack = sanitizeSfxPack({
      version: 1,
      title: '  テスト  ',
      wave: 'triangle',
      volume: 0.12,
      sounds: {
        publish: [['C5', 0.045], ['E5', 0.045], [0, 0.09]],
        zap: [[987.77, 0.07]]
      }
    });
    expect(pack).not.toBeNull();
    expect(pack.title).toBe('テスト');
    expect(pack.wave).toBe('triangle');
    expect(pack.volume).toBe(0.12);
    expect(pack.sounds.publish).toEqual([[523.25, 0.045], [659.26, 0.045], [0, 0.09]]);
    expect(pack.sounds.zap).toEqual([[987.77, 0.07]]);
  });

  it('sanitizeSfxPack accepts a full event JSON object', () => {
    const pack = sanitizeSfxPack({
      kind: 30078,
      content: JSON.stringify({ version: 1, wave: 'square', volume: 0.06, sounds: { tab: [[440, 0.05]] } })
    });
    expect(pack).not.toBeNull();
    expect(pack.sounds.tab).toEqual([[440, 0.05]]);
  });

  it('sanitizeSfxPack rejects empty/invalid packs and clamps dangerous values', () => {
    expect(sanitizeSfxPack(null)).toBeNull();
    expect(sanitizeSfxPack({})).toBeNull();
    expect(sanitizeSfxPack({ sounds: {} })).toBeNull();
    expect(sanitizeSfxPack({ sounds: { zap: [] } })).toBeNull();
    expect(sanitizeSfxPack({ sounds: { zap: [[99999, 0.1]] } })).toBeNull();

    const clamped = sanitizeSfxPack({
      wave: 'bogus',
      volume: 5,
      sounds: { zap: [[440, 9], [440, 9], [440, 9], [440, 9], [440, 9]] }
    });
    expect(clamped.wave).toBe('square');
    expect(clamped.volume).toBe(0.3);
    // each duration clamps to 1s and the total is capped at 4s
    expect(clamped.sounds.zap.length).toBe(4);
    expect(clamped.sounds.zap[0]).toEqual([440, 1]);
  });

  it('plays pack sounds with the pack wave/volume and falls back to built-in for missing kinds', () => {
    const { oscs, gains } = installMockAudio();
    localStorage.setItem('appSettings', JSON.stringify({
      famicomSfx: true,
      sfxPack: {
        version: 1,
        wave: 'triangle',
        volume: 0.12,
        sounds: { zap: [[1318.51, 0.06], [1760, 0.06]] }
      }
    }));

    // Pack-defined kind: pack pattern, pack wave, pack volume
    expect(playFamicomSfx('zap')).toBe(true);
    expect(oscs.length).toBe(2);
    expect(oscs[0].type).toBe('triangle');
    expect(gains[0].gain.setValueAtTime).toHaveBeenCalledWith(0.12, expect.any(Number));

    // Missing kind: built-in pattern, square, 0.06
    expect(playFamicomSfx('publish')).toBe(true);
    expect(oscs.length).toBe(5);
    expect(oscs[2].type).toBe('square');
    expect(gains[2].gain.setValueAtTime).toHaveBeenCalledWith(0.06, expect.any(Number));
  });

  it('per-kind toggles still gate pack sounds', () => {
    const { oscs } = installMockAudio();
    localStorage.setItem('appSettings', JSON.stringify({
      famicomSfx: true,
      famicomSfxKinds: { zap: false },
      sfxPack: { version: 1, wave: 'square', volume: 0.06, sounds: { zap: [[440, 0.05]] } }
    }));
    expect(playFamicomSfx('zap')).toBe(false);
    expect(oscs.length).toBe(0);
    expect(playFamicomSfx('zap', { force: true })).toBe(true);
    expect(oscs.length).toBe(1);
  });

  it('getAppliedSfxPack returns null when unset or invalid', () => {
    expect(getAppliedSfxPack()).toBeNull();
    localStorage.setItem('appSettings', JSON.stringify({ sfxPack: { sounds: {} } }));
    expect(getAppliedSfxPack()).toBeNull();
    localStorage.setItem('appSettings', JSON.stringify({
      sfxPack: { version: 1, wave: 'sine', volume: 0.1, sounds: { tab: [[440, 0.05]] } }
    }));
    const pack = getAppliedSfxPack();
    expect(pack).not.toBeNull();
    expect(pack.wave).toBe('sine');
  });
});
});
