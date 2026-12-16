// Flies the whole flight school with a scripted pilot (inputs only) and reports each lesson's time.
// node dev/school.cjs [aircraft]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 800, height: 450 } })
  const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ starter: 'rafale', quality: 0, tutorialDone: false })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  await p.evaluate(ac => Game.start({ aircraft: ac, mode: 'school', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }), process.argv[2] || 'rafale')
  await p.waitForFunction(() => Game.session && Game.state === 'flying', null, { timeout: 60000 })
  const log = await p.evaluate(async () => {
    const S = Game.session, a = S.player, out = [], poll = Input.poll; Input.poll = () => { }
    const ap = new AIPilot(a, 2), V = THREE.Vector3
    const steer = d => { ap.steer(d, .9); Input.axes.pitch = a.input.pitch; Input.axes.roll = a.input.roll; Input.axes.yaw = 0 }
    let last = -1, t = 0, lessonT = 0, texts = []
    for (let i = 0; i < 30 * 480 && Game.state === 'flying' && S.tutorial < 14; i++) {
      t += 1 / 30
      const L = S.tutorial
      if (L !== last) { if (last >= 0) out.push(`lesson ${last + 1} done in ${(t - lessonT).toFixed(1)} s`); last = L; lessonT = t; texts.push(document.querySelector('#tutorial').innerText.replace(/\n/g, ' ')) }
      Input.state.fire = false; Input.axes.pitch = Input.axes.roll = Input.axes.yaw = 0
      const fwd = a.axis(new V(0, 0, -1), new V()), lvl = new V(fwd.x, 0, fwd.z).normalize()
      if (L === 0) Input.state.throttle = 1
      else if (L === 1) { Input.state.throttle = 1; if (a.ias > 78) Input.axes.pitch = .45 }
      else if (L === 2) { if (i % 60 === 0 && !a.gearDown === false) Input.press('gear'); steer(lvl.clone().add(new V(0, .3, 0))) }
      else if (L === 3) steer(lvl.clone().add(new V(0, .35, 0)))
      else if (L === 4) steer(lvl.clone().applyAxisAngle(new V(0, 1, 0), 40 * Math.PI / 180))
      else if (L === 5) steer(lvl.clone().applyAxisAngle(new V(0, 1, 0), -40 * Math.PI / 180))
      else if (L === 6) { Input.state.throttle = 1.15; steer(lvl) }
      else if (L === 7) { Input.state.throttle = .5; steer(lvl) }
      else if (L === 8) { Input.state.throttle = .9; Input.state.fire = true; steer(lvl) }
      else if (L === 9) { if (i % 10 === 0) Input.press('weapon'); steer(lvl) }
      else if (L === 10) { if (i % 15 === 0) Input.press('fire'); steer(lvl) }
      else if (L === 11) { if (i % 15 === 0) Input.press('flare'); steer(lvl) }
      else if (L >= 12 && S.drone) {
        const d = S.drone.a, r = d.pos.clone().sub(a.pos), dist = r.length()
        Input.state.throttle = dist > 1500 ? 1.1 : .8
        steer(r)
        if (L === 13) {
          if (a.stores.ir > 0 && S.weapon !== 'ir') { if (i % 10 === 0) Input.press('weapon') }
          else if (a.stores.ir > 0 && S.seekerState === 2 && i % 45 === 0) Input.press('fire')
          else if (a.stores.ir <= 0) { if (S.weapon !== 'gun' && i % 10 === 0) Input.press('weapon'); if (S.weapon === 'gun' && dist < 900) Input.state.fire = true }
        }
      } else steer(lvl)
      Game._step(1 / 30)
      if (a.crashed) { out.push('PLAYER CRASHED at lesson ' + (L + 1)); break }
      if (i % 30 === 0) await new Promise(r => setTimeout(r, 0))
    }
    if (S.tutorial >= 14) out.push('lesson 14 done in ' + (t - lessonT).toFixed(1) + ' s')
    out.push(`end: tutorial=${S.tutorial} state=${Game.state} kills=${S.kills} total ${t.toFixed(0)} s, msg="${document.querySelector('#tutorial').innerText.replace(/\n/g, ' ')}"`)
    Input.poll = poll
    return out.join('\n') + '\n--- texts:\n' + texts.map((x, i) => '  ' + x).join('\n')
  })
  await p.waitForTimeout(5000)
  console.log(log); console.log('after: state=' + await p.evaluate(() => Game.state) + ' tutorialDone=' + await p.evaluate(() => save.tutorialDone))
  console.log(errs.length ? 'ERRORS ' + errs.join(' | ') : 'no errors'); await b.close()
})()
