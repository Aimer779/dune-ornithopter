"""Salt Meridian. An original, sample-free 65-second stereo music stem.

Run with python src/show_music.py <destination.wav>. Musical events are timed
in seconds, pitch in MIDI notes, gain in dB and pan from -1 (left) to +1.
The synth has no dependency on a sound device, soundfonts or external files.
"""

from math import pi
from pathlib import Path
import sys

import numpy as np
from scipy import signal
from scipy.io import wavfile


SR = 48000
DURATION = 65
TAU = 2 * pi


def timeline(seconds):
    return np.arange(round(SR * seconds)) / SR


def hz(note):
    return 440 * np.exp2((note - 69) / 12)


def smooth(x):
    a = np.clip(x, 0, 1)
    return a * a * (3 - 2 * a)


def gate(t, attack, release):
    return smooth(t / attack) * smooth((t[-1] - t) / release)


def phase(frequency):
    return TAU / SR * np.cumsum(frequency)


def level(db):
    return 10 ** (db / 20)


def rms(x):
    return np.sqrt(np.mean(x * x)) + 1e-12


def band(x, cutoff, kind="bandpass"):
    return signal.sosfilt(
        signal.butter(2, cutoff, kind, fs=SR, output="sos"), x, axis=0
    )


def bell_curve(x, centre, width):
    return np.exp(-0.5 * ((x - centre) / width) ** 2)


class Stage:
    def __init__(self):
        self.rng = np.random.default_rng(859903)
        self.dry = np.zeros((DURATION * SR, 2))
        self.room = np.zeros_like(self.dry)
        self.hall = np.zeros_like(self.dry)

    def place(self, start, voice, db, pan, hall=0.36, room=0.24):
        offset = round(start * SR)
        n = min(voice.size, len(self.dry) - offset)
        angle = (np.clip(pan, -1, 1) + 1) * pi / 4
        for ch, gain in enumerate((np.cos(angle), np.sin(angle))):
            part = voice[:n] * (level(db) * gain)
            section = slice(offset, offset + n)
            self.dry[section, ch] += part
            self.hall[section, ch] += part * hall
            self.room[section, ch] += part * room

    def wandering(self, t, rate):
        # Smooth independent drift for intonation, breath and bow pressure.
        times = np.arange(0, t[-1] + 2 / rate, 1 / rate)
        return np.interp(t, times, self.rng.standard_normal(len(times)))

    def resonance(self, t, centre, q):
        b, a = signal.iirpeak(centre, q, fs=SR)
        sound = signal.lfilter(b, a, self.rng.standard_normal(t.size))
        return sound / rms(sound)

    def halo(self, start, length, note, db, pan):
        # Wind-harp-like string partials with independently wandering amplitudes.
        t = timeline(length)
        f = hz(note)
        tone = np.zeros_like(t)
        for k, amp in [(1, 0.74), (2.002, 0.32), (3.009, 0.21), (5.016, 0.09)]:
            tone += amp * self.resonance(t, f * k, 210 * k**0.55)
        tone *= 0.4 * gate(t, 0.3 * length, 0.48 * length)
        self.place(start, tone, db, pan, 1.05, 0.12)

    def bow(self, start, length, key, db, pan, attack=0.56, release=0.64, players=5):
        # A separate harmonic comb and body response for each desk. The
        # bridge filters are evaluated at the partials before making a cycle.
        t = timeline(length)
        f = hz(key)
        k = np.arange(1, min(62, int(10500 / f)) + 1)
        high = f * k
        env = gate(t, attack, release) * (0.65 + 0.35 * np.sin(pi * t / length))
        for _ in range(players):
            gain = self.rng.uniform
            vibrato = np.sin(
                TAU * (t * gain(4.1, 5.92) + 0.055 * self.wandering(t, 3.8))
            )
            bend = gain(-0.105, 0.105) + 0.043 * self.wandering(t, 2.75)
            bend += gain(0.04, 0.144) * vibrato * smooth(t / 0.33)
            bend -= gain(0.03, 0.26) * np.exp(-t / 0.045)
            cycles = np.cumsum(np.exp2(bend / 12)) * (f / SR) + gain(0, 1)
            colour = 0.84 + 1.16 * bell_curve(high, gain(360, 520), 120)
            colour += 0.9 * bell_curve(high, gain(900, 1220), 235)
            colour += 1.22 * bell_curve(high, gain(2160, 3160), 620)
            weight = (
                colour * np.abs(np.sin(k * pi * gain(0.079, 0.141))) ** 0.46 / k**1.12
            )
            weight *= gain(0.58, 1.04, k.size) / (1 + (high / 5500) ** 2)
            partial = weight * np.exp(1j * (gain(-0.86, 0.86, k.size) - pi / 2))
            table = np.fft.irfft(np.r_[0, partial], n=4096)
            table = np.r_[table, table[0]] * (0.39 / rms(table))
            pos = (cycles % 1) * 4096
            idx = pos.astype(np.int32)
            sound = table[idx] + (pos - idx) * (table[idx + 1] - table[idx])
            grain = band(self.rng.standard_normal(t.size), (860, 5700))
            sound += grain * (0.05 + 0.32 * np.exp(-t / 0.067))
            sound *= env * (1 + 0.096 * self.wandering(t, 3.9))
            self.place(
                start + gain(0, 0.025),
                sound,
                db - 10 * np.log10(players),
                pan + gain(-0.31, 0.31),
                0.59,
                0.29,
            )

    def harmony(self, start, length, notes, db, attack=0.68, release=0.79):
        positions = (0.22, -0.46, 0.52, -0.62, 0.68)
        for i, note in enumerate(notes):
            self.bow(
                start + i * 0.013,
                length,
                note,
                db - i * 1.4,
                positions[i],
                attack,
                release,
            )

    def bass(self, start, length, note, db, rise=0.27, release=0.5):
        t = timeline(length)
        env = gate(t, rise, release)
        breath = 0.83 + 0.15 * np.sin(pi * t / length) + 0.032 * self.wandering(t, 4)
        pitch = note - 0.32 * np.exp(-t / 0.139) + 0.029 * self.wandering(t, 3.7)
        a = phase(hz(pitch))
        low = (
            0.66 * np.sin(a) + 0.35 * np.sin(a * 2 + 0.7) + 0.136 * np.sin(a * 3 + 1.2)
        )
        bridge = band(self.rng.standard_normal(len(t)), (67, 370))
        low += 0.29 * bridge + 0.072 * np.sin(a * 6.01 + 1.23)
        self.place(start, low * env * breath, db - 1.6, 0, 0.095, 0.17)

    def horns(self, start, length, key, db, pan=0.03):
        t = timeline(length)
        env = gate(t, min(0.252, 0.23 * length), min(0.57, 0.37 * length))
        for direction in (-1, 0, 1):
            note = key + 0.075 * direction - 0.55 * np.exp(-t / 0.09)
            a = phase(hz(note + 0.047 * self.wandering(t, 4.05)))
            pressure = env * (
                0.87 + 0.12 * np.sin(t * 5.6) + 0.052 * self.wandering(t, 8)
            )
            wave = np.sin(a + 0.625 * pressure * np.sin(a - 0.28))
            wave += 0.24 * pressure * np.sin(2 * a - 0.65 * np.sin(3 * a))
            brass = np.tanh((0.88 + 2.3 * pressure) * wave)
            brass += 0.06 * pressure * np.sin(7 * a + 0.62)
            self.place(
                start + 0.011 * (direction + 1),
                pressure * brass,
                db - 6.3,
                pan + direction * 0.235,
                0.61,
                0.36,
            )

    def reed(self, start, length, db, pan, line):
        # A conical reed and a moving vowel cavity. Each point specifies
        # arrival time, pitch, target pressure and the length of its inflection.
        t = timeline(length)
        knots, notes, breath, slurs = np.asarray(line).T
        pitch = np.full_like(t, notes[0])
        tongue = np.ones_like(t)
        since = t.copy()
        for i in range(1, len(knots)):
            interval = notes[i] - notes[i - 1]
            if abs(interval) < 0.36:
                continue
            leap = abs(interval) > 2.1
            span = min(slurs[i], 0.086 if leap else 0.118) * (0.61 if leap else 0.79)
            change = knots[i] - span
            pitch += interval * smooth((t - change) / span)
            pitch -= np.sign(interval) * 0.105 * bell_curve(t, change - 0.022, 0.036)
            tongue -= (0.65 if leap else 0.32) * bell_curve(t, change + 0.005, 0.033)
            since[t >= change] = t[t >= change] - change
        pressure = np.interp(t, knots, breath)
        pressure *= gate(t, 0.092, 0.282) * tongue * (1 + 0.057 * self.wandering(t, 9))
        vibrato = np.sin(TAU * (5.3 * t + 0.105 * self.wandering(t, 2.4)))
        pitch += vibrato * (0.037 + 0.143 * pressure) * smooth(since / 0.43)
        pitch += 0.063 * self.wandering(t, 4.8) + 0.023 * self.wandering(t, 77)
        pitch -= 0.53 * np.exp(-t / 0.09) + 0.21 * np.exp((t - length) / 0.091)
        fundamental = hz(pitch)
        a = phase(fundamental) + 0.042 * self.wandering(t, 730)
        mouth = smooth((pressure - 0.08) / 0.96)
        first = 466 + 207 * mouth + 42 * np.sin(t * 4.9)
        second = 1160 + 312 * mouth + 69 * np.sin(t * 2.9)
        voice = np.zeros_like(t)
        for k in range(1, 21):
            partial = k * fundamental
            weight = 0.69 + 1.24 * bell_curve(partial, first, 135)
            weight += 1.43 * bell_curve(partial, second, 195)
            weight += 1.15 * bell_curve(partial, 2240 + 211 * mouth, 298)
            weight += 0.78 * bell_curve(partial, 3100, 180)
            weight *= (0.82 if k % 2 == 0 else 1) / k**1.35
            weight *= 1 / (1 + (partial / (750 + 3460 * mouth)) ** 2)
            lag = np.arctan((partial - first) / 190) + np.arctan(
                (partial - second) / 267
            )
            voice += weight * np.sin(k * a - lag - 0.12 * k**2)
        air = band(self.rng.standard_normal(len(t)), (890, 7600))
        air += 0.31 * self.resonance(t, 1460, 3.54)
        rasp = (0.089 + 0.088 * np.sin(a + 0.22)) * air
        voice = 0.84 * np.tanh(voice * 1.05) + 0.039 * np.sin(0.5 * a + 1.7)
        voice = pressure * voice + rasp * np.sqrt(pressure) * (1.35 - 0.61 * pressure)
        self.place(start, voice, db, pan, 0.73, 0.27)
        self.place(start + 0.196, band(voice, 2600, "low"), db - 19, -0.46, 0.77, 0)
        self.place(start + 0.391, band(voice, 1940, "low"), db - 23, 0.47, 0.84, 0)

    def pluck(self, start, note, db, pan, length=2.15, steel=False):
        t = timeline(length)
        f = hz(note)
        sound = np.zeros_like(t)
        pick = self.rng.uniform(0.13, 0.28)
        stiffness = 0.00029 if steel else 0.000041
        for k in range(1, min(23, int(13000 / f))):
            partial = k * f * np.sqrt(1 + stiffness * k * k)
            gain = np.sin(pick * pi * k) / k ** (0.92 if steel else 1.25)
            bend = 0.0002 * (1 - np.exp(-t / 0.053))
            tail = np.exp(-t * (2.31 + 0.31 * k) * (0.51 if steel else 1))
            sound += gain * tail * np.sin(TAU * partial * (t + bend))
        attack = band(self.rng.standard_normal(len(t)), (640, 6500))
        sound += 0.23 * attack * np.exp(-t / 0.019)
        sound *= gate(t, 0.0029, 0.13)
        self.place(start, sound, db, pan, 0.55 if steel else 0.34, 0.35)

    def drum(self, start, root, db, pan):
        # Non-harmonic membrane modes, tension falling after each impact.
        length = 1.03 + 63 / root
        t = timeline(length)
        decline = 0.009 * (1 - np.exp(-t / 0.012)) + 0.018 * (1 - np.exp(-t / 0.112))
        a = TAU * root * (t + decline)
        body = np.zeros_like(t)
        for i, ratio in enumerate(
            (1, 1.486, 1.62, 1.97, 2.39, 2.68, 3.31, 3.93, 5.23, 7.04)
        ):
            gain = (0.84, 0.43, 0.29, 0.42, 0.14, 0.19, 0.14, 0.09, 0.071, 0.052)[i]
            decay = np.exp(-t * (2.3 + 0.9 * ratio**1.62) * (root / 60) ** 0.56)
            tone = np.sin(
                a * ratio * self.rng.uniform(0.985, 1.015)
                + self.rng.uniform(-1.75, 1.75)
            )
            body += gain * tone * decay
        raw = self.rng.standard_normal(t.size)
        strike = band(raw, (114, root * 8.3))
        rim = band(raw, (840, 5700))
        body += 2.34 * strike * np.exp(-t / 0.093) + 0.59 * rim * np.exp(-t / 0.021)
        body = np.tanh(body) * gate(t, 0.0019, 0.13)
        self.place(start, body, db, pan, 0.22, 0.49)

    def hit(self, start, db, weight=1):
        # The second and third skins sit to either side of the floor drum.
        uniform = self.rng.uniform
        self.drum(start, uniform(44.6, 50.7), db, 0.02)
        self.drum(start + uniform(0.006, 0.015), uniform(67, 80), db - 4.2, -0.425)
        if weight:
            self.drum(start + uniform(0.013, 0.028), uniform(87, 108), db - 6, 0.41)

    def plate(self, start, db, pan, length=3.5, reverse=False):
        # A thin, inharmonic metal plate. The modes split into beating pairs.
        t = timeline(length)
        sound = np.zeros_like(t)
        for k in range(32):
            f = 215 * 2 ** self.rng.uniform(0, 5.39)
            rate = self.rng.uniform(0.92, 2.3) + f / 1390
            mode = TAU * f * t + self.rng.random() * TAU
            mode = np.sin(mode) + 0.56 * np.sin(mode + self.rng.uniform(6, 19) * t)
            sound += mode * np.exp(-rate * t) / 7.8
        grain = band(self.rng.standard_normal(t.size), (2700, 11200))
        sound += 0.6 * grain * np.exp(-5.2 * t)
        sound *= gate(t, 0.013, 0.245)
        self.place(start, sound[::-1] if reverse else sound, db, pan, 0.87, 0.41)

    def reflections(self, source, rt, predelay):
        # Independent stereo early reflections, then a dense tail. High
        # frequencies decay faster than the lower string and drum modes.
        t = timeline(rt)
        result = np.zeros_like(source)
        onset = round(predelay * SR)
        for ch in range(2):
            noise = self.rng.standard_normal(len(t)) * smooth(t / 0.025)
            air = band(noise, 4800, "low")
            warm = band(air, 1120, "low")
            tail = (noise - air) * np.exp(-15 * t / rt)
            tail += (air - warm) * np.exp(-9 * t / rt)
            tail += warm * np.exp(-6.91 * t / rt)
            tail *= np.sqrt(16 / (rt * SR))
            for delay in [0.005, 0.014, 0.018, 0.034, 0.047, 0.064, 0.092]:
                j = int(SR * (delay + self.rng.uniform(0, 0.0027)))
                tail[j] += self.rng.choice([-1, 1]) * 0.22 * np.exp(-delay * 11)
            path = 0.72 * source[:, ch] + 0.28 * source[:, 1 - ch]
            result[onset:, ch] = signal.oaconvolve(path, tail)[: len(path) - onset]
        return result

    def master(self):
        mix = self.dry
        mix += self.reflections(self.room, 1.93, 0.009)
        mix += self.reflections(self.hall, 4.84, 0.048)
        mix = band(mix, 28, "high")
        mix += 0.17 * band(mix, 1400, "high")
        side = 0.5 * (mix[:, 0] - mix[:, 1])
        sub = band(side, 97, "low")
        mix[:, 0] -= sub
        mix[:, 1] += sub
        t = timeline(DURATION)
        mix *= gate(t, 0.033, 2.15)[:, None]
        # Leave the dive to the ambient and mechanism tracks in the final mix.
        pause = smooth((t - 36.02) / 1.75) * (1 - smooth((t - 40.98) / 1.34))
        mix *= (1 - 0.80 * pause)[:, None]
        mix = np.tanh(1.07 * mix)
        peak = np.max(np.abs(mix))
        mix *= level(-4.15) / peak
        print(
            f"Peak before trim {20 * np.log10(peak):.2f} dB, RMS after trim {20 * np.log10(rms(mix)):.2f} dB"
        )
        dither = self.rng.random(mix.shape) - self.rng.random(mix.shape)
        pcm = np.rint(32767 * mix + dither).astype(np.int16)
        pcm[0] = pcm[-1] = 0
        return pcm


def prologue(s):
    # Metal, skin, the first two intervals of the solo, then the upper
    # strings fan out as the wing banks unfold.
    s.bass(0.01, 5.83, 26, -17.4, 1.14, 1.15)
    s.halo(0, 6.41, 57, -26, 0.63)
    s.halo(0.25, 5.98, 50, -24, -0.43)
    s.bow(0.14, 5.48, 45, -22, 0.2, 1.88, 1.23)
    s.plate(0.31, -37, 0.49)
    s.pluck(0.39, 57, -18.3, -0.42, 3.0, True)
    s.pluck(1.75, 62, -19, 0.25, 2.45, True)
    s.pluck(1.94, 64, -24, 0.39, 2.1, True)
    s.hit(3.07, -17, 0)
    s.plate(3.13, -30, -0.32, 1.87, True)
    s.reed(
        3.21,
        4.92,
        -18,
        -0.12,
        [
            (0, 56.91, 0.44, 0),
            (1.03, 57, 0.79, 0.32),
            (1.84, 62.02, 0.88, 0.23),
            (2.54, 62, 0.72, 0.18),
            (2.92, 62.89, 0.83, 0.14),
            (3.35, 62, 0.60, 0.25),
            (4.61, 61.91, 0.22, 0.65),
        ],
    )
    s.hit(5.008, -11)
    s.horns(4.86, 2.98, 38, -20)
    s.harmony(4.47, 4.03, (50, 57, 65, 69), -20.2, 1.35, 1.1)
    s.bass(4.82, 3.94, 26, -14)
    s.bass(7.85, 3.41, 34, -13)
    s.harmony(7.75, 3.48, (46, 53, 57, 62), -18.4, 0.81)
    s.bow(9.03, 2.37, 64, -20, -0.67, 1.3, 0.29)
    s.plate(8.46, -24, 0.12, 2.53, True)
    for t, note, pan in [
        (5.9, 50, -0.36),
        (6.91, 57, 0.14),
        (7.54, 62, 0.3),
        (8.02, 53, -0.45),
        (8.94, 57, 0.41),
        (9.63, 62, -0.31),
    ]:
        s.pluck(t, note, -19, pan)
    s.hit(8.055, -11)
    s.drum(8.949, 125, -17, -0.39)
    s.hit(9.642, -12, 0)
    for t, f, db, pan in [
        (10.13, 86, -14, 0.58),
        (10.36, 104, -16, -0.44),
        (10.55, 126, -15, 0.23),
        (10.66, 92, -13, -0.21),
    ]:
        s.drum(t, f, db, pan)


def launch(s):
    s.hit(11.006, -6)
    s.plate(11.016, -21, 0.37)
    s.bass(10.94, 4.31, 26, -11, 0.12)
    s.horns(10.81, 3.53, 38, -16)
    s.harmony(10.92, 4.44, (45, 50, 53, 64, 69), -17.4, 0.4, 1.16)
    s.halo(11.34, 6.68, 74, -24.1, 0.39)
    s.reed(
        10.79,
        7.26,
        -12.3,
        -0.126,
        [
            (0, 57, 0.42, 0),
            (0.41, 62.09, 0.91, 0.13),
            (1.35, 62, 0.61, 0.2),
            (1.78, 63.94, 0.75, 0.12),
            (2.12, 65, 0.88, 0.081),
            (2.82, 64.96, 0.74, 0.4),
            (3.55, 69, 0.96, 0.22),
            (4.09, 68.85, 0.81, 0.14),
            (4.37, 67, 0.78, 0.113),
            (4.97, 65, 0.59, 0.098),
            (5.24, 64, 0.75, 0.084),
            (5.76, 64, 0.51, 0.24),
            (6.32, 62, 0.64, 0.16),
            (7.14, 61.8, 0.12, 0.63),
        ],
    )
    s.bass(14.64, 3.88, 24, -12)
    s.harmony(14.39, 3.95, (48, 55, 62, 64), -18.7, 0.98, 0.72)
    s.hit(12.31, -14, 0)
    s.drum(13.08, 115, -15, -0.37)
    s.hit(14.92, -10)
    s.drum(15.857, 102, -17, 0.43)
    s.hit(16.56, -13, 0)
    s.pluck(16.92, 55, -17, -0.21)
    s.pluck(17.58, 57, -16.5, 0.26)

    # The first pass. Loose muted downbows, with the other side answering.
    s.hit(18.02, -8.1)
    s.bass(17.96, 5.48, 26, -11)
    s.harmony(17.82, 5.79, (50, 57, 60), -20.6, 0.94, 1.37)
    for t, note, pan in [
        (18.03, 38, 0.36),
        (18.94, 45, 0.03),
        (19.56, 50, -0.35),
        (20.52, 48, -0.17),
        (21.46, 45, 0.34),
        (22.11, 41, -0.38),
    ]:
        s.bow(t, 0.62, note, -15.4, pan, 0.049, 0.38, 4)
        s.pluck(t + 0.018, note + 12, -17.2, pan)
    s.hit(19.58, -11, 0)
    s.drum(20.197, 111, -16, -0.48)
    s.hit(20.52, -9.6)
    s.drum(21.13, 125, -15.3, 0.44)
    s.drum(21.5, 94, -14.5, -0.39)
    s.hit(22.075, -12.7, 0)
    s.halo(20.92, 5.24, 69, -26, 0.58)
    s.harmony(22.81, 4.51, (43, 50, 58, 65), -22.4, 1, 1.27)
    s.bass(22.96, 4.03, 31, -16.9, 0.76, 0.95)
    s.reed(
        23.19,
        3.98,
        -15.8,
        0.12,
        [
            (0, 57.04, 0.36, 0),
            (0.69, 58.06, 0.74, 0.17),
            (1.29, 62.08, 0.95, 0.19),
            (1.85, 61.94, 0.56, 0.3),
            (2.34, 60, 0.68, 0.09),
            (2.62, 58.03, 0.71, 0.14),
            (2.93, 57, 0.65, 0.15),
            (3.71, 56.9, 0.13, 0.3),
        ],
    )
    s.pluck(24.86, 50, -19, -0.32)
    s.pluck(25.86, 55, -21, 0.31)
    s.plate(25.15, -28, -0.5, 1.83, True)


def ascent(s):
    # Three unequal accents inside each climbing bar. The double bass
    # leads the higher players by roughly the time it takes to bite a string.
    for t, duration, root, chord in [
        (26.85, 2.93, 26, (45, 50, 53, 64)),
        (29.32, 3.04, 29, (48, 53, 57, 67)),
        (31.79, 2.91, 31, (46, 50, 55, 62)),
        (34.29, 1.88, 33, (45, 52, 58, 64)),
    ]:
        s.bass(t, duration, root, -12.7, 0.22, 0.35)
        s.harmony(t, duration, chord, -17.3, 0.55, 0.37)
    for t, note in [
        (27.03, 38),
        (27.94, 45),
        (28.57, 50),
        (29.46, 41),
        (30.412, 48),
        (31.06, 53),
        (31.67, 55),
        (32.02, 43),
    ]:
        s.bow(t, 0.73, note, -16.6, 0.31, 0.051, 0.47, 3)
    s.bow(27.73, 1.14, 57, -19, -0.48, 0.31, 0.36)
    s.bow(28.46, 1.52, 62, -19, -0.45, 0.38, 0.6)
    s.bow(29.36, 1.47, 65, -17, -0.42, 0.54, 0.46)
    s.bow(30.46, 2.3, 69, -17.6, -0.52, 0.55, 0.94)
    s.hit(27.008, -6.8)
    s.drum(27.945, 110, -14.6, 0.22)
    s.hit(28.567, -10.2, 0)
    s.hit(29.504, -8.7)
    s.plate(29.57, -24.8, 0.34, 2.42, True)
    s.drum(30.135, 113, -16, -0.51)
    s.drum(30.449, 85, -11, 0.32)
    s.hit(31.065, -9.9, 0)
    s.drum(31.56, 76, -12, -0.5)
    s.drum(31.718, 118, -12, 0.43)
    s.hit(32.012, -5.7)
    s.plate(32.019, -21.4, -0.21)
    s.horns(31.89, 2.69, 43, -15)
    s.horns(33.86, 2.33, 45, -15.5, -0.22)
    s.reed(
        31.92,
        4.22,
        -13.5,
        -0.17,
        [
            (0, 66.8, 0.33, 0),
            (0.18, 67, 0.84, 0.059),
            (0.83, 69.1, 0.81, 0.071),
            (1.37, 69.96, 0.92, 0.12),
            (1.94, 69.97, 0.58, 0.23),
            (2.24, 69, 0.87, 0.13),
            (3.56, 69.05, 0.97, 0.18),
            (4.07, 68.85, 0.7, 0.28),
        ],
    )
    s.halo(32.45, 4.27, 76, -22.6, 0.46)
    s.plate(33.54, -31, -0.33, 2.43, True)
    s.hit(34.58, -8.7, 0)
    s.bow(34.61, 1.49, 70, -21.8, 0.49, 1.21, 0.23)
    s.halo(35.51, 4.76, 81, -26, 0.25)
    s.halo(36.04, 3.37, 62, -29, -0.59)
    s.pluck(36.064, 76, -29.4, -0.31, 2.27, True)
    # The release trails into near silence, then two desks inhale before
    # the first recovery stroke. No downbeat under the cockpit dive.
    s.halo(40.882, 1.753, 57, -24, -0.23)
    s.bow(41.17, 1.29, 45, -14.1, 0.15, 1.02, 0.19)
    s.bow(41.24, 1.17, 58, -16.6, -0.46, 0.98, 0.14)
    s.plate(41.33, -25, 0.19, 1.094, True)


def passage(s):
    # The longer bass line crosses the cuts. Percussion marks the wing
    # recovery, the fixed tripod pass, and the turn back toward the pad.
    for t, duration, root, notes, brass in [
        (42.46, 2.82, 26, (38, 45, 53, 57, 64), 38),
        (44.91, 2.93, 34, (41, 46, 53, 57, 62), 41),
        (47.426, 2.89, 24, (43, 48, 55, 62, 67), 43),
        (49.903, 2.88, 26, (45, 50, 53, 57, 65), 38),
    ]:
        s.bass(t, duration, root, -9.5, 0.123, 0.48)
        s.horns(t - 0.043, duration - 0.23, brass, -14.75)
        s.harmony(t, duration, notes, -16.35, 0.292, 0.54)
    s.hit(42.515, -3.4)
    s.plate(42.527, -21.3, 0.6)
    s.hit(43.443, -8.6)
    s.drum(44.049, 98, -13.2, -0.42)
    s.hit(44.38, -8.9, 0)
    s.drum(44.68, 127, -10.9, 0.14)
    s.hit(45.015, -4.3)
    s.drum(45.311, 122, -14.4, -0.46)
    s.hit(45.942, -8.8, 0)
    s.drum(46.56, 86, -11.7, 0.37)
    s.drum(46.87, 120, -12.8, -0.45)
    s.hit(47.503, -6.8)
    s.hit(48.436, -9.5, 0)
    s.hit(49.044, -6.7)
    s.drum(49.665, 112, -12.2, -0.38)
    s.hit(50.014, -8.7)
    s.drum(50.96, 103, -13.9, 0.34)
    s.hit(51.888, -9.4, 0)
    s.hit(52.521, -11.5, 0)
    for t, note in [
        (42.51, 38),
        (43.41, 45),
        (44.02, 50),
        (44.37, 53),
        (44.99, 46),
        (45.95, 53),
        (46.58, 50),
        (47.49, 48),
        (48.43, 55),
        (49.043, 52),
        (49.966, 50),
        (50.96, 45),
        (51.87, 41),
    ]:
        s.bow(t, 0.64, note, -15.8, -0.36, 0.041, 0.32, 4)
        s.pluck(t + 0.02, note, -16.4, 0.38, 0.76)
    for t, length, note in [
        (42.34, 1.21, 62),
        (43.36, 0.73, 64),
        (43.94, 1.38, 65),
        (44.97, 2.36, 69),
        (47.19, 1.62, 67),
        (48.49, 1.93, 64),
        (50.08, 2.56, 65),
    ]:
        s.bow(t, length, note, -17.3, 0.55, 0.259, 0.39)
    s.reed(
        42.49,
        7.41,
        -10.6,
        -0.09,
        [
            (0, 57, 0.74, 0),
            (0.22, 62.06, 0.87, 0.11),
            (0.73, 62, 0.65, 0.28),
            (1.01, 64, 0.78, 0.085),
            (1.54, 65.02, 0.95, 0.12),
            (2.08, 67, 0.83, 0.117),
            (2.53, 69, 0.91, 0.095),
            (3.14, 69.03, 0.86, 0.29),
            (3.57, 70, 0.73, 0.085),
            (3.89, 68.99, 0.91, 0.072),
            (4.7, 69, 0.68, 0.33),
            (5.03, 67.04, 0.89, 0.108),
            (5.88, 66.94, 0.61, 0.5),
            (6.23, 65.06, 0.88, 0.082),
            (6.55, 64, 0.75, 0.143),
            (7.37, 61.97, 0.27, 0.25),
        ],
    )
    s.bass(52.29, 2.74, 31, -13.8, 0.35, 0.74)
    s.harmony(52.21, 2.95, (43, 50, 57, 59, 67), -18.7)
    s.halo(49.34, 5.63, 69, -20.7, 0.51)
    # The smaller frame drum answers the empty spaces in the broad accents.
    for t, f, db, pan in [
        (42.846, 157, -16.8, -0.43),
        (43.107, 190, -18.6, 0.37),
        (43.708, 168, -18.9, 0.2),
        (44.797, 192, -16.8, -0.51),
        (45.608, 166, -15.9, -0.34),
        (46.211, 173, -17.2, 0.46),
        (47.95, 126, -17.1, 0.41),
        (48.143, 191, -16.3, -0.18),
        (49.358, 152, -17.3, -0.27),
        (51.32, 159, -18.2, 0.49),
    ]:
        s.drum(t, f, db, pan)


def coda(s):
    s.hit(54.028, -14.5, 0)
    s.harmony(54.07, 3.29, (41, 48, 57, 62), -20.5, 0.88, 1.41)
    s.bass(54.02, 3.56, 29, -14.9, 0.41, 1.12)
    s.pluck(54.28, 62, -19.8, -0.4, 2.77, True)
    s.pluck(55.31, 69, -21.6, 0.38, 2.94, True)
    s.reed(
        54.71,
        5.82,
        -15.4,
        0.063,
        [
            (0, 69.04, 0.38, 0),
            (0.62, 69, 0.71, 0.32),
            (1.34, 65, 0.82, 0.17),
            (1.88, 64, 0.71, 0.083),
            (2.32, 65, 0.81, 0.112),
            (2.49, 64, 0.77, 0.077),
            (2.92, 62, 0.66, 0.121),
            (3.74, 62, 0.54, 0.48),
            (4.44, 57, 0.51, 0.24),
            (5.6, 56.95, 0.12, 0.66),
        ],
    )
    s.harmony(56.42, 4.36, (43, 50, 57), -21.3, 1.44, 1.72)
    s.bass(56.59, 4.05, 31, -17.8, 1.49, 1.41)
    s.halo(56.8, 6.42, 62, -25.4, 0.58)
    s.pluck(58.68, 50, -21, -0.37, 2.66)
    s.bass(59.71, 5.01, 26, -15.7, 0.91, 1.97)
    s.hit(60.037, -17)
    s.harmony(59.56, 5.25, (45, 50, 64), -21.3, 1.06, 1.72)
    s.pluck(60.22, 57, -22.4, 0.26, 3.25, True)
    s.pluck(61.41, 62, -20.2, -0.21, 3.32, True)
    s.halo(60.12, 4.78, 74, -24.8, 0.42)


def main():
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python src/show_music.py <destination.wav>")
    score = Stage()
    for cue in (prologue, launch, ascent, passage, coda):
        cue(score)
    pcm = score.master()
    wavfile.write(Path(sys.argv[1]), SR, pcm)


if __name__ == "__main__":
    main()
