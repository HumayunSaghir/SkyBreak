// Broad smoke test: every mode x map, rotating times/weather/jets, real frames + simulated steps.
// Checks for page errors, NaN state, HUD/flight UI, pause/resume, cameras, exit to menu. node dev/smoke.cjs
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1024, height: 576 } }); const errs = []
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.stack.slice(0, 300))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)) })
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href + '?dev'); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  const jets = ['f16c', 'su57', 'f14', 'm2000', 'j20', 'rafale', 'mig21', 'f15e', 'typhoon', 'jf17', 'f22', 'su30mki', 'fa18e', 'gripen', 'j10c', 'f35']
  const modes = ['free', 'combat', 'landing', 'school']; let i = 0, fails = 0
  for (const mode of modes) for (let map = 0; map < 4; map++) {
    const o = { aircraft: jets[i % jets.length], mode, map, time: i % 4, weather: i % 3, assisted: i % 2 === 0, difficulty: i % 3 }; i++
    const n0 = errs.length
    await p.evaluate(o => Game.start(o), o); await p.waitForFunction(() => Game.state === 'flying' && Game.session, null, { timeout: 60000 })
    await p.waitForTimeout(700)
    const r = await p.evaluate(async () => {
      const S = Game.session, a = S.player
      const keys = Input.keys; if (a.onGround) { Input.state.throttle = 1; for (let f = 0; f < 60 * 40 && (a.onGround || a.pos.y - S.elev < 150); f++) { keys.pull = a.ias > a.spec.vApproach * .95 && a.pitchAngle < 10 * DEG; keys.push = !a.onGround && a.pitchAngle > 14 * DEG; if (!a.onGround && a.gearDown && a.pos.y - S.elev > 30) Input.press('gear'); Game._step(1 / 60) } keys.pull = keys.push = false }
      for (let f = 0; f < 60 * 15; f++) { Game._step(1 / 60); if (f % 240 === 0) await new Promise(r => setTimeout(r, 0)) }
      Input.press('camera'); Game._step(1 / 60); Input.press('camera'); Game._step(1 / 60)
      Game.pause(); const paused = Game.state; document.querySelector('#pResume') && document.querySelector('#pResume').click(); const resumed = Game.state
      const bad = [a.pos.x, a.pos.y, a.pos.z, a.vel.length(), a.ias].some(v => !isFinite(v))
      return { st: Game.state, paused, resumed, bad, alt: Math.round(a.pos.y), ias: Math.round(a.ias), crashed: a.crashed, reason: S.reason || '', hud: !document.querySelector('#flight').hidden }
    })
    await p.waitForTimeout(500)
    // A passive scripted pilot can be shot down in combat: that is gameplay, not a failure.
    const shot = mode === 'combat' && r.reason === 'Shot down'
    const ok = !r.bad && (shot || r.paused === 'paused' && r.resumed === 'flying') && r.hud && errs.length === n0
    // Leave no dialog (revive offer) open before the next flight.
    await p.evaluate(() => { const d = document.querySelector('#dlg'); if (d.open) { const no = document.querySelector('#rvNo'); if (no) no.click(); d.open && d.close() } Game.toMenu() }); await p.waitForTimeout(300)
    if (!ok) fails++
    console.log((ok ? 'ok  ' : 'FAIL') + ` ${mode.padEnd(7)} map${map} ${o.aircraft.padEnd(7)} t${o.time} w${o.weather}`, JSON.stringify(r), errs.slice(n0).join(' | '))
    await p.evaluate(() => Game.toMenu()); await p.waitForTimeout(300)
  }
  console.log(fails ? fails + ' FAILED' : 'all passed'); console.log(errs.join('\n') || 'no errors'); await b.close()
})()
