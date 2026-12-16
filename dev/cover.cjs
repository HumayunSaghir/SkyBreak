// Store cover art: renders an in-flight scene on the real GPU, then adds the title.
// Env: HUD=1 keeps the HUD (gameplay screenshots), VIEW=chase|cockpit|orbit (default orbit), MAP time etc. via args.
// Usage: node dev/cover.cjs <ac> <map> <time> <W>x<H> <yaw> <pitch> <zoom> <bank> <out.jpg> [title 0|1] [titlePos top|bottom|left]
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url')
const [ac = 'f22', map = '0', time = '2', size = '1920x1080', yaw = '0.6', pitch = '0.1', zoom = '0', bank = '25', out = 'cover.jpg', title = '1', tpos = 'left'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--window-position=0,0', `--window-size=${W + 20},${H + 140}`] })
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(() => localStorage.setItem('skybreak2', JSON.stringify({ quality: 3, qualityManual: true, tutorialDone: true, muted: true })))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.evaluate(([ac, map, time]) => Game.start({ aircraft: ac, mode: 'free', map: +map, time: +time, weather: 0, assisted: true, difficulty: 1 }), [ac, map, time])
  await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  await p.evaluate(([yaw, pitch, zoom, bank, hud, view]) => {
    const S = Game.session, a = S.player
    a.pos.z -= 6000; a.pos.y = World.surfaceAt(a.pos.x, a.pos.z) + 900; a.onGround = false; a.gearDown = false; a.gear = 0; a.vel.set(0, 0, -230); Input.state.throttle = .9
    HUD.visible = hud; S.view = view; window.__hud = hud
    window.__pose = () => {
      // Hold a steady banked turn for the shot.
      a.quat.setFromEuler(new THREE.Euler(.06, 0, -bank * Math.PI / 180, 'YXZ'))
      Input.state.look.x = yaw; Input.state.look.y = pitch; Input.state.zoom = zoom
    }
    window.__pose(); setInterval(window.__pose, 16)
  }, [+yaw, +pitch, +zoom, +bank, !!process.env.HUD, process.env.VIEW || 'orbit'])
  await p.waitForTimeout(3500)
  await p.evaluate(() => HUD.clear()); await p.waitForTimeout(150)
  if (!process.env.HUD) await p.evaluate(() => { for (const el of document.querySelectorAll('body > :not(canvas)')) if (!el.contains(document.querySelector('canvas'))) el.style.visibility = 'hidden' })
  const shot = await p.screenshot({ type: 'png' })
  if (title === '1') {
    const img = 'data:image/png;base64,' + shot.toString('base64'), s = Math.min(W, H)
    const big = Math.round(Math.min(s * .11, W * .085)), pos = tpos === 'top' ? 'top:7%;left:0;right:0;justify-content:center' : tpos === 'bottom' ? 'bottom:8%;left:0;right:0;justify-content:center' : `top:${Math.round(H * .1)}px;left:${Math.round(W * .06)}px`
    const shade = tpos === 'left' ? 'linear-gradient(90deg,#0009,#0000 55%)' : tpos === 'top' ? 'linear-gradient(#0009,#0000 45%)' : 'linear-gradient(#0000 50%,#000a)'
    await p.setContent(`<html><body style="margin:0;width:${W}px;height:${H}px;overflow:hidden;background:url(${img}) center/cover">
      <div style="position:absolute;inset:0;background:${shade}"></div>
      <div style="position:absolute;${pos};display:flex;align-items:center;gap:${big * .28}px;font:700 ${big}px/1 Bahnschrift,'Arial Narrow',sans-serif;letter-spacing:.2em;color:#fff;text-shadow:0 4px 24px #000a">
        <svg viewBox="0 0 24 24" style="width:${big * .8}px;height:${big * .8}px;fill:#ffb347;filter:drop-shadow(0 3px 10px #000a)"><path d="M12 3 22 20l-10-4.6L2 20z"/></svg><span>SKYBREAK</span></div>
      </body></html>`)
    await p.waitForTimeout(300)
    await p.screenshot({ path: out, type: 'jpeg', quality: 92 })
  } else fs.writeFileSync(out.replace(/\.jpe?g$/i, '.png'), shot) // untitled shots are PNG
  console.log('saved', out); await b.close()
})()
