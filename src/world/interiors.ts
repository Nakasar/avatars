import { TH, TW } from './map';
import { canvas, disc, ellipse, fillPoly, fillPolyFn, line, mixHex, outline, px, rng, tone, type Ctx, type Pt } from './pixel';
import type { Sprite } from './sprites';

type Proj = (x: number, y: number, z?: number) => Pt;

const OUTLINE = '#241714';
const OAK_DARK = '#4d2f1c';
const OAK_MID = '#70472a';
const OAK_LIGHT = '#9c6c42';
const IRON = '#353842';
const IRON_HI = '#687080';
const GOLD = '#dfb04b';
const GOLD_HI = '#fce08a';

function proj(ox: number, oy: number): Proj {
  return (x: number, y: number, z = 0): Pt => [ox + ((x - y) * TW) / 2, oy + ((x + y) * TH) / 2 - z];
}

function shadow(ctx: Ctx, cx: number, cy: number, rx: number, ry: number) {
  ctx.globalAlpha = 0.22;
  ellipse(ctx, cx, cy, rx, ry, '#140e0b');
  ctx.globalAlpha = 1;
}

/** Parallélépipède isométrique ombré : face avant gauche (+y), droite (+x), dessus (+z). */
function cube(ctx: Ctx, P: Proj, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, c: string, topCol?: string) {
  fillPoly(ctx, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], tone(c, -0.05));
  fillPoly(ctx, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], tone(c, -0.25));
  fillPoly(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], topCol ?? tone(c, 0.14));
}

function h01(a: number, b: number, seed = 0) {
  let n = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(seed | 0, 982451653);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

// ------------------------------------------------------------------ Murs d'intérieurs

// 0..7 : 8 archétypes d'agents ; 8 : forge ; 9 : bibliothèque ; 10 : mairie ; 11 : entrepôt ; 12 : espace de travail ; 13 : maison du joueur
const WALL_PALETTES = [
  '#ebd9b7', // 0 chaumière
  '#d8e0cd', // 1 encorbellement
  '#d2dcc4', // 2 herboriste
  '#d7c7dc', // 3 alchimiste
  '#eed3b3', // 4 boulanger
  '#c79a6b', // 5 chalet forestier
  '#ebd4be', // 6 bourgeoise
  '#8c867d', // 7 gardien (pierre)
  '#6a6460', // 8 forge (basalte sombre)
  '#e8dec6', // 9 bibliothèque (calcaire clair)
  '#e8d8b7', // 10 mairie (crème noble)
  '#8c7d6b', // 11 entrepôt (pierre & bois)
  '#e6d9be', // 12 espace de travail (guilde)
  '#e8e2cc', // 13 maison du joueur (manoir émeraude)
];

const TAPESTRY_COLORS = [
  ['#9c3438', '#345e96'],
  ['#345e96', '#9c3438'],
  ['#3e7c44', '#c99838'],
  ['#6f3d82', '#345e96'],
  ['#b85c2e', '#d9a441'],
  ['#3b6e6c', '#9c3438'],
  ['#8f2d34', '#d9a441'],
  ['#354b75', '#8f2d34'],
  ['#8f3028', '#42424a'],
  ['#2a4a82', '#3d7fa8'],
  ['#8f2d34', '#2a5594'],
  ['#7a5430', '#a8743f'],
  ['#c47828', '#33666b'],
  ['#2a7c73', '#9c3438'],
];

const WALL_H = 48;

/**
 * Pan de mur d'intérieur avec 10 variantes de décor :
 * 0 nu, 1 fenêtre cintrée/vitrail, 2 tapisserie héraldique, 3 torche/applique,
 * 4 bouclier & épées, 5 carte ancienne encadrée, 6 étagère d'herbes/potions, 7 horloge dorée,
 * 8 cloison basse (séparation d'ailes en coupe), 9 pilier d'arche.
 */
export function interiorWall(side: 'x' | 'y', variant: number, wallTone: number): Sprite {
  const ox = side === 'x' ? 6 : 22, oy = WALL_H + 4;
  const [c, ctx] = canvas(28, WALL_H + 22);
  const P = proj(ox, oy);
  const idx = ((wallTone % WALL_PALETTES.length) + WALL_PALETTES.length) % WALL_PALETTES.length;
  const color = WALL_PALETTES[idx];
  const isStone = idx === 7 || idx === 8 || idx === 11;
  const isWood = idx === 5;
  const isArcane = idx === 9 || idx === 3;
  const Q = (t: number, z: number): Pt => (side === 'x' ? P(t, 0.25, z) : P(0.25, t, z));
  const T = (a: number, b: number, z = WALL_H): Pt => (side === 'x' ? P(a, b, z) : P(b, a, z));
  const face = side === 'x' ? color : tone(color, -0.15);

  if (variant === 8) {
    // Cloison basse en coupe (16 px) : sépare deux zones sans jamais cacher les personnages derrière.
    const lowH = 16;
    const base = isStone ? tone(face, -0.1) : idx === 13 ? '#5a3d28' : idx === 10 ? '#693c28' : '#7a4d2c';
    fillPoly(ctx, [Q(0, 0), Q(1, 0), Q(1, lowH), Q(0, lowH)], tone(base, side === 'x' ? 0 : -0.15));
    if (isStone) {
      for (const z of [5, 11]) line(ctx, ...Q(0, z), ...Q(1, z), tone(base, -0.3));
      line(ctx, ...Q(0.5, 0), ...Q(0.5, 5), tone(base, -0.28));
      line(ctx, ...Q(0.25, 5), ...Q(0.25, 11), tone(base, -0.28));
      line(ctx, ...Q(0.75, 5), ...Q(0.75, 11), tone(base, -0.28));
    } else {
      line(ctx, ...Q(0.05, 1), ...Q(0.05, lowH - 2), tone(base, -0.26));
      line(ctx, ...Q(0.5, 1), ...Q(0.5, lowH - 2), tone(base, -0.24));
      line(ctx, ...Q(0.95, 1), ...Q(0.95, lowH - 2), tone(base, -0.26));
    }
    fillPoly(ctx, [T(0, 0, lowH), T(1, 0, lowH), T(1, 0.25, lowH), T(0, 0.25, lowH)], isStone ? '#8c867d' : '#a87442');
    line(ctx, ...Q(0, lowH), ...Q(1, lowH), isStone ? '#b8b0a4' : idx === 10 || idx === 13 ? GOLD : '#c9975f');
    return { img: c, ax: ox, ay: oy };
  }

  if (variant === 9) {
    // Pilier d'arche sculpté (encadre les passages entre deux ailes d'un même bâtiment).
    const pilCol = isStone ? '#8a837a' : '#734828';
    const x0 = side === 'x' ? 0.34 : 0.02, x1 = side === 'x' ? 0.66 : 0.26;
    const y0 = side === 'x' ? 0.02 : 0.34, y1 = side === 'x' ? 0.26 : 0.66;
    cube(ctx, P, x0 - 0.04, y0 - 0.04, x1 + 0.04, y1 + 0.04, 0, 5, tone(pilCol, -0.18));
    cube(ctx, P, x0, y0, x1, y1, 5, 38, pilCol);
    cube(ctx, P, x0 - 0.05, y0 - 0.05, x1 + 0.05, y1 + 0.05, 38, 43, isStone ? '#a69e92' : GOLD);
    return { img: c, ax: ox, ay: oy };
  }

  const pts: Pt[] = [Q(0, 0), Q(1, 0), Q(1, WALL_H), Q(0, WALL_H)];
  fillPolyFn(ctx, pts, (sx, sy) => {
    const t = side === 'x' ? 0.25 + (sx - ox) / 16 : 0.25 - (sx - ox) / 16;
    const z = oy + (t + 0.25) * 8 - sy;
    let col = face;
    if (isStone) {
      const row = Math.floor(z / 5);
      const colI = Math.floor((t + (row % 2) * 0.25) / 0.45);
      const lz = z - row * 5;
      const lt = ((t + (row % 2) * 0.25) / 0.45) - colI;
      if (lz < 0.85 || lt < 0.1) col = tone(face, -0.32);
      else if (h01(colI, row, idx + 7) < 0.25) col = tone(face, -0.12);
      else if (h01(colI, row, idx + 7) > 0.78) col = tone(face, 0.12);
      if (z < 5) col = tone(col, -0.14);
    } else if (isWood) {
      const row = Math.floor(z / 5);
      if (z - row * 5 < 0.8) col = tone(face, -0.28);
      else if (h01(Math.floor(t * 10), row, 5) < 0.2) col = tone(face, -0.1);
    } else {
      const n = h01(Math.floor(t * 10), Math.floor(z / 3), idx + 3);
      if (n < 0.14) col = tone(face, -0.06);
      else if (n > 0.86) col = tone(face, 0.06);
    }
    if (z > WALL_H - 3) col = tone(col, -0.16);
    return col;
  });

  if (!isStone) {
    const beam = tone(OAK_MID, side === 'x' ? 0 : -0.16);
    line(ctx, ...Q(0.04, 13), ...Q(0.04, WALL_H - 1), beam);
    line(ctx, ...Q(0.96, 13), ...Q(0.96, WALL_H - 1), beam);
    // Lambris bas en chêne sculpté.
    const wainscot = idx === 13 ? '#5a3d28' : idx === 10 ? '#693c28' : '#7a4d2c';
    fillPoly(ctx, [Q(0, 0), Q(1, 0), Q(1, 13), Q(0, 13)], tone(wainscot, side === 'x' ? 0 : -0.15));
    line(ctx, ...Q(0, 13), ...Q(1, 13), idx === 10 || idx === 13 ? GOLD : '#b88550');
    line(ctx, ...Q(0.5, 1), ...Q(0.5, 12), tone(wainscot, -0.24));
  } else {
    // Plinthe de pierre sombre en bas.
    fillPoly(ctx, [Q(0, 0), Q(1, 0), Q(1, 4), Q(0, 4)], tone(face, -0.24));
    line(ctx, ...Q(0, 4), ...Q(1, 4), tone(face, 0.14));
  }

  // Sommet du mur (épaisseur).
  fillPoly(ctx, [T(0, 0), T(1, 0), T(1, 0.25), T(0, 0.25)], isStone ? '#423d3a' : '#4a2e1b');

  const [tapA, tapB] = TAPESTRY_COLORS[idx % TAPESTRY_COLORS.length];

  if (variant === 1) {
    // Fenêtre cintrée médiévale (vitrail coloré en bibliothèque/mairie, rideaux chaleureux dans les maisons).
    const stained = idx === 9 || idx === 10;
    fillPoly(ctx, [Q(0.14, 18), Q(0.86, 18), Q(0.86, 37), Q(0.5, 43), Q(0.14, 37)], isStone ? '#58524d' : OAK_DARK);
    fillPoly(ctx, [Q(0.21, 20), Q(0.79, 20), Q(0.79, 36), Q(0.5, 41), Q(0.21, 36)], stained ? (idx === 9 ? '#55a8d8' : '#79b2dc') : '#89c4e8');
    if (stained) {
      fillPoly(ctx, [Q(0.26, 30), Q(0.74, 30), Q(0.5, 40)], idx === 9 ? '#88e8ff' : '#f5d264');
      px(ctx, ...Q(0.5, 36), '#fff4c2', 2, 2);
    } else {
      // Petits rideaux latéraux en tissu !
      fillPoly(ctx, [Q(0.21, 20), Q(0.34, 20), Q(0.32, 36), Q(0.21, 36)], tapA);
      fillPoly(ctx, [Q(0.66, 20), Q(0.79, 20), Q(0.79, 36), Q(0.68, 36)], tapA);
      px(ctx, ...Q(0.42, 35), '#e0f4fc', 2, 2);
    }
    line(ctx, ...Q(0.5, 20), ...Q(0.5, 41), OAK_DARK);
    line(ctx, ...Q(0.21, 29), ...Q(0.79, 29), OAK_DARK);
    line(ctx, ...Q(0.12, 18), ...Q(0.88, 18), '#c7b89c');
  } else if (variant === 2) {
    // Grande tapisserie héraldique frangée d'or.
    line(ctx, ...Q(0.16, 43), ...Q(0.84, 43), GOLD_HI);
    fillPoly(ctx, [Q(0.2, 20), Q(0.8, 20), Q(0.8, 42), Q(0.2, 42)], tapA);
    fillPoly(ctx, [Q(0.28, 23), Q(0.72, 23), Q(0.72, 39), Q(0.28, 39)], tapB);
    px(ctx, ...Q(0.5, 33), GOLD_HI, 3, 4);
    px(ctx, ...Q(0.5, 34), GOLD, 1, 2);
    line(ctx, ...Q(0.2, 20), ...Q(0.8, 20), GOLD);
  } else if (variant === 3) {
    // Applique murale : torche enflammée ou lanterne arcanique !
    const [tx, ty] = Q(0.5, 30);
    px(ctx, tx - 1, ty + 1, IRON, 3, 5);
    px(ctx, tx - 2, ty, IRON_HI, 5, 2);
    if (isArcane) {
      px(ctx, tx - 1, ty - 4, '#56c4e8', 3, 4);
      px(ctx, tx, ty - 5, '#c2f7ff', 1, 3);
    } else {
      px(ctx, tx - 1, ty - 3, '#eb5c1c', 3, 3);
      px(ctx, tx - 1, ty - 5, '#ffbe38', 2, 3);
      px(ctx, tx, ty - 5, '#fff5b8', 1, 2);
    }
  } else if (variant === 4) {
    // Panneau d'armes : épées croisées & écu médiéval !
    const [sx, sy] = Q(0.5, 31);
    line(ctx, sx - 6, sy - 6, sx + 6, sy + 6, '#c8d0db');
    line(ctx, sx + 6, sy - 6, sx - 6, sy + 6, '#b0b8c4');
    px(ctx, sx - 3, sy - 4, GOLD, 7, 6);
    px(ctx, sx - 2, sy - 3, tapA, 5, 5);
    px(ctx, sx - 2, sy + 2, GOLD, 5, 1);
    px(ctx, sx - 1, sy + 3, GOLD, 3, 1);
    px(ctx, sx, sy - 2, GOLD_HI, 1, 4);
  } else if (variant === 5) {
    // Carte du royaume encadrée sur parchemin !
    fillPoly(ctx, [Q(0.14, 24), Q(0.86, 24), Q(0.86, 41), Q(0.14, 41)], OAK_DARK);
    fillPoly(ctx, [Q(0.2, 26), Q(0.8, 26), Q(0.8, 39), Q(0.2, 39)], '#f2e3bf');
    fillPoly(ctx, [Q(0.26, 28), Q(0.55, 29), Q(0.48, 36), Q(0.28, 35)], '#6e9c54');
    fillPoly(ctx, [Q(0.56, 27), Q(0.76, 28), Q(0.74, 34), Q(0.58, 33)], '#68a3c9');
    px(ctx, ...Q(0.68, 37), '#c93838', 2, 2); // sceau de cire rouge
  } else if (variant === 6) {
    // Étagère d'herboriste / apothicaire avec herbes séchées et fioles !
    line(ctx, ...Q(0.14, 28), ...Q(0.86, 28), OAK_DARK);
    line(ctx, ...Q(0.14, 29), ...Q(0.86, 29), OAK_LIGHT);
    for (const [u, col] of [[0.25, '#e04c68'], [0.46, '#4ec4e8'], [0.68, '#7ad658']] as const) {
      const [fx, fy] = Q(u, 30);
      px(ctx, fx - 1, fy - 3, col, 3, 3);
      px(ctx, fx, fy - 4, '#f0f7fc', 1, 1);
    }
    // Bouquets d'herbes suspendus sous l'étagère.
    for (const [u, col] of [[0.3, '#5c9142'], [0.55, '#9d6ed6'], [0.75, '#6a9e48']] as const) {
      const [hx, hy] = Q(u, 27);
      px(ctx, hx, hy, col, 2, 4);
      px(ctx, hx - 1, hy + 2, tone(col, -0.2), 3, 2);
    }
  } else if (variant === 7) {
    // Grande horloge dorée de la salle du conseil !
    const [cx, cy] = Q(0.5, 32);
    disc(ctx, cx, cy, 6, '#594228');
    disc(ctx, cx, cy, 5, GOLD);
    disc(ctx, cx, cy, 4, '#faf2dc');
    px(ctx, cx, cy - 3, '#2b1d16', 1, 4);
    px(ctx, cx, cy, '#2b1d16', 3, 1);
    px(ctx, cx, cy, '#a33030', 1, 1);
  }

  return { img: c, ax: ox, ay: oy };
}

// ------------------------------------------------------------------ Nouveaux meubles & pièces maîtresses

/** Haut-fourneau massif de la forge : pierre sombre, gueule ardente, soufflet et barre incandescente. */
export function furnace(variant: number): Sprite {
  const ox = 18, oy = 56;
  const [c, ctx] = canvas(64, oy + 30);
  const P = proj(ox, oy);
  // Conduit supérieur cerclé de fer.
  cube(ctx, P, 0.35, 0.02, 1.65, 0.42, 26, 52, '#5e5854');
  line(ctx, ...P(0.35, 0.42, 34), ...P(1.65, 0.42, 34), IRON);
  line(ctx, ...P(0.35, 0.42, 44), ...P(1.65, 0.42, 44), IRON);
  // Base massive du fourneau.
  cube(ctx, P, 0.04, 0.02, 1.96, 0.72, 0, 26, '#6e6761', '#827b73');
  for (let z = 6; z < 26; z += 5) line(ctx, ...P(0.04, 0.72, z), ...P(1.96, 0.72, z), '#4a4541');
  // Hotte métallique sombre.
  cube(ctx, P, 0.0, 0.02, 2.0, 0.76, 23, 27, IRON, IRON_HI);
  // Grande gueule de feu ardente.
  fillPoly(ctx, [P(0.38, 0.72, 2), P(1.62, 0.72, 2), P(1.62, 0.72, 15), P(1.3, 0.72, 20), P(0.7, 0.72, 20), P(0.38, 0.72, 15)], '#220e08');
  for (const [t, h, col] of [[0.65, 11, '#e64917'], [1.0, 16, '#ff8e24'], [1.35, 12, '#e64917'], [0.88, 10, '#ffd654'], [1.12, 9, '#ffd654'], [1.0, 6, '#fff6bd']] as const)
    fillPoly(ctx, [P(t - 0.16, 0.72, 3), P(t + 0.16, 0.72, 3), P(t, 0.72, 3 + h)], col);
  // Tas de charbon rougeoyant sur le côté.
  const [cx, cy] = P(variant % 2 ? 0.2 : 1.78, 0.85, 0);
  disc(ctx, cx, cy - 2, 4, '#2c2726');
  px(ctx, cx - 1, cy - 3, '#ff681c', 2, 1);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Grande enclume de forgeron sur billot de chêne + baquet de trempe. */
export function anvil(): Sprite {
  const [c, ctx] = canvas(36, 36);
  const cx = 18, base = 30;
  shadow(ctx, cx, base, 11, 4);
  // Baquet d'eau à droite.
  ellipse(ctx, cx + 8, base - 1, 4, 2, '#5c381f');
  px(ctx, cx + 4, base - 7, '#875731', 9, 6);
  px(ctx, cx + 4, base - 5, IRON, 9, 1);
  ellipse(ctx, cx + 8, base - 7, 4, 2, '#3b82b8');
  // Billot de chêne.
  px(ctx, cx - 6, base - 9, '#7a4d2c', 9, 9);
  px(ctx, cx - 1, base - 9, '#57341c', 4, 9);
  ellipse(ctx, cx - 2, base - 9, 4, 2, '#a87446');
  // Enclume en acier.
  px(ctx, cx - 7, base - 12, IRON, 10, 3);
  px(ctx, cx - 5, base - 14, IRON, 6, 2);
  px(ctx, cx - 9, base - 17, '#7c8494', 13, 3);
  px(ctx, cx - 11, base - 17, '#a3acb8', 4, 1);
  px(ctx, cx + 4, base - 16, IRON, 2, 2);
  // Marteau posé sur l'enclume.
  px(ctx, cx - 4, base - 18, OAK_LIGHT, 5, 1);
  px(ctx, cx, base - 19, '#d0d8e2', 3, 2);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Râtelier d'armes et d'outils en chêne (épées, hallebarde, bouclier). */
export function rack(variant: number): Sprite {
  const ox = 17, oy = 36;
  const [c, ctx] = canvas(36, oy + 20);
  const P = proj(ox, oy);
  cube(ctx, P, 0.1, 0.2, 0.9, 0.65, 0, 4, OAK_DARK);
  for (const t of [0.16, 0.84]) line(ctx, ...P(t, 0.35, 4), ...P(t, 0.35, 25), OAK_MID);
  line(ctx, ...P(0.14, 0.35, 23), ...P(0.86, 0.35, 23), OAK_DARK);
  line(ctx, ...P(0.14, 0.35, 13), ...P(0.86, 0.35, 13), OAK_DARK);
  const blades = variant % 2 === 0 ? ['#d0d8e2', '#b8c0cc', GOLD] : ['#c8d0db', '#a3acb8', '#e08b3c'];
  for (let i = 0; i < 3; i++) {
    const u = 0.28 + i * 0.22;
    line(ctx, ...P(u, 0.4, 5), ...P(u, 0.4, 27 + (i === 1 ? 3 : 0)), blades[i]);
    px(ctx, ...P(u, 0.4, 9), GOLD, 3, 1);
  }
  // Petit bouclier appuyé sur le côté.
  const [sx, sy] = P(0.78, 0.62, 7);
  px(ctx, sx - 2, sy - 4, GOLD, 6, 6);
  px(ctx, sx - 1, sy - 3, variant % 2 ? '#345e96' : '#9c3438', 4, 4);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Planétaire céleste / astrolabe arcanique en laiton avec cristal flottant ! */
export function orrery(): Sprite {
  const [c, ctx] = canvas(36, 48);
  const cx = 18, base = 42;
  shadow(ctx, cx, base, 9, 4);
  // Piédestal octogonal sculpté.
  ellipse(ctx, cx, base - 1, 8, 3, '#523420');
  px(ctx, cx - 5, base - 15, '#734a2d', 11, 14);
  px(ctx, cx + 1, base - 15, '#523420', 5, 14);
  ellipse(ctx, cx, base - 15, 7, 3, '#9c6c42');
  ellipse(ctx, cx, base - 16, 6, 2, GOLD);
  // Anneaux d'astrolabe en laiton doré.
  px(ctx, cx, base - 25, GOLD, 1, 9);
  for (let a = 0; a < 16; a++) {
    const ang = (a / 16) * Math.PI * 2;
    px(ctx, cx + Math.round(Math.cos(ang) * 9), base - 27 + Math.round(Math.sin(ang) * 4), GOLD);
    px(ctx, cx + Math.round(Math.cos(ang) * 6), base - 27 + Math.round(Math.sin(ang) * 8), GOLD_HI);
  }
  // Sphère arcanique lumineuse au centre !
  disc(ctx, cx, base - 27, 4, '#3688c4');
  disc(ctx, cx - 1, base - 28, 2, '#88ebff');
  px(ctx, cx - 1, base - 29, '#ffffff', 1, 1);
  // Petites lunes en orbite.
  px(ctx, cx + 9, base - 29, '#ffe894', 2, 2);
  px(ctx, cx - 9, base - 25, '#88ebff', 2, 2);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Grande table de cartographe / table stratégique avec carte du royaume, compas et pions. */
export function maptable(): Sprite {
  const ox = 18, oy = 36;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  for (const [x, y] of [[0.1, 0.14], [1.9, 0.14], [0.1, 0.86], [1.9, 0.86]] as const) line(ctx, ...P(x, y, 0), ...P(x, y, 13), OAK_DARK);
  cube(ctx, P, 0.05, 0.08, 1.95, 0.92, 13, 17, '#7c4e2d', '#a67442');
  // Grande carte déroulée sur le plateau !
  fillPoly(ctx, [P(0.2, 0.18, 17), P(1.78, 0.18, 17), P(1.78, 0.82, 17), P(0.2, 0.82, 17)], '#f2e3be');
  fillPoly(ctx, [P(0.35, 0.28, 17), P(0.95, 0.3, 17), P(0.85, 0.7, 17), P(0.38, 0.68, 17)], '#6d9e52');
  fillPoly(ctx, [P(1.05, 0.26, 17), P(1.62, 0.32, 17), P(1.55, 0.72, 17), P(1.1, 0.65, 17)], '#6aa8cf');
  // Pions de stratégie colorés et bougie dorée.
  px(ctx, ...P(0.62, 0.48, 18), '#cf3838', 2, 3);
  px(ctx, ...P(1.3, 0.52, 18), '#345e96', 2, 3);
  px(ctx, ...P(0.95, 0.62, 18), GOLD_HI, 2, 2);
  const [kx, ky] = P(1.75, 0.25, 18);
  px(ctx, kx, ky - 3, '#f7f0dc', 2, 4);
  px(ctx, kx, ky - 5, '#ffd45e', 2, 2);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Estrade du maire / pupitre du conseil encadré de deux étendards royaux (3 × 1). */
export function dais(): Sprite {
  const ox = 18, oy = 48;
  const [c, ctx] = canvas(96, oy + 42);
  const P = proj(ox, oy);
  // Plateforme surélevée en chêne avec tapis cramoisi.
  cube(ctx, P, 0.04, 0.04, 2.96, 0.96, 0, 5, '#6b4226', '#963238');
  line(ctx, ...P(0.08, 0.96, 5), ...P(2.92, 0.96, 5), GOLD);
  // Pupitre central du conseil avec registre ouvert.
  cube(ctx, P, 0.95, 0.22, 2.05, 0.78, 5, 20, '#7c4e2d', '#a67442');
  fillPoly(ctx, [P(1.12, 0.28, 20), P(1.88, 0.28, 20), P(1.88, 0.72, 20), P(1.12, 0.72, 20)], '#faf1da');
  line(ctx, ...P(1.5, 0.28, 20), ...P(1.5, 0.72, 20), '#7a5230');
  // Blason doré sur la face avant du pupitre.
  const [ex, ey] = P(1.5, 0.78, 12);
  px(ctx, ex - 3, ey - 3, GOLD, 7, 6);
  px(ctx, ex - 2, ey - 2, '#2f5c9a', 5, 4);
  px(ctx, ex, ey - 1, GOLD_HI, 1, 2);
  // Deux étendards royaux sur hampe dorée !
  for (const [u, col] of [[0.35, '#2f5c9a'], [2.65, '#9c2d35']] as const) {
    const [bx, by] = P(u, 0.35, 5);
    px(ctx, bx, by - 36, GOLD, 2, 36);
    px(ctx, bx - 1, by - 38, GOLD_HI, 4, 2);
    px(ctx, bx - 4, by - 33, col, 9, 15);
    px(ctx, bx - 4, by - 18, col, 3, 3);
    px(ctx, bx + 2, by - 18, col, 3, 3);
    px(ctx, bx - 2, by - 30, GOLD_HI, 5, 1);
    px(ctx, bx, by - 28, GOLD_HI, 1, 6);
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Grappe de tonneaux cerclés de fer et sacs de grain / farine. */
export function barrel(variant: number): Sprite {
  const [c, ctx] = canvas(34, 34);
  const cx = 17, base = 28;
  shadow(ctx, cx, base, 10, 4);
  const drawBarrel = (bx: number, by: number) => {
    ellipse(ctx, bx, by, 5, 2, '#5a361f');
    px(ctx, bx - 5, by - 11, '#8c5a32', 11, 11);
    px(ctx, bx + 1, by - 11, '#663f22', 5, 11);
    px(ctx, bx - 5, by - 8, IRON, 11, 1);
    px(ctx, bx - 5, by - 3, IRON, 11, 1);
    ellipse(ctx, bx, by - 11, 5, 2, '#b07b4a');
  };
  drawBarrel(cx - 4, base - 2);
  if (variant % 2 === 0) {
    drawBarrel(cx + 5, base);
  } else {
    // Sac de farine / grain dodu appuyé contre le tonneau.
    ellipse(ctx, cx + 5, base - 3, 5, 4, '#c7b084');
    ellipse(ctx, cx + 4, base - 4, 4, 3, '#dfd0ab');
    px(ctx, cx + 4, base - 9, '#9c7848', 3, 2);
    px(ctx, cx + 3, base - 10, '#dfd0ab', 4, 2);
  }
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Coffre au trésor / malle médiévale en chêne ferré et serrure dorée. */
export function chest(variant: number): Sprite {
  const ox = 17, oy = 28;
  const [c, ctx] = canvas(36, oy + 20);
  const P = proj(ox, oy);
  const wood = variant % 2 === 0 ? '#875129' : '#634232';
  cube(ctx, P, 0.14, 0.24, 0.86, 0.78, 0, 10, wood);
  // Couvercle bombé.
  cube(ctx, P, 0.16, 0.27, 0.84, 0.75, 10, 13, tone(wood, 0.1));
  // Bandes métalliques et serrure dorée !
  for (const u of [0.28, 0.72]) {
    line(ctx, ...P(u, 0.78, 0), ...P(u, 0.78, 12), variant % 2 ? IRON : GOLD);
    line(ctx, ...P(u, 0.27, 13), ...P(u, 0.75, 13), variant % 2 ? IRON : GOLD);
  }
  line(ctx, ...P(0.14, 0.78, 9), ...P(0.86, 0.78, 9), IRON);
  px(ctx, ...P(0.5, 0.79, 9), GOLD_HI, 3, 3);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Fauteuil médiéval en chêne sculpté à coussin de velours coloré. */
export function chair(variant: number): Sprite {
  const ox = 17, oy = 30;
  const [c, ctx] = canvas(34, oy + 20);
  const P = proj(ox, oy);
  const cushion = ['#9c3438', '#315994', '#2a7c73', '#c47b28'][variant % 4];
  for (const [x, y] of [[0.2, 0.22], [0.8, 0.22], [0.2, 0.8], [0.8, 0.8]] as const) line(ctx, ...P(x, y, 0), ...P(x, y, 7), OAK_DARK);
  cube(ctx, P, 0.18, 0.2, 0.82, 0.82, 7, 10, OAK_MID);
  cube(ctx, P, 0.22, 0.26, 0.78, 0.78, 10, 12, cushion);
  // Dossier sculpté et accoudoirs.
  cube(ctx, P, 0.18, 0.18, 0.82, 0.32, 10, 22, OAK_MID);
  fillPoly(ctx, [P(0.26, 0.33, 12), P(0.74, 0.33, 12), P(0.74, 0.33, 20), P(0.26, 0.33, 20)], cushion);
  cube(ctx, P, 0.16, 0.22, 0.26, 0.78, 10, 14, OAK_DARK);
  cube(ctx, P, 0.74, 0.22, 0.84, 0.78, 10, 14, OAK_DARK);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Brasero sur pied en fer forgé : feu crépitant (0) ou cristal arcanique flottant (1). */
export function brazier(variant: number): Sprite {
  const [c, ctx] = canvas(28, 42);
  const cx = 14, base = 36;
  shadow(ctx, cx, base, 7, 3);
  const arcane = variant % 2 === 1;
  // Pied trépied en fer forgé.
  px(ctx, cx - 4, base - 3, IRON, 9, 3);
  px(ctx, cx - 2, base - 16, IRON, 5, 14);
  px(ctx, cx - 1, base - 16, IRON_HI, 2, 13);
  // Vasque.
  ellipse(ctx, cx, base - 16, 7, 3, IRON);
  ellipse(ctx, cx, base - 17, 7, 3, arcane ? '#42506b' : '#585258');
  if (arcane) {
    // Cristal arcanique flottant bleu-turquoise !
    ellipse(ctx, cx, base - 18, 5, 2, '#3a86b8');
    fillPoly(ctx, [[cx, base - 32], [cx + 4, base - 25], [cx, base - 19], [cx - 4, base - 25]], '#4abce8');
    fillPoly(ctx, [[cx, base - 32], [cx + 1, base - 25], [cx, base - 20], [cx - 3, base - 25]], '#9bf2ff');
    px(ctx, cx - 1, base - 28, '#ffffff', 1, 3);
  } else {
    // Flammes vives !
    ellipse(ctx, cx, base - 18, 5, 2, '#b83214');
    fillPoly(ctx, [[cx - 5, base - 18], [cx - 2, base - 28], [cx + 1, base - 18]], '#eb541a');
    fillPoly(ctx, [[cx - 2, base - 18], [cx + 1, base - 31], [cx + 5, base - 18]], '#ff9926');
    fillPoly(ctx, [[cx - 2, base - 18], [cx, base - 26], [cx + 2, base - 18]], '#ffe67a');
    px(ctx, cx, base - 23, '#fff9d6', 1, 3);
  }
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Chaudron bouillonnant d'herboriste (émeraude) ou d'alchimiste (améthyste) sur braises. */
export function cauldron(variant: number): Sprite {
  const [c, ctx] = canvas(30, 34);
  const cx = 15, base = 28;
  shadow(ctx, cx, base, 9, 4);
  // Braises sous le chaudron.
  ellipse(ctx, cx, base - 1, 6, 2, '#4a2012');
  px(ctx, cx - 3, base - 2, '#ff681c', 6, 2);
  px(ctx, cx - 1, base - 2, '#ffd654', 3, 1);
  // Panse en fonte.
  disc(ctx, cx, base - 8, 7, IRON);
  disc(ctx, cx - 1, base - 9, 5, '#4b505e');
  px(ctx, cx - 4, base - 11, '#7a8294', 2, 3);
  // Potion bouillonnante !
  const brew = variant % 2 === 0 ? ['#3ea846', '#8cf078'] : ['#8e44bf', '#df94ff'];
  ellipse(ctx, cx, base - 14, 6, 2, IRON_HI);
  ellipse(ctx, cx, base - 14, 5, 2, brew[0]);
  px(ctx, cx - 2, base - 15, brew[1], 3, 2);
  px(ctx, cx + 2, base - 17, brew[1], 2, 2);
  px(ctx, cx - 1, base - 19, brew[1], 1, 1);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

/** Guéridon débordant de grimoires empilés, parchemins et bougie. */
export function books(variant: number): Sprite {
  const [c, ctx] = canvas(30, 34);
  const cx = 15, base = 28;
  shadow(ctx, cx, base, 8, 3);
  px(ctx, cx - 2, base - 11, OAK_DARK, 4, 11);
  ellipse(ctx, cx, base - 11, 8, 4, '#7c4e2d');
  ellipse(ctx, cx, base - 12, 8, 4, '#a67442');
  const cols = ['#9c3438', '#315994', '#3f7d40', '#783f82'];
  // Pile de grimoires colorés.
  for (let i = 0; i < 3; i++) {
    const col = cols[(variant + i) % cols.length];
    px(ctx, cx - 6 + (i % 2), base - 15 - i * 3, col, 8, 3);
    px(ctx, cx - 5 + (i % 2), base - 14 - i * 3, '#faf1da', 6, 1);
  }
  // Bougie allumée.
  px(ctx, cx + 3, base - 18, '#f7f0dc', 2, 5);
  px(ctx, cx + 3, base - 20, '#ffd45e', 2, 2);
  px(ctx, cx + 3, base - 20, '#fff7c4', 1, 1);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

// ------------------------------------------------------------------ Meubles améliorés

/** Bibliothèque en chêne sculpté remplie de grimoires, parchemins et bougie. */
export function shelf(variant: number): Sprite {
  const ox = 18, oy = 50;
  const [c, ctx] = canvas(60, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.04, 0.02, 1.96, 0.52, 0, 42, '#6b4226');
  cube(ctx, P, 0.0, 0.0, 2.0, 0.56, 40, 43, '#7d4f2e');
  const R = rng(variant * 13 + 5);
  const colList = ['#9e3535', '#325b94', '#467a38', '#d49d35', '#783f82', '#ebe1c8', '#396e6e'];
  for (const z of [3, 15, 27]) {
    line(ctx, ...P(0.08, 0.52, z), ...P(1.92, 0.52, z), '#3d2414');
    let t = 0.12;
    while (t < 1.84) {
      const w = 0.055 + R() * 0.06, h = 7 + Math.floor(R() * 4);
      const col = colList[Math.floor(R() * colList.length)];
      fillPoly(ctx, [P(t, 0.52, z + 1), P(t + w, 0.52, z + 1), P(t + w, 0.52, z + h), P(t, 0.52, z + h)], col);
      if (R() < 0.35) px(ctx, ...P(t + w * 0.4, 0.52, z + Math.floor(h / 2)), GOLD_HI);
      t += w + 0.015 + (R() < 0.12 ? 0.12 : 0);
    }
  }
  const [cx, cy] = P(1.6, 0.3, 44);
  px(ctx, cx, cy - 3, '#f7f0dc', 2, 4);
  px(ctx, cx, cy - 5, '#ffbe38', 2, 2);
  px(ctx, cx, cy - 5, '#fff4b0', 1, 1);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Grande cheminée médiévale en pierre avec chaudron, bûches et chandeliers sur le manteau. */
export function hearth(): Sprite {
  const ox = 18, oy = 52;
  const [c, ctx] = canvas(60, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.42, 0.02, 1.58, 0.38, 24, 49, '#8c8377');
  cube(ctx, P, 0.08, 0.02, 1.92, 0.58, 0, 24, '#9c9385');
  for (let z = 6; z < 24; z += 6) line(ctx, ...P(0.08, 0.58, z), ...P(1.92, 0.58, z), '#736b60');
  cube(ctx, P, 0.0, 0.02, 2.0, 0.66, 22, 26, '#6e4528');
  // Chandeliers dorés sur le manteau.
  for (const u of [0.22, 1.78]) {
    const [cx, cy] = P(u, 0.35, 27);
    px(ctx, cx, cy - 1, GOLD, 2, 2);
    px(ctx, cx, cy - 4, '#f7f0dc', 2, 3);
    px(ctx, cx, cy - 6, '#ffd45e', 2, 2);
  }
  fillPoly(ctx, [P(0.5, 0.58, 1), P(1.5, 0.58, 1), P(1.5, 0.58, 14), P(1.22, 0.58, 18), P(0.78, 0.58, 18), P(0.5, 0.58, 14)], '#24140d');
  line(ctx, ...P(0.65, 0.58, 2), ...P(1.35, 0.58, 3), '#5a321a');
  for (const [t, h, col] of [[0.78, 10, '#e04e1e'], [1.0, 14, '#f59224'], [1.22, 9, '#e04e1e'], [1.0, 8, '#ffe066'], [1.0, 4, '#fff7c4']] as const)
    fillPoly(ctx, [P(t - 0.13, 0.58, 2), P(t + 0.13, 0.58, 2), P(t, 0.58, 2 + h)], col);
  const [kx, ky] = P(1.0, 0.58, 13);
  line(ctx, kx, ky - 4, kx, ky, IRON);
  disc(ctx, kx, ky + 1, 3, IRON);
  px(ctx, kx - 1, ky, '#68707d', 2, 1);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Buffet d'apothicaire / cuisine médiévale : bouilloire de cuivre, fioles et chopes. */
export function counter(): Sprite {
  const ox = 18, oy = 40;
  const [c, ctx] = canvas(60, oy + 28);
  const P = proj(ox, oy);
  cube(ctx, P, 0.05, 0.02, 1.95, 0.6, 0, 16, '#875731');
  fillPoly(ctx, [P(0.05, 0.02, 16), P(1.95, 0.02, 16), P(1.95, 0.6, 16), P(0.05, 0.6, 16)], '#c99b66');
  line(ctx, ...P(1, 0.6, 2), ...P(1, 0.6, 14), OAK_DARK);
  px(ctx, ...P(0.84, 0.61, 9), GOLD, 2, 1);
  px(ctx, ...P(1.16, 0.61, 9), GOLD, 2, 1);
  const [kx, ky] = P(0.5, 0.3, 18);
  disc(ctx, kx, ky - 3, 4, '#b86432');
  px(ctx, kx - 2, ky - 5, '#e89858', 2, 2);
  px(ctx, kx - 1, ky - 8, '#8a4822', 3, 2);
  for (const [t, col] of [[1.15, '#4ec4e8'], [1.4, '#e04a64'], [1.68, '#d9c49c']] as const) {
    const [x, y] = P(t, 0.32, 17);
    px(ctx, x - 1, y - 4, col, 3, 4);
    px(ctx, x, y - 6, '#e8f4fa', 1, 2);
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Bureau d'érudit / alchimiste médiéval : parchemin, plume, grimoire et orbe ou chandelle. */
export function desk(variant: number): Sprite {
  const ox = 34, oy = 34;
  const [c, ctx] = canvas(52, oy + 44);
  const P = proj(ox, oy);
  for (const [x, y] of [[0.12, 0.15], [0.68, 0.15], [0.12, 1.85], [0.68, 1.85]] as const) line(ctx, ...P(x, y, 0), ...P(x, y, 13), OAK_DARK);
  cube(ctx, P, 0.08, 0.08, 0.78, 1.92, 13, 16, '#9e6b3d');
  fillPoly(ctx, [P(0.24, 0.5, 16), P(0.68, 0.5, 16), P(0.68, 1.35, 16), P(0.24, 1.35, 16)], '#f5ebd0');
  line(ctx, ...P(0.32, 0.7, 16), ...P(0.58, 0.7, 16), '#8c7a62');
  line(ctx, ...P(0.32, 0.95, 16), ...P(0.55, 0.95, 16), '#8c7a62');
  const [qx, qy] = P(0.58, 1.25, 17);
  px(ctx, qx, qy - 1, '#262028', 2, 2);
  line(ctx, qx + 1, qy - 2, qx + 3, qy - 7, '#f7f3e6');
  const [gx, gy] = P(0.36, 1.62, 17);
  if (variant % 2 === 0 || variant === 3) {
    // Orbe arcanique lumineux !
    const orbCols = variant === 3 ? ['#8e44bf', '#df94ff'] : ['#3f8ec4', '#88e2ff'];
    px(ctx, gx - 2, gy - 1, GOLD, 5, 2);
    disc(ctx, gx, gy - 5, 4, orbCols[0]);
    disc(ctx, gx - 1, gy - 6, 2, orbCols[1]);
    px(ctx, gx - 1, gy - 7, '#ffffff', 1, 1);
  } else {
    // Chandelier doré et fiole.
    px(ctx, gx - 2, gy - 1, GOLD, 5, 2);
    px(ctx, gx, gy - 6, '#f7f0dc', 2, 5);
    px(ctx, gx, gy - 8, '#ffd45e', 2, 2);
    px(ctx, gx - 4, gy - 4, '#54c488', 3, 4);
  }
  cube(ctx, P, 0.2, 0.14, 0.65, 0.44, 16, 21, ['#8f3036', '#315994', '#2a7c73', '#783f82'][variant % 4]);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Lit médiéval à montants sculptés et courtepointe colorée. */
export function bed(variant: number): Sprite {
  const ox = 34, oy = 26;
  const [c, ctx] = canvas(52, oy + 40);
  const P = proj(ox, oy);
  const quilt = ['#9c3538', '#355e96', '#2a7c73', '#783f82', '#bf6c2a', '#4c7e3b', '#8f2d34', '#3b5882'][variant % 8];
  cube(ctx, P, 0.05, 0.0, 0.95, 0.14, 0, 23, '#6b4226');
  for (const [x, y, h] of [[0.06, 0.04, 26], [0.92, 0.04, 26], [0.06, 1.9, 15], [0.92, 1.9, 15]] as const) {
    line(ctx, ...P(x, y, 0), ...P(x, y, h), OAK_DARK);
    px(ctx, ...P(x, y, h + 1), GOLD_HI, 2, 2);
  }
  cube(ctx, P, 0.05, 0.14, 0.95, 1.95, 0, 9, '#7d4f2e');
  cube(ctx, P, 0.1, 0.2, 0.9, 0.62, 9, 13, '#f7f0dc');
  cube(ctx, P, 0.06, 0.62, 0.94, 1.95, 9, 12, quilt);
  for (let k = 1; k < 4; k++) line(ctx, ...P(0.06, 0.62 + k * 0.33, 12), ...P(0.94, 0.62 + k * 0.33, 12), tone(quilt, -0.22));
  line(ctx, ...P(0.06, 0.65, 12), ...P(0.94, 0.65, 12), GOLD);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Table ronde de taverne/maison avec chemin de table, chandelier et pain ou tarte. */
export function table(variant: number): Sprite {
  const [c, ctx] = canvas(34, 36);
  const ax = 17, ay = 19;
  const cx = ax, cy = ay + TH / 2;
  shadow(ctx, cx, cy, 10, 4);
  px(ctx, cx - 2, cy - 14, OAK_DARK, 4, 14);
  ellipse(ctx, cx, cy - 15, 11, 5, '#8c5c34');
  ellipse(ctx, cx, cy - 16, 11, 5, '#b07b47');
  // Petit chemin de table coloré.
  const cloth = ['#9c3438', '#315994', '#2a7c73', '#c47b28'][variant % 4];
  px(ctx, cx - 3, cy - 20, cloth, 6, 8);
  px(ctx, cx + 2, cy - 19, GOLD, 3, 2);
  px(ctx, cx + 3, cy - 23, '#f7f0dc', 1, 4);
  px(ctx, cx + 3, cy - 25, '#ffd45e', 1, 2);
  ellipse(ctx, cx - 4, cy - 17, 3, 2, '#d48d42');
  px(ctx, cx - 5, cy - 18, '#f0b868', 2, 1);
  outline(c, OUTLINE);
  return { img: c, ax, ay };
}

export function plant(variant: number): Sprite {
  const [c, ctx] = canvas(26, 36);
  const cx = 13, base = 30;
  const P = proj(cx, base - TH / 2);
  cube(ctx, P, 0.28, 0.28, 0.72, 0.72, 0, 8, variant % 2 ? '#8f8679' : '#ad5b34');
  const g = variant % 2 ? ['#245930', '#3d8546', '#6ec062'] : ['#2d692e', '#4f9940', '#84cc5c'];
  disc(ctx, cx, base - 16, 6, g[0]);
  disc(ctx, cx - 4, base - 13, 4, g[0]);
  disc(ctx, cx + 4, base - 13, 4, g[0]);
  disc(ctx, cx - 1, base - 17, 4, g[1]);
  disc(ctx, cx - 2, base - 19, 2, g[2]);
  px(ctx, cx + 2, base - 18, variant % 2 ? '#e85872' : '#f5ce48', 2, 2);
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base - TH / 2 };
}

// ------------------------------------------------------------------ Postes des ressources

const TOOL_TINTS = ['#3f82bf', '#4e9144', '#b87d3d', '#82488f', '#c7722c'];

export function workbench(variant: number): Sprite {
  const ox = 17, oy = 32;
  const [c, ctx] = canvas(36, oy + 20);
  const P = proj(ox, oy);
  for (const [x, y] of [[0.1, 0.1], [0.9, 0.1], [0.1, 0.9], [0.9, 0.9]] as const) line(ctx, ...P(x, y, 0), ...P(x, y, 11), OAK_DARK);
  cube(ctx, P, 0.05, 0.05, 0.95, 0.95, 11, 15, '#7c4e2d');
  const tint = TOOL_TINTS[variant % TOOL_TINTS.length];
  cube(ctx, P, 0.16, 0.18, 0.62, 0.56, 15, 22, tint);
  line(ctx, ...P(0.16, 0.56, 19), ...P(0.62, 0.56, 19), GOLD);
  cube(ctx, P, 0.55, 0.62, 0.88, 0.88, 15, 19, IRON);
  line(ctx, ...P(0.14, 0.78, 16), ...P(0.52, 0.78, 16), OAK_LIGHT);
  cube(ctx, P, 0.42, 0.7, 0.56, 0.86, 15, 18, '#757d8c');
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

export function lectern(variant: number): Sprite {
  const ox = 17, oy = 32;
  const [c, ctx] = canvas(36, oy + 20);
  const P = proj(ox, oy);
  cube(ctx, P, 0.3, 0.3, 0.7, 0.7, 0, 3, OAK_DARK);
  cube(ctx, P, 0.42, 0.42, 0.58, 0.58, 3, 15, OAK_MID);
  const cover = ['#9c3436', '#315994', '#467a38', '#783f82', '#c98e2c', '#2e6f6e'][variant % 6];
  fillPoly(ctx, [P(0.1, 0.18, 14), P(0.9, 0.18, 14), P(0.9, 0.82, 21), P(0.1, 0.82, 21)], cover);
  fillPoly(ctx, [P(0.16, 0.24, 15), P(0.49, 0.24, 15), P(0.49, 0.76, 21), P(0.16, 0.76, 21)], '#faf1da');
  fillPoly(ctx, [P(0.51, 0.24, 15), P(0.84, 0.24, 15), P(0.84, 0.76, 21), P(0.51, 0.76, 21)], '#ebe0c4');
  px(ctx, ...P(0.22, 0.62, 19), GOLD, 2, 2);
  for (const t of [0.38, 0.52]) {
    line(ctx, ...P(0.22, t, 15 + t * 6), ...P(0.44, t, 15 + t * 6), '#8c7e68');
    line(ctx, ...P(0.56, t, 15 + t * 6), ...P(0.78, t, 15 + t * 6), '#8c7e68');
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

export function board(variant: number): Sprite {
  const ox = 17, oy = 36;
  const [c, ctx] = canvas(36, oy + 20);
  const P = proj(ox, oy);
  for (const t of [0.18, 0.82]) line(ctx, ...P(t, 0.5, 0), ...P(t, 0.5, 29), OAK_DARK);
  fillPoly(ctx, [P(0.08, 0.5, 10), P(0.92, 0.5, 10), P(0.92, 0.5, 29), P(0.08, 0.5, 29)], OAK_MID);
  fillPoly(ctx, [P(0.14, 0.5, 11), P(0.86, 0.5, 11), P(0.86, 0.5, 28), P(0.14, 0.5, 28)], '#c2995f');
  fillPoly(ctx, [P(0.04, 0.5, 29), P(0.96, 0.5, 29), P(0.9, 0.5, 32), P(0.1, 0.5, 32)], '#8f3036');
  const seal = ['#4c9644', '#e0a530', '#8c8376', '#c93838'][variant % 4];
  for (const [a, z] of [[0.18, 19], [0.52, 20], [0.32, 12]] as const) {
    fillPoly(ctx, [P(a, 0.5, z), P(a + 0.28, 0.5, z), P(a + 0.28, 0.5, z + 6), P(a, 0.5, z + 6)], '#faf1da');
    px(ctx, ...P(a + 0.14, 0.5, z + 6), seal, 2, 2);
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

export function crates(variant: number): Sprite {
  const ox = 17, oy = 42;
  const [c, ctx] = canvas(36, oy + 20);
  const P = proj(ox, oy);
  const n = 1 + (variant % 3);
  const box = (x0: number, y0: number, z0: number, isChest = false) => {
    cube(ctx, P, x0, y0, x0 + 0.44, y0 + 0.44, z0, z0 + 10, isChest ? '#8a5228' : '#a8743f');
    if (isChest) {
      line(ctx, ...P(x0, y0 + 0.44, z0 + 7), ...P(x0 + 0.44, y0 + 0.44, z0 + 7), IRON);
      px(ctx, ...P(x0 + 0.22, y0 + 0.44, z0 + 6), GOLD_HI, 2, 2);
    } else {
      line(ctx, ...P(x0, y0 + 0.44, z0 + 1), ...P(x0 + 0.44, y0 + 0.44, z0 + 9), OAK_DARK);
      line(ctx, ...P(x0 + 0.44, y0, z0 + 1), ...P(x0 + 0.44, y0 + 0.44, z0 + 9), '#3d2414');
    }
  };
  box(0.06, 0.06, 0);
  box(0.5, 0.06, 0);
  box(0.06, 0.5, 0);
  box(0.5, 0.5, 0, true);
  if (n > 1) box(0.28, 0.28, 10, true);
  if (n > 2) box(0.28, 0.28, 20);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

export function kanban(variant: number): Sprite {
  const ox = 17, oy = 40;
  const [c, ctx] = canvas(36, oy + 20);
  const P = proj(ox, oy);
  for (const t of [0.15, 0.85]) line(ctx, ...P(t, 0.5, 0), ...P(t, 0.5, 31), OAK_DARK);
  fillPoly(ctx, [P(0.04, 0.5, 11), P(0.96, 0.5, 11), P(0.96, 0.5, 33), P(0.04, 0.5, 33)], OAK_MID);
  fillPoly(ctx, [P(0.09, 0.5, 12), P(0.91, 0.5, 12), P(0.91, 0.5, 31), P(0.09, 0.5, 31)], '#d9bc86');
  line(ctx, ...P(0.04, 0.5, 33), ...P(0.96, 0.5, 33), GOLD);
  const R = rng(variant * 7 + 3);
  const seals = ['#e0a530', '#3f84c4', '#4f9c4a'];
  for (let k = 0; k < 3; k++) {
    const a = 0.13 + k * 0.26;
    const m = 1 + Math.floor(R() * 3);
    for (let j = 0; j < m; j++) {
      const [px0, py0] = P(a + 0.05, 0.5, 29 - j * 6);
      px(ctx, px0, py0, '#faf1da', 5, 4);
      px(ctx, px0 + 1, py0, seals[k], 2, 1);
    }
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Grand arrière-bar / vaisselier garni de fioles, bouteilles colorées et chopes (taverne, apothicaire). */
export function barback(variant: number): Sprite {
  const ox = 18, oy = 50;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  const wood = variant % 2 ? '#613c24' : '#784b2a';
  // Corps principal & fronton sculpté.
  cube(ctx, P, 0.05, 0.04, 1.95, 0.56, 0, 38, wood, tone(wood, 0.14));
  // Fronton cintré doré au sommet.
  fillPoly(ctx, [P(0.25, 0.56, 38), P(1.75, 0.56, 38), P(1.45, 0.56, 44), P(1.0, 0.56, 46), P(0.55, 0.56, 44)], tone(wood, -0.05));
  px(ctx, ...P(1.0, 0.56, 43), GOLD_HI, 3, 2);
  // Niche sombre à deux étagères remplies de bouteilles & chopes colorées !
  fillPoly(ctx, [P(0.14, 0.56, 14), P(1.86, 0.56, 14), P(1.86, 0.56, 35), P(0.14, 0.56, 35)], '#2b1a12');
  line(ctx, ...P(0.14, 0.56, 24), ...P(1.86, 0.56, 24), OAK_LIGHT);
  const bottles = ['#d94343', '#49a6e0', '#58b84e', '#e3a638', '#a85cd6', '#e06b38', '#48c4b8'];
  for (let row = 0; row < 2; row++) {
    const bz = row === 0 ? 15 : 25;
    for (let i = 0; i < 8; i++) {
      const t = 0.22 + i * 0.21;
      const col = bottles[(i + row * 3 + variant) % bottles.length];
      const [bx, by] = P(t, 0.56, bz);
      px(ctx, bx - 1, by - 5, col, 3, 5);
      px(ctx, bx, by - 7, '#f2e8d2', 1, 2);
      px(ctx, bx - 1, by - 4, tone(col, 0.3), 1, 2);
    }
  }
  // Comptoir bas intégré avec petits tiroirs.
  cube(ctx, P, 0.04, 0.04, 1.96, 0.62, 0, 13, tone(wood, 0.08), '#ad7c4b');
  for (const t of [0.35, 1.0, 1.65]) px(ctx, ...P(t, 0.62, 8), GOLD, 2, 1);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Coffre-fort / chambre forte blindée de la mairie (fer riveté, roue dorée). */
export function vault(): Sprite {
  const ox = 18, oy = 46;
  const [c, ctx] = canvas(64, oy + 28);
  const P = proj(ox, oy);
  // Caisson d'acier massif riveté.
  cube(ctx, P, 0.14, 0.06, 1.86, 0.86, 0, 34, '#6e7580', '#969ea8');
  // Cadre de la porte blindée.
  fillPoly(ctx, [P(0.28, 0.86, 3), P(1.72, 0.86, 3), P(1.72, 0.86, 31), P(0.28, 0.86, 31)], '#555b66');
  fillPoly(ctx, [P(0.36, 0.86, 5), P(1.64, 0.86, 5), P(1.64, 0.86, 29), P(0.36, 0.86, 29)], '#7c8491');
  // Charnières de fer et rivets.
  for (const z of [9, 25]) {
    px(ctx, ...P(0.3, 0.86, z), IRON, 3, 4);
    px(ctx, ...P(1.66, 0.86, z), '#454a54', 2, 2);
  }
  // Grande roue de verrouillage dorée au centre !
  const [wx, wy] = P(1.02, 0.86, 17);
  disc(ctx, wx, wy, 5, GOLD);
  disc(ctx, wx, wy, 3, '#555b66');
  line(ctx, wx - 4, wy, wx + 4, wy, GOLD_HI);
  line(ctx, wx, wy - 4, wx, wy + 4, GOLD_HI);
  disc(ctx, wx, wy, 1, GOLD_HI);
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Tabouret rond de taverne ou de comptoir avec coussin coloré. */
export function stool(variant: number): Sprite {
  const [c, ctx] = canvas(22, 24);
  const cx = 11, base = 19;
  shadow(ctx, cx, base, 6, 3);
  // Pieds tournés en chêne.
  px(ctx, cx - 4, base - 7, OAK_DARK, 2, 7);
  px(ctx, cx + 2, base - 7, OAK_DARK, 2, 7);
  px(ctx, cx - 1, base - 6, OAK_MID, 2, 7);
  px(ctx, cx - 3, base - 3, OAK_MID, 6, 1);
  // Assise rembourrée.
  const cols = ['#a8363a', '#2e756e', '#c9882c', '#3c629c'];
  const col = cols[variant % cols.length];
  ellipse(ctx, cx, base - 8, 6, 3, OAK_DARK);
  ellipse(ctx, cx, base - 9, 5, 3, col);
  ellipse(ctx, cx - 1, base - 10, 3, 1, tone(col, 0.28));
  outline(c, OUTLINE);
  return { img: c, ax: cx, ay: base };
}

/**
 * Grande table longue (2×1) :
 * 0 banquet / taverne en chêne avec bougies & plats,
 * 1 vitrine d'exposition / table de lecture (bibliothèque),
 * 2 table de cuisine nappée de bleu avec vaisselle.
 */
export function longtable(variant: number): Sprite {
  const ox = 18, oy = 32;
  const [c, ctx] = canvas(64, oy + 26);
  const P = proj(ox, oy);
  // Pieds.
  for (const [x, y] of [[0.14, 0.14], [1.82, 0.14], [0.14, 0.82], [1.82, 0.82]] as const)
    cube(ctx, P, x, y, x + 0.1, y + 0.1, 0, 12, OAK_DARK);
  if (variant === 1) {
    // Table d'exposition / vitrine du scriptorium.
    cube(ctx, P, 0.06, 0.08, 1.94, 0.92, 9, 14, '#7d4f2b', '#b88854');
    // Vitrine en verre avec reliques / grimoires colorés !
    fillPoly(ctx, [P(0.16, 0.18, 14), P(1.84, 0.18, 14), P(1.84, 0.82, 14), P(0.16, 0.82, 14)], '#355c8a');
    px(ctx, ...P(0.45, 0.5, 16), GOLD_HI, 4, 3);
    px(ctx, ...P(1.0, 0.5, 16), '#7be3f7', 5, 3);
    px(ctx, ...P(1.55, 0.5, 16), '#e85a68', 4, 3);
    // Reflet vitré.
    line(ctx, ...P(0.24, 0.26, 15), ...P(0.65, 0.26, 15), '#d4f2ff');
    line(ctx, ...P(1.2, 0.72, 15), ...P(1.65, 0.72, 15), '#d4f2ff');
  } else if (variant === 2) {
    // Table de cuisine nappée de bleu avec assiettes et théière.
    cube(ctx, P, 0.06, 0.08, 1.94, 0.92, 10, 14, '#3e73b8', '#5c95db');
    line(ctx, ...P(0.06, 0.92, 10), ...P(1.94, 0.92, 10), '#d9ecff');
    for (const t of [0.42, 1.0, 1.56]) {
      const [px0, py0] = P(t, 0.5, 14);
      ellipse(ctx, px0, py0, 4, 2, '#f5efe0');
    }
    const [tx, ty] = P(1.0, 0.35, 16);
    px(ctx, tx - 2, ty - 3, '#c45b33', 4, 4);
    px(ctx, tx - 1, ty - 4, GOLD_HI, 2, 1);
  } else {
    // Table de banquet / conseil en chêne avec chemin de table cramoisi et chandelles.
    cube(ctx, P, 0.06, 0.08, 1.94, 0.92, 11, 14, '#80522e', '#ad7c4b');
    fillPoly(ctx, [P(0.12, 0.34, 14), P(1.88, 0.34, 14), P(1.88, 0.66, 14), P(0.12, 0.66, 14)], '#9c3438');
    line(ctx, ...P(0.12, 0.34, 14), ...P(1.88, 0.34, 14), GOLD);
    line(ctx, ...P(0.12, 0.66, 14), ...P(1.88, 0.66, 14), GOLD);
    // Chopes et chandelle.
    const [cx, cy] = P(1.0, 0.5, 15);
    px(ctx, cx, cy - 4, '#faf0d7', 2, 4);
    px(ctx, cx, cy - 6, '#ffe066', 2, 2);
    const [mx, my] = P(0.42, 0.5, 15);
    px(ctx, mx - 1, my - 3, '#b88346', 3, 4);
    px(ctx, mx - 1, my - 4, '#fff7e0', 3, 1);
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Comptoir modulaire 1×1 (s'assemble en longs bars en L pour taverne, accueil ou boulangerie). */
export function barcounter(variant: number): Sprite {
  const ox = 17, oy = 26;
  const [c, ctx] = canvas(34, oy + 20);
  const P = proj(ox, oy);
  const wood = variant % 3 === 1 ? '#6e4526' : '#855530';
  cube(ctx, P, 0.02, 0.02, 0.98, 0.98, 0, 14, wood, '#b88754');
  // Moulure & barre repose-pied en laiton.
  line(ctx, ...P(0.06, 0.98, 12), ...P(0.94, 0.98, 12), tone(wood, 0.2));
  line(ctx, ...P(0.06, 0.98, 3), ...P(0.94, 0.98, 3), GOLD);
  line(ctx, ...P(0.98, 0.06, 3), ...P(0.98, 0.94, 3), '#b38632');
  // Petit accessoire selon la variante : chope, registre ouvert, lanterne ou pain doré.
  if (variant % 4 === 1) {
    // Registre ouvert / parchemin.
    fillPoly(ctx, [P(0.24, 0.28, 14), P(0.76, 0.28, 14), P(0.76, 0.72, 14), P(0.24, 0.72, 14)], '#f7edd2');
    line(ctx, ...P(0.5, 0.28, 14), ...P(0.5, 0.72, 14), '#8a7254');
  } else if (variant % 4 === 2) {
    // Petite lanterne de comptoir.
    const [lx, ly] = P(0.5, 0.5, 15);
    px(ctx, lx - 2, ly - 5, IRON, 4, 6);
    px(ctx, lx - 1, ly - 4, '#ffd966', 2, 4);
    px(ctx, lx, ly - 3, '#fff9d6', 1, 2);
  } else if (variant % 4 === 3) {
    // Miches de pain / pâtisseries dorées (boulangerie / taverne).
    const [bx, by] = P(0.48, 0.5, 15);
    ellipse(ctx, bx, by - 1, 5, 3, '#c98038');
    ellipse(ctx, bx - 1, by - 2, 3, 2, '#e3a554');
  }
  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

/** Nuance de la tranche 3D du plancher d'une pièce (bois ou pierre sombre). */
export function floorSlabColors(wallTone: number): [string, string] {
  const isStone = wallTone === 7 || wallTone === 8 || wallTone === 11;
  if (isStone) return ['#524d49', '#383432'];
  return [mixHex('#6b4426', '#4a2e1a', 0.2), '#3d2415'];
}
