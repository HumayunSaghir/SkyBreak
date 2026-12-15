const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage(); await p.goto(pathToFileURL(path.join(__dirname, 'preview.html')).href)
  console.log(await p.evaluate(async () => { const o = []; for (const a of AIRCRAFT) { await Models.ensure(a.id); const m = Models.build(a); const seen = new Set(); let mb = 0, list = []
    m.traverse(x => { if (!x.isMesh) return; for (const mt of [].concat(x.material)) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) { const t = mt[k]; if (t && t.image && !seen.has(t.image)) { seen.add(t.image); mb += t.image.width * t.image.height * 4 * 1.33 / 1048576; list.push(k[0] + t.image.width) } } })
    o.push(a.id.padEnd(8) + ' ' + mb.toFixed(0) + 'MB GPU  ' + list.join(',')) } return o.join('\n') }))
  await b.close()
})()
