// Procedural aircraft models built from the specs in aircraft.js.
'use strict'
const Models = (() => {
  const RING = 40, SUB = 4

  // Geometry accumulator: collects triangles with per-vertex colour, then becomes one mesh.
  class Builder {
    constructor() { this.pos = []; this.col = []; this.idx = []; this.paint = [] }
    add(positions, indices, color, painted = true) {
      const base = this.pos.length / 3, c = new T.Color(color)
      for (let i = 0; i < positions.length; i += 3) {
        this.pos.push(positions[i], positions[i + 1], positions[i + 2])
        this.col.push(c.r, c.g, c.b); this.paint.push(painted ? 1 : 0)
      }
      for (const i of indices) this.idx.push(i + base)
    }
    addGeometry(g, color, painted = true, matrix) {
      g = g.index ? g : g
      const p = g.attributes.position, v = new V3(), arr = []
      for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); if (matrix) v.applyMatrix4(matrix); arr.push(v.x, v.y, v.z) }
      const ind = g.index ? Array.from(g.index.array) : [...Array(p.count).keys()]
      if (matrix && matrix.determinant() < 0) for (let i = 0; i < ind.length; i += 3) { const t = ind[i + 1]; ind[i + 1] = ind[i + 2]; ind[i + 2] = t }
      this.add(arr, ind, color, painted)
      g.dispose()
    }
    geometry() {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(this.pos, 3))
      g.setAttribute('color', new T.Float32BufferAttribute(this.col, 3))
      g.setIndex(this.idx)
      g.computeVertexNormals()
      // Box-projected UVs so the camouflage and panel texture wrap around every surface.
      const n = g.attributes.normal, p = g.attributes.position, uv = []
      for (let i = 0; i < p.count; i++) {
        const ax = abs(n.getX(i)), ay = abs(n.getY(i)), az = abs(n.getZ(i))
        const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
        if (ay >= ax && ay >= az) uv.push(x / 9, z / 9)
        else if (ax >= az) uv.push(z / 9, y / 9 + .37)
        else uv.push(x / 9 + .21, y / 9 + .53)
      }
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      return g
    }
  }

  // Mirror helper: adds a copy reflected in x with flipped winding.
  function addMirrored(b, positions, indices, color, painted) {
    b.add(positions, indices, color, painted)
    const m = positions.slice(); for (let i = 0; i < m.length; i += 3) m[i] = -m[i]
    const f = indices.slice(); for (let i = 0; i < f.length; i += 3) { const t = f[i + 1]; f[i + 1] = f[i + 2]; f[i + 2] = t }
    b.add(m, f, color, painted)
  }

  // Superellipse ring.
  function ring(cx, cy, w, top, bottom, nt, nb, z, out) {
    for (let k = 0; k < RING; k++) {
      const a = k / RING * TAU, c = cos(a), s = sin(a)
      const n = s >= 0 ? nt : nb
      const x = cx + w * sign(c) * pow(abs(c), 2 / n)
      const y = cy + (s >= 0 ? top : bottom) * sign(s) * pow(abs(s), 2 / n)
      out.push(x, y, z)
    }
  }
  function loftIndices(rows, capEnd) {
    const idx = []
    for (let j = 0; j < rows - 1; j++) for (let k = 0; k < RING; k++) {
      const a = j * RING + k, b = j * RING + (k + 1) % RING, c = a + RING, d = b + RING
      idx.push(a, b, c, b, d, c)
    }
    return idx
  }

  // Fuselage loft from [s, w, top, bottom, nTop, nBottom] stations.
  function fuselage(b, spec, z0, color) {
    const pos = [], rows = smoothStations(spec.body.map(([s, w, t, bt, nt = 2, nb = 2]) => [s, w, t, bt, nt, nb]))
    for (const [s, w, t, bt, nt, nb] of rows) ring(0, 0, max(w, .001), max(t, .001), max(bt, .001), nt, nb, s - z0, pos)
    const idx = loftIndices(rows.length)
    // Tail cap.
    const last = (rows.length - 1) * RING, c = pos.length / 3
    const lz = pos[last * 3 + 2]; pos.push(0, 0, lz)
    for (let k = 0; k < RING; k++) idx.push(last + k, last + (k + 1) % RING, c)
    b.add(pos, idx, color)
    // Open nose (MiG-21 style intake): dark recessed face.
    const f0 = spec.body[0]
    if (f0[1] > .05) {
      const face = []; ring(0, 0, f0[1] * .9, f0[2] * .9, f0[3] * .9, 2, 2, f0[0] - z0 + .35, face); face.push(0, 0, f0[0] - z0 + .35)
      const fi = []; for (let k = 0; k < RING; k++) fi.push(k, RING, (k + 1) % RING)
      b.add(face, fi, '#1d1f22', false)
    }
  }

  // Catmull-Rom resampling of loft stations (all numeric fields), so lofts are smooth.
  function smoothStations(st) {
    if (st.length < 3) return st
    const out = [], P = i => st[clamp(i, 0, st.length - 1)]
    for (let i = 0; i < st.length - 1; i++) for (let k = 0; k < SUB; k++) {
      const t = k / SUB, p0 = P(i - 1), p1 = P(i), p2 = P(i + 1), p3 = P(i + 2)
      out.push(p1.map((_, j) => {
        const a = p0[j], b = p1[j], c = p2[j], d = p3[j]
        const v = .5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t)
        return j === 0 ? lerp(b, c, t) : clamp(v, min(b, c) - abs(c - b) * .25, max(b, c) + abs(c - b) * .25)
      }))
    }
    out.push(st.at(-1).slice())
    return out
  }

  // Intake ducts / nacelles from [s, x, y, w, h, n].
  function duct(b, stations, z0, color, darkColor) {
    const pos = [], rows = smoothStations(stations)
    for (const [s, x, y, w, h, n] of rows) ring(x, y, w, h, h, n, n, s - z0, pos)
    const idx = loftIndices(rows.length)
    const mirror = stations[0][1] !== 0
    const put = (p, i, c, painted) => mirror ? addMirrored(b, p, i, c, painted) : b.add(p, i, c, painted)
    put(pos, idx, color, true)
    // Rounded intake lip.
    const [s, x, y, w, h, n] = stations[0]
    const lip = [], li = []
    for (let q = 0; q <= 4; q++) {
      const a = q / 4 * PI, k = 1 - .09 * (1 - cos(a)) / 2, dz = sin(a) * .07
      ring(x, y, w * k, h * k, h * k, n, n, s - z0 + dz, lip)
    }
    for (let j = 0; j < 4; j++) for (let k = 0; k < RING; k++) { const a = j * RING + k, bb = j * RING + (k + 1) % RING; li.push(a, bb, a + RING, bb, bb + RING, a + RING) }
    put(lip, li, color, true)
    // Dark inlet face, recessed.
    const face = []
    ring(x, y, w * .9, h * .9, h * .9, n, n, s - z0 + .35, face)
    face.push(x, y, s - z0 + .35)
    const fi = []; for (let k = 0; k < RING; k++) fi.push(k, RING, (k + 1) % RING)
    put(face, fi, darkColor, false)
    // Cap the rear end.
    const L = stations.at(-1), back = []
    ring(L[1], L[2], L[3], L[4], L[4], L[5], L[5], L[0] - z0, back); back.push(L[1], L[2], L[0] - z0)
    const bi = []; for (let k = 0; k < RING; k++) bi.push(k, (k + 1) % RING, RING)
    put(back, bi, color, true)
  }

  // Airfoil profile sampled at cosine-spaced chord stations (NACA 4-digit symmetric).
  const NP = 9
  const chordU = [...Array(NP).keys()].map(i => (1 - cos(i / (NP - 1) * PI)) / 2)
  function halfThickness(u, tr) { return 5 * tr * (.2969 * sqrt(u) - .126 * u - .3516 * u * u + .2843 * u ** 3 - .1036 * u ** 4) }

  // Lifting surface. sections: [span, sLE, chord, offset]. Returns positions/indices in
  // (span, thick, chord) local space mapped by `vertical`.
  function surface(sections, tr, z0, vertical) {
    const pos = [], idx = [], K = NP * 2 - 2
    const put = (sp, th, ch) => vertical ? pos.push(th, sp, ch) : pos.push(sp, th, ch)
    for (const [sp, le, c, off = 0] of sections) {
      const t = max(tr * c, .035)
      for (let i = 0; i < NP; i++) put(sp, off + halfThickness(chordU[i], t / c) * c, le + chordU[i] * c - z0)
      for (let i = NP - 2; i >= 1; i--) put(sp, off - halfThickness(chordU[i], t / c) * c, le + chordU[i] * c - z0)
    }
    for (let j = 0; j < sections.length - 1; j++) for (let k = 0; k < K; k++) {
      const a = j * K + k, bb = j * K + (k + 1) % K, c = a + K, d = bb + K
      if (vertical) idx.push(a, c, bb, bb, c, d); else idx.push(a, bb, c, bb, d, c)
    }
    // Tip cap.
    const last = (sections.length - 1) * K, ctr = pos.length / 3, L = sections.at(-1)
    put(L[0], L[3] || 0, L[1] + L[2] * .45 - z0)
    for (let k = 0; k < K; k++) vertical ? idx.push(last + k, ctr, last + (k + 1) % K) : idx.push(last + k, last + (k + 1) % K, ctr)
    return { pos, idx }
  }

  function addSurface(b, def, z0, color) {
    if (!def) return
    const { pos, idx } = surface(def.sec, def.t || .045, z0, false)
    addMirrored(b, pos, idx, color, true)
  }

  // A movable surface becomes its own mesh around a pivot so it can deflect.
  function movingSurface(def, z0, side, material, color) {
    const { pos, idx } = surface(def.sec, def.t || .04, z0, false)
    const root = def.sec[0], pivotZ = root[1] + root[2] * (def.pivot || .4) - z0
    const b = new Builder()
    if (side < 0) {
      for (let i = 0; i < pos.length; i += 3) pos[i] = -pos[i]
      for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t }
    }
    for (let i = 2; i < pos.length; i += 3) pos[i] -= pivotZ
    for (let i = 1; i < pos.length; i += 3) pos[i] -= root[3] || 0
    b.add(pos, idx, color)
    const m = new T.Mesh(b.geometry(), material)
    m.position.set(0, root[3] || 0, pivotZ)
    return m
  }

  function fin(b, def, z0, color, group, material) {
    const sides = def.x ? [-1, 1] : [1]
    for (const s of sides) {
      const sec = def.sec.map(([h, le, c]) => [h, le, c, 0])
      const { pos, idx } = surface(sec, .05, z0, true)
      const m4 = new T.Matrix4().makeRotationZ(-s * def.cant * DEG).setPosition(def.x * s, def.y, 0)
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx)
      const fb = new Builder(); fb.addGeometry(g, color, true, m4)
      const mesh = new T.Mesh(fb.geometry(), material); group.add(mesh)
    }
  }

  function ventral(b, def, z0, color) {
    if (!def) return
    const sides = def.x ? [-1, 1] : [1]
    for (const s of sides) {
      const sec = [[0, def.s, def.chord, 0], [def.h, def.s + def.chord * .45, def.chord * .5, 0]]
      const { pos, idx } = surface(sec, .06, z0, true)
      const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx)
      const m4 = new T.Matrix4().makeRotationZ(PI + s * def.cant * DEG).setPosition(def.x * s, -.35, 0)
      b.addGeometry(g, color, true, m4)
    }
  }

  function nozzle(b, n, z0, metal, dark) {
    const sides = n.x ? [-1, 1] : [1], out = []
    for (const s of sides) {
      const x = n.x * s, z = n.s - z0
      if (n.type === '2d') {
        const g = new T.BoxGeometry(n.r * 2.1, n.r * 1.5, n.len)
        b.addGeometry(g, metal, false, new T.Matrix4().makeTranslation(x, n.y, z + n.len / 2))
        const inner = new T.PlaneGeometry(n.r * 1.8, n.r * 1.1)
        b.addGeometry(inner, dark, false, new T.Matrix4().makeTranslation(x, n.y, z + n.len + .01))
        out.push({ x, y: n.y, z: z + n.len, r: n.r * .8, flat: true })
      } else {
        // Converging nozzle with overlapping petals (ridged outer shell), darker toward the exit.
        const prof = [[1, 0], [.99, .2], [.95, .45], [.9, .7], [.86, .92], [.85, 1]].map(([rr, zz]) => new T.Vector2(n.r * rr, n.len * zz))
        const g = new T.LatheGeometry(prof, 32), gp = g.attributes.position
        for (let i = 0; i < gp.count; i++) {
          const px = gp.getX(i), pz = gp.getZ(i), a = Math.atan2(pz, px), yy = gp.getY(i) / n.len
          const k = 1 + .025 * smooth(.3, .6, yy) * (abs(sin(a * 8)) > .5 ? 1 : -.2)
          gp.setX(i, px * k); gp.setZ(i, pz * k)
        }
        g.computeVertexNormals()
        b.addGeometry(g, metal, false, new T.Matrix4().makeRotationX(PI / 2).setPosition(x, n.y, z))
        const turkey = new T.CylinderGeometry(n.r * 1.01, n.r * 1.01, n.len * .38, 32, 1, true)
        b.addGeometry(turkey, '#55585d', false, new T.Matrix4().makeRotationX(PI / 2).setPosition(x, n.y, z + n.len * .81))
        const inner = new T.CylinderGeometry(n.r * .8, n.r * .8, .4, 20, 1, true)
        b.addGeometry(inner, dark, false, new T.Matrix4().makeRotationX(-PI / 2).setPosition(x, n.y, z + n.len - .2))
        const back = new T.CircleGeometry(n.r * .8, 20)
        b.addGeometry(back, '#1a1b1e', false, new T.Matrix4().makeTranslation(x, n.y, z + n.len - .35))
        // Nozzle petals.
        const petals = new T.TorusGeometry(n.r * .88, .035, 4, 24)
        b.addGeometry(petals, dark, false, new T.Matrix4().makeTranslation(x, n.y, z + n.len))
        out.push({ x, y: n.y, z: z + n.len, r: n.r * .78 })
      }
    }
    return out
  }

  // Interpolate a wing at a spanwise fraction to place stores.
  function wingStation(wing, f) {
    const sec = wing.sec, x0 = sec[0][0], x1 = sec.at(-1)[0], x = x0 + (x1 - x0) * f
    for (let i = 0; i < sec.length - 1; i++) {
      const a = sec[i], c = sec[i + 1]
      if (x <= c[0] + 1e-6) { const t = (x - a[0]) / (c[0] - a[0]); return { x, le: lerp(a[1], c[1], t), c: lerp(a[2], c[2], t), y: lerp(a[3] || 0, c[3] || 0, t) } }
    }
    const L = sec.at(-1); return { x: L[0], le: L[1], c: L[2], y: L[3] || 0 }
  }

  // Shared missile mesh factory (also used for launched missiles).
  const missileCache = {}
  function missileGeometry(kind) {
    if (missileCache[kind]) return missileCache[kind]
    const len = kind === 'ir' ? 2.9 : 3.66, r = kind === 'ir' ? .064 : .089
    const b = new Builder()
    b.addGeometry(new T.CylinderGeometry(r, r, len * .86, 12), '#e9ebe8', false, new T.Matrix4().makeRotationX(PI / 2).setPosition(0, 0, len * .07))
    b.addGeometry(new T.ConeGeometry(r, len * .14, 12), kind === 'ir' ? '#2d3540' : '#d9dbd6', false, new T.Matrix4().makeRotationX(-PI / 2).setPosition(0, 0, -len * .43))
    b.addGeometry(new T.CylinderGeometry(r * .99, r * .99, .08, 12), '#c8a23c', false, new T.Matrix4().makeRotationX(PI / 2).setPosition(0, 0, -len * .25))
    for (let k = 0; k < 4; k++) {
      const a = k * PI / 2 + PI / 4
      for (const [z, sz] of [[len * .4, .2], [-len * .28, .12]]) {
        const fin = new T.BoxGeometry(.008, sz, sz * 1.4)
        b.addGeometry(fin, '#d8d9d4', false, new T.Matrix4().makeRotationZ(a).setPosition(cos(a + PI / 2) * (r + sz / 2) * -1, sin(a + PI / 2) * (r + sz / 2) * -1, z))
      }
    }
    return (missileCache[kind] = b.geometry())
  }
  const missileMaterial = new T.MeshStandardMaterial({ vertexColors: true, roughness: .45, metalness: .2 })

  // Camouflage / panel texture per paint scheme.
  const skinCache = {}
  function skin(spec) {
    const key = spec.paint.join() + (spec.camo ? 'c' : '')
    if (skinCache[key]) return skinCache[key]
    seed = 31 + key.length * 7
    const t = canvasTexture(1024, 1024, (g, W, H) => {
      const [base, dark, light] = spec.paint
      g.fillStyle = base; g.fillRect(0, 0, W, H)
      // Soft camouflage blotches.
      const blobs = spec.camo ? 70 : 34
      for (let i = 0; i < blobs; i++) {
        g.fillStyle = spec.camo ? (i % 3 === 0 ? dark : i % 3 === 1 ? light : base) : (i % 2 ? dark : light)
        g.globalAlpha = spec.camo ? .95 : .35
        g.beginPath()
        const cx = rng() * W, cy = rng() * H, r = 50 + rng() * 140
        for (let k = 0; k <= 12; k++) { const a = k / 12 * TAU, rr = r * (.6 + rng() * .5); g.lineTo(cx + cos(a) * rr * 1.5, cy + sin(a) * rr) }
        g.fill()
      }
      g.globalAlpha = 1
      // Weathering speckle.
      for (let i = 0; i < 9000; i++) { g.fillStyle = rng() > .5 ? 'rgba(255,255,255,.035)' : 'rgba(0,0,0,.045)'; g.fillRect(rng() * W, rng() * H, 2 + rng() * 5, 1 + rng() * 3) }
      // Panel lines and fasteners (shared layout with the normal map).
      g.globalCompositeOperation = 'multiply'; g.globalAlpha = .32; g.drawImage(panels(), 0, 0, W, H)
      g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1
      // Exhaust/gun soot streaks and leading-edge wear.
      for (let i = 0; i < 14; i++) { g.fillStyle = 'rgba(30,30,30,.05)'; g.fillRect(rng() * W, rng() * H, 60 + rng() * 200, 6 + rng() * 14) }
    })
    t.userData.shared = true
    return (skinCache[key] = t)
  }

  let envMap = null, rendererRef = null, pmremEnv = null, pmremRT = null, pmremGen = null
  let sky = { zenith: '#2e63a3', horizon: '#cfe3f2', ground: '#4f6a3c', sunDir: null, sun: '#fff4e2', night: 0, clouds: .3 }
  function setRenderer(r) { rendererRef = r }
  // The jets reflect the sky they fly in: zenith, horizon haze, the ground of the map and a bright
  // sun at its real position. Painted per flight into a small equirect canvas, prefiltered once
  // (PMREM) into the same render target, so every material keeps its texture and nothing recompiles.
  function paintSky(g, W, H) {
    const c = n => new T.Color(n), hz = c(sky.horizon), zn = c(sky.zenith), gd = c(sky.ground)
    const css = (col, k = 1) => 'rgb(' + [col.r, col.g, col.b].map(v => Math.round(Math.min(1, v * k) * 255)).join(',') + ')'
    const gr = g.createLinearGradient(0, 0, 0, H)
    gr.addColorStop(0, css(zn)); gr.addColorStop(.3, css(zn.clone().lerp(hz, .55))); gr.addColorStop(.47, css(hz)); gr.addColorStop(.5, css(hz.clone().lerp(gd, .3), 1.05))
    gr.addColorStop(.53, css(gd.clone().lerp(hz, .35))); gr.addColorStop(.75, css(gd, .8)); gr.addColorStop(1, css(gd, .55))
    g.fillStyle = gr; g.fillRect(0, 0, W, H)
    const n = Math.round(10 + sky.clouds * 40), cl = sky.night ? 'rgba(120,130,150,.18)' : 'rgba(255,255,255,.3)'
    for (let i = 0; i < n; i++) { g.fillStyle = cl; g.beginPath(); g.ellipse(rng() * W, H * (.16 + rng() * .28), 10 + rng() * 26, 2 + rng() * 5, 0, 0, TAU); g.fill() }
    if (sky.sunDir) {
      const d = sky.sunDir, u = Math.atan2(d.z, d.x) / TAU + .5, v = Math.asin(Math.max(-1, Math.min(1, d.y))) / PI + .5
      const x = u * W, y = (1 - v) * H, sc = c(sky.sun), k = sky.night ? .35 : 1
      for (const [r, a] of [[W * .16, .35 * k], [W * .05, .75 * k], [W * .014, 1 * k]]) {
        const rg = g.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, css(sc, 1.3).replace('rgb', 'rgba').replace(')', ',' + a + ')')); rg.addColorStop(1, 'rgba(0,0,0,0)')
        g.fillStyle = rg; for (const ox of [-W, 0, W]) g.fillRect(x + ox - r, y - r, 2 * r, 2 * r)
      }
    }
  }
  function environment() {
    if (pmremEnv) return pmremEnv
    if (!envMap) { envMap = canvasTexture(256, 128, paintSky); envMap.wrapT = T.ClampToEdgeWrapping; envMap.anisotropy = 1 }
    envMap.mapping = T.EquirectangularReflectionMapping
    envMap.userData.shared = true
    if (rendererRef) {
      pmremGen = new T.PMREMGenerator(rendererRef)
      pmremRT = pmremGen.fromEquirectangular(envMap); pmremEnv = pmremRT.texture; pmremEnv.userData.shared = true
      return pmremEnv
    }
    return envMap
  }
  function setSky(o) {
    Object.assign(sky, o); environment()
    if (!envMap) return
    const cv = envMap.image; paintSky(cv.getContext('2d'), cv.width, cv.height); envMap.needsUpdate = true
    if (pmremGen && pmremRT) pmremGen.fromEquirectangular(envMap, pmremRT)
  }

  // Engraved panel lines, access panels and rivet rows: one shared height map, turned into a
  // normal map (and multiplied into every skin for the subtle dark lines).
  let panelCanvas = null, panelNormal = null
  function panels() {
    if (panelCanvas) return panelCanvas
    seed = 2024
    const W = 1024
    panelCanvas = document.createElement('canvas'); panelCanvas.width = panelCanvas.height = W
    const g = panelCanvas.getContext('2d')
    g.fillStyle = '#fff'; g.fillRect(0, 0, W, W)
    g.strokeStyle = '#6a6a6a'; g.lineWidth = 2
    const xs = [0]; while (xs.at(-1) < W) xs.push(xs.at(-1) + 70 + floor(rng() * 5) * 22)
    for (let i = 0; i < xs.length - 1; i++) {
      g.beginPath(); g.moveTo(xs[i], 0); g.lineTo(xs[i], W); g.stroke()
      let y = 0
      while (y < W) { const h = 60 + floor(rng() * 6) * 24; g.beginPath(); g.moveTo(xs[i], y); g.lineTo(xs[i + 1], y); g.stroke(); y += h }
    }
    // Access panels with rounded corners and fastener rows.
    for (let i = 0; i < 60; i++) {
      const x = rng() * W, y = rng() * W, w = 24 + rng() * 60, h = 18 + rng() * 40
      g.strokeStyle = '#777'; g.lineWidth = 1.6; g.beginPath(); g.roundRect(x, y, w, h, 4); g.stroke()
      g.fillStyle = '#8a8a8a'; for (let k = 4; k < w; k += 9) { g.fillRect(x + k, y + 3, 1.5, 1.5); g.fillRect(x + k, y + h - 4, 1.5, 1.5) }
    }
    g.fillStyle = '#9a9a9a'
    for (const x of xs) for (let y = 4; y < W; y += 11) g.fillRect(x + 4, y, 1.6, 1.6)
    return panelCanvas
  }
  function panelNormalMap() {
    if (panelNormal) return panelNormal
    const c = panels(), W = c.width, src = c.getContext('2d').getImageData(0, 0, W, W).data
    const out = document.createElement('canvas'); out.width = out.height = W
    const og = out.getContext('2d'), img = og.createImageData(W, W), d = img.data
    const H = (x, y) => src[(((y + W) % W) * W + ((x + W) % W)) * 4] / 255
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const dx = (H(x + 1, y) - H(x - 1, y)) * 2.2, dy = (H(x, y + 1) - H(x, y - 1)) * 2.2
      const l = Math.hypot(dx, dy, 1), i = (y * W + x) * 4
      d[i] = (-dx / l * .5 + .5) * 255; d[i + 1] = (dy / l * .5 + .5) * 255; d[i + 2] = (1 / l * .5 + .5) * 255; d[i + 3] = 255
    }
    og.putImageData(img, 0, 0)
    panelNormal = new T.CanvasTexture(out); panelNormal.wrapS = panelNormal.wrapT = T.RepeatWrapping; panelNormal.anisotropy = 8
    panelNormal.userData.shared = true
    return panelNormal
  }

  function tailNumber(text, color) {
    return canvasTexture(256, 128, g => {
      g.clearRect(0, 0, 256, 128); g.fillStyle = color; g.font = 'bold 72px Arial'; g.textAlign = 'center'; g.fillText(text, 128, 92)
    })
  }

  // ---- Real 3D models (glTF, CC-BY from Sketchfab) ------------------------------------------
  // Loaded on demand from models/<id>.js (base64 glb), oriented and scaled to the spec, cached.
  const glbCache = {}, glbPending = {}
  const ready = id => !hasModel(id) || !!glbCache[id]
  const hasModel = id => typeof MODEL_MANIFEST !== 'undefined' && !!MODEL_MANIFEST[id]
  function ensure(id) {
    if (!hasModel(id) || glbCache[id]) return Promise.resolve(!!glbCache[id])
    if (glbPending[id]) return glbPending[id]
    return (glbPending[id] = new Promise(resolve => {
      const done = () => {
        const b64 = window.MODEL_DATA && MODEL_DATA[id]
        if (!b64) return resolve(false)
        delete MODEL_DATA[id]
        // Decode off the main thread's hot path (the browser decodes data: URLs asynchronously).
        fetch('data:application/octet-stream;base64,' + b64).then(r => r.arrayBuffer()).catch(() => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer }).then(buf => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parse(buf, '', gltf => prepareGLB(gltf.scene, AIRCRAFT_BY_ID[id]).then(h => { glbCache[id] = h }, e => console.warn('model', id, e)).then(() => resolve(!!glbCache[id])), e => { console.warn('model', id, e); resolve(false) }))
      }
      if (window.MODEL_DATA && MODEL_DATA[id]) return done()
      const s = document.createElement('script'); s.src = (window.MODEL_BASE || 'models/') + id + '.js'; s.onload = done; s.onerror = () => resolve(false)
      document.head.appendChild(s)
    }))
  }
  // Types whose nose leg carries two wheels.
  const TWIN_NOSE = /^(rafale|su57|su35|su30mki|fa18e|f14|f4e|mig29|j20|j35|f35)$/
  const GEAR_RE = /gear|wheel|tire|tyre|strut|oleo|landing|chassis|shassi/i
  const GLASS_RE = /canopy|glass|windshield|windscreen|cockpit_?gl|fonar/i
  // Modelled exhaust flames/plumes: the game draws its own, matched to throttle.
  const PLUME_RE = /plume|flame|afterburn|burner|exhaust_?fire/i
  const STORE_RE = /missile|aim[-_ ]?\d|r-?7[37]|r-?27|meteor|mica|pylon|bomb|tank|weapon|rocket|gbu|jdam|pl-?\d|sidewinder|amraam|launcher/i
  // Source models posed at an arbitrary angle get levelled by principal axes before the usual fitting.
  const GLB_ALIGN = { f15e: 1, mig29: 1 }
  // Hide small parts lying far from the airframe (loose missiles, display props).
  // Hide small loose pieces that float well outside the airframe (display stands, labels, spare
  // weapons). Judged against the airframe's robust extent (2nd–98th percentile of its vertices), so
  // real tail fins, belly panels and nozzles far from the detailed cockpit are kept.
  // Broken pieces in source models, hidden by name (found by inspection).
  //  j20: a 49-vertex one-sided panel slicing through the right fin (dark wedge, flicker).
  const BAD_PARTS = { j20: ['Material3_46'] }
  function dropStrays(scene) {
    scene.updateMatrixWorld(true)
    const parts = [], xs = [], ys = [], zs = [], v = new V3(); let total = 0
    scene.traverse(o => {
      if (!o.isMesh) return
      const p = o.geometry.attributes.position, n = p.count, st = max(1, floor(n / 3000))
      for (let i = 0; i < n; i += st) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); xs.push(v.x); ys.push(v.y); zs.push(v.z) }
      parts.push({ o, c: new T.Box3().setFromObject(o).getCenter(new V3()), n }); total += n
    })
    if (parts.length < 2) return
    const q = (a, f) => a[min(a.length - 1, floor(a.length * f))]
    const lim = a0 => { const a = Float32Array.from(a0).sort(); const lo = q(a, .02), hi = q(a, .98), m = (hi - lo) * .25; return [lo - m, hi + m] }
    const X = lim(xs), Y = lim(ys), Z = lim(zs)
    for (const p of parts) if (p.n < total * .03 && (p.c.x < X[0] || p.c.x > X[1] || p.c.y < Y[0] || p.c.y > Y[1] || p.c.z < Z[0] || p.c.z > Z[1])) p.o.visible = false
  }
  function alignPCA(scene) {
    scene.updateMatrixWorld(true)
    const pts = [], v = new V3(), m = new V3()
    scene.traverse(o => { if (!o.isMesh || !o.visible) return; const p = o.geometry.attributes.position, st = max(1, floor(p.count / 4000)); for (let i = 0; i < p.count; i += st) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); pts.push(v.clone()); m.add(v) } })
    if (pts.length < 10) return
    m.divideScalar(pts.length)
    const C = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]
    for (const p of pts) { const d = [p.x - m.x, p.y - m.y, p.z - m.z]; for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i][j] += d[i] * d[j] }
    // Jacobi eigen-decomposition of the symmetric covariance.
    const A = C.map(r => r.slice()), E = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
    for (let it = 0; it < 30; it++) for (let p = 0; p < 2; p++) for (let q = p + 1; q < 3; q++) {
      if (abs(A[p][q]) < 1e-12) continue
      const th = .5 * Math.atan2(2 * A[p][q], A[q][q] - A[p][p]), c = cos(th), s = sin(th)
      for (let k = 0; k < 3; k++) { const a = A[k][p], b = A[k][q]; A[k][p] = c * a - s * b; A[k][q] = s * a + c * b }
      for (let k = 0; k < 3; k++) { const a = A[p][k], b = A[q][k]; A[p][k] = c * a - s * b; A[q][k] = s * a + c * b }
      for (let k = 0; k < 3; k++) { const a = E[k][p], b = E[k][q]; E[k][p] = c * a - s * b; E[k][q] = s * a + c * b }
    }
    const ax = [0, 1, 2].map(i => ({ val: A[i][i], vec: new V3(E[0][i], E[1][i], E[2][i]) })).sort((a, b) => b.val - a.val)
    const zA = ax[0].vec.normalize(), yA = ax[2].vec.normalize()
    // Up = side of the vertical axis holding the canopy, else the side the fins stick out to.
    let up = 0, gl = 0
    scene.traverse(o => { if (o.isMesh && o.visible && GLASS_RE.test(o.name + ' ' + (o.material && o.material.name))) { up += new T.Box3().setFromObject(o).getCenter(new V3()).sub(m).dot(yA); gl++ } })
    if (!gl) { let s3 = 0; for (const p of pts) { const d = v.copy(p).sub(m).dot(yA); s3 += d * d * d } up = s3 }
    if (up < 0) yA.negate()
    const xA = new V3().crossVectors(yA, zA).normalize()
    const R = new T.Matrix4().makeBasis(xA, yA, zA).transpose()   // world -> aligned
    scene.applyMatrix4(R)
  }
  // Stages yield to the browser between them, so decoding a model never freezes the menu for long.
  const breathe = () => new Promise(r => setTimeout(r, 0))
  async function prepareGLB(scene, spec) {
    scene.traverse(o => { if (STORE_RE.test(o.name || '')) o.visible = false })
    if (BAD_PARTS[spec.id]) scene.traverse(o => { if (BAD_PARTS[spec.id].includes(o.name)) o.visible = false })
    dropStrays(scene)
    await breathe()
    if (GLB_ALIGN[spec.id]) alignPCA(scene)
    scene.updateMatrixWorld(true)
    // Gather all vertices in model space.
    const pts = [], v = new V3()
    scene.traverse(o => {
      if (!o.isMesh) return
      for (let q = o; q; q = q.parent) if (!q.visible) return
      const p = o.geometry.attributes.position, step = max(1, floor(p.count / 6000))
      for (let i = 0; i < p.count; i += step) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); pts.push(v.x, v.y, v.z) }
    })
    const box = new T.Box3(); for (let i = 0; i < pts.length; i += 3) box.expandByPoint(v.set(pts[i], pts[i + 1], pts[i + 2]))
    const size = box.getSize(new V3()), ctr = box.getCenter(new V3())
    // Length axis -> z. Tail is where the tallest points (fins) are -> +z.
    const lenAxis = size.x > size.z ? 'x' : 'z', L = size[lenAxis]
    let tailSum = 0, n = 0
    for (let i = 0; i < pts.length; i += 3) if (pts[i + 1] > box.max.y - size.y * .2) { tailSum += (lenAxis === 'x' ? pts[i] : pts[i + 2]) - ctr[lenAxis]; n++ }
    const tailSign = n ? sign(tailSum) || 1 : 1
    let yaw = lenAxis === 'z' ? (tailSign > 0 ? 0 : PI) : (tailSign > 0 ? -PI / 2 : PI / 2)
    const k = spec.length / L
    const q = new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), yaw)
    // Transform points to find the fuselage axis height at mid-length.
    let lo = 1e9, hi = -1e9, minZ = 1e9
    const tp = []
    for (let i = 0; i < pts.length; i += 3) { v.set(pts[i] - ctr.x, pts[i + 1] - ctr.y, pts[i + 2] - ctr.z).applyQuaternion(q).multiplyScalar(k); tp.push(v.x, v.y, v.z); minZ = min(minZ, v.z) }
    const midZ = minZ + spec.length * .42
    for (let i = 0; i < tp.length; i += 3) if (abs(tp[i + 2] - midZ) < spec.length * .04 && abs(tp[i]) < spec.length * .04) { lo = min(lo, tp[i + 1]); hi = max(hi, tp[i + 1]) }
    const yAxis = lo < hi ? (lo + hi) / 2 : 0
    const holder = new T.Group(), inner = new T.Group()
    inner.add(scene); inner.position.set(-ctr.x, -ctr.y, -ctr.z)
    const orient = new T.Group(); orient.quaternion.copy(q); orient.scale.setScalar(k); orient.add(inner)
    holder.add(orient)
    holder.position.set(0, -yAxis, -minZ - spec.cgS)
    const env = environment(), gear = [], glass = []
    scene.traverse(o => {
      const nm = (o.name || '') + ' ' + ((o.material && o.material.name) || '')
      if (STORE_RE.test(o.name || '') || o.isMesh && PLUME_RE.test([].concat(o.material).map(m => m.name).join(' '))) o.visible = false
      else if (GEAR_RE.test(nm)) gear.push(o)
      else if (o.isMesh && GLASS_RE.test(nm)) glass.push(o)
      if (o.isMesh) {
        o.castShadow = o.receiveShadow = true
        o.geometry.userData.shared = true
        for (const m of [].concat(o.material)) { m.userData.shared = true
          // Anisotropic filtering: tiled skin textures on fins/wings seen edge-on otherwise shimmer.
          for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap']) if (m[k]) m[k].anisotropy = rendererRef ? min(8, rendererRef.capabilities.getMaxAnisotropy()) : 4
          if (m.isMeshStandardMaterial) { m.envMap = env; m.envMapIntensity = .9; tameAlbedo(m) } }
      }
    })
    await breathe()
    holder.userData = { gearNames: gear.map(o => o.name), glassNames: glass.map(o => o.name), pts: surfaceSamples(scene, ctr, q, k, -yAxis, -minZ - spec.cgS) }
    await breathe()
    if (!gear.length) holder.userData.gearNames = await splitGear(holder, spec, holder.userData.pts)
    await breathe()
    // Own landing gear: its wheels define the ride height, so physics matches what is drawn.
    if (holder.userData.gearNames.length) {
      holder.updateMatrixWorld(true); let yb = 1e9
      holder.traverse(o => { if (o.isMesh && holder.userData.gearNames.some(n => { for (let q = o; q; q = q.parent) if (q.name === n) return true; return false })) yb = min(yb, new T.Box3().setFromObject(o).min.y) })
      if (yb < -.5 && yb > -4) { if (spec.gear.h0 === undefined) spec.gear.h0 = spec.gear.h; spec.gear.h = +(-yb).toFixed(3) }
    }
    holder.userData.nozzles = NOZ_FIX[spec.id] ? NOZ_FIX[spec.id].map(([x, y, z, r, cap]) => ({ x, y, z, r, cap: !!cap })) : NOZ_SURF[spec.id] ? findNozzles(holder.userData.pts, spec) : findNozzlesV(tp, spec, -yAxis, -minZ - spec.cgS)
    return holder
  }
  // Imported models rarely name their landing gear, so find it by shape: wheels are the lowest
  // points; gear = small connected pieces (wheels, struts, doors) hanging below the airframe near
  // them. Those triangles move into per-leg pivots that fold up (nose forward, mains inward).
  async function splitGear(holder, spec, P) {
    holder.updateMatrixWorld(true)
    const ys = []; for (let i = 1; i < P.length; i += 3) ys.push(P[i]); ys.sort((a, b) => a - b)
    const yMin = ys[floor(ys.length * .0005)], low = yMin + .45 * (0 - yMin)
    // Models posed in flight configuration have no gear: their lowest points are stores/fins.
    if (!(yMin < -.72 * spec.gear.h)) return []
    // Wheel contact clusters.
    const wheels = []
    for (let i = 0; i < P.length; i += 3) {
      if (P[i + 1] > yMin + .22) continue
      const x = P[i], z = P[i + 2]
      let w = wheels.find(w => Math.hypot(w.x - x, w.z - z) < 1.3)
      if (!w) wheels.push(w = { x, z, n: 0, sx: 0, sz: 0 })
      w.sx += x; w.sz += z; w.n++; w.x = w.sx / w.n; w.z = w.sz / w.n
    }
    const legs = wheels.filter(w => w.n > 3).sort((a, b) => b.n - a.n).slice(0, 4).map(w => ({ x: w.x, z: w.z, top: -1e9, tris: [] }))
    if (!legs.length) return []
    const v = new V3(), meshes = [], pending = []
    holder.traverse(o => { if (o.isMesh && !o.isSkinnedMesh && o.visible) meshes.push(o) })
    let allTri = 0; for (const o of meshes) allTri += (o.geometry.index ? o.geometry.index.count : o.geometry.attributes.position.count) / 3
    let tY = performance.now()
    for (const o of meshes) {
      if (performance.now() - tY > 40) { await breathe(); tY = performance.now() }
      const g = o.geometry, pos = g.attributes.position, idx = g.index ? g.index.array : null
      const nTri = (idx ? idx.length : pos.count) / 3, vi = (t, k) => idx ? idx[t * 3 + k] : t * 3 + k
      const W = new Float32Array(pos.count * 3)
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); W[i * 3] = v.x; W[i * 3 + 1] = v.y; W[i * 3 + 2] = v.z }
      // Connected components (union-find over shared indices and coincident positions).
      const par = new Int32Array(pos.count).map((_, i) => i), find = a => { while (par[a] !== a) a = par[a] = par[par[a]]; return a }
      const uni = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b }
      const seen = new Map()
      for (let i = 0; i < pos.count; i++) { const key = (Math.round(W[i * 3] * 500) + 16384) * 1073741824 + (Math.round(W[i * 3 + 1] * 500) + 16384) * 32768 + (Math.round(W[i * 3 + 2] * 500) + 16384); const j = seen.get(key); if (j === undefined) seen.set(key, i); else uni(i, j) }
      for (let t = 0; t < nTri; t++) { uni(vi(t, 0), vi(t, 1)); uni(vi(t, 0), vi(t, 2)) }
      const comp = new Map()
      for (let t = 0; t < nTri; t++) {
        const c = find(vi(t, 0)); let b = comp.get(c)
        if (!b) comp.set(c, b = { tris: [], x0: 1e9, x1: -1e9, y0: 1e9, y1: -1e9, z0: 1e9, z1: -1e9 })
        b.tris.push(t)
        for (let k = 0; k < 3; k++) { const i = vi(t, k) * 3; b.x0 = min(b.x0, W[i]); b.x1 = max(b.x1, W[i]); b.y0 = min(b.y0, W[i + 1]); b.y1 = max(b.y1, W[i + 1]); b.z0 = min(b.z0, W[i + 2]); b.z1 = max(b.z1, W[i + 2]) }
      }
      const taken = new Uint8Array(nTri)
      for (const b of comp.values()) {
        const size = max(b.x1 - b.x0, b.y1 - b.y0, b.z1 - b.z0)
        if (b.y0 > low || size > max(2.6, spec.length * .18) || b.tris.length > allTri * .12) continue
        const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2
        let best = null, bd = 1.7
        for (const L of legs) { const d = Math.hypot(L.x - cx, L.z - cz); if (d < bd) { bd = d; best = L } }
        if (!best) continue
        best.top = max(best.top, b.y1)
        for (const t of b.tris) { taken[t] = 1; best.tris.push({ W, t, vi, o }) }
      }
      if (!taken.some(x => x)) continue
      const keep = []; for (let t = 0; t < nTri; t++) if (!taken[t]) for (let k = 0; k < 3; k++) keep.push(vi(t, k))
      pending.push(() => g.setIndex(keep))
    }
    // Need a whole tricycle (nose + both mains) or leave the model untouched.
    const found = legs.filter(L => L.tris.length)
    if (found.length < 3 || !found.some(L => abs(L.x) < .45) || !found.some(L => L.x > .45) || !found.some(L => L.x < -.45)) return []
    pending.forEach(f => f())
    const names = []
    legs.forEach((L, li) => {
      if (!L.tris.length) return
      const byMesh = new Map()
      for (const e of L.tris) { if (!byMesh.has(e.o)) byMesh.set(e.o, []); byMesh.get(e.o).push(e) }
      const pivot = new T.Group(); pivot.name = '__gear' + li
      pivot.position.set(L.x, min(L.top, -.2), L.z)
      pivot.userData.retract = abs(L.x) < .45 ? 'nose' : (L.x > 0 ? 'R' : 'L')
      // Many models carry short (compressed or simplified) legs: lengthen the strut so the wheels
      // reach the aircraft's real ride height. Top of the leg stays put, wheels move straight down.
      let wb = 1e9; for (const { W, t, vi } of L.tris) for (let k = 0; k < 3; k++) wb = min(wb, W[vi(t, k) * 3 + 1])
      const gap = clamp(spec.gear.h - (-wb), 0, 1.1), top = pivot.position.y, wTop = wb + min(.85, (top - wb) * .5)
      const stretch = y => gap > .12 ? y - gap * clamp((top - y) / max(.05, top - wTop), 0, 1) : y
      for (const [o, list] of byMesh) {
        const src = o.geometry.attributes, nm = new T.Matrix3().getNormalMatrix(o.matrixWorld)
        const pos = [], nor = [], uv = [], n = new V3()
        for (const { W, t, vi } of list) for (let k = 0; k < 3; k++) {
          const i = vi(t, k)
          pos.push(W[i * 3] - pivot.position.x, stretch(W[i * 3 + 1]) - pivot.position.y, W[i * 3 + 2] - pivot.position.z)
          if (src.normal) { n.fromBufferAttribute(src.normal, i).applyMatrix3(nm).normalize(); nor.push(n.x, n.y, n.z) }
          if (src.uv) uv.push(src.uv.getX(i), src.uv.getY(i))
        }
        const g = new T.BufferGeometry()
        g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
        if (nor.length) g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3)); else g.computeVertexNormals()
        if (uv.length) g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
        g.userData.shared = true
        const mesh = new T.Mesh(g, o.material); mesh.castShadow = mesh.receiveShadow = true
        pivot.add(mesh)
      }
      // Positions above are in the aircraft frame; the pivot lives inside the (offset) holder.
      pivot.position.sub(holder.position)
      holder.add(pivot); names.push(pivot.name)
    })
    return names
  }
  // Locate the real nozzle exits on an imported model: for each engine, the aftmost geometry inside a
  // tube around the spec's engine axis, re-centred on the ring found there. Flames attach to these.
  function findNozzlesV(tp, spec, dy, dz) {
    const out = []
    for (const n of spec.nozzles || []) for (const s of n.x ? [-1, 1] : [1]) {
      const nx = n.x * s, ny = n.y || 0, R = n.r * 1.1
      let zMax = -1e9
      for (let i = 0; i < tp.length; i += 3) { const x = tp[i], y = tp[i + 1] + dy; if ((x - nx) ** 2 + (y - ny) ** 2 < R * R) zMax = max(zMax, tp[i + 2] + dz) }
      if (zMax < -1e8) { out.push(null); continue }
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, c = 0, rr = 0
      for (let i = 0; i < tp.length; i += 3) { const x = tp[i], y = tp[i + 1] + dy, z = tp[i + 2] + dz; if (z > zMax - .35 && (x - nx) ** 2 + (y - ny) ** 2 < R * R && (!nx || x * nx > 0)) { x0 = min(x0, x); x1 = max(x1, x); y0 = min(y0, y); y1 = max(y1, y); c++ } }
      const cx = c > 4 ? (x0 + x1) / 2 : nx, cy = c > 4 ? (y0 + y1) / 2 : ny
      const ds = []
      for (let i = 0; i < tp.length; i += 3) { const x = tp[i], y = tp[i + 1] + dy, z = tp[i + 2] + dz; if (z > zMax - .2 && (!nx || x * nx > 0)) { const d = Math.hypot(x - cx, y - cy); if (d < R * 1.2) ds.push(d) } }
      ds.sort((a, b) => a - b); rr = ds.length ? ds[floor(ds.length * .8)] : n.r
      out.push({ x: cx, y: cy, z: zMax, r: clamp(rr * .92, n.r * .55, n.r * 1.1) })
    }
    return out
  }
  // Surface-sample variant (robust median centre); better where a ventral fin sits under the nozzle.
  const NOZ_SURF = { j10c: 1 }
  // Nozzle exits measured from rear depth renders (dev/nozmeasure2.cjs): x, y, exit z, opening radius.
  // Fifth value: the exit is closed by a solid disc in the model (hot glow drawn on its face).
  // These models have tailplanes/booms behind the nozzles, capped or offset nozzles that fool the
  // vertex search above.
  const NOZ_FIX = {
    mig29: [[-.765, -.235, 6.277, .476], [.943, -.233, 6.204, .476]],
    f4e: [[-.718, -.075, 4.531, .418], [.718, -.075, 4.531, .418]],
    mig21: [[0, -.267, 4.988, .384]],
    j10c: [[0, -.056, 7.071, .48]],
    typhoon: [[-.54, -.393, 5.887, .317], [.541, -.393, 5.887, .317]],
    f15e: [[-.616, -.557, 7.286, .518, 1], [.79, -.54, 7.227, .518, 1]],
    su30mki: [[-1.279, -1.009, 8.647, .538], [1.279, -1.009, 8.647, .538]],
    su35: [[-1.217, -.897, 7.98, .432], [1.206, -.897, 7.98, .432]],
    j35: [[-.787, -.192, 6.639, .509], [.787, -.192, 6.639, .509]]
  }
  function findNozzles(P, spec) {
    const out = [], pct = (arr, q) => { arr.sort((x, y) => x - y); return arr[min(arr.length - 1, floor(arr.length * q))] }
    for (const n of spec.nozzles || []) for (const sd of n.x ? [-1, 1] : [1]) {
      const nx = n.x * sd, ny = n.y || 0, R = n.r * 1.6
      const side = i => !nx || P[i] * nx > 0
      const zs = []
      for (let i = 0; i < P.length; i += 3) if (side(i) && (P[i] - nx) ** 2 + (P[i + 1] - ny) ** 2 < R * R) zs.push(P[i + 2])
      if (zs.length < 20) { out.push(null); continue }
      const zMax = pct(zs, .995)
      // Exit plane slab; robust (median) centre so fins/strakes near the nozzle don't drag it.
      let cx = nx, cy = ny, rr = n.r
      for (let it = 0; it < 3; it++) {
        const xs = [], ys = []
        for (let i = 0; i < P.length; i += 3) { if (!side(i) || P[i + 2] < zMax - .35) continue; if ((P[i] - cx) ** 2 + (P[i + 1] - cy) ** 2 < R * R) { xs.push(P[i]); ys.push(P[i + 1]) } }
        if (xs.length < 12) break
        cx = pct(xs, .5); cy = pct(ys, .5)
        const ds = []; for (let j = 0; j < xs.length; j++) ds.push(Math.hypot(xs[j] - cx, ys[j] - cy))
        rr = pct(ds, .85)
      }
      out.push({ x: cx, y: cy, z: zMax, r: clamp(rr, n.r * .6, n.r * 1.35) })
    }
    return out
  }
  // Points spread over the model's visible surfaces (not just its vertices: low-poly wings have
  // vertices only at root and tip), in final model coordinates. Used to measure the wing.
  function surfaceSamples(scene, ctr, q, k, dy, dz) {
    const out = [], a = new V3(), b = new V3(), c = new V3(), p = new V3(), e1 = new V3(), e2 = new V3()
    const put = v => { p.copy(v).sub(ctr).applyQuaternion(q).multiplyScalar(k); out.push(p.x, p.y + dy, p.z + dz) }
    scene.traverse(o => {
      if (!o.isMesh) return
      for (let x = o; x; x = x.parent) if (!x.visible) return
      const pos = o.geometry.attributes.position, ix = o.geometry.index, n = ix ? ix.count : pos.count
      const tri = Math.floor(n / 3), step = max(1, Math.floor(tri / 40000))
      for (let t = 0; t < tri; t += step) {
        const i0 = ix ? ix.getX(t * 3) : t * 3, i1 = ix ? ix.getX(t * 3 + 1) : t * 3 + 1, i2 = ix ? ix.getX(t * 3 + 2) : t * 3 + 2
        a.fromBufferAttribute(pos, i0).applyMatrix4(o.matrixWorld); b.fromBufferAttribute(pos, i1).applyMatrix4(o.matrixWorld); c.fromBufferAttribute(pos, i2).applyMatrix4(o.matrixWorld)
        const area = e1.subVectors(b, a).cross(e2.subVectors(c, a)).length() * .5 * k * k
        const m = min(60, 1 + Math.floor(area / .03 * step))
        e1.subVectors(b, a); e2.subVectors(c, a)
        for (let j = 0; j < m; j++) { let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v } put(b.copy(a).addScaledVector(e1, u).addScaledVector(e2, v)) }
        if (out.length > 6e5) return
      }
    })
    return new Float32Array(out)
  }
  // Measure the imported model's wing: tip span/height, and per spanwise station the chord
  // (leading/trailing edge) with the upper and lower surface height. Mirrored (|x|) for density.
  function wingGauge(P) {
    let tipX = 0
    for (let i = 0; i < P.length; i += 3) tipX = max(tipX, abs(P[i]))
    let ty = 0, tn = 0, tz = 0
    for (let i = 0; i < P.length; i += 3) if (abs(P[i]) > tipX - .4) { ty += P[i + 1]; tz += P[i + 2]; tn++ }
    const tipY = tn ? ty / tn : 0, tipZ = tn ? tz / tn : 0
    // Results are memoised: every build of this type asks the same questions.
    const memo = new Map(), memo2 = new Map()
    const chordAt = x => { const key = x.toFixed(3); if (!memo.has(key)) memo.set(key, chordAt0(x)); return memo.get(key) }
    const chordAt0 = x => {
      const zs = []
      for (let i = 0; i < P.length; i += 3) { const y = P[i + 1]; if (abs(abs(P[i]) - x) < .18 && y > tipY - 1.6 && y < tipY + .9) zs.push(P[i + 2], y) }
      if (zs.length < 12) return null
      const idx = []; for (let i = 0; i < zs.length; i += 2) idx.push(i)
      idx.sort((a, b) => zs[a] - zs[b])
      let best = null, cur = { a: 0 }
      for (let k = 1; k <= idx.length; k++) {
        if (k === idx.length || zs[idx[k]] - zs[idx[k - 1]] > .5) {
          const le = zs[idx[cur.a]], te = zs[idx[k - 1]]
          if (!best || te - le > best.te - best.le) best = { a: cur.a, b: k - 1, le, te }
          cur = { a: k }
        }
      }
      let yb = 1e9, yt = -1e9
      for (let k = best.a; k <= best.b; k++) { const y = zs[idx[k] + 1]; yb = min(yb, y); yt = max(yt, y) }
      return { le: best.le, te: best.te, c: best.te - best.le, yBot: yb, yTop: yt }
    }
    // Lowest point of the airframe under a given spot (for fuselage pylons and weapon bays).
    const bottomAt = (x, z, w = .35) => { const key = x.toFixed(3) + z.toFixed(3) + w; if (!memo2.has(key)) memo2.set(key, bottomAt0(x, z, w)); return memo2.get(key) }
    const bottomAt0 = (x, z, w) => { let y = 1e9; for (let i = 0; i < P.length; i += 3) if (abs(P[i] - x) < w && abs(P[i + 2] - z) < .8) y = min(y, P[i + 1]); return y < 1e8 ? y : -1 }
    let finTop = { x: 0, y: -1e9, z: 0 }
    for (let i = 0; i < P.length; i += 3) if (P[i + 1] > finTop.y) finTop = { x: P[i], y: P[i + 1], z: P[i + 2] }
    return { tipX, tipY, tipZ, chordAt, bottomAt, finTop }
  }
  const pylonMat = new T.MeshStandardMaterial({ color: '#8d9298', metalness: .3, roughness: .6 })
  // Re-hang the game's stores on the measured wing so every missile sits on a pylon or rail.
  function fitStores(group, spec, parts, W) {
    const k = W.tipX / spec.semi, used = { '-1': [], '1': [] }
    const floorY = -spec.gear.h + .55   // stores keep ground clearance with the gear down
    for (const m of parts.stores) {
      const s = m.userData.side, kind = m.userData.kind
      const tip = abs(m.position.x) > spec.semi - .05
      if (m.userData.body) {
        const x = m.position.x, z = m.position.z, y = W.bottomAt(x, z)
        m.position.y = max(y - .24, floorY)
        continue
      }
      let x = tip ? W.tipX : clamp(abs(m.position.x) * k, .9, W.tipX - .5)
      if (!tip) { while (used[s].some(u => abs(u - x) < .85) && x > 1.2) x -= .3; used[s].push(x) }
      let ch = W.chordAt(tip ? W.tipX - .25 : x)
      for (let tries = 0; !ch && tries < 6; tries++) { x -= .3; ch = W.chordAt(x) }
      if (!ch) { m.visible = false; m.userData.lost = true; continue }
      const z = ch.le + ch.c * (tip ? .4 : .5)
      if (tip) m.position.set(s * (W.tipX + .1), W.tipY, z)
      else {
        const y = max(ch.yBot - .36, floorY)
        m.position.set(s * x, y, z)
        const top = ch.yBot + .01, bot = y + .12
        if (top - bot > .05) {
          const py = new T.Mesh(new T.BoxGeometry(.08, top - bot, min(1.6, ch.c * .5)), pylonMat)
          py.position.set(s * x, (top + bot) / 2, z); py.castShadow = true; group.add(py)
        }
      }
    }
    parts.bay = new V3(0, W.bottomAt(0, 0, .6) - .35, 0)
  }
  // Condensation over the wing (high G / high AoA in humid air): a soft sheet hugging the
  // measured upper surface from the leading edge back over the first two thirds of the chord.
  function vaporSheet(W) {
    const pos = [], uv = [], idx = [], N = 9
    for (const s of [-1, 1]) {
      const base = pos.length / 3
      for (let i = 0; i <= N; i++) {
        const x = W.tipX * (.2 + .76 * i / N), ch = W.chordAt(x) || W.chordAt(x - .3)
        const le = ch ? ch.le : 0, c = ch ? ch.c : 1, y = ch ? ch.yTop + .06 : W.tipY
        pos.push(s * x, y, le + c * .05, s * x, y + .12, le + c * .7); uv.push(i / N, 0, i / N, 1)
      }
      for (let i = 0; i < N; i++) { const a = base + i * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2)); g.setIndex(idx)
    const mat = new T.ShaderMaterial({
      uniforms: { k: { value: 0 }, t: { value: 0 } }, transparent: true, depthWrite: false, side: T.DoubleSide,
      vertexShader: 'varying vec2 vUv; varying vec3 vP; void main(){ vUv = uv; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float k; uniform float t; varying vec2 vUv; varying vec3 vP;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
        void main(){
          float span = smoothstep(0.0, 0.15, vUv.x) * smoothstep(1.0, 0.75, vUv.x);
          float chord = smoothstep(0.0, 0.12, vUv.y) * pow(1.0 - vUv.y, 1.4);
          float w = n(vec2(vP.x * 2.2, vP.z * 1.3 - t * 18.0)) * .65 + n(vec2(vP.x * 6.0, vP.z * 4.0 - t * 30.0)) * .35;
          float a = k * span * chord * smoothstep(.25, .75, w + k * .35);
          if (a < .01) discard;
          gl_FragColor = vec4(vec3(.96, .97, 1.0), a * .75);
        }`
    })
    const m = new T.Mesh(g, mat); m.renderOrder = 7; m.frustumCulled = false; m.visible = false
    return m
  }
  // Navigation lights: red (left) and green (right) wingtips, white tail; anti-collision strobes.
  let navTex = null
  function navLights(W) {
    if (!navTex) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.12, 'rgba(255,255,255,.85)'); gr.addColorStop(.3, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); navTex = new T.CanvasTexture(c) }
    const mk = (col, x, y, z, strobe) => { const sp = new T.Sprite(new T.SpriteMaterial({ map: navTex, color: col, transparent: true, depthWrite: false, blending: T.AdditiveBlending, fog: false })); sp.position.set(x, y, z); sp.userData.strobe = strobe; sp.renderOrder = 9; sp.scale.setScalar(.28); sp.material.opacity = .6; sp.visible = !strobe; return sp }
    return [mk('#ff2a1a', -W.tipX - .05, W.tipY, W.tipZ, false), mk('#2aff5a', W.tipX + .05, W.tipY, W.tipZ, false), mk('#ffffff', W.finTop.x, W.finTop.y + .05, W.finTop.z, true),
      mk('#ffffff', -W.tipX - .05, W.tipY, W.tipZ + .3, true), mk('#ffffff', W.tipX + .05, W.tipY, W.tipZ + .3, true)]
  }
  // Near-white liveries clip under ACES + sun and lose their panel detail; pull them down a little.
  const lumCache = new WeakMap(); let lumCanvas = null
  function tameAlbedo(m) {
    let lum = (m.color.r + m.color.g + m.color.b) / 3
    const img = m.map && m.map.image
    if (img && img.width) {
      // Average brightness of the texture, measured once per image (many materials share one).
      let t = lumCache.get(img)
      if (t === undefined) {
        try {
          lumCanvas = lumCanvas || Object.assign(document.createElement('canvas'), { width: 8, height: 8 })
          const g = lumCanvas.getContext('2d', { willReadFrequently: true }); g.clearRect(0, 0, 8, 8); g.drawImage(img, 0, 0, 8, 8)
          const d = g.getImageData(0, 0, 8, 8).data; t = 0
          for (let i = 0; i < d.length; i += 4) t += (d[i] + d[i + 1] + d[i + 2]) / 765
          t = Math.pow(t / 64, 2.2)
        } catch (e) { t = -1 }
        lumCache.set(img, t)
      }
      if (t < 0) return
      lum *= t
    }
    if (lum > .5) m.color.multiplyScalar(clamp(.5 / lum, .78, 1))
  }
  function attachGLB(group, spec, parts) {
    const src = glbCache[spec.id]
    if (!src) return false
    const nz = src.userData.nozzles || []
    parts.nozzles = parts.nozzles.map((n, i) => nz[i] ? Object.assign({}, n, nz[i], { flat: n.flat }) : n)
    // Object3D.clone deep-copies userData through JSON; the holder carries the surface samples
    // (hundreds of thousands of numbers), so share that read-only data instead of copying it.
    const ud = src.userData; src.userData = {}
    const m = src.clone(true); src.userData = ud; m.userData = ud
    const gear = [], glass = []
    m.traverse(o => { if (src.userData.gearNames.includes(o.name) && o.name) gear.push(o); if (src.userData.glassNames.includes(o.name) && o.name) glass.push(o) })
    group.add(m)
    parts.glbGear = gear; parts.glbRoot = m
    if (src.userData.pts) {
      const W = src.userData.wing || (src.userData.wing = wingGauge(src.userData.pts))
      fitStores(group, spec, parts, W)
      parts.vapor = vaporSheet(W); group.add(parts.vapor)
      parts.nav = navLights(W); group.add(...parts.nav)
      parts.tip = { x: W.tipX, y: W.tipY, z: W.tipZ }
    }
    return { root: m, glass }
  }

  // Build a complete aircraft. Returns a Group with userData describing moving parts.
  function build(spec, opts = {}) {
    const z0 = spec.cgS
    const group = new T.Group(), b = new Builder(), dark = '#26292e', metal = '#73767b', radome = spec.paint[0]
    const env = environment()
    const painted = new T.MeshStandardMaterial({ map: skin(spec), normalMap: panelNormalMap(), normalScale: new T.Vector2(.45, .45), vertexColors: true, metalness: spec.stealth ? .12 : .22, roughness: spec.stealth ? .62 : .46, envMap: env, envMapIntensity: .85, side: T.DoubleSide })
    const parts = { stabs: [], canards: [], fins: [], finMeshes: [], wingMeshes: [], gear: [], wings: [], stores: [], nozzles: [] }

    fuselage(b, spec, z0, '#ffffff')
    for (const d of spec.ducts || []) duct(b, d, z0, '#ffffff', dark)
    for (const c of spec.cones || []) {
      const [x, y, s, r, len] = c, sides = x ? [-1, 1] : [1]
      for (const sd of sides) b.addGeometry(new T.ConeGeometry(r, len, 18), '#3b3f45', false, new T.Matrix4().makeRotationX(-PI / 2).setPosition(x * sd, y, s - z0 + len / 2 - .05))
    }
    addSurface(b, spec.lex, z0, '#ffffff')
    addSurface(b, spec.glove, z0, '#ffffff')
    ventral(b, spec.ventral, z0, '#ffffff')
    const finGroup = new T.Group(); group.add(finGroup)
    for (const f of spec.fins || []) fin(b, f, z0, '#ffffff', finGroup, painted)
    parts.finMeshes.push(...finGroup.children)
    parts.nozzles = (spec.nozzles || []).flatMap(n => nozzle(b, n, z0, metal, dark))
    if (spec.probe) {
      const [x, y, s0, s1] = spec.probe
      b.addGeometry(new T.CylinderGeometry(.045, .06, s1 - s0, 8), metal, false, new T.Matrix4().makeRotationX(PI / 2).setPosition(x, y, (s0 + s1) / 2 - z0))
    }
    // Pitot / nose boom on a few types.
    if (spec.id === 'mig21' || spec.id === 'f16c') {
      const nose = spec.body[0][0] - z0
      b.addGeometry(new T.CylinderGeometry(.025, .04, 1.1, 6), metal, false, new T.Matrix4().makeRotationX(PI / 2).setPosition(0, spec.id === 'mig21' ? -.35 : 0, nose - .5))
    }

    // Wings: fixed, or pivoting (F-14).
    if (spec.wing.pivot) {
      const [px, ps] = spec.wing.pivot
      for (const side of [-1, 1]) {
        const local = { sec: spec.wing.sec.map(([x, le, c, y]) => [x - px, le - ps, c, y]), t: spec.wing.t }
        const { pos, idx } = surface(local.sec, local.t, 0, false)
        if (side < 0) { for (let i = 0; i < pos.length; i += 3) pos[i] = -pos[i]; for (let i = 0; i < idx.length; i += 3) { const t = idx[i + 1]; idx[i + 1] = idx[i + 2]; idx[i + 2] = t } }
        const wb = new Builder(); wb.add(pos, idx, '#ffffff')
        const pivot = new T.Group(); pivot.position.set(px * side, 0, ps - z0)
        const mesh = new T.Mesh(wb.geometry(), painted); pivot.add(mesh); group.add(pivot)
        pivot.userData.side = side; parts.wings.push(pivot)
      }
    } else for (const s of [-1, 1]) { const m = movingSurface(spec.wing, z0, s, painted, '#ffffff'); group.add(m); parts.wingMeshes.push(m) }

    // Canopy glass and frame.
    const cp = spec.canopy, topAt = s => { // fuselage top height at station s
      const st = spec.body; for (let i = 0; i < st.length - 1; i++) if (s <= st[i + 1][0]) return lerp(st[i][2], st[i + 1][2], (s - st[i][0]) / (st[i + 1][0] - st[i][0])); return st.at(-1)[2]
    }
    // Profile: steep windscreen, bubble crown, long aft fairing blending into the spine.
    const peak = cp.seats === 2 ? .45 : .34
    const prof = t => t < peak ? pow(sin(t / peak * PI / 2), .62) : pow(cos((t - peak) / (1 - peak) * PI / 2), .8)
    const baseAt = s => topAt(s) - .06
    const NS = 22, CR = 24, cpos = [], cidx = [], frameAt = []
    for (let i = 0; i <= NS; i++) {
      const t = i / NS, sS = cp.s + t * cp.len, p = prof(t), wf = .35 + .65 * pow(p, .45)
      for (let k = 0; k <= CR; k++) {
        const a = k / CR * PI, c = cos(a), sn = sin(a)
        cpos.push(cp.w * wf * sign(c) * pow(abs(c), 2 / 2.4), baseAt(sS) + cp.h * p * pow(sn, 2 / 2.4), sS - z0)
      }
    }
    for (let i = 0; i < NS; i++) for (let k = 0; k < CR; k++) { const a = i * (CR + 1) + k, bb = a + 1, c = a + CR + 1, d = c + 1; cidx.push(a, c, bb, bb, c, d) }
    const cg = new T.BufferGeometry(); cg.setAttribute('position', new T.Float32BufferAttribute(cpos, 3)); cg.setIndex(cidx); cg.computeVertexNormals()
    const tint = ['f16c', 'f22', 'f35', 'j20', 'su57'].includes(spec.id) ? '#5a4a22' : '#1a2632'
    const glass = new T.Mesh(cg, new T.MeshStandardMaterial({ color: tint, metalness: .95, roughness: .06, envMap: env, envMapIntensity: 1.6, transparent: true, opacity: .62, side: T.DoubleSide, depthWrite: false }))
    glass.renderOrder = 3; group.add(glass)
    const cy = baseAt(cp.s + cp.len * .45)
    // Seats, pilots (helmet + visor) and canopy frames.
    const heads = []
    for (let k = 0; k < cp.seats; k++) {
      const t = cp.seats === 1 ? .42 : .3 + k * .36, hz = cp.s + cp.len * t, by = baseAt(hz), hh = cp.h * prof(t)
      heads.push({ z: hz - z0, y: by + hh * .58 })
      b.addGeometry(new T.SphereGeometry(.15, 14, 10), '#3b3f36', false, new T.Matrix4().makeTranslation(0, by + hh * .58, hz - z0))
      b.addGeometry(new T.SphereGeometry(.12, 12, 8, -PI * .45, PI * .9, PI * .32, PI * .28), '#1a1612', false, new T.Matrix4().makeTranslation(0, by + hh * .58 + .02, hz - z0 - .04))
      b.addGeometry(new T.BoxGeometry(.4, .7, .28), '#25282c', false, new T.Matrix4().makeTranslation(0, by + hh * .32, hz - z0 + .3))
      b.addGeometry(new T.BoxGeometry(.3, .32, .3), '#363b33', false, new T.Matrix4().makeTranslation(0, by + hh * .25, hz - z0 + .02))
    }
    const frames = cp.seats === 2 ? [.16, .55, .97] : spec.id === 'f16c' ? [.64] : [.15, .66]
    for (const t of frames) {
      const sS = cp.s + t * cp.len, p = prof(t), wf = .35 + .65 * pow(p, .45), fp = []
      for (let k = 0; k <= CR; k++) { const a = k / CR * PI, c = cos(a), sn = sin(a); fp.push(new V3(cp.w * wf * sign(c) * pow(abs(c), 2 / 2.4) * 1.03, baseAt(sS) + cp.h * p * pow(sn, 2 / 2.4) * 1.03, sS - z0)) }
      const tube = new T.TubeGeometry(new T.CatmullRomCurve3(fp), 24, .028, 5, false)
      b.addGeometry(tube, '#2c3036', false)
    }
    // Dorsal spine behind the canopy (blends into the fuselage).
    if (spec.spine) {
      const [s0, s1, w, h] = spec.spine
      const sp = []
      for (let i = 0; i <= 6; i++) { const t = i / 6, ss = lerp(s0, s1, t), e = sin(t * PI) ** .5; ring(0, topAt(ss) - .08, w * (.6 + .4 * e), max(.01, h * e + .08), .08, 2.4, 2, ss - z0, sp) }
      b.add(sp, loftIndices(7), '#ffffff')
    }

    // Movable tail surfaces.
    if (spec.htail) for (const s of [-1, 1]) { const m = movingSurface(spec.htail, z0, s, painted, '#ffffff'); m.userData.side = s; group.add(m); parts.stabs.push(m) }
    if (spec.canard) for (const s of [-1, 1]) { const m = movingSurface(spec.canard, z0, s, painted, '#ffffff'); m.userData.side = s; group.add(m); parts.canards.push(m) }

    // Tail numbers on the fins.
    if (!opts.simple && spec.fins && spec.fins[0]) {
      const f = spec.fins[0], tex = tailNumber(opts.number || String(10 + floor(rng() * 89)), spec.stealth ? '#5b6168' : '#2b3036')
      const h = f.sec.at(-1)[0] * .45, s = lerp(f.sec[0][1], f.sec.at(-1)[1], .45) + f.sec[0][2] * .45 - z0
      for (const sd of f.x ? [-1, 1] : [1]) for (const face of [-1, 1]) {
        if (f.x && face !== sd) continue
        const p = new T.Mesh(new T.PlaneGeometry(1.1, .55), new T.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }))
        const ox = f.x * sd + sin(f.cant * DEG * sd) * h + face * .07
        p.position.set(ox, f.y + cos(f.cant * DEG) * h, s); p.rotation.set(0, face * PI / 2, -sd * f.cant * DEG); group.add(p)
      }
    }

    // Landing gear (retractable).
    const gear = spec.gear, gh = gear.h
    const legMat = new T.MeshStandardMaterial({ color: '#c8ccd0', metalness: .5, roughness: .4 })
    const tyreMat = new T.MeshStandardMaterial({ color: '#141518', roughness: .9 })
    const chromeMat = new T.MeshStandardMaterial({ color: '#e8eaec', metalness: 1, roughness: .15, envMap: env })
    const doorMat = new T.MeshStandardMaterial({ color: spec.paint[0], metalness: .2, roughness: .55 })
    // With an imported airframe, the strut starts just inside its measured belly skin.
    const gsrc = !opts.procedural && glbCache[spec.id], GW = gsrc && gsrc.userData.pts && (gsrc.userData.wing || (gsrc.userData.wing = wingGauge(gsrc.userData.pts)))
    const twinNose = TWIN_NOSE.test(spec.id)
    const addLeg = (x, s, nose) => {
      const hinge = new T.Group(), z = s - z0
      let topY = nose ? -.45 : -.35
      if (GW) { const b = GW.bottomAt(x, z, .25); if (b > -gh + .8 && b < .6) topY = b + .12 }
      hinge.position.set(x, topY, z)
      const r = nose ? .32 : .42, len = gh + topY - r
      const leg = new T.Mesh(new T.CylinderGeometry(.08, .09, len * .62, 10), legMat); leg.position.y = -len * .31; hinge.add(leg)
      const piston = new T.Mesh(new T.CylinderGeometry(.05, .05, len * .45, 10), chromeMat); piston.position.y = -len * .78; hinge.add(piston)
      const link = new T.Mesh(new T.BoxGeometry(.03, len * .3, .09), legMat); link.position.set(0, -len * .7, .08); link.rotation.x = .25; hinge.add(link)
      // Main-gear door rides flush on the outboard side of the strut (as on most fighters).
      if (!nose) {
        const door = new T.Mesh(new T.BoxGeometry(.025, len * .55, .55), doorMat)
        door.position.set(sign(x) * .13, -len * .32, -.02); hinge.add(door)
      }
      const offs = nose ? (twinNose ? [-.11, .11] : [0]) : [0], tw = nose ? (twinNose ? .14 : .2) : .26
      if (offs.length > 1) { const axle = new T.Mesh(new T.CylinderGeometry(.035, .035, .36, 8), legMat); axle.rotation.z = PI / 2; axle.position.y = -len; hinge.add(axle) }
      else { const fork = new T.Mesh(new T.BoxGeometry(.04, r * 1.1, .1), legMat); fork.position.set(tw / 2 + .03, -len + r * .45, 0); hinge.add(fork) }
      for (const off of offs) {
        const wheel = new T.Mesh(new T.CylinderGeometry(r, r, tw, 22), tyreMat)
        wheel.rotation.z = PI / 2; wheel.position.set(off, -len, 0); hinge.add(wheel)
        const hub = new T.Mesh(new T.CylinderGeometry(r * .55, r * .55, tw + .02, 16), legMat)
        hub.rotation.z = PI / 2; hub.position.set(off, -len, 0); hinge.add(hub)
      }
      hinge.userData = { nose, side: sign(x), wheelY: topY - len - r }
      group.add(hinge); parts.gear.push(hinge)
    }
    addLeg(0, gear.nose, true)
    addLeg(-gear.main[0], gear.main[1], false); addLeg(gear.main[0], gear.main[1], false)

    // Wingtip navigation lights.
    const tip = wingStation(spec.wing.pivot ? { sec: spec.wing.sec } : spec.wing, 1)
    for (const s of [-1, 1]) {
      const l = new T.Mesh(new T.SphereGeometry(.07, 6, 5), new T.MeshBasicMaterial({ color: s > 0 ? '#3dff8a' : '#ff3322' }))
      if (spec.wing.pivot) { l.position.set(s * (tip.x - spec.wing.pivot[0]), tip.y, tip.le + tip.c * .5 - spec.wing.pivot[1]); parts.wings[s > 0 ? 1 : 0].add(l) }
      else { l.position.set(s * (tip.x + .03), tip.y, tip.le + tip.c * .5 - z0); group.add(l) }
    }

    // External stores (missiles) on rails/pylons.
    if (!spec.stealth && !opts.simple) {
      const slots = []
      if (spec.tipRail) slots.push({ f: 1, tip: true })
      for (const f of (spec.pylons || []).slice().sort((a, c) => c - a)) slots.push({ f })
      for (const bp of spec.bodyPylons || []) slots.push({ body: bp })
      // Outer stations carry IR missiles, inner/body stations radar missiles.
      let irPairs = Math.ceil(spec.ir / 2), rdrPairs = Math.ceil(spec.rdr / 2)
      for (const o of slots) {
        let kind = null
        if (irPairs > 0 && (o.tip || !o.body || rdrPairs === 0)) { kind = 'ir'; irPairs-- }
        else if (rdrPairs > 0 && !o.tip) { kind = 'rdr'; rdrPairs-- }
        if (!kind) continue
        for (const s of [-1, 1]) {
          const m = new T.Mesh(missileGeometry(kind), missileMaterial)
          if (o.body) { m.position.set(s * o.body[0], -spec.body[4][3] - .25, o.body[1] - z0); m.userData.body = true }
          else {
            const st = wingStation(spec.wing, o.f)
            m.position.set(s * (st.x + (o.tip ? .12 : 0)), st.y - (o.tip ? 0 : .32), st.le + st.c * .55 - z0)
            if (!o.tip) b.addGeometry(new T.BoxGeometry(.08, .26, min(1.6, st.c * .5)), '#ffffff', true, new T.Matrix4().makeTranslation(s * st.x, st.y - .14, st.le + st.c * .5 - z0))
          }
          m.userData.kind = kind; m.userData.side = s; group.add(m); parts.stores.push(m)
        }
      }
    }

    // Merge everything static into one draw call.
    const g = b.geometry()
    const colorsPainted = new T.Mesh(g, painted)
    colorsPainted.castShadow = true; colorsPainted.receiveShadow = true
    group.add(colorsPainted)
    group.traverse(o => { if (o.isMesh) { o.castShadow = true } })
    group.userData = { spec, parts, gearHeight: gh, painted, eye: new V3(0, heads[0].y + .08, heads[0].z - .06), glass }
    const glb = !opts.procedural && attachGLB(group, spec, parts)
    if (glb) {
      // Real model replaces the procedural airframe; keep procedural gear only if the model has none.
      colorsPainted.visible = false; glass.visible = false
      for (const o of [...parts.wingMeshes, ...parts.stabs, ...parts.canards, ...parts.finMeshes, ...parts.wings]) o.visible = false
      group.children.forEach(o => { if (o.isMesh && o.material && o.material.isMeshBasicMaterial && o.material.map) o.visible = false })   // tail numbers
      if (parts.glbGear.length) { for (const h of parts.gear) h.userData.hidden = true }
      const all = [glass, ...glb.glass]
      group.userData.glass = { set visible(v) { for (const o of all) o.visible = v && o !== glass }, get visible() { return true } }
      group.userData.glb = glb.root
      // Cockpit view: the camera sits inside the real model, so show the procedural airframe instead.
      group.userData.setCockpit = on => {
        glb.root.visible = !on; colorsPainted.visible = on
        for (const o of [...parts.wingMeshes, ...parts.stabs, ...parts.canards, ...parts.finMeshes, ...parts.wings]) o.visible = on
      }
    }
    return group
  }

  // Animate control surfaces, gear and wing sweep.
  function animate(model, c) {
    const { parts, gearHeight } = model.userData
    for (const m of parts.stabs) m.rotation.x = clamp(-c.pitch * .35 - m.userData.side * c.roll * .14, -.45, .45)
    for (const m of parts.canards) m.rotation.x = clamp(c.pitch * .3 - (c.aoa || 0) * .8, -.5, .5)
    for (const m of parts.fins) m.rotation.y = 0
    for (const h of parts.gear) {
      const k = 1 - c.gear
      if (h.userData.nose) h.rotation.x = -k * 1.65
      else h.rotation.z = -h.userData.side * k * 1.55
      h.visible = c.gear > .02 && !h.userData.hidden
    }
    if (parts.glbGear) for (const o of parts.glbGear) {
      const k = 1 - c.gear, rt = o.userData.retract
      if (rt === 'nose') o.rotation.x = k * PI / 2
      else if (rt) o.rotation.z = (rt === 'R' ? -1 : 1) * k * PI / 2
      o.visible = rt ? c.gear > .06 : c.gear > .5
    }
    for (const w of parts.wings) w.rotation.y = -w.userData.side * (c.sweep || 0)
  }

  return { build, animate, ensure, ready, hasModel, missileGeometry, missileMaterial, environment, setRenderer, setSky, Builder }
})()
