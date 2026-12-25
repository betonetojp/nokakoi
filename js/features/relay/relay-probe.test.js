import { describe, it, expect, vi } from 'vitest';
import { probeRelay, probeRelays } from './relay-probe.js';

class FakeWebSocket {
  static instances = [];
  constructor(url) {
    this.url = url;
    this.readyState = 0;
    this.sent = [];
    this.closed = false;
    FakeWebSocket.instances.push(this);
  }
  send(data) { this.sent.push(data); }
  close() {
    this.closed = true;
    this.readyState = 3;
    if (this.onclose) this.onclose();
  }
  open() {
    this.readyState = 1;
    if (this.onopen) this.onopen();
  }
  message(data) {
    if (this.onmessage) this.onmessage({ data: typeof data === 'string' ? data : JSON.stringify(data) });
  }
  fail() {
    if (this.onerror) this.onerror(new Error('boom'));
  }
}

function reset() {
  FakeWebSocket.instances = [];
}

describe('probeRelay', () => {
  it('EOSE / EVENT が返れば ok で、接続を閉じる', async () => {
    reset();
    const p = probeRelay('wss://relay.example/', { WebSocketImpl: FakeWebSocket });
    const ws = FakeWebSocket.instances[0];
    ws.open();
    const req = JSON.parse(ws.sent[0]);
    expect(req[0]).toBe('REQ');
    ws.message(['EOSE', req[1]]);
    await expect(p).resolves.toBe('ok');
    expect(ws.closed).toBe(true);

    const p2 = probeRelay('wss://relay2.example/', { WebSocketImpl: FakeWebSocket });
    const ws2 = FakeWebSocket.instances[1];
    ws2.open();
    const req2 = JSON.parse(ws2.sent[0]);
    ws2.message(['EVENT', req2[1], {}]);
    await expect(p2).resolves.toBe('ok');
    expect(ws2.closed).toBe(true);
  });

  it('AUTH / CLOSED（subId一致）は restricted とみなす', async () => {
    reset();
    const p1 = probeRelay('wss://auth.example/', { WebSocketImpl: FakeWebSocket });
    const ws1 = FakeWebSocket.instances[0];
    ws1.open();
    ws1.message(['AUTH', 'challenge']);
    await expect(p1).resolves.toBe('restricted');
    expect(ws1.closed).toBe(true);

    const p2 = probeRelay('wss://closed.example/', { WebSocketImpl: FakeWebSocket });
    const ws2 = FakeWebSocket.instances[1];
    ws2.open();
    const req2 = JSON.parse(ws2.sent[0]);
    // 別 subId の CLOSED は無視する
    ws2.message(['CLOSED', 'other-sub', 'auth-required: login']);
    expect(ws2.closed).toBe(false);
    ws2.message(['CLOSED', req2[1], 'auth-required: login']);
    await expect(p2).resolves.toBe('restricted');
    expect(ws2.closed).toBe(true);
  });

  it('エラー・タイムアウト・不正URLは ng', async () => {
    reset();
    const p1 = probeRelay('wss://relay.example/', { WebSocketImpl: FakeWebSocket });
    FakeWebSocket.instances[0].fail();
    await expect(p1).resolves.toBe('ng');

    vi.useFakeTimers();
    try {
      const p2 = probeRelay('wss://relay.example/', { WebSocketImpl: FakeWebSocket, timeoutMs: 1000 });
      vi.advanceTimersByTime(1000);
      await expect(p2).resolves.toBe('ng');
      expect(FakeWebSocket.instances[1].closed).toBe(true);
    } finally {
      vi.useRealTimers();
    }

    await expect(probeRelay('https://example.com/', { WebSocketImpl: FakeWebSocket })).resolves.toBe('ng');
    await expect(probeRelay('', { WebSocketImpl: FakeWebSocket })).resolves.toBe('ng');
  });
});

describe('probeRelays', () => {
  it('並行数を制限し、状態を順に通知する', async () => {
    reset();
    const updates = [];
    const urls = Array.from({ length: 5 }, (_, i) => `wss://r${i}.example/`);
    const { promise } = probeRelays(urls, {
      concurrency: 2,
      WebSocketImpl: FakeWebSocket,
      onUpdate: (index, status) => updates.push([index, status])
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    // 1件目を ok にする
    const first = FakeWebSocket.instances[0];
    first.open();
    first.message(['EOSE', JSON.parse(first.sent[0])[1]]);
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeWebSocket.instances).toHaveLength(3);
    // 2件目を restricted にする
    const second = FakeWebSocket.instances[1];
    second.open();
    second.message(['CLOSED', JSON.parse(second.sent[0])[1], 'restricted: paid']);
    await Promise.resolve();
    await Promise.resolve();
    // 残りを全部エラーにする
    for (let i = 2; i < 5; i++) {
      const ws = FakeWebSocket.instances[i];
      if (ws) ws.fail();
      await Promise.resolve();
      await Promise.resolve();
    }
    await expect(promise).resolves.toEqual(['ok', 'restricted', 'ng', 'ng', 'ng']);
    expect(updates.filter(([, s]) => s === 'checking')).toHaveLength(5);
    expect(updates).toContainEqual([0, 'ok']);
    expect(updates).toContainEqual([1, 'restricted']);
  });

  it('cancel で進行中の接続を閉じ、残りを開始しない', async () => {
    reset();
    const updates = [];
    const urls = Array.from({ length: 4 }, (_, i) => `wss://r${i}.example/`);
    const { promise, cancel } = probeRelays(urls, {
      concurrency: 2,
      WebSocketImpl: FakeWebSocket,
      onUpdate: (index, status) => updates.push([index, status])
    });
    expect(FakeWebSocket.instances).toHaveLength(2);
    cancel();
    expect(FakeWebSocket.instances.every((ws) => ws.closed)).toBe(true);
    await expect(promise).resolves.toEqual(['ng', 'ng', 'ng', 'ng']);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(updates.filter(([, s]) => s === 'ok' || s === 'restricted' || s === 'ng')).toHaveLength(0);
  });
});
