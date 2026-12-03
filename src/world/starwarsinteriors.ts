import { TH, TW } from './map';
import { canvas, disc, ellipse, fillPoly, fillPolyFn, line, outline, px, rng, tone, type Ctx, type Pt } from './pixel';
import type { Sprite } from './sprites';

type Proj = (x: number, y: number, z?: number) => Pt;

const OUTLINE = '#1b1612';
const DURA_D = '#262b33';
const DURA_M = '#464f5e';
const DURA_L = '#738094';
const CHROME = '#b6c1cf';
const GOLD = '#f0c040';
const HOLO = '#38d4ff';
const HOLO_HI = '#bff6ff';
const REBEL = '#e86f2c';
const RED = '#d9382e';
const KYBER_G = '#38e882';
const AMBER = '#ffaa3b';
const WALL_H = 48;

function proj(ox: number, oy: number): Proj {
  return (x: number, y: number, z = 0): Pt => [ox + ((x - y) * TW) / 2, oy + ((x + y) * TH) / 2 - z];
}

function shadow(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.globalAlpha = 0.25;
  ellipse(ctx, cx, cy, rx, ry, '#140f0a');
  ctx.globalAlpha = 1;
}

function cube(ctx: Ctx, P: Proj, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: string, topCol?: string) {
  fillPoly(ctx, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], tone(c, -0.04));
  fillPoly(ctx, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], tone(c, -0.22));
  fillPoly(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], topCol ?? tone(c, 0.14));
}

// 0..7 maisons d'agents, 8 atelier droïde, 9 archives Jedi, 10 commandement, 11 hangar, 12 cantina, 13 ferme/domaine.
const SW_WALLS = [
  '#d8c19b', '#6d7582', '#d2c8a8', '#c49b6c', '#d4b387', '#c9d2dc', '#e3d6be', '#434b59',
  '#59514a', '#cfc2a6', '#7b8594', '#636870', '#c9a173', '#dfd3bc',
];

const SW_ACCENTS = [
  AMBER, RED, KYBER_G, HOLO, REBEL, REBEL, GOLD, RED,
  REBEL, HOLO, REBEL, GOLD, AMBER, '#2c7d78',
];

/** Cloisons & murs intérieurs Star Wars : cloisons de vaisseau, adobe, panneaux lumineux Death Star et hublots spatiaux. */
export function starwarsInteriorWall(side: 'x' | 'y', variant: number, wallTone: number): Sprite {
  const ox = side === 'x' ? 6 : 22, oy = WALL_H + 4;
  const [c, ctx] = canvas(28, WALL_H + 22);
  const P = proj(ox, oy);
  const idx = ((wallTone % SW_WALLS.length) + SW_WALLS.length) % SW_WALLS.length;
  const base = SW_WALLS[idx];
  const accent = SW_ACCENTS[idx];
  const Q = (t: number, z: number): Pt => (side === 'x' ? P(t, 0.25, z) : P(0.25, t, z));
  const T = (a: number, b: number, z = WALL_H): Pt => (side === 'x' ? P(a, b, z) : P(b, a, z));
  const face = side === 'x' ? base : tone(base, -0.17);

  if (variant === 8) {
    // Cloison basse blindée en coupe avec bande de faction.
    const lowH = 16;
    fillPoly(ctx, [Q(0, 0), Q(1, 0), Q(1, lowH), Q(0, lowH)], tone(face, -0.06));
    line(ctx, ...Q(0.5, 1), ...Q(0.5, lowH - 2), DURA_D);
    fillPoly(ctx, [T(0, 0, lowH), T(1, 0, lowH), T(1, 0.25, lowH), T(0, 0.25, lowH)], DURA_L);
    line(ctx, ...Q(0, lowH), ...Q(1, lowH), accent);
    return { img: c, ax: ox, ay: oy };
  }

  if (variant === 9) {
    // Pilier cannelé du Temple Jedi / colonne structurale de vaisseau avec bandeau lumineux.
    const x0 = side === 'x' ? 0.34 : 0.02, x1 = side === 'x' ? 0.66 : 0.26;
    const y0 = side === 'x' ? 0.02 : 0.34, y1 = side === 'x' ? 0.26 : 0.66;
    cube(ctx, P, x0 - 0.04, y0 - 0.04, x1 + 0.04, y1 + 0.04, 0, 5, DURA_D);
    cube(ctx, P, x0, y0, x1, y1, 5, 38, idx === 9 ? '#d9c6a3' : DURA_M);
    cube(ctx, P, x0 - 0.05, y0 - 0.05, x1 + 0.05, y1 + 0.05, 38, 43, idx === 9 ? GOLD : DURA_L);
    const [nx, ny0] = Q(0.5, 9);
    const [, ny1] = Q(0.5, 35);
    line(ctx, nx, ny0, nx, ny1, idx === 9 ? HOLO : accent);
    return { img: c, ax: ox, ay: oy };
  }

  fillPolyFn(ctx, [Q(0, 0), Q(1, 0), Q(1, WALL_H), Q(0, WALL_H)], (sx, sy) => {
    const t = side === 'x' ? 0.25 + (sx - ox) / 16 : 0.25 - (sx - ox) / 16;
    const z = oy + (t + 0.25) * 8 - sy;
    let col = face;
    if (z < 11) col = tone(face, -0.18);
    if (Math.floor(z) === 11 || Math.floor(z) === 32) col = tone(face, -0.28);
    if (t < 0.06 || t > 0.94) col = tone(face, -0.25);
    if (z > WALL_H - 3) col = tone(col, -0.16);
    return col;
  });
  line(ctx, ...Q(0.05, 12), ...Q(0.95, 12), accent);
  fillPoly(ctx, [T(0, 0), T(1, 0), T(1, 0.25), T(0, 0.25)], DURA_D);

  if (variant === 1) {
    // Hublot octogonal donnant sur l'espace étoilé & les soleils jumeaux de Tatooine !
    fillPoly(ctx, [Q(0.12, 18), Q(0.88, 18), Q(0.88, 41), Q(0.12, 41)], DURA_D);
    fillPoly(ctx, [Q(0.18, 20), Q(0.82, 20), Q(0.82, 39), Q(0.18, 39)], '#10182b');
    // Horizon sable + 2 soleils jumeaux + étoiles !
    fillPoly(ctx, [Q(0.18, 20), Q(0.82, 20), Q(0.82, 25), Q(0.18, 25)], '#c78d52');
    px(ctx, ...Q(0.35, 31), '#ffe699', 2, 2);
    px(ctx, ...Q(0.56, 28), '#ff9c59', 2, 2);
    px(ctx, ...Q(0.7, 36), '#ffffff', 1, 1);
    px(ctx, ...Q(0.28, 36), '#b5e8ff', 1, 1);
  } else if (variant === 2) {
    // Avis de recherche / affiche Aurebesh encadrée.
    fillPoly(ctx, [Q(0.2, 19), Q(0.8, 19), Q(0.8, 41), Q(0.2, 41)], DURA_D);
    fillPoly(ctx, [Q(0.26, 21), Q(0.74, 21), Q(0.74, 39), Q(0.26, 39)], '#e5cfa3');
    px(ctx, ...Q(0.5, 33), accent, 4, 4);
    line(ctx, ...Q(0.32, 25), ...Q(0.68, 25), DURA_D);
  } else if (variant === 3) {
    // Panneau lumineux emblématique style Étoile de la Mort / couloir impérial !
    const [tx, ty] = Q(0.5, 30);
    px(ctx, tx - 3, ty - 8, DURA_D, 6, 15);
    for (let dy = -6; dy <= 4; dy += 3) {
      px(ctx, tx - 2, ty + dy, idx === 9 ? HOLO_HI : '#fff3cf', 4, 2);
    }
  } else if (variant === 4) {
    // Râtelier mural de sabres laser croisés !
    fillPoly(ctx, [Q(0.18, 22), Q(0.82, 22), Q(0.82, 39), Q(0.18, 39)], DURA_D);
    line(ctx, ...Q(0.24, 25), ...Q(0.76, 36), HOLO);
    line(ctx, ...Q(0.24, 36), ...Q(0.76, 25), KYBER_G);
    px(ctx, ...Q(0.26, 26), CHROME, 2, 2);
    px(ctx, ...Q(0.26, 35), CHROME, 2, 2);
  } else if (variant === 5) {
    // Carte galactique d'hyperespace lumineuse !
    fillPoly(ctx, [Q(0.12, 22), Q(0.88, 22), Q(0.88, 41), Q(0.12, 41)], DURA_D);
    fillPoly(ctx, [Q(0.18, 24), Q(0.82, 24), Q(0.82, 39), Q(0.18, 39)], '#0b2238');
    line(ctx, ...Q(0.24, 28), ...Q(0.74, 35), HOLO);
    line(ctx, ...Q(0.28, 36), ...Q(0.72, 27), '#22749e');
    px(ctx, ...Q(0.5, 32), GOLD, 2, 2);
    px(ctx, ...Q(0.7, 35), REBEL, 2, 2);
  } else if (variant === 6) {
    // Étagère à lait bleu, épices & cristaux Kyber !
    line(ctx, ...Q(0.14, 27), ...Q(0.86, 27), CHROME);
    for (const [u, col] of [[0.26, HOLO], [0.5, AMBER], [0.74, KYBER_G]] as const) {
      const [fx, fy] = Q(u, 29);
      px(ctx, fx - 1, fy - 4, col, 3, 4);
      px(ctx, fx, fy - 5, '#ffffff', 1, 1);
    }
  } else if (variant === 7) {
    // Chronomètre galactique Aurebesh !
    const [cx, cy] = Q(0.5, 32);
    px(ctx, cx - 7, cy - 4, DURA_D, 14, 8);
    px(ctx, cx - 6, cy - 3, '#101d2b', 12, 6);
    px(ctx, cx - 4, cy - 1, GOLD, 3, 2);
    px(ctx, cx, cy - 1, HOLO, 1, 2);
    px(ctx, cx + 2, cy - 1, GOLD, 3, 2);
  }

  return { img: c, ax: ox, ay: oy };
}

export function starwarsFloorSlabColors(): [string, string] {
  return ['#4e4740', '#2b2724'];
}

/** Rayonnage d'Archives Jedi garni d'Holocrons lumineux & datapads (remplace shelf). */
export function starwarsShelf(variant: number): Sprite {
  const ox = 18, oy = 46;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  const R = rng(variant * 23 + 7);
  cube(ctx, P, 0.06, 0.04, 1.94, 0.62, 0, 40, '#6e5c45', '#9c8360');
  fillPoly(ctx, [P(0.14, 0.62, 4), P(1.86, 0.62, 4), P(1.86, 0.62, 37), P(0.14, 0.62, 37)], '#26211c');
  const cols = [HOLO, HOLO_HI, GOLD, AMBER, KYBER_G, '#e07a5f'];
  for (let row = 0; row < 4; row++) {
    const z = 8 + row * 7;
    line(ctx, ...P(0.15, 0.62, z), ...P(1.85, 0.62, z), GOLD);
    for (let k = 0; k < 6; k++) {
      if (R() < 0.2) continue;
      const [hx, hy] = P(0.24 + k * 0.27, 0.62, z + 2);
      const col = cols[Math.floor(R() * cols.length)];
      px(ctx, hx - 1, hy - 3, col, 3, 3);
      px(ctx, hx, hy - 2, '#ffffff', 1, 1);
    }
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Console tactique de vaisseau avec écran holographique (remplace desk). */
export function starwarsDesk(variant: number): Sprite {
  const ox = 32, oy = 32;
  const [c, ctx] = canvas(54, oy + 32);
  const P = proj(ox, oy);
  const acc = [HOLO, AMBER, KYBER_G, REBEL][variant % 4];
  for (const [x, y] of [[0.1, 0.1], [0.85, 0.1], [0.1, 1.85], [0.85, 1.85]] as const)
    cube(ctx, P, x, y, x + 0.09, y + 0.09, 0, 12, DURA_D);
  cube(ctx, P, 0.06, 0.06, 0.94, 1.94, 11, 14, DURA_M, DURA_L);
  line(ctx, ...P(0.94, 0.1, 12), ...P(0.94, 1.9, 12), acc);
  // Écran tactique incliné + petit projecteur holo !
  fillPoly(ctx, [P(0.28, 0.25, 15), P(0.28, 1.7, 15), P(0.28, 1.7, 25), P(0.28, 0.25, 25)], DURA_D);
  fillPoly(ctx, [P(0.31, 0.33, 16), P(0.31, 1.62, 16), P(0.31, 1.62, 24), P(0.31, 0.33, 24)], '#0d2b40');
  line(ctx, ...P(0.32, 0.42, 20), ...P(0.32, 1.52, 20), acc);
  px(ctx, ...P(0.33, 0.95, 21), '#ffffff', 3, 2);
  // Clavier de commande à voyants orange/cyan.
  fillPoly(ctx, [P(0.58, 0.45, 14), P(0.84, 0.45, 14), P(0.84, 1.5, 14), P(0.58, 1.5, 14)], DURA_D);
  px(ctx, ...P(0.7, 0.65, 15), REBEL, 2, 1);
  px(ctx, ...P(0.7, 1.15, 15), HOLO, 2, 1);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Couchette de vaisseau / lit de ferme Tatooine (remplace bed). */
export function starwarsBed(variant: number): Sprite {
  const ox = 32, oy = 32;
  const [c, ctx] = canvas(54, oy + 32);
  const P = proj(ox, oy);
  const quilts = ['#c95b30', '#2c7d78', '#b88c3e', '#4d668a', '#9c3f3f', '#5a7a4f'];
  const q = quilts[variant % quilts.length];
  cube(ctx, P, 0.06, 0.06, 0.94, 1.94, 0, 7, '#a8967d', '#ccb99d');
  cube(ctx, P, 0.06, 0.04, 0.94, 0.24, 7, 19, DURA_M, CHROME);
  line(ctx, ...P(0.14, 0.24, 16), ...P(0.86, 0.24, 16), AMBER);
  cube(ctx, P, 0.14, 0.24, 0.86, 0.68, 7, 11, '#efe4cf', '#faf3e6');
  cube(ctx, P, 0.1, 0.68, 0.9, 1.88, 7, 11, q, tone(q, 0.14));
  line(ctx, ...P(0.1, 0.74, 11), ...P(0.9, 0.74, 11), GOLD);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Four à plasma / réacteur d'atelier droïde (remplace furnace). */
export function starwarsFurnace(variant: number): Sprite {
  const ox = 18, oy = 56;
  const [c, ctx] = canvas(64, oy + 30);
  const P = proj(ox, oy);
  const core = variant % 2 ? HOLO : REBEL;
  cube(ctx, P, 0.35, 0.04, 1.65, 0.45, 28, 52, '#594b42', '#7d6b5e');
  cube(ctx, P, 0.04, 0.04, 1.96, 0.76, 0, 28, '#4a4f59', '#6e7685');
  fillPoly(ctx, [P(0.32, 0.76, 4), P(1.68, 0.76, 4), P(1.68, 0.76, 22), P(0.32, 0.76, 22)], '#1a1512');
  fillPoly(ctx, [P(0.46, 0.76, 6), P(1.54, 0.76, 6), P(1.54, 0.76, 20), P(0.46, 0.76, 20)], core);
  fillPoly(ctx, [P(0.75, 0.76, 9), P(1.25, 0.76, 9), P(1.25, 0.76, 17), P(0.75, 0.76, 17)], '#fff3cc');
  for (const z of [10, 15]) line(ctx, ...P(0.32, 0.76, z), ...P(1.68, 0.76, z), DURA_D);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Foyer thermique d'habitation Tatooine (remplace hearth). */
export function starwarsHearth(): Sprite {
  const ox = 18, oy = 52;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.45, 0.02, 1.55, 0.4, 24, 48, '#b89b74');
  cube(ctx, P, 0.08, 0.04, 1.92, 0.7, 0, 24, '#cfb58e', '#e3cca6');
  fillPoly(ctx, [P(0.42, 0.7, 3), P(1.58, 0.7, 3), P(1.58, 0.7, 17), P(0.42, 0.7, 17)], '#241710');
  fillPoly(ctx, [P(0.56, 0.7, 4), P(1.44, 0.7, 4), P(1.24, 0.7, 14), P(0.76, 0.7, 14)], REBEL);
  fillPoly(ctx, [P(0.8, 0.7, 5), P(1.2, 0.7, 5), P(1.0, 0.7, 12)], '#ffe385');
  line(ctx, ...P(0.1, 0.7, 23), ...P(1.9, 0.7, 23), GOLD);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Comptoir d'office avec distributeur de lait bleu (remplace counter). */
export function starwarsCounter(): Sprite {
  const ox = 18, oy = 32;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.06, 0.06, 1.94, 0.74, 0, 15, '#c7b08c', '#e3d2b3');
  line(ctx, ...P(0.08, 0.74, 13), ...P(1.92, 0.74, 13), '#2c7d78');
  // Distributeur métallique + pichet de lait bleu !
  cube(ctx, P, 0.25, 0.14, 0.72, 0.56, 15, 24, DURA_M, CHROME);
  px(ctx, ...P(0.48, 0.56, 20), HOLO, 3, 4);
  px(ctx, ...P(1.38, 0.42, 17), HOLO_HI, 3, 4);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Arrière-bar emblématique de la Cantina de Mos Eisley (tuyaux de distillation laiton & liqueurs lumineuses !). */
export function starwarsBarback(variant: number): Sprite {
  const ox = 18, oy = 50;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.05, 0.04, 1.95, 0.56, 0, 40, '#6e523a', '#967252');
  fillPoly(ctx, [P(0.14, 0.56, 14), P(1.86, 0.56, 14), P(1.86, 0.56, 37), P(0.14, 0.56, 37)], '#241b15');
  // Colonnes de distillation en laiton & chrome typiques de la Cantina !
  for (const u of [0.35, 0.75, 1.25, 1.65]) {
    const [px0, py0] = P(u, 0.56, 15);
    const [, py1] = P(u, 0.56, 36);
    px(ctx, px0 - 2, py1, GOLD, 4, py0 - py1);
    px(ctx, px0 - 1, py1 + 2, '#fff0b3', 1, py0 - py1 - 4);
  }
  const cols = [HOLO, AMBER, KYBER_G, REBEL, '#b97aff'];
  for (let i = 0; i < 6; i++) {
    const [bx, by] = P(0.24 + i * 0.3, 0.56, 16);
    px(ctx, bx - 1, by - 5, cols[(i + variant) % cols.length], 3, 5);
  }
  cube(ctx, P, 0.04, 0.04, 1.96, 0.62, 0, 13, '#8f6f4f', '#b8946e');
  line(ctx, ...P(0.06, 0.62, 12), ...P(1.94, 0.62, 12), AMBER);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Comptoir modulaire de la Cantina avec verres de lait bleu & lampe (remplace barcounter). */
export function starwarsBarcounter(variant: number): Sprite {
  const ox = 17, oy = 26;
  const [c, ctx] = canvas(34, oy + 20);
  const P = proj(ox, oy);
  cube(ctx, P, 0.02, 0.02, 0.98, 0.98, 0, 14, '#7d6247', '#b0916d');
  line(ctx, ...P(0.06, 0.98, 12), ...P(0.94, 0.98, 12), variant % 2 ? AMBER : HOLO);
  line(ctx, ...P(0.06, 0.98, 3), ...P(0.94, 0.98, 3), DURA_L);
  if (variant % 4 === 1) {
    // Datapad posé sur le comptoir.
    fillPoly(ctx, [P(0.28, 0.3, 14), P(0.72, 0.3, 14), P(0.72, 0.7, 14), P(0.28, 0.7, 14)], DURA_D);
    line(ctx, ...P(0.35, 0.5, 15), ...P(0.65, 0.5, 15), HOLO);
  } else if (variant % 4 === 2) {
    // Lampe de table Cantina dorée.
    const [lx, ly] = P(0.5, 0.5, 15);
    px(ctx, lx - 1, ly - 5, AMBER, 3, 5);
    px(ctx, lx, ly - 4, '#fff6cc', 1, 3);
  } else if (variant % 4 === 3) {
    // Verre de lait bleu !
    const [bx, by] = P(0.5, 0.5, 15);
    px(ctx, bx - 1, by - 4, HOLO, 3, 4);
    px(ctx, bx, by - 4, HOLO_HI, 1, 2);
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Chambre forte en Beskar / Carbonite (remplace vault). */
export function starwarsVault(): Sprite {
  const ox = 18, oy = 46;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.14, 0.06, 1.86, 0.86, 0, 34, '#3d4552', '#647082');
  fillPoly(ctx, [P(0.28, 0.86, 3), P(1.72, 0.86, 3), P(1.72, 0.86, 31), P(0.28, 0.86, 31)], DURA_D);
  fillPoly(ctx, [P(0.36, 0.86, 5), P(1.64, 0.86, 5), P(1.64, 0.86, 29), P(0.36, 0.86, 29)], '#505a6b');
  const [wx, wy] = P(1.02, 0.86, 17);
  disc(ctx, wx, wy, 6, GOLD);
  disc(ctx, wx, wy, 4, DURA_D);
  disc(ctx, wx, wy, 2, HOLO);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Table tactique Rebelle avec projection holographique de l'Étoile de la Mort / planète ! (remplace maptable). */
export function starwarsMaptable(): Sprite {
  const ox = 18, oy = 34;
  const [c, ctx] = canvas(64, oy + 26);
  const P = proj(ox, oy);
  cube(ctx, P, 0.06, 0.08, 1.94, 0.92, 0, 12, DURA_M, DURA_L);
  fillPoly(ctx, [P(0.14, 0.16, 12), P(1.86, 0.16, 12), P(1.86, 0.84, 12), P(0.14, 0.84, 12)], '#0b2236');
  // Projection holographique 3D flottante d'une planète / station orbitale !
  const [hx, hy] = P(1.0, 0.5, 22);
  ellipse(ctx, hx, hy + 5, 11, 4, '#1b6e94');
  disc(ctx, hx, hy, 7, HOLO);
  disc(ctx, hx - 2, hy - 2, 3, HOLO_HI);
  // Petit disque concave façon Étoile de la Mort !
  disc(ctx, hx + 2, hy - 2, 2, '#13597a');
  line(ctx, hx - 7, hy + 1, hx + 7, hy + 1, '#13597a');
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Piédestal d'Holocron Jedi & carte stellaire orbitale (remplace orrery). */
export function starwarsOrrery(): Sprite {
  const [c, ctx] = canvas(34, 46);
  const cx = 17, base = 39;
  shadow(ctx, cx, base, 9, 4);
  px(ctx, cx - 5, base - 8, '#8a7352', 10, 8);
  px(ctx, cx - 4, base - 9, GOLD, 8, 1);
  // Anneaux orbitaux dorés + Holocron bleu central !
  ellipse(ctx, cx, base - 23, 12, 5, GOLD);
  fillPoly(ctx, [[cx, base - 31], [cx + 7, base - 23], [cx, base - 15], [cx - 7, base - 23]], HOLO);
  fillPoly(ctx, [[cx, base - 28], [cx + 4, base - 23], [cx, base - 18], [cx - 4, base - 23]], HOLO_HI);
  px(ctx, cx, base - 23, '#ffffff', 1, 1);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Balise de cristal Kyber / pylône lumineux (remplace brazier). */
export function starwarsBrazier(variant: number): Sprite {
  const [c, ctx] = canvas(24, 38);
  const cx = 12, base = 32;
  const col = variant % 2 ? HOLO : AMBER;
  shadow(ctx, cx, base, 6, 3);
  px(ctx, cx - 4, base - 5, DURA_M, 8, 5);
  px(ctx, cx - 2, base - 18, '#7a6953', 4, 13);
  fillPoly(ctx, [[cx, base - 28], [cx + 4, base - 22], [cx, base - 17], [cx - 4, base - 22]], col);
  px(ctx, cx - 1, base - 24, '#ffffff', 2, 3);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Cuve de Bacta lumineuse ! (remplace cauldron). */
export function starwarsCauldron(variant: number): Sprite {
  const [c, ctx] = canvas(30, 34);
  const cx = 15, base = 28;
  const col = variant % 2 ? KYBER_G : HOLO;
  shadow(ctx, cx, base, 9, 4);
  px(ctx, cx - 7, base - 18, DURA_M, 14, 18);
  px(ctx, cx - 5, base - 16, col, 10, 12);
  px(ctx, cx - 3, base - 14, '#ffffff', 2, 7);
  px(ctx, cx + 1, base - 10, HOLO_HI, 2, 2);
  ellipse(ctx, cx, base - 18, 7, 3, CHROME);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Estrade de briefing Rebelle / Conseil Jedi (remplace dais). */
export function starwarsDais(): Sprite {
  const ox = 18, oy = 38;
  const [c, ctx] = canvas(96, oy + 36);
  const P = proj(ox, oy);
  cube(ctx, P, 0.06, 0.04, 2.94, 0.96, 0, 6, '#96846c', '#baa68a');
  line(ctx, ...P(0.08, 0.96, 5), ...P(2.92, 0.96, 5), HOLO);
  cube(ctx, P, 0.95, 0.14, 2.05, 0.84, 6, 20, DURA_M, DURA_L);
  fillPoly(ctx, [P(1.1, 0.24, 20), P(1.9, 0.24, 20), P(1.9, 0.74, 24), P(1.1, 0.74, 24)], HOLO);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Table de Cantina / Dejarik holo-échecs (remplace longtable). */
export function starwarsLongtable(variant: number): Sprite {
  const ox = 18, oy = 32;
  const [c, ctx] = canvas(64, oy + 26);
  const P = proj(ox, oy);
  for (const [x, y] of [[0.14, 0.14], [1.82, 0.14], [0.14, 0.82], [1.82, 0.82]] as const)
    cube(ctx, P, x, y, x + 0.1, y + 0.1, 0, 12, DURA_D);
  cube(ctx, P, 0.06, 0.08, 1.94, 0.92, 10, 14, '#7d634a', '#a88868');
  line(ctx, ...P(0.08, 0.92, 12), ...P(1.92, 0.92, 12), variant === 1 ? HOLO : GOLD);
  // Plateau circulaire Dejarik avec micro-figurines holographiques !
  const [dx, dy] = P(1.0, 0.5, 14);
  ellipse(ctx, dx, dy, 8, 4, DURA_D);
  ellipse(ctx, dx, dy, 6, 3, '#c9d4e0');
  px(ctx, dx - 3, dy - 3, HOLO, 2, 3);
  px(ctx, dx + 2, dy - 2, REBEL, 2, 2);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Table ronde de Cantina avec verre de lait bleu (remplace table). */
export function starwarsTable(variant: number): Sprite {
  const [c, ctx] = canvas(30, 28);
  const cx = 15, base = 22;
  shadow(ctx, cx, base, 9, 4);
  px(ctx, cx - 2, base - 9, DURA_M, 4, 9);
  ellipse(ctx, cx, base - 10, 10, 5, '#8c7258');
  ellipse(ctx, cx, base - 11, 9, 4, '#b89a78');
  // Verre de lait bleu ou holo-lampe au centre.
  px(ctx, cx - 1, base - 14, variant % 2 ? HOLO : AMBER, 3, 4);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Tabouret chromé de la Cantina (remplace stool). */
export function starwarsStool(variant: number): Sprite {
  const [c, ctx] = canvas(22, 24);
  const cx = 11, base = 19;
  const cols = [REBEL, '#2c7d78', GOLD, '#9e3f32'];
  shadow(ctx, cx, base, 6, 3);
  px(ctx, cx - 1, base - 8, CHROME, 2, 8);
  ellipse(ctx, cx, base - 1, 4, 2, DURA_M);
  ellipse(ctx, cx, base - 9, 5, 3, cols[variant % cols.length]);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Fauteuil du Conseil Jedi / siège de pilote (remplace chair). */
export function starwarsChair(variant: number): Sprite {
  const [c, ctx] = canvas(26, 30);
  const cx = 13, base = 24;
  const cols = ['#b88352', '#c95b30', '#426a7a', '#8c563a'];
  shadow(ctx, cx, base, 8, 4);
  px(ctx, cx - 2, base - 6, CHROME, 4, 6);
  px(ctx, cx - 6, base - 18, DURA_M, 12, 11);
  px(ctx, cx - 5, base - 17, cols[variant % cols.length], 10, 8);
  px(ctx, cx - 6, base - 9, '#d6c4a8', 12, 4);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Plante d'oasis / palmier de Naboo en pot cerclé de laiton (remplace plant). */
export function starwarsPlant(variant: number): Sprite {
  const [c, ctx] = canvas(24, 34);
  const cx = 12, base = 28;
  shadow(ctx, cx, base, 7, 3);
  px(ctx, cx - 5, base - 8, '#a66b46', 10, 8);
  px(ctx, cx - 5, base - 7, GOLD, 10, 1);
  disc(ctx, cx, base - 14, 6, '#397d4f');
  disc(ctx, cx - 2, base - 16, 4, '#5eb06d');
  if (variant % 2) px(ctx, cx + 2, base - 15, AMBER, 2, 2);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Accessoires Star Wars : caisse Beskar, bonbonne de Coaxium, râtelier de sabres laser, banc de diagnostic droïde, holocrons. */
export function starwarsProp(kind: 'chest' | 'barrel' | 'rack' | 'anvil' | 'books', variant: number): Sprite {
  if (kind === 'rack') {
    // Râtelier vertical de sabres laser allumés / outils de mécano !
    const [c, ctx] = canvas(28, 38);
    const cx = 14, base = 32;
    shadow(ctx, cx, base, 8, 3);
    px(ctx, cx - 7, base - 24, DURA_M, 14, 24);
    px(ctx, cx - 6, base - 22, DURA_D, 12, 20);
    // 3 sabres laser dressés (bleu, vert, violet/ambre) !
    const sabers = [HOLO, KYBER_G, variant % 2 ? '#c070ff' : AMBER];
    sabers.forEach((col, i) => {
      const sx = cx - 4 + i * 4;
      px(ctx, sx, base - 9, CHROME, 2, 5);
      px(ctx, sx, base - 20, col, 2, 11);
      px(ctx, sx, base - 19, '#ffffff', 1, 9);
    });
    outline(c, OUTLINE);
    return { img: c, ax: cx, ay: base };
  }
  if (kind === 'anvil') {
    // Socle de réparation d'astromécano avec petit droïde R2 en diagnostic !
    const [c, ctx] = canvas(28, 30);
    const cx = 14, base = 24;
    shadow(ctx, cx, base, 9, 4);
    px(ctx, cx - 8, base - 6, DURA_M, 16, 6);
    px(ctx, cx - 8, base - 6, GOLD, 16, 1);
    // Mini droïde R2 sur le banc !
    px(ctx, cx - 4, base - 15, '#e8edf2', 8, 9);
    px(ctx, cx - 4, base - 19, '#c6d1de', 8, 4);
    px(ctx, cx - 3, base - 18, '#2c6ec9', 6, 1);
    px(ctx, cx - 1, base - 19, '#181c24', 2, 1);
    px(ctx, cx - 2, base - 13, '#2c6ec9', 4, 2);
    outline(c, OUTLINE);
    return { img: c, ax: cx, ay: base };
  }
  if (kind === 'barrel') {
    // Bonbonne pressurisée de gaz Tibanna / Coaxium lumineux !
    const [c, ctx] = canvas(22, 28);
    const cx = 11, base = 22;
    shadow(ctx, cx, base, 6, 3);
    px(ctx, cx - 5, base - 15, '#596373', 10, 15);
    ellipse(ctx, cx, base - 15, 5, 2, CHROME);
    px(ctx, cx - 5, base - 10, variant % 2 ? HOLO : REBEL, 10, 2);
    px(ctx, cx - 2, base - 7, HOLO_HI, 4, 3);
    outline(c, OUTLINE);
    return { img: c, ax: cx, ay: base };
  }
  if (kind === 'books') {
    // Pile de datapads & Holocron Jedi posé au sol.
    const [c, ctx] = canvas(24, 24);
    const cx = 12, base = 18;
    shadow(ctx, cx, base, 7, 3);
    px(ctx, cx - 6, base - 4, DURA_M, 12, 4);
    px(ctx, cx - 5, base - 7, '#7d6e58', 10, 3);
    px(ctx, cx - 3, base - 12, HOLO, 6, 5);
    px(ctx, cx - 2, base - 11, HOLO_HI, 4, 3);
    outline(c, OUTLINE);
    return { img: c, ax: cx, ay: base };
  }
  // Caisse impériale / Beskar avec verrou lumineux (chest).
  const [c, ctx] = canvas(28, 28);
  const cx = 14, base = 22;
  shadow(ctx, cx, base, 9, 4);
  px(ctx, cx - 8, base - 11, '#586270', 16, 11);
  px(ctx, cx - 8, base - 11, '#8591a3', 16, 3);
  px(ctx, cx - 8, base - 6, DURA_D, 16, 2);
  px(ctx, cx - 2, base - 7, variant % 2 ? HOLO : GOLD, 4, 4);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/** Postes de ressources Star Wars (workbench, lectern, board, crates, kanban). */
export function starwarsStation(kind: 'workbench' | 'lectern' | 'board' | 'crates' | 'kanban', variant: number): Sprite {
  if (kind === 'workbench') {
    // Établi de fabrication de droïdes & sabres laser !
    const ox = 18, oy = 32;
    const [c, ctx] = canvas(64, oy + 26);
    const P = proj(ox, oy);
    cube(ctx, P, 0.08, 0.08, 1.92, 0.92, 0, 12, '#635344', '#8c7662');
    line(ctx, ...P(0.1, 0.92, 10), ...P(1.9, 0.92, 10), REBEL);
    // Poignée de sabre + cristal Kyber lumineux sur l'établi !
    fillPoly(ctx, [P(0.28, 0.3, 12), P(0.95, 0.3, 12), P(0.95, 0.72, 12), P(0.28, 0.72, 12)], DURA_D);
    const [kx, ky] = P(0.62, 0.5, 14);
    px(ctx, kx - 3, ky - 2, variant % 2 ? KYBER_G : HOLO, 6, 3);
    px(ctx, kx - 1, ky - 1, '#ffffff', 2, 1);
    const [tx, ty] = P(1.45, 0.5, 14);
    px(ctx, tx - 3, ty - 2, CHROME, 6, 2);
    px(ctx, tx + 2, ty - 3, AMBER, 2, 4);
    outline(c, OUTLINE);
    return { img: c, ax: ox, ay: oy };
  }
  if (kind === 'lectern') {
    // Borne d'Archives Jedi avec Holocron bleu flottant !
    const [c, ctx] = canvas(30, 42);
    const cx = 15, base = 35;
    shadow(ctx, cx, base, 8, 3);
    px(ctx, cx - 5, base - 6, '#8a7352', 10, 6);
    px(ctx, cx - 3, base - 20, '#6e5c45', 6, 14);
    px(ctx, cx - 6, base - 22, GOLD, 12, 3);
    fillPoly(ctx, [[cx, base - 34], [cx + 6, base - 28], [cx, base - 22], [cx - 6, base - 28]], variant % 2 ? KYBER_G : HOLO);
    fillPoly(ctx, [[cx, base - 31], [cx + 3, base - 28], [cx, base - 25], [cx - 3, base - 28]], '#ffffff');
    outline(c, OUTLINE);
    return { img: c, ax: cx, ay: base };
  }
  if (kind === 'board' || kind === 'kanban') {
    // Tableau de missions holographique Rebelle / Cantina !
    const ox = 18, oy = 46;
    const [c, ctx] = canvas(64, oy + 26);
    const P = proj(ox, oy);
    cube(ctx, P, 0.1, 0.16, 1.9, 0.42, 0, 36, DURA_M, DURA_L);
    fillPoly(ctx, [P(0.18, 0.42, 10), P(1.82, 0.42, 10), P(1.82, 0.42, 33), P(0.18, 0.42, 33)], '#0c2033');
    const cols = kind === 'kanban' ? [REBEL, GOLD, KYBER_G] : [HOLO, AMBER, HOLO_HI];
    for (let i = 0; i < 3; i++) {
      const u = 0.36 + i * 0.6;
      const [bx, by] = P(u, 0.42, 26);
      px(ctx, bx - 4, by - 2, cols[(i + variant) % cols.length], 8, 4);
      px(ctx, bx - 4, by + 4, cols[(i + 1) % cols.length], 8, 3);
    }
    outline(c, OUTLINE);
    return { img: c, ax: ox, ay: oy };
  }
  // Palette hover-cargo de caisses impériales/rebelles (crates).
  const ox = 18, oy = 32;
  const [c, ctx] = canvas(64, oy + 26);
  const P = proj(ox, oy);
  const cols = ['#c96f28', '#4c6d82', '#9e8868'];
  cube(ctx, P, 0.08, 0.1, 0.98, 0.9, 0, 12, cols[variant % 3]);
  cube(ctx, P, 1.02, 0.12, 1.9, 0.88, 0, 10, cols[(variant + 1) % 3]);
  cube(ctx, P, 0.42, 0.18, 1.32, 0.82, 12, 21, cols[(variant + 2) % 3]);
  line(ctx, ...P(0.1, 0.9, 2), ...P(1.88, 0.9, 2), HOLO);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}
