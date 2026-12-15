const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 360 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  for (const ac of (process.argv[2] || 'f16c,j35').split(',')) for (const brake of [false, true]) {
    await p.evaluate(([ac, mode]) => Game.start({ aircraft: ac, mode, map: 0, time: 1, weather: 0, assisted: true, difficulty: 0 }), [ac, process.env.MODE || 'free'])
    await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
    if (brake) await p.keyboard.down('KeyB'); await p.keyboard.down('KeyZ')
    console.log(ac, 'brake=' + brake, await p.evaluate(brake => {
      const S = Game.session, a = S.player; const l0 = 'start ' + Math.round(a.ias*3.6) + 'kmh alt' + Math.round(a.pos.y) + ' gear' + a.gear + ' thr' + Input.state.throttle.toFixed(2) + ' pitch' + (a.euler().x*57.3).toFixed(1)
      Input.state.throttle = 0; Input.state.brake = brake
      const out = []; for (let t = 0; t <= 15 * 60; t++) { Input.update && Input.update(1 / 60); Game._step(1 / 60); if (t % 180 === 0) out.push('t' + t / 60 + ' ' + Math.round(a.ias * 3.6) + 'kmh alt' + Math.round(a.pos.y) + ' ab' + a.airbrake.toFixed(1) + ' rpm' + a.rpm.toFixed(2)) }
      Game.toMenu && Game.toMenu(); return l0 + ' || ' + out.join(' | ')
    }, brake)); await p.keyboard.up('KeyB'); await p.keyboard.up('KeyZ')
  }
  await b.close()
})()
