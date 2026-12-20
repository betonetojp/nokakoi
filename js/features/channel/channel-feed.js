// ============================================================================
// チャンネルタイムライン・通信モジュール (NIP-28 kind:42)
// ============================================================================

import { getReadRelays, getWriteRelays, normalizeRelayUrl } from '../../core/relay.js';
import { cacheEvent } from '../../core/state.js';
import { fetchChannelMetadata, pickChannelRootRelayHints } from './channel.js';
import { getClientAttachInfo, signEventWithMode, reactToEvent, repostEvent, enrichDraftTagsFromContent, notifyPublishedEvent } from '../post/actions.js';
import { setReplyTarget } from '../post/composer.js';
import { recordUrouroChannelReact, UROURO_CHANNEL_ID } from '../urouro/urouro-equipment.js';
import { renderEvent } from '../../ui/renderers/post-renderer.js';
import { getNip19 } from '../../core/nostr-compat.js';
import { awaitAny } from '../../utils/utils.js';

import { EVENTS_FETCH_LIMIT } from '../../config/constants.js';
import { t } from '../../utils/i18n.js';
import { getInfiniteScrollObserver, setupInfiniteScrollObserver } from '../../boot/infinite-scroll.js';
import { getSettingsManager } from '../../core/app-context.js';

let _globalChannelFeedGen = 0;
let _feedSessionSeq = 0;
const _channelSubs = new Map(); // rootId -> sub[]
const _feedSessionByRoot = new Map(); // rootId -> session id
const _channelHistorySubs = new Set(); // active loadMoreHistory sub objects
const _observedLoadMoreBtns = new WeakMap(); // containerEl -> loadMoreBtn
const CHANNEL_FEED_RELAY_CAP = 10;

function beginFeedSession(rootId) {
  const session = ++_feedSessionSeq;
  _feedSessionByRoot.set(rootId, session);
  return session;
}

function feedSessionLive(rootId, session) {
  return _feedSessionByRoot.get(rootId) === session;
}

function relayListKey(url) {
  const normalized = normalizeRelayUrl(url);
  if (!normalized) return '';
  return normalized.replace(/\/+$/, '').toLowerCase();
}

/**
 * 特定チャンネルのメッセージ (kind:42) をサブスクライブしてタイムライン描画
 */
export async function subscribeChannelFeed(rootId, state, containerEl, settingsManager = null, options = {}) {
  if (!rootId || !containerEl) return;

  unsubscribeAllChannelFeeds();
  unobserveLoadMore(containerEl);

  const hasExistingDomEvents = !!(containerEl.querySelector && containerEl.querySelector('.event:not(.feed-bar)'));
  const isResume = options.resume === true
    && containerEl.dataset.channelRootId === rootId
    && hasExistingDomEvents
    && !!(containerEl.__channelEventsMap && containerEl.__channelEventsMap.size > 0);
  const myGen = isResume
    ? (containerEl.__channelFeedGen || ++_globalChannelFeedGen)
    : (containerEl.__channelFeedGen = ++_globalChannelFeedGen);
  containerEl.dataset.channelRootId = rootId;
  const isStale = () => (
    containerEl.dataset.channelRootId !== rootId || containerEl.__channelFeedGen !== myGen
  );

  const eventsMap = (isResume && containerEl.__channelEventsMap) ? containerEl.__channelEventsMap : new Map();
  containerEl.__channelEventsMap = eventsMap;

  if (!isResume) {
    eventsMap.clear();
    containerEl.innerHTML = `<div class="muted p-12 text-center">${t('channel.fetching') || 'メッセージを取得中...'}</div>`;
  }

  // 読み取りリレーへ先に購読し、推奨リレーはメタデータが届いてから足す
  const mainRelays = (state && state.relays) ? getReadRelays(state.relays) : [];
  const targetRelays = [];
  const seenRelayKeys = new Set();
  const session = beginFeedSession(rootId);

  function addRelays(urls) {
    const added = [];
    for (const url of urls || []) {
      const key = relayListKey(url);
      if (!key || seenRelayKeys.has(key)) continue;
      if (targetRelays.length >= CHANNEL_FEED_RELAY_CAP) break;
      seenRelayKeys.add(key);
      targetRelays.push(url);
      added.push(url);
    }
    return added;
  }

  let isLoadingMore = false;
  let noMoreEvents = false;
  // 同秒の既出イベントだけで added=0 になったとき、次は until を 1 秒戻す
  let paginationUntil = null;

  function removeStatusPlaceholder() {
    if (!containerEl) return;
    const placeholders = containerEl.querySelectorAll('.muted.text-center, .text-danger.text-center');
    placeholders.forEach(p => {
      if (!p.classList.contains('load-more-btn')) {
        p.remove();
      }
    });
  }

  function updateLoadMoreButton() {
    if (!containerEl || isStale()) return;
    unobserveLoadMore(containerEl);

    let loadMoreBtn = containerEl.querySelector('.load-more-btn');
    if (noMoreEvents) {
      if (loadMoreBtn) loadMoreBtn.remove();
      return;
    }

    if (!eventsMap.size) return;

    if (!loadMoreBtn) {
      loadMoreBtn = document.createElement('button');
      loadMoreBtn.type = 'button';
      loadMoreBtn.className = 'feed-bar feed-bar-bottom accent-center load-more-btn' + (isLoadingMore ? ' is-loading-auto' : '');
      loadMoreBtn.style.marginTop = '12px';
      loadMoreBtn.style.width = '100%';
      loadMoreBtn.textContent = isLoadingMore ? (t('loading') || '読み込み中...') : (t('feed.load_more') || 'もっと読む');
      loadMoreBtn.onclick = () => {
        if (isLoadingMore) return;
        loadMoreHistory();
      };
      containerEl.appendChild(loadMoreBtn);
    } else {
      loadMoreBtn.className = 'feed-bar feed-bar-bottom accent-center load-more-btn' + (isLoadingMore ? ' is-loading-auto' : '');
      loadMoreBtn.textContent = isLoadingMore ? (t('loading') || '読み込み中...') : (t('feed.load_more') || 'もっと読む');
    }

    try {
      let observer = getInfiniteScrollObserver();
      if (!observer && typeof setupInfiniteScrollObserver === 'function') {
        setupInfiniteScrollObserver();
        observer = getInfiniteScrollObserver();
      }
      if (observer && loadMoreBtn) {
        observer.observe(loadMoreBtn);
        _observedLoadMoreBtns.set(containerEl, loadMoreBtn);
      }
    } catch (_e) {}
  }

  function addEventToDom(ev, isHistory = false) {
    if (!containerEl || isStale() || !ev || !ev.id) return;

    if (containerEl.querySelector(`.event[data-event-id="${ev.id}"]`)) {
      return;
    }

    removeStatusPlaceholder();

    const msgEl = createChannelMessageElement(ev, state, settingsManager);
    if (!msgEl) return;

    const loadMoreBtn = containerEl.querySelector('.load-more-btn');

    if (isHistory) {
      if (loadMoreBtn) {
        containerEl.insertBefore(msgEl, loadMoreBtn);
      } else {
        containerEl.appendChild(msgEl);
      }
    } else {
      const eventEls = Array.from(containerEl.querySelectorAll(':scope > .event:not(.feed-bar)'));
      if (!eventEls.length) {
        if (loadMoreBtn) {
          containerEl.insertBefore(msgEl, loadMoreBtn);
        } else {
          containerEl.appendChild(msgEl);
        }
      } else {
        const evTs = ev.created_at || 0;
        let inserted = false;
        for (const el of eventEls) {
          const curId = el.dataset.eventId;
          const curEv = eventsMap.get(curId);
          if (!curEv) continue;
          const curTs = curEv ? (curEv.created_at || 0) : 0;
          if (evTs >= curTs) {
            containerEl.insertBefore(msgEl, el);
            inserted = true;
            break;
          }
        }
        if (!inserted) {
          if (loadMoreBtn) {
            containerEl.insertBefore(msgEl, loadMoreBtn);
          } else {
            containerEl.appendChild(msgEl);
          }
        }
      }
    }
  }

  async function loadMoreHistory() {
    if (isLoadingMore || noMoreEvents || isStale()) return;
    const sorted = Array.from(eventsMap.values()).sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    if (!sorted.length) return;
    const oldest = sorted[sorted.length - 1];
    // NIP-01 の until は inclusive。通常は画面下端の秒を再度取り、既出 id は追加しない。
    // 直前が同秒の既出だけだった場合は paginationUntil（1 秒戻し）を使う。
    const until = (typeof paginationUntil === 'number')
      ? paginationUntil
      : (oldest.created_at || Math.floor(Date.now() / 1000));
    if (until <= 0) return;

    isLoadingMore = true;
    updateLoadMoreButton();

    try {
      const loadFilter = { kinds: [42], '#e': [rootId], limit: EVENTS_FETCH_LIMIT, until };
      const historyBatch = new Map();
      let scannedCount = 0;
      let minScannedTs = null;
      if (state && state.pool && typeof state.pool.subscribeMany === 'function') {
        let sub = null;
        const closeHistorySub = () => {
          if (!sub) return;
          _channelHistorySubs.delete(sub);
          try {
            if (typeof sub.close === 'function') sub.close();
            else if (typeof sub.unsub === 'function') sub.unsub();
          } catch (_e) {}
        };
        sub = state.pool.subscribeMany(targetRelays, [loadFilter], {
          onevent(ev) {
            if (isStale() || !ev || ev.kind !== 42 || !ev.id) return;
            cacheEvent(state, ev);
            scannedCount += 1;
            const ts = ev.created_at || 0;
            if (minScannedTs == null || ts < minScannedTs) minScannedTs = ts;
            if (!eventsMap.has(ev.id) && !historyBatch.has(ev.id)) {
              historyBatch.set(ev.id, ev);
            }
          },
          oneose() {
            closeHistorySub();
            if (isStale()) {
              historyBatch.clear();
              isLoadingMore = false;
              return;
            }
            const ordered = Array.from(historyBatch.values()).sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
            let added = 0;
            for (const ev of ordered) {
              if (!eventsMap.has(ev.id)) {
                eventsMap.set(ev.id, ev);
                addEventToDom(ev, true);
                added += 1;
              }
            }
            isLoadingMore = false;
            if (added > 0) {
              paginationUntil = null;
            } else if (scannedCount === 0) {
              noMoreEvents = true;
              paginationUntil = null;
            } else if (typeof minScannedTs === 'number' && minScannedTs > 1) {
              // 同秒の既出だけで埋まった。次は境界秒の 1 秒前から続ける。
              paginationUntil = minScannedTs - 1;
            } else {
              noMoreEvents = true;
              paginationUntil = null;
            }
            updateLoadMoreButton();
          },
          eoseTimeout: 4000,
        });
        if (sub) _channelHistorySubs.add(sub);
      } else {
        isLoadingMore = false;
        updateLoadMoreButton();
      }
    } catch (_e) {
      isLoadingMore = false;
      updateLoadMoreButton();
    }
  }

  let liveSubCount = 0;
  let liveEoseCount = 0;
  let metaSettled = false;

  function showEmptyFeed() {
    if (!containerEl || isStale() || eventsMap.size) return;
    containerEl.innerHTML = `<div class="muted p-12 text-center">${t('channel.no_messages') || 'まだメッセージはありません。'}</div>`;
  }

  function noteLiveEose() {
    liveEoseCount += 1;
    if (isStale()) return;
    if (eventsMap.size) {
      updateLoadMoreButton();
      return;
    }
    if (metaSettled && liveEoseCount >= liveSubCount) showEmptyFeed();
  }

  function startLiveSub(relays) {
    if (!relays.length || isStale() || !feedSessionLive(rootId, session)) return;
    if (!state || !state.pool || typeof state.pool.subscribeMany !== 'function') return;
    try {
      const filter = { kinds: [42], '#e': [rootId], limit: EVENTS_FETCH_LIMIT };
      const sub = state.pool.subscribeMany(relays, [filter], {
        onevent(ev) {
          if (isStale() || !feedSessionLive(rootId, session) || !ev || ev.kind !== 42) return;
          cacheEvent(state, ev);
          if (!eventsMap.has(ev.id)) {
            eventsMap.set(ev.id, ev);
            addEventToDom(ev, false);
            if (eventsMap.size >= EVENTS_FETCH_LIMIT) {
              updateLoadMoreButton();
            }
          }
        },
        oneose() {
          noteLiveEose();
        },
        eoseTimeout: 5000,
      });
      if (!sub) return;
      const bucket = _channelSubs.get(rootId) || [];
      bucket.push(sub);
      _channelSubs.set(rootId, bucket);
      liveSubCount += 1;
    } catch (e) {
      console.error('[channel-feed] Subscription failed', e);
      if (!eventsMap.size) {
        containerEl.innerHTML = `<div class="text-danger p-12 text-center">${t('channel.fetch_failed') || 'メッセージの取得に失敗しました'}</div>`;
      }
    }
  }

  function settleMetadata(meta) {
    if (isStale() || !feedSessionLive(rootId, session)) return;
    let hints = [];
    try {
      if (meta && meta.metaEvent) hints = pickChannelRootRelayHints(meta.metaEvent, rootId) || [];
    } catch (_e) {}
    const added = addRelays(hints);
    if (added.length) startLiveSub(added);
    metaSettled = true;
    if (!eventsMap.size && liveEoseCount >= liveSubCount) showEmptyFeed();
  }

  if (!state || !state.pool || typeof state.pool.subscribeMany !== 'function') {
    if (!eventsMap.size) {
      containerEl.innerHTML = `<div class="muted p-12 text-center">${t('channel.pool_unavailable') || 'リレープールが利用できません'}</div>`;
    }
    return;
  }

  const initial = addRelays(mainRelays);
  if (initial.length) startLiveSub(initial);

  const metaPromise = fetchChannelMetadata(state, rootId).then(settleMetadata).catch(() => {
    if (!feedSessionLive(rootId, session)) return;
    metaSettled = true;
    if (!eventsMap.size && liveEoseCount >= liveSubCount) showEmptyFeed();
  });

  if (!initial.length) {
    await metaPromise;
    if (isStale() || !feedSessionLive(rootId, session)) return;
    if (!targetRelays.length && (!isResume || !eventsMap.size)) {
      containerEl.innerHTML = `<div class="text-danger p-12 text-center">${t('channel.no_relay') || '接続可能なリレーがありません'}</div>`;
    }
  }
}

function unobserveLoadMore(containerEl) {
  if (!containerEl) return;
  try {
    const prev = _observedLoadMoreBtns.get(containerEl);
    const observer = getInfiniteScrollObserver();
    if (prev && observer) {
      observer.unobserve(prev);
    }
  } catch (_e) {}
  try { _observedLoadMoreBtns.delete(containerEl); } catch (_e) {}
}

/**
 * チャンネルサブスクリプションの解除
 */
export function unsubscribeChannelFeed(rootId) {
  if (!rootId) return;
  _feedSessionByRoot.delete(rootId);
  const subs = _channelSubs.get(rootId);
  const list = Array.isArray(subs) ? subs : (subs ? [subs] : []);
  for (const sub of list) {
    try {
      if (sub && typeof sub.close === 'function') sub.close();
      else if (sub && typeof sub.unsub === 'function') sub.unsub();
    } catch (_e) {}
  }
  _channelSubs.delete(rootId);
}

export function unsubscribeAllChannelFeeds() {
  _globalChannelFeedGen++;
  _feedSessionByRoot.clear();
  for (const id of Array.from(_channelSubs.keys())) {
    unsubscribeChannelFeed(id);
  }
  for (const sub of Array.from(_channelHistorySubs)) {
    try {
      if (typeof sub.close === 'function') sub.close();
      else if (typeof sub.unsub === 'function') sub.unsub();
    } catch (_e) {}
  }
  _channelHistorySubs.clear();
  try {
    if (typeof document !== 'undefined') {
      const channelFeedEls = document.querySelectorAll('.feed[id^="feed-channel-"]');
      channelFeedEls.forEach(el => {
        el.__channelFeedGen = _globalChannelFeedGen;
      });
    }
  } catch (_e) {}
}

/**
 * チャンネルメッセージ要素の標準レンダラーによる生成 (petname, 画像, 引用等を共通化)
 */
function createChannelMessageElement(ev, state, settingsManager) {
  const nip19 = getNip19 ? getNip19() : null;
  const sm = settingsManager || (typeof getSettingsManager === 'function' ? getSettingsManager() : null);
  const settings = (sm && sm.settings) || (sm && typeof sm.getAll === 'function' ? sm.getAll() : {});

  try {
    // post-renderer は (ev, sym) / (ev) 形式のコールバックを期待する（feed-renderer と同じ）
    const cardEl = renderEvent(
      state,
      ev,
      nip19,
      settings,
      sm,
      async (targetEv, sym) => {
        const ok = await reactToEvent(state, targetEv, sym);
        // うろうろチャンネルの投稿へのリアクション回数だけを数える
        // （どの投稿か・誰の投稿かは含めない）
        if (ok && targetEv && targetEv.kind === 42 && Array.isArray(targetEv.tags)
          && targetEv.tags.some(tag => tag[0] === 'e' && tag[1] === UROURO_CHANNEL_ID)) {
          recordUrouroChannelReact((state && state.pubkey) || localStorage.getItem('pubkey') || '');
        }
        return ok;
      },
      (targetEv) => { setReplyTarget(state, targetEv, nip19); },
      (targetEv) => repostEvent(state, targetEv),
      'channels'
    );
    return cardEl;
  } catch (err) {
    console.warn('[channel-feed] Standard renderEvent failed, using fallback', err);
    const fallback = document.createElement('div');
    fallback.className = 'event';
    fallback.textContent = ev.content || '';
    return fallback;
  }
}

export async function sendChannelMessage(rootId, content, state, options = {}) {
  if (!rootId || !content) throw new Error(t('channel.no_content_or_id') || 'メッセージ内容またはチャンネルIDがありません');
  if (state && state.signer === 'read-only') {
    throw new Error(t('readonly.action_blocked') || '閲覧専用アカウントのためチャンネル投稿はできません');
  }

  const writeRelays = (state && state.relays) ? getWriteRelays(state.relays) : [];
  const readRelays = (state && state.relays) ? getReadRelays(state.relays) : [];
  const optionRelays = Array.isArray(options.relays) ? options.relays.filter(r => typeof r === 'string' && r.trim()) : [];
  const rawRelayHint = (writeRelays[0] || readRelays[0] || optionRelays[0] || 'wss://yabu.me/');
  const relayHint = normalizeRelayUrl(rawRelayHint);
  const isQuote = !!options.isQuote;
  const replyEv = options.replyToEvent;

  const tags = [
    ['e', rootId, relayHint, 'root']
  ];

  // 通常返信のみ reply e / p を付与。引用は q（本文スキャン）に任せ、返信扱いにしない
  if (!isQuote && replyEv && replyEv.id) {
    tags.push(['e', replyEv.id, relayHint, 'reply']);
    if (replyEv.pubkey) {
      tags.push(['p', replyEv.pubkey, relayHint]);
    }
  }

  // 通知トグルで ON にした相手を追加 p タグにする（返信先本人は上で付与済み）
  if (options && options.includedPubkeys) {
    const incSet = options.includedPubkeys instanceof Set
      ? options.includedPubkeys
      : new Set(Array.isArray(options.includedPubkeys) ? options.includedPubkeys : []);
    const replyAuthor = replyEv && replyEv.pubkey ? replyEv.pubkey : null;
    for (const pk of incSet) {
      if (!pk || (replyAuthor && pk === replyAuthor)) continue;
      if (tags.some(t => t[0] === 'p' && t[1] === pk)) continue;
      tags.push(['p', pk]);
    }
  }

  // 設定有効時のみ client タグ付与
  try {
    const ci = getClientAttachInfo();
    if (ci.attach && ci.name) {
      const third = ci.handlerEventId || '';
      const fourth = ci.relay || '';
      tags.push(['client', ci.name, third, fourth]);
    }
  } catch (_e) { }

  let finalContent = content;
  // 引用で本文に当該イベントへの参照が無いときだけ nevent を補完（エンコード差による二重挿入を防ぐ）
  if (isQuote && replyEv && replyEv.id) {
    try {
      if (!contentReferencesEventId(finalContent, replyEv.id)) {
        const nip19 = getNip19();
        if (nip19 && typeof nip19.neventEncode === 'function') {
          const nevent = nip19.neventEncode({ id: replyEv.id, author: replyEv.pubkey });
          if (nevent) {
            finalContent = (finalContent || '').trimEnd() + '\n\nnostr:' + nevent;
          }
        }
      }
    } catch (_e) {}
  }

  const unsignedEv = {
    kind: 42,
    created_at: Math.floor(Date.now() / 1000),
    tags,
    content: finalContent,
    pubkey: (state && state.pubkey) || localStorage.getItem('pubkey') || ''
  };

  enrichDraftTagsFromContent(unsignedEv);

  // イベントの署名 (NIP-07 / NIP-46 / nsec 共通モード)
  const signedEv = await signEventWithMode(state, unsignedEv);

  if (!signedEv) throw new Error(t('channel.sign_failed') || '署名イベントの生成に失敗しました');

  const targetRelays = Array.from(new Set([...writeRelays, ...optionRelays]));
  if (!targetRelays.length) {
    throw new Error(t('channel.no_writable_relay') || '書き込み可能なリレーがありません');
  }

  // リレーへパブリッシュし、少なくとも1件の受理を待つ
  if (state && state.pool && typeof state.pool.publish === 'function') {
    const pubs = await state.pool.publish(targetRelays, signedEv);
    await awaitAny(pubs);
  } else {
    throw new Error(t('channel.pool_unavailable') || 'リレープールが利用できません');
  }

  cacheEvent(state, signedEv);
  // 通常投稿と同じ発行フックを通す（実績カウンタ等の記録用）
  notifyPublishedEvent(signedEv);
  return signedEv;
}

/**
 * 本文中の nostr:nevent1 / note1 が指定 event id を既に指しているか
 */
function contentReferencesEventId(content, eventId) {
  if (!content || !eventId) return false;
  const target = String(eventId).toLowerCase();
  try {
    const nip19 = getNip19();
    if (!nip19 || typeof nip19.decode !== 'function') {
      return content.toLowerCase().includes(target);
    }
    const regex = /nostr:(nevent1[a-z0-9]+|note1[a-z0-9]+)/gi;
    let match;
    while ((match = regex.exec(content)) !== null) {
      try {
        const decoded = nip19.decode(match[1]);
        let id = null;
        if (decoded && decoded.type === 'nevent' && decoded.data) id = decoded.data.id;
        else if (decoded && decoded.type === 'note') {
          id = typeof decoded.data === 'string' ? decoded.data : (decoded.data && decoded.data.id);
        }
        if (id && String(id).toLowerCase() === target) return true;
      } catch (_e) {}
    }
  } catch (_e) {}
  return false;
}
