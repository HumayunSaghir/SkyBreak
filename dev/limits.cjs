// Edge cases: endless climb at full afterburner, and flying straight for a long way. node dev/limits.cjs
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 800, height: 450 } })
  const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  for (const test of ['climb', 'far']) {
    await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
    await p.waitForFunction(() => Game.session && Game.state === 'flying', null, { timeout: 60000 })
    console.log(test, await p.evaluate(async test => {
      const S = Game.session, a = S.player, poll = Input.poll; Input.poll = () => { }
      a.reset(new THREE.Vector3(0, 3000, 0), 0, 300, false); a.gearDown = false; a.gear = 0; S.airTime = 20
      const log = []; let maxAlt = 0, minIas = 1e9
      for (let i = 0; i < 30 * (test === 'climb' ? 240 : 900); i++) {
        Input.state.throttle = 1.15; Input.axes.roll = 0; Input.axes.yaw = 0
        // climb: hold a 25 deg climb attitude; far: hold level flight.
        const pitch = Math.asin(a.axis(new THREE.Vector3(0, 0, -1), new THREE.Vector3()).y), want = test === 'climb' ? 25 * Math.PI / 180 : (3000 - a.pos.y) / 3000 * .1
        Input.axes.pitch = Math.max(-1, Math.min(1, (want - pitch) * 3 - a.vel.y * (test === 'far' ? .01 : 0)))
        if (test === 'far') { a.fuel = a.spec.fuel } // isolate distance from fuel
        Game._step(1 / 30)
        maxAlt = Math.max(maxAlt, a.pos.y); if (a.pos.y > 5000) minIas = Math.min(minIas, a.ias)
        if (i % (30 * 30) === 0) log.push(`t=${i / 30 | 0}s alt=${a.pos.y | 0} dist=${(Math.hypot(a.pos.x, a.pos.z) / 1000).toFixed(0)}km ias=${a.ias * 3.6 | 0} mach=${(a.mach || 0).toFixed(2)} thr=${(a.thrust / 1000 || 0) | 0}kN ${a.crashed ? 'CRASHED' : ''}${isFinite(a.pos.x + a.pos.y + a.vel.x) ? '' : ' NaN!'} ${Game.state}`)
        if (Game.state !== 'flying') break
      }
      Input.poll = poll
      // Draw a few frames out there to make sure rendering copes.
      await new Promise(r => setTimeout(r, 1500))
      log.push(`end alt=${a.pos.y | 0} dist=${(Math.hypot(a.pos.x, a.pos.z) / 1000).toFixed(0)}km state=${Game.state} maxAlt=${maxAlt | 0} minIAS(>5km)=${minIas * 3.6 | 0}`)
      return '\n  ' + log.join('\n  ')
    }, test))
    await p.screenshot({ path: path.join(__dirname, `limits-${test}.jpg`), quality: 70 })
    await p.evaluate(() => Game.toMenu())
  }
  console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors'); await b.close()
})()
