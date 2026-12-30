import { useCallback, useEffect, useRef, useState } from 'react';
import { DriftspireEngine } from './game/engine.ts';
import type { HudSnapshot, LiveryId } from './game/types.ts';
import { Hud } from './components/Hud.tsx';
import { Overlays } from './components/Overlays.tsx';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  mode: 'campaign',
  campaignTarget: 18,
  elapsedTime: 0,
  score: 0,
  bestScore: 0,
  isNewBest: false,
  distance: 0,
  speed: 95,
  speedRatio: 0.25,
  altitude: 70,
  boost: 1,
  isBoosting: false,
  isRolling: false,
  rollCooldown: 1,
  combo: 1,
  comboTimer: 0,
  ringsPassed: 0,
  shardsCollected: 0,
  grazes: 0,
  sector: 1,
  biomeId: 'halcyon',
  biomeName: 'Halcyon Reach',
  sectorRoman: 'I',
  cameraMode: 'chase',
  muted: false,
  invertY: false,
  bloomEnabled: true,
  volume: 0.85,
  livery: 'albatross',
  medal: 'none',
  crashReason: '',
  reticleX: 0,
  reticleY: 0,
  bankAngle: 0,
  inThermal: false,
  nearMissPulse: 0,
  sunSurge: false,
  diveCharge: 0,
  bestCombo: 1,
  bullseyes: 0,
  minesShattered: 0,
  pointsToBest: 0,
  badges: [],
  callout: null,
  fps: 60,
  hull: 3,
  maxHull: 3,
  kills: 0,
  wave: 0,
  enemiesAlive: 0,
  isFiring: false,
  lockActive: false,
  lockX: 0.5,
  lockY: 0.5,
  lockHpRatio: 0,
  incomingShot: false,
  throttle: 0.55,
  isBraking: false,
  mouseSteer: true,
};

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<DriftspireEngine | null>(null);
  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);

  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;
    const engine = new DriftspireEngine(el, (snapshot) => {
      setHud(snapshot);
    });
    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleStart = useCallback(() => engineRef.current?.startGame('campaign'), []);
  const handleStartEndless = useCallback(() => engineRef.current?.startGame('endless'), []);
  const handleContinueEndless = useCallback(() => engineRef.current?.continueEndless(), []);
  const handleResume = useCallback(() => engineRef.current?.resumeGame(), []);
  const handleRestart = useCallback(() => engineRef.current?.restartGame(), []);
  const handleReturnTitle = useCallback(() => engineRef.current?.returnToTitle(), []);
  const handlePause = useCallback(() => engineRef.current?.pauseGame(), []);
  const handleToggleMute = useCallback(() => engineRef.current?.toggleMute(), []);
  const handleCycleCamera = useCallback(() => engineRef.current?.cycleCameraMode(), []);
  const handleSelectLivery = useCallback((id: LiveryId) => engineRef.current?.setLivery(id), []);
  const handleTouchBoost = useCallback((active: boolean) => engineRef.current?.setTouchBoost(active), []);
  const handleTouchRoll = useCallback((dir: number) => engineRef.current?.triggerTouchRoll(dir), []);
  const handleFireStart = useCallback(() => engineRef.current?.setTouchFire(true), []);
  const handleFireEnd = useCallback(() => engineRef.current?.setTouchFire(false), []);
  const handleCycleThrottle = useCallback(() => engineRef.current?.cycleThrottle(), []);
  const handleToggleInvertY = useCallback(() => engineRef.current?.toggleInvertY(), []);
  const handleToggleMouseSteer = useCallback(() => engineRef.current?.toggleMouseSteer(), []);
  const handleToggleBloom = useCallback(() => engineRef.current?.toggleBloom(), []);
  const handleVolumeChange = useCallback((v: number) => engineRef.current?.setVolume(v), []);
  const handleCycleBiome = useCallback(() => engineRef.current?.cycleBiome(), []);

  return (
    <main className="game-shell">
      <div ref={mountRef} className="game-canvas" />
      <Hud
        hud={hud}
        onToggleMute={handleToggleMute}
        onPause={handlePause}
        onCycleCamera={handleCycleCamera}
        onTouchBoost={handleTouchBoost}
        onTouchRoll={handleTouchRoll}
        onFireStart={handleFireStart}
        onFireEnd={handleFireEnd}
        onCycleThrottle={handleCycleThrottle}
      />
      <Overlays
        hud={hud}
        onStart={handleStart}
        onStartEndless={handleStartEndless}
        onContinueEndless={handleContinueEndless}
        onResume={handleResume}
        onRestart={handleRestart}
        onReturnTitle={handleReturnTitle}
        onSelectLivery={handleSelectLivery}
        onToggleMute={handleToggleMute}
        onToggleInvertY={handleToggleInvertY}
        onToggleMouseSteer={handleToggleMouseSteer}
        onToggleBloom={handleToggleBloom}
        onVolumeChange={handleVolumeChange}
        onCycleBiome={handleCycleBiome}
      />
    </main>
  );
}
