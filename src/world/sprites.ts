import { buildingSprite } from './buildings';
import {
  anvil,
  barback,
  barcounter,
  barrel,
  bed,
  board,
  books,
  brazier,
  cauldron,
  chair,
  chest,
  counter,
  crates,
  dais,
  desk,
  floorSlabColors,
  furnace,
  hearth,
  interiorWall,
  kanban,
  lectern,
  longtable,
  maptable,
  orrery,
  plant,
  rack,
  shelf,
  stool,
  table,
  vault,
  workbench,
} from './interiors';
import { Ground, TH, TW, type TileMap, type WorldObject } from './map';
import { canvas, disc, ellipse, fillPoly, hash, line, mirror, mixHex, outline, px, rng, shade, tone, type Ctx, type Pt } from './pixel';

/**
 * Tous les visuels du village, dessinés par programme : tuiles, décor, bâtiments médiévaux-fantastiques,
 * intérieurs et personnages. Aucun fichier image externe : tout est généré au pixel près au chargement.
 */

export interface Sprite {
  img: HTMLCanvasElement;
  /** Pixel du sprite qui coïncide avec le coin haut de l'emprise au sol (`project(o.x, o.y)`). */
  ax: number;
  ay: number;
  /** Variante de nuit (fenêtres et lanternes éclairées), si différente. */
  night?: HTMLCanvasElement;
}

const OUTLINE = '#241714';
const OAK_DARK = '#4d2f1c';
const OAK_MID = '#70472a';
const IRON = '#353842';
const GOLD = '#dfb04b';
const GOLD_HI = '#fce08a';

// ------------------------------------------------------------------ Tuiles du sol

/** Parcourt les pixels d'un losange 32 × 16. */
function diamond(fn: (x: number, y: number) => void) {
  for (let r = 0; r < TH; r++) {
    const w = r < TH / 2 ? 2 * (r + 1) : 2 * (TH - r);
    for (let x = TW / 2 - w; x < TW / 2 + w; x++) fn(x, r);
  }
}

const FLOORS = ['#9e6e42', '#8d5f37', '#ae7d4e', '#94663d'];
const GRASS = ['#5f9946', '#69a34e', '#568f40'];
/** 5 palettes de tapis médiévaux tissés (0 cramoisi, 1 saphir, 2 émeraude, 3 améthyste, 4 ocre-guilde). */
const RUGS: Array<[string, string, string, string]> = [
  ['#963238', '#641e24', '#b34247', GOLD],
  ['#2b4d82', '#1c3259', '#3c68ad', GOLD],
  ['#27736a', '#184d47', '#38968b', GOLD],
  ['#683878', '#42204f', '#874c9c', '#cfd6e6'],
  ['#b56e2c', '#7a4518', '#d48d44', '#8f2e34'],
];

function groundTile(g: Ground, tint: number, seed: number) {
  const [c, ctx] = canvas(TW, TH);
  const R = rng(seed);
  const rugPal = RUGS[tint % RUGS.length];
  const base =
    g === Ground.Floor ? (tint === 4 ? '#cfc4b0' : FLOORS[tint % FLOORS.length]) :
    g === Ground.Rug ? rugPal[0] :
    g === Ground.Mat ? '#7e5a38' :
    g === Ground.Grass ? GRASS[tint] :
    g === Ground.Path ? '#c19a63' :
    g === Ground.Plaza ? (tint === 5 ? '#58534f' : '#a9a091') :
    g === Ground.Sand ? '#dcc48b' :
    g === Ground.Soil ? '#7a4f2f' : '#2d76b8';
  diamond((x, y) => px(ctx, x, y, base));

  if (g === Ground.Grass) {
    diamond((x, y) => {
      const r = R();
      if (r < 0.055) px(ctx, x, y, tone(base, -0.15));
      else if (r < 0.095) px(ctx, x, y, tone(base, 0.13));
      else if (r < 0.105 && y > 1) {
        px(ctx, x, y, tone(base, -0.2));
        px(ctx, x, y - 1, tone(base, 0.16));
      }
    });
  } else if (g === Ground.Path) {
    diamond((x, y) => {
      const r = R();
      const rut = (x - 2 * y + 64) % 16;
      if (rut === 4 || rut === 11) {
        if (R() < 0.35) px(ctx, x, y, tone(base, -0.11));
      }
      if (r < 0.05) px(ctx, x, y, tone(base, -0.19));
      else if (r < 0.085) px(ctx, x, y, tone(base, 0.16));
      else if (r < 0.098 && x > 3 && x < TW - 4 && y > 2 && y < TH - 3) {
        px(ctx, x, y, '#d9cdb3');
        px(ctx, x + 1, y + 1, '#8c6e46');
      }
    });
  } else if (g === Ground.Sand) {
    diamond((x, y) => {
      const r = R();
      if (r < 0.06) px(ctx, x, y, tone(base, -0.14));
      else if (r < 0.11) px(ctx, x, y, tone(base, 0.16));
    });
  } else if (g === Ground.Plaza) {
    // Pavés médiévaux (ou dalles de basalte sombres pour l'intérieur de la forge, tint === 5).
    const forgeStone = tint === 5;
    diamond((x, y) => {
      const u = (x + 2 * y) % 8;
      const lane = Math.floor((x + 2 * y) / 8);
      const v = (x - 2 * y + 64 + (lane % 2) * 4) % 8;
      const cell = hash(`${lane},${Math.floor((x - 2 * y + 64 + (lane % 2) * 4) / 8)},${seed}`) % 5;
      if (u === 0 || v === 0) {
        px(ctx, x, y, forgeStone ? '#332e2b' : R() < 0.08 ? '#617a48' : '#7a7266');
      } else {
        const stone = forgeStone
          ? ['#5f5955', '#524d4a', '#68625d', '#4c4745', '#5a5551'][cell]
          : ['#b3aa99', '#a69d8d', '#beb6a5', '#9d9586', '#b8ad99'][cell];
        if (u === 1 || v === 1) px(ctx, x, y, tone(stone, 0.14));
        else if (u === 7 || v === 7) px(ctx, x, y, tone(stone, -0.14));
        else px(ctx, x, y, stone);
      }
    });
  } else if (g === Ground.Floor && tint === 4) {
    // Dallage noble en damier marbre & ardoise (mairie, vestibules bourgeois).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 16);
      const b = Math.floor((x - 2 * y + 64) / 16);
      const u = (x + 2 * y) % 16, v = (x - 2 * y + 64) % 16;
      const dark = (a + b) % 2 === 0;
      const col = dark ? '#7e766b' : '#ded4bf';
      if (u === 0 || v === 0) px(ctx, x, y, '#595248');
      else if (u === 1 || v === 1) px(ctx, x, y, tone(col, 0.12));
      else px(ctx, x, y, R() < 0.05 ? tone(col, -0.07) : col);
    });
  } else if (g === Ground.Floor && tint === 5) {
    // Carrelage chaud en terre cuite & pierre crème (office, cuisine, salle de stratégie).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 8);
      const b = Math.floor((x - 2 * y + 64) / 8);
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const col = (a + b) % 2 === 0 ? '#c99768' : '#b88254';
      if (u === 0 || v === 0) px(ctx, x, y, '#7d5434');
      else if (u === 1 || v === 1) px(ctx, x, y, tone(col, 0.12));
      else px(ctx, x, y, R() < 0.05 ? tone(col, -0.08) : col);
    });
  } else if (g === Ground.Floor && tint === 6) {
    // Ardoise arcanique bleu nuit incrustée de filets dorés (observatoire, tour d'alchimiste).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 16);
      const b = Math.floor((x - 2 * y + 64) / 16);
      const u = (x + 2 * y) % 16, v = (x - 2 * y + 64) % 16;
      const col = (a + b) % 2 === 0 ? '#434b6b' : '#3a415e';
      if (u === 0 || v === 0) px(ctx, x, y, '#262b40');
      else if (u === 8 && v === 8) px(ctx, x, y, '#d9b55c');
      else if (u === 1 || v === 1) px(ctx, x, y, tone(col, 0.14));
      else px(ctx, x, y, R() < 0.04 ? '#56608a' : col);
    });
  } else if (g === Ground.Floor && tint === 7) {
    // Carrelage de cuisine bleu faïence & crème en damier (maison du joueur, boulangerie).
    diamond((x, y) => {
      const a = Math.floor((x + 2 * y) / 8);
      const b = Math.floor((x - 2 * y + 64) / 8);
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const col = (a + b) % 2 === 0 ? '#d8e4f0' : '#8fb3d6';
      if (u === 0 || v === 0) px(ctx, x, y, '#6a87a6');
      else if (u === 1 || v === 1) px(ctx, x, y, tone(col, 0.1));
      else px(ctx, x, y, col);
    });
  } else if (g === Ground.Floor && tint === 8) {
    // Dalles moussues de serre / véranda ensoleillée (herboriste).
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      if (u === 0 || v === 0) px(ctx, x, y, R() < 0.45 ? '#558742' : '#706a5c');
      else {
        const col = (x + y) % 3 === 0 ? '#bab29e' : '#aca490';
        px(ctx, x, y, u === 1 || v === 1 ? tone(col, 0.12) : col);
      }
    });
  } else if (g === Ground.Floor) {
    // Parquet ancien en chêne avec joints décalés et chevilles.
    diamond((x, y) => {
      const u = (x - 2 * y + 64) % 8, lane = Math.floor((x - 2 * y + 64) / 8);
      const plankCol = lane % 2 === 0 ? base : tone(base, -0.05);
      if (u === 0) px(ctx, x, y, tone(plankCol, -0.28));
      else if ((x + 2 * y + lane * 11) % 24 === 0) px(ctx, x, y, tone(plankCol, -0.22));
      else if (u === 1) px(ctx, x, y, tone(plankCol, 0.11));
      else if (R() < 0.04) px(ctx, x, y, tone(plankCol, -0.09));
      else px(ctx, x, y, plankCol);
    });
  } else if (g === Ground.Rug) {
    // Tapis médiéval tissé coloré selon la teinte de la tuile.
    const [, border, accent, trim] = rugPal;
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      const edge = Math.min(y, TH - 1 - y);
      if (edge < 1) px(ctx, x, y, border);
      else if (u === 0 || v === 0) px(ctx, x, y, trim);
      else if ((u === 4 && v === 4) || (u === 3 && v === 4)) px(ctx, x, y, tone(trim, 0.3));
      else if ((u + v) % 4 === 0) px(ctx, x, y, accent);
    });
  } else if (g === Ground.Mat) {
    // Paillasson tissé médiéval à bordure dorée.
    diamond((x, y) => {
      const edge = Math.min(y, TH - 1 - y);
      if (edge < 1) px(ctx, x, y, '#4f331c');
      else if (edge === 1) px(ctx, x, y, GOLD);
      else if ((x + 2 * y) % 4 < 2) px(ctx, x, y, '#a67f4d');
      else if ((x - 2 * y + 64) % 6 === 0) px(ctx, x, y, '#664628');
    });
  } else if (g === Ground.Soil) {
    diamond((x, y) => {
      const s = (x - 2 * y + 64) % 6;
      if (s < 2) px(ctx, x, y, '#5e3a20');
      else if (s === 2) px(ctx, x, y, '#8f603c');
      else if (R() < 0.06) px(ctx, x, y, '#9b6c46');
    });
  }
  return c;
}

/** Fleurs sauvages, touffes d'herbe et petits champignons (dans le cache du sol). */
function drawDecor(ctx: Ctx, cx: number, cy: number, kind: number, R: () => number) {
  if (kind === 5) {
    const d = '#3c7530', m = '#4e8f3b', hi = '#78b853';
    px(ctx, cx - 2, cy, d); px(ctx, cx - 1, cy - 1, m); px(ctx, cx, cy - 2, hi);
    px(ctx, cx + 1, cy - 1, m); px(ctx, cx + 2, cy, d); px(ctx, cx, cy, d);
    return;
  }
  if (kind === 4 && R() < 0.35) {
    px(ctx, cx, cy, '#ede3cc', 1, 2);
    px(ctx, cx - 1, cy - 1, '#c93838', 3, 1);
    px(ctx, cx, cy - 2, '#e34f4f', 1, 1);
    px(ctx, cx - 1, cy - 1, '#fff5dc', 1, 1);
    return;
  }
  const colors = ['#f7f3e6', '#f5ce48', '#e65b78', '#a37ee6'];
  for (let i = 0; i < 3; i++) {
    const x = cx + Math.round((R() - 0.5) * 12), y = cy + Math.round((R() - 0.5) * 5);
    px(ctx, x, y + 1, '#366f2b');
    px(ctx, x + 1, y + 1, '#488836');
    px(ctx, x, y, colors[kind - 1]);
    px(ctx, x - 1, y, colors[kind - 1]);
    px(ctx, x, y - 1, tone(colors[kind - 1], 0.32));
  }
}

/**
 * Sol complet du village ou d'une pièce dans un seul canevas (dessiné une fois). En intérieur,
 * gère les plans non rectangulaires (`Ground.Void`) et ajoute une tranche 3D le long de chaque
 * bord avant exposé (effet diorama).
 */
export function bakeGround(map: TileMap) {
  const width = (map.w + map.h) * (TW / 2);
  const height = (map.w + map.h) * (TH / 2) + (map.outdoor ? 4 : 12);
  const [c, ctx] = canvas(width, height);
  const ox = map.h * (TW / 2);
  const cache = new Map<string, HTMLCanvasElement>();
  const R = rng(99);
  const [slabL, slabR] = map.outdoor ? ['', ''] : floorSlabColors(wallTone);
  const thick = 6;
  const isFloor = (x: number, y: number) => map.inside(x, y) && map.ground[map.idx(x, y)] !== Ground.Void;

  for (let y = 0; y < map.h; y++)
    for (let x = 0; x < map.w; x++) {
      const i = map.idx(x, y);
      const g = map.ground[i];
      if (g === Ground.Void) continue;
      const variant = hash(`${x},${y}`) % 4;
      const key = `${g}:${map.tint[i]}:${variant}`;
      let t = cache.get(key);
      if (!t) cache.set(key, (t = groundTile(g, map.tint[i], hash(key))));
      const sx = ox + ((x - y) * TW) / 2 - TW / 2, sy = ((x + y) * TH) / 2;
      ctx.drawImage(t, sx, sy);
      if (map.decor[i]) drawDecor(ctx, sx + TW / 2, sy + TH / 2, map.decor[i], R);
      if ((g === Ground.Path || g === Ground.Sand || g === Ground.Plaza) && map.outdoor && R() < 0.6) {
        if (map.g(x, y - 1) === Ground.Grass) for (let k = 0; k < 3; k++) px(ctx, sx + 18 + k * 4, sy + 1 + k * 2, GRASS[map.tint[i]]);
        if (map.g(x - 1, y) === Ground.Grass) for (let k = 0; k < 3; k++) px(ctx, sx + 13 - k * 4, sy + 1 + k * 2, GRASS[map.tint[i]]);
      }
      if (!map.outdoor) {
        // Tranche 3D du plancher sur chaque bord avant qui donne sur le vide (épouse les formes en L/T/croix).
        const pL: Pt = [sx, sy + TH / 2];
        const pB: Pt = [sx + TW / 2, sy + TH];
        const pR: Pt = [sx + TW, sy + TH / 2];
        if (!isFloor(x, y + 1)) {
          fillPoly(ctx, [pL, pB, [pB[0], pB[1] + thick], [pL[0], pL[1] + thick]], slabL);
          line(ctx, pL[0], pL[1], pB[0], pB[1], tone(slabL, 0.25));
          line(ctx, pL[0], pL[1] + thick, pB[0], pB[1] + thick, '#100a08');
        }
        if (!isFloor(x + 1, y)) {
          fillPoly(ctx, [pB, pR, [pR[0], pR[1] + thick], [pB[0], pB[1] + thick]], slabR);
          line(ctx, pB[0], pB[1], pR[0], pR[1], tone(slabR, 0.2));
          line(ctx, pB[0], pB[1] + thick, pR[0], pR[1] + thick, '#100a08');
        }
      }
    }
  return { img: c, ox };
}

/** Tuile d'eau animée : teinte profonde, berge ombrée, reflets scintillants et nénuphars occasionnels. */
export function drawWater(ctx: Ctx, sx: number, sy: number, x: number, y: number, t: number, map: TileMap) {
  const landN = map.g(x, y - 1) !== Ground.Water, landW = map.g(x - 1, y) !== Ground.Water;
  const deep = !landN && !landW && map.g(x + 1, y) === Ground.Water && map.g(x, y + 1) === Ground.Water;
  diamond((u, v) => {
    let c = deep ? '#276da8' : '#327fc0';
    if ((landN && u >= 16 && v <= (u - 16) / 2 + 2) || (landW && u < 16 && v <= (15 - u) / 2 + 2)) c = '#1d5285';
    else if ((landN && u >= 16 && v <= (u - 16) / 2 + 3) || (landW && u < 16 && v <= (15 - u) / 2 + 3)) c = '#5ea5db';
    px(ctx, sx + u, sy + v, c);
  });
  const h = hash(`${x}:${y}`);
  const k = Math.floor(t * 2 + (h % 7));
  const R = rng(hash(`${x},${y},${k % 6}`));
  for (let i = 0; i < 2; i++) {
    const u = 8 + Math.floor(R() * 16), v = 4 + Math.floor(R() * 8);
    px(ctx, sx + u, sy + v, i === 0 ? '#93d1f7' : '#6cb4e8', 3, 1);
  }
  if (h % 13 === 0 && !landN && !landW) {
    const lx = sx + 14 + (h % 5), ly = sy + 7 + (h % 3);
    ellipse(ctx, lx, ly, 3, 1, '#3f8a42');
    px(ctx, lx - 1, ly, '#67b553', 2, 1);
    if (h % 26 === 0) px(ctx, lx, ly - 1, '#f7b5d0', 2, 1);
  }
}

// ------------------------------------------------------------------ Objets du décor

const sprites = new Map<string, Sprite>();
let wallTone = 0;

/** Teinte des murs de l'intérieur affiché (chaque maison ou salle a son ambiance). */
export function setWallTone(v: number) {
  wallTone = v;
}

export function objectSprite(o: WorldObject, map: TileMap): Sprite {
  let key = `${o.kind}:${o.variant}:${o.door ?? ''}:${o.side ?? ''}`;
  if (o.kind === 'wall') key += `:${wallTone}`;
  if (o.kind === 'fence') {
    const m = (map.isFence(o.x + 1, o.y) ? 1 : 0) | (map.isFence(o.x - 1, o.y) ? 2 : 0) | (map.isFence(o.x, o.y + 1) ? 4 : 0) | (map.isFence(o.x, o.y - 1) ? 8 : 0);
    key += `:${m}`;
    if (!sprites.has(key)) sprites.set(key, fence(m));
    return sprites.get(key)!;
  }
  let s = sprites.get(key);
  if (s) return s;
  switch (o.kind) {
    case 'tree': s = tree(o.variant, false); break;
    case 'apple': s = tree(o.variant, true); break;
    case 'pine': s = pine(o.variant); break;
    case 'bush': s = bush(o.variant); break;
    case 'rock': s = rock(o.variant); break;
    case 'house': s = buildingSprite('house', o.variant, o.door ?? 'y'); break;
    case 'forge': s = buildingSprite('forge', o.variant, o.door ?? 'x'); break;
    case 'library': s = buildingSprite('library', o.variant, o.door ?? 'y'); break;
    case 'townhall': s = buildingSprite('townhall', o.variant, o.door ?? 'x'); break;
    case 'warehouse': s = buildingSprite('warehouse', o.variant, o.door ?? 'x'); break;
    case 'workspace': s = buildingSprite('workspace', o.variant, o.door ?? 'x'); break;
    case 'home': s = buildingSprite('home', o.variant, o.door ?? 'y'); break;
    case 'mailbox': s = mailbox(o.variant); break;
    case 'well': s = well(); break;
    case 'stall': s = stall(o.variant); break;
    case 'lamp': s = lamp(); break;
    case 'crop': s = crop(o.variant); break;
    case 'bench': s = bench(); break;
    case 'sign': s = sign(); break;
    // Intérieurs et postes de ressources
    case 'wall': s = interiorWall(o.side ?? 'x', o.variant, wallTone); break;
    case 'shelf': s = shelf(o.variant); break;
    case 'hearth': s = hearth(); break;
    case 'counter': s = counter(); break;
    case 'desk': s = desk(o.variant); break;
    case 'bed': s = bed(o.variant); break;
    case 'table': s = table(o.variant); break;
    case 'plant': s = plant(o.variant); break;
    case 'furnace': s = furnace(o.variant); break;
    case 'anvil': s = anvil(); break;
    case 'rack': s = rack(o.variant); break;
    case 'orrery': s = orrery(); break;
    case 'maptable': s = maptable(); break;
    case 'dais': s = dais(); break;
    case 'barrel': s = barrel(o.variant); break;
    case 'chest': s = chest(o.variant); break;
    case 'chair': s = chair(o.variant); break;
    case 'brazier': s = brazier(o.variant); break;
    case 'cauldron': s = cauldron(o.variant); break;
    case 'books': s = books(o.variant); break;
    case 'barback': s = barback(o.variant); break;
    case 'vault': s = vault(); break;
    case 'stool': s = stool(o.variant); break;
    case 'longtable': s = longtable(o.variant); break;
    case 'barcounter': s = barcounter(o.variant); break;
    case 'board': s = board(o.variant); break;
    case 'crates': s = crates(o.variant); break;
    case 'kanban': s = kanban(o.variant); break;
    case 'workbench': s = workbench(o.variant); break;
    case 'lectern': s = lectern(o.variant); break;
  }
  sprites.set(key, s!);
  return s!;
}

function shadowAt(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.globalAlpha = 0.24;
  ellipse(ctx, cx, cy, rx, ry, '#192214');
  ctx.globalAlpha = 1;
}

/** Chêne médiéval noueux (ou pommier du verger) avec feuillage en strates nuancées. */
function tree(variant: number, apples: boolean): Sprite {
  const W = 44, H = apples ? 48 : 58;
  const [c, ctx] = canvas(W, H);
  const cx = 22, base = H - 6;
  const R = rng(variant * 31 + (apples ? 7 : 1));
  shadowAt(ctx, cx + 1, base, apples ? 11 : 14, 5);

  // Tronc noueux avec racines apparentes et écorce texturée.
  const th = apples ? 11 : 16;
  fillPoly(ctx, [[cx - 3, base - th], [cx + 3, base - th], [cx + 4, base - 2], [cx + 6, base + 1], [cx + 2, base], [cx, base + 1], [cx - 2, base], [cx - 6, base + 1], [cx - 4, base - 2]], '#734729');
  fillPoly(ctx, [[cx + 1, base - th], [cx + 3, base - th], [cx + 5, base], [cx + 1, base]], '#52311b');
  line(ctx, cx - 2, base - th + 1, cx - 3, base - 1, '#94623d');
  // Petite touche de mousse au pied.
  px(ctx, cx - 4, base - 1, '#4c7e38', 2, 1);

  const greens = [
    ['#23522b', '#337538', '#529c43', '#82c456'],
    ['#244f30', '#3d823b', '#62ab48', '#96cf62'],
    ['#2b5732', '#3d7d45', '#5da355', '#8cc96c'],
  ][variant % 3];
  const top = apples ? base - 26 : base - 33;
  const r = apples ? 10 : 13;
  const blobs: Array<[number, number, number]> = [
    [0, 0, r],
    [-r + 3, 5, r - 4],
    [r - 3, 5, r - 4],
    [-4, -r + 5, r - 5],
    [4, -r + 6, r - 5],
    [-6, 7, r - 5],
    [6, 7, r - 5],
  ];
  // 4 plans de profondeur du feuillage (ombre → base → lumière → touches dorées).
  for (const [dx, dy, rr] of blobs) disc(ctx, cx + dx + 1, top + dy + 3, rr, greens[0]);
  for (const [dx, dy, rr] of blobs) disc(ctx, cx + dx, top + dy + 1, rr - 1, greens[1]);
  for (const [dx, dy, rr] of blobs.slice(0, 5)) disc(ctx, cx + dx - 2, top + dy - 2, Math.max(2, rr - 3), greens[2]);
  for (const [dx, dy, rr] of blobs.slice(0, 4)) disc(ctx, cx + dx - 3, top + dy - 4, Math.max(2, rr - 6), greens[3]);

  // Touffes de feuilles en pixels pour casser l'effet "boule lisse".
  for (let i = 0; i < 36; i++) {
    const a = R() * Math.PI * 2, d = R() * (r + 1);
    const fx = cx + Math.cos(a) * d, fy = top + Math.sin(a) * d * 0.88;
    const col = fy < top - 2 && fx < cx + 2 ? greens[3] : fy > top + 3 ? greens[0] : R() < 0.5 ? greens[1] : greens[2];
    px(ctx, fx, fy, col, 2, 1);
  }
  if (apples) {
    for (let i = 0; i < 8; i++) {
      const a = R() * Math.PI * 2, d = 3 + R() * (r - 2);
      const ax = Math.round(cx + Math.cos(a) * d), ay = Math.round(top + 2 + Math.sin(a) * d * 0.8);
      px(ctx, ax, ay, i % 4 === 0 ? '#e8a838' : '#cf2e2b', 2, 2);
      px(ctx, ax, ay, i % 4 === 0 ? '#ffe07a' : '#ff6b57', 1, 1);
    }
  }
  outline(c, '#19301b');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Sapin de forêt fantastique en strates d'aiguilles profondes. */
function pine(variant: number): Sprite {
  const W = 34, H = 62;
  const [c, ctx] = canvas(W, H);
  const cx = 17, base = H - 6;
  shadowAt(ctx, cx + 1, base, 11, 4);
  px(ctx, cx - 2, base - 9, '#5e3820', 5, 9);
  px(ctx, cx - 2, base - 9, '#7a4d2e', 2, 9);

  const cols = [
    ['#183c2c', '#23593f', '#357853', '#599e6d'],
    ['#1a4230', '#296346', '#3d8559', '#64ab74'],
    ['#163834', '#21544a', '#317362', '#529980'],
  ][variant % 3];
  const tiers = [
    [base - 6, 14, 15],
    [base - 17, 12, 15],
    [base - 28, 10, 15],
    [base - 38, 7, 14],
  ];
  for (const [y, w, h] of tiers) {
    fillPoly(ctx, [[cx, y - h], [cx + w, y], [cx + w - 4, y + 2], [cx, y], [cx - w + 4, y + 2], [cx - w, y]], cols[0]);
    fillPoly(ctx, [[cx, y - h], [cx + w - 2, y - 1], [cx - w + 2, y - 1]], cols[1]);
    fillPoly(ctx, [[cx - 1, y - h + 1], [cx + 2, y - 3], [cx - w + 3, y - 2]], cols[2]);
    line(ctx, cx - 1, y - h + 1, cx - w + 4, y - 2, cols[3]);
  }
  outline(c, '#12291c');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Buisson fleuri / haie à baies. */
function bush(variant: number): Sprite {
  const [c, ctx] = canvas(28, 22);
  const cx = 14, base = 17;
  shadowAt(ctx, cx, base, 10, 4);
  const g = variant ? ['#27592d', '#3c803b', '#62ad4a'] : ['#205232', '#337544', '#569e5d'];
  disc(ctx, cx - 5, base - 5, 5, g[0]);
  disc(ctx, cx + 5, base - 5, 5, g[0]);
  disc(ctx, cx, base - 8, 6, g[0]);
  disc(ctx, cx - 4, base - 6, 4, g[1]);
  disc(ctx, cx + 3, base - 6, 4, g[1]);
  disc(ctx, cx - 1, base - 9, 5, g[1]);
  disc(ctx, cx - 2, base - 11, 3, g[2]);
  disc(ctx, cx - 6, base - 7, 2, g[2]);
  if (variant) {
    px(ctx, cx + 2, base - 9, '#f5ce48', 2, 2);
    px(ctx, cx - 5, base - 5, '#e85872', 2, 2);
    px(ctx, cx + 5, base - 4, '#f5ce48', 2, 1);
  } else {
    px(ctx, cx + 1, base - 6, '#c93848', 1, 1);
    px(ctx, cx - 3, base - 8, '#c93848', 1, 1);
  }
  outline(c, '#19301b');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Rocher moussu (avec une petite rune gravée sur la variante 1). */
function rock(variant: number): Sprite {
  const [c, ctx] = canvas(26, 20);
  const cx = 13, base = 15;
  shadowAt(ctx, cx, base, 9, 3);
  if (variant) {
    // Petite stèle / rocher runique moussu.
    fillPoly(ctx, [[cx - 6, base], [cx + 6, base], [cx + 5, base - 9], [cx + 1, base - 13], [cx - 4, base - 11], [cx - 6, base - 5]], '#78756e');
    fillPoly(ctx, [[cx - 5, base - 2], [cx + 2, base - 2], [cx + 1, base - 12], [cx - 3, base - 10]], '#98948b');
    px(ctx, cx - 3, base - 10, '#bab5aa', 3, 2);
    // Petite rune cyan discrète + mousse.
    px(ctx, cx - 1, base - 8, '#5eb8c4', 1, 4);
    px(ctx, cx - 2, base - 7, '#8be4f0', 3, 1);
    px(ctx, cx - 5, base - 2, '#4f823a', 3, 2);
  } else {
    ellipse(ctx, cx, base - 4, 8, 5, '#7a756c');
    ellipse(ctx, cx - 1, base - 5, 6, 4, '#9a9488');
    ellipse(ctx, cx - 2, base - 7, 4, 2, '#bab4a6');
    px(ctx, cx + 3, base - 3, '#52803c', 3, 2);
  }
  outline(c, '#2d2824');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Projection locale d'un point 3D d'un objet (x, y en tuiles depuis le coin haut ; z en pixels). */
function proj(ox: number, oy: number) {
  return (x: number, y: number, z = 0): Pt => [ox + ((x - y) * TW) / 2, oy + ((x + y) * TH) / 2 - z];
}

/** Puits médiéval en pierre moussue, charpente de chêne, treuil, seau et toit en tuiles. */
function well(): Sprite {
  const [c, ctx] = canvas(72, 88);
  const ax = 36, ay = 46;
  const cx = ax, cy = ay + TH;
  shadowAt(ctx, cx + 3, cy + 3, 21, 9);
  const rx = 17, ry = 8, hgt = 11;

  // Margelle cylindrique en pierres taillées.
  ellipse(ctx, cx, cy, rx, ry, '#696258');
  px(ctx, cx - rx, cy - hgt, '#857d71', rx * 2 + 1, hgt);
  px(ctx, cx + 3, cy - hgt, '#6e665c', rx - 2, hgt);
  // Assises de pierre et touffes de mousse.
  for (let row = 0; row < 3; row++) {
    const yy = cy - hgt + 3 + row * 3;
    line(ctx, cx - rx + 1, yy, cx + rx - 1, yy, '#5c554c');
    for (let i = 0; i < 6; i++) {
      const xx = cx - rx + 3 + i * 5 + (row % 2) * 2;
      if (xx < cx + rx - 2) px(ctx, xx, yy - 2, '#5c554c', 1, 2);
    }
  }
  px(ctx, cx - rx + 2, cy - 2, '#4c7e38', 4, 2);
  px(ctx, cx + rx - 7, cy - 3, '#4c7e38', 3, 2);

  // Bord supérieur de la margelle et eau scintillante.
  ellipse(ctx, cx, cy - hgt, rx, ry, '#a8a092');
  ellipse(ctx, cx, cy - hgt, rx - 3, ry - 2, '#1f4f73');
  ellipse(ctx, cx + 1, cy - hgt + 1, rx - 6, ry - 4, '#367ba8');
  px(ctx, cx - 4, cy - hgt, '#88ccf0', 4, 1);
  px(ctx, cx + 2, cy - hgt + 2, '#6eb8e0', 3, 1);

  // Poteaux de chêne avec jambes de force et treuil.
  px(ctx, cx - rx + 1, cy - hgt - 24, OAK_MID, 3, 26);
  px(ctx, cx - rx + 3, cy - hgt - 24, OAK_DARK, 1, 26);
  px(ctx, cx + rx - 4, cy - hgt - 24, OAK_DARK, 3, 26);
  // Jambes de force diagonales.
  line(ctx, cx - rx + 4, cy - hgt - 17, cx - rx + 9, cy - hgt - 22, OAK_DARK);
  line(ctx, cx + rx - 4, cy - hgt - 17, cx + rx - 9, cy - hgt - 22, OAK_DARK);
  // Axe du treuil, manivelle en fer, corde et seau suspendu.
  px(ctx, cx - rx + 3, cy - hgt - 16, OAK_DARK, rx * 2 - 6, 2);
  px(ctx, cx - 3, cy - hgt - 17, '#d4be8e', 6, 4);
  px(ctx, cx + rx - 1, cy - hgt - 16, IRON, 4, 1);
  px(ctx, cx + rx + 2, cy - hgt - 16, IRON, 1, 4);
  line(ctx, cx, cy - hgt - 14, cx, cy - hgt - 7, '#d4be8e');
  px(ctx, cx - 3, cy - hgt - 7, '#8a5932', 6, 5);
  px(ctx, cx - 3, cy - hgt - 5, IRON, 6, 1);

  // Toit en tuiles cramoisies/terracotta festonnées avec épi doré !
  const roofTop = cy - hgt - 36, roofBot = cy - hgt - 21;
  fillPoly(ctx, [[cx - rx - 5, roofBot], [cx, roofTop], [cx + rx + 5, roofBot], [cx + rx + 5, roofBot + 3], [cx, roofTop + 3], [cx - rx - 5, roofBot + 3]], '#8f3834');
  fillPoly(ctx, [[cx - rx - 4, roofBot], [cx, roofTop], [cx, roofTop + 3], [cx - rx - 4, roofBot + 3]], '#b34b42');
  for (let k = 1; k < 5; k++) {
    const yy = roofTop + k * 3;
    const hw = Math.round((k / 5) * (rx + 3));
    line(ctx, cx - hw, yy, cx - hw + 3, yy, '#d46b5e');
    line(ctx, cx + hw - 3, yy, cx + hw, yy, '#6e2824');
  }
  px(ctx, cx, roofTop - 4, GOLD_HI, 1, 4);
  px(ctx, cx - 1, roofTop - 2, GOLD, 3, 1);

  outline(c, OUTLINE);
  return { img: c, ax, ay };
}

/** Étal / pavillon de marché médiéval à auvent héraldique et marchandises thématiques. */
function stall(variant: number): Sprite {
  const ox = 24, oy = 42;
  const [c, ctx] = canvas(64, oy + 32);
  const P = proj(ox, oy);
  const palettes: Array<[string, string, string]> = [
    ['#b83834', '#f5ebd4', GOLD],      // fruits & pain
    ['#345c96', '#f5ebd4', '#7ce8ff'], // potions & fioles
    ['#437c3b', '#f5ebd4', GOLD],      // herbes & fromages
    ['#783f84', '#f5ebd4', GOLD_HI],   // soieries & parchemins
  ];
  const [c1, c2, accent] = palettes[variant % 4];
  ctx.globalAlpha = 0.24;
  fillPoly(ctx, [P(0, 1.3), P(2.3, 1.3), P(2.3, 0), P(2, 0), P(2, 1), P(0, 1)], '#192214');
  ctx.globalAlpha = 1;

  const a = 0.08, b = 1.92, y0 = 0.12, y1 = 0.88, hz = 12;
  // Comptoir en chêne avec drap de guilde devant.
  fillPoly(ctx, [P(a, y1, 0), P(b, y1, 0), P(b, y1, hz), P(a, y1, hz)], '#8c5c34');
  fillPoly(ctx, [P(b, y0, 0), P(b, y1, 0), P(b, y1, hz), P(b, y0, hz)], '#6b4425');
  fillPoly(ctx, [P(a, y0, hz), P(b, y0, hz), P(b, y1, hz), P(a, y1, hz)], '#b5804c');
  for (let z = 3; z < hz; z += 4) line(ctx, ...P(a, y1, z), ...P(b, y1, z), OAK_DARK);
  // Nappe héraldique retombant au centre du comptoir.
  fillPoly(ctx, [P(0.45, y1, 3), P(1.55, y1, 3), P(1.55, y1, hz), P(0.45, y1, hz)], c1);
  line(ctx, ...P(0.45, y1, 4), ...P(1.55, y1, 4), accent);

  // Marchandises thématiques !
  const goods = [
    ['#d93b32', '#f2b838', '#68ab42', '#d98a42'],
    ['#e04a64', '#4ec4e8', '#7cd658', '#b06ee6'],
    ['#f2d878', '#529c43', '#e0a530', '#96cf62'],
    ['#9c3848', '#3c6eb0', '#f5ebd4', '#dfb04b'],
  ][variant % 4];
  for (let i = 0; i < 7; i++) {
    const [gx, gy] = P(a + 0.18 + i * 0.25, 0.48 + (i % 2) * 0.12, hz + 2);
    if (variant % 4 === 1) {
      // Fioles d'alchimiste !
      px(ctx, gx - 1, gy - 2, goods[i % 4], 3, 3);
      px(ctx, gx, gy - 4, '#d9eef7', 1, 2);
      px(ctx, gx - 1, gy - 2, '#ffffff', 1, 1);
    } else {
      disc(ctx, gx, gy, 2, goods[i % 4]);
      px(ctx, gx - 1, gy - 1, tone(goods[i % 4], 0.3), 1, 1);
    }
  }

  // Poteaux de chêne + pointes dorées.
  for (const [x, y] of [[a, y1], [b, y1], [b, y0]] as const) {
    line(ctx, ...P(x, y, hz), ...P(x, y, 31), OAK_DARK);
    px(ctx, ...P(x, y, 32), GOLD_HI, 1, 2);
  }
  // Auvent rayé festonné.
  const A = (x: number, y: number) => P(x, y, y > 0.5 ? 28 : 34);
  for (let i = 0; i < 6; i++) {
    const x0 = a - 0.1 + (i * (b - a + 0.2)) / 6, x1 = a - 0.1 + ((i + 1) * (b - a + 0.2)) / 6;
    const col = i % 2 === 0 ? c1 : c2;
    fillPoly(ctx, [A(x0, -0.06), A(x1, -0.06), A(x1, 1.06), A(x0, 1.06)], col);
    fillPoly(ctx, [P(x0, 1.06, 28), P(x1, 1.06, 28), P((x0 + x1) / 2, 1.06, 24)], tone(col, -0.14));
  }
  // Petit fanion au sommet !
  const [fx, fy] = P(1.0, 0.0, 35);
  px(ctx, fx, fy - 5, OAK_DARK, 1, 6);
  px(ctx, fx + 1, fy - 5, c1, 5, 2);
  px(ctx, fx + 1, fy - 4, accent, 3, 1);

  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Clôture rustique médiévale en chêne avec poteaux chanfreinés. */
function fence(mask: number): Sprite {
  const [c, ctx] = canvas(TW, 32);
  const ax = TW / 2, ay = 15;
  const cx = ax, cy = ay + TH / 2;
  const rail = '#a67442', hi = '#c7965e', dark = '#6b4626';
  const dirs: Array<[number, number, number]> = [[1, 8, 4], [2, -8, -4], [4, -8, 4], [8, 8, -4]];
  for (const z of [5, 11]) for (const [bit, dx, dy] of dirs) if (mask & bit) {
    line(ctx, cx, cy - z - 1, cx + dx, cy + dy - z - 1, hi);
    line(ctx, cx, cy - z, cx + dx, cy + dy - z, rail);
    line(ctx, cx, cy - z + 1, cx + dx, cy + dy - z + 1, dark);
  }
  px(ctx, cx - 2, cy - 14, '#8c5d34', 4, 15);
  px(ctx, cx + 1, cy - 14, dark, 1, 15);
  px(ctx, cx - 2, cy - 15, hi, 3, 1);
  px(ctx, cx - 1, cy - 16, hi, 2, 1);
  outline(c, '#322014');
  return { img: c, ax, ay };
}

/** Réverbère médiéval en fer forgé sur socle de pierre, à potence courbée et lanterne suspendue. */
function lamp(): Sprite {
  const make = (night: boolean) => {
    const [c, ctx] = canvas(24, 48);
    const cx = 10, base = 44;
    shadowAt(ctx, cx + 1, base, 5, 2);
    // Socle en pierre taillée.
    px(ctx, cx - 3, base - 4, '#7d766b', 6, 4);
    px(ctx, cx - 2, base - 5, '#9e9688', 4, 2);
    // Fût en fer forgé et potence recourbée.
    px(ctx, cx - 1, base - 34, IRON, 2, 30);
    px(ctx, cx - 1, base - 34, '#565b69', 1, 28);
    px(ctx, cx, base - 36, IRON, 6, 2);
    px(ctx, cx + 5, base - 35, IRON, 2, 3);
    // Volute décorative sous la potence.
    px(ctx, cx + 1, base - 33, IRON, 2, 1);
    px(ctx, cx + 2, base - 32, IRON, 1, 2);
    // Lanterne en verre ambré suspendue !
    const lx = cx + 6, ly = base - 31;
    px(ctx, lx - 2, ly - 1, IRON, 5, 1);
    px(ctx, lx - 2, ly, night ? '#ffd45e' : '#e6b85c', 5, 5);
    px(ctx, lx - 1, ly + 1, night ? '#fff8cc' : '#ffebb0', 3, 3);
    px(ctx, lx - 2, ly + 5, IRON, 5, 1);
    px(ctx, lx - 1, ly + 6, IRON, 3, 1);
    outline(c, '#191820');
    return c;
  };
  return { img: make(false), night: make(true), ax: 10, ay: 44 - TH / 2 };
}

/** Cultures du potager : choux feuillus, gerbes de blé doré, citrouilles côtelées. */
function crop(variant: number): Sprite {
  const [c, ctx] = canvas(18, 18);
  const cx = 9, base = 14;
  if (variant === 0) {
    disc(ctx, cx, base - 3, 4, '#367534');
    disc(ctx, cx - 1, base - 4, 3, '#58a346');
    px(ctx, cx - 2, base - 5, '#8cd16b', 2, 2);
  } else if (variant === 1) {
    for (const [dx, h] of [[-4, 8], [-2, 10], [0, 9], [2, 10], [4, 8]] as const) {
      line(ctx, cx + dx, base, cx + dx, base - h + 2, '#9e8232');
      px(ctx, cx + dx, base - h, '#e8c44a', 1, 4);
      px(ctx, cx + dx, base - h, '#fff09c', 1, 1);
    }
  } else {
    ellipse(ctx, cx, base - 3, 4, 3, '#c75a22');
    ellipse(ctx, cx, base - 3, 3, 3, '#e3772e');
    px(ctx, cx - 1, base - 5, '#f7a24f', 2, 2);
    px(ctx, cx, base - 7, '#3f7d36', 1, 2);
    px(ctx, cx + 1, base - 7, '#5fa346', 2, 1);
  }
  outline(c, '#242412');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Banc rustique en chêne et fer forgé. */
function bench(): Sprite {
  const [c, ctx] = canvas(34, 24);
  const ax = 17, ay = 7;
  const P = proj(ax, ay);
  fillPoly(ctx, [P(0.12, 0.35, 7), P(0.88, 0.35, 7), P(0.88, 0.68, 7), P(0.12, 0.68, 7)], '#ab7640');
  fillPoly(ctx, [P(0.12, 0.68, 5), P(0.88, 0.68, 5), P(0.88, 0.68, 7), P(0.12, 0.68, 7)], '#734b28');
  for (const [x, y] of [[0.18, 0.64], [0.82, 0.64], [0.18, 0.35], [0.82, 0.35]] as const) line(ctx, ...P(x, y, 0), ...P(x, y, 6), IRON);
  fillPoly(ctx, [P(0.12, 0.32, 8), P(0.88, 0.32, 8), P(0.88, 0.32, 14), P(0.12, 0.32, 14)], '#946234');
  line(ctx, ...P(0.12, 0.32, 11), ...P(0.88, 0.32, 11), OAK_DARK);
  outline(c, OUTLINE);
  return { img: c, ax, ay };
}

/** Poteau indicateur médiéval à flèches de bois sculptées. */
function sign(): Sprite {
  const [c, ctx] = canvas(28, 38);
  const cx = 14, base = 34;
  shadowAt(ctx, cx, base, 6, 2);
  px(ctx, cx - 2, base - 3, '#7d766b', 5, 3);
  px(ctx, cx - 1, base - 27, OAK_MID, 3, 25);
  px(ctx, cx + 1, base - 27, OAK_DARK, 1, 25);
  // Panneau supérieur pointant à droite.
  fillPoly(ctx, [[cx - 9, base - 26], [cx + 8, base - 26], [cx + 11, base - 23], [cx + 8, base - 20], [cx - 9, base - 20]], '#b8844c');
  px(ctx, cx - 7, base - 24, OAK_DARK, 12, 1);
  px(ctx, cx - 6, base - 22, OAK_DARK, 8, 1);
  // Second panneau pointant à gauche.
  fillPoly(ctx, [[cx + 8, base - 18], [cx - 8, base - 18], [cx - 11, base - 15], [cx - 8, base - 12], [cx + 8, base - 12]], '#9e6d3c');
  px(ctx, cx - 5, base - 16, OAK_DARK, 10, 1);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Boîte aux lettres médiévale-fantastique : borne postale en chêne à petit toit d'ardoise et fanion. */
function mailbox(variant: number): Sprite {
  const [c, ctx] = canvas(26, 40);
  const cx = 13, base = 34;
  shadowAt(ctx, cx, base, 6, 2);
  px(ctx, cx - 2, base - 3, '#827b70', 5, 3);
  px(ctx, cx - 1, base - 16, OAK_MID, 3, 14);
  px(ctx, cx + 1, base - 16, OAK_DARK, 1, 14);
  // Coffret postal bleu royal cerclé d'or.
  px(ctx, cx - 6, base - 24, '#2d5791', 12, 9);
  px(ctx, cx - 6, base - 24, '#3d6eb0', 6, 9);
  px(ctx, cx - 6, base - 16, GOLD, 12, 1);
  px(ctx, cx - 4, base - 21, '#1a3661', 4, 2);
  px(ctx, cx - 1, base - 19, GOLD_HI, 2, 2);
  // Petit toit en ardoise à deux pans !
  fillPoly(ctx, [[cx - 8, base - 24], [cx, base - 30], [cx + 8, base - 24]], '#2e6f6e');
  fillPoly(ctx, [[cx - 7, base - 24], [cx, base - 29], [cx, base - 24]], '#3f918d');
  px(ctx, cx, base - 31, GOLD_HI, 1, 2);
  // Fanion cramoisi levé quand du courrier attend !
  if (variant) {
    px(ctx, cx + 6, base - 33, GOLD, 1, 11);
    px(ctx, cx + 7, base - 33, '#cf3838', 5, 4);
    px(ctx, cx + 8, base - 32, GOLD_HI, 2, 2);
  } else {
    px(ctx, cx + 6, base - 20, '#cf3838', 4, 2);
  }
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

// ------------------------------------------------------------------ Personnages

export interface Look {
  skin: string;
  hair: string;
  hairStyle: number;
  shirt: string;
  pants: string;
  shoes: string;
  hat: string;
}

const SKINS = ['#f6d2b4', '#eab894', '#c98e66', '#a0694a', '#7a4b32', '#f1c7a3'];
const HAIRS = ['#2b1d16', '#5a3a22', '#8b5a2b', '#c9a15a', '#e5d29a', '#a33b2b', '#d9d9d9', '#3b2f5e', '#2f4f6f'];
const SHIRTS = ['#b83b3b', '#3868ad', '#428f57', '#d49a35', '#7e4aa6', '#328c8c', '#cf6b2d', '#5d5d85', '#a63f6d', '#e5dcc6'];
const PANTS = ['#3b4a6b', '#5a4632', '#2f2f3a', '#6b5a3e', '#456345', '#6b3b3b'];
const HATS = ['#9e3430', '#c99332', '#344c7a', '#3c7a4e', '#6d4428', '#683b7a'];

/** Apparence stable tirée d'un identifiant (le même agent garde toujours la même tête). */
export function lookFromId(id: string): Look {
  const R = rng(hash(id));
  const pick = <T,>(a: T[]) => a[Math.floor(R() * a.length)];
  return {
    skin: pick(SKINS),
    hair: pick(HAIRS),
    hairStyle: Math.floor(R() * 5),
    shirt: pick(SHIRTS),
    pants: pick(PANTS),
    shoes: R() < 0.5 ? '#4a2c18' : '#2b2b30',
    hat: pick(HATS),
  };
}

export type Facing = 'down' | 'up' | 'left' | 'right';
export const CHAR_W = 16;
export const CHAR_H = 26;

function drawChar(ctx: Ctx, L: Look, facing: Exclude<Facing, 'right'>, frame: number) {
  const P = (x: number, y: number, c: string, w = 1, h = 1) => px(ctx, x, y + 1, c, w, h);
  const shirtD = tone(L.shirt, -0.24), skinD = shade(L.skin, -0.15), hairL = tone(L.hair, 0.22);
  if (facing === 'left') {
    // Jambes et bottes.
    const legs: Array<[number, number]> = frame === 1 ? [[4, 0], [9, 0]] : frame === 2 ? [[6, 0], [8, 0]] : [[6, 0], [8, 0]];
    legs.forEach(([x], i) => {
      P(x, 17, i ? shade(L.pants, -0.15) : L.pants, 2, 3);
      P(x - 1, 20, L.shoes, 3, 2);
    });
    // Tunique médiévale, ceinture et bras.
    P(5, 11, L.shirt, 6, 6);
    P(5, 15, '#4a2e1a', 6, 1);
    P(6, 15, GOLD, 1, 1);
    P(5, 16, shirtD, 6, 1);
    const ax = frame === 1 ? 6 : frame === 2 ? 9 : 7;
    P(ax, 11, shirtD, 2, 5);
    P(ax, 16, L.skin, 2, 1);
    // Tête de profil.
    P(7, 10, skinD, 2, 1);
    P(4, 2, L.skin, 7, 8);
    P(3, 6, L.skin, 1, 2);
    P(5, 6, '#241714', 1, 2);
    P(4, 8, skinD, 1, 1);
    hairSide(P, L, hairL);
    return;
  }
  // Face ou dos.
  const lift = (leg: 0 | 1) => (frame === 1 && leg === 0) || (frame === 2 && leg === 1) ? 1 : 0;
  for (const leg of [0, 1] as const) {
    const x = leg ? 8 : 5, up = lift(leg);
    P(x, 17 - up, leg ? shade(L.pants, -0.12) : L.pants, 3, 3);
    P(x, 20 - up, L.shoes, 3, 2);
  }
  // Tunique médiévale avec col/cape légère et ceinture à boucle dorée.
  P(4, 11, L.shirt, 8, 6);
  P(4, 15, '#4a2e1a', 8, 1);
  if (facing === 'down') {
    P(7, 11, tone(L.shirt, 0.2), 2, 2);
    P(7, 15, GOLD_HI, 2, 1);
  } else {
    P(5, 11, mixHex(L.shirt, '#2b1d16', 0.25), 6, 3);
  }
  P(4, 16, shirtD, 8, 1);
  const swing = frame === 1 ? 1 : frame === 2 ? -1 : 0;
  P(3, 11 + swing, shirtD, 1, 5);
  P(3, 16 + swing, L.skin, 1, 1);
  P(12, 11 - swing, shirtD, 1, 5);
  P(12, 16 - swing, L.skin, 1, 1);
  P(7, 10, skinD, 2, 1);
  P(4, 2, L.skin, 8, 8);
  if (facing === 'down') {
    P(6, 6, '#241714', 1, 2);
    P(9, 6, '#241714', 1, 2);
    P(5, 8, '#e89a8a', 1, 1);
    P(10, 8, '#e89a8a', 1, 1);
    P(7, 8, skinD, 2, 1);
  }
  hairFront(P, L, hairL, facing === 'up');
}

type Plot = (x: number, y: number, c: string, w?: number, h?: number) => void;

function hairFront(P: Plot, L: Look, hairL: string, back: boolean) {
  const h = L.hair;
  if (L.hairStyle === 4) {
    // Chapeau pointu de voyageur / mage médiéval avec ruban doré !
    P(2, 3, L.hat, 12, 1);
    P(4, 2, GOLD, 8, 1);
    P(5, 0, L.hat, 6, 2);
    P(6, -1, L.hat, 4, 1);
    P(7, -1, tone(L.hat, 0.2), 2, 1);
    P(4, 4, h, 1, 2);
    P(11, 4, h, 1, 2);
    if (back) P(4, 4, h, 8, 4);
    return;
  }
  P(5, 1, h, 6, 1);
  P(4, 2, h, 8, 2);
  P(4, 4, h, 1, 2);
  P(11, 4, h, 1, 2);
  P(6, 1, hairL, 3, 1);
  if (L.hairStyle === 1) {
    P(3, 3, h, 1, 8);
    P(12, 3, h, 1, 8);
    if (back) P(4, 4, h, 8, 8);
  } else if (L.hairStyle === 2) {
    P(6, -1, h, 4, 2);
    P(7, -1, hairL, 2, 1);
    if (back) P(4, 4, h, 8, 4);
  } else if (L.hairStyle === 3) {
    // Capuchon / béret à plume de barde.
    P(4, 1, L.hat, 8, 2);
    P(11, 0, '#f5ebd4', 2, 2);
    if (back) P(4, 4, h, 8, 3);
  } else {
    if (!back) P(5, 4, h, 2, 1);
    if (back) P(4, 4, h, 8, 4);
  }
}

function hairSide(P: Plot, L: Look, hairL: string) {
  const h = L.hair;
  if (L.hairStyle === 4) {
    P(2, 3, L.hat, 11, 1);
    P(4, 2, GOLD, 7, 1);
    P(5, 0, L.hat, 6, 2);
    P(7, -1, L.hat, 3, 1);
    P(8, 4, h, 3, 3);
    return;
  }
  P(5, 1, h, 5, 1);
  P(4, 2, h, 7, 2);
  P(8, 4, h, 3, 3);
  P(10, 4, h, 1, 4);
  P(6, 1, hairL, 3, 1);
  if (L.hairStyle === 1) P(8, 4, h, 3, 8);
  else if (L.hairStyle === 2) { P(10, 1, h, 2, 3); P(10, 1, hairL, 1, 1); }
  else if (L.hairStyle === 3) {
    P(4, 1, L.hat, 7, 2);
    P(9, 0, '#f5ebd4', 2, 2);
  }
}

export interface CharSheet {
  frames: Record<Facing, HTMLCanvasElement[]>;
}

const sheets = new Map<string, CharSheet>();

/** Planche d'un personnage : 4 directions × 3 images (repos, pas A, pas B). */
export function charSheet(L: Look): CharSheet {
  const key = JSON.stringify(L);
  let s = sheets.get(key);
  if (s) return s;
  const make = (f: Exclude<Facing, 'right'>, frame: number) => {
    const [c, ctx] = canvas(CHAR_W, CHAR_H);
    drawChar(ctx, L, f, frame);
    return outline(c, OUTLINE);
  };
  const down = [0, 1, 2].map((i) => make('down', i));
  const up = [0, 1, 2].map((i) => make('up', i));
  const left = [0, 1, 2].map((i) => make('left', i));
  s = { frames: { down, up, left, right: left.map(mirror) } };
  sheets.set(key, s);
  return s;
}

/** Portrait agrandi (tête et épaules) pour la boîte de dialogue. */
export function portrait(L: Look, size = 96) {
  const [c, ctx] = canvas(size, size);
  ctx.fillStyle = '#f3e3bf';
  ctx.fillRect(0, 0, size, size);
  const k = Math.floor(size / 16);
  ctx.drawImage(charSheet(L).frames.down[0], 0, 0, 16, 16, (size - 16 * k) / 2, size - 16 * k + k * 2, 16 * k, 16 * k);
  return c;
}
