import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearNip46LocalSecretKey,
  getNip46ProtectedSession,
  getNip46LocalSecretKey,
  setNip46ProtectedSession,
  setNip46LocalSecretKey,
  syncNip46SwitchedRelays
} from './nip46-session.js';

function createStorage() {
  const values = new Map();
  return {
    getItem: vi.fn(key => values.has(key) ? values.get(key) : null),
    removeItem: vi.fn(key => values.delete(key)),
    setItem: vi.fn((key, value) => values.set(key, String(value)))
  };
}

describe('NIP-46 session storage', () => {
  beforeEach(() => {
    globalThis.localStorage = createStorage();
    globalThis.sessionStorage = createStorage();
  });

  it('stores and retrieves both active and account-scoped keys', () => {
    setNip46LocalSecretKey('secret', 'ABC');

    expect(getNip46LocalSecretKey()).toBe('secret');
    expect(getNip46LocalSecretKey('abc')).toBe('secret');
  });

  it('migrates the legacy session key and removes it', () => {
    sessionStorage.setItem('nip46LocalSecretKey', 'legacy');

    expect(getNip46LocalSecretKey()).toBe('legacy');
    expect(localStorage.getItem('nokakoi.nip46.localSecretKey')).toBe('legacy');
    expect(sessionStorage.removeItem).toHaveBeenCalledWith('nip46LocalSecretKey');
  });

  it('clears active, account-scoped and legacy keys', () => {
    setNip46LocalSecretKey('secret', 'ABC');
    sessionStorage.setItem('nip46LocalSecretKey', 'legacy');

    clearNip46LocalSecretKey('ABC');

    expect(getNip46LocalSecretKey('ABC')).toBeNull();
    expect(sessionStorage.getItem('nip46LocalSecretKey')).toBeNull();
  });

  it('stores protected sessions separately and clears their plaintext key', () => {
    setNip46LocalSecretKey('secret', 'ABC');
    setNip46ProtectedSession('nip46prf1:encrypted', 'ABC');

    expect(getNip46ProtectedSession('abc')).toBe('nip46prf1:encrypted');
    expect(getNip46LocalSecretKey('abc')).toBeNull();

    clearNip46LocalSecretKey('ABC');
    expect(getNip46ProtectedSession('abc')).toBeNull();
  });

  it('persists switched relays when syncNip46SwitchedRelays receives updated relays for active client', async () => {
    const pk = 'a'.repeat(64);
    localStorage.setItem(`appSettings.${pk}`, JSON.stringify({ nip46Relays: ['wss://old.example/'] }));
    const client = {
      relays: ['wss://old.example/'],
      switchRelays: vi.fn(async () => ['wss://new.example/', 'wss://backup.example/'])
    };
    const state = { pubkey: pk, nip46: { client } };
    const settingsManager = {
      set: vi.fn(),
      saveForAccount: vi.fn()
    };

    const result = await syncNip46SwitchedRelays(client, pk, state, settingsManager, 5000);

    expect(client.switchRelays).toHaveBeenCalledWith(5000);
    expect(result).toEqual(['wss://new.example/', 'wss://backup.example/']);
    expect(settingsManager.set).toHaveBeenCalledWith('nip46Relays', ['wss://new.example/', 'wss://backup.example/']);
    expect(settingsManager.saveForAccount).toHaveBeenCalledWith(pk);
    expect(JSON.parse(localStorage.getItem(`appSettings.${pk}`)).nip46Relays).toEqual([
      'wss://new.example/',
      'wss://backup.example/'
    ]);
  });

  it('skips persistence when switched relays are unchanged or active client changed', async () => {
    const pk = 'b'.repeat(64);
    const sameClient = {
      relays: ['wss://same.example/'],
      switchRelays: vi.fn(async () => ['wss://same.example'])
    };
    const settingsManager = { set: vi.fn(), saveForAccount: vi.fn() };

    await syncNip46SwitchedRelays(sameClient, pk, { pubkey: pk, nip46: { client: sameClient } }, settingsManager);
    expect(settingsManager.set).not.toHaveBeenCalled();

    const staleClient = {
      relays: ['wss://old.example/'],
      switchRelays: vi.fn(async () => ['wss://new.example/'])
    };
    await syncNip46SwitchedRelays(staleClient, pk, { pubkey: pk, nip46: { client: sameClient } }, settingsManager);
    expect(settingsManager.set).not.toHaveBeenCalled();
  });
});
