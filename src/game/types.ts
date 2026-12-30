export type GamePhase = 'title' | 'playing' | 'paused' | 'crashed' | 'victory';

export type GameMode = 'campaign' | 'endless';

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
    skyZenith: '#144e92',
    skyMid: '#559ad6',
    skyHorizon: '#f8d098',
    sunColor: '#fff5d4',
    sunHaloColor: '#ffba5c',
    fogColor: '#dec6a6',
    fogDensity: 0.00142,
    ambientSky: '#7ec0f2',
    ambientGround: '#4e6f7a',
    sunLightColor: '#ffdea0',
    sunLightIntensity: 3.35,
    sunDirection: [-0.66, 0.36, -0.66],
    oceanShallow: '#189ca8',
    oceanDeep: '#0a3358',
    oceanSpecular: '#ffe0a8',
    cloudLit: '#fff7e8',
    cloudShadow: '#6d87aa',
    rockTint: '#e8d2a9',
    foliageTint: '#367c47',
    ringGlow: '#f5c252',
  },
  saffron: {
    id: 'saffron',
    name: 'Saffron Archipelago',
    sectorRoman: 'II',
    skyZenith: '#1d4f6e',
    skyMid: '#b58d58',
    skyHorizon: '#ffe094',
    sunColor: '#fff0b8',
    sunHaloColor: '#ffae3b',
    fogColor: '#e2bd78',
    fogDensity: 0.00148,
    ambientSky: '#e8c98a',
    ambientGround: '#8f6b3a',
    sunLightColor: '#ffd485',
    sunLightIntensity: 3.75,
    sunDirection: [0.55, 0.56, -0.62],
    oceanShallow: '#15a596',
    oceanDeep: '#09424b',
    oceanSpecular: '#ffda88',
    cloudLit: '#fff4d8',
    cloudShadow: '#806a52',
    rockTint: '#f0b868',
    foliageTint: '#7f8c2c',
    ringGlow: '#ffaa28',
  },
  vermilion: {
    id: 'vermilion',
    name: 'Vermilion Spire',
    sectorRoman: 'III',
    skyZenith: '#131642',
    skyMid: '#783b6e',
    skyHorizon: '#ff8559',
    sunColor: '#ffd6a8',
    sunHaloColor: '#ff6442',
    fogColor: '#b56e6e',
    fogDensity: 0.00168,
    ambientSky: '#8c68a8',
    ambientGround: '#3b2c44',
    sunLightColor: '#ff9b66',
    sunLightIntensity: 3.45,
    sunDirection: [-0.62, 0.20, -0.76],
    oceanShallow: '#28587a',
    oceanDeep: '#0e1432',
    oceanSpecular: '#ff9a72',
    cloudLit: '#ffbe9c',
    cloudShadow: '#3f2e5c',
    rockTint: '#cf826f',
    foliageTint: '#2b4f4a',
    ringGlow: '#ff8844',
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
  mode: GameMode;
  campaignTarget: number;
  elapsedTime: number;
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
  invertY: boolean;
  bloomEnabled: boolean;
  volume: number;         // 0..1
  livery: LiveryId;
  medal: MedalTier;
  crashReason: string;
  reticleX: number;       // -1..1 screen nudge
  reticleY: number;       // -1..1 screen nudge
  bankAngle: number;      // radians for horizon indicator
  inThermal: boolean;
  nearMissPulse: number;  // 0..1
  sunSurge: boolean;      // fever hyperflow active at combo >= 8
  diveCharge: number;     // 0..1 slingshot charge built while diving
  bestCombo: number;
  bullseyes: number;
  minesShattered: number;
  pointsToBest: number;   // > 0 when chasing an existing best score within reach
  badges: readonly string[];
  callout: HudCallout | null;
  fps: number;
  splitDelta?: number | null;
  splitLabel?: string | null;
  sectorGatesLeft?: number;
  sunSurgeTimer?: number;
  personalBestSplit?: number[];
  mineWarning?: number;
  hull?: number;
  maxHull?: number;
  kills?: number;
  wave?: number;
  enemiesAlive?: number;
  isFiring?: boolean;
  lockActive?: boolean;
  lockX?: number;
  lockY?: number;
  lockHpRatio?: number;
  incomingShot?: boolean;
  throttle?: number;
  isBraking?: boolean;
  mouseSteer?: boolean;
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
  RINGS_PER_SECTOR: 6,
  CAMPAIGN_RINGS: 18,
  RING_RADIUS: 9.0,
  SECTOR_RING_RADIUS: 10.4,
  RING_GRACE: 0.85,
  COMBO_DURATION: 3.6,
} as const;
