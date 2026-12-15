// Wheel bottom (gear down) vs physics gear height, per aircraft.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage(); await p.goto(pathToFileURL(path.join(__dirname, 'preview.html')).href)
  console.log(await p.evaluate(async () => { const o = []; for (const a of AIRCRAFT) { await Models.ensure(a.id); const m = Models.build(a); Models.animate(m, { pitch: 0, roll: 0, gear: 1 }); m.updateMatrixWorld(true); const P = m.userData.parts; const own = P.glbGear.length > 0; let y = 1e9; const list = own ? P.glbGear : P.gear; for (const g of list) g.traverse(x => { if (x.isMesh) { let v = true; for (let q = x; q && q !== m; q = q.parent) if (!q.visible) v = false; if (v) y = Math.min(y, new THREE.Box3().setFromObject(x).min.y) } }); o.push(a.id.padEnd(8) + (own ? 'model ' : 'proc  ') + 'wheelBottom=' + y.toFixed(2) + ' gearH=' + a.gear.h + ' gap=' + (y + a.gear.h).toFixed(2)) } return o.join('\n') }))
  await b.close()
})()
