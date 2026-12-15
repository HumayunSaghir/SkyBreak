// Pause → (settings change) → resume with real clicks; checks the sim keeps running.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); const errs = []
  p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)) })
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 0 }))
  await p.waitForFunction(() => Game.session && Game.state === 'flying', null, { timeout: 30000 })
  const st = () => p.evaluate(() => `${Game.state} rpm=${Game.session.player.rpm?.toFixed(3)} t=${Game.session.time?.toFixed(2)} dlg=${document.querySelector('dialog')?.open}`)
  await p.keyboard.down('ShiftLeft'); await p.waitForTimeout(800); await p.keyboard.up('ShiftLeft')
  console.log('flying', await st())
  await p.click('#pauseBtn'); await p.waitForTimeout(400); console.log('paused', await st())
  if (process.env.SET) { await p.click('#pSet'); await p.waitForTimeout(300); await p.selectOption('#sQ', '1'); await p.click('dialog [data-close]'); await p.waitForTimeout(300); console.log('after settings', await st()) }
  await p.click('#pResume'); await p.waitForTimeout(300); const a = await st(); await p.waitForTimeout(1500); console.log('resumed', a, '->', await st())
  await p.keyboard.press('Space'); await p.keyboard.press('Enter'); await p.waitForTimeout(300); console.log('space+enter after resume', await st())
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); console.log('esc', await st())
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); console.log('esc again', await st())
  console.log(errs.join('\n') || 'no errors'); await b.close()
})()
