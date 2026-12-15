// Time the pieces of a menu aircraft switch.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } }); p.on('console', m => /model|rror/.test(m.text()) && console.log(m.text())); p.on('pageerror', e => console.log('ERR', e.message))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.waitForTimeout(3000)
  for (const id of (process.argv[2] || 'f22,m2000,f16c,su35,j20').split(',')) {
    console.log(id, await p.evaluate(async id => {
      const t = performance.now(), r = {}
      let tt = performance.now(); await Models.ensure(id); r.ensure = performance.now() - tt
      tt = performance.now(); const m = Models.build(AIRCRAFT_BY_ID[id], { number: '01' }); r.build = performance.now() - tt
      tt = performance.now(); Game.showPreview(id); r.show = performance.now() - tt
      await new Promise(res => requestAnimationFrame(() => res())); tt = performance.now(); await new Promise(res => requestAnimationFrame(() => res())); r.frame = performance.now() - tt
      return JSON.stringify(Object.fromEntries(Object.entries(r).map(([k, v]) => [k, Math.round(v)])))
    }, id))
  }
  await b.close()
})()
