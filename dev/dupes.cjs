const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage(); await p.goto(pathToFileURL(path.join(__dirname, 'preview.html')).href)
  console.log(await p.evaluate(async ids => { const o = []; for (const id of ids) { await Models.ensure(id); const m = Models.build(AIRCRAFT_BY_ID[id]); m.updateMatrixWorld(true); const list = []
    m.userData.parts.glbRoot.traverse(x => { if (!x.isMesh) return; let v = true; for (let q = x; q; q = q.parent) if (!q.visible) v = false; if (!v) return; const bb = new THREE.Box3().setFromObject(x); list.push({ x, bb, n: x.geometry.attributes.position.count, mat: [].concat(x.material).map(m => m.name).join('|') }) })
    const ds = {}; list.forEach(l => [].concat(l.x.material).forEach(mt => { if (mt.side === THREE.DoubleSide) ds[mt.name] = (ds[mt.name] || 0) + l.n }))
    o.push(id + ' doubleSided: ' + JSON.stringify(ds))
    let pairs = []
    for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) { const A = list[i].bb, B = list[j].bb; const d = A.min.distanceTo(B.min) + A.max.distanceTo(B.max); if (d < .15) pairs.push(`${list[i].x.name}(${list[i].n},${list[i].mat}) ~ ${list[j].x.name}(${list[j].n},${list[j].mat}) d=${d.toFixed(3)} size=${A.getSize(new THREE.Vector3()).toArray().map(v => v.toFixed(1))}`) }
    o.push(id + ' meshes=' + list.length + '\n  ' + pairs.slice(0, 12).join('\n  ')) } return o.join('\n') }, (process.argv[2] || 'j20').split(',')))
  await b.close()
})()
