const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
  ; (async () => {
    const tag = process.argv[2] || 'a', map = +(process.argv[3] || 0)
    const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11'] })
    const p = await b.newPage({ viewport: { width: 1536, height: 864 }, deviceScaleFactor: 1.25 }); const errs = []; p.on('pageerror', e => errs.push(e.message))
    await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 2, tutorialDone: true })))
    await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
    await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
    await p.evaluate(map => Game.start({ aircraft: 'f16c', mode: 'free', map, time: 1, weather: 0, assisted: true, difficulty: 1 }), map)
    await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
    for (const alt of [800, 3000, 7000]) {
      await p.evaluate(alt => { const a = Game.session.player; a.reset(new THREE.Vector3(2000, alt, 6000), 0, 250, false); a.gearDown = false; a.gear = 0; Input.state.throttle = .8; document.querySelector('#hudCanvas').style.visibility = 'hidden' }, alt)
      await p.waitForTimeout(2500)
      await p.screenshot({ path: path.join(__dirname, `alt-${tag}-${alt}.png`) })
    }
    console.log(errs.join('\n') || 'no errors'); await b.close()
  })()
