// @vitest-environment jsdom

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  getSfxPackEventInfo,
  renderSfxPackBodyHtml,
  bindSfxPackCard,
  applySfxPackEvent,
  isSfxPackApplied,
  _resetSfxPackCardForTest
} from './sfx-pack-card.js';
import { _resetFamicomSfxForTest } from './famicom-sfx.js';
import { nip19 } from 'nostr-tools';

function packEvent(overrides = {}) {
  return {
    id: 'pack-ev-1',
    pubkey: 'a'.repeat(64),
    kind: 30078,
    tags: [['d', 'sfx-pack/test-pack']],
    content: JSON.stringify({
      version: 1,
      title: 'テストパック',
      wave: 'triangle',
      volume: 0.12,
      sounds: {
        zap: [[1318.51, 0.06]],
        customTone: [[440, 0.05]],
        tab: [[523.25, 0.04], [659.25, 0.04]]
      }
    }),
    ...overrides
  };
}

function fakeSettingsManager(initial = {}) {
  const settings = { famicomSfx: false, sfxPack: null, ...initial };
  return {
    settings,
    get: vi.fn((key) => settings[key]),
    set: vi.fn((key, value) => { settings[key] = value; })
  };
}

describe('sfx-pack card', () => {
  let originalAudioContext;
  let oscs;
  let gains;

  beforeEach(() => {
    _resetSfxPackCardForTest();
    _resetFamicomSfxForTest();
    localStorage.clear();
    document.body.innerHTML = '';
    originalAudioContext = window.AudioContext;
    oscs = [];
    gains = [];
    window.AudioContext = vi.fn(function () {
      this.state = 'running';
      this.currentTime = 1;
      this.destination = {};
      this.resume = vi.fn().mockResolvedValue();
      this.createOscillator = () => {
        const osc = {
          type: 'sine',
          frequency: { setValueAtTime: vi.fn() },
          connect: vi.fn(),
          start: vi.fn(),
          stop: vi.fn()
        };
        oscs.push(osc);
        return osc;
      };
      this.createGain = () => {
        const gain = {
          gain: { setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn() },
          connect: vi.fn()
        };
        gains.push(gain);
        return gain;
      };
    });
  });

  afterEach(() => {
    window.AudioContext = originalAudioContext;
  });

  it('recognizes only kind:30078 sfx-pack events and orders known sounds first', () => {
    const info = getSfxPackEventInfo(packEvent());
    expect(info.title).toBe('テストパック');
    expect(info.soundNames).toEqual(['tab', 'zap', 'customTone']);
    expect(getSfxPackEventInfo(packEvent({ kind: 1 }))).toBeNull();
    expect(getSfxPackEventInfo(packEvent({ tags: [['d', 'sfx-song/test']] }))).toBeNull();
    expect(getSfxPackEventInfo(packEvent({ tags: [['d', 'sfx-pack/']] }))).toBeNull();
  });

  it('renders title, meta, audition buttons and apply button instead of raw JSON', () => {
    const html = renderSfxPackBodyHtml(packEvent());
    expect(html).toContain('テストパック');
    expect(html).toContain('3音 · triangle');
    expect(html).toContain('role="group"');
    expect(html).toContain('data-sfx-pack-sound="tab"');
    expect(html).toContain('data-sfx-pack-sound="zap"');
    expect(html).toContain('このパックを適用');
    expect(html).not.toContain('"sounds"');
  });

  it('renders withdrawn and invalid packs without audition or apply buttons', () => {
    const withdrawn = packEvent({
      content: JSON.stringify({ version: 1, title: '消えたパック', sounds: {} })
    });
    expect(getSfxPackEventInfo(withdrawn).withdrawn).toBe(true);
    const withdrawnHtml = renderSfxPackBodyHtml(withdrawn);
    expect(withdrawnHtml).toContain('取り下げられています');
    expect(withdrawnHtml).not.toContain('sfx-pack-sound');
    expect(withdrawnHtml).not.toContain('sfx-pack-apply');

    const invalidHtml = renderSfxPackBodyHtml(packEvent({ content: '{broken' }));
    expect(invalidHtml).toContain('試聴できません');
    expect(invalidHtml).not.toContain('"sounds"');
  });

  it('auditions with the pack wave/volume, highlights active chip, and applies the pack from the card', () => {
    vi.useFakeTimers();
    try {
      const event = packEvent();
      const sm = fakeSettingsManager();
      const root = document.createElement('div');
      root.innerHTML = renderSfxPackBodyHtml(event, { settingsManager: sm });
      document.body.appendChild(root);
      expect(bindSfxPackCard(root, event, sm)).toBe(true);

      const tabBtn = root.querySelector('[data-sfx-pack-sound="tab"]');
      const zapBtn = root.querySelector('[data-sfx-pack-sound="zap"]');
      tabBtn.click();
      expect(oscs).toHaveLength(2);
      expect(oscs[0].type).toBe('triangle');
      expect(gains[0].gain.setValueAtTime).toHaveBeenCalledWith(0.12, 1);
      expect(tabBtn.classList.contains('playing')).toBe(true);

      zapBtn.click();
      expect(tabBtn.classList.contains('playing')).toBe(false);
      expect(zapBtn.classList.contains('playing')).toBe(true);
      vi.advanceTimersByTime(200);
      expect(zapBtn.classList.contains('playing')).toBe(false);

      const updated = vi.fn();
      window.addEventListener('nokakoi:sfx-pack-updated', updated, { once: true });
      const applyButton = root.querySelector('.sfx-pack-apply');
      applyButton.click();

      expect(sm.set).toHaveBeenCalledWith('sfxPack', expect.objectContaining({
        title: 'テストパック',
        source: { pubkey: event.pubkey, name: 'test-pack', eventId: event.id, createdAt: 0 }
      }));
      expect(sm.settings.famicomSfx).toBe(true);
      expect(updated).toHaveBeenCalledTimes(1);
      expect(isSfxPackApplied(event, sm)).toBe(true);
      expect(applyButton.disabled).toBe(true);
      expect(applyButton.textContent).toBe('適用中');
    } finally {
      vi.useRealTimers();
    }
  });

  it('marks an already-applied pack in the rendered card', () => {
    const event = packEvent();
    const sm = fakeSettingsManager();
    expect(applySfxPackEvent(event, sm)).toBe(true);
    const html = renderSfxPackBodyHtml(event, { settingsManager: sm });
    expect(html).toContain('適用中');
    expect(html).toContain('disabled');
  });

  it('renders optional gallery link for valid 64-hex pack events and omits it otherwise', () => {
    const event = packEvent();
    const withoutOptionHtml = renderSfxPackBodyHtml(event);
    expect(withoutOptionHtml).not.toContain('sfx-gallery-link');
    expect(withoutOptionHtml).not.toContain('sfx-pack-card-actions');

    const root = document.createElement('div');
    root.innerHTML = renderSfxPackBodyHtml(event, { includeTitleIcon: true, includeGalleryLink: true });
    const actions = root.querySelector('.sfx-pack-card-actions');
    expect(actions).not.toBeNull();
    expect(actions.querySelector('.sfx-pack-apply')).not.toBeNull();

    const link = actions.querySelector('.sfx-gallery-link');
    expect(link).not.toBeNull();
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toBe('noopener noreferrer');
    const href = link.getAttribute('href');
    expect(href.startsWith('https://nokakoi.com/docs/sfx/gallery/?pack=naddr1')).toBe(true);
    const decoded = nip19.decode(href.split('pack=')[1]);
    expect(decoded.type).toBe('naddr');
    expect(decoded.data).toEqual({
      kind: 30078,
      pubkey: 'a'.repeat(64),
      identifier: 'sfx-pack/test-pack',
      relays: []
    });

    const dummyPubkeyHtml = renderSfxPackBodyHtml(packEvent({ pubkey: 'pk1' }), { includeGalleryLink: true });
    expect(dummyPubkeyHtml).not.toContain('sfx-gallery-link');

    const withdrawnHtml = renderSfxPackBodyHtml(
      packEvent({ content: JSON.stringify({ version: 1, title: '消えたパック', sounds: {} }) }),
      { includeGalleryLink: true }
    );
    expect(withdrawnHtml).not.toContain('sfx-gallery-link');
  });
});
