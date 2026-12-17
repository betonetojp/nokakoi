// 通知の既読位置を kind:30078（NIP-78 アプリ専用データ）で端末間同期する。
// d タグは "nokakoi/notifications" で、設定同期（nokakoi/settings）とは独立。
// 中身は秘密情報を含まない既読位置だけなので平文で公開する。
//
// 方針（nokakoi の軽さの思想に合わせる）:
// - 読むのは起動・フィード再構築時に oneshot で1回だけ（購読は増やさない、5分間は再取得しない）
// - 書くのは「通知タブを開いて既読化した時」だけ。短時間の連続更新はデバウンスして最新値だけ送る
// - 競合は単純に「last_viewed_at が新しい方を採用」。リモート由来の値では再公開しない
// - 閲覧専用アカウントでは公開しない

import {
  readMentionLastViewed,
  writeMentionLastViewed,
  normalizeMentionAccountPubkey,
} from '../../utils/mention-last-viewed.js';
import { isReadOnlyAccount } from '../../core/account-manager.js';

export const NOTIFICATION_SYNC_KIND = 30078;
export const NOTIFICATION_SYNC_D_TAG = 'nokakoi/notifications';

const FETCH_THROTTLE_MS = 5 * 60 * 1000;
const PUBLISH_DEBOUNCE_MS = 1500;

const _lastFetchAtByPubkey = new Map();
const _knownRemoteByPubkey = new Map();
const _lastPublishedByPubkey = new Map();
const _publishTimersByPubkey = new Map();
const _pendingPublishByPubkey = new Map();

export function parseMentionLastViewedContent(content) {
  if (typeof content !== 'string' || !content) return null;
  try {
    const parsed = JSON.parse(content);
    if (!parsed || typeof parsed !== 'object') return null;
    const at = Number(parsed.last_viewed_at ?? parsed.at);
    if (!Number.isFinite(at) || at <= 0) return null;
    const id = typeof (parsed.last_viewed_id ?? parsed.id) === 'string'
      ? (parsed.last_viewed_id ?? parsed.id)
      : '';
    return { at: Math.floor(at), id };
  } catch (_e) {
    return null;
  }
}

export function buildMentionLastViewedContent({ at, id = '' }) {
  return JSON.stringify({ last_viewed_at: at, last_viewed_id: id || '' });
}

export function isNotificationSyncEvent(ev) {
  if (!ev || ev.kind !== NOTIFICATION_SYNC_KIND || !Array.isArray(ev.tags)) return false;
  return ev.tags.some(tag => Array.isArray(tag) && tag[0] === 'd' && tag[1] === NOTIFICATION_SYNC_D_TAG);
}

/** 新しい方を採用するマージ。同点ではローカル優先（id が空ならリモートで補完）。 */
export function mergeMentionLastViewed(local, remote) {
  const l = local && Number.isFinite(local.at) ? local : { at: 0, id: '' };
  if (!remote || !Number.isFinite(remote.at)) return { at: l.at, id: l.id || '' };
  if (remote.at > l.at) return { at: remote.at, id: remote.id || '' };
  if (remote.at === l.at && !l.id && remote.id) return { at: l.at, id: remote.id };
  return { at: l.at, id: l.id || '' };
}

/**
 * リレー上の既読位置を取得してローカルへマージする。
 * ローカルが前進したら true を返す。失敗・該当なしは false。
 */
export async function syncMentionLastViewedFromRelay(state, pubkey = localStorage.getItem('pubkey')) {
  const normalized = normalizeMentionAccountPubkey(pubkey);
  if (!state || !state.pool || !normalized) return false;

  const now = Date.now();
  const lastFetchAt = _lastFetchAtByPubkey.get(normalized) || 0;
  if (now - lastFetchAt < FETCH_THROTTLE_MS) return false;
  _lastFetchAtByPubkey.set(normalized, now);

  try {
    const { fetchLatestEvent } = await import('../../core/replaceable-event.js');
    const ev = await fetchLatestEvent(state, NOTIFICATION_SYNC_KIND, normalized, {
      dTag: NOTIFICATION_SYNC_D_TAG,
      timeout: 4000,
    });
    if (!isNotificationSyncEvent(ev)) return false;
    const remote = parseMentionLastViewedContent(ev.content);
    if (!remote) return false;
    _knownRemoteByPubkey.set(normalized, remote);

    const local = readMentionLastViewed(normalized);
    const merged = mergeMentionLastViewed(local, remote);
    if (merged.at > local.at || (merged.at === local.at && merged.id !== (local.id || ''))) {
      writeMentionLastViewed(merged, normalized);
      return true;
    }
    return false;
  } catch (e) {
    console.warn('[NotificationSync] 既読位置の取得に失敗', e);
    return false;
  }
}

/**
 * 公開してよい既読位置を決める。呼び出し側が古い値（履歴バッチの
 * 処理順などで後退した値）を渡しても、ローカルの現在位置より
 * 古い値をリレーへ公開しない。ローカル書き込み側の後退ガードと
 * 同じ規則を公開側にも置く。
 */
export function resolveMentionPublishValue(local, value) {
  const merged = mergeMentionLastViewed(local, value);
  return merged.at > 0 ? merged : null;
}

async function publishMentionLastViewedNow(state, normalized, value) {
  try {
    if (!state || isReadOnlyAccount(state)) return false;
    const effective = resolveMentionPublishValue(readMentionLastViewed(normalized), value);
    if (!effective) return false;
    const knownRemote = _knownRemoteByPubkey.get(normalized);
    if (knownRemote && effective.at <= knownRemote.at) return false;
    const lastPublished = _lastPublishedByPubkey.get(normalized);
    if (lastPublished && effective.at <= lastPublished.at) return false;
    // デバウンス中にアカウントが切り替わっていたら送らない
    if (normalizeMentionAccountPubkey(state.pubkey || localStorage.getItem('pubkey')) !== normalized) return false;

    const { publishReplaceableEvent } = await import('../../core/replaceable-event.js');
    const draft = {
      kind: NOTIFICATION_SYNC_KIND,
      created_at: Math.floor(Date.now() / 1000),
      tags: [['d', NOTIFICATION_SYNC_D_TAG]],
      content: buildMentionLastViewedContent(effective),
      pubkey: normalized,
    };
    const res = await publishReplaceableEvent(state, draft);
    if (res && res.ok) {
      _lastPublishedByPubkey.set(normalized, effective);
      _knownRemoteByPubkey.set(normalized, effective);
      return true;
    }
    return false;
  } catch (e) {
    console.warn('[NotificationSync] 既読位置の公開に失敗', e);
    return false;
  }
}

/** 既読位置の公開をデバウンスして予約する（最新値だけが送られる）。 */
export function scheduleMentionLastViewedPublish(state, value, pubkey = localStorage.getItem('pubkey')) {
  const normalized = normalizeMentionAccountPubkey(pubkey);
  if (!state || !normalized || !value || !Number.isFinite(value.at) || value.at <= 0) return;
  const snapshot = { at: value.at, id: value.id || '' };

  // デバウンス中に古い値が後から予約されても、新しい保留値を捨てない
  const pending = _pendingPublishByPubkey.get(normalized);
  _pendingPublishByPubkey.set(
    normalized,
    pending ? mergeMentionLastViewed(pending, snapshot) : snapshot
  );

  const existing = _publishTimersByPubkey.get(normalized);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    _publishTimersByPubkey.delete(normalized);
    const toPublish = _pendingPublishByPubkey.get(normalized);
    _pendingPublishByPubkey.delete(normalized);
    if (toPublish) publishMentionLastViewedNow(state, normalized, toPublish);
  }, PUBLISH_DEBOUNCE_MS);
  _publishTimersByPubkey.set(normalized, timer);
}

/**
 * 既読化の記録と同期予約をまとめた入口。
 * 呼び出し側は writeMentionLastViewed の代わりにこちらを使う。
 */
export function markMentionLastViewedSynced(state, value, pubkey = localStorage.getItem('pubkey')) {
  const normalized = normalizeMentionAccountPubkey(pubkey);
  if (!normalized || !value) return false;
  const written = writeMentionLastViewed(value, normalized);
  if (written && state) scheduleMentionLastViewedPublish(state, value, normalized);
  return written;
}
