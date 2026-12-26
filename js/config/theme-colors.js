// meta theme-color 用の色。起動直後（js/boot/theme-color.js）と
// テーマ切替時（js/ui/setup/theme-manager.js）の両方で使う正本。
// ステータスバー/タイトルバーをアプリ背景 (--bg-base) と同色にして境目を消す。
// ライトは全カラーテーマ共通で #f8fafc、オクラモドキだけ地色が違う。
export const LIGHT_THEME_COLORS = Object.freeze({
  pink: '#f8fafc',
  blue: '#f8fafc',
  purple: '#f8fafc',
  green: '#f8fafc',
  orange: '#f8fafc',
  gray: '#f8fafc',
  okramodoki: '#e9eee3'
});

export const DARK_THEME_COLOR = '#0b0c10';
