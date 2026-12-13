// ============================================================================
// グローバルフィード用リレーセレクタ
// ============================================================================

import { t, getLang, applyTranslations } from '../../utils/i18n.js';
import { createIconEl } from '../../utils/utils.js';
import { loadRelaysForAccount } from '../../core/relay.js';
import { SUPPORTED_LANGUAGES, shouldDisplayGlobalEvent } from '../timeline/lang-filter.js';

function countReadRelays(relays) {
  return (relays || []).filter(r => {
    const o = typeof r === 'string' ? { url: r, read: true } : r;
    return o && o.read !== false;
  }).length;
}

function formatRelayCountLabel(n) {
  const s = String(n);
  return n === 1
    ? t('globalRelay.count_1', { n: s })
    : t('globalRelay.count', { n: s });
}

function formatHomePlusLabel(n) {
  return t('globalRelay.home_and_relays', { n: String(n) });
}

/**
 * グローバルフィード用リレー選択モーダルを表示
 */
export function showGlobalRelaySelector(state, settingsManager, onSelect) {
  const relays = state.relays || [];
  // モーダル重複生成を防止（特にタッチ端末の再発火対策）
  try {
    if (typeof document !== 'undefined') {
      const existing = document.querySelector('.modal.relay-selector-modal');
      if (existing) return; // すでに表示中
    }
  } catch (e) { }

  const mergeHome = settingsManager.get('globalMergeHome') === true;
  // null/undefined=全リレー、[]=ホームのみ（mergeHome時）、array=部分選択
  const rawGlobalRelay = settingsManager.get('globalRelay');
  const allRelaysSelected = rawGlobalRelay === null || typeof rawGlobalRelay === 'undefined';
  let selectedRelays = null;
  if (typeof rawGlobalRelay === 'string') {
    selectedRelays = rawGlobalRelay ? [rawGlobalRelay] : [];
  } else if (Array.isArray(rawGlobalRelay)) {
    selectedRelays = rawGlobalRelay;
  }

  const isLoggedIn = (() => {
    try { return !!localStorage.getItem('pubkey'); } catch (e) { return false; }
  })();

  // モーダル作成 (DOMメソッドで安全に生成し、i18n対応)
  const modal = document.createElement('div');
  // 重複防止判定で識別できるようクラス付与
  modal.className = 'modal relay-selector-modal';

  const body = document.createElement('div');
  body.className = 'modal-body panel';

  const h2 = document.createElement('h2');
  h2.setAttribute('data-i18n', 'globalRelay.title');
  body.appendChild(h2);

  const p = document.createElement('p');
  p.className = 'muted';
  p.setAttribute('data-i18n', 'globalRelay.summary');
  body.appendChild(p);

  const selector = document.createElement('div');
  selector.id = 'relaySelector';
  selector.className = 'relay-selector';
  body.appendChild(selector);

  const row = document.createElement('div');
  row.className = 'row';
  row.style.marginTop = '12px';

  const confirmBtn = document.createElement('button');
  confirmBtn.id = 'confirmRelay';
  confirmBtn.type = 'button';
  confirmBtn.className = 'primary';
  confirmBtn.setAttribute('data-i18n', 'confirm.yes');

  const cancelBtn = document.createElement('button');
  cancelBtn.id = 'cancelRelay';
  cancelBtn.type = 'button';
  cancelBtn.className = 'secondary';
  cancelBtn.setAttribute('data-i18n', 'cancel');

  row.appendChild(confirmBtn);
  row.appendChild(cancelBtn);
  body.appendChild(row);

  modal.appendChild(body);
  document.body.appendChild(modal);

  // ホームタイムラインオプション（先頭）
  const homeOption = document.createElement('label');
  homeOption.className = 'relay-option';

  const homeInput = document.createElement('input');
  homeInput.type = 'checkbox';
  homeInput.name = 'globalRelay_home';
  homeInput.checked = mergeHome;
  homeInput.disabled = !isLoggedIn;

  const homeSpan = document.createElement('span');
  homeSpan.setAttribute('data-i18n', 'globalRelay.home_option');

  homeOption.appendChild(homeInput);
  homeOption.appendChild(homeSpan);
  selector.appendChild(homeOption);

  if (!isLoggedIn) {
    const homeHint = document.createElement('p');
    homeHint.className = 'muted';
    homeHint.style.margin = '4px 0 8px 0';
    homeHint.style.fontSize = '0.85em';
    homeHint.setAttribute('data-i18n', 'globalRelay.home_login_required');
    selector.appendChild(homeHint);
  }

  // リレーリストを表示
  // 注: 「全て」専用チェックは置かない。read対象が全選択または0件なら全体扱い（ホームマージ時を除く）。
  let totalReadCount = 0;

  // 個別リレーオプション追加（read有効のみ）
  relays.forEach(relay => {
    const relayObj = typeof relay === 'string' ? { url: relay, read: true } : relay;
    if (!relayObj.read) return; // 読込無効は除外
    totalReadCount++;

    const option = document.createElement('label');
    option.className = 'relay-option';

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.name = 'globalRelay_item';
    input.value = relayObj.url;

    const isSelected = Array.isArray(selectedRelays) && selectedRelays.some(u => {
      const uNorm = u ? u.replace(/\/+$/, '').toLowerCase() : '';
      const rNorm = relayObj.url ? relayObj.url.replace(/\/+$/, '').toLowerCase() : '';
      return uNorm === rNorm;
    });

    if (mergeHome && Array.isArray(selectedRelays) && selectedRelays.length === 0) {
      input.checked = false;
    } else if (allRelaysSelected || (Array.isArray(selectedRelays) && selectedRelays.length === 0)) {
      input.checked = true;
    } else if (isSelected) {
      input.checked = true;
    }

    const span = document.createElement('span');
    span.textContent = relayObj.url; // リレーURLはそのままリテラルで表示

    option.appendChild(input);
    option.appendChild(span);
    selector.appendChild(option);
  });

  // 言語フィルタセクション
  const langSection = document.createElement('div');
  langSection.className = 'global-lang-filter-section';
  langSection.style.marginTop = '16px';
  langSection.style.paddingTop = '12px';
  langSection.style.borderTop = '1px solid var(--border)';

  const langTitle = document.createElement('h3');
  langTitle.setAttribute('data-i18n', 'globalRelay.lang_filter_title');
  langTitle.style.margin = '0 0 8px 0';
  langTitle.style.fontSize = '1em';
  langSection.appendChild(langTitle);

  const langEnableLabel = document.createElement('label');
  langEnableLabel.className = 'relay-option';
  langEnableLabel.style.padding = '4px 0';

  const langEnableInput = document.createElement('input');
  langEnableInput.type = 'checkbox';
  langEnableInput.id = 'globalLangFilterEnabledCheck';
  langEnableInput.checked = settingsManager.get('globalLangFilterEnabled') === true;

  const langEnableSpan = document.createElement('span');
  langEnableSpan.setAttribute('data-i18n', 'globalRelay.lang_filter_enable');

  langEnableLabel.appendChild(langEnableInput);
  langEnableLabel.appendChild(langEnableSpan);
  langSection.appendChild(langEnableLabel);

  const langEnableHint = document.createElement('div');
  langEnableHint.setAttribute('data-i18n', 'globalRelay.lang_filter_hint');
  langEnableHint.style.fontSize = '0.8em';
  langEnableHint.style.color = 'var(--text-muted)';
  langEnableHint.style.paddingLeft = '24px';
  langEnableHint.style.marginTop = '-2px';
  langEnableHint.style.marginBottom = '6px';
  langSection.appendChild(langEnableHint);

  const langOptionsContainer = document.createElement('div');
  langOptionsContainer.id = 'globalLangOptionsContainer';
  langOptionsContainer.style.marginTop = '8px';
  langOptionsContainer.style.paddingLeft = '4px';

  const presetRow = document.createElement('div');
  presetRow.style.display = 'flex';
  presetRow.style.flexWrap = 'wrap';
  presetRow.style.gap = '6px';
  presetRow.style.marginBottom = '8px';

  const createPresetBtn = (i18nKey, onClick) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'secondary';
    btn.style.padding = '2px 8px';
    btn.style.fontSize = '0.8em';
    btn.setAttribute('data-i18n', i18nKey);
    btn.onclick = (e) => {
      e.preventDefault();
      onClick();
    };
    return btn;
  };

  const langGrid = document.createElement('div');
  langGrid.style.display = 'grid';
  langGrid.style.gridTemplateColumns = 'repeat(auto-fill, minmax(120px, 1fr))';
  langGrid.style.gap = '6px';
  langGrid.style.maxHeight = '140px';
  langGrid.style.overflowY = 'auto';

  const currentSelected = new Set(Array.isArray(settingsManager.get('globalLangFilterSelected'))
    ? settingsManager.get('globalLangFilterSelected')
    : ['jpn']);

  const isEn = getLang() === 'en';

  const langCheckboxes = [];
  SUPPORTED_LANGUAGES.forEach(lang => {
    const lLabel = document.createElement('label');
    lLabel.style.display = 'flex';
    lLabel.style.alignItems = 'center';
    lLabel.style.gap = '6px';
    lLabel.style.fontSize = '0.85em';
    lLabel.style.cursor = 'pointer';
    lLabel.style.whiteSpace = 'nowrap';

    const lInput = document.createElement('input');
    lInput.type = 'checkbox';
    lInput.name = 'globalLang_item';
    lInput.value = lang.code;
    lInput.checked = currentSelected.has(lang.code);

    const lSpan = document.createElement('span');
    if (lang.flag) {
      lSpan.appendChild(document.createTextNode(`${lang.flag} `));
    } else if (lang.code === 'und') {
      lSpan.appendChild(createIconEl('globe', { className: 'icon icon-sm icon-inline' }));
    }
    const lText = document.createElement('span');
    lText.setAttribute('data-i18n', `globalRelay.lang_${lang.code}`);
    lText.textContent = isEn ? lang.nameEn : lang.nameJa;
    lSpan.appendChild(lText);

    lLabel.appendChild(lInput);
    lLabel.appendChild(lSpan);
    langGrid.appendChild(lLabel);
    langCheckboxes.push(lInput);
  });

  presetRow.appendChild(createPresetBtn('globalRelay.lang_preset_jpn', () => {
    langCheckboxes.forEach(cb => { cb.checked = (cb.value === 'jpn'); });
  }));
  presetRow.appendChild(createPresetBtn('globalRelay.lang_preset_jpn_eng', () => {
    langCheckboxes.forEach(cb => { cb.checked = (cb.value === 'jpn' || cb.value === 'eng'); });
  }));
  presetRow.appendChild(createPresetBtn('globalRelay.lang_preset_all', () => {
    langCheckboxes.forEach(cb => { cb.checked = true; });
  }));
  presetRow.appendChild(createPresetBtn('globalRelay.lang_preset_clear', () => {
    langCheckboxes.forEach(cb => { cb.checked = false; });
  }));

  langOptionsContainer.appendChild(presetRow);
  langOptionsContainer.appendChild(langGrid);

  const langUndHint = document.createElement('div');
  langUndHint.setAttribute('data-i18n', 'globalRelay.lang_und_hint');
  langUndHint.style.fontSize = '0.8em';
  langUndHint.style.color = 'var(--text-muted)';
  langUndHint.style.paddingLeft = '4px';
  langUndHint.style.marginTop = '6px';
  langOptionsContainer.appendChild(langUndHint);

  langSection.appendChild(langOptionsContainer);

  body.insertBefore(langSection, row);

  // 決定ボタン
  confirmBtn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();

    const homeChecked = homeInput.checked;
    let selected = [];
    const items = modal.querySelectorAll('input[name="globalRelay_item"]');
    items.forEach(it => { try { if (it.checked) selected.push(it.value); } catch (e) { } });

    // 言語フィルタ設定保存
    const langFilterEnabled = langEnableInput.checked;
    const selectedLangs = [];
    langCheckboxes.forEach(cb => {
      if (cb.checked) selectedLangs.push(cb.value);
    });
    settingsManager.set('globalLangFilterEnabled', langFilterEnabled);
    settingsManager.set('globalLangFilterSelected', selectedLangs);

    // 言語フィルタの変更を即座に global フィードへ反映（メモリ・DOM の整理）
    try {
      if (state && state.feeds && state.feeds['global']) {
        const gfeed = state.feeds['global'];
        delete gfeed.paginationUntil;
        delete gfeed.mergedPaginationUntil;
        delete gfeed.perFilterUntil;
        if (Array.isArray(gfeed.list)) {
          gfeed.list = gfeed.list.filter(ev => shouldDisplayGlobalEvent(ev, state, settingsManager));
          gfeed.map = new Map();
          for (const ev of gfeed.list) {
            if (ev && ev.id) gfeed.map.set(ev.id, ev);
          }
        }
      }
      const el = document.getElementById('feed-global');
      if (el) el.innerHTML = '';
    } catch (e) { }

    settingsManager.set('globalMergeHome', homeChecked);

    if (!homeChecked) {
      // 未選択または全read選択なら「全体扱い」
      if (selected.length === 0 || selected.length === totalReadCount) {
        settingsManager.set('globalRelay', null);
        if (onSelect) onSelect(null);
      } else {
        settingsManager.set('globalRelay', selected);
        if (onSelect) onSelect(selected);
      }
    } else {
      if (selected.length === 0) {
        settingsManager.set('globalRelay', []);
        if (onSelect) onSelect([]);
      } else if (selected.length === totalReadCount) {
        settingsManager.set('globalRelay', null);
        if (onSelect) onSelect(null);
      } else {
        settingsManager.set('globalRelay', selected);
        if (onSelect) onSelect(selected);
      }
    }

    updateGlobalButtonLabel(settingsManager);

    // タッチ環境での再入を避けるため、soft reload 前に同期的にモーダルを閉じる
    try {
      if (modal.parentNode) document.body.removeChild(modal);
    } catch (e) { /* 無視 */ }

    // pool再生成とフィード再起動のため soft reload を実行
    try {
      if (typeof window !== 'undefined') {
        if (typeof window.softReload === 'function') {
          window.softReload();
        } else {
          // フォールバック: main.js 側イベントを発火
          try { window.dispatchEvent(new CustomEvent('softReloadRequest')); } catch (e) { }
        }
      }
    } catch (e) { /* 無視 */ }
  };

  // キャンセルボタン
  cancelBtn.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    setTimeout(() => {
      if (modal.parentNode) {
        document.body.removeChild(modal);
      }
    }, 50);
  };

  // 背景クリックで閉じる
  modal.onclick = (e) => {
    if (e.target === modal) {
      try { if (modal.parentNode) document.body.removeChild(modal); } catch (e) { }
    }
  };
  // モーダル内の翻訳を適用（data-i18nキー使用箇所）
  try { applyTranslations(modal); } catch (e) { }
}

/**
 * グローバルボタン用の表示ラベルを解決する
 */
export function resolveGlobalButtonLabel(settingsManager, targetPubkey) {
  if (!settingsManager) return { type: 'i18n', key: 'tabs.global' };
  const pubkey = targetPubkey || (typeof localStorage !== 'undefined' ? localStorage.getItem('pubkey') : null);
  const accountRelays = loadRelaysForAccount(pubkey);

  const mergeHome = settingsManager.get('globalMergeHome') === true;
  const relay = settingsManager.get('globalRelay');

  try {
    if (mergeHome) {
      if (Array.isArray(relay) && relay.length === 0) {
        return { type: 'i18n', key: 'tabs.home' };
      }
      if (!relay) {
        return { type: 'text', text: formatHomePlusLabel(countReadRelays(accountRelays)) };
      }
      if (Array.isArray(relay)) {
        return { type: 'text', text: formatHomePlusLabel(relay.length) };
      }
      if (typeof relay === 'string') {
        return { type: 'text', text: formatHomePlusLabel(1) };
      }
    }

    // ホームマージ OFF: リレーラベル
    if (!relay || (Array.isArray(relay) && relay.length === 0)) {
      return { type: 'text', text: formatRelayCountLabel(countReadRelays(accountRelays)) };
    }

    if (Array.isArray(relay)) {
      if (relay.length === 1) {
        return { type: 'text', text: t('globalRelay.count_1', { n: '1' }) };
      }
      return { type: 'text', text: t('globalRelay.count', { n: String(relay.length) }) };
    }

    if (typeof relay === 'string') {
      try {
        const url = new URL(relay);
        return { type: 'text', text: url.hostname };
      } catch {
        return { type: 'text', text: relay || t('tabs.global') };
      }
    }
  } catch (e) { }
  return { type: 'i18n', key: 'tabs.global' };
}

/**
 * グローバルタブと同じ表示文字列を返す
 */
export function getGlobalButtonDisplayText(settingsManager, targetPubkey) {
  const resolved = resolveGlobalButtonLabel(settingsManager, targetPubkey);
  if (resolved && resolved.type === 'text') return resolved.text;
  const key = (resolved && resolved.key) || 'tabs.global';
  return t(key);
}

/**
 * グローバルボタンのラベルをリレー/ホーム設定で更新
 */
export function updateGlobalButtonLabel(settingsManager, targetPubkey, options = {}) {
  const btn = document.querySelector('.tab[data-tab="global"]');

  const setPlainLabel = (text) => {
    if (!btn) return;
    btn.textContent = text;
    try { btn.removeAttribute('data-i18n'); } catch (e) { }
    try { if (btn.dataset) delete btn.dataset.i18nLang; } catch (e) { }
  };

  const setI18nLabel = (key) => {
    if (!btn) return;
    try { btn.setAttribute('data-i18n', key); } catch (e) { }
    try { if (btn.dataset) delete btn.dataset.i18nLang; } catch (e) { }
    try { applyTranslations(btn); } catch (e) { }
  };

  if (btn && settingsManager) {
    const resolved = resolveGlobalButtonLabel(settingsManager, targetPubkey);
    if (resolved.type === 'i18n') {
      setI18nLabel(resolved.key);
    } else {
      setPlainLabel(resolved.text);
    }
  }

  if (!options || options.notify !== false) {
    try {
      if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
        window.dispatchEvent(new CustomEvent('nokakoi:globalRelayUpdated'));
      }
    } catch (_e) { }
  }
}

/**
 * グローバルタブの長押し・右クリックメニューセットアップ
 */
export function setupGlobalTabSelector(state, settingsManager, onSelect) {
  const btn = document.querySelector('.tab[data-tab="global"]');
  if (!btn) return;

  let longPressTimer = null;
  let startX, startY;
  let hasMoved = false;
  let longPressTriggered = false;

  // タッチデバイス用長押し
  btn.addEventListener('touchstart', (e) => {
    const touch = e.touches[0];
    startX = touch.clientX;
    startY = touch.clientY;
    hasMoved = false;
    longPressTriggered = false;

    longPressTimer = setTimeout(() => {
      longPressTriggered = true;
      showGlobalRelaySelector(state, settingsManager, onSelect);
    }, 600);
    e.preventDefault();
  }, { passive: false });

  btn.addEventListener('touchmove', (e) => {
    if (hasMoved) return;
    const touch = e.touches[0];
    if (Math.abs(touch.clientX - startX) > 10 || Math.abs(touch.clientY - startY) > 10) {
      hasMoved = true;
      if (longPressTimer) clearTimeout(longPressTimer);
    }
  }, { passive: true });

  btn.addEventListener('touchend', (e) => {
    e.preventDefault();
    if (longPressTimer) clearTimeout(longPressTimer);
    if (!longPressTriggered && !hasMoved) {
      btn.click();
    }
  });

  // デスクトップ用右クリック
  btn.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    showGlobalRelaySelector(state, settingsManager, onSelect);
    return false;
  });

  // ボタンラベル初期化（起動時の初期反映なので変更通知は出さない）
  updateGlobalButtonLabel(settingsManager, undefined, { notify: false });
}
