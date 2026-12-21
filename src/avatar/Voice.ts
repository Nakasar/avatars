import { AudioLipsync, TextLipsync, type VisemeFrame } from './lipsync';
import { parseActions } from '../actions/parse';
import type { ActionCode } from '../actions/vocabulary';
import { PcmPlayer } from './PcmPlayer';

export type TtsFn = (text: string) => Promise<string | null>;

interface Utterance {
  text: string;
  audio: Promise<AudioBuffer | null>;
  /** Codes d'action, avec leur position relative (0–1) dans la phrase. */
  cues: Array<{ code: ActionCode; at: number }>;
  /** Appelés quand la phrase commence (ou est sautée), puis quand elle est finie. */
  onStart?: () => void;
  onEnd?: () => void;
}

export interface PreparedSpeech {
  /** Texte de la phrase (sous-titre, et voix du navigateur si l'audio manque). */
  text: string;
  /** Audio déjà synthétisé (`SAY.audio.src` de Breign). Absent : voix du navigateur. */
  audioSrc?: string;
  /** Texte muet : seul l'audio est joué (média sonore envoyé par Breign avec `text: "-"`). */
  silent?: boolean;
  onStart?: () => void;
  onEnd?: () => void;
}

/**
 * Voix de l'avatar : file de phrases à dire, synthèse (Breign ou navigateur), lecture et
 * lipsync. Les phrases sont synthétisées en avance pendant que la précédente est jouée.
 */
export class Voice {
  readonly ctx = new AudioContext();
  private analyser = this.ctx.createAnalyser();
  private audioLipsync = new AudioLipsync(this.analyser);
  private textLipsync = new TextLipsync();
  private queue: Utterance[] = [];
  private playing = false;
  /** Voix native de l'agent, reçue en flux (voir `NativeVoice`) : même sortie, même lip-sync. */
  readonly live = new PcmPlayer(this.ctx, this.analyser);
  private wasSpeaking = false;
  private mode: 'audio' | 'text' | 'idle' = 'idle';
  private current?: AudioBufferSourceNode;
  private generation = 0;
  private pendingCues: Array<{ code: ActionCode; timer: number }> = [];

  onSpeakingChange?: (speaking: boolean) => void;
  /** Un code d'action arrive au moment où la voix prononce le passage qui le contient. */
  onCue?: (code: ActionCode) => void;

  constructor(private tts: TtsFn, public lang = 'fr') {
    this.analyser.connect(this.ctx.destination);
    this.live.onPlayingChange = () => this.notify();
  }

  /** À appeler depuis un geste utilisateur (politique d'autoplay des navigateurs). */
  unlock() {
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  get speaking() {
    return this.playing || this.live.playing;
  }

  /**
   * Ajoute une phrase à dire. Elle peut contenir des codes d'action (`[ACTION.…]`) :
   * ils ne sont pas prononcés, mais déclenchés (`onCue`) au moment où la voix arrive à
   * leur place dans la phrase.
   */
  say(text: string) {
    const parsed = parseActions(text);
    const len = Math.max(1, parsed.text.length);
    const cues = parsed.cues.map((c) => ({ code: c.code, at: c.offset / len }));
    const clean = stripMarkdown(parsed.text);
    if (!clean && !cues.length) return;
    const audio = clean ? this.synthesize(clean) : Promise.resolve(null);
    this.queue.push({ text: clean, audio, cues });
    if (!this.playing) void this.drain();
  }

  /**
   * Ajoute une phrase dont l'audio est déjà prêt (réponse reçue sur la web socket de
   * l'application Breign). Les codes d'action restés dans le texte sont joués comme avec `say`.
   */
  sayPrepared(p: PreparedSpeech) {
    const parsed = parseActions(p.silent ? '' : p.text);
    const len = Math.max(1, parsed.text.length);
    const cues = parsed.cues.map((c) => ({ code: c.code, at: c.offset / len }));
    const clean = stripMarkdown(parsed.text);
    const audio = p.audioSrc ? this.load(p.audioSrc) : Promise.resolve(null);
    // Sans audio et sans texte, il n'y a rien à dire : la phrase est « jouée » aussitôt.
    this.queue.push({ text: p.audioSrc ? clean || ' ' : clean, audio, cues, onStart: p.onStart, onEnd: p.onEnd });
    if (!this.playing) void this.drain();
  }

  /** Une phrase est en cours ou en attente. */
  get busy() {
    return this.speaking || this.queue.length > 0;
  }

  stop() {
    this.generation++;
    this.clearCues();
    this.queue = [];
    this.current?.stop();
    speechSynthesis.cancel();
    this.textLipsync.clear();
    this.live.flush();
    this.setPlaying(false);
  }

  sample(dt: number): { visemes: VisemeFrame; energy: number } {
    if (this.mode === 'audio' || this.live.playing) return this.audioLipsync.sample(dt);
    return this.textLipsync.sample(dt);
  }

  private async synthesize(text: string): Promise<AudioBuffer | null> {
    try {
      const src = await this.tts(text);
      return src ? await this.load(src) : null;
    } catch (e) {
      console.warn('[voice] synthèse Breign indisponible, voix du navigateur utilisée', e);
      return null;
    }
  }

  /** Télécharge et décode un audio (les URL présignées de Breign expirent : tout de suite). */
  private async load(src: string): Promise<AudioBuffer | null> {
    try {
      const res = await fetch(src);
      if (!res.ok) throw new Error(`audio HTTP ${res.status}`);
      return await this.ctx.decodeAudioData(await res.arrayBuffer());
    } catch (e) {
      console.warn('[voice] audio illisible, voix du navigateur utilisée', e);
      return null;
    }
  }

  private async drain() {
    const gen = this.generation;
    this.setPlaying(true);
    while (this.queue.length && gen === this.generation) {
      const u = this.queue.shift()!;
      const buffer = await u.audio;
      if (gen !== this.generation) return;
      u.onStart?.();
      if (!u.text.trim() && !buffer) {
        // Codes seuls, sans rien à dire : ils s'appliquent tout de suite.
        for (const c of u.cues) this.onCue?.(c.code);
        u.onEnd?.();
        continue;
      }
      // Les codes sont placés au prorata de leur position dans la phrase.
      const duration = buffer ? buffer.duration : u.text.length * 0.065;
      this.scheduleCues(u.cues, duration);
      if (buffer) await this.playBuffer(buffer);
      else await this.speakWithBrowser(u.text);
      if (gen !== this.generation) return;
      this.clearCues(true);
      u.onEnd?.();
    }
    if (gen === this.generation) this.setPlaying(false);
  }

  private scheduleCues(cues: Utterance['cues'], duration: number) {
    for (const c of cues) {
      const delay = c.at * duration * 1000;
      if (delay < 30) {
        this.onCue?.(c.code);
        continue;
      }
      const pending = { code: c.code, timer: 0 };
      pending.timer = window.setTimeout(() => {
        this.pendingCues = this.pendingCues.filter((p) => p !== pending);
        this.onCue?.(c.code);
      }, delay);
      this.pendingCues.push(pending);
    }
  }

  /**
   * Annule les codes en attente (voix coupée), ou (`flush`) déclenche aussitôt ceux qui
   * restent quand la phrase s'est finie plus tôt que prévu.
   */
  private clearCues(flush = false) {
    const left = this.pendingCues;
    this.pendingCues = [];
    for (const p of left) {
      clearTimeout(p.timer);
      if (flush) this.onCue?.(p.code);
    }
  }

  private playBuffer(buffer: AudioBuffer) {
    return new Promise<void>((resolve) => {
      const src = this.ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(this.analyser);
      src.onended = () => resolve();
      this.current = src;
      this.mode = 'audio';
      src.start();
    });
  }

  private speakWithBrowser(text: string) {
    return new Promise<void>((resolve) => {
      if (!('speechSynthesis' in window)) return resolve();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = this.lang;
      const voice = pickVoice(this.lang);
      if (voice) u.voice = voice;
      u.rate = 1;
      this.mode = 'text';
      let sawBoundary = false;
      u.onboundary = (ev) => {
        if (ev.name !== 'word') return;
        sawBoundary = true;
        const word = text.slice(ev.charIndex).split(/\s/)[0];
        this.textLipsync.pushWord(word, u.rate);
      };
      u.onstart = () => {
        // Certains navigateurs n'émettent pas d'événements « boundary » : on programme tout.
        setTimeout(() => {
          if (!sawBoundary) for (const w of text.split(/\s+/)) this.textLipsync.pushWord(w, u.rate);
        }, 150);
      };
      u.onend = u.onerror = () => resolve();
      speechSynthesis.speak(u);
    });
  }

  private setPlaying(p: boolean) {
    if (this.playing === p) return;
    this.playing = p;
    if (!p) this.mode = 'idle';
    this.notify();
  }

  private notify() {
    if (this.speaking === this.wasSpeaking) return;
    this.wasSpeaking = this.speaking;
    this.onSpeakingChange?.(this.speaking);
  }
}

/**
 * Découpe un texte qui arrive au fil de l'eau en phrases complètes, pour les dire dès
 * qu'elles sont prêtes.
 */
export class SentenceChunker {
  private consumed = 0;

  /** Renvoie les nouvelles phrases complètes de `fullText` (texte cumulatif). */
  push(fullText: string, final = false): string[] {
    const rest = fullText.slice(this.consumed);
    const out: string[] = [];
    const re = /[^.!?…\n]+(?:[.!?…]+["»”)]*\s+|\n+)/g;
    let m: RegExpExecArray | null;
    let end = 0;
    while ((m = re.exec(rest))) {
      // Évite de couper trop court (« M. », « 1. »…) : au moins 25 caractères par morceau.
      if (m.index + m[0].length - end < 25 && !m[0].includes('\n')) continue;
      out.push(rest.slice(end, m.index + m[0].length).trim());
      end = m.index + m[0].length;
    }
    if (final && rest.slice(end).trim()) {
      out.push(rest.slice(end).trim());
      end = rest.length;
    }
    this.consumed += end;
    return out.filter(Boolean);
  }
}

function stripMarkdown(s: string) {
  return s
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_#>~|]+/g, '')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickVoice(lang: string): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith(lang));
  return (
    voices.find((v) => /natural|neural|premium|enhanced|google/i.test(v.name)) ?? voices[0]
  );
}
