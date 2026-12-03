import { canRotate, DEFAULT_LAYOUT, doorTileOf, VillageMap, type BuildingId, type BuildingSlot, type VillageLayout } from './map';

/**
 * Aménagement du village choisi par l'utilisateur : où se trouve chaque bâtiment, et dans quelle
 * maison habite chaque agent. Gardé dans ce navigateur, comme le skin.
 */
export interface Arrangement {
  buildings: VillageLayout;
  /** Agent → numéro de sa maison (`house:N`). Les autres agents gardent la répartition par défaut. */
  residents: Record<string, number>;
}

const KEY = 'breign-world:arrangement';

export function loadArrangement(): Arrangement {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Arrangement>;
    const buildings: VillageLayout = {};
    for (const [id, s] of Object.entries(raw.buildings ?? {})) {
      if (!(id in DEFAULT_LAYOUT) || !s) continue;
      const { x, y, door } = s as BuildingSlot;
      if (Number.isInteger(x) && Number.isInteger(y) && (door === 'x' || door === 'y')) buildings[id as BuildingId] = { x, y, door };
    }
    const residents: Record<string, number> = {};
    for (const [agent, n] of Object.entries(raw.residents ?? {})) if (Number.isInteger(n) && n >= 0) residents[agent] = n;
    return { buildings, residents };
  } catch {
    return { buildings: {}, residents: {} };
  }
}

export function saveArrangement(a: Arrangement) {
  try {
    localStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    /* stockage indisponible */
  }
}

/** Nom d'un bâtiment dans l'éditeur. */
export type Namer = (id: BuildingId) => { text: string; sub?: string };

/**
 * Éditeur : prendre un bâtiment (clic), le poser ailleurs (clic), tourner la porte d'une maison
 * (`R`), choisir ses habitants. La vue se déplace aux flèches ou en faisant glisser.
 */
export class Arranger {
  active = false;
  /** Point visé par la caméra, en tuiles. */
  focus: [number, number] = [30, 30];
  /** Bâtiment choisi, et s'il suit la souris. */
  picked?: BuildingId;
  carrying = false;
  /** Porte du bâtiment porté (les maisons peuvent tourner). */
  door: 'x' | 'y' = 'y';
  /** Case visée par la souris. */
  hoverTile?: [number, number];
  private okCache = new Map<string, boolean>();
  private pan?: { x: number; y: number; fx: number; fy: number; moved: boolean };

  constructor(readonly village: VillageMap, private readonly onChange: (layout: VillageLayout) => void) {}

  start(at: [number, number]) {
    this.active = true;
    this.focus = [...at];
    this.drop();
  }

  stop() {
    this.active = false;
    this.drop();
  }

  /** Lâche le bâtiment porté (sans le déplacer). */
  drop() {
    this.carrying = false;
    this.picked = undefined;
    this.pan = undefined;
  }

  /** Emplacement visé pour le bâtiment porté : centré sur la case survolée. */
  target(): BuildingSlot | undefined {
    if (!this.carrying || !this.picked || !this.hoverTile) return;
    return { x: this.hoverTile[0] - 1, y: this.hoverTile[1] - 1, door: this.door };
  }

  /** Cet emplacement est-il possible pour le bâtiment porté ? (mis en cache) */
  fits(slot: BuildingSlot): boolean {
    const id = this.picked!;
    const key = `${id}:${slot.x}:${slot.y}:${slot.door}:${JSON.stringify(this.village.layout)}`;
    let ok = this.okCache.get(key);
    if (ok === undefined) {
      ok = VillageMap.check({ ...this.village.layout, [id]: slot }, this.village.seed);
      if (this.okCache.size > 400) this.okCache.clear();
      this.okCache.set(key, ok);
    }
    return ok;
  }

  ghost() {
    const t = this.target();
    if (!t) return;
    const b = this.village.buildings.get(this.picked!)!;
    return { x: t.x, y: t.y, w: 3, h: 3, door: doorTileOf(t), ok: this.fits(t), obj: { ...b, x: t.x, y: t.y, door: t.door } };
  }

  /** Bâtiment sous ce point de l'écran : son emprise, ou les cases devant (toit et murs). */
  buildingAt(wx: number, wy: number): BuildingId | undefined {
    const tx = Math.floor(wx), ty = Math.floor(wy);
    for (let k = 0; k <= 3; k++) {
      const id = this.village.buildingAt(tx + k, ty + k);
      if (id) return id;
    }
    return undefined;
  }

  /** Clic : prendre un bâtiment, ou poser celui qu'on porte. Renvoie vrai si le clic a servi. */
  click(wx: number, wy: number): boolean {
    this.hoverTile = [Math.floor(wx), Math.floor(wy)];
    if (this.carrying && this.picked) {
      const t = this.target()!;
      if (!this.fits(t)) return true;
      const layout = { ...this.village.layout, [this.picked]: t };
      if (this.village.relayout(layout)) this.onChange(this.diff());
      this.carrying = false;
      return true;
    }
    const id = this.buildingAt(wx, wy);
    if (!id) {
      this.picked = undefined;
      return false;
    }
    this.picked = id;
    this.carrying = true;
    this.door = this.village.layout[id].door;
    return true;
  }

  /** Tourne la porte de la maison choisie (portée ou déjà posée). */
  rotate(): boolean {
    if (!this.picked || !canRotate(this.picked)) return false;
    this.door = this.door === 'x' ? 'y' : 'x';
    if (this.carrying) return true;
    const cur = this.village.layout[this.picked];
    const slot = { ...cur, door: this.door };
    if (this.village.relayout({ ...this.village.layout, [this.picked]: slot })) {
      this.onChange(this.diff());
      return true;
    }
    this.door = cur.door;
    return false;
  }

  reset() {
    this.village.relayout({});
    this.drop();
    this.onChange({});
  }

  /** Seuls les bâtiments déplacés sont enregistrés. */
  private diff(): VillageLayout {
    const out: VillageLayout = {};
    for (const [id, s] of Object.entries(this.village.layout) as Array<[BuildingId, BuildingSlot]>) {
      const d = DEFAULT_LAYOUT[id];
      if (s.x !== d.x || s.y !== d.y || s.door !== d.door) out[id] = s;
    }
    return out;
  }

  // Glisser pour déplacer la vue (`scale` : pixels écran par texel).
  panStart(cx: number, cy: number) {
    this.pan = { x: cx, y: cy, fx: this.focus[0], fy: this.focus[1], moved: false };
  }
  panMove(cx: number, cy: number, scale: number): boolean {
    if (!this.pan) return false;
    if (!this.pan.moved && Math.hypot(cx - this.pan.x, cy - this.pan.y) < 6) return false;
    this.pan.moved = true;
    // Écran → monde isométrique (tuile de 32 × 16 texels).
    const a = (cx - this.pan.x) / scale / 16, b = (cy - this.pan.y) / scale / 8;
    const ix = (a + b) / 2, iy = (b - a) / 2;
    this.focus = [clamp(this.pan.fx - ix, 4, 56), clamp(this.pan.fy - iy, 4, 56)];
    return true;
  }
  /** Fin du glissement : `click` si la vue n'a pas bougé (simple clic dans le vide). */
  panEnd(): 'none' | 'click' | 'drag' {
    const r = !this.pan ? 'none' : this.pan.moved ? 'drag' : 'click';
    this.pan = undefined;
    return r;
  }

  /** Flèches : la vue glisse. */
  nudge(vx: number, vy: number, dt: number) {
    const speed = 9 * dt;
    this.focus = [clamp(this.focus[0] + vx * speed, 4, 56), clamp(this.focus[1] + vy * speed, 4, 56)];
  }
}

function clamp(v: number, a: number, b: number) {
  return Math.max(a, Math.min(b, v));
}
