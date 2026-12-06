import { getReadRelays } from '../core/relay.js';
import { getSfxPackEventInfo } from './sfx-pack-card.js';

export const SFX_PACK_SEARCH_LIMIT = 200;
export const SFX_PACK_SEARCH_TIMEOUT_MS = 5000;
export const SFX_PACK_SEARCH_MAX_RESULTS = 50;
// 発見用のマーカー tag。kind:30078 は他アプリの利用が多く、無絞り検索では
// 直近のトラフィックしか取れないため、タグ付きイベントは '#t' でも引く。
export const SFX_PACK_SEARCH_MARKER = 'nokakoi-sfx';

// kind:30078 の取得結果から sfx-pack だけを拾い、作者＋パック名ごとに
// 最新版だけを残す。最新版が取り下げ・不正なら、古い版は出さない。
export function collectSfxPackSearchResults(events) {
  const latestByPack = new Map();
  for (const event of Array.isArray(events) ? events : []) {
    const info = getSfxPackEventInfo(event);
    if (!info || typeof event.pubkey !== 'string' || !event.pubkey) continue;
    const key = `${event.pubkey.toLowerCase()}\0${info.name}`;
    const current = latestByPack.get(key);
    const createdAt = Number.isFinite(event.created_at) ? event.created_at : 0;
    const currentCreatedAt = current && Number.isFinite(current.event.created_at)
      ? current.event.created_at
      : 0;
    if (!current || createdAt > currentCreatedAt) {
      latestByPack.set(key, { event, info });
    }
  }

  return Array.from(latestByPack.values())
    .filter((item) => item.info.pack && !item.info.withdrawn)
    .sort((a, b) => {
      const byCreatedAt = (b.event.created_at || 0) - (a.event.created_at || 0);
      if (byCreatedAt !== 0) return byCreatedAt;
      return String(a.info.title || a.info.name).localeCompare(String(b.info.title || b.info.name));
    })
    .slice(0, SFX_PACK_SEARCH_MAX_RESULTS);
}

function collectViaSubscribe(state, relays, filters, timeoutMs) {
  return new Promise((resolve) => {
    const byId = new Map();
    let settledRelays = 0;
    let finished = false;
    let sub = null;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      try {
        if (sub && typeof sub.close === 'function') sub.close();
      } catch (e) { }
      resolve(Array.from(byId.values()));
    };
    const timer = setTimeout(finish, timeoutMs);
    try {
      sub = state.pool.subscribeMany(relays, filters, {
        onevent(event) {
          if (event && event.id) byId.set(event.id, event);
        },
        oneose() {
          settledRelays += 1;
          if (settledRelays >= relays.length) finish();
        }
      });
    } catch (e) {
      finish();
    }
  });
}

// 設定画面で「リレーから探す」を押した時だけ呼ぶ one-shot 検索。
// 常時購読は作らない。
export async function fetchSfxPackSearchResults(state, options = {}) {
  if (!state || !state.pool) return [];
  const relays = getReadRelays(state.relays);
  if (!relays.length) return [];

  const timeoutMs = Number.isFinite(options.timeout) ? options.timeout : SFX_PACK_SEARCH_TIMEOUT_MS;
  // 無絞り検索（直近の未タグ付けアイテム用）とマーカー tag 検索（古い
  // アイテムも混雑と無関係に拾う）を併用し、結果をマージする。
  const filters = [
    { kinds: [30078], limit: SFX_PACK_SEARCH_LIMIT },
    { kinds: [30078], '#t': [SFX_PACK_SEARCH_MARKER], limit: SFX_PACK_SEARCH_LIMIT }
  ];
  let events = [];
  if (typeof state.pool.querySync === 'function') {
    events = await state.pool.querySync(relays, filters, { maxWait: timeoutMs });
  } else if (typeof state.pool.subscribeMany === 'function') {
    events = await collectViaSubscribe(state, relays, filters, timeoutMs);
  }
  return collectSfxPackSearchResults(events);
}
