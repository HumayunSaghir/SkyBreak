// Per-frame CPU breakdown (step / world+sound / render) of the slowest frames. node dev/spikes.cjs <q> [view] [alt] [mode]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const [q = '3', view = 'chase', alt = '150', mode = 'free'] = process.argv.slice(2)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--window-size=1600,950', '--window-position=0,0'] })
  const p = await b.newPage({ viewport: { width: 1440, height: 860 }, deviceScaleFactor: +(process.env.DPR || 1) }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(([h, ns]) => { window.__hide = h ? h.split(',').map(Number) : []; window.__noShadow = !!ns }, [process.env.HIDE || '', process.env.NOSHADOW || '']); await p.addInitScript(q => { window.__fixedRes = true; localStorage.setItem('skybreak2', JSON.stringify({ quality: q, tutorialDone: true })) }, +q)
  await p.goto(pathToFileURL(process.env.BUILD || path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.evaluate(mode => Game.start({ aircraft: 'f16c', mode, map: 0, time: 1, weather: 1, assisted: true, difficulty: 1 }), mode)
  await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  const r = await p.evaluate(async ([view, alt]) => {
    const S = Game.session, a = S.player; a.pos.y += alt; a.onGround = false; a.gearDown = false; a.gear = 0; a.vel.set(0, 0, -230); Input.state.throttle = .9; S.view = view
    for (const i of (window.__hide || [])) S.model.parent.children[i].visible = false
    if (window.__noShadow) Game.renderer.shadowMap.enabled = false
    await new Promise(r => setTimeout(r, 2500))
    window.__prof = {}; const ts = []; let last = performance.now()
    await new Promise(res => { const inf = Game.renderer.info, extra = []; window.__extra = extra; const f = () => { const n = performance.now(); ts.push(n - last); last = n; extra.push({ prog: inf.programs.length, geo: inf.memory.geometries, tex: inf.memory.textures, calls: inf.render.calls, tris: inf.render.triangles }); if (ts.length < 900) requestAnimationFrame(f); else res() }; requestAnimationFrame(f) })
    const log = window.__prof.log || []; window.__prof = null
    const rows = ts.map((t, i) => ({ t: +t.toFixed(1), ...(window.__extra[i] || {}), dProg: i ? window.__extra[i].prog - window.__extra[i - 1].prog : 0, dGeo: i ? window.__extra[i].geo - window.__extra[i - 1].geo : 0, ...(log[i] ? Object.fromEntries(Object.entries(log[i]).map(([k, v]) => [k, +(+v).toFixed(1)])) : {}) }))
    const sorted = [...ts].sort((x, y) => x - y)
    const slow = ts.filter(t => t > 33).length; return { slow, fps: +(1000 / (ts.reduce((s, x) => s + x, 0) / ts.length)).toFixed(1), p50: +sorted[450].toFixed(1), p95: +sorted[855].toFixed(1), worst: rows.sort((x, y) => y.t - x.t).slice(0, 8) }
  }, [view, +alt])
  console.log('q' + q, view, 'alt', alt, mode, 'slow>33ms', r.slow, 'fps', r.fps, 'p50', r.p50, 'p95', r.p95); for (const w of r.worst) console.log('  ', JSON.stringify(w))
  await b.close()
})()
