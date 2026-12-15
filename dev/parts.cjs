// Per-model audit: gear meshes found, meshes hidden by store/stray filters (name, vertex share).
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage(); p.on('pageerror', e => console.log('ERR', e.message))
  await p.goto(pathToFileURL(path.join(__dirname, 'preview.html')).href)
  console.log(await p.evaluate(async ids => {
    const o = []
    for (const id of ids) {
      await Models.ensure(id); const m = Models.build(AIRCRAFT_BY_ID[id]); let tot = 0; const hid = []
      m.userData.parts.glbRoot.traverse(x => { if (x.isMesh) tot += x.geometry.attributes.position.count })
      m.userData.parts.glbRoot.traverse(x => { if (x.isMesh) { let vis = true; for (let q = x; q && q !== m; q = q.parent) if (!q.visible) vis = false; if (!vis) hid.push((x.name || '?').slice(0, 24) + ':' + (100 * x.geometry.attributes.position.count / tot).toFixed(1) + '%') } })
      o.push(`${id} gear=${m.userData.parts.glbGear.length} [${m.userData.parts.glbGear.map(g => g.name).slice(0, 6).join(',')}] hidden=${hid.length} ${hid.slice(0, 12).join(' ')}`)
    }
    return o.join('\n')
  }, process.argv[2] ? process.argv[2].split(',') : await p.evaluate(() => AIRCRAFT.map(a => a.id))))
  await b.close()
})()
