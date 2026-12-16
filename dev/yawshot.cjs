// Chase-view frames while holding E in the air (real GPU, laptop-like window).
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const view = process.argv[2] || 'chase'
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--window-position=0,0', '--window-size=1300,760'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 2, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await p.waitForFunction(() => Game.session && Game.state === 'flying' && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  await p.evaluate(v => { const a = Game.session.player; a.reset(new THREE.Vector3(0, 800, 0), 0, 230, false); a.gearDown = false; a.gear = 0; Input.state.throttle = .8; Game.session.view = v }, view)
  await p.waitForTimeout(1500)
  await p.screenshot({ path: path.join(__dirname, `yaw-${view}-0.jpg`), quality: 80 })
  await p.keyboard.down('KeyE')
  for (const t of [1, 2.5, 4]) { await p.waitForTimeout(t === 1 ? 1000 : 1500); await p.screenshot({ path: path.join(__dirname, `yaw-${view}-${t}.jpg`), quality: 80 }) }
  await p.keyboard.up('KeyE'); await b.close()
})()
