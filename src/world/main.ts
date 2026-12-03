import { Configuration, ConversationsApi, InboxApi, OrganizationsApi } from '@breign/client';
import { BreignService, describeError } from '../breign/BreignService';
import { breignConfig, CALLBACK_PATH, isSignedIn, revokeLogin, startLogin } from '../breign/oauth';
import { adoptSharedOrg, closeForeignSession, DEFAULT_API_URL, loadSettings, saveSettings, type AppSettings } from '../settings';
import { Chat } from './chat';
import { DEMO_AGENTS, DEMO_RESOURCES } from './demo';
import { ActivityTracker } from './activity';
import { Villager, Walker, type AgentInfo, type DutyPlace, type Visit } from './entities';
import { Actions } from './actions';
import { portrait, runButton, showAgent, showMeeting, type CardContext } from './agentcard';
import { DemoLife } from './demolife';
import { Journal } from './journal';
import { BreignLife, OrgLife, type Duty, type LifeEvent } from './life';
import type { Spot } from './map';
import { canRotate, HALLS, HallMap, InteriorMap, Room, VillageMap, type BuildingId, type HallKind, type Station, type TileMap } from './map';
import { Arranger, loadArrangement, saveArrangement } from './arrange';
import { Gamepads } from './gamepad';
import { Renderer } from './render';
import { loadResources, NO_RESOURCES, toolVariant, type OrgResources, type Resource } from './resources';
import { ResourcePanel } from './respanel';
import { charSheet, lookFromId } from './sprites';
import { getTheme, hallDisplayName, initTheme, isCyber, isStarWars, setTheme, themeInfo, WORLD_THEMES, type WorldTheme } from './theme';

/**
 * /world : le village. On se connecte à une organisation Breign (même session que l'avatar),
 * ses agents deviennent des villageois qui vaquent à leurs occupations (simulation dans le
 * navigateur seulement), et l'on discute avec eux comme avec les personnages d'un jeu.
 */

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

initTheme();
let settings: AppSettings = adoptSharedOrg(loadSettings());
/** Aménagement choisi par l'utilisateur (bâtiments déplacés, habitants), gardé dans le navigateur. */
const arrangement = loadArrangement();
const village = new VillageMap(arrangement.buildings);
/** Un intérieur par maison, sur sa propre carte. */
const interiors = village.houses.map((h) => new InteriorMap(h));
/** La maison de l'utilisateur : il y apparaît, devant sa porte et sa boîte aux lettres. */
const home = new InteriorMap(village.home);
/** Bâtiments des ressources : vides jusqu'au chargement des ressources de l'organisation. */
let halls = village.halls.map((h) => new HallMap(h, []));
let resources: OrgResources = NO_RESOURCES;
const rooms = (): Room[] => [...interiors, home, ...halls];
/** Éléments de la boîte de réception à traiter (drapeau de la boîte aux lettres). */
let inboxTodo = 0;
const canvas = $<HTMLCanvasElement>('game');
const renderer = new Renderer(canvas, village);
const player = new Walker(lookFromId(`player:${settings.account?.userId ?? 'moi'}`), ...village.spawn, village);
player.speed = 3.4;
player.facing = 'down';
let villagers: Villager[] = [];
let chat: Chat | undefined;
let playing = false;
let target: Villager | undefined;
let hover: Villager | undefined;
/** Agent vers qui l'on marche pour lui parler (clic). */
let walkingTo: Villager | undefined;
/** Porte ou paillasson vers lequel on marche pour entrer ou sortir (clic). */
let walkingToDoor: Room | 'exit' | undefined;
/** Poste de ressource vers lequel on marche pour le consulter (clic). */
let walkingToStation: Station | undefined;
/** On marche vers la boîte aux lettres pour l'ouvrir (clic). */
let walkingToMailbox = false;
/** Poste à portée, et poste survolé. */
let station: Station | undefined;
let hoverStation: Station | undefined;
let hoverMailbox = false;
let panel: ResourcePanel | undefined;
let tracker: ActivityTracker | undefined;
const arranger = new Arranger(village, (layout) => {
  arrangement.buildings = layout;
  saveArrangement(arrangement);
  afterRelayout();
});
let orgId: string | undefined;
/** La vie réelle de l'organisation (lue dans Breign, ou scénario de démo). */
let life: OrgLife | undefined;
let journal: Journal | undefined;
let actions: Actions | undefined;
/** Agent suivi par la caméra (la vue quitte le joueur). */
let following: Villager | undefined;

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
  $<HTMLInputElement>('apiUrl').value = settings.basePath === DEFAULT_API_URL ? '' : settings.basePath;
  $<HTMLInputElement>('apiUrl').placeholder = `par défaut : ${DEFAULT_API_URL}`;
  const id = (settings.oauthClientId ?? '').trim();
  $('org-summary').textContent = id ? `client ${id.length > 12 ? `${id.slice(0, 12)}…` : id}` : 'à renseigner';
  $('org-callback').textContent = `${location.origin}${CALLBACK_PATH}`;
  $<HTMLDetailsElement>('org-box').open = !id && location.hostname !== '127.0.0.1';
}

/** API et client OAuth saisis sur l'écran d'accueil ; un autre client = une autre organisation. */
function readOrg() {
  const next = { ...settings };
  for (const k of ['oauthClientId', 'oauthClientSecret', 'oauthResource'] as const) next[k] = $<HTMLInputElement>(k).value.trim();
  next.basePath = $<HTMLInputElement>('apiUrl').value.trim().replace(/\/$/, '') || DEFAULT_API_URL;
  settings = closeForeignSession(next);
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

/** Lien `/world?apiUrl=…&clientId=…&resource=…` : la configuration de l'organisation, sans le secret. */
$('share-org').addEventListener('click', () => {
  readOrg();
  const url = new URL('/world', location.origin);
  if (settings.basePath !== DEFAULT_API_URL) url.searchParams.set('apiUrl', settings.basePath);
  if (settings.oauthClientId) url.searchParams.set('clientId', settings.oauthClientId);
  if (settings.oauthResource) url.searchParams.set('resource', settings.oauthResource);
  const done = (ok: boolean) => (ok ? status('Lien de partage copié.', true) : prompt('Lien de partage', url.toString()));
  navigator.clipboard?.writeText(url.toString()).then(() => done(true), () => done(false)) ?? done(false);
});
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
  if (chat && !isSignedIn(settings)) return location.reload(); // démo : retour à l'accueil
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
      .map((a) => ({ id: a.id, name: a.name || 'Agent', description: a.description, role: a.role, picture: a.profilePicture, organisationId: a.organisationId, kbIds: a.knowledgeBaseIds }));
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
  villagers = agents.map((a, i) => new Villager(a, village, homeOf(a.id, i)));
  orgId = agents.find((a) => a.organisationId)?.organisationId;
  chat = new Chat(s);
  chat.onClose = (v) => v.endTalk();
  chat.onRead = () => void refreshOverview();
  tracker = new ActivityTracker(s);
  tracker.skip = (id) => Boolean(villagers.find((v) => v.agent.id === id)?.thinking);
  tracker.onTools = (id, names) => {
    const v = villagers.find((x) => x.agent.id === id);
    if (v) for (const n of names) v.useTool(n, resolveTool(v, n));
  };
  chat.onTools = (v, tools, key) => tracker?.feed(v.agent.id, key, tools);
  panel = new ResourcePanel(s, () => villagers);
  panel.onAgent = (v) => summonAndTalk(v);
  panel.orgId = orgId;
  panel.onInboxCount = (n) => setInbox(n);
  if (!s) setInbox(2);
  startLife(s);
  if (!s) applyResources(DEMO_RESOURCES);
  else if (orgId) {
    const kbs = new Map(agents.map((a) => [a.id, a.kbIds ?? []]));
    loadResources(s, orgId, agents.map((a) => a.id), kbs)
      .then(applyResources)
      .catch((e) => console.warn('[world] ressources indisponibles', e));
  }
  $('village-name').textContent = name;
  $('roster-count').textContent = `(${villagers.length})`;
  $('title').hidden = true;
  $('hud').hidden = false;
  playing = true;
  canvas.focus();
  if (s && orgId) {
    void refreshInbox();
    setInterval(() => void refreshInbox(), 30_000);
    // L'aperçu est relu plus souvent quand un agent répond, pour suivre ses outils en direct.
    const loop = async () => {
      const busy = await refreshOverview();
      setTimeout(() => void loop(), busy ? 6_000 : 30_000);
    };
    void loop();
  }
  if (!sessionStorage.getItem('breign-world:help')) {
    sessionStorage.setItem('breign-world:help', '1');
    $('help').hidden = false;
    setTimeout(() => ($('help').hidden = true), 9000);
  }
}

/** Non-lus, réponses en cours et questions en attente, agent par agent (aperçu du chat Breign). */
async function refreshOverview(): Promise<boolean> {
  if (!orgId || !isSignedIn(settings)) return false;
  try {
    const list = await new ConversationsApi(new Configuration(breignConfig(settings))).getAgentChatOverview(orgId, 3);
    const byId = new Map(list.map((e) => [e.agentId, e]));
    let busy = false;
    for (const v of villagers) {
      const e = byId.get(v.agent.id);
      v.status = { unread: e?.totalUnreadCount ?? e?.unreadCount ?? 0, generating: Boolean(e?.isGenerating), pending: e?.pendingHumanRequests ?? 0 };
      if (!e?.isGenerating) continue;
      busy = true;
      // Réponse en cours (lancée ici ou ailleurs) : on suit ses appels d'outils.
      const sessions = (e.recentSessions ?? []).filter((x) => x.isGenerating).map((x) => x.id);
      for (const id of sessions.length ? sessions : [e.conversationId]) void tracker?.watch(v.agent.id, id);
    }
    return busy;
  } catch (e) {
    console.warn('[world] aperçu des conversations indisponible', e);
    return false;
  }
}

// ---------------------------------------------------------------- Outils appelés en direct
const norm = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Poste correspondant à un outil appelé par un agent. Le statut d'un message donne le nom de la
 * fonction appelée (`create_pull_request`, `mcp__github__…`), pas l'identifiant de l'outil : on
 * cherche le nom de l'outil de la forge dedans (ceux de l'agent d'abord), puis on reconnaît
 * quelques familles (recherche dans une base, tickets, fichiers, automatisations).
 */
function resolveTool(v: Villager, name: string): Visit | undefined {
  const n = norm(name), flat = n.replace(/ /g, ''), words = new Set(n.split(' '));
  const hall = (k: HallKind) => halls.find((h) => h.kind === k);
  const mine = (k: HallKind) => v.visits.find((x) => x.hall.kind === k);
  const forge = hall('forge');
  if (forge) {
    const tools = [...resources.tools].sort((a, b) => Number(b.agents.includes(v.agent.id)) - Number(a.agents.includes(v.agent.id)));
    const hit =
      tools.find((t) => name.includes(t.id)) ??
      tools.find((t) => {
        const tn = norm(t.name).replace(/ /g, '');
        return tn.length >= 3 && flat.includes(tn);
      }) ??
      tools.find((t) => norm(t.name).split(' ').some((w) => w.length >= 4 && words.has(w)));
    if (hit) return { hall: forge, ref: hit.id, name: hit.name };
  }
  const family = (k: HallKind, re: RegExp) => {
    if (!re.test(n)) return;
    const h = hall(k);
    const first = itemsOf(k)[0];
    return mine(k) ?? (h && first ? { hall: h, ref: first.id, name: first.name } : undefined);
  };
  return (
    family('library', /knowledge|\bkb\b|rag|document search|search doc/) ??
    family('workspace', /ticket|project|board|kanban/) ??
    family('warehouse', /artifact|artefact|workspace file|file/) ??
    family('townhall', /schedul|automation|cron|reminder/)
  );
}

// ---------------------------------------------------------------- La vie réelle de l'organisation
const seenKey = () => `breign-world:lastSeen:${orgId ?? 'demo'}`;

function startLife(s: AppSettings | null) {
  const demo = s ? undefined : new DemoLife();
  const src = demo ?? (orgId && s ? new BreignLife(s, orgId) : undefined);
  if (!src) return;
  const ids = new Set(villagers.map((v) => v.agent.id));
  let since = Date.now() - 8 * 36e5;
  if (s) {
    try {
      since = Number(localStorage.getItem(seenKey())) || Date.now();
    } catch {
      since = Date.now();
    }
  }
  life = new OrgLife(src, (id) => ids.has(id), since, demo ? 4_000 : 20_000);
  journal = new Journal(life, (id) => villagers.find((v) => v.agent.id === id)?.agent.name ?? 'un agent');
  actions = new Actions(s, life, demo);
  actions.onChange = () => void refreshInbox();
  journal.onPick = (e) => pickEvent(e);
  life.onDuties = () => applyDuties();
  life.onEvent = (e) => {
    journal?.add(e);
    if (e.fresh) animate(e);
  };
  life.onSpeech = (agentId, text) => villagers.find((v) => v.agent.id === agentId)?.say(`🎙 ${text}`, 7, performance.now() / 1000, true);
  life.onReady = () => {
    const show = () => journal?.welcome(since, inboxTodo);
    if (s) void refreshInbox().then(show);
    else show();
  };
  if (panel) {
    panel.inboxControls = (it, li) => actions?.controls(it, li);
    panel.runControl = (a) => (a.raw.agentId ? runButton(a.raw.agentId, a.raw.agentName ?? 'L’agent', a.id, a.name, cardContext()) : undefined);
  }
  life.start();
  const mark = () => {
    try {
      localStorage.setItem(seenKey(), String(Date.now()));
    } catch {
      /* navigation privée */
    }
  };
  if (s) {
    setInterval(mark, 60_000);
    addEventListener('pagehide', mark);
  }
}

function cardContext(): CardContext {
  return {
    panel: panel!,
    life: life!,
    actions: actions!,
    journal: journal!,
    resources: () => resources,
    settings: isSignedIn(settings) && orgId ? settings : null,
    orgId,
    talk: (v) => summonAndTalk(v),
    follow: (v) => (following === v ? stopFollow() : follow(v)),
    following: () => following,
    meeting: (m) => showMeeting(m, villagers.find((v) => v.agent.id === m.agentId), cardContext()),
    toast: (m) => toast(m, 5000),
  };
}

function openCard(v: Villager) {
  if (!panel || !life) return;
  $('roster').hidden = true;
  journal?.close();
  showAgent(v, cardContext());
}

/** Un endroit du village libre autour d'un point, pour placer plusieurs agents sans qu'ils se marchent dessus. */
function spotsAround(cx: number, cy: number, n: number, ok: (x: number, y: number) => boolean = () => true): Spot[] {
  const out: Spot[] = [];
  for (let r = 1; r < 7 && out.length < n; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
        const x = Math.floor(cx) + dx, y = Math.floor(cy) + dy;
        if (village.isBlocked(x, y) || !ok(x, y) || out.some((s) => s.x === x && s.y === y)) continue;
        out.push({ x, y, face: [cx, cy] });
      }
  return out.sort((a, b) => Math.hypot(a.x + 0.5 - cx, a.y + 0.5 - cy) - Math.hypot(b.x + 0.5 - cx, b.y + 0.5 - cy)).slice(0, n);
}

/** Où se joue l'occupation réelle d'un agent : un poste (espace de travail, mairie) ou un coin du village. */
function placeOf(d: Duty, i: number, group: Villager[]): DutyPlace {
  const hallOf = (k: HallKind) => halls.find((h) => h.kind === k);
  const station = (k: HallKind, ref?: string, name = '') => {
    const h = hallOf(k);
    return h && ref && h.station(ref) ? { hall: h, ref, name } : undefined;
  };
  if (d.kind === 'ticket' || d.kind === 'blocked') {
    const visit = station('workspace', d.projectId, d.ticket?.title ?? '');
    if (visit) return { d, visit };
    const h = hallOf('workspace');
    if (h) return { d, spot: spotsAround(h.house.doorTile[0] + 0.5, h.house.doorTile[1] + 0.5, group.length + 1)[i + 1] };
  }
  if (d.kind === 'automation') {
    const visit = station('townhall', d.taskId, d.label);
    if (visit) return { d, visit };
    const h = hallOf('townhall');
    if (h) return { d, spot: spotsAround(h.house.doorTile[0] + 0.5, h.house.doorTile[1] + 0.5, group.length + 1)[i + 1] };
  }
  if (d.kind === 'waiting' || d.kind === 'held') {
    // Devant chez vous : il attend votre réponse, à côté de la boîte aux lettres.
    const [hx, hy] = village.home.doorTile;
    const mb = village.mailbox;
    const list = spotsAround(hx + 0.5, hy + 0.5, group.length + 2, (x, y) => !(x === hx && y === hy) && !(x === mb.x && y === mb.y));
    return { d, spot: list[i] };
  }
  if (d.kind === 'meeting') {
    // Réunion autour du puits, au centre de la place.
    return { d, spot: spotsAround(30, 30, group.length + 4)[i] };
  }
  return { d };
}

/** Chaque agent rejoint son occupation réelle (la plus urgente), ou reprend sa vie. */
function applyDuties() {
  if (!life) return;
  const groups = new Map<string, Villager[]>();
  const first = new Map<Villager, Duty>();
  for (const v of villagers) {
    const d = life.duties.get(v.agent.id)?.[0];
    if (!d) continue;
    first.set(v, d);
    const key = d.kind === 'held' ? 'waiting' : `${d.kind}:${d.kind === 'ticket' || d.kind === 'blocked' ? d.projectId : d.kind === 'automation' ? d.taskId : ''}`;
    (groups.get(key) ?? groups.set(key, []).get(key)!).push(v);
  }
  for (const v of villagers) {
    const d = first.get(v);
    if (!d) {
      v.setDuty(undefined);
      continue;
    }
    const key = d.kind === 'held' ? 'waiting' : `${d.kind}:${d.kind === 'ticket' || d.kind === 'blocked' ? d.projectId : d.kind === 'automation' ? d.taskId : ''}`;
    const group = groups.get(key)!;
    v.setDuty(placeOf(d, group.indexOf(v), group));
  }
}

let meetSlot = 0;
/** Ce qui vient de se passer, joué dans le village : bulles, et les agents qui se parlent se rejoignent. */
function animate(e: LifeEvent) {
  const v = villagers.find((x) => x.agent.id === e.agentId);
  if (!v) return;
  const now = performance.now() / 1000;
  if (e.kind === 'exchange') {
    const o = villagers.find((x) => x.agent.id === e.otherId);
    // Déjà en rendez-vous (plusieurs mentions dans un même message) : une bulle suffit, personne n'attend seul.
    const busy = (x: Villager) => x.state === 'talk' || Boolean(x.encounter && x.encounter.until > now);
    if (!o || o === v || busy(v) || busy(o)) return void v.say(`💬 @${o?.agent.name ?? '…'}`, 5, now, true);
    // Un coin de la place, un peu à l'écart du puits : chacun son tour.
    const pairs = (village.spots.plaza ?? []).filter((s) => Math.hypot(s.x - 29.5, s.y - 29.5) > 3 && (village.spots.plaza ?? []).some((t) => t.x === s.x + 1 && t.y === s.y));
    if (!pairs.length) return void v.say(`💬 @${o.agent.name}`, 5, now, true);
    const a = pairs[meetSlot++ % pairs.length];
    const b = { x: a.x + 1, y: a.y };
    const text = e.detail ? `@${o.agent.name} ${e.detail.replace(/^@\S+\s*/, '')}` : `@${o.agent.name} …`;
    v.meet({ other: o, spot: { x: a.x, y: a.y }, until: now + 28, text });
    o.meet({ other: v, spot: b, until: now + 28, text: '👍' });
    return;
  }
  const icon: Partial<Record<LifeEvent['kind'], string>> = { comment: '🗨', report: '📄', question: '❓', approval: '✋', ticket: '📋', automation: e.icon, state: e.icon, meeting: e.icon, action: e.icon };
  const t = icon[e.kind];
  if (t) v.say(t, 4, now, true);
}

/** Clic dans la gazette : on montre l'agent (la caméra le suit) et sa fiche, ou la réunion. */
function pickEvent(e: LifeEvent) {
  const v = villagers.find((x) => x.agent.id === e.agentId);
  if (e.meetingId) {
    const m = life?.meetings.find((x) => x.id === e.meetingId);
    if (m) {
      journal?.close();
      if (v) follow(v);
      return showMeeting(m, v, cardContext());
    }
  }
  if (!v) return;
  follow(v);
  openCard(v);
}

// ---------------------------------------------------------------- Suivre un agent des yeux
function follow(v: Villager) {
  following = v;
  $('roster').hidden = true;
  $('follow').hidden = false;
  $('follow-face').replaceChildren(portrait(v, 30));
  $('follow-name').textContent = v.agent.name;
}

function stopFollow() {
  if (!following) return;
  following = undefined;
  $('follow').hidden = true;
}

$('follow-stop').addEventListener('click', () => stopFollow());
$('follow-card').addEventListener('click', () => following && openCard(following));
$('journal-btn').addEventListener('click', () => {
  $('roster').hidden = true;
  if (!journal?.open) panel?.close();
  journal?.toggle();
});
$('welcome-close').addEventListener('click', () => ($('welcome').hidden = true));
$('welcome-open').addEventListener('click', () => {
  $('welcome').hidden = true;
  panel?.close();
  journal?.show();
});

function talkTo(v: Villager) {
  if (!chat) return;
  walkingTo = undefined;
  player.path = [];
  if (v.where === player.where) {
    player.faceTowards(v.x, v.y);
    v.startTalk(player.x, player.y);
  }
  void chat.show(v);
  $('roster').hidden = true;
}

/** Ouvre la discussion et fait venir l'agent jusqu'à vous. */
function summonAndTalk(v: Villager) {
  $('roster').hidden = true;
  talkTo(v);
  if (v.where === player.where && Math.hypot(v.x - player.x, v.y - player.y) < 1.6) return;
  // Il vient vous rejoindre pendant que la discussion est ouverte.
  if (v.summon(player.where, player.x, player.y, () => chat?.villager === v && v.startTalk(player.x, player.y))) v.say('!', 2);
  else toast(`${v.agent.name} ne trouve pas de chemin jusqu’à vous : la discussion reste ouverte.`);
}

// ---------------------------------------------------------------- Boîte aux lettres
function setInbox(n: number) {
  inboxTodo = n;
  village.mailbox.variant = n ? 1 : 0;
}

async function refreshInbox() {
  if (!orgId || !isSignedIn(settings)) return;
  try {
    const c = await new InboxApi(new Configuration(breignConfig(settings))).getInboxCount(orgId);
    setInbox(c.todo ?? 0);
  } catch (e) {
    console.warn('[world] boîte de réception indisponible', e);
  }
}

function mailboxAt(cx: number, cy: number) {
  if (player.where !== village) return false;
  const o = village.mailbox, s = renderer.scale;
  const [x, y] = renderer.worldToScreen(o.x + 0.5, o.y + 0.5);
  return cx > x - 9 * s && cx < x + 9 * s && cy > y - 26 * s && cy < y + 4 * s;
}

function nearMailbox() {
  const o = village.mailbox;
  return player.where === village && Math.hypot(o.x + 0.5 - player.x, o.y + 0.5 - player.y) < 1.5;
}

function openInbox() {
  walkingToMailbox = false;
  player.path = [];
  player.faceTowards(village.mailbox.x + 0.5, village.mailbox.y + 0.5);
  panel?.showInbox();
}

// ---------------------------------------------------------------- Bâtiments des ressources
/** Ressources de chaque bâtiment : une ressource, un poste. */
function itemsOf(kind: HallKind): Resource[] {
  const r = resources;
  return kind === 'forge' ? r.tools : kind === 'library' ? r.kbs : kind === 'townhall' ? r.automations : kind === 'warehouse' ? r.stocks : r.projects;
}

function variantOf(x: Resource, i: number) {
  switch (x.kind) {
    case 'tool': return toolVariant(x.type);
    case 'automation': return x.raw.status !== 'active' ? 2 : String(x.raw.lastRun?.status) === 'error' ? 3 : 0;
    case 'stock': return x.items.length < 3 ? 0 : x.items.length < 8 ? 1 : 2;
    default: return i;
  }
}

/** Un établi par outil, un pupitre par base, un panneau par automatisation, etc. */
function applyResources(res: OrgResources) {
  resources = res;
  const old = halls;
  halls = village.halls.map((h) => new HallMap(h, itemsOf(h.kind as HallKind).map((x, i) => ({ id: x.id, name: x.name, variant: variantOf(x, i) }))));
  // Qui était dans l'ancienne salle se retrouve devant sa porte.
  for (const v of villagers) if (old.includes(v.where as HallMap)) v.exit();
  if (old.includes(player.where as HallMap)) {
    const m = halls[old.indexOf(player.where as HallMap)];
    setMap(m, m.spawn[0], m.spawn[1] - 0.6, 'up');
  }
  for (const v of villagers)
    v.visits = halls.flatMap((hall) => itemsOf(hall.kind).filter((x) => x.agents.includes(v.agent.id)).map((x) => ({ hall, ref: x.id, name: x.name })));
  const n = (k: number, one: string, many: string) => `${k} ${k > 1 ? many : one}`;
  applyDuties();
  $('res-count').textContent = [n(res.projects.length, 'projet', 'projets'), n(res.tools.length, 'outil', 'outils'), n(res.kbs.length, 'base', 'bases'), n(res.automations.length, 'automatisation', 'automatisations')].join(' · ');
}

function resourceOf(st: Station): Resource | undefined {
  const m = player.where;
  return m instanceof HallMap ? itemsOf(m.kind).find((r) => r.id === st.ref) : undefined;
}

function openStation(st: Station) {
  const r = resourceOf(st);
  if (!r || !panel) return;
  walkingToStation = undefined;
  walkingToMailbox = false;
  player.path = [];
  player.faceTowards(st.obj.x + 0.5, st.obj.y + 0.5);
  panel.show(r);
}

/** Poste tout proche du joueur, dans la forge ou la bibliothèque. */
function nearStation(): Station | undefined {
  const m = player.where;
  if (!(m instanceof HallMap)) return;
  let best: Station | undefined, bestD = 1.25;
  for (const st of m.stations) {
    const d = Math.hypot(st.obj.x + 0.5 - player.x, st.obj.y + 0.5 - player.y);
    if (d < bestD) [best, bestD] = [st, d];
  }
  return best;
}

function stationAt(cx: number, cy: number): Station | undefined {
  const m = player.where;
  if (!(m instanceof HallMap)) return;
  const s = renderer.scale;
  return m.stations.find((st) => {
    const [x, y] = renderer.worldToScreen(st.obj.x + 0.5, st.obj.y + 0.5);
    return cx > x - 12 * s && cx < x + 12 * s && cy > y - 24 * s && cy < y + 6 * s;
  });
}

const STATION_VERB: Record<Resource['kind'], string> = { tool: 'Examiner l’outil', kb: 'Consulter', automation: 'Lire l’automatisation', stock: 'Voir les fichiers de', project: 'Voir le projet' };

function hallLabel(h: HallMap) {
  const n = h.stations.length, info = HALLS[h.kind];
  return `Entrer dans ${hallDisplayName(h.kind, info.name)} · ${n} ${n > 1 ? info.unit[1] : info.unit[0]}`;
}

// ---------------------------------------------------------------- Aménagement du village
/** Maison d'un agent : celle choisie dans l'aménagement, sinon la répartition par défaut. */
function homeOf(agentId: string, i: number) {
  const n = arrangement.residents[agentId];
  return interiors[n !== undefined && n < interiors.length ? n : i % interiors.length];
}

/** Après un réaménagement : sol recalculé, personnages remis sur une case libre. */
function afterRelayout() {
  renderer.refreshMap(village);
  for (const w of [player, ...villagers]) {
    if (w.where !== village) continue;
    w.path = [];
    if (!village.isBlocked(...w.tile)) continue;
    const free = nearestFree(w.tile);
    if (free) [w.x, w.y] = [free[0] + 0.5, free[1] + 0.5];
  }
  walkingTo = undefined;
  walkingToDoor = undefined;
  walkingToStation = undefined;
  walkingToMailbox = false;
  renderArrange();
}

function nearestFree([tx, ty]: [number, number]): [number, number] | undefined {
  for (let r = 1; r < 8; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx++) if (!village.isBlocked(tx + dx, ty + dy)) return [tx + dx, ty + dy];
  return undefined;
}

function buildingName(id: BuildingId): string {
  if (id === 'home') return 'Votre maison';
  if (id in HALLS) {
    const n = hallDisplayName(id as HallKind, HALLS[id as HallKind].name);
    return n.charAt(0).toUpperCase() + n.slice(1);
  }
  const who = residents(interiors[Number(id.split(':')[1])]);
  if (!who.length) return 'Maison libre';
  const names = who.length > 2 ? `${who.slice(0, 2).join(', ')}…` : who.join(' et ');
  return /^[aeiouyhàâäéèêëîïôöûü]/i.test(names) ? `Maison d’${names}` : `Maison de ${names}`;
}

function arrangeLabels() {
  return [...village.buildings].map(([id, b]) => ({
    x: b.doorTile[0] + 0.5,
    y: b.doorTile[1] + 0.5,
    text: buildingName(id),
    focus: id === arranger.picked,
  }));
}

function openArrange() {
  if (!(player.where === village)) return toast('Sortez dans le village pour l’aménager.', 3500);
  chat?.close();
  panel?.close();
  $('roster').hidden = true;
  $('help').hidden = true;
  arranger.start([player.x, player.y]);
  $('arrange').hidden = false;
  $('arrange-btn').setAttribute('aria-pressed', 'true');
  renderArrange();
}

function closeArrange() {
  arranger.stop();
  $('arrange').hidden = true;
  $('arrange-btn').setAttribute('aria-pressed', 'false');
  canvas.style.cursor = '';
}

/** Panneau de l'éditeur : bâtiment choisi, porte, habitants. */
function renderArrange() {
  if ($('arrange').hidden) return;
  const id = arranger.picked;
  const box = $('arrange-picked');
  box.replaceChildren();
  if (!id) {
    const p = document.createElement('p');
    p.className = 'sub';
    p.textContent = 'Cliquez un bâtiment pour le prendre, puis cliquez l’endroit où le poser.';
    box.append(p);
    return;
  }
  const h = document.createElement('h3');
  h.textContent = buildingName(id);
  const hint = document.createElement('p');
  hint.className = 'sub';
  hint.textContent = arranger.carrying
    ? 'Cliquez où le poser (vert : possible). Échap : annuler.'
    : 'Cliquez ailleurs sur le bâtiment pour le reprendre.';
  box.append(h, hint);
  if (canRotate(id)) {
    const rot = document.createElement('button');
    rot.type = 'button';
    rot.className = 'btn';
    rot.textContent = '↻ Tourner la porte (R)';
    rot.addEventListener('click', () => {
      if (!arranger.rotate()) toast('La porte ne peut pas donner de ce côté ici.', 3000);
      renderArrange();
    });
    box.append(rot);
  }
  if (!id.startsWith('house:')) return;
  const n = Number(id.split(':')[1]);
  const room = interiors[n];
  const t = document.createElement('h4');
  t.textContent = 'Habitants';
  const list = document.createElement('ul');
  list.className = 'arrange-agents';
  if (!villagers.length) {
    const li = document.createElement('li');
    li.className = 'sub';
    li.textContent = 'Les agents apparaîtront une fois connecté.';
    list.append(li);
  }
  for (const v of [...villagers].sort((a, b) => a.agent.name.localeCompare(b.agent.name, 'fr'))) {
    const li = document.createElement('li');
    const label = document.createElement('label');
    const cb = document.createElement('input');
    cb.type = 'checkbox';
    cb.checked = v.home === room;
    // Un agent habite toujours quelque part : on le déménage en le cochant dans une autre maison.
    cb.disabled = cb.checked;
    cb.title = cb.checked ? 'Pour le déménager, cochez-le dans une autre maison.' : '';
    cb.addEventListener('change', () => {
      v.home = room;
      arrangement.residents[v.agent.id] = n;
      saveArrangement(arrangement);
      renderArrange();
    });
    const name = document.createElement('span');
    name.textContent = v.agent.name;
    label.append(cb, name);
    if (v.home !== room) {
      const where = document.createElement('small');
      where.textContent = ` · ${buildingName(village.idOf(v.home.house)!)}`;
      label.append(where);
    }
    li.append(label);
    list.append(li);
  }
  box.append(t, list);
}

$('arrange-btn').addEventListener('click', () => ($('arrange').hidden ? openArrange() : closeArrange()));
$('arrange-close').addEventListener('click', () => closeArrange());
$('arrange-done').addEventListener('click', () => closeArrange());
$('arrange-reset').addEventListener('click', () => {
  if (!confirm('Remettre les bâtiments à leur place d’origine et la répartition des habitants par défaut ?')) return;
  arrangement.residents = {};
  villagers.forEach((v, i) => (v.home = homeOf(v.agent.id, i)));
  arranger.reset();
});

// ---------------------------------------------------------------- Maisons : entrer, sortir
function residents(home: Room) {
  return villagers.filter((v) => v.home === home).map((v) => v.agent.name);
}

/** Bâtiment dont le joueur se tient devant la porte. */
function doorHere(): Room | undefined {
  if (player.where !== village) return;
  const [x, y] = player.tile;
  return rooms().find((m) => m.house.doorTile[0] === x && m.house.doorTile[1] === y);
}

function onExit() {
  const m = player.where;
  if (!(m instanceof Room)) return false;
  return m.isExit(...player.tile);
}

function goInside(m: Room) {
  setMap(m, m.spawn[0], m.spawn[1] - 0.6, 'up');
}

function goOutside() {
  const m = player.where;
  if (!(m instanceof Room)) return;
  const [dx, dy] = m.house.doorTile;
  setMap(village, dx + 0.5, dy + 0.5, 'down');
}

function setMap(m: TileMap, x: number, y: number, facing: Walker['facing']) {
  player.where = m;
  [player.x, player.y] = [x, y];
  player.path = [];
  player.facing = facing;
  walkingTo = undefined;
  walkingToDoor = undefined;
  walkingToStation = undefined;
  walkingToMailbox = false;
  keys.clear();
  $('roster').hidden = true;
  panel?.close();
}

// ---------------------------------------------------------------- Commandes
const keys = new Set<string>();
const MOVE: Record<string, [number, number]> = {
  KeyW: [-1, -1], ArrowUp: [-1, -1],
  KeyS: [1, 1], ArrowDown: [1, 1],
  KeyA: [-1, 1], ArrowLeft: [-1, 1],
  KeyD: [1, -1], ArrowRight: [1, -1],
};

function interact() {
  if (target) return talkTo(target);
  if (station) return openStation(station);
  if (nearMailbox()) return openInbox();
  const door = doorHere();
  if (door) return goInside(door);
  if (onExit()) return goOutside();
}

addEventListener('keydown', (e) => {
  if (!playing) return;
  const t = e.target as HTMLElement;
  if (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT') return;
  // Bouton ou lien qui a le focus (fiches, gazette…) : Entrée et Espace l'activent, pas le village.
  if ((e.code === 'Enter' || e.code === 'Space' || e.code === 'NumpadEnter') && t.closest('button, a, [contenteditable]')) return;
  if (e.key !== 'Escape' && !(e.code in MOVE) && t.closest('#res, #journal, #welcome, #chat, #roster, #follow')) return;
  if (arranger.active) {
    if (e.code in MOVE) {
      keys.add(e.code);
      e.preventDefault();
    } else if (e.code === 'KeyR') {
      if (arranger.picked && !arranger.rotate()) toast('La porte ne peut pas donner de ce côté ici.', 3000);
      renderArrange();
    } else if (e.key === 'Escape') back();
    return;
  }
  if (e.code in MOVE) {
    keys.add(e.code);
    stopFollow();
    player.path = [];
    walkingTo = undefined;
    walkingToDoor = undefined;
    walkingToStation = undefined;
  walkingToMailbox = false;
    e.preventDefault();
  } else if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') {
    e.preventDefault();
    interact();
  } else if (e.key === 'Escape') back();
});

/** Échap (ou Ⓑ) : ferme ce qui est au-dessus, un cran à la fois. */
function back() {
  if (arranger.active) {
    if (arranger.carrying || arranger.picked) arranger.drop();
    else closeArrange();
    renderArrange();
  } else if (!$('welcome').hidden) $('welcome').hidden = true;
  else if (following) stopFollow();
  else if (journal?.open) journal.close();
  else if (!$('roster').hidden || !$('help').hidden) {
    $('roster').hidden = true;
    $('help').hidden = true;
  } else if (panel?.open) panel.close();
  else chat?.close();
}
addEventListener('keyup', (e) => keys.delete(e.code));

// Manette : elle s'ajoute au clavier, à la souris et au tactile (voir gamepad.ts).
const pad = new Gamepads({
  playing: () => playing,
  arranging: () => arranger.active,
  interact: () => (following ? openCard(following) : interact()),
  back,
  roster: () => $('roster-btn').click(),
  journal: () => $('journal-btn').click(),
  help: () => $('help-btn').click(),
  zoom: (step) => (renderer.scale = Math.max(2, Math.min(6, renderer.scale + step))),
  arrangeClick: () => {
    // Le centre de la vue fait office de curseur.
    const [fx, fy] = arranger.focus;
    arranger.hoverTile = [Math.floor(fx), Math.floor(fy)];
    if (arranger.carrying && !arranger.ghost()?.ok) toast('Pas ici : il faut de l’herbe libre (ni route, ni eau, ni autre bâtiment) et une porte qu’un chemin peut rejoindre.', 4000);
    arranger.click(fx, fy);
    renderArrange();
  },
  arrangeRotate: () => {
    if (arranger.picked && !arranger.rotate()) toast('La porte ne peut pas donner de ce côté ici.', 3000);
    renderArrange();
  },
  toast: (msg) => toast(msg, 7000),
});
addEventListener('blur', () => keys.clear());

function villagerAt(cx: number, cy: number) {
  let best: Villager | undefined, bestD = Infinity;
  const map = following?.where ?? player.where;
  for (const v of villagers) {
    if (v.where !== map) continue;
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
  if (arranger.active) {
    if (arranger.panMove(e.clientX, e.clientY, renderer.scale)) return;
    const [wx, wy] = renderer.screenToWorld(e.clientX, e.clientY);
    arranger.hoverTile = [Math.floor(wx), Math.floor(wy)];
    canvas.style.cursor = arranger.carrying ? 'grabbing' : arranger.buildingAt(wx, wy) ? 'grab' : 'move';
    return;
  }
  hover = villagerAt(e.clientX, e.clientY);
  if (following) {
    hoverStation = undefined;
    hoverMailbox = false;
    canvas.style.cursor = hover ? 'pointer' : '';
    return;
  }
  hoverStation = hover ? undefined : stationAt(e.clientX, e.clientY);
  hoverMailbox = !hover && mailboxAt(e.clientX, e.clientY);
  canvas.style.cursor = hover || hoverStation || hoverMailbox ? 'pointer' : '';
});
canvas.addEventListener('pointerdown', (e) => {
  if (!playing) return;
  if (arranger.active) {
    // Sur un bâtiment (ou en en portant un) : clic. Ailleurs : on fait glisser la vue.
    const [wx, wy] = renderer.screenToWorld(e.clientX, e.clientY);
    if (arranger.carrying || arranger.buildingAt(wx, wy)) {
      arranger.hoverTile = [Math.floor(wx), Math.floor(wy)];
      if (arranger.carrying && !arranger.ghost()?.ok) toast('Pas ici : il faut de l’herbe libre (ni route, ni eau, ni autre bâtiment) et une porte qu’un chemin peut rejoindre.', 4000);
      arranger.click(wx, wy);
      renderArrange();
    } else {
      arranger.panStart(e.clientX, e.clientY);
      canvas.setPointerCapture(e.pointerId);
    }
    return;
  }
  $('roster').hidden = true;
  (document.activeElement as HTMLElement | null)?.blur?.();
  const v = villagerAt(e.clientX, e.clientY);
  walkingTo = undefined;
  walkingToDoor = undefined;
  walkingToStation = undefined;
  walkingToMailbox = false;
  // Clic sur un agent : sa fiche (ce qu'il fait vraiment, et de quoi agir). Tout près : on lui parle.
  if (v) {
    if (!following && v.where === player.where && Math.hypot(v.x - player.x, v.y - player.y) < 1.6) return talkTo(v);
    if (life) return openCard(v);
    walkingTo = v;
    walkNear(v);
    return;
  }
  // En suivant un agent, un clic ailleurs ramène la vue sur vous.
  if (following) return stopFollow();
  // Clic sur la boîte aux lettres : on y va, puis la boîte de réception s'ouvre.
  if (mailboxAt(e.clientX, e.clientY)) {
    if (nearMailbox()) return openInbox();
    const o = village.mailbox;
    if (player.goTo(village, o.x - 1, o.y) || player.goTo(village, o.x, o.y + 1)) walkingToMailbox = true;
    return;
  }
  // Clic sur un poste (établi, pupitre…) : on y va, puis la fiche s'ouvre.
  const st = stationAt(e.clientX, e.clientY);
  if (st) {
    if (Math.hypot(st.obj.x + 0.5 - player.x, st.obj.y + 0.5 - player.y) < 1.6) return openStation(st);
    if (player.goTo(player.where, st.spot.x, st.spot.y)) walkingToStation = st;
    return;
  }
  const map = player.where;
  const [wx, wy] = renderer.screenToWorld(e.clientX, e.clientY);
  const tx = Math.floor(wx), ty = Math.floor(wy);
  // Clic sur une maison : on va à sa porte, puis on entre.
  if (map === village) {
    const house = rooms().find((m) => tx >= m.house.x && tx < m.house.x + 3 && ty >= m.house.y && ty < m.house.y + 3);
    if (house) {
      if (doorHere() === house) return goInside(house);
      if (player.goTo(map, ...house.house.doorTile)) walkingToDoor = house;
      return;
    }
  } else if (map instanceof Room && Math.abs(tx - map.exit[0]) <= 1 && ty >= map.exit[1]) {
    if (onExit()) return goOutside();
    if (player.goTo(map, ...map.exit)) walkingToDoor = 'exit';
    return;
  }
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
  for (const [dx, dy] of options) if (player.goTo(player.where, tx + dx, ty + dy)) return;
}

canvas.addEventListener('pointerup', () => {
  if (!arranger.active) return;
  // Simple clic dans le vide : on relâche la sélection.
  if (arranger.panEnd() === 'click' && arranger.picked) {
    arranger.picked = undefined;
    renderArrange();
  }
});

addEventListener(
  'wheel',
  (e) => {
    if (!playing || (e.target as HTMLElement).closest('.chat, .roster, .help, .res')) return;
    renderer.scale = Math.max(2, Math.min(6, renderer.scale + (e.deltaY < 0 ? 1 : -1)));
  },
  { passive: true },
);

// Liste des agents : ouvre la discussion et fait venir l'agent.
$('roster-btn').addEventListener('click', () => {
  const panel = $('roster');
  panel.hidden = !panel.hidden;
  $('help').hidden = true;
  if (!panel.hidden) {
    renderRoster();
    $<HTMLInputElement>('roster-search').focus();
  }
});
$('roster-close').addEventListener('click', () => ($('roster').hidden = true));
$('roster-search').addEventListener('input', () => renderRoster());
$('roster-search').addEventListener('keydown', (e) => {
  e.stopPropagation();
  if (e.key === 'Escape') $('roster').hidden = true;
  if (e.key === 'Enter') ($('roster-list').querySelector('button') as HTMLButtonElement | null)?.click();
});
// Petit écran : les boutons de droite passent dans un menu.
function closeMenu() {
  $('hud-menu').classList.remove('open');
  $('menu-btn').setAttribute('aria-expanded', 'false');
}
$('menu-btn').addEventListener('click', (e) => {
  e.stopPropagation();
  const open = $('hud-menu').classList.toggle('open');
  $('menu-btn').setAttribute('aria-expanded', String(open));
});
$('hud-menu').addEventListener('click', (e) => {
  if ((e.target as HTMLElement).closest('button, a')) closeMenu();
});
addEventListener('pointerdown', (e) => {
  if (!(e.target as HTMLElement).closest('#hud-menu, #menu-btn')) closeMenu();
});
// Au toucher, l'invite en bas de l'écran fait l'action (parler, entrer, ouvrir…).
$('prompt').addEventListener('click', () => interact());

$('help-btn').addEventListener('click', () => {
  $('help').hidden = !$('help').hidden;
  $('roster').hidden = true;
});
$('res-btn').addEventListener('click', () =>
  toast(
    isCyber()
      ? 'Au nord de la place : le cyber-labo (outils), le datacenter (bases de connaissance), la tour de contrôle (automatisations) et le cyber-bar (projets). Au sud : le dépôt cargo (fichiers produits) et votre appartement, avec son terminal de messagerie.'
      : isStarWars()
        ? 'Au nord de la place : l’atelier droïde (outils), les archives Jedi (bases de connaissance), le poste de commandement (automatisations) et la cantina (projets). Au sud : le hangar cargo (fichiers produits) et votre ferme d’humidité, avec son droïde de messagerie Holonet.'
        : 'Au nord de la place : la forge (outils), la bibliothèque (bases de connaissance), la mairie (automatisations) et l’espace de travail (projets). Au sud : l’entrepôt (fichiers produits) et votre maison, avec sa boîte aux lettres.',
    9000,
  ),
);
$('help-close').addEventListener('click', () => ($('help').hidden = true));

function syncThemeUI() {
  const t = themeInfo(getTheme());
  $('theme-btn').textContent = `${t.icon} ${t.short}`;
  $('village-flag').textContent = t.icon;
  document.querySelectorAll<HTMLButtonElement>('[data-theme-opt]').forEach((btn) => {
    btn.setAttribute('aria-pressed', String(btn.dataset.themeOpt === t.id));
  });
}

function applyTheme(next: WorldTheme) {
  if (next === getTheme()) return;
  setTheme(next);
  renderer.invalidateTheme();
  syncThemeUI();
  if (!$('roster').hidden) renderRoster();
  if (!$('arrange').hidden) renderArrange();
}

document.querySelectorAll<HTMLButtonElement>('[data-theme-opt]').forEach((btn) => {
  btn.addEventListener('click', () => applyTheme(btn.dataset.themeOpt as WorldTheme));
});
$('theme-btn').addEventListener('click', () => {
  const idx = WORLD_THEMES.findIndex((t) => t.id === getTheme());
  const next = WORLD_THEMES[(idx + 1) % WORLD_THEMES.length].id;
  applyTheme(next);
  toast(`Skin activé : ${themeInfo(next).icon} ${themeInfo(next).label}`, 3000);
});
syncThemeUI();

function renderRoster() {
  const ul = $('roster-list');
  const q = $<HTMLInputElement>('roster-search').value.trim().toLowerCase();
  ul.replaceChildren();
  const sorted = [...villagers]
    .filter((v) => !q || `${v.agent.name} ${v.agent.role ?? ''} ${v.agent.description ?? ''}`.toLowerCase().includes(q))
    .sort((a, b) => b.status.unread - a.status.unread || Number(Boolean(b.real)) - Number(Boolean(a.real)) || a.agent.name.localeCompare(b.agent.name, 'fr'));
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
    if (v.status.unread) {
      const b = document.createElement('span');
      b.className = 'badge';
      b.textContent = `✉ ${v.status.unread}`;
      who.append(b);
    }
    const what = document.createElement('span');
    what.className = 'what';
    what.textContent = v.agent.role ? `${v.agent.role} · ${v.label}` : `${v.label} (${v.place})`;
    if (v.real) {
      who.dataset.real = v.real;
      who.title = 'Activité réelle en cours';
    }
    btn.append(face, who, what);
    btn.addEventListener('click', () => summonAndTalk(v));
    li.append(btn);
    ul.append(li);
  }
}

// ---------------------------------------------------------------- Boucle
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

function blockedAt(map: TileMap, x: number, y: number) {
  const r = 0.22;
  return (
    map.isBlocked(Math.floor(x - r), Math.floor(y - r)) ||
    map.isBlocked(Math.floor(x + r), Math.floor(y - r)) ||
    map.isBlocked(Math.floor(x - r), Math.floor(y + r)) ||
    map.isBlocked(Math.floor(x + r), Math.floor(y + r))
  );
}

function updatePlayer(dt: number) {
  const map = player.where;
  let vx = 0, vy = 0;
  for (const k of keys) {
    const m = MOVE[k];
    if (m) [vx, vy] = [vx + m[0], vy + m[1]];
  }
  // Stick : la vitesse suit l'inclinaison (le clavier, lui, marche toujours au pas normal).
  let pace = 1;
  if (!vx && !vy && (pad.walk[0] || pad.walk[1])) {
    [vx, vy] = pad.walk;
    pace = Math.max(0.35, Math.hypot(vx, vy));
  }
  if (vx || vy) {
    const len = Math.hypot(vx, vy);
    const step = (player.speed * dt * pace) / len;
    const nx = player.x + vx * step, ny = player.y + vy * step;
    const bx = blockedAt(map, nx, player.y), by = blockedAt(map, player.x, ny);
    if (!bx) player.x = nx;
    if (!by) player.y = ny;
    player.faceDir(vx, vy);
    player.moving = true;
    player.anim += dt;
    // Pousser contre la porte : on entre ; contre le bas du paillasson : on sort.
    const door = doorHere();
    if (door && ((door.house.door === 'y' && vy < 0 && by) || (door.house.door === 'x' && vx < 0 && bx))) return goInside(door);
    if (onExit() && vy > 0 && by) return goOutside();
  } else if (player.path.length) {
    player.follow(dt);
  } else player.moving = false;

  if (walkingToDoor && !player.path.length) {
    const d = walkingToDoor;
    walkingToDoor = undefined;
    if (d === 'exit' && onExit()) goOutside();
    else if (d instanceof Room && doorHere() === d) goInside(d);
  }
  if (walkingToStation && !player.path.length) {
    const st = walkingToStation;
    walkingToStation = undefined;
  walkingToMailbox = false;
    if (Math.hypot(st.obj.x + 0.5 - player.x, st.obj.y + 0.5 - player.y) < 1.8) openStation(st);
  }
  if (walkingToMailbox && !player.path.length) {
    walkingToMailbox = false;
    if (nearMailbox()) openInbox();
  }
  if (walkingTo) {
    if (walkingTo.where !== player.where) walkingTo = undefined;
    else if (Math.hypot(walkingTo.x - player.x, walkingTo.y - player.y) < 1.5) talkTo(walkingTo);
    else if (!player.path.length) walkNear(walkingTo);
  }
}

function nearest(): Villager | undefined {
  let best: Villager | undefined, bestD = 1.7;
  for (const v of villagers) {
    if (v.where !== player.where || v.state === 'summoned') continue;
    const d = Math.hypot(v.x - player.x, v.y - player.y);
    if (d < bestD) [best, bestD] = [v, d];
  }
  return best;
}

let lastPrompt: string | null = null;
function showPrompt(text: string | null) {
  const key = pad.active ? 'A' : 'E';
  if (text && `${key}${text}` === lastPrompt) return;
  if (!text && lastPrompt === null) return;
  lastPrompt = text && `${key}${text}`;
  const prompt = $('prompt');
  if (!text) return void (prompt.hidden = true);
  prompt.hidden = false;
  prompt.replaceChildren();
  const k = document.createElement('kbd');
  k.textContent = key;
  k.classList.toggle('pad-a', pad.active);
  prompt.append(k, document.createTextNode(` ${text}`));
}

let last = performance.now();
let rosterTick = 0;
function frame(now: number) {
  const dt = Math.max(0, Math.min(0.05, (now - last) / 1000));
  last = now;
  const t = now / 1000;
  pad.poll(now, dt);
  if (playing && arranger.active) {
    let vx = 0, vy = 0;
    for (const k of keys) {
      const m = MOVE[k];
      if (m) [vx, vy] = [vx + m[0], vy + m[1]];
    }
    if (vx || vy) arranger.nudge(vx / Math.hypot(vx, vy), vy / Math.hypot(vx, vy), dt);
    else if (pad.walk[0] || pad.walk[1]) {
      arranger.nudge(...pad.walk, dt);
      arranger.hoverTile = [Math.floor(arranger.focus[0]), Math.floor(arranger.focus[1])];
    }
    for (const v of villagers) v.update(dt, t, player);
    showPrompt(null);
  } else if (playing) {
    if (pad.walk[0] || pad.walk[1]) {
      // Comme une touche de marche : on reprend la main sur le trajet et la vue.
      if (following) stopFollow();
      player.path = [];
      walkingTo = undefined;
      walkingToDoor = undefined;
      walkingToStation = undefined;
      walkingToMailbox = false;
    }
    updatePlayer(dt);
    for (const v of villagers) v.update(dt, t, player);
    // L'agent en discussion reste tourné vers vous tant que vous êtes près de lui.
    const talking = chat?.villager;
    if (talking && talking.state === 'talk' && (talking.where !== player.where || Math.hypot(talking.x - player.x, talking.y - player.y) > 3.5)) talking.endTalk();
    target = nearest();
    station = target ? undefined : nearStation();
    if (panel?.open && player.where instanceof HallMap && !player.path.length && !keys.size && !pad.walk[0] && !pad.walk[1]) {
      // La fiche se ferme quand on s'éloigne du poste.
      const st = panel.current && player.where.station(panel.current.id);
      if (st && Math.hypot(st.obj.x + 0.5 - player.x, st.obj.y + 0.5 - player.y) > 3) panel.close();
    }
    if (following) {
      $('follow-what').textContent = `${following.label} · ${following.place}`;
      showPrompt(null);
    } else if (target && target === talking) showPrompt(null);
    else if (station) showPrompt(`${STATION_VERB[resourceOf(station)?.kind ?? 'kb']} « ${station.obj.label} »`);
    else if (nearMailbox()) showPrompt(inboxTodo ? `Relever le courrier · ${inboxTodo} à traiter` : 'Ouvrir la boîte de réception');
    else if (target) showPrompt(`Parler à ${target.agent.name}${target.agent.role ? ` · ${target.agent.role}` : ''}`);
    else {
      const door = doorHere();
      if (door) {
        const who = residents(door);
        if (door instanceof HallMap) showPrompt(hallLabel(door));
        else if (door === home) showPrompt('Rentrer chez vous');
        else showPrompt(who.length ? `Entrer chez ${who.length > 3 ? `${who.slice(0, 3).join(', ')}…` : who.join(', ')}` : 'Entrer');
      } else showPrompt(onExit() ? 'Sortir' : null);
    }
    if (!$('roster').hidden && (rosterTick += dt) > 1) {
      rosterTick = 0;
      if (document.activeElement?.id !== 'roster-search' || !$<HTMLInputElement>('roster-search').value) renderRoster();
    }
  }
  if (following && !villagers.includes(following)) stopFollow();
  const mail = { obj: village.mailbox, count: inboxTodo, focus: !following && (hoverMailbox || (!target && nearMailbox())) };
  const edit = arranger.active && player.where === village;
  const picked = edit && arranger.picked && !arranger.carrying ? village.buildings.get(arranger.picked) : undefined;
  renderer.render(
    {
      map: following?.where ?? player.where,
      player,
      villagers,
      view: following ? [following.x, following.y] : undefined,
      followed: following,
      target: edit ? undefined : target,
      hover: edit ? undefined : hover,
      station: edit ? undefined : (hoverStation ?? station)?.obj,
      mail,
      time: t,
      night: nightFactor(),
      ...(edit
        ? {
            focus: arranger.focus,
            ghost: arranger.ghost(),
            picked,
            lifted: arranger.carrying && arranger.picked ? village.buildings.get(arranger.picked) : undefined,
            labels: arrangeLabels(),
          }
        : {}),
    },
    dt,
  );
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

Object.assign(window, { world: { get life() { return life; }, follow, village, arranger, interiors, get halls() { return halls; }, get resources() { return resources; }, player, get villagers() { return villagers; }, renderer, goInside, goOutside } });
