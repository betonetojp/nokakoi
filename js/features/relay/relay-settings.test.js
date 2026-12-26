// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  publishDefaultNip65RelayListMock,
  showToastMock,
  setStatusMock,
  showConfirmModalMock,
  saveRelaysMock,
  saveRelaysForAccountMock
} = vi.hoisted(() => ({
  publishDefaultNip65RelayListMock: vi.fn(),
  showToastMock: vi.fn(),
  setStatusMock: vi.fn((el, msg) => {
    if (el) el.textContent = msg;
  }),
  showConfirmModalMock: vi.fn((_title, _msg, onYes) => {
    if (typeof onYes === 'function') return onYes();
    return undefined;
  }),
  saveRelaysMock: vi.fn(),
  saveRelaysForAccountMock: vi.fn()
}));

vi.mock('../../core/replaceable-event.js', () => ({
  publishDefaultNip65RelayList: publishDefaultNip65RelayListMock
}));

vi.mock('../../ui/modals/modals.js', () => ({
  showConfirmModal: showConfirmModalMock
}));

vi.mock('../../utils/utils.js', () => ({
  $: (selector) => document.querySelector(selector),
  setStatus: setStatusMock,
  showToast: showToastMock
}));

vi.mock('../../utils/i18n.js', () => ({
  t: (key, params) => {
    if (key === 'relay.publish_kind10002_success') return 'NIP-65 リレーリストを上書き発行しました！';
    if (key === 'editor.common.failed') return `失敗: ${params?.msg || ''}`;
    if (key === 'editor.common.publishing') return '発行中...';
    return key;
  }
}));

vi.mock('../../core/relay.js', () => ({
  defaultRelays: [],
  saveRelays: saveRelaysMock,
  getReadRelays: vi.fn(() => []),
  saveRelaysForAccount: saveRelaysForAccountMock
}));

vi.mock('../../core/nostr-compat.js', () => ({
  getSimplePool: vi.fn()
}));

vi.mock('./relay-snapshots.js', () => ({
  createRelaySnapshot: vi.fn(),
  renderRelaySnapshotsUI: vi.fn()
}));

vi.mock('../../core/relay/relay-connection.js', () => ({
  getRelayFromPool: vi.fn(() => null)
}));

import { setupRelaySettingsUI, renderRelayList } from './relay-settings.js';

describe('relay-settings publish kind:10002', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('pubkey', 'a'.repeat(64));
    document.body.innerHTML = `
      <div id="relayList">
        <div class="relay-item" data-index="0">
          <input data-field="url" value="wss://yabu.me" />
          <input data-field="read" type="checkbox" checked />
          <input data-field="write" type="checkbox" checked />
        </div>
      </div>
      <button id="publishKind10002Btn" type="button">publish</button>
      <div id="relayStatus"></div>
    `;
  });

  it('shows failure status and error toast when publishDefaultNip65RelayList returns ok: false', async () => {
    publishDefaultNip65RelayListMock.mockResolvedValue({ ok: false, error: 'NIP-46 failed' });
    const state = { relays: [{ url: 'wss://yabu.me', read: true, write: true }] };

    setupRelaySettingsUI(state, vi.fn(), vi.fn(), vi.fn());

    const btn = document.getElementById('publishKind10002Btn');
    const statusEl = document.getElementById('relayStatus');
    btn.click();

    await vi.waitFor(() => {
      expect(publishDefaultNip65RelayListMock).toHaveBeenCalledTimes(1);
      expect(btn.disabled).toBe(false);
    });

    expect(statusEl.textContent).toBe('失敗: NIP-46 failed');
    expect(statusEl.textContent).not.toContain('上書き発行しました');
    expect(showToastMock).toHaveBeenCalledWith(
      '失敗: NIP-46 failed',
      expect.objectContaining({ type: 'error' })
    );
    expect(saveRelaysMock.mock.invocationCallOrder[0]).toBeLessThan(
      saveRelaysForAccountMock.mock.invocationCallOrder[0]
    );
  });

  it('shows success status and success toast when publishDefaultNip65RelayList returns ok: true', async () => {
    publishDefaultNip65RelayListMock.mockResolvedValue({ ok: true });
    const state = { relays: [{ url: 'wss://yabu.me', read: true, write: true }] };

    setupRelaySettingsUI(state, vi.fn(), vi.fn(), vi.fn());

    const btn = document.getElementById('publishKind10002Btn');
    const statusEl = document.getElementById('relayStatus');
    btn.click();

    await vi.waitFor(() => {
      expect(publishDefaultNip65RelayListMock).toHaveBeenCalledTimes(1);
      expect(btn.disabled).toBe(false);
    });

    expect(statusEl.textContent).toBe('NIP-65 リレーリストを上書き発行しました！');
    expect(showToastMock).toHaveBeenCalledWith(
      'NIP-65 リレーリストを上書き発行しました！',
      expect.objectContaining({ type: 'success' })
    );
  });
  it('shows the relay count hint only with 5 or more relays', () => {
    const mk = (n) => Array.from({ length: n }, (_, i) => ({
      url: `wss://relay${i}.example`, read: true, write: true
    }));
    renderRelayList(mk(4));
    expect(document.querySelector('.relay-count-hint')).toBeNull();
    renderRelayList(mk(5));
    const hint = document.querySelector('.relay-count-hint');
    expect(hint).not.toBeNull();
    expect(hint.textContent).toContain('2〜4本');
    expect(hint.textContent).toContain('NIP-65');
  });
});
