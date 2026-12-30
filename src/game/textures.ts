import * as THREE from 'three';

export interface TextureSet {
  limestone: THREE.CanvasTexture;
  limestoneBump: THREE.CanvasTexture;
  meadow: THREE.CanvasTexture;
  meadowBump: THREE.CanvasTexture;
  marble: THREE.CanvasTexture;
  marbleBump: THREE.CanvasTexture;
  brass: THREE.CanvasTexture;
  wood: THREE.CanvasTexture;
  sailCloth: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  ringSprite: THREE.CanvasTexture;
  streakSprite: THREE.CanvasTexture;
  leafSprite: THREE.CanvasTexture;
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
// 1. Limestone & Limestone Bump (256x256)
// Warm sunlit Mediterranean travertine strata, bedding crevices, pitting, cracks.
// ---------------------------------------------------------------------------
function generateLimestonePair(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 256;
  const { canvas: albedoCanvas, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = makeCanvas(size, size);
  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const aData = aImg.data;
  const bData = bImg.data;

  // Seamless periodic fields
  const warpField = buildPeriodicFbm(size, size, 3, 6, 2, 0.5, 1103);
  const strataField = buildPeriodicFbm(size, size, 2, 20, 3, 0.52, 2207);
  const detailField = buildPeriodicFbm(size, size, 10, 10, 2, 0.5, 3313);
  const pitField = buildPeriodicFbm(size, size, 18, 32, 2, 0.5, 5507);

  const lut = buildStopLut([
    { t: 0.0, r: 162, g: 124, b: 86 },  // recessed warm umber seam
    { t: 0.22, r: 196, g: 158, b: 114 }, // honey ochre band
    { t: 0.45, r: 222, g: 193, b: 150 }, // warm travertine mid
    { t: 0.68, r: 236, g: 213, b: 176 }, // sunlit limestone buff
    { t: 0.85, r: 244, g: 227, b: 197 }, // pale calcite layer
    { t: 1.0, r: 250, g: 239, b: 216 },  // chalky sun highlight
  ]);

  // Precompute 1D periodic sedimentary profile LUT (512 samples)
  const lutLen = 512;
  const rng = createRng(7013);
  const beddingCount = 10;
  const beddingY: number[] = [];
  const beddingStrength: number[] = [];
  for (let i = 0; i < beddingCount; i++) {
    beddingY.push(((i + 0.22 + rng() * 0.56) / beddingCount) % 1);
    beddingStrength.push(0.45 + rng() * 0.55);
  }
  const bandALut = new Float32Array(lutLen);
  const bandBLut = new Float32Array(lutLen);
  const terraLut = new Float32Array(lutLen);
  const creviceLut = new Float32Array(lutLen);
  const lipLut = new Float32Array(lutLen);
  for (let i = 0; i < lutLen; i++) {
    const v = i / lutLen;
    bandALut[i] = Math.sin(v * Math.PI * 2 * 6) * 0.5 + 0.5;
    bandBLut[i] = Math.sin(v * Math.PI * 2 * 14 + 1.3) * 0.5 + 0.5;
    terraLut[i] = smoothstep(0.55, 0.88, Math.sin(v * Math.PI * 2 * 3 + 0.7) * 0.5 + 0.5);
    let crev = 0;
    let lip = 0;
    for (let b = 0; b < beddingCount; b++) {
      let dy = v - beddingY[b];
      if (dy > 0.5) dy -= 1;
      if (dy < -0.5) dy += 1;
      const absD = Math.abs(dy);
      const width = 0.011;
      if (absD < width) {
        const g = 1 - absD / width;
        const c = g * g * beddingStrength[b];
        if (c > crev) crev = c;
      } else if (dy > 0 && dy < width * 2.4) {
        const l = (1 - (dy - width) / (width * 1.4)) * 0.35 * beddingStrength[b];
        if (l > lip) lip = l;
      }
    }
    creviceLut[i] = crev;
    lipLut[i] = lip;
  }

  for (let i = 0; i < size * size; i++) {
    const y = (i / size) | 0;
    const v = y / size;
    const p = i * 4;

    const warp = (warpField[i] - 0.5) * 0.055;
    const vwIdx = ((((v + warp) % 1) + 1) % 1 * lutLen) | 0;

    const bandA = bandALut[vwIdx];
    const bandB = bandBLut[vwIdx];
    const bandC = strataField[i];
    const detail = detailField[i];
    const crevice = creviceLut[vwIdx];
    const upperLip = lipLut[vwIdx];

    // Travertine erosion pitting concentrated in softer middle strata
    const pitRaw = smoothstep(0.68, 0.86, pitField[i]) * smoothstep(0.34, 0.72, bandB) * (0.45 + 0.55 * detail);
    const terracotta = terraLut[vwIdx] * smoothstep(0.35, 0.75, detail);

    const tone = clamp01(
      bandC * 0.54 + bandA * 0.28 + bandB * 0.18
      + (detail - 0.5) * 0.24
      + upperLip * 0.18
      - crevice * 0.56
      - pitRaw * 0.34,
    );

    const li = ((tone * 255) | 0) * 3;
    let r = lut[li];
    let g = lut[li + 1];
    let bl = lut[li + 2];

    // Warm terracotta mineral blush
    if (terracotta > 0.01) {
      const w = terracotta * 0.22;
      r = lerp(r, 206, w);
      g = lerp(g, 146, w);
      bl = lerp(bl, 108, w);
    }
    // Warm burnt umber shading inside crevices and pits
    if (crevice > 0.01) {
      const w = crevice * 0.52;
      r = lerp(r, 118, w);
      g = lerp(g, 88, w);
      bl = lerp(bl, 60, w);
    }
    if (pitRaw > 0.01) {
      const w = pitRaw * 0.45;
      r = lerp(r, 134, w);
      g = lerp(g, 104, w);
      bl = lerp(bl, 74, w);
    }

    aData[p] = clampByte(r);
    aData[p + 1] = clampByte(g);
    aData[p + 2] = clampByte(bl);
    aData[p + 3] = 255;

    const h = clampByte(clamp01(
      0.52
      + (bandC - 0.5) * 0.28
      + (bandA - 0.5) * 0.12
      + (detail - 0.5) * 0.22
      + upperLip * 0.14
      - crevice * 0.52
      - pitRaw * 0.36,
    ) * 255);
    bData[p] = h;
    bData[p + 1] = h;
    bData[p + 2] = h;
    bData[p + 3] = 255;
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Subtle horizontal painterly dry-brush strokes
  aCtx.lineCap = 'round';
  for (let i = 0; i < 120; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 14 + rng() * 44;
    const lw = 0.7 + rng() * 1.5;
    const isLight = rng() > 0.42;
    const color = isLight
      ? `rgba(252, 242, 222, ${(0.06 + rng() * 0.10).toFixed(3)})`
      : `rgba(148, 112, 74, ${(0.05 + rng() * 0.08).toFixed(3)})`;
    const dy0 = (rng() - 0.5) * 1.2;
    const dy1 = (rng() - 0.5) * 1.2;
    drawWrapped(size, x, y, len * 0.5 + 3, (ox, oy) => {
      aCtx.strokeStyle = color;
      aCtx.lineWidth = lw;
      aCtx.beginPath();
      aCtx.moveTo(ox - len * 0.5, oy + dy0);
      aCtx.lineTo(ox + len * 0.5, oy + dy1);
      aCtx.stroke();
    });
  }

  // Tectonic hairline fractures (wrapped seamlessly across edges)
  const fractureCount = 7;
  for (let f = 0; f < fractureCount; f++) {
    let fx = rng() * size;
    let fy = rng() * size;
    const segs = 6 + Math.floor(rng() * 6);
    const baseAngle = Math.PI * 0.5 + (rng() - 0.5) * 0.85;
    const pts: Array<[number, number]> = [[fx, fy]];
    for (let s = 0; s < segs; s++) {
      const ang = baseAngle + (rng() - 0.5) * 0.7;
      const step = 7 + rng() * 12;
      fx += Math.cos(ang) * step;
      fy += Math.sin(ang) * step;
      pts.push([fx, fy]);
    }
    const width = 0.8 + rng() * 1.0;
    const drawCrack = (ctx: CanvasRenderingContext2D, stroke: string, lw: number, ox: number, oy: number) => {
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
        drawCrack(aCtx, 'rgba(248, 234, 206, 0.24)', width + 0.8, ox + 1.0, oy + 0.5);
        drawCrack(aCtx, 'rgba(96, 68, 44, 0.36)', width, ox, oy);
        drawCrack(bCtx, 'rgba(28, 28, 28, 0.62)', width + 0.5, ox, oy);
      }
    }
  }

  return {
    albedo: finalizeTexture(albedoCanvas, true, true),
    bump: finalizeTexture(bumpCanvas, false, true),
  };
}

// ---------------------------------------------------------------------------
// 2. Meadow & Meadow Bump (256x256)
// Sunlit sage/olive/emerald cliff-top grass with painted blade clusters & clover.
// ---------------------------------------------------------------------------
function generateMeadowPair(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 256;
  const { canvas: albedoCanvas, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = makeCanvas(size, size);
  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const aData = aImg.data;
  const bData = bImg.data;

  const macro = buildPeriodicFbm(size, size, 4, 4, 2, 0.52, 8111);
  const patch = buildPeriodicFbm(size, size, 10, 10, 2, 0.5, 9221);
  const fine = buildPeriodicFbm(size, size, 24, 24, 1, 0.5, 10331);

  const lut = buildStopLut([
    { t: 0.0, r: 58, g: 101, b: 56 },   // cool shaded moss emerald
    { t: 0.28, r: 79, g: 128, b: 64 },  // deep Mediterranean grass
    { t: 0.56, r: 107, g: 152, b: 74 }, // sunlit meadow sage-green
    { t: 0.80, r: 138, g: 171, b: 84 }, // golden-hour olive-lime
    { t: 1.0, r: 168, g: 184, b: 96 },  // warm sun-kissed tips
  ]);

  for (let i = 0; i < size * size; i++) {
    const p = i * 4;
    const warmPatch = smoothstep(0.55, 0.88, macro[i]);
    const t = clamp01(macro[i] * 0.45 + patch[i] * 0.35 + fine[i] * 0.20);
    const li = ((t * 255) | 0) * 3;
    let r = lut[li];
    let g = lut[li + 1];
    let bl = lut[li + 2];

    if (warmPatch > 0.01) {
      r = lerp(r, 158, warmPatch * 0.22);
      g = lerp(g, 166, warmPatch * 0.16);
      bl = lerp(bl, 92, warmPatch * 0.12);
    }

    aData[p] = clampByte(r);
    aData[p + 1] = clampByte(g);
    aData[p + 2] = clampByte(bl);
    aData[p + 3] = 255;

    const h = clampByte(clamp01(0.32 + macro[i] * 0.22 + patch[i] * 0.24 + fine[i] * 0.22) * 255);
    bData[p] = h;
    bData[p + 1] = h;
    bData[p + 2] = h;
    bData[p + 3] = 255;
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Painterly grass blade clusters swaying gently in sea breeze
  const rng = createRng(12409);
  aCtx.lineCap = 'round';
  bCtx.lineCap = 'round';
  const clusterCount = 220;
  for (let c = 0; c < clusterCount; c++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const blades = 3 + Math.floor(rng() * 3);
    const windLean = 0.25 + (rng() - 0.5) * 0.35;
    const brightCluster = rng() > 0.48;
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
      const dbx = (rng() - 0.5) * 4.2;
      const dby = (rng() - 0.5) * 2.6;
      const len = 3.8 + rng() * 6.5;
      const lean = windLean + (b - blades * 0.5) * 0.14;
      const txOff = dbx + Math.sin(lean) * len;
      const tyOff = dby - Math.cos(lean) * len * 0.72;
      const mxOff = (dbx + txOff) * 0.5 + (rng() - 0.5) * 1.4;
      const myOff = (dby + tyOff) * 0.5 - 1.1;
      const rCol = brightCluster ? 148 + rng() * 46 : 74 + rng() * 36;
      const gCol = brightCluster ? 182 + rng() * 38 : 122 + rng() * 42;
      const bCol = brightCluster ? 84 + rng() * 32 : 54 + rng() * 24;
      bladeSpecs.push({
        dbx,
        dby,
        txOff,
        tyOff,
        mxOff,
        myOff,
        aStyle: `rgba(${clampByte(rCol)}, ${clampByte(gCol)}, ${clampByte(bCol)}, ${(0.46 + rng() * 0.32).toFixed(2)})`,
        aWidth: 0.9 + rng() * 0.85,
        bStyle: `rgba(225, 225, 225, ${(0.24 + rng() * 0.24).toFixed(2)})`,
        bWidth: 0.9 + rng() * 0.75,
      });
    }

    drawWrapped(size, cx, cy, 14, (ox, oy) => {
      aCtx.fillStyle = 'rgba(42, 76, 40, 0.18)';
      aCtx.beginPath();
      aCtx.ellipse(ox, oy + 0.8, 3.8, 1.8, 0, 0, Math.PI * 2);
      aCtx.fill();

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

  // Sparse sunlit clover patches & delicate wildflowers
  const speckCount = 80;
  for (let i = 0; i < speckCount; i++) {
    const sx = rng() * size;
    const sy = rng() * size;
    const pick = rng();
    const cloverRot = rng() * 0.3;
    const radius = pick < 0.78 ? 1.0 + rng() * 0.7 : 0.9 + rng() * 0.65;
    drawWrapped(size, sx, sy, 6, (ox, oy) => {
      if (pick < 0.45) {
        aCtx.fillStyle = 'rgba(130, 174, 96, 0.58)';
        for (let k = 0; k < 3; k++) {
          const ang = k * ((Math.PI * 2) / 3) + cloverRot;
          aCtx.beginPath();
          aCtx.arc(ox + Math.cos(ang) * 1.3, oy + Math.sin(ang) * 1.3, 1.05, 0, Math.PI * 2);
          aCtx.fill();
        }
      } else if (pick < 0.78) {
        aCtx.fillStyle = 'rgba(248, 241, 218, 0.88)';
        aCtx.beginPath();
        aCtx.arc(ox, oy, radius, 0, Math.PI * 2);
        aCtx.fill();
        aCtx.fillStyle = 'rgba(232, 186, 68, 0.9)';
        aCtx.beginPath();
        aCtx.arc(ox, oy, 0.48, 0, Math.PI * 2);
        aCtx.fill();
      } else if (pick < 0.93) {
        aCtx.fillStyle = 'rgba(240, 200, 82, 0.84)';
        aCtx.beginPath();
        aCtx.arc(ox, oy, radius, 0, Math.PI * 2);
        aCtx.fill();
      } else {
        aCtx.fillStyle = 'rgba(182, 192, 224, 0.75)';
        aCtx.beginPath();
        aCtx.arc(ox, oy, radius, 0, Math.PI * 2);
        aCtx.fill();
      }
    });
  }

  return {
    albedo: finalizeTexture(albedoCanvas, true, true),
    bump: finalizeTexture(bumpCanvas, false, true),
  };
}

// ---------------------------------------------------------------------------
// 3. Marble & Marble Bump (256x256)
// Alabaster temple ashlar stone blocks, warm veining, mortar seams, soft bevels.
// ---------------------------------------------------------------------------
function generateMarblePair(): {
  albedo: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 256;
  const { canvas: albedoCanvas, ctx: aCtx } = makeCanvas(size, size);
  const { canvas: bumpCanvas, ctx: bCtx } = makeCanvas(size, size);
  const aImg = aCtx.createImageData(size, size);
  const bImg = bCtx.createImageData(size, size);
  const aData = aImg.data;
  const bData = bImg.data;

  const rows = 8;
  const cols = 4;
  const rowH = size / rows;
  const colW = size / cols;

  // Precompute per-block attributes so inner loop avoids hashing completely
  const blockCount = rows * cols;
  const blockTone = new Float32Array(blockCount);
  const blockWarmth = new Float32Array(blockCount);
  const blockPhase = new Float32Array(blockCount);
  const blockCos = new Float32Array(blockCount);
  const blockSin = new Float32Array(blockCount);
  const blockSeed = new Float32Array(blockCount);
  const blockBumpOff = new Float32Array(blockCount);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const bi = r * cols + c;
      blockTone[bi] = (hash2i(c, r, 409) - 0.5) * 18;
      blockWarmth[bi] = (hash2i(c, r, 823) - 0.5) * 8;
      blockPhase[bi] = hash2i(c, r, 1301) * 6.28318;
      const ang = 0.42 + (hash2i(c, r, 1613) - 0.5) * 0.6;
      blockCos[bi] = Math.cos(ang);
      blockSin[bi] = Math.sin(ang);
      blockSeed[bi] = (r * 31 + c * 97 + 19) * 0.1;
      blockBumpOff[bi] = 0.62 + (hash2i(c, r, 2003) - 0.5) * 0.1;
    }
  }

  const warpNoise = buildPeriodicFbm(size, size, 6, 6, 2, 0.5, 14009);
  const veinNoise = buildPeriodicFbm(size, size, 8, 8, 3, 0.55, 15121);
  const poreNoise = buildPeriodicFbm(size, size, 20, 20, 1, 0.5, 16231);

  const jointHalf = 1.4;
  const bevelWidth = 4.4;
  const invColW = 1 / colW;
  const invRowH = 1 / rowH;

  for (let y = 0; y < size; y++) {
    const rowIdx = (y * invRowH) | 0;
    const localY = y - rowIdx * rowH;
    const rowShift = (rowIdx & 1) * (colW * 0.5);
    const bv = localY * invRowH;
    const distY = Math.min(localY, rowH - localY);
    const lipY = localY < bevelWidth + jointHalf && localY > jointHalf - 0.3
      ? 0.55
      : rowH - localY < bevelWidth + jointHalf && rowH - localY > jointHalf - 0.3
        ? -0.45
        : 0;
    const weatherRow = smoothstep(rowH * 0.68, rowH, localY) * 0.16;
    const rowBaseIdx = rowIdx * cols;

    for (let x = 0; x < size; x++) {
      const idx = y * size + x;
      const p = idx * 4;

      const sx = (x + rowShift) % size;
      const colIdx = (sx * invColW) | 0;
      const localX = sx - colIdx * colW;
      const bi = rowBaseIdx + colIdx;

      const distX = Math.min(localX, colW - localX);
      const edgeDist = distX < distY ? distX : distY;

      const pore = poreNoise[idx];
      const d = edgeDist + (pore - 0.5) * 0.85;
      const inMortar = smoothstep(jointHalf + 0.7, jointHalf - 0.55, d);
      const bevel = smoothstep(jointHalf, jointHalf + bevelWidth, d);

      const lipX = localX < bevelWidth + jointHalf && localX > jointHalf - 0.3
        ? 0.35
        : colW - localX < bevelWidth + jointHalf && colW - localX > jointHalf - 0.3
          ? -0.25
          : 0;
      const sunLip = lipY + lipX;

      const coord = localX * invColW * blockCos[bi] + bv * blockSin[bi];
      const w = (warpNoise[idx] - 0.5) * 1.35 + (veinNoise[idx] - 0.5) * 0.7;
      const primaryVein = smoothstep(0.14, 0.0, Math.abs(Math.sin((coord * 3.1 + w) * Math.PI + blockPhase[bi]))) * 0.65;
      const fineVein = smoothstep(0.06, 0.0, Math.abs(Math.sin((coord * 7.2 - w * 1.2) * Math.PI + blockSeed[bi]))) * 0.3;
      const vein = clamp01(primaryVein + fineVein);

      const weatherBand = weatherRow * pore;
      const tone = blockTone[bi];
      const warmth = blockWarmth[bi];
      const grain = (pore - 0.5) * 10;

      let r = 240 + tone + warmth + grain;
      let g = 232 + tone + warmth * 0.5 + grain;
      let bl = 217 + tone - warmth * 0.4 + grain;

      if (vein > 0.01) {
        r = lerp(r, 188, vein * 0.46);
        g = lerp(g, 173, vein * 0.46);
        bl = lerp(bl, 152, vein * 0.48);
      }

      const bevelMask = 1 - inMortar;
      r += sunLip * 11 * bevelMask;
      g += sunLip * 10 * bevelMask;
      bl += sunLip * 8 * bevelMask;

      if (weatherBand > 0.01) {
        r = lerp(r, 194, weatherBand);
        g = lerp(g, 184, weatherBand);
        bl = lerp(bl, 162, weatherBand);
      }

      if (inMortar > 0.01) {
        const mw = inMortar * 0.85;
        r = lerp(r, 152, mw);
        g = lerp(g, 138, mw);
        bl = lerp(bl, 118, mw);
      }

      aData[p] = clampByte(r);
      aData[p + 1] = clampByte(g);
      aData[p + 2] = clampByte(bl);
      aData[p + 3] = 255;

      const h = clampByte(clamp01(0.24 + blockBumpOff[bi] * bevel + (pore - 0.5) * 0.08 - vein * 0.06 - inMortar * 0.28) * 255);
      bData[p] = h;
      bData[p + 1] = h;
      bData[p + 2] = h;
      bData[p + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);

  // Subtle corner chips & age flecks
  const rng = createRng(17419);
  for (let i = 0; i < 42; i++) {
    const cx = rng() * size;
    const cy = rng() * size;
    const rad = 0.6 + rng() * 1.4;
    const col = rng() > 0.45 ? 'rgba(176, 160, 136, 0.28)' : 'rgba(255, 250, 240, 0.34)';
    drawWrapped(size, cx, cy, rad + 2, (ox, oy) => {
      aCtx.fillStyle = col;
      aCtx.beginPath();
      aCtx.arc(ox, oy, rad, 0, Math.PI * 2);
      aCtx.fill();
      bCtx.fillStyle = 'rgba(120, 120, 120, 0.26)';
      bCtx.beginPath();
      bCtx.arc(ox, oy, rad, 0, Math.PI * 2);
      bCtx.fill();
    });
  }

  return {
    albedo: finalizeTexture(albedoCanvas, true, true),
    bump: finalizeTexture(bumpCanvas, false, true),
  };
}

// ---------------------------------------------------------------------------
// 4. Brass (256x256)
// Brushed antique bronze/brass metallic grain with subtle patina streaks.
// ---------------------------------------------------------------------------
function generateBrassTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const streakWide = buildPeriodicFbm(size, size, 2, 24, 2, 0.55, 19121);
  const streakFine = buildPeriodicFbm(size, size, 4, 48, 1, 0.5, 20233);
  const patinaField = buildPeriodicFbm(size, size, 6, 10, 2, 0.5, 21341);

  for (let y = 0; y < size; y++) {
    const sheenPhase = (y / size) * Math.PI * 2 * 3;
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const idx = rowOff + x;
      const p = idx * 4;

      const brush = streakWide[idx] * 0.55 + streakFine[idx] * 0.45;
      const sheen = Math.sin(sheenPhase + (patinaField[idx] - 0.5) * 1.6) * 0.5 + 0.5;
      const lum = 0.72 + (brush - 0.5) * 0.44 + (sheen - 0.5) * 0.16;

      let r = 210 * lum;
      let g = 166 * lum;
      let b = 78 * lum;

      const highlight = smoothstep(0.66, 0.92, brush);
      r = lerp(r, 246, highlight * 0.35);
      g = lerp(g, 218, highlight * 0.35);
      b = lerp(b, 134, highlight * 0.32);

      const patina = smoothstep(0.68, 0.92, patinaField[idx]) * smoothstep(0.35, 0.7, 1 - brush);
      if (patina > 0.01) {
        r = lerp(r, 118, patina * 0.42);
        g = lerp(g, 110, patina * 0.36);
        b = lerp(b, 72, patina * 0.34);
      }

      data[p] = clampByte(r);
      data[p + 1] = clampByte(g);
      data[p + 2] = clampByte(b);
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  const rng = createRng(22453);
  for (let i = 0; i < 120; i++) {
    const y = rng() * size;
    const isBright = rng() > 0.45;
    ctx.strokeStyle = isBright
      ? `rgba(252, 232, 168, ${(0.06 + rng() * 0.09).toFixed(3)})`
      : `rgba(112, 82, 30, ${(0.05 + rng() * 0.08).toFixed(3)})`;
    ctx.lineWidth = 0.6 + rng() * 0.8;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }

  return finalizeTexture(canvas, true, true);
}

// ---------------------------------------------------------------------------
// 5. Wood (256x256)
// Warm varnished cedar/walnut plank grain for glider accents & windmill sails.
// ---------------------------------------------------------------------------
function generateWoodTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const plankCount = 4;
  const plankH = size / plankCount;
  const warpNoise = buildPeriodicFbm(size, size, 3, 6, 2, 0.5, 23561);
  const fiberNoise = buildPeriodicFbm(size, size, 4, 48, 1, 0.5, 24673);

  const plankBases: Array<[number, number, number]> = [
    [152, 92, 52],  // warm cedar
    [136, 78, 44],  // rich walnut-cedar
    [164, 102, 58], // honey teak
    [128, 74, 42],  // deep warm walnut
  ];

  const knots = [
    { u: 0.34, v: 0.37, invRx: 1 / 0.075, invRy: 1 / 0.026, strength: 0.85 },
    { u: 0.72, v: 0.86, invRx: 1 / 0.062, invRy: 1 / 0.022, strength: 0.75 },
  ];

  for (let y = 0; y < size; y++) {
    const v = y / size;
    const plankIdx = (y / plankH) | 0;
    const localY = y - plankIdx * plankH;
    const seamDist = Math.min(localY, plankH - localY);
    const seamMask = smoothstep(2.2, 0.0, seamDist);
    const bevelLight = localY < 4.5 ? 0.08 : plankH - localY < 4.5 ? -0.09 : 0;
    const base = plankBases[plankIdx % plankBases.length];
    const pOffset = plankIdx * 1.9;
    const rowOff = y * size;

    // Precompute knot vertical distance for this row
    let knDv0 = v - knots[0].v;
    if (knDv0 > 0.5) knDv0 -= 1;
    if (knDv0 < -0.5) knDv0 += 1;
    const knDy0Sq = (knDv0 * knots[0].invRy) ** 2;

    let knDv1 = v - knots[1].v;
    if (knDv1 > 0.5) knDv1 -= 1;
    if (knDv1 < -0.5) knDv1 += 1;
    const knDy1Sq = (knDv1 * knots[1].invRy) ** 2;

    const nearKnot0 = knDy0Sq < 4.84;
    const nearKnot1 = knDy1Sq < 4.84;

    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = rowOff + x;
      const p = idx * 4;

      let knotRing = 0;
      let knotDark = 0;
      if (nearKnot0) {
        let du = u - knots[0].u;
        if (du > 0.5) du -= 1;
        if (du < -0.5) du += 1;
        const ndSq = (du * knots[0].invRx) ** 2 + knDy0Sq;
        if (ndSq < 4.84) {
          const nd = Math.sqrt(ndSq);
          knotRing += (1 - nd * 0.4545) * 0.65 * knots[0].strength;
          knotDark = smoothstep(1.05, 0.08, nd) * 0.45 * knots[0].strength;
        }
      }
      if (nearKnot1) {
        let du = u - knots[1].u;
        if (du > 0.5) du -= 1;
        if (du < -0.5) du += 1;
        const ndSq = (du * knots[1].invRx) ** 2 + knDy1Sq;
        if (ndSq < 4.84) {
          const nd = Math.sqrt(ndSq);
          knotRing += (1 - nd * 0.4545) * 0.65 * knots[1].strength;
          const d = smoothstep(1.05, 0.08, nd) * 0.45 * knots[1].strength;
          if (d > knotDark) knotDark = d;
        }
      }

      const ringCoord = v * 26 + pOffset + (warpNoise[idx] - 0.5) * 3.8 + knotRing * 2.8;
      const grain = Math.sin(ringCoord * Math.PI) * 0.5 + 0.5;
      const sharpGrain = grain * (0.72 + 0.28 * grain);
      const fiber = (fiberNoise[idx] - 0.5) * 0.16;
      const shade = 0.76 + sharpGrain * 0.36 + fiber + bevelLight - knotDark;

      let r = base[0] * shade;
      let g = base[1] * shade;
      let b = base[2] * shade;

      const glow = smoothstep(0.68, 0.96, sharpGrain);
      r = lerp(r, 198, glow * 0.18);
      g = lerp(g, 134, glow * 0.14);
      b = lerp(b, 76, glow * 0.10);

      if (seamMask > 0.01) {
        const sw = seamMask * 0.78;
        r = lerp(r, 56, sw);
        g = lerp(g, 32, sw);
        b = lerp(b, 18, sw);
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
    { row: 0, x: 168 },
    { row: 1, x: 74 },
    { row: 2, x: 204 },
    { row: 3, x: 112 },
  ];
  for (let i = 0; i < jointPositions.length; i++) {
    const j = jointPositions[i];
    const y0 = j.row * plankH;
    ctx.fillStyle = 'rgba(52, 28, 16, 0.72)';
    ctx.fillRect(j.x, y0, 1.5, plankH);
    ctx.fillStyle = 'rgba(218, 160, 102, 0.18)';
    ctx.fillRect(j.x + 1.5, y0, 1.2, plankH);
  }

  return finalizeTexture(canvas, true, true);
}

// ---------------------------------------------------------------------------
// 6. Sail Cloth (256x256)
// Woven cream linen canvas with subtle stitched seams for windmill sails & pennants.
// ---------------------------------------------------------------------------
function generateSailClothTexture(): THREE.CanvasTexture {
  const size = 256;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const slubField = buildPeriodicFbm(size, size, 12, 12, 2, 0.5, 25787);
  const threadField = buildPeriodicFbm(size, size, 64, 64, 1, 0.5, 26893);

  const waveLUT = [0, 1, 0, -1]; // sin((n % 4) * PI/2)

  for (let y = 0; y < size; y++) {
    const panelWash = Math.sin((y / size) * Math.PI * 2) * 0.025;
    const cellY = y >> 1;
    const weftPhase = waveLUT[y & 3];
    const rowOff = y * size;
    for (let x = 0; x < size; x++) {
      const idx = rowOff + x;
      const p = idx * 4;

      const checker = ((x >> 1) + cellY) & 1;
      const warpPhase = waveLUT[x & 3];
      const weave = checker === 0
        ? 0.5 + (warpPhase - 0.5) * 0.24 - (weftPhase - 0.5) * 0.08
        : 0.5 + (weftPhase - 0.5) * 0.24 - (warpPhase - 0.5) * 0.08;

      const slub = (slubField[idx] - 0.5) * 0.09;
      const f = 0.94 + (weave - 0.5) * 0.16 + slub + panelWash;
      const threadVar = (threadField[idx] - 0.5) * 6;

      data[p] = clampByte(244 * f + threadVar);
      data[p + 1] = clampByte(233 * f + threadVar * 0.9);
      data[p + 2] = clampByte(210 * f + threadVar * 0.7);
      data[p + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);

  // Subtle stitched sail panel seams
  const seamYs = [64, 192];
  for (let i = 0; i < seamYs.length; i++) {
    const sy = seamYs[i];
    ctx.fillStyle = 'rgba(182, 162, 130, 0.26)';
    ctx.fillRect(0, sy - 2, size, 4);
    ctx.fillStyle = 'rgba(255, 250, 238, 0.35)';
    ctx.fillRect(0, sy + 2, size, 1.5);

    ctx.strokeStyle = 'rgba(168, 140, 102, 0.58)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 3]);
    ctx.beginPath();
    ctx.moveTo(0, sy - 4.5);
    ctx.lineTo(size, sy - 4.5);
    ctx.moveTo(0, sy + 4.5);
    ctx.lineTo(size, sy + 4.5);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = 'rgba(186, 166, 134, 0.20)';
  ctx.fillRect(126, 0, 3, size);
  ctx.strokeStyle = 'rgba(168, 140, 102, 0.48)';
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(123.5, 0);
  ctx.lineTo(123.5, size);
  ctx.moveTo(131.5, 0);
  ctx.lineTo(131.5, size);
  ctx.stroke();
  ctx.setLineDash([]);

  return finalizeTexture(canvas, true, true);
}

// ---------------------------------------------------------------------------
// 7. Glow Sprite (128x128)
// Soft sunlit radial bokeh/glow with Gaussian falloff and zero edge bleed.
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
      const core = Math.exp(-rSq * 14.5) * 0.65;
      const halo = Math.exp(-rSq * 4.2) * 0.55;
      const edgeFade = smoothstep(1.0, 0.72, r);
      const alpha = clamp01((core + halo) * edgeFade);
      const coreWhite = smoothstep(0.42, 0.0, r);

      data[p] = 255;
      data[p + 1] = clampByte(lerp(248, 255, coreWhite));
      data[p + 2] = clampByte(lerp(232, 255, coreWhite));
      data[p + 3] = clampByte(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true, false);
}

// ---------------------------------------------------------------------------
// 8. Ring Sprite (128x128)
// Crisp soft concentric halo ring for shockwaves & thermal rings.
// ---------------------------------------------------------------------------
function generateRingSprite(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const half = (size - 1) * 0.5;
  const invHalf = 1 / half;
  const invMainCore = -1 / (2 * 0.026 * 0.026);
  const invMainGlow = -1 / (2 * 0.088 * 0.088);
  const invEcho = -1 / (2 * 0.022 * 0.022);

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
        data[p + 1] = 255;
        data[p + 2] = 255;
        data[p + 3] = 0;
        continue;
      }

      const r = Math.sqrt(rSq);
      const dMain = r - 0.68;
      const dMainSq = dMain * dMain;
      const mainCore = Math.exp(dMainSq * invMainCore);
      const mainGlow = Math.exp(dMainSq * invMainGlow) * 0.42;
      const dEcho = r - 0.84;
      const echo = Math.exp(dEcho * dEcho * invEcho) * 0.34;

      const fade = smoothstep(0.98, 0.88, r) * smoothstep(0.32, 0.50, r);
      const alpha = clamp01((mainCore + mainGlow + echo) * fade);

      data[p] = 255;
      data[p + 1] = clampByte(lerp(245, 255, mainCore));
      data[p + 2] = clampByte(lerp(228, 255, mainCore));
      data[p + 3] = clampByte(alpha * 255);
    }
  }

  ctx.putImageData(img, 0, 0);
  return finalizeTexture(canvas, true, false);
}

// ---------------------------------------------------------------------------
// 9. Streak Sprite (256x64)
// Elongated feathered wind/speed streak sprite.
// ---------------------------------------------------------------------------
function generateStreakSprite(): THREE.CanvasTexture {
  const width = 256;
  const height = 64;
  const { canvas, ctx } = makeCanvas(width, height);
  const img = ctx.createImageData(width, height);
  const data = img.data;

  // Precompute 1D longitudinal profile so inner loop avoids redundant smoothsteps
  const alongArr = new Float32Array(width);
  const invHalfThickSqArr = new Float32Array(width);
  const coreEnvArr = new Float32Array(width);
  for (let x = 0; x < width; x++) {
    const u = x / (width - 1);
    const envTail = smoothstep(0.0, 0.58, u);
    const envHead = smoothstep(1.0, 0.78, u);
    const edgeU = smoothstep(0.0, 0.04, u) * smoothstep(1.0, 0.96, u);
    alongArr[x] = Math.pow(envTail, 1.35) * envHead * edgeU * 0.85;
    coreEnvArr[x] = envTail * envHead * edgeU * 0.45;
    const halfThick = 0.14 + 0.38 * smoothstep(0.0, 0.55, u) * smoothstep(1.0, 0.65, u);
    invHalfThickSqArr[x] = -2.8 / (halfThick * halfThick);
  }

  for (let y = 0; y < height; y++) {
    const ny = (y / (height - 1)) * 2 - 1;
    const nySq = ny * ny;
    const edgeY = smoothstep(1.0, 0.76, Math.abs(ny));
    const coreY = Math.exp(-nySq * 38.0) * edgeY;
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
// 10. Leaf Sprite (128x128)
// Stylized painted Mediterranean olive-leaf / blossom petal silhouette sprite.
// ---------------------------------------------------------------------------
function generateLeafSprite(): THREE.CanvasTexture {
  const size = 128;
  const { canvas, ctx } = makeCanvas(size, size);

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  ctx.translate(size * 0.5, size * 0.5);
  ctx.rotate(-0.42);

  // Subtle tapered stem
  ctx.strokeStyle = 'rgba(220, 214, 198, 0.95)';
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-46, 2);
  ctx.quadraticCurveTo(-36, 1, -28, 0);
  ctx.stroke();

  const buildLeafPath = () => {
    ctx.beginPath();
    ctx.moveTo(-34, 0);
    ctx.bezierCurveTo(-18, -28, 18, -25, 44, -2);
    ctx.bezierCurveTo(18, 22, -16, 26, -34, 0);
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
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.35)');
  sheen.addColorStop(0.48, 'rgba(255, 255, 255, 0.08)');
  sheen.addColorStop(0.52, 'rgba(182, 178, 166, 0.16)');
  sheen.addColorStop(1, 'rgba(165, 162, 150, 0.24)');
  ctx.fillStyle = sheen;
  ctx.fillRect(-50, -32, 100, 64);

  // Midrib vein
  ctx.strokeStyle = 'rgba(205, 200, 188, 0.65)';
  ctx.lineWidth = 1.9;
  ctx.beginPath();
  ctx.moveTo(-34, 0);
  ctx.quadraticCurveTo(4, -3.5, 42, -2);
  ctx.stroke();

  // Subtle lateral veins
  ctx.strokeStyle = 'rgba(208, 204, 194, 0.42)';
  ctx.lineWidth = 1.1;
  const veinX = [-18, -5, 8, 21];
  for (let i = 0; i < veinX.length; i++) {
    const vx = veinX[i];
    ctx.beginPath();
    ctx.moveTo(vx, -1.5);
    ctx.quadraticCurveTo(vx + 7, -8, vx + 13, -13);
    ctx.moveTo(vx, -1.0);
    ctx.quadraticCurveTo(vx + 6, 7, vx + 12, 12);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
  return finalizeTexture(canvas, true, false);
}

export function createTextureSet(): TextureSet {
  const limestonePair = generateLimestonePair();
  const meadowPair = generateMeadowPair();
  const marblePair = generateMarblePair();
  const brass = generateBrassTexture();
  const wood = generateWoodTexture();
  const sailCloth = generateSailClothTexture();
  const glowSprite = generateGlowSprite();
  const ringSprite = generateRingSprite();
  const streakSprite = generateStreakSprite();
  const leafSprite = generateLeafSprite();

  const all: THREE.CanvasTexture[] = [
    limestonePair.albedo,
    limestonePair.bump,
    meadowPair.albedo,
    meadowPair.bump,
    marblePair.albedo,
    marblePair.bump,
    brass,
    wood,
    sailCloth,
    glowSprite,
    ringSprite,
    streakSprite,
    leafSprite,
  ];

  return {
    limestone: limestonePair.albedo,
    limestoneBump: limestonePair.bump,
    meadow: meadowPair.albedo,
    meadowBump: meadowPair.bump,
    marble: marblePair.albedo,
    marbleBump: marblePair.bump,
    brass,
    wood,
    sailCloth,
    glowSprite,
    ringSprite,
    streakSprite,
    leafSprite,
    dispose: () => {
      for (let i = 0; i < all.length; i++) {
        all[i].dispose();
      }
    },
  };
}
