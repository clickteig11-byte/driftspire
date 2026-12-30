import * as THREE from 'three';

export interface FxSystem {
  group: THREE.Group;
  emitRingBurst: (pos: THREE.Vector3, colorHex?: string) => void;
  emitShardPickup: (pos: THREE.Vector3) => void;
  emitGrazeSparks: (pos: THREE.Vector3, dir: THREE.Vector3) => void;
  emitRollShockwave: (pos: THREE.Vector3, forward: THREE.Vector3) => void;
  emitThermalBurst: (pos: THREE.Vector3) => void;
  emitCrashExplosion: (pos: THREE.Vector3, hullHex: string) => void;
  setCinemaMode?: (active: boolean) => void;
  reset: () => void;
  update: (
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    speedRatio: number,
    boosting: boolean,
    inThermal: boolean,
  ) => void;
  dispose: () => void;
}

// Pool capacities
const GLOW_MAX = 320;
const PUFF_MAX = 140;
const PETAL_MAX = 96;
const DEBRIS_MAX = 64;
const RING_MAX = 12;
const CONE_MAX = 4;
const POLLEN_COUNT = 260;
const STREAK_COUNT = 56;

// Ambient volume dimensions around player
const POLLEN_HALF_X = 58;
const POLLEN_HALF_Y = 34;
const POLLEN_HALF_Z = 82;

// Tapered air-stream ribbon outer peripheral shell (strictly clears aircraft & ring gate)
const STREAK_SPAN_Z = 148;
const STREAK_LEAD_Z = -112;
const STREAK_TRAIL_Z = 36;
const STREAK_RAD_X_MIN = 18.5;
const STREAK_RAD_Y_MIN = 13.5;
const STREAK_RAD_SPAN = 24.0;

// Ring shader crest position inside PlaneGeometry(2,2) local radius [0..1]
const DEFAULT_RING_THICKNESS = 0.020;
const RING_CREST_FACTOR = 1.0 - DEFAULT_RING_THICKNESS * 1.15;

// ---------------------------------------------------------------------------
// Internal Canvas Textures (zero external imports)
// ---------------------------------------------------------------------------

/**
 * Pure silky radial Gaussian bokeh glow with delicate warm airy falloff.
 * Zero cross-stars, zero sharp rays, zero hard clipped edges.
 */
function makeGlowTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const half = (size - 1) * 0.5;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x - half) / half;
        const dy = (y - half) / half;
        const r = Math.sqrt(Math.max(0, dx * dx + dy * dy));
        const idx = (y * size + x) * 4;
        if (r >= 1.0) {
          data[idx] = 255;
          data[idx + 1] = 240;
          data[idx + 2] = 200;
          data[idx + 3] = 0;
          continue;
        }
        // Smooth dual-Gaussian bokeh core + airy outer falloff, cosine-windowed to 0 at r=1
        const core = Math.exp(-r * r * 11.5);
        const halo = Math.exp(-r * r * 3.8) * 0.42;
        const edgeWin = Math.pow(Math.max(0, 1.0 - r * r), 1.6);
        const alpha = Math.min(1.0, (core + halo) * edgeWin);

        // Warm ivory core -> champagne gold outer halo
        const warm = Math.min(1.0, r * 1.35);
        data[idx] = 255;
        data[idx + 1] = Math.round(252 - warm * 34);
        data[idx + 2] = Math.round(240 - warm * 78);
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft multi-lobe painterly cloud/mist puff for thermal vapor & crash dust.
 */
function makePuffTexture(): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const lobes: ReadonlyArray<readonly [number, number, number, number]> = [
      [32, 32, 26, 0.56],
      [23, 28, 17, 0.34],
      [41, 30, 18, 0.32],
      [31, 41, 16, 0.28],
    ];
    for (const [lx, ly, lr, la] of lobes) {
      const g = ctx.createRadialGradient(lx, ly, 2, lx, ly, lr);
      g.addColorStop(0.0, `rgba(252, 248, 240, ${la})`);
      g.addColorStop(0.45, `rgba(238, 230, 218, ${la * 0.62})`);
      g.addColorStop(0.78, `rgba(220, 212, 200, ${la * 0.20})`);
      g.addColorStop(1.0, 'rgba(210, 202, 190, 0.0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, size, size);
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Delicate Gaussian backlit pollen mote — soft circular falloff, zero spikes.
 */
function makePollenTexture(): THREE.CanvasTexture {
  const size = 32;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(size, size);
    const data = img.data;
    const half = (size - 1) * 0.5;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (x - half) / half;
        const dy = (y - half) / half;
        const r = Math.sqrt(Math.max(0, dx * dx + dy * dy));
        const idx = (y * size + x) * 4;
        if (r >= 1.0) {
          data[idx + 3] = 0;
          continue;
        }
        const g = Math.exp(-r * r * 6.2) * Math.pow(Math.max(0, 1.0 - r * r), 1.4);
        data[idx] = 255;
        data[idx + 1] = Math.round(248 - r * 24);
        data[idx + 2] = Math.round(224 - r * 52);
        data[idx + 3] = Math.round(Math.min(1.0, g) * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Feathered tapered diamond/ribbon wind-streak texture (length along V/Y).
 * Leading tip at top (v=1), gentle fuller belly around v=0.64, wispy trailing tail to v=0.
 */
function makeStreakTexture(): THREE.CanvasTexture {
  const w = 32;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (ctx) {
    const img = ctx.createImageData(w, h);
    const data = img.data;
    const halfW = (w - 1) * 0.5;
    for (let y = 0; y < h; y++) {
      // Canvas y=0 is top (uv.y = 1.0 leading edge), y=h-1 is bottom (uv.y = 0.0 tail)
      const v = 1.0 - y / (h - 1);
      // Tapered slipstream profile: gentle leading taper, soft elongated tail
      const lead = Math.pow(Math.max(0.0, 1.0 - v), 0.92);
      const tail = Math.pow(Math.max(0.0, v), 1.55);
      const lengthAlpha = Math.min(1.0, lead * tail * 2.75);
      // Width narrows delicately toward both tips
      const widthEnvelope = 0.14 + 0.86 * Math.sin(Math.pow(Math.max(0.0, v), 0.78) * Math.PI);

      for (let x = 0; x < w; x++) {
        const u = Math.abs((x - halfW) / halfW);
        const normX = u / Math.max(0.08, widthEnvelope);
        const crossAlpha =
          normX >= 1.0
            ? 0.0
            : Math.exp(-normX * normX * 3.1) * Math.pow(Math.max(0.0, 1.0 - normX * normX), 1.55);
        const alpha = Math.min(1.0, lengthAlpha * crossAlpha);
        const idx = (y * w + x) * 4;
        data[idx] = 255;
        data[idx + 1] = 250;
        data[idx + 2] = 236;
        data[idx + 3] = Math.round(alpha * 255);
      }
    }
    ctx.putImageData(img, 0, 0);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Refined curved silk petal silhouette for festival rings, shards, and thermal leaves.
 */
function makeSilkPetalGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(0.32, 0.68, 2, 4);
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const yn = y / 0.34; // [-1, 1]
    // Taper to crisp silk diamond/leaf silhouette
    const taper = Math.max(0.04, 1.0 - Math.pow(Math.max(0, Math.abs(yn)), 1.45));
    // Gentle painterly camber curve along length and across spine
    const camberZ = -yn * yn * 0.09 + Math.abs(x) * 0.14;
    pos.setXYZ(i, x * taper * 1.15, y, camberZ);
  }
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Custom Shader Builders (strictly bloom-safe, linear RGB <= 1.0)
// ---------------------------------------------------------------------------

function createPointParticleMaterial(
  tex: THREE.Texture,
  additive: boolean,
  maxAlpha: number,
  maxPointSize: number,
  nearFadeEnd: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uMap: { value: tex },
      uPixelScale: { value: 330.0 },
      uMaxAlpha: { value: maxAlpha },
      uMaxPointSize: { value: maxPointSize },
      uNearFadeEnd: { value: nearFadeEnd },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      uniform float uPixelScale;
      uniform float uMaxPointSize;
      uniform float uNearFadeEnd;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(0.5, -mv.z);
        float nearFade = smoothstep(uNearFadeEnd * 0.25, uNearFadeEnd, dist);
        vAlpha = aAlpha * nearFade;
        vColor = clamp(aColor, 0.0, 0.96);
        gl_PointSize = clamp(aSize * (uPixelScale / dist), 0.0, uMaxPointSize);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform float uMaxAlpha;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = min(tex.a * vAlpha, uMaxAlpha);
        if (a <= 0.004) discard;
        gl_FragColor = vec4(clamp(vColor * tex.rgb, 0.0, 0.96), a);
      }
    `,
  });
}

/**
 * Crisp razor-thin antique-gold/ivory shockwave ring rendered with NormalBlending
 * so the glider inside the aperture stays 100% razor-sharp with ZERO white-out bloom.
 */
function createShockRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#e2be6e') },
      uOpacity: { value: 0.0 },
      uThickness: { value: DEFAULT_RING_THICKNESS },
      uSeed: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vLocal;
      void main() {
        vLocal = uv * 2.0 - 1.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uThickness;
      uniform float uSeed;
      varying vec2 vLocal;
      void main() {
        float r = length(vLocal);
        if (r < 0.001 || r > 1.0) discard;
        float thick = max(0.004, uThickness);
        float crest = 1.0 - thick * 1.15;
        float dist = abs(r - crest);
        float outerBand = 1.0 - smoothstep(0.0, thick * 0.92, dist);
        float coreLine = 1.0 - smoothstep(0.0, thick * 0.28, dist);
        float ang = atan(vLocal.y, vLocal.x);
        float shimmer = 0.90 + 0.10 * sin(ang * 12.0 + uSeed);
        // Antique gold rim blending into a razor-sharp ivory core
        vec3 antiqueGold = mix(clamp(uColor, 0.0, 0.96), vec3(0.87, 0.72, 0.38), 0.38);
        vec3 ivoryCore = vec3(0.96, 0.93, 0.84);
        vec3 col = clamp(mix(antiqueGold, ivoryCore, coreLine * 0.72), 0.0, 0.96);
        float a = (outerBand * 0.26 + coreLine * 0.78) * shimmer * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(col, min(a, 0.68));
      }
    `,
  });
}

/**
 * Translucent tapered vortex ring wrapping cleanly behind the wings during barrel rolls.
 * NormalBlending + subtle ivory-gold helical wind shimmer (max opacity 0.36).
 */
function createWindConeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#f4e8cd') },
      uOpacity: { value: 0.0 },
      uScroll: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uScroll;
      varying vec2 vUv;
      void main() {
        float edge = sin(vUv.y * 3.14159265);
        float edgeMask = pow(max(0.0001, edge), 2.1);
        float helixA = 0.55 + 0.45 * sin(vUv.x * 37.699 + vUv.y * 11.0 + uScroll);
        float helixB = 0.72 + 0.28 * cos(vUv.x * 18.85 - vUv.y * 7.5 + uScroll * 0.65);
        float a = edgeMask * helixA * helixB * uOpacity;
        if (a < 0.004) discard;
        gl_FragColor = vec4(clamp(uColor, 0.0, 0.96), min(a, 0.36));
      }
    `,
  });
}

/**
 * Axial-billboarded tapered air-stream wind-ribbons.
 * Faces camera cleanly around the flight velocity axis from any orbit angle,
 * bows gently along its span, and fades smoothly when viewed end-on.
 */
function createStreakRibbonMaterial(tex: THREE.Texture): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uMap: { value: tex },
      uAxis: { value: new THREE.Vector3(0, 0, -1) },
      uOpacity: { value: 0.0 },
      uLenScale: { value: 1.0 },
      uWidthScale: { value: 1.0 },
      uTime: { value: 0.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      attribute float aWidth;
      attribute float aLength;
      attribute float aCurve;
      attribute vec3 aTint;

      uniform vec3 uAxis;
      uniform float uOpacity;
      uniform float uLenScale;
      uniform float uWidthScale;
      uniform float uTime;

      varying vec2 vUv;
      varying float vFade;
      varying vec3 vTint;

      void main() {
        vUv = uv;
        vTint = clamp(aTint, 0.0, 0.96);

        vec3 center = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float axisLen = length(uAxis);
        vec3 axis = axisLen > 0.0001 ? uAxis / axisLen : vec3(0.0, 0.0, -1.0);

        vec3 toCam = cameraPosition - center;
        float camDist = length(toCam);
        vec3 viewDir = camDist > 0.001 ? toCam / camDist : vec3(0.0, 0.0, 1.0);

        // Smoothly fade when looking down the central flight axis
        float align = abs(dot(axis, viewDir));
        float angleFade = 1.0 - smoothstep(0.84, 0.96, align);

        vec3 sideRaw = cross(axis, viewDir);
        float sideLen = length(sideRaw);
        vec3 side = sideLen > 0.001 ? sideRaw / sideLen : vec3(1.0, 0.0, 0.0);

        float arch = sin(uv.y * 3.14159265);
        float sWave = sin(uv.y * 6.2831853) * (0.35 + 0.65 * arch);
        float bow = (sWave * 0.8 + arch * 0.2) * aCurve;
        float flutter = sin(uTime * 3.2 + aSeed + uv.y * 6.2831853) * 0.08 * arch;

        vec3 worldPos = center
          + axis * (position.y * aLength * uLenScale)
          + side * (position.x * aWidth * uWidthScale + bow + flutter);

        float nearFade = smoothstep(8.0, 20.0, camDist);
        float farFade = 1.0 - smoothstep(78.0, 122.0, camDist);

        vFade = uOpacity * angleFade * nearFade * farFade;
        gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying vec2 vUv;
      varying float vFade;
      varying vec3 vTint;
      void main() {
        if (vFade <= 0.004) discard;
        vec4 tex = texture2D(uMap, vUv);
        float a = min(tex.a * vFade, 0.14);
        if (a <= 0.004) discard;
        gl_FragColor = vec4(vTint * tex.rgb, a);
      }
    `,
  });
}

/**
 * Bloom-safe screen-space peripheral radial speed streaks for boost & high-speed Surge.
 * Strictly confined to outer viewport perimeter (zero center wash, NormalBlending, RGB <= 0.92).
 */
function createRadialSpeedMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthTest: false,
    depthWrite: false,
    blending: THREE.NormalBlending,
    uniforms: {
      uIntensity: { value: 0.0 },
      uTime: { value: 0.0 },
      uAspect: { value: 1.6 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = vec4(position.xy, 0.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uIntensity;
      uniform float uTime;
      uniform float uAspect;
      varying vec2 vUv;

      float hash11(float p) {
        p = fract(p * 0.1031);
        p *= p + 33.33;
        p *= p + p;
        return fract(p);
      }

      void main() {
        if (uIntensity <= 0.004) discard;
        vec2 p = vUv * 2.0 - 1.0;
        vec2 pe = vec2(p.x * mix(1.0, max(0.5, uAspect), 0.22), p.y);
        float dist = length(pe);

        // Strictly outer viewport edges — center 78% stays completely clear
        float radialMask = smoothstep(0.78, 1.14, dist);
        if (radialMask <= 0.001) discard;

        float ang = (abs(pe.x) + abs(pe.y)) > 0.0001 ? atan(pe.y, pe.x) : 0.0;
        float angNorm = (ang + 3.14159265) / 6.2831853;

        // Primary fine champagne-ivory peripheral needles
        float n1 = 78.0;
        float id1 = floor(angNorm * n1);
        float f1 = abs(fract(angNorm * n1) - 0.5) * 2.0;
        float h1 = hash11(id1 + 17.3);
        float keep1 = step(0.45, h1);
        float spd1 = 2.8 + h1 * 2.8;
        float slide1 = fract(dist * 0.85 - uTime * spd1 + h1 * 7.1);
        float len1 = smoothstep(0.06, 0.40, slide1) * (1.0 - smoothstep(0.56, 0.96, slide1));
        float width1 = 0.075 + 0.095 * radialMask;
        float line1 = (1.0 - smoothstep(0.0, width1, f1)) * keep1 * len1;

        // Secondary longer warm-gold outer slipstream needles
        float n2 = 44.0;
        float id2 = floor(angNorm * n2 + 0.37);
        float f2 = abs(fract(angNorm * n2 + 0.37) - 0.5) * 2.0;
        float h2 = hash11(id2 + 91.7);
        float keep2 = step(0.62, h2);
        float spd2 = 3.9 + h2 * 2.4;
        float slide2 = fract(dist * 0.65 - uTime * spd2 + h2 * 4.9);
        float len2 = smoothstep(0.08, 0.46, slide2) * (1.0 - smoothstep(0.62, 0.98, slide2));
        float width2 = 0.06 + 0.08 * radialMask;
        float line2 = (1.0 - smoothstep(0.0, width2, f2)) * keep2 * len2;

        float streak = clamp(line1 * 0.68 + line2 * 0.82, 0.0, 1.0) * radialMask;
        if (streak <= 0.004) discard;

        // Warm champagne-gold / ivory (#fff1d2 linearized, strictly bloom-safe <= 0.92)
        vec3 champagne = vec3(0.92, 0.82, 0.60);
        vec3 ivory = vec3(0.92, 0.87, 0.74);
        vec3 col = clamp(mix(champagne, ivory, h1 * 0.55 + 0.2), 0.0, 0.92);
        float alpha = clamp(streak * uIntensity * 0.075, 0.0, 0.075);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// Internal Particle Pool Helpers
// ---------------------------------------------------------------------------

interface BillboardPool {
  max: number;
  cursor: number;
  pos: Float32Array;
  vel: Float32Array;
  col: Float32Array;
  size: Float32Array;
  sizeStart: Float32Array;
  sizeEnd: Float32Array;
  alpha: Float32Array;
  baseAlpha: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  drag: Float32Array;
  gravity: Float32Array;
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  points: THREE.Points;
}

function createBillboardPool(
  max: number,
  tex: THREE.Texture,
  additive: boolean,
  maxAlpha: number,
  maxPointSize: number,
  nearFadeEnd: number,
): BillboardPool {
  const pos = new Float32Array(max * 3);
  const vel = new Float32Array(max * 3);
  const col = new Float32Array(max * 3);
  const size = new Float32Array(max);
  const sizeStart = new Float32Array(max);
  const sizeEnd = new Float32Array(max);
  const alpha = new Float32Array(max);
  const baseAlpha = new Float32Array(max);
  const life = new Float32Array(max);
  const maxLife = new Float32Array(max);
  const drag = new Float32Array(max);
  const gravity = new Float32Array(max);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));

  const mat = createPointParticleMaterial(tex, additive, maxAlpha, maxPointSize, nearFadeEnd);
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = additive ? 6 : 5;

  return {
    max,
    cursor: 0,
    pos,
    vel,
    col,
    size,
    sizeStart,
    sizeEnd,
    alpha,
    baseAlpha,
    life,
    maxLife,
    drag,
    gravity,
    geo,
    mat,
    points,
  };
}

function spawnBillboard(
  pool: BillboardPool,
  x: number,
  y: number,
  z: number,
  vx: number,
  vy: number,
  vz: number,
  r: number,
  g: number,
  b: number,
  s0: number,
  s1: number,
  dur: number,
  dragVal: number,
  gravVal: number,
  peakAlpha: number,
): void {
  const i = pool.cursor;
  pool.cursor = (pool.cursor + 1) % pool.max;
  const i3 = i * 3;
  pool.pos[i3] = x;
  pool.pos[i3 + 1] = y;
  pool.pos[i3 + 2] = z;
  pool.vel[i3] = vx;
  pool.vel[i3 + 1] = vy;
  pool.vel[i3 + 2] = vz;
  pool.col[i3] = Math.min(0.95, Math.max(0.0, r));
  pool.col[i3 + 1] = Math.min(0.95, Math.max(0.0, g));
  pool.col[i3 + 2] = Math.min(0.95, Math.max(0.0, b));
  pool.sizeStart[i] = s0;
  pool.sizeEnd[i] = s1;
  pool.size[i] = s0;
  pool.baseAlpha[i] = Math.min(0.65, peakAlpha);
  pool.alpha[i] = pool.baseAlpha[i] * 0.4;
  pool.life[i] = 0.0;
  pool.maxLife[i] = dur;
  pool.drag[i] = dragVal;
  pool.gravity[i] = gravVal;
}

function updateBillboardPool(pool: BillboardPool, dt: number): void {
  let dirty = false;
  for (let i = 0; i < pool.max; i++) {
    const ml = pool.maxLife[i];
    if (ml <= 0) continue;

    dirty = true;
    pool.life[i] += dt;
    if (pool.life[i] >= ml) {
      pool.maxLife[i] = 0;
      pool.alpha[i] = 0;
      pool.size[i] = 0;
      continue;
    }

    const t = pool.life[i] / ml;
    const i3 = i * 3;
    const damp = Math.exp(-pool.drag[i] * dt);
    pool.vel[i3] *= damp;
    pool.vel[i3 + 1] = pool.vel[i3 + 1] * damp - pool.gravity[i] * dt;
    pool.vel[i3 + 2] *= damp;

    pool.pos[i3] += pool.vel[i3] * dt;
    pool.pos[i3 + 1] += pool.vel[i3 + 1] * dt;
    pool.pos[i3 + 2] += pool.vel[i3 + 2] * dt;

    pool.size[i] = pool.sizeStart[i] + (pool.sizeEnd[i] - pool.sizeStart[i]) * t;
    // Crisp pop-in + silky exponential fade-out
    const fadeIn = Math.min(1.0, t * 14.0 + 0.35);
    const fadeOut = (1.0 - t) * (1.0 - t * 0.55);
    pool.alpha[i] = pool.baseAlpha[i] * fadeIn * fadeOut;
  }

  if (dirty) {
    (pool.geo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (pool.geo.getAttribute('aColor') as THREE.BufferAttribute).needsUpdate = true;
    (pool.geo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
    (pool.geo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
  }
}

function resetBillboardPool(pool: BillboardPool): void {
  pool.maxLife.fill(0);
  pool.alpha.fill(0);
  pool.size.fill(0);
  (pool.geo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;
  (pool.geo.getAttribute('aSize') as THREE.BufferAttribute).needsUpdate = true;
}

// ---------------------------------------------------------------------------
// Instanced 3D Particle Pool (painted silk petals & crash debris)
// ---------------------------------------------------------------------------

interface InstancedState {
  max: number;
  cursor: number;
  pos: Float32Array;
  vel: Float32Array;
  rot: Float32Array;
  angVel: Float32Array;
  scaleBase: Float32Array;
  life: Float32Array;
  maxLife: Float32Array;
  drag: Float32Array;
  gravity: Float32Array;
  flutterPhase: Float32Array;
  flutterAmp: Float32Array;
  swirl: Float32Array;
  originXZ: Float32Array;
  mesh: THREE.InstancedMesh;
}

function createInstancedState(
  max: number,
  geo: THREE.BufferGeometry,
  mat: THREE.Material,
): InstancedState {
  const mesh = new THREE.InstancedMesh(geo, mat, max);
  mesh.frustumCulled = false;
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);

  const zeroMat = new THREE.Matrix4().makeScale(0, 0, 0);
  const initCol = new THREE.Color('#ffffff');
  for (let i = 0; i < max; i++) {
    mesh.setMatrixAt(i, zeroMat);
    mesh.setColorAt(i, initCol);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;

  return {
    max,
    cursor: 0,
    pos: new Float32Array(max * 3),
    vel: new Float32Array(max * 3),
    rot: new Float32Array(max * 3),
    angVel: new Float32Array(max * 3),
    scaleBase: new Float32Array(max * 3),
    life: new Float32Array(max),
    maxLife: new Float32Array(max),
    drag: new Float32Array(max),
    gravity: new Float32Array(max),
    flutterPhase: new Float32Array(max),
    flutterAmp: new Float32Array(max),
    swirl: new Float32Array(max),
    originXZ: new Float32Array(max * 2),
    mesh,
  };
}

// ---------------------------------------------------------------------------
// Main Factory
// ---------------------------------------------------------------------------

export function createFxSystem(): FxSystem {
  const group = new THREE.Group();
  group.name = 'driftspire_fx';

  const glowTex = makeGlowTexture();
  const puffTex = makePuffTexture();
  const pollenTex = makePollenTexture();
  const streakTex = makeStreakTexture();

  // ---- 1. Soft Bokeh Sparks & Mist Puff Billboard Pools ----
  // Strictly bloom-safe: additive glow max alpha 0.62, max size 52px; normal puffs max alpha 0.65
  const glowPool = createBillboardPool(GLOW_MAX, glowTex, true, 0.62, 52.0, 7.5);
  const puffPool = createBillboardPool(PUFF_MAX, puffTex, false, 0.65, 108.0, 6.0);
  group.add(glowPool.points);
  group.add(puffPool.points);

  // ---- 2. Painted Silk Petals & Leaves (NormalBlending InstancedMesh) ----
  const petalGeo = makeSilkPetalGeometry();
  const petalMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.9,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
  });
  const petals = createInstancedState(PETAL_MAX, petalGeo, petalMat);
  petals.mesh.renderOrder = 6;
  group.add(petals.mesh);

  // ---- 3. Crash Debris Shards & Wood Planks (InstancedMesh) ----
  const debrisGeo = new THREE.BoxGeometry(0.65, 0.14, 0.34);
  const debrisMat = new THREE.MeshStandardMaterial({
    color: '#ffffff',
    roughness: 0.42,
    metalness: 0.28,
  });
  const debris = createInstancedState(DEBRIS_MAX, debrisGeo, debrisMat);
  debris.mesh.castShadow = true;
  group.add(debris.mesh);

  // ---- 4. Expanding Crisp Rim Ripple Rings Pool (NormalBlending) ----
  const ringGeo = new THREE.PlaneGeometry(2, 2);
  interface RingItem {
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    life: number;
    maxLife: number;
    startScale: number;
    endScale: number;
    maxOpacity: number;
    riseSpeed: number;
  }
  const rings: RingItem[] = [];
  for (let i = 0; i < RING_MAX; i++) {
    const mat = createShockRingMaterial();
    const mesh = new THREE.Mesh(ringGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    group.add(mesh);
    rings.push({
      mesh,
      mat,
      life: 0,
      maxLife: 0,
      startScale: 1,
      endScale: 8,
      maxOpacity: 0.5,
      riseSpeed: 0,
    });
  }
  let ringCursor = 0;

  // ---- 5. Barrel Roll Tapered Vortex Cones Pool (NormalBlending) ----
  const coneGeo = new THREE.CylinderGeometry(0.95, 1.85, 2.8, 32, 1, true);
  coneGeo.rotateX(Math.PI / 2); // narrow rim at +Z (aligned forward), flaring open aft
  interface ConeItem {
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    life: number;
    maxLife: number;
    aftDir: THREE.Vector3;
    maxOpacity: number;
  }
  const cones: ConeItem[] = [];
  for (let i = 0; i < CONE_MAX; i++) {
    const mat = createWindConeMaterial();
    const mesh = new THREE.Mesh(coneGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    group.add(mesh);
    cones.push({
      mesh,
      mat,
      life: 0,
      maxLife: 0,
      aftDir: new THREE.Vector3(0, 0, 1),
      maxOpacity: 0.36,
    });
  }
  let coneCursor = 0;

  // ---- 6. Ambient Sunlit Pollen Motes (subtle, soft, warm backlit) ----
  const pollenPos = new Float32Array(POLLEN_COUNT * 3);
  const pollenCol = new Float32Array(POLLEN_COUNT * 3);
  const pollenSize = new Float32Array(POLLEN_COUNT);
  const pollenAlpha = new Float32Array(POLLEN_COUNT);
  const pollenPhase = new Float32Array(POLLEN_COUNT);
  const pollenBaseAlpha = new Float32Array(POLLEN_COUNT);

  const tmpCol = new THREE.Color();
  for (let i = 0; i < POLLEN_COUNT; i++) {
    pollenPos[i * 3] = (Math.random() - 0.5) * POLLEN_HALF_X * 2;
    pollenPos[i * 3 + 1] = (Math.random() - 0.5) * POLLEN_HALF_Y * 2;
    pollenPos[i * 3 + 2] = (Math.random() - 0.5) * POLLEN_HALF_Z * 2;
    const warmPick = Math.random();
    if (warmPick < 0.62) {
      tmpCol.set('#f5e6bd');
    } else if (warmPick < 0.88) {
      tmpCol.set('#e8c273');
    } else {
      tmpCol.set('#d2e6de');
    }
    pollenCol[i * 3] = tmpCol.r;
    pollenCol[i * 3 + 1] = tmpCol.g;
    pollenCol[i * 3 + 2] = tmpCol.b;
    pollenSize[i] = 0.14 + Math.random() * 0.16;
    pollenBaseAlpha[i] = 0.16 + Math.random() * 0.2;
    pollenAlpha[i] = pollenBaseAlpha[i];
    pollenPhase[i] = Math.random() * Math.PI * 2;
  }

  const pollenGeo = new THREE.BufferGeometry();
  pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPos, 3));
  pollenGeo.setAttribute('aColor', new THREE.BufferAttribute(pollenCol, 3));
  pollenGeo.setAttribute('aSize', new THREE.BufferAttribute(pollenSize, 1));
  pollenGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pollenAlpha, 1));
  const pollenMat = createPointParticleMaterial(pollenTex, true, 0.38, 16.0, 12.0);
  const pollenPoints = new THREE.Points(pollenGeo, pollenMat);
  pollenPoints.frustumCulled = false;
  pollenPoints.renderOrder = 3;
  group.add(pollenPoints);

  // ---- 7. Tapered Curved Air-Stream Ribbons (Instanced axial-billboard planes) ----
  const streakGeo = new THREE.PlaneGeometry(1, 1, 1, 12);
  const streakSeeds = new Float32Array(STREAK_COUNT);
  const streakWidths = new Float32Array(STREAK_COUNT);
  const streakLengths = new Float32Array(STREAK_COUNT);
  const streakCurves = new Float32Array(STREAK_COUNT);
  const streakTints = new Float32Array(STREAK_COUNT * 3);
  const streakOffsets = new Float32Array(STREAK_COUNT * 3);

  function randomizeStreakXY(index: number): void {
    let a = Math.random() * Math.PI * 2;
    // Deflect the narrow bottom-center slice outward so ribbons never shoot straight up into the ring gate
    if (Math.sin(a) < -0.7 && Math.abs(Math.cos(a)) < 0.4) {
      const side = Math.cos(a) < 0 ? -1 : 1;
      a = Math.PI * 1.5 + side * (0.46 + Math.random() * 0.42);
    }
    const t = Math.pow(Math.max(0, Math.random()), 0.72); // slightly favors mid-outer frame
    const rx = STREAK_RAD_X_MIN + t * STREAK_RAD_SPAN;
    const ry = STREAK_RAD_Y_MIN + t * (STREAK_RAD_SPAN * 0.68);
    streakOffsets[index * 3] = Math.cos(a) * rx;
    streakOffsets[index * 3 + 1] = Math.sin(a) * ry;
  }

  for (let i = 0; i < STREAK_COUNT; i++) {
    randomizeStreakXY(i);
    streakOffsets[i * 3 + 2] = STREAK_LEAD_Z + Math.random() * STREAK_SPAN_Z;
    streakSeeds[i] = Math.random() * Math.PI * 2;
    streakWidths[i] = (0.24 + Math.random() * 0.24) * 0.38;
    streakLengths[i] = 7.5 + Math.random() * 9.5;
    streakCurves[i] = (Math.random() < 0.5 ? -1 : 1) * (0.42 + Math.random() * 0.48);
    const coolPick = Math.random();
    if (coolPick < 0.65) {
      tmpCol.set('#efe1c4'); // soft warm cream-ivory
    } else {
      tmpCol.set('#cde0dc'); // delicate airy sky-mist
    }
    streakTints[i * 3] = tmpCol.r;
    streakTints[i * 3 + 1] = tmpCol.g;
    streakTints[i * 3 + 2] = tmpCol.b;
  }

  streakGeo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(streakSeeds, 1));
  streakGeo.setAttribute('aWidth', new THREE.InstancedBufferAttribute(streakWidths, 1));
  streakGeo.setAttribute('aLength', new THREE.InstancedBufferAttribute(streakLengths, 1));
  streakGeo.setAttribute('aCurve', new THREE.InstancedBufferAttribute(streakCurves, 1));
  streakGeo.setAttribute('aTint', new THREE.InstancedBufferAttribute(streakTints, 3));

  const streakMat = createStreakRibbonMaterial(streakTex);
  const streakMesh = new THREE.InstancedMesh(streakGeo, streakMat, STREAK_COUNT);
  streakMesh.frustumCulled = false;
  streakMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  streakMesh.renderOrder = 4;
  group.add(streakMesh);

  // ---- 8. Peripheral Radial Speed Streaks (outer screen edges during boost / Surge) ----
  const radialSpeedGeo = new THREE.PlaneGeometry(2, 2);
  const radialSpeedMat = createRadialSpeedMaterial();
  const radialSpeedMesh = new THREE.Mesh(radialSpeedGeo, radialSpeedMat);
  radialSpeedMesh.frustumCulled = false;
  radialSpeedMesh.renderOrder = 20;
  radialSpeedMesh.visible = false;
  radialSpeedMesh.onBeforeRender = (_renderer, _scene, camera) => {
    if (camera instanceof THREE.PerspectiveCamera && Number.isFinite(camera.aspect) && camera.aspect > 0.1) {
      radialSpeedMat.uniforms.uAspect.value = camera.aspect;
    }
  };
  group.add(radialSpeedMesh);

  // Pre-allocated scratch math objects (ZERO per-frame allocations)
  const scratchMat4 = new THREE.Matrix4();
  const scratchPos = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();
  const scratchEuler = new THREE.Euler();
  const scratchScale = new THREE.Vector3();
  const scratchDir = new THREE.Vector3();
  const scratchOrthoA = new THREE.Vector3();
  const scratchOrthoB = new THREE.Vector3();
  const scratchColor = new THREE.Color();
  const scratchColorB = new THREE.Color();
  const warmIvoryColor = new THREE.Color('#f2e6c9');
  const silkCoralColor = new THREE.Color('#df8b5b');
  const emeraldLeafColor = new THREE.Color('#64b59c');
  const sageLeafColor = new THREE.Color('#9cd1b4');
  const goldLeafColor = new THREE.Color('#e5c368');
  const woodColor = new THREE.Color('#7a4526');
  const brassColor = new THREE.Color('#c99d44');
  const zAxis = new THREE.Vector3(0, 0, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3(1, 0, 0);

  // Smoothed flight axis tracking for tapered ribbons
  const prevPlayerPos = new THREE.Vector3();
  const streakAxis = new THREE.Vector3(0, 0, -1);
  let hasPrevPos = false;

  function spawnPetal(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    hexColor: THREE.Color,
    sx: number,
    sy: number,
    dur: number,
    dragVal: number,
    gravVal: number,
    flutterAmp = 2.6,
    swirl = 0,
    originX = 0,
    originZ = 0,
  ): void {
    const i = petals.cursor;
    petals.cursor = (petals.cursor + 1) % petals.max;
    const i3 = i * 3;
    petals.pos[i3] = x;
    petals.pos[i3 + 1] = y;
    petals.pos[i3 + 2] = z;
    petals.vel[i3] = vx;
    petals.vel[i3 + 1] = vy;
    petals.vel[i3 + 2] = vz;
    petals.rot[i3] = Math.random() * Math.PI * 2;
    petals.rot[i3 + 1] = Math.random() * Math.PI * 2;
    petals.rot[i3 + 2] = Math.random() * Math.PI * 2;
    petals.angVel[i3] = (Math.random() - 0.5) * 11;
    petals.angVel[i3 + 1] = (Math.random() - 0.5) * 13;
    petals.angVel[i3 + 2] = (Math.random() - 0.5) * 10;
    petals.scaleBase[i3] = sx;
    petals.scaleBase[i3 + 1] = sy;
    petals.scaleBase[i3 + 2] = sx;
    petals.life[i] = 0;
    petals.maxLife[i] = dur;
    petals.drag[i] = dragVal;
    petals.gravity[i] = gravVal;
    petals.flutterPhase[i] = Math.random() * Math.PI * 2;
    petals.flutterAmp[i] = flutterAmp;
    petals.swirl[i] = swirl;
    petals.originXZ[i * 2] = originX;
    petals.originXZ[i * 2 + 1] = originZ;
    petals.mesh.setColorAt(i, hexColor);
    if (petals.mesh.instanceColor) petals.mesh.instanceColor.needsUpdate = true;
  }

  function spawnDebris(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    hexColor: THREE.Color,
    sx: number,
    sy: number,
    sz: number,
    dur: number,
  ): void {
    const i = debris.cursor;
    debris.cursor = (debris.cursor + 1) % debris.max;
    const i3 = i * 3;
    debris.pos[i3] = x;
    debris.pos[i3 + 1] = y;
    debris.pos[i3 + 2] = z;
    debris.vel[i3] = vx;
    debris.vel[i3 + 1] = vy;
    debris.vel[i3 + 2] = vz;
    debris.rot[i3] = Math.random() * Math.PI * 2;
    debris.rot[i3 + 1] = Math.random() * Math.PI * 2;
    debris.rot[i3 + 2] = Math.random() * Math.PI * 2;
    debris.angVel[i3] = (Math.random() - 0.5) * 13;
    debris.angVel[i3 + 1] = (Math.random() - 0.5) * 13;
    debris.angVel[i3 + 2] = (Math.random() - 0.5) * 13;
    debris.scaleBase[i3] = sx;
    debris.scaleBase[i3 + 1] = sy;
    debris.scaleBase[i3 + 2] = sz;
    debris.life[i] = 0;
    debris.maxLife[i] = dur;
    debris.drag[i] = 0.55;
    debris.gravity[i] = 16.5;
    debris.flutterPhase[i] = 0;
    debris.flutterAmp[i] = 0;
    debris.swirl[i] = 0;
    debris.mesh.setColorAt(i, hexColor);
    if (debris.mesh.instanceColor) debris.mesh.instanceColor.needsUpdate = true;
  }

  function spawnRing(
    pos: THREE.Vector3,
    quat: THREE.Quaternion,
    colorHex: string,
    s0: number,
    s1: number,
    dur: number,
    thickness: number,
    maxOpacity: number,
    riseSpeed = 0,
  ): void {
    const r = rings[ringCursor];
    ringCursor = (ringCursor + 1) % RING_MAX;
    const clampedMax = Math.min(0.68, Math.max(0, maxOpacity));
    r.mesh.position.copy(pos);
    r.mesh.quaternion.copy(quat);
    r.mesh.scale.set(s0, s0, 1);
    r.mesh.visible = true;
    r.mat.uniforms.uColor.value.set(colorHex);
    r.mat.uniforms.uOpacity.value = clampedMax;
    r.mat.uniforms.uThickness.value = thickness;
    r.mat.uniforms.uSeed.value = Math.random() * Math.PI * 2;
    r.life = 0;
    r.maxLife = dur;
    r.startScale = s0;
    r.endScale = s1;
    r.maxOpacity = clampedMax;
    r.riseSpeed = riseSpeed;
  }

  function updateInstanced(
    state: InstancedState,
    dt: number,
    elapsed: number,
    isPetal: boolean,
  ): void {
    let dirty = false;
    for (let i = 0; i < state.max; i++) {
      const ml = state.maxLife[i];
      if (ml <= 0) continue;
      dirty = true;
      state.life[i] += dt;
      if (state.life[i] >= ml) {
        state.maxLife[i] = 0;
        scratchMat4.makeScale(0, 0, 0);
        state.mesh.setMatrixAt(i, scratchMat4);
        continue;
      }

      const t = state.life[i] / ml;
      const i3 = i * 3;
      const damp = Math.exp(-state.drag[i] * dt);
      state.vel[i3] *= damp;
      state.vel[i3 + 1] = state.vel[i3 + 1] * damp - state.gravity[i] * dt;
      state.vel[i3 + 2] *= damp;

      if (isPetal) {
        const ph = state.flutterPhase[i];
        const amp = state.flutterAmp[i];
        const swayX = Math.sin(elapsed * 5.2 + ph) * amp * dt;
        const swayZ = Math.cos(elapsed * 4.4 + ph * 1.3) * amp * 0.75 * dt;
        state.pos[i3] += state.vel[i3] * dt + swayX;
        state.pos[i3 + 1] += state.vel[i3 + 1] * dt;
        state.pos[i3 + 2] += state.vel[i3 + 2] * dt + swayZ;

        const swirlRate = state.swirl[i];
        if (swirlRate !== 0) {
          const i2 = i * 2;
          const ox = state.originXZ[i2];
          const oz = state.originXZ[i2 + 1];
          const rx = state.pos[i3] - ox;
          const rz = state.pos[i3 + 2] - oz;
          const ang = swirlRate * dt;
          const ca = Math.cos(ang);
          const sa = Math.sin(ang);
          state.pos[i3] = ox + rx * ca - rz * sa;
          state.pos[i3 + 2] = oz + rx * sa + rz * ca;
        }
      } else {
        state.pos[i3] += state.vel[i3] * dt;
        state.pos[i3 + 1] += state.vel[i3 + 1] * dt;
        state.pos[i3 + 2] += state.vel[i3 + 2] * dt;
      }

      state.rot[i3] += state.angVel[i3] * dt;
      state.rot[i3 + 1] += state.angVel[i3 + 1] * dt;
      state.rot[i3 + 2] += state.angVel[i3 + 2] * dt;

      // Graceful late taper for petals; subtle chip shrinkage for debris
      const sFactor = isPetal
        ? t < 0.62
          ? Math.min(1.0, t * 7.0 + 0.55)
          : Math.max(0.01, (1.0 - t) / 0.38)
        : 1.0 - t * 0.25;

      scratchPos.set(state.pos[i3], state.pos[i3 + 1], state.pos[i3 + 2]);
      scratchEuler.set(state.rot[i3], state.rot[i3 + 1], state.rot[i3 + 2]);
      scratchQuat.setFromEuler(scratchEuler);
      scratchScale.set(
        state.scaleBase[i3] * sFactor,
        state.scaleBase[i3 + 1] * sFactor,
        state.scaleBase[i3 + 2] * sFactor,
      );
      scratchMat4.compose(scratchPos, scratchQuat, scratchScale);
      state.mesh.setMatrixAt(i, scratchMat4);
    }
    if (dirty) state.mesh.instanceMatrix.needsUpdate = true;
  }

  function resetInstanced(state: InstancedState): void {
    state.maxLife.fill(0);
    scratchMat4.makeScale(0, 0, 0);
    for (let i = 0; i < state.max; i++) {
      state.mesh.setMatrixAt(i, scratchMat4);
    }
    state.mesh.instanceMatrix.needsUpdate = true;
  }

  // ---------------------------------------------------------------------------
  // Public Burst Emitters
  // ---------------------------------------------------------------------------

  function emitRingBurst(pos: THREE.Vector3, colorHex = '#e2be6e'): void {
    scratchColor.set(colorHex);
    // Keep ring tint rich and strictly bloom-safe
    const cr = Math.min(0.94, Math.max(0.0, scratchColor.r));
    const cg = Math.min(0.9, Math.max(0.0, scratchColor.g));
    const cb = Math.min(0.76, Math.max(0.0, scratchColor.b));

    // ONE crisp razor-thin antique-gold/ivory shockwave ring expanding from outer rim
    // Leaves the entire center aperture 100% razor-sharp around the glider!
    scratchQuat.identity();
    spawnRing(
      pos,
      scratchQuat,
      colorHex,
      10.6 / RING_CREST_FACTOR,
      19.6 / RING_CREST_FACTOR,
      0.44,
      DEFAULT_RING_THICKNESS,
      0.64,
    );

    // Tight radial ember & crisp ivory-gold spark burst along the rim (NO blurry center blob!)
    const sparkCount = 32;
    for (let i = 0; i < sparkCount; i++) {
      const a = (i / sparkCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.1;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const startR = 11.2 + (Math.random() - 0.5) * 0.7;
      const spd = 13.5 + Math.random() * 11.5;
      const isIvory = i % 3 === 0;
      const isEmber = i % 5 === 0;
      spawnBillboard(
        glowPool,
        pos.x + ca * startR,
        pos.y + sa * startR,
        pos.z + (Math.random() - 0.5) * 0.4,
        ca * spd,
        sa * spd,
        (Math.random() - 0.5) * 3.8 - 2.4,
        isIvory ? 0.95 : isEmber ? 0.94 : cr,
        isIvory ? 0.91 : isEmber ? 0.62 : cg,
        isIvory ? 0.78 : isEmber ? 0.28 : cb,
        isIvory ? 0.28 + Math.random() * 0.16 : 0.34 + Math.random() * 0.2,
        0.03,
        0.26 + Math.random() * 0.18,
        2.9,
        1.2,
        isIvory ? 0.6 : 0.52,
      );
    }

    // Tight fluttering painted silk petals ejected cleanly from the brass rim
    scratchColorB.copy(scratchColor).lerp(warmIvoryColor, 0.55);
    const petalCount = 14;
    for (let i = 0; i < petalCount; i++) {
      const a = (i / petalCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.18;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const startR = 11.0 + Math.random() * 1.1;
      const spd = 7.2 + Math.random() * 6.5;
      const col = i % 3 === 0 ? scratchColor : i % 3 === 1 ? scratchColorB : silkCoralColor;
      spawnPetal(
        pos.x + ca * startR,
        pos.y + sa * startR,
        pos.z + (Math.random() - 0.5) * 0.6,
        ca * spd,
        sa * spd + 1.0,
        (Math.random() - 0.5) * 4.5,
        col,
        0.82 + Math.random() * 0.38,
        0.95 + Math.random() * 0.4,
        0.88 + Math.random() * 0.45,
        1.9,
        1.6,
        2.8,
      );
    }
  }

  function emitShardPickup(pos: THREE.Vector3): void {
    // Crisp razor-thin champagne-gold glint ring (r: 0.7 -> 2.4, 0.30s fade)
    scratchQuat.identity();
    spawnRing(pos, scratchQuat, '#e8c46f', 0.7, 2.4, 0.3, 0.026, 0.44);

    // 8 delicate jewel-like bokeh chime motes
    for (let i = 0; i < 8; i++) {
      const phi = (i / 8) * Math.PI * 2 + (Math.random() - 0.5) * 0.4;
      const cosT = (Math.random() - 0.5) * 1.2;
      const sinT = Math.sqrt(Math.max(0.0, 1.0 - cosT * cosT));
      const spd = 3.2 + Math.random() * 4.2;
      const hot = i % 3 === 0;
      spawnBillboard(
        glowPool,
        pos.x,
        pos.y,
        pos.z,
        sinT * Math.cos(phi) * spd,
        sinT * Math.sin(phi) * spd,
        cosT * spd,
        0.95,
        hot ? 0.88 : 0.76,
        hot ? 0.56 : 0.32,
        0.24 + Math.random() * 0.14,
        0.03,
        0.28 + Math.random() * 0.16,
        3.2,
        0.65,
        hot ? 0.5 : 0.42,
      );
    }

    // 5 tiny fluttering golden silk glints
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 + Math.random() * 0.35;
      const spd = 3.6 + Math.random() * 2.8;
      spawnPetal(
        pos.x,
        pos.y,
        pos.z,
        Math.cos(a) * spd,
        Math.sin(a) * spd + 0.7,
        (Math.random() - 0.5) * 3.0,
        i % 2 === 0 ? goldLeafColor : warmIvoryColor,
        0.38,
        0.5,
        0.42 + Math.random() * 0.18,
        2.8,
        0.85,
        1.8,
      );
    }
  }

  function emitGrazeSparks(pos: THREE.Vector3, dir: THREE.Vector3): void {
    // engine.ts passes forward flight velocity -> trail friction sparks cleanly along -dir
    scratchDir.copy(dir);
    if (scratchDir.lengthSq() < 0.001) {
      scratchDir.set(0, 0, -1);
    } else {
      scratchDir.normalize();
    }
    scratchDir.negate();

    // Orthonormal basis for tight trailing spray cone
    const ref = Math.abs(scratchDir.y) < 0.9 ? yAxis : xAxis;
    scratchOrthoA.crossVectors(scratchDir, ref);
    if (scratchOrthoA.lengthSq() < 1e-6) scratchOrthoA.set(1, 0, 0);
    else scratchOrthoA.normalize();
    scratchOrthoB.crossVectors(scratchDir, scratchOrthoA);
    if (scratchOrthoB.lengthSq() < 1e-6) scratchOrthoB.set(0, 1, 0);
    else scratchOrthoB.normalize();

    for (let i = 0; i < 22; i++) {
      const spreadA = (Math.random() - 0.5) * 0.34;
      const spreadB = (Math.random() - 0.5) * 0.34;
      const spd = 19 + Math.random() * 19;
      const vx = (scratchDir.x + scratchOrthoA.x * spreadA + scratchOrthoB.x * spreadB) * spd;
      const vy = (scratchDir.y + scratchOrthoA.y * spreadA + scratchOrthoB.y * spreadB) * spd;
      const vz = (scratchDir.z + scratchOrthoA.z * spreadA + scratchOrthoB.z * spreadB) * spd;
      const brightGold = Math.random() < 0.42;
      spawnBillboard(
        glowPool,
        pos.x,
        pos.y,
        pos.z,
        vx,
        vy,
        vz,
        0.95,
        brightGold ? 0.88 : 0.72,
        brightGold ? 0.62 : 0.3,
        0.26 + Math.random() * 0.24,
        0.04,
        0.24 + Math.random() * 0.2,
        2.1,
        5.8,
        brightGold ? 0.6 : 0.52,
      );
    }

    // Sleek trailing warm air-friction wisps
    for (let i = 0; i < 5; i++) {
      const spd = 8 + Math.random() * 8;
      spawnBillboard(
        puffPool,
        pos.x + (Math.random() - 0.5) * 0.4,
        pos.y + (Math.random() - 0.5) * 0.3,
        pos.z + (Math.random() - 0.5) * 0.4,
        scratchDir.x * spd + (Math.random() - 0.5) * 2.2,
        scratchDir.y * spd + (Math.random() - 0.5) * 2.2,
        scratchDir.z * spd + (Math.random() - 0.5) * 2.2,
        0.92,
        0.88,
        0.79,
        0.55,
        1.75,
        0.34 + Math.random() * 0.16,
        2.1,
        -0.5,
        0.28,
      );
    }
  }

  function emitRollShockwave(pos: THREE.Vector3, forward: THREE.Vector3): void {
    scratchDir.copy(forward);
    if (scratchDir.lengthSq() < 0.001) {
      scratchDir.set(0, 0, -1);
    } else {
      scratchDir.normalize();
    }
    scratchQuat.setFromUnitVectors(zAxis, scratchDir);

    // Position sleek tapered vortex ring cleanly behind the wings
    scratchPos.copy(pos).addScaledVector(scratchDir, -1.6);

    const cone = cones[coneCursor];
    coneCursor = (coneCursor + 1) % CONE_MAX;
    cone.mesh.position.copy(scratchPos);
    cone.mesh.quaternion.copy(scratchQuat);
    cone.mesh.scale.set(0.95, 0.95, 0.85);
    cone.mesh.visible = true;
    cone.aftDir.copy(scratchDir).negate();
    cone.maxOpacity = 0.36;
    cone.mat.uniforms.uColor.value.set('#f4e8cd');
    cone.mat.uniforms.uOpacity.value = cone.maxOpacity;
    cone.mat.uniforms.uScroll.value = Math.random() * Math.PI * 2;
    cone.life = 0;
    cone.maxLife = 0.38;

    // Crisp razor-thin ivory-gold wind ripple ring trailing behind wings
    spawnRing(scratchPos, scratchQuat, '#f0e2c2', 2.6, 8.8, 0.38, 0.022, 0.36);

    // Fine trailing vortex motes on the outer wingtip wake radius
    const ref = Math.abs(scratchDir.y) < 0.9 ? yAxis : xAxis;
    scratchOrthoA.crossVectors(scratchDir, ref);
    if (scratchOrthoA.lengthSq() < 1e-6) scratchOrthoA.set(1, 0, 0);
    else scratchOrthoA.normalize();
    scratchOrthoB.crossVectors(scratchDir, scratchOrthoA);
    if (scratchOrthoB.lengthSq() < 1e-6) scratchOrthoB.set(0, 1, 0);
    else scratchOrthoB.normalize();

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rx = scratchOrthoA.x * ca + scratchOrthoB.x * sa;
      const ry = scratchOrthoA.y * ca + scratchOrthoB.y * sa;
      const rz = scratchOrthoA.z * ca + scratchOrthoB.z * sa;
      spawnBillboard(
        glowPool,
        scratchPos.x + rx * 3.1,
        scratchPos.y + ry * 3.1,
        scratchPos.z + rz * 3.1,
        rx * 5.2 - scratchDir.x * 7.5,
        ry * 5.2 - scratchDir.y * 7.5,
        rz * 5.2 - scratchDir.z * 7.5,
        0.92,
        0.88,
        0.74,
        0.3 + Math.random() * 0.14,
        0.05,
        0.34,
        2.6,
        0.0,
        0.4,
      );
    }
  }

  function emitThermalBurst(pos: THREE.Vector3): void {
    // Single crisp rising emerald-gold updraft shockwave ring
    scratchQuat.setFromAxisAngle(xAxis, -Math.PI / 2);
    spawnRing(pos, scratchQuat, '#88d6c4', 3.4, 11.4, 0.68, 0.024, 0.44, 11.5);

    // Rising swirling emerald-gold silk leaf petals
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
      const r = 2.0 + Math.random() * 3.8;
      const col = i % 3 === 0 ? emeraldLeafColor : i % 3 === 1 ? sageLeafColor : goldLeafColor;
      spawnPetal(
        pos.x + Math.cos(a) * r,
        pos.y - 1.8 + Math.random() * 2.4,
        pos.z + Math.sin(a) * r,
        Math.cos(a) * 1.4,
        8.5 + Math.random() * 6.5,
        Math.sin(a) * 1.4,
        col,
        0.85 + Math.random() * 0.35,
        1.1 + Math.random() * 0.4,
        1.15 + Math.random() * 0.5,
        0.85,
        -2.8,
        2.8,
        (i % 2 === 0 ? 1 : -1) * (2.4 + Math.random() * 1.4),
        pos.x,
        pos.z,
      );
    }

    // Soft rising mist puffs
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.2 + Math.random() * 3.6;
      spawnBillboard(
        puffPool,
        pos.x + Math.cos(a) * r,
        pos.y - 1.2,
        pos.z + Math.sin(a) * r,
        Math.cos(a) * 1.6,
        6.0 + Math.random() * 4.2,
        Math.sin(a) * 1.6,
        0.88,
        0.94,
        0.91,
        1.5,
        3.9,
        0.86 + Math.random() * 0.34,
        0.95,
        -1.3,
        0.28,
      );
    }

    // Delicate rising emerald-gold shimmer motes
    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.6 + Math.random() * 4.2;
      const warm = i % 2 === 0;
      spawnBillboard(
        glowPool,
        pos.x + Math.cos(a) * r,
        pos.y - 1.5 + Math.random() * 2.5,
        pos.z + Math.sin(a) * r,
        Math.cos(a) * 1.9,
        10.0 + Math.random() * 7.5,
        Math.sin(a) * 1.9,
        warm ? 0.92 : 0.56,
        warm ? 0.86 : 0.88,
        warm ? 0.56 : 0.8,
        0.3 + Math.random() * 0.2,
        0.06,
        0.66 + Math.random() * 0.36,
        1.1,
        -2.2,
        0.42,
      );
    }
  }

  function emitCrashExplosion(pos: THREE.Vector3, hullHex: string): void {
    // Crisp razor-thin golden-amber blast ripple (bloom-safe NormalBlending)
    scratchQuat.identity();
    spawnRing(pos, scratchQuat, '#e0a94c', 3.0, 20.0, 0.68, 0.032, 0.58);

    // Rich ember & spark flash (capped linear RGB & alpha to avoid white-out)
    for (let i = 0; i < 42; i++) {
      const phi = Math.random() * Math.PI * 2;
      const cosT = Math.random() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0.0, 1.0 - cosT * cosT));
      const spd = 8 + Math.random() * 26;
      const hot = i < 12;
      spawnBillboard(
        glowPool,
        pos.x,
        pos.y,
        pos.z,
        sinT * Math.cos(phi) * spd,
        sinT * Math.sin(phi) * spd + 3,
        cosT * spd,
        0.95,
        hot ? 0.84 : 0.54 + Math.random() * 0.2,
        hot ? 0.54 : 0.18,
        0.75 + Math.random() * 0.65,
        0.1,
        0.62 + Math.random() * 0.52,
        1.5,
        6.8,
        hot ? 0.6 : 0.52,
      );
    }

    // Sunlit billowy dust & smoke clouds
    for (let i = 0; i < 34; i++) {
      const phi = Math.random() * Math.PI * 2;
      const cosT = Math.random() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0.0, 1.0 - cosT * cosT));
      const spd = 3 + Math.random() * 14;
      const light = Math.random() < 0.5;
      spawnBillboard(
        puffPool,
        pos.x + (Math.random() - 0.5) * 1.6,
        pos.y + (Math.random() - 0.5) * 1.6,
        pos.z + (Math.random() - 0.5) * 1.6,
        sinT * Math.cos(phi) * spd,
        sinT * Math.sin(phi) * spd + 2.5,
        cosT * spd,
        light ? 0.9 : 0.64,
        light ? 0.82 : 0.55,
        light ? 0.7 : 0.46,
        2.2 + Math.random() * 1.6,
        6.8 + Math.random() * 3.4,
        1.25 + Math.random() * 0.95,
        1.15,
        -1.6,
        light ? 0.55 : 0.62,
      );
    }

    // Spinning hull enamel shards, wood planks, and brass scraps
    scratchColor.set(hullHex);
    for (let i = 0; i < 38; i++) {
      const phi = Math.random() * Math.PI * 2;
      const cosT = Math.random() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0.0, 1.0 - cosT * cosT));
      const spd = 9 + Math.random() * 22;
      const kind = i % 3;
      const col = kind === 0 ? scratchColor : kind === 1 ? woodColor : brassColor;
      const sx = kind === 1 ? 1.15 + Math.random() * 0.8 : 0.55 + Math.random() * 0.55;
      const sy = kind === 2 ? 0.45 : 0.65;
      const sz = kind === 0 ? 0.75 + Math.random() * 0.5 : 0.45;
      spawnDebris(
        pos.x,
        pos.y,
        pos.z,
        sinT * Math.cos(phi) * spd,
        sinT * Math.sin(phi) * spd + 7.5,
        cosT * spd,
        col,
        sx,
        sy,
        sz,
        2.0 + Math.random() * 1.2,
      );
    }
  }

  // ---------------------------------------------------------------------------
  // Reset & Per-Frame Update
  // ---------------------------------------------------------------------------

  function reset(): void {
    resetBillboardPool(glowPool);
    resetBillboardPool(puffPool);
    resetInstanced(petals);
    resetInstanced(debris);
    for (let i = 0; i < RING_MAX; i++) {
      rings[i].maxLife = 0;
      rings[i].mesh.visible = false;
    }
    for (let i = 0; i < CONE_MAX; i++) {
      cones[i].maxLife = 0;
      cones[i].mesh.visible = false;
    }
    hasPrevPos = false;
    streakAxis.set(0, 0, -1);
    smoothStreakOpacity = 0;
    smoothRadialIntensity = 0;
    radialSpeedMat.uniforms.uIntensity.value = 0;
    radialSpeedMesh.visible = false;
  }

  let smoothStreakOpacity = 0;
  let smoothRadialIntensity = 0;
  let cinemaMode = false;

  function setCinemaMode(active: boolean): void {
    cinemaMode = Boolean(active);
    if (cinemaMode) {
      smoothRadialIntensity = 0;
      radialSpeedMat.uniforms.uIntensity.value = 0;
      radialSpeedMesh.visible = false;
      const softened = Math.min(0.14, smoothStreakOpacity * 0.3);
      streakMat.uniforms.uOpacity.value = softened;
      streakMesh.visible = softened > 0.012;
    }
  }

  function update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    speedRatio: number,
    boosting: boolean,
    inThermal: boolean,
  ): void {
    const safeDt = Math.max(0, Math.min(dt, 0.05));
    const safeSpeedRatio = Number.isFinite(speedRatio) ? Math.max(0, speedRatio) : 0;

    updateBillboardPool(glowPool, safeDt);
    updateBillboardPool(puffPool, safeDt);
    updateInstanced(petals, safeDt, elapsed, true);
    updateInstanced(debris, safeDt, elapsed, false);

    // Update crisp rim ripple rings
    for (let i = 0; i < RING_MAX; i++) {
      const r = rings[i];
      if (r.maxLife <= 0) continue;
      r.life += safeDt;
      if (r.life >= r.maxLife) {
        r.maxLife = 0;
        r.mesh.visible = false;
        continue;
      }
      const t = Math.min(1, Math.max(0, r.life / r.maxLife));
      const eased = 1 - Math.pow(Math.max(0, 1 - t), 3);
      const s = r.startScale + (r.endScale - r.startScale) * eased;
      r.mesh.scale.set(s, s, 1);
      r.mesh.position.y += r.riseSpeed * safeDt;
      r.mat.uniforms.uOpacity.value = (1 - t) * (1 - t * 0.45) * r.maxOpacity;
    }

    // Update barrel roll tapered vortex rings (slipping cleanly aft behind wings)
    for (let i = 0; i < CONE_MAX; i++) {
      const c = cones[i];
      if (c.maxLife <= 0) continue;
      c.life += safeDt;
      if (c.life >= c.maxLife) {
        c.maxLife = 0;
        c.mesh.visible = false;
        continue;
      }
      const t = Math.min(1, Math.max(0, c.life / c.maxLife));
      const eased = 1 - Math.pow(Math.max(0, 1 - t), 2.4);
      const sXY = 0.95 + eased * 2.4;
      const sZ = 0.85 + eased * 1.15;
      c.mesh.scale.set(sXY, sXY, sZ);
      c.mesh.position.addScaledVector(c.aftDir, safeDt * 13.0);
      c.mesh.rotateZ(safeDt * 8.5);
      c.mat.uniforms.uScroll.value += safeDt * 6.5;
      c.mat.uniforms.uOpacity.value = (1 - t) * (1 - t * 0.35) * c.maxOpacity;
    }

    // Wrap subtle sunlit pollen motes seamlessly around playerPos
    const spanX = POLLEN_HALF_X * 2;
    const spanY = POLLEN_HALF_Y * 2;
    const spanZ = POLLEN_HALF_Z * 2;
    const upDrift = inThermal ? 13.0 : 0.72;

    for (let i = 0; i < POLLEN_COUNT; i++) {
      const i3 = i * 3;
      const ph = pollenPhase[i];
      let px = pollenPos[i3] + Math.sin(elapsed * 0.8 + ph) * 1.3 * safeDt;
      let py = pollenPos[i3 + 1] + (upDrift + Math.cos(elapsed * 0.65 + ph) * 0.7) * safeDt;
      let pz = pollenPos[i3 + 2] + 2.4 * safeDt;

      let dx = px - playerPos.x;
      if (dx > POLLEN_HALF_X) px -= spanX * Math.ceil((dx - POLLEN_HALF_X) / spanX);
      else if (dx < -POLLEN_HALF_X) px += spanX * Math.ceil((-dx - POLLEN_HALF_X) / spanX);

      let dy = py - playerPos.y;
      if (dy > POLLEN_HALF_Y) py -= spanY * Math.ceil((dy - POLLEN_HALF_Y) / spanY);
      else if (dy < -POLLEN_HALF_Y) py += spanY * Math.ceil((-dy - POLLEN_HALF_Y) / spanY);

      let dz = pz - playerPos.z;
      if (dz > POLLEN_HALF_Z) pz -= spanZ * Math.ceil((dz - POLLEN_HALF_Z) / spanZ);
      else if (dz < -POLLEN_HALF_Z) pz += spanZ * Math.ceil((-dz - POLLEN_HALF_Z) / spanZ);

      pollenPos[i3] = px;
      pollenPos[i3 + 1] = py;
      pollenPos[i3 + 2] = pz;

      const shimmer = 0.68 + 0.32 * Math.sin(elapsed * 2.2 + ph * 2.7);
      const thermalLift = inThermal ? 1.18 : 0.92 + safeSpeedRatio * 0.18;
      pollenAlpha[i] = Math.min(0.38, pollenBaseAlpha[i] * shimmer * thermalLift);
    }
    (pollenGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (pollenGeo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;

    // Smoothly track flight direction for axial-billboarded wind ribbons
    if (hasPrevPos && safeDt > 0.0001) {
      scratchDir.subVectors(playerPos, prevPlayerPos);
      const distSq = scratchDir.lengthSq();
      if (distSq > 0.01 && distSq < 900) {
        scratchDir.normalize();
        const blend = 1 - Math.exp(-safeDt * 10);
        streakAxis.lerp(scratchDir, blend);
        if (streakAxis.lengthSq() > 1e-6) {
          streakAxis.normalize();
        } else {
          streakAxis.set(0, 0, -1);
        }
      }
    }
    prevPlayerPos.copy(playerPos);
    hasPrevPos = true;

    // Update tapered curved air-stream ribbons (delicate translucent <= 0.14, 0.3x in Cinema Orbit)
    const targetStreakOpacity = boosting
      ? 0.135
      : safeSpeedRatio > 0.28
        ? 0.065 + Math.min(1.0, (safeSpeedRatio - 0.28) / 0.72) * 0.045
        : Math.max(0.0, (safeSpeedRatio / 0.28) * 0.065);
    smoothStreakOpacity = THREE.MathUtils.lerp(
      smoothStreakOpacity,
      targetStreakOpacity,
      1 - Math.exp(-safeDt * 7.5),
    );
    const effectiveStreakOpacity = smoothStreakOpacity * (cinemaMode ? 0.3 : 1.0);
    streakMat.uniforms.uOpacity.value = Math.min(0.14, effectiveStreakOpacity);
    streakMat.uniforms.uAxis.value.copy(streakAxis);
    streakMat.uniforms.uLenScale.value = 0.9 + safeSpeedRatio * 0.8 + (boosting ? 0.65 : 0.0);
    streakMat.uniforms.uWidthScale.value = boosting ? 1.0 : 0.85;
    streakMat.uniforms.uTime.value = elapsed;
    streakMesh.visible = effectiveStreakOpacity > 0.012;

    if (streakMesh.visible) {
      const flowSpeed = 72 + safeSpeedRatio * 100 + (boosting ? 88 : 0);
      for (let i = 0; i < STREAK_COUNT; i++) {
        const i3 = i * 3;
        streakOffsets[i3 + 2] += flowSpeed * safeDt;
        if (streakOffsets[i3 + 2] > STREAK_TRAIL_Z) {
          streakOffsets[i3 + 2] -= STREAK_SPAN_Z;
          randomizeStreakXY(i);
        }
        scratchMat4.makeTranslation(
          playerPos.x + streakOffsets[i3],
          playerPos.y + streakOffsets[i3 + 1],
          playerPos.z + streakOffsets[i3 + 2],
        );
        streakMesh.setMatrixAt(i, scratchMat4);
      }
      streakMesh.instanceMatrix.needsUpdate = true;
    }

    // Update subtle bloom-safe peripheral radial speed streaks during boost / high-speed Surge
    // Strictly hidden during Cinema 3/4 orbit mode
    if (cinemaMode) {
      smoothRadialIntensity = 0;
      radialSpeedMat.uniforms.uIntensity.value = 0;
      radialSpeedMesh.visible = false;
    } else {
      const surgeRamp = Math.max(0, Math.min(1, (safeSpeedRatio - 0.72) / 0.28));
      const targetRadialIntensity = boosting ? 1.0 : surgeRamp * 0.6;
      smoothRadialIntensity = THREE.MathUtils.lerp(
        smoothRadialIntensity,
        targetRadialIntensity,
        1 - Math.exp(-safeDt * 6.5),
      );
      radialSpeedMat.uniforms.uIntensity.value = smoothRadialIntensity;
      radialSpeedMat.uniforms.uTime.value = elapsed;
      radialSpeedMesh.visible = smoothRadialIntensity > 0.01;
    }
  }

  function dispose(): void {
    glowTex.dispose();
    puffTex.dispose();
    pollenTex.dispose();
    streakTex.dispose();

    glowPool.geo.dispose();
    glowPool.mat.dispose();
    puffPool.geo.dispose();
    puffPool.mat.dispose();

    petalGeo.dispose();
    petalMat.dispose();
    debrisGeo.dispose();
    debrisMat.dispose();

    ringGeo.dispose();
    for (const r of rings) r.mat.dispose();

    coneGeo.dispose();
    for (const c of cones) c.mat.dispose();

    pollenGeo.dispose();
    pollenMat.dispose();

    streakGeo.dispose();
    streakMat.dispose();

    radialSpeedGeo.dispose();
    radialSpeedMat.dispose();
  }

  return {
    group,
    emitRingBurst,
    emitShardPickup,
    emitGrazeSparks,
    emitRollShockwave,
    emitThermalBurst,
    emitCrashExplosion,
    setCinemaMode,
    reset,
    update,
    dispose,
  };
}
