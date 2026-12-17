# AGENTS.md — ETHOS 0

## Architecture
- `index.html`: all the HUD, modal, intro and touch-control markup. Text comes from `data-i18n` keys.
- `src/main.js`: the entry point. It only imports `src/game/game.js`.
- `src/game/game.js`: the game itself, which covers:
  - the renderer and post-processing (PCF shadows, PMREM environment maps, ACES tone mapping, bloom)
  - the intro flyover and the modals
  - survival stats, scavenging and dialogues
  - the three missions with their cinematics and achievements, and both endings
  - drones, collision, and the 1st/3rd-person camera
  - `?debug` shows an FPS and draw-call overlay and exposes `window.__ethos`.
- `src/game/hud.js`: the compass, rotating radar, stat bars, mission card, contextual prompt with a hold ring, toasts and the achievement banner. It is DOM and canvas only and contains no game logic.
- `src/i18n.js`: the full BG/EN dictionary, with the exact intro subtitles in `introSlides`. Use `T(key)`, `setLang` and `onLang`.
- `src/style.css`: the obsidian-glass HUD, with phone breakpoints for 375–430 px widths.
- `src/input.js`: keyboard, mouse-drag look, touch joystick, swipe look and a hold-able action button.
- `src/core/`:
  - `textures.js` loads the PBR sets and builds the procedural maps. `worldUV()` sets 1 repeat = 2.5 m.
  - `materials.js` holds the shared `M`. The snow albedo is blended toward compacted snow in its shader.
  - `lights.js` is a pooled virtual PointLight manager.
  - `batch.js` does static mesh merging.
  - `merge.js` is a tolerant `mergeGeometries` that accepts mixed indexed and non-indexed parts. Use it instead of the raw three.js one.
  - `util.js` holds shared helpers.
- `src/fx/particles.js`: Sprite steam, smoke, breath, flame and sparks, plus snowfall.
- `src/characters/human.js`: `createHuman(variant, opts)` → `{ root, height, update(dt, speed, t), setAction(name), mouthWorld(v) }`.
  - Variants: `player`, `kamen`, `mira`, `survivor`, `elite`.
  - Actions: `idle`, `warmHands`, `cold`, `crank`, `drink`.
  - Each human is a single procedural SkinnedMesh with 17 bones, scaled so the crown is exactly 1.75 m and the soles sit at y = 0. Never use Soldier.glb or robot models.
- `src/world/props.js`: every `P.*` prop factory used by `city.js`. The steam valve's wheel is a child named `handwheel`.
- `src/world/structures.js`, `src/world/city.js` and `src/world/bunker.js`: the three structures, the district, and the Ending A interior.
- `src/audio/audio.js`: the procedural Web Audio singleton.
  - Call `unlock()` from the first gesture.
  - Call `update(dt, {scene, fire, steam, drone, wind, indoor, speed})` every frame.
  - `step(surface, sprint)` plays a footstep, and there are named one-shot sounds.

## Conventions
- Units are metres. Feet sit at y = 0, and +Z is south.
- Merge static geometry and use the pooled lights instead of adding raw PointLights.
- Never toggle `visible` on lights. Change their intensity instead, because a change in light count recompiles every shader.
- Never commit `.netlify/` contents except `results.md`.

## Testing notes
- The headless Chromium used for checks renders on the CPU (SwiftShader) at a few FPS. Game time is capped at 50 ms per frame, so timed holds and cinematics take several real seconds there. Poll the game state instead of using fixed waits.
- Editing a `src/` file while a dev-server test is running reloads the page.
