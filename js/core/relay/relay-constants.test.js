// @vitest-environment jsdom

import { afterEach, describe, expect, it } from 'vitest';
import { defaultRelays, getDefaultGlobalRelayByLang } from './relay-constants.js';

describe('defaultRelays', () => {
  it('新規ユーザーの初期値／初期値に戻すの戻り先は4本', () => {
    expect(defaultRelays.map(r => r.url)).toEqual([
      'wss://relay-jp.nostr.wirednet.jp',
      'wss://yabu.me',
      'wss://relay.coinos.io',
      'wss://relay.primal.net'
    ]);
    for (const relay of defaultRelays) {
      expect(relay.read).toBe(true);
      expect(relay.write).toBe(true);
    }
  });
});

describe('getDefaultGlobalRelayByLang', () => {
  afterEach(() => {
    localStorage.removeItem('lang');
  });

  it('英語の既定グローバルは relay.coinos.io', () => {
    localStorage.setItem('lang', 'en');
    expect(getDefaultGlobalRelayByLang()).toEqual(['wss://relay.coinos.io']);
  });

  it('日本語の既定グローバルは wirednet のまま', () => {
    localStorage.setItem('lang', 'ja');
    expect(getDefaultGlobalRelayByLang()).toEqual(['wss://relay-jp.nostr.wirednet.jp']);
  });
});
