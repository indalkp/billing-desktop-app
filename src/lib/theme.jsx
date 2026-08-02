import { createContext, useContext, useState, useEffect, useCallback } from 'react';

// App colour themes. Each theme is a full set of the CSS custom properties index.css reads, in a
// light and a dark variant. Applying a theme just writes these onto :root and stamps a
// data-theme attribute (so index.css's [data-theme="dark"] block can fix the few hard-coded
// light surfaces). Persisted per-company in company.theme_id / theme_mode / custom_theme_json so a
// shop's look survives restarts and rides along in Cloud Backup.

const VAR_KEYS = ['--color-primary', '--color-primary-dark', '--color-ink', '--color-border', '--color-bg', '--color-surface', '--color-text', '--color-text-muted'];

export const THEMES = {
  // KP brand — warm stone + orange. Default for new installs.
  brand: {
    name: 'Brand (Orange)',
    light: { '--color-primary': '#F97316', '--color-primary-dark': '#EA580C', '--color-ink': '#0C0A09', '--color-border': '#E7E5E4', '--color-bg': '#FAFAF9', '--color-surface': '#FFFFFF', '--color-text': '#0C0A09', '--color-text-muted': '#78716C' },
    dark: { '--color-primary': '#FB923C', '--color-primary-dark': '#F97316', '--color-ink': '#FAFAF9', '--color-border': '#44403C', '--color-bg': '#1C1917', '--color-surface': '#292524', '--color-text': '#F5F5F4', '--color-text-muted': '#A8A29E' },
  },
  // The app's original teal — reserved as the house theme for SURYAAN ENTERPRISES.
  suryaan: {
    name: 'Suryaan (Teal)',
    light: { '--color-primary': '#00BA8B', '--color-primary-dark': '#009B73', '--color-ink': '#1a1a2e', '--color-border': '#e2e2e8', '--color-bg': '#f5f6fa', '--color-surface': '#ffffff', '--color-text': '#23232f', '--color-text-muted': '#6b6b7b' },
    dark: { '--color-primary': '#00D6A0', '--color-primary-dark': '#00BA8B', '--color-ink': '#e6f7f1', '--color-border': '#263241', '--color-bg': '#0f1720', '--color-surface': '#16202b', '--color-text': '#e5e9ef', '--color-text-muted': '#9aa6b2' },
  },
};

export const DEFAULT_THEME_ID = 'brand';

// Company name that unlocks the Suryaan house theme in the picker (per requirement).
const SURYAAN_NAME = 'suryaan enterprises';
export function isSuryaan(companyName) {
  return String(companyName || '').trim().toLowerCase() === SURYAAN_NAME;
}

// Which theme options a given company may choose. Everyone gets Brand + Custom; only Suryaan
// Enterprises additionally sees the Suryaan house theme.
export function availableThemes(companyName) {
  const ids = ['brand'];
  if (isSuryaan(companyName)) ids.push('suryaan');
  return ids.map((id) => ({ id, name: THEMES[id].name }));
}

function resolveVars(themeId, mode, custom) {
  if (themeId === 'custom' && custom) {
    // Custom builder supplies primary/surface/bg/text; fill the rest from the brand base so a
    // partial custom theme is still coherent.
    const base = THEMES.brand[mode] || THEMES.brand.light;
    return {
      ...base,
      ...(custom.primary ? { '--color-primary': custom.primary, '--color-primary-dark': custom.primary } : {}),
      ...(custom.surface ? { '--color-surface': custom.surface } : {}),
      ...(custom.bg ? { '--color-bg': custom.bg } : {}),
      ...(custom.text ? { '--color-text': custom.text, '--color-ink': custom.text } : {}),
    };
  }
  const theme = THEMES[themeId] || THEMES[DEFAULT_THEME_ID];
  return theme[mode] || theme.light;
}

export function applyThemeVars(themeId, mode, custom) {
  const vars = resolveVars(themeId, mode, custom);
  const root = document.documentElement;
  VAR_KEYS.forEach((k) => { if (vars[k]) root.style.setProperty(k, vars[k]); });
  root.setAttribute('data-theme', mode === 'dark' ? 'dark' : 'light');
}

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [themeId, setThemeId] = useState(DEFAULT_THEME_ID);
  const [mode, setMode] = useState('light');
  const [custom, setCustom] = useState(null);

  useEffect(() => { applyThemeVars(themeId, mode, custom); }, [themeId, mode, custom]);

  // Called by App once the company row loads — pulls the saved choice onto the live theme.
  const applyFromCompany = useCallback((company) => {
    if (!company) return;
    setThemeId(company.theme_id || DEFAULT_THEME_ID);
    setMode(company.theme_mode === 'dark' ? 'dark' : 'light');
    if (company.custom_theme_json) {
      try { setCustom(JSON.parse(company.custom_theme_json)); } catch (e) { setCustom(null); }
    } else { setCustom(null); }
  }, []);

  const setTheme = useCallback((next) => {
    if (next.themeId !== undefined) setThemeId(next.themeId);
    if (next.mode !== undefined) setMode(next.mode);
    if (next.custom !== undefined) setCustom(next.custom);
  }, []);

  return (
    <ThemeContext.Provider value={{ themeId, mode, custom, setTheme, applyFromCompany }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used within ThemeProvider');
  return ctx;
}
