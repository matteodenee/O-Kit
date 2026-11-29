import { Platform } from 'react-native';

/**
 * Deux palettes O'kit :
 *  - clair : la direction artistique crème / orange d'origine (conservée telle quelle) ;
 *  - sombre : la maquette « Sport Jersey Sales App » (fond quasi-noir, accent vert néon).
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
  fond: '#f3eee4',
  carte: '#fffaf1',
  inputFond: '#f5efe4',
  bordure: '#ded3c2',
  bordureForte: '#b7aa98',
  divider: '#e3d9ca',
  encre: '#17322c',
  texte: '#615f59',
  attenue: '#79736a',
  faible: '#6e6960',
  labelInk: '#344b45',
  accent: '#c95f2b',
  accentTexte: '#fffaf1',
  eyebrow: '#b75328',
  vert: '#1f6655',
  vertFond: '#dcebe5',
  danger: '#a23d2b',
  dangerFond: '#fde9e5',
  bleu: '#24548f',
  confirmFond: '#fff0eb',
  confirmTexte: '#723327',
  successFond: '#e1f1e9',
  erreurTexte: '#8b3527',
  badgeFond: '#f6e3d6',
  badgeTexte: '#b75328',
  badgeVertTexte: '#1b614f',
};

const dark: Palette = {
  mode: 'dark',
  fond: '#0a0b0a',
  carte: '#161817',
  inputFond: '#1f2321',
  bordure: '#2b2f2c',
  bordureForte: '#3a403b',
  divider: '#242825',
  encre: '#f4f6f4',
  texte: '#c4c9c4',
  attenue: '#8b928c',
  faible: '#767c76',
  labelInk: '#c4c9c4',
  accent: '#22e06a',
  accentTexte: '#06240f',
  eyebrow: '#22e06a',
  vert: '#22e06a',
  vertFond: 'rgba(34, 224, 106, 0.15)',
  danger: '#ff6b5e',
  dangerFond: 'rgba(255, 107, 94, 0.15)',
  bleu: '#5aa2ff',
  confirmFond: 'rgba(34, 224, 106, 0.1)',
  confirmTexte: '#9fe7bb',
  successFond: 'rgba(34, 224, 106, 0.12)',
  erreurTexte: '#ff9d94',
  badgeFond: 'rgba(255, 255, 255, 0.08)',
  badgeTexte: '#c4c9c4',
  badgeVertTexte: '#22e06a',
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
