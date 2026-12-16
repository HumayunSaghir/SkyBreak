// Records the game's audio output and measures roughness. node dev/audiorec.cjs
//  am   = amplitude-modulation energy 8-80 Hz relative to the mean level (rattle / "tir tir" / frame-rate zipper)
//  clicks = samples whose high-passed jump is > 12x the local RMS (pops, discontinuities)
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required'] })
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); const errs = []; p.on('pageerror', e => errs.push(e.message))
  await p.addInitScript(q => { window.__Q = q;
    localStorage.setItem('skybreak2', JSON.stringify({ quality: +(window.__Q ?? 2), tutorialDone: true }))
    const orig = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (dst, ...r) {
      if (dst instanceof AudioDestinationNode) { const c = this.context; if (!c.__rec) { const sp = c.createScriptProcessor(4096, 2, 2); c.__rec = { on: false, data: [] }; sp.onaudioprocess = e => { const i = e.inputBuffer.getChannelData(0); e.outputBuffer.getChannelData(0).set(i); e.outputBuffer.getChannelData(1).set(e.inputBuffer.getChannelData(1)); if (c.__rec.on) c.__rec.data.push(new Float32Array(i)) }; orig.call(sp, dst); c.__sp = sp } return orig.call(this, c.__sp, ...r) }
      return orig.call(this, dst, ...r)
    }
  }, +(process.env.Q || 2))
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  await p.mouse.click(10, 10)
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await p.waitForFunction(() => Game.session && Game.state === 'flying' && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  const analyse = () => p.evaluate(() => {
    const c = Sound.ctx, sr = c.sampleRate, parts = c.__rec.data; c.__rec.on = false; c.__rec.data = []
    const n = parts.reduce((s, a) => s + a.length, 0), x = new Float32Array(n); let o = 0; for (const a of parts) { x.set(a, o); o += a.length }
    // Envelope in 2.5 ms bins.
    const bin = floor(sr * .0025), E = []; for (let i = 0; i + bin <= n; i += bin) { let s = 0; for (let k = 0; k < bin; k++) s += x[i + k] * x[i + k]; E.push(Math.sqrt(s / bin)) }
    // Remove slow trend (0.25 s moving average), then modulation spectrum 8-80 Hz via DFT on 1 s windows.
    const W = 100, trend = E.map((_, i) => { let s = 0, m = 0; for (let k = max(0, i - 50); k < min(E.length, i + 50); k++) { s += E[k]; m++ } return s / m })
    let am = 0, wins = 0, peakHz = 0, peakV = 0; const spec = new Float64Array(81)
    for (let w0 = 0; w0 + 400 <= E.length; w0 += 400) {
      let mean = 0; for (let i = 0; i < 400; i++) mean += trend[w0 + i]; mean /= 400; if (mean < 1e-4) continue
      for (let f = 8; f <= 80; f++) { let re = 0, im = 0; for (let i = 0; i < 400; i++) { const v = (E[w0 + i] - trend[w0 + i]) / mean, a = 2 * Math.PI * f * i / 400; re += v * Math.cos(a); im += v * Math.sin(a) } const m = Math.hypot(re, im) / 400; spec[f] += m; am += m * m }
      wins++
    }
    for (let f = 8; f <= 80; f++) if (spec[f] > peakV) { peakV = spec[f]; peakHz = f }
    // Clicks: 2nd difference vs local RMS of the 2nd difference.
    let clicks = 0; const ct = []; const d2 = new Float32Array(n); for (let i = 2; i < n; i++) d2[i] = x[i] - 2 * x[i - 1] + x[i - 2]
    const blk = 2048; for (let i0 = 0; i0 + blk <= n; i0 += blk) { let s = 0; for (let i = i0; i < i0 + blk; i++) s += d2[i] * d2[i]; const r = Math.sqrt(s / blk); if (r < 1e-5) continue; for (let i = i0; i < i0 + blk; i++) if (Math.abs(d2[i]) > 12 * r) { clicks++; ct.push(+(i / sr).toFixed(2)); i += 200 } }
    let rms = 0; for (let i = 0; i < n; i++) rms += x[i] * x[i]
    return { secs: +(n / sr).toFixed(1), dB: +(10 * Math.log10(rms / n + 1e-12)).toFixed(1), am: +Math.sqrt(am / max(1, wins)).toFixed(3), amPeakHz: peakHz, clicks, at: ct.slice(0, 40).join(" ") }
  })
  const res = {}
  // 1) Take-off roll in chase view, full afterburner.
  await p.evaluate(() => { Game.session.view = 'chase'; Input.state.throttle = 1; Sound.ctx.__rec.on = true })
  await p.waitForTimeout(9000); res.rollAB = await analyse()
  // 2) Flyby passes (fixed camera), afterburner and military power.
  for (const [k, thr] of [['flybyAB', 1], ['flybyMil', .85]]) {
    await p.evaluate(thr => { const S = Game.session, a = S.player; a.reset(new THREE.Vector3(0, 400, 3000), 0, 260, false); a.gearDown = false; a.gear = 0; Input.state.throttle = thr; S.view = 'flyby'; const fixed = new THREE.Vector3(40, 380, 3000 - 1800); window.__iv = setInterval(() => { S.cam.flyby = fixed.clone() }, 5) }, thr)
    await p.waitForTimeout(500); await p.evaluate(() => { Sound.ctx.__rec.on = true })
    await p.waitForTimeout(9500); res[k] = await analyse(); await p.evaluate(() => clearInterval(window.__iv))
  }
  // 3) Steady cruise, chase view.
  await p.evaluate(() => { const S = Game.session, a = S.player; a.reset(new THREE.Vector3(0, 1500, 0), 0, 250, false); a.gearDown = false; a.gear = 0; Input.state.throttle = .8; S.view = 'chase'; Sound.ctx.__rec.on = true })
  await p.waitForTimeout(8000); res.cruise = await analyse()
  for (const [k, v] of Object.entries(res)) console.log(k.padEnd(9), JSON.stringify(v))
  console.log(errs.join('\n') || 'no errors'); await b.close()
})()
