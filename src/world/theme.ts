import type { HallKind } from './map';

export type WorldTheme = 'medieval' | 'cyberpunk';

export interface ThemeInfo {
  id: WorldTheme;
  label: string;
  short: string;
  icon: string;
}

export const WORLD_THEMES: ReadonlyArray<ThemeInfo> = [
  { id: 'medieval', label: 'Village Médiéval Fantastique', short: 'Médiéval', icon: '🏰' },
  { id: 'cyberpunk', label: 'Quartier Cyberpunk', short: 'Cyberpunk', icon: '🌆' },
];

const STORAGE_KEY = 'breign-world:theme';
let current: WorldTheme = 'medieval';

function isTheme(v: string | null | undefined): v is WorldTheme {
  return v === 'medieval' || v === 'cyberpunk';
}

/** Charge le skin persisté dans le navigateur (avec surcharge optionnelle `?theme=…`). */
export function initTheme(): WorldTheme {
  let saved: string | null = null;
  try {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('theme') : null;
    if (isTheme(q)) saved = q;
    else if (typeof localStorage !== 'undefined') saved = localStorage.getItem(STORAGE_KEY);
  } catch {
    /* stockage indisponible */
  }
  current = isTheme(saved) ? saved : 'medieval';
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = current;
  return current;
}

export function getTheme(): WorldTheme {
  return current;
}

export function isCyber(): boolean {
  return current === 'cyberpunk';
}

export function themeInfo(id: WorldTheme = current): ThemeInfo {
  return WORLD_THEMES.find((t) => t.id === id) ?? WORLD_THEMES[0];
}

export function setTheme(next: WorldTheme): WorldTheme {
  current = next;
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, next);
  } catch {
    /* stockage indisponible */
  }
  if (typeof document !== 'undefined') document.documentElement.dataset.theme = next;
  return current;
}

/** Couleur de fond hors-carte selon le thème et si la carte est extérieure. */
export function themeOutside(outdoor: boolean, medievalFallback: string): string {
  if (!isCyber()) return medievalFallback;
  return outdoor ? '#111521' : '#090c14';
}

const CYBER_HALL_NAMES: Record<HallKind, { name: string; at: string }> = {
  forge: { name: 'le cyber-labo', at: 'au cyber-labo' },
  library: { name: 'le datacenter', at: 'au datacenter' },
  townhall: { name: 'la tour de contrôle', at: 'à la tour de contrôle' },
  warehouse: { name: 'le dépôt cargo', at: 'au dépôt cargo' },
  workspace: { name: 'le cyber-bar', at: 'au cyber-bar' },
};

/** Nom affiché d'un bâtiment de ressource, adapté au thème actif. */
export function hallDisplayName(kind: HallKind, medievalName: string): string {
  return isCyber() ? CYBER_HALL_NAMES[kind].name : medievalName;
}

export function hallDisplayAt(kind: HallKind, medievalAt: string): string {
  return isCyber() ? CYBER_HALL_NAMES[kind].at : medievalAt;
}
