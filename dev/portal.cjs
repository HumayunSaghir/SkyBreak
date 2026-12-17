// Portal integration test: the game in an iframe on a scrolling host page with a mocked Poki or
// CrazyGames SDK. Checks the portal rules: SDK call order (no event twice in a row, no ad before the
// first flight), audio muted during ads, one ad = one reward, no rewarded buttons when ads are off,
// CrazyGames Data module / device type / mute setting, no host-page scrolling.
// node dev/portal.cjs [poki|crazygames] [ok|fail|noads|disabled]
//   fail: ads unfilled · noads: the Basic Launch build (SKYBREAK_NO_ADS) · disabled: CG returns adsDisabled
const { chromium } = require('playwright'), path = require('path'), http = require('http'), fs = require('fs')
const platform = process.argv[2] || 'poki', adMode = process.argv[3] || 'ok'
const root = path.join(__dirname, '..', 'build')
const host = `<!doctype html><body style="margin:0;background:#334"><div style="height:120px">portal header</div><iframe id="g" src="/index.html" style="width:960px;height:540px;border:0" allow="autoplay; fullscreen"></iframe><div style="height:3000px">more portal content</div></body>`
const srv = http.createServer((q, r) => { const u = q.url.split('?')[0]; if (u === '/host.html') { r.setHeader('content-type', 'text/html'); return r.end(host) } const f = path.join(root, decodeURIComponent(u)); if (!f.startsWith(root) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() } r.setHeader('content-type', { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' }[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r) }).listen(0)
;(async () => {
  const port = srv.address().port
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader', '--autoplay-policy=no-user-gesture-required'] })
  const p = await b.newPage({ viewport: { width: 1100, height: 700 } }); const errs = []
  p.on('pageerror', e => errs.push('PAGEERROR ' + e.message)); p.on('response', r => { if (r.status() >= 400 && !r.url().endsWith('favicon.ico')) errs.push('HTTP ' + r.status() + ' ' + r.url()) }); p.on('console', m => { if (m.type() === 'error' && !m.text().includes('favicon')) errs.push(m.text().slice(0, 200)) })
  await p.addInitScript(([platform, adMode]) => {
    if (location.pathname !== '/index.html') return
    if (adMode === 'noads') window.SKYBREAK_NO_ADS = true
    const log = window.__sdk = []
    const audio = () => (typeof Sound !== 'undefined' && Sound.ctx) ? Sound.ctx.state : 'none'
    const ad = (kind, ok) => new Promise(res => { log.push(kind + ':start audio=' + audio()); setTimeout(() => { log.push(kind + ':end audio=' + audio()); res(ok) }, 400) })
    if (platform === 'poki') window.PokiSDK = { init: () => { log.push('init'); return Promise.resolve() }, gameLoadingFinished: () => log.push('loadingFinished'), gameplayStart: () => log.push('gameplayStart'), gameplayStop: () => log.push('gameplayStop'), commercialBreak: () => ad('commercial', true), rewardedBreak: () => ad('rewarded', adMode === 'ok') }
    else {
      const store = window.__cgData = {}
      window.CrazyGames = { SDK: {
        init: () => { log.push('init'); return Promise.resolve() },
        game: { settings: { muteAudio: false }, addSettingsChangeListener: f => { window.__cgSet = f }, loadingStart: () => log.push('loadingStart'), loadingStop: () => log.push('loadingFinished'), gameplayStart: () => log.push('gameplayStart'), gameplayStop: () => log.push('gameplayStop'), happytime: () => log.push('happytime') },
        user: { systemInfo: { device: { type: 'desktop' }, locale: 'en-US' } },
        data: { getItem: k => store[k] ?? null, setItem: (k, v) => { store[k] = String(v) }, removeItem: k => { delete store[k] }, clear: () => { for (const k in store) delete store[k] } },
        ad: {
          hasAdblock: () => Promise.resolve(false),
          requestAd: (type, cb) => {
            const kind = type === 'midgame' ? 'commercial' : 'rewarded'
            if (adMode === 'disabled') { log.push(kind + ':adsDisabled'); return setTimeout(() => cb.adError({ code: 'adsDisabled' }), 50) }
            log.push(kind + ':requested audio=' + audio())
            setTimeout(() => { cb.adStarted(); ad(kind, true).then(() => adMode === 'fail' && type === 'rewarded' ? cb.adError({ code: 'unfilled' }) : cb.adFinished()) }, 100)
          }
        }
      } }
    }
  }, [platform, adMode])
  await p.goto(`http://localhost:${port}/host.html`)
  const f = await (await p.waitForSelector('#g')).contentFrame()
  await f.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  const out = [], step = (k, v) => out.push(k.padEnd(28) + v)
  const pick = async id => { await f.evaluate(id => { save.aircraft = id; store() }, id); await f.click('#nextAc'); await f.click('#prevAc'); await f.waitForTimeout(300) }
  step('platform detected', await f.evaluate(() => Portal.platform + ' ready=' + Portal.ready + ' rewardOK=' + Portal.rewardOK))
  step('dev unlock off', await f.evaluate(() => document.querySelectorAll('#fleetList button.locked').length + ' locked jets'))
  // Host page must not scroll from game input.
  await p.mouse.click(600, 400); await p.waitForTimeout(200)
  for (const k of ['Space', 'ArrowDown', 'PageDown', 'End', 'ArrowUp']) await p.keyboard.press(k)
  await p.mouse.move(600, 400); await p.mouse.wheel(0, 800); await p.waitForTimeout(300)
  step('host scroll after keys/wheel', await p.evaluate(() => scrollY))
  // First flight of the visit: straight into gameplay, no ad before it.
  await pick('rafale')
  await f.click('#fly'); await f.waitForFunction(() => Game.state === 'flying', null, { timeout: 60000 }); await f.waitForTimeout(500)
  step('first flight, no ad', await f.evaluate(() => window.__sdk.some(x => x.startsWith('commercial')) ? 'AD SHOWN' : 'ok'))
  await p.keyboard.press('Escape'); await f.waitForTimeout(300); const ps = await f.evaluate(() => Game.state)
  await f.click('#pResume'); await f.waitForTimeout(300)
  step('pause/resume', ps + ' -> ' + await f.evaluate(() => Game.state))
  await f.evaluate(() => Game.toMenu()); await f.waitForTimeout(500)
  // Rewarded: a cheap jet unlocks for good with one ad; an expensive one gets a trial flight.
  await pick('mig21')
  const shown = await f.evaluate(() => !$('#adUnlock').hidden)
  step('ad button shown', shown + ' · ' + await f.evaluate(() => $('#adUnlock').innerText.replace(/\s+/g, ' ')))
  if (shown) {
    await f.click('#adUnlock'); await f.waitForTimeout(1000)
    step('ad unlock mig21', await f.evaluate(() => save.unlocked.includes('mig21') ? 'unlocked' : 'not unlocked; toast=' + $('#toast').textContent + ' button ' + ($('#adUnlock').hidden ? 'hidden' : 'shown')))
    await pick('f22')
    if (await f.evaluate(() => $('#adUnlock').hidden)) step('ad trial f22', 'button hidden (ads unavailable)')
    else { await f.click('#adUnlock'); await f.waitForTimeout(1000) }
    if (!await f.evaluate(() => $('#adUnlock').hidden) || adMode === 'ok') step('ad trial f22', await f.evaluate(() => $('#fly').innerText.replace(/\s+/g, ' ').slice(0, 40)))
    if (adMode === 'ok') {
      await f.click('#fly'); await f.waitForFunction(() => Game.state === 'flying', null, { timeout: 60000 })
      step('trial flight', await f.evaluate(() => Game.session.opts.aircraft + ' unlocked=' + save.unlocked.includes('f22')))
      await f.evaluate(() => Game.toMenu()); await f.waitForTimeout(500)
    }
  }
  // Combat revive via rewarded ad (only offered when rewarded ads work).
  await f.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'combat', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await f.waitForFunction(() => Game.state === 'flying')
  await f.evaluate(async () => { const S = Game.session, a = S.player; a.reset(new THREE.Vector3(0, 4000, 0), 0, 260, false); a.gearDown = false; a.gear = 0; S.airTime = 10; for (let i = 0; i < 60 * 40 && S.stageState !== 'fight'; i++) { Game._step(1 / 30); if (i % 300 === 0) await new Promise(r => setTimeout(r, 0)) } a.crash('Shot down', true); for (let i = 0; i < 150; i++) Game._step(1 / 30) })
  await f.waitForFunction(() => $('#dlg').open, null, { timeout: 15000 })
  if (await f.$('#rvYes')) {
    step('revive buttons', await f.evaluate(() => [...document.querySelectorAll('.revive .actions button')].map(b => b.textContent + '(' + b.className + ')').join(' | ')))
    await f.click('#rvYes'); await f.waitForTimeout(1200)
    step('revive', await f.evaluate(() => Game.state + (Game.session.revived ? ' (revived)' : ' (not revived)') + ' dialog=' + ($('#dlg').open ? $('#dlg').innerText.slice(0, 30).replace(/\s+/g, ' ') : 'closed')))
  } else step('revive', 'not offered; results=' + await f.evaluate(() => $('#dlg').innerText.slice(0, 30).replace(/\s+/g, ' ') + ' double=' + !!$('#rDouble')))
  if (platform === 'crazygames') {
    await f.evaluate(() => window.__cgSet({ muteAudio: true })); step('CG mute setting', await f.evaluate(() => Sound.muted + ' ctx=' + Sound.ctx.state)); await f.evaluate(() => window.__cgSet({ muteAudio: false }))
    step('CG data module', await f.evaluate(() => { const d = JSON.parse(window.__cgData.skybreak2 || '{}'); return 'saved=' + !!window.__cgData.skybreak2 + ' unlocked=' + JSON.stringify(d.unlocked) + ' coins=' + d.coins }))
  }
  const log = await f.evaluate(() => window.__sdk), ev = log.filter(x => x === 'gameplayStart' || x === 'gameplayStop')
  const twice = ev.some((x, i) => i && x === ev[i - 1]), during = log.some((x, i) => /^gameplay/.test(x) && log.slice(0, i).filter(y => /:start/.test(y)).length > log.slice(0, i).filter(y => /:end/.test(y)).length)
  step('SDK event rules', (twice ? 'EVENT TWICE IN A ROW ' : '') + (during ? 'EVENT DURING AD' : '') || 'ok')
  console.log(out.join('\n')); console.log('SDK calls: ' + log.join(' > '))
  console.log(errs.join('\n') || 'no errors'); await b.close(); srv.close()
})()
