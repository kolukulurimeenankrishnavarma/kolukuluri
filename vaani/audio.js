// Microphone capture (16 kHz mono through an AudioWorklet) and WAV encoding.

export const MAX_SECONDS = 25;

export class Recorder {
  #chunks = [];
  #collected = 0;
  #limitHit = false;

  /** @param {{ onLevel?: (level:number)=>void, onTick?: (seconds:number)=>void, onLimit?: ()=>void }} hooks */
  constructor(hooks = {}) {
    this.hooks = hooks;
  }

  async start() {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error('This browser cannot record audio. Try Chrome or Edge.');
    }
    this.context = new AudioContext({ sampleRate: 16000 });
    // Resume before awaiting the permission prompt so the click still counts as a user gesture.
    const resumed = this.context.resume();
    resumed.catch(() => {});
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      await resumed;
      await this.context.audioWorklet.addModule('/vaani/recorder.js');
      this.node = new AudioWorkletNode(this.context, 'wav-recorder', { numberOfOutputs: 0 });
      this.node.port.onmessage = ({ data }) => this.#collect(data);
      this.context.createMediaStreamSource(this.stream).connect(this.node);
      const started = performance.now();
      this.ticker = setInterval(() => this.hooks.onTick?.((performance.now() - started) / 1000), 200);
    } catch (error) {
      await this.#release();
      throw error.name === 'NotAllowedError' ? new Error('Allow microphone access and try again.') : error;
    }
  }

  /** Stops recording and returns the clip as a WAV blob. */
  async stop() {
    const rate = this.context.sampleRate;
    await this.#release();
    if (!this.#collected) throw new Error('The recording was empty. Try again.');
    return encodeWav(this.#chunks, rate);
  }

  cancel() {
    return this.#release();
  }

  #collect(samples) {
    const remaining = this.context.sampleRate * MAX_SECONDS - this.#collected;
    if (remaining <= 0) return;
    const part = samples.subarray(0, remaining);
    this.#chunks.push(part);
    this.#collected += part.length;
    let sum = 0;
    for (const s of part) sum += s * s;
    this.hooks.onLevel?.(Math.min(1, Math.sqrt(sum / part.length) * 4));
    if (part.length === remaining && !this.#limitHit) {
      this.#limitHit = true;
      this.hooks.onLimit?.();
    }
  }

  async #release() {
    clearInterval(this.ticker);
    this.stream?.getTracks().forEach(track => track.stop());
    this.node?.port.close();
    await this.context?.close().catch(() => {});
  }
}

export function encodeWav(chunks, rate) {
  const length = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const buffer = new ArrayBuffer(44 + length * 2);
  const view = new DataView(buffer);
  const tag = (offset, text) => [...text].forEach((c, i) => view.setUint8(offset + i, c.charCodeAt(0)));
  tag(0, 'RIFF');
  view.setUint32(4, buffer.byteLength - 8, true);
  tag(8, 'WAVE');
  tag(12, 'fmt ');
  view.setUint32(16, 16, true);   // fmt chunk size
  view.setUint16(20, 1, true);    // PCM
  view.setUint16(22, 1, true);    // mono
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);   // bits per sample
  tag(36, 'data');
  view.setUint32(40, length * 2, true);
  let offset = 44;
  for (const chunk of chunks) {
    for (const sample of chunk) {
      view.setInt16(offset, Math.max(-1, Math.min(1, sample)) * 32767, true);
      offset += 2;
    }
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

export function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.split(',')[1]);
    reader.onerror = () => reject(new Error('Could not read the recording.'));
    reader.readAsDataURL(blob);
  });
}
