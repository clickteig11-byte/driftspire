import type React from 'react';
import {
  ArrowUpDown,
  Award,
  ChevronRight,
  Play,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BIOME_ORDER, BIOMES, LIVERIES, LIVERY_ORDER } from '../game/types';
import type { BiomeId, HudSnapshot, LiveryId, MedalTier } from '../game/types';

export interface OverlaysProps {
  hud: HudSnapshot;
  onStart: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onSelectLivery: (id: LiveryId) => void;
  onToggleMute: () => void;
  onToggleInvertY?: () => void;
  onToggleBloom?: () => void;
  onVolumeChange?: (volume: number) => void;
  onCycleBiome?: () => void;
}

const BIOME_SHORT_LABELS: Record<BiomeId, string> = {
  halcyon: 'Halcyon',
  saffron: 'Saffron',
  vermilion: 'Vermilion',
};

const MEDAL_LABELS: Record<MedalTier, string> = {
  ace: 'ACE',
  gold: 'GOLD',
  silver: 'SILVER',
  bronze: 'BRONZE',
  none: 'FIRST FLIGHT',
};

interface LiveryPickerProps {
  selected: LiveryId;
  onSelect: (id: LiveryId) => void;
  variant?: 'sky' | 'panel';
}

function LiveryPicker({
  selected,
  onSelect,
  variant = 'sky',
}: LiveryPickerProps): React.JSX.Element {
  return (
    <div
      className={`livery-picker${variant === 'panel' ? ' is-panel' : ''}`}
      role="radiogroup"
      aria-label="Glider livery"
    >
      {LIVERY_ORDER.map((id) => {
        const livery = LIVERIES[id];
        const isSelected = id === selected;
        return (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={isSelected}
            title={`${livery.name} — ${livery.tagline}`}
            className={`livery-chip${isSelected ? ' is-selected' : ''}`}
            onClick={(e) => {
              e.currentTarget.blur();
              onSelect(id);
            }}
          >
            <span
              className="livery-swatch"
              aria-hidden="true"
              style={{ ['--swatch-trim' as string]: livery.trimHex }}
            >
              <svg className="livery-swatch-svg" viewBox="0 0 24 24">
                <rect width="24" height="24" fill={livery.swatchPrimary} />
                <polygon points="0,24 24,0 24,24" fill={livery.swatchAccent} />
                <line
                  x1="0"
                  y1="24"
                  x2="24"
                  y2="0"
                  stroke={livery.trimHex}
                  strokeWidth="2.4"
                />
              </svg>
            </span>
            <span>{livery.name}</span>
          </button>
        );
      })}
    </div>
  );
}

export function Overlays({
  hud,
  onStart,
  onResume,
  onRestart,
  onReturnTitle,
  onSelectLivery,
  onToggleMute,
  onToggleInvertY,
  onToggleBloom,
  onVolumeChange,
  onCycleBiome,
}: OverlaysProps): React.JSX.Element | null {
  if (hud.phase === 'playing') {
    return null;
  }

  const handleAction =
    (action: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
      e.currentTarget.blur();
      action();
    };

  const invertY = Boolean(hud.invertY);
  const bloomEnabled = hud.bloomEnabled ?? true;
  const rawVolume = typeof hud.volume === 'number' && Number.isFinite(hud.volume) ? hud.volume : 0.7;
  const volume = Math.max(0, Math.min(1, rawVolume));
  const displayVolumePct = Math.round((hud.muted ? 0 : volume) * 100);
  const biomeShortLabel = BIOME_SHORT_LABELS[hud.biomeId] ?? hud.biomeName;

  /* ─── 1. Title Overlay (Asymmetric Poetic Framing over Live Sky) ───────── */
  if (hud.phase === 'title') {
    return (
      <div className="overlay-root">
        <section className="overlay-title" aria-label="DRIFTSPIRE title screen">
          <div className="title-top-bar">
            {hud.bestScore > 0 && (
              <div className="title-best-pill" aria-label={`Best score ${hud.bestScore}`}>
                <Award size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>BEST</span>
                <strong>{hud.bestScore.toLocaleString('en-US')}</strong>
              </div>
            )}

            <button
              type="button"
              className="hud-icon-btn title-mute-btn"
              onClick={handleAction(onToggleMute)}
              title={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            >
              {hud.muted ? (
                <VolumeX size={16} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Volume2 size={16} strokeWidth={2} aria-hidden="true" />
              )}
            </button>
          </div>

          <div className="title-hero">
            <div className="title-eyebrow">
              <span>{hud.biomeName}</span>
            </div>

            <h1 className="title-wordmark">DRIFTSPIRE</h1>

            <div className="title-rule" aria-hidden="true">
              <span className="title-rule-line is-leading" />
              <span className="title-rule-gem" />
              <span className="title-rule-line" />
            </div>

            <p className="title-tagline">Glide the sunlit archipelago</p>

            <div className="title-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={handleAction(onStart)}
              >
                <Play size={17} fill="currentColor" strokeWidth={2} aria-hidden="true" />
                <span>FLY</span>
              </button>
            </div>

            <LiveryPicker selected={hud.livery} onSelect={onSelectLivery} variant="sky" />
          </div>

          <div className="title-bottom-bar">
            <div className="title-keys" aria-label="Flight controls">
              <span className="key-hint">
                <kbd className="keycap">WASD</kbd>
                <span>Steer</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap">SHIFT</kbd>
                <span>Boost</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap">Q / E</kbd>
                <span>Roll</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap">V</kbd>
                <span>Camera</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap">M</kbd>
                <span>Audio</span>
              </span>
            </div>

            <button
              type="button"
              className="title-biome-pill"
              onClick={onCycleBiome ? handleAction(onCycleBiome) : undefined}
              title={`Preview sky mood: ${hud.biomeName} (B)`}
              aria-label={`Preview biome mood, currently ${biomeShortLabel}. Press B to cycle.`}
            >
              <span className="title-biome-dots" aria-hidden="true">
                {BIOME_ORDER.map((id) => {
                  const p = BIOMES[id];
                  const active = id === hud.biomeId;
                  return (
                    <span
                      key={id}
                      className={`title-biome-dot${active ? ' is-active' : ''}`}
                      style={{
                        background: `linear-gradient(135deg, ${p.skyHorizon}, ${p.oceanShallow})`,
                      }}
                    />
                  );
                })}
              </span>
              <span className="title-biome-name">{biomeShortLabel}</span>
              <kbd className="keycap title-biome-key">B</kbd>
            </button>
          </div>
        </section>
      </div>
    );
  }

  /* ─── 2. Pause Overlay ─────────────────────────────────────────────────── */
  if (hud.phase === 'paused') {
    return (
      <div className="overlay-root">
        <div className="overlay-modal" role="dialog" aria-modal="true" aria-labelledby="pause-title">
          <div className="vellum-panel pause-panel">
            <button
              type="button"
              className="hud-icon-btn panel-audio-btn"
              onClick={handleAction(onToggleMute)}
              title={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
              aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
            >
              {hud.muted ? (
                <VolumeX size={15} strokeWidth={2} aria-hidden="true" />
              ) : (
                <Volume2 size={15} strokeWidth={2} aria-hidden="true" />
              )}
            </button>

            <span className="panel-eyebrow">
              SECTOR {hud.sectorRoman} · {hud.biomeName}
            </span>
            <h2 id="pause-title" className="panel-heading">
              PAUSED
            </h2>
            <p className="panel-subline">
              {hud.score.toLocaleString('en-US')} PTS · {Math.round(hud.distance).toLocaleString('en-US')} M · {hud.ringsPassed} RINGS
            </p>

            <div className="panel-divider" />

            <div className="panel-actions">
              <button type="button" className="btn-primary" onClick={handleAction(onResume)}>
                <Play size={16} fill="currentColor" strokeWidth={2} aria-hidden="true" />
                <span>Resume</span>
              </button>
              <button type="button" className="btn-secondary" onClick={handleAction(onRestart)}>
                <RotateCcw size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>Restart</span>
              </button>
            </div>

            <button
              type="button"
              className="btn-ghost"
              style={{ marginTop: 10 }}
              onClick={handleAction(onReturnTitle)}
            >
              <span>Title</span>
              <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
            </button>

            <div className="panel-divider" />

            <div className="panel-settings-strip" aria-label="Flight settings">
              <button
                type="button"
                role="switch"
                aria-checked={invertY}
                className={`setting-toggle${invertY ? ' is-active' : ''}`}
                onClick={onToggleInvertY ? handleAction(onToggleInvertY) : undefined}
                title="Invert pitch axis"
              >
                <ArrowUpDown size={12} strokeWidth={2.2} aria-hidden="true" />
                <span>Invert Y</span>
              </button>

              <button
                type="button"
                role="switch"
                aria-checked={bloomEnabled}
                className={`setting-toggle${bloomEnabled ? ' is-active' : ''}`}
                onClick={onToggleBloom ? handleAction(onToggleBloom) : undefined}
                title="Toggle atmospheric sun bloom"
              >
                <Sparkles size={12} strokeWidth={2.2} aria-hidden="true" />
                <span>Bloom</span>
              </button>

              <label className="setting-slider-wrap" title={`Master volume: ${displayVolumePct}%`}>
                {hud.muted || volume === 0 ? (
                  <VolumeX size={13} strokeWidth={2.1} className="setting-slider-icon" aria-hidden="true" />
                ) : (
                  <Volume2 size={13} strokeWidth={2.1} className="setting-slider-icon" aria-hidden="true" />
                )}
                <input
                  type="range"
                  className="brass-slider"
                  min={0}
                  max={1}
                  step={0.05}
                  value={hud.muted ? 0 : volume}
                  aria-label="Master volume"
                  style={{ ['--vol-pct' as string]: `${displayVolumePct}%` }}
                  onChange={(e) => {
                    onVolumeChange?.(Number(e.target.value));
                  }}
                />
              </label>
            </div>

            <div className="panel-divider" />

            <div className="panel-livery-wrap">
              <span className="panel-section-label">Airframe Livery</span>
              <LiveryPicker selected={hud.livery} onSelect={onSelectLivery} variant="panel" />
            </div>

            <div className="panel-divider" />

            <div className="panel-keys">
              <span className="key-hint">
                <kbd className="keycap is-ink">WASD</kbd>
                <span>Steer</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap is-ink">SHIFT</kbd>
                <span>Boost</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap is-ink">Q/E</kbd>
                <span>Roll</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap is-ink">V</kbd>
                <span>Cam</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    );
  }

  /* ─── 3. Crash / Flight Telemetry Overlay ──────────────────────────────── */
  const medalLabel = MEDAL_LABELS[hud.medal];

  return (
    <div className="overlay-root">
      <div className="overlay-modal" role="dialog" aria-modal="true" aria-labelledby="crash-heading">
        <div className="vellum-panel crash-panel">
          <button
            type="button"
            className="hud-icon-btn panel-audio-btn"
            onClick={handleAction(onToggleMute)}
            title={hud.muted ? 'Unmute audio (M)' : 'Mute audio (M)'}
            aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
          >
            {hud.muted ? (
              <VolumeX size={15} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Volume2 size={15} strokeWidth={2} aria-hidden="true" />
            )}
          </button>

          <div className={`medal-emblem tier-${hud.medal}`}>
            <Award size={15} strokeWidth={2.2} aria-hidden="true" />
            <span>{medalLabel}</span>
          </div>

          {hud.crashReason && (
            <p id="crash-heading" className="crash-reason">
              {hud.crashReason}
            </p>
          )}

          <div className="crash-score-wrap">
            <div className="crash-score">{hud.score.toLocaleString('en-US')}</div>
            {hud.isNewBest ? (
              <span className="new-best-ribbon">NEW RECORD</span>
            ) : (
              <span className="crash-best-note">
                BEST {hud.bestScore.toLocaleString('en-US')}
              </span>
            )}
          </div>

          <div className="stat-strip" aria-label="Flight telemetry">
            <div className="stat-cell">
              <span className="stat-value">{Math.round(hud.distance).toLocaleString('en-US')}m</span>
              <span className="stat-label">Distance</span>
            </div>
            <div className="stat-cell">
              <span className="stat-value">{hud.ringsPassed}</span>
              <span className="stat-label">{hud.ringsPassed === 1 ? 'Ring' : 'Rings'}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-value">{hud.grazes}</span>
              <span className="stat-label">{hud.grazes === 1 ? 'Graze' : 'Grazes'}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-value">{hud.shardsCollected}</span>
              <span className="stat-label">{hud.shardsCollected === 1 ? 'Shard' : 'Shards'}</span>
            </div>
            <div className="stat-cell">
              <span className="stat-value">{hud.sectorRoman}</span>
              <span className="stat-label">Sector</span>
            </div>
          </div>

          {hud.badges.length > 0 && (
            <div className="crash-badges" aria-label="Earned flight badges">
              {hud.badges.map((badge) => (
                <span key={badge} className="crash-badge">
                  {badge}
                </span>
              ))}
            </div>
          )}

          <div className="panel-livery-wrap" style={{ marginBottom: 22 }}>
            <span className="panel-section-label">Select Livery</span>
            <LiveryPicker selected={hud.livery} onSelect={onSelectLivery} variant="panel" />
          </div>

          <div className="crash-actions">
            <button type="button" className="btn-primary" onClick={handleAction(onRestart)}>
              <RotateCcw size={16} strokeWidth={2.3} aria-hidden="true" />
              <span>FLY AGAIN</span>
              <span className="btn-primary-key">R</span>
            </button>

            <button type="button" className="btn-ghost" onClick={handleAction(onReturnTitle)}>
              <span>Menu</span>
              <ChevronRight size={14} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
