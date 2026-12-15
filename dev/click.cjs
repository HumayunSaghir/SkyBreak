const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.evaluate(async () => { for (const a of AIRCRAFT) await Models.ensure(a.id) })
  console.log(await p.evaluate(async () => {
    const L = []; const ob = new PerformanceObserver(l => l.getEntries().forEach(e => L.push(Math.round(e.duration)))); ob.observe({ entryTypes: ['longtask'] })
    const btns = [...document.querySelectorAll('#fleetList button')], out = []
    for (const bt of btns.slice(0, 10)) { const t = performance.now(); bt.click(); const c = performance.now() - t; await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))); out.push(Math.round(c) + '/' + Math.round(performance.now() - t)) }
    ob.disconnect(); return 'click/2frames ' + out.join(' ') + ' | longtasks ' + L.sort((a, b) => b - a).slice(0, 5)
  }))
  await b.close()
})()
