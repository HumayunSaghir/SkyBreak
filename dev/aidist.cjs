// How far do bandits stay, and how often are they in view? Player flies gentle turns; 90 s of combat
// stage 1 and 2 simulated. node dev/aidist.cjs   (env BUILD = other build)
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome' }); const p = await b.newPage({ viewport: { width: 800, height: 450 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(process.env.BUILD || path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  const all = []
  for (let run = 0; run < 3; run++) {
    await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'combat', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
    await p.waitForFunction(() => Game.session && Game.state === 'flying', null, { timeout: 60000 })
    all.push(await p.evaluate(() => {
      const S = Game.session, a = S.player; a.reset(new THREE.Vector3(0, 3000, 0), 0, 240, false); a.gearDown = false; a.gear = 0; S.airTime = 10
      const ds = []; let inView = 0, close = 0, n = 0; window.__poll = window.__poll || Input.poll; Input.poll = () => { }
      for (let i = 0; i < 30 * 90; i++) {
        // Player: gentle weaving turns, invulnerable.
        Input.state.throttle = .9; a.health.hull = 100; a.crashed = false
        const live = S.enemies.filter(e => !e.a.crashed)
        if (live.length) { const near = live.sort((x, y) => x.a.pos.distanceTo(a.pos) - y.a.pos.distanceTo(a.pos))[0]; (window.__pp = window.__pp || new AIPilot(a, 0)).steer(near.a.pos.clone().sub(a.pos), .8); Input.axes.pitch = a.input.pitch; Input.axes.roll = a.input.roll; Input.axes.yaw = 0; Input.state.throttle = .95 }
        else { Input.axes.roll = Math.sin(i / 30 / 6) * .5; Input.axes.pitch = 0 }
        const _st = Game._step; Game._step(1 / 30)
        if (live.length) { a.input.pitch = a.input.pitch }
        if (S.stageState !== 'fight') continue
        const fwd = a.axis(new THREE.Vector3(0, 0, -1), new THREE.Vector3())
        for (const e of S.enemies) { if (e.a.crashed) continue; const r = e.a.pos.clone().sub(a.pos), d = r.length(); if (i % 15 === 0) { ds.push(d); n++; (window.__offs = window.__offs || []).push(Math.acos(Math.max(-1, Math.min(1, r.clone().normalize().dot(fwd)))) * 180 / Math.PI); if (r.normalize().dot(fwd) > Math.cos(30 * Math.PI / 180) && d < 15000) inView++; if (d < 800) close++ } }
      }
      ds.sort((x, y) => x - y)
      const offs = (window.__offs || []).sort((x, y) => x - y); window.__offs = []; return { medOffDeg: Math.round(offs[offs.length >> 1] || 0), samples: n, medianM: Math.round(ds[ds.length >> 1] || 0), p10M: Math.round(ds[Math.floor(ds.length * .1)] || 0), inViewPct: Math.round(100 * inView / max(1, n)), under800Pct: Math.round(100 * close / max(1, n)) }
    }))
    await p.evaluate(() => { window.__pp = null; Input.poll = window.__poll; Game.toMenu() })
  }
  console.log(process.env.BUILD ? 'OLD' : 'NEW', all.map(r => JSON.stringify(r)).join('\n    ')); await b.close()
})()
