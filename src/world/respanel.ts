import { Configuration, InboxApi, KnowledgeApi, ScheduledTasksApi, TicketsApi, ToolsApi, type InboxItemUio, type TaskScheduleUio } from '@breign/client';
import { describeError } from '../breign/BreignService';
import { breignConfig } from '../breign/oauth';
import type { AppSettings } from '../settings';
import { DEMO_FILES, DEMO_INBOX } from './demo';
import type { Villager } from './entities';
import { toolTypeLabel, type AutomationRes, type KbRes, type ProjectRes, type Resource, type StockRes, type ToolRes } from './resources';
import { charSheet } from './sprites';

/**
 * Fiche d'une ressource de l'organisation, ouverte depuis son poste dans la forge ou la
 * bibliothèque : ce qu'elle est, quels agents s'en servent, et (lecture seule) son activité
 * récente ou son contenu.
 */
export class ResourcePanel {
  private readonly el = el('res');
  private readonly body = el('res-body');
  current?: Resource;
  /** La boîte de réception est affichée (boîte aux lettres). */
  inbox = false;
  orgId?: string;
  /** Après lecture de la boîte de réception : nombre d'éléments à traiter. */
  onInboxCount?: (n: number) => void;
  /** Clic sur un agent de la fiche : ouvrir la discussion avec lui. */
  onAgent?: (v: Villager) => void;
  private seq = 0;
  /** Boutons d'action sous un élément de la boîte de réception (répondre, valider…). */
  inboxControls?: (it: InboxItemUio, li: HTMLElement) => void;
  /** Bouton « Lancer maintenant » d'une automatisation. */
  runControl?: (a: AutomationRes) => HTMLElement | undefined;

  constructor(private settings: AppSettings | null, private villagers: () => Villager[]) {
    el('res-close').addEventListener('click', () => this.close());
  }

  get open() {
    return !this.el.hidden;
  }

  close() {
    this.el.hidden = true;
    this.current = undefined;
    this.inbox = false;
    this.seq++;
  }

  /** Ouvre le panneau pour un autre contenu (fiche d'agent, réunion) : son corps, et de quoi savoir s'il est toujours affiché. */
  frame(icon: string | HTMLElement, name: string, kind: string, dataKind: string) {
    this.current = undefined;
    this.inbox = false;
    const seq = this.head('', name, kind, dataKind);
    if (typeof icon === 'string') el('res-icon').textContent = icon;
    else el('res-icon').replaceChildren(icon);
    return { body: this.body, alive: () => this.alive(seq) };
  }

  private head(icon: string, name: string, kind: string, dataKind: string) {
    const seq = ++this.seq;
    this.el.hidden = false;
    this.el.dataset.kind = dataKind;
    el('res-icon').textContent = icon;
    el('res-name').textContent = name;
    el('res-kind').textContent = kind;
    this.body.replaceChildren();
    return seq;
  }

  show(r: Resource) {
    this.inbox = false;
    this.current = r;
    const [icon, kind] =
      r.kind === 'tool' ? ['🔨', `Outil · ${toolTypeLabel(r.type)}`]
      : r.kind === 'kb' ? ['📖', 'Base de connaissance']
      : r.kind === 'automation' ? ['⏰', 'Automatisation']
      : r.kind === 'stock' ? ['📦', `Fichiers du projet · ${r.items.length}`]
      : ['📋', `Projet${r.raw.key ? ` · ${r.raw.key}` : ''}`];
    const seq = this.head(icon, r.name, kind, r.kind);
    if (r.kind === 'tool') this.tool(r, seq);
    else if (r.kind === 'kb') this.kb(r, seq);
    else if (r.kind === 'automation') this.automation(r, seq);
    else if (r.kind === 'stock') this.stock(r);
    else this.project(r, seq);
  }

  // ------------------------------------------------------------------ Automatisation (mairie)
  private automation(a: AutomationRes, seq: number) {
    const t = a.raw;
    const facts = document.createElement('dl');
    facts.className = 'res-facts';
    fact(facts, 'État', t.status === 'active' ? 'active' : t.status === 'paused' ? 'en pause' : 'terminée');
    fact(facts, 'Déclencheur', String(t.trigger) === 'schedule' ? 'planning' : String(t.trigger) === 'gitlab' ? 'événement GitLab' : 'webhook');
    if (t.schedule) fact(facts, 'Planning', schedule(t.schedule, t.timezone));
    if (t.nextRunAt) fact(facts, 'Prochaine', when(new Date(t.nextRunAt).toISOString()));
    if (t.lastRun) fact(facts, 'Dernière', `${when(new Date(t.lastRun.triggeredAt).toISOString())} · ${outcome(String(t.lastRun.status))}`);
    this.body.append(facts, this.agents(a.agents, 'Confiée à'));
    const run = this.runControl?.(a);
    if (run) this.body.append(run);
    if (t.message) {
      const sec = section('Consigne');
      sec.append(p(t.message.length > 600 ? `${t.message.slice(0, 600)}…` : t.message, 'quote'));
      this.body.append(sec);
    }
    const runs = section('Dernières exécutions');
    this.body.append(runs);
    if (!this.settings || !this.orgId) return void runs.append(p('En démo, pas d’historique d’exécutions.', 'muted'));
    const wait = p('Chargement…', 'muted');
    runs.append(wait);
    new ScheduledTasksApi(new Configuration(breignConfig(this.settings)))
      .listOrganizationAutomationRuns(this.orgId, t.agentId, t.id, undefined, undefined, undefined, 8)
      .then(({ runs: list }) => {
        if (!this.alive(seq)) return;
        wait.remove();
        if (!list?.length) return void runs.append(p('Aucune exécution pour l’instant.', 'muted'));
        const ul = document.createElement('ul');
        ul.className = 'res-list';
        for (const r of list) {
          const li = document.createElement('li');
          const st = String(r.status);
          li.append(row(when(new Date(r.triggeredAt).toISOString()), outcome(st), st === 'success' ? 'ok' : st === 'error' ? 'ko' : 'wait'));
          const meta = r.durationMs != null ? `durée ${Math.round(r.durationMs / 100) / 10} s` : '';
          if (meta) li.append(p(meta, 'muted small'));
          if (r.error) li.append(p(r.error, 'err small'));
          else if (r.reply) li.append(p(r.reply.length > 220 ? `${r.reply.slice(0, 220)}…` : r.reply, 'small'));
          ul.append(li);
        }
        runs.append(ul);
      })
      .catch(async (e) => this.alive(seq) && (wait.textContent = `Historique indisponible : ${await describeError(e)}`));
  }

  // ------------------------------------------------------------------ Fichiers d'un projet (entrepôt)
  private stock(s: StockRes) {
    this.body.append(this.agents(s.agents, 'Déposés par'));
    const sec = section('Fichiers');
    const names = new Map(this.villagers().map((v) => [v.agent.id, v.agent.name]));
    const ul = document.createElement('ul');
    ul.className = 'res-list';
    for (const f of [...s.items].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
      const li = document.createElement('li');
      const head = document.createElement('div');
      head.className = 'res-row';
      const name = document.createElement('button');
      name.type = 'button';
      name.className = 'linkish';
      name.textContent = f.name;
      name.title = 'Télécharger';
      name.addEventListener('click', () => f.ticketId && void this.download(f.ticketId, f.id, name));
      const pill = document.createElement('span');
      pill.className = 'res-pill';
      pill.textContent = mimeLabel(f.mimeType);
      head.append(name, pill);
      const by = String(f.addedBy?.type) === 'agent' && f.addedBy.id ? names.get(f.addedBy.id) ?? 'un agent' : 'vous ou un membre';
      li.append(head, p([f.ticket?.key ? `${f.ticket.key}${f.ticket.title ? ` · ${f.ticket.title}` : ''}` : '', by, when(f.createdAt), size(f.size ?? 0)].filter(Boolean).join(' · '), 'muted small'));
      ul.append(li);
    }
    sec.append(ul);
    this.body.append(sec);
  }

  private async download(ticketId: string, id: string, btn: HTMLButtonElement) {
    if (!this.settings) return void (btn.title = 'Téléchargement indisponible en démo');
    try {
      const { url } = await new TicketsApi(new Configuration(breignConfig(this.settings))).getTicketArtifactDownloadUrl(ticketId, id);
      window.open(url, '_blank', 'noopener');
    } catch (e) {
      btn.title = await describeError(e);
    }
  }

  // ------------------------------------------------------------------ Projet (espace de travail)
  private project(pr: ProjectRes, seq: number) {
    const raw = pr.raw;
    if (raw.description) this.body.append(p(raw.description));
    const c = raw.counts;
    if (c) {
      const counts = document.createElement('div');
      counts.className = 'res-counts';
      for (const [k, label] of [['backlog', 'En attente'], ['todo', 'À faire'], ['doing', 'En cours'], ['review', 'En revue'], ['done', 'Faits']] as const) {
        const d = document.createElement('div');
        const b = document.createElement('b');
        b.textContent = String(c[k] ?? 0);
        d.append(b, document.createTextNode(label));
        counts.append(d);
      }
      this.body.append(counts);
    }
    const at = raw.attention;
    const asks = at ? [[at.questions, 'question'], [at.reviews, 'relecture'], [at.proposals, 'proposition'], [at.goAheads, 'feu vert'], [at.approvals, 'approbation']].filter(([n]) => Number(n) > 0) : [];
    if (asks.length) this.body.append(p(`Vous attend : ${asks.map(([n, w]) => `${n} ${w}${Number(n) > 1 && !String(w).endsWith('t') ? 's' : ''}`).join(', ')}.`, 'attn'));
    const names = new Map(this.villagers().map((v) => [v.agent.id, v.agent.name]));
    if (pr.working.length) {
      const sec = section('À l’œuvre');
      const ul = document.createElement('ul');
      ul.className = 'res-list';
      for (const w of pr.working) {
        const li = document.createElement('li');
        li.append(row(`${names.get(w.agentId) ?? 'Un agent'} · ${w.ticket.key}`, STATE[String(w.state)] ?? String(w.state), String(w.state) === 'blocked' ? 'ko' : String(w.state) === 'working' ? 'ok' : 'wait'));
        li.append(p(w.stateNote || w.ticket.title, 'small'));
        ul.append(li);
      }
      sec.append(ul);
      this.body.append(sec);
    }
    this.body.append(this.agents(pr.agents, 'Agents du projet'));
    const board = section('Tableau');
    this.body.append(board);
    if (!this.settings) return void board.append(p('En démo, pas de tickets à afficher.', 'muted'));
    const wait = p('Chargement…', 'muted');
    board.append(wait);
    new TicketsApi(new Configuration(breignConfig(this.settings)))
      .getProjectBoard(pr.id, 3)
      .then(({ columns }) => {
        if (!this.alive(seq)) return;
        wait.remove();
        const grid = document.createElement('div');
        grid.className = 'res-board';
        for (const col of columns.filter((x) => String(x.status) !== 'backlog')) {
          const d = document.createElement('div');
          const h = document.createElement('h4');
          h.textContent = `${COLUMN[String(col.status)] ?? col.status} (${col.total})`;
          d.append(h);
          for (const t of col.tickets.slice(0, 4)) {
            const card = document.createElement('div');
            card.className = 'res-ticket';
            const who = t.assignees.filter((a) => String(a.type) === 'agent').map((a) => names.get(a.id)).filter(Boolean).join(', ');
            card.append(p(`${t.key} · ${t.title}`, 'small'));
            if (who) card.append(p(who, 'muted small'));
            d.append(card);
          }
          grid.append(d);
        }
        board.append(grid);
      })
      .catch(async (e) => this.alive(seq) && (wait.textContent = `Tableau indisponible : ${await describeError(e)}`));
  }

  // ------------------------------------------------------------------ Boîte de réception (boîte aux lettres)
  showInbox(tab: 'todo' | 'mentions' | 'done' = 'todo') {
    this.current = undefined;
    this.inbox = true;
    const seq = this.head('📬', 'Boîte de réception', 'Ce que vos agents attendent de vous', 'inbox');
    const tabs = document.createElement('div');
    tabs.className = 'res-tabs';
    for (const [k, label] of [['todo', 'À traiter'], ['mentions', 'Mentions'], ['done', 'Traités']] as const) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `chip${k === tab ? ' on' : ''}`;
      b.textContent = label;
      b.addEventListener('click', () => this.showInbox(k));
      tabs.append(b);
    }
    const list = document.createElement('div');
    this.body.append(tabs, list);
    const render = (items: InboxItemUio[]) => {
      if (!this.alive(seq)) return;
      if (tab === 'todo') this.onInboxCount?.(items.length);
      if (!items.length) return void list.replaceChildren(p(tab === 'todo' ? 'Rien à traiter : vos agents ne vous attendent pas.' : 'Rien ici.', 'muted'));
      const byId = new Map(this.villagers().map((v) => [v.agent.id, v]));
      const ul = document.createElement('ul');
      ul.className = 'res-list';
      for (const it of items) {
        const li = document.createElement('li');
        li.append(row(KIND[String(it.kind)] ?? String(it.kind), when(it.createdAt), String(it.kind) === 'question' ? 'wait' : ''));
        li.append(p(it.summary, 'small'));
        const where = [it.project?.name, it.ticket ? `${it.ticket.key} · ${it.ticket.title}` : ''].filter(Boolean).join(' · ');
        if (where) li.append(p(where, 'muted small'));
        const v = String(it.requestedBy?.type) === 'agent' && it.requestedBy.id ? byId.get(it.requestedBy.id) : undefined;
        if (tab === 'todo') this.inboxControls?.(it, li);
        if (v) {
          const b = document.createElement('button');
          b.type = 'button';
          b.className = 'linkish small';
          b.textContent = `Répondre à ${v.agent.name} →`;
          b.addEventListener('click', () => this.onAgent?.(v));
          li.append(b);
        }
        ul.append(li);
      }
      list.replaceChildren(ul);
    };
    if (!this.settings || !this.orgId) return render(tab === 'todo' ? DEMO_INBOX : []);
    list.replaceChildren(p('Chargement…', 'muted'));
    new InboxApi(new Configuration(breignConfig(this.settings)))
      .listInbox(this.orgId, tab, undefined, 1, 30)
      .then(render)
      .catch(async (e) => this.alive(seq) && list.replaceChildren(p(`Boîte de réception indisponible : ${await describeError(e)}`, 'err')));
  }

  private alive(seq: number) {
    return seq === this.seq;
  }

  private agents(ids: string[], verb: string) {
    const sec = section(`${verb} (${ids.length})`);
    const byId = new Map(this.villagers().map((v) => [v.agent.id, v]));
    const list = ids.map((id) => byId.get(id)).filter((v): v is Villager => Boolean(v));
    if (!list.length) sec.append(p('Aucun agent du village pour l’instant.', 'muted'));
    const wrap = document.createElement('div');
    wrap.className = 'res-agents';
    for (const v of list) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'res-agent';
      b.title = `Discuter avec ${v.agent.name}`;
      const face = document.createElement('canvas');
      face.width = 16;
      face.height = 16;
      face.getContext('2d')!.drawImage(charSheet(v.look).frames.down[0], 0, 0, 16, 16, 0, 0, 16, 16);
      b.append(face, document.createTextNode(v.agent.name));
      b.addEventListener('click', () => this.onAgent?.(v));
      wrap.append(b);
    }
    sec.append(wrap);
    return sec;
  }

  // ------------------------------------------------------------------ Outil
  private tool(t: ToolRes, seq: number) {
    if (t.description) this.body.append(p(t.description));
    const facts = document.createElement('dl');
    facts.className = 'res-facts';
    fact(facts, 'Nature', toolTypeLabel(t.type));
    fact(facts, 'Configuré', t.isSetup === false ? 'non, à terminer dans Breign' : 'oui');
    const conn = fact(facts, 'Connexion', this.settings ? '…' : 'connecté (démo)');
    const mcpUrl = t.raw?.mcp && typeof t.raw.mcp === 'object' ? (t.raw.mcp as { url?: string }).url : undefined;
    if (mcpUrl) fact(facts, 'Serveur', mcpUrl);
    this.body.append(facts, this.agents(t.agents, 'Utilisé par'));
    const calls = section('Derniers appels');
    this.body.append(calls);

    if (!this.settings) {
      calls.append(p('En démo, pas de journal d’appels : connectez-vous pour voir l’activité réelle de vos outils.', 'muted'));
      return;
    }
    const api = new ToolsApi(new Configuration(breignConfig(this.settings)));
    api
      .getToolConnectionStatus(t.id)
      .then((s) => this.alive(seq) && (conn.textContent = s.connected ? `connecté${s.scope ? ` (${String(s.scope).toLowerCase() === 'user' ? 'votre compte' : 'organisation'})` : ''}` : 'non connecté'))
      .catch(() => this.alive(seq) && (conn.textContent = 'inconnue'));
    if (!t.type.toLowerCase().includes('mcp')) {
      calls.append(p('Le journal d’appels n’existe que pour les serveurs MCP.', 'muted'));
      return;
    }
    const wait = p('Chargement…', 'muted');
    calls.append(wait);
    api
      .listMcpCallLogs(t.id, undefined, undefined, 10)
      .then(({ logs }) => {
        if (!this.alive(seq)) return;
        wait.remove();
        if (!logs?.length) return void calls.append(p('Aucun appel récent.', 'muted'));
        const names = new Map(this.villagers().map((v) => [v.agent.id, v.agent.name]));
        const ul = document.createElement('ul');
        ul.className = 'res-list';
        for (const l of logs) {
          const li = document.createElement('li');
          const ok = String(l.status).toLowerCase() === 'ok';
          const head = document.createElement('div');
          head.className = 'res-row';
          const what = document.createElement('b');
          what.textContent = l.toolName || l.method || String(l.event);
          const st = document.createElement('span');
          st.className = `res-pill ${ok ? 'ok' : 'ko'}`;
          st.textContent = ok ? 'réussi' : 'échec';
          head.append(what, st);
          const meta = [when(l.createdAt), l.agentId ? names.get(l.agentId) ?? 'un agent' : undefined, l.durationMs != null ? `${l.durationMs} ms` : undefined].filter(Boolean).join(' · ');
          li.append(head, p(meta, 'muted small'));
          if (l.errorMessage) li.append(p(l.errorMessage, 'err small'));
          ul.append(li);
        }
        calls.append(ul);
      })
      .catch(async (e) => this.alive(seq) && (wait.textContent = `Journal indisponible : ${await describeError(e)}`));
  }

  // ------------------------------------------------------------------ Base de connaissance
  private kb(k: KbRes, seq: number) {
    const facts = document.createElement('dl');
    facts.className = 'res-facts';
    if (k.createdAt) fact(facts, 'Créée', when(k.createdAt));
    if (k.updatedAt) fact(facts, 'Mise à jour', when(k.updatedAt));
    this.body.append(facts, this.agents(k.agents, 'Consultée par'));

    // Recherche dans la base.
    const search = section('Chercher dans la base');
    const form = document.createElement('form');
    form.className = 'res-search';
    const input = document.createElement('input');
    input.type = 'search';
    input.placeholder = 'Une question, des mots-clés…';
    input.addEventListener('keydown', (e) => e.stopPropagation());
    const go = document.createElement('button');
    go.type = 'submit';
    go.className = 'btn';
    go.textContent = 'Chercher';
    form.append(input, go);
    const results = document.createElement('div');
    search.append(form, results);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const q = input.value.trim();
      if (q) void this.search(k, q, results, seq);
    });

    const files = section('Fichiers');
    this.body.append(search, files);
    if (!this.settings) {
      files.append(fileList(DEMO_FILES[k.id] ?? []));
      return;
    }
    const wait = p('Chargement…', 'muted');
    files.append(wait);
    new KnowledgeApi(new Configuration(breignConfig(this.settings)))
      .getKnowledgeFiles([k.id])
      .then((list) => {
        if (!this.alive(seq)) return;
        wait.remove();
        files.querySelector('h3')!.textContent = `Fichiers (${list.length})`;
        files.append(fileList(list.map((f) => ({ name: f.name || f.sourcePath || f.id, ext: f.ext ?? '', size: f.size ?? 0, status: String(f.status ?? '') }))));
      })
      .catch(async (e) => this.alive(seq) && (wait.textContent = `Fichiers indisponibles : ${await describeError(e)}`));
  }

  private async search(k: KbRes, q: string, out: HTMLElement, seq: number) {
    out.replaceChildren(p('Recherche…', 'muted'));
    if (!this.settings) {
      out.replaceChildren(p('En démo, la recherche est inactive : connectez-vous pour chercher dans vos vraies bases.', 'muted'));
      return;
    }
    try {
      const hits = await new KnowledgeApi(new Configuration(breignConfig(this.settings))).searchKnowledgeBase(k.id, { query: q, maxResults: 6 });
      if (!this.alive(seq)) return;
      if (!hits.length) return void out.replaceChildren(p('Rien trouvé.', 'muted'));
      const ul = document.createElement('ul');
      ul.className = 'res-list';
      for (const h of hits) {
        const li = document.createElement('li');
        const head = document.createElement('div');
        head.className = 'res-row';
        const src = document.createElement('b');
        const file = h.file as { name?: string } | undefined;
        src.textContent = h.breadcrumb || file?.name || 'Extrait';
        const sc = document.createElement('span');
        sc.className = 'res-pill';
        sc.textContent = `${Math.round(h.score * 100)} %`;
        head.append(src, sc);
        const text = h.content.length > 320 ? `${h.content.slice(0, 320)}…` : h.content;
        li.append(head, p(text, 'small'));
        ul.append(li);
      }
      out.replaceChildren(ul);
    } catch (e) {
      if (this.alive(seq)) out.replaceChildren(p(`Recherche impossible : ${await describeError(e)}`, 'err'));
    }
  }
}

export const STATE: Record<string, string> = { assigned: 'assigné', held: 'en attente', working: 'au travail', waiting: 'attend', blocked: 'bloqué', done: 'terminé' };
const COLUMN: Record<string, string> = { backlog: 'En attente', todo: 'À faire', doing: 'En cours', review: 'En revue', done: 'Faits' };
export const KIND: Record<string, string> = { question: 'Question', ticket_proposal: 'Proposition de ticket', review: 'Relecture', go_ahead: 'Feu vert', approval: 'Approbation', mention: 'Mention' };

export function outcome(s: string) {
  return s === 'success' ? 'réussie' : s === 'error' ? 'échec' : s === 'running' ? 'en cours' : s;
}

export function row(title: string, pill: string, cls = '') {
  const head = document.createElement('div');
  head.className = 'res-row';
  const b = document.createElement('b');
  b.textContent = title;
  const st = document.createElement('span');
  st.className = `res-pill ${cls}`;
  st.textContent = pill;
  head.append(b, st);
  return head;
}

const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];

/** Planning d'une automatisation, en clair. */
function schedule(s: TaskScheduleUio, tz: string) {
  const at = s.time ? ` à ${s.time}` : '';
  const zone = tz && tz !== 'Europe/Paris' ? ` (${tz})` : '';
  const f = String(s.freq ?? '');
  if (s.cron || f === 'cron') return `cron ${s.cron ?? ''}${zone}`;
  if (s.at) return `une fois, le ${when(s.at)}${zone}`;
  if (f === 'daily') return `chaque jour${at}${zone}`;
  if (f === 'weekly') return `chaque semaine${s.days?.length ? ` (${s.days.map((d) => DAYS[d % 7]).join(', ')})` : ''}${at}${zone}`;
  if (f === 'monthly') return `chaque mois${s.dom ? ` le ${s.dom}` : ''}${at}${zone}`;
  if (f === 'minute' || f === 'interval') return `à intervalles réguliers${zone}`;
  return f || '—';
}

function mimeLabel(m: string) {
  const t = m.toLowerCase();
  if (t.startsWith('image/')) return 'image';
  if (t.includes('pdf')) return 'PDF';
  if (t.includes('markdown')) return 'Markdown';
  if (t.includes('sheet') || t.includes('excel') || t.includes('csv')) return 'tableur';
  if (t.includes('word') || t.includes('document')) return 'document';
  if (t.startsWith('text/')) return 'texte';
  return t.split('/').pop() ?? 'fichier';
}

function el<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

export function p(text: string, cls = '') {
  const e = document.createElement('p');
  if (cls) e.className = cls;
  e.textContent = text;
  return e;
}

export function section(title: string) {
  const s = document.createElement('section');
  const h = document.createElement('h3');
  h.textContent = title;
  s.append(h);
  return s;
}

export function fact(dl: HTMLElement, k: string, v: string) {
  const dt = document.createElement('dt');
  dt.textContent = k;
  const dd = document.createElement('dd');
  dd.textContent = v;
  dl.append(dt, dd);
  return dd;
}

function fileList(files: Array<{ name: string; ext: string; size: number; status: string }>) {
  if (!files.length) return p('Aucun fichier.', 'muted');
  const ul = document.createElement('ul');
  ul.className = 'res-list';
  for (const f of files.slice(0, 50)) {
    const li = document.createElement('li');
    const row = document.createElement('div');
    row.className = 'res-row';
    const n = document.createElement('b');
    n.textContent = f.name;
    const st = document.createElement('span');
    const ready = /^indexed$/i.test(f.status);
    const failed = /^error$/i.test(f.status);
    st.className = `res-pill ${ready ? 'ok' : failed ? 'ko' : f.status ? 'wait' : ''}`;
    st.textContent = ready ? 'indexé' : failed ? 'erreur' : f.status ? 'en cours' : '';
    row.append(n, st);
    li.append(row, p([f.ext.toUpperCase(), size(f.size)].filter(Boolean).join(' · '), 'muted small'));
    ul.append(li);
  }
  if (files.length > 50) ul.append(p(`… et ${files.length - 50} autres`, 'muted small'));
  return ul;
}

function size(b: number) {
  if (!b) return '';
  if (b < 1024) return `${b} o`;
  if (b < 1024 ** 2) return `${Math.round(b / 1024)} Ko`;
  return `${(b / 1024 ** 2).toFixed(1).replace('.', ',')} Mo`;
}

export function when(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: '2-digit', minute: '2-digit' });
}
