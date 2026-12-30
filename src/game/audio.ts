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
  dispose: () => void;
}

const MASTER_VOLUME = 0.72;

// Warm F Lydian / pentatonic frequencies for ascending sky chimes (Ghibli-inspired)
const F_LYDIAN_SCALE = [
  349.23, // F4
  392.0,  // G4
  440.0,  // A4
  493.88, // B4 (Lydian #4 shimmer)
  523.25, // C5
  587.33, // D5
  659.25, // E5
  698.46, // F5
  783.99, // G5
  880.0,  // A5
  987.77, // B5
  1046.5, // C6
] as const;

// Sparkling high F pentatonic for sun shards
const F_PENTATONIC_HIGH = [
  698.46,  // F5
  783.99,  // G5
  880.0,   // A5
  1046.5,  // C6
  1174.66, // D6
  1318.51, // E6
  1396.91, // F6
  1567.98, // G6
  1760.0,  // A6
] as const;

interface PadVoice {
  osc: OscillatorNode;
  gain: GainNode;
  pan?: StereoPannerNode;
}

interface BiomeHarmony {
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

const BIOME_HARMONIES: Record<BiomeId, BiomeHarmony> = {
  // Fmaj9 — warm sunlit Mediterranean golden hour
  halcyon: {
    pad: [87.31, 130.81, 196.0, 220.0, 329.63], // F2, C3, G3, A3, E4
    fanfare: [174.61, 261.63, 392.0, 440.0, 523.25, 659.25], // F3 C4 G4 A4 C5 E5
    gliss: [174.61, 261.63, 329.63, 392.0, 440.0, 523.25, 659.25],
    filterBase: 410,
    filterDepth: 150,
  },
  // Dmaj9 — soaring sunlit archipelago
  saffron: {
    pad: [73.42, 110.0, 164.81, 185.0, 277.18], // D2, A2, E3, F#3, C#4
    fanfare: [146.83, 220.0, 329.63, 369.99, 440.0, 554.37], // D3 A3 E4 F#4 A4 C#5
    gliss: [146.83, 220.0, 277.18, 329.63, 369.99, 440.0, 554.37],
    filterBase: 465,
    filterDepth: 175,
  },
  // Ebmaj9 / Cmin9 — bittersweet vermilion twilight
  vermilion: {
    pad: [65.41, 98.0, 146.83, 155.56, 233.08], // C2, G2, D3, Eb3, Bb3 (Cm9 / Ebmaj9)
    fanfare: [155.56, 233.08, 293.66, 349.23, 466.16, 587.33], // Eb3 Bb3 D4 F4 Bb4 D5
    gliss: [130.81, 196.0, 233.08, 293.66, 311.13, 392.0, 587.33],
    filterBase: 350,
    filterDepth: 135,
  },
};

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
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

  // Smooth flight modulation state
  let smoothSpeed = 0.25;
  let smoothBoost = 0;
  let smoothThermal = 0;
  let smoothBedLevel = 0;
  let crashDuck = 0;
  let panToggle = 1;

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
    if (dryLevel > 0) {
      const g = ctx.createGain();
      g.gain.value = dryLevel;
      tail.connect(g);
      g.connect(dryBus);
    }
    if (reverbLevel > 0) {
      const r = ctx.createGain();
      r.gain.value = reverbLevel;
      tail.connect(r);
      r.connect(reverbSend);
    }
    if (delayLevel > 0) {
      const d = ctx.createGain();
      d.gain.value = delayLevel;
      tail.connect(d);
      d.connect(delaySend);
    }
  }

  function applyBiomeToPad(biomeId: BiomeId, immediate: boolean): void {
    if (!ctx || !padFilter || !padLfoDepth || padVoices.length === 0) return;
    const harmony = BIOME_HARMONIES[biomeId];
    const now = ctx.currentTime;
    const tc = immediate ? 0.02 : 1.35;

    for (let i = 0; i < padVoices.length; i += 1) {
      const freq = harmony.pad[i];
      if (freq !== undefined) {
        padVoices[i].osc.frequency.cancelScheduledValues(now);
        padVoices[i].osc.frequency.setTargetAtTime(freq, now, tc);
      }
    }
    padFilter.frequency.cancelScheduledValues(now);
    padFilter.frequency.setTargetAtTime(harmony.filterBase, now, tc);
    padLfoDepth.gain.cancelScheduledValues(now);
    padLfoDepth.gain.setTargetAtTime(harmony.filterDepth, now, tc);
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
      const target = muted ? 0 : MASTER_VOLUME * userVolume;
      try {
        masterGain.gain.cancelScheduledValues(now);
        masterGain.gain.setTargetAtTime(target, now, 0.045);
      } catch {
        // Safe fallback
      }
    }
  }

  function setMuted(nextMuted: boolean): void {
    muted = nextMuted;
    applyMasterGain();
  }

  function isMuted(): boolean {
    return muted;
  }

  function setVolume(volume: number): void {
    userVolume = Math.max(0, Math.min(1, volume));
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

    const duckMul = 1 - crashDuck * 0.85;
    const activeFactor = active && !paused ? 1 : 0;
    const now = ctx.currentTime;

    try {
      // Wind Rush — wide layered pink & brown breeze
      if (windFilterLow && windGainLow && windFilterHigh && windGainHigh && windFilterSub && windGainSub) {
        const s = clamp(smoothSpeed, 0, 1.25);
        windFilterLow.frequency.setTargetAtTime(175 + s * 290 + smoothBoost * 110, now, 0.08);
        windGainLow.gain.setTargetAtTime(
          (0.065 + s * 0.165 + smoothBoost * 0.06) * smoothBedLevel * duckMul,
          now,
          0.08,
        );

        windFilterHigh.frequency.setTargetAtTime(480 + s * 1020 + smoothBoost * 520, now, 0.08);
        windGainHigh.gain.setTargetAtTime(
          (0.025 + s * s * 0.125 + smoothBoost * 0.095) * smoothBedLevel * duckMul,
          now,
          0.08,
        );

        windFilterSub.frequency.setTargetAtTime(92 + s * 115 + smoothBoost * 55, now, 0.09);
        windGainSub.gain.setTargetAtTime(
          (0.045 + s * 0.13 + smoothBoost * 0.085) * smoothBedLevel * duckMul,
          now,
          0.09,
        );
      }

      if (windFilterThermal && windGainThermal) {
        windFilterThermal.frequency.setTargetAtTime(960 + smoothThermal * 420, now, 0.16);
        windGainThermal.gain.setTargetAtTime(smoothThermal * 0.13 * smoothBedLevel * duckMul, now, 0.16);
      }

      // Warm Propeller / Airframe Hum
      if (propOsc1 && propOsc2 && propTurbineOsc && propTurbineGain && propFilter && propGain && propLfo) {
        const s = clamp(smoothSpeed, 0, 1.25);
        const basePitch = 56 + s * 42 + smoothBoost * 24;
        propOsc1.frequency.setTargetAtTime(basePitch, now, 0.09);
        propOsc2.frequency.setTargetAtTime(basePitch * 1.503, now, 0.09);
        propTurbineOsc.frequency.setTargetAtTime(basePitch * 3.01, now, 0.1);
        propLfo.frequency.setTargetAtTime(8 + s * 9 + smoothBoost * 6, now, 0.12);

        propFilter.frequency.setTargetAtTime(140 + s * 220 + smoothBoost * 190, now, 0.09);
        const propLevel = activeFactor
          ? (0.042 + s * 0.048 + smoothBoost * 0.042) * duckMul
          : 0.008 * smoothBedLevel * duckMul;
        propGain.gain.setTargetAtTime(propLevel, now, 0.12);
        propTurbineGain.gain.setTargetAtTime(smoothBoost * 0.22 * duckMul, now, 0.12);
      }

      // Generative Ambient Sky Pad (stays serene on title & lifts gently in flight)
      if (padGain) {
        const padTarget = (paused ? 0.045 : active ? 0.095 : 0.082) * (1 - crashDuck * 0.65);
        padGain.gain.setTargetAtTime(padTarget, now, 0.35);
      }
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
    const out = audioCtx.createGain();
    out.gain.setValueAtTime(0.0001, startTime);
    out.gain.linearRampToValueAtTime(volume, startTime + 0.006);
    out.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const fund = audioCtx.createOscillator();
    fund.type = 'sine';
    fund.frequency.setValueAtTime(freq, startTime);
    fund.connect(out);

    // Classic rosewood marimba ~3.98x overtone that fades briskly
    const overtone = audioCtx.createOscillator();
    overtone.type = 'sine';
    overtone.frequency.setValueAtTime(freq * 3.98, startTime);
    const overGain = audioCtx.createGain();
    overGain.gain.setValueAtTime(volume * 0.28, startTime);
    overGain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.22);
    overtone.connect(overGain);
    overGain.connect(out);

    // Tiny soft felt mallet attack
    if (whiteNoiseBuf) {
      const mallet = audioCtx.createBufferSource();
      mallet.buffer = whiteNoiseBuf;
      const mf = audioCtx.createBiquadFilter();
      mf.type = 'bandpass';
      mf.frequency.setValueAtTime(clamp(freq * 2.1, 600, 2600), startTime);
      mf.Q.value = 1.8;
      const mg = audioCtx.createGain();
      mg.gain.setValueAtTime(volume * 0.24, startTime);
      mg.gain.exponentialRampToValueAtTime(0.0001, startTime + 0.018);
      mallet.connect(mf);
      mf.connect(mg);
      mg.connect(out);
      mallet.start(startTime);
      mallet.stop(startTime + 0.025);
    }

    routeToOutput(out, 0.85, reverbAmt, delayAmt, pan);
    fund.start(startTime);
    overtone.start(startTime);
    fund.stop(startTime + duration + 0.04);
    overtone.stop(startTime + duration * 0.26 + 0.03);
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
    const out = audioCtx.createGain();
    out.gain.setValueAtTime(0.0001, startTime);
    out.gain.linearRampToValueAtTime(volume, startTime + 0.01);
    out.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const oscA = audioCtx.createOscillator();
    oscA.type = 'sine';
    oscA.frequency.setValueAtTime(freq, startTime);
    oscA.detune.value = -2.6;

    const oscB = audioCtx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.setValueAtTime(freq, startTime);
    oscB.detune.value = 2.6;

    const shimmer = audioCtx.createOscillator();
    shimmer.type = 'sine';
    shimmer.frequency.setValueAtTime(freq * 2.0, startTime);
    const sg = audioCtx.createGain();
    sg.gain.setValueAtTime(0.24, startTime);
    sg.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.6);

    oscA.connect(out);
    oscB.connect(out);
    shimmer.connect(sg);
    sg.connect(out);

    routeToOutput(out, 0.6, reverbAmt, delayAmt, pan);
    oscA.start(startTime);
    oscB.start(startTime);
    shimmer.start(startTime);
    oscA.stop(startTime + duration + 0.05);
    oscB.stop(startTime + duration + 0.05);
    shimmer.stop(startTime + duration * 0.65 + 0.04);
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
    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(Math.min(4800, freq * 5.2), startTime);
    lp.frequency.exponentialRampToValueAtTime(Math.max(360, freq * 1.4), startTime + duration * 0.55);
    lp.Q.value = 0.7;

    const out = audioCtx.createGain();
    out.gain.setValueAtTime(0.0001, startTime);
    out.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    out.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    const tri = audioCtx.createOscillator();
    tri.type = 'triangle';
    tri.frequency.setValueAtTime(freq, startTime);

    const sine = audioCtx.createOscillator();
    sine.type = 'sine';
    sine.frequency.setValueAtTime(freq * 2, startTime);
    const sg = audioCtx.createGain();
    sg.gain.setValueAtTime(0.28, startTime);
    sg.gain.exponentialRampToValueAtTime(0.0001, startTime + duration * 0.45);

    tri.connect(lp);
    sine.connect(sg);
    sg.connect(lp);
    lp.connect(out);

    routeToOutput(out, 0.7, reverbAmt, delayAmt, pan);
    tri.start(startTime);
    sine.start(startTime);
    tri.stop(startTime + duration + 0.05);
    sine.stop(startTime + duration * 0.5 + 0.04);
  }

  function playRing(combo: number): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      const step = Math.max(0, Math.floor(combo - 1));
      const rootIdx = step < 8 ? step : 4 + (step % 4);
      const pan = panToggle * 0.28;
      panToggle *= -1;

      const root = F_LYDIAN_SCALE[rootIdx];
      const third = F_LYDIAN_SCALE[Math.min(rootIdx + 2, F_LYDIAN_SCALE.length - 1)];
      const fifth = F_LYDIAN_SCALE[Math.min(rootIdx + 4, F_LYDIAN_SCALE.length - 1)];

      // Rich acoustic marimba + harmonic glass bell triad ascending F Lydian
      scheduleMarimba(ctx, root, now, 0.24, 0.62, pan, 0.35, 0.22);
      scheduleMarimba(ctx, third, now + 0.045, 0.17, 0.68, -pan * 0.7, 0.4, 0.28);
      scheduleGlassBell(ctx, root, now + 0.01, 0.12, 1.35, pan * 0.8, 0.65, 0.36);
      scheduleGlassBell(ctx, fifth, now + 0.085, 0.14, 1.55, -pan, 0.75, 0.48);

      // Extra high Lydian sparkle once combo reaches 3+
      if (combo >= 3) {
        const spark = F_LYDIAN_SCALE[Math.min(rootIdx + 6, F_LYDIAN_SCALE.length - 1)];
        scheduleGlassBell(ctx, spark, now + 0.13, 0.09, 1.7, pan * 0.5, 0.85, 0.55);
      }
      // Radiant octave crest at combo 8+
      if (combo >= 8) {
        scheduleGlassBell(ctx, root * 2, now + 0.16, 0.07, 1.9, -pan * 0.4, 0.9, 0.6);
      }
    } catch {
      // Ignore
    }
  }

  function playShard(streak: number): void {
    if (!readyToPlay() || !ctx) return;
    try {
      const now = ctx.currentTime;
      const idx = Math.max(0, Math.floor(streak - 1)) % F_PENTATONIC_HIGH.length;
      const freq = F_PENTATONIC_HIGH[idx];
      const pan = ((streak % 5) - 2) * 0.16;

      // Delicate glockenspiel + harp pluck
      scheduleHarpPluck(ctx, freq * 0.5, now, 0.16, 0.72, pan, 0.42, 0.3);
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

      // Doppler air-shear whoosh
      const src = ctx.createBufferSource();
      src.buffer = pinkNoiseBuf;
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(2150, now);
      bp.frequency.exponentialRampToValueAtTime(340, now + 0.34);
      bp.Q.setValueAtTime(2.6, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.28, now + 0.055);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.36);

      const p = makePanner(ctx, -dir * 0.85);
      src.connect(bp);
      bp.connect(g);
      if (p) {
        p.pan.setValueAtTime(-dir * 0.85, now);
        p.pan.linearRampToValueAtTime(dir * 0.85, now + 0.32);
        g.connect(p);
        routeToOutput(p, 0.9, 0.32, 0.12, 0);
      } else {
        routeToOutput(g, 0.9, 0.32, 0.12, 0);
      }
      src.start(now);
      src.stop(now + 0.4);

      // Crisp airy chime ping
      scheduleGlassBell(ctx, 1046.5, now + 0.03, 0.11, 0.85, dir * 0.35, 0.65, 0.45);
      scheduleGlassBell(ctx, 1567.98, now + 0.06, 0.065, 0.7, -dir * 0.25, 0.7, 0.42);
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
      g.gain.setValueAtTime(0.0001, now);
      g.gain.linearRampToValueAtTime(0.32, now + 0.1);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);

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
      tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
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
        sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.036);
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

      // Punchy warm sub-whoosh
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(118, now);
      sub.frequency.exponentialRampToValueAtTime(52, now + 0.22);
      sub.frequency.exponentialRampToValueAtTime(64, now + 0.48);
      const subGain = ctx.createGain();
      subGain.gain.setValueAtTime(0.0001, now);
      subGain.gain.linearRampToValueAtTime(0.28, now + 0.03);
      subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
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
      ag.gain.setValueAtTime(0.0001, now);
      ag.gain.linearRampToValueAtTime(0.24, now + 0.06);
      ag.gain.exponentialRampToValueAtTime(0.0001, now + 0.56);
      air.connect(af);
      af.connect(ag);
      routeToOutput(ag, 0.85, 0.42, 0.1, 0);
      air.start(now);
      air.stop(now + 0.6);

      // Subtle rising turbine shimmer fifth
      const wh = ctx.createOscillator();
      wh.type = 'triangle';
      wh.frequency.setValueAtTime(174.61, now);
      wh.frequency.exponentialRampToValueAtTime(349.23, now + 0.28);
      const wlp = ctx.createBiquadFilter();
      wlp.type = 'lowpass';
      wlp.frequency.value = 900;
      const wg = ctx.createGain();
      wg.gain.setValueAtTime(0.0001, now);
      wg.gain.linearRampToValueAtTime(0.065, now + 0.05);
      wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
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
      const notes = BIOME_HARMONIES[currentBiome].gliss;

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
      const chord = BIOME_HARMONIES[currentBiome].fanfare;

      // Warm cinematic sunrise brassy fifth / ninth swell
      const brassFilter = ctx.createBiquadFilter();
      brassFilter.type = 'lowpass';
      brassFilter.frequency.setValueAtTime(340, now);
      brassFilter.frequency.exponentialRampToValueAtTime(1850, now + 0.42);
      brassFilter.frequency.exponentialRampToValueAtTime(880, now + 2.35);
      brassFilter.Q.value = 0.7;

      const brassEnv = ctx.createGain();
      brassEnv.gain.setValueAtTime(0.0001, now);
      brassEnv.gain.linearRampToValueAtTime(0.2, now + 0.22);
      brassEnv.gain.setValueAtTime(0.18, now + 0.85);
      brassEnv.gain.exponentialRampToValueAtTime(0.0001, now + 2.45);
      brassFilter.connect(brassEnv);
      routeToOutput(brassEnv, 0.65, 0.78, 0.24, 0);

      for (let i = 0; i < chord.length; i += 1) {
        const entry = now + Math.min(i * 0.065, 0.28);
        const osc = ctx.createOscillator();
        // Rich horn texture on lower/mid voices, silky triangle on top extensions
        osc.type = i < 3 ? 'sawtooth' : 'triangle';
        osc.frequency.setValueAtTime(chord[i], entry);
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

      // Warm sub-bass impact thump
      const sub = ctx.createOscillator();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(108, now);
      sub.frequency.exponentialRampToValueAtTime(30, now + 0.58);
      const sg = ctx.createGain();
      sg.gain.setValueAtTime(0.46, now);
      sg.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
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
        tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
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
          cg.gain.setValueAtTime(0.28 - i * 0.06, t);
          cg.gain.exponentialRampToValueAtTime(0.0001, t + 0.2);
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
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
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
        tg.gain.exponentialRampToValueAtTime(0.0001, now + 0.018);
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
      const chord = BIOME_HARMONIES[currentBiome].fanfare;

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
        wg.gain.setValueAtTime(0.0001, now);
        wg.gain.linearRampToValueAtTime(0.18, now + 0.14);
        wg.gain.exponentialRampToValueAtTime(0.0001, now + 0.68);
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
    dispose,
  };
}
