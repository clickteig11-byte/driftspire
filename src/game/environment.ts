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

const GOD_RAY_COUNT = 5;
const BIRD_FLOCK_COUNT = 6;
const BIRD_WRAP_Z_MIN = -620;
const BIRD_WRAP_Z_MAX = 140;
const BIRD_WRAP_Z_SPAN = BIRD_WRAP_Z_MAX - BIRD_WRAP_Z_MIN;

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
  };
}

/* -------------------------------------------------------------------------- */
/*  OFFSCREEN PMREM IBL ENVIRONMENT DOME SHADER (strictly linear HDR)         */
/* -------------------------------------------------------------------------- */

const ENV_IBL_VERTEX_SHADER = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const ENV_IBL_FRAGMENT_SHADER = /* glsl */ `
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
    vec3 dir = normalize(vDir);
    vec3 sunDir = normalize(uSunDir);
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
      col = mix(horizonCream, uSkyMid, pow(max(tLow, 0.0001), 0.78));
      col = mix(col, uSkyZenith, pow(max(tHigh, 0.0001), 0.85));

      // Warm Mie halo + bright solar specular lobe for metallic brass & clearcoat hulls
      float sunDot = clamp(dot(dir, sunDir), 0.0, 1.0);
      col += uSunHaloColor * pow(max(sunDot, 0.0001), 10.0) * 0.65;
      col += uSunColor * pow(max(sunDot, 0.0001), 92.0) * 2.4;
    } else {
      // Luminous warm turquoise + horizon cream ocean bounce so undersides & brass gleam
      float depthT = smoothstep(0.0, -0.68, h);
      vec3 liftedDeep = mix(uOceanDeep, warmTurquoise, 0.62);
      col = mix(horizonCream, warmTurquoise, smoothstep(0.0, -0.22, h));
      col = mix(col, liftedDeep, depthT * 0.72);

      // Soft reflected solar glint on lower hemisphere
      vec3 reflSun = normalize(vec3(sunDir.x, -abs(sunDir.y), sunDir.z));
      float seaGlint = pow(clamp(dot(dir, reflSun), 0.0, 1.0), 14.0);
      col += mix(uOceanSpecular, champagneGold, 0.36) * seaGlint * 0.78;
    }

    // Soft warm frontal champagne-gold bounce lobe opposite the sun so camera-facing
    // metallic brass, gold trim, and clearcoat enamel never reflect a dark anti-sun sky
    vec3 bounceDir = normalize(vec3(-uSunDir.x * 0.85, 0.22, -uSunDir.z * 0.85));
    float bounceDot = clamp(dot(dir, bounceDir), 0.0, 1.0);
    float bounceBroad = pow(max(bounceDot, 0.0001), 2.8);
    float bounceSpec = pow(max(bounceDot, 0.0001), 16.0);
    col += champagneGold * (bounceBroad * 0.44 + bounceSpec * 0.68);

    // Continuous luminous warm floor (~0.28 luminance) keeping shadows bright & champagne-tinted
    vec3 floorTint = mix(warmTurquoise, champagneGold, 0.42);
    float floorLum = max(dot(floorTint, vec3(0.2126, 0.7152, 0.0722)), 0.001);
    vec3 minFloor = floorTint * (0.28 / floorLum);
    float colLum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    if (colLum < 0.28) {
      col += minFloor * ((0.28 - colLum) / 0.28);
    }

    gl_FragColor = vec4(clamp(col, 0.0, 3.2), 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  SKY DOME SHADER (strictly linear HDR, single tone-map via OutputPass)     */
/* -------------------------------------------------------------------------- */

const SKY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyMid;
  uniform vec3 uSkyHorizon;
  uniform vec3 uFogColor;
  uniform vec3 uSunColor;
  uniform vec3 uSunHaloColor;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShadow;
  uniform vec3 uSunDir;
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
    vec3 dir = normalize(vWorldDir);
    vec3 sunDir = normalize(uSunDir);
    float h = dir.y;

    // 3-stop Rayleigh sky gradient with rich saturated Mediterranean cobalt zenith
    float tLow = smoothstep(-0.02, 0.28, h);
    float tHigh = smoothstep(0.16, 0.82, h);
    vec3 sky = mix(uSkyHorizon, uSkyMid, pow(max(tLow, 0.0001), 0.72));
    sky = mix(sky, uSkyZenith, pow(max(tHigh, 0.0001), 0.84));

    // Seamless blend into scene fog at and below horizon line
    float fogBand = 1.0 - smoothstep(-0.05, 0.085, h);
    sky = mix(sky, uFogColor, fogBand * 0.76);

    // Subtle below-horizon mist tint for steep dive angles
    float below = smoothstep(0.0, -0.34, h);
    sky = mix(sky, mix(uFogColor, uSkyZenith, 0.16), below * 0.42);

    // Directional horizon warmth toward sun (no blown-out additive sprite)
    float sunDot = clamp(dot(dir, sunDir), 0.0, 1.0);
    vec2 dirXZ = normalize(vec2(dir.x, dir.z) + vec2(1e-5));
    vec2 sunXZ = normalize(vec2(sunDir.x, sunDir.z) + vec2(1e-5));
    float horizSun = pow(max(clamp(dot(dirXZ, sunXZ), 0.0, 1.0), 0.0001), 2.8);

    float hazeZ = (h - 0.015) / 0.082;
    float hazeCurve = exp(-(hazeZ * hazeZ));
    vec3 hazeTint = mix(uSkyHorizon, uSunHaloColor, horizSun * 0.56);
    sky += hazeTint * hazeCurve * (0.09 + 0.16 * horizSun);

    // Subtle windswept high-altitude cirrus wisps painted behind the solar corona
    if (h > 0.012) {
      vec2 skyUv = dir.xz / (h + 0.18);
      vec2 wind = vec2(uTime * 0.009, uTime * 0.004);
      vec2 p1 = vec2(skyUv.x * 0.68, skyUv.y * 2.25) + wind;
      float warp = fbm(p1 * 0.44 + vec2(4.2, 1.7));
      float wisps = fbm(p1 * 0.88 + vec2(warp * 0.85, -warp * 0.52));
      float detail = fbm(p1 * 2.05 + vec2(uTime * 0.007, -2.3));
      float cirrus = smoothstep(0.52, 0.81, wisps * 0.76 + detail * 0.28);

      float cirrusMask = smoothstep(0.03, 0.22, h) * (1.0 - smoothstep(0.70, 0.98, h));
      float cirrusAlpha = cirrus * cirrusMask * 0.29;

      vec3 cColor = mix(uCloudShadow, uCloudLit, smoothstep(0.45, 0.82, wisps) * 0.7 + 0.3);
      cColor = mix(cColor, uSunColor, pow(max(sunDot, 0.0001), 7.0) * 0.42);
      sky = mix(sky, min(cColor, vec3(0.98)), cirrusAlpha);
    }

    // Atmospheric Mie scatter + poetic dissolved corona (no sharp cutout sticker edge)
    float wideGlow = pow(max(sunDot, 0.0001), 5.0);
    float mieAureole = pow(max(sunDot, 0.0001), 18.0);
    float innerCorona = pow(max(sunDot, 0.0001), 60.0);
    float sunDisc = smoothstep(0.9972, 0.9996, sunDot);
    vec3 warmMie = mix(uSunHaloColor, uSunColor, 0.30);

    sky += warmMie * wideGlow * 0.17;
    sky += warmMie * mieAureole * 0.32;

    // Keep base sky below bloom threshold, then dissolve warm corona & solar core cleanly
    sky = min(sky, vec3(1.00));
    sky += mix(uSunHaloColor, uSunColor, 0.55) * innerCorona * 0.76;
    // Soft feathered lift toward incandescent cream solar center (monotonic, no pasted edge)
    sky += mix(uSunColor, vec3(1.0), 0.35) * sunDisc * 0.40;
    sky = sky / (1.0 + max(sky - vec3(1.25), vec3(0.0)) * 0.38);

    gl_FragColor = vec4(sky, 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  PORCO ROSSO PAINTERLY TURQUOISE OCEAN SHADER (linear HDR, crest lace)     */
/* -------------------------------------------------------------------------- */

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vCrest;
  varying float vRidgeSharp;
  varying float vRadialDist;

  // 5-wave non-collinear Gerstner displacement with exact slope accumulation
  vec3 evalWave(vec2 xz, vec2 dir, float wavelength, float amp, float speed, float steep, inout vec2 slope) {
    float k = 6.2831853 / wavelength;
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
    vec3 disp = vec3(0.0);
    vec3 w1 = evalWave(worldBase.xz, normalize(vec2(0.84, 0.54)), 148.0, 1.75, 0.72, 0.34, slope);
    vec3 w2 = evalWave(worldBase.xz, normalize(vec2(0.62, -0.78)), 92.0, 1.02, 1.04, 0.32, slope);
    vec3 w3 = evalWave(worldBase.xz, normalize(vec2(-0.52, 0.85)), 58.0, 0.56, 1.38, 0.28, slope);
    vec3 w4 = evalWave(worldBase.xz, normalize(vec2(0.95, -0.31)), 38.0, 0.29, 1.84, 0.26, slope);
    vec3 w5 = evalWave(worldBase.xz, normalize(vec2(-0.88, -0.47)), 25.0, 0.14, 2.28, 0.22, slope);

    disp = (w1 + w2 + w3 + w4 + w5) * distAtten;
    slope *= distAtten;

    worldBase.xyz += disp;
    vWorldPos = worldBase.xyz;
    vWaveNormal = normalize(vec3(-slope.x, 1.0, -slope.y));

    float normH = disp.y / (3.35 * max(distAtten, 0.25));
    vCrest = clamp(normH * 0.5 + 0.5, 0.0, 1.0);
    // Sharpness peaks strongly along the wind-facing leeward ridge of primary swells
    vRidgeSharp = clamp((w1.y * 0.58 + w2.y * 0.30 + w3.y * 0.18) / 2.2, -1.0, 1.0);

    gl_Position = projectionMatrix * viewMatrix * worldBase;
  }
`;

const OCEAN_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec3 uSunDir;
  uniform vec3 uSunColor;
  uniform vec3 uOceanShallow;
  uniform vec3 uOceanDeep;
  uniform vec3 uOceanSpecular;
  uniform vec3 uSkyZenith;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyMid;
  uniform vec3 uFogColor;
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
    // Primary wave dir = (0.84, 0.54), tangent along ridge = (-0.54, 0.84)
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
    // Broad organic painted Mediterranean ripples without rigid parallel grating
    vec2 p1 = vec2(warpedXZ.x * 0.15, warpedXZ.y * 0.085) + vec2(uTime * 0.24, uTime * 0.05);
    vec2 p2 = vec2(warpedXZ.x * 0.28, warpedXZ.y * 0.16) + vec2(-uTime * 0.18, uTime * 0.09);
    return vnoise(p1) * 0.62 + vnoise(p2) * 0.38;
  }

  void main() {
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 1e-4);
    vec3 L = normalize(uSunDir);

    vec2 windXZ = toWindSpace(vWorldPos.xz);
    vec2 warpedXZ = windXZ + oceanWarp(windXZ, uTime);

    // High-frequency ripple normal perturbation fades gently with distance to prevent waterfall moiré
    float rippleFade = smoothstep(420.0, 60.0, camDist);
    float eps = 0.72;
    float hC = capillaryHeight(warpedXZ);
    float hX = capillaryHeight(warpedXZ + vec2(eps, 0.0));
    float hY = capillaryHeight(warpedXZ + vec2(0.0, eps * 1.4));
    // Project perturbation back to world XZ
    float dx = (hC - hX) * 0.34;
    float dy = (hC - hY) * 0.24;
    vec3 ripplePerturb = vec3(
      dx * 0.84 - dy * 0.54,
      0.0,
      dx * 0.54 + dy * 0.84
    ) * rippleFade;
    vec3 N = normalize(vWaveNormal + ripplePerturb);

    // Crisp Fresnel balancing deep sapphire troughs & turquoise sky reflection
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(max(1.0 - ndotv, 0.0), 3.4);

    // Luminous turquoise subsurface scatter inside elevated broad painterly wave ridges
    float ndotl = clamp(dot(N, L), 0.0, 1.0);
    float sss = pow(max(dot(V, -L), 0.0), 2.8) * smoothstep(0.40, 0.90, vCrest);
    float slopeLit = smoothstep(0.34, 0.86, vCrest);
    float shallowMix = clamp(slopeLit * 0.64 + sss * 0.68 + fresnel * 0.16, 0.0, 1.0);
    vec3 waterBase = mix(uOceanDeep, uOceanShallow, shallowMix);

    // True 3-stop sky reflection for authentic sunlit Aegean water saturation
    vec3 R = reflect(-V, N);
    float ry = clamp(R.y, 0.0, 1.0);
    vec3 skyReflect = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.26, ry));
    skyReflect = mix(skyReflect, uSkyZenith, smoothstep(0.24, 0.82, ry));

    vec3 color = mix(waterBase, skyReflect * 0.92, clamp(fresnel * 0.64 + 0.04, 0.0, 0.72));

    // Gentle cerulean-turquoise sunlit face separation
    color += uOceanShallow * ndotl * 0.11;

    // Domain-warped organic wave-crest lace (no rigid diagonal pinstripes or moiré)
    float foamFade = smoothstep(540.0, 65.0, camDist);
    vec2 laceUV1 = vec2(warpedXZ.x * 0.24, warpedXZ.y * 0.10) + vec2(uTime * 0.20, -uTime * 0.03);
    vec2 laceUV2 = vec2(warpedXZ.x * 0.48, warpedXZ.y * 0.22) + vec2(uTime * 0.30, uTime * 0.05);
    float n1 = vnoise(laceUV1);
    float n2 = vnoise(laceUV2);
    // Soft undulating wave-crest filaments (fine second octave attenuated with rippleFade)
    float ridge1 = 1.0 - abs(n1 * 2.0 - 1.0);
    float ridge2 = 1.0 - abs(n2 * 2.0 - 1.0);
    float laceFilaments = smoothstep(0.56, 0.92, ridge1 * 0.68 + ridge2 * 0.38 * (0.35 + 0.65 * rippleFade));

    // Confine soft painted white lace strictly to elevated undulating Gerstner wave ridges
    float crestBand = smoothstep(0.42, 0.88, vRidgeSharp) * smoothstep(0.58, 0.92, vCrest);
    float crestEdge = smoothstep(0.66, 0.95, vCrest + (n1 - 0.5) * 0.16);
    float crestLace = (crestBand * (0.32 + 0.68 * laceFilaments) + crestEdge * laceFilaments * 0.40) * foamFade * 0.54;

    // Soft organic wind-current brushstroke streaks (domain-warped, gentle pow 2.4 ridge)
    vec2 streakUV = vec2(warpedXZ.x * 0.14, warpedXZ.y * 0.42) + vec2(uTime * 0.16, -uTime * 0.04);
    float streakLine = pow(max(1.0 - abs(vnoise(streakUV) * 2.0 - 1.0), 0.0), 2.4);
    float windStreak = streakLine * smoothstep(0.45, 0.90, fbm2(warpedXZ * 0.042 + vec2(uTime * 0.07, 0.0))) * rippleFade * 0.085;

    vec3 foamColor = mix(vec3(0.84, 0.93, 0.96), uSunColor, 0.24);
    color = mix(color, min(foamColor, vec3(0.95)), clamp(crestLace + windStreak, 0.0, 0.58));

    // Clamp body color cleanly under bloom threshold so ONLY sun glints sparkle
    color = min(color, vec3(0.96));

    // Restrained warm golden sun-path sheen + crisp diamond glints (clamped <= 1.35!)
    vec3 H = normalize(L + V);
    float sunBroad = pow(max(dot(R, L), 0.0), 26.0);
    vec3 sunPath = uOceanSpecular * sunBroad * 0.30;

    vec2 glintUV = vec2(warpedXZ.x * 0.46, warpedXZ.y * 0.24);
    float g1 = vnoise(glintUV + vec2(uTime * 0.52, -uTime * 0.20));
    float g2 = vnoise(glintUV * 1.75 + vec2(-uTime * 0.62, uTime * 0.28));
    vec3 Nglint = normalize(N + vec3((g1 - 0.5) * 0.22, 0.0, (g2 - 0.5) * 0.22) * (0.25 + 0.75 * rippleFade));
    float glintTight = pow(max(dot(Nglint, H), 0.0), 280.0) * (0.35 + 0.65 * rippleFade);
    float glintMid = pow(max(dot(Nglint, H), 0.0), 74.0);
    float sparkleGate = smoothstep(0.54, 0.90, g1 * 0.56 + g2 * 0.58);
    vec3 glints = uSunColor * (glintTight * (0.45 + sparkleGate * 0.95) + glintMid * 0.16);

    color = min(color + sunPath + glints, vec3(1.35));

    // Exact FogExp2 matching scene.fog + seamless outer horizon melt
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
    float edgeFade = smoothstep(790.0, 1220.0, vRadialDist);
    float totalFog = clamp(max(fogFactor, edgeFade), 0.0, 1.0);
    vec3 horizonFogColor = mix(uFogColor, uSkyHorizon, edgeFade * 0.44);
    color = mix(color, horizonFogColor, totalFog);

    gl_FragColor = vec4(color, 1.0);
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
  uniform vec3 uSunDir;
  uniform vec3 uCloudLit;
  uniform vec3 uCloudShadow;
  uniform vec3 uSunHaloColor;
  uniform vec3 uFogColor;
  uniform vec3 uSkyHorizon;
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

    // Slightly flatten bottom hemisphere of base puffs for authentic flat-anvil cumulus
    vec2 uv = vLocalUV;
    float flatten = smoothstep(0.55, 0.0, hNorm) * smoothstep(0.0, -0.45, uv.y);
    uv.y *= mix(1.0, 1.52, flatten);

    // Multi-lobe cauliflower edge warping via fBm (eliminates any oval/egg contour!)
    vec2 nCoord = uv * 1.45 + vec2(seed * 3.17, seed * 1.91);
    float billow = fbm(nCoord);
    float fineWisp = fbm(nCoord * 2.25 + vec2(-seed * 1.3, 4.7));
    float radius = length(uv);

    // Alpha-eroded painterly soft cloud border
    float edgeErode = (billow - 0.48) * 0.62 + (fineWisp - 0.5) * 0.28;
    float rawDensity = (1.0 - radius) + edgeErode;
    float alpha = smoothstep(0.06, 0.48, rawDensity);
    if (alpha < 0.015) discard;

    // Soft feathered outer edge for watercolor/Ghibli atmospheric softness
    float interior = smoothstep(0.18, 0.68, rawDensity);

    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 1e-4);
    vec3 L = normalize(uSunDir);

    // Build volumetric pseudo-normal across the billboard puff with fBm lobe bumps
    float eps = 0.14;
    float bX = fbm(nCoord + vec2(eps, 0.0));
    float bY = fbm(nCoord + vec2(0.0, eps));
    vec2 bump = vec2(billow - bX, billow - bY) * 2.1;

    float zDome = sqrt(max(0.06, 1.0 - min(radius * radius, 0.94)));
    vec3 N = normalize(vCamRight * (uv.x * 0.72 + bump.x) + vCamUp * (uv.y * 0.86 + bump.y) + V * zDome);

    // Painterly Ghibli wrap shading: warmer ivory sunlit crowns vs. cooler cerulean-periwinkle belly
    float sunWrap = clamp(dot(N, L) * 0.56 + 0.44, 0.0, 1.0);
    float verticalShade = smoothstep(-0.62, 0.82, uv.y) * 0.48 + hNorm * 0.52;
    float litFactor = mix(verticalShade, sunWrap, 0.52);

    vec3 warmCrown = uCloudLit * vec3(1.04, 1.02, 0.96);
    vec3 coolBelly = uCloudShadow * vec3(0.84, 0.90, 1.08) + vec3(0.0, 0.008, 0.022);

    // Crisp stepped painterly value transition (still soft, never muddy grey)
    litFactor = smoothstep(0.22, 0.80, litFactor + (billow - 0.5) * 0.24);

    vec3 color = mix(coolBelly, warmCrown, litFactor);

    // Sunlit silver-lining back-scatter concentrated on thin alpha-eroded outer wisps
    float backlit = pow(max(dot(-V, L), 0.0), 3.6);
    float rimMask = (1.0 - interior * 0.72) * (0.45 + 0.55 * edgeExp);
    color += uSunHaloColor * backlit * rimMask * 0.34;

    // Gentle sunlit crown lift so tops gleam distinctly warm above cool periwinkle undersides
    color += warmCrown * smoothstep(0.50, 1.0, verticalShade) * 0.075;

    // Subtle cool cerulean-periwinkle deepening on flat underside anvil base
    float belly = smoothstep(0.16, -0.78, uv.y) * (1.0 - hNorm * 0.65);
    color = mix(color, mix(coolBelly, uCloudShadow * vec3(0.76, 0.84, 1.06), 0.45), belly * 0.36);

    // Clamp cleanly <= 1.06 so sunlit crowns stay crisp without blowing into chalky bloom wash
    color = min(color, vec3(1.06));

    // Aerial perspective fog fade matching scene.fog
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
    float farFade = smoothstep(780.0, 1300.0, camDist);
    float totalFog = clamp(max(fogFactor * 0.88, farFade), 0.0, 1.0);
    color = mix(color, mix(uFogColor, uSkyHorizon, 0.34), totalFog);

    // Gentle near-camera fly-through fade & far horizon melt
    float nearFade = smoothstep(28.0, 78.0, camDist);
    float distAlphaFade = 1.0 - smoothstep(1060.0, 1340.0, camDist);
    float finalAlpha = alpha * mix(0.86, 0.96, interior) * nearFade * distAlphaFade;

    gl_FragColor = vec4(color, finalAlpha);
  }
`;

/* -------------------------------------------------------------------------- */
/*  DISTANT HORIZON SILHOUETTES (strictly linear HDR)                         */
/* -------------------------------------------------------------------------- */

const SILHOUETTE_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vHeightNorm;

  attribute float aHeightNorm;

  void main() {
    vHeightNorm = aHeightNorm;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const SILHOUETTE_FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uSunDir;
  uniform vec3 uSunHaloColor;
  uniform vec3 uFogColor;
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyMid;
  uniform vec3 uRockTint;
  uniform float uFogMix;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying float vHeightNorm;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);
    vec3 V = normalize(cameraPosition - vWorldPos);

    // Atmospheric blue-lavender ridges warmed slightly on sunlit faces
    float ndotl = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
    vec3 distantRock = mix(uSkyMid * 0.50, uRockTint * 0.58, 0.28 + ndotl * 0.26);

    // Subtle sunlit atmospheric back-lighting near the sun azimuth
    float sunAlign = pow(max(dot(-V, L), 0.0), 3.2);
    distantRock = mix(distantRock, uSunHaloColor * 0.85, sunAlign * 0.36 * (0.35 + 0.65 * vHeightNorm));

    // Melt lower cliff bases seamlessly into horizon sea-mist
    float mistBase = 1.0 - smoothstep(0.0, 0.62, vHeightNorm);
    vec3 horizonMist = mix(uFogColor, uSkyHorizon, 0.36);
    vec3 color = mix(distantRock, horizonMist, clamp(uFogMix + mistBase * 0.48, 0.0, 0.96));

    gl_FragColor = vec4(min(color, vec3(0.98)), 1.0);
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
    float edgeMask = pow(max(edgeX * edgeY, 0.0), 1.35);

    vec2 p = vec2(vUv.x * 3.6 + uTime * 0.018 + vSeed * 2.1, vUv.y * 1.4 - vSeed * 1.3);
    float wisp = vnoise(p) * 0.62 + vnoise(p * 2.15 + vec2(-uTime * 0.014, 3.4)) * 0.38;
    float alpha = edgeMask * smoothstep(0.28, 0.82, wisp) * vOpacity;
    if (alpha < 0.008) discard;

    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 1e-4);
    vec3 L = normalize(uSunDir);

    // Warm backlit haze facing the sun, clean sea-mist ivory elsewhere
    float backSun = pow(max(dot(-V, L), 0.0), 3.0);
    vec3 baseMist = mix(uFogColor, uCloudLit, 0.42);
    vec3 color = mix(baseMist, mix(uSunHaloColor, uSkyHorizon, 0.5), backSun * 0.45);
    color = min(color, vec3(0.95));

    float nearFade = smoothstep(42.0, 125.0, camDist);
    float fogFade = exp(-uFogDensity * uFogDensity * camDist * camDist * 0.45);
    float farFade = 1.0 - smoothstep(820.0, 1180.0, camDist);
    // Avoid sharp card edge when camera dips almost level with the ribbon
    float grazeFade = smoothstep(0.02, 0.14, abs(V.y));

    gl_FragColor = vec4(color, alpha * nearFade * fogFade * farFade * grazeFade);
  }
`;

/* -------------------------------------------------------------------------- */
/*  SUBTLE CREPUSCULAR SUN GOD-RAY SHAFTS (additive, ultra-low opacity)       */
/* -------------------------------------------------------------------------- */

const GOD_RAY_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const GOD_RAY_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uPhase;
  uniform float uOpacity;
  uniform vec3 uSunColor;
  uniform vec3 uSunHaloColor;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 N = normalize(vWorldNormal);

    // Soft side fade so shafts dissolve completely before edges
    float across = sin(clamp(vUv.x, 0.0, 1.0) * 3.14159265);
    across = pow(max(across, 0.0), 1.85);

    // Fade top softly near cloud deck, taper gracefully toward lower sea mist
    float along = smoothstep(0.0, 0.28, vUv.y) * smoothstep(1.0, 0.36, vUv.y);

    // Delicate drifting volumetric striations inside each shaft
    float stripe = 0.65 + 0.35 * sin(vUv.x * 16.0 + uTime * 0.18 + uPhase);
    float breath = 0.80 + 0.20 * sin(uTime * 0.32 + uPhase * 1.7);

    // Grazing view fade ensures cards NEVER pop edge-on
    float faceFade = pow(abs(dot(N, V)), 0.78);

    float alpha = across * along * stripe * breath * faceFade * uOpacity;
    if (alpha < 0.002) discard;

    vec3 color = mix(uSunHaloColor, uSunColor, 0.45 * vUv.y) * 0.92;
    gl_FragColor = vec4(color * alpha, 1.0);
  }
`;

/* -------------------------------------------------------------------------- */
/*  ANIMATED SOARING SEABIRDS / GULLS (custom geometry + flapping shader)     */
/* -------------------------------------------------------------------------- */

const BIRD_VERTEX_SHADER = /* glsl */ `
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
    n = normalize(n);

    vec4 worldPos = modelMatrix * instanceMatrix * vec4(pos, 1.0);
    vWorldPos = worldPos.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * n);

    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`;

const BIRD_FRAGMENT_SHADER = /* glsl */ `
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
    vec3 N = normalize(vWorldNormal);
    if (!gl_FrontFacing) N = -N;
    vec3 L = normalize(uSunDir);
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 1e-4);

    // Double-sided wing shading: warm crisp sunlit ivory top, cool sky-shadow belly
    float upFace = abs(dot(N, L)) * 0.55 + (N.y * 0.5 + 0.5) * 0.45;
    vec3 baseWhite = mix(uCloudShadow * 1.15, uCloudLit, smoothstep(0.18, 0.85, upFace));
    baseWhite *= mix(0.86, 1.0, vShade);

    // Delicate sunlit feather rim when crossing toward the sun
    float rim = pow(max(dot(-V, L), 0.0), 3.0) * 0.22;
    vec3 color = min(baseWhite + uSunHaloColor * rim, vec3(0.98));

    // Aerial perspective fog fade matching scene.fog
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
    color = mix(color, uFogColor, clamp(fogFactor * 0.92, 0.0, 1.0));

    gl_FragColor = vec4(color, 1.0);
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

  // Dramatic upper sunlit canopy cumulus banks (26 clusters)
  for (let i = 0; i < 26; i++) {
    const x = (rng() - 0.5) * CLOUD_WRAP_X_SPAN;
    const y = 104 + rng() * 102;
    const z = CLOUD_WRAP_Z_MIN + rng() * CLOUD_WRAP_Z_SPAN;
    const scale = 19 + rng() * 19;
    const count = 8 + Math.floor(rng() * 4);
    clusters.push(buildCluster(x, y, z, scale, count, 0.95 + rng() * 0.7));
  }

  // Towering flanking corridor banks & distant sea-clouds (20 clusters)
  for (let i = 0; i < 20; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (220 + rng() * 360);
    const y = -16 + rng() * 88;
    const z = CLOUD_WRAP_Z_MIN + rng() * CLOUD_WRAP_Z_SPAN;
    const scale = 21 + rng() * 21;
    const count = 7 + Math.floor(rng() * 4);
    clusters.push(buildCluster(x, y, z, scale, count, 0.78 + rng() * 0.58));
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
  const rings = 3;
  const positions: number[] = [];
  const heightNorms: number[] = [];
  const indices: number[] = [];

  const profile = new Float32Array(radialSegments);
  const p1 = rng() * Math.PI * 2;
  const p2 = rng() * Math.PI * 2;
  const p3 = rng() * Math.PI * 2;
  const p4 = rng() * Math.PI * 2;

  for (let i = 0; i < radialSegments; i++) {
    const ang = (i / radialSegments) * Math.PI * 2;
    const broad =
      0.5 +
      0.26 * Math.sin(ang * 3.0 + p1) +
      0.18 * Math.sin(ang * 7.0 + p2) +
      0.12 * Math.sin(ang * 13.0 + p3) +
      0.08 * Math.sin(ang * 23.0 + p4);
    let h = Math.max(0.0, broad - 0.19) * 1.18;
    if (rng() < stackChance && h > 0.16) {
      h = Math.max(h, 0.65 + rng() * 0.55);
    }
    profile[i] = Math.min(h, 1.25);
  }

  const smoothed = new Float32Array(radialSegments);
  const scratch = new Float32Array(profile);
  for (let pass = 0; pass < 3; pass++) {
    for (let i = 0; i < radialSegments; i++) {
      const prev = scratch[(i - 1 + radialSegments) % radialSegments];
      const curr = scratch[i];
      const next = scratch[(i + 1) % radialSegments];
      smoothed[i] = prev * 0.28 + curr * 0.44 + next * 0.28;
    }
    scratch.set(smoothed);
  }

  for (let i = 0; i <= radialSegments; i++) {
    const idx = i % radialSegments;
    const ang = (i / radialSegments) * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const peakH = smoothed[idx] * maxPeakHeight;

    const rOffset = Math.sin(ang * 5.0 + p2) * 32 + Math.cos(ang * 11.0 + p3) * 18;
    const rBase = innerRadius - 36 + rOffset;
    const rMid = innerRadius - 6 + rOffset;
    const rTop = innerRadius + 24 + rOffset;

    const ys = [-14, peakH * 0.42 - 4, Math.max(peakH, -10)];
    const rs = [rBase, rMid, rTop];
    const hns = [0.0, Math.min(smoothed[idx] * 0.52, 0.7), Math.min(smoothed[idx], 1.0)];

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
    uOceanShallow: { value: live.oceanShallow.clone() },
    uOceanDeep: { value: live.oceanDeep.clone() },
    uOceanSpecular: { value: live.oceanSpecular.clone() },
    uSkyZenith: { value: live.skyZenith.clone() },
    uSkyHorizon: { value: live.skyHorizon.clone() },
    uSkyMid: { value: live.skyMid.clone() },
    uFogColor: { value: live.fogColor.clone() },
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
    uFogColor: { value: live.fogColor.clone() },
    uSkyHorizon: { value: live.skyHorizon.clone() },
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

  // 4. Distant Atmospheric Horizon Sea-Stacks & Headlands (2 layered rings)
  const innerRingGeo = buildHorizonRingGeometry(940, 134, 96, 88123, 0.22);
  const outerRingGeo = buildHorizonRingGeometry(1140, 194, 112, 99417, 0.14);

  const makeSilhouetteMat = (fogMix: number) =>
    new THREE.ShaderMaterial({
      uniforms: {
        uSunDir: { value: live.sunDirection.clone() },
        uSunHaloColor: { value: live.sunHaloColor.clone() },
        uFogColor: { value: live.fogColor.clone() },
        uSkyHorizon: { value: live.skyHorizon.clone() },
        uSkyMid: { value: live.skyMid.clone() },
        uRockTint: { value: live.rockTint.clone() },
        uFogMix: { value: fogMix },
      },
      vertexShader: SILHOUETTE_VERTEX_SHADER,
      fragmentShader: SILHOUETTE_FRAGMENT_SHADER,
      side: THREE.FrontSide,
      depthWrite: true,
      toneMapped: false,
      fog: false,
    });

  const innerRingMat = makeSilhouetteMat(0.60);
  const outerRingMat = makeSilhouetteMat(0.82);

  const horizonGroup = new THREE.Group();
  horizonGroup.name = 'horizon-silhouettes';
  const innerRingMesh = new THREE.Mesh(innerRingGeo, innerRingMat);
  innerRingMesh.frustumCulled = false;
  innerRingMesh.renderOrder = -3;
  const outerRingMesh = new THREE.Mesh(outerRingGeo, outerRingMat);
  outerRingMesh.frustumCulled = false;
  outerRingMesh.renderOrder = -4;
  horizonGroup.add(outerRingMesh);
  horizonGroup.add(innerRingMesh);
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

  // 6. Subtle Crepuscular Sun God-Ray Shafts (anchored on sun side, low opacity 0.045–0.072)
  const godRayGroup = new THREE.Group();
  godRayGroup.name = 'crepuscular-god-rays';
  const godRayGeo = new THREE.PlaneGeometry(1, 1);
  const godRayMats: THREE.ShaderMaterial[] = [];
  const godRayMeshes: THREE.Mesh[] = [];
  const godRaySpecs = [
    { lateral: -185, depth: 0, width: 120, height: 640, phase: 0.4, opacity: 0.056 },
    { lateral: -55, depth: -45, width: 155, height: 700, phase: 1.7, opacity: 0.068 },
    { lateral: 85, depth: 20, width: 112, height: 620, phase: 3.1, opacity: 0.048 },
    { lateral: 215, depth: -30, width: 145, height: 660, phase: 4.5, opacity: 0.062 },
    { lateral: -115, depth: 65, width: 98, height: 590, phase: 5.4, opacity: 0.045 },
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
  const targetColor = new THREE.Color();
  const tempRimColor = new THREE.Color();
  const tempHemiSky = new THREE.Color();
  const tempHemiGround = new THREE.Color();
  const tempRimDir = new THREE.Vector3();
  const tempRight = new THREE.Vector3();
  const tempUp = new THREE.Vector3();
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

    oceanUniforms.uSunDir.value.copy(live.sunDirection);
    oceanUniforms.uSunColor.value.copy(live.sunColor);
    oceanUniforms.uOceanShallow.value.copy(live.oceanShallow);
    oceanUniforms.uOceanDeep.value.copy(live.oceanDeep);
    oceanUniforms.uOceanSpecular.value.copy(live.oceanSpecular);
    oceanUniforms.uSkyZenith.value.copy(live.skyZenith);
    oceanUniforms.uSkyHorizon.value.copy(live.skyHorizon);
    oceanUniforms.uSkyMid.value.copy(live.skyMid);
    oceanUniforms.uFogColor.value.copy(live.fogColor);
    oceanUniforms.uFogDensity.value = live.fogDensity;

    cloudUniforms.uSunDir.value.copy(live.sunDirection);
    cloudUniforms.uCloudLit.value.copy(live.cloudLit);
    cloudUniforms.uCloudShadow.value.copy(live.cloudShadow);
    cloudUniforms.uSunHaloColor.value.copy(live.sunHaloColor);
    cloudUniforms.uFogColor.value.copy(live.fogColor);
    cloudUniforms.uSkyHorizon.value.copy(live.skyHorizon);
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
    }

    birdUniforms.uSunDir.value.copy(live.sunDirection);
    birdUniforms.uCloudLit.value.copy(live.cloudLit);
    birdUniforms.uCloudShadow.value.copy(live.cloudShadow);
    birdUniforms.uSunHaloColor.value.copy(live.sunHaloColor);
    birdUniforms.uFogColor.value.copy(live.fogColor);
    birdUniforms.uFogDensity.value = live.fogDensity;

    for (const mat of [innerRingMat, outerRingMat]) {
      mat.uniforms.uSunDir.value.copy(live.sunDirection);
      mat.uniforms.uSunHaloColor.value.copy(live.sunHaloColor);
      mat.uniforms.uFogColor.value.copy(live.fogColor);
      mat.uniforms.uSkyHorizon.value.copy(live.skyHorizon);
      mat.uniforms.uSkyMid.value.copy(live.skyMid);
      mat.uniforms.uRockTint.value.copy(live.rockTint);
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
    // Basis aligned with sun direction so shafts angle softly from the sun across the flank
    tempRayAxis.copy(live.sunDirection).normalize();
    tempRight.crossVectors(worldUp, tempRayAxis);
    if (tempRight.lengthSq() < 1e-4) {
      tempRight.set(1, 0, 0);
    } else {
      tempRight.normalize();
    }
    tempUp.crossVectors(tempRayAxis, tempRight).normalize();

    for (let i = 0; i < GOD_RAY_COUNT; i++) {
      const spec = godRaySpecs[i];
      const mesh = godRayMeshes[i];
      const drift = Math.sin(elapsed * 0.14 + spec.phase) * 28;

      tempRayPos
        .copy(playerPos)
        .addScaledVector(tempRayAxis, 560 + spec.depth)
        .addScaledVector(tempRight, spec.lateral + drift);
      tempRayPos.y = Math.max(tempRayPos.y - 60, WORLD_CONSTANTS.OCEAN_Y + 210);

      mesh.position.copy(tempRayPos);
      // Orient quad Y axis along sun direction, facing loosely toward player corridor
      mesh.up.copy(tempRayAxis);
      tempLookTarget.copy(playerPos);
      tempLookTarget.y = mesh.position.y - 80;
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
    live.sunDirection.lerp(targetSunDir, alpha).normalize();
    live.oceanShallow.lerp(targetColor.set(targetBiome.oceanShallow), alpha);
    live.oceanDeep.lerp(targetColor.set(targetBiome.oceanDeep), alpha);
    live.oceanSpecular.lerp(targetColor.set(targetBiome.oceanSpecular), alpha);
    live.cloudLit.lerp(targetColor.set(targetBiome.cloudLit), alpha);
    live.cloudShadow.lerp(targetColor.set(targetBiome.cloudShadow), alpha);
    live.rockTint.lerp(targetColor.set(targetBiome.rockTint), alpha);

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
    innerRingGeo.dispose();
    innerRingMat.dispose();
    outerRingGeo.dispose();
    outerRingMat.dispose();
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
