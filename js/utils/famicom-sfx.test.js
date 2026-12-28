// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isFamicomSfxEnabled, playFamicomSfx, playSfxPackSound, sanitizeSfxPack, getAppliedSfxPack, sfxPitchForPubkey, _resetFamicomSfxForTest, setUrouroSfxDucked, isUrouroSfxDucked } from './famicom-sfx.js';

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

  it('plays urouro plaza sounds, gated by the urouro group toggle, with pitch and volumeScale', () => {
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

    localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));
    expect(playFamicomSfx('urouroBubble')).toBe(true);
    expect(oscs.length).toBe(2);
    expect(playFamicomSfx('urouroArrive')).toBe(true);
    expect(oscs.length).toBe(5);
    expect(playFamicomSfx('urouroGrow')).toBe(true);
    expect(oscs.length).toBe(7);
    expect(playFamicomSfx('urouroReact')).toBe(true);
    expect(oscs.length).toBe(9);
    expect(playFamicomSfx('urouroJump')).toBe(true);
    expect(oscs.length).toBe(12);
    expect(playFamicomSfx('urouroWave')).toBe(true);
    expect(oscs.length).toBe(16);
    expect(playFamicomSfx('urouroHighfive')).toBe(true);
    expect(oscs.length).toBe(19);
    expect(playFamicomSfx('urouroCracker')).toBe(true);
    expect(oscs.length).toBe(24);
    expect(playFamicomSfx('urouroFireworks')).toBe(true);
    expect(oscs.length).toBe(36);
    expect(playFamicomSfx('urouroBonfire')).toBe(true);
    expect(oscs.length).toBe(40);
    expect(playFamicomSfx('urouroBounce')).toBe(true);
    expect(oscs.length).toBe(46);
    expect(playFamicomSfx('urouroClap')).toBe(true);
    expect(oscs.length).toBe(51);
    expect(playFamicomSfx('urouroSnowball')).toBe(true);
    expect(oscs.length).toBe(54);
    expect(playFamicomSfx('urouroWheelTick')).toBe(true);
    expect(oscs.length).toBe(55);

    // うろずもうの音も同じグループで鳴る
    expect(playFamicomSfx('urouroSumoChallenger')).toBe(true);
    expect(playFamicomSfx('urouroSumoThrow')).toBe(true);
    expect(playFamicomSfx('urouroSumoWin')).toBe(true);
    expect(playFamicomSfx('urouroSumoCoin')).toBe(true);
    expect(playFamicomSfx('urouroSumoReward')).toBe(true);
    expect(playFamicomSfx('urouroSumoStage')).toBe(true);
    expect(playFamicomSfx('urouroSumoCountdown')).toBe(true);
    expect(playFamicomSfx('urouroSumoGameOver')).toBe(true);
    expect(playFamicomSfx('urouroSumoClear')).toBe(true);

    // ゲーセンパネル中は他のうろうろ音だけ小さくなる（ダッキング）
    setUrouroSfxDucked(true);
    expect(isUrouroSfxDucked()).toBe(true);
    gains.length = 0;
    expect(playFamicomSfx('urouroBubble')).toBe(true);
    expect(gains[0].gain.setValueAtTime).toHaveBeenCalledWith(0.06 * 0.25, 0);
    gains.length = 0;
    expect(playFamicomSfx('urouroSumoHand')).toBe(true);
    expect(gains[0].gain.setValueAtTime).toHaveBeenCalledWith(0.06, 0);
    setUrouroSfxDucked(false);
    gains.length = 0;
    expect(playFamicomSfx('urouroBubble')).toBe(true);
    expect(gains[0].gain.setValueAtTime).toHaveBeenCalledWith(0.06, 0);

    // pitch multiplies frequencies, volumeScale scales the gain
    oscs.length = 0;
    gains.length = 0;
    expect(playFamicomSfx('urouroBubble', { pitch: 2, volumeScale: 0.5 })).toBe(true);
    expect(oscs[0].frequency.setValueAtTime).toHaveBeenCalledWith(659.25 * 2, 0);
    expect(gains[0].gain.setValueAtTime).toHaveBeenCalledWith(0.06 * 0.5, 0);

    // The urouro group toggle silences all plaza sounds
    localStorage.setItem('appSettings', JSON.stringify({
      famicomSfx: true,
      famicomSfxKinds: { urouro: false }
    }));
    expect(playFamicomSfx('urouroBubble')).toBe(false);
    expect(playFamicomSfx('urouroArrive')).toBe(false);
    expect(playFamicomSfx('urouroGrow')).toBe(false);
    expect(playFamicomSfx('urouroReact')).toBe(false);
    expect(playFamicomSfx('urouroJump')).toBe(false);
    expect(playFamicomSfx('urouroWave')).toBe(false);
    expect(playFamicomSfx('urouroHighfive')).toBe(false);
    expect(playFamicomSfx('urouroCracker')).toBe(false);
    expect(playFamicomSfx('urouroFireworks')).toBe(false);
    expect(playFamicomSfx('urouroBonfire')).toBe(false);
    expect(playFamicomSfx('urouroBounce')).toBe(false);
    expect(playFamicomSfx('urouroClap')).toBe(false);
    expect(playFamicomSfx('urouroSnowball')).toBe(false);
    expect(playFamicomSfx('urouroWheelTick')).toBe(false);
    expect(playFamicomSfx('tab')).toBe(true);
  });

  it('sfxPitchForPubkey is stable per pubkey and stays in a pentatonic range', () => {
    const pk = 'a'.repeat(64);
    expect(sfxPitchForPubkey(pk)).toBe(sfxPitchForPubkey(pk));
    const allowed = [-5, -3, 0, 2, 4, 7].map((semi) => Math.pow(2, semi / 12));
    for (let i = 0; i < 50; i++) {
      const pitch = sfxPitchForPubkey(i.toString(16).repeat(64).slice(0, 64));
      expect(allowed).toContain(pitch);
    }
  });

  it('fails safely without throwing when AudioContext is unavailable', () => {
    delete window.AudioContext;
    delete window.webkitAudioContext;
    localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

    expect(() => playFamicomSfx('tab')).not.toThrow();
    expect(playFamicomSfx('tab')).toBe(false);
  });

  function installLifecycleAudioMock(getInitialState = () => 'running') {
    const resolveState = typeof getInitialState === 'function' ? getInitialState : () => getInitialState;
    const instances = [];
    window.AudioContext = vi.fn(function () {
      this.state = resolveState();
      this.currentTime = 1.0;
      this.destination = {};
      this.oscs = [];
      this.gains = [];
      this.resume = vi.fn().mockResolvedValue();
      this.suspend = vi.fn().mockResolvedValue();
      this.close = vi.fn().mockResolvedValue();
      this.addEventListener = vi.fn();
      this.createBuffer = vi.fn(() => ({}));
      this.createBufferSource = vi.fn(() => ({
        buffer: null,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        onended: null
      }));
      this.createOscillator = () => {
        const o = {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          disconnect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn(),
          onended: null
        };
        this.oscs.push(o);
        return o;
      };
      this.createGain = () => {
        const g = {
          gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
          connect: vi.fn(),
          disconnect: vi.fn()
        };
        this.gains.push(g);
        return g;
      };
      instances.push(this);
    });
    return instances;
  }

  function mockVisibilityState(getter) {
    const original = Object.getOwnPropertyDescriptor(document, 'visibilityState');
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: getter
    });
    return () => {
      if (original) Object.defineProperty(document, 'visibilityState', original);
      else delete document.visibilityState;
    };
  }

  function mockUserAgent(uaGetter) {
    const resolveUa = typeof uaGetter === 'function' ? uaGetter : () => uaGetter;
    const original = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
    Object.defineProperty(navigator, 'userAgent', {
      configurable: true,
      get: resolveUa
    });
    return () => {
      if (original) Object.defineProperty(navigator, 'userAgent', original);
      else delete navigator.userAgent;
    };
  }

  it('recreates a running context whose currentTime is frozen after visibilitychange (hidden -> visible) + 300ms wait on the next click', () => {
    vi.useFakeTimers();
    let vis = 'visible';
    const restoreVis = mockVisibilityState(() => vis);
    try {
      const instances = installLifecycleAudioMock('running');
      localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

      expect(playFamicomSfx('tab')).toBe(true);
      expect(instances).toHaveLength(1);
      instances[0].currentTime = 2.0;
      vi.advanceTimersByTime(300);

      vis = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      vis = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));

      // currentTime remains frozen at 2.0 after returning to foreground
      vi.advanceTimersByTime(300);
      expect(instances[0].close).not.toHaveBeenCalled();

      document.dispatchEvent(new Event('click'));
      expect(instances[0].close).toHaveBeenCalledTimes(1);
      expect(instances).toHaveLength(2);
    } finally {
      restoreVis();
      vi.useRealTimers();
    }
  });

  it('recreates immediately on the first click (>= 80ms after visible) if currentTime has not advanced since returning to foreground', () => {
    vi.useFakeTimers();
    let vis = 'visible';
    const restoreVis = mockVisibilityState(() => vis);
    try {
      const instances = installLifecycleAudioMock('running');
      localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

      expect(playFamicomSfx('tab')).toBe(true);
      instances[0].currentTime = 2.0;
      vi.advanceTimersByTime(300);

      vis = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      vis = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));

      // Quick tap at 100ms (before the 250ms liveness probe completes)
      vi.advanceTimersByTime(100);
      document.dispatchEvent(new Event('click'));
      expect(instances[0].close).toHaveBeenCalledTimes(1);
      expect(instances).toHaveLength(2);
    } finally {
      restoreVis();
      vi.useRealTimers();
    }
  });

  it('does not recreate a healthy running context whose currentTime advances after visible', () => {
    vi.useFakeTimers();
    let vis = 'visible';
    const restoreVis = mockVisibilityState(() => vis);
    try {
      const instances = installLifecycleAudioMock('running');
      localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

      expect(playFamicomSfx('tab')).toBe(true);
      instances[0].currentTime = 2.0;
      vi.advanceTimersByTime(300);

      vis = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      vis = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));

      instances[0].currentTime = 2.1;
      vi.advanceTimersByTime(100);
      document.dispatchEvent(new Event('click'));
      vi.advanceTimersByTime(300);
      document.dispatchEvent(new Event('click'));

      expect(instances[0].close).not.toHaveBeenCalled();
      expect(instances).toHaveLength(1);
    } finally {
      restoreVis();
      vi.useRealTimers();
    }
  });

  it('detects a silently frozen running context during playFamicomSfx() without visibilitychange and recreates on the next click', () => {
    vi.useFakeTimers();
    try {
      const instances = installLifecycleAudioMock('running');
      localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

      expect(playFamicomSfx('tab')).toBe(true);
      expect(instances[0].oscs).toHaveLength(2);

      // currentTime never advances -> liveness probe marks context stuck
      vi.advanceTimersByTime(400);

      // Next playback attempt while stuck does not schedule on frozen ctx
      expect(playFamicomSfx('tab')).toBe(true);
      expect(instances[0].oscs).toHaveLength(2);

      document.dispatchEvent(new Event('click'));
      expect(instances[0].close).toHaveBeenCalledTimes(1);
      expect(instances).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('runs capture-phase unlock and stuck recreation even when a clicked button calls stopPropagation()', () => {
    vi.useFakeTimers();
    let nextState = 'interrupted';
    const btn = document.createElement('button');
    document.body.appendChild(btn);
    try {
      const instances = installLifecycleAudioMock(() => nextState);
      localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

      document.dispatchEvent(new Event('click'));
      expect(instances).toHaveLength(1);
      vi.advanceTimersByTime(500);

      nextState = 'running';
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        playFamicomSfx('tab');
      });

      btn.click();
      expect(instances[0].close).toHaveBeenCalledTimes(1);
      expect(instances).toHaveLength(2);
      expect(instances[0].oscs).toHaveLength(0);
      expect(instances[1].oscs).toHaveLength(2);
    } finally {
      btn.remove();
      vi.useRealTimers();
    }
  });

  it('does not arm stuck recreation or close an interrupted context on pointerdown, touchstart, or vertical scroll, while non-scroll touchend tap does', () => {
    vi.useFakeTimers();
    try {
      const instances = installLifecycleAudioMock('interrupted');
      localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

      const makeTouch = (type, x, y) => Object.assign(new Event(type, { bubbles: true }), {
        touches: [{ clientX: x, clientY: y }],
        changedTouches: [{ clientX: x, clientY: y }]
      });

      // pointerdown alone never arms stuck recreation
      document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      expect(instances).toHaveLength(1);
      vi.advanceTimersByTime(500);
      document.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      expect(instances[0].close).not.toHaveBeenCalled();
      expect(instances).toHaveLength(1);

      // touchstart alone never arms stuck recreation
      document.dispatchEvent(makeTouch('touchstart', 100, 100));
      vi.advanceTimersByTime(500);
      document.dispatchEvent(makeTouch('touchstart', 100, 100));
      expect(instances[0].close).not.toHaveBeenCalled();
      expect(instances).toHaveLength(1);

      // Vertical scroll (touchstart -> touchmove dy > 12 -> touchend) does not arm stuck recreation
      document.dispatchEvent(makeTouch('touchstart', 100, 100));
      document.dispatchEvent(makeTouch('touchmove', 100, 140));
      document.dispatchEvent(makeTouch('touchend', 100, 140));
      vi.advanceTimersByTime(500);

      // First non-scroll tap sees nothing armed yet, so it arms the stuck timer without closing
      document.dispatchEvent(makeTouch('touchstart', 100, 100));
      document.dispatchEvent(makeTouch('touchend', 100, 100));
      expect(instances[0].close).not.toHaveBeenCalled();
      expect(instances).toHaveLength(1);

      vi.advanceTimersByTime(500);

      // Second non-scroll tap recreates the stuck context
      document.dispatchEvent(makeTouch('touchstart', 100, 100));
      document.dispatchEvent(makeTouch('touchend', 100, 100));
      expect(instances[0].close).toHaveBeenCalledTimes(1);
      expect(instances).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('suspends running context on hidden only on iOS, avoids creating on visible when absent, and avoids resuming interrupted on visible', () => {
    let vis = 'visible';
    let ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
    const restoreVis = mockVisibilityState(() => vis);
    const restoreUa = mockUserAgent(() => ua);
    try {
      const iosInstances = installLifecycleAudioMock('running');
      localStorage.setItem('appSettings', JSON.stringify({ famicomSfx: true }));

      // No context exists yet -> visible must not create one
      document.dispatchEvent(new Event('visibilitychange'));
      expect(iosInstances).toHaveLength(0);

      // On iOS, hidden proactively suspends a running context
      expect(playFamicomSfx('tab')).toBe(true);
      expect(iosInstances).toHaveLength(1);
      vis = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      expect(iosInstances[0].suspend).toHaveBeenCalledTimes(1);

      // On desktop, hidden does not suspend
      _resetFamicomSfxForTest();
      vis = 'visible';
      ua = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
      const desktopInstances = installLifecycleAudioMock('running');
      expect(playFamicomSfx('tab')).toBe(true);
      vis = 'hidden';
      document.dispatchEvent(new Event('visibilitychange'));
      expect(desktopInstances[0].suspend).not.toHaveBeenCalled();

      // Returning visible while interrupted must not call resume() out of gesture
      desktopInstances[0].state = 'interrupted';
      desktopInstances[0].resume.mockClear();
      vis = 'visible';
      document.dispatchEvent(new Event('visibilitychange'));
      expect(desktopInstances[0].resume).not.toHaveBeenCalled();
    } finally {
      restoreUa();
      restoreVis();
    }
  });

  it('skips oscillator creation for rest notes (0 Hz) and disconnects nodes when onended fires', () => {
    const instances = installLifecycleAudioMock('running');
    expect(playSfxPackSound({
      version: 1,
      wave: 'square',
      volume: 0.1,
      sounds: { tab: [[440, 0.05], [0, 0.05], [880, 0.05]] }
    }, 'tab')).toBe(true);

    const ctx = instances[0];
    expect(ctx.oscs).toHaveLength(2);
    expect(ctx.oscs[0].start).toHaveBeenCalledWith(1.0);
    expect(ctx.oscs[1].start).toHaveBeenCalledWith(1.1);

    ctx.oscs[0].onended();
    expect(ctx.oscs[0].disconnect).toHaveBeenCalledTimes(1);
    expect(ctx.gains[0].disconnect).toHaveBeenCalledTimes(1);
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
