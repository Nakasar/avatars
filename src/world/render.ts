import { Ground, HALLS, HallMap, Room, project, type HallKind, unproject, type TileMap, type WorldObject } from './map';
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
    if (map instanceof Room) setWallTone(map instanceof HallMap ? HALLS[map.house.kind as HallKind].tone : map.house.variant);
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

    // Nuit : teinte bleutée puis halos des lampadaires et fenêtres.
    if (night > 0.02) {
      const n = night;
      b.globalCompositeOperation = 'multiply';
      const mix = (a: number, c: number) => Math.round(a + (c - a) * n);
      b.fillStyle = `rgb(${mix(255, 70)}, ${mix(255, 82)}, ${mix(255, 150)})`;
      b.fillRect(0, 0, bw, bh);
      b.globalCompositeOperation = 'lighter';
      for (const o of this.map.objects) {
        let lx: number, ly: number, r: number;
        if (o.kind === 'lamp') {
          [lx, ly] = this.wp(o.x + 0.5, o.y + 0.5);
          ly -= 18;
          r = 34;
        } else if (o.kind === 'house' || o.kind === 'home' || o.kind in HALLS) {
          [lx, ly] = this.wp(o.x + 2, o.y + 3.6);
          ly -= 4;
          r = 40;
        } else continue;
        lx -= this.left;
        ly -= this.top;
        if (lx < -r || ly < -r || lx > bw + r || ly > bh + r) continue;
        const g = b.createRadialGradient(lx, ly, 0, lx, ly, r);
        g.addColorStop(0, `rgba(255, 196, 110, ${0.42 * n})`);
        g.addColorStop(1, 'rgba(255, 196, 110, 0)');
        b.fillStyle = g;
        b.fillRect(lx - r, ly - r, r * 2, r * 2);
      }
      b.globalCompositeOperation = 'source-over';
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

