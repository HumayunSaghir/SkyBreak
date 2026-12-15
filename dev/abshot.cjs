// In-game afterburner close-ups from a fixed camera in the aircraft frame. Usage: node abshot.cjs id1,id2 [x,y,dz]
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url')
;(async () => {
  const ids = (process.argv[2] || 'mig29').split(','), off = (process.argv[3] || '2.5,-1.2,7').split(',').map(Number)
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11'] })
  const shots = []
  for (const id of ids) {
    const p = await b.newPage({ viewport: { width: 640, height: 400 } }); p.on('pageerror', e => console.log('ERR', e.message))
    await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 2, tutorialDone: true })))
    await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
    await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
    await p.evaluate(id => Game.start({ aircraft: id, mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 0 }), id)
    await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
    await p.evaluate(off => {
      const S = Game.session, a = S.player; a.pos.y = 1500; a.onGround = false; a.gearDown = false; a.gear = 0; a.vel.set(0, 0, -200)
      for (let i = 0; i < 200; i++) { Input.state.throttle = 1.15; Game._step(1 / 60) }
      document.querySelector('#hudCanvas').style.display = 'none'; document.querySelectorAll('#flight > *:not(canvas)').forEach(e => e.style.visibility = 'hidden')
      const m = S.model, z = m.userData.parts.nozzles[0].z, cam = new THREE.PerspectiveCamera(32, 640 / 400, .1, 50000)
      const R = Game.renderer, orig = R.render.bind(R)
      R.render = (sc, c) => { if (c !== Game._camera) return orig(sc, c); m.updateMatrixWorld(true); cam.position.copy(m.localToWorld(new THREE.Vector3(off[0], off[1], z + off[2]))); cam.up.copy(new THREE.Vector3(0, 1, 0).applyQuaternion(m.getWorldQuaternion(new THREE.Quaternion()))); cam.lookAt(m.localToWorld(new THREE.Vector3(0, 0, z - 1))); orig(sc, cam) }
    }, off)
    if (process.env.RING) console.log(id, await p.evaluate(() => { const m = Game.session.model; for (const n of m.userData.parts.nozzles) { const r = new THREE.Mesh(new THREE.TorusGeometry(n.r, .02, 6, 32), new THREE.MeshBasicMaterial({ color: '#00ff00', depthTest: false })); r.position.set(n.x, n.y, n.z); r.renderOrder = 99; m.add(r) } return JSON.stringify(m.userData.parts.nozzles.map(n => [n.x, n.y, n.z, n.r].map(v => +v.toFixed(2)))) + ' flames:' + JSON.stringify(m.userData.flames.map(f => f.grp.position.toArray().map(v => +v.toFixed(2)))) }))
    if (process.env.HIDE) await p.evaluate(h => { for (const f of Game.session.model.userData.flames) for (const k of h.split(',')) f[k].visible = false; console.log(JSON.stringify(Game.session.model.userData.parts.nozzles)) }, process.env.HIDE)
    await p.waitForTimeout(800)
    const f = path.join(__dirname, 'ab-' + id + (process.env.TAG || '') + '.png'); await p.screenshot({ path: f }); shots.push(f)
    await p.close()
  }
  await b.close(); console.log(shots.length + ' shots')
})()
