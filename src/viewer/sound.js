// Every source is synthesised locally. Slow motion stretches the wing pulse
// independently of the audio device and display refresh rates.
const limit = (x) => Math.min(1, Math.max(0, x))

function engine(ctx) {
  const master = ctx.createGain()
  master.gain.value = 0.65
  const gate = ctx.createGain()
  gate.gain.value = 0
  let renewAt = 0
  const transients = new Set()
  const canopy = ctx.createBiquadFilter()
  canopy.type = 'lowpass'
  canopy.frequency.value = 11000
  canopy.Q.value = 0.35
  const compressor = ctx.createDynamicsCompressor()
  compressor.threshold.value = -11
  compressor.ratio.value = 4
  compressor.knee.value = 8
  compressor.attack.value = 0.003
  compressor.release.value = 0.19
  canopy.connect(master).connect(compressor).connect(gate).connect(ctx.destination)

  // Web Audio runs independently of requestAnimationFrame. On every lease renewal,
  // schedule silence in the audio clock so an idle or stalled view cannot hold a tone.
  function wake() {
    const now = ctx.currentTime
    if (now < renewAt) return
    gate.gain.cancelScheduledValues(now)
    gate.gain.setTargetAtTime(1, now, 0.022)
    gate.gain.setTargetAtTime(0, now + 0.34, 0.018)
    renewAt = now + 0.095
  }
  function oneShot(source, start, end, offset) {
    transients.add(source)
    source.onended = () => {
      transients.delete(source)
      source.disconnect()
    }
    if (offset === undefined) source.start(start)
    else source.start(start, offset)
    source.stop(end)
  }

  // One loop at different offsets supplies independent wind / wash / actuator noise.
  const noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 2.83), ctx.sampleRate)
  const samples = noise.getChannelData(0)
  let seed = 481
  for (let i = 0; i < samples.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0
    samples[i] = (seed >>> 0) / 2147483648 - 1
  }
  const last = new WeakMap()
  function smooth(param, target, seconds = 0.055) {
    if (last.get(param) === target) return
    last.set(param, target)
    param.setTargetAtTime(target, ctx.currentTime, seconds)
  }
  function channel(pan) {
    const level = ctx.createGain()
    level.gain.value = 0
    const position = ctx.createStereoPanner()
    position.pan.value = pan
    level.connect(position).connect(canopy)
    return level
  }
  function resonator(hz, q) {
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = hz
    filter.Q.value = q
    return filter
  }
  function breath(offset, hz, q, pan) {
    const source = ctx.createBufferSource()
    source.buffer = noise
    source.loop = true
    const filter = resonator(hz, q)
    const out = channel(pan)
    const gate = ctx.createGain()
    source.connect(filter).connect(gate).connect(out)
    source.start(0, offset)
    return { out: out.gain, freq: filter.frequency, gate: gate.gain }
  }
  function tone(partials, phi, pan) {
    const source = ctx.createOscillator()
    const real = new Float32Array(partials.length)
    const imag = new Float32Array(partials.length)
    for (let i = 1; i < partials.length; i++) {
      real[i] = partials[i] * Math.sin(phi * i)
      imag[i] = partials[i] * Math.cos(phi * i)
    }
    source.setPeriodicWave(ctx.createPeriodicWave(real, imag))
    const out = channel(pan)
    source.connect(out)
    source.start()
    return { freq: source.frequency, out: out.gain }
  }
  const spool = tone([0, 1, 0.14, 0.4, 0.063, 0.08, 0.016], 0, 0)
  const whine = tone([0, 1, 0.21, 0.36, 0.018, 0.031], 0.2, -0.17)
  const air = breath(0.137, 1350, 0.75, 0.25)
  const skid = breath(0.819, 872, 0.92, 0)
  const hydraulic = tone([0, 1, 0.36, 0.23, 0.067, 0.16], 0, 0)
  const wings = [-1, 1].map((side) => {
    const phi = side * 0.22
    const pulse = tone(
      [0, 0.045, 0.37, 0.52, 0.85, 0.18, 0.28, 0.115, 0.46, 0.13, 0.057, 0.087, 0.049],
      phi,
      side * 0.42,
    )
    const wash = breath(side < 0 ? 0.55 : 1.786, 245, 0.75, side * 0.67)
    const foil = breath(side < 0 ? 1.44 : 2.227, 1230, 0.94, side * 0.84)
    // An accented downstroke and a quieter return keep the beat at the actual
    // wing frequency. The foil hiss and deeper wash share one audio-rate clock.
    const weights = [0, 0.87, 0.57, 0.31, 0.18, 0.09]
    const lfo = ctx.createOscillator()
    lfo.setPeriodicWave(
      ctx.createPeriodicWave(
        Float32Array.from(weights, (a, i) => a * Math.cos(i * phi)),
        Float32Array.from(weights, (a, i) => a * Math.sin(i * phi)),
      ),
    )
    const depth = ctx.createGain()
    depth.gain.value = 0.56
    wash.gate.value = 0.43
    foil.gate.value = 0.32
    lfo.connect(depth)
    depth.connect(wash.gate)
    depth.connect(foil.gate)
    lfo.start()
    return { pulse, wash, foil, side, lfo: lfo.frequency }
  })

  // Decaying impact and a brief high-frequency component for a lock engaging.
  function latch(pan, power, opening) {
    const t = ctx.currentTime
    const body = ctx.createOscillator()
    const metal = ctx.createBufferSource()
    const envelope = channel(pan)
    const high = resonator(opening ? 1940 : 1040, 1.3)
    metal.buffer = noise
    body.frequency.setValueAtTime(opening ? 218 : 152, t)
    body.frequency.exponentialRampToValueAtTime(61, t + 0.12)
    body.connect(envelope)
    metal.connect(high).connect(envelope)
    envelope.gain.setValueAtTime(0.0001, t)
    envelope.gain.exponentialRampToValueAtTime(0.133 * power, t + 0.004)
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + 0.226)
    oneShot(body, t, t + 0.242)
    oneShot(metal, t + 0.011, t + 0.153, 0.465)
  }
  function chime(finish) {
    const notes = finish ? [587.33, 739.99, 880, 1174.66] : [587.33, 880]
    const duration = finish ? 0.29 : 0.16
    for (let i = 0; i < notes.length; i++) {
      const t = ctx.currentTime + i * (finish ? 0.087 : 0.063)
      const level = channel((i % 2 ? 1 : -1) * 0.13)
      level.gain.setValueAtTime(0.0001, t)
      level.gain.exponentialRampToValueAtTime(0.106, t + 0.006)
      level.gain.exponentialRampToValueAtTime(0.0001, t + duration)
      const note = ctx.createOscillator()
      note.frequency.value = notes[i]
      note.connect(level)
      oneShot(note, t, t + duration + 0.006)
    }
  }
  function volume(value) {
    smooth(master.gain, value, 0.021)
  }
  let initialized = false,
    previousPower = false
  const driveNames = ['hatchL', 'hatchR', 'gear', 'ramp', 'spread']
  const positions = new Float32Array(driveNames.length)
  const moving = new Uint8Array(driveNames.length)
  function update(state, dt, inside) {
    wake()
    const powered = !!state.powered
    const thrust = limit(state.thrust)
    const hz = Math.max(0, state.hz)
    const spin = limit(hz / 24)
    // The ground-speed display stays horizontal. Air rushing past the
    // canopy also responds to the vertical component during a dive.
    const travel = limit(Math.hypot(state.speed, state.vy) / 84)
    const plunge = limit((-state.vy - 17) / 46)
    const flare = state.stage === 'recovering' ? spin : 0
    const ground = 1 - limit(state.agl / 25)
    const flyby = ground * travel
    const strength = limit((powered ? 0.36 : 0) + spin * 0.65)
    const drift = Math.sin((state.t || 0) * 2.12) * 0.028 + Math.sin((state.t || 0) * 5.82) * 0.014
    const amplitude = limit((state.amplitude ?? 6) / 6)
    const span = limit(state.spread)
    const load = Math.sqrt(spin) * span * (0.32 + 0.68 * amplitude)
    const damp = inside ? 0.79 : 1
    const slow = state.slow ? 0.05 : 1
    let effort = 0
    for (let i = 0; i < driveNames.length; i++) {
      const position = state[driveNames[i]]
      const change = position - positions[i]
      positions[i] = position
      if (!initialized || Math.abs(change) > 0.23) {
        moving[i] = 0
        continue
      }
      const velocity = Math.abs(change) / Math.max(dt, 0.005)
      if (velocity > 0.008) {
        effort = Math.max(effort, limit(velocity * 1.42))
        moving[i] = 1
      }
      if (moving[i] && (position > 0.998 || position < 0.002)) {
        latch(i === 0 ? -0.55 : i === 1 ? 0.55 : 0, i < 2 ? 0.53 : 1, position > 0.5)
        moving[i] = 0
      }
    }
    if (initialized && previousPower !== powered) latch(0, 0.76, powered)
    previousPower = powered
    initialized = true
    smooth(canopy.frequency, inside ? 1850 : 9800, 0.14)
    smooth(spool.freq, 28 + spin * 28 + thrust * 11 + drift * 12, 0.19)
    smooth(spool.out, 0.151 * strength * damp, 0.142)
    smooth(whine.freq, 131 + spin * 239 + thrust * 98 + drift * 43, 0.159)
    smooth(whine.out, strength * (0.008 + 0.011 * thrust) * damp, 0.131)
    smooth(air.freq, 363 + travel * 1387 + flyby * 361 + plunge * 1190, 0.101)
    smooth(air.out, (0.281 * travel + 0.027 * spin + 0.179 * flyby + 0.19 * plunge) * damp, 0.088)
    smooth(hydraulic.freq, 134 + effort * 143, 0.075)
    smooth(hydraulic.out, effort * 0.034, 0.036)
    smooth(skid.freq, 768 + effort * 624)
    smooth(skid.out, 0.31 * effort, 0.026)
    for (const { pulse, wash, foil, lfo, side } of wings) {
      const wingLoad = load * damp * (1 + side * (0.14 * state.roll + drift))
      smooth(lfo, hz * slow, 0.015)
      smooth(pulse.freq, Math.max(4.5, hz * slow), 0.015)
      smooth(pulse.out, 0.131 * wingLoad * (state.slow ? 0.23 : 1), 0.032)
      smooth(wash.freq, 117 + thrust * 177 + spin * 81)
      smooth(wash.out, wingLoad * (0.682 + 0.713 * ground + 0.149 * thrust + 0.33 * flare), 0.03)
      smooth(foil.freq, 649 + spin * 910 + travel * 371 + side * 108)
      smooth(foil.out, wingLoad * (0.123 + 0.081 * travel + 0.097 * flyby + 0.075 * flare), 0.024)
    }
  }
  function mute() {
    initialized = false
    renewAt = 0
    const now = ctx.currentTime
    gate.gain.cancelScheduledValues(now)
    gate.gain.setTargetAtTime(0, now, 0.007)
    for (const source of transients) source.stop(now + 0.027)
    transients.clear()
  }
  return { mute, update, volume, chime }
}

export function createSound() {
  let ctx = null,
    synth = null,
    enabled = false,
    release = 0
  let paused = false,
    blurred = false,
    hidden = false,
    level = 0.65
  const audible = () => enabled && !paused && !blurred && !hidden && level > 0
  function silence() {
    synth?.mute()
  }
  // Until the user's gesture no sources, contexts or global listeners exist.
  function toggle(on) {
    if (on && !ctx) {
      const Context = globalThis.AudioContext || globalThis.webkitAudioContext
      if (!Context) return false
      ctx = new Context({ latencyHint: 'interactive' })
      synth = engine(ctx)
      synth.volume(level)
      hidden = document.hidden
      document.addEventListener('visibilitychange', () => {
        hidden = document.hidden
        if (hidden) silence()
      })
      globalThis.addEventListener('blur', () => {
        blurred = true
        silence()
      })
      globalThis.addEventListener('focus', () => {
        blurred = false
      })
      globalThis.addEventListener('pagehide', () => {
        hidden = true
        silence()
      })
      globalThis.addEventListener('pageshow', () => {
        hidden = document.hidden
      })
    }
    enabled = !!on
    clearTimeout(release)
    if (enabled && ctx.state !== 'running')
      ctx.resume().catch(() => {
        enabled = false
      })
    if (!enabled && synth) {
      silence()
      // Allow the release before suspending. A quick double-toggle cancels this.
      release = setTimeout(() => {
        if (!enabled && ctx.state === 'running') ctx.suspend()
      }, 120)
    }
    return enabled
  }
  function volume(n) {
    if (Number.isFinite(n)) level = limit(n)
    synth?.volume(level)
    if (level === 0) silence()
    return level
  }
  function chime(finish = false) {
    if (audible()) synth.chime(finish)
  }
  function update(state, dt, interior) {
    const stop = !!state.paused
    if (stop && !paused) silence()
    paused = stop
    if (audible()) synth.update(state, dt, interior)
  }
  return { toggle, update, volume, chime }
}
