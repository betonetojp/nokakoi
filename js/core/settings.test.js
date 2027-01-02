// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./relay.js', () => ({
  getDefaultGlobalRelayByLang: () => ['wss://relay-jp.nostr.wirednet.jp']
}));

vi.mock('./nip46.js', () => ({
  DEFAULT_NIP46_RELAYS: ['wss://relay.nsec.app']
}));

import { SettingsManager } from './settings.js';

describe('SettingsManager tabs_v2 migration for urouro', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('prepends urouro to legacy saved tabs_v2 on load without duplicating if already present', () => {
    localStorage.setItem('appSettings', JSON.stringify({
      tabs_v2: [
        { id: 'home', visible: true, notifyDot: true },
        { id: 'global', visible: true, notifyDot: true }
      ]
    }));

    const sm = new SettingsManager();
    const tabs = sm.get('tabs_v2');
    expect(tabs[0].id).toBe('urouro');
    expect(tabs[0].visible).toBe(true);
    expect(tabs[0].notifyDot).toBe(false);
    expect(tabs.map(t => t.id)).toEqual(['urouro', 'home', 'global']);

    // すでに存在する場合は重複追加しない
    sm.save();
    const sm2 = new SettingsManager();
    expect(sm2.get('tabs_v2').map(t => t.id)).toEqual(['urouro', 'home', 'global']);
  });

  it('prepends urouro to legacy account-scoped tabs_v2 on loadForAccount', () => {
    const pk = 'a'.repeat(64);
    localStorage.setItem(`appSettings.${pk}`, JSON.stringify({
      tabs_v2: [
        { id: 'global', visible: true, notifyDot: true },
        { id: 'home', visible: true, notifyDot: true }
      ]
    }));

    const sm = new SettingsManager();
    sm.loadForAccount(pk);
    expect(sm.get('tabs_v2').map(t => t.id)).toEqual(['urouro', 'global', 'home']);
  });

  it('persists famicomSfx=false across reload for brand-new account and logged-out user', () => {
    const pk = 'b'.repeat(64);
    localStorage.setItem('pubkey', pk);
    const sm = new SettingsManager();
    sm.loadForAccount(pk);
    expect(sm.get('famicomSfx')).toBe(true);
    expect(sm.get('famicomSfxForcedV2')).toBe(true);

    sm.set('famicomSfx', false);
    const reloaded = new SettingsManager();
    expect(reloaded.get('famicomSfx')).toBe(false);
    reloaded.loadForAccount(pk);
    expect(reloaded.get('famicomSfx')).toBe(false);

    // ログアウト状態でもオフ設定が維持されること
    localStorage.removeItem('pubkey');
    reloaded.loadForAccount(null);
    reloaded.set('famicomSfx', false);
    const reloadedGuest = new SettingsManager();
    expect(reloadedGuest.get('famicomSfx')).toBe(false);
  });

  it('defaults alwaysShowRelayProgress to false', () => {
    const sm = new SettingsManager();
    expect(sm.get('alwaysShowRelayProgress')).toBe(false);
  });
});
