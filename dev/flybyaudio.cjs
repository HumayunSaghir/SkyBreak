// Loudness (dB) over a flyby at the flyby camera, sampled every 0.25 s. node dev/flybyaudio.cjs
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] })
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(() => {
    localStorage.setItem('skybreak2', JSON.stringify({ quality: 2, tutorialDone: true }))
    const orig = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (dst, ...r) { if (dst instanceof AudioDestinationNode) { const c = this.context; if (!c.__an) { c.__an = c.createAnalyser(); c.__an.fftSize = 4096; orig.call(c.__an, dst) } return orig.call(this, c.__an, ...r) } return orig.call(this, dst, ...r) }
  })
  await p.goto(pathToFileURL(process.env.BUILD || path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.mouse.click(10, 10)
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  const out = await p.evaluate(async () => {
    const S = Game.session, a = S.player; a.reset(new THREE.Vector3(0, 400, 3000), 0, 260, false); a.gearDown = false; a.gear = 0; Input.state.throttle = 1
    S.view = 'flyby'; S.cam.flyby = null
    await new Promise(r => setTimeout(r, 300))
    // Fixed camera 2.5 km ahead, 40 m to the side.
    const fixed = new THREE.Vector3(40, 380, a.pos.z - 2500)
    const c = Game._camera, iv = setInterval(() => { S.cam.flyby = fixed.clone() }, 5)
    const an = Sound.ctx.__an, buf = new Float32Array(an.fftSize), res = []
    for (let i = 0; i < 80; i++) { await new Promise(r => setTimeout(r, 250)); an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; const dz = (a.pos.z - fixed.z) | 0; res.push((20 * Math.log10(Math.sqrt(s / buf.length) + 1e-6)).toFixed(0) + '@' + dz) }
    clearInterval(iv); return res.join(' ')
  })
  console.log(out); console.log(errs.join('\n') || 'no errors'); await b.close()
})()
