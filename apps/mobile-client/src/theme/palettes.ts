import { Platform } from 'react-native';

/**
 * Deux palettes O'kit dérivées de l'identité officielle marine / rouge.
 *
 * Le mode suit le thème système de l'appareil (synchronement, au chargement du module), avec
 * possibilité de forcer un mode via setThemeMode (appliqué au prochain lancement).
 */
export type ThemeMode = 'light' | 'dark';

export type Palette = {
  mode: ThemeMode;
  // Surfaces
  fond: string;
  carte: string;
  inputFond: string;
  bordure: string;
  bordureForte: string;
  divider: string;
  // Textes
  encre: string;
  texte: string;
  attenue: string;
  faible: string;
  labelInk: string;
  // Accent & marques
  accent: string;
  accentTexte: string;
  eyebrow: string;
  // Sémantique
  vert: string;
  vertFond: string;
  danger: string;
  dangerFond: string;
  bleu: string;
  // Composants
  confirmFond: string;
  confirmTexte: string;
  successFond: string;
  erreurTexte: string;
  badgeFond: string;
  badgeTexte: string;
  badgeVertTexte: string;
};

const light: Palette = {
  mode: 'light',
  fond: '#F4F6F8',
  carte: '#FFFFFF',
  inputFond: '#F4F6F8',
  bordure: '#DCE2E8',
  bordureForte: '#AAB5C0',
  divider: '#E7EBEF',
  encre: '#071B2E',
  texte: '#314154',
  attenue: '#647386',
  faible: '#7E8A98',
  labelInk: '#21364A',
  accent: '#E30613',
  accentTexte: '#FFFFFF',
  eyebrow: '#E30613',
  vert: '#087A55',
  vertFond: '#E3F3EC',
  danger: '#C8101E',
  dangerFond: '#FDEBED',
  bleu: '#0C568F',
  confirmFond: '#FDEBED',
  confirmTexte: '#8D1019',
  successFond: '#E3F3EC',
  erreurTexte: '#A3111B',
  badgeFond: '#FDEBED',
  badgeTexte: '#C8101E',
  badgeVertTexte: '#087A55',
};

const dark: Palette = {
  mode: 'dark',
  fond: '#061321',
  carte: '#0D2236',
  inputFond: '#142B40',
  bordure: '#263D52',
  bordureForte: '#42586C',
  divider: '#20384C',
  encre: '#FFFFFF',
  texte: '#D7E0E8',
  attenue: '#9BACBC',
  faible: '#8293A3',
  labelInk: '#D7E0E8',
  accent: '#E30613',
  accentTexte: '#FFFFFF',
  eyebrow: '#FF5360',
  vert: '#4FD1A0',
  vertFond: 'rgba(79, 209, 160, 0.15)',
  danger: '#FF5360',
  dangerFond: 'rgba(227, 6, 19, 0.16)',
  bleu: '#6FB7F1',
  confirmFond: 'rgba(227, 6, 19, 0.12)',
  confirmTexte: '#FFADB3',
  successFond: 'rgba(79, 209, 160, 0.14)',
  erreurTexte: '#FFADB3',
  badgeFond: 'rgba(255, 255, 255, 0.08)',
  badgeTexte: '#c4c9c4',
  badgeVertTexte: '#4FD1A0',
};

export const palettes: Record<ThemeMode, Palette> = { light, dark };

const STORAGE_KEY = 'okit-theme';
let override: ThemeMode | null = null;

/** Préférence persistée (web uniquement : localStorage est synchrone). */
function readStored(): ThemeMode | null {
  try {
    if (typeof localStorage !== 'undefined') {
      const value = localStorage.getItem(STORAGE_KEY);
      if (value === 'light' || value === 'dark') return value;
    }
  } catch {
    // stockage indisponible : on retombe sur le thème système
  }
  return null;
}

/** Force un mode (pris en compte au prochain lancement de l'app). */
export function setThemeMode(mode: ThemeMode | null) {
  override = mode;
}

/** Mode résolu : override explicite, sinon préférence persistée (toggle précédent), sinon CLAIR par défaut. */
export function resolveMode(): ThemeMode {
  if (override) return override;
  const stored = readStored();
  if (stored) return stored;
  return 'light';
}

const WEB = Platform.OS === 'web' && typeof document !== 'undefined';
const COLOR_KEYS = (Object.keys(light) as (keyof Palette)[]).filter((k) => k !== 'mode');

/** Palette « variables CSS » (web) : chaque couleur pointe sur --okit-<token>, basculable à chaud. */
function buildWebPalette(): Palette {
  const base: Record<string, string> = {};
  for (const k of COLOR_KEYS) base[k] = `var(--okit-${k})`;
  return { ...(base as Omit<Palette, 'mode'>), mode: resolveMode() };
}

/** Palette active : variables CSS (web, bascule en direct) ou valeurs réelles (natif, thème système). */
export const activePalette: Palette = WEB ? buildWebPalette() : palettes[resolveMode()];

/** Mode courant : attribut du document sur le web (reflète le dernier toggle), sinon palette active. */
export function currentThemeMode(): ThemeMode {
  if (WEB) {
    const attr = document.documentElement.dataset.okitTheme;
    if (attr === 'light' || attr === 'dark') return attr;
  }
  return palettes[resolveMode()].mode;
}

// Web : on injecte les deux jeux de variables CSS et on pose l'attribut initial.
if (WEB) {
  const toVars = (p: Palette) => COLOR_KEYS.map((k) => `--okit-${k}:${p[k]};`).join('');
  const style = document.createElement('style');
  style.setAttribute('data-okit-theme-vars', '');
  style.textContent = `:root[data-okit-theme="light"]{${toVars(light)}}:root[data-okit-theme="dark"]{${toVars(dark)}}`;
  document.head.appendChild(style);
  document.documentElement.dataset.okitTheme = resolveMode();
}

/**
 * Bascule clair ⇄ sombre. Sur le web, on échange l'attribut du document : les variables CSS
 * changent EN DIRECT, sans reload ni re-render. Sur natif, le thème suit le système.
 */
export function toggleTheme(): ThemeMode {
  const next: ThemeMode = currentThemeMode() === 'dark' ? 'light' : 'dark';
  override = next;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // ignore
  }
  if (WEB) document.documentElement.dataset.okitTheme = next;
  return next;
}

/** Le toggle live n'est disponible que sur le web (variables CSS). */
export const themeToggleSupported = Platform.OS === 'web';
