# Skybreak — CrazyGames submission kit

**Decision: CrazyGames first.** Do not upload to Poki or any other web portal while the game is on CrazyGames (see "Poki later" at the end).

Kit updated 2026-12-17 for the current game: Rafale as the starter jet, the PLAY button, the new flight school, the cloud layer, the new flyby sound and the new graphics. The portal rules below were checked against docs.crazygames.com/requirements on 2026-12-16.

---

## 1. Files to upload (built by `package.ps1`, in the repo root)

| File | When |
|---|---|
| `Skybreak-CrazyGames-Basic.zip` | **Now**, for Basic Launch. Ads are off on CrazyGames during Basic Launch, so this build hides every ad button, as CrazyGames requires. |
| `Skybreak-CrazyGames.zip` | **Later**, only when CrazyGames moves the game to Full Launch. It has ads, revive and double coins. |

Each zip is about 17.5 MB, with 51 files. The first load is about 0.8 MB, and jets load when they are chosen. Both are well inside CrazyGames' limits (250 MB, 1500 files, 50 MB initial, 20 MB on the mobile homepage).

## 2. Images and videos (`launch/covers/`)

All were re-rendered on 2026-12-17 with the current graphics: a Su-57 over the Islands in daylight.

| File | CrazyGames field |
|---|---|
| `crazygames-1920x1080.jpg` | Landscape cover (16:9) |
| `crazygames-800x1200.jpg` | Portrait cover (2:3) |
| `crazygames-800x800.jpg` | Square cover (1:1) |
| `preview-landscape-1920x1080.mp4` | Landscape preview video (16 s, no sound, starts on the cover) |
| `preview-portrait-1080x1620.mp4` | Portrait preview video (2:3) |
| `screenshot-1-chase.png`, `screenshot-2-cockpit.png`, `screenshot-3-arctic.png` | Extra screenshots, if the form asks for them |
| `poki-thumbnail-1024x1024.png` | Not needed for CrazyGames; kept for a later Poki version |

To re-render, use `node dev/cover.cjs su57 2 1 <W>x<H> -2.4 -0.08 <zoom> -25 <out> 1 <left|top>` and `node dev/video.cjs <W>x<H> <cover.jpg> <out> su57 2 1`.

---

## 3. Store page text (copy and paste)

**Title:** Skybreak

**Short description:**
Fly 20 real fighter jets over mountains, canyons, islands and the Arctic, and fight wave after wave of enemy jets.

**Description:**
Take the controls of 20 real fighter jets, from the Rafale, F-16 and MiG-29 to the F-22, Su-57 and J-20. Each one has its own speed, turn rate, thrust and weapons.

- **Flight school:** new to jets? Learn step by step: take-off, turning, throttle and afterburner, the gun, missiles, switching weapons and flares. Then lock on to a practice target and shoot it down. When you finish, you carry on in free flight, ready for combat.
- **Combat:** scramble from the runway and survive endless stages. Stage 1 is one enemy jet, stage 2 is two, and so on. Lock on, fire guided missiles, use your gun, and drop flares when a missile is coming.
- **Landing:** start on a 10 km final approach. Follow the ILS and the runway lights and touch down as softly as you can.
- **Free flight:** take off and explore four big maps at dawn, day, sunset or night, in clear, scattered or overcast weather. Climb through the clouds and fly above them.

Start with the Rafale. Earn coins for kills, stages, landings and flight time, and unlock new jets in the hangar. Choose assisted handling for easy arcade flying, or realistic handling for a true flight-sim feel. Works on PC, tablet and phone.

**Controls (keyboard):**
- W / S or ↑ / ↓: pitch
- A / D or ← / →: roll
- Q / E: rudder
- Shift / Z: throttle up / down; hold Shift at 100% for afterburner
- X: throttle to idle
- Space: fire
- R: change weapon
- T or Tab: lock / switch target
- F: flares
- G: landing gear
- B: brakes and airbrake
- C or V: change camera
- P: pause
- M: mute
- H: hide the HUD
- L: eject

**Controls (touch):**
- Left stick: pitch and roll
- THR slider: throttle (top = afterburner)
- FIRE: gun or missile
- WPN: change weapon
- TGT ▸: switch target (enemies in view lock automatically)
- FLR: flares and chaff
- GEAR / BRK: landing gear / brakes and airbrake
- ◁R  R▷: rudder
- Drag on the right side of the screen: look around

**Category:** Simulation (or Flying, if offered)
**Tags:** Flight, Airplane, Jet, Simulator, Shooting, War, Military, 3D

**Orientation:** Landscape. If a phone or tablet is held upright, the game shows a "turn your device sideways" screen and pauses the flight.

---

## 4. Step by step on developer.crazygames.com

1. **Sign up** at developer.crazygames.com. Fill in your profile and **payment details**. PayPal doesn't receive payments in Pakistan, so check which payout options CrazyGames offers (for example Payoneer or a bank transfer) and set one up now.
2. **Add the game:** HTML5, upload `Skybreak-CrazyGames-Basic.zip`.
3. **Preview / QA tool:** open the game there and check that:
   - it loads, the menu appears and **PLAY** starts a flight;
   - the SDK shows "gameplay start" when you press PLAY and "gameplay stop" when you pause or return to the menu;
   - it also works in the **mobile preview** (touch controls appear and the rotate screen shows in portrait).
4. **Fill in the form:**
   - Paste the title, descriptions, controls and tags from section 3.
   - Upload the 3 covers and the 2 videos from section 2.
   - Tick **Progress Save**: the game saves through the CrazyGames Data module.
   - Orientation: **Landscape**. Platforms: **Desktop and Mobile**.
   - Credits: say the 3D jet models are CC Attribution 4.0 and credited in the game's Credits screen.
5. **Submit.** Review usually takes a few days.
6. **Basic Launch** runs for at least 7 days and 500 plays, at most 21 days. CrazyGames watches:
   - average playtime (aim for 10+ minutes),
   - day-1 retention (10–15%),
   - share of visits that play at least 1 minute (80%+),
   - cover click rate.
7. **Full Launch:** if CrazyGames moves the game up, replace the build with `Skybreak-CrazyGames.zip` to turn ads on. Nothing else changes.

**Send me the Basic Launch numbers after 1–2 weeks** and I'll improve whatever is weakest.

---

## 5. CrazyGames rules and how the game meets them

| Rule | Status |
|---|---|
| SDK: init, loading start/finished, gameplay start on play, resume and revive, stop on pause, crash and menu | Done. No event fires twice in a row, and none during ads (`dev/portal.cjs`). |
| No ad before the first flight; mid-game ads only at natural breaks | Done. The first PLAY of a visit starts straight away. |
| Mute audio when an ad starts; pause the game and block input during ads | Done |
| Rewarded: reward only on a finished ad; one ad = one reward | Done. One ad unlocks a jet costing ≤ 800 coins for good, or gives one trial flight in a more expensive jet. |
| No rewarded buttons without effect (Basic Launch, ad blockers, `adsDisabled`) | Done. The Basic build hides them, and the full build hides them after `adsDisabled` or when an ad blocker is found. |
| Revive offered at most once per run | Done |
| Respect the CrazyGames `muteAudio` setting | Done |
| Progress saved with the Data module | Done |
| Touch controls chosen by the CrazyGames device type | Done |
| No in-game fullscreen button; Esc not required (P pauses) | Done. On phones, the first touch goes fullscreen. |
| Keys and the mouse wheel never scroll the portal page | Done (tested in an iframe) |
| No external links, logins, chat, other ad networks or outside requests | Done |
| Works in incognito / with blocked storage | Done |
| Clean build, no debug tools | Done |
| Readable from 640×360 to 1920×1080; same physics at 60/144/165 Hz | Done |
| Smooth on mid-range phones and Intel laptop graphics | Done. Tested on a Pixel 3 XL, an M1 MacBook and Intel UHD; the resolution adjusts automatically. |
| English, PEGI 12 friendly (no gore) | Done |
| Credits for every 3D model (CC BY 4.0) | Done (in-game Credits screen) |

**Possible question from CrazyGames:** the jets use real names (F-16, Rafale, Su-57…). If CrazyGames asks about this, renaming the jets is a quick change.

---

## Poki later

Poki usually wants **web exclusivity**, so the same game can't be on both. The plan is: if Skybreak does well on CrazyGames, build a rebranded, improved version (new name, new jets and features) and submit that to Poki. `Skybreak-Poki.zip` and `poki-thumbnail-1024x1024.png` are kept for that.
