import { Configuration, ConversationsApi, InboxApi, MeetingsApi, ScheduledTasksApi, TicketsApi, type InboxItemUio } from '@breign/client';
import { describeError } from '../breign/BreignService';
import { breignConfig } from '../breign/oauth';
import type { AppSettings } from '../settings';
import type { DemoLife } from './demolife';
import type { OrgLife } from './life';
import { p } from './respanel';

/**
 * Agir sur l'organisation depuis le village : lancer une automatisation, confier un ticket à un
 * agent, répondre à ce qu'un agent vous demande (question, accord, feu vert, relecture), parler
 * à un agent pendant une réunion. En démo, tout reste local.
 */
export class Actions {
  private readonly config?: Configuration;
  /** Après une action : relire la boîte de réception (drapeau de la boîte aux lettres). */
  onChange?: () => void;

  constructor(
    settings: AppSettings | null,
    private readonly life: OrgLife,
    private readonly demo?: DemoLife,
  ) {
    if (settings) this.config = new Configuration(breignConfig(settings));
  }

  private done() {
    this.life.refresh();
    this.onChange?.();
  }

  async runAutomation(agentId: string, agentName: string, taskId: string, taskName: string) {
    if (this.demo) this.demo.trigger(agentId, agentName, taskId, taskName);
    else await new ScheduledTasksApi(this.config!).triggerScheduledTask(agentId, taskId);
    this.life.expect({ kind: 'automation', agentId, label: `exécute l’automatisation « ${taskName} »`, taskId });
    this.life.push({ at: Date.now(), kind: 'action', icon: '▶', agentId, title: `reçoit votre demande de lancer « ${taskName} »`, taskId });
    this.done();
  }

  async assignTicket(agentId: string, project: { id: string; key: string; name: string }, title: string, description: string, now: boolean) {
    let ticket: { id: string; key: string; title: string };
    if (this.demo) ticket = this.demo.assign(agentId, project, title);
    else {
      const t = await new TicketsApi(this.config!).createTicket(project.id, {
        title,
        description: description || undefined,
        assignees: [{ type: 'agent', id: agentId }],
        startMode: now ? 'now' : 'hold',
      } as never);
      ticket = { id: t.id, key: t.key, title: t.title };
    }
    if (now) this.life.expect({ kind: 'ticket', agentId, label: `travaille sur ${ticket.key} · ${title}`, ticket, projectId: project.id });
    this.life.push({ at: Date.now(), kind: 'action', icon: '📋', agentId, title: `se voit confier ${ticket.key}`, detail: title, ticket, projectId: project.id, projectName: project.name });
    this.done();
    return ticket;
  }

  async meetingMessage(meetingId: string, message: string) {
    if (this.demo) return;
    await new MeetingsApi(this.config!).sendMeetingMessage(meetingId, { message });
  }

  /**
   * Boutons pour répondre à un élément de la boîte de réception, selon son type. Après la
   * réponse, l'élément affiche « fait » et l'agent concerné se remet au travail.
   */
  controls(it: InboxItemUio, li: HTMLElement) {
    const kind = String(it.kind);
    const box = document.createElement('div');
    box.className = 'res-actions';
    const agentId = String(it.requestedBy?.type) === 'agent' ? it.requestedBy.id ?? undefined : undefined;
    const data = (it.data ?? {}) as Record<string, unknown>;
    const ticketId = it.ticket?.id;
    const status = p('', 'small');
    const act = async (label: string, fn: () => Promise<unknown>) => {
      box.querySelectorAll('button, input, textarea').forEach((b) => ((b as HTMLButtonElement).disabled = true));
      status.textContent = '…';
      try {
        if (this.demo) {
          if (agentId) this.demo.unblock(agentId);
        } else await fn();
        box.replaceChildren(p(`✓ ${label}`, 'ok small'));
        this.done();
      } catch (e) {
        status.textContent = `Échec : ${await describeError(e)}`;
        status.className = 'err small';
        box.querySelectorAll('button, input, textarea').forEach((b) => ((b as HTMLButtonElement).disabled = false));
      }
    };
    const button = (text: string, cls: string, fn: () => void) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = `btn ${cls}`;
      b.textContent = text;
      b.addEventListener('click', fn);
      return b;
    };
    const comment = (ph: string) => {
      const t = document.createElement('textarea');
      t.rows = 2;
      t.placeholder = ph;
      t.addEventListener('keydown', (e) => e.stopPropagation());
      return t;
    };
    const conv = () => new ConversationsApi(this.config!);
    const tickets = () => new TicketsApi(this.config!);

    if (kind === 'question') {
      const opts = ((data.options as unknown[]) ?? []).map((o) => (typeof o === 'string' ? o : String((o as { label?: string; value?: string }).label ?? (o as { value?: string }).value ?? ''))).filter(Boolean);
      const row = document.createElement('div');
      row.className = 'res-choices';
      for (const o of opts) row.append(button(o, 'ghost', () => void act(`Répondu : ${o}`, () => conv().answerHumanRequest(it.refId!, { answer: o }))));
      const t = comment('Votre réponse…');
      box.append(row, t, button('Répondre', 'primary', () => t.value.trim() && void act('Réponse envoyée', () => conv().answerHumanRequest(it.refId!, { answer: t.value.trim() }))));
      box.append(button('Décliner', 'ghost', () => void act('Question déclinée', () => conv().answerHumanRequest(it.refId!, { decline: true }))));
    } else if (kind === 'approval' && ticketId) {
      const t = comment('Commentaire (obligatoire pour demander des changements)');
      const decide = (decision: string, label: string) => () => {
        if (decision === 'changes' && !t.value.trim()) return void (status.textContent = 'Dites ce qu’il faut changer.');
        void act(label, () => tickets().decideTicketApproval(ticketId, it.refId!, { decision, comment: t.value.trim() || undefined } as never));
      };
      box.append(t, button('Approuver', 'primary', decide('approve', 'Approuvé')), button('Changements', 'ghost', decide('changes', 'Changements demandés')), button('Refuser', 'ghost', decide('reject', 'Refusé')));
    } else if (kind === 'go_ahead' && ticketId) {
      const who = String(data.agentId ?? agentId ?? '');
      box.append(button('🚦 Donner le feu vert', 'primary', () => void act('Feu vert donné', () => tickets().giveTicketGoAhead(ticketId, 'agent' as never, who))));
    } else if (kind === 'review' && ticketId) {
      const t = comment('Commentaire (obligatoire pour demander des changements)');
      const review = (decision: string, label: string) => () => {
        if (decision === 'changes' && !t.value.trim()) return void (status.textContent = 'Dites ce qu’il faut changer.');
        void act(label, () => tickets().reviewTicket(ticketId, { decision, comment: t.value.trim() || undefined } as never));
      };
      box.append(t, button('Valider', 'primary', review('approve', 'Relecture validée')), button('Changements', 'ghost', review('changes', 'Changements demandés')));
    } else if (kind === 'ticket_proposal') {
      const prop = (data.proposal ?? {}) as { title?: string; description?: string; projectId?: string };
      const projectId = prop.projectId ?? it.project?.id;
      if (projectId)
        box.append(
          button('Accepter le ticket', 'primary', () =>
            void act('Ticket créé', () => tickets().acceptTicketProposal(it.refId!, { projectId, title: prop.title ?? it.summary, description: prop.description, assignees: agentId ? [{ type: 'agent', id: agentId }] : undefined } as never)),
          ),
        );
      box.append(button('Refuser', 'ghost', () => void act('Proposition refusée', () => tickets().rejectTicketProposal(it.refId!))));
    } else {
      box.append(button('Marquer comme traité', 'ghost', () => void act('Traité', () => new InboxApi(this.config!).resolveInboxItem(it.id))));
    }
    box.append(status);
    li.append(box);
  }
}
