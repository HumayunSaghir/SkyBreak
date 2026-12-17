// Records a flyby (fixed camera 60 m beside the path) and renders a spectrogram + loudness curve
// to dev/flyby-<name>.png, and the raw audio to dev/flyby-<name>.wav.  node dev/flybyspec.cjs [thr] [name] [ac]
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), { pathToFileURL } = require('url')
const thr = +(process.argv[2] || 1), name = process.argv[3] || 'ab', ac = process.argv[4] || 'f16c'
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--autoplay-policy=no-user-gesture-required', '--window-size=1300,800'] })
  const p = await b.newPage({ viewport: { width: 1200, height: 700 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(x => { window.__x = x;
    localStorage.setItem('skybreak2', JSON.stringify({ quality: x.includes('q1') ? 1 : 2, tutorialDone: true }))
    const orig = AudioNode.prototype.connect
    AudioNode.prototype.connect = function (dst, ...r) {
      if (dst instanceof AudioDestinationNode) { const c = this.context; if (!c.__tap) { const tap = c.createGain(); orig.call(tap, dst); const msd = c.createMediaStreamDestination(); orig.call(tap, msd); c.__tap = tap; c.__rec = { start() { this.chunks = []; this.mr = new MediaRecorder(msd.stream, { mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 256000 }); this.mr.ondataavailable = e => this.chunks.push(e.data); this.mr.start() }, stop() { return new Promise(res => { this.mr.onstop = async () => { const ab = await new Blob(this.chunks).arrayBuffer(); res(await c.decodeAudioData(ab)) }; this.mr.stop() }) } } } return orig.call(this, c.__tap, ...r) }
      return orig.call(this, dst, ...r)
    }
  }, process.env.X || '')
  await p.goto(pathToFileURL(process.env.BUILD || path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 }); await p.mouse.click(10, 10)
  await p.evaluate(ac => Game.start({ aircraft: ac, mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }), ac)
  await p.waitForFunction(() => Game.session && Game.state === 'flying' && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  await p.evaluate(thr => {
    const S = Game.session, a = S.player; a.reset(new THREE.Vector3(0, 400, 1000 + 5200), 0, 250, false); a.gearDown = false; a.gear = 0; Input.state.throttle = thr
    S.view = 'flyby'; const fixed = new THREE.Vector3(60, 390, 3500 - 2500)
    Object.defineProperty(S.cam, 'flyby', { get: () => fixed, set: () => { }, configurable: true }); window.__iv = 0
    window.__trk = []; window.__ti = setInterval(() => window.__trk.push([Sound.ctx.currentTime, a.pos.z - fixed.z, a.tas]), 50)
  }, thr)
  await p.waitForTimeout(8500); await p.evaluate(() => { Sound.ctx.__rec.start(); window.__t0 = Sound.ctx.currentTime; window.__fr = []; let last = performance.now(); const tick = () => { const n = performance.now(); window.__fr.push([Sound.ctx.currentTime, n - last]); last = n; if (window.__fr.length < 100000) requestAnimationFrame(tick) }; requestAnimationFrame(tick) })
  await p.waitForTimeout(22000)
  const info = await p.evaluate(async () => {
    clearInterval(window.__iv); clearInterval(window.__ti)
    const c = Sound.ctx, buf = await c.__rec.stop(), sr = buf.sampleRate
    const L = buf.getChannelData(0), R = buf.numberOfChannels > 1 ? buf.getChannelData(1) : L, n = L.length
    window.__gaps = 'mediarecorder'
    // Spectrogram: 2048-pt FFT, hop 512, log frequency 40 Hz-16 kHz.
    const N = 2048, hop = 1024, cols = floor((n - N) / hop), W = 1100, H = 420
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H + 190; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H + 190)
    const re = new Float64Array(N), im = new Float64Array(N), win = new Float64Array(N).map((_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / N))
    function fft(re, im) { const n = re.length; for (let i = 1, j = 0; i < n; i++) { let bit = n >> 1; for (; j & bit; bit >>= 1) j ^= bit; j ^= bit; if (i < j) { [re[i], re[j]] = [re[j], re[i]];[im[i], im[j]] = [im[j], im[i]] } } for (let len = 2; len <= n; len <<= 1) { const a = -2 * Math.PI / len; for (let i = 0; i < n; i += len) for (let k = 0; k < len / 2; k++) { const cr = Math.cos(a * k), ci = Math.sin(a * k), xr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci, xi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr; re[i + k + len / 2] = re[i + k] - xr; im[i + k + len / 2] = im[i + k] - xi; re[i + k] += xr; im[i + k] += xi } } }
    const img = g.createImageData(W, H), lv = [], cen = []
    for (let x = 0; x < W; x++) {
      const c0 = floor(x / W * cols) * hop; for (let i = 0; i < N; i++) { re[i] = (L[c0 + i] + R[c0 + i]) * .5 * win[i]; im[i] = 0 } fft(re, im)
      const mag = new Float64Array(N / 2); let tot = 0, wsum = 0; for (let k = 1; k < N / 2; k++) { mag[k] = Math.hypot(re[k], im[k]); tot += mag[k] * mag[k]; wsum += mag[k] * mag[k] * k * sr / N }
      cen.push(wsum / (tot + 1e-12))
      for (let y = 0; y < H; y++) { const f = 40 * Math.pow(16000 / 40, 1 - y / H), k = Math.round(f * N / sr), db = 20 * Math.log10(mag[k] + 1e-9), v = Math.max(0, Math.min(1, (db + 40) / 70)); const o = (y * W + x) * 4; img.data[o] = 255 * Math.min(1, v * 1.6); img.data[o + 1] = 255 * Math.max(0, v * 1.6 - .6); img.data[o + 2] = 255 * Math.max(0, .5 - v) * v * 4; img.data[o + 3] = 255 }
    }
    g.putImageData(img, 0, 0)
    g.fillStyle = '#fff'; g.font = '11px monospace'; for (const f of [100, 300, 1000, 3000, 10000]) { const y = H * (1 - Math.log(f / 40) / Math.log(16000 / 40)); g.fillText(f + 'Hz', 2, y); g.fillRect(40, y, 6, 1) }
    // Loudness (dB, 50 ms) and distance markers.
    const seg = floor(sr * .05), base = H + 180
    g.strokeStyle = '#6cf'; g.beginPath(); const dbs = []
    for (let i = 0; i + seg <= n; i += seg) { let s = 0; for (let k = i; k < i + seg; k++) s += L[k] * L[k] + R[k] * R[k]; const db = 10 * Math.log10(s / seg / 2 + 1e-12); dbs.push(db); const x = i / n * W, y = base - (db + 60) * 2.8; i ? g.lineTo(x, y) : g.moveTo(x, y) } g.stroke()
    g.fillStyle = '#ff0'; for (const [t, dz] of window.__trk) { const x = (t - window.__t0) / (n / sr) * W; if (x < 0 || x > W) continue; if (Math.abs(dz) < 30) { g.fillRect(x, 0, 2, H + 190); g.fillText('PASS', x + 3, 12) } }
    g.fillStyle = '#ccc'; for (let s = 0; s < n / sr; s++) g.fillText(s + 's', s / (n / sr) * W, H + 12)
    // Biggest 50 ms level jumps.
    const jumps = []; for (let i = 1; i < dbs.length; i++) jumps.push([+(dbs[i] - dbs[i - 1]).toFixed(1), +(i * .05).toFixed(2)]); jumps.sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]))
    const hb = floor(sr * .01), hf = []; { let y1 = 0, x1 = 0; const a = Math.exp(-2 * Math.PI * 3000 / sr); for (let i = 0; i + hb <= n; i += hb) { let e = 0; for (let k = i; k < i + hb; k++) { const x = (L[k] + R[k]) * .5, y = a * (y1 + x - x1); x1 = x; y1 = y; e += y * y } hf.push(e) } }
    const stripes = []; for (let i = 5; i < hf.length - 5; i++) { const nb = [...hf.slice(i - 5, i - 1), ...hf.slice(i + 2, i + 6)].sort((a, b) => a - b), med = nb[4]; if (hf[i] > med * 2.5 && hf[i] > 1e-6) stripes.push(i * .01) }
    const fr = window.__fr.map(([t, d]) => [t - window.__t0, d]), long = fr.filter(r => r[1] > 33)
    const near = stripes.filter(t => long.some(([lt]) => Math.abs(lt - t) < .12)).length
    window.__strip = { stripes: stripes.length, after: stripes.filter(t => t > 10.5).length, longFrames: long.length, longAfterPass: long.filter(r => r[0] > 10.5).length, stripesNearLongFrame: near, worstFrameMs: Math.round(Math.max(...fr.map(r => r[1]))), medFrameMs: +fr.map(r => r[1]).sort((a, b) => a - b)[fr.length >> 1].toFixed(1) }
    const passT = (window.__trk.find(r => r[1] < 0) || [0])[0] - window.__t0
    return { strip: window.__strip, gaps: window.__gaps, png: cv.toDataURL('image/png'), sr, L: Array.from(L.filter((_, i) => i % 1 === 0).subarray ? L : L), jumps: jumps.slice(0, 8), passT: +passT.toFixed(2), peakDb: +Math.max(...dbs).toFixed(1), cen: cen.filter((_, i) => i % 50 === 0).map(v => Math.round(v)) }
  })
  fs.writeFileSync(path.join(__dirname, `flyby-${name}.png`), Buffer.from(info.png.split(',')[1], 'base64'))
  // WAV (mono, 16-bit).
  const L = Float32Array.from(info.L), buf = Buffer.alloc(44 + L.length * 2)
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + L.length * 2, 4); buf.write('WAVEfmt ', 8); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(info.sr, 24); buf.writeUInt32LE(info.sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(L.length * 2, 40)
  for (let i = 0; i < L.length; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(L[i] * 32767))), 44 + i * 2)
  fs.writeFileSync(path.join(__dirname, `flyby-${name}.wav`), buf)
  console.log(name, JSON.stringify(info.strip), '\n ', 'pass at', info.passT, 's  peak', info.peakDb, 'dB  biggest 50ms jumps', JSON.stringify(info.jumps), ' centroid/2.3s', info.cen.join(' '))
  await b.close()
})()
