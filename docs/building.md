# Build, test, and render

[Project](../README.md) · [简体中文](../README.zh-CN.md) · [Architecture](architecture.md)

## First build

The complete model is generated locally. A fresh checkout has no Blender scenes, meshes, bundled game, or media renders. Work from the repository root.

| Tool | Version used for the clean build | Purpose |
| --- | --- | --- |
| Blender | 4.5.9 LTS | Build the mesh, rig, and animation, then export glTF |
| Node.js and pnpm | 24.22.1 and 11.14.0 | Install the locked dependencies and bundle the game |
| Python and uv | 3.13.5 and 0.8.0 | Pack the two mesh levels and run the audio tools |
| FFmpeg and ffprobe | 7.1.1 | Optional film export and verification |

Install Blender with its glTF exporter. Put `blender`, `node`, `pnpm` and `uv` on PATH. Run the builder with the pinned Python packages.

```sh
uv run --python 3.13 --with-requirements src/requirements.txt build.py
```

You can also give the builder the Blender executable explicitly. For example, in PowerShell on Windows, adjust the installation directory as needed.

```powershell
uv run --python 3.13 --with-requirements src/requirements.txt build.py --blender "$env:ProgramFiles\Blender Foundation\Blender 4.5\blender.exe"
```

If you already manage a Python environment, install `src/requirements.txt` in it and run `python build.py`. The builder launches the geometry scripts inside Blender's bundled Python. It uses the calling Python for the packing step. It writes generated files in `build/`, `model/` and the project root. Rebuilding replaces these outputs, so save hand edits elsewhere.

| Generated file | What it contains |
| --- | --- |
| `build/airframe.blend` | Procedurally constructed airframe and controls |
| `model/ATREIDES.blend` | Unkeyed rig with custom properties |
| `model/Motion.blend` | Loop used for interchange and pose extraction |
| `model/Atreides.glb` | Detailed mesh and reference animation for the rig tests |
| `build/fly/raw.glb` | Lower-detail mesh |
| `build/fly/lite.glb.gz`, `build/fly/detail.glb.gz` | Browser geometry and joint data |
| `Ornithopter.html` | Offline game with its code, styles, assets, and Three.js license embedded |

Open `Ornithopter.html` in a browser that supports WebGL 2, ES2022, and gzip decompression via `DecompressionStream`. No local server is needed for the game. If a mesh is missing after a failed build, resolve the first Blender or Python error and rerun the builder.

## Iterate on the game

After the first build, a change to JavaScript, HTML or CSS only needs a new bundle.

```sh
pnpm --dir src/viewer run flight
```

The optional `pnpm --dir src/viewer run build` also creates `Viewer.html`, a standalone viewer for the slower mechanical loop.

## Run the checks

Run these after the model build. The wing and landing gear tests load the actual generated GLB.

```sh
pnpm --dir src/viewer test
uv run --python 3.13 --with-requirements src/requirements.txt src/test_show_mix.py
```

For the Blender rig, run the following with Blender on PATH. The checks sample control limits, mechanical clearance, and the endpoints of the loop.

```sh
blender -b --factory-startup --python-exit-code 1 model/ATREIDES.blend -P src/test_controls.py
blender -b --factory-startup --python-exit-code 1 model/ATREIDES.blend -P src/inspect_rig.py
blender -b --factory-startup --python-exit-code 1 model/Motion.blend -P src/test_loop.py
```

For an in-browser check, open the game and select **Esc → 飞行演示 → 俯冲特技**. Scrub to 41 seconds and choose **接管驾驶**. The cockpit view should persist as the wings reopen and the aircraft levels off. **U** toggles the external overlay. The instrument panel stays on the aircraft.

## Render the film

The film tools use separate browser code and FFmpeg. They are optional. Use a browser with WebGL 2 and floating-point render targets. Choose a new output path each time. The video renderer defaults to NVIDIA H.264 encoding. For CPU encoding, set `SHOW_ENCODER` to `libx264` before launching it.

Try a one-second rehearsal first. Open the loopback URL printed by the terminal in a local browser and keep the tab open until the encoder exits. This step serves the renderer on your own computer and transfers the rendered frames to a local process.

```sh
node src/viewer/render-show.mjs build/rehearsal.mp4 1280 4 2808 2868 60
```

The arguments after the filename are width, samples per frame, first frame, exclusive end frame, and frames per second. The rehearsal covers 46.8–47.8 seconds at the ground camera.

For the full 65-second film, run the next command and open its new loopback URL. The export uses 3,900 frames, each with 24 scene samples.

```sh
node src/viewer/render-show.mjs build/picture.mp4 3840 24 0 3900 60
```

Once FFmpeg has closed the video, synthesize the score and the final stereo mix. The last two commands mux without recompressing the video and check both streams against the shot list.

```sh
uv run --python 3.13 --with-requirements src/requirements.txt src/show_music.py build/soundtrack.wav
uv run --python 3.13 --with-requirements src/requirements.txt src/show_mix.py build/soundtrack.wav build/mix.wav
ffmpeg -n -i build/picture.mp4 -i build/mix.wav -map 0:v:0 -map 1:a:0 -c:v copy -c:a aac -b:a 320k -ar 48000 -movflags +faststart build/Ornithopter.mp4
uv run --python 3.13 --with-requirements src/requirements.txt src/check_show.py build/Ornithopter.mp4
```

The checker expects a complete 4K or 1080p film at 60 fps. It decodes both streams, checks timestamps and colour metadata, and compares the largest frame differences to the planned cuts. Inspect the result visually for occlusion, flicker, and stray overlays.
