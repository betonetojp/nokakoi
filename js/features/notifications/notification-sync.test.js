// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest';
import {
  NOTIFICATION_SYNC_D_TAG,
  NOTIFICATION_SYNC_KIND,
  buildMentionLastViewedContent,
  isNotificationSyncEvent,
  mergeMentionLastViewed,
  parseMentionLastViewedContent,
} from './notification-sync.js';

describe('notification sync content', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('round-trips last viewed through JSON content', () => {
    const content = buildMentionLastViewedContent({ at: 1700000000, id: 'event-a' });
    expect(JSON.parse(content)).toEqual({
      last_viewed_at: 1700000000,
      last_viewed_id: 'event-a',
    });
    expect(parseMentionLastViewedContent(content)).toEqual({ at: 1700000000, id: 'event-a' });
  });

  it('rejects malformed content', () => {
    expect(parseMentionLastViewedContent('')).toBeNull();
    expect(parseMentionLastViewedContent('not json')).toBeNull();
    expect(parseMentionLastViewedContent('{"last_viewed_at": 0}')).toBeNull();
    expect(parseMentionLastViewedContent('{"last_viewed_at": "soon"}')).toBeNull();
    expect(parseMentionLastViewedContent(null)).toBeNull();
  });

  it('recognizes only its own d-tagged kind:30078 events', () => {
    expect(NOTIFICATION_SYNC_KIND).toBe(30078);
    expect(isNotificationSyncEvent({
      kind: 30078,
      tags: [['d', NOTIFICATION_SYNC_D_TAG]],
    })).toBe(true);
    expect(isNotificationSyncEvent({
      kind: 30078,
      tags: [['d', 'nokakoi/settings']],
    })).toBe(false);
    expect(isNotificationSyncEvent({
      kind: 10002,
      tags: [['d', NOTIFICATION_SYNC_D_TAG]],
    })).toBe(false);
    expect(isNotificationSyncEvent(null)).toBe(false);
  });
});

describe('mergeMentionLastViewed', () => {
  it('adopts the newer remote value', () => {
    expect(mergeMentionLastViewed({ at: 100, id: 'a' }, { at: 200, id: 'b' }))
      .toEqual({ at: 200, id: 'b' });
  });

  it('keeps a newer local value', () => {
    expect(mergeMentionLastViewed({ at: 300, id: 'c' }, { at: 200, id: 'b' }))
      .toEqual({ at: 300, id: 'c' });
  });

  it('keeps local on a tie, filling an empty id from remote', () => {
    expect(mergeMentionLastViewed({ at: 200, id: 'mine' }, { at: 200, id: 'b' }))
      .toEqual({ at: 200, id: 'mine' });
    expect(mergeMentionLastViewed({ at: 200, id: '' }, { at: 200, id: 'b' }))
      .toEqual({ at: 200, id: 'b' });
  });

  it('handles missing values', () => {
    expect(mergeMentionLastViewed(null, null)).toEqual({ at: 0, id: '' });
    expect(mergeMentionLastViewed({ at: 5, id: 'x' }, null)).toEqual({ at: 5, id: 'x' });
  });
});
