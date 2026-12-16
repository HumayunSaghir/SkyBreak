// Touch-swipe check on a phone: the settings panel, the jet list and dialogs must scroll by finger.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  const ctx = await b.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }), p = await ctx.newPage()
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 0, tutorialDone: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 }); await p.waitForTimeout(800)
  const cdp = await ctx.newCDPSession(p)
  // Finger drag (raw touch events) from the element's centre.
  const swipe = async (sel, dx, dy) => { const r = await p.evaluate(s => { const e = document.querySelector(s).getBoundingClientRect(); return { x: e.left + e.width / 2, y: e.top + e.height / 2 } }, sel); await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y }] }); for (let i = 1; i <= 12; i++) { await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: r.x + dx * i / 12, y: r.y + dy * i / 12 }] }); await p.waitForTimeout(16) } await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); await p.waitForTimeout(500) }
  const pos = sel => p.evaluate(s => { const e = document.querySelector(s); return [e.scrollLeft, e.scrollTop] }, sel)
  await swipe('#mission .scroll', 0, -120); console.log('settings panel scroll', JSON.stringify(await pos('#mission .scroll')))
  await swipe('#fleetList', -250, 0); console.log('jet list scroll', JSON.stringify(await pos('#fleetList')))
  await p.click('[data-open="credits"]'); await p.waitForTimeout(400)
  const sc = await p.evaluate(() => { const d = document.querySelector('#dlg'); const els = [d, ...d.querySelectorAll('*')].filter(e => e.scrollHeight > e.clientHeight + 4 && getComputedStyle(e).overflowY !== 'visible'); return els.map(e => e.tagName + (e.id ? '#' + e.id : '') + (e.className ? '.' + e.className : ''))[0] })
  console.log('credits scroller', sc)
  if (sc) { await swipe('#dlg', 0, -120); console.log('credits scroll', JSON.stringify(await p.evaluate(() => { const d = document.querySelector('#dlg'); return [d, ...d.querySelectorAll('*')].map(e => e.scrollTop).filter(Boolean) }))) }
  await b.close()
})()
