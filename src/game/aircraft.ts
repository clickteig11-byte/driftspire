import * as THREE from 'three';
import { LIVERIES } from './types.ts';
import type { LiveryId } from './types.ts';

export interface AircraftRig {
  root: THREE.Group;           // Move/rotate this group in world space (nose faces -Z)
  trailGroup: THREE.Group;     // Add directly to scene root (world-space wingtip ribbons)
  setLivery: (id: LiveryId) => void;
  resetTrails: () => void;
  setVisible: (visible: boolean) => void;
  update: (
    dt: number,
    elapsed: number,
    steerX: number,
    steerY: number,
    speedRatio: number,
    boosting: boolean,
    rolling: boolean,
    grazePulse: number,
  ) => void;
  dispose: () => void;
}

const TRAIL_SEGMENTS = 56;
const WING_SPAN_HALF = 3.12;

// ---------------------------------------------------------------------------
// Geometry Builders
// ---------------------------------------------------------------------------

/**
 * Builds a sleek sculpted teardrop fuselage pointing toward -Z.
 * Length ~4.0m (z from -1.96 nose collar to +1.96 exhaust mouth).
 */
function buildFuselageGeometry(): THREE.BufferGeometry {
  const stations: ReadonlyArray<{
    z: number;
    rx: number;
    ryTop: number;
    ryBot: number;
    yOff: number;
    dorsalPinch: number;
  }> = [
    { z: -1.96, rx: 0.14, ryTop: 0.13, ryBot: 0.13, yOff: -0.02, dorsalPinch: 0.0 },
    { z: -1.78, rx: 0.29, ryTop: 0.26, ryBot: 0.24, yOff: -0.02, dorsalPinch: 0.04 },
    { z: -1.42, rx: 0.41, ryTop: 0.36, ryBot: 0.32, yOff: -0.01, dorsalPinch: 0.06 },
    { z: -1.02, rx: 0.47, ryTop: 0.40, ryBot: 0.36, yOff: 0.0, dorsalPinch: 0.08 },
    { z: -0.60, rx: 0.49, ryTop: 0.39, ryBot: 0.37, yOff: 0.0, dorsalPinch: 0.10 },
    { z: -0.18, rx: 0.46, ryTop: 0.39, ryBot: 0.34, yOff: 0.01, dorsalPinch: 0.14 },
    { z: 0.28, rx: 0.39, ryTop: 0.36, ryBot: 0.29, yOff: 0.03, dorsalPinch: 0.18 },
    { z: 0.78, rx: 0.30, ryTop: 0.30, ryBot: 0.23, yOff: 0.06, dorsalPinch: 0.22 },
    { z: 1.28, rx: 0.22, ryTop: 0.23, ryBot: 0.18, yOff: 0.09, dorsalPinch: 0.24 },
    { z: 1.70, rx: 0.17, ryTop: 0.17, ryBot: 0.15, yOff: 0.11, dorsalPinch: 0.12 },
    { z: 1.96, rx: 0.14, ryTop: 0.14, ryBot: 0.14, yOff: 0.12, dorsalPinch: 0.0 },
  ];

  const radialSegs = 28;
  const ringCount = stations.length;
  const positions = new Float32Array(ringCount * (radialSegs + 1) * 3);
  const uvs = new Float32Array(ringCount * (radialSegs + 1) * 2);
  const indices: number[] = [];

  for (let i = 0; i < ringCount; i++) {
    const s = stations[i];
    const v = i / (ringCount - 1);
    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const cx = Math.cos(theta);
      const sy = Math.sin(theta);

      let x = cx * s.rx;
      let y = s.yOff + sy * (sy >= 0 ? s.ryTop : s.ryBot);

      // Subtle dorsal spine ridge toward the tail (Ghibli racing silhouette)
      if (sy > 0.2 && s.dorsalPinch > 0) {
        const ridge = Math.pow(sy, 4);
        y += ridge * s.dorsalPinch * 0.28;
        x *= 1 - ridge * s.dorsalPinch * 0.22;
      }

      // Slightly flattened underside belly for crisp aerodynamic poise
      if (sy < -0.35) {
        y = s.yOff + (sy * 0.88 - 0.04) * s.ryBot;
      }

      const idx = i * (radialSegs + 1) + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = s.z;
      uvs[idx * 2] = u;
      uvs[idx * 2 + 1] = v;
    }
  }

  for (let i = 0; i < ringCount - 1; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * (radialSegs + 1) + j;
      const b = (i + 1) * (radialSegs + 1) + j;
      const c = (i + 1) * (radialSegs + 1) + (j + 1);
      const d = i * (radialSegs + 1) + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a normalized cambered NACA-style airfoil profile (t in 0..1 around perimeter).
 * Leading edge at z = -0.5, trailing edge at z = +0.5.
 */
function sampleAirfoil(t: number, thickness: number, camber: number): [number, number] {
  const angle = t * Math.PI * 2;
  const xNorm = 0.5 - 0.5 * Math.cos(angle); // 0 LE -> 1 TE -> 0 LE
  const upper = angle <= Math.PI;
  const halfT =
    5 *
    thickness *
    (0.2969 * Math.sqrt(Math.max(0, xNorm)) -
      0.126 * xNorm -
      0.3516 * xNorm * xNorm +
      0.2843 * xNorm * xNorm * xNorm -
      0.1015 * xNorm * xNorm * xNorm * xNorm);
  const yc = camber * 4 * xNorm * (1 - xNorm);
  const y = upper ? yc + halfT : yc - halfT * 0.72;
  return [xNorm - 0.5, y];
}

/**
 * Builds a swept, tapered, gull-dihedral airfoil wing for either side (+1 right, -1 left).
 */
function buildWingGeometry(side: 1 | -1): THREE.BufferGeometry {
  const spanSegs = 14;
  const profileSegs = 22;
  const positions = new Float32Array((spanSegs + 1) * (profileSegs + 1) * 3);
  const uvs = new Float32Array((spanSegs + 1) * (profileSegs + 1) * 2);
  const indices: number[] = [];

  for (let i = 0; i <= spanSegs; i++) {
    const s = i / spanSegs; // 0 = root, 1 = wingtip
    const xAbs = 0.24 + s * (WING_SPAN_HALF - 0.24);
    const x = xAbs * side;

    // Gentle swept racing chord
    const rootChord = 1.24;
    const tipChord = 0.44;
    const chord = THREE.MathUtils.lerp(rootChord, tipChord, Math.pow(s, 0.88));

    // Leading edge sweeps smoothly aft; slight graceful curve near tip
    const zLead = -0.66 + s * 0.64 + Math.pow(s, 2.4) * 0.14;
    const zCenter = zLead + chord * 0.5;

    // Subtle gull-wing dihedral: rises smoothly out from root, levels delicately at outer tip
    const yBase = 0.04 + Math.sin(s * Math.PI * 0.62) * 0.24 - Math.pow(s, 2.5) * 0.03;

    // Mild washout twist (nose down slightly at tips for sailplane elegance)
    const twist = -s * 0.04;
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);

    const thickness = THREE.MathUtils.lerp(0.16, 0.09, s);
    const camber = THREE.MathUtils.lerp(0.032, 0.015, s);

    for (let j = 0; j <= profileSegs; j++) {
      const t = j / profileSegs;
      const [localZ, localY] = sampleAirfoil(t, thickness, camber);
      const cz = localZ * chord;
      const cy = localY * chord;

      const rotZ = cz * cosT - cy * sinT;
      const rotY = cz * sinT + cy * cosT;

      const idx = i * (profileSegs + 1) + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = yBase + rotY;
      positions[idx * 3 + 2] = zCenter + rotZ;
      uvs[idx * 2] = s;
      uvs[idx * 2 + 1] = t;
    }
  }

  for (let i = 0; i < spanSegs; i++) {
    for (let j = 0; j < profileSegs; j++) {
      const a = i * (profileSegs + 1) + j;
      const b = (i + 1) * (profileSegs + 1) + j;
      const c = (i + 1) * (profileSegs + 1) + (j + 1);
      const d = i * (profileSegs + 1) + (j + 1);
      if (side === 1) {
        indices.push(a, d, b);
        indices.push(b, d, c);
      } else {
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek flush leading-edge stripe strip seated slightly proud of the airfoil.
 */
function buildWingStripeGeometry(
  side: 1 | -1,
  sStart: number,
  sEnd: number,
  bandType: 'leading' | 'chevron',
): THREE.BufferGeometry {
  const spanSegs = 8;
  const profileSegs = bandType === 'leading' ? 8 : 10;
  const positions = new Float32Array((spanSegs + 1) * (profileSegs + 1) * 3);
  const indices: number[] = [];

  for (let i = 0; i <= spanSegs; i++) {
    const s = THREE.MathUtils.lerp(sStart, sEnd, i / spanSegs);
    const x = (0.24 + s * (WING_SPAN_HALF - 0.24)) * side;
    const chord = THREE.MathUtils.lerp(1.24, 0.44, Math.pow(s, 0.88));
    const zLead = -0.66 + s * 0.64 + Math.pow(s, 2.4) * 0.14;
    const zCenter = zLead + chord * 0.5;
    const yBase = 0.04 + Math.sin(s * Math.PI * 0.62) * 0.24 - Math.pow(s, 2.5) * 0.03;
    const twist = -s * 0.04;
    const cosT = Math.cos(twist);
    const sinT = Math.sin(twist);
    const thickness = THREE.MathUtils.lerp(0.16, 0.09, s);
    const camber = THREE.MathUtils.lerp(0.032, 0.015, s);

    for (let j = 0; j <= profileSegs; j++) {
      const f = j / profileSegs;
      const t =
        bandType === 'leading'
          ? THREE.MathUtils.lerp(-0.14, 0.24, f) // wraps front leading edge
          : THREE.MathUtils.lerp(0.08, 0.44, f); // upper surface racing band
      const tWrapped = ((t % 1) + 1) % 1;
      const [localZ, localY] = sampleAirfoil(tWrapped, thickness, camber);
      const lift = 0.008;
      const cz = localZ * chord - (bandType === 'leading' ? lift * 0.5 : 0);
      const cy = localY * chord + (localY >= 0 ? lift : -lift);
      const rotZ = cz * cosT - cy * sinT;
      const rotY = cz * sinT + cy * cosT;

      const idx = i * (profileSegs + 1) + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = yBase + rotY;
      positions[idx * 3 + 2] = zCenter + rotZ;
    }
  }

  for (let i = 0; i < spanSegs; i++) {
    for (let j = 0; j < profileSegs; j++) {
      const a = i * (profileSegs + 1) + j;
      const b = (i + 1) * (profileSegs + 1) + j;
      const c = (i + 1) * (profileSegs + 1) + (j + 1);
      const d = i * (profileSegs + 1) + (j + 1);
      if (side === 1) {
        indices.push(a, d, b);
        indices.push(b, d, c);
      } else {
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved swept-up brass winglet mounted at a wingtip.
 */
function buildWingletGeometry(side: 1 | -1): THREE.BufferGeometry {
  const segs = 10;
  const profileSegs = 12;
  const positions = new Float32Array((segs + 1) * (profileSegs + 1) * 3);
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const x = side * (WING_SPAN_HALF - 0.04 + Math.sin(s * Math.PI * 0.5) * 0.22);
    const y = 0.25 + Math.pow(s, 1.15) * 0.52;
    const chord = THREE.MathUtils.lerp(0.42, 0.16, s);
    const zCenter = 0.34 + s * 0.28;
    const thickness = THREE.MathUtils.lerp(0.11, 0.08, s);

    for (let j = 0; j <= profileSegs; j++) {
      const t = j / profileSegs;
      const [localZ, localY] = sampleAirfoil(t, thickness, 0.01);
      const idx = i * (profileSegs + 1) + j;
      positions[idx * 3] = x + localY * chord * side;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = zCenter + localZ * chord;
    }
  }

  for (let i = 0; i < segs; i++) {
    for (let j = 0; j < profileSegs; j++) {
      const a = i * (profileSegs + 1) + j;
      const b = (i + 1) * (profileSegs + 1) + j;
      const c = (i + 1) * (profileSegs + 1) + (j + 1);
      const d = i * (profileSegs + 1) + (j + 1);
      if (side === 1) {
        indices.push(a, b, d);
        indices.push(b, c, d);
      } else {
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a swept airfoil vertical fin.
 */
function buildVerticalFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.0, 0.0);
  shape.lineTo(0.76, 0.0);
  shape.lineTo(1.06, 0.94);
  shape.lineTo(0.68, 1.00);
  shape.quadraticCurveTo(0.32, 0.56, 0.0, 0.0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.065,
    bevelEnabled: true,
    bevelThickness: 0.024,
    bevelSize: 0.018,
    bevelSegments: 3,
    curveSegments: 10,
  });
  // Shape lies in XY (+X aft, +Y up); rotate -90 deg around Y so +X -> +Z (aft)
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.0325, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds the horizontal T-tail stabilizer (symmetric swept airfoil extrude).
 */
function buildHorizontalTailGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Half shape mirrored cleanly in X (local X = span, local Y = aft Z)
  shape.moveTo(0.0, -0.26);
  shape.lineTo(1.06, 0.05);
  shape.lineTo(1.08, 0.25);
  shape.lineTo(0.0, 0.16);
  shape.lineTo(-1.08, 0.25);
  shape.lineTo(-1.06, 0.05);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.042,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.016,
    bevelSegments: 3,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0.021, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a dynamic tapered ribbon BufferGeometry for world-space wingtip contrails.
 */
function buildTrailRibbonGeometry(): THREE.BufferGeometry {
  const vertCount = TRAIL_SEGMENTS * 2;
  const positions = new Float32Array(vertCount * 3);
  const uvs = new Float32Array(vertCount * 2);
  const alphas = new Float32Array(vertCount);
  const indices: number[] = [];

  for (let i = 0; i < TRAIL_SEGMENTS; i++) {
    const v = i / (TRAIL_SEGMENTS - 1);
    uvs[i * 4] = 0;
    uvs[i * 4 + 1] = v;
    uvs[i * 4 + 2] = 1;
    uvs[i * 4 + 3] = v;
    alphas[i * 2] = 0;
    alphas[i * 2 + 1] = 0;
    if (i < TRAIL_SEGMENTS - 1) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c);
      indices.push(b, d, c);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alphas, 1));
  geo.setIndex(indices);
  return geo;
}

function createBeaconTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.32, 'rgba(255, 244, 210, 0.72)');
    g.addColorStop(1.0, 'rgba(255, 220, 140, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Custom Shaders (plume + wingtip trails)
// ---------------------------------------------------------------------------

function createPlumeMaterial(inner: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.45 },
      uColorHot: { value: new THREE.Color(inner ? '#ffffff' : '#ffe3a3') },
      uColorCool: { value: new THREE.Color(inner ? '#ffd57a' : '#ff7b29') },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uIntensity;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float tip = 1.0 - uv.y;
        float wobble = sin(uTime * 38.0 + pos.y * 12.0) * 0.018 * tip * uIntensity;
        pos.x += wobble;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(pos, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      uniform float uTime;
      uniform float uIntensity;
      uniform vec3 uColorHot;
      uniform vec3 uColorCool;
      void main() {
        // vUv.y = 1 at base nozzle, 0 at tail tip
        float base = vUv.y;
        float flicker = 0.88 + 0.12 * sin(uTime * 46.0 - base * 14.0)
                            + 0.07 * sin(uTime * 71.0 + base * 9.0);
        float shape = smoothstep(0.0, 0.72, base) * (1.0 - smoothstep(0.92, 1.0, base));
        float alpha = shape * uIntensity * flicker;
        vec3 col = mix(uColorCool, uColorHot, pow(base, 0.75));
        gl_FragColor = vec4(col * (1.0 + uIntensity * 0.55), clamp(alpha, 0.0, 1.0));
      }
    `,
  });
}

function createTrailMaterial(hexColor: string): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color(hexColor) },
      uBoostMix: { value: 0 },
      uOpacity: { value: 0.35 },
    },
    vertexShader: /* glsl */ `
      attribute float aAlpha;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        vUv = uv;
        vAlpha = aAlpha;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uBoostMix;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        float across = abs(vUv.x * 2.0 - 1.0);
        float edge = 1.0 - smoothstep(0.08, 1.0, across);
        float core = 1.0 - smoothstep(0.0, 0.48, across);
        float fadeTail = smoothstep(1.0, 0.05, vUv.y);
        float fadeHead = smoothstep(0.0, 0.035, vUv.y);
        vec3 goldWhite = vec3(1.0, 0.96, 0.84);
        vec3 col = mix(uColor, goldWhite, core * (0.45 + uBoostMix * 0.45));
        float alpha = edge * fadeTail * fadeHead * vAlpha * uOpacity;
        if (alpha < 0.004) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// Main Factory
// ---------------------------------------------------------------------------

interface TrailBuffer {
  centers: Float32Array;
  sides: Float32Array;
  widths: Float32Array;
  alphas: Float32Array;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
}

export function createAircraft(initialLivery: LiveryId): AircraftRig {
  const root = new THREE.Group();
  root.name = 'hero_albatross';

  const trailGroup = new THREE.Group();
  trailGroup.name = 'hero_wingtip_trails';

  const disposablesGeo: THREE.BufferGeometry[] = [];
  const disposablesMat: THREE.Material[] = [];
  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposablesGeo.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposablesMat.push(m);
    return m;
  };

  const livery = LIVERIES[initialLivery];

  // Shared materials (instant livery swaps)
  const hullMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(livery.hullHex),
      roughness: 0.28,
      metalness: 0.12,
      clearcoat: 0.65,
      clearcoatRoughness: 0.18,
    }),
  );

  const wingMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(livery.wingHex),
      roughness: 0.34,
      metalness: 0.08,
      clearcoat: 0.45,
      clearcoatRoughness: 0.24,
    }),
  );

  const stripeMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(livery.stripeHex),
      roughness: 0.25,
      metalness: 0.12,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
    }),
  );

  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(livery.trimHex),
      roughness: 0.24,
      metalness: 0.88,
    }),
  );

  const woodMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#6d3e24',
      roughness: 0.42,
      metalness: 0.08,
    }),
  );

  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#4c2c1d',
      roughness: 0.75,
      metalness: 0.05,
    }),
  );

  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#2a2724',
      roughness: 0.55,
      metalness: 0.7,
    }),
  );

  const glassMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#9ad0d8',
      roughness: 0.08,
      metalness: 0.15,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
    }),
  );

  const pilotScarfMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(livery.stripeHex),
      roughness: 0.65,
      metalness: 0.04,
    }),
  );

  const propBlurMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fff4d8',
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  const beaconTex = createBeaconTexture();

  // ---- Fuselage ----
  const fuselageMesh = new THREE.Mesh(trackGeo(buildFuselageGeometry()), hullMat);
  fuselageMesh.castShadow = true;
  fuselageMesh.receiveShadow = true;
  root.add(fuselageMesh);

  // Dorsal racing stripe along fuselage spine
  const spineStripeGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.05, 1.92));
  const spineStripe = new THREE.Mesh(spineStripeGeo, stripeMat);
  spineStripe.position.set(0, 0.31, 0.92);
  spineStripe.rotation.x = 0.058;
  root.add(spineStripe);

  // Rear tail brass collar ring
  const tailCollar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.185, 0.022, 10, 24)), trimMat);
  tailCollar.position.set(0, 0.105, 1.56);
  root.add(tailCollar);

  // Side fuselage racing cheatlines
  for (const side of [-1, 1] as const) {
    const sideBand = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.028, 0.08, 2.55)), stripeMat);
    sideBand.position.set(side * 0.41, 0.02, -0.32);
    sideBand.rotation.y = side * -0.09;
    sideBand.rotation.z = side * 0.06;
    root.add(sideBand);

    // Cheek cooling fairing (Porco Rosso brass engine accent)
    const cheek = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.065, 0.56, 6, 12)), trimMat);
    cheek.rotation.x = Math.PI / 2;
    cheek.position.set(side * 0.34, -0.08, -1.28);
    cheek.rotation.z = side * -0.14;
    cheek.castShadow = true;
    root.add(cheek);

    // Dark louver slots
    const vent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.045, 0.24)), darkMetalMat);
    vent.position.set(side * 0.37, -0.075, -1.04);
    root.add(vent);
  }

  // ---- Ventral aerodynamic keel & landing skid ----
  const bellySkid = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.09, 1.35)), trimMat);
  bellySkid.position.set(0, -0.36, -0.58);
  bellySkid.castShadow = true;
  root.add(bellySkid);

  // ---- Brushed-brass Nose Cowling & Spinning Propeller ----
  const cowlingGroup = new THREE.Group();
  cowlingGroup.position.set(0, -0.02, -1.94);

  const cowlingLip = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.165, 0.048, 12, 28)), trimMat);
  cowlingLip.position.set(0, 0, -0.02);
  cowlingLip.castShadow = true;
  cowlingGroup.add(cowlingLip);

  const radiator = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 18)), darkMetalMat);
  radiator.rotation.x = Math.PI / 2;
  radiator.position.set(0, 0, -0.01);
  cowlingGroup.add(radiator);

  // Brass spinner cone
  const spinnerPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.135, 0.0),
    new THREE.Vector2(0.125, 0.11),
    new THREE.Vector2(0.07, 0.22),
    new THREE.Vector2(0.001, 0.28),
  ];
  const spinner = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(spinnerPts, 20)), trimMat);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.set(0, 0, -0.04);
  spinner.castShadow = true;
  cowlingGroup.add(spinner);

  // Propeller hub
  const propGroup = new THREE.Group();
  propGroup.position.set(0, 0, -0.14);

  const bladeGeo = trackGeo(new THREE.BoxGeometry(0.12, 1.48, 0.026));
  const blade1 = new THREE.Mesh(bladeGeo, woodMat);
  blade1.rotation.y = 0.24;
  propGroup.add(blade1);

  // Brass blade tip caps
  for (const s of [-1, 1] as const) {
    const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.11, 0.16, 0.03)), trimMat);
    cap.position.set(0, s * 0.68, 0);
    blade1.add(cap);
  }
  cowlingGroup.add(propGroup);

  // Translucent motion-blur prop disc
  const blurDisc = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.12, 0.78, 32)), propBlurMat);
  blurDisc.position.set(0, 0, -0.145);
  cowlingGroup.add(blurDisc);

  root.add(cowlingGroup);

  // ---- Cockpit Tub, Pilot Silhouette & Tinted Brass-Framed Canopy ----
  const cockpitWell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.24, 0.22, 16)), darkMetalMat);
  cockpitWell.scale.set(0.95, 1, 2.05);
  cockpitWell.position.set(0, 0.30, -0.45);
  root.add(cockpitWell);

  // Pilot headrest & seat
  const seatBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.28, 0.30, 0.08)), leatherMat);
  seatBack.position.set(0, 0.42, -0.17);
  seatBack.rotation.x = -0.22;
  root.add(seatBack);

  // Aviator helmet & goggles silhouette
  const pilotHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.125, 14, 12)), leatherMat);
  pilotHead.position.set(0, 0.50, -0.42);
  root.add(pilotHead);

  const gogglesBand = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.115, 0.018, 6, 18)), trimMat);
  gogglesBand.rotation.x = Math.PI / 2;
  gogglesBand.position.set(0, 0.535, -0.44);
  root.add(gogglesBand);

  const scarfKnot = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.11, 0.036, 8, 16)), pilotScarfMat);
  scarfKnot.rotation.x = Math.PI / 2;
  scarfKnot.position.set(0, 0.39, -0.41);
  root.add(scarfKnot);

  // Glass teardrop canopy
  const canopyGeo = trackGeo(new THREE.SphereGeometry(0.32, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.54));
  const canopyMesh = new THREE.Mesh(canopyGeo, glassMat);
  canopyMesh.scale.set(0.98, 0.96, 2.15);
  canopyMesh.position.set(0, 0.29, -0.42);
  root.add(canopyMesh);

  // Curved brass canopy frame ribs
  const canopyBaseRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.32, 0.022, 8, 28)), trimMat);
  canopyBaseRing.rotation.x = Math.PI / 2;
  canopyBaseRing.scale.set(0.98, 2.14, 1);
  canopyBaseRing.position.set(0, 0.31, -0.42);
  root.add(canopyBaseRing);

  const archPositions = [-0.66, -0.34];
  for (const az of archPositions) {
    const tNorm = (az + 0.42) / 0.68;
    const scaleFactor = Math.sqrt(Math.max(0.35, 1 - tNorm * tNorm));
    const arch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.305 * scaleFactor, 0.017, 6, 18, Math.PI)),
      trimMat,
    );
    arch.position.set(0, 0.30, az);
    arch.scale.set(1.0, 0.96 / Math.max(0.6, scaleFactor), 1.0);
    root.add(arch);
  }

  // ---- Main Wings, Stripes, Winglets, Navigation Beacons & Articulated Ailerons ----
  const aileronLeftPivot = new THREE.Group();
  const aileronRightPivot = new THREE.Group();
  const leftTipAnchor = new THREE.Object3D();
  const rightTipAnchor = new THREE.Object3D();
  const beaconSprites: THREE.Sprite[] = [];

  for (const side of [-1, 1] as const) {
    const wing = new THREE.Mesh(trackGeo(buildWingGeometry(side)), wingMat);
    wing.castShadow = true;
    wing.receiveShadow = true;
    root.add(wing);

    // Leading-edge racing stripe
    const leStripe = new THREE.Mesh(trackGeo(buildWingStripeGeometry(side, 0.04, 0.96, 'leading')), stripeMat);
    root.add(leStripe);

    // Upper surface bold racing band
    const band = new THREE.Mesh(trackGeo(buildWingStripeGeometry(side, 0.56, 0.74, 'chevron')), stripeMat);
    root.add(band);

    // Thin brass pinstripe beside the wing band
    const pin = new THREE.Mesh(trackGeo(buildWingStripeGeometry(side, 0.755, 0.79, 'chevron')), trimMat);
    root.add(pin);

    // Root aerodynamic brass fillet collar
    const fillet = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.08, 0.72, 6, 10)), trimMat);
    fillet.rotation.x = Math.PI / 2;
    fillet.position.set(side * 0.43, 0.04, -0.05);
    root.add(fillet);

    // Curved brass wingtip winglet
    const winglet = new THREE.Mesh(trackGeo(buildWingletGeometry(side)), trimMat);
    winglet.castShadow = true;
    root.add(winglet);

    // Underwing subtle brass actuator fairings
    for (const fx of [1.42, 2.24]) {
      const f = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.055, 0.24)), trimMat);
      f.position.set(side * fx, 0.09 + fx * 0.04, 0.24 + fx * 0.14);
      root.add(f);
    }

    // Navigation beacon light (authentic aviation: port/left = crimson, starboard/right = emerald)
    const tipColor = side === -1 ? '#ff5d47' : '#3ee6a4';
    const bulbMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: tipColor,
      }),
    );
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.042, 10, 8)), bulbMat);
    bulb.position.set(side * (WING_SPAN_HALF + 0.19), 0.77, 0.62);
    root.add(bulb);

    const spriteMat = trackMat(
      new THREE.SpriteMaterial({
        map: beaconTex,
        color: tipColor,
        transparent: true,
        opacity: 0.56,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(0.28, 0.28, 1);
    sprite.position.copy(bulb.position);
    root.add(sprite);
    beaconSprites.push(sprite);

    // Attach world trail anchor cleanly to the winglet trailing peak
    const anchor = side === -1 ? leftTipAnchor : rightTipAnchor;
    anchor.position.set(side * (WING_SPAN_HALF + 0.18), 0.76, 0.66);
    root.add(anchor);

    // Articulated Aileron hinged along outer trailing edge
    const pivot = side === -1 ? aileronLeftPivot : aileronRightPivot;
    pivot.position.set(side * 2.12, 0.22, 0.44);
    pivot.rotation.y = side * -0.17; // align with swept trailing edge
    pivot.rotation.z = side * 0.05; // align with gull dihedral

    const aileronMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.38, 0.036, 0.18)), stripeMat);
    aileronMesh.position.set(0, 0, 0.09); // hinge at front edge (local z = 0)
    aileronMesh.castShadow = true;
    pivot.add(aileronMesh);

    const aileronTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.39, 0.018, 0.032)), trimMat);
    aileronTrim.position.set(0, 0, 0.175);
    pivot.add(aileronTrim);

    root.add(pivot);
  }

  // ---- T-Tail Assembly (Vertical Fin, Rudder, Horizontal Stabilizer, Elevator) ----
  const vFin = new THREE.Mesh(trackGeo(buildVerticalFinGeometry()), hullMat);
  vFin.position.set(0, 0.19, 1.05);
  vFin.castShadow = true;
  vFin.receiveShadow = true;
  root.add(vFin);

  // Brass leading-edge spine on vertical fin
  const vFinAccent = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.095, 1.04, 0.09)), stripeMat);
  vFinAccent.position.set(0, 0.69, 1.41);
  vFinAccent.rotation.x = 0.59;
  root.add(vFinAccent);

  // Articulated Rudder
  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, 0.65, 1.94);
  const rudderGeo = trackGeo(new THREE.BoxGeometry(0.048, 0.84, 0.24));
  const rudderMesh = new THREE.Mesh(rudderGeo, stripeMat);
  rudderMesh.position.set(0, 0.02, 0.11); // hinge at leading edge
  rudderMesh.castShadow = true;
  rudderPivot.add(rudderMesh);

  const rudderTab = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.056, 0.18, 0.06)), trimMat);
  rudderTab.position.set(0, 0.02, 0.22);
  rudderPivot.add(rudderTab);
  root.add(rudderPivot);

  // Horizontal T-tail Stabilizer
  const hTail = new THREE.Mesh(trackGeo(buildHorizontalTailGeometry()), wingMat);
  hTail.position.set(0, 1.19, 1.84);
  hTail.castShadow = true;
  hTail.receiveShadow = true;
  root.add(hTail);

  // Brass T-tail junction bullet fairing & tip caps
  const tBullet = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.062, 0.56, 6, 12)), trimMat);
  tBullet.rotation.x = Math.PI / 2;
  tBullet.position.set(0, 1.19, 1.82);
  tBullet.castShadow = true;
  root.add(tBullet);

  for (const s of [-1, 1] as const) {
    const cap = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.07, 0.056, 0.23)), trimMat);
    cap.position.set(s * 1.07, 1.19, 1.99);
    root.add(cap);
  }

  // Articulated Elevator
  const elevatorPivot = new THREE.Group();
  elevatorPivot.position.set(0, 1.19, 2.02);
  const elevatorMesh = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.94, 0.036, 0.17)), stripeMat);
  elevatorMesh.position.set(0, 0, 0.085); // hinge at leading edge
  elevatorMesh.castShadow = true;
  elevatorPivot.add(elevatorMesh);

  const elevatorTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.95, 0.018, 0.03)), trimMat);
  elevatorTrim.position.set(0, 0, 0.165);
  elevatorPivot.add(elevatorTrim);
  root.add(elevatorPivot);

  // ---- Rear Brass Venturi Exhaust Cone & Dynamic Boost Flame Plume ----
  const exhaustGroup = new THREE.Group();
  exhaustGroup.position.set(0, 0.115, 1.96);

  const nozzlePts = [
    new THREE.Vector2(0.145, 0.0),
    new THREE.Vector2(0.175, 0.09),
    new THREE.Vector2(0.155, 0.19),
    new THREE.Vector2(0.125, 0.19),
    new THREE.Vector2(0.115, 0.02),
  ];
  const nozzle = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(nozzlePts, 20)), trimMat);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.castShadow = true;
  exhaustGroup.add(nozzle);

  const throat = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.115, 18)), darkMetalMat);
  throat.position.set(0, 0, 0.06);
  exhaustGroup.add(throat);

  // Dynamic flame cones (open tapered cylinders oriented along +Z)
  const outerPlumeGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.012, 1.0, 16, 1, true));
  outerPlumeGeo.rotateX(Math.PI / 2);
  outerPlumeGeo.translate(0, 0, 0.5); // base at z=0, tip at z=+1
  const outerPlumeMat = trackMat(createPlumeMaterial(false));
  const outerPlume = new THREE.Mesh(outerPlumeGeo, outerPlumeMat);
  outerPlume.position.set(0, 0, 0.14);
  exhaustGroup.add(outerPlume);

  const innerPlumeGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.008, 0.72, 12, 1, true));
  innerPlumeGeo.rotateX(Math.PI / 2);
  innerPlumeGeo.translate(0, 0, 0.36);
  const innerPlumeMat = trackMat(createPlumeMaterial(true));
  const innerPlume = new THREE.Mesh(innerPlumeGeo, innerPlumeMat);
  innerPlume.position.set(0, 0, 0.14);
  exhaustGroup.add(innerPlume);

  // Soft warm exhaust halo sprite
  const exhaustHaloMat = trackMat(
    new THREE.SpriteMaterial({
      map: beaconTex,
      color: '#ffbc5e',
      transparent: true,
      opacity: 0.4,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const exhaustHalo = new THREE.Sprite(exhaustHaloMat);
  exhaustHalo.position.set(0, 0, 0.22);
  exhaustHalo.scale.set(0.75, 0.75, 1);
  exhaustGroup.add(exhaustHalo);

  root.add(exhaustGroup);

  // ---- Dual World-Space Wingtip Ribbon Trails ----
  function makeTrailBuffer(): TrailBuffer {
    const geometry = trackGeo(buildTrailRibbonGeometry());
    const material = trackMat(createTrailMaterial(livery.trailHex));
    const mesh = new THREE.Mesh(geometry, material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    trailGroup.add(mesh);
    return {
      centers: new Float32Array(TRAIL_SEGMENTS * 3),
      sides: new Float32Array(TRAIL_SEGMENTS * 3),
      widths: new Float32Array(TRAIL_SEGMENTS),
      alphas: new Float32Array(TRAIL_SEGMENTS),
      mesh,
      geometry,
      material,
    };
  }

  const leftTrail = makeTrailBuffer();
  const rightTrail = makeTrailBuffer();

  // Pre-allocated scratch math objects (ZERO per-frame allocations)
  const scratchLeftPos = new THREE.Vector3();
  const scratchRightPos = new THREE.Vector3();
  const scratchWingDir = new THREE.Vector3();
  const scratchQuat = new THREE.Quaternion();

  let trailInitialized = false;
  let smoothSteerX = 0;
  let smoothSteerY = 0;
  let smoothBoostMix = 0;
  let propAngle = 0;
  let emitAccum = 0;
  let currentTrailWidth = 0.085;
  let currentTrailOpacity = 0.30;

  function writeTrailGeometry(tb: TrailBuffer): void {
    const posAttr = tb.geometry.getAttribute('position') as THREE.BufferAttribute;
    const alphaAttr = tb.geometry.getAttribute('aAlpha') as THREE.BufferAttribute;
    const posArr = posAttr.array as Float32Array;
    const alphaArr = alphaAttr.array as Float32Array;

    for (let i = 0; i < TRAIL_SEGMENTS; i++) {
      const cx = tb.centers[i * 3];
      const cy = tb.centers[i * 3 + 1];
      const cz = tb.centers[i * 3 + 2];
      const sx = tb.sides[i * 3];
      const sy = tb.sides[i * 3 + 1];
      const sz = tb.sides[i * 3 + 2];
      // Ribbon subtly fans out slightly along its wake before fading
      const taper = THREE.MathUtils.lerp(1.0, 1.38, i / (TRAIL_SEGMENTS - 1));
      const w = tb.widths[i] * taper;
      const baseV = i * 6;

      posArr[baseV] = cx - sx * w;
      posArr[baseV + 1] = cy - sy * w;
      posArr[baseV + 2] = cz - sz * w;

      posArr[baseV + 3] = cx + sx * w;
      posArr[baseV + 4] = cy + sy * w;
      posArr[baseV + 5] = cz + sz * w;

      const a = tb.alphas[i];
      alphaArr[i * 2] = a;
      alphaArr[i * 2 + 1] = a;
    }

    posAttr.needsUpdate = true;
    alphaAttr.needsUpdate = true;
  }

  function shiftAndStamp(
    tb: TrailBuffer,
    pos: THREE.Vector3,
    sideVec: THREE.Vector3,
    width: number,
    alpha: number,
  ): void {
    for (let i = TRAIL_SEGMENTS - 1; i > 0; i--) {
      tb.centers[i * 3] = tb.centers[(i - 1) * 3];
      tb.centers[i * 3 + 1] = tb.centers[(i - 1) * 3 + 1];
      tb.centers[i * 3 + 2] = tb.centers[(i - 1) * 3 + 2];
      tb.sides[i * 3] = tb.sides[(i - 1) * 3];
      tb.sides[i * 3 + 1] = tb.sides[(i - 1) * 3 + 1];
      tb.sides[i * 3 + 2] = tb.sides[(i - 1) * 3 + 2];
      tb.widths[i] = tb.widths[i - 1];
      tb.alphas[i] = tb.alphas[i - 1];
    }
    tb.centers[0] = pos.x;
    tb.centers[1] = pos.y;
    tb.centers[2] = pos.z;
    tb.sides[0] = sideVec.x;
    tb.sides[1] = sideVec.y;
    tb.sides[2] = sideVec.z;
    tb.widths[0] = width;
    tb.alphas[0] = alpha;
  }

  function resetTrails(): void {
    root.updateMatrixWorld(true);
    leftTipAnchor.getWorldPosition(scratchLeftPos);
    rightTipAnchor.getWorldPosition(scratchRightPos);
    root.getWorldQuaternion(scratchQuat);
    scratchWingDir.set(1, 0, 0).applyQuaternion(scratchQuat).normalize();

    for (const [tb, p] of [
      [leftTrail, scratchLeftPos],
      [rightTrail, scratchRightPos],
    ] as const) {
      for (let i = 0; i < TRAIL_SEGMENTS; i++) {
        tb.centers[i * 3] = p.x;
        tb.centers[i * 3 + 1] = p.y;
        tb.centers[i * 3 + 2] = p.z;
        tb.sides[i * 3] = scratchWingDir.x;
        tb.sides[i * 3 + 1] = scratchWingDir.y;
        tb.sides[i * 3 + 2] = scratchWingDir.z;
        tb.widths[i] = 0.08;
        tb.alphas[i] = 0.0;
      }
      writeTrailGeometry(tb);
    }
    trailInitialized = true;
    emitAccum = 0;
  }

  function setLivery(id: LiveryId): void {
    const cfg = LIVERIES[id];
    hullMat.color.set(cfg.hullHex);
    wingMat.color.set(cfg.wingHex);
    stripeMat.color.set(cfg.stripeHex);
    trimMat.color.set(cfg.trimHex);
    pilotScarfMat.color.set(cfg.stripeHex);
    leftTrail.material.uniforms.uColor.value.set(cfg.trailHex);
    rightTrail.material.uniforms.uColor.value.set(cfg.trailHex);
  }

  function setVisible(visible: boolean): void {
    root.visible = visible;
    trailGroup.visible = visible;
  }

  function update(
    dt: number,
    elapsed: number,
    steerX: number,
    steerY: number,
    speedRatio: number,
    boosting: boolean,
    rolling: boolean,
    grazePulse: number,
  ): void {
    const safeDt = Math.min(dt, 0.05);
    const lerpRate = 1 - Math.exp(-safeDt * 12);

    // Smooth control inputs for organic hinge response
    smoothSteerX = THREE.MathUtils.lerp(smoothSteerX, steerX, lerpRate);
    smoothSteerY = THREE.MathUtils.lerp(smoothSteerY, steerY, lerpRate);

    // Physically accurate control surfaces:
    // Roll right (+steerX): left aileron trailing edge DOWN (+rotX), right UP (-rotX)
    aileronLeftPivot.rotation.x = THREE.MathUtils.clamp(smoothSteerX, -1, 1) * 0.44;
    aileronRightPivot.rotation.x = THREE.MathUtils.clamp(-smoothSteerX, -1, 1) * 0.44;

    // Climb (+steerY): elevator trailing edge UP (-rotX)
    elevatorPivot.rotation.x = THREE.MathUtils.clamp(-smoothSteerY, -1, 1) * 0.40;

    // Turn right (+steerX): rudder trailing edge RIGHT (+rotY)
    rudderPivot.rotation.y = THREE.MathUtils.clamp(smoothSteerX, -1, 1) * 0.36;

    // Spinning propeller & motion-blur disc
    const propSpeed = 24 + speedRatio * 34 + (boosting ? 26 : 0);
    propAngle = (propAngle + safeDt * propSpeed) % (Math.PI * 2);
    propGroup.rotation.z = propAngle;
    propBlurMat.opacity = THREE.MathUtils.clamp(0.14 + speedRatio * 0.16 + (boosting ? 0.14 : 0), 0.1, 0.45);

    // Subtle pulsing navigation tip beacons
    const pulse = 0.72 + 0.28 * Math.sin(elapsed * 4.8);
    for (let i = 0; i < beaconSprites.length; i++) {
      const s = 0.32 + pulse * 0.12 + grazePulse * 0.16;
      beaconSprites[i].scale.set(s, s, 1);
      (beaconSprites[i].material as THREE.SpriteMaterial).opacity = 0.58 + pulse * 0.32;
    }

    // Dynamic boost venturi flame plume
    const targetBoostMix = boosting ? 1.0 : Math.max(0, (speedRatio - 0.52) * 0.9);
    smoothBoostMix = THREE.MathUtils.lerp(smoothBoostMix, targetBoostMix, 1 - Math.exp(-safeDt * 9));

    const plumeFlicker = 0.92 + 0.08 * Math.sin(elapsed * 52.0);
    const outerLen = (0.42 + smoothBoostMix * 1.95 + speedRatio * 0.38) * plumeFlicker;
    const outerRad = 0.92 + smoothBoostMix * 0.55;
    outerPlume.scale.set(outerRad, outerRad, outerLen);
    outerPlumeMat.uniforms.uTime.value = elapsed;
    outerPlumeMat.uniforms.uIntensity.value = 0.28 + smoothBoostMix * 0.72;

    innerPlume.scale.set(outerRad * 0.85, outerRad * 0.85, outerLen * 0.78);
    innerPlumeMat.uniforms.uTime.value = elapsed * 1.15;
    innerPlumeMat.uniforms.uIntensity.value = 0.32 + smoothBoostMix * 0.78;

    const haloSize = 0.55 + smoothBoostMix * 1.05 + grazePulse * 0.35;
    exhaustHalo.scale.set(haloSize, haloSize, 1);
    exhaustHaloMat.opacity = 0.22 + smoothBoostMix * 0.52;

    // Update world-space wingtip ribbons
    if (!root.visible) return;
    if (!trailInitialized) {
      resetTrails();
    }

    root.updateMatrixWorld(true);
    leftTipAnchor.getWorldPosition(scratchLeftPos);
    rightTipAnchor.getWorldPosition(scratchRightPos);
    root.getWorldQuaternion(scratchQuat);
    scratchWingDir.set(1, 0, 0).applyQuaternion(scratchQuat).normalize();

    const excited = boosting || rolling ? 1.0 : 0.0;
    const targetWidth =
      0.075 +
      speedRatio * 0.085 +
      excited * 0.175 +
      grazePulse * 0.14;
    const targetOpacity =
      0.24 +
      speedRatio * 0.22 +
      excited * 0.42 +
      grazePulse * 0.26;
    currentTrailWidth = THREE.MathUtils.lerp(currentTrailWidth, targetWidth, 1 - Math.exp(-safeDt * 10));
    currentTrailOpacity = THREE.MathUtils.lerp(currentTrailOpacity, Math.min(0.95, targetOpacity), 1 - Math.exp(-safeDt * 10));

    leftTrail.material.uniforms.uBoostMix.value = Math.max(smoothBoostMix, rolling ? 0.85 : 0, grazePulse);
    leftTrail.material.uniforms.uOpacity.value = currentTrailOpacity;
    rightTrail.material.uniforms.uBoostMix.value = Math.max(smoothBoostMix, rolling ? 0.85 : 0, grazePulse);
    rightTrail.material.uniforms.uOpacity.value = currentTrailOpacity;

    // Fixed-cadence stamp so trail length stays rich across refresh rates
    emitAccum += safeDt;
    const stampStep = 1 / 60;
    if (emitAccum >= stampStep) {
      emitAccum = Math.min(emitAccum - stampStep, stampStep);
      const stampAlpha = THREE.MathUtils.clamp(0.45 + speedRatio * 0.35 + excited * 0.35 + grazePulse * 0.3, 0, 1);
      shiftAndStamp(leftTrail, scratchLeftPos, scratchWingDir, currentTrailWidth, stampAlpha);
      shiftAndStamp(rightTrail, scratchRightPos, scratchWingDir, currentTrailWidth, stampAlpha);
      writeTrailGeometry(leftTrail);
      writeTrailGeometry(rightTrail);
    } else {
      // Pin head segment seamlessly to wingtip every single rendered frame
      leftTrail.centers[0] = scratchLeftPos.x;
      leftTrail.centers[1] = scratchLeftPos.y;
      leftTrail.centers[2] = scratchLeftPos.z;
      leftTrail.sides[0] = scratchWingDir.x;
      leftTrail.sides[1] = scratchWingDir.y;
      leftTrail.sides[2] = scratchWingDir.z;
      leftTrail.widths[0] = currentTrailWidth;

      rightTrail.centers[0] = scratchRightPos.x;
      rightTrail.centers[1] = scratchRightPos.y;
      rightTrail.centers[2] = scratchRightPos.z;
      rightTrail.sides[0] = scratchWingDir.x;
      rightTrail.sides[1] = scratchWingDir.y;
      rightTrail.sides[2] = scratchWingDir.z;
      rightTrail.widths[0] = currentTrailWidth;

      writeTrailGeometry(leftTrail);
      writeTrailGeometry(rightTrail);
    }
  }

  function dispose(): void {
    beaconTex.dispose();
    for (const g of disposablesGeo) g.dispose();
    for (const m of disposablesMat) m.dispose();
  }

  return {
    root,
    trailGroup,
    setLivery,
    resetTrails,
    setVisible,
    update,
    dispose,
  };
}
