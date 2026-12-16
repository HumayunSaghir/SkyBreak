# Skybreak — portal submission kit

Requirements checked against the live Poki (developers.poki.com/guide) and CrazyGames (docs.crazygames.com/requirements) docs on 2026-12-16.

## ⚠ Decide first: Poki or CrazyGames

Poki's standard deal is **web-exclusive**: a game on Poki may not also be on other web portals (Steam and app stores are fine). Pick one route:

- **Route A, CrazyGames only:** quicker. Basic Launch takes 7–21 days, and its players are mostly on desktop.
- **Route B, Poki first:** bigger audience if the game passes the web-fit test. Don't upload it to CrazyGames while you wait for Poki's answer. If Poki says no, go to CrazyGames.
- To use both, ask Poki Developer Support about a non-exclusive deal **before** uploading anywhere.

## Upload files (built by `package.ps1`)

| File | Upload where and when |
|---|---|
| `Skybreak-Poki.zip` | Poki (Poki SDK v2) |
| `Skybreak-CrazyGames-Basic.zip` | CrazyGames, **Basic Launch**. Ads are switched off there, so this build hides every ad button, as CrazyGames requires. |
| `Skybreak-CrazyGames.zip` | CrazyGames, **after you are moved to Full Launch** (ads, revive, double coins). |

## Store assets (`launch/covers/`)

| File | Use |
|---|---|
| `crazygames-1920x1080.jpg` | CrazyGames landscape cover (16:9) |
| `crazygames-800x1200.jpg` | CrazyGames portrait cover (2:3) |
| `crazygames-800x800.jpg` | CrazyGames square cover (1:1) |
| `preview-landscape-1920x1080.mp4` | CrazyGames landscape preview video: 16 s, no sound, starts on the cover |
| `preview-portrait-1080x1620.mp4` | CrazyGames portrait preview video (2:3) |
| `poki-thumbnail-1024x1024.png` | Poki static thumbnail: square, full-bleed, no text (Poki's advice) |
| `screenshot-1-chase.png`, `screenshot-2-cockpit.png`, `screenshot-3-arctic.png` | Poki's 3 gameplay screenshots (also usable on CrazyGames) |
| `preview-landscape-1920x1080.mp4` | Can also serve as Poki's animated thumbnail (asked for at soft release) |

Re-render: `node dev/cover.cjs …` (images) and `node dev/video.cjs …` (videos). Usage is at the top of each script.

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
- P or Esc: pause
- X: throttle to idle
- M: mute
- H: hide HUD
- L: eject

**Controls (mobile):**
- Left stick: pitch and roll
- Throttle slider
- On-screen buttons: FIRE, WPN, LOCK, FLR, GEAR, BRK

**Category / tags:** Flight, Airplane, Simulator, Shooting, War, 3D, Jet, Military

**Orientation:** Landscape only. Works on desktop, tablet and mobile with touch controls; phones and tablets held upright show a "turn your device sideways" screen (and a flight pauses). On CrazyGames set the orientation to **Landscape** in the submission form. Poki recommends portrait support but does not require it; a flight sim is played in landscape.

---

## Portal rules and how the game meets them

| Rule (source) | Status |
|---|---|
| SDK: init, loading finished, gameplay start on play/resume/revive, stop on pause, crash, menu (both) | Done. Never two identical events in a row, and none during ads (checked by `dev/portal.cjs`). |
| gameplayStart only after the player's first action, not on load (Poki) | Done (on Launch) |
| No ad before the first flight; midgame ads only at natural breaks; no in-game ad timers (both) | Done. First Launch of a visit plays straight away; later Launch / Fly again ask the portal, which caps the frequency. |
| Mute audio during ads; on CrazyGames, mute when the ad **starts** | Done |
| Pause the game and block the UI during ads (CrazyGames) | Done (input blocked until the ad ends) |
| Reward only on a finished ad, never on an error or with an ad blocker (both) | Done |
| One ad = one reward, no chained ads (both) | Done. One ad unlocks a jet costing ≤ 800 coins for good, or gives a one-flight trial of a dearer jet. Coins are the non-ad way to unlock. |
| Reward buttons: 🎬 icon, not green, a standard button of the same or bigger size beside or above (Poki), same size and font (CrazyGames) | Done (Launch/coins above the ad button; "No thanks" beside "🎬 Revive"; Hangar / Fly again beside "🎬 Double coins") |
| No rewarded buttons without effect (CrazyGames Basic Launch, ad blockers) | Done. The Basic build hides them. The full build hides them after `adsDisabled` / `adblock`, or when `hasAdblock()` reports one. |
| Revive offered at most once per run, not on every death (CrazyGames) | Done |
| Respect the CrazyGames `muteAudio` setting over the game's own mute | Done |
| Progress saved with the CrazyGames Data module (Full Launch) | Done (synced on every save; the platform copy wins on load). **Tick "Progress Save" in the CrazyGames submission form.** |
| Touch controls by the CrazyGames device type, not touch detection | Done (`user.systemInfo.device.type`) |
| No in-game fullscreen button (CrazyGames) | Done (none) |
| Space, arrows, Page keys and the mouse wheel never scroll the portal page | Done (tested in an iframe) |
| No external links, logins, chat, other ad networks or external requests besides the SDK | Done |
| Works in incognito / blocked storage | Done (storage calls are wrapped) |
| Clean build, no debug tools | Done. Dev unlock-all only on file:// or localhost with `?dev`. |
| Phones and tablets: landscape-only with a rotate prompt; compact touch HUD that never sits under the stick, throttle or buttons; controls kept clear of iPhone notches; menus scroll by finger | Done (`dev/mobile.cjs`, `dev/swipe.cjs`) |
| 16:9 scaling; text readable at 640×360 up to 1920×1080 | Done. Checked at 640×360, 800×450, 907×510, 960×540 and 1280×720. |
| Physics the same at 60/144/165 Hz | Done (fixed sub-steps of ≤ 1/120 s) |
| Small first download; load under 10 s | About 0.8 MB gzipped first load. Jets load when selected. Builds are about 17.5 MB each. |
| Total size ≤ 250 MB, ≤ 1500 files, initial ≤ 50 MB (CrazyGames; ≤ 20 MB for the mobile homepage) | Done |
| English, PEGI 12 friendly (no gore) | Done |
| Pause with P or Esc. CrazyGames advises against Esc only (it also leaves fullscreen); P works there. | Done |
| Credits for every 3D model (CC Attribution 4.0) | In-game Credits screen |

---

## Things only you can do on the portal websites

### Poki (if route B)
1. Sign up at developers.poki.com and create the game.
2. Upload `Skybreak-Poki.zip`. Open **Poki Inspector**, tick every QA module, check the Event Log and resolve anything in the Warnings tab. Test Desktop, Mobile (QR code) and the Scaling tests.
3. Record the 10 playtest recordings that unlock the player-fit test. Add `poki-thumbnail-1024x1024.png` and the 3 screenshots.
4. Pass the player-fit test: average playtime over 3 minutes, and at least 25% of plays over 3 minutes. Then the web-fit test (CTR, time on page, conversion), then final review.

### CrazyGames (route A, or after a Poki "no")
1. Sign up at developer.crazygames.com, then add the game (HTML5, upload).
2. Upload `Skybreak-CrazyGames-Basic.zip`. In the preview/QA tool, check that the game loads and that the "gameplay start" event fires.
3. Add the 3 covers and the 2 preview videos. Tick **Progress Save**. Set the orientation to landscape. Paste the description, controls and tags.
4. Basic Launch lasts at least 7 days and 500 plays (maximum 21 days). Targets: playtime 10+ min, day-1 retention 10–15%, 80%+ of visits playing at least 1 min, and good cover CTR.
5. When moved to Full Launch, upload `Skybreak-CrazyGames.zip` (ads on).
