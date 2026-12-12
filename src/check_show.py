"""Read-only checks for the movie exported from the flight demonstration."""

import json
import subprocess
import sys
from fractions import Fraction
from pathlib import Path

import numpy as np


def check(path):
    demo = subprocess.check_output(
        [
            "node",
            "--input-type=module",
            "-e",
            "import {shots,showDuration} from './demo.js';console.log(JSON.stringify([shots,showDuration]))",
        ],
        cwd=Path(__file__).parent / "viewer",
        encoding="utf-8",
    )
    shots, seconds = json.loads(demo)
    fps = 60
    count = seconds * fps
    info = json.loads(
        subprocess.check_output(
            [
                "ffprobe",
                "-v",
                "error",
                "-show_streams",
                "-show_packets",
                "-show_entries",
                "stream=index,codec_type,codec_name,width,height,pix_fmt,avg_frame_rate,duration,time_base,channels,sample_rate,color_range,color_space,color_primaries,color_transfer:packet=stream_index,pts",
                "-of",
                "json",
                str(path),
            ]
        )
    )
    video, audio = info["streams"]
    assert video["codec_name"] == "h264" and audio["codec_name"] == "aac"
    assert (video["width"], video["height"]) in ((3840, 2160), (1920, 1080))
    assert video["pix_fmt"] == "yuv420p" and video["color_range"] == "tv"
    assert all(
        video[k] == "bt709"
        for k in ("color_space", "color_primaries", "color_transfer")
    )
    assert Fraction(video["avg_frame_rate"]) == fps
    assert audio["channels"] == 2 and audio["sample_rate"] == "48000"
    assert all(abs(float(s["duration"]) - seconds) < 1e-4 for s in (video, audio))
    # Packet order can differ from presentation order for B-frames.
    pts = sorted(
        int(p["pts"]) for p in info["packets"] if p["stream_index"] == video["index"]
    )
    step = 1 / (Fraction(video["time_base"]) * fps)
    assert len(pts) == count and all(v == i * step for i, v in enumerate(pts)), (
        "missing or retimed picture"
    )

    # Decode both tracks, retaining only a small luma image per frame. The
    # largest transitions in this particular continuous flight should be cuts.
    cmd = [
        "ffmpeg",
        "-v",
        "error",
        "-xerror",
        "-i",
        str(path),
        "-map",
        "0:a:0",
        "-f",
        "null",
        "-",
        "-map",
        "0:v:0",
        "-vf",
        "scale=288:162:flags=area,format=gray",
        "-fps_mode",
        "passthrough",
        "-f",
        "rawvideo",
        "pipe:1",
    ]
    previous = None
    changes = []
    size = 288 * 162
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as pipe:
        while data := pipe.stdout.read(size):
            assert len(data) == size
            pixels = np.frombuffer(data, np.uint8).astype(np.int16)
            if previous is not None:
                changes.append(np.mean(abs(pixels - previous)))
            previous = pixels
        if pipe.wait():
            raise RuntimeError("decode failed")
    assert len(changes) == count - 1
    expected = [round(t * fps) for t, _ in shots[1:]]
    actual = sorted((np.argsort(changes)[-len(expected) :] + 1).tolist())
    assert actual == expected, f"unexpected cut positions: {actual}"
    # Fades at the very beginning and end can quantize down to black.
    assert min(changes[fps:-fps]) > 0, "a shot contains a duplicate frame"
    return {
        "dimensions": [video["width"], video["height"]],
        "frames": count,
        "fps": fps,
        "seconds": seconds,
        "cuts": [f / fps for f in actual],
        "max_in_shot_change": round(float(np.sort(changes)[-(len(expected) + 1)]), 3),
        "min_cut_change": round(float(np.sort(changes)[-len(expected)]), 3),
    }


if __name__ == "__main__":
    print(json.dumps(check(Path(sys.argv[1])), indent=2))
