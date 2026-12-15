// Headless smoke test: menu, start a session, scripted inputs, screenshots + telemetry.
// Usage: node dev/play.cjs [mode] [aircraft] [map] [seconds] [script]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const [mode = 'free', ac = 'f16c', map = '0', secs = '40', script = 'takeoff', view = 'chase', quality = '1'] = process.argv.slice(2)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
    const errs = []
    p.on('pageerror', e => errs.push('PAGEERROR ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')))
    p.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.type() + ' ' + m.text()) })
    await p.addInitScript(q => localStorage.setItem('skybreak2', JSON.stringify({ quality: +q, tutorialDone: true })), quality)
    await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
    await p.waitForTimeout(2500)
    await p.screenshot({ path: path.join(__dirname, 'g-menu.jpg'), quality: 70 })
    await p.evaluate(([mode, ac, map, diff, assist]) => Game.start({ aircraft: ac, mode, map: +map, time: 1, weather: 0, assisted: assist, difficulty: diff }), [mode, ac, map, +(process.env.DIFF||0), process.env.REAL ? false : true])
    await p.waitForFunction(() => Game.session, null, { timeout: 30000 })
    if (view !== 'chase') await p.evaluate(v => { const [vv, lx] = v.split(':'); Game.session.view = vv; Input.state.look.x = +(lx || 0) }, view)
    // Drive the simulation with a fixed time step independent of the slow software renderer.
    const log = await p.evaluate(async ([secs, script]) => {
      const out = [], S = Game.session, a = S.player, dt = 1 / 60
      const keys = Input.keys
      let t = 0
      const plan = {
        takeoff: t => { Input.state.throttle = t < 1 ? .3 : 1; const tgt = a.onGround ? 12 : 12; keys.pull = a.ias > a.spec.vApproach * .95 && a.pitchAngle < (tgt - 1.5) * DEG; keys.push = !a.onGround && a.pitchAngle > (tgt + 2) * DEG },
        level: t => { Input.state.throttle = 1; keys.pull = false },
        combat: t => { Input.state.throttle = a.pos.y < 3000 ? 1.12 : 1; const e = S.enemies.find(x => !x.a.crashed); if (Weapons.threatsTo(a).length && t % 1.5 < .02) Input.press('flare'); if (a.onGround || a.pos.y < 1500 || !e) { Input.axes.touchRoll = clamp(-a.bank * 2, -1, 1); Input.axes.touchPitch = a.onGround ? (a.ias > a.spec.vApproach ? .6 : 0) : clamp((15 * DEG - a.pitchAngle) * 3 - a.omega.x, -1, 1); return } const to = e.a.pos.clone().sub(a.pos).applyQuaternion(a.quat.clone().invert()).normalize(); const rollErr = Math.atan2(to.x, to.y); Input.axes.touchRoll = clamp(rollErr * 2, -1, 1); Input.axes.touchPitch = clamp((to.y > 0 ? 1 : .2) * (1 - to.z * -.5), 0, 1); if (!S.locked) Input.press('lock'); if (S.weapon === 'gun' && t % 20 < .02) Input.press('weapon'); Input.keys.fire = S.weapon === 'gun' ? to.z < -.995 && e.a.pos.distanceTo(a.pos) < 1200 : (S.seekerState === 2 && t % 4 < .02) }, 
        land: t => { const il = Game._ils(), agl = a.pos.y - S.elev, fpa = a.flightPath / DEG; let want = -3; if (il) want += clamp(-il.gs * 2, -2.5, 2.5); if (agl < 14) want = -2.6 + (14 - agl) * .17; Input.axes.touchPitch = a.onGround ? 0 : clamp((want - fpa) * .12 - a.omega.x * .6, -1, 1); const desB = -clamp(a.pos.x * .004 + a.vel.x * .05, -.4, .4); Input.axes.touchRoll = clamp((desB - a.bank) * 2.2, -1, 1) * (a.onGround ? 0 : 1); Input.state.throttle = clamp(Input.state.throttle + (a.spec.vApproach - a.ias) * .002, .3, .95); if (agl < 3.5) Input.state.throttle = 0; if (a.onGround) { Input.state.throttle = 0; keys.brake = true } }
      }[script]
      while (t < secs) {
        plan(t)
        Game._step ? Game._step(dt) : null
        t += dt
        if ((t * 60 | 0) % 120 === 0) out.push(`t=${t.toFixed(0)} ias=${(a.ias * 3.6).toFixed(0)} alt=${a.pos.y.toFixed(0)} pitch=${(a.pitchAngle / DEG).toFixed(1)} aoa=${(a.alpha / DEG).toFixed(1)} G=${a.gLoad.toFixed(1)} thr=${a.input.throttle.toFixed(2)} rpm=${a.rpm.toFixed(2)} ab=${a.ab.toFixed(2)} gnd=${a.onGround} gear=${a.gear.toFixed(1)} M=${a.mach.toFixed(2)} fuel=${a.fuel.toFixed(0)} crashed=${a.crashed} x=${a.pos.x.toFixed(0)} z=${a.pos.z.toFixed(0)} gs=${Game._ils() ? Game._ils().gs.toFixed(2) : "-"} enemies=${S.enemies.filter(x=>!x.a.crashed).length}/${S.enemies.length} kills=${S.kills} hull=${a.health.hull.toFixed(0)} wpn=${S.weapon} ir=${a.stores.ir} d=${S.enemies[0] ? S.enemies[0].a.pos.distanceTo(a.pos).toFixed(0) : "-"} emode=${S.enemies[0] ? S.enemies[0].pilot.mode : ""} msl=${Weapons.missiles.length} state=${Game.state}`)
        if (a.crashed && S.ended) { out.push("CRASH: " + S.reason + " t=" + t.toFixed(2) + " vy=" + a.vel.y.toFixed(2) + " pos=" + a.pos.toArray().map(v=>v.toFixed(1))); break }
      }
      return out
    }, [+secs, script])
    console.log(log.join('\n'))
    await p.waitForTimeout(1200)
    await p.screenshot({ path: path.join(__dirname, 'g-flight.jpg'), quality: 75 })
    console.log(errs.length ? errs.join('\n') : 'no errors')
  } finally { await b.close() }
})()
