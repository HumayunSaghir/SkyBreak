// Hangar renders of aircraft for visual comparison. Usage: node dev/studio.cjs f16c,su35 [yaw] [pitch]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const ids = (process.argv[2] || 'f16c').split(','), yaw = +(process.argv[3] ?? 2.2), pitch = +(process.argv[4] ?? .18)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1200, height: 700 } }); const errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 3, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForTimeout(1500)
  await p.evaluate(() => { document.querySelector('#menu').style.display = 'none' })
  for (const id of ids) {
    await p.evaluate(([id, y, pt]) => { Game.showPreview(id); Game._orbit(y, pt) }, [id, yaw, pitch])
    await p.waitForTimeout(700)
    await p.screenshot({ path: path.join(__dirname, 'st-' + id + (process.env.TAG || '') + '.jpg'), quality: 85 })
  }
  console.log(errs.join('\n') || 'ok'); await b.close()
})()
