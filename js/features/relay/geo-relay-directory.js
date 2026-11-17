/**
 * GeoRelayDirectory
 * 
 * 地理的なNostrリレーの取得、キャッシュ、および距離計算を
 * georelaysデータベース（およびiOS版bitchatのレビュー済みディレクトリ）に基づいて処理します。
 */

const CSV_URL = 'https://raw.githubusercontent.com/permissionlesstech/georelays/refs/heads/main/nostr_relays.csv';
const IOS_CSV_URL = 'https://raw.githubusercontent.com/permissionlesstech/bitchat/refs/heads/main/relays/online_relays_gps.csv';

const CACHE_KEY = 'nokakoi_georelays_cache';
const CACHE_TS_KEY = 'nokakoi_georelays_cache_ts';
const IOS_CACHE_KEY = 'nokakoi_georelays_ios_cache';
const IOS_CACHE_TS_KEY = 'nokakoi_georelays_ios_cache_ts';
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24時間

const BASE32 = '0123456789bcdefghjkmnpqrstuvwxyz';
const charToValue = {};
for (let i = 0; i < BASE32.length; i++) {
  charToValue[BASE32[i]] = i;
}

/**
 * ジオハッシュ文字列をデコードして、そのセルの中心の緯度と経度を返します。
 */
function decodeGeohashCenter(geohash) {
  if (!geohash) return { lat: 0, lon: 0 };
  let latInterval = [-90.0, 90.0];
  let lonInterval = [-180.0, 180.0];
  let isEven = true;

  const chars = geohash.toLowerCase();
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const cd = charToValue[ch];
    if (cd === undefined) continue;
    for (let mask of [16, 8, 4, 2, 1]) {
      if (isEven) {
        const mid = (lonInterval[0] + lonInterval[1]) / 2;
        if ((cd & mask) !== 0) {
          lonInterval[0] = mid;
        } else {
          lonInterval[1] = mid;
        }
      } else {
        const mid = (latInterval[0] + latInterval[1]) / 2;
        if ((cd & mask) !== 0) {
          latInterval[0] = mid;
        } else {
          latInterval[1] = mid;
        }
      }
      isEven = !isEven;
    }
  }
  return {
    lat: (latInterval[0] + latInterval[1]) / 2,
    lon: (lonInterval[0] + lonInterval[1]) / 2
  };
}

/**
 * 2つの座標セット間のハバーシン距離（キロメートル）を計算します。
 */
function haversineKm(lat1, lon1, lat2, lon2) {
  const R = 6371.0; // 地球の半径 (km)
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

/**
 * CSV内のリレーホスト文字列を正規化します。
 * iOS版 (NostrRelayURL.directoryAddress) と同様に小文字化・デフォルトポート(:443/:80)除去を行う場合にも対応します。
 */
function normalizeDirectoryHost(rawValue, stripDefaultPorts = false) {
  let host = (rawValue || '').trim();
  if (!host) return '';
  if (host.includes('://')) {
    host = host.split('://')[1];
  }
  host = host.replace(/\/+$/, '');
  if (stripDefaultPorts) {
    host = host.toLowerCase();
    if (host.endsWith(':443')) {
      host = host.slice(0, -4);
    } else if (host.endsWith(':80')) {
      host = host.slice(0, -3);
    }
  }
  return host;
}

/**
 * georelaysデータベースからのCSV文字列をパースします。
 */
function parseCSV(text, { deduplicate = false, stripDefaultPorts = false } = {}) {
  const result = [];
  const seen = new Set();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (!raw) continue;
    // ヘッダー行をスキップ
    if (i === 0 && raw.toLowerCase().includes('relay url')) continue;
    
    const parts = raw.split(',');
    if (parts.length < 3) continue;
    
    const host = normalizeDirectoryHost(parts[0], stripDefaultPorts);
    const lat = parseFloat(parts[1].trim());
    const lon = parseFloat(parts[2].trim());
    if (!host || isNaN(lat) || isNaN(lon)) continue;
    if (deduplicate) {
      const key = `${host}|${lat}|${lon}`;
      if (seen.has(key)) continue;
      seen.add(key);
    }
    result.push({ host, lat, lon });
  }
  return result;
}

/**
 * GitHubからCSVデータを取得し、キャッシュします。
 */
async function fetchAndCacheSource(url, cacheKey, tsKey, parseOptions) {
  try {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }
    const text = await response.text();
    const parsed = parseCSV(text, parseOptions);
    if (parsed.length > 0) {
      localStorage.setItem(cacheKey, JSON.stringify(parsed));
      localStorage.setItem(tsKey, Date.now().toString());
      return parsed;
    }
  } catch (error) {
    console.error(`[GeoRelayDirectory] リモートリレーの取得およびキャッシュに失敗しました (${url}):`, error);
    return null;
  }
  return null;
}

function loadCachedSource(cacheKey) {
  try {
    const raw = localStorage.getItem(cacheKey);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch (e) {
    console.error('[GeoRelayDirectory] キャッシュ済みリレーの読み込みに失敗しました:', e);
  }
  return null;
}

function isSourceStale(tsKey) {
  const ts = localStorage.getItem(tsKey);
  if (!ts) return true;
  return (Date.now() - parseInt(ts, 10)) > CACHE_TTL_MS;
}

/**
 * GeoRelayのキャッシュをクリアします。
 */
export function clearGeoRelayCache() {
  try {
    localStorage.removeItem(CACHE_KEY);
    localStorage.removeItem(CACHE_TS_KEY);
    localStorage.removeItem(IOS_CACHE_KEY);
    localStorage.removeItem(IOS_CACHE_TS_KEY);
  } catch (e) {
    console.error('[GeoRelayDirectory] キャッシュクリア失敗:', e);
  }
}

/**
 * リレーURLを正規化（wss://ホスト名/ の形式に統一）します。
 */
export function normalizeOmochatRelayUrl(url) {
  let s = (url || '').trim();
  if (!s) return '';
  if (!s.includes('://')) {
    s = `wss://${s}`;
  }
  try {
    const u = new URL(s);
    const protocol = (u.protocol === 'ws:' || u.protocol === 'http:') ? 'ws:' : 'wss:';
    const host = u.hostname.toLowerCase();
    const port = (u.port && u.port !== '443' && u.port !== '80') ? `:${u.port}` : '';
    const path = (!u.pathname || u.pathname === '/') ? '/' : u.pathname;
    return `${protocol}//${host}${port}${path}`;
  } catch (_e) {
    return s.endsWith('/') ? s : `${s}/`;
  }
}

/**
 * 重複を排除しつつリレーURL配列をマージします。
 */
export function mergeUniqueRelays(...relayLists) {
  const seen = new Set();
  const result = [];
  for (const list of relayLists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const trimmed = (raw || '').trim();
      if (!trimmed || trimmed === 'wss://' || trimmed === 'ws://') continue;
      const key = normalizeOmochatRelayUrl(trimmed);
      if (!key || seen.has(key)) continue;
      seen.add(key);
      result.push(key);
    }
  }
  return result;
}

/**
 * ジオハッシュの中心に最も近い最大 `count` 個のリレーURL（wss://）を返します。
 * キャッシュが古いか存在しない、または forceRefresh が true の場合は、まずリモートから取得します。
 */
export async function getClosestRelays(geohash, count = 5, algo = 'merged', mergeParent = false, forceRefresh = false) {
  const needAndroidSource = algo !== 'ios';
  const needIosSource = algo === 'ios' || algo === 'merged';

  let upstreamEntries = forceRefresh ? null : loadCachedSource(CACHE_KEY);
  if ( !upstreamEntries || isSourceStale(CACHE_TS_KEY) || forceRefresh) {
    const fetched = await fetchAndCacheSource(CSV_URL, CACHE_KEY, CACHE_TS_KEY, {
      deduplicate: false,
      stripDefaultPorts: false
    });
    if (fetched) {
      upstreamEntries = fetched;
    }
  }

  let iosReviewedEntries = null;
  if (needIosSource) {
    iosReviewedEntries = forceRefresh ? null : loadCachedSource(IOS_CACHE_KEY);
    if (!iosReviewedEntries || isSourceStale(IOS_CACHE_TS_KEY) || forceRefresh) {
      const fetchedIos = await fetchAndCacheSource(IOS_CSV_URL, IOS_CACHE_KEY, IOS_CACHE_TS_KEY, {
        deduplicate: true,
        stripDefaultPorts: true
      });
      if (fetchedIos) {
        iosReviewedEntries = fetchedIos;
      }
    }
  }

  // フォールバック: 片方の取得に失敗した場合はもう片方で補完
  if (!upstreamEntries && iosReviewedEntries) {
    upstreamEntries = iosReviewedEntries;
  }
  if (!iosReviewedEntries && upstreamEntries) {
    const seen = new Set();
    iosReviewedEntries = [];
    for (const e of upstreamEntries) {
      const host = normalizeDirectoryHost(e.host, true);
      const key = `${host}|${e.lat}|${e.lon}`;
      if (!seen.has(key)) {
        seen.add(key);
        iosReviewedEntries.push({ host, lat: e.lat, lon: e.lon });
      }
    }
  }

  if ((!upstreamEntries || upstreamEntries.length === 0) && (!iosReviewedEntries || iosReviewedEntries.length === 0)) {
    return null;
  }

  const pickIosFromEntries = (sourceEntries, lat, lon) => {
    if (!sourceEntries || sourceEntries.length === 0) return [];
    return sourceEntries
      .map(e => ({
        host: normalizeDirectoryHost(e.host, true),
        dist: haversineKm(lat, lon, e.lat, e.lon)
      }))
      .sort((a, b) => {
        if (Math.abs(a.dist - b.dist) < 1e-9) {
          return a.host.localeCompare(b.host);
        }
        return a.dist - b.dist;
      })
      .slice(0, count)
      .map(e => `wss://${e.host}/`);
  };

  const pickAndroidFromEntries = (sourceEntries, lat, lon) => {
    if (!sourceEntries || sourceEntries.length === 0) return [];
    return sourceEntries
      .map(e => ({
        host: e.host,
        dist: haversineKm(lat, lon, e.lat, e.lon)
      }))
      .sort((a, b) => a.dist - b.dist)
      .slice(0, count)
      .map(e => `wss://${e.host}/`);
  };

  const getSingleLevelRelays = (gh) => {
    const { lat, lon } = decodeGeohashCenter(gh);

    if (algo === 'ios') {
      // iOS版(v1.7.1/v1.8.0)のbitchatレビュー済みCSVの選出結果（取得失敗時はupstream）
      return pickIosFromEntries(iosReviewedEntries || upstreamEntries, lat, lon);
    } else if (algo === 'android') {
      // Android版のgeorelays(upstream)CSVの選出結果
      return pickAndroidFromEntries(upstreamEntries, lat, lon);
    } else {
      // merged:
      // 1) 現行iOS版 (bitchat/online_relays_gps.csv) の選出
      // 2) 次期iOS版 / upstream (georelays/nostr_relays.csv) の決定論的選出
      // 3) Android版 (georelays/nostr_relays.csv) の距離順選出
      const iosReviewedSet = pickIosFromEntries(iosReviewedEntries, lat, lon);
      const iosUpstreamSet = pickIosFromEntries(upstreamEntries, lat, lon);
      const androidSet = needAndroidSource ? pickAndroidFromEntries(upstreamEntries, lat, lon) : [];
      return mergeUniqueRelays(iosReviewedSet, iosUpstreamSet, androidSet);
    }
  };

  const primaryRelays = getSingleLevelRelays(geohash) || [];

  if (mergeParent && geohash.length > 1) {
    const parentGeohash = geohash.slice(0, -1);
    const parentRelays = getSingleLevelRelays(parentGeohash) || [];
    return mergeUniqueRelays(primaryRelays, parentRelays);
  }

  return primaryRelays;
}
