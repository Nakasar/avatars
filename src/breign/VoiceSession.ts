import { ResponseError, type VoiceSessionUio } from '@breign/client';
import { describeError } from './BreignService';
import { Resampler, toPcm16 } from './pcm';
import { transcriptionSocketUrl } from './TranscriptionStream';

/**
 * Session vocale native de Breign (speech-to-speech) : un WebSocket `/ws/voice` où part le micro
 * et d'où revient directement la voix de l'agent, sans transcription ni synthèse entre les deux.
 *
 * Protocole (doc « Native voice (speech-to-speech) ») :
 *  - une requête HTTP ouvre la session : `{ wsUrl, ticket, conversationId, audio }` ;
 *  - premier message sous 5 s : `{"type":"auth","ticket":"…"}`, puis attendre `session.ready` ;
 *  - trames binaires PCM16 mono dans les deux sens, aux débits annoncés par `audio` ;
 *  - une trame binaire reçue appartient à la dernière `response.started` ;
 *  - `session.closed { reason }` : après `shutdown` ou une coupure, on rouvre une session sur la
 *    même conversation ; après `idle` (2 min sans parole) ou `max_duration`, on **s'endort** :
 *    plus aucun audio n'est envoyé jusqu'à `wake()`, quand quelqu'un reparle.
 */

export interface VoiceFrame {
  type: string;
  itemId?: string;
  responseId?: string;
  kind?: 'answer' | 'hold';
  text?: string;
  delta?: string;
  final?: boolean | string;
  status?: string;
  interrupted?: boolean;
  label?: string;
  reason?: string;
  action?: { code: string; type?: string; [key: string]: unknown };
  offsetMs?: number;
  conversationId?: string;
  messageId?: string;
  role?: string;
  pendingToolCallId?: string;
  tool?: string;
  arguments?: unknown;
  code?: string;
  message?: string;
  fatal?: boolean;
  [key: string]: unknown;
}

export type VoiceSessionState = 'connecting' | 'ready' | 'asleep' | 'closed' | 'failed';

export interface VoiceSessionOptions {
  basePath: string;
  open: () => Promise<VoiceSessionUio>;
  onFrame: (f: VoiceFrame) => void;
  /** Voix de l'agent, PCM16 au débit `sampleRate`. */
  onAudio: (pcm: ArrayBuffer, sampleRate: number) => void;
  /** `replaced` : la conversation a été reprise ailleurs, il ne faut pas se battre pour elle. */
  onState: (s: VoiceSessionState, detail?: string, replaced?: boolean) => void;
}

const FRAME_MS = 100;
/** Audio gardé en dormant : la première syllabe, avant que la voix soit détectée. */
const PREROLL_MS = 800;
/** Audio gardé pendant la connexion : la phrase qui a réveillé la session n'est pas perdue. */
const BACKLOG_MS = 10_000;
const READY_TIMEOUT_MS = 10_000;
/** Une session qui tient ce temps est saine : le délai de reconnexion repart de zéro. */
const STABLE_MS = 30_000;
const MAX_FAILURES = 6;
/** Erreurs après lesquelles réessayer ne sert à rien. */
const PERMANENT: Record<string, string> = {
  LIMIT_EXCEEDED: 'limite ou budget de l’organisation atteint',
  MODEL_UNSUPPORTED: 'le modèle vocal de l’agent ne permet pas de session',
  VOICE_UNSUPPORTED_AGENT: 'cet agent ne peut pas utiliser la voix native (anonymiseur actif ?)',
};

export class VoiceSession {
  private ws?: WebSocket;
  /** Incrémenté à chaque connexion ou fermeture : une ouverture HTTP périmée est ignorée. */
  private epoch = 0;
  private failures = 0;
  private retryTimer?: number;
  private readyTimer?: number;
  private stableTimer?: number;
  private inputRate = 24000;
  private outputRate = 24000;
  private out: number[] = [];
  private resampler = new Resampler();
  private texts: string[] = [];
  private muted = false;
  state: VoiceSessionState = 'closed';

  constructor(private opts: VoiceSessionOptions) {}

  connect() {
    this.failures = 0;
    void this.openSocket();
  }

  /** Quelqu'un parle (ou écrit) : rouvre la session endormie. */
  wake() {
    if (this.state === 'asleep') this.connect();
  }

  /** Met la session en veille : plus d'audio envoyé, réveil par `wake()`. */
  sleep() {
    if (this.state !== 'connecting' && this.state !== 'ready') return;
    this.disconnect();
    this.setState('asleep');
  }

  close() {
    this.disconnect();
    this.out = [];
    this.texts = [];
    this.setState('closed');
  }

  /** Audio du micro (Float32 mono), envoyé en continu : c'est Breign qui détecte les tours. */
  pushAudio(samples: Float32Array, rate: number) {
    if (this.state === 'closed' || this.state === 'failed' || this.muted) return;
    this.resampler.push(samples, rate, this.inputRate, this.out);
    if (this.state === 'ready') return this.flushAudio();
    const max = (this.inputRate * (this.state === 'asleep' ? PREROLL_MS : BACKLOG_MS)) / 1000;
    if (this.out.length > max) this.out.splice(0, this.out.length - max);
  }

  /** Micro coupé : Breign n'attend plus d'audio et ne compte pas ce silence comme de l'inactivité. */
  setMuted(muted: boolean) {
    if (muted === this.muted) return;
    this.muted = muted;
    this.out = [];
    this.resampler.reset();
    if (this.state === 'ready') this.send({ type: 'mute', muted });
  }

  /** Message écrit : l'agent y répond à voix haute. Attend la connexion s'il le faut. */
  sendText(text: string) {
    this.texts.push(text.slice(0, 8000));
    if (this.state === 'ready') this.flushTexts();
    else this.wake();
  }

  interrupt() {
    this.send({ type: 'interrupt' });
  }

  /** Ce que l'utilisateur a vraiment entendu d'une réponse. */
  playback(itemId: string, playedMs: number) {
    this.send({ type: 'playback', itemId, playedMs: Math.round(playedMs) });
  }

  private async openSocket() {
    const epoch = ++this.epoch;
    this.setState('connecting');
    let info: VoiceSessionUio;
    try {
      info = await this.opts.open();
    } catch (e) {
      if (epoch !== this.epoch) return;
      // Refus de Breign (400 non configuré, 403, 404, 429 quota, 501…) : inutile d'insister.
      const status = e instanceof ResponseError ? e.response.status : 0;
      const detail = await describeError(e);
      if (epoch !== this.epoch) return;
      return (status >= 400 && status < 500) || status === 501 ? this.fail(detail) : this.retry(detail);
    }
    if (epoch !== this.epoch) return;
    this.setRates(info.audio);
    const ws = new WebSocket(transcriptionSocketUrl(this.opts.basePath, info.wsUrl));
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    this.readyTimer = window.setTimeout(() => ws.close(), READY_TIMEOUT_MS);
    ws.onopen = () => ws.send(JSON.stringify({ type: 'auth', ticket: info.ticket }));
    ws.onmessage = (ev) => {
      if (ws !== this.ws) return;
      if (ev.data instanceof ArrayBuffer) return this.opts.onAudio(ev.data, this.outputRate);
      let f: VoiceFrame;
      try {
        f = JSON.parse(ev.data);
      } catch {
        return;
      }
      this.onFrame(f);
    };
    ws.onclose = () => {
      if (ws === this.ws) this.retry('connexion perdue');
    };
  }

  private onFrame(f: VoiceFrame) {
    switch (f.type) {
      case 'session.ready':
        clearTimeout(this.readyTimer);
        this.setRates(f.audio as VoiceSessionUio['audio'] | undefined);
        this.stableTimer = window.setTimeout(() => (this.failures = 0), STABLE_MS);
        this.setState('ready');
        if (this.muted) this.send({ type: 'mute', muted: true });
        this.flushAudio();
        this.flushTexts();
        break;
      case 'error': {
        const why = PERMANENT[f.code ?? ''];
        if (why) return this.fail(`Voix native indisponible : ${why}.`);
        console.warn('[voix native]', f.code, f.message);
        if (f.fatal) return this.retry(f.message ?? f.code ?? 'erreur');
        break;
      }
      case 'session.closed':
        this.opts.onFrame(f);
        return this.onClosed(f.reason);
    }
    this.opts.onFrame(f);
  }

  private onClosed(reason?: string) {
    switch (reason) {
      case 'idle':
      case 'max_duration':
      case 'client':
        this.disconnect();
        this.out = [];
        return this.setState('asleep');
      case 'replaced':
        this.disconnect();
        return this.setState('closed', 'Cette conversation a été reprise ailleurs (autre onglet ou appareil).', true);
      case 'limit_exceeded':
        return this.fail(`Voix native indisponible : ${PERMANENT.LIMIT_EXCEEDED}.`);
      default: // shutdown, provider_error
        return this.retry(reason ?? 'session fermée');
    }
  }

  private retry(why: string) {
    this.disconnect();
    if (++this.failures >= MAX_FAILURES) return this.fail(`Voix native injoignable : ${why}`);
    this.setState('connecting');
    const delay = Math.min(500 * 2 ** (this.failures - 1), 15_000) + Math.random() * 300;
    this.retryTimer = window.setTimeout(() => void this.openSocket(), delay);
  }

  private fail(detail: string) {
    this.disconnect();
    this.setState('failed', detail);
  }

  /** Coupe la connexion en cours, proprement si elle est établie, sans changer d'état. */
  private disconnect() {
    this.epoch++;
    clearTimeout(this.retryTimer);
    clearTimeout(this.readyTimer);
    clearTimeout(this.stableTimer);
    const ws = this.ws;
    this.ws = undefined;
    if (ws?.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'stop' }));
    ws?.close();
  }

  private setRates(audio?: VoiceSessionUio['audio']) {
    const input = Number(audio?.input?.sampleRate) || this.inputRate;
    if (input !== this.inputRate) {
      // L'audio gardé est converti plutôt que perdu : c'est le début de la phrase.
      const kept: number[] = [];
      new Resampler().push(this.out, this.inputRate, input, kept);
      this.out = kept;
      this.inputRate = input;
    }
    this.outputRate = Number(audio?.output?.sampleRate) || this.outputRate;
  }

  private flushAudio() {
    const frame = Math.round((this.inputRate * FRAME_MS) / 1000);
    while (this.out.length >= frame) this.ws?.send(toPcm16(this.out.splice(0, frame)));
  }

  private flushTexts() {
    for (const text of this.texts.splice(0)) this.send({ type: 'text', text });
  }

  private send(m: Record<string, unknown>) {
    if (this.state === 'ready' && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  private setState(s: VoiceSessionState, detail?: string, replaced?: boolean) {
    if (s === this.state && !detail) return;
    this.state = s;
    this.opts.onState(s, detail, replaced);
  }
}
