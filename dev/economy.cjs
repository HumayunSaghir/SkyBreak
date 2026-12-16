// Coins, buying jets, ad unlock and combat revive. node dev/economy.cjs
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []
  p.on('pageerror', e => errs.push(e.stack)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)) })
  await p.addInitScript(() => { if (!sessionStorage.x) { sessionStorage.x = 1; localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true, aircraft: 'mig21', coins: 350 })) } })
  const url = pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href
  await p.goto(url); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  const out = []
  const st = () => p.evaluate(() => ({ fly: $('#fly').innerText.replace(/\s+/g, ' '), ad: $('#adUnlock').hidden ? '-' : $('#adUnlock').innerText.replace(/\s+/g, ' '), coins: $('#coinText').textContent, unl: save.unlocked.join(','), locked: document.querySelectorAll('#fleetList button.locked').length }))
  out.push('start mig21: ' + JSON.stringify(await st()))
  await p.screenshot({ path: path.join(__dirname, 'eco-menu.jpg') })
  await p.click('#fly'); await p.waitForTimeout(300); out.push('after buy: ' + JSON.stringify(await st()))
  await p.evaluate(() => { save.aircraft = 'rafale'; store() }); await p.click('#nextAc'); await p.click('#prevAc'); out.push('rafale: ' + JSON.stringify(await st()))
  await p.click('#adUnlock'); await p.waitForTimeout(200); out.push('1 ad: ' + JSON.stringify(await st()))
  await p.click('#adUnlock'); await p.waitForTimeout(200); out.push('2 ads: ' + JSON.stringify(await st()))
  // Revive in combat.
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'combat', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  const r = await p.evaluate(async () => {
    const S = Game.session, pl = S.player
    pl.reset(new THREE.Vector3(0, 4000, 0), 0, 260, false); pl.gearDown = false; pl.gear = 0; S.airTime = 10
    for (let f = 0; f < 60 * 30 && S.stageState !== 'fight'; f++) { Game._step(1 / 30); if (f % 300 === 0) await new Promise(r => setTimeout(r, 0)) }
    const stage = S.stage; pl.crash('Shot down', true)
    for (let f = 0; f < 150; f++) Game._step(1 / 30)
    const dlg = $('#dlg').open && $('#dlg').innerText.slice(0, 40)
    $('#rvYes').click(); await new Promise(r => setTimeout(r, 300))
    for (let f = 0; f < 60; f++) Game._step(1 / 30)
    return { stage, dlg, state: Game.state, crashed: pl.crashed, sameStage: S.stage === stage, alt: Math.round(pl.pos.y), ir: pl.stores.ir, hull: pl.health.hull, revived: S.revived }
  })
  out.push('revive: ' + JSON.stringify(r))
  const r2 = await p.evaluate(async () => {
    const S = Game.session; S.player.crash('Shot down', true)
    for (let f = 0; f < 150; f++) Game._step(1 / 30)
    return { secondOffer: !!document.querySelector('#rvYes'), results: $('#dlg').open && $('#dlg').innerText.slice(0, 60).replace(/\s+/g, ' '), coins: save.coins }
  })
  out.push('2nd crash: ' + JSON.stringify(r2))
  await p.screenshot({ path: path.join(__dirname, 'eco-results.jpg') })
  console.log(out.join('\n')); console.log(errs.join('\n') || 'no errors'); await b.close()
})()
