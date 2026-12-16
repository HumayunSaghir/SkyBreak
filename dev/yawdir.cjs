// Which way does the nose swing for E (yaw right) on the ground and in the air? Reference: right bank turn.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 960, height: 540 } })
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await p.waitForFunction(() => Game.session && Game.state === 'flying', null, { timeout: 60000 })
  // Nose movement toward the jet's right wing (local +X), in degrees: + = yaw right.
  const snap = () => p.evaluate(() => { const a = Game.session.player; return { f: a.axis(new THREE.Vector3(0, 0, -1), new THREE.Vector3()).toArray(), r: new THREE.Vector3(1, 0, 0).applyQuaternion(a.quat).toArray(), rwY: new THREE.Vector3(1, 0, 0).applyQuaternion(a.quat).y } })
  let s0
  const hdg = async () => { const s = await snap(); if (!s0) { s0 = s; return 0 } const v = s.f[0] * s0.r[0] + s.f[1] * s0.r[1] + s.f[2] * s0.r[2]; const out = Math.asin(Math.max(-1, Math.min(1, v))) * 180 / Math.PI; s0 = null; return out }
  const hold = async (key, ms) => { await p.keyboard.down(key); await p.waitForTimeout(ms); await p.keyboard.up(key) }
  // Ground: taxi at ~15 m/s.
  await p.evaluate(() => { Input.state.throttle = .5 }); await p.waitForTimeout(2500); await p.evaluate(() => { Input.state.throttle = .2 })
  s0 = null; let h0 = await hdg(); await hold('KeyE', 1200); console.log('ground E: heading change', ((await hdg()) - h0).toFixed(1))
  s0 = null; h0 = await hdg(); await hold('KeyQ', 1200); console.log('ground Q: heading change', ((await hdg()) - h0).toFixed(1))
  // Air.
  for (const [k, n] of [['KeyE', 'air E'], ['KeyQ', 'air Q'], ['KeyD', 'air roll right (D)']]) {
    await p.evaluate(() => { const a = Game.session.player; a.reset(new THREE.Vector3(0, 2000, 0), 0, 220, false); a.gearDown = false; a.gear = 0; Input.state.throttle = .8 })
    await p.waitForTimeout(800); s0 = null; h0 = await hdg(); await hold(k, k === 'KeyD' ? 250 : 1500); await p.waitForTimeout(300)
    console.log(n + ': heading change', ((await hdg()) - h0).toFixed(1), 'right wing y', (await snap()).rwY.toFixed(2))
  }
  await b.close()
})()
