# How the ornithopter works

[Project](../README.md) · [Build and export](building.md)

## From geometry to a single offline page

[create.py](../src/create.py) assembles a Blender scene from sections of the hull, cockpit, foils, and landing gear. [master.py](../src/master.py) saves an adjustable rig and a separate motion loop. Each pass in [build.py](../build.py) uses a new Blender process so exporting one mesh cannot alter the inputs to the other.

[flight_asset.py](../src/flight_asset.py) reads the animation endpoints and material data, packs two levels of detail, and checks their node names. [bundle.mjs](../src/viewer/bundle.mjs) embeds those meshes, JavaScript, CSS, and camera thumbnails into one document. The browser decompresses both meshes locally. It can draw the lighter one while the detailed geometry loads.

## From a key press to a wing stroke

1. [Input](../src/viewer/input.js) and [bindings](../src/viewer/bindings.js) translate devices into named commands and axes. The HUD and keyboard can issue the same command.
2. [GameSession](../src/viewer/session.js) owns the free flight, trial, lab, and demo states. It returns a snapshot for the current frame. Reading a snapshot never advances the aircraft.
3. [Flight](../src/viewer/flight.js) integrates motion in 1/120-second steps. During a dive it predicts the distance needed to cancel the current descent and samples terrain ahead of the wings. Releasing the lever or taking over a filmed dive initiates recovery.
4. [The scene](../src/viewer/world.js) applies the snapshot to the aircraft. [Wings](../src/viewer/wings.js) combines sweep, flap, feathering and tip lag. At high frequencies the GPU samples the swept surfaces. Pause and slow motion reveal the instantaneous blades.
5. [Projection](../src/viewer/projection.js) projects anchors through the final camera. [The HUD](../src/viewer/hud.js) uses HTML and SVG for controls and readings. The [cockpit](../src/viewer/cockpit.js) draws its instruments on a surface inside the 3D model, so hiding the HUD leaves the instruments visible.

[app.js](../src/viewer/app.js) coordinates the frame. The flight controller never queries a DOM node or browser storage. [Session tests](../src/viewer/session.test.js) exercise the same flight and race logic without a renderer.

## One flight, nineteen shots

[demo.js](../src/viewer/demo.js) evaluates the trajectory and integrates the wing frequency as a function of absolute time. This lets a time scrub, a live shot and a film sample arrive at the same pose. The camera paths in [views.js](../src/viewer/views.js) can change independently of this motion.

| Time | Shot |
| --- | --- |
| 00:00–00:18 | Inspect the hinges, close the canopy, deploy the wings and lift off. |
| 00:18–00:32 | Cross the harvesting site, enter the cockpit and climb. |
| 00:32–00:42.5 | Bank at altitude, fold the wings and dive. The cockpit shot starts at 00:40.5. |
| 00:42.5–00:54 | Pull out, pass the fixed ground camera and skim the dunes. |
| 00:54–01:05 | Approach the original pad, hover and touch down. |

The [terrain field](../src/viewer/terrain-field.js) supplies the ground heights used by the flight controller and the scene. [Terrain](../src/viewer/terrain.js) adds distance-dependent rock detail. [Harvest](../src/viewer/harvest.js) animates the spice harvester, sand ridge and carrier in demo mode. These scenic elements do not participate in race collision checks.

## Film and sound

[The film renderer](../src/viewer/cinema.js) uses the same world and camera paths. It accumulates scene samples in a linear half-float buffer, keeps each exposure within a shot, and maps the result to SDR. Its entry point never mounts the web HUD. A loopback server in [render-show.mjs](../src/viewer/render-show.mjs) passes each numbered frame to FFmpeg in order.

[show_music.py](../src/show_music.py) synthesizes the score *Salt Meridian*. [show_mix.py](../src/show_mix.py) samples the motion at 320 Hz, unwraps the wing phase and calculates the arrival time of sound at the ground camera. Crossfading the two received waveforms avoids a pitch sweep when the camera cuts. The browser has a separate [real-time sound engine](../src/viewer/sound.js) for interactive flight.
