import * as THREE from 'three';

export interface TextureSet {
  limestone: THREE.CanvasTexture;
  limestoneBump: THREE.CanvasTexture;
  limestoneNormal: THREE.CanvasTexture;
  meadow: THREE.CanvasTexture;
  meadowBump: THREE.CanvasTexture;
  meadowNormal: THREE.CanvasTexture;
  marble: THREE.CanvasTexture;
  marbleBump: THREE.CanvasTexture;
  marbleNormal: THREE.CanvasTexture;
  brass: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  sailCloth: THREE.CanvasTexture;
  terracotta: THREE.CanvasTexture;
  plaster: THREE.CanvasTexture;
  leafCard: THREE.CanvasTexture;
  propBlur: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  ringSprite: THREE.CanvasTexture;
  streakSprite: THREE.CanvasTexture;
  leafSprite: THREE.CanvasTexture;
  setAnisotropy: (anisotropy: number) => void;
  dispose: () => void;
}

type Rng = () => number;

/** Deterministic Mulberry32 PRNG so textures look identical every run. */
function createRng(seed: number): Rng {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function clampByte(v: number): number {
  const n = (v + 0.5) | 0;
  return n < 0 ? 0 : n > 255 ? 255 : n;
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp01((x - edge0) / (edge1 - edge0));
  return t * t * (3 - 2 * t);
}

function wrapDelta(delta: number): number {
  if (delta > 0.5) return delta - 1;
  if (delta < -0.5) return delta + 1;
  return delta;
}

/** Fast deterministic hash returning [0, 1] for integer coordinates. */
function hash2i(ix: number, iy: number, seed: number): number {
  let n = Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/** Accumulate one seamless bilinear value-noise octave directly into a buffer. */
function addPeriodicOctave(
  out: Float32Array,
  width: number,
  height: number,
  periodX: number,
  periodY: number,
  amplitude: number,
  seed: number,
): void {
  const grid = new Float32Array(periodX * periodY);
  for (let gy = 0; gy < periodY; gy++) {
    for (let gx = 0; gx < periodX; gx++) {
      grid[gy * periodX + gx] = hash2i(gx, gy, seed);
    }
  }

  const rowX0 = new Int32Array(width);
  const rowX1 = new Int32Array(width);
  const rowSX = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const gx = (x / width) * periodX;
    const x0 = gx | 0;
    const fx = gx - x0;
    rowX0[x] = x0 % periodX;
    rowX1[x] = (x0 + 1) % periodX;
    rowSX[x] = fx * fx * (3 - 2 * fx);
  }

  for (let y = 0; y < height; y++) {
    const gy = (y / height) * periodY;
    const y0 = gy | 0;
    const fy = gy - y0;
    const sy = fy * fy * (3 - 2 * fy);
    const iy0 = (y0 % periodY) * periodX;
    const iy1 = ((y0 + 1) % periodY) * periodX;
    const rowOff = y * width;

    for (let x = 0; x < width; x++) {
      const ix0 = rowX0[x];
      const ix1 = rowX1[x];
      const sx = rowSX[x];
      const n00 = grid[iy0 + ix0];
      const n10 = grid[iy0 + ix1];
      const n01 = grid[iy1 + ix0];
      const n11 = grid[iy1 + ix1];
      const nx0 = n00 + (n10 - n00) * sx;
      const nx1 = n01 + (n11 - n01) * sx;
      out[rowOff + x] += (nx0 + (nx1 - nx0) * sy) * amplitude;
    }
  }
}

/** Build a normalized [0, 1] seamless periodic fBm field. */
function buildPeriodicFbm(
  width: number,
  height: number,
  basePeriodX: number,
  basePeriodY: number,
  octaves: number,
  persistence: number,
  seed: number,
): Float32Array {
  const buf = new Float32Array(width * height);
  let amp = 1;
  let ampSum = 0;
  let px = basePeriodX;
  let py = basePeriodY;
  for (let o = 0; o < octaves; o++) {
    addPeriodicOctave(buf, width, height, px, py, amp, seed + o * 101);
    ampSum += amp;
    amp *= persistence;
    px *= 2;
    py *= 2;
  }
  const inv = ampSum > 0 ? 1 / ampSum : 1;
  for (let i = 0; i < buf.length; i++) {
    buf[i] *= inv;
  }
  return buf;
}

function makeCanvas(width: number, height: number): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
} {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to create 2D canvas context for procedural texture generation.');
  }
  return { canvas, ctx };
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeat: boolean,
): THREE.CanvasTexture {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  texture.wrapS = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

/**
 * Compute a seamless OpenGL tangent-space normal map (+X right, +Y up in UV)
 * from a normalized [0, 1] periodic heightfield using a 3x3 Sobel filter.
 */
function buildNormalMapFromHeight(
  height: Float32Array,
  size: number,
  strength: number,
): THREE.CanvasTexture {
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const mask = size - 1;
  const isPow2 = (size & mask) === 0;

  for (let y = 0; y < size; y++) {
    const ym = (isPow2 ? (y - 1) & mask : (y - 1 + size) % size) * size;
    const y0 = y * size;
    const yp = (isPow2 ? (y + 1) & mask : (y + 1) % size) * size;

    for (let x = 0; x < size; x++) {
      const xm = isPow2 ? (x - 1) & mask : (x - 1 + size) % size;
      const xp = isPow2 ? (x + 1) & mask : (x + 1) % size;

      // Top row (y - 1) is +v in Three.js CanvasTexture (flipY = true).
      const tl = height[ym + xm];
      const tc = height[ym + x];
      const tr = height[ym + xp];
      const ml = height[y0 + xm];
      const mr = height[y0 + xp];
      const bl = height[yp + xm];
      const bc = height[yp + x];
      const br = height[yp + xp];

      const dHdu = (tr + 2 * mr + br) - (tl + 2 * ml + bl);
      const dHdv = (tl + 2 * tc + tr) - (bl + 2 * bc + br);

      const nx = -dHdu * strength;
      const ny = -dHdv * strength;
      const invLen = 1 / Math.sqrt(nx * nx + ny * ny + 1);

      const p = (y0 + x) * 4;
      data[p] = clampByte((nx * invLen * 0.5 + 0.5) * 255);
      data[p + 1] = clampByte((ny * invLen * 0.5 + 0.5) * 255);
      data[p + 2] = clampByte((invLen * 0.5 + 0.5) * 255);
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, false, true);
}

/** Extract normalized [0, 1] heightfield from a grayscale bump canvas. */
function extractHeightFromCanvas(ctx: CanvasRenderingContext2D, size: number): Float32Array {
  const src = ctx.getImageData(0, 0, size, size).data;
  const out = new Float32Array(size * size);
  const inv = 1 / 255;
  for (let i = 0; i < out.length; i++) {
    out[i] = src[i * 4] * inv;
  }
  return out;
}

/** Helper to invoke a drawing callback across seamless 3x3 wrap offsets. */
function drawWrapped(
  size: number,
  x: number,
  y: number,
  margin: number,
  draw: (ox: number, oy: number) => void,
): void {
  const offsetsX = [0];
  const offsetsY = [0];
  if (x < margin) offsetsX.push(size);
  else if (x > size - margin) offsetsX.push(-size);
  if (y < margin) offsetsY.push(size);
  else if (y > size - margin) offsetsY.push(-size);

  for (let i = 0; i < offsetsX.length; i++) {
    for (let j = 0; j < offsetsY.length; j++) {
      draw(x + offsetsX[i], y + offsetsY[j]);
    }
  }
}

interface ColorStop {
  t: number;
  r: number;
  g: number;
  b: number;
}

/** Precompute a 256-entry RGB lookup table from color stops for fast inner loops. */
function buildStopLut(stops: readonly ColorStop[]): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const tc = i / 255;
    let r = stops[stops.length - 1].r;
    let g = stops[stops.length - 1].g;
    let b = stops[stops.length - 1].b;
    for (let s = 0; s < stops.length - 1; s++) {
      const a = stops[s];
      const bStop = stops[s + 1];
      if (tc >= a.t && tc <= bStop.t) {
        const f = (tc - a.t) / (bStop.t - a.t || 1);
        r = lerp(a.r, bStop.r, f);
        g = lerp(a.g, bStop.g, f);
        b = lerp(a.b, bStop.b, f);
        break;
      }
    }
    lut[i * 3] = clampByte(r);
    lut[i * 3 + 1] = clampByte(g);
    lut[i * 3 + 2] = clampByte(b);
  }
  return lut;
}

// ---------------------------------------------------------------------------
// 1. Limestone Trio (512x512): Albedo, Bump, Normal
// Broad, warm Mediterranean travertine washes with zero zebra banding:
// cream, pale honey, subtle sun-baked ochre, soft rose-terracotta mottling,
// delicate eroded pits, and faint organic bedding waves. Low-to-medium contrast
// so world-space triplanar lighting sculpts the cliffs cleanly.
// ---------------------------------------------------------------------------
function generateLimestoneSet(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
} {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = makeCanvas(size, size);
  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const aData = aImg.data;
  const bData = bImg.data;

  // Seamless periodic fields biased toward sculpted horizontal sedimentary strata & subtle weathering
  const macroWash = buildPeriodicFbm(size, size, 3, 3, 3, 0.54, 1103);
  const warpField = buildPeriodicFbm(size, size, 4, 5, 2, 0.5, 2207);
  const bedField = buildPeriodicFbm(size, size, 3, 11, 3, 0.52, 3313);
  const strataFine = buildPeriodicFbm(size, size, 2, 20, 3, 0.52, 7717);
  const weatherStreak = buildPeriodicFbm(size, size, 12, 3, 2, 0.5, 8821);
  const roseMottle = buildPeriodicFbm(size, size, 5, 4, 2, 0.52, 4409);
  const detailGrain = buildPeriodicFbm(size, size, 16, 16, 2, 0.5, 5507);
  // Horizontally elongated subtle travertine bedding vugs (never round Swiss-cheese craters)
  const pitField = buildPeriodicFbm(size, size, 12, 34, 2, 0.46, 6619);

  const lut = buildStopLut([
    { t: 0.0, r: 192, g: 164, b: 128 },  // warm honey-sand recessed wash
    { t: 0.28, r: 212, g: 186, b: 149 }, // sun-baked ochre-cream
    { t: 0.55, r: 229, g: 207, b: 173 }, // warm travertine mid
    { t: 0.78, r: 240, g: 223, b: 193 }, // pale buff limestone
    { t: 1.0, r: 249, g: 237, b: 213 },  // chalky sunlit calcite highlight
  ]);

  const twoPi = Math.PI * 2;
  const invSize = 1 / size;

  for (let y = 0; y < size; y++) {
    const v = y * invSize;
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const u = x * invSize;
      const idx = rowOff + x;
      const p = idx * 4;

      const macro = macroWash[idx];
      const warp = (warpField[idx] - 0.5) * 0.085;
      const bedNoise = bedField[idx];
      const fineStrata = strataFine[idx];
      const grain = detailGrain[idx];
      const rose = roseMottle[idx];
      const streakRaw = weatherStreak[idx];

      // Painterly warped horizontal sedimentary bedding strata & gentle terraced rock ledges
      const wv = v + warp + Math.sin(u * twoPi * 2 + macro * 2.0) * 0.018;
      const waveBroad = Math.sin(wv * twoPi * 3) * 0.5 + 0.5;
      const waveMid = Math.sin((wv + 0.14) * twoPi * 6 + bedNoise * 1.15) * 0.5 + 0.5;
      const waveShelf = smoothstep(0.28, 0.72, Math.sin((wv + 0.06) * twoPi * 9 + fineStrata * 0.85) * 0.5 + 0.5);
      const organicWave = waveBroad * 0.42 + waveMid * 0.34 + waveShelf * 0.24;

      // Drastically softened mineral pores (~70% softer than prior dimples, stretched along bedding)
      const pitZone = smoothstep(0.42, 0.82, macro * 0.5 + bedNoise * 0.5);
      const pitRaw = smoothstep(0.79, 0.95, pitField[idx]) * pitZone * 0.30;
      const microPore = smoothstep(0.82, 0.96, grain * 0.55 + pitField[idx] * 0.45) * 0.14;

      // Soft rose-terracotta, pale ochre, and subtle calcite mineral mottling
      const terracotta = smoothstep(0.56, 0.86, rose) * smoothstep(0.28, 0.74, macro);
      const ochreWash = smoothstep(0.50, 0.84, 1 - rose) * smoothstep(0.32, 0.80, bedNoise);
      const calciteBloom = smoothstep(0.66, 0.92, waveShelf * 0.5 + macro * 0.5);
      // Warm vertical rain-wash weathering streaks gently cutting across horizontal strata
      const vertWeather = smoothstep(0.54, 0.86, streakRaw) * (0.45 + 0.55 * (1 - waveShelf));

      // Balanced geological tone so 3D lighting + strata ledges sculpt the cliffs cleanly
      const tone = clamp01(
        0.48
        + (macro - 0.5) * 0.34
        + (bedNoise - 0.5) * 0.26
        + (organicWave - 0.5) * 0.26
        + (fineStrata - 0.5) * 0.18
        + (grain - 0.5) * 0.10
        - vertWeather * 0.08
        - pitRaw * 0.06
        - microPore * 0.03,
      );

      const li = ((tone * 255) | 0) * 3;
      let r = lut[li];
      let g = lut[li + 1];
      let b = lut[li + 2];

      if (terracotta > 0.01) {
        const w = terracotta * 0.22;
        r = lerp(r, 218, w);
        g = lerp(g, 168, w);
        b = lerp(b, 138, w);
      }
      if (ochreWash > 0.01) {
        const w = ochreWash * 0.22;
        r = lerp(r, 224, w);
        g = lerp(g, 186, w);
        b = lerp(b, 132, w);
      }
      if (calciteBloom > 0.01) {
        const w = calciteBloom * 0.20;
        r = lerp(r, 249, w);
        g = lerp(g, 240, w);
        b = lerp(b, 220, w);
      }
      if (vertWeather > 0.01) {
        const w = vertWeather * 0.18;
        r = lerp(r, 186, w);
        g = lerp(g, 152, w);
        b = lerp(b, 118, w);
      }
      // Very delicate warm umber tint inside tiny mineral micro-vugs
      const totalPit = clamp01(pitRaw + microPore * 0.5);
      if (totalPit > 0.01) {
        const w = totalPit * 0.11;
        r = lerp(r, 168, w);
        g = lerp(g, 138, w);
        b = lerp(b, 106, w);
      }

      aData[p] = clampByte(r);
      aData[p + 1] = clampByte(g);
      aData[p + 2] = clampByte(b);
      aData[p + 3] = 255;

      // Sculpted sedimentary bedding heightfield (zero dimpled clay craters!)
      const h = clamp01(
        0.52
        + (macro - 0.5) * 0.22
        + (bedNoise - 0.5) * 0.24
        + (organicWave - 0.5) * 0.28
        + (fineStrata - 0.5) * 0.18
        + (grain - 0.5) * 0.10
        - vertWeather * 0.05
        - pitRaw * 0.09
        - microPore * 0.04,
      );
      const hb = clampByte(h * 255);
      bData[p] = hb;
      bData[p + 1] = hb;
      bData[p + 2] = hb;
      bData[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Broad painterly mineral washes (very low alpha, organic ellipses)
  const rng = createRng(7013);
  for (let i = 0; i < 65; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 24 + rng() * 58;
    const ry = 8 + rng() * 20;
    const ang = (rng() - 0.5) * 0.28;
    const pick = rng();
    const color = pick < 0.45
      ? `rgba(250, 240, 220, ${(0.04 + rng() * 0.06).toFixed(3)})`
      : pick < 0.78
        ? `rgba(218, 174, 134, ${(0.04 + rng() * 0.06).toFixed(3)})`
        : `rgba(210, 158, 130, ${(0.03 + rng() * 0.05).toFixed(3)})`;
    drawWrapped(size, x, y, rx + 8, (ox, oy) => {
      aCtx.save();
      aCtx.translate(ox, oy);
      aCtx.rotate(ang);
      aCtx.fillStyle = color;
      aCtx.beginPath();
      aCtx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      aCtx.fill();
      aCtx.restore();
    });
  }

  // Subtle sunlit dry-brush travertine flecks & gentle mineral ledges
  aCtx.lineCap = 'round';
  bCtx.lineCap = 'round';
  for (let i = 0; i < 180; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 18 + rng() * 56;
    const lw = 0.9 + rng() * 2.2;
    const isLight = rng() > 0.46;
    const color = isLight
      ? `rgba(252, 244, 228, ${(0.04 + rng() * 0.07).toFixed(3)})`
      : `rgba(176, 144, 108, ${(0.035 + rng() * 0.055).toFixed(3)})`;
    const bCol = isLight ? 'rgba(210, 210, 210, 0.10)' : 'rgba(92, 92, 92, 0.10)';
    const dy0 = (rng() - 0.5) * 2.6;
    const dy1 = (rng() - 0.5) * 2.6;
    drawWrapped(size, x, y, len * 0.5 + 4, (ox, oy) => {
      aCtx.strokeStyle = color;
      aCtx.lineWidth = lw;
      aCtx.beginPath();
      aCtx.moveTo(ox - len * 0.5, oy + dy0);
      aCtx.lineTo(ox + len * 0.5, oy + dy1);
      aCtx.stroke();

      bCtx.strokeStyle = bCol;
      bCtx.lineWidth = lw * 1.1;
      bCtx.beginPath();
      bCtx.moveTo(ox - len * 0.5, oy + dy0);
      bCtx.lineTo(ox + len * 0.5, oy + dy1);
      bCtx.stroke();
    });
  }

  // Subtle painterly warm vertical weathering / rain-runoff streaks across strata
  for (let i = 0; i < 42; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const hLen = 64 + rng() * 140;
    const lw = 2.0 + rng() * 6.5;
    const dx = (rng() - 0.5) * 5;
    const isWarm = rng() > 0.35;
    const color = isWarm
      ? `rgba(182, 148, 112, ${(0.028 + rng() * 0.042).toFixed(3)})`
      : `rgba(248, 238, 218, ${(0.025 + rng() * 0.038).toFixed(3)})`;
    drawWrapped(size, x, y, hLen * 0.5 + 8, (ox, oy) => {
      aCtx.strokeStyle = color;
      aCtx.lineWidth = lw;
      aCtx.beginPath();
      aCtx.moveTo(ox, oy - hLen * 0.5);
      aCtx.lineTo(ox + dx, oy + hLen * 0.5);
      aCtx.stroke();
    });
  }

  // Faint, weathered geological joints (soft travertine micro-seams, never harsh brown cracks)
  const seamCount = 4;
  for (let f = 0; f < seamCount; f++) {
    let fx = rng() * size;
    let fy = rng() * size;
    const segs = 7 + Math.floor(rng() * 5);
    const baseAngle = Math.PI * 0.5 + (rng() - 0.5) * 0.9;
    const pts: Array<[number, number]> = [[fx, fy]];
    for (let s = 0; s < segs; s++) {
      const ang = baseAngle + (rng() - 0.5) * 0.6;
      const step = 12 + rng() * 18;
      fx += Math.cos(ang) * step;
      fy += Math.sin(ang) * step;
      pts.push([fx, fy]);
    }
    const width = 0.9 + rng() * 0.9;
    const drawSeam = (ctx: CanvasRenderingContext2D, stroke: string, lw: number, ox: number, oy: number) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(pts[0][0] + ox, pts[0][1] + oy);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0] + ox, pts[i][1] + oy);
      }
      ctx.stroke();
    };
    for (let oy = -size; oy <= size; oy += size) {
      for (let ox = -size; ox <= size; ox += size) {
        drawSeam(aCtx, 'rgba(250, 238, 214, 0.14)', width + 1.4, ox + 1.2, oy + 0.6);
        drawSeam(aCtx, 'rgba(154, 126, 94, 0.14)', width, ox, oy);
        drawSeam(bCtx, 'rgba(72, 72, 72, 0.24)', width + 1.0, ox, oy);
      }
    }
  }

  const heightFinal = extractHeightFromCanvas(bCtx, size);
  const normal = buildNormalMapFromHeight(heightFinal, size, 1.85);

  return {
    albedo: finalizeTexture(albedoCanvas, true, true),
    bump: finalizeTexture(bumpCanvas, false, true),
    normal,
  };
}

// ---------------------------------------------------------------------------
// 2. Meadow Trio (512x512): Albedo, Bump, Normal
// Sunlit painterly olive/emerald/sage coastal turf with clumped blade strokes,
// dappled sunlight variation, and wild chamomile/clover specks.
// ---------------------------------------------------------------------------
function generateMeadowSet(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
} {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = makeCanvas(size, size);
  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const aData = aImg.data;
  const bData = bImg.data;

  const macro = buildPeriodicFbm(size, size, 4, 4, 3, 0.54, 8111);
  const patch = buildPeriodicFbm(size, size, 10, 10, 2, 0.5, 9221);
  const fine = buildPeriodicFbm(size, size, 28, 28, 2, 0.48, 10331);
  const dapple = buildPeriodicFbm(size, size, 6, 6, 2, 0.5, 11443);

  const lut = buildStopLut([
    { t: 0.0, r: 62, g: 106, b: 58 },   // shaded coastal moss
    { t: 0.26, r: 82, g: 132, b: 64 },  // deep Mediterranean grass
    { t: 0.54, r: 109, g: 156, b: 76 }, // sunlit meadow sage-emerald
    { t: 0.78, r: 138, g: 174, b: 84 }, // warm golden-olive
    { t: 1.0, r: 168, g: 189, b: 98 },  // sun-kissed turf tips
  ]);

  for (let i = 0; i < size * size; i++) {
    const p = i * 4;
    const warmPatch = smoothstep(0.54, 0.86, macro[i] * 0.65 + dapple[i] * 0.35);
    const coolShadow = smoothstep(0.60, 0.90, 1 - dapple[i]);
    const t = clamp01(macro[i] * 0.42 + patch[i] * 0.34 + fine[i] * 0.24);
    const li = ((t * 255) | 0) * 3;
    let r = lut[li];
    let g = lut[li + 1];
    let b = lut[li + 2];

    if (warmPatch > 0.01) {
      r = lerp(r, 162, warmPatch * 0.22);
      g = lerp(g, 178, warmPatch * 0.16);
      b = lerp(b, 92, warmPatch * 0.12);
    }
    if (coolShadow > 0.01) {
      r = lerp(r, 54, coolShadow * 0.16);
      g = lerp(g, 96, coolShadow * 0.14);
      b = lerp(b, 62, coolShadow * 0.12);
    }

    aData[p] = clampByte(r);
    aData[p + 1] = clampByte(g);
    aData[p + 2] = clampByte(b);
    aData[p + 3] = 255;

    const h = clampByte(clamp01(0.28 + macro[i] * 0.20 + patch[i] * 0.24 + fine[i] * 0.22) * 255);
    bData[p] = h;
    bData[p + 1] = h;
    bData[p + 2] = h;
    bData[p + 3] = 255;
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Painterly clumped grass blade brush-strokes swaying in sea breeze
  const rng = createRng(12409);
  aCtx.lineCap = 'round';
  bCtx.lineCap = 'round';
  const clusterCount = 680;
  for (let c = 0; c < clusterCount; c++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const blades = 3 + Math.floor(rng() * 4);
    const windLean = 0.26 + (rng() - 0.5) * 0.42;
    const brightCluster = rng() > 0.44;
    const bladeSpecs: Array<{
      dbx: number;
      dby: number;
      txOff: number;
      tyOff: number;
      mxOff: number;
      myOff: number;
      aStyle: string;
      aWidth: number;
      bStyle: string;
      bWidth: number;
    }> = [];
    for (let b = 0; b < blades; b++) {
      const dbx = (rng() - 0.5) * 6.5;
      const dby = (rng() - 0.5) * 3.8;
      const len = 5.5 + rng() * 9.5;
      const lean = windLean + (b - blades * 0.5) * 0.14;
      const txOff = dbx + Math.sin(lean) * len;
      const tyOff = dby - Math.cos(lean) * len * 0.72;
      const mxOff = (dbx + txOff) * 0.5 + (rng() - 0.5) * 2.0;
      const myOff = (dby + tyOff) * 0.5 - 1.6;
      const rCol = brightCluster ? 146 + rng() * 46 : 68 + rng() * 36;
      const gCol = brightCluster ? 182 + rng() * 38 : 118 + rng() * 44;
      const bCol = brightCluster ? 84 + rng() * 30 : 54 + rng() * 24;
      bladeSpecs.push({
        dbx,
        dby,
        txOff,
        tyOff,
        mxOff,
        myOff,
        aStyle: `rgba(${clampByte(rCol)}, ${clampByte(gCol)}, ${clampByte(bCol)}, ${(0.42 + rng() * 0.34).toFixed(2)})`,
        aWidth: 1.1 + rng() * 1.1,
        bStyle: `rgba(232, 232, 232, ${(0.22 + rng() * 0.24).toFixed(2)})`,
        bWidth: 1.1 + rng() * 0.9,
      });
    }

    drawWrapped(size, cx, cy, 20, (ox, oy) => {
      aCtx.fillStyle = 'rgba(40, 76, 38, 0.14)';
      aCtx.beginPath();
      aCtx.ellipse(ox, oy + 1.2, 5.2, 2.6, 0, 0, Math.PI * 2);
      aCtx.fill();

      bCtx.fillStyle = 'rgba(72, 72, 72, 0.14)';
      bCtx.beginPath();
      bCtx.ellipse(ox, oy + 1.0, 4.6, 2.2, 0, 0, Math.PI * 2);
      bCtx.fill();

      for (let b = 0; b < bladeSpecs.length; b++) {
        const s = bladeSpecs[b];
        aCtx.strokeStyle = s.aStyle;
        aCtx.lineWidth = s.aWidth;
        aCtx.beginPath();
        aCtx.moveTo(ox + s.dbx, oy + s.dby);
        aCtx.quadraticCurveTo(ox + s.mxOff, oy + s.myOff, ox + s.txOff, oy + s.tyOff);
        aCtx.stroke();

        bCtx.strokeStyle = s.bStyle;
        bCtx.lineWidth = s.bWidth;
        bCtx.beginPath();
        bCtx.moveTo(ox + s.dbx, oy + s.dby);
        bCtx.quadraticCurveTo(ox + s.mxOff, oy + s.myOff, ox + s.txOff, oy + s.tyOff);
        bCtx.stroke();
      }
    });
  }

  // Sparse sunlit wild chamomile, clover patches & tiny meadow blossoms
  const speckCount = 210;
  for (let i = 0; i < speckCount; i++) {
    const sx = rng() * size;
    const sy = rng() * size;
    const pick = rng();
    const cloverRot = rng() * Math.PI * 2;
    const radius = pick < 0.78 ? 1.3 + rng() * 0.9 : 1.1 + rng() * 0.85;
    drawWrapped(size, sx, sy, 8, (ox, oy) => {
      if (pick < 0.44) {
        aCtx.fillStyle = 'rgba(116, 166, 86, 0.62)';
        for (let k = 0; k < 3; k++) {
          const ang = k * ((Math.PI * 2) / 3) + cloverRot;
          aCtx.beginPath();
          aCtx.arc(ox + Math.cos(ang) * 1.9, oy + Math.sin(ang) * 1.9, 1.45, 0, Math.PI * 2);
          aCtx.fill();
        }
      } else if (pick < 0.78) {
        // Wild chamomile daisy
        aCtx.fillStyle = 'rgba(250, 244, 224, 0.90)';
        for (let k = 0; k < 5; k++) {
          const ang = k * ((Math.PI * 2) / 5) + cloverRot;
          aCtx.beginPath();
          aCtx.arc(ox + Math.cos(ang) * radius * 0.85, oy + Math.sin(ang) * radius * 0.85, radius * 0.56, 0, Math.PI * 2);
          aCtx.fill();
        }
        aCtx.fillStyle = 'rgba(234, 188, 66, 0.94)';
        aCtx.beginPath();
        aCtx.arc(ox, oy, radius * 0.5, 0, Math.PI * 2);
        aCtx.fill();
      } else if (pick < 0.92) {
        aCtx.fillStyle = 'rgba(242, 204, 88, 0.84)';
        aCtx.beginPath();
        aCtx.arc(ox, oy, radius, 0, Math.PI * 2);
        aCtx.fill();
      } else {
        aCtx.fillStyle = 'rgba(182, 194, 228, 0.74)';
        aCtx.beginPath();
        aCtx.arc(ox, oy, radius, 0, Math.PI * 2);
        aCtx.fill();
      }
    });
  }

  const heightFinal = extractHeightFromCanvas(bCtx, size);
  const normal = buildNormalMapFromHeight(heightFinal, size, 2.2);

  return {
    albedo: finalizeTexture(albedoCanvas, true, true),
    bump: finalizeTexture(bumpCanvas, false, true),
    normal,
  };
}

// ---------------------------------------------------------------------------
// 3. Marble Trio (512x512): Albedo, Bump, Normal
// Warm ivory-alabaster temple stone with delicate veined patina and restrained,
// weathered mortar seams (0.22-0.32 opacity, never loud bathroom tile!).
// ---------------------------------------------------------------------------
function generateMarbleSet(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
  normal: THREE.CanvasTexture;
} {
  const size = 512;
  const { canvas: albedoCanvas, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = makeCanvas(size, size);
  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const aData = aImg.data;
  const bData = bImg.data;

  const rows = 6;
  const cols = 3;
  const rowH = size / rows;
  const colW = size / cols;

  const blockCount = rows * cols;
  const blockTone = new Float32Array(blockCount);
  const blockWarmth = new Float32Array(blockCount);
  const blockMortarAlpha = new Float32Array(blockCount);
  const blockPhase = new Float32Array(blockCount);
  const blockCos = new Float32Array(blockCount);
  const blockSin = new Float32Array(blockCount);
  const blockSeed = new Float32Array(blockCount);
  const blockBumpOff = new Float32Array(blockCount);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bi = r * cols + c;
      blockTone[bi] = (hash2i(c, r, 409) - 0.5) * 11;
      blockWarmth[bi] = (hash2i(c, r, 823) - 0.5) * 6;
      blockMortarAlpha[bi] = 0.22 + hash2i(c, r, 1013) * 0.10; // restrained 0.22-0.32
      blockPhase[bi] = hash2i(c, r, 1301) * Math.PI * 2;
      const ang = 0.45 + (hash2i(c, r, 1613) - 0.5) * 0.58;
      blockCos[bi] = Math.cos(ang);
      blockSin[bi] = Math.sin(ang);
      blockSeed[bi] = (r * 31 + c * 97 + 19) * 0.1;
      blockBumpOff[bi] = 0.62 + (hash2i(c, r, 2003) - 0.5) * 0.06;
    }
  }

  const warpNoise = buildPeriodicFbm(size, size, 5, 5, 3, 0.52, 14009);
  const veinNoise = buildPeriodicFbm(size, size, 8, 8, 3, 0.54, 15121);
  const patinaNoise = buildPeriodicFbm(size, size, 4, 4, 2, 0.5, 16231);
  const poreNoise = buildPeriodicFbm(size, size, 24, 24, 2, 0.48, 17341);

  const jointHalf = 1.15;
  const bevelWidth = 5.5;
  const invColW = 1 / colW;
  const invRowH = 1 / rowH;

  for (let y = 0; y < size; y++) {
    const rowIdx = Math.min(rows - 1, (y * invRowH) | 0);
    const localY = y - rowIdx * rowH;
    const rowShift = (rowIdx & 1) * (colW * 0.5);
    const bv = localY * invRowH;
    const distY = Math.min(localY, rowH - localY);
    const lipY = localY < bevelWidth + jointHalf && localY > jointHalf - 0.2
      ? 0.45
      : rowH - localY < bevelWidth + jointHalf && rowH - localY > jointHalf - 0.2
        ? -0.35
        : 0;
    const weatherRow = smoothstep(rowH * 0.72, rowH, localY) * 0.08;
    const rowBaseIdx = rowIdx * cols;

    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;

      const sx = (x + rowShift) % size;
      const colIdx = Math.min(cols - 1, (sx * invColW) | 0);
      const localX = sx - colIdx * colW;
      const bi = rowBaseIdx + colIdx;

      const distX = Math.min(localX, colW - localX);
      const edgeDist = distX < distY ? distX : distY;

      const pore = poreNoise[idx];
      const patina = patinaNoise[idx];
      const d = edgeDist + (pore - 0.5) * 1.1;
      const inMortar = smoothstep(jointHalf + 0.9, jointHalf - 0.5, d);
      const bevel = smoothstep(jointHalf, jointHalf + bevelWidth, d);

      const lipX = localX < bevelWidth + jointHalf && localX > jointHalf - 0.2
        ? 0.30
        : colW - localX < bevelWidth + jointHalf && colW - localX > jointHalf - 0.2
          ? -0.22
          : 0;
      const sunLip = lipY + lipX;

      const coord = localX * invColW * blockCos[bi] + bv * blockSin[bi];
      const w = (warpNoise[idx] - 0.5) * 1.45 + (veinNoise[idx] - 0.5) * 0.72;
      const primaryVein = smoothstep(0.14, 0.0, Math.abs(Math.sin((coord * 2.8 + w) * Math.PI + blockPhase[bi]))) * 0.52;
      const fineVein = smoothstep(0.055, 0.0, Math.abs(Math.sin((coord * 6.4 - w * 1.15) * Math.PI + blockSeed[bi]))) * 0.26;
      const vein = clamp01(primaryVein + fineVein) * (0.45 + 0.55 * patina);

      const weatherBand = weatherRow * (0.5 + 0.5 * pore);
      const tone = blockTone[bi];
      const warmth = blockWarmth[bi];
      const grain = (pore - 0.5) * 7 + (patina - 0.5) * 8;

      // Warm ivory-alabaster base
      let r = 244 + tone + warmth + grain;
      let g = 237 + tone + warmth * 0.5 + grain;
      let b = 224 + tone - warmth * 0.35 + grain;

      // Delicate warm dove-gold veining
      if (vein > 0.01) {
        r = lerp(r, 200, vein * 0.36);
        g = lerp(g, 187, vein * 0.36);
        b = lerp(b, 168, vein * 0.38);
      }

      const bevelMask = 1 - inMortar;
      r += sunLip * 7 * bevelMask;
      g += sunLip * 6 * bevelMask;
      b += sunLip * 5 * bevelMask;

      if (weatherBand > 0.01) {
        r = lerp(r, 214, weatherBand);
        g = lerp(g, 204, weatherBand);
        b = lerp(b, 186, weatherBand);
      }

      // Very restrained, delicate weathered mortar seams (0.22-0.32 opacity)
      if (inMortar > 0.01) {
        const mw = inMortar * blockMortarAlpha[bi];
        r = lerp(r, 174, mw);
        g = lerp(g, 161, mw);
        b = lerp(b, 142, mw);
      }

      aData[p] = clampByte(r);
      aData[p + 1] = clampByte(g);
      aData[p + 2] = clampByte(b);
      aData[p + 3] = 255;

      const h = clampByte(clamp01(
        0.38
        + blockBumpOff[bi] * 0.55 * bevel
        + (pore - 0.5) * 0.07
        + (patina - 0.5) * 0.05
        - vein * 0.04
        - inMortar * 0.22,
      ) * 255);
      bData[p] = h;
      bData[p + 1] = h;
      bData[p + 2] = h;
      bData[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Subtle alabaster age flecks & tiny weathered pores
  const rng = createRng(17419);
  for (let i = 0; i < 85; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rad = 0.8 + rng() * 2.0;
    const col = rng() > 0.45 ? 'rgba(196, 182, 160, 0.20)' : 'rgba(255, 251, 244, 0.26)';
    drawWrapped(size, cx, cy, rad + 2, (ox, oy) => {
      aCtx.fillStyle = col;
      aCtx.beginPath();
      aCtx.arc(ox, oy, rad, 0, Math.PI * 2);
      aCtx.fill();
      bCtx.fillStyle = 'rgba(142, 142, 142, 0.20)';
      bCtx.beginPath();
      bCtx.arc(ox, oy, rad, 0, Math.PI * 2);
      bCtx.fill();
    });
  }

  const heightFinal = extractHeightFromCanvas(bCtx, size);
  const normal = buildNormalMapFromHeight(heightFinal, size, 1.85);

  return {
    albedo: finalizeTexture(albedoCanvas, true, true),
    bump: finalizeTexture(bumpCanvas, false, true),
    normal,
  };
}

// ---------------------------------------------------------------------------
// 4. Brass (512x512)
// Brushed antique bronze/brass metallic grain with subtle patina sheen.
// ---------------------------------------------------------------------------
function generateBrassTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const streakWide = buildPeriodicFbm(size, size, 2, 32, 2, 0.55, 19121);
  const streakFine = buildPeriodicFbm(size, size, 4, 64, 1, 0.5, 20233);
  const patinaField = buildPeriodicFbm(size, size, 6, 10, 3, 0.5, 21341);

  for (let y = 0; y < size; y++) {
    const sheenPhase = (y / size) * Math.PI * 2 * 3;
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const idx = rowOff + x;
      const p = idx * 4;

      const brush = streakWide[idx] * 0.55 + streakFine[idx] * 0.45;
      const sheen = Math.sin(sheenPhase + (patinaField[idx] - 0.5) * 1.8) * 0.5 + 0.5;
      const lum = 0.74 + (brush - 0.5) * 0.42 + (sheen - 0.5) * 0.16;

      let r = 212 * lum;
      let g = 169 * lum;
      let b = 82 * lum;

      const highlight = smoothstep(0.65, 0.92, brush);
      r = lerp(r, 248, highlight * 0.36);
      g = lerp(g, 222, highlight * 0.36);
      b = lerp(b, 140, highlight * 0.34);

      const patina = smoothstep(0.68, 0.92, patinaField[idx]) * smoothstep(0.35, 0.72, 1 - brush);
      if (patina > 0.01) {
        r = lerp(r, 120, patina * 0.38);
        g = lerp(g, 114, patina * 0.32);
        b = lerp(b, 78, patina * 0.32);
      }

      data[p] = clampByte(r);
      data[p + 1] = clampByte(g);
      data[p + 2] = clampByte(b);
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  const rng = createRng(22453);
  for (let i = 0; i < 240; i++) {
    const y = rng() * size;
    const isBright = rng() > 0.45;
    ctx.strokeStyle = isBright
      ? `rgba(253, 235, 174, ${(0.05 + rng() * 0.08).toFixed(3)})`
      : `rgba(116, 86, 32, ${(0.04 + rng() * 0.07).toFixed(3)})`;
    ctx.lineWidth = 0.7 + rng() * 1.1;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  return finalizeTexture(canvas, true, true);
}

// ---------------------------------------------------------------------------
// 5. Wood (512x512)
// Rich varnished mahogany/cedar plank grain for gliders, docks & windmills.
// ---------------------------------------------------------------------------
function generateWoodTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const plankCount = 4;
  const plankH = size / plankCount;
  const warpNoise = buildPeriodicFbm(size, size, 3, 6, 3, 0.52, 23561);
  const fiberNoise = buildPeriodicFbm(size, size, 4, 64, 1, 0.5, 24673);
  const sheenNoise = buildPeriodicFbm(size, size, 4, 4, 2, 0.5, 25013);

  const plankBases: Array<[number, number, number]> = [
    [144, 78, 46],  // varnished mahogany-cedar
    [126, 66, 38],  // deep warm mahogany
    [156, 88, 52],  // sunlit cedar
    [118, 62, 36],  // rich oiled walnut-mahogany
  ];

  const knots = [
    { u: 0.34, v: 0.37, invRx: 1 / 0.072, invRy: 1 / 0.025, strength: 0.80 },
    { u: 0.72, v: 0.86, invRx: 1 / 0.060, invRy: 1 / 0.022, strength: 0.72 },
    { u: 0.14, v: 0.62, invRx: 1 / 0.052, invRy: 1 / 0.019, strength: 0.65 },
  ];

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const plankIdx = Math.min(plankCount - 1, (y / plankH) | 0);
    const localY = y - plankIdx * plankH;
    const seamDist = Math.min(localY, plankH - localY);
    const seamMask = smoothstep(3.0, 0.0, seamDist);
    const bevelLight = localY < 7.0 ? 0.08 : plankH - localY < 7.0 ? -0.09 : 0;
    const base = plankBases[plankIdx % plankBases.length];
    const pOffset = plankIdx * 1.9;
    const rowOff = y * size;

    const knDvSq: number[] = [];
    for (let k = 0; k < knots.length; k++) {
      const dv = wrapDelta(v - knots[k].v);
      knDvSq.push((dv * knots[k].invRy) ** 2);
    }

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = rowOff + x;
      const p = idx * 4;

      let knotRing = 0;
      let knotDark = 0;
      for (let k = 0; k < knots.length; k++) {
        if (knDvSq[k] >= 4.84) continue;
        const du = wrapDelta(u - knots[k].u);
        const ndSq = (du * knots[k].invRx) ** 2 + knDvSq[k];
        if (ndSq < 4.84) {
          const nd = Math.sqrt(ndSq);
          knotRing += (1 - nd * 0.4545) * 0.65 * knots[k].strength;
          const d = smoothstep(1.05, 0.08, nd) * 0.45 * knots[k].strength;
          if (d > knotDark) knotDark = d;
        }
      }

      const ringCoord = v * 28 + pOffset + (warpNoise[idx] - 0.5) * 4.2 + knotRing * 2.8;
      const grain = Math.sin(ringCoord * Math.PI) * 0.5 + 0.5;
      const sharpGrain = grain * (0.68 + 0.32 * grain);
      const fiber = (fiberNoise[idx] - 0.5) * 0.16;
      const varnish = (sheenNoise[idx] - 0.5) * 0.12;
      const shade = 0.78 + sharpGrain * 0.36 + fiber + varnish + bevelLight - knotDark;

      let r = base[0] * shade;
      let g = base[1] * shade;
      let b = base[2] * shade;

      const glow = smoothstep(0.66, 0.96, sharpGrain);
      r = lerp(r, 206, glow * 0.22);
      g = lerp(g, 132, glow * 0.16);
      b = lerp(b, 74, glow * 0.10);

      if (seamMask > 0.01) {
        const sw = seamMask * 0.72;
        r = lerp(r, 48, sw);
        g = lerp(g, 24, sw);
        b = lerp(b, 14, sw);
      }

      data[p] = clampByte(r);
      data[p + 1] = clampByte(g);
      data[p + 2] = clampByte(b);
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  // Subtle staggered plank butt-joints
  const jointPositions = [
    { row: 0, x: 336 },
    { row: 1, x: 148 },
    { row: 2, x: 408 },
    { row: 3, x: 224 },
  ];
  for (let i = 0; i < jointPositions.length; i++) {
    const j = jointPositions[i];
    const y0 = j.row * plankH;
    ctx.fillStyle = 'rgba(46, 22, 12, 0.65)';
    ctx.fillRect(j.x, y0, 2.2, plankH);
    ctx.fillStyle = 'rgba(220, 152, 94, 0.18)';
    ctx.fillRect(j.x + 2.2, y0, 1.8, plankH);
  }

  return finalizeTexture(canvas, true, true);
}

// ---------------------------------------------------------------------------
// 6. Sail Cloth (512x512)
// Crisp woven cream linen with fine slub & stitched sail panel seams.
// ---------------------------------------------------------------------------
function generateSailClothTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const slubField = buildPeriodicFbm(size, size, 12, 12, 2, 0.5, 25787);
  const threadField = buildPeriodicFbm(size, size, 64, 64, 1, 0.5, 26893);
  const foldWash = buildPeriodicFbm(size, size, 3, 5, 2, 0.5, 27409);

  const waveLUT = [0, 1, 0, -1];

  for (let y = 0; y < size; y++) {
    const panelWash = Math.sin((y / size) * Math.PI * 2) * 0.022;
    const cellY = y >> 1;
    const weftPhase = waveLUT[y & 3];
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const idx = rowOff + x;
      const p = idx * 4;

      const checker = ((x >> 1) + cellY) & 1;
      const warpPhase = waveLUT[x & 3];
      const weave = checker === 0
        ? 0.5 + (warpPhase - 0.5) * 0.22 - (weftPhase - 0.5) * 0.08
        : 0.5 + (weftPhase - 0.5) * 0.22 - (warpPhase - 0.5) * 0.08;

      const slub = (slubField[idx] - 0.5) * 0.08;
      const fold = (foldWash[idx] - 0.5) * 0.045;
      const f = 0.95 + (weave - 0.5) * 0.14 + slub + fold + panelWash;
      const threadVar = (threadField[idx] - 0.5) * 5;

      data[p] = clampByte(246 * f + threadVar);
      data[p + 1] = clampByte(236 * f + threadVar * 0.9);
      data[p + 2] = clampByte(214 * f + threadVar * 0.72);
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  // Crisp stitched sail panel seams
  const seamYs = [128, 384];
  for (let i = 0; i < seamYs.length; i++) {
    const sy = seamYs[i];
    ctx.fillStyle = 'rgba(182, 162, 130, 0.24)';
    ctx.fillRect(0, sy - 3, size, 6);
    ctx.fillStyle = 'rgba(255, 250, 238, 0.36)';
    ctx.fillRect(0, sy + 3, size, 2.2);

    ctx.strokeStyle = 'rgba(166, 138, 98, 0.52)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([6, 4.5]);
    ctx.beginPath();
    ctx.moveTo(0, sy - 7);
    ctx.lineTo(size, sy - 7);
    ctx.moveTo(0, sy + 7);
    ctx.lineTo(size, sy + 7);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(186, 166, 134, 0.18)';
  ctx.fillRect(253, 0, 5, size);
  ctx.strokeStyle = 'rgba(166, 138, 98, 0.44)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([6, 4.5]);
  ctx.beginPath();
  ctx.moveTo(248, 0);
  ctx.lineTo(248, size);
  ctx.moveTo(263, 0);
  ctx.lineTo(263, size);
  ctx.stroke();
  ctx.setLineDash([]);

  return finalizeTexture(canvas, true, true);
}

// ---------------------------------------------------------------------------
// 7. Terracotta Roof Tiles (512x512)
// Curved Mediterranean barrel tiles with warm terracotta, ochre & coral shifts,
// overlapping course shadow lips, and subtle valley moss/lichen.
// ---------------------------------------------------------------------------
function generateTerracottaTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const cols = 10;
  const rows = 8;
  const colW = size / cols;
  const rowH = size / rows;
  const invColW = 1 / colW;
  const invRowH = 1 / rowH;

  const tileCount = rows * cols;
  const tileR = new Float32Array(tileCount);
  const tileG = new Float32Array(tileCount);
  const tileB = new Float32Array(tileCount);
  const tileMoss = new Float32Array(tileCount);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ti = r * cols + c;
      const pick = hash2i(c, r, 3119);
      const vary = (hash2i(c, r, 4127) - 0.5) * 24;
      if (pick < 0.36) {
        // Classic sun-baked terracotta
        tileR[ti] = 198 + vary;
        tileG[ti] = 108 + vary * 0.65;
        tileB[ti] = 74 + vary * 0.45;
      } else if (pick < 0.70) {
        // Warm ochre-clay barrel tile
        tileR[ti] = 212 + vary;
        tileG[ti] = 128 + vary * 0.68;
        tileB[ti] = 84 + vary * 0.48;
      } else {
        // Faded coral-rose aged tile
        tileR[ti] = 186 + vary;
        tileG[ti] = 98 + vary * 0.6;
        tileB[ti] = 78 + vary * 0.52;
      }
      tileMoss[ti] = hash2i(c, r, 5231);
    }
  }

  const clayGrain = buildPeriodicFbm(size, size, 16, 16, 2, 0.5, 29123);
  const weatherField = buildPeriodicFbm(size, size, 5, 5, 3, 0.52, 30241);

  for (let y = 0; y < size; y++) {
    const rowIdx = Math.min(rows - 1, (y * invRowH) | 0);
    const lv = (y - rowIdx * rowH) * invRowH; // 0 = top of tile, 1 = overlapping lip
    const rowShift = (rowIdx & 1) * (colW * 0.5);
    const lipShadow = smoothstep(0.16, 0.0, lv); // shadow cast by overlapping course above
    const bottomLip = smoothstep(0.86, 0.99, lv); // rounded lower nose thickness
    const rowEdgeDark = smoothstep(0.95, 1.0, lv);
    const rowBase = rowIdx * cols;

    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;

      const sx = (x + rowShift) % size;
      const colIdx = Math.min(cols - 1, (sx * invColW) | 0);
      const lu = (sx - colIdx * colW) * invColW;
      const ti = rowBase + colIdx;

      // Cylindrical barrel profile: ridge peak at 0.48, valleys near 0 and 1
      const arch = Math.sin(lu * Math.PI);
      const ridgeShade = 0.68 + arch * 0.40;
      const sideSun = (0.5 - lu) * 0.14; // warm oblique directional glaze
      const valleyMask = smoothstep(0.24, 0.0, Math.min(lu, 1 - lu));

      const grain = (clayGrain[idx] - 0.5) * 16;
      const weather = weatherField[idx];
      const shade = ridgeShade + sideSun - lipShadow * 0.24 + bottomLip * 0.07 - rowEdgeDark * 0.20;

      let r = tileR[ti] * shade + grain;
      let g = tileG[ti] * shade + grain * 0.72;
      let b = tileB[ti] * shade + grain * 0.58;

      // Chalky sun-bleached top glaze on high barrel ridges
      const glaze = smoothstep(0.76, 0.98, arch) * smoothstep(0.45, 0.85, weather);
      if (glaze > 0.01) {
        r = lerp(r, 232, glaze * 0.22);
        g = lerp(g, 162, glaze * 0.20);
        b = lerp(b, 120, glaze * 0.18);
      }

      // Subtle dry moss/lichen tucked into tile valleys & overlap crevices
      const mossMask = clamp01(
        (valleyMask * 0.78 + lipShadow * 0.55)
        * smoothstep(0.46, 0.82, weather * 0.7 + tileMoss[ti] * 0.3),
      );
      if (mossMask > 0.01) {
        const mw = mossMask * 0.38;
        r = lerp(r, 118, mw);
        g = lerp(g, 124, mw);
        b = lerp(b, 78, mw);
      }

      data[p] = clampByte(r);
      data[p + 1] = clampByte(g);
      data[p + 2] = clampByte(b);
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true, true);
}

// ---------------------------------------------------------------------------
// 8. Plaster / Lime-Wash Stucco (512x512)
// Sun-bleached Mediterranean whitewashed cottage wall with warm trowel sweeps.
// ---------------------------------------------------------------------------
function generatePlasterTexture(): THREE.CanvasTexture {
  const size = 512;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const macro = buildPeriodicFbm(size, size, 3, 3, 3, 0.54, 31333);
  const trowel = buildPeriodicFbm(size, size, 6, 8, 2, 0.5, 32441);
  const sand = buildPeriodicFbm(size, size, 32, 32, 2, 0.48, 33557);

  for (let i = 0; i < size * size; i++) {
    const p = i * 4;
    const m = macro[i];
    const t = trowel[i];
    const s = sand[i];

    const warmth = smoothstep(0.32, 0.84, m);
    const grain = (s - 0.5) * 9;
    const sweep = (t - 0.5) * 10;

    let r = 244 + sweep * 0.8 + grain;
    let g = 238 + sweep * 0.78 + grain * 0.94;
    let b = 226 + sweep * 0.68 + grain * 0.86;

    // Gentle sunlit sand/ivory lime-wash mottling
    if (warmth > 0.01) {
      r = lerp(r, 236, warmth * 0.28);
      g = lerp(g, 224, warmth * 0.30);
      b = lerp(b, 202, warmth * 0.34);
    }

    data[p] = clampByte(r);
    data[p + 1] = clampByte(g);
    data[p + 2] = clampByte(b);
    data[p + 3] = 255;
  }

  ctx.putImageData(img, 0, 0);

  // Soft curved mason trowel arcs
  const rng = createRng(34679);
  ctx.lineCap = 'round';
  for (let i = 0; i < 120; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rad = 18 + rng() * 38;
    const start = rng() * Math.PI * 2;
    const span = 0.7 + rng() * 1.1;
    const isLight = rng() > 0.48;
    const stroke = isLight
      ? `rgba(255, 252, 244, ${(0.08 + rng() * 0.12).toFixed(3)})`
      : `rgba(206, 194, 174, ${(0.06 + rng() * 0.09).toFixed(3)})`;
    const lw = 2.0 + rng() * 4.5;
    drawWrapped(size, cx, cy, rad + 8, (ox, oy) => {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.arc(ox, oy, rad, start, start + span);
      ctx.stroke();
    });
  }

  // Subtle sunlit lime-grain mineral specks
  for (let i = 0; i < 180; i++) {
    const sx = rng() * size;
    const sy = rng() * size;
    const rad = 0.5 + rng() * 1.1;
    const col = rng() > 0.4 ? 'rgba(198, 184, 162, 0.18)' : 'rgba(255, 252, 246, 0.28)';
    drawWrapped(size, sx, sy, rad + 2, (ox, oy) => {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(ox, oy, rad, 0, Math.PI * 2);
      ctx.fill();
    });
  }

  return finalizeTexture(canvas, true, true);
}

// ---------------------------------------------------------------------------
// 9. Foliage Leaf Card (256x256)
// Crisp painted botanical foliage spray cluster on transparent alpha cutout,
// warm white-sage base so material color/instanceColor tints vividly.
// ---------------------------------------------------------------------------
function generateLeafCardTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  ctx.clearRect(0, 0, size, size);

  const rng = createRng(41057);
  const cx = size * 0.5;
  const cy = size * 0.54;

  // Delicate branching twigs holding the spray together
  const twigs: Array<{ x0: number; y0: number; cx: number; cy: number; x1: number; y1: number }> = [
    { x0: cx, y0: size - 22, cx: cx - 6, cy: cy + 28, x1: cx + 4, y1: 36 },
    { x0: cx - 3, y0: cy + 36, cx: cx - 34, cy: cy + 16, x1: cx - 72, y1: cy - 18 },
    { x0: cx, y0: cy + 24, cx: cx + 38, cy: cy + 10, x1: cx + 76, y1: cy - 22 },
    { x0: cx + 1, y0: cy - 8, cx: cx - 28, cy: cy - 28, x1: cx - 54, y1: cy - 68 },
    { x0: cx + 2, y0: cy - 12, cx: cx + 30, cy: cy - 32, x1: cx + 56, y1: cy - 64 },
  ];

  ctx.strokeStyle = 'rgba(182, 178, 162, 0.92)';
  ctx.lineCap = 'round';
  for (let i = 0; i < twigs.length; i++) {
    const t = twigs[i];
    ctx.lineWidth = i === 0 ? 4.2 : 2.6;
    ctx.beginPath();
    ctx.moveTo(t.x0, t.y0);
    ctx.quadraticCurveTo(t.cx, t.cy, t.x1, t.y1);
    ctx.stroke();
  }

  const paintLeaf = (
    x: number,
    y: number,
    angle: number,
    len: number,
    wid: number,
    tone: number,
  ) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);

    // Neutral warm white-sage base so tinting with olive/emerald/blossom stays clean
    const baseR = clampByte(lerp(186, 250, tone));
    const baseG = clampByte(lerp(192, 253, tone));
    const baseB = clampByte(lerp(178, 240, tone));
    const tipR = clampByte(lerp(202, 255, tone));
    const tipG = clampByte(lerp(208, 255, tone));
    const tipB = clampByte(lerp(194, 246, tone));

    const grad = ctx.createLinearGradient(0, 0, len, 0);
    grad.addColorStop(0, `rgb(${baseR - 14}, ${baseG - 12}, ${baseB - 14})`);
    grad.addColorStop(0.55, `rgb(${baseR}, ${baseG}, ${baseB})`);
    grad.addColorStop(1, `rgb(${tipR}, ${tipG}, ${tipB})`);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.bezierCurveTo(len * 0.28, -wid, len * 0.72, -wid * 0.85, len, 0);
    ctx.bezierCurveTo(len * 0.72, wid * 0.85, len * 0.28, wid, 0, 0);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Subtle midrib vein
    ctx.strokeStyle = `rgba(255, 255, 246, ${(0.28 + tone * 0.26).toFixed(2)})`;
    ctx.lineWidth = Math.max(0.8, wid * 0.08);
    ctx.beginPath();
    ctx.moveTo(len * 0.06, 0);
    ctx.lineTo(len * 0.84, 0);
    ctx.stroke();

    ctx.restore();
  };

  interface LeafSpec {
    x: number;
    y: number;
    angle: number;
    len: number;
    wid: number;
    tone: number;
  }

  const leaves: LeafSpec[] = [];
  // Dense organic rosette filling the central card while leaving generous alpha padding
  const ringSpecs = [
    { count: 14, rMin: 18, rMax: 58, lenMin: 34, lenMax: 48, widMin: 13, widMax: 20, toneMin: 0.12, toneMax: 0.45 },
    { count: 16, rMin: 10, rMax: 46, lenMin: 28, lenMax: 44, widMin: 11, widMax: 18, toneMin: 0.35, toneMax: 0.75 },
    { count: 10, rMin: 4, rMax: 32, lenMin: 24, lenMax: 36, widMin: 10, widMax: 15, toneMin: 0.65, toneMax: 0.96 },
  ];

  for (let ri = 0; ri < ringSpecs.length; ri++) {
    const rs = ringSpecs[ri];
    for (let i = 0; i < rs.count; i++) {
      const a = (i / rs.count) * Math.PI * 2 + (rng() - 0.5) * 0.45;
      const dist = rs.rMin + rng() * (rs.rMax - rs.rMin);
      const lx = cx + Math.cos(a) * dist * 0.92;
      const ly = cy - 10 + Math.sin(a) * dist * 0.86;
      const len = rs.lenMin + rng() * (rs.lenMax - rs.lenMin);
      const wid = rs.widMin + rng() * (rs.widMax - rs.widMin);
      // Point leaves outward from spray center with slight botanical curl
      const leafAng = a + (rng() - 0.5) * 0.55;
      const tone = rs.toneMin + rng() * (rs.toneMax - rs.toneMin);
      leaves.push({ x: lx, y: ly, angle: leafAng, len, wid, tone });
    }
  }

  for (let i = 0; i < leaves.length; i++) {
    const l = leaves[i];
    paintLeaf(l.x, l.y, l.angle, l.len, l.wid, l.tone);
  }

  // Paint delicate outer silhouette fronds strictly inside safe border margin
  const frondAngles = [-2.35, -1.9, -1.57, -1.18, -0.78, -0.35, 0.28, 2.78];
  for (let i = 0; i < frondAngles.length; i++) {
    const fa = frondAngles[i] + (rng() - 0.5) * 0.14;
    const fx = cx + Math.cos(fa) * 34;
    const fy = cy - 10 + Math.sin(fa) * 30;
    paintLeaf(fx, fy, fa, 40 + rng() * 14, 12 + rng() * 5, 0.72 + rng() * 0.26);
  }

  return finalizeTexture(canvas, true, false);
}

// ---------------------------------------------------------------------------
// 10. Propeller Motion-Blur Arc (256x256)
// Radial motion-blurred 2-blade spinning propeller with smooth feathered
// crescent blur streaks radiating from a warm metallic brass hub.
// ---------------------------------------------------------------------------
function generatePropBlurTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const half = (size - 1) * 0.5;
  const invHalf = 1 / half;
  const twoPi = Math.PI * 2;

  for (let y = 0; y < size; y++) {
    const dy = (y - half) * invHalf;
    const dySq = dy * dy;
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const dx = (x - half) * invHalf;
      const rSq = dx * dx + dySq;
      const p = (rowOff + x) * 4;

      if (rSq >= 0.99) {
        data[p] = 240;
        data[p + 1] = 216;
        data[p + 2] = 176;
        data[p + 3] = 0;
        continue;
      }

      const r = Math.sqrt(rSq);
      const angle = Math.atan2(dy, dx);

      // 2-blade periodic angle folded into [0, PI)
      const bladePhase = ((angle % Math.PI) + Math.PI) % Math.PI;
      // Asymmetric motion-blur crescent: crisp leading edge, long feathered trailing wake
      const distNorm = bladePhase / Math.PI;
      const lead = smoothstep(0.0, 0.08, distNorm);
      const trail = Math.exp(-Math.pow(Math.max(0, distNorm - 0.06), 1.35) * 8.2);
      const sweepArc = lead * trail;

      // Subtle opposite-side counter-blur feather so the blade reads as blazing fast
      const backTail = Math.exp(-Math.pow((1 - distNorm) * 4.5, 2)) * 0.30;

      // Faint high-RPM motion disk shimmer connecting the two crescent streaks
      const rpmRing = Math.exp(-Math.pow((r - 0.72) / 0.22, 2)) * 0.075;
      const tipArc = Math.exp(-Math.pow((r - 0.88) / 0.045, 2)) * (0.28 + 0.72 * sweepArc);

      // Radial chord envelope: blades widen mid-span then taper cleanly near tip
      const radialInner = smoothstep(0.11, 0.23, r);
      const radialOuter = smoothstep(0.96, 0.84, r);
      const radialSpan = radialInner * radialOuter;

      // Fine concentric speed-streak striations
      const striation = 0.84 + 0.16 * Math.sin(r * twoPi * 11);

      // Central brass spinner hub
      const hubMask = smoothstep(0.165, 0.125, r);
      const hubHighlight = smoothstep(0.14, 0.0, Math.sqrt((dx + 0.03) ** 2 + (dy + 0.035) ** 2));

      const bladeAlpha = clamp01((sweepArc + backTail) * radialSpan * striation * 0.86 + tipArc * radialOuter * 0.52 + rpmRing * radialSpan);
      const alpha = clamp01(Math.max(bladeAlpha, hubMask));

      // Warm varnished wood core transitioning to sunlit golden-ivory tip streaks
      const tipMix = smoothstep(0.76, 0.91, r);
      const coreR = lerp(196, 250, tipMix);
      const coreG = lerp(152, 224, tipMix);
      const coreB = lerp(98, 168, tipMix);

      const hubR = lerp(164, 246, hubHighlight);
      const hubG = lerp(124, 214, hubHighlight);
      const hubB = lerp(56, 128, hubHighlight);

      const outR = lerp(coreR, hubR, hubMask);
      const outG = lerp(coreG, hubG, hubMask);
      const outB = lerp(coreB, hubB, hubMask);

      data[p] = clampByte(outR);
      data[p + 1] = clampByte(outG);
      data[p + 2] = clampByte(outB);
      data[p + 3] = clampByte(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true, false);
}

// ---------------------------------------------------------------------------
// 11. Glow Sprite (128x128)
// Soft organic circular Gaussian bokeh glow (zero cross-star artifacts).
// ---------------------------------------------------------------------------
function generateGlowSprite(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = (size - 1) * 0.5;
  const invHalf = 1 / half;

  for (let y = 0; y < size; y++) {
    const dy = (y - half) * invHalf;
    const dySq = dy * dy;
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const dx = (x - half) * invHalf;
      const rSq = dx * dx + dySq;
      const p = (rowOff + x) * 4;

      if (rSq >= 1) {
        data[p] = 255;
        data[p + 1] = 252;
        data[p + 2] = 244;
        data[p + 3] = 0;
        continue;
      }

      const r = Math.sqrt(rSq);
      const core = Math.exp(-rSq * 10.5) * 0.68;
      const bokeh = Math.exp(-rSq * 3.4) * 0.48;
      const softVeil = Math.exp(-rSq * 1.9) * 0.14;
      const edgeFade = smoothstep(1.0, 0.72, r);
      const alpha = clamp01((core + bokeh + softVeil) * edgeFade);
      const coreWhite = smoothstep(0.45, 0.0, r);

      data[p] = 255;
      data[p + 1] = clampByte(lerp(246, 255, coreWhite));
      data[p + 2] = clampByte(lerp(228, 255, coreWhite));
      data[p + 3] = clampByte(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true, false);
}

// ---------------------------------------------------------------------------
// 12. Ring Sprite (128x128)
// Delicate thin feathered concentric brass-halo ring.
// ---------------------------------------------------------------------------
function generateRingSprite(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = (size - 1) * 0.5;
  const invHalf = 1 / half;
  const invMainCore = -1 / (2 * 0.017 * 0.017);
  const invMainGlow = -1 / (2 * 0.068 * 0.068);
  const invEcho = -1 / (2 * 0.013 * 0.013);

  for (let y = 0; y < size; y++) {
    const dy = (y - half) * invHalf;
    const dySq = dy * dy;
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const dx = (x - half) * invHalf;
      const rSq = dx * dx + dySq;
      const p = (rowOff + x) * 4;

      if (rSq >= 1) {
        data[p] = 255;
        data[p + 1] = 236;
        data[p + 2] = 194;
        data[p + 3] = 0;
        continue;
      }

      const r = Math.sqrt(rSq);
      const dMain = r - 0.70;
      const dMainSq = dMain * dMain;
      const mainCore = Math.exp(dMainSq * invMainCore);
      const mainGlow = Math.exp(dMainSq * invMainGlow) * 0.34;
      const dEcho = r - 0.84;
      const echo = Math.exp(dEcho * dEcho * invEcho) * 0.24;

      const fade = smoothstep(0.98, 0.88, r) * smoothstep(0.36, 0.54, r);
      const alpha = clamp01((mainCore + mainGlow + echo) * fade);

      data[p] = 255;
      data[p + 1] = clampByte(lerp(222, 248, mainCore));
      data[p + 2] = clampByte(lerp(168, 224, mainCore));
      data[p + 3] = clampByte(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true, false);
}

// ---------------------------------------------------------------------------
// 13. Streak Sprite (256x64)
// Ultra-feathered tapered wind-wisp ribbon streak.
// ---------------------------------------------------------------------------
function generateStreakSprite(): THREE.CanvasTexture {
  const width = 256;
  const height = 64;
  const { canvas, ctx } = makeCanvas(width, height);
  const img = ctx.createImageData(width, height);
  const data = img.data;

  const alongArr = new Float32Array(width);
  const invHalfThickSqArr = new Float32Array(width);
  const coreEnvArr = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const u = x / (width - 1);
    const envTail = smoothstep(0.0, 0.62, u);
    const envHead = smoothstep(1.0, 0.76, u);
    const edgeU = smoothstep(0.0, 0.06, u) * smoothstep(1.0, 0.94, u);
    alongArr[x] = Math.pow(envTail, 1.55) * envHead * edgeU * 0.78;
    coreEnvArr[x] = Math.pow(envTail, 1.15) * envHead * edgeU * 0.44;
    const halfThick = 0.09 + 0.34 * smoothstep(0.0, 0.56, u) * smoothstep(1.0, 0.68, u);
    invHalfThickSqArr[x] = -3.4 / (halfThick * halfThick);
  }

  for (let y = 0; y < height; y++) {
    const ny = (y / (height - 1)) * 2 - 1;
    const nySq = ny * ny;
    const edgeY = smoothstep(1.0, 0.72, Math.abs(ny));
    const coreY = Math.exp(-nySq * 44.0) * edgeY;
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const p = (rowOff + x) * 4;
      const cross = Math.exp(nySq * invHalfThickSqArr[x]) * edgeY;
      const alpha = clamp01(alongArr[x] * cross + coreEnvArr[x] * coreY);
      data[p] = 255;
      data[p + 1] = 254;
      data[p + 2] = 248;
      data[p + 3] = clampByte(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true, false);
}

// ---------------------------------------------------------------------------
// 14. Leaf Sprite (128x128)
// Crisp painted Mediterranean olive-leaf / blossom petal silhouette sprite.
// ---------------------------------------------------------------------------
function generateLeafSprite(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size * 0.5, size * 0.5);
  ctx.rotate(-0.42);

  // Tapered stem
  ctx.strokeStyle = 'rgba(222, 216, 200, 0.95)';
  ctx.lineWidth = 3.0;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-46, 2);
  ctx.quadraticCurveTo(-36, 1, -28, 0);
  ctx.stroke();

  const buildLeafPath = () => {
    ctx.beginPath();
    ctx.moveTo(-34, 0);
    ctx.bezierCurveTo(-18, -26, 18, -23, 44, -2);
    ctx.bezierCurveTo(18, 21, -16, 24, -34, 0);
    ctx.closePath();
  };

  buildLeafPath();
  const grad = ctx.createLinearGradient(-34, -24, 42, 22);
  grad.addColorStop(0.0, 'rgba(232, 228, 218, 1)');
  grad.addColorStop(0.38, 'rgba(255, 255, 250, 1)');
  grad.addColorStop(0.75, 'rgba(244, 240, 230, 1)');
  grad.addColorStop(1.0, 'rgba(224, 220, 208, 1)');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.save();
  buildLeafPath();
  ctx.clip();

  const sheen = ctx.createLinearGradient(0, -24, 0, 24);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.36)');
  sheen.addColorStop(0.48, 'rgba(255, 255, 255, 0.08)');
  sheen.addColorStop(0.52, 'rgba(182, 178, 166, 0.14)');
  sheen.addColorStop(1, 'rgba(165, 162, 150, 0.22)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-50, -32, 100, 64);

  // Midrib vein
  ctx.strokeStyle = 'rgba(205, 200, 188, 0.65)';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(-34, 0);
  ctx.quadraticCurveTo(4, -3.2, 42, -2);
  ctx.stroke();

  // Subtle lateral veins
  ctx.strokeStyle = 'rgba(208, 204, 194, 0.42)';
  ctx.lineWidth = 1.1;
  const veinX = [-18, -5, 8, 21];
  for (let i = 0; i < veinX.length; i++) {
    const vx = veinX[i];
    ctx.beginPath();
    ctx.moveTo(vx, -1.5);
    ctx.quadraticCurveTo(vx + 7, -8, vx + 13, -12.5);
    ctx.moveTo(vx, -1.0);
    ctx.quadraticCurveTo(vx + 6, 7, vx + 12, 11.5);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
  return finalizeTexture(canvas, true, false);
}

export function createTextureSet(): TextureSet {
  const limestoneSet = generateLimestoneSet();
  const meadowSet = generateMeadowSet();
  const marbleSet = generateMarbleSet();
  const brass = generateBrassTexture();
  const wood = generateWoodTexture();
  const sailCloth = generateSailClothTexture();
  const terracotta = generateTerracottaTexture();
  const plaster = generatePlasterTexture();
  const leafCard = generateLeafCardTexture();
  const propBlur = generatePropBlurTexture();
  const glowSprite = generateGlowSprite();
  const ringSprite = generateRingSprite();
  const streakSprite = generateStreakSprite();
  const leafSprite = generateLeafSprite();

  const all: THREE.CanvasTexture[] = [
    limestoneSet.albedo,
    limestoneSet.bump,
    limestoneSet.normal,
    meadowSet.albedo,
    meadowSet.bump,
    meadowSet.normal,
    marbleSet.albedo,
    marbleSet.bump,
    marbleSet.normal,
    brass,
    wood,
    sailCloth,
    terracotta,
    plaster,
    leafCard,
    propBlur,
    glowSprite,
    ringSprite,
    streakSprite,
    leafSprite,
  ];

  const setAnisotropy = (anisotropy: number): void => {
    const clamped = Math.max(1, Math.min(16, Math.floor(anisotropy)));
    for (let i = 0; i < all.length; i++) {
      if (all[i].anisotropy !== clamped) {
        all[i].anisotropy = clamped;
        all[i].needsUpdate = true;
      }
    }
  };

  return {
    limestone: limestoneSet.albedo,
    limestoneBump: limestoneSet.bump,
    limestoneNormal: limestoneSet.normal,
    meadow: meadowSet.albedo,
    meadowBump: meadowSet.bump,
    meadowNormal: meadowSet.normal,
    marble: marbleSet.albedo,
    marbleBump: marbleSet.bump,
    marbleNormal: marbleSet.normal,
    brass,
    wood,
    sailCloth,
    terracotta,
    plaster,
    leafCard,
    propBlur,
    glowSprite,
    ringSprite,
    streakSprite,
    leafSprite,
    setAnisotropy,
    dispose: () => {
      for (let i = 0; i < all.length; i++) {
        all[i].dispose();
      }
    },
  };
}
