import type { BiomeId } from './types';

export interface AudioEngine {
  unlock: () => void;
  setMuted: (muted: boolean) => void;
  isMuted: () => boolean;
  setVolume: (volume: number) => void;
  getVolume: () => number;
  setBiome: (biomeId: BiomeId) => void;
  updateFlight: (
    dt: number,
    active: boolean,
    speedRatio: number,
    boosting: boolean,
    inThermal: boolean,
    paused: boolean,
  ) => void;
  playRing: (combo: number) => void;
  playShard: (streak: number) => void;
  playGraze: () => void;
  playRoll: () => void;
  playBoostStart: () => void;
  playThermalEnter: () => void;
  playMineSmash: () => void;
  playSectorUp: () => void;
  playCrash: () => void;
  playUiClick: () => void;
  playStart: () => void;
  playSunSurge?: () => void;
  playSplitDelta?: (ahead: boolean) => void;
  setDiveCharge?: (charge: number) => void;
  playMineWarning?: () => void;
  playCannon?: () => void;
  playEnemyHit?: () => void;
  playEnemyKill?: (isLeader?: boolean) => void;
  playEnemyCharge?: () => void;
  playEnemyDeflect?: () => void;
  playHullHit?: () => void;
  playWaveAlert?: () => void;
  dispose: () => void;
}

const MASTER_VOLUME = 0.72;
const MIN_GAIN = 0.0001;

// Lydian ascending scale degree offsets (12 notes spanning tonic to 12th)
const LYDIAN_SEMITONES = [0, 2, 4, 6, 7, 9, 11, 12, 14, 16, 18, 19] as const;

// Sparkling upper pentatonic/maj9 shimmer offsets for sun shards & crests (9 notes)
const SHIMMER_PENTATONIC_SEMITONES = [12, 14, 16, 19, 21, 23, 24, 26, 28] as const;

function hzFromSemitones(rootHz: number, semitones: number): number {
  return Math.round(rootHz * Math.pow(2, semitones / 12) * 100) / 100;
}

function buildScale(rootHz: number, semitones: readonly number[]): readonly number[] {
  return semitones.map((st) => hzFromSemitones(rootHz, st));
}

interface PadVoice {
  osc: OscillatorNode;
  gain: GainNode;
  pan?: StereoPannerNode;
}

interface BiomeHarmony {
  /** Tonic frequency for the chime scale (Hz) */
  rootHz: number;
  /** Dynamic biome-matched 12-note Lydian chime scale */
  scale: readonly number[];
  /** Dynamic biome-matched 9-note high pentatonic/maj9 arpeggio for sun shards */
  pentatonicHigh: readonly number[];
  /** Biome-matched graze metallic ping pair (5th & 9th an octave up) */
  grazePing: readonly [number, number];
  /** Biome-matched boost turbine root (octave below chime scale root) */
  boostRoot: number;
  /** 5 drifting major-9th / minor-9th pad frequencies */
  pad: readonly [number, number, number, number, number];
  /** Sunrise fanfare voicings (root, fifth, ninth, third/seventh, upper fifth/ninth) */
  fanfare: readonly [number, number, number, number, number, number];
  /** Thermal ascending harp glissando */
  gliss: readonly [number, number, number, number, number, number, number];
  /** Pad filter warmth center (Hz) */
  filterBase: number;
  /** Pad filter breathing depth (Hz) */
  filterDepth: number;
}

function createBiomeHarmony(
  rootHz: number,
  config: Pick<BiomeHarmony, 'pad' | 'fanfare' | 'gliss' | 'filterBase' | 'filterDepth'>,
): BiomeHarmony {
  return {
    rootHz,
    scale: buildScale(rootHz, LYDIAN_SEMITONES),
    pentatonicHigh: buildScale(rootHz, SHIMMER_PENTATONIC_SEMITONES),
    grazePing: [hzFromSemitones(rootHz, 19), hzFromSemitones(rootHz, 26)],
    boostRoot: hzFromSemitones(rootHz, -12),
    ...config,
  };
}

const BIOME_HARMONIES: Record<BiomeId, BiomeHarmony> = {
  // Fmaj9 / F Lydian — warm sunlit Mediterranean golden hour
  halcyon: createBiomeHarmony(349.2282, {
    pad: [87.31, 130.81, 196.0, 220.0, 329.63], // F2, C3, G3, A3, E4
    fanfare: [174.61, 261.63, 392.0, 440.0, 523.25, 659.25], // F3 C4 G4 A4 C5 E5
    gliss: [174.61, 261.63, 329.63, 392.0, 440.0, 523.25, 659.25],
    filterBase: 410,
    filterDepth: 150,
  }),
  // Dmaj9 / D Lydian — soaring sunlit archipelago
  saffron: createBiomeHarmony(293.6648, {
    pad: [73.42, 110.0, 164.81, 185.0, 277.18], // D2, A2, E3, F#3, C#4
    fanfare: [146.83, 220.0, 329.63, 369.99, 440.0, 554.37], // D3 A3 E4 F#4 A4 C#5
    gliss: [146.83, 220.0, 277.18, 329.63, 369.99, 440.0, 554.37],
    filterBase: 465,
    filterDepth: 175,
  }),
  // Ebmaj9 / Cmin9 (Eb Lydian == C Dorian) — bittersweet vermilion twilight
  vermilion: createBiomeHarmony(311.127, {
    pad: [65.41, 98.0, 146.83, 155.56, 233.08], // C2, G2, D3, Eb3, Bb3 (Cm9 / Ebmaj9)
    fanfare: [155.56, 233.08, 293.66, 349.23, 466.16, 587.33], // Eb3 Bb3 D4 F4 Bb4 D5
    gliss: [130.81, 196.0, 233.08, 293.66, 311.13, 392.0, 587.33],
    filterBase: 350,
    filterDepth: 135,
  }),
};

function getHarmony(biomeId: BiomeId): BiomeHarmony {
  return BIOME_HARMONIES[biomeId] ?? BIOME_HARMONIES.halcyon;
}

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function safeFreq(freq: number, fallback = 440): number {
  return Number.isFinite(freq) && freq > 0 ? clamp(freq, 20, 20000) : fallback;
}

function safeGain(gain: number, max = 1): number {
  return Number.isFinite(gain) ? clamp(gain, 0, max) : 0;
}

function safeExpGain(gain: number, max = 1): number {
  return Math.max(MIN_GAIN, safeGain(gain, max));
}

function getAudioContextCtor(): typeof AudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

function createStereoNoiseBuffer(
  ctx: AudioContext,
  durationSec: number,
  color: 'pink' | 'brown' | 'white',
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const frameCount = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, frameCount, sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    if (color === 'white') {
      for (let i = 0; i < frameCount; i += 1) {
        data[i] = Math.random() * 2 - 1;
      }
    } else if (color === 'pink') {
      // Paul Kellet refined pink noise filter
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < frameCount; i += 1) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.052;
        b6 = white * 0.115926;
      }
    } else {
      // Warm brown noise with soft DC leak
      let last = 0;
      for (let i = 0; i < frameCount; i += 1) {
        const white = Math.random() * 2 - 1;
        last = (last + 0.032 * white) / 1.032;
        data[i] = last * 1.9;
      }
    }
    // Tiny cosine crossfade at buffer edges to prevent loop clicks
    const fadeLen = Math.min(Math.floor(sampleRate * 0.04), Math.floor(frameCount * 0.1));
    for (let i = 0; i < fadeLen; i += 1) {
      const k = 0.5 - 0.5 * Math.cos((Math.PI * i) / fadeLen);
      const endIdx = frameCount - fadeLen + i;
      const startSample = data[i];
      const endSample = data[endIdx];
      data[i] = startSample * k + endSample * (1 - k);
    }
  }
  return buffer;
}

/** Procedurally generate a warm open-sky Mediterranean canyon impulse response */
function createSkyReverbBuffer(ctx: AudioContext, durationSec = 2.65): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const length = Math.max(1, Math.floor(sampleRate * durationSec));
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch += 1) {
    const out = buffer.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i += 1) {
      const t = i / length;
      // Smooth onset bloom (avoids metallic slap) + silky exponential decay
      const attack = Math.min(1, i / (sampleRate * 0.022));
      const decay = Math.pow(1 - t, 2.75);
      // Progressive high-frequency air absorption
      const damping = 0.12 + 0.34 * (1 - t);
      const raw = (Math.random() * 2 - 1) * attack * decay;
      lp += damping * (raw - lp);
      out[i] = lp * 1.15;
    }
    // Gentle early sky-valley reflections
    const taps = ch === 0 ? [0.029, 0.067, 0.118] : [0.037, 0.079, 0.131];
    for (let ti = 0; ti < taps.length; ti += 1) {
      const idx = Math.floor(taps[ti] * sampleRate);
      if (idx < length) {
        out[idx] += (ti % 2 === 0 ? 0.14 : -0.1) * (1 - ti * 0.25);
      }
    }
  }
  return buffer;
}

export function createAudioEngine(): AudioEngine {
  let ctx: AudioContext | null = null;
  let muted = false;
  let disposed = false;
  let initialized = false;
  let currentBiome: BiomeId = 'halcyon';

  // Master & FX buses
  let masterGain: GainNode | null = null;
  let dryBus: GainNode | null = null;
  let reverbSend: GainNode | null = null;
  let delaySend: GainNode | null = null;
  let reverbNode: ConvolverNode | null = null;

  // Noise buffers
  let pinkNoiseBuf: AudioBuffer | null = null;
  let brownNoiseBuf: AudioBuffer | null = null;
  let whiteNoiseBuf: AudioBuffer | null = null;

  // Continuous bed nodes
  let continuousSources: AudioScheduledSourceNode[] = [];
  let windGainLow: GainNode | null = null;
  let windGainHigh: GainNode | null = null;
  let windGainSub: GainNode | null = null;
  let windGainThermal: GainNode | null = null;
  let windFilterLow: BiquadFilterNode | null = null;
  let windFilterHigh: BiquadFilterNode | null = null;
  let windFilterSub: BiquadFilterNode | null = null;
  let windFilterThermal: BiquadFilterNode | null = null;

  let propGain: GainNode | null = null;
  let propOsc1: OscillatorNode | null = null;
  let propOsc2: OscillatorNode | null = null;
  let propTurbineOsc: OscillatorNode | null = null;
  let propTurbineGain: GainNode | null = null;
  let propFilter: BiquadFilterNode | null = null;
  let propLfo: OscillatorNode | null = null;

  let padGain: GainNode | null = null;
  let padFilter: BiquadFilterNode | null = null;
  let padLfo: OscillatorNode | null = null;
  let padLfoDepth: GainNode | null = null;
  let padVoices: PadVoice[] = [];

  // Dive-charge air-turbine tension nodes
  let diveOsc1: OscillatorNode | null = null;
  let diveOsc2: OscillatorNode | null = null;
  let diveFilter: BiquadFilterNode | null = null;
  let diveGain: GainNode | null = null;
  let diveNoiseFilter: BiquadFilterNode | null = null;
  let diveNoiseGain: GainNode | null = null;

  // Smooth flight modulation state
  let smoothSpeed = 0.25;
  let smoothBoost = 0;
  let smoothThermal = 0;
  let smoothBedLevel = 0;
  let crashDuck = 0;
  let panToggle = 1;
  let targetDiveCharge = 0;
  let flightPaused = false;
  let flightActive = false;
  let lastMineWarningTime = -10;
  let lastCannonTime = -10;
  let lastEnemyHitTime = -10;
  let lastEnemyChargeTime = -10;
  let lastWaveAlertTime = -10;

  function makePanner(audioCtx: AudioContext, value: number): StereoPannerNode | null {
    if (typeof audioCtx.createStereoPanner !== 'function') return null;
    const panner = audioCtx.createStereoPanner();
    panner.pan.value = clamp(value, -1, 1);
    return panner;
  }

  function routeToOutput(
    source: AudioNode,
    dryLevel: number,
    reverbLevel: number,
    delayLevel = 0,
    panValue = 0,
  ): void {
    if (!ctx || !dryBus || !reverbSend || !delaySend) return;
    let tail: AudioNode = source;
    if (panValue !== 0) {
      const p = makePanner(ctx, panValue);
      if (p) {
        source.connect(p);
        tail = p;
      }
    }
    const safeDry = safeGain(dryLevel, 2);
    if (safeDry > 0) {
      const g = ctx.createGain();
      g.gain.value = safeDry;
      tail.connect(g);
      g.connect(dryBus);
    }
    const safeRev = safeGain(reverbLevel, 2);
    if (safeRev > 0) {
      const r = ctx.createGain();
      r.gain.value = safeRev;
      tail.connect(r);
      r.connect(reverbSend);
    }
    const safeDel = safeGain(delayLevel, 2);
    if (safeDel > 0) {
      const d = ctx.createGain();
      d.gain.value = safeDel;
      tail.connect(d);
      d.connect(delaySend);
    }
  }

  function applyDiveChargeNodes(now: number, timeConst: number): void {
    if (!diveGain || !diveNoiseGain || !diveFilter || !diveNoiseFilter || !diveOsc1 || !diveOsc2) {
      return;
    }
    const tc = Math.max(0.015, Number.isFinite(timeConst) ? timeConst : 0.05);
    const silenced = disposed || muted || flightPaused || !flightActive || targetDiveCharge <= 0.02;
    if (silenced) {
      diveGain.gain.setTargetAtTime(0, now, tc);
      diveNoiseGain.gain.setTargetAtTime(0, now, tc);
      return;
    }
    const c = clamp((targetDiveCharge - 0.02) / 0.98, 0, 1);
    const duckMul = clamp(1 - crashDuck * 0.9, 0, 1);
    const base = getHarmony(currentBiome).rootHz;
    // Smooth rising harmonic air-turbine whine anchored to biome tonic
    const f1 = safeFreq(base * 0.5 * Math.pow(2, c * 1.08), base);
    const f2 = safeFreq(f1 * 1.498, f1 * 1.5);

    diveOsc1.frequency.setTargetAtTime(f1, now, tc);
    diveOsc2.frequency.setTargetAtTime(f2, now, tc);
    diveFilter.frequency.setTargetAtTime(safeFreq(440 + c * 1960, 800), now, tc);
    diveFilter.Q.setTargetAtTime(1.6 + c * 1.4, now, tc);
    diveNoiseFilter.frequency.setTargetAtTime(safeFreq(680 + c * 2250, 1100), now, tc);
    diveGain.gain.setTargetAtTime(safeGain(c * c * 0.072 * duckMul, 0.2), now, tc);
    diveNoiseGain.gain.setTargetAtTime(safeGain(c * 0.088 * duckMul, 0.2), now, tc);
  }

  function applyBiomeToPad(biomeId: BiomeId, immediate: boolean): void {
    if (!ctx || !padFilter || !padLfoDepth || padVoices.length === 0) return;
    const harmony = getHarmony(biomeId);
    const now = ctx.currentTime;
    const tc = immediate ? 0.02 : 1.35;

    for (let i = 0; i < padVoices.length; i += 1) {
      const freq = harmony.pad[i];
      if (freq !== undefined) {
        padVoices[i].osc.frequency.cancelScheduledValues(now);
        padVoices[i].osc.frequency.setTargetAtTime(safeFreq(freq, 220), now, tc);
      }
    }
    padFilter.frequency.cancelScheduledValues(now);
    padFilter.frequency.setTargetAtTime(safeFreq(harmony.filterBase, 410), now, tc);
    padLfoDepth.gain.cancelScheduledValues(now);
    padLfoDepth.gain.setTargetAtTime(safeGain(harmony.filterDepth, 800), now, tc);
  }

  function setupContinuousBeds(audioCtx: AudioContext): void {
    if (!dryBus || !reverbSend || !pinkNoiseBuf || !brownNoiseBuf) return;

    // 1. Velocity-reactive Stereo Wind Rush
    const pinkSource = audioCtx.createBufferSource();
    pinkSource.buffer = pinkNoiseBuf;
    pinkSource.loop = true;

    windFilterLow = audioCtx.createBiquadFilter();
    windFilterLow.type = 'bandpass';
    windFilterLow.frequency.value = 220;
    windFilterLow.Q.value = 0.72;
    windGainLow = audioCtx.createGain();
    windGainLow.gain.value = 0;

    windFilterHigh = audioCtx.createBiquadFilter();
    windFilterHigh.type = 'bandpass';
    windFilterHigh.frequency.value = 640;
    windFilterHigh.Q.value = 1.15;
    windGainHigh = audioCtx.createGain();
    windGainHigh.gain.value = 0;

    windFilterThermal = audioCtx.createBiquadFilter();
    windFilterThermal.type = 'bandpass';
    windFilterThermal.frequency.value = 1050;
    windFilterThermal.Q.value = 2.4;
    windGainThermal = audioCtx.createGain();
    windGainThermal.gain.value = 0;

    // Slow gentle wind gust LFO so the breeze feels alive
    const windLfo = audioCtx.createOscillator();
    windLfo.type = 'sine';
    windLfo.frequency.value = 0.17;
    const windLfoDepth = audioCtx.createGain();
    windLfoDepth.gain.value = 95;
    windLfo.connect(windLfoDepth);
    windLfoDepth.connect(windFilterHigh.frequency);

    pinkSource.connect(windFilterLow);
    windFilterLow.connect(windGainLow);
    windGainLow.connect(dryBus);

    pinkSource.connect(windFilterHigh);
    windFilterHigh.connect(windGainHigh);
    windGainHigh.connect(dryBus);
    const highRev = audioCtx.createGain();
    highRev.gain.value = 0.18;
    windGainHigh.connect(highRev);
    highRev.connect(reverbSend);

    pinkSource.connect(windFilterThermal);
    windFilterThermal.connect(windGainThermal);
    windGainThermal.connect(reverbSend);
    const thermDry = audioCtx.createGain();
    thermDry.gain.value = 0.45;
    windGainThermal.connect(thermDry);
    thermDry.connect(dryBus);

    const brownSource = audioCtx.createBufferSource();
    brownSource.buffer = brownNoiseBuf;
    brownSource.loop = true;

    windFilterSub = audioCtx.createBiquadFilter();
    windFilterSub.type = 'lowpass';
    windFilterSub.frequency.value = 120;
    windFilterSub.Q.value = 0.6;
    windGainSub = audioCtx.createGain();
    windGainSub.gain.value = 0;

    brownSource.connect(windFilterSub);
    windFilterSub.connect(windGainSub);
    windGainSub.connect(dryBus);

    pinkSource.start();
    brownSource.start();
    windLfo.start();
    continuousSources.push(pinkSource, brownSource, windLfo);

    // 2. Warm Propeller / Airframe Hum
    propFilter = audioCtx.createBiquadFilter();
    propFilter.type = 'lowpass';
    propFilter.frequency.value = 210;
    propFilter.Q.value = 0.9;

    propGain = audioCtx.createGain();
    propGain.gain.value = 0;

    propOsc1 = audioCtx.createOscillator();
    propOsc1.type = 'triangle';
    propOsc1.frequency.value = 64;
    const p1g = audioCtx.createGain();
    p1g.gain.value = 0.55;

    propOsc2 = audioCtx.createOscillator();
    propOsc2.type = 'sine';
    propOsc2.frequency.value = 96.4; // soft fifth hum with tiny beating
    const p2g = audioCtx.createGain();
    p2g.gain.value = 0.35;

    propTurbineOsc = audioCtx.createOscillator();
    propTurbineOsc.type = 'sine';
    propTurbineOsc.frequency.value = 192;
    propTurbineGain = audioCtx.createGain();
    propTurbineGain.gain.value = 0;

    // Gentle wooden prop blade breath (pre-fader so silence stays strictly zero)
    const propModGain = audioCtx.createGain();
    propModGain.gain.value = 0.9;
    propLfo = audioCtx.createOscillator();
    propLfo.type = 'sine';
    propLfo.frequency.value = 9.5;
    const propLfoDepth = audioCtx.createGain();
    propLfoDepth.gain.value = 0.1;

    propOsc1.connect(p1g);
    p1g.connect(propFilter);
    propOsc2.connect(p2g);
    p2g.connect(propFilter);
    propTurbineOsc.connect(propTurbineGain);
    propTurbineGain.connect(propFilter);

    propFilter.connect(propModGain);
    propLfo.connect(propLfoDepth);
    propLfoDepth.connect(propModGain.gain);
    propModGain.connect(propGain);
    propGain.connect(dryBus);

    propOsc1.start();
    propOsc2.start();
    propTurbineOsc.start();
    propLfo.start();
    continuousSources.push(propOsc1, propOsc2, propTurbineOsc, propLfo);

    // 3. Generative Ambient Sky Pad (5-voice warm drifting Maj9 / Cm9 drone)
    padFilter = audioCtx.createBiquadFilter();
    padFilter.type = 'lowpass';
    padFilter.frequency.value = BIOME_HARMONIES[currentBiome].filterBase;
    padFilter.Q.value = 0.8;

    padGain = audioCtx.createGain();
    padGain.gain.value = 0;

    padLfo = audioCtx.createOscillator();
    padLfo.type = 'sine';
    padLfo.frequency.value = 0.075; // ~13s breathing cycle
    padLfoDepth = audioCtx.createGain();
    padLfoDepth.gain.value = BIOME_HARMONIES[currentBiome].filterDepth;
    padLfo.connect(padLfoDepth);
    padLfoDepth.connect(padFilter.frequency);

    // Ultra-gentle ensemble pitch drift
    const driftLfo = audioCtx.createOscillator();
    driftLfo.type = 'sine';
    driftLfo.frequency.value = 0.13;

    const detunes = [-5.5, 3.2, -2.1, 4.4, -3.5];
    const gains = [0.22, 0.17, 0.14, 0.14, 0.11];
    const pans = [-0.25, 0.35, -0.5, 0.52, 0.1];
    const types: OscillatorType[] = ['sine', 'triangle', 'sine', 'triangle', 'sine'];

    padVoices = [];
    for (let i = 0; i < 5; i += 1) {
      const osc = audioCtx.createOscillator();
      osc.type = types[i];
      osc.frequency.value = BIOME_HARMONIES[currentBiome].pad[i];
      osc.detune.value = detunes[i];

      const driftDepth = audioCtx.createGain();
      driftDepth.gain.value = i === 0 ? 1.8 : 4.2;
      driftLfo.connect(driftDepth);
      driftDepth.connect(osc.detune);

      const vg = audioCtx.createGain();
      vg.gain.value = gains[i];
      osc.connect(vg);

      const p = makePanner(audioCtx, pans[i]);
      if (p) {
        vg.connect(p);
        p.connect(padFilter);
      } else {
        vg.connect(padFilter);
      }

      osc.start();
      continuousSources.push(osc);
      padVoices.push({ osc, gain: vg, pan: p ?? undefined });
    }

    padFilter.connect(padGain);
    padGain.connect(dryBus);
    const padRev = audioCtx.createGain();
    padRev.gain.value = 0.62;
    padGain.connect(padRev);
    padRev.connect(reverbSend);

    padLfo.start();
    driftLfo.start();
    continuousSources.push(padLfo, driftLfo);

    // 4. Dive-Charge Harmonic Air-Turbine Tension (strictly muted when idle/paused)
    diveFilter = audioCtx.createBiquadFilter();
    diveFilter.type = 'lowpass';
    diveFilter.frequency.value = 520;
    diveFilter.Q.value = 1.8;

    diveGain = audioCtx.createGain();
    diveGain.gain.value = 0;

    const diveBase = getHarmony(currentBiome).rootHz * 0.5;
    diveOsc1 = audioCtx.createOscillator();
    diveOsc1.type = 'sine';
    diveOsc1.frequency.value = safeFreq(diveBase, 174.61);

    diveOsc2 = audioCtx.createOscillator();
    diveOsc2.type = 'triangle';
    diveOsc2.frequency.value = safeFreq(diveBase * 1.498, 261.63);
    const diveOsc2Gain = audioCtx.createGain();
    diveOsc2Gain.gain.value = 0.42;

    diveOsc1.connect(diveFilter);
    diveOsc2.connect(diveOsc2Gain);
    diveOsc2Gain.connect(diveFilter);
    diveFilter.connect(diveGain);
    diveGain.connect(dryBus);
    const diveRev = audioCtx.createGain();
    diveRev.gain.value = 0.35;
    diveGain.connect(diveRev);
    diveRev.connect(reverbSend);

    diveNoiseFilter = audioCtx.createBiquadFilter();
    diveNoiseFilter.type = 'bandpass';
    diveNoiseFilter.frequency.value = 720;
    diveNoiseFilter.Q.value = 2.6;
    diveNoiseGain = audioCtx.createGain();
    diveNoiseGain.gain.value = 0;

    pinkSource.connect(diveNoiseFilter);
    diveNoiseFilter.connect(diveNoiseGain);
    diveNoiseGain.connect(dryBus);
    const diveNoiseRev = audioCtx.createGain();
    diveNoiseRev.gain.value = 0.28;
    diveNoiseGain.connect(diveNoiseRev);
    diveNoiseRev.connect(reverbSend);

    diveOsc1.start();
    diveOsc2.start();
    continuousSources.push(diveOsc1, diveOsc2);
  }

  function ensureContext(): AudioContext | null {
    if (disposed) return null;
    if (ctx) return ctx;

    const AudioCtx = getAudioContextCtor();
    if (!AudioCtx) return null;

    try {
      const audioCtx = new AudioCtx();
      ctx = audioCtx;

      // Master signal chain: dryBus + reverb + delay -> warmth LP -> gentle compressor -> masterGain -> dest
      masterGain = audioCtx.createGain();
      masterGain.gain.value = muted ? 0 : MASTER_VOLUME;

      const compressor = audioCtx.createDynamicsCompressor();
      compressor.threshold.value = -15;
      compressor.knee.value = 26;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.015;
      compressor.release.value = 0.24;

      const warmth = audioCtx.createBiquadFilter();
      warmth.type = 'lowpass';
      warmth.frequency.value = 11500;
      warmth.Q.value = 0.5;

      dryBus = audioCtx.createGain();
      dryBus.gain.value = 1;

      // Lush stereo sky-valley reverb bus
      reverbSend = audioCtx.createGain();
      reverbSend.gain.value = 1;
      reverbNode = audioCtx.createConvolver();
      reverbNode.buffer = createSkyReverbBuffer(audioCtx, 2.65);
      const reverbReturn = audioCtx.createGain();
      reverbReturn.gain.value = 0.42;
      reverbSend.connect(reverbNode);
      reverbNode.connect(reverbReturn);
      reverbReturn.connect(warmth);

      // Stereo shimmer ping-pong delay bus
      delaySend = audioCtx.createGain();
      delaySend.gain.value = 1;
      const delayL = audioCtx.createDelay(1.2);
      const delayR = audioCtx.createDelay(1.2);
      delayL.delayTime.value = 0.26;
      delayR.delayTime.value = 0.39;

      const delayFilter = audioCtx.createBiquadFilter();
      delayFilter.type = 'lowpass';
      delayFilter.frequency.value = 2700;
      delayFilter.Q.value = 0.6;

      const fbL = audioCtx.createGain();
      const fbR = audioCtx.createGain();
      fbL.gain.value = 0.34;
      fbR.gain.value = 0.3;

      const panL = makePanner(audioCtx, -0.68);
      const panR = makePanner(audioCtx, 0.68);
      const delayReturn = audioCtx.createGain();
      delayReturn.gain.value = 0.36;

      delaySend.connect(delayFilter);
      delayFilter.connect(delayL);
      delayL.connect(fbL);
      fbL.connect(delayR);
      delayR.connect(fbR);
      fbR.connect(delayL);

      if (panL && panR) {
        delayL.connect(panL);
        delayR.connect(panR);
        panL.connect(delayReturn);
        panR.connect(delayReturn);
      } else {
        delayL.connect(delayReturn);
        delayR.connect(delayReturn);
      }
      delayReturn.connect(warmth);
      // Feed a hint of delay into reverb so echoes bloom organically
      const delayToRev = audioCtx.createGain();
      delayToRev.gain.value = 0.22;
      delayReturn.connect(delayToRev);
      delayToRev.connect(reverbNode);

      dryBus.connect(warmth);
      warmth.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(audioCtx.destination);

      pinkNoiseBuf = createStereoNoiseBuffer(audioCtx, 4.0, 'pink');
      brownNoiseBuf = createStereoNoiseBuffer(audioCtx, 4.0, 'brown');
      whiteNoiseBuf = createStereoNoiseBuffer(audioCtx, 1.5, 'white');

      setupContinuousBeds(audioCtx);
      initialized = true;
      return audioCtx;
    } catch {
      ctx = null;
      return null;
    }
  }

  function unlock(): void {
    if (disposed) return;
    const audioCtx = ensureContext();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') {
      try {
        const p = audioCtx.resume();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      } catch {
        // Ignore autoplay rejections in restricted/headless environments
      }
    }
  }

  let userVolume = 0.85;

  function applyMasterGain(): void {
    if (ctx && masterGain) {
      const now = ctx.currentTime;
      const target = muted ? 0 : safeGain(MASTER_VOLUME * userVolume, 1);
      try {
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(target, now, 0.045);
        applyDiveChargeNodes(now, 0.045);
      } catch {
        // Safe fallback
      }
    }
  }

  function setMuted(nextMuted: boolean): void {
    muted = Boolean(nextMuted);
    applyMasterGain();
  }

  function isMuted(): boolean {
    return muted;
  }

  function setVolume(volume: number): void {
    userVolume = safeGain(volume, 1);
    if (userVolume > 0 && muted) {
      muted = false;
    }
    applyMasterGain();
  }

  function getVolume(): number {
    return userVolume;
  }

  function setBiome(biomeId: BiomeId): void {
    if (biomeId === currentBiome && initialized) return;
    currentBiome = biomeId;
    applyBiomeToPad(biomeId, false);
  }

  function updateFlight(
    dt: number,
    active: boolean,
    speedRatio: number,
    boosting: boolean,
    inThermal: boolean,
    paused: boolean,
  ): void {
    flightActive = Boolean(active);
    flightPaused = Boolean(paused);

    if (!ctx || !initialized || disposed) return;
    if (ctx.state !== 'running') return;

    const clampedDt = clamp(dt, 0.001, 0.12);
    const kFast = 1 - Math.exp(-clampedDt * 7.5);
    const kMed = 1 - Math.exp(-clampedDt * 3.8);
    const kSlow = 1 - Math.exp(-clampedDt * 1.8);

    const targetSpeed = clamp(speedRatio, 0, 1.35);
    const targetBoost = active && boosting && !paused ? 1 : 0;
    const targetThermal = active && inThermal && !paused ? 1 : 0;
    const targetBed = paused ? 0.16 : active ? 1.0 : 0.42;

    smoothSpeed += (targetSpeed - smoothSpeed) * kFast;
    smoothBoost += (targetBoost - smoothBoost) * kFast;
    smoothThermal += (targetThermal - smoothThermal) * kMed;
    smoothBedLevel += (targetBed - smoothBedLevel) * kSlow;
    if (crashDuck > 0) {
      crashDuck = Math.max(0, crashDuck - clampedDt * 0.65);
    }

    const duckMul = clamp(1 - crashDuck * 0.85, 0, 1);
    const activeFactor = active && !paused ? 1 : 0;
    const now = ctx.currentTime;

    try {
      // Wind Rush — wide layered pink & brown breeze
      if (windFilterLow && windGainLow && windFilterHigh && windGainHigh && windFilterSub && windGainSub) {
        const s = clamp(smoothSpeed, 0, 1.25);
        windFilterLow.frequency.setTargetAtTime(safeFreq(175 + s * 290 + smoothBoost * 110, 220), now, 0.08);
        windGainLow.gain.setTargetAtTime(
          safeGain((0.065 + s * 0.165 + smoothBoost * 0.06) * smoothBedLevel * duckMul, 0.6),
          now,
          0.08,
        );

        windFilterHigh.frequency.setTargetAtTime(safeFreq(480 + s * 1020 + smoothBoost * 520, 640), now, 0.08);
        windGainHigh.gain.setTargetAtTime(
          safeGain((0.025 + s * s * 0.125 + smoothBoost * 0.095) * smoothBedLevel * duckMul, 0.55),
          now,
          0.08,
        );

        windFilterSub.frequency.setTargetAtTime(safeFreq(92 + s * 115 + smoothBoost * 55, 120), now, 0.09);
        windGainSub.gain.setTargetAtTime(
          safeGain((0.045 + s * 0.13 + smoothBoost * 0.085) * smoothBedLevel * duckMul, 0.55),
          now,
          0.09,
        );
      }

      if (windFilterThermal && windGainThermal) {
        windFilterThermal.frequency.setTargetAtTime(safeFreq(960 + smoothThermal * 420, 1050), now, 0.16);
        windGainThermal.gain.setTargetAtTime(
          safeGain(smoothThermal * 0.13 * smoothBedLevel * duckMul, 0.35),
          now,
          0.16,
        );
      }

      // Warm Propeller / Airframe Hum
      if (propOsc1 && propOsc2 && propTurbineOsc && propTurbineGain && propFilter && propGain && propLfo) {
        const s = clamp(smoothSpeed, 0, 1.25);
        const basePitch = safeFreq(56 + s * 42 + smoothBoost * 24, 64);
        propOsc1.frequency.setTargetAtTime(basePitch, now, 0.09);
        propOsc2.frequency.setTargetAtTime(safeFreq(basePitch * 1.503, 96.4), now, 0.09);
        propTurbineOsc.frequency.setTargetAtTime(safeFreq(basePitch * 3.01, 192), now, 0.1);
        propLfo.frequency.setTargetAtTime(clamp(8 + s * 9 + smoothBoost * 6, 1, 32), now, 0.12);

        propFilter.frequency.setTargetAtTime(safeFreq(140 + s * 220 + smoothBoost * 190, 210), now, 0.09);
        const propLevel = activeFactor
          ? safeGain((0.042 + s * 0.048 + smoothBoost * 0.042) * duckMul, 0.35)
          : safeGain(0.008 * smoothBedLevel * duckMul, 0.1);
        propGain.gain.setTargetAtTime(propLevel, now, 0.12);
        propTurbineGain.gain.setTargetAtTime(safeGain(smoothBoost * 0.22 * duckMul, 0.35), now, 0.12);
      }

      // Generative Ambient Sky Pad (stays serene on title & lifts gently in flight)
      if (padGain) {
        const padTarget = safeGain(
          (paused ? 0.045 : active ? 0.095 : 0.082) * clamp(1 - crashDuck * 0.65, 0, 1),
          0.25,
        );
        padGain.gain.setTargetAtTime(padTarget, now, 0.35);
      }

      // Keep dive-charge air-turbine synced with pause/active/biome/crashDuck
      applyDiveChargeNodes(now, 0.055);
    } catch {
      // Never throw during render loop
    }
  }

  function readyToPlay(): boolean {
    return !disposed && !muted && ctx !== null && initialized;
  }

  /** Helper: warm acoustic marimba note (fundamental + woody 4th-harmonic + soft mallet tick) */
  function scheduleMarimba(
    audioCtx: AudioContext,
    freq: number,
    startTime: number,
    volume: number,
    duration: number,
    pan: number,
    reverbAmt: number,
    delayAmt: number,
  ): void {
    const f = safeFreq(freq, 440);
    const v = safeExpGain(volume, 0.8);
    const d = Math.max(0.05, Number.isFinite(duration) ? duration : 0.4);
    const out = audioCtx.createGain();
    out.gain.setValueAtTime(MIN_GAIN, startTime);
    out.gain.linearRampToValueAtTime(v, startTime + 0.006);
    out.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + d);

    const fund = audioCtx.createOscillator();
    fund.type = 'sine';
    fund.frequency.setValueAtTime(f, startTime);
    fund.connect(out);

    // Classic rosewood marimba ~3.98x overtone that fades briskly
    const overtone = audioCtx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(safeFreq(f * 3.98, 1760), startTime);
    const overGain = audioCtx.createGain();
    overGain.gain.setValueAtTime(safeExpGain(v * 0.28, 0.5), startTime);
    overGain.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + d * 0.22);
    overtone.connect(overGain);
    overGain.connect(out);

    // Tiny soft felt mallet attack
    if (whiteNoiseBuf) {
      const mallet = audioCtx.createBufferSource();
      mallet.buffer = whiteNoiseBuf;
      const mf = audioCtx.createBiquadFilter();
      mf.type = 'bandpass';
      mf.frequency.setValueAtTime(clamp(f * 2.1, 600, 2600), startTime);
      mf.Q.value = 1.8;
      const mg = audioCtx.createGain();
      mg.gain.setValueAtTime(safeExpGain(v * 0.24, 0.5), startTime);
      mg.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + 0.018);
      mallet.connect(mf);
      mf.connect(mg);
      mg.connect(out);
      mallet.start(startTime);
      mallet.stop(startTime + 0.025);
    }

    routeToOutput(out, 0.85, reverbAmt, delayAmt, pan);
    fund.start(startTime);
    overtone.start(startTime);
    fund.stop(startTime + d + 0.04);
    overtone.stop(startTime + d * 0.26 + 0.03);
  }

  /** Helper: crystalline glass bell harmonic tone */
  function scheduleGlassBell(
    audioCtx: AudioContext,
    freq: number,
    startTime: number,
    volume: number,
    duration: number,
    pan: number,
    reverbAmt: number,
    delayAmt: number,
  ): void {
    const f = safeFreq(freq, 440);
    const v = safeExpGain(volume, 0.8);
    const d = Math.max(0.05, Number.isFinite(duration) ? duration : 0.6);
    const out = audioCtx.createGain();
    out.gain.setValueAtTime(MIN_GAIN, startTime);
    out.gain.linearRampToValueAtTime(v, startTime + 0.01);
    out.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + d);

    const oscA = audioCtx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(f, startTime);
    oscA.detune.value = -2.6;

    const oscB = audioCtx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.setValueAtTime(f, startTime);
    oscB.detune.value = 2.6;

    const shimmer = audioCtx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(safeFreq(f * 2.0, 880), startTime);
    const sg = audioCtx.createGain();
    sg.gain.setValueAtTime(0.24, startTime);
    sg.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + d * 0.6);

    oscA.connect(out);
    oscB.connect(out);
    shimmer.connect(sg);
    sg.connect(out);

    routeToOutput(out, 0.6, reverbAmt, delayAmt, pan);
    oscA.start(startTime);
    oscB.start(startTime);
    shimmer.start(startTime);
    oscA.stop(startTime + d + 0.05);
    oscB.stop(startTime + d + 0.05);
    shimmer.stop(startTime + d * 0.65 + 0.04);
  }

  /** Helper: warm acoustic harp / glockenspiel pluck */
  function scheduleHarpPluck(
    audioCtx: AudioContext,
    freq: number,
    startTime: number,
    volume: number,
    duration: number,
    pan: number,
    reverbAmt: number,
    delayAmt: number,
  ): void {
    const f = safeFreq(freq, 440);
    const v = safeExpGain(volume, 0.8);
    const d = Math.max(0.05, Number.isFinite(duration) ? duration : 0.6);
    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(safeFreq(Math.min(4800, f * 5.2), 2200), startTime);
    lp.frequency.exponentialRampToValueAtTime(safeFreq(Math.max(360, f * 1.4), 600), startTime + d * 0.55);
    lp.Q.value = 0.7;

    const out = audioCtx.createGain();
    out.gain.setValueAtTime(MIN_GAIN, startTime);
    out.gain.linearRampToValueAtTime(v, startTime + 0.008);
    out.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + d);

    const tri = audioCtx.createOscillator();
    tri.type = 'triangle';
    tri.frequency.setValueAtTime(f, startTime);

    const sine = audioCtx.createOscillator();
    sine.type = 'sine';
    sine.frequency.setValueAtTime(safeFreq(f * 2, 880), startTime);
    const sg = audioCtx.createGain();
    sg.gain.setValueAtTime(0.28, startTime);
    sg.gain.exponentialRampToValueAtTime(MIN_GAIN, startTime + d * 0.45);

    tri.connect(lp);
    sine.connect(sg);
    sg.connect(lp);
    lp.connect(out);

    routeToOutput(out, 0.7, reverbAmt, delayAmt, pan);
    tri.start(startTime);
    sine.start(startTime);
    tri.stop(startTime + d + 0.05);
    sine.stop(startTime + d * 0.5 + 0.04);
  }

  function playRing(combo: number): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      const safeCombo = Number.isFinite(combo) ? Math.max(1, combo) : 1;
      const step = Math.max(0, Math.floor(safeCombo - 1));
      const rootIdx = step < 8 ? step : 4 + (step % 4);
      const pan = panToggle * 0.28;
      panToggle *= -1;

      const scale = getHarmony(currentBiome).scale;
      const root = scale[Math.min(rootIdx, scale.length - 1)];
      const third = scale[Math.min(rootIdx + 2, scale.length - 1)];
      const fifth = scale[Math.min(rootIdx + 4, scale.length - 1)];

      // Rich acoustic marimba + harmonic glass bell triad ascending the active biome Lydian scale
      scheduleMarimba(ctx, root, now, 0.24, 0.62, pan, 0.35, 0.22);
      scheduleMarimba(ctx, third, now + 0.045, 0.17, 0.68, -pan * 0.7, 0.4, 0.28);
      scheduleGlassBell(ctx, root, now + 0.01, 0.12, 1.35, pan * 0.8, 0.65, 0.36);
      scheduleGlassBell(ctx, fifth, now + 0.085, 0.14, 1.55, -pan, 0.75, 0.48);

      // Extra high Lydian sparkle once combo reaches 3+
      if (safeCombo >= 3) {
        const spark = scale[Math.min(rootIdx + 6, scale.length - 1)];
        scheduleGlassBell(ctx, spark, now + 0.13, 0.09, 1.7, pan * 0.5, 0.85, 0.55);
      }
      // Radiant octave crest at combo 8+
      if (safeCombo >= 8) {
        scheduleGlassBell(ctx, safeFreq(root * 2, root), now + 0.16, 0.07, 1.9, -pan * 0.4, 0.9, 0.6);
      }
    } catch {
      // Ignore
    }
  }

  function playShard(streak: number): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      const safeStreak = Number.isFinite(streak) ? Math.max(1, streak) : 1;
      const arpeggio = getHarmony(currentBiome).pentatonicHigh;
      const idx = Math.max(0, Math.floor(safeStreak - 1)) % arpeggio.length;
      const freq = arpeggio[idx];
      const pan = ((Math.floor(safeStreak) % 5) - 2) * 0.16;

      // Delicate glockenspiel + harp pluck in active biome pentatonic/maj9 harmony
      scheduleHarpPluck(ctx, safeFreq(freq * 0.5, freq), now, 0.16, 0.72, pan, 0.42, 0.3);
      scheduleGlassBell(ctx, freq, now + 0.008, 0.11, 0.92, -pan * 0.6, 0.55, 0.42);
    } catch {
      // Ignore
    }
  }

  function playGraze(): void {
    if (!readyToPlay() || !ctx || !pinkNoiseBuf) return;
    try {
      const now = ctx.currentTime;
      const dir = panToggle;
      panToggle *= -1;
      const harmony = getHarmony(currentBiome);
      const [pingA, pingB] = harmony.grazePing;

      // 1. Primary stereo Doppler air-shear whoosh
      const src = ctx.createBufferSource();
      src.buffer = pinkNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2650, now);
      bp.frequency.exponentialRampToValueAtTime(280, now + 0.36);
      bp.Q.setValueAtTime(2.4, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(MIN_GAIN, now);
      g.gain.linearRampToValueAtTime(0.34, now + 0.048);
      g.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.38);

      const p = makePanner(ctx, -dir * 0.92);
      src.connect(bp);
      bp.connect(g);
      if (p) {
        p.pan.setValueAtTime(-dir * 0.92, now);
        p.pan.linearRampToValueAtTime(dir * 0.92, now + 0.3);
        g.connect(p);
        routeToOutput(p, 0.92, 0.34, 0.12, 0);
      } else {
        routeToOutput(g, 0.92, 0.34, 0.12, 0);
      }
      src.start(now);
      src.stop(now + 0.42);

      // 2. Crisp wingtip edge slice (white-noise high Doppler sweep)
      if (whiteNoiseBuf) {
        const edge = ctx.createBufferSource();
        edge.buffer = whiteNoiseBuf;
        const ef = ctx.createBiquadFilter();
        ef.type = 'bandpass';
        ef.frequency.setValueAtTime(4200, now);
        ef.frequency.exponentialRampToValueAtTime(950, now + 0.24);
        ef.Q.setValueAtTime(1.6, now);

        const eg = ctx.createGain();
        eg.gain.setValueAtTime(MIN_GAIN, now);
        eg.gain.linearRampToValueAtTime(0.13, now + 0.025);
        eg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.26);

        const ep = makePanner(ctx, -dir * 0.88);
        edge.connect(ef);
        ef.connect(eg);
        if (ep) {
          ep.pan.setValueAtTime(-dir * 0.88, now);
          ep.pan.linearRampToValueAtTime(dir * 0.88, now + 0.23);
          eg.connect(ep);
          routeToOutput(ep, 0.8, 0.26, 0.08, 0);
        } else {
          routeToOutput(eg, 0.8, 0.26, 0.08, 0);
        }
        edge.start(now);
        edge.stop(now + 0.29);
      }

      // 3. Physical air-displacement close-pass thump
      const thump = ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(165, now);
      thump.frequency.exponentialRampToValueAtTime(58, now + 0.1);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(MIN_GAIN, now);
      tg.gain.linearRampToValueAtTime(0.14, now + 0.014);
      tg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.12);
      thump.connect(tg);
      routeToOutput(tg, 0.85, 0.16, 0, dir * 0.22);
      thump.start(now);
      thump.stop(now + 0.14);

      // 4. Taut metallic ping (crisp fast transient + harmonic ring in active biome key)
      const metalBus = ctx.createGain();
      metalBus.gain.setValueAtTime(MIN_GAIN, now + 0.02);
      metalBus.gain.linearRampToValueAtTime(0.085, now + 0.024);
      metalBus.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.24);

      const m1 = ctx.createOscillator();
      m1.type = 'sine';
      m1.frequency.setValueAtTime(safeFreq(pingA * 1.5, 1568), now + 0.02);
      const m2 = ctx.createOscillator();
      m2.type = 'sine';
      m2.frequency.setValueAtTime(safeFreq(pingA * 2.756, 2880), now + 0.02);
      const m2g = ctx.createGain();
      m2g.gain.setValueAtTime(0.45, now + 0.02);
      m2g.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.1);

      m1.connect(metalBus);
      m2.connect(m2g);
      m2g.connect(metalBus);
      routeToOutput(metalBus, 0.78, 0.42, 0.18, dir * 0.35);
      m1.start(now + 0.02);
      m2.start(now + 0.02);
      m1.stop(now + 0.27);
      m2.stop(now + 0.13);

      // 5. Biome-matched lush glass bell confirmation shimmer
      scheduleGlassBell(ctx, pingA, now + 0.028, 0.125, 0.88, dir * 0.35, 0.65, 0.45);
      scheduleGlassBell(ctx, pingB, now + 0.058, 0.075, 0.74, -dir * 0.28, 0.72, 0.42);
    } catch {
      // Ignore
    }
  }

  function playRoll(): void {
    if (!readyToPlay() || !ctx || !pinkNoiseBuf) return;
    try {
      const now = ctx.currentTime;
      const dir = panToggle;
      panToggle *= -1;

      // Sculpted panning wind-whip whoosh
      const src = ctx.createBufferSource();
      src.buffer = pinkNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(320, now);
      bp.frequency.exponentialRampToValueAtTime(1480, now + 0.14);
      bp.frequency.exponentialRampToValueAtTime(360, now + 0.42);
      bp.Q.value = 1.65;

      const g = ctx.createGain();
      g.gain.setValueAtTime(MIN_GAIN, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.1);
      g.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.44);

      const p = makePanner(ctx, -dir * 0.85);
      src.connect(bp);
      bp.connect(g);
      if (p) {
        p.pan.setValueAtTime(-dir * 0.85, now);
        p.pan.linearRampToValueAtTime(dir * 0.85, now + 0.36);
        g.connect(p);
        routeToOutput(p, 0.85, 0.35, 0, 0);
      } else {
        routeToOutput(g, 0.85, 0.35, 0, 0);
      }
      src.start(now);
      src.stop(now + 0.48);

      // Tactile wooden airframe snap
      const thump = ctx.createOscillator();
      thump.type = 'triangle';
      thump.frequency.setValueAtTime(195, now);
      thump.frequency.exponentialRampToValueAtTime(84, now + 0.085);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(0.18, now);
      tg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.11);
      thump.connect(tg);
      routeToOutput(tg, 0.8, 0.18, 0, 0);
      thump.start(now);
      thump.stop(now + 0.13);

      if (whiteNoiseBuf) {
        const snap = ctx.createBufferSource();
        snap.buffer = whiteNoiseBuf;
        const sf = ctx.createBiquadFilter();
        sf.type = 'bandpass';
        sf.frequency.setValueAtTime(760, now);
        sf.Q.value = 2.1;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(0.12, now);
        sg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.036);
        snap.connect(sf);
        sf.connect(sg);
        routeToOutput(sg, 0.8, 0.15, 0, 0);
        snap.start(now);
        snap.stop(now + 0.05);
      }
    } catch {
      // Ignore
    }
  }

  function playBoostStart(): void {
    if (!readyToPlay() || !ctx || !pinkNoiseBuf) return;
    try {
      const now = ctx.currentTime;
      const boostRoot = getHarmony(currentBiome).boostRoot;

      // Punchy warm sub-whoosh
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(118, now);
      sub.frequency.exponentialRampToValueAtTime(52, now + 0.22);
      sub.frequency.exponentialRampToValueAtTime(64, now + 0.48);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(MIN_GAIN, now);
      subGain.gain.linearRampToValueAtTime(0.28, now + 0.03);
      subGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.52);
      sub.connect(subGain);
      routeToOutput(subGain, 0.9, 0.18, 0, 0);
      sub.start(now);
      sub.stop(now + 0.55);

      // Bright ascending air hiss
      const air = ctx.createBufferSource();
      air.buffer = pinkNoiseBuf;
      const af = ctx.createBiquadFilter();
      af.type = 'bandpass';
      af.frequency.setValueAtTime(380, now);
      af.frequency.exponentialRampToValueAtTime(2750, now + 0.34);
      af.Q.value = 1.05;
      const ag = ctx.createGain();
      ag.gain.setValueAtTime(MIN_GAIN, now);
      ag.gain.linearRampToValueAtTime(0.24, now + 0.06);
      ag.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.56);
      air.connect(af);
      af.connect(ag);
      routeToOutput(ag, 0.85, 0.42, 0.1, 0);
      air.start(now);
      air.stop(now + 0.6);

      // Subtle rising turbine shimmer octave matched to active biome root
      const wh = ctx.createOscillator();
      wh.type = 'triangle';
      wh.frequency.setValueAtTime(safeFreq(boostRoot, 174.61), now);
      wh.frequency.exponentialRampToValueAtTime(safeFreq(boostRoot * 2, 349.23), now + 0.28);
      const wlp = ctx.createBiquadFilter();
      wlp.type = 'lowpass';
      wlp.frequency.value = 900;
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(MIN_GAIN, now);
      wg.gain.linearRampToValueAtTime(0.065, now + 0.05);
      wg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.38);
      wh.connect(wlp);
      wlp.connect(wg);
      routeToOutput(wg, 0.65, 0.4, 0, 0);
      wh.start(now);
      wh.stop(now + 0.42);
    } catch {
      // Ignore
    }
  }

  function playThermalEnter(): void {
    if (!readyToPlay() || !ctx || !pinkNoiseBuf) return;
    try {
      const now = ctx.currentTime;
      const notes = getHarmony(currentBiome).gliss;

      // Lush ascending harp glissando
      for (let i = 0; i < notes.length; i += 1) {
        const pan = -0.42 + (i / (notes.length - 1)) * 0.84;
        scheduleHarpPluck(
          ctx,
          notes[i],
          now + i * 0.055,
          0.115 + i * 0.006,
          1.25,
          pan,
          0.62,
          0.38,
        );
      }

      // Shimmering updraft breeze swell
      const breeze = ctx.createBufferSource();
      breeze.buffer = pinkNoiseBuf;
      const bf = ctx.createBiquadFilter();
      bf.type = 'bandpass';
      bf.frequency.setValueAtTime(520, now);
      bf.frequency.exponentialRampToValueAtTime(1650, now + 0.65);
      bf.Q.value = 1.8;
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(0.0001, now);
      bg.gain.linearRampToValueAtTime(0.2, now + 0.25);
      bg.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
      breeze.connect(bf);
      bf.connect(bg);
      routeToOutput(bg, 0.4, 0.72, 0.15, 0);
      breeze.start(now);
      breeze.stop(now + 1.1);
    } catch {
      // Ignore
    }
  }

  function playMineSmash(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;

      // Crisp sub pop
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(138, now);
      sub.frequency.exponentialRampToValueAtTime(42, now + 0.24);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.32, now);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
      sub.connect(sg);
      routeToOutput(sg, 0.9, 0.25, 0, 0);
      sub.start(now);
      sub.stop(now + 0.32);

      // Resonant brass gong-crackle partials
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(2800, now);
      lp.frequency.exponentialRampToValueAtTime(460, now + 1.25);
      lp.Q.value = 1.1;
      const gongBus = ctx.createGain();
      gongBus.gain.setValueAtTime(0.0001, now);
      gongBus.gain.linearRampToValueAtTime(0.22, now + 0.012);
      gongBus.gain.exponentialRampToValueAtTime(0.0001, now + 1.38);
      lp.connect(gongBus);
      routeToOutput(gongBus, 0.75, 0.72, 0.22, 0);

      const partials = [146.83, 219.4, 309.5, 456.2, 612.8];
      const weights = [0.42, 0.28, 0.22, 0.16, 0.11];
      for (let i = 0; i < partials.length; i += 1) {
        const osc = ctx.createOscillator();
        osc.type = i % 2 === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(partials[i], now);
        osc.detune.setValueAtTime((i - 2) * 7, now);
        const pg = ctx.createGain();
        pg.gain.value = weights[i];
        osc.connect(pg);
        pg.connect(lp);
        osc.start(now);
        osc.stop(now + 1.45);
      }

      // Crisp crackle transient
      if (whiteNoiseBuf) {
        const cr = ctx.createBufferSource();
        cr.buffer = whiteNoiseBuf;
        const cf = ctx.createBiquadFilter();
        cf.type = 'bandpass';
        cf.frequency.setValueAtTime(1600, now);
        cf.frequency.exponentialRampToValueAtTime(480, now + 0.16);
        cf.Q.value = 0.9;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(0.22, now);
        cg.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        cr.connect(cf);
        cf.connect(cg);
        routeToOutput(cg, 0.85, 0.3, 0, 0);
        cr.start(now);
        cr.stop(now + 0.21);
      }
    } catch {
      // Ignore
    }
  }

  function playSectorUp(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      const chord = getHarmony(currentBiome).fanfare;

      // Warm cinematic sunrise brassy fifth / ninth swell
      const brassFilter = ctx.createBiquadFilter();
      brassFilter.type = 'lowpass';
      brassFilter.frequency.setValueAtTime(340, now);
      brassFilter.frequency.exponentialRampToValueAtTime(1850, now + 0.42);
      brassFilter.frequency.exponentialRampToValueAtTime(880, now + 2.35);
      brassFilter.Q.value = 0.7;

      const brassEnv = ctx.createGain();
      brassEnv.gain.setValueAtTime(MIN_GAIN, now);
      brassEnv.gain.linearRampToValueAtTime(0.2, now + 0.22);
      brassEnv.gain.setValueAtTime(0.18, now + 0.85);
      brassEnv.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 2.45);
      brassFilter.connect(brassEnv);
      routeToOutput(brassEnv, 0.65, 0.78, 0.24, 0);

      for (let i = 0; i < chord.length; i += 1) {
        const entry = now + Math.min(i * 0.065, 0.28);
        const osc = ctx.createOscillator();
        // Rich horn texture on lower/mid voices, silky triangle on top extensions
        osc.type = i < 3 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(safeFreq(chord[i], 220), entry);
        osc.detune.value = (i - 2.5) * 3.8;
        const vg = ctx.createGain();
        vg.gain.value = i === 0 ? 0.28 : 0.16;
        osc.connect(vg);
        vg.connect(brassFilter);
        osc.start(entry);
        osc.stop(now + 2.55);
      }

      // Companion bell shimmer crowning the horizon
      scheduleGlassBell(ctx, chord[4], now + 0.22, 0.1, 1.9, -0.35, 0.82, 0.45);
      scheduleGlassBell(ctx, chord[5], now + 0.3, 0.09, 2.05, 0.35, 0.85, 0.5);
    } catch {
      // Ignore
    }
  }

  function playCrash(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      crashDuck = 1.0;
      targetDiveCharge = 0;
      applyDiveChargeNodes(now, 0.03);

      // Warm sub-bass impact thump
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(108, now);
      sub.frequency.exponentialRampToValueAtTime(30, now + 0.58);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.46, now);
      sg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.68);
      sub.connect(sg);
      routeToOutput(sg, 0.95, 0.32, 0, 0);
      sub.start(now);
      sub.stop(now + 0.72);

      // Muffled wooden crunch bursts (brown + pink noise)
      if (brownNoiseBuf) {
        const thud = ctx.createBufferSource();
        thud.buffer = brownNoiseBuf;
        const tf = ctx.createBiquadFilter();
        tf.type = 'lowpass';
        tf.frequency.setValueAtTime(520, now);
        tf.frequency.exponentialRampToValueAtTime(95, now + 0.52);
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(0.44, now);
        tg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.58);
        thud.connect(tf);
        tf.connect(tg);
        routeToOutput(tg, 0.9, 0.36, 0, 0);
        thud.start(now);
        thud.stop(now + 0.64);
      }

      if (pinkNoiseBuf) {
        const crunchOffsets = [0, 0.055, 0.13];
        for (let i = 0; i < crunchOffsets.length; i += 1) {
          const t = now + crunchOffsets[i];
          const cn = ctx.createBufferSource();
          cn.buffer = pinkNoiseBuf;
          const cf = ctx.createBiquadFilter();
          cf.type = 'bandpass';
          cf.frequency.setValueAtTime(920 - i * 190, t);
          cf.frequency.exponentialRampToValueAtTime(160, t + 0.18);
          cf.Q.value = 1.4;
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(safeExpGain(0.28 - i * 0.06, 0.5), t);
          cg.gain.exponentialRampToValueAtTime(MIN_GAIN, t + 0.2);
          cn.connect(cf);
          cf.connect(cg);
          routeToOutput(cg, 0.8, 0.34, 0, (i - 1) * 0.3);
          cn.start(t);
          cn.stop(t + 0.24);
        }
      }
    } catch {
      // Ignore
    }
  }

  function playUiClick(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      // Subtle tactile wooden/brass knock
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(510, now);
      osc.frequency.exponentialRampToValueAtTime(265, now + 0.038);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.11, now);
      g.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.05);
      osc.connect(g);
      routeToOutput(g, 0.9, 0.14, 0, 0);
      osc.start(now);
      osc.stop(now + 0.06);

      if (whiteNoiseBuf) {
        const tick = ctx.createBufferSource();
        tick.buffer = whiteNoiseBuf;
        const tf = ctx.createBiquadFilter();
        tf.type = 'bandpass';
        tf.frequency.value = 1400;
        tf.Q.value = 2.6;
        const tg = ctx.createGain();
        tg.gain.setValueAtTime(0.05, now);
        tg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.018);
        tick.connect(tf);
        tf.connect(tg);
        routeToOutput(tg, 0.8, 0.08, 0, 0);
        tick.start(now);
        tick.stop(now + 0.025);
      }
    } catch {
      // Ignore
    }
  }

  function playStart(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      crashDuck = 0;
      targetDiveCharge = 0;
      flightPaused = false;
      lastMineWarningTime = -10;
      lastCannonTime = -10;
      lastEnemyHitTime = -10;
      lastEnemyChargeTime = -10;
      lastWaveAlertTime = -10;
      applyDiveChargeNodes(now, 0.03);
      const chord = getHarmony(currentBiome).fanfare;

      // Uplifting takeoff chord (harp bloom + soft warm bell crest)
      for (let i = 0; i < 5; i += 1) {
        const pan = -0.36 + i * 0.18;
        scheduleHarpPluck(ctx, chord[i], now + i * 0.048, 0.15, 1.35, pan, 0.62, 0.3);
      }
      scheduleGlassBell(ctx, chord[4], now + 0.19, 0.11, 1.65, -0.22, 0.72, 0.42);
      scheduleGlassBell(ctx, chord[5], now + 0.25, 0.1, 1.85, 0.24, 0.78, 0.48);

      // Gentle breeze push for liftoff sensation
      if (pinkNoiseBuf) {
        const whoosh = ctx.createBufferSource();
        whoosh.buffer = pinkNoiseBuf;
        const wf = ctx.createBiquadFilter();
        wf.type = 'bandpass';
        wf.frequency.setValueAtTime(310, now);
        wf.frequency.exponentialRampToValueAtTime(1450, now + 0.48);
        wf.Q.value = 1.05;
        const wg = ctx.createGain();
        wg.gain.setValueAtTime(MIN_GAIN, now);
        wg.gain.linearRampToValueAtTime(0.18, now + 0.14);
        wg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.68);
        whoosh.connect(wf);
        wf.connect(wg);
        routeToOutput(wg, 0.65, 0.45, 0, 0);
        whoosh.start(now);
        whoosh.stop(now + 0.74);
      }
    } catch {
      // Ignore
    }
  }

  /** Euphoric Hyperflow activation: warm sub-bass swell + shimmering brass/bell chord stab */
  function playSunSurge(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      const harmony = getHarmony(currentBiome);
      const chord = harmony.fanfare;
      const high = harmony.pentatonicHigh;

      // 1. Warm euphoric sub-bass swell anchored to biome root
      const subFreq = safeFreq(Math.max(55, chord[0] * 0.5), 73.42);
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(subFreq * 0.96, now);
      sub.frequency.exponentialRampToValueAtTime(subFreq, now + 0.14);
      sub.frequency.exponentialRampToValueAtTime(subFreq * 0.98, now + 1.45);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(MIN_GAIN, now);
      subGain.gain.linearRampToValueAtTime(0.34, now + 0.09);
      subGain.gain.setValueAtTime(0.28, now + 0.34);
      subGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 1.5);
      sub.connect(subGain);
      routeToOutput(subGain, 0.92, 0.28, 0, 0);
      sub.start(now);
      sub.stop(now + 1.55);

      // 2. Shimmering golden brass chord stab
      const stabFilter = ctx.createBiquadFilter();
      stabFilter.type = 'lowpass';
      stabFilter.frequency.setValueAtTime(480, now);
      stabFilter.frequency.exponentialRampToValueAtTime(2850, now + 0.09);
      stabFilter.frequency.exponentialRampToValueAtTime(980, now + 1.65);
      stabFilter.Q.value = 0.85;

      const stabEnv = ctx.createGain();
      stabEnv.gain.setValueAtTime(MIN_GAIN, now);
      stabEnv.gain.linearRampToValueAtTime(0.24, now + 0.045);
      stabEnv.gain.setValueAtTime(0.19, now + 0.28);
      stabEnv.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 1.75);
      stabFilter.connect(stabEnv);
      routeToOutput(stabEnv, 0.72, 0.78, 0.28, 0);

      for (let i = 0; i < chord.length; i += 1) {
        const entry = now + i * 0.018;
        const osc = ctx.createOscillator();
        osc.type = i < 3 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(safeFreq(chord[i], 220), entry);
        osc.detune.value = (i - 2.5) * 4.5;
        const vg = ctx.createGain();
        vg.gain.value = i === 0 ? 0.26 : 0.16;
        osc.connect(vg);
        vg.connect(stabFilter);
        osc.start(entry);
        osc.stop(now + 1.85);
      }

      // 3. Radiant bell halo crest in the active biome key
      scheduleGlassBell(ctx, high[3], now + 0.03, 0.11, 1.55, -0.45, 0.82, 0.48);
      scheduleGlassBell(ctx, high[6], now + 0.06, 0.1, 1.85, 0.45, 0.88, 0.56);
      scheduleGlassBell(ctx, high[7], now + 0.11, 0.08, 2.0, 0, 0.9, 0.6);

      // 4. Sunburst air-rush ignition sweep
      if (pinkNoiseBuf) {
        const surgeAir = ctx.createBufferSource();
        surgeAir.buffer = pinkNoiseBuf;
        const sf = ctx.createBiquadFilter();
        sf.type = 'bandpass';
        sf.frequency.setValueAtTime(420, now);
        sf.frequency.exponentialRampToValueAtTime(3200, now + 0.22);
        sf.frequency.exponentialRampToValueAtTime(1400, now + 0.85);
        sf.Q.value = 1.15;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(MIN_GAIN, now);
        sg.gain.linearRampToValueAtTime(0.22, now + 0.07);
        sg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.9);
        surgeAir.connect(sf);
        sf.connect(sg);
        routeToOutput(sg, 0.72, 0.58, 0.18, 0);
        surgeAir.start(now);
        surgeAir.stop(now + 0.96);
      }
    } catch {
      // Ignore
    }
  }

  /** Split delta cue: ascending crystal double-chime when ahead of par, gentle low woodwind tap when behind */
  function playSplitDelta(ahead: boolean): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      const harmony = getHarmony(currentBiome);
      const scale = harmony.scale;

      if (ahead) {
        // Triumphant ascending crystal double-chime (octave tonic -> high 5th)
        const note1 = scale[7];
        const note2 = scale[11];
        scheduleMarimba(ctx, note1, now, 0.13, 0.42, -0.22, 0.35, 0.22);
        scheduleGlassBell(ctx, note1, now + 0.005, 0.13, 0.95, -0.22, 0.65, 0.38);
        scheduleGlassBell(ctx, note2, now + 0.095, 0.16, 1.35, 0.24, 0.78, 0.48);
        scheduleGlassBell(ctx, safeFreq(note1 * 2, note2), now + 0.12, 0.055, 1.45, 0.08, 0.85, 0.52);
      } else {
        // Subtle low woodwind double-tap (soft hollow descending major 2nd)
        const notes: readonly [number, number] = [
          safeFreq(scale[1] * 0.5, 196),
          safeFreq(scale[0] * 0.5, 174.61),
        ];
        for (let i = 0; i < 2; i += 1) {
          const t = now + i * 0.075;
          const dur = i === 0 ? 0.14 : 0.2;
          const lp = ctx.createBiquadFilter();
          lp.type = 'lowpass';
          lp.frequency.setValueAtTime(680, t);
          lp.frequency.exponentialRampToValueAtTime(340, t + dur);
          lp.Q.value = 0.8;

          const env = ctx.createGain();
          env.gain.setValueAtTime(MIN_GAIN, t);
          env.gain.linearRampToValueAtTime(i === 0 ? 0.1 : 0.115, t + 0.014);
          env.gain.exponentialRampToValueAtTime(MIN_GAIN, t + dur);

          const body = ctx.createOscillator();
          body.type = 'triangle';
          body.frequency.setValueAtTime(notes[i], t);

          const hollow = ctx.createOscillator();
          hollow.type = 'sine';
          hollow.frequency.setValueAtTime(notes[i], t);

          body.connect(lp);
          hollow.connect(lp);
          lp.connect(env);
          routeToOutput(env, 0.8, 0.34, 0, i === 0 ? -0.1 : 0.1);
          body.start(t);
          hollow.start(t);
          body.stop(t + dur + 0.03);
          hollow.stop(t + dur + 0.03);

          if (pinkNoiseBuf) {
            const breath = ctx.createBufferSource();
            breath.buffer = pinkNoiseBuf;
            const bf = ctx.createBiquadFilter();
            bf.type = 'bandpass';
            bf.frequency.setValueAtTime(safeFreq(notes[i] * 2.5, 480), t);
            bf.Q.value = 3.2;
            const bg = ctx.createGain();
            bg.gain.setValueAtTime(MIN_GAIN, t);
            bg.gain.linearRampToValueAtTime(0.04, t + 0.01);
            bg.gain.exponentialRampToValueAtTime(MIN_GAIN, t + 0.065);
            breath.connect(bf);
            bf.connect(bg);
            routeToOutput(bg, 0.7, 0.25, 0, 0);
            breath.start(t);
            breath.stop(t + 0.08);
          }
        }
      }
    } catch {
      // Ignore
    }
  }

  /** Smooth rising harmonic air-turbine tension whine while diving toward Slingshot release */
  function setDiveCharge(charge: number): void {
    const safe = Number.isFinite(charge) ? clamp(charge, 0, 1) : 0;
    targetDiveCharge = safe <= 0.02 ? 0 : safe;
    if (!ctx || !initialized || disposed || ctx.state !== 'running') return;
    try {
      applyDiveChargeNodes(ctx.currentTime, targetDiveCharge === 0 ? 0.05 : 0.04);
    } catch {
      // Ignore
    }
  }

  /** Subtle brass sonar/reed proximity ping with cooldown for mine tension */
  function playMineWarning(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      // Enforce cooldown so continuous proximity builds rhythmic tension without buzzing
      if (now >= lastMineWarningTime && now - lastMineWarningTime < 0.48) {
        return;
      }
      lastMineWarningTime = now;

      // Lydian #4 scale degree is diatonic to the active biome yet subtly tense over the pad
      const freq = safeFreq(getHarmony(currentBiome).scale[3], 493.88);
      const pan = panToggle * 0.26;
      panToggle *= -1;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(safeFreq(freq * 2.4, 1200), now);
      filter.frequency.exponentialRampToValueAtTime(safeFreq(freq * 1.15, 580), now + 0.26);
      filter.Q.value = 1.6;

      const env = ctx.createGain();
      env.gain.setValueAtTime(MIN_GAIN, now);
      env.gain.linearRampToValueAtTime(0.095, now + 0.016);
      env.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.28);

      // Soft brass/reed body with gentle lip-in pitch rise
      const reed = ctx.createOscillator();
      reed.type = 'triangle';
      reed.frequency.setValueAtTime(safeFreq(freq * 0.992, freq), now);
      reed.frequency.exponentialRampToValueAtTime(freq, now + 0.025);

      const ping = ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(safeFreq(freq * 2, freq * 2), now);
      const pingGain = ctx.createGain();
      pingGain.gain.setValueAtTime(0.42, now);
      pingGain.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.14);

      reed.connect(filter);
      ping.connect(pingGain);
      pingGain.connect(filter);
      filter.connect(env);
      routeToOutput(env, 0.72, 0.55, 0.12, pan);

      reed.start(now);
      ping.start(now);
      reed.stop(now + 0.31);
      ping.stop(now + 0.17);
    } catch {
      // Ignore
    }
  }

  /** Punchy twin brass autocannon shot tuned for comfortable rapid-fire */
  function playCannon(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      if (now >= lastCannonTime && now - lastCannonTime < 0.028) {
        return;
      }
      lastCannonTime = now;

      const pan = panToggle * 0.14;
      panToggle *= -1;
      const jitter = 0.93 + Math.random() * 0.14;

      // 1. Tight low-mid mechanical thump
      const thump = ctx.createOscillator();
      thump.type = 'sine';
      thump.frequency.setValueAtTime(safeFreq(188 * jitter, 188), now);
      thump.frequency.exponentialRampToValueAtTime(safeFreq(62 * jitter, 62), now + 0.068);
      const tg = ctx.createGain();
      tg.gain.setValueAtTime(MIN_GAIN, now);
      tg.gain.linearRampToValueAtTime(safeExpGain(0.145, 0.22), now + 0.003);
      tg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.082);
      thump.connect(tg);
      routeToOutput(tg, 0.92, 0.08, 0, pan);
      thump.start(now);
      thump.stop(now + 0.095);

      // 2. Warm brass breech/bolt mechanical snap
      const bolt = ctx.createOscillator();
      bolt.type = 'triangle';
      bolt.frequency.setValueAtTime(safeFreq(410 * jitter, 410), now);
      bolt.frequency.exponentialRampToValueAtTime(safeFreq(185 * jitter, 185), now + 0.026);
      const boltLp = ctx.createBiquadFilter();
      boltLp.type = 'lowpass';
      boltLp.frequency.setValueAtTime(safeFreq(980 * jitter, 980), now);
      boltLp.Q.value = 0.8;
      const bg = ctx.createGain();
      bg.gain.setValueAtTime(MIN_GAIN, now);
      bg.gain.linearRampToValueAtTime(safeExpGain(0.052, 0.12), now + 0.002);
      bg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.032);
      bolt.connect(boltLp);
      boltLp.connect(bg);
      routeToOutput(bg, 0.85, 0.06, 0, pan);
      bolt.start(now);
      bolt.stop(now + 0.042);

      // 3. Crisp short bandpass muzzle crack
      if (whiteNoiseBuf) {
        const crack = ctx.createBufferSource();
        crack.buffer = whiteNoiseBuf;
        const cf = ctx.createBiquadFilter();
        cf.type = 'bandpass';
        cf.frequency.setValueAtTime(safeFreq(1680 * jitter, 1680), now);
        cf.frequency.exponentialRampToValueAtTime(safeFreq(680 * jitter, 680), now + 0.042);
        cf.Q.value = 1.15;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(MIN_GAIN, now);
        cg.gain.linearRampToValueAtTime(safeExpGain(0.095, 0.18), now + 0.002);
        cg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.048);
        crack.connect(cf);
        cf.connect(cg);
        routeToOutput(cg, 0.86, 0.13, 0, pan);
        crack.start(now);
        crack.stop(now + 0.058);
      }

      // 4. Ultra-faint warm brass casing ping
      const pingTime = now + 0.03 + Math.random() * 0.016;
      const pingFreq = safeFreq(2420 * (0.94 + Math.random() * 0.12), 2420);
      const pingEnv = ctx.createGain();
      pingEnv.gain.setValueAtTime(MIN_GAIN, pingTime);
      pingEnv.gain.linearRampToValueAtTime(safeExpGain(0.013, 0.03), pingTime + 0.002);
      pingEnv.gain.exponentialRampToValueAtTime(MIN_GAIN, pingTime + 0.072);

      const p1 = ctx.createOscillator();
      p1.type = 'sine';
      p1.frequency.setValueAtTime(pingFreq, pingTime);
      const p2 = ctx.createOscillator();
      p2.type = 'sine';
      p2.frequency.setValueAtTime(safeFreq(pingFreq * 1.618, 3915), pingTime);
      const p2g = ctx.createGain();
      p2g.gain.setValueAtTime(0.38, pingTime);
      p2g.gain.exponentialRampToValueAtTime(MIN_GAIN, pingTime + 0.034);

      p1.connect(pingEnv);
      p2.connect(p2g);
      p2g.connect(pingEnv);
      routeToOutput(pingEnv, 0.72, 0.26, 0, clamp(pan * 2.1, -0.5, 0.5));
      p1.start(pingTime);
      p2.start(pingTime);
      p1.stop(pingTime + 0.085);
      p2.stop(pingTime + 0.045);
    } catch {
      // Ignore
    }
  }

  /** Snappy riveted-brass armor crunch and ricochet ping (~0.11s) */
  function playEnemyHit(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      if (now >= lastEnemyHitTime && now - lastEnemyHitTime < 0.028) {
        return;
      }
      lastEnemyHitTime = now;

      const pan = panToggle * 0.2;
      panToggle *= -1;
      const jitter = 0.94 + Math.random() * 0.12;

      // 1. Riveted-brass crunch transient
      if (whiteNoiseBuf) {
        const crunch = ctx.createBufferSource();
        crunch.buffer = whiteNoiseBuf;
        const cf = ctx.createBiquadFilter();
        cf.type = 'bandpass';
        cf.frequency.setValueAtTime(safeFreq(1720 * jitter, 1720), now);
        cf.frequency.exponentialRampToValueAtTime(safeFreq(640 * jitter, 640), now + 0.056);
        cf.Q.value = 1.9;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(MIN_GAIN, now);
        cg.gain.linearRampToValueAtTime(safeExpGain(0.145, 0.24), now + 0.002);
        cg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.062);
        crunch.connect(cf);
        cf.connect(cg);
        routeToOutput(cg, 0.88, 0.18, 0, pan);
        crunch.start(now);
        crunch.stop(now + 0.072);
      }

      // 2. Armor plate impact thud
      const plate = ctx.createOscillator();
      plate.type = 'triangle';
      plate.frequency.setValueAtTime(safeFreq(320 * jitter, 320), now);
      plate.frequency.exponentialRampToValueAtTime(safeFreq(118 * jitter, 118), now + 0.058);
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(MIN_GAIN, now);
      pg.gain.linearRampToValueAtTime(safeExpGain(0.11, 0.2), now + 0.002);
      pg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.068);
      plate.connect(pg);
      routeToOutput(pg, 0.86, 0.14, 0, pan);
      plate.start(now);
      plate.stop(now + 0.078);

      // 3. Snappy metallic ricochet ping (~0.11s total)
      const ricEnv = ctx.createGain();
      ricEnv.gain.setValueAtTime(MIN_GAIN, now);
      ricEnv.gain.linearRampToValueAtTime(safeExpGain(0.075, 0.16), now + 0.002);
      ricEnv.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.108);

      const ricBase = safeFreq(1380 * jitter, 1380);
      const r1 = ctx.createOscillator();
      r1.type = 'sine';
      r1.frequency.setValueAtTime(ricBase, now);
      r1.frequency.exponentialRampToValueAtTime(safeFreq(ricBase * 1.28, 1766), now + 0.018);
      r1.frequency.exponentialRampToValueAtTime(safeFreq(ricBase * 0.84, 1159), now + 0.102);

      const r2 = ctx.createOscillator();
      r2.type = 'sine';
      r2.frequency.setValueAtTime(safeFreq(ricBase * 2.32, 3200), now);
      const r2g = ctx.createGain();
      r2g.gain.setValueAtTime(0.45, now);
      r2g.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.048);

      r1.connect(ricEnv);
      r2.connect(r2g);
      r2g.connect(ricEnv);
      routeToOutput(ricEnv, 0.78, 0.28, 0.06, -pan * 0.6);
      r1.start(now);
      r2.start(now);
      r1.stop(now + 0.12);
      r2.stop(now + 0.06);
    } catch {
      // Ignore
    }
  }

  /** Juicy mechanical explosion + sub-bass pop + ascending biome-key chime (plus booming brass triumph stab for leaders) */
  function playEnemyKill(isLeader = false): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      const leader = Boolean(isLeader);
      const harmony = getHarmony(currentBiome);
      const scale = harmony.scale;
      const chord = harmony.fanfare;
      const pan = panToggle * 0.18;
      panToggle *= -1;

      // 1. Punchy low sub-bass pop
      const subDur = leader ? 0.44 : 0.25;
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(safeFreq(leader ? 128 : 152, 140), now);
      sub.frequency.exponentialRampToValueAtTime(safeFreq(leader ? 28 : 38, 36), now + subDur * 0.88);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(MIN_GAIN, now);
      sg.gain.linearRampToValueAtTime(safeExpGain(leader ? 0.4 : 0.29, 0.5), now + 0.006);
      sg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + subDur);
      sub.connect(sg);
      routeToOutput(sg, 0.94, 0.26, 0, 0);
      sub.start(now);
      sub.stop(now + subDur + 0.04);

      // 2. Exploding mechanical crack + warm debris tail
      if (whiteNoiseBuf) {
        const crackDur = leader ? 0.22 : 0.14;
        const crack = ctx.createBufferSource();
        crack.buffer = whiteNoiseBuf;
        const cf = ctx.createBiquadFilter();
        cf.type = 'bandpass';
        cf.frequency.setValueAtTime(safeFreq(leader ? 2250 : 1980, 2000), now);
        cf.frequency.exponentialRampToValueAtTime(safeFreq(leader ? 310 : 380, 360), now + crackDur);
        cf.Q.value = 0.85;
        const cg = ctx.createGain();
        cg.gain.setValueAtTime(MIN_GAIN, now);
        cg.gain.linearRampToValueAtTime(safeExpGain(leader ? 0.26 : 0.2, 0.35), now + 0.004);
        cg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + crackDur);
        crack.connect(cf);
        cf.connect(cg);
        routeToOutput(cg, 0.88, 0.38, 0.08, pan);
        crack.start(now);
        crack.stop(now + crackDur + 0.04);
      }

      if (brownNoiseBuf) {
        const tailDur = leader ? 0.48 : 0.28;
        const debris = ctx.createBufferSource();
        debris.buffer = brownNoiseBuf;
        const df = ctx.createBiquadFilter();
        df.type = 'lowpass';
        df.frequency.setValueAtTime(safeFreq(leader ? 740 : 620, 640), now);
        df.frequency.exponentialRampToValueAtTime(safeFreq(115, 115), now + tailDur);
        df.Q.value = 0.7;
        const dg = ctx.createGain();
        dg.gain.setValueAtTime(MIN_GAIN, now);
        dg.gain.linearRampToValueAtTime(safeExpGain(leader ? 0.28 : 0.19, 0.4), now + 0.012);
        dg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + tailDur);
        debris.connect(df);
        df.connect(dg);
        routeToOutput(dg, 0.86, 0.42, 0, -pan * 0.5);
        debris.start(now);
        debris.stop(now + tailDur + 0.05);
      }

      // 3. Staggered riveted-brass shrapnel snaps
      const shardFreqs = leader ? [520, 790, 1160] : [590, 940];
      for (let i = 0; i < shardFreqs.length; i += 1) {
        const t = now + 0.016 + i * 0.032;
        const sh = ctx.createOscillator();
        sh.type = i % 2 === 0 ? 'triangle' : 'sine';
        sh.frequency.setValueAtTime(safeFreq(shardFreqs[i] * (0.94 + Math.random() * 0.12), 680), t);
        sh.frequency.exponentialRampToValueAtTime(safeFreq(shardFreqs[i] * 0.56, 360), t + 0.085);
        const shg = ctx.createGain();
        shg.gain.setValueAtTime(MIN_GAIN, t);
        shg.gain.linearRampToValueAtTime(safeExpGain(leader ? 0.09 : 0.068, 0.15), t + 0.003);
        shg.gain.exponentialRampToValueAtTime(MIN_GAIN, t + 0.092);
        sh.connect(shg);
        routeToOutput(shg, 0.78, 0.34, 0.08, (i % 2 === 0 ? -1 : 1) * 0.34);
        sh.start(t);
        sh.stop(t + 0.11);
      }

      // 4. Ascending biome-key chime
      scheduleMarimba(ctx, scale[4], now + 0.03, leader ? 0.17 : 0.14, 0.48, -0.2, 0.36, 0.18);
      scheduleGlassBell(ctx, scale[7], now + 0.09, leader ? 0.14 : 0.12, 0.92, 0.22, 0.62, 0.34);
      if (leader) {
        scheduleGlassBell(ctx, scale[11], now + 0.16, 0.12, 1.35, 0, 0.76, 0.46);
      }

      // 5. Big booming brass triumph stab for sky-pirate leaders
      if (leader) {
        const brassFilter = ctx.createBiquadFilter();
        brassFilter.type = 'lowpass';
        brassFilter.frequency.setValueAtTime(safeFreq(360, 360), now);
        brassFilter.frequency.exponentialRampToValueAtTime(safeFreq(2450, 2450), now + 0.065);
        brassFilter.frequency.exponentialRampToValueAtTime(safeFreq(820, 820), now + 1.25);
        brassFilter.Q.value = 0.85;

        const brassEnv = ctx.createGain();
        brassEnv.gain.setValueAtTime(MIN_GAIN, now);
        brassEnv.gain.linearRampToValueAtTime(safeExpGain(0.23, 0.32), now + 0.035);
        brassEnv.gain.setValueAtTime(safeExpGain(0.175, 0.28), now + 0.28);
        brassEnv.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 1.32);
        brassFilter.connect(brassEnv);
        routeToOutput(brassEnv, 0.72, 0.78, 0.22, 0);

        const voiceCount = Math.min(5, chord.length);
        for (let i = 0; i < voiceCount; i += 1) {
          const osc = ctx.createOscillator();
          osc.type = i < 3 ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(safeFreq(chord[i], 220), now);
          osc.detune.value = (i - 2) * 4.2;
          const vg = ctx.createGain();
          vg.gain.value = i === 0 ? 0.3 : 0.17;
          osc.connect(vg);
          vg.connect(brassFilter);
          osc.start(now);
          osc.stop(now + 1.38);
        }
      }
    } catch {
      // Ignore
    }
  }

  /** Subtle rising coral-reed tension telegraph cue (~0.28s, cooldown-gated) before an enemy fires */
  function playEnemyCharge(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      if (now >= lastEnemyChargeTime && now - lastEnemyChargeTime < 0.42) {
        return;
      }
      lastEnemyChargeTime = now;

      const scale = getHarmony(currentBiome).scale;
      const startFreq = safeFreq(clamp(scale[3] * 0.5, 190, 390), 246.94);
      const endFreq = safeFreq(startFreq * 1.24, 306);
      const pan = panToggle * 0.24;
      panToggle *= -1;

      const reedFilter = ctx.createBiquadFilter();
      reedFilter.type = 'lowpass';
      reedFilter.frequency.setValueAtTime(safeFreq(460, 460), now);
      reedFilter.frequency.exponentialRampToValueAtTime(safeFreq(1520, 1520), now + 0.24);
      reedFilter.Q.value = 2.1;

      const env = ctx.createGain();
      env.gain.setValueAtTime(MIN_GAIN, now);
      env.gain.linearRampToValueAtTime(safeExpGain(0.092, 0.16), now + 0.21);
      env.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.285);

      const body = ctx.createOscillator();
      body.type = 'triangle';
      body.frequency.setValueAtTime(startFreq, now);
      body.frequency.exponentialRampToValueAtTime(endFreq, now + 0.26);

      const edge = ctx.createOscillator();
      edge.type = 'sawtooth';
      edge.frequency.setValueAtTime(startFreq, now);
      edge.frequency.exponentialRampToValueAtTime(endFreq, now + 0.26);
      const edgeGain = ctx.createGain();
      edgeGain.gain.value = 0.26;

      body.connect(reedFilter);
      edge.connect(edgeGain);
      edgeGain.connect(reedFilter);
      reedFilter.connect(env);
      routeToOutput(env, 0.68, 0.46, 0.1, pan);

      body.start(now);
      edge.start(now);
      body.stop(now + 0.31);
      edge.stop(now + 0.31);

      if (pinkNoiseBuf) {
        const breath = ctx.createBufferSource();
        breath.buffer = pinkNoiseBuf;
        const bf = ctx.createBiquadFilter();
        bf.type = 'bandpass';
        bf.frequency.setValueAtTime(safeFreq(620, 620), now);
        bf.frequency.exponentialRampToValueAtTime(safeFreq(1880, 1880), now + 0.25);
        bf.Q.value = 2.8;
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(MIN_GAIN, now);
        bg.gain.linearRampToValueAtTime(safeExpGain(0.042, 0.1), now + 0.19);
        bg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.28);
        breath.connect(bf);
        bf.connect(bg);
        routeToOutput(bg, 0.62, 0.42, 0, pan);
        breath.start(now);
        breath.stop(now + 0.3);
      }
    } catch {
      // Ignore
    }
  }

  /** Bright crystalline metallic deflection ring when a barrel roll parries an incoming bolt */
  function playEnemyDeflect(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      const [pingA, pingB] = getHarmony(currentBiome).grazePing;
      const pan = panToggle * 0.3;
      panToggle *= -1;

      // 1. Crisp metallic parry snap
      if (whiteNoiseBuf) {
        const snap = ctx.createBufferSource();
        snap.buffer = whiteNoiseBuf;
        const sf = ctx.createBiquadFilter();
        sf.type = 'bandpass';
        sf.frequency.setValueAtTime(safeFreq(3600, 3600), now);
        sf.frequency.exponentialRampToValueAtTime(safeFreq(1050, 1050), now + 0.055);
        sf.Q.value = 1.4;
        const sg = ctx.createGain();
        sg.gain.setValueAtTime(MIN_GAIN, now);
        sg.gain.linearRampToValueAtTime(safeExpGain(0.145, 0.24), now + 0.002);
        sg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.062);
        snap.connect(sf);
        sf.connect(sg);
        routeToOutput(sg, 0.85, 0.32, 0.08, pan);
        snap.start(now);
        snap.stop(now + 0.075);
      }

      // 2. Redirected plasma bolt zip
      const zip = ctx.createOscillator();
      zip.type = 'sine';
      zip.frequency.setValueAtTime(safeFreq(980, 980), now);
      zip.frequency.exponentialRampToValueAtTime(safeFreq(2480, 2480), now + 0.072);
      const zg = ctx.createGain();
      zg.gain.setValueAtTime(MIN_GAIN, now);
      zg.gain.linearRampToValueAtTime(safeExpGain(0.055, 0.12), now + 0.005);
      zg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.082);
      zip.connect(zg);
      routeToOutput(zg, 0.72, 0.38, 0.18, -pan);
      zip.start(now);
      zip.stop(now + 0.095);

      // 3. Crystalline metallic ring partials anchored to active biome
      const ringEnv = ctx.createGain();
      ringEnv.gain.setValueAtTime(MIN_GAIN, now);
      ringEnv.gain.linearRampToValueAtTime(safeExpGain(0.09, 0.18), now + 0.003);
      ringEnv.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.28);

      const m1 = ctx.createOscillator();
      m1.type = 'sine';
      m1.frequency.setValueAtTime(safeFreq(pingA * 1.5, 1568), now);
      const m2 = ctx.createOscillator();
      m2.type = 'sine';
      m2.frequency.setValueAtTime(safeFreq(pingA * 2.0, 2093), now);
      const m2g = ctx.createGain();
      m2g.gain.value = 0.52;
      const m3 = ctx.createOscillator();
      m3.type = 'sine';
      m3.frequency.setValueAtTime(safeFreq(pingA * 2.756, 2880), now);
      const m3g = ctx.createGain();
      m3g.gain.setValueAtTime(0.4, now);
      m3g.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.11);

      m1.connect(ringEnv);
      m2.connect(m2g);
      m2g.connect(ringEnv);
      m3.connect(m3g);
      m3g.connect(ringEnv);
      routeToOutput(ringEnv, 0.76, 0.55, 0.24, pan * 0.8);
      m1.start(now);
      m2.start(now);
      m3.start(now);
      m1.stop(now + 0.31);
      m2.stop(now + 0.31);
      m3.stop(now + 0.13);

      // 4. Biome-key glass bell shimmer crowning the parry
      scheduleGlassBell(ctx, safeFreq(pingA * 2, pingA), now + 0.006, 0.065, 0.64, pan * 0.4, 0.6, 0.36);
      scheduleGlassBell(ctx, pingB, now + 0.025, 0.11, 0.92, -pan * 0.5, 0.68, 0.42);
    } catch {
      // Ignore
    }
  }

  /** Visceral metallic Aegis shield crack and brief sub-bass drop on shield pip break */
  function playHullHit(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      crashDuck = Math.max(crashDuck, 0.38);
      const rootHz = getHarmony(currentBiome).rootHz;

      // 1. Brief visceral sub-bass drop
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(safeFreq(134, 134), now);
      sub.frequency.exponentialRampToValueAtTime(safeFreq(35, 35), now + 0.26);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(MIN_GAIN, now);
      sg.gain.linearRampToValueAtTime(safeExpGain(0.38, 0.5), now + 0.006);
      sg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.29);
      sub.connect(sg);
      routeToOutput(sg, 0.95, 0.26, 0, 0);
      sub.start(now);
      sub.stop(now + 0.32);

      // 2. Metallic Aegis shield crack crunch + staggered shatter ticks
      if (whiteNoiseBuf) {
        const crackOffsets = [0, 0.026, 0.064];
        const crackFreqs = [2650, 3200, 1780];
        const crackGains = [0.24, 0.13, 0.095];
        const crackDurs = [0.18, 0.075, 0.11];
        for (let i = 0; i < crackOffsets.length; i += 1) {
          const t = now + crackOffsets[i];
          const cn = ctx.createBufferSource();
          cn.buffer = whiteNoiseBuf;
          const cf = ctx.createBiquadFilter();
          cf.type = 'bandpass';
          cf.frequency.setValueAtTime(safeFreq(crackFreqs[i], 2000), t);
          cf.frequency.exponentialRampToValueAtTime(safeFreq(520, 520), t + crackDurs[i]);
          cf.Q.value = i === 0 ? 1.7 : 2.3;
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(MIN_GAIN, t);
          cg.gain.linearRampToValueAtTime(safeExpGain(crackGains[i], 0.32), t + 0.003);
          cg.gain.exponentialRampToValueAtTime(MIN_GAIN, t + crackDurs[i]);
          cn.connect(cf);
          cf.connect(cg);
          routeToOutput(cg, 0.88, 0.36, 0.08, (i - 1) * 0.28);
          cn.start(t);
          cn.stop(t + crackDurs[i] + 0.03);
        }
      }

      // 3. Resonant metallic shield-crack partials
      const partials = [420, 688, 1134];
      const weights = [0.38, 0.26, 0.18];
      const metalBus = ctx.createGain();
      metalBus.gain.setValueAtTime(MIN_GAIN, now);
      metalBus.gain.linearRampToValueAtTime(safeExpGain(0.14, 0.24), now + 0.005);
      metalBus.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.3);
      routeToOutput(metalBus, 0.82, 0.44, 0.1, 0);

      for (let i = 0; i < partials.length; i += 1) {
        const osc = ctx.createOscillator();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(safeFreq(partials[i], 440), now);
        osc.frequency.exponentialRampToValueAtTime(safeFreq(partials[i] * 0.82, 360), now + 0.28);
        const pg = ctx.createGain();
        pg.gain.value = weights[i];
        osc.connect(pg);
        pg.connect(metalBus);
        osc.start(now);
        osc.stop(now + 0.33);
      }

      // 4. Brief descending Aegis power-down sweep
      const sweep = ctx.createOscillator();
      sweep.type = 'triangle';
      sweep.frequency.setValueAtTime(safeFreq(rootHz * 1.5, 520), now);
      sweep.frequency.exponentialRampToValueAtTime(safeFreq(rootHz * 0.62, 210), now + 0.25);
      const slp = ctx.createBiquadFilter();
      slp.type = 'lowpass';
      slp.frequency.setValueAtTime(safeFreq(1900, 1900), now);
      slp.frequency.exponentialRampToValueAtTime(safeFreq(340, 340), now + 0.26);
      slp.Q.value = 1.2;
      const swg = ctx.createGain();
      swg.gain.setValueAtTime(MIN_GAIN, now);
      swg.gain.linearRampToValueAtTime(safeExpGain(0.11, 0.2), now + 0.008);
      swg.gain.exponentialRampToValueAtTime(MIN_GAIN, now + 0.27);
      sweep.connect(slp);
      slp.connect(swg);
      routeToOutput(swg, 0.78, 0.4, 0.12, 0);
      sweep.start(now);
      sweep.stop(now + 0.3);
    } catch {
      // Ignore
    }
  }

  /** Distant brass horn doublet announcing an incoming sky-pirate wave (consonant with active biome harmony) */
  function playWaveAlert(): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      if (now >= lastWaveAlertTime && now - lastWaveAlertTime < 1.2) {
        return;
      }
      lastWaveAlertTime = now;

      const chord = getHarmony(currentBiome).fanfare;
      const hornCalls: readonly {
        start: number;
        sustainEnd: number;
        end: number;
        freqs: readonly number[];
        peak: number;
        pan: number;
      }[] = [
        // First call: warm low root horn
        {
          start: now,
          sustainEnd: now + 0.26,
          end: now + 0.4,
          freqs: [safeFreq(chord[0] * 0.5, 87.31), safeFreq(chord[0], 174.61)],
          peak: 0.145,
          pan: -0.22,
        },
        // Second call: heroic consonant open fifth
        {
          start: now + 0.38,
          sustainEnd: now + 0.92,
          end: now + 1.26,
          freqs: [safeFreq(chord[0], 174.61), safeFreq(chord[1], 261.63)],
          peak: 0.175,
          pan: 0.18,
        },
      ];

      for (let c = 0; c < hornCalls.length; c += 1) {
        const call = hornCalls[c];
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(safeFreq(260, 260), call.start);
        filter.frequency.exponentialRampToValueAtTime(safeFreq(c === 0 ? 790 : 920, 860), call.start + 0.1);
        filter.frequency.exponentialRampToValueAtTime(safeFreq(430, 430), call.end);
        filter.Q.value = 0.75;

        const env = ctx.createGain();
        env.gain.setValueAtTime(MIN_GAIN, call.start);
        env.gain.linearRampToValueAtTime(safeExpGain(call.peak, 0.26), call.start + 0.085);
        env.gain.setValueAtTime(safeExpGain(call.peak * 0.86, 0.24), call.sustainEnd);
        env.gain.exponentialRampToValueAtTime(MIN_GAIN, call.end);

        filter.connect(env);
        // Distant sky-canyon placement: restrained dry, generous reverb & gentle echo
        routeToOutput(env, 0.44, 0.84, 0.24, call.pan);

        for (let fi = 0; fi < call.freqs.length; fi += 1) {
          const f = call.freqs[fi];
          const weight = fi === 0 ? 0.32 : 0.48;
          const detunes = [-5.0, 4.6];
          for (let di = 0; di < detunes.length; di += 1) {
            const osc = ctx.createOscillator();
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(safeFreq(f * 0.994, f), call.start);
            osc.frequency.exponentialRampToValueAtTime(f, call.start + 0.045);
            osc.detune.value = detunes[di];
            const vg = ctx.createGain();
            vg.gain.value = weight * 0.55;
            osc.connect(vg);
            vg.connect(filter);
            osc.start(call.start);
            osc.stop(call.end + 0.05);
          }
          const warmTri = ctx.createOscillator();
          warmTri.type = 'triangle';
          warmTri.frequency.setValueAtTime(f, call.start);
          const wtg = ctx.createGain();
          wtg.gain.value = weight * 0.45;
          warmTri.connect(wtg);
          wtg.connect(filter);
          warmTri.start(call.start);
          warmTri.stop(call.end + 0.05);
        }

        if (pinkNoiseBuf) {
          const breath = ctx.createBufferSource();
          breath.buffer = pinkNoiseBuf;
          const bf = ctx.createBiquadFilter();
          bf.type = 'bandpass';
          bf.frequency.setValueAtTime(safeFreq(580, 580), call.start);
          bf.Q.value = 1.8;
          const bg = ctx.createGain();
          bg.gain.setValueAtTime(MIN_GAIN, call.start);
          bg.gain.linearRampToValueAtTime(safeExpGain(0.036, 0.08), call.start + 0.05);
          bg.gain.exponentialRampToValueAtTime(MIN_GAIN, call.start + 0.22);
          breath.connect(bf);
          bf.connect(bg);
          routeToOutput(bg, 0.35, 0.65, 0.14, call.pan);
          breath.start(call.start);
          breath.stop(call.start + 0.25);
        }
      }
    } catch {
      // Ignore
    }
  }

  function dispose(): void {
    if (disposed) return;
    disposed = true;

    for (const node of continuousSources) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // Already stopped or disconnected
      }
    }
    continuousSources = [];
    padVoices = [];

    if (ctx) {
      try {
        const p = ctx.close();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {});
        }
      } catch {
        // Ignore close errors
      }
      ctx = null;
    }

    masterGain = null;
    dryBus = null;
    reverbSend = null;
    delaySend = null;
    reverbNode = null;
    pinkNoiseBuf = null;
    brownNoiseBuf = null;
    whiteNoiseBuf = null;
    windGainLow = null;
    windGainHigh = null;
    windGainSub = null;
    windGainThermal = null;
    windFilterLow = null;
    windFilterHigh = null;
    windFilterSub = null;
    windFilterThermal = null;
    propGain = null;
    propOsc1 = null;
    propOsc2 = null;
    propTurbineOsc = null;
    propTurbineGain = null;
    propFilter = null;
    propLfo = null;
    padGain = null;
    padFilter = null;
    padLfo = null;
    padLfoDepth = null;
    diveOsc1 = null;
    diveOsc2 = null;
    diveFilter = null;
    diveGain = null;
    diveNoiseFilter = null;
    diveNoiseGain = null;
    targetDiveCharge = 0;
    flightPaused = false;
    flightActive = false;
    lastMineWarningTime = -10;
    lastCannonTime = -10;
    lastEnemyHitTime = -10;
    lastEnemyChargeTime = -10;
    lastWaveAlertTime = -10;
    initialized = false;
  }

  return {
    unlock,
    setMuted,
    isMuted,
    setVolume,
    getVolume,
    setBiome,
    updateFlight,
    playRing,
    playShard,
    playGraze,
    playRoll,
    playBoostStart,
    playThermalEnter,
    playMineSmash,
    playSectorUp,
    playCrash,
    playUiClick,
    playStart,
    playSunSurge,
    playSplitDelta,
    setDiveCharge,
    playMineWarning,
    playCannon,
    playEnemyHit,
    playEnemyKill,
    playEnemyCharge,
    playEnemyDeflect,
    playHullHit,
    playWaveAlert,
    dispose,
  };
}
