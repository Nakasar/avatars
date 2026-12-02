import { ACTIVITY_LABEL, type Activity, type House, type Spot, type VillageMap } from './map';
import { findPath } from './path';
import { hash, rng } from './pixel';
import { charSheet, lookFromId, type CharSheet, type Facing, type Look } from './sprites';

/** Personnage qui marche sur la grille : position continue (en tuiles), chemin, animation. */
export class Walker {
  x: number;
  y: number;
  facing: Facing = 'down';
  path: Array<[number, number]> = [];
  moving = false;
  speed = 1.7;
  anim = 0;
  readonly sheet: CharSheet;
  hidden = false;

  constructor(readonly look: Look, x: number, y: number) {
    this.x = x;
    this.y = y;
    this.sheet = charSheet(look);
  }

  get tile(): [number, number] {
    return [Math.floor(this.x), Math.floor(this.y)];
  }

  /** Oriente le sprite d'après une direction dans le monde (convertie en direction à l'écran). */
  faceDir(vx: number, vy: number) {
    const sx = vx - vy, sy = (vx + vy) * 0.5;
    if (Math.abs(sx) < 1e-4 && Math.abs(sy) < 1e-4) return;
    this.facing = Math.abs(sx) > Math.abs(sy) * 1.6 ? (sx < 0 ? 'left' : 'right') : sy < 0 ? 'up' : 'down';
  }

  faceTowards(x: number, y: number) {
    this.faceDir(x - this.x, y - this.y);
  }

  goTo(map: VillageMap, tx: number, ty: number) {
    const p = findPath(map, this.tile, [tx, ty]);
    if (!p) return false;
    this.path = p;
    return true;
  }

  /** Avance le long du chemin. Renvoie `true` à l'arrivée. */
  follow(dt: number, blocked?: (x: number, y: number) => boolean) {
    if (!this.path.length) {
      this.moving = false;
      return true;
    }
    const [tx, ty] = this.path[0];
    const gx = tx + 0.5, gy = ty + 0.5;
    const dx = gx - this.x, dy = gy - this.y;
    const d = Math.hypot(dx, dy);
    const step = this.speed * dt;
    if (blocked?.(this.x + (dx / (d || 1)) * 0.4, this.y + (dy / (d || 1)) * 0.4)) {
      this.moving = false;
      return false;
    }
    this.faceDir(dx, dy);
    this.moving = true;
    if (d <= step) {
      this.x = gx;
      this.y = gy;
      this.path.shift();
    } else {
      this.x += (dx / d) * step;
      this.y += (dy / d) * step;
    }
    this.anim += dt;
    return false;
  }

  frame() {
    const f = this.sheet.frames[this.facing];
    if (!this.moving) return f[0];
    return f[Math.floor(this.anim * 7) % 2 ? 1 : 2];
  }
}

export interface AgentInfo {
  id: string;
  name: string;
  description?: string;
  role?: string;
  picture?: string;
}

type State = 'idle' | 'walk' | 'busy' | 'inside' | 'talk' | 'summoned';

/** Villageois : un agent Breign qui vaque à ses occupations, côté navigateur seulement. */
export class Villager extends Walker {
  state: State = 'idle';
  activity: Activity = 'stroll';
  private timer: number;
  private spot?: Spot;
  private readonly R: () => number;
  /** Préférences d'occupations : chacun a ses habitudes. */
  private readonly weights: Array<[Activity, number]>;
  emote?: { text: string; until: number };
  /** Réponse en cours de génération : bulle « … ». */
  thinking = false;
  /** Rappelé auprès du joueur depuis la liste des habitants. */
  onArrive?: () => void;

  constructor(readonly agent: AgentInfo, readonly home: House, map: VillageMap) {
    super(lookFromId(agent.id), home.doorTile[0] + 0.5, home.doorTile[1] + 0.5);
    this.R = rng(hash(agent.id) ^ 0x9e3779b9);
    this.speed = 1.3 + this.R() * 0.7;
    const all: Activity[] = ['well', 'market', 'field', 'pond', 'plaza', 'orchard', 'home', 'stroll'];
    const fav = all[Math.floor(this.R() * all.length)];
    this.weights = all.map((a) => [a, (a === fav ? 4 : 1) * (a === 'home' ? 0.6 : 1) * (0.5 + this.R())]);
    this.timer = this.R() * 4;
    // Départ dispersé : chacun commence quelque part dans le village.
    const start = this.pickSpot(map, this.pickActivity());
    if (start) {
      this.x = start.x + 0.5;
      this.y = start.y + 0.5;
    }
  }

  get label() {
    if (this.state === 'talk') return 'discute avec vous';
    if (this.state === 'inside') return 'est chez soi';
    if (this.state === 'summoned') return 'vient vous voir';
    return ACTIVITY_LABEL[this.activity];
  }

  private pickActivity(): Activity {
    const total = this.weights.reduce((s, [, w]) => s + w, 0);
    let r = this.R() * total;
    for (const [a, w] of this.weights) if ((r -= w) <= 0) return a;
    return 'stroll';
  }

  private pickSpot(map: VillageMap, a: Activity): Spot | undefined {
    if (a === 'home') return { x: this.home.doorTile[0], y: this.home.doorTile[1] };
    const list = map.spots[a];
    return list.length ? list[Math.floor(this.R() * list.length)] : undefined;
  }

  say(text: string, seconds = 2.5, now = performance.now() / 1000) {
    this.emote = { text, until: now + seconds };
  }

  startTalk(px: number, py: number) {
    this.state = 'talk';
    this.hidden = false;
    this.path = [];
    this.moving = false;
    this.onArrive = undefined;
    this.faceTowards(px, py);
  }

  endTalk() {
    this.state = 'idle';
    this.timer = 1 + this.R() * 2;
  }

  /** Vient jusqu'au joueur (liste des habitants), puis appelle `onArrive`. */
  summon(map: VillageMap, px: number, py: number, onArrive: () => void) {
    this.hidden = false;
    const [tx, ty] = [Math.floor(px), Math.floor(py)];
    const near = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]
      .map(([dx, dy]) => [tx + dx, ty + dy] as [number, number])
      .filter(([x, y]) => !map.isBlocked(x, y))
      .sort((a, b) => Math.hypot(a[0] - this.x, a[1] - this.y) - Math.hypot(b[0] - this.x, b[1] - this.y));
    for (const [x, y] of near)
      if (this.goTo(map, x, y)) {
        this.state = 'summoned';
        this.onArrive = onArrive;
        return true;
      }
    return false;
  }

  update(dt: number, now: number, map: VillageMap, player: Walker) {
    if (this.emote && this.emote.until < now) this.emote = undefined;
    const nearPlayer = (x: number, y: number) => Math.hypot(x - player.x, y - player.y) < 0.45;
    switch (this.state) {
      case 'talk':
        this.moving = false;
        this.faceTowards(player.x, player.y);
        return;
      case 'summoned':
        if (this.follow(dt, nearPlayer) || Math.hypot(this.x - player.x, this.y - player.y) < 1.3) {
          this.path = [];
          this.moving = false;
          const cb = this.onArrive;
          this.onArrive = undefined;
          this.state = 'idle';
          this.timer = 6;
          this.faceTowards(player.x, player.y);
          cb?.();
        }
        return;
      case 'walk':
        if (this.follow(dt, nearPlayer)) {
          this.moving = false;
          if (this.activity === 'home') {
            this.state = 'inside';
            this.hidden = true;
            this.timer = 6 + this.R() * 10;
          } else {
            this.state = 'busy';
            this.timer = 5 + this.R() * 12;
            if (this.spot?.face) this.faceTowards(this.spot.face[0], this.spot.face[1]);
            if (this.R() < 0.35) this.say(EMOTES[this.activity][Math.floor(this.R() * EMOTES[this.activity].length)], 3, now);
          }
        }
        return;
      case 'inside':
        if ((this.timer -= dt) <= 0) {
          this.hidden = false;
          this.facing = 'down';
          this.state = 'idle';
          this.timer = 0.5;
        }
        return;
      case 'busy':
        if (this.activity === 'stroll' || this.activity === 'plaza') {
          if (this.R() < dt * 0.15) this.facing = (['down', 'left', 'right', 'up'] as Facing[])[Math.floor(this.R() * 4)];
        }
        if ((this.timer -= dt) <= 0) this.state = 'idle';
        return;
      case 'idle':
        if ((this.timer -= dt) > 0) return;
        for (let tries = 0; tries < 4; tries++) {
          const a = this.pickActivity();
          const spot = this.pickSpot(map, a);
          if (!spot) continue;
          if (this.goTo(map, spot.x, spot.y)) {
            this.activity = a;
            this.spot = spot;
            this.state = 'walk';
            return;
          }
        }
        this.timer = 2;
    }
  }
}

const EMOTES: Record<Activity, string[]> = {
  well: ['💧', '…'],
  market: ['🍎', '🥕', '💬'],
  field: ['🌱', '🌾', '♪'],
  pond: ['🐟', '♪', '…'],
  plaza: ['♪', '💬', '☀'],
  orchard: ['🍎', '♪'],
  home: ['🏠'],
  stroll: ['♪', '☀', '💭'],
};
