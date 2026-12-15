// Physics check: level top speed at 11 km in full afterburner vs published max Mach.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForTimeout(1500)
  const ids = (process.argv[2] || 'f22,f35,f16c,f15e,mig21,su35,rafale,f4e,jf17,typhoon').split(',')
  await p.evaluate(() => { window.CLEAN = 1; window.TSIM = 900 });
  const res = await p.evaluate(ids => {
    Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 0 })
    return ids.map(id => {
      const a = new Aircraft(AIRCRAFT_BY_ID[id]); a.reset(new THREE.Vector3(0, 11000, 0), 0, 280, false)
      a.gearDown = false; a.gear = 0; a.flaps = 0; a.rpm = 1; if (window.CLEAN) { a.stores.ir = a.stores.rdr = 0 }
      const env = { assisted: true, wind: false, infiniteFuel: true }, dt = 1 / 120
      let t = 0
      for (; t < (window.TSIM || 400); t += dt) {
        a.input.throttle = 1.15; a.input.roll = 0; a.input.yaw = 0
        // simple altitude hold through the stick
        a.input.pitch = Math.max(-1, Math.min(1, (11000 - a.pos.y) * .002 - a.vel.y * .03))
        a.update(dt, env); if (a.crashed) break
      }
      // sea-level max sustained G at 0.9M-ish: quick turn-rate check at 5 km, 800 km/h
      return `${id.padEnd(8)} M=${a.mach.toFixed(2)} (spec ${a.spec.maxMach}) alt=${a.pos.y.toFixed(0)} crashed=${a.crashed}`
    })
  }, ids)
  console.log(res.join('\n')); console.log(errs.join('\n') || 'no errors'); await b.close()
})()
