// Real-keyboard test: throttle keys, takeoff attitude trace, weapon switch and launch.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []
  p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForTimeout(1500)
  await p.evaluate(([ac, mode]) => Game.start({ aircraft: ac, mode, map: 0, time: 1, weather: 0, assisted: true, difficulty: 0 }), [process.env.AC || 'f16c', process.env.MODE || 'free'])
  await p.waitForFunction(() => Game.session, null, { timeout: 30000 }); await p.waitForTimeout(500)
  const st = () => p.evaluate(() => { const a = Game.session.player, e = new THREE.Euler().setFromQuaternion(a.quat, 'YXZ'); return `thr=${Input.state.throttle.toFixed(2)} ias=${(a.ias*3.6||0).toFixed(0)} alt=${a.alt?.toFixed(1)} gnd=${a.onGround} pitch=${(e.x*57.3).toFixed(2)} roll=${(e.z*57.3).toFixed(2)} wpn=${a.weapon} msl=${Weapons.missiles?.length}` })
  await p.keyboard.down('ShiftLeft'); await p.waitForTimeout(1500); await p.keyboard.up('ShiftLeft'); console.log('after shift', await st())
  await p.keyboard.down('KeyZ'); await p.waitForTimeout(600); await p.keyboard.up('KeyZ'); console.log('after Z', await st())
  await p.keyboard.down('ShiftLeft'); await p.waitForTimeout(3000); await p.keyboard.up('ShiftLeft')
  for (let i = 0; i < 70; i++) {
    const s = await st(); if (i % 2 == 0) console.log((i * .25).toFixed(2), s)
    const ias = +s.match(/ias=(\d+)/)[1]
    if (ias > 270 && i < 60) await p.keyboard.down('KeyS'); else await p.keyboard.up('KeyS')
    if (/alt=([\d.]+)/.exec(s) && +/alt=([\d.]+)/.exec(s)[1] > 40) await p.keyboard.up('KeyS')
    await p.waitForTimeout(250)
  }
  await p.keyboard.press('KeyG'); await p.keyboard.press('KeyR'); await p.waitForTimeout(200); console.log('after R', await st())
  await p.keyboard.press('Space'); await p.waitForTimeout(300); console.log('after Space', await st())
  console.log(errs.join('\n') || 'no errors'); await b.close()
})()
