import { describe, expect, it } from 'vitest';
import { defaultRelays } from './relay-constants.js';

describe('defaultRelays', () => {
  it('新規ユーザーの初期値／初期値に戻すの戻り先は4本', () => {
    expect(defaultRelays.map(r => r.url)).toEqual([
      'wss://nos.lol',
      'wss://relay-jp.nostr.wirednet.jp',
      'wss://yabu.me',
      'wss://relay.nostr.net'
    ]);
    for (const relay of defaultRelays) {
      expect(relay.read).toBe(true);
      expect(relay.write).toBe(true);
    }
  });
});
