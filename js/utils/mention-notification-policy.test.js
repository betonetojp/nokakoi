import { describe, expect, it } from 'vitest';
import {
  findLatestLightableMention,
  isMutedHiddenForNotification,
  shouldLightForMentionEvent,
} from './mention-notification-policy.js';

const hidden = { isMuted: true, muteApply: true, muteDisplayMode: 'hide' };
const collapsed = { isMuted: true, muteApply: true, muteDisplayMode: 'collapse' };
const grayed = { isMuted: true, muteApply: false, muteDisplayMode: 'hide' };
const notMuted = { isMuted: false, muteApply: true, muteDisplayMode: 'hide' };

describe('isMutedHiddenForNotification', () => {
  it('treats only effective hide + applied mute as hidden', () => {
    expect(isMutedHiddenForNotification(hidden)).toBe(true);
    expect(isMutedHiddenForNotification(collapsed)).toBe(false);
    expect(isMutedHiddenForNotification(grayed)).toBe(false);
    expect(isMutedHiddenForNotification(notMuted)).toBe(false);
    expect(isMutedHiddenForNotification(null)).toBe(false);
    expect(isMutedHiddenForNotification(undefined)).toBe(false);
  });
});

describe('mention lighting policy', () => {
  const events = [
    { id: 'old', created_at: 100 },
    { id: 'hidden-new', created_at: 300 },
    { id: 'collapsed', created_at: 200 },
  ];
  const states = {
    old: notMuted,
    'hidden-new': hidden,
    collapsed,
  };
  const evaluate = (ev) => states[ev.id];

  it('does not light for a hidden muted event alone', () => {
    expect(shouldLightForMentionEvent(events[1], evaluate)).toBe(false);
    expect(shouldLightForMentionEvent(events[0], evaluate)).toBe(true);
  });

  it('still lights for collapsed muted events', () => {
    expect(shouldLightForMentionEvent(events[2], evaluate)).toBe(true);
  });

  it('picks the newest lightable event, skipping hidden ones on top', () => {
    expect(findLatestLightableMention(events, evaluate)?.id).toBe('collapsed');
  });

  it('returns null when every event is hidden', () => {
    const onlyHidden = [{ id: 'hidden-new', created_at: 300 }];
    expect(findLatestLightableMention(onlyHidden, evaluate)).toBeNull();
  });

  it('falls back to lighting when evaluation throws', () => {
    const boom = () => { throw new Error('no mute config'); };
    expect(shouldLightForMentionEvent(events[1], boom)).toBe(true);
    expect(findLatestLightableMention(events, boom)?.id).toBe('hidden-new');
  });
});
