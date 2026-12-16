// Incoming missiles vs the player: flares on the DEPLOY FLARES cue (or none). node dev/flaretest.cjs [N]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const N = +(process.argv[2] || 12)
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 400 } }); const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForTimeout(1000)
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 2 })); await p.waitForFunction(() => Game.session)
  const res = await p.evaluate(async N => {
    const S = Game.session, pl = S.player, out = { flares: { hit: 0, safe: 0 }, none: { hit: 0, safe: 0 }, cueLead: [] }
    for (let k = 0; k < N * 2; k++) {
      const useFl = k % 2 === 0
      Weapons.clear(); pl.reset(new THREE.Vector3(0, 4000, 0), 0, 250, false); pl.gearDown = false; pl.gear = 0; for (const h in pl.health) pl.health[h] = 100; pl.fire = 0; pl.flareCD = 0
      const kind = k % 4 < 2 ? 'ir' : 'rdr', R = kind === 'ir' ? 2500 + Math.random() * 2000 : 6000 + Math.random() * 6000
      const ang = Math.random() * TAU, ea = new Aircraft(AIRCRAFT_BY_ID.su35, { ai: true })
      ea.reset(new THREE.Vector3(Math.sin(ang) * R, 4000, Math.cos(ang) * R), 0, 250, false)
      ea.quat.setFromUnitVectors(new THREE.Vector3(0, 0, -1), pl.pos.clone().sub(ea.pos).normalize()); ea.vel.set(0, 0, -250).applyQuaternion(ea.quat)
      const m = Weapons.fireMissile(ea, kind, pl)
      let cued = false, hit = false
      for (let i = 0; i < 30 * 25 && !m.dead; i++) {
        const r = pl.pos.clone().sub(m.pos), d = r.length(), vc = -pl.vel.clone().sub(m.vel).dot(r) / Math.max(1, d)
        if (!cued && vc > 50 && d / vc < 5.5) { cued = true; out.cueLead.push(+(d / vc).toFixed(1)); if (useFl) Input.press('flare') }
        const hp = pl.health.hull; Game._step(1 / 30); if (pl.health.hull < hp) hit = true
      }
      const o = useFl ? out.flares : out.none; if (hit) o.hit++; else o.safe++
      if (k % 4 === 3) await new Promise(r => setTimeout(r, 0))
    }
    out.cueLead = out.cueLead.slice(0, 8).join(' ')
    return out
  }, N)
  console.log(JSON.stringify(res)); console.log(errs.join('\n') || 'no errors'); await b.close()
})()
