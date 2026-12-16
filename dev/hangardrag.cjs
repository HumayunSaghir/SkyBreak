// Phone hangar: drag the jet with touch, check it follows, then resumes spinning. node dev/hangardrag.cjs
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' })
  const ctx = await b.newContext({ viewport: { width: 846, height: 412 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true }), p = await ctx.newPage()
  p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 1, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 }); await p.waitForTimeout(1500)
  const cdp = await ctx.newCDPSession(p), T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts })
  const yaw = () => p.evaluate(() => Game._orbitYaw())
  // Find a spot over the 3D view that is not covered by menu panels.
  const spot = await p.evaluate(() => { for (let y = 120; y < innerHeight - 60; y += 20) for (let x = 60; x < innerWidth - 60; x += 20) if (document.elementFromPoint(x, y) && document.elementFromPoint(x, y).id === 'view') return { x, y }; return null })
  console.log('free 3D spot', JSON.stringify(spot))
  for (let round = 0; round < 3; round++) {
    const y0 = await yaw(); let x = spot.x
    await T('touchStart', [{ x, y: spot.y, id: 1 }])
    for (let i = 0; i < 12; i++) { x += 12; await T('touchMove', [{ x, y: spot.y, id: 1 }]); await p.waitForTimeout(30) }
    const y1 = await yaw(); await p.waitForTimeout(400); const y1b = await yaw()
    for (let i = 0; i < 12; i++) { x -= 12; await T('touchMove', [{ x, y: spot.y, id: 1 }]); await p.waitForTimeout(30) }
    const y2 = await yaw(); await T('touchEnd', [])
    await p.waitForTimeout(1000); const y3 = await yaw(); await p.waitForTimeout(2500); const y4 = await yaw(); await p.waitForTimeout(500); const y5 = await yaw()
    console.log(`round ${round}: drag right ${(y1 - y0).toFixed(2)}, holds still ${(y1b - y1).toFixed(3)}, drag back ${(y2 - y1b).toFixed(2)}, 1 s after release ${(y3 - y2).toFixed(3)}, spinning again ${(y5 - y4).toFixed(3)}`)
  }
  await b.close()
})()
