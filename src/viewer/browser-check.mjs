// Run against a new copy of the local web game in an ego-browser Page.
// No private game objects are used: the checks drive visible keys and controls.
import assert from 'node:assert/strict'
export async function checkGamePage(page) {
  const click = (selector, label) => page.click(selector, { label })
  const key = (button) => page.keyboard.press(button)
  const menu = async (mode) => {
    await click('#pauseFlight', '打开飞行菜单')
    await wait(() => document.querySelector('#pauseBox').open)
    if (mode) {
      await click('[data-tab=' + mode + ']', '选择游戏模式')
      await wait(() => !document.querySelector('#pauseBox').open)
    }
  }
  const wait = (condition) => page.waitForFunction(condition, null, { timeout: 15000 })
  const next = () =>
    page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve(1)))),
    )
  const range = (selector, value) =>
    page.evaluate(
      ([selector, value]) => {
        const input = document.querySelector(selector)
        input.value = value
        input.dispatchEvent(new Event('input', { bubbles: true }))
      },
      [selector, value],
    )
  const read = (selector) =>
    page.evaluate((selector) => document.querySelector(selector).textContent, selector)

  await wait(() => document.querySelector('#loading').hidden)
  await page.evaluate(() => {
    window.gameCheckErrors = []
    window.addEventListener('error', (e) => window.gameCheckErrors.push(e.message))
    window.addEventListener('unhandledrejection', (e) => window.gameCheckErrors.push(String(e.reason)))
  })
  const duplicates = await page.evaluate(() =>
    Array.from(document.querySelectorAll('[id]'), (node) => node.id).filter(
      (id, i, ids) => ids.indexOf(id) !== i,
    ),
  )
  assert.deepEqual(duplicates, [])
  await wait(() => document.querySelector('#fps').textContent === '待机')
  assert.equal(await read('#primary span'), '一键起飞')
  await click('#primary', '一键起飞')
  await wait(() => Number(document.querySelector('#alt').textContent) >= 11)
  await key('k')
  await key('y')
  await wait(() => Number(document.querySelector('#speed').textContent) > 42)
  assert.match(await read('#stage'), /跟随/)
  assert.ok(await page.evaluate(() => document.body.hasAttribute('data-airborne')))
  await click('#camera', '点击切换视角')
  assert.equal(await read('#camera span'), '驾驶舱')
  await key('c')
  assert.equal(await read('#camera span'), '追踪视角')
  await key('4')
  assert.equal(await read('#camera span'), '翼根特写')
  await key('3')
  assert.equal(await read('#camera span'), '驾驶舱')
  await key('p')
  await next()
  assert.equal(await read('#fps'), '暂停')
  await key('/')
  await wait(() => document.querySelector('#help').open)
  await key('Escape')
  await wait(() => !document.querySelector('#help').open)
  await next()
  assert.equal(await page.evaluate(() => document.querySelector('#pauseBox').hidden), false)
  assert.equal(await read('#fps'), '暂停')
  await key('p')
  await key('x')
  await key('2')
  await wait(() => Number(document.querySelector('#speed').textContent) < 1)
  const hold = await read('#alt')
  await menu('course')
  await wait(() => document.body.hasAttribute('data-ready'))
  assert.equal(await read('#primary span'), '定速出发')
  assert.ok(await page.evaluate(() => document.querySelector('#dive').hidden))
  await key('/')
  await wait(() => document.querySelector('#help').open)
  assert.deepEqual(
    await page.evaluate(() => Array.from(document.querySelectorAll('#keymap kbd'), (b) => b.textContent)),
    ['K', 'A', 'D'],
  )
  await key('Escape')
  await wait(() => !document.querySelector('#help').open)
  await key('Enter')
  await next()
  assert.equal(
    await page.evaluate(() => document.querySelector('#pauseBox').open),
    false,
    'Enter after menu switch must retry',
  )
  assert.equal(await read('#elapsed'), '00:00.00')
  await menu('flight')
  assert.equal(await read('#alt'), hold)
  assert.equal(await page.evaluate(() => document.querySelector('#pauseBox').open), false)
  await menu('course')
  await key('k')
  await wait(() => Number(document.querySelector('#speed').textContent) > 32)
  await key('u')
  await next()
  const hidden = await page.evaluate(async () => {
    const q = (s) => document.querySelector(s)
    const time = q('#elapsed').textContent
    const rows = []
    const observer = new MutationObserver((batch) => rows.push(...batch))
    for (const node of document.querySelectorAll(
      '#trial,#target,#fly,#compass,#bank,#ladders,#message,#passNote,#fps,#tags,#lab,#labviews',
    )) {
      observer.observe(node, { subtree: true, childList: true, characterData: true, attributes: true })
    }
    // Sample across a number of clock and telemetry deadlines.
    const start = performance.now()
    await new Promise((resolve) => {
      function sample(now) {
        if (now - start >= 450) resolve()
        else requestAnimationFrame(sample)
      }
      requestAnimationFrame(sample)
    })
    observer.disconnect()
    return { time, count: rows.length, hidden: !!document.body.hasAttribute('data-clean') }
  })
  assert.ok(hidden.hidden)
  assert.equal(hidden.count, 0)
  await key('u')
  assert.notEqual(await read('#elapsed'), hidden.time)
  await wait(() => document.querySelector('#segments .hit'))
  assert.match(await read('#gates'), /01/)
  await key('Enter')
  await next()
  assert.equal(await read('#elapsed'), '00:00.00')
  await menu('lab')
  await page.focus('#number-hz')
  await page.keyboard.press('ControlOrMeta+a')
  for (const k of '23.6') await key(k)
  await key('Enter')
  assert.equal(await page.evaluate(() => document.querySelector('#range-hz').value), '23.6')
  assert.ok(await page.evaluate(() => document.querySelector('#phaseBlock').hidden))
  await key('p')
  await range('#phase', 90)
  await key('.')
  await next()
  assert.equal(await read('#phaseValue'), '105°')
  await click('[data-panel=split]', '检查分解视图')
  await wait(
    () => !document.querySelector('#tags').hidden && document.querySelector('#fps').textContent === '待机',
  )
  assert.equal(await page.evaluate(() => document.querySelectorAll('#tags button').length), 8)
  await click('button[aria-label="翼根特写"]', '聚焦翼根')
  const caption = await read('#featureCaption')
  assert.match(caption, /翼根/)
  await click('#labels', '隐藏标注并保持部件特写')
  await wait(() => document.querySelector('#tags').hidden)
  assert.equal(await read('#featureCaption'), caption)
  await click('#labels', '恢复部件标注')
  await key('u')
  await next()
  await key('u')
  await wait(() => !document.querySelector('#tags').hidden)
  assert.equal(await read('#featureCaption'), caption)
  assert.equal(
    await page.evaluate(() =>
      document.querySelector('button[aria-label="翼根特写"]').getAttribute('aria-pressed'),
    ),
    'true',
  )
  await key('Escape')
  await wait(() => document.querySelector('#pauseBox').open)
  await click('[data-tab=show]', '检查自动飞行')
  await wait(() => Number(document.querySelector('#scrub').value) > 0.18)
  const shots = [1, 3.5, 5.4, 9, 13, 15.5, 20, 24, 31, 35.9, 37, 39, 41, 43, 47, 52, 55, 58, 62]
  for (const [i, t] of shots.entries()) {
    await range('#scrub', t)
    await next()
    assert.equal(Number(await read('#shotNumber')), i + 1, 'chapter at ' + t)
  }
  await click('#stunt', '回到高空转向并播放特技')
  await wait(
    () =>
      Number(document.querySelector('#scrub').value) > 32.05 &&
      Number(document.querySelector('#scrub').value) < 36,
  )
  assert.equal(await read('#shotName'), '高空转向')
  await click('.transport-chapters button:nth-child(8)', '从时间轴直达座舱')
  assert.equal(await read('#shotName'), '驾驶舱')
  assert.equal(await page.evaluate(() => document.querySelector('#scrub').value), '23')
  await page.focus('#scrub')
  await key('ArrowRight')
  assert.equal(await page.evaluate(() => document.querySelector('#scrub').value), '24')
  await next()
  await click('#flyNow', '从座舱接管')
  await wait(() => document.querySelector('#camera span').textContent === '驾驶舱')
  assert.ok(await page.evaluate(() => document.querySelector('.metrics').getClientRects().length === 0))
  await key('2')
  assert.ok(Number(await read('#speed')) > 0)
  await key('n')
  await wait(() => document.querySelector('#stage').textContent === '自动返航')
  await menu()
  await click('#settings', '打开设置')
  await click('#restart', '回到起降坪')
  await next()
  assert.equal(await read('#alt'), '0')
  assert.equal(await read('#freq'), '0.0')
  assert.equal(
    await page.evaluate(() => document.querySelectorAll('script[src],link[rel=stylesheet]').length),
    0,
  )
  // A paused scene has no pending animation frames. Connecting a gamepad
  // must restart polling even when the connection toast cannot be shown.
  await key('p')
  await wait(() => document.querySelector('#fps').textContent === '暂停')
  await key('u')
  await next()
  const simulatePad = (hidden) =>
    page.evaluate(async (hidden) => {
      const previous = Object.getOwnPropertyDescriptor(navigator, 'getGamepads')
      const pad = {
        index: 0,
        mapping: 'standard',
        axes: [0, 0, 0, 0],
        buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
      }
      const signal = (type) => window.dispatchEvent(Object.assign(new Event(type), { gamepad: pad }))
      const frame = () => new Promise(requestAnimationFrame)
      async function hit(i) {
        pad.buttons[i].pressed = true
        await frame()
        await frame()
        pad.buttons[i].pressed = false
        await frame()
      }
      Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => [pad] })
      try {
        signal('gamepadconnected')
        await frame()
        await frame()
        await hit(9)
        if (hidden) return
        await hit(13)
        const target = document.activeElement.dataset.tab
        await hit(0)
        const closed = !document.querySelector('#pauseBox').open
        await hit(9)
        const reopened = document.querySelector('#pauseBox').open
        await hit(1)
        return [target, closed, reopened, !document.querySelector('#pauseBox').open]
      } finally {
        signal('gamepaddisconnected')
        if (previous) Object.defineProperty(navigator, 'getGamepads', previous)
        else delete navigator.getGamepads
      }
    }, hidden)
  await simulatePad(true)
  await key('u')
  assert.ok(
    await page.evaluate(() => document.querySelector('#pauseBox').hidden),
    'Start must resume without a visible connection toast',
  )
  assert.deepEqual(await simulatePad(false), ['flight', true, true, true])
  const errors = await page.evaluate(() => window.gameCheckErrors)
  assert.deepEqual(errors, [])
  return 'passed: preflight, takeoff, contour, camera, nested pause, menu, hidden HUD, course, number entry, phase, exploded focus, 19 shots, stunt shortcut, keyboard seek, takeover, home, reset, hidden gamepad'
}

// Run on an untouched apron. Opening a picker is UI-only. After mouse dismissal
// Space belongs to the pilot, while keyboard navigation returns to its opener.
export async function checkApron(page) {
  const wait = (fn) => page.waitForFunction(fn, null, { timeout: 12000 })
  const click = (q, label) => page.click(q, { label })
  const key = (k) => page.keyboard.press(k)
  const visible = (selector) =>
    page.evaluate((q) => !!document.querySelector(q)?.getClientRects().length, selector)
  const label = (id) => page.evaluate((id) => document.getElementById(id).textContent, id)
  await wait(() => document.querySelector('#loading').hidden)
  assert.equal(await label('checkSummary'), '起飞就绪')
  assert.equal(await visible('#checks'), false)
  assert.equal(await visible('#cameraPick'), false)
  await click('#checkToggle', '核对起飞条件')
  assert.deepEqual(
    await page.evaluate(() => Array.from(document.querySelectorAll('#checks dd'), (dd) => dd.textContent)),
    ['关闭', '收起', '放下'],
  )
  await key('h')
  await wait(() => document.querySelector('#checkCabin').textContent === '开启')
  assert.equal(await label('checkSummary'), '舱窗开启')
  await click('#camChoices', '查看五个机位')
  assert.equal(await visible('#checks'), false)
  const alignment = await page.evaluate(() => {
    const rect = (id) => document.getElementById(id).getBoundingClientRect()
    const mid = (id) => rect(id).y + rect(id).height / 2
    const button = rect('primary'),
      menu = rect('pauseFlight'),
      picker = rect('cameraPick')
    const deltas = [mid('checkToggle') - mid('pauseFlight')]
    if (button.width) {
      deltas.push(mid('camChoices') - mid('guide'), picker.right - button.right)
      if (innerWidth > 640) deltas.push(mid('camChoices') - mid('primary'), menu.right - button.right)
    }
    return deltas
  })
  assert.ok(
    alignment.every((delta) => Math.abs(delta) <= 1),
    'misaligned controls: ' + alignment,
  )
  const options = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#cameraPick button'), (b) => ({
      name: b.dataset.camera,
      photo: getComputedStyle(b, '::before').backgroundImage.includes('data:image/webp'),
      selected: b.getAttribute('aria-pressed') === 'true',
    })),
  )
  assert.deepEqual(
    options.map((o) => o.name),
    ['orbit', 'chase', 'inside', 'wing', 'tower'],
  )
  assert.ok(options.every((o) => o.photo))
  assert.deepEqual(
    options.map((o) => o.selected),
    [true, false, false, false, false],
  )
  await click('[data-camera=inside]', '切换到驾驶舱')
  assert.equal(await label('cameraName'), '驾驶舱')
  assert.equal(await visible('#cameraPick'), false)
  await page.focus('#camChoices')
  await key('Enter')
  await wait(() => document.activeElement.dataset.camera === 'inside')
  await key('ArrowRight')
  assert.equal(await page.evaluate(() => document.activeElement.dataset.camera), 'wing')
  await key('Enter')
  assert.equal(await label('cameraName'), '翼根特写')
  assert.equal(await page.evaluate(() => document.activeElement.id), 'camChoices')
  await key('1')
  assert.equal(await label('cameraName'), '自由环视')
  await click('#camChoices', '再次展开机位条')
  await key('Escape')
  assert.equal(await visible('#cameraPick'), false)
  assert.equal(await visible('#pauseBox'), false)
  await key('Space')
  await wait(() => document.body.hasAttribute('data-airborne'))
  assert.equal(await label('checkCabin'), '关闭')
  assert.equal(await label('cameraName'), '追踪视角')
  assert.equal(await visible('#checkToggle'), false)
  assert.equal(await visible('.apron'), false)
  await click('#camChoices', '查看飞行中镜头列表')
  assert.equal(await visible('#cameraPick'), true)
  assert.ok(
    await page.evaluate(() =>
      Array.from(document.querySelectorAll('#cameraPick button')).every(
        (b) => getComputedStyle(b, '::before').backgroundImage === 'none',
      ),
    ),
  )
  await key('Escape')
  return 'passed: live checklist, aligned controls, five thumbnails, focus, direct selection, Escape to Space, compact airborne picker'
}

// Run on a completed course in a fresh test tab, before retrying. This uses
// the actual score so that long times and penalties affect layout normally.
export async function checkFinishLayout(page) {
  const wait = (predicate) => page.waitForFunction(predicate, null, { timeout: 5000 })
  await wait(() => !document.querySelector('#finish').hidden)
  const result = () => page.evaluate(() => document.querySelector('#result').textContent)
  const original = await result()
  const sizes = [
    [480, 320],
    [568, 320],
    [320, 568],
    [390, 844],
    [844, 390],
    [1280, 720],
  ]
  try {
    for (const [width, height] of sizes) {
      await page.cdp('Emulation.setDeviceMetricsOverride', {
        width,
        height,
        deviceScaleFactor: 1,
        mobile: width < 1000,
      })
      const issues = await page.evaluate(async () => {
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
        const sheet = document.querySelector('#finish > div')
        const box = sheet.getBoundingClientRect()
        const menu = document.querySelector('#pauseFlight').getBoundingClientRect()
        const issues = []
        if (sheet.scrollHeight > sheet.clientHeight || sheet.scrollWidth > sheet.clientWidth)
          issues.push('overflow')
        if (box.top < menu.bottom && box.right > menu.left) issues.push('menu overlaps results')
        for (const id of ['pauseFlight', 'replay', 'back']) {
          const button = document.getElementById(id)
          const { x, y, width, height } = button.getBoundingClientRect()
          if (!button.contains(document.elementFromPoint(x + width / 2, y + height / 2))) issues.push(id)
        }
        return issues
      })
      assert.deepEqual(issues, [], width + ' × ' + height)
      await page.click('#pauseFlight', { label: '从结算页打开菜单' })
      await wait(() => document.querySelector('#pauseBox').open)
      await page.click('#resume', { label: '返回成绩页' })
      await wait(() => !document.querySelector('#pauseBox').open && !document.querySelector('#finish').hidden)
      assert.equal(await result(), original)
    }
  } finally {
    await page.cdp('Emulation.clearDeviceMetricsOverride')
  }
  return sizes.length
}

// Use a fresh test page with default controls, isolated from player preferences.
export async function checkDive(page) {
  const assertStage = async (stage) =>
    page.waitForFunction((stage) => document.getElementById('stage').textContent.includes(stage), stage, {
      timeout: 5500,
    })
  const wait = (fn) => page.waitForFunction(fn, null, { timeout: 16000 })
  const press = (k) => page.keyboard.press(k)
  const read = (s) => page.evaluate((s) => document.querySelector(s).textContent, s)
  const hold = async (k, op) => {
    await page.keyboard.down(k)
    try {
      await op()
    } finally {
      await page.keyboard.up(k)
    }
  }
  await wait(() => document.querySelector('#loading').hidden)
  await press('r')
  await wait(() => document.querySelector('#message').textContent.includes('起飞后'))
  await hold('Space', () => wait(() => +document.querySelector('#alt').textContent > 151))
  await press('k')
  await wait(() => +document.querySelector('#speed').textContent > 45)
  await hold('r', async () => {
    await assertStage('俯冲')
    await wait(() => document.querySelector('#freq').textContent === '0.0')
    assert.ok(+(await read('#speed')) > 47)
    assert.ok(+(await read('#alt')) < 152)
    await press('c')
    assert.equal(await read('#camera span'), '驾驶舱')
    await press('c')
    assert.equal(await read('#camera span'), '追踪视角')
  })
  await assertStage('拉平')
  await assertStage('定速巡航')
  await wait(() => +document.querySelector('#freq').textContent > 20)
  await hold('s', async () => {
    await wait(() => +document.querySelector('#speed').textContent === 0)
    await assertStage('悬停')
  })
  await hold('s', () => wait(() => +document.querySelector('#speed').textContent > 10))
  await press('x')
  await wait(() => +document.querySelector('#speed').textContent === 0)
  await press('k')
  await wait(
    () =>
      document.querySelector('#dive').hasAttribute('data-ready') &&
      Number(document.querySelector('#speed').textContent) > 36,
  )
  await hold('r', async () => {
    await assertStage('俯冲')
    await press('Escape')
    await wait(() => document.querySelector('#pauseBox').open)
  })
  await press('Escape')
  await wait(() => !document.querySelector('#pauseBox').open)
  await assertStage('拉平')
  await assertStage('定速巡航')
  return 'passed: preflight guard, held dive, folded wings, cockpit, release, brake, reverse, paused recovery'
}
