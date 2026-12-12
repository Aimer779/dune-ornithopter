# Dune Ornithopter

[简体中文](README.zh-CN.md) · [Build guide](docs/building.md) · [Architecture](docs/architecture.md) · [Film and sound](docs/building.md#render-the-film)

Fly an eight-wing ornithopter over dunes and through a canyon. Start on the pad, race through twelve gates, or take the controls in the middle of a filmed dive.

![The ornithopter banking low over sand as a ridge breaks the surface behind it](docs/images/flight.jpg)

**One offline HTML file** · **120 Hz flight simulation** · **19 camera shots** · **Original synthesized score**

## Build and fly

This repository contains the source, three stills, and the camera-picker thumbnails. Blender builds the aircraft locally. The game, meshes, and film are generated on your machine.

Install **Blender 4.5 LTS**, **Node.js 24**, **pnpm 11**, and **uv**. With `blender` on your PATH, run the following in a terminal.

```sh
git clone https://github.com/Aimer779/dune-ornithopter.git
cd dune-ornithopter
uv run --python 3.13 --with-requirements src/requirements.txt build.py
```

Open **`Ornithopter.html`** from the repository root in a desktop browser with WebGL 2. The first build may fetch packages. The finished file runs offline and can be copied by itself. If the Blender executable is elsewhere, pass [its path to the builder](docs/building.md#first-build).

The cockpit and menus are in Simplified Chinese. Press **Esc** for the flight menu, select **飞行演示** (flight demo), then **俯冲特技** (dive sequence). At 32 seconds the aircraft banks high over the valley. The wings fold, the camera moves into the cockpit, and the first recovery stroke opens the wings above the sand. Select **接管驾驶** (take control) at any point to fly from that pose.

| Folding into the dive | Pilot's view |
| --- | --- |
| ![Eight wings folded back in a steep descent](docs/images/dive.jpg) | ![Hands on the controls and the valley through the canopy](docs/images/cockpit.jpg) |

## First flight

Hold **Space** to climb to about 150 m. Release it, press **K** to cruise, then hold **R** once you have forward speed and clearance. Release **R** to pull up. The flight controller also starts recovery if the ground closes in.

| Default keys | Action |
| --- | --- |
| Space · Z | Take off or climb · descend |
| W · S | Accelerate · brake or reverse |
| A · D / Q · E | Strafe / turn |
| K · X · N | Cruise · hover · return home |
| R | Hold to dive, release to recover |
| C · 1–5 | Cycle views · select a camera |
| V · U | Toggle sound · hide the interface |
| P · Esc · ? | Pause · menu · controls |

## Inside the project

- [Procedural model](src/create.py) builds the hull, wing joints, cockpit, and landing gear. [Mesh packing](src/flight_asset.py) creates two levels of detail for the browser.
- [Flight](src/viewer/flight.js) integrates motion at 120 Hz. [Wings](src/viewer/wings.js) uses GPU exposure sampling to show a rapid beat while keeping the hinge motion legible.
- [The desert](src/viewer/terrain.js) shares its terrain field with the simulation. [The demonstration](src/viewer/demo.js) adds a harvesting site, a moving sand ridge, and a distant carrier.
- [The film renderer](src/viewer/cinema.js) samples the same scene 24 times per output frame for a 65-second, 4K 60 fps film. [The score](src/show_music.py) and [the effects](src/show_mix.py) are synthesized with NumPy and SciPy.

This is an unofficial *Dune* fan project. The flight model is tuned for interactive play and visual storytelling. See [third-party notices](THIRD_PARTY.md) for dependency credits.
