import { Configuration, KnowledgeApi, ToolsApi } from '@breign/client';
import { describeError } from '../breign/BreignService';
import { breignConfig } from '../breign/oauth';
import type { AppSettings } from '../settings';
import { DEMO_FILES } from './demo';
import type { Villager } from './entities';
import { toolTypeLabel, type KbRes, type Resource, type ToolRes } from './resources';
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
  /** Clic sur un agent de la fiche : ouvrir la discussion avec lui. */
  onAgent?: (v: Villager) => void;
  private seq = 0;

  constructor(private settings: AppSettings | null, private villagers: () => Villager[]) {
    el('res-close').addEventListener('click', () => this.close());
  }

  get open() {
    return !this.el.hidden;
  }

  close() {
    this.el.hidden = true;
    this.current = undefined;
    this.seq++;
  }

  show(r: Resource) {
    const seq = ++this.seq;
    this.current = r;
    this.el.hidden = false;
    this.el.dataset.kind = r.kind;
    el('res-icon').textContent = r.kind === 'tool' ? '🔨' : '📖';
    el('res-name').textContent = r.name;
    el('res-kind').textContent = r.kind === 'tool' ? `Outil · ${toolTypeLabel(r.type)}` : 'Base de connaissance';
    this.body.replaceChildren();
    if (r.kind === 'tool') this.tool(r, seq);
    else this.kb(r, seq);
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

function el<T extends HTMLElement = HTMLElement>(id: string) {
  return document.getElementById(id) as T;
}

function p(text: string, cls = '') {
  const e = document.createElement('p');
  if (cls) e.className = cls;
  e.textContent = text;
  return e;
}

function section(title: string) {
  const s = document.createElement('section');
  const h = document.createElement('h3');
  h.textContent = title;
  s.append(h);
  return s;
}

function fact(dl: HTMLElement, k: string, v: string) {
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

function when(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('fr-FR', { day: 'numeric', month: 'short', year: d.getFullYear() === new Date().getFullYear() ? undefined : 'numeric', hour: '2-digit', minute: '2-digit' });
}
