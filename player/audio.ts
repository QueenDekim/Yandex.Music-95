export const frequencies = [60, 170, 310, 600, 1000, 3000, 6000, 12000, 14000, 16000];
export const presets = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass: [6, 4, 2, 0, 0, 0, 0, 0, 0, 0],
  vocals: [-3, -2, 0, 2, 4, 4, 2, 0, 0, -1],
  treble: [0, 0, 0, 0, 0, 1, 3, 4, 5, 5],
};

export type Equalizer = { enabled: boolean; preamp: number; bands: number[] };
export const defaultEqualizer: Equalizer = { enabled: false, preamp: 0, bands: presets.flat };

function decibels(value: number | undefined) {
  return Number.isFinite(value) ? Math.min(12, Math.max(-12, value!)) : 0;
}

export class AudioMixer {
  private readonly context = new AudioContext();
  private readonly master = this.context.createGain();
  private readonly preamp = this.context.createGain();
  private readonly filters: BiquadFilterNode[];
  private readonly gains: readonly [GainNode, GainNode];

  constructor(decks: readonly [HTMLAudioElement, HTMLAudioElement]) {
    this.gains = [this.context.createGain(), this.context.createGain()];
    this.filters = frequencies.map((frequency, index) => {
      const filter = this.context.createBiquadFilter();
      filter.type = index === 0 ? 'lowshelf' : index === frequencies.length - 1 ? 'highshelf' : 'peaking';
      filter.frequency.value = frequency;
      filter.Q.value = 1.4;
      return filter;
    });
    for (const [index, deck] of decks.entries()) {
      this.context.createMediaElementSource(deck).connect(this.gains[index]).connect(this.preamp);
    }
    let tail: AudioNode = this.preamp;
    for (const filter of this.filters) {
      tail.connect(filter);
      tail = filter;
    }
    tail.connect(this.master).connect(this.context.destination);
    this.select(0);
  }

  resume() { return this.context.resume(); }
  close() { return this.context.close(); }

  configure(volume: number, equalizer: Equalizer) {
    const now = this.context.currentTime;
    this.master.gain.setTargetAtTime(volume, now, .01);
    this.preamp.gain.setTargetAtTime(equalizer.enabled ? 10 ** (decibels(equalizer.preamp) / 20) : 1, now, .01);
    this.filters.forEach((filter, index) => {
      filter.gain.setTargetAtTime(equalizer.enabled ? decibels(equalizer.bands[index]) : 0, now, .01);
    });
  }

  select(active: number) {
    const now = this.context.currentTime;
    this.gains.forEach((node, index) => {
      node.gain.cancelScheduledValues(now);
      node.gain.setValueAtTime(index === active ? 1 : 0, now);
    });
  }

  crossfade(from: number, to: number, seconds: number) {
    this.select(from);
    const end = this.context.currentTime + seconds;
    this.gains[from].gain.linearRampToValueAtTime(0, end);
    this.gains[to].gain.linearRampToValueAtTime(1, end);
  }
}
