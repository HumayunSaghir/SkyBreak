// Render theatre card images from the real game world: build/img/map-<i>.jpg
const { chromium } = require('playwright'), fs = require('fs'), path = require('path'), { pathToFileURL } = require('url')
const VIEWS = [
  { pos: [-600, 520, 7000], look: [-300, 250, 0] },      // Alpine: up the valley between ridges toward snow peaks
  { auto: 1 },   // Canyon: frame the most rugged area
  { pos: [2600, 700, 3800], look: [600, 0, -2500] },     // Islands: coast, beaches and sea
  { auto: 1, up: 520 }   // Arctic: snowy ridges
]
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const only = process.argv[2] ? process.argv[2].split(',').map(Number) : [0, 1, 2, 3]
  for (const i of only) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => console.log('ERR', e.message))
    await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 3, tutorialDone: true })))
    await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
    await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
    await p.evaluate(m => Game.start({ aircraft: 'f16c', mode: 'free', map: m, time: 1, weather: 1, assisted: true, difficulty: 0 }), i)
    await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
    const url = await p.evaluate(v => {
      Game.pause(); document.querySelector('dialog').close()
      const R = Game.renderer, sc = Game.session.model.parent, cam = new THREE.PerspectiveCamera(42, 640 / 240, 1.5, 90000)
      Game.session.model.visible = false
      if (v.auto) { let best = null; const H = World.heightAt; for (let x = -18000; x <= 18000; x += 1500) for (let z = -18000; z <= 18000; z += 1500) { let lo = 1e9, hi = -1e9; for (let a = 0; a < 8; a++) { const h = H(x + Math.cos(a * .785) * 1500, z + Math.sin(a * .785) * 1500); lo = Math.min(lo, h); hi = Math.max(hi, h) } if (!best || hi - lo > best.r) best = { x, z, r: hi - lo } } const d = Math.hypot(best.x, best.z) || 1, ux = best.x / d, uz = best.z / d; v.look = [best.x, 0, best.z]; v.pos = [best.x - ux * 4500 + uz * 1200, 0, best.z - uz * 4500 - ux * 1200]; v.pos[1] = Math.max(H(v.pos[0], v.pos[2]) + (v.up || 160), H(best.x, best.z) + 40); v.look[1] = H(best.x, best.z) - 80 }
      cam.position.set(...v.pos); const lk = new THREE.Vector3(...v.look); if (v.agl) { cam.position.y += World.heightAt(v.pos[0], v.pos[2]); lk.y += World.heightAt(v.look[0], v.look[2]) } cam.lookAt(lk)
      World.update(0, cam.position, cam.position)
      R.setPixelRatio(1); R.setSize(640, 240, false); R.render(sc, cam); R.render(sc, cam)
      return R.domElement.toDataURL('image/jpeg', .86)
    }, VIEWS[i])
    fs.writeFileSync(path.join(__dirname, '..', 'build', 'img', `map-${i}.jpg`), Buffer.from(url.split(',')[1], 'base64'))
    await p.close()
  }
  await b.close(); console.log('ok')
})()
