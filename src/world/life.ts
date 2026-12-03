import {
  Configuration,
  MeetingsApi,
  ScheduledTasksApi,
  TicketsApi,
  type AgentAtWorkUio,
  type AutomationRunUio,
  type MeetingSegmentUio,
  type MeetingUio,
  type TicketEventUio,
} from '@breign/client';
import { breignConfig } from '../breign/oauth';
import type { AppSettings } from '../settings';

/**
 * La vie de l'organisation, lue dans Breign : ce que les agents font vraiment (tickets en cours,
 * automatisations qui tournent, réunions), et ce qui vient de se passer (fil de la gazette).
 *
 * Breign ne pousse rien : on relit régulièrement quelques listes et l'on compare avec la lecture
 * précédente. Les nouveautés deviennent des événements (`onEvent`), l'état courant des « devoirs »
 * qui guident les déplacements des agents (`duties`).
 */

export type LifeKind = 'automation' | 'state' | 'comment' | 'report' | 'question' | 'approval' | 'ticket' | 'exchange' | 'meeting' | 'action';

export interface LifeTicket {
  id: string;
  key: string;
  title: string;
}

export interface LifeEvent {
  id: string;
  /** Date de l'événement (ms). */
  at: number;
  kind: LifeKind;
  icon: string;
  /** Agent qui agit. */
  agentId?: string;
  /** Agent à qui il s'adresse (mention, passage de main). */
  otherId?: string;
  /** Ce que fait l'agent, à lire après son nom (« a terminé l'automatisation … »). */
  title: string;
  detail?: string;
  tone?: 'ok' | 'ko' | 'wait';
  ticket?: LifeTicket;
  projectId?: string;
  projectName?: string;
  conversationId?: string;
  meetingId?: string;
  taskId?: string;
  /** Arrivé pendant la visite (animé dans le village) ; sinon rattrapé au chargement. */
  fresh: boolean;
}

/** Occupation réelle d'un agent, qui décide où il se rend. */
export type DutyKind = 'ticket' | 'waiting' | 'held' | 'blocked' | 'automation' | 'meeting';

export interface Duty {
  kind: DutyKind;
  agentId: string;
  /** Ce qu'il fait, à lire après son nom. */
  label: string;
  ticket?: LifeTicket;
  projectId?: string;
  taskId?: string;
  meetingId?: string;
}

/** Une liste absente (`undefined`) n'a pas pu être lue : on garde alors la lecture précédente. */
export interface LifeSnapshot {
  atWork?: AgentAtWorkUio[];
  runs?: AutomationRunUio[];
  meetings?: MeetingUio[];
}

/** Taille des pages de l'API (agents au travail : 30 au plus ; fil d'un ticket ; transcription). */
const AT_WORK_LIMIT = 30;
const EVENTS_PAGE = 30;
const SEGMENTS_PAGE = 100;

/** D'où viennent les données : Breign, ou la démo. */
export interface LifeSource {
  snapshot(): Promise<LifeSnapshot>;
  ticketEvents(ticketId: string): Promise<TicketEventUio[]>;
  segments(meetingId: string, fromSeq?: number): Promise<MeetingSegmentUio[]>;
}

export class BreignLife implements LifeSource {
  private readonly config: Configuration;
  constructor(settings: AppSettings, private readonly orgId: string) {
    this.config = new Configuration(breignConfig(settings));
  }

  async snapshot(): Promise<LifeSnapshot> {
    // Une liste en échec reste `undefined` : surtout pas « plus personne ne travaille ».
    const warn = (what: string) => (e: unknown) => {
      console.warn(`[world] ${what} indisponible(s)`, e);
      return undefined;
    };
    const [atWork, runs, meetings] = await Promise.all([
      new TicketsApi(this.config).getAgentsAtWork(this.orgId, AT_WORK_LIMIT).catch(warn('agents au travail')),
      new ScheduledTasksApi(this.config)
        .listOrganizationAutomationRuns(this.orgId, undefined, undefined, undefined, undefined, undefined, 40)
        .then((l) => l.runs ?? [])
        .catch(warn('exécutions d’automatisations')),
      new MeetingsApi(this.config).listMeetings(this.orgId, 10).catch(warn('réunions')),
    ]);
    return { atWork, runs, meetings };
  }

  /** Dernière page connue du fil de chaque ticket : le fil va du plus ancien au plus récent. */
  private readonly lastPage = new Map<string, number>();

  /** Les événements récents d'un ticket : de la dernière page connue jusqu'à la fin du fil. */
  async ticketEvents(ticketId: string) {
    const api = new TicketsApi(this.config);
    let page = this.lastPage.get(ticketId) ?? 1;
    const out: TicketEventUio[] = [];
    for (let i = 0; i < 20; i++) {
      const list = await api.listTicketEvents(ticketId, page, EVENTS_PAGE);
      if (!list.length && page > 1) {
        page--;
        break;
      }
      out.push(...list);
      if (list.length < EVENTS_PAGE) break;
      page++;
    }
    this.lastPage.set(ticketId, Math.max(1, page));
    return out;
  }

  segments(meetingId: string, fromSeq?: number) {
    return new MeetingsApi(this.config).listMeetingSegments(meetingId, fromSeq, SEGMENTS_PAGE);
  }
}

/** Tous les segments d'une réunion à partir de `from`, page après page (au plus 50 pages). */
async function allSegments(src: LifeSource, meetingId: string, from?: number) {
  const out: MeetingSegmentUio[] = [];
  let next = from;
  for (let i = 0; i < 50; i++) {
    const list = (await src.segments(meetingId, next)).filter((s) => next === undefined || s.seq >= next).sort((a, b) => a.seq - b.seq);
    out.push(...list);
    if (list.length < SEGMENTS_PAGE) break;
    next = list[list.length - 1].seq + 1;
  }
  return out;
}

const ms = (d: Date | string | null | undefined) => (d ? new Date(d).getTime() : 0);
const cut = (s: string | null | undefined, n = 160) => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

const STATE_DUTY: Record<string, DutyKind | undefined> = { working: 'ticket', waiting: 'waiting', held: 'held', blocked: 'blocked' };

export class OrgLife {
  /** Du plus récent au plus ancien. */
  events: LifeEvent[] = [];
  duties = new Map<string, Duty[]>();
  atWork: AgentAtWorkUio[] = [];
  meetings: MeetingUio[] = [];
  /** Transcription des réunions en cours, segment par segment. */
  transcripts = new Map<string, MeetingSegmentUio[]>();
  onEvent?: (e: LifeEvent) => void;
  onDuties?: () => void;
  /** Un agent parle en réunion (segment écrit par l'agent). */
  onSpeech?: (agentId: string, text: string, meetingId: string) => void;
  /** Première lecture terminée (pour le résumé « pendant votre absence »). */
  onReady?: () => void;
  ready = false;
  private seen = new Set<string>();
  private states = new Map<string, string>();
  private live = new Set<string>();
  /** Tickets dont le fil a déjà été lu une fois : la première lecture n'est que de l'historique. */
  private knownTickets = new Set<string>();
  /** Date du tour précédent : seul ce qui est plus récent est « frais » (animé). */
  private prevTick = 0;
  private running?: Promise<void>;
  private again = false;
  private first = true;
  private ticks = 0;
  private stopped = false;
  /** Devoirs annoncés par une action faite ici (lancer une automatisation…), en attendant que Breign les montre. */
  private expected: Array<{ duty: Duty; until: number; at: number; confirmed?: boolean }> = [];

  constructor(
    private readonly src: LifeSource,
    private readonly isAgent: (id: string) => boolean,
    /** Ce qui précède cette date n'est gardé qu'à titre d'historique récent. */
    private readonly since: number,
    private readonly every = 20_000,
  ) {}

  start() {
    const loop = async () => {
      if (this.stopped) return;
      await this.tick();
      setTimeout(() => void loop(), this.every);
    };
    void loop();
    const talk = async () => {
      if (this.stopped) return;
      await this.listen();
      setTimeout(() => void talk(), Math.min(this.every, 6_000));
    };
    setTimeout(() => void talk(), 3_000);
  }

  stop() {
    this.stopped = true;
  }

  /** Relecture immédiate (après une action faite depuis le village). */
  refresh() {
    void this.tick();
  }

  /** Annonce un devoir tout de suite, avant que Breign ne le confirme (au plus `ttl` ms). */
  expect(duty: Duty, ttl = 90_000) {
    const now = Date.now();
    this.expected.push({ duty, until: now + ttl, at: now });
    this.applyDuties();
  }

  /** Ajoute un événement venu d'ailleurs (action faite ici, outil appelé). */
  push(e: Omit<LifeEvent, 'fresh' | 'id'> & { id?: string }) {
    this.emit({ ...e, id: e.id ?? `local:${e.at}:${Math.random().toString(36).slice(2, 7)}`, fresh: true });
  }

  private emit(e: LifeEvent) {
    if (this.seen.has(e.id)) return;
    this.seen.add(e.id);
    // Rattrapage : seulement l'historique récent (24 h, ou depuis la dernière visite si plus ancienne).
    if (!e.fresh && e.at < Math.min(this.since, Date.now() - 864e5)) return;
    const i = this.events.findIndex((x) => x.at < e.at);
    if (i < 0) this.events.push(e);
    else this.events.splice(i, 0, e);
    if (this.events.length > 400) this.events.length = 400;
    this.onEvent?.(e);
  }

  /** Transcription complète d'une réunion (celle en cours est tenue à jour par `listen`). */
  async transcript(meetingId: string) {
    const have = this.transcripts.get(meetingId);
    if (have) return have;
    const list = await allSegments(this.src, meetingId);
    if (!this.transcripts.has(meetingId)) this.transcripts.set(meetingId, list);
    return this.transcripts.get(meetingId)!;
  }

  /** Événements depuis une date, du plus ancien au plus récent. */
  after(t: number) {
    return this.events.filter((e) => e.at > t).reverse();
  }

  /** Un tour à la fois : un tour demandé pendant un autre est joué juste après. */
  private tick(): Promise<void> {
    if (this.running) {
      this.again = true;
      return this.running;
    }
    this.running = (async () => {
      do {
        this.again = false;
        await this.turn();
      } while (this.again && !this.stopped);
    })().finally(() => (this.running = undefined));
    return this.running;
  }

  private async turn() {
    let read: LifeSnapshot;
    try {
      read = await this.src.snapshot();
    } catch (e) {
      console.warn('[world] vie de l’organisation indisponible', e);
      return;
    }
    // Liste illisible ce tour-ci : la lecture précédente tient lieu d'état, sans rien comparer.
    const snap = { atWork: read.atWork ?? this.atWork, runs: read.runs ?? this.last?.runs ?? [], meetings: read.meetings ?? this.meetings };
    const fresh = !this.first;
    const started = Date.now();
    if (read.runs) this.runs(read.runs, fresh);
    if (read.atWork) this.work(read.atWork, fresh);
    if (read.meetings) this.meets(read.meetings, fresh);
    this.atWork = snap.atWork;
    this.meetings = snap.meetings;
    this.applyDuties(snap);
    // L'activité des tickets en cours : à chaque tour au début, puis un tour sur deux.
    if (this.first || this.ticks % 2 === 0) await this.tickets(snap.atWork, fresh);
    this.prevTick = started;
    this.ticks++;
    if (this.first) {
      this.first = false;
      this.ready = true;
      this.onReady?.();
    }
  }

  private last?: Required<LifeSnapshot>;
  private applyDuties(snap: Required<LifeSnapshot> | undefined = this.last) {
    if (!snap) return;
    this.last = snap;
    const now = Date.now();
    this.expected = this.expected.filter((x) => x.until > now);
    const out = new Map<string, Duty[]>();
    const add = (d: Duty) => (out.get(d.agentId) ?? out.set(d.agentId, []).get(d.agentId)!).push(d);
    for (const m of snap.meetings) if (String(m.status) === 'active' && this.isAgent(m.agentId)) add({ kind: 'meeting', agentId: m.agentId, label: `est en réunion « ${cut(m.title, 40) || 'sans titre'} »`, meetingId: m.id });
    for (const r of snap.runs)
      if (String(r.status) === 'running' && this.isAgent(r.agentId)) add({ kind: 'automation', agentId: r.agentId, label: `exécute l’automatisation « ${cut(r.taskName, 40)} »`, taskId: r.taskId });
    for (const w of snap.atWork) {
      const kind = STATE_DUTY[String(w.state)];
      if (!kind || !this.isAgent(w.agentId)) continue;
      const t = { id: w.ticket.id, key: w.ticket.key, title: w.ticket.title };
      const label =
        kind === 'ticket' ? `travaille sur ${t.key} · ${cut(t.title, 40)}`
        : kind === 'waiting' ? `attend votre réponse (${t.key})`
        : kind === 'held' ? `attend votre feu vert (${t.key})`
        : `est bloqué sur ${t.key}${w.stateNote ? ` : ${cut(w.stateNote, 50)}` : ''}`;
      add({ kind, agentId: w.agentId, label, ticket: t, projectId: w.project?.id });
    }
    // Devoirs annoncés : gardés jusqu'à ce que Breign les montre, puis lâchés dès qu'il ne les montre plus.
    const refOf = (d: Duty) => d.taskId ?? d.ticket?.id ?? d.meetingId;
    this.expected = this.expected.filter((x) => {
      const shown = (out.get(x.duty.agentId) ?? []).some((d) => d.kind === x.duty.kind && refOf(d) === refOf(x.duty));
      if (shown) x.confirmed = true;
      if (x.confirmed && !shown) return false;
      // Automatisation déjà terminée depuis l'annonce (trop rapide pour être vue en cours).
      if (x.duty.kind === 'automation' && snap.runs.some((r) => r.taskId === x.duty.taskId && String(r.status) !== 'running' && ms(r.finishedAt) >= x.at - 5_000)) return false;
      if (!shown) add(x.duty);
      return true;
    });
    // Ordre de priorité : ce qui vous attend, puis réunion, automatisation, ticket.
    const rank: Record<DutyKind, number> = { waiting: 0, held: 1, meeting: 2, blocked: 3, automation: 4, ticket: 5 };
    for (const list of out.values()) list.sort((a, b) => rank[a.kind] - rank[b.kind]);
    this.duties = out;
    this.onDuties?.();
  }

  private runs(list: AutomationRunUio[], fresh: boolean) {
    for (const r of [...list].sort((a, b) => ms(a.triggeredAt) - ms(b.triggeredAt))) {
      if (!this.isAgent(r.agentId)) continue;
      const st = String(r.status);
      const startKey = `run:${r.id}:running`;
      if (st === 'running') {
        this.emit({
          id: startKey, at: ms(r.startedAt ?? r.triggeredAt), kind: 'automation', icon: '🔔', agentId: r.agentId,
          title: `lance l’automatisation « ${cut(r.taskName, 60)} »`, detail: triggerText(r), tone: 'wait', taskId: r.taskId, conversationId: r.conversationId ?? undefined, fresh,
        });
        continue;
      }
      // Fin d'une exécution vue en cours : pas de second « lance ».
      if (!this.seen.has(startKey)) this.seen.add(startKey);
      const ok = st === 'success';
      this.emit({
        id: `run:${r.id}:${st}`, at: ms(r.finishedAt ?? r.triggeredAt), kind: 'automation', icon: ok ? '⏰' : '💥', agentId: r.agentId,
        title: ok ? `a terminé l’automatisation « ${cut(r.taskName, 60)} »` : `a échoué sur l’automatisation « ${cut(r.taskName, 60)} »`,
        detail: ok ? cut(r.reply, 220) || triggerText(r) : cut(r.error, 220) || 'Erreur sans détail.',
        tone: ok ? 'ok' : 'ko', taskId: r.taskId, conversationId: r.conversationId ?? undefined, fresh,
      });
    }
  }

  private work(list: AgentAtWorkUio[], fresh: boolean) {
    const now = Date.now();
    const next = new Map<string, string>();
    for (const w of list) {
      if (!this.isAgent(w.agentId)) continue;
      const key = `${w.agentId}:${w.ticket.id}`;
      const st = String(w.state);
      next.set(key, st);
      if (this.states.get(key) === st) continue;
      const t = { id: w.ticket.id, key: w.ticket.key, title: w.ticket.title };
      const what =
        st === 'working' ? ['🛠', `se met au travail sur ${t.key}`, 'wait']
        : st === 'waiting' ? ['❓', `attend votre réponse sur ${t.key}`, 'wait']
        : st === 'held' ? ['🚦', `attend votre feu vert pour ${t.key}`, 'wait']
        : st === 'blocked' ? ['⛔', `est bloqué sur ${t.key}`, 'ko']
        : undefined;
      if (!what) continue;
      this.emit({
        id: `state:${key}:${st}:${ms(w.updatedAt)}`, at: ms(w.updatedAt) || now, kind: 'state', icon: what[0], agentId: w.agentId, title: what[1],
        detail: [t.title, w.stateNote].filter(Boolean).map((s) => cut(s, 120)).join(' · '), tone: what[2] as LifeEvent['tone'],
        ticket: t, projectId: w.project?.id, projectName: w.project?.name, fresh,
      });
    }
    if (fresh)
      for (const [key, st] of this.states)
        if (!next.has(key) && st === 'working') {
          const [agentId, ticketId] = key.split(':');
          const prev = this.atWork.find((w) => w.agentId === agentId && w.ticket.id === ticketId);
          if (!prev) continue;
          this.emit({
            id: `state:${key}:end:${now}`, at: now, kind: 'state', icon: '✅', agentId, title: `a fini de travailler sur ${prev.ticket.key}`, detail: cut(prev.ticket.title, 120),
            tone: 'ok', ticket: { id: prev.ticket.id, key: prev.ticket.key, title: prev.ticket.title }, projectId: prev.project?.id, projectName: prev.project?.name, fresh,
          });
        }
    this.states = next;
  }

  private meets(list: MeetingUio[], fresh: boolean) {
    for (const m of list) {
      if (!this.isAgent(m.agentId)) continue;
      const title = cut(m.title, 60) || 'sans titre';
      this.emit({ id: `meet:${m.id}:start`, at: ms(m.startedAt), kind: 'meeting', icon: '🎙', agentId: m.agentId, title: `entre en réunion « ${title} »`, meetingId: m.id, fresh });
      if (String(m.status) === 'ended' && m.endedAt)
        this.emit({
          id: `meet:${m.id}:end`, at: ms(m.endedAt), kind: 'meeting', icon: '📝', agentId: m.agentId, title: `sort de la réunion « ${title} »`,
          detail: cut(m.notes?.markdown?.replace(/[#*_>`-]/g, ' ') ?? '', 220) || undefined, meetingId: m.id, tone: 'ok', fresh,
        });
    }
  }

  /** Activité des tickets sur lesquels des agents travaillent (au plus 8 tickets par tour). */
  private async tickets(atWork: AgentAtWorkUio[], fresh: boolean) {
    const ids = [...new Map(atWork.map((w) => [w.ticket.id, w])).values()].slice(0, 8);
    await Promise.all(
      ids.map(async (w) => {
        let list: TicketEventUio[];
        try {
          list = await this.src.ticketEvents(w.ticket.id);
        } catch (e) {
          console.warn('[world] activité du ticket indisponible', w.ticket.key, e);
          return;
        }
        const t = { id: w.ticket.id, key: w.ticket.key, title: w.ticket.title };
        // Premier fil lu pour ce ticket : son passé n'est que de l'historique, pas animé.
        const known = this.knownTickets.has(t.id);
        this.knownTickets.add(t.id);
        const since = this.prevTick - 60_000;
        for (const e of [...list].sort((a, b) => ms(a.createdAt) - ms(b.createdAt))) this.ticketEvent(e, t, w, fresh && known && ms(e.createdAt) >= since);
      }),
    );
  }

  private ticketEvent(e: TicketEventUio, t: LifeTicket, w: AgentAtWorkUio, fresh: boolean) {
    const agentId = String(e.author?.type) === 'agent' && e.author.id && this.isAgent(e.author.id) ? e.author.id : undefined;
    const data = (e.data ?? {}) as Record<string, unknown>;
    const base = { at: ms(e.createdAt), ticket: t, projectId: w.project?.id, projectName: w.project?.name, fresh };
    const kind = String(e.kind);
    // Un agent qui en mentionne un autre, ou lui confie le ticket : ils se parlent.
    const mentions = ((data.mentions as Array<{ type?: string; id?: string }> | undefined) ?? []).filter((m) => m.type === 'agent' && m.id && m.id !== agentId && this.isAgent(m.id));
    const member = data.member as { type?: string; id?: string } | undefined;
    if (agentId && String(data.action ?? '').includes('assign') && member?.type === 'agent' && member.id && member.id !== agentId && this.isAgent(member.id)) mentions.push(member);
    if (agentId && mentions.length) {
      for (const m of mentions)
        this.emit({ ...base, id: `tev:${e.id}:${m.id}`, kind: 'exchange', icon: '💬', agentId, otherId: m.id, title: `s’adresse à @${'{other}'} sur ${t.key}`, detail: cut(e.body, 200) });
      return;
    }
    if (!agentId) return; // traces système et messages humains : pas dans la gazette
    const map: Record<string, [string, string, LifeEvent['tone']?]> = {
      comment: ['🗨', `commente ${t.key}`],
      report: ['📄', `publie un rapport sur ${t.key}${data.title ? ` : « ${cut(String(data.title), 60)} »` : ''}`, 'ok'],
      question: ['❓', `vous pose une question sur ${t.key}`, 'wait'],
      approval: ['✋', `demande votre accord sur ${t.key}`, 'wait'],
      event: ['📋', ticketAction(data, t.key)],
    };
    const [icon, title, tone] = map[kind] ?? ['📋', `agit sur ${t.key}`];
    this.emit({ ...base, id: `tev:${e.id}`, kind: kind === 'event' ? 'ticket' : (kind as LifeKind), icon, agentId, title, detail: cut(e.body, 200) || undefined, tone });
  }

  /** Transcription des réunions en cours : de nouveaux segments, et la parole des agents en bulles. */
  private async listen() {
    for (const m of this.meetings) {
      if (String(m.status) !== 'active' || !this.isAgent(m.agentId)) continue;
      const have = this.transcripts.get(m.id) ?? [];
      const from = have.length ? have[have.length - 1].seq + 1 : undefined;
      let list: MeetingSegmentUio[];
      try {
        // Toutes les pages jusqu'au présent : rien d'ancien ne passe pour de la parole en direct.
        list = await allSegments(this.src, m.id, from);
      } catch (e) {
        console.warn('[world] transcription indisponible', e);
        continue;
      }
      const wasLive = this.live.has(m.id);
      this.live.add(m.id);
      const known = new Set(have.map((s) => s.seq));
      const add = list.filter((s) => !known.has(s.seq)).sort((a, b) => a.seq - b.seq);
      if (!add.length) continue;
      this.transcripts.set(m.id, [...have, ...add].slice(-500));
      // À la première lecture, on ne rejoue pas toute la réunion en bulles.
      if (!wasLive) continue;
      for (const s of add) if (String(s.source) === 'agent' && s.text) this.onSpeech?.(m.agentId, s.text, m.id);
    }
  }
}

function triggerText(r: AutomationRunUio) {
  const k = String(r.source?.kind ?? r.trigger);
  if (k === 'gitlab') return `Déclenchée par GitLab${r.source?.title ? ` : ${cut(r.source.title, 80)}` : ''}`;
  if (k === 'webhook') return 'Déclenchée par un webhook';
  return 'Déclenchée par son planning';
}

function ticketAction(data: Record<string, unknown>, key: string) {
  const a = String(data.action ?? '');
  const to = data.to as { key?: string } | string | undefined;
  if (a === 'moved' && typeof to === 'object' && to?.key) return `déplace ${key} vers ${to.key}`;
  if (a.includes('status')) return `change le statut de ${key}${typeof to === 'string' ? ` (${to})` : ''}`;
  if (a.includes('assign')) return `met à jour les assignés de ${key}`;
  if (a.includes('creat')) return `crée ${key}`;
  return `met à jour ${key}`;
}
