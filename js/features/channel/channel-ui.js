import { fetchPublicChatsEntries, togglePublicChatMembership } from './public-chats.js';
import { fetchChannelMetadata, extractChannelProfileFields, buildChannelEmbedContext, getChannelLabelFromCache, shortenChannelEventId } from './channel.js';
import { subscribeChannelFeed, unsubscribeChannelFeed, unsubscribeAllChannelFeeds } from './channel-feed.js';
import {
  mergeChannelMembership,
  joinChannelLocally,
  leaveChannelLocally,
  pruneExcludedPublicChatIds,
  getCustomJoinedChannels,
} from './channel-membership.js';
import { searchChannels, resolveChannelRootIdInput } from './channel-search.js';
import { openEhagakiWithChannel } from '../post/postlink.js';
import { setChannelTarget, hideComposerForUnselectedChannel, revealComposerForSelectedChannel } from '../post/composer.js';
import { showConfirmModal } from '../../ui/modals/modals.js';
import { t } from '../../utils/i18n.js';
import { escapeHtml, replaceBadgeEmoji, renderIconHtml, showToast } from '../../utils/utils.js';
import { sanitizeUrlCandidate } from '../../utils/sanitize-url.js';
import { showMediaViewer } from '../../ui/media-viewer.js';
import { displayNameWithUsername, loadProfile, renderDisplayNameHtml } from '../profile/profile.js';
import { getNip19 } from '../../core/nostr-compat.js';
import { encodeEventToNevent } from '../../ui/modals/json-modal.js';
import { linkifyText } from '../../utils/content/linkifier.js';
import { setupMediaLinkHandlers, updateNostrNpubLinks } from '../../utils/content/dom-utils.js';
import { getSettingsManager } from '../../core/app-context.js';
import { addChannelTab, removeChannelTab, isChannelTabPinned } from '../../ui/setup/tab-manager.js';

const CHANNEL_LIST_CACHE_KEY = 'nokakoi_public_chats_cache_v1';
const LAST_ACTIVE_CHANNEL_KEY = 'last_active_channel_root_id';

function normalizePubkey(pubkey) {
  return pubkey ? String(pubkey).trim().toLowerCase() : '';
}

function scopedUiKey(base, pubkey = getPubkey()) {
  const pk = normalizePubkey(pubkey);
  return pk ? `${base}.${pk}` : base;
}

function migrateUnscopedUiKey(base, pubkey = getPubkey()) {
  const pk = normalizePubkey(pubkey);
  if (!pk) return;
  const scoped = `${base}.${pk}`;
  try {
    const legacy = localStorage.getItem(base);
    if (legacy == null) return;
    if (localStorage.getItem(scoped) == null) {
      localStorage.setItem(scoped, legacy);
    }
    localStorage.removeItem(base);
  } catch (_e) { }
}

let _activeRootId = null;
let _activeChannelContext = null;
let _activeChannelProfile = null;
let _activeRootEvent = null;
let _stateRef = null;
let _containerEl = null;
let _settingsManagerRef = null;
let _ehagakiBound = false;
let _feedPaused = false;
let _lastPublicRootIds = [];
let _searchSeq = 0;
let _channelNeedsReload = false;
let _channelListLoadGen = 0;
let _publicChatsListenerBound = false;

/**
 * チャンネルビューの初期化
 */
export function initChannelView(container, state, settingsManager = null) {
  if (!container) return;
  const sm = settingsManager || (typeof getSettingsManager === 'function' ? getSettingsManager() : null);
  if (container.dataset && container.dataset.initialized === 'true' && container.querySelector('.channel-portal-wrapper')) {
    _containerEl = container;
    if (state) _stateRef = state;
    if (sm) _settingsManagerRef = sm;
    return;
  }
  if (container.dataset) container.dataset.initialized = 'true';
  _containerEl = container;
  _stateRef = state;
  _settingsManagerRef = sm;

  container.innerHTML = `
    <div class="channel-portal-wrapper">
      <div class="channel-sidebar" id="channelSidebar">
        <div class="channel-sidebar-header">
          <h3>${t('tabs.channels') || 'チャンネル'}</h3>
          <div class="channel-sidebar-actions">
            <button type="button" id="channelCreateBtn" class="secondary small" title="${t('channel.create_title') || 'チャンネル新規作成'}">${t('channel.create') || '新規作成'}</button>
            <button type="button" id="channelEditListBtn" class="secondary small" title="${t('channel.edit_list') || '参加リストを編集'}">${t('channel.edit_list_btn') || 'リスト編集'}</button>
          </div>
        </div>
        <div class="channel-list-status-row">
          <div class="channel-list-status muted text-sm" id="channelListStatus">${getPubkey() ? (t('channel.loading') || '読み込み中...') : ''}</div>
          <button type="button" id="channelRefreshBtn" class="secondary micro-btn" title="${t('channel.fetch') || '再読込'}">${t('channel.fetch') || '再読込'}</button>
        </div>
        <div class="channel-list" id="channelList"></div>
        <div class="channel-join-box">
          <input type="text" id="channelSearchInput" placeholder="${t('channel.search_placeholder') || 'キーワードで検索（空で直近一覧）'}" class="channel-id-input" autocomplete="off">
          <button type="button" id="channelSearchBtn" class="secondary small">${t('channel.search') || '検索'}</button>
        </div>
        <div class="channel-search-results d-none" id="channelSearchResults"></div>
        <details class="channel-id-advanced">
          <summary>${t('channel.add_by_id') || 'IDで追加'}</summary>
          <div class="channel-join-box channel-join-box-nested">
            <input type="text" id="channelIdInput" placeholder="${t('channel.id_placeholder') || 'hex / nevent'}" class="channel-id-input" autocomplete="off">
            <button type="button" id="channelJoinBtn" class="secondary small">${t('channel.add') || '追加'}</button>
          </div>
        </details>
      </div>
      <div class="channel-main-view" id="channelMainView">
        <div class="channel-empty-state" id="channelEmptyState">
          <p class="muted">${t('channel.empty_hint') || 'チャンネルを選択するか、検索して参加してください。'}</p>
        </div>
        <div class="channel-chat-container d-none" id="channelChatContainer">
          <div class="channel-chat-header">
            <button type="button" id="channelBackToListBtn" class="secondary small channel-back-btn">${t('channel.back_to_list') || t('channel.back') || '一覧'}</button>
            <div class="channel-header-info">
              <div class="channel-title-row">
                <h4 id="channelTitle">${t('tabs.channels') || 'チャンネル'}</h4>
                <div class="channel-title-actions">
                  <button type="button" id="channelMetaEditBtn" class="secondary micro-btn d-none" title="${t('channel.meta.edit') || '編集'}">${t('channel.meta.edit') || '編集'}</button>
                  <button type="button" id="channelInfoBtn" class="secondary micro-btn" title="${t('channel.info.open') || '情報'}">${t('channel.info.open') || '情報'}</button>
                  <button type="button" id="channelPinBtn" class="secondary micro-btn" title="${t('channel.pin_to_tab') || 'タブにピン留め'}">${renderIconHtml('pin', { className: 'icon icon-sm' })}</button>
                </div>
              </div>
            </div>
          </div>
          <div class="channel-messages" id="channelMessages"></div>
        </div>
      </div>
    </div>
  `;

  bindEhagakiButtonIntegration();
  bindPublicChatsUpdatedListener();

  const refreshBtn = container.querySelector('#channelRefreshBtn');
  if (refreshBtn) {
    refreshBtn.onclick = () => {
      clearChannelSearchResults();
      loadChannelList();
    };
  }

  const createBtn = container.querySelector('#channelCreateBtn');
  if (createBtn) {
    createBtn.onclick = () => {
      const st = getState();
      if (!st || !getPubkey()) return;
      import('./channel-creator.js').then((mod) => {
        if (mod && typeof mod.openChannelCreateModal === 'function') {
          mod.openChannelCreateModal(st, {
            onCreated: async ({ rootId }) => {
              joinChannelLocally(rootId, { publicRootIds: _lastPublicRootIds });
              await selectChannel(rootId);
              loadChannelList().catch(() => {});
            },
          });
        }
      }).catch((err) => {
        console.warn('[channel-ui] channel-creator load failed', err);
      });
    };
  }

  const editListBtn = container.querySelector('#channelEditListBtn');
  if (editListBtn) {
    editListBtn.onclick = () => {
      const st = getState();
      if (!st || !getPubkey()) return;
      import('./public-chats-editor.js').then((mod) => {
        if (mod && typeof mod.openPublicChatsEditor === 'function') {
          mod.openPublicChatsEditor(st, {
            onSaved: () => { loadChannelList(); },
          });
        }
      }).catch((err) => {
        console.warn('[channel-ui] public-chats-editor load failed', err);
      });
    };
  }

  const metaEditBtn = container.querySelector('#channelMetaEditBtn');
  if (metaEditBtn) {
    metaEditBtn.onclick = () => {
      if (!_activeRootId) return;
      const st = getState();
      if (!st || !getPubkey()) return;
      import('./channel-meta-editor.js').then((mod) => {
        if (mod && typeof mod.openChannelMetaEditor === 'function') {
          mod.openChannelMetaEditor(st, _activeRootId, {
            onSaved: ({ rootId, profile }) => {
              if (_activeRootId !== rootId) return;
              _activeChannelProfile = profile || null;
              const titleEl = _containerEl && _containerEl.querySelector('#channelTitle');
              const name = (profile && profile.name) || shortenChannelEventId(rootId);
              if (titleEl) titleEl.textContent = `# ${name}`;
              applyChannelComposerTarget(rootId, { name, relays: profile && profile.relays });
              loadChannelList();
            },
          });
        }
      }).catch((err) => {
        console.warn('[channel-ui] channel-meta-editor load failed', err);
      });
    };
  }

  const infoBtn = container.querySelector('#channelInfoBtn');
  if (infoBtn) {
    infoBtn.onclick = () => openChannelInfoModal();
  }

  const pinBtn = container.querySelector('#channelPinBtn');
  if (pinBtn) {
    pinBtn.onclick = () => {
      if (!_activeRootId) return;
      const sm = _settingsManagerRef || (typeof getSettingsManager === 'function' ? getSettingsManager() : null);
      if (!sm) return;
      const isPinned = isChannelTabPinned(sm, _activeRootId);
      const name = (_activeChannelProfile && _activeChannelProfile.name) || shortenChannelEventId(_activeRootId);
      if (isPinned) {
        removeChannelTab(sm, _activeRootId);
        showToast(t('channel.unpinned_toast') || 'チャンネルのピン留めを解除しました');
      } else {
        const rootIdToPin = _activeRootId;
        const relaysToPin = (_activeChannelProfile && _activeChannelProfile.relays) || [];

        clearActiveChannelView();

        addChannelTab(sm, {
          rootId: rootIdToPin,
          name,
          relays: relaysToPin
        });
        showToast(t('channel.pinned_toast') || 'チャンネルをタブに追加しました');
      }
      updatePinButtonState(_activeRootId);
    };
  }

  window.addEventListener('tabsRebuilt', () => {
    if (_activeRootId) updatePinButtonState(_activeRootId);
  });

  bindChannelInfoModal();

  const searchBtn = container.querySelector('#channelSearchBtn');
  const searchInput = container.querySelector('#channelSearchInput');
  if (searchBtn) searchBtn.onclick = () => handleChannelSearch();
  if (searchInput) {
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (e.isComposing || e.keyCode === 229) return;
        handleChannelSearch();
      }
    });
  }

  const joinBtn = container.querySelector('#channelJoinBtn');
  if (joinBtn) joinBtn.onclick = handleJoinChannelById;

  updateSidebarAuthUI(container);

  if (_activeRootId) {
    selectChannel(_activeRootId);
  } else {
    loadChannelList();
  }
}

function bindChannelInfoModal() {
  const modal = document.getElementById('channelInfoModal');
  if (!modal || modal.dataset.bound === '1') return;
  modal.dataset.bound = '1';
  const close = () => { modal.hidden = true; };
  const closeBtn = document.getElementById('channelInfoClose');
  const okBtn = document.getElementById('channelInfoOkBtn');
  if (closeBtn) closeBtn.onclick = close;
  if (okBtn) okBtn.onclick = close;
  modal.onclick = (e) => {
    if (e.target === modal) close();
  };
}

function isLocalOnlyChannel(rootId) {
  const id = rootId ? String(rootId).toLowerCase() : '';
  if (!id) return false;
  if (_lastPublicRootIds.includes(id)) return false;
  return getCustomJoinedChannels().includes(id);
}

function openCreatorProfileModal(pubkey) {
  if (!pubkey) return;
  try {
    if (typeof window !== 'undefined' && typeof window.showProfileModalProxy === 'function') {
      window.showProfileModalProxy(pubkey);
    } else {
      import('../profile/profile-modal.js').then((mod) => {
        if (mod && typeof mod.showProfileModal === 'function') {
          mod.showProfileModal(getState(), pubkey, getNip19());
        }
      }).catch(() => {});
    }
  } catch (_e) {}
}

function renderChannelCreatorHtml(creatorPubkey, state) {
  const headerHtml = `<div class="muted text-sm mb-4">${t('channel.info.creator') || '作成者'}</div>`;
  if (!creatorPubkey) {
    return `
      ${headerHtml}
      <div class="muted text-sm" id="channelInfoCreatorStatus">${t('channel.info.loading_creator') || '読み込み中...'}</div>
    `;
  }

  const nip19 = getNip19();
  const names = state
    ? displayNameWithUsername(state, creatorPubkey, nip19, { noTruncate: true })
    : { main: shortenChannelEventId(creatorPubkey), sub: '' };

  let avatarUrl = '';
  if (state && state.profiles) {
    const prof = state.profiles.get(creatorPubkey);
    if (prof && prof.picture) {
      avatarUrl = sanitizeUrlCandidate(prof.picture) || '';
    }
  }

  const avatarHtml = avatarUrl
    ? `<img src="${escapeHtml(avatarUrl)}" alt="avatar" class="channel-info-creator-avatar" loading="lazy" />`
    : `<div class="channel-info-creator-avatar" style="display:flex;align-items:center;justify-content:center;background:var(--border);color:var(--muted);">${renderIconHtml('user', { className: 'icon' })}</div>`;

  const mainName = state ? renderDisplayNameHtml(state, creatorPubkey, names.main || shortenChannelEventId(creatorPubkey)) : replaceBadgeEmoji(escapeHtml(names.main || shortenChannelEventId(creatorPubkey)));
  const subName = names.sub ? '@' + (state ? renderDisplayNameHtml(state, creatorPubkey, names.sub) : escapeHtml(names.sub)) : '';

  return `
    ${headerHtml}
    <div class="channel-info-creator-row" id="channelInfoCreatorRow" data-pubkey="${escapeHtml(creatorPubkey)}">
      ${avatarHtml}
      <div class="channel-info-creator-names">
        <span class="channel-info-creator-main">${mainName}</span>
        ${subName ? `<span class="channel-info-creator-sub">${subName}</span>` : ''}
      </div>
    </div>
  `;
}

function openChannelInfoModal() {
  const modal = document.getElementById('channelInfoModal');
  const contentEl = document.getElementById('channelInfoContent');
  const titleEl = document.getElementById('channelInfoTitle');
  if (!modal || !contentEl || !_activeRootId) return;

  const rootId = _activeRootId;
  const state = getState();
  const profile = _activeChannelProfile || {};
  const name = profile.name || shortenChannelEventId(rootId);
  if (titleEl) titleEl.textContent = `# ${name}`;

  const renderModal = (curProfile, rootEv) => {
    if (_activeRootId !== rootId) return;
    const about = (curProfile.about && String(curProfile.about).trim()) || '';
    const rawPicture = (curProfile.picture && String(curProfile.picture).trim()) || '';
    const safePicture = rawPicture ? sanitizeUrlCandidate(rawPicture) : null;
    const relays = Array.isArray(curProfile.relays) ? curProfile.relays : [];
    const localOnly = isLocalOnlyChannel(rootId);
    const creatorPubkey = (rootEv && typeof rootEv.pubkey === 'string') ? rootEv.pubkey : null;

    const aboutHtml = about
      ? linkifyText(about, [], { inlineMedia: false })
      : `<span class="muted">${t('channel.info.empty_about') || '説明はありません'}</span>`;

    contentEl.innerHTML = `
      <div class="channel-info-section">
        <div class="muted text-sm mb-4">${t('channel.info.id') || 'チャンネルID'}</div>
        <div class="channel-info-id-row">
          <code class="channel-info-id" id="channelInfoIdText">${escapeText(rootId)}</code>
          <button type="button" class="secondary micro-btn channel-info-copy-nevent" id="channelInfoCopyNevent">${t('channel.info.copy_nevent') || 'neventをコピー'}</button>
        </div>
        ${localOnly ? `<div class="channel-info-local-notice muted">${t('channel.info.local_notice') || 'kind:10005 に未反映（この端末のみの参加です）'}</div>` : ''}
      </div>
      <div class="channel-info-section mt-16">
        <div class="muted text-sm mb-4">${t('channel.meta.about') || '説明'}</div>
        <div class="text-sm channel-info-about" id="channelInfoAbout">${aboutHtml}</div>
      </div>
      <div class="channel-info-section mt-16" id="channelInfoCreatorSection">
        ${renderChannelCreatorHtml(creatorPubkey, state)}
      </div>
      ${safePicture ? `
      <div class="channel-info-section mt-16">
        <div class="muted text-sm mb-4">${t('channel.info.picture') || t('channel.meta.picture') || '画像'}</div>
        <div class="channel-info-picture-wrap">
          <img src="${escapeHtml(safePicture)}" alt="Channel picture" class="channel-info-picture" loading="lazy" />
        </div>
      </div>` : ''}
      <div class="channel-info-section mt-16">
        <div class="muted text-sm mb-4">${t('channel.meta.relays') || 'リレー'}</div>
        ${relays.length
          ? `<div class="channel-relays-list">${relays.map((r) => `<span class="channel-relay-badge">${renderIconHtml('antenna', { className: 'icon icon-sm icon-inline' })}${escapeText(r)}</span>`).join(' ')}</div>`
          : `<div class="muted text-sm">${t('channel.info.empty_relays') || 'リレー指定はありません'}</div>`}
      </div>
    `;

    const copyNeventBtn = contentEl.querySelector('#channelInfoCopyNevent');
    if (copyNeventBtn) {
      copyNeventBtn.onclick = async () => {
        const nevent = encodeEventToNevent(
          rootEv || { id: rootId, kind: 40, pubkey: creatorPubkey || undefined },
          state,
          getNip19()
        );
        if (!nevent) return;
        try {
          await navigator.clipboard.writeText(nevent);
          showToast(t('json.copy_nevent.done') || 'neventをコピーしました', { type: 'success' });
        } catch (_err) { }
      };
    }

    const creatorRow = contentEl.querySelector('#channelInfoCreatorRow');
    if (creatorRow) {
      const pk = creatorRow.getAttribute('data-pubkey');
      if (pk) {
        creatorRow.onclick = () => openCreatorProfileModal(pk);
      }
    }

    const imgEl = contentEl.querySelector('.channel-info-picture');
    if (imgEl && safePicture) {
      imgEl.onclick = () => {
        try {
          showMediaViewer(safePicture, 'image');
        } catch (_e) {}
      };
    }

    if (creatorPubkey && state) {
      const prof = state.profiles ? state.profiles.get(creatorPubkey) : null;
      if (!prof || (!prof.loaded && !prof.loading)) {
        loadProfile(state, creatorPubkey).then(() => {
          if (_activeRootId === rootId && !modal.hidden) {
            const creatorSection = contentEl.querySelector('#channelInfoCreatorSection');
            if (creatorSection) {
              creatorSection.innerHTML = renderChannelCreatorHtml(creatorPubkey, state);
              const newCreatorRow = creatorSection.querySelector('#channelInfoCreatorRow');
              if (newCreatorRow) {
                newCreatorRow.onclick = () => openCreatorProfileModal(creatorPubkey);
              }
            }
          }
        }).catch(() => {});
      }
    }
    setupMediaLinkHandlers(contentEl);
    updateNostrNpubLinks(contentEl);
  };

  renderModal(profile, _activeRootEvent);
  modal.hidden = false;

  fetchChannelMetadata(state, rootId).then((meta) => {
    if (_activeRootId !== rootId) return;
    if (meta && meta.rootEvent) {
      _activeRootEvent = meta.rootEvent;
      const latestProfile = extractChannelProfileFields(meta.rootEvent, meta.metaEvent);
      _activeChannelProfile = latestProfile;
      const curName = latestProfile.name || meta.label || shortenChannelEventId(rootId);
      if (titleEl) titleEl.textContent = `# ${curName}`;
      renderModal(latestProfile, meta.rootEvent);
    } else if (!_activeRootEvent) {
      const creatorSection = contentEl.querySelector('#channelInfoCreatorSection');
      if (creatorSection) {
        creatorSection.innerHTML = `
          <div class="muted text-sm mb-4">${t('channel.info.creator') || '作成者'}</div>
          <div class="muted text-sm">${t('channel.info.unknown_creator') || '作成者不明'}</div>
        `;
      }
    }
  }).catch(() => {
    if (_activeRootId === rootId && !_activeRootEvent) {
      const creatorSection = contentEl.querySelector('#channelInfoCreatorSection');
      if (creatorSection) {
        creatorSection.innerHTML = `
          <div class="muted text-sm mb-4">${t('channel.info.creator') || '作成者'}</div>
          <div class="muted text-sm">${t('channel.info.unknown_creator') || '作成者不明'}</div>
        `;
      }
    }
  });
}

function bindPublicChatsUpdatedListener() {
  if (_publicChatsListenerBound || typeof window === 'undefined') return;
  _publicChatsListenerBound = true;
  window.addEventListener('publicChatsUpdated', () => {
    loadChannelList();
  });
}

function getState() {
  return _stateRef || (typeof window !== 'undefined' ? window.__nostrState : null);
}

function getPubkey() {
  const state = getState();
  return (state && state.pubkey) || (typeof localStorage !== 'undefined' ? localStorage.getItem('pubkey') : null);
}

function getCachedChannelEntries(pubkey) {
  try {
    migrateUnscopedUiKey(CHANNEL_LIST_CACHE_KEY, pubkey);
    const raw = localStorage.getItem(scopedUiKey(CHANNEL_LIST_CACHE_KEY, pubkey));
    return raw ? JSON.parse(raw) : null;
  } catch (_e) { return null; }
}

function updateSidebarAuthUI(container = _containerEl) {
  if (!container) return;
  const isLogged = !!normalizePubkey(getPubkey());

  const createBtn = container.querySelector('#channelCreateBtn');
  const editListBtn = container.querySelector('#channelEditListBtn');
  const refreshBtn = container.querySelector('#channelRefreshBtn');
  const statusEl = container.querySelector('#channelListStatus');

  if (createBtn) createBtn.classList.toggle('d-none', !isLogged);
  if (editListBtn) editListBtn.classList.toggle('d-none', !isLogged);
  if (refreshBtn) refreshBtn.classList.toggle('d-none', !isLogged);
  if (!isLogged && statusEl && (statusEl.textContent === (t('channel.loading') || '読み込み中...') || statusEl.textContent === (t('channel.loading_list') || 'チャンネル一覧を読み込み中...'))) {
    statusEl.textContent = '';
  }
}

function rememberPublicRootIds(entries, options = {}) {
  _lastPublicRootIds = (entries || [])
    .map(e => (e && e.rootId ? String(e.rootId).toLowerCase() : null))
    .filter(Boolean);
  if (options.prune) {
    pruneExcludedPublicChatIds(_lastPublicRootIds, { allowEmpty: options.allowEmpty === true });
  }
}

/**
 * チャンネルリスト項目の描画ヘルパー
 */
function renderChannelListItems(listEl, statusEl, publicEntries, options = {}) {
  if (!listEl) return [];
  rememberPublicRootIds(publicEntries, options);
  const items = mergeChannelMembership(publicEntries);

  if (statusEl && options.updateStatus !== false) {
    statusEl.textContent = items.length
      ? (t('channel.joined_count') || '参加中: {count}件').replace('{count}', String(items.length))
      : (t('channel.none_joined') || '参加中のチャンネルがありません');
  }

  listEl.innerHTML = '';
  items.forEach(entry => {
    const row = document.createElement('div');
    row.className = 'channel-list-item-row';

    const itemBtn = document.createElement('button');
    itemBtn.type = 'button';
    itemBtn.className = 'channel-list-item';
    if (_activeRootId === entry.rootId) itemBtn.classList.add('active');
    itemBtn.dataset.rootId = entry.rootId;

    const label = entry.label || shortenChannelEventId(entry.rootId);
    const localBadge = entry.source === 'custom'
      ? `<span class="channel-item-badge channel-item-badge--local" title="${t('channel.info.local_notice') || ''}">${t('channel.local_only') || '端末のみ'}</span>`
      : '';
    itemBtn.innerHTML = `
      <span class="channel-item-name"># ${label}</span>
      <span class="channel-item-badges">
        ${entry.isPrivate ? `<span class="channel-item-badge">${renderIconHtml('lock', { className: 'icon icon-sm' })}</span>` : ''}
        ${localBadge}
      </span>
    `;
    itemBtn.onclick = () => selectChannel(entry.rootId);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'channel-list-remove secondary micro-btn';
    removeBtn.title = t('channel.leave') || 'リストから削除';
    removeBtn.setAttribute('aria-label', t('channel.leave') || 'リストから削除');
    removeBtn.textContent = '×';
    removeBtn.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      handleLeaveChannel(entry.rootId);
    };

    row.appendChild(itemBtn);
    row.appendChild(removeBtn);
    listEl.appendChild(row);

    if (!entry.label) {
      const rootId = entry.rootId;
      const pubkeyAtRender = normalizePubkey(getPubkey());
      const applyLabel = (label) => {
        if (!label || !itemBtn.isConnected) return;
        if (normalizePubkey(getPubkey()) !== pubkeyAtRender) return;
        const nameSpan = itemBtn.querySelector('.channel-item-name');
        if (nameSpan) nameSpan.textContent = `# ${label}`;
        if (typeof options.onLabel === 'function') options.onLabel(rootId, label);
      };
      fetchChannelMetadata(getState(), rootId, { onLabel: applyLabel }).then((meta) => {
        if (meta && meta.label) applyLabel(meta.label);
      }).catch(() => {});
    }
  });

  if (!_activeRootId) {
    hideComposerForUnselectedChannel();
  }
  return items;
}

/**
 * 一覧画面へ戻る。投稿先チャンネルはクリアし、投稿窓は出さない。
 */
function returnToChannelList(options = {}) {
  unsubscribeAllChannelFeeds();
  _activeRootId = null;
  _activeChannelContext = null;
  _activeChannelProfile = null;
  _activeRootEvent = null;
  _channelNeedsReload = false;
  if (options.forgetLast) {
    try { localStorage.removeItem(scopedUiKey(LAST_ACTIVE_CHANNEL_KEY)); } catch (_e) {}
  }

  if (!_containerEl) {
    hideComposerForUnselectedChannel();
    return;
  }

  const wrapper = _containerEl.querySelector('.channel-portal-wrapper');
  if (wrapper) wrapper.classList.remove('show-chat');
  const emptyState = _containerEl.querySelector('#channelEmptyState');
  const chatContainer = _containerEl.querySelector('#channelChatContainer');
  const msgsEl = _containerEl.querySelector('#channelMessages');
  if (emptyState) emptyState.classList.remove('d-none');
  if (chatContainer) chatContainer.classList.add('d-none');
  if (msgsEl) {
    msgsEl.dataset.channelRootId = '';
    msgsEl.__channelFeedGen = (msgsEl.__channelFeedGen || 0) + 1;
    delete msgsEl.__channelEventsMap;
    msgsEl.innerHTML = '';
  }

  const items = _containerEl.querySelectorAll('.channel-list-item');
  items.forEach(it => it.classList.remove('active'));

  hideComposerForUnselectedChannel();
}

function clearActiveChannelView() {
  returnToChannelList({ forgetLast: true });
}

function clearChannelSearchResults() {
  _searchSeq += 1;
  if (!_containerEl) return;
  const searchInput = _containerEl.querySelector('#channelSearchInput');
  const resultsEl = _containerEl.querySelector('#channelSearchResults');
  if (searchInput) searchInput.value = '';
  if (resultsEl) {
    resultsEl.classList.add('d-none');
    resultsEl.innerHTML = '';
  }
}

/**
 * チャンネルビューのリロード（リレー再接続・ソフトリロード時など）
 * 開いているチャンネルがあれば一覧に戻さずフィードを再取得する
 */
export function reloadChannelView(state = null) {
  if (state) _stateRef = state;
  if (!_containerEl) return;

  if (!_containerEl.querySelector('.channel-portal-wrapper')) {
    initChannelView(_containerEl, getState(), _settingsManagerRef);
    return;
  }

  clearChannelSearchResults();

  const wrapper = _containerEl.querySelector('.channel-portal-wrapper');
  const isChatOpen = wrapper && wrapper.classList.contains('show-chat') && _activeRootId;

  if (isChatOpen) {
    refreshActiveChannelFeed();
    loadChannelList().catch(() => {});
  } else if (_activeRootId) {
    selectChannel(_activeRootId);
    loadChannelList().catch(() => {});
  } else {
    _channelListLoadGen += 1;
    loadChannelList().catch(() => {});
  }
}

/**
 * アクティブなチャンネルのフィードを再取得
 */
export function refreshActiveChannelFeed() {
  if (!_activeRootId || !_containerEl) return;
  const msgsEl = _containerEl.querySelector('#channelMessages');
  if (!msgsEl) return;
  msgsEl.dataset.channelRootId = _activeRootId;
  msgsEl.__channelFeedGen = (msgsEl.__channelFeedGen || 0) + 1;
  delete msgsEl.__channelEventsMap;
  msgsEl.innerHTML = `<div class="muted p-12 text-center">${t('channel.loading_messages') || 'メッセージを読み込み中...'}</div>`;
  if (!_feedPaused) {
    _channelNeedsReload = false;
    subscribeChannelFeed(_activeRootId, getState(), msgsEl, _settingsManagerRef || (typeof getSettingsManager === 'function' ? getSettingsManager() : null));
  } else {
    _channelNeedsReload = true;
  }
}

/**
 * アカウント切替時に前アカウントの一覧／フィードを捨てて再読込
 */
export function resetChannelViewForAccount(state = null) {
  if (state) _stateRef = state;
  _channelListLoadGen += 1;
  _lastPublicRootIds = [];
  returnToChannelList({ forgetLast: false });
  clearChannelSearchResults();
  if (_containerEl) {
    const listEl = _containerEl.querySelector('#channelList');
    const statusEl = _containerEl.querySelector('#channelListStatus');
    if (listEl) listEl.innerHTML = '';
    const pubkey = normalizePubkey(getPubkey());
    if (statusEl) {
      statusEl.textContent = pubkey ? (t('channel.loading_list') || 'チャンネル一覧を読み込み中...') : '';
    }
    loadChannelList().catch(() => {});
  }
}

if (typeof window !== 'undefined' && typeof document !== 'undefined'
  && typeof document.addEventListener === 'function' && !window.__nokakoiChannelBackBound) {
  window.__nokakoiChannelBackBound = true;
  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest && e.target.closest('#channelBackToListBtn');
    if (!btn) return;
    e.preventDefault();
    e.stopPropagation();
    returnToChannelList();
  }, true);
}

function isChannelsTabActive() {
  try {
    const activeTabBtn = document.querySelector('.tabs .tab.active');
    return !!(activeTabBtn && activeTabBtn.dataset.tab === 'channels');
  } catch (_e) {
    return false;
  }
}

function applyChannelComposerTarget(rootId, info = {}) {
  if (!rootId || _feedPaused || _activeRootId !== rootId || !isChannelsTabActive()) return;
  const wrapper = _containerEl && _containerEl.querySelector('.channel-portal-wrapper');
  if (!wrapper || !wrapper.classList.contains('show-chat')) return;
  setChannelTarget({ rootId, name: info.name || shortenChannelEventId(rootId), relays: info.relays });
  revealComposerForSelectedChannel();
}

/**
 * チャンネルタブがアクティブになった際の投稿窓状態同期
 */
export function syncChannelComposerState() {
  if (!isChannelsTabActive()) return;
  updatePinButtonState(_activeRootId);
  const rootId = _activeRootId;
  if (rootId) {
    fetchChannelMetadata(getState(), rootId).then(meta => {
      const profile = extractChannelProfileFields(meta.rootEvent, meta.metaEvent);
      const name = profile.name || meta.label || shortenChannelEventId(rootId);
      applyChannelComposerTarget(rootId, { name, relays: profile.relays });
    }).catch(() => {
      applyChannelComposerTarget(rootId, { name: shortenChannelEventId(rootId) });
    });
  } else {
    hideComposerForUnselectedChannel();
  }
}

export function pauseChannelSubscriptions() {
  _feedPaused = true;
  if (_activeRootId) {
    unsubscribeChannelFeed(_activeRootId);
  }
}

export function resumeChannelSubscriptions() {
  _feedPaused = false;
  if (!_activeRootId || !_containerEl) return;
  const wrapper = _containerEl.querySelector('.channel-portal-wrapper');
  if (!wrapper || !wrapper.classList.contains('show-chat')) {
    _channelNeedsReload = false;
    selectChannel(_activeRootId);
    return;
  }
  const msgsEl = _containerEl.querySelector('#channelMessages');
  if (msgsEl) {
    const shouldResume = !_channelNeedsReload;
    _channelNeedsReload = false;
    subscribeChannelFeed(
      _activeRootId,
      getState(),
      msgsEl,
      _settingsManagerRef || (typeof getSettingsManager === 'function' ? getSettingsManager() : null),
      { resume: shouldResume }
    );
  }
}

/**
 * NIP-51 Public chats (kind 10005) および追加されたチャンネルリストをロード
 */
export async function loadChannelList() {
  if (!_containerEl) return;
  updateSidebarAuthUI(_containerEl);

  const listEl = _containerEl.querySelector('#channelList');
  const statusEl = _containerEl.querySelector('#channelListStatus');
  if (!listEl) return;

  const pubkey = normalizePubkey(getPubkey());
  const loadGen = ++_channelListLoadGen;
  const isCurrentLoad = () => (
    loadGen === _channelListLoadGen
    && normalizePubkey(getPubkey()) === pubkey
  );
  const cacheKey = scopedUiKey(CHANNEL_LIST_CACHE_KEY, pubkey);
  const cached = getCachedChannelEntries(pubkey);

  if (!pubkey) {
    const items = renderChannelListItems(listEl, statusEl, [], {
      prune: false,
      updateStatus: false,
    });
    if (statusEl) {
      if (items.length) {
        statusEl.textContent = (t('channel.joined_count') || '参加中: {count}件').replace('{count}', String(items.length));
      } else {
        statusEl.textContent = '';
      }
    }
    return;
  }

  const labelMap = new Map();
  for (const entry of Array.isArray(cached) ? cached : []) {
    if (!entry || !entry.rootId || !entry.label) continue;
    labelMap.set(String(entry.rootId).toLowerCase(), entry.label);
  }

  const rememberLabel = (rootId, label) => {
    const id = String(rootId || '').toLowerCase();
    const name = String(label || '').trim();
    if (!id || !name) return;
    labelMap.set(id, name);
    try {
      const raw = localStorage.getItem(cacheKey);
      if (!raw) return;
      const stored = JSON.parse(raw);
      if (!Array.isArray(stored)) return;
      let changed = false;
      for (const entry of stored) {
        if (!entry || String(entry.rootId || '').toLowerCase() !== id || entry.label === name) continue;
        entry.label = name;
        changed = true;
      }
      if (changed) localStorage.setItem(cacheKey, JSON.stringify(stored));
    } catch (_e) {}
  };

  const withKnownLabels = (entries) => (entries || []).map((entry) => {
    if (!entry || entry.label) return entry;
    const id = String(entry.rootId || '').toLowerCase();
    let cachedLabel = null;
    try {
      cachedLabel = getChannelLabelFromCache(getState(), entry.rootId) || null;
    } catch (_e) { /* メモリ上に表示名が無くても一覧は出す */ }
    const label = labelMap.get(id) || cachedLabel;
    return label ? { ...entry, label } : entry;
  });

  let bestCreatedAt = -1;
  let hasPainted = false;

  const applySnapshot = (result) => {
    if (!isCurrentLoad() || !result || !Array.isArray(result.entries)) return;
    if (result.event) {
      const createdAt = Number(result.event.created_at) || 0;
      if (createdAt < bestCreatedAt) return;
      if (createdAt === bestCreatedAt && result.partial) return;
      bestCreatedAt = createdAt;
    } else if (bestCreatedAt >= 0) {
      return;
    }

    const entries = withKnownLabels(result.entries);
    if (!result.partial) {
      try {
        localStorage.setItem(cacheKey, JSON.stringify(entries));
      } catch (_e) {}
    }
    renderChannelListItems(listEl, statusEl, entries, {
      prune: !!result.event && !result.partial,
      allowEmpty: !!result.event && !result.partial,
      onLabel: rememberLabel,
    });
    hasPainted = true;
  };

  if (Array.isArray(cached) && cached.length) {
    renderChannelListItems(listEl, statusEl, cached, {
      prune: false,
      onLabel: rememberLabel,
    });
    hasPainted = true;
  } else if (statusEl) {
    statusEl.textContent = t('channel.loading_list') || 'チャンネル一覧を読み込み中...';
  }

  try {
    const state = getState();
    if (state && pubkey) {
      const result = await fetchPublicChatsEntries(state, pubkey, {
        maxEntries: 40,
        resolveChannels: false,
        onUpdate: applySnapshot,
      });
      if (!isCurrentLoad()) return;
      if (result && Array.isArray(result.entries)) {
        applySnapshot(result);
      } else {
        throw new Error('Invalid public chats response');
      }
    }
  } catch (err) {
    if (!isCurrentLoad()) return;
    console.warn('[channel-ui] fetchPublicChatsEntries error', err);
    if (statusEl) statusEl.textContent = t('channel.load_failed') || 'チャンネル一覧の取得に失敗しました';
    if (!hasPainted) listEl.innerHTML = '';
  }
}

async function handleChannelSearch() {
  if (!_containerEl) return;
  const inputEl = _containerEl.querySelector('#channelSearchInput');
  const resultsEl = _containerEl.querySelector('#channelSearchResults');
  if (!inputEl || !resultsEl) return;

  const query = (inputEl.value || '').trim();
  const seq = ++_searchSeq;
  resultsEl.classList.remove('d-none');
  resultsEl.innerHTML = `<div class="muted text-sm p-8">${t('channel.searching') || '検索中...'}</div>`;

  const paintResults = (results, mode, namesPending) => {
    if (seq !== _searchSeq) return;
    if (!results.length) {
      const emptyMsg = mode === 'browse'
        ? (t('channel.browse_empty') || '直近のチャンネルを取得できませんでした。IDで追加するか、キーワードを変えてください。')
        : (t('channel.search_empty') || '該当するチャンネルが見つかりません');
      resultsEl.innerHTML = `<div class="muted text-sm p-8">${emptyMsg}</div>`;
      return;
    }

    const header = document.createElement('div');
    header.className = 'muted text-xs p-8 channel-search-header';
    if (mode === 'browse' && namesPending) {
      header.textContent = t('channel.browse_names_pending') || '直近のチャンネル（名前を取得中...）';
    } else if (mode === 'browse') {
      header.textContent = t('channel.browse_header') || '直近のチャンネル';
    } else if (namesPending) {
      header.textContent = t('channel.search_names_pending') || '検索結果（名前を取得中...）';
    } else {
      header.textContent = t('channel.search_header') || '検索結果';
    }

    resultsEl.innerHTML = '';
    resultsEl.appendChild(header);
    results.forEach((item) => {
      const row = document.createElement('div');
      row.className = 'channel-search-result-item';

      const meta = document.createElement('div');
      meta.className = 'channel-search-result-meta';
      meta.innerHTML = `
        <div class="channel-search-result-name"># ${escapeText(item.name || shortenChannelEventId(item.rootId))}</div>
        <div class="muted text-xs channel-search-result-about">${escapeText(item.about || shortenChannelEventId(item.rootId))}</div>
      `;

      const addBtn = document.createElement('button');
      addBtn.type = 'button';
      addBtn.className = 'secondary small';
      addBtn.textContent = t('channel.add') || '追加';
      addBtn.onclick = async () => {
        addBtn.disabled = true;
        try {
          joinChannelLocally(item.rootId, { publicRootIds: _lastPublicRootIds });
          resultsEl.classList.add('d-none');
          resultsEl.innerHTML = '';
          inputEl.value = '';
          await loadChannelList();
          selectChannel(item.rootId);
        } finally {
          addBtn.disabled = false;
        }
      };

      row.appendChild(meta);
      row.appendChild(addBtn);
      resultsEl.appendChild(row);
    });
  };

  try {
    await searchChannels(getState(), query, {
      limit: 20,
      onUpdate: ({ results, mode, settled, namesPending }) => {
        if (!results.length && !settled) return;
        paintResults(results, mode, !!namesPending && !settled);
      },
    });
  } catch (err) {
    if (seq !== _searchSeq) return;
    console.warn('[channel-ui] search failed', err);
    resultsEl.innerHTML = `<div class="text-danger text-sm p-8">${t('channel.search_failed') || '検索に失敗しました'}</div>`;
  }
}

function escapeText(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function bindEhagakiButtonIntegration() {
  if (_ehagakiBound) return;
  _ehagakiBound = true;
  const btn = document.getElementById('ehagakiBtn');
  if (!btn) return;
  btn.addEventListener('click', async (e) => {
    const activeTabBtn = document.querySelector('.tabs .tab.active');
    if (activeTabBtn && activeTabBtn.dataset.tab === 'channels' && _activeRootId) {
      try {
        let ctx = _activeChannelContext;
        if (!ctx) {
          ctx = await buildChannelEmbedContext(getState(), _activeRootId);
        }
        if (ctx) {
          e.preventDefault();
          e.stopPropagation();
          await openEhagakiWithChannel(ctx);
        }
      } catch (err) {
        console.warn('[channel-ui] Failed to open ehagaki with channel context', err);
      }
    }
  }, true);
}

function updatePinButtonState(rootId) {
  if (!_containerEl) return;
  const pinBtn = _containerEl.querySelector('#channelPinBtn');
  if (!pinBtn) return;
  if (!rootId) {
    pinBtn.classList.add('d-none');
    return;
  }
  pinBtn.classList.remove('d-none');
  const sm = _settingsManagerRef || (typeof getSettingsManager === 'function' ? getSettingsManager() : null);
  const isPinned = sm ? isChannelTabPinned(sm, rootId) : false;
  pinBtn.classList.toggle('active', isPinned);
  const titleText = isPinned ? (t('channel.unpin_from_tab') || 'ピン留め解除') : (t('channel.pin_to_tab') || 'タブにピン留め');
  pinBtn.title = titleText;
}

function updateOwnerMetaEditButton(rootEvent) {
  if (!_containerEl) return;
  const btn = _containerEl.querySelector('#channelMetaEditBtn');
  if (!btn) return;
  const myPubkey = getPubkey();
  const isOwner = !!(
    myPubkey
    && rootEvent
    && typeof rootEvent.pubkey === 'string'
    && rootEvent.pubkey.toLowerCase() === myPubkey.toLowerCase()
  );
  btn.classList.toggle('d-none', !isOwner);
}

/**
 * フィードやディープリンク等の外部からチャンネルを開く（一覧に無ければ端末のみ参加として追加）
 * options.pinTab === true または既にピン留め済みの場合は個別チャンネルタブとして開く。
 */
export async function openChannelFromExternal(rootId, state = null, options = {}) {
  const id = rootId ? String(rootId).trim().toLowerCase() : '';
  if (!/^[0-9a-f]{64}$/.test(id)) return false;

  if (state) _stateRef = state;
  if (options && options.settingsManager) _settingsManagerRef = options.settingsManager;

  if (typeof document !== 'undefined') {
    const eventModal = document.getElementById('eventModal');
    if (eventModal && !eventModal.hidden) {
      try { window.__nokakoiEventModalEvent = null; } catch (_e) { }
      eventModal.hidden = true;
    }
    const profileModal = document.getElementById('profileModal');
    if (profileModal && !profileModal.hidden) {
      const profileClose = document.getElementById('profileClose');
      if (profileClose && typeof profileClose.onclick === 'function') {
        try { profileClose.onclick(); } catch (_e) { profileModal.hidden = true; }
      } else {
        profileModal.hidden = true;
      }
    }
  }

  const alreadyListed = _lastPublicRootIds.includes(id)
    || getCustomJoinedChannels().includes(id);

  if (!alreadyListed) {
    joinChannelLocally(id, { publicRootIds: _lastPublicRootIds });
  }

  const sm = (options && options.settingsManager)
    || _settingsManagerRef
    || (typeof getSettingsManager === 'function' ? getSettingsManager() : null);

  const shouldOpenPinnedTab = !!(sm && ((options && options.pinTab === true) || isChannelTabPinned(sm, id)));
  if (shouldOpenPinnedTab) {
    const ev = options && options.event ? options.event : null;
    const profile = ev
      ? (extractChannelProfileFields(ev.kind === 40 ? ev : null, ev.kind === 41 ? ev : null) || {})
      : {};
    let initialName = profile.name || '';
    if (!initialName) {
      try {
        initialName = getChannelLabelFromCache(getState(), id) || '';
      } catch (_e) {}
    }
    const initialRelays = Array.isArray(profile.relays) ? profile.relays : [];

    if (_activeRootId === id) {
      clearActiveChannelView();
    }

    const tabPayload = {
      rootId: id,
      name: initialName,
      relays: initialRelays,
    };

    if (options && options.pinTab === true && typeof window !== 'undefined') {
      try { window.__nokakoiDeepLinkChannelTab = tabPayload; } catch (_e) {}
    }

    addChannelTab(sm, tabPayload);
    if (_containerEl) {
      loadChannelList().catch(() => {});
    }
    return true;
  }

  if (typeof document !== 'undefined') {
    try {
      const { activateTab } = await import('../../ui/setup/tab-manager.js');
      if (typeof activateTab === 'function') {
        activateTab('channels', sm, { skipFeedLifecycle: true });
      } else {
        const channelsTabBtn = document.querySelector('.tabs .tab[data-tab="channels"]');
        if (channelsTabBtn) channelsTabBtn.click();
      }
    } catch (_e) {
      const channelsTabBtn = document.querySelector('.tabs .tab[data-tab="channels"]');
      if (channelsTabBtn) channelsTabBtn.click();
    }
  }

  const feedChan = document.getElementById('feed-channels');
  if (feedChan) {
    _containerEl = feedChan;
    initChannelView(feedChan, getState(), sm);
  }
  if (!_containerEl) return false;

  // タブ切替直後でもチャット面を出す
  await selectChannel(id);
  loadChannelList().catch(() => {});
  return true;
}

/**
 * チャンネルの選択・表示切替
 */
export async function selectChannel(rootId) {
  if (!rootId || !_containerEl) return;

  unsubscribeAllChannelFeeds();

  _activeRootId = rootId;
  _feedPaused = false;
  _activeChannelContext = null;
  _activeChannelProfile = null;
  _activeRootEvent = null;
  _channelNeedsReload = false;
  try { localStorage.setItem(scopedUiKey(LAST_ACTIVE_CHANNEL_KEY), rootId); } catch (_e) {}

  buildChannelEmbedContext(getState(), rootId).then(ctx => {
    _activeChannelContext = ctx;
  }).catch(() => { _activeChannelContext = null; });

  const items = _containerEl.querySelectorAll('.channel-list-item');
  items.forEach(it => it.classList.toggle('active', it.dataset.rootId === rootId));

  const wrapper = _containerEl.querySelector('.channel-portal-wrapper');
  if (wrapper) wrapper.classList.add('show-chat');

  const emptyState = _containerEl.querySelector('#channelEmptyState');
  const chatContainer = _containerEl.querySelector('#channelChatContainer');
  if (emptyState) emptyState.classList.add('d-none');
  if (chatContainer) chatContainer.classList.remove('d-none');

  const titleEl = _containerEl.querySelector('#channelTitle');
  const msgsEl = _containerEl.querySelector('#channelMessages');
  updateOwnerMetaEditButton(null);
  updatePinButtonState(rootId);

  if (titleEl) titleEl.textContent = `# ${shortenChannelEventId(rootId)}`;
  if (msgsEl) {
    msgsEl.dataset.channelRootId = rootId;
    msgsEl.__channelFeedGen = (msgsEl.__channelFeedGen || 0) + 1;
    delete msgsEl.__channelEventsMap;
    msgsEl.innerHTML = `<div class="muted p-12 text-center">${t('channel.loading_messages') || 'メッセージを読み込み中...'}</div>`;
  }

  applyChannelComposerTarget(rootId, { name: shortenChannelEventId(rootId) });

  fetchChannelMetadata(getState(), rootId).then(meta => {
    if (_activeRootId !== rootId) return;
    const profile = extractChannelProfileFields(meta.rootEvent, meta.metaEvent);
    _activeChannelProfile = profile;
    _activeRootEvent = meta.rootEvent || null;
    const name = profile.name || meta.label || shortenChannelEventId(rootId);
    if (titleEl) titleEl.textContent = `# ${name}`;
    updateOwnerMetaEditButton(meta.rootEvent);
    updatePinButtonState(rootId);
    applyChannelComposerTarget(rootId, { name, relays: profile.relays });
  }).catch(() => {});

  if (!_feedPaused) {
    subscribeChannelFeed(rootId, getState(), msgsEl, _settingsManagerRef || (typeof getSettingsManager === 'function' ? getSettingsManager() : null));
  }
}

async function handleJoinChannelById() {
  if (!_containerEl) return;
  const inputEl = _containerEl.querySelector('#channelIdInput');
  if (!inputEl) return;

  const raw = (inputEl.value || '').trim();
  if (!raw) return;

  const rootId = resolveChannelRootIdInput(raw);
  if (!rootId) {
    alert(t('channel.invalid_id') || '有効なチャンネル ID (64桁 hex / nevent) を入力してください');
    return;
  }

  inputEl.value = '';
  joinChannelLocally(rootId, { publicRootIds: _lastPublicRootIds });
  await loadChannelList();
  selectChannel(rootId);
}

function resolveChannelDisplayName(rootId) {
  if (!rootId || !_containerEl) return shortenChannelEventId(rootId);

  // リスト上の表示名
  try {
    const itemBtn = _containerEl.querySelector(`.channel-list-item[data-root-id="${rootId}"] .channel-item-name`);
    if (itemBtn) {
      const text = (itemBtn.textContent || '').replace(/^#\s*/, '').trim();
      if (text && text !== shortenChannelEventId(rootId)) return text;
      if (text) return text;
    }
  } catch (_e) {}

  // 選択中ヘッダのタイトル
  if (_activeRootId === rootId) {
    try {
      const titleEl = _containerEl.querySelector('#channelTitle');
      const text = (titleEl && titleEl.textContent || '').replace(/^#\s*/, '').trim();
      if (text) return text;
    } catch (_e) {}
  }

  return shortenChannelEventId(rootId);
}

async function handleLeaveChannel(rootId) {
  if (!rootId) return;

  let displayName = resolveChannelDisplayName(rootId);
  try {
    const meta = await fetchChannelMetadata(getState(), rootId);
    const profile = extractChannelProfileFields(meta && meta.rootEvent, meta && meta.metaEvent);
    displayName = (profile && profile.name) || (meta && meta.label) || displayName;
  } catch (_e) {}

  const title = t('channel.leave_title') || 'チャンネルを削除';
  const message = (t('channel.leave_confirm') || '「{name}」を参加リストから削除しますか？')
    .replace('{name}', displayName);

  showConfirmModal(title, message, async () => {
    const id = String(rootId).trim().toLowerCase();
    const onPublicList = _lastPublicRootIds.includes(id);
    // 10005 にあるものだけリレーのリストから外す。端末のみはローカル削除に留める。
    leaveChannelLocally(rootId, { publicRootIds: onPublicList ? _lastPublicRootIds : [] });
    if (_activeRootId === rootId) {
      clearActiveChannelView();
    }
    if (onPublicList) {
      try {
        const res = await togglePublicChatMembership(getState(), rootId, {
          join: false,
          preserveExclusions: true,
        });
        if (!res || !res.ok) {
          showToast(t('channel.leave_publish_failed') || '参加リストの更新に失敗しました。チャンネルはリストに残っています');
        }
      } catch (_e) {
        showToast(t('channel.leave_publish_failed') || '参加リストの更新に失敗しました。チャンネルはリストに残っています');
      }
    }
    await loadChannelList();
  });
}
