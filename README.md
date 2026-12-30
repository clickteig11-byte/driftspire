# DRIFTSPIRE

A sunlit golden-hour 3D aerial arcade glider game built with **Three.js**, **React**, **TypeScript**, **Vite**, custom **GLSL shaders**, procedural **PBR textures**, and zero-dependency **Web Audio synthesis**.

**[Play Live on Vercel](https://driftspire.vercel.app)** · **[Full Visual Showcase & Screenshots](SHOWCASE.md)**

![DRIFTSPIRE golden-hour flight approaching the marble arch and ring gate](docs/screenshots/01-golden-hour-approach.png)

![DRIFTSPIRE Cinema Orbit close-up of the Kestrel glider](docs/screenshots/04-cinema-orbit-hero.png)

## Features

- **Custom GLSL Sky, Ocean & Clouds**: Rayleigh/Mie sunlit sky dome with animated cirrus FBM clouds, grid-snapped Gerstner wave ocean with specular glints & crest foam, wrap-lit instanced cumulus cloud banks, and atmospheric horizon silhouettes.
- **3 Shifting Biomes**: Smooth lighting, sky, ocean, and soundtrack transitions across *Halcyon Reach*, *Saffron Archipelago*, and *Vermilion Spire*.
- **Sculpted Racing Glider**: Lofted airframe with cambered gull-dihedral wings, articulated ailerons/elevator/rudder, spinning wooden propeller + blur disc, glass canopy, authentic port/starboard nav lights, boost exhaust plume, and corkscrewing world-space wingtip ribbons. Switch freely between **Albatross**, **Kestrel**, and **Heron** liveries.
- **Addictive Arcade Flow**: `SUNSURGE ×2` hyperflow mode at ×5+ combo, Dive-to-Slingshot boosts, Bullseye micro-hitstop, escalating near-miss grazes, magnetic shard combo extensions, barrel-roll mine shattering, live medal rank promotions, and earned Flight Badges.
- **Procedural Web Audio Soundscape**: Velocity-reactive wind rush, warm propeller hum, generative major-9th biome pad, Lydian ring-gate marimba/bell chords, pentatonic shard arpeggios, Doppler graze whooshes, and brass sector fanfares.
- **5 Set-Piece Archipelago Archetypes**: *Twin Arch Canyon*, *Spire Ring-Run*, *Windmill Atoll*, *Hanging Bridge Thread*, and *Grand Sanctuary Gate*, chained along a smooth continuous C¹ Hermite spline corridor.

## Controls

- `WASD` / `Arrow Keys` / Pointer Drag — Steer
- `Shift` / `Space` — Boost
- `Q` / `E` / `C` (or double-tap `A`/`D`) — Barrel Roll
- `V` — Cycle Camera (`Chase` / `Close` / `Cinema Orbit`)
- `M` — Mute / Unmute Audio
- `P` / `Esc` — Pause
- `R` — Instant Restart

## Local Development

```bash
npm install
npm run dev      # Start dev server
npm run lint     # Run oxlint
npm run build    # Typecheck (tsc -b) + Vite production build
npm run preview  # Preview production build
```

## Architecture

```text
src/
├── App.tsx                  # Thin React shell mounting engine + HUD + Overlays
├── index.css                # Sunlit Mediterranean vellum design system & animations
├── components/
│   ├── Hud.tsx              # Diegetic SVG avionics, reticle, top scrim, SUNSURGE HUD
│   └── Overlays.tsx         # Live attract Title Screen, Pause modal, Flight Telemetry
└── game/
    ├── types.ts             # Shared types, biome palettes, liveries, constants
    ├── textures.ts          # Deterministic procedural PBR Canvas2D textures
    ├── environment.ts       # GLSL sky dome, ocean shader, instanced clouds, biome rig
    ├── aircraft.ts          # Sculpted glider, articulated surfaces, wingtip ribbons
    ├── fx.ts                # Zero-allocation pooled particles, shockwaves, speed streaks
    ├── worldGen.ts          # C¹ Hermite floating archipelago set-piece generator
    ├── audio.ts             # Procedural Web Audio synthesizer & dynamic flight beds
    └── engine.ts            # Three.js + EffectComposer loop, physics, dopamine systems
```
