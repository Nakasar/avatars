import type { Character } from '../avatar/Character';
import type { Voice } from '../avatar/Voice';
import { stripActions } from '../actions/parse';
import type { AppMessage } from '../breign/AppSocket';
import type { BreignService } from '../breign/BreignService';
import { VoiceSession, type VoiceFrame } from '../breign/VoiceSession';
import type { ConversationEvents, ConversationState } from './Conversation';

/** Demande d'autorisation d'outil faite pendant la conversation (`approval.required`). */
export interface VoiceApproval {
  conversationId: string;
  messageId: string;
  pendingToolCallId: string;
  tool: string;
  label?: string;
  arguments?: unknown;
}

export interface NativeVoiceHost {
  events: ConversationEvents;
  avatar: () => Character | undefined;
  setState: (s: ConversationState) => void;
  /** Première réponse d'un tour : l'avatar passe en mode parole, les effets précédents s'arrêtent. */
  replyStarted: () => void;
  /** La voix native n'est pas (ou plus) disponible. */
  onFailed: (detail: string) => void;
  /** La conversation a été reprise par un autre client. */
  onReplaced: (detail: string) => void;
}

/** Sans réponse dans ce délai après la fin de la parole, l'avatar rend la main. */
const TURN_WAIT_MS = 10_000;
/** Une même action annoncée par les deux canaux (session et web socket) n'est jouée qu'une fois. */
const SAME_ACTION_MS = 2000;

/**
 * Conversation en voix native (voice-to-voice) : le micro part en continu vers l'agent, qui
 * répond directement à la voix. Breign détecte les tours et les interruptions ; ce côté-ci joue
 * la voix, se tait dès `speech.started`, et traduit la session en attitudes de l'avatar.
 */
export class NativeVoice {
  private session: VoiceSession;
  /** Dernière réponse annoncée, à qui l'audio reçu appartient (absente après une coupure). */
  private receiving?: string;
  /** L'agent n'a pas fini de produire cette réponse. */
  private generating = false;
  /** Réponses coupées : leurs trames encore en route sont ignorées. */
  private cut = new Set<string>();
  /** L'agent a commencé à répondre (ou à agir) dans ce tour. */
  private replying = false;
  /** Paroles de l'utilisateur dans ce tour, par segment. */
  private userText = new Map<string, string>();
  private agentText = '';
  private agentItem?: string;
  private holding = false;
  private mediaShown = false;
  private turn = 0;
  private waitTimer?: number;
  private lastAction = { code: '', at: 0 };

  constructor(
    private voice: Voice,
    private breign: BreignService,
    private host: NativeVoiceHost,
  ) {
    this.session = new VoiceSession({
      basePath: breign.settings.basePath,
      open: () => breign.openVoiceSession(),
      onFrame: (f) => this.onFrame(f),
      onAudio: (pcm, rate) => {
        if (this.receiving) voice.live.push(pcm, rate);
      },
      onState: (s, detail, replaced) => {
        if (s !== 'ready') this.lostSession();
        host.events.onLiveTranscription?.(s === 'ready');
        if (s === 'failed') host.onFailed(detail ?? 'Voix native indisponible.');
        else if (replaced) host.onReplaced(detail!);
      },
    });
    voice.live.onProgress = (id, ms) => this.session.playback(id, ms);
  }

  start() {
    this.session.connect();
  }

  close() {
    clearTimeout(this.waitTimer);
    this.receiving = undefined;
    this.voice.live.flush();
    this.session.close();
    this.host.events.onActivity?.();
    this.host.events.onApproval?.(undefined);
  }

  /** Met la session en veille (mode réunion) ; elle se rouvre quand on reparle à l'avatar. */
  sleep() {
    this.silence();
    this.session.sleep();
  }

  /** Voix détectée localement : rouvre la session si Breign l'avait fermée pour inactivité. */
  wake() {
    this.session.wake();
  }

  pushMic(frame: Float32Array, rate: number, muted: boolean) {
    this.session.setMuted(muted);
    if (!muted) this.session.pushAudio(frame, rate);
  }

  sendText(text: string) {
    this.interrupt();
    this.newTurn();
    this.host.events.onUserText?.(text);
    this.session.sendText(text);
    this.think('thinking');
  }

  /** L'utilisateur coupe l'avatar autrement qu'en parlant (Échap, message écrit). */
  interrupt() {
    if (!this.generating && !this.voice.live.playing) return;
    this.silence();
    this.session.interrupt();
  }

  /** L'avatar vient de se taire : a-t-il fini, ou l'agent travaille-t-il encore ? */
  afterSpeech() {
    if (this.holding) this.think('thinking');
    else this.idle();
  }

  /**
   * Message de la web socket de l'application. La voix et les actions passent déjà par la
   * session : on ne garde de la socket que ce que la session ne porte pas. Renvoie `false`
   * pour laisser le traitement habituel (`SAY` d'un opérateur, relances).
   */
  onAppMessage(m: AppMessage): boolean {
    switch (m.type) {
      case 'SHOW_IMAGE':
        if (m.image?.src) this.showImage(m.image);
        return true;
      case 'DO_ACTION':
        // Avec `voice`, c'est la copie de la trame `app.action` de la session.
        if (m.action && !m.voice) this.playAction(m.action);
        return true;
      case 'INPUT':
      case 'INTERRUPT':
      case 'SAY_FILLER':
      case 'VOICE_STATE':
        return true;
    }
    return false;
  }

  private onFrame(f: VoiceFrame) {
    const { events } = this.host;
    const avatar = this.host.avatar();
    switch (f.type) {
      case 'speech.started': {
        const bargeIn = this.voice.live.playing;
        this.silence();
        if (this.replying) this.newTurn();
        clearTimeout(this.waitTimer);
        if (bargeIn) avatar?.setExpression('surprised', 0.25);
        avatar?.setMode('listening');
        setTimeout(() => avatar?.setExpression('listening', 0.8), bargeIn ? 400 : 0);
        this.host.setState('user-speaking');
        return;
      }
      case 'speech.stopped':
        avatar?.nod();
        this.think('transcribing');
        return;
      case 'transcript.user': {
        if (f.text?.trim()) this.userText.set(f.itemId ?? '', f.text.trim());
        const all = [...this.userText.values()].join(' ');
        if (!all) return;
        events.onUserText?.(all);
        // La transcription arrive souvent après le début de la réponse : son sous-titre reste.
        if (this.agentText) events.onAgentText?.(stripActions(this.agentText), false);
        return;
      }
      case 'response.started':
        if (!f.itemId) return;
        clearTimeout(this.waitTimer);
        this.receiving = f.itemId;
        this.generating = true;
        this.voice.live.begin(f.itemId);
        this.beginReply();
        return;
      case 'transcript.agent': {
        if (!f.itemId || this.cut.has(f.itemId)) return;
        if (f.itemId !== this.agentItem) {
          this.agentItem = f.itemId;
          this.agentText = '';
        }
        const full = typeof f.final === 'string' ? f.final : f.final ? f.text : undefined;
        this.agentText = full ?? this.agentText + (f.delta ?? '');
        events.onAgentText?.(stripActions(this.agentText), full !== undefined);
        return;
      }
      case 'response.done':
        if (!f.itemId) return;
        if (f.itemId === this.receiving) {
          this.generating = false;
          if (f.interrupted) {
            this.silence();
            this.afterSpeech();
          }
        }
        this.voice.live.end(f.itemId);
        if (f.status === 'failed') events.onError?.('L’agent n’a pas pu répondre. Reposez-lui la question.');
        if (!this.voice.speaking && !f.interrupted) this.afterSpeech();
        return;
      case 'tool.started':
      case 'hold.started':
        this.holding = true;
        events.onActivity?.(f.label);
        if (!this.voice.speaking) this.think('thinking');
        return;
      case 'tool.finished':
      case 'hold.ended':
        this.holding = false;
        events.onActivity?.();
        if (!this.voice.speaking && !this.generating) this.think('thinking');
        return;
      case 'approval.required':
        if (f.conversationId && f.messageId && f.pendingToolCallId) {
          events.onApproval?.({
            conversationId: f.conversationId,
            messageId: f.messageId,
            pendingToolCallId: f.pendingToolCallId,
            tool: f.tool ?? '',
            label: f.label,
            arguments: f.arguments,
          });
        }
        return;
      case 'approval.resolved':
        events.onApproval?.(undefined, f.pendingToolCallId);
        return;
      case 'app.action': {
        const action = f.action;
        if (!action || (f.itemId && this.cut.has(f.itemId))) return;
        if (f.itemId) this.voice.live.at(f.itemId, f.offsetMs ?? 0, () => this.playAction(action));
        else this.playAction(action);
        return;
      }
      case 'message.saved':
        if (f.role === 'assistant' && f.messageId) void this.showSavedMedia(f.messageId);
        return;
    }
  }

  private playAction(action: NonNullable<AppMessage['action']>) {
    const code = JSON.stringify([action.code, action.animationId]);
    const now = performance.now();
    if (code === this.lastAction.code && now - this.lastAction.at < SAME_ACTION_MS) return;
    this.lastAction = { code, at: now };
    this.beginReply();
    if (String(action.type).toUpperCase() === 'APP_SHOW_PAGE') this.mediaShown = true;
    this.host.events.onAppAction?.(action);
  }

  private showImage(image: { src: string; title?: string }) {
    this.beginReply();
    this.mediaShown = true;
    this.host.events.onNativeActions?.([{ code: 'SHOW_IMAGE', kind: 'image', url: image.src, title: image.title, raw: image }]);
  }

  /** Images et pages du message enregistré, si la web socket ne les a pas déjà montrées. */
  private async showSavedMedia(messageId: string) {
    const conversationId = this.breign.voiceConversationId;
    if (!conversationId) return;
    const turn = this.turn;
    const actions = await this.breign.fetchActions(conversationId, messageId);
    if (actions.length && !this.mediaShown && turn === this.turn) this.host.events.onNativeActions?.(actions);
  }

  /** Se tait et ignore la suite de la réponse en cours. */
  private silence() {
    if (this.receiving) this.cut.add(this.receiving);
    for (const id of this.voice.live.pending) this.cut.add(id);
    this.receiving = undefined;
    this.generating = false;
    this.voice.stop();
  }

  private newTurn() {
    this.turn++;
    this.replying = false;
    this.holding = false;
    this.mediaShown = false;
    this.userText.clear();
    this.agentText = '';
    this.agentItem = undefined;
  }

  /** Une seule fois par tour : une action peut précéder la voix, elle ne doit pas être effacée. */
  private beginReply() {
    if (this.replying) return;
    this.replying = true;
    this.host.replyStarted();
  }

  private lostSession() {
    if (this.receiving) this.voice.live.end(this.receiving); // ce qui est reçu finit d'être dit
    this.receiving = undefined;
    this.generating = false;
    this.holding = false;
    this.host.events.onActivity?.();
    if (!this.voice.speaking) this.idle();
  }

  private think(state: 'thinking' | 'transcribing') {
    const avatar = this.host.avatar();
    avatar?.setMode('thinking');
    avatar?.setExpression('thinking', 0.5);
    this.host.setState(state);
    clearTimeout(this.waitTimer);
    // Rien ne vient (bruit, mot inaudible…) : l'avatar rend la main. Un outil, lui, peut durer.
    this.waitTimer = window.setTimeout(() => {
      if (!this.holding && !this.voice.speaking) this.idle();
    }, TURN_WAIT_MS);
  }

  private idle() {
    this.host.avatar()?.setMode('idle');
    this.host.setState('idle');
  }
}
