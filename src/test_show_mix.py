"""Propagation regressions at the two cuts to the ground camera."""

import unittest

import numpy as np

from show_mix import TAU, at_microphone, timeline, window


class Propagation(unittest.TestCase):
    def test_transition_between_equal_waveforms_produces_no_chirp(self):
        t = timeline(2)
        pulse = np.sin(TAU * 25 * t)
        delayed_by_17_cycles = t + 17 / 25
        fade = window(t, 1, 1.6, 0.124)
        heard = at_microphone(pulse, t, delayed_by_17_cycles, fade)
        np.testing.assert_allclose(heard, pulse, atol=1e-11)

    def test_moving_source_changes_pitch_at_the_observer(self):
        t = timeline(2)
        wave = np.sin(TAU * 28 * t)
        for v in (-60, 60):
            with self.subTest(radial_velocity=v):
                arrival = t + (160 + v * t) / 343
                heard = at_microphone(wave, t, arrival, 1.0)
                inside = (t > 0.55) & (t < 1.98)
                emission = (t[inside] - 160 / 343) / (1 + v / 343)
                expected = np.sin(TAU * 28 * emission)
                np.testing.assert_allclose(heard[inside], expected, atol=2e-6)


if __name__ == "__main__":
    unittest.main()
