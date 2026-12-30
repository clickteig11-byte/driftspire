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
    skyZenith: '#1a5696',
    skyMid: '#5a9ed4',
    skyHorizon: '#f2cfa0',
    sunColor: '#fff3cf',
    sunHaloColor: '#ffbf6e',
    fogColor: '#d9c5ab',
    fogDensity: 0.00145,
    ambientSky: '#7ec0f2',
    ambientGround: '#4e6f7a',
    sunLightColor: '#ffe0a8',
    sunLightIntensity: 3.3,
    sunDirection: [-0.66, 0.36, -0.66],
    oceanShallow: '#1b99a8',
    oceanDeep: '#0c355b',
    oceanSpecular: '#ffdfb0',
    cloudLit: '#fff7e8',
    cloudShadow: '#6d87aa',
    rockTint: '#e3cfa9',
    foliageTint: '#3a7a4a',
    ringGlow: '#f2c15a',
  },
  saffron: {
    id: 'saffron',
    name: 'Saffron Archipelago',
    sectorRoman: 'II',
    skyZenith: '#0f448a',
    skyMid: '#3f8ad0',
    skyHorizon: '#f5e1b8',
    sunColor: '#fff9e0',
    sunHaloColor: '#ffd97a',
    fogColor: '#e6dcc9',
    fogDensity: 0.00132,
    ambientSky: '#90ccff',
    ambientGround: '#8a8268',
    sunLightColor: '#fff0cc',
    sunLightIntensity: 3.5,
    sunDirection: [0.60, 0.50, -0.62],
    oceanShallow: '#17a0bb',
    oceanDeep: '#082c58',
    oceanSpecular: '#fff0c4',
    cloudLit: '#ffffff',
    cloudShadow: '#5d7ea6',
    rockTint: '#ede2cb',
    foliageTint: '#3d8645',
    ringGlow: '#f5cc58',
  },
  vermilion: {
    id: 'vermilion',
    name: 'Vermilion Spire',
    sectorRoman: 'III',
    skyZenith: '#16204c',
    skyMid: '#6b426b',
    skyHorizon: '#f28c52',
    sunColor: '#ffdca3',
    sunHaloColor: '#ff7038',
    fogColor: '#b87868',
    fogDensity: 0.00165,
    ambientSky: '#9a7aa8',
    ambientGround: '#3d3448',
    sunLightColor: '#ffa563',
    sunLightIntensity: 3.4,
    sunDirection: [-0.58, 0.22, -0.78],
    oceanShallow: '#1f6480',
    oceanDeep: '#0d1a38',
    oceanSpecular: '#ffaa6b',
    cloudLit: '#ffcca0',
    cloudShadow: '#423659',
    rockTint: '#d89c7e',
    foliageTint: '#2b5944',
    ringGlow: '#f59842',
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
  RINGS_PER_SECTOR: 4,
  CAMPAIGN_RINGS: 12,
  COMBO_DURATION: 5.5,
} as const;
