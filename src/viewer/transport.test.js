import test from 'node:test'
import assert from 'node:assert/strict'
import { GameSession } from './session.js'
import { shots, showDuration } from './demo.js'
import { shotLabels } from './labels.js'
import { createTransport } from './transport.js'

// Run the same session commands as the HUD without a renderer or wall clock.
function mount(t) {
  const make = () => ({
    style: {
      setProperty(key, value) {
        this[key] = value
      },
    },
    children: [],
    append(...nodes) {
      this.children.push(...nodes)
    },
    replaceChildren(...nodes) {
      this.children = nodes
    },
    before(node) {
      this.previous = node
    },
    setAttribute(key, value) {
      this[key] = value
    },
    getAttribute(key) {
      return this[key]
    },
    querySelector() {
      return this.icon
    },
    focus() {
      document.activeElement = this
    },
  })
  const scrub = make(),
    play = make(),
    flyNow = make(),
    shotName = make(),
    shotNumber = make()
  play.icon = make()
  const ids = { transport: make(), stunt: make(), time: make(), scrub, play, flyNow, shotName, shotNumber }
  const previous = globalThis.document
  globalThis.document = { createElement: make, querySelector: (selector) => ids[selector.slice(1)] }
  t.after(() => {
    if (previous === undefined) delete globalThis.document
    else globalThis.document = previous
  })
  const game = new GameSession({ height: () => 0, limit: 3500 })
  const transport = createTransport((cmd) => transport.update(game.send(cmd)))
  transport.update(game.send({ type: 'mode', mode: 'show' }))
  const chapters = scrub.previous.children[1]
  return { ...ids, chapters, game, transport }
}

test('each chapter occupies its own duration and jumps precisely to its paused start', (t) => {
  const { game, chapters, shotName, shotNumber, scrub, play } = mount(t)
  assert.equal(Number(scrub.max), showDuration)
  const widths = chapters.style.gridTemplateColumns.split(' ').map(parseFloat)
  assert.equal(widths.length, shots.length)
  assert.equal(chapters.children.length, shots.length)
  assert.equal(play.icon.href, '#pause')
  let time = 0
  for (const [i, button] of chapters.children.entries()) {
    const [start, id] = shots[i]
    assert.equal(time, start)
    button.onclick()
    assert.equal(game.read().pose.t, start)
    const seconds = start % 60
    const label =
      String(Math.floor(start / 60)).padStart(2, '0') + ':' + String(seconds < 10 ? '0' : '') + seconds
    assert.ok(button['data-preview'].endsWith(label))
    assert.ok(button['aria-label'].endsWith(label))
    assert.equal(game.read().userPaused, true)
    assert.equal(shotName.textContent, shotLabels[id])
    assert.equal(Number(shotNumber.textContent), i + 1)
    assert.equal(button['aria-current'], 'step')
    assert.equal(play.icon.href, '#start')
    time += widths[i]
  }
  assert.equal(time, showDuration)
})

test('the chapter group has one tab stop and moving focus alone does not seek', (t) => {
  const { chapters, game } = mount(t)
  const jumps = chapters.children
  jumps[0].onkeydown({ key: 'End', preventDefault() {}, stopPropagation() {} })
  assert.equal(document.activeElement, jumps.at(-1))
  assert.deepEqual(
    jumps.filter((b) => b.tabIndex === 0),
    [jumps.at(-1)],
  )
  assert.equal(game.read().userPaused, false)
  assert.equal(game.read().pose.t, 0)
})

test('dragging, keyboard seeking, resuming, and taking over preserve the visible cockpit frame', (t) => {
  const { game, transport, play, scrub, flyNow } = mount(t)
  const press = (key) => scrub.onkeydown({ key, preventDefault() {}, stopPropagation() {} })
  transport.update(game.advance(0.04, {}))
  scrub.onpointerdown({ button: 0 })
  assert.equal(game.read().userPaused, true)
  scrub.value = '24.375'
  scrub.oninput()
  assert.equal(game.read().pose.t, 24.375)
  assert.equal(game.read().shot.inside, true)
  press('PageDown')
  assert.equal(game.read().pose.t, 18)
  press('PageUp')
  press('ArrowRight')
  assert.equal(game.read().pose.t, 24)
  play.onclick()
  assert.equal(game.read().userPaused, false)
  transport.update(game.advance(0.05, {}))
  const before = game.read().pose
  assert.ok(before.t > 24)
  flyNow.onclick()
  const after = game.read()
  assert.equal(after.mode, 'flight')
  for (const key of ['x', 'y', 'z', 'phase', 'yaw', 'pitch', 'roll']) {
    assert.equal(after.pose[key], before[key])
  }
})

test('the stunt shortcut starts playback even after scrubbing, and the cockpit dive is flyable', (t) => {
  const { game, stunt, chapters, flyNow, play } = mount(t)
  chapters.children.at(-1).onclick()
  stunt.onclick()
  assert.equal(game.read().shot.id, 'crest')
  assert.equal(game.read().userPaused, false)
  assert.equal(play.icon.href, '#pause')
  chapters.children[shots.findIndex(([, id]) => id === 'diveCabin')].onclick()
  assert.equal(game.read().shot.inside, true)
  const before = game.read().pose
  flyNow.onclick()
  const after = game.advance(1 / 60, {})
  assert.equal(after.mode, 'flight')
  assert.equal(after.pose.stage, 'recovering')
  assert.ok(Math.abs(after.pose.vy - before.vy) < 1.0)
  assert.equal(after.shot, null)
})
