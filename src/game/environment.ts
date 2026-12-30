import * as THREE from 'three';
import type { BiomeId, BiomePalette } from './types';
import { BIOMES, WORLD_CONSTANTS } from './types';

export interface EnvironmentSystem {
  group: THREE.Group;
  sunLight: THREE.DirectionalLight;
  setTargetBiome: (biomeId: BiomeId) => void;
  snapToBiome: (biomeId: BiomeId) => void;
  update: (dt: number, elapsed: number, playerPos: THREE.Vector3) => void;
  dispose: () => void;
}

const OCEAN_SIZE = 2400;
const OCEAN_SEGMENTS = 96;
const OCEAN_CELL_SIZE = OCEAN_SIZE / OCEAN_SEGMENTS;
const SKY_RADIUS = 1400;
const SUN_SPRITE_DIST = 1240;

const CLOUD_WRAP_Z_MIN = -1160;
const CLOUD_WRAP_Z_MAX = 320;
const CLOUD_WRAP_Z_SPAN = CLOUD_WRAP_Z_MAX - CLOUD_WRAP_Z_MIN;
const CLOUD_WRAP_X = 560;
const CLOUD_WRAP_X_SPAN = CLOUD_WRAP_X * 2;

interface CloudPuff {
  ox: number;
  oy: number;
  oz: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
}

interface CloudCluster {
  x: number;
  y: number;
  z: number;
  driftX: number;
  driftZ: number;
  bobPhase: number;
  bobAmp: number;
  puffs: CloudPuff[];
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

function createSunHaloTexture(): THREE.CanvasTexture {
  const size = 256;
  const half = size * 0.5;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.clearRect(0, 0, size, size);

    // Broad warm Mie atmospheric bloom
    const outer = ctx.createRadialGradient(half, half, 0, half, half, half);
    outer.addColorStop(0.0, 'rgba(255, 252, 238, 1.0)');
    outer.addColorStop(0.09, 'rgba(255, 240, 200, 0.92)');
    outer.addColorStop(0.22, 'rgba(255, 210, 140, 0.42)');
    outer.addColorStop(0.45, 'rgba(255, 185, 110, 0.14)');
    outer.addColorStop(0.75, 'rgba(255, 165, 95, 0.035)');
    outer.addColorStop(1.0, 'rgba(255, 160, 90, 0.0)');
    ctx.fillStyle = outer;
    ctx.fillRect(0, 0, size, size);

    // Soft painterly golden halo ring
    const ring = ctx.createRadialGradient(half, half, half * 0.42, half, half, half * 0.62);
    ring.addColorStop(0.0, 'rgba(255, 224, 175, 0.0)');
    ring.addColorStop(0.5, 'rgba(255, 224, 175, 0.08)');
    ring.addColorStop(1.0, 'rgba(255, 224, 175, 0.0)');
    ctx.fillStyle = ring;
    ctx.fillRect(0, 0, size, size);

    // Subtle cinema horizontal streak
    ctx.save();
    ctx.translate(half, half);
    ctx.scale(1.0, 0.11);
    const streak = ctx.createRadialGradient(0, 0, 0, 0, 0, half * 0.96);
    streak.addColorStop(0.0, 'rgba(255, 246, 216, 0.34)');
    streak.addColorStop(0.45, 'rgba(255, 208, 140, 0.12)');
    streak.addColorStop(1.0, 'rgba(255, 190, 120, 0.0)');
    ctx.fillStyle = streak;
    ctx.beginPath();
    ctx.arc(0, 0, half * 0.96, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Gentle 6-ray atmospheric diffraction glint
    ctx.save();
    ctx.translate(half, half);
    for (let i = 0; i < 6; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI) / 3 + 0.18);
      ctx.scale(1.0, 0.06);
      const ray = ctx.createRadialGradient(0, 0, 0, 0, 0, half * 0.68);
      ray.addColorStop(0.0, 'rgba(255, 248, 222, 0.22)');
      ray.addColorStop(0.5, 'rgba(255, 216, 152, 0.06)');
      ray.addColorStop(1.0, 'rgba(255, 200, 130, 0.0)');
      ctx.fillStyle = ray;
      ctx.beginPath();
      ctx.arc(0, 0, half * 0.68, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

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

    // 3-stop Rayleigh vertical sky gradient
    float tLow = smoothstep(-0.02, 0.30, h);
    float tHigh = smoothstep(0.20, 0.88, h);
    vec3 sky = mix(uSkyHorizon, uSkyMid, pow(max(tLow, 0.0001), 0.78));
    sky = mix(sky, uSkyZenith, pow(max(tHigh, 0.0001), 0.88));

    // Seamless blend into scene fog at and below horizon line
    float fogBand = 1.0 - smoothstep(-0.06, 0.095, h);
    sky = mix(sky, uFogColor, fogBand * 0.78);

    // Subtle below-horizon mist tint for extreme dive angles
    float below = smoothstep(0.0, -0.35, h);
    sky = mix(sky, mix(uFogColor, uSkyZenith, 0.14), below * 0.45);

    // Forward-scattering solar glow & Mie aureole
    float sunDot = clamp(dot(dir, sunDir), 0.0, 1.0);
    float horizDot = clamp(dot(normalize(vec2(dir.x, dir.z) + vec2(1e-5)), normalize(vec2(sunDir.x, sunDir.z) + vec2(1e-5))), 0.0, 1.0);
    float horizSun = pow(max(horizDot, 0.0001), 3.0);

    // Luminous horizon haze band warmed toward the sun
    float hazeZ = (h - 0.015) / 0.088;
    float hazeCurve = exp(-(hazeZ * hazeZ));
    vec3 hazeTint = mix(uSkyHorizon, uSunHaloColor, horizSun * 0.58);
    sky += hazeTint * hazeCurve * (0.18 + 0.24 * horizSun);

    // Broad warm glow, tighter Mie aureole, inner corona, crisp disc
    float wideGlow = pow(max(sunDot, 0.0001), 5.0);
    float mieAureole = pow(max(sunDot, 0.0001), 24.0);
    float innerCorona = pow(max(sunDot, 0.0001), 150.0);
    float sunDisc = smoothstep(0.99855, 0.99935, sunDot);

    sky += uSunHaloColor * wideGlow * 0.24;
    sky += uSunHaloColor * mieAureole * 0.44;
    sky += uSunColor * innerCorona * 0.72;
    sky = mix(sky, uSunColor * 2.1, sunDisc);

    // Subtle animated wispy high-altitude cirrus cloud streaks
    if (h > 0.01) {
      vec2 skyUv = dir.xz / (h + 0.17);
      vec2 wind = vec2(uTime * 0.010, uTime * 0.0045);
      // Anisotropic stretch gives delicate windswept brushstrokes
      vec2 p1 = vec2(skyUv.x * 0.75, skyUv.y * 2.15) + wind;
      float warp = fbm(p1 * 0.45 + vec2(4.2, 1.7));
      float wisps = fbm(p1 * 0.92 + vec2(warp * 0.9, -warp * 0.5));
      float detail = fbm(p1 * 2.1 + vec2(uTime * 0.008, -2.3));
      float cirrus = smoothstep(0.51, 0.80, wisps * 0.78 + detail * 0.28);

      // Fade cleanly near horizon & directly overhead
      float cirrusMask = smoothstep(0.025, 0.21, h) * (1.0 - smoothstep(0.72, 0.99, h));
      float cirrusAlpha = cirrus * cirrusMask * 0.31;

      // Backlit warmth on sun-facing cirrus
      vec3 cColor = mix(uCloudShadow, uCloudLit, smoothstep(0.46, 0.82, wisps) * 0.65 + 0.35);
      cColor = mix(cColor, uSunColor, pow(max(sunDot, 0.0001), 6.0) * 0.55);
      sky = mix(sky, cColor, cirrusAlpha);
    }

    gl_FragColor = vec4(sky, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const OCEAN_VERTEX_SHADER = /* glsl */ `
  uniform float uTime;

  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vCrest;
  varying float vRadialDist;

  // Sum of 4 non-collinear swells with analytical derivatives for smooth normals
  vec3 evalWave(vec2 xz, vec2 dir, float wavelength, float amp, float speed, inout vec2 slope) {
    float k = 6.2831853 / wavelength;
    float phase = dot(xz, dir) * k + uTime * speed;
    float s = sin(phase);
    float c = cos(phase);
    float steep = 0.28;
    vec2 disp = dir * (amp * steep * c);
    float dH = amp * c * k;
    slope += dir * dH;
    return vec3(disp.x, amp * s, disp.y);
  }

  void main() {
    vec4 worldBase = modelMatrix * vec4(position, 1.0);
    vec2 localXZ = position.xz;
    vRadialDist = length(localXZ);

    // Flatten waves gently toward the far horizon so horizon edge stays razor smooth
    float distAtten = smoothstep(1160.0, 420.0, vRadialDist);

    vec2 slope = vec2(0.0);
    vec3 disp = vec3(0.0);
    disp += evalWave(worldBase.xz, normalize(vec2(0.84, 0.54)), 142.0, 1.65, 0.72, slope);
    disp += evalWave(worldBase.xz, normalize(vec2(-0.56, 0.83)), 86.0, 0.96, 1.05, slope);
    disp += evalWave(worldBase.xz, normalize(vec2(0.28, -0.96)), 54.0, 0.52, 1.38, slope);
    disp += evalWave(worldBase.xz, normalize(vec2(-0.91, -0.41)), 35.0, 0.26, 1.82, slope);

    disp *= distAtten;
    slope *= distAtten;

    worldBase.xyz += disp;
    vWorldPos = worldBase.xyz;
    vWaveNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
    vCrest = clamp((disp.y / (2.9 * max(distAtten, 0.25))) * 0.5 + 0.5, 0.0, 1.0);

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
  uniform vec3 uSkyHorizon;
  uniform vec3 uSkyMid;
  uniform vec3 uFogColor;
  uniform float uFogDensity;

  varying vec3 vWorldPos;
  varying vec3 vWaveNormal;
  varying float vCrest;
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

  float rippleHeight(vec2 p) {
    float h = vnoise(p * 0.11 + vec2(uTime * 0.24, -uTime * 0.18)) * 0.6;
    h += vnoise(p * 0.23 + vec2(-uTime * 0.31, uTime * 0.22)) * 0.32;
    h += sin(p.x * 0.18 + p.y * 0.13 + uTime * 1.45) * 0.08;
    return h;
  }

  void main() {
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 1e-4);
    vec3 L = normalize(uSunDir);

    // Dual-layer scrolling capillary ripple normal perturbation (faded out cleanly at horizon)
    float rippleFade = smoothstep(950.0, 120.0, camDist);
    float eps = 0.85;
    float hC = rippleHeight(vWorldPos.xz);
    float hX = rippleHeight(vWorldPos.xz + vec2(eps, 0.0));
    float hZ = rippleHeight(vWorldPos.xz + vec2(0.0, eps));
    vec3 ripplePerturb = vec3((hC - hX) * 0.42, 0.0, (hC - hZ) * 0.42) * rippleFade;
    vec3 N = normalize(vWaveNormal + ripplePerturb);

    // Fresnel blend from deep azure (steep look) to turquoise & sky sheen (grazing)
    float ndotv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(max(1.0 - ndotv, 0.0), 3.1);

    // Subsurface turquoise scatter inside sunlit wave crests
    float ndotl = clamp(dot(N, L), 0.0, 1.0);
    float backScatter = pow(max(dot(V, -L), 0.0), 2.5) * smoothstep(0.45, 0.92, vCrest);
    float shallowFactor = clamp(smoothstep(0.32, 0.86, vCrest) * 0.65 + backScatter * 0.55 + fresnel * 0.22, 0.0, 1.0);
    vec3 waterBase = mix(uOceanDeep, uOceanShallow, shallowFactor);

    // Painted skylight ambient variation so waves read crisply even away from sun path
    vec3 skyReflect = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.58, reflect(-V, N).y));
    vec3 color = mix(waterBase, skyReflect * 0.95, clamp(fresnel * 0.66 + 0.06, 0.0, 0.78));

    // Gentle Lambertian sunlit warmth on wave faces
    color += uOceanShallow * ndotl * 0.14;

    // Golden sun-path reflection + sparkling painterly diamond glints
    vec3 H = normalize(L + V);
    vec3 R = reflect(-V, N);
    float sunBroad = pow(max(dot(R, L), 0.0), 18.0);
    color += uOceanSpecular * sunBroad * 0.48;

    // Fine glitter normal perturbation for crisp Ghibli sun sparkles
    vec2 spUv = vWorldPos.xz * 0.36;
    float sp1 = vnoise(spUv + vec2(uTime * 0.48, -uTime * 0.35));
    float sp2 = vnoise(spUv * 1.9 + vec2(-uTime * 0.62, uTime * 0.41));
    vec3 Nsparkle = normalize(N + vec3((sp1 - 0.5) * 0.26, 0.0, (sp2 - 0.5) * 0.26) * (0.35 + 0.65 * rippleFade));
    float glintTight = pow(max(dot(Nsparkle, H), 0.0), 210.0);
    float glintMid = pow(max(dot(Nsparkle, H), 0.0), 58.0);
    float sparkleMask = smoothstep(0.45, 0.88, sp1 * 0.6 + sp2 * 0.55);
    color += uSunColor * (glintTight * (1.1 + sparkleMask * 1.35) + glintMid * 0.28);

    // Subtle painted white wave-crest foam highlights & delicate wind streaks
    float foamNoise = vnoise(vWorldPos.xz * 0.085 + vec2(uTime * 0.12, -uTime * 0.07));
    float foamDetail = vnoise(vWorldPos.xz * 0.26 - vec2(uTime * 0.18, uTime * 0.1));
    float crestMask = smoothstep(0.62, 0.90, vCrest + (foamNoise - 0.45) * 0.32);
    float lacy = smoothstep(0.42, 0.78, foamDetail);
    float foam = crestMask * (0.45 + 0.55 * lacy) * smoothstep(760.0, 90.0, camDist) * 0.48;

    // Occasional soft flat-water whitecap flecks
    float fleck = smoothstep(0.84, 0.95, foamNoise * 0.65 + foamDetail * 0.52) * smoothstep(520.0, 60.0, camDist) * 0.22;
    vec3 foamColor = mix(vec3(0.92, 0.96, 0.98), uSunColor, 0.35);
    color = mix(color, foamColor, clamp(foam + fleck, 0.0, 0.62));

    // Exact FogExp2 matching scene.fog + outer radial horizon melt
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
    float edgeFade = smoothstep(760.0, 1140.0, vRadialDist);
    float totalFog = clamp(max(fogFactor, edgeFade), 0.0, 1.0);
    vec3 horizonFogColor = mix(uFogColor, uSkyHorizon, edgeFade * 0.42);
    color = mix(color, horizonFogColor, totalFog);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

const CLOUD_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vLocalY;

  void main() {
    vLocalY = position.y;
    vec4 instPos = vec4(position, 1.0);
    mat3 nMat = mat3(modelMatrix);

    #ifdef USE_INSTANCING
      instPos = instanceMatrix * instPos;
      nMat = nMat * mat3(instanceMatrix);
    #endif

    vec4 worldPos = modelMatrix * instPos;
    vWorldPos = worldPos.xyz;

    // Exact inverse-transpose for rotation + non-uniform puff scaling
    vec3 c0 = nMat[0];
    vec3 c1 = nMat[1];
    vec3 c2 = nMat[2];
    vWorldNormal = normalize(
      c0 * (normal.x / max(dot(c0, c0), 1e-5)) +
      c1 * (normal.y / max(dot(c1, c1), 1e-5)) +
      c2 * (normal.z / max(dot(c2, c2), 1e-5))
    );

    gl_Position = projectionMatrix * viewMatrix * worldPos;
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

  varying vec3 vWorldNormal;
  varying vec3 vWorldPos;
  varying float vLocalY;

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 L = normalize(uSunDir);
    vec3 toCam = cameraPosition - vWorldPos;
    float camDist = length(toCam);
    vec3 V = toCam / max(camDist, 1e-4);

    // Painterly Ghibli wrap-lighting: warm sunlit top crown, soft cool belly
    float sunWrap = clamp(dot(N, L) * 0.55 + 0.45, 0.0, 1.0);
    float upBias = smoothstep(-0.65, 0.85, N.y) * 0.72 + smoothstep(-0.8, 0.9, vLocalY) * 0.28;
    float litFactor = clamp(mix(upBias, sunWrap, 0.48), 0.0, 1.0);
    litFactor = smoothstep(0.16, 0.88, litFactor);

    vec3 color = mix(uCloudShadow, uCloudLit, litFactor);

    // Warm translucent silver-lining rim when backlit by the sun
    float backlit = pow(max(dot(-V, L), 0.0), 4.0);
    float rim = pow(max(1.0 - max(dot(N, V), 0.0), 0.0), 2.1);
    color += uSunHaloColor * (backlit * (0.28 + rim * 0.42));

    // Gentle sunlit bounce lift on cloud underside from the turquoise/golden sea
    float belly = smoothstep(0.0, -0.85, N.y);
    color += uSkyHorizon * belly * 0.08;

    // Aerial perspective fog fade matching scene.fog
    float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * camDist * camDist);
    float farFade = smoothstep(780.0, 1260.0, camDist);
    float totalFog = clamp(max(fogFactor * 0.86, farFade), 0.0, 1.0);
    color = mix(color, mix(uFogColor, uSkyHorizon, 0.3), totalFog);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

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

    // Dreamy aerial perspective base blending cool distance sky with subtle rock tint
    float ndotl = clamp(dot(N, L) * 0.5 + 0.5, 0.0, 1.0);
    vec3 distantRock = mix(uSkyMid * 0.62, uRockTint * 0.72, 0.35 + ndotl * 0.25);

    // Backlit sunlit golden atmospheric rim near the sun
    float sunAlign = pow(max(dot(-V, L), 0.0), 3.0);
    distantRock = mix(distantRock, uSunHaloColor * 0.92, sunAlign * 0.42 * (0.4 + 0.6 * vHeightNorm));

    // Melt lower cliffs softly into horizon sea-mist
    float mistBase = 1.0 - smoothstep(0.0, 0.58, vHeightNorm);
    vec3 horizonMist = mix(uFogColor, uSkyHorizon, 0.38);
    vec3 color = mix(distantRock, horizonMist, clamp(uFogMix + mistBase * 0.44, 0.0, 0.96));

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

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
    // Wide flat foundational bank
    for (let i = 0; i < puffCount; i++) {
      const t = puffCount > 1 ? i / (puffCount - 1) : 0.5;
      const spreadX = (t - 0.5) * 2.8 * baseScale + (rng() - 0.5) * 0.6 * baseScale;
      const spreadZ = (rng() - 0.5) * 1.45 * baseScale;
      const arch = 1.0 - Math.abs(t - 0.5) * 1.55;
      const rBase = (0.72 + Math.max(arch, 0) * 0.58 + rng() * 0.26) * baseScale;
      const sy = rBase * (0.48 + Math.max(arch, 0) * tallFactor * 0.34);
      const oy = Math.max(arch, 0) * 0.42 * tallFactor * baseScale + (rng() - 0.3) * 0.2 * baseScale;
      puffs.push({
        ox: spreadX,
        oy,
        oz: spreadZ,
        sx: rBase * (1.15 + rng() * 0.35),
        sy,
        sz: rBase * (0.95 + rng() * 0.32),
        rotY: rng() * Math.PI * 2,
      });
    }
    return {
      x,
      y,
      z,
      driftX: (rng() * 1.8 + 0.9) * (rng() > 0.25 ? 1 : -0.6),
      driftZ: (rng() - 0.35) * 1.4,
      bobPhase: rng() * Math.PI * 2,
      bobAmp: 0.9 + rng() * 1.4,
      puffs,
    };
  };

  // Upper sunlit sky canopy clouds (26 clusters)
  for (let i = 0; i < 26; i++) {
    const x = (rng() - 0.5) * CLOUD_WRAP_X_SPAN;
    const y = 96 + rng() * 98;
    const z = CLOUD_WRAP_Z_MIN + rng() * CLOUD_WRAP_Z_SPAN;
    const scale = 15 + rng() * 16;
    const count = 6 + Math.floor(rng() * 3);
    clusters.push(buildCluster(x, y, z, scale, count, 1.0 + rng() * 0.65));
  }

  // Dramatic flanking valley banks outside the flight boundary (20 clusters)
  for (let i = 0; i < 20; i++) {
    const side = i % 2 === 0 ? -1 : 1;
    const x = side * (225 + rng() * 320);
    const y = -22 + rng() * 78;
    const z = CLOUD_WRAP_Z_MIN + rng() * CLOUD_WRAP_Z_SPAN;
    const scale = 16 + rng() * 18;
    const count = 5 + Math.floor(rng() * 3);
    clusters.push(buildCluster(x, y, z, scale, count, 0.72 + rng() * 0.55));
  }

  return clusters;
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
  const rings = 3; // base (below ocean), mid ridge, crisp crest peak
  const positions: number[] = [];
  const heightNorms: number[] = [];
  const indices: number[] = [];

  // Smooth profile heights per angular slice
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
    // Create occasional open sea gaps between headlands for authentic archipelago framing
    let h = Math.max(0.0, broad - 0.19) * 1.18;
    // Dramatic Mediterranean sea-stack spires
    if (rng() < stackChance && h > 0.16) {
      h = Math.max(h, 0.65 + rng() * 0.55);
    }
    profile[i] = Math.min(h, 1.25);
  }

  // Smooth gently so slopes look painted rather than jagged
  const smoothed = new Float32Array(radialSegments);
  for (let i = 0; i < radialSegments; i++) {
    const prev = profile[(i - 1 + radialSegments) % radialSegments];
    const curr = profile[i];
    const next = profile[(i + 1) % radialSegments];
    smoothed[i] = prev * 0.22 + curr * 0.56 + next * 0.22;
  }

  for (let i = 0; i <= radialSegments; i++) {
    const idx = i % radialSegments;
    const ang = (i / radialSegments) * Math.PI * 2;
    const cosA = Math.cos(ang);
    const sinA = Math.sin(ang);
    const peakH = smoothed[idx] * maxPeakHeight;

    // Subtle radius modulation for organic headland bays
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
      // Inward-facing triangles (visible from inside the ring)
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

  // Lighting rig
  const hemiLight = new THREE.HemisphereLight(
    live.ambientSky.clone(),
    live.ambientGround.clone(),
    0.96,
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

  // Warm/turquoise bounce fill opposite the sun so shadowed cliffs stay painterly
  const rimLight = new THREE.DirectionalLight(live.ambientSky.clone(), 0.78);
  rimLight.castShadow = false;
  group.add(rimLight);
  group.add(rimLight.target);

  // 1. Custom GLSL Sky Dome
  const skyGeo = new THREE.SphereGeometry(SKY_RADIUS, 32, 20);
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
    toneMapped: true,
    fog: false,
  });
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.frustumCulled = false;
  skyMesh.renderOrder = -10;
  group.add(skyMesh);

  // 6. Sun Lens Halo Sprite (positioned just inside sky dome for natural island occlusion)
  const sunHaloTexture = createSunHaloTexture();
  const sunHaloMat = new THREE.SpriteMaterial({
    map: sunHaloTexture,
    color: live.sunHaloColor.clone().lerp(live.sunColor, 0.45),
    transparent: true,
    opacity: 0.9,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    depthTest: true,
    fog: false,
    toneMapped: true,
  });
  const sunHaloSprite = new THREE.Sprite(sunHaloMat);
  sunHaloSprite.scale.set(340, 340, 1);
  sunHaloSprite.frustumCulled = false;
  sunHaloSprite.renderOrder = -5;
  group.add(sunHaloSprite);

  // 2. Custom GLSL Stylized Ocean Plane
  const oceanGeo = new THREE.PlaneGeometry(OCEAN_SIZE, OCEAN_SIZE, OCEAN_SEGMENTS, OCEAN_SEGMENTS);
  oceanGeo.rotateX(-Math.PI / 2);
  const oceanUniforms = {
    uTime: { value: 0 },
    uSunDir: { value: live.sunDirection.clone() },
    uSunColor: { value: live.sunColor.clone() },
    uOceanShallow: { value: live.oceanShallow.clone() },
    uOceanDeep: { value: live.oceanDeep.clone() },
    uOceanSpecular: { value: live.oceanSpecular.clone() },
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
    toneMapped: true,
    fog: false,
  });
  const oceanMesh = new THREE.Mesh(oceanGeo, oceanMat);
  oceanMesh.position.y = WORLD_CONSTANTS.OCEAN_Y;
  oceanMesh.frustumCulled = false;
  oceanMesh.receiveShadow = false;
  oceanMesh.renderOrder = -2;
  group.add(oceanMesh);

  // 3. Sunlit Cumulus Cloud Banks (single InstancedMesh draw call)
  const cloudClusters = createCloudClusters();
  const totalPuffs = cloudClusters.reduce((sum, c) => sum + c.puffs.length, 0);
  const cloudGeo = new THREE.IcosahedronGeometry(1, 2);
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
    toneMapped: true,
    fog: false,
  });
  const cloudMesh = new THREE.InstancedMesh(cloudGeo, cloudMat, totalPuffs);
  cloudMesh.frustumCulled = false;
  cloudMesh.castShadow = false;
  cloudMesh.receiveShadow = false;
  cloudMesh.renderOrder = -1;
  group.add(cloudMesh);

  // 4. Distant Atmospheric Horizon Sea-Stacks & Headlands (2 layered rings)
  const innerRingGeo = buildHorizonRingGeometry(890, 128, 96, 88123, 0.22);
  const outerRingGeo = buildHorizonRingGeometry(1060, 185, 112, 99417, 0.14);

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
      toneMapped: true,
      fog: false,
    });

  const innerRingMat = makeSilhouetteMat(0.60);
  const outerRingMat = makeSilhouetteMat(0.80);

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

  // Reusable scratch objects (zero per-frame allocations)
  const dummyObj = new THREE.Object3D();
  const targetSunDir = new THREE.Vector3();
  const targetColor = new THREE.Color();
  const tempRimColor = new THREE.Color();
  const tempRimDir = new THREE.Vector3();
  const tempHaloTint = new THREE.Color();

  const pushUniforms = () => {
    fog.color.copy(live.fogColor);
    fog.density = live.fogDensity;
    if (scene.background instanceof THREE.Color) {
      scene.background.copy(live.fogColor);
    }

    hemiLight.color.copy(live.ambientSky);
    hemiLight.groundColor.copy(live.ambientGround);

    sunLight.color.copy(live.sunLightColor);
    sunLight.intensity = live.sunLightIntensity;

    // Opposing bounced rim fill blending sky sheen & warm ocean bounce
    tempRimColor.copy(live.ambientSky).lerp(live.oceanShallow, 0.25).lerp(live.skyHorizon, 0.22);
    rimLight.color.copy(tempRimColor);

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

    for (const mat of [innerRingMat, outerRingMat]) {
      mat.uniforms.uSunDir.value.copy(live.sunDirection);
      mat.uniforms.uSunHaloColor.value.copy(live.sunHaloColor);
      mat.uniforms.uFogColor.value.copy(live.fogColor);
      mat.uniforms.uSkyHorizon.value.copy(live.skyHorizon);
      mat.uniforms.uSkyMid.value.copy(live.skyMid);
      mat.uniforms.uRockTint.value.copy(live.rockTint);
    }

    tempHaloTint.copy(live.sunHaloColor).lerp(live.sunColor, 0.45);
    sunHaloMat.color.copy(tempHaloTint);
  };

  const updateClouds = (elapsed: number, playerPos: THREE.Vector3) => {
    let idx = 0;
    for (let i = 0; i < cloudClusters.length; i++) {
      const c = cloudClusters[i];
      const worldX = wrapRange(
        c.x + elapsed * c.driftX - playerPos.x,
        -CLOUD_WRAP_X,
        CLOUD_WRAP_X_SPAN,
      ) + playerPos.x;
      const worldZ = wrapRange(
        c.z + elapsed * c.driftZ - playerPos.z,
        CLOUD_WRAP_Z_MIN,
        CLOUD_WRAP_Z_SPAN,
      ) + playerPos.z;
      const worldY = c.y + Math.sin(elapsed * 0.28 + c.bobPhase) * c.bobAmp;

      for (let j = 0; j < c.puffs.length; j++) {
        const p = c.puffs[j];
        dummyObj.position.set(worldX + p.ox, worldY + p.oy, worldZ + p.oz);
        dummyObj.rotation.set(0, p.rotY, 0);
        dummyObj.scale.set(p.sx, p.sy, p.sz);
        dummyObj.updateMatrix();
        cloudMesh.setMatrixAt(idx++, dummyObj.matrix);
      }
    }
    cloudMesh.instanceMatrix.needsUpdate = true;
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

    // Update time uniforms & push live palette to lights, fog & shaders
    skyUniforms.uTime.value = elapsed;
    oceanUniforms.uTime.value = elapsed;
    pushUniforms();

    // Center sky dome around player so horizon never drifts or clips
    skyMesh.position.set(playerPos.x, playerPos.y, playerPos.z);

    // Anchor sun halo sprite along sun direction with gentle luminous breath
    const haloScale = 340 + Math.sin(elapsed * 0.9) * 14;
    sunHaloSprite.position
      .copy(playerPos)
      .addScaledVector(live.sunDirection, SUN_SPRITE_DIST);
    sunHaloSprite.scale.set(haloScale, haloScale, 1);
    tempHaloTint.copy(live.sunHaloColor).lerp(live.sunColor, 0.45);
    sunHaloMat.color.copy(tempHaloTint);

    // Snap ocean plane to grid step so wave vertices never swim or jitter
    const snapX = Math.round(playerPos.x / OCEAN_CELL_SIZE) * OCEAN_CELL_SIZE;
    const snapZ = Math.round(playerPos.z / OCEAN_CELL_SIZE) * OCEAN_CELL_SIZE;
    oceanMesh.position.set(snapX, WORLD_CONSTANTS.OCEAN_Y, snapZ);

    // Keep distant horizon ridges anchored around the player at sea level
    horizonGroup.position.set(playerPos.x, WORLD_CONSTANTS.OCEAN_Y, playerPos.z);

    // Follow player tightly with crisp directional shadow frustum
    sunLight.target.position.copy(playerPos);
    sunLight.position.copy(playerPos).addScaledVector(live.sunDirection, 290);

    // Opposite fill light for sunlit turquoise/apricot bounce on shadowed cliff faces
    tempRimDir.set(-live.sunDirection.x, Math.max(live.sunDirection.y * 0.85, 0.35), -live.sunDirection.z).normalize();
    rimLight.target.position.copy(playerPos);
    rimLight.position.copy(playerPos).addScaledVector(tempRimDir, 220);

    // Drift & seamlessly wrap cumulus cloud clusters
    updateClouds(elapsed, playerPos);
  };

  const dispose = () => {
    scene.remove(group);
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
    sunHaloTexture.dispose();
    sunHaloMat.dispose();
    sunLight.dispose();
    rimLight.dispose();
    hemiLight.dispose();
  };

  // Initialize positions cleanly before first frame
  update(0, 0, new THREE.Vector3(0, 12, 0));

  return {
    group,
    sunLight,
    setTargetBiome,
    snapToBiome,
    update,
    dispose,
  };
}
