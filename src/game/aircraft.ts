import * as THREE from 'three';
import { LIVERIES } from './types.ts';
import type { LiveryConfig, LiveryId } from './types.ts';

export interface AircraftRig {
  root: THREE.Group;           // Move/rotate this group in world space (nose faces -Z)
  trailGroup: THREE.Group;     // Add directly to scene root (world-space wingtip ribbons)
  setLivery: (id: LiveryId) => void;
  setDiveCharge?: (charge: number) => void;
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

const TRAIL_SEGMENTS = 64;
const WING_SPAN_HALF = 3.12;
const WING_ROOT_X = 0.24;
const WING_ROOT_CHORD = 1.24;
const WING_TIP_CHORD = 0.44;
const AILERON_S_START = 0.43;
const AILERON_S_END = 0.90;

// ---------------------------------------------------------------------------
// Deterministic Micro-Noise Helper (repeatable brushed/linen grain)
// ---------------------------------------------------------------------------

function createSeededRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const num = parseInt(clean, 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function rgba(rgb: [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function shadeRgb(rgb: [number, number, number], factor: number): [number, number, number] {
  return [
    Math.max(0, Math.min(255, Math.round(rgb[0] * factor))),
    Math.max(0, Math.min(255, Math.round(rgb[1] * factor))),
    Math.max(0, Math.min(255, Math.round(rgb[2] * factor))),
  ];
}

// ---------------------------------------------------------------------------
// Shared Wing & Airfoil Math (single source of truth for hull/aileron fit)
// ---------------------------------------------------------------------------

interface WingStation {
  xAbs: number;
  chord: number;
  zLead: number;
  zCenter: number;
  zTrail: number;
  yBase: number;
  twist: number;
  thickness: number;
  camber: number;
}

function sampleWingStation(s: number): WingStation {
  const safeS = Math.max(0, s);
  const xAbs = WING_ROOT_X + safeS * (WING_SPAN_HALF - WING_ROOT_X);
  const chord = THREE.MathUtils.lerp(WING_ROOT_CHORD, WING_TIP_CHORD, Math.pow(safeS, 0.88));
  const zLead = -0.66 + safeS * 0.64 + Math.pow(safeS, 2.4) * 0.14;
  const zCenter = zLead + chord * 0.5;
  const zTrail = zLead + chord;
  const yBase = 0.04 + Math.sin(safeS * Math.PI * 0.62) * 0.24 - Math.pow(safeS, 2.5) * 0.03;
  const twist = -safeS * 0.04;
  const thickness = THREE.MathUtils.lerp(0.16, 0.09, safeS);
  const camber = THREE.MathUtils.lerp(0.032, 0.015, safeS);
  return { xAbs, chord, zLead, zCenter, zTrail, yBase, twist, thickness, camber };
}

/**
 * Generates a normalized cambered NACA-style airfoil profile (t in 0..1 around perimeter).
 * t = 0 LE -> 0..0.5 upper -> 0.5 TE -> 0.5..1 lower -> 1 LE.
 * Local Z: leading edge at -0.5, trailing edge at +0.5.
 */
function sampleAirfoil(t: number, thickness: number, camber: number): [number, number] {
  const angle = t * Math.PI * 2;
  const xNorm = 0.5 - 0.5 * Math.cos(angle);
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

// ---------------------------------------------------------------------------
// High-Craft Procedural 512x512 CanvasTexture Generators
// ---------------------------------------------------------------------------

/**
 * Maps fuselage station UV (flipY = false):
 *   u: 0.0/1.0 = starboard (+X), 0.25 = dorsal spine (+Y), 0.5 = port (-X), 0.75 = belly (-Y)
 *   v: 0.0 = nose (-Z), 1.0 = tail exhaust (+Z)
 */
function createHullLiveryMap(livery: LiveryConfig): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const hullRgb = hexToRgb(livery.hullHex);
  const trimRgb = hexToRgb(livery.trimHex);
  const rng = createSeededRng(1934 + livery.id.length * 73);

  // Base enameled lacquer with gentle upper-deck vs underside tonal shift
  ctx.fillStyle = livery.hullHex;
  ctx.fillRect(0, 0, size, size);

  const toneGrad = ctx.createLinearGradient(0, 0, size, 0);
  toneGrad.addColorStop(0.0, rgba(shadeRgb(hullRgb, 0.96), 0.35));
  toneGrad.addColorStop(0.25, rgba(shadeRgb(hullRgb, 1.07), 0.45));
  toneGrad.addColorStop(0.5, rgba(shadeRgb(hullRgb, 0.96), 0.35));
  toneGrad.addColorStop(0.75, rgba(shadeRgb(hullRgb, 0.90), 0.42));
  toneGrad.addColorStop(1.0, rgba(shadeRgb(hullRgb, 0.96), 0.35));
  ctx.fillStyle = toneGrad;
  ctx.fillRect(0, 0, size, size);

  // Subtle hand-rubbed lacquer micro-grain
  for (let i = 0; i < 2400; i++) {
    const px = rng() * size;
    const py = rng() * size;
    const w = 1 + rng() * 2;
    const h = 4 + rng() * 14;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,252,242,0.028)' : 'rgba(28,22,18,0.026)';
    ctx.fillRect(px, py, w, h);
  }

  // Painted forward nose cowling collar band (v = 0.0 .. 0.068)
  ctx.fillStyle = livery.stripeHex;
  ctx.fillRect(0, 0, size, size * 0.068);
  ctx.fillStyle = livery.trimHex;
  ctx.fillRect(0, size * 0.068, size, 4);
  ctx.fillStyle = livery.hullHex;
  ctx.fillRect(0, size * 0.076, size, 3);
  ctx.fillStyle = livery.trimHex;
  ctx.fillRect(0, size * 0.082, size, 2.2);

  // Subtle nose leading-edge wear / spray glint near cowling seam
  for (let i = 0; i < 95; i++) {
    const px = rng() * size;
    const py = size * (0.056 + rng() * 0.022);
    ctx.fillStyle = `rgba(248, 240, 224, ${0.08 + rng() * 0.14})`;
    ctx.fillRect(px, py, 1.5 + rng() * 3.5, 1 + rng() * 1.6);
  }

  // Flush dorsal racing spine stripe centered at u = 0.25
  const drawDorsalStripe = () => {
    const cx = size * 0.25;
    const yStart = size * 0.062;
    const yEnd = size * 0.965;

    ctx.beginPath();
    ctx.moveTo(cx - 26, yStart);
    ctx.lineTo(cx + 26, yStart);
    ctx.lineTo(cx + 18, size * 0.55);
    ctx.lineTo(cx + 11, yEnd);
    ctx.lineTo(cx - 11, yEnd);
    ctx.lineTo(cx - 18, size * 0.55);
    ctx.closePath();
    ctx.fillStyle = livery.stripeHex;
    ctx.fill();

    // Flanking crisp antique brass pinstripes
    ctx.strokeStyle = livery.trimHex;
    ctx.lineWidth = 2.6;
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * 30.5, yStart);
      ctx.lineTo(cx + dir * 22.5, size * 0.55);
      ctx.lineTo(cx + dir * 15, yEnd);
      ctx.stroke();
    }
  };
  drawDorsalStripe();

  // Flush side fuselage racing cheatlines centered at u = 0.0/1.0 (starboard) and u = 0.5 (port)
  const drawCheatlineAt = (cx: number) => {
    const yNose = size * 0.062;
    const yMid = size * 0.36;
    const yTail = size * 0.915;

    // Main swept spear band
    ctx.beginPath();
    ctx.moveTo(cx - 18, yNose);
    ctx.lineTo(cx + 18, yNose);
    ctx.lineTo(cx + 14, yMid);
    ctx.lineTo(cx + 9.5, yTail - 26);
    ctx.lineTo(cx, yTail);
    ctx.lineTo(cx - 9.5, yTail - 26);
    ctx.lineTo(cx - 14, yMid);
    ctx.closePath();
    ctx.fillStyle = livery.stripeHex;
    ctx.fill();

    // Secondary crisp upper/lower accent dart pinstripes in antique brass
    ctx.strokeStyle = livery.trimHex;
    ctx.lineWidth = 2.2;
    for (const dir of [-1, 1] as const) {
      ctx.beginPath();
      ctx.moveTo(cx + dir * 22.5, yNose);
      ctx.lineTo(cx + dir * 18.2, yMid);
      ctx.lineTo(cx + dir * 13.5, yTail - 24);
      ctx.lineTo(cx + dir * 2.5, yTail + 4);
      ctx.stroke();
    }

    // Fine inner ivory speedline running down the center of the cheatline
    ctx.strokeStyle = rgba(hullRgb, 0.72);
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(cx, yNose + 14);
    ctx.lineTo(cx, yTail - 20);
    ctx.stroke();
  };
  drawCheatlineAt(0);
  drawCheatlineAt(size); // wrap seamlessly across u = 0/1
  drawCheatlineAt(size * 0.5);

  // Subtle painted tail collar band near venturi (v = 0.92..0.97)
  ctx.fillStyle = rgba(trimRgb, 0.85);
  ctx.fillRect(0, size * 0.92, size, 3);
  ctx.fillStyle = livery.stripeHex;
  ctx.fillRect(0, size * 0.935, size, size * 0.04);

  // Aviation side fuselage medallions (aspect-corrected for length vs circumference)
  const drawFuselageRoundel = (uCenter: number, vCenter: number) => {
    const cx = uCenter * size;
    const cy = vCenter * size;
    const rx = 18;
    const ry = rx * 0.52; // fuselage circum ~2.04m vs length ~3.92m

    ctx.save();
    // Outer brass bezel ring
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx + 2.5, ry + 1.3, 0, 0, Math.PI * 2);
    ctx.fillStyle = livery.trimHex;
    ctx.fill();

    // Accent ring
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    ctx.fillStyle = livery.stripeHex;
    ctx.fill();

    // Inner hull ring
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 0.62, ry * 0.62, 0, 0, Math.PI * 2);
    ctx.fillStyle = livery.hullHex;
    ctx.fill();

    // Central brass diamond pip
    ctx.beginPath();
    ctx.moveTo(cx, cy - ry * 0.36);
    ctx.lineTo(cx + rx * 0.34, cy);
    ctx.lineTo(cx, cy + ry * 0.36);
    ctx.lineTo(cx - rx * 0.34, cy);
    ctx.closePath();
    ctx.fillStyle = livery.trimHex;
    ctx.fill();
    ctx.restore();
  };
  drawFuselageRoundel(0.115, 0.635); // Starboard upper flank
  drawFuselageRoundel(0.385, 0.635); // Port upper flank

  // Fine aviation panel seams & recessed rivet rows
  const ringVs = [0.115, 0.215, 0.335, 0.465, 0.59, 0.72, 0.845, 0.915];
  const stringerUs = [0.125, 0.375, 0.625, 0.75, 0.875];

  const drawSeamH = (vPos: number) => {
    const y = vPos * size;
    ctx.strokeStyle = 'rgba(26, 20, 15, 0.22)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 250, 236, 0.14)';
    ctx.lineWidth = 0.85;
    ctx.beginPath();
    ctx.moveTo(0, y + 1.3);
    ctx.lineTo(size, y + 1.3);
    ctx.stroke();

    // Tasteful tiny rivet dots flanking seam
    for (let x = 5; x < size; x += 9) {
      for (const dy of [-3.2, 3.6]) {
        ctx.fillStyle = 'rgba(24, 18, 14, 0.20)';
        ctx.beginPath();
        ctx.arc(x, y + dy, 0.95, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = 'rgba(255, 250, 238, 0.12)';
        ctx.beginPath();
        ctx.arc(x + 0.6, y + dy + 0.6, 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  for (const vPos of ringVs) drawSeamH(vPos);

  for (const uPos of stringerUs) {
    const x = uPos * size;
    ctx.strokeStyle = 'rgba(26, 20, 15, 0.18)';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(x, size * 0.08);
    ctx.lineTo(x, size * 0.92);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 250, 236, 0.12)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(x + 1.2, size * 0.08);
    ctx.lineTo(x + 1.2, size * 0.92);
    ctx.stroke();

    for (let y = size * 0.1; y < size * 0.91; y += 11) {
      ctx.fillStyle = 'rgba(24, 18, 14, 0.16)';
      ctx.beginPath();
      ctx.arc(x - 3, y, 0.85, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + 3, y, 0.85, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle inspection hatch outlines on forward flanks
  for (const uCenter of [0.09, 0.41]) {
    const hx = uCenter * size - 13;
    const hy = size * 0.145;
    ctx.strokeStyle = 'rgba(24, 18, 14, 0.28)';
    ctx.lineWidth = 1.1;
    ctx.strokeRect(hx, hy, 26, 30);
    // Tiny Dzus fasteners
    for (const [fx, fy] of [
      [hx + 3, hy + 3],
      [hx + 23, hy + 3],
      [hx + 3, hy + 27],
      [hx + 23, hy + 27],
    ]) {
      ctx.fillStyle = 'rgba(24, 18, 14, 0.34)';
      ctx.beginPath();
      ctx.arc(fx, fy, 1.1, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle warm exhaust soot patina near rear venturi collar (v = 0.78..1.0)
  const sootGrad = ctx.createLinearGradient(0, size * 0.76, 0, size);
  sootGrad.addColorStop(0.0, 'rgba(42, 26, 16, 0.0)');
  sootGrad.addColorStop(0.55, 'rgba(46, 28, 16, 0.11)');
  sootGrad.addColorStop(0.88, 'rgba(34, 20, 12, 0.24)');
  sootGrad.addColorStop(1.0, 'rgba(24, 14, 9, 0.38)');
  ctx.fillStyle = sootGrad;
  ctx.fillRect(0, size * 0.76, size, size * 0.24);

  // Subtle longitudinal exhaust heat streaks trailing forward
  for (let i = 0; i < 42; i++) {
    const sx = rng() * size;
    const len = 24 + rng() * 56;
    const grad = ctx.createLinearGradient(sx, size, sx, size - len);
    grad.addColorStop(0, `rgba(38, 22, 12, ${0.06 + rng() * 0.12})`);
    grad.addColorStop(1, 'rgba(38, 22, 12, 0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(sx, size - len, 2 + rng() * 5, len);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Matching 512x512 fuselage bump map aligned pixel-for-pixel with panel seams & rivets.
 */
function createHullBumpMap(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const rng = createSeededRng(4207);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  // Micro skin noise
  for (let i = 0; i < 3200; i++) {
    const g = 122 + Math.floor(rng() * 14);
    ctx.fillStyle = `rgb(${g},${g},${g})`;
    ctx.fillRect(rng() * size, rng() * size, 1 + rng() * 2.5, 2 + rng() * 6);
  }

  // Slight paint-edge ridge at nose collar seam
  ctx.fillStyle = '#929292';
  ctx.fillRect(0, size * 0.068, size, 4);

  // Recessed bulkhead seams & rivets
  const ringVs = [0.115, 0.215, 0.335, 0.465, 0.59, 0.72, 0.845, 0.915];
  const stringerUs = [0.125, 0.375, 0.625, 0.75, 0.875];

  for (const vPos of ringVs) {
    const y = vPos * size;
    ctx.strokeStyle = '#363636';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();

    for (let x = 5; x < size; x += 9) {
      for (const dy of [-3.2, 3.6]) {
        ctx.fillStyle = '#404040';
        ctx.beginPath();
        ctx.arc(x, y + dy, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  for (const uPos of stringerUs) {
    const x = uPos * size;
    ctx.strokeStyle = '#3e3e3e';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x, size * 0.08);
    ctx.lineTo(x, size * 0.92);
    ctx.stroke();

    for (let y = size * 0.1; y < size * 0.91; y += 11) {
      ctx.fillStyle = '#454545';
      ctx.beginPath();
      ctx.arc(x - 3, y, 0.95, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x + 3, y, 0.95, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Forward inspection hatch recess
  for (const uCenter of [0.09, 0.41]) {
    const hx = uCenter * size - 13;
    const hy = size * 0.145;
    ctx.strokeStyle = '#343434';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(hx, hy, 26, 30);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Helper to convert wing UV (s span, xNorm chord 0 LE -> 1 TE, upper/lower) to pixel coords.
 */
function wingChordToV(xNorm: number, isUpper: boolean): number {
  const clamped = Math.max(0, Math.min(1, xNorm));
  const half = Math.acos(1 - 2 * clamped) / (Math.PI * 2);
  return isUpper ? half : 1 - half;
}

/**
 * 512x512 Wing Livery Map (flipY = false):
 *   u = s (0 root -> 1 wingtip)
 *   v = t (0/1 LE -> 0..0.5 upper -> 0.5 TE -> 0.5..1 lower)
 */
function createWingLiveryMap(livery: LiveryConfig): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const wingRgb = hexToRgb(livery.wingHex);
  const hullRgb = hexToRgb(livery.hullHex);
  const trimRgb = hexToRgb(livery.trimHex);
  const rng = createSeededRng(8821 + livery.id.length * 41);

  ctx.fillStyle = livery.wingHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle taut doped-linen fabric weave grain
  for (let i = 0; i < 2000; i++) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(255,252,240,0.025)' : 'rgba(32,24,18,0.022)';
    ctx.fillRect(rng() * size, rng() * size, 3 + rng() * 10, 1 + rng() * 2);
  }

  // Slight underside shadow bias (v in 0.5..1.0)
  ctx.fillStyle = rgba(shadeRgb(wingRgb, 0.88), 0.36);
  ctx.fillRect(0, size * 0.5, size, size * 0.5);

  // Canvas-ribbed taut wing shading (18 scalloped rib bays along span)
  const ribCount = 18;
  for (let i = 0; i < ribCount; i++) {
    const x0 = (i / ribCount) * size;
    const x1 = ((i + 1) / ribCount) * size;
    const bayGrad = ctx.createLinearGradient(x0, 0, x1, 0);
    bayGrad.addColorStop(0.0, 'rgba(32, 24, 18, 0.085)');
    bayGrad.addColorStop(0.14, 'rgba(255, 250, 238, 0.04)');
    bayGrad.addColorStop(0.5, 'rgba(32, 24, 18, 0.025)');
    bayGrad.addColorStop(0.86, 'rgba(255, 250, 238, 0.04)');
    bayGrad.addColorStop(1.0, 'rgba(32, 24, 18, 0.085)');
    ctx.fillStyle = bayGrad;
    ctx.fillRect(x0, 0, x1 - x0, size);

    // Subtle doped rib tape strip & delicate rib-stitching ticks
    ctx.fillStyle = 'rgba(255, 250, 236, 0.075)';
    ctx.fillRect(x0 - 1.5, 0, 3, size);
    ctx.strokeStyle = 'rgba(30, 22, 16, 0.14)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0, size);
    ctx.stroke();

    for (let y = 14; y < size - 14; y += 11) {
      ctx.fillStyle = 'rgba(32, 24, 16, 0.18)';
      ctx.fillRect(x0 - 2.2, y, 4.4, 1.0);
    }
  }

  // Chordwise main spar line & trailing aileron shroud line
  const sparUpperY = wingChordToV(0.28, true) * size;
  const sparLowerY = wingChordToV(0.28, false) * size;
  const hingeUpperY = wingChordToV(0.84, true) * size;
  const hingeLowerY = wingChordToV(0.84, false) * size;

  for (const sy of [sparUpperY, sparLowerY, hingeUpperY, hingeLowerY]) {
    ctx.strokeStyle = 'rgba(28, 22, 16, 0.22)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(0, sy);
    ctx.lineTo(size, sy);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(255, 250, 236, 0.14)';
    ctx.lineWidth = 0.75;
    ctx.beginPath();
    ctx.moveTo(0, sy + 1.3);
    ctx.lineTo(size, sy + 1.3);
    ctx.stroke();
  }

  // Flush painted leading-edge stripe wrapping smoothly around v = 0..0.11 & 0.89..1.0
  const leBandUpper = wingChordToV(0.14, true) * size;
  const leBandLower = wingChordToV(0.14, false) * size;

  ctx.fillStyle = livery.stripeHex;
  ctx.fillRect(0, 0, size, leBandUpper);
  ctx.fillRect(0, leBandLower, size, size - leBandLower);

  // Brass pinstripe bordering the leading-edge paint
  ctx.fillStyle = livery.trimHex;
  ctx.fillRect(0, leBandUpper + 3, size, 3);
  ctx.fillRect(0, leBandLower - 6, size, 3);

  // Subtle matte leading-edge wear & brass glint along nose crease (xNorm ~0..0.02)
  for (let i = 0; i < 160; i++) {
    const px = rng() * size;
    const width = 1.5 + rng() * 5;
    const topBand = rng() > 0.5;
    const py = topBand ? rng() * 14 : size - 14 + rng() * 14;
    ctx.fillStyle =
      rng() > 0.35
        ? `rgba(246, 236, 214, ${0.11 + rng() * 0.18})`
        : rgba(trimRgb, 0.22 + rng() * 0.16);
    ctx.fillRect(px, py, width, 1 + rng() * 1.8);
  }

  // Flush bold chordwise racing band (u = 0.55..0.71) + crisp flanking antique brass pinstripes
  const bandX0 = size * 0.55;
  const bandW = size * 0.16;
  ctx.fillStyle = livery.stripeHex;
  ctx.fillRect(bandX0, 0, bandW, size);

  ctx.fillStyle = livery.trimHex;
  ctx.fillRect(bandX0 - 9, 0, 4.5, size);
  ctx.fillRect(bandX0 + bandW + 4.5, 0, 4.5, size);

  // Subtle wingtip accent cuff feeding into curved brass winglet
  ctx.fillStyle = livery.stripeHex;
  ctx.fillRect(size * 0.945, 0, size * 0.055, size);
  ctx.fillStyle = livery.trimHex;
  ctx.fillRect(size * 0.935, 0, 3.5, size);

  // Clean aviation roundel painted near each wingtip (upper + lower), compensated for cosine UV!
  const drawWingRoundel = (isUpper: boolean) => {
    const sCenter = 0.825;
    const xNormCenter = 0.48;
    const st = sampleWingStation(sCenter);
    const halfSpan = WING_SPAN_HALF - WING_ROOT_X;
    const radiusMeters = 0.155;
    const uRadius = (radiusMeters / halfSpan) * size;

    const fillRoundelCircle = (scale: number, color: string) => {
      const rU = uRadius * scale;
      const rXNorm = (radiusMeters * scale) / st.chord;
      const steps = 40;
      ctx.beginPath();
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        const px = sCenter * size + Math.cos(a) * rU;
        const xn = xNormCenter + Math.sin(a) * rXNorm;
        const py = wingChordToV(xn, isUpper) * size;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };

    fillRoundelCircle(1.12, livery.trimHex);
    fillRoundelCircle(0.98, livery.stripeHex);
    fillRoundelCircle(0.62, rgba(hullRgb, 0.96));
    fillRoundelCircle(0.30, livery.trimHex);
  };
  drawWingRoundel(true);
  drawWingRoundel(false);

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Matching 512x512 wing bump map with sculpted sinusoidal rib scallops & stitching.
 */
function createWingBumpMap(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const ribCount = 18;

  for (let x = 0; x < size; x++) {
    const phase = ((x / size) * ribCount) % 1;
    // Raised ridge right on the rib, smooth taut concave dip in the bay between ribs
    const ribCrest = Math.exp(-Math.pow(Math.max(0, Math.min(phase, 1 - phase) / 0.08), 2));
    const scallop = -Math.sin(phase * Math.PI) * 0.42;
    const hVal = Math.round(128 + ribCrest * 48 + scallop * 34);
    for (let y = 0; y < size; y++) {
      const idx = (y * size + x) * 4;
      data[idx] = hVal;
      data[idx + 1] = hVal;
      data[idx + 2] = hVal;
      data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle rib-stitching bump dots along each rib line
  for (let i = 0; i < ribCount; i++) {
    const x0 = (i / ribCount) * size;
    for (let y = 14; y < size - 14; y += 11) {
      ctx.fillStyle = '#d4d4d4';
      ctx.fillRect(x0 - 2.2, y, 4.4, 1.2);
    }
  }

  // Recessed main spar & aileron shroud grooves
  const grooves = [
    wingChordToV(0.28, true) * size,
    wingChordToV(0.28, false) * size,
    wingChordToV(0.84, true) * size,
    wingChordToV(0.84, false) * size,
  ];
  for (const gy of grooves) {
    ctx.strokeStyle = '#363636';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(size, gy);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 512x512 Vertical Fin texture with flush diagonal stripe, brass trim & riveted panels.
 * Planar UVs: u = z / 1.06 (0 LE -> 1 aft), v = y / 1.00 (0 root -> 1 tip).
 */
function createVerticalFinMap(livery: LiveryConfig): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const hullRgb = hexToRgb(livery.hullHex);

  ctx.fillStyle = livery.hullHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical sheen gradient (flipY = false: y=0 root -> y=size tip)
  const grad = ctx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0.0, rgba(shadeRgb(hullRgb, 0.9), 0.35));
  grad.addColorStop(0.55, rgba(hullRgb, 0.0));
  grad.addColorStop(1.0, rgba(shadeRgb(hullRgb, 1.08), 0.35));
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Flush diagonal leading-edge swept racing flash (no boxy slab!)
  ctx.beginPath();
  ctx.moveTo(0, size * 0.04);
  ctx.lineTo(size * 0.36, size * 0.04);
  ctx.lineTo(size * 0.88, size);
  ctx.lineTo(size * 0.56, size);
  ctx.closePath();
  ctx.fillStyle = livery.stripeHex;
  ctx.fill();

  // Upper horizontal racing band near the T-tail
  ctx.fillStyle = livery.stripeHex;
  ctx.fillRect(0, size * 0.78, size, size * 0.14);
  ctx.fillStyle = livery.trimHex;
  ctx.fillRect(0, size * 0.765, size, 6);
  ctx.fillRect(0, size * 0.925, size, 6);

  // Crisp brass pinstripe tracing the swept flash
  ctx.strokeStyle = livery.trimHex;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size * 0.38, size * 0.04);
  ctx.lineTo(size * 0.90, size);
  ctx.stroke();

  // Horizontal panel seams & tiny rivets
  for (const frac of [0.24, 0.48, 0.72]) {
    const py = frac * size;
    ctx.strokeStyle = 'rgba(26, 20, 15, 0.24)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(0, py);
    ctx.lineTo(size, py);
    ctx.stroke();

    for (let x = 14; x < size - 14; x += 16) {
      ctx.fillStyle = 'rgba(24, 18, 14, 0.20)';
      ctx.beginPath();
      ctx.arc(x, py - 4, 1.0, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(x, py + 4, 1.0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 512x512 Horizontal T-Tail stabilizer texture.
 * Planar UVs: u = (x + 1.08) / 2.16 (0 port tip -> 1 starboard tip), v = (z + 0.26) / 0.46.
 */
function createHorizontalTailMap(livery: LiveryConfig): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  ctx.fillStyle = livery.wingHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle spanwise rib bays
  const ribs = 14;
  for (let i = 0; i < ribs; i++) {
    const x0 = (i / ribs) * size;
    const x1 = ((i + 1) / ribs) * size;
    const g = ctx.createLinearGradient(x0, 0, x1, 0);
    g.addColorStop(0, 'rgba(30,22,16,0.08)');
    g.addColorStop(0.5, 'rgba(255,250,236,0.04)');
    g.addColorStop(1, 'rgba(30,22,16,0.08)');
    ctx.fillStyle = g;
    ctx.fillRect(x0, 0, x1 - x0, size);
  }

  // Symmetric flush tip racing bands & brass pinstripes
  for (const side of [0, 1] as const) {
    const bandStart = side === 0 ? size * 0.08 : size * 0.81;
    const pinPos = side === 0 ? size * 0.20 : size * 0.79;
    ctx.fillStyle = livery.stripeHex;
    ctx.fillRect(bandStart, 0, size * 0.11, size);
    ctx.fillStyle = livery.trimHex;
    ctx.fillRect(pinPos, 0, 5, size);
  }

  // Flush leading edge brass/enamel strip
  ctx.fillStyle = livery.stripeHex;
  ctx.fillRect(0, 0, size, size * 0.16);
  ctx.fillStyle = livery.trimHex;
  ctx.fillRect(0, size * 0.16, size, 5);

  const tex = new THREE.CanvasTexture(canvas);
  tex.flipY = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 256x256 lacquered laminated mahogany propeller texture with brass tips.
 */
function createWoodPropMap(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const rng = createSeededRng(7119);

  // Rich warm laminated mahogany base
  ctx.fillStyle = '#5e2c16';
  ctx.fillRect(0, 0, size, size);

  // Alternating walnut/mahogany laminations running spanwise (along Y)
  const stripes = [
    { x: 0, w: 34, c: '#4b2110' },
    { x: 34, w: 30, c: '#793b1c' },
    { x: 64, w: 32, c: '#542613' },
    { x: 96, w: 36, c: '#8c4722' },
    { x: 132, w: 32, c: '#4e2210' },
    { x: 164, w: 34, c: '#7f3f1d' },
    { x: 198, w: 30, c: '#562713' },
    { x: 228, w: 28, c: '#713518' },
  ];
  for (const s of stripes) {
    ctx.fillStyle = s.c;
    ctx.fillRect(s.x, 0, s.w, size);
  }

  // Silky wood grain streaks
  for (let i = 0; i < 420; i++) {
    const gx = rng() * size;
    ctx.strokeStyle = rng() > 0.45 ? 'rgba(30, 12, 5, 0.20)' : 'rgba(180, 110, 56, 0.14)';
    ctx.lineWidth = 0.8 + rng() * 1.4;
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.bezierCurveTo(
      gx + (rng() - 0.5) * 10,
      size * 0.33,
      gx + (rng() - 0.5) * 10,
      size * 0.66,
      gx + (rng() - 0.5) * 8,
      size,
    );
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * 512x512 Radial motion-blurred 2-blade propeller arc CanvasTexture.
 * Feathered sweeping arcs + subtle inner mahogany streak + glinting brass tip ring!
 */
function createPropBlurTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.CanvasTexture(canvas);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const maxR = size * 0.49;

  ctx.clearRect(0, 0, size, size);

  // Subtle translucent full-disc air shimmer
  const discGrad = ctx.createRadialGradient(cx, cy, maxR * 0.16, cx, cy, maxR);
  discGrad.addColorStop(0.0, 'rgba(255, 244, 222, 0.0)');
  discGrad.addColorStop(0.24, 'rgba(148, 86, 46, 0.06)');
  discGrad.addColorStop(0.66, 'rgba(255, 238, 200, 0.08)');
  discGrad.addColorStop(0.88, 'rgba(235, 198, 112, 0.14)');
  discGrad.addColorStop(0.95, 'rgba(255, 244, 208, 0.05)');
  discGrad.addColorStop(1.0, 'rgba(255, 244, 208, 0.0)');
  ctx.fillStyle = discGrad;
  ctx.beginPath();
  ctx.arc(cx, cy, maxR, 0, Math.PI * 2);
  ctx.fill();

  // Two opposing feathered sweeping motion-blur blade arcs
  for (const baseAngle of [0, Math.PI]) {
    const steps = 68;
    const sweepRad = 2.02; // ~116 deg graceful feathered blur trail per blade
    for (let i = 0; i < steps; i++) {
      const f = i / (steps - 1); // 0 = leading edge crest, 1 = feathered tail
      const a0 = baseAngle - f * sweepRad;
      const a1 = a0 - sweepRad / steps - 0.01;
      const env =
        Math.pow(Math.max(0, 1 - f), 1.55) * (0.28 + 0.72 * Math.sin(Math.min(1, f * 9) * Math.PI * 0.5));

      // Warm cream sunlit air streak
      const strokeGrad = ctx.createRadialGradient(cx, cy, maxR * 0.18, cx, cy, maxR * 0.96);
      strokeGrad.addColorStop(0.0, `rgba(120, 62, 32, 0.0)`);
      strokeGrad.addColorStop(0.20, `rgba(132, 66, 30, ${0.34 * env})`); // inner mahogany streak
      strokeGrad.addColorStop(0.46, `rgba(194, 134, 80, ${0.26 * env})`);
      strokeGrad.addColorStop(0.76, `rgba(255, 242, 208, ${0.32 * env})`);
      strokeGrad.addColorStop(0.87, `rgba(232, 186, 86, ${0.52 * env})`); // glinting brass tip arc
      strokeGrad.addColorStop(0.95, `rgba(255, 245, 210, ${0.22 * env})`);
      strokeGrad.addColorStop(1.0, `rgba(255, 245, 210, 0.0)`);

      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 0.56, a0, a1, true);
      ctx.lineWidth = maxR * 0.78;
      ctx.strokeStyle = strokeGrad;
      ctx.stroke();
    }
  }

  // Crisp subtle brass tip-glint ring lines
  ctx.strokeStyle = 'rgba(240, 200, 108, 0.24)';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(cx, cy, maxR * 0.895, 0, Math.PI * 2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 250, 228, 0.18)';
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.arc(cx, cy, maxR * 0.935, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function createBeaconTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0.0, 'rgba(255, 255, 255, 1.0)');
    g.addColorStop(0.30, 'rgba(255, 244, 210, 0.72)');
    g.addColorStop(1.0, 'rgba(255, 220, 140, 0.0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Hard-Surface Sculpted Geometry Builders
// ---------------------------------------------------------------------------

/**
 * Builds a sleek sculpted teardrop fuselage pointing toward -Z.
 * High station & radial resolution ensures silky golden-hour clearcoat reflections.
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
    { z: -1.96, rx: 0.145, ryTop: 0.135, ryBot: 0.135, yOff: -0.02, dorsalPinch: 0.0 },
    { z: -1.84, rx: 0.255, ryTop: 0.23, ryBot: 0.215, yOff: -0.02, dorsalPinch: 0.02 },
    { z: -1.66, rx: 0.34, ryTop: 0.30, ryBot: 0.275, yOff: -0.015, dorsalPinch: 0.04 },
    { z: -1.42, rx: 0.41, ryTop: 0.36, ryBot: 0.32, yOff: -0.01, dorsalPinch: 0.06 },
    { z: -1.16, rx: 0.455, ryTop: 0.39, ryBot: 0.35, yOff: -0.004, dorsalPinch: 0.08 },
    { z: -0.88, rx: 0.482, ryTop: 0.402, ryBot: 0.365, yOff: 0.0, dorsalPinch: 0.09 },
    { z: -0.58, rx: 0.49, ryTop: 0.392, ryBot: 0.37, yOff: 0.0, dorsalPinch: 0.10 },
    { z: -0.26, rx: 0.468, ryTop: 0.39, ryBot: 0.348, yOff: 0.008, dorsalPinch: 0.13 },
    { z: 0.08, rx: 0.422, ryTop: 0.374, ryBot: 0.314, yOff: 0.02, dorsalPinch: 0.16 },
    { z: 0.42, rx: 0.362, ryTop: 0.342, ryBot: 0.274, yOff: 0.038, dorsalPinch: 0.19 },
    { z: 0.78, rx: 0.30, ryTop: 0.30, ryBot: 0.23, yOff: 0.06, dorsalPinch: 0.22 },
    { z: 1.14, rx: 0.242, ryTop: 0.252, ryBot: 0.194, yOff: 0.082, dorsalPinch: 0.24 },
    { z: 1.48, rx: 0.194, ryTop: 0.20, ryBot: 0.164, yOff: 0.10, dorsalPinch: 0.19 },
    { z: 1.74, rx: 0.164, ryTop: 0.166, ryBot: 0.148, yOff: 0.112, dorsalPinch: 0.10 },
    { z: 1.96, rx: 0.142, ryTop: 0.142, ryBot: 0.142, yOff: 0.12, dorsalPinch: 0.0 },
  ];

  const radialSegs = 36;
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

      // Smooth dorsal racing spine ridge toward the tail
      if (sy > 0.15 && s.dorsalPinch > 0) {
        const ridge = Math.pow(Math.max(0, sy), 3.6);
        y += ridge * s.dorsalPinch * 0.27;
        x *= 1 - ridge * s.dorsalPinch * 0.2;
      }

      // Slightly flattened underside belly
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
 * Builds a swept, tapered, gull-dihedral airfoil wing for either side (+1 right, -1 left).
 */
function buildWingGeometry(side: 1 | -1): THREE.BufferGeometry {
  const spanSegs = 20;
  const profileSegs = 28;
  const positions = new Float32Array((spanSegs + 1) * (profileSegs + 1) * 3);
  const uvs = new Float32Array((spanSegs + 1) * (profileSegs + 1) * 2);
  const indices: number[] = [];

  for (let i = 0; i <= spanSegs; i++) {
    const s = i / spanSegs;
    const st = sampleWingStation(s);
    const x = st.xAbs * side;
    const cosT = Math.cos(st.twist);
    const sinT = Math.sin(st.twist);

    for (let j = 0; j <= profileSegs; j++) {
      const t = j / profileSegs;
      const [localZ, localY] = sampleAirfoil(t, st.thickness, st.camber);
      const cz = localZ * st.chord;
      const cy = localY * st.chord;
      const rotZ = cz * cosT - cy * sinT;
      const rotY = cz * sinT + cy * cosT;

      const idx = i * (profileSegs + 1) + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = st.yBase + rotY;
      positions[idx * 3 + 2] = st.zCenter + rotZ;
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
 * Curved swept-up antique brass winglet mounted seamlessly at a wingtip.
 */
function buildWingletGeometry(side: 1 | -1): THREE.BufferGeometry {
  const segs = 12;
  const profileSegs = 16;
  const positions = new Float32Array((segs + 1) * (profileSegs + 1) * 3);
  const indices: number[] = [];

  for (let i = 0; i <= segs; i++) {
    const s = i / segs;
    const x = side * (WING_SPAN_HALF - 0.04 + Math.sin(s * Math.PI * 0.5) * 0.22);
    const y = 0.245 + Math.pow(Math.max(0, s), 1.15) * 0.52;
    const chord = THREE.MathUtils.lerp(0.43, 0.16, s);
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
 * Builds a swept tapered airfoil control surface wedge hinged at local z = 0.
 * Rounded nose sits inside trailing edge pocket; wedge flanks taper smoothly to thin TE at +z.
 * Spans along local X from -span/2 to +span/2.
 */
function buildAirfoilWedgeGeometry(
  span: number,
  chordRoot: number,
  chordTip: number,
  thickRoot: number,
  thickTip: number,
): THREE.BufferGeometry {
  const spanSegs = 8;
  const profileSegs = 16;
  const ringStride = profileSegs + 1;
  const bodyVerts = (spanSegs + 1) * ringStride;
  // Two extra center vertices for watertight end caps
  const positions = new Float32Array((bodyVerts + 2) * 3);
  const uvs = new Float32Array((bodyVerts + 2) * 2);
  const indices: number[] = [];

  for (let i = 0; i <= spanSegs; i++) {
    const f = i / spanSegs;
    const x = THREE.MathUtils.lerp(-span * 0.5, span * 0.5, f);
    const chord = THREE.MathUtils.lerp(chordRoot, chordTip, f);
    const halfT = THREE.MathUtils.lerp(thickRoot, thickTip, f) * 0.5;

    for (let j = 0; j <= profileSegs; j++) {
      const t = j / profileSegs;
      const angle = t * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      // Rounded cylindrical hinge nose for z <= 0, crisp linear/slightly convex wedge toward TE
      let z: number;
      let y: number;
      if (cosA >= 0) {
        // Front hinge barrel centered at z = 0
        z = -cosA * halfT * 1.15;
        y = sinA * halfT;
      } else {
        const u = -cosA; // 0 at hinge -> 1 at sharp trailing edge
        z = u * chord;
        const taper = Math.pow(Math.max(0, 1 - u), 0.88);
        y = sinA * halfT * Math.max(0.08, taper);
      }

      const idx = i * ringStride + j;
      positions[idx * 3] = x;
      positions[idx * 3 + 1] = y;
      positions[idx * 3 + 2] = z;
      uvs[idx * 2] = f * 0.35;
      uvs[idx * 2 + 1] = t;
    }
  }

  // Body triangles
  for (let i = 0; i < spanSegs; i++) {
    for (let j = 0; j < profileSegs; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      indices.push(a, d, b);
      indices.push(b, d, c);
    }
  }

  // Left cap center (-span/2, 0, chordRoot * 0.3)
  const leftCapIdx = bodyVerts;
  positions[leftCapIdx * 3] = -span * 0.5;
  positions[leftCapIdx * 3 + 1] = 0;
  positions[leftCapIdx * 3 + 2] = chordRoot * 0.3;
  uvs[leftCapIdx * 2] = 0;
  uvs[leftCapIdx * 2 + 1] = 0.25;

  // Right cap center (+span/2, 0, chordTip * 0.3)
  const rightCapIdx = bodyVerts + 1;
  positions[rightCapIdx * 3] = span * 0.5;
  positions[rightCapIdx * 3 + 1] = 0;
  positions[rightCapIdx * 3 + 2] = chordTip * 0.3;
  uvs[rightCapIdx * 2] = 0.35;
  uvs[rightCapIdx * 2 + 1] = 0.25;

  for (let j = 0; j < profileSegs; j++) {
    // Outward -X normal on left cap
    indices.push(leftCapIdx, j, j + 1);
    // Outward +X normal on right cap
    const r0 = spanSegs * ringStride + j;
    indices.push(rightCapIdx, r0 + 1, r0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a swept airfoil vertical fin with clean normalized planar side UVs.
 */
function buildVerticalFinGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0.0, 0.0);
  shape.lineTo(0.76, 0.0);
  shape.lineTo(1.04, 0.96);
  shape.lineTo(0.66, 1.00);
  shape.quadraticCurveTo(0.30, 0.56, 0.0, 0.0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.062,
    bevelEnabled: true,
    bevelThickness: 0.025,
    bevelSize: 0.018,
    bevelSegments: 4,
    curveSegments: 14,
  });
  // Shape lies in XY (+X aft, +Y up); rotate -90 deg around Y so +X -> +Z (aft)
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.031, 0, 0);

  // Normalize planar UVs (u: z 0..1.06, v: y 0..1.00) so flush painted stripes wrap cleanly
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i);
    const y = pos.getY(i);
    uv.setXY(i, THREE.MathUtils.clamp(z / 1.06, 0, 1), THREE.MathUtils.clamp(y / 1.0, 0, 1));
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a horizontal T-tail stabilizer with straight trailing edge for flush elevator seating
 * and normalized planar UVs.
 */
function buildHorizontalTailGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  // Local X = span (-1.08..+1.08), local Y = aft Z (-0.26..+0.20)
  shape.moveTo(0.0, -0.26);
  shape.quadraticCurveTo(0.70, -0.15, 1.02, 0.04);
  shape.quadraticCurveTo(1.10, 0.12, 1.04, 0.20);
  shape.lineTo(-1.04, 0.20);
  shape.quadraticCurveTo(-1.10, 0.12, -1.02, 0.04);
  shape.quadraticCurveTo(-0.70, -0.15, 0.0, -0.26);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.038,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.016,
    bevelSegments: 4,
    curveSegments: 12,
  });
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0.019, 0);

  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    uv.setXY(
      i,
      THREE.MathUtils.clamp((x + 1.08) / 2.16, 0, 1),
      THREE.MathUtils.clamp((z + 0.26) / 0.46, 0, 1),
    );
  }
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek sculpted ventral aerodynamic keel fairing hugging the belly curve.
 */
function buildBellyKeelGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.72, 0.06);
  shape.quadraticCurveTo(-0.42, -0.11, 0.0, -0.105);
  shape.quadraticCurveTo(0.46, -0.095, 0.72, 0.06);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.016,
    bevelSegments: 3,
    curveSegments: 12,
  });
  geo.rotateY(-Math.PI / 2);
  geo.translate(0.026, 0, 0);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sculpted paddle airfoil wooden propeller blade pointing along +Y from root to tip.
 */
function buildPropBladeGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.026, 0.08);
  shape.quadraticCurveTo(-0.068, 0.28, -0.072, 0.50);
  shape.quadraticCurveTo(-0.064, 0.68, -0.022, 0.75);
  shape.quadraticCurveTo(0.0, 0.768, 0.022, 0.75);
  shape.quadraticCurveTo(0.064, 0.68, 0.072, 0.50);
  shape.quadraticCurveTo(0.068, 0.28, 0.026, 0.08);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.016,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.008);

  // Subtle realistic helical blade pitch twist along Y
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const uv = geo.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const frac = THREE.MathUtils.clamp((y - 0.08) / 0.68, 0, 1);
    const twist = THREE.MathUtils.lerp(0.46, 0.16, frac);
    const c = Math.cos(twist);
    const s = Math.sin(twist);
    pos.setXYZ(i, x * c - z * s, y, x * s + z * c);
    uv.setXY(i, THREE.MathUtils.clamp((x + 0.08) / 0.16, 0, 1), frac);
  }
  pos.needsUpdate = true;
  uv.needsUpdate = true;
  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds a sleek rounded leather headrest/seatback arch.
 */
function buildSeatBackGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-0.14, -0.14);
  shape.lineTo(-0.14, 0.04);
  shape.quadraticCurveTo(-0.14, 0.16, 0.0, 0.16);
  shape.quadraticCurveTo(0.14, 0.16, 0.14, 0.04);
  shape.lineTo(0.14, -0.14);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 3,
    curveSegments: 10,
  });
  geo.translate(0, 0, -0.026);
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

// ---------------------------------------------------------------------------
// Custom Shaders (Mach-cone boost plume + silky wingtip ribbons)
// ---------------------------------------------------------------------------

/**
 * Crisp tapered sapphire-to-ivory-gold Mach-diamond boost plume with visible standing-wave pulse energy.
 * tier: 'outer' deep sapphire sheath | 'mid' cobalt Mach-diamond core | 'inner' ivory-gold needle
 */
function createPlumeMaterial(tier: 'outer' | 'mid' | 'inner'): THREE.ShaderMaterial {
  const hotHex = tier === 'inner' ? '#fff8e2' : tier === 'mid' ? '#fff0c4' : '#5ca2ff';
  const coolHex = tier === 'inner' ? '#82beff' : tier === 'mid' ? '#2472f0' : '#184bb8';
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.45 },
      uTier: { value: tier === 'inner' ? 2.0 : tier === 'mid' ? 1.0 : 0.0 },
      uDiveCharge: { value: 0 },
      uColorHot: { value: new THREE.Color(hotHex) },
      uColorCool: { value: new THREE.Color(coolHex) },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uIntensity;
      uniform float uTier;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float base = clamp(uv.y, 0.0, 1.0);
        float tip = 1.0 - base;
        float wobble = sin(uTime * 46.0 - base * 15.0) * 0.008 * tip * uIntensity;
        pos.x += wobble;

        // Physical standing-wave Mach-diamond radial pulse along the mid core
        if (uTier > 0.5 && uTier < 1.5) {
          float wave = sin(base * 28.0 - uTime * 36.0);
          float swell = 1.0 + 0.14 * wave * uIntensity * smoothstep(0.04, 0.22, base) * (1.0 - smoothstep(0.86, 1.0, base));
          pos.xy *= swell;
        }

        vec4 mvPos = modelViewMatrix * vec4(pos, 1.0);
        vec3 nrmRaw = normalMatrix * normal;
        float nrmLen = length(nrmRaw);
        vNormalView = nrmLen > 0.0001 ? nrmRaw / nrmLen : vec3(0.0, 0.0, 1.0);

        float vLen = length(mvPos.xyz);
        vViewDir = vLen > 0.0001 ? (-mvPos.xyz) / vLen : vec3(0.0, 0.0, 1.0);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vNormalView;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform float uIntensity;
      uniform float uTier;
      uniform float uDiveCharge;
      uniform vec3 uColorHot;
      uniform vec3 uColorCool;
      void main() {
        // vUv.y = 1 at nozzle base, 0 at sharp Mach tip
        float base = clamp(vUv.y, 0.0, 1.0);
        float ndotv = max(0.0001, abs(dot(vNormalView, vViewDir)));
        float fresnel = pow(ndotv, uTier > 0.5 ? 0.85 : 1.55);
        float pulse = 0.88 + 0.12 * sin(uTime * 48.0 - base * 16.0)
                           + 0.05 * sin(uTime * 79.0 + base * 10.0);

        // Crisp standing-wave sapphire-to-ivory-gold Mach diamonds
        float diamondWave = max(0.0001, 0.5 + 0.5 * sin(base * 28.0 - uTime * 36.0));
        float diamondSharp = pow(diamondWave, 4.8) * smoothstep(0.05, 0.22, base) * (1.0 - smoothstep(0.86, 0.99, base));
        float ringWave = max(0.0001, 0.5 + 0.5 * cos(base * 14.0 - uTime * 26.0));
        float diamonds = uTier > 0.5 && uTier < 1.5
          ? 0.42 + 0.92 * diamondSharp + 0.18 * pow(ringWave, 3.0)
          : uTier > 1.5
            ? 0.82 + 0.28 * pow(diamondWave, 3.0)
            : 0.72 + 0.28 * pow(ringWave, 2.2);

        float taper = max(0.0001, smoothstep(0.0, 0.82, base));
        float taperAlpha = pow(taper, 1.32) * (1.0 - smoothstep(0.92, 1.0, base));
        float tierWeight = uTier < 0.5 ? 0.48 : (uTier < 1.5 ? 0.84 : 0.88);
        float alpha = taperAlpha * fresnel * uIntensity * pulse * diamonds * tierWeight;

        vec3 ivoryGold = vec3(1.0, 0.93, 0.72);
        vec3 col = mix(uColorCool, uColorHot, pow(max(0.0001, base), uTier > 1.5 ? 0.48 : 0.82));
        if (uTier > 0.5 && uTier < 1.5) {
          col = mix(col, ivoryGold, clamp(diamondSharp * 0.82 * (0.4 + 0.6 * base), 0.0, 1.0));
        } else if (uTier < 0.5) {
          // Subtle antique-gold rim kiss right at the brass venturi nozzle exit
          float collar = smoothstep(0.80, 0.94, base) * (1.0 - smoothstep(0.94, 1.0, base));
          col = mix(col, vec3(0.92, 0.78, 0.48), collar * 0.45);
        }

        // Warm-amber dive-slingshot burner tint (clamped bloom-safe)
        float diveMix = clamp(uDiveCharge, 0.0, 1.0);
        if (diveMix > 0.001) {
          vec3 amberHot = vec3(1.0, 0.84, 0.44);
          vec3 amberCool = vec3(0.94, 0.48, 0.12);
          vec3 diveCol = mix(amberCool, amberHot, pow(max(0.0001, base), uTier > 1.5 ? 0.5 : 0.85));
          col = mix(col, diveCol, diveMix * 0.84);
        }

        float gain = uTier < 0.5 ? (0.84 + uIntensity * 0.20) : (0.96 + uIntensity * 0.36);
        vec3 outCol = clamp(col * gain, 0.0, uTier < 0.5 ? 0.95 : 1.32);
        gl_FragColor = vec4(outCol, clamp(alpha, 0.0, 0.90));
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
      uDiveCharge: { value: 0 },
      uOpacity: { value: 0.12 },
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
      uniform float uDiveCharge;
      uniform float uOpacity;
      varying vec2 vUv;
      varying float vAlpha;
      void main() {
        // Silky Gaussian mist feather across ribbon width
        float across = abs(vUv.x * 2.0 - 1.0);
        float edge = exp(-across * across * 4.2) * (1.0 - smoothstep(0.64, 1.0, across));
        float core = exp(-across * across * 13.0);
        // Safe non-inverted smoothstep to guarantee zero NaN pixels across all GPU drivers
        float tailMask = max(0.0001, 1.0 - smoothstep(0.04, 1.0, clamp(vUv.y, 0.0, 1.0)));
        float fadeTail = pow(tailMask, 1.65);
        float fadeHead = smoothstep(0.0, 0.045, clamp(vUv.y, 0.0, 1.0));

        vec3 softIvory = vec3(0.94, 0.91, 0.84);
        vec3 diveAmber = vec3(0.95, 0.72, 0.36);
        vec3 baseCol = clamp(uColor, 0.0, 0.94);
        vec3 col = mix(baseCol, softIvory, core * (0.28 + uBoostMix * 0.44));
        // Subtle diegetic warm-amber sheen near the wingtip when charging a dive slingshot
        float diveNearTip = uDiveCharge * (1.0 - smoothstep(0.0, 0.45, vUv.y));
        col = mix(col, diveAmber, clamp(diveNearTip * (0.35 + core * 0.42), 0.0, 0.72));
        // Strictly bloom-safe linear RGB <= 0.95 so contrails never turn into laser slashes
        col = clamp(col, 0.0, 0.95);

        float alpha = edge * fadeTail * fadeHead * vAlpha * uOpacity;
        if (alpha < 0.003) discard;
        gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.48));
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// Main Factory
// ---------------------------------------------------------------------------

interface LiveryTextureSet {
  hullMap: THREE.CanvasTexture;
  wingMap: THREE.CanvasTexture;
  vFinMap: THREE.CanvasTexture;
  hTailMap: THREE.CanvasTexture;
}

interface TrailBuffer {
  centers: Float32Array;
  sides: Float32Array;
  widths: Float32Array;
  alphas: Float32Array;
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  material: THREE.ShaderMaterial;
}

export function createAircraft(
  initialLivery: LiveryId,
  externalPropBlurTex?: THREE.Texture,
): AircraftRig {
  const root = new THREE.Group();
  root.name = 'hero_albatross';

  const trailGroup = new THREE.Group();
  trailGroup.name = 'hero_wingtip_trails';

  const disposablesGeo: THREE.BufferGeometry[] = [];
  const disposablesMat: THREE.Material[] = [];
  const disposablesTex: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    disposablesGeo.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    disposablesMat.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    disposablesTex.push(t);
    return t;
  };

  // Shared surface relief & utility textures
  const hullBumpTex = trackTex(createHullBumpMap());
  const wingBumpTex = trackTex(createWingBumpMap());
  const woodPropTex = trackTex(createWoodPropMap());
  const beaconTex = trackTex(createBeaconTexture());
  const propBlurTex = externalPropBlurTex ?? trackTex(createPropBlurTexture());

  // Cached per-livery procedural 512x512 livery maps for instant switching
  const liveryCache = new Map<LiveryId, LiveryTextureSet>();
  const getLiveryTextures = (id: LiveryId): LiveryTextureSet => {
    const existing = liveryCache.get(id);
    if (existing) return existing;
    const cfg = LIVERIES[id];
    const set: LiveryTextureSet = {
      hullMap: trackTex(createHullLiveryMap(cfg)),
      wingMap: trackTex(createWingLiveryMap(cfg)),
      vFinMap: trackTex(createVerticalFinMap(cfg)),
      hTailMap: trackTex(createHorizontalTailMap(cfg)),
    };
    liveryCache.set(id, set);
    return set;
  };

  const livery = LIVERIES[initialLivery];
  const initTex = getLiveryTextures(initialLivery);

  // Only attach bumpMap when defined so Three.js never emits undefined property warnings
  const applyBump = (
    mat: THREE.MeshPhysicalMaterial,
    tex: THREE.Texture | undefined,
    scale: number,
  ): THREE.MeshPhysicalMaterial => {
    if (tex) {
      mat.bumpMap = tex;
      mat.bumpScale = scale;
    }
    return mat;
  };

  // ---- Physically Tuned Materials (live PMREM golden-hour IBL response) ----
  const hullMat = trackMat(
    applyBump(
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: initTex.hullMap,
        emissive: new THREE.Color('#ffdfb8'),
        emissiveMap: initTex.hullMap,
        emissiveIntensity: 0.14,
        roughness: 0.24,
        metalness: 0.14,
        clearcoat: 0.72,
        clearcoatRoughness: 0.12,
        envMapIntensity: 1.24,
      }),
      hullBumpTex,
      0.014,
    ),
  );

  const wingMat = trackMat(
    applyBump(
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: initTex.wingMap,
        emissive: new THREE.Color('#ffdfb8'),
        emissiveMap: initTex.wingMap,
        emissiveIntensity: 0.12,
        roughness: 0.36,
        metalness: 0.08,
        clearcoat: 0.50,
        clearcoatRoughness: 0.20,
        envMapIntensity: 1.1,
      }),
      wingBumpTex,
      0.02,
    ),
  );

  const vFinMat = trackMat(
    applyBump(
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: initTex.vFinMap,
        emissive: new THREE.Color('#ffdfb8'),
        emissiveMap: initTex.vFinMap,
        emissiveIntensity: 0.11,
        roughness: 0.26,
        metalness: 0.14,
        clearcoat: 0.72,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.18,
      }),
      wingBumpTex,
      0.01,
    ),
  );

  const hTailMat = trackMat(
    applyBump(
      new THREE.MeshPhysicalMaterial({
        color: '#ffffff',
        map: initTex.hTailMap,
        emissive: new THREE.Color('#ffdfb8'),
        emissiveMap: initTex.hTailMap,
        emissiveIntensity: 0.11,
        roughness: 0.32,
        metalness: 0.10,
        clearcoat: 0.58,
        clearcoatRoughness: 0.18,
        envMapIntensity: 1.12,
      }),
      wingBumpTex,
      0.014,
    ),
  );

  const accentMat = trackMat(
    applyBump(
      new THREE.MeshPhysicalMaterial({
        color: new THREE.Color(livery.stripeHex),
        roughness: 0.26,
        metalness: 0.14,
        clearcoat: 0.72,
        clearcoatRoughness: 0.14,
        envMapIntensity: 1.12,
      }),
      wingBumpTex,
      0.01,
    ),
  );

  // Brushed antique brass trim
  const trimMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: new THREE.Color(livery.trimHex),
      roughness: 0.26,
      metalness: 0.9,
      envMapIntensity: 1.35,
    }),
  );

  // Lacquered laminated mahogany propeller wood
  const propMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      map: woodPropTex,
      roughness: 0.26,
      metalness: 0.06,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      envMapIntensity: 1.15,
    }),
  );

  const leatherMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#4c2b1c',
      roughness: 0.72,
      metalness: 0.05,
    }),
  );

  const darkMetalMat = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#252220',
      roughness: 0.44,
      metalness: 0.78,
      envMapIntensity: 1.15,
    }),
  );

  // Crisp tinted aviation glass canopy
  const canopyMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#9fd7e0',
      metalness: 0.1,
      roughness: 0.08,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.6,
      transparent: true,
      opacity: 0.42,
      side: THREE.DoubleSide,
      depthWrite: false,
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
      map: propBlurTex,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // ---- Fuselage (flush livery map + recessed panel seams/rivets + soot patina) ----
  const fuselageMesh = new THREE.Mesh(trackGeo(buildFuselageGeometry()), hullMat);
  fuselageMesh.castShadow = true;
  fuselageMesh.receiveShadow = true;
  root.add(fuselageMesh);

  // Rear tail brass collar ring
  const tailCollar = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.184, 0.02, 12, 30)), trimMat);
  tailCollar.position.set(0, 0.105, 1.56);
  root.add(tailCollar);

  // Cheek cooling scoops with sculpted multi-louver gill vanes
  for (const side of [-1, 1] as const) {
    const cheek = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.062, 0.58, 8, 16)), trimMat);
    cheek.rotation.x = Math.PI / 2;
    cheek.position.set(side * 0.34, -0.08, -1.28);
    cheek.rotation.z = side * -0.14;
    cheek.castShadow = true;
    root.add(cheek);

    // Sculpted recessed intake grille & triple angled gill louvers
    const grille = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.036, 0.18, 6, 10)), darkMetalMat);
    grille.rotation.x = Math.PI / 2;
    grille.scale.set(0.65, 1, 0.85);
    grille.position.set(side * 0.378, -0.078, -1.04);
    root.add(grille);

    for (let li = 0; li < 3; li++) {
      const vane = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.012, 0.012, 0.072, 8)), trimMat);
      vane.rotation.x = 0.25;
      vane.rotation.z = side * 0.2;
      vane.position.set(side * 0.388, -0.078, -1.11 + li * 0.065);
      root.add(vane);
    }
  }

  // ---- Sculpted Ventral Aerodynamic Keel Fairing ----
  const bellyKeel = new THREE.Mesh(trackGeo(buildBellyKeelGeometry()), trimMat);
  bellyKeel.position.set(0, -0.34, -0.58);
  bellyKeel.castShadow = true;
  root.add(bellyKeel);

  // ---- Brushed-Brass Nose Cowling & Spinning Laminated Mahogany Propeller ----
  const cowlingGroup = new THREE.Group();
  cowlingGroup.position.set(0, -0.02, -1.94);

  const cowlingLip = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.165, 0.048, 14, 34)), trimMat);
  cowlingLip.position.set(0, 0, -0.02);
  cowlingLip.castShadow = true;
  cowlingGroup.add(cowlingLip);

  const radiator = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 22)), darkMetalMat);
  radiator.rotation.x = Math.PI / 2;
  radiator.position.set(0, 0, -0.01);
  cowlingGroup.add(radiator);

  // Brass spinner cone & backplate
  const spinnerPts = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.138, 0.0),
    new THREE.Vector2(0.13, 0.11),
    new THREE.Vector2(0.074, 0.22),
    new THREE.Vector2(0.002, 0.295),
  ];
  const spinner = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(spinnerPts, 28)), trimMat);
  spinner.rotation.x = -Math.PI / 2;
  spinner.position.set(0, 0, -0.04);
  spinner.castShadow = true;
  cowlingGroup.add(spinner);

  // Sculpted twisted laminated-mahogany 2-blade propeller with brass tip sheathing
  const propGroup = new THREE.Group();
  propGroup.position.set(0, 0, -0.14);
  const singleBladeGeo = trackGeo(buildPropBladeGeometry());
  const tipCapGeo = trackGeo(new THREE.CylinderGeometry(0.03, 0.056, 0.14, 12));
  tipCapGeo.scale(1.0, 1.0, 0.34);

  for (const s of [-1, 1] as const) {
    const blade = new THREE.Mesh(singleBladeGeo, propMat);
    if (s === -1) blade.rotation.z = Math.PI;
    propGroup.add(blade);

    const tipSheath = new THREE.Mesh(tipCapGeo, trimMat);
    tipSheath.position.set(0, 0.68, 0);
    tipSheath.rotation.y = 0.2;
    blade.add(tipSheath);
  }
  cowlingGroup.add(propGroup);

  // Radial motion-blurred 2-blade propeller arc disc
  const blurDisc = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.62, 1.62)), propBlurMat);
  blurDisc.position.set(0, 0, -0.148);
  cowlingGroup.add(blurDisc);

  root.add(cowlingGroup);

  // ---- Cockpit Tub, Leather Aviator Pilot & Tinted Brass-Framed Canopy ----
  const cockpitWell = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.28, 0.24, 0.22, 20)), darkMetalMat);
  cockpitWell.scale.set(0.95, 1, 2.05);
  cockpitWell.position.set(0, 0.30, -0.45);
  root.add(cockpitWell);

  // Rounded leather headrest cushion
  const seatBack = new THREE.Mesh(trackGeo(buildSeatBackGeometry()), leatherMat);
  seatBack.position.set(0, 0.42, -0.17);
  seatBack.rotation.x = -0.22;
  root.add(seatBack);

  // Aviator leather helmet & brass-rimmed glass goggles
  const pilotHead = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.125, 18, 14)), leatherMat);
  pilotHead.position.set(0, 0.50, -0.42);
  root.add(pilotHead);

  const gogglesBand = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.115, 0.016, 8, 22)), trimMat);
  gogglesBand.rotation.x = Math.PI / 2;
  gogglesBand.position.set(0, 0.535, -0.44);
  root.add(gogglesBand);

  for (const s of [-1, 1] as const) {
    const lensRim = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.036, 0.008, 6, 14)), trimMat);
    lensRim.position.set(s * 0.044, 0.532, -0.548);
    root.add(lensRim);
  }

  const scarfKnot = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.11, 0.034, 8, 18)), pilotScarfMat);
  scarfKnot.rotation.x = Math.PI / 2;
  scarfKnot.position.set(0, 0.39, -0.41);
  root.add(scarfKnot);

  // Glass teardrop canopy (crisp tinted aviation glass reflecting golden-hour sky IBL)
  const canopyGeo = trackGeo(new THREE.SphereGeometry(0.32, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.54));
  const canopyMesh = new THREE.Mesh(canopyGeo, canopyMat);
  canopyMesh.scale.set(0.98, 0.96, 2.15);
  canopyMesh.position.set(0, 0.29, -0.42);
  canopyMesh.renderOrder = 2;
  root.add(canopyMesh);

  // Curved brass canopy frame base ring & arches
  const canopyBaseRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.32, 0.022, 10, 32)), trimMat);
  canopyBaseRing.rotation.x = Math.PI / 2;
  canopyBaseRing.scale.set(0.98, 2.14, 1);
  canopyBaseRing.position.set(0, 0.31, -0.42);
  root.add(canopyBaseRing);

  const archPositions = [-0.68, -0.36];
  for (const az of archPositions) {
    const tNorm = (az + 0.42) / 0.68;
    const scaleFactor = Math.sqrt(Math.max(0.35, 1 - tNorm * tNorm));
    const arch = new THREE.Mesh(
      trackGeo(new THREE.TorusGeometry(0.305 * scaleFactor, 0.016, 8, 22, Math.PI)),
      trimMat,
    );
    arch.position.set(0, 0.30, az);
    arch.scale.set(1.0, 0.96 / Math.max(0.6, scaleFactor), 1.0);
    root.add(arch);
  }

  // Subtle brass dorsal radio mast behind the canopy
  const mast = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.008, 0.018, 0.22, 8)), trimMat);
  mast.position.set(0, 0.44, 0.34);
  mast.rotation.x = 0.28;
  root.add(mast);

  // ---- Main Wings (flush procedural livery + ribs + roundels), Winglets, Nav Lights & Tapered Ailerons ----
  const aileronLeftPivot = new THREE.Group();
  const aileronRightPivot = new THREE.Group();
  const leftTipAnchor = new THREE.Object3D();
  const rightTipAnchor = new THREE.Object3D();
  const beaconSprites: THREE.Sprite[] = [];
  const diveGlowSprites: THREE.Sprite[] = [];

  for (const side of [-1, 1] as const) {
    const wing = new THREE.Mesh(trackGeo(buildWingGeometry(side)), wingMat);
    wing.castShadow = true;
    wing.receiveShadow = true;
    root.add(wing);

    // Root aerodynamic brass fillet fairing
    const fillet = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.072, 0.78, 8, 12)), trimMat);
    fillet.rotation.x = Math.PI / 2;
    fillet.scale.set(0.75, 1.0, 0.9);
    fillet.position.set(side * 0.43, 0.04, -0.04);
    root.add(fillet);

    // Curved brushed-brass wingtip winglet
    const winglet = new THREE.Mesh(trackGeo(buildWingletGeometry(side)), trimMat);
    winglet.castShadow = true;
    root.add(winglet);

    // Sleek teardrop underwing brass actuator pods
    for (const fs of [0.46, 0.74]) {
      const st = sampleWingStation(fs);
      const pod = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.024, 0.16, 6, 10)), trimMat);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(side * st.xAbs, st.yBase - 0.028, st.zTrail - 0.08);
      root.add(pod);
    }

    // Authentic aviation navigation light: port (-X) crimson #ff5847, starboard (+X) emerald #3ee6a4
    const tipColor = side === -1 ? '#ff5847' : '#3ee6a4';
    const navPos = new THREE.Vector3(side * (WING_SPAN_HALF + 0.19), 0.765, 0.62);

    const housing = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.036, 0.075, 6, 10)), trimMat);
    housing.rotation.x = Math.PI / 2;
    housing.position.set(navPos.x - side * 0.015, navPos.y, navPos.z + 0.03);
    root.add(housing);

    const bulbMat = trackMat(
      new THREE.MeshBasicMaterial({
        color: tipColor,
      }),
    );
    const bulb = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.034, 12, 10)), bulbMat);
    bulb.position.copy(navPos);
    root.add(bulb);

    const spriteMat = trackMat(
      new THREE.SpriteMaterial({
        map: beaconTex,
        color: tipColor,
        transparent: true,
        opacity: 0.52,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const sprite = new THREE.Sprite(spriteMat);
    sprite.scale.set(0.24, 0.24, 1);
    sprite.position.copy(navPos);
    root.add(sprite);
    beaconSprites.push(sprite);

    // Subtle diegetic warm-amber dive-slingshot energy sheen at winglet trailing tip
    const diveMat = trackMat(
      new THREE.SpriteMaterial({
        map: beaconTex,
        color: '#f2b852',
        transparent: true,
        opacity: 0.0,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const diveSprite = new THREE.Sprite(diveMat);
    diveSprite.scale.set(0.18, 0.18, 1);
    diveSprite.position.set(side * (WING_SPAN_HALF + 0.18), 0.76, 0.66);
    diveSprite.visible = false;
    root.add(diveSprite);
    diveGlowSprites.push(diveSprite);

    // Attach world trail anchor cleanly to the winglet trailing peak
    const anchor = side === -1 ? leftTipAnchor : rightTipAnchor;
    anchor.position.set(side * (WING_SPAN_HALF + 0.18), 0.76, 0.67);
    root.add(anchor);

    // Articulated tapered airfoil wedge aileron computed straight from wing station math
    const stIn = sampleWingStation(AILERON_S_START);
    const stOut = sampleWingStation(AILERON_S_END);
    const midX = side * ((stIn.xAbs + stOut.xAbs) * 0.5);
    const midY = (stIn.yBase + stOut.yBase) * 0.5;
    const midZ = (stIn.zTrail + stOut.zTrail) * 0.5 - 0.015; // tucked slightly inside TE for zero gap
    const dx = stOut.xAbs - stIn.xAbs;
    const dz = stOut.zTrail - stIn.zTrail;
    const dy = stOut.yBase - stIn.yBase;
    const span = Math.hypot(dx, dy, dz);
    const yawAlign = Math.atan2(dz, dx) * -side;
    const rollAlign = Math.atan2(dy, dx) * side;

    const pivot = side === -1 ? aileronLeftPivot : aileronRightPivot;
    pivot.position.set(midX, midY, midZ);
    pivot.rotation.y = yawAlign;
    pivot.rotation.z = rollAlign;

    const rootChord = side === 1 ? 0.18 : 0.13;
    const tipChord = side === 1 ? 0.13 : 0.18;
    const rootThick = side === 1 ? 0.044 : 0.028;
    const tipThick = side === 1 ? 0.028 : 0.044;

    const aileronGeo = trackGeo(
      buildAirfoilWedgeGeometry(span, rootChord, tipChord, rootThick, tipThick),
    );
    const aileronMesh = new THREE.Mesh(aileronGeo, accentMat);
    aileronMesh.castShadow = true;
    pivot.add(aileronMesh);

    root.add(pivot);
  }

  // ---- T-Tail Assembly (Vertical Fin, Flush Swept Rudder, Horizontal Stabilizer, Flush Elevator) ----
  const vFin = new THREE.Mesh(trackGeo(buildVerticalFinGeometry()), vFinMat);
  vFin.position.set(0, 0.19, 1.05);
  vFin.castShadow = true;
  vFin.receiveShadow = true;
  root.add(vFin);

  // Articulated tapered airfoil wedge Rudder aligned to the exact fin trailing-edge sweep
  const finTeBotZ = 1.05 + 0.76;
  const finTeTopZ = 1.05 + 1.04;
  const finTeBotY = 0.19 + 0.02;
  const finTeTopY = 0.19 + 0.96;
  const rudderRake = Math.atan2(finTeTopZ - finTeBotZ, finTeTopY - finTeBotY);
  const rudderSpan = Math.hypot(finTeTopZ - finTeBotZ, finTeTopY - finTeBotY) - 0.10;

  const rudderPivot = new THREE.Group();
  rudderPivot.position.set(0, (finTeBotY + finTeTopY) * 0.5, (finTeBotZ + finTeTopZ) * 0.5 - 0.015);
  rudderPivot.rotation.x = rudderRake;

  const rudderGeo = trackGeo(buildAirfoilWedgeGeometry(rudderSpan, 0.25, 0.19, 0.056, 0.042));
  // Wedge spans along local X; rotate +90 deg around Z so span aligns with local +Y (up fin TE)
  rudderGeo.rotateZ(Math.PI / 2);
  const rudderMesh = new THREE.Mesh(rudderGeo, accentMat);
  rudderMesh.castShadow = true;
  rudderPivot.add(rudderMesh);

  // Subtle brass trim-tab fairing along rudder center trailing edge
  const rudderTab = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.014, 0.18, 6, 8)), trimMat);
  rudderTab.position.set(0, -0.02, 0.215);
  rudderPivot.add(rudderTab);
  root.add(rudderPivot);

  // Horizontal T-tail Stabilizer
  const hTail = new THREE.Mesh(trackGeo(buildHorizontalTailGeometry()), hTailMat);
  hTail.position.set(0, 1.19, 1.84);
  hTail.castShadow = true;
  hTail.receiveShadow = true;
  root.add(hTail);

  // Brass T-tail junction bullet fairing & streamlined curved tip fairings
  const tBullet = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.06, 0.58, 8, 14)), trimMat);
  tBullet.rotation.x = Math.PI / 2;
  tBullet.position.set(0, 1.19, 1.82);
  tBullet.castShadow = true;
  root.add(tBullet);

  for (const s of [-1, 1] as const) {
    const cap = new THREE.Mesh(trackGeo(new THREE.CapsuleGeometry(0.026, 0.16, 6, 10)), trimMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.set(s * 1.055, 1.19, 1.98);
    root.add(cap);
  }

  // Articulated tapered airfoil wedge Elevator seated flush along straight TE (z = 2.04)
  const elevatorPivot = new THREE.Group();
  elevatorPivot.position.set(0, 1.19, 2.025);
  const elevatorGeo = trackGeo(buildAirfoilWedgeGeometry(1.98, 0.175, 0.175, 0.042, 0.042));
  const elevatorMesh = new THREE.Mesh(elevatorGeo, accentMat);
  elevatorMesh.castShadow = true;
  elevatorPivot.add(elevatorMesh);

  // Subtle brass elevator hinge knuckles
  for (const hx of [-0.62, 0.62]) {
    const knuckle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 0.08, 8)), trimMat);
    knuckle.rotation.z = Math.PI / 2;
    knuckle.position.set(hx, 0, 0.01);
    elevatorPivot.add(knuckle);
  }
  root.add(elevatorPivot);

  // ---- Rear Brass Venturi Exhaust Cone & Sleek Mach-Cone Boost Plume ----
  const exhaustGroup = new THREE.Group();
  exhaustGroup.position.set(0, 0.115, 1.96);

  const nozzlePts = [
    new THREE.Vector2(0.142, 0.0),
    new THREE.Vector2(0.175, 0.09),
    new THREE.Vector2(0.152, 0.195),
    new THREE.Vector2(0.122, 0.195),
    new THREE.Vector2(0.112, 0.02),
  ];
  const nozzle = new THREE.Mesh(trackGeo(new THREE.LatheGeometry(nozzlePts, 26)), trimMat);
  nozzle.rotation.x = Math.PI / 2;
  nozzle.castShadow = true;
  exhaustGroup.add(nozzle);

  const throat = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.114, 22)), darkMetalMat);
  throat.position.set(0, 0, 0.055);
  exhaustGroup.add(throat);

  // Subtle hot burner ring deep inside nozzle (antique ivory-gold -> sapphire-white on boost)
  const burnerRingMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#f2cb78',
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const burnerRing = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.068, 0.104, 22)), burnerRingMat);
  burnerRing.position.set(0, 0, 0.085);
  exhaustGroup.add(burnerRing);

  // 3-tier crisp tapered sapphire-to-ivory-gold Mach-diamond plume
  const outerPlumeGeo = trackGeo(new THREE.CylinderGeometry(0.088, 0.004, 1.0, 20, 1, true));
  outerPlumeGeo.rotateX(Math.PI / 2);
  outerPlumeGeo.translate(0, 0, 0.5);
  const outerPlumeMat = trackMat(createPlumeMaterial('outer'));
  const outerPlume = new THREE.Mesh(outerPlumeGeo, outerPlumeMat);
  outerPlume.position.set(0, 0, 0.15);
  exhaustGroup.add(outerPlume);

  const midPlumeGeo = trackGeo(new THREE.CylinderGeometry(0.058, 0.003, 0.9, 18, 12, true));
  midPlumeGeo.rotateX(Math.PI / 2);
  midPlumeGeo.translate(0, 0, 0.45);
  const midPlumeMat = trackMat(createPlumeMaterial('mid'));
  const midPlume = new THREE.Mesh(midPlumeGeo, midPlumeMat);
  midPlume.position.set(0, 0, 0.15);
  exhaustGroup.add(midPlume);

  const innerPlumeGeo = trackGeo(new THREE.CylinderGeometry(0.031, 0.002, 0.56, 14, 1, true));
  innerPlumeGeo.rotateX(Math.PI / 2);
  innerPlumeGeo.translate(0, 0, 0.28);
  const innerPlumeMat = trackMat(createPlumeMaterial('inner'));
  const innerPlume = new THREE.Mesh(innerPlumeGeo, innerPlumeMat);
  innerPlume.position.set(0, 0, 0.15);
  exhaustGroup.add(innerPlume);

  // Tight refined exhaust nozzle halo sprite (bloom-safe antique-gold -> sapphire shimmer)
  const exhaustHaloMat = trackMat(
    new THREE.SpriteMaterial({
      map: beaconTex,
      color: '#e8c47a',
      transparent: true,
      opacity: 0.2,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    }),
  );
  const exhaustHalo = new THREE.Sprite(exhaustHaloMat);
  exhaustHalo.position.set(0, 0, 0.19);
  exhaustHalo.scale.set(0.32, 0.32, 1);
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
  const burnerCruiseColor = new THREE.Color('#e8be66');
  const burnerDiveColor = new THREE.Color('#ffaa38');
  const burnerBoostColor = new THREE.Color('#a8d2ff');
  const haloCruiseColor = new THREE.Color('#e2be72');
  const haloBoostColor = new THREE.Color('#6ca8ff');
  const haloDiveColor = new THREE.Color('#ffa634');

  let trailInitialized = false;
  let smoothSteerX = 0;
  let smoothSteerY = 0;
  let smoothBoostMix = 0;
  let explicitDiveCharge = 0;
  let smoothDiveCharge = 0;
  let propAngle = 0;
  let emitAccum = 0;
  let currentTrailWidth = 0.044;
  let currentTrailOpacity = 0.11;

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
      // Ribbon softly fans out along wake before dissolving
      const taper = THREE.MathUtils.lerp(1.0, 1.32, i / (TRAIL_SEGMENTS - 1));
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
    scratchWingDir.set(1, 0, 0).applyQuaternion(scratchQuat);
    if (scratchWingDir.lengthSq() > 1e-8) {
      scratchWingDir.normalize();
    } else {
      scratchWingDir.set(1, 0, 0);
    }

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
        tb.widths[i] = 0.044;
        tb.alphas[i] = 0.0;
      }
      writeTrailGeometry(tb);
    }
    trailInitialized = true;
    emitAccum = 0;
    explicitDiveCharge = 0;
    smoothDiveCharge = 0;
  }

  function setDiveCharge(charge: number): void {
    explicitDiveCharge = Number.isFinite(charge) ? THREE.MathUtils.clamp(charge, 0, 1) : 0;
  }

  function setLivery(id: LiveryId): void {
    const cfg = LIVERIES[id];
    const tex = getLiveryTextures(id);

    hullMat.map = tex.hullMap;
    hullMat.emissiveMap = tex.hullMap;
    hullMat.needsUpdate = true;
    wingMat.map = tex.wingMap;
    wingMat.emissiveMap = tex.wingMap;
    wingMat.needsUpdate = true;
    vFinMat.map = tex.vFinMap;
    vFinMat.emissiveMap = tex.vFinMap;
    vFinMat.needsUpdate = true;
    hTailMat.map = tex.hTailMap;
    hTailMat.emissiveMap = tex.hTailMap;
    hTailMat.needsUpdate = true;

    accentMat.color.set(cfg.stripeHex);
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
    const safeDt = Math.max(0, Math.min(dt, 0.05));
    const safeSpeed = Number.isFinite(speedRatio) ? THREE.MathUtils.clamp(speedRatio, 0, 1.35) : 0;
    const safeGraze = Number.isFinite(grazePulse) ? THREE.MathUtils.clamp(grazePulse, 0, 1) : 0;
    const lerpRate = 1 - Math.exp(-safeDt * 12);

    // Smooth control inputs for organic hinge response
    smoothSteerX = THREE.MathUtils.lerp(smoothSteerX, steerX, lerpRate);
    smoothSteerY = THREE.MathUtils.lerp(smoothSteerY, steerY, lerpRate);

    // Subtle diegetic dive-slingshot charge (combines explicit setDiveCharge() with pitch dive cue)
    const pitchDive = THREE.MathUtils.clamp((-root.rotation.x - 0.1) / 0.34, 0, 1);
    const autoDive = pitchDive * (0.4 + 0.6 * Math.min(1, safeSpeed));
    const targetDive = Math.max(explicitDiveCharge, autoDive);
    smoothDiveCharge = THREE.MathUtils.lerp(smoothDiveCharge, targetDive, 1 - Math.exp(-safeDt * 8));
    // Clear chase-distance amber burner cue ramping cleanly once diveCharge > 0.2
    const diveCue = THREE.MathUtils.smoothstep(smoothDiveCharge, 0.18, 0.78);
    const divePulse = 0.92 + 0.08 * Math.sin(elapsed * 20.0);

    // Physically accurate control surfaces:
    // Roll right (+steerX): left aileron trailing edge DOWN (+rotX), right UP (-rotX)
    aileronLeftPivot.rotation.x = THREE.MathUtils.clamp(smoothSteerX, -1, 1) * 0.44;
    aileronRightPivot.rotation.x = THREE.MathUtils.clamp(-smoothSteerX, -1, 1) * 0.44;

    // Climb (+steerY): elevator trailing edge UP (-rotX)
    elevatorPivot.rotation.x = THREE.MathUtils.clamp(-smoothSteerY, -1, 1) * 0.40;

    // Turn right (+steerX): rudder trailing edge RIGHT (+rotY)
    rudderPivot.rotation.y = THREE.MathUtils.clamp(smoothSteerX, -1, 1) * 0.36;

    // Spinning mahogany propeller & dynamic radial motion-blur arc disc
    const propSpeed = 26 + safeSpeed * 36 + (boosting ? 28 : 0);
    propAngle = (propAngle + safeDt * propSpeed) % (Math.PI * 2);
    propGroup.rotation.z = propAngle;
    blurDisc.rotation.z = propAngle * 0.42 + elapsed * 3.1;
    propBlurMat.opacity = THREE.MathUtils.clamp(0.42 + safeSpeed * 0.24 + (boosting ? 0.16 : 0), 0.34, 0.82);

    // Subtle pulsing navigation tip beacons + diegetic warm-amber dive-slingshot sheen
    const pulse = 0.72 + 0.28 * Math.sin(elapsed * 4.8);
    const diveShimmer = 0.84 + 0.16 * Math.sin(elapsed * 16.0);
    for (let i = 0; i < beaconSprites.length; i++) {
      const s = 0.22 + pulse * 0.08 + safeGraze * 0.14;
      beaconSprites[i].scale.set(s, s, 1);
      (beaconSprites[i].material as THREE.SpriteMaterial).opacity = 0.44 + pulse * 0.28;
    }
    for (let i = 0; i < diveGlowSprites.length; i++) {
      const active = smoothDiveCharge > 0.025;
      diveGlowSprites[i].visible = active;
      if (active) {
        const ds = 0.18 + smoothDiveCharge * 0.36 * diveShimmer + diveCue * 0.1;
        diveGlowSprites[i].scale.set(ds, ds, 1);
        (diveGlowSprites[i].material as THREE.SpriteMaterial).opacity = Math.min(
          0.52,
          (smoothDiveCharge * 0.42 + diveCue * 0.1) * diveShimmer,
        );
      }
    }

    // Dynamic crisp sapphire-to-ivory-gold Mach-diamond boost plume (warm amber on dive slingshot)
    const targetBoostMix = boosting ? 1.0 : Math.max(0, (safeSpeed - 0.56) * 0.92);
    smoothBoostMix = THREE.MathUtils.lerp(smoothBoostMix, targetBoostMix, 1 - Math.exp(-safeDt * 9));

    const plumePulse = 0.91 + 0.06 * Math.sin(elapsed * 44.0) + 0.03 * Math.sin(elapsed * 73.0);
    const outerLen = (0.34 + smoothBoostMix * 2.25 + safeSpeed * 0.26 + diveCue * 0.55) * plumePulse;
    const outerRad = 0.78 + smoothBoostMix * 0.32 + diveCue * 0.18;
    outerPlume.scale.set(outerRad, outerRad, outerLen);
    outerPlumeMat.uniforms.uTime.value = elapsed;
    outerPlumeMat.uniforms.uIntensity.value = Math.min(1.0, 0.18 + smoothBoostMix * 0.82 + diveCue * 0.28);
    outerPlumeMat.uniforms.uDiveCharge.value = diveCue;

    midPlume.scale.set(outerRad * 0.84, outerRad * 0.84, outerLen * 0.94);
    midPlumeMat.uniforms.uTime.value = elapsed * 1.14;
    midPlumeMat.uniforms.uIntensity.value = Math.min(1.06, 0.16 + smoothBoostMix * 0.9 + diveCue * 0.24);
    midPlumeMat.uniforms.uDiveCharge.value = diveCue;

    innerPlume.scale.set(outerRad * 0.76, outerRad * 0.76, outerLen * 0.68);
    innerPlumeMat.uniforms.uTime.value = elapsed * 1.28;
    innerPlumeMat.uniforms.uIntensity.value = Math.min(1.1, 0.22 + smoothBoostMix * 0.88 + diveCue * 0.2);
    innerPlumeMat.uniforms.uDiveCharge.value = diveCue;

    burnerRingMat.color
      .copy(burnerCruiseColor)
      .lerp(burnerDiveColor, diveCue * 0.85)
      .lerp(burnerBoostColor, smoothBoostMix * (0.75 - diveCue * 0.25));
    burnerRingMat.opacity = Math.min(
      0.92,
      0.2 + smoothBoostMix * 0.54 + smoothDiveCharge * 0.18 + diveCue * 0.22 * divePulse,
    );

    const haloSize =
      0.26 + smoothBoostMix * 0.42 + smoothDiveCharge * 0.18 + diveCue * 0.44 * divePulse + safeGraze * 0.16;
    exhaustHalo.scale.set(haloSize, haloSize, 1);
    exhaustHaloMat.color
      .copy(haloCruiseColor)
      .lerp(haloDiveColor, Math.min(1, smoothDiveCharge * 0.45 + diveCue * 0.55))
      .lerp(haloBoostColor, smoothBoostMix * (0.72 - diveCue * 0.32));
    exhaustHaloMat.opacity = Math.min(
      0.62,
      0.1 + smoothBoostMix * 0.28 + smoothDiveCharge * 0.14 + diveCue * 0.28 * divePulse,
    );

    // Update world-space wingtip ribbons
    if (!root.visible) return;
    if (!trailInitialized) {
      resetTrails();
    }

    root.updateMatrixWorld(true);
    leftTipAnchor.getWorldPosition(scratchLeftPos);
    rightTipAnchor.getWorldPosition(scratchRightPos);
    root.getWorldQuaternion(scratchQuat);
    scratchWingDir.set(1, 0, 0).applyQuaternion(scratchQuat);
    if (scratchWingDir.lengthSq() > 1e-8) {
      scratchWingDir.normalize();
    } else {
      scratchWingDir.set(1, 0, 0);
    }

    // High-G bank / pull detection so straight cruise stays delicate silky mist whispers
    const steerMag = Math.min(1, Math.hypot(smoothSteerX, smoothSteerY * 0.85));
    const bankAngleG = Math.min(1, Math.abs(Math.sin(root.rotation.z)) * 1.15);
    const highG = THREE.MathUtils.clamp((Math.max(steerMag, bankAngleG * 0.85) - 0.24) / 0.76, 0, 1);
    const highGEased = highG * highG;

    const targetWidth =
      0.039 +
      safeSpeed * 0.014 +
      highGEased * 0.072 +
      smoothDiveCharge * 0.044 +
      (boosting ? 0.092 : 0.0) +
      (rolling ? 0.1 : 0.0) +
      safeGraze * 0.068;
    const targetOpacity =
      0.105 +
      safeSpeed * 0.045 +
      highGEased * 0.165 +
      smoothDiveCharge * 0.14 +
      (boosting ? 0.22 : 0.0) +
      (rolling ? 0.25 : 0.0) +
      safeGraze * 0.16;
    currentTrailWidth = THREE.MathUtils.lerp(currentTrailWidth, targetWidth, 1 - Math.exp(-safeDt * 10));
    currentTrailOpacity = THREE.MathUtils.lerp(
      currentTrailOpacity,
      Math.min(0.46, targetOpacity),
      1 - Math.exp(-safeDt * 10),
    );

    const glowMix = Math.max(smoothBoostMix, rolling ? 0.88 : 0, highGEased * 0.65, safeGraze);
    leftTrail.material.uniforms.uBoostMix.value = glowMix;
    leftTrail.material.uniforms.uDiveCharge.value = smoothDiveCharge;
    leftTrail.material.uniforms.uOpacity.value = currentTrailOpacity;
    rightTrail.material.uniforms.uBoostMix.value = glowMix;
    rightTrail.material.uniforms.uDiveCharge.value = smoothDiveCharge;
    rightTrail.material.uniforms.uOpacity.value = currentTrailOpacity;

    // Fixed-cadence stamp so trail length stays silky & consistent across refresh rates
    emitAccum += safeDt;
    const stampStep = 1 / 60;
    if (emitAccum >= stampStep) {
      emitAccum = Math.min(emitAccum - stampStep, stampStep);
      const flare = Math.max(boosting ? 1 : 0, rolling ? 1 : 0, highGEased * 0.85, smoothDiveCharge * 0.72, safeGraze);
      const stampAlpha = THREE.MathUtils.clamp(0.48 + safeSpeed * 0.14 + flare * 0.38, 0, 1);
      shiftAndStamp(leftTrail, scratchLeftPos, scratchWingDir, currentTrailWidth, stampAlpha);
      shiftAndStamp(rightTrail, scratchRightPos, scratchWingDir, currentTrailWidth, stampAlpha);
      writeTrailGeometry(leftTrail);
      writeTrailGeometry(rightTrail);
    } else {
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
    for (const t of disposablesTex) t.dispose();
    for (const g of disposablesGeo) g.dispose();
    for (const m of disposablesMat) m.dispose();
  }

  return {
    root,
    trailGroup,
    setLivery,
    setDiveCharge,
    resetTrails,
    setVisible,
    update,
    dispose,
  };
}
