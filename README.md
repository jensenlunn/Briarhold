# Briarhold (荆棘堡)

[English](#english) · [中文](#中文) · [العربية](#العربية) · [Français](#français) · [Русский](#русский) · [Español](#español)

---

## English

**Briarhold** is a playable 3D oil-painted first-person dark-fantasy adventure built with Three.js and WebGL2. Emerge from a shadowed pine forest with torch and broadsword in hand, follow the winding valley road toward a timber village beneath a crag-top fortress, and battle roaming packs of goblins and trolls across a living canvas of millions of 3D brushstrokes.

## 中文

**荆棘堡（Briarhold）** 是一款基于 Three.js 与 WebGL2 打造的 3D 油画风第一人称暗黑奇幻冒险游戏。你将手持火把与长剑走出幽暗松林，沿山谷古道穿行至悬崖古堡下的村落，在由数百万立体油画笔触构筑的鲜活画卷中迎战游荡的哥布林与巨魔。

## العربية

<div dir="rtl">

**بريارهولد (Briarhold)** هي لعبة مغامرة خيالية مظلمة ثلاثية الأبعاد بمنظور الشخص الأول وبأسلوب اللوحات الزيتية، مبنية باستخدام Three.js وWebGL2. اخرج من غابة صنوبر مظلمة حاملاً الشعلة والسيف، واتبع طريق الوادي المتعرج نحو قرية تحت قلعة شاهقة، وقاتل قطعان الغوبلن والعمالقة وسط عالم حيّ من ملايين ضربات الفرشاة ثلاثية الأبعاد.

</div>

## Français

**Briarhold** est une aventure dark-fantasy 3D à la première personne au rendu peinture à l'huile, construite avec Three.js et WebGL2. Sortez d'une forêt de pins embrumée, torche et épée en main, suivez le sentier de la vallée jusqu'au village niché sous la forteresse, et affrontez gobelins et trolls au cœur d'une toile vivante composée de millions de coups de pinceau en 3D.

## Русский

**Briarhold** — это 3D-приключение от первого лица в жанре тёмного фэнтези со стилистикой масляной живописи на Three.js и WebGL2. Выйдите из сумрачного хвойного леса с факелом и мечом в руках, пройдите по извилистой тропе к деревне у подножия крепости и сразитесь с бродячими гоблинами и троллями в живом мире из миллионов объёмных мазков кисти.

## Español

**Briarhold** es una aventura 3D en primera persona de fantasía oscura con estética de pintura al óleo, construida con Three.js y WebGL2. Sal de un bosque sombrío con antorcha y espada en mano, recorre el sendero del valle hacia la aldea bajo la fortaleza del risco y enfréntate a goblins y troles sobre un lienzo vivo formado por millones de pinceladas en 3D.

---

## Controls

| Action | Desktop | Touch / Mobile |
| --- | --- | --- |
| Look | Click canvas to lock pointer, then move mouse | Drag the right half of the screen |
| Move & Sprint | `WASD` or Arrow keys; hold `Shift` to sprint | Drag the left half (pushing further auto-sprints) |
| Jump | `Space` | Tap the **JUMP** button |
| Swing Sword | Left click, `F`, or `E` | Tap the right half of the screen |
| Mute / Unmute | `M` or click the mute button | Tap the mute button |
| Pause / Resume | `Esc` | Pause overlay button |

## Combat & Creatures

Packs of **goblins** and lumbering **trolls** patrol the meadows, ruins, and valley trails (`src/mobs.ts`):

- **Aggro & Telegraphing:** Creatures spot you from roughly 17 m away, charge in, and wind up a heavy club swing. Step back or jump to evade before the strike lands.
- **Sword Strikes:** Swinging your blade cleaves every creature within reach in front of you, knocking them back with a hit flash and paint flecks. A goblin falls in 3 hits; a troll takes 9.
- **Health & Recovery:** You start with 5 hearts displayed as pixel sprites when wounded. Avoiding hits for a short period lets your hearts regenerate.
- **Respawn:** If you are struck down, you return to the forest trailhead and every camp resets.

## Oil-Paint 3D Rendering & Spatial Audio

### Living Oil-Paint World (`src/paint.ts`, `src/brush.ts`, `src/things.ts`, `src/world.ts`)

Briarhold does not use a screen-space painterly filter. The entire valley is built from **~2.5 million instanced 3D brush dabs** pinned to world geometry and rendered with custom GLSL3 shaders:

```
under ── coarse flat-shaded underpainting meshes so gaps never show through
dabs  ─── ~2.5M instanced cards sampling an 8-mark procedural bristle brush sheet
          face: billboards facing the eye along a flow direction (leaves, bark, boughs, grass, clouds)
          lie:  surface-aligned strokes following grain (ground, walls, roofs, rock)
```

- **World-Pinned Strokes:** Dabs stay anchored in 3D space as you walk and turn, eliminating screen-space swimming.
- **Procedural Bristle Sheet:** `src/brush.ts` generates an eight-mark brush atlas (dry drags, curved strokes, pressed dabs) lit by a raking impasto highlight.
- **Baked Sun & Shade:** Valley shadow depth is captured once from the sun; each dab takes sun or shade as a whole mark for crisp, painterly shadow edges.
- **Wind & Mist:** Gust bands sweep across the valley, bending grass, pushing boughs, carrying torn leaves, and drifting clouds while distance mist layers the valley depth.
- **Rank-Based LOD:** Each dab has a deterministic rank so distant strokes thin out and expand smoothly without popping, while fine strokes switch to a clean silhouette variant.
- **Finish Pass:** A single post-process pass (`src/main.ts`) applies narrow-reach FXAA, clamped sharpening, violet-shadow / warm-highlight colour grading, canvas weave, and subtle varnish.
- **Viewmodel Sprites:** The torch, sword, flame sparks, and health hearts render in a dedicated orthographic overlay (`src/viewmodel.ts`).

### Spatial Web Audio (`src/audio.ts`)

Short, dry recordings in `public/audio/` are driven through the Web Audio API with distance attenuation, stereo panning, and per-play pitch variation (trolls reuse goblin vocalizations pitched slower). Footsteps respond to grass versus gravel, wind volume tracks the live gust passing over the player, a crackling torch loops at hand, and an ambient soundtrack underscores the valley.

## Local Development

Requires Node.js 20+ and [pnpm](https://pnpm.io/).

```bash
pnpm install
pnpm dev        # Start local Vite dev server
pnpm typecheck  # Run TypeScript type checking
pnpm build      # Typecheck and build production bundle to dist/
pnpm preview    # Preview the production build locally
```

## Deployment (Cloudflare Workers)

Briarhold deploys as a static asset site on Cloudflare Workers using `wrangler.jsonc` (`workers_dev: true`, no Worker runtime script required). Caching and security headers are configured in `public/_headers`.

```bash
pnpm deploy
```

## Credits & License

- **Oil-Paint Dab Technique:** Inspired by and adapted from the MIT-licensed [oil-paint](https://patch.gg/blendi/oil-paint) shader technique.
- **Audio Assets:** Sound effects (CC0 1.0) and music attributions are listed in [`public/audio/CREDITS.md`](public/audio/CREDITS.md).
- **License:** Released under the MIT License — see [`LICENSE`](LICENSE) for details.

See [`AGENTS.md`](AGENTS.md) for codebase architecture and engineering notes.
