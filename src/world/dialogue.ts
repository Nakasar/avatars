import { BreignService, describeError } from '../breign/BreignService';
import { safeStreamingText, stripActions } from '../actions/parse';
import type { AppSettings } from '../settings';
import type { Villager } from './entities';
import { portrait } from './sprites';
import { demoReply } from './demo';

interface Line {
  from: 'me' | 'npc' | 'info';
  text: string;
  el?: HTMLElement;
}

/** Conversation avec un villageois : une conversation Breign par agent, gardée le temps de la visite. */
class NpcChat {
  readonly lines: Line[] = [];
  service?: BreignService;
  busy = false;
  constructor(readonly villager: Villager, settings: AppSettings | null) {
    // Pas d'application : la conversation passe par l'API de chat de l'agent, en texte.
    if (settings) this.service = new BreignService({ ...settings, agentId: villager.agent.id, appId: '', instanceId: '' });
  }
}

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

/**
 * Boîte de dialogue façon jeu de rôle : portrait, nom, historique, champ de réponse.
 * Les réponses arrivent au fil de la génération (même flux que l'avatar : prompt asynchrone
 * puis lecture du statut du message).
 */
export class Dialogue {
  private chats = new Map<string, NpcChat>();
  private current?: NpcChat;
  private readonly root = $('dialog');
  private readonly log = $('dialog-log');
  private readonly input = $<HTMLInputElement>('dialog-input');
  private abort?: AbortController;
  onClose?: (v: Villager) => void;

  constructor(private settings: AppSettings | null) {
    $('dialog-form').addEventListener('submit', (e) => {
      e.preventDefault();
      const text = this.input.value.trim();
      if (text) void this.send(text);
    });
    $('dialog-close').addEventListener('click', () => this.close());
    this.input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') this.close();
      e.stopPropagation();
    });
  }

  get open() {
    return !this.root.hidden;
  }

  get villager() {
    return this.current?.villager;
  }

  show(v: Villager) {
    let chat = this.chats.get(v.agent.id);
    if (!chat) {
      chat = new NpcChat(v, this.settings);
      this.chats.set(v.agent.id, chat);
      const intro = v.agent.description || v.agent.role;
      if (intro) chat.lines.push({ from: 'info', text: intro });
    }
    this.current = chat;
    const pic = $('dialog-portrait');
    pic.replaceChildren();
    if (v.agent.picture) {
      const img = new Image();
      img.alt = '';
      img.src = v.agent.picture;
      img.onerror = () => img.replaceWith(portrait(v.look));
      pic.append(img);
    } else pic.append(portrait(v.look));
    $('dialog-name').textContent = v.agent.name;
    this.log.replaceChildren();
    for (const l of chat.lines) this.append(l);
    if (!chat.lines.some((l) => l.from !== 'info')) this.hintLine(v);
    this.root.hidden = false;
    this.input.value = '';
    this.input.placeholder = `Dites quelque chose à ${v.agent.name}…`;
    this.input.disabled = chat.busy;
    setTimeout(() => this.input.focus(), 0);
  }

  close() {
    if (!this.current) return;
    const v = this.current.villager;
    this.root.hidden = true;
    this.current = undefined;
    this.input.blur();
    this.onClose?.(v);
  }

  private hintLine(v: Villager) {
    const p = document.createElement('p');
    p.className = 'line hint';
    p.textContent = `${v.agent.name} se tourne vers vous.`;
    this.log.append(p);
  }

  private append(l: Line) {
    const p = document.createElement('p');
    p.className = `line ${l.from}`;
    if (l.from === 'me') {
      const b = document.createElement('b');
      b.textContent = 'Vous';
      p.append(b, document.createTextNode(` ${l.text}`));
    } else p.textContent = l.text;
    l.el = p;
    this.log.querySelector('.hint')?.remove();
    this.log.append(p);
    this.log.scrollTop = this.log.scrollHeight;
  }

  private async send(text: string) {
    const chat = this.current;
    if (!chat || chat.busy) return;
    const v = chat.villager;
    this.input.value = '';
    const me: Line = { from: 'me', text };
    chat.lines.push(me);
    this.append(me);
    const reply: Line = { from: 'npc', text: '…' };
    chat.lines.push(reply);
    this.append(reply);
    reply.el!.classList.add('pending');
    chat.busy = true;
    v.thinking = true;
    this.input.disabled = true;
    const update = (t: string) => {
      reply.text = t || '…';
      if (reply.el) reply.el.textContent = reply.text;
      if (chat === this.current) this.log.scrollTop = this.log.scrollHeight;
    };
    this.abort = new AbortController();
    try {
      if (chat.service) {
        const final = await chat.service.send(
          text,
          (p) => update(p.done ? stripActions(p.text) : stripActions(safeStreamingText(p.text), false)),
          this.abort.signal,
        );
        update(stripActions(final));
      } else {
        await demoReply(v, text, update);
      }
    } catch (e) {
      reply.from = 'info';
      reply.el?.classList.replace('npc', 'info');
      update(`(${await describeError(e)})`);
    } finally {
      reply.el?.classList.remove('pending');
      chat.busy = false;
      v.thinking = false;
      if (chat === this.current) {
        this.input.disabled = false;
        this.input.focus();
      }
    }
  }
}
