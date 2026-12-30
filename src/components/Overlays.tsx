import { useEffect, useRef, useState } from 'react';
import type React from 'react';
import {
  ArrowUpDown,
  Award,
  ChevronRight,
  Crown,
  Film,
  Infinity as InfinityIcon,
  MousePointer2,
  Play,
  RotateCcw,
  Sun,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { BIOME_ORDER, BIOMES, LIVERIES, LIVERY_ORDER } from '../game/types';
import type { BiomeId, HudSnapshot, LiveryId, MedalTier } from '../game/types';

type HudExtended = HudSnapshot & {
  kills?: number;
  wave?: number;
};

export interface OverlaysProps {
  hud: HudSnapshot;
  onStart: () => void;
  onStartEndless?: () => void;
  onContinueEndless?: () => void;
  onResume: () => void;
  onRestart: () => void;
  onReturnTitle: () => void;
  onSelectLivery: (id: LiveryId) => void;
  onToggleMute: () => void;
  onToggleInvertY?: () => void;
  onToggleMouseSteer?: () => void;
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

function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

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
      className={`livery-picker ${variant === 'panel' ? 'is-panel' : 'is-sky'}`}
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
  onStartEndless,
  onContinueEndless,
  onResume,
  onRestart,
  onReturnTitle,
  onSelectLivery,
  onToggleMute,
  onToggleInvertY,
  onToggleMouseSteer,
  onToggleBloom,
  onVolumeChange,
  onCycleBiome,
}: OverlaysProps): React.JSX.Element | null {
  const [useVideoBg, setUseVideoBg] = useState(true);
  const [videoReady, setVideoReady] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el || hud.phase !== 'title' || !useVideoBg) return;
    el.defaultMuted = true;
    el.muted = true;
    el.setAttribute('muted', '');
    el.setAttribute('playsinline', '');
    const playPromise = el.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Autoplay blocked — poster remains cleanly visible until interaction.
      });
    }
  }, [hud.phase, useVideoBg]);

  if (hud.phase === 'playing') {
    return null;
  }

  const handleAction =
    (action: () => void) => (e: React.MouseEvent<HTMLButtonElement>) => {
      e.currentTarget.blur();
      action();
    };

  const invertY = Boolean(hud.invertY);
  const mouseSteerEnabled = hud.mouseSteer ?? true;
  const bloomEnabled = hud.bloomEnabled ?? true;
  const rawVolume = typeof hud.volume === 'number' && Number.isFinite(hud.volume) ? hud.volume : 0.7;
  const volume = Math.max(0, Math.min(1, rawVolume));
  const displayVolumePct = Math.round((hud.muted ? 0 : volume) * 100);
  const biomeShortLabel = BIOME_SHORT_LABELS[hud.biomeId] ?? hud.biomeName;
  const hudExt = hud as HudExtended;
  const kills = Math.max(0, Math.round(hudExt.kills ?? 0));
  const wave = Math.max(0, Math.round(hudExt.wave ?? 0));

  /* ─── 1. Title Overlay (Cinematic Looping Gameplay Film + Live 3D Toggle) ─ */
  if (hud.phase === 'title') {
    return (
      <div className="overlay-root">
        {useVideoBg && (
          <div className="menu-video-layer" aria-hidden="true">
            <video
              ref={videoRef}
              className={`menu-bg-video${videoReady ? ' is-ready' : ''}`}
              src="/menu-bg.mp4"
              poster="/menu-poster.jpg"
              autoPlay
              loop
              muted
              playsInline
              preload="auto"
              onLoadedData={() => setVideoReady(true)}
              onCanPlay={() => setVideoReady(true)}
              onPlaying={() => setVideoReady(true)}
              onError={() => setUseVideoBg(false)}
            />
            <div className="menu-video-scrim" />
          </div>
        )}

        <section className="overlay-title" aria-label="DRIFTSPIRE title screen">
          <div className="title-top-bar">
            {hud.bestScore > 0 ? (
              <div className="title-best-pill" aria-label={`Best score ${hud.bestScore}`}>
                <Award size={13} strokeWidth={2.1} aria-hidden="true" />
                <span>BEST</span>
                <strong>{hud.bestScore.toLocaleString('en-US')}</strong>
              </div>
            ) : (
              <div className="title-mode-badge">
                <span>{hud.campaignTarget} GATES · 3 SECTORS</span>
              </div>
            )}

            <div className="title-top-actions">
              <button
                type="button"
                className="title-film-btn"
                onClick={handleAction(() => setUseVideoBg((prev) => !prev))}
                title={useVideoBg ? 'Switch to live 3D canvas' : 'Switch to gameplay film backdrop'}
              >
                <Film size={13} strokeWidth={2} aria-hidden="true" />
                <span>{useVideoBg ? 'FILM' : 'LIVE 3D'}</span>
              </button>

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
          </div>

          <div className="title-hero menu-hero-elevated">
            <div className="title-brand-mark" aria-hidden="true">
              <svg viewBox="0 0 64 64" width="34" height="34" fill="none">
                <path d="M32 8L58 37L36 33L32 56L28 33L6 37L32 8Z" fill="#f6efe0" />
                <path d="M32 8L36 33L58 37L32 8Z" fill="#e6bc66" />
                <path d="M32 13L32 49" stroke="#c85430" strokeWidth="2.4" strokeLinecap="round" />
              </svg>
              {!useVideoBg && (
                <span className="title-eyebrow-text">{hud.biomeName.toUpperCase()}</span>
              )}
            </div>

            <h1 className="title-wordmark">DRIFTSPIRE</h1>

            <div className="title-rule" aria-hidden="true">
              <span className="title-rule-line is-leading" />
              <span className="title-rule-line" />
            </div>

            <p className="title-tagline">
              Outfly the brass fleet across {hud.campaignTarget} sky gates.
            </p>

            <div className="title-actions title-cta-cluster">
              <button
                type="button"
                className="btn-primary title-play-btn"
                onClick={handleAction(onStart)}
              >
                <Play size={17} fill="currentColor" strokeWidth={2} aria-hidden="true" />
                <span>PLAY</span>
              </button>

              {onStartEndless && (
                <button
                  type="button"
                  className="btn-endless-pill"
                  onClick={handleAction(onStartEndless)}
                >
                  <InfinityIcon size={15} strokeWidth={2.2} aria-hidden="true" />
                  <span>ENDLESS</span>
                </button>
              )}
            </div>

            <LiveryPicker selected={hud.livery} onSelect={onSelectLivery} variant="sky" />
          </div>

          <div className="title-bottom-bar">
            <div className="title-keys" aria-label="Flight controls">
              <span className="key-hint">
                <kbd className="keycap">MOUSE</kbd>
                <span>Steer</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap">SCROLL / T</kbd>
                <span>Throttle</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap">LMB / J</kbd>
                <span>Fire</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap">RMB / SHIFT</kbd>
                <span>Boost</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap">Q / E</kbd>
                <span>Roll</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap">V</kbd>
                <span>Cam</span>
              </span>
            </div>

            {!useVideoBg && (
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
            )}
          </div>
        </section>
      </div>
    );
  }

  /* ─── 1b. Victory Overlay (Beat All 3 Sectors / hud.campaignTarget Gates!) ─ */
  if (hud.phase === 'victory') {
    return (
      <div className="overlay-root">
        <div className="overlay-modal" role="dialog" aria-modal="true" aria-labelledby="victory-heading">
          <div className="vellum-panel crash-panel victory-panel">
            <div className="medal-emblem tier-ace victory-emblem">
              <Crown size={16} strokeWidth={2.3} aria-hidden="true" />
              <span>SKY CROWNED</span>
            </div>

            <p id="victory-heading" className="crash-reason">
              All 3 sectors &amp; {hud.campaignTarget} gates conquered in {formatClock(hud.elapsedTime)}
              {wave > 0 ? ` · Wave ${wave}` : ''}
            </p>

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

            <div className="stat-strip" aria-label="Campaign telemetry">
              <div className="stat-cell">
                <span className="stat-value">{formatClock(hud.elapsedTime)}</span>
                <span className="stat-label">Time</span>
              </div>
              <div className="stat-cell">
                <span className="stat-value">
                  {hud.ringsPassed}/{hud.campaignTarget}
                </span>
                <span className="stat-label">Gates</span>
              </div>
              <div className="stat-cell">
                <span className="stat-value">{hud.bullseyes}</span>
                <span className="stat-label">{hud.bullseyes === 1 ? 'Bullseye' : 'Bullseyes'}</span>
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
                <span className="stat-value">{kills}</span>
                <span className="stat-label">{kills === 1 ? 'KO' : 'KOs'}</span>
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

            <div className="crash-actions">
              {onContinueEndless && (
                <button type="button" className="btn-primary" onClick={handleAction(onContinueEndless)}>
                  <InfinityIcon size={16} strokeWidth={2.3} aria-hidden="true" />
                  <span>KEEP FLYING</span>
                </button>
              )}

              <button type="button" className="btn-secondary" onClick={handleAction(onRestart)}>
                <RotateCcw size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>Play Again</span>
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
              className="btn-ghost pause-title-btn"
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
                aria-checked={mouseSteerEnabled}
                className={`setting-toggle${mouseSteerEnabled ? ' is-active' : ''}`}
                onClick={onToggleMouseSteer ? handleAction(onToggleMouseSteer) : undefined}
                title="Steer freely with mouse cursor (no hold required)"
              >
                <MousePointer2 size={12} strokeWidth={2.2} aria-hidden="true" />
                <span>Mouse Aim</span>
              </button>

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
                <Sun size={12} strokeWidth={2.2} aria-hidden="true" />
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
                <kbd className="keycap is-ink">MOUSE</kbd>
                <span>Steer</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap is-ink">SCROLL / T</kbd>
                <span>Throttle</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap is-ink">LMB / J</kbd>
                <span>Fire</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap is-ink">RMB / SHIFT</kbd>
                <span>Boost</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap is-ink">CTRL</kbd>
                <span>Brake</span>
              </span>
              <span className="key-hint">
                <kbd className="keycap is-ink">Q/E</kbd>
                <span>Roll</span>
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

          {(hud.crashReason || wave > 0) && (
            <p id="crash-heading" className="crash-reason">
              {hud.crashReason}
              {hud.crashReason && wave > 0 ? ' · ' : ''}
              {wave > 0 ? `Wave ${wave}` : ''}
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
              <span className="stat-value">{kills}</span>
              <span className="stat-label">{kills === 1 ? 'KO' : 'KOs'}</span>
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

          <div className="panel-livery-wrap">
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
