// Terrain swimming check: camera rolls down the runway 8 m per frame; the mountain skyline (first
// non-sky row per column, sky drawn magenta) should barely move. Reports mean skyline jump per step.
// node dev/swim.cjs [quality]   (env BUILD = index.html of another build to compare)
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const q = +(process.argv[2] || 1)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--window-position=0,0', '--window-size=1000,700'] })
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(q => { window.__fixedRes = true; localStorage.setItem('skybreak2', JSON.stringify({ quality: q, qualityManual: true, tutorialDone: true })) }, q)
  await p.goto(pathToFileURL(process.env.BUILD || path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  await p.evaluate(() => Game.start({ aircraft: 'f16c', mode: 'free', map: 0, time: 1, weather: 0, assisted: true, difficulty: 1 }))
  await p.waitForFunction(() => Game.session && Game.state === 'flying' && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  const r = await p.evaluate(async () => {
    const sc = Game.session.model.parent; sc.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.zenith) o.visible = false; if ((o.isMesh || o.isPoints) && !(o.geometry.attributes.iNode || o.userData.snap)) o.visible = false })
    sc.background = new THREE.Color('#ff00ff'); sc.fog = null; HUD.visible = false
    const R = Game.renderer, orig = R.render.bind(R); let z = 1200
    R.render = (s, c) => { c.position.set(0, Base.elevation + 6, z); c.lookAt(0, Base.elevation + 140, z - 4000); c.updateMatrixWorld(); World.update(0, c.position, c.position, c); orig(s, c) }
    const cv = R.domElement, g = document.createElement('canvas'); g.width = cv.width; g.height = cv.height; const x = g.getContext('2d')
    const lines = []
    for (let i = 0; i < 60; i++) {
      z = 1200 - i * 8
      await new Promise(res => requestAnimationFrame(() => { x.drawImage(cv, 0, 0); res() }))
      const d = x.getImageData(0, 0, g.width, g.height).data, W = g.width, H = g.height, line = []
      for (let cx = 0; cx < W; cx += 2) { let y = 0; for (; y < H; y++) { const k = (y * W + cx) * 4; if (!(d[k] > 200 && d[k + 1] < 60 && d[k + 2] > 200)) break } line.push(y) }
      lines.push(line)
    }
    let sum = 0, n = 0, big = 0
    // Jerk (second difference): smooth parallax scores ~0, swimming / popping scores high.
    for (let i = 1; i < lines.length - 1; i++) for (let c = 0; c < lines[i].length; c++) { if (lines[i][c] >= g.height * .9) continue; const dd = Math.abs(lines[i + 1][c] - 2 * lines[i][c] + lines[i - 1][c]); sum += dd; n++; if (dd >= 2) big++ }
    return { meanJerkPx: +(sum / n).toFixed(3), jerks2pxPlus: big, samples: n }
  })
  console.log(process.env.BUILD ? 'OLD' : 'NEW', 'q' + q, JSON.stringify(r)); await b.close()
})()
