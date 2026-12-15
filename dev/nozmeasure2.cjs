// Nozzle exits measured from a rear orthographic depth render. Steps a depth level from the aftmost
// geometry forward; at each level, connected regions behind (hole) or in front of (cap) that level
// near the expected engine axis are tested for a round outline. First round region wins.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11'] })
  const p = await b.newPage({ viewport: { width: 800, height: 800 } }); await p.goto(pathToFileURL(path.join(__dirname, 'preview.html')).href)
  const table = {}
  for (const id of process.argv[2].split(',')) {
    const r = await p.evaluate(async id => {
      await Models.ensure(id); const spec = AIRCRAFT_BY_ID[id], m = Models.build(spec); m.updateMatrixWorld(true)
      const root = m.userData.parts.glbRoot, sc = new T.Scene(); sc.add(m)
      const mat = new T.ShaderMaterial({ side: T.DoubleSide, uniforms: { z0: { value: 0 } }, vertexShader: 'varying float wz; void main(){ vec4 w=modelMatrix*vec4(position,1.); wz=w.z; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: 'uniform float z0; varying float wz; void main(){ float d=clamp((wz-z0)/6.+.5,0.,1.); float hi=floor(d*255.)/255.; gl_FragColor=vec4(hi,fract(d*255.),1.,1.); }' })
      sc.overrideMaterial = mat
      m.traverse(o => { if (o.isMesh && !(function () { for (let q = o; q; q = q.parent) if (q === root) return true })()) o.visible = false })
      const N = 560, rt = new T.WebGLRenderTarget(N, N), out = []
      // Expected engine axes from the spec (model frame), not the old detection.
      const axes = []; for (const n of spec.nozzles) for (const s of n.x ? [-1, 1] : [1]) axes.push({ x: n.x * s, y: n.y || 0, r: n.r })
      const det = m.userData.parts.nozzles
      axes.forEach((a, k) => {
        const zc = det[k] ? det[k].z : spec.length / 2, half = a.r * 2.6
        const cam = new T.OrthographicCamera(-half, half, half, -half, .1, 200)
        cam.position.set(a.x, a.y, zc + 50); cam.lookAt(a.x, a.y, zc); mat.uniforms.z0.value = zc
        renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(sc, cam); renderer.setRenderTarget(null)
        const buf = new Uint8Array(N * N * 4); renderer.readRenderTargetPixels(rt, 0, 0, N, N, buf)
        const Z = new Float32Array(N * N)
        for (let i = 0; i < N * N; i++) Z[i] = buf[i * 4 + 2] < 128 ? -99 : ((buf[i * 4] + buf[i * 4 + 1] / 255) / 255 - .5) * 6 + zc
        const ppm = N / (2 * half), W = (px, py) => [a.x - half + (px + .5) / ppm, a.y - half + (py + .5) / ppm]
        let top = -1e9; for (let py = 0; py < N; py++) for (let px = 0; px < N; px++) { const [x, y] = W(px, py); if ((x - a.x) ** 2 + (y - a.y) ** 2 < (a.r * 1.5) ** 2) top = Math.max(top, Z[py * N + px]) }
        const seeds = []; const sstep = Math.max(2, Math.round(a.r * .2 * ppm))
        for (let py = 0; py < N; py += sstep) for (let px = 0; px < N; px += sstep) { const [x, y] = W(px, py); if ((x - a.x) ** 2 + (y - a.y) ** 2 < (a.r * 1.1) ** 2) seeds.push(py * N + px) }
        const lab = new Int32Array(N * N)
        let found = null, tag = 0
        for (let L = top - .01; L > top - 2 && !found; L -= .015) for (const mode of ['hole', 'cap']) {
          if (found) break
          const inM = mode === 'hole' ? (i => Z[i] < L) : (i => Z[i] >= L)
          tag++
          for (const s of seeds) {
            if (lab[s] === tag || !inM(s)) continue
            const st = [s]; lab[s] = tag; let cnt = 0, sx = 0, sy = 0, leak = false, x0 = N, x1 = 0, y0 = N, y1 = 0
            while (st.length) { const i = st.pop(), px = i % N, py = (i / N) | 0; cnt++; sx += px; sy += py; if (px < x0) x0 = px; if (px > x1) x1 = px; if (py < y0) y0 = py; if (py > y1) y1 = py
              if (px === 0 || py === 0 || px === N - 1 || py === N - 1) leak = true
              if (px > 0 && lab[i - 1] !== tag && inM(i - 1)) { lab[i - 1] = tag; st.push(i - 1) }
              if (px < N - 1 && lab[i + 1] !== tag && inM(i + 1)) { lab[i + 1] = tag; st.push(i + 1) }
              if (py > 0 && lab[i - N] !== tag && inM(i - N)) { lab[i - N] = tag; st.push(i - N) }
              if (py < N - 1 && lab[i + N] !== tag && inM(i + N)) { lab[i + N] = tag; st.push(i + N) } }
            if (leak) continue
            const w = (x1 - x0 + 1) / ppm / 2, h = (y1 - y0 + 1) / ppm / 2, rr = Math.sqrt(cnt / Math.PI) / ppm
            const [cx, cy] = W(sx / cnt, sy / cnt)
            const fill = cnt / (Math.PI * (w * ppm) * (h * ppm))
            if (rr < a.r * .5 || rr > a.r * 1.5 || w / h < .85 || w / h > 1.18 || fill < .9) continue
            if (Math.hypot(cx - a.x, cy - a.y) > a.r * 1.1) continue
            if (a.x && cx * a.x < rr * .8) continue
            found = { x: +cx.toFixed(3), y: +cy.toFixed(3), z: +(L + .01).toFixed(3), r: +rr.toFixed(3), mode, ar: +(w / h).toFixed(2), fill: +fill.toFixed(2) }
            break
          }
        }
        out.push({ cur: det[k] && [det[k].x, det[k].y, det[k].z, det[k].r].map(v => +v.toFixed(2)), fit: found })
      })
      rt.dispose(); sc.remove(m)
      return out
    }, id)
    console.log(id); for (const o of r) console.log('   cur', JSON.stringify(o.cur), ' fit', JSON.stringify(o.fit))
    table[id] = r.map(o => o.fit && [o.fit.x, o.fit.y, o.fit.z, o.fit.r])
  }
  console.log(JSON.stringify(table))
  await b.close()
})()
