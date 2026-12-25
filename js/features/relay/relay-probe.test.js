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
  it('EOSE が返れば true で、接続を閉じる', async () => {
    reset();
    const p = probeRelay('wss://relay.example/', { WebSocketImpl: FakeWebSocket });
    const ws = FakeWebSocket.instances[0];
    ws.open();
    const req = JSON.parse(ws.sent[0]);
    expect(req[0]).toBe('REQ');
    ws.message(['EOSE', req[1]]);
    await expect(p).resolves.toBe(true);
    expect(ws.closed).toBe(true);
  });

  it('AUTH チャレンジでも応答ありとみなす', async () => {
    reset();
    const p = probeRelay('wss://relay.example/', { WebSocketImpl: FakeWebSocket });
    const ws = FakeWebSocket.instances[0];
    ws.open();
    ws.message(['AUTH', 'challenge']);
    await expect(p).resolves.toBe(true);
    expect(ws.closed).toBe(true);
  });

  it('エラー・タイムアウト・不正URLは false', async () => {
    reset();
    const p1 = probeRelay('wss://relay.example/', { WebSocketImpl: FakeWebSocket });
    FakeWebSocket.instances[0].fail();
    await expect(p1).resolves.toBe(false);

    vi.useFakeTimers();
    try {
      const p2 = probeRelay('wss://relay.example/', { WebSocketImpl: FakeWebSocket, timeoutMs: 1000 });
      vi.advanceTimersByTime(1000);
      await expect(p2).resolves.toBe(false);
      expect(FakeWebSocket.instances[1].closed).toBe(true);
    } finally {
      vi.useRealTimers();
    }

    await expect(probeRelay('https://example.com/', { WebSocketImpl: FakeWebSocket })).resolves.toBe(false);
    await expect(probeRelay('', { WebSocketImpl: FakeWebSocket })).resolves.toBe(false);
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
    // 1件目を成功させる
    const first = FakeWebSocket.instances[0];
    first.open();
    first.message(['EOSE', JSON.parse(first.sent[0])[1]]);
    await Promise.resolve();
    await Promise.resolve();
    expect(FakeWebSocket.instances).toHaveLength(3);
    // 残りを全部エラーにする
    for (let i = 1; i < 5; i++) {
      const ws = FakeWebSocket.instances[i];
      if (ws) ws.fail();
      await Promise.resolve();
      await Promise.resolve();
    }
    await expect(promise).resolves.toEqual([true, false, false, false, false]);
    expect(updates.filter(([, s]) => s === 'checking')).toHaveLength(5);
    expect(updates).toContainEqual([0, 'ok']);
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
    await expect(promise).resolves.toEqual([false, false, false, false]);
    expect(FakeWebSocket.instances).toHaveLength(2);
    expect(updates.filter(([, s]) => s === 'ok' || s === 'ng')).toHaveLength(0);
  });
});
