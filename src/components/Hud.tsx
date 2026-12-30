import type React from 'react';
import { Award, Camera, Pause, Sparkles, Volume2, VolumeX, Wind } from 'lucide-react';
import { WORLD_CONSTANTS } from '../game/types';
import type { CalloutTone, CameraMode, HudSnapshot } from '../game/types';

export interface HudProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onPause: () => void;
  onCycleCamera: () => void;
  onTouchBoost: (active: boolean) => void;
  onTouchRoll: (dir: number) => void;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  chase: 'Chase',
  close: 'Close',
  cinema: 'Cinema',
};

const COMBO_RADIUS = 22.5;
const COMBO_CIRCUMFERENCE = 2 * Math.PI * COMBO_RADIUS;

/** Precomputed radial speedlines fanning around the outer perimeter */
const SPEEDLINES = Array.from({ length: 28 }, (_, i) => {
  const angle = (i / 28) * Math.PI * 2 + (i % 2 === 0 ? 0.018 : -0.024);
  const innerDist = i % 3 === 0 ? 320 : i % 2 === 0 ? 355 : 385;
  const outerDist = 610;
  const cx = 500;
  const cy = 300;
  return {
    key: i,
    x1: cx + Math.cos(angle) * innerDist,
    y1: cy + Math.sin(angle) * innerDist * 0.68,
    x2: cx + Math.cos(angle) * outerDist,
    y2: cy + Math.sin(angle) * outerDist * 0.68,
    width: i % 4 === 0 ? 2.2 : 1.25,
    alpha: i % 3 === 0 ? 0.56 : 0.34,
  };
});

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
}: HudProps): React.JSX.Element | null {
  if (hud.phase !== 'playing') {
    return null;
  }

  const speedLinesVisible = hud.speedRatio > 0.72 || hud.isBoosting;
  const speedLinesOpacity = speedLinesVisible
    ? Math.min(1, hud.isBoosting ? 0.88 : ((hud.speedRatio - 0.72) / 0.28) * 0.72)
    : 0;

  const clampedSpeed = Math.max(0, Math.min(1, hud.speedRatio));
  const clampedBoost = Math.max(0, Math.min(1, hud.boost));
  const clampedRoll = Math.max(0, Math.min(1, hud.rollCooldown));
  const rollReady = clampedRoll >= 0.99 && !hud.isRolling;

  const comboOffset = COMBO_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, hud.comboTimer)));
  const ringsInSector = hud.ringsPassed % WORLD_CONSTANTS.RINGS_PER_SECTOR;

  const bankDeg = (-hud.bankAngle * 180) / Math.PI;
  const reticleOffsetX = Math.max(-1, Math.min(1, hud.reticleX)) * 60;
  const reticleOffsetY = Math.max(-1, Math.min(1, hud.reticleY)) * 42;
  const reticlePipColor = hud.isRolling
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

  return (
    <div className={`hud-root${hud.sunSurge ? ' is-surge' : ''}`} aria-live="polite">
      {/* Subtle atmospheric top scrim so ivory/brass score & sector pop over bright sun glare */}
      <div className="hud-top-scrim" aria-hidden="true" />

      {/* Dynamic Speedlines Overlay */}
      {speedLinesOpacity > 0.01 && (
        <svg
          className="hud-speedlines"
          viewBox="0 0 1000 600"
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
          style={{ opacity: speedLinesOpacity }}
        >
          <defs>
            <radialGradient id="speedlineFade" cx="50%" cy="50%" r="54%">
              <stop offset="52%" stopColor="#fff8e8" stopOpacity="0" />
              <stop offset="100%" stopColor="#fff4d6" stopOpacity="1" />
            </radialGradient>
          </defs>
          <g stroke="url(#speedlineFade)" strokeLinecap="round">
            {SPEEDLINES.map((line) => (
              <line
                key={line.key}
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                strokeWidth={line.width}
                strokeOpacity={line.alpha}
              />
            ))}
          </g>
        </svg>
      )}

      {/* Golden Boost Edge Vignette */}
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

      {/* Thermal Lift Seafoam Shimmer */}
      {hud.inThermal && <div className="hud-thermal-veil" aria-hidden="true" />}

      {/* Diegetic Brass Flight-Path Reticle (hidden in Cinema Orbit for clean footage) */}
      {hud.cameraMode !== 'cinema' && (
      <div
        className="hud-reticle"
        aria-hidden="true"
        style={{
          transform: `translate(${reticleOffsetX.toFixed(1)}px, ${reticleOffsetY.toFixed(1)}px) rotate(${bankDeg.toFixed(2)}deg)`,
        }}
      >
        <svg className="hud-reticle-svg" viewBox="0 0 112 44" fill="none">
          {/* Subtle slate backing stroke for bright cloud legibility */}
          <g stroke="rgba(20, 38, 54, 0.36)" strokeWidth="3" strokeLinecap="round">
            <path d="M 10 22 H 39 L 44 26" />
            <path d="M 102 22 H 73 L 68 26" />
            <line x1="25" y1="18" x2="25" y2="22" />
            <line x1="87" y1="18" x2="87" y2="22" />
          </g>
          {/* Crisp burnished brass horizon wings */}
          <g stroke="#f5d489" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
            <path d="M 10 22 H 39 L 44 26" />
            <path d="M 102 22 H 73 L 68 26" />
            <line x1="25" y1="18" x2="25" y2="22" strokeOpacity="0.82" />
            <line x1="87" y1="18" x2="87" y2="22" strokeOpacity="0.82" />
          </g>
          {/* Center flight pip */}
          <circle
            cx="56"
            cy="22"
            r="2.4"
            fill={reticlePipColor}
            stroke="rgba(20, 38, 54, 0.45)"
            strokeWidth="0.9"
          />
          <circle
            cx="56"
            cy="22"
            r={hud.isBoosting ? 7.5 : 6}
            stroke={reticlePipColor}
            strokeOpacity={hud.isBoosting ? 0.65 : 0.36}
            strokeWidth="1"
          />
        </svg>
      </div>
      )}

      {/* Top Row */}
      <header className="hud-top">
        {/* Top-Left Score & Combo */}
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
        </div>

        {/* Top-Center Sector & Ring Progress */}
        <div className="hud-sector">
          <div className="hud-sector-label">
            <span className="hud-sector-roman">SECTOR {hud.sectorRoman}</span>
            <span className="hud-sector-sep" aria-hidden="true" />
            <span>{hud.biomeName}</span>
          </div>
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
      <div className="hud-avionics" aria-label="Flight instruments">
        <svg className="hud-avionics-svg" viewBox="0 0 380 108" fill="none" aria-hidden="true">
          <defs>
            <linearGradient id="speedArcGrad" x1="40" y1="70" x2="340" y2="70" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#fbf6ec" />
              <stop offset="62%" stopColor="#f2cf7e" />
              <stop offset="100%" stopColor="#e67c52" />
            </linearGradient>
            <linearGradient id="avionicsGlow" x1="190" y1="20" x2="190" y2="108" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="rgba(20, 38, 54, 0.34)" />
              <stop offset="100%" stopColor="rgba(20, 38, 54, 0)" />
            </linearGradient>
          </defs>

          {/* Subtle translucent curved sky-anchor wash for contrast over sunlit water */}
          <path
            d="M 46 84 A 224 224 0 0 1 334 84 L 316 108 L 64 108 Z"
            fill="url(#avionicsGlow)"
          />

          {/* Outer Airspeed Arc Track & Fill */}
          <path
            d={SPEED_ARC_PATH}
            stroke="rgba(251, 246, 236, 0.24)"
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

          {/* Inner Boost Energy Arc Track & Fill */}
          <path
            d={BOOST_ARC_PATH}
            stroke="rgba(20, 38, 54, 0.34)"
            strokeWidth="3.2"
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
            {hud.diveCharge > 0.25 ? (
              <div className={`hud-roll-badge${hud.diveCharge >= 0.65 ? ' is-ready' : ''}`}>
                <span className="hud-roll-diamond" aria-hidden="true" />
                <span>{hud.diveCharge >= 0.65 ? 'PULL UP!' : 'DIVE'}</span>
              </div>
            ) : (
              <div
                className={`hud-roll-badge${rollReady ? ' is-ready' : ''}${hud.isRolling ? ' is-rolling' : ''}`}
              >
                <span className="hud-roll-diamond" aria-hidden="true" />
                <span>{hud.isRolling ? 'ROLL' : 'Q / E'}</span>
              </div>
            )}
            <div className="hud-roll-bar" aria-hidden="true">
              <div
                className="hud-roll-bar-fill"
                style={{
                  width: `${Math.round((hud.diveCharge > 0.25 ? hud.diveCharge : clampedRoll) * 100)}%`,
                  background: hud.diveCharge >= 0.65 ? '#ffe17a' : undefined,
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
        <div className="hud-touch-group">
          <button
            type="button"
            className="hud-touch-btn"
            aria-label="Roll left"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchRoll(-1);
            }}
          >
            ↺
          </button>
          <button
            type="button"
            className="hud-touch-btn"
            aria-label="Roll right"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchRoll(1);
            }}
          >
            ↻
          </button>
        </div>

        <div className="hud-touch-group">
          <button
            type="button"
            className={`hud-touch-btn hud-touch-boost${hud.isBoosting ? ' is-active' : ''}`}
            aria-label="Hold to boost"
            onPointerDown={(e) => {
              e.preventDefault();
              onTouchBoost(true);
            }}
            onPointerUp={() => onTouchBoost(false)}
            onPointerCancel={() => onTouchBoost(false)}
            onPointerLeave={() => onTouchBoost(false)}
          >
            BOOST
          </button>
        </div>
      </div>
    </div>
  );
}
