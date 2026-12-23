export const THEME_STORAGE_KEY = 'pocketdeck_theme_v1';

export const THEMES = [
  { id: 'oled', label: 'OLED Dark', swatch: '#000000', accent: '#79efd0', metaColor: '#000000' },
  { id: 'light', label: 'Light', swatch: '#F8FAFC', accent: '#047857', metaColor: '#F8FAFC' },
  { id: 'midnight', label: 'Midnight Blue', swatch: '#07111F', accent: '#38bdf8', metaColor: '#07111F' },
  { id: 'amber', label: 'Amber Night', swatch: '#110B03', accent: '#f59e0b', metaColor: '#110B03' },
];

export function loadTheme() {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved && THEMES.some((t) => t.id === saved)) return saved;
  } catch {
    // Ignore storage errors
  }
  return 'oled';
}

export function applyTheme(themeId) {
  const valid = THEMES.find((t) => t.id === themeId) || THEMES[0];
  document.documentElement.setAttribute('data-theme', valid.id);
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', valid.metaColor);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, valid.id);
  } catch {
    // Ignore storage errors
  }
  return valid.id;
}
