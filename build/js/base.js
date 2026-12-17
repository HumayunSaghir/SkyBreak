// Airbase: runway with ICAO-style markings, PAPI, lights, taxiway, shelters and tower.
'use strict'
const Base = (() => {
  const RUNWAY = { halfLength: 1500, halfWidth: 22.5, x: 0, heading: 0 } // runway 36/18 along -Z
  const group = new T.Group()
  const solids = [] // collision boxes {min, max}
  let papi = [], lights = null, apronY = .05

  function asphalt() {
    seed = 5
    return canvasTexture(256, 1024, (g, W, H) => {
      g.fillStyle = '#4a4c50'; g.fillRect(0, 0, W, H)
      for (let i = 0; i < 26000; i++) { const v = 60 + rng() * 50; g.fillStyle = `rgba(${v},${v},${v + 4},.5)`; g.fillRect(rng() * W, rng() * H, 1 + rng() * 2, 1 + rng() * 2) }
      // Rubber deposits in the centre and slab seams.
      for (let i = 0; i < 160; i++) { g.fillStyle = 'rgba(20,20,22,.10)'; g.fillRect(W / 2 - 40 + rng() * 80, rng() * H, 3 + rng() * 10, 30 + rng() * 120) }
      g.strokeStyle = 'rgba(25,25,28,.45)'; g.lineWidth = 1.5
      for (let y = 0; y < H; y += 64) { g.beginPath(); g.moveTo(0, y); g.lineTo(W, y); g.stroke() }
      g.beginPath(); g.moveTo(W / 3, 0); g.lineTo(W / 3, H); g.moveTo(2 * W / 3, 0); g.lineTo(2 * W / 3, H); g.stroke()
    })
  }

  // Apron concrete: 7.5 m slabs with joints, stains and tyre marks (texture covers 4 x 4 slabs).
  function apronTex() {
    seed = 9
    const t = canvasTexture(256, 256, (g, W, H) => {
      g.fillStyle = '#858680'; g.fillRect(0, 0, W, H)
      for (let i = 0; i < 16; i++) { const v = (rng() - .5) * 14; g.fillStyle = `rgba(${v > 0 ? '255,255,250' : '0,0,0'},${abs(v) / 120})`; g.fillRect((i % 4) * 64, floor(i / 4) * 64, 64, 64) }
      for (let i = 0; i < 9000; i++) { const v = 100 + rng() * 60; g.fillStyle = `rgba(${v},${v},${v - 4},.35)`; g.fillRect(rng() * W, rng() * H, 1 + rng() * 2, 1 + rng() * 2) }
      for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(30,28,24,.06)'; g.beginPath(); g.ellipse(rng() * W, rng() * H, 6 + rng() * 22, 4 + rng() * 14, rng() * 3, 0, 7); g.fill() }
      g.fillStyle = 'rgba(40,40,40,.35)'; for (let k = 0; k < W; k += 64) { g.fillRect(k, 0, 1.5, H); g.fillRect(0, k, W, 1.5) }
    })
    t.repeat.set(240 / 30, 900 / 30); return t
  }
  function paint(w, h, draw) { return canvasTexture(w, h, draw) }
  // Markings are batched: one merged mesh (one draw call) per texture, built by flushDecals().
  let decals = new Map()
  function decal(tex, x, z, w, l, rot = 0, y = .06) {
    const g = new T.PlaneGeometry(w, l).rotateZ(rot).rotateX(-PI / 2).translate(x, y, z)
    if (!decals.has(tex)) decals.set(tex, [])
    decals.get(tex).push(g)
  }
  function flushDecals() {
    for (const [tex, list] of decals) {
      const pos = [], nor = [], uv = [], idx = []
      for (const g of list) {
        const b = pos.length / 3
        pos.push(...g.attributes.position.array); nor.push(...g.attributes.normal.array); uv.push(...g.attributes.uv.array)
        for (const i of g.index.array) idx.push(i + b)
        g.dispose()
      }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx)
      const m = new T.Mesh(g, new T.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, ...layer(5) }))
      m.renderOrder = 2; m.receiveShadow = true; group.add(m)
    }
    decals = new Map()
  }
  // Pavement layers lie centimetres apart, far less than the depth buffer can tell apart a few km
  // away (worse on phone and Mac GPUs), so each layer gets its own polygon-offset step: the order
  // ground < shoulder < taxiway/apron < links < runway < markings < baked shadows always holds.
  const layer = k => ({ polygonOffset: true, polygonOffsetFactor: -1 - k * .5, polygonOffsetUnits: -4 * (k + 1) })
  const white = paint(8, 8, g => { g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, 8, 8) })
  const yellow = paint(8, 8, g => { g.fillStyle = '#e6b52e'; g.fillRect(0, 0, 8, 8) })

  const boxMat = {}   // one material per colour, so boxes merge into one draw call (see mergeStatic)
  function box(x, y, z, w, h, d, color, solid = true, mat) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat || boxMat[color] || (boxMat[color] = new T.MeshStandardMaterial({ color, roughness: .85 })))
    m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true; group.add(m)
    if (solid) solids.push({ min: new V3(x - w / 2, y, z - d / 2), max: new V3(x + w / 2, y + h, z + d / 2) })
    return m
  }


  // ---- Airport buildings: shaped, textured, generated in code (no downloads) ----
  // Textures are tiled in metres through world-space UVs, so every wall shows windows / panels at
  // their true size whatever the building's dimensions.
  function noiseFill(g, W, H, base, n, amp) {
    g.fillStyle = base; g.fillRect(0, 0, W, H)
    for (let i = 0; i < n; i++) { const v = rng() * amp; g.fillStyle = `rgba(${rng() < .5 ? '0,0,0' : '255,255,255'},${v})`; g.fillRect(rng() * W, rng() * H, 1 + rng() * 3, 1 + rng() * 3) }
  }
  let TX = null
  function buildingTextures() {
    seed = 41
    return {
      // One storey (3.6 m) by four window bays (12 m): concrete bands and dark glazing with mullions.
      office: canvasTexture(256, 96, (g, W, H) => {
        noiseFill(g, W, H, '#cfc8b8', 1400, .07)
        const gl = g.createLinearGradient(0, 24, 0, 70); gl.addColorStop(0, '#5c7182'); gl.addColorStop(.5, '#2b3a47'); gl.addColorStop(1, '#22303b')
        g.fillStyle = gl; g.fillRect(0, 26, W, 44)
        g.fillStyle = '#d9d3c4'; for (let x = 0; x < W; x += 64) g.fillRect(x, 26, 6, 44)
        g.fillStyle = 'rgba(210,220,228,.5)'; for (let x = 32; x < W; x += 64) g.fillRect(x, 26, 2, 44)
        g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, 70, W, 3)
      }),
      // Corrugated metal cladding (vertical ribs every ~0.25 m over a 4 m tile).
      metal: canvasTexture(128, 128, (g, W, H) => {
        noiseFill(g, W, H, '#9aa4ab', 400, .05)
        for (let x = 0; x < W; x += 8) { g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, 0, 2, H); g.fillStyle = 'rgba(0,0,0,.16)'; g.fillRect(x + 4, 0, 2, H) }
        g.fillStyle = 'rgba(0,0,0,.1)'; g.fillRect(0, H - 6, W, 6)
      }),
      // Hangar door: tall leaves with horizontal panel seams (6 m tile).
      door: canvasTexture(128, 128, (g, W, H) => {
        noiseFill(g, W, H, '#6f7c86', 300, .05)
        g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(0, 0, 3, H)
        for (let y = 0; y < H; y += 21) { g.fillStyle = 'rgba(0,0,0,.18)'; g.fillRect(0, y, W, 2); g.fillStyle = 'rgba(255,255,255,.08)'; g.fillRect(0, y + 2, W, 1) }
      }),
      // Weathered concrete with form-work joints (4 m tile).
      concrete: canvasTexture(128, 128, (g, W, H) => {
        noiseFill(g, W, H, '#a29d91', 900, .08)
        g.fillStyle = 'rgba(0,0,0,.12)'; g.fillRect(0, 0, W, 2); g.fillRect(0, 0, 2, H)
        const st = g.createLinearGradient(0, 0, 0, H); st.addColorStop(0, 'rgba(0,0,0,0)'); st.addColorStop(1, 'rgba(40,35,25,.12)'); g.fillStyle = st; g.fillRect(0, 0, W, H)
      }),
      roof: canvasTexture(64, 64, (g, W, H) => { noiseFill(g, W, H, '#5f6266', 300, .08) }),
      // Tower cab glazing: tinted glass between white frames.
      glass: canvasTexture(128, 32, (g, W, H) => {
        const gl = g.createLinearGradient(0, 0, 0, H); gl.addColorStop(0, '#8fb2c8'); gl.addColorStop(.45, '#3c5c70'); gl.addColorStop(1, '#22394a')
        g.fillStyle = gl; g.fillRect(0, 0, W, H); g.fillStyle = '#e8e6df'; for (let x = 0; x < W; x += 16) g.fillRect(x, 0, 2, H); g.fillRect(0, 0, W, 2); g.fillRect(0, H - 3, W, 3)
      }),
      sign: canvasTexture(256, 64, (g, W, H) => { g.fillStyle = '#1d2a36'; g.fillRect(0, 0, W, H); g.fillStyle = '#f2f2ee'; g.font = 'bold 40px Arial'; g.textAlign = 'center'; g.fillText('OPERATIONS', W / 2, 46) })
    }
  }
  // World-space UVs: walls use (horizontal, height), roofs (x, z); tile sizes in metres.
  function worldUV(geo, tw, th) {
    const p = geo.attributes.position, n = geo.attributes.normal, uv = new Float32Array(p.count * 2)
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = abs(n.getX(i)), ny = abs(n.getY(i))
      if (ny > .7) { uv[i * 2] = x / tw; uv[i * 2 + 1] = z / tw }
      else { uv[i * 2] = (nx > abs(n.getZ(i)) ? z : x) / tw; uv[i * 2 + 1] = y / th }
    }
    geo.setAttribute('uv', new T.BufferAttribute(uv, 2))
    return geo
  }
  const mats = {}
  function mat(name, opts = {}) {
    if (!mats[name]) mats[name] = new T.MeshStandardMaterial(Object.assign({ map: TX[name], roughness: .85 }, opts))
    return mats[name]
  }
  function part(geo, material, x, y, z, ry = 0) {
    const m = new T.Mesh(geo, material); m.position.set(x, y, z); m.rotation.y = ry; m.castShadow = m.receiveShadow = true; group.add(m); return m
  }
  // Box building: walls with one texture, a darker flat roof, a parapet and rooftop plant.
  function block(x, z, w, h, d, wall, tw, th, opts = {}) {
    const g = worldUV(new T.BoxGeometry(w, h, d).translate(x, h / 2, z), tw, th)
    const roofMat = mat('roof'), m = new T.Mesh(g, [mat(wall), mat(wall), roofMat, roofMat, mat(wall), mat(wall)])
    m.castShadow = m.receiveShadow = true; group.add(m)
    if (opts.parapet) {
      const pg = worldUV(new T.BoxGeometry(w + .6, .9, d + .6).translate(x, h + .45, z), 4, 4)
      const pm = new T.Mesh(pg, [mat('concrete'), mat('concrete'), roofMat, roofMat, mat('concrete'), mat('concrete')]); pm.castShadow = true; group.add(pm)
      seed = (x * 7 + z) | 0
      for (let i = 0; i < opts.plant; i++) part(new T.BoxGeometry(2 + rng() * 3, 1.4 + rng(), 2 + rng() * 2), mat('metal'), x + (rng() - .5) * (w - 8), h + .8, z + (rng() - .5) * (d - 8))
    }
    solids.push({ min: new V3(x - w / 2, 0, z - d / 2), max: new V3(x + w / 2, h, z + d / 2) })
    return m
  }
  function buildings() {
    if (!TX) { TX = buildingTextures(); for (const t of Object.values(TX)) t.userData.shared = true }
    for (const k in mats) delete mats[k]
    // Hardened aircraft shelters: concrete vaults with closed back walls and armoured front doors.
    for (let i = 0; i < 7; i++) {
      const z = -250 + i * 110
      const vault = worldUV(new T.CylinderGeometry(14, 14, 32, 24, 1, false, 0, PI).rotateZ(PI / 2).translate(-370, 0, z), 4, 4)
      part(vault, mat('concrete'), 0, 0, 0)
      const door = worldUV(new T.PlaneGeometry(22, 11).rotateY(PI / 2).translate(-353.85, 5.5, z), 6, 6)
      part(door, mat('door', { roughness: .6, metalness: .3, ...layer(1) }), 0, 0, 0)
      part(new T.BoxGeometry(.8, 1.2, 24), mat('concrete'), -353.6, 11.2, z)
      solids.push({ min: new V3(-386, 0, z - 14), max: new V3(-354, 14, z + 14) })
    }
    // Control tower: tapered concrete shaft, white catwalk, glazed cab, roof with antennas and a radar dome.
    const tx = -250, tz = -420
    part(worldUV(new T.CylinderGeometry(3.6, 4.6, 29, 10).translate(0, 14.5, 0), 4, 4), mat('concrete'), tx, 0, tz)
    part(new T.CylinderGeometry(8.6, 8.6, .8, 12), mat('white', { map: null, color: '#e7e4dc' }), tx, 29.4, tz)
    const cab = new T.CylinderGeometry(8.2, 7.2, 5.2, 12, 1, true); cab.translate(0, 32.4, 0)
    const cu = cab.attributes.uv; for (let i = 0; i < cu.count; i++) cu.setX(i, cu.getX(i) * 6)
    part(cab, mat('glass', { roughness: .12, metalness: .55, side: T.DoubleSide }), tx, 0, tz)
    part(new T.CylinderGeometry(9.2, 8.4, 1.1, 12), mat('white'), tx, 35.5, tz)
    part(new T.CylinderGeometry(.18, .18, 7, 6), mat('white'), tx + 3, 39.5, tz)
    part(new T.SphereGeometry(1.4, 12, 8), mat('white'), tx - 3, 37.5, tz + 2)
    solids.push({ min: new V3(tx - 8.6, 0, tz - 8.6), max: new V3(tx + 8.6, 36, tz + 8.6) })
    // Tower base building and operations offices (glazed storeys, parapets, rooftop plant, sign).
    block(tx - 4, tz + 16, 26, 7.2, 14, 'office', 12, 3.6, { parapet: true, plant: 2 })
    block(-300, -560, 60, 14.4, 34, 'office', 12, 3.6, { parapet: true, plant: 6 })
    block(-300, -640, 40, 10.8, 26, 'office', 12, 3.6, { parapet: true, plant: 4 })
    const sg = new T.PlaneGeometry(14, 3.5).rotateY(PI / 2).translate(-269.7, 12, -560); part(sg, mat('sign', { roughness: .5 }), 0, 0, 0)
    part(new T.BoxGeometry(3, .4, 12), mat('white'), -268.5, 4, -560)
    // Maintenance hangars: corrugated walls, arched roofs, big panelled doors facing the apron.
    for (let i = 0; i < 4; i++) {
      const hx = -420, hz = 600 + i * 70
      const walls = worldUV(new T.BoxGeometry(48, 10, 52).translate(hx, 5, hz), 4, 4)
      const wm = new T.Mesh(walls, [mat('metal'), mat('metal'), mat('roof'), mat('roof'), mat('metal'), mat('metal')]); wm.castShadow = wm.receiveShadow = true; group.add(wm)
      const arch = new T.CylinderGeometry(26, 26, 48, 28, 1, false, 0, PI).rotateZ(PI / 2).scale(1, 6 / 26, 1).translate(hx, 10, hz)
      part(arch, mat('roofm', { map: TX.metal, color: '#c9cfd3', roughness: .6, metalness: .35, side: T.DoubleSide }), 0, 0, 0)
      for (const s of [-1, 1]) {
        const cap = new T.CircleGeometry(26, 28, 0, PI).scale(1, 6 / 26, 1).rotateY(PI / 2).translate(hx + s * 24, 10, hz)
        part(worldUV(cap, 4, 4), mat('metal', {}), 0, 0, 0).material.side = T.DoubleSide
      }
      part(worldUV(new T.PlaneGeometry(46, 9.4).rotateY(PI / 2).translate(hx + 24.06, 4.7, hz), 6, 6), mat('door', { roughness: .6, metalness: .3, ...layer(1) }), 0, 0, 0)
      part(new T.BoxGeometry(.6, .6, 50), mat('concrete'), hx + 24.3, 9.6, hz)
      solids.push({ min: new V3(hx - 24, 0, hz - 26), max: new V3(hx + 24, 16, hz + 26) })
    }
    // Fuel farm: tanks with domed roofs, a pipe rack and a bund wall.
    for (let i = 0; i < 3; i++) {
      const fz = -200 + i * 25
      part(new T.CylinderGeometry(9, 9, 10, 24), mat('tank', { map: null, color: '#dcdad2', roughness: .5, metalness: .2 }), -470, 5, fz)
      part(new T.SphereGeometry(9, 24, 6, 0, TAU, 0, .45).scale(1, .5, 1), mat('tank'), -470, 9.2, fz)
      solids.push({ min: new V3(-479, 0, fz - 9), max: new V3(-461, 12, fz + 9) })
    }
    part(new T.BoxGeometry(1, 1.2, 80), mat('concrete'), -455, .6, -175)
    // Apron flood-light masts.
    for (const fz of [-150, 150, 450]) {
      part(new T.CylinderGeometry(.35, .45, 22, 6), mat('white'), -195, 11, fz)
      part(new T.BoxGeometry(1.4, 1, 4), mat('tank'), -195, 22.4, fz)
      solids.push({ min: new V3(-196, 0, fz - 1), max: new V3(-194, 23, fz + 1) })
    }
  }

  // Baked ground shadows: the real-time shadow map only covers ~45 m around the player, so the
  // buildings get soft shadows painted on the ground once per flight, cast along the actual sun
  // direction (long at dawn and dusk), plus contact darkening where every wall meets the ground.
  // One mesh with per-vertex alpha, one draw call, no per-frame cost.
  function bakedShadows(sunDir, night) {
    const pos = [], col = [], idx = []
    // Each vertex sits just above whatever is under it (pavement or the grass around the buildings).
    const v = (x, z, a) => { pos.push(x, Math.max(.09, World.heightAt(x, z) - elevation + .25), z); col.push(0, 0, 0, a); return pos.length / 3 - 1 }
    // Convex hull (monotone chain) of 2D points.
    const hull = pts => {
      pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1])
      const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]), lo = [], up = []
      for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p) }
      for (let i = pts.length - 1; i >= 0; i--) { const p = pts[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p) }
      lo.pop(); up.pop(); return lo.concat(up)
    }
    // Filled polygon (alpha a) with a soft feathered rim of width f fading to 0.
    const soft = (poly, a, f) => {
      const n = poly.length, cx = poly.reduce((s, p) => s + p[0], 0) / n, cz = poly.reduce((s, p) => s + p[1], 0) / n
      const c = v(cx, cz, a), inner = [], outer = []
      for (let i = 0; i < n; i++) {
        const p = poly[i], pr = poly[(i + n - 1) % n], nx = poly[(i + 1) % n]
        let ex = (nx[1] - pr[1]), ez = -(nx[0] - pr[0]); const l = Math.hypot(ex, ez) || 1; ex /= l; ez /= l
        if (ex * (p[0] - cx) + ez * (p[1] - cz) < 0) { ex = -ex; ez = -ez }
        inner.push(v(p[0], p[1], a)); outer.push(v(p[0] + ex * f, p[1] + ez * f, 0))
      }
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n
        idx.push(c, inner[j], inner[i])
        idx.push(inner[i], inner[j], outer[j], inner[i], outer[j], outer[i])
      }
    }
    const el = Math.max(.07, sunDir ? sunDir.y : 1), sx = sunDir ? sunDir.x : 0, sz = sunDir ? sunDir.z : 0, hl = Math.hypot(sx, sz) || 1
    const dark = night ? 0 : .34 * smooth(.05, .3, el) + .12   // low sun: long but fainter shadows
    for (const b of solids) {
      const w = b.max.x - b.min.x, d = b.max.z - b.min.z, h = b.max.y - b.min.y
      if (w < 3 || d < 3 || h < 2) continue
      const foot = [[b.min.x, b.min.z], [b.max.x, b.min.z], [b.max.x, b.max.z], [b.min.x, b.max.z]]
      // Contact darkening (ambient occlusion) around the base.
      soft(foot, night ? .22 : .3, 3 + h * .08)
      if (dark > .13) {
        const len = Math.min(h / el, h * 4, 70), ox = -sx / hl * len, oz = -sz / hl * len
        soft(hull(foot.concat(foot.map(p => [p[0] + ox, p[1] + oz]))), dark, 2.5 + len * .06)
      }
    }
    if (!idx.length) return
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new T.Float32BufferAttribute(col, 4)); g.setIndex(idx)
    g.computeBoundingSphere()
    const m = new T.Mesh(g, new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, ...layer(6) }))
    m.renderOrder = 3; group.add(m)
  }

  let elevation = 0
  function build(scene, night, elev = 0, sunDir = null) {
    group.clear(); solids.length = 0; papi = []; elevation = elev; group.position.y = elev
    const L = RUNWAY.halfLength, W = RUNWAY.halfWidth
    // Shoulders and runway.
    const tex = asphalt(); tex.repeat.set(1, 2 * L / 60)
    const runway = new T.Mesh(new T.PlaneGeometry(2 * W, 2 * L), new T.MeshStandardMaterial({ map: tex, roughness: .9, ...layer(4) }))
    runway.rotation.x = -PI / 2; runway.position.y = .04; runway.receiveShadow = true; group.add(runway)
    const shoulder = new T.Mesh(new T.PlaneGeometry(2 * W + 30, 2 * L + 240), new T.MeshStandardMaterial({ color: '#5e5f5a', roughness: 1, ...layer(1) }))
    shoulder.rotation.x = -PI / 2; shoulder.position.y = .02; shoulder.receiveShadow = true; group.add(shoulder)

    // Markings for both ends.
    for (const end of [1, -1]) {
      const zEdge = end * L, inward = -end
      // Threshold piano keys.
      for (let i = 0; i < 8; i++) {
        const off = (i < 4 ? -1 : 1) * (3 + (i % 4) * 4.2)
        decal(white, off, zEdge + inward * 30, 1.8, 30)
      }
      // Runway designation number.
      const num = end > 0 ? '36' : '18'
      const t = paint(256, 512, g => { g.clearRect(0, 0, 256, 512); g.fillStyle = '#f2f2ee'; g.font = 'bold 330px Arial Narrow, Arial'; g.textAlign = 'center'; g.fillText(num, 128, 420) })
      decal(t, 0, zEdge + inward * 75, 14, 28, end > 0 ? 0 : PI)
      // Touchdown zone and aiming point markings.
      for (const d of [150, 300, 450, 600, 750]) for (const s of [-1, 1]) {
        const bars = d === 300 ? 1 : d < 300 ? 3 : d < 600 ? 2 : 1
        if (d === 300) decal(white, s * 9.5, zEdge + inward * d, 6, 45)
        else for (let k = 0; k < bars; k++) decal(white, s * (8 + k * 2.4), zEdge + inward * d, 1.6, 22)
      }
    }
    // Centreline dashes and edge lines.
    for (let z = -L + 120; z < L - 120; z += 50) decal(white, 0, z, .9, 30)
    for (const s of [-1, 1]) decal(white, s * (W - .6), 0, .9, 2 * L - 4)

    // Taxiway and apron (west side).
    const taxi = new T.Mesh(new T.PlaneGeometry(23, 2 * L - 200), new T.MeshStandardMaterial({ map: tex.clone(), roughness: .9, ...layer(2) }))
    taxi.rotation.x = -PI / 2; taxi.position.set(-150, .03, 0); taxi.receiveShadow = true; group.add(taxi)
    decal(yellow, -150, 0, .3, 2 * L - 220)
    const linkMat = taxi.material.clone(); Object.assign(linkMat, layer(3))   // links cross the taxiway and shoulder
    for (const z of [-L + 160, -500, 500, L - 160]) {
      const link = new T.Mesh(new T.PlaneGeometry(130, 20), linkMat); link.rotation.x = -PI / 2; link.position.set(-87, .035, z); group.add(link)
      decal(yellow, -87, z, 128, .3, PI / 2)
    }
    const apron = new T.Mesh(new T.PlaneGeometry(240, 900), new T.MeshStandardMaterial({ map: apronTex(), roughness: .95, ...layer(2) }))
    apron.rotation.x = -PI / 2; apron.position.set(-290, apronY - .02, 200); apron.receiveShadow = true; group.add(apron)

    buildings()
    // Windsock pole.
    box(60, 0, -1300, .4, 8, .4, '#dddddd', false)

    // PAPI (both ends, left side). 3° glide path.
    for (const end of [1, -1]) {
      const z = end * (L - 300)
      for (let i = 0; i < 4; i++) {
        const x = -(W + 15 + i * 9) * end
        const housing = box(x, 0, z, 2, 1, 1, '#333333', false)
        const lamp = new T.Mesh(new T.SphereGeometry(.75, 8, 6), new T.MeshBasicMaterial({ color: '#ffffff' }))
        lamp.position.set(x, 1.6, z); group.add(lamp)
        papi.push({ lamp, pos: lamp.position, end, angle: [3.5, 3.17, 2.83, 2.5][i] })
      }
    }

    // Edge and approach lights (bright at night, small markers by day).
    const pts = []
    for (let z = -L; z <= L; z += 60) for (const s of [-1, 1]) pts.push(s * (W + 1.5), .6, z)
    for (const end of [1, -1]) for (let d = 30; d <= 900; d += 30) { pts.push(0, .8 + d * .01, end * (L + d)); if (d % 150 === 0) for (let k = -5; k <= 5; k++) pts.push(k * 3, .8 + d * .01, end * (L + d)) }
    const lg = new T.BufferGeometry(); lg.setAttribute('position', new T.Float32BufferAttribute(pts, 3))
    lights = new T.Points(lg, new T.PointsMaterial({ color: night ? '#ffe2a8' : '#ffd890', size: night ? 3.2 : 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: night ? 1 : .7 }))
    group.add(lights)
    // Approach light towers.
    for (const end of [1, -1]) for (let d = 30; d <= 900; d += 30) box(0, 0, end * (L + d), .25, .8 + d * .01, .25, '#666', false)

    flushDecals()
    // Flat pavements lie a few cm above the terrain: bias their depth so the ground never flickers through from altitude.
    group.traverse(o => { if (o.isMesh && abs(o.rotation.x + PI / 2) < 1e-3 && !o.material.polygonOffset) { o.material.polygonOffset = true; o.material.polygonOffsetFactor = -1; o.material.polygonOffsetUnits = -2 } })
    mergeStatic()
    bakedShadows(sunDir, night)
    scene.add(group)
  }

  // The base never moves: every mesh is merged into one mesh per material (one draw call each).
  // ~175 separate meshes (buildings, light posts, markings) cost ~1/3 of a phone's CPU frame time.
  function mergeStatic() {
    group.updateMatrixWorld(true)
    const keep = new Set(papi.map(p => p.lamp)), buckets = new Map(), drop = []
    const nm = new T.Matrix3(), p = new V3(), n = new V3(), inv = group.matrixWorld.clone().invert(), rel = new T.Matrix4()
    group.traverse(o => {
      if (!o.isMesh || keep.has(o)) return
      const g = o.geometry, pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv
      if (!pos || !nor) return
      const idx = g.index ? g.index.array : null, count = idx ? idx.length : pos.count
      const groups = Array.isArray(o.material) ? (g.groups.length ? g.groups : [{ start: 0, count, materialIndex: 0 }]) : [{ start: 0, count, materialIndex: 0 }]
      rel.multiplyMatrices(inv, o.matrixWorld); nm.getNormalMatrix(rel)   // relative to the group (it carries the airfield elevation)
      for (const gr of groups) {
        const mat = Array.isArray(o.material) ? o.material[gr.materialIndex] : o.material
        if (!mat) continue
        let bk = buckets.get(mat)
        if (!bk) buckets.set(mat, bk = { pos: [], nor: [], uv: [], cast: false, recv: false, order: o.renderOrder })
        bk.cast = bk.cast || o.castShadow; bk.recv = bk.recv || o.receiveShadow
        const end = min(count, gr.start + gr.count)
        for (let k = gr.start; k < end; k++) {
          const i = idx ? idx[k] : k
          p.fromBufferAttribute(pos, i).applyMatrix4(rel); n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize()
          bk.pos.push(p.x, p.y, p.z); bk.nor.push(n.x, n.y, n.z)
          if (uv) bk.uv.push(uv.getX(i), uv.getY(i)); else bk.uv.push(0, 0)
        }
      }
      drop.push(o)
    })
    for (const o of drop) { o.parent.remove(o); o.geometry.dispose() }
    for (const [mat, bk] of buckets) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(bk.pos, 3)); g.setAttribute('normal', new T.Float32BufferAttribute(bk.nor, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(bk.uv, 2))
      g.computeBoundingSphere()
      const m = new T.Mesh(g, mat); m.castShadow = bk.cast; m.receiveShadow = bk.recv; m.renderOrder = bk.order
      group.add(m)
    }
  }

  function update(camPos) {
    // PAPI shows red when the eye is below each lamp's angle.
    for (const p of papi) {
      const dz = (camPos.z - p.pos.z) * p.end, dy = camPos.y - p.pos.y - elevation
      const ang = atan2(dy, max(1, dz)) / DEG
      p.lamp.material.color.set(dz > 0 && ang > p.angle ? '#ffffff' : '#ff2a1a')
    }
  }

  function onRunway(x, z, margin = 0) { return abs(x - RUNWAY.x) < RUNWAY.halfWidth + 6 + margin && abs(z) < RUNWAY.halfLength + 60 }
  function onPavement(x, z) {
    return onRunway(x, z) || (abs(x + 150) < 14 && abs(z) < RUNWAY.halfLength - 90) || (x > -152 && x < -20 && [-RUNWAY.halfLength + 160, -500, 500, RUNWAY.halfLength - 160].some(t => abs(z - t) < 12)) || (abs(x + 290) < 120 && abs(z - 200) < 450)
  }
  function hit(p, r = 1) {
    const y = p.y - elevation
    for (const s of solids) if (p.x > s.min.x - r && p.x < s.max.x + r && y > s.min.y - r && y < s.max.y + r && p.z > s.min.z - r && p.z < s.max.z + r) return true
    return false
  }
  function clear(scene) { scene.remove(group); disposeTree(group); group.clear() }
  return { RUNWAY, get elevation() { return elevation }, build, update, onRunway, onPavement, hit, clear, group }
})()
