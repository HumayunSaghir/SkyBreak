// Flight school extras: stuck tips, resume after a crash, earnings kept on exit, skip button,
// small completion reward. node dev/school2.cjs
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const mob = !!process.env.MOBILE, ctx = await b.newContext(mob ? { viewport: { width: 846, height: 412 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 720 } }), p = await ctx.newPage()
  const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => { if (!sessionStorage.getItem('init')) { sessionStorage.setItem('init', 1); localStorage.setItem('skybreak2', JSON.stringify({ starter: 'rafale', quality: 0, tutorialDone: false, coins: 0, xp: 0 })) } })
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  const res = [], ok = (n, c, i = '') => res.push((c ? 'PASS ' : 'FAIL ') + n + (i ? '  ' + i : ''))
  const start = () => p.evaluate(async () => { Game.start({ aircraft: 'rafale', mode: 'school', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }); for (let i = 0; i < 600 && Game.state !== 'flying'; i++) await new Promise(r => setTimeout(r, 100)) })
  // Skip button visible while school is selected and not done.
  ok('skip button shown for new players', await p.isVisible('#skipSchool'))
  // 1. Tip after being stuck on lesson 1.
  await start()
  const tipAt = await p.evaluate(async () => { const S = Game.session; Input.poll = (o => () => { })(Input.poll); Input.state.throttle = 0; let t = 0; while (t < 20) { Game._step(1 / 30); t += 1 / 30; if (document.querySelector('#tutorial .tip')) return t } return -1 })
  ok('tip appears when stuck on a lesson', tipAt > 10 && tipAt < 15, 'after ' + tipAt.toFixed(1) + ' s: ' + await p.evaluate(() => (document.querySelector('#tutorial .tip') || {}).innerText))
  // 2. Reach lesson 8, then crash; XP so far must be banked.
  const xp0 = await p.evaluate(() => save.xp)
  await p.evaluate(() => { const S = Game.session, a = S.player; a.reset(new THREE.Vector3(0, S.elev + 1200, 0), 0, 230, false); a.gearDown = false; a.gear = 0; S.tutorial = 6; S.airTime = 60 })
  await p.evaluate(() => { Input.state.throttle = .5; for (let i = 0; i < 10; i++) Game._step(1 / 30) })   // lesson 7 (afterburner) not done; force progress:
  await p.evaluate(() => { const S = Game.session; for (const k of [6, 7]) { S.tutorial = k; S.tutStep = null; Game._step(1 / 30); Input.state.throttle = k === 6 ? 1.15 : .5; for (let i = 0; i < 90 && S.tutorial === k; i++) Game._step(1 / 30) } })
  const step = await p.evaluate(() => [Game.session.tutorial, save.schoolStep])
  ok('progress saved while flying', step[1] >= 8, 'lesson index ' + step[0] + ', saved ' + step[1])
  // 3. Exit to hangar mid-flight keeps XP / coins.
  await p.evaluate(() => Game.toMenu())
  const xp1 = await p.evaluate(() => save.xp)
  ok('exit to hangar keeps earnings', xp1 > xp0, 'xp ' + xp0 + ' -> ' + xp1)
  // Resume: new school flight runs take-off lessons then jumps to the saved lesson.
  await start()
  const resumed = await p.evaluate(() => { const S = Game.session, a = S.player; S.tutorial = 3; a.reset(new THREE.Vector3(0, S.elev + 1100, 0), 0, 230, false); a.gearDown = false; a.gear = 0; for (let i = 0; i < 10; i++) Game._step(1 / 30); return [S.tutorial, save.schoolStep, document.querySelector('#tutorial').innerText.split('\n')[0]] })
  ok('resumes at the saved lesson after take-off', resumed[0] === resumed[1] && resumed[0] >= 8, JSON.stringify(resumed))
  // Completion reward (first time) is small.
  const c0 = await p.evaluate(() => save.coins)
  await p.evaluate(async () => { const S = Game.session; S.tutorial = 12; S.tutStep = null; for (let i = 0; i < 300 && !S.drone; i++) { Game._step(1 / 30); await new Promise(r => setTimeout(r, 20)) }
    S.tutorial = 13; S.tutStep = null; S.drone.a.crashed = true; for (let i = 0; i < 5; i++) Game._step(1 / 30) })
  const cont = await p.evaluate(() => [Game.state, Game.session.mode])
  ok('flight continues in free flight after completion', cont[0] === 'flying' && cont[1] === 'free', JSON.stringify(cont))
  await p.evaluate(() => Game.toMenu())   // banks the flight's earnings
  const done = await p.evaluate(() => [save.tutorialDone, save.schoolStep, save.coins])
  ok('completion reward is small', done[0] && done[2] - c0 <= 40, 'coins +' + (done[2] - c0) + ', schoolStep reset ' + done[1])
  // 4. Skip button: fresh save, press skip.
  await p.evaluate(() => { save.tutorialDone = false; store() }); await p.reload(); await p.waitForSelector('#menu:not([hidden])')
  if (mob) await p.tap('#skipSchool'); else await p.click('#skipSchool'); await p.waitForTimeout(300)
  ok('skip marks school done and selects Free flight', await p.evaluate(() => save.tutorialDone && document.querySelector('#modeSeg .on').innerText.includes('Free')) && !(await p.isVisible('#skipSchool')))
  console.log(res.join('\n')); console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors'); await b.close()
})()
