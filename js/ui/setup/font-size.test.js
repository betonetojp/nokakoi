// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  FONT_SIZE_DEFAULT,
  FONT_SIZE_MIN,
  FONT_SIZE_MAX,
  clampFontSize,
  applyFontSize
} from './theme-manager.js';
import { setupDisplaySettings, refreshAllDisplaySettingsUI } from './display-settings.js';
import { SettingsManager } from '../../core/settings.js';

function createStorage() {
  const store = new Map();
  return {
    getItem: vi.fn((key) => (store.has(key) ? store.get(key) : null)),
    setItem: vi.fn((key, value) => { store.set(key, String(value)); }),
    removeItem: vi.fn((key) => { store.delete(key); }),
    clear: vi.fn(() => { store.clear(); })
  };
}

describe('fontSize setting and theme-manager helpers', () => {
  beforeEach(() => {
    Object.defineProperty(window, 'localStorage', {
      value: createStorage(),
      configurable: true,
      writable: true
    });
    document.documentElement.style.removeProperty('--app-font-size');
    document.body.innerHTML = `
      <input type="checkbox" id="showAvatarsCheck">
      <input type="range" id="fontSizeInput" min="12" max="22" value="16" step="1">
      <span id="fontSizeValue">16px</span>
      <button id="fontSizeResetBtn" type="button">既定</button>
      <button id="clearCacheBtn" type="button">Clear</button>
      <span id="clearCacheStatus"></span>
    `;
  });

  afterEach(() => {
    document.documentElement.style.removeProperty('--app-font-size');
    document.body.innerHTML = '';
    vi.restoreAllMocks();
  });

  describe('clampFontSize', () => {
    it('keeps valid integer values within 12-22 and parses numeric strings', () => {
      expect(clampFontSize(12)).toBe(FONT_SIZE_MIN);
      expect(clampFontSize(16)).toBe(FONT_SIZE_DEFAULT);
      expect(clampFontSize(22)).toBe(FONT_SIZE_MAX);
      expect(clampFontSize('18')).toBe(18);
      expect(clampFontSize(' 14 ')).toBe(14);
    });

    it('rounds decimals and clamps values outside 12-22', () => {
      expect(clampFontSize(15.6)).toBe(16);
      expect(clampFontSize(15.4)).toBe(15);
      expect(clampFontSize(8)).toBe(12);
      expect(clampFontSize(0)).toBe(12);
      expect(clampFontSize(-5)).toBe(12);
      expect(clampFontSize(30)).toBe(22);
      expect(clampFontSize('99')).toBe(22);
    });

    it('falls back to 16 for invalid inputs', () => {
      expect(clampFontSize(undefined)).toBe(16);
      expect(clampFontSize(null)).toBe(16);
      expect(clampFontSize('')).toBe(16);
      expect(clampFontSize('   ')).toBe(16);
      expect(clampFontSize('abc')).toBe(16);
      expect(clampFontSize(NaN)).toBe(16);
      expect(clampFontSize(Infinity)).toBe(16);
      expect(clampFontSize(-Infinity)).toBe(16);
      expect(clampFontSize(false)).toBe(16);
      expect(clampFontSize(true)).toBe(16);
      expect(clampFontSize({})).toBe(16);
      expect(clampFontSize([])).toBe(16);
    });
  });

  describe('applyFontSize', () => {
    it('sets --app-font-size CSS custom property, label text, and reset button state', () => {
      expect(applyFontSize(20)).toBe(20);
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('20px');
      expect(document.getElementById('fontSizeValue').textContent).toBe('20px');
      expect(document.getElementById('fontSizeResetBtn').disabled).toBe(false);

      expect(applyFontSize(16)).toBe(16);
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('16px');
      expect(document.getElementById('fontSizeValue').textContent).toBe('16px');
      expect(document.getElementById('fontSizeResetBtn').disabled).toBe(true);
    });

    it('clamps out-of-range and invalid values when applying', () => {
      expect(applyFontSize(50)).toBe(22);
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('22px');
      expect(document.getElementById('fontSizeValue').textContent).toBe('22px');

      expect(applyFontSize('invalid')).toBe(16);
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('16px');
      expect(document.getElementById('fontSizeValue').textContent).toBe('16px');
    });
  });

  describe('SettingsManager persistence and display settings sync', () => {
    it('defaults fontSize to 16 and applies live preview on input and persists on change', () => {
      const settingsManager = new SettingsManager();
      expect(settingsManager.get('fontSize')).toBe(16);

      setupDisplaySettings(settingsManager, vi.fn());

      const input = document.getElementById('fontSizeInput');
      const valueEl = document.getElementById('fontSizeValue');
      const resetBtn = document.getElementById('fontSizeResetBtn');

      expect(input.value).toBe('16');
      expect(valueEl.textContent).toBe('16px');
      expect(resetBtn.disabled).toBe(true);
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('16px');

      // Live preview on input (not yet persisted)
      input.value = '19';
      input.oninput();
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('19px');
      expect(valueEl.textContent).toBe('19px');
      expect(settingsManager.get('fontSize')).toBe(16);

      // Persist on change
      input.onchange();
      expect(settingsManager.get('fontSize')).toBe(19);
      const saved = JSON.parse(localStorage.getItem('appSettings'));
      expect(saved.fontSize).toBe(19);

      // Reset button restores default 16px and persists
      resetBtn.onclick();
      expect(settingsManager.get('fontSize')).toBe(16);
      expect(input.value).toBe('16');
      expect(valueEl.textContent).toBe('16px');
      expect(resetBtn.disabled).toBe(true);
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('16px');
    });

    it('restores account-specific fontSize when switching accounts via refreshAllDisplaySettingsUI', () => {
      const accountA = 'a'.repeat(64);
      const accountB = 'b'.repeat(64);

      localStorage.setItem('pubkey', accountA);
      const settingsManager = new SettingsManager();
      settingsManager.loadForAccount(accountA);
      settingsManager.set('fontSize', 21);

      localStorage.setItem('pubkey', accountB);
      settingsManager.loadForAccount(accountB);
      settingsManager.set('fontSize', 13);

      // Switch back to Account A and refresh UI
      localStorage.setItem('pubkey', accountA);
      settingsManager.loadForAccount(accountA);
      refreshAllDisplaySettingsUI(settingsManager);

      expect(document.getElementById('fontSizeInput').value).toBe('21');
      expect(document.getElementById('fontSizeValue').textContent).toBe('21px');
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('21px');

      // Switch to Account B and refresh UI
      localStorage.setItem('pubkey', accountB);
      settingsManager.loadForAccount(accountB);
      refreshAllDisplaySettingsUI(settingsManager);

      expect(document.getElementById('fontSizeInput').value).toBe('13');
      expect(document.getElementById('fontSizeValue').textContent).toBe('13px');
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('13px');
    });

    it('resets fontSize back to 16 when clearCacheBtn resets settings', async () => {
      const settingsManager = new SettingsManager();
      settingsManager.set('fontSize', 22);

      Object.defineProperty(navigator, 'serviceWorker', {
        value: { getRegistrations: vi.fn(async () => []) },
        configurable: true
      });
      globalThis.caches = {
        keys: vi.fn(async () => []),
        delete: vi.fn(async () => true)
      };

      setupDisplaySettings(settingsManager, vi.fn());

      expect(document.getElementById('fontSizeInput').value).toBe('22');
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('22px');

      await document.getElementById('clearCacheBtn').onclick();

      expect(settingsManager.get('fontSize')).toBe(16);
      expect(document.getElementById('fontSizeInput').value).toBe('16');
      expect(document.getElementById('fontSizeValue').textContent).toBe('16px');
      expect(document.documentElement.style.getPropertyValue('--app-font-size')).toBe('16px');
    });
  });
});
