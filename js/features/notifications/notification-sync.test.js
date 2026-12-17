// @vitest-environment jsdom

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  NOTIFICATION_SYNC_D_TAG,
  NOTIFICATION_SYNC_KIND,
  buildMentionLastViewedContent,
  isNotificationSyncEvent,
  mergeMentionLastViewed,
  parseMentionLastViewedContent,
  resolveMentionPublishValue,
  scheduleMentionLastViewedPublish,
} from './notification-sync.js';

const publishReplaceableEventMock = vi.fn(async () => ({ ok: true }));

vi.mock('../../core/replaceable-event.js', () => ({
  publishReplaceableEvent: (...args) => publishReplaceableEventMock(...args),
  fetchLatestEvent: vi.fn(async () => null),
}));

vi.mock('../../core/account-manager.js', () => ({
  isReadOnlyAccount: () => false,
}));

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

describe('resolveMentionPublishValue', () => {
  it('never publishes a value older than the local position', () => {
    expect(resolveMentionPublishValue({ at: 500, id: 'newer' }, { at: 300, id: 'older' }))
      .toEqual({ at: 500, id: 'newer' });
  });

  it('publishes a newer value', () => {
    expect(resolveMentionPublishValue({ at: 500, id: 'newer' }, { at: 600, id: 'newest' }))
      .toEqual({ at: 600, id: 'newest' });
  });

  it('returns null when there is nothing to publish', () => {
    expect(resolveMentionPublishValue({ at: 0, id: '' }, { at: 0, id: '' })).toBeNull();
    expect(resolveMentionPublishValue(null, null)).toBeNull();
  });
});

describe('scheduleMentionLastViewedPublish', () => {
  beforeEach(() => {
    localStorage.clear();
    publishReplaceableEventMock.mockClear();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function publishedContents() {
    return publishReplaceableEventMock.mock.calls.map(([, draft]) => JSON.parse(draft.content));
  }

  it('publishes the local position instead of an older scheduled value', async () => {
    const pk = 'a'.repeat(64);
    localStorage.setItem('pubkey', pk);
    localStorage.setItem(`mentions_last_viewed_at.${pk}`, '500');
    localStorage.setItem(`mentions_last_viewed_id.${pk}`, 'newer');

    scheduleMentionLastViewedPublish({ pubkey: pk }, { at: 300, id: 'older' }, pk);
    await vi.advanceTimersByTimeAsync(2000);

    expect(publishedContents()).toEqual([{ last_viewed_at: 500, last_viewed_id: 'newer' }]);
  });

  it('keeps the newer pending value when an older one is scheduled later', async () => {
    const pk = 'b'.repeat(64);
    localStorage.setItem('pubkey', pk);

    scheduleMentionLastViewedPublish({ pubkey: pk }, { at: 600, id: 'newest' }, pk);
    scheduleMentionLastViewedPublish({ pubkey: pk }, { at: 400, id: 'older' }, pk);
    await vi.advanceTimersByTimeAsync(2000);

    expect(publishedContents()).toEqual([{ last_viewed_at: 600, last_viewed_id: 'newest' }]);
  });
});
