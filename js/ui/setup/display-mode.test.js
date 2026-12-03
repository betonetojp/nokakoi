// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { resolveDisplayMode, applyDisplayMode, setDisplayMode } from './display-settings.js';

describe('display mode', () => {
  beforeEach(() => {
    document.body.className = '';
    document.getElementById('famicomFontLink')?.remove();
  });

  it('resolveDisplayMode prefers a valid displayMode', () => {
    expect(resolveDisplayMode({ displayMode: 'famicom' })).toBe('famicom');
    expect(resolveDisplayMode({ displayMode: 'normal', famicomMode: true })).toBe('normal');
  });

  it('resolveDisplayMode falls back for retired modes', () => {
    // ゲームボーイ/白黒/スナックは廃止済み。保存値が残っていても通常に戻す
    expect(resolveDisplayMode({ displayMode: 'gameboy' })).toBe('normal');
    expect(resolveDisplayMode({ displayMode: 'monochrome' })).toBe('normal');
    expect(resolveDisplayMode({ displayMode: 'snack' })).toBe('normal');
    expect(resolveDisplayMode({ displayMode: 'gameboy', famicomMode: true })).toBe('famicom');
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

    applyDisplayMode('normal');
    expect(document.body.classList.contains('famicom-mode')).toBe(false);

    // 廃止済みモード名では何も付かない
    applyDisplayMode('gameboy');
    expect(document.body.classList.contains('famicom-mode')).toBe(false);
    expect(document.body.classList.contains('gameboy-mode')).toBe(false);
  });

  it('setDisplayMode persists the mode and keeps the legacy flag in sync', () => {
    const settingsManager = { set: vi.fn(), settings: {} };
    setDisplayMode(settingsManager, 'famicom');
    expect(settingsManager.set).toHaveBeenCalledWith('displayMode', 'famicom');
    expect(settingsManager.set).toHaveBeenCalledWith('famicomMode', true);
    expect(document.body.classList.contains('famicom-mode')).toBe(true);

    setDisplayMode(settingsManager, 'normal');
    expect(settingsManager.set).toHaveBeenCalledWith('displayMode', 'normal');
    expect(settingsManager.set).toHaveBeenCalledWith('famicomMode', false);
    expect(document.body.classList.contains('famicom-mode')).toBe(false);

    // 廃止済みモード名は normal として保存される
    setDisplayMode(settingsManager, 'gameboy');
    expect(settingsManager.set).toHaveBeenCalledWith('displayMode', 'normal');
  });

  it('lazy-loads DotGothic16 font only when famicom mode is applied', () => {
    applyDisplayMode('normal');
    expect(document.getElementById('famicomFontLink')).toBeNull();

    applyDisplayMode('famicom');
    const linksAfterFirst = document.querySelectorAll('#famicomFontLink');
    expect(linksAfterFirst.length).toBe(1);
    expect(linksAfterFirst[0].getAttribute('rel')).toBe('stylesheet');
    expect(linksAfterFirst[0].getAttribute('href')).toContain('DotGothic16');

    applyDisplayMode('famicom');
    expect(document.querySelectorAll('#famicomFontLink').length).toBe(1);
  });
});
