import {
  Configuration,
  ConversationsApi,
  PromptsApi,
  type ChatSessionSummaryUio,
  type ChatMessageUio,
  type HumanRequestSummaryUio,
  type ToolCallResultRequestUio,
  type ToolCallUio,
} from '@breign/client';
import { BreignService, describeError } from '../breign/BreignService';
import { breignConfig } from '../breign/oauth';
import { safeStreamingText, stripActions } from '../actions/parse';
import type { AppSettings } from '../settings';
import type { Villager } from './entities';
import { portrait } from './sprites';
import { answerDemoHumanRequest, demoHumanRequests, demoReply, demoSessions } from './demo';
import {
  approvalSummary,
  callCard,
  humanRequestCard,
  liveSteps,
  questionnaireSummary,
  stepsEl,
  stepsFromResults,
  talksToUser,
  type Step,
} from './interactions';

interface Msg {
  /** `card` : question ou demande d'autorisation, à laquelle on répond dans le chat. */
  role: 'me' | 'agent' | 'info' | 'card';
  text: string;
  el?: HTMLElement;
  pending?: boolean;
  /** Outils appelés pour cette réponse, dans l'ordre. */
  steps?: Step[];
  /** Ce qui s'est décidé pendant cette réponse (autorisations, questionnaires), relu de l'historique. */
  extras?: HTMLElement[];
  /** Carte à afficher telle quelle (elle garde son état). */
  node?: HTMLElement;
  /** Appel en attente que la carte résout. */
  callId?: string;
}

/** Ce que l'on sait des fils de discussion de l'utilisateur avec un agent. */
interface AgentThreads {
  service?: BreignService;
  sessions: ChatSessionSummaryUio[];
  /** Fil affiché ; `null` : nouveau fil, créé au premier message. */
  current: string | null;
  messages: Msg[];
  loaded: boolean;
  busy: boolean;
  /** Appels qui attendent l'utilisateur, par identifiant. */
  waiting: Set<string>;
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * Panneau de discussion avec un agent. Comme dans le chat Breign : on arrive dans sa
 * conversation principale (celle mémorisée côté Breign), avec tout son historique ; les autres
 * fils se choisissent dans la liste, et l'on peut en ouvrir un nouveau.
 */
export class Chat {
  private threads = new Map<string, AgentThreads>();
  private v?: Villager;
  private readonly root = $('chat');
  private readonly log = $('chat-log');
  private readonly input = $<HTMLTextAreaElement>('chat-input');
  private readonly select = $<HTMLSelectElement>('chat-thread');
  private conversations?: ConversationsApi;
  private prompts?: PromptsApi;
  onClose?: (v: Villager) => void;
  /** Les non-lus ont changé (relire l'aperçu des agents). */
  onRead?: () => void;
  /** Outils appelés par l'agent pendant sa réponse (liste cumulée, au fil du suivi). */
  onTools?: (v: Villager, tools: string[], key: string) => void;

  constructor(private settings: AppSettings | null) {
    if (settings) {
      const config = new Configuration(breignConfig(settings));
      this.conversations = new ConversationsApi(config);
      this.prompts = new PromptsApi(config);
    }
    $('chat-form').addEventListener('submit', (e) => {
      e.preventDefault();
      this.submit();
    });
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') return this.close();
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        this.submit();
      }
    });
    $('chat-close').addEventListener('click', () => this.close());
    $('chat-new').addEventListener('click', () => this.newThread());
    $('chat-main').addEventListener('click', () => void this.makeMain());
    this.select.addEventListener('change', () => {
      const id = this.select.value;
      if (id === '__new') this.newThread();
      else void this.openThread(id);
    });
  }

  get open() {
    return !this.root.hidden;
  }

  get villager() {
    return this.open ? this.v : undefined;
  }

  private t(v = this.v!): AgentThreads {
    let t = this.threads.get(v.agent.id);
    if (!t) {
      t = {
        service: this.settings ? new BreignService({ ...this.settings, agentId: v.agent.id, appId: '', instanceId: '' }) : undefined,
        sessions: [],
        current: null,
        messages: [],
        loaded: false,
        busy: false,
        waiting: new Set(),
      };
      this.threads.set(v.agent.id, t);
    }
    return t;
  }

  async show(v: Villager) {
    if (this.v && this.v !== v) this.onClose?.(this.v);
    this.v = v;
    const pic = $('chat-portrait');
    pic.replaceChildren();
    if (v.agent.picture) {
      const img = new Image();
      img.alt = '';
      img.src = v.agent.picture;
      img.onerror = () => img.replaceWith(portrait(v.look));
      pic.append(img);
    } else pic.append(portrait(v.look));
    $('chat-name').textContent = v.agent.name;
    $('chat-role').textContent = v.agent.role || v.agent.description || '';
    $('chat-role').title = v.agent.description ?? '';
    this.root.hidden = false;
    this.input.placeholder = `Écrire à ${v.agent.name}… (Entrée pour envoyer)`;
    const t = this.t(v);
    this.render(t);
    setTimeout(() => this.input.focus(), 0);
    if (!t.loaded) await this.loadSessions(v, true);
  }

  close() {
    if (!this.v || this.root.hidden) return;
    this.root.hidden = true;
    this.input.blur();
    this.onClose?.(this.v);
  }

  // ------------------------------------------------------------ Fils de discussion

  private async loadSessions(v: Villager, openMain: boolean) {
    const t = this.t(v);
    const orgId = v.agent.organisationId;
    try {
      if (!this.settings) t.sessions = demoSessions(v);
      else if (this.conversations && orgId) t.sessions = await this.conversations.listUserAgentConversations(orgId, v.agent.id, 1, 50);
      t.loaded = true;
    } catch (e) {
      t.loaded = true;
      if (v === this.v) this.info(t, `Fils de discussion indisponibles : ${await describeError(e)}`);
    }
    if (v !== this.v) return;
    if (openMain && t.current === null && !t.messages.length) {
      // La conversation principale, sinon la plus récente.
      const main = t.sessions.find((s) => s.isMain) ?? t.sessions[0];
      if (main) return this.openThread(main.id);
    }
    this.renderThreads(t);
  }

  private async openThread(id: string) {
    const v = this.v!;
    const t = this.t(v);
    t.current = id;
    t.messages = [{ role: 'info', text: 'Chargement de l’historique…' }];
    if (t.service) t.service.conversationId = id;
    this.render(t);
    try {
      if (!this.settings || !this.prompts) {
        const preview = demoSessions(v).find((s) => s.id === id)?.lastMessagePreview;
        t.messages = preview ? [{ role: 'agent', text: preview.content }] : [];
      } else {
        const conv = await this.prompts.getConversationById(id);
        t.messages = conv.messages.map(historyMsg).filter((m): m is Msg => Boolean(m));
        // Lu : les non-lus de ce fil disparaissent.
        const s = t.sessions.find((x) => x.id === id);
        if (s?.unreadCount) {
          void this.conversations?.markConversationAsRead(id).then(() => this.onRead?.(), () => {});
          s.unreadCount = 0;
        }
        // Tour suspendu (questions, autorisation) : on le reprend là où il attend.
        const last = [...conv.messages].reverse().find((m) => m.role === 'ASSISTANT');
        if (last && t.service && !t.busy) {
          const calls = await t.service.pendingCalls(id, last.id).catch(() => []);
          if (calls.length) {
            // Sa bulle repart de l'état du message, suivi en direct.
            if (t.messages[t.messages.length - 1]?.role === 'agent') t.messages.pop();
            void this.resume(v, t, id, last.id, calls);
          }
        }
      }
    } catch (e) {
      t.messages = [{ role: 'info', text: `Historique illisible : ${await describeError(e)}` }];
    }
    if (v === this.v && t.current === id) this.render(t);
    void this.loadHumanRequests(v, t, id);
  }

  /** Questions que l'agent pose depuis ses tâches : affichées au bas du fil ouvert. */
  private async loadHumanRequests(v: Villager, t: AgentThreads, id: string) {
    let reqs: HumanRequestSummaryUio[] = [];
    try {
      if (!this.settings) reqs = demoHumanRequests(v);
      else if (t.service && v.agent.organisationId) reqs = (await t.service.pendingHumanRequests(v.agent.organisationId)).filter((r) => r.agentId === v.agent.id);
    } catch {
      return; // indisponible sur ce déploiement : rien à montrer
    }
    if (t.current !== id) return;
    for (const r of reqs) {
      if (t.messages.some((m) => m.callId === r.callId)) continue;
      const node = humanRequestCard(r, async (answer) => {
        try {
          if (t.service) await t.service.answerHumanRequest(r.callId, answer);
          else answerDemoHumanRequest();
        } catch (e) {
          throw new Error(await describeError(e));
        }
        this.resolved(v, t, r.callId);
        this.onRead?.();
      });
      this.addCard(v, t, { role: 'card', text: '', node, callId: r.callId });
    }
  }

  private addCard(v: Villager, t: AgentThreads, m: Msg) {
    t.waiting.add(m.callId!);
    v.waiting = true;
    t.messages.push(m);
    if (v === this.v && t === this.t()) {
      this.log.querySelector('.empty')?.remove();
      this.append(m);
    }
  }

  private resolved(v: Villager, t: AgentThreads, callId: string) {
    t.waiting.delete(callId);
    v.waiting = t.waiting.size > 0;
  }

  /** Cartes des appels qui attendent l'utilisateur (sans doublon). */
  private showCalls(v: Villager, t: AgentThreads, calls: ToolCallUio[], submit: (c: ToolCallUio, r: ToolCallResultRequestUio) => Promise<void>, reply?: Msg) {
    for (const c of calls) {
      if (t.messages.some((m) => m.callId === c.callId)) continue;
      const node = callCard(c, async (r) => {
        await submit(c, r);
        this.resolved(v, t, c.callId);
        // La suite de la réponse se lit sous la carte à laquelle on vient de répondre.
        if (reply && !t.waiting.size) this.moveToEnd(t, reply);
      });
      this.addCard(v, t, { role: 'card', text: '', node, callId: c.callId });
    }
  }

  private moveToEnd(t: AgentThreads, m: Msg) {
    const i = t.messages.indexOf(m);
    if (i < 0 || i === t.messages.length - 1) return;
    t.messages.splice(i, 1);
    t.messages.push(m);
    if (m.el?.parentElement === this.log) {
      this.log.append(m.el);
      this.log.scrollTop = this.log.scrollHeight;
    }
  }

  /** Répond à un appel suspendu par l'API ; une erreur devient un message lisible sur la carte. */
  private submitter(t: AgentThreads, conversationId: string, messageId: string) {
    return async (c: ToolCallUio, r: ToolCallResultRequestUio) => {
      try {
        await t.service!.submitCall(conversationId, messageId, c.callId, r);
      } catch (e) {
        throw new Error(await describeError(e));
      }
    };
  }

  private newThread() {
    const t = this.t();
    if (t.busy) return;
    t.current = null;
    t.messages = [];
    t.service?.resetConversation();
    this.render(t);
    this.input.focus();
  }

  /** Fait du fil affiché la conversation principale avec cet agent (mémorisée par Breign). */
  private async makeMain() {
    const v = this.v!;
    const t = this.t(v);
    if (!t.current) return;
    try {
      if (this.conversations && v.agent.organisationId)
        await this.conversations.setUserAgentConversation(v.agent.organisationId, v.agent.id, { conversationId: t.current });
      for (const s of t.sessions) s.isMain = s.id === t.current;
      this.renderThreads(t);
    } catch (e) {
      this.info(t, `Impossible d’en faire la conversation principale : ${await describeError(e)}`);
    }
  }

  // ------------------------------------------------------------ Envoi

  private submit() {
    const text = this.input.value.trim();
    if (text) void this.send(text);
  }

  private async send(text: string) {
    const v = this.v;
    if (!v) return;
    const t = this.t(v);
    if (t.busy) return;
    this.input.value = '';
    t.messages = t.messages.filter((m) => !(m.role === 'info' && m.text.startsWith('Chargement')));
    const me: Msg = { role: 'me', text };
    t.messages.push(me);
    if (v === this.v) {
      this.log.querySelector('.empty')?.remove();
      this.append(me);
    }
    const wasNew = t.current === null;
    await this.reply(v, t, async (onProgress, onWaiting, reply) => {
      if (!t.service) {
        await demoReply(v, text, (s) => onProgress({ text: s, done: false }), (tools) => onProgress({ tools, done: false }), (call) =>
          new Promise((resolve) => this.showCalls(v, t, [call], async (_c, r) => resolve(r), reply())),
        );
        return;
      }
      const final = await t.service.send(text, onProgress, undefined, undefined, onWaiting);
      onProgress({ text: final, done: true });
      if (wasNew && t.service.conversationId) {
        t.current = t.service.conversationId;
        // Premier fil avec cet agent : il devient la conversation principale.
        if (!t.sessions.some((s) => s.isMain) && this.conversations && v.agent.organisationId)
          await this.conversations.setUserAgentConversation(v.agent.organisationId, v.agent.id, { conversationId: t.current }).catch(() => {});
      }
    });
  }

  /** Reprend un tour suspendu, trouvé en rouvrant le fil : ses cartes, puis la suite de la réponse. */
  private async resume(v: Villager, t: AgentThreads, conversationId: string, messageId: string, calls: ToolCallUio[]) {
    await this.reply(v, t, async (onProgress, onWaiting) => {
      onWaiting(calls, conversationId, messageId);
      const final = await t.service!.follow(conversationId, messageId, onProgress, undefined, undefined, onWaiting);
      onProgress({ text: final, done: true });
    });
  }

  /**
   * Une réponse de l'agent : bulle qui se remplit, outils appelés au fil de l'eau, cartes quand
   * le tour attend l'utilisateur. `run` mène la génération et rappelle ces deux fonctions.
   */
  private async reply(
    v: Villager,
    t: AgentThreads,
    run: (
      onProgress: (p: { text?: string; tools?: string[]; current?: string; done: boolean }) => void,
      onWaiting: (calls: ToolCallUio[], conversationId: string, messageId: string) => void,
      reply: () => Msg,
    ) => Promise<void>,
  ) {
    const reply: Msg = { role: 'agent', text: '', pending: true };
    t.messages.push(reply);
    if (v === this.v && t === this.t()) this.append(reply);
    t.busy = true;
    v.thinking = true;
    this.renderThreads(t);
    const key = `chat:${v.agent.id}:${Date.now()}`;
    let tools: string[] = [];
    try {
      await run(
        (p) => {
          if (p.text !== undefined) reply.text = p.done ? stripActions(p.text) : stripActions(safeStreamingText(p.text), false);
          if (p.tools) {
            tools = p.tools;
            const work = tools.filter((n) => !talksToUser(n));
            if (work.length) this.onTools?.(v, work, key);
          }
          reply.steps = tools.length ? liveSteps(tools, p.current ?? (t.service ? undefined : tools[tools.length - 1]), p.done || Boolean(reply.text)) : undefined;
          this.paint(reply);
        },
        (calls, conversationId, messageId) => {
          v.thinking = !calls.length;
          if (calls.length) this.showCalls(v, t, calls, this.submitter(t, conversationId, messageId), reply);
        },
        () => reply,
      );
      // Les étapes définitives (et leurs erreurs) sont dans le message enregistré.
      const s = t.service;
      if (s?.conversationId && s.messageId) {
        const msg = await s.getMessage(s.conversationId, s.messageId).catch(() => undefined);
        const steps = stepsFromResults(msg?.toolResults);
        if (steps.length) reply.steps = steps;
      }
    } catch (e) {
      reply.role = 'info';
      reply.steps = undefined;
      reply.text = await describeError(e);
    } finally {
      reply.pending = false;
      if (reply.steps) reply.steps = reply.steps.map((x) => (x.state === 'run' ? { ...x, state: 'ok' } : x));
      this.paint(reply);
      t.busy = false;
      v.thinking = false;
    }
    if (this.settings) await this.loadSessions(v, false);
    else this.renderThreads(t);
  }

  // ------------------------------------------------------------ Affichage

  private render(t: AgentThreads) {
    this.renderThreads(t);
    this.log.replaceChildren();
    if (!t.messages.length) {
      const p = document.createElement('p');
      p.className = 'empty';
      p.textContent =
        t.current === null && t.sessions.length
          ? 'Nouveau fil : votre premier message ouvre une nouvelle conversation avec cet agent.'
          : t.loaded
            ? 'Pas encore de conversation avec cet agent. Écrivez-lui !'
            : 'Chargement de vos conversations…';
      this.log.append(p);
    }
    for (const m of t.messages) this.append(m);
    this.log.scrollTop = this.log.scrollHeight;
  }

  private renderThreads(t: AgentThreads) {
    const sel = this.select;
    sel.replaceChildren();
    const fmt = (d: string | null) => (d ? new Date(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : '');
    for (const s of t.sessions) {
      const title = s.title?.trim() || s.lastMessagePreview?.content?.slice(0, 40) || 'Sans titre';
      const label = `${s.isMain ? '★ ' : ''}${title}${s.lastMessageAt ? ` · ${fmt(s.lastMessageAt)}` : ''}${s.unreadCount ? ` (${s.unreadCount} non lu${s.unreadCount > 1 ? 's' : ''})` : ''}`;
      sel.add(new Option(label, s.id));
    }
    if (t.current === null || !t.sessions.some((s) => s.id === t.current)) {
      sel.add(new Option(t.current === null ? '✎ Nouveau fil' : 'Fil en cours', t.current ?? '__new'));
    }
    sel.value = t.current ?? '__new';
    sel.disabled = t.busy;
    $<HTMLButtonElement>('chat-new').disabled = t.busy;
    const current = t.sessions.find((s) => s.id === t.current);
    const mainBtn = $<HTMLButtonElement>('chat-main');
    mainBtn.disabled = !current || current.isMain || t.busy;
    mainBtn.title = current?.isMain ? 'Conversation principale' : 'En faire la conversation principale';
    mainBtn.classList.toggle('on', Boolean(current?.isMain));
    $('chat-count').textContent = t.sessions.length ? `${t.sessions.length} fil${t.sessions.length > 1 ? 's' : ''}` : '';
  }

  private info(t: AgentThreads, text: string) {
    const m: Msg = { role: 'info', text };
    t.messages.push(m);
    this.append(m);
  }

  private append(m: Msg) {
    if (m.node) {
      m.el = m.node;
      this.log.append(m.node);
      this.log.scrollTop = this.log.scrollHeight;
      return;
    }
    const div = document.createElement('div');
    div.className = `msg ${m.role}`;
    m.el = div;
    this.paint(m);
    this.log.append(div);
    this.log.scrollTop = this.log.scrollHeight;
  }

  private paint(m: Msg) {
    if (!m.el || m.node) return;
    m.el.classList.toggle('pending', Boolean(m.pending));
    m.el.classList.toggle('agent', m.role === 'agent');
    m.el.classList.toggle('info', m.role === 'info');
    if (m.role === 'agent') {
      const open = m.el.querySelector<HTMLDetailsElement>('details.steps')?.open;
      m.el.replaceChildren();
      if (m.steps?.length) {
        const steps = stepsEl(m.steps, m.pending ? !m.text : Boolean(open));
        m.el.append(steps);
      }
      const body = document.createElement('div');
      body.className = 'body';
      body.innerHTML = richText(m.text || (m.pending || m.steps?.length || m.extras?.length ? '' : '…'));
      if (body.innerHTML) m.el.append(body);
      for (const x of m.extras ?? []) m.el.append(x);
    } else m.el.textContent = m.text;
    const nearBottom = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 80;
    if (nearBottom) this.log.scrollTop = this.log.scrollHeight;
  }
}

/** Message de l'historique : texte, outils appelés et décisions prises (sinon rien à montrer). */
function historyMsg(m: ChatMessageUio): Msg | undefined {
  if (m.role === 'USER') return m.content?.trim() ? { role: 'me', text: m.content } : undefined;
  if (m.role !== 'ASSISTANT') return undefined;
  const steps = stepsFromResults(m.toolResults);
  const extras = [...(m.questionnaires ?? []).map(questionnaireSummary), ...(m.approvals ?? []).map(approvalSummary)];
  const text = stripActions(m.content ?? '');
  if (!text.trim() && !steps.length && !extras.length) return undefined;
  return { role: 'agent', text, steps: steps.length ? steps : undefined, extras: extras.length ? extras : undefined };
}

/** Markdown minimal et sûr (texte échappé) : blocs de code, `code`, **gras**, *italique*, liens. */
export function richText(src: string) {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const parts = src.split(/```[\w-]*\n?/);
  return parts
    .map((part, i) => {
      if (i % 2) return `<pre><code>${esc(part.replace(/\n$/, ''))}</code></pre>`;
      let h = esc(part);
      h = h.replace(/`([^`\n]+)`/g, '<code>$1</code>');
      h = h.replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');
      h = h.replace(/(^|[^*])\*([^*\n]+)\*/g, '$1<i>$2</i>');
      h = h.replace(/^#{1,6} (.+)$/gm, '<b>$1</b>');
      h = h.replace(/^[-*] (.+)$/gm, '• $1');
      h = h.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
      h = h.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');
      return h;
    })
    .join('');
}
