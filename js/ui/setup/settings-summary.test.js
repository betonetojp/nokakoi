// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { formatSettingsGroupSummaries } from './settings-summary.js';
import { setupDisplaySettings, syncColorThemePicker } from './display-settings.js';

describe('settings group summaries', () => {
  it('formats default settings cleanly with fallbacks', () => {
    const out = formatSettingsGroupSummaries({
      theme: 'system',
      colorTheme: 'gray',
      displayMode: 'normal',
      simpleDisplayMode: false,
      showTimelineMedia: false,
      previewMaxLength: 1000,
      mentionNotificationMode: 'off',
      disableBlink: false,
      attachClientName: true,
      clientName: 'nokakoi',
      alwaysUseNip22Comment: false,
      nwcUri: null,
      maxEvents: 500
    }, { relayCount: 5, muteApply: true });

    expect(out.relays).toBe('5件');
    expect(out.appearance).toBe('自動（システム） · モノクロ');
    expect(out.sound).toBe('効果音OFF');
    expect(out.timeline).toBe('画像OFF · 省略1000字');
    expect(out.notifications).toBe('点滅ON');
    expect(out.posting).toBe('nokakoi');
    expect(out.lists).toBe('ミュートON');
    expect(out.zap).toBe('NWC未設定 · 最大500件');
  });

  it('summarizes the sound group with SFX state and applied pack title', () => {
    const out = formatSettingsGroupSummaries({ famicomSfx: true, sfxPack: { title: 'テストパック' } }, {});
    expect(out.sound).toBe('効果音ON · テストパック');
    const off = formatSettingsGroupSummaries({ famicomSfx: false, sfxPack: { title: 'テストパック' } }, {});
    expect(off.sound).toBe('効果音OFF');
  });

  it('includes famicom mode, media ON, NIP-22, mute count, and connected NWC', () => {
    const out = formatSettingsGroupSummaries({
      theme: 'light',
      colorTheme: 'okramodoki',
      displayMode: 'famicom',
      simpleDisplayMode: true,
      showTimelineMedia: true,
      previewMaxLength: 300,
      mentionNotificationMode: 'background',
      disableBlink: true,
      attachClientName: false,
      alwaysUseNip22Comment: true,
      maxEvents: 1200
    }, {
      relayCount: 3,
      muteApply: false,
      muteTotal: 14,
      nwcValid: true
    });

    expect(out.relays).toBe('3件');
    expect(out.appearance).toBe('ライト · オクラモドキ · ファミコン');
    expect(out.timeline).toBe('画像ON · 省略300字');
    expect(out.notifications).toBe('ブラウザ通知ON · 点滅OFF');
    expect(out.posting).toBe('クライアント名OFF · NIP-22');
    expect(out.lists).toBe('ミュートOFF (14)');
    expect(out.zap).toBe('NWC接続済 · 最大1200件');
  });
});

describe('color theme swatch picker', () => {
  beforeEach(() => {
    document.body.className = '';
    document.body.innerHTML = `
      <input type="checkbox" id="showAvatarsCheck" checked>
      <div id="colorThemePicker" role="radiogroup">
        <button type="button" class="color-theme-swatch" role="radio" aria-checked="false" data-color-theme="pink">Pink</button>
        <button type="button" class="color-theme-swatch" role="radio" aria-checked="false" data-color-theme="blue">Blue</button>
        <button type="button" class="color-theme-swatch" role="radio" aria-checked="false" data-color-theme="okramodoki">Okra</button>
      </div>
      <div id="settingsPanel">
        <span id="settingsSummaryAppearance"></span>
      </div>
    `;
  });

  it('syncColorThemePicker updates active class, aria-checked, and roving tabIndex', () => {
    syncColorThemePicker('blue');
    const buttons = Array.from(document.querySelectorAll('.color-theme-swatch'));
    expect(buttons[0].classList.contains('is-active')).toBe(false);
    expect(buttons[0].getAttribute('aria-checked')).toBe('false');
    expect(buttons[0].tabIndex).toBe(-1);

    expect(buttons[1].classList.contains('is-active')).toBe(true);
    expect(buttons[1].getAttribute('aria-checked')).toBe('true');
    expect(buttons[1].tabIndex).toBe(0);
  });

  it('activates swatch on click and supports arrow key navigation', () => {
    const settings = { colorTheme: 'pink', theme: 'dark', showAvatars: true };
    const settingsManager = {
      settings,
      get: (k) => settings[k],
      set: vi.fn((k, v) => { settings[k] = v; })
    };

    setupDisplaySettings(settingsManager, vi.fn(), vi.fn(), vi.fn());

    const picker = document.getElementById('colorThemePicker');
    const buttons = Array.from(picker.querySelectorAll('.color-theme-swatch'));
    expect(buttons[0].classList.contains('is-active')).toBe(true);

    // Click okramodoki
    buttons[2].click();
    expect(settingsManager.set).toHaveBeenCalledWith('colorTheme', 'okramodoki');
    expect(document.body.classList.contains('color-theme-okramodoki')).toBe(true);
    expect(buttons[2].classList.contains('is-active')).toBe(true);
    expect(document.getElementById('settingsSummaryAppearance').textContent).toContain('オクラモドキ');

    // ArrowRight wraps back to pink
    buttons[2].focus();
    picker.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(buttons[0]);
    expect(settingsManager.set).toHaveBeenCalledWith('colorTheme', 'pink');
    expect(buttons[0].classList.contains('is-active')).toBe(true);
  });
});
