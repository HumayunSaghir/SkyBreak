const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 }); await p.waitForTimeout(2500)
  for (const id of (process.argv[2] || 'j20,mig29,su35').split(',')) console.log(id, await p.evaluate(async id => {
    const L = []; const ob = new PerformanceObserver(l => l.getEntries().forEach(e => L.push(Math.round(e.duration)))); ob.observe({ entryTypes: ['longtask'] })
    await Models.ensure(id); await new Promise(r => setTimeout(r, 50)); ob.disconnect(); return 'longtasks ' + L.sort((a, b) => b - a).slice(0, 6).join(',')
  }, id))
  await b.close()
})()
