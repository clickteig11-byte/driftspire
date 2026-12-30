import * as THREE from 'three';
import { BIOMES, WORLD_CONSTANTS } from './types';
import type { BiomeId } from './types';

export interface WorldTextures {
  limestone: THREE.Texture;
  limestoneBump: THREE.Texture;
  limestoneNormal?: THREE.Texture;
  meadow: THREE.Texture;
  meadowBump: THREE.Texture;
  meadowNormal?: THREE.Texture;
  marble: THREE.Texture;
  marbleBump: THREE.Texture;
  marbleNormal?: THREE.Texture;
  brass: THREE.Texture;
  wood: THREE.Texture;
  sailCloth: THREE.Texture;
  terracotta?: THREE.Texture;
  plaster?: THREE.Texture;
  leafCard?: THREE.Texture;
}

export interface SolidCollider {
  id: number;
  kind: 'sphere' | 'cylinder' | 'box';
  pos: THREE.Vector3;
  radius: number;       // sphere/cylinder radius
  halfHeight?: number;  // cylinder half-height
  halfExtents?: THREE.Vector3; // box half-extents
  grazed: boolean;
  label: string;        // e.g. 'cliff', 'spire', 'arch'
}

export interface WorldRing {
  id: number;
  pos: THREE.Vector3;
  radius: number;
  passed: boolean;
  passAnim: number;
  isSectorGate: boolean;
  mesh: THREE.Group;
  innerGyro: THREE.Object3D;
  glowMat: THREE.MeshStandardMaterial;
  chunkIndex: number;
}

export interface WorldShard {
  id: number;
  pos: THREE.Vector3;
  baseY: number;
  phase: number;
  collected: boolean;
  magnetized?: boolean;
  mesh: THREE.Object3D;
  chunkIndex: number;
}

export interface WorldThermal {
  id: number;
  pos: THREE.Vector3;   // center of column at mid-height
  bottomY: number;
  topY: number;
  radius: number;
  mesh: THREE.Group;
  chunkIndex: number;
}

export interface WorldMine {
  id: number;
  pos: THREE.Vector3;
  radius: number;
  destroyed: boolean;
  mesh: THREE.Group;
  chunkIndex: number;
}

export interface Waypoint {
  pos: THREE.Vector3;
  chunkIndex: number;
}

export interface WorldGenSystem {
  group: THREE.Group;
  rings: WorldRing[];
  shards: WorldShard[];
  thermals: WorldThermal[];
  mines: WorldMine[];
  colliders: SolidCollider[];
  waypoints: Waypoint[];
  setBiomeTint: (biomeId: BiomeId) => void;
  reset: (seed?: number) => void;
  update: (dt: number, elapsed: number, playerZ: number) => void;
  markRingPassed: (ring: WorldRing) => void;
  markShardCollected: (shard: WorldShard) => void;
  markMineDestroyed: (mine: WorldMine) => void;
  sampleCorridorPoint: (z: number, out: THREE.Vector3) => THREE.Vector3;
  dispose: () => void;
}

type Rng = () => number;

type Archetype = 0 | 1 | 2 | 3 | 4;
// 0 = Twin Arch Canyon
// 1 = Spire Ring-Run
// 2 = Windmill Atoll
// 3 = Hanging Bridge Thread
// 4 = Grand Sanctuary Gate

interface AnimatedWindmill {
  rotor: THREE.Object3D;
  speed: number;
  phase: number;
}

interface AnimatedPennant {
  segments: THREE.Object3D[];
  phase: number;
  speed: number;
  amp: number;
}

interface AnimatedFoliageSway {
  obj: THREE.Object3D;
  baseRotX: number;
  baseRotZ: number;
  phase: number;
  amp: number;
}

interface AnimatedMistPuff {
  obj: THREE.Object3D;
  baseY: number;
  baseScale: number;
  phase: number;
  speed: number;
}

interface AnimatedRingVisual {
  ring: WorldRing;
  passWave: THREE.Mesh;
  passWaveMat: THREE.MeshBasicMaterial;
  runePins: THREE.Object3D[];
  gyro2: THREE.Object3D | null;
  ribbons: AnimatedPennant[];
  phase: number;
}

interface AnimatedMineVisual {
  mine: WorldMine;
  body: THREE.Object3D;
  warnRing: THREE.Mesh;
  warnMat: THREE.MeshBasicMaterial;
  baseY: number;
  phase: number;
}

interface CorridorCurve {
  chunkIndex: number;
  zEntry: number;
  zExit: number;
  p0x: number;
  p0y: number;
  p1x: number;
  p1y: number;
  m0x: number;
  m0y: number;
  m1x: number;
  m1y: number;
}

interface ChunkData {
  index: number;
  group: THREE.Group;
  curve: CorridorCurve;
  disposableGeos: THREE.BufferGeometry[];
  disposableMats: THREE.Material[];
  windmills: AnimatedWindmill[];
  pennants: AnimatedPennant[];
  foliageSway: AnimatedFoliageSway[];
  mistPuffs: AnimatedMistPuff[];
  ringVisuals: AnimatedRingVisual[];
  mineVisuals: AnimatedMineVisual[];
}

interface TriplanarUniforms {
  uTriplanarScale: { value: number };
  uTriplanarSharpness: { value: number };
  uStrataStrength: { value: number };
  uMossStrength: { value: number };
  uMossColor: { value: THREE.Color };
  uCreviceColor: { value: THREE.Color };
}

interface SharedAssets {
  mats: {
    limestoneStrata: THREE.MeshStandardMaterial;
    meadowVertex: THREE.MeshStandardMaterial;
    marble: THREE.MeshStandardMaterial;
    plasterWarm: THREE.MeshStandardMaterial;
    plasterCream: THREE.MeshStandardMaterial;
    plasterBlush: THREE.MeshStandardMaterial;
    terracotta: THREE.MeshStandardMaterial;
    brass: THREE.MeshStandardMaterial;
    brassAntique: THREE.MeshStandardMaterial;
    wood: THREE.MeshStandardMaterial;
    sailCloth: THREE.MeshStandardMaterial;
    foliageLight: THREE.MeshStandardMaterial;
    foliageMid: THREE.MeshStandardMaterial;
    foliageDark: THREE.MeshStandardMaterial;
    foliageCardLight: THREE.MeshStandardMaterial;
    foliageCardDark: THREE.MeshStandardMaterial;
    ivyCardLight: THREE.MeshStandardMaterial;
    ivyCardDark: THREE.MeshStandardMaterial;
    ivyCardSoft: THREE.MeshStandardMaterial;
    pennantCrimson: THREE.MeshStandardMaterial;
    pennantOchre: THREE.MeshStandardMaterial;
    mineIron: THREE.MeshStandardMaterial;
    mineCoral: THREE.MeshStandardMaterial;
    shardCrystal: THREE.ShaderMaterial;
    windowShutter: THREE.MeshStandardMaterial;
    windowGlass: THREE.MeshStandardMaterial;
    lanternGlow: THREE.MeshStandardMaterial;
    aoContact: THREE.MeshBasicMaterial;
    waterfall: THREE.ShaderMaterial;
    waterfallCore: THREE.ShaderMaterial;
    mistPuff: THREE.MeshBasicMaterial;
    chimneySmoke: THREE.MeshBasicMaterial;
    surfRing: THREE.ShaderMaterial;
    thermalRibbon: THREE.ShaderMaterial;
    thermalBaseMist: THREE.MeshBasicMaterial;
    thermalCore: THREE.MeshBasicMaterial;
  };
  triplanar: {
    limestone: TriplanarUniforms;
    meadow: TriplanarUniforms;
    marble: TriplanarUniforms;
  };
  shaderTimeUniforms: { value: number }[];
  geos: {
    unitBox: THREE.BoxGeometry;
    unitCyl: THREE.CylinderGeometry;
    aoDisc: THREE.CircleGeometry;
    trunkSlim: THREE.CylinderGeometry;
    boulder: THREE.BufferGeometry;
    cypressLobe: THREE.BufferGeometry;
    pineLobe: THREE.BufferGeometry;
    leafCrossCard: THREE.BufferGeometry;
    ivyCurtain: THREE.BufferGeometry;
    columnShaft: THREE.CylinderGeometry;
    columnCap: THREE.CylinderGeometry;
    columnBase: THREE.BoxGeometry;
    obeliskShaft: THREE.CylinderGeometry;
    obeliskTip: THREE.ConeGeometry;
    shardCore: THREE.BufferGeometry;
    shardGimbalOuter: THREE.TorusGeometry;
    shardGimbalInner: THREE.TorusGeometry;
    shardPip: THREE.OctahedronGeometry;
    mineCore: THREE.SphereGeometry;
    mineBand: THREE.TorusGeometry;
    mineSpike: THREE.ConeGeometry;
    mineWarn: THREE.TorusGeometry;
    windmillTower: THREE.CylinderGeometry;
    windmillRoof: THREE.ConeGeometry;
    windmillHub: THREE.CylinderGeometry;
    windmillSpar: THREE.BoxGeometry;
    windmillSail: THREE.BoxGeometry;
    pennantPole: THREE.CylinderGeometry;
    pennantSeg0: THREE.PlaneGeometry;
    pennantSeg1: THREE.PlaneGeometry;
    pennantSeg2: THREE.PlaneGeometry;
    archBannerCloth: THREE.BufferGeometry;
    archBannerHem: THREE.BufferGeometry;
    archBannerSelvedge: THREE.BufferGeometry;
    ribbonSeg0: THREE.BufferGeometry;
    ribbonSeg1: THREE.BufferGeometry;
    ribbonClamp: THREE.BufferGeometry;
    runeChevron: THREE.ExtrudeGeometry;
    ringTorusStd: THREE.TorusGeometry;
    ringTrimStd: THREE.TorusGeometry;
    ringGyroStd: THREE.TorusGeometry;
    ringWaveStd: THREE.TorusGeometry;
    ringTorusSector: THREE.TorusGeometry;
    ringTrimSector: THREE.TorusGeometry;
    ringGyroSector: THREE.TorusGeometry;
    ringGyroInnerSector: THREE.TorusGeometry;
    ringWaveSector: THREE.TorusGeometry;
    ringClasp: THREE.BoxGeometry;
    ringFin: THREE.ExtrudeGeometry;
    garlandFlag: THREE.BufferGeometry;
    mistPlane: THREE.PlaneGeometry;
    surfRingDisc: THREE.RingGeometry;
    thermalBaseDisc: THREE.CircleGeometry;
    thermalCoreCyl: THREE.CylinderGeometry;
  };
  allMats: THREE.Material[];
  allGeos: THREE.BufferGeometry[];
  ownedTextures: THREE.Texture[];
}

// =========================================================================
// Deterministic PRNG & 3D Value Noise Helpers
// =========================================================================

function makeRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng: Rng, min: number, max: number): number {
  return min + rng() * (max - min);
}

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash3i(ix: number, iy: number, iz: number, seed: number): number {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iy, 668265263) +
    Math.imul(iz, 2147483647) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function valueNoise3D(x: number, y: number, z: number, seed: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fy = y - iy;
  const fz = z - iz;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const sz = fz * fz * (3 - 2 * fz);

  const n000 = hash3i(ix, iy, iz, seed);
  const n100 = hash3i(ix + 1, iy, iz, seed);
  const n010 = hash3i(ix, iy + 1, iz, seed);
  const n110 = hash3i(ix + 1, iy + 1, iz, seed);
  const n001 = hash3i(ix, iy, iz + 1, seed);
  const n101 = hash3i(ix + 1, iy, iz + 1, seed);
  const n011 = hash3i(ix, iy + 1, iz + 1, seed);
  const n111 = hash3i(ix + 1, iy + 1, iz + 1, seed);

  const nx00 = n000 + (n100 - n000) * sx;
  const nx10 = n010 + (n110 - n010) * sx;
  const nx01 = n001 + (n101 - n001) * sx;
  const nx11 = n011 + (n111 - n011) * sx;

  const nxy0 = nx00 + (nx10 - nx00) * sy;
  const nxy1 = nx01 + (nx11 - nx01) * sy;

  return nxy0 + (nxy1 - nxy0) * sz;
}

function fbm3D(x: number, y: number, z: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = 1.0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += (valueNoise3D(x * freq, y * freq, z * freq, seed + i * 37) * 2 - 1) * amp;
    norm += amp;
    freq *= 2.04;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0;
}

function evalHermite(p0: number, m0: number, p1: number, m1: number, u: number): number {
  const u2 = u * u;
  const u3 = u2 * u;
  const h00 = 2 * u3 - 3 * u2 + 1;
  const h10 = u3 - 2 * u2 + u;
  const h01 = -2 * u3 + 3 * u2;
  const h11 = u3 - u2;
  return h00 * p0 + h10 * m0 + h01 * p1 + h11 * m1;
}

function sampleCurve(curve: CorridorCurve, z: number, out: THREE.Vector3): THREE.Vector3 {
  const span = curve.zEntry - curve.zExit;
  const u = clamp((curve.zEntry - z) / span, 0, 1);
  out.set(
    evalHermite(curve.p0x, curve.m0x, curve.p1x, curve.m1x, u),
    evalHermite(curve.p0y, curve.m0y, curve.p1y, curve.m1y, u),
    z,
  );
  return out;
}

// =========================================================================
// Procedural Fallback Textures (used seamlessly when optional maps omitted)
// =========================================================================

function createLeafCardFallback(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const rng = makeRng(4419);
    // Subtle dark interior foliage silhouette bed
    for (let i = 0; i < 42; i++) {
      const a = rng() * Math.PI * 2;
      const r = Math.pow(Math.max(0, rng()), 0.72) * 86;
      const cx = size * 0.5 + Math.cos(a) * r;
      const cy = size * 0.5 + Math.sin(a) * r;
      const len = randRange(rng, 22, 42);
      const wid = randRange(rng, 9, 17);
      const rot = a + randRange(rng, -0.7, 0.7);
      const shade = rng();
      const col = shade < 0.35 ? '#4c6d42' : shade < 0.72 ? '#789e5a' : '#a8c673';
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(rot);
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.ellipse(0, 0, len * 0.5, wid * 0.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Subtle painted leaf highlight midrib
      ctx.strokeStyle = 'rgba(235, 248, 195, 0.35)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(-len * 0.38, 0);
      ctx.lineTo(len * 0.38, 0);
      ctx.stroke();
      ctx.restore();
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

function createTerracottaFallback(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#a3472d';
    ctx.fillRect(0, 0, size, size);
    const rng = makeRng(8201);
    const cols = 8;
    const rows = 8;
    const cw = size / cols;
    const ch = size / rows;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = c * cw;
        const y = r * ch;
        const warm = randRange(rng, -18, 22);
        const rr = clamp(Math.round(192 + warm), 140, 232);
        const gg = clamp(Math.round(92 + warm * 0.65), 62, 132);
        const bb = clamp(Math.round(58 + warm * 0.45), 38, 92);
        const grad = ctx.createLinearGradient(x, y, x + cw, y);
        grad.addColorStop(0, `rgb(${rr - 32},${gg - 20},${bb - 14})`);
        grad.addColorStop(0.45, `rgb(${rr + 18},${gg + 14},${bb + 8})`);
        grad.addColorStop(1, `rgb(${rr - 40},${gg - 26},${bb - 18})`);
        ctx.fillStyle = grad;
        ctx.fillRect(x, y + 1, cw - 1, ch - 2);
        // Bottom lip shadow per barrel tile row
        ctx.fillStyle = 'rgba(42, 16, 10, 0.38)';
        ctx.fillRect(x, y + ch - 4, cw, 4);
      }
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createPlasterFallback(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#f2e9da';
    ctx.fillRect(0, 0, size, size);
    const rng = makeRng(3317);
    for (let i = 0; i < 480; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const rad = randRange(rng, 4, 24);
      const a = randRange(rng, 0.025, 0.08);
      ctx.fillStyle = rng() > 0.45 ? `rgba(214, 194, 166, ${a})` : `rgba(255, 252, 245, ${a})`;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    // Gentle warm weathered base patina
    const grad = ctx.createLinearGradient(0, size * 0.72, 0, size);
    grad.addColorStop(0, 'rgba(182, 152, 118, 0)');
    grad.addColorStop(1, 'rgba(165, 134, 100, 0.24)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, size * 0.72, size, size * 0.28);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createAoDiscTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.5);
    grad.addColorStop(0, 'rgba(18, 28, 20, 0.58)');
    grad.addColorStop(0.55, 'rgba(20, 32, 22, 0.26)');
    grad.addColorStop(1, 'rgba(20, 32, 22, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function createMistTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, size, size);
    const rng = makeRng(9012);
    for (let i = 0; i < 16; i++) {
      const a = rng() * Math.PI * 2;
      const r = rng() * 18;
      const cx = size * 0.5 + Math.cos(a) * r;
      const cy = size * 0.5 + Math.sin(a) * r;
      const rad = randRange(rng, 28, 48);
      const grad = ctx.createRadialGradient(cx, cy, 2, cx, cy, rad);
      grad.addColorStop(0, 'rgba(248, 252, 255, 0.22)');
      grad.addColorStop(0.55, 'rgba(220, 240, 248, 0.11)');
      grad.addColorStop(1, 'rgba(210, 236, 246, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Full radial mist/foam swirl texture that smoothly fades to alpha=0 at BOTH
 * exact center and outer rim so thermal discs have zero dark inner cutout hole.
 */
function createThermalMistTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x + 0.5) / size - 0.5;
        const dy = (y + 0.5) / size - 0.5;
        const r = Math.hypot(dx, dy) * 2.0; // 0 center -> 1 outer rim
        let alpha = 0;
        if (r < 0.98) {
          const ang = Math.atan2(dy, dx);
          // Soft feathered bell curve fading smoothly to zero at center AND rim
          const innerFade = smoothstep(0.0, 0.42, r);
          const outerFade = 1.0 - smoothstep(0.46, 0.96, r);
          // Gentle swirling foam wisps so mist feels organic rather than a flat ring
          const swirlA = 0.5 + 0.5 * Math.sin(ang * 3.0 + r * 6.5);
          const swirlB = 0.5 + 0.5 * Math.cos(ang * 5.0 - r * 9.0 + 1.2);
          const wisp = 0.58 + 0.26 * swirlA + 0.16 * swirlB;
          alpha = innerFade * outerFade * wisp * 0.85;
        }
        const idx = (y * size + x) * 4;
        data[idx] = 246;
        data[idx + 1] = 252;
        data[idx + 2] = 250;
        data[idx + 3] = Math.round(clamp(alpha, 0, 1) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// =========================================================================
// World-Space Triplanar Shader Injection (onBeforeCompile)
// =========================================================================

function applyTriplanarMapping(
  mat: THREE.MeshStandardMaterial,
  cacheKey: string,
  uniforms: TriplanarUniforms,
  hasNormalMap: boolean,
  hasBumpMap: boolean,
): void {
  mat.customProgramCacheKey = () =>
    `driftspire-triplanar-${cacheKey}-n${hasNormalMap ? 1 : 0}-b${hasBumpMap ? 1 : 0}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTriplanarScale = uniforms.uTriplanarScale;
    shader.uniforms.uTriplanarSharpness = uniforms.uTriplanarSharpness;
    shader.uniforms.uStrataStrength = uniforms.uStrataStrength;
    shader.uniforms.uMossStrength = uniforms.uMossStrength;
    shader.uniforms.uMossColor = uniforms.uMossColor;
    shader.uniforms.uCreviceColor = uniforms.uCreviceColor;

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vTripPos;
varying vec3 vTripNormal;`,
      )
      .replace(
        '#include <worldpos_vertex>',
        `#include <worldpos_vertex>
vec4 _tpPos = vec4( transformed, 1.0 );
#ifdef USE_BATCHING
  _tpPos = batchingMatrix * _tpPos;
#endif
#ifdef USE_INSTANCING
  _tpPos = instanceMatrix * _tpPos;
#endif
vTripPos = ( modelMatrix * _tpPos ).xyz;
vec3 _tpNorm = objectNormal;
#ifdef USE_BATCHING
  _tpNorm = mat3( batchingMatrix ) * _tpNorm;
#endif
#ifdef USE_INSTANCING
  _tpNorm = mat3( instanceMatrix ) * _tpNorm;
#endif
vTripNormal = normalize( mat3( modelMatrix ) * _tpNorm );`,
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uTriplanarScale;
uniform float uTriplanarSharpness;
uniform float uStrataStrength;
uniform float uMossStrength;
uniform vec3 uMossColor;
uniform vec3 uCreviceColor;
varying vec3 vTripPos;
varying vec3 vTripNormal;

float _tpHash31(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float _tpNoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(_tpHash31(i + vec3(0.0,0.0,0.0)), _tpHash31(i + vec3(1.0,0.0,0.0)), f.x),
        mix(_tpHash31(i + vec3(0.0,1.0,0.0)), _tpHash31(i + vec3(1.0,1.0,0.0)), f.x), f.y),
    mix(mix(_tpHash31(i + vec3(0.0,0.0,1.0)), _tpHash31(i + vec3(1.0,0.0,1.0)), f.x),
        mix(_tpHash31(i + vec3(0.0,1.0,1.0)), _tpHash31(i + vec3(1.0,1.0,1.0)), f.x), f.y),
    f.z
  );
}

vec3 _tpWeights(vec3 n, float sharp) {
  vec3 w = pow(max(abs(n), vec3(0.0001)), vec3(sharp));
  return w / max(w.x + w.y + w.z, 0.0001);
}

vec4 _tpSample(sampler2D tex, vec3 p, vec3 w) {
  return texture2D(tex, p.zy) * w.x + texture2D(tex, p.xz) * w.y + texture2D(tex, p.xy) * w.z;
}`,
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec3 _tpMNorm = normalize( vTripNormal );
  vec3 _tpMW = _tpWeights( _tpMNorm, uTriplanarSharpness );
  vec3 _tpMP = vTripPos * uTriplanarScale;
  vec4 sampledDiffuseColor = _tpSample( map, _tpMP, _tpMW );
  if ( uStrataStrength > 0.001 ) {
    float _warp = _tpNoise3( vTripPos * 0.042 ) * 3.1 + _tpNoise3( vTripPos * 0.13 ) * 0.8;
    float _bandA = 0.5 + 0.5 * sin( ( vTripPos.y + _warp ) * 0.48 );
    float _bandB = 0.5 + 0.5 * sin( ( vTripPos.y + _warp * 0.55 ) * 1.42 );
    float _strata = mix( 0.86, 1.13, _bandA * 0.72 + _bandB * 0.28 );
    sampledDiffuseColor.rgb *= mix( 1.0, _strata, uStrataStrength );
    float _crev = smoothstep( 0.2, 0.78, _tpNoise3( vTripPos * 0.11 + vec3( 7.3, 2.1, 4.9 ) ) );
    sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, sampledDiffuseColor.rgb * uCreviceColor, ( 1.0 - _crev ) * 0.28 * uStrataStrength );
  }
  if ( uMossStrength > 0.001 ) {
    float _mossNoise = _tpNoise3( vTripPos * 0.105 + vec3( 13.7, 5.2, 9.4 ) );
    float _mMask = smoothstep( 0.58, 0.86, _tpMNorm.y ) * smoothstep( 0.28, 0.74, _mossNoise );
    sampledDiffuseColor.rgb = mix( sampledDiffuseColor.rgb, uMossColor, _mMask * uMossStrength );
  }
  diffuseColor *= sampledDiffuseColor;
#endif`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#ifdef USE_NORMALMAP_TANGENTSPACE
  vec3 _tpNN = normalize( vTripNormal );
  vec3 _tpNW = _tpWeights( _tpNN, uTriplanarSharpness );
  vec3 _tpNP = vTripPos * uTriplanarScale;
  vec3 _tnX = _tpNW.x > 0.06 ? ( texture2D( normalMap, _tpNP.zy ).xyz * 2.0 - 1.0 ) : vec3( 0.0, 0.0, 1.0 );
  vec3 _tnY = _tpNW.y > 0.06 ? ( texture2D( normalMap, _tpNP.xz ).xyz * 2.0 - 1.0 ) : vec3( 0.0, 0.0, 1.0 );
  vec3 _tnZ = _tpNW.z > 0.06 ? ( texture2D( normalMap, _tpNP.xy ).xyz * 2.0 - 1.0 ) : vec3( 0.0, 0.0, 1.0 );
  _tnX.xy *= normalScale;
  _tnY.xy *= normalScale;
  _tnZ.xy *= normalScale;
  vec3 _wX = vec3( _tpNN.x * _tnX.z, _tnX.y + _tpNN.y, _tnX.x + _tpNN.z );
  vec3 _wY = vec3( _tnY.x + _tpNN.x, _tpNN.y * _tnY.z, _tnY.y + _tpNN.z );
  vec3 _wZ = vec3( _tnZ.x + _tpNN.x, _tnZ.y + _tpNN.y, _tpNN.z * _tnZ.z );
  vec3 _wBlend = normalize( _wX * _tpNW.x + _wY * _tpNW.y + _wZ * _tpNW.z );
  normal = normalize( mat3( viewMatrix ) * _wBlend );
#elif defined( USE_BUMPMAP )
  vec3 _tpBN = normalize( vTripNormal );
  vec3 _tpBW = _tpWeights( _tpBN, uTriplanarSharpness );
  vec3 _tpBP = vTripPos * uTriplanarScale;
  vec3 _tpDx = dFdx( _tpBP );
  vec3 _tpDy = dFdy( _tpBP );
  float _h0 = _tpSample( bumpMap, _tpBP, _tpBW ).x;
  float _hx = _tpSample( bumpMap, _tpBP + _tpDx, _tpBW ).x - _h0;
  float _hy = _tpSample( bumpMap, _tpBP + _tpDy, _tpBW ).x - _h0;
  normal = perturbNormalArb( - vViewPosition, normal, vec2( _hx, _hy ) * bumpScale, faceDirection );
#endif`,
      );
  };
}

// =========================================================================
// Procedural Sculpted Geometries
// =========================================================================

/**
 * Replaces any non-finite (NaN / Infinity) vertex or normal values with safe finite defaults
 * before recomputing the bounding sphere so BufferGeometry.computeBoundingSphere never logs NaN.
 */
function sanitizeGeo(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute | undefined;
  if (pos) {
    let dirty = false;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i);
      const z = pos.getZ(i);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        pos.setXYZ(
          i,
          Number.isFinite(x) ? x : 0,
          Number.isFinite(y) ? y : 0,
          Number.isFinite(z) ? z : 0,
        );
        dirty = true;
      }
    }
    if (dirty) pos.needsUpdate = true;
  }
  const norm = geo.attributes.normal as THREE.BufferAttribute | undefined;
  if (norm) {
    let dirty = false;
    for (let i = 0; i < norm.count; i++) {
      const x = norm.getX(i);
      const y = norm.getY(i);
      const z = norm.getZ(i);
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
        norm.setXYZ(i, 0, 1, 0);
        dirty = true;
      }
    }
    if (dirty) norm.needsUpdate = true;
  }
  geo.computeBoundingSphere();
  return geo;
}

type RimSampler = (angle: number) => number;

/**
 * Generates a single terraced limestone strata rock mass using multi-octave 3D noise,
 * crisp stepped shelf ledges, eroded marl hollows, and an asymmetric sweeping keel underside.
 */
function createRockMassGeo(
  rx: number,
  rz: number,
  depth: number,
  seed: number,
  radialSegs: number,
  heightSegs: number,
  keelShiftX: number,
  keelShiftZ: number,
  rimSampler: RimSampler,
): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(1, 0.08, 1, radialSegs, heightSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const cUnder = new THREE.Color('#7f7a85'); // cool atmospheric bounce shadow
  const cLower = new THREE.Color('#ab9079');
  const cMidWarm = new THREE.Color('#d8b691');
  const cShelf = new THREE.Color('#efe0c5');
  const cTopMoss = new THREE.Color('#b6bc8d');
  const tmp = new THREE.Color();

  const strataFreq = 3.2 + (seed % 5) * 0.45;
  const shelfPhase = (seed % 17) * 0.37;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i); // -0.5 .. +0.5
    const vz = pos.getZ(i);
    const t = clamp(vy + 0.5, 0, 1); // 0 keel tip -> 1 top cliff brow
    const rOrig = Math.hypot(vx, vz);
    const angle = Math.atan2(vz, vx);

    const nx = rOrig > 0.0001 ? vx / rOrig : 0;
    const nz = rOrig > 0.0001 ? vz / rOrig : 0;

    // Asymmetric sweeping root-taper underside (broad upper cliffs -> terraced belly -> sharp curved root)
    const upperWall = Math.pow(Math.max(0, t), 0.36);
    const lowerSweep = smoothstep(0.0, 0.46, t);
    let profile = lerp(upperWall * 0.72, 1.0, lowerSweep * 0.65);
    if (t > 0.86) {
      // Subtle weathered bevel tucking right into the rim lip
      profile *= 1.0 - smoothstep(0.86, 1.0, t) * 0.035;
    }

    // Terraced limestone shelf ledges alternating with eroded softer marl hollows
    const shelfWave = Math.sin(t * Math.PI * strataFreq + shelfPhase);
    const sharpShelf = Math.sign(shelfWave) * Math.pow(Math.max(0, Math.abs(shelfWave)), 0.58);
    const shelfStep = sharpShelf * 0.075 * (1.0 - smoothstep(0.88, 1.0, t)) * smoothstep(0.06, 0.25, t);

    // Multi-octave 3D noise carving angular karst flutes & facets
    const nBase = fbm3D(nx * 1.45, t * 2.1, nz * 1.45, 3, seed);
    const nDetail = fbm3D(nx * 3.1, t * 4.5, nz * 3.1, 2, seed + 71);
    const rimMul = rimSampler(angle);

    // Keep top rim faithful to rimSampler so meadow cap seats crisply with zero overhang gap
    const noiseWeight = 1.0 - smoothstep(0.92, 1.0, t);
    const radialScale = rOrig > 0.0001
      ? Math.max(0.03, (profile + shelfStep + (nBase * 0.16 + nDetail * 0.055) * noiseWeight) * rimMul)
      : 0;

    // Asymmetric keel shift pulling the rock root off-center like a sculptural floating crag
    const keelPull = Math.pow(Math.max(0, 1.0 - t), 1.55);
    const px = nx * radialScale * rx + keelShiftX * keelPull;
    const pz = nz * radialScale * rz + keelShiftZ * keelPull;

    let py: number;
    if (t > 0.992) {
      py = 0; // Crisp flat seat at y = 0 for meadow plateau
    } else {
      const tipJitter = (1.0 - t) * (nBase * 0.09) * depth;
      py = (t - 1.0) * depth + tipJitter;
    }
    pos.setXYZ(i, px, py, pz);

    // Bright balanced vertex colors (triplanar limestone multiplies cleanly on top!)
    if (t < 0.24) {
      tmp.copy(cUnder).lerp(cLower, t / 0.24);
    } else if (t < 0.82) {
      const band = 0.5 + 0.5 * Math.sin(t * Math.PI * strataFreq * 2.0 + shelfPhase + nBase * 2.0);
      tmp.copy(cLower).lerp(cMidWarm, clamp((t - 0.24) / 0.52, 0, 1));
      tmp.lerp(cShelf, band * 0.42);
    } else if (t < 0.96) {
      tmp.copy(cMidWarm).lerp(cShelf, (t - 0.82) / 0.14);
    } else {
      tmp.copy(cShelf).lerp(cTopMoss, 0.35);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return sanitizeGeo(geo);
}

/**
 * Generates a recessed beveled Mediterranean meadow plateau sitting cleanly inside the cliff rim
 * (NO overhanging mushroom lid!).
 */
function createMeadowCapGeo(
  rx: number,
  rz: number,
  domeHeight: number,
  rimSampler: RimSampler,
  seed: number,
): THREE.BufferGeometry {
  // Use radial rings so the grassy crown undulates organically instead of a flat triangle fan
  const radialSegs = 22;
  const rings = 4;
  const verts: number[] = [];
  const uvs: number[] = [];
  const cols: number[] = [];
  const indices: number[] = [];

  const cRimSoil = new THREE.Color('#8e9162');
  const cMidGrass = new THREE.Color('#8ab360');
  const cSunCrown = new THREE.Color('#b6cc74');
  const cWarmDry = new THREE.Color('#d2c87a');
  const tmp = new THREE.Color();

  // Concentric top rings + recessed beveled skirt down to y = -0.32
  const ringProfile: { rFrac: number; yFrac: number; rimColor: number }[] = [
    { rFrac: 0.0, yFrac: 1.0, rimColor: 0.0 },
    { rFrac: 0.34, yFrac: 0.94, rimColor: 0.0 },
    { rFrac: 0.68, yFrac: 0.72, rimColor: 0.12 },
    { rFrac: 0.88, yFrac: 0.42, rimColor: 0.42 },
    { rFrac: 0.935, yFrac: -0.05, rimColor: 0.88 }, // Recessed snugly INSIDE cliff rim (0.935 < 1.0)!
  ];

  // Center vertex
  const centerN = fbm3D(0, 0.5, 0, 2, seed + 13);
  verts.push(0, domeHeight * (1.0 + centerN * 0.18), 0);
  uvs.push(0.5, 0.5);
  tmp.copy(cSunCrown).lerp(cWarmDry, 0.25);
  cols.push(tmp.r, tmp.g, tmp.b);

  for (let ri = 1; ri <= rings; ri++) {
    const prof = ringProfile[ri];
    for (let si = 0; si <= radialSegs; si++) {
      const a = (si / radialSegs) * Math.PI * 2;
      const rimMul = rimSampler(a);
      const rScale = prof.rFrac * rimMul;
      const px = Math.cos(a) * rx * rScale;
      const pz = Math.sin(a) * rz * rScale;
      const n = fbm3D(px * 0.075, 0.3, pz * 0.075, 2, seed + 13);
      const undul = ri < rings ? n * domeHeight * 0.22 : 0;
      const py = prof.yFrac * domeHeight + undul;

      verts.push(px, py, pz);
      uvs.push(0.5 + Math.cos(a) * 0.48 * prof.rFrac, 0.5 + Math.sin(a) * 0.48 * prof.rFrac);

      const dryPatch = clamp(0.5 + n * 0.9, 0, 1);
      tmp.copy(cMidGrass).lerp(cSunCrown, smoothstep(0.0, 0.8, prof.yFrac));
      tmp.lerp(cWarmDry, dryPatch * 0.24 * prof.yFrac);
      tmp.lerp(cRimSoil, prof.rimColor);
      cols.push(tmp.r, tmp.g, tmp.b);
    }
  }

  const stride = radialSegs + 1;
  // Center fan (CCW facing +Y)
  for (let si = 0; si < radialSegs; si++) {
    indices.push(0, 1 + si + 1, 1 + si);
  }
  // Ring quads
  for (let ri = 1; ri < rings; ri++) {
    const rowA = 1 + (ri - 1) * stride;
    const rowB = 1 + ri * stride;
    for (let si = 0; si < radialSegs; si++) {
      const a0 = rowA + si;
      const a1 = rowA + si + 1;
      const b0 = rowB + si;
      const b1 = rowB + si + 1;
      indices.push(a0, a1, b1);
      indices.push(a0, b1, b0);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return sanitizeGeo(geo);
}

/**
 * Shared spire center lean offset so rock vertices, ledges, moss caps, crown vegetation,
 * and cypress trees all align precisely with zero floating detached discs!
 */
function sampleSpireLean(
  seed: number,
  radius: number,
  t: number,
  groundedToSea: boolean,
): { x: number; z: number } {
  const leanX = Math.sin(seed * 1.37) * radius * (groundedToSea ? 0.34 : 0.24);
  const leanZ = Math.cos(seed * 0.91) * radius * (groundedToSea ? 0.28 : 0.2);
  const shiftFrac = Math.pow(clamp(t, 0, 1), 1.15);
  return { x: leanX * shiftFrac, z: leanZ * shiftFrac };
}

/** Shared radial bulge envelope matching createSpireGeo for grounded shelf/ledge seating. */
function sampleSpireBulge(
  tRaw: number,
  seed: number,
  groundedToSea: boolean,
): number {
  const t = clamp(tRaw, 0, 1);
  const tierFreq = 4.2 + (seed % 4) * 0.65;
  const tierPhase = (seed % 11) * 0.52;
  const rawTier = Math.sin(t * Math.PI * tierFreq + tierPhase);
  const shelfLedge = Math.sign(rawTier) * Math.pow(Math.max(0, Math.abs(rawTier)), 0.42) * 0.14;
  const shoulderStep =
    (t > 0.64 && t < 0.78 ? 0.18 : 0) +
    (t > 0.40 && t < 0.51 ? 0.12 : 0) +
    (t > 0.84 && t < 0.94 ? 0.11 : 0);

  if (groundedToSea) {
    const surfFlare = (1.0 - smoothstep(0.0, 0.22, t)) * 0.72;
    const waveNotch = -Math.exp(-Math.pow((t - 0.17) / 0.06, 2)) * 0.18;
    const colBody = lerp(0.98, 0.68, smoothstep(0.18, 0.94, t));
    const crownBevel = 1.0 - smoothstep(0.93, 1.0, t) * 0.16;
    return Math.max(0.24, (colBody + surfFlare + waveNotch + shelfLedge * 0.95 + shoulderStep * 0.65) * crownBevel);
  }
  // Stepped terraced floating karst monolith underside (broad faceted base, NO carrot point!)
  const keelTaper = smoothstep(0.0, 0.44, t);
  const terraceStep = Math.floor(clamp(t, 0, 0.65) * 7.0) / 7.0;
  const stepLedge = (terraceStep - t * 0.8) * 0.18 * (1.0 - smoothstep(0.42, 0.72, t));
  const upperBlock = lerp(0.38, 0.96, Math.pow(Math.max(0, keelTaper), 0.48)) + stepLedge;
  const crownFlat = 1.0 - smoothstep(0.9, 1.0, t) * 0.16;
  return Math.max(0.26, (upperBlock + shelfLedge * Math.max(0.45, keelTaper) + shoulderStep * 0.52 * Math.max(0.5, keelTaper)) * crownFlat);
}

/**
 * Generates an asymmetric layered limestone sea-stack (flared surf base descending into ocean)
 * OR a sculpted floating karst monolith (broad stepped terraced underside with strata ribs, NO carrot tips!).
 */
function createSpireGeo(
  radius: number,
  height: number,
  seed: number,
  groundedToSea: boolean,
): THREE.BufferGeometry {
  const radialSegs = 14;
  const heightSegs = 18;
  const geo = new THREE.CylinderGeometry(1, 1, height, radialSegs, heightSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const cSeaDark = new THREE.Color('#667782');
  const cShadow = new THREE.Color('#807980');
  const cWarm = new THREE.Color('#d8b68e');
  const cLight = new THREE.Color('#f0e1c6');
  const cMoss = new THREE.Color('#7f9f56');
  const tmp = new THREE.Color();

  const tierFreq = 4.2 + (seed % 4) * 0.65;
  const tierPhase = (seed % 11) * 0.52;

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = clamp(vy / height + 0.5, 0, 1); // 0 bottom -> 1 top
    const rOrig = Math.hypot(vx, vz);
    const angle = Math.atan2(vz, vx);
    const nx = rOrig > 0.0001 ? vx / rOrig : 0;
    const nz = rOrig > 0.0001 ? vz / rOrig : 0;

    const rawTier = Math.sin(t * Math.PI * tierFreq + tierPhase);
    const shoulderStep =
      (t > 0.64 && t < 0.78 ? 0.18 : 0) +
      (t > 0.40 && t < 0.51 ? 0.12 : 0) +
      (t > 0.84 && t < 0.94 ? 0.11 : 0);

    const bulge = sampleSpireBulge(t, seed, groundedToSea);

    // Angular faceted block profile + sculpted rock strata ribs on floating undersides
    const blockNoise = fbm3D(nx * 2.1, t * 3.1, nz * 2.1, 3, seed);
    const strataRibs = !groundedToSea
      ? (Math.sin(angle * 4 + seed * 1.13) * 0.11 + Math.cos(angle * 7 - seed * 0.58) * 0.06) *
        (1.0 - smoothstep(0.42, 0.82, t))
      : 0;
    const cos3 = Math.cos(angle * 3 + seed * 0.7);
    const facet =
      1.0 +
      Math.sign(cos3) * Math.pow(Math.max(0, Math.abs(cos3)), 0.7) * 0.14 +
      Math.cos(angle * 5 - seed * 0.4) * 0.08 +
      strataRibs +
      blockNoise * 0.22;
    const lean = sampleSpireLean(seed, radius, t, groundedToSea);

    const targetR = rOrig > 0.0001 ? radius * bulge * Math.max(0.55, facet) : 0;

    // Rugged flat/stepped angular top mesa crown & terraced limestone bottom slab (NO carrot spike!)
    let crownYOffset = 0;
    if (t > 0.94) {
      const capN = fbm3D(nx * 1.6, 1.2, nz * 1.6, 2, seed + 19);
      const stepTilt = nx * 0.2 - nz * 0.13;
      crownYOffset = (capN * 0.28 + stepTilt) * radius;
      if (rOrig < 0.05) {
        crownYOffset += 0.1 * radius;
      }
    } else if (!groundedToSea && t < 0.14) {
      const keelNoise = fbm3D(nx * 2.2, 0.25, nz * 2.2, 2, seed + 41);
      const ribStep = Math.sin(angle * 3 + seed * 0.9) * 0.12;
      crownYOffset = (keelNoise * 0.22 + ribStep - 0.14) * radius * (1.0 - t / 0.14);
      if (rOrig < 0.05) {
        crownYOffset -= radius * 0.18;
      }
    }

    pos.setXYZ(i, nx * targetR + lean.x, vy + crownYOffset, nz * targetR + lean.z);

    // Vertex colors: dark sea wet skirt -> cool shadow -> warm stratified limestone -> mossy shoulder caps!
    const isMossCap = t > 0.94 || (shoulderStep > 0.1 && rawTier > 0.25 && blockNoise > -0.15);
    if (groundedToSea && t < 0.2) {
      tmp.copy(cSeaDark).lerp(cWarm, t / 0.2);
    } else if (t < 0.34) {
      tmp.copy(cShadow).lerp(cWarm, t / 0.34);
    } else {
      const band = 0.5 + 0.5 * Math.sin(t * 19.0 + seed + blockNoise * 2.2);
      tmp.copy(cWarm).lerp(cLight, clamp((t - 0.34) / 0.55 + band * 0.24, 0, 1));
    }
    if (isMossCap) {
      const mossMix = t > 0.96 ? 0.72 : 0.45;
      tmp.lerp(cMoss, mossMix);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return sanitizeGeo(geo);
}

/**
 * Sleek elongated faceted beveled diamond-prism relic crystal (~30% trimmer core than legacy octahedron)
 * built for crisp Fresnel crystal shading with flat facet normals.
 */
function createShardCrystalGeo(): THREE.BufferGeometry {
  const segs = 8;
  const ringData: { y: number; r: number; twist: number }[] = [
    { y: 1.12, r: 0.0, twist: 0 },
    { y: 0.62, r: 0.34, twist: 0 },
    { y: 0.20, r: 0.54, twist: Math.PI / segs },
    { y: -0.20, r: 0.54, twist: Math.PI / segs },
    { y: -0.58, r: 0.32, twist: 0 },
    { y: -1.04, r: 0.0, twist: 0 },
  ];

  const pos: number[] = [];
  const uvs: number[] = [];
  const pushTri = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3) => {
    pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uvs.push(0.5, 1, 0, 0, 1, 0);
  };

  const ringVerts: THREE.Vector3[][] = ringData.map((rd) => {
    if (rd.r === 0) return [new THREE.Vector3(0, rd.y, 0)];
    const arr: THREE.Vector3[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2 + rd.twist;
      arr.push(new THREE.Vector3(Math.cos(a) * rd.r, rd.y, Math.sin(a) * rd.r));
    }
    return arr;
  });

  // Top spire crown
  for (let i = 0; i < segs; i++) {
    const ni = (i + 1) % segs;
    pushTri(ringVerts[0][0], ringVerts[1][ni], ringVerts[1][i]);
  }
  // Upper crown facets, vertical prism girdle, lower pavilion facets
  for (let r = 1; r <= 3; r++) {
    for (let i = 0; i < segs; i++) {
      const ni = (i + 1) % segs;
      pushTri(ringVerts[r][i], ringVerts[r][ni], ringVerts[r + 1][i]);
      pushTri(ringVerts[r][ni], ringVerts[r + 1][ni], ringVerts[r + 1][i]);
    }
  }
  // Bottom pavilion tip
  for (let i = 0; i < segs; i++) {
    const ni = (i + 1) % segs;
    pushTri(ringVerts[5][0], ringVerts[4][i], ringVerts[4][ni]);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return sanitizeGeo(geo);
}

/** Organic softly displaced foliage lobe with warm sunlit top vs cool shadow underside vertex tinting. */
function createOrganicLobeGeo(radius: number, sx: number, sy: number, sz: number, seed: number): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(radius, 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cCoolShadow = new THREE.Color('#6f8580');
  const cNeutral = new THREE.Color('#b4bd9b');
  const cWarmSun = new THREE.Color('#f4eac0');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = fbm3D(vx * 1.35, vy * 1.35, vz * 1.35, 2, seed);
    const mul = 1.0 + n * 0.28;
    // Slight underside flattening for painterly Mediterranean canopies
    const yScale = vy < 0 ? sy * 0.78 : sy;
    pos.setXYZ(i, vx * sx * mul, vy * yScale * mul, vz * sz * mul);

    const sunFactor = clamp((vy / Math.max(0.001, radius)) * 0.45 + 0.52 + (vx / Math.max(0.001, radius)) * 0.12 + n * 0.12, 0, 1);
    if (sunFactor < 0.5) {
      tmp.copy(cCoolShadow).lerp(cNeutral, sunFactor * 2.0);
    } else {
      tmp.copy(cNeutral).lerp(cWarmSun, (sunFactor - 0.5) * 2.0);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return sanitizeGeo(geo);
}

/** Crossed 3-plane alpha-cutout leaf card cluster for lush airy edges. */
function createLeafCrossCardGeo(size: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const p = new THREE.PlaneGeometry(size, size);
    p.rotateY((i * Math.PI) / 3);
    p.rotateX((i - 1) * 0.18);
    parts.push(p);
  }
  return mergeGeos(parts);
}

/** Curved hanging cliff ivy/vine strip anchored deeply inside the meadow lip and draped delicately down the limestone slope. */
function createIvyCurtainGeo(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(2.3, 7.6, 5, 9);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i); // +3.8 top -> -3.8 bottom
    const t = clamp((3.8 - vy) / 7.6, 0, 1); // 0 top root -> 1 trailing bottom tip
    const uEdge = Math.abs(vx) / 1.15; // 0 center -> 1 outer side edge
    // Top edge tucks deeply inward (-Z) inside the grass plateau, arches snugly over rim, then hugs downward & inward
    let zProfile: number;
    if (t < 0.24) {
      const k = clamp(t / 0.24, 0, 1);
      zProfile = lerp(-2.35, 0.06, smoothstep(0, 1, k));
    } else {
      const k = clamp((t - 0.24) / 0.76, 0, 1);
      zProfile = 0.06 - Math.pow(Math.max(0, k), 1.15) * 1.65 + Math.sin(k * Math.PI * 2.3) * 0.07;
    }
    // Curl outer edges gently backward toward the rock face so the curtain never reads as a flat pasted card
    zProfile -= uEdge * uEdge * 0.28;
    const xPinch = vx * (1.0 - Math.pow(Math.max(0, t), 1.25) * 0.62) + Math.sin(t * Math.PI * 2.6) * 0.14 * t;
    pos.setXYZ(i, xPinch, vy - 3.65, zProfile);
  }
  geo.computeVertexNormals();
  return sanitizeGeo(geo);
}

/**
 * Subdivided gently billowing cloth banner with swallowtail hem notch,
 * paired with woven gold bottom hem trim and side selvedge piping.
 */
function createArchBannerGeos(): {
  cloth: THREE.BufferGeometry;
  hem: THREE.BufferGeometry;
  selvedge: THREE.BufferGeometry;
} {
  const w = 2.6;
  const h = 7.4;
  const segX = 8;
  const segY = 12;

  const evalWaveZ = (u: number, v: number): number => {
    // u in [-0.5..0.5], v in [0 top..1 bottom]
    const billow = Math.sin(v * Math.PI * 1.65) * 0.36 * v + Math.sin(v * Math.PI * 3.1 + u * 2.2) * 0.12 * v;
    const edgeCup = -Math.cos(u * Math.PI) * 0.12 * v;
    return billow + edgeCup;
  };
  const evalEdgeNotchY = (u: number, v: number): number => {
    // Graceful pointed heraldic chevron bottom edge
    const chevron = (1.0 - Math.abs(u * 2.0)) * 0.92;
    return -v * (h - chevron * v);
  };

  const cloth = new THREE.PlaneGeometry(w, h, segX, segY);
  const pos = cloth.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const u = pos.getX(i) / w; // -0.5..0.5
    const v = clamp((h * 0.5 - pos.getY(i)) / h, 0, 1); // 0 top -> 1 bottom
    const x = u * w * (1.0 + v * 0.04) + Math.sin(v * Math.PI * 1.8) * 0.08 * v;
    const y = evalEdgeNotchY(u, v);
    const z = evalWaveZ(u, v);
    pos.setXYZ(i, x, y, z);
  }
  cloth.computeVertexNormals();
  sanitizeGeo(cloth);

  // Woven gold hem trim following the exact billowing chevron bottom edge (front & back faces)
  const hemBandH = 0.36;
  const hemPos: number[] = [];
  const hemUv: number[] = [];
  const hemIdx: number[] = [];
  for (let sideIdx = 0; sideIdx < 2; sideIdx++) {
    const zOff = sideIdx === 0 ? 0.038 : -0.038;
    const baseVert = hemPos.length / 3;
    for (let i = 0; i <= segX; i++) {
      const u = i / segX - 0.5;
      const x = u * w * 1.04 + Math.sin(Math.PI * 1.8) * 0.08;
      const yBot = evalEdgeNotchY(u, 1.0);
      const zBot = evalWaveZ(u, 1.0);
      const vTop = 1.0 - hemBandH / h;
      const yTop = evalEdgeNotchY(u, vTop);
      const zTop = evalWaveZ(u, vTop);
      hemPos.push(x, yTop, zTop + zOff, x, yBot, zBot + zOff);
      hemUv.push(i / segX, 1, i / segX, 0);
      if (i < segX) {
        const a = baseVert + i * 2;
        if (sideIdx === 0) {
          hemIdx.push(a, a + 1, a + 3, a, a + 3, a + 2);
        } else {
          hemIdx.push(a, a + 3, a + 1, a, a + 2, a + 3);
        }
      }
    }
  }
  const hem = new THREE.BufferGeometry();
  hem.setAttribute('position', new THREE.Float32BufferAttribute(hemPos, 3));
  hem.setAttribute('uv', new THREE.Float32BufferAttribute(hemUv, 2));
  hem.setIndex(hemIdx);
  hem.computeVertexNormals();
  sanitizeGeo(hem);

  // Left & right thin woven gold vertical selvedge piping strips hugging cloth edges
  const selParts: THREE.BufferGeometry[] = [];
  for (const side of [-1, 1] as const) {
    const pts: THREE.Vector3[] = [];
    for (let j = 0; j <= segY; j++) {
      const v = j / segY;
      const u = side * 0.5;
      pts.push(
        new THREE.Vector3(
          u * w * (1.0 + v * 0.04) + Math.sin(v * Math.PI * 1.8) * 0.08 * v,
          evalEdgeNotchY(u, v),
          evalWaveZ(u, v) + 0.015,
        ),
      );
    }
    const curve = new THREE.CatmullRomCurve3(pts);
    selParts.push(new THREE.TubeGeometry(curve, segY, 0.065, 5, false));
  }
  const selvedge = mergeGeos(selParts);

  return { cloth, hem, selvedge };
}

const RING_GYRO_STD_R = WORLD_CONSTANTS.RING_RADIUS - 1.18;
const RING_GYRO_SECTOR_R = WORLD_CONSTANTS.SECTOR_RING_RADIUS - 1.32;
const RING_GYRO_INNER_SECTOR_R = WORLD_CONSTANTS.SECTOR_RING_RADIUS - 2.75;

/**
 * Smooth multi-segment curved, tapered silk tail-ribbon geometry for astrolabe ring gates.
 * Replaces stiff 2-triangle flat strips with cupped, S-flowing cloth and a twin-tipped
 * swallowtail ending so light shades seamlessly across every fold at close-up.
 */
function createRingRibbonSegGeos(): {
  seg0: THREE.BufferGeometry;
  seg1: THREE.BufferGeometry;
  clamp: THREE.BufferGeometry;
} {
  const segX = 6;
  const segY = 10;
  const len0 = 3.2;
  const len1 = 3.2;

  const evalWidth = (t: number): number => {
    // Graceful broad root under brass clasp -> gentle breeze swell -> sleek silk taper
    const swell = Math.sin(clamp(t / 0.28, 0, 1) * Math.PI) * 0.08;
    return lerp(0.84, 0.34, Math.pow(clamp(t, 0, 1), 0.85)) + swell;
  };
  const evalDriftX = (t: number): number => Math.sin(t * Math.PI * 1.5) * 0.2 * t;
  const evalWaveZ = (u: number, t: number): number => {
    const wave = Math.sin(t * Math.PI * 2.0) * 0.26;
    const cup = (1.0 - 4.0 * u * u) * 0.095 * Math.sin(t * Math.PI);
    return wave + cup;
  };

  const buildSeg = (tStart: number, tEnd: number, segLen: number, swallowtail: boolean): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(1, segLen, segX, segY);
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i); // -0.5 .. 0.5
      const localV = clamp((segLen * 0.5 - pos.getY(i)) / segLen, 0, 1); // 0 top -> 1 bottom
      const t = lerp(tStart, tEnd, localV);
      const w = evalWidth(t);
      const x = u * w + evalDriftX(t);
      const notch = swallowtail ? (1.0 - Math.abs(u * 2.0)) * 0.68 * Math.pow(localV, 2.8) : 0;
      const y = -localV * segLen + notch;
      const z = evalWaveZ(u, t);
      pos.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return sanitizeGeo(g);
  };

  const seg0 = buildSeg(0, 0.5, len0, false);
  const seg1 = buildSeg(0.5, 1.0, len1, true);

  // Sculpted cylindrical brass ferrule bar clasping the ribbon root
  const clampGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.96, 10);
  clampGeo.rotateZ(Math.PI * 0.5);
  clampGeo.computeVertexNormals();

  return { seg0, seg1, clamp: sanitizeGeo(clampGeo) };
}

/** Simple geometry merger for static indexed/non-indexed sub-parts sharing position/normal/uv. */
function mergeGeos(geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  for (const raw of geos) {
    const g = raw.index ? raw.toNonIndexed() : raw;
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const u = g.attributes.uv as THREE.BufferAttribute | undefined;
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      normals.push(n.getX(i), n.getY(i), n.getZ(i));
      if (u) uvs.push(u.getX(i), u.getY(i));
      else uvs.push(0, 0);
    }
    if (g !== raw) g.dispose();
    raw.dispose();
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  out.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  return sanitizeGeo(out);
}

/** Rune chevron arrow fin for astrolabe ring gates. */
function createRuneChevronGeo(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.92);
  shape.lineTo(0.42, -0.18);
  shape.lineTo(0.16, -0.02);
  shape.lineTo(0, -0.68);
  shape.lineTo(-0.16, -0.02);
  shape.lineTo(-0.42, -0.18);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.22,
    bevelEnabled: true,
    bevelThickness: 0.06,
    bevelSize: 0.05,
    bevelSegments: 2,
  });
  geo.center();
  return geo;
}

/** Sculpted tapered beveled diamond-chevron compass fin nested inside the inner gyro ring. */
function createRingFinGeo(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0.58);
  shape.lineTo(0.125, -0.02);
  shape.lineTo(0.068, -0.26);
  shape.lineTo(0, -0.36);
  shape.lineTo(-0.068, -0.26);
  shape.lineTo(-0.125, -0.02);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.032,
    bevelSize: 0.024,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -0.04);
  geo.computeVertexNormals();
  sanitizeGeo(geo);
  return geo;
}

/** Small triangular pennant bunting flag for catenary garlands. */
function createGarlandFlagGeo(): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const verts = new Float32Array([
    -0.65, 0, 0,
    0.65, 0, 0,
    0, -1.65, 0,
  ]);
  const uvs = new Float32Array([0, 1, 1, 1, 0.5, 0]);
  geo.setAttribute('position', new THREE.BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return sanitizeGeo(geo);
}

/** Sculpted architectural arched spandrel vault using ExtrudeGeometry. */
function createArchSpandrelGeo(
  innerHalfSpan: number,
  archRise: number,
  outerHalfWidth: number,
  topHeight: number,
  depth: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-outerHalfWidth, 0);
  shape.lineTo(-innerHalfSpan, 0);
  // Elliptical arch curve from left springline to right springline
  const segs = 22;
  for (let i = 0; i <= segs; i++) {
    const a = Math.PI - (i / segs) * Math.PI;
    shape.lineTo(Math.cos(a) * innerHalfSpan, Math.sin(a) * archRise);
  }
  shape.lineTo(outerHalfWidth, 0);
  shape.lineTo(outerHalfWidth, topHeight);
  shape.lineTo(-outerHalfWidth, topHeight);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.28,
    bevelSize: 0.24,
    bevelSegments: 2,
  });
  geo.translate(0, 0, -depth * 0.5);
  sanitizeGeo(geo);
  return geo;
}

/** Sculpted boulder shape for meadow rims & cliff ledges (with warm limestone vertex colors!). */
function createBoulderGeo(): THREE.BufferGeometry {
  const geo = new THREE.IcosahedronGeometry(1.0, 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);
  const cBottom = new THREE.Color('#8e7b66');
  const cTop = new THREE.Color('#e6d4b8');
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const n = fbm3D(vx * 1.4, vy * 1.4, vz * 1.4, 2, 709);
    pos.setXYZ(i, vx * (1.15 + n * 0.28), vy * (0.68 + n * 0.22), vz * (1.0 + n * 0.25));
    const h = clamp((vy + 1) * 0.5 + n * 0.12, 0, 1);
    tmp.copy(cBottom).lerp(cTop, h);
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return sanitizeGeo(geo);
}

/** Continuous flat helical wind ribbon geometry ascending smoothly along a spiral curve. */
function createHelicalRibbonGeo(
  radius: number,
  height: number,
  turns: number,
  width: number,
  phaseOffset: number,
): THREE.BufferGeometry {
  const segs = 68;
  const verts: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const t = i / segs;
    const angle = phaseOffset + t * turns * Math.PI * 2;
    // Slight trumpet flare at base & upper crown
    const r = radius * (0.72 + Math.sin(t * Math.PI) * 0.28 + t * 0.14);
    const y = (t - 0.5) * height;
    const cx = Math.cos(angle) * r;
    const cz = Math.sin(angle) * r;
    const w = width * (0.55 + Math.sin(t * Math.PI) * 0.72);
    // Ribbon ribbon-face tilted slightly outward so visible from any angle
    const rx = Math.cos(angle) * w * 0.28;
    const rz = Math.sin(angle) * w * 0.28;
    const ry = w * 0.92;

    verts.push(cx - rx, y - ry * 0.5, cz - rz);
    uvs.push(t, 0);
    verts.push(cx + rx, y + ry * 0.5, cz + rz);
    uvs.push(t, 1);

    if (i < segs) {
      const a = i * 2;
      indices.push(a, a + 1, a + 3);
      indices.push(a, a + 3, a + 2);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return sanitizeGeo(geo);
}

// =========================================================================
// Shared Shaders & Asset Bank
// =========================================================================

function createWaterfallShaderMat(uTime: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uTopColor: { value: new THREE.Color('#6fe2e8') },
      uDeepColor: { value: new THREE.Color('#1c9ab5') },
      uFoamColor: { value: new THREE.Color('#f4fdff') },
    },
    vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform float uTime;
uniform vec3 uTopColor;
uniform vec3 uDeepColor;
uniform vec3 uFoamColor;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  // Scroll foam streaks downward (vUv.y: 1 top lip -> 0 bottom plunge)
  vec2 uv1 = vec2(vUv.x * 6.8, vUv.y * 4.8 + uTime * 2.05);
  vec2 uv2 = vec2(vUv.x * 13.5 + 3.1, vUv.y * 8.6 + uTime * 3.15);
  vec2 uvEdge = vec2(vUv.x * 5.2 + 7.4, vUv.y * 3.4 + uTime * 1.4);
  float s1 = vnoise(uv1);
  float s2 = vnoise(uv2);
  float sEdge = vnoise(uvEdge);

  float streak = smoothstep(0.26, 0.88, s1 * 0.6 + s2 * 0.48);
  float veil = smoothstep(0.18, 0.72, s1 * 0.75 + sEdge * 0.35);

  // Soft noise-feathered side edges dissolving into wispy cascading tendrils
  float distFromEdge = min(vUv.x, 1.0 - vUv.x);
  float edgeFade = smoothstep(0.02, 0.32, distFromEdge + (sEdge - 0.45) * 0.14);
  float topLipFade = smoothstep(1.0, 0.91, vUv.y);
  float topLipFoam = smoothstep(0.80, 0.97, vUv.y) * 0.68 * (0.65 + s1 * 0.35);
  float bottomMist = smoothstep(0.0, 0.28, vUv.y);
  float bottomFoam = (1.0 - smoothstep(0.06, 0.40, vUv.y)) * 0.64;

  vec3 col = mix(uDeepColor, uTopColor, vUv.y * 0.58 + 0.28);
  float foamAmt = clamp(streak * 0.72 + veil * 0.2 + topLipFoam + bottomFoam, 0.0, 1.0);
  col = mix(col, uFoamColor, foamAmt);

  float alpha = edgeFade * topLipFade * bottomMist * (0.24 + veil * 0.18 + foamAmt * 0.46);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.84));
}`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createThermalRibbonShaderMat(uTime: { value: number }, uColor: { value: THREE.Color }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uColor,
    },
    vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform float uTime;
uniform vec3 uColor;
varying vec2 vUv;

void main() {
  // vUv.x = 0 bottom -> 1 top along ascending helix; vUv.y = cross width
  float across = sin(vUv.y * 3.14159265);
  across = pow(max(0.0, across), 1.35);

  float endFade = smoothstep(0.0, 0.14, vUv.x) * smoothstep(1.0, 0.84, vUv.x);
  float waveA = 0.5 + 0.5 * sin((vUv.x * 18.0 - uTime * 3.2));
  float waveB = 0.5 + 0.5 * sin((vUv.x * 31.0 - uTime * 4.8 + vUv.y * 3.2));
  float streak = smoothstep(0.18, 0.92, waveA * 0.65 + waveB * 0.35);

  float alpha = across * endFade * (0.14 + streak * 0.42);
  vec3 col = mix(uColor, vec3(1.0, 0.98, 0.90), streak * 0.55);
  gl_FragColor = vec4(col, alpha);
}`,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createSurfRingShaderMat(uTime: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uColor: { value: new THREE.Color('#eefcff') },
      uAqua: { value: new THREE.Color('#a8eef2') },
    },
    vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform float uTime;
uniform vec3 uColor;
uniform vec3 uAqua;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(127.1, 311.7));
  p += dot(p, p + 34.5);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 centered = vUv - 0.5;
  float r = length(centered) * 2.0; // 0 center -> 1 outer edge
  if (r > 1.02) discard;

  // Radial drift pushing billowing foam clouds organically outward
  vec2 dir = r > 0.001 ? centered / r : vec2(1.0, 0.0);
  float n1 = vnoise(centered * 7.2 - dir * uTime * 0.45 + vec2(1.7, 3.2));
  float n2 = vnoise(centered * 14.5 - dir * uTime * 0.85 - vec2(4.1, 0.9));
  float n3 = vnoise(centered * 24.0 + vec2(uTime * 0.2, -uTime * 0.35));
  float cloud = n1 * 0.55 + n2 * 0.3 + n3 * 0.15;

  // Irregular noise-eroded radial envelope (NO rigid bullseye rings or hard square edges!)
  float erodedR = r - (n1 - 0.5) * 0.26 - (n2 - 0.5) * 0.12;
  float coreFade = smoothstep(0.04, 0.28, r);
  float outerFade = 1.0 - smoothstep(0.28, 0.84, erodedR);
  float safeEdge = 1.0 - smoothstep(0.76, 0.96, r);
  float foamBody = smoothstep(0.28, 0.78, cloud + (1.0 - smoothstep(0.20, 0.74, r)) * 0.34);

  vec3 col = mix(uAqua, uColor, smoothstep(0.25, 0.78, foamBody));
  float alpha = coreFade * outerFade * safeEdge * foamBody * 0.62;
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.66));
}`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createWaterfallCoreShaderMat(uTime: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uFoamColor: { value: new THREE.Color('#ffffff') },
      uTintColor: { value: new THREE.Color('#aef6f8') },
    },
    vertexShader: `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
    fragmentShader: `
uniform float uTime;
uniform vec3 uFoamColor;
uniform vec3 uTintColor;
varying vec2 vUv;

float hash21(vec2 p) {
  p = fract(p * vec2(211.7, 389.1));
  p += dot(p, p + 31.7);
  return fract(p.x * p.y);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(hash21(i), hash21(i + vec2(1.0, 0.0)), f.x),
    mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), f.x),
    f.y
  );
}

void main() {
  vec2 uv1 = vec2(vUv.x * 9.5, vUv.y * 6.2 + uTime * 3.35);
  vec2 uv2 = vec2(vUv.x * 16.0 + 4.3, vUv.y * 11.4 + uTime * 4.65);
  float n1 = vnoise(uv1);
  float n2 = vnoise(uv2);
  float coreStreak = smoothstep(0.22, 0.82, n1 * 0.58 + n2 * 0.42);

  float dEdge = min(vUv.x, 1.0 - vUv.x);
  float edgeMask = smoothstep(0.04, 0.34, dEdge + (n1 - 0.5) * 0.14);
  float topMask = smoothstep(1.0, 0.93, vUv.y);
  float botMask = smoothstep(0.0, 0.24, vUv.y);

  float topBreak = smoothstep(0.76, 0.96, vUv.y) * 0.55;
  vec3 col = mix(uTintColor, uFoamColor, clamp(coreStreak * 0.88 + topBreak, 0.0, 1.0));
  float alpha = edgeMask * topMask * botMask * (0.48 + coreStreak * 0.46);
  gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
}`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
}

function createShardCrystalShaderMat(uTime: { value: number }): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime,
      uCoreColor: { value: new THREE.Color('#ffaa26') },
      uMidColor: { value: new THREE.Color('#ffe074') },
      uRimColor: { value: new THREE.Color('#fff9e6') },
      uLightDir: { value: new THREE.Vector3(-0.55, 0.65, 0.52).normalize() },
    },
    vertexShader: `
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalPos;
void main() {
  vLocalPos = position;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorldPos = wp.xyz;
  vWorldNormal = mat3(modelMatrix) * normal;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`,
    fragmentShader: `
uniform float uTime;
uniform vec3 uCoreColor;
uniform vec3 uMidColor;
uniform vec3 uRimColor;
uniform vec3 uLightDir;
varying vec3 vWorldNormal;
varying vec3 vWorldPos;
varying vec3 vLocalPos;

void main() {
  float nLen = length(vWorldNormal);
  vec3 N = nLen > 0.0001 ? (vWorldNormal / nLen) : vec3(0.0, 1.0, 0.0);
  vec3 toCam = cameraPosition - vWorldPos;
  float vLen = length(toCam);
  vec3 V = vLen > 0.0001 ? (toCam / vLen) : vec3(0.0, 0.0, 1.0);

  float ndv = clamp(abs(dot(N, V)), 0.0, 1.0);
  float fresnel = pow(max(0.0001, 1.0 - ndv), 2.35);

  float ndl = clamp(dot(N, uLightDir) * 0.5 + 0.5, 0.0, 1.0);
  vec3 H = normalize(uLightDir + V);
  float glint = pow(max(0.0001, dot(N, H)), 28.0);
  float facetEdge = pow(max(0.0001, abs(sin(vLocalPos.y * 5.2 + uTime * 1.4))), 8.0) * 0.14;

  float pulse = 0.92 + 0.08 * sin(uTime * 3.1 + vLocalPos.y * 1.6);
  float vertGrad = clamp(vLocalPos.y * 0.45 + 0.5, 0.0, 1.0);
  vec3 innerCol = mix(uCoreColor, uMidColor, ndl * 0.65 + vertGrad * 0.35);
  vec3 col = mix(innerCol, uRimColor, clamp(fresnel * 0.92 + facetEdge, 0.0, 1.0));
  col += uRimColor * glint * 1.35;
  col *= pulse * 1.18;

  gl_FragColor = vec4(clamp(col, vec3(0.0), vec3(2.4)), 1.0);
}`,
    toneMapped: false,
  });
}

function buildSharedAssets(textures?: WorldTextures): SharedAssets {
  const ownedTextures: THREE.Texture[] = [];
  const hasDom = typeof document !== 'undefined';

  const terracottaTex = textures?.terracotta ?? (hasDom ? createTerracottaFallback() : undefined);
  if (!textures?.terracotta && terracottaTex) ownedTextures.push(terracottaTex);

  const plasterTex = textures?.plaster ?? (hasDom ? createPlasterFallback() : undefined);
  if (!textures?.plaster && plasterTex) ownedTextures.push(plasterTex);

  const leafCardTex = textures?.leafCard ?? (hasDom ? createLeafCardFallback() : undefined);
  if (!textures?.leafCard && leafCardTex) ownedTextures.push(leafCardTex);

  const aoDiscTex = hasDom ? createAoDiscTexture() : undefined;
  if (aoDiscTex) ownedTextures.push(aoDiscTex);

  const mistTex = hasDom ? createMistTexture() : undefined;
  if (mistTex) ownedTextures.push(mistTex);

  const thermalMistTex = hasDom ? createThermalMistTexture() : undefined;
  if (thermalMistTex) ownedTextures.push(thermalMistTex);

  // Shared triplanar uniform blocks (can be updated cleanly in applyBiomeTint)
  const limestoneTrip: TriplanarUniforms = {
    uTriplanarScale: { value: 0.042 },
    uTriplanarSharpness: { value: 4.0 },
    uStrataStrength: { value: 0.85 },
    uMossStrength: { value: 0.36 },
    uMossColor: { value: new THREE.Color('#6f8e50') },
    uCreviceColor: { value: new THREE.Color('#6d615b') },
  };
  const meadowTrip: TriplanarUniforms = {
    uTriplanarScale: { value: 0.072 },
    uTriplanarSharpness: { value: 4.5 },
    uStrataStrength: { value: 0.0 },
    uMossStrength: { value: 0.0 },
    uMossColor: { value: new THREE.Color('#6f8e50') },
    uCreviceColor: { value: new THREE.Color('#4f6440') },
  };
  const marbleTrip: TriplanarUniforms = {
    uTriplanarScale: { value: 0.095 },
    uTriplanarSharpness: { value: 6.0 },
    uStrataStrength: { value: 0.14 },
    uMossStrength: { value: 0.0 },
    uMossColor: { value: new THREE.Color('#809464') },
    uCreviceColor: { value: new THREE.Color('#9c8266') },
  };

  // Build MeshStandardMaterial params WITHOUT any undefined map/bumpMap/normalMap keys
  // so Three.js never warns "parameter 'bumpMap' has value of undefined".
  const makeTriplanarMat = (
    colorHex: string,
    roughness: number,
    metalness: number,
    vertexColors: boolean,
    mapTex: THREE.Texture | undefined,
    normalTex: THREE.Texture | undefined,
    normalScaleVal: number,
    bumpTex: THREE.Texture | undefined,
    bumpScaleVal: number,
  ): THREE.MeshStandardMaterial => {
    const params: THREE.MeshStandardMaterialParameters = {
      color: new THREE.Color(colorHex),
      roughness,
      metalness,
      vertexColors,
    };
    if (mapTex) params.map = mapTex;
    if (normalTex) {
      params.normalMap = normalTex;
      params.normalScale = new THREE.Vector2(normalScaleVal, normalScaleVal);
    } else if (bumpTex) {
      params.bumpMap = bumpTex;
      params.bumpScale = bumpScaleVal;
    }
    return new THREE.MeshStandardMaterial(params);
  };

  const limestoneStrata = makeTriplanarMat(
    '#ffffff',
    0.9,
    0.03,
    true,
    textures?.limestone,
    textures?.limestoneNormal,
    1.05,
    textures?.limestoneBump,
    1.15,
  );
  applyTriplanarMapping(
    limestoneStrata,
    'limestone',
    limestoneTrip,
    Boolean(textures?.limestoneNormal),
    Boolean(!textures?.limestoneNormal && textures?.limestoneBump),
  );

  const meadowVertex = makeTriplanarMat(
    '#ffffff',
    0.93,
    0.01,
    true,
    textures?.meadow,
    textures?.meadowNormal,
    0.85,
    textures?.meadowBump,
    0.55,
  );
  applyTriplanarMapping(
    meadowVertex,
    'meadow',
    meadowTrip,
    Boolean(textures?.meadowNormal),
    Boolean(!textures?.meadowNormal && textures?.meadowBump),
  );

  const marble = makeTriplanarMat(
    '#f2e4cc',
    0.58,
    0.05,
    false,
    textures?.marble,
    textures?.marbleNormal,
    0.85,
    textures?.marbleBump,
    0.42,
  );
  applyTriplanarMapping(
    marble,
    'marble',
    marbleTrip,
    Boolean(textures?.marbleNormal),
    Boolean(!textures?.marbleNormal && textures?.marbleBump),
  );

  const plasterWarm = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#fbf4e6'),
    ...(plasterTex ? { map: plasterTex } : {}),
    roughness: 0.86,
    metalness: 0.02,
  });

  const plasterCream = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#efe2cb'),
    ...(plasterTex ? { map: plasterTex } : {}),
    roughness: 0.88,
    metalness: 0.02,
  });

  const plasterBlush = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f0d8c4'),
    ...(plasterTex ? { map: plasterTex } : {}),
    roughness: 0.87,
    metalness: 0.02,
  });

  const terracotta = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d46b44'),
    ...(terracottaTex ? { map: terracottaTex } : {}),
    roughness: 0.82,
    metalness: 0.04,
  });

  const brass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#e2bc68'),
    ...(textures?.brass ? { map: textures.brass } : {}),
    emissive: new THREE.Color('#7a5219'),
    emissiveIntensity: 0.3,
    roughness: 0.34,
    metalness: 0.56,
  });

  const brassAntique = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c99c45'),
    ...(textures?.brass ? { map: textures.brass } : {}),
    emissive: new THREE.Color('#7a5219'),
    emissiveIntensity: 0.3,
    roughness: 0.34,
    metalness: 0.56,
  });

  const wood = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6f492e'),
    ...(textures?.wood ? { map: textures.wood } : {}),
    roughness: 0.86,
    metalness: 0.03,
  });

  const sailCloth = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f8f1e2'),
    ...(textures?.sailCloth ? { map: textures.sailCloth } : {}),
    roughness: 0.82,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const foliageLight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#8cb558'),
    emissive: new THREE.Color('#35481a'),
    emissiveIntensity: 0.14,
    roughness: 0.86,
    metalness: 0.02,
    vertexColors: true,
  });

  const foliageMid = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#699450'),
    emissive: new THREE.Color('#223216'),
    emissiveIntensity: 0.09,
    roughness: 0.88,
    metalness: 0.02,
    vertexColors: true,
  });

  const foliageDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4b7046'),
    emissive: new THREE.Color('#172414'),
    emissiveIntensity: 0.07,
    roughness: 0.9,
    metalness: 0.02,
    vertexColors: true,
  });

  const foliageCardLight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b8d47e'),
    ...(leafCardTex ? { map: leafCardTex, alphaTest: 0.38 } : {}),
    roughness: 0.84,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const foliageCardDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#6e9756'),
    ...(leafCardTex ? { map: leafCardTex, alphaTest: 0.38 } : {}),
    roughness: 0.86,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const ivyCardLight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#9db372'),
    ...(leafCardTex ? { map: leafCardTex, alphaTest: 0.24 } : {}),
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
    roughness: 0.9,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });

  const ivyCardDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#627e4d'),
    ...(leafCardTex ? { map: leafCardTex, alphaTest: 0.26 } : {}),
    transparent: true,
    opacity: 0.86,
    depthWrite: false,
    roughness: 0.92,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });

  const ivyCardSoft = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#869b66'),
    ...(leafCardTex ? { map: leafCardTex, alphaTest: 0.22 } : {}),
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    roughness: 0.92,
    metalness: 0.01,
    side: THREE.DoubleSide,
  });

  const pennantCrimson = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#b8392b'),
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const pennantOchre = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d89432'),
    roughness: 0.72,
    metalness: 0.04,
    side: THREE.DoubleSide,
  });

  const mineIron = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#3a3538'),
    roughness: 0.45,
    metalness: 0.78,
  });

  const mineCoral = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d94635'),
    emissive: new THREE.Color('#a62619'),
    emissiveIntensity: 0.45,
    roughness: 0.42,
    metalness: 0.25,
  });

  const windowShutter = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#273e61'),
    roughness: 0.72,
    metalness: 0.08,
  });

  const windowGlass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#1d2740'),
    emissive: new THREE.Color('#ffaa46'),
    emissiveIntensity: 0.08,
    roughness: 0.35,
    metalness: 0.3,
  });

  const lanternGlow = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffe19c'),
    emissive: new THREE.Color('#ff9d2e'),
    emissiveIntensity: 1.05,
    roughness: 0.25,
    metalness: 0.1,
  });

  const aoContact = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffffff'),
    ...(aoDiscTex ? { map: aoDiscTex } : {}),
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  const sharedTime = { value: 0 };
  const thermalColor = { value: new THREE.Color('#ffe4a0') };

  const shardCrystal = createShardCrystalShaderMat(sharedTime);
  const waterfall = createWaterfallShaderMat(sharedTime);
  const waterfallCore = createWaterfallCoreShaderMat(sharedTime);
  const surfRing = createSurfRingShaderMat(sharedTime);
  const thermalRibbon = createThermalRibbonShaderMat(sharedTime, thermalColor);

  const mistPuff = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#eef8fb'),
    ...(mistTex ? { map: mistTex } : {}),
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const chimneySmoke = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#f7f4ef'),
    ...(mistTex ? { map: mistTex } : {}),
    transparent: true,
    opacity: 0.42,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const thermalBaseMist = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#e6f8f4'),
    ...(thermalMistTex ? { map: thermalMistTex } : {}),
    transparent: true,
    opacity: 0.34,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const thermalCore = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffd880'),
    transparent: true,
    opacity: 0.032,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const archBannerParts = createArchBannerGeos();
  const ringRibbonParts = createRingRibbonSegGeos();

  const geos = {
    unitBox: new THREE.BoxGeometry(1, 1, 1),
    unitCyl: new THREE.CylinderGeometry(1, 1, 1, 12),
    aoDisc: new THREE.CircleGeometry(1, 16),
    trunkSlim: new THREE.CylinderGeometry(0.16, 0.3, 1, 7),
    boulder: createBoulderGeo(),
    cypressLobe: createOrganicLobeGeo(1.0, 1.0, 1.38, 1.0, 211),
    pineLobe: createOrganicLobeGeo(1.0, 1.28, 0.48, 1.24, 523),
    leafCrossCard: createLeafCrossCardGeo(2.8),
    ivyCurtain: createIvyCurtainGeo(),
    columnShaft: new THREE.CylinderGeometry(0.7, 0.84, 1, 12),
    columnCap: new THREE.CylinderGeometry(1.24, 0.76, 0.9, 10),
    columnBase: new THREE.BoxGeometry(2.3, 0.9, 2.3),
    obeliskShaft: new THREE.CylinderGeometry(0.62, 1.35, 1, 4),
    obeliskTip: new THREE.ConeGeometry(0.64, 2.1, 4),
    shardCore: createShardCrystalGeo(),
    shardGimbalOuter: new THREE.TorusGeometry(1.18, 0.042, 10, 40),
    shardGimbalInner: new THREE.TorusGeometry(0.92, 0.032, 10, 34),
    shardPip: new THREE.OctahedronGeometry(0.11, 0),
    mineCore: new THREE.SphereGeometry(2.35, 14, 10),
    mineBand: new THREE.TorusGeometry(2.42, 0.22, 6, 20),
    mineSpike: new THREE.ConeGeometry(0.46, 1.75, 6),
    mineWarn: new THREE.TorusGeometry(4.1, 0.12, 6, 28),
    windmillTower: new THREE.CylinderGeometry(2.55, 3.65, 11.8, 14),
    windmillRoof: new THREE.ConeGeometry(3.45, 3.4, 14),
    windmillHub: new THREE.CylinderGeometry(0.72, 0.78, 1.65, 10),
    windmillSpar: new THREE.BoxGeometry(0.32, 9.6, 0.28),
    windmillSail: new THREE.BoxGeometry(1.85, 7.6, 0.09),
    pennantPole: new THREE.CylinderGeometry(0.11, 0.14, 1, 6),
    pennantSeg0: new THREE.PlaneGeometry(2.2, 2.3),
    pennantSeg1: new THREE.PlaneGeometry(1.9, 2.3),
    pennantSeg2: new THREE.PlaneGeometry(1.5, 2.3),
    archBannerCloth: archBannerParts.cloth,
    archBannerHem: archBannerParts.hem,
    archBannerSelvedge: archBannerParts.selvedge,
    ribbonSeg0: ringRibbonParts.seg0,
    ribbonSeg1: ringRibbonParts.seg1,
    ribbonClamp: ringRibbonParts.clamp,
    runeChevron: createRuneChevronGeo(),
    ringTorusStd: new THREE.TorusGeometry(WORLD_CONSTANTS.RING_RADIUS, 0.54, 12, 56),
    ringTrimStd: new THREE.TorusGeometry(WORLD_CONSTANTS.RING_RADIUS, 0.3, 10, 56),
    ringGyroStd: new THREE.TorusGeometry(RING_GYRO_STD_R, 0.24, 10, 52),
    ringWaveStd: new THREE.TorusGeometry(WORLD_CONSTANTS.RING_RADIUS + 0.8, 0.18, 8, 52),
    ringTorusSector: new THREE.TorusGeometry(WORLD_CONSTANTS.SECTOR_RING_RADIUS, 0.64, 14, 60),
    ringTrimSector: new THREE.TorusGeometry(WORLD_CONSTANTS.SECTOR_RING_RADIUS, 0.34, 10, 60),
    ringGyroSector: new THREE.TorusGeometry(RING_GYRO_SECTOR_R, 0.28, 10, 56),
    ringGyroInnerSector: new THREE.TorusGeometry(RING_GYRO_INNER_SECTOR_R, 0.21, 8, 48),
    ringWaveSector: new THREE.TorusGeometry(WORLD_CONSTANTS.SECTOR_RING_RADIUS + 0.95, 0.23, 8, 56),
    ringClasp: new THREE.BoxGeometry(0.84, 1.72, 1.48),
    ringFin: createRingFinGeo(),
    garlandFlag: createGarlandFlagGeo(),
    mistPlane: new THREE.PlaneGeometry(1, 1),
    surfRingDisc: new THREE.RingGeometry(0.02, 1.0, 36, 1),
    thermalBaseDisc: new THREE.CircleGeometry(1.0, 28),
    thermalCoreCyl: new THREE.CylinderGeometry(1.08, 0.76, 1, 16, 1, true),
  };

  geos.aoDisc.rotateX(-Math.PI * 0.5);
  geos.surfRingDisc.rotateX(-Math.PI * 0.5);
  geos.thermalBaseDisc.rotateX(-Math.PI * 0.5);

  geos.pennantSeg0.translate(0, -1.15, 0);
  geos.pennantSeg1.translate(0, -1.15, 0);
  geos.pennantSeg2.translate(0, -1.15, 0);
  const tipPos = geos.pennantSeg2.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tipPos.count; i++) {
    if (tipPos.getY(i) < -2.0) {
      tipPos.setX(i, tipPos.getX(i) * 0.28);
    }
  }
  geos.pennantSeg2.computeVertexNormals();

  geos.obeliskShaft.rotateY(Math.PI * 0.25);
  geos.obeliskTip.rotateY(Math.PI * 0.25);

  const mats = {
    limestoneStrata,
    meadowVertex,
    marble,
    plasterWarm,
    plasterCream,
    plasterBlush,
    terracotta,
    brass,
    brassAntique,
    wood,
    sailCloth,
    foliageLight,
    foliageMid,
    foliageDark,
    foliageCardLight,
    foliageCardDark,
    ivyCardLight,
    ivyCardDark,
    ivyCardSoft,
    pennantCrimson,
    pennantOchre,
    mineIron,
    mineCoral,
    shardCrystal,
    windowShutter,
    windowGlass,
    lanternGlow,
    aoContact,
    waterfall,
    waterfallCore,
    mistPuff,
    chimneySmoke,
    surfRing,
    thermalRibbon,
    thermalBaseMist,
    thermalCore,
  };

  return {
    mats,
    triplanar: {
      limestone: limestoneTrip,
      meadow: meadowTrip,
      marble: marbleTrip,
    },
    shaderTimeUniforms: [sharedTime],
    geos,
    allMats: Object.values(mats),
    allGeos: Object.values(geos),
    ownedTextures,
  };
}

// =========================================================================
// Main World Generation System
// =========================================================================

export function createWorldGen(
  textures?: WorldTextures,
  initialBiome: BiomeId = 'halcyon',
): WorldGenSystem {
  const L = WORLD_CONSTANTS.CHUNK_LENGTH;
  const group = new THREE.Group();
  group.name = 'driftspire-world';

  const shared = buildSharedAssets(textures);

  const rings: WorldRing[] = [];
  const shards: WorldShard[] = [];
  const thermals: WorldThermal[] = [];
  const mines: WorldMine[] = [];
  const colliders: SolidCollider[] = [];
  const waypoints: Waypoint[] = [];

  const chunks = new Map<number, ChunkData>();
  const curveHistory: CorridorCurve[] = [];

  let runSeed = 202607;
  let nextId = 1;
  let currentBiome: BiomeId = initialBiome;
  let activeRingColor = new THREE.Color(BIOMES[initialBiome].ringGlow);
  let lastGeneratedChunk = -1;
  let prevExitX = 0;
  let prevExitY = 16;
  let prevExitSlopeX = 0;
  let prevExitSlopeY = 0;

  const tmpVec = new THREE.Vector3();
  const tmpColor = new THREE.Color();
  const baseLimestone = new THREE.Color('#ffffff');
  const baseMeadow = new THREE.Color('#ffffff');
  const baseFoliageLight = new THREE.Color('#8cb558');
  const baseFoliageMid = new THREE.Color('#699450');
  const baseFoliageDark = new THREE.Color('#4b7046');
  const baseCardLight = new THREE.Color('#b8d47e');
  const baseCardDark = new THREE.Color('#6e9756');
  const baseIvyLight = new THREE.Color('#9db372');
  const baseIvyDark = new THREE.Color('#627e4d');
  const baseIvySoft = new THREE.Color('#869b66');
  const baseMoss = new THREE.Color('#6f8e50');
  const baseMarble = new THREE.Color('#f2e4cc');
  const basePlasterWarm = new THREE.Color('#fbf4e6');
  const basePlasterCream = new THREE.Color('#efe2cb');
  const basePlasterBlush = new THREE.Color('#f0d8c4');
  const baseTerracotta = new THREE.Color('#d46b44');

  function applyBiomeTint(biomeId: BiomeId): void {
    currentBiome = biomeId;
    const p = BIOMES[biomeId];
    activeRingColor.set(p.ringGlow);

    tmpColor.set(p.rockTint);
    shared.mats.limestoneStrata.color.copy(baseLimestone).lerp(tmpColor, 0.36);

    tmpColor.set(p.foliageTint);
    shared.mats.meadowVertex.color.copy(baseMeadow).lerp(tmpColor, 0.22);
    shared.mats.foliageLight.color.copy(baseFoliageLight).lerp(tmpColor, 0.34);
    shared.mats.foliageMid.color.copy(baseFoliageMid).lerp(tmpColor, 0.38);
    shared.mats.foliageDark.color.copy(baseFoliageDark).lerp(tmpColor, 0.42);
    shared.mats.foliageCardLight.color.copy(baseCardLight).lerp(tmpColor, 0.32);
    shared.mats.foliageCardDark.color.copy(baseCardDark).lerp(tmpColor, 0.38);
    shared.mats.ivyCardLight.color.copy(baseIvyLight).lerp(tmpColor, 0.34);
    shared.mats.ivyCardDark.color.copy(baseIvyDark).lerp(tmpColor, 0.40);
    shared.mats.ivyCardSoft.color.copy(baseIvySoft).lerp(tmpColor, 0.36);
    shared.triplanar.limestone.uMossColor.value.copy(baseMoss).lerp(tmpColor, 0.38);

    // Architectural masonry bounce lighting & dusk/noon color absorption!
    if (biomeId === 'vermilion') {
      shared.mats.marble.color.copy(baseMarble).lerp(new THREE.Color('#e09892'), 0.48);
      shared.mats.plasterWarm.color.copy(basePlasterWarm).lerp(new THREE.Color('#efa48c'), 0.44);
      shared.mats.plasterCream.color.copy(basePlasterCream).lerp(new THREE.Color('#cf929e'), 0.46);
      shared.mats.plasterBlush.color.copy(basePlasterBlush).lerp(new THREE.Color('#e68f84'), 0.48);
      shared.mats.terracotta.color.copy(baseTerracotta).lerp(new THREE.Color('#9c3f34'), 0.42);
      shared.triplanar.marble.uCreviceColor.value.set('#6d4d66');
      shared.triplanar.limestone.uCreviceColor.value.set('#5e4658');

      shared.mats.windowGlass.color.set('#ffcf78');
      shared.mats.windowGlass.emissive.set('#ff962e');
      shared.mats.windowGlass.emissiveIntensity = 1.65;
      shared.mats.lanternGlow.emissive.set('#ff9e2c');
      shared.mats.lanternGlow.emissiveIntensity = 2.35;
      shared.mats.waterfall.uniforms.uTopColor.value.set('#5eb4c8');
      shared.mats.waterfall.uniforms.uDeepColor.value.set('#22607c');
      shared.mats.waterfall.uniforms.uFoamColor.value.set('#ffe2c8');
      shared.mats.waterfallCore.uniforms.uFoamColor.value.set('#ffecd6');
      shared.mats.waterfallCore.uniforms.uTintColor.value.set('#9ec6d4');
      shared.mats.mistPuff.color.set('#f5d0b8');
    } else if (biomeId === 'saffron') {
      shared.mats.marble.color.copy(baseMarble).lerp(new THREE.Color('#ffe09e'), 0.34);
      shared.mats.plasterWarm.color.copy(basePlasterWarm).lerp(new THREE.Color('#ffe9b5'), 0.28);
      shared.mats.plasterCream.color.copy(basePlasterCream).lerp(new THREE.Color('#f7d594'), 0.34);
      shared.mats.plasterBlush.color.copy(basePlasterBlush).lerp(new THREE.Color('#f5c98e'), 0.32);
      shared.mats.terracotta.color.copy(baseTerracotta).lerp(new THREE.Color('#e08134'), 0.3);
      shared.triplanar.marble.uCreviceColor.value.set('#a88454');
      shared.triplanar.limestone.uCreviceColor.value.set('#7a6550');

      shared.mats.windowGlass.color.set('#203152');
      shared.mats.windowGlass.emissive.set('#ffba52');
      shared.mats.windowGlass.emissiveIntensity = 0.08;
      shared.mats.lanternGlow.emissive.set('#ffb340');
      shared.mats.lanternGlow.emissiveIntensity = 0.65;
      shared.mats.waterfall.uniforms.uTopColor.value.set('#7be6f0');
      shared.mats.waterfall.uniforms.uDeepColor.value.set('#1493b8');
      shared.mats.waterfall.uniforms.uFoamColor.value.set('#ffffff');
      shared.mats.waterfallCore.uniforms.uFoamColor.value.set('#ffffff');
      shared.mats.waterfallCore.uniforms.uTintColor.value.set('#baf8fc');
      shared.mats.mistPuff.color.set('#ffffff');
    } else {
      shared.mats.marble.color.copy(baseMarble).lerp(new THREE.Color('#efe2cb'), 0.18);
      shared.mats.plasterWarm.color.copy(basePlasterWarm);
      shared.mats.plasterCream.color.copy(basePlasterCream);
      shared.mats.plasterBlush.color.copy(basePlasterBlush);
      shared.mats.terracotta.color.copy(baseTerracotta);
      shared.triplanar.marble.uCreviceColor.value.set('#96806c');
      shared.triplanar.limestone.uCreviceColor.value.set('#6d615b');

      shared.mats.windowGlass.color.set('#1e2a45');
      shared.mats.windowGlass.emissive.set('#ffad44');
      shared.mats.windowGlass.emissiveIntensity = 0.22;
      shared.mats.lanternGlow.emissive.set('#ffa638');
      shared.mats.lanternGlow.emissiveIntensity = 1.1;
      shared.mats.waterfall.uniforms.uTopColor.value.set('#6fe2e8');
      shared.mats.waterfall.uniforms.uDeepColor.value.set('#1c9ab5');
      shared.mats.waterfall.uniforms.uFoamColor.value.set('#f4fdff');
      shared.mats.waterfallCore.uniforms.uFoamColor.value.set('#ffffff');
      shared.mats.waterfallCore.uniforms.uTintColor.value.set('#aef6f8');
      shared.mats.mistPuff.color.set('#eef8fb');
    }

    shared.mats.thermalRibbon.uniforms.uColor.value
      .set(p.ringGlow)
      .lerp(new THREE.Color('#fff5d8'), 0.45);
    shared.mats.thermalBaseMist.color.set(p.ringGlow).lerp(new THREE.Color('#e6f8f4'), 0.6);
    shared.mats.thermalCore.color.set(p.ringGlow);

    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (!r.passed) {
        r.glowMat.color.copy(activeRingColor);
        r.glowMat.emissive.copy(activeRingColor);
      }
    }
  }

  applyBiomeTint(initialBiome);

  const colliderChunkMap = new WeakMap<SolidCollider, number>();

  function addCollider(
    chunkIndex: number,
    kind: SolidCollider['kind'],
    x: number,
    y: number,
    z: number,
    radius: number,
    label: string,
    halfHeight?: number,
    halfExtents?: THREE.Vector3,
  ): SolidCollider {
    const col: SolidCollider = {
      id: nextId++,
      kind,
      pos: new THREE.Vector3(x, y, z),
      radius,
      halfHeight,
      halfExtents,
      grazed: false,
      label,
    };
    colliderChunkMap.set(col, chunkIndex);
    colliders.push(col);
    return col;
  }

  function addAoDisc(parent: THREE.Group, x: number, y: number, z: number, radius: number): void {
    const disc = new THREE.Mesh(shared.geos.aoDisc, shared.mats.aoContact);
    disc.position.set(x, y + 0.08, z);
    disc.scale.setScalar(radius);
    parent.add(disc);
  }

  // -----------------------------------------------------------------------
  // Organic Stylized Mediterranean Foliage
  // -----------------------------------------------------------------------

  function addCypress(
    chunk: ChunkData,
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    scale: number,
    rng: Rng,
  ): void {
    const tree = new THREE.Group();
    tree.position.set(x, y, z);
    const rotX = randRange(rng, -0.04, 0.04);
    const rotZ = randRange(rng, -0.05, 0.05);
    tree.rotation.set(rotX, randRange(rng, 0, Math.PI * 2), rotZ);
    tree.scale.setScalar(scale);

    addAoDisc(parent, x, y, z, 2.2 * scale);

    // Build primary flame spire + optional companion shoot for lush Mediterranean silhouettes
    const baseCol = rng() > 0.45 ? shared.mats.foliageDark : shared.mats.foliageMid;
    const cardMat = rng() > 0.4 ? shared.mats.foliageCardDark : shared.mats.foliageCardLight;
    const stems: { ox: number; oz: number; hMul: number; rMul: number; tufts: number }[] = [
      { ox: 0, oz: 0, hMul: randRange(rng, 0.94, 1.12), rMul: 1.0, tufts: 11 },
    ];
    if (rng() > 0.48) {
      const sa = randRange(rng, 0, Math.PI * 2);
      stems.push({
        ox: Math.cos(sa) * randRange(rng, 0.85, 1.35),
        oz: Math.sin(sa) * randRange(rng, 0.85, 1.35),
        hMul: randRange(rng, 0.56, 0.78),
        rMul: randRange(rng, 0.66, 0.84),
        tufts: 7,
      });
    }

    for (let st = 0; st < stems.length; st++) {
      const stem = stems[st];
      const trunk = new THREE.Mesh(shared.geos.trunkSlim, shared.mats.wood);
      trunk.scale.set(0.9 * stem.rMul, 2.4 * stem.hMul, 0.9 * stem.rMul);
      trunk.position.set(stem.ox, 1.2 * stem.hMul, stem.oz);
      tree.add(trunk);

      const bendX = randRange(rng, -0.26, 0.26);
      const bendZ = randRange(rng, -0.26, 0.26);

      for (let i = 0; i < stem.tufts; i++) {
        const t = clamp(i / Math.max(1, stem.tufts - 1), 0, 1);
        // Multi-tier flame silhouette: flared lower belly, subtly pinched tiers, graceful candle peak
        const tierPulse = 1.0 + Math.sin(t * Math.PI * 4.5) * 0.14;
        const env = (Math.sin(Math.pow(t, 0.68) * Math.PI) * 0.96 + (1 - t) * 0.24) * tierPulse;
        const mat = t > 0.7 ? shared.mats.foliageLight : t > 0.3 ? baseCol : shared.mats.foliageDark;
        const lobe = new THREE.Mesh(shared.geos.cypressLobe, mat);
        const r = Math.max(0.28, env * stem.rMul * randRange(rng, 0.84, 1.12));
        lobe.scale.set(r * randRange(rng, 0.92, 1.12), r * randRange(rng, 0.9, 1.18), r * randRange(rng, 0.86, 1.12));
        lobe.position.set(
          stem.ox + bendX * t * t + randRange(rng, -0.24, 0.24) * (1 - t * 0.45),
          (1.85 + t * 7.2) * stem.hMul,
          stem.oz + bendZ * t * t + randRange(rng, -0.24, 0.24) * (1 - t * 0.45),
        );
        lobe.rotation.set(randRange(rng, -0.28, 0.28), randRange(rng, 0, Math.PI * 2), randRange(rng, -0.28, 0.28));
        tree.add(lobe);

        if (i % 2 === 1) {
          const card = new THREE.Mesh(shared.geos.leafCrossCard, t > 0.68 ? shared.mats.foliageCardLight : cardMat);
          card.position.set(lobe.position.x, lobe.position.y, lobe.position.z);
          card.scale.setScalar(r * 1.02);
          card.rotation.y = randRange(rng, 0, Math.PI);
          tree.add(card);
        }
      }
    }

    parent.add(tree);
    chunk.foliageSway.push({
      obj: tree,
      baseRotX: rotX,
      baseRotZ: rotZ,
      phase: randRange(rng, 0, Math.PI * 2),
      amp: randRange(rng, 0.018, 0.036),
    });
  }

  function addUmbrellaPine(
    chunk: ChunkData,
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    scale: number,
    rng: Rng,
  ): void {
    const tree = new THREE.Group();
    tree.position.set(x, y, z);
    tree.rotation.y = randRange(rng, 0, Math.PI * 2);
    tree.scale.setScalar(scale);

    addAoDisc(parent, x, y, z, 4.1 * scale);

    // Asymmetric gnarled wind-swept trunk using TubeGeometry
    const windBias = randRange(rng, 0.45, 1.35) * (rng() > 0.5 ? 1 : -1);
    const leanX = windBias + randRange(rng, -0.45, 0.45);
    const leanZ = randRange(rng, -0.95, 0.95);
    const trunkCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.2, 0),
      new THREE.Vector3(leanX * 0.28, 1.85, leanZ * 0.22),
      new THREE.Vector3(leanX * 0.92, 3.85, leanZ * 0.72),
      new THREE.Vector3(leanX * 0.72, 5.55, leanZ * 0.58),
    ]);
    const trunkGeo = new THREE.TubeGeometry(trunkCurve, 9, 0.34, 7, false);
    chunk.disposableGeos.push(trunkGeo);
    const trunk = new THREE.Mesh(trunkGeo, shared.mats.wood);
    tree.add(trunk);

    // 3 asymmetric spreading boughs supporting tiered umbrella shelves
    const crownX = leanX * 0.72;
    const crownZ = leanZ * 0.58;
    const boughAngles = [0.2, 2.35, -2.05];
    for (let bi = 0; bi < boughAngles.length; bi++) {
      const ba = boughAngles[bi] + randRange(rng, -0.25, 0.25);
      const reach = bi === 0 ? 2.65 : randRange(rng, 1.85, 2.4);
      const tipY = bi === 0 ? 5.75 : randRange(rng, 5.05, 5.45);
      const boughCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(leanX * 0.8, 3.65, leanZ * 0.62),
        new THREE.Vector3(crownX + Math.cos(ba) * reach * 0.62, 4.75, crownZ + Math.sin(ba) * reach * 0.62),
        new THREE.Vector3(crownX + Math.cos(ba) * reach, tipY, crownZ + Math.sin(ba) * reach),
      ]);
      const bGeo = new THREE.TubeGeometry(boughCurve, 5, bi === 0 ? 0.18 : 0.15, 6, false);
      chunk.disposableGeos.push(bGeo);
      tree.add(new THREE.Mesh(bGeo, shared.mats.wood));
    }

    const strutTargets: [number, number, number][] = [
      [1.95, 5.6, 0.72],
      [-1.72, 5.32, -0.78],
      [0.42, 5.28, -1.68],
      [-0.68, 5.38, 1.52],
    ];
    const upAxis = new THREE.Vector3(0, 1, 0);
    const strutOrigin = new THREE.Vector3(crownX, 4.45, crownZ);
    const strutEnd = new THREE.Vector3();
    const strutDir = new THREE.Vector3();
    for (let s = 0; s < strutTargets.length; s++) {
      const [tx, ty, tz] = strutTargets[s];
      strutEnd.set(crownX + tx, ty, crownZ + tz);
      strutDir.subVectors(strutEnd, strutOrigin);
      const len = strutDir.length();
      const strut = new THREE.Mesh(shared.geos.trunkSlim, shared.mats.wood);
      strut.position.copy(strutOrigin).addScaledVector(strutDir, 0.5);
      strut.scale.set(0.54, len, 0.54);
      strut.quaternion.setFromUnitVectors(upAxis, strutDir.normalize());
      tree.add(strut);
    }

    // Asymmetric layered umbrella canopy with sunlit warm olive crown & cool shadow underside
    const canopy = new THREE.Group();
    canopy.position.set(crownX, 5.72, crownZ);
    const windShift = Math.sign(windBias) * 0.48;

    const lobes: [number, number, number, number, THREE.MeshStandardMaterial][] = [
      [windShift * 0.35, 0.58, 0.1, 2.52, shared.mats.foliageLight],
      [windShift + 1.98, 0.22, 0.55, 2.02, shared.mats.foliageLight],
      [-1.88, 0.04, -0.82, 1.88, shared.mats.foliageLight],
      [0.52, -0.18, -1.82, 1.78, shared.mats.foliageMid],
      [-0.78, -0.16, 1.68, 1.76, shared.mats.foliageMid],
      [windShift * 0.8 + 1.15, 0.82, -0.45, 1.55, shared.mats.foliageLight], // Asymmetric upper crest puff
      [0.12, -0.46, 0.08, 1.64, shared.mats.foliageDark],
    ];
    for (let i = 0; i < lobes.length; i++) {
      const [lx, ly, lz, lr, mat] = lobes[i];
      const lobe = new THREE.Mesh(shared.geos.pineLobe, mat);
      lobe.position.set(lx, ly, lz);
      lobe.scale.set(lr * randRange(rng, 0.94, 1.14), lr * randRange(rng, 0.88, 1.16), lr * randRange(rng, 0.92, 1.12));
      lobe.rotation.y = randRange(rng, 0, Math.PI * 2);
      canopy.add(lobe);

      // Painterly alpha-cutout leaf cluster card framing each outer canopy shelf
      if (i < 6) {
        const card = new THREE.Mesh(
          shared.geos.leafCrossCard,
          i < 3 || i === 5 ? shared.mats.foliageCardLight : shared.mats.foliageCardDark,
        );
        card.position.set(lx * 1.14, ly + 0.08, lz * 1.14);
        card.scale.setScalar(lr * 0.88);
        card.rotation.y = randRange(rng, 0, Math.PI);
        canopy.add(card);
      }
    }

    tree.add(canopy);
    parent.add(tree);

    chunk.foliageSway.push({
      obj: canopy,
      baseRotX: 0,
      baseRotZ: 0,
      phase: randRange(rng, 0, Math.PI * 2),
      amp: randRange(rng, 0.016, 0.032),
    });
  }

  function addCliffIvy(
    parent: THREE.Group,
    rx: number,
    rz: number,
    domeH: number,
    rimSampler: RimSampler,
    count: number,
    rng: Rng,
    skipAngle?: number,
    skipSideSign?: number,
    cliffDepth = 42,
  ): void {
    const anchorY = domeH * 0.16;
    const slopeTilt = clamp(Math.atan2((rx + rz) * 0.5 * 0.14, Math.max(12, cliffDepth)), 0.05, 0.24);
    for (let i = 0; i < count; i++) {
      const baseAngle = randRange(rng, 0, Math.PI * 2);
      if (
        skipAngle !== undefined &&
        Math.abs(Math.atan2(Math.sin(baseAngle - skipAngle), Math.cos(baseAngle - skipAngle))) < 0.48
      ) {
        continue;
      }
      if (skipSideSign !== undefined && Math.cos(baseAngle) * skipSideSign > 0.48) {
        continue;
      }

      // Anchor 2-3 overlapping delicate trailing vine strands tucked deeply inside the rim contour
      const strands = rng() > 0.42 ? 3 : 2;
      const lengthProfile = strands === 3 ? [0.56, 1.18, 0.78] : [0.62, 1.12];
      for (let s = 0; s < strands; s++) {
        const a = baseAngle + (s - (strands - 1) * 0.5) * randRange(rng, 0.075, 0.125);
        const da = 0.05;
        const rm = rimSampler(a);
        const rmPrev = rimSampler(a - da);
        const rmNext = rimSampler(a + da);
        const px = Math.cos(a) * rx * rm * 0.925;
        const pz = Math.sin(a) * rz * rm * 0.925;

        // Compute outward normal perpendicular to local elliptical/harmonic rim tangent
        const xPrev = Math.cos(a - da) * rx * rmPrev;
        const zPrev = Math.sin(a - da) * rz * rmPrev;
        const xNext = Math.cos(a + da) * rx * rmNext;
        const zNext = Math.sin(a + da) * rz * rmNext;
        const tx = xNext - xPrev;
        const tz = zNext - zPrev;
        // Outward normal in XZ plane (verify dot with radial vector > 0)
        let nx = tz;
        let nz = -tx;
        if (nx * px + nz * pz < 0) {
          nx = -nx;
          nz = -nz;
        }
        const nLen = Math.hypot(nx, nz) || 1;
        nx /= nLen;
        nz /= nLen;

        const matPick = rng();
        const ivyMat =
          s === 1
            ? shared.mats.ivyCardDark
            : matPick > 0.52
              ? shared.mats.ivyCardLight
              : shared.mats.ivyCardSoft;
        const ivy = new THREE.Mesh(shared.geos.ivyCurtain, ivyMat);
        ivy.position.set(px, anchorY + randRange(rng, -0.18, 0.08), pz);
        ivy.lookAt(px + nx * 10, anchorY, pz + nz * 10);
        // Pitch bottom edge gently inward to hug the natural limestone cliff taper with subtle drape variation
        ivy.rotateX(slopeTilt + randRange(rng, 0.02, 0.09));
        ivy.rotateZ(randRange(rng, -0.09, 0.09));
        ivy.rotateY(randRange(rng, -0.14, 0.14));
        const wScale = randRange(rng, 0.48, 0.82) * (s === 1 ? 1.05 : 0.8);
        const hScale = lengthProfile[s] * randRange(rng, 0.78, 1.12);
        ivy.scale.set(wScale, hScale, 1);
        parent.add(ivy);
      }
    }
  }

  // -----------------------------------------------------------------------
  // Sculpted Multi-Tier Karst Island Builder
  // -----------------------------------------------------------------------

  function addSculptedIsland(
    chunk: ChunkData,
    x: number,
    topY: number,
    z: number,
    rx: number,
    rz: number,
    depth: number,
    rng: Rng,
    registerCollider: boolean,
    treeCount: number,
    isScenic = false,
    options?: {
      withWaterfallAngle?: number; // local angle in radians around cliff rim
      withVillage?: boolean;
      villageLocalX?: number;
      villageLocalZ?: number;
      villageYaw?: number;
      flattenTowardCenterSign?: number; // +1 or -1 to gently keep inner wall straighter for arch piers
    },
  ): THREE.Group {
    const seed = Math.floor(rng() * 10000);
    const p1 = randRange(rng, 0, Math.PI * 2);
    const p2 = randRange(rng, 0, Math.PI * 2);
    const a1 = randRange(rng, 0.06, 0.12);
    const a2 = randRange(rng, 0.03, 0.075);

    const rimSampler: RimSampler = (angle: number) => {
      let r = 1.0 + Math.sin(angle * 3 + p1) * a1 + Math.cos(angle * 5 + p2) * a2;
      if (options?.flattenTowardCenterSign) {
        const dot = Math.cos(angle) * options.flattenTowardCenterSign;
        if (dot > 0.2) {
          r = lerp(r, 0.96, smoothstep(0.2, 0.85, dot) * 0.65);
        }
      }
      return r;
    };

    const island = new THREE.Group();
    island.position.set(x, topY, z);

    // Tier 1: Primary sculpted terraced limestone karst rock body
    const mainKeelX = randRange(rng, -rx * 0.18, rx * 0.18);
    const mainKeelZ = randRange(rng, -rz * 0.18, rz * 0.18);
    const rockGeo = createRockMassGeo(rx, rz, depth, seed, 22, 10, mainKeelX, mainKeelZ, rimSampler);
    chunk.disposableGeos.push(rockGeo);
    const rock = new THREE.Mesh(rockGeo, shared.mats.limestoneStrata);
    rock.castShadow = !isScenic;
    rock.receiveShadow = true;
    island.add(rock);

    // Tier 2 & 3: Overlapping cantilevered rock buttresses (sculptural karst strata, NO floating crumbs!)
    const buttressCount = isScenic ? 1 : 2;
    for (let b = 0; b < buttressCount; b++) {
      const ba = randRange(rng, 0, Math.PI * 2);
      // Avoid protruding toward an arch pier opening if flattenTowardCenterSign is set
      if (options?.flattenTowardCenterSign && Math.cos(ba) * options.flattenTowardCenterSign > 0.15) {
        continue;
      }
      const bRx = rx * randRange(rng, 0.42, 0.64);
      const bRz = rz * randRange(rng, 0.42, 0.64);
      const bDepth = depth * randRange(rng, 0.46, 0.78);
      const bOff = randRange(rng, 0.34, 0.56);
      const bGeo = createRockMassGeo(
        bRx,
        bRz,
        bDepth,
        seed + 113 * (b + 1),
        14,
        6,
        randRange(rng, -bRx * 0.25, bRx * 0.25),
        randRange(rng, -bRz * 0.25, bRz * 0.25),
        (ang) => 1.0 + Math.sin(ang * 3 + p2) * 0.12,
      );
      chunk.disposableGeos.push(bGeo);
      const bMesh = new THREE.Mesh(bGeo, shared.mats.limestoneStrata);
      bMesh.position.set(
        Math.cos(ba) * rx * bOff,
        -depth * randRange(rng, 0.08, 0.26),
        Math.sin(ba) * rz * bOff,
      );
      bMesh.receiveShadow = true;
      island.add(bMesh);
    }

    // Recessed beveled meadow plateau sitting cleanly inside the cliff rim (NO mushroom overhang!)
    const domeH = clamp(depth * 0.085, 1.5, 3.2);
    const capGeo = createMeadowCapGeo(rx, rz, domeH, rimSampler, seed + 29);
    chunk.disposableGeos.push(capGeo);
    const cap = new THREE.Mesh(capGeo, shared.mats.meadowVertex);
    cap.receiveShadow = true;
    island.add(cap);

    // Subtle sculpted limestone boulders poking through the meadow edge
    const boulderCount = isScenic ? 3 : 6;
    for (let i = 0; i < boulderCount; i++) {
      const a = randRange(rng, 0, Math.PI * 2);
      const rm = rimSampler(a);
      const dist = randRange(rng, 0.74, 0.9);
      const boulder = new THREE.Mesh(shared.geos.boulder, shared.mats.limestoneStrata);
      const bs = randRange(rng, 1.1, 2.5);
      boulder.scale.set(bs * randRange(rng, 0.9, 1.35), bs * randRange(rng, 0.55, 0.95), bs);
      boulder.position.set(Math.cos(a) * rx * rm * dist, domeH * 0.22, Math.sin(a) * rz * rm * dist);
      boulder.rotation.set(randRange(rng, -0.2, 0.2), randRange(rng, 0, Math.PI * 2), randRange(rng, -0.2, 0.2));
      island.add(boulder);
    }

    // Hanging multi-strand ivy/vine curtains anchored cleanly inside the meadow grass lip
    addCliffIvy(
      island,
      rx,
      rz,
      domeH,
      rimSampler,
      isScenic ? 3 : 5,
      rng,
      options?.withWaterfallAngle,
      options?.flattenTowardCenterSign,
      depth,
    );

    // Optional cliffside Mediterranean village
    if (options?.withVillage) {
      addCliffVillage(
        chunk,
        island,
        options.villageLocalX ?? 0,
        domeH * 0.52,
        options.villageLocalZ ?? 0,
        options.villageYaw ?? 0,
        rng,
        isScenic ? 3 : 5,
      );
    }

    // Optional cascading animated waterfall pouring off cliff lip
    if (options?.withWaterfallAngle !== undefined) {
      const wa = options.withWaterfallAngle;
      const wRim = rimSampler(wa);
      const wx = Math.cos(wa) * rx * wRim * 0.96;
      const wz = Math.sin(wa) * rz * wRim * 0.96;
      const dropBottom = WORLD_CONSTANTS.OCEAN_Y + 0.2;
      const dropH = Math.max(22, topY - dropBottom);
      addWaterfall(chunk, island, wx, 0.4, wz, wa, randRange(rng, 4.4, 6.8), dropH, rng);
    }

    // Populate organic cypresses & gnarled umbrella pines avoiding village footprint
    const avoidX = options?.villageLocalX ?? 0;
    const avoidZ = options?.villageLocalZ ?? 0;
    for (let i = 0; i < treeCount; i++) {
      const a = randRange(rng, 0, Math.PI * 2);
      const dist = randRange(rng, 0.22, 0.72);
      const rm = rimSampler(a);
      const tx = Math.cos(a) * rx * rm * dist;
      const tz = Math.sin(a) * rz * rm * dist;
      if (options?.withVillage && Math.hypot(tx - avoidX, tz - avoidZ) < 10.5) {
        continue;
      }
      const s = randRange(rng, 0.85, 1.38) * (isScenic ? 1.1 : 1);
      const ty = domeH * (1.0 - dist * 0.58) * 0.82;
      if (rng() > 0.4) {
        addCypress(chunk, island, tx, ty, tz, s, rng);
      } else {
        addUmbrellaPine(chunk, island, tx, ty, tz, s * 0.92, rng);
      }
    }

    chunk.group.add(island);

    if (registerCollider) {
      const avgR = (rx + rz) * 0.5;
      const upperHalfH = depth * 0.34;
      addCollider(chunk.index, 'cylinder', x, topY - upperHalfH + 0.6, z, avgR * 0.86, 'island', upperHalfH);
      addCollider(chunk.index, 'sphere', x, topY - depth * 0.72, z, avgR * 0.48, 'cliff');
    }

    return island;
  }

  // -----------------------------------------------------------------------
  // Storybook Mediterranean Cliff Village
  // -----------------------------------------------------------------------

  function addCliffVillage(
    chunk: ChunkData,
    parent: THREE.Group,
    cx: number,
    cy: number,
    cz: number,
    facingYaw: number,
    rng: Rng,
    cottageCount: number,
  ): void {
    const village = new THREE.Group();
    village.position.set(cx, cy, cz);
    village.rotation.y = facingYaw;

    // Arched stone terrace retaining wall seating cottages cleanly into the slope
    const terraceW = 15.6;
    const terraceD = 13.0;
    const wall = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
    wall.scale.set(terraceW, 3.8, terraceD);
    wall.position.set(0, -1.78, 0);
    wall.receiveShadow = true;
    village.add(wall);

    // Warm flagstone courtyard terrace pad beneath cottages
    const courtyardPad = new THREE.Mesh(shared.geos.unitCyl, shared.mats.plasterCream);
    courtyardPad.scale.set(8.8, 0.42, 7.6);
    courtyardPad.position.set(0, 0.08, 0.35);
    courtyardPad.receiveShadow = true;
    village.add(courtyardPad);

    // Varied warm inset flagstone paving blocks across the courtyard floor
    const flagCount = 9;
    for (let f = 0; f < flagCount; f++) {
      const fx = ((f % 3) - 1) * 3.8 + randRange(rng, -0.5, 0.5);
      const fz = (Math.floor(f / 3) - 1) * 2.9 + randRange(rng, -0.4, 0.4);
      const flagStone = new THREE.Mesh(
        shared.geos.unitBox,
        f % 2 === 0 ? shared.mats.marble : shared.mats.plasterBlush,
      );
      flagStone.scale.set(randRange(rng, 2.2, 3.1), 0.12, randRange(rng, 1.7, 2.5));
      flagStone.position.set(fx, 0.28, fz);
      flagStone.rotation.y = randRange(rng, -0.14, 0.14);
      flagStone.receiveShadow = true;
      village.add(flagStone);
    }

    // Subtle winding warm dirt footpath leading from cottages out to the pergola overlook
    const pathPts: [number, number, number][] = [
      [-1.4, -2.6, 0.2],
      [-0.6, -0.8, -0.15],
      [0.1, 0.9, 0.12],
      [0.4, 2.6, -0.08],
      [0.45, 4.3, 0.04],
      [0.4, 5.7, 0.0],
    ];
    for (let p = 0; p < pathPts.length; p++) {
      const [px, pz, pyaw] = pathPts[p];
      const step = new THREE.Mesh(shared.geos.unitCyl, shared.mats.marble);
      step.scale.set(randRange(rng, 1.15, 1.55), 0.1, randRange(rng, 0.9, 1.2));
      step.position.set(px, 0.31, pz);
      step.rotation.y = pyaw;
      step.receiveShadow = true;
      village.add(step);
    }

    // Low curved stone retaining wall edge wrapping around the front/side cliff overlook
    const wallSegs = 9;
    for (let s = 0; s < wallSegs; s++) {
      const t = s / (wallSegs - 1);
      const ang = lerp(-Math.PI * 0.42, Math.PI * 0.42, t);
      const wx = Math.sin(ang) * 8.4;
      const wz = Math.cos(ang) * 6.8 + 0.5;
      // Leave narrow opening right at the pergola walkway entrance
      if (Math.abs(wx - 0.4) < 1.65 && wz > 6.2) continue;
      const seg = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
      seg.scale.set(2.35, 0.95, 0.62);
      seg.position.set(wx, 0.62, wz);
      seg.rotation.y = ang;
      seg.castShadow = true;
      seg.receiveShadow = true;
      village.add(seg);

      const capStone = new THREE.Mesh(shared.geos.unitBox, shared.mats.terracotta);
      capStone.scale.set(2.45, 0.16, 0.76);
      capStone.position.set(wx, 1.14, wz);
      capStone.rotation.y = ang;
      village.add(capStone);
    }

    // Subtle arched recesses along front face of retaining wall
    for (let a = -1; a <= 1; a++) {
      const archShadow = new THREE.Mesh(shared.geos.unitBox, shared.mats.windowGlass);
      archShadow.scale.set(2.2, 1.9, 0.35);
      archShadow.position.set(a * 4.2, -1.8, terraceD * 0.5 - 0.05);
      village.add(archShadow);
    }

    const plasterMats = [
      shared.mats.plasterWarm,
      shared.mats.plasterCream,
      shared.mats.plasterBlush,
    ];

    // Pre-placed cozy Mediterranean layout so cottages never overlap awkwardly
    const layouts: [number, number, number, number, number, number][] = [
      // [x, z, w, h, d, yaw]
      [-3.8, -1.4, 4.6, 3.8, 4.0, 0.14],
      [2.6, -2.1, 4.2, 5.2, 3.8, -0.08], // Slightly taller tower house
      [-1.0, 2.5, 4.8, 3.1, 3.6, 0.05],
      [4.2, 2.0, 3.6, 2.9, 3.2, -0.2],
      [-5.1, 2.1, 3.2, 3.4, 3.0, 0.25],
    ];

    const used = Math.min(cottageCount, layouts.length);
    for (let i = 0; i < used; i++) {
      const [lx, lz, w, h, d, yaw] = layouts[i];
      const house = new THREE.Group();
      house.position.set(lx, 0.28, lz);
      house.rotation.y = yaw + randRange(rng, -0.06, 0.06);

      addAoDisc(village, lx, 0.32, lz, Math.max(w, d) * 0.72);

      const pMat = plasterMats[i % plasterMats.length];
      const body = new THREE.Mesh(shared.geos.unitBox, pMat);
      body.scale.set(w, h, d);
      body.position.y = h * 0.5;
      body.castShadow = true;
      body.receiveShadow = true;
      house.add(body);

      // Sloped terracotta barrel-tile gable roof using ExtrudeGeometry
      const roofShape = new THREE.Shape();
      const hw = w * 0.58;
      const peak = clamp(w * 0.34, 1.1, 1.9);
      roofShape.moveTo(-hw, 0);
      roofShape.lineTo(hw, 0);
      roofShape.lineTo(0, peak);
      roofShape.closePath();
      const roofGeo = new THREE.ExtrudeGeometry(roofShape, {
        depth: d + 0.7,
        bevelEnabled: false,
      });
      roofGeo.translate(0, 0, -(d + 0.7) * 0.5);
      chunk.disposableGeos.push(roofGeo);
      const roof = new THREE.Mesh(roofGeo, shared.mats.terracotta);
      roof.position.y = h - 0.05;
      roof.castShadow = true;
      house.add(roof);

      // Cozy plaster chimney with tiny terracotta cap + gentle drifting white smoke puffs
      if (i % 2 === 0) {
        const chimX = w * 0.25;
        const chimY = h + peak * 0.75;
        const chimZ = -d * 0.18;
        const chim = new THREE.Mesh(shared.geos.unitBox, pMat);
        chim.scale.set(0.65, 1.4, 0.65);
        chim.position.set(chimX, chimY, chimZ);
        house.add(chim);
        const cowl = new THREE.Mesh(shared.geos.unitBox, shared.mats.terracotta);
        cowl.scale.set(0.88, 0.24, 0.88);
        cowl.position.set(chimX, chimY + 0.78, chimZ);
        house.add(cowl);

        for (let sp = 0; sp < 3; sp++) {
          const puff = new THREE.Mesh(shared.geos.mistPlane, shared.mats.chimneySmoke);
          const pBaseY = chimY + 1.55 + sp * 1.45;
          const pScale = 1.05 + sp * 0.55;
          puff.position.set(chimX + sp * 0.35, pBaseY, chimZ - sp * 0.22);
          puff.scale.setScalar(pScale);
          puff.rotation.y = randRange(rng, -0.4, 0.4);
          house.add(puff);
          chunk.mistPuffs.push({
            obj: puff,
            baseY: pBaseY,
            baseScale: pScale,
            phase: randRange(rng, 0, Math.PI * 2) + sp * 1.4,
            speed: randRange(rng, 0.55, 0.9),
          });
        }
      }

      // Recessed deep-indigo shuttered windows (warm glowing amber in Vermilion dusk!)
      for (const faceZ of [1, -1] as const) {
        const winCount = w > 4.0 ? 2 : 1;
        for (let wi = 0; wi < winCount; wi++) {
          const wx = winCount === 1 ? 0 : (wi === 0 ? -w * 0.22 : w * 0.22);
          const wy = h * (i === 1 ? 0.68 : 0.58);
          const frame = new THREE.Mesh(shared.geos.unitBox, shared.mats.windowShutter);
          frame.scale.set(1.08, 1.16, 0.18);
          frame.position.set(wx, wy, faceZ * (d * 0.5 + 0.02));
          house.add(frame);

          const pane = new THREE.Mesh(shared.geos.unitBox, shared.mats.windowGlass);
          pane.scale.set(0.68, 0.88, 0.22);
          pane.position.set(wx, wy, faceZ * (d * 0.5 + 0.04));
          house.add(pane);
        }
      }

      // Small timber doorway
      const door = new THREE.Mesh(shared.geos.unitBox, shared.mats.wood);
      door.scale.set(0.95, 1.55, 0.22);
      door.position.set(0, 0.78, d * 0.5 + 0.03);
      house.add(door);

      village.add(house);
    }

    // 3 tiny glowing brass path lanterns lining the courtyard & overlook footpath
    const lanternSpots: [number, number][] = [
      [-1.55, 4.95],
      [2.15, 4.7],
      [0.65, 0.15],
    ];
    for (let l = 0; l < lanternSpots.length; l++) {
      const [lx, lz] = lanternSpots[l];
      const post = new THREE.Mesh(shared.geos.unitCyl, shared.mats.brassAntique);
      post.scale.set(0.11, 1.65, 0.11);
      post.position.set(lx, 1.12, lz);
      village.add(post);

      const globe = new THREE.Mesh(shared.geos.shardPip, shared.mats.lanternGlow);
      globe.position.set(lx, 2.08, lz);
      globe.scale.set(1.45, 1.75, 1.45);
      village.add(globe);

      const hood = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brassAntique);
      hood.scale.set(0.46, 0.22, 0.46);
      hood.position.set(lx, 2.46, lz);
      village.add(hood);
    }

    // Tiny wooden boardwalk pergola deck overlooking the vista
    const deck = new THREE.Mesh(shared.geos.unitBox, shared.mats.wood);
    deck.scale.set(6.2, 0.26, 2.8);
    deck.position.set(0.4, 0.34, terraceD * 0.5 + 0.6);
    village.add(deck);

    for (const px of [-2.4, 3.2]) {
      const post = new THREE.Mesh(shared.geos.unitBox, shared.mats.wood);
      post.scale.set(0.24, 2.5, 0.24);
      post.position.set(px, 1.58, terraceD * 0.5 + 1.6);
      village.add(post);
    }
    const pergolaBeam = new THREE.Mesh(shared.geos.unitBox, shared.mats.wood);
    pergolaBeam.scale.set(6.2, 0.22, 0.28);
    pergolaBeam.position.set(0.4, 2.83, terraceD * 0.5 + 1.6);
    village.add(pergolaBeam);

    parent.add(village);
  }

  // -----------------------------------------------------------------------
  // Cascading Waterfall + Billowing Sea-Mist Plumes
  // -----------------------------------------------------------------------

  function addWaterfall(
    chunk: ChunkData,
    parent: THREE.Group,
    localX: number,
    localTopY: number,
    localZ: number,
    outAngle: number,
    width: number,
    dropHeight: number,
    rng: Rng,
  ): void {
    const wf = new THREE.Group();
    wf.position.set(localX, localTopY, localZ);
    wf.rotation.y = -outAngle + Math.PI * 0.5;

    // Rocky rim basin seated solidly back inside the cliff body so water emerges from natural stone
    const lipRockSpecs: [number, number, number, number, number, number][] = [
      [-width * 0.52, -0.08, -1.65, 1.85, 1.15, 2.25],
      [width * 0.52, -0.14, -1.55, 1.9, 1.2, 2.2],
      [-width * 0.34, -0.38, -0.65, 1.25, 0.85, 1.55],
      [width * 0.35, -0.36, -0.6, 1.2, 0.8, 1.5],
      [0, -0.68, -1.85, width * 0.72, 0.85, 2.1],
    ];
    for (let r = 0; r < lipRockSpecs.length; r++) {
      const [rx, ry, rz, sx, sy, sz] = lipRockSpecs[r];
      const rock = new THREE.Mesh(shared.geos.boulder, shared.mats.limestoneStrata);
      rock.position.set(rx, ry, rz);
      rock.scale.set(sx, sy, sz);
      rock.rotation.set(randRange(rng, -0.16, 0.16), randRange(rng, 0, Math.PI * 2), randRange(rng, -0.16, 0.16));
      wf.add(rock);
    }

    const safeDrop = Math.max(12, dropHeight);

    // Helper building ballistic curved ribbon sheets with strictly clamped [0..1] t (ZERO NaN ever!)
    const buildRibbonGeo = (
      w: number,
      zStart: number,
      zArch: number,
      zDrift: number,
      flare: number,
      segX: number,
      segY: number,
    ): THREE.BufferGeometry => {
      const geo = new THREE.PlaneGeometry(w, safeDrop, segX, segY);
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i);
        const vy = pos.getY(i);
        const t = clamp((safeDrop * 0.5 - vy) / safeDrop, 0, 1);
        const zCurve = zStart + Math.min(1.0, Math.pow(Math.max(0, t * 3.8), 0.65)) * zArch + t * zDrift;
        const wFlare = 1.0 + t * flare;
        pos.setXYZ(i, vx * wFlare, vy - safeDrop * 0.5, zCurve);
      }
      geo.computeVertexNormals();
      return sanitizeGeo(geo);
    };

    // Layer 1: Wider translucent turquoise aerated spray curtain
    const sprayGeo = buildRibbonGeo(width * 1.18, -0.3, 4.4, 2.8, 0.54, 6, 20);
    chunk.disposableGeos.push(sprayGeo);
    const sprayCurtain = new THREE.Mesh(sprayGeo, shared.mats.waterfall);
    wf.add(sprayCurtain);

    // Layer 2: Inner fast white rushing foam core slightly proud of spray curtain
    const coreGeo = buildRibbonGeo(width * 0.68, -0.1, 4.3, 2.35, 0.34, 6, 20);
    chunk.disposableGeos.push(coreGeo);
    const whiteCore = new THREE.Mesh(coreGeo, shared.mats.waterfallCore);
    wf.add(whiteCore);

    // Layer 3: Sculpted curved crest foam cascade rolling over the mossy stone brow (NO flat rectangle!)
    const crestGeo = new THREE.PlaneGeometry(width * 1.14, 4.6, 8, 6);
    const cPos = crestGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < cPos.count; i++) {
      const vx = cPos.getX(i);
      const vy = cPos.getY(i);
      const t = clamp((2.3 - vy) / 4.6, 0, 1); // 0 back lip -> 1 plunging crest
      const archX = vx / Math.max(0.1, width * 0.57);
      const lipRound = (1.0 - Math.min(1.0, archX * archX)) * 0.38;
      const cz = lerp(-1.25, 2.15, Math.pow(Math.max(0, t), 0.78));
      const cy = 0.25 + lipRound - Math.pow(Math.max(0, t), 1.65) * 3.1;
      cPos.setXYZ(i, vx * (0.94 + t * 0.14), cy, cz);
    }
    crestGeo.computeVertexNormals();
    sanitizeGeo(crestGeo);
    chunk.disposableGeos.push(crestGeo);
    const crestFoam = new THREE.Mesh(crestGeo, shared.mats.waterfallCore);
    wf.add(crestFoam);

    // Soft overlapping shoulder mist right under the rocky plunge lip (staggered small puffs, not a banner rectangle)
    for (let lm = 0; lm < 3; lm++) {
      const lipPuff = new THREE.Mesh(shared.geos.mistPlane, shared.mats.mistPuff);
      const ls = width * randRange(rng, 0.85, 1.25);
      lipPuff.position.set((lm - 1) * width * 0.34, randRange(rng, -1.6, -0.5), 1.9 + randRange(rng, -0.3, 0.45));
      lipPuff.scale.set(ls, ls * 0.8, 1);
      lipPuff.rotation.y = randRange(rng, -0.45, 0.45);
      wf.add(lipPuff);
    }

    // Layer 4: Taller rising base mist cloud column climbing from ocean plunge up the lower cascade
    const puffCount = 9;
    const maxMistRise = Math.min(safeDrop * 0.48, 22);
    for (let i = 0; i < puffCount; i++) {
      const f = i / Math.max(1, puffCount - 1);
      const puff = new THREE.Mesh(shared.geos.mistPlane, shared.mats.mistPuff);
      const pScale = width * lerp(2.8, 4.4, f * 0.65) * randRange(rng, 0.88, 1.16);
      const baseY = -safeDrop + lerp(1.6, maxMistRise, f) + randRange(rng, -1.2, 1.8);
      puff.position.set(
        randRange(rng, -width * (0.85 + f * 0.35), width * (0.85 + f * 0.35)),
        baseY,
        6.0 + randRange(rng, -2.2, 3.6) - f * 1.1,
      );
      puff.scale.setScalar(pScale);
      puff.rotation.y = randRange(rng, -0.65, 0.65);
      wf.add(puff);

      chunk.mistPuffs.push({
        obj: puff,
        baseY,
        baseScale: pScale,
        phase: randRange(rng, 0, Math.PI * 2),
        speed: randRange(rng, 0.62, 1.12),
      });
    }

    // Soft radial noise-eroded billowing splash foam at ocean plunge
    const surf = new THREE.Mesh(shared.geos.surfRingDisc, shared.mats.surfRing);
    surf.position.set(0, -safeDrop + 0.35, 6.4);
    surf.scale.setScalar(width * 3.15);
    wf.add(surf);

    parent.add(wf);
  }

  // -----------------------------------------------------------------------
  // Architectural Props & Landmarks
  // -----------------------------------------------------------------------

  function addPennant(
    chunk: ChunkData,
    x: number,
    y: number,
    z: number,
    scale: number,
    crimson: boolean,
    rng: Rng,
  ): void {
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.rotation.y = randRange(rng, -0.18, 0.18);

    const pole = new THREE.Mesh(shared.geos.pennantPole, shared.mats.brass);
    pole.rotation.z = Math.PI * 0.5;
    pole.scale.set(1, 2.6 * scale, 1);
    holder.add(pole);

    const mat = crimson ? shared.mats.pennantCrimson : shared.mats.pennantOchre;
    const seg0 = new THREE.Group();
    seg0.scale.setScalar(scale);
    seg0.add(new THREE.Mesh(shared.geos.pennantSeg0, mat));

    const seg1 = new THREE.Group();
    seg1.position.y = -2.25;
    seg1.add(new THREE.Mesh(shared.geos.pennantSeg1, mat));
    seg0.add(seg1);

    const seg2 = new THREE.Group();
    seg2.position.y = -2.22;
    seg2.add(new THREE.Mesh(shared.geos.pennantSeg2, mat));
    seg1.add(seg2);

    holder.add(seg0);
    chunk.group.add(holder);

    chunk.pennants.push({
      segments: [seg0, seg1, seg2],
      phase: randRange(rng, 0, Math.PI * 2),
      speed: randRange(rng, 2.3, 3.6),
      amp: randRange(rng, 0.14, 0.24),
    });
  }

  /**
   * Ceremonial arch banner built from a subdivided billowing cloth mesh hung from a brass
   * crossbar with gold finials, mounting sleeve rings, woven gold hem trim, and selvedge piping.
   */
  function addArchBanner(
    chunk: ChunkData,
    x: number,
    y: number,
    z: number,
    scale: number,
    crimson: boolean,
    rng: Rng,
  ): void {
    const holder = new THREE.Group();
    holder.position.set(x, y, z);
    holder.scale.setScalar(scale);

    // Horizontal brass crossbar
    const barW = 3.2;
    const bar = new THREE.Mesh(shared.geos.pennantPole, shared.mats.brass);
    bar.rotation.z = Math.PI * 0.5;
    bar.scale.set(1.15, barW, 1.15);
    holder.add(bar);

    // Gold spear/diamond finials capping both ends of the crossbar
    for (const side of [-1, 1] as const) {
      const collar = new THREE.Mesh(shared.geos.unitCyl, shared.mats.brassAntique);
      collar.rotation.z = Math.PI * 0.5;
      collar.scale.set(0.2, 0.18, 0.2);
      collar.position.x = side * (barW * 0.5 + 0.04);
      holder.add(collar);

      const finial = new THREE.Mesh(shared.geos.shardPip, shared.mats.brass);
      finial.scale.set(2.1, 1.85, 1.85);
      finial.position.x = side * (barW * 0.5 + 0.26);
      holder.add(finial);
    }

    // 4 brass sleeve rings suspending cloth top edge from the crossbar
    for (let i = 0; i < 4; i++) {
      const rx = lerp(-1.1, 1.1, i / 3);
      const sleeve = new THREE.Mesh(shared.geos.unitCyl, shared.mats.brassAntique);
      sleeve.rotation.z = Math.PI * 0.5;
      sleeve.scale.set(0.18, 0.16, 0.18);
      sleeve.position.set(rx, -0.02, 0);
      holder.add(sleeve);
    }

    // Gently billowing cloth pivot hinged directly under the crossbar
    const clothPivot = new THREE.Group();
    clothPivot.position.y = -0.06;

    const clothMat = crimson ? shared.mats.pennantCrimson : shared.mats.pennantOchre;
    const cloth = new THREE.Mesh(shared.geos.archBannerCloth, clothMat);
    cloth.castShadow = true;
    cloth.receiveShadow = true;
    clothPivot.add(cloth);

    const hem = new THREE.Mesh(shared.geos.archBannerHem, shared.mats.brass);
    clothPivot.add(hem);

    const selvedge = new THREE.Mesh(shared.geos.archBannerSelvedge, shared.mats.brassAntique);
    clothPivot.add(selvedge);

    // Subtle woven gold heraldic sun crest centered high on the banner chest
    const emblem = new THREE.Mesh(shared.geos.shardPip, shared.mats.brass);
    emblem.scale.set(2.6, 3.2, 0.45);
    emblem.position.set(0, -1.95, 0.14);
    clothPivot.add(emblem);

    holder.add(clothPivot);
    chunk.group.add(holder);

    chunk.pennants.push({
      segments: [clothPivot],
      phase: randRange(rng, 0, Math.PI * 2),
      speed: randRange(rng, 1.9, 2.7),
      amp: randRange(rng, 0.08, 0.14),
    });
  }

  function addBannerGarland(
    chunk: ChunkData,
    pStart: THREE.Vector3,
    pEnd: THREE.Vector3,
    sag: number,
    flagCount: number,
    rng: Rng,
  ): void {
    const mid = new THREE.Vector3().lerpVectors(pStart, pEnd, 0.5);
    mid.y -= sag;
    const curve = new THREE.CatmullRomCurve3([pStart, mid, pEnd]);
    const ropeGeo = new THREE.TubeGeometry(curve, 18, 0.09, 5, false);
    chunk.disposableGeos.push(ropeGeo);
    chunk.group.add(new THREE.Mesh(ropeGeo, shared.mats.brassAntique));

    const tmpPt = new THREE.Vector3();
    for (let i = 1; i <= flagCount; i++) {
      const t = i / (flagCount + 1);
      curve.getPoint(t, tmpPt);
      const seg = new THREE.Group();
      seg.position.copy(tmpPt);
      const mat = i % 2 === 0 ? shared.mats.pennantCrimson : shared.mats.pennantOchre;
      const flag = new THREE.Mesh(shared.geos.garlandFlag, mat);
      flag.scale.setScalar(randRange(rng, 0.9, 1.15));
      seg.add(flag);
      chunk.group.add(seg);

      chunk.pennants.push({
        segments: [seg],
        phase: randRange(rng, 0, Math.PI * 2),
        speed: randRange(rng, 2.6, 3.9),
        amp: randRange(rng, 0.18, 0.28),
      });
    }
  }

  function addColumn(
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    height: number,
    broken = false,
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    addAoDisc(parent, x, y, z, 2.1);

    const base = new THREE.Mesh(shared.geos.columnBase, shared.mats.marble);
    base.position.y = 0.45;
    base.receiveShadow = true;
    base.castShadow = true;
    g.add(base);

    const shaft = new THREE.Mesh(shared.geos.columnShaft, shared.mats.marble);
    shaft.scale.set(1, height, 1);
    shaft.position.y = 0.85 + height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    g.add(shaft);

    if (!broken) {
      const cap = new THREE.Mesh(shared.geos.columnCap, shared.mats.marble);
      cap.position.y = 0.85 + height + 0.35;
      cap.castShadow = true;
      g.add(cap);
    }

    parent.add(g);
  }

  function addObelisk(
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    height: number,
    chunkIndex: number,
    registerCollider: boolean,
  ): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    addAoDisc(parent, x, y, z, 5.4);

    // Wider 3-tier stepped circular temple plinth grounding the obelisk monumentally
    const step1 = new THREE.Mesh(shared.geos.unitCyl, shared.mats.marble);
    step1.scale.set(4.8, 0.72, 4.8);
    step1.position.y = 0.28;
    step1.receiveShadow = true;
    step1.castShadow = true;
    g.add(step1);

    const step2 = new THREE.Mesh(shared.geos.unitCyl, shared.mats.marble);
    step2.scale.set(3.85, 0.68, 3.85);
    step2.position.y = 0.96;
    step2.receiveShadow = true;
    step2.castShadow = true;
    g.add(step2);

    const step3 = new THREE.Mesh(shared.geos.unitCyl, shared.mats.marble);
    step3.scale.set(2.95, 0.64, 2.95);
    step3.position.y = 1.62;
    step3.receiveShadow = true;
    step3.castShadow = true;
    g.add(step3);

    const stepTrim = new THREE.Mesh(shared.geos.unitCyl, shared.mats.brassAntique);
    stepTrim.scale.set(3.08, 0.22, 3.08);
    stepTrim.position.y = 1.98;
    g.add(stepTrim);

    const plinth = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
    plinth.scale.set(3.4, 1.85, 3.4);
    plinth.position.y = 2.9;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const collar = new THREE.Mesh(shared.geos.unitBox, shared.mats.brassAntique);
    collar.scale.set(3.7, 0.42, 3.7);
    collar.position.y = 3.88;
    g.add(collar);

    const shaft = new THREE.Mesh(shared.geos.obeliskShaft, shared.mats.marble);
    shaft.scale.set(1.2, height, 1.2);
    shaft.position.y = 3.95 + height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    g.add(shaft);

    const tip = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brass);
    tip.position.y = 3.95 + height + 1.02;
    tip.scale.setScalar(1.2);
    g.add(tip);

    parent.add(g);

    if (registerCollider) {
      addCollider(chunkIndex, 'cylinder', x, y + height * 0.5 + 1.9, z, 2.1, 'obelisk', height * 0.5 + 2.2);
    }
  }

  function addWindmill(
    chunk: ChunkData,
    parent: THREE.Group,
    x: number,
    y: number,
    z: number,
    facingYaw: number,
    rng: Rng,
    registerWorldPos?: THREE.Vector3,
  ): void {
    const mill = new THREE.Group();
    mill.position.set(x, y, z);
    mill.rotation.y = facingYaw;
    addAoDisc(parent, x, y, z, 5.2);

    const tower = new THREE.Mesh(shared.geos.windmillTower, shared.mats.plasterWarm);
    tower.position.y = 5.9;
    tower.castShadow = true;
    tower.receiveShadow = true;
    mill.add(tower);

    // Stone base plinth anchoring windmill solidly to meadow
    const plinth = new THREE.Mesh(shared.geos.unitCyl, shared.mats.marble);
    plinth.scale.set(3.9, 1.2, 3.9);
    plinth.position.y = 0.4;
    mill.add(plinth);

    const collar = new THREE.Mesh(shared.geos.unitCyl, shared.mats.terracotta);
    collar.scale.set(2.88, 0.52, 2.88);
    collar.position.y = 11.7;
    mill.add(collar);

    const roof = new THREE.Mesh(shared.geos.windmillRoof, shared.mats.terracotta);
    roof.position.y = 13.55;
    roof.castShadow = true;
    mill.add(roof);

    const finial = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brass);
    finial.scale.set(0.45, 0.78, 0.45);
    finial.position.y = 15.8;
    mill.add(finial);

    const door = new THREE.Mesh(shared.geos.unitBox, shared.mats.wood);
    door.scale.set(1.5, 2.8, 0.35);
    door.position.set(0, 1.4, 3.4);
    mill.add(door);

    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + 0.8;
      const win = new THREE.Mesh(shared.geos.unitBox, shared.mats.windowGlass);
      win.scale.set(0.85, 1.2, 0.25);
      win.position.set(Math.sin(a) * 2.95, 7.2, Math.cos(a) * 2.95);
      win.rotation.y = a;
      mill.add(win);
    }

    const rotor = new THREE.Group();
    rotor.position.set(0, 9.8, 3.45);

    const hub = new THREE.Mesh(shared.geos.windmillHub, shared.mats.wood);
    hub.rotation.x = Math.PI * 0.5;
    rotor.add(hub);

    const hubCap = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brass);
    hubCap.rotation.x = Math.PI * 0.5;
    hubCap.scale.set(0.62, 0.62, 0.62);
    hubCap.position.z = 1.05;
    rotor.add(hubCap);

    for (let b = 0; b < 4; b++) {
      const arm = new THREE.Group();
      arm.rotation.z = b * (Math.PI * 0.5);

      const spar = new THREE.Mesh(shared.geos.windmillSpar, shared.mats.wood);
      spar.position.y = 4.65;
      arm.add(spar);

      const sail = new THREE.Mesh(shared.geos.windmillSail, shared.mats.sailCloth);
      sail.position.set(0.92, 5.2, 0.14);
      sail.rotation.y = 0.22;
      arm.add(sail);

      const stripe = new THREE.Mesh(shared.geos.unitBox, shared.mats.terracotta);
      stripe.scale.set(1.88, 0.34, 0.13);
      stripe.position.set(0.92, 8.7, 0.14);
      stripe.rotation.y = 0.22;
      arm.add(stripe);

      rotor.add(arm);
    }

    mill.add(rotor);
    parent.add(mill);

    chunk.windmills.push({
      rotor,
      speed: randRange(rng, 0.52, 0.85) * (rng() > 0.5 ? 1 : -1),
      phase: randRange(rng, 0, Math.PI * 2),
    });

    if (registerWorldPos) {
      addCollider(
        chunk.index,
        'cylinder',
        registerWorldPos.x,
        registerWorldPos.y + 6.5,
        registerWorldPos.z,
        3.4,
        'windmill',
        6.5,
      );
    }
  }

  // -----------------------------------------------------------------------
  // Gilded Astrolabe Ring Gates (ZERO White-Out passWave Blobs!)
  // -----------------------------------------------------------------------

  function addRingGate(
    chunk: ChunkData,
    x: number,
    y: number,
    z: number,
    isSectorGate: boolean,
    rng: Rng,
  ): WorldRing {
    const radius = isSectorGate ? WORLD_CONSTANTS.SECTOR_RING_RADIUS : WORLD_CONSTANTS.RING_RADIUS;
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const glowMat = new THREE.MeshStandardMaterial({
      color: activeRingColor.clone(),
      emissive: activeRingColor.clone(),
      emissiveIntensity: isSectorGate ? 1.55 : 1.15,
      roughness: 0.2,
      metalness: 0.42,
    });
    chunk.disposableMats.push(glowMat);

    // Sleek carved alabaster outer ring
    const outerMesh = new THREE.Mesh(
      isSectorGate ? shared.geos.ringTorusSector : shared.geos.ringTorusStd,
      shared.mats.marble,
    );
    outerMesh.castShadow = true;
    outerMesh.receiveShadow = true;
    g.add(outerMesh);

    // Twin slender brushed-brass trim fillets framing the front & back faces
    for (const sideZ of [-1, 1] as const) {
      const trim = new THREE.Mesh(
        isSectorGate ? shared.geos.ringTrimSector : shared.geos.ringTrimStd,
        shared.mats.brass,
      );
      trim.position.z = sideZ * (isSectorGate ? 0.54 : 0.42);
      g.add(trim);
    }

    // 8 antique brass clasps + sculpted rune-chevron pointers orbiting the rim
    const runePins: THREE.Object3D[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8;
      const cx = Math.cos(a) * radius;
      const cy = Math.sin(a) * radius;

      const clasp = new THREE.Mesh(shared.geos.ringClasp, shared.mats.brassAntique);
      clasp.position.set(cx, cy, 0);
      clasp.rotation.z = a + Math.PI * 0.5;
      g.add(clasp);

      const pin = new THREE.Mesh(shared.geos.runeChevron, glowMat);
      const pinDist = radius + (isSectorGate ? 1.15 : 0.96);
      pin.position.set(Math.cos(a) * pinDist, Math.sin(a) * pinDist, 0);
      pin.rotation.z = a - Math.PI * 0.5;
      pin.scale.setScalar(isSectorGate ? 1.12 : 0.92);
      g.add(pin);
      runePins.push(pin);
    }

    // Inner rotating antique-brass astrolabe gyro ring
    const innerGyro = new THREE.Group();
    const gyroR = isSectorGate ? RING_GYRO_SECTOR_R : RING_GYRO_STD_R;
    const gyroRing = new THREE.Mesh(
      isSectorGate ? shared.geos.ringGyroSector : shared.geos.ringGyroStd,
      shared.mats.brass,
    );
    innerGyro.add(gyroRing);

    const finOffset = gyroR - 0.36;
    for (let f = 0; f < 4; f++) {
      const a = f * Math.PI * 0.5;
      const fin = new THREE.Mesh(shared.geos.ringFin, shared.mats.brass);
      fin.position.set(Math.cos(a) * finOffset, Math.sin(a) * finOffset, 0);
      fin.rotation.z = a + Math.PI * 0.5;
      const jewel = new THREE.Mesh(shared.geos.shardPip, glowMat);
      jewel.position.set(0, -0.04, 0);
      jewel.scale.set(0.58, 1.35, 0.58);
      fin.add(jewel);
      innerGyro.add(fin);
    }
    g.add(innerGyro);

    // Sculpted curved silk tail-ribbons clasped onto upper/lower diagonal brass clasps
    const ringRibbons: AnimatedPennant[] = [];
    const ribbonAngles = isSectorGate
      ? [Math.PI * 0.25, Math.PI * 0.75, -Math.PI * 0.25, -Math.PI * 0.75]
      : [Math.PI * 0.25, Math.PI * 0.75];
    for (let i = 0; i < ribbonAngles.length; i++) {
      const ra = ribbonAngles[i];
      const mat = i % 2 === 0 ? shared.mats.pennantCrimson : shared.mats.pennantOchre;
      const seg0 = new THREE.Group();
      const sideOut = Math.cos(ra) >= 0 ? 1 : -1;
      seg0.position.set(Math.cos(ra) * (radius + 0.4), Math.sin(ra) * (radius + 0.4), 0.44);
      seg0.rotation.z = sideOut * (ra > 0 ? 0.28 : 0.20);

      const ferrule = new THREE.Mesh(shared.geos.ribbonClamp, shared.mats.brassAntique);
      seg0.add(ferrule);
      seg0.add(new THREE.Mesh(shared.geos.ribbonSeg0, mat));

      const seg1 = new THREE.Group();
      seg1.position.y = -3.18;
      seg1.add(new THREE.Mesh(shared.geos.ribbonSeg1, mat));
      seg0.add(seg1);

      g.add(seg0);
      ringRibbons.push({
        segments: [seg0, seg1],
        phase: randRange(rng, 0, Math.PI * 2),
        speed: randRange(rng, 3.0, 4.1),
        amp: randRange(rng, 0.14, 0.22),
      });
    }

    let gyro2: THREE.Object3D | null = null;
    if (isSectorGate) {
      const g2 = new THREE.Group();
      const ring2 = new THREE.Mesh(shared.geos.ringGyroInnerSector, glowMat);
      g2.add(ring2);
      g.add(g2);
      gyro2 = g2;

      const topFin = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brass);
      topFin.position.set(0, radius + 2.2, 0);
      topFin.scale.set(0.95, 1.38, 0.95);
      g.add(topFin);

      const botFin = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brass);
      botFin.position.set(0, -(radius + 2.2), 0);
      botFin.rotation.x = Math.PI;
      botFin.scale.set(0.95, 1.38, 0.95);
      g.add(botFin);
    }

    // Restrained thin golden-brass outer halo starting OUTSIDE the ring rim (opacity <= 0.42!)
    const passWaveMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#f7d06b'),
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    chunk.disposableMats.push(passWaveMat);

    const passWave = new THREE.Mesh(
      isSectorGate ? shared.geos.ringWaveSector : shared.geos.ringWaveStd,
      passWaveMat,
    );
    passWave.visible = false;
    g.add(passWave);

    chunk.group.add(g);

    const ring: WorldRing = {
      id: nextId++,
      pos: new THREE.Vector3(x, y, z),
      radius,
      passed: false,
      passAnim: 0,
      isSectorGate,
      mesh: g,
      innerGyro,
      glowMat,
      chunkIndex: chunk.index,
    };
    rings.push(ring);

    chunk.ringVisuals.push({
      ring,
      passWave,
      passWaveMat,
      runePins,
      gyro2,
      ribbons: ringRibbons,
      phase: randRange(rng, 0, Math.PI * 2),
    });

    return ring;
  }

  // -----------------------------------------------------------------------
  // Sculpted Relic Sun Shards (Beveled Fresnel Diamond-Prism + Filigree Gimbals)
  // -----------------------------------------------------------------------

  function addShard(chunk: ChunkData, x: number, y: number, z: number, phase: number): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const crystal = new THREE.Mesh(shared.geos.shardCore, shared.mats.shardCrystal);
    g.add(crystal);

    const gimbalOuter = new THREE.Mesh(shared.geos.shardGimbalOuter, shared.mats.brass);
    gimbalOuter.rotation.set(Math.PI * 0.36, 0.25, 0.2);
    g.add(gimbalOuter);

    const gimbalInner = new THREE.Mesh(shared.geos.shardGimbalInner, shared.mats.brassAntique);
    gimbalInner.rotation.set(-Math.PI * 0.28, 0.8, 0.45);
    g.add(gimbalInner);

    // 4 delicate brass equatorial compass pips orbiting the filigree outer ring
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI * 0.5;
      const pip = new THREE.Mesh(shared.geos.shardPip, shared.mats.brass);
      pip.position.set(Math.cos(a) * 1.18, Math.sin(a) * 1.18, 0);
      gimbalOuter.add(pip);
    }

    chunk.group.add(g);

    shards.push({
      id: nextId++,
      pos: new THREE.Vector3(x, y, z),
      baseY: y,
      phase,
      collected: false,
      magnetized: false,
      mesh: g,
      chunkIndex: chunk.index,
    });
  }

  function addShardArc(
    chunk: ChunkData,
    startX: number,
    startY: number,
    startZ: number,
    endX: number,
    endY: number,
    endZ: number,
    arcX: number,
    arcY: number,
    count: number,
  ): void {
    const gentleArcX = Math.abs(arcX) < 0.25 && count >= 4 ? 2.4 : arcX;
    for (let i = 0; i < count; i++) {
      const rawT = count === 1 ? 0.5 : i / (count - 1);
      // Slight gentle curve spacing keeps foreground/midground shards cleanly separated in perspective
      const t = lerp(rawT, rawT * rawT * (3 - 2 * rawT), 0.16);
      const lift = Math.sin(rawT * Math.PI);
      const sx = lerp(startX, endX, t) + gentleArcX * lift;
      const sy = lerp(startY, endY, t) + arcY * lift;
      const sz = lerp(startZ, endZ, rawT);
      addShard(chunk, sx, sy, sz, i * 0.65);
    }
  }

  // -----------------------------------------------------------------------
  // Continuous Helical Wind-Ribbon Thermals (NO Hula-Hoops or Toothpicks!)
  // -----------------------------------------------------------------------

  function addThermal(
    chunk: ChunkData,
    x: number,
    bottomY: number,
    topY: number,
    z: number,
    radius: number,
    rng: Rng,
  ): void {
    const height = Math.max(28, topY - bottomY);
    const midY = (bottomY + topY) * 0.5;

    const g = new THREE.Group();
    g.position.set(x, midY, z);

    // Whisper-soft translucent inner air column
    const core = new THREE.Mesh(shared.geos.thermalCoreCyl, shared.mats.thermalCore);
    core.scale.set(radius * 0.72, height, radius * 0.72);
    g.add(core);

    // 3 continuous swirling helical wind ribbons rising skyward
    const ribbonCount = 3;
    for (let i = 0; i < ribbonCount; i++) {
      const rGeo = createHelicalRibbonGeo(
        radius * randRange(rng, 0.76, 1.02),
        height,
        randRange(rng, 2.2, 2.9),
        randRange(rng, 2.2, 3.3),
        (i * Math.PI * 2) / ribbonCount,
      );
      chunk.disposableGeos.push(rGeo);
      const ribbon = new THREE.Mesh(rGeo, shared.mats.thermalRibbon);
      g.add(ribbon);
    }

    // Soft seafoam-gold base swirl mist at bottom of updraft
    const baseMist = new THREE.Mesh(shared.geos.thermalBaseDisc, shared.mats.thermalBaseMist);
    baseMist.position.y = -height * 0.48;
    baseMist.scale.setScalar(radius * 1.45);
    g.add(baseMist);

    const upperMist = new THREE.Mesh(shared.geos.thermalBaseDisc, shared.mats.thermalBaseMist);
    upperMist.position.y = height * 0.42;
    upperMist.scale.setScalar(radius * 1.15);
    g.add(upperMist);

    chunk.group.add(g);

    const thermal: WorldThermal = {
      id: nextId++,
      pos: new THREE.Vector3(x, midY, z),
      bottomY,
      topY,
      radius,
      mesh: g,
      chunkIndex: chunk.index,
    };
    thermals.push(thermal);
  }

  // -----------------------------------------------------------------------
  // Sky-Mines / Storm Buoys
  // -----------------------------------------------------------------------

  function addMine(chunk: ChunkData, x: number, y: number, z: number, rng: Rng): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const body = new THREE.Group();
    body.add(new THREE.Mesh(shared.geos.mineCore, shared.mats.mineIron));

    const bandH = new THREE.Mesh(shared.geos.mineBand, shared.mats.brass);
    bandH.rotation.x = Math.PI * 0.5;
    body.add(bandH);
    body.add(new THREE.Mesh(shared.geos.mineBand, shared.mats.brass));

    const dirs: [number, number, number][] = [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
      [0.707, 0.707, 0],
      [-0.707, 0.707, 0],
      [0.707, -0.707, 0],
      [-0.707, -0.707, 0],
    ];
    const up = new THREE.Vector3(0, 1, 0);
    const dirVec = new THREE.Vector3();
    for (let i = 0; i < dirs.length; i++) {
      const [dx, dy, dz] = dirs[i];
      dirVec.set(dx, dy, dz).normalize();
      const spike = new THREE.Mesh(shared.geos.mineSpike, shared.mats.mineCoral);
      spike.position.copy(dirVec).multiplyScalar(2.85);
      spike.quaternion.setFromUnitVectors(up, dirVec);
      body.add(spike);
    }
    g.add(body);

    const warnMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#ff6b4a'),
      transparent: true,
      opacity: 0.4,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    chunk.disposableMats.push(warnMat);

    const warnRing = new THREE.Mesh(shared.geos.mineWarn, warnMat);
    g.add(warnRing);

    chunk.group.add(g);

    const mine: WorldMine = {
      id: nextId++,
      pos: new THREE.Vector3(x, y, z),
      radius: 3.1,
      destroyed: false,
      mesh: g,
      chunkIndex: chunk.index,
    };
    mines.push(mine);

    chunk.mineVisuals.push({
      mine,
      body,
      warnRing,
      warnMat,
      baseY: y,
      phase: randRange(rng, 0, Math.PI * 2),
    });
  }

  // -----------------------------------------------------------------------
  // Upgraded Architectural Kits (ExtrudeGeometry Vaults & Fluted Bastions)
  // -----------------------------------------------------------------------

  /**
   * Builds a monumental triumphal stone arch with beveled ExtrudeGeometry vault,
   * inner archivolt molding, recessed frieze band, dentil cornice blocks,
   * gilded brass sunburst keystone medallion, tapered cliff-seated stone corbel buttresses,
   * pier-anchored pennants, and eyelet-mounted catenary garlands.
   */
  function addMonumentArch(
    chunk: ChunkData,
    cx: number,
    cy: number,
    cz: number,
    spanHalf: number,
    deckHeightAboveCenter: number,
    archThickness: number,
    cliffTopWorldY: number,
    withPennants: boolean,
    rng: Rng,
  ): void {
    const g = new THREE.Group();
    g.position.set(cx, cy, cz);

    const springY = 5.5;
    const archRise = Math.max(12, deckHeightAboveCenter - springY - 2.0);
    const innerClearHalf = spanHalf - archThickness * 0.5;
    const outerHalf = spanHalf + archThickness * 0.5 + 1.8;
    const vaultDepth = archThickness * 1.18;
    const vaultFrontZ = vaultDepth * 0.5 + 0.28; // matches ExtrudeGeometry bevelThickness: 0.28

    // 1. Real ExtrudeGeometry beveled stone arch spandrel vault overhead
    const vaultGeo = createArchSpandrelGeo(
      innerClearHalf,
      archRise,
      outerHalf,
      archRise + 5.2,
      vaultDepth,
    );
    chunk.disposableGeos.push(vaultGeo);
    const vault = new THREE.Mesh(vaultGeo, shared.mats.marble);
    vault.position.y = springY;
    vault.castShadow = true;
    vault.receiveShadow = true;
    g.add(vault);

    // 1b. Beveled inner archivolt trim curve framing both front & back vault faces
    const avShape = new THREE.Shape();
    const avOuterX = innerClearHalf + 1.38;
    const avOuterY = archRise + 1.38;
    const avSegs = 24;
    for (let i = 0; i <= avSegs; i++) {
      const a = Math.PI - (i / avSegs) * Math.PI;
      const px = Math.cos(a) * avOuterX;
      const py = Math.sin(a) * avOuterY;
      if (i === 0) avShape.moveTo(px, py);
      else avShape.lineTo(px, py);
    }
    for (let i = avSegs; i >= 0; i--) {
      const a = Math.PI - (i / avSegs) * Math.PI;
      avShape.lineTo(Math.cos(a) * innerClearHalf, Math.sin(a) * archRise);
    }
    avShape.closePath();

    const archivoltGeo = new THREE.ExtrudeGeometry(avShape, {
      depth: 0.42,
      bevelEnabled: true,
      bevelThickness: 0.14,
      bevelSize: 0.12,
      bevelSegments: 2,
    });
    chunk.disposableGeos.push(archivoltGeo);
    for (const fz of [-1, 1] as const) {
      const avMesh = new THREE.Mesh(archivoltGeo, shared.mats.marble);
      avMesh.position.set(0, springY, fz > 0 ? vaultFrontZ - 0.1 : -vaultFrontZ - 0.32);
      avMesh.receiveShadow = true;
      g.add(avMesh);
    }

    // 2. Sculpted gilded keystone at apex + recessed brass voussoir accents
    const keystoneY = springY + archRise + 1.35;
    const keystone = new THREE.Mesh(shared.geos.unitBox, shared.mats.brass);
    keystone.scale.set(3.4, 4.4, vaultDepth + 0.95);
    keystone.position.set(0, keystoneY, 0);
    g.add(keystone);

    const vCount = 9;
    for (let i = 0; i < vCount; i++) {
      if (i === 4) continue;
      const t = i / (vCount - 1);
      const ang = lerp(Math.PI * 0.14, Math.PI * 0.86, t);
      const vx = Math.cos(ang) * (innerClearHalf + 0.9);
      const vy = springY + Math.sin(ang) * (archRise + 0.78);
      const trim = new THREE.Mesh(shared.geos.unitBox, shared.mats.brassAntique);
      trim.scale.set(1.05, 1.95, vaultDepth + 0.68);
      trim.position.set(vx, vy, 0);
      trim.rotation.z = ang - Math.PI * 0.5;
      g.add(trim);
    }

    // 2b. Gilded brass sunburst medallion crest mounted over the keystone (front & back!)
    const medCollarGeo = new THREE.TorusGeometry(1.72, 0.2, 8, 22);
    const medDiscGeo = new THREE.CylinderGeometry(1.48, 1.56, 0.36, 18);
    const medRayGeo = new THREE.ConeGeometry(0.28, 1.32, 4);
    medDiscGeo.rotateX(Math.PI * 0.5);
    chunk.disposableGeos.push(medCollarGeo, medDiscGeo, medRayGeo);

    for (const fz of [-1, 1] as const) {
      const crest = new THREE.Group();
      crest.position.set(0, keystoneY + 0.35, fz * (vaultFrontZ + 0.42));

      const collar = new THREE.Mesh(medCollarGeo, shared.mats.marble);
      crest.add(collar);

      const disc = new THREE.Mesh(medDiscGeo, shared.mats.brass);
      crest.add(disc);

      const rayCount = 12;
      for (let ri = 0; ri < rayCount; ri++) {
        const ra = (ri / rayCount) * Math.PI * 2;
        const isLong = ri % 2 === 0;
        const ray = new THREE.Mesh(medRayGeo, shared.mats.brass);
        const rDist = isLong ? 2.15 : 1.88;
        ray.position.set(Math.cos(ra) * rDist, Math.sin(ra) * rDist, fz * 0.04);
        ray.rotation.z = ra - Math.PI * 0.5;
        ray.scale.set(isLong ? 1.0 : 0.78, isLong ? 1.15 : 0.72, 0.65);
        crest.add(ray);
      }

      const boss = new THREE.Mesh(shared.geos.shardPip, shared.mats.brass);
      boss.scale.set(2.4, 2.4, 1.3);
      boss.position.z = fz * 0.22;
      crest.add(boss);

      g.add(crest);
    }

    // 3. Fluted piers tapered inward into flanking karst cliffs + angled rock buttress collars
    const localCliffTopY = cliffTopWorldY - cy;
    const pierTopY = springY + 0.4;
    const upperPierBotY = localCliffTopY - 1.2;
    const upperPierVisH = Math.max(6.5, pierTopY - upperPierBotY);
    const upperPierH = Math.max(6.5, pierTopY - (localCliffTopY + 0.15));

    // Shared continuous battered masonry abutment (local +X points deep into the flanking cliff)
    const footDepth = vaultDepth + 1.35;
    const footShape = new THREE.Shape();
    footShape.moveTo(-2.1, 0.9);
    footShape.lineTo(5.8, 0.9);
    footShape.lineTo(14.5, -0.35);
    footShape.lineTo(19.5, -14.8);
    footShape.lineTo(8.8, -14.8);
    footShape.lineTo(4.0, -7.8);
    footShape.lineTo(-0.8, -1.6);
    footShape.closePath();
    const footGeo = new THREE.ExtrudeGeometry(footShape, {
      depth: footDepth,
      bevelEnabled: true,
      bevelThickness: 0.22,
      bevelSize: 0.16,
      bevelSegments: 2,
    });
    footGeo.translate(0, 0, -footDepth * 0.5);
    sanitizeGeo(footGeo);
    chunk.disposableGeos.push(footGeo);

    // Broad continuous sloped limestone bedrock abutment wedge fusing seamlessly into the karst cliff mass
    const rockDepth = vaultDepth + 4.8;
    const rockShape = new THREE.Shape();
    rockShape.moveTo(-1.85, 0.22);
    rockShape.lineTo(5.2, 0.15);
    rockShape.lineTo(14.0, -0.55);
    rockShape.lineTo(22.5, -1.4);
    rockShape.lineTo(22.5, -20.5);
    rockShape.lineTo(10.8, -20.5);
    rockShape.lineTo(5.8, -12.6);
    rockShape.lineTo(1.8, -5.8);
    rockShape.lineTo(-1.35, -1.2);
    rockShape.closePath();
    const rockAbutmentGeo = new THREE.ExtrudeGeometry(rockShape, {
      depth: rockDepth,
      bevelEnabled: true,
      bevelThickness: 0.45,
      bevelSize: 0.35,
      bevelSegments: 3,
      curveSegments: 8,
    });
    rockAbutmentGeo.translate(0, 0, -rockDepth * 0.5);
    {
      const rPos = rockAbutmentGeo.attributes.position as THREE.BufferAttribute;
      const rCols = new Float32Array(rPos.count * 3);
      const cUnder = new THREE.Color('#7f7a85');
      const cLower = new THREE.Color('#ab9079');
      const cMidWarm = new THREE.Color('#d8b691');
      const cShelf = new THREE.Color('#efe0c5');
      const cTopMoss = new THREE.Color('#b6bc8d');
      const tmp = new THREE.Color();
      const strataSeed = Math.floor(cx * 13 + cz * 7 + 419);

      for (let vi = 0; vi < rPos.count; vi++) {
        let vx = rPos.getX(vi);
        const vy = rPos.getY(vi);
        let vz = rPos.getZ(vi);
        const t = clamp((vy + 20.5) / 20.72, 0, 1);
        const depthIn = clamp(vx / 14.0, 0, 1);
        // Flare wider in Z as the wedge recedes into the curved cliff, and hug the elliptical wall
        vz *= 1.0 + depthIn * 0.52;
        vx += vz * vz * 0.028;
        // Subtle karst strata relief without breaking the clean continuous abutment silhouette
        const nStrata = fbm3D(vx * 0.14, vy * 0.22, vz * 0.14, 2, strataSeed);
        const shelf = Math.sin(t * Math.PI * 4.2) * 0.18 * (1.0 - smoothstep(0.84, 1.0, t));
        vx += (nStrata * 0.32 - shelf) * (1.0 - smoothstep(0.88, 1.0, t));
        rPos.setXYZ(vi, vx, vy, vz);

        if (t < 0.28) {
          tmp.copy(cUnder).lerp(cLower, t / 0.28);
        } else if (t < 0.82) {
          const band = 0.5 + 0.5 * Math.sin(t * Math.PI * 8.4 + nStrata * 1.8);
          tmp.copy(cLower).lerp(cMidWarm, clamp((t - 0.28) / 0.48, 0, 1));
          tmp.lerp(cShelf, band * 0.36);
        } else if (t < 0.96) {
          tmp.copy(cMidWarm).lerp(cShelf, (t - 0.82) / 0.14);
        } else {
          tmp.copy(cShelf).lerp(cTopMoss, 0.32);
        }
        rCols[vi * 3] = tmp.r;
        rCols[vi * 3 + 1] = tmp.g;
        rCols[vi * 3 + 2] = tmp.b;
      }
      rockAbutmentGeo.setAttribute('color', new THREE.BufferAttribute(rCols, 3));
      rockAbutmentGeo.computeVertexNormals();
      sanitizeGeo(rockAbutmentGeo);
    }
    chunk.disposableGeos.push(rockAbutmentGeo);

    for (const side of [-1, 1] as const) {
      const px = side * spanHalf;
      // Primary visible upper pier stopping cleanly at the cliff lip abutment
      const pier = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
      pier.scale.set(archThickness + 0.8, upperPierVisH, vaultDepth);
      pier.position.set(px + side * 0.4, upperPierBotY + upperPierVisH * 0.5, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      g.add(pier);

      // Continuous battered masonry abutment sweeping deep inside the cliff core
      const footing = new THREE.Mesh(footGeo, shared.mats.marble);
      footing.position.set(px, localCliffTopY, 0);
      footing.rotation.y = side < 0 ? Math.PI : 0;
      footing.castShadow = true;
      footing.receiveShadow = true;
      g.add(footing);

      // Continuous curved limestone bedrock buttress cradling the pier abutment into solid karst rock
      const rockAbutment = new THREE.Mesh(rockAbutmentGeo, shared.mats.limestoneStrata);
      rockAbutment.position.set(px, localCliffTopY, 0);
      rockAbutment.rotation.y = side < 0 ? Math.PI : 0;
      rockAbutment.castShadow = true;
      rockAbutment.receiveShadow = true;
      g.add(rockAbutment);

      // Engaged fluted half-columns framing front & back faces of the visible upper pier
      for (const fz of [-1, 1] as const) {
        const pilaster = new THREE.Mesh(shared.geos.columnShaft, shared.mats.marble);
        pilaster.scale.set(1.0, upperPierH * 0.88, 1.0);
        pilaster.position.set(px, localCliffTopY + 0.15 + upperPierH * 0.5, fz * (vaultDepth * 0.5));
        g.add(pilaster);
      }

      // Stepped molded cornice capital at arch springline
      const cap = new THREE.Mesh(shared.geos.unitBox, shared.mats.brassAntique);
      cap.scale.set(archThickness + 1.8, 1.15, vaultDepth + 1.05);
      cap.position.set(px, springY, 0);
      g.add(cap);

      // Upper molded cliff-lip plinth collar + brass water-table trim
      const plinth = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
      plinth.scale.set(archThickness + 5.0, 1.85, vaultDepth + 1.7);
      plinth.position.set(px + side * 2.2, localCliffTopY + 0.9, 0);
      plinth.receiveShadow = true;
      plinth.castShadow = true;
      g.add(plinth);

      const plinthTrim = new THREE.Mesh(shared.geos.unitBox, shared.mats.brassAntique);
      plinthTrim.scale.set(archThickness + 5.4, 0.48, vaultDepth + 2.0);
      plinthTrim.position.set(px + side * 2.2, localCliffTopY + 1.85, 0);
      g.add(plinthTrim);

      // Subtle bronze haunch molding tying the battered masonry shoulder into the limestone abutment
      const haunchBand = new THREE.Mesh(shared.geos.unitBox, shared.mats.brassAntique);
      haunchBand.scale.set(8.2, 0.36, footDepth + 0.38);
      haunchBand.position.set(px + side * 2.4, localCliffTopY - 0.02, 0);
      g.add(haunchBand);

      addCollider(
        chunk.index,
        'box',
        cx + px,
        cy + localCliffTopY + upperPierH * 0.5,
        cz,
        archThickness * 0.55,
        'arch',
        undefined,
        new THREE.Vector3(archThickness * 0.52, upperPierH * 0.5, vaultDepth * 0.48),
      );
    }

    // 4. Forehead relief: recessed horizontal frieze molding band + dentil cornice blocks + entablature
    const lintelW = outerHalf * 2 + 2.4;
    const lintelY = springY + archRise + 5.2;

    // Lower & upper projecting frieze rails framing recessed horizontal forehead band (front & back)
    const friezeY = lintelY - 1.35;
    const friezeBandW = outerHalf * 2 - 0.8;
    for (const fz of [-1, 1] as const) {
      const zSurf = fz * vaultFrontZ;
      const lowerRail = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
      lowerRail.scale.set(friezeBandW, 0.42, 0.48);
      lowerRail.position.set(0, friezeY - 0.85, zSurf + fz * 0.18);
      g.add(lowerRail);

      const upperRail = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
      upperRail.scale.set(friezeBandW, 0.46, 0.56);
      upperRail.position.set(0, friezeY + 0.85, zSurf + fz * 0.22);
      g.add(upperRail);

      const friezeStrip = new THREE.Mesh(shared.geos.unitBox, shared.mats.brassAntique);
      friezeStrip.scale.set(friezeBandW - 1.4, 0.58, 0.16);
      friezeStrip.position.set(0, friezeY, zSurf + fz * 0.04);
      g.add(friezeStrip);

      // Projecting dentil cornice blocks marching crisply underneath the entablature lintel
      const dentilCount = 21;
      for (let d = 0; d < dentilCount; d++) {
        const dt = d / (dentilCount - 1);
        const dx = lerp(-outerHalf + 0.6, outerHalf - 0.6, dt);
        if (Math.abs(dx) < 2.2) continue; // leave clean room around keystone crest
        const dentil = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
        dentil.scale.set(1.15, 0.72, 0.62);
        dentil.position.set(dx, lintelY - 0.26, zSurf + fz * 0.34);
        dentil.castShadow = true;
        g.add(dentil);
      }
    }

    const lintel = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
    lintel.scale.set(lintelW, 2.2, vaultDepth + 1.45);
    lintel.position.set(0, lintelY + 1.0, 0);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    g.add(lintel);

    const roofTrim = new THREE.Mesh(shared.geos.unitBox, shared.mats.terracotta);
    roofTrim.scale.set(lintelW + 1.6, 1.35, vaultDepth + 2.05);
    roofTrim.position.set(0, lintelY + 2.65, 0);
    g.add(roofTrim);

    // Finial obelisks crowning arch piers
    for (const side of [-1, 1] as const) {
      const fin = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brass);
      fin.position.set(side * spanHalf, lintelY + 4.35, 0);
      fin.scale.set(1.15, 1.5, 1.15);
      g.add(fin);
    }

    addCollider(
      chunk.index,
      'box',
      cx,
      cy + lintelY,
      cz,
      lintelW * 0.5,
      'arch',
      undefined,
      new THREE.Vector3(lintelW * 0.48, 2.8, archThickness * 0.65),
    );

    chunk.group.add(g);

    if (withPennants) {
      // Visible brass eyelet brackets bolted into solid stone spandrel & keystone sides
      const eyeletGeo = new THREE.TorusGeometry(0.32, 0.1, 6, 12);
      chunk.disposableGeos.push(eyeletGeo);
      const anchorZLocal = vaultFrontZ + 0.18;

      const mountEyelet = (lx: number, ly: number): THREE.Vector3 => {
        const plate = new THREE.Mesh(shared.geos.unitBox, shared.mats.brassAntique);
        plate.scale.set(0.55, 0.55, 0.36);
        plate.position.set(lx, ly, vaultFrontZ + 0.04);
        g.add(plate);

        const ring = new THREE.Mesh(eyeletGeo, shared.mats.brass);
        ring.position.set(lx, ly, anchorZLocal);
        ring.rotation.y = Math.PI * 0.5;
        g.add(ring);

        return new THREE.Vector3(cx + lx, cy + ly, cz + anchorZLocal);
      };

      // Catenary banner garlands cleanly anchored between solid pier shoulders & keystone sides
      const leftOuter = mountEyelet(-spanHalf, springY + archRise + 1.45);
      const leftInner = mountEyelet(-2.1, springY + archRise + 2.25);
      addBannerGarland(chunk, leftOuter, leftInner, 1.85, 5, rng);

      const rightInner = mountEyelet(2.1, springY + archRise + 2.25);
      const rightOuter = mountEyelet(spanHalf, springY + archRise + 1.45);
      addBannerGarland(chunk, rightInner, rightOuter, 1.85, 5, rng);

      // Subdivided billowing cloth banners mounted on brass crossbars with gold finials & woven hem trim
      const bannerXOff = innerClearHalf + 3.45;
      const bannerYLocal = springY + archRise - 0.85;
      const bannerZWorld = cz + vaultFrontZ + 0.86;
      for (const side of [-1, 1] as const) {
        const lx = side * bannerXOff;
        // Two visible brass wall-bracket struts bolting the crossbar to the solid stone pier face
        for (const strutOff of [-1.1, 1.1]) {
          const strut = new THREE.Mesh(shared.geos.unitBox, shared.mats.brassAntique);
          strut.scale.set(0.24, 0.24, 0.96);
          strut.position.set(lx + strutOff, bannerYLocal, vaultFrontZ + 0.42);
          g.add(strut);
        }
        addArchBanner(chunk, cx + lx, cy + bannerYLocal, bannerZWorld, 1.28, true, rng);
      }
    }
  }

  /**
   * Builds a multi-arch sculpted stone aqueduct bridge spanning between two cliff shoulders
   * (ZERO dangling piers — abutments anchor deep into flanking rock terraces!).
   */
  function addHangingBridge(
    chunk: ChunkData,
    cx: number,
    cy: number,
    cz: number,
    halfSpan: number,
    deckOffsetY: number,
    cliffTopWorldY: number,
    rng: Rng,
  ): void {
    const deckY = cy + deckOffsetY;
    const deckDepth = 7.8;
    const totalW = halfSpan * 2 + 28; // extends squarely onto both flanking cliff tops!

    // Real arched stone spandrel spanning clear over the flight path
    const archRise = 10.5;
    const spandrelGeo = createArchSpandrelGeo(halfSpan - 12, archRise, halfSpan + 10, archRise + 3.8, deckDepth);
    chunk.disposableGeos.push(spandrelGeo);
    const spandrel = new THREE.Mesh(spandrelGeo, shared.mats.marble);
    spandrel.position.set(cx, deckY - archRise - 1.6, cz);
    spandrel.castShadow = true;
    spandrel.receiveShadow = true;
    chunk.group.add(spandrel);

    // Flat paved bridge roadway running into both cliff meadows
    const deck = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
    deck.scale.set(totalW, 2.2, deckDepth + 0.8);
    deck.position.set(cx, deckY + 1.9, cz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    chunk.group.add(deck);

    // Terracotta parapet rails & stone balustrade posts
    for (const sz of [-1, 1] as const) {
      const rail = new THREE.Mesh(shared.geos.unitBox, shared.mats.terracotta);
      rail.scale.set(totalW + 0.8, 1.0, 0.88);
      rail.position.set(cx, deckY + 4.3, cz + sz * (deckDepth * 0.5 - 0.25));
      chunk.group.add(rail);

      for (let p = -5; p <= 5; p++) {
        const post = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
        post.scale.set(1.15, 2.3, 1.15);
        post.position.set(cx + p * (totalW / 10.4), deckY + 3.9, cz + sz * (deckDepth * 0.5 - 0.25));
        chunk.group.add(post);
      }
    }

    // Solid abutment piers rooted DEEP into both cliff shoulders (NO hanging floating legs!)
    const pierBottom = cliffTopWorldY - 12.0;
    const pierTop = deckY + 0.8;
    const pierH = Math.max(10, pierTop - pierBottom);
    for (const side of [-1, 1] as const) {
      const abutX = cx + side * (halfSpan + 2.0);
      const abut = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
      abut.scale.set(18, pierH, deckDepth + 3.2);
      abut.position.set(abutX, pierBottom + pierH * 0.5, cz);
      abut.receiveShadow = true;
      chunk.group.add(abut);

      // Gatehouse turret piers framing bridge entries on each cliff
      const turret = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
      turret.scale.set(4.4, 9.2, deckDepth + 2.6);
      turret.position.set(cx + side * (halfSpan - 1.5), deckY + 5.6, cz);
      turret.castShadow = true;
      chunk.group.add(turret);

      const tRoof = new THREE.Mesh(shared.geos.windmillRoof, shared.mats.terracotta);
      tRoof.scale.set(1.05, 1.05, 1.05);
      tRoof.position.set(cx + side * (halfSpan - 1.5), deckY + 11.7, cz);
      chunk.group.add(tRoof);

      addCollider(
        chunk.index,
        'box',
        cx + side * (halfSpan - 1.5),
        deckY - 2,
        cz,
        6,
        'bridge',
        undefined,
        new THREE.Vector3(6.0, 12.0, deckDepth * 0.55),
      );
    }

    // Bridge deck collider — leaves wide-open sky underneath!
    addCollider(
      chunk.index,
      'box',
      cx,
      deckY + 1.5,
      cz,
      halfSpan,
      'bridge',
      undefined,
      new THREE.Vector3(totalW * 0.5, 2.2, deckDepth * 0.5),
    );

    // Gentle catenary banner garlands draped beneath the bridge shoulders
    for (const side of [-1, 1] as const) {
      addPennant(chunk, cx + side * 14.5, deckY + 1.0, cz + deckDepth * 0.58, 1.75, true, rng);
      addBannerGarland(
        chunk,
        new THREE.Vector3(cx + side * (halfSpan - 10), deckY + 0.2, cz + deckDepth * 0.52),
        new THREE.Vector3(cx + side * 12, deckY + 0.4, cz + deckDepth * 0.52),
        2.8,
        4,
        rng,
      );
    }
  }

  // -----------------------------------------------------------------------
  // Layered Sea-Stacks & Floating Karst Needle Spires
  // -----------------------------------------------------------------------

  function addKarstSpire(
    chunk: ChunkData,
    x: number,
    topY: number,
    z: number,
    radius: number,
    rng: Rng,
    groundedToSea: boolean,
    floatingHeight?: number,
  ): void {
    const seed = Math.floor(rng() * 10000);
    const bottomY = groundedToSea ? WORLD_CONSTANTS.OCEAN_Y - 6.0 : topY - (floatingHeight ?? 48);
    const height = Math.max(24, topY - bottomY);
    const midY = (topY + bottomY) * 0.5;

    const geo = createSpireGeo(radius, height, seed, groundedToSea);
    chunk.disposableGeos.push(geo);

    const g = new THREE.Group();
    g.position.set(x, midY, z);

    const rock = new THREE.Mesh(geo, shared.mats.limestoneStrata);
    rock.castShadow = true;
    rock.receiveShadow = true;
    g.add(rock);

    // Occasional secondary bonded shoulder sea-stack for layered Mediterranean drama
    if (groundedToSea && rng() > 0.35) {
      const subH = height * randRange(rng, 0.42, 0.68);
      const subR = radius * randRange(rng, 0.45, 0.7);
      const subGeo = createSpireGeo(subR, subH, seed + 55, true);
      chunk.disposableGeos.push(subGeo);
      const subMesh = new THREE.Mesh(subGeo, shared.mats.limestoneStrata);
      const sa = randRange(rng, 0, Math.PI * 2);
      subMesh.position.set(Math.cos(sa) * radius * 0.9, -(height - subH) * 0.5, Math.sin(sa) * radius * 0.9);
      g.add(subMesh);
    }

    // Grounded sea-stacks receive animated white seafoam surf ring right at OCEAN_Y!
    if (groundedToSea) {
      const surf = new THREE.Mesh(shared.geos.surfRingDisc, shared.mats.surfRing);
      surf.position.set(0, WORLD_CONSTANTS.OCEAN_Y - midY + 0.28, 0);
      surf.scale.setScalar(radius * 2.95);
      g.add(surf);
    }

    // Projecting limestone shelf ledges & compact rounded moss tufts tucked safely inside the cliff rim
    const shelfCount = 2;
    for (let s = 0; s < shelfCount; s++) {
      const sa = randRange(rng, 0, Math.PI * 2);
      const tShelf = randRange(rng, 0.68, 0.86);
      const sY = (tShelf - 0.5) * height;
      const lean = sampleSpireLean(seed, radius, tShelf, groundedToSea);
      const localR = radius * sampleSpireBulge(tShelf, seed, groundedToSea);
      const sRad = radius * randRange(rng, 0.42, 0.58);
      // Embed ledge root deeply inside the leaned spire body so it reads as a carved rock terrace
      const lx = lean.x + Math.cos(sa) * localR * 0.18;
      const lz = lean.z + Math.sin(sa) * localR * 0.18;
      const ledge = new THREE.Mesh(shared.geos.boulder, shared.mats.limestoneStrata);
      ledge.position.set(lx, sY, lz);
      ledge.scale.set(sRad * 0.72, sRad * 0.42, sRad * 0.64);
      ledge.rotation.set(randRange(rng, -0.04, 0.04), sa, randRange(rng, -0.04, 0.04));
      g.add(ledge);

      // Compact rounded moss tuft (pineLobe base radii: 1.28, 0.48, 1.24) seated squarely atop the shelf
      const mx = lean.x + Math.cos(sa) * localR * 0.14;
      const mz = lean.z + Math.sin(sa) * localR * 0.14;
      const mossCap = new THREE.Mesh(shared.geos.pineLobe, shared.mats.foliageLight);
      mossCap.position.set(mx, sY + sRad * 0.24, mz);
      mossCap.scale.set(sRad * 0.28, sRad * 0.42, sRad * 0.25);
      g.add(mossCap);
    }

    // Compact mossy terrace cushion tucked safely inside the leaned faceted mesa crown
    const crownLean = sampleSpireLean(seed, radius, 0.96, groundedToSea);
    const crownR = radius * sampleSpireBulge(0.96, seed, groundedToSea);
    const crownMoss = new THREE.Mesh(shared.geos.pineLobe, shared.mats.foliageMid);
    crownMoss.position.set(crownLean.x, height * 0.478, crownLean.z);
    crownMoss.scale.set(crownR * 0.44, radius * 0.46, crownR * 0.41);
    g.add(crownMoss);

    // Sparse hardy Mediterranean cypress rooted firmly inside the leaned mossy mesa crown
    if (rng() > 0.45) {
      addCypress(
        chunk,
        g,
        crownLean.x + randRange(rng, -crownR * 0.18, crownR * 0.18),
        height * 0.468,
        crownLean.z + randRange(rng, -crownR * 0.18, crownR * 0.18),
        randRange(rng, 0.68, 1.05),
        rng,
      );
    }

    chunk.group.add(g);

    addCollider(chunk.index, 'cylinder', x + crownLean.x * 0.4, midY + height * 0.12, z + crownLean.z * 0.4, radius * 0.86, 'spire', height * 0.42);
  }

  // -----------------------------------------------------------------------
  // Scenic Outer Islands (Villages, Waterfalls, Sea-Stacks & Ruins)
  // -----------------------------------------------------------------------

  function addScenicOuterIslands(chunk: ChunkData, zCenter: number, midX: number, midY: number, rng: Rng): void {
    const count = 4;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = randRange(rng, 82, 178);
      const sx = clamp(midX + side * dist, -210, 210);
      const sz = zCenter + randRange(rng, -L * 0.44, L * 0.44);
      const sy = clamp(midY + randRange(rng, -32, 42), WORLD_CONSTANTS.OCEAN_Y + 38, WORLD_CONSTANTS.CEILING_Y - 14);
      const rx = randRange(rng, 18, 36);
      const rz = randRange(rng, 16, 34);
      const depth = randRange(rng, 28, 58);

      const ornament = rng();
      const island = addSculptedIsland(
        chunk,
        sx,
        sy,
        sz,
        rx,
        rz,
        depth,
        rng,
        Math.abs(sx) - rx * 0.85 < WORLD_CONSTANTS.BOUNDARY_X,
        Math.floor(randRange(rng, 3, 7)),
        true,
        {
          withVillage: ornament > 0.62 && rx > 21,
          villageYaw: side < 0 ? 0.8 : -0.8,
          withWaterfallAngle: ornament < 0.34 ? (side < 0 ? 0 : Math.PI) : undefined,
        },
      );

      if (ornament >= 0.34 && ornament <= 0.48 && rx > 22) {
        addWindmill(chunk, island, randRange(rng, -4, 4), 1.4, randRange(rng, -4, 4), randRange(rng, -0.8, 0.8), rng);
      } else if (ornament > 0.48 && ornament <= 0.62) {
        addObelisk(island, randRange(rng, -3, 3), 1.2, randRange(rng, -3, 3), randRange(rng, 11, 18), chunk.index, false);
      }
    }

    // Extra distant grounded sea-stack anchoring horizon depth
    const sSide = rng() > 0.5 ? 1 : -1;
    addKarstSpire(
      chunk,
      clamp(midX + sSide * randRange(rng, 72, 138), -190, 190),
      midY + randRange(rng, -6, 26),
      zCenter + randRange(rng, -L * 0.4, L * 0.4),
      randRange(rng, 7.5, 11.5),
      rng,
      true,
    );
  }

  // -----------------------------------------------------------------------
  // Corridor Spline & Chunk Assembly
  // -----------------------------------------------------------------------

  function createCurveForChunk(chunkIndex: number, rng: Rng): CorridorCurve {
    const zCenter = -chunkIndex * L;
    const zEntry = zCenter + L * 0.5;
    const zExit = zCenter - L * 0.5;

    let p0x = prevExitX;
    let p0y = prevExitY;
    let m0x = prevExitSlopeX;
    let m0y = prevExitSlopeY;

    let p1x: number;
    let p1y: number;
    let m1x: number;
    let m1y: number;

    if (chunkIndex === 0) {
      p0x = 0;
      p0y = 16;
      m0x = 0;
      m0y = 0;
      p1x = 0;
      p1y = 18;
      m1x = 6;
      m1y = 3;
    } else {
      // Sweeping banking S-curve meanders (+-88m X, +-26m Y across chunks!)
      const targetRangeX = 88;
      const swayDir = chunkIndex % 2 === 1 ? (rng() > 0.25 ? 1 : -1) : -Math.sign(p0x || 1);
      const lateralJump = randRange(rng, 42, 76) * swayDir;
      p1x = clamp(p0x + lateralJump, -targetRangeX, targetRangeX);
      const verticalCenter = 24;
      const verticalSwing = Math.sin(chunkIndex * 1.15) * 16 + randRange(rng, -10, 10);
      p1y = clamp(verticalCenter + verticalSwing, 6, 56);
      m1x = randRange(rng, -38, 38) + swayDir * 14;
      m1y = clamp((verticalCenter - p1y) * 0.45 + randRange(rng, -12, 12), -18, 18);
    }

    prevExitX = p1x;
    prevExitY = p1y;
    prevExitSlopeX = m1x;
    prevExitSlopeY = m1y;

    return { chunkIndex, zEntry, zExit, p0x, p0y, p1x, p1y, m0x, m0y, m1x, m1y };
  }

  function pickArchetype(chunkIndex: number, rng: Rng): Archetype {
    if (chunkIndex === 0) return 0; // Hero Twin Arch Canyon cinema-poster intro!
    if (chunkIndex > 0 && chunkIndex % WORLD_CONSTANTS.RINGS_PER_SECTOR === 0) return 4;
    const cycle: Archetype[] = [0, 1, 2, 3, 4];
    const base = cycle[chunkIndex % cycle.length];
    if (rng() > 0.72) {
      return cycle[Math.floor(rng() * 4)];
    }
    return base;
  }

  function generateChunk(chunkIndex: number): ChunkData {
    const chunkSeed = (runSeed ^ Math.imul(chunkIndex + 1, 0x9e3779b1)) >>> 0;
    const rng = makeRng(chunkSeed);
    const curve = createCurveForChunk(chunkIndex, rng);
    curveHistory.push(curve);

    const chunkGroup = new THREE.Group();
    chunkGroup.name = `chunk-${chunkIndex}`;
    group.add(chunkGroup);

    const chunk: ChunkData = {
      index: chunkIndex,
      group: chunkGroup,
      curve,
      disposableGeos: [],
      disposableMats: [],
      windmills: [],
      pennants: [],
      foliageSway: [],
      mistPuffs: [],
      ringVisuals: [],
      mineVisuals: [],
    };
    chunks.set(chunkIndex, chunk);

    const wpCount = 5;
    for (let i = 0; i < wpCount; i++) {
      const z = lerp(curve.zEntry, curve.zExit, (i + 0.5) / wpCount);
      sampleCurve(curve, z, tmpVec);
      waypoints.push({ pos: tmpVec.clone(), chunkIndex });
    }

    const zCenter = -chunkIndex * L;
    const mid = sampleCurve(curve, zCenter, new THREE.Vector3());
    const pEarly = sampleCurve(curve, zCenter + 46, new THREE.Vector3());
    const pLate = sampleCurve(curve, zCenter - 46, new THREE.Vector3());

    const archetype = pickArchetype(chunkIndex, rng);

    // ------------------------------------------------------------------
    // HANDCRAFTED SET-PIECE ARCHETYPES
    // ------------------------------------------------------------------
    if (archetype === 0) {
      // 1. TWIN ARCH CANYON (Exact seating invariants: ZERO clipping, ZERO floating!)
      const ringZ = chunkIndex === 0 ? -62 : zCenter - 12;
      const ringPt = sampleCurve(curve, ringZ, new THREE.Vector3());
      const archSpanHalf = 25.5;
      const cliffCenterOffset = 45.0; // inner edge ~24.5m -> right beneath bastion abutment (ZERO flight intrusion!)
      const cliffTopY = ringPt.y - 5.5;

      // Left flanking cliff with cascading waterfall pouring off open front-left cliff face (clear of arch pier!)
      addSculptedIsland(
        chunk,
        ringPt.x - cliffCenterOffset,
        cliffTopY + (chunkIndex === 0 ? 1.5 : randRange(rng, -1.5, 2.5)),
        ringPt.z,
        20.5,
        25.5,
        randRange(rng, 40, 52),
        rng,
        true,
        chunkIndex === 0 ? 7 : 6,
        false,
        {
          flattenTowardCenterSign: +1,
          withWaterfallAngle: chunkIndex === 0 ? 0.76 : 0.74,
        },
      );

      // Right flanking cliff with perched whitewashed terracotta Mediterranean village!
      addSculptedIsland(
        chunk,
        ringPt.x + cliffCenterOffset,
        cliffTopY + (chunkIndex === 0 ? 0.5 : randRange(rng, -1.5, 2.5)),
        ringPt.z,
        21.0,
        26.0,
        randRange(rng, 40, 52),
        rng,
        true,
        chunkIndex === 0 ? 5 : 4,
        false,
        {
          flattenTowardCenterSign: -1,
          withVillage: true,
          villageLocalX: 2.2,
          villageLocalZ: 3.5,
          villageYaw: -0.58,
        },
      );

      // Monumental beveled triumphal arch cleanly seated onto flanking rock bastions
      addMonumentArch(chunk, ringPt.x, ringPt.y, ringPt.z, archSpanHalf, 23.0, 4.6, cliffTopY, true, rng);
      addRingGate(chunk, ringPt.x, ringPt.y, ringPt.z, false, rng);

      // Sweeping golden ribbon of Relic Sun Shards spread sleekly along Z toward the arch
      const arcShift = chunkIndex === 0 ? 2.8 : randRange(rng, -6.5, 6.5);
      addShardArc(
        chunk,
        pEarly.x,
        pEarly.y + 1.4,
        chunkIndex === 0 ? -10 : pEarly.z + 24,
        ringPt.x,
        ringPt.y,
        chunkIndex === 0 ? -56 : ringPt.z + 10,
        arcShift,
        chunkIndex === 0 ? 3.2 : 3.6,
        5,
      );

      if (chunkIndex === 0) {
        // Foreground cinema-poster framing sea-stacks descending into ocean with surf foam rings!
        addKarstSpire(chunk, -44, 24, -22, 8.2, rng, true);
        addKarstSpire(chunk, 46, 20, -24, 7.6, rng, true);
        // Sculpted welcoming outer flanks farther back
        addSculptedIsland(chunk, -62, 6, -4, 17, 16, 36, rng, true, 4, true);
        addSculptedIsland(chunk, 64, 10, -14, 18, 16, 38, rng, true, 4, true);
        // Glowing shard breadcrumb trail past the hero arch into chunk 1
        addShardArc(chunk, 0, 18, -76, 0, 18, -116, -2.6, 2.2, 3);
      } else {
        // Strategic storm buoy guarding the outer bonus shard curve (safe bullseye center lane stays open!)
        const mSide = arcShift >= 0 ? 1 : -1;
        addMine(chunk, ringPt.x + mSide * randRange(rng, 10.5, 13.5), ringPt.y + randRange(rng, -3.5, 4.5), ringPt.z + 32, rng);
        if (chunkIndex >= 3) {
          addMine(chunk, ringPt.x - mSide * 13.0, ringPt.y + randRange(rng, -4.5, 4.5), ringPt.z + 52, rng);
        }
      }
    } else if (archetype === 1) {
      // 2. SPIRE RING-RUN (Grounded sea-stacks with ocean surf + floating karst monoliths!)
      const r1Pt = sampleCurve(curve, zCenter + 44, new THREE.Vector3());
      const r2Pt = sampleCurve(curve, zCenter - 46, new THREE.Vector3());
      r2Pt.y = Math.min(r2Pt.y + 8, 56);

      addRingGate(chunk, r1Pt.x, r1Pt.y, r1Pt.z, false, rng);
      addRingGate(chunk, r2Pt.x, r2Pt.y, r2Pt.z, false, rng);

      const thPt = sampleCurve(curve, zCenter, new THREE.Vector3());
      addThermal(chunk, thPt.x + randRange(rng, -5, 5), thPt.y - 36, thPt.y + 46, thPt.z, 13.5, rng);

      const spireCount = 6;
      for (let i = 0; i < spireCount; i++) {
        const u = (i + 0.5) / spireCount;
        const sz = lerp(curve.zEntry - 18, curve.zExit + 18, u);
        const sPt = sampleCurve(curve, sz, new THREE.Vector3());
        const side = i % 2 === 0 ? -1 : 1;
        const offsetX = side * randRange(rng, 25, 42);
        const sRadius = randRange(rng, 5.2, 8.2);
        const grounded = i % 3 !== 1; // mix of dramatic grounded sea-stacks & terraced floating monoliths!
        addKarstSpire(
          chunk,
          sPt.x + offsetX,
          sPt.y + randRange(rng, 8, 28),
          sz,
          sRadius,
          rng,
          grounded,
          randRange(rng, 42, 62),
        );
      }

      const arcX = randRange(rng, -8.5, 8.5);
      addShardArc(chunk, r1Pt.x, r1Pt.y, r1Pt.z - 12, r2Pt.x, r2Pt.y, r2Pt.z + 12, arcX, 4.8, 6);

      if (chunkIndex >= 1) {
        // Place risk/reward sky-mine hugging the outer edge of the shard arc (readable safe opposite bank!)
        const side = arcX >= 0 ? 1 : -1;
        addMine(chunk, thPt.x + side * randRange(rng, 10.5, 13.8), thPt.y + randRange(rng, 0.5, 5.5), thPt.z + 14, rng);
        if (chunkIndex >= 3) {
          addMine(chunk, r2Pt.x - side * 12.2, r2Pt.y - 3.5, r2Pt.z + 24, rng);
        }
      }
    } else if (archetype === 2) {
      // 3. WINDMILL ATOLL (Spinning mill + cliffside cottages + waterfall!)
      const side = rng() > 0.5 ? 1 : -1;
      const islandX = mid.x + side * 36;
      const islandY = mid.y - 7;
      const islandZ = zCenter;

      const atoll = addSculptedIsland(
        chunk,
        islandX,
        islandY,
        islandZ,
        25,
        27,
        38,
        rng,
        true,
        6,
        false,
        {
          withVillage: true,
          villageLocalX: side * 4.5,
          villageLocalZ: -5.2,
          villageYaw: -side * 0.5,
          withWaterfallAngle: side > 0 ? Math.PI : 0,
        },
      );

      const millLocalX = -side * 8.2;
      const millLocalZ = 6.2;
      const millWorldPos = new THREE.Vector3(islandX + millLocalX, islandY + 1.4, islandZ + millLocalZ);
      addWindmill(chunk, atoll, millLocalX, 1.4, millLocalZ, -side * 0.65, rng, millWorldPos);

      for (let v = 0; v < 3; v++) {
        addColumn(atoll, side * (10 + v * 4.8), 1.0, 5.5 + v * 2.2, 10.5 - v * 1.4, v === 2);
      }
      addPennant(chunk, islandX - side * 12, islandY + 12.5, islandZ - 6, 1.5, true, rng);

      addSculptedIsland(
        chunk,
        mid.x - side * 48,
        mid.y + randRange(rng, 2, 12),
        zCenter - 26,
        16,
        15,
        32,
        rng,
        true,
        4,
      );

      const ringPt = sampleCurve(curve, zCenter + 8, new THREE.Vector3());
      addRingGate(chunk, ringPt.x, ringPt.y, ringPt.z, false, rng);

      addShardArc(
        chunk,
        pEarly.x - side * 5,
        pEarly.y + 1,
        pEarly.z + 18,
        pLate.x + side * 4,
        pLate.y + 1.5,
        pLate.z - 8,
        -side * 6.5,
        3.5,
        6,
      );

      if (chunkIndex >= 2) {
        // High-reward storm buoy flanking the outer curved shard line & windmill side graze lane
        addMine(chunk, ringPt.x - side * randRange(rng, 10.5, 13.5), ringPt.y + randRange(rng, -2, 5.5), ringPt.z + 24, rng);
        addMine(chunk, ringPt.x + side * 12.5, ringPt.y + randRange(rng, -4, 3.5), ringPt.z - 28, rng);
      }
    } else if (archetype === 3) {
      // 4. HANGING BRIDGE THREAD (Exact abutment seating onto flanking cliff plateaus!)
      const bridgeZ = zCenter;
      const bPt = sampleCurve(curve, bridgeZ, new THREE.Vector3());
      const halfSpan = 35;
      const cliffCenterOffset = 51.0; // inner edge ~29m -> clear of ring & anchored right under abutments!
      const cliffTopY = bPt.y + 13.0;

      addSculptedIsland(
        chunk,
        bPt.x - cliffCenterOffset,
        cliffTopY,
        bridgeZ,
        21,
        24,
        44,
        rng,
        true,
        5,
        false,
        { flattenTowardCenterSign: +1 },
      );
      addSculptedIsland(
        chunk,
        bPt.x + cliffCenterOffset,
        cliffTopY,
        bridgeZ,
        21,
        24,
        44,
        rng,
        true,
        5,
        false,
        { flattenTowardCenterSign: -1 },
      );

      addHangingBridge(chunk, bPt.x, bPt.y, bridgeZ, halfSpan, 19.5, cliffTopY, rng);
      addRingGate(chunk, bPt.x, bPt.y, bridgeZ, false, rng);

      addShardArc(chunk, pEarly.x, pEarly.y, pEarly.z + 18, bPt.x, bPt.y, bridgeZ + 10, 2.8, 2.6, 4);
      addShardArc(chunk, bPt.x, bPt.y, bridgeZ - 14, pLate.x, pLate.y, pLate.z - 18, -2.4, 2.2, 3);

      if (chunkIndex >= 1) {
        // Tight flanking mines bracketing the bridge throat around the bullseye lane
        const mineSpread = Math.max(12.2, 15.2 - Math.min(3, chunkIndex * 0.3));
        addMine(chunk, bPt.x - mineSpread, bPt.y + randRange(rng, -4.5, 4.5), bridgeZ + 34, rng);
        addMine(chunk, bPt.x + mineSpread, bPt.y + randRange(rng, -4.5, 4.5), bridgeZ + 34, rng);
        if (chunkIndex >= 3) {
          addMine(chunk, bPt.x + (rng() > 0.5 ? 1 : -1) * 13.0, bPt.y + randRange(rng, -5, 5), bridgeZ - 36, rng);
        }
      }
    } else {
      // 5. GRAND SANCTUARY GATE (Ceremonial Sector Ring + Villages + Waterfall!)
      const gPt = sampleCurve(curve, zCenter, new THREE.Vector3());
      addRingGate(chunk, gPt.x, gPt.y, gPt.z, true, rng);

      for (const side of [-1, 1] as const) {
        const cliffX = gPt.x + side * 38;
        const cliffY = gPt.y - 4.5;
        addSculptedIsland(chunk, cliffX, cliffY, gPt.z, 22, 29, 46, rng, true, 5, false, {
          flattenTowardCenterSign: -side,
          withVillage: side > 0,
          villageLocalX: 3.5,
          villageLocalZ: 6.5,
          villageYaw: -0.7,
          withWaterfallAngle: side < 0 ? 0.78 : undefined,
        });

        addObelisk(chunk.group, gPt.x + side * 26.5, cliffY + 1.0, gPt.z + 6, 22, chunkIndex, true);

        for (let c = -1; c <= 1; c++) {
          addColumn(chunk.group, gPt.x + side * 34, cliffY + 1.0, gPt.z + c * 11.5, 13.5, false);
        }

        const beam = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
        beam.scale.set(3.4, 2.0, 28);
        beam.position.set(gPt.x + side * 34, cliffY + 16.0, gPt.z);
        beam.castShadow = true;
        chunk.group.add(beam);

        const beamTrim = new THREE.Mesh(shared.geos.unitBox, shared.mats.terracotta);
        beamTrim.scale.set(3.9, 0.8, 29);
        beamTrim.position.set(gPt.x + side * 34, cliffY + 17.3, gPt.z);
        chunk.group.add(beamTrim);

        addPennant(chunk, gPt.x + side * 22, gPt.y + 18, gPt.z + 20, 2.0, side < 0, rng);
        addPennant(chunk, gPt.x + side * 22, gPt.y + 16, gPt.z - 20, 1.8, side > 0, rng);
      }

      addShardArc(chunk, pEarly.x, pEarly.y, pEarly.z + 24, gPt.x, gPt.y, gPt.z + 10, 3.8, 3.4, 5);
      addShardArc(chunk, gPt.x, gPt.y, gPt.z - 14, pLate.x, pLate.y, pLate.z - 20, -3.0, 2.4, 3);
      addThermal(chunk, pLate.x + randRange(rng, -10, 10), pLate.y - 34, pLate.y + 42, pLate.z - 10, 12.5, rng);

      if (chunkIndex >= 2) {
        addMine(chunk, gPt.x - 13.8, gPt.y + 5.2, gPt.z + 36, rng);
        addMine(chunk, gPt.x + 13.8, gPt.y - 4.2, gPt.z + 36, rng);
      }
    }

    addScenicOuterIslands(chunk, zCenter, mid.x, mid.y, rng);

    lastGeneratedChunk = Math.max(lastGeneratedChunk, chunkIndex);
    return chunk;
  }

  function removeChunk(chunkIndex: number): void {
    const chunk = chunks.get(chunkIndex);
    if (!chunk) return;
    chunks.delete(chunkIndex);
    group.remove(chunk.group);

    for (let i = 0; i < chunk.disposableGeos.length; i++) {
      chunk.disposableGeos[i].dispose();
    }
    for (let i = 0; i < chunk.disposableMats.length; i++) {
      chunk.disposableMats[i].dispose();
    }

    for (let i = rings.length - 1; i >= 0; i--) {
      if (rings[i].chunkIndex === chunkIndex) rings.splice(i, 1);
    }
    for (let i = shards.length - 1; i >= 0; i--) {
      if (shards[i].chunkIndex === chunkIndex) shards.splice(i, 1);
    }
    for (let i = thermals.length - 1; i >= 0; i--) {
      if (thermals[i].chunkIndex === chunkIndex) thermals.splice(i, 1);
    }
    for (let i = mines.length - 1; i >= 0; i--) {
      if (mines[i].chunkIndex === chunkIndex) mines.splice(i, 1);
    }
    for (let i = waypoints.length - 1; i >= 0; i--) {
      if (waypoints[i].chunkIndex === chunkIndex) waypoints.splice(i, 1);
    }
    for (let i = colliders.length - 1; i >= 0; i--) {
      if (colliderChunkMap.get(colliders[i]) === chunkIndex) colliders.splice(i, 1);
    }
  }

  function ensureChunksAround(playerZ: number): void {
    const currentChunk = Math.max(0, Math.round(-playerZ / L));
    const minChunk = Math.max(0, currentChunk - WORLD_CONSTANTS.VISIBLE_CHUNKS_BEHIND);
    const maxChunk = currentChunk + WORLD_CONSTANTS.VISIBLE_CHUNKS_AHEAD;

    for (const idx of Array.from(chunks.keys())) {
      if (idx < minChunk) {
        removeChunk(idx);
      }
    }

    const startGen = Math.max(lastGeneratedChunk + 1, minChunk);
    for (let idx = startGen; idx <= maxChunk; idx++) {
      generateChunk(idx);
    }
  }

  function reset(seed?: number): void {
    for (const idx of Array.from(chunks.keys())) {
      removeChunk(idx);
    }
    curveHistory.length = 0;
    rings.length = 0;
    shards.length = 0;
    thermals.length = 0;
    mines.length = 0;
    colliders.length = 0;
    waypoints.length = 0;

    runSeed = seed !== undefined ? seed >>> 0 : 202607;
    nextId = 1;
    lastGeneratedChunk = -1;
    prevExitX = 0;
    prevExitY = 16;
    prevExitSlopeX = 0;
    prevExitSlopeY = 0;

    for (let i = 0; i <= WORLD_CONSTANTS.VISIBLE_CHUNKS_AHEAD; i++) {
      generateChunk(i);
    }
    applyBiomeTint(currentBiome);
  }

  function markRingPassed(ring: WorldRing): void {
    if (ring.passed) return;
    ring.passed = true;
    ring.passAnim = 0.001;
    ring.glowMat.color.set('#eef3e4');
    ring.glowMat.emissive.set('#a8ceb0');
    ring.glowMat.emissiveIntensity = 1.05;
  }

  function markShardCollected(shard: WorldShard): void {
    if (shard.collected) return;
    shard.collected = true;
    shard.mesh.visible = false;
  }

  function markMineDestroyed(mine: WorldMine): void {
    if (mine.destroyed) return;
    mine.destroyed = true;
    mine.mesh.visible = false;
  }

  function sampleCorridorPoint(z: number, out: THREE.Vector3): THREE.Vector3 {
    if (curveHistory.length === 0) {
      return out.set(0, 16, z);
    }
    const first = curveHistory[0];
    if (z >= first.zEntry) {
      return out.set(first.p0x, first.p0y, z);
    }
    const chunkIndex = Math.floor((first.zEntry - z) / L);
    if (chunkIndex >= 0 && chunkIndex < curveHistory.length) {
      return sampleCurve(curveHistory[chunkIndex], z, out);
    }
    const last = curveHistory[curveHistory.length - 1];
    return out.set(last.p1x, last.p1y, z);
  }

  function update(dt: number, elapsed: number, playerZ: number): void {
    ensureChunksAround(playerZ);

    // Advance custom shader time (waterfalls, surf foam rings, helical wind ribbons)
    for (let i = 0; i < shared.shaderTimeUniforms.length; i++) {
      shared.shaderTimeUniforms[i].value = elapsed;
    }

    // Animate golden relic sun shards
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      if (s.collected) continue;
      if (!s.magnetized) {
        const bob = Math.sin(elapsed * 2.8 + s.phase) * 0.72;
        s.pos.y = s.baseY + bob;
      }
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.y = elapsed * 1.6 + s.phase;
      const gOuter = s.mesh.children[1];
      const gInner = s.mesh.children[2];
      if (gOuter) {
        gOuter.rotation.x = Math.PI * 0.36 + Math.sin(elapsed * 1.3 + s.phase) * 0.28;
        gOuter.rotation.z = elapsed * 1.15 + s.phase;
      }
      if (gInner) {
        gInner.rotation.y = -elapsed * 1.85 + s.phase * 0.7;
        gInner.rotation.x = -Math.PI * 0.28 + Math.cos(elapsed * 1.1 + s.phase) * 0.32;
      }
    }

    for (const chunk of chunks.values()) {
      for (let i = 0; i < chunk.windmills.length; i++) {
        const w = chunk.windmills[i];
        w.rotor.rotation.z = elapsed * w.speed + w.phase;
      }

      for (let i = 0; i < chunk.pennants.length; i++) {
        const p = chunk.pennants[i];
        for (let s = 0; s < p.segments.length; s++) {
          const wave = Math.sin(elapsed * p.speed + p.phase - s * 1.15);
          p.segments[s].rotation.x = wave * p.amp * (1 + s * 0.35);
          p.segments[s].rotation.z = Math.cos(elapsed * (p.speed * 0.65) + p.phase - s * 0.8) * (p.amp * 0.25);
        }
      }

      // Gentle breeze sway on cypresses & umbrella pine crowns
      for (let i = 0; i < chunk.foliageSway.length; i++) {
        const fs = chunk.foliageSway[i];
        fs.obj.rotation.x = fs.baseRotX + Math.sin(elapsed * 1.25 + fs.phase) * fs.amp;
        fs.obj.rotation.z = fs.baseRotZ + Math.cos(elapsed * 1.0 + fs.phase * 1.3) * fs.amp;
      }

      // Billowing sea-mist cloud puffs at waterfall plunge bases
      for (let i = 0; i < chunk.mistPuffs.length; i++) {
        const mp = chunk.mistPuffs[i];
        const rise = 0.5 + 0.5 * Math.sin(elapsed * mp.speed + mp.phase);
        mp.obj.position.y = mp.baseY + rise * 2.8;
        mp.obj.scale.setScalar(mp.baseScale * (0.9 + rise * 0.22));
      }

      // Gilded Astrolabe Ring Gates
      for (let i = 0; i < chunk.ringVisuals.length; i++) {
        const rv = chunk.ringVisuals[i];
        const r = rv.ring;

        const spinBoost = r.passed && r.passAnim > 0 && r.passAnim < 1 ? 4.4 * (1 - r.passAnim) : 0;
        r.innerGyro.rotation.z += dt * (0.42 + spinBoost);
        r.innerGyro.rotation.y = Math.sin(elapsed * 0.7 + rv.phase) * 0.18;
        if (rv.gyro2) {
          rv.gyro2.rotation.z -= dt * (0.65 + spinBoost * 1.1);
          rv.gyro2.rotation.x = Math.cos(elapsed * 0.85 + rv.phase) * 0.24;
        }

        // Subtle pulse on orbiting rune-chevron pointers
        const pulse = 1 + Math.sin(elapsed * 2.9 + rv.phase) * 0.1;
        for (let c = 0; c < rv.runePins.length; c++) {
          rv.runePins[c].scale.setScalar((r.isSectorGate ? 1.16 : 0.94) * pulse);
        }

        // Flowing silk tail-ribbons
        for (let rb = 0; rb < rv.ribbons.length; rb++) {
          const rib = rv.ribbons[rb];
          for (let s = 0; s < rib.segments.length; s++) {
            const wv = Math.sin(elapsed * rib.speed + rib.phase - s * 1.25);
            rib.segments[s].rotation.x = 0.35 + wv * rib.amp * (1 + s * 0.45);
          }
        }

        // Restrained outer golden-brass pass halo (NEVER blinds or whites out glider!)
        if (r.passed && r.passAnim > 0 && r.passAnim < 1) {
          r.passAnim = Math.min(1, r.passAnim + dt * 1.35);
          const ease = 1 - Math.pow(1 - r.passAnim, 3);
          rv.passWave.visible = true;
          rv.passWave.scale.setScalar(1.0 + ease * 0.78);
          rv.passWaveMat.opacity = (1 - ease) * 0.42;
          r.glowMat.emissiveIntensity = lerp(1.05, 0.42, ease);
          if (r.passAnim >= 1) {
            rv.passWave.visible = false;
            rv.passWaveMat.opacity = 0;
          }
        }
      }

      // Sky-Mines / Storm Buoys
      for (let i = 0; i < chunk.mineVisuals.length; i++) {
        const mv = chunk.mineVisuals[i];
        if (mv.mine.destroyed) continue;
        const bob = Math.sin(elapsed * 1.9 + mv.phase) * 0.95;
        mv.mine.pos.y = mv.baseY + bob;
        mv.mine.mesh.position.y = mv.mine.pos.y;
        mv.body.rotation.y = elapsed * 0.55 + mv.phase;
        mv.body.rotation.x = Math.sin(elapsed * 0.8 + mv.phase) * 0.25;
        const warnPulse = 0.92 + Math.sin(elapsed * 4.4 + mv.phase) * 0.16;
        mv.warnRing.scale.setScalar(warnPulse);
        mv.warnRing.rotation.z = -elapsed * 0.9 + mv.phase;
        mv.warnMat.opacity = 0.28 + 0.22 * (0.5 + 0.5 * Math.sin(elapsed * 4.4 + mv.phase));
      }
    }
  }

  function dispose(): void {
    for (const idx of Array.from(chunks.keys())) {
      removeChunk(idx);
    }
    for (let i = 0; i < shared.allGeos.length; i++) {
      shared.allGeos[i].dispose();
    }
    for (let i = 0; i < shared.allMats.length; i++) {
      shared.allMats[i].dispose();
    }
    for (let i = 0; i < shared.ownedTextures.length; i++) {
      shared.ownedTextures[i].dispose();
    }
    group.clear();
  }

  reset(runSeed);

  return {
    group,
    rings,
    shards,
    thermals,
    mines,
    colliders,
    waypoints,
    setBiomeTint: applyBiomeTint,
    reset,
    update,
    markRingPassed,
    markShardCollected,
    markMineDestroyed,
    sampleCorridorPoint,
    dispose,
  };
}
