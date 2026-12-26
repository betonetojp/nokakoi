// @vitest-environment jsdom

import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  isInstallSupported,
  isStandaloneDisplay,
  setupInstallButton,
} from './install-button.js';

function makeButton() {
  document.body.innerHTML = '<button id="installBtn" type="button" hidden>install</button>';
  return document.getElementById('installBtn');
}

function makeWin({ standalone = false } = {}) {
  const listeners = {};
  return {
    matchMedia: vi.fn(() => ({ matches: standalone })),
    navigator: {},
    addEventListener: vi.fn((type, fn) => { listeners[type] = fn; }),
    removeEventListener: vi.fn(),
    fire: (type, ev) => listeners[type] && listeners[type](ev),
  };
}

describe('install button (Web Install API)', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('detects support only when navigator.install exists (desktop Chrome/Edge 158+)', () => {
    expect(isInstallSupported({ install: () => {} })).toBe(true);
    // Android / Safari / Firefox: no navigator.install
    expect(isInstallSupported({})).toBe(false);
    expect(isInstallSupported(null)).toBe(false);
  });

  it('shows the button in a supported browser', () => {
    const button = makeButton();
    setupInstallButton({ button, nav: { install: vi.fn() }, win: makeWin() });
    expect(button.hidden).toBe(false);
  });

  it('keeps the button hidden in unsupported browsers (existing guidance untouched)', () => {
    const button = makeButton();
    setupInstallButton({ button, nav: {}, win: makeWin() });
    expect(button.hidden).toBe(true);
  });

  it('keeps the button hidden when already running standalone (installed)', () => {
    const button = makeButton();
    const win = makeWin({ standalone: true });
    expect(isStandaloneDisplay(win)).toBe(true);
    setupInstallButton({ button, nav: { install: vi.fn() }, win });
    expect(button.hidden).toBe(true);
  });

  it('calls navigator.install() on click and hides after success', async () => {
    const button = makeButton();
    const install = vi.fn().mockResolvedValue(undefined);
    setupInstallButton({ button, nav: { install }, win: makeWin() });
    button.click();
    await vi.waitFor(() => expect(button.hidden).toBe(true));
    expect(install).toHaveBeenCalledTimes(1);
    expect(install).toHaveBeenCalledWith();
  });

  it('keeps the button after the user cancels (AbortError)', async () => {
    const button = makeButton();
    const err = new Error('aborted');
    err.name = 'AbortError';
    const install = vi.fn().mockRejectedValue(err);
    setupInstallButton({ button, nav: { install }, win: makeWin() });
    button.click();
    await vi.waitFor(() => expect(button.disabled).toBe(false));
    expect(button.hidden).toBe(false);
  });

  it('hides the button on non-abort errors (not installable)', async () => {
    const button = makeButton();
    const err = new Error('bad manifest');
    err.name = 'DataError';
    const install = vi.fn().mockRejectedValue(err);
    setupInstallButton({ button, nav: { install }, win: makeWin() });
    button.click();
    await vi.waitFor(() => expect(button.hidden).toBe(true));
  });

  it('hides the button when appinstalled fires', () => {
    const button = makeButton();
    const win = makeWin();
    setupInstallButton({ button, nav: { install: vi.fn() }, win });
    expect(button.hidden).toBe(false);
    win.fire('appinstalled');
    expect(button.hidden).toBe(true);
  });
});

describe('install button (Android beforeinstallprompt)', () => {
  it('shows the button after beforeinstallprompt and prompts on click', async () => {
    const button = makeButton();
    const win = makeWin();
    setupInstallButton({ button, nav: {}, win });
    expect(button.hidden).toBe(true);
    const prompt = vi.fn().mockResolvedValue(undefined);
    const ev = { preventDefault: vi.fn(), prompt, userChoice: Promise.resolve({ outcome: 'accepted' }) };
    win.fire('beforeinstallprompt', ev);
    expect(ev.preventDefault).toHaveBeenCalled();
    expect(button.hidden).toBe(false);
    button.click();
    await vi.waitFor(() => expect(button.hidden).toBe(true));
    expect(prompt).toHaveBeenCalledTimes(1);
  });
});
