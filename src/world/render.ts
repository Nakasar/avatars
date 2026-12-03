import { Ground, HALLS, HallMap, project, unproject, type TileMap, type WorldObject } from './map';
import { canvas as makeCanvas, ellipse, type Ctx } from './pixel';
import { bakeGround, drawWater, objectSprite, setWallTone } from './sprites';
import type { Villager, Walker } from './entities';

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
}

/**
 * Rendu du village : tout est dessiné à la résolution « pixel art » dans un petit tampon, puis
 * agrandi d'un facteur entier à l'écran. Les noms et bulles sont ensuite écrits en pleine
 * résolution par-dessus, pour rester lisibles.
 */
export class Renderer {
  readonly ctx: Ctx;
  private buf: HTMLCanvasElement;
  private b: Ctx;
  private ground!: { img: HTMLCanvasElement; ox: number };
  private shadow: HTMLCanvasElement;
  scale = 3;
  /** Coin haut gauche de la vue, en pixels du monde. */
  left = 0;
  top = 0;
  private camX?: number;
  private camY?: number;
  private water: Array<[number, number]> = [];
  private map!: TileMap;
  private baked = new Map<TileMap, { img: HTMLCanvasElement; ox: number; water: Array<[number, number]> }>();

  constructor(readonly canvas: HTMLCanvasElement, map: TileMap) {
    this.ctx = canvas.getContext('2d')!;
    [this.buf, this.b] = makeCanvas(1, 1);
    const [s, sctx] = makeCanvas(14, 6);
    sctx.globalAlpha = 0.3;
    ellipse(sctx, 7, 3, 6, 2, '#1d2a12');
    this.shadow = s;
    this.setMap(map);
    this.scale = this.autoScale();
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

  autoScale() {
    const m = Math.min(innerWidth, innerHeight);
    return m < 520 ? 2 : m < 900 ? 3 : 4;
  }

  /** Point du monde (en pixels du tampon, origine monde) d'une position en tuiles. */
  private wp(x: number, y: number): [number, number] {
    const [sx, sy] = project(x, y);
    return [sx + this.ground.ox, sy];
  }

  /** Position écran (CSS px) → position dans le monde (en tuiles). */
  screenToWorld(cx: number, cy: number): [number, number] {
    const bx = cx / this.scale + this.left - this.ground.ox;
    const by = cy / this.scale + this.top;
    return unproject(bx, by);
  }

  /** Position dans le monde → écran (CSS px). */
  worldToScreen(x: number, y: number): [number, number] {
    const [wx, wy] = this.wp(x, y);
    return [(wx - this.left) * this.scale, (wy - this.top) * this.scale];
  }

  render(s: Scene, dt: number) {
    this.setMap(s.map);
    const dpr = 1;
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    if (this.canvas.width !== cw * dpr || this.canvas.height !== ch * dpr) {
      this.canvas.width = cw * dpr;
      this.canvas.height = ch * dpr;
    }
    const bw = Math.ceil(cw / this.scale), bh = Math.ceil(ch / this.scale);
    if (this.buf.width !== bw || this.buf.height !== bh) {
      this.buf.width = bw;
      this.buf.height = bh;
      this.b.imageSmoothingEnabled = false;
    }
    // Caméra : suit le joueur en douceur.
    // Dehors, la caméra suit le joueur ; dans une maison, la pièce entière reste cadrée.
    const [px, py] = this.map.outdoor ? this.wp(s.player.x, s.player.y) : this.wp(this.map.w / 2, this.map.h / 2);
    const fx = px, fy = py - (this.map.outdoor ? 12 : 22);
    const k = 1 - Math.exp(-dt * 6);
    this.camX = this.camX === undefined ? fx : this.camX + (fx - this.camX) * k;
    this.camY = this.camY === undefined ? fy : this.camY + (fy - this.camY) * k;
    this.left = Math.round(this.camX - bw / 2);
    this.top = Math.round(this.camY - bh / 2);

    const b = this.b;
    b.fillStyle = this.map.outside;
    b.fillRect(0, 0, bw, bh);
    b.drawImage(this.ground.img, -this.left, -this.top);
    for (const [x, y] of this.water) {
      const [wx, wy] = this.wp(x, y);
      const sx = wx - 16 - this.left, sy = wy - this.top;
      if (sx < -32 || sy < -16 || sx > bw || sy > bh) continue;
      drawWater(b, sx, sy, x, y, s.time, this.map);
    }

    // Objets et personnages visibles, triés en profondeur.
    const items: Drawable[] = [];
    const night = this.map.outdoor ? s.night : 0;
    const nightImg = night > 0.45;
    for (const o of this.map.objects) {
      const spr = objectSprite(o, this.map);
      const [wx, wy] = this.wp(o.x, o.y);
      const sx = wx - spr.ax - this.left, sy = wy - spr.ay - this.top;
      if (sx > bw || sy > bh || sx + spr.img.width < 0 || sy + spr.img.height < 0) continue;
      const img = nightImg && spr.night ? spr.night : spr.img;
      items.push({ ...box(o), sx, sy, sw: img.width, sh: img.height, draw: () => b.drawImage(img, sx, sy) });
    }
    const walkers: Walker[] = [...s.villagers.filter((v) => v.where === s.map), s.player];
    for (const w of walkers) {
      const [wx, wy] = this.wp(w.x, w.y);
      const sx = Math.round(wx - this.left), sy = Math.round(wy - this.top);
      if (sx < -20 || sy < -40 || sx > bw + 20 || sy > bh + 10) continue;
      const bob = w.moving ? (Math.floor(w.anim * 7) % 2 ? -1 : 0) : 0;
      const r = 0.18;
      items.push({
        minX: w.x - r, maxX: w.x + r, minY: w.y - r, maxY: w.y + r,
        sx: sx - 8, sy: sy - 26, sw: 16, sh: 28,
        draw: () => {
          b.drawImage(this.shadow, sx - 7, sy - 3);
          b.drawImage(w.frame(), sx - 8, sy - 24 + bob);
          if (w === s.target) {
            const a = Math.floor(s.time * 3) % 2;
            b.fillStyle = '#ffe36b';
            b.fillRect(sx - 2, sy - 33 - a, 5, 1);
            b.fillRect(sx - 1, sy - 32 - a, 3, 1);
            b.fillRect(sx, sy - 31 - a, 1, 1);
          }
        },
      });
    }
    for (const it of sortIso(items)) it.draw();

    // Petites touches de vie : fumées de cheminées et étincelles de la forge.
    if (this.map.outdoor) {
      for (const o of this.map.objects) {
        if (o.kind !== 'forge' && o.kind !== 'home' && !(o.kind === 'house' && o.variant % 2 === 0)) continue;
        const [cx, cy] = o.kind === 'forge' ? this.wp(o.x + 0.72, o.y + 0.62) : this.wp(o.x + 2.35, o.y + 0.95);
        const sx = cx - this.left;
        const sy = cy - this.top - (o.kind === 'forge' ? 68 : 57);
        if (sx < -24 || sy < -36 || sx > bw + 24 || sy > bh + 24) continue;
        const puffs = o.kind === 'forge' ? 4 : 2;
        for (let k = 0; k < puffs; k++) {
          const p = (s.time * (o.kind === 'forge' ? 0.55 : 0.35) + k / puffs + (o.x * 0.13)) % 1;
          const px0 = Math.round(sx + Math.sin(p * 5 + o.x) * 2 + p * 6);
          const py0 = Math.round(sy - p * (o.kind === 'forge' ? 22 : 14));
          const sz = p < 0.35 ? 2 : p < 0.7 ? 3 : 2;
          b.globalAlpha = (1 - p) * (o.kind === 'forge' ? 0.42 : 0.28);
          b.fillStyle = o.kind === 'forge' ? '#b8b0a8' : '#e8e2d6';
          b.fillRect(px0, py0, sz, sz);
        }
        if (o.kind === 'forge') {
          // Petites étincelles orangées qui montent du haut-fourneau.
          b.globalAlpha = 0.85;
          for (let k = 0; k < 2; k++) {
            const p = (s.time * 1.1 + k * 0.5) % 1;
            const ex = Math.round(sx + Math.sin(s.time * 4 + k * 3) * 3);
            const ey = Math.round(sy - 1 - p * 12);
            b.fillStyle = p < 0.5 ? '#ffe066' : '#ff7a20';
            b.fillRect(ex, ey, 1, 1);
          }
        }
      }
      b.globalAlpha = 1;
    }

    // Nuit : teinte bleutée puis halos adaptés (forge ardente, bibliothèque arcanique, lanternes dorées).
    if (night > 0.02) {
      const n = night;
      b.globalCompositeOperation = 'multiply';
      const mix = (a: number, c: number) => Math.round(a + (c - a) * n);
      b.fillStyle = `rgb(${mix(255, 64)}, ${mix(255, 76)}, ${mix(255, 148)})`;
      b.fillRect(0, 0, bw, bh);
      b.globalCompositeOperation = 'lighter';
      const glow = (lx: number, ly: number, r: number, rgb: string, alpha: number) => {
        const gx = lx - this.left, gy = ly - this.top;
        if (gx < -r || gy < -r || gx > bw + r || gy > bh + r) return;
        const g = b.createRadialGradient(gx, gy, 0, gx, gy, r);
        g.addColorStop(0, `rgba(${rgb}, ${alpha * n})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        b.fillStyle = g;
        b.fillRect(gx - r, gy - r, r * 2, r * 2);
      };
      const flicker = 0.92 + Math.sin(s.time * 7.5) * 0.08;
      for (const o of this.map.objects) {
        if (o.kind === 'lamp') {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          glow(lx + 4, ly - 24, 36, '255, 200, 112', 0.44 * flicker);
        } else if (o.kind === 'forge') {
          // Lueur de braise ardente dans la cour ouverte + sommet du haut-fourneau.
          const [fx, fy] = this.wp(o.x + 1.1, o.y + 2.5);
          glow(fx, fy - 4, 48, '255, 120, 42', 0.56 * flicker);
          const [cx, cy] = this.wp(o.x + 0.7, o.y + 0.6);
          glow(cx, cy - 64, 26, '255, 108, 36', 0.36 * flicker);
        } else if (o.kind === 'library') {
          // Halo arcanique bleu-turquoise des vitraux et de la flèche-observatoire.
          const [lx, ly] = this.wp(o.x + 1.6, o.y + 3.0);
          glow(lx, ly - 8, 46, '118, 224, 255', 0.44);
          const [tx, ty] = this.wp(o.x + 2.25, o.y + 0.55);
          glow(tx, ty - 62, 32, '140, 232, 255', 0.38);
        } else if (o.kind === 'townhall') {
          const [lx, ly] = this.wp(o.x + 2.7, o.y + 2.2);
          glow(lx, ly - 8, 48, '255, 206, 118', 0.48);
          const [tx, ty] = this.wp(o.x + 1.5, o.y + 1.5);
          glow(tx, ty - 56, 30, '255, 224, 140', 0.36);
        } else if (o.kind === 'workspace') {
          const [lx, ly] = this.wp(o.x + 2.2, o.y + 2.8);
          glow(lx, ly - 8, 44, '255, 200, 110', 0.44);
          const [cx, cy] = this.wp(o.x + 1.5, o.y + 1.5);
          glow(cx, cy - 48, 26, '255, 218, 122', 0.38);
        } else if (o.kind === 'home') {
          const [lx, ly] = this.wp(o.x + 1.5, o.y + 3.1);
          glow(lx, ly - 6, 48, '255, 204, 112', 0.5);
        } else if (o.kind === 'house' || o.kind in HALLS) {
          const [lx, ly] = this.wp(o.x + 1.9, o.y + 3.3);
          glow(lx, ly - 5, 40, '255, 196, 110', 0.42);
        }
      }
      // Lucioles dorées autour de l'étang la nuit.
      if (this.map.outdoor && this.water.length) {
        for (let i = 0; i < 8; i++) {
          const [wx, wy] = this.wp(41 + Math.sin(s.time * 0.45 + i * 2.1) * 6, 42 + Math.cos(s.time * 0.38 + i * 1.7) * 5);
          const fx = Math.round(wx - this.left), fy = Math.round(wy - this.top - 8 - Math.sin(s.time * 2 + i) * 3);
          if (fx < 0 || fy < 0 || fx >= bw || fy >= bh) continue;
          const pulse = 0.4 + 0.6 * Math.max(0, Math.sin(s.time * 2.6 + i * 1.9));
          b.fillStyle = `rgba(218, 255, 140, ${pulse * n})`;
          b.fillRect(fx, fy, 1, 1);
        }
      }
      b.globalCompositeOperation = 'source-over';
    }

    // Ambiance intérieure : douce pénombre chaleureuse, lueurs des foyers/torches/braseros/fenêtres et particules !
    if (!this.map.outdoor) {
      const isLibrary = this.map.wallTone === 9;
      const isForge = this.map.wallTone === 8;
      // Légère ambiance feutrée pour que les foyers, bougies, vitraux et braseros rayonnent vraiment.
      b.globalCompositeOperation = 'multiply';
      b.fillStyle = isLibrary ? 'rgb(214, 222, 245)' : isForge ? 'rgb(218, 206, 200)' : 'rgb(236, 228, 218)';
      b.fillRect(0, 0, bw, bh);

      b.globalCompositeOperation = 'lighter';
      const glow = (lx: number, ly: number, r: number, rgb: string, alpha: number) => {
        const gx = lx - this.left, gy = ly - this.top;
        if (gx < -r || gy < -r || gx > bw + r || gy > bh + r) return;
        const g = b.createRadialGradient(gx, gy, 0, gx, gy, r);
        g.addColorStop(0, `rgba(${rgb}, ${alpha})`);
        g.addColorStop(1, `rgba(${rgb}, 0)`);
        b.fillStyle = g;
        b.fillRect(gx - r, gy - r, r * 2, r * 2);
      };
      const fl = 0.92 + Math.sin(s.time * 7.2) * 0.08;
      for (const o of this.map.objects) {
        if (o.kind === 'furnace') {
          const [lx, ly] = this.wp(o.x + 1, o.y + 0.8);
          glow(lx, ly - 10, 62, '255, 130, 48', 0.42 * fl);
        } else if (o.kind === 'hearth') {
          const [lx, ly] = this.wp(o.x + 1, o.y + 0.7);
          glow(lx, ly - 10, 52, '255, 165, 76', 0.34 * fl);
        } else if (o.kind === 'brazier') {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          if (o.variant % 2 === 1) glow(lx, ly - 22, 46, '112, 224, 255', 0.34 * (0.94 + Math.sin(s.time * 3) * 0.06));
          else glow(lx, ly - 22, 46, '255, 162, 68', 0.34 * fl);
        } else if (o.kind === 'orrery') {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          glow(lx, ly - 24, 42, '124, 228, 255', 0.32 * (0.92 + Math.sin(s.time * 2.5) * 0.08));
        } else if (o.kind === 'cauldron') {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          glow(lx, ly - 12, 30, o.variant % 2 ? '210, 130, 255' : '118, 235, 128', 0.24);
        } else if (o.kind === 'desk') {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 1.4);
          glow(lx, ly - 16, 26, o.variant % 2 === 0 || o.variant === 3 ? '120, 214, 255' : '255, 208, 122', 0.22);
        } else if (o.kind === 'wall' && o.variant === 3) {
          const [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          glow(lx, ly - 28, 34, isLibrary ? '124, 222, 255' : '255, 186, 92', 0.28 * fl);
        } else if (o.kind === 'wall' && o.variant === 1) {
          // Rayon de lumière douce tombant au sol devant chaque fenêtre !
          const [lx, ly] = o.side === 'x' ? this.wp(o.x + 0.5, o.y + 1.35) : this.wp(o.x + 1.35, o.y + 0.5);
          const col = s.night > 0.5 ? '130, 175, 255' : isLibrary ? '155, 225, 255' : '255, 236, 182';
          glow(lx, ly - 4, 34, col, s.night > 0.5 ? 0.14 : 0.2);
        }
      }

      // Petites étincelles / bulles d'alchimie / paillettes arcaniques vivantes !
      b.globalCompositeOperation = 'source-over';
      for (const o of this.map.objects) {
        if (o.kind === 'furnace' || o.kind === 'hearth') {
          const [wx, wy] = this.wp(o.x + 1, o.y + 0.65);
          for (let k = 0; k < 2; k++) {
            const p = (s.time * 0.9 + k * 0.5 + o.x * 0.2) % 1;
            const ex = Math.round(wx - this.left + Math.sin(s.time * 4 + k * 3) * 4);
            const ey = Math.round(wy - this.top - 10 - p * 12);
            b.globalAlpha = 1 - p;
            b.fillStyle = p < 0.5 ? '#ffe378' : '#ff7b24';
            b.fillRect(ex, ey, 1, 1);
          }
        } else if (o.kind === 'cauldron') {
          const [wx, wy] = this.wp(o.x + 0.5, o.y + 0.5);
          for (let k = 0; k < 2; k++) {
            const p = (s.time * 0.7 + k * 0.5) % 1;
            const bx = Math.round(wx - this.left + Math.sin(s.time * 3 + k * 2) * 3);
            const by = Math.round(wy - this.top - 14 - p * 10);
            b.globalAlpha = 1 - p;
            b.fillStyle = o.variant % 2 ? '#e4a3ff' : '#96f586';
            b.fillRect(bx, by, 1, 1);
          }
        } else if (o.kind === 'orrery' || (o.kind === 'brazier' && o.variant % 2 === 1)) {
          const [wx, wy] = this.wp(o.x + 0.5, o.y + 0.5);
          for (let k = 0; k < 2; k++) {
            const a = s.time * 1.4 + k * Math.PI;
            const sx = Math.round(wx - this.left + Math.cos(a) * 7);
            const sy = Math.round(wy - this.top - 24 + Math.sin(a * 1.5) * 4);
            b.globalAlpha = 0.75;
            b.fillStyle = k === 0 ? '#a8f2ff' : '#ffe894';
            b.fillRect(sx, sy, 1, 1);
          }
        }
      }
      b.globalAlpha = 1;
    }

    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(this.buf, 0, 0, bw * this.scale, bh * this.scale);
    this.overlay(s);
  }

  /** Noms, occupations et bulles, en pleine résolution. */
  private overlay(s: Scene) {
    const ctx = this.ctx;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.lineJoin = 'round';
    // Courrier en attente, au-dessus de la boîte aux lettres.
    if (s.mail && s.map.objects.includes(s.mail.obj)) {
      const o = s.mail.obj;
      const [x, y] = this.worldToScreen(o.x + 0.5, o.y + 0.5);
      if (s.mail.count) this.bubble(x, y - 30 * this.scale, `✉ ${s.mail.count}`, true);
      if (s.mail.focus) {
        ctx.font = '700 13px ui-rounded, system-ui, sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(30, 20, 12, 0.85)';
        ctx.fillStyle = '#ffe9a8';
        const ty = y - (s.mail.count ? 38 : 26) * this.scale;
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
        const top = y - 23 * this.scale;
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
    for (const v of s.villagers) {
      if (v.where !== s.map) continue;
      const d = Math.hypot(v.x - s.player.x, v.y - s.player.y);
      const focus = v === s.target || v === s.hover;
      if (d > 9 && !focus) continue;
      const [x, y] = this.worldToScreen(v.x, v.y);
      const top = y - 27 * this.scale;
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
      const bubble = v.emote?.live ? v.emote.text : v.thinking || st.generating ? '…' : st.pending ? '❓' : st.unread ? `✉ ${st.unread}` : v.emote?.text;
      if (bubble) this.bubble(x, top - 18, bubble, Boolean(st.unread || st.pending) && !v.thinking);
    }
  }

  private bubble(x: number, y: number, text: string, alert = false) {
    const ctx = this.ctx;
    ctx.font = '600 14px system-ui, sans-serif';
    const w = Math.max(26, ctx.measureText(text).width + 14), h = 22;
    ctx.fillStyle = alert ? '#ffe08a' : '#fffaf0';
    ctx.strokeStyle = '#3a2a1c';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(x - w / 2, y - h, w, h, 6);
    ctx.moveTo(x - 4, y);
    ctx.lineTo(x, y + 5);
    ctx.lineTo(x + 4, y);
    ctx.fill();
    ctx.stroke();
    ctx.fillRect(x - 3, y - 2, 6, 3);
    ctx.fillStyle = '#3a2a1c';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, x, y - h / 2 + 1);
    ctx.textBaseline = 'bottom';
  }
}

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

