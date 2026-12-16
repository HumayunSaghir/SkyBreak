// UI flow test: menu clicks, pause, hangar dialog, mobile layout with touch controls.
const { chromium, devices } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const url = pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href + '?dev'
const shot = (p, n) => p.screenshot({ path: path.join(__dirname, n + '.jpg'), quality: 70 })
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const errs = []
  const watch = p => { p.on('pageerror', e => errs.push('PAGEERROR ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) }) }
  try {
    // Desktop.
    const p = await b.newPage({ viewport: { width: 1366, height: 768 } }); watch(p)
    await p.goto(url); await p.waitForTimeout(2000)
    await p.click('[data-open=settings]'); await p.waitForTimeout(400); await shot(p, 'u-settings'); await p.keyboard.press('Escape')
    await p.click('#fleetList button[data-id="mig29"]'); await p.waitForTimeout(800)
    await p.click('#modeSeg button:nth-child(2)'); await p.click('#mapSeg button:nth-child(4)'); await p.click('#timeSeg button:nth-child(3)')
    await shot(p, 'u-menu2')
    await p.click('#fly'); await p.waitForTimeout(3000)
    await p.keyboard.press('Escape'); await p.waitForTimeout(400); await shot(p, 'u-pause')
    await p.click('#pResume'); await p.waitForTimeout(300)
    await p.keyboard.press('c'); await p.keyboard.press('c'); await p.waitForTimeout(1500); await shot(p, 'u-orbit')
    console.log('state', await p.evaluate(() => Game.state + ' ' + Game.session.view + ' ' + Game.session.player.spec.id))
    await p.close()
    // Mobile landscape.
    const m = await b.newContext({ ...devices['iPhone 13 landscape'] }); const mp = await m.newPage(); watch(mp)
    await mp.goto(url); await mp.waitForTimeout(2500); await shot(mp, 'u-mobile-menu')
    await mp.tap('#fly'); await mp.waitForTimeout(3500); await shot(mp, 'u-mobile-flight')
    console.log('mobile touch', await mp.evaluate(() => Input.touch + ' ' + document.body.className))
  } finally { await b.close() }
  console.log(errs.length ? errs.join('\n') : 'no errors')
})()
