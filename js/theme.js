// Tema chiaro / scuro / automatico (segue il sistema operativo)
const KEY = 'amg_theme';
const mq = matchMedia('(prefers-color-scheme: light)');
let onSave = null;

export const THEMES = [
  { id: 'dark', label: 'Scuro' },
  { id: 'light', label: 'Chiaro' },
  { id: 'system', label: 'Automatico' },
];

export const getPref = () => localStorage.getItem(KEY) || 'system';
export const current = () => document.documentElement.dataset.theme || 'dark';
const resolve = (p) => (p === 'system' ? (mq.matches ? 'light' : 'dark') : p);

export function applyTheme() {
  const t = resolve(getPref());
  if (document.documentElement.dataset.theme !== t) {
    document.documentElement.dataset.theme = t;
    window.dispatchEvent(new CustomEvent('amg-theme', { detail: t }));
  }
  document.querySelectorAll('.theme-btn').forEach(paintButton);
}

/** pref: 'dark' | 'light' | 'system' */
export function setTheme(pref, { save = true } = {}) {
  localStorage.setItem(KEY, pref);
  applyTheme();
  if (save) onSave?.(pref);
}

export function toggleTheme() { setTheme(current() === 'dark' ? 'light' : 'dark'); }

/** Callback per salvare la preferenza anche nell'account (cloud) */
export function onThemeSaved(fn) { onSave = fn; }

const SUN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
const MOON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"/></svg>';
export const THEME_ICON = { dark: MOON, light: SUN, system: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/></svg>' };

function paintButton(b) {
  const t = current();
  // mostra l'icona del tema in cui si passerà cliccando
  b.innerHTML = t === 'dark' ? SUN : MOON;
  b.title = t === 'dark' ? 'Passa al tema chiaro' : 'Passa al tema scuro';
  b.setAttribute('aria-label', b.title);
}

/** Trasforma un <button class="theme-btn"> in interruttore */
export function bindThemeButtons(root = document) {
  root.querySelectorAll('.theme-btn').forEach(b => {
    if (b.dataset.bound) return;
    b.dataset.bound = '1';
    b.addEventListener('click', toggleTheme);
    paintButton(b);
  });
}

mq.addEventListener('change', () => { if (getPref() === 'system') applyTheme(); });
window.addEventListener('storage', (e) => { if (e.key === KEY) applyTheme(); });
applyTheme();
