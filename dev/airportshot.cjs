// Airport building shots from fixed cameras (real GPU). node dev/airportshot.cjs [quality] [map]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const q = +(process.argv[2] || 2), map = +(process.argv[3] || 0)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--window-position=0,0', '--window-size=1300,760'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(q => { window.__fixedRes = true; localStorage.setItem('skybreak2', JSON.stringify({ quality: q, qualityManual: true, tutorialDone: true })) }, q)
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  await p.evaluate(map => Game.start({ aircraft: 'f16c', mode: 'free', map, time: 1, weather: 0, assisted: true, difficulty: 1 }), map)
  await p.waitForFunction(() => Game.session && Game.state === 'flying' && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  await p.evaluate(() => { HUD.visible = false; document.querySelectorAll('#hud, #touch, #topRight').forEach(e => e.style.display = 'none'); const r = Game.renderer, o = r.render.bind(r); window.__cam = null; r.render = (s, c) => { if (window.__cam) { const e = Base.elevation; c.position.set(...window.__cam[0]).add({ x: 0, y: e, z: 0 }); c.lookAt(window.__cam[1][0], window.__cam[1][1] + e, window.__cam[1][2]); c.updateMatrixWorld(); World.update(0, c.position, c.position, c) } o(s, c) } })
  const shots = { tower: [[-170, 14, -470], [-260, 18, -470]], shelters: [[-300, 8, -80], [-370, 5, 30]], hangars: [[-330, 12, 560], [-420, 8, 660]], overview: [[-60, 90, -900], [-330, 0, -200]], fuel: [[-420, 8, -260], [-470, 5, -175]] }
  for (const [n, c] of Object.entries(shots)) {
    await p.evaluate(c => { window.__cam = c }, c); await p.waitForTimeout(700)
    await p.screenshot({ path: path.join(__dirname, `ap-${n}.jpg`), quality: 85 })
  }
  await b.close()
})()
