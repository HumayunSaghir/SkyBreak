// Hold E (or Q) for 5 s in the air and log the world heading change and bank every 0.5 s.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 960, height: 540 } })
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  for (const [ac, assisted] of [['f16c', true], ['mig21', false]]) {
    await p.evaluate(([ac, assisted]) => Game.start({ aircraft: ac, mode: 'free', map: 0, time: 1, weather: 0, assisted, difficulty: 1 }), [ac, assisted])
    await p.waitForFunction(() => Game.session && Game.state === 'flying', null, { timeout: 60000 })
    for (const key of ['KeyE', 'KeyQ']) {
      await p.evaluate(() => { const a = Game.session.player; a.reset(new THREE.Vector3(0, 2500, 0), 0, 230, false); a.gearDown = false; a.gear = 0; Input.state.throttle = .8 })
      await p.waitForTimeout(1000)
      const st = () => p.evaluate(() => { const a = Game.session.player, f = a.axis(new THREE.Vector3(0, 0, -1), new THREE.Vector3()), r = new THREE.Vector3(1, 0, 0).applyQuaternion(a.quat); const v = a.vel; return { h: Math.atan2(f.x, -f.z) * 180 / Math.PI, tr: Math.atan2(v.x, -v.z) * 180 / Math.PI, bank: Math.asin(-r.y) * 180 / Math.PI } })
      const s0 = await st(); const log = []
      await p.keyboard.down(key)
      for (let i = 1; i <= 10; i++) { await p.waitForTimeout(500); const s = await st(); let dh = s.h - s0.h; if (dh > 180) dh -= 360; if (dh < -180) dh += 360; let dt = s.tr - s0.tr; log.push(`${(i / 2).toFixed(1)}s nose${dh.toFixed(1)} path${dt.toFixed(1)}`) }
      await p.keyboard.up(key)
      console.log(ac, assisted ? 'assist' : 'manual', key, '|', log.join('  '))
    }
    await p.evaluate(() => Game.toMenu())
  }
  console.log('(h+ = heading turns right, b+ = right wing down)'); await b.close()
})()
