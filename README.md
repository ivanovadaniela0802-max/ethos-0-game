# ETHOS 0

A winter survival game for the browser, set around Stochna Gara in Sofia (Blvd. Slivnitsa, the Vladayska canal, Banishora, Hadzhi Dimitar rail yard). This is a rebuild of a single-file prototype as a Vite + Three.js app.

## Tech
- Vite 7, Three.js r187 (ES modules, plain JS)
- Real 1K PBR textures from Poly Haven (CC0) in `public/textures/`
- Procedural Web Audio and procedural geometry. No external models are used.
- Deployed on Netlify (`netlify.toml`: `npm run build` → `dist`)

## Controls
- **Desktop:** WASD to walk (Shift sprints), mouse drag to look, E or Space to act (hold for assembling and searching), V to switch between 1st and 3rd person, F for the flashlight, Q or 1 to drink a thermos.
- **Phone:** left joystick, swipe on the right side to look, the large action button, and the 👁 / 🔦 / 🧴 buttons.

Add `?debug` to the URL for an FPS and draw-call overlay.

## Run locally
```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # production build in dist/
```
