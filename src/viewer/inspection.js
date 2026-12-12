import { clamp } from './flight.js'
import { attr, on, text, visible } from './dom.js'

// Preferred leader offsets in the 1440 × 810 assembly view. The ends follow live projections.
const pieces = [
  ['deck', '座舱', -145, -126, '前舱的左右舱窗可以独立开合。'],
  ['cap', '背盖', -149, -123, '背盖沿机身中线抬起，露出左右上翼的固定座。'],
  ['root', '翼根', 142, -135, '三组转轴分别控制后掠、扑动与扭转。'],
  ['skid', '滑橇', -196, 4, '支杆随两端枢轴伸缩，滑橇保持水平。'],
  ['tail', '尾梁', 210, -133, '尾梁沿机身轴向后移，两片尾翼可联动偏转。'],
  ['wing', '翼片', 155, 149, '翼片沿翼展逐渐弯曲，翼尖稍晚于翼根换向。'],
  ['ramp', '坡道', 152, 115, '尾部坡道绕横轴开合，收起落架时自动回收。'],
  ['optics', '观察器', -246, -2, '机鼻下方的观察器可左右各偏转 39°。'],
]
const rows = [0, 1, -1, 2, -2, 3, -3, 4, -4]
const directions = [1, -1, 0, 0.5, -0.5, 1.5, -1.5]
const count = String(pieces.length).padStart(2, '0')

export function createInspection(onFocus, request) {
  const $ = (s) => document.querySelector(s)
  const box = $('#tags'),
    info = $('#featureCaption'),
    home = $('#unfocus'),
    switcher = $('#labels')
  let labels = true,
    selected = null
  const intro = info.textContent
  const header = document.createElement('div')
  header.id = 'assemblyHead'
  header.innerHTML = '<h2>总成分解</h2><span>ASSEMBLY　/　<em>' + count + '</em></span>'
  $('#split').prepend(header)
  const indexText = header.querySelector('em')
  const note = document.createElement('div')
  note.id = 'assemblyCaption'
  info.before(note)
  note.append(info, home)
  info.setAttribute('aria-live', 'polite')
  const entries = pieces.map(([id, label, dx, dy, description], index) => {
    const b = document.createElement('button')
    const num = String(index + 1).padStart(2, '0')
    b.className = 'tag'
    b.setAttribute('aria-label', label + '特写')
    b.setAttribute('data-part', id)
    on(b, false)
    b.innerHTML =
      '<svg aria-hidden="true"><path/><g><circle r="3.5"/><circle r="9"/></g></svg>' +
      '<b>' +
      num +
      '</b><span>' +
      label +
      '</span>'
    box.append(b)
    b.onclick = () => focus(selected === id ? null : id)
    return {
      id,
      b,
      label,
      num,
      dx,
      dy,
      description,
      path: b.querySelector('path'),
      dot: b.querySelector('g'),
    }
  })

  function select(id) {
    selected = id
    const entry = entries.find((e) => e.id === id)
    visible(home, !!entry)
    note.toggleAttribute('data-selected', !!entry)
    box.toggleAttribute('data-focused', !!entry)
    text(indexText, entry ? entry.num + ' / ' + count : count)
    if (entry) info.innerHTML = '<strong>' + entry.label + '</strong>　' + entry.description
    else text(info, intro)
    for (const e of entries) on(e.b, e === entry)
  }
  function focus(id) {
    onFocus(id)
    select(id)
    request()
  }
  home.onclick = () => focus(null)
  switcher.onclick = () => {
    labels = !labels
    on(switcher, labels)
    request()
  }

  const occupied = []
  let layout
  function measure(width, height, large) {
    const compact = width < 720 || height < 430
    const tiny = width < 310 || height < 300
    const scale = large ? 1.12 : 1
    const w = tiny ? 36 : Math.round((compact ? 42 : clamp(width * 0.08, 104, 142)) * scale)
    const h = tiny ? 32 : Math.round((compact ? 36 : clamp(width * 0.0315, 38, 54)) * scale)
    box.toggleAttribute('data-compact', compact)
    box.style.setProperty('--tag-w', w + 'px')
    box.style.setProperty('--tag-h', h + 'px')
    // CSS reserves space for the mode menu, assembly heading and bottom controls.
    const style = document.defaultView.getComputedStyle(box)
    const minY = Math.min(height / 2, parseFloat(style.paddingTop) + h / 2)
    const maxY = Math.max(minY, height - parseFloat(style.paddingBottom) - h / 2)
    const minX = w / 2 + (compact ? 8 : 16)
    layout = {
      width,
      height,
      large,
      selected,
      w,
      h,
      minX,
      maxX: width - minX,
      minY,
      maxY,
      sx: clamp(width / 1440, 0.38, 1.5),
      sy: clamp(height / 810, 0.52, 1.5),
    }
    for (const entry of entries) entry.cx = null
  }

  function crowded(x, y, points) {
    const { w, h } = layout
    for (const other of occupied) {
      if (Math.abs(x - other.cx) < w + 8 && Math.abs(y - other.cy) < h + 6) return true
    }
    for (const { id } of entries) {
      const p = points[id]
      if (!p.inside || (selected && id !== selected)) continue
      if (Math.abs(x - p.x) < w / 2 + 6 && Math.abs(y - p.y) < h / 2 + 6) return true
    }
    return false
  }

  function place(entry, points) {
    const { w, h, minX, maxX, minY, maxY, sx, sy } = layout
    const { x, y } = points[entry.id]
    const baseY = clamp(y + entry.dy * sy, minY, maxY)
    // Try the opposite side before stacking further away from the part.
    for (const row of rows) {
      const cy = Math.round(clamp(baseY + row * (h + 7), minY, maxY))
      for (const dir of directions) {
        const cx = Math.round(clamp(x + dir * entry.dx * sx, minX, maxX))
        if (crowded(cx, cy, points)) continue
        if (cx !== entry.cx || cy !== entry.cy) {
          entry.cx = cx
          entry.cy = cy
          entry.b.style.transform = 'translate3d(' + cx + 'px,' + cy + 'px,0) translate(-50%,-50%)'
        }
        const dx = Math.round(x - cx),
          dy = Math.round(y - cy)
        const side = Math.sign(dx)
        const start =
          Math.abs(dx) > w / 2 + 6
            ? 'M' + (side * w) / 2 + ' 0 H' + side * Math.min(w / 2 + 20, Math.abs(dx) - 3)
            : 'M0 ' + (Math.sign(dy) * h) / 2
        attr(entry.path, 'd', start + ' L' + dx + ' ' + dy)
        attr(entry.dot, 'transform', 'translate(' + dx + ' ' + dy + ')')
        occupied.push(entry)
        return true
      }
    }
    return false
  }

  function update(active, amount, frame) {
    if (selected && (!active || amount < 0.1)) focus(null)
    // A view reset already changed the camera. Only synchronize the controls here.
    else if (frame && frame.focusId !== selected) select(frame.focusId)
    const shown = active && labels && amount >= 0.24 && !!frame
    visible(box, shown)
    if (!shown) return
    const { width, height, points } = frame
    const large = document.body.hasAttribute('data-large')
    if (
      !layout ||
      layout.width !== width ||
      layout.height !== height ||
      layout.large !== large ||
      layout.selected !== selected
    ) {
      measure(width, height, large)
    }
    occupied.length = 0
    for (const entry of entries) {
      const p = points[entry.id]
      const show =
        (!selected || entry.id === selected) && p.inside && p.x >= 2 && p.x <= width - 2 && p.y < height
      visible(entry.b, show && place(entry, points))
    }
  }
  return {
    focus,
    update,
    get labels() {
      return labels
    },
  }
}
