import { fromPcm16, Resampler } from '../breign/pcm';

interface Item {
  id: string;
  /** Morceaux programmés, en secondes de l'AudioContext. */
  parts: Array<{ start: number; duration: number }>;
  done: boolean;
  cues: Array<{ at: number; fire: () => void }>;
}

/** Avance prise avant de jouer : absorbe la gigue du réseau. */
const JITTER_S = 0.1;
const TICK_MS = 40;
const REPORT_MS = 250;
/** Sans fin annoncée ni nouvel audio pendant ce temps, la réponse est considérée comme finie. */
const STALL_S = 2;

/**
 * Lecture en flux de la voix de l'agent (PCM16 reçu par morceaux). Les morceaux sont mis bout à
 * bout à l'échantillon près et passent par l'analyseur de la voix, qui pilote le lip-sync.
 * La position de lecture de chaque réponse est connue à tout moment : elle sert à dire à Breign
 * ce qui a été entendu, et à jouer les actions au bon mot.
 */
export class PcmPlayer {
  playing = false;
  onPlayingChange?: (playing: boolean) => void;
  /** Position entendue d'une réponse : toutes les 250 ms, et quand elle s'arrête. */
  onProgress?: (itemId: string, playedMs: number) => void;
  /** Une réponse commence à s'entendre. */
  onItemStart?: (itemId: string) => void;

  private items: Item[] = [];
  private heard?: string;
  private sources = new Set<AudioBufferSourceNode>();
  private resampler = new Resampler();
  private nextTime = 0;
  private timer?: number;
  private lastReport = 0;

  constructor(
    private ctx: AudioContext,
    private output: AudioNode,
  ) {}

  /** Réponses reçues et pas encore entendues en entier. */
  get pending() {
    return this.items.map((i) => i.id);
  }

  /** Les prochains morceaux appartiennent à cette réponse. */
  begin(id: string) {
    this.items.push({ id, parts: [], done: false, cues: [] });
    this.resampler.reset();
  }

  push(pcm: ArrayBuffer, rate: number) {
    const item = this.items.at(-1);
    if (!item) return;
    const samples: number[] = [];
    this.resampler.push(fromPcm16(pcm), rate, this.ctx.sampleRate, samples);
    if (!samples.length) return;
    const buffer = this.ctx.createBuffer(1, samples.length, this.ctx.sampleRate);
    buffer.copyToChannel(Float32Array.from(samples), 0);
    const src = this.ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(this.output);
    if (this.nextTime < this.ctx.currentTime) this.nextTime = this.ctx.currentTime + JITTER_S;
    src.start(this.nextTime);
    this.sources.add(src);
    src.onended = () => this.sources.delete(src);
    item.parts.push({ start: this.nextTime, duration: buffer.duration });
    this.nextTime += buffer.duration;
    this.timer ??= window.setInterval(() => this.tick(), TICK_MS);
    this.setPlaying(true);
  }

  /** Tout l'audio de cette réponse est arrivé. */
  end(id: string) {
    const item = this.items.find((i) => i.id === id);
    if (item) item.done = true;
    this.tick();
  }

  /** Appelle `fire` quand la lecture de la réponse atteint `ms` (jamais si elle est coupée avant). */
  at(id: string, ms: number, fire: () => void) {
    const item = this.items.find((i) => i.id === id);
    // Réponse déjà entendue en entier : l'action arrive tard, elle est jouée tout de suite.
    if (!item) return fire();
    item.cues.push({ at: ms, fire });
  }

  /** Se tait tout de suite et oublie la suite ; signale ce qui a été entendu. */
  flush() {
    for (const s of this.sources) s.stop();
    this.sources.clear();
    const cut = this.items.find((i) => i.id === this.heard);
    if (cut) this.onProgress?.(cut.id, this.playedMs(cut));
    this.items = [];
    this.heard = undefined;
    this.nextTime = 0;
    this.finish();
  }

  private playedMs(item: Item) {
    const now = this.ctx.currentTime - (this.ctx.outputLatency || 0);
    let s = 0;
    for (const p of item.parts) s += Math.min(p.duration, Math.max(0, now - p.start));
    return s * 1000;
  }

  private tick() {
    const now = this.ctx.currentTime - (this.ctx.outputLatency || 0);
    while (this.items.length) {
      const item = this.items[0];
      const last = item.parts.at(-1);
      const played = this.playedMs(item);
      if (last && now >= item.parts[0].start && this.heard !== item.id) {
        this.heard = item.id;
        this.lastReport = performance.now();
        this.onItemStart?.(item.id);
        if (item !== this.items[0]) return; // coupée par l'appel ci-dessus
      }
      const drained = !last || now >= last.start + last.duration;
      const stalled = Boolean(last && now >= last.start + last.duration + STALL_S);
      const over = drained && (item.done || stalled);
      const due = item.cues.filter((c) => over || (last && c.at <= played));
      item.cues = item.cues.filter((c) => !due.includes(c));
      for (const c of due.sort((a, b) => a.at - b.at)) c.fire();
      if (!over) {
        if (this.heard === item.id && performance.now() - this.lastReport >= REPORT_MS) {
          this.lastReport = performance.now();
          this.onProgress?.(item.id, played);
        }
        if (!last) this.setPlaying(false); // réponse annoncée, son premier audio n'est pas encore là
        return;
      }
      if (last) this.onProgress?.(item.id, played);
      this.items.shift();
      this.heard = undefined;
    }
    this.finish();
  }

  private finish() {
    clearInterval(this.timer);
    this.timer = undefined;
    this.setPlaying(false);
  }

  private setPlaying(p: boolean) {
    if (p === this.playing) return;
    this.playing = p;
    this.onPlayingChange?.(p);
  }
}
