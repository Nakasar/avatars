import { Configuration, OrganizationsApi } from '@breign/client';
import { BreignService, describeError } from '../breign/BreignService';
import { breignConfig, CALLBACK_PATH, clearSession, isSignedIn, revokeLogin, sessionClientId, startLogin } from '../breign/oauth';
import { loadSettings, saveSettings, type AppSettings } from '../settings';
import { Dialogue } from './dialogue';
import { DEMO_AGENTS } from './demo';
import { Villager, Walker, type AgentInfo } from './entities';
import { VillageMap } from './map';
import { Renderer } from './render';
import { charSheet, lookFromId } from './sprites';

/**
 * /world : le village. On se connecte à une organisation Breign (même session que l'avatar),
 * ses agents deviennent des villageois qui vaquent à leurs occupations (simulation dans le
 * navigateur seulement), et l'on discute avec eux comme avec les personnages d'un jeu.
 */

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

let settings: AppSettings = loadSettings();
const map = new VillageMap();
const canvas = $<HTMLCanvasElement>('game');
const renderer = new Renderer(canvas, map);
const player = new Walker(lookFromId(`player:${settings.account?.userId ?? 'moi'}`), ...map.spawn);
player.speed = 3.4;
player.facing = 'up';
let villagers: Villager[] = [];
let dialogue: Dialogue | undefined;
let playing = false;
let target: Villager | undefined;
let hover: Villager | undefined;
/** Villageois vers qui l'on marche pour lui parler (clic). */
let walkingTo: Villager | undefined;

// ---------------------------------------------------------------- Écran d'accueil et connexion
function toast(msg: string, ms = 6000) {
  const el = $('toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout((toast as { t?: number }).t);
  (toast as { t?: number }).t = window.setTimeout(() => (el.hidden = true), ms);
}

function status(msg: string, ok = false) {
  const el = $('title-status');
  el.textContent = msg;
  el.classList.toggle('ok', ok);
}

function renderTitle() {
  const signedIn = isSignedIn(settings);
  $('title-out').hidden = signedIn;
  $('title-in').hidden = !signedIn;
  $('account-name').textContent = settings.account ? settings.account.email || settings.account.keyName : 'clé API personnelle';
  for (const k of ['oauthClientId', 'oauthClientSecret', 'oauthResource', 'apiKey'] as const) $<HTMLInputElement>(k).value = settings[k] ?? '';
  const id = (settings.oauthClientId ?? '').trim();
  $('org-summary').textContent = id ? `client ${id.length > 12 ? `${id.slice(0, 12)}…` : id}` : 'à renseigner';
  $('org-callback').textContent = `${location.origin}${CALLBACK_PATH}`;
  $<HTMLDetailsElement>('org-box').open = !id && location.hostname !== '127.0.0.1';
}

/** Client OAuth saisi sur l'écran d'accueil ; un autre client = une autre organisation. */
function readOrg() {
  const next = { ...settings };
  for (const k of ['oauthClientId', 'oauthClientSecret', 'oauthResource'] as const) next[k] = $<HTMLInputElement>(k).value.trim();
  const session = sessionClientId();
  if (session && session !== (next.oauthClientId || 'breign-cli')) {
    clearSession();
    if (next.account?.kind === 'oidc') next.account = undefined;
  }
  settings = next;
  saveSettings(settings);
}

async function login() {
  readOrg();
  try {
    // Retour sur /callback (page de l'avatar), qui ramène ici une fois la session ouverte.
    await startLogin(settings);
  } catch (e) {
    status(await describeError(e));
  }
}

$('login').addEventListener('click', () => void login());
$('use-key').addEventListener('click', () => {
  const key = $<HTMLInputElement>('apiKey').value.trim();
  if (!key) return;
  settings = { ...settings, apiKey: key, account: undefined };
  saveSettings(settings);
  renderTitle();
  void enter();
});
$('enter').addEventListener('click', () => void enter());
$('demo').addEventListener('click', () => start(DEMO_AGENTS, 'Village de démonstration', null));

async function logout() {
  await revokeLogin(settings.basePath, settings.apiKey, settings.account);
  settings = { ...settings, apiKey: '', account: undefined };
  saveSettings(settings);
  location.reload();
}
$('logout-title').addEventListener('click', () => void logout());
$('logout').addEventListener('click', () => {
  if (dialogue && !isSignedIn(settings)) return location.reload(); // démo : retour à l'accueil
  void logout();
});

/** Agents de l'organisation connectée, puis entrée dans le village. */
async function enter() {
  status('Le village se prépare…', true);
  ($('enter') as HTMLButtonElement).disabled = true;
  try {
    const breign = new BreignService(settings);
    const list = await breign.listAgents();
    const agents: AgentInfo[] = list
      .filter((a) => a.isActivated !== false)
      .map((a) => ({ id: a.id, name: a.name || 'Agent', description: a.description, role: a.role, picture: a.profilePicture }));
    if (!agents.length) {
      status('Aucun agent dans cette organisation : le village est vide pour l’instant.');
      return;
    }
    let name = 'Village';
    const orgId = list[0]?.organisationId;
    if (orgId) {
      try {
        const org = await new OrganizationsApi(new Configuration(breignConfig(settings))).getOrganizationById(orgId);
        if (org.name) name = `Village · ${org.name}`;
      } catch {
        /* nom facultatif */
      }
    }
    start(agents, name, settings);
  } catch (e) {
    status(await describeError(e));
  } finally {
    ($('enter') as HTMLButtonElement).disabled = false;
  }
}

// ---------------------------------------------------------------- Le village
function start(agents: AgentInfo[], name: string, s: AppSettings | null) {
  villagers = agents.map((a, i) => new Villager(a, map.houses[i % map.houses.length], map));
  dialogue = new Dialogue(s);
  dialogue.onClose = (v) => v.endTalk();
  $('village-name').textContent = name;
  $('roster-count').textContent = `(${villagers.length})`;
  $('title').hidden = true;
  $('hud').hidden = false;
  playing = true;
  canvas.focus();
  if (!sessionStorage.getItem('breign-world:help')) {
    sessionStorage.setItem('breign-world:help', '1');
    $('help').hidden = false;
    setTimeout(() => ($('help').hidden = true), 9000);
  }
}

function talkTo(v: Villager) {
  if (!dialogue) return;
  walkingTo = undefined;
  player.path = [];
  player.faceTowards(v.x, v.y);
  v.startTalk(player.x, player.y);
  dialogue.show(v);
  $('roster').hidden = true;
}

// ---------------------------------------------------------------- Commandes
const keys = new Set<string>();
const MOVE: Record<string, [number, number]> = {
  KeyW: [-1, -1], ArrowUp: [-1, -1],
  KeyS: [1, 1], ArrowDown: [1, 1],
  KeyA: [-1, 1], ArrowLeft: [-1, 1],
  KeyD: [1, -1], ArrowRight: [1, -1],
};

addEventListener('keydown', (e) => {
  if (!playing) return;
  const t = e.target as HTMLElement;
  if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA') return;
  if (dialogue?.open) {
    if (e.key === 'Escape') dialogue.close();
    return;
  }
  if (e.code in MOVE) {
    keys.add(e.code);
    player.path = [];
    walkingTo = undefined;
    e.preventDefault();
  } else if ((e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') && target) {
    e.preventDefault();
    talkTo(target);
  } else if (e.key === 'Escape') {
    $('roster').hidden = true;
    $('help').hidden = true;
  }
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => keys.clear());

function villagerAt(cx: number, cy: number) {
  let best: Villager | undefined, bestD = Infinity;
  for (const v of villagers) {
    if (v.hidden) continue;
    const [x, y] = renderer.worldToScreen(v.x, v.y);
    const s = renderer.scale;
    if (cx < x - 9 * s || cx > x + 9 * s || cy < y - 26 * s || cy > y + 2 * s) continue;
    const d = Math.abs(cy - (y - 12 * s)) + Math.abs(cx - x);
    if (d < bestD) [best, bestD] = [v, d];
  }
  return best;
}

canvas.addEventListener('pointermove', (e) => {
  if (!playing) return;
  hover = villagerAt(e.clientX, e.clientY);
});
canvas.addEventListener('pointerdown', (e) => {
  if (!playing) return;
  if (dialogue?.open) return dialogue.close();
  $('roster').hidden = true;
  const v = villagerAt(e.clientX, e.clientY);
  if (v) {
    if (Math.hypot(v.x - player.x, v.y - player.y) < 1.6) return talkTo(v);
    walkingTo = v;
    walkNear(v);
    return;
  }
  walkingTo = undefined;
  const [wx, wy] = renderer.screenToWorld(e.clientX, e.clientY);
  const tx = Math.floor(wx), ty = Math.floor(wy);
  if (!player.goTo(map, tx, ty)) {
    // Obstacle cliqué : la case libre la plus proche.
    for (let r = 1; r <= 2; r++)
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) if (player.goTo(map, tx + dx, ty + dy)) return;
  }
});

function walkNear(v: Villager) {
  const [tx, ty] = v.tile;
  const options = [[0, 0], [1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, -1]];
  for (const [dx, dy] of options) if (player.goTo(map, tx + dx, ty + dy)) return;
}

addEventListener(
  'wheel',
  (e) => {
    if (!playing || (e.target as HTMLElement).closest('.dialog, .roster, .help')) return;
    renderer.scale = Math.max(2, Math.min(6, renderer.scale + (e.deltaY < 0 ? 1 : -1)));
  },
  { passive: true },
);

// Habitants : liste, et rappel auprès du joueur.
$('roster-btn').addEventListener('click', () => {
  const panel = $('roster');
  panel.hidden = !panel.hidden;
  $('help').hidden = true;
  if (!panel.hidden) renderRoster();
});
$('roster-close').addEventListener('click', () => ($('roster').hidden = true));
$('help-btn').addEventListener('click', () => {
  $('help').hidden = !$('help').hidden;
  $('roster').hidden = true;
});
$('help-close').addEventListener('click', () => ($('help').hidden = true));

function renderRoster() {
  const ul = $('roster-list');
  ul.replaceChildren();
  const sorted = [...villagers].sort((a, b) => a.agent.name.localeCompare(b.agent.name, 'fr'));
  for (const v of sorted) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    const face = document.createElement('canvas');
    face.width = 16;
    face.height = 16;
    face.getContext('2d')!.drawImage(charSheet(v.look).frames.down[0], 0, 0, 16, 16, 0, 0, 16, 16);
    const who = document.createElement('span');
    who.className = 'who';
    who.textContent = v.agent.name;
    const what = document.createElement('span');
    what.className = 'what';
    what.textContent = v.label;
    btn.append(face, who, what);
    btn.addEventListener('click', () => {
      $('roster').hidden = true;
      if (Math.hypot(v.x - player.x, v.y - player.y) < 1.6) return talkTo(v);
      if (v.state === 'talk') return;
      if (!v.summon(map, player.x, player.y, () => talkTo(v))) toast(`${v.agent.name} ne trouve pas de chemin jusqu’à vous.`);
      else v.say('!', 2);
    });
    li.append(btn);
    ul.append(li);
  }
}

// ---------------------------------------------------------------- Boucle de jeu
function nightFactor() {
  const q = new URLSearchParams(location.search).get('time');
  if (q === 'night') return 1;
  if (q === 'dusk') return 0.55;
  if (q === 'day') return 0;
  const d = new Date();
  const h = d.getHours() + d.getMinutes() / 60;
  if (h >= 8 && h <= 18) return 0;
  if (h > 18 && h < 21) return (h - 18) / 3;
  if (h >= 5 && h < 8) return 1 - (h - 5) / 3;
  return 1;
}

function blockedAt(x: number, y: number) {
  const r = 0.22;
  return (
    map.isBlocked(Math.floor(x - r), Math.floor(y - r)) ||
    map.isBlocked(Math.floor(x + r), Math.floor(y - r)) ||
    map.isBlocked(Math.floor(x - r), Math.floor(y + r)) ||
    map.isBlocked(Math.floor(x + r), Math.floor(y + r))
  );
}

function updatePlayer(dt: number) {
  if (dialogue?.open) {
    player.moving = false;
    return;
  }
  let vx = 0, vy = 0;
  for (const k of keys) {
    const m = MOVE[k];
    if (m) [vx, vy] = [vx + m[0], vy + m[1]];
  }
  if (vx || vy) {
    const len = Math.hypot(vx, vy);
    const step = (player.speed * dt) / len;
    const nx = player.x + vx * step, ny = player.y + vy * step;
    if (!blockedAt(nx, player.y)) player.x = nx;
    if (!blockedAt(player.x, ny)) player.y = ny;
    player.faceDir(vx, vy);
    player.moving = true;
    player.anim += dt;
  } else if (player.path.length) {
    player.follow(dt);
  } else player.moving = false;

  if (walkingTo) {
    if (walkingTo.hidden) walkingTo = undefined;
    else if (Math.hypot(walkingTo.x - player.x, walkingTo.y - player.y) < 1.5) talkTo(walkingTo);
    else if (!player.path.length) walkNear(walkingTo);
  }
}

function nearest(): Villager | undefined {
  let best: Villager | undefined, bestD = 1.7;
  for (const v of villagers) {
    if (v.hidden || v.state === 'summoned') continue;
    const d = Math.hypot(v.x - player.x, v.y - player.y);
    if (d < bestD) [best, bestD] = [v, d];
  }
  return best;
}

let last = performance.now();
let rosterTick = 0;
function frame(now: number) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const t = now / 1000;
  if (playing) {
    updatePlayer(dt);
    for (const v of villagers) v.update(dt, t, map, player);
    target = dialogue?.open ? dialogue.villager : nearest();
    const prompt = $('prompt');
    if (target && !dialogue?.open) {
      prompt.hidden = false;
      prompt.innerHTML = '';
      const k = document.createElement('kbd');
      k.textContent = 'E';
      prompt.append(k, document.createTextNode(` Parler à ${target.agent.name} · ${target.label}`));
    } else prompt.hidden = true;
    if (!$('roster').hidden && (rosterTick += dt) > 1) {
      rosterTick = 0;
      renderRoster();
    }
  }
  renderer.render({ map, player, villagers, target, hover, time: t, night: nightFactor() }, dt);
  requestAnimationFrame(frame);
}

// ---------------------------------------------------------------- Démarrage
async function boot() {
  const err = sessionStorage.getItem('breign-world:error');
  if (err) {
    sessionStorage.removeItem('breign-world:error');
    status(err);
  }
  renderTitle();
  const q = new URLSearchParams(location.search);
  if (q.get('demo') === '1') return start(DEMO_AGENTS, 'Village de démonstration', null);
  if (q.get('login') === '1') {
    // Reprise après la bascule localhost → 127.0.0.1 (développement local).
    q.delete('login');
    history.replaceState(null, '', `${location.pathname}${q.size ? `?${q}` : ''}`);
    if (!isSignedIn(settings)) return void login();
  }
  if (isSignedIn(settings)) await enter();
}

requestAnimationFrame(frame);
void boot();

Object.assign(window, { world: { map, player, get villagers() { return villagers; }, renderer } });
