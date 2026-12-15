const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--window-position=0,0'] })
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 2, tutorialDone: true, aircraft: 'j20' })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.waitForTimeout(6000); if (process.env.NOSH) await p.evaluate(() => { const ms = Game._menuScene; ms.traverse(o => { if (o.isLight) o.castShadow = false; if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true) }) })
  for (const [i, y] of [[0, 0.6], [1, 0.9], [2, 1.2], [3, 2.4]].entries()) { await p.evaluate(y => Game._orbit(y[1], .12), y); await p.waitForTimeout(500); await p.screenshot({ path: path.join(__dirname, 'menu-' + i + '.jpg'), clip: { x: 330, y: 150, width: 700, height: 420 } }) }
  await b.close()
})()
