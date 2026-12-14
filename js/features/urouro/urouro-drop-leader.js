// 同じブラウザで複数窓を開いたとき、ドロップの抽選・拾いを1窓だけに絞るためのリーダー選出。
// 窓ごとにドロップ抽選が独立していると、窓の数だけ拾う機会が増えてしまうため、
// 「ドロップ担当」の窓を1つだけ決め、他の窓では出現・拾い・寿命を止める（表示もしない）。
// 端末をまたぐ場合（PC+スマホ）はこの仕組みでは絞れない（別途の検討事項）。
//
// 選出は Web Locks API を第一候補にし、使えない環境では localStorage のリース
// （有効期限つきの占有記録＋ハートビート）で代用する。どちらも使えない環境では
// 常にリーダーとして振る舞い、従来どおりの動作に戻る。

const LOCK_NAME = 'nokakoi-urouro-drop-leader';
const LEASE_KEY = 'urouro-drop-leader-lease';
const LEASE_TTL_MS = 6_000;
const LEASE_HEARTBEAT_MS = 2_000;

function defaultLocks() {
  try {
    return (typeof navigator !== 'undefined' && navigator.locks) ? navigator.locks : null;
  } catch (_e) {
    return null;
  }
}

function defaultStorage() {
  try {
    return (typeof localStorage !== 'undefined') ? localStorage : null;
  } catch (_e) {
    return null;
  }
}

export class DropLeader {
  /**
   * @param {object} [options]
   * @param {(isLeader: boolean) => void} [options.onChange]
   * @param {object|null} [options.locks] Web Locks 互換オブジェクト（テスト用に差し替え可）
   * @param {object|null} [options.storage] localStorage 互換オブジェクト
   * @param {() => number} [options.now]
   * @param {Function} [options.setIntervalFn]
   * @param {Function} [options.clearIntervalFn]
   * @param {() => string} [options.makeId]
   */
  constructor(options = {}) {
    this._onChange = typeof options.onChange === 'function' ? options.onChange : () => {};
    this._locks = options.locks !== undefined ? options.locks : defaultLocks();
    this._storage = options.storage !== undefined ? options.storage : defaultStorage();
    this._now = typeof options.now === 'function' ? options.now : () => Date.now();
    this._setInterval = options.setIntervalFn || ((fn, ms) => setInterval(fn, ms));
    this._clearInterval = options.clearIntervalFn || ((id) => clearInterval(id));
    this._id = (typeof options.makeId === 'function' ? options.makeId() : null)
      || `w${Math.random().toString(36).slice(2, 10)}`;
    this._started = false;
    this._isLeader = false;
    this._releaseLock = null;
    this._lockAbort = null;
    this._heartbeatTimer = null;
  }

  get isLeader() {
    return this._isLeader;
  }

  _setLeader(value) {
    const next = !!value;
    if (next === this._isLeader) return;
    this._isLeader = next;
    try { this._onChange(next); } catch (_e) { }
  }

  start() {
    if (this._started) return;
    this._started = true;
    if (this._locks && typeof this._locks.request === 'function') {
      this._startWithLocks();
    } else if (this._storage) {
      this._startWithLease();
    } else {
      // 絞る手段がない環境では従来どおり全窓で有効にする
      this._setLeader(true);
    }
  }

  stop() {
    if (!this._started) return;
    this._started = false;
    if (this._lockAbort) {
      try { this._lockAbort.abort(); } catch (_e) { }
      this._lockAbort = null;
    }
    if (this._releaseLock) {
      const release = this._releaseLock;
      this._releaseLock = null;
      try { release(); } catch (_e) { }
    }
    if (this._heartbeatTimer != null) {
      this._clearInterval(this._heartbeatTimer);
      this._heartbeatTimer = null;
    }
    if (this._storage && this._isLeader) {
      // 自分のリースだけ消して、次の窓がすぐ引き継げるようにする
      try {
        const raw = this._storage.getItem(LEASE_KEY);
        const lease = raw ? JSON.parse(raw) : null;
        if (lease && lease.id === this._id) this._storage.removeItem(LEASE_KEY);
      } catch (_e) { }
    }
    this._setLeader(false);
  }

  _startWithLocks() {
    const holdUntilReleased = () => new Promise((resolve) => {
      this._releaseLock = resolve;
    });
    const onAcquired = async (lock) => {
      if (!this._started) return;
      if (!lock) {
        // ifAvailable で取れなかった: 他窓が担当中。空いたら引き継げるよう待機列に入る
        this._setLeader(false);
        this._queueLockRequest(holdUntilReleased);
        return;
      }
      this._setLeader(true);
      await holdUntilReleased();
      this._releaseLock = null;
    };
    try {
      const p = this._locks.request(LOCK_NAME, { mode: 'exclusive', ifAvailable: true }, onAcquired);
      if (p && typeof p.catch === 'function') p.catch(() => { if (this._started) this._fallbackToLease(); });
    } catch (_e) {
      this._fallbackToLease();
    }
  }

  _queueLockRequest(holdUntilReleased) {
    if (!this._started) return;
    const abort = (typeof AbortController !== 'undefined') ? new AbortController() : null;
    this._lockAbort = abort;
    const opts = { mode: 'exclusive' };
    if (abort) opts.signal = abort.signal;
    try {
      const p = this._locks.request(LOCK_NAME, opts, async () => {
        if (!this._started) return;
        this._lockAbort = null;
        this._setLeader(true);
        await holdUntilReleased();
        this._releaseLock = null;
      });
      if (p && typeof p.catch === 'function') p.catch(() => { /* abort 時は静かに終わる */ });
    } catch (_e) { }
  }

  _fallbackToLease() {
    this._locks = null;
    if (!this._started) return;
    if (this._storage) this._startWithLease();
    else this._setLeader(true);
  }

  _readLease() {
    try {
      const raw = this._storage.getItem(LEASE_KEY);
      if (!raw) return null;
      const lease = JSON.parse(raw);
      if (!lease || typeof lease.id !== 'string' || !Number.isFinite(lease.expiresAt)) return null;
      return lease;
    } catch (_e) {
      return null;
    }
  }

  _claimLease() {
    const now = this._now();
    const lease = this._readLease();
    if (lease && lease.id !== this._id && lease.expiresAt > now) {
      this._setLeader(false);
      return;
    }
    try {
      this._storage.setItem(LEASE_KEY, JSON.stringify({ id: this._id, expiresAt: now + LEASE_TTL_MS }));
    } catch (_e) {
      this._setLeader(true);
      return;
    }
    // 書いた直後に読み直し、同時書き込みで負けていたら譲る
    const after = this._readLease();
    this._setLeader(!!after && after.id === this._id);
  }

  _startWithLease() {
    this._claimLease();
    this._heartbeatTimer = this._setInterval(() => {
      if (!this._started) return;
      this._claimLease();
    }, LEASE_HEARTBEAT_MS);
  }
}
