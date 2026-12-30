// @vitest-environment jsdom

import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { setupInfoHubModal } from './info-hub.js';

describe('info-hub modal', () => {
  let reloadMock = null;
  const originalLocation = window.location;

  beforeEach(() => {
    vi.useFakeTimers();
    reloadMock = vi.fn();
    delete window.location;
    window.location = {
      reload: reloadMock,
      href: 'http://localhost/'
    };

    document.body.innerHTML = `
      <div class="brand">nokakoi</div>
      <div id="infoHubModal" hidden>
        <span id="infoHubVersion"></span>
        <button id="infoHubClose" type="button">✕</button>
        <button id="openDebugFromInfoHubBtn" type="button">debug</button>
        <button id="fullReloadFromInfoHubBtn" type="button">reload</button>
      </div>
      <div id="debugModal" hidden></div>
    `;
  });

  afterEach(() => {
    window.location = originalLocation;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('opens infoHubModal when brand is clicked', () => {
    setupInfoHubModal();
    const brand = document.querySelector('.brand');
    const modal = document.getElementById('infoHubModal');

    expect(modal.hidden).toBe(true);
    brand.click();
    expect(modal.hidden).toBe(false);
  });

  it('triggers window.location.reload when fullReloadFromInfoHubBtn is clicked', () => {
    setupInfoHubModal();
    const reloadBtn = document.getElementById('fullReloadFromInfoHubBtn');

    reloadBtn.click();
    vi.advanceTimersByTime(350);

    expect(reloadMock).toHaveBeenCalled();
  });

  it('keeps infoHubModal header fixed with a thin inner scrollbar in csp.css', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const css = readFileSync(join(process.cwd(), 'src/styles/utilities/csp.css'), 'utf8');
    const bodyBlock = css.match(/#infoHubModal \.modal-body\s*\{([^}]*)\}/)?.[1] || '';
    const headerBlock = css.match(/#infoHubModal \.modal-header-row\s*\{([^}]*)\}/)?.[1] || '';
    const contentBlock = css.match(/#infoHubModal \.info-hub-content\s*\{([^}]*)\}/)?.[1] || '';
    const scrollbarBlock = css.match(/#infoHubModal \.info-hub-content::-webkit-scrollbar\s*\{([^}]*)\}/)?.[1] || '';

    expect(bodyBlock).toContain('overflow: hidden;');
    expect(bodyBlock).toContain('padding: 0;');
    expect(headerBlock).toContain('flex-shrink: 0;');
    expect(contentBlock).toContain('overflow-y: auto;');
    expect(contentBlock).toContain('scrollbar-width: thin;');
    expect(scrollbarBlock).toContain('width: 5px;');
  });

  it('keeps slimmed infoHubModal portal links, action buttons, and any-zap intact', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const html = readFileSync(join(process.cwd(), 'partials/modals-support.html'), 'utf8');

    expect(html).toContain('href="https://nokakoi.com/"');
    expect(html).toContain('href="https://nokakoi.com/#guides"');
    expect(html).toContain('href="https://nokakoi.com/#tools"');
    expect(html).toContain('href="https://nokakoi.com/app/gyouza/"');
    expect(html).toContain('href="https://github.com/betonetojp/nokakoi"');
    expect(html).toContain('id="installAppFromInfoHubBtn"');
    expect(html).toContain('id="openShortcutHelpFromInfoHubBtn"');
    expect(html).toContain('id="fullReloadFromInfoHubBtn"');
    expect(html).toContain('id="openDebugFromInfoHubBtn"');
    expect(html).toContain('<any-zap');
    expect(html).toContain('login="false"');
  });
});
