// Keep these colors in sync with updateMetaThemeColor in theme-manager.js.
const LIGHT_COLORS = {
  pink: '#ffeaf5',
  blue: '#e0f2fe',
  purple: '#ede9fe',
  green: '#d1fae5',
  orange: '#ffedd5',
  gray: '#e2e8f0',
  okramodoki: '#e9eee3'
};
const DARK_COLOR = '#16181f';

function readSettings() {
  try {
    const raw = localStorage.getItem('appSettings');
    return raw ? (JSON.parse(raw) || {}) : {};
  } catch {
    return {};
  }
}

function isLight(theme) {
  if (theme === 'light') return true;
  if (theme === 'dark') return false;
  try {
    return !(window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  } catch {
    return true;
  }
}

const FAMICOM_FONT_LINK_ID = 'famicomFontLink';
const FAMICOM_FONT_URL = 'https://fonts.googleapis.com/css2?family=DotGothic16&display=swap';

function ensureFamicomFontLoaded() {
  try {
    if (typeof document === 'undefined' || !document.head) return;
    if (document.getElementById(FAMICOM_FONT_LINK_ID)) return;
    const link = document.createElement('link');
    link.id = FAMICOM_FONT_LINK_ID;
    link.rel = 'stylesheet';
    link.href = FAMICOM_FONT_URL;
    document.head.appendChild(link);
  } catch {
    // Font injection is a progressive enhancement.
  }
}

function updateThemeColor() {
  try {
    const settings = readSettings();
    if (document.body) {
      // 表示モードの早期適用 (設定UIより先にクラスを付けてチラつきを防ぐ)。
      // displayMode が正で、旧 famicomMode は移行用フォールバック。
      const mode = (typeof settings.displayMode === 'string' && settings.displayMode)
        ? settings.displayMode
        : (settings.famicomMode ? 'famicom' : 'normal');
      if (mode === 'famicom') {
        document.body.classList.add('famicom-mode');
        ensureFamicomFontLoaded();
      }
    }
    if (typeof settings.fontSize === 'number' || (typeof settings.fontSize === 'string' && settings.fontSize.trim() !== '')) {
      const parsedFontSize = Number(settings.fontSize);
      if (Number.isFinite(parsedFontSize)) {
        const clamped = Math.max(12, Math.min(22, Math.round(parsedFontSize)));
        document.documentElement.style.setProperty('--app-font-size', `${clamped}px`);
      }
    }
    const theme = settings.theme || 'system';
    const colorTheme = settings.colorTheme || 'pink';
    const color = isLight(theme) ? (LIGHT_COLORS[colorTheme] || '#ffffff') : DARK_COLOR;
    let meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.appendChild(meta);
    }
    meta.content = color;
  } catch {
    // Theme color is a progressive enhancement.
  }
}

updateThemeColor();

try {
  const colorScheme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
  if (colorScheme && typeof colorScheme.addEventListener === 'function') {
    colorScheme.addEventListener('change', updateThemeColor);
  } else if (colorScheme && typeof colorScheme.addListener === 'function') {
    colorScheme.addListener(updateThemeColor);
  }
} catch {
  // Older browsers may not expose matchMedia listeners.
}
