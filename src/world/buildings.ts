import { TH, TW } from './map';
import { canvas, disc, ellipse, fillPoly, fillPolyFn, hash, line, mixHex, outline, px, tone, type Ctx, type Pt } from './pixel';

export interface BuildingSprite {
  img: HTMLCanvasElement;
  ax: number;
  ay: number;
  night?: HTMLCanvasElement;
}

export type BuildingStyle = 'house' | 'home' | 'forge' | 'library' | 'townhall' | 'warehouse' | 'workspace';

type Proj = (x: number, y: number, z?: number) => Pt;
type Face = 'x' | 'y';

const OUTLINE = '#241714';
const OAK_DARK = '#4d2f1c';
const OAK_MID = '#6e4528';
const OAK_LIGHT = '#96653d';
const IRON = '#353842';
const IRON_LIGHT = '#5d6370';
const GOLD = '#dfb04b';
const GOLD_HI = '#fce08a';

/** Projection locale d'un point 3D (x, y en tuiles depuis le coin nord ; z en pixels). */
function makeProj(ox: number, oy: number): Proj {
  return (x: number, y: number, z = 0): Pt => [ox + ((x - y) * TW) / 2, oy + ((x + y) * TH) / 2 - z];
}

/** Bruit déterministe rapide pour la texture pixel art (entre 0 et 1). */
function h01(a: number, b: number, seed = 0) {
  let n = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(seed | 0, 982451653);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Ombre portée douce au sol (alpha < 0.5, ignorée par outline()). */
function groundShadow(ctx: Ctx, P: Proj, x0 = 0, y0 = 0, x1 = 3, y1 = 3) {
  ctx.globalAlpha = 0.24;
  fillPoly(ctx, [P(x0, y1 + 0.35), P(x1 + 0.45, y1 + 0.35), P(x1 + 0.45, y0 + 0.1), P(x1, y0), P(x1, y1), P(x0, y1)], '#192214');
  ctx.globalAlpha = 1;
}

/** Parallélépipède isométrique ombré (face +y éclairée, face +x ombrée, dessus clair). */
function box3(ctx: Ctx, P: Proj, x0: number, y0: number, x1: number, y1: number, z0: number, z1: number, base: string, topCol?: string) {
  fillPoly(ctx, [P(x0, y1, z0), P(x1, y1, z0), P(x1, y1, z1), P(x0, y1, z1)], base);
  fillPoly(ctx, [P(x1, y0, z0), P(x1, y1, z0), P(x1, y1, z1), P(x1, y0, z1)], tone(base, -0.24));
  fillPoly(ctx, [P(x0, y0, z1), P(x1, y0, z1), P(x1, y1, z1), P(x0, y1, z1)], topCol ?? tone(base, 0.14));
}

// ------------------------------------------------------------------ Textures de murs

type WallTex = 'plaster' | 'stone' | 'planks' | 'cobble' | 'brick';

/**
 * Remplit un pan de mur vertical (face 'y' à y=pos, ou face 'x' à x=pos) avec texture
 * en coordonnées locales (u le long du mur, z en hauteur pixels).
 */
function wallQuad(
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
  tex: WallTex,
  seed: number,
  eaveShadow = 3,
) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  const pts: Pt[] = [Q(u0, z0), Q(u1, z0), Q(u1, z1), Q(u0, z1)];
  const col = face === 'y' ? base : tone(base, -0.22);
  const dark = tone(col, -0.18);
  const darker = tone(col, -0.32);
  const light = tone(col, 0.14);

  fillPolyFn(ctx, pts, (sx, sy) => {
    const u = face === 'y' ? pos + (sx - ox) / 16 : pos - (sx - ox) / 16;
    const z = oy + (u + pos) * 8 - sy;
    let c = col;
    if (tex === 'stone' || tex === 'cobble' || tex === 'brick') {
      const rowH = tex === 'brick' ? 3 : tex === 'cobble' ? 4 : 5;
      const row = Math.floor(z / rowH);
      const cellW = tex === 'brick' ? 0.34 : tex === 'cobble' ? 0.42 : 0.52;
      const off = (row % 2) * (cellW * 0.5);
      const colIdx = Math.floor((u + off) / cellW);
      const lz = z - row * rowH;
      const lu = ((u + off) / cellW) - colIdx;
      const r = h01(colIdx, row, seed);
      if (lz < 0.85 || lu < 0.11) {
        c = darker;
      } else {
        if (r < 0.25) c = dark;
        else if (r > 0.78) c = light;
        else if (tex === 'cobble' && r > 0.65 && z < z0 + 6) c = mixHex(col, '#5a7f42', 0.38);
        if (lz > rowH - 1.1 && r > 0.3) c = tone(c, 0.1);
      }
    } else if (tex === 'planks') {
      const plankH = 4;
      const row = Math.floor(z / plankH);
      const lz = z - row * plankH;
      const joint = Math.abs(((u + (row % 2) * 0.6) % 1.2) - 0.04) < 0.04;
      if (lz < 0.8 || joint) c = darker;
      else if (lz > plankH - 1.1) c = light;
      else if (h01(Math.floor(u * 12), row, seed) < 0.18) c = dark;
    } else {
      // Crépi médiéval légèrement texturé.
      const n = h01(Math.floor(u * 10), Math.floor(z / 2), seed);
      if (n < 0.12) c = tone(col, -0.07);
      else if (n > 0.88) c = tone(col, 0.07);
    }
    // Ombre portée sous l'avant-toit et léger assombrissement au ras du sol.
    if (eaveShadow > 0 && z > z1 - eaveShadow) c = tone(c, -0.18);
    else if (z < z0 + 2) c = tone(c, -0.1);
    return c;
  });
}

/** Triangle de pignon texturé (sur face 'x' à x=pos, ou face 'y' à y=pos). */
function gableTri(
  ctx: Ctx,
  ox: number,
  oy: number,
  P: Proj,
  face: Face,
  pos: number,
  u0: number,
  u1: number,
  zBase: number,
  zTop: number,
  base: string,
  tex: WallTex,
  seed: number,
  beamCol?: string,
) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  const um = (u0 + u1) / 2;
  const pts: Pt[] = [Q(u0, zBase), Q(u1, zBase), Q(um, zTop)];
  const col = face === 'y' ? base : tone(base, -0.22);
  const dark = tone(col, -0.16);
  const light = tone(col, 0.12);

  fillPolyFn(ctx, pts, (sx, sy) => {
    const u = face === 'y' ? pos + (sx - ox) / 16 : pos - (sx - ox) / 16;
    const z = oy + (u + pos) * 8 - sy;
    if (tex === 'stone' || tex === 'cobble') {
      const row = Math.floor(z / 4.5);
      const ci = Math.floor((u + (row % 2) * 0.25) / 0.5);
      if (z - row * 4.5 < 0.85) return tone(col, -0.3);
      return h01(ci, row, seed) < 0.3 ? dark : col;
    }
    if (tex === 'planks') {
      const row = Math.floor(z / 4);
      if (z - row * 4 < 0.8) return tone(col, -0.28);
      return h01(Math.floor(u * 10), row, seed) < 0.2 ? dark : col;
    }
    const n = h01(Math.floor(u * 9), Math.floor(z / 2), seed);
    return n < 0.14 ? dark : n > 0.88 ? light : col;
  });

  if (beamCol) {
    const b = face === 'y' ? beamCol : tone(beamCol, -0.2);
    line(ctx, ...Q(u0, zBase), ...Q(u1, zBase), b);
    line(ctx, ...Q(um, zBase), ...Q(um, zTop - 1), b);
    // Chevrons dans le pignon.
    const zm = zBase + (zTop - zBase) * 0.48;
    line(ctx, ...Q(um, zm), ...Q(u0 + (u1 - u0) * 0.22, zBase), b);
    line(ctx, ...Q(um, zm), ...Q(u1 - (u1 - u0) * 0.22, zBase), b);
  }
}

/** Soubassement en pierre moussue. */
function stoneBase(ctx: Ctx, ox: number, oy: number, P: Proj, x0: number, y0: number, x1: number, y1: number, h = 5, seed = 11) {
  wallQuad(ctx, ox, oy, P, 'y', y1, x0, x1, 0, h, '#8e8679', 'cobble', seed, 0);
  wallQuad(ctx, ox, oy, P, 'x', x1, y0, y1, 0, h, '#8e8679', 'cobble', seed + 7, 0);
  line(ctx, ...P(x0, y1, h), ...P(x1, y1, h), '#b4ab9a');
  line(ctx, ...P(x1, y0, h), ...P(x1, y1, h), '#888072');
}

/** Colombages médiévaux (poteaux, sablières, croix ou décharges diagonales). */
function halfTimber(
  ctx: Ctx,
  P: Proj,
  face: Face,
  pos: number,
  u0: number,
  u1: number,
  z0: number,
  z1: number,
  beamCol = OAK_MID,
  pattern: 'simple' | 'braced' | 'cross' = 'braced',
) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  const b = face === 'y' ? beamCol : tone(beamCol, -0.22);
  const bHi = tone(b, 0.16);
  const span = u1 - u0;
  const cols = [u0 + 0.04, u0 + span * 0.34, u0 + span * 0.66, u1 - 0.04];
  for (const u of cols) {
    line(ctx, ...Q(u, z0), ...Q(u, z1), b);
    if (u === u0 + 0.04 || u === u1 - 0.04) line(ctx, ...Q(u + (u < (u0 + u1) / 2 ? 0.06 : -0.06), z0), ...Q(u + (u < (u0 + u1) / 2 ? 0.06 : -0.06), z1), b);
  }
  const zMid = Math.round(z0 + (z1 - z0) * 0.52);
  for (const z of [z0, zMid, z1 - 1]) {
    line(ctx, ...Q(u0, z), ...Q(u1, z), b);
    line(ctx, ...Q(u0, z + 1), ...Q(u1, z + 1), bHi);
  }
  if (pattern === 'braced') {
    line(ctx, ...Q(cols[0], zMid), ...Q(cols[1], z1 - 1), b);
    line(ctx, ...Q(cols[3], zMid), ...Q(cols[2], z1 - 1), b);
  } else if (pattern === 'cross') {
    line(ctx, ...Q(cols[0], zMid), ...Q(cols[1], z1 - 1), b);
    line(ctx, ...Q(cols[1], zMid), ...Q(cols[0], z1 - 1), b);
    line(ctx, ...Q(cols[2], zMid), ...Q(cols[3], z1 - 1), b);
    line(ctx, ...Q(cols[3], zMid), ...Q(cols[2], z1 - 1), b);
  }
}

/** Chaînes d'angle en pierre de taille (quoins). */
function stoneQuoins(ctx: Ctx, P: Proj, face: Face, pos: number, uEdge: number, inward: number, z0: number, z1: number, col = '#c8beaa') {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  const base = face === 'y' ? col : tone(col, -0.2);
  for (let z = z0, i = 0; z < z1 - 2; z += 4, i++) {
    const w = i % 2 === 0 ? 0.24 : 0.16;
    const ua = uEdge, ub = uEdge + inward * w;
    fillPoly(ctx, [Q(ua, z), Q(ub, z), Q(ub, z + 3), Q(ua, z + 3)], i % 2 ? base : tone(base, 0.08));
    line(ctx, ...Q(ua, z), ...Q(ub, z), tone(base, -0.26));
  }
}

// ------------------------------------------------------------------ Toitures texturées

type RoofTex = 'shingles' | 'slate' | 'thatch' | 'metal';

/**
 * Pan de toit incliné avec texture de tuiles/ardoises/chaume/fer en perspective exacte.
 * `axis === 'x'` : faîtage parallèle à x (le pan descend en y de yRidge à yEave).
 * `axis === 'y'` : faîtage parallèle à y (le pan descend en x de xRidge à xEave).
 */
function roofSlope(
  ctx: Ctx,
  ox: number,
  oy: number,
  P: Proj,
  axis: 'x' | 'y',
  u0: number,
  u1: number,
  vEave: number,
  vRidge: number,
  zEave: number,
  zRidge: number,
  color: string,
  tex: RoofTex,
  seed: number,
  shaded = false,
  trimCol?: string,
) {
  const pt = (u: number, v: number, z: number): Pt => (axis === 'x' ? P(u, v, z) : P(v, u, z));
  const pts: Pt[] = [pt(u0, vEave, zEave), pt(u1, vEave, zEave), pt(u1, vRidge, zRidge), pt(u0, vRidge, zRidge)];
  const base = shaded ? tone(color, -0.3) : color;
  const dark = tone(base, -0.2);
  const darker = tone(base, -0.34);
  const light = tone(base, 0.16);
  const dv = vRidge - vEave;
  const dz = zRidge - zEave;
  const denom = 16 * dv - dz;

  fillPolyFn(ctx, pts, (sx, sy) => {
    const rawU = (sx - ox) / 16;
    let t: number, u: number;
    if (axis === 'x') {
      t = (sy - oy - (rawU + 2 * vEave) * 8 + zEave) / denom;
      u = rawU + vEave + t * dv;
    } else {
      t = (sy - oy - (2 * vEave - rawU) * 8 + zEave) / denom;
      u = vEave + t * dv - rawU;
    }
    const tc = Math.max(0, Math.min(1, t));
    // Légère gradation lumineuse vers le faîtage.
    let c = tc > 0.72 ? tone(base, 0.06) : tc < 0.14 ? tone(base, -0.09) : base;

    if (tex === 'shingles' || tex === 'slate') {
      const rows = tex === 'slate' ? 7 : 6;
      const rf = tc * rows;
      const row = Math.floor(rf);
      const fracR = rf - row;
      const tileW = tex === 'slate' ? 0.34 : 0.28;
      const uf = (u + (row % 2) * (tileW * 0.5)) / tileW;
      const col = Math.floor(uf);
      const fracU = uf - col;
      const r = h01(col, row, seed);
      // Bord inférieur festonné des tuiles.
      const scallop = tex === 'shingles' ? Math.sin(fracU * Math.PI) * 0.22 : 0;
      if (fracR < 0.18 + scallop * 0.45) c = darker;
      else if (fracU < 0.12) c = dark;
      else if (r < 0.22) c = dark;
      else if (r > 0.8) c = light;
      else if (r > 0.74 && tc < 0.35 && tex === 'shingles') c = mixHex(c, '#567c3b', 0.32); // pointe de mousse
      if (fracR > 0.76 && r > 0.35) c = tone(c, 0.1);
    } else if (tex === 'thatch') {
      const strand = Math.floor(u * 14);
      const layer = Math.floor(tc * 5);
      const fracL = tc * 5 - layer;
      const jitter = (h01(strand, layer, seed) - 0.5) * 0.28;
      const r = h01(strand, Math.floor(tc * 16), seed + 3);
      if (fracL < 0.16 + jitter) c = darker;
      else if (r < 0.3) c = dark;
      else if (r > 0.74) c = light;
      else if (strand % 3 === 0) c = tone(base, 0.08);
    } else {
      // Toit métallique nervuré (forge).
      const seam = ((u * 4) % 1 + 1) % 1;
      const row = Math.floor(tc * 4);
      const fracR = tc * 4 - row;
      if (seam < 0.14) c = darker;
      else if (seam < 0.24) c = light;
      else if (fracR < 0.12) c = dark;
      else if (h01(Math.floor(u * 8), Math.floor(tc * 12), seed) < 0.18) c = dark;
    }
    return c;
  });

  // Arêtes nettes de faîtage et gouttière.
  const ridgeCol = trimCol ?? tone(base, 0.28);
  line(ctx, ...pt(u0, vRidge, zRidge), ...pt(u1, vRidge, zRidge), ridgeCol);
  line(ctx, ...pt(u0, vEave, zEave), ...pt(u1, vEave, zEave), tone(base, -0.38));
  line(ctx, ...pt(u1, vEave, zEave), ...pt(u1, vRidge, zRidge), trimCol ?? tone(base, -0.16));
  if (tex === 'thatch' && !shaded) {
    // Petites franges de chaume au bord inférieur.
    for (let i = 0; i < 16; i++) {
      const u = u0 + ((i + 0.5) * (u1 - u0)) / 16;
      const [ex, ey] = pt(u, vEave, zEave);
      px(ctx, ex, ey + (i % 2), i % 3 === 0 ? tone(base, -0.25) : tone(base, 0.12), 1, 2);
    }
  }
}

/** Toit conique de tour médiévale-fantastique (bibliothèque, tourelle d'alchimiste). */
function conicalRoof(ctx: Ctx, cx: number, cyBase: number, rx: number, ry: number, height: number, color: string, seed: number, goldTrim = false) {
  const tipY = cyBase - height;
  const pts: Pt[] = [];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI;
    pts.push([cx - Math.cos(a) * rx, cyBase + Math.sin(a) * ry]);
  }
  pts.push([cx, tipY]);

  fillPolyFn(ctx, pts, (sx, sy) => {
    const t = Math.max(0, Math.min(1, (cyBase + ry - sy) / (height + ry)));
    const halfW = Math.max(1, rx * (1 - Math.max(0, (cyBase - sy) / height)));
    const nx = (sx - cx) / halfW; // -1 gauche (éclairé), +1 droite (ombré)
    const shadeK = -nx * 0.24 - 0.04;
    let c = tone(color, shadeK);
    const rowF = t * 7;
    const row = Math.floor(rowF);
    const fracR = rowF - row;
    const col = Math.floor((nx + 1) * (4.5 - t * 2.5) + (row % 2) * 0.5);
    if (fracR < 0.22) c = tone(c, -0.28);
    else if (h01(col, row, seed) > 0.72) c = tone(c, 0.14);
    else if (h01(col, row, seed) < 0.2) c = tone(c, -0.14);
    return c;
  });

  if (goldTrim) {
    for (let i = 0; i <= 14; i++) {
      const a = (i / 14) * Math.PI;
      px(ctx, cx - Math.cos(a) * rx, cyBase + Math.sin(a) * ry, i < 7 ? GOLD_HI : GOLD);
    }
  }
}

// ------------------------------------------------------------------ Ouvertures et détails

/** Porte médiévale cintrée en chêne ferré, avec cadre pierre ou bois et marche. */
function archedDoor(
  ctx: Ctx,
  P: Proj,
  face: Face,
  pos: number,
  uMid: number,
  halfW: number,
  h: number,
  night: boolean,
  opts: { frame?: string; wood?: string; double?: boolean; arch?: boolean; steps?: boolean; glow?: string } = {},
) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  const frame = opts.frame ?? OAK_DARK;
  const wood = face === 'y' ? (opts.wood ?? '#7c4b2a') : tone(opts.wood ?? '#7c4b2a', -0.2);
  const fCol = face === 'y' ? frame : tone(frame, -0.2);
  const archH = opts.arch === false ? h : h - 3;

  if (opts.steps) {
    // Petite marche de pierre devant le seuil.
    if (face === 'y') box3(ctx, P, uMid - halfW - 0.1, pos, uMid + halfW + 0.1, pos + 0.22, 0, 2, '#b9b09f');
    else box3(ctx, P, pos, uMid - halfW - 0.1, pos + 0.22, uMid + halfW + 0.1, 0, 2, '#b9b09f');
  }

  // Encadrement cintré.
  const fw = halfW + 0.1;
  fillPoly(ctx, [
    Q(uMid - fw, 0), Q(uMid + fw, 0), Q(uMid + fw, archH),
    Q(uMid + fw * 0.55, h + 1), Q(uMid - fw * 0.55, h + 1), Q(uMid - fw, archH),
  ], fCol);

  // Vantail en chêne.
  fillPoly(ctx, [
    Q(uMid - halfW, 0), Q(uMid + halfW, 0), Q(uMid + halfW, archH - 1),
    Q(uMid + halfW * 0.5, h - 0.5), Q(uMid - halfW * 0.5, h - 0.5), Q(uMid - halfW, archH - 1),
  ], wood);

  // Rainures verticales et pentures en fer forgé.
  line(ctx, ...Q(uMid, 0), ...Q(uMid, h - 1), tone(wood, -0.32));
  if (opts.double) {
    line(ctx, ...Q(uMid - halfW * 0.5, 0), ...Q(uMid - halfW * 0.5, archH), tone(wood, -0.18));
    line(ctx, ...Q(uMid + halfW * 0.5, 0), ...Q(uMid + halfW * 0.5, archH), tone(wood, -0.18));
  }
  for (const hz of [4, Math.min(archH - 2, 11)]) {
    line(ctx, ...Q(uMid - halfW, hz), ...Q(uMid - halfW * 0.25, hz), IRON);
    if (opts.double) line(ctx, ...Q(uMid + halfW * 0.25, hz), ...Q(uMid + halfW, hz), IRON);
  }
  // Anneau / poignée dorée.
  px(ctx, ...Q(uMid + (opts.double ? 0.1 : halfW * 0.55), 7), GOLD_HI);
  if (opts.double) px(ctx, ...Q(uMid - 0.1, 7), GOLD_HI);

  // Petite lucarne chaude au sommet de la porte la nuit si demandé.
  if (opts.glow && night) {
    px(ctx, ...Q(uMid, h - 3), opts.glow, 2, 2);
  }
}

/** Fenêtre médiévale à meneaux / croisillons avec volets peints optionnels. */
function leadedWindow(
  ctx: Ctx,
  P: Proj,
  face: Face,
  pos: number,
  u0: number,
  u1: number,
  z0: number,
  z1: number,
  night: boolean,
  opts: { shutters?: string; frame?: string; gothic?: boolean; stained?: [string, string]; sill?: boolean } = {},
) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  const um = (u0 + u1) / 2;
  const frame = face === 'y' ? (opts.frame ?? OAK_DARK) : tone(opts.frame ?? OAK_DARK, -0.2);

  if (opts.shutters) {
    const sh = face === 'y' ? opts.shutters : tone(opts.shutters, -0.22);
    const sw = 0.16;
    fillPoly(ctx, [Q(u0 - sw - 0.05, z0), Q(u0 - 0.05, z0), Q(u0 - 0.05, z1), Q(u0 - sw - 0.05, z1)], sh);
    fillPoly(ctx, [Q(u1 + 0.05, z0), Q(u1 + sw + 0.05, z0), Q(u1 + sw + 0.05, z1), Q(u1 + 0.05, z1)], sh);
    line(ctx, ...Q(u0 - sw - 0.05, z0 + 2), ...Q(u0 - 0.05, z0 + 2), tone(sh, -0.28));
    line(ctx, ...Q(u1 + 0.05, z0 + 2), ...Q(u1 + sw + 0.05, z0 + 2), tone(sh, -0.28));
  }

  const topPts = opts.gothic
    ? [Q(u0 - 0.06, z0 - 1), Q(u1 + 0.06, z0 - 1), Q(u1 + 0.06, z1 - 3), Q(um, z1 + 2), Q(u0 - 0.06, z1 - 3)]
    : [Q(u0 - 0.06, z0 - 1), Q(u1 + 0.06, z0 - 1), Q(u1 + 0.06, z1 + 1), Q(u0 - 0.06, z1 + 1)];
  fillPoly(ctx, topPts, frame);

  const glassDay = opts.stained ? opts.stained[0] : '#638eb8';
  const glassNight = opts.stained ? opts.stained[1] : '#ffd66b';
  const gCol = night ? glassNight : face === 'y' ? glassDay : tone(glassDay, -0.18);
  const innerPts = opts.gothic
    ? [Q(u0, z0), Q(u1, z0), Q(u1, z1 - 3), Q(um, z1 + 1), Q(u0, z1 - 3)]
    : [Q(u0, z0), Q(u1, z0), Q(u1, z1), Q(u0, z1)];
  fillPoly(ctx, innerPts, gCol);

  if (opts.stained) {
    // Touche vitrail bicolore.
    const accent = night ? '#ffe89a' : tone(opts.stained[1], -0.15);
    px(ctx, ...Q(um, z0 + (z1 - z0) * 0.65), accent, 2, 2);
  } else if (night) {
    px(ctx, ...Q(um, z0 + (z1 - z0) * 0.4), '#fff1b8', 2, 2);
  } else {
    px(ctx, ...Q(u0 + 0.1, z1 - 2), '#b8d9f2', 1, 2);
  }

  // Meneaux en plomb/bois.
  line(ctx, ...Q(um, z0), ...Q(um, z1 - (opts.gothic ? 1 : 0)), frame);
  line(ctx, ...Q(u0, (z0 + z1) / 2), ...Q(u1, (z0 + z1) / 2), frame);

  if (opts.sill !== false) {
    line(ctx, ...Q(u0 - 0.1, z0 - 1), ...Q(u1 + 0.1, z0 - 1), tone(frame, 0.25));
  }
}

/** Lanterne murale en fer forgé (chaleureuse de jour comme de nuit). */
function wallLantern(ctx: Ctx, x: number, y: number, night: boolean, col = '#ffcf63') {
  px(ctx, x - 1, y - 2, IRON, 3, 1);
  px(ctx, x, y - 1, night ? '#fff3ba' : col, 1, 2);
  px(ctx, x - 1, y, night ? col : tone(col, -0.15), 3, 2);
  px(ctx, x - 1, y + 2, IRON, 3, 1);
}

/** Jardinière fleurie sous une fenêtre. */
function flowerBox(ctx: Ctx, P: Proj, face: Face, pos: number, u0: number, u1: number, z: number, seed: number) {
  const Q = (u: number, zz: number): Pt => (face === 'y' ? P(u, pos, zz) : P(pos, u, zz));
  const wood = face === 'y' ? '#7c4e2d' : '#5e3a20';
  fillPoly(ctx, [Q(u0 - 0.05, z - 3), Q(u1 + 0.05, z - 3), Q(u1 + 0.05, z), Q(u0 - 0.05, z)], wood);
  line(ctx, ...Q(u0 - 0.05, z), ...Q(u1 + 0.05, z), '#4c7e38');
  const blooms = ['#e4536f', '#f5ce4c', '#a86ee0', '#f7f0dc', '#ef7a3c'];
  for (let i = 0; i < 4; i++) {
    const u = u0 + 0.06 + (i * (u1 - u0 - 0.12)) / 3;
    const [bx, by] = Q(u, z + 1);
    px(ctx, bx, by, '#3f7630', 2, 2);
    px(ctx, bx, by - 1, blooms[(seed + i) % blooms.length], 2, 1);
  }
}

/** Lierre grimpant organique sur un mur. */
function climbingIvy(ctx: Ctx, P: Proj, face: Face, pos: number, uStart: number, z0: number, z1: number, seed: number) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos, z) : P(pos, u, z));
  const dark = face === 'y' ? '#2d5c2b' : '#214521';
  const mid = face === 'y' ? '#468238' : '#35662b';
  const hi = '#6aa847';
  for (let z = z0; z <= z1; z += 2) {
    const drift = Math.sin(z * 0.35 + seed) * 0.22;
    const [ix, iy] = Q(uStart + drift, z);
    px(ctx, ix - 1, iy, dark, 2, 2);
    px(ctx, ix, iy - 1, mid, 2, 1);
    if (h01(z, seed, 9) > 0.65) px(ctx, ix + 1, iy, hi, 1, 1);
    if (h01(z, seed, 19) > 0.85) px(ctx, ix, iy, '#f4d35e', 1, 1);
  }
}

/** Bûches de bois empilées contre un mur. */
function firewoodStack(ctx: Ctx, P: Proj, face: Face, pos: number, u0: number, u1: number) {
  const Q = (u: number, z: number): Pt => (face === 'y' ? P(u, pos + 0.14, z) : P(pos + 0.14, u, z));
  if (face === 'y') box3(ctx, P, u0, pos, u1, pos + 0.24, 0, 7, '#6b4226', '#8a5934');
  else box3(ctx, P, pos, u0, pos + 0.24, u1, 0, 7, '#6b4226', '#8a5934');
  for (let r = 0; r < 2; r++) {
    for (let i = 0; i < 4; i++) {
      const [lx, ly] = Q(u0 + 0.1 + i * ((u1 - u0 - 0.2) / 3), 2 + r * 3);
      px(ctx, lx, ly, '#d7b17c', 2, 2);
      px(ctx, lx, ly, '#9e6f40', 1, 1);
    }
  }
}

/** Tonneau en bois cerclé de fer. */
function barrelAt(ctx: Ctx, cx: number, cy: number, water = false) {
  ellipse(ctx, cx, cy, 4, 2, '#5a361f');
  px(ctx, cx - 4, cy - 8, '#8a5832', 9, 8);
  px(ctx, cx + 1, cy - 8, '#663f22', 4, 8);
  px(ctx, cx - 4, cy - 6, IRON, 9, 1);
  px(ctx, cx - 4, cy - 2, IRON, 9, 1);
  ellipse(ctx, cx, cy - 8, 4, 2, '#a87446');
  if (water) {
    ellipse(ctx, cx, cy - 8, 3, 1, '#3b82b8');
    px(ctx, cx - 1, cy - 8, '#8ccff0', 2, 1);
  }
}

/** Cheminée en pierre ou brique avec couronne moulurée. */
function stoneChimney(ctx: Ctx, P: Proj, x0: number, y0: number, w: number, z0: number, z1: number, col = '#8c8377', ember = false) {
  box3(ctx, P, x0, y0, x0 + w, y0 + w, z0, z1, col, ember ? '#ff7426' : '#3d342e');
  // Joints de pierres.
  for (let z = z0 + 4; z < z1 - 2; z += 4) {
    line(ctx, ...P(x0, y0 + w, z), ...P(x0 + w, y0 + w, z), tone(col, -0.24));
    line(ctx, ...P(x0 + w, y0, z), ...P(x0 + w, y0 + w, z), tone(col, -0.36));
  }
  // Couronne supérieure débordante.
  box3(ctx, P, x0 - 0.06, y0 - 0.06, x0 + w + 0.06, y0 + w + 0.06, z1 - 2, z1, tone(col, 0.1), ember ? '#ff8b30' : '#4a413b');
  if (ember) {
    const [ex, ey] = P(x0 + w * 0.5, y0 + w * 0.5, z1);
    px(ctx, ex - 2, ey - 1, '#ffcf48', 4, 2);
    px(ctx, ex - 1, ey - 2, '#fff0a0', 2, 1);
  }
}

/** Bannière héraldique verticale suspendue. */
function bannerAt(ctx: Ctx, x: number, y: number, col: string, trim = GOLD) {
  px(ctx, x - 3, y, IRON, 7, 1);
  px(ctx, x - 2, y + 1, col, 5, 9);
  px(ctx, x - 2, y + 10, col, 2, 2);
  px(ctx, x + 1, y + 10, col, 2, 2);
  px(ctx, x - 1, y + 2, trim, 3, 1);
  px(ctx, x, y + 4, trim, 1, 4);
  px(ctx, x - 1, y + 5, trim, 3, 1);
}

/** Lucarne (dormer window) posée sur le pan avant d'un toit (faîtage selon x). */
function dormerX(ctx: Ctx, P: Proj, xMid: number, yPos: number, zBase: number, wallCol: string, roofCol: string, night: boolean) {
  const hw = 0.36, h = 9, rh = 6;
  // Joues et façade de la lucarne.
  box3(ctx, P, xMid - hw, yPos - 0.55, xMid + hw, yPos, zBase, zBase + h, wallCol);
  fillPoly(ctx, [P(xMid - hw, yPos, zBase + h), P(xMid + hw, yPos, zBase + h), P(xMid, yPos, zBase + h + rh)], wallCol);
  // Petite fenêtre lumineuse.
  const glass = night ? '#ffd86e' : '#6e9dc4';
  fillPoly(ctx, [P(xMid - 0.22, yPos, zBase + 1), P(xMid + 0.22, yPos, zBase + 1), P(xMid + 0.22, yPos, zBase + h - 1), P(xMid - 0.22, yPos, zBase + h - 1)], OAK_DARK);
  fillPoly(ctx, [P(xMid - 0.16, yPos, zBase + 2), P(xMid + 0.16, yPos, zBase + 2), P(xMid + 0.16, yPos, zBase + h - 2), P(xMid - 0.16, yPos, zBase + h - 2)], glass);
  line(ctx, ...P(xMid, yPos, zBase + 2), ...P(xMid, yPos, zBase + h - 2), OAK_DARK);
  // Petit toit à deux pans de la lucarne.
  fillPoly(ctx, [P(xMid - hw - 0.1, yPos + 0.1, zBase + h - 1), P(xMid, yPos + 0.1, zBase + h + rh + 1), P(xMid, yPos - 0.7, zBase + h + rh + 1), P(xMid - hw - 0.1, yPos - 0.7, zBase + h - 1)], tone(roofCol, 0.1));
  fillPoly(ctx, [P(xMid + hw + 0.1, yPos + 0.1, zBase + h - 1), P(xMid, yPos + 0.1, zBase + h + rh + 1), P(xMid, yPos - 0.7, zBase + h + rh + 1), P(xMid + hw + 0.1, yPos - 0.7, zBase + h - 1)], tone(roofCol, -0.26));
  line(ctx, ...P(xMid, yPos + 0.1, zBase + h + rh + 1), ...P(xMid, yPos - 0.7, zBase + h + rh + 1), tone(roofCol, 0.25));
}

/** Petit porche couvert en bois devant une porte face 'y'. */
function woodPorchY(ctx: Ctx, P: Proj, xMid: number, yWall: number, zEave: number, roofCol: string, night: boolean) {
  const x0 = xMid - 0.52, x1 = xMid + 0.52, yOut = yWall + 0.42;
  // Poteaux.
  line(ctx, ...P(x0 + 0.05, yOut, 0), ...P(x0 + 0.05, yOut, zEave), OAK_DARK);
  line(ctx, ...P(x1 - 0.05, yOut, 0), ...P(x1 - 0.05, yOut, zEave), OAK_DARK);
  // Fronton de porche.
  fillPoly(ctx, [P(x0 - 0.08, yOut + 0.08, zEave - 1), P(xMid, yOut + 0.08, zEave + 7), P(x1 + 0.08, yOut + 0.08, zEave - 1)], OAK_MID);
  fillPoly(ctx, [P(x0 - 0.08, yOut + 0.08, zEave), P(xMid, yOut + 0.08, zEave + 8), P(xMid, yWall - 0.05, zEave + 8), P(x0 - 0.08, yWall - 0.05, zEave)], tone(roofCol, 0.08));
  fillPoly(ctx, [P(x1 + 0.08, yOut + 0.08, zEave), P(xMid, yOut + 0.08, zEave + 8), P(xMid, yWall - 0.05, zEave + 8), P(x1 + 0.08, yWall - 0.05, zEave)], tone(roofCol, -0.25));
  line(ctx, ...P(xMid, yOut + 0.08, zEave + 8), ...P(xMid, yWall - 0.05, zEave + 8), GOLD);
  // Lanterne suspendue sous le porche.
  const [lx, ly] = P(xMid, yOut + 0.05, zEave + 1);
  wallLantern(ctx, lx, ly, night);
}

/** Petit porche couvert en bois devant une porte face 'x'. */
function woodPorchX(ctx: Ctx, P: Proj, yMid: number, xWall: number, zEave: number, roofCol: string, night: boolean) {
  const y0 = yMid - 0.52, y1 = yMid + 0.52, xOut = xWall + 0.36;
  line(ctx, ...P(xOut, y0 + 0.05, 0), ...P(xOut, y0 + 0.05, zEave), OAK_DARK);
  line(ctx, ...P(xOut, y1 - 0.05, 0), ...P(xOut, y1 - 0.05, zEave), OAK_DARK);
  fillPoly(ctx, [P(xOut + 0.08, y0 - 0.08, zEave - 1), P(xOut + 0.08, yMid, zEave + 7), P(xOut + 0.08, y1 + 0.08, zEave - 1)], tone(OAK_MID, -0.18));
  fillPoly(ctx, [P(xOut + 0.08, y1 + 0.08, zEave), P(xOut + 0.08, yMid, zEave + 8), P(xWall - 0.05, yMid, zEave + 8), P(xWall - 0.05, y1 + 0.08, zEave)], tone(roofCol, -0.05));
  fillPoly(ctx, [P(xOut + 0.08, y0 - 0.08, zEave), P(xOut + 0.08, yMid, zEave + 8), P(xWall - 0.05, yMid, zEave + 8), P(xWall - 0.05, y0 - 0.08, zEave)], tone(roofCol, -0.32));
  const [lx, ly] = P(xOut + 0.04, yMid, zEave + 1);
  wallLantern(ctx, lx, ly, night);
}

// ------------------------------------------------------------------ 1. LA FORGE

function buildForge(): BuildingSprite {
  const W = 136, ox = 66, oy = 88, H = oy + 56;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    const Hh = 25, Rr = 18;
    const stone = '#7d7772';
    const roofCol = '#47454a';

    groundShadow(ctx, P, 0.05, 0.05, 3.05, 3.05);

    // Sol pavé noirci de la cour ouverte de la forge (avant gauche y = 1.75..2.98).
    fillPoly(ctx, [P(0.05, 1.75, 0), P(2.85, 1.75, 0), P(2.85, 2.98, 0), P(0.05, 2.98, 0)], '#524c48');
    fillPoly(ctx, [P(0.15, 1.9, 0), P(2.75, 1.9, 0), P(2.75, 2.88, 0), P(0.15, 2.88, 0)], '#655e58');

    // Corps principal en pierre sombre (y = 0.1..1.8, x = 0.1..2.85).
    wallQuad(ctx, ox, oy, P, 'y', 1.8, 0.1, 2.85, 0, Hh, stone, 'stone', 101, 4);
    wallQuad(ctx, ox, oy, P, 'x', 2.85, 0.1, 1.8, 0, Hh, stone, 'stone', 102, 4);
    gableTri(ctx, ox, oy, P, 'x', 2.85, 0.1, 1.8, Hh, Hh + Rr - 2, stone, 'stone', 103);

    // Chaînes d'angle sombres en basalte.
    stoneQuoins(ctx, P, 'y', 1.8, 0.1, 1, 0, Hh, '#625d5a');
    stoneQuoins(ctx, P, 'x', 2.85, 1.8, -1, 0, Hh, '#595452');

    // Râtelier d'épées et marteaux forgés contre le mur droit de la cour.
    line(ctx, ...P(1.85, 1.82, 11), ...P(2.55, 1.82, 11), OAK_DARK);
    for (const [tx, col] of [[1.95, '#d0d8e0'], [2.15, '#b6bec8'], [2.35, GOLD], [2.5, '#d0d8e0']] as const) {
      line(ctx, ...P(tx, 1.82, 3), ...P(tx, 1.82, 14), col);
      px(ctx, ...P(tx, 1.82, 13), '#5a371f', 2, 1);
    }

    // Porte lourde ferrée côté route (face 'x' à x = 2.85).
    archedDoor(ctx, P, 'x', 2.85, 0.98, 0.38, 16, night, { frame: '#3d3a3a', wood: '#5e3822', arch: true, steps: true, glow: '#ff9630' });
    // Petite fenêtre grillagée rougeoyante près de la porte.
    leadedWindow(ctx, P, 'x', 2.85, 0.18, 0.48, 10, 17, night, { frame: IRON, stained: ['#b85432', '#ff8c2e'] });

    // Enseigne enclume en fer forgé suspendue près de l'angle avant.
    const [sx, sy] = P(2.85, 1.62, 20);
    line(ctx, sx, sy, sx + 8, sy + 2, IRON);
    px(ctx, sx + 3, sy + 2, '#c89e64', 10, 7);
    px(ctx, sx + 3, sy + 8, '#7a5832', 10, 1);
    px(ctx, sx + 4, sy + 4, IRON, 8, 2);
    px(ctx, sx + 6, sy + 6, IRON, 4, 2);
    px(ctx, sx + 5, sy + 7, IRON, 6, 1);

    // Toit principal en ardoise/fer nervuré (avant le fourneau avant et les props de la cour !).
    const zr = Hh + Rr, ze = Hh - 2;
    roofSlope(ctx, ox, oy, P, 'x', -0.05, 3.05, -0.05, 0.95, ze, zr, roofCol, 'metal', 201, true);

    // Grande cheminée-haut-fourneau massive à l'arrière gauche, couronne crénelée en pierre + foyer incandescent !
    const chX = 0.24, chY = 0.16, chW = 0.86, chTop = zr + 23;
    box3(ctx, P, chX, chY, chX + chW, chY + chW, Hh + 2, chTop, '#6d6661', '#38302c');
    for (let z = Hh + 6; z < chTop - 2; z += 4) {
      line(ctx, ...P(chX, chY + chW, z), ...P(chX + chW, chY + chW, z), '#4c4642');
      line(ctx, ...P(chX + chW, chY, z), ...P(chX + chW, chY + chW, z), '#3a3532');
    }
    for (const cz of [zr + 5, zr + 14]) {
      line(ctx, ...P(chX - 0.02, chY + chW + 0.02, cz), ...P(chX + chW + 0.02, chY + chW + 0.02, cz), IRON);
      line(ctx, ...P(chX + chW + 0.02, chY - 0.02, cz), ...P(chX + chW + 0.02, chY + chW + 0.02, cz), IRON);
    }
    // Couronne de pierre crénelée autour de la gueule de feu (plus réaliste qu'un losange plat).
    box3(ctx, P, chX - 0.06, chY - 0.06, chX + chW + 0.06, chY + chW + 0.06, chTop - 2, chTop, '#827a73', '#2e1d16');
    // Braises ardentes au centre du conduit.
    fillPoly(ctx, [
      P(chX + 0.14, chY + 0.14, chTop),
      P(chX + chW - 0.14, chY + 0.14, chTop),
      P(chX + chW - 0.14, chY + chW - 0.14, chTop),
      P(chX + 0.14, chY + chW - 0.14, chTop),
    ], '#e8521a');
    const [fTopX, fTopY] = P(chX + chW * 0.5, chY + chW * 0.5, chTop);
    px(ctx, fTopX - 3, fTopY - 1, '#ffaa2b', 6, 2);
    px(ctx, fTopX - 1, fTopY - 2, '#fff09c', 3, 2);

    // Pan avant du toit principal (s'arrête à y = 1.9 pour laisser la cour ouverte BIEN VISIBLE !).
    roofSlope(ctx, ox, oy, P, 'x', -0.05, 3.05, 1.92, 0.95, ze, zr, roofCol, 'metal', 202, false, IRON_LIGHT);

    // FOURNEAU EXTÉRIEUR ARDENT bien dégagé sur la gauche de la cour (x = 0.25..1.2, y = 1.8..2.65) !
    box3(ctx, P, 0.22, 1.75, 1.25, 2.55, 0, 14, '#706963', '#8c847c');
    for (let z = 4; z < 14; z += 4) {
      line(ctx, ...P(0.22, 2.55, z), ...P(1.25, 2.55, z), '#4c4642');
      line(ctx, ...P(1.25, 1.75, z), ...P(1.25, 2.55, z), '#3c3734');
    }
    // Hotte de pierre inclinée rejoignant la cheminée.
    fillPoly(ctx, [P(0.25, 2.5, 14), P(1.2, 2.5, 14), P(1.05, 1.9, 23), P(0.35, 1.9, 23)], '#635c56');
    // Gueule ardente du foyer (100% visible jour et nuit !).
    fillPoly(ctx, [P(0.38, 2.56, 2), P(1.1, 2.56, 2), P(1.1, 2.56, 9), P(0.92, 2.56, 12), P(0.56, 2.56, 12), P(0.38, 2.56, 9)], '#2b120a');
    fillPoly(ctx, [P(0.44, 2.56, 3), P(1.04, 2.56, 3), P(0.96, 2.56, 8), P(0.74, 2.56, 11), P(0.52, 2.56, 8)], night ? '#ff6214' : '#eb5218');
    fillPoly(ctx, [P(0.54, 2.56, 3), P(0.94, 2.56, 3), P(0.86, 2.56, 7), P(0.74, 2.56, 9), P(0.62, 2.56, 7)], '#ffbd38');
    fillPoly(ctx, [P(0.64, 2.56, 4), P(0.84, 2.56, 4), P(0.74, 2.56, 6)], '#fff3a8');
    // Reflet de braises au sol devant le fourneau.
    ctx.globalAlpha = night ? 0.5 : 0.25;
    fillPoly(ctx, [P(0.35, 2.56, 0), P(1.12, 2.56, 0), P(1.05, 3.0, 0), P(0.42, 3.0, 0)], '#ff741a');
    ctx.globalAlpha = 1;

    // ENCLUME DE FORGERON bien dégagée sur son billot au milieu de la cour (x = 1.72, y = 2.52) !
    const [ax, ay] = P(1.72, 2.52, 0);
    px(ctx, ax - 3, ay - 7, '#7a4d2c', 7, 7);
    px(ctx, ax + 1, ay - 7, '#58351c', 3, 7);
    ellipse(ctx, ax, ay - 7, 3, 1, '#a87446');
    // Corps métallique de l'enclume avec bigorne bien dessinée.
    px(ctx, ax - 4, ay - 10, IRON, 8, 3);
    px(ctx, ax - 2, ay - 11, IRON, 4, 2);
    px(ctx, ax - 6, ay - 13, '#7b8394', 11, 2);
    px(ctx, ax - 7, ay - 13, '#9ba4b5', 3, 1);
    px(ctx, ax + 4, ay - 12, IRON, 2, 1);
    // Petit marteau posé dessus.
    px(ctx, ax - 1, ay - 14, '#c7965e', 4, 1);
    px(ctx, ax + 2, ay - 15, '#c4ccd6', 2, 2);

    // Tonneau de trempe rempli d'eau (x = 2.46, y = 2.52).
    barrelAt(ctx, ...P(2.46, 2.52, 0), true);

    // Petite balustrade basse en bois & poutre de garde côté cour.
    line(ctx, ...P(2.8, 2.9, 0), ...P(2.8, 2.9, 10), OAK_DARK);
    line(ctx, ...P(2.8, 1.85, 9), ...P(2.8, 2.9, 9), OAK_MID);

    // Lanterne près de la porte.
    wallLantern(ctx, ...P(2.9, 0.48, 15), night, '#ff9a38');

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 2. LA BIBLIOTHÈQUE

function buildLibrary(): BuildingSprite {
  const W = 136, ox = 66, oy = 104, H = oy + 56;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    const Hh = 27, Rr = 20;
    const stone = '#e6dcc5';
    const roofCol = '#314c84';

    groundShadow(ctx, P, 0.05, 0.1, 3.0, 3.0);

    // Grande salle de lecture (x = 0.05..2.85, y = 0.55..2.9).
    stoneBase(ctx, ox, oy, P, 0.05, 0.55, 2.85, 2.9, 5, 301);
    wallQuad(ctx, ox, oy, P, 'y', 2.9, 0.05, 2.85, 5, Hh, stone, 'plaster', 302, 3);
    wallQuad(ctx, ox, oy, P, 'x', 2.85, 0.55, 2.9, 5, Hh, stone, 'plaster', 303, 3);
    gableTri(ctx, ox, oy, P, 'x', 2.85, 0.55, 2.9, Hh, Hh + Rr - 2, stone, 'plaster', 304);

    // Contreforts gothiques en pierre sculptée.
    for (const u of [0.1, 2.75]) {
      stoneQuoins(ctx, P, 'y', 2.9, u, u < 1 ? 1 : -1, 5, Hh, '#d5cab0');
    }
    line(ctx, ...P(0.05, 2.9, Hh - 2), ...P(2.85, 2.9, Hh - 2), '#b8ac92');
    line(ctx, ...P(2.85, 0.55, Hh - 2), ...P(2.85, 2.9, Hh - 2), '#988d77');

    // Portail gothique en pierre sculptée (face 'y', porte au centre).
    archedDoor(ctx, P, 'y', 2.9, 1.45, 0.44, 18, night, { frame: '#c9bea3', wood: '#5c3c28', double: true, arch: true, steps: true, glow: '#78e6ff' });
    // Petit fronton triangulaire doré avec blason livre ouvert au-dessus du portail.
    fillPoly(ctx, [P(0.84, 2.92, 18), P(2.06, 2.92, 18), P(1.45, 2.92, 26)], '#d5cab0');
    line(ctx, ...P(0.84, 2.92, 18), ...P(1.45, 2.92, 26), GOLD);
    line(ctx, ...P(2.06, 2.92, 18), ...P(1.45, 2.92, 26), GOLD);
    const [bx, by] = P(1.45, 2.93, 21);
    px(ctx, bx - 4, by - 2, '#2d4b82', 9, 5);
    px(ctx, bx - 3, by - 1, '#faf2dc', 3, 3);
    px(ctx, bx + 1, by - 1, '#ebe0c4', 3, 3);
    px(ctx, bx, by - 1, GOLD_HI, 1, 3);

    // Grandes lancettes gothiques à vitraux turquoise/saphir/or.
    leadedWindow(ctx, P, 'y', 2.9, 0.28, 0.72, 8, 21, night, { gothic: true, frame: '#b8ac92', stained: ['#3f78b2', '#7ce8ff'] });
    leadedWindow(ctx, P, 'y', 2.9, 2.18, 2.62, 8, 21, night, { gothic: true, frame: '#b8ac92', stained: ['#3f78b2', '#ffd86b'] });
    leadedWindow(ctx, P, 'x', 2.85, 1.42, 2.08, 9, 22, night, { gothic: true, frame: '#9e927a', stained: ['#4c6eb5', '#9beeff'] });

    // Rosace vitrail dans le pignon droit.
    const [rx, ry] = P(2.85, 1.72, Hh + 7);
    disc(ctx, rx, ry, 4, '#9e927a');
    disc(ctx, rx, ry, 3, night ? '#7ce8ff' : '#3d74b0');
    px(ctx, rx, ry, night ? '#fff2b0' : GOLD_HI, 1, 1);

    // Sconces arcaniques de part et d'autre de la porte.
    wallLantern(ctx, ...P(0.84, 2.92, 13), night, '#80e8ff');
    wallLantern(ctx, ...P(2.06, 2.92, 13), night, '#80e8ff');

    // Toit bleu nuit à ardoises festonnées et crête dorée.
    const zr = Hh + Rr, ze = Hh - 2;
    roofSlope(ctx, ox, oy, P, 'x', -0.1, 3.05, 0.38, 1.72, ze, zr, roofCol, 'shingles', 310, true, GOLD);
    roofSlope(ctx, ox, oy, P, 'x', -0.1, 3.05, 3.06, 1.72, ze, zr, roofCol, 'shingles', 311, false, GOLD);

    // Haute TOUR-OBSERVATOIRE octogonale/cylindrique ancrée sur l'arrière droit !
    const [tcx, tBaseY] = P(2.22, 0.65, 0);
    const towerZ0 = Hh - 2, towerZ1 = 58;
    const tRad = 12;
    const tTopY = tBaseY - towerZ1;
    const tBotY = tBaseY - towerZ0;
    // Anneau de base en pierre sombre pour ancrer la tour sur la toiture.
    ellipse(ctx, tcx, tBotY, tRad + 1, 4, '#9c927d');
    fillPolyFn(ctx, [
      [tcx - tRad, tBotY], [tcx + tRad, tBotY], [tcx + tRad, tTopY], [tcx - tRad, tTopY],
    ], (sx, sy) => {
      const nx = (sx - tcx) / tRad;
      const row = Math.floor((tBotY - sy) / 5);
      const col = Math.floor((nx + 1) * 3 + (row % 2) * 0.5);
      let colPx = tone('#e2d7be', -nx * 0.22 - 0.05);
      if ((tBotY - sy) % 5 === 0) colPx = tone(colPx, -0.22);
      else if (h01(col, row, 320) < 0.22) colPx = tone(colPx, -0.1);
      return colPx;
    });
    // Mâchicoulis / corbeaux sculptés sous la flèche.
    ellipse(ctx, tcx, tTopY + 2, tRad + 1, 4, '#a69a82');
    for (let dx = -tRad + 2; dx <= tRad - 2; dx += 4) px(ctx, tcx + dx, tTopY + 3, '#7a705d', 2, 2);
    ellipse(ctx, tcx, tTopY, tRad + 2, 4, '#eee4cc');
    // Grande fenêtre arcanique de la tour.
    px(ctx, tcx - 3, tTopY + 7, '#8f836c', 6, 12);
    px(ctx, tcx - 2, tTopY + 6, '#8f836c', 4, 1);
    px(ctx, tcx - 2, tTopY + 8, night ? '#7ce8ff' : '#3668a6', 4, 10);
    px(ctx, tcx - 1, tTopY + 7, night ? '#fff0a6' : '#80c4e8', 2, 2);
    px(ctx, tcx, tTopY + 8, '#8f836c', 1, 10);

    // Haute flèche conique de mage bleu nuit bordée d'or !
    conicalRoof(ctx, tcx, tTopY - 1, tRad + 4, 5, 34, '#294078', 330, true);
    // Astrolabe / étoile dorée au sommet de la tour !
    const tipY = tTopY - 35;
    px(ctx, tcx, tipY - 9, GOLD, 1, 10);
    px(ctx, tcx - 3, tipY - 6, GOLD_HI, 7, 1);
    px(ctx, tcx - 2, tipY - 8, GOLD_HI, 1, 5);
    px(ctx, tcx + 2, tipY - 8, GOLD_HI, 1, 5);
    px(ctx, tcx, tipY - 10, night ? '#b8f7ff' : GOLD_HI, 1, 2);
    px(ctx, tcx - 1, tipY - 9, night ? '#7ce8ff' : GOLD, 3, 1);

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 3. LA MAIRIE (BEFFROI)

function buildTownhall(): BuildingSprite {
  const W = 136, ox = 68, oy = 104, H = oy + 56;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    const H1 = 14, Hh = 28, Rr = 18;
    const stone = '#ddd2ba';
    const plaster = '#f2e8d0';
    const roofCol = '#8f3036';

    groundShadow(ctx, P, 0.0, 0.0, 3.05, 3.05);

    // Rez-de-chaussée en pierre de taille (x = 0.1..2.9, y = 0.1..2.9).
    wallQuad(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.9, 0, H1, stone, 'stone', 401, 2);
    wallQuad(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 0, H1, stone, 'stone', 402, 2);

    // Étage noble légèrement en encorbellement (jetté de +0.08 tuile).
    const j = 0.08;
    wallQuad(ctx, ox, oy, P, 'y', 2.9 + j, 0.1 - j, 2.9 + j, H1, Hh, plaster, 'plaster', 403, 3);
    wallQuad(ctx, ox, oy, P, 'x', 2.9 + j, 0.1 - j, 2.9 + j, H1, Hh, plaster, 'plaster', 404, 3);
    gableTri(ctx, ox, oy, P, 'x', 2.9 + j, 0.1 - j, 2.9 + j, Hh, Hh + Rr - 3, plaster, 'plaster', 405, OAK_DARK);

    // Corbeaux en bois sous l'encorbellement.
    for (let u = 0.3; u <= 2.7; u += 0.6) {
      px(ctx, ...P(u, 2.94, H1 - 1), OAK_DARK, 2, 2);
      px(ctx, ...P(2.94, u, H1 - 1), '#351f12', 2, 2);
    }
    halfTimber(ctx, P, 'y', 2.9 + j, 0.1 - j, 2.9 + j, H1, Hh, OAK_MID, 'cross');
    halfTimber(ctx, P, 'x', 2.9 + j, 0.1 - j, 2.9 + j, H1, Hh, OAK_MID, 'braced');

    // Grand portail double de la mairie (face 'x', avec marches et bannières).
    archedDoor(ctx, P, 'x', 2.9, 1.5, 0.46, 17, night, { frame: '#c4b698', wood: '#6e3a22', double: true, arch: true, steps: true, glow: '#ffe082' });

    // Bannières royales bleu & cramoisi flanquant l'entrée !
    bannerAt(ctx, ...P(2.98, 0.62, 21), '#2f5c9a', GOLD_HI);
    bannerAt(ctx, ...P(2.98, 2.38, 21), '#9c2d35', GOLD_HI);

    // Grandes fenêtres du conseil.
    leadedWindow(ctx, P, 'y', 2.9 + j, 0.32, 0.78, 16, 25, night, { gothic: true, frame: OAK_DARK, shutters: '#8f3036' });
    leadedWindow(ctx, P, 'y', 2.9 + j, 1.25, 1.75, 16, 25, night, { gothic: true, frame: OAK_DARK });
    leadedWindow(ctx, P, 'y', 2.9 + j, 2.22, 2.68, 16, 25, night, { gothic: true, frame: OAK_DARK, shutters: '#8f3036' });
    // Fenêtres basses + écusson héraldique.
    leadedWindow(ctx, P, 'y', 2.9, 0.4, 0.85, 4, 11, night, { frame: '#9e927a' });
    leadedWindow(ctx, P, 'y', 2.9, 2.15, 2.6, 4, 11, night, { frame: '#9e927a' });
    const [shx, shy] = P(1.5, 2.92, 9);
    px(ctx, shx - 3, shy - 4, GOLD, 7, 6);
    px(ctx, shx - 2, shy - 3, '#2f5c9a', 5, 4);
    px(ctx, shx - 2, shy + 2, GOLD, 5, 1);
    px(ctx, shx - 1, shy + 3, GOLD, 3, 1);
    px(ctx, shx, shy - 2, GOLD_HI, 1, 3);

    // Fenêtres hautes face 'x'.
    leadedWindow(ctx, P, 'x', 2.9 + j, 0.3, 0.72, 16, 24, night, { frame: OAK_DARK });
    leadedWindow(ctx, P, 'x', 2.9 + j, 2.28, 2.7, 16, 24, night, { frame: OAK_DARK });

    // Lanternes de façade.
    wallLantern(ctx, ...P(2.98, 0.9, 13), night);
    wallLantern(ctx, ...P(2.98, 2.1, 13), night);

    // Grand toit bordeaux / cramoisi.
    const zr = Hh + Rr, ze = Hh - 2;
    roofSlope(ctx, ox, oy, P, 'x', -0.15, 3.15, -0.15, 1.5, ze, zr, roofCol, 'shingles', 410, true, GOLD);
    roofSlope(ctx, ox, oy, P, 'x', -0.15, 3.15, 3.15, 1.5, ze, zr, roofCol, 'shingles', 411, false, GOLD);

    // BEFFROI / TOUR DE L'HORLOGE centrale surgissant du toit !
    const t0 = 0.92, t1 = 2.08, tz0 = zr - 5, tz1 = zr + 25;
    wallQuad(ctx, ox, oy, P, 'y', t1, t0, t1, tz0, tz1, stone, 'stone', 420, 2);
    wallQuad(ctx, ox, oy, P, 'x', t1, t0, t1, tz0, tz1, stone, 'stone', 421, 2);
    // Chaîne d'angle centrale bien marquée pour séparer visuellement les deux faces.
    line(ctx, ...P(t1, t1, tz0), ...P(t1, t1, tz1), '#8c816d');
    line(ctx, ...P(t0, t1, tz1 - 1), ...P(t1, t1, tz1 - 1), GOLD);
    line(ctx, ...P(t1, t0, tz1 - 1), ...P(t1, t1, tz1 - 1), tone(GOLD, -0.2));

    // Face principale (x, côté entrée) : grande horloge dorée cerclée de bronze !
    const [clkX, clkY] = P(t1, 1.5, tz1 - 10);
    disc(ctx, clkX, clkY, 5, '#594228');
    disc(ctx, clkX, clkY, 4, GOLD);
    disc(ctx, clkX, clkY, 3, night ? '#fff0a8' : '#faf2dc');
    px(ctx, clkX, clkY - 2, '#2b1d16', 1, 3);
    px(ctx, clkX, clkY, '#2b1d16', 2, 1);
    px(ctx, clkX, clkY, '#a33030', 1, 1);

    // Face latérale (y, côté place) : arche gothique du clocher avec cloche en bronze !
    fillPoly(ctx, [P(1.24, t1, tz1 - 16), P(1.76, t1, tz1 - 16), P(1.76, t1, tz1 - 8), P(1.5, t1, tz1 - 5), P(1.24, t1, tz1 - 8)], '#4d3a2c');
    fillPoly(ctx, [P(1.3, t1, tz1 - 15), P(1.7, t1, tz1 - 15), P(1.7, t1, tz1 - 9), P(1.5, t1, tz1 - 6), P(1.3, t1, tz1 - 9)], night ? '#6e4c2a' : '#2b201c');
    const [bellX, bellY] = P(1.5, t1, tz1 - 11);
    px(ctx, bellX - 2, bellY - 2, GOLD, 4, 4);
    px(ctx, bellX - 3, bellY + 1, GOLD, 6, 2);
    px(ctx, bellX - 1, bellY - 1, GOLD_HI, 2, 2);
    px(ctx, bellX, bellY + 3, '#594228', 1, 1);

    // Flèche pyramidale cramoisie du beffroi.
    const apex = P(1.5, 1.5, tz1 + 21);
    fillPoly(ctx, [P(t0 - 0.14, t0 - 0.14, tz1 - 1), P(t1 + 0.14, t0 - 0.14, tz1 - 1), apex], tone(roofCol, -0.34));
    fillPoly(ctx, [P(t0 - 0.14, t1 + 0.14, tz1 - 1), P(t1 + 0.14, t1 + 0.14, tz1 - 1), apex], roofCol);
    fillPoly(ctx, [P(t1 + 0.14, t0 - 0.14, tz1 - 1), P(t1 + 0.14, t1 + 0.14, tz1 - 1), apex], tone(roofCol, -0.24));
    line(ctx, ...P(t1 + 0.14, t1 + 0.14, tz1 - 1), ...apex, GOLD);
    line(ctx, ...P(t0 - 0.14, t1 + 0.14, tz1 - 1), ...P(t1 + 0.14, t1 + 0.14, tz1 - 1), GOLD);

    // Mât doré et grand fanion héraldique au sommet du beffroi !
    const [fx, fy] = apex;
    px(ctx, fx, fy - 14, GOLD_HI, 1, 14);
    px(ctx, fx - 1, fy - 2, GOLD, 3, 2);
    px(ctx, fx + 1, fy - 13, '#2f5c9a', 10, 2);
    px(ctx, fx + 1, fy - 11, GOLD_HI, 11, 2);
    px(ctx, fx + 1, fy - 9, '#9c2d35', 8, 2);
    px(ctx, fx + 9, fy - 12, '#2f5c9a', 3, 1);

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 4. L'ENTREPÔT (HALLE / GRENIER)

function buildWarehouse(): BuildingSprite {
  const W = 136, ox = 64, oy = 84, H = oy + 56;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    const H1 = 11, Hh = 24;
    const timber = '#9c6b3d';
    const roofCol = '#6e4e35';

    groundShadow(ctx, P, 0.0, 0.0, 3.1, 3.05);

    // Corps massif : rez-de-chaussée pierre + grenier planches de chêne (x = 0.05..2.85, y = 0.05..2.55).
    wallQuad(ctx, ox, oy, P, 'y', 2.55, 0.05, 2.85, 0, H1, '#8c8376', 'stone', 501, 1);
    wallQuad(ctx, ox, oy, P, 'x', 2.85, 0.05, 2.55, 0, H1, '#8c8376', 'stone', 502, 1);
    wallQuad(ctx, ox, oy, P, 'y', 2.55, 0.05, 2.85, H1, Hh, timber, 'planks', 503, 3);
    wallQuad(ctx, ox, oy, P, 'x', 2.85, 0.05, 2.55, H1, Hh, timber, 'planks', 504, 3);

    halfTimber(ctx, P, 'y', 2.55, 0.05, 2.85, H1, Hh, OAK_DARK, 'cross');
    halfTimber(ctx, P, 'x', 2.85, 0.05, 2.55, H1, Hh, OAK_DARK, 'simple');

    // Pignon à double pente (toit brisé de grange médiévale) sur la face 'x'.
    const zKnee = Hh + 12, zPeak = Hh + 21;
    fillPoly(ctx, [
      P(2.85, 0.05, Hh), P(2.85, 2.55, Hh),
      P(2.85, 2.1, zKnee), P(2.85, 1.3, zPeak), P(2.85, 0.5, zKnee),
    ], tone(timber, -0.22));
    for (let z = Hh + 3; z < zPeak - 2; z += 4) {
      const f = z < zKnee ? (z - Hh) / (zKnee - Hh) : 1;
      const ya = z < zKnee ? 0.05 + f * 0.45 : 0.5 + ((z - zKnee) / (zPeak - zKnee)) * 0.8;
      const yb = z < zKnee ? 2.55 - f * 0.45 : 2.1 - ((z - zKnee) / (zPeak - zKnee)) * 0.8;
      line(ctx, ...P(2.85, ya, z), ...P(2.85, yb, z), tone(timber, -0.38));
    }

    // Grandes portes doubles de grange avec renforts en X et ferrures (face 'x').
    const yMid = 1.3;
    archedDoor(ctx, P, 'x', 2.85, yMid, 0.62, 16, night, { frame: OAK_DARK, wood: '#724626', double: true, arch: false });
    line(ctx, ...P(2.85, yMid - 0.58, 1), ...P(2.85, yMid - 0.04, 15), OAK_DARK);
    line(ctx, ...P(2.85, yMid + 0.04, 1), ...P(2.85, yMid + 0.58, 15), OAK_DARK);

    // Trappe de grenier ouverte/éclairée juste sous la poulie !
    fillPoly(ctx, [P(2.85, 0.92, 21), P(2.85, 1.68, 21), P(2.85, 1.68, 31), P(2.85, 0.92, 31)], OAK_DARK);
    fillPoly(ctx, [P(2.85, 1.0, 22), P(2.85, 1.6, 22), P(2.85, 1.6, 30), P(2.85, 1.0, 30)], night ? '#f7c152' : '#3a271a');
    if (night) px(ctx, ...P(2.85, 1.3, 25), '#fff0a8', 3, 2);

    // Petites fenêtres de surveillance face gauche.
    leadedWindow(ctx, P, 'y', 2.55, 0.45, 0.95, 15, 22, night, { frame: OAK_DARK });
    leadedWindow(ctx, P, 'y', 2.55, 1.85, 2.35, 15, 22, night, { frame: OAK_DARK });

    // Caisses cerclées et tonneaux soigneusement empilés SOUS le petit auvent de quai !
    box3(ctx, P, 0.25, 2.6, 0.82, 3.02, 0, 7, '#b57f45');
    line(ctx, ...P(0.25, 3.02, 1), ...P(0.82, 3.02, 6), OAK_DARK);
    box3(ctx, P, 0.88, 2.6, 1.4, 3.02, 0, 6, '#a16e3a');
    line(ctx, ...P(0.88, 3.02, 1), ...P(1.4, 3.02, 5), OAK_DARK);
    barrelAt(ctx, ...P(1.85, 2.86, 0), false);
    barrelAt(ctx, ...P(2.35, 2.86, 0), false);
    // Petit auvent en bois dessiné AU-DESSUS des marchandises (aucun chevauchement !).
    line(ctx, ...P(0.18, 3.02, 0), ...P(0.18, 3.02, 10), OAK_DARK);
    line(ctx, ...P(2.58, 3.02, 0), ...P(2.58, 3.02, 10), OAK_DARK);
    roofSlope(ctx, ox, oy, P, 'x', 0.12, 2.65, 3.08, 2.55, 10, 14, '#7d5b3e', 'shingles', 506, false);

    // Toit brisé de grange médiévale (4 pans : pente raide puis douce !).
    roofSlope(ctx, ox, oy, P, 'x', -0.08, 3.02, -0.08, 0.5, Hh - 1, zKnee, roofCol, 'shingles', 510, true);
    roofSlope(ctx, ox, oy, P, 'x', -0.08, 3.02, 0.5, 1.3, zKnee, zPeak, roofCol, 'shingles', 511, true);
    roofSlope(ctx, ox, oy, P, 'x', -0.08, 3.02, 2.1, 1.3, zKnee, zPeak, roofCol, 'shingles', 512, false, '#a8845c');
    roofSlope(ctx, ox, oy, P, 'x', -0.08, 3.02, 2.68, 2.1, Hh - 1, zKnee, tone(roofCol, -0.08), 'shingles', 513, false);

    // POTENCE / POULIE DE LEVAGE saillant du pignon avec caisse suspendue !
    const [b0x, b0y] = P(2.85, 1.3, zPeak - 4);
    const [b1x, b1y] = P(3.48, 1.3, zPeak - 4);
    line(ctx, b0x, b0y, b1x, b1y, OAK_DARK);
    line(ctx, b0x, b0y - 1, b1x, b1y - 1, OAK_LIGHT);
    line(ctx, ...P(2.85, 1.3, zPeak - 10), ...P(3.22, 1.3, zPeak - 4), OAK_DARK);
    disc(ctx, b1x, b1y + 2, 2, IRON);
    px(ctx, b1x, b1y + 2, GOLD, 1, 1);
    line(ctx, b1x, b1y + 4, b1x, b1y + 13, '#d7c39a');
    px(ctx, b1x - 4, b1y + 13, '#b88246', 9, 7);
    px(ctx, b1x + 1, b1y + 13, '#8a5c2e', 4, 7);
    px(ctx, b1x - 4, b1y + 13, OAK_DARK, 9, 1);
    px(ctx, b1x - 4, b1y + 19, OAK_DARK, 9, 1);
    line(ctx, b1x - 4, b1y + 13, b1x + 4, b1y + 19, OAK_DARK);

    wallLantern(ctx, ...P(2.92, 0.52, 15), night);

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 5. L'ESPACE DE TRAVAIL (SALLE DE GUILDE)

function buildWorkspace(): BuildingSprite {
  const W = 136, ox = 66, oy = 92, H = oy + 56;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    const Hh = 26, Rr = 19;
    const wallCol = '#f0e4ca';
    const roofCol = '#c87b28';

    groundShadow(ctx, P, 0.05, 0.05, 3.05, 3.05);

    stoneBase(ctx, ox, oy, P, 0.1, 0.1, 2.85, 2.85, 5, 601);
    wallQuad(ctx, ox, oy, P, 'y', 2.85, 0.1, 2.85, 5, Hh, wallCol, 'plaster', 602, 3);
    wallQuad(ctx, ox, oy, P, 'x', 2.85, 0.1, 2.85, 5, Hh, wallCol, 'plaster', 603, 3);
    gableTri(ctx, ox, oy, P, 'x', 2.85, 0.1, 2.85, Hh, Hh + Rr - 2, wallCol, 'plaster', 604, OAK_MID);

    halfTimber(ctx, P, 'y', 2.85, 0.1, 2.85, 5, Hh, OAK_MID, 'braced');
    halfTimber(ctx, P, 'x', 2.85, 0.1, 2.85, 5, Hh, OAK_MID, 'braced');

    // Grand TABLEAU DES QUÊTES DE GUILDE couvert sur la façade avant gauche (y = 2.85) !
    const [q0x, q0y] = P(0.38, 2.95, 3);
    const [q1x, q1y] = P(2.05, 2.95, 3);
    line(ctx, q0x, q0y, q0x, q0y - 17, OAK_DARK);
    line(ctx, q1x, q1y, q1x, q1y - 17, OAK_DARK);
    fillPoly(ctx, [P(0.38, 2.95, 6), P(2.05, 2.95, 6), P(2.05, 2.95, 19), P(0.38, 2.95, 19)], '#6b4226');
    fillPoly(ctx, [P(0.46, 2.95, 7), P(1.97, 2.95, 7), P(1.97, 2.95, 18), P(0.46, 2.95, 18)], '#b88c52');
    const seals = ['#e0a530', '#3f84c4', '#4f9c4a'];
    for (let k = 0; k < 3; k++) {
      const u = 0.56 + k * 0.47;
      fillPoly(ctx, [P(u, 2.96, 9), P(u + 0.34, 2.96, 9), P(u + 0.34, 2.96, 17), P(u, 2.96, 17)], '#faf1da');
      px(ctx, ...P(u + 0.17, 2.96, 16), seals[k], 2, 2);
      line(ctx, ...P(u + 0.06, 2.96, 12), ...P(u + 0.27, 2.96, 12), '#8a7a64');
    }
    roofSlope(ctx, ox, oy, P, 'x', 0.3, 2.15, 3.12, 2.82, 18, 22, roofCol, 'shingles', 605, false);
    wallLantern(ctx, ...P(2.18, 2.94, 15), night);
    leadedWindow(ctx, P, 'y', 2.85, 2.28, 2.68, 9, 19, night, { frame: OAK_DARK });

    // Entrée face 'x' avec porche accueillant et fenêtres.
    archedDoor(ctx, P, 'x', 2.85, 1.48, 0.38, 16, night, { frame: OAK_DARK, wood: '#7b4c28', arch: true, steps: true });
    leadedWindow(ctx, P, 'x', 2.85, 0.32, 0.8, 10, 19, night, { frame: OAK_DARK, shutters: '#36686e' });
    leadedWindow(ctx, P, 'x', 2.85, 2.15, 2.62, 10, 19, night, { frame: OAK_DARK, shutters: '#36686e' });
    woodPorchX(ctx, P, 1.48, 2.85, 17, roofCol, night);

    // Toit cuivré/ocre doré à tuiles festonnées.
    const zr = Hh + Rr, ze = Hh - 2;
    roofSlope(ctx, ox, oy, P, 'x', -0.1, 3.05, -0.1, 1.48, ze, zr, roofCol, 'shingles', 610, true, GOLD_HI);
    roofSlope(ctx, ox, oy, P, 'x', -0.1, 3.05, 3.05, 1.48, ze, zr, roofCol, 'shingles', 611, false, GOLD_HI);

    // LANTERNEAU / VERRIÈRE DE GUILDE au sommet du toit.
    const c0 = 1.0, c1 = 2.0, cz0 = zr - 3, cz1 = zr + 10;
    box3(ctx, P, c0, c0, c1, c1, cz0, cz1, OAK_MID);
    const cupGlass = night ? '#ffe17a' : '#80b8d8';
    fillPoly(ctx, [P(c0 + 0.12, c1, cz0 + 2), P(c1 - 0.12, c1, cz0 + 2), P(c1 - 0.12, c1, cz1 - 1), P(c0 + 0.12, c1, cz1 - 1)], cupGlass);
    fillPoly(ctx, [P(c1, c0 + 0.12, cz0 + 2), P(c1, c1 - 0.12, cz0 + 2), P(c1, c1 - 0.12, cz1 - 1), P(c1, c0 + 0.12, cz1 - 1)], tone(cupGlass, night ? 0 : -0.18));
    line(ctx, ...P(1.5, c1, cz0 + 2), ...P(1.5, c1, cz1 - 1), OAK_DARK);
    line(ctx, ...P(c1, 1.5, cz0 + 2), ...P(c1, 1.5, cz1 - 1), OAK_DARK);
    const capApex = P(1.5, 1.5, cz1 + 10);
    fillPoly(ctx, [P(c0 - 0.12, c0 - 0.12, cz1), P(c1 + 0.12, c0 - 0.12, cz1), capApex], tone(roofCol, -0.3));
    fillPoly(ctx, [P(c0 - 0.12, c1 + 0.12, cz1), P(c1 + 0.12, c1 + 0.12, cz1), capApex], roofCol);
    fillPoly(ctx, [P(c1 + 0.12, c0 - 0.12, cz1), P(c1 + 0.12, c1 + 0.12, cz1), capApex], tone(roofCol, -0.22));
    px(ctx, capApex[0], capApex[1] - 6, GOLD_HI, 1, 6);
    px(ctx, capApex[0] + 1, capApex[1] - 5, '#36686e', 5, 2);
    px(ctx, capApex[0] + 1, capApex[1] - 4, GOLD_HI, 3, 1);

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 6. MAISON DU JOUEUR (MANOIR-COTTAGE DU HÉROS)

function buildHome(): BuildingSprite {
  const W = 134, ox = 66, oy = 86, H = oy + 56;
  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    const Hh = 26, Rr = 21;
    const wallCol = '#f7efe0';
    const roofCol = '#2a847b';

    groundShadow(ctx, P, 0.0, 0.05, 3.05, 3.15);

    stoneBase(ctx, ox, oy, P, 0.1, 0.1, 2.9, 2.82, 5, 701);
    wallQuad(ctx, ox, oy, P, 'y', 2.82, 0.1, 2.9, 5, Hh, wallCol, 'plaster', 702, 3);
    wallQuad(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.82, 5, Hh, wallCol, 'plaster', 703, 3);
    gableTri(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.82, Hh, Hh + Rr - 2, wallCol, 'plaster', 704, OAK_MID);

    halfTimber(ctx, P, 'y', 2.82, 0.1, 2.9, 5, Hh, '#6d4426', 'braced');
    halfTimber(ctx, P, 'x', 2.9, 0.1, 2.82, 5, Hh, '#6d4426', 'braced');
    stoneQuoins(ctx, P, 'y', 2.82, 0.1, 1, 5, Hh, '#d9cdb2');

    climbingIvy(ctx, P, 'y', 2.82, 0.18, 4, 23, 71);

    archedDoor(ctx, P, 'y', 2.82, 1.48, 0.36, 16, night, { frame: OAK_DARK, wood: '#8a522b', arch: true, steps: true, glow: '#ffe082' });

    leadedWindow(ctx, P, 'y', 2.82, 0.36, 0.78, 10, 19, night, { shutters: '#2a847b', frame: OAK_DARK });
    leadedWindow(ctx, P, 'y', 2.82, 2.18, 2.6, 10, 19, night, { shutters: '#2a847b', frame: OAK_DARK });
    flowerBox(ctx, P, 'y', 2.82, 0.32, 0.82, 9, 7);
    flowerBox(ctx, P, 'y', 2.82, 2.14, 2.64, 9, 13);

    leadedWindow(ctx, P, 'x', 2.9, 0.55, 1.05, 10, 19, night, { shutters: '#2a847b', frame: OAK_DARK });
    leadedWindow(ctx, P, 'x', 2.9, 1.85, 2.35, 10, 19, night, { shutters: '#2a847b', frame: OAK_DARK });
    flowerBox(ctx, P, 'x', 2.9, 0.52, 1.08, 9, 21);
    flowerBox(ctx, P, 'x', 2.9, 1.82, 2.38, 9, 29);

    // Rosace centrée proprement dans le pignon droit.
    const [rx, ry] = P(2.9, 1.46, Hh + 5);
    disc(ctx, rx, ry, 4, OAK_DARK);
    disc(ctx, rx, ry, 3, night ? '#ffe17a' : '#7ec2c9');
    px(ctx, rx, ry, night ? '#fff6c8' : '#e0f4f7', 1, 1);

    // Porche couvert chaleureux avec écusson cœur et lanterne dorée.
    woodPorchY(ctx, P, 1.48, 2.82, 17, roofCol, night);
    const [hx, hy] = P(1.48, 3.28, 22);
    px(ctx, hx - 2, hy - 1, '#d94854', 2, 2);
    px(ctx, hx + 1, hy - 1, '#d94854', 2, 2);
    px(ctx, hx - 1, hy, '#d94854', 3, 2);
    px(ctx, hx, hy + 2, '#d94854', 1, 1);

    // Toit émeraude-sarcelle à ardoises festonnées + cheminée élégante + lucarne !
    const zr = Hh + Rr, ze = Hh - 2;
    roofSlope(ctx, ox, oy, P, 'x', -0.12, 3.12, -0.1, 1.46, ze, zr, roofCol, 'shingles', 720, true, GOLD);
    stoneChimney(ctx, P, 2.22, 0.68, 0.42, Hh + 8, zr + 10, '#a37b66', false);
    // Petit mitron en terre cuite sur la cheminée.
    const [potX, potY] = P(2.43, 0.89, zr + 11);
    px(ctx, potX - 1, potY - 2, '#b85c3a', 3, 3);
    px(ctx, potX - 1, potY - 3, '#d4744c', 3, 1);
    roofSlope(ctx, ox, oy, P, 'x', -0.12, 3.12, 3.04, 1.46, ze, zr, roofCol, 'shingles', 721, false, GOLD);
    dormerX(ctx, P, 1.48, 2.48, Hh + 3, wallCol, roofCol, night);

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

// ------------------------------------------------------------------ 7. MAISONS DES AGENTS (8 VARIATIONS UNIQUES)

interface HouseArchetype {
  name: string;
  wallCol: string;
  wallTex: WallTex;
  roofCol: string;
  roofTex: RoofTex;
  shutterCol?: string;
  timber?: 'simple' | 'braced' | 'cross';
  jetted?: boolean;
  dormer?: boolean;
  turret?: boolean;
  breadOven?: boolean;
  ivy?: boolean;
  firewood?: boolean;
  flowerBoxes?: boolean;
  porch?: boolean;
  chimneySide?: 'left' | 'right';
  chimneyCol?: string;
  ridgeAlongY?: boolean;
}

const ARCHETYPES: HouseArchetype[] = [
  // 0 : Chaumière dorée à colombages et jardinières
  {
    name: 'thatch',
    wallCol: '#efe2c4',
    wallTex: 'plaster',
    roofCol: '#cfa24e',
    roofTex: 'thatch',
    shutterCol: '#5c8a3e',
    timber: 'braced',
    flowerBoxes: true,
    firewood: true,
    chimneySide: 'right',
    chimneyCol: '#988c7d',
  },
  // 1 : Maison médiévale à encorbellement et toit d'ardoise bleue
  {
    name: 'jetted',
    wallCol: '#e9dec6',
    wallTex: 'plaster',
    roofCol: '#3f6294',
    roofTex: 'slate',
    shutterCol: '#a63c36',
    timber: 'cross',
    jetted: true,
    chimneySide: 'left',
    chimneyCol: '#887f75',
  },
  // 2 : Cottage de l'herboriste (toit mousse, lucarne, lierre grimpant)
  {
    name: 'herbalist',
    wallCol: '#e2d6bc',
    wallTex: 'plaster',
    roofCol: '#4c7c3e',
    roofTex: 'shingles',
    shutterCol: '#8a5a32',
    timber: 'simple',
    dormer: true,
    ivy: true,
    flowerBoxes: true,
    chimneySide: 'right',
    chimneyCol: '#8d8376',
  },
  // 3 : Maison-tourelle d'alchimiste (toit prune, tourelle pointue)
  {
    name: 'apothecary',
    wallCol: '#dfd4c4',
    wallTex: 'stone',
    roofCol: '#6e3f78',
    roofTex: 'shingles',
    shutterCol: '#475c82',
    turret: true,
    porch: true,
    chimneySide: 'left',
    chimneyCol: '#7b7375',
  },
  // 4 : Maison du boulanger (terre cuite, four à pain latéral en pierre)
  {
    name: 'baker',
    wallCol: '#edd7b4',
    wallTex: 'plaster',
    roofCol: '#c05931',
    roofTex: 'shingles',
    shutterCol: '#3b6d70',
    timber: 'braced',
    breadOven: true,
    flowerBoxes: true,
    chimneySide: 'right',
    chimneyCol: '#a4644c',
  },
  // 5 : Chalet forestier en bois sombre et ardoise sarcelle
  {
    name: 'woodsman',
    wallCol: '#b68352',
    wallTex: 'planks',
    roofCol: '#3d696e',
    roofTex: 'slate',
    firewood: true,
    porch: true,
    ivy: true,
    chimneySide: 'left',
    chimneyCol: '#847b70',
  },
  // 6 : Maison bourgeoise à colombages cramoisie
  {
    name: 'burgher',
    wallCol: '#f0e5cd',
    wallTex: 'plaster',
    roofCol: '#a13c38',
    roofTex: 'shingles',
    shutterCol: '#4a6b48',
    timber: 'cross',
    dormer: true,
    flowerBoxes: true,
    chimneySide: 'right',
    chimneyCol: '#9a6b58',
  },
  // 7 : Maison de pierre grise du gardien (maçonnerie + ardoise cobalt, pignon orienté)
  {
    name: 'stonekeeper',
    wallCol: '#b2aa9c',
    wallTex: 'stone',
    roofCol: '#3b5882',
    roofTex: 'slate',
    shutterCol: '#7a4a2a',
    ivy: true,
    porch: true,
    chimneySide: 'left',
    chimneyCol: '#7f776c',
    ridgeAlongY: true,
  },
];

function buildAgentHouse(variant: number, door: Face): BuildingSprite {
  const arch = ARCHETYPES[variant % ARCHETYPES.length];
  const W = 132, ox = 66, oy = arch.turret ? 96 : 82, H = oy + 54;
  const seed = hash(`house:${variant}:${door}`);

  const make = (night: boolean) => {
    const [c, ctx] = canvas(W, H);
    const P = makeProj(ox, oy);
    const Hh = arch.jetted ? 28 : arch.ridgeAlongY ? 27 : 25;
    const Rr = arch.roofTex === 'thatch' ? 23 : 20;

    groundShadow(ctx, P, 0.05, 0.05, 3.05, 3.05);

    if (arch.jetted) {
      wallQuad(ctx, ox, oy, P, 'y', 2.8, 0.2, 2.8, 0, 12, '#9c9384', 'stone', seed + 1, 2);
      wallQuad(ctx, ox, oy, P, 'x', 2.8, 0.2, 2.8, 0, 12, '#9c9384', 'stone', seed + 2, 2);
      wallQuad(ctx, ox, oy, P, 'y', 2.94, 0.08, 2.94, 12, Hh, arch.wallCol, arch.wallTex, seed + 3, 3);
      wallQuad(ctx, ox, oy, P, 'x', 2.94, 0.08, 2.94, 12, Hh, arch.wallCol, arch.wallTex, seed + 4, 3);
      for (let u = 0.3; u <= 2.7; u += 0.6) {
        px(ctx, ...P(u, 2.9, 11), OAK_DARK, 2, 2);
        px(ctx, ...P(2.9, u, 11), '#351f12', 2, 2);
      }
      if (arch.timber) {
        halfTimber(ctx, P, 'y', 2.94, 0.08, 2.94, 12, Hh, OAK_MID, arch.timber);
        halfTimber(ctx, P, 'x', 2.94, 0.08, 2.94, 12, Hh, OAK_MID, arch.timber);
      }
    } else {
      stoneBase(ctx, ox, oy, P, 0.1, 0.1, 2.9, 2.9, 5, seed + 1);
      wallQuad(ctx, ox, oy, P, 'y', 2.9, 0.1, 2.9, 5, Hh, arch.wallCol, arch.wallTex, seed + 2, 3);
      wallQuad(ctx, ox, oy, P, 'x', 2.9, 0.1, 2.9, 5, Hh, arch.wallCol, arch.wallTex, seed + 3, 3);
      if (arch.timber) {
        halfTimber(ctx, P, 'y', 2.9, 0.1, 2.9, 5, Hh, OAK_MID, arch.timber);
        halfTimber(ctx, P, 'x', 2.9, 0.1, 2.9, 5, Hh, OAK_MID, arch.timber);
      } else if (arch.wallTex === 'stone') {
        stoneQuoins(ctx, P, 'y', 2.9, 0.1, 1, 5, Hh, '#ccc3b2');
        stoneQuoins(ctx, P, 'x', 2.9, 2.9, -1, 5, Hh, '#b8af9e');
      }
    }

    const wallPos = arch.jetted ? 2.94 : 2.9;
    if (arch.ridgeAlongY) {
      gableTri(ctx, ox, oy, P, 'y', wallPos, 0.1, 2.9, Hh, Hh + Rr - 2, arch.wallCol, arch.wallTex, seed + 5, arch.timber ? OAK_MID : undefined);
      const [rx, ry] = P(1.5, wallPos, Hh + 6);
      disc(ctx, rx, ry, 3, OAK_DARK);
      disc(ctx, rx, ry, 2, night ? '#ffd86e' : '#6e9dc4');
    } else {
      gableTri(ctx, ox, oy, P, 'x', wallPos, 0.1, 2.9, Hh, Hh + Rr - 2, arch.wallCol, arch.wallTex, seed + 5, arch.timber ? OAK_MID : undefined);
      if (variant % 3 === 1) {
        const [rx, ry] = P(wallPos, 1.5, Hh + 6);
        disc(ctx, rx, ry, 3, OAK_DARK);
        disc(ctx, rx, ry, 2, night ? '#ffd86e' : '#6e9dc4');
      }
    }

    const doorPos = arch.jetted ? 2.8 : 2.9;
    const winZ0 = arch.jetted ? 15 : 9;
    const winZ1 = arch.jetted ? 23 : 18;
    const other: Face = door === 'y' ? 'x' : 'y';

    archedDoor(ctx, P, door, doorPos, 1.5, 0.36, arch.jetted ? 12 : 16, night, {
      frame: arch.wallTex === 'stone' ? '#8f8778' : OAK_DARK,
      wood: variant % 2 ? '#784828' : '#683d22',
      arch: variant % 3 !== 2,
      steps: variant % 2 === 0,
    });

    if (arch.jetted) {
      leadedWindow(ctx, P, door, wallPos, 0.35, 0.82, winZ0, winZ1, night, { shutters: arch.shutterCol });
      leadedWindow(ctx, P, door, wallPos, 1.25, 1.75, winZ0, winZ1, night);
      leadedWindow(ctx, P, door, wallPos, 2.18, 2.65, winZ0, winZ1, night, { shutters: arch.shutterCol });
      leadedWindow(ctx, P, other, wallPos, 0.55, 1.08, winZ0, winZ1, night, { shutters: arch.shutterCol });
      leadedWindow(ctx, P, other, wallPos, 1.92, 2.45, winZ0, winZ1, night, { shutters: arch.shutterCol });
      leadedWindow(ctx, P, other, doorPos, 1.25, 1.75, 4, 10, night);
    } else {
      leadedWindow(ctx, P, door, wallPos, 0.32, 0.78, winZ0, winZ1, night, { shutters: arch.shutterCol, gothic: arch.turret });
      leadedWindow(ctx, P, door, wallPos, 2.22, 2.68, winZ0, winZ1, night, { shutters: arch.shutterCol, gothic: arch.turret });
      leadedWindow(ctx, P, other, wallPos, 0.55, 1.08, winZ0, winZ1, night, { shutters: arch.shutterCol });
      if (!arch.breadOven) leadedWindow(ctx, P, other, wallPos, 1.9, 2.42, winZ0, winZ1, night, { shutters: arch.shutterCol });
    }

    if (arch.flowerBoxes && !arch.jetted) {
      flowerBox(ctx, P, door, wallPos, 0.28, 0.82, winZ0 - 1, seed + 10);
      flowerBox(ctx, P, door, wallPos, 2.18, 2.72, winZ0 - 1, seed + 20);
    }
    if (arch.ivy) {
      climbingIvy(ctx, P, other, wallPos, 0.25, 3, Hh - 3, seed + 30);
      climbingIvy(ctx, P, door, wallPos, 0.16, 4, Hh - 5, seed + 31);
    }
    if (arch.firewood) {
      firewoodStack(ctx, P, other, wallPos, 1.15, 2.05);
    }
    if (arch.breadOven) {
      // Four à pain arrondi en pierre + conduit de brique + bouche ardente !
      const [ox0, oy0] = P(2.95, 2.25, 0);
      ellipse(ctx, ox0 + 3, oy0 - 2, 7, 4, '#8d8375');
      px(ctx, ox0 - 4, oy0 - 10, '#9e9485', 14, 8);
      ellipse(ctx, ox0 + 3, oy0 - 10, 7, 4, '#b8ae9e');
      disc(ctx, ox0 + 3, oy0 - 11, 6, '#9c9284');
      // Petit conduit de cheminée du four à pain.
      px(ctx, ox0 + 1, oy0 - 21, '#9c5c44', 4, 7);
      px(ctx, ox0 + 3, oy0 - 21, '#7a4432', 2, 7);
      px(ctx, ox0, oy0 - 22, '#b86e50', 6, 1);
      // Bouche chaude du four.
      px(ctx, ox0 + 3, oy0 - 7, '#2e1912', 4, 4);
      px(ctx, ox0 + 4, oy0 - 6, night ? '#ff9c30' : '#db5624', 2, 2);
      if (night) px(ctx, ox0 + 4, oy0 - 6, '#ffe680', 1, 1);
    }

    // Toiture !
    const e = arch.roofTex === 'thatch' ? 0.28 : 0.2;
    const zr = Hh + Rr, ze = Hh - 2;
    const chX = arch.chimneySide === 'left' ? 0.65 : 2.15;
    if (arch.ridgeAlongY) {
      roofSlope(ctx, ox, oy, P, 'y', -e, 3 + e, -e, 1.5, ze, zr, arch.roofCol, arch.roofTex, seed + 40, true);
      if (!arch.turret) stoneChimney(ctx, P, 0.75, 0.75, 0.45, Hh + 8, zr + 10, arch.chimneyCol);
      roofSlope(ctx, ox, oy, P, 'y', -e, 3 + e, 3 + e, 1.5, ze, zr, arch.roofCol, arch.roofTex, seed + 41, false);
    } else {
      roofSlope(ctx, ox, oy, P, 'x', -e, 3 + e, -e, 1.5, ze, zr, arch.roofCol, arch.roofTex, seed + 40, true);
      if (!arch.turret) stoneChimney(ctx, P, chX, 0.75, 0.45, Hh + 8, zr + 10, arch.chimneyCol);
      roofSlope(ctx, ox, oy, P, 'x', -e, 3 + e, 3 + e, 1.5, ze, zr, arch.roofCol, arch.roofTex, seed + 41, false);
      if (arch.roofTex === 'thatch') {
        for (const u of [0.3, 1.5, 2.7]) {
          const [rx, ry] = P(u, 1.5, zr);
          line(ctx, rx - 2, ry - 3, rx + 2, ry + 1, OAK_DARK);
          line(ctx, rx + 2, ry - 3, rx - 2, ry + 1, OAK_MID);
        }
      }
      if (arch.dormer) {
        dormerX(ctx, P, 1.5, 2.52, Hh + 3, arch.wallCol, arch.roofCol, night);
      }
    }

    // Porche ou lanterne dessiné APRÈS la gouttière pour ne jamais être coupé par le toit !
    if (arch.porch) {
      if (door === 'y') woodPorchY(ctx, P, 1.5, wallPos, 16, arch.roofCol, night);
      else woodPorchX(ctx, P, 1.5, wallPos, 15, arch.roofCol, night);
    } else {
      const [lx, ly] = door === 'y' ? P(2.02, wallPos + 0.04, 14) : P(wallPos + 0.04, 2.02, 14);
      wallLantern(ctx, lx, ly, night);
    }

    // Tourelle pointue d'alchimiste ancrée avec corniche de pierre !
    if (arch.turret) {
      const [tcx, tBaseY] = P(2.42, 0.62, 0);
      const tTopY = tBaseY - (zr + 9);
      const tBotY = tBaseY - (Hh - 1);
      const r = 9;
      ellipse(ctx, tcx, tBotY, r + 1, 3, '#9a9082');
      fillPolyFn(ctx, [[tcx - r, tBotY], [tcx + r, tBotY], [tcx + r, tTopY], [tcx - r, tTopY]], (sx, sy) => {
        const nx = (sx - tcx) / r;
        let colPx = tone('#d9cfc0', -nx * 0.24 - 0.04);
        if ((tBotY - sy) % 4 === 0) colPx = tone(colPx, -0.2);
        return colPx;
      });
      ellipse(ctx, tcx, tTopY + 1, r + 1, 3, '#b8ae9e');
      px(ctx, tcx - 2, tTopY + 5, OAK_DARK, 4, 8);
      px(ctx, tcx - 1, tTopY + 6, night ? '#d094ff' : '#5e78a8', 2, 6);
      if (night) px(ctx, tcx - 1, tTopY + 7, '#f5d4ff', 1, 2);
      conicalRoof(ctx, tcx, tTopY, r + 3, 4, 24, arch.roofCol, seed + 55, true);
      px(ctx, tcx, tTopY - 26, GOLD_HI, 1, 3);
    }

    outline(c, OUTLINE);
    return c;
  };
  return { img: make(false), night: make(true), ax: ox, ay: oy };
}

/** Point d'entrée unique pour générer le sprite d'un bâtiment du village. */
export function buildingSprite(style: BuildingStyle, variant: number, door: Face): BuildingSprite {
  switch (style) {
    case 'forge': return buildForge();
    case 'library': return buildLibrary();
    case 'townhall': return buildTownhall();
    case 'warehouse': return buildWarehouse();
    case 'workspace': return buildWorkspace();
    case 'home': return buildHome();
    default: return buildAgentHouse(variant, door);
  }
}
