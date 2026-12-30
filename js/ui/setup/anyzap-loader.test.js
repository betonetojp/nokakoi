// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  setupSettingsAnyZap,
  ensureAnyZapLoaded,
  syncAnyZapLang,
  syncAnyZapTheme,
  syncAnyZapColor,
  syncAnyZapSigner,
  createAnyZapSigner,
  normalizeHexColor,
  _resetAnyZapLoaderForTest
} from './anyzap-loader.js';
import { configureAppContext } from '../../core/app-context.js';
import { signer as localSigner } from '../../core/signer.js';

function flushTasks() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('anyzap lazy loader for settings panel and info hub', () => {
  beforeEach(() => {
    _resetAnyZapLoaderForTest();
    configureAppContext({ state: null });
    localSigner.clearKey();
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

  it('creates and syncs signer for nsec, nip46, and nip07 and clears it when unavailable or read-only', () => {
    const pkUpper = 'A'.repeat(64);
    const pk = 'a'.repeat(64);
    const settingsEl = document.getElementById('settingsAnyZap');
    const infoHubEl = document.getElementById('infoHubAnyZap');

    // nsec (local key)
    const nsecState = { pubkey: pkUpper, signer: 'nsec' };
    const nsecSigner = syncAnyZapSigner(nsecState, { hasLocalKey: () => true, hasNip07: () => false });
    expect(nsecSigner?.pubkey).toBe(pk);
    expect(settingsEl.signer).toBe(nsecSigner);
    expect(infoHubEl.signer).toBe(nsecSigner);

    // nip46
    const nip46State = { pubkey: pk, signer: 'nip46', nip46: { client: { signEvent: vi.fn() } } };
    const nip46Signer = syncAnyZapSigner(nip46State, { hasLocalKey: () => false, hasNip07: () => false });
    expect(nip46Signer?.pubkey).toBe(pk);
    expect(settingsEl.signer).toBe(nip46Signer);

    // nip07
    const nip07State = { pubkey: pk, signer: 'nip07' };
    const nip07Signer = syncAnyZapSigner(nip07State, { hasLocalKey: () => false, hasNip07: () => true });
    expect(nip07Signer?.pubkey).toBe(pk);
    expect(infoHubEl.signer).toBe(nip07Signer);

    // auto + nip07 available
    expect(createAnyZapSigner({ pubkey: pk, signer: 'auto' }, { hasLocalKey: () => false, hasNip07: () => true })?.pubkey).toBe(pk);

    // 未ログイン / 閲覧専用 / 不正 pubkey / 署名手段なし → undefined
    expect(syncAnyZapSigner({ pubkey: null, signer: 'nsec' }, { hasLocalKey: () => true })).toBeUndefined();
    expect(settingsEl.signer).toBeUndefined();
    expect(infoHubEl.signer).toBeUndefined();
    expect(createAnyZapSigner({ pubkey: pk, signer: 'read-only' }, { hasLocalKey: () => true, hasNip07: () => true })).toBeUndefined();
    expect(createAnyZapSigner({ pubkey: 'not-hex', signer: 'nsec' }, { hasLocalKey: () => true })).toBeUndefined();
    expect(createAnyZapSigner({ pubkey: pk, signer: 'nip46', nip46: {} }, { hasLocalKey: () => false, hasNip07: () => true })).toBeUndefined();
    expect(createAnyZapSigner({ pubkey: pk, signer: 'nip07' }, { hasLocalKey: () => false, hasNip07: () => false })).toBeUndefined();
  });

  it('delegates signEvent without mutating tags and rejects if the account changes before signing', async () => {
    const pk = 'b'.repeat(64);
    const state = { pubkey: pk, signer: 'nsec' };
    const signEventFn = vi.fn(async (_st, draft) => {
      draft.tags.push(['mutated', '1']);
      return { ...draft, id: '1'.repeat(64), pubkey: pk, sig: '2'.repeat(128) };
    });

    const zapSigner = createAnyZapSigner(state, { hasLocalKey: () => true, signEventFn });
    const input = { kind: 9734, created_at: 1700000000, tags: [['p', 'c'.repeat(64)]], content: 'thanks' };
    const signed = await zapSigner.signEvent(input);

    expect(signEventFn).toHaveBeenCalledTimes(1);
    expect(signed.pubkey).toBe(pk);
    expect(input.tags).toEqual([['p', 'c'.repeat(64)]]);

    // 署名前にアカウントが切り替わっていたら拒否する
    state.pubkey = 'd'.repeat(64);
    await expect(zapSigner.signEvent(input)).rejects.toThrow();

    // 閲覧専用に変わった場合も拒否する
    state.pubkey = pk;
    state.signer = 'read-only';
    await expect(zapSigner.signEvent(input)).rejects.toThrow();
  });

  it('updates <any-zap> signer when nokakoi:authchange fires', () => {
    const loader = vi.fn().mockResolvedValue({});
    const panel = document.getElementById('settingsPanel');
    const settingsEl = document.getElementById('settingsAnyZap');
    const infoHubEl = document.getElementById('infoHubAnyZap');
    const pk = 'e'.repeat(64);

    localSigner.setKey('1'.repeat(64));
    setupSettingsAnyZap({ panel, loader });
    expect(settingsEl.signer).toBeUndefined();

    window.dispatchEvent(new CustomEvent('nokakoi:authchange', { detail: { state: { pubkey: pk, signer: 'nsec' } } }));
    expect(settingsEl.signer?.pubkey).toBe(pk);
    expect(infoHubEl.signer?.pubkey).toBe(pk);

    window.dispatchEvent(new CustomEvent('nokakoi:authchange', { detail: { state: { pubkey: null, signer: 'auto' } } }));
    expect(settingsEl.signer).toBeUndefined();
    expect(infoHubEl.signer).toBeUndefined();
  });
});
