/**
 * Manette (Xbox ou toute manette « standard » de l'API Gamepad du navigateur).
 *
 * Dans le village :
 *   stick gauche   marcher (la croix aussi, tant qu'aucun panneau n'est ouvert)
 *   Ⓐ              parler, entrer, ouvrir (ou appuyer sur le bouton sélectionné d'un panneau)
 *   Ⓑ              retour : fermer le panneau du dessus, cesser de suivre un agent
 *   Ⓧ              liste des agents        Ⓨ  gazette (en aménagement : tourner la porte)
 *   LB / RB        passer d'un panneau ouvert à l'autre (et à la barre du haut)
 *   LT / RT        zoom                    stick droit  faire défiler le panneau
 *   ☰ Menu         barre du haut           ⧉ Vue        aide
 * Dans un panneau, la croix (ou le stick gauche si l'on n'y marche pas) déplace la sélection.
 * Le clavier, la souris et le tactile restent inchangés : la manette ne fait que s'y ajouter.
 */

/** Boutons de la disposition « standard » (W3C) : celle des manettes Xbox. */
const B = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, VIEW: 8, MENU: 9, UP: 12, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;
type Dir = 'up' | 'down' | 'left' | 'right';

const DEAD = 0.25;
const REPEAT_FIRST = 380;
const REPEAT_NEXT = 130;

/** Panneaux qu'on peut parcourir, du plus « au-dessus » au plus en retrait. */
const PANELS = ['welcome', 'help', 'roster', 'arrange', 'journal', 'res', 'chat', 'follow', 'title'];
const FOCUSABLE = 'button, a[href], input:not([type=hidden]), select, textarea, summary, [tabindex]:not([tabindex="-1"])';

export interface PadHooks {
  /** Le village est affiché (sinon, l'écran d'accueil). */
  playing(): boolean;
  arranging(): boolean;
  interact(): void;
  back(): void;
  roster(): void;
  journal(): void;
  help(): void;
  zoom(step: number): void;
  arrangeClick(): void;
  arrangeRotate(): void;
  toast(msg: string): void;
}

const visible = (el: Element) => (el as HTMLElement).offsetParent !== null || (el as HTMLElement).getClientRects().length > 0;
const isText = (el: Element | null): el is HTMLInputElement | HTMLTextAreaElement =>
  !!el && (el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !['button', 'submit', 'checkbox', 'radio', 'range'].includes((el as HTMLInputElement).type)));

function radial(x: number, y: number): [number, number, number] {
  const m = Math.hypot(x, y);
  if (m < DEAD) return [0, 0, 0];
  const k = Math.min(1, (m - DEAD) / (1 - DEAD));
  return [(x / m) * k, (y / m) * k, k];
}

export class Gamepads {
  /** Marche demandée, en coordonnées du monde (isométrique) : [vx, vy], longueur ≤ 1. */
  walk: [number, number] = [0, 0];
  /** La dernière commande venait de la manette (pour afficher Ⓐ plutôt que E). */
  active = false;
  private prev: boolean[] = [];
  private held?: { dir: Dir; next: number };
  private known = new Set<string>();

  constructor(private hooks: PadHooks) {
    addEventListener('gamepadconnected', (e) => this.hello(e.gamepad));
    // Clavier ou souris : on rend la main (et l'invite repasse à « E »).
    const off = () => this.setActive(false);
    addEventListener('keydown', off, true);
    addEventListener('pointerdown', off, true);
  }

  private hello(g: Gamepad) {
    if (this.known.has(g.id)) return;
    this.known.add(g.id);
    this.hooks.toast('🎮 Manette connectée : stick gauche pour marcher, Ⓐ parler ou entrer, Ⓑ retour, Ⓧ agents, Ⓨ gazette, ⧉ aide.');
  }

  private setActive(on: boolean) {
    if (this.active === on) return;
    this.active = on;
    document.body.classList.toggle('pad', on);
  }

  private pad(): Gamepad | undefined {
    const pads = navigator.getGamepads?.() ?? [];
    // La manette la plus récemment utilisée.
    let best: Gamepad | undefined;
    for (const g of pads) if (g?.connected && (!best || g.timestamp > best.timestamp)) best = g;
    if (best && !this.known.has(best.id)) this.hello(best);
    return best;
  }

  /** À appeler à chaque image. */
  poll(now: number, dt: number) {
    const g = this.pad();
    this.walk = [0, 0];
    if (!g) return;
    const down = (i: number) => !!g.buttons[i] && (g.buttons[i].pressed || g.buttons[i].value > 0.5);
    const pressed = (i: number) => down(i) && !this.prev[i];

    const [sx, sy, smag] = radial(g.axes[0] ?? 0, g.axes[1] ?? 0);
    const [, ry] = radial(g.axes[2] ?? 0, g.axes[3] ?? 0);
    const dpad: Dir | undefined = down(B.UP) ? 'up' : down(B.DOWN) ? 'down' : down(B.LEFT) ? 'left' : down(B.RIGHT) ? 'right' : undefined;
    const anyButton = g.buttons.some((_, i) => down(i));
    if (anyButton || smag || ry) this.setActive(true);

    const playing = this.hooks.playing();
    const panel = this.activePanel();
    const inHud = !!document.activeElement?.closest('#hud');
    // La croix sert à naviguer dès qu'un panneau est ouvert (ou que la barre du haut a la main).
    const navigating = !playing || inHud || !!panel;

    // ---- Marche (ou déplacement de la vue en aménagement)
    if (playing) {
      let [vx, vy] = [sx, sy];
      if (!smag && dpad && !navigating) [vx, vy] = { up: [0, -1], down: [0, 1], left: [-1, 0], right: [1, 0] }[dpad];
      // Écran → monde isométrique : haut = (-1,-1), droite = (1,-1).
      const wx = vx + vy, wy = vy - vx;
      const len = Math.hypot(wx, wy);
      if (len) {
        const k = Math.min(1, Math.hypot(vx, vy)) / len;
        this.walk = [wx * k, wy * k];
      }
    }

    // ---- Navigation dans les panneaux (croix ; le stick seulement hors du village)
    const navDir = navigating ? (dpad ?? (!playing && smag ? this.stickDir(sx, sy) : undefined)) : undefined;
    if (navDir) {
      if (!this.held || this.held.dir !== navDir) {
        this.held = { dir: navDir, next: now + REPEAT_FIRST };
        this.navigate(navDir);
      } else if (now >= this.held.next) {
        this.held.next = now + REPEAT_NEXT;
        this.navigate(navDir);
      }
    } else this.held = undefined;

    // ---- Défilement du panneau (stick droit)
    if (ry) this.scroller()?.scrollBy(0, ry * dt * 900);

    // ---- Boutons
    if (pressed(B.A)) this.confirm();
    if (pressed(B.B)) this.cancel();
    if (playing) {
      if (pressed(B.X)) this.hooks.roster();
      if (pressed(B.Y)) (this.hooks.arranging() ? this.hooks.arrangeRotate() : this.hooks.journal());
      if (pressed(B.VIEW)) this.hooks.help();
      if (pressed(B.MENU)) this.toggleHud();
      if (pressed(B.LT)) this.hooks.zoom(-1);
      if (pressed(B.RT)) this.hooks.zoom(1);
    }
    if (pressed(B.LB)) this.cycle(-1);
    if (pressed(B.RB)) this.cycle(1);

    this.prev = g.buttons.map((_, i) => down(i));
  }

  private stickDir(x: number, y: number): Dir {
    return Math.abs(x) > Math.abs(y) ? (x < 0 ? 'left' : 'right') : y < 0 ? 'up' : 'down';
  }

  // ------------------------------------------------------------ Panneaux

  private openPanels(): HTMLElement[] {
    const out: HTMLElement[] = [];
    for (const id of PANELS) {
      const el = document.getElementById(id);
      if (el && !el.hidden && visible(el)) out.push(el);
    }
    return out;
  }

  /** Le panneau où se trouve la sélection, sinon le plus « au-dessus ». */
  private activePanel(): HTMLElement | undefined {
    const open = this.openPanels();
    const a = document.activeElement;
    return open.find((p) => a && p.contains(a)) ?? open[0];
  }

  private container(): HTMLElement | undefined {
    const a = document.activeElement;
    const hud = document.getElementById('hud');
    if (hud && a && hud.contains(a) && !hud.hidden) return hud;
    return this.activePanel();
  }

  private items(root: HTMLElement): HTMLElement[] {
    return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (el) => !(el as HTMLButtonElement).disabled && visible(el) && !el.closest('[hidden]') && !el.closest('details:not([open]) > :not(summary)'),
    );
  }

  private focus(el: HTMLElement) {
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  private navigate(dir: Dir) {
    const root = this.container();
    if (!root) return;
    const cur = document.activeElement as HTMLElement | null;
    // Liste déroulante : gauche / droite changent de choix.
    if (cur instanceof HTMLSelectElement && root.contains(cur) && (dir === 'left' || dir === 'right')) {
      const i = cur.selectedIndex + (dir === 'left' ? -1 : 1);
      if (i >= 0 && i < cur.options.length) {
        cur.selectedIndex = i;
        cur.dispatchEvent(new Event('change', { bubbles: true }));
      }
      return;
    }
    // Dans un champ de texte, gauche / droite restent au curseur.
    if (isText(cur) && root.contains(cur) && (dir === 'left' || dir === 'right')) return;
    const list = this.items(root);
    if (!list.length) return;
    if (!cur || !root.contains(cur) || !list.includes(cur)) return this.focus(list[0]);
    const r = cur.getBoundingClientRect();
    const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
    const vertical = dir === 'up' || dir === 'down';
    const cands: { el: HTMLElement; ahead: number; side: number }[] = [];
    for (const el of list) {
      if (el === cur) continue;
      const o = el.getBoundingClientRect();
      const [ox, oy] = [o.left + o.width / 2, o.top + o.height / 2];
      const along = vertical ? oy - cy : ox - cx;
      if (dir === 'up' || dir === 'left' ? along >= -2 : along <= 2) continue;
      const ahead = Math.max(0, dir === 'up' ? r.top - o.bottom : dir === 'down' ? o.top - r.bottom : dir === 'left' ? r.left - o.right : o.left - r.right);
      const side = vertical ? Math.abs(cx - ox) : Math.abs(cy - oy);
      // Gauche / droite : seulement sur la même ligne.
      if (!vertical && side > Math.max(r.height, o.height) / 2 + 4) continue;
      cands.push({ el, ahead, side });
    }
    // Haut / bas : la rangée la plus proche, puis l'élément le mieux aligné. Gauche / droite : le plus proche.
    let best: HTMLElement | undefined;
    if (cands.length) {
      const near = Math.min(...cands.map((c) => c.ahead));
      const row = vertical ? cands.filter((c) => c.ahead <= near + 12) : cands;
      best = row.reduce((a, c) => ((vertical ? c.side < a.side : c.ahead + c.side < a.ahead + a.side) ? c : a)).el;
    }
    // Rien dans cette direction : haut / bas passent au précédent / suivant.
    if (!best && (dir === 'up' || dir === 'down')) best = list[list.indexOf(cur) + (dir === 'up' ? -1 : 1)];
    if (best) this.focus(best);
  }

  /** Élément à faire défiler : l'ancêtre défilant de la sélection, sinon le plus grand du panneau. */
  private scroller(): HTMLElement | undefined {
    const root = this.container();
    if (!root) return;
    const scrolls = (el: HTMLElement) => el.scrollHeight > el.clientHeight + 2 && /(auto|scroll)/.test(getComputedStyle(el).overflowY);
    for (let el = document.activeElement as HTMLElement | null; el && root.contains(el); el = el.parentElement) if (scrolls(el)) return el;
    let best: HTMLElement | undefined;
    for (const el of [root, ...root.querySelectorAll<HTMLElement>('*')]) if (scrolls(el) && (!best || el.clientHeight > best.clientHeight)) best = el;
    return best;
  }

  private confirm() {
    const a = document.activeElement as HTMLElement | null;
    const inUi = a && a !== document.body && a.closest(`#hud, ${PANELS.map((p) => `#${p}`).join(', ')}`);
    if (a && inUi && visible(a)) {
      if (isText(a)) {
        // Champ rempli (au clavier) : Ⓐ envoie. Vide : Ⓐ agit dans le village.
        if (a.value.trim()) {
          const form = a.form ?? a.closest('form');
          if (form) return form.requestSubmit();
          return;
        }
      } else if (a instanceof HTMLSelectElement) {
        a.selectedIndex = (a.selectedIndex + 1) % a.options.length;
        a.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      } else return a.click();
    }
    if (!this.hooks.playing()) return;
    if (this.hooks.arranging()) this.hooks.arrangeClick();
    else this.hooks.interact();
  }

  private cancel() {
    const a = document.activeElement as HTMLElement | null;
    if (a?.closest('#hud')) {
      a.blur();
      document.getElementById('hud-menu')?.classList.remove('open');
      return;
    }
    if (this.hooks.playing()) this.hooks.back();
  }

  private toggleHud() {
    const a = document.activeElement;
    const hud = document.getElementById('hud');
    if (!hud) return;
    if (a && hud.contains(a)) return this.cancel();
    // Petit écran : les boutons de droite sont rangés dans le menu ☰.
    const first = this.items(hud)[0];
    if (first) this.focus(first);
  }

  /** LB / RB : sélection dans le panneau ouvert suivant (ou la barre du haut). */
  private cycle(step: number) {
    const hud = document.getElementById('hud');
    const roots = [...this.openPanels(), ...(hud && !hud.hidden ? [hud] : [])];
    if (!roots.length) return;
    const a = document.activeElement;
    const i = roots.findIndex((r) => a && r.contains(a));
    const next = roots[(i < 0 ? (step > 0 ? 0 : roots.length - 1) : i + step + roots.length) % roots.length];
    const first = this.items(next)[0];
    if (first) this.focus(first);
  }
}
