// ============================================================================
// リレー設定UI
// ============================================================================

import { $, setStatus, showToast } from '../../utils/utils.js';
import { defaultRelays, saveRelays, getReadRelays, saveRelaysForAccount } from '../../core/relay.js';
import { getSimplePool } from '../../core/nostr-compat.js';
import { showConfirmModal } from '../../ui/modals/modals.js';
import { t } from '../../utils/i18n.js';
import { createRelaySnapshot, renderRelaySnapshotsUI } from './relay-snapshots.js';
import { publishDefaultNip65RelayList } from '../../core/replaceable-event.js';
import { getRelayFromPool } from '../../core/relay/relay-connection.js';
import { getRelayStateEntry, observePoolRelay, isRelayRestricted } from '../../core/relay/relay-state.js';

const RELAY_HEALTH_CHECK_BASE_URL = 'https://nokakoi.com/docs/relays/';

const STATUS_TITLE_FALLBACKS = {
  connected: '接続中',
  connecting: '接続試行中',
  restricted: '認証・制限あり',
  disconnected: '切断',
  unknown: '状態不明'
};

let _relayDotStateRef = null;
let _relayDotTimer = null;
let _relayPoolListenerBound = false;

/**
 * 単一リレーの現在の接続状態を判定する
 */
export function resolveRelayConnectionStatus(state, url) {
  const trimmed = typeof url === 'string' ? url.trim() : '';
  if (!trimmed) return 'unknown';

  const effectiveState = state || (typeof window !== 'undefined' ? window.__nostrState : null);
  let rs = null;
  try {
    rs = getRelayStateEntry(trimmed);
  } catch (e) { }

  try {
    const poolRelay = getRelayFromPool(effectiveState && effectiveState.pool, trimmed);
    if (poolRelay) {
      try { observePoolRelay(poolRelay, trimmed); } catch (e) { }
      try { rs = getRelayStateEntry(trimmed) || rs; } catch (e) { }
      const ws = poolRelay && poolRelay.ws;
      if (ws && typeof ws.readyState === 'number') {
        if (ws.readyState === 0) return 'connecting';
        if (ws.readyState === 1) return isRelayRestricted(poolRelay, rs) ? 'restricted' : 'connected';
        if (ws.readyState === 2 || ws.readyState === 3) {
          return (rs && rs.closedRestricted) ? 'restricted' : 'disconnected';
        }
      }
    }
  } catch (e) { }

  try {
    if (rs && rs.closedRestricted) return 'restricted';
    if (rs && typeof rs.connected === 'boolean') {
      return rs.connected ? 'connected' : 'disconnected';
    }
  } catch (e) { }

  return 'unknown';
}

function getRelayStatusTitle(status) {
  const key = `relays.status.${status}`;
  const translated = t(key);
  return translated !== key ? translated : (STATUS_TITLE_FALLBACKS[status] || '');
}

/**
 * リレー一覧からリレー健康診断ページの URL を組み立てる
 */
export function buildRelayHealthCheckUrl(relays) {
  if (!Array.isArray(relays) || relays.length === 0) {
    return RELAY_HEALTH_CHECK_BASE_URL;
  }
  const seen = new Set();
  const urls = [];
  for (const item of relays) {
    const raw = typeof item === 'string' ? item : (item && item.url ? item.url : '');
    const trimmed = String(raw || '').trim();
    if (!/^wss?:\/\//i.test(trimmed)) continue;
    const normalized = trimmed.replace(/\/+$/, '');
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    urls.push(normalized);
  }
  if (!urls.length) return RELAY_HEALTH_CHECK_BASE_URL;
  return `${RELAY_HEALTH_CHECK_BASE_URL}?relays=${encodeURIComponent(urls.join(','))}`;
}

/**
 * 既に描画されている .relay-item 内の接続ドットだけを最新化する
 */
export function refreshRelayStatusDots(state = null) {
  try {
    const container = document.getElementById('relayList');
    if (!container) return;
    const effectiveState = state || _relayDotStateRef || (typeof window !== 'undefined' ? window.__nostrState : null);
    const items = container.querySelectorAll('.relay-item');
    items.forEach(item => {
      const dot = item.querySelector('.relay-status-dot');
      if (!dot) return;
      const input = item.querySelector('[data-field="url"]');
      const url = (input && input.value ? input.value : (dot.dataset ? dot.dataset.relayUrl : '')) || '';
      const status = resolveRelayConnectionStatus(effectiveState, url);
      dot.className = `relay-status-dot relay-status-dot--${status}`;
      dot.dataset.relayUrl = url.trim();
      dot.title = getRelayStatusTitle(status);
    });
  } catch (e) { }
}

/**
 * リレーリストUIを描画
 * ---- 修正: innerHTML を直接使わず DOM API で要素を構築（XSS 対策）
 */
export function renderRelayList(relays, state = null) {
  const container = $('#relayList');
  if (!container) return;

  const effectiveState = state || _relayDotStateRef || (typeof window !== 'undefined' ? window.__nostrState : null);

  const countBadge = document.getElementById('relayCountBadge');
  if (countBadge) {
    countBadge.textContent = t('editor.relay_snapshot.count', { n: relays.length }) || `${relays.length} Relays`;
  }

  container.innerHTML = '';

  relays.forEach((relay, index) => {
    const item = document.createElement('div');
    item.className = 'relay-item';
    item.dataset.index = index;

    // 接続状態ドット
    const dot = document.createElement('span');
    const relayUrl = relay && relay.url ? relay.url : '';
    const connStatus = resolveRelayConnectionStatus(effectiveState, relayUrl);
    dot.className = `relay-status-dot relay-status-dot--${connStatus}`;
    dot.dataset.relayUrl = String(relayUrl).trim();
    dot.title = getRelayStatusTitle(connStatus);
    dot.setAttribute('aria-hidden', 'true');

    // URL入力欄
    const urlInput = document.createElement('input');
    urlInput.type = 'text';
    urlInput.value = relay.url || '';
    urlInput.placeholder = t('relay.input.placeholder');
    urlInput.setAttribute('data-field', 'url');
    urlInput.name = `relay_url_${index}`;
    urlInput.id = `relay_url_${index}`;
    urlInput.setAttribute('aria-label', t('relay.input.placeholder') || 'Relay URL');
    // 任意: 極端に長いペイロード対策として長さ制限
    try { urlInput.maxLength = 256; } catch (e) { }

    // read チェック + ラベル
    const readLabel = document.createElement('label');
    const readCheckbox = document.createElement('input');
    readCheckbox.type = 'checkbox';
    readCheckbox.checked = !!relay.read;
    readCheckbox.setAttribute('data-field', 'read');
    readLabel.appendChild(readCheckbox);
    const readSpan = document.createElement('span');
    readSpan.textContent = t('relay.field.read');
    readLabel.appendChild(readSpan);

    // write チェック + ラベル
    const writeLabel = document.createElement('label');
    const writeCheckbox = document.createElement('input');
    writeCheckbox.type = 'checkbox';
    writeCheckbox.checked = !!relay.write;
    writeCheckbox.setAttribute('data-field', 'write');
    writeLabel.appendChild(writeCheckbox);
    const writeSpan = document.createElement('span');
    writeSpan.textContent = t('relay.field.write');
    writeLabel.appendChild(writeSpan);

    // 削除ボタン
    const removeBtn = document.createElement('button');
    removeBtn.className = 'btn-remove';
    removeBtn.type = 'button';
    removeBtn.title = t('relay.btn.remove.title');
    removeBtn.textContent = '×';

    // 既定順で要素追加
    item.appendChild(dot);
    item.appendChild(urlInput);
    item.appendChild(readLabel);
    item.appendChild(writeLabel);
    item.appendChild(removeBtn);

    container.appendChild(item);
  });

  // 自分のリレーが多いときだけ、柔らかい案内を1行（自動削除・警告はしない）
  if (relays.length >= 5) {
    const hint = document.createElement('p');
    hint.className = 'relay-count-hint';
    const key = 'relay.count.hint';
    const translated = t(key);
    hint.textContent = translated !== key
      ? translated
      : 'リレーは2〜4本くらいがおすすめだよ（NIP-65）。多いと、古いスマホでは広場の復帰時などに重くなることがあるよ';
    container.appendChild(hint);
  }

  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent('nokakoi:settings-summary-dirty'));
    }
  } catch (e) { }
}

/**
 * UIからリレーリストを取得
 */
function getRelayListFromUI() {
  const container = $('#relayList');
  if (!container) return [];

  const items = container.querySelectorAll('.relay-item');
  const relays = [];

  items.forEach(item => {
    const urlInput = item.querySelector('[data-field="url"]');
    const readCheckbox = item.querySelector('[data-field="read"]');
    const writeCheckbox = item.querySelector('[data-field="write"]');

    const url = (urlInput && urlInput.value) ? urlInput.value.trim() : '';
    // URLが空でなく有効な場合のみ追加
    if (url && (url.startsWith('wss://') || url.startsWith('ws://'))) {
      relays.push({
        url: url,
        read: readCheckbox ? readCheckbox.checked : true,
        write: writeCheckbox ? writeCheckbox.checked : true
      });
    }
  });

  return relays;
}

/**
 * リレー設定パネルのセットアップ
 */
export function setupRelaySettingsUI(state, relayConnect, getSimplePool, restartFeeds) {
  _relayDotStateRef = state;
  const container = $('#relayList');
  const addBtn = $('#addRelay');
  const saveBtn = $('#saveRelays');
  const resetBtn = $('#resetRelays');

  if (container) {
    container.__renderRelayList = () => renderRelayList(state.relays, state);
  }

  // 初期描画
  renderRelayList(state.relays, state);

  // リレー健康診断連携ボタン
  const openRelayHealthBtn = document.getElementById('openRelayHealthBtn');
  if (openRelayHealthBtn) {
    openRelayHealthBtn.onclick = () => {
      const current = getRelayListFromUI();
      const targetUrl = buildRelayHealthCheckUrl(current.length ? current : (state && state.relays));
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    };
  }

  // リレー接続状態ドットの同期（パネルを開いている間だけ定期更新）
  const relayPanel = document.getElementById('relayPanel');
  const syncRelayDotTimer = () => {
    if (_relayDotTimer) {
      clearInterval(_relayDotTimer);
      _relayDotTimer = null;
    }
    if (relayPanel && relayPanel.open) {
      refreshRelayStatusDots(_relayDotStateRef);
      _relayDotTimer = setInterval(() => {
        if (!relayPanel.open) {
          clearInterval(_relayDotTimer);
          _relayDotTimer = null;
          return;
        }
        refreshRelayStatusDots(_relayDotStateRef);
      }, 3000);
    }
  };
  if (relayPanel && relayPanel.dataset && relayPanel.dataset.dotSyncBound !== '1') {
    relayPanel.dataset.dotSyncBound = '1';
    relayPanel.addEventListener('toggle', syncRelayDotTimer);
  }
  syncRelayDotTimer();

  if (typeof window !== 'undefined' && !_relayPoolListenerBound) {
    _relayPoolListenerBound = true;
    window.addEventListener('relay:poolReady', () => {
      refreshRelayStatusDots(_relayDotStateRef);
    });
  }

  // リレー追加ボタン
  if (addBtn) {
    addBtn.onclick = () => {
      state.relays.push({ url: '', read: true, write: true });
      renderRelayList(state.relays);
      // 新規入力欄にフォーカス
      const items = container.querySelectorAll('.relay-item');
      const lastItem = items[items.length - 1];
      if (lastItem) {
        const input = lastItem.querySelector('[data-field="url"]');
        if (input) {
          input.focus();
        }
      }
    };
  }

  // リレー削除ボタン（イベント委譲）
  if (container) {
    container.addEventListener('click', (e) => {
      if (e.target.classList.contains('btn-remove')) {
        const item = e.target.closest('.relay-item');
        if (!item) return;
        const index = parseInt(item.dataset.index, 10);
        if (!isNaN(index)) {
          state.relays.splice(index, 1);
          renderRelayList(state.relays);
        }
      }
    });
  }

  // 保存ボタン
  if (saveBtn) {
    saveBtn.onclick = () => {
      const list = getRelayListFromUI();

      if (!list.length) {
        setStatus($('#relayStatus'), t('relay.save.noRelays'));
        return;
      }
      // 読込リレーが1つ以上あるか確認
      const hasReadRelay = list.some(r => r.read);
      if (!hasReadRelay) {
        setStatus($('#relayStatus'), t('relay.save.noReadRelay'));
        return;
      }
      state.relays = list;
      try { saveRelays(state.relays); } catch (e) { /* relayConnect 側から saveRelays が提供される場合あり */ }

      const SimplePool = getSimplePool();
      const ok = relayConnect(state, SimplePool, restartFeeds);

      const readCount = list.filter(r => r.read).length;
      const writeCount = list.filter(r => r.write).length;

      setStatus($('#relayStatus'), ok ?
        t('relay.save.status_connected', { total: list.length, readCount, writeCount }) :
        t('relay.save.status_no_lib'));

      restartFeeds(true);
      renderRelayList(state.relays);
    };
  }

  // NIP-65 (kind:10002) リレーリストの上書き発行ボタン
  const publishKind10002Btn = document.getElementById('publishKind10002Btn');
  if (publishKind10002Btn) {
    publishKind10002Btn.onclick = () => {
      const pubkey = localStorage.getItem('pubkey');
      if (!pubkey) {
        alert(t('editor.common.no_login') || 'ログインが必要です');
        return;
      }
      showConfirmModal(
        t('relay.publish_kind10002') || 'kind:10002を上書き発行',
        t('relay.publish_kind10002_confirm') || '現在の Nokakoi のリレーリストを kind:10002 としてネットワークへ上書き発行しますか？',
        async () => {
          if (publishKind10002Btn.disabled) return;
          publishKind10002Btn.disabled = true;
          const statusEl = $('#relayStatus');
          try {
            setStatus(statusEl, t('editor.common.publishing') || '発行中...');

            // 画面上の最新編集状態を取得して state.relays に即座に適用＆ローカル保存
            const currentList = getRelayListFromUI();
            if (currentList && currentList.length > 0) {
              state.relays = currentList;
              try { saveRelays(state.relays); } catch (e) { }
              saveRelaysForAccount(pubkey);
            }

            const res = await publishDefaultNip65RelayList(state);
            if (res && res.ok) {
              const okMsg = t('relay.publish_kind10002_success') || 'NIP-65 リレーリストを上書き発行しました！';
              setStatus(statusEl, okMsg);
              try { showToast(okMsg, { type: 'success', duration: 3000 }); } catch (toastErr) { }
            } else {
              const errMsg = (res && res.error) ? res.error : 'Unknown error';
              const failMsg = t('editor.common.failed', { msg: errMsg }) || `Failed: ${errMsg}`;
              setStatus(statusEl, failMsg);
              try { showToast(failMsg, { type: 'error', duration: 6000 }); } catch (toastErr) { }
            }
          } catch (e) {
            console.error('[RelaySettings] NIP-65 上書きパブリッシュ失敗:', e);
            const failMsg = t('editor.common.failed', { msg: e.message || e }) || `Failed: ${e.message || e}`;
            setStatus(statusEl, failMsg);
            try { showToast(failMsg, { type: 'error', duration: 6000 }); } catch (toastErr) { }
          } finally {
            publishKind10002Btn.disabled = false;
          }
        }
      );
    };
  }

  // リレータブ切り替え初期化
  const tabRelayCurrent = document.getElementById('tabRelayCurrent');
  const tabRelaySaved = document.getElementById('tabRelaySaved');
  const relayCurrentSection = document.getElementById('relayCurrentSection');
  const relaySavedSection = document.getElementById('relaySavedSection');
  const snapContainer = document.getElementById('relaySnapshotsContainer');
  let showTab = null;

  if (tabRelayCurrent && tabRelaySaved && relayCurrentSection && relaySavedSection) {
    showTab = (tab) => {
      if (tab === 'current') {
        tabRelayCurrent.classList.add('active');
        tabRelaySaved.classList.remove('active');
        relayCurrentSection.hidden = false;
        relaySavedSection.hidden = true;
      } else {
        tabRelaySaved.classList.add('active');
        tabRelayCurrent.classList.remove('active');
        relayCurrentSection.hidden = true;
        relaySavedSection.hidden = false;
        
        const pubkey = localStorage.getItem('pubkey');
        if (snapContainer) {
          renderRelaySnapshotsUI(snapContainer, pubkey, (restoredRelays) => {
            state.relays = restoredRelays;
            saveRelays(state.relays);
            renderRelayList(state.relays);
            setStatus($('#relayStatus'), t('editor.snapshot.loaded_msg') || '編集画面に読み込みました。内容確認後、保存で反映・発行できます。');
            showTab('current');
          });
        }
      }
    };

    tabRelayCurrent.onclick = () => showTab('current');
    tabRelaySaved.onclick = () => showTab('saved');
  }

  // 手動バックアップ保存ボタン
  const saveRelaySnapshotBtn = document.getElementById('saveRelaySnapshotBtn');
  if (saveRelaySnapshotBtn) {
    saveRelaySnapshotBtn.onclick = () => {
      const pubkey = localStorage.getItem('pubkey');
      if (!pubkey) {
        alert(t('editor.common.no_login') || 'ログインが必要です');
        return;
      }
      const currentList = getRelayListFromUI();
      createRelaySnapshot(pubkey, currentList.length ? currentList : state.relays);
      setStatus($('#relayStatus'), t('editor.snapshot.saved_msg') || 'バックアップを保存しました');
      if (showTab) showTab('saved');
    };
  }

  // リセットボタン
  if (resetBtn) {
    resetBtn.onclick = () => {
      showConfirmModal(
        t('relay.reset.title'),
        t('relay.reset.message'),
        () => {
          state.relays = JSON.parse(JSON.stringify(defaultRelays));
          try { saveRelays(state.relays); } catch (e) { }
          renderRelayList(state.relays);

          const SimplePool = getSimplePool();
          const ok = relayConnect(state, SimplePool, restartFeeds);
          restartFeeds(true);

          setStatus($('#relayStatus'), ok ?
            t('relay.reset.done') :
            t('relay.save.status_no_lib'));
        }
      );
    };
  }

  // kind:10002から読み込むボタン
  const importBtn = document.getElementById('importRelayKind10002');
  if (importBtn) {
    importBtn.onclick = async () => {
      try {
        const statusEl = $('#relayStatus');
        setStatus(statusEl, t('relay.import.fetching'));

        const SimplePool = getSimplePool();
        // 並列接続/REQの乱立を避けるため、可能なら既存 global pool を再利用
        const poolInstance = (state && state.pool) ? state.pool : (SimplePool ? new SimplePool() : null);
        const relaysForQuery = getReadRelays(state.relays);
        const pubkey = localStorage.getItem('pubkey');
        const filter = pubkey ? { kinds: [10002], authors: [pubkey], limit: 20 } : { kinds: [10002], limit: 20 };
        const results = [];

        await new Promise((resolve) => {
          try {
            if (!poolInstance) { resolve(); return; }
            const sub = poolInstance.subscribeMany(relaysForQuery, [filter], {
              onevent: (ev) => { if (ev) results.push(ev); },
              oneose: () => { resolve(); }
            });
            // セーフティタイムアウト
            setTimeout(() => { try { sub.close(); } catch (e) { }; resolve(); }, 4000);
          } catch (e) { resolve(); }
        });

        if (!results.length) {
          setStatus(statusEl, t('relay.import.notfound'));
          return;
        }

        // 複数リレーから取得したイベントのうち、作者ごとの最新（created_at が最大）のイベントのみを抽出
        const latestResultsMap = new Map();
        for (const ev of results) {
          try {
            const key = ev.pubkey || '__unknown';
            const ts = Number(ev.created_at) || 0;
            const prev = latestResultsMap.get(key);
            if (!prev || (Number(prev.created_at) || 0) < ts) {
              latestResultsMap.set(key, ev);
            }
          } catch (e) { }
        }
        const latestResults = Array.from(latestResultsMap.values());

        // イベントから候補リレーURLを抽出（content JSON / tags / プレーンテキスト）
        const candidates = new Set();
        const urlRegex = /(wss?:\/\/[^\s,)\]]+)/g;
        for (const ev of latestResults) {
          try {
            if (ev.tags && Array.isArray(ev.tags)) {
              for (const tag of ev.tags) {
                try {
                  if (Array.isArray(tag) && tag.length >= 2) {
                    const maybe = String(tag[1] || '').trim();
                    if (maybe && (maybe.startsWith('wss://') || maybe.startsWith('ws://'))) candidates.add(maybe.replace(/\/+$/g, ''));
                  }
                } catch (e) { }
              }
            }

            if (ev.content && typeof ev.content === 'string') {
              // まず JSON パースを試行
              try {
                const parsed = JSON.parse(ev.content);
                if (Array.isArray(parsed)) {
                  for (const p of parsed) {
                    if (typeof p === 'string' && (p.startsWith('wss://') || p.startsWith('ws://'))) candidates.add(p.trim().replace(/\/+$/g, ''));
                  }
                } else if (parsed && typeof parsed === 'object') {
                  // よくあるフィールド名を探索
                  const fields = ['relays', 'servers', 'urls', 'list'];
                  for (const f of fields) {
                    if (Array.isArray(parsed[f])) {
                      for (const u of parsed[f]) {
                        if (typeof u === 'string' && (u.startsWith('wss://') || u.startsWith('ws://'))) candidates.add(u.trim().replace(/\/+$/g, ''));
                      }
                    }
                  }
                }
              } catch (e) {
                // フォールバック: 正規表現でURL走査
                try {
                  const m = ev.content.match(urlRegex);
                  if (m) {
                    for (const u of m) candidates.add(u.trim().replace(/\/+$/g, ''));
                  }
                } catch (e2) { }
              }
            }
          } catch (e) { /* イベント解析エラーは無視 */ }
        }

        if (!candidates.size) {
          setStatus(statusEl, t('relay.import.noCandidates'));
          return;
        }

        // 候補URLとイベント解析結果から新しいリレーリストを構築
        const normalizeUrl = (u) => (u || '').toString().trim().replace(/\/+$/g, '');

        // URL -> { url, read, write } のマップ
        const relayMap = new Map();

        const addRelayCandidate = (url, read = true, write = true) => {
          try {
            if (!url || typeof url !== 'string') return;
            const nu = normalizeUrl(url);
            if (!nu) return;
            if (!nu.startsWith('wss://') && !nu.startsWith('ws://')) return;
            // ペイロード悪用対策として長さ上限
            if (nu.length > 256) return;
            const existing = relayMap.get(nu);
            if (existing) {
              // フラグをマージ（どこかで true なら true を維持）
              existing.read = existing.read || !!read;
              existing.write = existing.write || !!write;
              relayMap.set(nu, existing);
            } else {
              relayMap.set(nu, { url: nu, read: !!read, write: !!write });
            }
          } catch (e) { /* 無視 */ }
        };

        // 解析済み content から構造化エントリを抽出（latestResults は JSON を含む可能性あり）
        for (const ev of latestResults) {
          try {
            // tags由来エントリ: 2要素目URL + 3要素目任意フラグ
            if (Array.isArray(ev.tags)) {
              for (const tag of ev.tags) {
                try {
                  if (Array.isArray(tag) && tag.length >= 2) {
                    const maybe = String(tag[1] || '').trim();
                    if (maybe && (maybe.startsWith('wss://') || maybe.startsWith('ws://'))) {
                      // tag[2] の任意フラグを解析
                      let read = true, write = true;
                      const f = tag[2] || '';
                      if (typeof f === 'string') {
                        const fl = f.toLowerCase();
                        if (fl === 'r') { read = true; write = false; }
                        else if (fl === 'w') { read = false; write = true; }
                        else if (fl === 'rw' || fl === 'wr') { read = true; write = true; }
                        else if (fl === 'read') { read = true; write = false; }
                        else if (fl === 'write') { read = false; write = true; }
                      }
                      addRelayCandidate(maybe, read, write);
                    }
                  }
                } catch (e) { }
              }
            }

            // content由来エントリ: JSON配列/オブジェクト または プレーンURL
            if (ev.content && typeof ev.content === 'string') {
              try {
                const parsed = JSON.parse(ev.content);
                // 配列の場合、要素は文字列またはオブジェクト
                if (Array.isArray(parsed)) {
                  for (const it of parsed) {
                    if (typeof it === 'string') addRelayCandidate(it, true, true);
                    else if (it && typeof it === 'object') {
                      const url = it.url || it.u || it.server || it[0] || null;
                      const read = (typeof it.read !== 'undefined') ? !!it.read : (typeof it.r !== 'undefined' ? !!it.r : true);
                      const write = (typeof it.write !== 'undefined') ? !!it.write : (typeof it.w !== 'undefined' ? !!it.w : true);
                      if (url) addRelayCandidate(url, read, write);
                    }
                  }
                } else if (parsed && typeof parsed === 'object') {
                  // 配列を含みうる一般的なフィールド
                  const fields = ['relays', 'servers', 'urls', 'list'];
                  for (const f of fields) {
                    if (Array.isArray(parsed[f])) {
                      for (const u of parsed[f]) {
                        if (typeof u === 'string') addRelayCandidate(u, true, true);
                        else if (u && typeof u === 'object') {
                          const url = u.url || u.u || u.server || null;
                          const read = (typeof u.read !== 'undefined') ? !!u.read : true;
                          const write = (typeof u.write !== 'undefined') ? !!u.write : true;
                          if (url) addRelayCandidate(url, read, write);
                        }
                      }
                    }
                  }
                  // オブジェクト本体が url -> flags のマップの場合にも対応
                  for (const [k, v] of Object.entries(parsed)) {
                    if ((k || '').startsWith('wss://') || (k || '').startsWith('ws://')) {
                      const read = (v && typeof v === 'object' && typeof v.read !== 'undefined') ? !!v.read : true;
                      const write = (v && typeof v === 'object' && typeof v.write !== 'undefined') ? !!v.write : true;
                      addRelayCandidate(k, read, write);
                    }
                  }
                }
              } catch (e) {
                // フォールバック: regex で URL を走査
                try {
                  const m = ev.content.match(urlRegex);
                  if (m) {
                    for (const u of m) addRelayCandidate(u, true, true);
                  }
                } catch (e2) { }
              }
            }
          } catch (e) { /* イベントのパースエラーは無視 */ }
        }

        // 構造化エントリがなくても、先に収集した候補 URL があれば採用
        if (!relayMap.size && candidates.size) {
          for (const u of candidates) addRelayCandidate(u, true, true);
        }

        // state.relays を全置換（ユーザー要求どおり完全上書き）
        const newRelays = Array.from(relayMap.values());
        if (newRelays.length === 0) {
          setStatus(statusEl, t('relay.import.noCandidates'));
          return;
        }

        state.relays = newRelays;
        try { saveRelays(state.relays); } catch (e) { console.warn('[RelaySettings] saveRelays に失敗', e); }
        try {
          const SimplePoolForConnect = getSimplePool();
          relayConnect(state, SimplePoolForConnect, restartFeeds);
          restartFeeds(true);
          setStatus(statusEl, t('relay.import.success', { count: newRelays.length }));
          renderRelayList(state.relays);
        } catch (e) {
          console.warn('[RelaySettings] インポート後の再接続に失敗', e);
          setStatus(statusEl, t('relay.import.success_not_connected', { count: newRelays.length }));
        }
      } catch (e) {
        console.error('[RelaySettings] importRelayKind10002 に失敗', e);
        setStatus($('#relayStatus'), t('relay.import.failed', { msg: (e && e.message) }));
      }
    };
  }
}

/**
 * 既存アカウント初追加時のみ kind:10002 を裏で自動取得・適用
 */
export async function fetchAndApplyKind10002ForAccount(pubkey, state, restartFeeds, settingsManager, force = false) {
  if (!pubkey) return false;
  const targetId = pubkey.toLowerCase();
  // すでにアカウント別キーがローカルに存在する場合は手動管理を優先しスキップ (force=true 時は強制実行)
  if (!force && localStorage.getItem(`relays.${targetId}`)) {
    return false;
  }
  try {
    const SimplePool = getSimplePool();
    const poolInstance = (state && state.pool) ? state.pool : (SimplePool ? new SimplePool() : null);
    if (!poolInstance) return false;

    const currentReadUrls = getReadRelays(state ? state.relays : defaultRelays);
    const defaultReadUrls = defaultRelays ? defaultRelays.filter(r => r.read).map(r => r.url) : [];
    const relaysForQuery = Array.from(new Set([...currentReadUrls, ...defaultReadUrls]));
    const filter = { kinds: [10002], authors: [targetId], limit: 5 };
    const results = [];

    await new Promise((resolve) => {
      try {
        const sub = poolInstance.subscribeMany(relaysForQuery, [filter], {
          onevent: (ev) => { if (ev) results.push(ev); },
          oneose: () => resolve()
        });
        setTimeout(() => { try { sub.close(); } catch (e) {}; resolve(); }, 3500);
      } catch (e) { resolve(); }
    });

    if (!results.length) return false;

    results.sort((a, b) => (b.created_at || 0) - (a.created_at || 0));
    const ev = results[0];
    if (!ev || !Array.isArray(ev.tags)) return false;

    const newRelays = [];
    ev.tags.forEach(tag => {
      if (tag[0] === 'r' && tag[1]) {
        const url = tag[1].trim();
        if ((url.startsWith('wss://') || url.startsWith('ws://'))) {
          const marker = tag[2] ? tag[2].toLowerCase() : '';
          const read = marker === '' || marker === 'read';
          const write = marker === '' || marker === 'write';
          newRelays.push({ url, read, write });
        }
      }
    });

    if (newRelays.length > 0) {
      if (state) state.relays = newRelays;
      saveRelaysForAccount(targetId);
      saveRelays(newRelays);

      // kind:10002 に含まれるすべての Read (読み込み) リレーをグローバルリレー (globalRelay) に自動一括設定
      const readRelayUrls = newRelays.filter(r => r.read).map(r => r.url);
      if (readRelayUrls.length > 0 && settingsManager && typeof settingsManager.set === 'function') {
        settingsManager.set('globalRelay', readRelayUrls);
        if (typeof settingsManager.saveForAccount === 'function') {
          settingsManager.saveForAccount(targetId);
        }
        try {
          import('../../features/relay/global-relay.js').then(m => {
            if (m && typeof m.updateGlobalButtonLabel === 'function') {
              m.updateGlobalButtonLabel(settingsManager);
            }
          });
        } catch (e) {}
      }

      // リレー設定画面のUI描画をリアルタイムで再レンダリング
      try {
        const container = document.getElementById('relayList');
        if (container && typeof container.__renderRelayList === 'function') {
          container.__renderRelayList();
        } else {
          renderRelayList(state.relays);
        }
      } catch (e) {}

      if (typeof restartFeeds === 'function') restartFeeds(true);
      console.log(`[NIP-65] 既存アカウント (${targetId.substring(0, 8)}...) の kind:10002 を初回自動取得し、Readリレー (${readRelayUrls.length}件) をグローバルリレーに設定しました:`, newRelays);
      return true;
    }
  } catch (e) {
    console.warn('[NIP-65] アカウント追加時の kind:10002 自動取得スキップ:', e);
  }
  return false;
}
