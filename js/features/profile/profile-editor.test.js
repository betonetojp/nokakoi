// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from 'vitest';

const {
  fetchLatestEventMock,
  backupEventMock,
  publishReplaceableEventMock,
  describeLatestFetchProgressMock,
  showToastMock
} = vi.hoisted(() => ({
  fetchLatestEventMock: vi.fn(),
  backupEventMock: vi.fn(),
  publishReplaceableEventMock: vi.fn(),
  describeLatestFetchProgressMock: vi.fn((progress) => progress?.done ? '取得完了' : '最新を確認中...'),
  showToastMock: vi.fn()
}));

vi.mock('../../core/replaceable-event.js', () => ({
  fetchLatestEvent: fetchLatestEventMock,
  backupEvent: backupEventMock,
  publishReplaceableEvent: publishReplaceableEventMock,
  describeLatestFetchProgress: describeLatestFetchProgressMock
}));

vi.mock('../../utils/utils.js', () => ({
  renderIconHtml: vi.fn(() => ''),
  showToast: showToastMock
}));

vi.mock('../../utils/i18n.js', () => ({
  t: (key, params) => {
    if (key === 'editor.common.failed') return `失敗: ${params?.msg || ''}`;
    if (key === 'editor.common.success') return '保存しました';
    if (key === 'editor.common.publishing') return '発行中...';
    if (key === 'editor.common.confirm_publish') return '公開する';
    if (key === 'editor.common.cancel') return 'キャンセル';
    return key;
  }
}));

vi.mock('../../core/nostr-compat.js', () => ({
  getNip19: vi.fn(() => null)
}));

vi.mock('../../ui/modals/modals.js', () => ({
  showConfirmModal: vi.fn(),
  showAlertModal: vi.fn()
}));

import { openProfileEditor } from './profile-editor.js';

function flushMicrotasks() {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

describe('profile-editor save behavior', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
    localStorage.setItem('pubkey', 'b'.repeat(64));
    document.body.innerHTML = `
      <div id="profileEditModal" hidden>
        <div id="profileEditStatus"></div>
        <div id="profileEditContent"></div>
        <button id="profileEditSaveBtn" type="button">保存</button>
        <button id="profileEditCancelBtn" type="button">キャンセル</button>
        <button id="profileEditClose" type="button">×</button>
      </div>
    `;
  });

  it('allows saving while fetchLatestEvent is still pending, shows error toast, and ignores late onProgress updates while saving', async () => {
    let resolveFetch;
    let capturedOnEvent;
    let capturedOnProgress;

    fetchLatestEventMock.mockImplementation((_state, _kind, _pubkey, options) => {
      capturedOnEvent = options.onEvent;
      capturedOnProgress = options.onProgress;
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
    });

    let resolvePublish;
    publishReplaceableEventMock.mockImplementation(() => new Promise((resolve) => {
      resolvePublish = resolve;
    }));

    const state = { profiles: new Map() };
    const openPromise = openProfileEditor(state);
    await flushMicrotasks();

    const saveBtn = document.getElementById('profileEditSaveBtn');
    const statusEl = document.getElementById('profileEditStatus');
    expect(saveBtn.disabled).toBe(true);

    // Emit an initial event before fetchLatestEvent finishes
    capturedOnEvent({
      kind: 0,
      created_at: 100,
      content: JSON.stringify({ name: 'alice' })
    });

    expect(saveBtn.disabled).toBe(false);

    // Click save while fetch is still pending
    saveBtn.click();
    const confirmBtn = document.querySelector('.editor-confirm-dialog button:not(.secondary)');
    expect(confirmBtn).not.toBeNull();
    confirmBtn.click();

    await flushMicrotasks();
    expect(publishReplaceableEventMock).toHaveBeenCalledTimes(1);
    expect(statusEl.textContent).toBe('発行中...');

    // Late progress callback must not overwrite saving status
    capturedOnProgress({ settled: 1, total: 2, done: false });
    expect(statusEl.textContent).toBe('発行中...');

    // Resolve publish with failure
    resolvePublish({ ok: false, error: 'user rejected' });
    await vi.waitFor(() => {
      expect(saveBtn.disabled).toBe(false);
    });

    expect(statusEl.textContent).toBe('失敗: user rejected');
    expect(showToastMock).toHaveBeenCalledWith(
      '失敗: user rejected',
      expect.objectContaining({ type: 'error' })
    );

    resolveFetch(null);
    await openPromise;
  });

  it('prevents duplicate publishReplaceableEvent calls on double click and re-enables save button afterward', async () => {
    fetchLatestEventMock.mockResolvedValue({
      kind: 0,
      created_at: 100,
      content: JSON.stringify({ name: 'alice' })
    });

    let resolvePublish;
    publishReplaceableEventMock.mockImplementation(() => new Promise((resolve) => {
      resolvePublish = resolve;
    }));

    const state = { profiles: new Map() };
    await openProfileEditor(state);

    const saveBtn = document.getElementById('profileEditSaveBtn');
    expect(saveBtn.disabled).toBe(false);

    // Rapid double click
    saveBtn.click();
    saveBtn.click();

    const confirmDialogs = document.querySelectorAll('.editor-confirm-dialog');
    expect(confirmDialogs.length).toBe(1);
    expect(saveBtn.disabled).toBe(true);

    const confirmBtn = confirmDialogs[0].querySelector('button:not(.secondary)');
    confirmBtn.click();
    saveBtn.click();

    await flushMicrotasks();
    expect(publishReplaceableEventMock).toHaveBeenCalledTimes(1);

    resolvePublish({ ok: false, error: 'timeout' });
    await vi.waitFor(() => {
      expect(saveBtn.disabled).toBe(false);
    });
  });

  it('preserves existing kind:0 tags such as NIP-30 emoji and NIP-39 i tags when saving', async () => {
    const existingTags = [
      ['emoji', 'cat', 'https://example.com/cat.png'],
      ['i', 'github:alice', 'gist123']
    ];
    fetchLatestEventMock.mockResolvedValue({
      kind: 0,
      created_at: 100,
      tags: existingTags,
      content: JSON.stringify({ name: 'alice' })
    });
    publishReplaceableEventMock.mockResolvedValue({ ok: true });

    const state = { profiles: new Map() };
    await openProfileEditor(state);

    const saveBtn = document.getElementById('profileEditSaveBtn');
    saveBtn.click();
    const confirmBtn = document.querySelector('.editor-confirm-dialog button:not(.secondary)');
    confirmBtn.click();

    await flushMicrotasks();
    expect(publishReplaceableEventMock).toHaveBeenCalledTimes(1);
    const draft = publishReplaceableEventMock.mock.calls[0][1];
    expect(draft.tags).toEqual(existingTags);
    expect(draft.tags).not.toBe(existingTags);
  });
});
