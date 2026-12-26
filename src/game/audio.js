// Every sound is synthesised here: no samples, so nothing to license.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export function createAudio() {
  let c, out, eng, on = true; const N = {};
  const noise = (sec, brown) => { const b = c.createBuffer(1, c.sampleRate * sec, c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; d[i] = brown ? (l = (l + .02 * w) / 1.02) * 3.5 : w; } const f = c.sampleRate * .05 | 0; for (let i = 0; i < f; i++) d[i] = d[i] * i / f + d[d.length - f + i] * (1 - i / f); return b; };
  const loop = (buf, type, freq, q, gain = 0, dest = out) => { const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = buf; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain; s.connect(f).connect(g).connect(dest); s.start(0, Math.random() * buf.duration); return { f: f.frequency, g: g.gain, s }; };
  const set = (p, v, t = .06) => p.setTargetAtTime(v, c.currentTime, t);
  const blip = (freq, len, { type = 'sine', gain = .2, at = 0, to = freq, dest = out, attack = .005 } = {}) => { const t = c.currentTime + at, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + len); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(.0001, t + len); o.connect(g).connect(dest); o.start(t); o.stop(t + len + .02); };
  const burst = (freq, len, gain, q = .8, type = 'bandpass', at = 0, dest = out) => { const t = c.currentTime + at, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = N.white; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(.0001, t + len); s.connect(f).connect(g).connect(dest); s.start(t, Math.random() * 1.5); s.stop(t + len + .02); };
  const panned = (pan, gain) => { const p = c.createStereoPanner(), g = c.createGain(); p.pan.value = clamp(pan, -1, 1); g.gain.value = gain; g.connect(p).connect(out); setTimeout(() => p.disconnect(), 4000); return g; };
  function start() {
    if (c) { c.resume(); return; }
    const AC = globalThis.AudioContext ?? globalThis.webkitAudioContext; if (!AC) return; c = new AC();
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 5; out = c.createGain(); out.gain.value = on ? .8 : 0; out.connect(lim).connect(c.destination);
    N.white = noise(2.5); N.brown = noise(6, true);
    // single-cylinder engine: one combustion thump per two turns, drawn as a wave, pushed through a pipe resonance and soft clipping
    const M = 1024, wave = new Float32Array(M), im = new Float32Array(32), re = new Float32Array(32); for (let i = 0; i < M; i++) { const p = i / M; wave[i] = Math.exp(-p * 16) * Math.sin(p * 60) + .45 * Math.exp(-((p - .5) ** 2) * 160) * Math.sin(p * 34); }
    for (let h = 1; h < 32; h++) for (let i = 0; i < M; i++) { re[h] += wave[i] * Math.cos(6.2832 * h * i / M) * 2 / M; im[h] += wave[i] * Math.sin(6.2832 * h * i / M) * 2 / M; }
    const w = c.createPeriodicWave(re, im), o1 = c.createOscillator(), o2 = c.createOscillator(), mix = c.createGain(), sh = c.createWaveShaper(), pipe = c.createBiquadFilter(), lp = c.createBiquadFilter(), g = c.createGain(), wob = c.createOscillator(), wg = c.createGain();
    o1.setPeriodicWave(w); o2.setPeriodicWave(w); o2.detune.value = 9; sh.curve = Float32Array.from({ length: 512 }, (_, i) => Math.tanh((i / 256 - 1) * 2.6)); pipe.type = 'peaking'; pipe.Q.value = 1.4; pipe.gain.value = 9; lp.type = 'lowpass'; g.gain.value = 0; wob.frequency.value = 7.3; wg.gain.value = 1.6; wob.connect(wg); wg.connect(o1.frequency); wg.connect(o2.frequency);
    o1.connect(mix); o2.connect(mix); mix.connect(sh).connect(pipe).connect(lp).connect(g).connect(out); for (const o of [o1, o2, wob]) o.start(); eng = { o1, o2, pipe, lp, g };
    N.belt = loop(N.white, 'bandpass', 900, 5); N.wind = loop(N.white, 'bandpass', 420, .5); N.wet = loop(N.white, 'highpass', 2600, .4); N.skid = loop(N.white, 'bandpass', 1500, 3.2); N.scrape = loop(N.white, 'bandpass', 3400, 1.2);
    N.city = loop(N.brown, 'lowpass', 340, .3, .20); N.far = loop(N.brown, 'bandpass', 160, .6, .16); N.ac = loop(N.brown, 'bandpass', 118, 9, .10); N.traffic = loop(N.brown, 'bandpass', 210, .7); N.crowd = loop(N.brown, 'bandpass', 620, 1.1);
    // muffled music leaking from bars; the scheduler below only runs while one is near
    N.club = c.createGain(); N.club.gain.value = 0; const cl = c.createBiquadFilter(); cl.type = 'lowpass'; cl.frequency.value = 260; N.club.connect(cl).connect(out);
  }
  let beat = 0, nextBeat = 0, nextLife = 0, bars = 0;
  return {
    start, get ready() { return !!c; }, get muted() { return !on; },
    mute(v = on) { on = !v; if (c) set(out.gain, on ? .8 : 0); return !on; },
    pause(p) { if (c) p ? c.suspend() : c.resume(); },
    /** near: { bar, traffic, crowd } in 0..1 */
    update(s, near = {}) {
      if (!c || c.state !== 'running') return; const t = c.currentTime, V = Math.abs(s.speed), f = 17 + s.rpm * 74;
      set(eng.o1.frequency, f); set(eng.o2.frequency, f * .5); set(eng.pipe.frequency, 150 + s.rpm * 260); set(eng.lp.frequency, 380 + s.rpm * 1500 + s.throttle * 1300); set(eng.g.gain, s.down > 0 ? .05 : .10 + s.throttle * .15 + s.rpm * .05);
      set(N.belt.f, 500 + V * 62); set(N.belt.g, .012 + V * .0011); set(N.wind.f, 260 + V * 34); set(N.wind.g, (V / 21) ** 2 * .17); set(N.wet.g, s.road ? V / 21 * .042 : V / 21 * .015);
      const sk = s.drifting ? clamp(Math.abs(s.slip) * 1.6, 0, 1) : 0; set(N.skid.g, sk * .16, .04); set(N.skid.f, 900 + V * 45); set(N.scrape.g, s.down > .3 && V > 1 ? .12 : 0, .03);
      set(N.traffic.g, (near.traffic ?? 0) * .5, .3); set(N.crowd.g, (near.crowd ?? 0) * .22, .5); set(N.club.gain, (near.bar ?? 0) * .5, .4);
      if (s.impact > .6) { const k = clamp(s.impact / 9, .1, 1); burst(130, .35, k * 1.1, .7, 'lowpass'); burst(1900, .18, k * .5); if (k > .5) { burst(4200, .5, .25, .5, 'highpass', .04); blip(320, .5, { type: 'triangle', gain: .07, to: 210, at: .05 }); } } else if (s.bump > .15) burst(95, .14, s.bump * .7, .8, 'lowpass');
      if ((near.bar ?? 0) > .03) { if (nextBeat < t) nextBeat = t + .05; while (nextBeat < t + .15) { const at = nextBeat - t; if (beat % 4 === 0) blip(120, .18, { gain: .9, to: 42, at, dest: N.club }); if ([3, 6, 11, 14].includes(beat % 16)) blip([55, 55, 65.4, 49][bars % 4], .22, { type: 'sawtooth', gain: .35, at, dest: N.club }); beat++; if (beat % 16 === 0) bars++; nextBeat += .121; } }
      if (t > nextLife) { nextLife = t + 5 + Math.random() * 11; const r = Math.random(), d = panned(Math.random() * 2 - 1, .06 + Math.random() * .08); if (r < .45) { for (const k of [410, 516]) blip(k, .16 + Math.random() * .5, { type: 'square', gain: .12, dest: d }); } else if (r < .62) { const p = 640 + Math.random() * 200; blip(p, .5, { gain: .3, to: p * .7, dest: d, attack: .12 }); } else if (r < .8) { for (let i = 0; i < 3; i++) burst(520 + i * 60, .09, .8, 2.5, 'bandpass', i * .22, d); } else burst(300, 1.6, .7, .7, 'bandpass', 0, d); }
    },
    honk(pan = 0, gain = .2, big = false) { if (!c) return; const d = panned(pan, gain), n = Math.random() < .5 ? 1 : 2; for (let i = 0; i < n; i++) for (const k of big ? [196, 233, 294] : [392, 494]) blip(k, big ? .7 : .22 + .3 * (n === 1), { type: 'sawtooth', gain: .3, at: i * .3, dest: d }); },
    whoosh(pan = 0) { if (!c) return; const d = panned(pan, 1); burst(700, .35, .5, .9, 'bandpass', 0, d); burst(260, .4, .4, .8, 'bandpass', .03, d); },
    ui(k) { if (!c) return; ({
      offer: () => [0, .16, .32].forEach((at, i) => blip([784, 988, 1175][i], .22, { gain: .13, at })), accept: () => { blip(660, .1, { gain: .14 }); blip(990, .2, { gain: .14, at: .09 }); }, reject: () => blip(300, .18, { gain: .12, to: 180 }),
      msg: () => { for (const at of [0, .11]) burst(170, .08, .45, 5, 'bandpass', at); blip(1320, .12, { gain: .07, at: .02 }); }, cash: () => { [1568, 2093, 2637].forEach((f, i) => blip(f, .3, { type: 'triangle', gain: .10, at: i * .06 })); burst(6000, .12, .14, .7, 'highpass', .02); },
      combo: () => blip(1480, .16, { type: 'triangle', gain: .11, to: 1760 }), fine: () => { blip(880, .28, { type: 'square', gain: .06 }); blip(660, .4, { type: 'square', gain: .06, at: .26 }); burst(3000, .05, .5, .6, 'highpass'); }, key: () => blip(1200, .05, { gain: .08 }), bad: () => { for (const at of [0, .16]) blip(190, .13, { type: 'square', gain: .08, at }); }, door: () => { blip(98, .7, { type: 'sawtooth', gain: .12 }); burst(900, .08, .4, 1, 'bandpass', .7); }, bag: () => { burst(1400, .16, .3); burst(700, .2, .25, 1, 'bandpass', .12); },
    })[k]?.(); },
  };
}
