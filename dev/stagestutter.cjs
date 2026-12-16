// Frame times around combat stage starts (enemy spawns). node dev/stagestutter.cjs [quality]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const q = +(process.argv[2] || 2)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--window-size=1500,900', '--window-position=0,0'] })
  const p = await b.newPage({ viewport: { width: 1440, height: 860 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(q => { window.__fixedRes = true; localStorage.setItem('skybreak2', JSON.stringify({ quality: q, tutorialDone: true })) }, q)
  await p.goto(pathToFileURL(process.env.BUILD || path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'combat', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await p.waitForFunction(() => Game.session && Game.state === 'flying' && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  const r = await p.evaluate(async () => {
    const S = Game.session, a = S.player; a.pos.y += 3000; a.onGround = false; a.gearDown = false; a.gear = 0; a.vel.set(0, 0, -230); Input.state.throttle = .9; S.airTime = 10
    a.health.hull = 1e9; a.invulnerable = true
    const out = []; let last = performance.now(), lastState = ''
    await new Promise(res => { const f = () => { const n = performance.now(), dtm = n - last; last = n
      const st = S.stage + ':' + S.stageState; if (st !== lastState) { out.push({ ev: st, t: +(S.time).toFixed(1) }); lastState = st }
      const inf = Game.renderer.info; if (dtm > 40) out.push({ slow: +dtm.toFixed(0), at: st, enemies: S.enemies.length, prog: inf.programs.length, tex: inf.memory.textures, geo: inf.memory.geometries })
      // Clear stages quickly: kill all bandits shortly after they spawn.
      if (S.stageState === 'fight') for (const e of S.enemies) if (!e.a.crashed && (e.t = (e.t || 0) + 1) > 90) e.a.crash('test', true)
      a.health.hull = 100; a.pos.y = Math.max(a.pos.y, 2500); a.crashed = false
      if (S.stage >= 4 || performance.now() - t0 > 90000) res(); else requestAnimationFrame(f) }; const t0 = performance.now(); requestAnimationFrame(f) })
    return out
  })
  console.log(r.map(x => JSON.stringify(x)).join('\n')); await b.close()
})()
