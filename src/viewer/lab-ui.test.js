import test from 'node:test'
import assert from 'node:assert/strict'
import { bindLabInput } from './lab-ui.js'

function control(min, max, step, suffix) {
  const range = {
    min,
    max,
    step,
    style: {
      setProperty(name, value) {
        this[name] = value
      },
    },
  }
  const number = {
    get valueAsNumber() {
      return this.value === '' ? NaN : Number(this.value)
    },
    select() {},
    blur() {
      this.onblur()
    },
  }
  const output = {}
  const sent = []
  const sync = bindLabInput(range, number, output, suffix, (value) => {
    sent.push(value)
    sync(value)
  })
  const type = (value) => {
    number.value = value
    number.oninput()
  }
  const key = (key) => {
    let stopped = false
    number.onkeydown({ key, preventDefault() {}, stopPropagation: () => (stopped = true) })
    assert.equal(stopped, true)
  }
  return { range, number, sent, output, sync, type, key }
}

test('frequency typing and dragging share one step, without replacing partial input during refresh', () => {
  const { range, number, sent, output, sync, type, key } = control(0, 32, 0.1, ' Hz')
  sync(21.5)
  assert.equal(number.value, '21.5')
  assert.equal(range.value, 21.5)
  number.onfocus()
  type('')
  assert.deepEqual(sent, [])
  type('2.')
  assert.equal(number.value, '2.')
  type('24.5')
  assert.equal(range.value, 24.5)
  assert.equal(output.textContent, '24.5 Hz')
  key('Enter')
  assert.deepEqual(sent, [2, 24.5])
  range.value = '16'
  range.oninput()
  assert.equal(number.value, '16.0')
  assert.equal(range.style['--amount'], '50%')
  number.onfocus()
  type('34')
  assert.equal(sent.at(-1), 16)
  key('Enter')
  assert.equal(sent.at(-1), 32)
  assert.equal(number.value, '32.0')
})

test('signed controls permit a partial minus, restore on Escape and track playback after blur', () => {
  const { range, number, sent, sync, type, key } = control(-39, 39, 1, ' °')
  sync(3.1)
  number.onfocus()
  type('-')
  sync(3.9)
  assert.equal(number.value, '-')
  assert.equal(range.value, 4)
  assert.deepEqual(sent, [])
  type('-18')
  key('Escape')
  assert.deepEqual(sent, [-18, 3])
  number.onfocus()
  type('-80')
  number.blur()
  assert.equal(sent.at(-1), -39)
  assert.equal(number.value, '-39')
  sync(0.25)
  assert.equal(number.value, '0')
  assert.equal(range.style['--amount'], '50%')
})

test('paused phase input retains 360 degrees and accepts subsequent mechanical step updates', () => {
  const { number, range, sync, type, output } = control(0, 360, 1, '°')
  sync(0)
  number.onfocus()
  type('360')
  number.blur()
  assert.equal(range.value, 360)
  assert.equal(number.value, '360')
  sync(15)
  assert.equal(output.textContent, '15°')
  assert.equal(number.value, '15')
})
