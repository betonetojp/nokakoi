// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { resolveDisplayMode, applyDisplayMode, setDisplayMode } from './display-settings.js';

describe('display mode', () => {
  beforeEach(() => {
    document.body.className = '';
  });

  it('resolveDisplayMode prefers a valid displayMode', () => {
    expect(resolveDisplayMode({ displayMode: 'monochrome' })).toBe('monochrome');
    expect(resolveDisplayMode({ displayMode: 'snack' })).toBe('normal');
    expect(resolveDisplayMode({ displayMode: 'gameboy', famicomMode: true })).toBe('gameboy');
    expect(resolveDisplayMode({ displayMode: 'normal', famicomMode: true })).toBe('normal');
  });

  it('resolveDisplayMode migrates the legacy famicomMode flag', () => {
    expect(resolveDisplayMode({ famicomMode: true })).toBe('famicom');
    expect(resolveDisplayMode({ displayMode: 'bogus', famicomMode: true })).toBe('famicom');
    expect(resolveDisplayMode({})).toBe('normal');
    expect(resolveDisplayMode(null)).toBe('normal');
  });

  it('applyDisplayMode switches body classes exclusively', () => {
    applyDisplayMode('famicom');
    expect(document.body.classList.contains('famicom-mode')).toBe(true);
    expect(document.body.classList.contains('gameboy-mode')).toBe(false);

    applyDisplayMode('gameboy');
    // gameboy は famicom の構造CSSを共有するため両方のクラスが付く
    expect(document.body.classList.contains('famicom-mode')).toBe(true);
    expect(document.body.classList.contains('gameboy-mode')).toBe(true);

    applyDisplayMode('monochrome');
    expect(document.body.classList.contains('famicom-mode')).toBe(false);
    expect(document.body.classList.contains('gameboy-mode')).toBe(false);
    expect(document.body.classList.contains('monochrome-mode')).toBe(true);

    applyDisplayMode('normal');
    expect(document.body.classList.contains('monochrome-mode')).toBe(false);
  });

  it('setDisplayMode persists the mode and keeps the legacy flag in sync', () => {
    const settingsManager = { set: vi.fn(), settings: {} };
    setDisplayMode(settingsManager, 'famicom');
    expect(settingsManager.set).toHaveBeenCalledWith('displayMode', 'famicom');
    expect(settingsManager.set).toHaveBeenCalledWith('famicomMode', true);
    expect(document.body.classList.contains('famicom-mode')).toBe(true);

    setDisplayMode(settingsManager, 'monochrome');
    expect(settingsManager.set).toHaveBeenCalledWith('displayMode', 'monochrome');
    expect(settingsManager.set).toHaveBeenCalledWith('famicomMode', false);
    expect(document.body.classList.contains('monochrome-mode')).toBe(true);
  });
});
