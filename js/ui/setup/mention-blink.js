import { _settingsManagerRef } from './display-settings.js';
import { getAppState } from '../../core/app-context.js';
import {
  readMentionLastViewed,
  writeMentionLastViewed,
} from '../../utils/mention-last-viewed.js';
import { evaluateMuteState } from '../renderers/render-helpers.js';
import { findLatestLightableMention } from '../../utils/mention-notification-policy.js';

export function setMentionBlink(active) {
  try {
    const tab = document.querySelector('.tab[data-tab="mentions"]');
    if (!tab) return;
    if (active) {
      try {
        const tabsCfg = _settingsManagerRef && _settingsManagerRef.get('tabs_v2');
        const tabCfg = tabsCfg && tabsCfg.find(tc => tc.id === 'mentions');
        if (!tabCfg || tabCfg.notifyDot !== false) {
          tab.classList.add('has-new-dot');
        }
      } catch (e) { }
      if (!(_settingsManagerRef && _settingsManagerRef.get('disableBlink'))) {
        tab.classList.add('blink');
        tab.classList.add('blink-active');
      }
    } else {
      tab.classList.remove('blink-active');
      tab.classList.remove('blink');
    }
  } catch (e) { }
}

function scheduleMentionSyncPublish(value) {
  try {
    const appState = getAppState();
    if (!appState) return;
    import('../../features/notifications/notification-sync.js')
      .then(m => {
        if (m && typeof m.scheduleMentionLastViewedPublish === 'function') {
          m.scheduleMentionLastViewedPublish(appState, value);
        }
      })
      .catch(() => { });
  } catch (e) { }
}

function markMentionViewedFromFeedTop() {
  const mentionsFeed = document.getElementById('feed-mentions');
  if (!mentionsFeed) return;
  const first = mentionsFeed.querySelector('.event');
  if (first && first.dataset && first.dataset.eventId) {
    try {
      const appState = getAppState();
      if (appState && appState.feeds && appState.feeds['mentions'] && appState.feeds['mentions'].map) {
        const ev = appState.feeds['mentions'].map.get(first.dataset.eventId);
        if (ev && ev.created_at) {
          const value = { at: ev.created_at, id: ev.id };
          writeMentionLastViewed(value);
          scheduleMentionSyncPublish(value);
        }
      }
    } catch (e) { }
  }
}

// 点灯判定に使う「最新の通知」を返す。
// 実効 hide のミュート対象は除外する（折りたたみ・グレー表示は対象に含む）。
function findTopLightableMention() {
  const appState = getAppState();
  const list = appState && appState.feeds && appState.feeds['mentions']
    ? appState.feeds['mentions'].list
    : null;
  if (Array.isArray(list) && list.length > 0) {
    return findLatestLightableMention(list, (target) =>
      evaluateMuteState(appState, target.pubkey, target.content || '', null, target));
  }
  // フォールバック: DOM から非表示（muted-hidden）でない最初のイベントを使う
  const mentionsFeed = document.getElementById('feed-mentions');
  if (mentionsFeed) {
    const els = mentionsFeed.querySelectorAll('.event');
    for (const el of els) {
      if (el.classList && el.classList.contains('muted-hidden')) continue;
      if (el.dataset && el.dataset.eventId && appState && appState.feeds && appState.feeds['mentions'] && appState.feeds['mentions'].map) {
        const ev = appState.feeds['mentions'].map.get(el.dataset.eventId);
        if (ev) return ev;
      }
    }
  }
  return null;
}

export function checkMentionBlink() {
  try {
    const activeTabEl = document.querySelector('.tab.active');
    const activeTab = activeTabEl && activeTabEl.dataset ? activeTabEl.dataset.tab : null;
    if (activeTab === 'mentions') {
      setMentionBlink(false);
      try { markMentionViewedFromFeedTop(); } catch (e) { }
      return;
    }
    try {
      const top = findTopLightableMention();
      if (top) {
        const { at: storedAt, id: storedId } = readMentionLastViewed();
        const topCreated = top.created_at ? top.created_at : 0;
        const topId = top.id ? top.id : '';
        if (storedId && topId && topId === storedId) { setMentionBlink(false); return; }
        if (topCreated > storedAt) { setMentionBlink(true); return; }
      }
    } catch (e) { }
    setMentionBlink(false);
  } catch (e) { }
}

if (typeof window !== 'undefined') {
  window.__setMentionBlink = setMentionBlink;
}
