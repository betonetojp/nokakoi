// ============================================================================
// プロフィールモーダル
// ============================================================================

import { $, escapeHtml, fmtTime, renderIconHtml, createIconEl, showToast } from '../../utils/utils.js';
import { sanitizeUrlCandidate } from '../../utils/sanitize-url.js';
import { subOnce, getReadRelays, relayConnect, profileIndexerRelays } from '../../core/relay.js';
import { getSimplePool, getNip19 } from '../../core/nostr-compat.js';
import { renderEvent } from '../../ui/renderer.js';
import { showJsonModal } from '../../ui/modals/json-modal.js';
import { t, applyTranslations } from '../../utils/i18n.js';
import { EVENTS_TIMEOUT, EVENTS_FETCH_LIMIT, EVENTS_MAX } from '../../config/constants.js';
import { getProfileLightningAddress } from './profile.js';
import { showZapModal } from '../../ui/modals/zap-modal.js';
import { sendZap } from '../zap/zap.js';

let currentModalPubkey = null;
let currentModalSessionId = 0;
let currentProfileMoreObserver = null;

function disconnectProfileMoreObserver() {
  if (currentProfileMoreObserver) {
    try { currentProfileMoreObserver.disconnect(); } catch (e) { }
    currentProfileMoreObserver = null;
  }
}

/**
 * プロフィールモーダルを表示
 */
export function showProfileModal(state, pubkey, nip19, settings, settingsManager, reactToEvent, replyToEvent, repostEvent) {
  const modal = $('#profileModal');
  const closeBtn = $('#profileClose');
  const content = $('#profileContent');

  if (!modal || !content) return;

  // 呼び出し側が settings や handlers を省略しても安全に動く既定値を補完
  try {
    if (!settings) settings = {};
    if (!settingsManager) {
      // settingsManager 未指定時の最小 no-op スタブ（実行時エラー回避）
      settingsManager = {
        get: function (key) {
          if (settings && typeof settings[key] !== 'undefined') {
            return settings[key];
          }
          if (key === 'showProfileBanner') return false;
          return null;
        },
        set: function () { },
        getUserReaction: function () { return null; },
        saveUserReaction: function () { },
      };
    }
    if (typeof reactToEvent !== 'function') reactToEvent = async () => { };
    if (typeof replyToEvent !== 'function') replyToEvent = async () => { };
    if (typeof repostEvent !== 'function') repostEvent = async () => { };
  } catch (e) { }

  const profileSettings = { ...(settings || {}), ignoreMuteApply: true };

  // モーダル内の固定ラベルに翻訳を適用
  try { if (typeof applyTranslations === 'function') applyTranslations(modal, true); } catch (e) { }

  // pubkeyが未指定ならlocalStorageから取得
  if (!pubkey) pubkey = localStorage.getItem('pubkey');
  if (!pubkey) return;
  if (!nip19) {
    try {
      nip19 = getNip19();
    } catch (e) { }
  }
  // キャッシュからプロフィール取得
  const profile = state.profiles.get(pubkey);

  // 基本情報表示
  const displayNameEl = $('#profileDisplayName');
  const usernameEl = $('#profileUsername');
  const npubEl = $('#profileNpub');
  const aboutEl = $('#profileAbout');
  const aboutDetailsEl = $('#profileAboutDetails');
  const metadataDetailsEl = $('#profileMetadataDetails');
  const metadataEl = $('#profileMetadata');
  const pictureEl = $('#profilePicture');
  const bannerEl = $('#profileBanner');
  const bannerContainerEl = $('#profileBannerContainer');
  const statsEl = $('#profileStats');
  const followStatusEl = $('#profileFollowStatus');

  const modalSessionId = ++currentModalSessionId;
  currentModalPubkey = pubkey;
  try { modal.dataset.pubkey = pubkey; } catch (e) { }
  const isCurrentSession = () => currentModalSessionId === modalSessionId && !modal.hidden;
  if (followStatusEl) followStatusEl.classList.add('d-none');

  // アコーディオンの初期状態（常に閉じた状態にする）
  if (aboutDetailsEl) aboutDetailsEl.open = false;
  if (metadataDetailsEl) metadataDetailsEl.open = false;

  let cachedTargetKind3 = null;

  // フォロー状態確認およびフォロー中件数取得（非同期）
  if (state) {
    const targetPubkey = pubkey;
    (async () => {
      try {
        const SimplePool = getSimplePool();
        const userRelays = getReadRelays(state.relays) || [];
        const fetchRelays = [...userRelays];
        for (const idx of profileIndexerRelays) {
          if (idx && !fetchRelays.includes(idx)) fetchRelays.push(idx);
        }
        if (!fetchRelays.length) return;

        if (!state.pool) relayConnect(state, SimplePool, () => { });

        // 相手のkind:3を取得
        const ev = await state.pool.get(fetchRelays, { kinds: [3], authors: [targetPubkey] });

        if (!isCurrentSession() || currentModalPubkey !== targetPubkey) return; // モーダル表示対象が切り替わった

        cachedTargetKind3 = ev;

        let followCount = 0;
        if (ev && Array.isArray(ev.tags)) {
          const pTags = ev.tags.filter(t => t[0] === 'p' && t[1]);
          followCount = pTags.length;

          // 自分のpubkeyが相手のkind:3に含まれているか確認
          if (state.pubkey && followStatusEl) {
            const isFollowing = pTags.some(t => t[1] === state.pubkey);
            if (isFollowing) {
              followStatusEl.classList.remove('d-none');
            }
          }
        }

        const btn = document.getElementById('profileFollowListBtn');
        if (btn && btn.isConnected) {
          btn.textContent = t('profile.follow_list_btn_count', { n: followCount }) || `フォロー一覧 (${followCount})`;
        }
      } catch (e) { }
    })();
  }

  const includeProfileReactions = (() => {
    try {
      if (settingsManager && typeof settingsManager.get === 'function') {
        return settingsManager.get('showProfileReactions') === true;
      }
    } catch (e) { }
    if (settings && typeof settings.showProfileReactions !== 'undefined') {
      return settings.showProfileReactions === true;
    }
    return false;
  })();
  const includeProfileChannel = (() => {
    try {
      if (settingsManager && typeof settingsManager.get === 'function') {
        return settingsManager.get('showProfileChannel') === true;
      }
    } catch (e) { }
    if (settings && typeof settings.showProfileChannel !== 'undefined') {
      return settings.showProfileChannel === true;
    }
    return false;
  })();
  const includeProfileRepost16 = (() => {
    try {
      if (settingsManager && typeof settingsManager.get === 'function') {
        return settingsManager.get('showProfileRepost16') === true;
      }
    } catch (e) { }
    if (settings && typeof settings.showProfileRepost16 !== 'undefined') {
      return settings.showProfileRepost16 === true;
    }
    return false;
  })();
  const profileFeedKinds = [1, 6, 1111];
  if (includeProfileReactions) profileFeedKinds.push(7);
  if (includeProfileChannel) profileFeedKinds.push(42);
  if (includeProfileRepost16) profileFeedKinds.push(16);
  const profileFeedKindSet = new Set(profileFeedKinds);


  if (displayNameEl) {
    const displayName = (profile && profile.display_name) || (profile && profile.name) || 'Unknown';
    let html = '';
    try {
      const pet = (state && state.followPetnames && state.followPetnames.get && state.followPetnames.get(pubkey)) || '';
      if (pet && String(pet).trim()) {
        html += '<span class="petname"><span class="icon petname-badge" role="img" aria-label="Badge"></span>' + escapeHtml(String(pet).trim()) + '</span>';
      }
    } catch (e) { }
    html += '<span class="profile-display-name-text" title="' + escapeHtml(displayName) + '">' + escapeHtml(displayName) + '</span>';
    try {
      displayNameEl.innerHTML = html;
    } catch (e) {
      displayNameEl.textContent = displayName;
    }
  }

  if (usernameEl) {
    // モーダルではnameがあれば必ず表示
    const name = (profile && profile.name) || '';
    if (name) {
      usernameEl.textContent = '@' + name;
      usernameEl.title = name;
      usernameEl.classList.remove('d-none');
    } else {
      usernameEl.textContent = '';
      usernameEl.removeAttribute('title');
      usernameEl.classList.add('d-none');
    }
  }

  if (npubEl) {
    if (nip19 && nip19.npubEncode) {
      try {
        const npub = nip19.npubEncode(pubkey);
        npubEl.textContent = npub;
        npubEl.title = t('profile.copy_npub') || 'クリックしてコピー';
        npubEl.onclick = async function (e) {
          if (e.target.closest('button')) return;
          try {
            await navigator.clipboard.writeText(npub);
            showToast(t('profile.npub_copied') || 'npubをコピーしました', { type: 'success' });
          } catch (_err) { }
        };

        // カスタム表示アプリへのリンクを追加
        try {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn-kind ml-8';
          const sm = window.settingsManager;
          const appTitle = (sm && typeof sm.get === 'function') ? (sm.get('eventLinkTitle') || 'lumilumi') : 'lumilumi';
          const appUrl = (sm && typeof sm.get === 'function') ? (sm.get('eventLinkUrl') || 'https://lumilumi.app/') : 'https://lumilumi.app/';

          btn.textContent = t('profile.open_eventlink', { title: appTitle });
          btn.onclick = function (e) {
            e.stopPropagation();
            const separator = appUrl.endsWith('/') ? '' : '/';
            window.open(appUrl + separator + npub, '_blank', 'noopener,noreferrer');
          };
          npubEl.appendChild(btn);
        } catch (e) { }

      } catch (e) {
        npubEl.textContent = pubkey.substring(0, 16) + '...';
        npubEl.onclick = null;
        npubEl.removeAttribute('title');
      }
    } else {
      npubEl.textContent = pubkey.substring(0, 16) + '...';
      npubEl.onclick = null;
      npubEl.removeAttribute('title');
    }
  }

  // プロフィールモーダルに「フォローする / フォロー中」、「フォロー一覧」、および「ミュート」ボタンを配置
  const myPubkey = (state && state.pubkey) || localStorage.getItem('pubkey');
  const targetPubkey = pubkey;

  // 既存のボタンを即座に消去
  const oldFollowBtn = document.getElementById('profileFollowToggleBtn');
  if (oldFollowBtn) oldFollowBtn.remove();
  const oldFollowListBtn = document.getElementById('profileFollowListBtn');
  if (oldFollowListBtn) oldFollowListBtn.remove();
  const oldMuteBtn = document.getElementById('profileMuteToggleBtn');
  if (oldMuteBtn) oldMuteBtn.remove();

  const modalEl = document.getElementById('profileModal');
  if (modalEl) {
    let actionGroupEl = modalEl.querySelector('.profile-action-group');
    if (!actionGroupEl) {
      actionGroupEl = document.createElement('div');
      actionGroupEl.className = 'profile-action-group';
      const infoRowEl = modalEl.querySelector('.profile-info-row');
      if (infoRowEl && infoRowEl.nextSibling) {
        infoRowEl.parentNode.insertBefore(actionGroupEl, infoRowEl.nextSibling);
      } else {
        const scrollAreaEl = modalEl.querySelector('#profileScrollArea');
        if (scrollAreaEl) {
          scrollAreaEl.parentNode.insertBefore(actionGroupEl, scrollAreaEl);
        } else {
          modalEl.querySelector('#profileContent')?.appendChild(actionGroupEl);
        }
      }
    } else {
      actionGroupEl.innerHTML = '';
    }

    // 「フォロー一覧」ボタンの配置（ログイン・未ログイン問わず表示）
    const followListBtn = document.createElement('button');
    followListBtn.id = 'profileFollowListBtn';
    followListBtn.type = 'button';
    followListBtn.className = 'btn-follow-list';

    // 既にkind:3が取得済みなら件数を反映、未取得なら「フォロー一覧」
    if (cachedTargetKind3 && Array.isArray(cachedTargetKind3.tags)) {
      const cnt = cachedTargetKind3.tags.filter(t => t[0] === 'p' && t[1]).length;
      followListBtn.textContent = t('profile.follow_list_btn_count', { n: cnt }) || `フォロー一覧 (${cnt})`;
    } else {
      followListBtn.textContent = t('profile.follow_list_btn') || 'フォロー一覧';
    }

    followListBtn.onclick = () => {
      import('./user-follow-modal.js').then(mod => {
        if (mod && typeof mod.openUserFollowListModal === 'function') {
          mod.openUserFollowListModal(state, targetPubkey, profile, cachedTargetKind3);
        }
      });
    };
    actionGroupEl.appendChild(followListBtn);

    // ログイン中の場合、フォローボタン・ミュートボタンを追加
    if (myPubkey) {
      Promise.all([
        import('./follow-editor.js').catch(() => null),
        import('../mute/mute-editor.js').catch(() => null)
      ]).then(([followMod, muteMod]) => {
        // 非同期中に別のプロフィールモーダルに切り替わっていたら処理中断
        if (currentModalPubkey !== targetPubkey) return;

        // 1. フォローボタンの配置（followListBtn の前に挿入）
        if (followMod && typeof followMod.updateFollowButtonState === 'function') {
          const followBtn = document.createElement('button');
          followBtn.id = 'profileFollowToggleBtn';
          followBtn.type = 'button';
          followBtn.className = 'btn-follow-toggle';
          actionGroupEl.insertBefore(followBtn, followListBtn);
          followMod.updateFollowButtonState(state, followBtn, targetPubkey);
          followBtn.onclick = async () => {
            await followMod.toggleFollowUser(state, targetPubkey, followBtn);
          };
        }

        // 2. ミュートボタンの配置（followListBtn の後ろに追加）
        if (muteMod && typeof muteMod.updateMuteButtonState === 'function') {
          const muteBtn = document.createElement('button');
          muteBtn.id = 'profileMuteToggleBtn';
          muteBtn.type = 'button';
          muteBtn.className = 'btn-mute-toggle';
          actionGroupEl.appendChild(muteBtn);
          muteMod.updateMuteButtonState(state, muteBtn, targetPubkey);
          muteBtn.onclick = async () => {
            await muteMod.toggleMuteUser(state, targetPubkey, muteBtn);
          };
        }
      }).catch(e => {
        console.warn('[ProfileModal] ボタン初期化エラー:', e);
      });
    }
  }

  if (aboutEl) {
    const about = (profile && profile.about) || '';
    if (about && about.trim()) {
      import('../../utils/url-parser.js').then(({ linkifyText, setupMediaLinkHandlers }) => {
        const linkifiedHtml = linkifyText(about, [], { inlineMedia: false });
        aboutEl.innerHTML = linkifiedHtml;
        setupMediaLinkHandlers(aboutEl);

        // nostr:npub, nostr:nprofile リンクの名前置換と自動ロードの適用
        import('./profile.js').then(({ updateNameDom }) => {
          const npubLinks = aboutEl.querySelectorAll('.nostr-npub[data-pubkey]');
          npubLinks.forEach(link => {
            const targetPk = link.getAttribute('data-pubkey');
            if (targetPk) {
              updateNameDom(state, targetPk, nip19);
            }
          });
        });
      }).catch(() => {
        aboutEl.textContent = about;
      });
      if (aboutDetailsEl) aboutDetailsEl.classList.remove('d-none');
    } else {
      aboutEl.textContent = '';
      if (aboutDetailsEl) aboutDetailsEl.classList.add('d-none');
    }
  }

  // kind:0 メタデータ項目の描画（NIP-05, Lightning Address, Website 等）
  if (metadataEl && metadataDetailsEl) {
    metadataEl.innerHTML = '';
    const metadataItems = [];

    if (profile) {
      if (profile.nip05 && String(profile.nip05).trim()) {
        const strVal = String(profile.nip05).trim();
        const displayVal = strVal.startsWith('_@') ? strVal.slice(2) : strVal;
        const checkingText = t('profile.nip05.checking') || '検証中...';
        metadataItems.push({
          label: t('profile.nip05') || 'NIP-05',
          html: `<span class="nip05-val" title="${escapeHtml(strVal)}">${escapeHtml(displayVal)}</span><span class="nip05-status checking" title="${escapeHtml(checkingText)}">${renderIconHtml('hourglass', { className: 'icon icon-sm icon-inline' })}${escapeHtml(checkingText)}</span>`,
          rawVal: strVal,
          isNip05: true
        });
      }
      const lud = getProfileLightningAddress(profile);
      if (lud) {
        metadataItems.push({
          label: t('profile.lightning') || 'Lightning',
          html: escapeHtml(lud),
          rawVal: lud,
          hasZapBtn: true
        });
      }
      if (profile.website && String(profile.website).trim()) {
        const urlStr = String(profile.website).trim();
        const safeUrl = sanitizeUrlCandidate(urlStr);
        if (safeUrl) {
          metadataItems.push({
            label: t('profile.website') || 'Website',
            html: `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(urlStr)}</a>`,
            rawVal: urlStr
          });
        } else {
          metadataItems.push({
            label: t('profile.website') || 'Website',
            html: escapeHtml(urlStr),
            rawVal: urlStr
          });
        }
      }

      // その他のカスタムフィールド（内部管理用キーおよび既出キーを除外）
      const knownKeys = new Set(['name', 'display_name', 'displayName', 'picture', 'banner', 'about', 'nip05', 'lud16', 'lud06', 'website', 'loaded', 'loading', 'fromCache', 'lastAttempt', 'cachedAt', 'created_at', 'pubkey']);
      for (const [key, val] of Object.entries(profile)) {
        if (knownKeys.has(key)) continue;
        if (val === null || val === undefined || val === '') continue;
        if (typeof val === 'object') continue;

        const valStr = String(val).trim();
        if (!valStr) continue;

        const safeUrl = (valStr.startsWith('http://') || valStr.startsWith('https://')) ? sanitizeUrlCandidate(valStr) : null;
        const valHtml = safeUrl
          ? `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${escapeHtml(valStr)}</a>`
          : escapeHtml(valStr);

        metadataItems.push({
          label: escapeHtml(key),
          html: valHtml,
          rawVal: valStr
        });
      }
    }

    if (metadataItems.length > 0) {
      metadataItems.forEach(item => {
        const itemDiv = document.createElement('div');
        itemDiv.className = 'profile-metadata-item';

        const labelSpan = document.createElement('span');
        labelSpan.className = 'profile-metadata-label';
        labelSpan.textContent = item.label + ':';

        const valSpan = document.createElement('span');
        valSpan.className = 'profile-metadata-value';
        valSpan.innerHTML = item.html;

        itemDiv.appendChild(labelSpan);
        itemDiv.appendChild(valSpan);

        if (item.hasZapBtn && item.rawVal) {
          const zapWrap = document.createElement('div');
          zapWrap.className = 'event-actions-react';
          const zapBtn = document.createElement('button');
          zapBtn.type = 'button';
          zapBtn.className = 'btn-zap';
          zapBtn.title = t('zap.button.title') || 'Zapを送信';
          zapBtn.setAttribute('aria-label', zapBtn.title);
          const zapIcon = document.createElement('img');
          zapIcon.src = 'icon/zap.png';
          zapIcon.alt = '';
          zapIcon.className = 'icon-btn';
          zapBtn.appendChild(zapIcon);
          zapBtn.onclick = function (e) {
            e.stopPropagation();
            const recipientName = (profile && (profile.display_name || profile.name)) || pubkey.slice(0, 8) + '...';
            showZapModal(recipientName, item.rawVal, async function (amount, comment, opts) {
              return sendZap(state, settingsManager, { pubkey: pubkey }, amount, comment, opts);
            });
          };
          zapWrap.appendChild(zapBtn);
          itemDiv.appendChild(zapWrap);
        }

        metadataEl.appendChild(itemDiv);
      });
      metadataDetailsEl.classList.remove('d-none');

      // NIP-05 の非同期検証処理を実行
      if (profile && profile.nip05) {
        const nip05StatusEl = metadataEl.querySelector('.nip05-status');
        if (nip05StatusEl) {
          import('../../core/nip05-verifier.js').then(({ verifyNip05 }) => {
            verifyNip05(profile.nip05, pubkey).then(res => {
              if (!nip05StatusEl.isConnected) return;
              if (res.valid) {
                nip05StatusEl.className = 'nip05-status valid';
                nip05StatusEl.textContent = '✓ ' + (t('profile.nip05.valid') || '検証済み');
                nip05StatusEl.title = t('profile.nip05.valid') || '検証済み';
              } else {
                nip05StatusEl.className = 'nip05-status invalid';
                nip05StatusEl.replaceChildren(
                  createIconEl('warn', { className: 'icon icon-sm icon-inline' }),
                  document.createTextNode(t('profile.nip05.invalid') || '不明')
                );
                nip05StatusEl.title = t('profile.nip05.invalid') || '不明';
              }
            });
          }).catch(e => {
            console.warn('[ProfileModal] NIP-05 検証実行失敗:', e);
          });
        }
      }
    } else {
      metadataDetailsEl.classList.add('d-none');
    }
  }

  if (pictureEl) {
    const picture = sanitizeUrlCandidate((profile && profile.picture) || '') || '';
    if (picture) {
      pictureEl.src = picture;
      pictureEl.classList.remove('d-none');

      //画像ロードエラー時の処理
      pictureEl.onerror = function () {
        pictureEl.classList.add('d-none');
      };
    } else {
      pictureEl.classList.add('d-none');
      pictureEl.src = '';
    }
  }

  if (bannerEl) {
    const banner = sanitizeUrlCandidate((profile && profile.banner) || '') || '';
    // 設定でバナー表示が有効か確認
    const showBanner = settingsManager.get('showProfileBanner') !== false;
    if (banner && showBanner) {
      bannerEl.src = banner;
      bannerEl.classList.remove('d-none');
      if (bannerContainerEl) bannerContainerEl.classList.remove('d-none');

      //画像ロードエラー時の処理
      bannerEl.onerror = function () {
        bannerEl.classList.add('d-none');
        if (bannerContainerEl) bannerContainerEl.classList.add('d-none');
      };
    } else {
      bannerEl.classList.add('d-none');
      bannerEl.src = '';
      if (bannerContainerEl) bannerContainerEl.classList.add('d-none');
    }
  }

  if (statsEl) {
    // 現状は未使用（フォロワー数など追加予定）
    statsEl.innerHTML = '';
    try {
      // タイムラインの kind ボタンと同様に kind:0 JSON ボタンを追加
      const timeSpan = document.createElement('span');
      timeSpan.className = 'profile-kind-time muted profile-time-span';
      timeSpan.textContent = '';

      const jsonBtn = document.createElement('button');
      jsonBtn.type = 'button';
      jsonBtn.className = 'btn-json btn-kind';
      jsonBtn.setAttribute('data-i18n-title', 'showJson');
      try { jsonBtn.title = t('showJson'); } catch (e) { }
      jsonBtn.textContent = t('kind') + ':0';
      jsonBtn.onclick = async function () {
        try {
          // この pubkey の最新 kind:0 イベント取得を試行
          const SimplePool = getSimplePool();
          if (!state.pool) relayConnect(state, SimplePool, () => { });
          const relays = getReadRelays(state.relays) || [];
          let ev = null;
          try {
            if (state.pool && relays && relays.length > 0) {
              ev = await state.pool.get(relays, { kinds: [0], authors: [pubkey], limit: 1 });
            }
          } catch (e) { ev = null; }
          if (ev) { showJsonModal(ev); return; }

          // フォールバック: キャッシュされたプロフィール情報から擬似JSONを表示
          const prof = state.profiles.get(pubkey) || null;
          if (prof) {
            const fake = { kind: 0, pubkey: pubkey, content: JSON.stringify(prof), tags: [] };
            showJsonModal(fake);
            return;
          }

          // イベントが見つからない
          try { alert(t('error.event_not_found')); } catch (e) { alert('Event not found'); }
        } catch (e) {
          console.warn('[Profile] kind:0 JSON 表示に失敗', e);
          try { alert(t('error.event_fetch_failed', { msg: (e && e.message) })); } catch (ee) { alert('Failed to fetch event'); }
        }
      };

      // 時刻とボタンを追加
      statsEl.appendChild(timeSpan);
      statsEl.appendChild(jsonBtn);

      // created_at 表示のため最新 kind:0 を非同期取得
      (async () => {
        try {
          const SimplePool = getSimplePool();
          if (!state.pool) relayConnect(state, SimplePool, () => { });
          const relays = getReadRelays(state.relays) || [];
          let ev = null;
          try {
            if (state.pool && relays && relays.length > 0) {
              ev = await state.pool.get(relays, { kinds: [0], authors: [pubkey], limit: 1 });
            }
          } catch (e) { ev = null; }
          if (!isCurrentSession()) return;
          if (ev && ev.created_at) {
            timeSpan.textContent = fmtTime(ev.created_at);
          } else {
            // イベントがなければ空表示、あればプロフィールのキャッシュ時刻を利用
            const prof = state.profiles.get(pubkey) || null;
            if (prof && prof.created_at) {
              timeSpan.textContent = fmtTime(prof.created_at);
            } else {
              timeSpan.textContent = '';
            }
          }
        } catch (e) { /* 無視 */ }
      })();
    } catch (e) { }
  }

  // モーダル表示
  cleanupProfileModalUnsubs();
  modal.hidden = false;
  // モーダルクローズ時に強制解除できるよう active unsubscribe を保持
  let activeUnsubs = modalUnsubs;
  let activeUnsubMore = modalUnsubs;

  // 最前面に持ってくる
  try {
    if (window.bringModalToFront) window.bringModalToFront(modal);
    else if (window.require && typeof window.require === 'function') {
      import('../../main.js').then(mod => {
        if (mod.bringModalToFront) mod.bringModalToFront(modal);
      });
    }
  } catch (e) { }

  // =========================
  // 最新kind:1,6（設定により7を含む）イベント最大表示まで取得して表示
  // =========================
  const eventsContainer = document.getElementById('profileEvents');
  if (eventsContainer) {
    eventsContainer.innerHTML = '<div class="muted">' + t('loading') + '</div>';
    // メディアリンクハンドラをセットアップ
    import('../../utils/url-parser.js').then(mod => {
      if (mod.setupMediaLinkHandlers) mod.setupMediaLinkHandlers(eventsContainer);
    });

    // id で重複排除するため Map を使用
    const eventsMap = new Map();
    // 表示上限（最新イベント表示数）。初期は取得件数、追加読込ごとに増加し最大値まで
    let displayLimit = EVENTS_FETCH_LIMIT;
    let loadingMore = false;
    let noMoreEvents = false;

    // ---追加: リレー接続確認 ---
    if (!state.pool || !state.relays || !Array.isArray(state.relays) || state.relays.length === 0) {
      const SimplePool = getSimplePool();
      relayConnect(state, SimplePool, () => { });
    }

    // 重複排除済みイベントをソートし、表示上限を適用して返す
    function getSortedEventsArray() {
      const arr = Array.from(eventsMap.values());
      arr.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
      return arr;
    }

    // 重複排除・ソート済みリストを displayLimit に従って描画（キー付き差分で重複描画・スクロール位置ズレを防止）
    function renderProfileEvents() {
      if (!isCurrentSession()) return;
      disconnectProfileMoreObserver();
      try {
        const existingBottom = eventsContainer.querySelector('.feed-bar-bottom');
        if (existingBottom) existingBottom.remove();
      } catch (e) { }

      const sortedAll = getSortedEventsArray();
      const toDisplay = sortedAll.slice(0, Math.min(displayLimit, EVENTS_MAX));

      try {
        const existingMap = new Map();
        Array.from(eventsContainer.children).forEach(child => {
          const id = child && child.classList && child.classList.contains('event') && child.dataset
            ? child.dataset.eventId
            : null;
          if (id && !existingMap.has(id)) {
            existingMap.set(id, child);
          } else {
            try { child.remove(); } catch (_e) { }
          }
        });

        const targetIds = new Set(toDisplay.map(ev => ev && ev.id).filter(Boolean));
        for (const [id, el] of existingMap.entries()) {
          if (!targetIds.has(id)) {
            try { el.remove(); } catch (_e) { }
            existingMap.delete(id);
          }
        }

        let cursor = eventsContainer.firstElementChild;
        for (let i = 0; i < toDisplay.length; i++) {
          const ev = toDisplay[i];
          if (!ev || !ev.id) continue;
          let node = existingMap.get(ev.id);
          if (!node) {
            node = renderEvent(state, ev, nip19, profileSettings, settingsManager, reactToEvent, replyToEvent, repostEvent);
            existingMap.set(ev.id, node);
          }
          if (node === cursor) {
            cursor = cursor.nextElementSibling;
          } else {
            eventsContainer.insertBefore(node, cursor);
          }
        }
      } catch (e) {
        eventsContainer.innerHTML = '';
        for (let i = 0; i < toDisplay.length; i++) {
          eventsContainer.appendChild(renderEvent(state, toDisplay[i], nip19, profileSettings, settingsManager, reactToEvent, replyToEvent, repostEvent));
        }
      }

      // さらに表示可能な場合のみ「もっと読む」バーを追加（初回取得中および枯渇後は生成しない）
      if (!initialLoading && !noMoreEvents && toDisplay.length > 0 && toDisplay.length < EVENTS_MAX) {
        const bar = document.createElement('button');
        bar.type = 'button';
        bar.className = 'feed-bar feed-bar-bottom accent-center load-more-btn secondary';
        bar.setAttribute('data-i18n', 'feed.load_more');
        bar.textContent = t('feed.load_more');
        bar.onclick = () => {
          if (loadingMore || noMoreEvents || !isCurrentSession()) return;
          const currentlyDisplayed = sortedAll.slice(0, Math.min(displayLimit, EVENTS_MAX));
          const lastDisplayed = currentlyDisplayed[currentlyDisplayed.length - 1];
          // NIP-01 の until は inclusive。画面下端と同じ秒を再度取り、既出 id は eventsMap が上書きする。
          const until = lastDisplayed && lastDisplayed.created_at ? lastDisplayed.created_at : 0;
          if (!until || until <= 1) {
            noMoreEvents = true;
            renderProfileEvents();
            return;
          }

          loadingMore = true;
          try { bar.textContent = t('loading'); } catch (e) { bar.textContent = 'Loading...'; }
          const prevTotalCount = eventsMap.size;

          const finalizeLoadMore = () => {
            loadingMore = false;
            if (!isCurrentSession()) return;
            const addedCount = eventsMap.size - prevTotalCount;
            const hadBufferedMore = eventsMap.size > currentlyDisplayed.length;
            if (!hadBufferedMore && addedCount <= 0) {
              noMoreEvents = true;
            } else {
              displayLimit = Math.min(currentlyDisplayed.length + EVENTS_FETCH_LIMIT, EVENTS_MAX);
            }
            renderProfileEvents();
          };

          // relay ごとに取得
          const relays = getReadRelays(state.relays) || [];
          const perRelayTimeout = EVENTS_TIMEOUT; // ミリ秒（共通定数）
          const unsubs = [];

          return new Promise((resolve) => {
            if (!relays.length) {
              // フォールバック: 全 relay 一括で取得
              const unsubAll = subOnce(
                state,
                'profile_kinds_' + pubkey + '_more_all_' + until,
                [{ kinds: profileFeedKinds, authors: [pubkey], limit: EVENTS_FETCH_LIMIT, until }],
                (ev) => {
                  if (!isCurrentSession()) return;
                  try { if (ev && profileFeedKindSet.has(ev.kind) && ev.id) eventsMap.set(ev.id, ev); } catch (e) { }
                },
                getReadRelays(state.relays)
              );
              activeUnsubMore.push(unsubAll);
              setTimeout(() => {
                try { if (typeof unsubAll === 'function') unsubAll(); } catch (e) { }
                finalizeLoadMore();
                resolve();
              }, perRelayTimeout);
              return;
            }

            const finishedRelaySet = new Set();
            let settled = false;

            const tryFinish = (relayKey) => {
              const key = relayKey || '__unknown__';
              if (finishedRelaySet.has(key)) return;
              finishedRelaySet.add(key);
              if (finishedRelaySet.size >= relays.length && !settled) {
                settled = true;
                unsubs.forEach(u => { try { if (typeof u === 'function') u(); } catch (e) { } });
                finalizeLoadMore();
                resolve();
              }
            };

            relays.forEach((relay) => {
              try {
                const key = 'profile_kinds_' + pubkey + '_more_' + relay + '_' + until + '_' + Math.random().toString(36).slice(2, 8);
                const unsub = subOnce(
                  state,
                  key,
                  [{ kinds: profileFeedKinds, authors: [pubkey], limit: EVENTS_FETCH_LIMIT, until }],
                  (ev, r, done) => {
                    try {
                      if (isCurrentSession() && ev && profileFeedKindSet.has(ev.kind) && ev.id) {
                        eventsMap.set(ev.id, ev);
                      }
                      if (done) {
                        tryFinish(relay);
                      }
                    } catch (e) { }
                  },
                  [relay]
                );
                unsubs.push(unsub);
                activeUnsubMore.push(unsub);
              } catch (e) { tryFinish(relay); }
            });

            // 安全用タイムアウト
            setTimeout(() => {
              if (!settled) {
                settled = true;
                unsubs.forEach(u => { try { if (typeof u === 'function') u(); } catch (e) { } });
                finalizeLoadMore();
                resolve();
              }
            }, perRelayTimeout);
          }).then(() => { try { bar.textContent = t('feed.load_more'); } catch (e) { bar.textContent = 'Load more'; } });
        };
        eventsContainer.appendChild(bar);
        // DOM 追加後に監視を開始し、ビューポート内なら一度だけ自動クリック
        try {
          if (typeof IntersectionObserver !== 'undefined') {
            const modalObserver = new IntersectionObserver((entries) => {
              entries.forEach(entry => {
                if (entry.isIntersecting) {
                  const target = entry.target;
                  try { modalObserver.unobserve(target); } catch (e) { }
                  if (isCurrentSession() && target && typeof target.click === 'function') target.click();
                }
              });
            }, { root: null, rootMargin: '200px', threshold: 0.1 });
            currentProfileMoreObserver = modalObserver;
            modalObserver.observe(bar);
          }
        } catch (e) { }
      }
    }

    // 届いた分から逐次描画する（全リレー完了を待たない）。
    // 購読キュー待ちや制限の厳しいリレーで一部が遅れても、先に届いた分が見える。
    // 遅れて届いたイベントも created_at 順ソート＋キー付き差分で正しい位置に入る。
    let incrementalRenderTimer = null;
    function scheduleIncrementalRender() {
      if (incrementalRenderTimer) return;
      incrementalRenderTimer = setTimeout(() => {
        incrementalRenderTimer = null;
        if (isCurrentSession() && eventsMap.size > 0) renderProfileEvents();
      }, 300);
    }

    // relay ごとの取得を共通化したヘルパー
    function fetchAndMergePerRelays({ relays, limit = EVENTS_FETCH_LIMIT, until = null, timeout = EVENTS_TIMEOUT }) {
      return new Promise((resolve) => {
        if (!relays || !relays.length) {
          // フォールバック: 複数 relay への単一クエリ
          const unsubAll = subOnce(
            state,
            'profile_kinds_' + pubkey + '_fetch_all_' + Math.random().toString(36).slice(2, 8),
            until ? [{ kinds: profileFeedKinds, authors: [pubkey], limit: limit, until: until }] : [{ kinds: profileFeedKinds, authors: [pubkey], limit: limit }],
            (ev) => {
              try {
                if (ev && profileFeedKindSet.has(ev.kind) && ev.id && !eventsMap.has(ev.id)) {
                  eventsMap.set(ev.id, ev);
                  scheduleIncrementalRender();
                }
              } catch (e) { }
              // done が来ない実装もあるため timeout 側で確定
            },
            getReadRelays(state.relays)
          );
          activeUnsubs.push(unsubAll);
          setTimeout(() => { try { if (typeof unsubAll === 'function') unsubAll(); } catch (e) { } resolve(); }, timeout);
          return;
        }

        const finishedRelaySet = new Set();
        let settled = false;
        const unsubs = [];

        const tryFinish = (relayKey) => {
          const key = relayKey || '__unknown__';
          if (finishedRelaySet.has(key)) return;
          finishedRelaySet.add(key);
          if (finishedRelaySet.size >= relays.length && !settled) {
            settled = true;
            // 完了
            unsubs.forEach(u => { try { if (typeof u === 'function') u(); } catch (e) { } });
            resolve();
          }
        };

        relays.forEach((relay) => {
          try {
            const key = 'profile_kinds_' + pubkey + '_fetch_' + relay + '_' + Math.random().toString(36).slice(2, 8);
            const unsub = subOnce(
              state,
              key,
              until ? [{ kinds: profileFeedKinds, authors: [pubkey], limit: limit, until: until }] : [{ kinds: profileFeedKinds, authors: [pubkey], limit: limit }],
              (ev, r, done) => {
                try {
                  if (isCurrentSession() && ev && profileFeedKindSet.has(ev.kind) && ev.id && !eventsMap.has(ev.id)) {
                    eventsMap.set(ev.id, ev);
                    scheduleIncrementalRender();
                  }
                  if (done) {
                    tryFinish(relay);
                  }
                } catch (e) { }
              },
              [relay]
            );
            unsubs.push(unsub);
            activeUnsubs.push(unsub);
          } catch (e) { tryFinish(relay); }
        });

        // 安全用タイムアウト。空のままなら購読キュー待ちの可能性があるので一度だけ延長する
        let extended = false;
        const safetyTimeout = () => {
          if (settled || !isCurrentSession()) return;
          if (eventsMap.size === 0 && !extended) {
            extended = true;
            setTimeout(safetyTimeout, timeout);
            return;
          }
          settled = true;
          unsubs.forEach(u => { try { if (typeof u === 'function') u(); } catch (e) { } });
          resolve();
        };
        setTimeout(safetyTimeout, timeout);
      });
    }

    let initialLoading = true;

    // 初回取得（共通ヘルパーを使用）
    function fetchProfileEvents() {
      const relays = getReadRelays(state.relays) || [];
      const perRelayTimeout = EVENTS_TIMEOUT; // ミリ秒（共通定数）
      fetchAndMergePerRelays({ relays, limit: EVENTS_FETCH_LIMIT, until: null, timeout: perRelayTimeout }).then(() => {
        initialLoading = false;
        if (incrementalRenderTimer) {
          clearTimeout(incrementalRenderTimer);
          incrementalRenderTimer = null;
        }
        if (!isCurrentSession()) return;
        if (eventsMap.size === 0) {
          noMoreEvents = true;
        }
        renderProfileEvents();
      });
    }
    fetchProfileEvents();
  }

  // 閉じるボタンセットアップ
  if (closeBtn) {
    closeBtn.onclick = function () {
      currentModalSessionId++;
      currentModalPubkey = null;
      try { delete modal.dataset.pubkey; } catch (e) { }
      disconnectProfileMoreObserver();
      try { activeUnsubs.forEach(u => { try { if (typeof u === 'function') u(); } catch (e) { } }); } catch (e) { }
      try { activeUnsubMore.forEach(u => { try { if (typeof u === 'function') u(); } catch (e) { } }); } catch (e) { }
      activeUnsubs = [];
      activeUnsubMore = [];
      // 次回表示時の画像残留を防ぐためクリア
      try {
        const pic = document.getElementById('profilePicture');
        if (pic) {
          try { pic.src = ''; } catch (e) { }
          try { pic.classList.add('d-none'); } catch (e) { }
          try { pic.onerror = null; } catch (e) { }
        }
        const ban = document.getElementById('profileBanner');
        if (ban) {
          try { ban.src = ''; } catch (e) { }
          try { ban.classList.add('d-none'); } catch (e) { }
          try { ban.onerror = null; } catch (e) { }
        }
        const banC = document.getElementById('profileBannerContainer');
        if (banC) {
          try { banC.classList.add('d-none'); } catch (e) { }
        }
      } catch (e) { }
      modal.hidden = true;
    };
  }

  // モーダル背景クリックで閉じる
  modal.onclick = function (e) {
    if (e.target === modal) {
      currentModalSessionId++;
      currentModalPubkey = null;
      try { delete modal.dataset.pubkey; } catch (e) { }
      disconnectProfileMoreObserver();
      try { activeUnsubs.forEach(u => { try { if (typeof u === 'function') u(); } catch (e) { } }); } catch (e) { }
      try { activeUnsubMore.forEach(u => { try { if (typeof u === 'function') u(); } catch (e) { } }); } catch (e) { }
      activeUnsubs = [];
      activeUnsubMore = [];
      // 次回表示時の画像残留を防ぐためクリア
      try {
        const pic = document.getElementById('profilePicture');
        if (pic) {
          try { pic.src = ''; } catch (e) { }
          try { pic.classList.add('d-none'); } catch (e) { }
          try { pic.onerror = null; } catch (e) { }
        }
        const ban = document.getElementById('profileBanner');
        if (ban) {
          try { ban.src = ''; } catch (e) { }
          try { ban.classList.add('d-none'); } catch (e) { }
          try { ban.onerror = null; } catch (e) { }
        }
        const banC = document.getElementById('profileBannerContainer');
        if (banC) {
          try { banC.classList.add('d-none'); } catch (e) { }
        }
      } catch (e) { }
      modal.hidden = true;
    }
  }
}

let modalUnsubs = [];

export function cleanupProfileModalUnsubs() {
  disconnectProfileMoreObserver();
  if (Array.isArray(modalUnsubs)) {
    modalUnsubs.forEach(unsub => {
      try {
        if (typeof unsub === 'function') unsub();
      } catch (e) { }
    });
  }
  modalUnsubs = [];
}

/**
 * プロフィールモーダルの閉じるボタンセットアップ
 */
export function setupProfileModalClose() {
  const modal = $('#profileModal');
  const closeBtn = $('#profileClose');

  if (closeBtn && modal) {
    closeBtn.onclick = function () {
      currentModalSessionId++;
      currentModalPubkey = null;
      try { delete modal.dataset.pubkey; } catch (e) { }
      cleanupProfileModalUnsubs();
      // モーダル再表示時の画像残留を防ぐためクリア
      try {
        const pic = document.getElementById('profilePicture');
        if (pic) {
          try { pic.src = ''; } catch (e) { }
          try { pic.classList.add('d-none'); } catch (e) { }
          try { pic.onerror = null; } catch (e) { }
        }
        const ban = document.getElementById('profileBanner');
        if (ban) {
          try { ban.src = ''; } catch (e) { }
          try { ban.classList.add('d-none'); } catch (e) { }
          try { ban.onerror = null; } catch (e) { }
        }
        const banC = document.getElementById('profileBannerContainer');
        if (banC) {
          try { banC.classList.add('d-none'); } catch (e) { }
        }
      } catch (e) { }
      modal.hidden = true;
    };
  }
}
