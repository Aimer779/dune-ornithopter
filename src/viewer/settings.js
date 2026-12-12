import { $, all, on, text, attr, visible, flag } from './dom.js'

export function createSettings({ host, viewport, setVolume, request }) {
  let quality = 1,
    preferred = -1,
    autoScale = 1,
    blur = 1,
    cap = 0,
    bad = 0,
    good = 0
  const panel = $('#preferences')
  const switches = {
    instruments: 'data-instruments',
    cabinHud: 'data-cabin-hud',
    large: 'data-large',
    contrast: 'data-contrast',
    reduce: 'data-reduce',
    showFps: 'data-fps',
    stable: 'data-stable',
  }
  const options = {}
  function apply(name, active) {
    options[name] = active
    flag(document.body, switches[name], active)
    on($('#' + name), active)
  }
  for (const name of Object.keys(switches)) {
    $('#' + name).onclick = () => {
      apply(name, !options[name])
      persist()
      request()
    }
  }
  function slider(id, output, update) {
    const slider = $(id)
    slider.oninput = () => {
      const value = Number(slider.value)
      update(value / 100)
      text(output, value + '%')
      slider.style.setProperty('--amount', (value / +slider.max) * 100 + '%')
      request()
    }
    slider.oninput()
  }

  slider('#blur', '#blurValue', (n) => {
    blur = n
  })
  slider('#volumeLevel', '#volumeValue', setVolume)

  function resize() {
    const width = host.clientWidth,
      height = host.clientHeight
    if (width < 1 || height < 1) return
    const ratio =
      Math.min(
        Math.sqrt([1120000, 2180000, 3850000][quality] / (width * height)),
        devicePixelRatio * (quality === 2 ? 1.14 : 1),
      ) * (preferred < 0 ? autoScale : 1)

    const pixels = viewport(width, height, Math.max(0.26, ratio))
    text('#pixels', pixels.width + ' × ' + pixels.height + '   /   ' + ['流畅', '均衡', '精细'][quality])
    request()
  }
  function adapt(frameRate) {
    if (preferred >= 0) return
    bad = frameRate < (cap === 30 ? 24 : 47) ? bad + 1 : 0
    good = frameRate > (cap === 30 ? 28 : 57) ? good + 1 : 0
    if (bad >= 2 && (quality > 0 || autoScale > 0.7)) {
      if (quality > 0) quality--
      else autoScale = Math.max(0.69, autoScale - 0.14)
      bad = good = 0
      resize()
    } else if (good >= (frameRate > 93 ? 3 : 8) && quality < 1) {
      if (autoScale < 0.99) autoScale = Math.min(1, autoScale + 0.14)
      else quality = 1
      bad = good = 0
      resize()
    }
  }
  function qualityMode(n) {
    preferred = n
    quality = n === -1 ? 1 : n
    bad = good = 0
    autoScale = 1
    all('[data-q]').forEach((b) => on(b, +b.dataset.q === n))
    resize()
  }

  function frameLimit(n) {
    cap = n
    bad = good = 0
    all('[data-cap]').forEach((b) => on(b, +b.dataset.cap === n))
    request()
  }
  const optionsKey = 'atreides:flight-options:1'
  function persist() {
    try {
      const volume = Number($('#volumeLevel').value)
      localStorage.setItem(optionsKey, JSON.stringify({ preferred, cap, volume, blur, ...options }))
    } catch {
      /* Private browsing may disallow persistence for file URLs. */
    }
  }
  function loadSettings() {
    let stored = {}
    try {
      stored = JSON.parse(localStorage.getItem(optionsKey)) || {}
    } catch {}
    for (const name of Object.keys(switches)) apply(name, stored[name] === true)
    frameLimit([60, 30].includes(stored.cap) ? stored.cap : 0)
    qualityMode([0, 1, 2].includes(stored.preferred) ? stored.preferred : -1)
    for (const [id, value] of [
      ['#blur', stored.blur * 100],
      ['#volumeLevel', stored.volume],
    ]) {
      const input = $(id)
      if (Number.isFinite(value)) {
        input.value = value
        input.oninput()
      }
      input.onchange = persist
    }
  }
  all('[data-q]').forEach(
    (b) =>
      (b.onclick = () => {
        qualityMode(+b.dataset.q)
        persist()
      }),
  )
  all('[data-cap]').forEach(
    (b) =>
      (b.onclick = () => {
        frameLimit(+b.dataset.cap)
        persist()
      }),
  )

  function show(open) {
    visible(panel, open)
    flag($('#pauseBox'), 'data-settings', open)
    if (open) {
      panel.scrollTop = 0
      $('#closeSettings').focus({ preventScroll: true })
    }
    attr($('#settings'), 'aria-expanded', open)
  }
  $('#settings').onclick = () => show(panel.hidden)
  $('#closeSettings').onclick = () => {
    show(false)
    $('#settings').focus({ preventScroll: true })
  }
  return {
    resize,
    adapt,
    loadSettings,
    close: () => show(false),
    get open() {
      return !panel.hidden
    },
    get stable() {
      return options.stable
    },
    get quality() {
      return quality
    },
    get cap() {
      return cap
    },
    get blur() {
      return blur
    },
  }
}
