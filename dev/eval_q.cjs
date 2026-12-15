// Run an expression after a short scripted session: node dev/eval.cjs "<js expr>" [seconds] [aircraft]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 400)) })
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 2, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForTimeout(1200)
  await p.waitForTimeout(200)
  await p.evaluate(ac => Game.start({ aircraft: ac, mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 0 }), process.argv[4] || 'f16c'); await p.waitForFunction(() => Game.session, null, { timeout: 30000 })
  const secs = +(process.argv[3] || 3)
  await p.evaluate(secs => { Input.state.throttle = 1.15; for (let t = 0; t < secs; t += 1 / 60) Game._step(1 / 60) }, secs)
  await p.waitForTimeout(500)
  console.log(JSON.stringify(await p.evaluate(process.argv[2]), null, 1))
  await p.waitForTimeout(400); await p.screenshot({ path: path.join(__dirname, 'ev.jpg'), quality: 85 })
  console.log(errs.filter(e => !/GL Driver|deprecated/.test(e)).join('\n') || 'no errors'); await b.close()
})()
