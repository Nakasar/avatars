import { Ground, TH, TW, type TileMap, type WorldObject } from './map';
import { canvas, disc, ellipse, fillPoly, hash, line, mirror, outline, px, rng, shade, type Ctx, type Pt } from './pixel';

/**
 * Tous les visuels du village, dessinés par programme : tuiles, décor, maisons, personnages.
 * Le style vise un pixel art chaleureux de jeu de ferme, sans aucun fichier repris d'un jeu.
 */

export interface Sprite {
  img: HTMLCanvasElement;
  /** Pixel du sprite qui coïncide avec le coin haut de l'emprise au sol (`project(o.x, o.y)`). */
  ax: number;
  ay: number;
  /** Variante de nuit (fenêtres éclairées), si différente. */
  night?: HTMLCanvasElement;
}

// ------------------------------------------------------------------ Tuiles du sol

/** Parcourt les pixels d'un losange 32 × 16. */
function diamond(fn: (x: number, y: number) => void) {
  for (let r = 0; r < TH; r++) {
    const w = r < TH / 2 ? 2 * (r + 1) : 2 * (TH - r);
    for (let x = TW / 2 - w; x < TW / 2 + w; x++) fn(x, r);
  }
}

const FLOORS = ['#b07d4a', '#9c6b3e', '#c08f5a', '#a57446'];
const GRASS = ['#6aa84f', '#71af54', '#66a44b'];

function groundTile(g: Ground, tint: number, seed: number) {
  const [c, ctx] = canvas(TW, TH);
  const R = rng(seed);
  const base =
    g === Ground.Floor ? FLOORS[tint % FLOORS.length] : g === Ground.Rug ? '#a8473f' : g === Ground.Mat ? '#7a5a3a' :
    g === Ground.Grass ? GRASS[tint] : g === Ground.Path ? '#c9a46b' : g === Ground.Plaza ? '#b9b1a1' : g === Ground.Sand ? '#e4d095' : g === Ground.Soil ? '#8b5b37' : '#3d8fd6';
  diamond((x, y) => px(ctx, x, y, base));
  if (g === Ground.Grass) {
    diamond((x, y) => {
      const r = R();
      if (r < 0.06) px(ctx, x, y, shade(base, -0.14));
      else if (r < 0.1) px(ctx, x, y, shade(base, 0.12));
    });
  } else if (g === Ground.Path || g === Ground.Sand) {
    diamond((x, y) => {
      const r = R();
      if (r < 0.05) px(ctx, x, y, shade(base, -0.16));
      else if (r < 0.08) px(ctx, x, y, shade(base, 0.15));
    });
  } else if (g === Ground.Plaza) {
    // Pavés : joints en diagonale des deux sens.
    diamond((x, y) => {
      const u = (x + 2 * y) % 8, v = (x - 2 * y + 64) % 8;
      if (u === 0 || v === 0) px(ctx, x, y, '#968e7f');
      else if ((u === 1 || v === 1) && R() < 0.6) px(ctx, x, y, '#cbc4b5');
      else if (R() < 0.04) px(ctx, x, y, '#a8a090');
    });
  } else if (g === Ground.Floor) {
    // Parquet : lames parallèles à l'axe x, joints décalés.
    diamond((x, y) => {
      const u = (x - 2 * y + 64) % 8, lane = Math.floor((x - 2 * y + 64) / 8);
      if (u === 0) px(ctx, x, y, shade(base, -0.22));
      else if ((x + 2 * y + lane * 11) % 24 === 0) px(ctx, x, y, shade(base, -0.15));
      else if (u === 1) px(ctx, x, y, shade(base, 0.1));
      else if (R() < 0.04) px(ctx, x, y, shade(base, -0.07));
    });
  } else if (g === Ground.Rug) {
    diamond((x, y) => {
      const edge = Math.min(y, TH - 1 - y, Math.abs(x - TW / 2) <= 2 * y ? 99 : 0);
      if ((x + 2 * y) % 8 < 2 || (x - 2 * y + 64) % 8 < 2) px(ctx, x, y, '#c9a24a');
      else if (edge < 1) px(ctx, x, y, '#7a2f2a');
    });
  } else if (g === Ground.Mat) {
    diamond((x, y) => {
      if ((x + 2 * y) % 4 < 2) px(ctx, x, y, '#9a7a4a');
    });
  } else if (g === Ground.Soil) {
    // Sillons parallèles à l'axe x.
    diamond((x, y) => {
      if ((x - 2 * y + 64) % 6 < 2) px(ctx, x, y, '#6f4528');
      else if (R() < 0.05) px(ctx, x, y, '#a06c45');
    });
  }
  return c;
}

/** Fleurs et touffes posées sur l'herbe (dans le cache du sol). */
function drawDecor(ctx: Ctx, cx: number, cy: number, kind: number, R: () => number) {
  if (kind === 5) {
    const c = '#4f8f3a';
    px(ctx, cx - 2, cy, c); px(ctx, cx - 1, cy - 1, c); px(ctx, cx, cy - 2, c); px(ctx, cx + 1, cy - 1, c); px(ctx, cx + 2, cy, c);
    return;
  }
  const colors = ['#f4f1e8', '#f2c94c', '#e86f8a', '#9b7fe0'];
  for (let i = 0; i < 3; i++) {
    const x = cx + Math.round((R() - 0.5) * 12), y = cy + Math.round((R() - 0.5) * 5);
    px(ctx, x, y + 1, '#3f7f32');
    px(ctx, x, y, colors[kind - 1]);
    px(ctx, x - 1, y, colors[kind - 1]);
    px(ctx, x, y - 1, shade(colors[kind - 1], 0.3));
  }
}

/**
 * Sol complet du village dans un seul canevas (dessiné une fois). L'eau est redessinée à
 * chaque image pour ses reflets ; on renvoie aussi le décalage de l'origine du monde.
 */
export function bakeGround(map: TileMap) {
  const width = (map.w + map.h) * (TW / 2);
  const height = (map.w + map.h) * (TH / 2) + 4;
  const [c, ctx] = canvas(width, height);
  const ox = map.h * (TW / 2);
  const cache = new Map<string, HTMLCanvasElement>();
  const R = rng(99);
  for (let y = 0; y < map.h; y++)
    for (let x = 0; x < map.w; x++) {
      const i = map.idx(x, y);
      const g = map.ground[i];
      const variant = hash(`${x},${y}`) % 4;
      const key = `${g}:${map.tint[i]}:${variant}`;
      let t = cache.get(key);
      if (!t) cache.set(key, (t = groundTile(g, map.tint[i], hash(key))));
      const sx = ox + ((x - y) * TW) / 2 - TW / 2, sy = ((x + y) * TH) / 2;
      ctx.drawImage(t, sx, sy);
      if (map.decor[i]) drawDecor(ctx, sx + TW / 2, sy + TH / 2, map.decor[i], R);
      // Bord de l'herbe sur les chemins : quelques brins qui débordent.
      if ((g === Ground.Path || g === Ground.Sand || g === Ground.Plaza) && R() < 0.5) {
        if (map.g(x, y - 1) === Ground.Grass) for (let k = 0; k < 3; k++) px(ctx, sx + 18 + k * 4, sy + 1 + k * 2, GRASS[map.tint[i]]);
        if (map.g(x - 1, y) === Ground.Grass) for (let k = 0; k < 3; k++) px(ctx, sx + 13 - k * 4, sy + 1 + k * 2, GRASS[map.tint[i]]);
      }
    }
  return { img: c, ox };
}

/** Tuile d'eau animée : base, berge ombrée côté terre, reflets qui dérivent. */
export function drawWater(ctx: Ctx, sx: number, sy: number, x: number, y: number, t: number, map: TileMap) {
  const landN = map.g(x, y - 1) !== Ground.Water, landW = map.g(x - 1, y) !== Ground.Water;
  diamond((u, v) => {
    let c = '#3d8fd6';
    if ((landN && u >= 16 && v <= (u - 16) / 2 + 2) || (landW && u < 16 && v <= (15 - u) / 2 + 2)) c = '#2c6fae';
    px(ctx, sx + u, sy + v, c);
  });
  const k = Math.floor(t * 2 + hash(`${x}:${y}`) % 7);
  const R = rng(hash(`${x},${y},${k % 6}`));
  for (let i = 0; i < 2; i++) {
    const u = 8 + Math.floor(R() * 16), v = 4 + Math.floor(R() * 8);
    px(ctx, sx + u, sy + v, '#8cc6f0', 3, 1);
  }
}

// ------------------------------------------------------------------ Objets du décor

const sprites = new Map<string, Sprite>();

export function objectSprite(o: WorldObject, map: TileMap): Sprite {
  let key = `${o.kind}:${o.variant}:${o.door ?? ''}:${o.side ?? ''}`;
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
    case 'house': s = house(o.variant, o.door ?? 'y'); break;
    case 'forge': s = house(o.variant, o.door ?? 'x', 'forge'); break;
    case 'library': s = house(o.variant, o.door ?? 'y', 'library'); break;
    case 'townhall': s = house(o.variant, o.door ?? 'x', 'townhall'); break;
    case 'warehouse': s = house(o.variant, o.door ?? 'x', 'warehouse'); break;
    case 'workspace': s = house(o.variant, o.door ?? 'y', 'workspace'); break;
    case 'home': s = house(o.variant, o.door ?? 'y', 'home'); break;
    case 'mailbox': s = mailbox(o.variant); break;
    case 'board': s = board(o.variant); break;
    case 'crates': s = crates(o.variant); break;
    case 'kanban': s = kanban(o.variant); break;
    case 'workbench': s = workbench(o.variant); break;
    case 'lectern': s = lectern(o.variant); break;
    case 'well': s = well(); break;
    case 'stall': s = stall(o.variant); break;
    case 'lamp': s = lamp(); break;
    case 'crop': s = crop(o.variant); break;
    case 'bench': s = bench(); break;
    case 'sign': s = sign(); break;
    case 'wall': s = wall(o.side ?? 'x', o.variant); break;
    case 'shelf': s = shelf(o.variant); break;
    case 'hearth': s = hearth(); break;
    case 'counter': s = counter(); break;
    case 'desk': s = desk(); break;
    case 'bed': s = bed(o.variant); break;
    case 'table': s = table(); break;
    case 'plant': s = plant(o.variant); break;
  }
  sprites.set(key, s!);
  return s!;
}

function shadowAt(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.globalAlpha = 0.22;
  ellipse(ctx, cx, cy, rx, ry, '#1d2a12');
  ctx.globalAlpha = 1;
}

function tree(variant: number, apples: boolean): Sprite {
  const W = 38, H = apples ? 44 : 52;
  const [c, ctx] = canvas(W, H);
  const cx = 19, base = H - 6;
  const R = rng(variant * 31 + (apples ? 7 : 1));
  shadowAt(ctx, cx, base, 12, 5);
  fillPoly(ctx, [[cx - 2, base - (apples ? 10 : 14)], [cx + 2, base - (apples ? 10 : 14)], [cx + 3, base], [cx - 3, base]], '#7a4e2d');
  px(ctx, cx + 1, base - 12, '#5e3a20', 2, 12);
  const greens = [['#2f6b33', '#3f8a3e', '#62ad4c'], ['#2c6430', '#4a9440', '#6fb853'], ['#33703a', '#3f8a46', '#5fae5a']][variant % 3];
  const top = apples ? base - 24 : base - 30;
  const r = apples ? 9 : 12;
  const blobs: Array<[number, number, number]> = [[0, 0, r], [-r + 3, 4, r - 4], [r - 3, 4, r - 4], [0, -r + 4, r - 4], [-4, 6, r - 3], [4, 6, r - 3]];
  for (const [dx, dy, rr] of blobs) disc(ctx, cx + dx, top + dy + 2, rr, greens[0]);
  for (const [dx, dy, rr] of blobs) disc(ctx, cx + dx - 1, top + dy, rr - 1, greens[1]);
  for (const [dx, dy, rr] of blobs.slice(0, 4)) disc(ctx, cx + dx - 3, top + dy - 3, Math.max(2, rr - 6), greens[2]);
  for (let i = 0; i < 24; i++) {
    const a = R() * Math.PI * 2, d = R() * r;
    px(ctx, cx + Math.cos(a) * d, top + Math.sin(a) * d * 0.9, R() < 0.5 ? greens[0] : greens[2]);
  }
  if (apples) for (let i = 0; i < 7; i++) {
    const a = R() * Math.PI * 2, d = 3 + R() * (r - 2);
    px(ctx, cx + Math.cos(a) * d, top + 2 + Math.sin(a) * d * 0.8, '#d8382f', 2, 2);
  }
  outline(c, '#1f3a1c');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

function pine(variant: number): Sprite {
  const W = 30, H = 56;
  const [c, ctx] = canvas(W, H);
  const cx = 15, base = H - 6;
  shadowAt(ctx, cx, base, 10, 4);
  px(ctx, cx - 2, base - 8, '#6b4226', 4, 8);
  const cols = [['#1f4d36', '#2c6446', '#3f805a'], ['#22523a', '#2f6b4b', '#46875f'], ['#1c4a3a', '#2a5e4c', '#3c7a62']][variant % 3];
  const tiers = [[base - 6, 13, 16], [base - 18, 11, 15], [base - 29, 8, 14]];
  for (const [y, w, h] of tiers) {
    fillPoly(ctx, [[cx, y - h], [cx + w, y], [cx - w, y]], cols[0]);
    fillPoly(ctx, [[cx, y - h], [cx + w - 2, y - 2], [cx - w + 1, y - 1]], cols[1]);
    fillPoly(ctx, [[cx - 1, y - h + 2], [cx - 2, y - 3], [cx - w + 4, y - 3]], cols[2]);
  }
  outline(c, '#14301f');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

function bush(variant: number): Sprite {
  const [c, ctx] = canvas(26, 20);
  const cx = 13, base = 15;
  shadowAt(ctx, cx, base, 9, 3);
  const g = variant ? ['#3a7a36', '#55a046'] : ['#2f6e3a', '#4a9450'];
  disc(ctx, cx - 4, base - 5, 5, g[0]); disc(ctx, cx + 4, base - 5, 5, g[0]); disc(ctx, cx, base - 8, 6, g[0]);
  disc(ctx, cx - 1, base - 9, 4, g[1]); disc(ctx, cx - 5, base - 6, 3, g[1]);
  if (variant) { px(ctx, cx + 2, base - 9, '#f2c94c', 2, 2); px(ctx, cx - 4, base - 4, '#f2c94c', 2, 2); }
  outline(c, '#1f3a1c');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

function rock(variant: number): Sprite {
  const [c, ctx] = canvas(24, 16);
  const cx = 12, base = 12;
  shadowAt(ctx, cx, base, 8, 3);
  ellipse(ctx, cx, base - 4, variant ? 6 : 8, 4, '#8f8a80');
  ellipse(ctx, cx - 1, base - 5, variant ? 4 : 6, 3, '#a9a397');
  px(ctx, cx - 3, base - 7, '#c9c3b6', 3, 1);
  outline(c, '#3a352e');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Projection locale d'un point 3D d'un objet (x, y en tuiles depuis le coin haut ; z en pixels). */
function proj(ox: number, oy: number) {
  return (x: number, y: number, z = 0): Pt => [ox + ((x - y) * TW) / 2, oy + ((x + y) * TH) / 2 - z];
}

const WALLS = ['#eadcbc', '#c49567', '#e3d2ad', '#b4875b', '#efe3c8', '#c9a073', '#e6d6b2', '#a97d52'];
const ROOFS = ['#b8473a', '#3f6fa8', '#5b8c3a', '#8a4f8f', '#c77a2e', '#4f7a7a', '#a8473f', '#556fb0'];

type Style = 'house' | 'home' | 'forge' | 'library' | 'townhall' | 'warehouse' | 'workspace';
const STYLE_COLORS: Partial<Record<Style, [string, string]>> = {
  forge: ['#9a9184', '#4d4844'],
  library: ['#e9e0c8', '#3f5f8a'],
  townhall: ['#efe6d0', '#8a3f3f'],
  warehouse: ['#a8743f', '#6b5a4a'],
  workspace: ['#e7e2d8', '#d28a2e'],
  home: ['#f6efe0', '#2f8f83'],
};

function house(variant: number, door: 'x' | 'y', style: Style = 'house'): Sprite {
  const Hh = 26, Rr = 22;
  const ox = 56, oy = Hh + Rr + 14;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(112, oy + 52);
    const P = proj(ox, oy);
    const [wall, roof] = STYLE_COLORS[style] ?? [WALLS[variant % WALLS.length], ROOFS[variant % ROOFS.length]];
    const timber = style === 'house' && variant % 2 === 0;
    const wallR = shade(wall, -0.2);
    // Ombre portée.
    ctx.globalAlpha = 0.22;
    fillPoly(ctx, [P(0, 3.4), P(3.5, 3.4), P(3.5, 0), P(3, 0), P(3, 3), P(0, 3)], '#1d2a12');
    ctx.globalAlpha = 1;
    // Murs (face avant gauche y = 3, face avant droite x = 3).
    fillPoly(ctx, [P(0, 3, 0), P(3, 3, 0), P(3, 3, Hh), P(0, 3, Hh)], wall);
    fillPoly(ctx, [P(3, 0, 0), P(3, 3, 0), P(3, 3, Hh), P(3, 0, Hh)], wallR);
    fillPoly(ctx, [P(3, 0, Hh), P(3, 3, Hh), P(3, 1.5, Hh + Rr - 3)], wallR);
    // Soubassement en pierre.
    fillPoly(ctx, [P(0, 3, 0), P(3, 3, 0), P(3, 3, 4), P(0, 3, 4)], '#8d8579');
    fillPoly(ctx, [P(3, 0, 0), P(3, 3, 0), P(3, 3, 4), P(3, 0, 4)], '#6f685e');
    if (timber) {
      // Colombages.
      const beam = '#6b4428';
      for (const x of [0.04, 1.5, 2.96]) line(ctx, ...P(x, 3, 4), ...P(x, 3, Hh), beam);
      for (const y of [0.04, 1.5, 2.96]) line(ctx, ...P(3, y, 4), ...P(3, y, Hh), shade(beam, -0.2));
      line(ctx, ...P(0, 3, Hh - 1), ...P(3, 3, Hh - 1), beam);
      line(ctx, ...P(3, 0, Hh - 1), ...P(3, 3, Hh - 1), shade(beam, -0.2));
      line(ctx, ...P(0, 3, 14), ...P(3, 3, 14), beam);
    } else if (style === 'forge') {
      // Moellons.
      for (let z = 8, r = 0; z < Hh; z += 5, r++) {
        line(ctx, ...P(0, 3, z), ...P(3, 3, z), shade(wall, -0.14));
        line(ctx, ...P(3, 0, z), ...P(3, 3, z), shade(wallR, -0.14));
        for (let t = (r % 2) * 0.25 + 0.2; t < 3; t += 0.5) {
          line(ctx, ...P(t, 3, z), ...P(t, 3, Math.min(Hh, z + 5)), shade(wall, -0.14));
          line(ctx, ...P(3, t, z), ...P(3, t, Math.min(Hh, z + 5)), shade(wallR, -0.14));
        }
      }
    } else if (style === 'library' || style === 'townhall' || style === 'workspace') {
      // Pilastres et corniche.
      for (const t of [0.1, 2.9]) {
        fillPoly(ctx, [P(t - 0.1, 3, 4), P(t + 0.1, 3, 4), P(t + 0.1, 3, Hh), P(t - 0.1, 3, Hh)], shade(wall, 0.08));
        fillPoly(ctx, [P(3, t - 0.1, 4), P(3, t + 0.1, 4), P(3, t + 0.1, Hh), P(3, t - 0.1, Hh)], shade(wallR, 0.08));
      }
      line(ctx, ...P(0, 3, Hh - 2), ...P(3, 3, Hh - 2), shade(wall, -0.25));
      line(ctx, ...P(3, 0, Hh - 2), ...P(3, 3, Hh - 2), shade(wallR, -0.25));
    } else {
      // Planches.
      for (let z = 8; z < Hh; z += 4) {
        line(ctx, ...P(0, 3, z), ...P(3, 3, z), shade(wall, -0.12));
        line(ctx, ...P(3, 0, z), ...P(3, 3, z), shade(wallR, -0.12));
      }
    }
    const glass = night ? '#ffd76e' : '#6d9cc4';
    const win = (face: 'x' | 'y', a: number, b: number) => {
      const Q = (t: number, z: number) => (face === 'y' ? P(t, 3, z) : P(3, t, z));
      fillPoly(ctx, [Q(a - 0.06, 8), Q(b + 0.06, 8), Q(b + 0.06, 19), Q(a - 0.06, 19)], '#f3ead5');
      fillPoly(ctx, [Q(a, 9), Q(b, 9), Q(b, 18), Q(a, 18)], face === 'y' ? glass : shade(glass, night ? 0 : -0.15));
      line(ctx, ...Q((a + b) / 2, 9), ...Q((a + b) / 2, 18), '#f3ead5');
      line(ctx, ...Q(a, 13.5), ...Q(b, 13.5), '#f3ead5');
      if (!night) px(ctx, ...Q(a + 0.1, 16), '#a9cbe6');
    };
    const doorAt = (face: 'x' | 'y') => {
      const Q = (t: number, z: number) => (face === 'y' ? P(t, 3, z) : P(3, t, z));
      fillPoly(ctx, [Q(1.12, 0), Q(1.88, 0), Q(1.88, 17), Q(1.12, 17)], '#4a2c18');
      fillPoly(ctx, [Q(1.2, 0), Q(1.8, 0), Q(1.8, 15), Q(1.2, 15)], face === 'y' ? '#7a4a2a' : '#663d22');
      line(ctx, ...Q(1.5, 0), ...Q(1.5, 15), '#5a351d');
      px(ctx, ...Q(1.7, 7), '#f2c94c');
    };
    if (door === 'y') {
      doorAt('y');
      win('y', 0.3, 0.8);
      win('y', 2.2, 2.7);
      win('x', 0.6, 1.2);
      win('x', 1.8, 2.4);
    } else {
      doorAt('x');
      win('x', 0.3, 0.8);
      win('x', 2.2, 2.7);
      win('y', 0.6, 1.2);
      win('y', 1.8, 2.4);
    }
    if (style === 'home') {
      // Jardinières sous les fenêtres.
      for (const [face, a] of [['y', 0.3], ['y', 2.2], ['x', 0.6], ['x', 1.8]] as const) {
        if ((door === 'y' && face === 'y' && a > 1) || (door === 'x' && face === 'x' && a > 1)) continue;
        const Q = (t: number, z: number) => (face === 'y' ? P(t, 3, z) : P(3, t, z));
        fillPoly(ctx, [Q(a - 0.05, 5), Q(a + 0.55, 5), Q(a + 0.55, 8), Q(a - 0.05, 8)], '#8a5a36');
        for (let k = 0; k < 4; k++) px(ctx, ...Q(a + 0.05 + k * 0.14, 9), ['#e05a7a', '#f2d35a', '#e05a7a', '#9a6ad0'][k], 2, 2);
      }
    }
    if (style !== 'house') {
      // Enseigne suspendue près de la porte : une enclume, un livre ouvert, une horloge…
      const Q = (t: number, z: number) => (door === 'y' ? P(t, 3, z) : P(3, t, z));
      const [ex, ey] = Q(2.35, 21);
      line(ctx, ...Q(2.0, 22), ...Q(2.7, 22), '#3a2a1c');
      px(ctx, ex - 7, ey - 1, '#3a2a1c', 1, 3);
      px(ctx, ex + 6, ey - 1, '#3a2a1c', 1, 3);
      px(ctx, ex - 8, ey + 2, '#c9a46b', 16, 10);
      px(ctx, ex - 8, ey + 11, '#8a6a3e', 16, 1);
      if (style === 'forge') {
        px(ctx, ex - 5, ey + 4, '#3b3b44', 10, 2);
        px(ctx, ex - 2, ey + 6, '#3b3b44', 4, 2);
        px(ctx, ex - 4, ey + 8, '#3b3b44', 8, 2);
        px(ctx, ex - 6, ey + 4, '#3b3b44', 1, 1);
      } else if (style === 'townhall') {
        disc(ctx, ex, ey + 7, 4, '#f3ead5');
        px(ctx, ex, ey + 4, '#3a2a1c', 1, 4);
        px(ctx, ex, ey + 7, '#3a2a1c', 3, 1);
      } else if (style === 'warehouse') {
        px(ctx, ex - 5, ey + 3, '#8a5a2b', 10, 8);
        px(ctx, ex - 5, ey + 3, '#5a371f', 10, 1);
        px(ctx, ex - 5, ey + 10, '#5a371f', 10, 1);
        line(ctx, ex - 5, ey + 3, ex + 4, ey + 10, '#5a371f');
      } else if (style === 'workspace') {
        for (const [k, col] of [[-6, '#e0a530'], [-1, '#4f8fc0'], [4, '#5b9a4a']] as const) {
          px(ctx, ex + k, ey + 3, '#f3ead5', 4, 8);
          px(ctx, ex + k + 1, ey + 4, col, 2, 2);
          if (k < 4) px(ctx, ex + k + 1, ey + 7, col, 2, 2);
        }
      } else if (style === 'home') {
        px(ctx, ex - 3, ey + 4, '#c94c4c', 2, 2);
        px(ctx, ex + 1, ey + 4, '#c94c4c', 2, 2);
        px(ctx, ex - 4, ey + 5, '#c94c4c', 8, 2);
        px(ctx, ex - 3, ey + 7, '#c94c4c', 6, 1);
        px(ctx, ex - 2, ey + 8, '#c94c4c', 4, 1);
        px(ctx, ex - 1, ey + 9, '#c94c4c', 2, 1);
      } else {
        px(ctx, ex - 6, ey + 4, '#f3ead5', 6, 6);
        px(ctx, ex, ey + 4, '#f3ead5', 6, 6);
        px(ctx, ex - 1, ey + 4, '#8a4f2a', 1, 7);
        for (const k of [5, 7]) {
          px(ctx, ex - 5, ey + k, '#9a8f80', 4, 1);
          px(ctx, ex + 1, ey + k, '#9a8f80', 4, 1);
        }
      }
    }
    // Toit à deux pans, faîtage parallèle à l'axe x.
    const e = 0.25, zr = Hh + Rr, ze = Hh - 3;
    fillPoly(ctx, [P(-e, -e, ze), P(3 + e, -e, ze), P(3 + e, 1.5, zr), P(-e, 1.5, zr)], shade(roof, -0.3));
    // Cheminée.
    const ch = (x: number, y: number, z: number) => P(x, y, z);
    const cw = style === 'forge' ? 0.7 : 0.4, ct = style === 'forge' ? 14 : 9;
    fillPoly(ctx, [ch(2.2, 1.0, Hh + 8), ch(2.2 + cw, 1.0, Hh + 8), ch(2.2 + cw, 1.0, zr + ct), ch(2.2, 1.0, zr + ct)], '#9a8f80');
    fillPoly(ctx, [ch(2.2 + cw, 1 - cw, Hh + 8), ch(2.2 + cw, 1.0, Hh + 8), ch(2.2 + cw, 1.0, zr + ct), ch(2.2 + cw, 1 - cw, zr + ct)], '#7a7064');
    fillPoly(ctx, [ch(2.2, 1 - cw, zr + ct), ch(2.2 + cw, 1 - cw, zr + ct), ch(2.2 + cw, 1.0, zr + ct), ch(2.2, 1.0, zr + ct)], style === 'forge' ? '#e0582a' : '#5a5248');
    // Pan avant et tuiles.
    fillPoly(ctx, [P(-e, 3 + e, ze), P(3 + e, 3 + e, ze), P(3 + e, 1.5, zr), P(-e, 1.5, zr)], roof);
    for (let k = 1; k < 6; k++) {
      const t = k / 6;
      const y = 3 + e - t * (1.5 + e), z = ze + t * (zr - ze);
      line(ctx, ...P(-e, y, z), ...P(3 + e, y, z), shade(roof, -0.15));
    }
    for (let k = 0; k < 14; k++) {
      const x = -e + (k + 0.5) * ((3 + 2 * e) / 14);
      for (let r = 0; r < 6; r++) {
        if ((k + r) % 2) continue;
        const t = (r + 0.5) / 6;
        const y = 3 + e - t * (1.5 + e), z = ze + t * (zr - ze);
        px(ctx, ...P(x, y, z), shade(roof, 0.12));
      }
    }
    line(ctx, ...P(-e, 1.5, zr), ...P(3 + e, 1.5, zr), shade(roof, 0.25));
    line(ctx, ...P(-e, 3 + e, ze), ...P(3 + e, 3 + e, ze), shade(roof, -0.35));
    line(ctx, ...P(3 + e, 3 + e, ze), ...P(3 + e, 1.5, zr), shade(roof, -0.1));
    if (style === 'townhall') {
      // Drapeau sur le faîtage.
      const [fx, fy] = P(0.6, 1.5, zr);
      px(ctx, fx, fy - 13, '#5a371f', 1, 13);
      // Fanion aux couleurs du village.
      px(ctx, fx + 1, fy - 13, '#d9a441', 9, 2);
      px(ctx, fx + 1, fy - 11, '#3f6fa8', 7, 2);
      px(ctx, fx + 1, fy - 9, '#d9a441', 4, 1);
    }
    outline(c, '#2b1d16');
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

function well(): Sprite {
  const [c, ctx] = canvas(64, 80);
  const ax = 32, ay = 40;
  const cx = ax, cy = ay + TH; // centre de l'emprise 2 × 2
  shadowAt(ctx, cx + 4, cy + 3, 20, 9);
  const rx = 16, ry = 8, hgt = 10;
  ellipse(ctx, cx, cy, rx, ry, '#7d7468');
  px(ctx, cx - rx, cy - hgt, '#8f877a', rx * 2 + 1, hgt);
  ellipse(ctx, cx, cy - hgt, rx, ry, '#a59d8f');
  ellipse(ctx, cx, cy - hgt, rx - 3, ry - 2, '#2a4f6e');
  ellipse(ctx, cx + 1, cy - hgt + 1, rx - 6, ry - 4, '#3d6f94');
  for (let i = 0; i < 6; i++) px(ctx, cx - rx + 2 + i * 5, cy - hgt + 4 + (i % 2) * 3, '#6f675b', 3, 1);
  // Montants et toit.
  px(ctx, cx - rx + 1, cy - hgt - 22, '#6b4226', 3, 24);
  px(ctx, cx + rx - 3, cy - hgt - 22, '#5a371f', 3, 24);
  line(ctx, cx - rx + 2, cy - hgt - 16, cx + rx - 2, cy - hgt - 16, '#4a2c18');
  px(ctx, cx - 1, cy - hgt - 15, '#7a5a3a', 3, 6);
  fillPoly(ctx, [[cx - rx - 4, cy - hgt - 20], [cx, cy - hgt - 32], [cx + rx + 4, cy - hgt - 20], [cx + rx + 4, cy - hgt - 17], [cx, cy - hgt - 29], [cx - rx - 4, cy - hgt - 17]], '#a8473f');
  line(ctx, cx - rx - 4, cy - hgt - 20, cx, cy - hgt - 32, '#c9625a');
  outline(c, '#2b1d16');
  return { img: c, ax, ay };
}

function stall(variant: number): Sprite {
  const ox = 22, oy = 38;
  const [c, ctx] = canvas(60, oy + 30);
  const P = proj(ox, oy);
  const stripes = [['#d9483b', '#f4ecd8'], ['#3f6fa8', '#f4ecd8'], ['#4f9a4a', '#f4ecd8'], ['#e0a530', '#f4ecd8']][variant % 4];
  ctx.globalAlpha = 0.22;
  fillPoly(ctx, [P(0, 1.3), P(2.3, 1.3), P(2.3, 0), P(2, 0), P(2, 1), P(0, 1)], '#1d2a12');
  ctx.globalAlpha = 1;
  const a = 0.1, b = 1.9, y0 = 0.15, y1 = 0.85, hz = 11;
  fillPoly(ctx, [P(a, y1, 0), P(b, y1, 0), P(b, y1, hz), P(a, y1, hz)], '#9a6a3d');
  fillPoly(ctx, [P(b, y0, 0), P(b, y1, 0), P(b, y1, hz), P(b, y0, hz)], '#7a5130');
  fillPoly(ctx, [P(a, y0, hz), P(b, y0, hz), P(b, y1, hz), P(a, y1, hz)], '#c08a55');
  for (let z = 3; z < hz; z += 4) line(ctx, ...P(a, y1, z), ...P(b, y1, z), '#86592f');
  // Marchandises.
  const goods = [['#e05a3a', '#f2c94c', '#7fbf4a'], ['#d9a441', '#c46a2a', '#f4ecd8'], ['#7fbf4a', '#3f8a3e', '#e05a3a'], ['#9b5cff', '#e86f8a', '#f2c94c']][variant % 4];
  for (let i = 0; i < 6; i++) {
    const [x, y] = P(a + 0.2 + i * 0.28, 0.5, hz + 2);
    disc(ctx, x, y, 1, goods[i % 3]);
  }
  // Poteaux et auvent rayé.
  for (const [x, y] of [[a, y1], [b, y1], [b, y0]] as const) line(ctx, ...P(x, y, hz), ...P(x, y, 30), '#5a371f');
  const A = (x: number, y: number) => P(x, y, y > 0.5 ? 28 : 33);
  for (let i = 0; i < 6; i++) {
    const x0 = a - 0.1 + (i * (b - a + 0.2)) / 6, x1 = a - 0.1 + ((i + 1) * (b - a + 0.2)) / 6;
    fillPoly(ctx, [A(x0, -0.05), A(x1, -0.05), A(x1, 1.05), A(x0, 1.05)], stripes[i % 2]);
  }
  for (let i = 0; i < 6; i++) {
    const x0 = a - 0.1 + (i * (b - a + 0.2)) / 6;
    fillPoly(ctx, [P(x0, 1.05, 28), P(x0 + (b - a + 0.2) / 6, 1.05, 28), P(x0 + (b - a + 0.2) / 12, 1.05, 25)], stripes[i % 2]);
  }
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
}

function fence(mask: number): Sprite {
  const [c, ctx] = canvas(TW, 30);
  const ax = TW / 2, ay = 14;
  const cx = ax, cy = ay + TH / 2;
  const rail = '#b07d45', dark = '#7a5430';
  const dirs: Array<[number, number, number]> = [[1, 8, 4], [2, -8, -4], [4, -8, 4], [8, 8, -4]];
  for (const z of [5, 10]) for (const [bit, dx, dy] of dirs) if (mask & bit) {
    line(ctx, cx, cy - z, cx + dx, cy + dy - z, rail);
    line(ctx, cx, cy - z + 1, cx + dx, cy + dy - z + 1, dark);
  }
  px(ctx, cx - 1, cy - 13, '#9a6a3d', 3, 14);
  px(ctx, cx + 1, cy - 13, dark, 1, 14);
  px(ctx, cx - 1, cy - 14, '#c9975e', 3, 1);
  outline(c, '#3a2614');
  return { img: c, ax, ay };
}

function lamp(): Sprite {
  const [c, ctx] = canvas(16, 44);
  const cx = 8, base = 40;
  shadowAt(ctx, cx, base, 4, 2);
  px(ctx, cx - 1, base - 30, '#3b3b44', 2, 30);
  px(ctx, cx - 2, base - 2, '#2e2e36', 4, 2);
  px(ctx, cx - 3, base - 37, '#2e2e36', 6, 2);
  px(ctx, cx - 2, base - 35, '#ffe39a', 4, 5);
  px(ctx, cx - 3, base - 30, '#2e2e36', 6, 1);
  outline(c, '#1b1b22');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

function crop(variant: number): Sprite {
  const [c, ctx] = canvas(16, 16);
  const cx = 8, base = 12;
  if (variant === 0) {
    disc(ctx, cx, base - 3, 3, '#4f9a4a');
    disc(ctx, cx - 1, base - 4, 2, '#7fc35e');
  } else if (variant === 1) {
    for (const dx of [-3, -1, 1, 3]) {
      line(ctx, cx + dx, base, cx + dx, base - 7, '#b9a24a');
      px(ctx, cx + dx, base - 9, '#e8c95a', 1, 3);
    }
  } else {
    disc(ctx, cx, base - 2, 3, '#e07b39');
    px(ctx, cx - 1, base - 4, '#f29a55', 2, 1);
    px(ctx, cx, base - 7, '#4f9a4a', 1, 3);
  }
  outline(c, '#2b2a14');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

function bench(): Sprite {
  const [c, ctx] = canvas(32, 22);
  const ax = 16, ay = 6;
  const P = proj(ax, ay);
  fillPoly(ctx, [P(0.15, 0.35, 7), P(0.85, 0.35, 7), P(0.85, 0.65, 7), P(0.15, 0.65, 7)], '#b07d45');
  fillPoly(ctx, [P(0.15, 0.65, 5), P(0.85, 0.65, 5), P(0.85, 0.65, 7), P(0.15, 0.65, 7)], '#7a5430');
  for (const [x, y] of [[0.2, 0.6], [0.8, 0.6]] as const) line(ctx, ...P(x, y, 0), ...P(x, y, 5), '#5a371f');
  fillPoly(ctx, [P(0.15, 0.32, 7), P(0.85, 0.32, 7), P(0.85, 0.32, 13), P(0.15, 0.32, 13)], '#a06c3c');
  outline(c, '#2b1d16');
  return { img: c, ax, ay };
}

function sign(): Sprite {
  const [c, ctx] = canvas(24, 34);
  const cx = 12, base = 30;
  px(ctx, cx - 1, base - 20, '#6b4226', 2, 20);
  px(ctx, cx - 9, base - 26, '#b07d45', 18, 9);
  px(ctx, cx - 9, base - 18, '#7a5430', 18, 1);
  for (let i = 0; i < 3; i++) px(ctx, cx - 6, base - 24 + i * 2, '#5a371f', 6 + (i % 2) * 5, 1);
  outline(c, '#2b1d16');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

// ------------------------------------------------------------------ Intérieurs

/** Parallélépipède : dessus, face avant gauche (+y) et face avant droite (+x). */
function cube(ctx: Ctx, P: (x: number, y: number, z?: number) => Pt, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: string) {
  fillPoly(ctx, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], shade(c, -0.08));
  fillPoly(ctx, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], shade(c, -0.25));
  fillPoly(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], shade(c, 0.1));
}

// Les huit premières : les maisons ; puis forge, bibliothèque, mairie, entrepôt, espace de travail.
const WALLPAPERS = ['#e8d6b0', '#c9d8c0', '#d8c4d8', '#c6d3e3', '#ead2b8', '#d6dcc0', '#e3c9b8', '#cbd0e6', '#a59d8f', '#e6dcc2', '#dcc9a6', '#b58a5a', '#dbe4e6'];
const WALL_H = 46;

function wall(side: 'x' | 'y', variant: number): Sprite {
  const ox = side === 'x' ? 6 : 22, oy = WALL_H + 4;
  const [c, ctx] = canvas(28, WALL_H + 22);
  const P = proj(ox, oy);
  const color = WALLPAPERS[wallTone % WALLPAPERS.length];
  // Q(t, z) : point de la face visible, t le long du mur (0 → 1).
  const Q = (t: number, z: number): Pt => (side === 'x' ? P(t, 0.25, z) : P(0.25, t, z));
  const face = side === 'x' ? color : shade(color, -0.12);
  fillPoly(ctx, [Q(0, 0), Q(1, 0), Q(1, WALL_H), Q(0, WALL_H)], face);
  // Rayures du papier peint.
  for (let t = 0.125; t < 1; t += 0.25) line(ctx, ...Q(t, 14), ...Q(t, WALL_H - 1), shade(face, -0.06));
  // Lambris et plinthe.
  fillPoly(ctx, [Q(0, 0), Q(1, 0), Q(1, 13), Q(0, 13)], shade('#8a5a36', side === 'x' ? 0 : -0.12));
  line(ctx, ...Q(0, 13), ...Q(1, 13), '#c08f5a');
  line(ctx, ...Q(0.5, 1), ...Q(0.5, 12), shade('#8a5a36', -0.2));
  // Haut du mur (épaisseur).
  const T = (a: number, b: number): Pt => (side === 'x' ? P(a, b, WALL_H) : P(b, a, WALL_H));
  fillPoly(ctx, [T(0, 0), T(1, 0), T(1, 0.25), T(0, 0.25)], '#5a3a22');
  if (variant === 1) {
    // Fenêtre.
    fillPoly(ctx, [Q(0.18, 20), Q(0.82, 20), Q(0.82, 39), Q(0.18, 39)], '#f3ead5');
    fillPoly(ctx, [Q(0.24, 22), Q(0.76, 22), Q(0.76, 37), Q(0.24, 37)], '#8fc3e8');
    line(ctx, ...Q(0.5, 22), ...Q(0.5, 37), '#f3ead5');
    line(ctx, ...Q(0.24, 29.5), ...Q(0.76, 29.5), '#f3ead5');
    px(ctx, ...Q(0.3, 34), '#d7ecf8');
  } else if (variant === 2) {
    // Tableau.
    fillPoly(ctx, [Q(0.2, 28), Q(0.8, 28), Q(0.8, 41), Q(0.2, 41)], '#8a5a2b');
    fillPoly(ctx, [Q(0.26, 30), Q(0.74, 30), Q(0.74, 39), Q(0.26, 39)], '#7fb0d0');
    fillPoly(ctx, [Q(0.26, 30), Q(0.74, 30), Q(0.6, 35), Q(0.4, 33)], '#5f9a4a');
    px(ctx, ...Q(0.62, 37), '#f2d35a', 2, 1);
  }
  return { img: c, ax: ox, ay: oy };
}

/** Teinte des murs de l'intérieur affiché (une maison = une teinte). */
let wallTone = 0;
export function setWallTone(v: number) {
  if (v === wallTone) return;
  wallTone = v;
  for (const k of [...sprites.keys()]) if (k.startsWith('wall:')) sprites.delete(k);
}

function shelf(variant: number): Sprite {
  const ox = 18, oy = 50;
  const [c, ctx] = canvas(60, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.05, 0.02, 1.95, 0.5, 0, 42, '#7a4e2d');
  const R = rng(variant * 13 + 5);
  const books = ['#a8473f', '#3f6fa8', '#5b8c3a', '#d9a441', '#8a4f8f', '#e9e4d4', '#4f7a7a'];
  for (const z of [3, 15, 27]) {
    line(ctx, ...P(0.08, 0.5, z), ...P(1.92, 0.5, z), '#4a2c18');
    let t = 0.12;
    while (t < 1.85) {
      const w = 0.05 + R() * 0.06, h = 7 + Math.floor(R() * 4);
      const col = books[Math.floor(R() * books.length)];
      fillPoly(ctx, [P(t, 0.5, z + 1), P(t + w, 0.5, z + 1), P(t + w, 0.5, z + h), P(t, 0.5, z + h)], col);
      t += w + 0.015 + (R() < 0.1 ? 0.12 : 0);
    }
  }
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
}

function hearth(): Sprite {
  const ox = 18, oy = 52;
  const [c, ctx] = canvas(60, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.45, 0.02, 1.55, 0.35, 24, 48, '#9a8f80');
  cube(ctx, P, 0.1, 0.02, 1.9, 0.55, 0, 24, '#a59d8f');
  for (let z = 6; z < 24; z += 6) line(ctx, ...P(0.1, 0.55, z), ...P(1.9, 0.55, z), '#8a8174');
  cube(ctx, P, 0.02, 0.02, 1.98, 0.62, 22, 25, '#7a4e2d');
  fillPoly(ctx, [P(0.55, 0.55, 1), P(1.45, 0.55, 1), P(1.45, 0.55, 14), P(1.2, 0.55, 17), P(0.8, 0.55, 17), P(0.55, 0.55, 14)], '#2a1a12');
  // Flammes.
  for (const [t, h, col] of [[0.8, 9, '#e0582a'], [1.0, 12, '#f29a2e'], [1.2, 8, '#e0582a'], [1.0, 6, '#ffe08a']] as const)
    fillPoly(ctx, [P(t - 0.12, 0.55, 2), P(t + 0.12, 0.55, 2), P(t, 0.55, 2 + h)], col);
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
}

function counter(): Sprite {
  const ox = 18, oy = 40;
  const [c, ctx] = canvas(60, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.05, 0.02, 1.95, 0.6, 0, 16, '#9a6a3d');
  fillPoly(ctx, [P(0.05, 0.02, 16), P(1.95, 0.02, 16), P(1.95, 0.6, 16), P(0.05, 0.6, 16)], '#d8d0c0');
  line(ctx, ...P(1, 0.6, 2), ...P(1, 0.6, 14), '#7a5130');
  cube(ctx, P, 0.3, 0.1, 0.75, 0.45, 16, 30, '#3b3b44');
  px(ctx, ...P(0.5, 0.45, 22), '#e05a3a', 2, 1);
  for (const t of [1.2, 1.5]) {
    const [x, y] = P(t, 0.32, 17);
    px(ctx, x - 1, y - 4, '#f3ead5', 3, 4);
  }
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
}

function desk(): Sprite {
  const ox = 34, oy = 34;
  const [c, ctx] = canvas(52, oy + 44);
  const P = proj(ox, oy);
  for (const [x, y] of [[0.12, 0.15], [0.68, 0.15], [0.12, 1.85], [0.68, 1.85]] as const) line(ctx, ...P(x, y, 0), ...P(x, y, 13), '#5a371f');
  cube(ctx, P, 0.08, 0.08, 0.75, 1.92, 13, 16, '#b07d45');
  cube(ctx, P, 0.15, 0.55, 0.22, 1.45, 16, 31, '#2e2e36');
  fillPoly(ctx, [P(0.22, 0.6, 18), P(0.22, 1.4, 18), P(0.22, 1.4, 30), P(0.22, 0.6, 30)], '#4f8fc0');
  for (let z = 21; z < 29; z += 3) line(ctx, ...P(0.22, 0.7, z), ...P(0.22, 1.1 + (z % 2) * 0.15, z), '#c6e2f5');
  cube(ctx, P, 0.4, 0.7, 0.55, 1.3, 16, 17, '#d8d0c0');
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
}

function bed(variant: number): Sprite {
  const ox = 34, oy = 26;
  const [c, ctx] = canvas(52, oy + 40);
  const P = proj(ox, oy);
  const quilt = ['#a8473f', '#3f6fa8', '#5b8c3a', '#8a4f8f', '#c77a2e'][variant % 5];
  cube(ctx, P, 0.05, 0.0, 0.95, 0.14, 0, 22, '#7a4e2d');
  cube(ctx, P, 0.05, 0.14, 0.95, 1.95, 0, 9, '#8a5a36');
  cube(ctx, P, 0.1, 0.2, 0.9, 0.6, 9, 13, '#f3ead5');
  cube(ctx, P, 0.06, 0.62, 0.94, 1.95, 9, 12, quilt);
  for (let k = 1; k < 4; k++) line(ctx, ...P(0.06, 0.62 + k * 0.33, 12), ...P(0.94, 0.62 + k * 0.33, 12), shade(quilt, -0.2));
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
}

function table(): Sprite {
  const [c, ctx] = canvas(32, 34);
  const ax = 16, ay = 18;
  const cx = ax, cy = ay + TH / 2;
  shadowAt(ctx, cx, cy, 10, 4);
  px(ctx, cx - 1, cy - 14, '#5a371f', 3, 14);
  ellipse(ctx, cx, cy - 15, 11, 5, '#9a6a3d');
  ellipse(ctx, cx, cy - 16, 11, 5, '#b98a55');
  px(ctx, cx + 2, cy - 21, '#f3ead5', 3, 4);
  px(ctx, cx - 5, cy - 18, '#e0a530', 3, 2);
  outline(c, '#2b1d16');
  return { img: c, ax, ay };
}

function plant(variant: number): Sprite {
  const [c, ctx] = canvas(24, 34);
  const cx = 12, base = 28;
  const P = proj(cx, base - TH / 2);
  cube(ctx, P, 0.3, 0.3, 0.7, 0.7, 0, 8, '#b5643a');
  const g = variant % 2 ? ['#2f6e3a', '#4a9450'] : ['#3a7a36', '#62ad4c'];
  disc(ctx, cx, base - 16, 6, g[0]);
  disc(ctx, cx - 4, base - 13, 4, g[0]);
  disc(ctx, cx + 4, base - 13, 4, g[0]);
  disc(ctx, cx - 1, base - 18, 3, g[1]);
  outline(c, '#2b1d16');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

// ------------------------------------------------------------------ Ressources

/** Couleur d'un outil selon sa nature (MCP, OpenAPI, autre). */
const TOOL_TINTS = ['#4f8fc0', '#5b9a4a', '#b07d45', '#8a4f8f', '#c77a2e'];

/** Établi de la forge : un outil posé dessus, teinté selon sa nature. */
function workbench(variant: number): Sprite {
  const ox = 16, oy = 30;
  const [c, ctx] = canvas(34, oy + 20);
  const P = proj(ox, oy);
  for (const [x, y] of [[0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]] as const) line(ctx, ...P(x, y, 0), ...P(x, y, 11), '#5a371f');
  cube(ctx, P, 0.06, 0.06, 0.94, 0.94, 11, 15, '#8a5a36');
  const tint = TOOL_TINTS[variant % TOOL_TINTS.length];
  // Une boîte à outils, et un marteau.
  cube(ctx, P, 0.25, 0.3, 0.7, 0.62, 15, 21, tint);
  line(ctx, ...P(0.35, 0.46, 23), ...P(0.6, 0.46, 23), '#3b3b44');
  line(ctx, ...P(0.35, 0.46, 21), ...P(0.35, 0.46, 23), '#3b3b44');
  line(ctx, ...P(0.6, 0.46, 21), ...P(0.6, 0.46, 23), '#3b3b44');
  line(ctx, ...P(0.2, 0.78, 16), ...P(0.75, 0.78, 16), '#b07d45');
  cube(ctx, P, 0.66, 0.7, 0.82, 0.86, 15, 18, '#6f6f78');
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
}

/** Pupitre de la bibliothèque : un grand livre ouvert, à la reliure colorée. */
function lectern(variant: number): Sprite {
  const ox = 16, oy = 30;
  const [c, ctx] = canvas(34, oy + 20);
  const P = proj(ox, oy);
  cube(ctx, P, 0.35, 0.35, 0.65, 0.65, 0, 3, '#5a371f');
  cube(ctx, P, 0.44, 0.44, 0.56, 0.56, 3, 15, '#7a4e2d');
  const cover = ['#a8473f', '#3f6fa8', '#5b8c3a', '#8a4f8f', '#d9a441', '#4f7a7a'][variant % 6];
  fillPoly(ctx, [P(0.12, 0.2, 14), P(0.88, 0.2, 14), P(0.88, 0.8, 20), P(0.12, 0.8, 20)], cover);
  fillPoly(ctx, [P(0.17, 0.25, 15), P(0.49, 0.25, 15), P(0.49, 0.75, 20), P(0.17, 0.75, 20)], '#f3ead5');
  fillPoly(ctx, [P(0.51, 0.25, 15), P(0.83, 0.25, 15), P(0.83, 0.75, 20), P(0.51, 0.75, 20)], '#e9dfc6');
  for (const t of [0.4, 0.55]) {
    line(ctx, ...P(0.22, t, 15 + t * 6), ...P(0.44, t, 15 + t * 6), '#9a8f80');
    line(ctx, ...P(0.56, t, 15 + t * 6), ...P(0.78, t, 15 + t * 6), '#9a8f80');
  }
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
}

/** Boîte aux lettres de l'utilisateur : drapeau levé (variante 1) quand du courrier l'attend. */
function mailbox(variant: number): Sprite {
  const [c, ctx] = canvas(24, 36);
  const cx = 12, base = 30;
  shadowAt(ctx, cx, base, 6, 2);
  px(ctx, cx - 1, base - 14, '#6b4226', 2, 14);
  px(ctx, cx - 6, base - 22, '#3f6fa8', 12, 8);
  px(ctx, cx - 6, base - 23, '#5b86c0', 12, 1);
  px(ctx, cx - 5, base - 19, '#2b4f80', 3, 1);
  if (variant) {
    px(ctx, cx + 6, base - 28, '#c94c4c', 4, 3);
    px(ctx, cx + 6, base - 28, '#5a371f', 1, 7);
  } else px(ctx, cx + 6, base - 18, '#c94c4c', 4, 2);
  outline(c, '#2b1d16');
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Panneau d'affichage de la mairie : une automatisation, sa couleur selon son état. */
function board(variant: number): Sprite {
  const ox = 16, oy = 34;
  const [c, ctx] = canvas(34, oy + 20);
  const P = proj(ox, oy);
  for (const t of [0.2, 0.8]) line(ctx, ...P(t, 0.5, 0), ...P(t, 0.5, 26), '#5a371f');
  fillPoly(ctx, [P(0.1, 0.5, 10), P(0.9, 0.5, 10), P(0.9, 0.5, 28), P(0.1, 0.5, 28)], '#b07d45');
  fillPoly(ctx, [P(0.15, 0.5, 11), P(0.85, 0.5, 11), P(0.85, 0.5, 27), P(0.15, 0.5, 27)], '#c9a46b');
  const pin = ['#5b9a4a', '#d9a441', '#9a8f80', '#c94c4c'][variant % 4];
  for (const [a, z] of [[0.2, 18], [0.5, 20], [0.3, 12]] as const) {
    fillPoly(ctx, [P(a, 0.5, z), P(a + 0.28, 0.5, z), P(a + 0.28, 0.5, z + 6), P(a, 0.5, z + 6)], '#f3ead5');
    px(ctx, ...P(a + 0.14, 0.5, z + 6), pin, 2, 1);
  }
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
}

/** Pile de caisses de l'entrepôt : plus haute avec le nombre de fichiers. */
function crates(variant: number): Sprite {
  const ox = 16, oy = 40;
  const [c, ctx] = canvas(34, oy + 20);
  const P = proj(ox, oy);
  const n = 1 + (variant % 3);
  const box = (x0: number, y0: number, z0: number) => {
    cube(ctx, P, x0, y0, x0 + 0.42, y0 + 0.42, z0, z0 + 10, '#a8743f');
    line(ctx, ...P(x0, y0 + 0.42, z0 + 1), ...P(x0 + 0.42, y0 + 0.42, z0 + 9), '#6b4428');
    line(ctx, ...P(x0 + 0.42, y0, z0 + 1), ...P(x0 + 0.42, y0 + 0.42, z0 + 9), '#5a371f');
  };
  box(0.08, 0.08, 0);
  box(0.5, 0.08, 0);
  box(0.08, 0.5, 0);
  box(0.5, 0.5, 0);
  if (n > 1) box(0.3, 0.3, 10);
  if (n > 2) box(0.3, 0.3, 20);
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
}

/** Tableau de l'espace de travail : trois colonnes de post-it (à faire, en cours, fait). */
function kanban(variant: number): Sprite {
  const ox = 16, oy = 38;
  const [c, ctx] = canvas(34, oy + 20);
  const P = proj(ox, oy);
  for (const t of [0.15, 0.85]) line(ctx, ...P(t, 0.5, 0), ...P(t, 0.5, 30), '#6f6f78');
  fillPoly(ctx, [P(0.05, 0.5, 12), P(0.95, 0.5, 12), P(0.95, 0.5, 32), P(0.05, 0.5, 32)], '#d8d0c0');
  fillPoly(ctx, [P(0.08, 0.5, 13), P(0.92, 0.5, 13), P(0.92, 0.5, 31), P(0.08, 0.5, 31)], '#fbf8f0');
  const R = rng(variant * 7 + 3);
  const cols = ['#f2d35a', '#7fb0d0', '#9ccf8a'];
  for (let k = 0; k < 3; k++) {
    const a = 0.12 + k * 0.27;
    const m = 1 + Math.floor(R() * 3);
    for (let j = 0; j < m; j++) px(ctx, ...P(a + 0.06, 0.5, 28 - j * 5), cols[k], 4, 3);
  }
  outline(c, '#2b1d16');
  return { img: c, ax: ox, ay: oy };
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
const SHIRTS = ['#c94c4c', '#4c7fc9', '#4cae6a', '#d9a441', '#8e5bb8', '#3fa8a8', '#e07b39', '#6b6b8f', '#b84a7a', '#e9e4d4'];
const PANTS = ['#3b4a6b', '#5a4632', '#2f2f3a', '#6b5a3e', '#4a6b4a', '#6b3b3b'];
const HATS = ['#a33b2b', '#d9a441', '#3b4a6b', '#4cae6a', '#7a5430'];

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
  const shirtD = shade(L.shirt, -0.22), skinD = shade(L.skin, -0.15), hairL = shade(L.hair, 0.18);
  if (facing === 'left') {
    // Jambes.
    const legs: Array<[number, number]> = frame === 1 ? [[4, 0], [9, 0]] : frame === 2 ? [[6, 0], [8, 0]] : [[6, 0], [8, 0]];
    legs.forEach(([x], i) => {
      P(x, 17, i ? shade(L.pants, -0.15) : L.pants, 2, 4);
      P(x - 1, 21, L.shoes, 3, 1);
    });
    // Torse et bras.
    P(5, 11, L.shirt, 6, 6);
    P(5, 16, shirtD, 6, 1);
    const ax = frame === 1 ? 6 : frame === 2 ? 9 : 7;
    P(ax, 11, shirtD, 2, 5);
    P(ax, 16, L.skin, 2, 1);
    // Tête de profil.
    P(7, 10, skinD, 2, 1);
    P(4, 2, L.skin, 7, 8);
    P(3, 6, L.skin, 1, 2);
    P(5, 6, '#2b1d16', 1, 2);
    P(4, 8, skinD, 1, 1);
    hairSide(P, L, hairL);
    return;
  }
  // Face ou dos.
  const lift = (leg: 0 | 1) => (frame === 1 && leg === 0) || (frame === 2 && leg === 1) ? 1 : 0;
  for (const leg of [0, 1] as const) {
    const x = leg ? 8 : 5, up = lift(leg);
    P(x, 17 - up, leg ? shade(L.pants, -0.12) : L.pants, 3, 4);
    P(x, 21 - up, L.shoes, 3, 1);
  }
  P(4, 11, L.shirt, 8, 6);
  P(4, 16, shirtD, 8, 1);
  if (facing === 'down') P(7, 11, shade(L.shirt, 0.15), 2, 2);
  const swing = frame === 1 ? 1 : frame === 2 ? -1 : 0;
  P(3, 11 + swing, shirtD, 1, 5);
  P(3, 16 + swing, L.skin, 1, 1);
  P(12, 11 - swing, shirtD, 1, 5);
  P(12, 16 - swing, L.skin, 1, 1);
  P(7, 10, skinD, 2, 1);
  P(4, 2, L.skin, 8, 8);
  if (facing === 'down') {
    P(6, 6, '#2b1d16', 1, 2);
    P(9, 6, '#2b1d16', 1, 2);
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
    // Chapeau.
    P(3, 3, L.hat, 10, 1);
    P(5, 0, L.hat, 6, 3);
    P(5, 2, shade(L.hat, -0.25), 6, 1);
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
    P(4, 0, h, 1, 1); P(7, 0, h, 1, 1); P(10, 0, h, 1, 1);
    if (back) P(4, 4, h, 8, 3);
  } else {
    if (!back) P(5, 4, h, 2, 1);
    if (back) P(4, 4, h, 8, 4);
  }
}

function hairSide(P: Plot, L: Look, hairL: string) {
  const h = L.hair;
  if (L.hairStyle === 4) {
    P(2, 3, L.hat, 10, 1);
    P(5, 0, L.hat, 6, 3);
    P(5, 2, shade(L.hat, -0.25), 6, 1);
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
  else if (L.hairStyle === 3) { P(5, 0, h, 1, 1); P(8, 0, h, 1, 1); }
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
    return outline(c, '#2b1d16');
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
