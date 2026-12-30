export type GamePhase = 'title' | 'playing' | 'paused' | 'crashed';

export type CameraMode = 'chase' | 'close' | 'cinema';

export type LiveryId = 'albatross' | 'kestrel' | 'heron';

export type BiomeId = 'halcyon' | 'saffron' | 'vermilion';

export interface LiveryConfig {
  id: LiveryId;
  name: string;
  tagline: string;
  hullHex: string;
  wingHex: string;
  stripeHex: string;
  trimHex: string;
  trailHex: string;
  swatchPrimary: string;
  swatchAccent: string;
}

export const LIVERIES: Record<LiveryId, LiveryConfig> = {
  albatross: {
    id: 'albatross',
    name: 'Albatross',
    tagline: 'Ivory & Burnished Brass',
    hullHex: '#f5efe2',
    wingHex: '#ede3cf',
    stripeHex: '#c85a32',
    trimHex: '#c9a24b',
    trailHex: '#fff3d1',
    swatchPrimary: '#f5efe2',
    swatchAccent: '#c85a32',
  },
  kestrel: {
    id: 'kestrel',
    name: 'Kestrel',
    tagline: 'Terracotta & Sun Gold',
    hullHex: '#b94128',
    wingHex: '#d35d3b',
    stripeHex: '#f5ebd6',
    trimHex: '#e2b956',
    trailHex: '#ffd796',
    swatchPrimary: '#b94128',
    swatchAccent: '#e2b956',
  },
  heron: {
    id: 'heron',
    name: 'Heron',
    tagline: 'Aegean Teal & Parchment',
    hullHex: '#1f5e68',
    wingHex: '#2f7c86',
    stripeHex: '#f2e8d5',
    trimHex: '#d9a441',
    trailHex: '#b8f2eb',
    swatchPrimary: '#1f5e68',
    swatchAccent: '#d9a441',
  },
};

export const LIVERY_ORDER: readonly LiveryId[] = ['albatross', 'kestrel', 'heron'];

export interface BiomePalette {
  id: BiomeId;
  name: string;
  sectorRoman: string;
  skyZenith: string;
  skyMid: string;
  skyHorizon: string;
  sunColor: string;
  sunHaloColor: string;
  fogColor: string;
  fogDensity: number;
  ambientSky: string;
  ambientGround: string;
  sunLightColor: string;
  sunLightIntensity: number;
  sunDirection: [number, number, number];
  oceanShallow: string;
  oceanDeep: string;
  oceanSpecular: string;
  cloudLit: string;
  cloudShadow: string;
  rockTint: string;
  foliageTint: string;
  ringGlow: string;
}

export const BIOMES: Record<BiomeId, BiomePalette> = {
  halcyon: {
    id: 'halcyon',
    name: 'Halcyon Reach',
    sectorRoman: 'I',
    skyZenith: '#28649c',
    skyMid: '#7cb1cf',
    skyHorizon: '#f8d7b2',
    sunColor: '#fff6da',
    sunHaloColor: '#ffc880',
    fogColor: '#ecd4b8',
    fogDensity: 0.0021,
    ambientSky: '#9ed2f0',
    ambientGround: '#c9a67d',
    sunLightColor: '#ffe7be',
    sunLightIntensity: 2.8,
    sunDirection: [-0.48, 0.34, -0.81],
    oceanShallow: '#2f9ca4',
    oceanDeep: '#103c5d',
    oceanSpecular: '#ffdfb0',
    cloudLit: '#fff8ec',
    cloudShadow: '#a7b6c8',
    rockTint: '#e6d3b5',
    foliageTint: '#3e7a4f',
    ringGlow: '#ffcf6b',
  },
  saffron: {
    id: 'saffron',
    name: 'Saffron Archipelago',
    sectorRoman: 'II',
    skyZenith: '#164d8f',
    skyMid: '#5c9cd1',
    skyHorizon: '#f4e4c1',
    sunColor: '#fffbe8',
    sunHaloColor: '#ffe18f',
    fogColor: '#e2dfc8',
    fogDensity: 0.0018,
    ambientSky: '#a8dcff',
    ambientGround: '#d8be8f',
    sunLightColor: '#fff4d6',
    sunLightIntensity: 3.1,
    sunDirection: [0.42, 0.56, -0.71],
    oceanShallow: '#21a0b8',
    oceanDeep: '#0c2f59',
    oceanSpecular: '#fff0c4',
    cloudLit: '#ffffff',
    cloudShadow: '#8eaac7',
    rockTint: '#efe5d1',
    foliageTint: '#488844',
    ringGlow: '#ffd95e',
  },
  vermilion: {
    id: 'vermilion',
    name: 'Vermilion Spire',
    sectorRoman: 'III',
    skyZenith: '#1e2854',
    skyMid: '#7d4d70',
    skyHorizon: '#f59962',
    sunColor: '#ffe4b3',
    sunHaloColor: '#ff7a45',
    fogColor: '#d99372',
    fogDensity: 0.0023,
    ambientSky: '#c78da8',
    ambientGround: '#6e493e',
    sunLightColor: '#ffad73',
    sunLightIntensity: 2.9,
    sunDirection: [-0.32, 0.16, -0.93],
    oceanShallow: '#2c6d82',
    oceanDeep: '#121c3a',
    oceanSpecular: '#ffaa6b',
    cloudLit: '#ffd2a8',
    cloudShadow: '#5b4363',
    rockTint: '#d8a586',
    foliageTint: '#2e5d47',
    ringGlow: '#ff9f45',
  },
};

export const BIOME_ORDER: readonly BiomeId[] = ['halcyon', 'saffron', 'vermilion'];

export type CalloutTone = 'ring' | 'graze' | 'shard' | 'thermal' | 'sector' | 'roll' | 'best' | 'warn';

export interface HudCallout {
  id: number;
  label: string;
  sublabel?: string;
  tone: CalloutTone;
}

export type MedalTier = 'none' | 'bronze' | 'silver' | 'gold' | 'ace';

export interface HudSnapshot {
  phase: GamePhase;
  score: number;
  bestScore: number;
  isNewBest: boolean;
  distance: number;
  speed: number;          // m/s scaled for display (knots-ish feel)
  speedRatio: number;     // 0..1 normalized
  altitude: number;       // meters above sea level
  boost: number;          // 0..1
  isBoosting: boolean;
  isRolling: boolean;
  rollCooldown: number;   // 0..1 (1 = ready)
  combo: number;
  comboTimer: number;     // 0..1 remaining before combo decays
  ringsPassed: number;
  shardsCollected: number;
  grazes: number;
  sector: number;
  biomeId: BiomeId;
  biomeName: string;
  sectorRoman: string;
  cameraMode: CameraMode;
  muted: boolean;
  livery: LiveryId;
  medal: MedalTier;
  crashReason: string;
  reticleX: number;       // -1..1 screen nudge
  reticleY: number;       // -1..1 screen nudge
  bankAngle: number;      // radians for horizon indicator
  inThermal: boolean;
  nearMissPulse: number;  // 0..1
  sunSurge: boolean;      // fever hyperflow active at combo >= 5
  diveCharge: number;     // 0..1 slingshot charge built while diving
  bestCombo: number;
  bullseyes: number;
  minesShattered: number;
  pointsToBest: number;   // > 0 when chasing an existing best score within reach
  badges: readonly string[];
  callout: HudCallout | null;
  fps: number;
}

export interface FlightInput {
  steerX: number;         // -1 (left) .. +1 (right)
  steerY: number;         // -1 (down/dive) .. +1 (up/climb)
  boost: boolean;
  rollTrigger: number;    // -1 left roll, +1 right roll, 0 none
}

/** Flight & world constants shared across systems */
export const WORLD_CONSTANTS = {
  OCEAN_Y: -55,
  CEILING_Y: 118,
  MIN_FLIGHT_Y: -44,
  BOUNDARY_X: 165,
  CHUNK_LENGTH: 210,
  VISIBLE_CHUNKS_AHEAD: 6,
  VISIBLE_CHUNKS_BEHIND: 1,
  BASE_SPEED: 48,
  MIN_SPEED: 30,
  MAX_SPEED: 96,
  BOOST_SPEED: 112,
  PLAYER_RADIUS: 1.9,
  GRAZE_MARGIN: 6.2,
  RINGS_PER_SECTOR: 5,
  COMBO_DURATION: 5.5,
} as const;
