import type { LifeEvent, OrgLife } from './life';

/**
 * La gazette du village : le fil de ce que font vraiment les agents (automatisations, tickets,
 * réunions, échanges entre agents, vos actions), du plus récent au plus ancien. Un clic sur une
 * ligne montre l'agent concerné. À l'arrivée, un résumé de ce qui s'est passé pendant l'absence.
 */

type Filter = 'all' | 'work' | 'automation' | 'meeting' | 'exchange';

const FILTERS: Array<[Filter, string]> = [
  ['all', 'Tout'],
  ['work', 'Tickets'],
  ['automation', 'Automatisations'],
  ['meeting', 'Réunions'],
  ['exchange', 'Échanges'],
];

const IN_FILTER: Record<Filter, (e: LifeEvent) => boolean> = {
  all: () => true,
  work: (e) => ['state', 'comment', 'report', 'question', 'approval', 'ticket'].includes(e.kind) || (e.kind === 'action' && Boolean(e.ticket)),
  automation: (e) => e.kind === 'automation' || (e.kind === 'action' && Boolean(e.taskId)),
  meeting: (e) => e.kind === 'meeting',
  exchange: (e) => e.kind === 'exchange',
};

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

export class Journal {
  private filter: Filter = 'all';
  private unseen = 0;
  private pending = false;
  /** Clic sur une ligne : montrer l'agent (et ce dont il s'agit). */
  onPick?: (e: LifeEvent) => void;

  constructor(
    private readonly life: OrgLife,
    private readonly name: (agentId: string | undefined) => string,
  ) {
    $('journal-close').addEventListener('click', () => this.close());
    const bar = $('journal-filters');
    for (const [k, label] of FILTERS) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip';
      b.dataset.filter = k;
      b.textContent = label;
      b.addEventListener('click', () => {
        this.filter = k;
        this.render();
      });
      bar.append(b);
    }
  }

  get open() {
    return !$('journal').hidden;
  }

  toggle() {
    if (this.open) this.close();
    else this.show();
  }

  show() {
    $('journal').hidden = false;
    this.unseen = 0;
    this.badge();
    this.render();
  }

  close() {
    $('journal').hidden = true;
  }

  /** Nouvel événement : la gazette se met à jour (au plus une fois par image). */
  add(e: LifeEvent) {
    if (e.fresh && !this.open) {
      this.unseen++;
      this.badge();
    }
    if (!this.open || this.pending) return;
    this.pending = true;
    requestAnimationFrame(() => {
      this.pending = false;
      this.render();
    });
  }

  private badge() {
    const b = $('journal-new');
    b.hidden = !this.unseen;
    b.textContent = this.unseen > 99 ? '99+' : String(this.unseen);
  }

  /** Texte d'un événement : « Octave s'adresse à @Inès sur FETE-3 ». */
  line(e: LifeEvent) {
    return e.title.replace('{other}', this.name(e.otherId));
  }

  render() {
    document.querySelectorAll<HTMLButtonElement>('#journal-filters .chip').forEach((b) => b.classList.toggle('on', b.dataset.filter === this.filter));
    const ul = $('journal-list');
    const list = this.life.events.filter(IN_FILTER[this.filter]).slice(0, 120);
    ul.replaceChildren();
    if (!list.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = this.life.ready ? 'Rien pour l’instant : la gazette se remplit au fil de ce que font vos agents.' : 'Lecture de l’activité de l’organisation…';
      ul.append(li);
      return;
    }
    let day = '';
    for (const e of list) {
      const d = dayLabel(e.at);
      if (d !== day) {
        day = d;
        const h = document.createElement('li');
        h.className = 'day';
        h.textContent = d;
        ul.append(h);
      }
      ul.append(this.entry(e));
    }
  }

  entry(e: LifeEvent) {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `jr${e.tone ? ` ${e.tone}` : ''}${e.fresh ? ' fresh' : ''}`;
    const icon = document.createElement('span');
    icon.className = 'jr-icon';
    icon.textContent = e.icon;
    const text = document.createElement('span');
    text.className = 'jr-text';
    const who = document.createElement('b');
    who.textContent = e.agentId ? this.name(e.agentId) : 'Vous';
    text.append(who, document.createTextNode(` ${this.line(e)}`));
    if (e.detail) {
      const d = document.createElement('small');
      d.textContent = e.detail;
      text.append(d);
    }
    const meta = [e.ticket ? `${e.ticket.key} · ${e.ticket.title}` : '', e.projectName ?? ''].filter(Boolean).filter((x, i, a) => a.indexOf(x) === i);
    if (meta.length && !e.detail?.includes(e.ticket?.title ?? '\u0000')) {
      const m = document.createElement('small');
      m.className = 'jr-meta';
      m.textContent = meta.join(' · ');
      text.append(m);
    }
    const time = document.createElement('time');
    time.textContent = new Date(e.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    b.append(icon, text, time);
    b.title = e.agentId ? 'Voir l’agent dans le village' : '';
    b.addEventListener('click', () => this.onPick?.(e));
    li.append(b);
    return li;
  }

  /**
   * Ce qui s'est passé depuis la dernière visite : quelques chiffres et les faits marquants.
   * Rien à dire (ou visite trop récente) : pas de carte.
   */
  welcome(since: number, inboxTodo: number) {
    const ev = this.life.after(since).filter((e) => e.kind !== 'action');
    if (Date.now() - since < 10 * 60_000 || (!ev.length && !inboxTodo)) return;
    const n = (f: (e: LifeEvent) => boolean) => ev.filter(f).length;
    const runs = n((e) => e.kind === 'automation' && e.tone !== 'wait');
    const fails = n((e) => e.kind === 'automation' && e.tone === 'ko');
    const work = n((e) => ['comment', 'report', 'ticket', 'state'].includes(e.kind));
    const meets = n((e) => e.kind === 'meeting' && e.icon === '🎙');
    const talks = n((e) => e.kind === 'exchange');
    const plural = (k: number, one: string, many: string) => `${k} ${k > 1 ? many : one}`;
    const facts = [
      runs ? `${plural(runs, 'automatisation exécutée', 'automatisations exécutées')}${fails ? ` (dont ${plural(fails, 'échec', 'échecs')})` : ''}` : '',
      work ? plural(work, 'mouvement sur les tickets', 'mouvements sur les tickets') : '',
      meets ? plural(meets, 'réunion', 'réunions') : '',
      talks ? plural(talks, 'échange entre agents', 'échanges entre agents') : '',
      inboxTodo ? `${plural(inboxTodo, 'demande attend', 'demandes attendent')} votre réponse dans la boîte aux lettres` : '',
    ].filter(Boolean);
    // Les faits marquants : échecs, questions, rapports, réunions, du plus récent au plus ancien.
    const ended = new Set(ev.filter((e) => e.kind === 'meeting' && e.icon !== '🎙').map((e) => e.meetingId));
    const weight = (e: LifeEvent) =>
      e.tone === 'ko' ? 4
      : e.kind === 'question' || e.kind === 'approval' ? 3
      : e.kind === 'report' || (e.kind === 'meeting' && !(e.icon === '🎙' && ended.has(e.meetingId))) ? 2
      : e.kind === 'exchange' ? 1
      : 0;
    const top = [...ev].reverse().filter((e) => weight(e) > 0).sort((a, b) => weight(b) - weight(a) || b.at - a.at).slice(0, 4);
    const card = $('welcome');
    $('welcome-since').textContent = `Depuis votre dernière visite (${dayLabel(since).toLowerCase()} à ${new Date(since).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })})`;
    const ul = $('welcome-facts');
    ul.replaceChildren(
      ...facts.map((f) => {
        const li = document.createElement('li');
        li.textContent = f;
        return li;
      }),
    );
    const hl = $('welcome-top');
    hl.replaceChildren(...top.map((e) => this.entry(e)));
    card.hidden = false;
    $('help').hidden = true;
  }
}

function dayLabel(t: number) {
  const d = new Date(t);
  const today = new Date();
  const y = new Date(today.getTime() - 864e5);
  if (d.toDateString() === today.toDateString()) return 'Aujourd’hui';
  if (d.toDateString() === y.toDateString()) return 'Hier';
  return d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
}
