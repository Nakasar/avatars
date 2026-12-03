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
  /** Intérieurs : parquet, tapis, paillasson de sortie. */
  Floor,
  Rug,
  Mat,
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
  | 'visit' | 'work';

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

export class VillageMap extends TileMap {
  readonly houses: House[] = [];
  /** Bâtiments des ressources de l'organisation : forge, bibliothèque, mairie, entrepôt, espace de travail. */
  readonly halls: House[] = [];
  /** La maison de l'utilisateur, où il apparaît, et sa boîte aux lettres (sa boîte de réception). */
  home!: House;
  mailbox!: WorldObject;

  constructor(seed = 7) {
    super(60, 60, Ground.Grass);
    this.build(seed);
  }

  private build(seed: number) {
    const R = rng(seed);
    const C = 30;

    // Teinte de l'herbe : grandes plaques douces.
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

    // Maisons : porte sur la face avant gauche (rangée nord) ou avant droite (sud-ouest).
    const north: Array<[number, number]> = [[9, 23], [15, 22], [21, 23], [35, 23], [41, 22], [47, 23]];
    const southWest: Array<[number, number]> = [[20, 34], [21, 41]];
    let v = 0;
    for (const [hx, hy] of north) {
      const door: [number, number] = [hx + 1, hy + 3];
      this.addHouse(hx, hy, 'y', door, v++);
      for (let y = door[1]; y < C - 1 && this.g(door[0], y) === Ground.Grass; y++) this.setG(door[0], y, Ground.Path);
    }
    for (const [hx, hy] of southWest) {
      const door: [number, number] = [hx + 3, hy + 1];
      this.addHouse(hx, hy, 'x', door, v++);
      for (let x = door[0]; x < C - 1 && this.g(x, door[1]) === Ground.Grass; x++) this.setG(x, door[1], Ground.Path);
    }

    // Forge et bibliothèque, au nord de la place, de part et d'autre de la route.
    this.addHouse(25, 14, 'x', [28, 15], 0, 'forge');
    this.setG(28, 15, Ground.Path);
    this.addHouse(31, 13, 'y', [32, 16], 1, 'library');
    this.setG(32, 16, Ground.Path);
    this.setG(31, 16, Ground.Path);
    // La mairie, entre la forge et la place ; l'espace de travail, à l'est de la place.
    this.addHouse(25, 19, 'x', [28, 20], 2, 'townhall');
    this.setG(28, 20, Ground.Path);
    this.addHouse(36, 31, 'x', [39, 32], 3, 'workspace');
    for (let y = 32; y >= 31; y--) this.setG(39, y, Ground.Path);
    // Au sud : l'entrepôt, et en face la maison de l'utilisateur avec sa boîte aux lettres.
    this.addHouse(25, 38, 'x', [28, 39], 4, 'warehouse');
    this.setG(28, 39, Ground.Path);
    this.addHouse(32, 38, 'y', [33, 41], 5, 'home');
    for (let x = 33; x >= 31; x--) this.setG(x, 41, Ground.Path);
    this.mailbox = this.put({ kind: 'mailbox', x: 34, y: 41, w: 1, h: 1, blocking: true, variant: 0 });
    this.spawn = [33.5, 41.5];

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

    // Verger au nord-est.
    for (let y = 8; y <= 16; y += 2)
      for (let x = 34; x <= 46; x += 3) {
        const ox = x + (y % 4 === 0 ? 1 : 0);
        this.put({ kind: 'apple', x: ox, y, w: 1, h: 1, blocking: true, variant: Math.floor(R() * 3) });
        this.spot('orchard', { x: ox, y: y + 1, face: [ox + 0.5, y + 0.5] });
      }

    // Bancs et panneau.
    this.put({ kind: 'bench', x: 37, y: 37, w: 1, h: 1, blocking: true, variant: 0 });
    this.put({ kind: 'bench', x: 47, y: 38, w: 1, h: 1, blocking: true, variant: 0 });
    this.put({ kind: 'sign', x: 31, y: 36, w: 1, h: 1, blocking: true, variant: 0 });
    for (let y = 35; y < 52; y++)
      for (let x = 35; x < 52; x++) {
        if (this.g(x, y) !== Ground.Sand || this.occupied.has(this.idx(x, y))) continue;
        const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => this.g(x + dx, y + dy) === Ground.Water);
        if (nb) this.spot('pond', { x, y, face: [x + 0.5 + nb[0], y + 0.5 + nb[1]] });
      }

    // Lampadaires aux abords de la place et le long des routes.
    for (const [x, y] of [[24, 27], [27, 24], [35, 32], [32, 35], [18, 28], [41, 31], [28, 18], [31, 41], [10, 31], [49, 28]] as const)
      if (this.g(x, y) === Ground.Grass && this.free(x, y)) this.put({ kind: 'lamp', x, y, w: 1, h: 1, blocking: true, variant: 0 });

    // Forêt sur les bords, puis arbres, buissons et rochers épars.
    for (let y = 0; y < this.h; y++)
      for (let x = 0; x < this.w; x++) {
        if (this.g(x, y) !== Ground.Grass || !this.free(x, y)) continue;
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

  private addHouse(x: number, y: number, door: 'x' | 'y', doorTile: [number, number], variant: number, kind: House['kind'] = 'house') {
    const h = this.put({ kind, x, y, w: 3, h: 3, blocking: true, variant, door }) as House;
    h.doorTile = doorTile;
    if (kind === 'house') this.houses.push(h);
    else if (kind === 'home') this.home = h;
    else this.halls.push(h);
    // Garde dégagée la case devant la porte.
    this.occupied.add(this.idx(...doorTile));
  }
}

/**
 * Une pièce vue en coupe (murs du fond seulement, comme une maison de poupée). On y entre par la
 * porte du bâtiment ; le paillasson, au milieu du bord avant, ramène dehors.
 */
export class Room extends TileMap {
  /** Paillasson : on y apparaît en entrant, on sort en y revenant. */
  readonly exit: [number, number];
  private wallsX: WorldObject[] = [];
  private wallsY: WorldObject[] = [];

  /** Sur le paillasson (trois cases devant la sortie). */
  isExit(x: number, y: number) {
    return y === this.exit[1] && Math.abs(x - this.exit[0]) <= 1;
  }

  constructor(readonly house: House, w: number, h: number, base = Ground.Floor, windows: number[] = [2, 6]) {
    super(w, h, base);
    this.outside = '#18120e';
    this.outdoor = false;
    this.wallTone = house.kind in HALLS ? HALLS[house.kind as HallKind].tone : house.kind === 'home' ? 13 : house.variant % 8;
    this.exit = [Math.floor(w / 2), h - 1];
    this.spawn = [this.exit[0] + 0.5, this.exit[1] + 0.3];
    for (let x = this.exit[0] - 1; x <= this.exit[0] + 1; x++) this.setG(x, this.exit[1], Ground.Mat);
    this.tint.fill(house.variant % 4);
    // Murs du fond : le long de x (fond droit) et de y (fond gauche).
    for (let x = 0; x < w; x++) {
      const o: WorldObject = { kind: 'wall', x, y: -0.25, w: 1, h: 0.25, blocking: false, variant: windows.includes(x) ? 1 : 0, side: 'x' };
      this.objects.push(o);
      this.wallsX.push(o);
    }
    for (let y = 0; y < h; y++) {
      const o: WorldObject = { kind: 'wall', x: -0.25, y, w: 0.25, h: 1, blocking: false, variant: y === 2 ? 1 : 0, side: 'y' };
      this.objects.push(o);
      this.wallsY.push(o);
    }
  }

  /** Change le décor d'un pan de mur le long de l'axe x (fond droit). */
  protected wallX(x: number, variant: number) {
    if (this.wallsX[x]) this.wallsX[x].variant = variant;
  }

  /** Change le décor d'un pan de mur le long de l'axe y (fond gauche). */
  protected wallY(y: number, variant: number) {
    if (this.wallsY[y]) this.wallsY[y].variant = variant;
  }

  /** Pose un tapis tissé coloré sur une zone [x0..x1] × [y0..y1]. */
  protected setRug(x0: number, y0: number, x1: number, y1: number, tint: number) {
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) {
        if (!this.inside(x, y) || this.g(x, y) === Ground.Mat) continue;
        this.setG(x, y, Ground.Rug);
        this.tint[this.idx(x, y)] = tint;
      }
  }
}

/**
 * Intérieur d'une maison : la maison du joueur (sanctuaire spacieux) ou l'un des 8 archétypes
 * assortis aux façades extérieures des maisons des agents.
 */
export class InteriorMap extends Room {
  constructor(house: House) {
    if (house.kind === 'home') {
      super(house, 10, 9, Ground.Floor, [2, 7]);
      this.buildHome();
      return;
    }
    const arch = house.variant % 8;
    const isStone = arch === 7;
    super(house, 9, 8, isStone ? Ground.Plaza : Ground.Floor, isStone ? [3] : [2, 6]);
    this.buildAgent(arch);
  }

  /** Maison du joueur : manoir-cottage chaleureux (10 × 9) avec tapis émeraude & or, carte et foyer. */
  private buildHome() {
    this.outside = '#141918';
    this.tint.fill(2);
    this.setRug(3, 3, 6, 5, 2); // Grand tapis émeraude & or au centre
    // Décor mural : fenêtres cintrées, carte du royaume, herbes, appliques et tapisserie.
    this.wallX(0, 3);
    this.wallX(4, 2);
    this.wallX(5, 5);
    this.wallX(9, 3);
    this.wallY(1, 6);
    this.wallY(3, 1);
    this.wallY(6, 2);
    // Mur du fond : grande cheminée centrale, bibliothèque, buffet et pile de grimoires.
    this.put({ kind: 'shelf', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: 5 });
    this.put({ kind: 'hearth', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: 5 });
    this.put({ kind: 'counter', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: 5 });
    this.put({ kind: 'plant', x: 9, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
    // Côté gauche : bureau d'érudit, lit du héros vert émeraude et coffre personnel.
    this.put({ kind: 'books', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 2 });
    this.put({ kind: 'desk', x: 0, y: 3, w: 1, h: 2, blocking: true, variant: 2 });
    this.put({ kind: 'bed', x: 0, y: 6, w: 1, h: 2, blocking: true, variant: 2 });
    this.put({ kind: 'chest', x: 0, y: 8, w: 1, h: 1, blocking: true, variant: 0 });
    // Coin feu & table de cartes sur la droite.
    this.put({ kind: 'chair', x: 3, y: 2, w: 1, h: 1, blocking: true, variant: 2 });
    this.put({ kind: 'table', x: 8, y: 3, w: 1, h: 1, blocking: true, variant: 2 });
    this.put({ kind: 'chair', x: 7, y: 4, w: 1, h: 1, blocking: true, variant: 2 });
    this.put({ kind: 'maptable', x: 8, y: 6, w: 2, h: 1, blocking: true, variant: 0 });
    this.put({ kind: 'plant', x: 2, y: 8, w: 1, h: 1, blocking: true, variant: 1 });
    this.put({ kind: 'brazier', x: 9, y: 8, w: 1, h: 1, blocking: true, variant: 0 });
    this.spot('desk', { x: 1, y: 3, face: [0.5, 3.5] }, { x: 1, y: 4, face: [0.5, 4.5] });
    this.spot('books', { x: 1, y: 1, face: [1.5, 0.5] }, { x: 2, y: 1, face: [2.5, 0.5] });
    this.spot('hearth', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] }, { x: 4, y: 3 }, { x: 5, y: 4 });
    this.spot('coffee', { x: 7, y: 1, face: [7.5, 0.5] }, { x: 8, y: 1, face: [8.5, 0.5] }, { x: 7, y: 3, face: [8.5, 3.5] });
    this.spot('leave', { x: this.exit[0], y: this.exit[1] });
  }

  /** 8 intérieurs d'agents assortis à leurs maisons extérieures (chaumière, herboriste, alchimiste…). */
  private buildAgent(arch: number) {
    const v = this.house.variant;
    const rugTint = [4, 1, 2, 3, 4, 4, 0, 0][arch];
    this.outside = ['#1c1510', '#16171f', '#141a14', '#1a1320', '#1e1510', '#1a140f', '#1d1314', '#161619'][arch];
    this.tint.fill(arch === 7 ? 1 : arch % 4);

    // Tapis varié en forme et couleur selon l'archétype.
    if (arch === 3 || arch === 6) this.setRug(3, 2, 5, 5, rugTint);
    else if (arch === 1 || arch === 7) this.setRug(2, 3, 6, 4, rugTint);
    else this.setRug(3, 3, 5, 5, rugTint);

    // Décors muraux personnalisés par métier.
    this.wallX(0, 3); // applique murale
    this.wallX(8, 3);
    this.wallY(5, arch === 2 || arch === 3 ? 6 : arch === 5 || arch === 7 ? 4 : arch === 1 || arch === 6 ? 5 : 2);
    if (arch === 0) { this.wallX(4, 6); this.wallY(1, 2); }
    else if (arch === 1) { this.wallX(4, 5); this.wallY(4, 2); }
    else if (arch === 2) { this.wallX(3, 6); this.wallX(5, 6); this.wallY(1, 6); }
    else if (arch === 3) { this.wallX(4, 2); this.wallY(2, 1); this.wallY(4, 6); }
    else if (arch === 4) { this.wallX(3, 6); this.wallY(1, 2); }
    else if (arch === 5) { this.wallX(4, 4); this.wallY(1, 4); }
    else if (arch === 6) { this.wallX(4, 2); this.wallY(1, 5); }
    else { this.wallX(5, 4); this.wallX(7, 4); this.wallY(2, 3); }

    // Mobilier de base (avec agencement varié entre archétypes pairs/impairs).
    const flipped = arch === 1 || arch === 4 || arch === 6;
    if (flipped) {
      this.put({ kind: 'hearth', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'shelf', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'counter', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.spot('hearth', { x: 1, y: 1, face: [1.5, 0.5] }, { x: 2, y: 1, face: [2.5, 0.5] }, { x: 3, y: 3 });
      this.spot('books', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] });
    } else {
      this.put({ kind: 'shelf', x: 1, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'hearth', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.put({ kind: 'counter', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: v });
      this.spot('books', { x: 1, y: 1, face: [1.5, 0.5] }, { x: 2, y: 1, face: [2.5, 0.5] });
      this.spot('hearth', { x: 4, y: 1, face: [4.5, 0.5] }, { x: 5, y: 1, face: [5.5, 0.5] }, { x: 4, y: 3 }, { x: 5, y: 4 });
    }
    this.put({ kind: 'desk', x: 0, y: 3, w: 1, h: 2, blocking: true, variant: arch });
    this.put({ kind: 'bed', x: 0, y: 6, w: 1, h: 2, blocking: true, variant: arch });
    this.put({ kind: 'table', x: 7, y: 4, w: 1, h: 1, blocking: true, variant: arch });
    this.spot('desk', { x: 1, y: 3, face: [0.5, 3.5] }, { x: 1, y: 4, face: [0.5, 4.5] });
    this.spot('coffee', { x: 7, y: 1, face: [7.5, 0.5] }, { x: 8, y: 1, face: [8.5, 0.5] }, { x: 7, y: 3, face: [7.5, 4.5] }, { x: 6, y: 4, face: [7.5, 4.5] });

    // Pièces maîtresses uniques selon l'archétype !
    if (arch === 0) {
      this.put({ kind: 'chair', x: 6, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barrel', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 8, y: 6, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 8, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
    } else if (arch === 1) {
      this.put({ kind: 'books', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'chair', x: 3, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'chair', x: 8, y: 5, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'plant', x: 8, y: 7, w: 1, h: 1, blocking: true, variant: 1 });
    } else if (arch === 2) {
      this.put({ kind: 'cauldron', x: 6, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 8, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'plant', x: 8, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'books', x: 1, y: 7, w: 1, h: 1, blocking: true, variant: 2 });
    } else if (arch === 3) {
      this.put({ kind: 'orrery', x: 8, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'cauldron', x: 6, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'brazier', x: 8, y: 7, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'books', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 3 });
    } else if (arch === 4) {
      this.put({ kind: 'barrel', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barrel', x: 8, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chair', x: 8, y: 5, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'chest', x: 8, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
    } else if (arch === 5) {
      this.put({ kind: 'rack', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barrel', x: 8, y: 6, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chair', x: 6, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 8, y: 7, w: 1, h: 1, blocking: true, variant: 1 });
    } else if (arch === 6) {
      this.put({ kind: 'books', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chair', x: 3, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 8, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'plant', x: 8, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
    } else {
      this.put({ kind: 'rack', x: 0, y: 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 8, y: 7, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 8, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barrel', x: 8, y: 5, w: 1, h: 1, blocking: true, variant: 0 });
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
 * Grande salle d'une ressource de l'organisation, un poste par ressource : la forge (un établi
 * par outil), la bibliothèque (un pupitre par base), la mairie (un panneau par automatisation),
 * l'entrepôt (une pile de caisses par projet) et l'espace de travail (un tableau par projet).
 * Elle s'agrandit avec leur nombre.
 */
export class HallMap extends Room {
  static readonly COLS = 5;
  readonly stations: Station[] = [];

  constructor(house: House, items: Array<{ id: string; name: string; variant?: number }>) {
    const rows = Math.max(1, Math.ceil(items.length / HallMap.COLS));
    const kind = house.kind as HallKind;
    const forge = kind === 'forge';
    super(house, 11, Math.max(7, 2 * rows + 3), HALLS[kind].floor, forge || kind === 'warehouse' ? [] : [2, 8]);

    if (kind === 'townhall') {
      // Salle du conseil : damier noble, grand tapis cramoisi, estrade du maire, horloge murale et bannières.
      this.outside = '#1c1215';
      this.tint.fill(4);
      this.setRug(4, 1, 6, this.h - 2, 0);
      this.wallX(1, 2); this.wallX(3, 3); this.wallX(5, 7); this.wallX(7, 3); this.wallX(9, 2);
      this.wallY(1, 2); this.wallY(2, 1); this.wallY(4, 3); this.wallY(5, 2);
      this.put({ kind: 'shelf', x: 0, y: 0, w: 2, h: 1, blocking: true, variant: 31 });
      this.put({ kind: 'plant', x: 2, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'dais', x: 4, y: 0, w: 3, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 8, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'shelf', x: 9, y: 0, w: 2, h: 1, blocking: true, variant: 32 });
      this.put({ kind: 'chair', x: 0, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chair', x: 10, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 0, y: this.h - 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 10, y: this.h - 1, w: 1, h: 1, blocking: true, variant: 0 });
    } else if (kind === 'warehouse') {
      // Halle aux réserves : parquet sombre, allée centrale, comptoir de l'intendant, coffres, tonneaux et caisses.
      this.outside = '#181410';
      this.tint.fill(1);
      this.setRug(4, 1, 6, this.h - 2, 4);
      this.wallX(1, 3); this.wallX(4, 5); this.wallX(6, 5); this.wallX(9, 3);
      this.wallY(1, 3); this.wallY(3, 5); this.wallY(5, 3);
      this.put({ kind: 'crates', x: 0, y: 0, w: 1, h: 1, blocking: true, variant: 2 });
      this.put({ kind: 'barrel', x: 1, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 3, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'counter', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 7, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barrel', x: 9, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'crates', x: 10, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barrel', x: 0, y: 3, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'chest', x: 10, y: 3, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 0, y: this.h - 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 10, y: this.h - 1, w: 1, h: 1, blocking: true, variant: 0 });
    } else if (kind === 'workspace') {
      // Salle de guilde : grande table de cartes au centre, râtelier, buffet de taverne et tapis ocre.
      this.outside = '#1b1510';
      this.tint.fill(0);
      this.setRug(2, 1, 8, this.h - 2, 4);
      this.wallX(0, 3); this.wallX(4, 5); this.wallX(5, 4); this.wallX(6, 5); this.wallX(10, 3);
      this.wallY(1, 4); this.wallY(2, 1); this.wallY(4, 5); this.wallY(5, 3);
      this.put({ kind: 'counter', x: 0, y: 0, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'rack', x: 2, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'maptable', x: 4, y: 0, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'shelf', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: 50 });
      this.put({ kind: 'plant', x: 10, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'chair', x: 0, y: 2, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'table', x: 10, y: 2, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'chest', x: 0, y: this.h - 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'plant', x: 10, y: this.h - 1, w: 1, h: 1, blocking: true, variant: 0 });
    } else if (forge) {
      // Antre du forgeron : dalles de basalte sombres, 2 hauts-fourneaux, enclume, râteliers et braseros !
      this.outside = '#181110';
      this.tint.fill(5);
      this.wallX(1, 3); this.wallX(5, 4); this.wallX(9, 3);
      this.wallY(1, 4); this.wallY(2, 3); this.wallY(4, 4); this.wallY(5, 3);
      this.put({ kind: 'rack', x: 0, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'barrel', x: 1, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'furnace', x: 2, y: 0, w: 2, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'anvil', x: 5, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'furnace', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'rack', x: 10, y: 0, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'barrel', x: 0, y: 3, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'chest', x: 10, y: 3, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'brazier', x: 0, y: this.h - 1, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'brazier', x: 10, y: this.h - 1, w: 1, h: 1, blocking: true, variant: 0 });
    } else {
      // Grand Scriptorium & Observatoire : tapis saphir & or, vitrail d'abside derrière le planétaire et braseros arcaniques !
      this.outside = '#101524';
      this.tint.fill(1);
      this.setRug(4, 1, 6, this.h - 2, 1);
      this.wallX(0, 3); this.wallX(5, 1); this.wallX(10, 3);
      this.wallY(1, 3); this.wallY(2, 1); this.wallY(4, 5); this.wallY(5, 1);
      this.put({ kind: 'shelf', x: 0, y: 0, w: 2, h: 1, blocking: true, variant: 20 });
      this.put({ kind: 'shelf', x: 2, y: 0, w: 2, h: 1, blocking: true, variant: 22 });
      this.put({ kind: 'orrery', x: 5, y: 0, w: 1, h: 1, blocking: true, variant: 0 });
      this.put({ kind: 'shelf', x: 7, y: 0, w: 2, h: 1, blocking: true, variant: 26 });
      this.put({ kind: 'shelf', x: 9, y: 0, w: 2, h: 1, blocking: true, variant: 28 });
      this.put({ kind: 'books', x: 0, y: 2, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'chair', x: 0, y: 4, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'books', x: 10, y: 2, w: 1, h: 1, blocking: true, variant: 3 });
      this.put({ kind: 'chair', x: 10, y: 4, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'brazier', x: 0, y: this.h - 1, w: 1, h: 1, blocking: true, variant: 1 });
      this.put({ kind: 'brazier', x: 10, y: this.h - 1, w: 1, h: 1, blocking: true, variant: 1 });
    }

    items.forEach((it, i) => {
      const x = 1 + (i % HallMap.COLS) * 2, y = 2 + Math.floor(i / HallMap.COLS) * 2;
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
