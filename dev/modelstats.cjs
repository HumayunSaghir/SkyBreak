// Builds every aircraft model and prints structure stats (for before/after comparisons). node dev/modelstats.cjs out.json
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage(); const errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 200)) })
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href + '?dev'); await p.waitForFunction(() => typeof Models !== 'undefined' && typeof AIRCRAFT !== 'undefined', null, { timeout: 60000 })
  const r = await p.evaluate(async () => {
    const out = {}
    for (const a of AIRCRAFT) {
      const t0 = performance.now(); const ok = await Models.ensure(a.id); const ms = performance.now() - t0
      const m = Models.build(a, { number: '01' }); let meshes = 0, verts = 0, vis = 0
      m.traverse(o => { if (o.isMesh) { meshes++; if (o.visible) vis++; verts += o.geometry.attributes.position.count } })
      const bb = new THREE.Box3().setFromObject(m), s = bb.getSize(new THREE.Vector3())
      const u = m.userData, pr = u.parts || {}
      out[a.id] = { ok, ms: Math.round(ms), meshes, vis, verts, size: [s.x, s.y, s.z].map(v => +v.toFixed(2)), noz: (u.nozzles || []).map(n => [n.x, n.y, n.z, n.r].map(v => +v.toFixed(2)).join(',')).join(' | '), stores: (pr.stores || []).length, gear: Object.keys(pr).map(k => k + ':' + (Array.isArray(pr[k]) ? pr[k].length : 1)).join(' ') }
    }
    return out
  })
  fs.writeFileSync(process.argv[2] || 'stats.json', JSON.stringify(r, null, 1)); console.log(errs.join('\n') || 'no errors'); await b.close()
})()
