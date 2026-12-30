import * as THREE from 'three';
import type { BiomeId, BiomePalette } from './types';
import { BIOMES, WORLD_CONSTANTS } from './types';

export interface EnvironmentSystem {
  group: THREE.Group;
  sunLight: THREE.DirectionalLight;
  setTargetBiome: (biomeId: BiomeId) => void;
  snapToBiome: (biomeId: BiomeId) => void;
  refreshEnvironmentMap: (renderer: THREE.WebGLRenderer) => void;
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

const OCEAN_SIZE = 2600;
const OCEAN_SEGMENTS = 72;
const OCEAN_CELL_SIZE = OCEAN_SIZE / OCEAN_SEGMENTS;
const SKY_RADIUS = 1480;

const CLOUD_WRAP_Z_MIN = -1180;
const CLOUD_WRAP_Z_MAX = 320;
const CLOUD_WRAP_Z_SPAN = CLOUD_WRAP_Z_MAX - CLOUD_WRAP_Z_MIN;
const CLOUD_WRAP_X = 620;
const CLOUD_WRAP_X_SPAN = CLOUD_WRAP_X * 2;

const MIST_COUNT = 28;
const MIST_WRAP_Z_MIN = -1040;
const MIST_WRAP_Z_MAX = 220;
const MIST_WRAP_Z_SPAN = MIST_WRAP_Z_MAX - MIST_WRAP_Z_MIN;
const MIST_WRAP_X = 480;
const MIST_WRAP_X_SPAN = MIST_WRAP_X * 2;

const GOD_RAY_COUNT = 8;
const BIRD_FLOCK_COUNT = 6;
const BIRD_WRAP_Z_MIN = -620;
const BIRD_WRAP_Z_MAX = 140;
const BIRD_WRAP_Z_SPAN = BIRD_WRAP_Z_MAX - BIRD_WRAP_Z_MIN;

/** Shared GLSL NaN/Inf-proof math helpers prepended to every shader stage */
const GLSL_SAFE_MATH = /* glsl */ `
  float safePow(float a, float b) {
    return pow(max(a, 0.0001), b);
  }
  float safeSqrt(float x) {
    return sqrt(max(x, 0.0));
  }
  vec2 safeNorm2(vec2 v) {
    return v / max(length(v), 0.0001);
  }
  vec3 safeNorm3(vec3 v) {
    return v / max(length(v), 0.0001);
  }
  float safeExpNeg(float x) {
    return exp(-clamp(x, 0.0, 50.0));
  }
  vec3 clampHdr(vec3 c) {
    return clamp(c, vec3(0.0), vec3(8.0));
  }
`;

function biomeWeightsForId(id: BiomeId, out: THREE.Vector3): THREE.Vector3 {
  if (id === 'halcyon') return out.set(1, 0, 0);
  if (id === 'saffron') return out.set(0, 1, 0);
  return out.set(0, 0, 1);
}

interface CloudPuff {
  ox: number;
  oy: number;
  oz: number;
  width: number;
  height: number;
  seed: number;
  heightNorm: number; // 0 = flat base, 1 = sunlit crown
  edgeExposure: number; // 0 = core, 1 = outer billow
  roll: number;
}

interface CloudCluster {
  x: number;
  y: number;
  z: number;
  driftX: number;
  driftZ: number;
  bobPhase: number;
  bobAmp: number;
  puffs: CloudPuff[]; // Ordered belly-first, crowns-last for clean alpha layering
}

interface MistRibbon {
  x: number;
  y: number;
  z: number;
  width: number;
  length: number;
  rotY: number;
  driftX: number;
  driftZ: number;
  bobPhase: number;
  seed: number;
  opacity: number;
}

interface BirdFlock {
  cx: number;
  cy: number;
  cz: number;
  radiusX: number;
  radiusZ: number;
  orbitSpeed: number;
  bobAmp: number;
  bobFreq: number;
  phaseOffset: number;
  driftZ: number;
  dir: number; // +1 or -1
  members: BirdMember[];
}

interface BirdMember {
  angleOffset: number;
  radialOffset: number;
  heightOffset: number;
  flapPhase: number;
  flapSpeed: number;
  scale: number;
  shade: number;
}

interface LivePalette {
  skyZenith: THREE.Color;
  skyMid: THREE.Color;
  skyHorizon: THREE.Color;
  sunColor: THREE.Color;
  sunHaloColor: THREE.Color;
  fogColor: THREE.Color;
  fogDensity: number;
  ambientSky: THREE.Color;
  ambientGround: THREE.Color;
  sunLightColor: THREE.Color;
  sunLightIntensity: number;
  sunDirection: THREE.Vector3;
  oceanShallow: THREE.Color;
  oceanDeep: THREE.Color;
  oceanSpecular: THREE.Color;
  cloudLit: THREE.Color;
  cloudShadow: THREE.Color;
  rockTint: THREE.Color;
  biomeWeights: THREE.Vector3;
}

/** Deterministic PRNG (mulberry32) so skyscapes look crafted and consistent */
function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function wrapRange(value: number, min: number, span: number): number {
  let offset = (value - min) % span;
  if (offset < 0) offset += span;
  return min + offset;
}

function createLivePalette(biome: BiomePalette): LivePalette {
  return {
    skyZenith: new THREE.Color(biome.skyZenith),
    skyMid: new THREE.Color(biome.skyMid),
    skyHorizon: new THREE.Color(biome.skyHorizon),
    sunColor: new THREE.Color(biome.sunColor),
    sunHaloColor: new THREE.Color(biome.sunHaloColor),
    fogColor: new THREE.Color(biome.fogColor),
    fogDensity: biome.fogDensity,
    ambientSky: new THREE.Color(biome.ambientSky),
    ambientGround: new THREE.Color(biome.ambientGround),
    sunLightColor: new THREE.Color(biome.sunLightColor),
    sunLightIntensity: biome.sunLightIntensity,
    sunDirection: new THREE.Vector3(...biome.sunDirection).normalize(),
    oceanShallow: new THREE.Color(biome.oceanShallow),
    oceanDeep: new THREE.Color(biome.oceanDeep),
    oceanSpecular: new THREE.Color(biome.oceanSpecular),
    cloudLit: new THREE.Color(biome.cloudLit),
    cloudShadow: new THREE.Color(biome.cloudShadow),
    rockTint: new THREE.Color(biome.rockTint),
    biomeWeights: biomeWeightsForId(biome.id, new THREE.Vector3()),
  };
}

/* -------------------------------------------------------------------------- */
/*  OFFSCREEN PMREM IBL ENVIRONMENT DOME SHADER (strictly linear HDR)         */
/* -------------------------------------------------------------------------- */

const ENV_IBL_VERTEX_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  varying vec3 vDir;
  void main() {
    vDir = safeNorm3(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ENV_IBL_FRAGMENT_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uOceanShallow;
  uniform vec3 uOceanDeep;
  uniform vec3 uOceanSpecular;
  uniform vec3 uSunColor;
  uniform vec3 uSunHaloColor;
  uniform vec3 uSunDir;

  varying vec3 vDir;

  void main() {
    vec3 dir = safeNorm3(vDir);
    vec3 sunDir = safeNorm3(uSunDir);
    float h = dir.y;

    // Warm champagne-gold & luminous turquoise bounce tones derived from live biome palette
    vec3 champagneGold = mix(uSunHaloColor, vec3(1.0, 0.85, 0.58), 0.48);
    vec3 horizonCream = mix(uSkyHorizon, champagneGold, 0.30);
    vec3 warmTurquoise = mix(uOceanShallow, horizonCream, 0.36);

    vec3 col;
    if (h >= 0.0) {
      // Rich crisp sky dome gradient
      float tLow = smoothstep(0.0, 0.28, h);
      float tHigh = smoothstep(0.18, 0.90, h);
      col = mix(horizonCream, uSkyMid, safePow(tLow, 0.78));
      col = mix(col, uSkyZenith, safePow(tHigh, 0.85));

      // Warm Mie halo + bright solar specular lobe for metallic brass & clearcoat hulls
      float sunDot = clamp(dot(dir, sunDir), 0.0, 1.0);
      col += uSunHaloColor * safePow(sunDot, 10.0) * 0.65;
      col += uSunColor * safePow(sunDot, 92.0) * 2.4;
    } else {
      // Luminous warm turquoise + horizon cream ocean bounce so undersides & brass gleam
      float depthT = smoothstep(0.0, -0.68, h);
      vec3 liftedDeep = mix(uOceanDeep, warmTurquoise, 0.62);
      col = mix(horizonCream, warmTurquoise, smoothstep(0.0, -0.22, h));
      col = mix(col, liftedDeep, depthT * 0.72);

      // Soft reflected solar glint on lower hemisphere
      vec3 reflSun = safeNorm3(vec3(sunDir.x, -abs(sunDir.y), sunDir.z));
      float seaGlint = safePow(clamp(dot(dir, reflSun), 0.0, 1.0), 14.0);
      col += mix(uOceanSpecular, champagneGold, 0.36) * seaGlint * 0.78;
    }

    // Soft warm frontal champagne-gold bounce lobe opposite the sun so camera-facing
    // metallic brass, gold trim, and clearcoat enamel never reflect a dark anti-sun sky
    vec3 bounceDir = safeNorm3(vec3(-sunDir.x * 0.85, 0.22, -sunDir.z * 0.85));
    float bounceDot = clamp(dot(dir, bounceDir), 0.0, 1.0);
    float bounceBroad = safePow(bounceDot, 2.8);
    float bounceSpec = safePow(bounceDot, 16.0);
    col += champagneGold * (bounceBroad * 0.44 + bounceSpec * 0.68);

    // Continuous luminous warm floor (~0.28 luminance) keeping shadows bright & champagne-tinted
    vec3 floorTint = mix(warmTurquoise, champagneGold, 0.42);
    float floorLum = max(dot(floorTint, vec3(0.2126, 0.7152, 0.0722)), 0.001);
    vec3 minFloor = floorTint * (0.28 / floorLum);
    float colLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    if (colLum < 0.28) {
      col += minFloor * ((0.28 - colLum) / 0.28);
    }

    gl_FragColor = vec4(clamp(clampHdr(col), vec3(0.0), vec3(3.2)), 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  SKY DOME SHADER (strictly linear HDR, single tone-map via OutputPass)     */
/* -------------------------------------------------------------------------- */

const SKY_VERTEX_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = safeNorm3(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunHaloColor;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShadow;
  uniform vec3 uSunDir;
  uniform vec3 uBiomeWeights; // x=halcyon dawn, y=saffron noon, z=vermilion dusk
  uniform float uTime;

  varying vec3 vWorldDir;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  float fbm(vec2 p) {
    float val = 0.0;
    float amp = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      val += amp * vnoise(p);
      p = rot * p * 2.07 + vec2(11.3, 7.1);
      amp *= 0.5;
    }
    return val;
  }

  void main() {
    vec3 dir = safeNorm3(vWorldDir);
    vec3 sunDir = safeNorm3(uSunDir);
    float h = dir.y;

    float wDawn = uBiomeWeights.x;
    float wNoon = uBiomeWeights.y;
    float wDusk = uBiomeWeights.z;

    // 3-stop Rayleigh sky gradient with distinct dawn / noon / dusk tonal richness
    float tLow = smoothstep(-0.02, 0.28, h);
    float tHigh = smoothstep(0.16, 0.82, h);
    vec3 sky = mix(uSkyHorizon, uSkyMid, safePow(tLow, 0.72));
    sky = mix(sky, uSkyZenith, safePow(tHigh, 0.84));

    // Delicate painted lavender/rose twilight belt at mid-low altitude
    float beltZ = (h - 0.14) / 0.13;
    float beltCurve = safeExpNeg(beltZ * beltZ);
    vec3 beltTint =
      vec3(0.76, 0.68, 0.90) * wDawn +
      vec3(0.54, 0.80, 0.98) * wNoon +
      vec3(0.88, 0.42, 0.52) * wDusk;
    sky = mix(sky, beltTint, beltCurve * (0.14 * wDawn + 0.05 * wNoon + 0.20 * wDusk));

    // Seamless blend into scene fog at and below horizon line
    float fogBand = 1.0 - smoothstep(-0.05, 0.09, h);
    sky = mix(sky, uFogColor, fogBand * 0.74);

    // Subtle below-horizon mist tint for steep dive angles
    float below = smoothstep(0.0, -0.34, h);
    sky = mix(sky, mix(uFogColor, uSkyZenith, 0.16), below * 0.42);

    // Directional horizon warmth toward sun (no blown-out additive sprite)
    float sunDot = clamp(dot(dir, sunDir), 0.0, 1.0);
    float xzLen = length(dir.xz);
    float sLen = length(sunDir.xz);
    vec2 dirXZ = xzLen > 0.0001 ? dir.xz / xzLen : vec2(0.0, -1.0);
    vec2 sunXZ = sLen > 0.0001 ? sunDir.xz / sLen : vec2(0.0, -1.0);
    float horizSun = safePow(clamp(dot(dirXZ, sunXZ), 0.0, 1.0), 2.5);

    float hazeZ = (h - 0.018) / 0.09;
    float hazeCurve = safeExpNeg(hazeZ * hazeZ);
    vec3 hazeTint = mix(uSkyHorizon, uSunHaloColor, horizSun * 0.62);
    sky += hazeTint * hazeCurve * (0.11 + 0.20 * horizSun);

    // Painterly windswept high-altitude cirrus wisps behind the solar corona
    if (h > 0.012) {
      vec2 skyUv = dir.xz / max(h + 0.18, 0.0001);
      vec2 wind = vec2(uTime * 0.009, uTime * 0.004);
      vec2 p1 = vec2(skyUv.x * 0.68, skyUv.y * 2.25) + wind;
      float warp = fbm(p1 * 0.44 + vec2(4.2, 1.7));
      float wisps = fbm(p1 * 0.88 + vec2(warp * 0.88, -warp * 0.54));
      float detail = fbm(p1 * 2.15 + vec2(uTime * 0.007, -2.3));
      float cirrus = smoothstep(0.49, 0.79, wisps * 0.74 + detail * 0.30);

      float cirrusMask = smoothstep(0.03, 0.22, h) * (1.0 - smoothstep(0.72, 0.98, h));
      float cirrusAlpha = cirrus * cirrusMask * (0.34 * wDawn + 0.28 * wNoon + 0.38 * wDusk);

      vec3 cirrusRim =
        vec3(1.0, 0.88, 0.76) * wDawn +
        vec3(1.0, 0.98, 0.90) * wNoon +
        vec3(1.0, 0.62, 0.46) * wDusk;
      vec3 cColor = mix(uCloudShadow, mix(uCloudLit, cirrusRim, 0.35), smoothstep(0.42, 0.80, wisps) * 0.72 + 0.28);
      cColor = mix(cColor, uSunColor, safePow(sunDot, 6.0) * 0.48);
      sky = mix(sky, min(cColor, vec3(1.04)), clamp(cirrusAlpha, 0.0, 0.75));
    }

    // Atmospheric Mie scatter + poetic dissolved corona (no sharp cutout sticker edge)
    float wideGlow = safePow(sunDot, 4.5);
    float mieAureole = safePow(sunDot, 16.0);
    float innerCorona = safePow(sunDot, 56.0);
    float sunDisc = smoothstep(0.9970, 0.9995, sunDot);
    vec3 warmMie = mix(uSunHaloColor, uSunColor, 0.34);

    sky += warmMie * wideGlow * (0.20 + 0.05 * wDusk);
    sky += warmMie * mieAureole * 0.36;

    // Keep base sky below bloom threshold, then dissolve warm corona & solar core cleanly
    sky = min(sky, vec3(1.02));
    sky += mix(uSunHaloColor, uSunColor, 0.58) * innerCorona * 0.82;
    sky += mix(uSunColor, vec3(1.0), 0.36) * sunDisc * 0.46;
    sky = sky / (1.0 + max(sky - vec3(1.22), vec3(0.0)) * 0.40);

    gl_FragColor = vec4(clampHdr(sky), 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  PORCO ROSSO PAINTERLY TURQUOISE OCEAN SHADER (linear HDR, crest lace)     */
/* -------------------------------------------------------------------------- */

const OCEAN_VERTEX_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vCrest;
  varying float vRidgeSharp;
  varying float vRadialDist;

  // 5-wave non-collinear Gerstner displacement with exact slope accumulation
  vec3 evalWave(vec2 xz, vec2 dir, float wavelength, float amp, float speed, float steep, inout vec2 slope) {
    float k = 6.2831853 / max(wavelength, 0.0001);
    float phase = dot(xz, dir) * k + uTime * speed;
    float s = sin(phase);
    float c = cos(phase);
    vec2 disp = dir * (amp * steep * c);
    float dH = amp * c * k;
    slope += dir * dH;
    return vec3(disp.x, amp * s, disp.y);
  }

  void main() {
    vec4 worldBase = modelMatrix * vec4(position, 1.0);
    vec2 localXZ = position.xz;
    vRadialDist = length(localXZ);

    // Flatten waves gently toward far horizon so horizon edge stays razor smooth
    float distAtten = smoothstep(1260.0, 440.0, vRadialDist);

    vec2 slope = vec2(0.0);
    vec3 w1 = evalWave(worldBase.xz, safeNorm2(vec2(0.84, 0.54)), 148.0, 1.95, 0.72, 0.36, slope);
    vec3 w2 = evalWave(worldBase.xz, safeNorm2(vec2(0.62, -0.78)), 92.0, 1.12, 1.04, 0.33, slope);
    vec3 w3 = evalWave(worldBase.xz, safeNorm2(vec2(-0.52, 0.85)), 58.0, 0.62, 1.38, 0.29, slope);
    vec3 w4 = evalWave(worldBase.xz, safeNorm2(vec2(0.95, -0.31)), 38.0, 0.32, 1.84, 0.26, slope);
    vec3 w5 = evalWave(worldBase.xz, safeNorm2(vec2(-0.88, -0.47)), 25.0, 0.16, 2.28, 0.22, slope);

    vec3 disp = (w1 + w2 + w3 + w4 + w5) * distAtten;
    slope *= distAtten;

    worldBase.xyz += disp;
    vWorldPos = worldBase.xyz;
    vWaveNormal = safeNorm3(vec3(-slope.x, 1.0, -slope.y));

    float normH = disp.y / max(3.65 * max(distAtten, 0.25), 0.0001);
    vCrest = clamp(normH * 0.5 + 0.5, 0.0, 1.0);
    // Sharpness peaks strongly along the wind-facing leeward ridge of primary swells
    vRidgeSharp = clamp((w1.y * 0.58 + w2.y * 0.30 + w3.y * 0.18) / 2.35, -1.0, 1.0);

    gl_Position = projectionMatrix * viewMatrix * worldBase;
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uSunHaloColor;
  uniform vec3 uOceanShallow;
  uniform vec3 uOceanDeep;
  uniform vec3 uOceanSpecular;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyMid;
  uniform vec3 uCloudLit;
  uniform vec3 uFogColor;
  uniform vec3 uBiomeWeights;
  uniform float uFogDensity;

  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vCrest;
  varying float vRidgeSharp;
  varying float vRadialDist;

  float hash21(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    float a = hash21(i);
    float b = hash21(i + vec2(1.0, 0.0));
    float c = hash21(i + vec2(0.0, 1.0));
    float d = hash21(i + vec2(1.0, 1.0));
    return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
  }

  // Rotate world XZ into wind-aligned coordinates:
  // x = across swell (direction of wave travel), y = along wave crest ridge
  vec2 toWindSpace(vec2 p) {
    return vec2(
      p.x * 0.84 + p.y * 0.54,
      -p.x * 0.54 + p.y * 0.84
    );
  }

  float fbm2(vec2 p) {
    float v = vnoise(p) * 0.65;
    p = mat2(0.80, -0.60, 0.60, 0.80) * p * 2.03 + vec2(7.3, 4.1);
    v += vnoise(p) * 0.35;
    return v;
  }

  // Smooth low-frequency curl/offset fBm warp so wave crests & streaks undulate organically
  vec2 oceanWarp(vec2 p, float t) {
    float nA = fbm2(p * 0.022 + vec2(t * 0.035, -t * 0.024));
    float nB = fbm2(p * 0.022 + vec2(13.7 - t * 0.028, 9.2 + t * 0.031));
    return vec2(nA - 0.5, nB - 0.5) * 18.0;
  }

  float capillaryHeight(vec2 warpedXZ) {
    vec2 p1 = vec2(warpedXZ.x * 0.15, warpedXZ.y * 0.085) + vec2(uTime * 0.24, uTime * 0.05);
    vec2 p2 = vec2(warpedXZ.x * 0.28, warpedXZ.y * 0.16) + vec2(-uTime * 0.18, uTime * 0.09);
    vec2 p3 = vec2(warpedXZ.x * 0.52, warpedXZ.y * 0.32) + vec2(uTime * 0.34, -uTime * 0.12);
    return vnoise(p1) * 0.52 + vnoise(p2) * 0.32 + vnoise(p3) * 0.16;
  }

  void main() {
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 0.0001);
    vec3 L = safeNorm3(uSunDir);

    float wDawn = uBiomeWeights.x;
    float wNoon = uBiomeWeights.y;
    float wDusk = uBiomeWeights.z;

    vec2 windXZ = toWindSpace(vWorldPos.xz);
    vec2 warpedXZ = windXZ + oceanWarp(windXZ, uTime);

    // High-frequency ripple & detail attenuation prevents mid-far striping and moire
    float detailFade = smoothstep(230.0, 38.0, camDist);
    float rippleFade = smoothstep(320.0, 42.0, camDist);
    float eps = 0.70;
    float hC = capillaryHeight(warpedXZ);
    float hX = capillaryHeight(warpedXZ + vec2(eps, 0.0));
    float hY = capillaryHeight(warpedXZ + vec2(0.0, eps * 1.4));
    float dx = (hC - hX) * 0.36;
    float dy = (hC - hY) * 0.24;
    vec3 ripplePerturb = vec3(
      dx * 0.84 - dy * 0.54,
      0.0,
      dx * 0.54 + dy * 0.84
    ) * rippleFade;
    vec3 N = safeNorm3(vWaveNormal + ripplePerturb);
    // Smooth grazing reflection normal so mid-far Gerstner swells don't flip into horizontal bands
    vec3 Nrefl = safeNorm3(mix(vec3(0.0, 1.0, 0.0), N, mix(0.24, 1.0, detailFade)));

    // Crisp Fresnel balancing deep sapphire troughs & luminous sky reflection
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float ndotvRefl = clamp(dot(Nrefl, V), 0.0, 1.0);
    float fresnel = safePow(max(1.0 - ndotv, 0.0), 3.15);
    float reflFresnel = safePow(max(1.0 - ndotvRefl, 0.0), 3.0);

    // Organic large-scale shallow-shelf / reef lagoon turquoise variation across the sea
    float shelfNoise1 = fbm2(vWorldPos.xz * 0.0042 + vec2(uTime * 0.006, -uTime * 0.004));
    float shelfNoise2 = fbm2(vWorldPos.xz * 0.0115 + vec2(4.7 - uTime * 0.008, 2.3 + uTime * 0.005));
    float rawShelfPatch = smoothstep(0.30, 0.78, shelfNoise1 * 0.68 + shelfNoise2 * 0.36);
    // Dampen shallow-shelf stripe contrast steeply with distance so mid-far reads silky
    float shelfPatch = mix(0.42, rawShelfPatch, 0.24 + 0.76 * detailFade);

    // Luminous aquamarine-turquoise shallow tint modulated slightly per biome
    vec3 aquamarine = mix(uOceanShallow, vec3(0.08, 0.68, 0.74), 0.42 * wDawn + 0.52 * wNoon + 0.16 * wDusk);
    vec3 reefTeal = mix(uOceanShallow, vec3(0.14, 0.82, 0.76), 0.38 * (wDawn + wNoon) + 0.12 * wDusk);
    vec3 deepTrough = mix(uOceanDeep, vec3(0.03, 0.16, 0.38), 0.26);

    // Luminous turquoise subsurface scatter inside elevated broad painterly wave ridges (attenuated mid-far)
    float ndotl = clamp(dot(N, L), 0.0, 1.0);
    float sss = safePow(max(dot(V, -L), 0.0), 2.6) * smoothstep(0.36, 0.90, vCrest) * (0.20 + 0.80 * detailFade);
    float slopeLit = mix(0.46, smoothstep(0.30, 0.85, vCrest), 0.26 + 0.74 * detailFade);
    float shallowMix = clamp(slopeLit * 0.54 + sss * 0.68 + shelfPatch * 0.44 + fresnel * 0.10, 0.0, 1.0);
    vec3 waterBase = mix(deepTrough, mix(aquamarine, reefTeal, shelfPatch), shallowMix);
    // Lift distant sea slightly toward serene Mediterranean cerulean-turquoise
    vec3 medMidBlue = mix(deepTrough, mix(aquamarine, uSkyMid, 0.38), 0.58);
    waterBase = mix(waterBase, medMidBlue, (1.0 - detailFade) * 0.30);

    // True 3-stop sky reflection using smoothed normal to eliminate periodic tan wave-back stripes
    vec3 R = reflect(-V, Nrefl);
    float ry = clamp(R.y, 0.0, 1.0);
    float sunAzimuthGlow = safePow(clamp(dot(safeNorm2(R.xz), safeNorm2(L.xz)), 0.0, 1.0), 2.8);
    float horizonWarmth = (0.18 + 0.62 * sunAzimuthGlow) * (wDawn * 0.88 + wNoon * 0.78 + wDusk * 1.12);
    vec3 coolHorizonRefl = mix(uSkyMid, mix(aquamarine, uSkyMid, 0.62), 0.36);
    vec3 horizonRefl = mix(coolHorizonRefl, uSkyHorizon, clamp(horizonWarmth, 0.0, 0.90));

    vec3 skyReflect = mix(horizonRefl, uSkyMid, smoothstep(0.0, 0.28, ry));
    skyReflect = mix(skyReflect, uSkyZenith, smoothstep(0.24, 0.82, ry));
    // Soft reflected cumulus highlights attenuated gently at distance to prevent beige banding
    float cloudReflNoise = fbm2(R.xz / max(ry + 0.24, 0.0001) * 1.15 + vec2(uTime * 0.015, uTime * 0.008));
    float cloudRefl = smoothstep(0.58, 0.86, cloudReflNoise) * smoothstep(0.06, 0.38, ry) * (1.0 - smoothstep(0.74, 1.0, ry));
    skyReflect = mix(skyReflect, mix(uCloudLit, uSunHaloColor, 0.16), cloudRefl * (0.08 + 0.18 * detailFade));

    float reflWeight = clamp(reflFresnel * mix(0.46, 0.66, detailFade) + 0.08, 0.0, 0.72);
    vec3 color = mix(waterBase, skyReflect * 0.94, reflWeight);

    // Gentle sunlit wave-face separation + caustic shimmer steeply attenuated with distance
    float caustic = smoothstep(0.46, 0.88, fbm2(warpedXZ * 0.095 + vec2(uTime * 0.14, -uTime * 0.11)));
    float waveFaceLit = mix(0.30, ndotl, 0.20 + 0.80 * detailFade);
    color += mix(uOceanShallow, reefTeal, 0.52) * (waveFaceLit * 0.11 + caustic * rawShelfPatch * detailFade * 0.11);

    // Domain-warped organic wave-crest lace & crisp painterly foam caps (faded cleanly past mid-distance)
    float foamFade = smoothstep(285.0, 48.0, camDist);
    vec2 laceUV1 = vec2(warpedXZ.x * 0.24, warpedXZ.y * 0.10) + vec2(uTime * 0.20, -uTime * 0.03);
    vec2 laceUV2 = vec2(warpedXZ.x * 0.48, warpedXZ.y * 0.22) + vec2(uTime * 0.30, uTime * 0.05);
    float n1 = vnoise(laceUV1);
    float n2 = vnoise(laceUV2);
    float ridge1 = 1.0 - abs(n1 * 2.0 - 1.0);
    float ridge2 = 1.0 - abs(n2 * 2.0 - 1.0);
    float laceFilaments = smoothstep(0.52, 0.90, ridge1 * 0.66 + ridge2 * 0.40 * (0.35 + 0.65 * rippleFade));

    // Confine crisp painted white lace strictly to elevated undulating Gerstner wave ridges up close
    float crestBand = smoothstep(0.38, 0.86, vRidgeSharp) * smoothstep(0.55, 0.92, vCrest);
    float crestEdge = smoothstep(0.62, 0.94, vCrest + (n1 - 0.5) * 0.18);
    float crestCap = smoothstep(0.76, 0.96, vCrest + (n2 - 0.5) * 0.12) * smoothstep(0.45, 0.92, vRidgeSharp);
    float crestLace = (crestBand * (0.30 + 0.70 * laceFilaments) + crestEdge * laceFilaments * 0.44 + crestCap * 0.40) * foamFade * 0.64;

    // Soft organic wind-current brushstroke streaks confined to near field
    vec2 streakUV = vec2(warpedXZ.x * 0.14, warpedXZ.y * 0.42) + vec2(uTime * 0.16, -uTime * 0.04);
    float streakLine = safePow(max(1.0 - abs(vnoise(streakUV) * 2.0 - 1.0), 0.0), 2.4);
    float windStreak = streakLine * smoothstep(0.42, 0.88, fbm2(warpedXZ * 0.042 + vec2(uTime * 0.07, 0.0))) * detailFade * 0.08;

    vec3 foamColor = mix(vec3(0.88, 0.96, 0.98), uSunColor, 0.22 + 0.14 * wDusk);
    color = mix(color, min(foamColor, vec3(0.98)), clamp(crestLace + windStreak, 0.0, 0.64));

    // Clamp body color cleanly under bloom threshold so ONLY sun glints sparkle
    color = min(color, vec3(0.96));

    // Silky golden sun-path sheen + crisp near-field diamond sparkles (softened mid-far, bloom-safe <= 1.65)
    vec3 H = safeNorm3(L + V);
    float rDotL = clamp(dot(R, L), 0.0, 1.0);
    float sunBroad = safePow(rDotL, 22.0) * (0.58 + 0.42 * detailFade);
    float sunCorridor = safePow(rDotL, 64.0) * (0.64 + 0.36 * detailFade);
    vec3 sunPath = mix(uOceanSpecular, uSunHaloColor, 0.22) * sunBroad * 0.24
                 + mix(uSunColor, uOceanSpecular, 0.20) * sunCorridor * 0.26;

    vec2 glintUV = vec2(warpedXZ.x * 0.48, warpedXZ.y * 0.26);
    float g1 = vnoise(glintUV + vec2(uTime * 0.56, -uTime * 0.22));
    float g2 = vnoise(glintUV * 1.85 + vec2(-uTime * 0.68, uTime * 0.30));
    float g3 = vnoise(glintUV * 3.15 + vec2(uTime * 0.82, uTime * 0.44));
    vec3 Nglint = safeNorm3(mix(Nrefl, N, detailFade) + vec3((g1 - 0.5) * 0.26, 0.0, (g2 - 0.5) * 0.26) * (0.14 + 0.86 * detailFade));
    float nGlintDotH = clamp(dot(Nglint, H), 0.0, 1.0);
    float glintTight = safePow(nGlintDotH, 240.0) * (0.14 + 0.86 * detailFade);
    float glintSharp = safePow(nGlintDotH, 520.0) * smoothstep(0.60, 0.94, g3) * (0.10 + 0.90 * detailFade);
    float glintMid = safePow(nGlintDotH, 68.0) * (0.16 + 0.84 * detailFade);
    float sparkleGate = smoothstep(0.48, 0.88, g1 * 0.52 + g2 * 0.54 + g3 * 0.20);
    vec3 glints = uSunColor * (
      glintTight * (0.44 + sparkleGate * 0.98) +
      glintSharp * 1.15 +
      glintMid * 0.14
    );

    color = min(color + sunPath + glints, vec3(1.65));

    // Exact FogExp2 matching scene.fog + seamless luminous horizon melt
    float fogFactor = 1.0 - safeExpNeg(uFogDensity * uFogDensity * camDist * camDist);
    float edgeFade = smoothstep(790.0, 1220.0, vRadialDist);
    float totalFog = clamp(max(fogFactor, edgeFade), 0.0, 1.0);
    vec3 coolMist = mix(uFogColor, mix(uSkyMid, uSkyHorizon, 0.54), 0.36 * (1.0 - sunAzimuthGlow * 0.55));
    vec3 horizonFogColor = mix(coolMist, uSkyHorizon, edgeFade * 0.42);
    color = mix(color, horizonFogColor, totalFog);

    gl_FragColor = vec4(clampHdr(color), 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  PAINTERLY VOLUMETRIC CUMULUS BILLBOARD PUFFS (alpha-eroded fBm borders)   */
/* -------------------------------------------------------------------------- */

const CLOUD_VERTEX_SHADER = /* glsl */ `
  attribute vec3 aCenter;
  attribute vec4 aPuffMeta; // x=seed, y=heightNorm, z=edgeExposure, w=roll
  attribute vec2 aPuffSize; // x=width, y=height

  varying vec2 vLocalUV;
  varying vec3 vWorldPos;
  varying vec4 vPuffMeta;
  varying vec3 vCamRight;
  varying vec3 vCamUp;

  void main() {
    vLocalUV = position.xy * 2.0; // -1..1 across quad
    vPuffMeta = aPuffMeta;

    // Extract camera-facing billboard basis from viewMatrix
    vec3 camRight = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
    vec3 camUp = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
    vCamRight = camRight;
    vCamUp = camUp;

    float cs = cos(aPuffMeta.w);
    float sn = sin(aPuffMeta.w);
    vec2 localScaled = position.xy * aPuffSize;
    vec2 rotated = vec2(
      localScaled.x * cs - localScaled.y * sn,
      localScaled.x * sn + localScaled.y * cs
    );

    vec3 worldPos = aCenter + camRight * rotated.x + camUp * rotated.y;
    vWorldPos = worldPos;
    gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
  }
`;

const CLOUD_FRAGMENT_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  uniform vec3 uSunDir;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShadow;
  uniform vec3 uSunHaloColor;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uBiomeWeights; // x=halcyon dawn, y=saffron noon, z=vermilion dusk
  uniform float uFogDensity;

  varying vec2 vLocalUV;
  varying vec3 vWorldPos;
  varying vec4 vPuffMeta;
  varying vec3 vCamRight;
  varying vec3 vCamUp;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.5;
    mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
    for (int i = 0; i < 4; i++) {
      v += a * vnoise(p);
      p = rot * p * 2.04 + vec2(5.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    float seed = vPuffMeta.x;
    float hNorm = vPuffMeta.y;
    float edgeExp = vPuffMeta.z;

    float wDawn = uBiomeWeights.x;
    float wNoon = uBiomeWeights.y;
    float wDusk = uBiomeWeights.z;

    // Flatten bottom hemisphere of base puffs for crisp flat-anvil Ghibli cumulus banks
    vec2 uv = vLocalUV;
    float flatten = smoothstep(0.58, 0.0, hNorm) * smoothstep(0.0, -0.42, uv.y);
    uv.y *= mix(1.0, 1.62, flatten);

    // Multi-lobe cauliflower edge warping via fBm (lush rounded cumulus puffs)
    vec2 nCoord = uv * 1.38 + vec2(seed * 3.17, seed * 1.91);
    float billow = fbm(nCoord);
    float fineWisp = fbm(nCoord * 2.35 + vec2(-seed * 1.3, 4.7));
    float radius = length(uv);

    // Sculpted, fluffier alpha-eroded border with crisp cottony silhouette
    float edgeErode = (billow - 0.44) * 0.66 + (fineWisp - 0.48) * 0.28;
    float rawDensity = (1.03 - radius) + edgeErode;
    float alpha = smoothstep(0.05, 0.42, rawDensity);
    if (alpha < 0.015) discard;

    float interior = smoothstep(0.16, 0.62, rawDensity);

    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 0.0001);
    vec3 L = safeNorm3(uSunDir);

    // Build volumetric pseudo-normal across the billboard puff with lush fBm lobe bumps
    float eps = 0.13;
    float bX = fbm(nCoord + vec2(eps, 0.0));
    float bY = fbm(nCoord + vec2(0.0, eps));
    vec2 bump = vec2(billow - bX, billow - bY) * 2.4;

    float zDome = safeSqrt(max(0.06, 1.0 - min(radius * radius, 0.94)));
    vec3 N = safeNorm3(vCamRight * (uv.x * 0.72 + bump.x) + vCamUp * (uv.y * 0.88 + bump.y) + V * zDome);

    // Distinct Studio Ghibli palette across Halcyon dawn, Saffron noon, Vermilion dusk
    vec3 dawnLit = vec3(1.06, 0.96, 0.86);
    vec3 noonLit = vec3(1.08, 1.04, 0.95);
    vec3 duskLit = vec3(1.06, 0.74, 0.56);
    vec3 warmCrown = mix(uCloudLit * 1.06, dawnLit * wDawn + noonLit * wNoon + duskLit * wDusk, 0.44);

    vec3 dawnBelly = vec3(0.46, 0.49, 0.74);  // Soft morning lavender-periwinkle
    vec3 noonBelly = vec3(0.36, 0.49, 0.76);  // Airy cerulean-indigo
    vec3 duskBelly = vec3(0.28, 0.22, 0.44);  // Rich twilight plum-indigo
    vec3 coolBelly = mix(uCloudShadow * vec3(0.88, 0.90, 1.12), dawnBelly * wDawn + noonBelly * wNoon + duskBelly * wDusk, 0.54);

    // Painterly stepped cel-soft value separation (bright sunlit crowns vs. cool lavender/indigo bellies)
    float sunWrap = clamp(dot(N, L) * 0.58 + 0.42, 0.0, 1.0);
    float verticalShade = smoothstep(-0.56, 0.78, uv.y) * 0.46 + hNorm * 0.54;
    float litFactor = mix(verticalShade, sunWrap, 0.54);
    float billowShade = (billow - 0.46) * 0.28;
    float coreLit = smoothstep(0.18, 0.72, litFactor + billowShade);
    float rimStep = smoothstep(0.58, 0.88, litFactor + billowShade * 0.75);

    vec3 midBounce = mix(coolBelly, warmCrown, 0.56);
    vec3 color = mix(coolBelly, midBounce, smoothstep(0.08, 0.52, coreLit));
    color = mix(color, warmCrown, smoothstep(0.42, 0.92, coreLit) * 0.88 + rimStep * 0.22);

    // Crisp warm sunlit rim along top/outer cauliflower billows
    float outerRim = (1.0 - interior * 0.78) * (0.42 + 0.58 * edgeExp);
    float crownRim = smoothstep(-0.08, 0.75, uv.y + (billow - 0.5) * 0.22) * outerRim;
    vec3 rimGold = mix(uSunHaloColor, uSunColor, 0.42 + 0.2 * wNoon);
    color += rimGold * crownRim * (0.28 * wDawn + 0.24 * wNoon + 0.34 * wDusk);

    // Sunlit silver-lining back-scatter concentrated on thin alpha-eroded outer wisps
    float backlit = safePow(max(dot(-V, L), 0.0), 3.2);
    color += mix(uSunHaloColor, uSunColor, 0.35) * backlit * outerRim * 0.42;

    // Gentle sunlit crown lift so tops gleam brightly against cool sky cobalt
    color += warmCrown * smoothstep(0.48, 0.98, verticalShade) * 0.12;

    // Deeper cool lavender/indigo grounding on flat underside anvil base
    float belly = smoothstep(0.18, -0.76, uv.y) * (1.0 - hNorm * 0.62);
    color = mix(color, mix(coolBelly, uCloudShadow * vec3(0.72, 0.78, 1.08), 0.35), belly * 0.44);

    // Bloom-safe cap keeping sunlit crowns luminous without chalking out the sky
    color = min(color, vec3(1.12));

    // Aerial perspective fog fade matching scene.fog
    float fogFactor = 1.0 - safeExpNeg(uFogDensity * uFogDensity * camDist * camDist);
    float farFade = smoothstep(780.0, 1320.0, camDist);
    float totalFog = clamp(max(fogFactor * 0.82, farFade), 0.0, 1.0);
    color = mix(color, mix(uFogColor, uSkyHorizon, 0.36), totalFog);

    // Gentle near-camera fly-through fade & far horizon melt
    float nearFade = smoothstep(26.0, 76.0, camDist);
    float distAlphaFade = 1.0 - smoothstep(1060.0, 1340.0, camDist);
    float finalAlpha = clamp(alpha * mix(0.90, 0.98, interior) * nearFade * distAlphaFade, 0.0, 1.0);

    gl_FragColor = vec4(clampHdr(color), finalAlpha);
  }
`;

/* -------------------------------------------------------------------------- */
/*  DISTANT HORIZON SILHOUETTES (3-band aerial perspective, linear HDR)       */
/* -------------------------------------------------------------------------- */

const SILHOUETTE_VERTEX_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying float vHeightNorm;

  attribute float aHeightNorm;

  void main() {
    vHeightNorm = aHeightNorm;
    vLocalPos = position;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = safeNorm3(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SILHOUETTE_FRAGMENT_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  uniform vec3 uSunDir;
  uniform vec3 uSunHaloColor;
  uniform vec3 uSunColor;
  uniform vec3 uFogColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyMid;
  uniform vec3 uRockTint;
  uniform vec3 uBiomeWeights;
  uniform float uFogMix;
  uniform float uBandIndex; // 0=near, 1=mid, 2=far

  varying vec3 vWorldPos;
  varying vec3 vLocalPos;
  varying vec3 vWorldNormal;
  varying float vHeightNorm;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float ridgeFbm(vec2 azScaled, float hScaled, float band) {
    vec2 p = azScaled + vec2(hScaled * 0.42 + band * 5.7, -hScaled * 0.28 + band * 3.1);
    float n1 = vnoise(p);
    float r1 = 1.0 - abs(n1 * 2.0 - 1.0);
    vec2 p2 = mat2(0.80, -0.60, 0.60, 0.80) * p * 2.15 + vec2(11.3, 6.7);
    float r2 = 1.0 - abs(vnoise(p2) * 2.0 - 1.0);
    return r1 * 0.64 + r2 * 0.36;
  }

  void main() {
    vec3 N = safeNorm3(vWorldNormal);
    vec3 L = safeNorm3(uSunDir);
    vec3 V = safeNorm3(cameraPosition - vWorldPos);

    float wDawn = uBiomeWeights.x;
    float wNoon = uBiomeWeights.y;
    float wDusk = uBiomeWeights.z;
    float bandT = clamp(uBandIndex * 0.5, 0.0, 1.0);

    // Local-space azimuth-locked procedural ridges & gullies (zero swimming while flying)
    vec2 az = safeNorm2(vLocalPos.xz);
    float rScale = 13.0 + uBandIndex * 4.5;
    float angStep = 0.018;
    vec2 azT = safeNorm2(az + vec2(-az.y, az.x) * angStep);
    float hScaled = vHeightNorm * 2.35;
    float r0 = ridgeFbm(az * rScale, hScaled, uBandIndex);
    float rT = ridgeFbm(azT * rScale, hScaled, uBandIndex);
    float rU = ridgeFbm(az * rScale, hScaled + 0.08, uBandIndex);
    float macroWave = sin(atan(az.y, az.x) * (7.0 + uBandIndex * 3.0) + uBandIndex * 2.4 + vHeightNorm * 1.8);

    vec3 T = safeNorm3(vec3(-az.y, 0.0, az.x));
    vec3 B = safeNorm3(cross(N, T));
    vec3 Nridge = safeNorm3(
      N + T * ((r0 - rT) * 3.2 + macroWave * 0.28) + B * ((r0 - rU) * 1.25)
    );

    // Sunlit face vs cool slate/indigo shadow flank (replaces flat beige/tan fog triangles)
    float sunDot = dot(Nridge, L);
    float macroSun = dot(N, L);
    float sunFace = smoothstep(-0.24, 0.56, mix(macroSun, sunDot, 0.72));
    float ridgeCatch = smoothstep(0.50, 0.90, r0) * smoothstep(-0.08, 0.45, sunDot);

    vec3 shadowDawn = mix(vec3(0.24, 0.36, 0.56), uSkyMid * 0.54, 0.42);
    vec3 shadowNoon = mix(vec3(0.18, 0.34, 0.54), uSkyMid * 0.50, 0.38);
    vec3 shadowDusk = mix(vec3(0.24, 0.17, 0.36), uSkyMid * 0.46, 0.34);
    vec3 coolShadow = shadowDawn * wDawn + shadowNoon * wNoon + shadowDusk * wDusk;

    // Subtle elevation-based aerial blue lift for receding mountain tiers
    vec3 aerialBlue = mix(uSkyMid * 0.66, vec3(0.46, 0.58, 0.80) * (wDawn + wNoon) + vec3(0.48, 0.30, 0.52) * wDusk, 0.45);
    coolShadow = mix(coolShadow, aerialBlue, bandT * 0.52);

    vec3 litWarmth = mix(uRockTint * 0.72, mix(uSunHaloColor, uRockTint, 0.55) * 0.88, 0.34 + 0.14 * wDusk);
    vec3 litFace = mix(litWarmth, aerialBlue * 1.06, bandT * 0.38);

    // Layered horizontal limestone strata for subtle painted geological reading
    float strata = 0.5 + 0.5 * sin(vHeightNorm * 24.0 + r0 * 3.4);
    vec3 baseRock = mix(coolShadow, litFace, sunFace * (0.86 - bandT * 0.20) + ridgeCatch * 0.20 * (1.0 - bandT * 0.32));
    baseRock = mix(baseRock, baseRock * (0.90 + strata * 0.18), 0.42 * (1.0 - bandT * 0.40));

    // Gentle layered snow / warm limestone crest highlight on upper sunlit ledges & summits
    float snowLine = vHeightNorm + (r0 - 0.5) * 0.20 + (strata - 0.5) * 0.08;
    float crestMask = smoothstep(0.54, 0.90, snowLine);
    float ledgeUp = smoothstep(0.08, 0.64, Nridge.y);
    float snowMix = clamp(crestMask * (0.38 + 0.62 * ledgeUp), 0.0, 1.0);
    vec3 snowLit = mix(vec3(0.95, 0.92, 0.86), mix(uSunColor, uSunHaloColor, 0.30), 0.34 + 0.20 * wDusk);
    vec3 snowShade = mix(vec3(0.56, 0.66, 0.84), uSkyMid * 0.86, 0.32) * (1.0 - 0.18 * wDusk) + vec3(0.14, 0.08, 0.14) * wDusk;
    vec3 crestColor = mix(snowShade, snowLit, smoothstep(-0.18, 0.52, sunDot));
    vec3 distantRock = mix(baseRock, crestColor, snowMix * (0.58 - bandT * 0.18));

    // Subtle ridge crest rim catching the sun azimuth
    float sunAlign = safePow(max(dot(-V, L), 0.0), 2.8);
    float highMask = smoothstep(0.42, 0.95, vHeightNorm);
    distantRock = mix(
      distantRock,
      mix(uSunHaloColor, uSunColor, 0.32) * 0.92,
      sunAlign * (0.28 * highMask + 0.10) * (1.0 - bandT * 0.24)
    );

    // Clean aerial perspective fade into cooler horizon mist (valley base floats above sea haze)
    float mistBase = safePow(clamp(1.0 - smoothstep(0.0, 0.62, vHeightNorm), 0.0, 1.0), 1.45);
    vec3 coolHorizon = mix(uSkyMid, uSkyHorizon, 0.52 + 0.22 * sunAlign);
    vec3 horizonMist = mix(coolHorizon, uFogColor, 0.34 - bandT * 0.10 + mistBase * 0.24);
    float bodyFog = uFogMix * mix(0.68, 0.84, bandT);
    float hazeAmt = clamp(bodyFog + mistBase * (0.54 - bandT * 0.10), 0.0, 0.94);
    vec3 color = mix(distantRock, horizonMist, hazeAmt);

    // Soft atmospheric summit feather on farthest mountain tier only
    float summitHaze = smoothstep(0.80, 1.0, vHeightNorm) * bandT * 0.20;
    color = mix(color, horizonMist, summitHaze);

    gl_FragColor = vec4(clampHdr(min(color, vec3(1.02))), 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  LOW DRIFTING CLOUD-SEA MIST RIBBONS                                       */
/* -------------------------------------------------------------------------- */

const MIST_VERTEX_SHADER = /* glsl */ `
  attribute float aSeed;
  attribute float aOpacity;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vSeed;
  varying float vOpacity;

  void main() {
    vUv = uv;
    vSeed = aSeed;
    vOpacity = aOpacity;
    vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const MIST_FRAGMENT_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunHaloColor;
  uniform vec3 uFogColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uCloudLit;
  uniform float uFogDensity;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying float vSeed;
  varying float vOpacity;

  float hash21(vec2 p) {
    p = fract(p * vec2(127.1, 311.7));
    p += dot(p, p + 34.23);
    return fract(p.x * p.y);
  }

  float vnoise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash21(i), hash21(i + vec2(1.0, 0.0)), u.x),
      mix(hash21(i + vec2(0.0, 1.0)), hash21(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  void main() {
    // Wind-stretched soft horizontal mist filaments fading smoothly to zero at all edges
    float edgeX = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
    float edgeY = sin(clamp(vUv.y, 0.0, 1.0) * 3.14159265);
    float edgeMask = safePow(max(edgeX * edgeY, 0.0), 1.35);

    vec2 p = vec2(vUv.x * 3.6 + uTime * 0.018 + vSeed * 2.1, vUv.y * 1.4 - vSeed * 1.3);
    float wisp = vnoise(p) * 0.62 + vnoise(p * 2.15 + vec2(-uTime * 0.014, 3.4)) * 0.38;
    float alpha = edgeMask * smoothstep(0.28, 0.82, wisp) * vOpacity;
    if (alpha < 0.008) discard;

    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 0.0001);
    vec3 L = safeNorm3(uSunDir);

    // Warm backlit haze facing the sun, clean sea-mist ivory elsewhere
    float backSun = safePow(max(dot(-V, L), 0.0), 3.0);
    vec3 baseMist = mix(uFogColor, uCloudLit, 0.42);
    vec3 color = mix(baseMist, mix(uSunHaloColor, uSkyHorizon, 0.5), backSun * 0.45);
    color = min(color, vec3(0.95));

    float nearFade = smoothstep(42.0, 125.0, camDist);
    float fogFade = safeExpNeg(uFogDensity * uFogDensity * camDist * camDist * 0.45);
    float farFade = 1.0 - smoothstep(820.0, 1180.0, camDist);
    // Avoid sharp card edge when camera dips almost level with the ribbon
    float grazeFade = smoothstep(0.02, 0.14, abs(V.y));

    float finalAlpha = clamp(alpha * nearFade * fogFade * farFade * grazeFade, 0.0, 1.0);
    gl_FragColor = vec4(clampHdr(color), finalAlpha);
  }
`;

/* -------------------------------------------------------------------------- */
/*  DIAGONAL VOLUMETRIC SUN SHAFTS (soft bloom-safe crepuscular rays)         */
/* -------------------------------------------------------------------------- */

const GOD_RAY_VERTEX_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = safeNorm3(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const GOD_RAY_FRAGMENT_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  uniform float uTime;
  uniform float uPhase;
  uniform float uOpacity;
  uniform vec3 uSunColor;
  uniform vec3 uSunHaloColor;
  uniform vec3 uBiomeWeights; // x=halcyon dawn, y=saffron noon, z=vermilion dusk

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 0.0001);
    vec3 N = safeNorm3(vWorldNormal);

    float wDawn = uBiomeWeights.x;
    float wNoon = uBiomeWeights.y;
    float wDusk = uBiomeWeights.z;

    // Double-feathered soft horizontal bell curve (zero sharp quad or triangle borders!)
    float acrossSin = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
    float across = safePow(max(acrossSin, 0.0), 2.35);
    float coreSoft = safePow(max(acrossSin, 0.0), 1.15);

    // Taper smoothly down from upper clouds into sea mist with soft airy tails
    float topFade = smoothstep(1.0, 0.42, vUv.y);
    float bottomFade = smoothstep(0.0, 0.34, vUv.y);
    float along = topFade * bottomFade * (0.65 + 0.35 * vUv.y);

    // Layered drifting volumetric beam striations & delicate atmospheric shimmer
    float s1 = 0.62 + 0.38 * sin(vUv.x * 13.0 + uTime * 0.14 + uPhase);
    float s2 = 0.72 + 0.28 * sin(vUv.x * 29.0 - uTime * 0.19 + uPhase * 2.13);
    float breath = 0.84 + 0.16 * sin(uTime * 0.28 + uPhase * 1.7);
    float dust = 0.88 + 0.12 * sin(vUv.y * 18.0 - uTime * 0.42 + uPhase * 0.9);

    // Strong grazing view fade & gentle near/far fade so shafts never pop edge-on or clip harshly
    float faceFade = safePow(abs(dot(N, V)), 1.25);
    float nearFade = smoothstep(55.0, 155.0, camDist);
    float farFade = 1.0 - smoothstep(760.0, 1180.0, camDist);

    // Boost warm diagonal shafts in Halcyon dawn & Saffron noon; keep dusk refined
    float biomeStrength = 1.22 * wDawn + 1.32 * wNoon + 0.72 * wDusk;

    float beamEnv = (across * 0.72 + coreSoft * 0.28 * s1) * along * s1 * s2 * breath * dust;
    float alpha = clamp(beamEnv * faceFade * nearFade * farFade * uOpacity * biomeStrength, 0.0, 0.22);
    if (alpha < 0.002) discard;

    vec3 warmGold = mix(uSunHaloColor, uSunColor, 0.42 + 0.36 * vUv.y);
    vec3 color = mix(warmGold, vec3(1.0, 0.90, 0.62), 0.26 * (wDawn + wNoon));
    gl_FragColor = vec4(clampHdr(min(color * alpha, vec3(0.45))), 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  ANIMATED SOARING SEABIRDS / GULLS (custom geometry + flapping shader)     */
/* -------------------------------------------------------------------------- */

const BIRD_VERTEX_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  uniform float uTime;

  attribute float aWingWeight;
  attribute vec4 aBirdMeta; // x=flapPhase, y=flapSpeed, z=scale, w=shade

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vShade;

  void main() {
    float flapPhase = aBirdMeta.x;
    float flapSpeed = aBirdMeta.y;
    float birdScale = aBirdMeta.z;
    vShade = aBirdMeta.w;

    // Rhythmic flapping bursts alternating smoothly with graceful soaring glides
    float glideWave = sin(uTime * 0.46 + flapPhase * 1.73);
    float glideEnv = smoothstep(-0.32, 0.42, glideWave);
    float beatPhase = uTime * flapSpeed + flapPhase * 6.2831853;

    // Inner wing flaps cleanly; outer wingtip lags slightly for organic gull whip
    float flapAngle = sin(beatPhase - aWingWeight * 0.85) * 0.58 * glideEnv;
    // Slight soaring dihedral lift while gliding
    float dihedral = (1.0 - glideEnv) * 0.14 * aWingWeight;

    vec3 pos = position;
    float wingSpanSign = sign(pos.x);
    float wingY = (sin(flapAngle) * abs(pos.x) * 0.95) + dihedral * abs(pos.x);
    // Subtle trailing edge bend
    pos.y += wingY;
    pos.x *= mix(1.0, 0.90, (1.0 - cos(flapAngle)) * aWingWeight * 0.5);
    pos *= birdScale;

    // Approximate tilted normal along flapping wing for crisp sunlight glints
    vec3 n = normal;
    n.x -= wingSpanSign * sin(flapAngle) * aWingWeight * 0.7;
    n = safeNorm3(n);

    vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = safeNorm3(mat3(modelMatrix) * mat3(instanceMatrix) * n);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const BIRD_FRAGMENT_SHADER = /* glsl */ `
  ${GLSL_SAFE_MATH}
  uniform vec3 uSunDir;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShadow;
  uniform vec3 uSunHaloColor;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vShade;

  void main() {
    vec3 N = safeNorm3(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 L = safeNorm3(uSunDir);
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 0.0001);

    // Double-sided wing shading: warm crisp sunlit ivory top, cool sky-shadow belly
    float upFace = abs(dot(N, L)) * 0.55 + (N.y * 0.5 + 0.5) * 0.45;
    vec3 baseWhite = mix(uCloudShadow * 1.15, uCloudLit, smoothstep(0.18, 0.85, upFace));
    baseWhite *= mix(0.86, 1.0, vShade);

    // Delicate sunlit feather rim when crossing toward the sun
    float rim = safePow(max(dot(-V, L), 0.0), 3.0) * 0.22;
    vec3 color = min(baseWhite + uSunHaloColor * rim, vec3(0.98));

    // Aerial perspective fog fade matching scene.fog
    float fogFactor = 1.0 - safeExpNeg(uFogDensity * uFogDensity * camDist * camDist);
    color = mix(color, uFogColor, clamp(fogFactor * 0.92, 0.0, 1.0));

    gl_FragColor = vec4(clampHdr(color), 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  PROCEDURAL BUILDERS                                                       */
/* -------------------------------------------------------------------------- */

function createCloudClusters(): CloudCluster[] {
  const rng = createRng(402719);
  const clusters: CloudCluster[] = [];

  const buildCluster = (
    x: number,
    y: number,
    z: number,
    baseScale: number,
    puffCount: number,
    tallFactor: number,
  ): CloudCluster => {
    const puffs: CloudPuff[] = [];

    // Wide flat foundational bank + rising sunlit turrets
    for (let i = 0; i < puffCount; i++) {
      const t = puffCount > 1 ? i / (puffCount - 1) : 0.5;
      const centerArch = Math.max(0, 1.0 - Math.abs(t - 0.5) * 1.65);
      const isCrown = i >= Math.floor(puffCount * 0.58);

      const spreadX = (t - 0.5) * 3.1 * baseScale + (rng() - 0.5) * 0.72 * baseScale;
      const spreadZ = (rng() - 0.5) * 1.15 * baseScale;
      const oy = isCrown
        ? (0.28 + centerArch * 0.65 * tallFactor + rng() * 0.22) * baseScale
        : (centerArch * 0.18 * tallFactor + (rng() - 0.45) * 0.16) * baseScale;

      const sizeBase = (isCrown ? 1.08 + rng() * 0.56 : 1.38 + rng() * 0.58) * baseScale;
      const width = sizeBase * (1.28 + rng() * 0.36);
      const height = sizeBase * (isCrown ? 0.92 + rng() * 0.34 : 0.74 + rng() * 0.24);
      const heightNorm = THREE.MathUtils.clamp(
        isCrown ? 0.62 + centerArch * 0.32 + rng() * 0.1 : 0.08 + centerArch * 0.26 + rng() * 0.1,
        0,
        1,
      );
      const edgeExposure = THREE.MathUtils.clamp(Math.abs(t - 0.5) * 1.35 + (isCrown ? 0.38 : 0.12), 0, 1);

      puffs.push({
        ox: spreadX,
        oy,
        oz: spreadZ,
        width,
        height,
        seed: rng() * 50.0,
        heightNorm,
        edgeExposure,
        roll: (rng() - 0.5) * 0.32, // Gentle tilt keeps cumulus anvil bases grounded
      });
    }

    // Sort internal puffs bottom-to-top so sunlit crowns cleanly layer over shadowed bellies
    puffs.sort((a, b) => a.heightNorm - b.heightNorm || a.oz - b.oz);

    return {
      x,
      y,
      z,
      driftX: (rng() * 1.9 + 0.8) * (rng() > 0.22 ? 1 : -0.65),
      driftZ: (rng() - 0.35) * 1.35,
      bobPhase: rng() * Math.PI * 2,
      bobAmp: 0.7 + rng() * 1.3,
      puffs,
    };
  };

  // Dramatic upper sunlit canopy cumulus banks (30 clusters)
  for (let i = 0; i < 30; i++) {
    const x = (rng() - 0.5) * CLOUD_WRAP_X_SPAN;
    const y = 96 + rng() * 108;
    const z = CLOUD_WRAP_Z_MIN + rng() * CLOUD_WRAP_Z_SPAN;
    const scale = 21 + rng() * 21;
    const count = 9 + Math.floor(rng() * 4);
    clusters.push(buildCluster(x, y, z, scale, count, 1.05 + rng() * 0.72));
  }

  // Towering flanking corridor banks & distant sea-clouds (22 clusters)
  for (let i = 0; i < 22; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (205 + rng() * 365);
    const y = -18 + rng() * 94;
    const z = CLOUD_WRAP_Z_MIN + rng() * CLOUD_WRAP_Z_SPAN;
    const scale = 23 + rng() * 22;
    const count = 8 + Math.floor(rng() * 4);
    clusters.push(buildCluster(x, y, z, scale, count, 0.88 + rng() * 0.62));
  }

  return clusters;
}

function createMistRibbons(): MistRibbon[] {
  const rng = createRng(912347);
  const ribbons: MistRibbon[] = [];

  for (let i = 0; i < MIST_COUNT; i++) {
    // Concentrate softly around corridor flanks and open sea ahead
    const flank = i % 3 !== 0;
    const side = i % 2 === 0 ? -1 : 1;
    const x = flank
      ? side * (115 + rng() * 330)
      : (rng() - 0.5) * 280;
    const y = WORLD_CONSTANTS.OCEAN_Y + 6 + rng() * 28;
    const z = MIST_WRAP_Z_MIN + rng() * MIST_WRAP_Z_SPAN;

    ribbons.push({
      x,
      y,
      z,
      width: 110 + rng() * 145,
      length: 62 + rng() * 92,
      rotY: (rng() - 0.5) * 0.55,
      driftX: 2.2 + rng() * 2.4,
      driftZ: (rng() - 0.5) * 1.4,
      bobPhase: rng() * Math.PI * 2,
      seed: rng() * 20.0,
      opacity: 0.16 + rng() * 0.16,
    });
  }
  return ribbons;
}

function createBirdFlocks(): BirdFlock[] {
  const rng = createRng(618033);
  const flocks: BirdFlock[] = [];

  for (let f = 0; f < BIRD_FLOCK_COUNT; f++) {
    const side = f % 2 === 0 ? -1 : 1;
    const nearCorridor = f < 4;
    const cx = nearCorridor
      ? side * (36 + rng() * 92)
      : side * (120 + rng() * 110);
    const cy = 12 + rng() * 64;
    const cz = -90 - f * 95 + (rng() - 0.5) * 55;
    const radiusX = 24 + rng() * 34;
    const radiusZ = 34 + rng() * 44;
    const memberCount = f < 2 ? 11 : 9; // Total: 58 soaring gulls!
    const dir = rng() > 0.45 ? 1 : -1;

    const members: BirdMember[] = [];
    for (let m = 0; m < memberCount; m++) {
      members.push({
        angleOffset: m * 0.16 + (rng() - 0.5) * 0.08,
        radialOffset: (rng() - 0.5) * 16,
        heightOffset: (rng() - 0.5) * 8.5,
        flapPhase: rng() * 6.28,
        flapSpeed: 5.2 + rng() * 2.6,
        scale: 1.05 + rng() * 0.52,
        shade: rng(),
      });
    }

    flocks.push({
      cx,
      cy,
      cz,
      radiusX,
      radiusZ,
      orbitSpeed: 0.16 + rng() * 0.14,
      bobAmp: 1.8 + rng() * 2.4,
      bobFreq: 0.35 + rng() * 0.28,
      phaseOffset: rng() * Math.PI * 2,
      driftZ: -3.5 - rng() * 4.5,
      dir,
      members,
    });
  }

  return flocks;
}

/** Builds a sculpted seagull wing-pair + sleek fuselage geometry with wing bend weights */
function buildGullGeometry(): THREE.BufferGeometry {
  // Positions arranged facing -Z (forward), wings along +-X
  const verts: number[] = [];
  const weights: number[] = [];

  const pushTri = (
    a: [number, number, number], wa: number,
    b: [number, number, number], wb: number,
    c: [number, number, number], wc: number,
  ) => {
    verts.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    weights.push(wa, wb, wc);
  };

  // Left & right wings: inner cambered arm + swept pointed gull outer pinion
  for (const side of [-1, 1]) {
    const rF: [number, number, number] = [side * 0.10, 0.02, -0.34]; // root front
    const rB: [number, number, number] = [side * 0.10, 0.0, 0.28]; // root back
    const eF: [number, number, number] = [side * 0.92, 0.20, -0.18]; // elbow front (upward arch)
    const eB: [number, number, number] = [side * 0.84, 0.12, 0.30]; // elbow back
    const tip: [number, number, number] = [side * 1.92, 0.04, 0.42]; // swept pointed outer tip

    if (side === 1) {
      pushTri(rF, 0.05, rB, 0.05, eF, 0.48);
      pushTri(rB, 0.05, eB, 0.44, eF, 0.48);
      pushTri(eF, 0.48, eB, 0.44, tip, 1.0);
    } else {
      pushTri(rF, 0.05, eF, 0.48, rB, 0.05);
      pushTri(rB, 0.05, eF, 0.48, eB, 0.44);
      pushTri(eF, 0.48, tip, 1.0, eB, 0.44);
    }
  }

  // Slender gull body + tail diamond
  const nose: [number, number, number] = [0, 0.03, -0.68];
  const bodyL: [number, number, number] = [-0.14, 0.02, -0.10];
  const bodyR: [number, number, number] = [0.14, 0.02, -0.10];
  const bodyTop: [number, number, number] = [0, 0.10, -0.05];
  const tail: [number, number, number] = [0, 0.01, 0.62];

  pushTri(nose, 0, bodyL, 0, bodyTop, 0);
  pushTri(nose, 0, bodyTop, 0, bodyR, 0);
  pushTri(bodyL, 0, tail, 0, bodyTop, 0);
  pushTri(bodyTop, 0, tail, 0, bodyR, 0);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setAttribute('aWingWeight', new THREE.Float32BufferAttribute(weights, 1));
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a continuous ring of dreamy sculpted coastal ridges, mesas & sea-stacks
 * around the horizon with per-vertex normalized height for atmospheric mist fades.
 */
function buildHorizonRingGeometry(
  innerRadius: number,
  maxPeakHeight: number,
  radialSegments: number,
  seed: number,
  stackChance: number,
): THREE.BufferGeometry {
  const rng = createRng(seed);
  const rings = 5;
  const positions: number[] = [];
  const heightNorms: number[] = [];
  const indices: number[] = [];

  const profile = new Float32Array(radialSegments);
  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  const p3 = rng() * Math.PI * 2;
  const p4 = rng() * Math.PI * 2;
  const p5 = rng() * Math.PI * 2;

  for (let i = 0; i < radialSegments; i++) {
    const ang = (i / radialSegments) * Math.PI * 2;
    const broad =
      0.5 +
      0.27 * Math.sin(ang * 3.0 + p1) +
      0.19 * Math.sin(ang * 7.0 + p2) +
      0.13 * Math.sin(ang * 13.0 + p3) +
      0.08 * Math.sin(ang * 21.0 + p4) +
      0.05 * Math.sin(ang * 31.0 + p5);
    let h = Math.max(0.0, broad - 0.16) * 1.2;
    if (rng() < stackChance && h > 0.14) {
      h = Math.max(h, 0.62 + rng() * 0.56);
    }
    profile[i] = Math.min(h, 1.28);
  }

  const smoothed = new Float32Array(radialSegments);
  const scratch = new Float32Array(profile);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < radialSegments; i++) {
      const prev = scratch[(i - 1 + radialSegments) % radialSegments];
      const curr = scratch[i];
      const next = scratch[(i + 1) % radialSegments];
      smoothed[i] = prev * 0.25 + curr * 0.50 + next * 0.25;
    }
    scratch.set(smoothed);
  }

  for (let i = 0; i <= radialSegments; i++) {
    const idx = i % radialSegments;
    const ang = (i / radialSegments) * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const normPeak = smoothed[idx];
    const peakH = normPeak * maxPeakHeight;

    const rOffset = Math.sin(ang * 5.0 + p2) * 34 + Math.cos(ang * 11.0 + p3) * 20;
    const rBase = innerRadius - 48 + rOffset;
    const rFoot = innerRadius - 24 + rOffset;
    const rMid = innerRadius - 4 + rOffset;
    const rShoulder = innerRadius + 16 + rOffset;
    const rTop = innerRadius + 36 + rOffset;

    const ys = [
      -18,
      peakH * 0.20 - 8,
      peakH * 0.48 - 4,
      peakH * 0.78 - 1,
      Math.max(peakH, -10),
    ];
    const rs = [rBase, rFoot, rMid, rShoulder, rTop];
    const hns = [
      0.0,
      Math.min(normPeak * 0.24, 0.35),
      Math.min(normPeak * 0.52, 0.65),
      Math.min(normPeak * 0.80, 0.88),
      Math.min(normPeak, 1.0),
    ];

    for (let r = 0; r < rings; r++) {
      positions.push(cosA * rs[r], ys[r], sinA * rs[r]);
      heightNorms.push(hns[r]);
    }
  }

  for (let i = 0; i < radialSegments; i++) {
    const rowA = i * rings;
    const rowB = (i + 1) * rings;
    for (let r = 0; r < rings - 1; r++) {
      const a = rowA + r;
      const b = rowA + r + 1;
      const c = rowB + r + 1;
      const d = rowB + r;
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('aHeightNorm', new THREE.Float32BufferAttribute(heightNorms, 1));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/* -------------------------------------------------------------------------- */
/*  PUBLIC ENVIRONMENT FACTORY                                                */
/* -------------------------------------------------------------------------- */

export function createEnvironment(scene: THREE.Scene, initialBiome: BiomeId): EnvironmentSystem {
  const group = new THREE.Group();
  group.name = 'driftspire-environment';
  scene.add(group);

  const live = createLivePalette(BIOMES[initialBiome]);
  let targetBiome: BiomePalette = BIOMES[initialBiome];

  // Fog rig
  const fog = new THREE.FogExp2(live.fogColor.getHex(), live.fogDensity);
  scene.fog = fog;
  scene.background = live.fogColor.clone();

  // Rebalanced Lighting Rig: vivid warm sunlit key vs. crisp cool cerulean-lavender fill
  const hemiLight = new THREE.HemisphereLight(
    live.ambientSky.clone(),
    live.ambientGround.clone(),
    0.58,
  );
  group.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(live.sunLightColor.clone(), live.sunLightIntensity);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 25;
  sunLight.shadow.camera.far = 640;
  sunLight.shadow.camera.left = -135;
  sunLight.shadow.camera.right = 135;
  sunLight.shadow.camera.top = 135;
  sunLight.shadow.camera.bottom = -135;
  sunLight.shadow.bias = -0.00045;
  sunLight.shadow.normalBias = 0.045;
  sunLight.shadow.radius = 2.4;
  group.add(sunLight);
  group.add(sunLight.target);

  // Restrained cool cerulean-turquoise rim bounce opposite the sun
  const rimLight = new THREE.DirectionalLight(live.ambientSky.clone(), 0.34);
  rimLight.castShadow = false;
  group.add(rimLight);
  group.add(rimLight.target);

  // Offscreen miniature sky/sea scene for real PMREMGenerator IBL (scene.environment)
  const envScene = new THREE.Scene();
  const envGeo = new THREE.SphereGeometry(20, 32, 16);
  const envUniforms = {
    uSkyZenith: { value: live.skyZenith.clone() },
    uSkyMid: { value: live.skyMid.clone() },
    uSkyHorizon: { value: live.skyHorizon.clone() },
    uOceanShallow: { value: live.oceanShallow.clone() },
    uOceanDeep: { value: live.oceanDeep.clone() },
    uOceanSpecular: { value: live.oceanSpecular.clone() },
    uSunColor: { value: live.sunColor.clone() },
    uSunHaloColor: { value: live.sunHaloColor.clone() },
    uSunDir: { value: live.sunDirection.clone() },
  };
  const envMat = new THREE.ShaderMaterial({
    uniforms: envUniforms,
    vertexShader: ENV_IBL_VERTEX_SHADER,
    fragmentShader: ENV_IBL_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const envDome = new THREE.Mesh(envGeo, envMat);
  envScene.add(envDome);

  let pmremGenerator: THREE.PMREMGenerator | null = null;
  let pmremRenderer: THREE.WebGLRenderer | null = null;
  let currentEnvRT: THREE.WebGLRenderTarget | null = null;

  // 1. Custom Linear HDR GLSL Sky Dome (with integrated Mie corona & crisp solar disc)
  const skyGeo = new THREE.SphereGeometry(SKY_RADIUS, 36, 22);
  const skyUniforms = {
    uSkyZenith: { value: live.skyZenith.clone() },
    uSkyMid: { value: live.skyMid.clone() },
    uSkyHorizon: { value: live.skyHorizon.clone() },
    uFogColor: { value: live.fogColor.clone() },
    uSunColor: { value: live.sunColor.clone() },
    uSunHaloColor: { value: live.sunHaloColor.clone() },
    uCloudLit: { value: live.cloudLit.clone() },
    uCloudShadow: { value: live.cloudShadow.clone() },
    uSunDir: { value: live.sunDirection.clone() },
    uBiomeWeights: { value: live.biomeWeights.clone() },
    uTime: { value: 0 },
  };
  const skyMat = new THREE.ShaderMaterial({
    uniforms: skyUniforms,
    vertexShader: SKY_VERTEX_SHADER,
    fragmentShader: SKY_FRAGMENT_SHADER,
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  group.add(skyMesh);

  // 2. Porco Rosso Painterly Turquoise Ocean Plane
  const oceanGeo = new THREE.PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE, OCEAN_SEGMENTS, OCEAN_SEGMENTS);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: live.sunDirection.clone() },
    uSunColor: { value: live.sunColor.clone() },
    uSunHaloColor: { value: live.sunHaloColor.clone() },
    uOceanShallow: { value: live.oceanShallow.clone() },
    uOceanDeep: { value: live.oceanDeep.clone() },
    uOceanSpecular: { value: live.oceanSpecular.clone() },
    uSkyZenith: { value: live.skyZenith.clone() },
    uSkyHorizon: { value: live.skyHorizon.clone() },
    uSkyMid: { value: live.skyMid.clone() },
    uCloudLit: { value: live.cloudLit.clone() },
    uFogColor: { value: live.fogColor.clone() },
    uBiomeWeights: { value: live.biomeWeights.clone() },
    uFogDensity: { value: live.fogDensity },
  };
  const oceanMat = new THREE.ShaderMaterial({
    uniforms: oceanUniforms,
    vertexShader: OCEAN_VERTEX_SHADER,
    fragmentShader: OCEAN_FRAGMENT_SHADER,
    depthWrite: true,
    toneMapped: false,
    fog: false,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = WORLD_CONSTANTS.OCEAN_Y;
  oceanMesh.frustumCulled = false;
  oceanMesh.receiveShadow = false;
  oceanMesh.renderOrder = -2;
  group.add(oceanMesh);

  // 3. Soft Painterly Multi-Lobe Volumetric Cumulus Billboards (alpha-eroded fBm)
  const cloudClusters = createCloudClusters();
  const totalPuffs = cloudClusters.reduce((sum, c) => sum + c.puffs.length, 0);
  const cloudCenterArray = new Float32Array(totalPuffs * 3);
  const cloudMetaArray = new Float32Array(totalPuffs * 4);
  const cloudSizeArray = new Float32Array(totalPuffs * 2);

  const cloudCenterAttr = new THREE.InstancedBufferAttribute(cloudCenterArray, 3);
  cloudCenterAttr.setUsage(THREE.DynamicDrawUsage);
  const cloudMetaAttr = new THREE.InstancedBufferAttribute(cloudMetaArray, 4);
  cloudMetaAttr.setUsage(THREE.DynamicDrawUsage);
  const cloudSizeAttr = new THREE.InstancedBufferAttribute(cloudSizeArray, 2);
  cloudSizeAttr.setUsage(THREE.DynamicDrawUsage);

  const cloudGeo = new THREE.PlaneGeometry(1, 1);
  cloudGeo.setAttribute('aCenter', cloudCenterAttr);
  cloudGeo.setAttribute('aPuffMeta', cloudMetaAttr);
  cloudGeo.setAttribute('aPuffSize', cloudSizeAttr);

  const cloudUniforms = {
    uSunDir: { value: live.sunDirection.clone() },
    uCloudLit: { value: live.cloudLit.clone() },
    uCloudShadow: { value: live.cloudShadow.clone() },
    uSunHaloColor: { value: live.sunHaloColor.clone() },
    uSunColor: { value: live.sunColor.clone() },
    uFogColor: { value: live.fogColor.clone() },
    uSkyHorizon: { value: live.skyHorizon.clone() },
    uBiomeWeights: { value: live.biomeWeights.clone() },
    uFogDensity: { value: live.fogDensity },
  };
  const cloudMat = new THREE.ShaderMaterial({
    uniforms: cloudUniforms,
    vertexShader: CLOUD_VERTEX_SHADER,
    fragmentShader: CLOUD_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    fog: false,
  });
  const cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, totalPuffs);
  cloudMesh.frustumCulled = false;
  cloudMesh.castShadow = false;
  cloudMesh.receiveShadow = false;
  cloudMesh.renderOrder = 1;
  group.add(cloudMesh);

  // Preallocated cluster depth sorting buffers (zero per-frame allocations)
  const clusterOrder: number[] = cloudClusters.map((_, i) => i);
  const clusterDistSq = new Float32Array(cloudClusters.length);
  const clusterPosX = new Float32Array(cloudClusters.length);
  const clusterPosY = new Float32Array(cloudClusters.length);
  const clusterPosZ = new Float32Array(cloudClusters.length);

  // 4. Distant Atmospheric Horizon Mountain Ridges (3 layered parallax silhouette bands)
  const nearRingGeo = buildHorizonRingGeometry(820, 112, 108, 77311, 0.26);
  const midRingGeo = buildHorizonRingGeometry(1020, 168, 120, 88123, 0.18);
  const farRingGeo = buildHorizonRingGeometry(1240, 248, 132, 99417, 0.10);

  const makeSilhouetteMat = (fogMix: number, bandIndex: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: live.sunDirection.clone() },
        uSunHaloColor: { value: live.sunHaloColor.clone() },
        uSunColor: { value: live.sunColor.clone() },
        uFogColor: { value: live.fogColor.clone() },
        uSkyHorizon: { value: live.skyHorizon.clone() },
        uSkyMid: { value: live.skyMid.clone() },
        uRockTint: { value: live.rockTint.clone() },
        uBiomeWeights: { value: live.biomeWeights.clone() },
        uFogMix: { value: fogMix },
        uBandIndex: { value: bandIndex },
      },
      vertexShader: SILHOUETTE_VERTEX_SHADER,
      fragmentShader: SILHOUETTE_FRAGMENT_SHADER,
      side: THREE.FrontSide,
      depthWrite: true,
      toneMapped: false,
      fog: false,
    });

  const nearRingMat = makeSilhouetteMat(0.42, 0.0);
  const midRingMat = makeSilhouetteMat(0.62, 1.0);
  const farRingMat = makeSilhouetteMat(0.80, 2.0);
  const silhouetteMats = [nearRingMat, midRingMat, farRingMat];

  const horizonGroup = new THREE.Group();
  horizonGroup.name = 'horizon-silhouettes';
  const farRingMesh = new THREE.Mesh(farRingGeo, farRingMat);
  farRingMesh.frustumCulled = false;
  farRingMesh.renderOrder = -5;
  const midRingMesh = new THREE.Mesh(midRingGeo, midRingMat);
  midRingMesh.frustumCulled = false;
  midRingMesh.renderOrder = -4;
  const nearRingMesh = new THREE.Mesh(nearRingGeo, nearRingMat);
  nearRingMesh.frustumCulled = false;
  nearRingMesh.renderOrder = -3;
  horizonGroup.add(farRingMesh);
  horizonGroup.add(midRingMesh);
  horizonGroup.add(nearRingMesh);
  horizonGroup.position.y = WORLD_CONSTANTS.OCEAN_Y;
  group.add(horizonGroup);

  // 5. Drifting Low Cloud-Sea Mist Ribbons hovering around sea & island bases
  const mistRibbons = createMistRibbons();
  const mistGeo = new THREE.PlaneGeometry(1, 1);
  mistGeo.rotateX(-Math.PI / 2);
  const mistSeedArray = new Float32Array(MIST_COUNT);
  const mistOpacityArray = new Float32Array(MIST_COUNT);
  for (let i = 0; i < MIST_COUNT; i++) {
    mistSeedArray[i] = mistRibbons[i].seed;
    mistOpacityArray[i] = mistRibbons[i].opacity;
  }
  mistGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(mistSeedArray, 1));
  mistGeo.setAttribute('aOpacity', new THREE.InstancedBufferAttribute(mistOpacityArray, 1));

  const mistUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: live.sunDirection.clone() },
    uSunHaloColor: { value: live.sunHaloColor.clone() },
    uFogColor: { value: live.fogColor.clone() },
    uSkyHorizon: { value: live.skyHorizon.clone() },
    uCloudLit: { value: live.cloudLit.clone() },
    uFogDensity: { value: live.fogDensity },
  };
  const mistMat = new THREE.ShaderMaterial({
    uniforms: mistUniforms,
    vertexShader: MIST_VERTEX_SHADER,
    fragmentShader: MIST_FRAGMENT_SHADER,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    toneMapped: false,
    fog: false,
  });
  const mistMesh = new THREE.InstancedMesh(mistGeo, mistMat, MIST_COUNT);
  mistMesh.frustumCulled = false;
  mistMesh.renderOrder = 0;
  group.add(mistMesh);

  // 6. Diagonal Volumetric Sun Shafts (soft golden bloom-safe crepuscular rays)
  const godRayGroup = new THREE.Group();
  godRayGroup.name = 'crepuscular-god-rays';
  const godRayGeo = new THREE.PlaneGeometry(1, 1);
  const godRayMats: THREE.ShaderMaterial[] = [];
  const godRayMeshes: THREE.Mesh[] = [];
  const godRaySpecs = [
    { lateral: -270, depth: 340, width: 155, height: 680, phase: 0.3, opacity: 0.088 },
    { lateral: -175, depth: 270, width: 185, height: 760, phase: 1.4, opacity: 0.105 },
    { lateral: -85, depth: 390, width: 165, height: 720, phase: 2.3, opacity: 0.095 },
    { lateral: -10, depth: 310, width: 205, height: 800, phase: 3.1, opacity: 0.112 },
    { lateral: 82, depth: 440, width: 170, height: 740, phase: 4.0, opacity: 0.092 },
    { lateral: 170, depth: 330, width: 190, height: 760, phase: 4.9, opacity: 0.098 },
    { lateral: 265, depth: 420, width: 160, height: 700, phase: 5.7, opacity: 0.084 },
    { lateral: -128, depth: 495, width: 215, height: 820, phase: 6.4, opacity: 0.082 },
  ];
  for (let i = 0; i < GOD_RAY_COUNT; i++) {
    const spec = godRaySpecs[i];
    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uPhase: { value: spec.phase },
        uOpacity: { value: spec.opacity },
        uSunColor: { value: live.sunColor.clone() },
        uSunHaloColor: { value: live.sunHaloColor.clone() },
        uBiomeWeights: { value: live.biomeWeights.clone() },
      },
      vertexShader: GOD_RAY_VERTEX_SHADER,
      fragmentShader: GOD_RAY_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      toneMapped: false,
      fog: false,
    });
    const mesh = new THREE.Mesh(godRayGeo, mat);
    mesh.scale.set(spec.width, spec.height, 1);
    mesh.frustumCulled = false;
    mesh.renderOrder = 2;
    godRayMats.push(mat);
    godRayMeshes.push(mesh);
    godRayGroup.add(mesh);
  }
  group.add(godRayGroup);

  // 7. Soaring Flocks of Animated White Seabirds / Gulls
  const birdFlocks = createBirdFlocks();
  const totalBirds = birdFlocks.reduce((sum, fl) => sum + fl.members.length, 0);
  const birdMetaArray = new Float32Array(totalBirds * 4);
  let birdIdxInit = 0;
  for (let f = 0; f < birdFlocks.length; f++) {
    const members = birdFlocks[f].members;
    for (let m = 0; m < members.length; m++) {
      const b = members[m];
      const base = birdIdxInit * 4;
      birdMetaArray[base] = b.flapPhase;
      birdMetaArray[base + 1] = b.flapSpeed;
      birdMetaArray[base + 2] = b.scale;
      birdMetaArray[base + 3] = b.shade;
      birdIdxInit++;
    }
  }
  const birdGeo = buildGullGeometry();
  birdGeo.setAttribute('aBirdMeta', new THREE.InstancedBufferAttribute(birdMetaArray, 4));
  const birdUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: live.sunDirection.clone() },
    uCloudLit: { value: live.cloudLit.clone() },
    uCloudShadow: { value: live.cloudShadow.clone() },
    uSunHaloColor: { value: live.sunHaloColor.clone() },
    uFogColor: { value: live.fogColor.clone() },
    uFogDensity: { value: live.fogDensity },
  };
  const birdMat = new THREE.ShaderMaterial({
    uniforms: birdUniforms,
    vertexShader: BIRD_VERTEX_SHADER,
    fragmentShader: BIRD_FRAGMENT_SHADER,
    side: THREE.DoubleSide,
    depthWrite: true,
    toneMapped: false,
    fog: false,
  });
  const birdMesh = new THREE.InstancedMesh(birdGeo, birdMat, totalBirds);
  birdMesh.frustumCulled = false;
  birdMesh.castShadow = false;
  birdMesh.receiveShadow = false;
  birdMesh.renderOrder = 3;
  group.add(birdMesh);

  // Reusable scratch objects (zero per-frame allocations)
  const dummyObj = new THREE.Object3D();
  const targetSunDir = new THREE.Vector3();
  const targetBiomeWeights = new THREE.Vector3();
  const targetColor = new THREE.Color();
  const tempRimColor = new THREE.Color();
  const tempHemiSky = new THREE.Color();
  const tempHemiGround = new THREE.Color();
  const tempRimDir = new THREE.Vector3();
  const tempRight = new THREE.Vector3();
  const tempRayPos = new THREE.Vector3();
  const tempRayAxis = new THREE.Vector3();
  const tempBirdVel = new THREE.Vector3();
  const tempLookTarget = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);

  const pushUniforms = () => {
    fog.color.copy(live.fogColor);
    fog.density = live.fogDensity;
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(live.fogColor);
    }

    // Cool cerulean-lavender sky fill vs. crisp slate-turquoise sea bounce
    tempHemiSky.copy(live.ambientSky).lerp(live.skyMid, 0.22);
    tempHemiGround.copy(live.ambientGround).lerp(live.oceanDeep, 0.28);
    hemiLight.color.copy(tempHemiSky);
    hemiLight.groundColor.copy(tempHemiGround);
    hemiLight.intensity = 0.58;

    sunLight.color.copy(live.sunLightColor);
    sunLight.intensity = live.sunLightIntensity;

    // Opposing fill tinted cool cerulean-turquoise/indigo (zero muddy beige fill!)
    tempRimColor.copy(live.ambientSky).lerp(live.oceanShallow, 0.34).lerp(live.skyZenith, 0.24);
    rimLight.color.copy(tempRimColor);
    rimLight.intensity = 0.34;

    skyUniforms.uSkyZenith.value.copy(live.skyZenith);
    skyUniforms.uSkyMid.value.copy(live.skyMid);
    skyUniforms.uSkyHorizon.value.copy(live.skyHorizon);
    skyUniforms.uFogColor.value.copy(live.fogColor);
    skyUniforms.uSunColor.value.copy(live.sunColor);
    skyUniforms.uSunHaloColor.value.copy(live.sunHaloColor);
    skyUniforms.uCloudLit.value.copy(live.cloudLit);
    skyUniforms.uCloudShadow.value.copy(live.cloudShadow);
    skyUniforms.uSunDir.value.copy(live.sunDirection);
    skyUniforms.uBiomeWeights.value.copy(live.biomeWeights);

    oceanUniforms.uSunDir.value.copy(live.sunDirection);
    oceanUniforms.uSunColor.value.copy(live.sunColor);
    oceanUniforms.uSunHaloColor.value.copy(live.sunHaloColor);
    oceanUniforms.uOceanShallow.value.copy(live.oceanShallow);
    oceanUniforms.uOceanDeep.value.copy(live.oceanDeep);
    oceanUniforms.uOceanSpecular.value.copy(live.oceanSpecular);
    oceanUniforms.uSkyZenith.value.copy(live.skyZenith);
    oceanUniforms.uSkyHorizon.value.copy(live.skyHorizon);
    oceanUniforms.uSkyMid.value.copy(live.skyMid);
    oceanUniforms.uCloudLit.value.copy(live.cloudLit);
    oceanUniforms.uFogColor.value.copy(live.fogColor);
    oceanUniforms.uBiomeWeights.value.copy(live.biomeWeights);
    oceanUniforms.uFogDensity.value = live.fogDensity;

    cloudUniforms.uSunDir.value.copy(live.sunDirection);
    cloudUniforms.uCloudLit.value.copy(live.cloudLit);
    cloudUniforms.uCloudShadow.value.copy(live.cloudShadow);
    cloudUniforms.uSunHaloColor.value.copy(live.sunHaloColor);
    cloudUniforms.uSunColor.value.copy(live.sunColor);
    cloudUniforms.uFogColor.value.copy(live.fogColor);
    cloudUniforms.uSkyHorizon.value.copy(live.skyHorizon);
    cloudUniforms.uBiomeWeights.value.copy(live.biomeWeights);
    cloudUniforms.uFogDensity.value = live.fogDensity;

    mistUniforms.uSunDir.value.copy(live.sunDirection);
    mistUniforms.uSunHaloColor.value.copy(live.sunHaloColor);
    mistUniforms.uFogColor.value.copy(live.fogColor);
    mistUniforms.uSkyHorizon.value.copy(live.skyHorizon);
    mistUniforms.uCloudLit.value.copy(live.cloudLit);
    mistUniforms.uFogDensity.value = live.fogDensity;

    for (let i = 0; i < godRayMats.length; i++) {
      godRayMats[i].uniforms.uSunColor.value.copy(live.sunColor);
      godRayMats[i].uniforms.uSunHaloColor.value.copy(live.sunHaloColor);
      godRayMats[i].uniforms.uBiomeWeights.value.copy(live.biomeWeights);
    }

    birdUniforms.uSunDir.value.copy(live.sunDirection);
    birdUniforms.uCloudLit.value.copy(live.cloudLit);
    birdUniforms.uCloudShadow.value.copy(live.cloudShadow);
    birdUniforms.uSunHaloColor.value.copy(live.sunHaloColor);
    birdUniforms.uFogColor.value.copy(live.fogColor);
    birdUniforms.uFogDensity.value = live.fogDensity;

    for (let i = 0; i < silhouetteMats.length; i++) {
      const mat = silhouetteMats[i];
      mat.uniforms.uSunDir.value.copy(live.sunDirection);
      mat.uniforms.uSunHaloColor.value.copy(live.sunHaloColor);
      mat.uniforms.uSunColor.value.copy(live.sunColor);
      mat.uniforms.uFogColor.value.copy(live.fogColor);
      mat.uniforms.uSkyHorizon.value.copy(live.skyHorizon);
      mat.uniforms.uSkyMid.value.copy(live.skyMid);
      mat.uniforms.uRockTint.value.copy(live.rockTint);
      mat.uniforms.uBiomeWeights.value.copy(live.biomeWeights);
    }
  };

  const refreshEnvironmentMap = (renderer: THREE.WebGLRenderer) => {
    if (pmremGenerator === null || pmremRenderer !== renderer) {
      pmremGenerator?.dispose();
      pmremGenerator = new THREE.PMREMGenerator(renderer);
      pmremGenerator.compileCubemapShader();
      pmremRenderer = renderer;
    }

    envUniforms.uSkyZenith.value.copy(live.skyZenith);
    envUniforms.uSkyMid.value.copy(live.skyMid);
    envUniforms.uSkyHorizon.value.copy(live.skyHorizon);
    envUniforms.uOceanShallow.value.copy(live.oceanShallow);
    envUniforms.uOceanDeep.value.copy(live.oceanDeep);
    envUniforms.uOceanSpecular.value.copy(live.oceanSpecular);
    envUniforms.uSunColor.value.copy(live.sunColor);
    envUniforms.uSunHaloColor.value.copy(live.sunHaloColor);
    envUniforms.uSunDir.value.copy(live.sunDirection);

    const nextEnvRT = pmremGenerator.fromScene(envScene, 0.04, 0.1, 100);
    scene.environment = nextEnvRT.texture;
    if ('environmentIntensity' in scene) {
      scene.environmentIntensity = 0.88;
    }
    if (currentEnvRT) {
      currentEnvRT.dispose();
    }
    currentEnvRT = nextEnvRT;
  };

  const updateClouds = (elapsed: number, playerPos: THREE.Vector3) => {
    const count = cloudClusters.length;
    for (let i = 0; i < count; i++) {
      const c = cloudClusters[i];
      const wx = wrapRange(
        c.x + elapsed * c.driftX - playerPos.x,
        -CLOUD_WRAP_X,
        CLOUD_WRAP_X_SPAN,
      ) + playerPos.x;
      const wz = wrapRange(
        c.z + elapsed * c.driftZ - playerPos.z,
        CLOUD_WRAP_Z_MIN,
        CLOUD_WRAP_Z_SPAN,
      ) + playerPos.z;
      const wy = c.y + Math.sin(elapsed * 0.24 + c.bobPhase) * c.bobAmp;
      clusterPosX[i] = wx;
      clusterPosY[i] = wy;
      clusterPosZ[i] = wz;

      const dx = wx - playerPos.x;
      const dy = wy - playerPos.y;
      const dz = wz - playerPos.z;
      clusterDistSq[i] = dx * dx + dy * dy + dz * dz;
    }

    // Sort clusters far-to-near so translucent volumetric clouds composite cleanly
    clusterOrder.sort((a, b) => clusterDistSq[b] - clusterDistSq[a]);

    let pIdx = 0;
    for (let oi = 0; oi < count; oi++) {
      const ci = clusterOrder[oi];
      const c = cloudClusters[ci];
      const wx = clusterPosX[ci];
      const wy = clusterPosY[ci];
      const wz = clusterPosZ[ci];

      for (let j = 0; j < c.puffs.length; j++) {
        const p = c.puffs[j];
        const i3 = pIdx * 3;
        cloudCenterArray[i3] = wx + p.ox;
        cloudCenterArray[i3 + 1] = wy + p.oy;
        cloudCenterArray[i3 + 2] = wz + p.oz;

        const i4 = pIdx * 4;
        cloudMetaArray[i4] = p.seed;
        cloudMetaArray[i4 + 1] = p.heightNorm;
        cloudMetaArray[i4 + 2] = p.edgeExposure;
        cloudMetaArray[i4 + 3] = p.roll;

        const i2 = pIdx * 2;
        cloudSizeArray[i2] = p.width;
        cloudSizeArray[i2 + 1] = p.height;
        pIdx++;
      }
    }

    cloudCenterAttr.needsUpdate = true;
    cloudMetaAttr.needsUpdate = true;
    cloudSizeAttr.needsUpdate = true;
  };

  const updateMistRibbons = (elapsed: number, playerPos: THREE.Vector3) => {
    for (let i = 0; i < MIST_COUNT; i++) {
      const r = mistRibbons[i];
      const wx = wrapRange(
        r.x + elapsed * r.driftX - playerPos.x,
        -MIST_WRAP_X,
        MIST_WRAP_X_SPAN,
      ) + playerPos.x;
      const wz = wrapRange(
        r.z + elapsed * r.driftZ - playerPos.z,
        MIST_WRAP_Z_MIN,
        MIST_WRAP_Z_SPAN,
      ) + playerPos.z;
      const wy = r.y + Math.sin(elapsed * 0.22 + r.bobPhase) * 1.6;

      dummyObj.position.set(wx, wy, wz);
      dummyObj.rotation.set(0, r.rotY, 0);
      dummyObj.scale.set(r.width, 1, r.length);
      dummyObj.updateMatrix();
      mistMesh.setMatrixAt(i, dummyObj.matrix);
    }
    mistMesh.instanceMatrix.needsUpdate = true;
  };

  const updateGodRays = (elapsed: number, playerPos: THREE.Vector3) => {
    // Diagonal beam axis tilted along the sun direction so shafts sweep visibly across the corridor
    tempRayAxis.copy(live.sunDirection);
    if (tempRayAxis.lengthSq() < 1e-6) {
      tempRayAxis.set(-0.5, 0.5, -0.5).normalize();
    } else {
      tempRayAxis.normalize();
    }
    // Lift low-angle dusk shafts gently so diagonals remain graceful and readable
    tempRayAxis.y = Math.max(tempRayAxis.y, 0.42);
    tempRayAxis.normalize();

    tempRight.crossVectors(worldUp, tempRayAxis);
    if (tempRight.lengthSq() < 1e-4) {
      tempRight.set(1, 0, 0);
    } else {
      tempRight.normalize();
    }

    for (let i = 0; i < GOD_RAY_COUNT; i++) {
      const spec = godRaySpecs[i];
      const mesh = godRayMeshes[i];
      const drift = Math.sin(elapsed * 0.14 + spec.phase) * 32;

      // Anchor diagonal shafts ahead along -Z and fanned across the corridor along sun-right
      tempRayPos
        .set(playerPos.x, Math.max(playerPos.y + 150, WORLD_CONSTANTS.OCEAN_Y + 210), playerPos.z - spec.depth)
        .addScaledVector(tempRight, (spec.lateral + drift) * 0.72)
        .addScaledVector(tempRayAxis, 120);
      tempRayPos.y = Math.max(tempRayPos.y, WORLD_CONSTANTS.OCEAN_Y + 205);

      mesh.position.copy(tempRayPos);
      mesh.up.copy(tempRayAxis);
      tempLookTarget.set(playerPos.x, mesh.position.y - 120, playerPos.z);
      mesh.lookAt(tempLookTarget);

      godRayMats[i].uniforms.uTime.value = elapsed;
    }
  };

  const updateBirds = (elapsed: number, playerPos: THREE.Vector3) => {
    let idx = 0;
    for (let f = 0; f < birdFlocks.length; f++) {
      const fl = birdFlocks[f];
      const flockZ = wrapRange(
        fl.cz + elapsed * fl.driftZ - playerPos.z,
        BIRD_WRAP_Z_MIN,
        BIRD_WRAP_Z_SPAN,
      ) + playerPos.z;
      const flockX = fl.cx + playerPos.x * 0.28 + Math.sin(elapsed * 0.08 + fl.phaseOffset) * 18;
      const flockY = fl.cy + Math.sin(elapsed * fl.bobFreq + fl.phaseOffset) * fl.bobAmp;

      for (let m = 0; m < fl.members.length; m++) {
        const b = fl.members[m];
        const ang = (elapsed * fl.orbitSpeed + fl.phaseOffset + b.angleOffset) * fl.dir;
        const rx = fl.radiusX + b.radialOffset;
        const rz = fl.radiusZ + b.radialOffset * 0.8;

        const bx = flockX + Math.cos(ang) * rx;
        const bz = flockZ + Math.sin(ang) * rz;
        const by = flockY + b.heightOffset + Math.sin(elapsed * 1.1 + b.flapPhase) * 1.1;

        // Analytical velocity tangent so each gull aims smoothly along its curved path
        const vx = -Math.sin(ang) * rx * fl.orbitSpeed * fl.dir;
        const vz = Math.cos(ang) * rz * fl.orbitSpeed * fl.dir;
        tempBirdVel.set(vx, Math.cos(elapsed * 1.1 + b.flapPhase) * 0.4, vz).normalize();

        dummyObj.position.set(bx, by, bz);
        // Sculpted gull faces -Z, so aim -Z along velocity by looking opposite velocity
        tempLookTarget.set(bx - tempBirdVel.x, by - tempBirdVel.y, bz - tempBirdVel.z);
        dummyObj.lookAt(tempLookTarget);
        // Subtle authentic inward wing bank while wheeling in the thermal
        dummyObj.rotateZ(fl.dir * 0.24);
        dummyObj.scale.set(1, 1, 1);
        dummyObj.updateMatrix();
        birdMesh.setMatrixAt(idx++, dummyObj.matrix);
      }
    }
    birdMesh.instanceMatrix.needsUpdate = true;
  };

  const setTargetBiome = (biomeId: BiomeId) => {
    targetBiome = BIOMES[biomeId];
  };

  const snapToBiome = (biomeId: BiomeId) => {
    targetBiome = BIOMES[biomeId];
    live.skyZenith.set(targetBiome.skyZenith);
    live.skyMid.set(targetBiome.skyMid);
    live.skyHorizon.set(targetBiome.skyHorizon);
    live.sunColor.set(targetBiome.sunColor);
    live.sunHaloColor.set(targetBiome.sunHaloColor);
    live.fogColor.set(targetBiome.fogColor);
    live.fogDensity = targetBiome.fogDensity;
    live.ambientSky.set(targetBiome.ambientSky);
    live.ambientGround.set(targetBiome.ambientGround);
    live.sunLightColor.set(targetBiome.sunLightColor);
    live.sunLightIntensity = targetBiome.sunLightIntensity;
    live.sunDirection.set(...targetBiome.sunDirection).normalize();
    live.oceanShallow.set(targetBiome.oceanShallow);
    live.oceanDeep.set(targetBiome.oceanDeep);
    live.oceanSpecular.set(targetBiome.oceanSpecular);
    live.cloudLit.set(targetBiome.cloudLit);
    live.cloudShadow.set(targetBiome.cloudShadow);
    live.rockTint.set(targetBiome.rockTint);
    biomeWeightsForId(targetBiome.id, live.biomeWeights);
    pushUniforms();
  };

  const update = (dt: number, elapsed: number, playerPos: THREE.Vector3) => {
    const safeDt = Math.min(Math.max(dt, 0), 0.1);
    const alpha = 1 - Math.exp(-safeDt * 1.15);

    // Smoothly blend biome palette
    live.skyZenith.lerp(targetColor.set(targetBiome.skyZenith), alpha);
    live.skyMid.lerp(targetColor.set(targetBiome.skyMid), alpha);
    live.skyHorizon.lerp(targetColor.set(targetBiome.skyHorizon), alpha);
    live.sunColor.lerp(targetColor.set(targetBiome.sunColor), alpha);
    live.sunHaloColor.lerp(targetColor.set(targetBiome.sunHaloColor), alpha);
    live.fogColor.lerp(targetColor.set(targetBiome.fogColor), alpha);
    live.fogDensity += (targetBiome.fogDensity - live.fogDensity) * alpha;
    live.ambientSky.lerp(targetColor.set(targetBiome.ambientSky), alpha);
    live.ambientGround.lerp(targetColor.set(targetBiome.ambientGround), alpha);
    live.sunLightColor.lerp(targetColor.set(targetBiome.sunLightColor), alpha);
    live.sunLightIntensity += (targetBiome.sunLightIntensity - live.sunLightIntensity) * alpha;
    targetSunDir.set(...targetBiome.sunDirection).normalize();
    live.sunDirection.lerp(targetSunDir, alpha);
    if (live.sunDirection.lengthSq() < 1e-6) {
      live.sunDirection.copy(targetSunDir);
    } else {
      live.sunDirection.normalize();
    }
    live.oceanShallow.lerp(targetColor.set(targetBiome.oceanShallow), alpha);
    live.oceanDeep.lerp(targetColor.set(targetBiome.oceanDeep), alpha);
    live.oceanSpecular.lerp(targetColor.set(targetBiome.oceanSpecular), alpha);
    live.cloudLit.lerp(targetColor.set(targetBiome.cloudLit), alpha);
    live.cloudShadow.lerp(targetColor.set(targetBiome.cloudShadow), alpha);
    live.rockTint.lerp(targetColor.set(targetBiome.rockTint), alpha);
    biomeWeightsForId(targetBiome.id, targetBiomeWeights);
    live.biomeWeights.lerp(targetBiomeWeights, alpha);
    const wSum = live.biomeWeights.x + live.biomeWeights.y + live.biomeWeights.z;
    if (wSum > 1e-4) {
      live.biomeWeights.divideScalar(wSum);
    } else {
      live.biomeWeights.copy(targetBiomeWeights);
    }

    // Update animated shader clocks & push live palette
    skyUniforms.uTime.value = elapsed;
    oceanUniforms.uTime.value = elapsed;
    mistUniforms.uTime.value = elapsed;
    birdUniforms.uTime.value = elapsed;
    pushUniforms();

    // Center sky dome around player so horizon never drifts or clips
    skyMesh.position.set(playerPos.x, playerPos.y, playerPos.z);

    // Snap ocean plane to grid step so wave vertices never swim or jitter
    const snapX = Math.round(playerPos.x / OCEAN_CELL_SIZE) * OCEAN_CELL_SIZE;
    const snapZ = Math.round(playerPos.z / OCEAN_CELL_SIZE) * OCEAN_CELL_SIZE;
    oceanMesh.position.set(snapX, WORLD_CONSTANTS.OCEAN_Y, snapZ);

    // Keep distant horizon ridges anchored around the player at sea level
    horizonGroup.position.set(playerPos.x, WORLD_CONSTANTS.OCEAN_Y, playerPos.z);

    // Follow player tightly with crisp directional shadow frustum
    sunLight.target.position.copy(playerPos);
    sunLight.position.copy(playerPos).addScaledVector(live.sunDirection, 290);

    // Opposite cool cerulean-turquoise rim light
    tempRimDir
      .set(-live.sunDirection.x, Math.max(live.sunDirection.y * 0.85, 0.36), -live.sunDirection.z)
      .normalize();
    rimLight.target.position.copy(playerPos);
    rimLight.position.copy(playerPos).addScaledVector(tempRimDir, 220);

    // Update living sky elements
    updateClouds(elapsed, playerPos);
    updateMistRibbons(elapsed, playerPos);
    updateGodRays(elapsed, playerPos);
    updateBirds(elapsed, playerPos);
  };

  const dispose = () => {
    scene.remove(group);
    if (currentEnvRT) {
      if (scene.environment === currentEnvRT.texture) {
        scene.environment = null;
      }
      currentEnvRT.dispose();
      currentEnvRT = null;
    }
    pmremGenerator?.dispose();
    pmremGenerator = null;
    pmremRenderer = null;

    envGeo.dispose();
    envMat.dispose();
    skyGeo.dispose();
    skyMat.dispose();
    oceanGeo.dispose();
    oceanMat.dispose();
    cloudGeo.dispose();
    cloudMat.dispose();
    nearRingGeo.dispose();
    nearRingMat.dispose();
    midRingGeo.dispose();
    midRingMat.dispose();
    farRingGeo.dispose();
    farRingMat.dispose();
    mistGeo.dispose();
    mistMat.dispose();
    godRayGeo.dispose();
    for (let i = 0; i < godRayMats.length; i++) {
      godRayMats[i].dispose();
    }
    birdGeo.dispose();
    birdMat.dispose();
    sunLight.dispose();
    rimLight.dispose();
    hemiLight.dispose();
  };

  // Initialize positions cleanly before first frame
  update(0, 0, new THREE.Vector3(0, 14, 0));

  return {
    group,
    sunLight,
    setTargetBiome,
    snapToBiome,
    refreshEnvironmentMap,
    update,
    dispose,
  };
}
