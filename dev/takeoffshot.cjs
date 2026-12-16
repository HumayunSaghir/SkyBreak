// Take-off views on the real GPU (phone-like viewport by default): chase and cockpit on the runway,
// then rolling. node dev/takeoffshot.cjs [WxH] [quality] [dpr] [ac]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const [size = '844x390', q = '1', dpr = '2', ac = 'f16c'] = process.argv.slice(2), [W, H] = size.split('x').map(Number)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--window-position=0,0', `--window-size=${W + 20},${H + 140}`] })
  const ctx = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: +dpr, hasTouch: true, isMobile: true }), p = await ctx.newPage()
  p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(q => localStorage.setItem('skybreak2', JSON.stringify({ quality: q, qualityManual: true, tutorialDone: true })), +q)
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  await p.evaluate(ac => Game.start({ aircraft: ac, mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }), ac)
  await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 }); await p.waitForTimeout(2500)
  const tag = path.join(__dirname, 'to-' + size + '-q' + q)
  await p.screenshot({ path: tag + '-chase.jpg', quality: 85 })
  await p.evaluate(() => { Game.session.view = 'cockpit' }); await p.waitForTimeout(800); await p.screenshot({ path: tag + '-cockpit.jpg', quality: 85 })
  await p.evaluate(() => { Game.session.view = 'chase'; Input.state.throttle = 1 }); await p.waitForTimeout(6000); await p.screenshot({ path: tag + '-roll.jpg', quality: 85 })
  console.log(await p.evaluate(() => 'renderer ' + Game.renderer.domElement.width + 'x' + Game.renderer.domElement.height + ' quality ' + save.quality))
  await b.close()
})()
