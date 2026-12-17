// Islands: renders the same coastline view twice with a tiny camera move and counts pixels that
// flip between water and land colours (shore flicker). node dev/shoreflicker.cjs   (env BUILD)
const fs = require('fs'), { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--window-size=1300,760'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(() => { window.__fixedRes = true; localStorage.setItem('skybreak2', JSON.stringify({ starter: 'rafale', quality: 2, tutorialDone: true })) })
  if (process.env.FREEZE) await p.addInitScript(() => { window.__freeze = true })
  await p.goto(pathToFileURL(process.env.BUILD || path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  await p.evaluate(() => Game.start({ aircraft: 'rafale', mode: 'free', map: 2, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await p.waitForFunction(() => Game.session && Game.state === 'flying' && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  const out = []
  for (const [alt, look] of [[300, 3000], [1500, 8000], [4000, 20000]]) {
    const r = await p.evaluate(async ([alt, look, stepM]) => {
      const S = Game.session, a = S.player
      // Find a shoreline: march out from the base until the height crosses 0.
      let sx = 0, sz = 0; for (let d = 2000; d < 30000; d += 50) { const x = d * .7, z = -d * .7; if (World.heightAt(x, z) < 0) { sx = x; sz = z; break } }
      a.reset(new THREE.Vector3(sx - look * .5, alt, sz + look * .5), 0, 0, false); a.vel.set(0, 0, 0)
      S.view = 'chase'; const hold = new THREE.Vector3(sx - look * .5, alt, sz + look * .5)
      let wmat = null; Game._camera.parent; S.model.parent.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.sand) wmat = o.material })
      S.model.visible = false; window.__camHook = c => { S.model.visible = false; if (wmat && window.__freeze) wmat.uniforms.time.value = 100; a.pos.copy(hold); a.vel.set(0, 0, -200); c.position.set(sx - look * .7, alt, sz + look * .7); c.lookAt(sx, 0, sz) }
      const R = Game.renderer, g = R.getContext(), W = g.drawingBufferWidth, H = g.drawingBufferHeight, cam = Game._camera, scene = S.model.parent
      await new Promise(r => setTimeout(r, 1500))
      // Render directly (frame loop paused by the hook-free still), nudging the camera 0.5 m sideways
      // between renders: depth fighting makes coastline pixels flip at random; an exact coastline only shifts.
      Game.pause(); await new Promise(r => setTimeout(r, 300)); document.querySelector('#dlg').close()
      scene.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.center) o.visible = false })   // clouds
      const frames = []
      for (let k = 0; k < 6; k++) {
        const st = stepM; cam.position.set(sx - look * .7 + k * st * .7, alt, sz + look * .7 - k * st * .7); cam.lookAt(sx + k * st * .7, 0, sz - k * st * .7); cam.updateMatrixWorld()
        World.update(0, cam.position, a.pos, cam); R.render(scene, cam)
        const px = new Uint8Array(W * H * 4); g.readPixels(0, 0, W, H, g.RGBA, g.UNSIGNED_BYTE, px); frames.push(px)
      }
      // Pixels whose colour jumps by a lot between consecutive frames (camera is still).
      let flips = 0; const mask = new Uint8ClampedArray(W * H * 4)
      for (let k = 1; k < frames.length; k++) { const A = frames[k - 1], B = frames[k]; for (let i = 0; i < A.length; i += 4) { const wa = A[i + 2] > A[i + 1] + 6 && A[i + 2] > A[i], wb = B[i + 2] > B[i + 1] + 6 && B[i + 2] > B[i]; if (wa !== wb) { flips++; const y = H - 1 - ((i / 4 / W) | 0), x = (i / 4) % W, o = (y * W + x) * 4; mask[o] = 255; mask[o + 3] = 255 } else { const y = H - 1 - ((i / 4 / W) | 0), x = (i / 4) % W, o = (y * W + x) * 4; if (!mask[o]) { mask[o + 1] = A[i + 1] * .35; mask[o + 2] = A[i + 2] * .35; mask[o + 3] = 255 } } } }
      // Magnified crops of a distant coastline from three consecutive frames, side by side.
      { const cx = 160, cy = 250, cw = 300, ch = 110, Z = 3, cv2 = document.createElement('canvas'); cv2.width = cw * Z; cv2.height = ch * Z * 3; const c2 = cv2.getContext('2d'); c2.imageSmoothingEnabled = false
        for (let k = 0; k < 3; k++) { const A = frames[k], im = new ImageData(cw, ch); for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { const si = ((H - 1 - (cy + y)) * W + cx + x) * 4, di = (y * cw + x) * 4; im.data[di] = A[si]; im.data[di + 1] = A[si + 1]; im.data[di + 2] = A[si + 2]; im.data[di + 3] = 255 }
          const t = document.createElement('canvas'); t.width = cw; t.height = ch; t.getContext('2d').putImageData(im, 0, 0); c2.drawImage(t, 0, k * ch * Z, cw * Z, ch * Z) }
        window.__crop = cv2.toDataURL('image/png') }
      window.__camHook = null; Game.resume()
      const cv = document.createElement('canvas'); cv.width = W; cv.height = H; cv.getContext('2d').putImageData(new ImageData(mask, W, H), 0, 0)
      window.__mask = cv.toDataURL('image/png')
      return { alt, look, flipsPerFrame: Math.round(flips / (frames.length - 1)) }
    }, [alt, look, +(process.env.STEP || .5)])
    out.push(JSON.stringify(r)); fs.writeFileSync(path.join(__dirname, `shore-crop-${alt}.png`), Buffer.from((await p.evaluate(() => window.__crop)).split(',')[1], 'base64')); fs.writeFileSync(path.join(__dirname, `shore-mask-${alt}.png`), Buffer.from((await p.evaluate(() => window.__mask)).split(',')[1], 'base64')); await p.screenshot({ path: path.join(__dirname, `shore-${alt}.jpg`), quality: 80 })
  }
  console.log((process.env.BUILD ? 'OLD ' : 'NEW ') + out.join('  ')); await b.close()
})()
