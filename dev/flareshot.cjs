const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const tag = process.argv[2] || 'a'
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 2, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: +(window.__T || 1), weather: 0, assisted: true, difficulty: 1 }))
  await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  await p.evaluate(() => { const S = Game.session, pl = S.player; pl.reset(new THREE.Vector3(0, 2500, 0), 0, 230, false); pl.gearDown = false; pl.gear = 0; Input.state.throttle = .8; document.querySelector('#hudCanvas').style.visibility = 'hidden'; Input.press('flare') })
  for (const [i, t] of [500, 700, 900].entries()) { await p.waitForTimeout(t); await p.screenshot({ path: path.join(__dirname, `fl-${tag}${i}.jpg`), quality: 90, clip: { x: 240, y: 160, width: 800, height: 450 } }) }
  console.log(errs.join('\n') || 'no errors'); await b.close()
})()
