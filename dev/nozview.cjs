// Orthographic rear view of the engine area with a 10 cm grid (labels every 0.5 m) for measuring nozzles.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11'] })
  const p = await b.newPage({ viewport: { width: 1000, height: 700 } }); await p.goto(pathToFileURL(path.join(__dirname, 'preview.html')).href)
  for (const id of process.argv[2].split(',')) {
    const url = await p.evaluate(async ([id, view]) => {
      await Models.ensure(id); const spec = AIRCRAFT_BY_ID[id], m = Models.build(spec); scene.add(m); m.updateMatrixWorld(true)
      const n0 = spec.nozzles[0], W = 900, H = 600, cx = 0, cy = n0.y || 0, half = Math.max(1.2, Math.abs(n0.x) + n0.r * 2)
      const ppm = W / (2 * half), hh = H / ppm / 2
      renderer.setSize(W, H, false)
      const cam = new T.OrthographicCamera(-half, half, hh, -hh, .1, 200)
      const z = m.userData.parts.nozzles[0].z
      if (view === 'side') { const hz = half; cam.left = -hz; cam.right = hz; cam.position.set(60, cy, z); cam.lookAt(0, cy, z) }
      else { cam.position.set(cx, cy, z + 60); cam.lookAt(cx, cy, z) }
      cam.updateProjectionMatrix()
      for (const n of m.userData.parts.nozzles) { const r = new T.Mesh(new T.TorusGeometry(n.r, .006, 4, 48), new T.MeshBasicMaterial({ color: '#00ff40', depthTest: false })); r.position.set(n.x, n.y, n.z); if (view === 'side') r.rotation.y = Math.PI / 2; m.add(r) }
      renderer.render(scene, cam)
      const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d'); g.drawImage(view === 'side' ? renderer.domElement : renderer.domElement, 0, 0)
      g.font = '11px Arial'
      const ox = view === 'side' ? z : cx
      for (let v = Math.ceil((ox - half) * 10) / 10; v < ox + half; v += .1) { const X = (view === 'side' ? (ox - v) : (v - ox)) * ppm + W / 2; const major = Math.abs(v * 2 - Math.round(v * 2)) < .01; g.strokeStyle = major ? 'rgba(255,80,80,.8)' : 'rgba(255,255,0,.25)'; g.beginPath(); g.moveTo(X, 0); g.lineTo(X, H); g.stroke(); if (major) { g.fillStyle = '#ff8080'; g.fillText((view === 'side' ? 'z' : 'x') + v.toFixed(1), X + 2, 12) } }
      for (let v = Math.ceil((cy - hh) * 10) / 10; v < cy + hh; v += .1) { const Y = H / 2 - (v - cy) * ppm; const major = Math.abs(v * 2 - Math.round(v * 2)) < .01; g.strokeStyle = major ? 'rgba(255,80,80,.8)' : 'rgba(255,255,0,.25)'; g.beginPath(); g.moveTo(0, Y); g.lineTo(W, Y); g.stroke(); if (major) { g.fillStyle = '#ff8080'; g.fillText('y' + v.toFixed(1), 2, Y - 2) } }
      g.fillStyle = '#fff'; g.font = 'bold 16px Arial'; g.fillText(id + ' ' + view + '  ' + JSON.stringify(m.userData.parts.nozzles.map(n => [n.x, n.y, n.z, n.r].map(v => +v.toFixed(2)))), 10, H - 10)
      scene.remove(m); renderer.setSize(300, 300, false)
      return c.toDataURL('image/jpeg', .92)
    }, [id, process.env.VIEW || 'rear'])
    require('fs').writeFileSync(path.join(__dirname, 'noz-' + id + (process.env.VIEW === 'side' ? '-s' : '') + '.jpg'), Buffer.from(url.split(',')[1], 'base64'))
  }
  await b.close()
})()
