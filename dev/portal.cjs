// Portal integration test: the game in an iframe on a scrolling host page with a mocked Poki or
// CrazyGames SDK. Checks SDK call order, audio muted during ads, rewarded flows, no host scrolling.
// node dev/portal.cjs [poki|crazygames] [adFails]
const { chromium } = require('playwright'), path = require('path'), http = require('http'), fs = require('fs')
const platform = process.argv[2] || 'poki', adFails = process.argv[3] === 'fail'
const root = path.join(__dirname, '..', 'build')
const host = `<!doctype html><body style="margin:0;background:#334"><div style="height:120px">portal header</div><iframe id="g" src="/index.html" style="width:960px;height:540px;border:0" allow="autoplay; fullscreen"></iframe><div style="height:3000px">more portal content</div></body>`
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u === '/host.html') { r.setHeader('content-type', 'text/html'); return r.end(host) } const f = path.join(root, decodeURIComponent(u)); if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() } r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' }[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r) }).listen(0)
;(async () => {
  const port = srv.address().port
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const p = await b.newPage({ viewport: { width: 1100, height: 700 } }); const errs = []
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message)); p.on('response', r => { if (r.status() >= 400) errs.push('HTTP ' + r.status() + ' ' + r.url()) }); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)) })
  await p.addInitScript(([platform, adFails]) => {
    if (location.pathname !== '/index.html') return
    const log = window.__sdk = []
    const audio = () => (typeof Sound !== 'undefined' && Sound.ctx) ? Sound.ctx.state : 'none'
    const ad = (kind, ok) => new Promise(res => { log.push(kind + ':start audio=' + audio()); setTimeout(() => { log.push(kind + ':end audio=' + audio()); res(ok) }, 400) })
    if (platform === 'poki') window.PokiSDK = { init: () => { log.push('init'); return Promise.resolve() }, gameLoadingFinished: () => log.push('loadingFinished'), gameplayStart: () => log.push('gameplayStart'), gameplayStop: () => log.push('gameplayStop'), commercialBreak: () => ad('commercial', true), rewardedBreak: () => ad('rewarded', !adFails) }
    else window.CrazyGames = { SDK: { init: () => { log.push('init'); return Promise.resolve() }, game: { settings: { muteAudio: false }, addSettingsChangeListener: f => { window.__cgSet = f }, loadingStart: () => log.push('loadingStart'), loadingStop: () => log.push('loadingFinished'), gameplayStart: () => log.push('gameplayStart'), gameplayStop: () => log.push('gameplayStop'), happytime: () => log.push('happytime') }, ad: { requestAd: (type, cb) => { cb.adStarted(); ad(type === 'midgame' ? 'commercial' : 'rewarded', true).then(() => adFails && type === 'rewarded' ? cb.adError('no fill') : cb.adFinished()) } } } }
  }, [platform, adFails])
  await p.goto(`http://localhost:${port}/host.html`)
  const f = await (await p.waitForSelector('#g')).contentFrame()
  await f.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  const out = [], step = (k, v) => out.push(k.padEnd(26) + v)
  step('platform detected', await f.evaluate(() => Portal.platform + ' ready=' + Portal.ready))
  step('dev unlock off', await f.evaluate(() => document.querySelectorAll('#fleetList button.locked').length + ' locked jets'))
  // Host page must not scroll from game input.
  await p.mouse.click(600, 400); await p.waitForTimeout(200)
  for (const k of ['Space', 'ArrowDown', 'PageDown', 'End', 'ArrowUp']) await p.keyboard.press(k)
  await p.mouse.move(600, 400); await p.mouse.wheel(0, 800); await p.waitForTimeout(300)
  step('host scroll after keys/wheel', await p.evaluate(() => scrollY))
  // Rewarded unlock (needs 1 ad for MiG-21).
  await f.evaluate(() => { save.aircraft = 'mig21'; store() }); await f.click('#nextAc'); await f.click('#prevAc'); await f.waitForTimeout(300)
  await f.click('#adUnlock'); await f.waitForTimeout(900)
  step('ad unlock mig21', await f.evaluate(() => save.unlocked.includes('mig21') ? 'unlocked' : 'not unlocked; toast=' + $('#toast').textContent))
  // Launch (free jet) -> commercial break then gameplayStart.
  await f.evaluate(() => { save.aircraft = 'f16c'; store() }); await f.click('#nextAc'); await f.click('#prevAc'); await f.waitForTimeout(300)
  await f.click('#fly'); await f.waitForFunction(() => Game.state === 'flying', null, { timeout: 60000 }); await f.waitForTimeout(500)
  await p.keyboard.press('Escape'); await f.waitForTimeout(300); const ps = await f.evaluate(() => Game.state)
  await f.click('#pResume'); await f.waitForTimeout(300)
  step('pause/resume', ps + ' -> ' + await f.evaluate(() => Game.state))
  // Combat revive via rewarded ad.
  await f.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'combat', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await f.waitForFunction(() => Game.state === 'flying'); 
  await f.evaluate(async () => { const S = Game.session, a = S.player; a.reset(new THREE.Vector3(0, 4000, 0), 0, 260, false); a.gearDown = false; a.gear = 0; S.airTime = 10; for (let i = 0; i < 60 * 40 && S.stageState !== 'fight'; i++) { Game._step(1 / 30); if (i % 300 === 0) await new Promise(r => setTimeout(r, 0)) } a.crash('Shot down', true); for (let i = 0; i < 150; i++) Game._step(1 / 30) })
  await f.waitForSelector('#rvYes', { timeout: 15000 }); await f.click('#rvYes'); await f.waitForTimeout(1200)
  step('revive', await f.evaluate(() => Game.state + (Game.session.revived ? ' (revived)' : ' (not revived)') + ' dialog=' + ($('#dlg').open ? $('#dlg').innerText.slice(0, 30).replace(/\s+/g, ' ') : 'closed')))
  if (platform === 'crazygames') { await f.evaluate(() => window.__cgSet({ muteAudio: true })); step('CG mute setting', await f.evaluate(() => Sound.muted + ' ctx=' + Sound.ctx.state)); await f.evaluate(() => window.__cgSet({ muteAudio: false })) }
  console.log(out.join('\n')); console.log('SDK calls: ' + (await f.evaluate(() => window.__sdk.join(' > '))))
  console.log(errs.join('\n') || 'no errors'); await b.close(); srv.close()
})()
