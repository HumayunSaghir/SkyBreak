// Airbase pavements: renders the same view several times with a 5 cm camera nudge and counts pixels
// whose colour jumps (depth fighting between runway, shoulder, taxiway, markings and the ground).
// node dev/runwayflicker.cjs   (env BUILD = other build, MAPS = "0,2")
const fs = require('fs'), { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--window-size=1300,760'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => console.log('ERR', e.message))
  if (process.env.NEAR) await p.addInitScript(v => { window.__near = +v }, process.env.NEAR)
  await p.addInitScript(v => { window.__step = v }, process.env.STEP || '.05')
  await p.addInitScript(() => { window.__fixedRes = true; localStorage.setItem('skybreak2', JSON.stringify({ starter: 'rafale', quality: 2, tutorialDone: true })) })
  await p.goto(pathToFileURL(process.env.BUILD || path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  const out = []
  for (const map of (process.env.MAPS || '0,2').split(',').map(Number)) {
    await p.evaluate(map => Game.start({ aircraft: 'rafale', mode: 'free', map, time: 1, weather: 0, assisted: true, difficulty: 1 }), map)
    await p.waitForFunction(() => Game.session && Game.state === 'flying' && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
    // [camera x, y above field, z, look x, look z]: final approach, long final, high and to the side.
    for (const [name, cx, cy, cz, lx, lz] of [['short', 0, 60, 2600, 0, 1000], ['final', 0, 300, 6500, 0, 0], ['high', 2500, 1500, 3500, -200, 0], ['taxi', -60, 12, 900, -200, -200]]) {
      const r = await p.evaluate(async ([cx, cy, cz, lx, lz]) => {
        const S = Game.session, a = S.player, E = World.heightAt(0, 0) > 1 ? 4 : 0
        const R = Game.renderer, g = R.getContext(), W = g.drawingBufferWidth, H = g.drawingBufferHeight, cam = Game._camera, scene = S.model.parent
        S.model.visible = false; Game.pause(); await new Promise(r => setTimeout(r, 300)); const d = document.querySelector('#dlg'); if (d.open) d.close()
        scene.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.center) o.visible = false })
        let wmat = null; scene.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.sand) wmat = o.material })
        const frames = []; const near0 = cam.near; if (window.__near) { cam.near = window.__near; cam.updateProjectionMatrix() }
        for (let k = 0; k < 6; k++) {
          const st = +(window.__step || .05), dz = cz - lz, dl = Math.hypot(cx - lx, dz) || 1; cam.position.set(cx - (cx - lx) / dl * k * st + (st < .5 ? k * st : 0), E + cy, cz - dz / dl * k * st); cam.lookAt(lx + (st < .5 ? k * st : 0), E, lz); cam.updateMatrixWorld()
          if (wmat) wmat.uniforms.time.value = 100
          World.update(0, cam.position, cam.position, cam); R.render(scene, cam)
          const px = new Uint8Array(W * H * 4); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px); frames.push(px)
        }
        cam.near = near0; cam.updateProjectionMatrix()
        let flips = 0; const mask = new Uint8ClampedArray(W * H * 4)
        for (let k = 1; k < frames.length; k++) { const A = frames[k - 1], B = frames[k]; for (let i = 0; i < A.length; i += 4) {
          const y = H - 1 - ((i / 4 / W) | 0), x = (i / 4) % W, o = (y * W + x) * 4
          if (Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]) > 45) { flips++; mask[o] = 255; mask[o + 1] = 0; mask[o + 2] = 0; mask[o + 3] = 255 }
          else if (mask[o] !== 255) { mask[o] = A[i] * .4; mask[o + 1] = A[i + 1] * .4; mask[o + 2] = A[i + 2] * .4; mask[o + 3] = 255 } } }
        { const cw = 320, ch = 120, cx0 = W / 2 - cw / 2, cy0 = (window.__cropY || 330), Z = 3, cv2 = document.createElement('canvas'); cv2.width = cw * Z; cv2.height = ch * Z * 3; const c2 = cv2.getContext('2d'); c2.imageSmoothingEnabled = false
          for (let k = 0; k < 3; k++) { const A = frames[k], im = new ImageData(cw, ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const si = ((H - 1 - (cy0 + y)) * W + cx0 + x) * 4, di = (y * cw + x) * 4; im.data[di] = A[si]; im.data[di + 1] = A[si + 1]; im.data[di + 2] = A[si + 2]; im.data[di + 3] = 255 }
            const t = document.createElement('canvas'); t.width = cw; t.height = ch; t.getContext('2d').putImageData(im, 0, 0); c2.drawImage(t, 0, k * ch * Z, cw * Z, ch * Z) }
          window.__crop = cv2.toDataURL('image/png') }
        const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d').putImageData(new ImageData(mask, W, H), 0, 0)
        window.__mask = cv.toDataURL('image/png'); S.model.visible = true; Game.resume()
        return Math.round(flips / (frames.length - 1))
      }, [cx, cy, cz, lx, lz])
      out.push(`map${map} ${name}:${r}`)
      fs.writeFileSync(path.join(__dirname, `runway-crop-${map}-${name}.png`), Buffer.from((await p.evaluate(() => window.__crop)).split(',')[1], 'base64'))
      fs.writeFileSync(path.join(__dirname, `runway-mask-${map}-${name}.png`), Buffer.from((await p.evaluate(() => window.__mask)).split(',')[1], 'base64'))
    }
    await p.evaluate(() => Game.toMenu()); await p.waitForTimeout(500)
  }
  console.log((process.env.BUILD ? 'OLD ' : 'NEW ') + out.join('  ')); await b.close()
})()
