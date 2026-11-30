// ビルド時刻は JS バンドルに埋め込まず、index.html の #buildInfo 要素の
// data-build-time 属性として Vite (transformIndexHtml) が注入する。
// バンドルに埋めると、時刻文字列を含むエントリチャンクのハッシュが毎ビルド
// 変わり、ファイル名を参照し合うチャンク群まで連鎖して改名され、
// 無変更リビルドでも大量の差分と旧アセットの孤児が発生するため。
export const BUILD_TIME_PLACEHOLDER = '__BUILD_TIME__';

// 注入前のプレースホルダや空値は「ビルド時刻なし」として扱う
export function resolveBuildTime(rawValue) {
  const value = typeof rawValue === 'string' ? rawValue.trim() : '';
  if (!value || value === BUILD_TIME_PLACEHOLDER) return '';
  return value;
}

export function readBuildTime(doc) {
  try {
    const el = doc && typeof doc.getElementById === 'function'
      ? doc.getElementById('buildInfo')
      : null;
    return resolveBuildTime(el && el.dataset ? el.dataset.buildTime : '');
  } catch (e) {
    return '';
  }
}

export function formatBuildInfo(version, buildTime) {
  const resolved = resolveBuildTime(buildTime);
  return resolved ? `v${version} (${resolved})` : `v${version}`;
}
