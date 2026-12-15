const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage(); await p.goto(pathToFileURL(path.join(__dirname, 'preview.html')).href)
  console.log(await p.evaluate(async id => { await Models.ensure(id); const m = Models.build(AIRCRAFT_BY_ID[id]); m.updateMatrixWorld(true); const o = []
    m.userData.parts.glbRoot.traverse(x => { if (!x.isMesh) return; const bb = new THREE.Box3().setFromObject(x); const c = bb.getCenter(new THREE.Vector3()), s = bb.getSize(new THREE.Vector3()); if (bb.max.y > 1.3 && c.z > 3) o.push(x.name + ' [' + [].concat(x.material).map(q => q.name + (q.side === 2 ? ':DS' : '')).join(',') + '] n=' + x.geometry.attributes.position.count + ' c=' + c.toArray().map(v => v.toFixed(1)) + ' s=' + s.toArray().map(v => v.toFixed(1))) })
    return o.join('\n') }, process.argv[2] || 'j20'))
  await b.close()
})()
