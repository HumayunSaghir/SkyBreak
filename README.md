# Skybreak — combat flight simulator (browser)

Open `build/index.html` in a WebGL browser (works from file://, no build step), or extract `Skybreak.zip`.

## What's in the game
- **20 real aircraft** with public-data performance (thrust, mass, wing area, Mach, G limits, roll rate, AoA, fuel, armament):
  F-22A, F-35A, F-16C, F-15E, F/A-18E, F-14, J-10C, J-20, J-35, JF-17, Rafale C, Typhoon, Gripen E, Su-57, Su-35S, Su-30MKI, MiG-29, Mirage 2000C, F-4E, MiG-21bis.
  Real 3D models from Sketchfab (CC Attribution, credited in-game), lazy-loaded per jet from `build/models/<id>.js`; procedural models (`js/aircraft.js`, `js/models.js`) are the fallback and the cockpit-view airframe.
- **Modes**: Free flight, Combat (waves of AI fighters, scramble from the runway, land to rearm), Landing (10 km ILS final), Flight school (10-step lesson).
- **4 maps** (Alpine, Canyon, Islands, Arctic) × time of day × weather with wind/gusts.
- **Flight model** (`js/flight.js`): 6-DOF forces, ISA atmosphere, engine spool/afterburner with thrust lapse, lift curve with stall/post-stall, flaps, ground effect, transonic wave drag (CD0 calibrated to published top speed), fly-by-wire G/AoA limiter, thrust vectoring, G-LOC and over-G (Realistic), ground roll with brakes/nosewheel steering, rotation, tail strikes, touchdown grading, belly landings, runway excursions, FBW G-onset limiting, atmospheric turbulence, adverse yaw on non-FBW types, staged afterburner light-off.
- **Combat**: guns with lead pipper, IR and radar missiles with proportional navigation, flares/chaff, missile warning, damage model, AI flying the same physics.
- **Audio**: synthesized engine (spool whine, core, afterburner roar, wind). External views are physically spatialised: sound propagation delay (distance/343 m/s) produces real Doppler, HRTF panning, jet-noise directivity (roar aft, whine forward), air absorption with distance, silence ahead of a supersonic jet and a sonic boom as it passes. Cockpit view is muffled through the canopy. Gear, touchdown, gun, missiles, warnings (Web Audio).
- **HUD**: collimated cockpit HUD sized to a 32x27 degree field (conformal ladder, FPM, tapes, bank scale), clean external HUD with instrument panel; 3D cockpit with textured instrument panel, live MFDs, side-stick or centre stick; chase/cockpit/orbit/flyby cameras.
- **Visuals**: terrain with per-pixel normals, fBm detail, farmland patchwork, forest stands (trees placed by the same mask), ragged snow lines, rock strata, beaches, valley haze; lit cumulus clusters; layered afterburner plume with shock diamonds; procedural aircraft with smooth lofts, bubble canopies, intake lips, petal nozzles, oleo gear, PMREM reflections and engraved panel lines.
- **Hangar menu**: selected jet on a rotating turntable, framed automatically in the free stage area at any window size or zoom; spec readouts, fleet strip ordered by unlock progression (silhouettes drawn from each jet's planform data), mission setup panel with a pinned Launch button. Graphite/amber design system in `style.css`; responsive for short laptop screens, phone landscape and portrait.
- Keyboard, gamepad and touch controls; graphics presets Low/Medium/High/Ultra; XP progression and unlocks.

## Code layout (`build/js`, classic scripts loaded in order)
util → aircraft → models → world → base → flight → input → audio → effects → weapons → ai → hud → cockpit → portal → game → ui

## Portals
`package.ps1` builds `Skybreak.zip`, `Skybreak-Poki.zip` (Poki SDK v2) and `Skybreak-CrazyGames.zip` (CrazyGames SDK v3).
`js/portal.js` handles init, loading events, gameplayStart/Stop, midgame ads between flights (≥2 min apart) and rewarded ads (fly a locked jet once). Standalone builds make no ad requests.

## Dev / QA (requires `npm i` for Playwright + local Chrome)
- `node dev/play.cjs <mode> <jet> <map> <seconds> <takeoff|land|combat> [chase|cockpit]` — scripted flight, telemetry, screenshots.
- `node dev/ui.cjs` — menu/pause/settings flow and mobile layout screenshots.
- `node dev/layout.cjs [WxH,...]` (env `AC=<id>`) — menu screenshots at several viewports with panel/stage geometry.
- `node dev/perf.cjs [ids]` — top-speed check against published Mach.
- `node dev/sheets.cjs top,side [ids]` — aircraft model contact sheets.

The previous Codex build is archived in `_backup/`.
