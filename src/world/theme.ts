import type { HallKind } from './map';

export type WorldTheme = 'medieval' | 'cyberpunk' | 'starwars';

export interface ThemeInfo {
  id: WorldTheme;
  label: string;
  short: string;
  icon: string;
}

export const WORLD_THEMES: ReadonlyArray<ThemeInfo> = [
  { id: 'medieval', label: 'Village Médiéval Fantastique', short: 'Médiéval', icon: '🏰' },
  { id: 'cyberpunk', label: 'Quartier Cyberpunk', short: 'Cyberpunk', icon: '🌆' },
  { id: 'starwars', label: 'Avant-poste Star Wars', short: 'Star Wars', icon: '🌌' },
];

const STORAGE_KEY = 'breign-world:theme';
let current: WorldTheme = 'medieval';

function isTheme(v: string | null | undefined): v is WorldTheme {
  return v === 'medieval' || v === 'cyberpunk' || v === 'starwars';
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

export function isStarWars(): boolean {
  return current === 'starwars';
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
  if (current === 'cyberpunk') return outdoor ? '#111521' : '#090c14';
  if (current === 'starwars') return outdoor ? '#9e7545' : '#0b0e17';
  return medievalFallback;
}

const CYBER_HALL_NAMES: Record<HallKind, { name: string; at: string }> = {
  forge: { name: 'le cyber-labo', at: 'au cyber-labo' },
  library: { name: 'le datacenter', at: 'au datacenter' },
  townhall: { name: 'la tour de contrôle', at: 'à la tour de contrôle' },
  warehouse: { name: 'le dépôt cargo', at: 'au dépôt cargo' },
  workspace: { name: 'le cyber-bar', at: 'au cyber-bar' },
};

const STARWARS_HALL_NAMES: Record<HallKind, { name: string; at: string }> = {
  forge: { name: 'l’atelier droïde', at: 'à l’atelier droïde' },
  library: { name: 'les archives Jedi', at: 'aux archives Jedi' },
  townhall: { name: 'le poste de commandement', at: 'au poste de commandement' },
  warehouse: { name: 'le hangar cargo', at: 'au hangar cargo' },
  workspace: { name: 'la cantina', at: 'à la cantina' },
};

/** Nom affiché d'un bâtiment de ressource, adapté au thème actif. */
export function hallDisplayName(kind: HallKind, medievalName: string): string {
  if (current === 'cyberpunk') return CYBER_HALL_NAMES[kind].name;
  if (current === 'starwars') return STARWARS_HALL_NAMES[kind].name;
  return medievalName;
}

export function hallDisplayAt(kind: HallKind, medievalAt: string): string {
  if (current === 'cyberpunk') return CYBER_HALL_NAMES[kind].at;
  if (current === 'starwars') return STARWARS_HALL_NAMES[kind].at;
  return medievalAt;
}
