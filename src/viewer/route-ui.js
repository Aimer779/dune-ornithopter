import { clamp } from './flight.js'
import { $, text, visible, attr, flag } from './dom.js'
import { checkpoints, radius } from './course.js'

export function clock(t) {
  const n = Math.max(0, Math.round(t * 100))
  return (
    String(Math.floor(n / 6000)).padStart(2, '0') +
    ':' +
    String(Math.floor(n / 100) % 60).padStart(2, '0') +
    '.' +
    String(n % 100).padStart(2, '0')
  )
}

const number = (i) => String(i).padStart(2, '0')

export function gapText(delta, full = false) {
  if (delta === null) return ''
  const hundredths = Math.round(Math.abs(delta) * 100)
  if (!hundredths) return '与本次最佳持平'
  return (
    (full ? '对比此前最佳　' : '') + (delta < 0 ? '领先 ' : '落后 ') + (hundredths / 100).toFixed(2) + ' 秒'
  )
}

// All coordinates are CSS pixels. Projection runs every draw, so measure
// the fixed HUD only when its layout changes.
export function gateLabel(point, bounds) {
  const { width, height, behind, left } = point
  const gap = Math.min(width / 2, bounds.half + 14)
  const edge = behind || point.x < gap || point.x > width - gap
  const px = edge ? (left ? gap : width - gap) : point.x
  let top = bounds.height + 12
  for (const r of bounds.top) {
    if (px + gap > r.left && px - gap < r.right) top = Math.max(top, r.bottom + bounds.height + 9)
  }
  let py = clamp(behind ? height * 0.45 : point.y, Math.min(height * 0.58, top), height * 0.69)
  for (const r of bounds.sides) {
    if (px + gap > r.left && px - gap < r.right && py > r.top - 6 && py - bounds.height < r.bottom + 6)
      py = r.top - 6 >= top ? r.top - 6 : Math.min(height - bounds.height, r.bottom + bounds.height + 6)
  }
  return { x: Math.round(px), y: Math.round(py), edge: edge ? (left ? 'left' : 'right') : '' }
}

function watchInstruments(target) {
  const bounds = { half: 79, height: 52, top: [], sides: [] }
  const top = [$('#compass'), $('#trial .progress'), $('#trial .timing'), $('#pauseFlight')]
  const sides = [$('#speedScale'), $('#altScale')]
  const measure = (elements) =>
    elements.map((el) => el.getBoundingClientRect()).filter((rect) => rect.width && rect.height)
  const observer = new ResizeObserver(() => {
    if (target.hidden || !target.offsetWidth) return
    bounds.half = target.offsetWidth / 2
    bounds.height = target.offsetHeight
    bounds.top = measure(top)
    bounds.sides = measure(sides)
  })
  for (const el of [target, ...top, ...sides, $('#trial')]) observer.observe(el)
  return bounds
}
export function createRoute() {
  const make = (parent, tag) => checkpoints.map(() => $(parent).appendChild(document.createElement(tag)))
  const markers = make('#segments', 'i'),
    review = make('#gateReview', 'span')
  const counter = $('#gates'),
    timer = $('#elapsed'),
    target = $('#target'),
    out = $('#finish')
  const mark = target.querySelector('span'),
    gateNumber = target.querySelector('b'),
    note = $('#passNote')
  const total = checkpoints.length
  const bounds = watchInstruments(target)
  let updateDistance = true
  let feedback,
    previousPosition = ''
  function clear() {
    if (feedback) {
      feedback.onfinish = null
      feedback.cancel()
    }
    feedback = null
    text(note, '')
  }
  function update(run) {
    // Distance shares the race clock cadence. Position still follows every rendered frame.
    updateDistance = true
    text(timer, clock(run.time + run.fault))
  }
  function setActive(run) {
    clear()
    const complete = run?.state === 'complete'
    visible($('#trial'), run && !complete)
    visible(target, run && !complete)
    visible(out, complete)
    if (!run) return
    markers.forEach((m, i) => {
      const status = i === run.count ? 'next' : i < run.count ? (run.results[i] ? 'hit' : 'miss') : ''
      if (m.className !== status) m.className = status
      if (complete) {
        const hit = run.results[i]
        review[i].className = hit ? 'hit' : 'miss'
        text(review[i], number(i + 1))
        attr(review[i], 'aria-label', number(i + 1) + (hit ? ' 通过' : ' 漏过'))
      }
    })
    text(counter, number(run.count) + ' / ' + total)
    text('#gateLabel', run.hits === run.count ? '已通过' : '已飞越')
    text('#penalties', '罚时 ' + run.fault + ' 秒')
    flag($('#penalties'), 'data-fault', run.fault)
    text('#best', run.best ? '最佳　' + clock(run.best) : '12 道航门')
    update(run)
    if (!complete) {
      text(gateNumber, number(run.count + 1))
      flag(target, 'data-end', run.count === total - 1)
      return
    }
    text('#result', clock(run.time + run.fault))
    text(
      '#breakdown',
      '通过 ' + run.hits + ' / ' + total + '　·　用时 ' + clock(run.time) + '　·　罚时 ' + run.fault + ' 秒',
    )
    text('#record', run.record ? '个人最佳成绩' : '个人最佳　' + clock(run.best))
    const comparison = $('#comparison')
    visible(comparison, run.delta !== null)
    text(comparison, gapText(run.delta, true))
  }
  function notify(event) {
    clear()
    const miss = event.type === 'missed'
    const label =
      (miss ? '错过 ' : '通过 ') +
      number(event.gate) +
      ' / ' +
      total +
      (miss ? '　+' + event.penalty + ' 秒' : '')
    const gap = gapText(event.delta)
    text(note, label + (gap ? '　·　' + gap : ''))
    flag(note, 'data-miss', miss)
    const reduce =
      document.body.hasAttribute('data-reduce') || matchMedia('(prefers-reduced-motion:reduce)').matches
    const position = 'translate(-50%,0)'
    const first = reduce ? position : 'translate(-50%,8px)'
    feedback = note.animate(
      [
        { opacity: 0, transform: first },
        { opacity: 1, offset: 0.11, transform: position },
        { opacity: 1, offset: 0.79, transform: position },
        { opacity: 0, transform: position },
      ],
      { duration: gap || miss ? 1900 : 1230 },
    )
    feedback.onfinish = clear
  }
  function project(run, pose, point) {
    const next = checkpoints[run.count]
    if (!next) return
    const pos = gateLabel(point, bounds)
    const transform = 'translate3d(' + pos.x + 'px,' + pos.y + 'px,0) translate(-50%,-100%)'
    if (transform !== previousPosition) {
      previousPosition = transform
      target.style.transform = transform
    }
    attr(target, 'data-edge', pos.edge)
    if (updateDistance) {
      updateDistance = false
      const [x, y, z] = next
      const distance = Math.hypot(x - pose.x, y - pose.y, z - pose.z)
      const offset = Math.abs(y - pose.y) > radius * 0.68 ? (y > pose.y ? ' ↑' : ' ↓') : ''
      text(mark, Math.round(distance) + ' m' + offset)
    }
  }
  return { setActive, update, notify, project, clear }
}
