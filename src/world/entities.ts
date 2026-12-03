import { ACTIVITY_LABEL, HALLS, HallMap, INDOOR, OUTDOOR, Room, type Activity, type InteriorMap, type Spot, type TileMap, type VillageMap } from './map';
import { findPath } from './path';
import { hash, rng } from './pixel';
import { charSheet, lookFromId, type CharSheet, type Facing, type Look } from './sprites';
import { hallDisplayAt, isCyber, isStarWars } from './theme';
import type { Duty } from './life';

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

  constructor(readonly look: Look, x: number, y: number, public where: TileMap) {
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

  goTo(map: TileMap, tx: number, ty: number) {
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
  organisationId?: string;
  /** Bases de connaissance de l'agent (fiche Breign). */
  kbIds?: string[];
}

/** Une ressource dont l'agent se sert : il va régulièrement à son poste. */
export interface Visit {
  hall: HallMap;
  ref: string;
  name: string;
}

/** État des conversations de l'utilisateur avec l'agent (aperçu du chat Breign). */
export interface AgentStatus {
  unread: number;
  generating: boolean;
  pending: number;
}

type State = 'idle' | 'walk' | 'busy' | 'talk' | 'summoned';

/** Où se joue une occupation réelle : un poste dans un bâtiment, ou un endroit du village. */
export interface DutyPlace {
  d: Duty;
  visit?: Visit;
  spot?: Spot;
}

/** Rendez-vous avec un autre agent (mention, passage de main) : ils se rejoignent et se parlent. */
export interface Encounter {
  other: Villager;
  spot: Spot;
  until: number;
  text: string;
  said?: boolean;
}

/** Couleur de l'anneau sous les pieds d'un agent qui fait vraiment quelque chose. */
export type RealKind = 'work' | 'waiting' | 'blocked' | 'meeting' | 'automation' | 'talk';

/**
 * Un agent Breign, représenté par un personnage qui vaque à ses occupations dans le village
 * et chez lui (simulation dans le navigateur seulement).
 */
export class Villager extends Walker {
  state: State = 'idle';
  activity: Activity = 'stroll';
  private timer: number;
  private spot?: Spot;
  private indoorLeft = 0;
  private readonly R: () => number;
  private baseSpeed = 1.5;
  /** Préférences d'occupations : chacun a ses habitudes. */
  private readonly weights: Array<[Activity, number]>;
  emote?: { text: string; until: number; live?: boolean };
  /** Réponse en cours de génération dans cette page : bulle « … ». */
  thinking = false;
  /** Une question ou une demande d'autorisation de l'agent attend une réponse dans le chat. */
  waiting = false;
  status: AgentStatus = { unread: 0, generating: false, pending: 0 };
  /** Rappelé auprès du joueur depuis la liste des agents. */
  onArrive?: () => void;
  /** Outils et bases de connaissance qu'il utilise. */
  visits: Visit[] = [];
  /** La ressource qu'il est parti utiliser. */
  goal?: Visit;
  /** Vrais appels d'outils (suivis en direct) qu'il doit encore aller « jouer » à leur poste. */
  live: Array<{ visit: Visit; at: number }> = [];
  /** Derniers outils appelés, du plus récent au plus ancien. */
  recentTools: Array<{ name: string; at: number }> = [];
  /** Le déplacement en cours répond à un vrai appel (pas une occupation au hasard). */
  private liveGoal = false;
  private busySince = 0;
  /** Occupation réelle du moment (lue dans Breign), et l'endroit où elle se joue. */
  duty?: DutyPlace;
  encounter?: Encounter;
  /** Le déplacement en cours mène à son occupation réelle. */
  private dutyGoal = false;
  private dutyRetry = 0;

  constructor(readonly agent: AgentInfo, readonly village: VillageMap, public home: InteriorMap) {
    super(lookFromId(agent.id), home.house.doorTile[0] + 0.5, home.house.doorTile[1] + 0.5, village);
    this.R = rng(hash(agent.id) ^ 0x9e3779b9);
    this.speed = this.baseSpeed = 1.3 + this.R() * 0.7;
    const fav = OUTDOOR[Math.floor(this.R() * OUTDOOR.length)];
    const favIn = INDOOR[Math.floor(this.R() * INDOOR.length)];
    this.weights = [...OUTDOOR, ...INDOOR].map((a) => [a, (a === fav || a === favIn ? 4 : 1) * (a === 'home' ? 1.2 : 1) * (0.5 + this.R())]);
    this.timer = this.R() * 4;
    // Départ dispersé : chacun commence quelque part, dehors ou chez lui.
    if (this.R() < 0.3) this.enter();
    else {
      const start = this.pickSpot(this.pickActivity());
      if (start) [this.x, this.y] = [start.x + 0.5, start.y + 0.5];
    }
  }

  get label() {
    if (this.state === 'talk') return 'discute avec vous';
    if (this.state === 'summoned') return 'vient vous voir';
    if (this.encounter && (this.dutyGoal || this.activity === 'duty')) return `${this.encounter.said ? 'discute' : 'va parler'} avec ${this.encounter.other.agent.name}`;
    if (this.duty && (this.dutyGoal || this.activity === 'duty' || this.goal === this.duty.visit)) return this.duty.d.label;
    if (this.where === this.home && this.state === 'idle') return 'est chez soi';
    const g = this.goal;
    if (g && this.activity === 'visit') return `part ${hallDisplayAt(g.hall.kind, HALLS[g.hall.kind].at)}`;
    if (g && this.activity === 'work') return `${HALLS[g.hall.kind].verb} « ${g.name} »`;
    if (this.where instanceof HallMap) return `est ${hallDisplayAt(this.where.kind, HALLS[this.where.kind].at)}`;
    return ACTIVITY_LABEL[this.activity];
  }

  /** Où le trouver, pour la liste des agents. */
  get place() {
    if (this.where === this.home) return 'chez soi';
    if (this.where instanceof HallMap) return hallDisplayAt(this.where.kind, HALLS[this.where.kind].at);
    return isCyber() ? 'dans le quartier' : isStarWars() ? 'à l’avant-poste' : 'au village';
  }

  private pickActivity(): Activity {
    if (this.where instanceof HallMap) return 'leave';
    if (this.where === this.home && this.indoorLeft <= 0) return 'leave';
    const pool = this.where === this.home ? INDOOR : OUTDOOR;
    const list = this.weights.filter(([a]) => pool.includes(a));
    if (this.where === this.village && this.visits.length) list.push(['visit', 3 + Math.min(this.visits.length, 6) * 0.5]);
    const total = list.reduce((s, [, w]) => s + w, 0);
    let r = this.R() * total;
    for (const [a, w] of list) if ((r -= w) <= 0) return a;
    return list[0][0];
  }

  private pickSpot(a: Activity): Spot | undefined {
    if (a === 'home') return { x: this.home.house.doorTile[0], y: this.home.house.doorTile[1] };
    if (a === 'visit') {
      this.goal = this.visits[Math.floor(this.R() * this.visits.length)];
      const [x, y] = this.goal.hall.house.doorTile;
      return { x, y };
    }
    const list = this.where.spots[a];
    return list?.length ? list[Math.floor(this.R() * list.length)] : undefined;
  }

  private enter() {
    this.where = this.home;
    [this.x, this.y] = this.home.spawn;
    this.indoorLeft = 1 + Math.floor(this.R() * 3);
    this.facing = 'up';
    this.state = 'idle';
    this.timer = 0.6;
    this.path = [];
  }

  /** Entre dans le bâtiment de la ressource (forge, mairie…), et va à son poste. */
  private enterHall(g: Visit) {
    this.live = this.live.filter((l) => !(l.visit.hall === g.hall && l.visit.ref === g.ref));
    const wasLive = this.liveGoal;
    this.liveGoal = false;
    this.where = g.hall;
    [this.x, this.y] = g.hall.spawn;
    this.facing = 'up';
    this.state = 'idle';
    this.timer = 0.4;
    this.path = [];
    const st = g.hall.station(g.ref);
    if (st && this.goTo(g.hall, st.spot.x, st.spot.y)) {
      this.activity = 'work';
      this.spot = st.spot;
      this.state = 'walk';
      this.liveGoal = wasLive;
    }
  }

  /** Sort dans le village, devant la porte du bâtiment où il était. */
  exit() {
    const door = this.where instanceof Room ? this.where.house.doorTile : this.home.house.doorTile;
    this.goal = undefined;
    this.where = this.village;
    [this.x, this.y] = [door[0] + 0.5, door[1] + 0.5];
    this.activity = 'stroll';
    this.facing = 'down';
    this.state = 'idle';
    this.timer = 0.6;
    this.path = [];
  }

  say(text: string, seconds = 2.5, now = performance.now() / 1000, live = false) {
    this.emote = { text, until: now + seconds, live };
  }

  /**
   * L'agent vient d'appeler un outil (suivi en direct). S'il correspond à un poste, l'appel
   * rejoint sa file : il ira s'en servir. Sinon, une simple bulle. Les appels au même poste se
   * fondent en un seul.
   */
  useTool(name: string, visit: Visit | undefined, now = performance.now() / 1000) {
    this.recentTools.unshift({ name, at: now });
    this.recentTools.length = Math.min(this.recentTools.length, 8);
    if (visit && !this.live.some((l) => l.visit.hall === visit.hall && l.visit.ref === visit.ref)) this.live.push({ visit, at: now });
    const more = this.live.length > 1 ? ` +${this.live.length - 1}` : '';
    this.say(`${visit ? HALL_ICON[visit.hall.kind] : '⚙'} ${shortTool(name)}${more}`, 4, now, true);
  }

  /**
   * Va jouer le prochain appel de sa file. Regroupement : d'abord ceux du bâtiment où il se
   * trouve, sans en ressortir. Rattrapage : avec plus de 45 s de retard, seul le plus récent
   * compte. Jamais de téléportation : il marche, et ne change de bâtiment que par les portes.
   */
  private goLive(now: number) {
    if (!this.live.length) return false;
    if (now - this.live[0].at > 45) this.live = this.live.slice(-1);
    const here = this.live.find((l) => l.visit.hall === this.where);
    const target = (here ?? this.live[0]).visit;
    if (here) {
      this.live.splice(this.live.indexOf(here), 1);
      const st = target.hall.station(target.ref);
      this.goal = target;
      if (st && (this.tile[0] !== st.spot.x || this.tile[1] !== st.spot.y) && this.goTo(this.where, st.spot.x, st.spot.y)) {
        this.activity = 'work';
        this.spot = st.spot;
        this.state = 'walk';
        this.liveGoal = true;
        return true;
      }
      // Déjà à ce poste : il s'y remet.
      this.activity = 'work';
      this.spot = st?.spot;
      this.state = 'busy';
      this.busySince = now;
      this.timer = 8;
      return true;
    }
    this.speed = this.baseSpeed * 1.6; // il a du travail : il presse le pas
    this.liveGoal = true;
    if (this.where instanceof Room) {
      // D'abord sortir du bâtiment où il est.
      const [ex, ey] = this.where.exit;
      if (this.goTo(this.where, ex, ey)) {
        this.activity = 'leave';
        this.state = 'walk';
        return true;
      }
    } else {
      this.goal = target;
      const [dx, dy] = target.hall.house.doorTile;
      if (this.goTo(this.village, dx, dy)) {
        this.activity = 'visit';
        this.state = 'walk';
        return true;
      }
    }
    this.live.shift();
    this.liveGoal = false;
    this.speed = this.baseSpeed;
    return false;
  }

  /** Ce qu'il fait vraiment (pour l'anneau sous ses pieds), ou rien s'il flâne. */
  get real(): RealKind | undefined {
    if (this.encounter) return 'talk';
    const k = this.duty?.d.kind;
    if (k === 'waiting' || k === 'held') return 'waiting';
    if (k === 'blocked') return 'blocked';
    if (k === 'meeting') return 'meeting';
    if (k === 'automation') return 'automation';
    if (k === 'ticket' || this.liveGoal || this.live.length || this.thinking || this.status.generating) return 'work';
    return undefined;
  }

  /** Petite pancarte au-dessus de la tête, une fois arrivé : ce qu'il attend de vous, ou sa réunion. */
  get flag(): string | undefined {
    if (!this.duty || this.activity !== 'duty' || this.encounter) return;
    const k = this.duty.d.kind;
    return k === 'waiting' ? '❓' : k === 'held' ? '🚦' : k === 'blocked' ? '⛔' : k === 'meeting' ? '🎙' : undefined;
  }

  /** Change d'occupation réelle (ou n'en a plus). */
  setDuty(p: DutyPlace | undefined) {
    const before = this.duty;
    this.duty = p;
    const same = before && p && before.d.kind === p.d.kind && before.visit?.ref === p.visit?.ref && before.spot?.x === p.spot?.x && before.spot?.y === p.spot?.y;
    if (same) {
      this.duty!.d = p!.d;
      return;
    }
    this.dutyRetry = 0;
    // Le trajet en cours menait à l'ancienne occupation : il n'y va plus.
    if (this.dutyGoal) {
      this.dutyGoal = false;
      this.speed = this.baseSpeed;
    }
    // Plus rien à faire là-bas : il reprend sa vie au prochain moment libre.
    if (this.state === 'busy' && this.activity === 'duty') this.timer = Math.min(this.timer, 0.5);
  }

  /** Va retrouver un autre agent pour lui parler. */
  meet(e: Encounter) {
    this.encounter = e;
    this.dutyRetry = 0;
    if (this.state === 'busy') this.timer = Math.min(this.timer, 0.3);
  }

  private aim(): { visit?: Visit; spot?: Spot; face?: [number, number] } | undefined {
    const e = this.encounter;
    if (e) return { spot: e.spot, face: [e.other.x, e.other.y] };
    const d = this.duty;
    return d && (d.visit || d.spot) ? { visit: d.visit, spot: d.spot, face: d.spot?.face } : undefined;
  }

  private atAim(a: { visit?: Visit; spot?: Spot }) {
    const [x, y] = this.tile;
    if (a.visit) {
      const st = a.visit.hall.station(a.visit.ref);
      return this.where === a.visit.hall && Boolean(st) && x === st!.spot.x && y === st!.spot.y;
    }
    return this.where === this.village && Boolean(a.spot) && x === a.spot!.x && y === a.spot!.y;
  }

  /**
   * Se rend à son occupation réelle : il sort d'abord du bâtiment où il est, puis va au poste
   * (dans le bâtiment de la ressource) ou à l'endroit du village. Arrivé, il y reste tant qu'elle dure.
   */
  private goDuty(now: number): boolean {
    const a = this.aim();
    if (!a) {
      this.dutyGoal = false;
      return false;
    }
    if (now < this.dutyRetry) return false;
    if (this.atAim(a)) {
      this.state = 'busy';
      this.busySince = now;
      this.timer = 3;
      this.activity = 'duty';
      this.dutyGoal = false;
      this.speed = this.baseSpeed;
      this.path = [];
      if (a.visit) this.goal = a.visit;
      const face = a.face ?? (a.visit ? a.visit.hall.station(a.visit.ref)?.spot.face : undefined);
      if (face) this.faceTowards(face[0], face[1]);
      const e = this.encounter;
      if (e && !e.said) {
        e.said = true;
        this.say(e.text, 7, now, true);
      }
      return true;
    }
    this.speed = this.baseSpeed * 1.5; // on l'attend : il presse le pas
    this.dutyGoal = true;
    if (a.visit && this.where === a.visit.hall) {
      const st = a.visit.hall.station(a.visit.ref);
      this.goal = a.visit;
      if (st && this.goTo(this.where, st.spot.x, st.spot.y)) {
        this.activity = 'duty';
        this.state = 'walk';
        return true;
      }
    } else if (this.where instanceof Room) {
      const [ex, ey] = this.where.exit;
      if (this.goTo(this.where, ex, ey)) {
        this.activity = 'leave';
        this.state = 'walk';
        return true;
      }
    } else if (a.visit) {
      this.goal = a.visit;
      const [dx, dy] = a.visit.hall.house.doorTile;
      if (this.goTo(this.village, dx, dy)) {
        this.activity = 'visit';
        this.state = 'walk';
        return true;
      }
    } else if (a.spot && this.goTo(this.village, a.spot.x, a.spot.y)) {
      this.activity = 'duty';
      this.state = 'walk';
      return true;
    }
    this.dutyGoal = false;
    this.speed = this.baseSpeed;
    this.dutyRetry = now + 6;
    return false;
  }

  startTalk(px: number, py: number) {
    this.state = 'talk';
    this.path = [];
    this.moving = false;
    this.onArrive = undefined;
    this.faceTowards(px, py);
  }

  endTalk() {
    if (this.state !== 'talk') return;
    this.state = 'idle';
    this.timer = 2 + this.R() * 3;
  }

  /**
   * Vient jusqu'au joueur (liste des agents), puis appelle `onArrive`. S'il est ailleurs, il
   * arrive par l'entrée de la carte du joueur (sa porte au village, le paillasson d'un intérieur).
   */
  summon(map: TileMap, px: number, py: number, onArrive?: () => void) {
    if (this.where !== map) {
      this.where = map;
      const door = this.where instanceof Room ? this.where.house.doorTile : this.home.house.doorTile;
      const entry = map === this.village ? [door[0] + 0.5, door[1] + 0.5] : map.spawn;
      [this.x, this.y] = entry;
      this.path = [];
    }
    if (Math.hypot(this.x - px, this.y - py) < 1.4) {
      this.state = 'idle';
      this.timer = 8;
      this.faceTowards(px, py);
      onArrive?.();
      return true;
    }
    const [tx, ty] = [Math.floor(px), Math.floor(py)];
    const near = [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]
      .map(([dx, dy]) => [tx + dx, ty + dy] as [number, number])
      .filter(([x, y]) => !map.isBlocked(x, y))
      .sort((a, b) => Math.hypot(a[0] - this.x, a[1] - this.y) - Math.hypot(b[0] - this.x, b[1] - this.y));
    for (const [x, y] of near)
      if (this.goTo(map, x, y)) {
        this.state = 'summoned';
        this.speed = this.baseSpeed * 2.2; // on vous attend : il presse le pas
        this.onArrive = onArrive;
        return true;
      }
    return false;
  }

  update(dt: number, now: number, player: Walker) {
    if (this.emote && this.emote.until < now) this.emote = undefined;
    if (this.encounter && this.encounter.until < now) {
      this.encounter = undefined;
      this.dutyGoal = false;
      this.speed = this.baseSpeed;
      if (this.state === 'busy' && this.activity === 'duty') this.timer = Math.min(this.timer, 0.5);
    }
    const sameMap = player.where === this.where;
    const nearPlayer = (x: number, y: number) => sameMap && Math.hypot(x - player.x, y - player.y) < 0.45;
    switch (this.state) {
      case 'talk':
        this.moving = false;
        if (sameMap) this.faceTowards(player.x, player.y);
        return;
      case 'summoned':
        if (!sameMap) {
          this.state = 'idle';
          this.speed = this.baseSpeed;
          return;
        }
        if (this.follow(dt, nearPlayer) || Math.hypot(this.x - player.x, this.y - player.y) < 1.3) {
          this.path = [];
          this.moving = false;
          const cb = this.onArrive;
          this.onArrive = undefined;
          this.speed = this.baseSpeed;
          this.state = 'idle';
          this.timer = 8;
          this.faceTowards(player.x, player.y);
          cb?.();
        }
        return;
      case 'walk':
        if (this.live.length && !this.liveGoal && this.goLive(now)) return;
        // Une occupation réelle vient de commencer : il laisse sa promenade.
        if (!this.liveGoal && !this.dutyGoal && this.aim() && this.goDuty(now)) return;
        if (this.follow(dt, nearPlayer)) {
          this.moving = false;
          if (this.activity !== 'leave' && this.activity !== 'visit') {
            this.liveGoal = false;
            this.speed = this.baseSpeed;
          }
          if (this.activity === 'duty') {
            this.dutyGoal = false;
            if (this.goDuty(now)) return;
            this.state = 'idle';
            this.timer = 1;
            return;
          }
          if (this.activity === 'home') return this.enter();
          if (this.activity === 'leave') return this.exit();
          if (this.activity === 'visit' && this.goal) return this.enterHall(this.goal);
          if (this.where === this.home) this.indoorLeft--;
          this.state = 'busy';
          this.busySince = now;
          this.timer = this.activity === 'work' ? 10 + this.R() * 14 : 6 + this.R() * 14;
          if (this.spot?.face) this.faceTowards(this.spot.face[0], this.spot.face[1]);
          const e = EMOTES[this.activity];
          if (e && this.R() < 0.25) this.say(e[Math.floor(this.R() * e.length)], 3, now);
        }
        return;
      case 'busy':
        // Au moins 5 s à chaque poste, pour que ça reste lisible, puis l'appel suivant.
        if (this.live.length && now - this.busySince >= 5 && this.goLive(now)) return;
        if (this.activity !== 'duty' && !this.liveGoal && now - this.busySince >= 1.5 && this.aim() && this.goDuty(now)) return;
        if (this.activity === 'stroll' || this.activity === 'plaza') {
          if (this.R() < dt * 0.15) this.facing = (['down', 'left', 'right', 'up'] as Facing[])[Math.floor(this.R() * 4)];
        }
        if ((this.timer -= dt) <= 0) this.state = 'idle';
        return;
      case 'idle':
        if (this.live.length && this.goLive(now)) return;
        if (this.aim() && this.goDuty(now)) return;
        if ((this.timer -= dt) > 0) return;
        for (let tries = 0; tries < 4; tries++) {
          const a = this.pickActivity();
          const spot = this.pickSpot(a);
          if (!spot) continue;
          if (this.goTo(this.where, spot.x, spot.y)) {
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

const HALL_ICON: Record<Visit['hall']['kind'], string> = { forge: '🔨', library: '📖', townhall: '⏰', warehouse: '📦', workspace: '📋' };

/** Nom d'outil lisible : sans le préfixe du serveur MCP (`mcp__github__create_issue` → `create_issue`). */
export function shortTool(name: string) {
  const parts = name.split('__').filter(Boolean);
  const n = parts[parts.length - 1] ?? name;
  return n.length > 24 ? `${n.slice(0, 23)}…` : n;
}

const EMOTES: Partial<Record<Activity, string[]>> = {
  well: ['💧'],
  market: ['🍎', '🥕'],
  field: ['🌱', '🌾'],
  pond: ['🐟', '…'],
  plaza: ['☀'],
  orchard: ['🍎'],
  stroll: ['♪', '☀'],
  desk: ['💻', '📝'],
  work: ['🔨', '📖', '💡'],
  books: ['📚'],
  coffee: ['☕'],
  hearth: ['🔥'],
};
