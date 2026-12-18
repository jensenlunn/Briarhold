# Briarhold (荆棘堡)

Playable 3D oil-painted first-person dark-fantasy adventure (forest path, village, crag-top castle, roaming goblins and trolls).
Vite + TypeScript + Three.js (WebGL2 / GLSL3), no UI framework.

Run `pnpm typecheck` after every change. `pnpm dev` starts Vite; `pnpm preview` serves the production build locally.

The game deploys as a static asset site on Cloudflare Workers (`wrangler.jsonc`, `workers_dev: true`, no Worker code) with cache and security headers in `public/_headers`. `vite.config.ts` targets `es2022` and splits `three` into its own manual chunk. Deploy with `pnpm deploy` (runs `pnpm build && wrangler deploy`).

## Architecture

```
src/main.ts ───────▶ WebGL2 renderer, finish pass, input (desktop + mobile auto-sprint),
   │                 pause/mute/reticle HUD, player step (walk, sprint, jump, health),
   │                 game loop, dev-only window.game debug hook
   │
   ├──▶ src/world.ts ───── buildWorld(): one static scene, built once at load (~2.5M dabs)
   │       groundHeight(x, z) ◀── axis slope table + valley funnel + far hills
   │       buildZones() ─────────▶ zone map read while painting: r path, g lit ground, b forest shade
   │       buildGround() ────────▶ under mesh + strokes, finer near paths (GROUND_BANDS), grass tufts
   │       spatial collider grid ─▶ cell-indexed static obstacle lookup for fast pushOut()
   │       layout tables (trees, bushes, houses, castle, peaks) ──▶ painters in things.ts
   │       sky, mist banks, cloud veil: dabs placed directly
   │
   ├──▶ src/things.ts ──── painters for world objects, each lays underpainting + strokes on a Canvas:
   │                       paintSolid (walls, roofs, rock), paintCrown (leaves), paintTrunk, paintFir, paintTuft
   │
   ├──▶ src/paint.ts ───── RAMPS palette, Dabs (instanced cards + GLSL3 dab shader),
   │       │               Under (GLSL3 underpainting shader), bakeShade, noise & wind helpers
   │       └──▶ src/brush.ts ── procedural brush sheet: eight bristle marks generated in code
   │
   ├──▶ src/mobs.ts ────── buildMobs(): goblins and trolls in camps (CAMPS). update() ──▶ think
   │                       (stance: roam, chase, windup, recover, reel, dead) ──▶ move ──▶ pose.
   │                       strike(): resolves player sword hits
   │
   ├──▶ src/audio.ts ───── buildAudio(): Web Audio API sampler for public/audio, wind & torch loops,
   │                       ambient music, mute state, distance attenuation & stereo panning
   │
   └──▶ src/viewmodel.ts ─ hands as pixel sprites (torch, sword), flame wobble, sparks, hearts:
                           dedicated orthographic overlay scene drawn after the finish pass
```

One frame (`advance` in `main.ts`):

```
step(dt) ──▶ mobs.update() ──▶ damage taken ──▶ hurt()        (respects GRACE_SECONDS invulnerability)
         ──▶ hands.update() ─▶ struck: blade lands ──▶ mobs.strike() ──▶ flash, knockback, flecks, death
         ──▶ MobEvent[] from both ──▶ audio.play()            (MOB_SOUNDS maps actions to sounds)
         ──▶ render()
```

### Rendering & World Rules

The brush-dab technique is adapted from the MIT-licensed [oil-paint](https://patch.gg/blendi/oil-paint) approach:

- **Everything visible is a dab or an under mesh.** No Three.js scene lights. The painterly look must stay pinned to 3D world space — never add screen-space painterly filters, pixel grids, blurs, or outlines.
- **GLSL3 Shaders (`src/paint.ts`):** Both the instanced dab material and underpainting material use `THREE.GLSL3` shaders.
- **Finish Pass (`src/main.ts`):** The world renders into a 4x MSAA render target and is finished pixel-by-pixel: narrow-reach FXAA (2 px reach so small strokes are not smeared), clamped sharpening (`sharpened`), colour grading (shadows toward violet, highlights toward warm yellow, lifted darks), canvas weave, highlight rolloff, and subtle varnish. Viewmodel hands and hearts are drawn after the finish pass.
- **Adaptive Resolution:** Drawn at native screen pixels (capped at 2400 on the short side); `keepPace` steps resolution down smoothly when frames run slow. Stroke sizes remain independent of render scale.
- **Instanced Dabs:** `face` dabs face the camera and align along `dir`; `lie` dabs sit flat on surfaces and stand up when viewed edge-on. Edges use alpha-to-coverage (requiring MSAA) with 1 px screen-space antialiasing (`fwidth`) and rim highlight fadeout to avoid shimmer in motion.
- **Baked Colours & Lighting:** Base colours are mixed once at world build (`RAMPS` in `src/paint.ts`). The dab shader adds subtle colour jitter, lighter paint streaks, and raking impasto light (`uImpasto`). Colours stay in raw sRGB via `hex()` without `THREE.Color` conversion.
- **Sun & Shade (`bakeShade` in `paint.ts`):** Sun depth is rendered once from the valley's under meshes. Each dab samples its anchor point and takes sun or shade whole, creating ragged painterly shadow edges. Shadow-casting meshes must enable `CASTER_LAYER`.
- **Mist & `far` Canvas:** Distance mist (`hazed`) is computed per dab from true camera distance — never bake haze into colours. The `far` canvas (castle, crag, distant peaks, mist banks, cloud veil) skips shade and mist and is drawn `layered` (no depth write) in strict far-to-near push order to prevent z-fighting flicker.
- **Wind (`WIND` in `paint.ts`, `uWind`):** Gust bands cross the valley (`gustAt`). Dabs displace downwind by kind `gust` and flutter by `sway * bend` (0 for bark, higher on fir tops; grass bends from its base). Shade is always sampled at the dab's un-displaced anchor. `buildFlyingLeaves` spawns drifting leaves around the camera; `SKY_TURN` rotates the sky dome smoothly across `SKY_SEAM`.
- **Lying Depth Step (`uDepthStep`):** Surface-lying strokes receive a tiny clip-depth offset so overlapping strokes on one surface do not z-fight at distance. Keep `depthWrite` enabled for valley geometry.
- **Rank-Based Far LOD:** Each dab has a fixed rank. Beyond the distance where it would shrink below its minimum screen size, only lower-ranked dabs remain and grow to cover neighbours without popping. Small screen-space strokes switch to the plain alpha silhouette (`uFine`) to avoid bristle noise.
- **Spatial Collider Grid (`src/world.ts`):** Static obstacle colliders (trees, rocks, houses, bushes) are indexed in a 2D spatial grid so player and mob `pushOut()` checks query only nearby cells instead of scanning every collider each frame.
- **Creatures (`src/mobs.ts`):** Each mob kind's 5 body parts (body, arms, legs) are painted once with `paintSolid` using top-down lighting (`lightOf: fromAbove`) so shading stays consistent as they turn. Instances share geometries with per-mob materials (`uFlash` for hit flashes). Never scale a mob group (dab sizes are in metres and ignore group scale); define a larger kind via `scale` in `KINDS`.

### HUD, Input & Audio

- **HUD & Controls (`index.html`, `src/main.ts`):** Supports pointer-lock mouse look + `WASD`/Arrows + `Shift` sprint + `Space` jump + click/`F`/`E` swing, `Esc` pause overlay, `M` / button mute toggle, center reticle, and touch controls (left-half virtual stick with outer-ring auto-sprint, right-half drag-look / tap-swing, JUMP button).
- **Audio (`src/audio.ts`):** Initialized lazily on first user gesture (`unlock`). Sound effects are mono 22050 Hz 16-bit CC0 WAVs in `public/audio/` documented in `public/audio/CREDITS.md` and registered in `SOUNDS`. Loops must be seamless. `gustAt` in `paint.ts` drives live wind volume so heard gusts match visible gusts.
- **Game State:** Player state lives in `main.ts` and creature state in each `Mob`. Inter-module events are returned directly (`mobs.update()` returns damage dealt; `hands.update()` returns `struck`).

## Hand Sprites

First-person torch and sword sprites are cut from flat magenta (`#FF00FF`) source artwork onto the viewmodel pixel grid:

```
source art + #FF00FF background (assets/torch-source.jpg, assets/sword-source.jpg)
   ──▶ npx tsx scripts/cut-sprite.ts <source> <output.png> <width> <height>
   ──▶ public/sprites/torch.png (150 x 312), public/sprites/sword.png (135 x 412)
```

```bash
npx tsx scripts/cut-sprite.ts assets/torch-source.jpg public/sprites/torch.png 150 312
npx tsx scripts/cut-sprite.ts assets/sword-source.jpg public/sprites/sword.png 135 412
# or with Bun:
bun scripts/cut-sprite.ts assets/torch-source.jpg public/sprites/torch.png 150 312
bun scripts/cut-sprite.ts assets/sword-source.jpg public/sprites/sword.png 135 412
```

Sprite placement, flame bounds, and sword pivot coordinates live in `TORCH` and `SWORD` in `src/viewmodel.ts`; update them whenever sprite dimensions change. Walk sway harmonics live in `WALK` (`src/viewmodel.ts`) synchronized to `WALK_CADENCE` (`0.87 s` per two-step cycle in `src/main.ts`).

## Dev Debug Hook

In development builds (`import.meta.env.DEV`), `src/main.ts` exposes `window.game` for inspection and deterministic frame captures (stripped in production builds):

```js
game.snap({ x: 0, z: 14, yaw: 0, pitch: -0.05 }) // place player and return a PNG data URL
game.manual = true; game.stick.y = -1; game.tick(1 / 24) // step frame-by-frame while walking
game.counts // inspect dab counts per canvas
game.mobs.list // inspect active creatures
```
