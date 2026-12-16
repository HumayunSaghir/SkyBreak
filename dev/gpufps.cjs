// Real-GPU frame timing on this machine (headed Chrome, D3D11). Usage: node gpufps.cjs <quality> [mode] [ac] [map]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const [q = '2', mode = 'free', ac = 'f16c', map = '0'] = process.argv.slice(2)
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--window-size=1920,1080', '--window-position=0,0'] })
  const mob = !!process.env.MOBILE, ctx = await b.newContext({ viewport: { width: +(process.env.VW || 1536), height: +(process.env.VH || 864) }, deviceScaleFactor: +(process.env.DPR || 1.25), hasTouch: mob, isMobile: mob }), p = await ctx.newPage(); if (process.env.CPU) { const cdp = await ctx.newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU }) }
  p.on('pageerror', e => console.log('ERR', e.message))
  if (process.env.ALT) await p.addInitScript(v => { window.__alt = +v }, process.env.ALT); await p.addInitScript(v => { window.__fixedRes = true; window.__view = v }, process.env.VIEW || ''); await p.addInitScript(q => localStorage.setItem('skybreak2', JSON.stringify({ quality: q, tutorialDone: true })), +q)
  await p.goto(pathToFileURL(process.env.BUILD || path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  const gpu = await p.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?' })
  await p.evaluate(([ac, mode, map]) => Game.start({ aircraft: ac, mode, map: +map, time: 1, weather: 1, assisted: true, difficulty: 1 }), [ac, mode, map])
  await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  const r = await p.evaluate(async () => {
    const S = Game.session, a = S.player; a.pos.y += +(window.__alt || 600); a.onGround = false; a.gearDown = false; a.gear = 0; a.vel.set(0, 0, -230); Input.state.throttle = .9
    if (window.__view) S.view = window.__view
    await new Promise(r => setTimeout(r, 2500))
    window.__prof = {}; const ts = []; let last = performance.now()
    await new Promise(res => { const f = () => { const n = performance.now(); ts.push(n - last); last = n; if (ts.length < 400) requestAnimationFrame(f); else res() }; requestAnimationFrame(f) })
    ts.sort((x, y) => x - y); const avg = ts.reduce((s, x) => s + x, 0) / ts.length
    const L = (window.__prof && window.__prof.log) || []; window.__prof = null; const mean = k => +(L.reduce((s, r) => s + (+r[k] || 0), 0) / max(1, L.length)).toFixed(1)
    return { cpu: { step: mean('step'), world: mean('world+sound'), render: mean('render'), hud: mean('hud') }, fps: +(1000 / avg).toFixed(1), p50: +ts[200].toFixed(1), p95: +ts[380].toFixed(1), size: Game.renderer.domElement.width + 'x' + Game.renderer.domElement.height, prof: window.__profOut }
  })
  console.log(gpu, 'q' + q, mode, JSON.stringify(r))
  await b.close()
})()
