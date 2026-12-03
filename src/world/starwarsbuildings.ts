import type { BuildingSprite, BuildingStyle } from './buildings';
import { TH, TW } from './map';
import { canvas, ellipse, fillPoly, fillPolyFn, hash, line, outline, px, tone, type Ctx, type Pt } from './pixel';

type Proj = (x: number, y: number, z?: number) => Pt;
type Face = 'x' | 'y';

const OUTLINE = '#1d1612';
const ADOBE_CREAM = '#e5cfa7';
const ADOBE_WARM = '#d9b584';
const ADOBE_OCHRE = '#c99762';
const SANDSTONE = '#cbb28a';
const DURA_DARK = '#2a303a';
const DURA_MID = '#485261';
const DURA_LIGHT = '#758294';
const IMP_WHITE = '#dce2e8';
const REBEL_ORANGE = '#e86f2c';
const REBEL_RED = '#c93b2b';
const GOLD = '#f0c040';
const HOLO_BLUE = '#38d4ff';
const HOLO_PALE = '#b5f3ff';
const KYBER_GREEN = '#38e882';
const NABOO_TEAL = '#2c7d78';
const AMBER = '#ffaa3b';
const BESKAR = '#3a424f';

function makeProj(ox: number, oy: number): Proj {
  return (x: number, y: number, z = 0): Pt => [ox + ((x - y) * TW) / 2, oy + ((x + y) * TH) / 2 - z];
}

function h01(a: number, b: number, seed = 0) {
  let n = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(seed | 0, 982451653);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function groundShadow(ctx: Ctx, P: Proj, x0 = 0, y0 = 0, x1 = 3, y1 = 3) {
  ctx.globalAlpha = 0.28;
  fillPoly(ctx, [P(x0, y1 + 0.35), P(x1 + 0.45, y1 + 0.35), P(x1 + 0.45, y0 + 0.1), P(x1, y0), P(x1, y1), P(x0, y1)], '#2a1d11');
  ctx.globalAlpha = 1;
}

function box3(ctx: Ctx, P: Proj, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, base: string, topCol?: string) {
  fillPoly(ctx, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], base);
  fillPoly(ctx, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], tone(base, -0.22));
  fillPoly(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], topCol ?? tone(base, 0.14));
}

type SwWallTex = 'adobe' | 'durasteel' | 'sandstone' | 'corrugated' | 'imperial';

/** Pan de façade Star Wars texturé (adobe Tatooine, duracier riveté, grès Jedi/Naboo, tôle cargo ou blindage impérial). */
function swWall(
  ctx: Ctx,
  ox: number,
  oy: number,
  P: Proj,
  face: Face,
  pos: number,
  u0: number,
  u1: number,
  z0: number,
  z1: number,
  base: string,
  tex: SwWallTex,
  seed: number,
) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  const pts: Pt[] = [Q(u0, z0), Q(u1, z0), Q(u1, z1), Q(u0, z1)];
  const col = face === 'y' ? base : tone(base, -0.22);
  const dark = tone(col, -0.22);
  const light = tone(col, 0.14);

  fillPolyFn(ctx, pts, (sx, sy) => {
    const u = face === 'y' ? pos + (sx - ox) / 16 : pos - (sx - ox) / 16;
    const z = oy + (u + pos) * 8 - sy;
    let c = col;
    if (tex === 'adobe') {
      const n = h01(Math.floor(u * 6), Math.floor(z / 3), seed);
      if (n < 0.14) c = tone(col, -0.09);
      else if (n > 0.88) c = light;
      if (z < z0 + 3) c = tone(c, -0.14);
      if (z > z1 - 2) c = light;
    } else if (tex === 'durasteel') {
      const rz = Math.floor(z / 6);
      const cu = Math.floor(u / 0.65);
      const lz = z - rz * 6;
      const lu = u - cu * 0.65;
      if (lz < 0.85 || lu < 0.06) c = dark;
      else if (lz > 5.1) c = light;
      else if (h01(cu, rz, seed) < 0.22) c = tone(col, -0.1);
    } else if (tex === 'imperial') {
      const rz = Math.floor(z / 8);
      const cu = Math.floor(u / 0.8);
      if (z - rz * 8 < 0.9 || u - cu * 0.8 < 0.05) c = dark;
      else if (z > z1 - 2) c = light;
    } else if (tex === 'corrugated') {
      const rib = Math.floor(u * 13) % 2;
      c = rib === 0 ? col : dark;
      if (z < z0 + 2 || z > z1 - 2) c = tone(col, -0.26);
    } else {
      // Grès taillé Naboo / Temple Jedi.
      const row = Math.floor(z / 5);
      const off = (row % 2) * 0.35;
      const cu = Math.floor((u + off) / 0.7);
      const lz = z - row * 5;
      const lu = (u + off) - cu * 0.7;
      if (lz < 0.75 || lu < 0.06) c = dark;
      else if (h01(cu, row, seed) > 0.78) c = light;
    }
    if (z < z0 + 2) c = tone(c, -0.15);
    return c;
  });
}

/** Bandeau décoratif ou liseré de faction le long d'une façade. */
function trimStrip(ctx: Ctx, P: Proj, face: Face, pos: number, u0: number, u1: number, z: number, col: string, thick = 2) {
  const Q = (u: number, zz: number): Pt => (face === 'y' ? P(u, pos, zz) : P(pos, u, zz));
  for (let i = 0; i < thick; i++) {
    line(ctx, ...Q(u0, z + i), ...Q(u1, z + i), i === thick - 1 ? tone(col, 0.18) : col);
  }
}

/** Coupole Tatooine / Naboo arrondie posée sur un toit. */
function dome3(ctx: Ctx, P: Proj, cx: number, cy: number, z: number, rx: number, ry: number, h: number, base: string, bandCol?: string) {
  const [x, y] = P(cx, cy, z);
  const dark = tone(base, -0.22);
  const hi = tone(base, 0.18);
  // Base circulaire du dôme.
  ellipse(ctx, x, y, rx, ry, dark);
  // Couches empilées pour former une demi-sphère pixel-art lisse.
  for (let i = 1; i <= h; i++) {
    const t = i / h;
    const f = Math.sqrt(Math.max(0, 1 - t * t));
    const rxi = Math.max(2, Math.round(rx * f));
    const ryi = Math.max(1, Math.round(ry * f));
    const col = i === 2 && bandCol ? bandCol : t > 0.7 ? hi : base;
    ellipse(ctx, x, y - i, rxi, ryi, col);
    if (rxi > 4) ellipse(ctx, x - Math.round(rxi * 0.22), y - i, Math.max(1, Math.round(rxi * 0.45)), Math.max(1, Math.round(ryi * 0.6)), hi);
  }
  // Petit évent au sommet du dôme.
  px(ctx, x - 2, y - h - 1, dark, 4, 2);
}

/** Porte blindée Star Wars (sas coulissant octogonal ou arche Tatooine) avec voyant de contrôle. */
function swDoor(ctx: Ctx, P: Proj, face: Face, pos: number, uMid: number, halfW: number, h: number, accent: string, night: boolean, arched = false) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  if (arched) {
    fillPoly(ctx, [Q(uMid - halfW - 0.1, 0), Q(uMid + halfW + 0.1, 0), Q(uMid + halfW + 0.1, h - 2), Q(uMid + halfW * 0.5, h + 3), Q(uMid - halfW * 0.5, h + 3), Q(uMid - halfW - 0.1, h - 2)], tone(ADOBE_OCHRE, -0.25));
    fillPoly(ctx, [Q(uMid - halfW, 0), Q(uMid + halfW, 0), Q(uMid + halfW, h - 2), Q(uMid + halfW * 0.45, h + 1), Q(uMid - halfW * 0.45, h + 1), Q(uMid - halfW, h - 2)], night ? '#382414' : '#261a12');
    if (night) {
      fillPoly(ctx, [Q(uMid - halfW * 0.7, 1), Q(uMid + halfW * 0.7, 1), Q(uMid + halfW * 0.7, h - 3), Q(uMid - halfW * 0.7, h - 3)], '#d98a36');
    }
    line(ctx, ...Q(uMid, 0), ...Q(uMid, h), '#1a120d');
    px(ctx, ...Q(uMid + halfW + 0.15, 8), accent, 2, 3);
    return;
  }
  // Sas octogonal / trapézoïdal de vaisseau.
  fillPoly(ctx, [Q(uMid - halfW - 0.08, 0), Q(uMid + halfW + 0.08, 0), Q(uMid + halfW + 0.08, h + 2), Q(uMid - halfW - 0.08, h + 2)], DURA_DARK);
  fillPoly(ctx, [Q(uMid - halfW, 0), Q(uMid + halfW, 0), Q(uMid + halfW, h - 2), Q(uMid + halfW * 0.65, h + 1), Q(uMid - halfW * 0.65, h + 1), Q(uMid - halfW, h - 2)], '#363f4d');
  line(ctx, ...Q(uMid, 0), ...Q(uMid, h + 1), '#181d26');
  line(ctx, ...Q(uMid - halfW * 0.65, h + 2), ...Q(uMid + halfW * 0.65, h + 2), night ? '#ffffff' : accent);
  line(ctx, ...Q(uMid - halfW * 0.65, h + 1), ...Q(uMid + halfW * 0.65, h + 1), accent);
  px(ctx, ...Q(uMid + halfW + 0.14, 9), night ? HOLO_BLUE : accent, 2, 3);
}

/** Hublot / fenêtre blindée Star Wars (lueur chaude ou bleue holo la nuit). */
function swWindow(ctx: Ctx, P: Proj, face: Face, pos: number, u0: number, u1: number, z0: number, z1: number, night: boolean, col = AMBER) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  fillPoly(ctx, [Q(u0, z0), Q(u1, z0), Q(u1, z1), Q(u0, z1)], DURA_DARK);
  const pad = 0.05;
  const gCol = night ? col : '#26384a';
  fillPoly(ctx, [Q(u0 + pad, z0 + 1), Q(u1 - pad, z0 + 1), Q(u1 - pad, z1 - 1), Q(u0 + pad, z1 - 1)], gCol);
  line(ctx, ...Q(u0 + pad + 0.03, z1 - 2), ...Q(u1 - pad - 0.03, z1 - 2), night ? '#fff4d6' : '#6f95b5');
}

/** Mini vaporateur d'humidité (Tatooine) sur toit ou à côté d'une maison. */
function miniVaporator(ctx: Ctx, P: Proj, x: number, y: number, z: number, h = 18) {
  const [vx, vy] = P(x, y, z);
  px(ctx, vx - 2, vy - 3, DURA_MID, 5, 4);
  px(ctx, vx - 1, vy - h, '#99a4b3', 3, h - 2);
  px(ctx, vx, vy - h, '#dce3ec', 1, h - 2);
  px(ctx, vx - 4, vy - Math.round(h * 0.62), DURA_LIGHT, 9, 2);
  px(ctx, vx - 3, vy - Math.round(h * 0.85), DURA_MID, 7, 2);
  px(ctx, vx - 1, vy - h - 2, HOLO_BLUE, 2, 2);
}

/** Parabole radar de base rebelle / spatioport. */
function radarDish(ctx: Ctx, P: Proj, x: number, y: number, z: number, accent = REBEL_ORANGE) {
  const [rx, ry] = P(x, y, z);
  px(ctx, rx - 1, ry - 8, DURA_MID, 3, 8);
  ellipse(ctx, rx + 1, ry - 11, 7, 5, '#cfd6df');
  ellipse(ctx, rx + 2, ry - 11, 5, 3, '#97a3b3');
  line(ctx, rx + 2, ry - 11, rx + 6, ry - 15, DURA_DARK);
  px(ctx, rx + 6, ry - 16, accent, 2, 2);
}

/** Petit droïde astromécano (style R2) garé devant un bâtiment ! */
function miniAstromech(ctx: Ctx, P: Proj, x: number, y: number, z: number, accent = '#2e6ec9') {
  const [dx, dy] = P(x, y, z);
  px(ctx, dx - 3, dy - 7, '#e8edf2', 6, 7);
  px(ctx, dx - 3, dy - 10, '#c8d2de', 6, 3);
  px(ctx, dx - 2, dy - 11, '#dce4ee', 4, 1);
  px(ctx, dx - 2, dy - 9, accent, 4, 1);
  px(ctx, dx, dy - 10, '#141922', 2, 1);
  px(ctx, dx - 2, dy - 6, accent, 4, 1);
  px(ctx, dx - 1, dy - 4, accent, 2, 2);
  px(ctx, dx - 4, dy - 4, '#cfd6df', 1, 5);
  px(ctx, dx + 3, dy - 4, '#cfd6df', 1, 5);
}

/** Auvent en toile tendue de bazar / cantina du désert. */
function desertAwning(ctx: Ctx, P: Proj, face: Face, pos: number, u0: number, u1: number, z: number, col1: string, col2: string) {
  const Q = (u: number, p: number, zz: number): Pt => (face === 'y' ? P(u, p, zz) : P(p, u, zz));
  const strips = 5;
  const du = (u1 - u0) / strips;
  for (let i = 0; i < strips; i++) {
    const a = u0 + i * du, b = a + du;
    const c = i % 2 === 0 ? col1 : col2;
    fillPoly(ctx, [Q(a, pos, z), Q(b, pos, z), Q(b, pos + 0.45, z - 5), Q(a, pos + 0.45, z - 5)], c);
    line(ctx, ...Q(a, pos + 0.45, z - 5), ...Q(b, pos + 0.45, z - 5), tone(c, -0.28));
  }
}

/** Panneau enseigne lumineuse Aurebesh. */
function aurebeshSign(ctx: Ctx, P: Proj, face: Face, pos: number, u0: number, u1: number, z: number, glowCol: string, night: boolean) {
  const Q = (u: number, zz: number): Pt => (face === 'y' ? P(u, pos + 0.08, zz) : P(pos + 0.08, u, zz));
  fillPoly(ctx, [Q(u0, z), Q(u1, z), Q(u1, z + 6), Q(u0, z + 6)], DURA_DARK);
  const c = night ? glowCol : tone(glowCol, -0.2);
  line(ctx, ...Q(u0 + 0.06, z + 5), ...Q(u1 - 0.06, z + 5), c);
  line(ctx, ...Q(u0 + 0.06, z + 1), ...Q(u1 - 0.06, z + 1), c);
  const steps = 4;
  for (let i = 0; i < steps; i++) {
    const u = u0 + 0.12 + (i / steps) * (u1 - u0 - 0.24);
    const [sx, sy] = Q(u, z + 3);
    px(ctx, sx, sy, night ? '#ffffff' : glowCol, 2, 2);
  }
}

// ------------------------------------------------------------------ 1. Atelier Droïde (forge)
function buildSwForge(door: Face, night: boolean): BuildingSprite {
  const W = 128, H = 132, ox = 64, oy = 74;
  const P = makeProj(ox, oy);
  const [c, ctx] = canvas(W, H);
  groundShadow(ctx, P, 0.1, 0.1, 2.95, 2.95);

  // Corps principal d'atelier mécanique (duracier patiné + tôle ondulée brun Sandcrawler).
  swWall(ctx, ox, oy, P, 'y', 2.85, 0.15, 2.85, 0, 32, '#7d563c', 'corrugated', 101);
  swWall(ctx, ox, oy, P, 'x', 2.85, 0.15, 2.85, 0, 32, '#694732', 'durasteel', 102);
  fillPoly(ctx, [P(0.15, 0.15, 32), P(2.85, 0.15, 32), P(2.85, 2.85, 32), P(0.15, 2.85, 32)], '#4d535e');

  // Bandes orange Rebelle / mécano sur le bandeau supérieur.
  trimStrip(ctx, P, 'y', 2.85, 0.15, 2.85, 28, REBEL_ORANGE, 2);
  trimStrip(ctx, P, 'x', 2.85, 0.15, 2.85, 28, REBEL_ORANGE, 2);

  // Conduit d'échappement ionique sur la gauche du toit (coordonnées alignées avec la fumée de `forge` !).
  box3(ctx, P, 0.35, 0.3, 1.15, 1.05, 32, 64, '#454c59', '#6b7587');
  box3(ctx, P, 0.25, 0.2, 1.25, 1.15, 62, 66, '#2a303a', '#485261');
  const [fx, fy] = P(0.75, 1.05, 50);
  px(ctx, fx - 4, fy - 2, night ? AMBER : '#c96f28', 8, 3);

  // Dôme de ventilation & grue à droïdes sur le toit.
  dome3(ctx, P, 2.05, 1.5, 32, 16, 8, 12, '#6d7785', REBEL_ORANGE);
  miniVaporator(ctx, P, 2.45, 0.55, 32, 16);

  // Grande baie d'atelier lumineuse + sas principal.
  swDoor(ctx, P, door, 2.85, 1.5, 0.48, 20, REBEL_ORANGE, night, false);
  const other: Face = door === 'x' ? 'y' : 'x';
  // Baie de soudure plasma glowing orange/cyan !
  swWindow(ctx, P, other, 2.85, 0.5, 1.45, 9, 22, true, night ? AMBER : '#e89535');
  swWindow(ctx, P, other, 2.85, 1.75, 2.5, 11, 22, night, HOLO_BLUE);
  aurebeshSign(ctx, P, door, 2.85, 0.75, 2.25, 21, AMBER, night);

  // Petit droïde R2 garé devant l'atelier !
  if (door === 'x') miniAstromech(ctx, P, 3.05, 2.35, 0, '#2e6ec9');
  else miniAstromech(ctx, P, 2.35, 3.05, 0, '#2e6ec9');

  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 2. Archives Jedi (library)
function buildSwLibrary(door: Face, night: boolean): BuildingSprite {
  const W = 128, H = 148, ox = 64, oy = 86;
  const P = makeProj(ox, oy);
  const [c, ctx] = canvas(W, H);
  groundShadow(ctx, P, 0.1, 0.1, 2.95, 2.95);

  // Socle ziggourat façon Temple Jedi (calcaire sable + filets or).
  swWall(ctx, ox, oy, P, 'y', 2.85, 0.15, 2.85, 0, 26, SANDSTONE, 'sandstone', 201);
  swWall(ctx, ox, oy, P, 'x', 2.85, 0.15, 2.85, 0, 26, SANDSTONE, 'sandstone', 202);
  fillPoly(ctx, [P(0.15, 0.15, 26), P(2.85, 0.15, 26), P(2.85, 2.85, 26), P(0.15, 2.85, 26)], '#d9c5a0');
  trimStrip(ctx, P, 'y', 2.85, 0.15, 2.85, 24, GOLD, 2);
  trimStrip(ctx, P, 'x', 2.85, 0.15, 2.85, 24, GOLD, 2);

  // Second niveau en retrait (pyramide tronquée du Temple Jedi !).
  swWall(ctx, ox, oy, P, 'y', 2.4, 0.55, 2.45, 26, 44, '#e3d0ae', 'sandstone', 203);
  swWall(ctx, ox, oy, P, 'x', 2.45, 0.55, 2.4, 26, 44, '#e3d0ae', 'sandstone', 204);
  fillPoly(ctx, [P(0.55, 0.55, 44), P(2.45, 0.55, 44), P(2.45, 2.4, 44), P(0.55, 2.4, 44)], '#b59d78');

  // Flèche centrale + 2 flèches latérales emblématiques du Temple Jedi !
  const spire = (cx: number, cy: number, z0: number, h: number, w: number) => {
    box3(ctx, P, cx - w, cy - w, cx + w, cy + w, z0, z0 + h * 0.55, '#d6c19b', GOLD);
    const [tx, ty] = P(cx, cy, z0 + h);
    fillPoly(ctx, [P(cx - w, cy + w, z0 + h * 0.55), P(cx + w, cy + w, z0 + h * 0.55), [tx, ty]], '#e5d4b3');
    fillPoly(ctx, [P(cx + w, cy - w, z0 + h * 0.55), P(cx + w, cy + w, z0 + h * 0.55), [tx, ty]], '#b89f76');
    px(ctx, tx, ty - 3, night ? HOLO_PALE : GOLD, 1, 4);
  };
  spire(0.85, 0.85, 44, 20, 0.22);
  spire(2.15, 0.85, 44, 20, 0.22);
  spire(1.5, 1.45, 44, 28, 0.34);

  // Holocron Jedi bleu flottant au sommet de la flèche centrale !
  const [hx, hy] = P(1.5, 1.45, 76);
  fillPoly(ctx, [[hx, hy - 6], [hx + 6, hy - 2], [hx, hy + 2], [hx - 6, hy - 2]], HOLO_BLUE);
  fillPoly(ctx, [[hx, hy - 4], [hx + 3, hy - 2], [hx, hy], [hx - 3, hy - 2]], HOLO_PALE);

  // Hautes fenêtres bleues des Archives + portail en arche dorée.
  swDoor(ctx, P, door, 2.85, 1.5, 0.44, 20, HOLO_BLUE, night, true);
  swWindow(ctx, P, 'y', 2.4, 0.9, 1.35, 30, 41, true, night ? HOLO_PALE : HOLO_BLUE);
  swWindow(ctx, P, 'y', 2.4, 1.65, 2.1, 30, 41, true, night ? HOLO_PALE : HOLO_BLUE);
  swWindow(ctx, P, 'x', 2.45, 0.9, 1.35, 30, 41, true, night ? HOLO_PALE : HOLO_BLUE);
  swWindow(ctx, P, 'x', 2.45, 1.65, 2.1, 30, 41, true, night ? HOLO_PALE : HOLO_BLUE);
  const other: Face = door === 'x' ? 'y' : 'x';
  swWindow(ctx, P, other, 2.85, 0.55, 1.15, 8, 20, night, HOLO_BLUE);
  swWindow(ctx, P, other, 2.85, 1.85, 2.45, 8, 20, night, HOLO_BLUE);

  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 3. Poste de Commandement (townhall)
function buildSwTownhall(door: Face, night: boolean): BuildingSprite {
  const W = 128, H = 148, ox = 64, oy = 84;
  const P = makeProj(ox, oy);
  const [c, ctx] = canvas(W, H);
  groundShadow(ctx, P, 0.1, 0.1, 2.95, 2.95);

  // Bunker de commandement Rebelle (alliage blanc cassé & duracier gris + bande orange Phénix).
  swWall(ctx, ox, oy, P, 'y', 2.85, 0.15, 2.85, 0, 28, IMP_WHITE, 'imperial', 301);
  swWall(ctx, ox, oy, P, 'x', 2.85, 0.15, 2.85, 0, 28, '#c7cfd9', 'imperial', 302);
  fillPoly(ctx, [P(0.15, 0.15, 28), P(2.85, 0.15, 28), P(2.85, 2.85, 28), P(0.15, 2.85, 28)], '#7d8899');
  trimStrip(ctx, P, 'y', 2.85, 0.15, 2.85, 23, REBEL_ORANGE, 3);
  trimStrip(ctx, P, 'x', 2.85, 0.15, 2.85, 23, REBEL_ORANGE, 3);

  // Passerelle tactique supérieure (tour de contrôle de base Rebelle).
  swWall(ctx, ox, oy, P, 'y', 2.3, 0.65, 2.35, 28, 50, '#aeb8c7', 'durasteel', 303);
  swWall(ctx, ox, oy, P, 'x', 2.35, 0.65, 2.3, 28, 50, '#96a2b3', 'durasteel', 304);
  fillPoly(ctx, [P(0.65, 0.65, 50), P(2.35, 0.65, 50), P(2.35, 2.3, 50), P(0.65, 2.3, 50)], '#586475');

  // Baies panoramiques de salle tactique (lueur holo cyan !).
  swWindow(ctx, P, 'y', 2.3, 0.85, 2.15, 36, 46, true, night ? HOLO_PALE : HOLO_BLUE);
  swWindow(ctx, P, 'x', 2.35, 0.85, 2.1, 36, 46, true, night ? HOLO_PALE : HOLO_BLUE);

  // Grande parabole radar & mât de communication impérial/rebelle au sommet !
  radarDish(ctx, P, 1.15, 1.15, 50, REBEL_ORANGE);
  const [mx, my] = P(1.95, 1.1, 50);
  line(ctx, mx, my, mx, my - 24, DURA_LIGHT);
  line(ctx, mx - 5, my - 15, mx + 5, my - 15, IMP_WHITE);
  px(ctx, mx - 1, my - 26, REBEL_RED, 3, 2);
  px(ctx, mx, my - 26, '#ffffff', 1, 1);

  // Emblème orange stylisé + sas principal.
  swDoor(ctx, P, door, 2.85, 1.5, 0.48, 19, HOLO_BLUE, night, false);
  const other: Face = door === 'x' ? 'y' : 'x';
  swWindow(ctx, P, other, 2.85, 0.45, 1.15, 9, 18, night, HOLO_BLUE);
  swWindow(ctx, P, other, 2.85, 1.85, 2.55, 9, 18, night, HOLO_BLUE);
  // Petit emblème Phénix orange au-dessus du sas.
  const [ex, ey] = door === 'x' ? P(2.88, 1.5, 25) : P(1.5, 2.88, 25);
  px(ctx, ex - 2, ey - 1, REBEL_RED, 5, 3);
  px(ctx, ex - 1, ey - 2, GOLD, 3, 2);

  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 4. Hangar Cargo (warehouse)
function buildSwWarehouse(door: Face, night: boolean): BuildingSprite {
  const W = 128, H = 126, ox = 64, oy = 70;
  const P = makeProj(ox, oy);
  const [c, ctx] = canvas(W, H);
  groundShadow(ctx, P, 0.08, 0.08, 2.95, 2.95);

  // Hangar spatioport voûté en duracier & béton désertique.
  swWall(ctx, ox, oy, P, 'y', 2.85, 0.15, 2.85, 0, 26, '#878b91', 'durasteel', 401);
  swWall(ctx, ox, oy, P, 'x', 2.85, 0.15, 2.85, 0, 26, '#71767d', 'corrugated', 402);
  // Toit hangar bombé avec nervures d'acier.
  fillPoly(ctx, [P(0.15, 0.15, 26), P(2.85, 0.15, 26), P(2.85, 2.85, 26), P(0.15, 2.85, 26)], '#585e69');
  box3(ctx, P, 0.3, 0.4, 2.7, 2.6, 26, 33, '#6f7682', '#9098a6');
  // Bande jaune/noire de sécurité cargo.
  trimStrip(ctx, P, 'y', 2.85, 0.15, 2.85, 23, GOLD, 2);
  trimStrip(ctx, P, 'x', 2.85, 0.15, 2.85, 23, GOLD, 2);

  // Caisses cargo impériales & mini landspeeder garé sur la plateforme supérieure !
  box3(ctx, P, 0.55, 0.55, 1.2, 1.15, 33, 41, '#c96f28', '#e69043');
  box3(ctx, P, 1.3, 0.6, 1.85, 1.1, 33, 39, '#4c6d82', '#6d94ad');
  // Mini chasseur / navette posée sur le pad du toit !
  const [sx, sy] = P(1.85, 1.9, 35);
  fillPoly(ctx, [[sx - 12, sy + 2], [sx + 10, sy - 6], [sx + 14, sy - 3], [sx - 6, sy + 6]], IMP_WHITE);
  fillPoly(ctx, [[sx - 6, sy - 4], [sx + 6, sy + 4], [sx + 2, sy + 6], [sx - 10, sy - 2]], '#c4cdd6');
  px(ctx, sx + 2, sy - 3, REBEL_RED, 5, 2);
  px(ctx, sx - 2, sy - 1, '#26384a', 4, 2);
  px(ctx, sx - 11, sy + 2, HOLO_BLUE, 2, 2);

  // Grande porte de soute blindée.
  swDoor(ctx, P, door, 2.85, 1.5, 0.64, 20, GOLD, night, false);
  const other: Face = door === 'x' ? 'y' : 'x';
  swWindow(ctx, P, other, 2.85, 0.5, 1.3, 14, 20, night, AMBER);
  swWindow(ctx, P, other, 2.85, 1.7, 2.5, 14, 20, night, AMBER);

  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 5. La Cantina (workspace)
function buildSwWorkspace(door: Face, night: boolean): BuildingSprite {
  const W = 128, H = 132, ox = 64, oy = 74;
  const P = makeProj(ox, oy);
  const [c, ctx] = canvas(W, H);
  groundShadow(ctx, P, 0.1, 0.1, 2.95, 2.95);

  // Cantina emblématique de Mos Eisley : murs en adobe sable chaleureux + grande coupole !
  swWall(ctx, ox, oy, P, 'y', 2.85, 0.15, 2.85, 0, 26, ADOBE_WARM, 'adobe', 501);
  swWall(ctx, ox, oy, P, 'x', 2.85, 0.15, 2.85, 0, 26, ADOBE_WARM, 'adobe', 502);
  fillPoly(ctx, [P(0.15, 0.15, 26), P(2.85, 0.15, 26), P(2.85, 2.85, 26), P(0.15, 2.85, 26)], '#cfa674');
  // Parapet crénelé en adobe tout autour du toit-terrasse.
  trimStrip(ctx, P, 'y', 2.85, 0.15, 2.85, 25, '#eed7ae', 2);
  trimStrip(ctx, P, 'x', 2.85, 0.15, 2.85, 25, '#eed7ae', 2);

  // Grande coupole principale + petite coupole latérale !
  dome3(ctx, P, 1.35, 1.35, 26, 22, 11, 18, ADOBE_CREAM, '#99462b');
  dome3(ctx, P, 2.35, 0.7, 26, 10, 5, 9, ADOBE_WARM, NABOO_TEAL);

  // Auvent rayé du désert + enseigne néon Aurebesh "CANTINA" !
  const other: Face = door === 'x' ? 'y' : 'x';
  desertAwning(ctx, P, other, 2.85, 0.35, 2.65, 17, '#b53f2a', '#e8cfa4');
  aurebeshSign(ctx, P, door, 2.85, 0.65, 2.35, 20, HOLO_BLUE, night);
  aurebeshSign(ctx, P, other, 2.85, 0.85, 2.15, 20, AMBER, night);

  // Portail en arche chaleureux de la Cantina + fenêtres lumineuses.
  swDoor(ctx, P, door, 2.85, 1.5, 0.5, 18, AMBER, night, true);
  swWindow(ctx, P, other, 2.85, 0.55, 1.2, 6, 13, true, night ? '#ffd066' : '#e09a43');
  swWindow(ctx, P, other, 2.85, 1.8, 2.45, 6, 13, true, night ? '#ffd066' : '#e09a43');

  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 6. Ferme d'humidité / Domaine du joueur (home)
function buildSwHome(door: Face, night: boolean): BuildingSprite {
  const W = 128, H = 132, ox = 64, oy = 74;
  const P = makeProj(ox, oy);
  const [c, ctx] = canvas(W, H);
  groundShadow(ctx, P, 0.1, 0.1, 2.95, 2.95);

  // Ferme d'humidité façon Lars Homestead : patio blanc sable + dôme blanchi à la chaux + vaporateur !
  swWall(ctx, ox, oy, P, 'y', 2.85, 0.15, 2.85, 0, 22, '#ebe0c9', 'adobe', 601);
  swWall(ctx, ox, oy, P, 'x', 2.85, 0.15, 2.85, 0, 22, '#e3d5ba', 'adobe', 602);
  fillPoly(ctx, [P(0.15, 0.15, 22), P(2.85, 0.15, 22), P(2.85, 2.85, 22), P(0.15, 2.85, 22)], '#d6c4a3');
  trimStrip(ctx, P, 'y', 2.85, 0.15, 2.85, 20, NABOO_TEAL, 2);
  trimStrip(ctx, P, 'x', 2.85, 0.15, 2.85, 20, NABOO_TEAL, 2);

  // Dôme résidentiel blanchi + coupole secondaire.
  dome3(ctx, P, 1.25, 1.35, 22, 20, 10, 17, '#f2e8d5', NABOO_TEAL);
  // Petit panneau solaire incliné sur la terrasse droite.
  fillPoly(ctx, [P(2.0, 1.8, 23), P(2.65, 1.8, 23), P(2.65, 2.55, 28), P(2.0, 2.55, 28)], '#1f4978');
  line(ctx, ...P(2.0, 2.15, 25), ...P(2.65, 2.15, 25), HOLO_BLUE);
  // Vaporateur d'humidité familial dressé fièrement sur le toit !
  miniVaporator(ctx, P, 2.4, 0.65, 22, 22);

  // Portail en arche lumineux + hublots ronds chaleureux.
  swDoor(ctx, P, door, 2.85, 1.5, 0.45, 16, HOLO_BLUE, night, true);
  const other: Face = door === 'x' ? 'y' : 'x';
  swWindow(ctx, P, other, 2.85, 0.55, 1.2, 8, 16, night, AMBER);
  swWindow(ctx, P, other, 2.85, 1.8, 2.45, 8, 16, night, AMBER);
  // Petit droïde compagnon doré/bleu près de la porte !
  if (door === 'y') miniAstromech(ctx, P, 0.65, 3.02, 0, REBEL_ORANGE);
  else miniAstromech(ctx, P, 3.02, 0.65, 0, REBEL_ORANGE);

  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 7. 8 Archétypes de maisons d'agents Star Wars
function buildSwAgent(variant: number, door: Face, night: boolean): BuildingSprite {
  const arch = ((variant % 8) + 8) % 8;
  const W = 128, H = 136, ox = 64, oy = 76;
  const P = makeProj(ox, oy);
  const [c, ctx] = canvas(W, H);
  const other: Face = door === 'x' ? 'y' : 'x';
  const seed = hash(`sw-agent:${variant}`);

  if (arch === 0) {
    // 0: Dôme Tatooine en L avec cour + mini vaporateur.
    groundShadow(ctx, P, 0.15, 0.15, 2.9, 2.9);
    swWall(ctx, ox, oy, P, 'y', 2.85, 0.2, 2.85, 0, 20, ADOBE_CREAM, 'adobe', seed);
    swWall(ctx, ox, oy, P, 'x', 2.85, 0.2, 2.85, 0, 20, ADOBE_CREAM, 'adobe', seed + 1);
    fillPoly(ctx, [P(0.2, 0.2, 20), P(2.85, 0.2, 20), P(2.85, 2.85, 20), P(0.2, 2.85, 20)], '#d4ba8f');
    dome3(ctx, P, 1.15, 1.2, 20, 17, 9, 15, '#efe0c0', '#b86835');
    miniVaporator(ctx, P, 2.45, 2.35, 20, 16);
    swDoor(ctx, P, door, 2.85, 1.5, 0.42, 15, AMBER, night, true);
    swWindow(ctx, P, other, 2.85, 0.7, 1.35, 8, 15, night, AMBER);
    swWindow(ctx, P, other, 2.85, 1.75, 2.35, 8, 15, night, AMBER);
  } else if (arch === 1) {
    // 1: Avant-poste Impérial trapézoïdal blanc & anthracite à meurtrières lumineuses !
    groundShadow(ctx, P, 0.15, 0.15, 2.9, 2.9);
    swWall(ctx, ox, oy, P, 'y', 2.85, 0.2, 2.85, 0, 28, '#4e5663', 'imperial', seed);
    swWall(ctx, ox, oy, P, 'x', 2.85, 0.2, 2.85, 0, 28, '#3f4652', 'imperial', seed + 1);
    fillPoly(ctx, [P(0.2, 0.2, 28), P(2.85, 0.2, 28), P(2.85, 2.85, 28), P(0.2, 2.85, 28)], '#323842');
    // Couronne blanche impériale inclinée.
    box3(ctx, P, 0.55, 0.55, 2.45, 2.45, 28, 40, IMP_WHITE, '#eef2f5');
    trimStrip(ctx, P, 'y', 2.45, 0.55, 2.45, 34, REBEL_RED, 2);
    trimStrip(ctx, P, 'x', 2.45, 0.55, 2.45, 34, REBEL_RED, 2);
    // Longues fentes de commandement lumineuses (style Star Destroyer).
    swWindow(ctx, P, 'y', 2.45, 0.75, 2.25, 30, 33, true, night ? '#ff6659' : '#c9d6e3');
    swWindow(ctx, P, 'x', 2.45, 0.75, 2.25, 30, 33, true, night ? '#ff6659' : '#c9d6e3');
    swDoor(ctx, P, door, 2.85, 1.5, 0.44, 18, REBEL_RED, night, false);
    swWindow(ctx, P, other, 2.85, 0.6, 2.4, 15, 20, night, HOLO_BLUE);
    // Double antenne impériale.
    const [ax, ay] = P(1.5, 1.5, 40);
    line(ctx, ax - 6, ay, ax - 6, ay - 14, DURA_LIGHT);
    line(ctx, ax + 6, ay, ax + 6, ay - 14, DURA_LIGHT);
    px(ctx, ax - 6, ay - 15, REBEL_RED, 2, 2);
  } else if (arch === 2) {
    // 2: Conservatoire / Serre d'Oasis de Naboo (pierre sable + verrière dôme émeraude).
    groundShadow(ctx, P, 0.15, 0.15, 2.9, 2.9);
    swWall(ctx, ox, oy, P, 'y', 2.85, 0.2, 2.85, 0, 22, '#dfd0b4', 'sandstone', seed);
    swWall(ctx, ox, oy, P, 'x', 2.85, 0.2, 2.85, 0, 22, '#d4c3a3', 'sandstone', seed + 1);
    fillPoly(ctx, [P(0.2, 0.2, 22), P(2.85, 0.2, 22), P(2.85, 2.85, 22), P(0.2, 2.85, 22)], '#4f7a58');
    // Verrière dôme bio-luminescente verte/cyan !
    dome3(ctx, P, 1.5, 1.5, 22, 21, 10, 18, '#38997b', GOLD);
    const [gx, gy] = P(1.5, 1.5, 32);
    px(ctx, gx - 5, gy, night ? KYBER_GREEN : '#85e6c3', 10, 2);
    swDoor(ctx, P, door, 2.85, 1.5, 0.42, 16, KYBER_GREEN, night, true);
    swWindow(ctx, P, other, 2.85, 0.55, 1.3, 8, 16, night, KYBER_GREEN);
    swWindow(ctx, P, other, 2.85, 1.7, 2.45, 8, 16, night, KYBER_GREEN);
  } else if (arch === 3) {
    // 3: Tour d'écoute / Flèche Batuu (Black Spire style) haute et arrondie !
    groundShadow(ctx, P, 0.2, 0.2, 2.85, 2.85);
    swWall(ctx, ox, oy, P, 'y', 2.8, 0.3, 2.8, 0, 24, ADOBE_OCHRE, 'adobe', seed);
    swWall(ctx, ox, oy, P, 'x', 2.8, 0.3, 2.8, 0, 24, ADOBE_OCHRE, 'adobe', seed + 1);
    fillPoly(ctx, [P(0.3, 0.3, 24), P(2.8, 0.3, 24), P(2.8, 2.8, 24), P(0.3, 2.8, 24)], '#a87d52');
    // Haute tour cylindrique / conique ocre + métal au centre.
    const [tx, ty] = P(1.5, 1.5, 24);
    for (let z = 0; z < 32; z++) {
      const r = Math.round(14 - z * 0.24);
      const col = z % 7 === 0 ? DURA_MID : z > 24 ? '#525b69' : '#c79b6b';
      ellipse(ctx, tx, ty - z, r, Math.max(3, Math.round(r * 0.5)), col);
    }
    px(ctx, tx - 3, ty - 22, night ? HOLO_PALE : HOLO_BLUE, 6, 3);
    radarDish(ctx, P, 1.5, 1.5, 56, HOLO_BLUE);
    swDoor(ctx, P, door, 2.8, 1.5, 0.42, 16, HOLO_BLUE, night, true);
    swWindow(ctx, P, other, 2.8, 1.0, 2.0, 9, 17, night, AMBER);
  } else if (arch === 4) {
    // 4: Échoppe du Bazar de Mos Espa (auvent de toile colorée + lanternes).
    groundShadow(ctx, P, 0.1, 0.1, 2.95, 2.95);
    swWall(ctx, ox, oy, P, 'y', 2.85, 0.15, 2.85, 0, 24, '#debe8e', 'adobe', seed);
    swWall(ctx, ox, oy, P, 'x', 2.85, 0.15, 2.85, 0, 24, '#d1af7e', 'adobe', seed + 1);
    fillPoly(ctx, [P(0.15, 0.15, 24), P(2.85, 0.15, 24), P(2.85, 2.85, 24), P(0.15, 2.85, 24)], '#bd9766');
    dome3(ctx, P, 1.0, 1.1, 24, 13, 6, 11, '#ebd4ad', '#b83c2c');
    box3(ctx, P, 1.8, 1.5, 2.55, 2.35, 24, 30, '#4f6d82', '#7094ad');
    desertAwning(ctx, P, door, 2.85, 0.3, 2.7, 19, '#c4452b', '#f2cf7e');
    desertAwning(ctx, P, other, 2.85, 0.4, 2.6, 18, NABOO_TEAL, '#eed8b0');
    swDoor(ctx, P, door, 2.85, 1.5, 0.44, 15, AMBER, night, true);
    swWindow(ctx, P, other, 2.85, 0.7, 2.25, 7, 13, night, AMBER);
  } else if (arch === 5) {
    // 5: Module de Chasseur / Habitat A-Frame Rebelle (blanc & orange + ailettes ioniques).
    groundShadow(ctx, P, 0.1, 0.1, 2.9, 2.9);
    swWall(ctx, ox, oy, P, 'y', 2.85, 0.2, 2.85, 0, 18, IMP_WHITE, 'durasteel', seed);
    swWall(ctx, ox, oy, P, 'x', 2.85, 0.2, 2.85, 0, 18, '#c7d0db', 'durasteel', seed + 1);
    // Toit anguleux de navette / chasseur avec bande orange Rebelle !
    fillPoly(ctx, [P(0.2, 2.85, 18), P(2.85, 2.85, 18), P(2.5, 1.5, 42), P(0.5, 1.5, 42)], '#d8e0e8');
    fillPoly(ctx, [P(2.85, 0.2, 18), P(2.85, 2.85, 18), P(2.5, 1.5, 42)], '#8f9cad');
    fillPoly(ctx, [P(0.2, 0.2, 18), P(2.85, 0.2, 18), P(2.5, 1.5, 42), P(0.5, 1.5, 42)], '#b2bcc9');
    line(ctx, ...P(0.5, 1.5, 42), ...P(2.5, 1.5, 42), REBEL_ORANGE);
    line(ctx, ...P(0.5, 1.5, 41), ...P(2.5, 1.5, 41), REBEL_ORANGE);
    // Réacteurs bleus à l'arrière du toit.
    const [ix, iy] = P(1.5, 2.2, 29);
    px(ctx, ix - 6, iy, HOLO_BLUE, 4, 3);
    px(ctx, ix + 2, iy, HOLO_BLUE, 4, 3);
    swDoor(ctx, P, door, 2.85, 1.5, 0.44, 15, REBEL_ORANGE, night, false);
    swWindow(ctx, P, other, 2.85, 0.7, 2.3, 8, 14, night, HOLO_BLUE);
  } else if (arch === 6) {
    // 6: Pavillon de Naboo (calcaire crème + coupoles en cuivre vert-de-gris + arcs dorés).
    groundShadow(ctx, P, 0.1, 0.1, 2.95, 2.95);
    swWall(ctx, ox, oy, P, 'y', 2.85, 0.15, 2.85, 0, 26, '#ede2cc', 'sandstone', seed);
    swWall(ctx, ox, oy, P, 'x', 2.85, 0.15, 2.85, 0, 26, '#dfd2b8', 'sandstone', seed + 1);
    fillPoly(ctx, [P(0.15, 0.15, 26), P(2.85, 0.15, 26), P(2.85, 2.85, 26), P(0.15, 2.85, 26)], '#c9bc9f');
    trimStrip(ctx, P, 'y', 2.85, 0.15, 2.85, 24, GOLD, 2);
    trimStrip(ctx, P, 'x', 2.85, 0.15, 2.85, 24, GOLD, 2);
    // Coupoles emblématiques vert-de-gris de Theed (Naboo) !
    dome3(ctx, P, 1.45, 1.45, 26, 20, 10, 18, NABOO_TEAL, GOLD);
    dome3(ctx, P, 0.65, 2.2, 26, 9, 4, 9, '#39968f', GOLD);
    const [fx, fy] = P(1.45, 1.45, 45);
    px(ctx, fx, fy - 4, GOLD, 1, 5);
    swDoor(ctx, P, door, 2.85, 1.5, 0.45, 18, GOLD, night, true);
    swWindow(ctx, P, other, 2.85, 0.55, 1.15, 9, 19, night, '#ffe08a');
    swWindow(ctx, P, other, 2.85, 1.85, 2.45, 9, 19, night, '#ffe08a');
  } else {
    // 7: Fortin Mandalorien en Beskar (acier sombre + liserés cramoisis + fente en T lumineuse !).
    groundShadow(ctx, P, 0.1, 0.1, 2.95, 2.95);
    swWall(ctx, ox, oy, P, 'y', 2.85, 0.15, 2.85, 0, 30, BESKAR, 'durasteel', seed);
    swWall(ctx, ox, oy, P, 'x', 2.85, 0.15, 2.85, 0, 30, '#2e3540', 'durasteel', seed + 1);
    fillPoly(ctx, [P(0.15, 0.15, 30), P(2.85, 0.15, 30), P(2.85, 2.85, 30), P(0.15, 2.85, 30)], '#232830');
    trimStrip(ctx, P, 'y', 2.85, 0.15, 2.85, 26, REBEL_RED, 2);
    trimStrip(ctx, P, 'x', 2.85, 0.15, 2.85, 26, REBEL_RED, 2);
    // Tourelle blindée supérieure + télémètre mandalorien !
    box3(ctx, P, 0.7, 0.7, 2.3, 2.3, 30, 40, '#4f5a6b', '#768499');
    const [tx, ty] = P(2.2, 0.9, 40);
    line(ctx, tx, ty, tx, ty - 14, '#aeb9c7');
    px(ctx, tx - 3, ty - 14, GOLD, 4, 2);
    // Visière en T lumineuse sur la façade secondaire !
    const [vx, vy] = other === 'y' ? P(1.5, 2.86, 17) : P(2.86, 1.5, 17);
    const vCol = night ? HOLO_BLUE : '#182430';
    px(ctx, vx - 7, vy - 4, vCol, 14, 3);
    px(ctx, vx - 2, vy - 1, vCol, 4, 7);
    swDoor(ctx, P, door, 2.85, 1.5, 0.46, 19, GOLD, night, false);
  }

  outline(c, OUTLINE);
  return { img: c, ax: ox, ay: oy };
}

export function starwarsBuildingSprite(style: BuildingStyle, variant: number, door: Face): BuildingSprite {
  const build = (night: boolean): BuildingSprite => {
    switch (style) {
      case 'forge': return buildSwForge(door, night);
      case 'library': return buildSwLibrary(door, night);
      case 'townhall': return buildSwTownhall(door, night);
      case 'warehouse': return buildSwWarehouse(door, night);
      case 'workspace': return buildSwWorkspace(door, night);
      case 'home': return buildSwHome(door, night);
      default: return buildSwAgent(variant, door, night);
    }
  };
  const day = build(false);
  const night = build(true);
  return { img: day.img, night: night.img, ax: day.ax, ay: day.ay };
}
