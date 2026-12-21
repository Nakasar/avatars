/** Outils PCM16 communs aux flux audio de Breign (transcription et voix native). */

/**
 * Rééchantillonnage linéaire, continu d'un appel à l'autre : les blocs se raccordent sans clic.
 */
export class Resampler {
  /** Position fractionnaire dans l'entrée ; -1 désigne le dernier échantillon du bloc précédent. */
  private pos = 0;
  private last = 0;

  /** Ajoute à `out` les échantillons de `samples` convertis de `from` à `to` Hz. */
  push(samples: ArrayLike<number>, from: number, to: number, out: number[]) {
    const ratio = from / to;
    const prev = this.last;
    const at = (k: number) => (k < 0 ? prev : samples[k]);
    let pos = this.pos;
    while (Math.floor(pos) + 1 < samples.length) {
      const i = Math.floor(pos);
      const a = at(i);
      out.push(a + (samples[i + 1] - a) * (pos - i));
      pos += ratio;
    }
    this.pos = pos - samples.length;
    if (samples.length) this.last = samples[samples.length - 1];
  }

  reset() {
    this.pos = 0;
    this.last = 0;
  }
}

/** Float [-1, 1] → PCM16 little-endian. */
export function toPcm16(samples: ArrayLike<number>): ArrayBuffer {
  const buf = new ArrayBuffer(samples.length * 2);
  const v = new DataView(buf);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

/** PCM16 little-endian → Float [-1, 1]. */
export function fromPcm16(buf: ArrayBuffer): Float32Array {
  const v = new DataView(buf);
  const out = new Float32Array(buf.byteLength >> 1);
  for (let i = 0; i < out.length; i++) out[i] = v.getInt16(i * 2, true) / 0x8000;
  return out;
}
