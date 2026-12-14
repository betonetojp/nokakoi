import { describe, expect, it } from 'vitest';
import { DropLeader } from './urouro-drop-leader.js';

function makeFakeLocks() {
  let holder = null;
  const queue = [];
  const grant = (entry) => {
    holder = entry;
    entry.granted = true;
    entry.callback({ name: 'lock' }).then(() => {
      if (holder === entry) holder = null;
      const next = queue.shift();
      if (next) grant(next);
    });
  };
  return {
    request(name, options, callback) {
      return new Promise((resolve, reject) => {
        const entry = { callback, granted: false };
        const done = () => resolve();
        const wrapped = async (lock) => { await callback(lock); done(); };
        entry.callback = wrapped;
        if (options && options.signal) {
          options.signal.addEventListener('abort', () => {
            const idx = queue.indexOf(entry);
            if (idx >= 0) queue.splice(idx, 1);
            reject(new Error('aborted'));
          });
        }
        if (!holder) {
          grant(entry);
        } else if (options && options.ifAvailable) {
          wrapped(null);
        } else {
          queue.push(entry);
        }
      });
    }
  };
}

function makeFakeStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); }
  };
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('DropLeader (Web Locks)', () => {
  it('grants leadership to the first window and queues the second', async () => {
    const locks = makeFakeLocks();
    const a = new DropLeader({ locks, storage: null, makeId: () => 'a' });
    const b = new DropLeader({ locks, storage: null, makeId: () => 'b' });
    a.start();
    await tick();
    expect(a.isLeader).toBe(true);
    b.start();
    await tick();
    expect(b.isLeader).toBe(false);
    a.stop();
    await tick();
    await tick();
    expect(b.isLeader).toBe(true);
    b.stop();
  });

  it('a stopped window does not take leadership back', async () => {
    const locks = makeFakeLocks();
    const a = new DropLeader({ locks, storage: null, makeId: () => 'a' });
    const b = new DropLeader({ locks, storage: null, makeId: () => 'b' });
    a.start();
    b.start();
    await tick();
    b.stop();
    a.stop();
    await tick();
    await tick();
    expect(b.isLeader).toBe(false);
  });
});

describe('DropLeader (storage lease fallback)', () => {
  it('only one window holds the lease, and expiry lets another take over', () => {
    const storage = makeFakeStorage();
    let now = 1_000_000;
    const timers = [];
    const opts = (id) => ({
      locks: null,
      storage,
      now: () => now,
      makeId: () => id,
      setIntervalFn: (fn) => { timers.push(fn); return timers.length; },
      clearIntervalFn: () => {}
    });
    const a = new DropLeader(opts('a'));
    const b = new DropLeader(opts('b'));
    a.start();
    b.start();
    expect(a.isLeader).toBe(true);
    expect(b.isLeader).toBe(false);
    // a が止まってリースを消すと b が引き継げる
    a.stop();
    for (const fn of timers) fn();
    expect(b.isLeader).toBe(true);
    // b のハートビートが止まって期限が切れても、再開した a が引き継げる
    b.stop();
    now += 10_000;
    a.start();
    expect(a.isLeader).toBe(true);
    a.stop();
  });

  it('falls back to always-leader when neither locks nor storage exist', () => {
    const a = new DropLeader({ locks: null, storage: null, makeId: () => 'a' });
    a.start();
    expect(a.isLeader).toBe(true);
    a.stop();
    expect(a.isLeader).toBe(false);
  });
});
