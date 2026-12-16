# Skybreak — portal submission kit

Upload files (built by `package.ps1`):
- **Poki:** `Skybreak-Poki.zip` (Poki SDK v2 injected)
- **CrazyGames:** `Skybreak-CrazyGames.zip` (CrazyGames SDK v3 injected)

Cover images are in `launch/covers/`: `crazygames-1920x1080.jpg`, `crazygames-800x1200.jpg`, `crazygames-800x470.jpg` (CrazyGames landscape, portrait and small) and `poki-628x628.jpg` (Poki square; Poki usually makes its own thumbnails too). Re-render with `node dev/cover.cjs`.

---

## Store page text

**Title:** Skybreak

**Short description (1 line):**
Fly 20 real fighter jets over mountains, canyons, islands and the Arctic, and fight wave after wave of enemy jets.

**Description:**
Take the controls of 20 real fighter jets, from the F-16 and MiG-21 to the F-22, Su-57 and J-20. Each one has its own speed, turn rate, thrust and weapons.

- **Combat:** scramble from the runway and survive endless stages. Stage 1 is one enemy jet, stage 2 is two, and so on. Lock on, fire guided missiles, use your gun, and drop flares when a missile is coming.
- **Landing:** start on a 10 km final approach. Follow the ILS and runway lights and touch down as softly as you can.
- **Free flight:** take off and explore four big theatres at dawn, day, sunset or night, in clear, cloudy or overcast weather.
- **Flight school:** learn take-off, turns, afterburner and landing step by step.

Earn coins for kills, stages, landings and flight time, and unlock new jets in the hangar. Choose assisted handling for easy arcade flying, or realistic handling for a true flight-sim feel.

**Controls (desktop):**
- W / S or ↑ / ↓: pitch
- A / D or ← / →: roll
- Q / E: rudder
- Shift / Z: throttle up / down; hold Shift at 100% for afterburner
- Space: fire
- R: change weapon
- T: lock target
- F: flares
- G: landing gear
- B: brakes
- C: change camera
- Esc / P: pause
- X: throttle to idle
- M: mute
- H: hide HUD
- L: eject

**Controls (mobile):**
- Left stick: pitch and roll
- Throttle slider
- On-screen buttons: FIRE, WPN, LOCK, FLR, GEAR, BRK

**Category / tags:** Flight, Airplane, Simulator, Shooting, War, 3D, Jet, Military

**Orientation:** Landscape. Works on desktop and mobile, with touch controls.

---

## What the game already does for the portal checks

| Requirement | Status |
|---|---|
| SDK init, loading finished, gameplay start/stop on play, pause, crash, menu and tab switch | Done; tested with mocked Poki and CrazyGames SDKs (`dev/portal.cjs`) |
| Midgame ads only at natural breaks (Launch, Fly again); frequency left to the portal | Done |
| Rewarded ads only when the player taps (unlock jet, revive, double coins), reward only on success, clear message if no ad | Done |
| Game audio suspended during every ad, CrazyGames mute setting respected | Done |
| Space, arrows, Page keys and mouse wheel never scroll the portal page | Done (tested in an iframe) |
| No external links, pop-ups (`alert`/`confirm`), log-ins, other ad networks or external requests besides the SDK | Done |
| Developer unlock-all disabled on portal domains | Done |
| Small first download | ~0.8 MB gzipped (2 MB raw); other jets load only when selected |
| Total size / file count | 17.5 MB zip, under 60 files |
| Pauses when the tab is hidden; recovers from a lost WebGL context | Done |
| Weak devices | Automatic render-resolution scaling; the next flight drops one quality step if needed |
| Small iframes (640×360 and up) and phone portrait/landscape | Layout checked |
| Console clean (no errors or warnings from game code) | Done |
| Progress saved locally; works when storage is blocked (no crash) | Done |
| Credits for every 3D model (CC Attribution 4.0) | In-game Credits screen |

---

## Things only you can do on the portal websites

1. **Poki:** sign up at developers.poki.com and create the game. Upload `Skybreak-Poki.zip` and run their "Poki Inspector" check, then submit for the web-fit test.
2. **CrazyGames:** sign up at developer.crazygames.com and add a new game (HTML5, upload). Upload `Skybreak-CrazyGames.zip`, use their preview/QA tool to check SDK events, then submit for Basic Launch.
3. Upload the covers from `launch/covers/`, plus the description, controls and tags above.
4. Optional, but it helps conversion: a 15–20 s gameplay video (combat missile hit, flyby, landing).
