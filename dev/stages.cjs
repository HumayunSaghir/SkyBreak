// Combat stage flow: invulnerable player auto-fires at bandits; logs stage transitions. node dev/stages.cjs [maxStage] [aircraft]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const maxStage = +(process.argv[2] || 3), ac = process.argv[3] || 'f16c'
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); const errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)) })
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForTimeout(1000)
  await p.evaluate(ac => Game.start({ aircraft: ac, mode: 'combat', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }), ac); await p.waitForFunction(() => Game.session)
  const log = await p.evaluate(async maxStage => {
    const S = Game.session, pl = S.player, out = []; let last = ''
    pl.reset(new THREE.Vector3(0, 4000, 0), 0, 260, false); pl.gearDown = false; pl.gear = 0; Input.state.throttle = .95; S.airTime = 10
    let cool = 0
    for (let f = 0; f < 60 * 60 * 8; f++) {
      for (const h in pl.health) pl.health[h] = 100; pl.fire = 0
      Game._step(1 / 30); cool -= 1 / 30
      const st = S.stage + ':' + S.stageState
      if (st !== last) { last = st; out.push(`t=${S.time.toFixed(0)} stage ${st} stores ir=${pl.stores.ir} rdr=${pl.stores.rdr} gun=${pl.stores.gun} fl=${pl.stores.flares} fuel=${Math.round(pl.fuel)} enemies=${S.enemies.filter(e => !e.a.crashed).length}`) }
      if (S.stageState === 'fight' && S.spawned && !out.some(l => l.startsWith('spawn ' + S.stage))) { out.push('spawn ' + S.stage + ': ' + S.enemies.filter(e => !e.a.crashed).map(e => e.a.spec.id + '@' + (e.a.pos.distanceTo(pl.pos) / 1000).toFixed(1) + 'km').join(', ')) }
      if (!S.locked && S.enemies.some(e => !e.a.crashed) && !(S.lockTry > 0)) { Input.press('lock'); S.lockTry = 15 } S.lockTry = (S.lockTry || 0) - 1
      if (cool <= 0 && S.locked) { S.weapon = pl.stores.ir > 0 ? 'ir' : 'rdr'; Input.press('fire'); cool = 3 }
      // keep pointing at the locked target
      if (S.locked) { const d = S.locked.pos.clone().sub(pl.pos).normalize(); pl.quat.setFromUnitVectors(new THREE.Vector3(0, 0, -1), d); pl.vel.copy(d).multiplyScalar(260) }
      if (S.stage > maxStage) break
      if (f % 600 === 0) await new Promise(r => setTimeout(r, 0))
    }
    out.push('kills=' + S.kills + ' cleared=' + S.stagesCleared + ' missilesFlying=' + Weapons.missiles.length)
    return out
  }, maxStage)
  console.log(log.join('\n')); await p.screenshot({ path: path.join(__dirname, 'stages.jpg') }); console.log(errs.join('\n') || 'no errors'); await b.close()
})()
