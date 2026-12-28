// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/i18n.js', () => ({
  t: (k, vars) => (vars && vars.title ? `${k}:${vars.title}` : k),
  applyTranslations: vi.fn()
}));

import { showJsonModal } from './json-modal.js';

describe('json-modal open event link button', () => {
  const sampleEvent = {
    id: '0000000000000000000000000000000000000000000000000000000000000001',
    pubkey: '0000000000000000000000000000000000000000000000000000000000000002',
    kind: 1,
    created_at: 1700000000,
    content: 'hello',
    tags: []
  };

  let openSpy;

  beforeEach(() => {
    document.body.innerHTML = `
      <div id="jsonModal" hidden>
        <button id="jsonClose"></button>
        <div id="jsonProtectedNotice" class="json-protected-notice d-none" role="note"></div>
        <pre id="jsonContent"></pre>
        <div id="jsonNevent" class="d-none"></div>
        <button id="jsonCopy"></button>
        <button id="jsonCopyNevent" class="d-none"></button>
        <button id="jsonOpenEventLink" class="secondary d-none" type="button"></button>
        <ul id="jsonSeenOnList"></ul>
      </div>
    `;
    window.__nip19 = {
      neventEncode: vi.fn(() => 'nevent1sample')
    };
    delete window.settingsManager;
    openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
  });

  afterEach(() => {
    openSpy.mockRestore();
    delete window.__nip19;
    delete window.settingsManager;
  });

  it('shows button with custom eventLinkTitle and eventLinkUrl and opens safely in a new tab', () => {
    window.settingsManager = {
      get: (key) => {
        if (key === 'eventLinkTitle') return 'njump';
        if (key === 'eventLinkUrl') return 'https://njump.me';
        return null;
      }
    };

    showJsonModal(sampleEvent);

    const btn = document.getElementById('jsonOpenEventLink');
    expect(btn.classList.contains('d-none')).toBe(false);
    expect(btn.textContent).toBe('json.open_eventlink:njump');
    expect(btn.title).toBe('https://njump.me/nevent1sample');

    btn.onclick();
    expect(openSpy).toHaveBeenCalledWith(
      'https://njump.me/nevent1sample',
      '_blank',
      'noopener,noreferrer'
    );
  });

  it('falls back to default lumilumi when settingsManager is absent or empty', () => {
    showJsonModal(sampleEvent);

    const btn = document.getElementById('jsonOpenEventLink');
    expect(btn.classList.contains('d-none')).toBe(false);
    expect(btn.textContent).toBe('json.open_eventlink:lumilumi');
    expect(btn.title).toBe('https://lumilumi.app/nevent1sample');

    btn.onclick();
    expect(openSpy).toHaveBeenCalledWith(
      'https://lumilumi.app/nevent1sample',
      '_blank',
      'noopener,noreferrer'
    );
  });

  it('hides button and clears handler when event has no id', () => {
    showJsonModal(sampleEvent);
    const btn = document.getElementById('jsonOpenEventLink');
    expect(btn.classList.contains('d-none')).toBe(false);
    expect(typeof btn.onclick).toBe('function');

    showJsonModal({ kind: 1, content: 'missing id' });
    expect(btn.classList.contains('d-none')).toBe(true);
    expect(btn.textContent).toBe('');
    expect(btn.getAttribute('title')).toBeNull();
    expect(btn.onclick).toBeNull();
  });

  it('hides button when configured eventLinkUrl uses an unsafe scheme', () => {
    window.settingsManager = {
      get: (key) => {
        if (key === 'eventLinkTitle') return 'bad';
        if (key === 'eventLinkUrl') return 'javascript:alert(1)';
        return null;
      }
    };

    showJsonModal(sampleEvent);

    const btn = document.getElementById('jsonOpenEventLink');
    expect(btn.classList.contains('d-none')).toBe(true);
    expect(btn.onclick).toBeNull();
  });
});
