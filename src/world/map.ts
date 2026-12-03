import { noise2, rng } from './pixel';

/** Tuile isométrique 2:1 : 32 × 16 pixels avant agrandissement. */
export const TW = 32;
export const TH = 16;

/** Projection d'un point du monde (en tuiles) vers l'écran (en pixels, avant agrandissement). */
export function project(x: number, y: number): [number, number] {
  return [((x - y) * TW) / 2, ((x + y) * TH) / 2];
}

/** Inverse de `project`. */
export function unproject(sx: number, sy: number): [number, number] {
  const a = sx / (TW / 2), b = sy / (TH / 2);
  return [(a + b) / 2, (b - a) / 2];
}

export enum Ground {
  Grass,
  Path,
  Plaza,
  Water,
  Sand,
  Soil,
  /** Intérieurs : parquet, tapis, paillasson de sortie, vide hors découpe. */
  Floor,
  Rug,
  Mat,
  Void,
}

export type ObjectKind =
  | 'tree'
  | 'pine'
  | 'apple'
  | 'bush'
  | 'rock'
  | 'house'
  | 'well'
  | 'stall'
  | 'fence'
  | 'lamp'
  | 'crop'
  | 'bench'
  | 'sign'
  // Intérieurs
  | 'wall'
  | 'bed'
  | 'desk'
  | 'shelf'
  | 'table'
  | 'plant'
  | 'hearth'
  | 'counter'
  | 'furnace'
  | 'anvil'
  | 'rack'
  | 'orrery'
  | 'maptable'
  | 'dais'
  | 'barrel'
  | 'chest'
  | 'chair'
  | 'brazier'
  | 'cauldron'
  | 'books'
  | 'barback'
  | 'vault'
  | 'stool'
  | 'longtable'
  | 'barcounter'
  // Ressources de l'organisation : bâtiments et postes
  | HallKind
  | 'home'
  | 'mailbox'
  | 'workbench'
  | 'lectern'
  | 'board'
  | 'crates'
  | 'kanban';

/** Bâtiments des ressources de l'organisation. */
export type HallKind = 'forge' | 'library' | 'townhall' | 'warehouse' | 'workspace';

export const HALLS: Record<HallKind, { name: string; at: string; station: ObjectKind; unit: [string, string]; verb: string; tone: number; floor: Ground }> = {
  forge: { name: 'la forge', at: 'à la forge', station: 'workbench', unit: ['outil', 'outils'], verb: 'utilise', tone: 8, floor: Ground.Plaza },
  library: { name: 'la bibliothèque', at: 'à la bibliothèque', station: 'lectern', unit: ['base de connaissance', 'bases de connaissance'], verb: 'consulte', tone: 9, floor: Ground.Floor },
  townhall: { name: 'la mairie', at: 'à la mairie', station: 'board', unit: ['automatisation', 'automatisations'], verb: 'règle l’automatisation', tone: 10, floor: Ground.Floor },
  warehouse: { name: 'l’entrepôt', at: 'à l’entrepôt', station: 'crates', unit: ['rayon', 'rayons'], verb: 'range ses fichiers de', tone: 11, floor: Ground.Floor },
  workspace: { name: 'l’espace de travail', at: 'à l’espace de travail', station: 'kanban', unit: ['projet', 'projets'], verb: 'travaille sur', tone: 12, floor: Ground.Floor },
};

export interface WorldObject {
  kind: ObjectKind;
  x: number;
  y: number;
  /** Emprise au sol, en tuiles. */
  w: number;
  h: number;
  blocking: boolean;
  variant: number;
  /** Maison : face de la porte (`y` : face avant gauche, `x` : face avant droite). */
  door?: 'x' | 'y';
  /** Mur d'intérieur : le long de l'axe x (fond droit) ou y (fond gauche). */
  side?: 'x' | 'y';
  /** Poste d'une ressource : son identifiant et son nom affiché. */
  ref?: string;
  label?: string;
}

export interface House extends WorldObject {
  kind: 'house' | 'home' | HallKind;
  /** Tuile devant la porte, où l'on entre et sort. */
  doorTile: [number, number];
}

/** Lieu d'occupation des villageois (une case marchable, et vers où regarder). */
export interface Spot {
  x: number;
  y: number;
  face?: [number, number];
}

export type Activity =
  | 'well' | 'market' | 'field' | 'pond' | 'plaza' | 'orchard' | 'home' | 'stroll'
  // Chez soi
  | 'desk' | 'books' | 'coffee' | 'hearth' | 'leave'
  // Aller utiliser un outil ou consulter une base de connaissance
  | 'visit' | 'work'
  // Occupation réelle (ticket, automatisation, réunion, rendez-vous avec un autre agent)
  | 'duty';

export const OUTDOOR: Activity[] = ['well', 'market', 'field', 'pond', 'plaza', 'orchard', 'home', 'stroll'];
export const INDOOR: Activity[] = ['desk', 'books', 'coffee', 'hearth'];

export const ACTIVITY_LABEL: Record<Activity, string> = {
  well: 'puise de l’eau au puits',
  market: 'fait son marché',
  field: 'jardine',
  pond: 'rêvasse au bord de l’étang',
  plaza: 'flâne sur la place',
  orchard: 'cueille des pommes',
  home: 'rentre chez soi',
  stroll: 'se promène',
  desk: 'travaille à son bureau',
  books: 'consulte la bibliothèque',
  coffee: 'se sert un café',
  hearth: 'se réchauffe au coin du feu',
  leave: 'sort de chez soi',
  visit: 'part travailler',
  work: 'travaille',
  duty: 'est occupé',
};

/** Carte en tuiles : le village, ou l'intérieur d'une maison. */
export class TileMap {
  readonly ground: Ground[];
  /** Variante visuelle par case (teinte de l'herbe…). */
  readonly tint: number[];
  /** Décor au sol, sans gêne (fleurs, touffes). 0 : rien. */
  readonly decor: number[];
  readonly objects: WorldObject[] = [];
  readonly blocked: Uint8Array;
  readonly spots: Partial<Record<Activity, Spot[]>> = {};
  spawn: [number, number] = [0.5, 0.5];
  /** Couleur au-delà de la carte. */
  outside = '#2a4f2c';
  /** Les intérieurs ne s'assombrissent pas la nuit. */
  outdoor = true;
  /** Thème des murs intérieurs (0..7 maisons, 8..12 salles, 13 maison du joueur). */
  wallTone?: number;

  constructor(readonly w: number, readonly h: number, base: Ground) {
    const n = w * h;
    this.ground = new Array(n).fill(base);
    this.tint = new Array(n).fill(0);
    this.decor = new Array(n).fill(0);
    this.blocked = new Uint8Array(n);
  }

  inside(x: number, y: number) {
    return x >= 0 && y >= 0 && x < this.w && y < this.h;
  }
  idx(x: number, y: number) {
    return y * this.w + x;
  }
  g(x: number, y: number) {
    return this.inside(x, y) ? this.ground[this.idx(x, y)] : Ground.Grass;
  }
  isBlocked(x: number, y: number) {
    return !this.inside(x, y) || this.blocked[this.idx(x, y)] === 1;
  }
  /** Case occupée par un objet (marchable ou non). */
  protected occupied = new Set<number>();
  protected free(x: number, y: number, margin = 0) {
    for (let j = y - margin; j <= y + margin; j++)
      for (let i = x - margin; i <= x + margin; i++) if (!this.inside(i, j) || this.occupied.has(this.idx(i, j))) return false;
    return true;
  }

  protected put(o: WorldObject) {
    this.objects.push(o);
    for (let j = o.y; j < o.y + o.h; j++)
      for (let i = o.x; i < o.x + o.w; i++) {
        if (!this.inside(i, j)) continue;
        this.occupied.add(this.idx(i, j));
        if (o.blocking) this.blocked[this.idx(i, j)] = 1;
      }
    return o;
  }

  protected setG(x: number, y: number, g: Ground) {
    if (this.inside(x, y)) this.ground[this.idx(x, y)] = g;
  }

  protected spot(a: Activity, ...s: Spot[]) {
    (this.spots[a] ??= []).push(...s);
  }

  /** Clôture voisine (pour relier les poteaux). */
  isFence(x: number, y: number) {
    return this.objects.some((o) => o.kind === 'fence' && o.x === x && o.y === y);
  }
}

/** Emplacement d'un bâtiment du village : coin nord de son emprise 3 × 3 et face de sa porte. */
export interface BuildingSlot {
  x: number;
  y: number;
  door: 'x' | 'y';
}

/** Identifiant stable d'un bâtiment : `house:0`…`house:7`, un type de salle, ou `home`. */
export type BuildingId = `house:${number}` | HallKind | 'home';

/** Aménagement du village : emplacement de chaque bâtiment (ceux absents gardent leur place). */
export type VillageLayout = Partial<Record<BuildingId, BuildingSlot>>;

/** Maisons d'agents : rangée nord (porte avant gauche), puis deux au sud-ouest (porte avant droite). */
const HOUSE_SLOTS: BuildingSlot[] = [
  ...([[9, 23], [15, 22], [21, 23], [35, 23], [41, 22], [47, 23]] as const).map(([x, y]) => ({ x, y, door: 'y' as const })),
  ...([[20, 34], [21, 41]] as const).map(([x, y]) => ({ x, y, door: 'x' as const })),
];

/** Aménagement d'origine. Les salles et la maison de l'utilisateur ont une porte fixe (leur dessin en dépend). */
export const DEFAULT_LAYOUT: Record<BuildingId, BuildingSlot> = {
  ...Object.fromEntries(HOUSE_SLOTS.map((s, i) => [`house:${i}`, s])),
  forge: { x: 25, y: 14, door: 'x' },
  library: { x: 31, y: 13, door: 'y' },
  townhall: { x: 25, y: 19, door: 'x' },
  workspace: { x: 36, y: 31, door: 'x' },
  warehouse: { x: 25, y: 38, door: 'x' },
  home: { x: 32, y: 38, door: 'y' },
} as Record<BuildingId, BuildingSlot>;

const HALL_ORDER: HallKind[] = ['forge', 'library', 'townhall', 'workspace', 'warehouse'];

/** Seules les maisons d'agents peuvent tourner leur porte. */
export function canRotate(id: BuildingId) {
  return id.startsWith('house:');
}

function withDefaults(layout: VillageLayout) {
  return { ...DEFAULT_LAYOUT, ...layout } as Record<BuildingId, BuildingSlot>;
}

export function doorTileOf(s: BuildingSlot): [number, number] {
  return s.door === 'y' ? [s.x + 1, s.y + 3] : [s.x + 3, s.y + 1];
}

export class VillageMap extends TileMap {
  readonly houses: House[] = [];
  /** Bâtiments des ressources de l'organisation : forge, bibliothèque, mairie, entrepôt, espace de travail. */
  readonly halls: House[] = [];
  /** La maison de l'utilisateur, où il apparaît, et sa boîte aux lettres (sa boîte de réception). */
  readonly home: House;
  readonly mailbox: WorldObject = { kind: 'mailbox', x: 0, y: 0, w: 1, h: 1, blocking: true, variant: 0 };
  /** Chaque bâtiment, par identifiant : les mêmes objets d'un aménagement à l'autre. */
  readonly buildings = new Map<BuildingId, House>();
  /** Aménagement en vigueur (complet). */
  layout: Record<BuildingId, BuildingSlot> = { ...DEFAULT_LAYOUT };

  /** `probe` : carte de vérification, laissée vide (voir `check`). */
  constructor(layout: VillageLayout = {}, readonly seed = 7, probe = false) {
    super(60, 60, Ground.Grass);
    HOUSE_SLOTS.forEach((_, i) => this.houses.push(this.makeBuilding(`house:${i}`, 'house', i)));
    HALL_ORDER.forEach((k, i) => this.halls.push(this.makeBuilding(k, k, i)));
    this.home = this.makeBuilding('home', 'home', 5);
    if (!probe && !this.relayout(layout)) this.relayout({});
  }

  /** Identifiant du bâtiment `h`. */
  idOf(h: House): BuildingId | undefined {
    for (const [id, b] of this.buildings) if (b === h) return id;
    return undefined;
  }

  /** Bâtiment dont l'emprise couvre la case (x, y). */
  buildingAt(x: number, y: number): BuildingId | undefined {
    for (const [id, b] of this.buildings) if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return id;
    return undefined;
  }

  /**
   * Reconstruit le village avec cet aménagement. Renvoie `false` (et ne change rien) si un
   * bâtiment déborde sur l'eau, une route, la place, le potager ou un autre bâtiment, ou si sa porte
   * ne peut pas être reliée aux chemins.
   */
  relayout(layout: VillageLayout): boolean {
    const next = withDefaults(layout);
    if (!VillageMap.check(next, this.seed)) return false;
    this.layout = next;
    this.reset();
    this.build(this.seed, next);
    return true;
  }

  /** Cet aménagement est-il possible ? (village construit à blanc, sans toucher à celui-ci) */
  static check(layout: VillageLayout, seed = 7): boolean {
    const probe = new VillageMap({}, seed, true);
    probe.terrain(seed);
    return probe.placeBuildings(withDefaults(layout), true);
  }

  private makeBuilding(id: BuildingId, kind: House['kind'], variant: number): House {
    const s = DEFAULT_LAYOUT[id];
    const h: House = { kind, x: s.x, y: s.y, w: 3, h: 3, blocking: true, variant, door: s.door, doorTile: doorTileOf(s) };
    this.buildings.set(id, h);
    return h;
  }

  private reset() {
    this.ground.fill(Ground.Grass);
    this.tint.fill(0);
    this.decor.fill(0);
    this.objects.length = 0;
    this.blocked.fill(0);
    this.occupied.clear();
    for (const k of Object.keys(this.spots)) delete this.spots[k as Activity];
  }

  private build(seed: number, layout: Record<BuildingId, BuildingSlot>) {
    const R = rng(seed);
    this.terrain(seed);
    this.placeBuildings(layout, false);
    this.furnish(seed, R);
  }

  /** Herbe, place, routes en croix, étang et potager clôturé : le fond fixe du village. */
  private terrain(seed: number) {
    const C = 30;
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) this.tint[this.idx(x, y)] = Math.floor(noise2(x / 5, y / 5, seed) * 3);

    // Place du village (octogone pavé) et routes en croix.
    for (let y = 25; y <= 34; y++)
      for (let x = 25; x <= 34; x++) {
        const dx = Math.abs(x - 29.5), dy = Math.abs(y - 29.5);
        if (dx + dy <= 7.5) this.setG(x, y, Ground.Plaza);
      }
    for (let i = 6; i < 54; i++)
      for (const k of [C - 1, C]) {
        if (this.g(i, k) !== Ground.Plaza) this.setG(i, k, Ground.Path);
        if (this.g(k, i) !== Ground.Plaza) this.setG(k, i, Ground.Path);
      }

    // Étang au sud-est, bordé de sable.
    const pond = { x: 43, y: 43, rx: 5.6, ry: 4.6 };
    for (let y = 35; y < 52; y++)
      for (let x = 35; x < 52; x++) {
        const d = ((x + 0.5 - pond.x) / pond.rx) ** 2 + ((y + 0.5 - pond.y) / pond.ry) ** 2;
        const wobble = noise2(x / 2, y / 2, seed + 3) * 0.35;
        if (d < 1 - wobble * 0.5) this.setG(x, y, Ground.Water);
        else if (d < 1.55 - wobble) this.setG(x, y, Ground.Sand);
      }

    // Potager au sud-ouest, clôturé, avec un portillon côté route.
    const field = { x0: 8, y0: 36, x1: 17, y1: 45 };
    for (let y = field.y0; y <= field.y1; y++) for (let x = field.x0; x <= field.x1; x++) this.setG(x, y, Ground.Soil);
    for (let y = 31; y < field.y0 - 1; y++) this.setG(12, y, Ground.Path);
    for (let x = field.x0 - 1; x <= field.x1 + 1; x++)
      for (const y of [field.y0 - 1, field.y1 + 1]) if (!(x === 12 && y === field.y0 - 1)) this.put(this.fence(x, y));
    for (let y = field.y0; y <= field.y1; y++) for (const x of [field.x0 - 1, field.x1 + 1]) this.put(this.fence(x, y));
    for (let y = field.y0; y <= field.y1; y++)
      for (let x = field.x0; x <= field.x1; x++) {
        if (x % 2 === 0) {
          this.put({ kind: 'crop', x, y, w: 1, h: 1, blocking: false, variant: Math.floor(y / 3) % 3 });
          this.spot('field', { x, y, face: [x + 1, y] });
        }
      }
  }

  /**
   * Pose les bâtiments, relie chaque porte aux chemins par le plus court tracé dans l'herbe et
   * installe la boîte aux lettres devant la maison de l'utilisateur. `dry` : vérification seule.
   */
  private placeBuildings(layout: Record<BuildingId, BuildingSlot>, dry: boolean): boolean {
    const M = 3; // marge : la forêt du bord reste infranchissable
    const ids = Object.keys(DEFAULT_LAYOUT) as BuildingId[];
    const placed: Array<[BuildingId, BuildingSlot]> = [];
    for (const id of ids) {
      const s = { ...layout[id] };
      if (!canRotate(id)) s.door = DEFAULT_LAYOUT[id].door;
      const door = doorTileOf(s);
      for (let j = s.y; j < s.y + 3; j++)
        for (let i = s.x; i < s.x + 3; i++)
          if (i < M || j < M || i >= this.w - M || j >= this.h - M || this.g(i, j) !== Ground.Grass || this.occupied.has(this.idx(i, j))) return false;
      const [dx, dy] = door;
      if (dx >= this.w - M || dy >= this.h - M) return false;
      if (![Ground.Grass, Ground.Path].includes(this.g(dx, dy)) || this.occupied.has(this.idx(dx, dy))) return false;
      for (let j = s.y; j < s.y + 3; j++) for (let i = s.x; i < s.x + 3; i++) this.occupied.add(this.idx(i, j));
      this.occupied.add(this.idx(dx, dy));
      placed.push([id, s]);
    }
    // Chemins : de chaque porte vers la route, la place ou un chemin déjà tracé.
    for (const [, s] of placed) {
      const trail = this.straight(doorTileOf(s), s.door) ?? this.trail(doorTileOf(s));
      if (!trail) return false;
      for (const [x, y] of trail) this.setG(x, y, Ground.Path);
    }
    // Boîte aux lettres : à côté de la porte de l'utilisateur, hors du chemin si possible.
    const home = layout.home;
    const [hx, hy] = doorTileOf(home);
    const around: Array<[number, number]> = [[hx + 1, hy], [hx, hy + 1], [hx - 1, hy], [hx + 1, hy + 1], [hx - 1, hy + 1]];
    const ok = (x: number, y: number) => this.inside(x, y) && !this.occupied.has(this.idx(x, y)) && this.g(x, y) !== Ground.Water && this.g(x, y) !== Ground.Plaza;
    const mb = around.find(([x, y]) => ok(x, y) && this.g(x, y) === Ground.Grass) ?? around.find(([x, y]) => ok(x, y));
    if (!mb) return false;
    if (dry) return true;

    for (const [id, s] of placed) {
      const h = this.buildings.get(id)!;
      Object.assign(h, { x: s.x, y: s.y, door: s.door, doorTile: doorTileOf(s) });
      this.put(h);
      this.occupied.add(this.idx(...h.doorTile));
    }
    Object.assign(this.mailbox, { x: mb[0], y: mb[1] });
    this.put(this.mailbox);
    this.spawn = [hx + 0.5, hy + 0.5];
    return true;
  }

  /** Tracé droit dans l'axe de la porte jusqu'à un chemin, s'il ne traverse que de l'herbe libre. */
  private straight(from: [number, number], door: 'x' | 'y'): Array<[number, number]> | null {
    const [ax, ay] = door === 'y' ? [0, 1] : [1, 0];
    const out: Array<[number, number]> = [];
    for (let k = 0, [x, y] = from; k < 7; k++, x += ax, y += ay) {
      if (!this.inside(x, y)) return null;
      const g = this.g(x, y);
      if (g === Ground.Path || g === Ground.Plaza) return out;
      if (g !== Ground.Grass || (k > 0 && this.occupied.has(this.idx(x, y)))) return null;
      out.push([x, y]);
    }
    return null;
  }

  /** Plus court tracé (4 directions, dans l'herbe libre) d'une porte vers un chemin existant. */
  private trail(from: [number, number]): Array<[number, number]> | null {
    const isGoal = (x: number, y: number) => this.g(x, y) === Ground.Path || this.g(x, y) === Ground.Plaza;
    if (isGoal(...from)) return [];
    const start = this.idx(...from);
    const prev = new Map<number, number>([[start, -1]]);
    const queue = [start];
    for (let q = 0; q < queue.length; q++) {
      const cur = queue[q];
      const x = cur % this.w, y = Math.floor(cur / this.w);
      if (cur !== start && isGoal(x, y)) {
        const out: Array<[number, number]> = [];
        for (let n = prev.get(cur)!; n !== -1; n = prev.get(n)!) out.push([n % this.w, Math.floor(n / this.w)]);
        return out;
      }
      for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + ax, ny = y + ay;
        if (nx < 2 || ny < 2 || nx >= this.w - 2 || ny >= this.h - 2) continue;
        const n = this.idx(nx, ny);
        if (prev.has(n)) continue;
        const g = this.g(nx, ny);
        if (!isGoal(nx, ny) && (g !== Ground.Grass || this.occupied.has(n))) continue;
        prev.set(n, cur);
        queue.push(n);
      }
    }
    return null;
  }

  /** Place, marché, verger, bancs, lampadaires et forêt, autour des bâtiments. */
  private furnish(seed: number, R: () => number) {
    const grassFree = (x: number, y: number) => this.g(x, y) === Ground.Grass && this.free(x, y);
    // Puits au centre de la place, étals du marché aux coins.
    this.put({ kind: 'well', x: 29, y: 29, w: 2, h: 2, blocking: true, variant: 0 });
    for (const [x, y] of [[28, 28], [31, 28], [28, 31], [31, 31], [29, 31], [30, 28]] as const)
      this.spot('well', { x, y, face: [29.9, 29.9] });
    const stalls: Array<[number, number]> = [[26, 26], [32, 26], [26, 32], [32, 32]];
    stalls.forEach(([x, y], i) => {
      this.put({ kind: 'stall', x, y, w: 2, h: 1, blocking: true, variant: i });
      this.spot('market', { x, y: y + 1, face: [x + 0.5, y] }, { x: x + 1, y: y + 1, face: [x + 1.5, y] });
    });
    for (let y = 25; y <= 34; y++)
      for (let x = 25; x <= 34; x++) if (this.g(x, y) === Ground.Plaza && !this.occupied.has(this.idx(x, y))) this.spot('plaza', { x, y });

    // Verger au nord-est (les arbres cèdent la place aux bâtiments déplacés).
    for (let y = 8; y <= 16; y += 2)
      for (let x = 34; x <= 46; x += 3) {
        const ox = x + (y % 4 === 0 ? 1 : 0);
        const variant = Math.floor(R() * 3);
        if (!grassFree(ox, y) || !grassFree(ox, y + 1)) continue;
        this.put({ kind: 'apple', x: ox, y, w: 1, h: 1, blocking: true, variant });
        this.spot('orchard', { x: ox, y: y + 1, face: [ox + 0.5, y + 0.5] });
      }

    // Bancs et panneau.
    for (const [kind, x, y] of [['bench', 37, 37], ['bench', 47, 38], ['sign', 31, 36]] as const)
      if (grassFree(x, y)) this.put({ kind, x, y, w: 1, h: 1, blocking: true, variant: 0 });
    for (let y = 35; y < 52; y++)
      for (let x = 35; x < 52; x++) {
        if (this.g(x, y) !== Ground.Sand || this.occupied.has(this.idx(x, y))) continue;
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => this.g(x + dx, y + dy) === Ground.Water);
        if (nb) this.spot('pond', { x, y, face: [x + 0.5 + nb[0], y + 0.5 + nb[1]] });
      }

    // Lampadaires aux abords de la place et le long des routes.
    for (const [x, y] of [[24, 27], [27, 24], [35, 32], [32, 35], [18, 28], [41, 31], [28, 18], [31, 41], [10, 31], [49, 28]] as const)
      if (this.g(x, y) === Ground.Grass && this.free(x, y)) this.put({ kind: 'lamp', x, y, w: 1, h: 1, blocking: true, variant: 0 });

    // Forêt sur les bords, puis arbres, buissons et rochers épars. Tirage propre à chaque case :
    // déplacer un bâtiment ne rebat pas les arbres du reste du village.
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (this.g(x, y) !== Ground.Grass || !this.free(x, y)) continue;
        const R = rng((seed * 73856093) ^ (x * 19349663) ^ (y * 83492791));
        const edge = Math.min(x, y, this.w - 1 - x, this.h - 1 - y);
        const nz = noise2(x / 3, y / 3, seed + 11);
        const nearPath = this.nearGround(x, y, 1, [Ground.Path, Ground.Plaza, Ground.Soil, Ground.Water]);
        const r = R();
        if (edge < 3 + nz * 3) {
          if (r < 0.75) this.put({ kind: R() < 0.45 ? 'pine' : 'tree', x, y, w: 1, h: 1, blocking: true, variant: Math.floor(R() * 3) });
        } else if (edge < 6 + nz * 3) {
          if (r < 0.22 && !nearPath) this.put({ kind: R() < 0.4 ? 'pine' : 'tree', x, y, w: 1, h: 1, blocking: true, variant: Math.floor(R() * 3) });
        } else if (!nearPath && this.free(x, y, 1)) {
          if (r < 0.03) this.put({ kind: R() < 0.25 ? 'pine' : 'tree', x, y, w: 1, h: 1, blocking: true, variant: Math.floor(R() * 3) });
          else if (r < 0.045) this.put({ kind: 'bush', x, y, w: 1, h: 1, blocking: true, variant: Math.floor(R() * 2) });
          else if (r < 0.052) this.put({ kind: 'rock', x, y, w: 1, h: 1, blocking: true, variant: Math.floor(R() * 2) });
        }
        if (this.g(x, y) === Ground.Grass && !this.occupied.has(this.idx(x, y))) {
          const f = R();
          if (f < 0.05) this.decor[this.idx(x, y)] = 1 + Math.floor(R() * 4); // fleurs
          else if (f < 0.13) this.decor[this.idx(x, y)] = 5; // touffe
        }
      }

    // Eau : infranchissable.
    for (let i = 0; i < this.ground.length; i++) if (this.ground[i] === Ground.Water) this.blocked[i] = 1;

    // Promenade : n'importe quel chemin dégagé.
    for (let y = 6; y < 54; y++)
      for (let x = 6; x < 54; x++)
        if (this.g(x, y) === Ground.Path && !this.isBlocked(x, y) && (x + y) % 3 === 0) this.spot('stroll', { x, y });
  }

  private nearGround(x: number, y: number, r: number, kinds: Ground[]) {
    for (let j = y - r; j <= y + r; j++) for (let i = x - r; i <= x + r; i++) if (kinds.includes(this.g(i, j))) return true;
    return false;
  }

  private fence(x: number, y: number): WorldObject {
    return { kind: 'fence', x, y, w: 1, h: 1, blocking: true, variant: 0 };
  }
}

/**
 * Une pièce ou un bâtiment intérieur vu en coupe (maison de poupée), pouvant adopter n'importe
 * quelle silhouette non rectangulaire (L, T, croix, octogone, ailes doubles, vestibules) grâce
 * aux découpes `Ground.Void` et aux murs générés automatiquement le long des bordures exposées.
 */
export class Room extends TileMap {
  /** Paillasson : on y apparaît en entrant, on sort en y revenant. */
  exit: [number, number];
  private wallMap = new Map<string, WorldObject>();

  /** Case intérieure marchable (hors découpes `Ground.Void`). */
  isFloor(x: number, y: number) {
    return this.inside(x, y) && this.ground[this.idx(x, y)] !== Ground.Void;
  }

  /** Sur le paillasson (jusqu'à trois cases devant la sortie). */
  isExit(x: number, y: number) {
    return y === this.exit[1] && Math.abs(x - this.exit[0]) <= 1 && this.isFloor(x, y);
  }

  constructor(readonly house: House, w: number, h: number, base = Ground.Floor) {
    super(w, h, base);
    this.outside = '#18120e';
    this.outdoor = false;
    this.wallTone = house.kind in HALLS ? HALLS[house.kind as HallKind].tone : house.kind === 'home' ? 13 : house.variant % 8;
    this.exit = [Math.floor(w / 2), h - 1];
    this.spawn = [this.exit[0] + 0.5, this.exit[1] + 0.3];
    this.tint.fill(house.variant % 4);
  }

  /** Découpe une zone vide hors du plan de la pièce (crée des formes en L, T, croix, alcôves…). */
  protected carveRect(x0: number, y0: number, x1: number, y1: number) {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (!this.inside(x, y)) continue;
        const i = this.idx(x, y);
        this.ground[i] = Ground.Void;
        this.blocked[i] = 1;
        this.occupied.add(i);
      }
  }

  /** Positionne le paillasson de sortie et le point d'apparition dans la pièce. */
  protected setExit(ex: number, ey: number) {
    this.exit = [ex, ey];
    this.spawn = [ex + 0.5, ey + 0.3];
    for (let x = ex - 1; x <= ex + 1; x++) if (this.isFloor(x, ey)) this.setG(x, ey, Ground.Mat);
  }

  /** Applique un revêtement de sol différent à une sous-pièce ou une aile. */
  protected setFloor(x0: number, y0: number, x1: number, y1: number, g: Ground, tint: number) {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (!this.isFloor(x, y) || this.g(x, y) === Ground.Mat) continue;
        this.setG(x, y, g);
        this.tint[this.idx(x, y)] = tint;
      }
  }

  /** Pose un tapis tissé coloré sur une zone [x0..x1] × [y0..y1]. */
  protected setRug(x0: number, y0: number, x1: number, y1: number, tint: number) {
    this.setFloor(x0, y0, x1, y1, Ground.Rug, tint);
  }

  /**
   * Génère automatiquement les murs du fond sur chaque bordure exposée au nord-est (`y - 1` vide)
   * ou au nord-ouest (`x - 1` vide). Lorsqu'une autre pièce se trouve derrière un mur en retrait,
   * celui-ci devient automatiquement une cloison basse en coupe (variante 8) pour ne rien masquer.
   */
  protected buildWalls(winX: number[] = [], winY: number[] = []) {
    const hasFloorBehind = (x: number, y: number) => {
      for (let k = 1; k <= 4; k++) {
        if (this.isFloor(x - k, y - k) || this.isFloor(x - k, y - k + 1) || this.isFloor(x - k + 1, y - k)) return true;
      }
      return false;
    };
    for (let y = 0; y < this.h; y++) {
      for (let x = 0; x < this.w; x++) {
        if (!this.isFloor(x, y)) continue;
        if (!this.isFloor(x, y - 1)) {
          const low = hasFloorBehind(x, y);
          const v = low ? 8 : y === 0 && winX.includes(x) ? 1 : 0;
          const o: WorldObject = { kind: 'wall', x, y: y - 0.25, w: 1, h: 0.25, blocking: false, variant: v, side: 'x' };
          this.objects.push(o);
          this.wallMap.set(`x:${x}:${y}`, o);
        }
        if (!this.isFloor(x - 1, y)) {
          const low = hasFloorBehind(x, y);
          const v = low ? 8 : x === 0 && winY.includes(y) ? 1 : 0;
          const o: WorldObject = { kind: 'wall', x: x - 0.25, y, w: 0.25, h: 1, blocking: false, variant: v, side: 'y' };
          this.objects.push(o);
          this.wallMap.set(`y:${x}:${y}`, o);
        }
      }
    }
  }

  /** Change le décor d'un pan de mur généré en `(x, y)` (côté `'x'` ou `'y'`). */
  protected wallAt(side: 'x' | 'y', x: number, y: number, variant: number) {
    const o = this.wallMap.get(`${side}:${x}:${y}`);
    if (o) o.variant = variant;
  }

  /** Ajoute une cloison basse (`8`) ou un pilier d'arche (`9`) entre deux sous-pièces. */
  protected addDivider(side: 'x' | 'y', x: number, y: number, variant: 8 | 9 = 9) {
    const o: WorldObject =
      side === 'x'
        ? { kind: 'wall', x, y: y - 0.25, w: 1, h: 0.25, blocking: false, variant, side: 'x' }
        : { kind: 'wall', x: x - 0.25, y, w: 0.25, h: 1, blocking: false, variant, side: 'y' };
    this.objects.push(o);
  }
}

/**
 * Intérieur d'une maison : la maison du joueur (manoir multi-pièces) ou l'un des 8 archétypes
 * d'agents, chacun avec sa propre silhouette non rectangulaire et son zonage (serre, tour
 * octogonale, boulangerie à comptoir, bastide en T, chalet, manoir en U…).
 */
export class InteriorMap extends Room {
  constructor(house: House) {
    if (house.kind === 'home') {
      super(house, 13, 11, Ground.Floor);
      this.buildHome();
      return;
    }
    const arch = house.variant % 8;
    const dims: Array<[number, number, Ground]> = [
      [10, 9, Ground.Floor],  // 0 Chaumière en L
      [9, 10, Ground.Floor],  // 1 Encorbellement (profonde + vestibule marbre)
      [11, 9, Ground.Floor],  // 2 Herboriste (+ aile serre vitrée)
      [10, 10, Ground.Floor], // 3 Alchimiste (tour octogonale !)
      [11, 9, Ground.Floor],  // 4 Boulanger (boutique en L + fournil carrelé)
      [11, 8, Ground.Floor],  // 5 Chalet forestier (large + alcôve bois)
      [11, 9, Ground.Floor],  // 6 Bourgeoise (manoir en U + foyer marbre)
      [10, 10, Ground.Plaza], // 7 Gardien (bastide de pierre en T)
    ];
    const [w, h, base] = dims[arch];
    super(house, w, h, base);
    this.buildAgent(arch);
  }

  /** Maison du joueur (13 × 11) : grande salle centrale, aile chambre/bureau, cuisine carrelée et vestibule. */
  private buildHome() {
    this.outside = '#131817';
    // Silhouette multi-ailes : aile chambre à l'ouest, cuisine à l'est, vestibule au sud.
    this.carveRect(0, 0, 2, 0);
    this.carveRect(10, 0, 12, 0);
    this.carveRect(0, 9, 3, 10);
    this.carveRect(9, 8, 12, 10);
    this.setExit(6, 10);

    this.tint.fill(2);
    // Sols par pièce : chambre chaleureuse, cuisine faïence bleu-blanc, foyer marbre, grand tapis émeraude.
    this.setFloor(0, 1, 2, 8, Ground.Floor, 1);
    this.setFloor(10, 1, 12, 7, Ground.Floor, 7);
    this.setFloor(4, 9, 8, 9, Ground.Floor, 4);
    this.setRug(4, 3, 8, 5, 2);
    this.setRug(1, 5, 2, 7, 4);

    this.buildWalls([4, 8], [3, 6]);
    // Décors muraux des trois ailes.
    this.wallAt('x', 3, 0, 3);
    this.wallAt('x', 5, 0, 2);
    this.wallAt('x', 6, 0, 5);
    this.wallAt('x', 9, 0, 3);
    this.wallAt('x', 1, 1, 1);
    this.wallAt('x', 11, 1, 1);
    this.wallAt('x', 12, 1, 6);
    this.wallAt('y', 0, 2, 6);
    this.wallAt('y', 0, 4, 1);
    this.wallAt('y', 0, 7, 2);
    // Piliers d'arches marquant les passages vers la chambre et la cuisine.
    this.addDivider('y', 3, 2, 9);
    this.addDivider('y', 3, 7, 9);
    this.addDivider('y', 10, 2, 9);
    this.addDivider('y', 10, 6, 9);

    // Grande salle centrale : foyer, bibliothèques, fauteuils et table de cartes.
    this.put({ kind: 'shelf', x: 3, y: 0, w: 2, h: 1, blocking: true, variant: 5 });
    this.put({ kind: 'hearth', x: 5, y: 0, w: 2, h: 1, blocking: true, variant: 5 });
    this.put({ kind: 'shelf', x: 8, y: 0, w: 2, h: 1, blocking: true, variant: 13 });
    this.put({ kind: 'chair', x: 4, y: 2, w: 1, h: 1, blocking: true, variant: 2 });
    this.put({ kind: 'chair', x: 7, y: 2, w: 1, h: 1, blocking: true, variant: 2 });
    this.put({ kind: 'maptable', x: 7, y: 6, w: 2, h: 1, blocking: true, variant: 0 });
    // Aile ouest (chambre & cabinet d'étude).
    this.put({ kind: 'books', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 2 });
    this.put({ kind: 'desk', x: 0, y: 2, w: 1, h: 2, blocking: true, variant: 2 });
    this.put({ kind: 'bed', x: 0, y: 5, w: 1, h: 2, blocking: true, variant: 2 });
    this.put({ kind: 'chest', x: 0, y: 8, w: 1, h: 1, blocking: true, variant: 0 });
    this.put({ kind: 'plant', x: 2, y: 8, w: 1, h: 1, blocking: true, variant: 1 });
    // Aile est (cuisine & salle à manger en damier bleu-blanc).
    this.put({ kind: 'counter', x: 10, y: 1, w: 2, h: 1, blocking: true, variant: 5 });
    this.put({ kind: 'barrel', x: 12, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
    this.put({ kind: 'longtable', x: 10, y: 4, w: 2, h: 1, blocking: true, variant: 2 });
    this.put({ kind: 'stool', x: 10, y: 3, w: 1, h: 1, blocking: true, variant: 1 });
    this.put({ kind: 'stool', x: 11, y: 3, w: 1, h: 1, blocking: true, variant: 1 });
    this.put({ kind: 'stool', x: 10, y: 5, w: 1, h: 1, blocking: true, variant: 1 });
    this.put({ kind: 'plant', x: 12, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
    // Vestibule d'entrée.
    this.put({ kind: 'plant', x: 4, y: 9, w: 1, h: 1, blocking: true, variant: 0 });
    this.put({ kind: 'brazier', x: 8, y: 9, w: 1, h: 1, blocking: true, variant: 0 });

    this.spot('desk', { x: 1, y: 2, face: [0.5, 2.5] }, { x: 1, y: 3, face: [0.5, 3.5] });
    this.spot('books', { x: 3, y: 1, face: [3.5, 0.5] }, { x: 4, y: 1, face: [4.5, 0.5] });
    this.spot('hearth', { x: 5, y: 1, face: [5.5, 0.5] }, { x: 6, y: 1, face: [6.5, 0.5] }, { x: 5, y: 3 });
    this.spot('coffee', { x: 10, y: 2, face: [10.5, 1.5] }, { x: 11, y: 2, face: [11.5, 1.5] }, { x: 9, y: 4, face: [10.5, 4.5] });
    this.spot('leave', { x: this.exit[0], y: this.exit[1] });
  }

  /** 8 intérieurs d'agents uniques : chacun a son plan (L, T, U, octogone, serre, boulangerie…). */
  private buildAgent(arch: number) {
    const v = this.house.variant;
    this.outside = ['#1c1510', '#16171f', '#141a14', '#161224', '#1e1510', '#1a140f', '#1d1314', '#161619'][arch];

    if (arch === 0) {
      // 0 : Chaumière en L avec garde-manger carrelé en terre cuite.
      this.carveRect(6, 6, 9, 8);
      this.setExit(3, 8);
      this.tint.fill(0);
      this.setFloor(7, 0, 9, 4, Ground.Floor, 5);
      this.setRug(2, 3, 4, 5, 4);
      this.buildWalls([2, 6], [2, 5]);
      this.wallAt('x', 0, 0, 3); this.wallAt('x', 4, 0, 6); this.wallAt('x', 9, 0, 3);
      this.wallAt('y', 0, 1, 2); this.wallAt('y', 0, 5, 6);
      this.put({ kind: 'shelf', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'hearth', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'counter', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'barrel', x: 9, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barrel', x: 9, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'plant', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'desk', x: 0, y: 3, w: 1, h: 2, blocking: true, variant: 0 });
      this.put({ kind: 'bed', x: 0, y: 6, w: 1, h: 2, blocking: true, variant: 0 });
      this.put({ kind: 'table', x: 7, y: 4, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chair', x: 8, y: 4, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 5, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
      this.spot('books', { x: 1, y: 1, face: [1.5, 0.5] }, { x: 2, y: 1, face: [2.5, 0.5] });
      this.spot('hearth', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] }, { x: 3, y: 4 });
      this.spot('desk', { x: 1, y: 3, face: [0.5, 3.5] }, { x: 1, y: 4, face: [0.5, 4.5] });
      this.spot('coffee', { x: 7, y: 1, face: [7.5, 0.5] }, { x: 8, y: 1, face: [8.5, 0.5] }, { x: 6, y: 4, face: [7.5, 4.5] });
    } else if (arch === 1) {
      // 1 : Maison de ville à encorbellement (profonde, vestibule en damier marbre encadré d'arches).
      this.carveRect(0, 8, 1, 9);
      this.carveRect(7, 8, 8, 9);
      this.setExit(4, 9);
      this.tint.fill(1);
      this.setFloor(2, 7, 6, 9, Ground.Floor, 4);
      this.setRug(3, 2, 5, 5, 1);
      this.buildWalls([3, 6], [2, 5]);
      this.wallAt('x', 0, 0, 3); this.wallAt('x', 4, 0, 5); this.wallAt('x', 8, 0, 3);
      this.wallAt('y', 0, 4, 2); this.wallAt('y', 0, 5, 5);
      this.addDivider('x', 2, 7, 9);
      this.addDivider('x', 6, 7, 9);
      this.put({ kind: 'hearth', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'shelf', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'counter', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'books', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'desk', x: 0, y: 3, w: 1, h: 2, blocking: true, variant: 1 });
      this.put({ kind: 'bed', x: 0, y: 6, w: 1, h: 2, blocking: true, variant: 1 });
      this.put({ kind: 'chair', x: 3, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'table', x: 7, y: 3, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'chair', x: 8, y: 4, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'plant', x: 2, y: 8, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'plant', x: 6, y: 8, w: 1, h: 1, blocking: true, variant: 0 });
      this.spot('hearth', { x: 1, y: 1, face: [1.5, 0.5] }, { x: 2, y: 1, face: [2.5, 0.5] }, { x: 4, y: 3 });
      this.spot('books', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] });
      this.spot('desk', { x: 1, y: 3, face: [0.5, 3.5] }, { x: 1, y: 4, face: [0.5, 4.5] });
      this.spot('coffee', { x: 7, y: 1, face: [7.5, 0.5] }, { x: 8, y: 1, face: [8.5, 0.5] }, { x: 6, y: 3, face: [7.5, 3.5] });
    } else if (arch === 2) {
      // 2 : Cottage de l'herboriste + aile véranda/serre en dalles moussues à l'est !
      this.carveRect(8, 0, 10, 1);
      this.carveRect(8, 7, 10, 8);
      this.setExit(4, 8);
      this.tint.fill(2);
      this.setFloor(7, 2, 10, 6, Ground.Floor, 8);
      this.setRug(2, 3, 5, 5, 2);
      this.buildWalls([2, 6], [2, 5]);
      this.wallAt('x', 0, 0, 3); this.wallAt('x', 3, 0, 6); this.wallAt('x', 5, 0, 6);
      this.wallAt('x', 9, 2, 1); this.wallAt('x', 10, 2, 1);
      this.wallAt('y', 0, 1, 6); this.wallAt('y', 0, 5, 6);
      this.addDivider('y', 7, 2, 9);
      this.addDivider('y', 7, 6, 9);
      this.put({ kind: 'shelf', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'hearth', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'counter', x: 6, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'plant', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'desk', x: 0, y: 3, w: 1, h: 2, blocking: true, variant: 2 });
      this.put({ kind: 'bed', x: 0, y: 6, w: 1, h: 2, blocking: true, variant: 2 });
      this.put({ kind: 'books', x: 1, y: 7, w: 1, h: 1, blocking: true, variant: 2 });
      // Serre vitrée : chaudron bouillonnant, table de boutures et plantes luxuriantes.
      this.put({ kind: 'cauldron', x: 8, y: 3, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'table', x: 9, y: 5, w: 1, h: 1, blocking: true, variant: 2 });
      this.put({ kind: 'plant', x: 10, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'plant', x: 10, y: 4, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 10, y: 6, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'plant', x: 7, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
      this.spot('books', { x: 1, y: 1, face: [1.5, 0.5] }, { x: 2, y: 1, face: [2.5, 0.5] });
      this.spot('hearth', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] }, { x: 8, y: 4, face: [8.5, 3.5] });
      this.spot('desk', { x: 1, y: 3, face: [0.5, 3.5] }, { x: 1, y: 4, face: [0.5, 4.5] });
      this.spot('coffee', { x: 6, y: 1, face: [6.5, 0.5] }, { x: 7, y: 1, face: [7.5, 0.5] }, { x: 8, y: 5, face: [9.5, 5.5] });
    } else if (arch === 3) {
      // 3 : Tour d'alchimiste — salle octogonale (4 coins coupés), ardoise arcanique étoilée & planétaire !
      this.carveRect(0, 0, 1, 1);
      this.carveRect(8, 0, 9, 1);
      this.carveRect(0, 8, 1, 9);
      this.carveRect(8, 8, 9, 9);
      this.setExit(5, 9);
      this.setFloor(0, 0, 9, 9, Ground.Floor, 6);
      this.setRug(3, 3, 6, 6, 3);
      this.buildWalls([3, 6], [3, 6]);
      this.wallAt('x', 2, 0, 3); this.wallAt('x', 4, 0, 2); this.wallAt('x', 7, 0, 3);
      this.wallAt('y', 0, 2, 6); this.wallAt('y', 0, 4, 1); this.wallAt('y', 0, 5, 6);
      this.put({ kind: 'shelf', x: 2, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'hearth', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'barback', x: 6, y: 0, w: 2, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'books', x: 0, y: 2, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'desk', x: 0, y: 4, w: 1, h: 2, blocking: true, variant: 3 });
      this.put({ kind: 'bed', x: 0, y: 6, w: 1, h: 2, blocking: true, variant: 3 });
      this.put({ kind: 'orrery', x: 8, y: 3, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'cauldron', x: 7, y: 5, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'table', x: 8, y: 6, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'brazier', x: 2, y: 8, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'brazier', x: 7, y: 8, w: 1, h: 1, blocking: true, variant: 1 });
      this.spot('books', { x: 2, y: 1, face: [2.5, 0.5] }, { x: 3, y: 1, face: [3.5, 0.5] });
      this.spot('hearth', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] }, { x: 7, y: 3, face: [8.5, 3.5] });
      this.spot('desk', { x: 1, y: 4, face: [0.5, 4.5] }, { x: 1, y: 5, face: [0.5, 5.5] });
      this.spot('coffee', { x: 6, y: 1, face: [6.5, 0.5] }, { x: 7, y: 1, face: [7.5, 0.5] }, { x: 6, y: 5, face: [7.5, 5.5] });
    } else if (arch === 4) {
      // 4 : Boulangerie en L avec fournil carrelé bleu-blanc, vrai four à pain et comptoir de boutique !
      this.carveRect(7, 0, 10, 1);
      this.carveRect(0, 7, 1, 8);
      this.setExit(5, 8);
      this.tint.fill(0);
      this.setFloor(0, 0, 5, 3, Ground.Floor, 7);
      this.setRug(7, 4, 9, 6, 4);
      this.buildWalls([3, 6], [2, 5]);
      this.wallAt('x', 0, 0, 3); this.wallAt('x', 3, 0, 6); this.wallAt('x', 9, 2, 1);
      this.wallAt('y', 0, 1, 2); this.wallAt('y', 0, 5, 6);
      this.put({ kind: 'furnace', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'counter', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'barrel', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barrel', x: 0, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'desk', x: 0, y: 3, w: 1, h: 2, blocking: true, variant: 4 });
      this.put({ kind: 'bed', x: 0, y: 5, w: 1, h: 2, blocking: true, variant: 4 });
      // Comptoir de boutique à miches dorées & tabourets de dégustation !
      this.put({ kind: 'barcounter', x: 6, y: 3, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'barcounter', x: 6, y: 4, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barcounter', x: 6, y: 5, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'stool', x: 7, y: 3, w: 1, h: 1, blocking: true, variant: 2 });
      this.put({ kind: 'stool', x: 7, y: 5, w: 1, h: 1, blocking: true, variant: 2 });
      this.put({ kind: 'shelf', x: 8, y: 2, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'table', x: 9, y: 5, w: 1, h: 1, blocking: true, variant: 4 });
      this.put({ kind: 'chair', x: 10, y: 5, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'chest', x: 10, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
      this.spot('hearth', { x: 1, y: 1, face: [1.5, 0.5] }, { x: 2, y: 1, face: [2.5, 0.5] });
      this.spot('coffee', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] }, { x: 5, y: 4, face: [6.5, 4.5] });
      this.spot('desk', { x: 1, y: 3, face: [0.5, 3.5] }, { x: 1, y: 4, face: [0.5, 4.5] });
      this.spot('books', { x: 8, y: 3, face: [8.5, 2.5] }, { x: 9, y: 3, face: [9.5, 2.5] });
    } else if (arch === 5) {
      // 5 : Chalet forestier large en rondins, âtre dallé de pierre et alcôve banquet !
      this.carveRect(0, 6, 2, 7);
      this.setExit(6, 7);
      this.tint.fill(3);
      this.setFloor(3, 0, 6, 2, Ground.Plaza, 0);
      this.setRug(5, 3, 8, 5, 4);
      this.buildWalls([2, 8], [2]);
      this.wallAt('x', 0, 0, 4); this.wallAt('x', 4, 0, 4); this.wallAt('x', 10, 0, 3);
      this.wallAt('y', 0, 1, 4); this.wallAt('y', 0, 4, 3);
      this.put({ kind: 'rack', x: 0, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'shelf', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'hearth', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'counter', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'barrel', x: 9, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barrel', x: 10, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'desk', x: 0, y: 2, w: 1, h: 2, blocking: true, variant: 5 });
      this.put({ kind: 'bed', x: 0, y: 4, w: 1, h: 2, blocking: true, variant: 5 });
      this.put({ kind: 'chair', x: 4, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'longtable', x: 8, y: 3, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'stool', x: 8, y: 4, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'stool', x: 9, y: 4, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 3, y: 6, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 10, y: 6, w: 1, h: 1, blocking: true, variant: 1 });
      this.spot('books', { x: 1, y: 1, face: [1.5, 0.5] }, { x: 2, y: 1, face: [2.5, 0.5] });
      this.spot('hearth', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] }, { x: 5, y: 2 });
      this.spot('desk', { x: 1, y: 2, face: [0.5, 2.5] }, { x: 1, y: 3, face: [0.5, 3.5] });
      this.spot('coffee', { x: 7, y: 1, face: [7.5, 0.5] }, { x: 8, y: 1, face: [8.5, 0.5] }, { x: 7, y: 3, face: [8.5, 3.5] });
    } else if (arch === 6) {
      // 6 : Maison bourgeoise en U avec grand foyer d'entrée en marbre et salon de réception.
      this.carveRect(0, 7, 2, 8);
      this.carveRect(8, 7, 10, 8);
      this.carveRect(9, 0, 10, 1);
      this.setExit(5, 8);
      this.tint.fill(0);
      this.setFloor(3, 6, 7, 8, Ground.Floor, 4);
      this.setRug(3, 2, 7, 4, 0);
      this.buildWalls([3, 6], [2, 5]);
      this.wallAt('x', 0, 0, 3); this.wallAt('x', 4, 0, 2); this.wallAt('x', 8, 0, 3);
      this.wallAt('y', 0, 1, 5); this.wallAt('y', 0, 5, 2);
      this.addDivider('x', 3, 6, 9);
      this.addDivider('x', 7, 6, 9);
      this.put({ kind: 'hearth', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'shelf', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'counter', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'books', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'desk', x: 0, y: 3, w: 1, h: 2, blocking: true, variant: 6 });
      this.put({ kind: 'bed', x: 0, y: 5, w: 1, h: 2, blocking: true, variant: 6 });
      this.put({ kind: 'chair', x: 3, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'longtable', x: 8, y: 3, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chair', x: 8, y: 4, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 9, y: 5, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'plant', x: 3, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 7, y: 7, w: 1, h: 1, blocking: true, variant: 1 });
      this.spot('hearth', { x: 1, y: 1, face: [1.5, 0.5] }, { x: 2, y: 1, face: [2.5, 0.5] }, { x: 4, y: 3 });
      this.spot('books', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] });
      this.spot('desk', { x: 1, y: 3, face: [0.5, 3.5] }, { x: 1, y: 4, face: [0.5, 4.5] });
      this.spot('coffee', { x: 7, y: 1, face: [7.5, 0.5] }, { x: 8, y: 1, face: [8.5, 0.5] }, { x: 7, y: 3, face: [8.5, 3.5] });
    } else {
      // 7 : Maison de pierre du gardien — bastide fortifiée en T avec couloir de garde !
      this.carveRect(0, 6, 2, 9);
      this.carveRect(7, 6, 9, 9);
      this.setExit(5, 9);
      this.tint.fill(0);
      this.setRug(4, 1, 5, 8, 0);
      this.buildWalls([3, 6], [2]);
      this.wallAt('x', 0, 0, 3); this.wallAt('x', 5, 0, 4); this.wallAt('x', 9, 0, 3);
      this.wallAt('y', 0, 1, 4); this.wallAt('y', 0, 4, 3);
      this.addDivider('x', 3, 6, 9);
      this.addDivider('x', 6, 6, 9);
      this.put({ kind: 'rack', x: 0, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'shelf', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'hearth', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'counter', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'rack', x: 9, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'desk', x: 0, y: 2, w: 1, h: 2, blocking: true, variant: 7 });
      this.put({ kind: 'bed', x: 0, y: 4, w: 1, h: 2, blocking: true, variant: 7 });
      this.put({ kind: 'maptable', x: 8, y: 3, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barrel', x: 7, y: 5, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 9, y: 5, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'brazier', x: 3, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 6, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
      this.spot('books', { x: 1, y: 1, face: [1.5, 0.5] }, { x: 2, y: 1, face: [2.5, 0.5] });
      this.spot('hearth', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] }, { x: 5, y: 3 });
      this.spot('desk', { x: 1, y: 2, face: [0.5, 2.5] }, { x: 1, y: 3, face: [0.5, 3.5] });
      this.spot('coffee', { x: 7, y: 1, face: [7.5, 0.5] }, { x: 8, y: 1, face: [8.5, 0.5] }, { x: 7, y: 3, face: [8.5, 3.5] });
    }

    this.spot('leave', { x: this.exit[0], y: this.exit[1] });
  }
}

/** Une ressource posée dans un bâtiment : son poste, et la case d'où l'on s'en sert. */
export interface Station {
  ref: string;
  obj: WorldObject;
  spot: Spot;
}

/**
 * Grande salle multi-ailes d'une ressource de l'organisation, un poste par ressource :
 * - Forge : fonderie en L + aile armurerie + vestibule
 * - Bibliothèque : scriptorium + observatoire arcanique en double aile reliée par un passage
 * - Mairie : salle cruciforme en marbre + aile archives + chambre forte blindée
 * - Entrepôt : halle en T + bureau d'intendant + quai pavé
 * - Espace de travail : taverne de guilde avec long bar en L + salle de stratégie
 */
export class HallMap extends Room {
  static readonly COLS = 5;
  readonly stations: Station[] = [];

  constructor(house: House, items: Array<{ id: string; name: string; variant?: number }>) {
    const rows = Math.max(1, Math.ceil(items.length / HallMap.COLS));
    const kind = house.kind as HallKind;
    const mainH = Math.max(7, 2 * rows + 3);
    const dims: Record<HallKind, [number, number]> = {
      forge: [14, mainH + 2],
      library: [16, mainH + 2],
      townhall: [17, mainH + 2],
      warehouse: [14, mainH + 2],
      workspace: [15, mainH + 4],
    };
    const [w, h] = dims[kind];
    super(house, w, h, HALLS[kind].floor);

    let stX0 = 1;
    let stY0 = 2;

    if (kind === 'townhall') {
      // Mairie cruciforme : nef centrale en marbre, aile archives à l'ouest, chambre forte blindée à l'est, portique au sud !
      this.outside = '#1b1114';
      this.carveRect(0, 0, 2, 0);
      this.carveRect(0, mainH - 1, 2, h - 1);
      this.carveRect(14, 0, 16, 0);
      this.carveRect(14, mainH - 1, 16, h - 1);
      this.carveRect(3, mainH, 5, h - 1);
      this.carveRect(11, mainH, 13, h - 1);
      this.setExit(8, h - 1);

      this.tint.fill(4);
      this.setFloor(0, 1, 2, mainH - 2, Ground.Floor, 0);
      this.setRug(1, 2, 2, 4, 2);
      this.setFloor(14, 1, 16, mainH - 2, Ground.Plaza, 5);
      this.setRug(7, 1, 9, h - 2, 0);

      this.buildWalls([5, 11], [2, 4]);
      this.wallAt('x', 4, 0, 2); this.wallAt('x', 6, 0, 3); this.wallAt('x', 8, 0, 7);
      this.wallAt('x', 10, 0, 3); this.wallAt('x', 12, 0, 2);
      this.wallAt('x', 1, 1, 5); this.wallAt('x', 15, 1, 3);
      this.wallAt('y', 0, 3, 2);
      this.addDivider('y', 3, 1, 9);
      this.addDivider('y', 3, mainH - 2, 9);
      this.addDivider('y', 14, 1, 9);
      this.addDivider('y', 14, mainH - 2, 9);

      // Nef centrale.
      this.put({ kind: 'shelf', x: 3, y: 0, w: 2, h: 1, blocking: true, variant: 31 });
      this.put({ kind: 'plant', x: 5, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'dais', x: 7, y: 0, w: 3, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 11, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'shelf', x: 12, y: 0, w: 2, h: 1, blocking: true, variant: 32 });
      // Aile ouest : conseil & archives.
      this.put({ kind: 'shelf', x: 0, y: 1, w: 2, h: 1, blocking: true, variant: 30 });
      this.put({ kind: 'plant', x: 2, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'maptable', x: 0, y: 3, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chair', x: 0, y: 5, w: 1, h: 1, blocking: true, variant: 0 });
      // Aile est : chambre forte & trésorerie blindée !
      this.put({ kind: 'vault', x: 14, y: 1, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 16, y: 3, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'chest', x: 16, y: 4, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 14, y: 5, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'table', x: 15, y: 5, w: 1, h: 1, blocking: true, variant: 0 });
      // Portique d'entrée.
      this.put({ kind: 'brazier', x: 6, y: mainH, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 10, y: mainH, w: 1, h: 1, blocking: true, variant: 0 });
      stX0 = 4;
    } else if (kind === 'warehouse') {
      // Entrepôt en T : grande halle, bureau d'intendant carrelé au nord-est et quai de chargement pavé au sud !
      this.outside = '#181410';
      this.carveRect(11, 4, 13, mainH - 1);
      this.carveRect(0, mainH, 3, h - 1);
      this.carveRect(8, mainH, 13, h - 1);
      this.setExit(5, h - 1);

      this.tint.fill(1);
      this.setFloor(11, 0, 13, 3, Ground.Floor, 5);
      this.setFloor(4, mainH, 7, h - 1, Ground.Plaza, 0);
      this.setRug(4, 1, 6, mainH - 1, 4);

      this.buildWalls([12], [2]);
      this.wallAt('x', 1, 0, 3); this.wallAt('x', 4, 0, 5); this.wallAt('x', 6, 0, 5); this.wallAt('x', 9, 0, 3);
      this.wallAt('y', 0, 1, 3); this.wallAt('y', 0, 3, 5); this.wallAt('y', 0, 5, 3);
      this.addDivider('y', 11, 0, 9);
      this.addDivider('y', 11, 3, 9);

      this.put({ kind: 'crates', x: 0, y: 0, w: 1, h: 1, blocking: true, variant: 2 });
      this.put({ kind: 'barrel', x: 1, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 3, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'counter', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 7, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barrel', x: 9, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'crates', x: 10, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barrel', x: 0, y: 3, w: 1, h: 1, blocking: true, variant: 1 });
      // Bureau d'intendant au nord-est.
      this.put({ kind: 'shelf', x: 11, y: 0, w: 2, h: 1, blocking: true, variant: 50 });
      this.put({ kind: 'chair', x: 13, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barcounter', x: 11, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barcounter', x: 12, y: 2, w: 1, h: 1, blocking: true, variant: 2 });
      this.put({ kind: 'chest', x: 13, y: 3, w: 1, h: 1, blocking: true, variant: 1 });
      // Quai de chargement au sud.
      this.put({ kind: 'brazier', x: 0, y: mainH - 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 10, y: mainH - 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barrel', x: 7, y: mainH, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'crates', x: 7, y: mainH + 1, w: 1, h: 1, blocking: true, variant: 0 });
    } else if (kind === 'workspace') {
      // Espace de travail / Taverne de guilde : long bar en L, arrière-bar garni, tabourets, foyer et aile stratégie !
      this.outside = '#1b140f';
      this.carveRect(11, 0, 14, 0);
      this.carveRect(0, mainH + 2, 4, h - 1);
      this.carveRect(9, mainH + 2, 14, h - 1);
      this.setExit(6, h - 1);

      this.tint.fill(0);
      this.setFloor(11, 1, 14, mainH + 1, Ground.Floor, 5);
      this.setRug(1, 5, 4, mainH, 2);
      this.setRug(6, 5, 9, mainH, 0);

      this.buildWalls([5, 9], [2, 5]);
      this.wallAt('x', 0, 0, 3); this.wallAt('x', 6, 0, 4); this.wallAt('x', 10, 0, 3);
      this.wallAt('x', 12, 1, 5); this.wallAt('x', 14, 1, 3);
      this.wallAt('y', 0, 1, 4); this.wallAt('y', 0, 4, 5); this.wallAt('y', 0, 6, 3);
      this.addDivider('y', 11, 2, 9);
      this.addDivider('y', 11, mainH, 9);

      // Arrière-bar & grand comptoir en L avec tabourets alignés !
      this.put({ kind: 'barback', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barback', x: 3, y: 0, w: 2, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'hearth', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'rack', x: 10, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barcounter', x: 1, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barcounter', x: 2, y: 2, w: 1, h: 1, blocking: true, variant: 2 });
      this.put({ kind: 'barcounter', x: 3, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barcounter', x: 4, y: 2, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'barcounter', x: 5, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barcounter', x: 5, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      for (const sx of [1, 2, 3, 4]) this.put({ kind: 'stool', x: sx, y: 3, w: 1, h: 1, blocking: true, variant: 0 });
      // Aile stratégie & tables de taverne à l'est.
      this.put({ kind: 'shelf', x: 12, y: 1, w: 2, h: 1, blocking: true, variant: 50 });
      this.put({ kind: 'barrel', x: 14, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'maptable', x: 12, y: 3, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chair', x: 12, y: 4, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'chair', x: 13, y: 4, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'longtable', x: 12, y: 6, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'stool', x: 12, y: 7, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'stool', x: 13, y: 7, w: 1, h: 1, blocking: true, variant: 1 });
      // Vestibule.
      this.put({ kind: 'chest', x: 0, y: mainH + 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 5, y: mainH + 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 8, y: mainH + 2, w: 1, h: 1, blocking: true, variant: 0 });
      stY0 = 5;
    } else if (kind === 'forge') {
      // Grande Forge en L : fonderie en basalte, aile armurerie en chêne sombre à l'est, vestibule au sud !
      this.outside = '#181110';
      this.carveRect(11, 0, 13, 1);
      this.carveRect(0, mainH, 3, h - 1);
      this.carveRect(8, mainH, 13, h - 1);
      this.setExit(5, h - 1);

      this.tint.fill(5);
      this.setFloor(11, 2, 13, mainH - 1, Ground.Floor, 1);

      this.buildWalls([], []);
      this.wallAt('x', 1, 0, 3); this.wallAt('x', 5, 0, 4); this.wallAt('x', 9, 0, 3);
      this.wallAt('x', 12, 2, 4);
      this.wallAt('y', 0, 1, 4); this.wallAt('y', 0, 2, 3); this.wallAt('y', 0, 4, 4); this.wallAt('y', 0, 5, 3);
      this.addDivider('y', 11, 2, 9);
      this.addDivider('y', 11, mainH - 1, 9);

      // Fonderie principale.
      this.put({ kind: 'rack', x: 0, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barrel', x: 1, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'furnace', x: 2, y: 0, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'anvil', x: 5, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'furnace', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'rack', x: 10, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barrel', x: 0, y: 3, w: 1, h: 1, blocking: true, variant: 1 });
      // Aile armurerie à l'est.
      this.put({ kind: 'rack', x: 11, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 13, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barrel', x: 13, y: 4, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'anvil', x: 12, y: 5, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 13, y: mainH - 1, w: 1, h: 1, blocking: true, variant: 0 });
      // Vestibule.
      this.put({ kind: 'brazier', x: 4, y: mainH, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 7, y: mainH, w: 1, h: 1, blocking: true, variant: 0 });
    } else {
      // Bibliothèque à double aile : grand scriptorium (accueil, vitrines, rayonnages) + passage vers l'observatoire arcanique !
      this.outside = '#101524';
      this.carveRect(11, 0, 11, 1);
      this.carveRect(11, 6, 11, mainH - 1);
      this.carveRect(0, mainH, 2, h - 1);
      this.carveRect(7, mainH, 15, h - 1);
      this.setExit(5, h - 1);

      this.tint.fill(1);
      this.setRug(4, 1, 6, mainH - 1, 1);
      this.setFloor(12, 0, 15, mainH - 1, Ground.Floor, 6);
      this.setFloor(12, 0, 15, 1, Ground.Plaza, 0);
      this.setRug(13, 3, 14, 4, 3);

      this.buildWalls([2, 8, 13, 15], [2, 5]);
      this.wallAt('x', 0, 0, 3); this.wallAt('x', 5, 0, 1); this.wallAt('x', 10, 0, 3);
      this.wallAt('x', 12, 0, 3);
      this.wallAt('y', 0, 1, 3); this.wallAt('y', 0, 4, 5);
      this.addDivider('y', 11, 2, 9);
      this.addDivider('y', 11, 5, 9);

      // Aile ouest : grand scriptorium, vitrine centrale et comptoir d'accueil !
      this.put({ kind: 'shelf', x: 0, y: 0, w: 2, h: 1, blocking: true, variant: 20 });
      this.put({ kind: 'shelf', x: 2, y: 0, w: 2, h: 1, blocking: true, variant: 22 });
      this.put({ kind: 'longtable', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'shelf', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: 26 });
      this.put({ kind: 'shelf', x: 9, y: 0, w: 2, h: 1, blocking: true, variant: 28 });
      this.put({ kind: 'books', x: 0, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barcounter', x: 0, y: mainH - 1, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barcounter', x: 1, y: mainH - 1, w: 1, h: 1, blocking: true, variant: 2 });
      this.put({ kind: 'books', x: 10, y: 2, w: 1, h: 1, blocking: true, variant: 3 });
      // Aile est : observatoire arcanique, cheminée de pierre & vitrine de reliques !
      this.put({ kind: 'plant', x: 12, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'hearth', x: 13, y: 0, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'orrery', x: 13, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'books', x: 15, y: 2, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'chair', x: 12, y: 4, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'longtable', x: 13, y: 5, w: 2, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'brazier', x: 15, y: mainH - 1, w: 1, h: 1, blocking: true, variant: 1 });
      // Vestibule.
      this.put({ kind: 'brazier', x: 3, y: mainH, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'brazier', x: 6, y: mainH, w: 1, h: 1, blocking: true, variant: 1 });
    }

    items.forEach((it, i) => {
      const x = stX0 + (i % HallMap.COLS) * 2, y = stY0 + Math.floor(i / HallMap.COLS) * 2;
      const obj = this.put({ kind: HALLS[kind].station, x, y, w: 1, h: 1, blocking: true, variant: it.variant ?? 0, ref: it.id, label: it.name });
      this.stations.push({ ref: it.id, obj, spot: { x, y: y + 1, face: [x + 0.5, y + 0.5] } });
    });
    this.spot('leave', { x: this.exit[0], y: this.exit[1] });
  }

  get kind() {
    return this.house.kind as HallKind;
  }

  station(ref: string) {
    return this.stations.find((s) => s.ref === ref);
  }
}
