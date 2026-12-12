import test from 'node:test'
import assert from 'node:assert/strict'
import { createInspection } from './inspection.js'

function element() {
  const parts = {}
  return {
    hidden: false,
    style: {
      setProperty(name, value) {
        this[name] = value
      },
    },
    getAttribute(name) {
      return this[name]
    },
    setAttribute(name, value) {
      this[name] = value
    },
    toggleAttribute(name, value) {
      this[name] = value
    },
    set innerHTML(value) {
      this.textContent = value.replace(/<[^>]+>/g, '')
    },
    querySelector(selector) {
      return (parts[selector] ??= element())
    },
    append() {},
    prepend() {},
    before() {},
  }
}

const ids = ['deck', 'cap', 'root', 'skid', 'tail', 'wing', 'ramp', 'optics']
function fixture(t) {
  const buttons = []
  const tags = element()
  tags.hidden = true
  tags.append = (b) => buttons.push(b)
  const caption = element()
  caption.textContent = '全景'
  const home = element()
  home.hidden = true
  const labels = element()
  const elements = {
    '#tags': tags,
    '#featureCaption': caption,
    '#unfocus': home,
    '#labels': labels,
    '#split': element(),
  }
  const insets = { paddingTop: '120px', paddingBottom: '77px' }
  const previous = globalThis.document
  globalThis.document = {
    body: { hasAttribute: () => false },
    defaultView: { getComputedStyle: () => insets },
    querySelector: (selector) => elements[selector],
    createElement: element,
  }
  t.after(() => {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  })
  const points = Object.fromEntries(ids.map((id) => [id, { inside: false }]))
  points.root = { x: 450, y: 320, inside: true }
  points.deck = { x: 170, y: 320, inside: true }
  const frame = { width: 900, height: 800, points, focusId: null }
  const calls = []
  const ui = createInspection(
    (id) => {
      frame.focusId = id
      calls.push(id)
    },
    () => {},
  )
  ui.update(true, 1, frame)
  const [deck, , root] = buttons
  return { ui, root, deck, labels, home, tags, caption, frame, insets, buttons, calls }
}

test('view resets restore lab captions without overwriting the newly chosen camera', (t) => {
  const { ui, root, deck, labels, home, tags, caption, frame, calls } = fixture(t)
  assert.equal(tags.hidden, false)
  assert.equal(root['aria-label'], '翼根特写')
  root.onclick()
  ui.update(true, 1, frame)
  assert.equal(deck.hidden, true)
  assert.equal(root['aria-pressed'], 'true')
  assert.equal(home.hidden, false)
  assert.match(caption.textContent, /^翼根/)
  frame.focusId = null
  ui.update(true, 1, frame)
  assert.deepEqual(calls, ['root'])
  assert.equal(home.hidden, true)
  assert.equal(deck.hidden, false)
  assert.equal(caption.textContent, '全景')
  root.onclick()
  labels.onclick()
  ui.update(true, 1)
  assert.equal(tags.hidden, true)
  assert.equal(ui.labels, false)
  assert.deepEqual(calls, ['root', 'root'])
  assert.match(caption.textContent, /^翼根/)
  assert.equal(home.hidden, false)
  labels.onclick()
  ui.update(true, 1, frame)
  assert.equal(tags.hidden, false)
  assert.equal(root['aria-pressed'], 'true')
  assert.equal(deck.hidden, true)
  home.onclick()
  ui.update(true, 1, frame)
  assert.equal(deck.hidden, false)
  deck.onclick()
  ui.update(false, 0)
  assert.equal(tags.hidden, true)
  assert.deepEqual(calls.slice(-2), ['deck', null])
})

test('a selected part stays focused after HUD restore, reflow and temporary clipping', (t) => {
  const { ui, root, frame, calls } = fixture(t)
  assert.match(root.style.transform, /^translate3d\(539px,187px,/)
  root.onclick()
  frame.width = 390
  frame.height = 430
  frame.points.root = { x: 195, y: 215, inside: true }
  ui.update(true, 1, frame)
  assert.match(root.style.transform, /^translate3d\(249px,143px,/)
  assert.equal(root['aria-pressed'], 'true')
  frame.points.root.inside = false
  ui.update(true, 1, frame)
  assert.equal(root.hidden, true)
  ui.update(true, 0.08)
  assert.deepEqual(calls, ['root', null])
})

test('all eight assembly callouts clear one another and lead to the projected parts on resize', (t) => {
  const { ui, frame, tags, buttons, insets } = fixture(t)
  // CSS-pixel samples from the packed model in the default exploded camera.
  const screens = [
    [1440, 810, 150, 84, [288, 463, 559, 293, 595, 328, 408, 672, 961, 324, 1139, 424, 706, 502, 386, 552]],
    [390, 844, 120, 61, [99, 435, 155, 394, 167, 405, 124, 482, 266, 398, 305, 427, 191, 449, 115, 457]],
    [844, 390, 108, 61, [152, 232, 325, 128, 344, 147, 228, 361, 560, 148, 670, 206, 414, 252, 219, 285]],
    [568, 320, 108, 61, [114, 183, 220, 116, 235, 130, 161, 265, 379, 128, 449, 167, 279, 198, 152, 218]],
  ]
  for (const [width, height, top, bottom, coords] of screens) {
    insets.paddingTop = top + 'px'
    insets.paddingBottom = bottom + 'px'
    Object.assign(frame, { width, height })
    ids.forEach((id, i) => {
      frame.points[id] = { inside: true, x: coords[2 * i], y: coords[2 * i + 1] }
    })
    ui.update(true, 1, frame)
    const w = parseFloat(tags.style['--tag-w'])
    const h = parseFloat(tags.style['--tag-h'])
    const placed = []
    for (const b of buttons) {
      const id = b['data-part']
      const point = frame.points[id]
      assert.equal(b.hidden, false, width + ' ' + id)
      const [, x, y] = b.style.transform.match(/translate3d\((\d+)px,(\d+)px/).map(Number)
      const [, dx, dy] = b
        .querySelector('g')
        .transform.match(/translate\((-?\d+) (-?\d+)\)/)
        .map(Number)
      assert.equal(x + dx, point.x)
      assert.equal(y + dy, point.y)
      assert.ok(x >= w / 2 && x + w / 2 <= width)
      assert.ok(y >= top + h / 2 - 0.5 && y + h / 2 <= height - bottom + 0.5)
      for (const other of placed) assert.ok(Math.abs(x - other.x) >= w || Math.abs(y - other.y) >= h)
      placed.push({ x, y })
    }
  }
})
