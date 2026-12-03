import { Configuration, ConversationsApi, PromptsApi, type ChatSessionSummaryUio } from '@breign/client';
import { BreignService, describeError } from '../breign/BreignService';
import { breignConfig } from '../breign/oauth';
import { safeStreamingText, stripActions } from '../actions/parse';
import type { AppSettings } from '../settings';
import type { Villager } from './entities';
import { portrait } from './sprites';
import { demoReply, demoSessions } from './demo';

interface Msg {
  role: 'me' | 'agent' | 'info';
  text: string;
  el?: HTMLElement;
  pending?: boolean;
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
        t.messages = conv.messages
          .filter((m) => (m.role === 'USER' || m.role === 'ASSISTANT') && m.content?.trim())
          .map((m) => ({ role: m.role === 'USER' ? 'me' : 'agent', text: m.role === 'USER' ? m.content : stripActions(m.content) }));
        // Lu : les non-lus de ce fil disparaissent.
        const s = t.sessions.find((x) => x.id === id);
        if (s?.unreadCount) {
          void this.conversations?.markConversationAsRead(id).then(() => this.onRead?.(), () => {});
          s.unreadCount = 0;
        }
      }
    } catch (e) {
      t.messages = [{ role: 'info', text: `Historique illisible : ${await describeError(e)}` }];
    }
    if (v === this.v && t.current === id) this.render(t);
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
    const reply: Msg = { role: 'agent', text: '', pending: true };
    t.messages.push(me, reply);
    if (v === this.v) {
      this.log.querySelector('.empty')?.remove();
      this.append(me);
      this.append(reply);
    }
    t.busy = true;
    v.thinking = true;
    this.renderThreads(t);
    const wasNew = t.current === null;
    const key = `chat:${v.agent.id}:${Date.now()}`;
    const update = (s: string) => {
      reply.text = s;
      this.paint(reply);
    };
    try {
      if (t.service) {
        const final = await t.service.send(text, (p) => {
          update(p.done ? stripActions(p.text) : stripActions(safeStreamingText(p.text), false));
          if (p.tools?.length) this.onTools?.(v, p.tools, key);
        });
        update(stripActions(final));
        if (wasNew && t.service.conversationId) {
          t.current = t.service.conversationId;
          // Premier fil avec cet agent : il devient la conversation principale.
          if (!t.sessions.some((s) => s.isMain) && this.conversations && v.agent.organisationId)
            await this.conversations.setUserAgentConversation(v.agent.organisationId, v.agent.id, { conversationId: t.current }).catch(() => {});
        }
      } else await demoReply(v, text, update, (tools) => this.onTools?.(v, tools, key));
    } catch (e) {
      reply.role = 'info';
      update(await describeError(e));
    } finally {
      reply.pending = false;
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
    const div = document.createElement('div');
    div.className = `msg ${m.role}`;
    m.el = div;
    this.paint(m);
    this.log.append(div);
    this.log.scrollTop = this.log.scrollHeight;
  }

  private paint(m: Msg) {
    if (!m.el) return;
    m.el.classList.toggle('pending', Boolean(m.pending));
    m.el.classList.toggle('agent', m.role === 'agent');
    m.el.classList.toggle('info', m.role === 'info');
    if (m.role === 'agent') m.el.innerHTML = richText(m.text || (m.pending ? '' : '…'));
    else m.el.textContent = m.text;
    const nearBottom = this.log.scrollHeight - this.log.scrollTop - this.log.clientHeight < 80;
    if (nearBottom) this.log.scrollTop = this.log.scrollHeight;
  }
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
