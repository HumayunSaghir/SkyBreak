const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 640, height: 360 } })
  await p.addInitScript(q => localStorage.setItem('skybreak2', JSON.stringify({ quality: q, tutorialDone: true })), +(process.env.Q || 2))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.evaluate(m => Game.start({ aircraft: 'f22', mode: 'free', map: m, time: 1, weather: 0, assisted: true, difficulty: 0 }), +(process.env.MAP || 0))
  await p.waitForFunction(() => Game.session, null, { timeout: 30000 })
  console.log(await p.evaluate(() => {
    const sc = Game.session.model.parent; const o = []
    sc.children.forEach(c => { let t = 0, n = 0; c.traverseVisible(m => { if (!m.isMesh && !m.isPoints) return; const g = m.geometry; const tri = (g.index ? g.index.count : g.attributes.position.count) / 3; t += tri * (m.isInstancedMesh ? m.count : 1); n++ }); o.push([c.type + ':' + (c.name || '') + ':' + c.children.length, n, Math.round(t)]) })
    return o.sort((a, b) => b[2] - a[2]).slice(0, 14).map(x => x.join(' ')).join('\n')
  }))
  await b.close()
})()
