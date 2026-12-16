// Missile hit rate: N scripted shots against an evading AI. node dev/pk.cjs [ir|rdr] [N] [difficulty] [range]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const kind = process.argv[2] || 'ir', N = +(process.argv[3] || 20), diff = +(process.argv[4] || 1), R = +(process.argv[5] || (kind === 'ir' ? 3500 : 12000))
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 400 } }); const errs = []
  p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(process.env.BUILD || path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForTimeout(1000)
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 })); await p.waitForFunction(() => Game.session)
  await Promise.all(['mig29', 'su35'].map(id => p.evaluate(id => Models.ensure(id), id)))
  const res = await p.evaluate(async ([kind, N, diff, R]) => {
    const S = Game.session, pl = S.player, scene = S.model.parent, out = { hit: 0, miss: 0, notes: [] }
    for (let k = 0; k < N; k++) {
      for (const e of S.enemies) { scene.remove(e.model) } S.enemies.length = 0; Weapons.clear()
      pl.reset(new THREE.Vector3(0, 4000, 0), 0, 260, false); for (const h in pl.health) pl.health[h] = 100; pl.fire = 0; pl.gearDown = false; pl.gear = 0; pl.stores.ir = 4; pl.stores.rdr = 4; Input.state.throttle = 1
      const spec = AIRCRAFT_BY_ID[k % 2 ? 'mig29' : 'su35'], ea = new Aircraft(spec, { ai: true }); ea.gunDef = Weapons.gunFor(spec)
      // Target ahead within +-20 deg, random heading (aspect).
      const brg = (Math.random() - .5) * 40 * DEG, pos = new THREE.Vector3(Math.sin(brg) * -R, 4000 + (Math.random() - .5) * 600, -Math.cos(brg) * R)
      ea.reset(pos, Math.random() * TAU, 240, false); ea.gearDown = false; ea.gear = 0; ea.rpm = .95
      const model = Models.build(spec); scene.add(model); ea.model = model
      const pilot = new AIPilot(ea, diff); pilot.target = pl; pilot.d = Object.assign({}, pilot.d, { gunRange: 0, irCool: 1e9, rdrCool: 1e9, useRadar: false }); pilot.cool.ir = pilot.cool.rdr = 1e9
      S.enemies.push({ id: 'pk' + k, a: ea, model, pilot, gone: 0 })
      S.weapon = kind; S.locked = ea
      for (let i = 0; i < 10; i++) Game._step(1 / 30)
      Input.press ? Input.press('fire') : (Input.state.pressed = Object.assign(Input.state.pressed || {}, { fire: true }))
      Game._fire && Game._fire()
      Game._step(1 / 30); const ms = Weapons.missiles.filter(m => m.owner === pl); const m0 = ms[0]; let minD = 1e9, why = ''
      let killed = false
      for (let i = 0; i < 30 * 40 && !killed; i++) { Game._step(1 / 30); if (ea.crashed) killed = true; if (m0 && !m0.dead) { minD = Math.min(minD, m0.pos.distanceTo(ea.pos)); why = (m0.lost ? 'lost ' : '') + (m0.target && m0.target.decoy ? 'decoy ' : '') + 't=' + m0.t.toFixed(1) + ' v=' + m0.vel.length().toFixed(0) } }
      if (k < 8) out.notes.push({ fired: ms.length, tgt: m0 && (m0.target === ea ? 'ea' : m0.target ? 'other' : 'none'), minD: Math.round(minD), why, hp: Math.round(ea.health.hull), seeker: Weapons.irSeeker(pl, ea), lock: Weapons.canRadarLock(pl, ea) })
      if (killed) out.hit++; else out.miss++
      if (k % 5 === 4) await new Promise(r => setTimeout(r, 0))
    }
    return out
  }, [kind, N, diff, R])
  console.log(kind, 'diff', diff, 'range', R, JSON.stringify(res)); console.log(errs.join('\n') || 'no errors'); await b.close()
})()
