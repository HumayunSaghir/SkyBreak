const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage(); await p.goto(pathToFileURL(path.join(__dirname, 'preview.html')).href)
  console.log(await p.evaluate(async () => { const o = []; for (const a of AIRCRAFT) { await Models.ensure(a.id); const m = Models.build(a); m.updateMatrixWorld(true)
    m.userData.parts.glbRoot.traverse(x => { if (!x.isMesh) return; let v = true; for (let q = x; q; q = q.parent) if (!q.visible) v = false; if (!v) return; const bb = new THREE.Box3().setFromObject(x), s = bb.getSize(new THREE.Vector3()); const big = Math.max(s.x, s.z), n = x.geometry.attributes.position.count
      if (big > 3 && n < 150) o.push(a.id.padEnd(8) + x.name + ' [' + [].concat(x.material).map(q => q.name).join(',') + '] n=' + n + ' size=' + s.toArray().map(v => v.toFixed(1)) + ' c=' + bb.getCenter(new THREE.Vector3()).toArray().map(v => v.toFixed(1))) }) }
    return o.join('\n') }))
  await b.close()
})()
