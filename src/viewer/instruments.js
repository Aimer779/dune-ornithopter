import { $, attr, text, visible } from './dom.js'
import { clamp, tau } from './flight.js'

const ns = 'http://www.w3.org/2000/svg'
const degrees = 360 / tau
const fixed = (n) => String(n).padStart(3, '0')
function svg(parent, name, attrs) {
  const el = document.createElementNS(ns, name)
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, value)
  parent.appendChild(el)
  return el
}
export const bearing = (yaw) => (360 - (Math.round(yaw * degrees) % 360)) % 360
// The aircraft faces -X at north. Bring the relative bearing across 0° by
// the short arc, even when the pad is just outside the visible tape.
export function relativeHome(x, z, yaw) {
  const angle = Math.atan2(z, x) + yaw
  return Math.atan2(Math.sin(angle), Math.cos(angle)) * degrees
}

function verticalTape(id, right) {
  const node = $(id),
    value = node.querySelector('b'),
    drawing = node.querySelector('svg')
  const scale = svg(drawing, 'g', {})
  const labels = []
  const edge = right ? 9 : 103,
    side = right ? 1 : -1
  let path = 'M' + edge + ' -200v400'
  for (let i = -20; i <= 20; i++) {
    const major = i % 5 === 0,
      y = i * 8
    path += 'M' + edge + ' ' + y + 'h' + side * (major ? 17 : 7)
    if (major)
      labels.push([
        i,
        svg(scale, 'text', { x: edge + side * 22, y: y + 6, 'text-anchor': right ? 'start' : 'end' }),
      ])
  }
  svg(scale, 'path', { d: path, stroke: 'currentColor', 'stroke-width': 1.3 })
  let previous
  return (v) => {
    const center = 5 * Math.round(v / 5)
    if (previous !== center) {
      for (const [i, mark] of labels) text(mark, center - i < 0 ? '' : center - i)
      previous = center
    }
    // The opaque fixed pointer covers the moving graduations.
    attr(scale, 'transform', 'translate(0 ' + (141 + (v - center) * 8).toFixed(1) + ')')
    text(value, Math.round(v))
  }
}

export function createInstruments() {
  const ticks = $('#ticks'),
    home = $('#homeMark'),
    heading = $('#heading'),
    compass = $('#compass')
  const ladders = $('#ladders'),
    attitude = $('#attitude'),
    bank = $('#bank')
  const speed = verticalTape('#speedScale', false)
  const alt = verticalTape('#altScale', true)
  for (let h = -30; h <= 390; h += 10) {
    const n = (h + 360) % 360
    const symbol = ['N', 'E', 'S', 'W'][n / 90]
    const el = svg(ticks, 'text', { x: h * 9 + 1, y: 19 })
    if (symbol) el.setAttribute('fill', 'var(--gold)')
    el.textContent = symbol || fixed(n)
  }
  let arc = 'M-80 -33 A87 87 0 0 1 80 -33'
  for (let a = -60; a <= 60; a += 10) {
    const x = Math.sin(a / degrees),
      y = -Math.cos(a / degrees)
    const end = a % 30 === 0 ? 74 : 80
    arc += ' M' + x * 87 + ' ' + y * 87 + 'L' + x * end + ' ' + y * end
  }
  attr($('#rollMarks'), 'd', arc)
  let banking = false
  return function update(s, { inside, race, available }) {
    const nav = !inside && s.airborne
    visible(compass, nav)
    if (nav) {
      text(heading, fixed(bearing(s.yaw)) + '°')
      const angle = (-s.yaw * degrees + 360) % 360
      attr(ticks, 'transform', 'translate(' + (-angle * 9).toFixed(1) + ' 0)')
      visible(home, available)
      if (available) {
        const offset = clamp(relativeHome(s.x, s.z, s.yaw) / 50, -0.385, 0.385)
        const x = (50 + 100 * offset).toFixed(2) + '%'
        if (home.style.left !== x) home.style.left = x
      }
    }
    const sides =
      document.body.hasAttribute('data-instruments') &&
      (s.airborne || inside) &&
      (!inside || document.body.hasAttribute('data-cabin-hud'))
    visible(ladders, sides)
    if (sides) {
      speed(s.speed)
      alt(s.agl)
    }
    const angle = -s.roll * degrees
    banking = nav && (Math.abs(angle) > (banking ? 2.5 : 4.5) || sides)
    visible(bank, banking && !race)
    if (!bank.hidden) attr(attitude, 'transform', 'rotate(' + angle.toFixed(1) + ' 0 -22)')
  }
}
