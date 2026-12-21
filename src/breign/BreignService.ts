import {
  AgentApi,
  AppApi,
  AppStatusUio,
  Configuration,
  ConversationsApi,
  MeetingsApi,
  PromptsApi,
  ResponseError,
  type AgentUio,
  type ChatMessageUio,
  type HumanRequestAnswerUio,
  type HumanRequestSummaryUio,
  type ToolCallResultRequestUio,
  type ToolCallUio,
  type MeetingSegmentUio,
  type MeetingSessionResponseUio,
  type MeetingUio,
  type TranscriptionSessionUio,
  type VoiceSessionUio,
} from '@breign/client';
import { collectNativeActions, type NativeAction } from './nativeActions';
import { breignConfig, isSignedIn } from './oauth';

export interface BreignSettings {
  /** URL de l'API. En dev, `/breign-api` passe par le proxy Vite vers https://api.breign.eu. */
  basePath: string;
  apiKey: string;
  agentId: string;
  /** Application (avatar) Breign : active la voix (TTS) et la transcription configurées. */
  appId?: string;
  /**
   * Instance de l'application : chaque appareil ou onglet qui affiche l'avatar a la sienne
   * (une seule socket par instance). Vide : l'instance par défaut de l'app.
   */
  instanceId?: string;
  lang: string;
}

export interface ReplyProgress {
  /** Texte de la réponse déjà généré (cumulatif). */
  text: string;
  status: string;
  done: boolean;
  /** Outils appelés jusqu'ici dans cette réponse, dans l'ordre, puis celui en cours. */
  tools?: string[];
  /** Outil en cours d'appel, s'il y en a un. */
  current?: string;
}

/**
 * Appels d'outils qui attendent l'utilisateur (questionnaire `ask_user`, demande d'autorisation…) :
 * le tour de l'agent reste suspendu jusqu'à ce qu'on poste leur résultat.
 */
export type OnWaiting = (calls: ToolCallUio[], conversationId: string, messageId: string) => void;

/** Noms des outils d'un statut de message : ceux déjà utilisés, puis celui en cours d'appel. */
export function toolNames(st: { toolsUsed?: Array<{ name: string }>; toolCall?: { name: string } }): string[] {
  const used = (st.toolsUsed ?? []).map((t) => t.name).filter(Boolean);
  const cur = st.toolCall?.name;
  return cur && used[used.length - 1] !== cur ? [...used, cur] : used;
}

const TERMINAL = new Set(['completed', 'failed', 'moderated']);

/**
 * Accès à la plateforme Breign via le SDK `@breign/client`.
 *
 * Le dialogue reprend le fonctionnement de la CLI `breign chat` : envoi du message en mode
 * asynchrone (`?async=true`), puis lecture du statut du message de réponse, dont le contenu
 * grandit pendant la génération (`generating` → `completed`). On peut ainsi faire parler
 * l'avatar phrase par phrase, sans attendre la fin de la réponse.
 */
export class BreignService {
  private prompts: PromptsApi;
  private agents: AgentApi;
  private apps: AppApi;
  private meetings: MeetingsApi;
  private conversations: ConversationsApi;
  conversationId?: string;
  /** Dernier message de réponse suivi. */
  messageId?: string;
  /** Conversation menée par l'application (réponses reçues sur la web socket). */
  appConversationId?: string;
  private authSecret?: Promise<string>;
  private nativeVoice?: Promise<boolean>;

  constructor(readonly settings: BreignSettings) {
    // Clé API (X-API-Key) ou session OAuth (Authorization: Bearer, renouvelée au besoin).
    const config = new Configuration(breignConfig(settings));
    this.prompts = new PromptsApi(config);
    this.agents = new AgentApi(config);
    this.apps = new AppApi(config);
    this.meetings = new MeetingsApi(config);
    this.conversations = new ConversationsApi(config);
  }

  get configured() {
    return Boolean(isSignedIn(this.settings) && this.settings.agentId);
  }

  resetConversation() {
    this.conversationId = undefined;
    this.appConversationId = undefined;
  }

  private get instance() {
    const id = this.settings.instanceId?.trim();
    return id && id !== 'DEFAULT' ? id : undefined;
  }

  /**
   * Secret de l'application, pour authentifier sa web socket. Il est lu dans la liste des
   * apps de l'agent (`GET /agents/{agentId}/apps`) avec le compte connecté : il ne quitte
   * jamais la mémoire de la page.
   */
  appAuthSecret(): Promise<string> {
    const secret = (this.authSecret ??= (async () => {
      const { appId, agentId } = this.settings;
      const apps = await this.apps.getAppsForAgentId(agentId);
      const app = apps.find((a) => a.id === appId);
      if (!app) throw new Error('Application introuvable parmi celles de l’agent : vérifiez l’agent et l’application dans les réglages.');
      // Breign ne le donne qu'aux comptes qui peuvent modifier l'agent.
      if (!app.authSecret) throw new Error('votre compte ne peut pas lire le secret de cette application (droit de modifier l’agent requis).');
      return app.authSecret;
    })());
    secret.catch(() => (this.authSecret = undefined));
    return secret;
  }

  /**
   * Envoie un message par l'application : la requête rend la main tout de suite, la réponse
   * arrive sur la web socket (`INPUT`, `SAY`…) avec le `messageId` renvoyé ici.
   */
  async askApp(message: string): Promise<string | undefined> {
    const { appId, lang } = this.settings;
    if (!appId) throw new Error('Aucune application Breign configurée.');
    if (this.appConversationId) {
      const res = await this.apps.submitNewMessageToChat(appId, this.appConversationId, { message, lang }, this.instance);
      const r = res as unknown as { conversationId?: string; messageId?: string };
      if (r.conversationId) this.appConversationId = r.conversationId;
      return r.messageId;
    }
    const res = await this.apps.createAppChat(appId, { message, lang }, this.instance);
    this.appConversationId = res.conversationId;
    return res.messageId;
  }

  /**
   * Session de transcription en flux pour la conversation de l'app : chaque tour transcrit
   * part directement à l'agent dans cette conversation (trame `avatar.turn`), et la réponse
   * arrive sur la web socket de l'app. Exige une conversation déjà ouverte.
   */
  async openAppTranscription(): Promise<TranscriptionSessionUio> {
    const { appId, lang } = this.settings;
    if (!appId || !this.appConversationId) throw new Error('Aucune conversation d’application ouverte.');
    return this.apps.createAppChatTranscriptionSession(appId, this.appConversationId, this.instance, { lang });
  }

  // ------------------------------------------------------------ Voix native (voice-to-voice)

  /**
   * L'agent converse-t-il en voix native ? C'est la configuration Breign qui décide : le mode
   * vocal de l'application (`voiceMode: native`), ou la voix de l'agent quand il n'y a pas d'app.
   */
  hasNativeVoice(): Promise<boolean> {
    const known = (this.nativeVoice ??= (async () => {
      const { appId } = this.settings;
      if (appId) return (await this.apps.getAppById(appId)).voiceMode === 'native';
      return Boolean((await this.getAgent()).voice?.enabled);
    })());
    known.catch(() => (this.nativeVoice = undefined));
    return known;
  }

  /** Conversation menée à la voix : celle de l'application, sinon celle de l'agent. */
  get voiceConversationId() {
    return this.settings.appId ? this.appConversationId : this.conversationId;
  }

  /**
   * Ouvre une session vocale native, à la suite de la conversation en cours s'il y en a une.
   * Chaque (re)connexion en demande une nouvelle : le ticket ne sert qu'une fois.
   */
  async openVoiceSession(): Promise<VoiceSessionUio> {
    const { appId, agentId } = this.settings;
    const language = this.settings.lang.split('-')[0] || undefined;
    if (!appId) {
      const s = await this.agents.createAgentVoiceSession(agentId, { conversationId: this.conversationId, language });
      this.conversationId = s.conversationId;
      return s;
    }
    const s = this.appConversationId
      ? await this.apps.createAppChatVoiceSession(appId, this.appConversationId, this.instance, { language })
      : await this.apps.createAppVoiceSession(appId, this.instance, undefined, { language });
    this.appConversationId = s.conversationId;
    return s;
  }

  /** Appel d'outil à autoriser, avec ses détails ; à défaut, ce que la session vocale en a dit. */
  async approvalCall(r: { conversationId: string; messageId: string; pendingToolCallId: string; tool: string; arguments?: unknown }): Promise<ToolCallUio> {
    const calls = await this.pendingCalls(r.conversationId, r.messageId).catch(() => []);
    return (
      calls.find((c) => c.callId === r.pendingToolCallId) ??
      ({ callId: r.pendingToolCallId, tool: 'mcp_tool_approval', arguments: { tool: r.tool, arguments: r.arguments } } as unknown as ToolCallUio)
    );
  }

  // ------------------------------------------------------------ Mode réunion (API meetings)

  /** Réunions de l'utilisateur avec l'agent, les plus récentes d'abord. */
  async listMeetings(): Promise<MeetingUio[]> {
    return this.meetings.listAgentMeetings(this.settings.agentId);
  }

  /** Démarre une réunion transcrite avec l'agent, et sa session de transcription. */
  async startMeeting(title?: string): Promise<MeetingSessionResponseUio> {
    const language = this.settings.lang.split('-')[0];
    return this.meetings.startMeeting(this.settings.agentId, { title, language });
  }

  /** Rouvre la transcription d'une réunion active (après une coupure ou un rechargement). */
  async resumeMeeting(meetingId: string): Promise<MeetingSessionResponseUio> {
    return this.meetings.resumeMeetingTranscription(meetingId);
  }

  async getMeeting(meetingId: string): Promise<MeetingUio> {
    return this.meetings.getMeeting(meetingId);
  }

  /** Segments de la transcription à partir de `fromSeq` (inclus). */
  async meetingSegments(meetingId: string, fromSeq?: number, limit = 200): Promise<MeetingSegmentUio[]> {
    return this.meetings.listMeetingSegments(meetingId, fromSeq, limit);
  }

  /** Message écrit de l'hôte : traité comme une interpellation orale de l'agent. */
  async meetingMessage(meetingId: string, message: string) {
    return this.meetings.sendMeetingMessage(meetingId, { message });
  }

  /** Termine la réunion : l'agent rédige ensuite le compte rendu final. */
  async endMeeting(meetingId: string): Promise<MeetingUio> {
    return this.meetings.endMeeting(meetingId);
  }

  /** Prévient Breign que l'avatar s'est tu (l'utilisateur lui a coupé la parole). */
  async interruptApp() {
    if (!this.settings.appId) return;
    await this.apps.interruptApp(this.settings.appId, this.instance);
  }

  /** Fin de réponse : seul le client sait quand il a fini de parler. */
  async setAppIdle() {
    if (!this.settings.appId) return;
    await this.apps.setStatus(this.settings.appId, { status: AppStatusUio.Idle }, this.instance);
  }

  async listAgents(): Promise<AgentUio[]> {
    return this.agents.getAgents(undefined, undefined, 1, 100);
  }

  /** Applications (avatars) de l'agent, pour le choix dans les réglages. */
  async listApps(agentId = this.settings.agentId): Promise<{ id: string; name: string }[]> {
    const apps = await this.apps.getAppsForAgentId(agentId);
    return apps.map((a) => ({ id: a.id, name: a.name }));
  }

  /** Instances d'une application, pour le choix dans les réglages. */
  async listInstances(appId: string): Promise<{ id: string; name: string }[]> {
    return this.apps.getInstancesForAppId(appId);
  }

  async getAgent(): Promise<AgentUio> {
    return this.agents.getAgentById(this.settings.agentId);
  }

  /**
   * Envoie un message à l'agent et suit la génération de la réponse.
   * `onProgress` est appelé à chaque évolution du texte ; `onActions` reçoit, une fois la
   * réponse terminée, ses actions natives (montrer une image, ouvrir une page…).
   */
  async send(
    message: string,
    onProgress: (p: ReplyProgress) => void,
    signal?: AbortSignal,
    onActions?: (actions: NativeAction[]) => void,
    onWaiting?: OnWaiting,
  ): Promise<string> {
    const { agentId, lang } = this.settings;
    const res = this.conversationId
      ? await this.prompts.sendMessageToConversation(
          this.conversationId,
          { message, stream: true, lang },
          true,
        )
      : await this.prompts.createPrompt(agentId, { message, lang, stream: true }, true);
    this.conversationId = res.conversationId;
    this.messageId = res.messageId;

    // Réponse synchrone (serveur sans mode asynchrone) : le texte est déjà là.
    if (res.text) {
      onProgress({ text: res.text, status: 'completed', done: true });
      if (onActions) void this.fetchActions(res.conversationId, res.messageId, signal).then(onActions);
      return res.text;
    }
    return this.follow(res.conversationId, res.messageId, onProgress, signal, onActions, onWaiting);
  }

  /**
   * Suit la génération d'un message de réponse jusqu'à sa fin. Quand elle marque une pause, on
   * regarde si le tour attend l'utilisateur (`onWaiting`) : questionnaire, autorisation d'outil.
   */
  async follow(
    conversationId: string,
    messageId: string,
    onProgress: (p: ReplyProgress) => void,
    signal?: AbortSignal,
    onActions?: (actions: NativeAction[]) => void,
    onWaiting?: OnWaiting,
  ): Promise<string> {
    const res = { conversationId, messageId };
    this.conversationId = conversationId;
    this.messageId = messageId;
    let last = '';
    let lastCheck = 0;
    let waiting = '';
    let lastTools = 0;
    let delay = 250;
    for (;;) {
      if (signal?.aborted) throw new DOMException('Annulé', 'AbortError');
      await sleep(delay);
      const st = await this.prompts.getMessageStatus(res.conversationId, res.messageId);
      const text = st.content ?? '';
      const done = TERMINAL.has(st.status);
      const tools = toolNames(st);
      if (text !== last || done || tools.length !== lastTools) {
        last = text;
        lastTools = tools.length;
        onProgress({ text, status: st.status, done, tools, current: st.toolCall?.name });
        delay = 250;
      } else {
        delay = Math.min(delay * 1.4, 1200);
      }
      // La réponse ne bouge plus : attend-elle quelque chose de l'utilisateur ?
      if (onWaiting && !done && delay >= 600 && Date.now() - lastCheck > 1500) {
        lastCheck = Date.now();
        const calls = await this.pendingCalls(res.conversationId, res.messageId).catch(() => undefined);
        const key = calls?.map((c) => c.callId).join(',');
        if (calls && key !== waiting) {
          waiting = key!;
          onWaiting(calls, res.conversationId, res.messageId);
        }
      }
      if (done && waiting) onWaiting?.([], res.conversationId, res.messageId);
      if (st.status === 'failed') {
        throw new Error(st.error?.message ?? 'La génération de la réponse a échoué.');
      }
      if (st.status === 'moderated') {
        return text || 'Ce message a été bloqué par les règles de l’organisation.';
      }
      if (done) {
        if (onActions) void this.fetchActions(res.conversationId, res.messageId, signal).then(onActions);
        return text;
      }
    }
  }

  /** Appels d'outils d'un message qui attendent encore un résultat du client. */
  async pendingCalls(conversationId: string, messageId: string): Promise<ToolCallUio[]> {
    const res = await this.conversations.listMessageToolCalls(conversationId, messageId, true);
    return res.toolCalls.filter((c) => c.status === 'pending');
  }

  /** Répond à un appel d'outil suspendu : le tour de l'agent reprend. */
  async submitCall(conversationId: string, messageId: string, callId: string, result: ToolCallResultRequestUio) {
    return this.conversations.submitMessageToolCallResult(conversationId, messageId, callId, result);
  }

  /** Questions posées par les agents depuis leurs tâches (outil `Human_ask`), en attente. */
  async pendingHumanRequests(organizationId: string): Promise<HumanRequestSummaryUio[]> {
    return this.conversations.listPendingHumanRequests(organizationId);
  }

  async answerHumanRequest(callId: string, answer: HumanRequestAnswerUio) {
    return this.conversations.answerHumanRequest(callId, answer);
  }

  /** Un message complet (outils appelés, autorisations, questionnaires…). */
  async getMessage(conversationId: string, messageId: string): Promise<ChatMessageUio> {
    return this.prompts.getMessageById(conversationId, messageId);
  }

  /**
   * Actions natives d'un message (le statut de génération ne les porte pas : il faut relire
   * le message une fois terminé). Ne lève jamais : sans actions, renvoie une liste vide.
   */
  async fetchActions(conversationId: string, messageId: string, signal?: AbortSignal): Promise<NativeAction[]> {
    try {
      const msg = await this.prompts.getMessageById(conversationId, messageId, { signal });
      const actions = collectNativeActions(msg);
      if (actions.length) console.info('[breign] actions natives :', actions.map((a) => a.raw));
      return actions;
    } catch (e) {
      if ((e as Error).name !== 'AbortError') console.warn('[breign] actions du message illisibles', e);
      return [];
    }
  }

  /** Synthèse vocale avec la voix de l'application Breign. Renvoie l'URL de l'audio. */
  async textToSpeech(text: string): Promise<string | null> {
    if (!this.settings.appId) return null;
    const res = await this.apps.textToSpeech(this.settings.appId, { text, permanent: false });
    return res.audio.src;
  }

  /** Transcription d'un enregistrement WAV (configuration de l'application, sinon de l'agent). */
  async speechToText(wav: Blob): Promise<string> {
    const { appId, agentId, lang } = this.settings;
    const res = appId
      ? await this.apps.convertAppSpeechToText(appId, wav, lang)
      : await this.agents.convertAgentSpeechToText(agentId, wav, lang);
    return res.transcription;
  }
}

/** Message d'erreur lisible à partir d'une erreur du SDK. */
export async function describeError(e: unknown): Promise<string> {
  if (e instanceof ResponseError) {
    const status = e.response.status;
    let detail = '';
    try {
      const body = await e.response.clone().json();
      detail = body?.message ?? body?.error_description ?? body?.error ?? '';
    } catch {
      /* corps non JSON */
    }
    if (status === 401) return 'Session Breign expirée ou clé révoquée (401). Reconnectez-vous dans les réglages (⚙).';
    if (status === 403) return `Accès refusé (403)${detail ? ` : ${detail}` : ''}.`;
    if (status === 409) return `Conflit (409)${detail ? ` : ${detail}` : ''} — la réunion est peut-être terminée.`;
    if (status === 429) return `Limite atteinte (429)${detail ? ` : ${detail}` : ''}.`;
    if (status === 501) return `Fonction indisponible sur ce déploiement Breign (501)${detail ? ` : ${detail}` : ''}.`;
    if (status === 400) return `Requête refusée par Breign${detail ? ` : ${detail}` : ''}.`;
    if (status === 404) return `Ressource introuvable (404)${detail ? ` : ${detail}` : ''}. Vérifiez l’agent ou l’application.`;
    return `Erreur ${status}${detail ? ` : ${detail}` : ''}`;
  }
  if (e instanceof TypeError) {
    return 'Impossible de joindre l’API Breign (réseau ou CORS). En local, utilisez le proxy /breign-api.';
  }
  return e instanceof Error ? e.message : String(e);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
