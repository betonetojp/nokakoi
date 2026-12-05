import { t } from '../../utils/i18n.js';
import { MAX_PREVIEW_LENGTH, EVENTS_MAX } from '../../config/constants.js';
import { parseNwcUri } from '../../core/nwc.js';
import { loadRelays } from '../../core/relay.js';
import { getMuteSetting } from '../../features/mute/mute.js';

function tr(key, fallback, params) {
  let out = t(key, params);
  if (out === key) {
    out = fallback;
    if (params && typeof params === 'object') {
      for (const k of Object.keys(params)) {
        out = out.split('{' + k + '}').join(String(params[k]));
      }
    }
  }
  return out;
}

const THEME_FALLBACKS = {
  system: '自動（システム）',
  dark: 'ダーク',
  light: 'ライト'
};

const COLOR_THEME_FALLBACKS = {
  pink: 'ピンク',
  blue: 'ブルー',
  purple: 'パープル',
  green: 'グリーン',
  orange: 'オレンジ',
  gray: 'モノクロ',
  okramodoki: 'オクラモドキ'
};

const SUMMARY_ELEMENT_MAP = {
  relays: 'settingsSummaryRelays',
  appearance: 'settingsSummaryAppearance',
  sound: 'settingsSummarySound',
  timeline: 'settingsSummaryTimeline',
  notifications: 'settingsSummaryNotifications',
  posting: 'settingsSummaryPosting',
  lists: 'settingsSummaryLists',
  zap: 'settingsSummaryZap'
};

let _summarySettingsManager = null;
let _windowListenersBound = false;

/**
 * 設定オブジェクトから各アコーディオン見出し用の短縮サマリーを生成する
 */
export function formatSettingsGroupSummaries(settings, opts = {}) {
  const s = settings || {};

  const relays = (typeof opts.relayCount === 'number' && Number.isFinite(opts.relayCount))
    ? tr('settings.summary.relays_count', '{n}件', { n: opts.relayCount })
    : '';

  const themeKey = s.theme || 'system';
  const themeLabel = tr(`theme.${themeKey}`, THEME_FALLBACKS[themeKey] || themeKey);
  const colorKey = s.colorTheme || 'pink';
  const colorLabel = tr(`colorTheme.${colorKey}`, COLOR_THEME_FALLBACKS[colorKey] || colorKey);
  const isFamicom = (typeof s.displayMode === 'string' && s.displayMode)
    ? s.displayMode === 'famicom'
    : s.famicomMode === true;
  const appearanceParts = [themeLabel, colorLabel];
  if (isFamicom) {
    appearanceParts.push(tr('settings.summary.famicom', 'ファミコン'));
  } else if (s.simpleDisplayMode === true) {
    appearanceParts.push(tr('settings.summary.compact', 'コンパクト'));
  }

  const soundParts = [
    s.famicomSfx === true
      ? tr('settings.summary.sfx_on', '効果音ON')
      : tr('settings.summary.sfx_off', '効果音OFF')
  ];
  if (s.famicomSfx === true && s.sfxPack && typeof s.sfxPack === 'object') {
    const packTitle = s.sfxPack.title || (s.sfxPack.source && s.sfxPack.source.name);
    if (packTitle) soundParts.push(String(packTitle));
  }

  const parsedPreview = parseInt(s.previewMaxLength, 10);
  const previewLen = (Number.isFinite(parsedPreview) && parsedPreview > 0) ? parsedPreview : MAX_PREVIEW_LENGTH;
  const timelineParts = [
    s.showTimelineMedia === true
      ? tr('settings.summary.media_on', '画像ON')
      : tr('settings.summary.media_off', '画像OFF'),
    tr('settings.summary.preview_chars', '省略{n}字', { n: previewLen })
  ];

  const notifyParts = [];
  if (s.mentionNotificationMode === 'background') {
    notifyParts.push(tr('settings.summary.browser_notify_on', 'ブラウザ通知ON'));
    if (s.disableBlink === true) {
      notifyParts.push(tr('settings.summary.blink_off', '点滅OFF'));
    }
  } else {
    notifyParts.push(
      s.disableBlink === true
        ? tr('settings.summary.blink_off', '点滅OFF')
        : tr('settings.summary.blink_on', '点滅ON')
    );
  }

  const postingParts = [
    s.attachClientName !== false
      ? (s.clientName || 'nokakoi')
      : tr('settings.summary.client_tag_off', 'クライアント名OFF')
  ];
  if (s.alwaysUseNip22Comment === true) {
    postingParts.push(tr('settings.summary.nip22', 'NIP-22'));
  }

  const muteApply = typeof opts.muteApply === 'boolean' ? opts.muteApply : true;
  let lists = muteApply
    ? tr('settings.summary.mute_on', 'ミュートON')
    : tr('settings.summary.mute_off', 'ミュートOFF');
  if (typeof opts.muteTotal === 'number' && Number.isFinite(opts.muteTotal) && opts.muteTotal > 0) {
    lists += ` (${opts.muteTotal})`;
  }

  const nwcValid = typeof opts.nwcValid === 'boolean'
    ? opts.nwcValid
    : !!(s.nwcUri && parseNwcUri(s.nwcUri));
  const parsedMaxEvents = parseInt(s.maxEvents, 10);
  const maxEvents = (Number.isFinite(parsedMaxEvents) && parsedMaxEvents > 0) ? parsedMaxEvents : EVENTS_MAX;
  const zapParts = [
    nwcValid
      ? tr('settings.summary.nwc_connected', 'NWC接続済')
      : tr('settings.summary.nwc_unconfigured', 'NWC未設定'),
    tr('settings.summary.max_events', '最大{n}件', { n: maxEvents })
  ];

  return {
    relays,
    appearance: appearanceParts.join(' · '),
    sound: soundParts.join(' · '),
    timeline: timelineParts.join(' · '),
    notifications: notifyParts.join(' · '),
    posting: postingParts.join(' · '),
    lists,
    zap: zapParts.join(' · ')
  };
}

function readDomInt(id) {
  try {
    const el = document.getElementById(id);
    if (!el) return 0;
    const n = parseInt(el.textContent, 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
  } catch (e) {
    return 0;
  }
}

function getLiveRelayCount() {
  try {
    const items = document.querySelectorAll('#relayList .relay-item');
    if (items && items.length > 0) return items.length;
  } catch (e) { }
  try {
    const loaded = loadRelays();
    if (Array.isArray(loaded)) return loaded.length;
  } catch (e) { }
  return null;
}

function getLiveMuteTotal() {
  try {
    const countsEl = document.getElementById('muteCounts');
    if (countsEl && countsEl.hidden) return null;
    const total =
      readDomInt('mutePubPublicCount') +
      readDomInt('muteWordPublicCount') +
      readDomInt('mutePubPrivateCount') +
      readDomInt('muteWordPrivateCount');
    return total > 0 ? total : null;
  } catch (e) {
    return null;
  }
}

/**
 * 設定パネル内の各グループサマリーを DOM に反映する
 */
export function updateSettingsGroupSummaries(settingsManager) {
  try {
    const sm = settingsManager || _summarySettingsManager;
    const settings = (sm && sm.settings) ? sm.settings : {};
    const muteApply = getMuteSetting('mute_apply', '1') === '1';
    const summaries = formatSettingsGroupSummaries(settings, {
      relayCount: getLiveRelayCount(),
      muteApply,
      muteTotal: getLiveMuteTotal(),
      nwcValid: !!(settings.nwcUri && parseNwcUri(settings.nwcUri))
    });

    for (const [key, elId] of Object.entries(SUMMARY_ELEMENT_MAP)) {
      try {
        const el = document.getElementById(elId);
        if (el) el.textContent = summaries[key] || '';
      } catch (e) { }
    }
  } catch (e) { }
}

/**
 * 設定変更イベントに連動してサマリー表示を最新化する
 */
export function setupSettingsSummarySync(settingsManager) {
  if (settingsManager) {
    _summarySettingsManager = settingsManager;
  }
  updateSettingsGroupSummaries(_summarySettingsManager);

  try {
    const panel = document.getElementById('settingsPanel');
    if (panel && panel.dataset && panel.dataset.summarySyncBound !== '1') {
      panel.dataset.summarySyncBound = '1';
      panel.addEventListener('change', () => {
        queueMicrotask(() => updateSettingsGroupSummaries(_summarySettingsManager));
      });
      panel.addEventListener('toggle', () => {
        updateSettingsGroupSummaries(_summarySettingsManager);
      }, true);
    }
  } catch (e) { }

  try {
    if (typeof window !== 'undefined' && !_windowListenersBound) {
      _windowListenersBound = true;
      const refresh = () => updateSettingsGroupSummaries(_summarySettingsManager);
      window.addEventListener('nokakoi:themechange', refresh);
      window.addEventListener('nokakoi:settings-summary-dirty', refresh);
      window.addEventListener('i18n:updated', refresh);
    }
  } catch (e) { }
}
