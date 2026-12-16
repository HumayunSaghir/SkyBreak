// Store preview video: records an 18 s in-flight sequence on the real GPU (no sound, no HUD, no cursor),
// starting on the static cover image as CrazyGames asks. Records in-page with MediaRecorder (MP4/H.264
// when Chrome supports it, else WebM) so no ffmpeg is needed.
// Usage: node dev/video.cjs <W>x<H> <cover.jpg> <out (no extension)> [ac] [map] [time]
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url')
const [size = '1920x1080', cover, out = 'preview', ac = 'su57', map = '0', time = '0'] = process.argv.slice(2)
const [W, H] = size.split('x').map(Number)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--window-position=0,0', `--window-size=${W + 20},${H + 140}`, '--autoplay-policy=no-user-gesture-required'] })
  const p = await b.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(() => { window.__fixedRes = true; localStorage.setItem('skybreak2', JSON.stringify({ quality: 3, qualityManual: true, tutorialDone: true })) })
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.evaluate(([ac, map, time]) => Game.start({ aircraft: ac, mode: 'free', map: +map, time: +time, weather: 0, assisted: true, difficulty: 1 }), [ac, map, time])
  await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  await p.mouse.move(W - 1, H - 1)
  await p.evaluate(() => {
    const S = Game.session, a = S.player
    a.pos.z -= 6000; a.pos.y = World.surfaceAt(a.pos.x, a.pos.z) + 2200; a.onGround = false; a.gearDown = false; a.gear = 0; a.vel.set(0, 0, -250)
    Input.state.throttle = 1; HUD.visible = false; S.view = 'chase'
    for (const el of document.querySelectorAll('body > *')) if (!el.contains(Game.renderer.domElement)) el.style.visibility = 'hidden'
    document.body.style.cursor = 'none'
  })
  await p.waitForTimeout(2500)
  const coverUrl = cover ? 'data:image/jpeg;base64,' + fs.readFileSync(cover).toString('base64') : null
  const res = await p.evaluate(async ([W, H, coverUrl]) => {
    const S = Game.session, K = Input.keys, src = Game.renderer.domElement
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')
    let img = null; if (coverUrl) { img = new Image(); img.src = coverUrl; await img.decode() }
    const types = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
    const mime = types.find(t => MediaRecorder.isTypeSupported(t))
    // Warm up the hardware encoder with a throwaway recording: its first start stalls the page for seconds.
    { const warm = new MediaRecorder(cv.captureStream(30), { mimeType: mime }); warm.start(200); const tw = performance.now(); while (performance.now() - tw < 2500) { g.fillStyle = '#' + (Math.random() * 0xfff | 0).toString(16).padStart(3, '0'); g.fillRect(0, 0, 8, 8); await new Promise(r => requestAnimationFrame(r)) } warm.stop(); await new Promise(r => setTimeout(r, 300)) }
    const rec = new MediaRecorder(cv.captureStream(30), { mimeType: mime, videoBitsPerSecond: 10e6 }), chunks = []
    rec.ondataavailable = e => e.data.size && chunks.push(e.data)
    let t0 = performance.now(), run = true
    // Copy each frame right after it is rendered (the WebGL buffer is only valid until it is shown).
    const R = Game.renderer, orig = R.render
    R.render = function (...a) { orig.apply(this, a); if (!run) return; const t = (performance.now() - t0) / 1000; g.drawImage(t < .6 && img ? img : src, 0, 0, W, H) }
    if (img) g.drawImage(img, 0, 0, W, H)
    rec.start(500); await new Promise(r => setTimeout(r, 100)); t0 = performance.now()
    const wait = s => new Promise(r => setTimeout(r, s * 1000)), hold = async (k, s) => { K[k] = true; await wait(s); K[k] = false }
    // 0-5 s: chase, rolling hard into a climbing turn on afterburner.
    await wait(1); Input.state.throttle = 1.15; await hold('right', .45); await hold('pull', 1.6); await hold('left', .45); await wait(.9)
    // 5-11 s: slow orbit around the jet, from behind to its front quarter.
    S.view = 'orbit'; Input.state.zoom = -.35
    for (let i = 0; i <= 60; i++) { Input.state.look.x = -3.6 + i * .035; Input.state.look.y = .05 + .1 * Math.sin(i / 60 * Math.PI); await wait(.1) }
    // 11-17.5 s: chase, breaking left and dropping flares.
    S.view = 'chase'; Input.state.look.x = Input.state.look.y = 0; Input.state.zoom = 0
    await hold('left', .45); Input.press('flare'); await hold('pull', .7); await wait(.8); Input.press('flare'); await hold('right', .45); await wait(2.6)
    run = false; R.render = orig; rec.stop(); await new Promise(r => rec.onstop = r)
    const blob = new Blob(chunks, { type: mime }), buf = new Uint8Array(await blob.arrayBuffer())
    let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000))
    return { mime, b64: btoa(s), secs: (performance.now() - t0) / 1000 }
  }, [W, H, coverUrl])
  const ext = res.mime.startsWith('video/mp4') ? '.mp4' : '.webm'
  fs.writeFileSync(out + ext, Buffer.from(res.b64, 'base64'))
  console.log('saved', out + ext, res.mime, res.secs.toFixed(1) + ' s', (fs.statSync(out + ext).size / 1e6).toFixed(1) + ' MB')
  await b.close()
})()
