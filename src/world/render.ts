import { Ground, HALLS, HallMap, project, unproject, type TileMap, type WorldObject } from './map';
import { canvas as makeCanvas, ellipse, type Ctx } from './pixel';
import { bakeGround, clearSpriteCache, drawWater, objectSprite, setWallTone } from './sprites';
import type { Villager, Walker } from './entities';
import { isCyber, isStarWars, themeOutside } from './theme';

interface Drawable {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** Rectangle à l'écran (pixels du tampon), pour ne trier que ce qui se chevauche. */
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  draw: () => void;
}

export interface Scene {
  map: TileMap;
  player: Walker;
  villagers: Villager[];
  /** Villageois à portée de discussion. */
  target?: Villager;
  /** Villageois survolé à la souris. */
  hover?: Villager;
  /** Poste de ressource à portée (forge, bibliothèque) ou survolé. */
  station?: WorldObject;
  /** Boîte aux lettres de l'utilisateur et nombre d'éléments à traiter dans sa boîte de réception. */
  mail?: { obj: WorldObject; count: number; focus: boolean };
  time: number;
  /** 0 : plein jour, 1 : pleine nuit. */
  night: number;
  /** Mode aménagement : point suivi par la caméra (au lieu du joueur), en tuiles. */
  focus?: [number, number];
  /** Caméra qui suit un agent (sur n'importe quelle carte) : centre de la vue, en tuiles. */
  view?: [number, number];
  /** Agent suivi par la caméra (nom et état toujours affichés). */
  followed?: Villager;
  /** Mode aménagement : emprise d'un bâtiment à poser (verte si possible, rouge sinon). */
  ghost?: { x: number; y: number; w: number; h: number; door: [number, number]; ok: boolean; obj?: WorldObject };
  /** Mode aménagement : bâtiment soulevé (estompé à sa place actuelle). */
  lifted?: WorldObject;
  /** Mode aménagement : bâtiment sélectionné (emprise surlignée). */
  picked?: { x: number; y: number; w: number; h: number };
  /** Mode aménagement : étiquettes au-dessus des bâtiments. */
  labels?: Array<{ x: number; y: number; text: string; sub?: string; focus?: boolean }>;
}

/**
 * Rendu du village : chaque texel de pixel art mesure un nombre entier de pixels physiques
 * (`tex = round(scale * dpr)`), sans flou (`imageSmoothingEnabled = false`), tandis que la caméra
 * et les personnages glissent au pixel physique près pour un défilement fluide sans vibrations.
 * Les noms et bulles sont ensuite écrits en pleine résolution par-dessus.
 */
export class Renderer {
  readonly ctx: Ctx;
  private waterBuf: HTMLCanvasElement;
  private wctx: Ctx;
  private ground!: { img: HTMLCanvasElement; ox: number };
  private shadow: HTMLCanvasElement;
  scale = 3;
  /** Coin haut gauche de la vue, en pixels du monde. */
  left = 0;
  top = 0;
  private dpr = 1;
  private tex = 3;
  private camPxX = 0;
  private camPxY = 0;
  private camX?: number;
  private camY?: number;
  private water: Array<[number, number]> = [];
  private map!: TileMap;
  private baked = new Map<TileMap, { img: HTMLCanvasElement; ox: number; water: Array<[number, number]> }>();

  constructor(readonly canvas: HTMLCanvasElement, map: TileMap) {
    this.ctx = canvas.getContext('2d')!;
    [this.waterBuf, this.wctx] = makeCanvas(32, 16);
    const [s, sctx] = makeCanvas(14, 6);
    sctx.globalAlpha = 0.3;
    ellipse(sctx, 7, 3, 6, 2, '#1d2a12');
    this.shadow = s;
    this.setMap(map);
    this.scale = this.autoScale();
    this.tex = this.scale;
  }

  /** Change de carte (entrée ou sortie d'une maison) : sol mis en cache, caméra recentrée. */
  setMap(map: TileMap) {
    if (map === this.map) return;
    this.map = map;
    if (map.wallTone !== undefined) setWallTone(map.wallTone);
    let b = this.baked.get(map);
    if (!b) {
      const water: Array<[number, number]> = [];
      for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) if (map.ground[map.idx(x, y)] === Ground.Water) water.push([x, y]);
      b = { ...bakeGround(map), water };
      this.baked.set(map, b);
    }
    this.ground = b;
    this.water = b.water;
    this.camX = this.camY = undefined;
  }

  /** Sol d'une carte modifiée (village réaménagé) : recalculé, sans recentrer la caméra. */
  refreshMap(map: TileMap) {
    this.baked.delete(map);
    if (map !== this.map) return;
    const water: Array<[number, number]> = [];
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) if (map.ground[map.idx(x, y)] === Ground.Water) water.push([x, y]);
    const b = { ...bakeGround(map), water };
    this.baked.set(map, b);
    this.ground = b;
    this.water = b.water;
  }

  /** Reconstruit les caches visuels après un changement de skin, sans recentrer la caméra. */
  invalidateTheme() {
    clearSpriteCache();
    this.baked.clear();
    if (!this.map) return;
    const map = this.map;
    if (map.wallTone !== undefined) setWallTone(map.wallTone);
    const water: Array<[number, number]> = [];
    for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) if (map.ground[map.idx(x, y)] === Ground.Water) water.push([x, y]);
    const b = { ...bakeGround(map), water };
    this.baked.set(map, b);
    this.ground = b;
    this.water = b.water;
  }

  autoScale() {
    const m = Math.min(innerWidth, innerHeight);
    return m < 520 ? 2 : m < 900 ? 3 : 4;
  }

  /** Point du monde (en pixels pixel-art, origine monde) d'une position en tuiles. */
  private wp(x: number, y: number): [number, number] {
    const [sx, sy] = project(x, y);
    return [sx + this.ground.ox, sy];
  }

  /** Position écran (CSS px) → position dans le monde (en tuiles). */
  screenToWorld(cx: number, cy: number): [number, number] {
    const bx = (cx * this.dpr + this.camPxX) / this.tex - this.ground.ox;
    const by = (cy * this.dpr + this.camPxY) / this.tex;
    return unproject(bx, by);
  }

  /** Position dans le monde → écran (CSS px), alignée sur le pixel physique du sprite. */
  worldToScreen(x: number, y: number): [number, number] {
    const [wx, wy] = this.wp(x, y);
    return [(Math.round(wx * this.tex) - this.camPxX) / this.dpr, (Math.round(wy * this.tex) - this.camPxY) / this.dpr];
  }

  render(s: Scene, dt: number) {
    this.setMap(s.map);
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    if (!cw || !ch) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pw = Math.round(cw * dpr), ph = Math.round(ch * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    const tex = Math.max(1, Math.round(this.scale * dpr));
    this.dpr = dpr;
    this.tex = tex;

    // Caméra : suit le joueur dehors ; dedans, reste centrée si la pièce tient à l'écran ou suit le joueur dans les grandes salles multi-ailes.
    const vw = pw / tex, vh = ph / tex;
    let fx: number, fy: number;
    const eye: [number, number] = s.view ?? s.focus ?? [s.player.x, s.player.y];
    if (this.map.outdoor) {
      const [px, py] = this.wp(...eye);
      fx = px;
      fy = py - 12;
    } else {
      const [px, py] = this.wp(...eye);
      const minX = -16, maxX = this.ground.img.width + 16;
      const minY = -60, maxY = this.ground.img.height + 16;
      fx = maxX - minX <= vw ? (minX + maxX) / 2 : Math.max(minX + vw / 2, Math.min(maxX - vw / 2, px));
      fy = maxY - minY <= vh ? (minY + maxY) / 2 : Math.max(minY + vh / 2, Math.min(maxY - vh / 2, py - 14));
    }
    if (this.camX === undefined || this.camY === undefined) {
      this.camX = fx;
      this.camY = fy;
    } else {
      const dx = fx - this.camX, dy = fy - this.camY;
      if (Math.hypot(dx, dy) < 0.015) {
        this.camX = fx;
        this.camY = fy;
      } else {
        const k = 1 - Math.exp(-dt * 8);
        this.camX += dx * k;
        this.camY += dy * k;
      }
    }
    const camPxX = Math.round((this.camX - vw / 2) * tex);
    const camPxY = Math.round((this.camY - vh / 2) * tex);
    this.camPxX = camPxX;
    this.camPxY = camPxY;
    this.left = camPxX / tex;
    this.top = camPxY / tex;

    const ctx = this.ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.imageSmoothingEnabled = false;

    const cyber = isCyber();
    const sw = isStarWars();
    ctx.fillStyle = themeOutside(this.map.outdoor, this.map.outside);
    ctx.fillRect(0, 0, pw, ph);

    // Sol précalculé : seule la fenêtre visible est recopiée, alignée à la grille de texels.
    const gImg = this.ground.img;
    const srcX = Math.max(0, Math.floor(camPxX / tex) - 1);
    const srcY = Math.max(0, Math.floor(camPxY / tex) - 1);
    const srcW = Math.min(gImg.width, Math.ceil((camPxX + pw) / tex) + 1) - srcX;
    const srcH = Math.min(gImg.height, Math.ceil((camPxY + ph) / tex) + 1) - srcY;
    if (srcW > 0 && srcH > 0) {
      ctx.drawImage(gImg, srcX, srcY, srcW, srcH, srcX * tex - camPxX, srcY * tex - camPxY, srcW * tex, srcH * tex);
    }

    // Eau animée : dessinée tuile par tuile dans un petit tampon 32×16 puis agrandie au facteur tex.
    for (const [x, y] of this.water) {
      const [wx, wy] = this.wp(x, y);
      const dx = (wx - 16) * tex - camPxX, dy = wy * tex - camPxY;
      if (dx + 32 * tex < 0 || dy + 16 * tex < 0 || dx > pw || dy > ph) continue;
      this.wctx.clearRect(0, 0, 32, 16);
      drawWater(this.wctx, 0, 0, x, y, s.time, this.map);
      ctx.drawImage(this.waterBuf, dx, dy, 32 * tex, 16 * tex);
    }

    // Mode aménagement : emprises du bâtiment choisi et de l'endroit où le poser.
    if (s.picked) this.footprint(s.picked, 'rgba(255, 233, 168, 0.28)', '#ffe9a8');
    if (s.ghost) {
      const g = s.ghost;
      const [fill, line] = g.ok ? ['rgba(110, 220, 120, 0.35)', '#7cf08a'] : ['rgba(230, 70, 60, 0.35)', '#ff6b5e'];
      this.footprint(g, fill, line);
      this.footprint({ x: g.door[0], y: g.door[1], w: 1, h: 1 }, g.ok ? 'rgba(255, 233, 168, 0.55)' : 'rgba(230, 70, 60, 0.2)', line);
    }

    // Objets et personnages visibles, triés en profondeur (coordonnées en pixels physiques).
    const items: Drawable[] = [];
    const night = this.map.outdoor ? s.night : 0;
    const nightImg = cyber ? true : night > 0.45;
    for (const o of this.map.objects) {
      const spr = objectSprite(o, this.map);
      const [wx, wy] = this.wp(o.x, o.y);
      const dx = Math.round((wx - spr.ax) * tex) - camPxX;
      const dy = Math.round((wy - spr.ay) * tex) - camPxY;
      const sw0 = spr.img.width * tex, sh = spr.img.height * tex;
      if (dx > pw || dy > ph || dx + sw0 < 0 || dy + sh < 0) continue;
      const img = nightImg && spr.night ? spr.night : spr.img;
      const alpha = o === s.lifted ? 0.35 : 1;
      items.push({ ...box(o), sx: dx, sy: dy, sw: sw0, sh, draw: () => this.drawAlpha(alpha, () => ctx.drawImage(img, dx, dy, sw0, sh)) });
    }
    // Bâtiment porté : son aperçu, à l'endroit visé.
    if (s.ghost?.obj) {
      const o = s.ghost.obj;
      const spr = objectSprite(o, this.map);
      const [wx, wy] = this.wp(o.x, o.y);
      const dx = Math.round((wx - spr.ax) * tex) - camPxX;
      const dy = Math.round((wy - spr.ay) * tex) - camPxY;
      const sw0 = spr.img.width * tex, sh = spr.img.height * tex;
      const img = nightImg && spr.night ? spr.night : spr.img;
      items.push({ ...box(o), sx: dx, sy: dy, sw: sw0, sh, draw: () => this.drawAlpha(s.ghost!.ok ? 0.75 : 0.4, () => ctx.drawImage(img, dx, dy, sw0, sh)) });
    }
    const walkers: Walker[] = [...s.villagers.filter((v) => v.where === s.map), ...(s.player.where === s.map ? [s.player] : [])];
    for (const w of walkers) {
      const [wx, wy] = this.wp(w.x, w.y);
      const sx = Math.round(wx * tex) - camPxX;
      const sy = Math.round(wy * tex) - camPxY;
      if (sx < -20 * tex || sy < -40 * tex || sx > pw + 20 * tex || sy > ph + 10 * tex) continue;
      const bob = w.moving ? (Math.floor(w.anim * 7) % 2 ? -1 : 0) : 0;
      const r = 0.18;
      const frame = w.frame();
      items.push({
        minX: w.x - r, maxX: w.x + r, minY: w.y - r, maxY: w.y + r,
        sx: sx - 8 * tex, sy: sy - 26 * tex, sw: 16 * tex, sh: 28 * tex,
        draw: () => {
          const real = (w as Villager).real;
          if (real) this.ring(sx, sy, tex, REAL_COLOR[real], s.time, w === s.followed);
          ctx.drawImage(this.shadow, sx - 7 * tex, sy - 3 * tex, 14 * tex, 6 * tex);
          ctx.drawImage(frame, sx - 8 * tex, sy - (24 - bob) * tex, frame.width * tex, frame.height * tex);
          if (w === s.target) {
            const a = Math.floor(s.time * 3) % 2;
            ctx.fillStyle = cyber ? '#00e5ff' : sw ? '#38d4ff' : '#ffe36b';
            ctx.fillRect(sx - 2 * tex, sy - (33 + a) * tex, 5 * tex, tex);
            ctx.fillRect(sx - tex, sy - (32 + a) * tex, 3 * tex, tex);
            ctx.fillRect(sx, sy - (31 + a) * tex, tex, tex);
          }
        },
      });
    }
    for (const it of sortIso(items)) it.draw();

    // Petites touches de vie : fumées de cheminées / vapeurs industrielles / échappement d'atelier droïde.
    if (this.map.outdoor) {
      for (const o of this.map.objects) {
        if (o.kind !== 'forge' && o.kind !== 'home' && !(o.kind === 'house' && o.variant % 2 === 0)) continue;
        if ((cyber || sw) && o.kind !== 'forge') continue;
        const [cx, cy] = o.kind === 'forge' ? this.wp(o.x + 0.72, o.y + 0.62) : this.wp(o.x + 2.35, o.y + 0.95);
        const sx = cx * tex - camPxX;
        const sy = (cy - (o.kind === 'forge' ? 68 : 57)) * tex - camPxY;
        if (sx < -24 * tex || sy < -36 * tex || sx > pw + 24 * tex || sy > ph + 24 * tex) continue;
        const puffs = o.kind === 'forge' ? 4 : 2;
        for (let k = 0; k < puffs; k++) {
          const p = (s.time * (o.kind === 'forge' ? 0.55 : 0.35) + k / puffs + o.x * 0.13) % 1;
          const px0 = Math.round(sx + (Math.sin(p * 5 + o.x) * 2 + p * 6) * tex);
          const py0 = Math.round(sy - p * (o.kind === 'forge' ? 22 : 14) * tex);
          const sz = (p < 0.35 ? 2 : p < 0.7 ? 3 : 2) * tex;
          ctx.globalAlpha = (1 - p) * (o.kind === 'forge' ? 0.42 : 0.28);
          ctx.fillStyle = cyber ? '#9ce8f5' : sw ? '#d8cfc4' : o.kind === 'forge' ? '#b8b0a8' : '#e8e2d6';
          ctx.fillRect(px0, py0, sz, sz);
        }
        if (o.kind === 'forge') {
          ctx.globalAlpha = 0.85;
          for (let k = 0; k < 2; k++) {
            const p = (s.time * 1.1 + k * 0.5) % 1;
            const ex = Math.round(sx + Math.sin(s.time * 4 + k * 3) * 3 * tex);
            const ey = Math.round(sy - (1 + p * 12) * tex);
            ctx.fillStyle = cyber || sw ? (p < 0.5 ? '#38d4ff' : '#ffaa2b') : p < 0.5 ? '#ffe066' : '#ff7a20';
            ctx.fillRect(ex, ey, tex, tex);
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    const glow = (lx: number, ly: number, r: number, rgb: string, alpha: number) => {
      const gx = lx * tex - camPxX, gy = ly * tex - camPxY, rr = r * tex;
      if (gx < -rr || gy < -rr || gx > pw + rr || gy > ph + rr) return;
      const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, rr);
      g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.fillRect(gx - rr, gy - rr, rr * 2, rr * 2);
    };

    // Halo permanent léger de l'holoprojecteur central & de l'Holocron Jedi en plein jour (Star Wars).
    if (sw && this.map.outdoor && night <= 0.02) {
      ctx.globalCompositeOperation = 'lighter';
      for (const o of this.map.objects) {
        if (o.kind === 'well') {
          const [wx0, wy0] = this.wp(o.x + 1, o.y + 1);
          glow(wx0, wy0 - 30, 38, '56, 212, 255', 0.22);
        } else if (o.kind === 'library') {
          const [tx, ty] = this.wp(o.x + 1.5, o.y + 1.4);
          glow(tx, ty - 72, 26, '56, 212, 255', 0.24);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // Nuit (et ambiance néon permanente dans le Quartier Cyberpunk !).
    const neonGlow = cyber && this.map.outdoor ? Math.max(night, 0.55) : night;
    if (neonGlow > 0.02) {
      const n = night;
      if (n > 0.02 || (cyber && this.map.outdoor)) {
        const tintK = cyber ? Math.max(n, 0.28) : n;
        ctx.globalCompositeOperation = 'multiply';
        const mix = (a: number, c: number) => Math.round(a + (c - a) * tintK);
        ctx.fillStyle = cyber
          ? `rgb(${mix(255, 76)}, ${mix(255, 86)}, ${mix(255, 165)})`
          : sw
            ? `rgb(${mix(255, 78)}, ${mix(255, 74)}, ${mix(255, 140)})`
            : `rgb(${mix(255, 64)}, ${mix(255, 76)}, ${mix(255, 148)})`;
        ctx.fillRect(0, 0, pw, ph);
      }
      ctx.globalCompositeOperation = 'lighter';
      const flicker = 0.96 + Math.sin(s.time * 5.5) * 0.04;
      for (const o of this.map.objects) {
        if (o.kind === 'lamp') {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          glow(lx + 4, ly - 24, 36, cyber ? '0, 229, 255' : sw ? '240, 192, 64' : '255, 200, 112', 0.42 * flicker * neonGlow);
        } else if (o.kind === 'well' && (cyber || sw)) {
          const [wx0, wy0] = this.wp(o.x + 1, o.y + 1);
          glow(wx0, wy0 - 26, 54, cyber ? '0, 229, 255' : '56, 212, 255', 0.45 * neonGlow);
          glow(wx0, wy0 - 30, 32, cyber ? '255, 46, 147' : '240, 192, 64', 0.26 * neonGlow);
        } else if (o.kind === 'forge') {
          const [fx0, fy0] = this.wp(o.x + 1.1, o.y + 2.5);
          glow(fx0, fy0 - 4, 48, cyber ? '255, 140, 40' : sw ? '232, 111, 44' : '255, 120, 42', 0.52 * flicker * neonGlow);
          const [cx, cy] = this.wp(o.x + 0.7, o.y + 0.6);
          glow(cx, cy - 64, 26, cyber ? '255, 68, 56' : sw ? '56, 212, 255' : '255, 108, 36', 0.36 * flicker * neonGlow);
        } else if (o.kind === 'library') {
          const [lx, ly] = this.wp(o.x + 1.6, o.y + 3.0);
          glow(lx, ly - 8, 48, cyber ? '0, 229, 255' : sw ? '56, 212, 255' : '118, 224, 255', 0.46 * neonGlow);
          const [tx, ty] = this.wp(o.x + 1.5, o.y + 1.4);
          glow(tx, ty - 68, 38, '90, 232, 255', 0.46 * neonGlow);
        } else if (o.kind === 'townhall') {
          const [lx, ly] = this.wp(o.x + 2.7, o.y + 2.2);
          glow(lx, ly - 8, 48, cyber ? '255, 46, 147' : sw ? '232, 111, 44' : '255, 206, 118', 0.42 * neonGlow);
          const [tx, ty] = this.wp(o.x + 1.5, o.y + 1.5);
          glow(tx, ty - 56, 36, cyber || sw ? '56, 212, 255' : '255, 224, 140', 0.4 * neonGlow);
        } else if (o.kind === 'workspace') {
          const [lx, ly] = this.wp(o.x + 2.2, o.y + 2.8);
          glow(lx, ly - 8, 48, cyber ? '255, 46, 147' : sw ? '255, 186, 82' : '255, 200, 110', 0.48 * neonGlow);
          const [cx, cy] = this.wp(o.x + 1.5, o.y + 1.5);
          glow(cx, cy - 42, 34, cyber ? '0, 229, 255' : sw ? '56, 212, 255' : '255, 218, 122', 0.36 * neonGlow);
        } else if (o.kind === 'home') {
          const [lx, ly] = this.wp(o.x + 1.5, o.y + 3.1);
          glow(lx, ly - 6, 48, cyber ? '46, 232, 200' : sw ? '255, 198, 108' : '255, 204, 112', 0.44 * neonGlow);
        } else if (o.kind === 'house' || o.kind in HALLS) {
          const [lx, ly] = this.wp(o.x + 1.9, o.y + 3.3);
          const cCol = ['255, 170, 43', '0, 229, 255', '57, 255, 136', '168, 85, 247', '255, 46, 147', '0, 229, 255', '255, 46, 147', '255, 77, 77'][o.variant % 8];
          const swCol = ['255, 190, 96', '255, 96, 82', '56, 232, 130', '56, 212, 255', '255, 178, 72', '56, 212, 255', '240, 204, 112', '56, 212, 255'][o.variant % 8];
          glow(lx, ly - 5, 40, cyber ? cCol : sw ? swCol : '255, 196, 110', 0.36 * neonGlow);
        }
      }
      // Lucioles dorées (médiéval), particules cyan/rose (cyberpunk) ou étincelles d'oasis dorées/holo (Star Wars).
      if (this.map.outdoor && this.water.length) {
        for (let i = 0; i < 8; i++) {
          const [wx, wy] = this.wp(41 + Math.sin(s.time * 0.45 + i * 2.1) * 6, 42 + Math.cos(s.time * 0.38 + i * 1.7) * 5);
          const fx0 = Math.round(wx * tex) - camPxX;
          const fy0 = Math.round((wy - 8 - Math.sin(s.time * 2 + i) * 3) * tex) - camPxY;
          if (fx0 < -tex || fy0 < -tex || fx0 >= pw || fy0 >= ph) continue;
          const pulse = 0.4 + 0.6 * Math.max(0, Math.sin(s.time * 2.6 + i * 1.9));
          ctx.fillStyle = cyber
            ? `rgba(${i % 2 ? '0, 229, 255' : '255, 46, 147'}, ${pulse * neonGlow})`
            : sw
              ? `rgba(${i % 2 ? '56, 212, 255' : '240, 192, 64'}, ${pulse * n})`
              : `rgba(218, 255, 140, ${pulse * n})`;
          ctx.fillRect(fx0, fy0, tex, tex);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }

    // Ambiance intérieure : douce pénombre chaleureuse (médiéval), néon-tech (cyberpunk) ou vaisseau/cantina (Star Wars) !
    if (!this.map.outdoor) {
      const isLibrary = this.map.wallTone === 9;
      const isForge = this.map.wallTone === 8;
      ctx.globalCompositeOperation = 'multiply';
      ctx.fillStyle = cyber
        ? 'rgb(206, 218, 242)'
        : sw
          ? isLibrary ? 'rgb(214, 224, 244)' : isForge ? 'rgb(220, 208, 198)' : 'rgb(232, 224, 214)'
          : isLibrary ? 'rgb(214, 222, 245)' : isForge ? 'rgb(218, 206, 200)' : 'rgb(236, 228, 218)';
      ctx.fillRect(0, 0, pw, ph);

      ctx.globalCompositeOperation = 'lighter';
      const fl = 0.96 + Math.sin(s.time * 5.2) * 0.04;
      for (const o of this.map.objects) {
        if (o.kind === 'furnace') {
          const [lx, ly] = this.wp(o.x + 1, o.y + 0.8);
          glow(lx, ly - 10, 62, (cyber || sw) && o.variant % 2 ? '56, 212, 255' : '255, 130, 48', 0.42 * fl);
        } else if (o.kind === 'hearth') {
          const [lx, ly] = this.wp(o.x + 1, o.y + 0.7);
          glow(lx, ly - 10, 52, '255, 165, 76', 0.34 * fl);
        } else if (o.kind === 'brazier') {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          if (cyber) glow(lx, ly - 22, 46, o.variant % 2 ? '0, 229, 255' : '255, 46, 147', 0.36 * fl);
          else if (o.variant % 2 === 1) glow(lx, ly - 22, 46, '112, 224, 255', 0.34 * (0.96 + Math.sin(s.time * 2.8) * 0.04));
          else glow(lx, ly - 22, 46, '255, 162, 68', 0.34 * fl);
        } else if (o.kind === 'orrery') {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          glow(lx, ly - 24, 42, cyber || sw ? '56, 212, 255' : '124, 228, 255', 0.36 * (0.96 + Math.sin(s.time * 2.4) * 0.04));
        } else if (o.kind === 'maptable' && (cyber || sw)) {
          const [lx, ly] = this.wp(o.x + 1, o.y + 0.5);
          glow(lx, ly - 20, 48, '56, 212, 255', 0.34 * (0.96 + Math.sin(s.time * 2.6) * 0.04));
        } else if (o.kind === 'cauldron') {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          glow(lx, ly - 12, 32, sw ? (o.variant % 2 ? '56, 232, 130' : '56, 212, 255') : o.variant % 2 ? '210, 130, 255' : '57, 255, 136', 0.3);
        } else if (o.kind === 'desk') {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 1.4);
          glow(lx, ly - 16, 28, cyber || sw ? '56, 212, 255' : o.variant % 2 === 0 || o.variant === 3 ? '120, 214, 255' : '255, 208, 122', 0.26);
        } else if (o.kind === 'barback' && (cyber || sw)) {
          const [lx, ly] = this.wp(o.x + 1, o.y + 0.5);
          glow(lx, ly - 22, 44, cyber ? (o.variant % 2 ? '0, 229, 255' : '255, 46, 147') : '255, 186, 82', 0.3);
        } else if (o.kind === 'barcounter' && o.variant % 4 === 2) {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          glow(lx, ly - 16, 28, cyber ? '0, 229, 255' : '255, 212, 120', 0.28 * fl);
        } else if (o.kind === 'longtable' && o.variant === 0) {
          const [lx, ly] = this.wp(o.x + 1, o.y + 0.5);
          glow(lx, ly - 16, 28, cyber ? '255, 46, 147' : sw ? '56, 212, 255' : '255, 214, 126', 0.24 * fl);
        } else if (o.kind === 'wall' && o.variant === 3) {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          glow(lx, ly - 28, 34, cyber ? '0, 229, 255' : isLibrary ? '124, 222, 255' : '255, 210, 130', 0.28 * fl);
        } else if (o.kind === 'wall' && o.variant === 1) {
          const [lx, ly] = o.side === 'x' ? this.wp(o.x + 0.5, o.y + 1.35) : this.wp(o.x + 1.35, o.y + 0.5);
          const col = cyber ? '100, 180, 255' : s.night > 0.5 ? '130, 175, 255' : isLibrary ? '155, 225, 255' : '255, 236, 182';
          glow(lx, ly - 4, 34, col, cyber ? 0.16 : s.night > 0.5 ? 0.14 : 0.2);
        }
      }

      // Petites étincelles / bulles d'alchimie / paillettes arcaniques vivantes !
      ctx.globalCompositeOperation = 'source-over';
      for (const o of this.map.objects) {
        if (o.kind === 'furnace' || o.kind === 'hearth') {
          const [wx, wy] = this.wp(o.x + 1, o.y + 0.65);
          for (let k = 0; k < 2; k++) {
            const p = (s.time * 0.9 + k * 0.5 + o.x * 0.2) % 1;
            const ex = Math.round((wx + Math.sin(s.time * 4 + k * 3) * 4) * tex) - camPxX;
            const ey = Math.round((wy - 10 - p * 12) * tex) - camPxY;
            ctx.globalAlpha = 1 - p;
            ctx.fillStyle = p < 0.5 ? '#ffe378' : '#ff7b24';
            ctx.fillRect(ex, ey, tex, tex);
          }
        } else if (o.kind === 'cauldron') {
          const [wx, wy] = this.wp(o.x + 0.5, o.y + 0.5);
          for (let k = 0; k < 2; k++) {
            const p = (s.time * 0.7 + k * 0.5) % 1;
            const bx = Math.round((wx + Math.sin(s.time * 3 + k * 2) * 3) * tex) - camPxX;
            const by = Math.round((wy - 14 - p * 10) * tex) - camPxY;
            ctx.globalAlpha = 1 - p;
            ctx.fillStyle = o.variant % 2 ? '#e4a3ff' : '#96f586';
            ctx.fillRect(bx, by, tex, tex);
          }
        } else if (o.kind === 'orrery' || (o.kind === 'brazier' && o.variant % 2 === 1)) {
          const [wx, wy] = this.wp(o.x + 0.5, o.y + 0.5);
          for (let k = 0; k < 2; k++) {
            const a = s.time * 1.4 + k * Math.PI;
            const sx = Math.round((wx + Math.cos(a) * 7) * tex) - camPxX;
            const sy = Math.round((wy - 24 + Math.sin(a * 1.5) * 4) * tex) - camPxY;
            ctx.globalAlpha = 0.75;
            ctx.fillStyle = k === 0 ? '#a8f2ff' : '#ffe894';
            ctx.fillRect(sx, sy, tex, tex);
          }
        }
      }
      ctx.globalAlpha = 1;
    }

    this.overlay(s);
  }

  private drawAlpha(a: number, draw: () => void) {
    if (a >= 1) return draw();
    this.ctx.globalAlpha = a;
    draw();
    this.ctx.globalAlpha = 1;
  }

  /** Losange d'une emprise au sol (x, y, w, h en tuiles), en pixels physiques. */
  private footprint(r: { x: number; y: number; w: number; h: number }, fill: string, stroke: string) {
    const ctx = this.ctx, tex = this.tex;
    const pts = [this.wp(r.x, r.y), this.wp(r.x + r.w, r.y), this.wp(r.x + r.w, r.y + r.h), this.wp(r.x, r.y + r.h)];
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, x * tex - this.camPxX, y * tex - this.camPxY));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
    ctx.lineWidth = Math.max(2, tex / 2);
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }

  /** Noms, occupations et bulles, en pleine résolution (HiDPI). */
  private overlay(s: Scene) {
    const ctx = this.ctx;
    const sCss = this.tex / this.dpr;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    // Courrier en attente, au-dessus de la boîte aux lettres.
    if (s.mail && s.map.objects.includes(s.mail.obj)) {
      const o = s.mail.obj;
      const [x, y] = this.worldToScreen(o.x + 0.5, o.y + 0.5);
      if (s.mail.count) this.bubble(x, y - 30 * sCss, `✉ ${s.mail.count}`, true);
      if (s.mail.focus) {
        ctx.font = '700 13px ui-rounded, system-ui, sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(30, 20, 12, 0.85)';
        ctx.fillStyle = '#ffe9a8';
        const ty = y - (s.mail.count ? 38 : 26) * sCss;
        ctx.strokeText('Boîte de réception', x, ty);
        ctx.fillText('Boîte de réception', x, ty);
      }
    }
    // Noms des ressources au-dessus de leur poste.
    if (s.map instanceof HallMap) {
      for (const { obj } of s.map.stations) {
        const d = Math.hypot(obj.x + 0.5 - s.player.x, obj.y + 0.5 - s.player.y);
        const focus = obj === s.station;
        const [x, y] = this.worldToScreen(obj.x + 0.5, obj.y + 0.5);
        const top = y - 23 * sCss;
        ctx.globalAlpha = focus ? 1 : Math.max(0.6, Math.min(1, (6 - d) / 3));
        ctx.font = `700 ${focus ? 13 : 11}px ui-rounded, system-ui, sans-serif`;
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(30, 20, 12, 0.85)';
        ctx.fillStyle = focus ? '#ffe9a8' : '#f3e6c4';
        const name = obj.label && obj.label.length > 22 && !focus ? `${obj.label.slice(0, 21)}…` : obj.label ?? '';
        ctx.strokeText(name, x, top);
        ctx.fillText(name, x, top);
        if (focus) {
          const a = Math.floor(s.time * 3) % 2;
          ctx.fillStyle = '#ffe36b';
          ctx.strokeStyle = '#3a2a1c';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x - 6, top - 22 - a * 2);
          ctx.lineTo(x + 6, top - 22 - a * 2);
          ctx.lineTo(x, top - 15 - a * 2);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        }
      }
      ctx.globalAlpha = 1;
    }
    // Mode aménagement : qui habite où, et le nom des salles.
    for (const l of s.labels ?? []) {
      // Sous la porte : sans ambiguïté, même quand un grand bâtiment en cache un autre.
      const [x, y] = this.worldToScreen(l.x, l.y);
      const top = y + 6 * sCss + 12;
      ctx.font = `700 ${l.focus ? 14 : 12}px ui-rounded, system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(30, 20, 12, 0.85)';
      ctx.fillStyle = l.focus ? '#ffe9a8' : '#fff8e6';
      ctx.strokeText(l.text, x, top);
      ctx.fillText(l.text, x, top);
      if (l.sub) {
        ctx.font = '500 11px ui-rounded, system-ui, sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeText(l.sub, x, top + 14);
        ctx.fillStyle = '#e8dcc0';
        ctx.fillText(l.sub, x, top + 14);
      }
    }
    const [ex, ey] = s.view ?? s.focus ?? [s.player.x, s.player.y];
    for (const v of s.villagers) {
      if (v.where !== s.map) continue;
      const d = Math.hypot(v.x - ex, v.y - ey);
      const focus = v === s.target || v === s.hover || v === s.followed;
      if (d > 9 && !focus) continue;
      const [x, y] = this.worldToScreen(v.x, v.y);
      const top = y - 27 * sCss;
      ctx.globalAlpha = focus ? 1 : Math.max(0, Math.min(1, (9 - d) / 2));
      ctx.font = `700 ${focus ? 14 : 12}px ui-rounded, system-ui, sans-serif`;
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(30, 20, 12, 0.85)';
      ctx.fillStyle = focus ? '#ffe9a8' : '#fff8e6';
      ctx.strokeText(v.agent.name, x, top);
      ctx.fillText(v.agent.name, x, top);
      if (focus) {
        ctx.font = '500 11px ui-rounded, system-ui, sans-serif';
        ctx.lineWidth = 3;
        ctx.strokeText(v.label, x, top + 13);
        ctx.fillStyle = '#e8dcc0';
        ctx.fillText(v.label, x, top + 13);
      }
      ctx.globalAlpha = 1;
      // État des conversations avec l'agent, sinon une petite humeur passagère.
      const st = v.status;
      const flag = v.flag;
      const bubble = v.emote?.live ? v.emote.text : v.waiting ? '❓' : v.thinking || st.generating ? '…' : flag ?? (st.pending ? '❓' : st.unread ? `✉ ${st.unread}` : v.emote?.text);
      const alert = v.waiting || (bubble === flag && flag !== '🎙') || (Boolean(st.unread || st.pending) && !v.thinking && !flag);
      if (bubble) this.bubble(x, top - 18, bubble.length > 48 ? `${bubble.slice(0, 47)}…` : bubble, alert);
    }
  }

  /** Anneau qui pulse sous les pieds d'un agent occupé pour de vrai (couleur selon l'occupation). */
  private ring(sx: number, sy: number, tex: number, color: string, t: number, strong: boolean) {
    const ctx = this.ctx;
    const k = 0.5 + 0.5 * Math.sin(t * 3);
    ctx.save();
    ctx.globalAlpha = strong ? 0.95 : 0.55 + 0.3 * k;
    ctx.strokeStyle = color;
    ctx.lineWidth = Math.max(1, tex * (strong ? 1.4 : 1));
    ctx.beginPath();
    ctx.ellipse(sx, sy, (8 + k) * tex, (4 + k * 0.5) * tex, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private bubble(x: number, y: number, text: string, alert = false) {
    const ctx = this.ctx;
    const cyber = isCyber();
    const sw = isStarWars();
    ctx.font = '600 14px system-ui, sans-serif';
    const w = Math.round(Math.max(26, ctx.measureText(text).width + 14)), h = 22;
    ctx.fillStyle = cyber
      ? (alert ? '#3b1533' : '#12192b')
      : sw
        ? (alert ? '#3b1c12' : '#141a24')
        : alert ? '#ffe08a' : '#fffaf0';
    ctx.strokeStyle = cyber
      ? (alert ? '#ff2e93' : '#00e5ff')
      : sw
        ? (alert ? '#e86f2c' : '#f0c040')
        : '#3a2a1c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h, w, h, 6);
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x, y + 5);
    ctx.lineTo(x + 4, y);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(x - 3, y - 2, 6, 3);
    ctx.fillStyle = cyber
      ? (alert ? '#ff9ad0' : '#d6f8ff')
      : sw
        ? (alert ? '#ffd2a8' : '#f7e9c2')
        : '#3a2a1c';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y - h / 2 + 1);
    ctx.textBaseline = 'bottom';
  }
}

const REAL_COLOR: Record<NonNullable<Villager['real']>, string> = {
  work: '#5fd068',
  waiting: '#ffc53d',
  blocked: '#ff5a4a',
  meeting: '#b98cff',
  automation: '#4fb4ff',
  talk: '#ff8fd0',
};

function box(o: WorldObject) {
  return { minX: o.x, maxX: o.x + o.w, minY: o.y, maxY: o.y + o.h };
}

/**
 * Tri isométrique exact pour des emprises au sol disjointes : A passe derrière B si A est
 * entièrement « avant » B sur l'un des deux axes. Seules les paires qui se chevauchent à
 * l'écran sont comparées ; le reste suit l'ordre de profondeur simple (x + y).
 */
function sortIso(items: Drawable[]): Drawable[] {
  const depth = (d: Drawable) => d.minX + d.maxX + d.minY + d.maxY;
  items.sort((a, b) => depth(a) - depth(b));
  const n = items.length;
  const after: number[][] = Array.from({ length: n }, () => []);
  const indeg = new Array(n).fill(0);
  for (let i = 0; i < n; i++) {
    const a = items[i];
    for (let j = i + 1; j < n; j++) {
      const c = items[j];
      if (a.sx >= c.sx + c.sw || c.sx >= a.sx + a.sw || a.sy >= c.sy + c.sh || c.sy >= a.sy + a.sh) continue;
      const aBehind = a.maxX <= c.minX || a.maxY <= c.minY;
      const cBehind = c.maxX <= a.minX || c.maxY <= a.minY;
      let first = i, second = j;
      if (cBehind && !aBehind) [first, second] = [j, i];
      after[first].push(second);
      indeg[second]++;
    }
  }
  // Kahn, en gardant l'ordre de profondeur comme départage.
  const out: Drawable[] = [];
  const ready: number[] = [];
  for (let i = 0; i < n; i++) if (!indeg[i]) ready.push(i);
  const done = new Uint8Array(n);
  while (out.length < n) {
    if (!ready.length) {
      // Cycle improbable : on force le prochain dans l'ordre de profondeur.
      const k = done.findIndex((d) => !d);
      ready.push(k);
      indeg[k] = 0;
    }
    ready.sort((a, b) => b - a);
    const i = ready.pop()!;
    if (done[i]) continue;
    done[i] = 1;
    out.push(items[i]);
    for (const j of after[i]) if (--indeg[j] === 0 && !done[j]) ready.push(j);
  }
  return out;
}

