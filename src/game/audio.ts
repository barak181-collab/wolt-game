/** Every sound is synthesised here; no audio files. */
import type { SeedKind } from '../sim/types';
export type Mood = 'dawn' | 'noon' | 'dusk' | 'map';
/** semitones from middle C */
const MOODS: Record<Mood, { bpm: number; chords: number[][]; scale: number[] }> = {
  map: { bpm: 88, chords: [[-7, 0, 4], [-3, 0, 4], [-10, -3, 2], [-5, -1, 2]], scale: [0, 2, 4, 7, 9, 12, 14] },
  dawn: { bpm: 80, chords: [[-12, -5, -1], [-8, -5, 2], [-7, -3, 0], [-10, -5, -1]], scale: [-1, 2, 4, 7, 9, 11, 14] },
  noon: { bpm: 96, chords: [[-10, -3, 2], [-5, -1, 2], [-3, 1, 4], [-5, -1, 6]], scale: [2, 4, 6, 9, 11, 14, 16] },
  dusk: { bpm: 72, chords: [[-3, 0, 4], [-7, 0, 5], [-12, -5, 0], [-8, -5, -1]], scale: [-3, 0, 2, 4, 7, 9, 12] },
};
const note = (n: number) => 261.63 * Math.pow(2, n / 12);
type Mat = 'wood' | 'glass' | 'stone' | 'ground' | 'machine';

export class Sound {
  muted = false;
  private ctx: AudioContext | null = null;
  private out!: GainNode;
  private tone!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private last: Record<string, number> = {};
  private band!: GainNode;
  private tune: { mood: Mood; next: number; beat: number } | null = null;

  /** Browsers only allow sound after a touch. */
  unlock(): void {
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext();
      } catch { return; }
      const c = this.ctx;
      this.tone = c.createBiquadFilter(); this.tone.type = 'lowpass'; this.tone.frequency.value = 18000;
      const comp = c.createDynamicsCompressor();
      this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.8;
      this.tone.connect(comp); comp.connect(this.out); this.out.connect(c.destination);
      this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // a little glasshouse echo so nothing sounds bare
      const ir = c.createBuffer(2, Math.floor(c.sampleRate * 1.3), c.sampleRate), wet = c.createGain(), room = c.createConvolver();
      for (let ch = 0; ch < 2; ch++) { const q = ir.getChannelData(ch); for (let i = 0; i < q.length; i++) q[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / q.length, 3.2); }
      room.buffer = ir; wet.gain.value = 0.16; this.tone.connect(room); room.connect(wet); wet.connect(comp);
      this.band = c.createGain(); this.band.gain.value = 0.5; this.band.connect(this.tone);
      setInterval(() => this.compose(), 120);
      document.addEventListener('visibilitychange', () => { if (document.hidden) void c.suspend(); else void c.resume().catch(() => {}); });
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
  }
  setMuted(m: boolean): void { this.muted = m; if (this.ctx) this.out.gain.setTargetAtTime(m ? 0 : 0.8, this.ctx.currentTime, 0.02); }
  /** Soft generated music. Each time of day has its own chords; the melody is never quite the same twice. */
  music(mood: Mood | null): void { this.tune = mood ? { mood, next: 0, beat: this.tune?.beat ?? 0 } : null; }
  private compose(): void {
    const c = this.ctx, t = this.tune;
    if (!c || !t || this.muted || c.state !== 'running') return;
    if (t.next < c.currentTime) t.next = c.currentTime + 0.1;
    const M = MOODS[t.mood], step = 60 / M.bpm / 2;
    while (t.next < c.currentTime + 0.35) {
      const bar = Math.floor(t.beat / 8), at = t.beat % 8, chord = M.chords[bar % M.chords.length];
      if (at === 0) for (const n of chord) this.pad(note(n), t.next, step * 8.6);
      if (at === 0 || (at === 5 && bar % 2)) this.pluck(note(chord[0] - 12), t.next, 0.16, 0.9);
      // a phrase of eight bars: busy, then room to breathe
      const busy = bar % 8 < 6 ? [0.75, 0.15, 0.5, 0.35, 0.6, 0.2, 0.5, 0.25][at] : 0.12;
      if (Math.random() < busy) { const scale = M.scale, i = Math.floor(Math.abs(Math.sin(bar * 1.7 + at * 0.9)) * scale.length); this.pluck(note(scale[Math.min(scale.length - 1, i)] + (Math.random() < 0.2 ? 12 : 0)), t.next + Math.random() * 0.012, 0.1 + (at % 4 ? 0 : 0.04), 0.7); }
      t.next += step; t.beat++;
    }
  }
  private pluck(f: number, t: number, vol: number, dur: number): void {
    const c = this.ctx!;
    for (const [m, v, d] of [[1, 1, 1], [2, 0.18, 0.5], [5.4, 0.1, 0.12]]) {
      const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f * m;
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol * v, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur * d);
      o.connect(g); g.connect(this.band); o.start(t); o.stop(t + dur * d + 0.02);
    }
  }
  private pad(f: number, t: number, dur: number): void {
    const c = this.ctx!, g = c.createGain(), lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 700;
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045, t + dur * 0.35); g.gain.linearRampToValueAtTime(0.0001, t + dur);
    for (const k of [0.997, 1.003]) { const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = f * k; o.connect(lp); o.start(t); o.stop(t + dur + 0.05); }
    lp.connect(g); g.connect(this.band);
  }

  /** Muffle the world while time is slow. */
  slow(on: boolean): void { if (this.ctx) this.tone.frequency.setTargetAtTime(on ? 900 : 18000, this.ctx.currentTime, on ? 0.03 : 0.12); }

  private osc(type: OscillatorType, f0: number, f1: number, dur: number, vol: number, delay = 0): void {
    const c = this.ctx!, t = c.currentTime + delay, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(this.tone); o.start(t); o.stop(t + dur + 0.02);
  }
  private hiss(type: BiquadFilterType, f0: number, f1: number, q: number, dur: number, vol: number, delay = 0): void {
    const c = this.ctx!, t = c.currentTime + delay, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.tone); s.start(t, Math.random() * 0.5, dur + 0.05);
  }
  private ready(key: string, gap: number): boolean {
    if (!this.ctx || this.muted || this.ctx.state !== 'running') return false;
    const now = this.ctx.currentTime;
    if (now - (this.last[key] ?? -1) < gap) return false;
    this.last[key] = now;
    return true;
  }

  stretch(power: number): void { if (this.ready('stretch', 0.03)) { this.osc('triangle', 130 + power * 260, 110 + power * 230, 0.06, 0.1); this.hiss('bandpass', 700 + power * 900, 500, 5, 0.03, 0.06); } }
  launch(power: number): void {
    if (!this.ready('launch', 0.05)) return;
    this.osc('triangle', 260 + power * 240, 70, 0.2, 0.5);
    this.osc('sine', 95, 45, 0.16, 0.5 * power);
    this.hiss('bandpass', 500 + power * 700, 3200, 1.2, 0.26, 0.32 * power);
  }
  hit(mat: Mat, force: number): void {
    if (!this.ready('hit' + mat, 0.045)) return;
    const v = Math.min(1, force / 14), r = 0.9 + Math.random() * 0.2;
    if (mat === 'wood') { this.osc('triangle', 330 * r, 150, 0.09, 0.45 * v + 0.05); this.hiss('bandpass', 850 * r, 500, 3, 0.06, 0.5 * v); }
    else if (mat === 'glass') { this.osc('sine', 2500 * r, 2400 * r, 0.12, 0.16 * v + 0.03); this.osc('sine', 3900 * r, 3800 * r, 0.08, 0.1 * v); }
    else if (mat === 'stone') { this.osc('sine', 120 * r, 48, 0.2, 0.8 * v + 0.05); this.hiss('lowpass', 520, 160, 0.8, 0.13, 0.6 * v); }
    else if (mat === 'ground') { this.osc('sine', 100 * r, 45, 0.12, 0.45 * v); this.hiss('lowpass', 380, 120, 0.7, 0.1, 0.35 * v); }
    else for (const f of [231, 587, 934]) this.osc('square', f * r, f * r * 0.98, 0.18, 0.1 * v + 0.01);
  }
  break(mat: 'wood' | 'glass' | 'stone'): void {
    if (!this.ready('break' + mat, 0.05)) return;
    if (mat === 'glass') { this.hiss('highpass', 3500, 6500, 0.7, 0.32, 0.4); for (let i = 0; i < 8; i++) this.osc('sine', 2200 + Math.random() * 4200, 2000 + Math.random() * 3000, 0.1 + Math.random() * 0.2, 0.11, Math.random() * 0.24); }
    else if (mat === 'wood') { for (let i = 0; i < 4; i++) this.hiss('bandpass', 1500 - i * 200, 600, 2.5, 0.05, 0.75, i * 0.022); this.osc('sawtooth', 240, 70, 0.12, 0.3); }
    else { this.osc('sine', 85, 32, 0.45, 1); for (let i = 0; i < 5; i++) this.hiss('lowpass', 900, 180, 0.8, 0.13, 0.5, i * 0.05); }
  }
  dead(): void {
    if (!this.ready('dead', 0.08)) return;
    for (const f of [196, 523, 811, 1240]) this.osc('square', f, f * 0.6, 0.35, 0.1);
    this.osc('sawtooth', 520, 60, 0.5, 0.16, 0.05);
    [659, 880, 1319].forEach((f, i) => this.osc('sine', f, f, 0.4, 0.2, 0.16 + i * 0.08));
  }
  bounce(): void { if (this.ready('bounce', 0.05)) { this.osc('sine', 150, 620, 0.26, 0.6); this.osc('triangle', 300, 1100, 0.18, 0.18, 0.03); } }
  grow(kind: SeedKind): void {
    if (!this.ready('grow', 0.05)) return;
    if (kind === 'root') { this.osc('sawtooth', 48, 105, 0.95, 0.42); this.hiss('lowpass', 180, 620, 1, 1, 0.6); for (let i = 0; i < 6; i++) this.osc('triangle', 120 + i * 26, 100 + i * 24, 0.08, 0.22, 0.1 + i * 0.13); return; }
    if (kind === 'gourd') { for (let i = 0; i < 7; i++) this.osc('sine', 170 + i * 34, 250 + i * 46, 0.1, 0.32, i * 0.09); this.osc('sine', 90, 60, 0.5, 0.4, 0.62); return; }
    const n = kind === 'vine' ? [294, 370, 440, 587, 740] : [196, 247, 392];
    n.forEach((f, i) => this.osc(kind === 'vine' ? 'triangle' : 'sine', f, f * 1.03, 0.2, 0.22, i * 0.055));
  }
  grab(): void { if (this.ready('grab', 0.05)) { this.osc('triangle', 180, 420, 0.16, 0.4); this.hiss('bandpass', 400, 900, 4, 0.5, 0.25); } }
  star(i: number): void { if (this.ready('star' + i, 0.05)) for (const m of [1, 1.5, 2]) this.osc('triangle', [523, 659, 784][i] * m, [523, 659, 784][i] * m, 0.5, 0.17 / m); }
  fail(): void { if (this.ready('fail', 0.2)) { this.osc('triangle', 330, 311, 0.22, 0.22); this.osc('triangle', 262, 233, 0.35, 0.22, 0.18); } }
  tap(): void { if (this.ready('tap', 0.03)) this.osc('triangle', 520, 700, 0.06, 0.2); }
}
