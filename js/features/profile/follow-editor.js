/**
 * Follow Editor Module
 * フォローリスト管理機能 (kind:3) & スナップショット（複数保存・名前変更・復元・削除）
 */

import { fetchLatestEvent, backupEvent, publishReplaceableEvent, describeLatestFetchProgress } from '../../core/replaceable-event.js';
import { t } from '../../utils/i18n.js';
import { getNip19, getSimplePool } from '../../core/nostr-compat.js';
import { getReadRelays, relayConnect, profileIndexerRelays } from '../../core/relay.js';
import { displayNameWithUsername, loadProfile, updateNameDom, isAvatarsEnabled, renderDisplayNameHtml } from './profile.js';
import { bringModalToFront } from '../../ui/setup/modal-helper.js';
import { isReadOnlyAccount } from '../../core/account-manager.js';
import { showToast, renderIconHtml } from '../../utils/utils.js';

const SNAPSHOTS_KEY_BASE = 'follow_list_snapshots';

function getSnapshotsKey() {
  const pk = localStorage.getItem('pubkey');
  return pk ? `${SNAPSHOTS_KEY_BASE}.${pk.toLowerCase()}` : SNAPSHOTS_KEY_BASE;
}

export const globalMutualCache = new Map();
const inFlightMutualPromises = new Map();

const _mutualQueue = [];
let _mutualActiveCount = 0;
const MAX_CONCURRENT_MUTUAL_CHECKS = 2;
const MUTUAL_CHECK_INTERVAL_MS = 60;

function _processMutualQueue() {
  if (_mutualActiveCount >= MAX_CONCURRENT_MUTUAL_CHECKS) return;
  if (!_mutualQueue.length) return;

  const item = _mutualQueue.shift();
  if (!item) return;

  if (item.signal && item.signal.aborted) {
    _processMutualQueue();
    return;
  }

  const activeCache = item.cache || globalMutualCache;
  if (activeCache.has(item.targetPubkey)) {
    const isMutual = activeCache.get(item.targetPubkey);
    for (const cb of item.callbacks) {
      if (typeof cb === 'function') {
        try { cb(isMutual); } catch (e) { }
      }
    }
    _processMutualQueue();
    return;
  }

  _mutualActiveCount++;
  checkMutualFollow(item.state, item.targetPubkey, item.myPubkey, activeCache)
    .then(isMutual => {
      _mutualActiveCount--;
      if (!item.signal || !item.signal.aborted) {
        for (const cb of item.callbacks) {
          if (typeof cb === 'function') {
            try { cb(isMutual); } catch (e) { }
          }
        }
      }
    })
    .catch(() => {
      _mutualActiveCount--;
    })
    .finally(() => {
      setTimeout(_processMutualQueue, MUTUAL_CHECK_INTERVAL_MS);
    });
}

/**
 * 相互フォロー判定を遅延キュー経由で安全に実行
 */
export function queueMutualCheck(state, targetPubkey, myPubkey, onResult = null, options = {}) {
  if (!targetPubkey || !myPubkey) return;
  const activeCache = options.cache || globalMutualCache;

  if (activeCache.has(targetPubkey)) {
    if (typeof onResult === 'function') {
      try { onResult(activeCache.get(targetPubkey)); } catch (e) { }
    }
    return;
  }

  // 既にキューにある場合はコールバックを追加
  const existing = _mutualQueue.find(q => q.targetPubkey === targetPubkey && (!options.cache || q.cache === options.cache));
  if (existing) {
    if (typeof onResult === 'function') existing.callbacks.push(onResult);
    return;
  }

  _mutualQueue.push({
    state,
    targetPubkey,
    myPubkey,
    cache: activeCache,
    callbacks: onResult ? [onResult] : [],
    signal: options.signal || null
  });

  _processMutualQueue();
}

/**
 * 特定の signal に紐づく未実行キュー、または全キューをクリア
 */
export function clearMutualQueue(signal = null) {
  if (!signal) {
    _mutualQueue.length = 0;
    return;
  }
  for (let i = _mutualQueue.length - 1; i >= 0; i--) {
    if (_mutualQueue[i].signal === signal) {
      _mutualQueue.splice(i, 1);
    }
  }
}

/**
 * 相手が自分をフォローしているか（相互フォローか）非同期チェック
 */
export async function checkMutualFollow(state, targetPubkey, myPubkey, cache = null) {
  if (!targetPubkey || !myPubkey) return false;
  const activeCache = cache || globalMutualCache;
  if (activeCache.has(targetPubkey)) {
    return activeCache.get(targetPubkey);
  }

  const inFlightKey = `${targetPubkey}:${myPubkey}`;
  if (inFlightMutualPromises.has(inFlightKey)) {
    return inFlightMutualPromises.get(inFlightKey);
  }

  const promise = (async () => {
    try {
      const SimplePool = getSimplePool();
      const userRelays = getReadRelays(state ? state.relays : null) || [];
      const fetchRelays = [...userRelays];
      for (const idx of profileIndexerRelays) {
        if (idx && !fetchRelays.includes(idx)) fetchRelays.push(idx);
      }
      if (!fetchRelays.length) return false;

      if (state && !state.pool) relayConnect(state, SimplePool, () => {});
      const pool = (state && state.pool) ? state.pool : (typeof SimplePool === 'function' ? new SimplePool() : SimplePool);

      const ev = await pool.get(fetchRelays, { kinds: [3], authors: [targetPubkey] });
      const isMutual = !!(ev && ev.tags && ev.tags.some(t => t[0] === 'p' && t[1] === myPubkey));
      activeCache.set(targetPubkey, isMutual);
      return isMutual;
    } catch (e) {
      return false;
    } finally {
      inFlightMutualPromises.delete(inFlightKey);
    }
  })();

  inFlightMutualPromises.set(inFlightKey, promise);
  return promise;
}

/**
 * 保存済みスナップショットを取得
 */
function loadSnapshots() {
  try {
    const raw = localStorage.getItem(getSnapshotsKey());
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
}

/**
 * スナップショット一覧を保存
 */
function saveSnapshots(list) {
  try {
    localStorage.setItem(getSnapshotsKey(), JSON.stringify(list));
  } catch (e) { }
}


/**
 * 現在の日時文字列（YYYY/MM/DD HH:mm）を生成
 */
function formatDate(ts) {
  const d = new Date(ts || Date.now());
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}/${mm}/${dd} ${hh}:${min}`;
}

/**
 * tタグからpetnameを抽出するヘルパー関数
 */
function extractPetname(t) {
  let petname = '';
  if (t.length >= 4 && t[3]) {
    petname = String(t[3]);
  } else if (t.length >= 3 && t[2]) {
    const m = String(t[2]);
    if (!m.startsWith('wss://') && !m.startsWith('ws://') && !m.startsWith('http://') && !m.startsWith('https://')) {
      petname = m;
    }
  }
  return petname;
}

let dragScrollTimer = null;

function handleDragAutoScroll(e, listEl) {
  if (!listEl) return;
  const rect = listEl.getBoundingClientRect();
  const threshold = 40;
  const speed = 8;

  const distFromTop = e.clientY - rect.top;
  const distFromBottom = rect.bottom - e.clientY;

  stopDragAutoScroll();

  if (distFromTop > 0 && distFromTop < threshold) {
    const scrollStep = () => {
      listEl.scrollTop -= speed * (1 - distFromTop / threshold);
      dragScrollTimer = requestAnimationFrame(scrollStep);
    };
    dragScrollTimer = requestAnimationFrame(scrollStep);
  } else if (distFromBottom > 0 && distFromBottom < threshold) {
    const scrollStep = () => {
      listEl.scrollTop += speed * (1 - distFromBottom / threshold);
      dragScrollTimer = requestAnimationFrame(scrollStep);
    };
    dragScrollTimer = requestAnimationFrame(scrollStep);
  }
}

function stopDragAutoScroll() {
  if (dragScrollTimer) {
    cancelAnimationFrame(dragScrollTimer);
    dragScrollTimer = null;
  }
}

function attachDragAndTouchHandlers(row, dragHandle, itemType, index, itemsArray, container, listSelector, onReorder) {
  row.setAttribute('draggable', 'true');
  row.setAttribute('data-drag-index', index.toString());

  row.ondragstart = (e) => {
    e.dataTransfer.setData('text/plain', JSON.stringify({ type: itemType, index }));
    row.classList.add('dragging');
  };

  row.ondragend = () => {
    stopDragAutoScroll();
    row.classList.remove('dragging');
    container.querySelectorAll('.editor-list-item').forEach(el => {
      el.classList.remove('drag-over-top', 'drag-over-bottom');
    });
  };

  row.ondragover = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';

    const listEl = container.querySelector(listSelector);
    handleDragAutoScroll(e, listEl);

    const rect = row.getBoundingClientRect();
    const midY = rect.top + rect.height / 2;
    if (e.clientY < midY) {
      row.classList.add('drag-over-top');
      row.classList.remove('drag-over-bottom');
    } else {
      row.classList.add('drag-over-bottom');
      row.classList.remove('drag-over-top');
    }
  };

  row.ondragleave = () => {
    stopDragAutoScroll();
    row.classList.remove('drag-over-top', 'drag-over-bottom');
  };

  row.ondrop = (e) => {
    e.preventDefault();
    stopDragAutoScroll();
    row.classList.remove('drag-over-top', 'drag-over-bottom');
    try {
      const data = JSON.parse(e.dataTransfer.getData('text/plain'));
      if (data && data.type === itemType && typeof data.index === 'number') {
        const fromIndex = data.index;
        const rect = row.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        let toIndex = e.clientY < midY ? index : index + 1;

        if (fromIndex !== toIndex) {
          const [moved] = itemsArray.splice(fromIndex, 1);
          if (toIndex > fromIndex) toIndex--;
          itemsArray.splice(toIndex, 0, moved);
          if (typeof onReorder === 'function') onReorder();
        }
      }
    } catch (err) { }
  };

  dragHandle.ontouchstart = () => {
    const fromIndex = index;
    row.classList.add('dragging');

    const onTouchMove = (moveEv) => {
      if (moveEv.cancelable) moveEv.preventDefault();
      const moveTouch = moveEv.touches[0];
      const clientY = moveTouch.clientY;
      const clientX = moveTouch.clientX;

      const listEl = container.querySelector(listSelector);
      handleDragAutoScroll({ clientY }, listEl);

      const elementUnder = document.elementFromPoint(clientX, clientY);
      const targetRow = elementUnder ? elementUnder.closest('.editor-list-item') : null;

      container.querySelectorAll('.editor-list-item').forEach(el => {
        el.classList.remove('drag-over-top', 'drag-over-bottom');
      });

      if (targetRow && targetRow !== row) {
        const rect = targetRow.getBoundingClientRect();
        const midY = rect.top + rect.height / 2;
        if (clientY < midY) {
          targetRow.classList.add('drag-over-top');
        } else {
          targetRow.classList.add('drag-over-bottom');
        }
      }
    };

    const onTouchEnd = (endEv) => {
      stopDragAutoScroll();
      row.classList.remove('dragging');
      const endTouch = endEv.changedTouches[0];
      const clientY = endTouch ? endTouch.clientY : 0;
      const clientX = endTouch ? endTouch.clientX : 0;

      const elementUnder = document.elementFromPoint(clientX, clientY);
      const targetRow = elementUnder ? elementUnder.closest('.editor-list-item') : null;

      container.querySelectorAll('.editor-list-item').forEach(el => {
        el.classList.remove('drag-over-top', 'drag-over-bottom');
      });

      if (targetRow) {
        const targetIndexStr = targetRow.getAttribute('data-drag-index');
        if (targetIndexStr !== null) {
          const toIdx = parseInt(targetIndexStr, 10);
          const rect = targetRow.getBoundingClientRect();
          const midY = rect.top + rect.height / 2;
          let finalIdx = clientY < midY ? toIdx : toIdx + 1;

          if (fromIndex !== finalIdx) {
            const [moved] = itemsArray.splice(fromIndex, 1);
            if (finalIdx > fromIndex) finalIdx--;
            itemsArray.splice(finalIdx, 0, moved);
            if (typeof onReorder === 'function') onReorder();
          }
        }
      }

      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };

    window.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd);
  };
}

/**
 * tタグからrelayHintを抽出するヘルパー関数
 */
function extractRelayHint(t) {
  let relayHint = '';
  if (t.length >= 3 && (t[2].startsWith('wss://') || t[2].startsWith('ws://'))) {
    relayHint = t[2];
  }
  return relayHint;
}

/**
 * 確認ダイアログを表示する
 */
function showConfirmDialog(parentElement, msgKey, okBtnKey) {
  return new Promise((resolve) => {
    const overlay = document.createElement('div');
    overlay.className = 'editor-confirm-overlay';

    const dialog = document.createElement('div');
    dialog.className = 'editor-confirm-dialog';

    const msg = document.createElement('div');
    msg.className = 'editor-confirm-msg';
    msg.innerHTML = `<strong>${t(msgKey) || 'Confirm'}</strong><br><br>${t(msgKey + '_detail') || ''}`;

    const btnGroup = document.createElement('div');
    btnGroup.className = 'editor-confirm-actions';

    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = t('editor.common.cancel') || 'Cancel';
    cancelBtn.className = 'secondary';
    cancelBtn.type = 'button';
    cancelBtn.onclick = () => {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      resolve(false);
    };

    const okBtn = document.createElement('button');
    const okBtnText = okBtnKey ? (t(okBtnKey) || okBtnKey) : (t('editor.common.confirm_publish') || 'Publish');
    okBtn.textContent = okBtnText;
    okBtn.type = 'button';
    okBtn.onclick = () => {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      resolve(true);
    };

    btnGroup.appendChild(cancelBtn);
    btnGroup.appendChild(okBtn);
    dialog.appendChild(msg);
    dialog.appendChild(btnGroup);
    overlay.appendChild(dialog);

    if (getComputedStyle(parentElement).position === 'static') {
      parentElement.style.position = 'relative';
    }

    parentElement.appendChild(overlay);
  });
}

/**
 * フォロー状態を切り替える（プロフィールモーダル内などの単一ユーザー用）
 */
export async function toggleFollowUser(state, targetPubkey, buttonEl) {
  try {
    if (state && state.signer === 'read-only') {
      try {
        const { showAlertModal } = await import('../../ui/modals/modals.js');
        showAlertModal(t('confirm.title') || 'お知らせ', t('readonly.action_blocked') || '閲覧専用アカウントのため操作できません');
      } catch (_e) {}
      if (buttonEl) buttonEl.disabled = false;
      return false;
    }
    const myPubkey = localStorage.getItem('pubkey');
    if (!myPubkey) {
      console.error('未ログインです');
      return false;
    }

    if (buttonEl) buttonEl.disabled = true;

    // 最新のkind:3を取得
    const latestEvent = await fetchLatestEvent(state, 3, myPubkey);
    let newTags = [];
    let existingContent = '';
    let isCurrentlyFollowing = false;

    if (latestEvent) {
      existingContent = latestEvent.content || '';
      for (const tag of latestEvent.tags) {
        if (tag[0] === 'p') {
          if (String(tag[1] || '').toLowerCase() === String(targetPubkey || '').toLowerCase()) {
            isCurrentlyFollowing = true;
          } else {
            newTags.push([...tag]);
          }
        } else {
          newTags.push([...tag]);
        }
      }
    } else {
      if (state.feeds['home'] && state.feeds['home'].follows) {
        for (const pk of state.feeds['home'].follows) {
          if (String(pk || '').toLowerCase() === String(targetPubkey || '').toLowerCase()) {
            isCurrentlyFollowing = true;
          } else {
            newTags.push(['p', pk, '', '']);
          }
        }
      }
    }

    if (isCurrentlyFollowing) {
      // 解除する場合は確認ダイアログを表示
      const parentEl = document.getElementById('profileModal') || document.body;
      const confirmed = await showConfirmDialog(parentEl, 'editor.follow.confirm_unfollow');
      if (!confirmed) {
        return false;
      }
    } else {
      newTags.push(['p', targetPubkey, '', '']);
    }

    const draft = {
      kind: 3,
      created_at: Math.floor(Date.now() / 1000),
      tags: newTags,
      content: existingContent,
      pubkey: myPubkey
    };

    if (latestEvent) {
      backupEvent(3, latestEvent);
    }

    const res = await publishReplaceableEvent(state, draft);
    if (res && res.ok) {
      if (!state.feeds['home']) state.feeds['home'] = {};
      if (!state.feeds['home'].follows) state.feeds['home'].follows = [];
      if (!state.feeds['home'].followSet) state.feeds['home'].followSet = new Set();

      if (isCurrentlyFollowing) {
        state.feeds['home'].follows = state.feeds['home'].follows.filter(pk => String(pk || '').toLowerCase() !== String(targetPubkey || '').toLowerCase());
        state.feeds['home'].followSet.delete(targetPubkey); state.feeds['home'].followSet.delete(String(targetPubkey || '').toLowerCase());
      } else {
        if (!state.feeds['home'].followSet.has(targetPubkey) && !state.feeds['home'].followSet.has(String(targetPubkey || '').toLowerCase())) {
          state.feeds['home'].follows.push(targetPubkey);
          state.feeds['home'].followSet.add(targetPubkey); state.feeds['home'].followSet.add(String(targetPubkey || '').toLowerCase());
        }
      }

      updateFollowButtonState(state, buttonEl, targetPubkey);
      try { updateAllFollowButtonStates(state, targetPubkey); } catch (e) { }

      try {
        window.dispatchEvent(new CustomEvent('followListUpdated', { detail: { pubkey: targetPubkey, isFollowing: !isCurrentlyFollowing } }));
      } catch (e) { }

      try {
        if (typeof window.softReload === 'function') {
          window.softReload();
        } else {
          window.dispatchEvent(new CustomEvent('softReloadRequest'));
        }
      } catch (e) { }

      return true;
    }

    return false;
  } catch (err) {
    console.error('フォローの切り替え中にエラーが発生しました', err);
    return false;
  } finally {
    if (buttonEl) buttonEl.disabled = false;
  }
}

/**
 * フォローボタンの見た目を更新する
 */
export function updateFollowButtonState(state, buttonEl, targetPubkey, options = {}) {
  if (!buttonEl) return;

  if (targetPubkey) {
    buttonEl.dataset.pubkey = targetPubkey;
  }
  const pk = targetPubkey || buttonEl.dataset.pubkey;
  if (!pk) return;

  const isFollowing = !!(state && state.feeds && state.feeds['home'] && state.feeds['home'].followSet && (state.feeds['home'].followSet.has(pk) || state.feeds['home'].followSet.has(String(pk).toLowerCase())));
  const myPubkey = (state && state.pubkey) || localStorage.getItem('pubkey');

  if (isFollowing) {
    const isMutualCached = globalMutualCache.get(pk) === true;
    if (isMutualCached) {
      buttonEl.textContent = t('editor.follow.mutual') || '相互';
      buttonEl.className = 'btn-follow-toggle following mutual';
    } else {
      buttonEl.textContent = t('editor.follow.following') || 'フォロー中';
      buttonEl.className = 'btn-follow-toggle following';
    }

    if (myPubkey && !options?.skipMutualNetwork && !isMutualCached) {
      queueMutualCheck(state, pk, myPubkey, (isMutual) => {
        if (isMutual && buttonEl.isConnected && buttonEl.classList.contains('following')) {
          buttonEl.textContent = t('editor.follow.mutual') || '相互';
          buttonEl.classList.add('mutual');
        }
      }, { signal: options?.signal });
    }
  } else {
    buttonEl.textContent = t('editor.follow.follow') || '+ フォロー';
    buttonEl.className = 'btn-follow-toggle not-following';
  }
}

/**
 * アプリ全体のすべてのフォローボタンの表示を更新・同期
 */
export function updateAllFollowButtonStates(state = null, targetPubkey = null) {
  try {
    const selector = targetPubkey
      ? `.btn-follow-toggle[data-pubkey="${targetPubkey}"]`
      : '.btn-follow-toggle';
    const btns = document.querySelectorAll(selector);
    btns.forEach(btn => {
      const pk = targetPubkey || btn.dataset.pubkey;
      if (pk) updateFollowButtonState(state, btn, pk);
    });
  } catch (e) { }
}

if (typeof window !== 'undefined' && !window.__nokakoiFollowButtonListenerInstalled) {
  try {
    window.addEventListener('followListUpdated', () => {
      try {
        const appState = typeof window !== 'undefined' && window.__nostrState ? window.__nostrState : null;
        updateAllFollowButtonStates(appState, null);
      } catch (e) { }
    });
    window.__nokakoiFollowButtonListenerInstalled = true;
  } catch (e) { }
}

/**
 * フォローリスト編集モーダルを開く
 */
export async function openFollowEditor(state) {
  const modal = document.getElementById('followEditModal');
  if (!modal) return;

  modal.hidden = false;
  try {
    if (typeof bringModalToFront === 'function') bringModalToFront(modal);
    else if (typeof window !== 'undefined' && typeof window.bringModalToFront === 'function') window.bringModalToFront(modal);
  } catch (e) { }

  const statusEl = document.getElementById('followEditStatus');
  const contentEl = document.getElementById('followEditContent');
  const saveBtn = document.getElementById('followEditSaveBtn');
  const cancelBtn = document.getElementById('followEditCancelBtn');
  const closeBtn = document.getElementById('followEditClose');

  const editorAbortController = new AbortController();

  if (statusEl) statusEl.textContent = t('editor.common.fetching') || 'Fetching...';
  if (contentEl) contentEl.innerHTML = '';

  const isReadOnly = isReadOnlyAccount(state);
  const myPubkey = localStorage.getItem('pubkey');
  if (!myPubkey) {
    if (statusEl) statusEl.textContent = t('editor.common.no_login') || 'Login required';
    return;
  }

  // 重複登録を防ぐためボタンをクローン
  const newSaveBtn = saveBtn ? saveBtn.cloneNode(true) : null;
  const newCancelBtn = cancelBtn ? cancelBtn.cloneNode(true) : null;
  const newCloseBtn = closeBtn ? closeBtn.cloneNode(true) : null;

  if (saveBtn && newSaveBtn) saveBtn.parentNode.replaceChild(newSaveBtn, saveBtn);
  if (cancelBtn && newCancelBtn) cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
  if (closeBtn && newCloseBtn) closeBtn.parentNode.replaceChild(newCloseBtn, closeBtn);

  let latestEvent = null;
  let existingContent = '';
  let items = [];
  let nonPTags = [];
  let shownCreatedAt = -1;
  let listEdited = false;
  let skippedNewer = false;
  let fetchProgress = { settled: 0, total: 0, done: false };

  const paintFetchStatus = () => {
    if (statusEl) statusEl.textContent = describeLatestFetchProgress(fetchProgress, { stale: skippedNewer });
  };
  const mutualCache = new Map();
  let activeTab = 'current'; // 'current' | 'saved'
  const editorSession = Symbol('follow-editor');
  modal.__editorSession = editorSession;

  const noteListEdit = (event) => {
    const target = event.target;
    if (!target || !target.closest || target.closest('.editor-tabs')) return;
    listEdited = true;
  };
  if (contentEl) {
    contentEl.addEventListener('pointerdown', noteListEdit, true);
    contentEl.addEventListener('input', noteListEdit, true);
  }

  function editorStillOpen() {
    return modal.__editorSession === editorSession && !modal.hidden;
  }

  function applyFollowSnapshot(ev) {
    if (!editorStillOpen()) return;
    if (!ev) {
      if (shownCreatedAt >= 0) return;
      latestEvent = null;
      existingContent = '';
      items = [];
      nonPTags = [];
      paintFetchStatus();
      renderModalStructure();
      return;
    }
    const created = Number(ev.created_at) || 0;
    if (shownCreatedAt >= 0 && created < shownCreatedAt) return;
    if (shownCreatedAt >= 0 && created === shownCreatedAt && latestEvent) return;
    if (listEdited && shownCreatedAt >= 0) {
      skippedNewer = true;
      paintFetchStatus();
      return;
    }
    latestEvent = ev;
    shownCreatedAt = created;
    backupEvent(3, ev);
    existingContent = ev.content || '';
    items = [];
    nonPTags = [];
    if (ev.tags) {
      for (const tag of ev.tags) {
        if (tag[0] === 'p' && tag[1]) {
          items.push({
            pubkey: tag[1],
            relayHint: extractRelayHint(tag),
            petname: extractPetname(tag),
            isFollowing: true
          });
        } else {
          nonPTags.push([...tag]);
        }
      }
    }
    paintFetchStatus();
    renderModalStructure();
  }

  const fetchedFollowEvent = await fetchLatestEvent(state, 3, myPubkey, {
    onEvent: (ev) => applyFollowSnapshot(ev),
    onProgress: (progress) => {
      fetchProgress = progress;
      paintFetchStatus();
    }
  });
  if (!fetchProgress.done) {
    fetchProgress = { settled: fetchProgress.total || fetchProgress.settled, total: fetchProgress.total, done: true };
  }
  applyFollowSnapshot(fetchedFollowEvent);
  paintFetchStatus();

  // サブタブおよび領域の初期生成
  function renderModalStructure() {
    contentEl.innerHTML = `
      <div class="editor-tabs">
        <button type="button" class="editor-tab ${activeTab === 'current' ? 'active' : ''}" id="tabCurrentFollows">
          ${t('editor.snapshot.tab_current') || 'Current Follows'}
        </button>
        <button type="button" class="editor-tab ${activeTab === 'saved' ? 'active' : ''}" id="tabSavedSnapshots">
          ${t('editor.snapshot.tab_saved') || 'Saved Lists'}
        </button>
      </div>
      <div id="editorTabBody"></div>
    `;

    const tabCurrent = contentEl.querySelector('#tabCurrentFollows');
    const tabSaved = contentEl.querySelector('#tabSavedSnapshots');

    tabCurrent.onclick = () => {
      activeTab = 'current';
      renderModalStructure();
    };

    tabSaved.onclick = () => {
      activeTab = 'saved';
      renderModalStructure();
    };

    const bodyEl = contentEl.querySelector('#editorTabBody');

    if (activeTab === 'current') {
      if (newSaveBtn) newSaveBtn.hidden = false;
      renderCurrentFollowsView(bodyEl);
    } else {
      if (newSaveBtn) newSaveBtn.hidden = true;
      renderSavedSnapshotsView(bodyEl);
    }
  }

  // 1. 「現在のフォロー」タブの描画
  function renderCurrentFollowsView(container) {
    container.innerHTML = `
      <div class="row align-center justify-between mb-12">
        <span class="muted text-sm">${t('editor.snapshot.count', { n: items.length }) || `${items.length} follows`}</span>
        <button type="button" class="secondary text-sm" id="saveSnapshotBtn">
          ${t('editor.snapshot.save_btn') || 'Save Current List'}
        </button>
      </div>
      <div id="currentFollowsList"></div>
    `;

    // 「現在のリストをスナップショット保存」アクション
    const saveSnapshotBtn = container.querySelector('#saveSnapshotBtn');
    if (saveSnapshotBtn) {
      saveSnapshotBtn.onclick = () => {
        const snapshots = loadSnapshots();
        const now = Date.now();
        const defaultName = formatDate(now);
        
        // items は本来の時系列順（末尾が最新）。有効なフォローのみを抽出して正序で保存
        const activeItems = items.filter(it => it.isFollowing);
        const tags = [...nonPTags];
        for (const item of activeItems) {
          const pet = item.petname ? item.petname.trim() : '';
          const hint = item.relayHint || '';
          tags.push(['p', item.pubkey, hint, pet]);
        }

        const newSnap = {
          id: 'snap_' + now,
          name: defaultName,
          createdAt: now,
          tags: tags,
          content: existingContent
        };

        snapshots.unshift(newSnap);
        saveSnapshots(snapshots);

        if (statusEl) {
          statusEl.textContent = t('editor.snapshot.saved_msg') || 'Saved';
          setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 2000);
        }

        activeTab = 'saved';
        renderModalStructure();
      };
    }

    const listEl = container.querySelector('#currentFollowsList');
    const prevList = listEl ? listEl.querySelector('.editor-list') : null;
    const prevScroll = prevList ? prevList.scrollTop : 0;
    if (items.length === 0) {
      listEl.innerHTML = `<div class="muted p-16 text-center">${t('editor.follow.empty') || 'Not following anyone.'}</div>`;
      return;
    }

    const listContainer = document.createElement('div');
    listContainer.className = 'editor-list';

    // 画面表示用に一時的に反転（最新が上）
    const displayItems = [...items].reverse();

    displayItems.forEach((item, index) => {
      const row = document.createElement('div');
      row.className = 'editor-list-item';
      row.setAttribute('data-focus-pubkey', item.pubkey);

      const dragHandle = document.createElement('span');
      dragHandle.className = 'drag-handle';
      dragHandle.textContent = '☰';
      row.appendChild(dragHandle);

      attachDragAndTouchHandlers(row, dragHandle, 'follow', index, displayItems, container, '.editor-list', () => {
        items = [...displayItems].reverse();
        renderCurrentFollowsView(container);
      });

      const profileInfo = document.createElement('div');
      profileInfo.className = 'editor-list-info';

      const avatar = document.createElement('img');
      avatar.className = 'editor-list-avatar d-none';
      avatar.alt = '';
      avatar.onerror = () => {
        avatar.classList.add('d-none');
      };

      const nameEl = document.createElement('span');
      nameEl.className = 'editor-list-name';
      nameEl.textContent = item.pubkey.substring(0, 10) + '...';

      const subEl = document.createElement('span');
      subEl.className = 'editor-list-sub d-none';

      loadProfile(state, item.pubkey).then(prof => {
        if (prof) {
          if (prof.picture && isAvatarsEnabled(state)) {
            avatar.src = prof.picture;
            avatar.classList.remove('d-none');
          } else {
            avatar.src = '';
            avatar.classList.add('d-none');
          }
          const names = displayNameWithUsername(state, item.pubkey, getNip19(), { usePetname: false, noTruncate: true });
          nameEl.innerHTML = renderDisplayNameHtml(state, item.pubkey, names.main);
          if (names.sub) {
            subEl.innerHTML = '@' + renderDisplayNameHtml(state, item.pubkey, names.sub);
            subEl.classList.remove('d-none');
          } else {
            subEl.textContent = '';
            subEl.classList.add('d-none');
          }
        } else {
          const nip19 = getNip19();
          nameEl.textContent = nip19 ? nip19.npubEncode(item.pubkey).substring(0, 12) + '...' : item.pubkey.substring(0, 10) + '...';
          subEl.textContent = '';
          subEl.classList.add('d-none');
        }
      }).catch(() => {
        nameEl.textContent = item.pubkey.substring(0, 10) + '...';
        subEl.textContent = '';
        subEl.classList.add('d-none');
      });

      profileInfo.appendChild(avatar);
      profileInfo.appendChild(nameEl);
      profileInfo.appendChild(subEl);

      // 名前タップでプロフィールモーダルを開く
      profileInfo.onclick = (e) => {
        e.stopPropagation();
        import('../../ui/renderers/render-helpers.js').then(helpers => {
          if (helpers && typeof helpers.invokeShowProfileModalProxy === 'function') {
            helpers.invokeShowProfileModalProxy(item.pubkey);
          } else {
            import('./profile-modal.js').then(mod => {
              if (mod && typeof mod.showProfileModal === 'function') {
                mod.showProfileModal(state, item.pubkey, getNip19());
              }
            });
          }
        }).catch(() => {
          import('./profile-modal.js').then(mod => {
            if (mod && typeof mod.showProfileModal === 'function') {
              mod.showProfileModal(state, item.pubkey, getNip19());
            }
          });
        });
      };

      // petname 入力 + badge アイコンのラッパー
      const petnameWrapper = document.createElement('div');
      petnameWrapper.className = 'editor-petname-wrapper';

      const badgeIcon = document.createElement('img');
      badgeIcon.className = 'editor-petname-badge';
      badgeIcon.src = 'icon/badge.png';
      badgeIcon.alt = 'badge';

      const petnameInput = document.createElement('input');
      petnameInput.type = 'text';
      petnameInput.className = 'editor-petname-input';
      petnameInput.value = item.petname;
      petnameInput.placeholder = t('editor.follow.petname_placeholder') || 'Petname';
      petnameInput.oninput = (e) => {
        item.petname = e.target.value;
      };

      petnameWrapper.appendChild(badgeIcon);
      petnameWrapper.appendChild(petnameInput);

      // フォロートグルボタン
      const toggleBtn = document.createElement('button');
      toggleBtn.type = 'button';
      toggleBtn.className = item.isMutual ? 'secondary mutual' : 'secondary';
      toggleBtn.textContent = item.isMutual ? (t('editor.follow.mutual') || '相互') : (t('editor.follow.following') || 'Following');

      if (myPubkey && item.pubkey) {
        if (mutualCache.get(item.pubkey) === true) {
          item.isMutual = true;
          toggleBtn.textContent = t('editor.follow.mutual') || '相互';
          toggleBtn.className = 'secondary mutual';
        } else {
          queueMutualCheck(state, item.pubkey, myPubkey, (isMutual) => {
            if (isMutual) {
              item.isMutual = true;
              if (item.isFollowing && toggleBtn.isConnected) {
                toggleBtn.textContent = t('editor.follow.mutual') || '相互';
                toggleBtn.className = 'secondary mutual';
              }
            }
          }, { cache: mutualCache, signal: editorAbortController.signal });
        }
      }

      if (isReadOnly) {
        toggleBtn.disabled = true;
        petnameInput.disabled = true;
        dragHandle.style.display = 'none';
      }
      toggleBtn.onclick = () => {
        if (isReadOnly) return;
        item.isFollowing = !item.isFollowing;
        if (item.isFollowing) {
          toggleBtn.textContent = item.isMutual ? (t('editor.follow.mutual') || '相互') : (t('editor.follow.following') || 'Following');
          toggleBtn.className = item.isMutual ? 'secondary mutual' : 'secondary';
          row.style.opacity = '1';
        } else {
          toggleBtn.textContent = t('editor.follow.unfollow') || 'Unfollow';
          toggleBtn.className = '';
          row.style.opacity = '0.5';
        }
      };

      const actionsDiv = document.createElement('div');
      actionsDiv.className = 'editor-list-actions';
      actionsDiv.appendChild(toggleBtn);
      actionsDiv.appendChild(petnameWrapper);

      row.appendChild(profileInfo);
      row.appendChild(actionsDiv);
      listContainer.appendChild(row);
    });

    listEl.innerHTML = '';
    listEl.appendChild(listContainer);
    if (prevScroll) listContainer.scrollTop = prevScroll;
  }

  // 2. 「保存済みスナップショット」タブの描画
  function renderSavedSnapshotsView(container) {
    const prevSnapList = container.querySelector('.editor-list');
    const prevSnapScroll = prevSnapList ? prevSnapList.scrollTop : 0;
    container.innerHTML = '';
    const snapshots = loadSnapshots();
    if (snapshots.length === 0) {
      container.innerHTML = `<div class="muted p-16 text-center">${t('editor.snapshot.empty') || 'No saved lists found.'}</div>`;
      return;
    }

    const listEl = document.createElement('div');
    listEl.className = 'editor-list';

    snapshots.forEach((snap, idx) => {
      const card = document.createElement('div');
      card.className = 'snapshot-card';

      const pTagsCount = (snap.tags || []).filter(t => t[0] === 'p').length;

      card.innerHTML = `
        <div class="snapshot-header">
          <input type="text" class="snapshot-title-input" value="${snap.name || ''}" placeholder="${t('editor.snapshot.name_placeholder')}">
          <span class="snapshot-meta">${t('editor.snapshot.count', { n: pTagsCount }) || `${pTagsCount} follows`}</span>
        </div>
        <div class="snapshot-meta">
          <span>${renderIconHtml('clock', { className: 'icon icon-sm icon-inline' })}${formatDate(snap.createdAt)}</span>
        </div>
        <div class="snapshot-actions">
          <button type="button" class="restore-snap-btn">${t('editor.snapshot.restore') || 'Apply List'}</button>
          <button type="button" class="secondary delete-snap-btn">${t('editor.snapshot.delete') || 'Delete'}</button>
        </div>
      `;

      // スナップショット名のインライン編集・変更保存
      const titleInput = card.querySelector('.snapshot-title-input');
      if (titleInput) {
        titleInput.onchange = (e) => {
          const newName = e.target.value.trim();
          snap.name = newName || formatDate(snap.createdAt);
          snapshots[idx] = snap;
          saveSnapshots(snapshots);
        };
      }

      // 編集領域への読み込み（展開）処理
      const restoreBtn = card.querySelector('.restore-snap-btn');
      if (restoreBtn) {
        restoreBtn.onclick = async () => {
          const confirmed = await showConfirmDialog(
            modal.querySelector('.modal-body') || modal,
            'editor.snapshot.confirm_restore',
            'editor.snapshot.restore'
          );
          if (!confirmed) return;

          // スナップショットの tags から items と nonPTags を編集領域へ読み込み
          items = [];
          nonPTags = [];
          if (snap.tags) {
            for (const tag of snap.tags) {
              if (tag[0] === 'p' && tag[1]) {
                items.push({
                  pubkey: tag[1],
                  relayHint: extractRelayHint(tag),
                  petname: extractPetname(tag),
                  isFollowing: true
                });
              } else {
                nonPTags.push([...tag]);
              }
            }
          }

          if (typeof snap.content !== 'undefined') {
            existingContent = snap.content;
          }

          if (statusEl) {
            statusEl.textContent = t('editor.snapshot.loaded_msg') || 'Loaded saved list to editor.';
            setTimeout(() => { if (statusEl) statusEl.textContent = ''; }, 4000);
          }

          // 「リスト編集」タブへ自動切替
          activeTab = 'current';
          renderModalStructure();
        };
      }

      // 削除処理
      const deleteBtn = card.querySelector('.delete-snap-btn');
      if (deleteBtn) {
        deleteBtn.onclick = async () => {
          const confirmed = await showConfirmDialog(modal.querySelector('.modal-body') || modal, 'editor.snapshot.confirm_delete', 'editor.snapshot.delete');
          if (!confirmed) return;

          snapshots.splice(idx, 1);
          saveSnapshots(snapshots);
          renderSavedSnapshotsView(container);
        };
      }

      listEl.appendChild(card);
    });

    container.appendChild(listEl);
    if (prevSnapScroll) listEl.scrollTop = prevSnapScroll;
  }

  // 現在のフォローの保存処理
  const handleSave = async () => {
    if (isReadOnly) {
      showToast(t('readonly.action_blocked') || '閲覧専用アカウントのため保存できません', { type: 'error' });
      return;
    }
    if (newSaveBtn) newSaveBtn.disabled = true;
    try {
      const confirmed = await showConfirmDialog(modal.querySelector('.modal-body') || modal, 'editor.follow.confirm');
      if (!confirmed) {
        if (newSaveBtn) newSaveBtn.disabled = false;
        return;
      }

      if (statusEl) statusEl.textContent = t('editor.common.publishing') || 'Publishing...';

      let newTags = [...nonPTags];
      // items は本来の時系列順（末尾が最新）。正序でタグを構築
      for (const item of items) {
        if (item.isFollowing) {
          const pet = item.petname ? item.petname.trim() : '';
          const hint = item.relayHint || '';
          newTags.push(['p', item.pubkey, hint, pet]);
        }
      }

      const draft = {
        kind: 3,
        created_at: Math.floor(Date.now() / 1000),
        tags: newTags,
        content: existingContent,
        pubkey: myPubkey
      };

      const res = await publishReplaceableEvent(state, draft);
      if (res && res.ok) {
        if (statusEl) statusEl.textContent = t('editor.common.success') || 'Updated!';

        if (!state.feeds['home']) state.feeds['home'] = {};
        state.feeds['home'].follows = [];
        state.feeds['home'].followSet = new Set();
        if (!state.followPetnames) state.followPetnames = new Map();

        const nip19 = getNip19();
        for (const item of items) {
          if (item.isFollowing) {
            state.feeds['home'].follows.push(item.pubkey);
            state.feeds['home'].followSet.add(item.pubkey);
            if (item.petname && item.petname.trim() !== '') {
              state.followPetnames.set(item.pubkey, item.petname.trim());
            } else {
              state.followPetnames.delete(item.pubkey);
            }
            updateNameDom(state, item.pubkey, nip19);
          }
        }

        try {
          window.dispatchEvent(new CustomEvent('followListUpdated'));
        } catch (e) { }

        try {
          if (typeof window.softReload === 'function') {
            window.softReload();
          } else {
            window.dispatchEvent(new CustomEvent('softReloadRequest'));
          }
        } catch (e) { }

        setTimeout(() => {
          modal.hidden = true;
          if (statusEl) statusEl.textContent = '';
        }, 1200);
      } else {
        const errMsg = (res && res.error) ? res.error : '';
        if (statusEl) statusEl.textContent = t('editor.common.failed', { msg: errMsg }) || `Failed: ${errMsg}`;
      }
    } catch (err) {
      console.error('Failed to save follow list:', err);
      if (statusEl) statusEl.textContent = t('editor.common.failed', { msg: err.message || err });
    } finally {
      if (newSaveBtn) newSaveBtn.disabled = false;
    }
  };

  const closeModal = () => {
    try { editorAbortController.abort(); } catch (e) { }
    clearMutualQueue(editorAbortController.signal);
    modal.hidden = true;
    if (statusEl) statusEl.textContent = '';
  };

  if (newSaveBtn) {
    if (isReadOnly) {
      newSaveBtn.disabled = true;
      newSaveBtn.title = t('readonly.action_blocked') || '閲覧専用アカウントのため保存できません';
    }
    newSaveBtn.onclick = handleSave;
  }
  if (newCancelBtn) newCancelBtn.onclick = closeModal;
  if (newCloseBtn) newCloseBtn.onclick = closeModal;
}
