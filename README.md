# Skybreak — browser combat flight simulator

![Skybreak](docs/images/hero.jpg)

**Skybreak** is a 3D fighter-jet simulator that runs entirely in the browser. You choose from 20 real aircraft, take off from the runway and fly free, fight AI pilots, land on an ILS approach or learn the basics in flight school. There's nothing to install and no build step.

| Chase view | Cockpit view |
|---|---|
| ![Chase camera over the Alpine map](docs/images/chase.jpg) | ![Cockpit view at sunset](docs/images/cockpit.jpg) |

## Features

**20 real jets**
- F-22A, F-35A, F-16C, F-15E, F/A-18E, F-14, J-10C, J-20, J-35, JF-17, Rafale C, Typhoon, Gripen E, Su-57, Su-35S, Su-30MKI, MiG-29, Mirage 2000C, F-4E and MiG-21bis.
- Each jet is built from public performance data: thrust, mass, wing area, top speed, G limits, roll rate and fuel.

**4 modes**
- **Free flight**
- **Combat:** waves of AI fighters; scramble from the runway and land to rearm.
- **Landing:** a 10 km ILS final approach.
- **Flight school:** step-by-step lessons from take-off to your first missile kill.

**4 maps**
- Alpine, Canyon, Islands and Arctic.
- Each with dawn, day, sunset or night, clear, scattered or overcast skies, and wind with gusts.

**Flight model**
- Six degrees of freedom and a standard atmosphere.
- Engine spool and afterburner; stall and post-stall; transonic drag.
- Fly-by-wire G and angle-of-attack limits, and thrust vectoring.
- Ground effect, brakes and nosewheel steering, touchdown grading.
- An optional **Realistic** setting with G-LOC and over-G damage.

**Combat**
- Guns with a lead pipper.
- Heat-seeking and radar missiles with proportional navigation.
- Flares and missile warnings.
- A damage model, with AI pilots flying the same physics as you.

**Cockpit and HUD**
- Collimated HUD with pitch ladder, flight-path marker and tapes.
- 3D cockpit with live MFDs.
- Chase, cockpit, orbit and flyby cameras.

**Sound**
- Synthesised engine sound with spool whine, core and afterburner roar.
- Real Doppler and sound delay in outside views, and a sonic boom when a jet passes supersonic.
- Muffled sound inside the cockpit.

**Hangar and progression**
- Jets on a turntable, with spec readouts.
- XP ranks and coins that unlock new aircraft.

**Runs everywhere**
- Keyboard, gamepad and touch controls; phones and tablets have an on-screen stick and throttle.
- Low, Medium, High and Ultra graphics with automatic resolution scaling.

![Hangar](docs/images/hangar.jpg)

![Rafale over the Arctic map](docs/images/arctic.jpg)

## Play locally

1. Download or clone this repository.
2. Open `build/index.html` in a recent browser with WebGL 2: Chrome, Edge, Firefox or Safari.

It works straight from the file; no server or install needed.

## Controls (keyboard)

| Key | Action |
|---|---|
| W / S or ↑ / ↓ | Pitch down / up |
| A / D or ← / → | Roll |
| Q / E | Rudder (yaw) |
| Shift / Z | Throttle up / down (X = idle) |
| Space | Fire |
| R | Change weapon |
| T or Tab | Lock target |
| F | Flares |
| G | Landing gear |
| B | Wheel brakes |
| C / V | Change camera |
| H | Toggle HUD |
| M | Mute |
| P or Esc | Pause |

Gamepads are supported. On touch screens the controls appear on screen.

## Under the hood

- **Plain JavaScript and [Three.js](https://threejs.org/) r160**, with no framework and no build step.
- **Terrain:** a GPU height function with continuous level of detail, and a two-pass volumetric cloud deck.
- **Sound:** generated in real time with the Web Audio API.
- **Scripts:** classic scripts in `build/js/`, loaded in this order: util → aircraft → models → world → base → flight → input → audio → effects → weapons → ai → hud → cockpit → portal → game → ui.
- **Tests:** automated with Playwright scripts in `dev/` that check flight, menus, touch layouts, performance and long sessions (needs `npm install` and Chrome).

## Credits

- **Aircraft 3D models:** from Sketchfab under the **CC BY 4.0** licence. Every author is credited on the in-game **Credits** screen. If a model can't load, the game uses its own procedural model.
- **Three.js:** MIT licence.

## Author

Made by **Humayun Saghir**.
