/* KaraJoy: stereo-linked, overlap-add granular pitch shifter.
 * Fixed output length and nominal delay, including unity pitch.
 * No allocations in the per-sample processing loop. */
class KaraPitchDSP {
  constructor(rate) {
    this.hop = Math.max(256, Math.round(rate * 0.022));
    this.latency = Math.round(rate * 0.065);
    this.search = Math.round(rate * 0.008);
    this.size =
      1 <<
      Math.ceil(Math.log2(this.latency + this.hop * 4 + this.search * 2 + 128));
    this.mask = this.size - 1;
    this.buffers = [new Float32Array(this.size), new Float32Array(this.size)];
    this.window = new Float32Array(this.hop);
    for (let i = 0; i < this.hop; i++)
      this.window[i] = 0.5 - 0.5 * Math.cos((Math.PI * i) / this.hop);
    this.reset();
  }
  reset() {
    this.buffers.forEach((b) => b.fill(0));
    this.n = 0;
    this.age = this.hop;
    this.prev = null;
    this.grain = null;
  }
  sample(b, p) {
    const i = Math.floor(p),
      f = p - i;
    return b[i & this.mask] * (1 - f) + b[(i + 1) & this.mask] * f;
  }
  // Find a waveform-compatible offset to reduce comb filtering at overlaps.
  // One offset is shared by both channels, preserving the stereo image.
  newGrain(ratio) {
    const h = this.hop,
      nominal = this.n - this.latency - (ratio - 1) * h;
    let best = nominal;
    if (
      this.grain &&
      Math.abs(ratio - 1) > 1e-6 &&
      this.n > this.latency + 2 * h
    ) {
      let bestScore = -Infinity;
      const prev = this.grain,
        step = 8,
        searchStep = 4;
      for (let d = -this.search; d <= this.search; d += searchStep) {
        let xy = 0,
          xx = 0,
          yy = 0;
        for (let i = 0; i < h; i += step) {
          const a = prev.start + (h + i) * prev.ratio,
            b = nominal + d + i * ratio;
          for (let c = 0; c < 2; c++) {
            const x = this.sample(this.buffers[c], a),
              y = this.sample(this.buffers[c], b);
            xy += x * y;
            xx += x * x;
            yy += y * y;
          }
        }
        const score =
          xy / (Math.sqrt(xx * yy) + 1e-10) -
          (0.015 * Math.abs(d)) / Math.max(1, this.search);
        if (score > bestScore) {
          bestScore = score;
          best = nominal + d;
        }
      }
    }
    this.prev = this.grain;
    this.grain = { start: best, ratio };
    this.age = 0;
  }
  process(input, output, semitones) {
    const ratio =
      2 **
      (Math.max(-6, Math.min(6, Number.isFinite(semitones) ? semitones : 0)) /
        12);
    for (let i = 0; i < output[0].length; i++) {
      const idx = this.n & this.mask;
      for (let c = 0; c < 2; c++)
        this.buffers[c][idx] = input[c]?.[i] ?? input[0]?.[i] ?? 0;
      if (this.age >= this.hop) this.newGrain(ratio);
      const w = this.window[this.age];
      for (let c = 0; c < output.length; c++) {
        const b = this.buffers[Math.min(c, 1)],
          g = this.grain,
          p = this.prev;
        const x = this.sample(b, g.start + this.age * g.ratio);
        const y = p
          ? this.sample(b, p.start + (this.hop + this.age) * p.ratio)
          : 0;
        output[c][i] = x * w + y * (1 - w);
      }
      this.n++;
      this.age++;
    }
  }
}
if (typeof AudioWorkletProcessor !== "undefined") {
  class KaraPitchProcessor extends AudioWorkletProcessor {
    static get parameterDescriptors() {
      return [
        {
          name: "semitones",
          defaultValue: 0,
          minValue: -6,
          maxValue: 6,
          automationRate: "k-rate",
        },
      ];
    }
    constructor() {
      super();
      this.dsp = new KaraPitchDSP(sampleRate);
      this.port.onmessage = (e) => {
        if (e.data === "reset") this.dsp.reset();
      };
    }
    process(inputs, outputs, parameters) {
      if (outputs[0]?.length)
        this.dsp.process(inputs[0] || [], outputs[0], parameters.semitones[0]);
      return true;
    }
  }
  registerProcessor("kara-pitch", KaraPitchProcessor);
}
if (typeof module !== "undefined") module.exports = { KaraPitchDSP };
