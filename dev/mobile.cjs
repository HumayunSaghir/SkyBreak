// Phone / tablet check: menu, in-flight HUD + touch controls, pause, results, and the portrait rotate prompt,
// as a touch device. Usage: node dev/mobile.cjs [WxH,...] (default: common phones and tablets, landscape)
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const sizes = (process.argv[2] || '740x360,844x390,915x412,1024x768,1180x820').split(',')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  for (const sz of sizes) {
    const [w, h] = sz.split('x').map(Number), errs = [], tag = path.join(__dirname, 'mob-' + sz)
    const ctx = await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 })
    const p = await ctx.newPage(); p.on('pageerror', e => errs.push(e.message))
    await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
    await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
    await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 }); await p.waitForTimeout(800)
    await p.screenshot({ path: tag + '-menu.jpg', quality: 70 })
    const rot = await p.evaluate(() => !document.querySelector('#rotate').hidden)
    if (w < h) { console.log(sz, 'portrait: rotate prompt', rot ? 'shown' : 'NOT shown'); await ctx.close(); continue }
    await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'combat', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 })); await p.waitForFunction(() => Game.state === 'flying')
    await p.evaluate(async () => { const S = Game.session, a = S.player; a.reset(new THREE.Vector3(0, 3000, 0), 0, 260, false); a.gearDown = false; a.gear = 0; S.airTime = 10; for (let i = 0; i < 60 * 40 && S.stageState !== 'fight'; i++) { Game._step(1 / 30); if (i % 300 === 0) await new Promise(r => setTimeout(r, 0)) } for (let i = 0; i < 60; i++) Game._step(1 / 30) })
    await p.waitForTimeout(1200); await p.screenshot({ path: tag + '-flight.jpg', quality: 70 })
    // Touch controls: sizes and overlaps with each other.
    const tc = await p.evaluate(() => [...document.querySelectorAll('#touchUI button, #stick, #thrTrack')].filter(e => e.offsetParent).map(e => { const r = e.getBoundingClientRect(); return (e.id || e.textContent.trim()) + ':' + Math.round(r.width) + 'x' + Math.round(r.height) }).join(' '))
    // Portrait while flying: prompt + pause.
    await p.setViewportSize({ width: h, height: w }); await p.waitForTimeout(500)
    const pr = await p.evaluate(() => ({ prompt: !document.querySelector('#rotate').hidden, state: Game.state }))
    await p.screenshot({ path: tag + '-portrait.jpg', quality: 70 })
    await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(500)
    await p.screenshot({ path: tag + '-pause.jpg', quality: 70 })
    const back = await p.evaluate(() => ({ prompt: !document.querySelector('#rotate').hidden, state: Game.state }))
    console.log(sz, 'controls', tc, '| portrait', JSON.stringify(pr), '| back', JSON.stringify(back), errs.join(' | ') || 'no errors')
    await ctx.close()
  }
  await b.close()
})()
