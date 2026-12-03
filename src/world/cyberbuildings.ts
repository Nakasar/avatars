import type { BuildingSprite, BuildingStyle } from './buildings';
import { TH, TW } from './map';
import { canvas, disc, ellipse, fillPoly, fillPolyFn, hash, line, outline, px, tone, type Ctx, type Pt } from './pixel';

type Proj = (x: number, y: number, z?: number) => Pt;
type Face = 'x' | 'y';

const OUTLINE = '#0a0d16';
const STEEL_DARK = '#1b2030';
const STEEL_MID = '#2c344a';
const STEEL_LIGHT = '#46526e';
const CHROME = '#8b9bb8';
const CYAN = '#00e5ff';
const CYAN_SOFT = '#6cf2ff';
const PINK = '#ff2e93';
const PINK_SOFT = '#ff85c0';
const AMBER = '#ffaa2b';
const VIOLET = '#a855f7';
const LIME = '#39ff88';

function makeProj(ox: number, oy: number): Proj {
  return (x: number, y: number, z = 0): Pt => [ox + ((x - y) * TW) / 2, oy + ((x + y) * TH) / 2 - z];
}

function h01(a: number, b: number, seed = 0) {
  let n = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(seed | 0, 982451653);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function groundShadow(ctx: Ctx, P: Proj, x0 = 0, y0 = 0, x1 = 3, y1 = 3) {
  ctx.globalAlpha = 0.34;
  fillPoly(ctx, [P(x0, y1 + 0.35), P(x1 + 0.45, y1 + 0.35), P(x1 + 0.45, y0 + 0.1), P(x1, y0), P(x1, y1), P(x0, y1)], '#05070d');
  ctx.globalAlpha = 1;
}

function box3(ctx: Ctx, P: Proj, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, base: string, topCol?: string) {
  fillPoly(ctx, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], base);
  fillPoly(ctx, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], tone(base, -0.26));
  fillPoly(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], topCol ?? tone(base, 0.16));
}

type CyberWallTex = 'panel' | 'corrugated' | 'concrete' | 'glass';

/** Pan de façade cyberpunk texturé (panneaux acier, tôle ondulée, béton ou mur-rideau vitré). */
function cyberWall(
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
  tex: CyberWallTex,
  seed: number,
  neonCol?: string,
) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  const pts: Pt[] = [Q(u0, z0), Q(u1, z0), Q(u1, z1), Q(u0, z1)];
  const col = face === 'y' ? base : tone(base, -0.24);
  const dark = tone(col, -0.26);
  const light = tone(col, 0.16);

  fillPolyFn(ctx, pts, (sx, sy) => {
    const u = face === 'y' ? pos + (sx - ox) / 16 : pos - (sx - ox) / 16;
    const z = oy + (u + pos) * 8 - sy;
    let c = col;
    if (tex === 'panel') {
      const rz = Math.floor(z / 6);
      const cu = Math.floor(u / 0.65);
      const lz = z - rz * 6;
      const lu = u - cu * 0.65;
      if (lz < 0.85 || lu < 0.06) c = dark;
      else if (lz > 5.1) c = light;
      else if (h01(cu, rz, seed) < 0.2) c = tone(col, -0.1);
    } else if (tex === 'corrugated') {
      const rib = Math.floor(u * 14) % 2;
      c = rib === 0 ? col : dark;
      if (z < z0 + 2 || z > z1 - 2) c = tone(col, -0.3);
    } else if (tex === 'glass') {
      const rz = Math.floor(z / 5);
      const cu = Math.floor(u / 0.45);
      if (z - rz * 5 < 0.9 || u - cu * 0.45 < 0.06) c = STEEL_DARK;
      else if (neonCol && h01(cu, rz, seed) > 0.72) c = neonCol;
      else if ((cu + rz) % 3 === 0) c = light;
    } else {
      const n = h01(Math.floor(u * 8), Math.floor(z / 3), seed);
      if (n < 0.16) c = tone(col, -0.1);
      else if (n > 0.86) c = light;
      if (Math.floor(z) % 8 === 0) c = dark;
    }
    if (z < z0 + 2) c = tone(c, -0.2);
    return c;
  });
}

/** Bandeau néon lumineux le long d'une façade. */
function neonStrip(ctx: Ctx, P: Proj, face: Face, pos: number, u0: number, u1: number, z: number, col: string) {
  const Q = (u: number, zz: number): Pt => (face === 'y' ? P(u, pos, zz) : P(pos, u, zz));
  line(ctx, ...Q(u0, z), ...Q(u1, z), col);
  line(ctx, ...Q(u0, z + 1), ...Q(u1, z + 1), tone(col, 0.35));
}

/** Fenêtre cyber vitrée avec lueur néon. */
function cyberWindow(ctx: Ctx, P: Proj, face: Face, pos: number, u0: number, u1: number, z0: number, z1: number, night: boolean, col = CYAN) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  fillPoly(ctx, [Q(u0, z0), Q(u1, z0), Q(u1, z1), Q(u0, z1)], STEEL_DARK);
  const pad = 0.05;
  const gCol = night ? col : tone(col, -0.28);
  fillPoly(ctx, [Q(u0 + pad, z0 + 1), Q(u1 - pad, z0 + 1), Q(u1 - pad, z1 - 1), Q(u0 + pad, z1 - 1)], gCol);
  if (night) line(ctx, ...Q(u0 + pad + 0.04, z1 - 2), ...Q(u1 - pad - 0.04, z1 - 2), '#ffffff');
  else line(ctx, ...Q(u0 + pad + 0.04, z1 - 2), ...Q(u1 - pad - 0.04, z1 - 2), tone(col, 0.25));
}

/** Porte coulissante sécurisée avec cadre néon. */
function cyberDoor(ctx: Ctx, P: Proj, face: Face, pos: number, uMid: number, halfW: number, h: number, accent: string, night: boolean) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  fillPoly(ctx, [Q(uMid - halfW - 0.08, 0), Q(uMid + halfW + 0.08, 0), Q(uMid + halfW + 0.08, h + 2), Q(uMid - halfW - 0.08, h + 2)], STEEL_DARK);
  fillPoly(ctx, [Q(uMid - halfW, 0), Q(uMid + halfW, 0), Q(uMid + halfW, h), Q(uMid - halfW, h)], '#1e273a');
  line(ctx, ...Q(uMid, 0), ...Q(uMid, h), '#0e1320');
  // Liseré néon au-dessus de la porte + lecteur biométrique.
  line(ctx, ...Q(uMid - halfW - 0.05, h + 2), ...Q(uMid + halfW + 0.05, h + 2), night ? '#ffffff' : accent);
  line(ctx, ...Q(uMid - halfW - 0.05, h + 1), ...Q(uMid + halfW + 0.05, h + 1), accent);
  px(ctx, ...Q(uMid + halfW + 0.14, 9), accent, 2, 3);
}

/** Unité de climatisation / ventilation de toit. */
function roofAC(ctx: Ctx, P: Proj, x0: number, y0: number, z: number) {
  box3(ctx, P, x0, y0, x0 + 0.52, y0 + 0.48, z, z + 6, '#4f5a70', '#707d96');
  const [vx, vy] = P(x0 + 0.26, y0 + 0.48, z + 3);
  px(ctx, vx - 2, vy - 1, '#1e2433', 5, 3);
}

/** Antenne relais avec balise lumineuse. */
function antenna(ctx: Ctx, P: Proj, x: number, y: number, z: number, h: number, col: string) {
  const [ax, ay] = P(x, y, z);
  line(ctx, ax, ay, ax, ay - h, CHROME);
  line(ctx, ax - 4, ay - Math.round(h * 0.65), ax + 4, ay - Math.round(h * 0.65), STEEL_LIGHT);
  px(ctx, ax - 1, ay - h - 2, col, 3, 2);
  px(ctx, ax, ay - h - 2, '#ffffff', 1, 1);
}

/** Enseigne néon verticale suspendue en drapeau sur une façade. */
function bladeSign(ctx: Ctx, P: Proj, face: Face, pos: number, u: number, z0: number, z1: number, col: string) {
  const [, y0] = face === 'y' ? P(u, pos + 0.35, z0) : P(pos + 0.35, u, z0);
  const [x1, y1] = face === 'y' ? P(u, pos + 0.35, z1) : P(pos + 0.35, u, z1);
  px(ctx, x1 - 3, y1, STEEL_DARK, 7, y0 - y1 + 1);
  px(ctx, x1 - 2, y1 + 1, col, 5, y0 - y1 - 1);
  for (let yy = y1 + 3; yy < y0 - 2; yy += 4) px(ctx, x1 - 1, yy, '#ffffff', 3, 2);
}

// ------------------------------------------------------------------ 1. CYBER-LABO (FORGE)

function buildCyberForge(): BuildingSprite {
  const W = 140, ox = 70, oy = 96, H = oy + 54;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    groundShadow(ctx, P, 0.04, 0.04, 3.1, 3.05);

    // Bloc principal en acier carbone brut (0.1..2.9 × 0.1..2.9, h=28).
    cyberWall(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.9, 0, 28, '#2b303d', 'panel', 11);
    cyberWall(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 0, 28, '#2b303d', 'panel', 12);
    // Toit plat industriel avec bordure d'avertissement orange/jaune.
    fillPoly(ctx, [P(0.08, 0.08, 28), P(2.92, 0.08, 28), P(2.92, 2.92, 28), P(0.08, 2.92, 28)], '#394154');
    neonStrip(ctx, P, 'y', 2.91, 0.15, 2.85, 26, AMBER);
    neonStrip(ctx, P, 'x', 2.91, 0.15, 2.85, 26, AMBER);

    // Baie de forge plasma ardente sur la face gauche ('y') !
    fillPoly(ctx, [P(0.32, 2.9, 2), P(1.65, 2.9, 2), P(1.65, 2.9, 17), P(0.32, 2.9, 17)], '#140c0e');
    fillPoly(ctx, [P(0.42, 2.9, 4), P(1.55, 2.9, 4), P(1.55, 2.9, 15), P(0.42, 2.9, 15)], night ? '#ff6a1a' : '#d9531e');
    fillPoly(ctx, [P(0.65, 2.9, 6), P(1.32, 2.9, 6), P(1.32, 2.9, 13), P(0.65, 2.9, 13)], night ? '#ffe066' : '#ff9a38');
    // Grille de protection devant le réacteur.
    for (const u of [0.68, 0.98, 1.28]) line(ctx, ...P(u, 2.9, 2), ...P(u, 2.9, 17), STEEL_DARK);
    // Bande danger jaune/noir en bas.
    for (let u = 0.2; u < 2.8; u += 0.28) px(ctx, ...P(u, 2.9, 2), AMBER, 3, 2);

    // Porte sécurisée côté 'x' + fenêtres techniques.
    cyberDoor(ctx, P, 'x', 2.9, 1.5, 0.42, 16, AMBER, night);
    cyberWindow(ctx, P, 'x', 2.9, 0.32, 0.85, 13, 22, night, CYAN);
    cyberWindow(ctx, P, 'x', 2.9, 2.15, 2.68, 13, 22, night, AMBER);
    cyberWindow(ctx, P, 'y', 2.9, 2.02, 2.68, 12, 21, night, CYAN);

    // Superstructure de toit : double cheminée industrielle + réacteur cylindrique + balises rouges !
    box3(ctx, P, 0.25, 0.25, 1.65, 1.55, 28, 39, '#32394a', '#4a546b');
    // Twin smokestacks.
    for (const [cx, cy] of [[0.55, 0.55], [1.15, 0.55]] as const) {
      box3(ctx, P, cx, cy, cx + 0.36, cy + 0.36, 39, 64, '#3d4559', '#5a647d');
      neonStrip(ctx, P, 'y', cy + 0.37, cx, cx + 0.36, 56, '#ff4d2e');
      px(ctx, ...P(cx + 0.18, cy + 0.18, 66), '#ff3b30', 3, 2);
    }
    roofAC(ctx, P, 1.95, 1.85, 28);
    antenna(ctx, P, 2.4, 0.5, 28, 22, AMBER);

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 2. DATACENTER (BIBLIOTHÈQUE)

function buildCyberLibrary(): BuildingSprite {
  const W = 138, ox = 69, oy = 104, H = oy + 54;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    groundShadow(ctx, P, 0.05, 0.05, 3.05, 3.05);

    // Socle monolithique en obsidienne & murs-rideaux de serveurs cyan !
    cyberWall(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.9, 0, 32, '#1c2438', 'glass', 21, night ? CYAN : '#2fa4c7');
    cyberWall(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 0, 32, '#1c2438', 'glass', 22, night ? '#38bdf8' : '#2680a6');
    fillPoly(ctx, [P(0.08, 0.08, 32), P(2.92, 0.08, 32), P(2.92, 2.92, 32), P(0.08, 2.92, 32)], '#25314d');
    neonStrip(ctx, P, 'y', 2.91, 0.12, 2.88, 31, CYAN);
    neonStrip(ctx, P, 'x', 2.91, 0.12, 2.88, 31, CYAN);

    // Porte vitrée bleue lumineuse côté 'y' (face de la bibliothèque).
    cyberDoor(ctx, P, 'y', 2.9, 1.5, 0.44, 17, CYAN, night);
    // Colonnes de données verticales néon.
    for (const u of [0.45, 2.55]) {
      line(ctx, ...P(u, 2.9, 4), ...P(u, 2.9, 29), night ? CYAN_SOFT : CYAN);
      line(ctx, ...P(2.9, u, 4), ...P(2.9, u, 29), CYAN);
    }

    // Tour supérieure du cœur neuronal (0.65..2.35 × 0.55..2.25, z=32..56) !
    cyberWall(ctx, ox, oy, P, 'y', 2.25, 0.65, 2.35, 32, 56, '#232e4a', 'panel', 23);
    cyberWall(ctx, ox, oy, P, 'x', 2.35, 0.55, 2.25, 32, 56, '#232e4a', 'panel', 24);
    fillPoly(ctx, [P(0.65, 0.55, 56), P(2.35, 0.55, 56), P(2.35, 2.25, 56), P(0.65, 2.25, 56)], '#314166');
    neonStrip(ctx, P, 'y', 2.26, 0.7, 2.3, 55, CYAN_SOFT);
    neonStrip(ctx, P, 'x', 2.36, 0.6, 2.2, 55, CYAN);
    cyberWindow(ctx, P, 'y', 2.25, 0.95, 2.05, 37, 50, night, CYAN_SOFT);
    cyberWindow(ctx, P, 'x', 2.35, 0.9, 1.9, 37, 50, night, VIOLET);

    // Sphère holographique flottante au sommet du datacenter !
    const [hx, hy] = P(1.5, 1.4, 70);
    ellipse(ctx, hx, hy + 11, 8, 3, '#1e3a5f');
    ellipse(ctx, hx, hy, 12, 4, CYAN);
    disc(ctx, hx, hy, 7, night ? '#5ef2ff' : '#29a8d4');
    disc(ctx, hx - 2, hy - 2, 3, '#e8feff');
    line(ctx, hx, hy + 7, hx, hy + 12, CYAN_SOFT);

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 3. TOUR DE CONTRÔLE (MAIRIE)

function buildCyberTownhall(): BuildingSprite {
  const W = 140, ox = 70, oy = 108, H = oy + 54;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    groundShadow(ctx, P, 0.04, 0.04, 3.08, 3.08);

    // Base civique en titane & verre (0.08..2.92, z=0..30).
    cyberWall(ctx, ox, oy, P, 'y', 2.92, 0.08, 2.92, 0, 30, '#2d354d', 'panel', 31);
    cyberWall(ctx, ox, oy, P, 'x', 2.92, 0.08, 2.92, 0, 30, '#2d354d', 'panel', 32);
    fillPoly(ctx, [P(0.08, 0.08, 30), P(2.92, 0.08, 30), P(2.92, 2.92, 30), P(0.08, 2.92, 30)], '#3e4969');
    neonStrip(ctx, P, 'y', 2.93, 0.1, 2.9, 29, AMBER);
    neonStrip(ctx, P, 'x', 2.93, 0.1, 2.9, 29, CYAN);

    // Grande entrée de la tour de contrôle (face 'x') + bannières holographiques.
    cyberDoor(ctx, P, 'x', 2.92, 1.5, 0.45, 17, CYAN, night);
    cyberWindow(ctx, P, 'x', 2.92, 0.28, 0.85, 11, 24, night, AMBER);
    cyberWindow(ctx, P, 'x', 2.92, 2.15, 2.72, 11, 24, night, AMBER);
    cyberWindow(ctx, P, 'y', 2.92, 0.35, 1.25, 10, 24, night, CYAN);
    cyberWindow(ctx, P, 'y', 2.92, 1.75, 2.65, 10, 24, night, CYAN);
    bladeSign(ctx, P, 'x', 2.92, 0.96, 12, 26, PINK);
    bladeSign(ctx, P, 'x', 2.92, 2.04, 12, 26, CYAN);

    // Second niveau en retrait + tour d'horloge / radar holographique !
    box3(ctx, P, 0.55, 0.55, 2.45, 2.45, 30, 44, '#36415e', '#4c5b82');
    neonStrip(ctx, P, 'y', 2.46, 0.58, 2.42, 43, CYAN_SOFT);
    neonStrip(ctx, P, 'x', 2.46, 0.58, 2.42, 43, AMBER);

    // Beffroi high-tech central avec cadran holo doré !
    box3(ctx, P, 1.0, 1.0, 2.0, 2.0, 44, 68, '#262f47', '#3f4d70');
    const [cx, cy] = P(2.0, 1.5, 57);
    disc(ctx, cx, cy, 6, STEEL_DARK);
    disc(ctx, cx, cy, 5, night ? '#ffd954' : AMBER);
    disc(ctx, cx, cy, 3, '#1a2033');
    px(ctx, cx, cy - 2, CYAN_SOFT, 1, 3);
    px(ctx, cx, cy, PINK, 2, 1);
    const [cx2, cy2] = P(1.5, 2.0, 57);
    disc(ctx, cx2, cy2, 5, night ? CYAN_SOFT : CYAN);
    disc(ctx, cx2, cy2, 3, '#1a2033');

    // Antenne principale de contrôle du district !
    antenna(ctx, P, 1.5, 1.5, 68, 24, PINK);

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 4. DÉPÔT CARGO (ENTREPÔT)

function buildCyberWarehouse(): BuildingSprite {
  const W = 136, ox = 68, oy = 86, H = oy + 54;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    groundShadow(ctx, P, 0.05, 0.05, 3.05, 3.05);

    // Deux conteneurs maritimes empilés et décalés sous portique d'acier !
    cyberWall(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.9, 0, 18, '#245866', 'corrugated', 41);
    cyberWall(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 0, 18, '#245866', 'corrugated', 42);
    fillPoly(ctx, [P(0.1, 0.1, 18), P(2.9, 0.1, 18), P(2.9, 2.9, 18), P(0.1, 2.9, 18)], '#327282');

    // Conteneur supérieur orange industriel posé en travers (0.15..2.75 × 0.15..1.85, z=18..34) !
    cyberWall(ctx, ox, oy, P, 'y', 1.85, 0.15, 2.75, 18, 34, '#a84c28', 'corrugated', 43);
    cyberWall(ctx, ox, oy, P, 'x', 2.75, 0.15, 1.85, 18, 34, '#a84c28', 'corrugated', 44);
    fillPoly(ctx, [P(0.15, 0.15, 34), P(2.75, 0.15, 34), P(2.75, 1.85, 34), P(0.15, 1.85, 34)], '#c76138');
    neonStrip(ctx, P, 'y', 1.86, 0.2, 2.7, 33, AMBER);
    neonStrip(ctx, P, 'x', 2.76, 0.2, 1.8, 33, AMBER);

    // Grande porte cargo hydraulique sur la face 'x' + rayures de sécurité !
    cyberDoor(ctx, P, 'x', 2.9, 1.5, 0.56, 15, AMBER, night);
    for (let u = 0.25; u < 2.75; u += 0.34) px(ctx, ...P(u, 2.9, 2), AMBER, 3, 2);
    cyberWindow(ctx, P, 'y', 2.9, 0.45, 1.35, 8, 15, night, CYAN);
    // Caisses lumineuses devant le quai.
    box3(ctx, P, 1.7, 2.92, 2.25, 3.22, 0, 7, '#4f5d75', '#7385a3');
    px(ctx, ...P(1.95, 3.22, 4), CYAN, 3, 1);

    // Portique / grue jaune industriel enjambant les conteneurs !
    for (const [gx, gy] of [[0.1, 2.1], [2.85, 2.1]] as const) {
      box3(ctx, P, gx, gy, gx + 0.16, gy + 0.16, 18, 42, '#c99324', '#f2bd44');
    }
    box3(ctx, P, 0.08, 2.08, 3.02, 2.28, 40, 44, '#d9a12b', '#ffd15c');
    // Chariot & câble de levage.
    box3(ctx, P, 1.25, 2.04, 1.75, 2.34, 37, 41, STEEL_MID, CHROME);
    const [hx, hy] = P(1.5, 2.18, 37);
    line(ctx, hx, hy, hx, hy + 10, CHROME);
    px(ctx, hx - 1, hy + 10, AMBER, 3, 2);

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 5. CYBER-BAR (ESPACE DE TRAVAIL)

function buildCyberWorkspace(): BuildingSprite {
  const W = 140, ox = 70, oy = 96, H = oy + 54;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    groundShadow(ctx, P, 0.04, 0.04, 3.08, 3.08);

    // Lounge sombre à néons rose & cyan (style izakaya cyberpunk).
    cyberWall(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.9, 0, 27, '#241e33', 'panel', 51);
    cyberWall(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 0, 27, '#241e33', 'panel', 52);
    fillPoly(ctx, [P(0.08, 0.08, 27), P(2.92, 0.08, 27), P(2.92, 2.92, 27), P(0.08, 2.92, 27)], '#342c47');
    neonStrip(ctx, P, 'y', 2.91, 0.12, 2.88, 26, PINK);
    neonStrip(ctx, P, 'x', 2.91, 0.12, 2.88, 26, CYAN);

    // Entrée néon rose face 'x' + grandes vitrines lumineuses !
    cyberDoor(ctx, P, 'x', 2.9, 1.5, 0.44, 16, PINK, night);
    cyberWindow(ctx, P, 'x', 2.9, 0.28, 0.88, 8, 19, night, PINK_SOFT);
    cyberWindow(ctx, P, 'x', 2.9, 2.12, 2.72, 8, 19, night, CYAN_SOFT);
    cyberWindow(ctx, P, 'y', 2.9, 0.35, 1.35, 8, 19, night, AMBER);
    cyberWindow(ctx, P, 'y', 2.9, 1.65, 2.65, 8, 19, night, PINK_SOFT);

    // Auvent néon rayé magenta & sombre au-dessus des vitrines.
    for (let k = 0; k < 5; k++) {
      const a = 0.25 + k * 0.5, b = a + 0.5;
      fillPoly(ctx, [P(a, 2.9, 21), P(b, 2.9, 21), P(b, 3.24, 17), P(a, 3.24, 17)], k % 2 ? '#291e38' : PINK);
    }

    // Grand panneau néon sur le toit (« BAR » / glyphes cyber lumineux) !
    const [bx0, by0] = P(0.45, 1.4, 27);
    const [bx1, by1] = P(2.55, 1.4, 27);
    line(ctx, bx0 + 4, by0, bx0 + 4, by0 - 20, STEEL_LIGHT);
    line(ctx, bx1 - 4, by1, bx1 - 4, by1 - 20, STEEL_LIGHT);
    fillPoly(ctx, [[bx0, by0 - 6], [bx1, by1 - 6], [bx1, by1 - 24], [bx0, by0 - 24]], '#161124');
    line(ctx, bx0, by0 - 6, bx1, by1 - 6, PINK);
    line(ctx, bx0, by0 - 24, bx1, by1 - 24, CYAN);
    // Glyphes néon brillants sur l'enseigne !
    for (let k = 0; k < 4; k++) {
      const t = (k + 0.5) / 4;
      const gx = Math.round(bx0 + (bx1 - bx0) * t);
      const gy = Math.round(by0 + (by1 - by0) * t) - 15;
      px(ctx, gx - 3, gy - 4, k % 2 ? CYAN_SOFT : PINK_SOFT, 6, 8);
      px(ctx, gx - 2, gy - 3, '#161124', 4, 3);
      px(ctx, gx - 1, gy + 1, '#ffffff', 3, 2);
    }
    roofAC(ctx, P, 0.35, 2.1, 27);
    antenna(ctx, P, 2.55, 0.45, 27, 18, CYAN);

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 6. APPARTEMENT DU JOUEUR (HOME)

function buildCyberHome(): BuildingSprite {
  const W = 136, ox = 68, oy = 90, H = oy + 54;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    groundShadow(ctx, P, 0.05, 0.05, 3.05, 3.05);

    // Loft penthouse chic (obsidienne, chrome clair, verrière panoramique turquoise & terrasse) !
    cyberWall(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.9, 0, 26, '#263345', 'panel', 61);
    cyberWall(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 0, 26, '#263345', 'panel', 62);
    fillPoly(ctx, [P(0.08, 0.08, 26), P(2.92, 0.08, 26), P(2.92, 2.92, 26), P(0.08, 2.92, 26)], '#35485e');
    neonStrip(ctx, P, 'y', 2.91, 0.12, 2.88, 25, '#2ee8c8');
    neonStrip(ctx, P, 'x', 2.91, 0.12, 2.88, 25, '#2ee8c8');

    // Porte face 'y' + grandes baies vitrées chaleureuses.
    cyberDoor(ctx, P, 'y', 2.9, 1.5, 0.4, 16, '#2ee8c8', night);
    cyberWindow(ctx, P, 'y', 2.9, 0.28, 0.88, 9, 20, night, '#ffe082');
    cyberWindow(ctx, P, 'y', 2.9, 2.12, 2.72, 9, 20, night, '#ffe082');
    cyberWindow(ctx, P, 'x', 2.9, 0.4, 2.55, 10, 21, night, night ? '#ffd978' : '#7ae8dc');

    // Mezzanine vitrée sur le toit + pergola solaire !
    box3(ctx, P, 0.3, 0.25, 2.4, 1.85, 26, 39, '#2e4054', '#415c75');
    cyberWindow(ctx, P, 'y', 1.85, 0.45, 2.25, 28, 37, night, '#8ef7eb');
    cyberWindow(ctx, P, 'x', 2.4, 0.45, 1.65, 28, 37, night, '#ffe082');
    // Auvent solaire incliné & petit jardin hydroponique sur la terrasse !
    fillPoly(ctx, [P(0.2, 0.2, 42), P(2.5, 0.2, 42), P(2.5, 2.15, 38), P(0.2, 2.15, 38)], '#1d4d5c');
    for (const u of [0.8, 1.4, 2.0]) line(ctx, ...P(u, 0.2, 42), ...P(u, 2.15, 38), '#3de8d4');
    // Bac lumineux sur la terrasse avant.
    box3(ctx, P, 0.5, 2.2, 1.4, 2.68, 26, 30, '#3a4a61', LIME);
    antenna(ctx, P, 2.2, 0.45, 42, 16, '#2ee8c8');

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 7. 8 MAISONS / IMMEUBLES D'AGENTS CYBERPUNK

function buildCyberAgent(variant: number, door: Face): BuildingSprite {
  const arch = variant % 8;
  const seed = hash(`cyber-house:${variant}:${door}`);
  const other: Face = door === 'y' ? 'x' : 'y';

  if (arch === 0) {
    // 0 : Bloc-capsule en L avec distributeur néon dans le renfoncement !
    const W = 132, ox = 66, oy = 86, H = oy + 54;
    const make = (night: boolean) => {
      const [c, ctx] = canvas(W, H);
      const P = makeProj(ox, oy);
      groundShadow(ctx, P, 0.05, 0.05, 3.0, 3.0);
      if (door === 'y') {
        cyberWall(ctx, ox, oy, P, 'y', 2.0, 1.9, 2.9, 0, 24, '#2d3345', 'concrete', seed + 1);
        cyberWall(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.0, 0, 24, '#2d3345', 'concrete', seed + 2);
        fillPoly(ctx, [P(0.1, 0.1, 24), P(2.9, 0.1, 24), P(2.9, 2.0, 24), P(0.1, 2.0, 24)], '#3f4861');
        // Distributeur automatique lumineux dans l'angle du L !
        box3(ctx, P, 2.15, 2.05, 2.72, 2.55, 0, 12, '#222838', '#3c455e');
        px(ctx, ...P(2.42, 2.56, 8), PINK, 5, 6);
        px(ctx, ...P(2.42, 2.56, 7), '#ffffff', 3, 2);
        // Aile avant-gauche avancée.
        cyberWall(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.0, 0, 28, '#323a4f', 'panel', seed + 3);
        cyberWall(ctx, ox, oy, P, 'x', 2.0, 1.9, 2.9, 0, 28, '#323a4f', 'panel', seed + 4);
        fillPoly(ctx, [P(0.1, 0.1, 28), P(2.0, 0.1, 28), P(2.0, 2.9, 28), P(0.1, 2.9, 28)], '#46516e');
        neonStrip(ctx, P, 'y', 2.91, 0.14, 1.96, 27, AMBER);
        neonStrip(ctx, P, 'x', 2.91, 0.14, 1.96, 23, AMBER);
        cyberDoor(ctx, P, 'y', 2.9, 1.35, 0.36, 15, AMBER, night);
        cyberWindow(ctx, P, 'y', 2.9, 0.28, 0.8, 12, 22, night, CYAN);
        cyberWindow(ctx, P, 'x', 2.9, 0.45, 1.45, 10, 19, night, AMBER);
        roofAC(ctx, P, 0.55, 0.75, 28);
      } else {
        cyberWall(ctx, ox, oy, P, 'y', 2.0, 0.1, 1.15, 0, 24, '#2d3345', 'concrete', seed + 1);
        cyberWall(ctx, ox, oy, P, 'y', 2.9, 1.05, 2.9, 0, 28, '#323a4f', 'panel', seed + 2);
        cyberWall(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 0, 28, '#323a4f', 'panel', seed + 3);
        fillPoly(ctx, [P(1.05, 0.1, 28), P(2.9, 0.1, 28), P(2.9, 2.9, 28), P(1.05, 2.9, 28)], '#46516e');
        fillPoly(ctx, [P(0.1, 0.1, 24), P(1.05, 0.1, 24), P(1.05, 2.0, 24), P(0.1, 2.0, 24)], '#3f4861');
        neonStrip(ctx, P, 'x', 2.91, 0.14, 2.86, 27, AMBER);
        cyberDoor(ctx, P, 'x', 2.9, 1.5, 0.38, 15, AMBER, night);
        cyberWindow(ctx, P, 'x', 2.9, 0.3, 0.85, 12, 22, night, CYAN);
        cyberWindow(ctx, P, 'y', 2.9, 1.45, 2.45, 12, 22, night, AMBER);
        roofAC(ctx, P, 1.55, 0.65, 28);
      }
      outline(c, OUTLINE);
      return c;
    };
    return { img: make(false), night: make(true), ax: ox, ay: oy };
  }

  if (arch === 2) {
    // 2 : Loft bio-hacker + serre hydroponique en verre néon émeraude !
    const W = 134, ox = 67, oy = 86, H = oy + 54;
    const make = (night: boolean) => {
      const [c, ctx] = canvas(W, H);
      const P = makeProj(ox, oy);
      groundShadow(ctx, P, 0.05, 0.05, 3.05, 3.05);
      const xEnd = door === 'y' ? 2.1 : 2.9, yEnd = door === 'y' ? 2.9 : 2.1;
      cyberWall(ctx, ox, oy, P, 'y', yEnd, 0.1, xEnd, 0, 29, '#233138', 'panel', seed + 1);
      cyberWall(ctx, ox, oy, P, 'x', xEnd, 0.1, yEnd, 0, 29, '#233138', 'panel', seed + 2);
      fillPoly(ctx, [P(0.1, 0.1, 29), P(xEnd, 0.1, 29), P(xEnd, yEnd, 29), P(0.1, yEnd, 29)], '#30474f');
      neonStrip(ctx, P, door, door === 'y' ? yEnd + 0.01 : xEnd + 0.01, 0.12, (door === 'y' ? xEnd : yEnd) - 0.05, 28, LIME);
      cyberDoor(ctx, P, door, door === 'y' ? yEnd : xEnd, 1.35, 0.36, 15, LIME, night);
      cyberWindow(ctx, P, door, door === 'y' ? yEnd : xEnd, 0.25, 0.78, 12, 22, night, LIME);
      roofAC(ctx, P, 0.45, 0.55, 29);

      // Bio-serre hydroponique vitrée à lueur verte !
      const gx0 = door === 'y' ? 2.1 : 0.4, gx1 = door === 'y' ? 2.94 : 2.6;
      const gy0 = door === 'y' ? 0.5 : 2.1, gy1 = door === 'y' ? 2.75 : 2.94;
      box3(ctx, P, gx0, gy0, gx1, gy1, 0, 5, STEEL_MID, STEEL_LIGHT);
      const glass = night ? '#5effa8' : '#3ad698';
      const glassS = night ? '#3be08c' : '#26ab7c';
      fillPoly(ctx, [P(gx0, gy1, 5), P(gx1, gy1, 5), P(gx1, gy1, 15), P(gx0, gy1, door === 'y' ? 22 : 15)], glass);
      fillPoly(ctx, [P(gx1, gy0, 5), P(gx1, gy1, 5), P(gx1, gy1, 15), P(gx1, gy0, door === 'y' ? 15 : 22)], glassS);
      const rPts: Pt[] = door === 'y'
        ? [P(gx0, gy0, 22), P(gx1, gy0, 15), P(gx1, gy1, 15), P(gx0, gy1, 22)]
        : [P(gx0, gy0, 22), P(gx1, gy0, 22), P(gx1, gy1, 15), P(gx0, gy1, 15)];
      fillPoly(ctx, rPts, night ? '#9cffc8' : '#6af0bd');
      for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 0]] as const) line(ctx, ...rPts[a], ...rPts[b], STEEL_DARK);
      outline(c, OUTLINE);
      return c;
    };
    return { img: make(false), night: make(true), ax: ox, ay: oy };
  }

  if (arch === 3) {
    // 3 : Tour cylindrique Netrunner en chrome sombre, anneaux néon violets et parabole !
    const W = 132, ox = 66, oy = 104, H = oy + 54;
    const make = (night: boolean) => {
      const [c, ctx] = canvas(W, H);
      const P = makeProj(ox, oy);
      groundShadow(ctx, P, 0.2, 0.2, 2.85, 2.85);
      const [tcx, tBaseY] = P(1.42, 1.42, 0);
      const r = 19, tH = 54, tTopY = tBaseY - tH;

      ellipse(ctx, tcx, tBaseY, r + 2, 9, STEEL_DARK);
      fillPolyFn(ctx, [[tcx - r, tBaseY], [tcx + r, tBaseY], [tcx + r, tTopY], [tcx - r, tTopY]], (sx, sy) => {
        const nx = (sx - tcx) / r;
        const z = tBaseY - sy;
        let col = tone('#343b57', -nx * 0.3);
        if (z % 8 === 0) col = STEEL_DARK;
        else if (z === 18 || z === 34 || z === 48) col = night ? '#d98cff' : VIOLET;
        return col;
      });
      ellipse(ctx, tcx, tTopY, r, 8, '#4e587d');
      ellipse(ctx, tcx, tTopY, r - 4, 6, VIOLET);
      ellipse(ctx, tcx, tTopY, r - 8, 4, '#24293d');
      // Baies néon verticales.
      for (const dx of [-8, 0, 8]) {
        px(ctx, tcx + dx - 1, tTopY + 10, night ? '#f0abff' : CYAN, 3, 22);
        if (night) px(ctx, tcx + dx, tTopY + 12, '#ffffff', 1, 18);
      }
      // Antenne & parabole au sommet.
      antenna(ctx, P, 1.42, 1.42, tH + 2, 26, PINK);
      // Sas d'entrée laser devant la tour.
      if (door === 'y') {
        box3(ctx, P, 0.85, 2.0, 2.15, 2.86, 0, 18, '#2b3048', '#42496b');
        neonStrip(ctx, P, 'y', 2.87, 0.88, 2.12, 17, VIOLET);
        cyberDoor(ctx, P, 'y', 2.86, 1.5, 0.36, 14, VIOLET, night);
      } else {
        box3(ctx, P, 2.0, 0.85, 2.86, 2.15, 0, 18, '#2b3048', '#42496b');
        neonStrip(ctx, P, 'x', 2.87, 0.88, 2.12, 17, VIOLET);
        cyberDoor(ctx, P, 'x', 2.86, 1.5, 0.36, 14, VIOLET, night);
      }
      outline(c, OUTLINE);
      return c;
    };
    return { img: make(false), night: make(true), ax: ox, ay: oy };
  }

  if (arch === 4) {
    // 4 : Synth-Boulangerie / Ramen Shop à auvent néon rayé et hotte chromée !
    const W = 134, ox = 67, oy = 88, H = oy + 54;
    const make = (night: boolean) => {
      const [c, ctx] = canvas(W, H);
      const P = makeProj(ox, oy);
      groundShadow(ctx, P, 0.05, 0.05, 3.12, 3.05);
      cyberWall(ctx, ox, oy, P, 'y', 2.86, 0.1, 2.86, 0, 26, '#362a3d', 'panel', seed + 1);
      cyberWall(ctx, ox, oy, P, 'x', 2.86, 0.1, 2.86, 0, 26, '#362a3d', 'panel', seed + 2);
      fillPoly(ctx, [P(0.1, 0.1, 26), P(2.86, 0.1, 26), P(2.86, 2.86, 26), P(0.1, 2.86, 26)], '#4c3b57');
      neonStrip(ctx, P, 'y', 2.87, 0.12, 2.84, 25, PINK);
      neonStrip(ctx, P, 'x', 2.87, 0.12, 2.84, 25, AMBER);
      cyberDoor(ctx, P, door, 2.86, 1.5, 0.38, 15, AMBER, night);
      cyberWindow(ctx, P, door, 2.86, 0.28, 0.88, 8, 17, night, AMBER);
      cyberWindow(ctx, P, door, 2.86, 2.08, 2.7, 8, 17, night, PINK_SOFT);
      cyberWindow(ctx, P, other, 2.86, 0.45, 1.15, 9, 18, night, CYAN);
      // Auvent rayé magenta & cyan au-dessus du comptoir !
      for (let k = 0; k < 4; k++) {
        const a = 2.0 + k * 0.19, b = a + 0.19;
        const pts: Pt[] = door === 'y'
          ? [P(a, 2.86, 20), P(b, 2.86, 20), P(b, 3.22, 16), P(a, 3.22, 16)]
          : [P(2.86, a, 20), P(2.86, b, 20), P(3.22, b, 16), P(3.22, a, 16)];
        fillPoly(ctx, pts, k % 2 ? CYAN : PINK);
      }
      // Caisson d'extraction chromé latéral (équivalent cyberpunk du four à pain).
      box3(ctx, P, 2.86, 1.85, 3.25, 2.55, 0, 14, '#6d7991', '#95a3bd');
      box3(ctx, P, 2.94, 2.05, 3.16, 2.35, 14, 28, '#556075', '#8290ab');
      px(ctx, ...P(3.26, 2.2, 8), AMBER, 3, 3);
      // Enseigne lumineuse sur le toit.
      box3(ctx, P, 0.65, 0.65, 2.3, 1.75, 26, 35, '#261e30', '#3d304d');
      neonStrip(ctx, P, 'y', 1.76, 0.72, 2.24, 33, CYAN_SOFT);
      bladeSign(ctx, P, door, 2.86, 0.92, 11, 23, AMBER);
      outline(c, OUTLINE);
      return c;
    };
    return { img: make(false), night: make(true), ax: ox, ay: oy };
  }

  if (arch === 5) {
    // 5 : Pod futuriste en A (prisme furtif sombre à arêtes néon sarcelle) !
    const W = 132, ox = 66, oy = 90, H = oy + 54;
    const make = (night: boolean) => {
      const [c, ctx] = canvas(W, H);
      const P = makeProj(ox, oy);
      groundShadow(ctx, P, 0.05, 0.05, 3.05, 3.05);
      const Hh = 10, Rr = 38;
      cyberWall(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.9, 0, Hh, '#1f2836', 'panel', seed + 1);
      cyberWall(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 0, Hh, '#1f2836', 'panel', seed + 2);
      const ridgeY = door === 'y';
      if (ridgeY) {
        // Grand pignon triangulaire furtif + verrière triangulaire !
        fillPoly(ctx, [P(0.1, 2.9, Hh), P(2.9, 2.9, Hh), P(1.5, 2.9, Hh + Rr)], '#273345');
        fillPoly(ctx, [P(0.85, 2.9, 18), P(2.15, 2.9, 18), P(1.5, 2.9, 39)], night ? '#38f2dc' : '#248c8a');
        fillPoly(ctx, [P(0.1, 0.1, Hh), P(1.5, 0.1, Hh + Rr), P(1.5, 2.9, Hh + Rr), P(0.1, 2.9, Hh)], '#1b2433');
        fillPoly(ctx, [P(2.9, 0.1, Hh), P(1.5, 0.1, Hh + Rr), P(1.5, 2.9, Hh + Rr), P(2.9, 2.9, Hh)], '#2c3d52');
        line(ctx, ...P(0.1, 2.9, Hh), ...P(1.5, 2.9, Hh + Rr), CYAN);
        line(ctx, ...P(2.9, 2.9, Hh), ...P(1.5, 2.9, Hh + Rr), CYAN);
        line(ctx, ...P(1.5, 0.1, Hh + Rr), ...P(1.5, 2.9, Hh + Rr), CYAN_SOFT);
        cyberDoor(ctx, P, 'y', 2.9, 1.5, 0.36, 14, CYAN, night);
      } else {
        fillPoly(ctx, [P(2.9, 0.1, Hh), P(2.9, 2.9, Hh), P(2.9, 1.5, Hh + Rr)], '#222d3d');
        fillPoly(ctx, [P(2.9, 0.85, 18), P(2.9, 2.15, 18), P(2.9, 1.5, 39)], night ? '#38f2dc' : '#248c8a');
        fillPoly(ctx, [P(0.1, 0.1, Hh), P(0.1, 1.5, Hh + Rr), P(2.9, 1.5, Hh + Rr), P(2.9, 0.1, Hh)], '#1b2433');
        fillPoly(ctx, [P(0.1, 2.9, Hh), P(0.1, 1.5, Hh + Rr), P(2.9, 1.5, Hh + Rr), P(2.9, 2.9, Hh)], '#2c3d52');
        line(ctx, ...P(2.9, 0.1, Hh), ...P(2.9, 1.5, Hh + Rr), CYAN);
        line(ctx, ...P(2.9, 2.9, Hh), ...P(2.9, 1.5, Hh + Rr), CYAN);
        line(ctx, ...P(0.1, 1.5, Hh + Rr), ...P(2.9, 1.5, Hh + Rr), CYAN_SOFT);
        cyberDoor(ctx, P, 'x', 2.9, 1.5, 0.36, 14, CYAN, night);
      }
      outline(c, OUTLINE);
      return c;
    };
    return { img: make(false), night: make(true), ax: ox, ay: oy };
  }

  if (arch === 7) {
    // 7 : Bunker & tour de sécurité blindée avec radar et gyrophare rouge !
    const W = 132, ox = 66, oy = 96, H = oy + 54;
    const make = (night: boolean) => {
      const [c, ctx] = canvas(W, H);
      const P = makeProj(ox, oy);
      groundShadow(ctx, P, 0.05, 0.05, 3.05, 3.05);
      cyberWall(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.9, 0, 22, '#2d333d', 'concrete', seed + 1);
      cyberWall(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 0, 22, '#2d333d', 'concrete', seed + 2);
      fillPoly(ctx, [P(0.1, 0.1, 22), P(2.9, 0.1, 22), P(2.9, 2.9, 22), P(0.1, 2.9, 22)], '#414a57');
      neonStrip(ctx, P, 'y', 2.91, 0.15, 2.85, 21, '#ff3b30');
      neonStrip(ctx, P, 'x', 2.91, 0.15, 2.85, 21, '#ff3b30');
      cyberDoor(ctx, P, door, 2.9, 1.5, 0.4, 15, '#ff3b30', night);
      cyberWindow(ctx, P, door, 2.9, 0.32, 0.85, 11, 16, night, CYAN);
      cyberWindow(ctx, P, door, 2.9, 2.15, 2.68, 11, 16, night, CYAN);
      cyberWindow(ctx, P, other, 2.9, 0.55, 2.45, 12, 16, night, CYAN);
      // Tour blindée carrée au nord-ouest + radar rotatif !
      box3(ctx, P, 0.12, 0.12, 1.55, 1.65, 22, 48, '#38404d', '#556073');
      // Visière panoramique lumineuse en haut de la tour.
      fillPoly(ctx, [P(0.16, 1.66, 39), P(1.5, 1.66, 39), P(1.5, 1.66, 44), P(0.16, 1.66, 44)], night ? CYAN_SOFT : '#3098b8');
      fillPoly(ctx, [P(1.56, 0.16, 39), P(1.56, 1.6, 39), P(1.56, 1.6, 44), P(1.56, 0.16, 44)], night ? CYAN : '#247591');
      // Antenne radar & balise rouge.
      antenna(ctx, P, 0.82, 0.85, 48, 18, '#ff3b30');
      outline(c, OUTLINE);
      return c;
    };
    return { img: make(false), night: make(true), ax: ox, ay: oy };
  }

  // Archétypes 1 (mégabloc élancé à encorbellement & enseigne néon cyan) et 6 (villa corporate blanc/chrome & néon rose)
  const isCorp = arch === 6;
  const W = 132, ox = 66, oy = isCorp ? 88 : 96, H = oy + 54;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    groundShadow(ctx, P, 0.05, 0.05, 3.05, 3.05);
    if (!isCorp) {
      // 1 : Tour résidentielle élancée à encorbellement d'acier + enseigne verticale cyan !
      cyberWall(ctx, ox, oy, P, 'y', 2.74, 0.26, 2.74, 0, 14, '#1e2433', 'concrete', seed + 1);
      cyberWall(ctx, ox, oy, P, 'x', 2.74, 0.26, 2.74, 0, 14, '#1e2433', 'concrete', seed + 2);
      cyberWall(ctx, ox, oy, P, 'y', 2.94, 0.1, 2.94, 14, 38, '#2b364f', 'panel', seed + 3);
      cyberWall(ctx, ox, oy, P, 'x', 2.94, 0.1, 2.94, 14, 38, '#2b364f', 'panel', seed + 4);
      fillPoly(ctx, [P(0.1, 0.1, 38), P(2.94, 0.1, 38), P(2.94, 2.94, 38), P(0.1, 2.94, 38)], '#3f4f73');
      neonStrip(ctx, P, 'y', 2.95, 0.12, 2.9, 37, CYAN);
      neonStrip(ctx, P, 'x', 2.95, 0.12, 2.9, 37, PINK);
      cyberDoor(ctx, P, door, 2.74, 1.5, 0.36, 13, CYAN, night);
      cyberWindow(ctx, P, door, 2.94, 0.3, 1.15, 18, 32, night, CYAN_SOFT);
      cyberWindow(ctx, P, door, 2.94, 1.85, 2.7, 18, 32, night, PINK_SOFT);
      cyberWindow(ctx, P, other, 2.94, 0.45, 2.55, 19, 31, night, CYAN);
      bladeSign(ctx, P, door, 2.94, 1.5, 18, 34, CYAN);
      box3(ctx, P, 0.45, 0.45, 1.9, 1.75, 38, 46, '#232c42', '#3a4869');
      antenna(ctx, P, 2.4, 0.55, 38, 18, PINK);
    } else {
      // 6 : Villa corporate néo-déco (chrome clair, vitres teintées, néons rose & or) !
      cyberWall(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.9, 0, 28, '#4a5266', 'panel', seed + 1);
      cyberWall(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 0, 28, '#4a5266', 'panel', seed + 2);
      fillPoly(ctx, [P(0.1, 0.1, 28), P(2.9, 0.1, 28), P(2.9, 2.9, 28), P(0.1, 2.9, 28)], '#6c7791');
      neonStrip(ctx, P, 'y', 2.91, 0.12, 2.88, 27, PINK);
      neonStrip(ctx, P, 'x', 2.91, 0.12, 2.88, 27, PINK);
      cyberDoor(ctx, P, door, 2.9, 1.5, 0.42, 16, PINK, night);
      cyberWindow(ctx, P, door, 2.9, 0.28, 0.88, 10, 22, night, PINK_SOFT);
      cyberWindow(ctx, P, door, 2.9, 2.12, 2.72, 10, 22, night, PINK_SOFT);
      cyberWindow(ctx, P, other, 2.9, 0.45, 2.55, 11, 22, night, CYAN_SOFT);
      // Deux lanterneaux vitrés modernes sur le toit + flèche dorée.
      box3(ctx, P, 0.4, 0.45, 1.35, 1.6, 28, 36, '#363d4f', night ? PINK_SOFT : '#7cc2db');
      box3(ctx, P, 1.65, 0.45, 2.6, 1.6, 28, 36, '#363d4f', night ? CYAN_SOFT : '#7cc2db');
      antenna(ctx, P, 1.5, 1.5, 28, 24, AMBER);
    }
    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

/** Point d'entrée pour générer le sprite d'un bâtiment du Quartier Cyberpunk. */
export function cyberBuildingSprite(style: BuildingStyle, variant: number, door: Face): BuildingSprite {
  switch (style) {
    case 'forge': return buildCyberForge();
    case 'library': return buildCyberLibrary();
    case 'townhall': return buildCyberTownhall();
    case 'warehouse': return buildCyberWarehouse();
    case 'workspace': return buildCyberWorkspace();
    case 'home': return buildCyberHome();
    default: return buildCyberAgent(variant, door);
  }
}
