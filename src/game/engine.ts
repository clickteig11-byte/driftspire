import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { createCombatSystem } from './combat';
import type { CombatSystem } from './combat';

/** Subtle linear-HDR film color grading pass: warm sunlit highlights, cool Mediterranean indigo shadows, delicate vignette & micro-grain */
const FILM_GRADE_SHADER = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uVignette: { value: 0.22 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime;
    uniform float uVignette;
    varying vec2 vUv;

    float hash12(vec2 p) {
      vec3 p3 = fract(vec3(p.xyx) * 0.1031);
      p3 += dot(p3, p3.yzx + 33.33);
      return fract((p3.x + p3.y) * p3.z);
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb;
      if (!(col.r >= 0.0) || !(col.r < 32.0)) col.r = 0.0;
      if (!(col.g >= 0.0) || !(col.g < 32.0)) col.g = 0.0;
      if (!(col.b >= 0.0) || !(col.b < 32.0)) col.b = 0.0;
      col = clamp(col, vec3(0.0), vec3(12.0));

      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));

      // Gentle cinematic split-tone: crisp cool indigo shadow floor, warm golden sunlight lift
      vec3 shadowTint = vec3(0.955, 0.985, 1.035);
      vec3 highTint   = vec3(1.03, 1.01, 0.965);
      float sMask = 1.0 - smoothstep(0.0, 0.42, luma);
      float hMask = smoothstep(0.45, 1.35, luma);
      col *= mix(vec3(1.0), shadowTint, sMask * 0.55);
      col *= mix(vec3(1.0), highTint, hMask * 0.52);

      // Gentle saturation boost for painterly Studio Ghibli vibrancy
      col = max(mix(vec3(luma), col, 1.10), vec3(0.0));

      // Subtle atmospheric lens vignette
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 1.65;
      col *= clamp(vig, 0.72, 1.0);

      // Whisper-subtle analog film grain to eliminate sky banding
      float grain = (hash12(vUv * 1280.0 + fract(uTime * 1.7) * 57.0) - 0.5) * 0.0045;
      col = clamp(col + vec3(grain), vec3(0.0), vec3(8.0));

      gl_FragColor = vec4(col, clamp(texel.a, 0.0, 1.0));
    }
  `,
};

import {
  BIOMES,
  BIOME_ORDER,
  LIVERIES,
  WORLD_CONSTANTS,
} from './types.ts';
import type {
  BiomeId,
  CalloutTone,
  CameraMode,
  GameMode,
  GamePhase,
  HudCallout,
  HudSnapshot,
  LiveryId,
  MedalTier,
} from './types.ts';
import { createTextureSet } from './textures.ts';
import type { TextureSet } from './textures.ts';
import { createEnvironment } from './environment.ts';
import type { EnvironmentSystem } from './environment.ts';
import { createAircraft } from './aircraft.ts';
import type { AircraftRig } from './aircraft.ts';
import { createFxSystem } from './fx.ts';
import type { FxSystem } from './fx.ts';
import { createWorldGen } from './worldGen.ts';
import type { SolidCollider, WorldGenSystem } from './worldGen.ts';
import { createAudioEngine } from './audio.ts';
import type { AudioEngine } from './audio.ts';

const STORAGE_BEST_KEY = 'driftspire_best_score_v1';
const STORAGE_LIVERY_KEY = 'driftspire_livery_v1';
const STORAGE_PB_SPLITS_KEY = 'driftspire_pb_splits_v1';
const CAMERA_ORDER: readonly CameraMode[] = ['chase', 'close', 'cinema'];
const PAR_SPLITS: readonly number[] = [13, 25, 39];

const ROLL_DURATION = 0.56;
const ROLL_COOLDOWN = 1.25;
const MIN_HITSTOP = 0.085;

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function damp(current: number, target: number, lambda: number, dt: number): number {
  return THREE.MathUtils.lerp(current, target, 1 - Math.exp(-lambda * dt));
}

function computeMedal(score: number, ringsPassed = 0, mode: GameMode = 'campaign'): MedalTier {
  const canAce = mode !== 'campaign' || ringsPassed >= WORLD_CONSTANTS.CAMPAIGN_RINGS;
  if (score >= 450000 && canAce) return 'ace';
  if (score >= 320000) return 'gold';
  if (score >= 200000) return 'silver';
  if (score >= 100000) return 'bronze';
  return 'none';
}

function toRoman(num: number): string {
  const pairs: readonly [number, string][] = [
    [10, 'X'],
    [9, 'IX'],
    [5, 'V'],
    [4, 'IV'],
    [1, 'I'],
  ];
  let n = Math.max(1, Math.min(39, Math.floor(num)));
  let out = '';
  for (const [val, sym] of pairs) {
    while (n >= val) {
      out += sym;
      n -= val;
    }
  }
  return out;
}

function readStoredBest(): number {
  try {
    const raw = window.localStorage.getItem(STORAGE_BEST_KEY);
    const parsed = raw ? Number(raw) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 0;
  } catch {
    return 0;
  }
}

function writeStoredBest(score: number): void {
  try {
    window.localStorage.setItem(STORAGE_BEST_KEY, String(Math.floor(score)));
  } catch {
    // Ignore storage failures in private browsing
  }
}

function readStoredSplits(): number[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_PB_SPLITS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed
        .slice(0, 3)
        .map((n) => (typeof n === 'number' && Number.isFinite(n) && n > 0 ? n : 0));
    }
  } catch {
    // Ignore storage failures
  }
  return [];
}

function writeStoredSplits(splits: readonly number[]): void {
  try {
    window.localStorage.setItem(STORAGE_PB_SPLITS_KEY, JSON.stringify(splits.slice(0, 3)));
  } catch {
    // Ignore storage failures
  }
}

function readStoredLivery(): LiveryId {
  try {
    const raw = window.localStorage.getItem(STORAGE_LIVERY_KEY);
    if (raw === 'albatross' || raw === 'kestrel' || raw === 'heron') {
      return raw;
    }
  } catch {
    // Ignore storage failures
  }
  return 'albatross';
}

function writeStoredLivery(id: LiveryId): void {
  try {
    window.localStorage.setItem(STORAGE_LIVERY_KEY, id);
  } catch {
    // Ignore storage failures
  }
}

const STORAGE_MOUSE_STEER_KEY = 'driftspire_mouse_steer_v1';

function readStoredMouseSteer(): boolean {
  try {
    const raw = window.localStorage.getItem(STORAGE_MOUSE_STEER_KEY);
    if (raw === '0' || raw === 'false') return false;
  } catch {
    // Ignore storage failures
  }
  return true;
}

function writeStoredMouseSteer(enabled: boolean): void {
  try {
    window.localStorage.setItem(STORAGE_MOUSE_STEER_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage failures
  }
}

export class DriftspireEngine {
  private readonly container: HTMLElement;
  private readonly onHudUpdate: (snapshot: HudSnapshot) => void;

  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private iblRefreshTimer = 0;
  private pauseNeedsRender = true;
  private photoFrozen = false;
  private photoNeedsRender = false;

  private readonly textures: TextureSet;
  private readonly environment: EnvironmentSystem;
  private readonly aircraft: AircraftRig;
  private readonly fx: FxSystem;
  private readonly combat: CombatSystem;
  private readonly world: WorldGenSystem;
  private readonly audio: AudioEngine;

  // Combat state
  private touchFire = false;
  private mouseFire = false;
  private hull = 3;
  private readonly maxHull = 3;
  private hullInvulnTimer = 0;
  private kills = 0;
  private deflects = 0;
  private corsairsKilled = 0;
  private wave = 0;
  private enemiesAlive = 0;
  private lockActive = false;
  private lockX = 0.5;
  private lockY = 0.5;
  private lockHpRatio = 0;
  private incomingShot = false;

  // Loop & timing
  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsed = 0;
  private hitstopTimer = 0;
  private hudEmitAccum = 0;
  private fpsSamples = 0;
  private fpsTimer = 0;
  private currentFps = 60;
  private disposed = false;

  // Game state
  private phase: GamePhase = 'title';
  private mode: GameMode = 'campaign';
  private flightElapsed = 0;
  private victoryOrbitTime = 0;
  private livery: LiveryId = readStoredLivery();
  private cameraMode: CameraMode = 'chase';
  private biomeId: BiomeId = 'halcyon';
  private sector = 1;
  private invertY = false;
  private bloomEnabled = true;
  private volume = 0.85;
  private captureEnabled = false;
  private showcaseAutopilot = false;
  private readonly audioEvents: Array<{ t: number; type: string; arg?: number; biome?: string }> = [];

  // Telemetry & scoring
  private score = 0;
  private bestScore = readStoredBest();
  private isNewBest = false;
  private distance = 0;
  private ringsPassed = 0;
  private shardsCollected = 0;
  private shardStreak = 0;
  private shardStreakTimer = 0;
  private grazes = 0;
  private bestCombo = 1;
  private bullseyes = 0;
  private minesShattered = 0;
  private sunSurgeActive = false;
  private wasSunSurge = false;
  private previousMedal: MedalTier = 'none';
  private runBestStart = 0;
  private personalBestSplits: number[] = readStoredSplits();
  private runSplits: number[] = [];
  private splitDelta: number | null = null;
  private splitLabel: string | null = null;
  private splitDisplayTimer = 0;
  private mineWarning = 0;
  private combo = 1;
  private comboTimer = 0;
  private crashReason = '';

  // Flight kinematics
  private readonly playerPos = new THREE.Vector3(0, 14, 0);
  private readonly prevPlayerPos = new THREE.Vector3(0, 14, 0);
  private readonly velocity = new THREE.Vector3(0, 0, -WORLD_CONSTANTS.BASE_SPEED);
  private speed: number = WORLD_CONSTANTS.BASE_SPEED;
  private yaw = 0;
  private pitch = 0;
  private bank = 0;
  private steerSmoothX = 0;
  private steerSmoothY = 0;
  private boostEnergy = 1;
  private diveCharge = 0;
  private isBoosting = false;
  private wasBoosting = false;
  private rollTimer = 0;
  private rollDir = 1;
  private rollCooldownTimer = 0;
  private inThermal = false;
  private wasInThermal = false;
  private grazePulse = 0;
  private grazeCooldown = 0;
  private shakeIntensity = 0;
  private cameraFov = 58;
  private fovKick = 0;
  private camRollLag = 0;
  private crashOrbitTime = 0;

  // Callout notification state
  private calloutIdCounter = 1;
  private activeCallout: HudCallout | null = null;
  private calloutTimer = 0;
  private newBestAnnounced = false;

  // Input state
  private readonly keys = new Set<string>();
  private pointerActive = false;
  private activePointerId: number | null = null;
  private pointerOriginX = 0;
  private pointerOriginY = 0;
  private pointerSteerX = 0;
  private pointerSteerY = 0;
  private mouseSteerEnabled = readStoredMouseSteer();
  private mouseActive = false;
  private mouseSteerX = 0;
  private mouseSteerY = 0;
  private mouseBoost = false;
  private throttle = 0.55;
  private isBraking = false;
  private stickEl: HTMLDivElement | null = null;
  private stickKnobEl: HTMLDivElement | null = null;
  private touchBoost = false;
  private pendingRollDir = 0;
  private lastTapLeft = 0;
  private lastTapRight = 0;

  // Scratch vectors (zero per-frame allocations)
  private readonly tmpVecA = new THREE.Vector3();
  private readonly tmpVecB = new THREE.Vector3();
  private readonly tmpVecC = new THREE.Vector3();
  private readonly tmpForward = new THREE.Vector3();
  private readonly tmpCamTarget = new THREE.Vector3();
  private readonly tmpCamLook = new THREE.Vector3();
  private readonly tmpClosest = new THREE.Vector3();
  private readonly camCurrentPos = new THREE.Vector3(0, 21, 20);
  private readonly camCurrentLook = new THREE.Vector3(0, 14, -40);
  private readonly forwardEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  // Bound event listeners
  private readonly handleResizeBound: () => void;
  private readonly handleKeyDownBound: (e: KeyboardEvent) => void;
  private readonly handleKeyUpBound: (e: KeyboardEvent) => void;
  private readonly handlePointerDownBound: (e: PointerEvent) => void;
  private readonly handlePointerMoveBound: (e: PointerEvent) => void;
  private readonly handlePointerUpBound: (e: PointerEvent) => void;
  private readonly handlePointerLeaveBound: () => void;
  private readonly handleWheelBound: (e: WheelEvent) => void;
  private readonly handleContextMenuBound: (e: MouseEvent) => void;
  private readonly handleBlurBound: () => void;
  private readonly handleVisibilityBound: () => void;

  constructor(container: HTMLElement, onHudUpdate: (snapshot: HudSnapshot) => void) {
    this.container = container;
    this.onHudUpdate = onHudUpdate;

    const width = Math.max(container.clientWidth, 1);
    const height = Math.max(container.clientHeight, 1);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.style.display = 'block';
    this.renderer.domElement.style.width = '100%';
    this.renderer.domElement.style.height = '100%';
    this.renderer.domElement.setAttribute('aria-label', 'Driftspire 3D flight canvas');
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(this.cameraFov, width / height, 0.5, 1900);
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);

    // Detect software WebGL rasterizers so HalfFloat MSAA never stalls low-end devices or headless compositors
    let isSoftwareGl = false;
    try {
      const gl = this.renderer.getContext();
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const gpu = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) ?? '');
        isSoftwareGl = /swiftshader|llvmpipe|software|angle.*swift/i.test(gpu);
      }
    } catch {
      isSoftwareGl = false;
    }

    // Linear HDR EffectComposer (HalfFloatType so bloom threshold operates cleanly above 1.0!)
    try {
      const hdrTarget = new THREE.WebGLRenderTarget(width, height, {
        type: THREE.HalfFloatType,
        samples: this.renderer.capabilities.isWebGL2 && !isSoftwareGl ? 2 : 0,
      });
      this.composer = new EffectComposer(this.renderer, hdrTarget);
      const renderPass = new RenderPass(this.scene, this.camera);
      this.bloomPass = new UnrealBloomPass(
        new THREE.Vector2(width, height),
        0.14, // crisp restrained golden highlights — ZERO white-out slop
        0.34, // tight refined radius
        1.18, // true HDR threshold — sky & white marble stay razor sharp!
      );
      this.gradePass = new ShaderPass(FILM_GRADE_SHADER);
      const outputPass = new OutputPass();
      this.composer.addPass(renderPass);
      this.composer.addPass(this.bloomPass);
      this.composer.addPass(this.gradePass);
      this.composer.addPass(outputPass);
    } catch {
      this.composer = null;
      this.bloomPass = null;
      this.gradePass = null;
    }

    // Build modular subsystems
    this.textures = createTextureSet();
    this.textures.setAnisotropy(this.renderer.capabilities.getMaxAnisotropy());
    this.environment = createEnvironment(this.scene, this.biomeId);
    if (isSoftwareGl) {
      this.environment.sunLight.shadow.mapSize.set(1024, 1024);
      this.environment.sunLight.shadow.map?.dispose();
      this.environment.sunLight.shadow.map = null;
    }
    this.environment.refreshEnvironmentMap(this.renderer);
    this.world = createWorldGen(this.textures, this.biomeId);
    this.scene.add(this.world.group);

    this.aircraft = createAircraft(this.livery);
    this.scene.add(this.aircraft.root);
    this.scene.add(this.aircraft.trailGroup);

    this.fx = createFxSystem();
    this.scene.add(this.fx.group);
    this.combat = createCombatSystem(this.scene);

    this.audio = createAudioEngine();
    this.audio.setVolume(this.volume);

    // Seed opening scenic vista
    this.world.reset(1337);
    this.resetFlightState(true);

    // Bind events
    this.handleResizeBound = () => this.onResize();
    this.handleKeyDownBound = (e) => this.onKeyDown(e);
    this.handleKeyUpBound = (e) => this.onKeyUp(e);
    this.handlePointerDownBound = (e) => this.onPointerDown(e);
    this.handlePointerMoveBound = (e) => this.onPointerMove(e);
    this.handlePointerUpBound = (e) => this.onPointerUp(e);
    this.handlePointerLeaveBound = () => this.onPointerLeave();
    this.handleWheelBound = (e) => this.onWheel(e);
    this.handleContextMenuBound = (e) => this.onContextMenu(e);
    this.handleBlurBound = () => {
      this.keys.clear();
      this.activePointerId = null;
      this.pointerActive = false;
      this.pointerSteerX = 0;
      this.pointerSteerY = 0;
      this.mouseActive = false;
      this.mouseSteerX = 0;
      this.mouseSteerY = 0;
      this.mouseFire = false;
      this.mouseBoost = false;
      this.isBraking = false;
      if (this.stickEl) this.stickEl.classList.remove('is-active');
    };
    this.handleVisibilityBound = () => {
      if (document.hidden && this.phase === 'playing') {
        this.pauseGame();
      }
    };

    // Lightweight floating virtual thumbstick visual (touch only, zero React re-renders!)
    const stick = document.createElement('div');
    stick.className = 'ds-stick';
    stick.setAttribute('aria-hidden', 'true');
    const knob = document.createElement('div');
    knob.className = 'ds-stick-knob';
    stick.appendChild(knob);
    container.appendChild(stick);
    this.stickEl = stick;
    this.stickKnobEl = knob;

    window.addEventListener('resize', this.handleResizeBound);
    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    window.addEventListener('blur', this.handleBlurBound);
    document.addEventListener('visibilitychange', this.handleVisibilityBound);
    document.documentElement.addEventListener('pointerleave', this.handlePointerLeaveBound);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDownBound);
    dom.addEventListener('wheel', this.handleWheelBound, { passive: false });
    dom.addEventListener('contextmenu', this.handleContextMenuBound);
    window.addEventListener('pointermove', this.handlePointerMoveBound);
    window.addEventListener('pointerup', this.handlePointerUpBound);
    window.addEventListener('pointercancel', this.handlePointerUpBound);

    // Optional deterministic capture hook strictly gated behind ?capture=1 URL flag
    this.captureEnabled =
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('capture') === '1';

    if (this.captureEnabled) {
      const api = {
        start: (mode: GameMode = 'campaign', autopilot = true) => {
          this.showcaseAutopilot = autopilot;
          this.startGame(mode);
        },
        setAutopilot: (on: boolean) => {
          this.showcaseAutopilot = on;
        },
        setCamera: (mode: CameraMode) => {
          this.cameraMode = mode;
          this.ensureFiniteCamera();
          this.updateCamera(1.0);
          this.renderFrame();
          this.emitHud();
        },
        setBiome: (biomeId: BiomeId) => {
          this.biomeId = biomeId;
          this.environment.snapToBiome(biomeId);
          this.environment.refreshEnvironmentMap(this.renderer);
          this.world.setBiomeTint(biomeId);
          this.ensureFiniteCamera();
          this.updateCamera(1.0);
          this.renderFrame();
          this.emitHud();
        },
        setBoost: (on: boolean) => {
          this.touchBoost = on;
        },
        setFire: (on: boolean) => {
          this.touchFire = on;
        },
        setThrottle: (value: number) => {
          this.setThrottle(value);
        },
        setMouseSteer: (enabled: boolean) => {
          this.mouseSteerEnabled = enabled;
          if (!enabled) {
            this.mouseActive = false;
            this.mouseSteerX = 0;
            this.mouseSteerY = 0;
          }
          this.emitHud();
        },
        forceWave: (sectorOverride?: number) => {
          const hasOverride =
            typeof sectorOverride === 'number' &&
            Number.isFinite(sectorOverride) &&
            sectorOverride >= 1;
          const targetSector = hasOverride ? Math.floor(sectorOverride) : this.sector;
          if (hasOverride) {
            this.sector = targetSector;
          }
          this.combat.setVisible(true);
          this.combat.forceSpawnWave(this.playerPos, targetSector, (z, out) =>
            this.world.sampleCorridorPoint(z, out),
          );
          this.emitHud();
        },
        roll: (dir: number) => {
          this.pendingRollDir = dir >= 0 ? 1 : -1;
        },
        setLivery: (id: LiveryId) => {
          this.setLivery(id);
        },
        step: (dt: number, render = true) => {
          const safeDt = Math.min(Math.max(dt, 0.001), 0.05);
          this.elapsed += safeDt;
          if (this.calloutTimer > 0) {
            this.calloutTimer -= safeDt;
            if (this.calloutTimer <= 0) this.activeCallout = null;
          }
          if (this.splitDisplayTimer > 0) {
            this.splitDisplayTimer -= safeDt;
            if (this.splitDisplayTimer <= 0 && this.phase !== 'victory') {
              this.splitDelta = null;
              this.splitLabel = null;
            }
          }
          if (this.hitstopTimer > 0) {
            this.hitstopTimer = Math.max(0, this.hitstopTimer - safeDt);
            this.shakeIntensity = Math.max(0, this.shakeIntensity - safeDt * 1.4);
            this.updateCamera(safeDt * 0.25);
          } else if (this.phase === 'title') {
            this.stepAutopilot(safeDt);
          } else if (this.phase === 'playing') {
            this.stepPlaying(safeDt);
          } else if (this.phase === 'crashed') {
            this.stepCrashed(safeDt);
          } else if (this.phase === 'victory') {
            this.stepVictory(safeDt);
          }
          if (render) {
            this.renderFrame();
            this.emitHud();
          }
          const drained = this.audioEvents.splice(0, this.audioEvents.length);
          return {
            phase: this.phase,
            score: Math.floor(this.score),
            ringsPassed: this.ringsPassed,
            sector: this.sector,
            biomeId: this.biomeId,
            elapsedTime: this.flightElapsed,
            speed: Math.round(this.speed * 2.15),
            throttle: this.throttle,
            isBraking: this.isBraking,
            bankAngle: this.bank,
            reticleX: this.steerSmoothX,
            reticleY: this.steerSmoothY,
            combo: this.combo,
            isBoosting: this.isBoosting,
            inThermal: this.inThermal,
            cameraMode: this.cameraMode,
            events: drained,
          };
        },
      };
      (window as unknown as Record<string, unknown>).__DRIFTSPIRE_CAPTURE__ = api;
    }

    // Emit initial snapshot and launch loop
    this.emitHud();
    this.lastTimestamp = performance.now();
    if (!this.captureEnabled) {
      this.rafId = requestAnimationFrame((ts) => this.tick(ts));
    }
  }

  public startGame(mode: GameMode = 'campaign'): void {
    this.audio.unlock();
    this.audio.playStart();
    this.mode = mode;
    this.phase = 'playing';
    this.photoFrozen = false;
    this.runBestStart = this.bestScore;
    this.cameraMode = this.cameraMode === 'cinema' ? 'chase' : this.cameraMode;
    this.world.reset(1337 + Math.floor(Math.random() * (this.captureEnabled ? 1 : 99999)));
    this.resetFlightState(false);
    this.audioEvents.push({ t: this.flightElapsed, type: 'start', biome: 'halcyon' });
    this.pushCallout(
      mode === 'campaign' ? 'SECTOR I' : 'ENDLESS SKY',
      BIOMES.halcyon.name,
      'sector',
      2.4,
    );
    this.emitHud();
  }

  public continueEndless(): void {
    if (this.phase !== 'victory') return;
    this.audio.unlock();
    this.audio.playStart();
    this.mode = 'endless';
    this.phase = 'playing';
    this.photoFrozen = false;
    this.cameraMode = 'chase';
    this.hull = this.maxHull;
    this.combat.setVisible(true);
    for (const mine of this.world.mines) {
      mine.mesh.visible = !mine.destroyed;
    }
    this.pushCallout('ENDLESS SKY', 'KEEP FLYING', 'sector', 2.0);
    this.emitHud();
  }

  public restartGame(): void {
    this.startGame(this.mode);
  }

  public pauseGame(): void {
    if (this.phase !== 'playing') return;
    this.audio.playUiClick();
    this.phase = 'paused';
    this.keys.clear();
    this.activePointerId = null;
    this.pointerActive = false;
    this.pointerSteerX = 0;
    this.pointerSteerY = 0;
    this.mouseActive = false;
    this.mouseSteerX = 0;
    this.mouseSteerY = 0;
    this.mouseBoost = false;
    this.isBraking = false;
    this.touchBoost = false;
    this.touchFire = false;
    this.mouseFire = false;
    if (this.stickEl) this.stickEl.classList.remove('is-active');
    this.emitHud();
  }

  public resumeGame(): void {
    if (this.phase !== 'paused') return;
    this.audio.unlock();
    this.audio.playUiClick();
    this.phase = 'playing';
    this.lastTimestamp = performance.now();
    this.emitHud();
  }

  public returnToTitle(): void {
    this.audio.playUiClick();
    this.phase = 'title';
    this.photoFrozen = false;
    this.keys.clear();
    this.activePointerId = null;
    this.pointerActive = false;
    this.pointerSteerX = 0;
    this.pointerSteerY = 0;
    this.mouseActive = false;
    this.mouseSteerX = 0;
    this.mouseSteerY = 0;
    this.mouseBoost = false;
    this.isBraking = false;
    this.touchBoost = false;
    this.touchFire = false;
    this.mouseFire = false;
    if (this.stickEl) this.stickEl.classList.remove('is-active');
    this.world.reset(1337);
    this.resetFlightState(true);
    this.emitHud();
  }

  public setLivery(id: LiveryId): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.livery = id;
    writeStoredLivery(id);
    this.aircraft.setLivery(id);
    this.pauseNeedsRender = true;
    this.emitHud();
  }

  public toggleMute(): void {
    this.audio.unlock();
    const next = !this.audio.isMuted();
    this.audio.setMuted(next);
    if (!next) {
      this.audio.playUiClick();
    }
    this.emitHud();
  }

  public toggleInvertY(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.invertY = !this.invertY;
    this.emitHud();
  }

  public toggleMouseSteer(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.mouseSteerEnabled = !this.mouseSteerEnabled;
    writeStoredMouseSteer(this.mouseSteerEnabled);
    if (!this.mouseSteerEnabled) {
      this.mouseActive = false;
      this.mouseSteerX = 0;
      this.mouseSteerY = 0;
    }
    this.emitHud();
  }

  public setThrottle(value: number): void {
    if (!Number.isFinite(value)) return;
    this.throttle = clamp(value, 0, 1);
    this.emitHud();
  }

  public cycleThrottle(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    // Three crisp detents: 20% Glide → 55% Cruise → 100% Full
    if (this.throttle < 0.38) {
      this.throttle = 0.55;
    } else if (this.throttle < 0.82) {
      this.throttle = 1.0;
    } else {
      this.throttle = 0.2;
    }
    this.emitHud();
  }

  public toggleBloom(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    this.bloomEnabled = !this.bloomEnabled;
    if (this.bloomPass) {
      this.bloomPass.enabled = this.bloomEnabled;
    }
    this.pauseNeedsRender = true;
    this.emitHud();
  }

  public setVolume(value: number): void {
    this.audio.unlock();
    this.volume = clamp(value, 0, 1);
    this.audio.setVolume(this.volume);
    this.emitHud();
  }

  public cycleBiome(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    const idx = BIOME_ORDER.indexOf(this.biomeId);
    const nextBiome = BIOME_ORDER[(idx + 1) % BIOME_ORDER.length];
    this.biomeId = nextBiome;
    this.environment.snapToBiome(nextBiome);
    this.environment.refreshEnvironmentMap(this.renderer);
    this.world.setBiomeTint(nextBiome);
    this.audio.setBiome(nextBiome);
    this.pauseNeedsRender = true;
    this.photoNeedsRender = true;
    this.emitHud();
  }

  public cycleCameraMode(): void {
    this.audio.unlock();
    this.audio.playUiClick();
    const idx = CAMERA_ORDER.indexOf(this.cameraMode);
    this.cameraMode = CAMERA_ORDER[(idx + 1) % CAMERA_ORDER.length];
    if (this.phase === 'playing') {
      const label =
        this.cameraMode === 'chase'
          ? 'CHASE CAM'
          : this.cameraMode === 'close'
            ? 'CLOSE CAM'
            : 'CINEMA ORBIT';
      this.pushCallout(label, undefined, 'roll', 1.2);
    }
    this.updateCamera(1.0);
    this.pauseNeedsRender = true;
    this.photoNeedsRender = true;
    this.emitHud();
  }

  public setTouchBoost(active: boolean): void {
    this.audio.unlock();
    this.touchBoost = active;
    if (active && typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(10);
    }
  }

  public setTouchFire(active: boolean): void {
    this.audio.unlock();
    this.touchFire = active;
  }

  public triggerTouchRoll(dir: number): void {
    this.audio.unlock();
    if (this.phase === 'playing') {
      this.pendingRollDir = dir >= 0 ? 1 : -1;
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(14);
      }
    }
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('resize', this.handleResizeBound);
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    window.removeEventListener('blur', this.handleBlurBound);
    document.removeEventListener('visibilitychange', this.handleVisibilityBound);
    document.documentElement.removeEventListener('pointerleave', this.handlePointerLeaveBound);

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDownBound);
    dom.removeEventListener('wheel', this.handleWheelBound);
    dom.removeEventListener('contextmenu', this.handleContextMenuBound);
    window.removeEventListener('pointermove', this.handlePointerMoveBound);
    window.removeEventListener('pointerup', this.handlePointerUpBound);
    window.removeEventListener('pointercancel', this.handlePointerUpBound);

    this.audio.dispose();
    this.combat.dispose();
    this.fx.dispose();
    this.aircraft.dispose();
    this.world.dispose();
    this.environment.dispose();
    this.textures.dispose();
    if (this.composer) {
      this.composer.dispose();
    }
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
    if (this.stickEl && this.stickEl.parentNode === this.container) {
      this.container.removeChild(this.stickEl);
    }
    this.stickEl = null;
    this.stickKnobEl = null;
  }

  private resetFlightState(isTitleAttract: boolean): void {
    this.biomeId = 'halcyon';
    this.sector = 1;
    this.environment.snapToBiome(this.biomeId);
    this.world.setBiomeTint(this.biomeId);
    this.audio.setBiome(this.biomeId);

    this.score = 0;
    this.flightElapsed = 0;
    this.victoryOrbitTime = 0;
    this.audioEvents.length = 0;
    this.isNewBest = false;
    this.newBestAnnounced = false;
    this.distance = 0;
    this.ringsPassed = 0;
    this.shardsCollected = 0;
    this.shardStreak = 0;
    this.shardStreakTimer = 0;
    this.grazes = 0;
    this.bestCombo = 1;
    this.bullseyes = 0;
    this.minesShattered = 0;
    this.sunSurgeActive = false;
    this.wasSunSurge = false;
    this.previousMedal = 'none';
    this.runBestStart = this.bestScore;
    this.runSplits = [];
    this.splitDelta = null;
    this.splitLabel = null;
    this.splitDisplayTimer = 0;
    this.mineWarning = 0;
    this.hull = this.maxHull;
    this.hullInvulnTimer = 0;
    this.kills = 0;
    this.deflects = 0;
    this.corsairsKilled = 0;
    this.wave = 0;
    this.enemiesAlive = 0;
    this.lockActive = false;
    this.lockX = 0.5;
    this.lockY = 0.5;
    this.lockHpRatio = 0;
    this.incomingShot = false;
    this.touchFire = false;
    this.mouseFire = false;
    this.mouseBoost = false;
    this.throttle = 0.55;
    this.isBraking = false;
    this.combat.reset();
    this.combat.setVisible(!isTitleAttract);
    this.combo = 1;
    this.comboTimer = 0;
    this.crashReason = '';

    this.playerPos.set(0, 15, 22);
    this.prevPlayerPos.copy(this.playerPos);
    this.speed = isTitleAttract ? 44 : WORLD_CONSTANTS.MIN_SPEED + (84 - WORLD_CONSTANTS.MIN_SPEED) * this.throttle;
    this.yaw = 0;
    this.pitch = 0;
    this.bank = 0;
    this.steerSmoothX = 0;
    this.steerSmoothY = 0;
    this.boostEnergy = 1;
    this.diveCharge = 0;
    this.isBoosting = false;
    this.wasBoosting = false;
    this.rollTimer = 0;
    this.rollCooldownTimer = 0;
    this.pendingRollDir = 0;
    this.inThermal = false;
    this.wasInThermal = false;
    this.grazePulse = 0;
    this.grazeCooldown = 0;
    this.shakeIntensity = 0;
    this.fovKick = 0;
    this.camRollLag = 0;
    this.hitstopTimer = 0;
    this.crashOrbitTime = 0;
    this.activeCallout = null;
    this.calloutTimer = 0;

    for (const mine of this.world.mines) {
      mine.mesh.visible = !mine.destroyed;
    }

    this.aircraft.setVisible(true);
    this.aircraft.root.position.copy(this.playerPos);
    this.aircraft.root.rotation.set(0, 0, 0, 'YXZ');
    this.aircraft.resetTrails();
    this.fx.reset();

    if (isTitleAttract) {
      this.camCurrentPos.set(-16.5, 21.2, 49.5);
      this.camCurrentLook.set(-21.5, 17.6, -32);
    } else {
      this.camCurrentPos.set(0, 21.5, 41);
      this.camCurrentLook.set(0, 14.5, -45);
    }
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
    this.cameraFov = 58;
    this.camera.fov = this.cameraFov;
    this.camera.updateProjectionMatrix();
  }

  private pushCallout(label: string, sublabel: string | undefined, tone: CalloutTone, duration = 1.6): void {
    this.activeCallout = {
      id: this.calloutIdCounter++,
      label,
      sublabel,
      tone,
    };
    this.calloutTimer = duration;
  }

  private addScore(points: number): void {
    const surgeMult = this.sunSurgeActive ? 2 : 1;
    const added = Math.round(points * surgeMult);
    this.score += added;

    // Celebrate live medal promotions mid-flight!
    if (this.phase === 'playing') {
      const nextMedal = computeMedal(this.score, this.ringsPassed, this.mode);
      if (nextMedal !== this.previousMedal && nextMedal !== 'none') {
        this.previousMedal = nextMedal;
        const label =
          nextMedal === 'ace'
            ? 'ACE RANK!'
            : nextMedal === 'gold'
              ? 'GOLD RANK!'
              : nextMedal === 'silver'
                ? 'SILVER RANK!'
                : 'BRONZE RANK!';
        this.audio.playSectorUp();
        this.fx.emitRingBurst(this.playerPos, nextMedal === 'ace' ? '#fff3a8' : '#ffd56e');
        this.pushCallout(label, `${Math.floor(this.score).toLocaleString()} PTS`, 'best', 1.9);
      }
    }

    if (this.score > this.bestScore) {
      this.bestScore = this.score;
      const qualifiesNewBest =
        this.score > this.runBestStart &&
        this.runBestStart >= 1000 &&
        this.ringsPassed >= 2;
      if (qualifiesNewBest) {
        this.isNewBest = true;
        if (!this.newBestAnnounced && this.phase === 'playing') {
          this.newBestAnnounced = true;
          this.audio.playSectorUp();
          this.fx.emitRingBurst(this.playerPos, '#ffe478');
          this.pushCallout('NEW RECORD!', Math.floor(this.bestScore).toLocaleString(), 'best', 2.1);
        }
      }
    }
  }

  private advanceCombo(amount = 1): void {
    this.combo = Math.min(12, this.combo + amount);
    if (this.combo > this.bestCombo) {
      this.bestCombo = this.combo;
    }
    this.comboTimer = WORLD_CONSTANTS.COMBO_DURATION;
    this.sunSurgeActive = this.combo >= 8;
    if (this.sunSurgeActive && !this.wasSunSurge && this.phase === 'playing') {
      this.wasSunSurge = true;
      this.fovKick = Math.max(this.fovKick, 6.5);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.34);
      if (this.audio.playSunSurge) {
        this.audio.playSunSurge();
      } else {
        this.audio.playSectorUp();
      }
      this.fx.emitRingBurst(this.playerPos, '#ffd85e');
      this.pushCallout('SUNSURGE ×2', 'HYPERFLOW ACTIVE', 'best', 2.0);
    }
  }

  private computeBadges(): string[] {
    const out: string[] = [];
    if (this.ringsPassed >= WORLD_CONSTANTS.CAMPAIGN_RINGS && this.score >= 450000) out.push('SKY ACE');
    if (this.corsairsKilled >= 1) out.push('CORSAIR SLAYER');
    if (this.deflects >= 1) out.push('IRON DEFLECTOR');
    if (this.phase === 'victory' && this.hull === this.maxHull) out.push('UNSCATHED');
    if (this.bullseyes >= 2) out.push('SHARPSHOOTER');
    if (this.bestCombo >= 8) out.push('SURGE PILOT');
    if (this.grazes >= 3) out.push('DAREDEVIL');
    if (this.minesShattered >= 1) out.push('MINE BREAKER');
    if (this.shardsCollected >= 15) out.push('GOLD SEEKER');
    return out.slice(0, 4);
  }

  private onResize(): void {
    if (this.disposed) return;
    const width = Math.max(this.container.clientWidth, 1);
    const height = Math.max(this.container.clientHeight, 1);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    if (this.composer) {
      this.composer.setSize(width, height);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(width, height);
    }
    this.pauseNeedsRender = true;
  }

  private onKeyDown(e: KeyboardEvent): void {
    const code = e.code;
    const lowerKey = e.key.toLowerCase();
    const navKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
    if (navKeys.includes(code)) {
      e.preventDefault();
    }

    if (e.repeat) {
      return;
    }

    this.audio.unlock();

    if (code === 'KeyM' || lowerKey === 'm') {
      this.toggleMute();
      return;
    }

    if (code === 'KeyV' || lowerKey === 'v') {
      this.cycleCameraMode();
      return;
    }

    if (code === 'KeyF' || lowerKey === 'f') {
      this.photoFrozen = !this.photoFrozen;
      this.photoNeedsRender = true;
      return;
    }

    if (
      (code === 'KeyB' || lowerKey === 'b') &&
      (this.phase === 'title' || this.cameraMode === 'cinema' || this.photoFrozen)
    ) {
      this.cycleBiome();
      this.photoNeedsRender = true;
      return;
    }

    if (this.phase === 'title') {
      if (code === 'Enter' || code === 'Space') {
        this.startGame();
      }
      return;
    }

    if (this.phase === 'crashed') {
      if (code === 'KeyR' || lowerKey === 'r' || code === 'Enter' || code === 'Space') {
        this.restartGame();
      }
      return;
    }

    if (code === 'KeyP' || lowerKey === 'p' || code === 'Escape') {
      if (this.phase === 'playing') {
        this.pauseGame();
      } else if (this.phase === 'paused') {
        this.resumeGame();
      }
      return;
    }

    if (this.phase === 'paused') {
      if (code === 'KeyR') {
        this.restartGame();
      }
      return;
    }

    // Playing state
    if (code === 'KeyR') {
      this.restartGame();
      return;
    }

    if (code === 'KeyT') {
      this.cycleThrottle();
      return;
    }

    if (code === 'BracketLeft' || code === 'Minus') {
      this.setThrottle(this.throttle - 0.12);
      return;
    }

    if (code === 'BracketRight' || code === 'Equal') {
      this.setThrottle(this.throttle + 0.12);
      return;
    }

    if (code === 'KeyQ') {
      this.pendingRollDir = 1; // left roll (+Z CCW looking down -Z)
    } else if (code === 'KeyE' || code === 'KeyC') {
      this.pendingRollDir = -1; // right roll
    } else if (code === 'KeyA' || code === 'ArrowLeft') {
      const now = performance.now();
      if (now - this.lastTapLeft < 260) {
        this.pendingRollDir = 1;
      }
      this.lastTapLeft = now;
    } else if (code === 'KeyD' || code === 'ArrowRight') {
      const now = performance.now();
      if (now - this.lastTapRight < 260) {
        this.pendingRollDir = -1;
      }
      this.lastTapRight = now;
    }

    this.keys.add(code);
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private onPointerDown(e: PointerEvent): void {
    if (this.phase !== 'playing') return;
    this.audio.unlock();

    // Desktop mouse: LMB fires cannons, RMB boosts — steering follows cursor freely (no hold required!)
    if (e.pointerType === 'mouse') {
      if (e.button === 0) {
        this.mouseFire = true;
      } else if (e.button === 2) {
        this.mouseBoost = true;
      }
      this.updateMouseSteer(e);
      return;
    }

    if (this.activePointerId !== null) return; // keep steering finger dedicated during multi-touch!
    this.activePointerId = e.pointerId;
    this.pointerActive = true;
    this.pointerOriginX = e.clientX;
    this.pointerOriginY = e.clientY;
    this.pointerSteerX = 0;
    this.pointerSteerY = 0;
    if (this.stickEl && this.stickKnobEl) {
      this.stickEl.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`;
      this.stickKnobEl.style.transform = 'translate(-50%, -50%)';
      this.stickEl.classList.add('is-active');
    }
  }

  private onPointerMove(e: PointerEvent): void {
    if (this.phase !== 'playing') return;
    if (e.pointerType === 'mouse') {
      if (this.mouseSteerEnabled) {
        this.updateMouseSteer(e);
      }
      return;
    }
    if (!this.pointerActive || this.activePointerId !== e.pointerId) return;
    this.updatePointerSteer(e);
  }

  private onPointerUp(e: PointerEvent): void {
    if (e.pointerType === 'mouse') {
      if (e.button === 0) {
        this.mouseFire = false;
      } else if (e.button === 2) {
        this.mouseBoost = false;
      } else {
        this.mouseFire = false;
        this.mouseBoost = false;
      }
      return;
    }
    if (this.activePointerId !== null && e.pointerId !== this.activePointerId) return;
    this.activePointerId = null;
    this.pointerActive = false;
    this.pointerSteerX = 0;
    this.pointerSteerY = 0;
    if (this.stickEl) {
      this.stickEl.classList.remove('is-active');
    }
  }

  private onPointerLeave(): void {
    this.mouseActive = false;
    this.mouseSteerX = 0;
    this.mouseSteerY = 0;
  }

  private onWheel(e: WheelEvent): void {
    if (this.phase !== 'playing') return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.08 : -0.08;
    this.setThrottle(this.throttle + delta);
  }

  private onContextMenu(e: MouseEvent): void {
    if (this.phase === 'playing') {
      e.preventDefault();
    }
  }

  private updateMouseSteer(e: PointerEvent): void {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    // Map cursor relative to screen center, reaching full authority at ~86% of half-viewport
    const rawX = ((e.clientX / w) - 0.5) * 2 / 0.86;
    const rawY = ((e.clientY / h) - 0.5) * 2 / 0.86;
    const dist = Math.hypot(rawX, rawY);
    const deadzone = 0.065;

    this.mouseActive = true;
    if (dist <= deadzone) {
      this.mouseSteerX = 0;
      this.mouseSteerY = 0;
      return;
    }

    const clampedDist = Math.min(dist, 1);
    const magNorm = (clampedDist - deadzone) / (1 - deadzone);
    // Progressive precision curve: calm micro-aim near center, snappy hard banks near edges
    const curved = Math.pow(magNorm, 1.32);
    const nx = rawX / Math.max(dist, 0.0001);
    const ny = rawY / Math.max(dist, 0.0001);

    this.mouseSteerX = clamp(nx * curved, -1, 1);
    this.mouseSteerY = clamp(-ny * curved, -1, 1);
  }

  private updatePointerSteer(e: PointerEvent): void {
    const maxRadius = 56;
    const dx = e.clientX - this.pointerOriginX;
    const dy = e.clientY - this.pointerOriginY;
    const dist = Math.hypot(dx, dy);
    const deadzone = 5;

    if (dist < deadzone) {
      this.pointerSteerX = 0;
      this.pointerSteerY = 0;
      if (this.stickKnobEl) {
        this.stickKnobEl.style.transform = 'translate(-50%, -50%)';
      }
      return;
    }

    const clampedDist = Math.min(dist, maxRadius);
    const nx = dx / Math.max(dist, 0.0001);
    const ny = dy / Math.max(dist, 0.0001);
    const mag = (clampedDist - deadzone) / (maxRadius - deadzone);

    this.pointerSteerX = clamp(nx * mag, -1, 1);
    this.pointerSteerY = clamp(-ny * mag, -1, 1);

    if (this.stickKnobEl && e.pointerType !== 'mouse') {
      const kx = nx * clampedDist;
      const ky = ny * clampedDist;
      this.stickKnobEl.style.transform = `translate(calc(-50% + ${kx.toFixed(1)}px), calc(-50% + ${ky.toFixed(1)}px))`;
    }
  }

  private readPlayerSteering(): { steerX: number; steerY: number; boost: boolean; brake: boolean } {
    let sx = 0;
    let sy = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) sx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) sx += 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) sy += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) sy -= 1;

    if (sx === 0 && sy === 0) {
      if (this.pointerActive) {
        sx = this.pointerSteerX;
        sy = this.pointerSteerY;
      } else if (this.mouseSteerEnabled && this.mouseActive) {
        sx = this.mouseSteerX;
        sy = this.mouseSteerY;
      }
    }

    if (this.invertY) {
      sy = -sy;
    }

    const boost =
      this.keys.has('ShiftLeft') ||
      this.keys.has('ShiftRight') ||
      this.keys.has('Space') ||
      this.mouseBoost ||
      this.touchBoost;

    const brake =
      this.keys.has('ControlLeft') ||
      this.keys.has('ControlRight') ||
      this.keys.has('AltLeft') ||
      this.keys.has('AltRight');

    return { steerX: clamp(sx, -1, 1), steerY: clamp(sy, -1, 1), boost, brake };
  }

  private tick(timestamp: number): void {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((ts) => this.tick(ts));

    const rawDt = Math.min((timestamp - this.lastTimestamp) / 1000, 0.05);
    this.lastTimestamp = timestamp;
    if (rawDt <= 0) return;

    // FPS tracking
    this.fpsSamples++;
    this.fpsTimer += rawDt;
    if (this.fpsTimer >= 0.5) {
      this.currentFps = Math.round(this.fpsSamples / this.fpsTimer);
      this.fpsSamples = 0;
      this.fpsTimer = 0;
    }

    if (this.photoFrozen) {
      if (this.photoNeedsRender) {
        this.photoNeedsRender = false;
        this.renderFrame();
      }
      return;
    }

    if (this.phase === 'paused') {
      this.audio.updateFlight(rawDt, false, 0, false, false, true);
      if (this.pauseNeedsRender) {
        this.pauseNeedsRender = false;
        this.renderFrame();
      }
      return;
    }
    this.pauseNeedsRender = true;

    // Dramatic freeze-frame hitstop
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      this.shakeIntensity = Math.max(0, this.shakeIntensity - rawDt * 1.4);
      this.updateCamera(rawDt * 0.25);
      this.renderFrame();
      return;
    }

    this.elapsed += rawDt;

    if (this.calloutTimer > 0) {
      this.calloutTimer -= rawDt;
      if (this.calloutTimer <= 0) {
        this.activeCallout = null;
      }
    }

    if (this.splitDisplayTimer > 0) {
      this.splitDisplayTimer -= rawDt;
      if (this.splitDisplayTimer <= 0 && this.phase !== 'victory') {
        this.splitDelta = null;
        this.splitLabel = null;
      }
    }

    if (this.phase === 'title') {
      this.stepAutopilot(rawDt);
    } else if (this.phase === 'playing') {
      this.stepPlaying(rawDt);
    } else if (this.phase === 'crashed') {
      this.stepCrashed(rawDt);
    } else if (this.phase === 'victory') {
      this.stepVictory(rawDt);
    }

    this.renderFrame();

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 0.04) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private stepAutopilot(dt: number): void {
    this.prevPlayerPos.copy(this.playerPos);

    // Gracefully follow upcoming corridor waypoint with scenic weaving
    const targetZ = this.playerPos.z - 52;
    this.world.sampleCorridorPoint(targetZ, this.tmpVecA);
    const swayX = Math.sin(this.elapsed * 0.55) * 9;
    const swayY = Math.cos(this.elapsed * 0.42) * 3.5;

    const dx = this.tmpVecA.x + swayX - this.playerPos.x;
    const dy = this.tmpVecA.y + swayY - this.playerPos.y;

    const steerX = clamp(dx * 0.05, -0.85, 0.85);
    const steerY = clamp(dy * 0.06, -0.55, 0.55);

    this.steerSmoothX = damp(this.steerSmoothX, steerX, 3.8, dt);
    this.steerSmoothY = damp(this.steerSmoothY, steerY, 3.8, dt);

    this.speed = damp(this.speed, 44, 1.8, dt);
    this.yaw = damp(this.yaw, clamp(-dx * 0.012, -0.45, 0.45), 3.0, dt);
    this.pitch = damp(this.pitch, clamp(dy * 0.014, -0.28, 0.28), 3.0, dt);
    this.bank = damp(this.bank, -this.steerSmoothX * 0.62, 4.2, dt);

    this.forwardEuler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.tmpForward.set(0, 0, -1).applyEuler(this.forwardEuler).normalize();
    this.velocity.copy(this.tmpForward).multiplyScalar(this.speed);
    this.playerPos.addScaledVector(this.velocity, dt);
    this.playerPos.y = clamp(this.playerPos.y, WORLD_CONSTANTS.OCEAN_Y + 24, WORLD_CONSTANTS.CEILING_Y - 12);

    this.aircraft.root.position.copy(this.playerPos);
    this.aircraft.root.rotation.set(this.pitch, this.yaw, this.bank, 'YXZ');

    const speedRatio = (this.speed - WORLD_CONSTANTS.MIN_SPEED) / (WORLD_CONSTANTS.BOOST_SPEED - WORLD_CONSTANTS.MIN_SPEED);
    this.aircraft.update(dt, this.elapsed, this.steerSmoothX, this.steerSmoothY, speedRatio, false, false, 0);
    this.world.update(dt, this.elapsed, this.playerPos.z);
    this.environment.update(dt, this.elapsed, this.playerPos);
    this.fx.setCinemaMode?.(this.cameraMode === 'cinema');
    this.fx.update(dt, this.elapsed, this.playerPos, speedRatio, false, false);
    this.audio.updateFlight(dt, false, speedRatio * 0.4, false, false, false);
    this.updateCamera(dt);
  }

  private stepPlaying(dt: number): void {
    this.prevPlayerPos.copy(this.playerPos);
    this.flightElapsed += dt;

    let input = this.readPlayerSteering();
    if (this.showcaseAutopilot) {
      // Real-physics autopilot steering cleanly through the tightened 9.0m Ring Gates with mine & spire avoidance
      let nextRing = null;
      for (const r of this.world.rings) {
        if (!r.passed && r.pos.z < this.playerPos.z + 1) {
          if (!nextRing || r.pos.z > nextRing.pos.z) {
            nextRing = r;
          }
        }
      }
      let sx = 0;
      let sy = 0;
      const ringDistZ = nextRing ? this.playerPos.z - nextRing.pos.z : 999;
      if (nextRing) {
        const dz = Math.max(8, ringDistZ);
        const dx = nextRing.pos.x - this.playerPos.x;
        const dy = nextRing.pos.y - this.playerPos.y;
        const desiredYaw = Math.atan2(dx, dz);
        const desiredPitch = Math.atan2(dy, Math.hypot(dx, dz));
        sx = clamp(desiredYaw / 0.72, -0.98, 0.98);
        sy = clamp(desiredPitch / 0.58, -0.88, 0.88);
      } else {
        this.world.sampleCorridorPoint(this.playerPos.z - 55, this.tmpVecA);
        const dx = this.tmpVecA.x - this.playerPos.x;
        const dy = this.tmpVecA.y - this.playerPos.y;
        sx = clamp(dx * 0.055, -0.78, 0.78);
        sy = clamp(dy * 0.06, -0.62, 0.62);
      }

      // Smooth repulsion from active sky-mines ahead (dz < 80)
      for (const mine of this.world.mines) {
        if (mine.destroyed) continue;
        const dz = this.playerPos.z - mine.pos.z;
        if (dz > -2 && dz < 80) {
          const mx = mine.pos.x - this.playerPos.x;
          const my = mine.pos.y - this.playerPos.y;
          const latDist = Math.hypot(mx, my);
          const safeDist = mine.radius + 11.5;
          if (latDist < safeDist) {
            const zWeight = 1 - Math.max(0, dz) / 80;
            const lWeight = 1 - latDist / safeDist;
            const behindGateScale = nextRing && dz > ringDistZ + 8 && dz > 28 ? 0.35 : 1.0;
            const weight = zWeight * (0.35 + 0.65 * lWeight) * behindGateScale;
            const inv = latDist > 0.05 ? 1 / latDist : 0;
            let rx = inv > 0 ? -mx * inv : (this.playerPos.x >= 0 ? -1 : 1);
            const ry = inv > 0 ? -my * inv : 0.45;
            if (Math.abs(rx) < 0.28) rx = mx >= 0 ? -0.78 : 0.78;
            sx = clamp(sx + rx * weight * 1.9, -1, 1);
            sy = clamp(sy + ry * weight * 1.05, -0.92, 0.92);
            if (dz > 0 && dz < 22 && latDist < mine.radius + 5.2 && this.rollCooldownTimer <= 0) {
              this.pendingRollDir = mx >= 0 ? -1 : 1;
            }
          }
        }
      }

      // Smooth repulsion from nearby spire, arch, bridge & island colliders
      const lookDist = Math.min(36, Math.max(12, this.speed * 0.55));
      this.tmpVecB.set(
        this.playerPos.x + Math.sin(-this.yaw) * lookDist,
        this.playerPos.y + Math.sin(this.pitch) * lookDist,
        this.playerPos.z - lookDist,
      );
      const safeMargin = 14.5;
      for (const col of this.world.colliders) {
        const colDz = this.playerPos.z - col.pos.z;
        if (colDz < -(col.radius + 10) || colDz > 95) continue;
        const distNow = this.distanceToCollider(col, this.playerPos, this.tmpVecA);
        const distLook = this.distanceToCollider(col, this.tmpVecB, this.tmpClosest);
        const useNow = distNow <= distLook;
        const dist = useNow ? distNow : distLook;
        if (dist >= safeMargin) continue;

        const probe = useNow ? this.playerPos : this.tmpVecB;
        const closest = useNow ? this.tmpVecA : this.tmpClosest;
        let nx = probe.x - closest.x;
        let ny = probe.y - closest.y;
        const nLen = Math.hypot(nx, ny);
        if (nLen > 0.05) {
          nx /= nLen;
          ny /= nLen;
        } else {
          nx = this.playerPos.x >= col.pos.x ? 0.9 : -0.9;
          ny = 0.4;
        }
        // Favor lateral clearing around tall cylindrical limestone spires
        if (col.kind === 'cylinder' || col.label === 'spire') {
          const sideSign = probe.x >= col.pos.x ? 1 : -1;
          nx = Math.abs(nx) < 0.6 ? sideSign * 0.85 : nx;
          ny *= 0.45;
        }
        const prox = clamp(1 - dist / safeMargin, 0, 1);
        const zFactor = clamp(1 - Math.max(0, colDz) / 95, 0.25, 1);
        const behindGateScale = nextRing && colDz > ringDistZ + 12 && distNow > 9 ? 0.35 : 1.0;
        const urgency = distNow < 7.5 ? 2.4 : 1.65;
        const push = prox * (0.35 + 0.65 * zFactor) * behindGateScale * urgency;
        sx = clamp(sx + nx * push, -1, 1);
        sy = clamp(sy + ny * push * 0.9, -0.92, 0.92);
      }

      // Soft sea-level & ceiling cushions so showcase flight stays photogenic and clear
      if (this.playerPos.y < WORLD_CONSTANTS.MIN_FLIGHT_Y + 9) {
        const floorWeight = clamp((WORLD_CONSTANTS.MIN_FLIGHT_Y + 9 - this.playerPos.y) / 9, 0, 1);
        sy = clamp(sy + floorWeight * 0.9, -0.92, 0.92);
      } else if (this.playerPos.y > WORLD_CONSTANTS.CEILING_Y - 16) {
        const ceilWeight = clamp((this.playerPos.y - (WORLD_CONSTANTS.CEILING_Y - 16)) / 16, 0, 1);
        sy = clamp(sy - ceilWeight * 0.85, -0.92, 0.92);
      }

      input = { steerX: sx, steerY: sy, boost: input.boost || this.touchBoost, brake: false };
    }
    this.isBraking = input.brake;
    this.steerSmoothX = damp(this.steerSmoothX, input.steerX, 13.0, dt);
    this.steerSmoothY = damp(this.steerSmoothY, input.steerY, 13.0, dt);

    // Barrel roll state
    this.rollCooldownTimer = Math.max(0, this.rollCooldownTimer - dt);
    if (this.pendingRollDir !== 0) {
      if (this.rollTimer <= 0 && this.rollCooldownTimer <= 0) {
        this.rollDir = this.pendingRollDir;
        this.rollTimer = ROLL_DURATION;
        this.rollCooldownTimer = ROLL_COOLDOWN;
        this.speed = Math.min(WORLD_CONSTANTS.BOOST_SPEED, this.speed + 8);
        this.audio.playRoll();
        this.forwardEuler.set(this.pitch, this.yaw, 0, 'YXZ');
        this.tmpForward.set(0, 0, -1).applyEuler(this.forwardEuler).normalize();
        this.fx.emitRollShockwave(this.playerPos, this.tmpForward);
      }
      this.pendingRollDir = 0;
    }

    const isRolling = this.rollTimer > 0;
    let rollVisualAngle = 0;
    if (isRolling) {
      this.rollTimer = Math.max(0, this.rollTimer - dt);
      const t = 1 - this.rollTimer / ROLL_DURATION;
      // Smooth ease-in-out 360° barrel roll
      const eased = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      rollVisualAngle = eased * Math.PI * 2 * this.rollDir;
    }

    // Boost energy management + Dive-Slingshot kinetic energy reward!
    const canBoost = input.boost && (this.isBoosting ? this.boostEnergy > 0.02 : this.boostEnergy > 0.14);
    this.isBoosting = canBoost;
    if (this.isBoosting) {
      this.boostEnergy = Math.max(0, this.boostEnergy - dt * 0.34);
      if (!this.wasBoosting) {
        this.audio.playBoostStart();
        this.fovKick = Math.max(this.fovKick, 4.2);
        this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
      }
    } else {
      // Passive recharge, faster when diving!
      const diveBonus = this.pitch < -0.05 ? Math.abs(this.pitch) * 0.32 : 0;
      this.boostEnergy = Math.min(1, this.boostEnergy + dt * (0.09 + diveBonus));
    }
    this.wasBoosting = this.isBoosting;

    // Dive-to-Slingshot mechanic: dive to charge, pull up to explode skyward!
    if (this.pitch < -0.18) {
      this.diveCharge = Math.min(1, this.diveCharge + dt * Math.abs(this.pitch) * 2.1);
    } else if (this.pitch > 0.06 && this.diveCharge >= 0.65) {
      this.diveCharge = 0;
      this.speed = Math.min(WORLD_CONSTANTS.BOOST_SPEED, this.speed + 30);
      this.boostEnergy = Math.min(1, this.boostEnergy + 0.36);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.032);
      this.fovKick = Math.max(this.fovKick, 7.2);
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.32);
      this.advanceCombo(1);
      const pts = 350 * this.combo;
      this.addScore(pts);
      this.audio.playBoostStart();
      this.forwardEuler.set(this.pitch, this.yaw, 0, 'YXZ');
      this.tmpForward.set(0, 0, -1).applyEuler(this.forwardEuler).normalize();
      this.fx.emitRollShockwave(this.playerPos, this.tmpForward);
      this.pushCallout('SLINGSHOT!', `+${(pts * (this.sunSurgeActive ? 2 : 1)).toLocaleString()}`, 'roll', 1.35);
    } else {
      this.diveCharge = Math.max(0, this.diveCharge - dt * 0.42);
    }

    // Smooth, crisp yaw / pitch / bank flight model
    const maxYaw = 0.78;
    const maxPitch = 0.62;
    const targetYaw = -this.steerSmoothX * maxYaw;
    const targetPitch = this.steerSmoothY * maxPitch;
    const targetBank = -this.steerSmoothX * 0.96;

    this.yaw = damp(this.yaw, targetYaw, 7.4, dt);
    this.pitch = damp(this.pitch, targetPitch, 7.4, dt);
    this.bank = damp(this.bank, targetBank, 9.6, dt);

    // Real analog throttle (scroll / T / [ ]) + hold Ctrl/Alt airbrake + boost surge!
    const sectorSpeedBonus = Math.min(18, (this.sector - 1) * 3.8);
    const effectiveThrottle = this.isBraking ? 0.08 : this.throttle;
    const cruiseTarget =
      WORLD_CONSTANTS.MIN_SPEED +
      (84 - WORLD_CONSTANTS.MIN_SPEED) * effectiveThrottle +
      sectorSpeedBonus * 0.45;
    const energyTarget = this.isBoosting
      ? WORLD_CONSTANTS.BOOST_SPEED
      : cruiseTarget - Math.sin(this.pitch) * 26;

    this.speed = damp(
      this.speed,
      clamp(energyTarget, WORLD_CONSTANTS.MIN_SPEED, WORLD_CONSTANTS.BOOST_SPEED),
      this.isBoosting ? 4.8 : this.isBraking ? 4.2 : 3.0,
      dt,
    );

    // Move along aircraft forward vector
    this.forwardEuler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.tmpForward.set(0, 0, -1).applyEuler(this.forwardEuler).normalize();
    this.velocity.copy(this.tmpForward).multiplyScalar(this.speed);

    // Soft lateral & ceiling wind guardrails (feels natural, never slams an invisible wall)
    const boundaryMargin = WORLD_CONSTANTS.BOUNDARY_X - 20;
    if (Math.abs(this.playerPos.x) > boundaryMargin) {
      const pushDir = this.playerPos.x > 0 ? -1 : 1;
      const excess = (Math.abs(this.playerPos.x) - boundaryMargin) / 20;
      this.velocity.x += pushDir * excess * 48;
    }
    if (this.playerPos.y > WORLD_CONSTANTS.CEILING_Y - 12) {
      const excess = (this.playerPos.y - (WORLD_CONSTANTS.CEILING_Y - 12)) / 12;
      this.velocity.y -= excess * 28;
    }

    // Apply thermal updraft lift if inside column
    this.inThermal = false;
    for (const thermal of this.world.thermals) {
      if (this.playerPos.y >= thermal.bottomY - 6 && this.playerPos.y <= thermal.topY + 10) {
        const dx = this.playerPos.x - thermal.pos.x;
        const dz = this.playerPos.z - thermal.pos.z;
        if (dx * dx + dz * dz <= thermal.radius * thermal.radius) {
          this.inThermal = true;
          this.velocity.y += 28;
          this.boostEnergy = Math.min(1, this.boostEnergy + dt * 0.25);
          this.speed = Math.min(WORLD_CONSTANTS.BOOST_SPEED, this.speed + dt * 10);
          break;
        }
      }
    }
    if (this.inThermal && !this.wasInThermal) {
      this.audio.playThermalEnter();
      this.fx.emitThermalBurst(this.playerPos);
      this.addScore(150 * this.combo);
      this.pushCallout('THERMAL LIFT', `+${150 * this.combo}`, 'thermal', 1.3);
    }
    this.wasInThermal = this.inThermal;

    this.playerPos.addScaledVector(this.velocity, dt);
    this.playerPos.x = clamp(this.playerPos.x, -WORLD_CONSTANTS.BOUNDARY_X - 8, WORLD_CONSTANTS.BOUNDARY_X + 8);
    this.playerPos.y = Math.min(this.playerPos.y, WORLD_CONSTANTS.CEILING_Y + 4);

    // Distance & passive flight score
    const stepDist = Math.max(0, this.prevPlayerPos.z - this.playerPos.z);
    this.distance += stepDist;
    this.addScore(stepDist * 0.28 * this.combo * (this.isBoosting ? 1.4 : 1));

    // Combo decay
    if (this.combo > 1) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) {
        this.combo = 1;
        this.comboTimer = 0;
        this.sunSurgeActive = false;
        this.wasSunSurge = false;
      }
    }

    if (this.shardStreakTimer > 0) {
      this.shardStreakTimer -= dt;
      if (this.shardStreakTimer <= 0) {
        this.shardStreak = 0;
      }
    }

    // Pulse decay
    this.grazePulse = Math.max(0, this.grazePulse - dt * 1.9);
    this.grazeCooldown = Math.max(0, this.grazeCooldown - dt);
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 2.1);
    this.fovKick = Math.max(0, this.fovKick - dt * 11.5);

    // Subtle radiant bloom swell during SUNSURGE hyperflow (strictly restrained for zero whiteout)
    if (this.bloomPass) {
      const targetBloom = this.sunSurgeActive ? 0.21 : this.isBoosting ? 0.17 : 0.14;
      this.bloomPass.strength = damp(this.bloomPass.strength, targetBloom, 4.0, dt);
    }

    if (this.iblRefreshTimer > 0) {
      this.iblRefreshTimer -= dt;
      if (this.iblRefreshTimer <= 0) {
        this.environment.refreshEnvironmentMap(this.renderer);
      }
    }

    // Ocean crash check
    if (this.playerPos.y <= WORLD_CONSTANTS.OCEAN_Y + 1.4) {
      this.playerPos.y = WORLD_CONSTANTS.OCEAN_Y + 1.4;
      this.triggerCrash('Skimmed the sunlit sea');
      return;
    }

    // Update world systems before checking world interactions
    this.world.update(dt, this.elapsed, this.playerPos.z);

    // Check rings, shards, mines, colliders & grazes
    this.checkRings();
    this.checkShards(dt);
    this.checkMines(isRolling);
    this.checkColliders(isRolling);

    if (this.phase !== 'playing') return;

    // Update visuals before combat so twin cannon origins & camera lock match exact pose
    this.aircraft.root.position.copy(this.playerPos);
    this.aircraft.root.rotation.set(this.pitch, this.yaw, this.bank + rollVisualAngle, 'YXZ');

    // Update aerial combat & sky-pirate enemy waves
    this.hullInvulnTimer = Math.max(0, this.hullInvulnTimer - dt);
    const isFiring =
      this.touchFire ||
      this.mouseFire ||
      this.keys.has('KeyJ') ||
      this.keys.has('KeyZ') ||
      this.keys.has('Enter');
    this.forwardEuler.set(this.pitch, this.yaw, 0, 'YXZ');
    this.tmpForward.set(0, 0, -1).applyEuler(this.forwardEuler).normalize();
    const combatRes = this.combat.update(dt, this.elapsed, {
      playerPos: this.playerPos,
      playerForward: this.tmpForward,
      playerQuat: this.aircraft.root.quaternion,
      playerSpeed: this.speed,
      camera: this.camera,
      isPlaying: true,
      isFiring,
      isRolling,
      sector: this.sector,
      sampleCorridorPoint: (z, out) => this.world.sampleCorridorPoint(z, out),
      allowWaves: true,
    });
    this.wave = combatRes.waveNumber;
    this.enemiesAlive = combatRes.enemiesAlive;
    this.incomingShot = combatRes.hasIncomingShot;
    if (combatRes.lockTarget) {
      this.lockActive = true;
      this.lockX = combatRes.lockTarget.x;
      this.lockY = combatRes.lockTarget.y;
      this.lockHpRatio = combatRes.lockTarget.hpRatio;
    } else {
      this.lockActive = false;
      this.lockHpRatio = 0;
    }
    if (combatRes.waveSpawned) {
      this.audio.playWaveAlert?.();
      this.pushCallout(
        `WAVE ${combatRes.waveNumber}`,
        combatRes.waveNumber >= 3 ? 'CORSAIR INBOUND' : 'SKY-PIRATES',
        'sector',
        1.75,
      );
    }
    if (combatRes.playerFired) {
      this.audio.playCannon?.();
    }
    if (combatRes.enemyCharging) {
      this.audio.playEnemyCharge?.();
    }
    if (combatRes.hits > 0 && combatRes.kills === 0) {
      this.audio.playEnemyHit?.();
    }
    for (const ev of combatRes.scoreEvents) {
      if (ev.isKill) {
        this.kills++;
        if (ev.isLeader || ev.kind === 'corsair') {
          this.corsairsKilled++;
        }
        this.advanceCombo(1);
        const pts = ev.points * this.combo;
        this.addScore(pts);
        this.boostEnergy = Math.min(1, this.boostEnergy + (ev.isLeader ? 0.45 : 0.16));
        this.audio.playEnemyKill?.(ev.isLeader);
        this.audioEvents.push({ t: this.flightElapsed, type: 'shard', arg: this.combo });
        this.fx.emitRingBurst(ev.pos, ev.isLeader ? '#ff9d3b' : '#ffd85e');
        if (ev.isLeader) {
          this.hull = Math.min(this.maxHull, this.hull + 1);
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.042);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.46);
          this.fovKick = Math.max(this.fovKick, 6.0);
          this.pushCallout(
            'CORSAIR DOWN!',
            `+${(pts * (this.sunSurgeActive ? 2 : 1)).toLocaleString('en-US')} · +1 AEGIS`,
            'best',
            1.8,
          );
        } else {
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.022);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.22);
          this.pushCallout(
            ev.kind === 'lantern' ? 'STRIKER KO' : 'SCOUT KO',
            `+${(pts * (this.sunSurgeActive ? 2 : 1)).toLocaleString('en-US')}`,
            'ring',
            1.0,
          );
        }
      } else {
        this.addScore(ev.points);
      }
    }
    if (combatRes.deflected > 0) {
      this.deflects += combatRes.deflected;
      this.advanceCombo(1);
      const dPts = 600 * this.combo;
      this.addScore(dPts);
      this.boostEnergy = Math.min(1, this.boostEnergy + 0.18);
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.026);
      this.audio.playEnemyDeflect?.();
      this.pushCallout(
        'DEFLECT!',
        `+${(dPts * (this.sunSurgeActive ? 2 : 1)).toLocaleString('en-US')}`,
        'roll',
        1.2,
      );
    }
    if (combatRes.enemyGrazed > 0 && this.grazeCooldown <= 0) {
      this.triggerGraze(this.playerPos);
    }
    if (combatRes.playerDamaged > 0 && this.hullInvulnTimer <= 0 && !isRolling) {
      this.hull = Math.max(0, this.hull - combatRes.playerDamaged);
      this.hullInvulnTimer = 0.9;
      this.shakeIntensity = Math.max(this.shakeIntensity, 0.52);
      this.audio.playHullHit?.();
      if (this.hull <= 0) {
        this.triggerCrash('Shot down by sky-pirates');
        return;
      }
      this.pushCallout('AEGIS HIT', `${this.hull}/${this.maxHull} LEFT`, 'graze', 1.15);
    }

    const speedRatio = clamp(
      (this.speed - WORLD_CONSTANTS.MIN_SPEED) / (WORLD_CONSTANTS.BOOST_SPEED - WORLD_CONSTANTS.MIN_SPEED),
      0,
      1,
    );

    this.aircraft.setDiveCharge?.(this.diveCharge);
    this.aircraft.update(
      dt,
      this.elapsed,
      this.steerSmoothX,
      this.steerSmoothY,
      speedRatio,
      this.isBoosting,
      isRolling,
      this.grazePulse,
    );
    this.environment.update(dt, this.elapsed, this.playerPos);
    this.fx.setCinemaMode?.(this.cameraMode === 'cinema');
    this.fx.update(dt, this.elapsed, this.playerPos, speedRatio, this.isBoosting, this.inThermal);
    this.audio.setDiveCharge?.(this.diveCharge);
    this.audio.updateFlight(dt, true, speedRatio, this.isBoosting, this.inThermal, false);
    this.updateCamera(dt);
  }

  private stepCrashed(dt: number): void {
    this.crashOrbitTime += dt;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4);
    this.world.update(dt, this.elapsed, this.playerPos.z);
    this.environment.update(dt, this.elapsed, this.playerPos);
    this.fx.setCinemaMode?.(this.cameraMode === 'cinema');
    this.fx.update(dt, this.elapsed, this.playerPos, 0, false, false);
    this.audio.updateFlight(dt, false, 0, false, false, false);

    // Dramatic slow orbiting aftermath camera
    const angle = this.crashOrbitTime * 0.42;
    const radius = 26;
    this.tmpCamTarget.set(
      this.playerPos.x + Math.sin(angle) * radius,
      Math.max(WORLD_CONSTANTS.OCEAN_Y + 8, this.playerPos.y + 9),
      this.playerPos.z + Math.cos(angle) * radius,
    );
    this.camCurrentPos.lerp(this.tmpCamTarget, 1 - Math.exp(-3.2 * dt));
    this.camCurrentLook.lerp(this.playerPos, 1 - Math.exp(-5.0 * dt));
    this.camera.position.copy(this.camCurrentPos);
    if (this.shakeIntensity > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shakeIntensity * 2.2;
      this.camera.position.y += (Math.random() - 0.5) * this.shakeIntensity * 2.2;
    }
    this.camera.lookAt(this.camCurrentLook);
  }

  private stepVictory(dt: number): void {
    this.victoryOrbitTime += dt;
    this.shakeIntensity = Math.max(0, this.shakeIntensity - dt * 1.4);

    // Gentle triumphant soaring glide while camera circles in golden celebration
    this.speed = damp(this.speed, 40, 2.0, dt);
    this.bank = damp(this.bank, Math.sin(this.victoryOrbitTime * 0.6) * 0.25, 2.5, dt);
    this.pitch = damp(this.pitch, 0.06, 2.5, dt);
    this.forwardEuler.set(this.pitch, 0, 0, 'YXZ');
    this.tmpForward.set(0, 0, -1).applyEuler(this.forwardEuler).normalize();
    this.playerPos.addScaledVector(this.tmpForward, this.speed * dt);
    this.aircraft.root.position.copy(this.playerPos);
    this.aircraft.root.rotation.set(this.pitch, 0, this.bank, 'YXZ');

    const speedRatio = clamp(
      (this.speed - WORLD_CONSTANTS.MIN_SPEED) / (WORLD_CONSTANTS.BOOST_SPEED - WORLD_CONSTANTS.MIN_SPEED),
      0,
      1,
    );
    this.aircraft.update(dt, this.elapsed, 0, 0, speedRatio, false, false, 0.5);
    this.world.update(dt, this.elapsed, this.playerPos.z);
    // Keep all mines hidden during victory orbit so no red spike slashes across the victory card
    for (const mine of this.world.mines) {
      mine.mesh.visible = false;
    }
    this.environment.update(dt, this.elapsed, this.playerPos);
    this.fx.setCinemaMode?.(this.cameraMode === 'cinema');
    this.fx.update(dt, this.elapsed, this.playerPos, speedRatio, false, true);
    this.audio.updateFlight(dt, false, 0.35, false, true, false);

    const orbit = this.victoryOrbitTime * 0.42 + Math.PI * 0.72;
    this.tmpCamTarget.set(
      this.playerPos.x + Math.sin(orbit) * 14.8,
      this.playerPos.y + 4.4 + Math.sin(orbit * 1.1) * 1.4,
      this.playerPos.z + Math.cos(orbit) * 14.2,
    );
    // Push celebratory orbit camera cleanly clear of cliffs/spires (pull closer/higher if obstructed)
    for (const col of this.world.colliders) {
      const dist = this.distanceToCollider(col, this.tmpCamTarget, this.tmpClosest);
      if (dist < 9.0) {
        this.tmpVecC.subVectors(this.tmpCamTarget, this.tmpClosest);
        if (this.tmpVecC.lengthSq() < 0.001) {
          this.tmpVecC.set(0, 1, 0);
        } else {
          this.tmpVecC.normalize();
        }
        this.tmpCamTarget.addScaledVector(this.tmpVecC, 9.0 - dist);
        // Also nudge slightly closer & higher toward player to avoid backing into another cliff
        this.tmpCamTarget.lerp(this.playerPos, 0.25);
        this.tmpCamTarget.y = Math.max(this.tmpCamTarget.y, this.playerPos.y + 5.2);
      }
    }
    this.tmpCamTarget.y = Math.max(WORLD_CONSTANTS.OCEAN_Y + 14, this.tmpCamTarget.y);
    this.camCurrentPos.lerp(this.tmpCamTarget, 1 - Math.exp(-3.8 * dt));
    this.camCurrentLook.lerp(this.playerPos, 1 - Math.exp(-5.2 * dt));
    this.camera.position.copy(this.camCurrentPos);
    this.camera.lookAt(this.camCurrentLook);
    this.ensureFiniteCamera();
  }

  private recordSectorSplit(completedSector: number): void {
    const idx = Math.max(0, Math.min(2, completedSector - 1));
    const currentTime = this.flightElapsed;
    this.runSplits[idx] = currentTime;
    const storedPb = this.personalBestSplits[idx] ?? 0;
    const refTime = storedPb > 0 ? storedPb : (PAR_SPLITS[idx] ?? currentTime);
    this.splitDelta = Number((currentTime - refTime).toFixed(2));
    this.splitLabel = storedPb > 0 ? `S${completedSector} vs PB` : `S${completedSector} vs PAR`;
    this.splitDisplayTimer = 3.2;
    this.audio.playSplitDelta?.(this.splitDelta <= 0);
  }

  private triggerVictory(): void {
    this.phase = 'victory';
    this.victoryOrbitTime = 0;
    this.showcaseAutopilot = false;
    this.mineWarning = 0;
    this.keys.clear();
    this.activePointerId = null;
    this.pointerActive = false;
    this.mouseActive = false;
    this.mouseSteerX = 0;
    this.mouseSteerY = 0;
    this.mouseBoost = false;
    this.isBraking = false;
    this.touchBoost = false;
    this.touchFire = false;
    this.mouseFire = false;
    this.incomingShot = false;
    this.lockActive = false;
    this.combat.reset();
    this.combat.setVisible(false);
    if (this.stickEl) this.stickEl.classList.remove('is-active');
    for (const mine of this.world.mines) {
      mine.mesh.visible = false;
    }
    // Record final sector split and persist any new PB sector splits
    this.recordSectorSplit(3);
    let splitsUpdated = false;
    const nextPb = [...this.personalBestSplits];
    for (let i = 0; i < 3; i++) {
      const rt = this.runSplits[i];
      if (typeof rt === 'number' && rt > 0 && (!nextPb[i] || rt < nextPb[i])) {
        nextPb[i] = Number(rt.toFixed(2));
        splitsUpdated = true;
      }
    }
    if (splitsUpdated) {
      this.personalBestSplits = nextPb;
      writeStoredSplits(nextPb);
    }
    this.addScore(5000);
    this.audio.playSectorUp();
    this.audioEvents.push({ t: this.flightElapsed, type: 'victory' });
    this.fx.emitRingBurst(this.playerPos, '#ffe478');
    this.pushCallout(
      'SKY CROWNED!',
      `ALL ${WORLD_CONSTANTS.CAMPAIGN_RINGS} GATES CLEARED`,
      'best',
      3.2,
    );
    if (this.bestScore > this.runBestStart) {
      writeStoredBest(this.bestScore);
    }
    this.emitHud();
  }

  private checkRings(): void {
    for (const ring of this.world.rings) {
      if (ring.passed) continue;
      // Check crossing the ring's Z plane (or being right inside it)
      const prevDz = this.prevPlayerPos.z - ring.pos.z;
      const currDz = this.playerPos.z - ring.pos.z;
      if (prevDz >= -2.5 && currDz <= 2.5) {
        const t = Math.abs(prevDz - currDz) > 0.001 ? clamp(prevDz / (prevDz - currDz), 0, 1) : 0.5;
        const hitX = THREE.MathUtils.lerp(this.prevPlayerPos.x, this.playerPos.x, t);
        const hitY = THREE.MathUtils.lerp(this.prevPlayerPos.y, this.playerPos.y, t);
        const dx = hitX - ring.pos.x;
        const dy = hitY - ring.pos.y;
        const dist = Math.hypot(dx, dy);

        if (dist <= ring.radius + WORLD_CONSTANTS.RING_GRACE) {
          const isBullseye = dist <= ring.radius * 0.30;
          this.world.markRingPassed(ring);
          this.ringsPassed++;
          this.advanceCombo(1);
          if (isBullseye) {
            this.bullseyes++;
            this.hitstopTimer = Math.max(this.hitstopTimer, 0.03);
            this.fovKick = Math.max(this.fovKick, 5.2);
          } else {
            this.fovKick = Math.max(this.fovKick, 2.8);
          }
          const basePts = (isBullseye ? 750 : 500) * this.combo;
          this.addScore(basePts);
          this.boostEnergy = Math.min(1, this.boostEnergy + (isBullseye ? 0.44 : 0.34));
          this.speed = Math.min(WORLD_CONSTANTS.BOOST_SPEED, this.speed + (isBullseye ? 13 : 9));
          this.shakeIntensity = Math.max(this.shakeIntensity, isBullseye ? 0.36 : 0.25);

          this.audio.playRing(this.combo);
          this.audioEvents.push({
            t: this.flightElapsed,
            type: isBullseye ? 'bullseye' : 'ring',
            arg: this.combo,
          });
          this.fx.emitRingBurst(ring.pos, isBullseye ? '#ffe885' : BIOMES[this.biomeId].ringGlow);

          // Beat the 3-sector campaign at 18 Ring Gates!
          if (this.mode === 'campaign' && this.ringsPassed >= WORLD_CONSTANTS.CAMPAIGN_RINGS) {
            this.triggerVictory();
            return;
          }

          // Check Sector progression!
          if (this.ringsPassed % WORLD_CONSTANTS.RINGS_PER_SECTOR === 0) {
            this.recordSectorSplit(this.sector);
            this.sector++;
            this.hull = Math.min(this.maxHull, this.hull + 1);
            const nextBiome = BIOME_ORDER[(this.sector - 1) % BIOME_ORDER.length];
            this.biomeId = nextBiome;
            this.environment.setTargetBiome(nextBiome);
            this.iblRefreshTimer = 1.2;
            this.world.setBiomeTint(nextBiome);
            this.audio.setBiome(nextBiome);
            this.audio.playSectorUp();
            this.audioEvents.push({ t: this.flightElapsed, type: 'sector', biome: nextBiome });
            this.addScore(1000);
            this.pushCallout(
              `SECTOR ${toRoman(this.sector)}`,
              BIOMES[nextBiome].name,
              'sector',
              2.6,
            );
          } else {
            const label = isBullseye ? 'BULLSEYE!' : 'THREADED!';
            const displayPts = basePts * (this.sunSurgeActive ? 2 : 1);
            this.pushCallout(label, `+${displayPts.toLocaleString()}`, 'ring', 1.45);
          }
        }
      }
    }
  }

  private checkShards(dt: number): void {
    const magnetRange = 14.5;
    const pickupRange = 4.9;
    for (const shard of this.world.shards) {
      if (shard.collected) continue;
      const dist = shard.pos.distanceTo(this.playerPos);
      if (dist <= magnetRange) {
        const pull = (1 - dist / magnetRange) * 78 + 26;
        this.tmpVecB.subVectors(this.playerPos, shard.pos).normalize();
        shard.pos.addScaledVector(this.tmpVecB, pull * dt);
        shard.mesh.position.copy(shard.pos);
      }
      if (dist <= pickupRange) {
        this.world.markShardCollected(shard);
        this.shardsCollected++;
        this.shardStreak = Math.min(12, this.shardStreak + 1);
        this.shardStreakTimer = 2.8;
        this.boostEnergy = Math.min(1, this.boostEnergy + 0.09);
        // Reward aggressive shard lines by keeping combos alive!
        if (this.combo > 1) {
          this.comboTimer = Math.min(WORLD_CONSTANTS.COMBO_DURATION, this.comboTimer + 0.9);
        }
        const pts = 100 * this.combo;
        this.addScore(pts);
        this.audio.playShard(this.shardStreak);
        this.audioEvents.push({ t: this.flightElapsed, type: 'shard', arg: this.shardStreak });
        this.fx.emitShardPickup(shard.pos);
      }
    }
  }

  private checkMines(isRolling: boolean): void {
    let closestWarn = 0;
    for (const mine of this.world.mines) {
      if (mine.destroyed) continue;
      const dist = this.playerPos.distanceTo(mine.pos);
      // Track proximity warning for active mines ahead near the player's flight path
      const dzAhead = this.playerPos.z - mine.pos.z;
      if (dzAhead > -4 && dzAhead < 62) {
        const lat = Math.hypot(mine.pos.x - this.playerPos.x, mine.pos.y - this.playerPos.y);
        if (lat < 22) {
          const zFactor = clamp(1 - dzAhead / 62, 0, 1);
          const lFactor = clamp(1 - lat / 22, 0, 1);
          closestWarn = Math.max(closestWarn, zFactor * lFactor);
        }
      }
      if (dist <= mine.radius + WORLD_CONSTANTS.PLAYER_RADIUS) {
        if (isRolling) {
          this.world.markMineDestroyed(mine);
          this.minesShattered++;
          this.advanceCombo(1);
          const pts = 800 * this.combo;
          this.addScore(pts);
          this.boostEnergy = Math.min(1, this.boostEnergy + 0.32);
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.04);
          this.fovKick = Math.max(this.fovKick, 5.4);
          this.shakeIntensity = Math.max(this.shakeIntensity, 0.48);
          this.audio.playMineSmash();
          this.fx.emitRingBurst(mine.pos, '#ff9852');
          this.pushCallout(
            'SHATTER!',
            `+${(pts * (this.sunSurgeActive ? 2 : 1)).toLocaleString()}`,
            'roll',
            1.4,
          );
        } else {
          this.world.markMineDestroyed(mine);
          this.triggerCrash('Struck a floating sky-mine');
          return;
        }
      } else if (dist <= mine.radius + WORLD_CONSTANTS.GRAZE_MARGIN && this.grazeCooldown <= 0) {
        this.triggerGraze(mine.pos);
      }
    }
    this.mineWarning = closestWarn;
    if (closestWarn > 0.35) {
      this.audio.playMineWarning?.();
    }
  }

  private checkColliders(isRolling: boolean): void {
    const pRadius = WORLD_CONSTANTS.PLAYER_RADIUS * (isRolling ? 0.8 : 1.0);
    for (const col of this.world.colliders) {
      const dist = this.distanceToCollider(col, this.playerPos, this.tmpClosest);
      if (dist <= pRadius) {
        const msg =
          col.label === 'spire'
            ? 'Clipped a limestone spire'
            : col.label === 'arch'
              ? 'Grazed an ancient arch too close'
              : col.label === 'bridge'
                ? 'Struck the stone aqueduct'
                : 'Collided with a floating cliff';
        this.triggerCrash(msg);
        return;
      }

      if (!col.grazed && dist <= WORLD_CONSTANTS.GRAZE_MARGIN && this.grazeCooldown <= 0) {
        col.grazed = true;
        this.triggerGraze(this.tmpClosest);
      }
    }
  }

  private distanceToCollider(col: SolidCollider, point: THREE.Vector3, outClosest: THREE.Vector3): number {
    if (col.kind === 'sphere') {
      this.tmpVecC.subVectors(point, col.pos);
      const len = this.tmpVecC.length();
      if (len > 0.0001) {
        outClosest.copy(col.pos).addScaledVector(this.tmpVecC, col.radius / len);
      } else {
        outClosest.copy(col.pos);
      }
      return len - col.radius;
    }

    if (col.kind === 'cylinder') {
      const hh = col.halfHeight ?? 20;
      const cy = clamp(point.y, col.pos.y - hh, col.pos.y + hh);
      const dx = point.x - col.pos.x;
      const dz = point.z - col.pos.z;
      const radialLen = Math.hypot(dx, dz);
      const clampedR = radialLen > 0.0001 ? Math.min(radialLen, col.radius) : 0;
      const nx = radialLen > 0.0001 ? dx / radialLen : 1;
      const nz = radialLen > 0.0001 ? dz / radialLen : 0;
      outClosest.set(col.pos.x + nx * clampedR, cy, col.pos.z + nz * clampedR);
      return point.distanceTo(outClosest) - (radialLen > col.radius ? 0 : col.radius - radialLen);
    }

    // Box collider
    const he = col.halfExtents ?? this.tmpVecC.set(4, 4, 4);
    outClosest.set(
      clamp(point.x, col.pos.x - he.x, col.pos.x + he.x),
      clamp(point.y, col.pos.y - he.y, col.pos.y + he.y),
      clamp(point.z, col.pos.z - he.z, col.pos.z + he.z),
    );
    const d = point.distanceTo(outClosest);
    if (d < 0.0001) {
      return -1;
    }
    return d;
  }

  private triggerGraze(contactPoint: THREE.Vector3): void {
    this.grazes++;
    this.grazePulse = 1;
    this.grazeCooldown = 0.42;
    this.advanceCombo(1);
    const tierPts = this.grazes >= 4 ? 380 : this.grazes >= 2 ? 310 : 250;
    const pts = tierPts * this.combo;
    this.addScore(pts);
    this.boostEnergy = Math.min(1, this.boostEnergy + 0.24);
    this.shakeIntensity = Math.max(this.shakeIntensity, 0.32);
    this.fovKick = Math.max(this.fovKick, 3.0);
    this.audio.playGraze();
    this.tmpVecC.copy(this.velocity).normalize();
    this.fx.emitGrazeSparks(contactPoint, this.tmpVecC);
    const label = this.grazes >= 4 ? 'FEARLESS!' : this.grazes >= 2 ? 'RAZOR CLOSE!' : 'GRAZE!';
    const displayPts = pts * (this.sunSurgeActive ? 2 : 1);
    this.pushCallout(label, `+${displayPts.toLocaleString()}`, 'graze', 1.25);
  }

  private triggerCrash(reason: string): void {
    this.phase = 'crashed';
    this.crashReason = reason;
    this.crashOrbitTime = 0;
    this.hitstopTimer = MIN_HITSTOP;
    this.shakeIntensity = 0.85;
    this.keys.clear();
    this.activePointerId = null;
    this.pointerActive = false;
    this.pointerSteerX = 0;
    this.pointerSteerY = 0;
    this.mouseActive = false;
    this.mouseSteerX = 0;
    this.mouseSteerY = 0;
    this.mouseBoost = false;
    this.mouseFire = false;
    this.isBraking = false;
    this.touchBoost = false;
    if (this.stickEl) this.stickEl.classList.remove('is-active');
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([35, 30, 50]);
    }

    this.aircraft.setVisible(false);
    this.fx.emitCrashExplosion(this.playerPos, LIVERIES[this.livery].hullHex);
    this.audio.playCrash();

    if (this.bestScore > this.runBestStart) {
      writeStoredBest(this.bestScore);
    }
    this.emitHud();
  }

  private ensureFiniteCamera(): void {
    const px = Number.isFinite(this.playerPos.x) ? this.playerPos.x : 0;
    const py = Number.isFinite(this.playerPos.y) ? this.playerPos.y : 15;
    const pz = Number.isFinite(this.playerPos.z) ? this.playerPos.z : 22;
    this.playerPos.set(px, py, pz);

    if (
      !Number.isFinite(this.camCurrentPos.x) ||
      !Number.isFinite(this.camCurrentPos.y) ||
      !Number.isFinite(this.camCurrentPos.z)
    ) {
      this.camCurrentPos.set(px, py + 5.4, pz + 17.5);
    }
    if (
      !Number.isFinite(this.camCurrentLook.x) ||
      !Number.isFinite(this.camCurrentLook.y) ||
      !Number.isFinite(this.camCurrentLook.z)
    ) {
      this.camCurrentLook.set(px, py + 0.8, pz - 52);
    }
    if (
      !Number.isFinite(this.camera.position.x) ||
      !Number.isFinite(this.camera.position.y) ||
      !Number.isFinite(this.camera.position.z)
    ) {
      this.camera.position.copy(this.camCurrentPos);
    }
    if (!Number.isFinite(this.cameraFov) || this.cameraFov < 40 || this.cameraFov > 90) {
      this.cameraFov = 58;
      this.camera.fov = 58;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateCamera(dt: number): void {
    const speedRatio = clamp(
      (this.speed - WORLD_CONSTANTS.MIN_SPEED) / (WORLD_CONSTANTS.BOOST_SPEED - WORLD_CONSTANTS.MIN_SPEED),
      0,
      1,
    );

    if (this.phase === 'title') {
      // Sweeping heroic trailer angle: arch & glider sit comfortably on the RIGHT with full sky clearance for DRIFTSPIRE!
      const sway = Math.sin(this.elapsed * 0.24);
      this.tmpCamTarget.set(
        this.playerPos.x - 16.5 + sway * 3.2,
        this.playerPos.y + 6.2 + Math.cos(this.elapsed * 0.31) * 0.9,
        this.playerPos.z + 27.5,
      );
      this.tmpCamLook.set(this.playerPos.x - 21.5, this.playerPos.y + 2.6, this.playerPos.z - 52);
      this.camCurrentPos.lerp(this.tmpCamTarget, 1 - Math.exp(-3.4 * dt));
      this.camCurrentLook.lerp(this.tmpCamLook, 1 - Math.exp(-4.5 * dt));
      this.camera.position.copy(this.camCurrentPos);
      this.camera.lookAt(this.camCurrentLook);
      this.cameraFov = damp(this.cameraFov, 55, 3.0, dt);
      if (Math.abs(this.camera.fov - this.cameraFov) > 0.05) {
        this.camera.fov = this.cameraFov;
        this.camera.updateProjectionMatrix();
      }
      this.ensureFiniteCamera();
      return;
    }

    if (this.cameraMode === 'cinema') {
      // Start at a dramatic 3/4 front-quarter hero angle showcasing cockpit, prop blur, livery & arch!
      const orbit = this.elapsed * 0.34 + Math.PI * 0.72;
      this.tmpCamTarget.set(
        this.playerPos.x + Math.sin(orbit) * 14.2,
        this.playerPos.y + 3.6 + Math.sin(orbit * 1.15) * 1.3,
        this.playerPos.z + Math.cos(orbit) * 13.5,
      );
      // Collision-aware avoidance: push Cinema Orbit camera cleanly clear of cliffs/spires!
      for (const col of this.world.colliders) {
        const dist = this.distanceToCollider(col, this.tmpCamTarget, this.tmpClosest);
        if (dist < 7.5) {
          this.tmpVecC.subVectors(this.tmpCamTarget, this.tmpClosest);
          if (this.tmpVecC.lengthSq() < 0.001) {
            this.tmpVecC.set(0, 1, 0);
          } else {
            this.tmpVecC.normalize();
          }
          this.tmpCamTarget.addScaledVector(this.tmpVecC, 7.5 - dist);
          this.tmpCamTarget.y = Math.max(this.tmpCamTarget.y, this.playerPos.y + 4.2);
        }
      }
      this.tmpCamLook.set(this.playerPos.x, this.playerPos.y + 0.35, this.playerPos.z - 2.5);
    } else if (this.cameraMode === 'close') {
      this.tmpCamTarget.set(
        this.playerPos.x - Math.sin(this.yaw) * 8.6,
        this.playerPos.y + 2.05 - this.pitch * 2.2,
        this.playerPos.z + Math.cos(this.yaw) * 8.6,
      );
      this.tmpCamLook.set(
        this.playerPos.x + Math.sin(this.yaw) * -28,
        this.playerPos.y + Math.sin(this.pitch) * 22 + 0.5,
        this.playerPos.z - 42,
      );
    } else {
      // Dynamic Chase Cam
      const backDist = 17.5 + speedRatio * 3.5 + (this.isBoosting ? 2.4 : 0);
      this.tmpCamTarget.set(
        this.playerPos.x - Math.sin(this.yaw) * 10.5 + this.steerSmoothX * 2.2,
        this.playerPos.y + 5.4 - this.pitch * 4.5,
        this.playerPos.z + backDist,
      );
      this.tmpCamLook.set(
        this.playerPos.x - Math.sin(this.yaw) * 32,
        this.playerPos.y + Math.sin(this.pitch) * 28 + 0.8,
        this.playerPos.z - 52,
      );
    }

    const followLambda = this.cameraMode === 'close' ? 9.5 : 6.4;
    this.camCurrentPos.lerp(this.tmpCamTarget, 1 - Math.exp(-followLambda * dt));
    this.camCurrentLook.lerp(this.tmpCamLook, 1 - Math.exp(-8.5 * dt));

    this.camera.position.copy(this.camCurrentPos);
    if (this.shakeIntensity > 0.002) {
      const mag = this.shakeIntensity * 0.9;
      this.camera.position.x += (Math.random() - 0.5) * mag;
      this.camera.position.y += (Math.random() - 0.5) * mag;
    }
    this.camera.lookAt(this.camCurrentLook);
    // Subtle smooth dutch angle bank with lag for exhilarating flight immersion
    if (this.cameraMode !== 'cinema') {
      const rollTarget = this.bank * (this.cameraMode === 'close' ? 0.11 : 0.14);
      this.camRollLag = damp(this.camRollLag, rollTarget, this.cameraMode === 'close' ? 4.8 : 6.5, dt);
      this.camera.rotateZ(this.camRollLag);
    } else {
      this.camRollLag = damp(this.camRollLag, 0, 6.0, dt);
    }

    const targetFov = Math.min(74, 58 + speedRatio * 11 + (this.isBoosting ? 4.2 : 0) + this.fovKick);
    this.cameraFov = clamp(damp(this.cameraFov, targetFov, 5.5, dt), 52, 74);
    if (Math.abs(this.camera.fov - this.cameraFov) > 0.05) {
      this.camera.fov = this.cameraFov;
      this.camera.updateProjectionMatrix();
    }
    this.ensureFiniteCamera();
  }

  private renderFrame(): void {
    this.ensureFiniteCamera();
    if (this.gradePass) {
      this.gradePass.uniforms.uTime.value = this.elapsed;
    }
    if (this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  private emitHud(): void {
    const speedRatio = clamp(
      (this.speed - WORLD_CONSTANTS.MIN_SPEED) / (WORLD_CONSTANTS.BOOST_SPEED - WORLD_CONSTANTS.MIN_SPEED),
      0,
      1,
    );
    const biome = BIOMES[this.biomeId];
    const gap = Math.max(0, Math.floor(this.runBestStart - this.score));
    const pointsToBest =
      this.runBestStart >= 1200 && gap > 0 && gap <= this.runBestStart * 0.35 ? gap : 0;
    const comboFrac = this.combo > 1 ? clamp(this.comboTimer / WORLD_CONSTANTS.COMBO_DURATION, 0, 1) : 0;
    const sectorGatesLeft =
      this.mode === 'campaign' && this.ringsPassed >= WORLD_CONSTANTS.CAMPAIGN_RINGS
        ? 0
        : WORLD_CONSTANTS.RINGS_PER_SECTOR - (this.ringsPassed % WORLD_CONSTANTS.RINGS_PER_SECTOR);

    this.onHudUpdate({
      phase: this.phase,
      mode: this.mode,
      campaignTarget: WORLD_CONSTANTS.CAMPAIGN_RINGS,
      elapsedTime: this.flightElapsed,
      score: Math.floor(this.score),
      bestScore: Math.floor(this.bestScore),
      isNewBest: this.isNewBest,
      distance: Math.floor(this.distance),
      speed: Math.round(this.speed * 2.15), // Crisp arcade knots readout
      speedRatio,
      altitude: Math.max(0, Math.round(this.playerPos.y - WORLD_CONSTANTS.OCEAN_Y)),
      boost: this.boostEnergy,
      isBoosting: this.isBoosting,
      isRolling: this.rollTimer > 0,
      rollCooldown: clamp(1 - this.rollCooldownTimer / ROLL_COOLDOWN, 0, 1),
      combo: this.combo,
      comboTimer: comboFrac,
      ringsPassed: this.ringsPassed,
      shardsCollected: this.shardsCollected,
      grazes: this.grazes,
      sector: this.sector,
      biomeId: this.biomeId,
      biomeName: biome.name,
      sectorRoman: toRoman(this.sector),
      cameraMode: this.cameraMode,
      muted: this.audio.isMuted(),
      invertY: this.invertY,
      bloomEnabled: this.bloomEnabled,
      volume: this.volume,
      livery: this.livery,
      medal: computeMedal(this.score, this.ringsPassed, this.mode),
      crashReason: this.crashReason,
      reticleX: this.steerSmoothX,
      reticleY: this.steerSmoothY,
      bankAngle: this.bank,
      inThermal: this.inThermal,
      nearMissPulse: this.grazePulse,
      sunSurge: this.sunSurgeActive,
      diveCharge: this.diveCharge,
      bestCombo: this.bestCombo,
      bullseyes: this.bullseyes,
      minesShattered: this.minesShattered,
      pointsToBest,
      badges: this.computeBadges(),
      callout: this.activeCallout,
      fps: this.currentFps,
      splitDelta: this.splitDelta,
      splitLabel: this.splitLabel,
      sectorGatesLeft,
      sunSurgeTimer: this.sunSurgeActive ? comboFrac : 0,
      personalBestSplit: [...this.personalBestSplits],
      mineWarning: this.mineWarning,
      hull: this.hull,
      maxHull: this.maxHull,
      kills: this.kills,
      wave: this.wave,
      enemiesAlive: this.enemiesAlive,
      isFiring:
        this.touchFire ||
        this.mouseFire ||
        this.keys.has('KeyJ') ||
        this.keys.has('KeyZ') ||
        this.keys.has('Enter'),
      lockActive: this.lockActive,
      lockX: this.lockX,
      lockY: this.lockY,
      lockHpRatio: this.lockHpRatio,
      incomingShot: this.incomingShot,
      throttle: this.throttle,
      isBraking: this.isBraking,
      mouseSteer: this.mouseSteerEnabled,
    });
  }
}
