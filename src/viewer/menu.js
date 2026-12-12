import { $, all, text, visible, attr, flag } from './dom.js'

export function createFlightMenu({ read, send, hud, settings, reset }) {
  const sheet = $('#pauseBox'),
    button = $('#pauseFlight')
  const tabs = [...all('[data-tab]')]
  // P belongs to the simulation during flight. Lab and demo already use
  // P for their own controls, so opening the menu holds their current pose.
  let holding = false
  function sync() {
    const frame = read()
    const paused = holding || !!(frame.flight && frame.userPaused)
    const open = paused && !hud.hidden
    if (open === sheet.open) return
    attr(button, 'aria-expanded', open)
    flag(document.body, 'data-menu', open)
    if (!open) {
      settings.close()
      sheet.close()
      // Native dialogs restore their opener. Return focus to flight so the
      // next Enter retries the course and Space climbs instead of reopening it.
      if (document.activeElement === button) button.blur()
      visible(sheet, false)
      return
    }
    reset()
    const active = tabs.findIndex((b) => b.dataset.tab === frame.mode)
    text('#modeNumber', String(active + 1).padStart(2, '0'))
    text('#menuTitle', frame.flight && frame.pose.airborne && !holding ? '飞行暂停' : '飞行菜单')
    text(
      '#resume span',
      frame.lab
        ? '返回实验室'
        : frame.shot
          ? '返回演示'
          : holding
            ? '查看成绩'
            : frame.pose.airborne
              ? '继续驾驶'
              : '返回机坪',
    )
    visible(sheet, true)
    sheet.showModal()
    $('#menuCard').scrollTop = 0
  }
  function toggle() {
    const frame = read()
    if (holding || !frame.flight || frame.race?.state === 'complete') {
      holding = !holding
      send({ type: 'suspend', reason: 'menu', active: holding })
    } else send({ type: 'pause' })
  }
  function leave() {
    if (sheet.open) toggle()
  }
  function change(mode) {
    leave()
    if (mode !== read().mode) send({ type: 'mode', mode })
  }
  function restart() {
    if (holding) leave()
    send({ type: 'reset' })
  }
  sheet.addEventListener('cancel', (e) => {
    e.preventDefault()
    if (settings.open) settings.close()
    else leave()
  })
  sheet.addEventListener('click', (e) => {
    if (e.target === sheet) leave()
  })
  for (const b of tabs) b.onclick = () => change(b.dataset.tab)
  button.onclick = toggle
  $('#resume').onclick = leave
  $('#resetPause').onclick = $('#restart').onclick = restart
  $('#back').onclick = () => change('flight')
  return {
    sync,
    toggle,
    leave,
    restart,
    get open() {
      return sheet.open
    },
  }
}
