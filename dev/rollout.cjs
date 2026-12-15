const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  for (const ac of (process.argv[2] || 'f16c').split(',')) {
    await p.evaluate(ac => Game.start({ aircraft: ac, mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 0 }), ac)
    await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
    if (!process.env.NOBRAKE) await p.keyboard.down('KeyB')
    console.log(ac, await p.evaluate(v0 => {
      const S = Game.session, a = S.player, z0 = a.pos.z; a.vel.set(0, 0, -v0); Input.state.throttle = 0
      const out = []; let t = 0
      for (; t < 60 * 60; t++) { Input.update && Input.update(1 / 60); Input.state.throttle = 0; Game._step(1 / 60); if (t % 120 === 0) out.push(Math.round(a.groundSpeed * 3.6) + 'kmh@' + Math.round(z0 - a.pos.z) + 'm'); if (a.groundSpeed < 1 || a.crashed) break }
      return 'stop ' + Math.round(z0 - a.pos.z) + 'm in ' + (t / 60).toFixed(1) + 's crashed=' + !!a.crashed + ' runway halfLen=' + Base.RUNWAY.halfLength + ' start z=' + Math.round(z0) + ' :: ' + out.join(' ')
    }, +(process.env.V0 || 70)))
    await p.keyboard.up('KeyB')
  }
  await b.close()
})()
