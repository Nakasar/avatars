import { TH, TW } from './map';
import { canvas, disc, ellipse, fillPoly, fillPolyFn, line, outline, px, rng, tone, type Ctx, type Pt } from './pixel';
import type { Sprite } from './sprites';

type Proj = (x: number, y: number, z?: number) => Pt;

const OUTLINE = '#0a0d16';
const STEEL_D = '#181d2b';
const STEEL_M = '#2a3347';
const STEEL_L = '#465470';
const CHROME = '#8d9db8';
const CYAN = '#00e5ff';
const CYAN_HI = '#9cf8ff';
const PINK = '#ff2e93';
const AMBER = '#ffaa2b';
const VIOLET = '#a855f7';
const LIME = '#39ff88';
const WALL_H = 48;

function proj(ox: number, oy: number): Proj {
  return (x: number, y: number, z = 0): Pt => [ox + ((x - y) * TW) / 2, oy + ((x + y) * TH) / 2 - z];
}

function shadow(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.globalAlpha = 0.28;
  ellipse(ctx, cx, cy, rx, ry, '#05070d');
  ctx.globalAlpha = 1;
}

function cube(ctx: Ctx, P: Proj, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: string, topCol?: string) {
  fillPoly(ctx, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], tone(c, -0.05));
  fillPoly(ctx, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], tone(c, -0.26));
  fillPoly(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], topCol ?? tone(c, 0.16));
}

const CYBER_ACCENTS = [
  AMBER, CYAN, LIME, VIOLET, PINK, '#2ee8c8', PINK, '#ff4d4d',
  AMBER, CYAN, CYAN, AMBER, PINK, '#2ee8c8',
];

const CYBER_WALLS = [
  '#293042', '#263248', '#223338', '#25213d', '#33273b', '#222e38', '#394054', '#2b303a',
  '#232730', '#1d263d', '#29324a', '#2c313d', '#281f38', '#223140',
];

/** Cloisons & murs intérieurs cyberpunk : acier brossé, bandeaux néon, baies skyline et holo-écrans. */
export function cyberInteriorWall(side: 'x' | 'y', variant: number, wallTone: number): Sprite {
  const ox = side === 'x' ? 6 : 22, oy = WALL_H + 4;
  const [c, ctx] = canvas(28, WALL_H + 22);
  const P = proj(ox, oy);
  const idx = ((wallTone % CYBER_WALLS.length) + CYBER_WALLS.length) % CYBER_WALLS.length;
  const base = CYBER_WALLS[idx];
  const accent = CYBER_ACCENTS[idx];
  const Q = (t: number, z: number): Pt => (side === 'x' ? P(t, 0.25, z) : P(0.25, t, z));
  const T = (a: number, b: number, z = WALL_H): Pt => (side === 'x' ? P(a, b, z) : P(b, a, z));
  const face = side === 'x' ? base : tone(base, -0.18);

  if (variant === 8) {
    // Cloison basse industrielle en coupe avec liseré néon.
    const lowH = 16;
    fillPoly(ctx, [Q(0, 0), Q(1, 0), Q(1, lowH), Q(0, lowH)], tone(face, -0.08));
    line(ctx, ...Q(0.5, 1), ...Q(0.5, lowH - 2), STEEL_D);
    fillPoly(ctx, [T(0, 0, lowH), T(1, 0, lowH), T(1, 0.25, lowH), T(0, 0.25, lowH)], STEEL_L);
    line(ctx, ...Q(0, lowH), ...Q(1, lowH), accent);
    return { img: c, ax: ox, ay: oy };
  }

  if (variant === 9) {
    // Pilier chromé avec tube néon vertical.
    const x0 = side === 'x' ? 0.34 : 0.02, x1 = side === 'x' ? 0.66 : 0.26;
    const y0 = side === 'x' ? 0.02 : 0.34, y1 = side === 'x' ? 0.26 : 0.66;
    cube(ctx, P, x0 - 0.04, y0 - 0.04, x1 + 0.04, y1 + 0.04, 0, 5, STEEL_D);
    cube(ctx, P, x0, y0, x1, y1, 5, 38, STEEL_M);
    cube(ctx, P, x0 - 0.05, y0 - 0.05, x1 + 0.05, y1 + 0.05, 38, 43, STEEL_L);
    const [nx, ny0] = Q(0.5, 8);
    const [, ny1] = Q(0.5, 36);
    line(ctx, nx, ny0, nx, ny1, accent);
    return { img: c, ax: ox, ay: oy };
  }

  fillPolyFn(ctx, [Q(0, 0), Q(1, 0), Q(1, WALL_H), Q(0, WALL_H)], (sx, sy) => {
    const t = side === 'x' ? 0.25 + (sx - ox) / 16 : 0.25 - (sx - ox) / 16;
    const z = oy + (t + 0.25) * 8 - sy;
    let col = face;
    if (z < 12) col = tone(face, -0.18);
    if (Math.floor(z) === 12 || Math.floor(z) === 30) col = STEEL_D;
    if (t < 0.06 || t > 0.94) col = STEEL_D;
    if (z > WALL_H - 3) col = tone(col, -0.2);
    return col;
  });
  // Liseré néon le long du soubassement.
  line(ctx, ...Q(0.05, 13), ...Q(0.95, 13), accent);
  fillPoly(ctx, [T(0, 0), T(1, 0), T(1, 0.25), T(0, 0.25)], STEEL_D);

  if (variant === 1) {
    // Grande baie vitrée donnant sur la skyline néon !
    fillPoly(ctx, [Q(0.12, 18), Q(0.88, 18), Q(0.88, 42), Q(0.12, 42)], STEEL_D);
    fillPoly(ctx, [Q(0.18, 20), Q(0.82, 20), Q(0.82, 40), Q(0.18, 40)], '#101830');
    // Petits gratte-ciel lumineux dans la nuit.
    fillPoly(ctx, [Q(0.22, 20), Q(0.42, 20), Q(0.42, 33), Q(0.22, 33)], '#1b2848');
    fillPoly(ctx, [Q(0.5, 20), Q(0.76, 20), Q(0.76, 36), Q(0.5, 36)], '#212e54');
    px(ctx, ...Q(0.3, 30), PINK, 2, 2);
    px(ctx, ...Q(0.62, 32), CYAN, 2, 2);
    px(ctx, ...Q(0.66, 26), AMBER, 2, 1);
    line(ctx, ...Q(0.18, 20), ...Q(0.82, 20), accent);
  } else if (variant === 2) {
    // Holo-affiche néon verticale !
    fillPoly(ctx, [Q(0.18, 19), Q(0.82, 19), Q(0.82, 42), Q(0.18, 42)], '#111626');
    line(ctx, ...Q(0.18, 42), ...Q(0.82, 42), accent);
    line(ctx, ...Q(0.18, 19), ...Q(0.82, 19), accent);
    fillPoly(ctx, [Q(0.28, 24), Q(0.72, 24), Q(0.72, 37), Q(0.28, 37)], idx % 2 ? PINK : CYAN);
    px(ctx, ...Q(0.5, 32), '#ffffff', 3, 3);
  } else if (variant === 3) {
    // Tube néon mural lumineux !
    const [tx, ty] = Q(0.5, 30);
    px(ctx, tx - 2, ty - 7, STEEL_D, 4, 12);
    px(ctx, tx - 1, ty - 6, accent, 2, 10);
    px(ctx, tx, ty - 5, '#ffffff', 1, 8);
  } else if (variant === 4) {
    // Panneau d'équipement cyberdeck & câbles !
    fillPoly(ctx, [Q(0.16, 22), Q(0.84, 22), Q(0.84, 39), Q(0.16, 39)], STEEL_D);
    line(ctx, ...Q(0.24, 26), ...Q(0.76, 35), CHROME);
    line(ctx, ...Q(0.24, 35), ...Q(0.76, 26), accent);
    px(ctx, ...Q(0.5, 31), CYAN_HI, 3, 3);
  } else if (variant === 5) {
    // Moniteur holographique de carte du secteur !
    fillPoly(ctx, [Q(0.12, 23), Q(0.88, 23), Q(0.88, 41), Q(0.12, 41)], STEEL_D);
    fillPoly(ctx, [Q(0.18, 25), Q(0.82, 25), Q(0.82, 39), Q(0.18, 39)], '#0d2638');
    line(ctx, ...Q(0.22, 32), ...Q(0.78, 32), CYAN);
    line(ctx, ...Q(0.5, 26), ...Q(0.5, 38), CYAN);
    px(ctx, ...Q(0.64, 35), PINK, 2, 2);
  } else if (variant === 6) {
    // Étagère lumineuse de fioles synth & stim-packs !
    line(ctx, ...Q(0.14, 27), ...Q(0.86, 27), CHROME);
    for (const [u, col] of [[0.26, PINK], [0.5, CYAN], [0.74, LIME]] as const) {
      const [fx, fy] = Q(u, 29);
      px(ctx, fx - 1, fy - 4, col, 3, 4);
      px(ctx, fx, fy - 5, '#ffffff', 1, 1);
    }
  } else if (variant === 7) {
    // Horloge digitale holographique !
    const [cx, cy] = Q(0.5, 32);
    px(ctx, cx - 7, cy - 4, STEEL_D, 14, 8);
    px(ctx, cx - 6, cy - 3, '#0e1b2c', 12, 6);
    px(ctx, cx - 4, cy - 1, CYAN_HI, 3, 2);
    px(ctx, cx, cy - 1, PINK, 1, 2);
    px(ctx, cx + 2, cy - 1, CYAN_HI, 3, 2);
  }

  return { img: c, ax: ox, ay: oy };
}

export function cyberFloorSlabColors(): [string, string] {
  return ['#1e2538', '#111624'];
}

/** Baie de serveurs / rack lumineux (remplace shelf). */
export function cyberShelf(variant: number): Sprite {
  const ox = 18, oy = 46;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  const R = rng(variant * 19 + 5);
  cube(ctx, P, 0.06, 0.04, 1.94, 0.62, 0, 40, '#222a3d', '#3a4663');
  fillPoly(ctx, [P(0.14, 0.62, 4), P(1.86, 0.62, 4), P(1.86, 0.62, 37), P(0.14, 0.62, 37)], '#101521');
  const leds = [CYAN, PINK, LIME, AMBER, VIOLET];
  for (let row = 0; row < 5; row++) {
    const z = 7 + row * 6;
    line(ctx, ...P(0.16, 0.62, z), ...P(1.84, 0.62, z), '#2c3752');
    for (let k = 0; k < 6; k++) {
      if (R() < 0.25) continue;
      const [lx, ly] = P(0.24 + k * 0.27, 0.62, z + 2);
      px(ctx, lx, ly, leds[Math.floor(R() * leds.length)], 2, 1);
    }
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Station hacker multi-écrans (remplace desk). */
export function cyberDesk(variant: number): Sprite {
  const ox = 32, oy = 32;
  const [c, ctx] = canvas(54, oy + 32);
  const P = proj(ox, oy);
  const acc = [CYAN, PINK, LIME, VIOLET][variant % 4];
  for (const [x, y] of [[0.1, 0.1], [0.85, 0.1], [0.1, 1.85], [0.85, 1.85]] as const)
    cube(ctx, P, x, y, x + 0.09, y + 0.09, 0, 12, STEEL_D);
  cube(ctx, P, 0.06, 0.06, 0.94, 1.94, 11, 14, STEEL_M, STEEL_L);
  line(ctx, ...P(0.94, 0.1, 12), ...P(0.94, 1.9, 12), acc);
  // Double moniteur incurvé lumineux !
  for (const y0 of [0.22, 1.05]) {
    fillPoly(ctx, [P(0.32, y0, 15), P(0.32, y0 + 0.68, 15), P(0.32, y0 + 0.68, 24), P(0.32, y0, 24)], STEEL_D);
    fillPoly(ctx, [P(0.34, y0 + 0.06, 16), P(0.34, y0 + 0.62, 16), P(0.34, y0 + 0.62, 23), P(0.34, y0 + 0.06, 23)], acc);
    px(ctx, ...P(0.35, y0 + 0.34, 21), '#ffffff', 3, 1);
  }
  // Clavier rétroéclairé.
  fillPoly(ctx, [P(0.62, 0.55, 14), P(0.84, 0.55, 14), P(0.84, 1.35, 14), P(0.62, 1.35, 14)], STEEL_D);
  line(ctx, ...P(0.72, 0.65, 15), ...P(0.72, 1.25, 15), acc);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Capsule-lit / couchette cyber (remplace bed). */
export function cyberBed(variant: number): Sprite {
  const ox = 32, oy = 32;
  const [c, ctx] = canvas(54, oy + 32);
  const P = proj(ox, oy);
  const quilt = [CYAN, PINK, LIME, VIOLET, AMBER, '#2ee8c8'][variant % 6];
  cube(ctx, P, 0.06, 0.06, 0.94, 1.94, 0, 7, STEEL_M, STEEL_L);
  cube(ctx, P, 0.06, 0.04, 0.94, 0.24, 7, 20, STEEL_D, CHROME);
  line(ctx, ...P(0.12, 0.24, 17), ...P(0.88, 0.24, 17), quilt);
  cube(ctx, P, 0.14, 0.24, 0.86, 0.68, 7, 11, '#d8e4f5', '#f2f7ff');
  cube(ctx, P, 0.1, 0.68, 0.9, 1.88, 7, 11, tone(quilt, -0.35), tone(quilt, -0.15));
  line(ctx, ...P(0.1, 0.72, 11), ...P(0.9, 0.72, 11), quilt);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Réacteur plasma / four industriel cyber (remplace furnace). */
export function cyberFurnace(variant: number): Sprite {
  const ox = 18, oy = 56;
  const [c, ctx] = canvas(64, oy + 30);
  const P = proj(ox, oy);
  const core = variant % 2 ? CYAN : AMBER;
  cube(ctx, P, 0.35, 0.04, 1.65, 0.45, 28, 52, STEEL_M, STEEL_L);
  cube(ctx, P, 0.04, 0.04, 1.96, 0.76, 0, 28, '#262d3d', '#3e4a63');
  fillPoly(ctx, [P(0.32, 0.76, 4), P(1.68, 0.76, 4), P(1.68, 0.76, 22), P(0.32, 0.76, 22)], '#0d121f');
  fillPoly(ctx, [P(0.45, 0.76, 6), P(1.55, 0.76, 6), P(1.55, 0.76, 20), P(0.45, 0.76, 20)], core);
  fillPoly(ctx, [P(0.75, 0.76, 9), P(1.25, 0.76, 9), P(1.25, 0.76, 17), P(0.75, 0.76, 17)], '#ffffff');
  for (const z of [10, 15]) line(ctx, ...P(0.32, 0.76, z), ...P(1.68, 0.76, z), STEEL_D);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Foyer thermique / cheminée holographique (remplace hearth). */
export function cyberHearth(): Sprite {
  const ox = 18, oy = 52;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.45, 0.02, 1.55, 0.4, 24, 48, STEEL_M);
  cube(ctx, P, 0.08, 0.04, 1.92, 0.7, 0, 24, '#2d364a', '#485573');
  fillPoly(ctx, [P(0.4, 0.7, 3), P(1.6, 0.7, 3), P(1.6, 0.7, 17), P(0.4, 0.7, 17)], '#101524');
  fillPoly(ctx, [P(0.55, 0.7, 4), P(1.45, 0.7, 4), P(1.25, 0.7, 14), P(0.75, 0.7, 14)], '#ff6a24');
  fillPoly(ctx, [P(0.78, 0.7, 5), P(1.22, 0.7, 5), P(1.0, 0.7, 12)], '#ffe375');
  line(ctx, ...P(0.1, 0.7, 23), ...P(1.9, 0.7, 23), CYAN);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Comptoir synth-cuisine / console d'office (remplace counter). */
export function cyberCounter(): Sprite {
  const ox = 18, oy = 32;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.06, 0.06, 1.94, 0.74, 0, 15, STEEL_M, '#556585');
  line(ctx, ...P(0.08, 0.74, 13), ...P(1.92, 0.74, 13), CYAN);
  // Machine à café néon + holo-plateau.
  cube(ctx, P, 0.25, 0.14, 0.75, 0.56, 15, 24, STEEL_D, CHROME);
  px(ctx, ...P(0.5, 0.56, 21), PINK, 3, 2);
  px(ctx, ...P(1.35, 0.42, 17), CYAN_HI, 4, 2);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Arrière-bar néon garni de synth-bouteilles fluorescentes (remplace barback). */
export function cyberBarback(variant: number): Sprite {
  const ox = 18, oy = 50;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.05, 0.04, 1.95, 0.56, 0, 40, '#1e1930', '#382f54');
  line(ctx, ...P(0.1, 0.56, 39), ...P(1.9, 0.56, 39), variant % 2 ? CYAN : PINK);
  fillPoly(ctx, [P(0.14, 0.56, 14), P(1.86, 0.56, 14), P(1.86, 0.56, 36), P(0.14, 0.56, 36)], '#0d0b1a');
  line(ctx, ...P(0.14, 0.56, 25), ...P(1.86, 0.56, 25), CYAN);
  const cols = [CYAN, PINK, LIME, AMBER, VIOLET, '#ff5c5c'];
  for (let row = 0; row < 2; row++) {
    const bz = row === 0 ? 15 : 26;
    for (let i = 0; i < 8; i++) {
      const [bx, by] = P(0.22 + i * 0.21, 0.56, bz);
      const col = cols[(i + row * 2 + variant) % cols.length];
      px(ctx, bx - 1, by - 5, col, 3, 5);
      px(ctx, bx, by - 7, '#ffffff', 1, 2);
    }
  }
  cube(ctx, P, 0.04, 0.04, 1.96, 0.62, 0, 13, STEEL_M, STEEL_L);
  line(ctx, ...P(0.06, 0.62, 12), ...P(1.94, 0.62, 12), PINK);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Comptoir modulaire chromé & rétroéclairé néon (remplace barcounter). */
export function cyberBarcounter(variant: number): Sprite {
  const ox = 17, oy = 26;
  const [c, ctx] = canvas(34, oy + 20);
  const P = proj(ox, oy);
  const acc = variant % 2 ? PINK : CYAN;
  cube(ctx, P, 0.02, 0.02, 0.98, 0.98, 0, 14, '#242c40', '#445373');
  line(ctx, ...P(0.06, 0.98, 12), ...P(0.94, 0.98, 12), acc);
  line(ctx, ...P(0.06, 0.98, 3), ...P(0.94, 0.98, 3), CHROME);
  if (variant % 4 === 1) {
    fillPoly(ctx, [P(0.24, 0.28, 14), P(0.76, 0.28, 14), P(0.76, 0.72, 14), P(0.24, 0.72, 14)], '#0d2638');
    line(ctx, ...P(0.32, 0.5, 15), ...P(0.68, 0.5, 15), CYAN_HI);
  } else if (variant % 4 === 2) {
    const [lx, ly] = P(0.5, 0.5, 15);
    px(ctx, lx - 1, ly - 5, CYAN, 3, 5);
    px(ctx, lx, ly - 4, '#ffffff', 1, 3);
  } else if (variant % 4 === 3) {
    const [bx, by] = P(0.5, 0.5, 15);
    px(ctx, bx - 2, by - 3, PINK, 4, 3);
    px(ctx, bx - 1, by - 4, '#ffffff', 2, 1);
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Chambre forte biométrique quantique (remplace vault). */
export function cyberVault(): Sprite {
  const ox = 18, oy = 46;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.14, 0.06, 1.86, 0.86, 0, 34, '#293245', '#4c5b7a');
  fillPoly(ctx, [P(0.28, 0.86, 3), P(1.72, 0.86, 3), P(1.72, 0.86, 31), P(0.28, 0.86, 31)], STEEL_D);
  fillPoly(ctx, [P(0.36, 0.86, 5), P(1.64, 0.86, 5), P(1.64, 0.86, 29), P(0.36, 0.86, 29)], '#354159');
  const [wx, wy] = P(1.02, 0.86, 17);
  disc(ctx, wx, wy, 6, CYAN);
  disc(ctx, wx, wy, 4, STEEL_D);
  disc(ctx, wx, wy, 2, CYAN_HI);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Table de carte holographique 3D (remplace maptable). */
export function cyberMaptable(): Sprite {
  const ox = 18, oy = 34;
  const [c, ctx] = canvas(64, oy + 26);
  const P = proj(ox, oy);
  cube(ctx, P, 0.06, 0.08, 1.94, 0.92, 0, 12, STEEL_M, STEEL_L);
  fillPoly(ctx, [P(0.14, 0.16, 12), P(1.86, 0.16, 12), P(1.86, 0.84, 12), P(0.14, 0.84, 12)], '#0c2638');
  // Mini-immeubles holographiques flottant au-dessus de la table !
  for (const [hx, hz, col] of [[0.55, 8, CYAN], [1.0, 13, CYAN_HI], [1.45, 9, PINK]] as const) {
    const [px0, py0] = P(hx, 0.5, 13);
    px(ctx, px0 - 2, py0 - hz, col, 4, hz);
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Sphère neuronale / holo-globe flottant (remplace orrery). */
export function cyberOrrery(): Sprite {
  const [c, ctx] = canvas(34, 46);
  const cx = 17, base = 39;
  shadow(ctx, cx, base, 9, 4);
  px(ctx, cx - 5, base - 7, STEEL_M, 10, 7);
  px(ctx, cx - 4, base - 8, CYAN, 8, 1);
  ellipse(ctx, cx, base - 23, 12, 5, CYAN);
  ellipse(ctx, cx, base - 23, 8, 9, PINK);
  disc(ctx, cx, base - 23, 5, CYAN_HI);
  disc(ctx, cx - 1, base - 24, 2, '#ffffff');
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Pylône néon flottant (remplace brazier). */
export function cyberBrazier(variant: number): Sprite {
  const [c, ctx] = canvas(24, 38);
  const cx = 12, base = 32;
  const col = variant % 2 ? CYAN : PINK;
  shadow(ctx, cx, base, 6, 3);
  px(ctx, cx - 4, base - 5, STEEL_M, 8, 5);
  px(ctx, cx - 2, base - 20, STEEL_D, 4, 15);
  px(ctx, cx - 2, base - 26, col, 4, 10);
  px(ctx, cx - 1, base - 25, '#ffffff', 2, 8);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Cuve bio-synthèse lumineuse (remplace cauldron). */
export function cyberCauldron(variant: number): Sprite {
  const [c, ctx] = canvas(30, 34);
  const cx = 15, base = 28;
  const col = variant % 2 ? VIOLET : LIME;
  shadow(ctx, cx, base, 9, 4);
  px(ctx, cx - 7, base - 16, STEEL_M, 14, 16);
  px(ctx, cx - 5, base - 14, col, 10, 11);
  px(ctx, cx - 3, base - 12, '#ffffff', 2, 6);
  ellipse(ctx, cx, base - 16, 7, 3, CHROME);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Estrade de commandement cyber (remplace dais). */
export function cyberDais(): Sprite {
  const ox = 18, oy = 38;
  const [c, ctx] = canvas(96, oy + 36);
  const P = proj(ox, oy);
  cube(ctx, P, 0.06, 0.04, 2.94, 0.96, 0, 6, STEEL_M, STEEL_L);
  line(ctx, ...P(0.08, 0.96, 5), ...P(2.92, 0.96, 5), CYAN);
  cube(ctx, P, 0.95, 0.14, 2.05, 0.84, 6, 20, STEEL_D, '#3c4a6b');
  fillPoly(ctx, [P(1.1, 0.24, 20), P(1.9, 0.24, 20), P(1.9, 0.74, 24), P(1.1, 0.74, 24)], CYAN);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Grande table futuriste (remplace longtable). */
export function cyberLongtable(variant: number): Sprite {
  const ox = 18, oy = 32;
  const [c, ctx] = canvas(64, oy + 26);
  const P = proj(ox, oy);
  const acc = variant === 1 ? CYAN : variant === 2 ? LIME : PINK;
  for (const [x, y] of [[0.14, 0.14], [1.82, 0.14], [0.14, 0.82], [1.82, 0.82]] as const)
    cube(ctx, P, x, y, x + 0.1, y + 0.1, 0, 12, STEEL_D);
  cube(ctx, P, 0.06, 0.08, 1.94, 0.92, 10, 14, STEEL_M, '#3d4c6b');
  line(ctx, ...P(0.08, 0.92, 12), ...P(1.92, 0.92, 12), acc);
  fillPoly(ctx, [P(0.24, 0.28, 14), P(1.76, 0.28, 14), P(1.76, 0.72, 14), P(0.24, 0.72, 14)], '#102638');
  px(ctx, ...P(0.6, 0.5, 16), acc, 4, 2);
  px(ctx, ...P(1.35, 0.5, 16), '#ffffff', 3, 2);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Table ronde chromée & néon (remplace table). */
export function cyberTable(variant: number): Sprite {
  const [c, ctx] = canvas(30, 28);
  const cx = 15, base = 22;
  const acc = [CYAN, PINK, LIME, AMBER][variant % 4];
  shadow(ctx, cx, base, 9, 4);
  px(ctx, cx - 2, base - 9, STEEL_D, 4, 9);
  ellipse(ctx, cx, base - 10, 10, 5, STEEL_M);
  ellipse(ctx, cx, base - 11, 9, 4, '#3e4e6e');
  ellipse(ctx, cx, base - 11, 4, 2, acc);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Tabouret chromé de cyber-bar (remplace stool). */
export function cyberStool(variant: number): Sprite {
  const [c, ctx] = canvas(22, 24);
  const cx = 11, base = 19;
  const cols = [PINK, CYAN, AMBER, VIOLET];
  shadow(ctx, cx, base, 6, 3);
  px(ctx, cx - 1, base - 8, CHROME, 2, 8);
  ellipse(ctx, cx, base - 1, 4, 2, STEEL_M);
  ellipse(ctx, cx, base - 9, 5, 3, cols[variant % cols.length]);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Fauteuil ergonomique cyber (remplace chair). */
export function cyberChair(variant: number): Sprite {
  const [c, ctx] = canvas(26, 30);
  const cx = 13, base = 24;
  const cols = [PINK, CYAN, LIME, VIOLET];
  const col = cols[variant % cols.length];
  shadow(ctx, cx, base, 8, 4);
  px(ctx, cx - 2, base - 6, CHROME, 4, 6);
  px(ctx, cx - 6, base - 18, STEEL_M, 12, 11);
  px(ctx, cx - 5, base - 17, col, 10, 8);
  px(ctx, cx - 6, base - 9, STEEL_L, 12, 4);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Bac hydroponique lumineux (remplace plant). */
export function cyberPlant(variant: number): Sprite {
  const [c, ctx] = canvas(24, 34);
  const cx = 12, base = 28;
  shadow(ctx, cx, base, 7, 3);
  px(ctx, cx - 5, base - 8, STEEL_M, 10, 8);
  px(ctx, cx - 5, base - 7, variant % 2 ? PINK : CYAN, 10, 1);
  disc(ctx, cx, base - 14, 6, '#1f7a5c');
  disc(ctx, cx - 2, base - 16, 4, LIME);
  if (variant % 2) px(ctx, cx + 2, base - 15, PINK, 2, 2);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Caisson de données / conteneur tech (remplace chest, barrel, rack, anvil, books). */
export function cyberProp(kind: 'chest' | 'barrel' | 'rack' | 'anvil' | 'books', variant: number): Sprite {
  if (kind === 'rack') {
    const [c, ctx] = canvas(28, 38);
    const cx = 14, base = 32;
    shadow(ctx, cx, base, 8, 3);
    px(ctx, cx - 7, base - 24, STEEL_M, 14, 24);
    px(ctx, cx - 5, base - 22, STEEL_D, 10, 20);
    for (let y = 0; y < 3; y++) px(ctx, cx - 4, base - 20 + y * 6, y === 1 ? PINK : CYAN, 8, 2);
    outline(c, OUTLINE);
    return { img: c, ax: cx, ay: base };
  }
  if (kind === 'anvil') {
    const [c, ctx] = canvas(34, 34);
    const cx = 17, base = 28;
    shadow(ctx, cx, base, 10, 4);
    px(ctx, cx - 7, base - 10, STEEL_M, 14, 10);
    px(ctx, cx - 9, base - 16, CHROME, 18, 6);
    px(ctx, cx - 5, base - 14, CYAN, 10, 2);
    outline(c, OUTLINE);
    return { img: c, ax: cx, ay: base };
  }
  if (kind === 'barrel') {
    const [c, ctx] = canvas(22, 30);
    const cx = 11, base = 24;
    shadow(ctx, cx, base, 7, 3);
    px(ctx, cx - 5, base - 15, variant % 2 ? '#29576e' : '#6e3629', 10, 15);
    ellipse(ctx, cx, base - 15, 5, 2, CHROME);
    px(ctx, cx - 5, base - 9, variant % 2 ? CYAN : AMBER, 10, 2);
    outline(c, OUTLINE);
    return { img: c, ax: cx, ay: base };
  }
  if (kind === 'books') {
    const [c, ctx] = canvas(24, 28);
    const cx = 12, base = 22;
    shadow(ctx, cx, base, 7, 3);
    px(ctx, cx - 5, base - 12, STEEL_M, 10, 12);
    px(ctx, cx - 4, base - 10, CYAN, 8, 2);
    px(ctx, cx - 4, base - 6, PINK, 8, 2);
    outline(c, OUTLINE);
    return { img: c, ax: cx, ay: base };
  }
  // chest -> caisse blindée verrouillée néon.
  const [c, ctx] = canvas(28, 28);
  const cx = 14, base = 22;
  shadow(ctx, cx, base, 9, 4);
  px(ctx, cx - 8, base - 12, STEEL_M, 16, 12);
  px(ctx, cx - 8, base - 8, STEEL_D, 16, 2);
  px(ctx, cx - 2, base - 9, variant % 2 ? CYAN : AMBER, 4, 4);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Postes de ressources cyberpunk : cyber-établi, holo-terminal, console auto, cargo, holo-kanban. */
export function cyberStation(kind: 'workbench' | 'lectern' | 'board' | 'crates' | 'kanban', variant: number): Sprite {
  if (kind === 'workbench') {
    const ox = 17, oy = 32;
    const [c, ctx] = canvas(36, oy + 20);
    const P = proj(ox, oy);
    cube(ctx, P, 0.08, 0.14, 0.92, 0.86, 0, 13, STEEL_M, '#4c5b7a');
    line(ctx, ...P(0.1, 0.86, 11), ...P(0.9, 0.86, 11), AMBER);
    const col = [CYAN, PINK, LIME, AMBER][variant % 4];
    fillPoly(ctx, [P(0.2, 0.25, 14), P(0.8, 0.25, 14), P(0.8, 0.75, 22), P(0.2, 0.75, 22)], col);
    outline(c, OUTLINE);
    return { img: c, ax: ox, ay: oy };
  }
  if (kind === 'lectern') {
    const ox = 17, oy = 34;
    const [c, ctx] = canvas(34, oy + 18);
    const P = proj(ox, oy);
    cube(ctx, P, 0.3, 0.3, 0.7, 0.7, 0, 15, STEEL_M, CHROME);
    fillPoly(ctx, [P(0.14, 0.22, 16), P(0.86, 0.22, 16), P(0.86, 0.78, 24), P(0.14, 0.78, 24)], '#0d2638');
    line(ctx, ...P(0.22, 0.4, 19), ...P(0.78, 0.4, 19), CYAN_HI);
    line(ctx, ...P(0.22, 0.6, 21), ...P(0.65, 0.6, 21), CYAN);
    outline(c, OUTLINE);
    return { img: c, ax: ox, ay: oy };
  }
  if (kind === 'board' || kind === 'kanban') {
    const ox = 17, oy = 40;
    const [c, ctx] = canvas(36, oy + 20);
    const P = proj(ox, oy);
    const acc = kind === 'board' ? [LIME, AMBER, '#8b9bb8', '#ff4d4d'][variant % 4] : CYAN;
    for (const t of [0.18, 0.82]) line(ctx, ...P(t, 0.5, 0), ...P(t, 0.5, 30), CHROME);
    fillPoly(ctx, [P(0.06, 0.5, 11), P(0.94, 0.5, 11), P(0.94, 0.5, 32), P(0.06, 0.5, 32)], '#0c1c2e');
    line(ctx, ...P(0.06, 0.5, 32), ...P(0.94, 0.5, 32), acc);
    line(ctx, ...P(0.06, 0.5, 11), ...P(0.94, 0.5, 11), acc);
    for (let k = 0; k < 3; k++) {
      const [px0, py0] = P(0.2 + k * 0.26, 0.5, 25 - (k % 2) * 5);
      px(ctx, px0 - 2, py0, k === 1 ? PINK : acc, 5, 4);
    }
    outline(c, OUTLINE);
    return { img: c, ax: ox, ay: oy };
  }
  // crates -> caisses cargo scellées au néon.
  const ox = 17, oy = 42;
  const [c, ctx] = canvas(36, oy + 20);
  const P = proj(ox, oy);
  const n = 1 + (variant % 3);
  const box = (x0: number, y0: number, z0: number, acc: string) => {
    cube(ctx, P, x0, y0, x0 + 0.44, y0 + 0.44, z0, z0 + 10, '#36435c', '#546687');
    line(ctx, ...P(x0 + 0.06, y0 + 0.44, z0 + 7), ...P(x0 + 0.38, y0 + 0.44, z0 + 7), acc);
  };
  box(0.06, 0.06, 0, CYAN);
  box(0.5, 0.06, 0, AMBER);
  box(0.06, 0.5, 0, AMBER);
  box(0.5, 0.5, 0, CYAN);
  if (n > 1) box(0.28, 0.28, 10, PINK);
  if (n > 2) box(0.28, 0.28, 20, LIME);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}
