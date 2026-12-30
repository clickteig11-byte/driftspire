import * as THREE from 'three';
import { BIOMES, WORLD_CONSTANTS } from './types';
import type { BiomeId } from './types';

export interface WorldTextures {
  limestone: THREE.Texture;
  limestoneBump: THREE.Texture;
  meadow: THREE.Texture;
  meadowBump: THREE.Texture;
  marble: THREE.Texture;
  marbleBump: THREE.Texture;
  brass: THREE.Texture;
  wood: THREE.Texture;
  sailCloth: THREE.Texture;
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

interface AnimatedThermalVisual {
  thermal: WorldThermal;
  rings: { obj: THREE.Object3D; offset: number; speed: number; rotSpeed: number }[];
  streaks: { obj: THREE.Object3D; offset: number; speed: number }[];
}

interface AnimatedRingVisual {
  ring: WorldRing;
  passWave: THREE.Mesh;
  passWaveMat: THREE.MeshBasicMaterial;
  crystalNodes: THREE.Object3D[];
  gyro2: THREE.Object3D | null;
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
  thermalVisuals: AnimatedThermalVisual[];
  ringVisuals: AnimatedRingVisual[];
  mineVisuals: AnimatedMineVisual[];
}

interface SharedAssets {
  mats: {
    limestoneStrata: THREE.MeshStandardMaterial;
    meadowVertex: THREE.MeshStandardMaterial;
    marble: THREE.MeshStandardMaterial;
    terracotta: THREE.MeshStandardMaterial;
    brass: THREE.MeshStandardMaterial;
    wood: THREE.MeshStandardMaterial;
    sailCloth: THREE.MeshStandardMaterial;
    foliageLight: THREE.MeshStandardMaterial;
    foliageDark: THREE.MeshStandardMaterial;
    pennantCrimson: THREE.MeshStandardMaterial;
    pennantOchre: THREE.MeshStandardMaterial;
    mineIron: THREE.MeshStandardMaterial;
    mineCoral: THREE.MeshStandardMaterial;
    shardGold: THREE.MeshStandardMaterial;
    shardHalo: THREE.MeshBasicMaterial;
    thermalRibbon: THREE.MeshBasicMaterial;
    thermalCore: THREE.MeshBasicMaterial;
    windowDark: THREE.MeshStandardMaterial;
  };
  geos: {
    unitBox: THREE.BoxGeometry;
    unitCyl: THREE.CylinderGeometry;
    trunkSlim: THREE.CylinderGeometry;
    cypressLow: THREE.ConeGeometry;
    cypressMid: THREE.ConeGeometry;
    cypressTop: THREE.ConeGeometry;
    pineCrownMain: THREE.SphereGeometry;
    pineCrownSub: THREE.SphereGeometry;
    rockChip: THREE.DodecahedronGeometry;
    columnShaft: THREE.CylinderGeometry;
    columnCap: THREE.CylinderGeometry;
    columnBase: THREE.BoxGeometry;
    obeliskShaft: THREE.CylinderGeometry;
    obeliskTip: THREE.ConeGeometry;
    shardCore: THREE.OctahedronGeometry;
    shardHalo: THREE.TorusGeometry;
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
    crystalNode: THREE.OctahedronGeometry;
    ringTorusStd: THREE.TorusGeometry;
    ringGyroStd: THREE.TorusGeometry;
    ringWaveStd: THREE.TorusGeometry;
    ringTorusSector: THREE.TorusGeometry;
    ringGyroSector: THREE.TorusGeometry;
    ringGyroInnerSector: THREE.TorusGeometry;
    ringWaveSector: THREE.TorusGeometry;
    ringClasp: THREE.BoxGeometry;
    ringFin: THREE.BoxGeometry;
    thermalArc: THREE.TorusGeometry;
    thermalStreak: THREE.BoxGeometry;
    thermalCoreCyl: THREE.CylinderGeometry;
  };
  allMats: THREE.Material[];
  allGeos: THREE.BufferGeometry[];
}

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

/**
 * Generates a stratified floating limestone rock underside matching exact radial harmonics
 * so the companion meadow cap seats cleanly over the cliff brow.
 */
function createIslandRockGeo(
  rx: number,
  rz: number,
  depth: number,
  hPhase1: number,
  hPhase2: number,
  hAmp1: number,
  hAmp2: number,
  stratumPhase: number,
): THREE.BufferGeometry {
  const radialSegs = 16;
  const heightSegs = 7;
  const geo = new THREE.CylinderGeometry(1, 0.06, 1, radialSegs, heightSegs, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const cShadow = new THREE.Color('#6f6159');
  const cMidWarm = new THREE.Color('#c89f79');
  const cMidPale = new THREE.Color('#dcc4a0');
  const cRim = new THREE.Color('#efe3cc');
  const cMossLip = new THREE.Color('#7b8c58');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i); // -0.5 .. +0.5
    const vz = pos.getZ(i);
    const t = vy + 0.5; // 0 bottom tip -> 1 top cliff rim
    const rOrig = Math.hypot(vx, vz);
    const angle = Math.atan2(vz, vx);

    // Sculpted cliff taper with subtle karst ledge steps & overhang below rim
    const baseTaper = Math.pow(Math.max(0.001, t), 0.52);
    const ledgeStep = Math.sin(t * Math.PI * 5.2 + stratumPhase) * 0.065 * (1 - t * 0.35);
    const browOverhang = t > 0.72 ? Math.sin(((t - 0.72) / 0.28) * Math.PI) * 0.075 : 0;
    const harmonic =
      1 +
      Math.sin(angle * 3 + hPhase1) * hAmp1 +
      Math.cos(angle * 5 + hPhase2) * hAmp2 +
      Math.sin(angle * 2 + stratumPhase) * 0.06;

    const scale = rOrig > 0.0001 ? Math.max(0.04, (baseTaper + ledgeStep + browOverhang) * harmonic) : 0;
    const nx = rOrig > 0.0001 ? vx / rOrig : 0;
    const nz = rOrig > 0.0001 ? vz / rOrig : 0;

    // Slight underside droop asymmetry
    const tipDrop = t < 0.12 ? Math.sin(hPhase1) * 0.08 * depth : 0;
    // Keep top face completely flat at y = 0 so meadow cap aligns cleanly
    const finalY = t > 0.99 ? 0 : (t - 1) * depth + tipDrop;
    pos.setXYZ(i, nx * scale * rx, finalY, nz * scale * rz);

    // Geological strata vertex color gradient
    if (t < 0.28) {
      tmp.copy(cShadow).lerp(cMidWarm, t / 0.28);
    } else if (t < 0.78) {
      const band = 0.5 + 0.5 * Math.sin(t * 24 + stratumPhase);
      tmp.copy(cMidWarm).lerp(cMidPale, band * 0.85);
    } else if (t < 0.96) {
      tmp.copy(cMidPale).lerp(cRim, (t - 0.78) / 0.18);
    } else {
      tmp.copy(cRim).lerp(cMossLip, 0.35);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a domed lush Mediterranean meadow cap matching the island's rim harmonics.
 */
function createMeadowCapGeo(
  rx: number,
  rz: number,
  domeHeight: number,
  hPhase1: number,
  hPhase2: number,
  hAmp1: number,
  hAmp2: number,
  stratumPhase: number,
): THREE.BufferGeometry {
  const radialSegs = 16;
  const geo = new THREE.CylinderGeometry(0.92, 1.04, 1, radialSegs, 3, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const cCrown = new THREE.Color('#80ac54');
  const cMid = new THREE.Color('#5a8b46');
  const cRim = new THREE.Color('#426f3e');
  const cDry = new THREE.Color('#adb35f');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i); // -0.5 .. +0.5
    const vz = pos.getZ(i);
    const rOrig = Math.hypot(vx, vz);
    const angle = Math.atan2(vz, vx);
    const t = vy + 0.5; // 0 rim bottom -> 1 crown top

    const harmonic =
      1 +
      Math.sin(angle * 3 + hPhase1) * hAmp1 +
      Math.cos(angle * 5 + hPhase2) * hAmp2 +
      Math.sin(angle * 2 + stratumPhase) * 0.06;

    const rimFlare = 1.05 - t * 0.08;
    const finalX = vx * rimFlare * harmonic * rx;
    const finalZ = vz * rimFlare * harmonic * rz;
    // Slight soft mound at center top
    const centerLift = rOrig < 0.05 && t > 0.9 ? domeHeight * 0.42 : 0;
    const finalY = (t - 0.16) * domeHeight + centerLift;

    pos.setXYZ(i, finalX, finalY, finalZ);

    const patch = 0.5 + 0.5 * Math.sin(angle * 2.5 + hPhase1);
    if (t > 0.85) {
      tmp.copy(cCrown).lerp(cDry, patch * 0.28);
    } else if (t > 0.35) {
      tmp.copy(cMid).lerp(cCrown, (t - 0.35) / 0.5);
    } else {
      tmp.copy(cRim).lerp(cMid, t / 0.35);
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a tall slender karst sea-stack / floating spire rock.
 */
function createSpireGeo(radius: number, height: number, seedPhase: number): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(radius * 0.52, radius * 0.18, height, 10, 8, false);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  const cBottom = new THREE.Color('#6f6058');
  const cMid = new THREE.Color('#c8a27c');
  const cTop = new THREE.Color('#efe4ce');
  const tmp = new THREE.Color();

  for (let i = 0; i < pos.count; i++) {
    const vx = pos.getX(i);
    const vy = pos.getY(i);
    const vz = pos.getZ(i);
    const t = vy / height + 0.5; // 0 bottom -> 1 top
    const angle = Math.atan2(vz, vx);
    const rOrig = Math.hypot(vx, vz);

    // Classic Mediterranean sea-stack silhouette: pinched base, swelling mid-upper shoulders, plateau top
    const bulge = 0.28 + Math.pow(Math.max(0.01, t), 0.45) * 0.78 + Math.sin(t * Math.PI * 3 + seedPhase) * 0.12;
    const ridge = 1 + Math.sin(angle * 3 + seedPhase) * 0.16 + Math.cos(angle * 4 - seedPhase * 0.7) * 0.09;
    const nx = rOrig > 0.0001 ? vx / rOrig : 0;
    const nz = rOrig > 0.0001 ? vz / rOrig : 0;

    if (rOrig > 0.0001) {
      const targetR = radius * bulge * ridge * (t > 0.96 ? 0.88 : 1);
      pos.setXYZ(i, nx * targetR, vy, nz * targetR);
    }

    if (t < 0.35) {
      tmp.copy(cBottom).lerp(cMid, t / 0.35);
    } else {
      const band = 0.5 + 0.5 * Math.sin(t * 22 + seedPhase);
      tmp.copy(cMid).lerp(cTop, clamp((t - 0.35) / 0.6 + band * 0.18, 0, 1));
    }
    colors[i * 3] = tmp.r;
    colors[i * 3 + 1] = tmp.g;
    colors[i * 3 + 2] = tmp.b;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildSharedAssets(textures?: WorldTextures): SharedAssets {
  const limestoneStrata = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    map: textures?.limestone,
    bumpMap: textures?.limestoneBump,
    bumpScale: textures ? 0.48 : 0,
    roughness: 0.88,
    metalness: 0.04,
    vertexColors: true,
  });

  const meadowVertex = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffffff'),
    map: textures?.meadow,
    bumpMap: textures?.meadowBump,
    bumpScale: textures ? 0.25 : 0,
    roughness: 0.92,
    metalness: 0.02,
    vertexColors: true,
  });

  const marble = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f4ede1'),
    map: textures?.marble,
    bumpMap: textures?.marbleBump,
    bumpScale: textures ? 0.18 : 0,
    roughness: 0.52,
    metalness: 0.08,
  });

  const terracotta = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#c25d3b'),
    roughness: 0.8,
    metalness: 0.05,
  });

  const brass = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#d8ad50'),
    map: textures?.brass,
    roughness: 0.28,
    metalness: 0.84,
  });

  const wood = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#7a5133'),
    map: textures?.wood,
    roughness: 0.84,
    metalness: 0.04,
  });

  const sailCloth = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#f8f1e2'),
    map: textures?.sailCloth,
    roughness: 0.82,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });

  const foliageLight = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#4a834c'),
    roughness: 0.88,
    metalness: 0.02,
  });

  const foliageDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2d5a3b'),
    roughness: 0.9,
    metalness: 0.02,
  });

  const pennantCrimson = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#bc3c2d'),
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

  const shardGold = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#ffdf73'),
    emissive: new THREE.Color('#ffaa2b'),
    emissiveIntensity: 0.85,
    roughness: 0.16,
    metalness: 0.88,
  });

  const shardHalo = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#fff0b3'),
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });

  const thermalRibbon = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffeab0'),
    transparent: true,
    opacity: 0.36,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const thermalCore = new THREE.MeshBasicMaterial({
    color: new THREE.Color('#ffd880'),
    transparent: true,
    opacity: 0.055,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const windowDark = new THREE.MeshStandardMaterial({
    color: new THREE.Color('#2c2827'),
    roughness: 0.7,
    metalness: 0.1,
  });

  const geos = {
    unitBox: new THREE.BoxGeometry(1, 1, 1),
    unitCyl: new THREE.CylinderGeometry(1, 1, 1, 10),
    trunkSlim: new THREE.CylinderGeometry(0.16, 0.28, 1, 6),
    cypressLow: new THREE.ConeGeometry(1.15, 4.6, 7),
    cypressMid: new THREE.ConeGeometry(0.88, 4.4, 7),
    cypressTop: new THREE.ConeGeometry(0.55, 4.0, 7),
    pineCrownMain: new THREE.SphereGeometry(2.6, 9, 6),
    pineCrownSub: new THREE.SphereGeometry(1.85, 8, 5),
    rockChip: new THREE.DodecahedronGeometry(1, 0),
    columnShaft: new THREE.CylinderGeometry(0.72, 0.84, 1, 10),
    columnCap: new THREE.CylinderGeometry(1.18, 0.76, 0.85, 8),
    columnBase: new THREE.BoxGeometry(2.2, 0.85, 2.2),
    obeliskShaft: new THREE.CylinderGeometry(0.62, 1.35, 1, 4),
    obeliskTip: new THREE.ConeGeometry(0.64, 2.1, 4),
    shardCore: new THREE.OctahedronGeometry(1.18, 0),
    shardHalo: new THREE.TorusGeometry(1.82, 0.085, 6, 20),
    mineCore: new THREE.SphereGeometry(2.35, 14, 10),
    mineBand: new THREE.TorusGeometry(2.42, 0.22, 6, 20),
    mineSpike: new THREE.ConeGeometry(0.46, 1.75, 6),
    mineWarn: new THREE.TorusGeometry(4.1, 0.12, 6, 28),
    windmillTower: new THREE.CylinderGeometry(2.55, 3.65, 11.8, 12),
    windmillRoof: new THREE.ConeGeometry(3.45, 3.4, 12),
    windmillHub: new THREE.CylinderGeometry(0.72, 0.78, 1.65, 10),
    windmillSpar: new THREE.BoxGeometry(0.32, 9.6, 0.28),
    windmillSail: new THREE.BoxGeometry(1.85, 7.6, 0.09),
    pennantPole: new THREE.CylinderGeometry(0.11, 0.14, 1, 6),
    pennantSeg0: new THREE.PlaneGeometry(2.2, 2.3),
    pennantSeg1: new THREE.PlaneGeometry(1.9, 2.3),
    pennantSeg2: new THREE.PlaneGeometry(1.5, 2.3),
    crystalNode: new THREE.OctahedronGeometry(0.68, 0),
    ringTorusStd: new THREE.TorusGeometry(12.5, 0.92, 10, 40),
    ringGyroStd: new THREE.TorusGeometry(10.85, 0.26, 8, 36),
    ringWaveStd: new THREE.TorusGeometry(12.0, 0.48, 8, 36),
    ringTorusSector: new THREE.TorusGeometry(13.8, 1.15, 12, 44),
    ringGyroSector: new THREE.TorusGeometry(12.1, 0.32, 8, 40),
    ringGyroInnerSector: new THREE.TorusGeometry(10.4, 0.2, 8, 36),
    ringWaveSector: new THREE.TorusGeometry(13.2, 0.62, 8, 40),
    ringClasp: new THREE.BoxGeometry(0.95, 2.15, 2.15),
    ringFin: new THREE.BoxGeometry(0.38, 1.45, 0.24),
    thermalArc: new THREE.TorusGeometry(1, 0.048, 6, 28, Math.PI * 1.42),
    thermalStreak: new THREE.BoxGeometry(0.22, 6.8, 0.22),
    thermalCoreCyl: new THREE.CylinderGeometry(1, 0.78, 1, 14, 1, true),
  };

  // Shift pennant segment planes so pivot sits neatly at top edge (hanging down)
  geos.pennantSeg0.translate(0, -1.15, 0);
  geos.pennantSeg1.translate(0, -1.15, 0);
  geos.pennantSeg2.translate(0, -1.15, 0);
  // Subtle swallowtail taper on bottom pennant tip
  const tipPos = geos.pennantSeg2.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tipPos.count; i++) {
    if (tipPos.getY(i) < -2.0) {
      tipPos.setX(i, tipPos.getX(i) * 0.28);
    }
  }
  geos.pennantSeg2.computeVertexNormals();

  // Slightly squash umbrella pine dome into Mediterranean stone-pine silhouette
  geos.pineCrownMain.scale(1.18, 0.48, 1.18);
  geos.pineCrownSub.scale(1.12, 0.46, 1.12);

  // Align obelisk tip nicely on top
  geos.obeliskShaft.rotateY(Math.PI * 0.25);
  geos.obeliskTip.rotateY(Math.PI * 0.25);

  const allMats: THREE.Material[] = [
    limestoneStrata,
    meadowVertex,
    marble,
    terracotta,
    brass,
    wood,
    sailCloth,
    foliageLight,
    foliageDark,
    pennantCrimson,
    pennantOchre,
    mineIron,
    mineCoral,
    shardGold,
    shardHalo,
    thermalRibbon,
    thermalCore,
    windowDark,
  ];

  const allGeos: THREE.BufferGeometry[] = Object.values(geos);

  return {
    mats: {
      limestoneStrata,
      meadowVertex,
      marble,
      terracotta,
      brass,
      wood,
      sailCloth,
      foliageLight,
      foliageDark,
      pennantCrimson,
      pennantOchre,
      mineIron,
      mineCoral,
      shardGold,
      shardHalo,
      thermalRibbon,
      thermalCore,
      windowDark,
    },
    geos,
    allMats,
    allGeos,
  };
}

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
  const baseFoliageLight = new THREE.Color('#4a834c');
  const baseFoliageDark = new THREE.Color('#2d5a3b');

  function applyBiomeTint(biomeId: BiomeId): void {
    currentBiome = biomeId;
    const p = BIOMES[biomeId];
    activeRingColor.set(p.ringGlow);

    // Subtle harmonic tinting on limestone & foliage while keeping vertex colors crisp
    tmpColor.set(p.rockTint);
    shared.mats.limestoneStrata.color.copy(baseLimestone).lerp(tmpColor, 0.42);

    tmpColor.set(p.foliageTint);
    shared.mats.meadowVertex.color.copy(baseMeadow).lerp(tmpColor, 0.24);
    shared.mats.foliageLight.color.copy(baseFoliageLight).lerp(tmpColor, 0.48);
    shared.mats.foliageDark.color.copy(baseFoliageDark).lerp(tmpColor, 0.55);

    shared.mats.thermalRibbon.color.set(p.ringGlow).lerp(new THREE.Color('#fff5d8'), 0.48);
    shared.mats.thermalCore.color.set(p.ringGlow);

    // Update active unpassed ring glow tints
    for (let i = 0; i < rings.length; i++) {
      const r = rings[i];
      if (!r.passed) {
        r.glowMat.color.copy(activeRingColor);
        r.glowMat.emissive.copy(activeRingColor);
      }
    }
  }

  applyBiomeTint(initialBiome);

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
    // Tag chunk index subtly via lookup map? Keep exact SolidCollider interface;
    // store chunk association in a side WeakMap so cleanup stays O(1) per collider.
    colliderChunkMap.set(col, chunkIndex);
    colliders.push(col);
    return col;
  }

  const colliderChunkMap = new WeakMap<SolidCollider, number>();

  function addCypress(parent: THREE.Group, x: number, y: number, z: number, scale: number, rng: Rng): void {
    const tree = new THREE.Group();
    tree.position.set(x, y, z);
    tree.rotation.set(randRange(rng, -0.05, 0.05), randRange(rng, 0, Math.PI * 2), randRange(rng, -0.05, 0.05));
    tree.scale.setScalar(scale);

    const trunk = new THREE.Mesh(shared.geos.trunkSlim, shared.mats.wood);
    trunk.scale.set(1, 2.2, 1);
    trunk.position.y = 1.1;
    tree.add(trunk);

    const foliageMat = rng() > 0.45 ? shared.mats.foliageDark : shared.mats.foliageLight;
    const c1 = new THREE.Mesh(shared.geos.cypressLow, foliageMat);
    c1.position.y = 4.0;
    const c2 = new THREE.Mesh(shared.geos.cypressMid, foliageMat);
    c2.position.y = 6.2;
    const c3 = new THREE.Mesh(shared.geos.cypressTop, foliageMat);
    c3.position.y = 8.4;
    tree.add(c1, c2, c3);

    parent.add(tree);
  }

  function addUmbrellaPine(parent: THREE.Group, x: number, y: number, z: number, scale: number, rng: Rng): void {
    const tree = new THREE.Group();
    tree.position.set(x, y, z);
    tree.rotation.y = randRange(rng, 0, Math.PI * 2);
    tree.scale.setScalar(scale);

    const trunk = new THREE.Mesh(shared.geos.trunkSlim, shared.mats.wood);
    trunk.scale.set(1.35, 5.4, 1.35);
    trunk.position.y = 2.7;
    trunk.rotation.z = randRange(rng, -0.09, 0.09);
    tree.add(trunk);

    const crownMain = new THREE.Mesh(shared.geos.pineCrownMain, shared.mats.foliageLight);
    crownMain.position.set(0, 5.7, 0);
    tree.add(crownMain);

    const sub1 = new THREE.Mesh(shared.geos.pineCrownSub, shared.mats.foliageDark);
    sub1.position.set(1.7, 5.25, 0.7);
    const sub2 = new THREE.Mesh(shared.geos.pineCrownSub, shared.mats.foliageLight);
    sub2.position.set(-1.55, 5.4, -0.8);
    tree.add(sub1, sub2);

    parent.add(tree);
  }

  function addHangingChips(
    parent: THREE.Group,
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    rz: number,
    depth: number,
    count: number,
    rng: Rng,
  ): void {
    for (let i = 0; i < count; i++) {
      const a = randRange(rng, 0, Math.PI * 2);
      const r = randRange(rng, 0.25, 0.92);
      const chip = new THREE.Mesh(shared.geos.rockChip, shared.mats.limestoneStrata);
      const sx = randRange(rng, 1.0, 2.8);
      const sy = randRange(rng, 1.6, 4.4);
      const sz = randRange(rng, 0.9, 2.5);
      chip.scale.set(sx, sy, sz);
      chip.position.set(
        cx + Math.cos(a) * rx * r,
        cy - depth * randRange(rng, 0.55, 1.28),
        cz + Math.sin(a) * rz * r,
      );
      chip.rotation.set(randRange(rng, 0, 3), randRange(rng, 0, 3), randRange(rng, 0, 3));
      parent.add(chip);
    }
  }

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

    const base = new THREE.Mesh(shared.geos.columnBase, shared.mats.marble);
    base.position.y = 0.42;
    base.receiveShadow = true;
    base.castShadow = true;
    g.add(base);

    const shaft = new THREE.Mesh(shared.geos.columnShaft, shared.mats.marble);
    shaft.scale.set(1, height, 1);
    shaft.position.y = 0.8 + height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    g.add(shaft);

    if (!broken) {
      const cap = new THREE.Mesh(shared.geos.columnCap, shared.mats.marble);
      cap.position.y = 0.8 + height + 0.35;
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

    const plinth = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
    plinth.scale.set(3.8, 2.0, 3.8);
    plinth.position.y = 1.0;
    plinth.castShadow = true;
    plinth.receiveShadow = true;
    g.add(plinth);

    const shaft = new THREE.Mesh(shared.geos.obeliskShaft, shared.mats.marble);
    shaft.scale.set(1.2, height, 1.2);
    shaft.position.y = 2.0 + height * 0.5;
    shaft.castShadow = true;
    shaft.receiveShadow = true;
    g.add(shaft);

    const tip = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brass);
    tip.position.y = 2.0 + height + 1.02;
    tip.scale.setScalar(1.2);
    g.add(tip);

    parent.add(g);

    if (registerCollider) {
      addCollider(chunkIndex, 'cylinder', x, y + height * 0.5 + 1, z, 1.7, 'obelisk', height * 0.5 + 1.2);
    }
  }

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
  ): THREE.Group {
    const hPhase1 = randRange(rng, 0, Math.PI * 2);
    const hPhase2 = randRange(rng, 0, Math.PI * 2);
    const hAmp1 = randRange(rng, 0.09, 0.17);
    const hAmp2 = randRange(rng, 0.05, 0.1);
    const stratumPhase = randRange(rng, 0, Math.PI * 2);

    const rockGeo = createIslandRockGeo(rx, rz, depth, hPhase1, hPhase2, hAmp1, hAmp2, stratumPhase);
    const capGeo = createMeadowCapGeo(rx, rz, clamp(depth * 0.11, 1.8, 3.6), hPhase1, hPhase2, hAmp1, hAmp2, stratumPhase);
    chunk.disposableGeos.push(rockGeo, capGeo);

    const island = new THREE.Group();
    island.position.set(x, topY, z);

    const rock = new THREE.Mesh(rockGeo, shared.mats.limestoneStrata);
    rock.castShadow = !isScenic;
    rock.receiveShadow = true;
    island.add(rock);

    const cap = new THREE.Mesh(capGeo, shared.mats.meadowVertex);
    cap.receiveShadow = true;
    island.add(cap);

    // Floating limestone debris beneath the belly
    addHangingChips(island, 0, 0, 0, rx, rz, depth, isScenic ? 3 : 5, rng);

    // Populate Mediterranean cypresses and umbrella pines around the crown
    for (let i = 0; i < treeCount; i++) {
      const a = randRange(rng, 0, Math.PI * 2);
      const dist = randRange(rng, 0.16, 0.72);
      const tx = Math.cos(a) * rx * dist;
      const tz = Math.sin(a) * rz * dist;
      const s = randRange(rng, 0.85, 1.48) * (isScenic ? 1.15 : 1);
      if (rng() > 0.36) {
        addCypress(island, tx, 0.8, tz, s, rng);
      } else {
        addUmbrellaPine(island, tx, 0.8, tz, s * 0.95, rng);
      }
    }

    chunk.group.add(island);

    if (registerCollider) {
      const avgR = (rx + rz) * 0.5;
      // Forgiving cylinder for the broad upper rock plateau
      const upperHalfH = depth * 0.33;
      addCollider(chunk.index, 'cylinder', x, topY - upperHalfH + 0.6, z, avgR * 0.84, 'island', upperHalfH);
      // Smaller lower sphere for the tapering cliff belly
      addCollider(chunk.index, 'sphere', x, topY - depth * 0.72, z, avgR * 0.5, 'cliff');
    }

    return island;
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

    const tower = new THREE.Mesh(shared.geos.windmillTower, shared.mats.marble);
    tower.position.y = 5.9;
    tower.castShadow = true;
    tower.receiveShadow = true;
    mill.add(tower);

    // Warm stone collar ring under roof
    const collar = new THREE.Mesh(shared.geos.unitCyl, shared.mats.terracotta);
    collar.scale.set(2.85, 0.45, 2.85);
    collar.position.y = 11.7;
    mill.add(collar);

    const roof = new THREE.Mesh(shared.geos.windmillRoof, shared.mats.terracotta);
    roof.position.y = 13.55;
    roof.castShadow = true;
    mill.add(roof);

    const finial = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brass);
    finial.scale.set(0.45, 0.75, 0.45);
    finial.position.y = 15.8;
    mill.add(finial);

    // Arched dark timber doorway & small Mediterranean shuttered windows
    const door = new THREE.Mesh(shared.geos.unitBox, shared.mats.wood);
    door.scale.set(1.5, 2.8, 0.35);
    door.position.set(0, 1.4, 3.4);
    mill.add(door);

    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3 + 0.8;
      const win = new THREE.Mesh(shared.geos.unitBox, shared.mats.windowDark);
      win.scale.set(0.9, 1.25, 0.25);
      win.position.set(Math.sin(a) * 2.95, 7.2, Math.cos(a) * 2.95);
      win.rotation.y = a;
      mill.add(win);
    }

    // Spinning wooden & slatted linen rotor sails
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
      sail.rotation.y = 0.22; // Slight pitch to catch golden sunlight
      arm.add(sail);

      // Subtle terracotta trim stripe at sail tip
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

  function addRingGate(
    chunk: ChunkData,
    x: number,
    y: number,
    z: number,
    isSectorGate: boolean,
    rng: Rng,
  ): WorldRing {
    const radius = isSectorGate ? 13.8 : 12.5;
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const glowMat = new THREE.MeshStandardMaterial({
      color: activeRingColor.clone(),
      emissive: activeRingColor.clone(),
      emissiveIntensity: isSectorGate ? 1.55 : 1.15,
      roughness: 0.22,
      metalness: 0.35,
    });
    chunk.disposableMats.push(glowMat);

    // Outer ornate stone torus frame
    const outerMesh = new THREE.Mesh(
      isSectorGate ? shared.geos.ringTorusSector : shared.geos.ringTorusStd,
      shared.mats.marble,
    );
    outerMesh.castShadow = true;
    outerMesh.receiveShadow = true;
    g.add(outerMesh);

    // 8 sculpted brass clasps + glowing amber crystal nodes around rim
    const crystalNodes: THREE.Object3D[] = [];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8;
      const cx = Math.cos(a) * radius;
      const cy = Math.sin(a) * radius;

      const clasp = new THREE.Mesh(shared.geos.ringClasp, shared.mats.brass);
      clasp.position.set(cx, cy, 0);
      clasp.rotation.z = a + Math.PI * 0.5;
      g.add(clasp);

      const node = new THREE.Mesh(shared.geos.crystalNode, glowMat);
      node.position.set(Math.cos(a) * (radius + (isSectorGate ? 1.55 : 1.32)), Math.sin(a) * (radius + (isSectorGate ? 1.55 : 1.32)), 0);
      node.scale.setScalar(isSectorGate ? 1.25 : 0.95);
      g.add(node);
      crystalNodes.push(node);
    }

    // Inner rotating brass astrolabe gyro ring
    const innerGyro = new THREE.Group();
    const gyroRing = new THREE.Mesh(
      isSectorGate ? shared.geos.ringGyroSector : shared.geos.ringGyroStd,
      shared.mats.brass,
    );
    innerGyro.add(gyroRing);

    // 4 delicate compass cardinal fins pointing inward
    const finOffset = isSectorGate ? 11.45 : 10.2;
    for (let f = 0; f < 4; f++) {
      const a = f * Math.PI * 0.5;
      const fin = new THREE.Mesh(shared.geos.ringFin, glowMat);
      fin.position.set(Math.cos(a) * finOffset, Math.sin(a) * finOffset, 0);
      fin.rotation.z = a + Math.PI * 0.5;
      innerGyro.add(fin);
    }
    g.add(innerGyro);

    let gyro2: THREE.Object3D | null = null;
    if (isSectorGate) {
      // Extra counter-rotating golden sanctuary ring
      const g2 = new THREE.Group();
      const ring2 = new THREE.Mesh(shared.geos.ringGyroInnerSector, glowMat);
      g2.add(ring2);
      g.add(g2);
      gyro2 = g2;

      // Twin monumental golden finials top & bottom
      const topFin = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brass);
      topFin.position.set(0, radius + 2.8, 0);
      topFin.scale.set(1.1, 1.5, 1.1);
      g.add(topFin);

      const botFin = new THREE.Mesh(shared.geos.obeliskTip, shared.mats.brass);
      botFin.position.set(0, -(radius + 2.8), 0);
      botFin.rotation.x = Math.PI;
      botFin.scale.set(1.1, 1.5, 1.1);
      g.add(botFin);
    }

    // Expanding luminous shockwave halo when threaded
    const passWaveMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color('#fff2bf'),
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
      crystalNodes,
      gyro2,
      phase: randRange(rng, 0, Math.PI * 2),
    });

    return ring;
  }

  function addShard(chunk: ChunkData, x: number, y: number, z: number, phase: number): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const core = new THREE.Mesh(shared.geos.shardCore, shared.mats.shardGold);
    g.add(core);

    const halo = new THREE.Mesh(shared.geos.shardHalo, shared.mats.shardHalo);
    halo.rotation.x = Math.PI * 0.35;
    g.add(halo);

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
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const lift = Math.sin(t * Math.PI);
      const sx = lerp(startX, endX, t) + arcX * lift;
      const sy = lerp(startY, endY, t) + arcY * lift;
      const sz = lerp(startZ, endZ, t);
      addShard(chunk, sx, sy, sz, i * 0.65);
    }
  }

  function addThermal(
    chunk: ChunkData,
    x: number,
    bottomY: number,
    topY: number,
    z: number,
    radius: number,
    rng: Rng,
  ): void {
    const height = Math.max(24, topY - bottomY);
    const midY = (bottomY + topY) * 0.5;

    const g = new THREE.Group();
    g.position.set(x, midY, z);

    // Subtle translucent golden column core
    const core = new THREE.Mesh(shared.geos.thermalCoreCyl, shared.mats.thermalCore);
    core.scale.set(radius * 0.85, height, radius * 0.85);
    g.add(core);

    const ribbonEntries: AnimatedThermalVisual['rings'] = [];
    for (let i = 0; i < 6; i++) {
      const ribbon = new THREE.Mesh(shared.geos.thermalArc, shared.mats.thermalRibbon);
      ribbon.rotation.x = Math.PI * 0.5 + randRange(rng, -0.14, 0.14);
      ribbon.rotation.z = randRange(rng, 0, Math.PI * 2);
      const rScale = radius * randRange(rng, 0.68, 1.02);
      ribbon.scale.setScalar(rScale);
      g.add(ribbon);
      ribbonEntries.push({
        obj: ribbon,
        offset: i / 6,
        speed: randRange(rng, 0.19, 0.27),
        rotSpeed: randRange(rng, 1.15, 2.0) * (i % 2 === 0 ? 1 : -1),
      });
    }

    const streakEntries: AnimatedThermalVisual['streaks'] = [];
    for (let i = 0; i < 10; i++) {
      const a = (i * Math.PI * 2) / 10 + randRange(rng, -0.2, 0.2);
      const dist = radius * randRange(rng, 0.55, 0.96);
      const streak = new THREE.Mesh(shared.geos.thermalStreak, shared.mats.thermalRibbon);
      streak.position.set(Math.cos(a) * dist, 0, Math.sin(a) * dist);
      g.add(streak);
      streakEntries.push({
        obj: streak,
        offset: randRange(rng, 0, 1),
        speed: randRange(rng, 0.34, 0.52),
      });
    }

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

    chunk.thermalVisuals.push({
      thermal,
      rings: ribbonEntries,
      streaks: streakEntries,
    });
  }

  function addMine(chunk: ChunkData, x: number, y: number, z: number, rng: Rng): void {
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const body = new THREE.Group();
    const core = new THREE.Mesh(shared.geos.mineCore, shared.mats.mineIron);
    body.add(core);

    const bandH = new THREE.Mesh(shared.geos.mineBand, shared.mats.brass);
    bandH.rotation.x = Math.PI * 0.5;
    body.add(bandH);

    const bandV = new THREE.Mesh(shared.geos.mineBand, shared.mats.brass);
    body.add(bandV);

    // 10 evenly spaced iron-and-coral spiked horns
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
      opacity: 0.42,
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

  /**
   * Builds a sculpted stone arch spanning between two piers overhead (leaving clear flight space underneath).
   */
  function addMonumentArch(
    chunk: ChunkData,
    cx: number,
    cy: number,
    cz: number,
    spanHalf: number,
    deckHeightAboveCenter: number,
    archThickness: number,
    withPennants: boolean,
    rng: Rng,
  ): void {
    const g = new THREE.Group();
    g.position.set(cx, cy, cz);

    const pierHeight = deckHeightAboveCenter + 22;
    const pierY = deckHeightAboveCenter - pierHeight * 0.5;

    for (const side of [-1, 1] as const) {
      const px = side * spanHalf;
      const pier = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
      pier.scale.set(archThickness, pierHeight, archThickness * 1.15);
      pier.position.set(px, pierY, 0);
      pier.castShadow = true;
      pier.receiveShadow = true;
      g.add(pier);

      // Decorative brass cornice band
      const band = new THREE.Mesh(shared.geos.unitBox, shared.mats.brass);
      band.scale.set(archThickness + 0.9, 1.0, archThickness * 1.25);
      band.position.set(px, deckHeightAboveCenter - 1.2, 0);
      g.add(band);

      // World-space collider for each vertical leg
      addCollider(
        chunk.index,
        'box',
        cx + px,
        cy + pierY,
        cz,
        archThickness * 0.55,
        'arch',
        undefined,
        new THREE.Vector3(archThickness * 0.48, pierHeight * 0.5, archThickness * 0.52),
      );
    }

    // Overhead curved voussoir arch blocks
    const blockCount = 11;
    for (let i = 0; i < blockCount; i++) {
      const t = i / (blockCount - 1);
      const ang = lerp(Math.PI * 0.14, Math.PI * 0.86, t);
      const bx = Math.cos(ang) * spanHalf;
      const by = deckHeightAboveCenter - 10 + Math.sin(ang) * 11.5;
      const block = new THREE.Mesh(shared.geos.unitBox, i === 5 ? shared.mats.brass : shared.mats.marble);
      block.scale.set(spanHalf * 0.34, 3.6, archThickness * 1.12);
      block.position.set(bx, by, 0);
      block.rotation.z = ang - Math.PI * 0.5;
      block.castShadow = true;
      block.receiveShadow = true;
      g.add(block);
    }

    // Solid horizontal entablature lintel overhead
    const lintelW = spanHalf * 2 + archThickness + 3.2;
    const lintelY = deckHeightAboveCenter + 3.4;
    const lintel = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
    lintel.scale.set(lintelW, 3.8, archThickness * 1.28);
    lintel.position.set(0, lintelY, 0);
    lintel.castShadow = true;
    lintel.receiveShadow = true;
    g.add(lintel);

    const trim = new THREE.Mesh(shared.geos.unitBox, shared.mats.terracotta);
    trim.scale.set(lintelW + 1.4, 1.05, archThickness * 1.38);
    trim.position.set(0, lintelY + 2.35, 0);
    g.add(trim);

    addCollider(
      chunk.index,
      'box',
      cx,
      cy + lintelY,
      cz,
      lintelW * 0.5,
      'arch',
      undefined,
      new THREE.Vector3(lintelW * 0.48, 2.2, archThickness * 0.58),
    );

    chunk.group.add(g);

    if (withPennants) {
      addPennant(chunk, cx - spanHalf * 0.62, cy + lintelY - 2.0, cz + archThickness * 0.72, 1.85, true, rng);
      addPennant(chunk, cx + spanHalf * 0.62, cy + lintelY - 2.0, cz + archThickness * 0.72, 1.85, true, rng);
      addPennant(chunk, cx - spanHalf * 0.85, cy + lintelY - 2.0, cz - archThickness * 0.72, 1.55, false, rng);
      addPennant(chunk, cx + spanHalf * 0.85, cy + lintelY - 2.0, cz - archThickness * 0.72, 1.55, false, rng);
    }
  }

  /**
   * Builds a multi-arch ancient stone aqueduct bridge spanning overhead between two cliffs.
   */
  function addHangingBridge(
    chunk: ChunkData,
    cx: number,
    cy: number,
    cz: number,
    halfSpan: number,
    deckOffsetY: number,
    rng: Rng,
  ): void {
    const deckY = cy + deckOffsetY;
    const totalW = halfSpan * 2;
    const deckDepth = 7.4;

    const deck = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
    deck.scale.set(totalW + 8, 3.2, deckDepth);
    deck.position.set(cx, deckY, cz);
    deck.castShadow = true;
    deck.receiveShadow = true;
    chunk.group.add(deck);

    // Side parapet rails
    for (const sz of [-1, 1] as const) {
      const rail = new THREE.Mesh(shared.geos.unitBox, shared.mats.terracotta);
      rail.scale.set(totalW + 8.6, 1.35, 0.9);
      rail.position.set(cx, deckY + 2.15, cz + sz * (deckDepth * 0.5 - 0.35));
      chunk.group.add(rail);

      // Decorative parapet stone posts
      for (let p = -3; p <= 3; p++) {
        const post = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
        post.scale.set(1.2, 2.2, 1.2);
        post.position.set(cx + p * (totalW / 6.2), deckY + 2.6, cz + sz * (deckDepth * 0.5 - 0.35));
        chunk.group.add(post);
      }
    }

    // Bridge deck collider — leaves huge wide-open air directly underneath!
    addCollider(
      chunk.index,
      'box',
      cx,
      deckY,
      cz,
      halfSpan,
      'bridge',
      undefined,
      new THREE.Vector3((totalW + 6) * 0.5, 1.85, deckDepth * 0.46),
    );

    // Outer supporting stone arches leaving the central ±20m wide open for threading
    for (const side of [-1, 1] as const) {
      const archBaseX = cx + side * (halfSpan - 12);
      const pier = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
      pier.scale.set(5.4, 24, 6.2);
      pier.position.set(archBaseX, deckY - 12, cz);
      pier.castShadow = true;
      pier.receiveShadow = true;
      chunk.group.add(pier);

      addCollider(
        chunk.index,
        'box',
        archBaseX,
        deckY - 12,
        cz,
        3.2,
        'bridge',
        undefined,
        new THREE.Vector3(2.5, 11.6, 2.9),
      );

      // Hanging diagonal spandrel struts beneath bridge shoulders
      const strut = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
      strut.scale.set(11.5, 2.4, 5.2);
      strut.position.set(cx + side * (halfSpan - 19), deckY - 3.6, cz);
      strut.rotation.z = side * 0.34;
      chunk.group.add(strut);

      // Fluttering crimson banners draping under the bridge arch
      addPennant(chunk, cx + side * 12.5, deckY - 1.5, cz + deckDepth * 0.52, 2.0, true, rng);
      addPennant(chunk, cx + side * 12.5, deckY - 1.5, cz - deckDepth * 0.52, 1.75, false, rng);
    }
  }

  /**
   * Generates slender karst spires for the Spire Ring-Run archetype.
   */
  function addKarstSpire(
    chunk: ChunkData,
    x: number,
    midY: number,
    z: number,
    radius: number,
    height: number,
    rng: Rng,
  ): void {
    const geo = createSpireGeo(radius, height, randRange(rng, 0, Math.PI * 2));
    chunk.disposableGeos.push(geo);

    const g = new THREE.Group();
    g.position.set(x, midY, z);

    const rock = new THREE.Mesh(geo, shared.mats.limestoneStrata);
    rock.castShadow = true;
    rock.receiveShadow = true;
    g.add(rock);

    const cap = new THREE.Mesh(shared.geos.rockChip, shared.mats.foliageLight);
    cap.scale.set(radius * 0.7, 1.4, radius * 0.7);
    cap.position.y = height * 0.5 + 0.1;
    g.add(cap);

    if (rng() > 0.35) {
      addCypress(g, randRange(rng, -radius * 0.25, radius * 0.25), height * 0.5 + 0.4, randRange(rng, -radius * 0.25, radius * 0.25), randRange(rng, 0.75, 1.18), rng);
    }

    if (rng() > 0.65) {
      addPennant(chunk, x + radius * 0.65, midY + height * 0.42, z, 1.25, rng() > 0.45, rng);
    }

    addHangingChips(g, 0, 0, 0, radius * 0.9, radius * 0.9, height * 0.55, 2, rng);

    chunk.group.add(g);

    addCollider(chunk.index, 'cylinder', x, midY + height * 0.08, z, radius * 0.84, 'spire', height * 0.44);
  }

  /**
   * Builds vast scenic islands far out to the left and right for cinematic horizon depth.
   */
  function addScenicOuterIslands(chunk: ChunkData, zCenter: number, midX: number, midY: number, rng: Rng): void {
    const count = 4;
    for (let i = 0; i < count; i++) {
      const side = i % 2 === 0 ? -1 : 1;
      const dist = randRange(rng, 78, 174);
      const sx = clamp(midX + side * dist, -205, 205);
      const sz = zCenter + randRange(rng, -L * 0.44, L * 0.44);
      const sy = clamp(midY + randRange(rng, -34, 42), WORLD_CONSTANTS.OCEAN_Y + 34, WORLD_CONSTANTS.CEILING_Y - 12);
      const rx = randRange(rng, 16, 36);
      const rz = randRange(rng, 14, 34);
      const depth = randRange(rng, 24, 58);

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
      );

      // Occasional distant architectural silhouette for storybook magic
      const ornament = rng();
      if (ornament > 0.72) {
        addColumn(island, randRange(rng, -4, 4), 1.0, randRange(rng, -4, 4), randRange(rng, 7, 13), rng() > 0.5);
        addColumn(island, randRange(rng, -6, 6), 1.0, randRange(rng, -6, 6), randRange(rng, 6, 11), true);
      } else if (ornament > 0.5 && rx > 20) {
        addWindmill(chunk, island, randRange(rng, -4, 4), 0.9, randRange(rng, -4, 4), randRange(rng, -0.8, 0.8), rng);
      } else if (ornament > 0.36) {
        addObelisk(island, randRange(rng, -3, 3), 1.0, randRange(rng, -3, 3), randRange(rng, 10, 17), chunk.index, false);
      }
    }
  }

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
      // Hero opening vista: perfectly straight and gentle into the first gleaming arch & ring!
      p0x = 0;
      p0y = 16;
      m0x = 0;
      m0y = 0;
      p1x = 0;
      p1y = 18;
      m1x = 4;
      m1y = 2;
    } else {
      const targetRangeX = 52;
      p1x = clamp(p0x + randRange(rng, -42, 42), -targetRangeX, targetRangeX);
      p1y = clamp(p0y + randRange(rng, -13, 15), 8, 48);
      m1x = randRange(rng, -24, 24);
      m1y = randRange(rng, -8, 8);
    }

    prevExitX = p1x;
    prevExitY = p1y;
    prevExitSlopeX = m1x;
    prevExitSlopeY = m1y;

    return { chunkIndex, zEntry, zExit, p0x, p0y, p1x, p1y, m0x, m0y, m1x, m1y };
  }

  function pickArchetype(chunkIndex: number, rng: Rng): Archetype {
    if (chunkIndex === 0) return 0; // Hero Twin Arch Canyon intro
    if (chunkIndex > 0 && chunkIndex % WORLD_CONSTANTS.RINGS_PER_SECTOR === 0) return 4; // Grand Sanctuary Gate
    // Smooth cycle mixed with deterministic variation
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
      thermalVisuals: [],
      ringVisuals: [],
      mineVisuals: [],
    };
    chunks.set(chunkIndex, chunk);

    // Emit smooth waypoints for autopilot & spline guidance
    const wpCount = 5;
    for (let i = 0; i < wpCount; i++) {
      const z = lerp(curve.zEntry, curve.zExit, (i + 0.5) / wpCount);
      sampleCurve(curve, z, tmpVec);
      waypoints.push({
        pos: tmpVec.clone(),
        chunkIndex,
      });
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
      // 1. TWIN ARCH CANYON
      const ringZ = chunkIndex === 0 ? -62 : zCenter - 12;
      const ringPt = sampleCurve(curve, ringZ, new THREE.Vector3());
      const sideCliffOffset = chunkIndex === 0 ? 35 : 33;

      // Towering sculpted left & right limestone floating cliffs
      addSculptedIsland(
        chunk,
        ringPt.x - sideCliffOffset - randRange(rng, 4, 9),
        ringPt.y + randRange(rng, 6, 13),
        ringPt.z + randRange(rng, -8, 12),
        randRange(rng, 19, 25),
        randRange(rng, 22, 29),
        randRange(rng, 38, 52),
        rng,
        true,
        6,
      );
      addSculptedIsland(
        chunk,
        ringPt.x + sideCliffOffset + randRange(rng, 4, 9),
        ringPt.y + randRange(rng, 4, 14),
        ringPt.z + randRange(rng, -12, 10),
        randRange(rng, 19, 25),
        randRange(rng, 22, 28),
        randRange(rng, 38, 54),
        rng,
        true,
        6,
      );

      // Monumental ancient marble arch framing the glowing Ring Gate
      addMonumentArch(chunk, ringPt.x, ringPt.y, ringPt.z, 23.5, 22.5, 4.4, true, rng);
      addRingGate(chunk, ringPt.x, ringPt.y, ringPt.z, false, rng);

      // Rewarding golden ribbon of Sun Shards sweeping right through the arch
      addShardArc(
        chunk,
        pEarly.x,
        pEarly.y + 1.5,
        chunkIndex === 0 ? -16 : pEarly.z + 18,
        ringPt.x,
        ringPt.y,
        ringPt.z + 14,
        chunkIndex === 0 ? 0 : randRange(rng, -5, 5),
        chunkIndex === 0 ? 2.2 : 3.2,
        5,
      );

      if (chunkIndex === 0) {
        // Extra heroic welcoming flank islands farther forward for instant trailer-shot framing
        addSculptedIsland(chunk, -46, 8, -6, 16, 15, 32, rng, true, 4);
        addSculptedIsland(chunk, 48, 11, -18, 17, 15, 34, rng, true, 4);
        // Subtle glowing trail past the first ring into chunk 1
        addShardArc(chunk, 0, 18, -76, 0, 18, -98, 0, 1.5, 3);
      } else if (chunkIndex >= 2) {
        // Optional distant flanks mine
        addMine(chunk, ringPt.x + (rng() > 0.5 ? 1 : -1) * 18.5, ringPt.y + randRange(rng, -6, 7), ringPt.z + 36, rng);
      }
    } else if (archetype === 1) {
      // 2. SPIRE RING-RUN
      const r1Pt = sampleCurve(curve, zCenter + 44, new THREE.Vector3());
      const r2Pt = sampleCurve(curve, zCenter - 46, new THREE.Vector3());
      r2Pt.y = Math.min(r2Pt.y + 7, 52);

      // Ascending pair of Ring Gates
      addRingGate(chunk, r1Pt.x, r1Pt.y, r1Pt.z, false, rng);
      addRingGate(chunk, r2Pt.x, r2Pt.y, r2Pt.z, false, rng);

      // Shimmering golden Thermal Updraft column between the rings to ride skyward
      const thPt = sampleCurve(curve, zCenter, new THREE.Vector3());
      addThermal(chunk, thPt.x + randRange(rng, -5, 5), thPt.y - 36, thPt.y + 46, thPt.z, 13.5, rng);

      // Dramatic spiraling cluster of slender karst sea-stacks (safe clearance >= 23m!)
      const spireCount = 6;
      for (let i = 0; i < spireCount; i++) {
        const u = (i + 0.5) / spireCount;
        const sz = lerp(curve.zEntry - 18, curve.zExit + 18, u);
        const sPt = sampleCurve(curve, sz, new THREE.Vector3());
        const side = i % 2 === 0 ? -1 : 1;
        const offsetX = side * randRange(rng, 25, 42);
        const sRadius = randRange(rng, 4.8, 7.8);
        const sHeight = randRange(rng, 34, 66);
        addKarstSpire(chunk, sPt.x + offsetX, sPt.y + randRange(rng, -10, 8), sz, sRadius, sHeight, rng);
      }

      // Spiraling arc of golden Sun Shards connecting ring 1 -> thermal -> ring 2
      addShardArc(chunk, r1Pt.x, r1Pt.y, r1Pt.z - 12, r2Pt.x, r2Pt.y, r2Pt.z + 12, randRange(rng, -7, 7), 4.5, 6);

      if (chunkIndex >= 2) {
        const side = rng() > 0.5 ? 1 : -1;
        addMine(chunk, thPt.x + side * 20, thPt.y + 2, thPt.z + 12, rng);
      }
    } else if (archetype === 2) {
      // 3. WINDMILL ATOLL
      const side = rng() > 0.5 ? 1 : -1;
      const islandX = mid.x + side * 34;
      const islandY = mid.y - 8;
      const islandZ = zCenter;

      const atoll = addSculptedIsland(
        chunk,
        islandX,
        islandY,
        islandZ,
        24,
        26,
        36,
        rng,
        true,
        7,
      );

      // Large spinning Mediterranean timber-and-linen windmill facing the flight path
      const millLocalX = -side * 7.5;
      const millLocalZ = 5.5;
      const millWorldPos = new THREE.Vector3(islandX + millLocalX, islandY + 0.8, islandZ + millLocalZ);
      addWindmill(chunk, atoll, millLocalX, 0.8, millLocalZ, -side * 0.65, rng, millWorldPos);

      // Classic Ghibli ruined stone viaduct pillars trailing off the far edge into the clouds
      for (let v = 0; v < 3; v++) {
        addColumn(atoll, side * (8 + v * 5.2), 0.7, -4 - v * 3.8, 11 - v * 1.4, v === 2);
      }
      addPennant(chunk, islandX - side * 12, islandY + 12.5, islandZ - 6, 1.5, true, rng);

      // Opposite smaller flanking cliff for depth balance
      addSculptedIsland(
        chunk,
        mid.x - side * 48,
        mid.y + randRange(rng, 2, 12),
        zCenter - 26,
        15,
        14,
        28,
        rng,
        true,
        4,
      );

      // Sweeping Ring Gate skimming gracefully past the spinning windmill sails
      const ringPt = sampleCurve(curve, zCenter + 8, new THREE.Vector3());
      addRingGate(chunk, ringPt.x, ringPt.y, ringPt.z, false, rng);

      // Golden arc of shards banking past the windmill
      addShardArc(
        chunk,
        pEarly.x - side * 5,
        pEarly.y + 1,
        pEarly.z + 18,
        pLate.x + side * 4,
        pLate.y + 1.5,
        pLate.z - 8,
        -side * 4,
        3.5,
        6,
      );

      if (chunkIndex >= 3) {
        addMine(chunk, ringPt.x - side * 20, ringPt.y + randRange(rng, -5, 6), ringPt.z - 32, rng);
      }
    } else if (archetype === 3) {
      // 4. HANGING BRIDGE THREAD
      const bridgeZ = zCenter;
      const bPt = sampleCurve(curve, bridgeZ, new THREE.Vector3());
      const halfSpan = 35;

      // Twin cliff anchor islands on left and right
      addSculptedIsland(
        chunk,
        bPt.x - halfSpan - 12,
        bPt.y + 12,
        bridgeZ,
        19,
        22,
        42,
        rng,
        true,
        5,
      );
      addSculptedIsland(
        chunk,
        bPt.x + halfSpan + 12,
        bPt.y + 12,
        bridgeZ,
        19,
        22,
        42,
        rng,
        true,
        5,
      );

      // Graceful arched stone aqueduct bridge high overhead
      addHangingBridge(chunk, bPt.x, bPt.y, bridgeZ, halfSpan, 19.5, rng);

      // Central Ring Gate hanging cleanly underneath the bridge!
      addRingGate(chunk, bPt.x, bPt.y, bridgeZ, false, rng);

      // Straight-into-gentle-S arc of shards guiding straight under the bridge
      addShardArc(chunk, pEarly.x, pEarly.y, pEarly.z + 10, bPt.x, bPt.y, bridgeZ + 12, 0, 2.0, 4);
      addShardArc(chunk, bPt.x, bPt.y, bridgeZ - 14, pLate.x, pLate.y, pLate.z - 10, 0, 1.8, 3);

      // Flanking sky-mines starting gently at chunk >= 2 (clear of center safe line!)
      if (chunkIndex >= 2) {
        const mineSpread = Math.max(17.5, 22 - Math.min(4, chunkIndex * 0.3));
        addMine(chunk, bPt.x - mineSpread, bPt.y + randRange(rng, -5, 5), bridgeZ + 38, rng);
        addMine(chunk, bPt.x + mineSpread, bPt.y + randRange(rng, -5, 5), bridgeZ + 38, rng);
        if (chunkIndex >= 4) {
          addMine(chunk, bPt.x + (rng() > 0.5 ? 1 : -1) * 19, bPt.y + randRange(rng, -7, 7), bridgeZ - 42, rng);
        }
      }
    } else {
      // 5. GRAND SANCTUARY GATE (Ceremonial Sector Ring!)
      const gPt = sampleCurve(curve, zCenter, new THREE.Vector3());

      // Wide glowing golden Sector Ring Gate
      addRingGate(chunk, gPt.x, gPt.y, gPt.z, true, rng);

      // Monumental classical marble colonnade & twin gilded obelisks on flanking terrace cliffs
      for (const side of [-1, 1] as const) {
        const cliffX = gPt.x + side * 34;
        const cliffY = gPt.y - 4;
        addSculptedIsland(chunk, cliffX, cliffY, gPt.z, 21, 28, 44, rng, true, 5);

        // Tall obelisk with gilded brass apex framing the gate
        addObelisk(chunk.group, gPt.x + side * 24, cliffY + 0.6, gPt.z + 6, 22, chunkIndex, true);

        // Row of fluted classical marble columns along the terrace
        for (let c = -1; c <= 1; c++) {
          addColumn(chunk.group, gPt.x + side * 32, cliffY + 0.6, gPt.z + c * 11.5, 13.5, false);
        }

        // Overhead stone architrave uniting the colonnade columns
        const beam = new THREE.Mesh(shared.geos.unitBox, shared.mats.marble);
        beam.scale.set(3.2, 1.9, 28);
        beam.position.set(gPt.x + side * 32, cliffY + 15.8, gPt.z);
        beam.castShadow = true;
        chunk.group.add(beam);

        // Twin ceremonial banners flanking the sanctuary approach
        addPennant(chunk, gPt.x + side * 20, gPt.y + 18, gPt.z + 20, 2.1, side < 0, rng);
        addPennant(chunk, gPt.x + side * 20, gPt.y + 16, gPt.z - 20, 1.9, side > 0, rng);
      }

      // Grand ascending procession of golden Sun Shards leading into the Sanctuary Gate
      addShardArc(chunk, pEarly.x, pEarly.y, pEarly.z + 18, gPt.x, gPt.y, gPt.z + 14, 0, 3.0, 5);
      addShardArc(chunk, gPt.x, gPt.y, gPt.z - 16, pLate.x, pLate.y, pLate.z - 12, 0, 2.4, 3);

      // Gentle soaring thermal after the sanctuary gate for cinematic lift into the next sector
      addThermal(chunk, pLate.x + randRange(rng, -10, 10), pLate.y - 34, pLate.y + 42, pLate.z - 10, 12.5, rng);

      if (chunkIndex >= 4) {
        addMine(chunk, gPt.x - 21, gPt.y + 6, gPt.z + 44, rng);
        addMine(chunk, gPt.x + 21, gPt.y - 4, gPt.z + 44, rng);
      }
    }

    // Vast scenic outer islands framing both horizons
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

    // Filter live tracking arrays cleanly in-place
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

    // Recycle chunks behind the horizon
    for (const idx of Array.from(chunks.keys())) {
      if (idx < minChunk) {
        removeChunk(idx);
      }
    }

    // Generate any missing chunks forward in strict sequence so splines chain seamlessly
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

    // Immediately populate chunks 0..VISIBLE_CHUNKS_AHEAD for instant trailer-shot vista
    for (let i = 0; i <= WORLD_CONSTANTS.VISIBLE_CHUNKS_AHEAD; i++) {
      generateChunk(i);
    }
    applyBiomeTint(currentBiome);
  }

  function markRingPassed(ring: WorldRing): void {
    if (ring.passed) return;
    ring.passed = true;
    ring.passAnim = 0.001;
    ring.glowMat.color.set('#b8f5c8');
    ring.glowMat.emissive.set('#6ee7a8');
    ring.glowMat.emissiveIntensity = 2.6;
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

    // Animate golden Sun Shards
    for (let i = 0; i < shards.length; i++) {
      const s = shards[i];
      if (s.collected) continue;
      if (!s.magnetized) {
        const bob = Math.sin(elapsed * 2.8 + s.phase) * 0.72;
        s.pos.y = s.baseY + bob;
      }
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.y = elapsed * 2.1 + s.phase;
    }

    // Animate per-chunk set pieces
    for (const chunk of chunks.values()) {
      // Windmills
      for (let i = 0; i < chunk.windmills.length; i++) {
        const w = chunk.windmills[i];
        w.rotor.rotation.z = elapsed * w.speed + w.phase;
      }

      // Fluttering cloth pennants (hinged traveling sine wave)
      for (let i = 0; i < chunk.pennants.length; i++) {
        const p = chunk.pennants[i];
        for (let s = 0; s < p.segments.length; s++) {
          const wave = Math.sin(elapsed * p.speed + p.phase - s * 1.15);
          p.segments[s].rotation.x = wave * p.amp * (1 + s * 0.35);
          p.segments[s].rotation.z = Math.cos(elapsed * (p.speed * 0.65) + p.phase - s * 0.8) * (p.amp * 0.25);
        }
      }

      // Ring Gates
      for (let i = 0; i < chunk.ringVisuals.length; i++) {
        const rv = chunk.ringVisuals[i];
        const r = rv.ring;

        const spinBoost = r.passed && r.passAnim > 0 && r.passAnim < 1 ? 4.8 * (1 - r.passAnim) : 0;
        r.innerGyro.rotation.z += dt * (0.48 + spinBoost);
        r.innerGyro.rotation.y = Math.sin(elapsed * 0.75 + rv.phase) * 0.22;
        if (rv.gyro2) {
          rv.gyro2.rotation.z -= dt * (0.72 + spinBoost * 1.2);
          rv.gyro2.rotation.x = Math.cos(elapsed * 0.9 + rv.phase) * 0.28;
        }

        // Gentle pulsing crystal nodes
        const pulse = 1 + Math.sin(elapsed * 3.1 + rv.phase) * 0.14;
        for (let c = 0; c < rv.crystalNodes.length; c++) {
          rv.crystalNodes[c].rotation.y = elapsed * 1.4 + c;
          rv.crystalNodes[c].scale.setScalar((r.isSectorGate ? 1.22 : 0.92) * pulse);
        }

        if (r.passed && r.passAnim > 0 && r.passAnim < 1) {
          r.passAnim = Math.min(1, r.passAnim + dt * 1.25);
          const ease = 1 - Math.pow(1 - r.passAnim, 3);
          rv.passWave.visible = true;
          rv.passWave.scale.setScalar(1 + ease * 1.65);
          rv.passWaveMat.opacity = (1 - ease) * 0.85;
          r.glowMat.emissiveIntensity = lerp(2.6, 0.75, ease);
          if (r.passAnim >= 1) {
            rv.passWave.visible = false;
            rv.passWaveMat.opacity = 0;
          }
        }
      }

      // Thermal Updraft Columns
      for (let i = 0; i < chunk.thermalVisuals.length; i++) {
        const tv = chunk.thermalVisuals[i];
        const height = tv.thermal.topY - tv.thermal.bottomY;
        const halfH = height * 0.5;
        for (let r = 0; r < tv.rings.length; r++) {
          const entry = tv.rings[r];
          const progress = (entry.offset + elapsed * entry.speed) % 1;
          entry.obj.position.y = -halfH + progress * height;
          entry.obj.rotation.z += dt * entry.rotSpeed;
          const fade = Math.sin(progress * Math.PI);
          entry.obj.scale.x = tv.thermal.radius * (0.72 + fade * 0.34);
          entry.obj.scale.y = tv.thermal.radius * (0.72 + fade * 0.34);
        }
        for (let s = 0; s < tv.streaks.length; s++) {
          const entry = tv.streaks[s];
          const progress = (entry.offset + elapsed * entry.speed) % 1;
          entry.obj.position.y = -halfH + progress * height;
          entry.obj.scale.y = 0.65 + Math.sin(progress * Math.PI) * 0.9;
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
    group.clear();
  }

  // Initialize immediately so the caller has a lush world ready on frame 0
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
