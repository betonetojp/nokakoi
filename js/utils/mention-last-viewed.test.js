// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest';
import {
  getMentionLastViewedKeys,
  initializeMentionLastViewed,
  readMentionLastViewed,
  writeMentionLastViewed,
} from './mention-last-viewed.js';

const ACCOUNT_A = 'A'.repeat(64);
const ACCOUNT_B = 'b'.repeat(64);

describe('account-scoped mention last-viewed state', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('normalizes pubkeys and keeps two accounts independent', () => {
    writeMentionLastViewed({ at: 100, id: 'mention-a' }, ` ${ACCOUNT_A} `);
    writeMentionLastViewed({ at: 200, id: 'mention-b' }, ACCOUNT_B);

    expect(getMentionLastViewedKeys(ACCOUNT_A).at)
      .toBe(`mentions_last_viewed_at.${ACCOUNT_A.toLowerCase()}`);
    expect(readMentionLastViewed(ACCOUNT_A)).toEqual({ at: 100, id: 'mention-a' });
    expect(readMentionLastViewed(ACCOUNT_B)).toEqual({ at: 200, id: 'mention-b' });
  });

  it('never moves the last-viewed position backward', () => {
    writeMentionLastViewed({ at: 500, id: 'newer' }, ACCOUNT_A);
    // 履歴バッチの古いイベントが後から処理されても既読位置は戻らない
    expect(writeMentionLastViewed({ at: 300, id: 'older' }, ACCOUNT_A)).toBe(false);
    expect(readMentionLastViewed(ACCOUNT_A)).toEqual({ at: 500, id: 'newer' });
    // 同じ時刻での id 更新と前進は通る
    expect(writeMentionLastViewed({ at: 500, id: 'same-at' }, ACCOUNT_A)).toBe(true);
    expect(writeMentionLastViewed({ at: 600, id: 'newest' }, ACCOUNT_A)).toBe(true);
    expect(readMentionLastViewed(ACCOUNT_A)).toEqual({ at: 600, id: 'newest' });
  });

  it('migrates legacy state to only the first loaded account', () => {
    localStorage.setItem('mentions_last_viewed_at', '123');
    localStorage.setItem('mentions_last_viewed_id', 'legacy-mention');

    expect(initializeMentionLastViewed(ACCOUNT_A, 999))
      .toEqual({ at: 123, id: 'legacy-mention' });
    expect(localStorage.getItem('mentions_last_viewed_at')).toBeNull();
    expect(localStorage.getItem('mentions_last_viewed_id')).toBeNull();

    expect(initializeMentionLastViewed(ACCOUNT_B, 999))
      .toEqual({ at: 999, id: '' });
    expect(readMentionLastViewed(ACCOUNT_A)).toEqual({ at: 123, id: 'legacy-mention' });
    expect(readMentionLastViewed(ACCOUNT_B)).toEqual({ at: 999, id: '' });
  });
});
