// Terrain solidity check: sky hidden, background magenta, camera looking down at several altitudes
// and positions; any magenta pixel is a hole in the ground. node dev/cracks.cjs [quality]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const q = +(process.argv[2] || 2)
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--window-position=0,0', '--window-size=1000,700'] })
  const p = await b.newPage({ viewport: { width: 960, height: 540 } }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(q => { window.__fixedRes = true; localStorage.setItem('skybreak2', JSON.stringify({ quality: q, qualityManual: true, tutorialDone: true })) }, q)
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href); await p.waitForSelector('#menu:not([hidden])', { timeout: 60000 })
  let bad = 0
  for (const map of [0, 1, 3]) {
    await p.evaluate(map => Game.start({ aircraft: 'f16c', mode: 'free', map, time: 1, weather: 0, assisted: true, difficulty: 1 }), map)
    await p.waitForFunction(() => Game.session && Game.state === 'flying' && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
    await p.evaluate(() => { const sc = Game.session.model.parent; sc.traverse(o => { if (o.material && o.material.uniforms && o.material.uniforms.zenith) o.visible = false }); sc.background = new THREE.Color('#ff00ff'); sc.fog = null; HUD.visible = false; Game.session.view = 'chase' })
    for (const [alt, pitch, x, z] of [[150, -45, 3000, -9000], [60, -40, -2500, 6000], [800, -45, -7000, 4000], [2500, -50, 12000, 15000], [6000, -55, -20000, -20000], [9000, -45, 5000, 30000]]) {
      const r = await p.evaluate(async ([alt, pitch, x, z]) => {
        const S = Game.session, a = S.player
        const set = () => { a.pos.set(x, World.surfaceAt(x, z) + alt, z); a.vel.set(0, 0, -200); a.quat.setFromEuler(new THREE.Euler(pitch * Math.PI / 180, .7, 0, 'YXZ')); a.onGround = false; a.crashed = false }
        for (let i = 0; i < 20; i++) { set(); await new Promise(r => requestAnimationFrame(r)) }
        const c = Game.renderer.domElement, g = document.createElement('canvas'); g.width = c.width; g.height = c.height; const x2 = g.getContext('2d')
        set(); await new Promise(r => requestAnimationFrame(() => { x2.drawImage(c, 0, 0); r() }))
        const d = x2.getImageData(0, 0, g.width, g.height).data; let m = 0
        for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] < 60 && d[i + 2] > 200) m++
        return { m, patches: World._ter.count }
      }, [alt, pitch, x, z])
      if (r.m > 0) bad++
      console.log('map' + map, 'alt', alt, 'pitch', pitch, 'magenta px', r.m, 'patches', r.patches)
    }
    await p.evaluate(() => Game.toMenu())
  }
  console.log(bad ? bad + ' VIEWS WITH HOLES' : 'solid: no holes'); await b.close()
})()
