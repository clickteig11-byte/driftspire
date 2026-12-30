# DRIFTSPIRE

A sunlit golden-hour 3D aerial arcade glider game built with **Three.js**, **React**, **TypeScript**, **Vite**, custom **GLSL shaders**, procedural **PBR + Sobel normal maps**, **PMREM sky IBL**, **multi-touch mobile controls**, and zero-dependency **Web Audio synthesis**.

**[Play Live on Vercel](https://driftspire.vercel.app)** · **[Full Showcase & All 8 Screenshots](SHOWCASE.md)**

![DRIFTSPIRE Vermilion Dusk village with glowing amber windows and antique gold rings](docs/screenshots/06-vermilion-dusk-village.png)

![DRIFTSPIRE Cinema Orbit 3/4 hero close-up of the Albatross glider](docs/screenshots/03-cinema-hero-halcyon.png)

## Highlights

- **Single Linear HDR Pipeline & Live Sky IBL**: `HalfFloatType` `EffectComposer` + restrained `UnrealBloomPass` + split-tone film grade + `OutputPass` (ACES Filmic once!) + `PMREMGenerator` sky reflections with a warm frontal champagne-gold bounce lobe.
- **Handcrafted World (Zero External 3D Assets)**: Multi-tier karst islands, world-space triplanar limestone/marble/meadow shading, warm travertine triumphal arch with sunburst keystone & anchored garlands, cascading cliff waterfalls into billowing splash foam, Mediterranean terracotta villages with glowing dusk windows & chimney smoke, rim-anchored ivy, organic foliage, and 58 animated soaring seabirds/gulls.
- **3 Shifting Biomes**: *Halcyon Reach* (Golden Dawn) → *Saffron Archipelago* (Cobalt Noon) → *Vermilion Spire* (Coral Dusk).
- **Sculpted *Albatross* Airframe**: 512×512 riveted enamel hull & doped-linen ribbed wing maps, radial 2-blade motion-blur prop arc, tapered airfoil control surfaces, authentic crimson/emerald nav lights, 3-tier Mach-cone boost plume, silky wingtip ribbons, and 3 liveries (*Albatross*, *Kestrel*, *Heron*).
- **Mobile-First Multi-Touch Playability**: Floating relative virtual brass thumbstick (dedicated `pointerId`, deadzone, safe-area insets, haptic vibration, portrait & landscape phone layouts).
- **Max-Dopamine Flow**: `SUNSURGE ×2` hyperflow mode, Dive-to-Slingshot boosts, Bullseye micro-hitstop, escalating near-miss grazes, magnetic shard combo extensions, barrel-roll mine shattering, live medal promotions, and earned Flight Badges.
- **Procedural Web Audio**: Velocity-reactive wind, warm prop hum, major-9th biome pad, Lydian ring chords, pentatonic shard arpeggios, Doppler graze whooshes, and brass sector fanfares.

## Controls

- **Mobile**: Drag anywhere to steer with the floating brass thumbstick; right-thumb **BOOST** (hold) and **↺ / ↻** roll buttons.
- **Desktop**: `WASD` / `Arrow Keys` / Drag — Steer · `Shift` / `Space` — Boost · `Q`/`E`/`C` (or double-tap) — Barrel Roll · `V` — Camera (`Chase` / `Close` / `Cinema 3/4`) · `F` — Photo-Freeze · `B` — Biome Preview · `M` — Mute · `P`/`Esc` — Pause · `R` — Restart.

## Local Development

```bash
npm install
npm run dev      # Start dev server
npm run lint     # Run oxlint
npm run build    # Typecheck (tsc -b) + Vite production build
npm run preview  # Preview production build
```
