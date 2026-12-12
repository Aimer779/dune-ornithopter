import { $, all, attr, on, text, visible } from './dom.js'
import { actions, saveBindings } from './bindings.js'

const quick = [
  ['forward back', '前进 / 刹停'],
  ['left right', '左右侧移'],
  ['takeoff', '起飞 / 爬升'],
  ['down', '下降'],
  ['dive', '俯冲'],
  ['camera', '切换视角'],
]
const racing = [
  ['cruise', '定速出发'],
  ['left', '向左侧移'],
  ['right', '向右侧移'],
]
const instructions = {
  lab: '选择机翼后可调整振幅和相位。机翼页按 P 定格，用逗号或句号逐步检查。机身页按 P 联动，分解页按 P 展开或合拢。拖动旋转，右键平移，双击回正。',
  show: '点击「俯冲特技」从高空转向开始播放。空格暂停或继续，点击章节或拖动进度条定位，左右键逐秒调整。俯冲中接管驾驶会自动拉平。',
}

export function createGuide({ keys, read, send, reset, settings, menu, act, refresh }) {
  const help = $('#help')
  let active = false,
    section = 'learn',
    capture = null
  const key = (id) => keys.key(id)
  const prompt = '选择一项，再按新键。已用的键会互换。'
  function syncHints() {
    for (const b of all('[data-key]')) text(b, key(b.dataset.key))
    attr($('#camera'), 'title', '切换视角 · ' + key('camera'))
    attr($('#camChoices'), 'title', '选择相机 · ' + key('camera') + ' 快速切换')
    attr($('#audio'), 'title', '开关声音 · ' + key('audio'))
    text('#restore', '显示界面　' + key('clean'))
  }
  function announce(message) {
    syncHints()
    text('#bindNote', saveBindings(keys) ? message : message + '　当前浏览器只保留本次设置。')
    refresh()
  }
  function learn(frame) {
    const map = $('#keymap')
    map.replaceChildren()
    const rows = frame.race ? racing : quick
    for (const [names, title] of rows) {
      const row = document.createElement('div')
      const label = document.createElement('span')
      const kbd = document.createElement('kbd')
      label.textContent =
        names === 'forward back' && keys.advanced
          ? '前进 / 后退'
          : names === 'dive'
            ? keys.toggle
              ? '切换俯冲'
              : '按住俯冲'
            : title
      kbd.textContent = names.split(' ').map(key).join(' / ')
      row.append(label, kbd)
      map.append(row)
    }
    visible($('#padDive'), !frame.race)
    const orbit = '左键环视，滚轮缩放，双击回正。'
    const turn = keys.advanced
      ? key('turnLeft') + ' / ' + key('turnRight') + ' 转向。'
      : '按住右键左右拖动转向。'
    text('#viewHelp', frame.race ? '瞄准机身中心。侧移有惯性，接近航门时提前松开。' : turn + orbit)
    text(
      '#extraKeys',
      '键盘 ' +
        key('turnLeft') +
        ' / ' +
        key('turnRight') +
        ' 转向，' +
        key('clean') +
        ' 隐藏界面，数字 1 至 5 直达各机位。',
    )
    $('#moreDevices').open = matchMedia('(pointer: coarse)').matches
    if (frame.race)
      return (
        '按 ' + key('cruise') + ' 定速，左右侧移穿过蓝色航门。金色为终点，漏过一门加 4 秒。按 Enter 重飞。'
      )
    const launch = keys.advanced
      ? '按 ' + key('power') + ' 启动，' + key('takeoff') + ' 起飞。'
      : '按 ' + key('takeoff') + ' 直接起飞，松开后保持高度。'
    const dive = keys.toggle
      ? '按 ' + key('dive') + ' 俯冲，再按一次拉平。'
      : '按住 ' + key('dive') + ' 俯冲，松开拉平。'
    return launch + '爬高至 100 米左右，向前飞。' + dive + ' 接近地形时自动拉起。'
  }
  function actionRows({ pose: s, flight: f, race }) {
    const list = $('#pilotActions')
    list.replaceChildren()
    function row(cmd, title, desc, enabled = true) {
      const b = document.createElement('button')
      b.dataset.cmd = cmd
      b.disabled = !enabled
      const content = document.createElement('span')
      const extra = document.createElement('small')
      const kbd = document.createElement('kbd')
      kbd.textContent = key(cmd)
      extra.textContent = desc
      content.append(title, extra)
      b.append(content, kbd)
      b.onclick = () => {
        dismiss()
        menu.leave()
        act(cmd)
      }
      list.append(b)
    }
    const fly = s.airborne && race?.state !== 'complete'
    if (section === 'assist') {
      row('cruise', f.cruise ? '关闭定速' : '定速前进', '保持前进，手动调整方向和高度', fly)
      row('hover', '刹停悬浮', '取消巡航、着陆或返航', fly || f.lift)
      row(
        'contour',
        f.terrainFollow ? '停止跟随' : '跟随地形',
        '跟随沙丘起伏，升降键调整净空',
        fly && !f.autoReturn && !f.landing,
      )
      if (!race) {
        row('land', f.landing ? '取消着陆' : '自动着陆', '在当前位置减速，寻找平地降落', fly)
        row('home', f.autoReturn ? '取消返航' : '返回起降坪', '自动飞回并降落，操作方向可接管', fly)
        row('slow', s.slow ? '恢复实时' : '慢动作', '以 1/20 速度观察机翼运动')
      }
      return !fly ? '起飞后可用更多辅助操作。' : '选择操作后将返回飞行。'
    }
    row('power', s.powered ? '关闭动力' : '启动动力', '停机后可控制舱窗与坡道', !s.airborne && !f.lift)
    row(
      'spread',
      fly ? (f.sailing ? '恢复展翼' : '后掠滑翔') : s.spread > 0.5 ? '收拢机翼' : '展开机翼',
      fly ? '前进时可滑翔，爬升恢复动力' : '关闭动力后可用',
      f.canMoveWings,
    )
    row('gear', f.forceGear ? '恢复自动收放' : '放下滑橇', '正常飞行时自动收放', f.canMoveGear)
    row('doors', s.hatchL > 0.5 ? '关闭舱窗' : '开启舱窗', '两侧舱窗同步开合', f.canOpen)
    row('ramp', s.ramp > 0.5 ? '收起坡道' : '放下坡道', '关闭动力后可用', f.canOpen)
    return '可用操作随机体状态变化。滑翔与高速俯冲分别控制。'
  }
  function cancelCapture() {
    if (!capture) return
    const b = capture
    capture = null
    b.removeAttribute('data-listening')
    text(b.querySelector('kbd'), key(b.dataset.bind))
    text('#bindNote', prompt)
  }
  function updateBindings() {
    for (const el of all('[data-profile]')) on(el, keys.advanced === (el.dataset.profile === 'full'))
    for (const el of all('[data-toggle]')) on(el, keys.toggle === (el.dataset.toggle === 'toggle'))
    for (const b of all('[data-bind]')) {
      const id = b.dataset.bind
      text(b.querySelector('span'), id === 'back' && keys.advanced ? '后退' : actions[id][0])
      text(b.querySelector('kbd'), key(id))
    }
    text(
      '#helpIntro',
      keys.advanced
        ? '保留手动启动、后退和五机位循环。' + key('spread') + ' 滑翔，' + key('dive') + ' 俯冲。'
        : '一键起飞，右键拖动转向。飞行中按 ' + key('back') + ' 刹停，停稳后再按可倒飞。',
    )
  }
  for (const id of Object.keys(actions)) {
    const b = document.createElement('button')
    b.dataset.bind = id
    b.append(document.createElement('span'), document.createElement('kbd'))
    b.onclick = () => {
      const same = capture === b
      cancelCapture()
      if (same) return
      capture = b
      b.setAttribute('data-listening', '')
      text(b.querySelector('kbd'), '按新键')
      text('#bindNote', actions[id][0] + '　按新键，Esc 取消')
    }
    $('#keyRows').append(b)
  }
  function assign(code) {
    if (!capture) return
    if (code === 'Escape') return cancelCapture()
    const id = capture.dataset.bind
    const swapped = keys.bind(id, code)
    if (!swapped) return text('#bindNote', '可用字母、方向、空格、Shift、鼠标中键或侧键。Esc 取消。')
    cancelCapture()
    updateBindings()
    announce(
      actions[id][0] + '　' + key(id) + (swapped === true ? '' : '　已与' + actions[swapped][0] + '互换'),
    )
  }
  function open(sectionName) {
    cancelCapture()
    section = sectionName
    const frame = read()
    const flying = !!frame.flight
    visible($('#pilotTabs'), flying)
    visible($('#learn'), flying && section === 'learn')
    visible($('#pilotActions'), flying && (section === 'assist' || section === 'airframe'))
    visible($('#bindings'), flying && section === 'bindings')
    text(
      '#helpTitle',
      frame.lab ? '机械实验室' : frame.shot ? '飞行演示' : frame.race ? '峡谷计时' : '飞行操作',
    )
    for (const b of all('[data-guide]')) on(b, b.dataset.guide === section)
    if (!flying) text('#helpIntro', instructions[frame.mode])
    else if (section === 'bindings') {
      updateBindings()
      text('#bindNote', prompt)
    } else text('#helpIntro', section === 'learn' ? learn(frame) : actionRows(frame))
    if (!active) {
      reset()
      settings.close()
      active = true
      help.showModal()
      send({ type: 'suspend', reason: 'help', active: true })
    }
    help.scrollTop = 0
  }
  function dismiss() {
    cancelCapture()
    if (help.open) help.close()
    if (!active) return
    active = false
    if (document.activeElement === $('#guide')) document.activeElement.blur()
    reset()
    send({ type: 'suspend', reason: 'help', active: false })
  }
  for (const b of all('[data-guide]')) b.onclick = () => open(b.dataset.guide)
  for (const b of all('[data-profile]'))
    b.onclick = () => {
      cancelCapture()
      keys.advanced = b.dataset.profile === 'full'
      updateBindings()
      announce('已切换到' + b.textContent)
    }
  for (const b of all('[data-toggle]'))
    b.onclick = () => {
      cancelCapture()
      keys.toggle = b.dataset.toggle === 'toggle'
      updateBindings()
      announce(keys.toggle ? '再按一次俯冲键即可拉平。' : '松开俯冲键即可拉平。')
    }
  $('#defaults').onclick = () => {
    cancelCapture()
    keys.restore()
    updateBindings()
    announce('已恢复本预设的默认按键。')
  }
  $('#manual').onclick = $('#guide').onclick = () => open('learn')
  $('#assistMenu').onclick = () => open('assist')
  $('#configure').onclick = () => open('bindings')
  $('#dismiss').onclick = dismiss
  help.addEventListener('click', (e) => {
    if (e.target === help) dismiss()
  })
  help.addEventListener('cancel', (e) => {
    e.preventDefault()
    if (capture) cancelCapture()
    else dismiss()
  })
  help.addEventListener('pointerdown', (e) => {
    if (capture && [1, 3, 4].includes(e.button)) {
      e.preventDefault()
      assign('Mouse' + e.button)
    }
  })
  syncHints()
  return {
    open,
    dismiss,
    assign,
    cancelCapture,
    get capturing() {
      return !!capture
    },
  }
}
