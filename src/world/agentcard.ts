import { Configuration, InboxApi, type InboxItemUio, type MeetingUio } from '@breign/client';
import { describeError } from '../breign/BreignService';
import { breignConfig } from '../breign/oauth';
import type { AppSettings } from '../settings';
import type { Actions } from './actions';
import { DEMO_INBOX } from './demo';
import type { Villager } from './entities';
import type { Journal } from './journal';
import type { Duty, OrgLife } from './life';
import type { OrgResources } from './resources';
import { KIND, p, row, section, when, type ResourcePanel } from './respanel';
import { charSheet } from './sprites';

/**
 * La fiche d'un agent, ouverte d'un clic sur lui : ce qu'il fait en ce moment (vraiment),
 * ce qu'il attend de vous, ses automatisations, son activité récente, et de quoi agir (discuter,
 * le suivre des yeux, lui confier un ticket, lancer une de ses automatisations).
 */

export interface CardContext {
  panel: ResourcePanel;
  life: OrgLife;
  actions: Actions;
  journal: Journal;
  resources: () => OrgResources;
  settings: AppSettings | null;
  orgId?: string;
  talk: (v: Villager) => void;
  follow: (v: Villager) => void;
  following: () => Villager | undefined;
  /** Ouvre la réunion en cours de l'agent. */
  meeting: (m: MeetingUio) => void;
  toast: (msg: string) => void;
}

const DUTY_PILL: Record<Duty['kind'], [string, string]> = {
  ticket: ['au travail', 'ok'],
  waiting: ['attend votre réponse', 'wait'],
  held: ['attend votre feu vert', 'wait'],
  blocked: ['bloqué', 'ko'],
  automation: ['automatisation', 'ok'],
  meeting: ['en réunion', ''],
};

export function portrait(v: Villager, size = 48) {
  const c = document.createElement('canvas');
  c.width = 16;
  c.height = 16;
  c.style.width = `${size - 6}px`;
  c.style.height = `${size - 6}px`;
  c.style.imageRendering = 'pixelated';
  c.getContext('2d')!.drawImage(charSheet(v.look).frames.down[0], 0, 0, 16, 16, 0, 0, 16, 16);
  return c;
}

function button(text: string, cls: string, fn: () => void) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `btn ${cls}`;
  b.textContent = text;
  b.addEventListener('click', fn);
  return b;
}

export function showAgent(v: Villager, ctx: CardContext) {
  const { body, alive } = ctx.panel.frame(portrait(v), v.agent.name, v.agent.role || v.agent.description?.slice(0, 80) || 'Agent', 'agent');

  // Maintenant : ce qu'il fait, tenu à jour tant que la fiche est ouverte.
  const now = p('', 'now');
  const where = p('', 'muted small');
  const tick = () => {
    if (!alive()) return void clearInterval(timer);
    now.textContent = `${v.real ? '● ' : ''}${v.agent.name} ${v.label}`;
    now.dataset.real = v.real ?? '';
    where.textContent = v.real ? `${v.place} · activité réelle lue dans Breign` : `${v.place} · temps libre (aucune tâche en cours)`;
  };
  const timer = window.setInterval(tick, 1000);
  tick();

  const bar = document.createElement('div');
  bar.className = 'res-actions';
  bar.append(
    button('💬 Discuter', 'primary', () => ctx.talk(v)),
    button(ctx.following() === v ? '👁 Suivi' : '👁 Suivre', 'ghost', () => ctx.follow(v)),
  );
  body.append(now, where, bar);

  // En cours : ses occupations réelles.
  const duties = section('En ce moment');
  const dutyList = document.createElement('ul');
  dutyList.className = 'res-list';
  duties.append(dutyList);
  body.append(duties);
  let lastDuties = '';
  const renderDuties = () => {
    if (!alive()) return void clearInterval(dTimer);
    const list = ctx.life.duties.get(v.agent.id) ?? [];
    const key = JSON.stringify(list.map((d) => [d.kind, d.label]));
    if (key === lastDuties) return;
    lastDuties = key;
    dutyList.replaceChildren();
    if (!list.length) dutyList.append(p(ctx.life.ready ? 'Aucune tâche en cours : il vaque à ses occupations.' : 'Lecture de son activité…', 'muted'));
    for (const d of list) {
      const li = document.createElement('li');
      const [pill, cls] = DUTY_PILL[d.kind];
      li.append(row(d.ticket ? `${d.ticket.key} · ${d.ticket.title}` : d.label.replace(/^(est |exécute )/, ''), pill, cls));
      if (d.kind === 'meeting' && d.meetingId) {
        const m = ctx.life.meetings.find((x) => x.id === d.meetingId);
        if (m) li.append(button('🎙 Voir la transcription', 'ghost small', () => ctx.meeting(m)));
      }
      dutyList.append(li);
    }
  };
  const dTimer = window.setInterval(renderDuties, 2000);
  renderDuties();

  // Ce qu'il attend de vous : la boîte de réception, ses demandes seulement.
  const asks = section('Ce qu’il attend de vous');
  body.append(asks);
  const fill = (items: InboxItemUio[]) => {
    if (!alive()) return;
    const mine = items.filter((it) => String(it.requestedBy?.type) === 'agent' && it.requestedBy.id === v.agent.id);
    if (!mine.length) return void asks.append(p('Rien : il ne vous attend pas.', 'muted'));
    const ul = document.createElement('ul');
    ul.className = 'res-list';
    for (const it of mine) {
      const li = document.createElement('li');
      li.append(row(KIND[String(it.kind)] ?? String(it.kind), when(it.createdAt), 'wait'), p(it.summary, 'small'));
      if (it.ticket) li.append(p(`${it.ticket.key} · ${it.ticket.title}`, 'muted small'));
      ctx.actions.controls(it, li);
      ul.append(li);
    }
    asks.append(ul);
  };
  if (!ctx.settings || !ctx.orgId) fill(DEMO_INBOX);
  else {
    const wait = p('Chargement…', 'muted');
    asks.append(wait);
    new InboxApi(new Configuration(breignConfig(ctx.settings)))
      .listInbox(ctx.orgId, 'todo', undefined, 1, 50)
      .then((l) => {
        wait.remove();
        fill(l);
      })
      .catch(async (e) => (wait.textContent = `Boîte de réception indisponible : ${await describeError(e)}`));
  }

  // Lui confier un ticket.
  body.append(assignForm(v, ctx));

  // Ses automatisations, à lancer d'ici.
  const autos = ctx.resources().automations.filter((a) => a.agents.includes(v.agent.id));
  if (autos.length) {
    const sec = section('Ses automatisations');
    const ul = document.createElement('ul');
    ul.className = 'res-list';
    for (const a of autos) {
      const li = document.createElement('li');
      const st = String(a.raw.status);
      li.append(row(a.name, st === 'active' ? 'active' : st === 'paused' ? 'en pause' : 'terminée', st === 'active' ? 'ok' : ''));
      const run = runButton(v.agent.id, v.agent.name, a.id, a.name, ctx);
      li.append(run);
      ul.append(li);
    }
    sec.append(ul);
    body.append(sec);
  }

  // Son activité récente (gazette).
  const recent = ctx.life.events.filter((e) => e.agentId === v.agent.id || e.otherId === v.agent.id).slice(0, 8);
  const act = section('Activité récente');
  if (!recent.length) act.append(p('Rien de récent dans la gazette.', 'muted'));
  else {
    const ul = document.createElement('ul');
    ul.className = 'journal-list compact';
    for (const e of recent) {
      const li = ctx.journal.entry(e);
      ul.append(li);
    }
    act.append(ul);
  }
  body.append(act);

  // Derniers outils appelés (suivis en direct pendant la visite).
  if (v.recentTools.length) {
    const sec = section('Derniers outils appelés');
    sec.append(p(v.recentTools.map((t) => t.name.split('__').pop()).join(' · '), 'small'));
    body.append(sec);
  }
  if (v.visits.length) {
    const sec = section('Ses outils et ses bases');
    sec.append(p([...new Set(v.visits.map((x) => x.name))].join(' · '), 'small'));
    body.append(sec);
  }
}

/** Bouton « Lancer maintenant » d'une automatisation (fiche de l'agent, panneau de la mairie). */
export function runButton(agentId: string, agentName: string, taskId: string, taskName: string, ctx: Pick<CardContext, 'actions' | 'toast'>) {
  const b = button('▶ Lancer maintenant', 'ghost small', () => {
    b.disabled = true;
    b.textContent = 'Lancement…';
    ctx.actions
      .runAutomation(agentId, agentName, taskId, taskName)
      .then(() => {
        b.textContent = '✓ Lancée';
        ctx.toast(`${agentName} lance « ${taskName} » : il file à la mairie.`);
      })
      .catch(async (e) => {
        b.disabled = false;
        b.textContent = '▶ Lancer maintenant';
        ctx.toast(`Lancement impossible : ${await describeError(e)}`);
      });
  });
  return b;
}

function assignForm(v: Villager, ctx: CardContext) {
  const sec = section('Lui confier un ticket');
  const projects = ctx.resources().projects;
  if (!projects.length) {
    sec.append(p('Aucun projet dans l’espace de travail pour y créer un ticket.', 'muted'));
    return sec;
  }
  const form = document.createElement('form');
  form.className = 'res-form';
  const sel = document.createElement('select');
  const mine = projects.filter((x) => x.agents.includes(v.agent.id));
  for (const pr of [...mine, ...projects.filter((x) => !mine.includes(x))]) {
    const o = document.createElement('option');
    o.value = pr.id;
    o.textContent = pr.raw.key ? `${pr.raw.key} · ${pr.name}` : pr.name;
    sel.append(o);
  }
  const title = document.createElement('input');
  title.placeholder = 'Titre : ce qu’il doit faire';
  title.required = true;
  const desc = document.createElement('textarea');
  desc.rows = 3;
  desc.placeholder = 'Détails (facultatif)';
  const now = document.createElement('label');
  now.className = 'small';
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = true;
  now.append(cb, document.createTextNode(' Qu’il s’y mette tout de suite (sinon, il attend votre feu vert)'));
  const go = document.createElement('button');
  go.type = 'submit';
  go.className = 'btn primary';
  go.textContent = '📋 Confier le ticket';
  const out = p('', 'small');
  for (const f of [title, desc]) f.addEventListener('keydown', (e) => e.stopPropagation());
  form.append(sel, title, desc, now, go, out);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const pr = projects.find((x) => x.id === sel.value);
    if (!pr || !title.value.trim()) return;
    go.disabled = true;
    out.textContent = 'Création…';
    out.className = 'small';
    ctx.actions
      .assignTicket(v.agent.id, { id: pr.id, key: pr.raw.key ?? '', name: pr.name }, title.value.trim(), desc.value.trim(), cb.checked)
      .then((t) => {
        out.textContent = `✓ ${t.key} créé et confié à ${v.agent.name}.`;
        out.className = 'ok small';
        title.value = '';
        desc.value = '';
        ctx.toast(`${t.key} confié à ${v.agent.name}${cb.checked ? ' : il file à l’espace de travail.' : ' : il attend votre feu vert.'}`);
      })
      .catch(async (err) => {
        out.textContent = `Échec : ${await describeError(err)}`;
        out.className = 'err small';
      })
      .finally(() => (go.disabled = false));
  });
  sec.append(form);
  return sec;
}

/** Une réunion : notes, transcription tenue à jour, et un message pour l'agent. */
export function showMeeting(m: MeetingUio, v: Villager | undefined, ctx: CardContext) {
  const active = String(m.status) === 'active';
  const { body, alive } = ctx.panel.frame('🎙', m.title || 'Réunion', `${v?.agent.name ?? m.agentName ?? 'Agent'} · ${active ? 'réunion en cours' : 'réunion terminée'}`, 'meeting');
  if (v) {
    const bar = document.createElement('div');
    bar.className = 'res-actions';
    bar.append(button('👁 Suivre l’agent', 'ghost', () => ctx.follow(v)), button('← Fiche de l’agent', 'ghost', () => showAgent(v, ctx)));
    body.append(bar);
  }
  const notes = m.notes?.markdown?.trim();
  if (notes) {
    const sec = section('Notes');
    sec.append(p(notes.length > 1200 ? `${notes.slice(0, 1200)}…` : notes, 'quote'));
    body.append(sec);
  }
  const sec = section('Transcription');
  const log = document.createElement('ul');
  log.className = 'meet-log';
  sec.append(log);
  body.append(sec);
  /** Dernier segment affiché (par numéro, pas par position : la liste peut être écourtée en tête). */
  let lastSeq = -Infinity;
  const render = async () => {
    if (!alive()) return void clearInterval(timer);
    let list;
    try {
      list = await ctx.life.transcript(m.id);
    } catch (e) {
      if (lastSeq === -Infinity) log.replaceChildren(p(`Transcription indisponible : ${await describeError(e)}`, 'err'));
      return;
    }
    if (!alive()) return;
    if (!list.length) return void log.replaceChildren(p(active ? 'Personne n’a encore parlé.' : 'Pas de transcription.', 'muted'));
    const add = list.filter((s) => s.seq > lastSeq);
    if (!add.length) return;
    if (lastSeq === -Infinity) log.replaceChildren();
    for (const s of add) {
      const li = document.createElement('li');
      li.className = String(s.source) === 'agent' ? 'agent' : '';
      const who = document.createElement('b');
      who.textContent = String(s.source) === 'agent' ? (v?.agent.name ?? 'Agent') : s.speaker || 'Participant';
      li.append(who, document.createTextNode(` ${s.text}`));
      log.append(li);
    }
    lastSeq = add[add.length - 1].seq;
    // La fiche ne garde que les 500 dernières répliques.
    while (log.children.length > 500) log.firstElementChild?.remove();
    log.scrollTop = log.scrollHeight;
  };
  const timer = window.setInterval(() => void render(), 3000);
  void render();
  if (!active) return;
  const form = document.createElement('form');
  form.className = 'res-form';
  const input = document.createElement('input');
  input.placeholder = `Glisser un mot à ${v?.agent.name ?? 'l’agent'} pendant la réunion…`;
  input.addEventListener('keydown', (e) => e.stopPropagation());
  const go = document.createElement('button');
  go.type = 'submit';
  go.className = 'btn primary';
  go.textContent = 'Envoyer';
  const out = p('', 'small');
  form.append(input, go, out);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const text = input.value.trim();
    if (!text) return;
    go.disabled = true;
    ctx.actions
      .meetingMessage(m.id, text)
      .then(() => {
        input.value = '';
        out.textContent = ctx.settings ? '✓ Envoyé : l’agent le lira pendant la réunion.' : 'En démo, le message n’est envoyé nulle part.';
        out.className = 'ok small';
      })
      .catch(async (err) => {
        out.textContent = `Échec : ${await describeError(err)}`;
        out.className = 'err small';
      })
      .finally(() => (go.disabled = false));
  });
  body.append(form);
}
