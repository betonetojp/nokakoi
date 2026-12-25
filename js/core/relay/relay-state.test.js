import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RESUME_RESTART_MS } from '../../config/constants.js';

const mocks = vi.hoisted(() => ({
  getAllRelayUrls: vi.fn(() => ['wss://relay1.example', 'wss://relay2.example']),
  getRelayFromPool: vi.fn(),
  sanitizeRelayActiveCounts: vi.fn(),
  processSubscribeQueue: vi.fn()
}));

vi.mock('./relay-helpers.js', () => ({
  getAllRelayUrls: mocks.getAllRelayUrls
}));

vi.mock('./relay-connection.js', () => ({
  getRelayFromPool: mocks.getRelayFromPool
}));

vi.mock('./relay-subscription.js', () => ({
  sanitizeRelayActiveCounts: mocks.sanitizeRelayActiveCounts,
  processSubscribeQueue: mocks.processSubscribeQueue
}));

import {
  relayStates,
  updateRelayState,
  reconnectSingleRelay,
  scheduleReconnect,
  setupVisibilityHandler,
  removeVisibilityHandler,
  getRelayStateEntry,
  observePoolRelay,
  attachPoolRelayObservers,
  isRelayRestricted,
  isRestrictionClosedReason
} from './relay-state.js';

describe('relay-state', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    relayStates.clear();
    globalThis.WebSocket = { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 };
  });

  describe('reconnectSingleRelay', () => {
    it('calls pool.ensureRelay and updates relayState on success', async () => {
      const state = {
        pool: {
          ensureRelay: vi.fn().mockResolvedValue({
            ws: { readyState: WebSocket.OPEN }
          })
        }
      };

      const result = await reconnectSingleRelay(state, 'wss://relay1.example');
      expect(result).toBe(true);
      expect(state.pool.ensureRelay).toHaveBeenCalledWith('wss://relay1.example');
      expect(relayStates.get('wss://relay1.example')?.connected).toBe(true);
    });

    it('handles ensureRelay error gracefully without throwing', async () => {
      const state = {
        pool: {
          ensureRelay: vi.fn().mockRejectedValue(new Error('Connection failed'))
        }
      };

      const result = await reconnectSingleRelay(state, 'wss://relay1.example');
      expect(result).toBe(false);
      expect(relayStates.get('wss://relay1.example')?.connected).toBe(false);
    });
  });

  describe('scheduleReconnect', () => {
    it('attempts single relay reconnect instead of calling restartFeeds', async () => {
      const state = {
        pool: {
          ensureRelay: vi.fn().mockResolvedValue({
            ws: { readyState: WebSocket.OPEN }
          })
        }
      };
      const restartFeedsCallback = vi.fn();
      updateRelayState('wss://relay1.example', false);

      scheduleReconnect(state, 'wss://relay1.example', restartFeedsCallback);

      // タイマーを進める
      await vi.runOnlyPendingTimersAsync();

      expect(state.pool.ensureRelay).toHaveBeenCalledWith('wss://relay1.example');
      expect(restartFeedsCallback).not.toHaveBeenCalled();
    });
  });

  describe('setupVisibilityHandler', () => {
    it('does NOT trigger restartFeeds on short background duration (< 5 mins) even if a relay was disconnected', async () => {
      let visibilityListener = null;
      let hiddenValue = false;
      const documentMock = {
        get hidden() { return hiddenValue; },
        addEventListener: vi.fn((event, handler) => {
          if (event === 'visibilitychange') visibilityListener = handler;
        }),
        removeEventListener: vi.fn()
      };
      vi.stubGlobal('document', documentMock);

      const state = {
        relays: ['wss://relay1.example', 'wss://relay2.example'],
        pool: {
          relays: new Map(),
          ensureRelay: vi.fn().mockResolvedValue({
            ws: { readyState: WebSocket.OPEN }
          })
        }
      };

      // relay1 は切断中、relay2 は接続中
      mocks.getRelayFromPool.mockImplementation((pool, url) => {
        if (url === 'wss://relay1.example') return { ws: { readyState: WebSocket.CLOSED } };
        return { ws: { readyState: WebSocket.OPEN } };
      });

      const restartFeedsCallback = vi.fn();
      setupVisibilityHandler(state, restartFeedsCallback);

      // タブがバックグラウンドに回る
      hiddenValue = true;
      visibilityListener();

      // 10秒経過
      vi.advanceTimersByTime(10000);

      // タブがフォアグラウンドに復帰する
      hiddenValue = false;
      visibilityListener();

      // 短時間なのでフィード再起動は呼ばれず、切断リレーの単体再接続が試行される
      await vi.advanceTimersByTimeAsync(1000);

      expect(restartFeedsCallback).not.toHaveBeenCalled();
      expect(state.pool.ensureRelay).toHaveBeenCalledWith('wss://relay1.example');

      removeVisibilityHandler(state);
      vi.unstubAllGlobals();
    });

    it('triggers restartFeeds on long background duration (>= RESUME_RESTART_MS)', async () => {
      let visibilityListener = null;
      let hiddenValue = false;
      const documentMock = {
        get hidden() { return hiddenValue; },
        addEventListener: vi.fn((event, handler) => {
          if (event === 'visibilitychange') visibilityListener = handler;
        }),
        removeEventListener: vi.fn()
      };
      vi.stubGlobal('document', documentMock);

      const state = {
        relays: ['wss://relay1.example'],
        pool: {
          relays: new Map(),
          ensureRelay: vi.fn()
        }
      };

      mocks.getRelayFromPool.mockReturnValue({ ws: { readyState: WebSocket.OPEN } });

      const restartFeedsCallback = vi.fn();
      setupVisibilityHandler(state, restartFeedsCallback);

      // タブがバックグラウンドに回る
      hiddenValue = true;
      visibilityListener();

      // 30秒（RESUME_RESTART_MS）以上経過
      vi.advanceTimersByTime(RESUME_RESTART_MS + 1000);

      // タブがフォアグラウンドに復帰する
      hiddenValue = false;
      visibilityListener();

      // 500ms 後に restartFeeds が発火する
      await vi.advanceTimersByTimeAsync(600);

      expect(restartFeedsCallback).toHaveBeenCalledWith(false);

      removeVisibilityHandler(state);
      vi.unstubAllGlobals();
    });

    it('triggers restartFeeds on heartbeat gap (timer jump) when app resumes from background suspend', async () => {
      const documentMock = {
        get hidden() { return false; },
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      };
      vi.stubGlobal('document', documentMock);

      const state = {
        relays: ['wss://relay1.example'],
        pool: {
          relays: new Map(),
          ensureRelay: vi.fn()
        }
      };

      mocks.getRelayFromPool.mockReturnValue({ ws: { readyState: WebSocket.OPEN } });

      const restartFeedsCallback = vi.fn();
      setupVisibilityHandler(state, restartFeedsCallback);

      // OSサスペンドにより時計がジャンプした状態をシミュレート
      vi.setSystemTime(Date.now() + RESUME_RESTART_MS + 5000);
      await vi.advanceTimersByTimeAsync(2000);

      // 500ms 後に restartFeeds が発火する
      await vi.advanceTimersByTimeAsync(600);

      expect(restartFeedsCallback).toHaveBeenCalledWith(false);

      removeVisibilityHandler(state);
      vi.unstubAllGlobals();
    });

    it('triggers restartFeeds on pageshow event after long background duration', async () => {
      let pageshowListener = null;
      let pagehideListener = null;
      const windowMock = {
        addEventListener: vi.fn((event, handler) => {
          if (event === 'pageshow') pageshowListener = handler;
          if (event === 'pagehide') pagehideListener = handler;
        }),
        removeEventListener: vi.fn()
      };
      vi.stubGlobal('window', windowMock);
      const documentMock = {
        get hidden() { return false; },
        addEventListener: vi.fn(),
        removeEventListener: vi.fn()
      };
      vi.stubGlobal('document', documentMock);

      const state = {
        relays: ['wss://relay1.example'],
        pool: {
          relays: new Map(),
          ensureRelay: vi.fn()
        }
      };

      mocks.getRelayFromPool.mockReturnValue({ ws: { readyState: WebSocket.OPEN } });

      const restartFeedsCallback = vi.fn();
      setupVisibilityHandler(state, restartFeedsCallback);

      // pagehide で非表示
      if (pagehideListener) pagehideListener();

      // RESUME_RESTART_MS 以上経過
      vi.advanceTimersByTime(RESUME_RESTART_MS + 1000);

      // pageshow で復帰
      if (pageshowListener) pageshowListener();

      // 500ms 後に restartFeeds が発火する
      await vi.advanceTimersByTimeAsync(600);

      expect(restartFeedsCallback).toHaveBeenCalledWith(false);

      removeVisibilityHandler(state);
      vi.unstubAllGlobals();
    });
  });

  describe('relay restriction observers', () => {
    const makeSocket = () => {
      const listeners = new Map();
      return {
        readyState: 1,
        addEventListener: vi.fn((type, fn) => listeners.set(type, fn)),
        emitMessage: (msg) => {
          const fn = listeners.get('message');
          if (fn) fn({ data: typeof msg === 'string' ? msg : JSON.stringify(msg) });
        }
      };
    };

    it('detects restriction reasons in CLOSED frames', () => {
      expect(isRestrictionClosedReason('auth-required: login needed')).toBe(true);
      expect(isRestrictionClosedReason('restricted: members only')).toBe(true);
      expect(isRestrictionClosedReason('payment-required: pay invoice')).toBe(true);
      expect(isRestrictionClosedReason('rate-limited: slow down')).toBe(false);
      expect(isRestrictionClosedReason('')).toBe(false);
    });

    it('marks AUTH restricted until EVENT/EOSE arrives, and keeps CLOSED restricted even after data', () => {
      const url = 'wss://auth-test.example/';
      const ws = makeSocket();
      const relay = { url, ws };

      observePoolRelay(relay, url);
      expect(isRelayRestricted(relay, getRelayStateEntry(url))).toBe(false);

      // AUTH 受信直後は制限扱い（EVENT/EOSE 未受信）
      ws.emitMessage(['AUTH', 'chal-1']);
      expect(isRelayRestricted(relay, getRelayStateEntry(url))).toBe(true);

      // 公開 REQ で EOSE/EVENT が通ったら制限扱いを解除
      ws.emitMessage(['EOSE', 'sub-1']);
      expect(isRelayRestricted(relay, getRelayStateEntry(url))).toBe(false);

      // 制限なしの CLOSED（rate-limited）では restricted にしない
      ws.emitMessage(['CLOSED', 'sub-1', 'rate-limited: slow down']);
      expect(isRelayRestricted(relay, getRelayStateEntry(url))).toBe(false);

      // 認証・制限系 CLOSED はデータ受信後でも restricted
      ws.emitMessage(['CLOSED', 'sub-2', 'auth-required: please auth']);
      expect(isRelayRestricted(relay, getRelayStateEntry(url))).toBe(true);

      // 再接続で新しい WebSocket になったらフラグがリセットされる
      const ws2 = makeSocket();
      const relay2 = { url, ws: ws2 };
      observePoolRelay(relay2, url);
      expect(isRelayRestricted(relay2, getRelayStateEntry(url))).toBe(false);
    });

    it('treats AUTH followed by CLOSED (even with non-matching reason) as restricted when no data arrived', () => {
      const url = 'wss://auth-closed.example';
      const ws = makeSocket();
      const relay = { url, ws };

      observePoolRelay(relay, url);
      ws.emitMessage(['AUTH', 'chal-xyz']);
      ws.emitMessage(['CLOSED', 'sub-1', 'error: denied']);
      expect(getRelayStateEntry(url)?.closedRestricted).toBe(true);
      expect(isRelayRestricted(relay, getRelayStateEntry(url))).toBe(true);
    });

    it('attaches observer on relay.challenge immediately and wraps ensureRelay', async () => {
      const url = 'wss://ensure.example';
      const ws = makeSocket();
      const relay = { url, ws, challenge: 'pre-existing-chal' };
      const pool = {
        ensureRelay: vi.fn().mockResolvedValue(relay)
      };

      attachPoolRelayObservers(pool);
      // 二重ラップされない
      const wrapped = pool.ensureRelay;
      attachPoolRelayObservers(pool);
      expect(pool.ensureRelay).toBe(wrapped);

      await pool.ensureRelay(url);
      expect(ws.addEventListener).toHaveBeenCalledTimes(1);
      expect(isRelayRestricted(relay, getRelayStateEntry(url))).toBe(true);

      // 接続失敗時は制限フラグをクリアする
      pool.ensureRelay = undefined;
      const failPool = {
        ensureRelay: vi.fn().mockRejectedValue(new Error('offline'))
      };
      attachPoolRelayObservers(failPool);
      await expect(failPool.ensureRelay(url)).rejects.toThrow('offline');
      expect(isRelayRestricted(null, getRelayStateEntry(url))).toBe(false);
    });
  });
});
