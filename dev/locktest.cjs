// A bandit in view locks automatically; WPN does not change the lock; LOCK steps through targets.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'combat', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await p.waitForFunction(() => Game.session && Game.state === 'flying', null, { timeout: 60000 })
  const r = await p.evaluate(async () => {
    const S = Game.session, a = S.player, out = []
    a.reset(new THREE.Vector3(0, 3000, 0), 0, 250, false); a.gearDown = false; a.gear = 0
    for (let i = 0; i < 4000 && !S.enemies.some(e => !e.a.crashed); i++) Game._step(1 / 30)
    const n = S.enemies.filter(e => !e.a.crashed).length
    // Put the bandits ahead, within 8 km.
    S.enemies.forEach((e, k) => { e.a.pos.set(-600 + k * 600, 3000, -5000 - k * 500) })
    const step = () => { for (let i = 0; i < 3; i++) Game._step(1 / 30) }
    step(); out.push('enemies ' + n + ', locked at start: ' + !!S.locked)
    Input.press('weapon'); step(); Input.press('weapon'); step(); out.push('after WPN x2: weapon ' + S.weapon + ', locked ' + !!S.locked + ', seeker ' + S.seekerState)
    const seen = []
    for (let k = 0; k <= n; k++) { Input.press('lock'); step(); seen.push(S.locked ? S.enemies.findIndex(e => e.a === S.locked) : 'none') }
    out.push('LOCK presses -> ' + seen.join(', '))
    return out.join('\n')
  })
  console.log(r); await b.close()
})()
