// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { isFamicomSfxEnabled, playFamicomSfx, _resetFamicomSfxForTest } from './famicom-sfx.js';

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
      this.state = 'suspended';
      this.currentTime = 1.0;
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
    expect(resume).toHaveBeenCalledTimes(1);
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
});
