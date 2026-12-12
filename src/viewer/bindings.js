// Key names belong to the browser. The simulation only sees pilot actions.
export const actions = {
  takeoff: ['起飞 / 上升', 'Space'],
  forward: ['前进', 'KeyW'],
  back: ['刹停 / 倒飞', 'KeyS'],
  left: ['向左侧移', 'KeyA'],
  right: ['向右侧移', 'KeyD'],
  down: ['下降', 'KeyZ'],
  dive: ['俯冲', 'KeyR', 'KeyJ'],
  turnLeft: ['向左转', 'KeyQ'],
  turnRight: ['向右转', 'KeyE'],
  boost: ['加力', 'Shift'],
  camera: ['切换视角', 'KeyC'],
  cruise: ['定速前进', 'KeyK'],
  hover: ['悬停', 'KeyX'],
  contour: ['地形跟随', 'KeyY'],
  land: ['自动着陆', 'KeyL'],
  home: ['自动返航', 'KeyN'],
  spread: ['收翼 / 滑翔', 'KeyJ', 'KeyR'],
  gear: ['收放滑橇', 'KeyG'],
  power: ['启停动力', 'KeyF'],
  doors: ['舱窗', 'KeyH'],
  ramp: ['登机坡道', 'KeyB'],
  slow: ['慢动作', 'KeyT'],
  mouse: ['鼠标转向', 'KeyM'],
  audio: ['声音', 'KeyV'],
  clean: ['隐藏界面', 'KeyU'],
  pause: ['暂停', 'KeyP'],
}
const available = /^(Key[A-Z]|Digit[06-9]|Space|Shift|Arrow(Up|Left|Down|Right)|Mouse[134])$/
const labels = {
  ArrowLeft: '←',
  ArrowRight: '→',
  ArrowDown: '↓',
  ArrowUp: '↑',
  Mouse1: '中键',
  Mouse3: '侧键 1',
  Mouse4: '侧键 2',
  Space: '空格',
}
const normalize = (code) => (code === 'ShiftLeft' || code === 'ShiftRight' ? 'Shift' : code)
const names = Object.keys(actions)
function profile(advanced, from) {
  const codes = names.map((name) => from?.[name])
  const valid =
    codes.every((c) => typeof c === 'string' && available.test(c)) && new Set(codes).size === names.length
  return Object.fromEntries(
    names.map((name) => [name, valid ? from[name] : (advanced && actions[name][2]) || actions[name][1]]),
  )
}
export class Bindings {
  constructor(saved) {
    this.advanced = saved?.advanced === true
    this.toggle = saved?.toggle === true
    this.simple = profile(false, saved?.simple)
    this.full = profile(true, saved?.full)
  }
  get active() {
    return this.advanced ? this.full : this.simple
  }
  command(code) {
    const key = normalize(code)
    return names.find((name) => this.active[name] === key)
  }
  key(name) {
    const code = this.active[name]
    return labels[code] || code.replace(/^(Key|Digit)/, '')
  }
  bind(name, code) {
    const key = normalize(code)
    if (!Object.hasOwn(actions, name) || !available.test(key)) return false
    const conflict = this.command(key)
    if (conflict) this.active[conflict] = this.active[name]
    this.active[name] = key
    return conflict && conflict !== name ? conflict : true
  }
  restore() {
    if (this.advanced) this.full = profile(true)
    else this.simple = profile(false)
  }
  primary(frame) {
    const cmd = frame.flight.primary
    if (!this.advanced && cmd === 'power') return 'takeoff'
    if (frame.flight.diving) return 'hover'
    return cmd
  }
}
const preferences = 'atreides:flight-controls:1'
export function readBindings() {
  try {
    return new Bindings(JSON.parse(localStorage.getItem(preferences)))
  } catch {
    return new Bindings()
  }
}
export function saveBindings(keys) {
  try {
    localStorage.setItem(preferences, JSON.stringify(keys))
    return true
  } catch {
    return false
  }
}

// Decide once per press. A pilot holding the brake through zero must not drift backwards.
export function brakeOnPress(frame) {
  const f = frame.flight
  return (
    frame.pose.airborne &&
    (f.cruise ||
      f.diving ||
      f.autoReturn ||
      f.landing ||
      f.sailing ||
      frame.pose.speed >= 1 ||
      frame.pose.stage === 'recovering')
  )
}
