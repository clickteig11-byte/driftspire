import * as THREE from 'three';

export type EnemyKind = 'wasp' | 'lantern' | 'corsair';

export interface CombatScoreEvent {
  pos: THREE.Vector3;
  kind: EnemyKind;
  isKill: boolean;
  isLeader: boolean;
  points: number;
}

export interface CombatLockTarget {
  x: number;
  y: number;
  hpRatio: number;
  kind: EnemyKind;
}

export interface CombatFrameContext {
  playerPos: THREE.Vector3;
  playerForward: THREE.Vector3;
  playerQuat: THREE.Quaternion;
  playerSpeed: number;
  camera: THREE.Camera;
  isPlaying: boolean;
  isFiring: boolean;
  isRolling: boolean;
  sector: number;
  sampleCorridorPoint: (z: number, out: THREE.Vector3) => THREE.Vector3;
  allowWaves: boolean;
}

export interface CombatUpdateResult {
  hits: number;
  kills: number;
  leaderKills: number;
  scoreEvents: CombatScoreEvent[];
  playerDamaged: number;
  deflected: number;
  enemyGrazed: number;
  waveSpawned: boolean;
  waveNumber: number;
  enemyFired: boolean;
  enemyCharging: boolean;
  playerFired: boolean;
  enemiesAlive: number;
  lockTarget: CombatLockTarget | null;
  hasIncomingShot: boolean;
}

export interface CombatEnemySnapshot {
  pos: THREE.Vector3;
  kind: EnemyKind;
  hp: number;
  maxHp: number;
}

export interface CombatSystem {
  update: (dt: number, elapsed: number, ctx: CombatFrameContext) => CombatUpdateResult;
  reset: () => void;
  setVisible: (v: boolean) => void;
  forceSpawnWave: (
    playerPos: THREE.Vector3,
    sector: number,
    sampleCorridorPoint: (z: number, out: THREE.Vector3) => THREE.Vector3,
  ) => void;
  getActiveEnemies: () => ReadonlyArray<CombatEnemySnapshot>;
  dispose: () => void;
}

// ============================================================================
// Constants & Tuning
// ============================================================================

const FIRE_CADENCE = 0.22;
const LOCK_MAX_RANGE = 165;
const LOCK_HALF_ANGLE_COS = Math.cos((18 * Math.PI) / 180);
const PLAYER_BOLT_SPEED_EXTRA = 248;
const PLAYER_BOLT_MAX_LIFE = 1.15;
const PLAYER_BOLT_HIT_PAD = 1.65;
const ENEMY_SHOT_SPEED = 66;
const ENEMY_DEFLECT_SPEED = 152;
const ENEMY_SHOT_MAX_LIFE = 4.2;

const TELEGRAPH_DURATION = 0.65;
const HIT_FLASH_DURATION = 0.135;

const WAVE_INITIAL_DELAY = 1.6;
const WAVE_RESPAWN_DELAY = 3.25;
const SPAWN_DIST_MIN = 92;
const SPAWN_DIST_MAX = 175;
const STANDOFF_MIN = 62;
const STANDOFF_MAX = 115;

const PLAYER_HIT_RADIUS = 2.45;
const PLAYER_DEFLECT_RADIUS = 6.9;
const PLAYER_GRAZE_RADIUS = 7.6;

const POOL_WASP = 6;
const POOL_LANTERN = 4;
const POOL_CORSAIR = 2;
const MAX_TRACERS = 36;
const MAX_ENEMY_SHOTS = 28;
const MAX_MUZZLES = 16;
const MAX_SPARKS = 180;
const MAX_DEBRIS = 96;
const MAX_SHOCKWAVES = 10;
const MAX_SCORE_EVENTS = 24;
const MAX_ENEMY_SNAPSHOTS = POOL_WASP + POOL_LANTERN + POOL_CORSAIR;

// Pre-computed player under-wing cannon barrel offsets (player faces -Z)
const CANNON_OFFSET_L = new THREE.Vector3(-1.62, 0.30, -1.05);
const CANNON_OFFSET_R = new THREE.Vector3(1.62, 0.30, -1.05);
const WORLD_UP = new THREE.Vector3(0, 1, 0);

interface ArchetypeStats {
  maxHp: number;
  hitRadius: number;
  hitPoints: number;
  killPoints: number;
  isLeader: boolean;
  standoffMin: number;
  standoffMax: number;
  weaveSpeed: number;
  weaveAmpX: number;
  weaveAmpY: number;
  fireCooldownMin: number;
  fireCooldownMax: number;
  debrisHex: number;
  debrisAccentHex: number;
}

const ARCHETYPE_STATS: Record<EnemyKind, ArchetypeStats> = {
  wasp: {
    maxHp: 1,
    hitRadius: 4.9,
    hitPoints: 25,
    killPoints: 150,
    isLeader: false,
    standoffMin: 62,
    standoffMax: 84,
    weaveSpeed: 1.55,
    weaveAmpX: 11.5,
    weaveAmpY: 4.8,
    fireCooldownMin: 2.35,
    fireCooldownMax: 3.65,
    debrisHex: 0x5c3b31,
    debrisAccentHex: 0xb88b44,
  },
  lantern: {
    maxHp: 2,
    hitRadius: 6.4,
    hitPoints: 40,
    killPoints: 300,
    isLeader: false,
    standoffMin: 76,
    standoffMax: 100,
    weaveSpeed: 0.96,
    weaveAmpX: 8.0,
    weaveAmpY: 3.6,
    fireCooldownMin: 2.0,
    fireCooldownMax: 3.15,
    debrisHex: 0x31524e,
    debrisAccentHex: 0xb5803c,
  },
  corsair: {
    maxHp: 4,
    hitRadius: 9.6,
    hitPoints: 60,
    killPoints: 750,
    isLeader: true,
    standoffMin: 88,
    standoffMax: 115,
    weaveSpeed: 0.54,
    weaveAmpX: 6.2,
    weaveAmpY: 2.6,
    fireCooldownMin: 1.85,
    fireCooldownMax: 2.8,
    debrisHex: 0x384351,
    debrisAccentHex: 0xc29346,
  },
};

// ============================================================================
// Safe Math & PRNG Helpers
// ============================================================================

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v: number, lo: number, hi: number): number {
  if (!Number.isFinite(v)) return lo;
  return v < lo ? lo : v > hi ? hi : v;
}

function safeDamp(current: number, target: number, lambda: number, dt: number): number {
  const k = 1 - Math.exp(-Math.max(0.0001, lambda) * Math.max(0, dt));
  const out = current + (target - current) * k;
  return Number.isFinite(out) ? out : target;
}

function safeNormalize(
  v: THREE.Vector3,
  fx: number,
  fy: number,
  fz: number,
): THREE.Vector3 {
  const lenSq = v.x * v.x + v.y * v.y + v.z * v.z;
  if (!Number.isFinite(lenSq) || lenSq < 1e-8) {
    v.set(fx, fy, fz);
    return v;
  }
  const inv = 1 / Math.max(0.0001, Math.sqrt(lenSq));
  v.multiplyScalar(inv);
  return v;
}

function segmentSphereDistSq(
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
  cx: number,
  cy: number,
  cz: number,
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const abz = bz - az;
  const lenSq = abx * abx + aby * aby + abz * abz;
  let t = 0;
  if (lenSq > 1e-6) {
    t = ((cx - ax) * abx + (cy - ay) * aby + (cz - az) * abz) / lenSq;
    if (t < 0) t = 0;
    else if (t > 1) t = 1;
  }
  const px = ax + abx * t - cx;
  const py = ay + aby * t - cy;
  const pz = az + abz * t - cz;
  return px * px + py * py + pz * pz;
}

// ============================================================================
// Procedural PBR Textures & Additive FX Sprites (Zero bumpMap: undefined!)
// ============================================================================

interface RivetedMetalMaps {
  map: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
}

interface RivetedMetalOptions {
  seed: number;
  baseHex: string;
  panelAltHex: string;
  edgeWearHex: string;
  rivetHex: string;
  seamDarkHex: string;
  roughBase: number;
  roughSpread: number;
  panelsX: number;
  panelsY: number;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not acquire 2D canvas context for combat textures');
  }
  return [canvas, ctx];
}

function buildRivetedMetalMaps(
  opts: RivetedMetalOptions,
  texturesOut: THREE.Texture[],
): RivetedMetalMaps {
  const size = 256;
  const rng = mulberry32(opts.seed);

  const [cColor, ctxC] = makeCanvas(size, size);
  const [cRough, ctxR] = makeCanvas(size, size);
  const [cBump, ctxB] = makeCanvas(size, size);

  ctxC.fillStyle = opts.baseHex;
  ctxC.fillRect(0, 0, size, size);

  const baseRoughByte = Math.round(clamp(opts.roughBase, 0.08, 0.96) * 255);
  ctxR.fillStyle = `rgb(${baseRoughByte},${baseRoughByte},${baseRoughByte})`;
  ctxR.fillRect(0, 0, size, size);

  ctxB.fillStyle = 'rgb(128,128,128)';
  ctxB.fillRect(0, 0, size, size);

  const pw = size / Math.max(1, opts.panelsX);
  const ph = size / Math.max(1, opts.panelsY);

  // Subtle brushed grain across sheet metal
  for (let i = 0; i < 420; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 16 + rng() * 44;
    const alpha = 0.025 + rng() * 0.055;
    ctxC.strokeStyle = rng() > 0.5 ? `rgba(255,245,225,${alpha})` : `rgba(18,14,12,${alpha})`;
    ctxC.lineWidth = 0.8 + rng() * 1.1;
    ctxC.beginPath();
    ctxC.moveTo(x, y);
    ctxC.lineTo(x + len, y + (rng() - 0.5) * 1.6);
    ctxC.stroke();

    const rv = clamp(baseRoughByte + (rng() - 0.5) * opts.roughSpread * 255, 22, 245);
    ctxR.strokeStyle = `rgba(${rv | 0},${rv | 0},${rv | 0},0.28)`;
    ctxR.beginPath();
    ctxR.moveTo(x, y);
    ctxR.lineTo(x + len, y);
    ctxR.stroke();
  }

  // Individual riveted armor panels with warm grime washes & edge wear
  for (let py = 0; py < opts.panelsY; py++) {
    const stagger = (py % 2) * pw * 0.35;
    for (let px = -1; px <= opts.panelsX; px++) {
      const rx = px * pw + stagger;
      const ry = py * ph;

      if (rng() > 0.42) {
        ctxC.fillStyle = opts.panelAltHex;
        ctxC.globalAlpha = 0.22 + rng() * 0.22;
        ctxC.fillRect(rx + 2, ry + 2, pw - 4, ph - 4);
        ctxC.globalAlpha = 1;
      }

      // Soft bottom-edge grime gradient
      const grad = ctxC.createLinearGradient(rx, ry, rx, ry + ph);
      grad.addColorStop(0, 'rgba(255,244,216,0.06)');
      grad.addColorStop(0.55, 'rgba(0,0,0,0)');
      grad.addColorStop(1, 'rgba(24,18,14,0.18)');
      ctxC.fillStyle = grad;
      ctxC.fillRect(rx + 2, ry + 2, pw - 4, ph - 4);

      // Slight panel roughness contrast
      const pr = clamp(
        baseRoughByte + (rng() - 0.5) * opts.roughSpread * 190,
        24,
        240,
      ) | 0;
      ctxR.fillStyle = `rgba(${pr},${pr},${pr},0.35)`;
      ctxR.fillRect(rx + 2, ry + 2, pw - 4, ph - 4);

      // Seam groove
      ctxC.strokeStyle = opts.seamDarkHex;
      ctxC.lineWidth = 2.1;
      ctxC.strokeRect(rx + 1, ry + 1, pw - 2, ph - 2);

      ctxB.strokeStyle = 'rgb(42,42,42)';
      ctxB.lineWidth = 2.6;
      ctxB.strokeRect(rx + 1, ry + 1, pw - 2, ph - 2);

      // Burnished metallic highlight along top-left edge wear
      ctxC.strokeStyle = opts.edgeWearHex;
      ctxC.globalAlpha = 0.26 + rng() * 0.22;
      ctxC.lineWidth = 1.25;
      ctxC.beginPath();
      ctxC.moveTo(rx + 3, ry + ph - 3);
      ctxC.lineTo(rx + 3, ry + 3);
      ctxC.lineTo(rx + pw - 3, ry + 3);
      ctxC.stroke();
      ctxC.globalAlpha = 1;

      ctxR.strokeStyle = 'rgba(70,70,70,0.45)';
      ctxR.lineWidth = 2.2;
      ctxR.strokeRect(rx + 2.5, ry + 2.5, pw - 5, ph - 5);

      // Raised rivets around panel perimeter
      const stepX = Math.max(12, pw / 4);
      const stepY = Math.max(12, ph / 3);
      const drawRivet = (vx: number, vy: number) => {
        ctxC.fillStyle = 'rgba(18,12,8,0.42)';
        ctxC.beginPath();
        ctxC.arc(vx + 0.7, vy + 0.9, 1.85, 0, Math.PI * 2);
        ctxC.fill();

        ctxC.fillStyle = opts.rivetHex;
        ctxC.beginPath();
        ctxC.arc(vx, vy, 1.45, 0, Math.PI * 2);
        ctxC.fill();

        ctxB.fillStyle = 'rgb(228,228,228)';
        ctxB.beginPath();
        ctxB.arc(vx, vy, 1.65, 0, Math.PI * 2);
        ctxB.fill();

        ctxR.fillStyle = 'rgb(64,64,64)';
        ctxR.beginPath();
        ctxR.arc(vx, vy, 1.6, 0, Math.PI * 2);
        ctxR.fill();
      };

      for (let x = rx + 8; x <= rx + pw - 7; x += stepX) {
        drawRivet(x, ry + 6.5);
        drawRivet(x, ry + ph - 6.5);
      }
      for (let y = ry + 14; y <= ry + ph - 12; y += stepY) {
        drawRivet(rx + 6.5, y);
        drawRivet(rx + pw - 6.5, y);
      }
    }
  }

  // Wrap & configure color spaces properly
  const makeTex = (canvas: HTMLCanvasElement, isColor: boolean): THREE.CanvasTexture => {
    const tex = new THREE.CanvasTexture(canvas);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
    tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    tex.needsUpdate = true;
    texturesOut.push(tex);
    return tex;
  };

  return {
    map: makeTex(cColor, true),
    roughnessMap: makeTex(cRough, false),
    bumpMap: makeTex(cBump, false),
  };
}

function buildRadialGlowTexture(texturesOut: THREE.Texture[]): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const c = size * 0.5;
  const grad = ctx.createRadialGradient(c, c, 0, c, c, c);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.18, 'rgba(255,244,218,0.88)');
  grad.addColorStop(0.42, 'rgba(255,196,130,0.42)');
  grad.addColorStop(0.72, 'rgba(255,112,64,0.12)');
  grad.addColorStop(1.0, 'rgba(255,80,40,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  texturesOut.push(tex);
  return tex;
}

function buildStarFlareTexture(texturesOut: THREE.Texture[]): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const c = size * 0.5;

  const core = ctx.createRadialGradient(c, c, 0, c, c, c * 0.55);
  core.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  core.addColorStop(0.28, 'rgba(255,240,196,0.72)');
  core.addColorStop(0.65, 'rgba(255,160,82,0.18)');
  core.addColorStop(1.0, 'rgba(255,120,60,0.0)');
  ctx.fillStyle = core;
  ctx.fillRect(0, 0, size, size);

  // Crisp 4-point brass-white glint spikes
  const drawSpike = (angle: number, length: number, width: number) => {
    ctx.save();
    ctx.translate(c, c);
    ctx.rotate(angle);
    const g = ctx.createLinearGradient(-length, 0, length, 0);
    g.addColorStop(0.0, 'rgba(255,220,160,0.0)');
    g.addColorStop(0.42, 'rgba(255,246,214,0.55)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.98)');
    g.addColorStop(0.58, 'rgba(255,246,214,0.55)');
    g.addColorStop(1.0, 'rgba(255,220,160,0.0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-length, 0);
    ctx.lineTo(0, -width);
    ctx.lineTo(length, 0);
    ctx.lineTo(0, width);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  drawSpike(0, c * 0.96, 4.4);
  drawSpike(Math.PI * 0.5, c * 0.96, 4.4);
  drawSpike(Math.PI * 0.25, c * 0.56, 2.2);
  drawSpike(-Math.PI * 0.25, c * 0.56, 2.2);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  texturesOut.push(tex);
  return tex;
}

function buildShockRingTexture(texturesOut: THREE.Texture[]): THREE.CanvasTexture {
  const size = 128;
  const [canvas, ctx] = makeCanvas(size, size);
  const c = size * 0.5;
  const grad = ctx.createRadialGradient(c, c, c * 0.45, c, c, c * 0.98);
  grad.addColorStop(0.0, 'rgba(255,235,190,0.0)');
  grad.addColorStop(0.44, 'rgba(255,210,120,0.16)');
  grad.addColorStop(0.62, 'rgba(255,250,224,0.96)');
  grad.addColorStop(0.75, 'rgba(255,148,72,0.52)');
  grad.addColorStop(1.0, 'rgba(255,88,36,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  texturesOut.push(tex);
  return tex;
}

// ============================================================================
// Shared Asset Bundle
// ============================================================================

interface CombatAssets {
  textures: THREE.Texture[];
  geometries: THREE.BufferGeometry[];
  materials: THREE.Material[];

  crimsonMaps: RivetedMetalMaps;
  verdigrisMaps: RivetedMetalMaps;
  slateMaps: RivetedMetalMaps;
  brassMaps: RivetedMetalMaps;

  glowTex: THREE.CanvasTexture;
  flareTex: THREE.CanvasTexture;
  ringTex: THREE.CanvasTexture;

  brassMat: THREE.MeshStandardMaterial;
  darkBrassMat: THREE.MeshStandardMaterial;
  gunmetalMat: THREE.MeshStandardMaterial;
  canopyGlassMat: THREE.MeshStandardMaterial;
  amberVaneMat: THREE.MeshStandardMaterial;
  exhaustMat: THREE.MeshBasicMaterial;
  exhaustInnerMat: THREE.MeshBasicMaterial;
  beaconCoreMat: THREE.MeshBasicMaterial;

  // Shared geometry helpers
  exhaustConeGeo: THREE.BufferGeometry;
  beaconGlobeGeo: THREE.BufferGeometry;
  rivetCollarGeo: THREE.BufferGeometry;
}

function trackGeo<T extends THREE.BufferGeometry>(assets: CombatAssets, geo: T): T {
  assets.geometries.push(geo);
  return geo;
}

function trackMat<T extends THREE.Material>(assets: CombatAssets, mat: T): T {
  assets.materials.push(mat);
  return mat;
}

function makePaintedStandardMat(
  assets: CombatAssets,
  maps: RivetedMetalMaps,
  metalness: number,
  roughness: number,
  bumpScale: number,
  tintHex = 0xffffff,
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: tintHex,
    map: maps.map,
    roughnessMap: maps.roughnessMap,
    bumpMap: maps.bumpMap,
    bumpScale,
    metalness,
    roughness,
  });
  return trackMat(assets, mat);
}

function createCombatAssets(): CombatAssets {
  const textures: THREE.Texture[] = [];
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];

  const crimsonMaps = buildRivetedMetalMaps(
    {
      seed: 104729,
      baseHex: '#9c261f',
      panelAltHex: '#7d1c18',
      edgeWearHex: '#e3b568',
      rivetHex: '#d4a34a',
      seamDarkHex: '#330c0b',
      roughBase: 0.42,
      roughSpread: 0.24,
      panelsX: 3,
      panelsY: 3,
    },
    textures,
  );

  const verdigrisMaps = buildRivetedMetalMaps(
    {
      seed: 224737,
      baseHex: '#2f726c',
      panelAltHex: '#235652',
      edgeWearHex: '#d99e57',
      rivetHex: '#c98e46',
      seamDarkHex: '#102826',
      roughBase: 0.54,
      roughSpread: 0.26,
      panelsX: 3,
      panelsY: 3,
    },
    textures,
  );

  const slateMaps = buildRivetedMetalMaps(
    {
      seed: 350377,
      baseHex: '#35404d',
      panelAltHex: '#262f3b',
      edgeWearHex: '#d4a85a',
      rivetHex: '#c79746',
      seamDarkHex: '#11161d',
      roughBase: 0.52,
      roughSpread: 0.22,
      panelsX: 4,
      panelsY: 3,
    },
    textures,
  );

  const brassMaps = buildRivetedMetalMaps(
    {
      seed: 479909,
      baseHex: '#c99842',
      panelAltHex: '#ab7c2f',
      edgeWearHex: '#f7dfa0',
      rivetHex: '#f0ce7e',
      seamDarkHex: '#593d14',
      roughBase: 0.31,
      roughSpread: 0.2,
      panelsX: 2,
      panelsY: 2,
    },
    textures,
  );

  const glowTex = buildRadialGlowTexture(textures);
  const flareTex = buildStarFlareTexture(textures);
  const ringTex = buildShockRingTexture(textures);

  const exhaustConeGeo = new THREE.ConeGeometry(0.45, 2.8, 10, 1, true);
  exhaustConeGeo.rotateX(-Math.PI * 0.5);
  exhaustConeGeo.translate(0, 0, -1.4);
  const beaconGlobeGeo = new THREE.SphereGeometry(0.32, 12, 10);
  const rivetCollarGeo = new THREE.TorusGeometry(0.75, 0.14, 10, 20);
  geometries.push(exhaustConeGeo, beaconGlobeGeo, rivetCollarGeo);

  const makeDirectMat = <T extends THREE.Material>(mat: T): T => {
    materials.push(mat);
    return mat;
  };

  const brassMat = makeDirectMat(
    new THREE.MeshStandardMaterial({
      color: 0xf2d085,
      map: brassMaps.map,
      roughnessMap: brassMaps.roughnessMap,
      bumpMap: brassMaps.bumpMap,
      bumpScale: 0.055,
      metalness: 0.86,
      roughness: 0.29,
    }),
  );

  const darkBrassMat = makeDirectMat(
    new THREE.MeshStandardMaterial({
      color: 0xa8763a,
      map: brassMaps.map,
      roughnessMap: brassMaps.roughnessMap,
      bumpMap: brassMaps.bumpMap,
      bumpScale: 0.06,
      metalness: 0.78,
      roughness: 0.42,
    }),
  );

  const gunmetalMat = makeDirectMat(
    new THREE.MeshStandardMaterial({
      color: 0x525d6b,
      map: slateMaps.map,
      roughnessMap: slateMaps.roughnessMap,
      bumpMap: slateMaps.bumpMap,
      bumpScale: 0.065,
      metalness: 0.76,
      roughness: 0.46,
    }),
  );

  const canopyGlassMat = makeDirectMat(
    new THREE.MeshStandardMaterial({
      color: 0x1b2d3c,
      roughness: 0.16,
      metalness: 0.55,
      emissive: 0x1b3f52,
      emissiveIntensity: 0.24,
    }),
  );

  const amberVaneMat = makeDirectMat(
    new THREE.MeshStandardMaterial({
      color: 0xe69f3a,
      roughness: 0.62,
      metalness: 0.15,
      side: THREE.DoubleSide,
      emissive: 0x70390c,
      emissiveIntensity: 0.22,
    }),
  );

  const exhaustMat = makeDirectMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.48, 0.62, 0.22),
      transparent: true,
      opacity: 0.78,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );

  const exhaustInnerMat = makeDirectMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.62, 1.38, 0.84),
      transparent: true,
      opacity: 0.9,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    }),
  );

  const beaconCoreMat = makeDirectMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.62, 0.36, 0.26),
      toneMapped: false,
    }),
  );

  return {
    textures,
    geometries,
    materials,
    crimsonMaps,
    verdigrisMaps,
    slateMaps,
    brassMaps,
    glowTex,
    flareTex,
    ringTex,
    brassMat,
    darkBrassMat,
    gunmetalMat,
    canopyGlassMat,
    amberVaneMat,
    exhaustMat,
    exhaustInnerMat,
    beaconCoreMat,
    exhaustConeGeo,
    beaconGlobeGeo,
    rivetCollarGeo,
  };
}

// ============================================================================
// Handcrafted Dieselpunk / Studio Ghibli Sky-Pirate Archetype Builders
// ============================================================================

interface EnemyRig {
  root: THREE.Group;
  body: THREE.Group;
  kind: EnemyKind;
  flashMaterials: THREE.MeshStandardMaterial[];
  flashBaseColors: THREE.Color[];
  eyeMat: THREE.MeshBasicMaterial;
  eyeBaseColor: THREE.Color;
  rotors: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }>;
  flutterVanes: THREE.Object3D[];
  turretPivot: THREE.Object3D | null;
  exhaustCones: THREE.Object3D[];
  beaconSprites: THREE.Sprite[];
  chargeAnchor: THREE.Object3D;
  chargeFlare: THREE.Sprite;
  chargeGlint: THREE.Sprite;
}

function createPropeller(
  assets: CombatAssets,
  bladeCount: number,
  radius: number,
  bladeWidth: number,
  hubRadius: number,
): THREE.Group {
  const g = new THREE.Group();
  const hubGeo = trackGeo(assets, new THREE.LatheGeometry(
    [
      new THREE.Vector2(0.001, -hubRadius * 0.5),
      new THREE.Vector2(hubRadius, -hubRadius * 0.25),
      new THREE.Vector2(hubRadius * 0.94, hubRadius * 0.45),
      new THREE.Vector2(hubRadius * 0.42, hubRadius * 1.1),
      new THREE.Vector2(0.001, hubRadius * 1.35),
    ],
    14,
  ));
  hubGeo.rotateX(Math.PI * 0.5);
  const hub = new THREE.Mesh(hubGeo, assets.brassMat);
  g.add(hub);

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0, -bladeWidth * 0.28);
  bladeShape.quadraticCurveTo(radius * 0.55, -bladeWidth * 0.65, radius * 0.96, -bladeWidth * 0.16);
  bladeShape.quadraticCurveTo(radius * 1.03, 0, radius * 0.96, bladeWidth * 0.16);
  bladeShape.quadraticCurveTo(radius * 0.52, bladeWidth * 0.68, 0, bladeWidth * 0.28);
  bladeShape.closePath();

  const bladeGeo = trackGeo(
    assets,
    new THREE.ExtrudeGeometry(bladeShape, {
      depth: Math.max(0.04, bladeWidth * 0.12),
      bevelEnabled: true,
      bevelThickness: 0.02,
      bevelSize: 0.02,
      bevelSegments: 2,
    }),
  );
  bladeGeo.translate(0, 0, -bladeWidth * 0.06);

  for (let i = 0; i < bladeCount; i++) {
    const bladeWrap = new THREE.Group();
    bladeWrap.rotation.z = (i / bladeCount) * Math.PI * 2;
    const blade = new THREE.Mesh(bladeGeo, assets.darkBrassMat);
    blade.rotation.x = 0.36; // realistic blade pitch
    blade.position.x = hubRadius * 0.45;
    bladeWrap.add(blade);
    g.add(bladeWrap);
  }
  return g;
}

function createChargeSprites(assets: CombatAssets, scaleBase: number): {
  chargeFlare: THREE.Sprite;
  chargeGlint: THREE.Sprite;
} {
  const flareMat = trackMat(
    assets,
    new THREE.SpriteMaterial({
      map: assets.glowTex,
      color: new THREE.Color(1.65, 0.46, 0.28),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const chargeFlare = new THREE.Sprite(flareMat);
  chargeFlare.scale.set(scaleBase, scaleBase, 1);
  chargeFlare.visible = false;

  const glintMat = trackMat(
    assets,
    new THREE.SpriteMaterial({
      map: assets.flareTex,
      color: new THREE.Color(1.65, 1.24, 0.72),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const chargeGlint = new THREE.Sprite(glintMat);
  chargeGlint.scale.set(scaleBase * 1.4, scaleBase * 1.4, 1);
  chargeGlint.visible = false;

  return { chargeFlare, chargeGlint };
}

function createExhaustPlume(
  assets: CombatAssets,
  scaleX: number,
  scaleY: number,
  scaleZ: number,
): THREE.Group {
  const wrap = new THREE.Group();
  const outer = new THREE.Mesh(assets.exhaustConeGeo, assets.exhaustMat);
  outer.scale.set(scaleX, scaleY, scaleZ);
  const inner = new THREE.Mesh(assets.exhaustConeGeo, assets.exhaustInnerMat);
  inner.scale.set(scaleX * 0.54, scaleY * 0.54, scaleZ * 0.65);
  wrap.add(outer, inner);
  return wrap;
}

function buildWaspRig(assets: CombatAssets): EnemyRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const hullMat = makePaintedStandardMat(assets, assets.crimsonMaps, 0.48, 0.42, 0.055);
  const trimMat = makePaintedStandardMat(assets, assets.brassMaps, 0.86, 0.28, 0.05, 0xf2ce7c);
  const eyeBaseColor = new THREE.Color(1.62, 0.42, 0.26);
  const eyeMat = trackMat(
    assets,
    new THREE.MeshBasicMaterial({ color: eyeBaseColor.clone(), toneMapped: false }),
  );

  // Tapered dart fuselage (nose faces +Z)
  const hullGeo = trackGeo(
    assets,
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.001, -3.95),
        new THREE.Vector2(0.28, -3.4),
        new THREE.Vector2(0.56, -2.0),
        new THREE.Vector2(0.92, -0.4),
        new THREE.Vector2(1.06, 0.85),
        new THREE.Vector2(0.95, 1.95),
        new THREE.Vector2(0.68, 2.75),
        new THREE.Vector2(0.32, 3.15),
        new THREE.Vector2(0.001, 3.25),
      ],
      16,
    ),
  );
  hullGeo.rotateX(Math.PI * 0.5);
  hullGeo.scale(1.0, 0.88, 1.0);
  body.add(new THREE.Mesh(hullGeo, hullMat));

  // Brass nose cowl ring & mid fuselage armor band
  const cowlGeo = trackGeo(assets, new THREE.TorusGeometry(0.90, 0.14, 10, 20));
  const cowl = new THREE.Mesh(cowlGeo, trimMat);
  cowl.position.z = 2.02;
  body.add(cowl);

  const beltGeo = trackGeo(assets, new THREE.TorusGeometry(1.05, 0.10, 8, 20));
  const belt = new THREE.Mesh(beltGeo, trimMat);
  belt.position.z = 0.6;
  belt.scale.set(1.02, 0.90, 1.0);
  body.add(belt);

  // Swept beveled crimson airfoil wings
  const wingShape = new THREE.Shape();
  wingShape.moveTo(0.7, 0.95);
  wingShape.lineTo(4.45, -1.2);
  wingShape.lineTo(4.15, -1.95);
  wingShape.lineTo(0.72, -1.15);
  wingShape.closePath();

  const wingGeo = trackGeo(
    assets,
    new THREE.ExtrudeGeometry(wingShape, {
      depth: 0.22,
      bevelEnabled: true,
      bevelThickness: 0.07,
      bevelSize: 0.08,
      bevelSegments: 2,
    }),
  );
  wingGeo.rotateX(Math.PI * 0.5);

  const leadEdgeGeo = trackGeo(assets, new THREE.BoxGeometry(4.45, 0.14, 0.24));
  const vaneGeo = trackGeo(assets, new THREE.BoxGeometry(0.24, 0.68, 1.05));

  for (const side of [-1, 1] as const) {
    const wWrap = new THREE.Group();
    if (side === -1) wWrap.scale.x = -1;
    const wMesh = new THREE.Mesh(wingGeo, hullMat);
    wMesh.position.y = 0.14;
    wMesh.rotation.z = -0.14; // predatory hawk-gull anhedral
    wWrap.add(wMesh);

    const edge = new THREE.Mesh(leadEdgeGeo, trimMat);
    edge.position.set(2.58, 0.08, 0.06);
    edge.rotation.y = 0.54;
    edge.rotation.z = -0.14;
    wWrap.add(edge);

    // Wingtip stabilizer fin + tiny brass dart cap
    const tipFin = new THREE.Mesh(vaneGeo, assets.amberVaneMat);
    tipFin.position.set(4.32, -0.45, -1.52);
    tipFin.rotation.z = 0.28;
    wWrap.add(tipFin);

    body.add(wWrap);
  }

  // Raised cockpit canopy ridge with smoked glass visor
  const canopyGeo = trackGeo(assets, new THREE.CapsuleGeometry(0.42, 1.15, 6, 12));
  canopyGeo.rotateX(Math.PI * 0.5);
  const canopy = new THREE.Mesh(canopyGeo, assets.canopyGlassMat);
  canopy.position.set(0, 0.84, 0.35);
  canopy.scale.set(0.92, 0.72, 1.0);
  body.add(canopy);

  const canopyFrame = new THREE.Mesh(
    trackGeo(assets, new THREE.TorusGeometry(0.46, 0.065, 8, 14, Math.PI)),
    trimMat,
  );
  canopyFrame.position.set(0, 0.78, 0.72);
  body.add(canopyFrame);

  // Glowing coral optic eye under nose brow
  const eyeBezel = new THREE.Mesh(
    trackGeo(assets, new THREE.CylinderGeometry(0.44, 0.5, 0.32, 14)),
    trimMat,
  );
  eyeBezel.rotation.x = Math.PI * 0.5;
  eyeBezel.position.set(0, -0.14, 2.76);
  body.add(eyeBezel);

  const eyeLens = new THREE.Mesh(
    trackGeo(assets, new THREE.SphereGeometry(0.36, 14, 12)),
    eyeMat,
  );
  eyeLens.position.set(0, -0.14, 2.86);
  eyeLens.scale.set(1.0, 0.85, 0.65);
  body.add(eyeLens);

  // Spinning 4-blade brass front rotor
  const prop = createPropeller(assets, 4, 1.65, 0.32, 0.38);
  prop.position.set(0, 0.08, 3.28);
  body.add(prop);

  // Dorsal fin + trailing amber flutter vane
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.55, 1.45);
  finShape.lineTo(2.1, 1.45);
  finShape.lineTo(1.9, 0);
  finShape.closePath();
  const finGeo = trackGeo(
    assets,
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.14,
      bevelEnabled: true,
      bevelThickness: 0.03,
      bevelSize: 0.03,
      bevelSegments: 2,
    }),
  );
  finGeo.rotateY(Math.PI * 0.5);
  finGeo.translate(-0.07, 0.36, -1.75);
  body.add(new THREE.Mesh(finGeo, hullMat));

  // Trailing amber pennant ribbon behind dorsal fin
  const pennantGeo = trackGeo(assets, new THREE.PlaneGeometry(2.35, 0.75));
  pennantGeo.rotateY(Math.PI * 0.5);
  pennantGeo.translate(0, 0, -1.18);
  const pennant = new THREE.Mesh(pennantGeo, assets.amberVaneMat);
  pennant.position.set(0, 1.42, -3.72);
  body.add(pennant);

  // Twin canted tail stabilizers
  const hTailGeo = trackGeo(assets, new THREE.BoxGeometry(2.8, 0.14, 0.92));
  const hTail = new THREE.Mesh(hTailGeo, trimMat);
  hTail.position.set(0, 0.18, -3.12);
  body.add(hTail);

  // Twin flank exhaust pipes + additive ember thruster cones
  const pipeGeo = trackGeo(assets, new THREE.CylinderGeometry(0.24, 0.3, 1.65, 10));
  pipeGeo.rotateX(Math.PI * 0.5);
  const exhaustCones: THREE.Object3D[] = [];
  for (const side of [-1, 1] as const) {
    const pipe = new THREE.Mesh(pipeGeo, assets.gunmetalMat);
    pipe.position.set(side * 0.98, -0.14, -1.9);
    body.add(pipe);

    const plume = createExhaustPlume(assets, 0.62, 0.62, 1.05);
    plume.position.set(side * 0.98, -0.14, -2.7);
    body.add(plume);
    exhaustCones.push(plume);
  }

  // Telegraph charge anchor
  const chargeAnchor = new THREE.Object3D();
  chargeAnchor.position.set(0, -0.14, 3.22);
  body.add(chargeAnchor);
  const { chargeFlare, chargeGlint } = createChargeSprites(assets, 5.4);
  chargeAnchor.add(chargeFlare, chargeGlint);

  return {
    root,
    body,
    kind: 'wasp',
    flashMaterials: [hullMat, trimMat],
    flashBaseColors: [hullMat.emissive.clone(), trimMat.emissive.clone()],
    eyeMat,
    eyeBaseColor,
    rotors: [{ obj: prop, axis: 'z', speed: 21 }],
    flutterVanes: [pennant],
    turretPivot: null,
    exhaustCones,
    beaconSprites: [],
    chargeAnchor,
    chargeFlare,
    chargeGlint,
  };
}

function buildLanternRig(assets: CombatAssets): EnemyRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const hullMat = makePaintedStandardMat(assets, assets.verdigrisMaps, 0.52, 0.48, 0.065);
  const trimMat = makePaintedStandardMat(assets, assets.brassMaps, 0.82, 0.34, 0.055, 0xd9a152);
  const eyeBaseColor = new THREE.Color(1.65, 0.48, 0.28);
  const eyeMat = trackMat(
    assets,
    new THREE.MeshBasicMaterial({ color: eyeBaseColor.clone(), toneMapped: false }),
  );

  // Bulbous armored lantern fuselage (nose faces +Z)
  const hullGeo = trackGeo(
    assets,
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.001, -4.6),
        new THREE.Vector2(1.05, -4.2),
        new THREE.Vector2(1.68, -2.5),
        new THREE.Vector2(2.08, -0.5),
        new THREE.Vector2(2.22, 1.35),
        new THREE.Vector2(1.92, 2.75),
        new THREE.Vector2(1.38, 3.45),
        new THREE.Vector2(0.85, 3.68),
      ],
      18,
    ),
  );
  hullGeo.rotateX(Math.PI * 0.5);
  hullGeo.scale(1.05, 0.9, 1.0);
  body.add(new THREE.Mesh(hullGeo, hullMat));

  // Heavy equatorial brass band & riveted aperture ring around nose lens
  const midBand = new THREE.Mesh(
    trackGeo(assets, new THREE.TorusGeometry(2.18, 0.2, 10, 22)),
    trimMat,
  );
  midBand.position.z = 0.85;
  midBand.scale.set(1.04, 0.91, 1.0);
  body.add(midBand);

  const irisRing = new THREE.Mesh(
    trackGeo(assets, new THREE.TorusGeometry(1.42, 0.24, 10, 16)),
    trimMat,
  );
  irisRing.position.z = 3.25;
  body.add(irisRing);

  // Bulbous glowing coral nose lens
  const lensMesh = new THREE.Mesh(
    trackGeo(assets, new THREE.SphereGeometry(1.22, 18, 14)),
    eyeMat,
  );
  lensMesh.position.set(0, 0, 3.12);
  lensMesh.scale.set(1.0, 0.92, 0.86);
  body.add(lensMesh);

  // Four protective curved brass lantern cage prongs around the glowing nose
  const prongGeo = trackGeo(assets, new THREE.BoxGeometry(0.18, 0.34, 1.75));
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + Math.PI * 0.25;
    const pWrap = new THREE.Group();
    pWrap.rotation.z = a;
    const prong = new THREE.Mesh(prongGeo, assets.brassMat);
    prong.position.set(0, 1.48, 3.45);
    prong.rotation.x = 0.34;
    pWrap.add(prong);
    body.add(pWrap);
  }

  // Thick swept beveled delta wings
  const deltaShape = new THREE.Shape();
  deltaShape.moveTo(1.5, 1.65);
  deltaShape.lineTo(6.35, -2.15);
  deltaShape.lineTo(5.95, -3.15);
  deltaShape.lineTo(1.45, -2.35);
  deltaShape.closePath();

  const wingGeo = trackGeo(
    assets,
    new THREE.ExtrudeGeometry(deltaShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.1,
      bevelSize: 0.1,
      bevelSegments: 2,
    }),
  );
  wingGeo.rotateX(Math.PI * 0.5);

  const podGeo = trackGeo(assets, new THREE.CylinderGeometry(0.42, 0.52, 2.85, 12));
  podGeo.rotateX(Math.PI * 0.5);
  const barrelGeo = trackGeo(assets, new THREE.CylinderGeometry(0.18, 0.22, 1.55, 10));
  barrelGeo.rotateX(Math.PI * 0.5);
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(0.32, 2.3);
  finShape.lineTo(1.9, 1.75);
  finShape.lineTo(2.1, 0);
  finShape.closePath();
  const tailFinGeo = trackGeo(
    assets,
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.18,
      bevelEnabled: true,
      bevelThickness: 0.04,
      bevelSize: 0.04,
      bevelSegments: 2,
    }),
  );
  tailFinGeo.rotateY(Math.PI * 0.5);
  tailFinGeo.translate(-0.09, 0, -1.0);

  const exhaustCones: THREE.Object3D[] = [];

  for (const side of [-1, 1] as const) {
    const wWrap = new THREE.Group();
    if (side === -1) wWrap.scale.x = -1;
    const wMesh = new THREE.Mesh(wingGeo, hullMat);
    wMesh.position.y = 0.06;
    wWrap.add(wMesh);

    // Wing root brass fillet
    const fillet = new THREE.Mesh(
      trackGeo(assets, new THREE.BoxGeometry(0.95, 0.58, 3.6)),
      trimMat,
    );
    fillet.position.set(1.88, 0.08, -0.45);
    wWrap.add(fillet);

    // Under-wing brass gun pod
    const pod = new THREE.Mesh(podGeo, trimMat);
    pod.position.set(3.55, -0.78, -0.2);
    wWrap.add(pod);

    const barrel = new THREE.Mesh(barrelGeo, assets.gunmetalMat);
    barrel.position.set(3.55, -0.78, 1.75);
    wWrap.add(barrel);

    const muzzleRing = new THREE.Mesh(
      trackGeo(assets, new THREE.TorusGeometry(0.22, 0.055, 8, 12)),
      assets.brassMat,
    );
    muzzleRing.position.set(3.55, -0.78, 2.52);
    wWrap.add(muzzleRing);

    const tipBead = new THREE.Mesh(assets.beaconGlobeGeo, assets.beaconCoreMat);
    tipBead.position.set(6.2, 0.06, -2.35);
    wWrap.add(tipBead);

    // Canted twin tail stabilizers
    const tFin = new THREE.Mesh(tailFinGeo, hullMat);
    tFin.position.set(2.35, 0.45, -2.85);
    tFin.rotation.z = -0.34;
    wWrap.add(tFin);

    body.add(wWrap);

    // Dual aft thruster cones
    const plume = createExhaustPlume(assets, 1.15, 1.0, 1.5);
    plume.position.set(side * 0.92, -0.05, -4.35);
    body.add(plume);
    exhaustCones.push(plume);
  }

  // Armored canopy dome & dorsal brass keel
  const dome = new THREE.Mesh(
    trackGeo(assets, new THREE.SphereGeometry(1.18, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.5)),
    assets.canopyGlassMat,
  );
  dome.position.set(0, 1.48, 0.4);
  dome.scale.set(0.95, 0.72, 1.65);
  body.add(dome);

  const keel = new THREE.Mesh(
    trackGeo(assets, new THREE.BoxGeometry(0.28, 1.15, 3.85)),
    trimMat,
  );
  keel.position.set(0, 1.32, -2.05);
  body.add(keel);

  // Subtle spinning rear brass turbine ring visible from flanks
  const turbineRing = new THREE.Group();
  turbineRing.position.set(0, -0.05, -4.3);
  const tMesh = new THREE.Mesh(
    trackGeo(assets, new THREE.TorusGeometry(1.08, 0.16, 8, 16)),
    assets.brassMat,
  );
  turbineRing.add(tMesh);
  for (let i = 0; i < 6; i++) {
    const spoke = new THREE.Mesh(
      trackGeo(assets, new THREE.BoxGeometry(2.0, 0.14, 0.14)),
      assets.gunmetalMat,
    );
    spoke.rotation.z = (i / 6) * Math.PI;
    turbineRing.add(spoke);
  }
  body.add(turbineRing);

  const chargeAnchor = new THREE.Object3D();
  chargeAnchor.position.set(0, 0, 4.18);
  body.add(chargeAnchor);
  const { chargeFlare, chargeGlint } = createChargeSprites(assets, 8.6);
  chargeAnchor.add(chargeFlare, chargeGlint);

  return {
    root,
    body,
    kind: 'lantern',
    flashMaterials: [hullMat, trimMat],
    flashBaseColors: [hullMat.emissive.clone(), trimMat.emissive.clone()],
    eyeMat,
    eyeBaseColor,
    rotors: [{ obj: turbineRing, axis: 'z', speed: 8.5 }],
    flutterVanes: [],
    turretPivot: null,
    exhaustCones,
    beaconSprites: [],
    chargeAnchor,
    chargeFlare,
    chargeGlint,
  };
}

function buildCorsairRig(assets: CombatAssets): EnemyRig {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);

  const slateMat = makePaintedStandardMat(assets, assets.slateMaps, 0.62, 0.46, 0.075);
  const brassMat = makePaintedStandardMat(assets, assets.brassMaps, 0.85, 0.30, 0.06, 0xe8bc66);
  const eyeBaseColor = new THREE.Color(1.65, 0.38, 0.24);
  const eyeMat = trackMat(
    assets,
    new THREE.MeshBasicMaterial({ color: eyeBaseColor.clone(), toneMapped: false }),
  );

  // Massive central armored gondola
  const gondolaGeo = trackGeo(
    assets,
    new THREE.LatheGeometry(
      [
        new THREE.Vector2(0.001, -6.2),
        new THREE.Vector2(1.45, -5.8),
        new THREE.Vector2(2.35, -3.2),
        new THREE.Vector2(2.68, -0.4),
        new THREE.Vector2(2.62, 2.2),
        new THREE.Vector2(2.15, 4.4),
        new THREE.Vector2(1.18, 5.85),
        new THREE.Vector2(0.001, 6.4),
      ],
      18,
    ),
  );
  gondolaGeo.rotateX(Math.PI * 0.5);
  gondolaGeo.scale(1.08, 0.86, 1.0);
  body.add(new THREE.Mesh(gondolaGeo, slateMat));

  // Heavy bolted brass armor ribs along central gondola
  for (const rz of [-3.4, -0.8, 1.9, 4.1]) {
    const scaleR = rz > 3.5 ? 0.82 : rz < -2.8 ? 0.86 : 1.0;
    const rib = new THREE.Mesh(
      trackGeo(assets, new THREE.TorusGeometry(2.64 * scaleR, 0.22, 8, 22)),
      brassMat,
    );
    rib.position.z = rz;
    rib.scale.set(1.08, 0.88, 1.0);
    body.add(rib);
  }

  // Heavy armored brass bow ram projecting forward
  const ramShape = new THREE.Shape();
  ramShape.moveTo(0, -1.35);
  ramShape.lineTo(3.45, -0.65);
  ramShape.lineTo(4.15, 0.15);
  ramShape.lineTo(1.85, 0.95);
  ramShape.lineTo(0, 1.25);
  ramShape.closePath();
  const ramGeo = trackGeo(
    assets,
    new THREE.ExtrudeGeometry(ramShape, {
      depth: 0.72,
      bevelEnabled: true,
      bevelThickness: 0.16,
      bevelSize: 0.14,
      bevelSegments: 2,
    }),
  );
  ramGeo.rotateY(-Math.PI * 0.5);
  ramGeo.translate(0.36, -0.95, 4.55);
  body.add(new THREE.Mesh(ramGeo, brassMat));

  // Glowing coral armored bridge visor slit
  const visor = new THREE.Mesh(
    trackGeo(assets, new THREE.BoxGeometry(2.9, 0.52, 0.65)),
    eyeMat,
  );
  visor.position.set(0, 0.92, 4.65);
  body.add(visor);

  const brow = new THREE.Mesh(
    trackGeo(assets, new THREE.BoxGeometry(3.4, 0.34, 0.95)),
    brassMat,
  );
  brow.position.set(0, 1.32, 4.58);
  body.add(brow);

  // Broad armored swept main wing bridging twin booms (wingspan ~19.2m)
  const wingGeo = trackGeo(assets, new THREE.BoxGeometry(19.2, 0.64, 4.1));
  const mainWing = new THREE.Mesh(wingGeo, slateMat);
  mainWing.position.set(0, 0.55, 0.15);
  body.add(mainWing);

  const leadArmor = new THREE.Mesh(
    trackGeo(assets, new THREE.BoxGeometry(19.4, 0.48, 0.68)),
    brassMat,
  );
  leadArmor.position.set(0, 0.55, 2.32);
  body.add(leadArmor);

  // Twin outer tail booms, engine nacelles, counter-rotating propellers, beacon lanterns & twin tail fins
  const rotors: Array<{ obj: THREE.Object3D; axis: 'x' | 'y' | 'z'; speed: number }> = [];
  const exhaustCones: THREE.Object3D[] = [];
  const beaconSprites: THREE.Sprite[] = [];

  const boomGeo = trackGeo(assets, new THREE.CylinderGeometry(0.76, 0.92, 11.4, 12));
  boomGeo.rotateX(Math.PI * 0.5);
  const nacelleGeo = trackGeo(assets, new THREE.CylinderGeometry(1.18, 1.24, 5.2, 14));
  nacelleGeo.rotateX(Math.PI * 0.5);

  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0);
  finShape.lineTo(1.1, 4.1);
  finShape.lineTo(3.4, 3.6);
  finShape.lineTo(3.8, 0);
  finShape.closePath();
  const finGeo = trackGeo(
    assets,
    new THREE.ExtrudeGeometry(finShape, {
      depth: 0.28,
      bevelEnabled: true,
      bevelThickness: 0.06,
      bevelSize: 0.06,
      bevelSegments: 2,
    }),
  );
  finGeo.rotateY(Math.PI * 0.5);
  finGeo.translate(-0.14, 0, -1.9);

  const beaconGlowMat = trackMat(
    assets,
    new THREE.SpriteMaterial({
      map: assets.glowTex,
      color: new THREE.Color(1.65, 0.34, 0.24),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );

  for (const side of [-1, 1] as const) {
    const boomX = side * 5.65;
    const boom = new THREE.Mesh(boomGeo, slateMat);
    boom.position.set(boomX, 0.45, -2.55);
    body.add(boom);

    const nacelle = new THREE.Mesh(nacelleGeo, brassMat);
    nacelle.position.set(boomX, 0.45, 0.65);
    body.add(nacelle);

    // Counter-rotating front nacelle propellers
    const prop = createPropeller(assets, 4, 2.35, 0.42, 0.52);
    prop.position.set(boomX, 0.45, 3.45);
    body.add(prop);
    rotors.push({ obj: prop, axis: 'z', speed: side * 16.5 });

    // Towering twin canted tail fins
    const tFin = new THREE.Mesh(finGeo, slateMat);
    tFin.position.set(boomX, 0.72, -6.5);
    tFin.rotation.z = side * -0.18;
    body.add(tFin);

    const tTrim = new THREE.Mesh(
      trackGeo(assets, new THREE.BoxGeometry(0.42, 3.7, 0.42)),
      brassMat,
    );
    tTrim.position.set(boomX, 2.45, -7.2);
    tTrim.rotation.z = side * -0.18;
    body.add(tTrim);

    // Glowing furnace engine exhausts on each boom stern
    const boomPlume = createExhaustPlume(assets, 1.32, 1.32, 2.1);
    boomPlume.position.set(boomX, 0.45, -8.25);
    body.add(boomPlume);
    exhaustCones.push(boomPlume);

    // Twin crimson wingtip beacon lanterns
    const tipX = side * 9.65;
    const cage = new THREE.Mesh(
      trackGeo(assets, new THREE.CylinderGeometry(0.46, 0.46, 0.92, 8)),
      brassMat,
    );
    cage.position.set(tipX, 0.58, 0.55);
    body.add(cage);

    const core = new THREE.Mesh(
      trackGeo(assets, new THREE.SphereGeometry(0.42, 12, 10)),
      assets.beaconCoreMat,
    );
    core.position.set(tipX, 0.58, 0.55);
    body.add(core);

    const spr = new THREE.Sprite(beaconGlowMat);
    spr.position.set(tipX, 0.58, 0.55);
    spr.scale.set(4.6, 4.6, 1);
    body.add(spr);
    beaconSprites.push(spr);
  }

  // Elevated rear horizontal stabilizer bridge connecting the two tail booms
  const bridge = new THREE.Mesh(
    trackGeo(assets, new THREE.BoxGeometry(11.8, 0.42, 2.35)),
    brassMat,
  );
  bridge.position.set(0, 3.15, -6.95);
  body.add(bridge);

  // Massive stern central furnace vent cone
  const centerPlume = createExhaustPlume(assets, 2.25, 1.85, 2.85);
  centerPlume.position.set(0, -0.05, -6.15);
  body.add(centerPlume);
  exhaustCones.push(centerPlume);

  // Spinning upper turret ring + elevated twin brass cannons
  const turretGear = new THREE.Mesh(
    trackGeo(assets, new THREE.TorusGeometry(1.92, 0.28, 10, 24)),
    brassMat,
  );
  turretGear.rotation.x = Math.PI * 0.5;
  turretGear.position.set(0, 2.12, -0.25);
  body.add(turretGear);

  const turretPivot = new THREE.Group();
  turretPivot.position.set(0, 2.32, -0.25);
  body.add(turretPivot);

  const cupola = new THREE.Mesh(
    trackGeo(assets, new THREE.SphereGeometry(1.62, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55)),
    slateMat,
  );
  cupola.scale.set(1.0, 0.85, 1.15);
  turretPivot.add(cupola);

  const gunGeo = trackGeo(assets, new THREE.CylinderGeometry(0.22, 0.28, 3.85, 10));
  gunGeo.rotateX(Math.PI * 0.5);
  for (const side of [-1, 1] as const) {
    const barrel = new THREE.Mesh(gunGeo, brassMat);
    barrel.position.set(side * 0.65, 0.52, 2.15);
    turretPivot.add(barrel);
  }

  // Charge anchor sits right between the turret muzzles
  const chargeAnchor = new THREE.Object3D();
  chargeAnchor.position.set(0, 0.52, 4.18);
  turretPivot.add(chargeAnchor);
  const { chargeFlare, chargeGlint } = createChargeSprites(assets, 11.2);
  chargeAnchor.add(chargeFlare, chargeGlint);

  return {
    root,
    body,
    kind: 'corsair',
    flashMaterials: [slateMat, brassMat],
    flashBaseColors: [slateMat.emissive.clone(), brassMat.emissive.clone()],
    eyeMat,
    eyeBaseColor,
    rotors,
    flutterVanes: [],
    turretPivot,
    exhaustCones,
    beaconSprites,
    chargeAnchor,
    chargeFlare,
    chargeGlint,
  };
}

// ============================================================================
// Internal Pooled Runtime Structs
// ============================================================================

interface EnemyEntity {
  active: boolean;
  rig: EnemyRig;
  hp: number;
  maxHp: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  prevX: number;
  standoffDist: number;
  formOffsetX: number;
  formOffsetY: number;
  phase: number;
  bankAngle: number;
  pitchAngle: number;
  hitFlashTimer: number;
  recoilZ: number;
  fireCooldown: number;
  chargeTimer: number; // > 0 while telegraphing shot
  age: number;
  enteringProgress: number;
}

interface TracerBolt {
  active: boolean;
  group: THREE.Group;
  pos: THREE.Vector3;
  prevPos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
}

interface EnemyShot {
  active: boolean;
  group: THREE.Group;
  coreMat: THREE.MeshBasicMaterial;
  haloMat: THREE.SpriteMaterial;
  trailSprites: THREE.Sprite[];
  trailMat: THREE.SpriteMaterial;
  history: THREE.Vector3[];
  historyTimer: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  grazed: boolean;
  deflected: boolean;
}

interface MuzzleFlash {
  active: boolean;
  group: THREE.Group;
  flareMat: THREE.SpriteMaterial;
  glowMat: THREE.SpriteMaterial;
  age: number;
  maxAge: number;
  baseScale: number;
}

interface Shockwave {
  active: boolean;
  sprite: THREE.Sprite;
  mat: THREE.SpriteMaterial;
  age: number;
  maxAge: number;
  startScale: number;
  endScale: number;
}

interface SparkParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
  size: number;
  r: number;
  g: number;
  b: number;
}

interface DebrisParticle {
  active: boolean;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Vector3;
  angVel: THREE.Vector3;
  age: number;
  maxAge: number;
  scale: number;
  color: THREE.Color;
}

// ============================================================================
// Factory
// ============================================================================

export function createCombatSystem(scene: THREE.Scene): CombatSystem {
  const rootGroup = new THREE.Group();
  rootGroup.name = 'combatSystemRoot';
  scene.add(rootGroup);

  const assets = createCombatAssets();

  // ---- Enemy Pools ----
  const enemies: EnemyEntity[] = [];
  const initPool = (kind: EnemyKind, count: number, builder: (a: CombatAssets) => EnemyRig) => {
    for (let i = 0; i < count; i++) {
      const rig = builder(assets);
      rig.root.visible = false;
      rootGroup.add(rig.root);
      enemies.push({
        active: false,
        rig,
        hp: ARCHETYPE_STATS[kind].maxHp,
        maxHp: ARCHETYPE_STATS[kind].maxHp,
        pos: new THREE.Vector3(),
        vel: new THREE.Vector3(),
        prevX: 0,
        standoffDist: 80,
        formOffsetX: 0,
        formOffsetY: 0,
        phase: i * 1.7,
        bankAngle: 0,
        pitchAngle: 0,
        hitFlashTimer: 0,
        recoilZ: 0,
        fireCooldown: 2.5,
        chargeTimer: 0,
        age: 0,
        enteringProgress: 0,
      });
    }
  };

  initPool('wasp', POOL_WASP, buildWaspRig);
  initPool('lantern', POOL_LANTERN, buildLanternRig);
  initPool('corsair', POOL_CORSAIR, buildCorsairRig);

  // ---- Player Tracer Bolt Pool ----
  const tracerCoreGeo = trackGeo(assets, new THREE.CylinderGeometry(0.11, 0.05, 7.6, 6));
  const tracerSheathGeo = trackGeo(assets, new THREE.CylinderGeometry(0.32, 0.12, 9.8, 6));
  const tracerCoreMat = trackMat(
    assets,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.62, 1.54, 1.24),
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const tracerSheathMat = trackMat(
    assets,
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.64, 1.02, 0.34),
      transparent: true,
      opacity: 0.56,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );

  const tracers: TracerBolt[] = [];
  for (let i = 0; i < MAX_TRACERS; i++) {
    const g = new THREE.Group();
    const core = new THREE.Mesh(tracerCoreGeo, tracerCoreMat);
    const sheath = new THREE.Mesh(tracerSheathGeo, tracerSheathMat);
    g.add(core, sheath);
    g.visible = false;
    rootGroup.add(g);
    tracers.push({
      active: false,
      group: g,
      pos: new THREE.Vector3(),
      prevPos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
    });
  }

  // ---- Enemy Plasma Shot Pool ----
  const shotCoreGeo = trackGeo(assets, new THREE.SphereGeometry(0.86, 12, 10));
  const enemyShots: EnemyShot[] = [];
  for (let i = 0; i < MAX_ENEMY_SHOTS; i++) {
    const g = new THREE.Group();
    const coreMat = trackMat(
      assets,
      new THREE.MeshBasicMaterial({
        color: new THREE.Color(1.65, 1.18, 0.88),
        toneMapped: false,
      }),
    );
    const core = new THREE.Mesh(shotCoreGeo, coreMat);
    g.add(core);

    const haloMat = trackMat(
      assets,
      new THREE.SpriteMaterial({
        map: assets.glowTex,
        color: new THREE.Color(1.65, 0.44, 0.24),
        transparent: true,
        opacity: 0.92,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(5.4, 5.4, 1);
    g.add(halo);
    g.visible = false;
    rootGroup.add(g);

    // 3 pooled trailing wake sprites positioned in world space
    const trailMat = trackMat(
      assets,
      new THREE.SpriteMaterial({
        map: assets.glowTex,
        color: new THREE.Color(1.56, 0.56, 0.28),
        transparent: true,
        opacity: 0.55,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const trailSprites: THREE.Sprite[] = [];
    const history: THREE.Vector3[] = [];
    for (let t = 0; t < 3; t++) {
      const sp = new THREE.Sprite(trailMat);
      const s = 3.2 - t * 0.72;
      sp.scale.set(s, s, 1);
      sp.visible = false;
      rootGroup.add(sp);
      trailSprites.push(sp);
      history.push(new THREE.Vector3());
    }

    enemyShots.push({
      active: false,
      group: g,
      coreMat,
      haloMat,
      trailSprites,
      trailMat,
      history,
      historyTimer: 0,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      life: 0,
      grazed: false,
      deflected: false,
    });
  }

  // ---- Muzzle Flash Pool ----
  const muzzles: MuzzleFlash[] = [];
  for (let i = 0; i < MAX_MUZZLES; i++) {
    const g = new THREE.Group();
    const flareMat = trackMat(
      assets,
      new THREE.SpriteMaterial({
        map: assets.flareTex,
        color: new THREE.Color(1.65, 1.44, 0.96),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const glowMat = trackMat(
      assets,
      new THREE.SpriteMaterial({
        map: assets.glowTex,
        color: new THREE.Color(1.62, 0.98, 0.42),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const flare = new THREE.Sprite(flareMat);
    const glow = new THREE.Sprite(glowMat);
    g.add(glow, flare);
    g.visible = false;
    rootGroup.add(g);
    muzzles.push({
      active: false,
      group: g,
      flareMat,
      glowMat,
      age: 0,
      maxAge: 0.1,
      baseScale: 2.8,
    });
  }

  // ---- Shockwave Ring Pool ----
  const shockwaves: Shockwave[] = [];
  for (let i = 0; i < MAX_SHOCKWAVES; i++) {
    const mat = trackMat(
      assets,
      new THREE.SpriteMaterial({
        map: assets.ringTex,
        color: new THREE.Color(1.62, 1.18, 0.56),
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    const sprite = new THREE.Sprite(mat);
    sprite.visible = false;
    rootGroup.add(sprite);
    shockwaves.push({
      active: false,
      sprite,
      mat,
      age: 0,
      maxAge: 0.45,
      startScale: 2,
      endScale: 18,
    });
  }

  // ---- Instanced Additive Sparks Pool ----
  const sparkGeo = trackGeo(assets, new THREE.OctahedronGeometry(0.45, 0));
  sparkGeo.scale(0.32, 1.9, 0.32);
  const sparkMat = trackMat(
    assets,
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  const sparkMesh = new THREE.InstancedMesh(sparkGeo, sparkMat, MAX_SPARKS);
  sparkMesh.frustumCulled = false;
  sparkMesh.count = MAX_SPARKS;
  rootGroup.add(sparkMesh);

  const sparks: SparkParticle[] = [];
  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const initWhite = new THREE.Color(1, 1, 1);
  for (let i = 0; i < MAX_SPARKS; i++) {
    sparkMesh.setMatrixAt(i, zeroMatrix);
    sparkMesh.setColorAt(i, initWhite);
    sparks.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      age: 0,
      maxAge: 0.4,
      size: 1,
      r: 1.5,
      g: 1.1,
      b: 0.5,
    });
  }
  sparkMesh.instanceMatrix.needsUpdate = true;
  if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;

  // ---- Instanced Metallic Debris Shards Pool ----
  // Thin tapered beveled hull-plate shard (~0.90 × 0.08 × 0.54)
  const shardShape = new THREE.Shape();
  shardShape.moveTo(-0.43, -0.2);
  shardShape.lineTo(0.16, -0.25);
  shardShape.lineTo(0.43, -0.05);
  shardShape.lineTo(0.3, 0.25);
  shardShape.lineTo(-0.24, 0.21);
  shardShape.lineTo(-0.41, 0.04);
  shardShape.closePath();

  const debrisGeo = trackGeo(
    assets,
    new THREE.ExtrudeGeometry(shardShape, {
      depth: 0.048,
      bevelEnabled: true,
      bevelThickness: 0.016,
      bevelSize: 0.02,
      bevelSegments: 2,
    }),
  );
  debrisGeo.center();
  debrisGeo.rotateX(Math.PI * 0.5);
  const debrisUv = debrisGeo.attributes.uv;
  if (debrisUv) {
    for (let i = 0; i < debrisUv.count; i++) {
      const u = debrisUv.getX(i);
      const v = debrisUv.getY(i);
      debrisUv.setXY(i, u * 1.1 + 0.5, v * 1.7 + 0.5);
    }
    debrisUv.needsUpdate = true;
  }

  const debrisMaps = buildRivetedMetalMaps(
    {
      seed: 618033,
      baseHex: '#c8b8a2',
      panelAltHex: '#9e8e7a',
      edgeWearHex: '#fae2a6',
      rivetHex: '#e8c474',
      seamDarkHex: '#2f241c',
      roughBase: 0.92,
      roughSpread: 0.14,
      panelsX: 2,
      panelsY: 2,
    },
    assets.textures,
  );
  const debrisMat = trackMat(
    assets,
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: debrisMaps.map,
      roughnessMap: debrisMaps.roughnessMap,
      bumpMap: debrisMaps.bumpMap,
      bumpScale: 0.035,
      roughness: 0.48,
      metalness: 0.55,
      emissive: new THREE.Color(0x2c1d0e),
      emissiveIntensity: 0.2,
    }),
  );
  const debrisMesh = new THREE.InstancedMesh(debrisGeo, debrisMat, MAX_DEBRIS);
  debrisMesh.frustumCulled = false;
  debrisMesh.count = MAX_DEBRIS;
  rootGroup.add(debrisMesh);

  const debris: DebrisParticle[] = [];
  for (let i = 0; i < MAX_DEBRIS; i++) {
    debrisMesh.setMatrixAt(i, zeroMatrix);
    debrisMesh.setColorAt(i, initWhite);
    debris.push({
      active: false,
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Vector3(),
      angVel: new THREE.Vector3(),
      age: 0,
      maxAge: 1.2,
      scale: 1,
      color: new THREE.Color(0xc89b44),
    });
  }
  debrisMesh.instanceMatrix.needsUpdate = true;
  if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;

  // ---- Pre-allocated Return & Scratch Objects (Zero per-frame allocations) ----
  const scoreEventPool: CombatScoreEvent[] = [];
  for (let i = 0; i < MAX_SCORE_EVENTS; i++) {
    scoreEventPool.push({
      pos: new THREE.Vector3(),
      kind: 'wasp',
      isKill: false,
      isLeader: false,
      points: 0,
    });
  }
  const activeScoreEvents: CombatScoreEvent[] = [];

  const lockTargetOut: CombatLockTarget = {
    x: 0.5,
    y: 0.5,
    hpRatio: 1,
    kind: 'wasp',
  };

  const result: CombatUpdateResult = {
    hits: 0,
    kills: 0,
    leaderKills: 0,
    scoreEvents: activeScoreEvents,
    playerDamaged: 0,
    deflected: 0,
    enemyGrazed: 0,
    waveSpawned: false,
    waveNumber: 0,
    enemyFired: false,
    enemyCharging: false,
    playerFired: false,
    enemiesAlive: 0,
    lockTarget: null,
    hasIncomingShot: false,
  };

  const snapshotPool: CombatEnemySnapshot[] = [];
  for (let i = 0; i < MAX_ENEMY_SNAPSHOTS; i++) {
    snapshotPool.push({ pos: new THREE.Vector3(), kind: 'wasp', hp: 0, maxHp: 1 });
  }
  const activeSnapshots: CombatEnemySnapshot[] = [];

  // Scratch vectors / quaternions / matrices
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpC = new THREE.Vector3();
  const tmpD = new THREE.Vector3();
  const tmpCorridor = new THREE.Vector3();
  const tmpProj = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  const tmpMat = new THREE.Matrix4();
  const tmpScale = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const tmpFlashGold = new THREE.Color(1.0, 0.88, 0.48);

  // Runtime state
  let waveNumber = 0;
  let waveTimer = WAVE_INITIAL_DELAY;
  let fireTimer = 0;
  let barrelToggle = 0;
  let sparkCursor = 0;
  let debrisCursor = 0;
  let muzzleCursor = 0;
  let shockCursor = 0;
  let fxRng = mulberry32(882377);

  // ============================================================================
  // VFX Spawners
  // ============================================================================

  function pushScoreEvent(
    pos: THREE.Vector3,
    kind: EnemyKind,
    isKill: boolean,
    isLeader: boolean,
    points: number,
  ): void {
    const idx = activeScoreEvents.length;
    if (idx >= MAX_SCORE_EVENTS) return;
    const slot = scoreEventPool[idx];
    slot.pos.copy(pos);
    slot.kind = kind;
    slot.isKill = isKill;
    slot.isLeader = isLeader;
    slot.points = points;
    activeScoreEvents.push(slot);
  }

  function spawnMuzzle(
    pos: THREE.Vector3,
    baseScale: number,
    maxAge: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const m = muzzles[muzzleCursor];
    muzzleCursor = (muzzleCursor + 1) % MAX_MUZZLES;
    m.active = true;
    m.age = 0;
    m.maxAge = maxAge;
    m.baseScale = baseScale;
    m.group.position.copy(pos);
    m.group.visible = true;
    m.flareMat.color.setRGB(Math.min(1.65, r), Math.min(1.65, g), Math.min(1.65, b));
    m.glowMat.color.setRGB(
      Math.min(1.65, r),
      Math.min(1.65, g * 0.72),
      Math.min(1.65, b * 0.45),
    );
    m.flareMat.opacity = 1;
    m.glowMat.opacity = 0.85;
  }

  function spawnShockwave(
    pos: THREE.Vector3,
    startScale: number,
    endScale: number,
    maxAge: number,
    r: number,
    g: number,
    b: number,
  ): void {
    const sw = shockwaves[shockCursor];
    shockCursor = (shockCursor + 1) % MAX_SHOCKWAVES;
    sw.active = true;
    sw.age = 0;
    sw.maxAge = maxAge;
    sw.startScale = startScale;
    sw.endScale = endScale;
    sw.sprite.position.copy(pos);
    sw.sprite.scale.set(startScale, startScale, 1);
    sw.mat.color.setRGB(Math.min(1.65, r), Math.min(1.65, g), Math.min(1.65, b));
    sw.mat.opacity = 0.95;
    sw.sprite.visible = true;
  }

  function spawnSparkBurst(
    pos: THREE.Vector3,
    count: number,
    speedMin: number,
    speedMax: number,
    sizeBase: number,
    lifeBase: number,
    r: number,
    g: number,
    b: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const sp = sparks[sparkCursor];
      sparkCursor = (sparkCursor + 1) % MAX_SPARKS;
      sp.active = true;
      sp.age = 0;
      sp.maxAge = lifeBase * (0.65 + fxRng() * 0.75);
      sp.size = sizeBase * (0.7 + fxRng() * 0.85);
      sp.pos.copy(pos);

      const theta = fxRng() * Math.PI * 2;
      const phi = Math.acos(2 * fxRng() - 1);
      const speed = speedMin + fxRng() * (speedMax - speedMin);
      sp.vel.set(
        Math.sin(phi) * Math.cos(theta) * speed,
        Math.cos(phi) * speed,
        Math.sin(phi) * Math.sin(theta) * speed,
      );
      const boost = 0.8 + fxRng() * 0.25;
      sp.r = clamp(r * boost, 0, 1.65);
      sp.g = clamp(g * boost, 0, 1.65);
      sp.b = clamp(b * boost, 0, 1.65);
    }
  }

  function spawnDebrisBurst(
    pos: THREE.Vector3,
    count: number,
    primaryHex: number,
    accentHex: number,
    baseScale: number,
  ): void {
    for (let i = 0; i < count; i++) {
      const d = debris[debrisCursor];
      debrisCursor = (debrisCursor + 1) % MAX_DEBRIS;
      d.active = true;
      d.age = 0;
      d.maxAge = 0.95 + fxRng() * 0.95;
      d.scale = baseScale * (0.55 + fxRng() * 0.95);
      d.pos.copy(pos);
      const theta = fxRng() * Math.PI * 2;
      const phi = Math.acos(2 * fxRng() - 1);
      const spd = 16 + fxRng() * 34;
      d.vel.set(
        Math.sin(phi) * Math.cos(theta) * spd,
        Math.cos(phi) * spd + 8,
        Math.sin(phi) * Math.sin(theta) * spd,
      );
      d.rot.set(fxRng() * Math.PI, fxRng() * Math.PI, fxRng() * Math.PI);
      d.angVel.set(
        (fxRng() - 0.5) * 11,
        (fxRng() - 0.5) * 11,
        (fxRng() - 0.5) * 11,
      );
      d.color.setHex(fxRng() > 0.42 ? primaryHex : accentHex);
      d.color.multiplyScalar(0.84 + fxRng() * 0.26);
    }
  }

  // ============================================================================
  // Enemy Spawning & Wave Formation
  // ============================================================================

  function acquireEnemySlot(kind: EnemyKind): EnemyEntity | null {
    for (let i = 0; i < enemies.length; i++) {
      if (!enemies[i].active && enemies[i].rig.kind === kind) {
        return enemies[i];
      }
    }
    return null;
  }

  function deactivateEnemy(e: EnemyEntity): void {
    e.active = false;
    e.rig.root.visible = false;
    e.rig.chargeFlare.visible = false;
    e.rig.chargeGlint.visible = false;
    e.chargeTimer = 0;
    e.hitFlashTimer = 0;
    for (let i = 0; i < e.rig.flashMaterials.length; i++) {
      e.rig.flashMaterials[i].emissive.copy(e.rig.flashBaseColors[i]);
    }
    e.rig.eyeMat.color.copy(e.rig.eyeBaseColor);
  }

  function spawnEnemy(
    kind: EnemyKind,
    playerPos: THREE.Vector3,
    sampleCorridorPoint: (z: number, out: THREE.Vector3) => THREE.Vector3,
    spawnDist: number,
    standoffDist: number,
    offsetX: number,
    offsetY: number,
    initialCooldown: number,
    phase: number,
  ): boolean {
    const slot = acquireEnemySlot(kind);
    if (!slot) return false;
    const stats = ARCHETYPE_STATS[kind];
    const targetZ = playerPos.z - clamp(spawnDist, SPAWN_DIST_MIN, SPAWN_DIST_MAX);
    sampleCorridorPoint(targetZ, tmpCorridor);

    slot.active = true;
    slot.hp = stats.maxHp;
    slot.maxHp = stats.maxHp;
    slot.standoffDist = clamp(standoffDist, STANDOFF_MIN, STANDOFF_MAX);
    slot.formOffsetX = offsetX;
    slot.formOffsetY = offsetY;
    slot.phase = phase;
    slot.bankAngle = 0;
    slot.pitchAngle = 0;
    slot.hitFlashTimer = 0;
    slot.recoilZ = 0;
    slot.chargeTimer = 0;
    slot.fireCooldown = initialCooldown;
    slot.age = 0;
    slot.enteringProgress = 0;

    slot.pos.set(
      tmpCorridor.x + offsetX,
      Math.max(-24, Math.min(88, tmpCorridor.y + offsetY)),
      targetZ,
    );
    slot.prevX = slot.pos.x;
    slot.vel.set(0, 0, -40);

    slot.rig.root.position.copy(slot.pos);
    slot.rig.root.lookAt(playerPos);
    slot.rig.body.position.set(0, 0, 0);
    slot.rig.body.rotation.set(0, 0, 0);
    slot.rig.chargeFlare.visible = false;
    slot.rig.chargeGlint.visible = false;
    slot.rig.eyeMat.color.copy(slot.rig.eyeBaseColor);
    for (let i = 0; i < slot.rig.flashMaterials.length; i++) {
      slot.rig.flashMaterials[i].emissive.copy(slot.rig.flashBaseColors[i]);
    }
    slot.rig.root.visible = true;
    return true;
  }

  function spawnWave(
    playerPos: THREE.Vector3,
    sector: number,
    sampleCorridorPoint: (z: number, out: THREE.Vector3) => THREE.Vector3,
    clearExisting: boolean,
  ): boolean {
    if (clearExisting) {
      for (let i = 0; i < enemies.length; i++) {
        if (enemies[i].active) deactivateEnemy(enemies[i]);
      }
    }

    const s = Number.isFinite(sector) ? Math.max(1, Math.floor(sector)) : 1;
    let spawnedAny = false;

    if (s === 1) {
      // V-formation of 3 fast Wasp Scouts
      spawnedAny =
        spawnEnemy('wasp', playerPos, sampleCorridorPoint, 134, 70, 0, 4.5, 1.35, 0.2) ||
        spawnedAny;
      spawnedAny =
        spawnEnemy('wasp', playerPos, sampleCorridorPoint, 152, 79, -22, 1.2, 2.05, 2.1) ||
        spawnedAny;
      spawnedAny =
        spawnEnemy('wasp', playerPos, sampleCorridorPoint, 152, 79, 22, 1.2, 2.65, 4.0) ||
        spawnedAny;
    } else if (s === 2) {
      // 2 Lantern Strikers + 2 Wasp Scouts
      spawnedAny =
        spawnEnemy('lantern', playerPos, sampleCorridorPoint, 146, 86, -16, 4.0, 1.45, 0.8) ||
        spawnedAny;
      spawnedAny =
        spawnEnemy('lantern', playerPos, sampleCorridorPoint, 156, 92, 16, 2.5, 2.35, 3.1) ||
        spawnedAny;
      spawnedAny =
        spawnEnemy('wasp', playerPos, sampleCorridorPoint, 132, 68, -32, -1.5, 1.85, 1.9) ||
        spawnedAny;
      spawnedAny =
        spawnEnemy('wasp', playerPos, sampleCorridorPoint, 136, 72, 32, 6.2, 2.75, 4.9) ||
        spawnedAny;
    } else {
      // Sector 3+: 1 Iron Corsair Leader + 2 Lantern Strikers + 2 Wasp flankers
      // Spawned heroically at z - 98 .. z - 122 so all 3 archetypes read clearly in view
      spawnedAny =
        spawnEnemy('corsair', playerPos, sampleCorridorPoint, 122, 96, 0, 7.0, 1.65, 0.0) ||
        spawnedAny;
      spawnedAny =
        spawnEnemy('lantern', playerPos, sampleCorridorPoint, 110, 82, -22, 2.2, 2.15, 1.8) ||
        spawnedAny;
      spawnedAny =
        spawnEnemy('lantern', playerPos, sampleCorridorPoint, 110, 82, 22, 2.2, 2.85, 4.2) ||
        spawnedAny;
      spawnedAny =
        spawnEnemy('wasp', playerPos, sampleCorridorPoint, 98, 66, -32, -1.0, 1.45, 2.9) ||
        spawnedAny;
      spawnedAny =
        spawnEnemy('wasp', playerPos, sampleCorridorPoint, 102, 68, 32, 5.5, 2.45, 5.1) ||
        spawnedAny;
    }

    if (spawnedAny) {
      waveNumber += 1;
    }
    return spawnedAny;
  }

  // ============================================================================
  // Projectiles
  // ============================================================================

  function firePlayerTracer(
    ctx: CombatFrameContext,
    lockEnemy: EnemyEntity | null,
  ): void {
    let bolt: TracerBolt | null = null;
    for (let i = 0; i < tracers.length; i++) {
      if (!tracers[i].active) {
        bolt = tracers[i];
        break;
      }
    }
    if (!bolt) return;

    const localOffset = barrelToggle % 2 === 0 ? CANNON_OFFSET_L : CANNON_OFFSET_R;
    barrelToggle = (barrelToggle + 1) & 1;

    tmpA.copy(localOffset).applyQuaternion(ctx.playerQuat).add(ctx.playerPos);
    const boltSpeed = Math.max(220, ctx.playerSpeed + PLAYER_BOLT_SPEED_EXTRA);

    if (lockEnemy && lockEnemy.active) {
      // Generous smart-lead toward locked enemy's predicted intercept
      const dist = tmpA.distanceTo(lockEnemy.pos);
      const tLead = clamp(dist / Math.max(0.0001, boltSpeed), 0, 0.9);
      tmpB.copy(lockEnemy.pos).addScaledVector(lockEnemy.vel, tLead * 0.78);
      tmpDir.subVectors(tmpB, tmpA);
      safeNormalize(tmpDir, ctx.playerForward.x, ctx.playerForward.y, ctx.playerForward.z);
    } else {
      // Converge alternating cannons softly onto a 95m forward point
      tmpB.copy(ctx.playerPos).addScaledVector(ctx.playerForward, 95);
      tmpDir.subVectors(tmpB, tmpA);
      safeNormalize(tmpDir, ctx.playerForward.x, ctx.playerForward.y, ctx.playerForward.z);
    }

    bolt.active = true;
    bolt.life = PLAYER_BOLT_MAX_LIFE;
    bolt.pos.copy(tmpA);
    bolt.prevPos.copy(tmpA);
    bolt.vel.copy(tmpDir).multiplyScalar(boltSpeed);
    bolt.group.position.copy(tmpA);
    tmpQuat.setFromUnitVectors(WORLD_UP, tmpDir);
    bolt.group.quaternion.copy(tmpQuat);
    bolt.group.visible = true;

    spawnMuzzle(tmpA, 2.75, 0.085, 1.65, 1.38, 0.76);
  }

  function fireEnemyShot(
    e: EnemyEntity,
    targetPos: THREE.Vector3,
    targetForward: THREE.Vector3,
    targetSpeed: number,
  ): void {
    let shot: EnemyShot | null = null;
    for (let i = 0; i < enemyShots.length; i++) {
      if (!enemyShots[i].active) {
        shot = enemyShots[i];
        break;
      }
    }
    if (!shot) return;

    e.rig.chargeAnchor.getWorldPosition(tmpA);
    const distToTarget = tmpA.distanceTo(targetPos);
    const flightTime = clamp(distToTarget / Math.max(0.0001, ENEMY_SHOT_SPEED), 0, 1.8);
    // Gentle predictive lead (~0.42x intercept blend, capped at 14m) so barrel rolls/banks dodge fairly
    const safeSpeed = Number.isFinite(targetSpeed) ? Math.max(0, targetSpeed) : 0;
    tmpB.copy(targetForward);
    safeNormalize(tmpB, 0, 0, -1);
    const leadOffset = Math.min(14, safeSpeed * flightTime * 0.42);
    tmpC.copy(targetPos).addScaledVector(tmpB, leadOffset);
    tmpDir.subVectors(tmpC, tmpA);
    safeNormalize(tmpDir, 0, 0, 1);

    shot.active = true;
    shot.life = ENEMY_SHOT_MAX_LIFE;
    shot.grazed = false;
    shot.deflected = false;
    shot.historyTimer = 0;
    shot.pos.copy(tmpA);
    shot.vel.copy(tmpDir).multiplyScalar(ENEMY_SHOT_SPEED);
    shot.group.position.copy(tmpA);
    shot.coreMat.color.setRGB(1.65, 1.18, 0.88);
    shot.haloMat.color.setRGB(1.65, 0.44, 0.24);
    shot.trailMat.color.setRGB(1.56, 0.56, 0.28);
    shot.group.visible = true;

    for (let t = 0; t < shot.trailSprites.length; t++) {
      shot.history[t].copy(tmpA);
      shot.trailSprites[t].position.copy(tmpA);
      shot.trailSprites[t].visible = true;
    }

    spawnMuzzle(tmpA, e.rig.kind === 'corsair' ? 6.2 : 4.2, 0.14, 1.65, 0.58, 0.34);
  }

  function deactivateShot(s: EnemyShot): void {
    s.active = false;
    s.group.visible = false;
    for (let t = 0; t < s.trailSprites.length; t++) {
      s.trailSprites[t].visible = false;
    }
  }

  function applyEnemyDamage(e: EnemyEntity, dmg: number): { killed: boolean; points: number } {
    const stats = ARCHETYPE_STATS[e.rig.kind];
    e.hp = Math.max(0, e.hp - dmg);
    e.hitFlashTimer = HIT_FLASH_DURATION;
    e.recoilZ = e.rig.kind === 'corsair' ? -1.45 : -2.35;

    if (e.hp <= 0) {
      // Dramatic brass & fire shatter explosion
      const isLeader = stats.isLeader;
      spawnShockwave(
        e.pos,
        isLeader ? 4.2 : 2.4,
        isLeader ? 32 : 19,
        isLeader ? 0.58 : 0.42,
        1.65,
        1.14,
        0.48,
      );
      spawnSparkBurst(
        e.pos,
        isLeader ? 44 : 26,
        24,
        isLeader ? 78 : 56,
        isLeader ? 1.55 : 1.15,
        isLeader ? 0.65 : 0.46,
        1.65,
        1.12,
        0.46,
      );
      spawnDebrisBurst(
        e.pos,
        isLeader ? 24 : 14,
        stats.debrisHex,
        stats.debrisAccentHex,
        isLeader ? 1.75 : 1.12,
      );
      pushScoreEvent(e.pos, e.rig.kind, true, isLeader, stats.killPoints);
      deactivateEnemy(e);
      return { killed: true, points: stats.killPoints };
    }

    spawnSparkBurst(e.pos, 11, 14, 38, 0.92, 0.28, 1.65, 1.38, 0.72);
    pushScoreEvent(e.pos, e.rig.kind, false, false, stats.hitPoints);
    return { killed: false, points: stats.hitPoints };
  }

  // ============================================================================
  // Lock-On Target Acquisition & Projection
  // ============================================================================

  function findBestLockTarget(
    ctx: CombatFrameContext,
  ): { enemy: EnemyEntity | null; projected: CombatLockTarget | null } {
    let best: EnemyEntity | null = null;
    let bestScore = -1e9;

    const fwd = tmpC.copy(ctx.playerForward);
    safeNormalize(fwd, 0, 0, -1);

    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active) continue;
      tmpD.subVectors(e.pos, ctx.playerPos);
      const distSq = tmpD.lengthSq();
      if (distSq < 16 || distSq > LOCK_MAX_RANGE * LOCK_MAX_RANGE) continue;
      const dist = Math.sqrt(Math.max(0.0001, distSq));
      tmpD.multiplyScalar(1 / Math.max(0.0001, dist));
      const dot = tmpD.dot(fwd);
      if (dot < LOCK_HALF_ANGLE_COS) continue;

      const distFactor = 1 - dist / LOCK_MAX_RANGE;
      const hpBonus = e.hp < e.maxHp ? 0.14 : 0;
      const leaderBonus = e.rig.kind === 'corsair' ? 0.08 : 0;
      const score = dot * 2.4 + distFactor * 0.65 + hpBonus + leaderBonus;
      if (score > bestScore) {
        bestScore = score;
        best = e;
      }
    }

    if (!best) return { enemy: null, projected: null };

    tmpProj.copy(best.pos).project(ctx.camera);
    if (
      !Number.isFinite(tmpProj.x) ||
      !Number.isFinite(tmpProj.y) ||
      !Number.isFinite(tmpProj.z) ||
      tmpProj.z < -1 ||
      tmpProj.z > 1
    ) {
      return { enemy: best, projected: null };
    }

    const sx = clamp(tmpProj.x * 0.5 + 0.5, 0.02, 0.98);
    const sy = clamp(0.5 - tmpProj.y * 0.5, 0.02, 0.98);
    lockTargetOut.x = sx;
    lockTargetOut.y = sy;
    lockTargetOut.hpRatio = clamp(best.hp / Math.max(1, best.maxHp), 0, 1);
    lockTargetOut.kind = best.rig.kind;

    return { enemy: best, projected: lockTargetOut };
  }

  // ============================================================================
  // Frame Update
  // ============================================================================

  function updateVfx(dt: number): void {
    // Muzzle flashes
    for (let i = 0; i < muzzles.length; i++) {
      const m = muzzles[i];
      if (!m.active) continue;
      m.age += dt;
      if (m.age >= m.maxAge) {
        m.active = false;
        m.group.visible = false;
        continue;
      }
      const u = clamp(m.age / Math.max(0.0001, m.maxAge), 0, 1);
      const s = m.baseScale * (0.72 + (1 - u) * 0.68);
      m.group.scale.set(s, s, 1);
      m.flareMat.opacity = (1 - u) * (1 - u);
      m.glowMat.opacity = (1 - u) * 0.85;
    }

    // Shockwave rings
    for (let i = 0; i < shockwaves.length; i++) {
      const sw = shockwaves[i];
      if (!sw.active) continue;
      sw.age += dt;
      if (sw.age >= sw.maxAge) {
        sw.active = false;
        sw.sprite.visible = false;
        continue;
      }
      const u = clamp(sw.age / Math.max(0.0001, sw.maxAge), 0, 1);
      const eased = 1 - (1 - u) * (1 - u);
      const s = sw.startScale + (sw.endScale - sw.startScale) * eased;
      sw.sprite.scale.set(s, s, 1);
      sw.mat.opacity = (1 - u) * (1 - u * 0.4) * 0.92;
    }

    // Additive spark streaks
    let sparksDirty = false;
    for (let i = 0; i < MAX_SPARKS; i++) {
      const sp = sparks[i];
      if (!sp.active) continue;
      sparksDirty = true;
      sp.age += dt;
      if (sp.age >= sp.maxAge) {
        sp.active = false;
        sparkMesh.setMatrixAt(i, zeroMatrix);
        continue;
      }
      const u = clamp(sp.age / Math.max(0.0001, sp.maxAge), 0, 1);
      const drag = Math.exp(-3.4 * dt);
      sp.vel.multiplyScalar(drag);
      sp.vel.y -= 18 * dt;
      sp.pos.addScaledVector(sp.vel, dt);

      tmpDir.copy(sp.vel);
      safeNormalize(tmpDir, 0, 1, 0);
      tmpQuat.setFromUnitVectors(WORLD_UP, tmpDir);
      const speedLen = sp.vel.length();
      const sWidth = sp.size * (1 - u * 0.72);
      const sStretch = sWidth * clamp(1 + speedLen * 0.04, 1, 3.6);
      tmpScale.set(sWidth, sStretch, sWidth);
      tmpMat.compose(sp.pos, tmpQuat, tmpScale);
      sparkMesh.setMatrixAt(i, tmpMat);

      const fade = 1 - u * u;
      tmpColor.setRGB(
        clamp(sp.r * fade, 0, 1.65),
        clamp(sp.g * fade, 0, 1.65),
        clamp(sp.b * fade, 0, 1.65),
      );
      sparkMesh.setColorAt(i, tmpColor);
    }
    if (sparksDirty) {
      sparkMesh.instanceMatrix.needsUpdate = true;
      if (sparkMesh.instanceColor) sparkMesh.instanceColor.needsUpdate = true;
    }

    // Tumbling brass/enamel hull debris shards
    let debrisDirty = false;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      const d = debris[i];
      if (!d.active) continue;
      debrisDirty = true;
      d.age += dt;
      if (d.age >= d.maxAge) {
        d.active = false;
        debrisMesh.setMatrixAt(i, zeroMatrix);
        continue;
      }
      const u = clamp(d.age / Math.max(0.0001, d.maxAge), 0, 1);
      d.vel.y -= 42 * dt;
      d.vel.multiplyScalar(Math.exp(-0.85 * dt));
      d.pos.addScaledVector(d.vel, dt);
      d.rot.addScaledVector(d.angVel, dt);
      tmpEuler.set(d.rot.x, d.rot.y, d.rot.z);
      tmpQuat.setFromEuler(tmpEuler);
      const s = d.scale * (u > 0.72 ? (1 - u) / 0.28 : 1);
      tmpScale.set(s, s, s);
      tmpMat.compose(d.pos, tmpQuat, tmpScale);
      debrisMesh.setMatrixAt(i, tmpMat);
      debrisMesh.setColorAt(i, d.color);
    }
    if (debrisDirty) {
      debrisMesh.instanceMatrix.needsUpdate = true;
      if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
    }
  }

  function update(dtRaw: number, elapsed: number, ctx: CombatFrameContext): CombatUpdateResult {
    const dt = clamp(dtRaw, 0, 0.08);
    activeScoreEvents.length = 0;

    result.hits = 0;
    result.kills = 0;
    result.leaderKills = 0;
    result.playerDamaged = 0;
    result.deflected = 0;
    result.enemyGrazed = 0;
    result.waveSpawned = false;
    result.waveNumber = waveNumber;
    result.enemyFired = false;
    result.enemyCharging = false;
    result.playerFired = false;
    result.enemiesAlive = 0;
    result.lockTarget = null;
    result.hasIncomingShot = false;

    if (!ctx.isPlaying) {
      // Gently spin rotors & fade VFX if paused/title while visible
      updateVfx(dt);
      let aliveCount = 0;
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i];
        if (!e.active) continue;
        aliveCount += 1;
        for (let r = 0; r < e.rig.rotors.length; r++) {
          const rot = e.rig.rotors[r];
          rot.obj.rotation[rot.axis] += rot.speed * dt * 0.5;
        }
      }
      result.enemiesAlive = aliveCount;
      return result;
    }

    // Count active enemies & currently telegraphing shooters
    let aliveCount = 0;
    let chargingCount = 0;
    for (let i = 0; i < enemies.length; i++) {
      if (enemies[i].active) {
        aliveCount += 1;
        if (enemies[i].chargeTimer > 0) chargingCount += 1;
      }
    }

    // Periodic escalating wave spawner
    if (ctx.allowWaves && aliveCount === 0) {
      waveTimer -= dt;
      if (waveTimer <= 0) {
        const spawned = spawnWave(ctx.playerPos, ctx.sector, ctx.sampleCorridorPoint, false);
        if (spawned) {
          result.waveSpawned = true;
          result.waveNumber = waveNumber;
          waveTimer = WAVE_RESPAWN_DELAY;
        } else {
          waveTimer = 1.0;
        }
      }
    }

    // Update enemies (dogfight standoff weave, banking, telegraph flare & firing)
    const maxConcurrentChargers = ctx.sector >= 3 ? 2 : 1;
    let refreshedAlive = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active) continue;

      const stats = ARCHETYPE_STATS[e.rig.kind];
      e.age += dt;
      e.enteringProgress = Math.min(1, e.enteringProgress + dt * 0.9);

      const tWave = elapsed * stats.weaveSpeed + e.phase;
      const desiredZ = ctx.playerPos.z - e.standoffDist + Math.sin(tWave * 0.52) * 5.2;
      ctx.sampleCorridorPoint(desiredZ, tmpCorridor);

      const targetX = tmpCorridor.x + e.formOffsetX + Math.sin(tWave) * stats.weaveAmpX;
      const targetY = clamp(
        tmpCorridor.y + e.formOffsetY + Math.cos(tWave * 0.83) * stats.weaveAmpY,
        -26,
        92,
      );

      const prevPosX = e.pos.x;
      const prevPosY = e.pos.y;
      const prevPosZ = e.pos.z;

      const dampRate = e.rig.kind === 'wasp' ? 4.4 : e.rig.kind === 'lantern' ? 3.2 : 2.3;
      e.pos.x = safeDamp(e.pos.x, targetX, dampRate, dt);
      e.pos.y = safeDamp(e.pos.y, targetY, dampRate, dt);
      // Maintain heroically close dogfight range ahead of player
      const zRate = e.pos.z < ctx.playerPos.z - 122 ? 2.8 : 6.2;
      e.pos.z = safeDamp(e.pos.z, desiredZ, zRate, dt);

      if (dt > 0.0001) {
        e.vel.set(
          (e.pos.x - prevPosX) / dt,
          (e.pos.y - prevPosY) / dt,
          (e.pos.z - prevPosZ) / dt,
        );
      }

      // Dramatic bank into lateral weaves + nose facing player
      const lateralSpeed = (e.pos.x - e.prevX) / Math.max(0.001, dt);
      e.prevX = e.pos.x;
      const desiredBank = clamp(-lateralSpeed * 0.022, -0.68, 0.68);
      e.bankAngle = safeDamp(e.bankAngle, desiredBank, 6.5, dt);
      const desiredPitch = clamp((ctx.playerPos.y - e.pos.y) * 0.008, -0.26, 0.26);
      e.pitchAngle = safeDamp(e.pitchAngle, desiredPitch, 5.0, dt);

      e.recoilZ = safeDamp(e.recoilZ, 0, 12.0, dt);
      e.rig.root.position.copy(e.pos);
      e.rig.root.lookAt(ctx.playerPos);
      e.rig.body.position.set(0, 0, e.recoilZ);
      e.rig.body.rotation.set(e.pitchAngle, 0, e.bankAngle);

      // Animate propellers, turret tracking & fluttering vanes
      for (let r = 0; r < e.rig.rotors.length; r++) {
        const rot = e.rig.rotors[r];
        rot.obj.rotation[rot.axis] += rot.speed * dt;
      }
      for (let v = 0; v < e.rig.flutterVanes.length; v++) {
        e.rig.flutterVanes[v].rotation.y = Math.sin(elapsed * 18 + e.phase) * 0.22;
      }
      if (e.rig.turretPivot) {
        e.rig.turretPivot.rotation.y = Math.sin(elapsed * 1.1 + e.phase) * 0.14;
      }
      for (let ex = 0; ex < e.rig.exhaustCones.length; ex++) {
        const flicker = 0.86 + Math.sin(elapsed * 29 + e.phase * 3 + ex * 2.1) * 0.18;
        e.rig.exhaustCones[ex].scale.set(1, 1, flicker);
      }
      for (let b = 0; b < e.rig.beaconSprites.length; b++) {
        const pulse = 3.8 + Math.sin(elapsed * 6.5 + b * Math.PI) * 1.25;
        e.rig.beaconSprites[b].scale.set(pulse, pulse, 1);
      }

      // Hit flash decay (crisp white-gold glow)
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        const f = clamp(e.hitFlashTimer / HIT_FLASH_DURATION, 0, 1);
        for (let m = 0; m < e.rig.flashMaterials.length; m++) {
          e.rig.flashMaterials[m].emissive
            .copy(e.rig.flashBaseColors[m])
            .lerp(tmpFlashGold, f * 0.92);
        }
      } else {
        for (let m = 0; m < e.rig.flashMaterials.length; m++) {
          e.rig.flashMaterials[m].emissive.copy(e.rig.flashBaseColors[m]);
        }
      }

      // Telegraphing & firing plasma orbs
      const distToPlayer = e.pos.distanceTo(ctx.playerPos);
      const canFireRange = distToPlayer > 44 && distToPlayer < 136 && e.pos.z < ctx.playerPos.z - 28;
      if (e.chargeTimer > 0) {
        e.chargeTimer -= dt;
        result.enemyCharging = true;
        const chargeProgress = clamp(1 - e.chargeTimer / TELEGRAPH_DURATION, 0, 1);
        const rapidPulse = 0.72 + Math.sin(elapsed * 38 + e.phase) * 0.3;
        const baseScale = e.rig.kind === 'corsair' ? 11.4 : e.rig.kind === 'lantern' ? 8.6 : 5.8;
        const fScale = baseScale * (0.38 + chargeProgress * 0.95) * rapidPulse;

        e.rig.chargeFlare.visible = true;
        e.rig.chargeGlint.visible = true;
        e.rig.chargeFlare.scale.set(fScale, fScale, 1);
        e.rig.chargeGlint.scale.set(fScale * 1.45, fScale * 1.45, 1);
        (e.rig.chargeFlare.material as THREE.SpriteMaterial).opacity = 0.45 + chargeProgress * 0.55;
        (e.rig.chargeGlint.material as THREE.SpriteMaterial).opacity = 0.35 + chargeProgress * 0.65;
        e.rig.chargeGlint.material.rotation = elapsed * 4.5 + e.phase;

        // Eye lens flares hot coral-white while charging
        e.rig.eyeMat.color.setRGB(
          clamp(1.65, 0, 1.65),
          clamp(0.45 + chargeProgress * 0.95, 0, 1.65),
          clamp(0.28 + chargeProgress * 0.68, 0, 1.65),
        );

        if (e.chargeTimer <= 0) {
          e.chargeTimer = 0;
          e.rig.chargeFlare.visible = false;
          e.rig.chargeGlint.visible = false;
          e.rig.eyeMat.color.copy(e.rig.eyeBaseColor);
          if (canFireRange) {
            fireEnemyShot(e, ctx.playerPos, ctx.playerForward, ctx.playerSpeed);
            result.enemyFired = true;
          }
          e.fireCooldown =
            stats.fireCooldownMin + fxRng() * (stats.fireCooldownMax - stats.fireCooldownMin);
        }
      } else {
        e.fireCooldown -= dt;
        if (
          e.fireCooldown <= 0 &&
          canFireRange &&
          e.enteringProgress > 0.45 &&
          chargingCount < maxConcurrentChargers
        ) {
          e.chargeTimer = TELEGRAPH_DURATION;
          chargingCount += 1;
          result.enemyCharging = true;
        }
      }

      // Retire only if way behind player (safety)
      if (e.pos.z > ctx.playerPos.z + 25) {
        deactivateEnemy(e);
        continue;
      }

      refreshedAlive += 1;
    }

    // Soft-lock target scan + HUD projection
    const lock = findBestLockTarget(ctx);
    result.lockTarget = lock.projected;

    // Player twin brass cannons
    fireTimer = Math.max(0, fireTimer - dt);
    if (ctx.isFiring && fireTimer <= 0) {
      firePlayerTracer(ctx, lock.enemy);
      fireTimer = FIRE_CADENCE;
      result.playerFired = true;
    }

    // Update Player Tracer Bolts & segment-sphere hit detection
    for (let i = 0; i < tracers.length; i++) {
      const bolt = tracers[i];
      if (!bolt.active) continue;
      bolt.life -= dt;
      if (bolt.life <= 0) {
        bolt.active = false;
        bolt.group.visible = false;
        continue;
      }
      bolt.prevPos.copy(bolt.pos);
      bolt.pos.addScaledVector(bolt.vel, dt);
      bolt.group.position.copy(bolt.pos);

      let hitEnemy: EnemyEntity | null = null;
      for (let j = 0; j < enemies.length; j++) {
        const e = enemies[j];
        if (!e.active) continue;
        const r = ARCHETYPE_STATS[e.rig.kind].hitRadius + PLAYER_BOLT_HIT_PAD;
        const dSq = segmentSphereDistSq(
          bolt.prevPos.x,
          bolt.prevPos.y,
          bolt.prevPos.z,
          bolt.pos.x,
          bolt.pos.y,
          bolt.pos.z,
          e.pos.x,
          e.pos.y,
          e.pos.z,
        );
        if (dSq <= r * r) {
          hitEnemy = e;
          break;
        }
      }

      if (hitEnemy) {
        bolt.active = false;
        bolt.group.visible = false;
        const dmgRes = applyEnemyDamage(hitEnemy, 1);
        result.hits += 1;
        if (dmgRes.killed) {
          result.kills += 1;
          refreshedAlive = Math.max(0, refreshedAlive - 1);
          if (ARCHETYPE_STATS[hitEnemy.rig.kind].isLeader) {
            result.leaderKills += 1;
          }
        }
      }
    }

    // Update Enemy Plasma Shots & player counter-play (graze / barrel-roll deflect / hit)
    for (let i = 0; i < enemyShots.length; i++) {
      const s = enemyShots[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        deactivateShot(s);
        continue;
      }

      tmpB.copy(s.pos);
      s.pos.addScaledVector(s.vel, dt);
      s.group.position.copy(s.pos);

      // Update trailing wake sprites
      s.historyTimer += dt;
      if (s.historyTimer >= 0.028) {
        s.historyTimer = 0;
        for (let t = s.trailSprites.length - 1; t >= 1; t--) {
          s.history[t].copy(s.history[t - 1]);
        }
        s.history[0].copy(tmpB);
      }
      for (let t = 0; t < s.trailSprites.length; t++) {
        s.trailSprites[t].position.lerp(s.history[t], clamp(dt * 26, 0, 1));
      }

      if (s.deflected) {
        // Deflected plasma bolt can slam enemies back for bonus damage!
        for (let j = 0; j < enemies.length; j++) {
          const e = enemies[j];
          if (!e.active) continue;
          const r = ARCHETYPE_STATS[e.rig.kind].hitRadius + 2.4;
          const dSq = segmentSphereDistSq(
            tmpB.x,
            tmpB.y,
            tmpB.z,
            s.pos.x,
            s.pos.y,
            s.pos.z,
            e.pos.x,
            e.pos.y,
            e.pos.z,
          );
          if (dSq <= r * r) {
            deactivateShot(s);
            const dmgRes = applyEnemyDamage(e, 2);
            result.hits += 1;
            if (dmgRes.killed) {
              result.kills += 1;
              refreshedAlive = Math.max(0, refreshedAlive - 1);
              if (ARCHETYPE_STATS[e.rig.kind].isLeader) {
                result.leaderKills += 1;
              }
            }
            break;
          }
        }
        continue;
      }

      const dSqPlayer = segmentSphereDistSq(
        tmpB.x,
        tmpB.y,
        tmpB.z,
        s.pos.x,
        s.pos.y,
        s.pos.z,
        ctx.playerPos.x,
        ctx.playerPos.y,
        ctx.playerPos.z,
      );

      if (s.pos.z < ctx.playerPos.z + 6 && ctx.playerPos.z - s.pos.z < 125) {
        result.hasIncomingShot = true;
      }

      if (ctx.isRolling && dSqPlayer <= PLAYER_DEFLECT_RADIUS * PLAYER_DEFLECT_RADIUS) {
        // Epic barrel-roll deflection!
        s.deflected = true;
        s.life = 1.6;
        s.coreMat.color.setRGB(1.65, 1.56, 1.05);
        s.haloMat.color.setRGB(1.65, 1.32, 0.56);
        s.trailMat.color.setRGB(1.62, 1.24, 0.44);

        if (lock.enemy && lock.enemy.active) {
          tmpDir.subVectors(lock.enemy.pos, s.pos);
        } else {
          tmpDir.copy(ctx.playerForward);
        }
        safeNormalize(tmpDir, 0, 0, -1);
        s.vel.copy(tmpDir).multiplyScalar(ENEMY_DEFLECT_SPEED);

        spawnShockwave(s.pos, 1.8, 12.5, 0.34, 1.65, 1.36, 0.62);
        spawnSparkBurst(s.pos, 18, 22, 52, 1.15, 0.36, 1.65, 1.44, 0.72);
        result.deflected += 1;
      } else if (dSqPlayer <= PLAYER_HIT_RADIUS * PLAYER_HIT_RADIUS) {
        spawnShockwave(s.pos, 1.5, 9.5, 0.28, 1.65, 0.56, 0.34);
        spawnSparkBurst(s.pos, 16, 18, 44, 1.05, 0.32, 1.65, 0.62, 0.32);
        deactivateShot(s);
        result.playerDamaged += 1;
      } else if (!s.grazed && dSqPlayer <= PLAYER_GRAZE_RADIUS * PLAYER_GRAZE_RADIUS) {
        s.grazed = true;
        spawnSparkBurst(s.pos, 6, 8, 24, 0.72, 0.22, 1.65, 1.28, 0.68);
        result.enemyGrazed += 1;
      } else if (s.pos.z > ctx.playerPos.z + 32) {
        deactivateShot(s);
      }
    }

    updateVfx(dt);
    result.enemiesAlive = refreshedAlive;
    result.waveNumber = waveNumber;
    return result;
  }

  function reset(): void {
    for (let i = 0; i < enemies.length; i++) {
      deactivateEnemy(enemies[i]);
    }
    for (let i = 0; i < tracers.length; i++) {
      tracers[i].active = false;
      tracers[i].group.visible = false;
    }
    for (let i = 0; i < enemyShots.length; i++) {
      deactivateShot(enemyShots[i]);
    }
    for (let i = 0; i < muzzles.length; i++) {
      muzzles[i].active = false;
      muzzles[i].group.visible = false;
    }
    for (let i = 0; i < shockwaves.length; i++) {
      shockwaves[i].active = false;
      shockwaves[i].sprite.visible = false;
    }
    for (let i = 0; i < MAX_SPARKS; i++) {
      sparks[i].active = false;
      sparkMesh.setMatrixAt(i, zeroMatrix);
    }
    sparkMesh.instanceMatrix.needsUpdate = true;
    for (let i = 0; i < MAX_DEBRIS; i++) {
      debris[i].active = false;
      debrisMesh.setMatrixAt(i, zeroMatrix);
    }
    debrisMesh.instanceMatrix.needsUpdate = true;

    waveNumber = 0;
    waveTimer = WAVE_INITIAL_DELAY;
    fireTimer = 0;
    barrelToggle = 0;
    activeScoreEvents.length = 0;
    activeSnapshots.length = 0;
  }

  function setVisible(v: boolean): void {
    rootGroup.visible = v;
  }

  function forceSpawnWave(
    playerPos: THREE.Vector3,
    sector: number,
    sampleCorridorPoint: (z: number, out: THREE.Vector3) => THREE.Vector3,
  ): void {
    spawnWave(playerPos, sector, sampleCorridorPoint, true);
    waveTimer = WAVE_RESPAWN_DELAY;
  }

  function getActiveEnemies(): ReadonlyArray<CombatEnemySnapshot> {
    activeSnapshots.length = 0;
    for (let i = 0; i < enemies.length; i++) {
      const e = enemies[i];
      if (!e.active) continue;
      const idx = activeSnapshots.length;
      if (idx >= MAX_ENEMY_SNAPSHOTS) break;
      const snap = snapshotPool[idx];
      snap.pos.copy(e.pos);
      snap.kind = e.rig.kind;
      snap.hp = e.hp;
      snap.maxHp = e.maxHp;
      activeSnapshots.push(snap);
    }
    return activeSnapshots;
  }

  function dispose(): void {
    scene.remove(rootGroup);
    for (let i = 0; i < assets.geometries.length; i++) {
      assets.geometries[i].dispose();
    }
    for (let i = 0; i < assets.materials.length; i++) {
      assets.materials[i].dispose();
    }
    for (let i = 0; i < assets.textures.length; i++) {
      assets.textures[i].dispose();
    }
  }

  return {
    update,
    reset,
    setVisible,
    forceSpawnWave,
    getActiveEnemies,
    dispose,
  };
}
