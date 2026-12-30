import * as THREE from 'three';

export interface FxSystem {
  group: THREE.Group;
  emitRingBurst: (pos: THREE.Vector3, colorHex?: string) => void;
  emitShardPickup: (pos: THREE.Vector3) => void;
  emitGrazeSparks: (pos: THREE.Vector3, dir: THREE.Vector3) => void;
  emitRollShockwave: (pos: THREE.Vector3, forward: THREE.Vector3) => void;
  emitThermalBurst: (pos: THREE.Vector3) => void;
  emitCrashExplosion: (pos: THREE.Vector3, hullHex: string) => void;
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
const GLOW_MAX = 420;
const PUFF_MAX = 160;
const PETAL_MAX = 64;
const DEBRIS_MAX = 64;
const RING_MAX = 12;
const CONE_MAX = 4;
const POLLEN_COUNT = 320;
const STREAK_COUNT = 96;

// Ambient volume dimensions around player
const POLLEN_HALF_X = 56;
const POLLEN_HALF_Y = 34;
const POLLEN_HALF_Z = 78;

const STREAK_SPAN_Z = 135;

// ---------------------------------------------------------------------------
// Internal Canvas Textures (no external imports)
// ---------------------------------------------------------------------------

function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    // Crisp 4-point starburst core inside a soft sunlit halo
    const g = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.22, 'rgba(255, 248, 224, 0.85)');
    g.addColorStop(0.55, 'rgba(255, 222, 148, 0.28)');
    g.addColorStop(1.0, 'rgba(255, 200, 110, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);

    // Subtle crisp star rays
    ctx.save();
    ctx.translate(32, 32);
    ctx.fillStyle = 'rgba(255, 255, 245, 0.55)';
    for (let i = 0; i < 2; i++) {
      ctx.beginPath();
      ctx.ellipse(0, 0, 26, 2.2, (i * Math.PI) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makePuffTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 4, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(255, 250, 238, 0.95)');
    g.addColorStop(0.45, 'rgba(242, 230, 210, 0.62)');
    g.addColorStop(0.78, 'rgba(220, 205, 185, 0.20)');
    g.addColorStop(1.0, 'rgba(210, 196, 178, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function makePollenTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 32;
  const ctx = c.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0.0, 'rgba(255, 255, 244, 1.0)');
    g.addColorStop(0.4, 'rgba(255, 238, 194, 0.68)');
    g.addColorStop(1.0, 'rgba(255, 224, 160, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Custom Shader Builders
// ---------------------------------------------------------------------------

function createPointParticleMaterial(
  tex: THREE.Texture,
  additive: boolean,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: {
      uMap: { value: tex },
      uPixelScale: { value: 360.0 },
    },
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aAlpha;
      attribute vec3 aColor;
      uniform float uPixelScale;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        vAlpha = aAlpha;
        vColor = aColor;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        float dist = max(1.0, -mv.z);
        gl_PointSize = clamp(aSize * (uPixelScale / dist), 0.0, 128.0);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      varying float vAlpha;
      varying vec3 vColor;
      void main() {
        if (vAlpha <= 0.004) discard;
        vec4 tex = texture2D(uMap, gl_PointCoord);
        float a = tex.a * vAlpha;
        if (a <= 0.004) discard;
        gl_FragColor = vec4(vColor * tex.rgb, a);
      }
    `,
  });
}

function createShockRingMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#ffd87a') },
      uOpacity: { value: 0.0 },
      uThickness: { value: 0.16 },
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
      varying vec2 vLocal;
      void main() {
        float r = length(vLocal);
        if (r > 1.0) discard;
        float dist = abs(r - (1.0 - uThickness));
        float band = 1.0 - smoothstep(0.0, uThickness, dist);
        float core = 1.0 - smoothstep(0.0, uThickness * 0.35, dist);
        vec3 col = mix(uColor, vec3(1.0, 0.98, 0.9), core * 0.65);
        float a = (band * 0.85 + core * 0.35) * uOpacity;
        if (a < 0.005) discard;
        gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
      }
    `,
  });
}

function createWindConeMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uColor: { value: new THREE.Color('#fff4d4') },
      uOpacity: { value: 0.0 },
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
      varying vec2 vUv;
      void main() {
        float edge = sin(vUv.y * 3.14159265);
        float swirl = 0.7 + 0.3 * sin(vUv.x * 37.699 + vUv.y * 10.0);
        float a = edge * edge * swirl * uOpacity;
        if (a < 0.005) discard;
        gl_FragColor = vec4(uColor, clamp(a, 0.0, 1.0));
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
  life: Float32Array;
  maxLife: Float32Array;
  drag: Float32Array;
  gravity: Float32Array;
  geo: THREE.BufferGeometry;
  mat: THREE.ShaderMaterial;
  points: THREE.Points;
}

function createBillboardPool(max: number, tex: THREE.Texture, additive: boolean): BillboardPool {
  const pos = new Float32Array(max * 3);
  const vel = new Float32Array(max * 3);
  const col = new Float32Array(max * 3);
  const size = new Float32Array(max);
  const sizeStart = new Float32Array(max);
  const sizeEnd = new Float32Array(max);
  const alpha = new Float32Array(max);
  const life = new Float32Array(max);
  const maxLife = new Float32Array(max);
  const drag = new Float32Array(max);
  const gravity = new Float32Array(max);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));

  const mat = createPointParticleMaterial(tex, additive);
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
  pool.col[i3] = r;
  pool.col[i3 + 1] = g;
  pool.col[i3 + 2] = b;
  pool.sizeStart[i] = s0;
  pool.sizeEnd[i] = s1;
  pool.size[i] = s0;
  pool.alpha[i] = 1.0;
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
    // Smooth fade-out curve (snappy pop-in)
    pool.alpha[i] = (1.0 - t) * (1.0 - t * 0.65) * Math.min(1.0, t * 14.0 + 0.35);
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
// Instanced 3D Particle Pool (petals & crash debris)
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

  // Initialize instanceColor buffer & hide all instances at scale 0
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

  // ---- 1. Glow Sparks & Puff Billboard Pools ----
  const glowPool = createBillboardPool(GLOW_MAX, glowTex, true);
  const puffPool = createBillboardPool(PUFF_MAX, puffTex, false);
  group.add(glowPool.points);
  group.add(puffPool.points);

  // ---- 2. Radiating Light Petals / Diamonds (InstancedMesh) ----
  const petalGeo = new THREE.OctahedronGeometry(0.18, 0);
  petalGeo.scale(0.55, 1.55, 0.24);
  const petalMat = new THREE.MeshBasicMaterial({
    color: '#ffffff',
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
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

  // ---- 4. Expanding Shockwave Rings Pool ----
  const ringGeo = new THREE.PlaneGeometry(2, 2);
  interface RingItem {
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    life: number;
    maxLife: number;
    startScale: number;
    endScale: number;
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
      riseSpeed: 0,
    });
  }
  let ringCursor = 0;

  // ---- 5. Barrel Roll Wind-Cones Pool ----
  const coneGeo = new THREE.CylinderGeometry(1.55, 0.72, 2.4, 24, 1, true);
  coneGeo.rotateX(Math.PI / 2); // axis aligned with Z
  interface ConeItem {
    mesh: THREE.Mesh;
    mat: THREE.ShaderMaterial;
    life: number;
    maxLife: number;
  }
  const cones: ConeItem[] = [];
  for (let i = 0; i < CONE_MAX; i++) {
    const mat = createWindConeMaterial();
    const mesh = new THREE.Mesh(coneGeo, mat);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    group.add(mesh);
    cones.push({ mesh, mat, life: 0, maxLife: 0 });
  }
  let coneCursor = 0;

  // ---- 6. Ambient Sunlit Pollen / Air-Current Motes ----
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
    if (warmPick < 0.6) {
      tmpCol.set('#fff6d6');
    } else if (warmPick < 0.88) {
      tmpCol.set('#ffd582');
    } else {
      tmpCol.set('#d5f4ef');
    }
    pollenCol[i * 3] = tmpCol.r;
    pollenCol[i * 3 + 1] = tmpCol.g;
    pollenCol[i * 3 + 2] = tmpCol.b;
    pollenSize[i] = 0.24 + Math.random() * 0.42;
    pollenBaseAlpha[i] = 0.25 + Math.random() * 0.45;
    pollenAlpha[i] = pollenBaseAlpha[i];
    pollenPhase[i] = Math.random() * Math.PI * 2;
  }

  const pollenGeo = new THREE.BufferGeometry();
  pollenGeo.setAttribute('position', new THREE.BufferAttribute(pollenPos, 3));
  pollenGeo.setAttribute('aColor', new THREE.BufferAttribute(pollenCol, 3));
  pollenGeo.setAttribute('aSize', new THREE.BufferAttribute(pollenSize, 1));
  pollenGeo.setAttribute('aAlpha', new THREE.BufferAttribute(pollenAlpha, 1));
  const pollenMat = createPointParticleMaterial(pollenTex, true);
  const pollenPoints = new THREE.Points(pollenGeo, pollenMat);
  pollenPoints.frustumCulled = false;
  pollenPoints.renderOrder = 3;
  group.add(pollenPoints);

  // ---- 7. High-Speed Wind-Shear Streaks (InstancedMesh) ----
  const streakGeo = new THREE.BoxGeometry(0.055, 0.055, 1.0);
  const streakMat = new THREE.MeshBasicMaterial({
    color: '#fff4d8',
    transparent: true,
    opacity: 0.0,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const streakMesh = new THREE.InstancedMesh(streakGeo, streakMat, STREAK_COUNT);
  streakMesh.frustumCulled = false;
  streakMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  streakMesh.renderOrder = 5;

  const streakOffsets = new Float32Array(STREAK_COUNT * 3); // x, y, z relative to player
  const streakLengths = new Float32Array(STREAK_COUNT);
  for (let i = 0; i < STREAK_COUNT; i++) {
    const angle = Math.random() * Math.PI * 2;
    const rad = 5.5 + Math.random() * 34.0;
    streakOffsets[i * 3] = Math.cos(angle) * rad;
    streakOffsets[i * 3 + 1] = Math.sin(angle) * rad * 0.72;
    streakOffsets[i * 3 + 2] = -Math.random() * STREAK_SPAN_Z + 18;
    streakLengths[i] = 4.2 + Math.random() * 6.5;
  }
  group.add(streakMesh);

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
  const warmWhiteColor = new THREE.Color('#fff9e8');
  const woodColor = new THREE.Color('#7a4526');
  const brassColor = new THREE.Color('#d2a84a');
  const zAxis = new THREE.Vector3(0, 0, 1);
  const yAxis = new THREE.Vector3(0, 1, 0);
  const xAxis = new THREE.Vector3(1, 0, 0);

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
    petals.angVel[i3] = (Math.random() - 0.5) * 14;
    petals.angVel[i3 + 1] = (Math.random() - 0.5) * 14;
    petals.angVel[i3 + 2] = (Math.random() - 0.5) * 14;
    petals.scaleBase[i3] = sx;
    petals.scaleBase[i3 + 1] = sy;
    petals.scaleBase[i3 + 2] = sx;
    petals.life[i] = 0;
    petals.maxLife[i] = dur;
    petals.drag[i] = dragVal;
    petals.gravity[i] = gravVal;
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
    riseSpeed = 0,
  ): void {
    const r = rings[ringCursor];
    ringCursor = (ringCursor + 1) % RING_MAX;
    r.mesh.position.copy(pos);
    r.mesh.quaternion.copy(quat);
    r.mesh.scale.set(s0, s0, 1);
    r.mesh.visible = true;
    r.mat.uniforms.uColor.value.set(colorHex);
    r.mat.uniforms.uOpacity.value = 0.92;
    r.mat.uniforms.uThickness.value = thickness;
    r.life = 0;
    r.maxLife = dur;
    r.startScale = s0;
    r.endScale = s1;
    r.riseSpeed = riseSpeed;
  }

  function updateInstanced(state: InstancedState, dt: number, shrinkOut: boolean): void {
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

      state.pos[i3] += state.vel[i3] * dt;
      state.pos[i3 + 1] += state.vel[i3 + 1] * dt;
      state.pos[i3 + 2] += state.vel[i3 + 2] * dt;

      state.rot[i3] += state.angVel[i3] * dt;
      state.rot[i3 + 1] += state.angVel[i3 + 1] * dt;
      state.rot[i3 + 2] += state.angVel[i3 + 2] * dt;

      const sFactor = shrinkOut ? Math.max(0.01, 1.0 - t * t) : 1.0 - t * 0.25;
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

  function emitRingBurst(pos: THREE.Vector3, colorHex = '#ffd26a'): void {
    scratchColor.set(colorHex);
    const cr = scratchColor.r;
    const cg = scratchColor.g;
    const cb = scratchColor.b;

    // Double luminous shockwave rings facing flight corridor (crisp, never washes out glider)
    scratchQuat.identity();
    spawnRing(pos, scratchQuat, colorHex, 4.2, 16.5, 0.50, 0.11);
    spawnRing(pos, scratchQuat, '#ffe7a6', 3.4, 12.6, 0.38, 0.14);

    // Golden brass spark ring (perpendicular to Z)
    const count = 34;
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.12;
      const spd = 11 + Math.random() * 14;
      const vx = Math.cos(a) * spd;
      const vy = Math.sin(a) * spd;
      const vz = (Math.random() - 0.5) * 7 - 3;
      const isHot = i % 3 === 0;
      spawnBillboard(
        glowPool,
        pos.x + Math.cos(a) * 3.4,
        pos.y + Math.sin(a) * 3.4,
        pos.z,
        vx,
        vy,
        vz,
        isHot ? 1.0 : cr,
        isHot ? 0.97 : cg,
        isHot ? 0.85 : cb,
        1.6 + Math.random() * 1.1,
        0.15,
        0.55 + Math.random() * 0.35,
        2.1,
        1.8,
      );
    }

    // Radiating sunlit petal flecks
    scratchColorB.copy(scratchColor).lerp(warmWhiteColor, 0.65);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2 + Math.random() * 0.2;
      const spd = 13 + Math.random() * 11;
      spawnPetal(
        pos.x + Math.cos(a) * 2.8,
        pos.y + Math.sin(a) * 2.8,
        pos.z,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        (Math.random() - 0.5) * 8,
        i % 2 === 0 ? scratchColor : scratchColorB,
        1.05 + Math.random() * 0.5,
        1.25 + Math.random() * 0.6,
        0.65 + Math.random() * 0.35,
        2.2,
        1.4,
      );
    }
  }

  function emitShardPickup(pos: THREE.Vector3): void {
    scratchQuat.identity();
    spawnRing(pos, scratchQuat, '#ffe588', 0.6, 5.2, 0.38, 0.2);

    // Crisp warm starburst sparkle
    for (let i = 0; i < 20; i++) {
      const phi = Math.random() * Math.PI * 2;
      const cosT = Math.random() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const spd = 6 + Math.random() * 14;
      const hot = i < 6;
      spawnBillboard(
        glowPool,
        pos.x,
        pos.y,
        pos.z,
        sinT * Math.cos(phi) * spd,
        sinT * Math.sin(phi) * spd,
        cosT * spd,
        hot ? 1.0 : 1.0,
        hot ? 0.99 : 0.85,
        hot ? 0.92 : 0.44,
        1.35 + Math.random() * 0.95,
        0.08,
        0.42 + Math.random() * 0.28,
        2.8,
        0.8,
      );
    }

    // Glinting diamond shards
    scratchColor.set('#ffe27d');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + Math.random() * 0.3;
      const spd = 8 + Math.random() * 7;
      spawnPetal(
        pos.x,
        pos.y,
        pos.z,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        (Math.random() - 0.5) * 6,
        scratchColor,
        0.85,
        1.1,
        0.48 + Math.random() * 0.24,
        2.6,
        0.5,
      );
    }
  }

  function emitGrazeSparks(pos: THREE.Vector3, dir: THREE.Vector3): void {
    scratchDir.copy(dir);
    if (scratchDir.lengthSq() < 0.001) {
      scratchDir.set(0, 0.2, 1);
    }
    scratchDir.normalize();

    // Orthonormal basis for spray cone
    const ref = Math.abs(scratchDir.y) < 0.9 ? yAxis : xAxis;
    scratchOrthoA.crossVectors(scratchDir, ref).normalize();
    scratchOrthoB.crossVectors(scratchDir, scratchOrthoA).normalize();

    for (let i = 0; i < 24; i++) {
      const spreadA = (Math.random() - 0.5) * 0.72;
      const spreadB = (Math.random() - 0.5) * 0.72;
      const spd = 16 + Math.random() * 22;
      const vx = (scratchDir.x + scratchOrthoA.x * spreadA + scratchOrthoB.x * spreadB) * spd;
      const vy = (scratchDir.y + scratchOrthoA.y * spreadA + scratchOrthoB.y * spreadB) * spd;
      const vz = (scratchDir.z + scratchOrthoA.z * spreadA + scratchOrthoB.z * spreadB) * spd;
      const white = Math.random() < 0.45;
      spawnBillboard(
        glowPool,
        pos.x,
        pos.y,
        pos.z,
        vx,
        vy,
        vz,
        1.0,
        white ? 0.98 : 0.84,
        white ? 0.92 : 0.46,
        0.95 + Math.random() * 0.85,
        0.08,
        0.28 + Math.random() * 0.24,
        1.9,
        5.5,
      );
    }

    // Air-friction wind wisps
    for (let i = 0; i < 6; i++) {
      const spd = 7 + Math.random() * 9;
      spawnBillboard(
        puffPool,
        pos.x + (Math.random() - 0.5) * 0.8,
        pos.y + (Math.random() - 0.5) * 0.6,
        pos.z + (Math.random() - 0.5) * 0.8,
        scratchDir.x * spd + (Math.random() - 0.5) * 4,
        scratchDir.y * spd + (Math.random() - 0.5) * 4,
        scratchDir.z * spd + (Math.random() - 0.5) * 4,
        1.0,
        0.96,
        0.88,
        0.9,
        2.6,
        0.42 + Math.random() * 0.22,
        1.8,
        -1.0,
      );
    }
  }

  function emitRollShockwave(pos: THREE.Vector3, forward: THREE.Vector3): void {
    scratchDir.copy(forward);
    if (scratchDir.lengthSq() < 0.001) {
      scratchDir.set(0, 0, -1);
    }
    scratchDir.normalize();
    scratchQuat.setFromUnitVectors(zAxis, scratchDir);

    // Expanding luminous shockwave ring
    spawnRing(pos, scratchQuat, '#fff6de', 1.8, 10.5, 0.44, 0.16);

    // 3D tapered wind-cone ring wrapping around the craft
    const cone = cones[coneCursor];
    coneCursor = (coneCursor + 1) % CONE_MAX;
    cone.mesh.position.copy(pos);
    cone.mesh.quaternion.copy(scratchQuat);
    cone.mesh.scale.set(0.85, 0.85, 0.9);
    cone.mesh.visible = true;
    cone.mat.uniforms.uColor.value.set('#fff5dc');
    cone.mat.uniforms.uOpacity.value = 0.68;
    cone.life = 0;
    cone.maxLife = 0.36;

    // Swirl sparks around barrel-roll circumference
    const ref = Math.abs(scratchDir.y) < 0.9 ? yAxis : xAxis;
    scratchOrthoA.crossVectors(scratchDir, ref).normalize();
    scratchOrthoB.crossVectors(scratchDir, scratchOrthoA).normalize();

    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const rx = scratchOrthoA.x * ca + scratchOrthoB.x * sa;
      const ry = scratchOrthoA.y * ca + scratchOrthoB.y * sa;
      const rz = scratchOrthoA.z * ca + scratchOrthoB.z * sa;
      spawnBillboard(
        glowPool,
        pos.x + rx * 2.4,
        pos.y + ry * 2.4,
        pos.z + rz * 2.4,
        rx * 7.5 - scratchDir.x * 5,
        ry * 7.5 - scratchDir.y * 5,
        rz * 7.5 - scratchDir.z * 5,
        1.0,
        0.95,
        0.82,
        1.05,
        0.12,
        0.38,
        2.5,
        0.0,
      );
    }
  }

  function emitThermalBurst(pos: THREE.Vector3): void {
    // Rising horizontal updraft rings
    scratchQuat.setFromAxisAngle(xAxis, -Math.PI / 2);
    spawnRing(pos, scratchQuat, '#9ff2e8', 2.2, 11.5, 0.72, 0.16, 12.0);
    scratchPos.set(pos.x, pos.y - 1.5, pos.z);
    spawnRing(scratchPos, scratchQuat, '#ffe59c', 1.6, 8.8, 0.62, 0.22, 15.0);

    for (let i = 0; i < 20; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 1.0 + Math.random() * 4.5;
      const warm = i % 2 === 0;
      spawnBillboard(
        glowPool,
        pos.x + Math.cos(a) * r,
        pos.y - 2 + Math.random() * 3,
        pos.z + Math.sin(a) * r,
        Math.cos(a) * 2.4,
        11 + Math.random() * 9,
        Math.sin(a) * 2.4,
        warm ? 1.0 : 0.62,
        warm ? 0.92 : 0.96,
        warm ? 0.65 : 0.92,
        1.1 + Math.random() * 0.7,
        0.15,
        0.68 + Math.random() * 0.4,
        1.1,
        -2.5,
      );
    }

    for (let i = 0; i < 10; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 3.8;
      spawnBillboard(
        puffPool,
        pos.x + Math.cos(a) * r,
        pos.y - 1.0,
        pos.z + Math.sin(a) * r,
        Math.cos(a) * 1.8,
        6.5 + Math.random() * 4.5,
        Math.sin(a) * 1.8,
        0.92,
        0.98,
        0.96,
        1.8,
        4.4,
        0.82 + Math.random() * 0.35,
        0.9,
        -1.2,
      );
    }
  }

  function emitCrashExplosion(pos: THREE.Vector3, hullHex: string): void {
    // Huge warm blast rings
    scratchQuat.identity();
    spawnRing(pos, scratchQuat, '#ffd166', 2.0, 22.0, 0.72, 0.22);
    scratchQuat.setFromAxisAngle(xAxis, -Math.PI / 2);
    spawnRing(pos, scratchQuat, '#fff2cf', 1.8, 19.5, 0.62, 0.18);

    // Bright warm fire & spark flash
    for (let i = 0; i < 58; i++) {
      const phi = Math.random() * Math.PI * 2;
      const cosT = Math.random() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
      const spd = 8 + Math.random() * 28;
      const hot = i < 18;
      spawnBillboard(
        glowPool,
        pos.x,
        pos.y,
        pos.z,
        sinT * Math.cos(phi) * spd,
        sinT * Math.sin(phi) * spd + 3,
        cosT * spd,
        1.0,
        hot ? 0.96 : 0.62 + Math.random() * 0.22,
        hot ? 0.80 : 0.22,
        2.2 + Math.random() * 2.4,
        0.18,
        0.65 + Math.random() * 0.55,
        1.4,
        6.5,
      );
    }

    // Sunlit billowy dust & smoke clouds
    for (let i = 0; i < 34; i++) {
      const phi = Math.random() * Math.PI * 2;
      const cosT = Math.random() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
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
        light ? 0.96 : 0.72,
        light ? 0.88 : 0.62,
        light ? 0.76 : 0.52,
        2.4 + Math.random() * 1.8,
        7.8 + Math.random() * 3.8,
        1.25 + Math.random() * 0.95,
        1.15,
        -1.6,
      );
    }

    // Spinning hull enamel shards, wood planks, and brass scraps
    scratchColor.set(hullHex);
    for (let i = 0; i < 36; i++) {
      const phi = Math.random() * Math.PI * 2;
      const cosT = Math.random() * 2 - 1;
      const sinT = Math.sqrt(Math.max(0, 1 - cosT * cosT));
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
  }

  let smoothStreakOpacity = 0;

  function update(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    speedRatio: number,
    boosting: boolean,
    inThermal: boolean,
  ): void {
    const safeDt = Math.min(dt, 0.05);

    updateBillboardPool(glowPool, safeDt);
    updateBillboardPool(puffPool, safeDt);
    updateInstanced(petals, safeDt, true);
    updateInstanced(debris, safeDt, false);

    // Update shockwave rings
    for (let i = 0; i < RING_MAX; i++) {
      const r = rings[i];
      if (r.maxLife <= 0) continue;
      r.life += safeDt;
      if (r.life >= r.maxLife) {
        r.maxLife = 0;
        r.mesh.visible = false;
        continue;
      }
      const t = r.life / r.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      const s = r.startScale + (r.endScale - r.startScale) * eased;
      r.mesh.scale.set(s, s, 1);
      r.mesh.position.y += r.riseSpeed * safeDt;
      r.mat.uniforms.uOpacity.value = (1 - t) * (1 - t * 0.5) * 0.92;
    }

    // Update barrel roll wind-cones
    for (let i = 0; i < CONE_MAX; i++) {
      const c = cones[i];
      if (c.maxLife <= 0) continue;
      c.life += safeDt;
      if (c.life >= c.maxLife) {
        c.maxLife = 0;
        c.mesh.visible = false;
        continue;
      }
      const t = c.life / c.maxLife;
      const eased = 1 - Math.pow(1 - t, 2.5);
      const sXY = 0.85 + eased * 3.1;
      const sZ = 0.9 + eased * 1.45;
      c.mesh.scale.set(sXY, sXY, sZ);
      c.mesh.rotateZ(safeDt * 11.0);
      c.mat.uniforms.uOpacity.value = (1 - t) * 0.68;
    }

    // Wrap ambient sunlit pollen motes seamlessly around playerPos
    const spanX = POLLEN_HALF_X * 2;
    const spanY = POLLEN_HALF_Y * 2;
    const spanZ = POLLEN_HALF_Z * 2;
    const upDrift = inThermal ? 16.0 : 0.85;

    for (let i = 0; i < POLLEN_COUNT; i++) {
      const i3 = i * 3;
      const ph = pollenPhase[i];
      let px = pollenPos[i3] + Math.sin(elapsed * 0.9 + ph) * 1.8 * safeDt;
      let py = pollenPos[i3 + 1] + (upDrift + Math.cos(elapsed * 0.7 + ph) * 0.9) * safeDt;
      let pz = pollenPos[i3 + 2] + 3.2 * safeDt;

      // Wrap relative to playerPos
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

      const shimmer = 0.65 + 0.35 * Math.sin(elapsed * 2.8 + ph * 3.0);
      pollenAlpha[i] = pollenBaseAlpha[i] * shimmer * (inThermal ? 1.35 : 0.9 + speedRatio * 0.35);
    }
    (pollenGeo.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (pollenGeo.getAttribute('aAlpha') as THREE.BufferAttribute).needsUpdate = true;

    // Update high-speed wind-shear streaks
    const targetStreakOpacity = boosting
      ? 0.48
      : Math.max(0, (speedRatio - 0.38) * 0.44);
    smoothStreakOpacity = THREE.MathUtils.lerp(
      smoothStreakOpacity,
      targetStreakOpacity,
      1 - Math.exp(-safeDt * 8),
    );
    streakMat.opacity = smoothStreakOpacity;
    streakMesh.visible = smoothStreakOpacity > 0.015;

    if (streakMesh.visible) {
      const flowSpeed = 75 + speedRatio * 105 + (boosting ? 95 : 0);
      const lenBoost = 1.0 + speedRatio * 1.15 + (boosting ? 1.35 : 0);
      scratchQuat.identity();

      for (let i = 0; i < STREAK_COUNT; i++) {
        const i3 = i * 3;
        streakOffsets[i3 + 2] += flowSpeed * safeDt;
        if (streakOffsets[i3 + 2] > 28) {
          streakOffsets[i3 + 2] -= STREAK_SPAN_Z;
          const a = Math.random() * Math.PI * 2;
          const rad = 5.5 + Math.random() * 34.0;
          streakOffsets[i3] = Math.cos(a) * rad;
          streakOffsets[i3 + 1] = Math.sin(a) * rad * 0.72;
        }
        scratchPos.set(
          playerPos.x + streakOffsets[i3],
          playerPos.y + streakOffsets[i3 + 1],
          playerPos.z + streakOffsets[i3 + 2],
        );
        scratchScale.set(
          boosting ? 1.35 : 0.9,
          boosting ? 1.35 : 0.9,
          streakLengths[i] * lenBoost,
        );
        scratchMat4.compose(scratchPos, scratchQuat, scratchScale);
        streakMesh.setMatrixAt(i, scratchMat4);
      }
      streakMesh.instanceMatrix.needsUpdate = true;
    }
  }

  function dispose(): void {
    glowTex.dispose();
    puffTex.dispose();
    pollenTex.dispose();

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
  }

  return {
    group,
    emitRingBurst,
    emitShardPickup,
    emitGrazeSparks,
    emitRollShockwave,
    emitThermalBurst,
    emitCrashExplosion,
    reset,
    update,
    dispose,
  };
}
