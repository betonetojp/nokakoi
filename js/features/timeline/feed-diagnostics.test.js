import { describe, expect, it } from 'vitest';
import { buildFeedDiagnostics, formatFeedDiagnostics } from './feed-diagnostics.js';

function makeState() {
  return {
    feeds: {
      home: {
        list: [
          { id: 'a', kind: 1, created_at: 5000 },
          { id: 'b', kind: 1, created_at: 3000 },
          { id: 'c', kind: 7, created_at: 4000 },
          { id: 'd', kind: 9735, created_at: 1000 }
        ],
        map: new Map([['a', 1], ['b', 1], ['c', 1], ['d', 1]]),
        lastSeen: 5000,
        follows: ['p1', 'p2', 'p3'],
        perFilterUntil: [1000, null, 3000],
        paginationUntil: undefined
      },
      global: {
        list: [],
        map: new Map(),
        lastSeen: 0,
        mergedPaginationUntil: 2000
      }
    }
  };
}

describe('buildFeedDiagnostics', () => {
  it('summarizes count, kind breakdown, time range and cursors per feed', () => {
    const diag = buildFeedDiagnostics(makeState());
    const home = diag.feeds.home;
    expect(home.count).toBe(4);
    expect(home.mapSize).toBe(4);
    expect(home.kindBreakdown).toEqual({ 1: 2, 7: 1, 9735: 1 });
    expect(home.newestAt).toBe(5000);
    expect(home.oldestAt).toBe(1000);
    expect(home.spanSec).toBe(4000);
    expect(home.newestAtIso).toBe(new Date(5000 * 1000).toISOString());
    expect(home.lastSeen).toBe(5000);
    expect(home.followsCount).toBe(3);
    expect(home.perFilterUntil[0]).toEqual({ until: 1000, untilIso: new Date(1000 * 1000).toISOString() });
    expect(home.perFilterUntil[1]).toBeNull();
    expect(home.perFilterUntil[2].until).toBe(3000);
  });

  it('handles an empty feed and merged pagination cursor', () => {
    const diag = buildFeedDiagnostics(makeState());
    const global = diag.feeds.global;
    expect(global.count).toBe(0);
    expect(global.newestAt).toBeNull();
    expect(global.oldestAt).toBeNull();
    expect(global.spanSec).toBeNull();
    expect(global.mergedPaginationUntil).toBe(2000);
    expect(global.followsCount).toBeNull();
  });

  it('does not throw on missing or broken state', () => {
    expect(buildFeedDiagnostics(null).feeds).toEqual({});
    expect(buildFeedDiagnostics({}).feeds).toEqual({});
    expect(buildFeedDiagnostics({ feeds: { home: null } }).feeds.home.count).toBe(0);
  });
});

describe('formatFeedDiagnostics', () => {
  it('renders labeled blocks per feed with count, range and cursor', () => {
    const text = formatFeedDiagnostics(buildFeedDiagnostics(makeState()));
    expect(text).toContain('■ home（フォロー 3人）');
    expect(text).toContain('保持件数: 4件');
    expect(text).toContain('kind 1×2');
    expect(text).toContain('保持範囲:');
    expect(text).toContain('次回カーソル:');
    expect(text).toContain('■ global');
    expect(text).toContain('保持件数: 0件');
  });
});
