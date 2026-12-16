const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 2, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  await p.evaluate(() => Models.ensure('su35'))
  await p.evaluate(() => { const S = Game.session, pl = S.player, scene = S.model.parent; pl.reset(new THREE.Vector3(0, 3000, 0), 0, 250, false); pl.gearDown = false; pl.gear = 0
    const sp = AIRCRAFT_BY_ID.su35, ea = new Aircraft(sp, { ai: true }); ea.gunDef = Weapons.gunFor(sp); ea.reset(new THREE.Vector3(150, 3050, -(+window.__D || 6000)), Math.PI, 240, false); ea.gearDown = false; ea.gear = 0
    const model = Models.build(sp); scene.add(model); ea.model = model; Effects.attachFlames(model); const pilot = new AIPilot(ea, 0); pilot.target = pl; pilot.d = Object.assign({}, pilot.d, { gunRange: 0, irCool: 1e9, rdrCool: 1e9 }); pilot.cool.ir = pilot.cool.rdr = 1e9
    S.enemies.push({ id: 'x', a: ea, model, pilot, gone: 0 }); S.weapon = window.__W || 'rdr'; document.querySelectorAll('#hud .msg').forEach(e => e.remove()) })
  await p.waitForTimeout(1500); await p.screenshot({ path: path.join(__dirname, 'lock-rdr.jpg'), quality: 88 })
  await p.evaluate(() => { Game.session.weapon = 'gun' }); await p.waitForTimeout(400); await p.screenshot({ path: path.join(__dirname, 'lock-gun.jpg'), quality: 88 })
  console.log(errs.join('\n') || 'no errors'); await b.close()
})()
