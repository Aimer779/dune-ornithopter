import { shots, showDuration } from './demo.js'
import { $, attr, text, use } from './dom.js'
import { shotLabels } from './labels.js'

const two = (n) => String(Math.floor(n)).padStart(2, '0')
const clock = (t) => two(t / 60) + ':' + two(t % 60)

export function createTransport(send) {
  const panel = $('#transport')
  const play = $('#play')
  const scrub = $('#scrub')
  const time = $('#time')
  const number = $('#shotNumber')
  const name = $('#shotName')
  const fly = $('#flyNow')
  let paused,
    index = -1
  attr(panel, 'role', 'group')
  attr(panel, 'aria-label', '飞行演示')
  attr(time, 'aria-live', 'off')
  const elapsed = document.createElement('span')
  const duration = document.createElement('span')
  duration.textContent = ' / ' + clock(showDuration)
  time.replaceChildren(elapsed, duration)

  const rail = document.createElement('div')
  rail.className = 'transport-rail'
  const chapters = document.createElement('div')
  chapters.className = 'transport-chapters'
  attr(chapters, 'role', 'group')
  attr(chapters, 'aria-label', '跳到章节并暂停')
  const seek = (t) => send({ type: 'seek', time: t })

  // Both the markers and their hit areas use the actual cut times. No grid
  // gap: the small visual gaps sit inside the cells, so seeking stays linear.
  chapters.style.gridTemplateColumns = shots
    .map(([start], i) => (shots[i + 1]?.[0] ?? showDuration) - start + 'fr')
    .join(' ')
  const jumps = shots.map(([start, id], index) => {
    const button = document.createElement('button')
    button.type = 'button'
    button.textContent = two(index + 1)
    const title =
      shotLabels[id] + '　' + clock(start) + (Number.isInteger(start) ? '' : String(start % 1).slice(1))
    attr(button, 'aria-label', '跳到 ' + button.textContent + ' ' + title)
    attr(button, 'data-preview', title)
    button.onclick = () => seek(start)
    button.onkeydown = (e) => {
      let next
      if (e.key === 'ArrowRight') next = index + 1
      else if (e.key === 'ArrowLeft') next = index - 1
      else if (e.key === 'Home') next = 0
      else if (e.key === 'End') next = jumps.length - 1
      else return
      e.preventDefault()
      e.stopPropagation()
      if (!jumps[next]) return
      jumps.forEach((jump, i) => {
        jump.tabIndex = i === next ? 0 : -1
      })
      jumps[next].focus()
    }
    chapters.append(button)
    return button
  })
  scrub.before(rail)
  rail.append(scrub, chapters)
  scrub.max = showDuration
  scrub.oninput = () => seek(Number(scrub.value))
  // A press on the thumb can pause playback before the first input event.
  scrub.onpointerdown = (e) => {
    if (e.button === 0 && !paused) seek(Number(scrub.value))
  }
  scrub.onkeydown = (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    let t
    if (e.key === 'ArrowRight' || e.key === 'ArrowUp') t = Number(scrub.value) + 1
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') t = Number(scrub.value) - 1
    else if (e.key === 'PageUp') t = shots[index + 1]?.[0] ?? showDuration
    else if (e.key === 'PageDown') t = shots[index - 1]?.[0] ?? 0
    else if (e.key === 'Home') t = 0
    else if (e.key === 'End') t = showDuration
    else return
    e.preventDefault()
    e.stopPropagation()
    seek(Math.max(0, Math.min(t, showDuration)))
  }
  attr(scrub, 'title', '拖动暂停 · 方向键调节 1 秒 · Page Up / Page Down 切换章节')
  // Preserve native Enter/Space activation on focused buttons instead of
  // forwarding the key to the window's flight controls.
  panel.onkeydown = (e) => {
    if (e.target.tagName === 'BUTTON' && (e.key === ' ' || e.key === 'Enter')) e.stopPropagation()
  }
  const [crest] = shots.find(([, id]) => id === 'crest')
  $('#stunt').onclick = () => send({ type: 'seek', time: crest, play: true })
  play.onclick = () => send({ type: 'pause' })
  fly.onclick = () => send({ type: 'takeOver' })

  function update({ shot, pose, userPaused }) {
    if (!shot) return
    const t = pose.t
    if (index !== shot.index) {
      index = shot.index
      text(number, two(index + 1))
      text(name, shotLabels[shot.id])
      attr(fly, 'title', shot.inside ? '留在驾驶舱，接管自由飞行' : '从当前姿态接管自由飞行')
      jumps.forEach((button, i) => {
        button.tabIndex = i === index ? 0 : -1
        attr(button, 'aria-current', i === index ? 'step' : 'false')
        button.style.setProperty('--progress', i < index ? '100%' : '0%')
      })
    }
    if (paused !== userPaused) {
      paused = userPaused
      const action = paused ? '播放演示' : '暂停演示'
      attr(play, 'aria-label', action)
      attr(play, 'title', action + ' · 空格')
      use(play, paused ? 'start' : 'pause')
    }
    jumps[index].style.setProperty('--progress', shot.u * 100 + '%')
    scrub.value = t
    text(elapsed, clock(t))
    attr(scrub, 'aria-valuetext', clock(t) + ' / ' + clock(showDuration) + '，' + shotLabels[shot.id])
  }
  return { update }
}
