// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  setupSettingsAnyZap,
  ensureAnyZapLoaded,
  syncAnyZapLang,
  syncAnyZapTheme,
  syncAnyZapColor,
  normalizeHexColor,
  _resetAnyZapLoaderForTest
} from './anyzap-loader.js';

function flushTasks() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('anyzap lazy loader for settings panel and info hub', () => {
  beforeEach(() => {
    _resetAnyZapLoaderForTest();
    localStorage.clear();
    localStorage.setItem('lang', 'ja');
    document.body.className = '';
    document.body.style.removeProperty('--accent');
    document.documentElement.style.removeProperty('--accent');
    document.body.innerHTML = `
      <details id="settingsPanel">
        <summary>設定</summary>
        <div class="settings-anyzap">
          <any-zap
            id="settingsAnyZap"
            target="https://nokakoi.com/app/"
            to="npub1yxkzj4smth5sehppn90uqur4yhxh3j999krhyx4ks8favzw3ut0se4m7cp"
            show="row"
            heading="nokakoi への応援 Zap"></any-zap>
        </div>
      </details>
      <div id="infoHubModal" hidden>
        <any-zap
          id="infoHubAnyZap"
          target="https://nokakoi.com/app/"
          to="npub1yxkzj4smth5sehppn90uqur4yhxh3j999krhyx4ks8favzw3ut0se4m7cp"
          show="row"
          heading="nokakoi への応援 Zap"></any-zap>
      </div>
    `;
  });

  it('normalizes 3-digit hex, 6-digit hex, and rgb() colors to #rrggbb', () => {
    expect(normalizeHexColor('#E287B2')).toBe('#e287b2');
    expect(normalizeHexColor('#abc')).toBe('#aabbcc');
    expect(normalizeHexColor('rgb(194, 65, 114)')).toBe('#c24172');
    expect(normalizeHexColor('rgba(47, 116, 102, 1)')).toBe('#2f7466');
    expect(normalizeHexColor('invalid')).toBeNull();
    expect(normalizeHexColor('')).toBeNull();
  });

  it('does not load anyzap while settingsPanel is closed, and loads once when opened', async () => {
    const loader = vi.fn().mockResolvedValue({});
    const panel = document.getElementById('settingsPanel');

    setupSettingsAnyZap({ panel, loader });
    await flushTasks();
    expect(loader).not.toHaveBeenCalled();

    panel.open = true;
    await flushTasks();
    expect(loader).toHaveBeenCalledTimes(1);

    // 再度開閉や案内所からの呼び出しでも二重ロードしない
    panel.open = false;
    await flushTasks();
    panel.open = true;
    await flushTasks();
    await ensureAnyZapLoaded({ loader });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('retries loading on next open if a previous dynamic import failed', async () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const loader = vi.fn()
      .mockRejectedValueOnce(new Error('chunk error'))
      .mockResolvedValueOnce({});
    const panel = document.getElementById('settingsPanel');

    setupSettingsAnyZap({ panel, loader });

    panel.open = true;
    await flushTasks();
    expect(loader).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);

    panel.open = false;
    await flushTasks();
    panel.open = true;
    await flushTasks();
    expect(loader).toHaveBeenCalledTimes(2);
    warnSpy.mockRestore();
  });

  it('syncs lang, heading, theme, and accent color across both <any-zap> elements', () => {
    const loader = vi.fn().mockResolvedValue({});
    const panel = document.getElementById('settingsPanel');
    const settingsEl = document.getElementById('settingsAnyZap');
    const infoHubEl = document.getElementById('infoHubAnyZap');

    document.body.style.setProperty('--accent', '#e287b2');
    setupSettingsAnyZap({ panel, loader });

    for (const el of [settingsEl, infoHubEl]) {
      expect(el.getAttribute('lang')).toBe('ja');
      expect(el.getAttribute('heading')).toBe('nokakoi への応援 Zap');
      expect(el.getAttribute('theme')).toBe('dark');
      expect(el.getAttribute('color')).toBe('#e287b2');
    }

    // 英語切替
    window.dispatchEvent(new CustomEvent('i18n:updated', { detail: { lang: 'en' } }));
    for (const el of [settingsEl, infoHubEl]) {
      expect(el.getAttribute('lang')).toBe('en');
      expect(el.getAttribute('heading')).toBe('Zaps for nokakoi');
    }

    // ライトテーマ＋オクラモドキへ切替
    document.body.classList.add('theme-light');
    document.body.style.setProperty('--accent', '#2f7466');
    window.dispatchEvent(new CustomEvent('nokakoi:themechange', { detail: { theme: 'light', colorTheme: 'okramodoki' } }));
    for (const el of [settingsEl, infoHubEl]) {
      expect(el.getAttribute('theme')).toBe('light');
      expect(el.getAttribute('color')).toBe('#2f7466');
    }

    // 日本語＆ダークピンクへ戻す
    syncAnyZapLang('ja-JP');
    document.body.classList.remove('theme-light');
    document.body.style.setProperty('--accent', '#c24172');
    syncAnyZapTheme();
    syncAnyZapColor();
    for (const el of [settingsEl, infoHubEl]) {
      expect(el.getAttribute('lang')).toBe('ja');
      expect(el.getAttribute('heading')).toBe('nokakoi への応援 Zap');
      expect(el.getAttribute('theme')).toBe('dark');
      expect(el.getAttribute('color')).toBe('#c24172');
    }
  });
});
