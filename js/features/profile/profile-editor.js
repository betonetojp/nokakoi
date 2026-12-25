/**
 * Profile Editor Module
 * プロフィール編集機能
 */

import { fetchLatestEvent, backupEvent, publishReplaceableEvent, describeLatestFetchProgress } from '../../core/replaceable-event.js';
import { t } from '../../utils/i18n.js';
import { getNip19 } from '../../core/nostr-compat.js';
import { showConfirmModal } from '../../ui/modals/modals.js';
import { renderIconHtml, showToast } from '../../utils/utils.js';
import { extractEmojiTagsFromText } from '../emoji/custom-emoji-store.js';
import { renderProfileEmojiText } from './profile.js';

// 編集対象フィールド定義
const PROFILE_FIELDS = [
  { key: 'display_name', i18n: 'editor.profile.display_name', type: 'text' },
  { key: 'name', i18n: 'editor.profile.name', type: 'text' },
  { key: 'about', i18n: 'editor.profile.about', type: 'textarea' },
  { key: 'picture', i18n: 'editor.profile.picture', type: 'url' },
  { key: 'banner', i18n: 'editor.profile.banner', type: 'url' },
  { key: 'nip05', i18n: 'editor.profile.nip05', type: 'text' },
  { key: 'lud16', i18n: 'editor.profile.lud16', type: 'text' },
  { key: 'website', i18n: 'editor.profile.website', type: 'url' },
];

/**
 * NIP-24: 誕生日の年・月・日フォーム値を検証してオブジェクトまたは null に変換
 */
export function parseBirthdayFields({ year = '', month = '', day = '' } = {}) {
  const yRaw = String(year ?? '').trim();
  const mRaw = String(month ?? '').trim();
  const dRaw = String(day ?? '').trim();
  if (!yRaw && !mRaw && !dRaw) {
    return { ok: true, value: null };
  }
  const parseIntStrict = (raw, min, max) => {
    if (!raw) return { ok: true, val: null };
    if (!/^\d+$/.test(raw)) return { ok: false, val: null };
    const n = Number(raw);
    if (!Number.isInteger(n) || n < min || n > max) return { ok: false, val: null };
    return { ok: true, val: n };
  };
  const yRes = parseIntStrict(yRaw, 1, 9999);
  const mRes = parseIntStrict(mRaw, 1, 12);
  const dRes = parseIntStrict(dRaw, 1, 31);
  if (!yRes.ok || !mRes.ok || !dRes.ok) {
    return { ok: false, error: 'invalid_birthday' };
  }
  if (mRes.val !== null && dRes.val !== null) {
    let maxDay = 31;
    if (mRes.val === 2) {
      if (yRes.val !== null) {
        const isLeap = (yRes.val % 4 === 0 && yRes.val % 100 !== 0) || (yRes.val % 400 === 0);
        maxDay = isLeap ? 29 : 28;
      } else {
        maxDay = 29;
      }
    } else if ([4, 6, 9, 11].includes(mRes.val)) {
      maxDay = 30;
    }
    if (dRes.val > maxDay) {
      return { ok: false, error: 'invalid_birthday' };
    }
  }
  const value = {};
  if (yRes.val !== null) value.year = yRes.val;
  if (mRes.val !== null) value.month = mRes.val;
  if (dRes.val !== null) value.day = dRes.val;
  return { ok: true, value };
}

/**
 * 既存の kind:0 tags を保持しつつ、display_name / name / about 内の :shortcode: に対応する NIP-30 emoji タグを補完
 */
export function mergeProfileEmojiTags(existingTags, profileObj, emojiMap) {
  const merged = Array.isArray(existingTags)
    ? existingTags.filter(tag => Array.isArray(tag) && tag.length > 0).map(tag => [...tag])
    : [];
  const existingShortcodes = new Set(
    merged
      .filter(tag => tag[0] === 'emoji' && tag[1])
      .map(tag => String(tag[1]))
  );
  const combinedText = [
    profileObj && profileObj.display_name,
    profileObj && profileObj.name,
    profileObj && profileObj.about
  ].filter(Boolean).join(' ');
  if (!combinedText) return merged;

  const extracted = extractEmojiTagsFromText(combinedText, emojiMap);
  for (const tag of extracted) {
    if (!Array.isArray(tag) || tag[0] !== 'emoji' || !tag[1]) continue;
    const code = String(tag[1]);
    if (existingShortcodes.has(code)) continue;
    merged.push(tag);
    existingShortcodes.add(code);
  }
  return merged;
}

// カスタム絵文字プレビュー対象フィールド（保存時に emoji タグが補完される3つ）
const EMOJI_PREVIEW_FIELD_KEYS = ['display_name', 'name', 'about'];
const EMOJI_SHORTCODE_IN_TEXT_RE = /:[A-Za-z0-9_+-]+:/;

/**
 * 入力中のテキストのカスタム絵文字プレビューHTMLを返す。
 * ショートコードらしき文字列が無い、または実際に画像化される絵文字が
 * 1つも無い場合（未登録・タイポ・時刻表記など）は ''（プレビュー非表示）。
 * 描画タグは保存時と同じ mergeProfileEmojiTags の結果を使うので、
 * 保存後にプロフィールへ実際に表示される絵文字（既存タグ優先）と一致する。
 */
export function buildProfileEmojiPreviewHtml(text, existingTags, profileObj) {
  const str = text == null ? '' : String(text);
  if (!EMOJI_SHORTCODE_IN_TEXT_RE.test(str)) return '';
  const tags = mergeProfileEmojiTags(existingTags, profileObj || {});
  const rendered = renderProfileEmojiText(str, tags);
  // escapeHtml 済みなので、ユーザー入力の '<img ' が素通りすることはない
  if (!rendered.includes('<img ')) return '';
  return rendered;
}

/**
 * プロフィール編集モーダルを開く
 * @param {Object} state - アプリケーション状態
 */
export async function openProfileEditor(state) {
  try {
    // 1. ログイン状態の確認（localStorageからpubkeyを取得）
    const pubkey = localStorage.getItem('pubkey');
    if (!pubkey) {
      console.warn('Not logged in: pubkey not found in localStorage');
      return;
    }
    if (state && state.signer === 'read-only') {
      const { showAlertModal } = await import('../../ui/modals/modals.js');
      showAlertModal(t('confirm.title') || 'お知らせ', t('account.modal.edit_profile_disabled') || '閲覧専用アカウントのためプロフィールは編集できません');
      return;
    }

    // 2. モーダルの表示
    const modal = document.getElementById('profileEditModal');
    if (!modal) {
      console.error('Modal #profileEditModal not found');
      return;
    }
    modal.hidden = false;

    // 関連要素の取得
    const statusEl = document.getElementById('profileEditStatus');
    const contentEl = document.getElementById('profileEditContent');
    const saveBtn = document.getElementById('profileEditSaveBtn');
    const cancelBtn = document.getElementById('profileEditCancelBtn');
    const closeBtn = document.getElementById('profileEditClose');

    // 3. ローディング状態の表示
    if (statusEl) {
      statusEl.textContent = t('editor.common.fetching') || 'Fetching...';
    }
    if (contentEl) {
      contentEl.innerHTML = ''; // フォーム領域のクリア
    }

    // イベントリスナーの重複登録を防ぐためにボタンをクローンして置き換える
    const newSaveBtn = saveBtn ? saveBtn.cloneNode(true) : null;
    const newCancelBtn = cancelBtn ? cancelBtn.cloneNode(true) : null;
    const newCloseBtn = closeBtn ? closeBtn.cloneNode(true) : null;

    if (saveBtn && newSaveBtn) saveBtn.parentNode.replaceChild(newSaveBtn, saveBtn);
    if (cancelBtn && newCancelBtn) cancelBtn.parentNode.replaceChild(newCancelBtn, cancelBtn);
    if (closeBtn && newCloseBtn) closeBtn.parentNode.replaceChild(newCloseBtn, closeBtn);

    let baseObject = {};
    let latestEvent = null;
    let shownCreatedAt = -1;
    let formEdited = false;
    let skippedNewer = false;
    let fetchProgress = { settled: 0, total: 0, done: false };
    let isSaving = false;
    let formRendered = false;

    if (newSaveBtn) newSaveBtn.disabled = true;

    const paintFetchStatus = () => {
      if (isSaving) return;
      if (statusEl) statusEl.textContent = describeLatestFetchProgress(fetchProgress, { stale: skippedNewer });
    };
    let activeTab = 'current'; // 'current' | 'saved'
    const editorSession = Symbol('profile-editor');
    modal.__editorSession = editorSession;

    const noteFormEdit = (event) => {
      const target = event.target;
      if (!target || !target.closest || target.closest('.editor-tabs')) return;
      formEdited = true;
    };
    if (contentEl) {
      contentEl.addEventListener('pointerdown', noteFormEdit, true);
      contentEl.addEventListener('input', noteFormEdit, true);
      contentEl.addEventListener('change', noteFormEdit, true);
    }

    function editorStillOpen() {
      return modal.__editorSession === editorSession && !modal.hidden;
    }

    function applyProfileSnapshot(ev) {
      if (!editorStillOpen()) return;
      if (!ev) {
        if (shownCreatedAt >= 0) return;
        latestEvent = null;
        baseObject = {};
        paintFetchStatus();
        renderProfileEditorStructure();
        return;
      }
      const created = Number(ev.created_at) || 0;
      if (shownCreatedAt >= 0 && created < shownCreatedAt) return;
      if (shownCreatedAt >= 0 && created === shownCreatedAt && latestEvent) return;
      if (formEdited && shownCreatedAt >= 0) {
        skippedNewer = true;
        paintFetchStatus();
        return;
      }
      let nextObject = {};
      if (ev.content) {
        try {
          const parsed = JSON.parse(ev.content);
          if (!parsed || typeof parsed !== 'object') return;
          nextObject = parsed;
        } catch (e) {
          console.error('Failed to parse existing profile JSON:', e);
          if (shownCreatedAt >= 0) return;
          nextObject = {};
        }
      }
      latestEvent = ev;
      shownCreatedAt = created;
      baseObject = nextObject;
      backupEvent(0, ev);
      paintFetchStatus();
      renderProfileEditorStructure();
    }

    // 8. 保存ボタン (#profileEditSaveBtn) の処理（fetch 完了前でも操作可能にするため先に登録）
    if (newSaveBtn) {
      newSaveBtn.addEventListener('click', async () => {
        if (isSaving || !formRendered) return;
        const inputs = contentEl ? contentEl.querySelectorAll('.editor-input') : [];
        if (!inputs || inputs.length === 0) return;

        isSaving = true;
        newSaveBtn.disabled = true;
        try {
          // b. base object をコピーして、編集されたフィールドをマージ (未知のフィールドを維持)
          const merged = { ...baseObject };

          inputs.forEach(input => {
            const key = input.dataset.key;
            if (!key) return;
            const val = input.value.trim();

            if (val === '') {
              // c. ユーザーが空文字にした場合はキーごと削除
              delete merged[key];
            } else {
              merged[key] = val;
            }
          });

          // NIP-24 birthday 検証と反映
          const yearInput = contentEl ? contentEl.querySelector('[data-birthday-part="year"]') : null;
          const monthInput = contentEl ? contentEl.querySelector('[data-birthday-part="month"]') : null;
          const dayInput = contentEl ? contentEl.querySelector('[data-birthday-part="day"]') : null;
          if (yearInput || monthInput || dayInput) {
            const parsedBirthday = parseBirthdayFields({
              year: yearInput ? yearInput.value : '',
              month: monthInput ? monthInput.value : '',
              day: dayInput ? dayInput.value : ''
            });
            if (!parsedBirthday.ok) {
              const invalidMsg = t('editor.profile.birthday_invalid') || 'Invalid birthday';
              if (statusEl) statusEl.textContent = invalidMsg;
              try { showToast(invalidMsg, { type: 'error', duration: 5000 }); } catch (_e) { }
              return;
            }
            if (parsedBirthday.value) {
              merged.birthday = parsedBirthday.value;
            } else {
              delete merged.birthday;
            }
          }

          // NIP-24 bot フラグ
          const botCheckbox = contentEl ? contentEl.querySelector('.editor-checkbox-input[data-key="bot"]') : null;
          if (botCheckbox) {
            if (botCheckbox.checked) {
              merged.bot = true;
            } else {
              delete merged.bot;
            }
          }

          // d. 確認ダイアログの表示
          const confirmed = await showConfirmDialog(modal, !latestEvent);
          if (!confirmed) {
            if (statusEl) statusEl.textContent = '';
            return;
          }

          if (statusEl) statusEl.textContent = t('editor.common.publishing') || 'Publishing...';

          // e. ドラフトイベントの構築（既存 tags を保持しつつ NIP-30 emoji タグを補完）
          const preservedTags = mergeProfileEmojiTags(
            latestEvent && latestEvent.tags,
            merged
          );
          const draft = {
            kind: 0,
            created_at: Math.floor(Date.now() / 1000),
            tags: preservedTags,
            content: JSON.stringify(merged),
            pubkey: pubkey
          };

          // f. イベントの公開
          const res = await publishReplaceableEvent(state, draft);

          if (res && res.ok) {
            // g. 成功時の処理：状態の更新とDOMの更新
            const profileStateObj = {
              ...merged,
              created_at: (res.event && Number(res.event.created_at)) || draft.created_at,
              _tags: preservedTags,
              loaded: true,
              loading: false,
              fromCache: false,
              lastAttempt: Date.now()
            };
            state.profiles.set(pubkey, profileStateObj);

            // キャッシュとDOM更新のために遅延インポート
            const { saveProfileToCache, updateNameDom } = await import('./profile.js');
            saveProfileToCache(pubkey, merged);

            const nip19 = getNip19();
            updateNameDom(state, pubkey, nip19);

            // ヘッダーの名前も更新
            const { updateHeaderName } = await import('../../core/auth/auth-core.js');
            updateHeaderName(state, nip19);

            const successMsg = t('editor.common.success') || 'Success!';
            if (statusEl) statusEl.textContent = successMsg;
            try { showToast(successMsg, { type: 'success', duration: 3000 }); } catch (_e) { }
            // 少し待ってからモーダルを閉じる
            setTimeout(closeProfileEditor, 1500);
          } else {
            // h. 失敗時の処理
            const errMsg = (res && res.error) ? res.error : 'Unknown error';
            const failMsg = t('editor.common.failed', { msg: errMsg }) || `Failed: ${errMsg}`;
            if (statusEl) statusEl.textContent = failMsg;
            try { showToast(failMsg, { type: 'error', duration: 6000 }); } catch (_e) { }
          }
        } catch (e) {
          console.error('Failed to save profile:', e);
          const failMsg = t('editor.common.failed', { msg: e.message || e }) || 'Error occurred';
          if (statusEl) statusEl.textContent = failMsg;
          try { showToast(failMsg, { type: 'error', duration: 6000 }); } catch (_e) { }
        } finally {
          isSaving = false;
          if (newSaveBtn) newSaveBtn.disabled = false;
        }
      });
    }

    // 9. キャンセルボタン (#profileEditCancelBtn) の処理
    if (newCancelBtn) {
      newCancelBtn.addEventListener('click', closeProfileEditor);
    }

    // 10. 閉じるボタン (#profileEditClose) の処理
    if (newCloseBtn) {
      newCloseBtn.addEventListener('click', closeProfileEditor);
    }

    const fetchedProfileEvent = await fetchLatestEvent(state, 0, pubkey, {
      onEvent: (ev) => applyProfileSnapshot(ev),
      onProgress: (progress) => {
        fetchProgress = progress;
        paintFetchStatus();
      }
    });
    if (!fetchProgress.done) {
      fetchProgress = { settled: fetchProgress.total || fetchProgress.settled, total: fetchProgress.total, done: true };
    }
    applyProfileSnapshot(fetchedProfileEvent);
    paintFetchStatus();

    function renderProfileEditorStructure() {
      if (!contentEl) return;
      contentEl.innerHTML = `
        <div class="editor-tabs" style="margin-bottom: 12px;">
          <button type="button" class="editor-tab ${activeTab === 'current' ? 'active' : ''}" id="tabProfCurrent">
            ${t('editor.snapshot.tab_current') || '編集'}
          </button>
          <button type="button" class="editor-tab ${activeTab === 'saved' ? 'active' : ''}" id="tabProfSaved">
            ${t('editor.snapshot.tab_saved') || 'バックアップ一覧'}
          </button>
        </div>
        <div id="profCurrentSection" ${activeTab === 'current' ? '' : 'hidden'}></div>
        <div id="profSavedSection" ${activeTab === 'saved' ? '' : 'hidden'}>
          <div id="profileSnapshotsContainer" style="padding: 8px 0;"></div>
        </div>
      `;

      const currentSec = contentEl.querySelector('#profCurrentSection');
      const savedSec = contentEl.querySelector('#profSavedSection');
      const snapContainer = contentEl.querySelector('#profileSnapshotsContainer');

      if (currentSec && activeTab === 'current') {
        const topBar = document.createElement('div');
        topBar.className = 'row align-center space-between mb-12';
        topBar.style.display = 'flex';
        topBar.style.alignItems = 'center';
        topBar.style.justifyContent = 'space-between';
        topBar.style.marginBottom = '12px';

        const labelSpan = document.createElement('span');
        labelSpan.className = 'muted text-sm';
        labelSpan.textContent = t('editor.profile.title') || 'プロフィール設定';
        topBar.appendChild(labelSpan);

        const saveSnapBtn = document.createElement('button');
        saveSnapBtn.type = 'button';
        saveSnapBtn.className = 'secondary text-sm';
        saveSnapBtn.textContent = t('editor.snapshot.save_btn') || '現在の状態をバックアップ';
        saveSnapBtn.onclick = () => {
          const inputs = currentSec.querySelectorAll('.editor-input');
          const currentObj = {};
          inputs.forEach(inp => {
            if (inp.dataset.key && inp.value.trim()) {
              currentObj[inp.dataset.key] = inp.value.trim();
            }
          });
          const yInp = currentSec.querySelector('[data-birthday-part="year"]');
          const mInp = currentSec.querySelector('[data-birthday-part="month"]');
          const dInp = currentSec.querySelector('[data-birthday-part="day"]');
          const bRes = parseBirthdayFields({
            year: yInp ? yInp.value : '',
            month: mInp ? mInp.value : '',
            day: dInp ? dInp.value : ''
          });
          if (bRes.ok && bRes.value) {
            currentObj.birthday = bRes.value;
          }
          const botInp = currentSec.querySelector('.editor-checkbox-input[data-key="bot"]');
          if (botInp && botInp.checked) {
            currentObj.bot = true;
          }
          createProfileSnapshot(pubkey, currentObj);
          if (statusEl) statusEl.textContent = t('editor.snapshot.saved_msg') || 'バックアップを保存しました';
          activeTab = 'saved';
          renderProfileEditorStructure();
        };
        topBar.appendChild(saveSnapBtn);

        currentSec.appendChild(topBar);

        const form = document.createElement('div');
        form.className = 'editor-form';

        PROFILE_FIELDS.forEach(field => {
          const fieldDiv = document.createElement('div');
          fieldDiv.className = 'editor-field';

          const label = document.createElement('label');
          label.textContent = t(field.i18n) || field.key;
          fieldDiv.appendChild(label);

          let input;
          if (field.type === 'textarea') {
            input = document.createElement('textarea');
            input.rows = 4;
          } else {
            input = document.createElement('input');
            input.type = field.type;
          }
          input.className = 'editor-input';
          input.dataset.key = field.key;
          input.value = baseObject[field.key] || '';

          fieldDiv.appendChild(input);

          if (EMOJI_PREVIEW_FIELD_KEYS.includes(field.key)) {
            const previewDiv = document.createElement('div');
            previewDiv.className = 'editor-emoji-preview';
            previewDiv.dataset.previewFor = field.key;
            previewDiv.hidden = true;
            const previewLabel = document.createElement('span');
            previewLabel.className = 'editor-emoji-preview-label';
            previewLabel.textContent = t('editor.profile.emoji_preview') || 'プレビュー';
            const previewBody = document.createElement('span');
            previewBody.className = 'editor-emoji-preview-body';
            previewDiv.appendChild(previewLabel);
            previewDiv.appendChild(previewBody);
            fieldDiv.appendChild(previewDiv);
          }

          form.appendChild(fieldDiv);
        });

        // カスタム絵文字プレビュー: 入力のたびに保存時と同じタグ解決で描画し直す
        const updateEmojiPreviews = () => {
          const profileObj = {};
          EMOJI_PREVIEW_FIELD_KEYS.forEach(key => {
            const inp = form.querySelector(`.editor-input[data-key="${key}"]`);
            if (inp && inp.value) profileObj[key] = inp.value;
          });
          form.querySelectorAll('.editor-emoji-preview').forEach(previewDiv => {
            const key = previewDiv.dataset.previewFor;
            const inp = form.querySelector(`.editor-input[data-key="${key}"]`);
            const html = buildProfileEmojiPreviewHtml(
              inp ? inp.value : '',
              latestEvent && latestEvent.tags,
              profileObj
            );
            const body = previewDiv.querySelector('.editor-emoji-preview-body');
            if (html) {
              if (body) body.innerHTML = html;
              previewDiv.hidden = false;
            } else {
              if (body) body.innerHTML = '';
              previewDiv.hidden = true;
            }
          });
        };
        form.addEventListener('input', updateEmojiPreviews);
        updateEmojiPreviews();
        // 絵文字セットの読み込み完了後にもプレビューを追随させる（多重登録防止）
        if (typeof window !== 'undefined') {
          if (modal.__emojiPreviewUpdateHandler) {
            window.removeEventListener('customEmoji:updated', modal.__emojiPreviewUpdateHandler);
          }
          modal.__emojiPreviewUpdateHandler = () => {
            if (editorStillOpen()) updateEmojiPreviews();
          };
          window.addEventListener('customEmoji:updated', modal.__emojiPreviewUpdateHandler);
        }

        // NIP-24 birthday (年 / 月 / 日 すべて任意)
        const birthdayFieldDiv = document.createElement('div');
        birthdayFieldDiv.className = 'editor-field';
        const birthdayLabel = document.createElement('label');
        birthdayLabel.textContent = t('editor.profile.birthday') || '誕生日 (NIP-24)';
        birthdayFieldDiv.appendChild(birthdayLabel);
        const birthdayRow = document.createElement('div');
        birthdayRow.className = 'editor-birthday-row';
        const existingBirthday = (baseObject.birthday && typeof baseObject.birthday === 'object' && !Array.isArray(baseObject.birthday))
          ? baseObject.birthday
          : {};
        [
          { part: 'year', labelKey: 'editor.profile.birthday_year', placeholder: 'YYYY', min: '1', max: '9999' },
          { part: 'month', labelKey: 'editor.profile.birthday_month', placeholder: 'MM', min: '1', max: '12' },
          { part: 'day', labelKey: 'editor.profile.birthday_day', placeholder: 'DD', min: '1', max: '31' }
        ].forEach(({ part, labelKey, placeholder, min, max }) => {
          const wrap = document.createElement('label');
          wrap.className = 'editor-birthday-part';
          const inp = document.createElement('input');
          inp.type = 'number';
          inp.inputMode = 'numeric';
          inp.className = 'editor-birthday-input';
          inp.dataset.birthdayPart = part;
          inp.placeholder = placeholder;
          inp.min = min;
          inp.max = max;
          if (existingBirthday[part] !== undefined && existingBirthday[part] !== null && existingBirthday[part] !== '') {
            inp.value = String(existingBirthday[part]);
          }
          const unitSpan = document.createElement('span');
          unitSpan.textContent = t(labelKey) || part;
          wrap.appendChild(inp);
          wrap.appendChild(unitSpan);
          birthdayRow.appendChild(wrap);
        });
        birthdayFieldDiv.appendChild(birthdayRow);
        form.appendChild(birthdayFieldDiv);

        // NIP-24 bot チェックボックス
        const botFieldDiv = document.createElement('div');
        botFieldDiv.className = 'editor-field editor-field-checkbox';
        const botLabel = document.createElement('label');
        botLabel.className = 'editor-checkbox-label';
        const botInput = document.createElement('input');
        botInput.type = 'checkbox';
        botInput.className = 'editor-checkbox-input';
        botInput.dataset.key = 'bot';
        botInput.checked = baseObject.bot === true;
        const botText = document.createElement('span');
        botText.textContent = t('editor.profile.bot') || 'Botアカウントとしてマークする (NIP-24)';
        botLabel.appendChild(botInput);
        botLabel.appendChild(botText);
        botFieldDiv.appendChild(botLabel);
        form.appendChild(botFieldDiv);

        currentSec.appendChild(form);
        formRendered = true;
        if (newSaveBtn && !isSaving) newSaveBtn.disabled = false;
      } else if (savedSec && activeTab === 'saved' && snapContainer) {
        renderProfileSnapshotsUI(snapContainer, pubkey, (restoredData) => {
          if (!restoredData) return;
          const next = { ...baseObject, ...restoredData };
          if (!Object.prototype.hasOwnProperty.call(restoredData, 'birthday')) {
            delete next.birthday;
          }
          if (!Object.prototype.hasOwnProperty.call(restoredData, 'bot')) {
            delete next.bot;
          }
          baseObject = next;
          activeTab = 'current';
          renderProfileEditorStructure();
          if (statusEl) statusEl.textContent = t('editor.snapshot.loaded_msg') || '編集画面に読み込みました。内容確認後、保存で反映・発行できます。';
        });
      }

      const tabCurrent = contentEl.querySelector('#tabProfCurrent');
      const tabSaved = contentEl.querySelector('#tabProfSaved');

      if (tabCurrent) {
        tabCurrent.onclick = () => {
          activeTab = 'current';
          renderProfileEditorStructure();
        };
      }
      if (tabSaved) {
        tabSaved.onclick = () => {
          activeTab = 'saved';
          renderProfileEditorStructure();
        };
      }
    }

  } catch (e) {
    console.error('Error opening profile editor:', e);
  }
}

/**
 * モーダルを閉じる
 */
function closeProfileEditor() {
  const modal = document.getElementById('profileEditModal');
  if (modal) {
    modal.hidden = true;
    const statusEl = document.getElementById('profileEditStatus');
    if (statusEl) statusEl.textContent = '';
  }
}

/**
 * 確認ダイアログをモーダル内にオーバーレイとして表示する
 * @param {HTMLElement} parentElement - オーバーレイを追加する親要素（モーダル）
 * @returns {Promise<boolean>} ユーザーが確認した場合は true、キャンセルの場合は false
 */
function showConfirmDialog(parentElement, isNewProfile = false) {
  return new Promise((resolve) => {
    // オーバーレイ要素の作成
    const overlay = document.createElement('div');
    overlay.className = 'editor-confirm-overlay';

    // ダイアログ要素の作成
    const dialog = document.createElement('div');
    dialog.className = 'editor-confirm-dialog';

    // メッセージの作成
    const msg = document.createElement('div');
    msg.className = 'editor-confirm-msg';

    const titleText = isNewProfile 
      ? (t('editor.profile.confirm_new_title') || 'プロフィールを公開しますか？')
      : (t('editor.profile.confirm') || 'プロフィールを更新しますか？');

    const detailText = isNewProfile
      ? (t('editor.profile.confirm_new_detail') || 'この新しいアカウントにプロフィール情報(kind:0)を発行・保存します。')
      : (t('editor.profile.confirm_detail') || 'この操作は既存のプロフィール情報を更新・上書きします。');

    msg.innerHTML = `<strong>${titleText}</strong><br><br>${detailText}`;

    // ボタンコンテナ
    const btnContainer = document.createElement('div');
    btnContainer.className = 'editor-confirm-actions';

    // キャンセルボタン（セカンダリボタン）
    const cancelBtn = document.createElement('button');
    cancelBtn.textContent = t('editor.common.cancel') || 'Cancel';
    cancelBtn.className = 'secondary';
    cancelBtn.type = 'button';
    cancelBtn.onclick = () => {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      resolve(false);
    };

    // 確定ボタン（プライマリボタン）
    const okBtn = document.createElement('button');
    okBtn.textContent = t('editor.common.confirm_publish') || 'Publish';
    okBtn.type = 'button';
    okBtn.onclick = () => {
      if (overlay.parentNode) overlay.parentNode.removeChild(overlay);
      resolve(true);
    };

    btnContainer.appendChild(cancelBtn);
    btnContainer.appendChild(okBtn);

    dialog.appendChild(msg);
    dialog.appendChild(btnContainer);
    overlay.appendChild(dialog);
    
    // 親要素がrelativeでない場合は設定
    if (getComputedStyle(parentElement).position === 'static') {
      parentElement.style.position = 'relative';
    }
    
    parentElement.appendChild(overlay);
  });
}

const PROFILE_SNAPSHOTS_KEY_BASE = 'profile_snapshots';

export function getProfileSnapshotsStorageKey(pubkey) {
  const pk = pubkey || (typeof localStorage !== 'undefined' ? localStorage.getItem('pubkey') : null);
  if (!pk) return PROFILE_SNAPSHOTS_KEY_BASE;
  return `${PROFILE_SNAPSHOTS_KEY_BASE}.${pk.toLowerCase()}`;
}

export function loadProfileSnapshots(pubkey) {
  try {
    const key = getProfileSnapshotsStorageKey(pubkey);
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

export function saveProfileSnapshots(pubkey, snapshots) {
  try {
    const key = getProfileSnapshotsStorageKey(pubkey);
    localStorage.setItem(key, JSON.stringify(snapshots || []));
  } catch (e) {}
}

export function createProfileSnapshot(pubkey, profileData, name = null) {
  if (!pubkey) pubkey = typeof localStorage !== 'undefined' ? localStorage.getItem('pubkey') : null;
  if (!pubkey || !profileData || typeof profileData !== 'object') return null;

  const snapshots = loadProfileSnapshots(pubkey);
  const now = Date.now();
  const dateStr = new Date(now).toLocaleString();
  const displayName = profileData.display_name || profileData.name || '名称未設定';
  const snapshotName = name || `${displayName} (${dateStr})`;

  const newSnap = {
    id: `snap_prof_${now}_${Math.random().toString(36).substring(2, 7)}`,
    name: snapshotName,
    timestamp: now,
    data: JSON.parse(JSON.stringify(profileData))
  };

  snapshots.unshift(newSnap);
  if (snapshots.length > 30) snapshots.length = 30;
  saveProfileSnapshots(pubkey, snapshots);
  return newSnap;
}

export function renderProfileSnapshotsUI(container, pubkey, onApply) {
  if (!container) return;
  const targetPk = pubkey || (typeof localStorage !== 'undefined' ? localStorage.getItem('pubkey') : null);
  const snapshots = loadProfileSnapshots(targetPk);

  container.innerHTML = '';

  if (snapshots.length === 0) {
    const emptyDiv = document.createElement('div');
    emptyDiv.className = 'muted p-16 text-center text-sm';
    emptyDiv.textContent = t('editor.snapshot.empty') || '保存されたリストはありません。';
    container.appendChild(emptyDiv);
    return;
  }

  const listContainer = document.createElement('div');
  listContainer.className = 'snapshot-list-container gap-8 column';

  snapshots.forEach((snap, idx) => {
    const card = document.createElement('div');
    card.className = 'snapshot-card panel p-12 mb-8 border rounded';

    const pData = snap.data || {};
    const dName = pData.display_name || pData.name || '名称未設定';
    const pictureUrl = pData.picture || '';
    const dateText = new Date(snap.timestamp).toLocaleString();

    card.innerHTML = `
      <div class="snapshot-header row align-center space-between gap-8 mb-4">
        <div class="row align-center gap-8" style="flex:1;">
          ${pictureUrl ? `<img src="${pictureUrl}" style="width:28px; height:28px; border-radius:50%; object-fit:cover;">` : `<span style="display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;">${renderIconHtml('user', { className: 'icon' })}</span>`}
          <input type="text" class="snapshot-title-input font-bold" value="${snap.name || dName}" placeholder="${t('editor.snapshot.name_placeholder')}" style="flex:1; border:1px solid transparent; background:transparent; color:inherit;">
        </div>
      </div>
      <div class="text-xs muted mb-8">${dateText}</div>
      <div class="snapshot-actions row gap-8">
        <button type="button" class="small restore-snap-btn">${t('editor.snapshot.restore') || '編集画面に読み込む'}</button>
        <button type="button" class="small secondary delete-snap-btn">${t('editor.snapshot.delete') || '削除'}</button>
      </div>
    `;

    const titleInput = card.querySelector('.snapshot-title-input');
    if (titleInput) {
      titleInput.onfocus = () => { titleInput.style.borderColor = 'var(--border)'; titleInput.style.background = 'var(--panel)'; };
      titleInput.onblur = () => {
        titleInput.style.borderColor = 'transparent';
        titleInput.style.background = 'transparent';
        snap.name = titleInput.value.trim() || `${dName} (${dateText})`;
        snapshots[idx] = snap;
        saveProfileSnapshots(targetPk, snapshots);
      };
    }

    const restoreBtn = card.querySelector('.restore-snap-btn');
    if (restoreBtn) {
      restoreBtn.onclick = () => {
        showConfirmModal(
          t('editor.snapshot.restore') || '編集画面に読み込む',
          t('editor.snapshot.confirm_restore') || 'この保存データを編集画面に読み込みますか？',
          () => {
            if (typeof onApply === 'function') {
              onApply(snap.data);
            }
          }
        );
      };
    }

    const deleteBtn = card.querySelector('.delete-snap-btn');
    if (deleteBtn) {
      deleteBtn.onclick = () => {
        showConfirmModal(
          t('editor.snapshot.delete') || '削除',
          t('editor.snapshot.confirm_delete') || 'このバックアップを削除しますか？',
          () => {
            snapshots.splice(idx, 1);
            saveProfileSnapshots(targetPk, snapshots);
            renderProfileSnapshotsUI(container, targetPk, onApply);
          }
        );
      };
    }

    listContainer.appendChild(card);
  });

  container.appendChild(listContainer);
}
