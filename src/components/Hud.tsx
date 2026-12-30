import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import {
  Award,
  Camera,
  Crosshair,
  Pause,
  RotateCcw,
  RotateCw,
  Sparkles,
  Volume2,
  VolumeX,
  Wind,
} from 'lucide-react';
import { WORLD_CONSTANTS } from '../game/types';
import type { CalloutTone, CameraMode, HudSnapshot } from '../game/types';

type HudExtended = HudSnapshot & {
  splitDelta?: number | null;
  splitLabel?: string | null;
  diveCharge?: number;
  mineWarning?: number;
  hull?: number;
  maxHull?: number;
  kills?: number;
  wave?: number;
  enemiesAlive?: number;
  isFiring?: boolean;
  lockActive?: boolean;
  lockX?: number;
  lockY?: number;
  lockHpRatio?: number;
  incomingShot?: boolean;
};

function useCompactOrTouch(): boolean {
  const [compactOrTouch, setCompactOrTouch] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const matchesMedia =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(max-width: 720px), (pointer: coarse)').matches;
    return hasTouch || matchesMedia;
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq =
      typeof window.matchMedia === 'function'
        ? window.matchMedia('(max-width: 720px), (pointer: coarse)')
        : null;

    const update = () => {
      const hasTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      setCompactOrTouch(hasTouch || Boolean(mq?.matches));
    };

    update();
    if (mq) {
      mq.addEventListener('change', update);
    }
    window.addEventListener('resize', update);
    return () => {
      if (mq) {
        mq.removeEventListener('change', update);
      }
      window.removeEventListener('resize', update);
    };
  }, []);

  return compactOrTouch;
}

function triggerHaptic(ms: number): void {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(ms);
    } catch {
      // Ignore unsupported vibration environments
    }
  }
}

export interface HudProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onPause: () => void;
  onCycleCamera: () => void;
  onTouchBoost: (active: boolean) => void;
  onTouchRoll: (dir: number) => void;
  onFireStart?: () => void;
  onFireEnd?: () => void;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  close: 'Close',
  cinema: 'Cinema',
};

const COMBO_RADIUS = 22.5;
const COMBO_CIRCUMFERENCE = 2 * Math.PI * COMBO_RADIUS;

/** Helper to construct a centered upward-facing circular arc path */
function describeArc(cx: number, cy: number, r: number, halfSpanDeg: number): string {
  const rad = (halfSpanDeg * Math.PI) / 180;
  const x1 = cx - Math.sin(rad) * r;
  const y1 = cy - Math.cos(rad) * r;
  const x2 = cx + Math.sin(rad) * r;
  const y2 = cy - Math.cos(rad) * r;
  return `M ${x1.toFixed(2)} ${y1.toFixed(2)} A ${r} ${r} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`;
}

const ARC_CX = 190;
const ARC_CY = 250;
const SPEED_ARC_PATH = describeArc(ARC_CX, ARC_CY, 224, 39);
const BOOST_ARC_PATH = describeArc(ARC_CX, ARC_CY, 209, 32);

const ARC_TICKS = [-39, -19.5, 0, 19.5, 39].map((deg) => {
  const rad = (deg * Math.PI) / 180;
  const rInner = deg === 0 ? 216 : 219;
  const rOuter = deg === 0 ? 232 : 229;
  return {
    deg,
    x1: ARC_CX + Math.sin(rad) * rInner,
    y1: ARC_CY - Math.cos(rad) * rInner,
    x2: ARC_CX + Math.sin(rad) * rOuter,
    y2: ARC_CY - Math.cos(rad) * rOuter,
    major: deg === 0 || Math.abs(deg) === 39,
  };
});

function renderCalloutIcon(tone: CalloutTone): React.JSX.Element | null {
  switch (tone) {
    case 'thermal':
      return <Wind size={17} strokeWidth={2.2} aria-hidden="true" />;
    case 'shard':
      return <Sparkles size={16} strokeWidth={2.2} aria-hidden="true" />;
    case 'best':
      return <Award size={17} strokeWidth={2.2} aria-hidden="true" />;
    default:
      return null;
  }
}

export function Hud({
  hud,
  onToggleMute,
  onPause,
  onCycleCamera,
  onTouchBoost,
  onTouchRoll,
  onFireStart,
  onFireEnd,
}: HudProps): React.JSX.Element | null {
  const isCompactOrTouch = useCompactOrTouch();
  const firePointerIdRef = useRef<number | null>(null);
  const boostPointerIdRef = useRef<number | null>(null);
  const onFireEndRef = useRef(onFireEnd);
  const onTouchBoostRef = useRef(onTouchBoost);

  useEffect(() => {
    onFireEndRef.current = onFireEnd;
    onTouchBoostRef.current = onTouchBoost;
  }, [onFireEnd, onTouchBoost]);

  useEffect(() => {
    if (hud.phase !== 'playing') {
      if (firePointerIdRef.current !== null) {
        firePointerIdRef.current = null;
        onFireEndRef.current?.();
      }
      if (boostPointerIdRef.current !== null) {
        boostPointerIdRef.current = null;
        onTouchBoostRef.current(false);
      }
    }
  }, [hud.phase]);

  useEffect(() => {
    return () => {
      if (firePointerIdRef.current !== null) {
        firePointerIdRef.current = null;
        onFireEndRef.current?.();
      }
      if (boostPointerIdRef.current !== null) {
        boostPointerIdRef.current = null;
        onTouchBoostRef.current(false);
      }
    };
  }, []);

  if (hud.phase !== 'playing') {
    return null;
  }

  const hudExt = hud as HudExtended;
  const diveCharge = Math.max(0, Math.min(1, hudExt.diveCharge ?? 0));
  const mineWarning = Math.max(0, Math.min(1, hudExt.mineWarning ?? 0));
  const splitDelta =
    typeof hudExt.splitDelta === 'number' && Number.isFinite(hudExt.splitDelta)
      ? hudExt.splitDelta
      : null;
  const splitLabel = typeof hudExt.splitLabel === 'string' ? hudExt.splitLabel : null;
  const splitIsAhead = splitDelta !== null && splitDelta <= 0;
  const formattedSplit =
    splitDelta === null ? '' : `${splitDelta > 0 ? '+' : ''}${splitDelta.toFixed(1)}s`;

  // Combat telemetry (all safely defaulted for standalone compatibility)
  const maxHull = Math.max(1, Math.min(6, Math.round(hudExt.maxHull ?? 3)));
  const hull =
    hudExt.hull === undefined
      ? maxHull
      : Math.max(0, Math.min(maxHull, hudExt.hull <= 0 ? 0 : Math.ceil(hudExt.hull)));
  const incomingShot = Boolean(hudExt.incomingShot);
  const isFiring = Boolean(hudExt.isFiring);
  const wave = Math.max(0, Math.round(hudExt.wave ?? 0));
  const kills = Math.max(0, Math.round(hudExt.kills ?? 0));
  const enemiesAlive = Math.max(0, Math.round(hudExt.enemiesAlive ?? 0));
  const showCombatBadge = wave > 0 || kills > 0;
  const hullCritical = hull === 1;

  const hasLockCoords =
    Boolean(hudExt.lockActive) &&
    typeof hudExt.lockX === 'number' &&
    Number.isFinite(hudExt.lockX) &&
    typeof hudExt.lockY === 'number' &&
    Number.isFinite(hudExt.lockY);
  const lockMinX = isCompactOrTouch ? 0.11 : 0.05;
  const lockMaxX = isCompactOrTouch ? 0.89 : 0.95;
  const lockMinY = isCompactOrTouch ? 0.13 : 0.08;
  const lockMaxY = isCompactOrTouch ? 0.84 : 0.88;
  const clampedLockX = hasLockCoords
    ? Math.max(lockMinX, Math.min(lockMaxX, hudExt.lockX ?? 0.5))
    : 0.5;
  const clampedLockY = hasLockCoords
    ? Math.max(lockMinY, Math.min(lockMaxY, hudExt.lockY ?? 0.5))
    : 0.5;
  const lockHpRatio = Math.max(0, Math.min(1, hudExt.lockHpRatio ?? 1));

  const clampedSpeed = Math.max(0, Math.min(1, hud.speedRatio));
  const clampedBoost = Math.max(0, Math.min(1, hud.boost));
  const clampedRoll = Math.max(0, Math.min(1, hud.rollCooldown));
  const rollReady = clampedRoll >= 0.99 && !hud.isRolling;

  const comboOffset = COMBO_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, hud.comboTimer)));
  const ringsInSector = hud.ringsPassed % WORLD_CONSTANTS.RINGS_PER_SECTOR;

  const bankDeg = (-hud.bankAngle * 180) / Math.PI;
  const reticleOffsetX = Math.max(-1, Math.min(1, hud.reticleX)) * 60;
  const reticleOffsetY = Math.max(-1, Math.min(1, hud.reticleY)) * 42;
  const isCinema = hud.cameraMode === 'cinema';
  const reticlePipColor = isFiring
    ? '#ffd976'
    : hud.isRolling
      ? '#ffaa78'
      : hud.isBoosting
        ? '#ffd877'
        : hud.inThermal
          ? '#7de6de'
          : '#fbf6ec';

  const boostArcColor = hud.isBoosting
    ? '#ffe28e'
    : hud.boost > 0.22
      ? '#f0b956'
      : '#e27b52';

  const handleUtilityClick =
    (action: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
      e.currentTarget.blur();
      action();
    };

  const handleFirePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (firePointerIdRef.current !== null && firePointerIdRef.current !== e.pointerId) {
      return;
    }
    firePointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture
    }
    triggerHaptic(12);
    onFireStart?.();
  };

  const releaseFirePointer = (e: React.PointerEvent<HTMLButtonElement>, checkCapture = false) => {
    e.stopPropagation();
    if (checkCapture) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          return;
        }
      } catch {
        // Proceed to release
      }
    }
    if (firePointerIdRef.current === e.pointerId) {
      firePointerIdRef.current = null;
      onFireEnd?.();
    }
  };

  const handleBoostPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (boostPointerIdRef.current !== null && boostPointerIdRef.current !== e.pointerId) {
      return;
    }
    boostPointerIdRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture
    }
    triggerHaptic(8);
    onTouchBoost(true);
  };

  const releaseBoostPointer = (e: React.PointerEvent<HTMLButtonElement>, checkCapture = false) => {
    e.stopPropagation();
    if (checkCapture) {
      try {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          return;
        }
      } catch {
        // Proceed to release
      }
    }
    if (boostPointerIdRef.current === e.pointerId) {
      boostPointerIdRef.current = null;
      onTouchBoost(false);
    }
  };

  const rootClassName = [
    'hud-root',
    hud.sunSurge ? 'is-surge' : '',
    isCompactOrTouch ? 'is-touch' : '',
    isFiring ? 'is-firing' : '',
    incomingShot ? 'is-incoming' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const combatAriaLabel = [
    wave > 0 ? `Wave ${wave}` : null,
    enemiesAlive > 0 ? `${enemiesAlive} hostiles` : null,
    `${kills} knockouts`,
  ]
    .filter(Boolean)
    .join(', ');

  return (
    <div className={rootClassName} aria-live="polite">
      {/* Subtle atmospheric top scrim so ivory/brass score & sector pop over bright sun glare */}
      <div className="hud-top-scrim" aria-hidden="true" />

      {/* Ultra-subtle warm golden perimeter vignette during Boost / SUNSURGE */}
      {(hud.isBoosting || hud.sunSurge) && (
        <div
          className={`hud-boost-vignette${hud.sunSurge ? ' is-surge' : ''}`}
          aria-hidden="true"
        />
      )}

      {/* Near-Miss Amber Edge Pulse */}
      {hud.nearMissPulse > 0.01 && (
        <div
          className="hud-graze-pulse"
          aria-hidden="true"
          style={{ opacity: Math.min(1, hud.nearMissPulse) }}
        />
      )}

      {/* Proximity Mine Warning Amber Edge Pulse */}
      {mineWarning > 0.1 && (
        <div
          className="hud-mine-warning"
          aria-hidden="true"
          style={{ opacity: Math.min(1, mineWarning) }}
        />
      )}

      {/* Subtle Coral Incoming Shot Edge Pulse */}
      {incomingShot && <div className="hud-incoming-pulse" aria-hidden="true" />}

      {/* Thermal Lift Seafoam Shimmer */}
      {hud.inThermal && <div className="hud-thermal-veil" aria-hidden="true" />}

      {/* Delicate Diegetic Brass Aiming & Flight-Path Reticle (faded to 0 in Cinema Orbit) */}
      <div
        className={`hud-reticle${isCinema ? ' is-cinema' : ''}${hasLockCoords ? ' is-locked-away' : ''}${isFiring ? ' is-firing' : ''}`}
        aria-hidden="true"
        style={{
          transform: `translate(${reticleOffsetX.toFixed(1)}px, ${reticleOffsetY.toFixed(1)}px) rotate(${bankDeg.toFixed(2)}deg)`,
        }}
      >
        <svg className="hud-reticle-svg" viewBox="0 0 112 44" fill="none">
          {/* Crisp high-contrast slate backing hairline for sky/sun legibility */}
          <g stroke="rgba(12, 26, 40, 0.58)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 16 22 H 40 L 44 25" />
            <path d="M 96 22 H 72 L 68 25" />
            <line x1="28" y1="19" x2="28" y2="22" />
            <line x1="84" y1="19" x2="84" y2="22" />
            <path d="M 48.5 14 A 11 11 0 0 1 63.5 14" />
            <path d="M 48.5 30 A 11 11 0 0 0 63.5 30" />
          </g>
          {/* Delicate burnished brass horizon hairlines & micro arcs */}
          <g stroke="#f7dc96" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 16 22 H 40 L 44 25" />
            <path d="M 96 22 H 72 L 68 25" />
            <line x1="28" y1="19" x2="28" y2="22" strokeOpacity="0.82" />
            <line x1="84" y1="19" x2="84" y2="22" strokeOpacity="0.82" />
            <path d="M 48.5 14 A 11 11 0 0 1 63.5 14" strokeOpacity="0.72" />
            <path d="M 48.5 30 A 11 11 0 0 0 63.5 30" strokeOpacity="0.72" />
          </g>
          {/* Center aiming pip */}
          <circle
            cx="56"
            cy="22"
            r={isFiring ? 1.8 : 1.9}
            fill={reticlePipColor}
            stroke="rgba(12, 26, 40, 0.65)"
            strokeWidth="0.85"
          />
          <circle
            cx="56"
            cy="22"
            r={isFiring ? 4.8 : hud.isBoosting ? 7 : 5.5}
            stroke="rgba(12, 26, 40, 0.32)"
            strokeWidth="1.6"
          />
          <circle
            cx="56"
            cy="22"
            r={isFiring ? 4.8 : hud.isBoosting ? 7 : 5.5}
            stroke={reticlePipColor}
            strokeOpacity={isFiring ? 0.9 : hud.isBoosting ? 0.78 : 0.48}
            strokeWidth="0.9"
          />
        </svg>
      </div>

      {/* Diegetic Brass Target-Lock Brackets & Coral-to-Gold HP Arc */}
      {hasLockCoords && (
        <div
          className={`hud-lock-reticle${isFiring ? ' is-firing' : ''}`}
          aria-hidden="true"
          style={{
            left: `${(clampedLockX * 100).toFixed(2)}%`,
            top: `${(clampedLockY * 100).toFixed(2)}%`,
          }}
        >
          <svg className="hud-lock-svg" viewBox="0 0 88 88" fill="none">
            <defs>
              <linearGradient id="lockHpGrad" x1="18" y1="68" x2="70" y2="20" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#ef6e4e" />
                <stop offset="52%" stopColor="#f3a655" />
                <stop offset="100%" stopColor="#f8dd89" />
              </linearGradient>
            </defs>

            {/* HP arc slate backing & subtle brass rail */}
            <circle
              cx="44"
              cy="44"
              r="25"
              stroke="rgba(10, 22, 34, 0.56)"
              strokeWidth="3.6"
              strokeOpacity="0.85"
            />
            <circle
              cx="44"
              cy="44"
              r="25"
              stroke="rgba(247, 220, 150, 0.2)"
              strokeWidth="1.1"
            />
            {/* Live coral-to-gold enemy HP arc */}
            <circle
              cx="44"
              cy="44"
              r="25"
              pathLength={100}
              stroke="url(#lockHpGrad)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeDasharray="100"
              strokeDashoffset={100 - lockHpRatio * 100}
              transform="rotate(-90 44 44)"
            />

            {/* Rotating antique-gold corner brackets */}
            <g className="hud-lock-brackets">
              <g
                stroke="rgba(10, 22, 34, 0.65)"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M 14 28 V 16 H 26" />
                <path d="M 62 16 H 74 V 28" />
                <path d="M 74 60 V 72 H 62" />
                <path d="M 26 72 H 14 V 60" />
              </g>
              <g
                stroke={isFiring ? '#fff0aa' : '#f5d27b'}
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M 14 28 V 16 H 26" />
                <path d="M 62 16 H 74 V 28" />
                <path d="M 74 60 V 72 H 62" />
                <path d="M 26 72 H 14 V 60" />
              </g>
            </g>

            {/* Cardinal sight micro-ticks */}
            <g stroke="#f5d27b" strokeWidth="1.1" strokeLinecap="round" strokeOpacity="0.86">
              <line x1="44" y1="10" x2="44" y2="15" />
              <line x1="44" y1="73" x2="44" y2="78" />
              <line x1="10" y1="44" x2="15" y2="44" />
              <line x1="73" y1="44" x2="78" y2="44" />
            </g>

            {/* Center diamond sight pip */}
            <rect
              x="41.5"
              y="41.5"
              width="5"
              height="5"
              rx="0.8"
              transform="rotate(45 44 44)"
              fill={isFiring ? '#fff3bc' : '#f28b62'}
              stroke="rgba(10, 22, 34, 0.72)"
              strokeWidth="1"
            />
          </svg>
          <span className="hud-lock-tag">LOCK</span>
        </div>
      )}

      {/* Top Row */}
      <header className="hud-top">
        {/* Top-Left Score, Combo & Brass Aegis Shield Pips */}
        <div className="hud-score-cluster">
          <div className="hud-score-row">
            <div className={`hud-score${hud.sunSurge ? ' is-surge' : ''}`} aria-label={`Score ${hud.score}`}>
              {hud.score.toLocaleString('en-US')}
            </div>

            {hud.combo > 1 && (
              <div
                key={hud.combo}
                className={`hud-combo${hud.sunSurge ? ' is-surge' : ''}`}
                aria-label={`Combo multiplier ${hud.combo}`}
              >
                <svg className="hud-combo-ring" viewBox="0 0 52 52" aria-hidden="true">
                  <circle
                    cx="26"
                    cy="26"
                    r={COMBO_RADIUS}
                    fill="none"
                    stroke="rgba(251, 246, 236, 0.24)"
                    strokeWidth="2.6"
                  />
                  <circle
                    cx="26"
                    cy="26"
                    r={COMBO_RADIUS}
                    fill="none"
                    stroke={hud.sunSurge ? '#ffe987' : '#f5c96b'}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeDasharray={COMBO_CIRCUMFERENCE}
                    strokeDashoffset={comboOffset}
                  />
                </svg>
                <span className="hud-combo-value">
                  <span>×</span>
                  {hud.combo}
                </span>
              </div>
            )}

            {hud.sunSurge && (
              <div className="hud-surge-pill" role="status">
                <Sparkles size={11} strokeWidth={2.5} aria-hidden="true" />
                <span>SURGE ×2</span>
              </div>
            )}
          </div>

          <div className="hud-best-line">
            {hud.isNewBest && hud.score > 0 ? (
              <span className="hud-best-tag">
                <Sparkles size={10} strokeWidth={2.4} aria-hidden="true" />
                NEW BEST
              </span>
            ) : (
              <>
                <span>BEST</span>
                <strong>{Math.max(hud.bestScore, hud.score).toLocaleString('en-US')}</strong>
                {hud.pointsToBest > 0 && (
                  <span className="hud-chase-hint">
                    · {hud.pointsToBest.toLocaleString('en-US')} TO GO
                  </span>
                )}
              </>
            )}
          </div>

          {/* 3 Brass Aegis Shield Pips */}
          <div
            className={`hud-aegis-row${incomingShot ? ' is-incoming' : ''}${hullCritical ? ' is-critical' : ''}`}
            role="status"
            aria-label={`Aegis shield ${hull} of ${maxHull}${incomingShot ? ', incoming fire' : ''}`}
          >
            <span className="hud-aegis-label">AEGIS</span>
            <div className="hud-aegis-pips" aria-hidden="true">
              {Array.from({ length: maxHull }, (_, idx) => {
                const intact = idx < hull;
                return (
                  <span
                    key={idx}
                    className={`hud-aegis-pip${intact ? ' is-intact' : ' is-cracked'}`}
                  >
                    <svg className="hud-aegis-svg" viewBox="0 0 18 20" fill="none">
                      {intact ? (
                        <>
                          <path
                            d="M9 1.6L16 5.2V10.6C16 14.3 13 17.1 9 18.6C5 17.1 2 14.3 2 10.6V5.2L9 1.6Z"
                            fill={hullCritical ? '#ffded2' : '#fff6df'}
                            stroke={incomingShot ? '#ff8b70' : '#f0c66c'}
                            strokeWidth="1.5"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M9 4.2L13.1 6.4V10.1C13.1 12.6 11.4 14.5 9 15.6V4.2Z"
                            fill={hullCritical ? 'rgba(226, 118, 86, 0.34)' : 'rgba(214, 163, 66, 0.28)'}
                          />
                        </>
                      ) : (
                        <>
                          <path
                            d="M9 1.8L15.8 5.3V10.6C15.8 14.1 12.9 16.9 9 18.3C5.1 16.9 2.2 14.1 2.2 10.6V5.3L9 1.8Z"
                            fill="rgba(12, 26, 40, 0.42)"
                            stroke="rgba(222, 184, 108, 0.54)"
                            strokeWidth="1.25"
                            strokeLinejoin="round"
                          />
                          <path
                            d="M10.4 4.8L8.4 9.6L10.3 11.6L7.9 15.8"
                            stroke="rgba(235, 198, 128, 0.46)"
                            strokeWidth="1"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        </>
                      )}
                    </svg>
                  </span>
                );
              })}
            </div>
          </div>
        </div>

        {/* Top-Center Sector, Ring Progress & Compact Wave/KO Badge */}
        <div className="hud-sector">
          <div className="hud-sector-label">
            <span className="hud-sector-roman">SECTOR {hud.sectorRoman}</span>
            <span className="hud-sector-sep hud-sector-biome-sep" aria-hidden="true" />
            <span className="hud-sector-biome">{hud.biomeName}</span>
            {hud.mode === 'campaign' && (
              <>
                <span className="hud-sector-sep" aria-hidden="true" />
                <span className="hud-campaign-count">
                  {Math.min(hud.ringsPassed, hud.campaignTarget)}/{hud.campaignTarget}
                </span>
              </>
            )}
          </div>
          <div className="hud-sector-sub">
            <div
              className="hud-ring-dots"
              aria-label={`${ringsInSector} of ${WORLD_CONSTANTS.RINGS_PER_SECTOR} rings in sector`}
            >
              {Array.from({ length: WORLD_CONSTANTS.RINGS_PER_SECTOR }, (_, idx) => {
                const filled = idx < ringsInSector;
                return (
                  <span
                    key={filled ? `f-${hud.sector}-${idx}` : `e-${idx}`}
                    className={`hud-ring-dot${filled ? ' is-filled' : ''}`}
                  />
                );
              })}
            </div>

            {showCombatBadge && (
              <div className="hud-combat-badge" role="status" aria-label={combatAriaLabel}>
                {wave > 0 && (
                  <span>
                    WAVE <strong>{wave}</strong>
                  </span>
                )}
                {wave > 0 && enemiesAlive > 0 && (
                  <span className="hud-combat-dot" aria-hidden="true" />
                )}
                {enemiesAlive > 0 && (
                  <span className="hud-combat-live">
                    <Crosshair size={9} strokeWidth={2.4} aria-hidden="true" />
                    <strong>{enemiesAlive}</strong>
                  </span>
                )}
                {(wave > 0 || enemiesAlive > 0) && (
                  <span className="hud-combat-dot" aria-hidden="true" />
                )}
                <span>
                  <strong>{kills}</strong> KO
                </span>
              </div>
            )}
          </div>
          {splitDelta !== null && (
            <div
              key={`${formattedSplit}-${splitLabel ?? ''}`}
              className={`hud-split-pill${splitIsAhead ? ' is-ahead' : ' is-behind'}`}
              role="status"
            >
              <span className="hud-split-delta">{formattedSplit}</span>
              {splitLabel && <span className="hud-split-label">{splitLabel}</span>}
            </div>
          )}
        </div>

        {/* Top-Right Utilities */}
        <div className="hud-utilities">
          <button
            type="button"
            className="hud-icon-btn"
            onClick={handleUtilityClick(onCycleCamera)}
            title={`Camera: ${CAMERA_LABELS[hud.cameraMode]} (V)`}
            aria-label={`Cycle camera view, currently ${CAMERA_LABELS[hud.cameraMode]}`}
          >
            <Camera size={15} strokeWidth={2} aria-hidden="true" />
            <span className="hud-icon-btn-label">{CAMERA_LABELS[hud.cameraMode]}</span>
          </button>

          <button
            type="button"
            className="hud-icon-btn"
            onClick={handleUtilityClick(onToggleMute)}
            title={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
          >
            {hud.muted ? (
              <VolumeX size={16} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Volume2 size={16} strokeWidth={2} aria-hidden="true" />
            )}
          </button>

          <button
            type="button"
            className="hud-icon-btn"
            onClick={handleUtilityClick(onPause)}
            title="Pause flight (Esc / P)"
            aria-label="Pause flight"
          >
            <Pause size={15} strokeWidth={2.2} aria-hidden="true" />
          </button>
        </div>
      </header>

      {/* Center-Upper Floating Action Callout */}
      {hud.callout && (
        <div
          key={hud.callout.id}
          className={`hud-callout tone-${hud.callout.tone}`}
          role="status"
        >
          <div className="hud-callout-title">
            {renderCalloutIcon(hud.callout.tone)}
            <span>{hud.callout.label}</span>
          </div>
          <div className="hud-callout-rule" aria-hidden="true" />
          {hud.callout.sublabel && <div className="hud-callout-sub">{hud.callout.sublabel}</div>}
        </div>
      )}

      {/* Bottom-Center Sculpted SVG Avionics Arc Gauge */}
      <div
        className={`hud-avionics${diveCharge > 0.15 ? ' is-diving' : ''}${diveCharge >= 0.65 ? ' is-dive-ready' : ''}`}
        aria-label="Flight instruments"
        style={{ ['--dive-charge' as string]: diveCharge.toFixed(3) }}
      >
        <svg className="hud-avionics-svg" viewBox="0 0 380 108" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="speedArcGrad" x1="40" y1="70" x2="340" y2="70" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fbf6ec" />
              <stop offset="62%" stopColor="#f2cf7e" />
              <stop offset="100%" stopColor="#e67c52" />
            </linearGradient>
            <linearGradient id="diveArcGrad" x1="40" y1="70" x2="340" y2="70" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#7de6de" />
              <stop offset="50%" stopColor="#ffe89c" />
              <stop offset="100%" stopColor="#ffaa5c" />
            </linearGradient>
            <radialGradient id="avionicsGlow" cx="190" cy="82" r="168" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="rgba(10, 24, 38, 0.56)" />
              <stop offset="56%" stopColor="rgba(12, 30, 46, 0.34)" />
              <stop offset="100%" stopColor="rgba(12, 30, 46, 0)" />
            </radialGradient>
          </defs>

          {/* Soft atmospheric maritime-ink wash anchoring readouts over bright water */}
          <path
            d="M 40 86 A 224 224 0 0 1 340 86 L 326 112 L 54 112 Z"
            fill="url(#avionicsGlow)"
          />

          {/* Outer Airspeed Arc Track & Fill */}
          <path
            d={SPEED_ARC_PATH}
            stroke="rgba(12, 28, 42, 0.38)"
            strokeWidth="7"
            strokeLinecap="round"
          />
          <path
            d={SPEED_ARC_PATH}
            stroke="rgba(251, 246, 236, 0.28)"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d={SPEED_ARC_PATH}
            pathLength={100}
            stroke="url(#speedArcGrad)"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray="100"
            strokeDashoffset={100 - clampedSpeed * 100}
          />

          {/* Electric Dive-Slingshot Charge Arc Glow */}
          {diveCharge > 0.15 && (
            <path
              className="hud-dive-arc"
              d={SPEED_ARC_PATH}
              pathLength={100}
              stroke="url(#diveArcGrad)"
              strokeWidth={diveCharge >= 0.65 ? 7 : 5.5}
              strokeLinecap="round"
              strokeDasharray="100"
              strokeDashoffset={100 - diveCharge * 100}
              strokeOpacity={0.35 + diveCharge * 0.65}
            />
          )}

          {/* Inner Boost Energy Arc Track & Fill */}
          <path
            d={BOOST_ARC_PATH}
            stroke="rgba(12, 28, 42, 0.48)"
            strokeWidth="3.6"
            strokeLinecap="round"
          />
          <path
            d={BOOST_ARC_PATH}
            pathLength={100}
            stroke={boostArcColor}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray="100"
            strokeDashoffset={100 - clampedBoost * 100}
            style={
              hud.isBoosting
                ? { filter: 'drop-shadow(0 0 6px rgba(255, 224, 140, 0.9))' }
                : undefined
            }
          />

          {/* Fine Instrument Tick Marks */}
          {ARC_TICKS.map((tick) => (
            <line
              key={tick.deg}
              x1={tick.x1}
              y1={tick.y1}
              x2={tick.x2}
              y2={tick.y2}
              stroke="rgba(251, 246, 236, 0.72)"
              strokeWidth={tick.major ? 1.5 : 1}
              strokeLinecap="round"
            />
          ))}
        </svg>

        <div className="hud-avionics-readouts">
          <div className="hud-gauge-stat">
            <span className={`hud-gauge-value${hud.isBoosting ? ' is-boosting' : ''}`}>
              {Math.round(hud.speed)}
            </span>
            <span className="hud-gauge-unit">KTS</span>
          </div>

          <div className="hud-roll-pip">
            {diveCharge > 0.25 ? (
              <div className={`hud-roll-badge${diveCharge >= 0.65 ? ' is-ready' : ' is-diving'}`}>
                <span className="hud-roll-diamond" aria-hidden="true" />
                <span>{diveCharge >= 0.65 ? 'PULL UP!' : 'DIVE'}</span>
              </div>
            ) : !isCompactOrTouch || hud.isRolling ? (
              <div
                className={`hud-roll-badge${rollReady ? ' is-ready' : ''}${hud.isRolling ? ' is-rolling' : ''}${isFiring && !hud.isRolling ? ' is-firing' : ''}${!hud.isRolling ? ' hud-desktop-keycap' : ''}`}
              >
                <span className="hud-roll-diamond" aria-hidden="true" />
                {hud.isRolling ? (
                  <span>ROLL</span>
                ) : (
                  <span className="hud-keycap-pair">
                    <span>Q / E</span>
                    <span className="hud-keycap-sep" aria-hidden="true" />
                    <span className={`hud-fire-hint${isFiring ? ' is-active' : ''}`}>
                      J / LMB
                    </span>
                  </span>
                )}
              </div>
            ) : null}
            <div className="hud-roll-bar" aria-hidden="true">
              <div
                className="hud-roll-bar-fill"
                style={{
                  width: `${Math.round((diveCharge > 0.25 ? diveCharge : clampedRoll) * 100)}%`,
                  background:
                    diveCharge >= 0.65
                      ? '#ffe17a'
                      : diveCharge > 0.25
                        ? '#7de6de'
                        : undefined,
                }}
              />
            </div>
          </div>

          <div className="hud-gauge-stat">
            <span className="hud-gauge-value">{Math.max(0, Math.round(hud.altitude))}</span>
            <span className="hud-gauge-unit">M ALT</span>
          </div>
        </div>
      </div>

      {/* Coarse-Pointer Touch Controls */}
      <div className="hud-touch">
        <div className="hud-touch-group hud-touch-left">
          <button
            type="button"
            className="hud-touch-btn"
            aria-label="Roll left"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              triggerHaptic(8);
              onTouchRoll(-1);
            }}
          >
            <RotateCcw size={21} strokeWidth={2.4} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="hud-touch-btn"
            aria-label="Roll right"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              triggerHaptic(8);
              onTouchRoll(1);
            }}
          >
            <RotateCw size={21} strokeWidth={2.4} aria-hidden="true" />
          </button>
        </div>

        <div className="hud-touch-group hud-touch-right">
          <button
            type="button"
            className={`hud-touch-btn hud-touch-fire${isFiring ? ' is-active' : ''}`}
            aria-label="Hold to fire cannons"
            aria-pressed={isFiring}
            onPointerDown={handleFirePointerDown}
            onPointerUp={(e) => releaseFirePointer(e)}
            onPointerCancel={(e) => releaseFirePointer(e)}
            onPointerLeave={(e) => releaseFirePointer(e, true)}
            onLostPointerCapture={(e) => releaseFirePointer(e)}
          >
            <Crosshair size={17} strokeWidth={2.5} aria-hidden="true" />
            <span>FIRE</span>
          </button>
          <button
            type="button"
            className={`hud-touch-btn hud-touch-boost${hud.isBoosting ? ' is-active' : ''}`}
            aria-label="Hold to boost"
            onPointerDown={handleBoostPointerDown}
            onPointerUp={(e) => releaseBoostPointer(e)}
            onPointerCancel={(e) => releaseBoostPointer(e)}
            onPointerLeave={(e) => releaseBoostPointer(e, true)}
            onLostPointerCapture={(e) => releaseBoostPointer(e)}
          >
            BOOST
          </button>
        </div>
      </div>
    </div>
  );
}
