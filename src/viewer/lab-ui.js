import { $, all, attr, use, on, text, visible } from './dom.js'
import { wingIds } from './lab.js'
import { clamp, tau } from './flight.js'

const params = {
  hz: ['振翅频率', 0, 32, 0.1, 'Hz'],
  amplitude: ['振幅', 0, 9, 0.1, '°'],
  spread: ['展翼程度', 0, 100, 1, '%', 0.01],
  phaseLag: ['前后相位差', 0, 180, 1, '°', Math.PI / 180],
  twist: ['翼面扭转', 0, 20, 0.1, '°'],
  hatchL: ['左舱窗', 0, 100, 1, '%', 0.01],
  hatchR: ['右舱窗', 0, 100, 1, '%', 0.01],
  gear: ['起落架', 0, 100, 1, '%', 0.01],
  ramp: ['登机坡道', 0, 100, 1, '%', 0.01],
  gimbal: ['观察器转向', -39, 39, 1, '°', 1 / 39],
  vector: ['尾部翼片', -17, 17, 1, '°', 1 / 17],
  explode: ['分解距离', 0, 100, 1, '%', 0.01],
}

// Display units and the range's step are shared by typing, dragging and playback.
// Keep incomplete edits (e.g. "-" or "2.") intact during synchronous HUD refreshes.
export function bindLabInput(range, number, output, suffix, send) {
  const min = +range.min,
    max = +range.max,
    digits = +range.step < 1 ? 1 : 0
  const scale = 10 ** digits
  const snap = (n) => Math.round(clamp(n, min, max) * scale) / scale
  let current,
    initial,
    editing = false
  function sync(value) {
    const n = snap(value)
    if (current === n) return
    current = n
    range.value = n
    range.style.setProperty('--amount', ((n - min) / (max - min)) * 100 + '%')
    const display = n.toFixed(digits)
    if (!editing) number.value = display
    text(output, display + suffix)
  }
  range.oninput = () => send(+range.value)
  number.onfocus = () => {
    initial = current
    number.select()
  }
  number.oninput = () => {
    editing = true
    const n = number.valueAsNumber
    if (Number.isFinite(n) && n >= min && n <= max) send(snap(n))
  }
  number.onblur = () => {
    if (!editing) return
    editing = false
    const n = number.valueAsNumber
    if (Number.isFinite(n) && snap(n) !== current) send(snap(n))
    number.value = current.toFixed(digits)
  }
  number.onkeydown = (event) => {
    if (event.isComposing || (event.key !== 'Escape' && event.key !== 'Enter')) return
    event.preventDefault()
    event.stopPropagation()
    if (event.key === 'Escape' && editing) number.value = initial
    number.blur()
  }
  return sync
}

function attachNumber(id, range, output, unit, send) {
  const entry = document.createElement('label')
  entry.className = 'lab-number'
  entry.innerHTML = '<input type="number" inputmode="decimal" enterkeyhint="done"><span>' + unit + '</span>'
  const number = entry.firstElementChild
  number.id = 'number-' + id
  // Some mobile decimal keypads omit the minus key needed for signed angles.
  if (+range.min < 0) number.inputMode = 'text'
  number.setAttribute('aria-label', range.getAttribute('aria-label') + '数值（' + unit + '）')
  for (const key of ['min', 'max', 'step']) number[key] = range[key]
  output.hidden = true
  output.after(entry)
  return bindLabInput(range, number, output, id === 'phase' ? unit : ' ' + unit, send)
}

export function createLabControls({ send, chooseView, resize }) {
  const fields = []
  const fold = $('#labFold')
  const panelEl = $('#lab')
  let previousPanel
  function setFolded(folded) {
    const changed = document.body.hasAttribute('data-folded') !== folded
    document.body.toggleAttribute('data-folded', folded)
    attr(fold, 'aria-expanded', !folded)
    text(fold, folded ? '展开面板' : '收起面板')
    if (changed) resize()
  }
  attr(fold, 'aria-controls', 'lab')
  fold.onclick = () => setFolded(!document.body.hasAttribute('data-folded'))
  function sync({ lab, pose, userPaused }, labView) {
    if (!lab) return
    const { panel, targets, cycling } = lab
    if (panel !== previousPanel) {
      panelEl.scrollTop = 0
      attr(document.body, 'data-lab', panel)
      all('.labpane').forEach((p) => visible(p, p.id === panel))
      all('[data-panel]').forEach((b) => on(b, b.dataset.panel === panel))
      previousPanel = panel
      setFolded(panel === 'split')
    }
    for (const field of fields) field.sync(targets[field.name] / field.mul)
    $('#which').value = pose.selectedWing
    text('#cycle', cycling ? '停止联动' : '联动演示')
    visible($('#labPlay'), panel === 'foil')
    visible($('#phaseBlock'), panel === 'foil' && userPaused)
    if (userPaused) syncPhase((pose.phase / tau) * 360)
    on($('#labSlow'), pose.slow)
    on($('#labWire'), pose.wire)
    use($('#labPlay'), userPaused ? 'start' : 'pause')
    text('#labPlay span', userPaused ? '继续运动' : '暂停振翅')
    text('#disassemble', targets.explode > 0.5 ? '合拢总成' : '展开总成')
    all('[data-view]').forEach((b) => on(b, b.dataset.view === labView))
  }

  all('[data-controls]').forEach((container) => {
    for (const name of container.dataset.controls.split(' ')) {
      const [title, min, max, step, unit, mul = 1] = params[name]
      const row = document.createElement('div')
      row.className = 'range'
      row.innerHTML =
        `<div><label for="range-${name}">${title}</label><output id="value-${name}"></output></div>` +
        `<input id="range-${name}" type="range" aria-label="${title}" min="${min}" max="${max}" step="${step}">`
      const range = row.querySelector('input')
      const sync = attachNumber(name, range, row.querySelector('output'), unit, (value) =>
        send({ type: 'adjust', name, value: value * mul }),
      )
      fields.push({ name, mul, sync })
      container.appendChild(row)
    }
  })
  const syncPhase = attachNumber('phase', $('#phase'), $('#phaseValue'), '°', (value) =>
    send({ type: 'phase', value }),
  )
  for (const id of wingIds) {
    const label =
      (id[0] === 'L' ? '左' : '右') + (id[1] === 'U' ? '上' : '下') + (id[2] === '1' ? '前翼' : '后翼')
    $('#which').add(new Option(label + '　' + id, id))
  }

  $('#which').onchange = (e) => {
    send({ type: 'selectWing', id: e.target.value })
    e.target.blur()
  }
  $('#phaseMinus').onclick = () => send({ type: 'stepPhase', value: -1 })
  $('#phasePlus').onclick = () => send({ type: 'stepPhase', value: 1 })

  for (const [selector, type] of Object.entries({
    '#cycle': 'cycle',
    '#labReset': 'labReset',
    '#labWire': 'wire',
    '#labSlow': 'slow',
    '#labPlay': 'pause',
    '#disassemble': 'disassemble',
  }))
    $(selector).onclick = () => send({ type })
  all('[data-panel]').forEach((b) => (b.onclick = () => send({ type: 'labPanel', panel: b.dataset.panel })))
  all('[data-view]').forEach((b) => (b.onclick = () => chooseView(b.dataset.view)))
  return { sync }
}
