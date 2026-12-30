# DRIFTSPIRE — Final Visual Showcase

> A sunlit golden-hour 3D aerial arcade glider game built with **Three.js**, **React**, **TypeScript**, **Vite**, custom **GLSL shaders**, procedural **PBR + Sobel normal maps**, **PMREM sky IBL**, **multi-touch mobile controls**, and zero-dependency **Web Audio synthesis**.

- **Play Live on Vercel:** [https://driftspire.vercel.app](https://driftspire.vercel.app)
- **Full Campaign Playthrough MP4 (`1280×720`, `24fps`, stereo AAC):** [docs/DRIFTSPIRE-Full-Playthrough.mp4](docs/DRIFTSPIRE-Full-Playthrough.mp4) (`26.8s`, 12/12 gates, `304,470` pts, `SKY CROWNED`)
- **GitHub Repository:** [https://github.com/clickteig11-byte/driftspire](https://github.com/clickteig11-byte/driftspire)

---

## Redesigned Video-Backed Start Menu

Looping muted gameplay film (`public/menu-bg.mp4`, `960×540`, `19.5s`, `3.0 MB`) spanning all three biomes behind the asymmetric **Fraunces** editorial hero, with a live `FILM / LIVE 3D` toggle, **PLAY** (3-sector / 12-gate campaign), and **ENDLESS** CTA cluster.

![Redesigned desktop Start Menu with looping gameplay video](docs/screenshots/09-menu-video.png)

![Redesigned mobile portrait Start Menu with looping gameplay video](docs/screenshots/10-menu-video-mobile.png)

---

## Ruthless Art Director Progression (`36 → 69 → 87 / 100`)

| Category | R1 | R2 | **R3** | Weight |
| --- | ---: | ---: | ---: | ---: |
| Environment, Lighting, IBL & Atmospheric Depth | 7 | 15 | **18** | / 20 |
| Terrain, Architecture & Set-Piece Craft | 5 | 11 | **15** | / 20 |
| Hero Aircraft Craft & Materials | 8 | 11 | **14** | / 15 |
| VFX, Shards, Ring Gates & Readability | 5 | 9 | **13** | / 15 |
| Living World Detail | 2 | 10 | **13** | / 15 |
| UI, Typography, HUD Clarity & Game Feel | 9 | 13 | **14** | / 15 |
| **TOTAL** | **36** | **69** | **87** | **/ 100 (+51 pts)** |

---

## Gallery (Final Round 3 Captures, 1280×720)

### 1. Live Title Screen (*Halcyon Reach*)
Right-of-center trailer composition framing the warm travertine sunburst arch, burnished antique-gold astrolabe Ring Gate, cliffside village, cascading waterfall, and soaring gulls alongside clean **Fraunces** typography and a Biome Preview pill (`B`).

![Title screen over Halcyon Reach](docs/screenshots/01-title-halcyon.png)

### 2. Golden-Hour Archipelago Approach
Warm travertine triumphal arch with dentil cornice, carved brass sunburst keystone, anchored bunting garlands, outer pier banners, sloped cliff-seated buttresses, relocated front-cliff waterfall, rim-anchored ivy, stepped karst spires, and courtyard cottages with curling chimney smoke.

![Golden-hour approach through the Twin Arch](docs/screenshots/02-golden-hour-approach.png)

### 3. Cinema Orbit 3/4 Hero View — *Halcyon Reach* (`V`)
Riveted enameled *Albatross* livery, painted wing roundels & rib shading, brass nose spinner, cockpit pilot & bubble canopy, port/starboard nav lights, silky wingtip ribbons, plunging waterfall with billowing foam splash, and gnarled umbrella pines over *Porco Rosso* turquoise ocean swells.

![Cinema Orbit 3/4 hero close-up in Halcyon Reach](docs/screenshots/03-cinema-hero-halcyon.png)

### 4. Cinema Orbit — *Saffron Archipelago* (Noon)
Instant dynamic biome shifting changes sky Rayleigh scatter, ocean tint, lighting direction, and live `PMREMGenerator` environment reflections.

![Cinema Orbit in Saffron Archipelago](docs/screenshots/04-cinema-saffron-noon.png)

### 5. Cinema Orbit — *Vermilion Spire* (Dusk)
Coral-apricot twilight sky, indigo sea swells, warm terracotta cliffs, and champagne-gold IBL reflections across the *Albatross* hull.

![Cinema Orbit in Vermilion Spire Dusk](docs/screenshots/05-cinema-vermilion-dusk.png)

### 6. *Vermilion Spire* Dusk — Village & Sunset
Soft feathered sunset glow melting into coral clouds, glowing amber cottage windows, illuminated brass courtyard path lanterns, and burnished antique-gold astrolabe Ring Gates.

![Vermilion Dusk village with glowing windows and path lanterns](docs/screenshots/06-vermilion-dusk-village.png)

### 7. Boost Action (`139 KTS`)
Zero whiteout bloom and zero bottom-edge laser streaks — clean peripheral tapered S-curve wind ribbons frame high-speed flight while keeping the aircraft and avionics arc razor sharp.

![Boost action through the Twin Arch](docs/screenshots/07-boost-action.png)

### 8. Archival Parchment Pause & Settings
Opaque warm woven-paper vellum card with zero ghost bleed-through, **Invert Y** toggle, **Bloom** toggle, **Master Volume** brass slider, and live **Airframe Livery** selector (*Albatross* / *Kestrel* / *Heron*).

![Opaque parchment Pause modal with flight settings](docs/screenshots/08-pause-parchment-ui.png)

---

## Mobile & Desktop Controls

### Mobile (Touch / Multi-Touch)
- **Floating Brass Thumbstick:** Drag anywhere on the screen to steer smoothly with a dedicated `pointerId` (relative origin, `5px` deadzone, `56px` radius) — holding **BOOST** or tapping **ROLL** never cancels your steering thumb!
- **Haptic Feedback:** Gentle vibration pulses on touch Roll, Boost ignition, and crashes.
- **Notch & Landscape Safe:** Full `viewport-fit=cover` safe-area inset support and responsive portrait/landscape HUD layouts.

### Desktop
| Key | Action |
| --- | --- |
| `WASD` / `Arrow Keys` / Drag | Pitch & Bank Steering |
| `Shift` / `Space` | Boost Exhaust Surge |
| `Q` / `E` / `C` / Double-tap `A`·`D` | 360° Barrel Roll (invulnerable & shatters mines) |
| `V` | Cycle Camera (`Chase` → `Close` → `Cinema Orbit 3/4`) |
| `F` | Photo-Freeze Mode (clean screenshot freeze!) |
| `B` | Preview Biome (in Title, Cinema, or Photo-Freeze) |
| `M` | Toggle Procedural Web Audio |
| `P` / `Esc` | Pause & Settings |
| `R` | Instant Relaunch |

## Dopamine & Flow Systems

- **`SUNSURGE ×2` Hyperflow (`×5+` Combo)** — Doubles all scoring, lifts golden bloom & rim aura, and celebrates with fanfare.
- **Dive-to-Slingshot Boost** — Dive steeply (`S` / `↓`) to charge kinetic energy (`DIVE` → `PULL UP!`), then pull up for an explosive speed burst & combo jump.
- **Bullseye Micro-Hitstop** — Center 42% ring passes deliver a crisp `30ms` freeze punch, `+2` combo jump, and extra boost refill.
- **Escalating Grazes** — `GRAZE!` → `RAZOR CLOSE!` → `FEARLESS!` with Doppler air-shear audio and spark spray.
- **Shard Combo Extension** — Magnetic wind-crystal shards play a climbing pentatonic harp scale and add **+0.9s** to your combo timer.
- **Live Rank Promotions & Badges** — Celebrate **BRONZE / SILVER / GOLD / ACE** live mid-flight, chase your high score with a real-time **`TO GO`** whisper, and collect Flight Badges.
