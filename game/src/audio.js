// WebAudio soundscape: sampled engine/tire loops (CC0 + CC-BY), synthesized layers for turbo/air/impacts,
// countdown beeps, checkpoint chimes, music and traffic ambience.
import { clamp, lerp } from './utils.js';

const AUDIO_FILES = {
  engineLoop1: './assets/audio/engine/car_engine_loop_1.ogg',
  engineLoop2: './assets/audio/engine/car_engine_loop_2_0.ogg',
  engineStart: './assets/audio/engine/car_engine_start_up_0.ogg',
  acceleration: './assets/audio/engine/car_acceleration.ogg',
  horn: './assets/audio/engine/car_horn_0.ogg',
  handbrake: './assets/audio/engine/car_parking_brake_0.ogg',
  loop0: './assets/audio/engine/loop_0.wav',
  loop1: './assets/audio/engine/loop_1.wav',
  tireSqueal: './assets/audio/engine/tires_squal_loop.wav',
  impactMetal0: './assets/audio/impacts/impactMetal_heavy_000.ogg',
  impactMetal1: './assets/audio/impacts/impactMetal_heavy_001.ogg',
  impactMetal2: './assets/audio/impacts/impactMetal_heavy_002.ogg',
  impactGlass0: './assets/audio/impacts/impactGlass_heavy_000.ogg',
  impactGlass1: './assets/audio/impacts/impactGlass_medium_001.ogg',
  impactWood: './assets/audio/impacts/impactWood_heavy_001.ogg',
  impactPlate: './assets/audio/impacts/impactPlate_heavy_000.ogg',
  impactGeneric: './assets/audio/impacts/impactGeneric_light_000.ogg',
};

function makeNoiseBuffer(ctx, seconds = 2.0, color = 'white') {
  const sr = ctx.sampleRate;
  const len = Math.floor(sr * seconds);
  const buf = ctx.createBuffer(1, len, sr);
  const data = buf.getChannelData(0);
  if (color === 'brown') {
    let last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      last = (last + 0.02 * w) / 1.02;
      data[i] = last * 3.5;
    }
  } else {
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  }
  // fade loop ends to avoid clicks
  const fade = Math.floor(sr * 0.02);
  for (let i = 0; i < fade; i++) {
    const k = i / fade;
    data[i] *= k;
    data[len - 1 - i] *= k;
  }
  return buf;
}

// Offline synthesized city-pop loop (original, generated in code; no samples needed).
function generateMusicLoop(ctx) {
  const sr = 22050;
  const bpm = 96;
  const beat = 60 / bpm;
  const bars = 8;
  const total = beat * 4 * bars;
  const len = Math.floor(total * sr);
  const data = new Float32Array(len);
  let seed = 20261217;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const addTone = (start, dur, freq, amp, wave = 'sine', decay = 2.2, pan = 0) => {
    const i0 = Math.floor((start % total) * sr);
    const n = Math.floor(dur * sr);
    for (let i = 0; i < n; i++) {
      const idx = (i0 + i) % len;
      const t = i / sr;
      const x = t / dur;
      const env = Math.min(1, x * 40) * Math.pow(1 - x, 1.4) * Math.exp(-t * decay * 0.25);
      const ph = 2 * Math.PI * freq * t;
      let w;
      if (wave === 'triangle') w = (2 / Math.PI) * Math.asin(Math.sin(ph));
      else if (wave === 'saw') w = 2 * ((freq * t) % 1) - 1;
      else if (wave === 'soft') w = Math.sin(ph) + 0.3 * Math.sin(ph * 2) + 0.12 * Math.sin(ph * 3);
      else w = Math.sin(ph);
      data[idx] += amp * env * w;
    }
  };
  const addNoiseHit = (start, dur, amp, tone = 0.35) => {
    const i0 = Math.floor((start % total) * sr);
    const n = Math.floor(dur * sr);
    let lp = 0;
    for (let i = 0; i < n; i++) {
      const idx = (i0 + i) % len;
      const x = i / n;
      const env = Math.exp(-x * 9) * (1 - x);
      const w = rnd() * 2 - 1;
      lp = lp * (1 - tone) + w * tone;
      data[idx] += amp * env * lp;
    }
  };
  const note = (semi, base) => base * Math.pow(2, semi / 12); // semitones above base
  const A2 = 110, F2 = 87.31, C2 = 65.41, G2 = 98.0;
  const n = (name, oct) => {
    const map = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
    return 440 * Math.pow(2, (map[name] + (oct - 4) * 12 - 9) / 12);
  };
  const barsDef = [
    { bass: 1, root: 45, chord: [69, 72, 76, 79, 83], bassF: 110.0 }, // A2
    { bass: 1, root: 45, chord: [69, 72, 76, 79, 83], bassF: 110.0 },
    { bass: 1, root: 41, chord: [65, 69, 72, 76, 79], bassF: 87.31 }, // F2
    { bass: 1, root: 41, chord: [65, 69, 72, 76, 79], bassF: 87.31 },
    { bass: 1, root: 36, chord: [60, 64, 67, 71, 74], bassF: 65.41 }, // C2
    { bass: 1, root: 36, chord: [60, 64, 67, 71, 74], bassF: 65.41 },
    { bass: 1, root: 43, chord: [67, 71, 74, 78, 81], bassF: 98.0 }, // G2
    { bass: 1, root: 43, chord: [67, 71, 74, 78, 81], bassF: 98.0 },
  ];
  const bellScale = [69, 72, 74, 76, 79, 81, 84, 76, 74, 72, 79, 76, 72, 69, 67, 69];
  for (let b = 0; b < bars; b++) {
    const barStart = b * 4 * beat;
    const def = barsDef[b];
    // warm pad chord
    for (const m of def.chord) {
      addTone(barStart, beat * 4.0, n('C', 0) * Math.pow(2, (m - 60 + 0) / 12), 0.042, 'soft', 0.7);
    }
    // bass line: root on 1, root on 2.5, fifth on 4
    addTone(barStart, beat * 1.2, def.bassF, 0.24, 'triangle', 1.8);
    addTone(barStart + beat * 1.5, beat * 0.8, def.bassF, 0.18, 'triangle', 2.0);
    addTone(barStart + beat * 2, beat * 1.0, def.bassF, 0.2, 'triangle', 1.8);
    addTone(barStart + beat * 3, beat * 0.75, def.bassF * 1.5, 0.16, 'triangle', 2.2);
    addTone(barStart + beat * 3.5, beat * 0.45, def.bassF * 2, 0.12, 'triangle', 2.6);
    // percussion
    for (let k = 0; k < 8; k++) {
      addNoiseHit(barStart + k * beat * 0.5, 0.05, k % 2 === 1 ? 0.05 : 0.028, 0.75);
    }
    addNoiseHit(barStart + beat, 0.16, 0.13, 0.3);
    addNoiseHit(barStart + beat * 3, 0.16, 0.14, 0.3);
    // gamelan-ish metallic bell motif at 8th notes
    for (let k = 0; k < 8; k++) {
      if (b < 2 && k % 2 === 1) continue;
      const m = bellScale[(b * 3 + k) % bellScale.length];
      addTone(barStart + k * beat * 0.5, 0.33, 440 * Math.pow(2, (m - 69) / 12), 0.075, 'sine', 3.2);
      addTone(barStart + k * beat * 0.5, 0.18, 440 * Math.pow(2, (m - 69 + 12) / 12), 0.025, 'sine', 4.0);
    }
    // little shaker fills on some bars
    if (b % 2 === 0) {
      for (let k = 0; k < 6; k++) addNoiseHit(barStart + beat * (3 + k * 0.08), 0.06, 0.04, 0.9);
    }
  }
  // soft clip / normalize
  let peak = 0;
  for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(data[i]));
  const norm = peak > 0.9 ? 0.9 / peak : 1.0;
  for (let i = 0; i < len; i++) data[i] = Math.tanh(data[i] * norm * 0.9);
  const buf = ctx.createBuffer(1, len, sr);
  buf.copyToChannel(data, 0);
  return buf;
}

export class GameAudio {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.buffers = {};
    this.g = {};
    this.started = false;
    this.muted = false;
    this.musicOn = true;
    this.sfxOn = true;
    this.initializing = null;
    this.noise = {};
    this.hornTimer = 8;
    this._musicLoop = null;
    this._lastNitro = 0;
    this.ready = false;
  }

  async initOnGesture() {
    if (this.started) {
      if (this.ctx && this.ctx.state === 'suspended') await this.ctx.resume().catch(() => {});
      return;
    }
    this.started = true;
    if (this.initializing) return this.initializing;
    this.initializing = this._init();
    await this.initializing;
    this.ready = true;
  }

  async _init() {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.9;
      this.master.connect(this.ctx.destination);

      // decode downloaded sound samples (tolerate any codec/decode failure)
      const entries = Object.entries(AUDIO_FILES);
      await Promise.all(entries.map(async ([key, url]) => {
        try {
          const res = await fetch(url);
          const ab = await res.arrayBuffer();
          this.buffers[key] = await this.ctx.decodeAudioData(ab);
        } catch (e) {
          console.warn('[audio] could not decode', key, e?.stack || e?.message || String(e));
        }
      }));

      this.noise.white = makeNoiseBuffer(this.ctx, 2.0, 'white');
      this.noise.brown = makeNoiseBuffer(this.ctx, 2.5, 'brown');

      this._buildChains();
      this._buildMusic();
      this.ctx.resume().catch(() => {});
    } catch (e) {
      console.warn('[audio] init failed', e);
    }
  }

  _noiseSource(buf) {
    const src = this.ctx.createBufferSource();
    src.buffer = buf; src.loop = true;
    src.start();
    return src;
  }

  _buildChains() {
    const ctx = this.ctx;
    const g = this.g;

    // ── engine sample layer ──
    g.engine = ctx.createGain(); g.engine.gain.value = 0.001;
    g.engineFilter = ctx.createBiquadFilter(); g.engineFilter.type = 'lowpass'; g.engineFilter.frequency.value = 800; g.engineFilter.Q.value = 0.9;
    g.engine.connect(g.engineFilter); g.engineFilter.connect(this.master);
    if (this.buffers.engineLoop1) {
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.engineLoop1; src.loop = true; src.playbackRate.value = 0.7;
      const layer = ctx.createGain(); layer.gain.value = 0.6;
      src.connect(layer); layer.connect(g.engine);
      src.start();
      g.engineSrc = src;
    }
    if (this.buffers.loop0) {
      const src2 = ctx.createBufferSource();
      src2.buffer = this.buffers.loop0; src2.loop = true; src2.playbackRate.value = 0.85;
      const layer2 = ctx.createGain(); layer2.gain.value = 0.28;
      const pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      if (pan) { pan.pan.value = 0.12; src2.connect(layer2); layer2.connect(pan); pan.connect(g.engine); }
      else { src2.connect(layer2); layer2.connect(g.engine); }
      src2.start();
      g.engineSrc2 = src2;
    }

    // ── synthesized engine buzz (always available even if samples fail) ──
    g.synthGain = ctx.createGain(); g.synthGain.gain.value = 0.001;
    g.synthFilter = ctx.createBiquadFilter(); g.synthFilter.type = 'lowpass'; g.synthFilter.frequency.value = 900; g.synthFilter.Q.value = 1.2;
    g.synthFilter.connect(g.synthGain); g.synthGain.connect(this.master);
    g.saw = ctx.createOscillator(); g.saw.type = 'sawtooth'; g.saw.frequency.value = 70;
    const sawGain = ctx.createGain(); sawGain.gain.value = 0.22;
    g.saw.connect(sawGain); sawGain.connect(g.synthFilter); g.saw.start();
    g.square = ctx.createOscillator(); g.square.type = 'square'; g.square.frequency.value = 35;
    const sqGain = ctx.createGain(); sqGain.gain.value = 0.14;
    g.square.connect(sqGain); sqGain.connect(g.synthFilter); g.square.start();

    // ── tire squeal sample + synth noise ──
    g.tire = ctx.createGain(); g.tire.gain.value = 0.001; g.tire.connect(this.master);
    if (this.buffers.tireSqueal) {
      const src = ctx.createBufferSource();
      src.buffer = this.buffers.tireSqueal; src.loop = true; src.playbackRate.value = 0.9;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1700; bp.Q.value = 1.1;
      src.connect(bp); bp.connect(g.tire); src.start();
      g.tireSrc = src;
    }
    const tireNoise = this._noiseSource(this.noise.white);
    const tnFilter = ctx.createBiquadFilter(); tnFilter.type = 'bandpass'; tnFilter.frequency.value = 1900; tnFilter.Q.value = 4.5;
    const tnGain = ctx.createGain(); tnGain.gain.value = 0.0;
    tireNoise.connect(tnFilter); tnFilter.connect(tnGain); tnGain.connect(this.master);
    g.tnGain = tnGain; g.tnFilter = tnFilter;
    const tireNoiseMod = ctx.createOscillator(); tireNoiseMod.type = 'sine'; tireNoiseMod.frequency.value = 6.5;
    const modGain = ctx.createGain(); modGain.gain.value = 0.3;
    tireNoiseMod.connect(modGain); modGain.connect(tnGain.gain); tireNoiseMod.start();

    // ── wind/air noise ──
    const windSrc = this._noiseSource(this.noise.brown);
    g.windFilter = ctx.createBiquadFilter(); g.windFilter.type = 'lowpass'; g.windFilter.frequency.value = 520;
    g.wind = ctx.createGain(); g.wind.gain.value = 0.0;
    windSrc.connect(g.windFilter); g.windFilter.connect(g.wind); g.wind.connect(this.master);

    // ── nitro hiss + turbo whine ──
    const hissSrc = this._noiseSource(this.noise.white);
    const hissFilter = ctx.createBiquadFilter(); hissFilter.type = 'bandpass'; hissFilter.frequency.value = 2600; hissFilter.Q.value = 0.7;
    g.hiss = ctx.createGain(); g.hiss.gain.value = 0.0;
    hissSrc.connect(hissFilter); hissFilter.connect(g.hiss); g.hiss.connect(this.master);
    g.turbo = ctx.createGain(); g.turbo.gain.value = 0.0;
    g.turboOsc = ctx.createOscillator(); g.turboOsc.type = 'sine'; g.turboOsc.frequency.value = 1500;
    g.turboOsc.connect(g.turbo); g.turbo.connect(this.master); g.turboOsc.start();
    // nitro ignition rumble
    const rumbleSrc = this._noiseSource(this.noise.brown);
    const rumbleFilter = ctx.createBiquadFilter(); rumbleFilter.type = 'lowpass'; rumbleFilter.frequency.value = 260;
    g.rumble = ctx.createGain(); g.rumble.gain.value = 0; rumbleSrc.connect(rumbleFilter); rumbleFilter.connect(g.rumble); g.rumble.connect(this.master);
  }

  _buildMusic() {
    try {
      const ctx = this.ctx;
      const g = this.g;
      g.music = ctx.createGain(); g.music.gain.value = this.musicOn ? 0.28 : 0.0; g.music.connect(this.master);
      const buf = generateMusicLoop(ctx);
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      src.connect(g.music); src.start();
      this._musicLoop = src;
    } catch (e) {
      console.warn('[audio] music synth failed', e?.stack || e?.message || String(e));
    }
  }

  setMuted(muted) {
    this.muted = muted;
    if (this.master) this.master.gain.setTargetAtTime(muted ? 0 : 0.9, this.ctx.currentTime, 0.05);
  }

  setMusic(on) {
    this.musicOn = on;
    if (this.g.music) this.g.music.gain.setTargetAtTime(on ? 0.28 : 0, this.ctx.currentTime, 0.2);
  }

  setSfx(on) {
    this.sfxOn = on;
    if (this.g) {
      const t = this.ctx.currentTime;
      for (const k of ['engine', 'synthGain', 'tire', 'hiss', 'turbo', 'wind']) {
        if (this.g[k]) this.g[k].gain.setTargetAtTime(0, t, 0.05);
      }
    }
  }

  // ── continuous engine/tire/wind update ──
  update(dt, state) {
    if (!this.ready || !this.ctx) return;
    const g = this.g;
    const t = this.ctx.currentTime;
    const { racing = false, locked = false, speedKmh = 0, throttle = 0, rpm = 0.2, gear = 1, nitro01 = 0, slipDeg = 0, handbrake = false, durability = 100, menu = false } = state;

    // engine parameters
    const rpmClamp = clamp(rpm, 0.08, 1.0);
    const throttleV = locked ? 0.12 : throttle;
    const load = clamp(racing ? 0.3 + throttleV * 0.6 + (nitro01 > 0.05 ? 0.25 : 0) : 0.14, 0, 1.0);
    const engineGain = (menu ? 0.05 : 0.1 + throttleV * 0.23 + rpmClamp * 0.1 + nitro01 * 0.12) * (0.74 + 0.26 * durability / 100);
    if (g.engine) g.engine.gain.setTargetAtTime(engineGain, t, 0.06);
    if (g.engineFilter) g.engineFilter.frequency.setTargetAtTime(600 + rpmClamp * 2300 + throttleV * 900, t, 0.06);
    if (g.synthGain) g.synthGain.gain.setTargetAtTime(0.02 + throttleV * 0.055 + nitro01 * 0.03 + (racing ? 0.015 : 0), t, 0.08);
    if (g.synthFilter) g.synthFilter.frequency.setTargetAtTime(420 + rpmClamp * 1600 + throttleV * 500, t, 0.08);
    const baseFreq = 42 + rpmClamp * 108 + throttleV * 8;
    if (g.saw) g.saw.frequency.setTargetAtTime(baseFreq, t, 0.04);
    if (g.square) g.square.frequency.setTargetAtTime(baseFreq * 0.5, t, 0.04);

    // playback rates follow rpm (sample loops pitch up with revs)
    if (g.engineSrc) g.engineSrc.playbackRate.setTargetAtTime(0.55 + rpmClamp * 0.95 + nitro01 * 0.12, t, 0.05);
    if (g.engineSrc2) g.engineSrc2.playbackRate.setTargetAtTime(0.7 + rpmClamp * 0.65 + nitro01 * 0.1, t, 0.05);

    // tire squeal
    const slipAbs = Math.abs(slipDeg);
    const drift = clamp((slipAbs - 5) / 22, 0, 1);
    const tireAmt = racing ? clamp(drift * 0.9 + (handbrake ? 0.22 : 0) + (slipAbs > 18 ? 0.2 : 0), 0, 1) : 0;
    const tireGain = tireAmt * 0.52;
    if (g.tire) g.tire.gain.setTargetAtTime(tireGain, t, 0.07);
    if (g.tireSrc) g.tireSrc.playbackRate.setTargetAtTime(0.72 + Math.min(1.2, slipAbs / 35) + speedKmh / 650, t, 0.08);
    if (g.tnGain) g.tnGain.gain.setTargetAtTime(tireAmt * 0.12, t, 0.07);
    if (g.tnFilter) g.tnFilter.frequency.setTargetAtTime(1500 + slipAbs * 26, t, 0.08);

    // wind
    const windAmt = clamp(speedKmh / 260, 0, 1);
    if (g.wind) g.wind.gain.setTargetAtTime(racing ? windAmt * windAmt * 0.2 : 0.015, t, 0.1);
    if (g.windFilter) g.windFilter.frequency.setTargetAtTime(450 + windAmt * 700, t, 0.1);

    // nitro
    const n = clamp(nitro01, 0, 1);
    if (g.hiss) g.hiss.gain.setTargetAtTime(n * 0.26, t, 0.07);
    if (g.turbo) g.turbo.gain.setTargetAtTime(n * 0.075, t, 0.1);
    if (g.turboOsc) g.turboOsc.frequency.setTargetAtTime(1300 + n * 1300 + rpmClamp * 260, t, 0.12);
    if (g.rumble) g.rumble.gain.setTargetAtTime(n * 0.3, t, 0.06);

    if (n > 0.1 && this._lastNitro <= 0.1) this.nitroStart();
    this._lastNitro = n;

    // ambient Jakarta horns (occasional, quiet)
    this.hornTimer -= dt;
    if (racing && this.hornTimer <= 0) {
      this.hornTimer = 6 + Math.random() * 9;
      this.horn(0.12 + Math.random() * 0.1, 0.9 + Math.random() * 0.25);
    }
  }

  // ── one-shots ──
  _oneShot(key, gainVal = 0.6, rate = 1, delay = 0, filterHz = 0) {
    if (!this.ready || !this.buffers[key]) return false;
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.buffers[key];
    src.playbackRate.value = rate;
    const g = ctx.createGain(); g.gain.value = gainVal;
    if (filterHz) {
      const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterHz;
      src.connect(f); f.connect(g);
    } else src.connect(g);
    g.connect(this.master);
    const t = ctx.currentTime + delay;
    src.start(t);
    return true;
  }

  horn(vol = 0.35, rate = 1) { this._oneShot('horn', vol, rate); }

  startEngine() {
    this._oneShot('engineStart', 0.42, 1.0);
  }

  nitroStart() {
    this._oneShot('acceleration', 0.42, 1.15);
  }

  handbrakeSound() { this._oneShot('handbrake', 0.35, 1.0); }

  impact(strength = 1, metal = true) {
    if (!this.ready) return;
    const s = clamp(strength, 0.15, 1.5);
    const keys = metal
      ? ['impactMetal0', 'impactMetal1', 'impactMetal2', 'impactPlate', 'impactGeneric']
      : ['impactGlass0', 'impactGlass1', 'impactWood', 'impactGeneric'];
    const key = keys[Math.floor(Math.random() * keys.length)];
    const rate = 0.75 + Math.random() * 0.35 - s * 0.08;
    const ok = this._oneShot(key, 0.45 + s * 0.35, Math.max(0.5, rate));
    // synthesized low thump under the sample
    if (this.sfxOn) {
      const ctx = this.ctx;
      const t = ctx.currentTime;
      const osc = ctx.createOscillator(); osc.type = 'sine';
      osc.frequency.setValueAtTime(95, t);
      osc.frequency.exponentialRampToValueAtTime(38, t + 0.22);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.5 * s, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      osc.connect(g); g.connect(this.master);
      osc.start(t); osc.stop(t + 0.32);
      // short metallic scrape noise
      const src = ctx.createBufferSource(); src.buffer = this.noise.white;
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2200 + Math.random() * 1200; bp.Q.value = 1.5;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(0.22 * s, t + 0.01);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      src.connect(bp); bp.connect(ng); ng.connect(this.master);
      src.start(t, Math.random() * 1.2); src.stop(t + 0.18);
    }
    return ok;
  }

  scrape(vol = 0.4) {
    if (!this.ready) return;
    const ctx = this.ctx; const t = ctx.currentTime;
    const src = ctx.createBufferSource(); src.buffer = this.noise.white;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 900; bp.Q.value = 1.0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    src.connect(bp); bp.connect(g); g.connect(this.master); src.start(t, Math.random()); src.stop(t + 0.24);
  }

  _beepTone(freq, startOffset, dur, vol = 0.5, type = 'sine') {
    if (!this.ready) return;
    const ctx = this.ctx; const t = ctx.currentTime + startOffset;
    const osc = ctx.createOscillator(); osc.type = type; osc.frequency.setValueAtTime(freq, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(g); g.connect(this.master); osc.start(t); osc.stop(t + dur + 0.05);
  }

  countdownBeep(kind) {
    if (kind === 'go') {
      this._beepTone(880, 0, 0.55, 0.6, 'square');
      this._beepTone(1320, 0.0, 0.5, 0.25, 'sine');
    } else {
      this._beepTone(520, 0, 0.3, 0.5, 'square');
    }
  }

  chime(kind = 'checkpoint') {
    if (!this.ready) return;
    if (kind === 'checkpoint') {
      this._beepTone(880, 0, 0.35, 0.34, 'triangle');
      this._beepTone(1320, 0.08, 0.45, 0.3, 'triangle');
      this._beepTone(1760, 0.16, 0.5, 0.22, 'sine');
    } else if (kind === 'overtake') {
      this._beepTone(660, 0, 0.18, 0.34, 'triangle');
      this._beepTone(990, 0.09, 0.22, 0.3, 'triangle');
    } else if (kind === 'finish') {
      this.finishFanfare();
    }
  }

  finishFanfare() {
    if (!this.ready) return;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._beepTone(f, i * 0.13, 0.7, 0.3, 'triangle');
      this._beepTone(f * 0.5, i * 0.13, 0.7, 0.22, 'sine');
    });
    this._beepTone(1318.5, 0.56, 1.1, 0.28, 'triangle');
  }

  setMuteButtonLabel() {
    return this.muted ? 'SUARA: BISU' : 'SUARA: ON';
  }
}
