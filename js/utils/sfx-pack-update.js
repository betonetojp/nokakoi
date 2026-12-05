import { sanitizeSfxPack } from './famicom-sfx.js';

function canonicalPackString(pack) {
  if (!pack || !pack.sounds) return '';
  const sounds = {};
  for (const name of Object.keys(pack.sounds).sort()) sounds[name] = pack.sounds[name];
  return JSON.stringify({
    title: pack.title || '',
    wave: pack.wave,
    volume: pack.volume,
    sounds
  });
}

export function getSfxPackSource(rawApplied) {
  const source = rawApplied && typeof rawApplied === 'object' && rawApplied.source && typeof rawApplied.source === 'object'
    ? rawApplied.source
    : null;
  if (!source) return null;
  const pubkey = typeof source.pubkey === 'string' ? source.pubkey.trim() : '';
  const name = typeof source.name === 'string' ? source.name.trim() : '';
  if (!/^[0-9a-f]{64}$/i.test(pubkey) || !name) return null;
  return {
    pubkey: pubkey.toLowerCase(),
    name,
    eventId: typeof source.eventId === 'string' ? source.eventId : '',
    createdAt: Number.isFinite(source.createdAt) ? source.createdAt : 0
  };
}

// 適用中パックと、リレーから取得した最新イベントを比べる。
// 戻り値 status: no-source / not-found / latest / update / withdrawn
export function classifySfxPackUpdate(rawApplied, latestEvent) {
  const source = getSfxPackSource(rawApplied);
  if (!source) return { status: 'no-source' };
  if (!latestEvent || Number(latestEvent.kind) !== 30078 || latestEvent.pubkey !== source.pubkey) {
    return { status: 'not-found', source };
  }
  const dTag = Array.isArray(latestEvent.tags)
    ? latestEvent.tags.find((tag) => Array.isArray(tag) && tag[0] === 'd')
    : null;
  if (!dTag || dTag[1] !== `sfx-pack/${source.name}`) {
    return { status: 'not-found', source };
  }

  const nextSource = {
    pubkey: source.pubkey,
    name: source.name,
    eventId: typeof latestEvent.id === 'string' ? latestEvent.id : '',
    createdAt: Number.isFinite(latestEvent.created_at) ? latestEvent.created_at : 0
  };
  const pack = sanitizeSfxPack(latestEvent);
  if (!pack) return { status: 'withdrawn', source: nextSource };

  const applied = sanitizeSfxPack(rawApplied);
  if (
    (source.eventId && source.eventId === nextSource.eventId) ||
    (applied && canonicalPackString(applied) === canonicalPackString(pack))
  ) {
    return { status: 'latest', pack, source: nextSource };
  }
  return { status: 'update', pack, source: nextSource };
}
