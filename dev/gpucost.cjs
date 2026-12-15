// Real-GPU frame timing on this machine (headed Chrome, D3D11). Usage: node gpufps.cjs <quality> [mode] [ac] [map]
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const [q = '2', mode = 'free', ac = 'f16c', map = '0'] = process.argv.slice(2)
  const b = await chromium.launch({ channel: 'chrome', headless: false, args: ['--use-angle=d3d11', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--window-size=1920,1080', '--window-position=0,0'] })
  const p = await b.newPage({ viewport: { width: 1536, height: 864 }, deviceScaleFactor: +(process.env.DPR || 1.25) }); p.on('pageerror', e => console.log('ERR', e.message))
  await p.addInitScript(q => localStorage.setItem('skybreak2', JSON.stringify({ quality: q, tutorialDone: true })), +q)
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  const gpu = await p.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); const d = gl.getExtension('WEBGL_debug_renderer_info'); return d ? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : '?' })
  await p.evaluate(([ac, mode, map]) => Game.start({ aircraft: ac, mode, map: +map, time: 1, weather: 1, assisted: true, difficulty: 1 }), [ac, mode, map])
  await p.waitForFunction(() => Game.session && !document.querySelector('#cover').classList.contains('on'), null, { timeout: 60000 })
  const r = await p.evaluate(async () => {
    const S = Game.session, a = S.player; a.pos.y += 600; a.onGround = false; a.gearDown = false; a.gear = 0; a.vel.set(0, 0, -230); Input.state.throttle = .9
    await new Promise(r => setTimeout(r, 2000))
    const R = Game.renderer, gl = R.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); if (!ext) return 'no timer ext'
    const sc = S.model.parent, cam = Game._camera
    Game.pause(); document.querySelector('dialog') && document.querySelector('dialog').close()
    const gpu = async () => { const res = []; for (let i = 0; i < 30; i++) { const q = gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); R.render(sc, cam); gl.endQuery(ext.TIME_ELAPSED_EXT); for (let w = 0; w < 40 && !gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE); w++) await new Promise(r => setTimeout(r, 15)); if (gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE) && !gl.getParameter(ext.GPU_DISJOINT_EXT)) res.push(gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6); gl.deleteQuery(q) } res.sort((x, y) => x - y); return +(res[res.length >> 1] || -1).toFixed(2) }
    const out = { base: await gpu() }
    R.shadowMap.type = THREE.PCFShadowMap; sc.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true) }); await gpu(); out.pcf = await gpu(); R.shadowMap.type = THREE.PCFSoftShadowMap; sc.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true) }); await gpu()
    const ter = sc.children.find(c => c.isMesh && c.geometry.attributes.position.count > 50000); const upd = () => { sc.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true) }) }
    ter.receiveShadow = false; upd(); await gpu(); out.terrainNoRecv = await gpu(); ter.receiveShadow = true; upd(); await gpu()
    const casters = []; sc.traverse(o => { if (o.castShadow) { casters.push(o) } }); out.nCasters = casters.length; casters.forEach(o => o.castShadow = false); await gpu(); out.noCasters = await gpu(); casters.forEach(o => o.castShadow = true)
    const ac = new Set(); S.model.traverse(o => ac.add(o)); const acC = casters.filter(o => ac.has(o)), other = casters.filter(o => !ac.has(o)); out.acCasters = acC.length
    acC.forEach(o => o.castShadow = false); await gpu(); out.noAircraftCast = await gpu(); acC.forEach(o => o.castShadow = true)
    other.forEach(o => o.castShadow = false); await gpu(); out.noBaseCast = await gpu(); other.forEach(o => o.castShadow = true)
    const agg = {}; other.forEach(o => { const k = (o.parent && (o.parent.name || o.parent.type)) + '/' + (o.isInstancedMesh ? 'inst' + o.count : o.type) + (o.frustumCulled ? '' : '!fc') + '/' + (o.geometry ? o.geometry.attributes.position.count : 0); agg[k] = (agg[k] || 0) + 1 }); out.other = agg
    out.sm = World.sun ? 1 : 0; let sun = null; sc.traverse(o => { if (o.isDirectionalLight && o.castShadow) sun = o }); out.shadowCam = sun && JSON.stringify([sun.shadow.camera.left, sun.shadow.camera.right, sun.shadow.camera.near, sun.shadow.camera.far, sun.shadow.mapSize.x, sun.shadow.autoUpdate])
    R.shadowMap.autoUpdate = false; await gpu(); out.shadowFrozen = await gpu(); R.shadowMap.autoUpdate = true
    const sun2 = (() => { let x; sc.traverse(o => { if (o.isDirectionalLight && o.castShadow) x = o }); return x })(); sun2.shadow.map.dispose(); sun2.shadow.map = null; sun2.shadow.mapSize.set(1024, 1024); await gpu(); out.sm1024 = await gpu()
    const pr = R.getPixelRatio(); R.setPixelRatio(1); out.pr1 = await gpu(); R.setPixelRatio(pr)
    const sh = R.shadowMap.enabled; R.shadowMap.enabled = false; sc.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true) }); await gpu(); out.noShadow = await gpu(); R.shadowMap.enabled = sh; sc.traverse(o => { if (o.material) [].concat(o.material).forEach(m => m.needsUpdate = true) }); await gpu()
    return out
  })
  console.log(gpu, 'q' + q, mode, JSON.stringify(r))
  await b.close()
})()
