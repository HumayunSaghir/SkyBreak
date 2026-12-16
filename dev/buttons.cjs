// Taps every touch control with real touch input on an emulated phone and checks its effect.
// node dev/buttons.cjs
const abs = Math.abs, { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' })
  const ctx = await b.newContext({ viewport: { width: 846, height: 412 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), p = await ctx.newPage()
  const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 1, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  const res = []; const ok = (name, cond, info = '') => res.push((cond ? 'PASS ' : 'FAIL ') + name + (info ? '  ' + info : ''))
  const center = async sel => { const r = await p.locator(sel).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2, r } }
  const tap = async sel => { const c = await center(sel); await p.touchscreen.tap(c.x, c.y); await p.waitForTimeout(250) }
  // Hold a button (a touch held down) for ms, using CDP touch events.
  const cdp = await ctx.newCDPSession(p)
  const touch = async (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const hold = async (sel, ms) => { const c = await center(sel); await touch('touchStart', [{ x: c.x, y: c.y, id: 1 }]); await p.waitForTimeout(ms); const v = await p.evaluate(() => ({ ...Input.axes, ...Input.state })); await touch('touchEnd', []); return v }
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'combat', map: 0, time: 1, weather: 0, assisted: true, difficulty: 0 }))
  await p.waitForFunction(() => Game.session && Game.state === 'flying' && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  await p.evaluate(() => { window.__fs = 0; document.documentElement.requestFullscreen = () => { window.__fs++; return Promise.reject() } })
  { const r = (await center('#stick')).r; await touch('touchStart', [{ x: r.x + r.width / 2, y: r.y + r.height / 2, id: 9 }]); await touch('touchEnd', []); await p.waitForTimeout(100)
    ok('first touch (on the stick) asks for full screen', await p.evaluate(() => window.__fs) > 0) }
  ok('touch controls shown', await p.isVisible('#stick') && await p.isVisible('[data-act=fire]'))
  const g = f => p.evaluate(f)
  // Throttle slider: drag to the top.
  { const r = (await center('#thrTrack')).r; await touch('touchStart', [{ x: r.x + r.width / 2, y: r.y + r.height * .9, id: 2 }]); await touch('touchMove', [{ x: r.x + r.width / 2, y: r.y + 2, id: 2 }]); await p.waitForTimeout(200); await touch('touchEnd', [])
    ok('THR slider', await g(() => Input.state.throttle > 1), 'throttle ' + (await g(() => Input.state.throttle)).toFixed(2)) }
  // Stick: drag right and back.
  { const r = (await center('#stick')).r, cx = r.x + r.width / 2, cy = r.y + r.height / 2
    await touch('touchStart', [{ x: cx, y: cy, id: 3 }]); await touch('touchMove', [{ x: cx + r.width * .4, y: cy + r.height * .4, id: 3 }]); await p.waitForTimeout(200)
    const ax = await g(() => ({ ...Input.axes })); await touch('touchEnd', []); await p.waitForTimeout(200); const ax0 = await g(() => ({ ...Input.axes }))
    ok('stick (right + pull)', ax.roll > .5 && ax.pitch > .5, JSON.stringify(ax)); ok('stick recentres', abs(ax0.roll) < .05 && abs(ax0.pitch) < .05) }
  // Get airborne for the weapon tests.
  await g(() => { const S = Game.session, a = S.player; a.reset(new THREE.Vector3(0, 2500, 0), 0, 240, false); a.gearDown = false; a.gear = 0; S.airTime = 20 })
  const w0 = await g(() => Game.session.weapon); await tap('[data-act=weapon]'); const w1 = await g(() => Game.session.weapon)
  ok('WPN changes weapon', w0 !== w1, w0 + ' -> ' + w1)
  await tap('[data-act=weapon]'); await tap('[data-act=weapon]'); ok('WPN cycles back to gun', await g(() => Game.session.weapon) === w0)
  const r0 = await g(() => Game.session.player.stores.gun); await hold('[data-act=fire]', 600); const r1 = await g(() => Game.session.player.stores.gun)
  ok('FIRE (hold) shoots the gun', r1 < r0, r0 + ' -> ' + r1 + ' rounds')
  const fb = () => g(() => { const a = Game.session.player; return (a.flareBursts > 0 ? a.flareBursts : 3) + (a.flareCD > 0 ? ' (reload)' : '') })
  const f0 = await fb(); await tap('[data-act=flare]'); await p.waitForTimeout(800); const f1 = await fb()
  ok('FLR fires a flare burst', f0 !== f1, 'bursts ' + f0 + ' -> ' + f1)
  const gd0 = await g(() => Game.session.player.gearDown); await tap('[data-act=gear]'); const gd1 = await g(() => Game.session.player.gearDown)
  ok('GEAR toggles gear', gd0 !== gd1, gd0 + ' -> ' + gd1); await tap('[data-act=gear]')
  ok('BRK (hold) brakes', (await hold('[data-act=brake]', 300)).brake > 0)
  ok('rudder left', (await hold('[data-act=yawL]', 300)).yaw < -.5); await p.waitForTimeout(500); { const v = await hold('[data-act=yawR]', 500); ok('rudder right', v.yaw > .5, 'yaw ' + v.yaw.toFixed(2)) }
  // TGT: two bandits ahead; one auto-locks, TGT switches to the other and back.
  await g(() => { const S = Game.session, a = S.player; Game._spawnTest && 0
    while (S.enemies.length < 2) { const n = S.enemies.length; Game._step(1 / 30); if (S.enemies.length === n) break } })
  const nE = await g(() => Game.session.enemies.length)
  if (nE < 2) await g(() => { const S = Game.session; S.stageState = 'announce'; S.stageT = 0 })
  for (let i = 0; i < 300 && (await g(() => Game.session.enemies.filter(e => !e.a.crashed).length)) < 1; i++) await g(() => Game._step(1 / 30))
  await g(() => { const S = Game.session; if (S.enemies.length < 2) S.queue.push(S.enemies[0].a.spec) })
  for (let i = 0; i < 30 && (await g(() => Game.session.enemies.length)) < 2; i++) await g(() => Game._step(1 / 30))
  await g(() => { const S = Game.session, a = S.player; S.enemies.forEach((e, i) => { e.a.reset(a.pos.clone().add(new THREE.Vector3((i - .5) * 800, 0, -4000)), 0, 200, false); e.pilot.target = null }); S.locked = null })
  await p.waitForTimeout(400)
  const L = () => g(() => { const S = Game.session; return S.locked ? S.enemies.findIndex(e => e.a === S.locked) : -1 })
  const l0 = await L(); ok('bandit in view locks automatically', l0 >= 0, 'locked #' + l0 + ' of ' + await g(() => Game.session.enemies.length))
  await tap('[data-act=lock]'); const l1 = await L(); const many = await g(() => Game.session.enemies.length) > 1
  ok('TGT switches target', many ? l1 >= 0 && l1 !== l0 : l1 === l0, 'locked #' + l1)
  // Camera and pause buttons.
  const v0 = await g(() => Game.session.view); await tap('#camBtn'); const v1 = await g(() => Game.session.view); ok('camera button', v0 !== v1, v0 + ' -> ' + v1)
  await tap('#pauseBtn'); ok('pause button', await g(() => Game.state) === 'paused')
  const resume = await p.$('#pResume'); if (resume) { await tap('#pResume'); ok('resume', await g(() => Game.state) === 'flying') }
  // Gestures on the flying screen must not be allowed to scroll or zoom the page.
  ok('touch-action none on controls', await g(() => ['#view', '#touchUI', '#stick', '[data-act=fire]'].every(s => getComputedStyle(document.querySelector(s)).touchAction === 'none')))
  console.log(res.join('\n')); console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors'); await b.close()
})()
