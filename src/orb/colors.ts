/** Couleurs de l'orbe, sans Three.js : les réglages (partagés avec /world) n'en dépendent pas. */
export type OrbColor = 'blue' | 'orange' | 'green' | 'violet';

/** Teintes de l'orbe : couleur principale, étincelles et cœur. */
export const ORB_PALETTES: Record<OrbColor, { main: number; accent: number; core: number }> = {
  blue: { main: 0x2f8cff, accent: 0xffa24a, core: 0xd2e9ff },
  orange: { main: 0xff9a1f, accent: 0xffe08a, core: 0xfff0d2 },
  green: { main: 0x1fe08a, accent: 0xd4ff5a, core: 0xe0fff0 },
  violet: { main: 0x9b5cff, accent: 0xff6ad5, core: 0xf0e2ff },
};

export function isOrbColor(v: unknown): v is OrbColor {
  return typeof v === 'string' && v in ORB_PALETTES;
}
