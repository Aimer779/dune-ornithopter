"""Print the airborne effects, then combine with the original score.

Usage: python src/show_mix.py music.wav mix.wav
Requires Node, NumPy and SciPy. No microphone, time source or network device.
"""

import argparse
import json
from pathlib import Path
import subprocess

import numpy as np
from scipy.io import wavfile

from show_music import (
    DURATION,
    SR,
    TAU,
    band,
    bell_curve,
    gate,
    level,
    phase,
    rms,
    smooth,
    timeline,
)


# Sample more than ten times per wing stroke, then unwrap the exact rendered
# phase. A 60 Hz visual frame index would alias at the upper end of the drive.
def trajectory(t):
    script = """
import {sampleDemo,showDuration} from './demo.js'
import {pose} from './flight.js'
import {createTerrainField} from './terrain-field.js'
const s=pose('show'), field=createTerrainField(), a=[]
for (let i=0;i<=showDuration*320;i++) {
  sampleDemo(s,i/320,field)
  a.push([s.t,s.phase,s.hz,s.agl,s.speed,s.vy,s.spread,s.x,s.z,s.y])
}
console.log(JSON.stringify(a))
"""
    data = subprocess.check_output(
        ["node", "--input-type=module", "-e", script],
        cwd=Path(__file__).resolve().parent / "viewer",
        encoding="utf-8",
    )
    at, angle, *columns = np.asarray(json.loads(data)).T
    if at[-1] != DURATION:
        raise ValueError("Animation and score lengths differ")
    return (np.interp(t, at, c) for c in [np.unwrap(angle), *columns])


def window(t, start, end, ramp=0.08):
    return smooth((t - start) / ramp + 0.5) * smooth((end - t) / ramp + 0.5)


def at_microphone(wave, time, arrival, ground):
    """Crossfade source and received waveforms at the two camera cuts.

    The paths differ by many complete wingbeats. Interpolating unwrapped
    angles would sweep across all those cycles in a fraction of a second.
    """
    delayed = np.interp(time, arrival, wave)
    return wave + ground * (delayed - wave)


class Effects:
    def __init__(self):
        self.rng = np.random.default_rng(9137)
        self.t = timeline(DURATION)
        self.bed = np.zeros((len(self.t), 2))
        self.far = np.zeros_like(self.bed)
        self.inside = window(self.t, 23, 27) + window(self.t, 40.5, 42.5)

    def noise(self, size, low, high):
        n = band(self.rng.normal(size=size), [low, high])
        return n / rms(n)

    def pan(self, x, db, direction=0.0, start=0, distant=False):
        pos = round(SR * start)
        target = self.far if distant else self.bed
        n = min(len(x), len(target) - pos)
        pan = np.clip(direction, -1, 1)
        gain = level(db) * x
        target[pos : pos + n, 0] += (gain * np.sqrt(1.0 - pan))[:n]
        target[pos : pos + n, 1] += (gain * np.sqrt(1.0 + pan))[:n]

    def clunk(self, start, strength, key, az=0, metal=1.0):
        t = timeline(1.32)
        phase0 = TAU * key * (t + 0.004 * (1.0 - np.exp(-148 * t)))
        resonance = np.sin(phase0) * np.exp(-t * 10)
        for factor, decay in [(1.92, 13), (3.44, 22), (5.74, 37), (8.23, 52)]:
            resonance += metal * 0.43 * np.sin(phase0 * factor) * np.exp(-t * decay)
        hit = 0.70 * self.noise(len(t), 130, 1640) * np.exp(-t * 64)
        hit += metal * 0.55 * self.noise(len(t), 1360, 7420) * np.exp(-t * 143)
        self.pan((resonance + hit) * smooth(t / 0.001), strength, az, start)

    def servo(self, start, end, base, db, pan, latch=1.0):
        t = timeline(end - start)
        u = t / t[-1]
        rate = (0.33 + np.sin(np.pi * u) ** 0.65) * (1.0 + 0.04 * np.sin(t * TAU * 3.6))
        motor = phase(base * rate)
        harmonics = (
            0.37 * np.sin(motor)
            + 0.23 * np.sin(2.02 * motor)
            + 0.11 * np.cos(4.07 * motor)
        )
        fluid = self.noise(len(t), 840, 2900) * (0.23 + 0.09 * np.cos(0.37 * motor))
        low = self.noise(len(t), 80, 430) * (0.42 + 0.21 * np.cos(0.17 * motor))
        self.pan(
            (low + fluid + harmonics) * gate(t, 0.092, 0.12) * rate, db, pan, start
        )
        self.clunk(start - 0.027, db + 4, 94, pan * 0.7)
        self.clunk(end - 0.046, db + 7, 65, pan, latch)
        self.clunk(end + 0.032, db - 1, 182, -pan, 0.6)

    def mechanisms(self):
        self.clunk(0.62, -29.0, 156, -0.62, 0.71)
        self.clunk(0.706, -32.0, 232, -0.52, 0.65)
        self.clunk(1.54, -28.0, 111, 0.52, 0.66)
        self.servo(2.04, 4.73, 98, -37, 0.34)
        self.servo(3.18, 4.83, 197, -30, -0.27)
        self.clunk(4.836, -16.4, 45.0, -0.1, 0.31)
        self.servo(5.08, 8.085, 143, -31, -0.51)
        self.servo(5.18, 8.147, 98, -31, 0.46)
        self.servo(13.45, 16.47, 122, -31, 0.44)
        self.servo(14.19, 16.21, 176, -33, -0.35)
        self.servo(36.07, 37.55, 82, -26, 0.26, latch=0.714)
        self.servo(36.23, 37.7, 133, -31.0, -0.43)
        self.clunk(37.685, -18.5, 48, 0.02, 0.36)
        self.servo(42.51, 43.55, 156, -26.0, -0.21)
        self.servo(42.58, 43.66, 95, -25.0, 0.37)
        self.servo(54.38, 57.36, 116, -32, -0.18)
        self.clunk(57.389, -23.5, 98, 0.49)
        self.clunk(64.135, -17.6, 50, -0.34, 0.23)
        self.clunk(64.231, -19.0, 44, 0.34, 0.29)
        self.clunk(64.317, -23.0, 143, 0.08, 0.5)
        # A brief vent as the canopy comes down on its seal.
        t = timeline(0.87)
        self.pan(
            self.noise(len(t), 2100, 10300) * gate(t, 0.011, 0.57), -38.0, -0.35, 4.86
        )

    def engine(self):
        t = self.t
        angle, rate, height, speed, vy, span, x, z, y = trajectory(t)
        full = np.minimum(1.0, (rate / 24.0) ** 1.18)
        # The ground observer hears the source at its retarded arrival time.
        # Use the actual aircraft-to-tripod range, including during the pan.
        distance = np.sqrt((x + 409.0) ** 2 + (z - 71.0) ** 2 + (y + 5.0) ** 2)
        station = window(t, 45.0, 49.0, 0.124)
        arrival = t + distance / 343.0

        def heard(wave):
            return at_microphone(wave, t, arrival, station)

        gain = full * (0.46 + 0.54 * span) * (1.0 - self.inside * 0.42)
        gain *= 1.0 - station * (1.0 - 67.0 / np.maximum(distance, 42.0))
        gain *= np.interp(
            t,
            [
                0,
                8,
                11,
                13,
                17,
                21,
                27,
                30,
                34,
                36,
                42,
                43,
                50,
                52,
                57,
                59.7,
                60.1,
                63,
                65,
            ],
            [
                0.75,
                0.57,
                0.9,
                1.13,
                1.12,
                0.68,
                0.86,
                0.72,
                0.53,
                0.72,
                0.9,
                1,
                1.0,
                1.13,
                0.81,
                1.07,
                0.8,
                0.66,
                0.32,
            ],
        )
        az = station * 0.6 * np.tanh((t - 47.51) * 2.7)
        # Differing hinge offsets let the two banks beat as one mass.
        for side in [-1.0, 1.0]:
            a = angle + side * 0.247
            pulse = heard((0.5 + 0.5 * np.cos(a)) ** 5)
            reverse = heard((0.5 - 0.5 * np.cos(a + 0.215)) ** 6)
            wash = (0.22 + pulse * 1.16 + reverse * 0.51) * self.noise(len(t), 66, 251)
            wash += (
                (0.17 + 0.78 * pulse + 0.51 * reverse)
                * self.noise(len(t), 320, 1540)
                * (0.55 - 0.35 * self.inside)
            )
            foil = (
                (pulse + 0.48 * reverse)
                * self.noise(len(t), 1270, 5190)
                * (0.21 - 0.17 * self.inside)
            )
            self.pan(gain * (wash + foil), -30.8, az + side * 0.32)
        beat = (
            np.sin(angle * 2 + 0.27)
            + 0.57 * np.sin(angle * 3.0)
            + 0.33 * np.sin(angle * 5.0 + 0.7)
            + 0.13 * np.sin(angle * 9.0 + 0.22)
        )
        self.pan(heard(beat) * gain, -27.6, az)
        # Slowly drifting overtones under the broadband rotor wash.
        motor = phase(69.0 + rate * 4.37 + np.sin(t * 1.9) * 1.52)
        self.pan(
            heard(np.sin(motor) + 0.3 * np.sin(motor * 2.008)) * gain, -42.0, -0.07
        )
        near = 1.0 - smooth((height - 5.0) / 31)
        gust = smooth(np.hypot(speed, vy) / 91.0)
        self.air(gust, near, gain)
        self.flyby(distance, station, az)

    def air(self, gust, near, gain):
        t = self.t
        exterior = 1 - self.inside
        # Open sky, then cabin-filtered wind. The longest quiet beat is
        # between the two latches closing and the airspeed starting to climb.
        plunge = window(t, 37.56, 40.8, 0.8)
        rush = smooth((t - 39.0) / 3.38) * (1.0 - smooth((t - 42.54) / 1.3))
        for side in [-1, 1]:
            tide = self.noise(len(t), 0.35, 1.91)
            mod = 1.0 + 0.18 * np.tanh(tide)
            dry = self.noise(len(t), 260, 2430) * 0.46 + self.noise(len(t), 50, 307)
            stream = (
                (0.17 + 0.75 * gust + 0.22 * near * gain)
                * (1.0 - plunge * 0.68)
                * (1 - self.inside * 0.65)
            )
            self.pan(dry * stream * mod, -35.0, side * 0.75, distant=True)
            sand = self.noise(len(t), 3140, 9870) * (
                0.64 + 0.36 * np.sin(5.7 * t + side)
            )
            self.pan(
                sand * (0.18 + 0.55 * gain + 0.39 * gust) * exterior * mod,
                -46.5,
                side * 0.93,
            )
            thud = self.noise(len(t), 29, 117) * (
                0.63 + 0.26 * np.sin(t * 3.8 + 0.61 * side)
            )
            self.pan(
                thud
                * mod
                * (near * gain + 0.12 + 0.19 * gust)
                * (0.43 + 0.57 * exterior),
                -34.0,
                0.15 * side,
                distant=True,
            )
        self.pan(self.noise(len(t), 67, 630) * (rush + 0.47 * self.inside), -29.0, 0.08)
        self.pan(self.noise(len(t), 35, 122) * rush, -27.0, -0.15)
        # A soft, rising whistle from the canopy edge.
        hiss = phase(480.0 + 450.0 * rush + 13.0 * np.cos(12.0 * t))
        self.pan(np.sin(hiss) * rush**2, -44.0, 0.34)
        for time in (23.32, 24.29, 25.11, 40.84, 41.47, 41.98):
            self.clunk(time, -39.0, 227, self.rng.uniform(-0.76, 0.76), 0.53)

    def flyby(self, distance, station, az):
        envelope = (43.0 / np.maximum(distance, 43.0)) ** 2 * station
        pressure = self.noise(len(az), 31, 127)
        high = self.noise(len(az), 255, 1630)
        line = np.tanh((self.t - 47.49) * 4.1)
        howl = np.sin(phase(171.0 - 63.0 * line))
        self.pan(
            (pressure + 0.41 * high + 0.39 * howl) * envelope, -18.5, az, distant=True
        )
        tail = bell_curve(self.t, 47.73, 0.19)
        self.pan(self.noise(len(az), 1600, 6310) * tail, -31.2, 0.71)
        # Faster pressure fluctuations around the range minimum, followed by
        # the quieter, more diffuse sand thrown up downstream of the camera.
        swell = bell_curve(self.t, 47.53, 0.415)
        drift = phase(396.0 - 143.0 * np.tanh((self.t - 47.55) * 5.2))
        side = 0.73 * np.tanh((self.t - 47.5) * 3.12)
        self.pan(
            (0.18 * np.sin(drift) + 0.51 * self.noise(len(az), 228, 2020)) * swell,
            -22.4,
            side,
            distant=True,
        )
        self.pan(
            self.noise(len(az), 46, 358) * bell_curve(self.t, 48.0, 0.35),
            -27.5,
            0.36,
            distant=True,
        )

    def ground(self):
        t = self.t
        intake = bell_curve(t, 22.5, 1.32) * window(t, 17.7, 23.0, 0.28)
        intake += bell_curve(t, 47.47, 0.7) + 0.57 * bell_curve(t, 49.14, 0.48)
        rotor = phase(12.2 + 0.13 * np.sin(13.7 * t))
        engine = (0.67 + 0.33 * np.sin(rotor)) * self.noise(len(t), 74, 283)
        engine += 0.68 * np.sin(rotor * 4.0) + 0.3 * np.sin(rotor * 5.0)
        self.pan(
            engine * intake,
            -31.2,
            0.79 * window(t, 45.0, 47.53, 0.89) - 0.53,
            distant=True,
        )
        # Dust and the moving ridge, with small rock impacts following the
        # leading edge. Delay and pan suggest the wave passing behind the lens.
        for start, length, pan in [(43.24, 3.43, 0.48), (48.29, 3.52, 0.69)]:
            q = timeline(length)
            rumble = self.noise(len(q), 25, 78)
            loose = self.noise(len(q), 136, 480) + 0.6 * self.noise(len(q), 1300, 5200)
            growl = phase(36.7 + 6 * np.sin(1.51 * q) + 0.93 * np.sin(22.6 * q))
            rumble += (
                0.78 * np.sin(growl)
                + 0.41 * np.sin(2.04 * growl)
                + 0.27 * np.sin(3.11 * growl)
            )
            swell = gate(q, 0.66, 2.44)
            self.pan(rumble * swell, -26.4, pan * 0.3, start, True)
            self.pan(loose * swell * bell_curve(q, 1.28, 0.65), -35.4, pan, start, True)
            for _ in range(78):
                a = self.rng.random() * 2.2
                grit = timeline(0.064)
                voice = self.noise(len(grit), 1200, 6100) * gate(grit, 0.001, 0.059)
                self.pan(
                    voice,
                    self.rng.uniform(-54.0, -44.0),
                    self.rng.uniform(0.13, 0.83),
                    start + a,
                    True,
                )

    def print_bed(self):
        self.mechanisms()
        self.engine()
        self.ground()
        out = self.bed + self.far
        # Short, distinct canyon-wall reflections, kept clear of the attacks.
        echo = band(self.far + 0.63 * self.bed, 2420, "low")
        for dt, db in [(0.078, -19), (0.126, -20), (0.223, -23), (0.446, -26)]:
            shift = round(SR * dt)
            out[shift:] += echo[:-shift, ::-1] * level(db)
        return band(out, 24, "high") * gate(self.t, 0.46, 0.82)[:, None]


def master(score, bed):
    # Only transients drive the linked peak limiter. A look-ahead keeps the
    # image centred, with the same smooth gain on left and right.
    from scipy.ndimage import maximum_filter1d, uniform_filter1d

    t = timeline(DURATION)
    space = (
        1.0
        - 0.33 * bell_curve(t, 47.56, 0.54)
        - 0.14 * bell_curve(t, 10.62, 1.36)
        - 0.13 * bell_curve(t, 43.62, 0.65)
    )
    mix = score * space[:, None] * 1.23 + bed * 1.13
    side = 0.5 * (mix[:, 0] - mix[:, 1])
    low = band(side, 103, "low")
    mix[:, 0] -= low
    mix[:, 1] += low
    peaks = maximum_filter1d(np.max(np.abs(mix), axis=1), round(SR * 0.121))
    gain = uniform_filter1d(
        np.minimum(1.0, level(-1.75) / np.maximum(peaks, 1e-8)), round(SR * 0.035)
    )
    return mix * gain[:, None]


def main():
    opts = argparse.ArgumentParser(description=__doc__)
    opts.add_argument("music", type=Path)
    opts.add_argument("output", type=Path)
    args = opts.parse_args()
    sr, track = wavfile.read(args.music)
    if sr != SR or track.shape != (SR * DURATION, 2) or track.dtype != np.int16:
        raise ValueError("Expected the stereo 48 kHz PCM16 music stem")
    if args.output.exists():
        raise FileExistsError(args.output)
    score = track.astype(float) / 32768.0
    bed = Effects().print_bed()
    mix = master(score, bed)
    for label, track in [("score", score), ("effects", bed), ("mix", mix)]:
        print(
            f"{label:8} {20 * np.log10(rms(track)):5.2f} dB RMS, peak {20 * np.log10(np.max(np.abs(track))):5.2f} dB"
        )
    with args.output.open("xb") as f:
        wavfile.write(f, SR, mix.astype(np.float32))


if __name__ == "__main__":
    main()
