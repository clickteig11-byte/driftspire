# DRIFTSPIRE — Visual Showcase

> A sunlit golden-hour 3D aerial arcade glider game built with **Three.js**, **React**, **TypeScript**, **Vite**, custom **GLSL shaders**, procedural **PBR textures**, and zero-dependency **Web Audio synthesis**.

- **Play Live on Vercel:** [https://driftspire.vercel.app](https://driftspire.vercel.app)
- **GitHub Repository:** [https://github.com/clickteig11-byte/driftspire](https://github.com/clickteig11-byte/driftspire)

---

## Screenshots

### 1. Golden-Hour Archipelago Approach
Monumental marble arch with fluttering banners framing an ornate double-torus brass-and-stone Ring Gate over a sunlit turquoise ocean, travertine cliffs, cypress pines, and crisp sky-legible HUD typography.

![Golden-hour approach through the marble archway](docs/screenshots/01-golden-hour-approach.png)

### 2. 240 KTS Bullseye Boost & Shockwave
Threading dead-center through a Ring Gate triggers a **BULLSEYE!** with micro-hitstop freeze-frame, double luminous shockwave rings, golden particle burst, radial speedlines, `+2` combo surge, and dynamic FOV punch.

![240 KTS boost bullseye shockwave](docs/screenshots/02-bullseye-boost.png)

### 3. Karst Spire Ring-Run & Thermal Updraft
Deterministic C¹ Hermite spline corridors weave through soaring limestone sea-stacks and swirling golden thermal columns that lift the glider skyward while recharging boost energy.

![Spire Ring-Run diving into a thermal updraft](docs/screenshots/03-spire-run-dive.png)

### 4. Cinema Orbit Hero View (`V`)
Toggle Cinema Orbit camera anytime to capture clean reticle-free B-roll of your sculpted *Albatross* airframe (3 enameled liveries: **Albatross**, **Kestrel**, **Heron**) with spinning wooden propeller blur, tinted canopy, authentic port/starboard nav lights, and sparkling shard particles.

![Cinema Orbit hero close-up with Kestrel livery](docs/screenshots/04-cinema-orbit-hero.png)

### 5. Sunlit Frosted-Vellum Pause & Telemetry UI
Editorial typography (**Fraunces** + **Plus Jakarta Sans** + **JetBrains Mono**) over warm translucent vellum glass — zero dark/neon clutter.

![Frosted-vellum pause overlay over floating islands](docs/screenshots/05-pause-vellum-ui.png)

---

## Dopamine & Flow Mechanics

| Mechanic | How It Feels |
| --- | --- |
| **SUNSURGE ×2 (Fever Mode)** | Chain `×5+` combos to ignite hyperflow: **doubles all scoring**, intensifies solar bloom & wingtip ribbons, and triggers a radiant golden aura. |
| **Dive-to-Slingshot Boost** | Dive steeply (`S` / `↓`) to charge kinetic energy (`DIVE → PULL UP!`), then pull up to unleash a massive **SLINGSHOT!** speed burst and combo bump. |
| **Bullseye Micro-Hitstop** | Thread the center 42% of any Ring Gate for a crisp `30ms` impact punch, **+2 combo jump**, and double spark shower. |
| **Near-Miss Proximity Graze** | Skim cliffs, arches, and spires to escalate `GRAZE!` → `RAZOR CLOSE!` → `FEARLESS!` with Doppler air-shear whoosh and spark spray. |
| **Shard Combo Extension** | Magnetic Sun Shards curve toward your wings, play a climbing pentatonic harp scale, and add **+0.9s** to your active combo timer. |
| **Barrel Roll Mine Shatter** | Corkscrew (`Q` / `E` / double-tap) straight through floating coral sky-mines to shatter them for massive combo & boost rewards. |
| **Live Rank & Chase Tension** | Mid-flight celebrations for **BRONZE / SILVER / GOLD / ACE** ranks, real-time **`TO GO`** countdown near your high score, and earned **Flight Badges**. |

## Controls

| Key | Action |
| --- | --- |
| `WASD` / `Arrow Keys` / Pointer Drag | Pitch & Bank Steering |
| `Shift` / `Space` | Boost Exhaust Surge |
| `Q` / `E` / `C` / Double-tap `A`·`D` | 360° Barrel Roll (invulnerable & shatters mines) |
| `V` | Cycle Camera (`Chase` → `Close` → `Cinema Orbit`) |
| `M` | Toggle Procedural Web Audio |
| `P` / `Esc` | Pause |
| `R` | Instant Relaunch |

## Engineering Highlights

- **Zero External 3D Models or Audio Files**: 100% procedural PBR Canvas2D textures (`limestone`, `meadow`, `marble`, `brass`, `wood`, `sailCloth`, sprites), sculpted Three.js airframe geometry, and real-time Web Audio synthesis (Lydian ring chords, pentatonic shards, aerodynamic wind, prop hum, generative major-9th biome pad).
- **Custom GLSL Shaders**: 3-stop Rayleigh/Mie sky dome with 4-octave cirrus FBM clouds, grid-snapped Gerstner ocean waves with analytical normals & foam crests, wrap-lit instanced cumulus cloud banks, dual-layer boost exhaust plume, and corkscrewing world-space wingtip ribbon trails.
- **3 Seamless Shifting Biomes**: *Halcyon Reach* (Golden Dawn) → *Saffron Archipelago* (Cobalt Noon) → *Vermilion Spire* (Coral Dusk).
- **5 Handcrafted Archipelago Set-Pieces**: *Twin Arch Canyon*, *Spire Ring-Run*, *Windmill Atoll*, *Hanging Bridge Thread*, and *Grand Sanctuary Gate*.
