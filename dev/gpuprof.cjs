// Real-GPU frame timing on this machine (headed Chrome, D3D11). Usage: node gpufps.cjs <quality> [mode] [ac] [map]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const [q = '2', mode = 'free', ac = 'f16c', map = '0'] = process.argv.slice(2)
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--window-size=1920,1080', '--window-position=0,0'] })
  const p = await b.newPage({ viewport: { width: 1536, height: 864 }, deviceScaleFactor: +(process.env.DPR || 1.25) }); p.on('pageerror', e => console.log('ERR', e.message))
  if (process.env.PR) await p.addInitScript(v => { window.__pr = +v }, process.env.PR); if (process.env.HIDE) await p.addInitScript(h => { window.__hide = h.split(',').map(Number) }, process.env.HIDE); if (process.env.NOHUD) await p.addInitScript(() => { window.__hideHud = 1 }); if (process.env.NOAA) await p.addInitScript(() => { window.__noAA = 1 }); await p.addInitScript(q => localStorage.setItem('skybreak2', JSON.stringify({ quality: q, tutorialDone: true })), +q)
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  const gpu = await p.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?' })
  await p.evaluate(([ac, mode, map]) => Game.start({ aircraft: ac, mode, map: +map, time: 1, weather: 1, assisted: true, difficulty: 1 }), [ac, mode, map])
  await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  const r = await p.evaluate(async () => {
    const S = Game.session, a = S.player; a.pos.y += 600; a.onGround = false; a.gearDown = false; a.gear = 0; a.vel.set(0, 0, -230); Input.state.throttle = .9
    await new Promise(r => setTimeout(r, 2500))
    if (window.__hideHud) document.querySelector('#hudCanvas').style.display = 'none'
    if (window.__hide) { const sc = S.model.parent; window.__hide.forEach(i => sc.children[i].visible = false) }
    if (window.__pr) { Game.renderer.setPixelRatio(window.__pr) }
    const m0 = performance.memory.usedJSHeapSize, mt0 = performance.now(); let drops = 0, prev = m0; const iv = setInterval(() => { const m = performance.memory.usedJSHeapSize; if (m < prev) drops++; prev = m }, 50)
    window.__prof = {}; let n0 = 0
    const ts = []; let last = performance.now()
    await new Promise(res => { const f = () => { const n = performance.now(); ts.push(n - last); last = n; if (ts.length < 400) requestAnimationFrame(f); else res() }; requestAnimationFrame(f) })
    ts.sort((x, y) => x - y); const avg = ts.reduce((s, x) => s + x, 0) / ts.length
    const L = (window.__prof.log || []).filter(x => x.dt > 22).slice(0, 25).map(x => Object.entries(x).map(([k, v]) => k[0] + Math.round(v)).join(' ')); delete window.__prof.log; delete window.__prof.cur; const P = window.__prof; P.slow = L; for (const k in P) if (typeof P[k] === 'number') P[k] = +(P[k] / 400).toFixed(2); clearInterval(iv); P.heapGrowMBs = +((performance.memory.usedJSHeapSize - m0) / 1048576 / ((performance.now() - mt0) / 1000)).toFixed(2); P.gcDrops = drops; P.heapMB = +(performance.memory.usedJSHeapSize / 1048576).toFixed(0); delete P.slow; return { prof: P, fps: +(1000 / avg).toFixed(1), p50: +ts[200].toFixed(1), p95: +ts[380].toFixed(1), size: Game.renderer.domElement.width + 'x' + Game.renderer.domElement.height }
  })
  console.log(gpu, 'q' + q, mode, JSON.stringify(r))
  await b.close()
})()
