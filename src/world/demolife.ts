import type { AgentAtWorkUio, AutomationRunUio, MeetingSegmentUio, MeetingUio, TicketEventUio } from '@breign/client';
import type { LifeSnapshot, LifeSource } from './life';

/**
 * Vie fictive du village de démonstration : un petit scénario qui se rejoue toutes les deux
 * minutes et demie (tickets, automatisations, réunion, échanges entre agents). Rien ne vient de
 * Breign ; tout est marqué « démo ».
 */

const FETE = { id: 'demo-proj-fete', key: 'FETE', name: 'Fête du village' };
const PONT = { id: 'demo-proj-pont', key: 'PONT', name: 'Réfection du pont' };
const CYCLE = 150;

interface Work {
  agentId: string;
  ticket: { id: string; key: string; title: string };
  project: typeof FETE;
  state: string;
  note?: string;
  at: number;
}

const MEETING_LINES: Array<[string, 'transcript' | 'agent', string]> = [
  ['Kevin', 'transcript', 'Bon, on fait le point sur les fournisseurs pour la fête.'],
  ['Mira', 'agent', 'Le meunier peut livrer 40 kg de farine jeudi (démo).'],
  ['Kevin', 'transcript', 'Mira, tu peux noter qu’il faut aussi des œufs ?'],
  ['Mira', 'agent', 'C’est noté : œufs à commander avant mercredi.'],
  ['Kevin', 'transcript', 'Et le cidre, on le prend où cette année ?'],
  ['Mira', 'agent', 'Le verger de Bastien en a 30 bouteilles, je lui demande.'],
  ['Kevin', 'transcript', 'Parfait, on s’arrête là.'],
  ['Mira', 'agent', 'Je vous envoie le compte rendu dans la gazette.'],
];

export class DemoLife implements LifeSource {
  private readonly t0 = Date.now();
  private work: Work[] = [];
  private runs: AutomationRunUio[] = [];
  private meetings: MeetingUio[] = [];
  private segs = new Map<string, MeetingSegmentUio[]>();
  private events = new Map<string, TicketEventUio[]>();
  private done = new Set<string>();
  private cycleSeen = -1;

  constructor() {
    const h = (n: number) => new Date(this.t0 - n * 36e5);
    this.runs.push(
      run('hist-1', 'demo-auto-pain', 'Fournée du matin', 'demo-mira', 'Mira', 'success', h(9), 'Fournée lancée : 60 pains, 24 brioches (démo).'),
      run('hist-2', 'demo-auto-tournee', 'Tournée du courrier', 'demo-tao', 'Tao', 'success', h(5), '12 lettres distribuées, 1 colis en attente (démo).'),
      run('hist-3', 'demo-auto-arrosage', 'Arrosage du potager', 'demo-bastien', 'Bastien', 'error', h(3), undefined, 'La pompe du puits ne répond pas (démo).'),
    );
    this.meetings.push(meeting('hist-m', 'demo-octave', 'Octave', 'Comité des fêtes', 'ended', h(6), h(5.5), 'Décisions : affiche en couleur, buffet sur la place (démo).'));
    this.work.push(
      { agentId: 'demo-octave', ticket: { id: 't1', key: 'FETE-3', title: 'Dessiner l’affiche' }, project: FETE, state: 'working', at: this.t0 - 36e5 },
      { agentId: 'demo-ines', ticket: { id: 't2', key: 'FETE-5', title: 'Chiffrer le buffet' }, project: FETE, state: 'waiting', note: 'Quel budget par personne ?', at: this.t0 - 18e5 },
    );
    this.comment('t1', 'demo-octave', 'Première esquisse de l’affiche déposée dans l’entrepôt (démo).', this.t0 - 2 * 36e5);
  }

  private get elapsed() {
    return (Date.now() - this.t0) / 1000;
  }

  /** Fait avancer le scénario jusqu'à maintenant. */
  private advance() {
    const e = this.elapsed;
    const c = Math.floor(e / CYCLE);
    const t = e - c * CYCLE;
    const once = (key: string, at: number, fn: () => void) => {
      const k = `${c}:${key}`;
      if (t >= at && !this.done.has(k)) {
        this.done.add(k);
        fn();
      }
    };
    if (c !== this.cycleSeen) {
      this.cycleSeen = c;
      this.prune(c);
    }
    const now = new Date();
    once('tao-run', 8, () => this.runs.push(run(`tao-${c}`, 'demo-auto-tournee', 'Tournée du courrier', 'demo-tao', 'Tao', 'running', now)));
    once('tao-end', 30, () => this.finish(`tao-${c}`, 'success', 'Tournée faite : 9 lettres, 2 colis (démo).'));
    once('bastien-work', 15, () => this.setWork('demo-bastien', { id: 't3', key: 'PONT-2', title: 'Remplacer les planches' }, PONT, 'working'));
    once('octave-ines', 20, () => this.comment('t1', 'demo-octave', '@Inès le budget permet-il une affiche en couleur ? (démo)', Date.now(), 'demo-ines'));
    once('meet', 25, () => this.meetings.unshift(meeting(`m-${c}`, 'demo-mira', 'Mira', 'Point fournisseurs (démo)', 'active', now)));
    for (let i = 0; i < MEETING_LINES.length; i++) once(`seg-${i}`, 27 + i * 8, () => this.segment(`m-${c}`, i));
    once('meet-end', 95, () => this.endMeeting(`m-${c}`, 'Farine jeudi, œufs avant mercredi, cidre chez Bastien (démo).'));
    once('bastien-block', 45, () => this.setWork('demo-bastien', { id: 't3', key: 'PONT-2', title: 'Remplacer les planches' }, PONT, 'blocked', 'attend le devis du menuisier'));
    once('ines-octave', 60, () => this.comment('t2', 'demo-ines', '@Octave oui, jusqu’à 40 écus pour l’impression. (démo)', Date.now(), 'demo-octave'));
    once('ines-run', 70, () => this.runs.push(run(`ines-${c}`, 'demo-auto-inventaire', 'Inventaire du marché', 'demo-ines', 'Inès', 'running', now)));
    once('ines-end', 88, () => this.finish(`ines-${c}`, 'error', undefined, 'La caisse du marché est hors ligne (démo).'));
    once('lou-held', 80, () => this.setWork('demo-lou', { id: 't4', key: 'PONT-3', title: 'Vérifier les piles du pont' }, PONT, 'held'));
    once('octave-report', 92, () => this.comment('t1', 'demo-octave', 'Affiche terminée, version couleur (démo).', Date.now(), undefined, 'report'));
    once('bastien-unblock', 100, () => this.setWork('demo-bastien', { id: 't3', key: 'PONT-2', title: 'Remplacer les planches' }, PONT, 'working'));
    once('bastien-done', 130, () => (this.work = this.work.filter((w) => w.agentId !== 'demo-bastien')));
    once('lou-done', 145, () => (this.work = this.work.filter((w) => w.agentId !== 'demo-lou')));
  }

  async snapshot(): Promise<LifeSnapshot> {
    this.advance();
    const atWork = this.work.map(
      (w) =>
        ({ agentId: w.agentId, ticket: { ...w.ticket, status: 'doing' }, project: w.project, state: w.state, stateNote: w.note ?? null, updatedAt: new Date(w.at) }) as unknown as AgentAtWorkUio,
    );
    return { atWork, runs: [...this.runs].reverse(), meetings: [...this.meetings] };
  }

  async ticketEvents(ticketId: string) {
    return [...(this.events.get(ticketId) ?? [])].reverse();
  }

  async segments(meetingId: string, fromSeq?: number) {
    return (this.segs.get(meetingId) ?? []).filter((s) => fromSeq === undefined || s.seq >= fromSeq);
  }

  // ------------------------------------------------------------------ Actions faites depuis le village
  /** Lancer une automatisation : elle tourne quelques secondes, puis réussit. */
  trigger(agentId: string, agentName: string, taskId: string, taskName: string) {
    const id = `manual-${Date.now()}`;
    this.runs.push(run(id, taskId, taskName, agentId, agentName, 'running', new Date()));
    setTimeout(() => this.finish(id, 'success', 'Exécution manuelle terminée (démo).'), 14_000);
  }

  /** Confier un ticket : l'agent s'y met, puis le termine. */
  assign(agentId: string, project: { id: string; key: string; name: string }, title: string) {
    const n = 10 + Math.floor(Math.random() * 80);
    const ticket = { id: `new-${Date.now()}`, key: `${project.key}-${n}`, title };
    this.setWork(agentId, ticket, project, 'working');
    setTimeout(() => (this.work = this.work.filter((w) => w.ticket.id !== ticket.id)), 60_000);
    return ticket;
  }

  /** Une réponse ou un feu vert : l'agent reprend le travail. */
  unblock(agentId: string) {
    const w = this.work.find((x) => x.agentId === agentId && x.state !== 'working');
    if (w) Object.assign(w, { state: 'working', note: undefined, at: Date.now() });
  }

  // ------------------------------------------------------------------
  /** Nouveau cycle : on ne garde que le récent, pour que la démo ne grossisse pas sans fin. */
  private prune(c: number) {
    this.runs = this.runs.slice(-20);
    this.meetings = this.meetings.slice(0, 4);
    for (const id of [...this.segs.keys()]) if (!this.meetings.some((m) => m.id === id)) this.segs.delete(id);
    for (const [k, list] of this.events) this.events.set(k, list.slice(-25));
    for (const k of [...this.done]) if (Number(k.split(':')[0]) < c) this.done.delete(k);
  }

  private setWork(agentId: string, ticket: Work['ticket'], project: Work['project'], state: string, note?: string) {
    this.work = this.work.filter((w) => !(w.agentId === agentId && w.ticket.id === ticket.id));
    this.work.push({ agentId, ticket, project, state, note, at: Date.now() });
  }

  private finish(id: string, status: string, reply?: string, error?: string) {
    const r = this.runs.find((x) => x.id === id);
    if (!r) return;
    Object.assign(r, { status, finishedAt: new Date(), durationMs: Date.now() - r.startedAt!.getTime(), reply: reply ?? null, error: error ?? null });
  }

  private comment(ticketId: string, agentId: string, body: string, at: number, mention?: string, kind = 'comment') {
    const list = this.events.get(ticketId) ?? this.events.set(ticketId, []).get(ticketId)!;
    list.push({
      id: `ev-${ticketId}-${at}-${list.length}`, ticketId, author: { type: 'agent', id: agentId }, kind, body,
      data: { ...(mention ? { mentions: [{ type: 'agent', id: mention }] } : {}), ...(kind === 'report' ? { title: 'Affiche finale' } : {}) },
      artifactIds: [], createdAt: new Date(at),
    } as unknown as TicketEventUio);
  }

  private segment(meetingId: string, i: number) {
    const m = this.meetings.find((x) => x.id === meetingId);
    if (!m || String(m.status) !== 'active') return;
    const list = this.segs.get(meetingId) ?? this.segs.set(meetingId, []).get(meetingId)!;
    const [speaker, source, text] = MEETING_LINES[i];
    const at = Date.now() - m.startedAt!.getTime();
    list.push({ seq: list.length + 1, startMs: at, endMs: at + 3000, text, speaker, source, addressed: source === 'agent' } as unknown as MeetingSegmentUio);
  }

  private endMeeting(id: string, notes: string) {
    const m = this.meetings.find((x) => x.id === id);
    if (m) Object.assign(m, { status: 'ended', endedAt: new Date(), notes: { markdown: notes, version: 1, updatedAt: new Date(), coveredUntilSeq: 0 } });
  }
}

function run(id: string, taskId: string, taskName: string, agentId: string, agentName: string, status: string, at: Date, reply?: string, error?: string): AutomationRunUio {
  const fin = status === 'running' ? null : new Date(at.getTime() + 42_000);
  return {
    id, taskId, taskName, agentId, agentName, status, triggeredAt: at, startedAt: at, finishedAt: fin, durationMs: fin ? 42_000 : null,
    conversationId: null, trigger: 'schedule', source: { kind: 'schedule' }, delivery: { kind: 'none' }, reply: reply ?? null, error: error ?? null,
  } as unknown as AutomationRunUio;
}

function meeting(id: string, agentId: string, agentName: string, title: string, status: string, start: Date, end?: Date, notes?: string): MeetingUio {
  return {
    id, organizationId: 'demo', agentId, agentName, userId: 'demo', title, status, language: 'fr', conversationId: null, startedAt: start, endedAt: end ?? null,
    lastSegmentSeq: 0, notes: { markdown: notes ?? '', version: 1, updatedAt: null, coveredUntilSeq: 0 }, highlights: [], settings: {},
  } as unknown as MeetingUio;
}
