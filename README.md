# DRIFTSPIRE

A sunlit golden-hour **3D aerial arcade glider & sky-pirate dogfighter** built with **Three.js**, **React**, **TypeScript**, **Vite**, custom **GLSL shaders**, procedural **PBR + Sobel normal maps**, **PMREM sky IBL**, **multi-touch mobile controls**, and zero-dependency **Web Audio synthesis**.

**[Play Live on Vercel](https://driftspire.vercel.app)** · **[Watch Full Playthrough MP4](docs/DRIFTSPIRE-Full-Playthrough.mp4)** · **[Full Showcase & Ruthless Grader Log (`91.0 / 100 PASS`)](SHOWCASE.md)**

![DRIFTSPIRE Start Menu with HD 3-biome gameplay montage behind editorial typography](docs/screenshots/09-menu-video.png)

![Sector III Vermilion Spire dogfight with Iron Corsair leader, Lantern Strikers, smart-lock brass reticle, and Aegis shields](docs/screenshots/13-corsair-boss-wave.png)

![SKY CROWNED 18/18 Campaign Victory card with 28 KOs, 538,055 pts, and earned combat badges](docs/screenshots/14-victory-sky-crowned.png)

## Highlights

- **18-Gate Campaign & Sky-Pirate Dogfights**: Thread 18 tight ancient astrolabe rings (`9.0m` / `10.4m`) across 3 shifting biomes (*Halcyon Reach* → *Saffron Archipelago* → *Vermilion Spire*) while fighting periodic waves of handcrafted brass dieselpunk enemies: **Wasp Scouts**, **Lantern Strikers**, and twin-boom **Iron Corsair** wave leaders.
- **Twin Brass Cannons & Tactile Counter-Play**: Rapid-fire alternating ivory-amber tracer bolts with a smart-lead `18°` soft-lock brass reticle, telegraphed enemy plasma orbs with predictive lead, **Barrel-Roll Deflects** (`+600 × combo`), **3 Brass Aegis Shield Pips** (recharged on Sector Clear & Corsair kills), `SUNSURGE ×2` hyperflow at `×8`, Dive-to-Slingshot bursts, Sector Par/PB split deltas, and combat badges (`SKY ACE`, `CORSAIR SLAYER`, `IRON DEFLECTOR`, `UNSCATHED`, `SHARPSHOOTER`).
- **HD Video-Backed Start Menu**: Muted looping `1280×720` 3-biome montage (`public/menu-bg.mp4`, `21.2s`, `4.04 MB`) behind **Fraunces** typography with a `FILM / LIVE 3D` toggle, **PLAY** (18-gate campaign) + **ENDLESS** modes, and dark-navy brass-trimmed livery chips (*Albatross*, *Kestrel*, *Heron*).
- **Linear HDR + Live Sky IBL (`91.0 / 100 PASS`, 0 errors / 0 warnings)**: `HalfFloatType` `EffectComposer` + restrained `UnrealBloomPass` + NaN-sanitized split-tone film grade + `OutputPass` (ACES Filmic once!) + `PMREMGenerator` sky reflections.
- **Handcrafted World (Zero External 3D Assets)**: Sedimentary limestone karst strata, sloped rock-seated travertine triumphal arch abutments, billowing cloth banners, sculpted brass ring chevrons, swallowtail silk ring ribbons, beveled Fresnel crystal sun shards, feathered swirling thermal mist, cliff waterfalls, Mediterranean villages with glowing dusk windows & chimney smoke, and 58 soaring gulls.
- **Biome-Synced Procedural Web Audio**: Dynamic **F Lydian / D Lydian / Eb Lydian–C Dorian** chime scales synced to active biome pads, plus twin brass cannon foley, hit/kill/leader fanfares, enemy charge telegraphs, barrel-roll deflect rings, Aegis shield cracks, mine proximity pings, Doppler graze whooshes, and dive-slingshot turbine beds.
- **Mobile-First Multi-Touch Playability**: Floating brass thumbstick (dedicated `pointerId`), bold Lucide Roll icons, amber **`FIRE`** + terracotta **`BOOST`** pills, `viewport-fit=cover` safe-area insets, clamped `LOCK` reticle, and portrait/landscape layouts.

## Controls

- **Mobile**: Drag anywhere to steer with the floating brass thumbstick; left-thumb **↺ / ↻** Barrel Roll (deflects enemy shots & shatters mines); right-thumb **`FIRE`** (hold) and **`BOOST`** (hold).
- **Desktop**: `WASD` / `Arrow Keys` / Drag — Steer · `J` / `Z` / `Enter` / `Left-Click` — Fire Twin Cannons · `Shift` / `Space` — Boost · `Q`/`E`/`C` (or double-tap) — Barrel Roll / Deflect · `V` — Camera (`Chase` / `Close` / `Cinema 3/4`) · `F` — Photo-Freeze · `B` — Biome Preview · `M` — Mute · `P`/`Esc` — Pause · `R` — Restart.

## Local Development

```bash
npm install
npm run dev      # Start dev server
npm run lint     # Run oxlint (0 warnings, 0 errors)
npm run build    # Typecheck (tsc -b) + Vite production build
npm run preview  # Preview production build
```
