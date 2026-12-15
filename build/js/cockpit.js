// First-person cockpit rendered as an overlay scene (own camera, depth cleared).
// Eye-centred coordinates in metres: -Z forward, +Y up. The HUD combiner is sized to the
// 32 x 27 degree HUD field drawn by hud.js (centred 3 degrees below the boresight).
'use strict'
const Cockpit = (() => {
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(75, 1, .02, 20)
  let built = null, root, sun, timer = 0, stick, throttle
  let mfdL, mfdR, ded, gauges = []
  const SIDESTICK = ['f16c', 'f35', 'rafale', 'j35']
  const FRAMELESS = ['f16c', 'f22', 'f35', 'j35']
  const TILT = 10 * DEG, PZ = -.56, PY = -.37       // instrument panel plane (top leans away)
  const tiltQ = new T.Quaternion().setFromEuler(new T.Euler(-TILT, 0, 0))

  // Parametric surface helper: fn(u, v, out) with u, v in [0, 1].
  function grid(nu, nv, fn) {
    const pos = [], idx = [], p = new V3()
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { fn(i / nu, j / nv, p); pos.push(p.x, p.y, p.z) }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; idx.push(a, c, b, b, c, d) }
    const g = new T.BufferGeometry(); g.setAttribute('position', new T.Float32BufferAttribute(pos, 3)); g.setIndex(idx)
    return g
  }
  // Point on the panel plane (x across, y up the panel, dz out toward the pilot).
  const onPanel = (x, y, dz = 0) => new V3(x, y, PZ - (y - PY) * tan(TILT)).addScaledVector(new V3(0, sin(TILT), cos(TILT)), dz)
  const mtx = (pos, q = tiltQ) => new T.Matrix4().compose(pos, q, new V3(1, 1, 1))

  function screen(w, h, pos, res = 256) {
    const c = document.createElement('canvas'); c.width = res; c.height = round(res * h / w)
    const tex = new T.CanvasTexture(c); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 4
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ map: tex, toneMapped: false }))
    m.position.copy(pos); m.quaternion.copy(tiltQ); root.add(m)
    return { c, g: c.getContext('2d'), tex, w: c.width, h: c.height }
  }

  function build(spec) {
    if (root) { scene.remove(root); disposeTree(root) }
    root = new T.Group(); scene.add(root)
    if (!sun) {
      scene.add(new T.HemisphereLight('#e4ecf7', '#2b2b2b', 1.3))
      sun = new T.DirectionalLight('#fff2dc', 2.4); scene.add(sun, sun.target)
    }
    const b = new Models.Builder()
    const C = { coam: '#1e2125', panel: '#3a3f45', bezel: '#26292d', key: '#5b6168', knob: '#16181b', console: '#353a40', frame: '#4a5058', grip: '#1b1c1f', metal: '#7b8087' }
    const add = (g, col, m) => b.addGeometry(g, col, false, m)

    // ---- Glareshield coaming: crowned top, curved bull-nose edge, face down to the panel.
    const edgeZ = x => -.5 + .05 * x * x, topY = x => -.172 + .02 * (1 - x * x), r = .028, a1 = PI * .6
    add(grid(28, 8, (u, v, p) => { const x = u * 2 - 1, w = lerp(.3, .44, v); p.set(x * w, topY(x) - .02 * (1 - v), lerp(-.95, edgeZ(x), v)) }), C.coam)
    add(grid(28, 6, (u, v, p) => { const x = u * 2 - 1, a = v * a1; p.set(x * .44, topY(x) - r * (1 - cos(a)), edgeZ(x) + r * sin(a)) }), C.coam)
    add(grid(28, 2, (u, v, p) => { const x = u * 2 - 1; p.set(x * .44, lerp(topY(x) - r * (1 - cos(a1)), -.25, v), lerp(edgeZ(x) + r * sin(a1), PZ - (-.25 - PY) * tan(TILT) + .005, v)) }), C.coam)

    // ---- HUD: projector body on the coaming, frameless combiner glass with slim side rails.
    const cw = 2 * .55 * tan(16 * DEG), ch = 2 * .55 * tan(13.5 * DEG), cyc = -.55 * tan(3 * DEG)
    add(new T.BoxGeometry(.24, .045, .2), '#24272b', new T.Matrix4().makeTranslation(0, -.168, -.66))
    add(new T.BoxGeometry(.2, .012, .12), '#0d1a16', new T.Matrix4().makeTranslation(0, -.142, -.63))
    for (const sx of [-1, 1]) {
      add(new T.BoxGeometry(.005, ch * .5, .01), '#8a9099', new T.Matrix4().makeTranslation(sx * (cw / 2 + .003), cyc - ch * .25, -.55))
      add(new T.BoxGeometry(.012, .03, .07), C.frame, new T.Matrix4().makeTranslation(sx * (cw / 2 + .004), cyc - ch / 2 - .01, -.585))
    }
    const glass = new T.Mesh(new T.PlaneGeometry(cw, ch), new T.MeshBasicMaterial({ color: '#b8ffe0', transparent: true, opacity: .05, depthWrite: false }))
    glass.position.set(0, cyc, -.55); glass.renderOrder = 4; root.add(glass)

    // ---- Instrument panel backplate.
    add(new T.PlaneGeometry(.9, .32), C.panel, mtx(onPanel(0, -.37, -.004)))
    add(new T.BoxGeometry(.92, .34, .05), C.coam, mtx(onPanel(0, -.37, -.03)))
    // MFD bezels with raised push-buttons (OSBs) and rocker switches.
    const mfdW = .15
    for (const sx of [-1, 1]) {
      const cx = sx * .205, cy = -.375
      add(new T.BoxGeometry(.21, .21, .028), C.bezel, mtx(onPanel(cx, cy, .012)))
      for (let k = 0; k < 5; k++) {
        const o = -.06 + k * .03
        for (const [bx, by] of [[cx + o, cy + .093], [cx + o, cy - .093], [cx - .093, cy + o], [cx + .093, cy + o]])
          add(new T.BoxGeometry(.016, .013, .012), C.key, mtx(onPanel(bx, by, .03)))
      }
      for (const [rx, ry] of [[cx - .093, cy + .093], [cx + .093, cy + .093], [cx - .093, cy - .093], [cx + .093, cy - .093]])
        add(new T.BoxGeometry(.012, .022, .014), '#41464d', mtx(onPanel(rx, ry, .03)))
    }
    mfdL = screen(mfdW, mfdW, onPanel(-.205, -.375, .027))
    mfdR = screen(mfdW, mfdW, onPanel(.205, -.375, .027))
    // Up-front control: keypad and data display.
    add(new T.BoxGeometry(.19, .1, .03), C.bezel, mtx(onPanel(0, -.285, .012)))
    for (let rr = 0; rr < 3; rr++) for (let c = 0; c < 4; c++) add(new T.BoxGeometry(.022, .016, .012), C.key, mtx(onPanel(-.05 + c * .034, -.29 - rr * .021, .03)))
    for (const sx of [-1, 1]) add(new T.CylinderGeometry(.011, .011, .012, 12).rotateX(PI / 2), C.knob, mtx(onPanel(sx * .078, -.31, .03)))
    ded = screen(.15, .026, onPanel(0, -.251, .028), 256)
    // Standby instruments (live) and warning lights.
    gauges = []
    for (const [gx, gy, kind] of [[-.045, -.4, 'adi'], [.045, -.4, 'asi'], [-.045, -.475, 'alt'], [.045, -.475, 'vvi']]) {
      add(new T.CylinderGeometry(.036, .036, .025, 24).rotateX(PI / 2), C.bezel, mtx(onPanel(gx, gy, .01)))
      const s = screen(.058, .058, onPanel(gx, gy, .0235), 128)
      s.kind = kind; gauges.push(s)
    }
    for (const [col, lx, ly] of [['#ff3b2e', -.37, -.24], ['#ffb02e', .37, -.24], ['#ffb02e', -.37, -.27], ['#3dff7a', .37, -.27]]) {
      add(new T.BoxGeometry(.05, .022, .012), C.bezel, mtx(onPanel(lx, ly, .01)))
      const l = new T.Mesh(new T.PlaneGeometry(.042, .015), new T.MeshBasicMaterial({ color: col, transparent: true, opacity: .35, toneMapped: false }))
      l.position.copy(onPanel(lx, ly, .0165)); l.quaternion.copy(tiltQ); root.add(l)
    }
    for (const sx of [-1, 1]) for (let k = 0; k < 4; k++) {
      add(new T.BoxGeometry(.006, .02, .006), C.metal, mtx(onPanel(sx * (.33 + k * .02), -.47, .015)))
      add(new T.BoxGeometry(.016, .012, .006), C.bezel, mtx(onPanel(sx * (.33 + k * .02), -.47, .006)))
    }

    // ---- Side consoles (knobs and switches), canopy sills and rails.
    seed = 99
    for (const sd of [-1, 1]) {
      add(new T.BoxGeometry(.16, .05, .72), C.console, new T.Matrix4().makeTranslation(sd * .38, -.6, -.06))
      add(new T.BoxGeometry(.03, .3, 1.3), '#2d3137', new T.Matrix4().makeTranslation(sd * .48, -.45, -.1))
      add(new T.BoxGeometry(.075, .05, 1.5), C.frame, new T.Matrix4().makeTranslation(sd * .47, -.3, -.12))
      for (let p = 0; p < 5; p++) {
        const z = -.36 + p * .13
        add(new T.BoxGeometry(.14, .008, .11), '#2b2f34', new T.Matrix4().makeTranslation(sd * .38, -.572, z))
        for (let k = 0; k < 3; k++) {
          const x = sd * (.33 + k * .045)
          if (rng() > .45) add(new T.CylinderGeometry(.011, .013, .018, 10), C.knob, new T.Matrix4().makeTranslation(x, -.56, z))
          else add(new T.BoxGeometry(.006, .022, .006), C.metal, new T.Matrix4().makeTranslation(x, -.556, z))
        }
      }
    }
    // Canopy: bow behind the seat; windscreen arch on framed types.
    const arch = (pts, rad = .02) => add(new T.TubeGeometry(new T.CatmullRomCurve3(pts.map(p => new V3(...p))), 32, rad, 6, false), C.frame)
    arch([[-.47, -.29, .32], [-.4, .05, .3], [-.22, .27, .29], [0, .32, .29], [.22, .27, .29], [.4, .05, .3], [.47, -.29, .32]])
    if (!FRAMELESS.includes(spec.id)) {
      arch([[-.45, -.29, -.86], [-.4, -.06, -.72], [-.3, .16, -.52], [-.12, .29, -.36], [0, .31, -.33], [.12, .29, -.36], [.3, .16, -.52], [.4, -.06, -.72], [.45, -.29, -.86]], .014)
    }

    // ---- Stick and throttle.
    stick = new T.Group()
    const side = SIDESTICK.includes(spec.id), sb = new Models.Builder()
    if (side) {
      sb.addGeometry(new T.CylinderGeometry(.008, .01, .04, 8).translate(0, .02, 0), C.metal, false)
      sb.addGeometry(new T.CylinderGeometry(.019, .022, .09, 12).translate(0, .085, 0), C.grip, false)
      sb.addGeometry(new T.SphereGeometry(.021, 12, 8).translate(0, .13, 0), C.grip, false)
      sb.addGeometry(new T.BoxGeometry(.012, .012, .012).translate(0, .14, -.012), '#7a1a14', false)
      stick.position.set(.38, -.575, -.12)
      add(new T.BoxGeometry(.08, .03, .3), '#2a2d31', new T.Matrix4().makeTranslation(.4, -.56, .14))
    } else {
      sb.addGeometry(new T.CylinderGeometry(.013, .02, .34, 10).translate(0, .17, 0), '#2b2e33', false)
      sb.addGeometry(new T.CylinderGeometry(.023, .021, .11, 12).translate(0, .38, 0), C.grip, false)
      sb.addGeometry(new T.SphereGeometry(.025, 12, 8).translate(0, .44, 0), C.grip, false)
      stick.position.set(0, -.86, -.3)
    }
    stick.add(new T.Mesh(sb.geometry(), new T.MeshStandardMaterial({ vertexColors: true, roughness: .7 })))
    root.add(stick)
    const tb = new Models.Builder()
    tb.addGeometry(new T.BoxGeometry(.012, .06, .012).translate(0, .03, 0), C.metal, false)
    tb.addGeometry(new T.BoxGeometry(.045, .05, .07).translate(0, .075, 0), C.grip, false)
    tb.addGeometry(new T.CylinderGeometry(.025, .025, .045, 12).rotateZ(PI / 2).translate(0, .1, -.01), C.grip, false)
    throttle = new T.Mesh(tb.geometry(), new T.MeshStandardMaterial({ vertexColors: true, roughness: .7 }))
    throttle.position.set(-.37, -.575, -.1); root.add(throttle)
    add(new T.BoxGeometry(.02, .006, .24), '#111111', new T.Matrix4().makeTranslation(-.37, -.574, -.16))

    root.add(new T.Mesh(b.geometry(), new T.MeshStandardMaterial({ vertexColors: true, roughness: .82, metalness: .12 })))
    built = spec.id
  }

  // ---- Displays ---------------------------------------------------------------------------
  const GRN = '#3dff8a', DIM = '#1c7a46'
  function osbLabels(g, labels, W) {
    g.fillStyle = GRN; g.font = 'bold 13px monospace'; g.textAlign = 'center'
    labels.forEach((t, i) => g.fillText(t, 40 + i * (W - 80) / 4, 16))
  }
  function drawMFD(a, s) {
    let g = mfdL.g
    const W = 256
    g.fillStyle = '#02100a'; g.fillRect(0, 0, W, W)
    osbLabels(g, ['RDR', 'ACM', 'RWS', 'TWS', 'CNTL'], W)
    g.strokeStyle = DIM; g.lineWidth = 1
    for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(28, 28 + i * 52); g.lineTo(228, 28 + i * 52); g.stroke(); g.beginPath(); g.moveTo(28 + i * 50, 28); g.lineTo(28 + i * 50, 236); g.stroke() }
    g.strokeStyle = GRN; g.lineWidth = 1.5; g.strokeRect(28, 28, 200, 208)
    const sweep = 28 + (performance.now() / 12 % 200)
    g.strokeStyle = 'rgba(61,255,138,.35)'; g.beginPath(); g.moveTo(sweep, 28); g.lineTo(sweep, 236); g.stroke()
    const hd = a.heading
    for (const t of s.contacts) {
      if (t.crashed) continue
      const dx = t.pos.x - a.pos.x, dz = t.pos.z - a.pos.z
      const rx = dx * cos(hd) - dz * sin(hd), rz = dx * sin(hd) + dz * cos(hd)
      const az = atan2(rx, -rz), dist = hypot(rx, rz)
      if (abs(az) > 60 * DEG || dist > s.radarRange) continue
      const px = 128 + az / (60 * DEG) * 100, py = 236 - dist / s.radarRange * 208
      g.fillStyle = t === s.locked ? '#ffc24a' : GRN; g.fillRect(px - 5, py - 3, 10, 6)
      if (t === s.locked) { g.strokeStyle = '#ffc24a'; g.strokeRect(px - 8, py - 6, 16, 12) }
    }
    g.fillStyle = GRN; g.font = 'bold 12px monospace'; g.textAlign = 'left'
    g.fillText(fmt.dist(s.radarRange), 32, 50)
    mfdL.tex.needsUpdate = true

    g = mfdR.g
    g.fillStyle = '#02100a'; g.fillRect(0, 0, W, W)
    osbLabels(g, ['HSI', 'ENG', 'FUEL', 'SMS', 'DCLT'], W)
    const cx = 128, cy = 140, r = 78
    g.strokeStyle = GRN; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke()
    g.font = 'bold 11px monospace'; g.textAlign = 'center'; g.fillStyle = GRN
    const hdgDeg = ((-a.heading / DEG) % 360 + 360) % 360
    for (let k = 0; k < 36; k++) {
      const ang = (k * 10 - hdgDeg) * DEG, sx = sin(ang), sy = -cos(ang), L = k % 3 === 0 ? 10 : 5
      g.beginPath(); g.moveTo(cx + sx * r, cy + sy * r); g.lineTo(cx + sx * (r - L), cy + sy * (r - L)); g.stroke()
      if (k % 3 === 0) g.fillText(k === 0 ? 'N' : k === 9 ? 'E' : k === 18 ? 'S' : k === 27 ? 'W' : String(k), cx + sx * (r - 20), cy + sy * (r - 20) + 4)
    }
    g.beginPath(); g.moveTo(cx, cy - 12); g.lineTo(cx - 8, cy + 10); g.lineTo(cx + 8, cy + 10); g.closePath(); g.stroke()
    const brg = atan2(-a.pos.x, -a.pos.z) + a.heading
    g.strokeStyle = '#ffc24a'; g.lineWidth = 3; g.beginPath(); g.moveTo(cx + sin(brg) * (r - 4), cy - cos(brg) * (r - 4)); g.lineTo(cx + sin(brg) * (r - 26), cy - cos(brg) * (r - 26)); g.stroke()
    g.fillStyle = GRN; g.textAlign = 'left'; g.font = 'bold 12px monospace'
    g.fillText('HDG ' + String(round(hdgDeg)).padStart(3, '0'), 8, 40)
    g.fillText('BASE ' + fmt.dist(hypot(a.pos.x, a.pos.z)), 8, 248)
    g.textAlign = 'right'
    g.fillText('RPM ' + round(a.rpm * 100), 248, 40)
    g.fillStyle = a.ab > .05 ? '#ffc24a' : GRN; g.fillText(a.ab > .05 ? 'AB ' + round(a.ab * 100) : 'MIL', 248, 56)
    g.fillStyle = a.fuel < 600 ? '#ff4a3a' : GRN; g.fillText('FUEL ' + round(a.fuel), 248, 248)
    mfdR.tex.needsUpdate = true

    g = ded.g; g.fillStyle = '#0a0d08'; g.fillRect(0, 0, ded.w, ded.h)
    g.fillStyle = '#e8b84a'; g.font = 'bold 20px monospace'; g.textAlign = 'left'
    const wpn = ((s.weapon && s.weapon.mode) || 'gun').toUpperCase()
    g.fillText(`COM 251.0  ${wpn}  ${String(round(hdgDeg)).padStart(3, '0')}`, 6, 21)
    ded.tex.needsUpdate = true

    for (const s2 of gauges) drawGauge(s2, a)
  }
  function drawGauge(s, a) {
    const g = s.g, R = 64
    g.fillStyle = '#0a0b0d'; g.fillRect(0, 0, 128, 128)
    if (s.kind === 'adi') {
      g.save(); g.beginPath(); g.arc(R, R, 58, 0, TAU); g.clip()
      g.translate(R, R); g.rotate(-a.bank); g.translate(0, a.pitchAngle / DEG * 2.2)
      g.fillStyle = '#3a78b8'; g.fillRect(-120, -240, 240, 240); g.fillStyle = '#6b4a2b'; g.fillRect(-120, 0, 240, 240)
      g.strokeStyle = '#fff'; g.lineWidth = 2; g.beginPath(); g.moveTo(-120, 0); g.lineTo(120, 0); g.stroke()
      g.lineWidth = 1; for (const p of [-20, -10, 10, 20]) { g.beginPath(); g.moveTo(-14, -p * 2.2); g.lineTo(14, -p * 2.2); g.stroke() }
      g.restore()
      g.strokeStyle = '#ffb02e'; g.lineWidth = 3; g.beginPath(); g.moveTo(R - 30, R); g.lineTo(R - 10, R); g.lineTo(R - 5, R + 6); g.moveTo(R + 30, R); g.lineTo(R + 10, R); g.lineTo(R + 5, R + 6); g.stroke()
    } else {
      g.strokeStyle = '#d8dde2'; g.fillStyle = '#d8dde2'; g.lineWidth = 2; g.font = 'bold 13px Arial'; g.textAlign = 'center'
      for (let k = 0; k < 10; k++) { const t = k / 10 * TAU - PI / 2; g.beginPath(); g.moveTo(R + cos(t) * 50, R + sin(t) * 50); g.lineTo(R + cos(t) * 58, R + sin(t) * 58); g.stroke(); g.fillText(String(k), R + cos(t) * 40, R + sin(t) * 40 + 5) }
      const val = s.kind === 'asi' ? a.ias * 1.944 / 100 : s.kind === 'alt' ? a.pos.y * 3.281 / 1000 : 5 + clamp(a.vel.y * 196.85 / 1000, -5, 5) * .5
      const t = (((val % 10) + 10) % 10) / 10 * TAU - PI / 2
      g.lineWidth = 3; g.beginPath(); g.moveTo(R, R); g.lineTo(R + cos(t) * 50, R + sin(t) * 50); g.stroke()
      g.font = 'bold 10px Arial'; g.fillText(s.kind.toUpperCase(), R, R + 24)
    }
    g.strokeStyle = '#2c2f34'; g.lineWidth = 8; g.beginPath(); g.arc(R, R, 62, 0, TAU); g.stroke()
    s.tex.needsUpdate = true
  }

  const eul = new T.Euler()
  function render(renderer, mainCam, a, s, look, dt, pitchOffset = -4 * DEG) {
    if (built !== a.spec.id) build(a.spec)
    cam.aspect = mainCam.aspect; cam.fov = mainCam.fov; cam.updateProjectionMatrix()
    cam.quaternion.setFromEuler(eul.set(-look.y * .8 + pitchOffset, -look.x, 0, 'YXZ'))
    // Head sinks under G; buffet adds a small shake.
    const b = a.buffet * .004
    cam.position.set((Math.random() - .5) * b, -clamp(a.gLoad - 1, -2, 8) * .0018 + (Math.random() - .5) * b, 0)
    const sd = World.state.sunDir.clone().applyQuaternion(_q1.copy(a.quat).invert())
    sun.position.copy(sd).multiplyScalar(5); sun.intensity = World.state.tod.night ? .3 : 2.4
    if (SIDESTICK.includes(a.spec.id)) stick.rotation.set(-a.input.pitch * .06, 0, -a.input.roll * .06)   // force-sensing stick barely moves
    else stick.rotation.set(-a.input.pitch * .25, 0, -a.input.roll * .22)
    throttle.position.z = -.04 - min(1.15, a.input.throttle) * .13
    timer -= dt; if (timer <= 0) { timer = .15; drawMFD(a, s) }
    renderer.autoClear = false; renderer.clearDepth(); renderer.render(scene, cam); renderer.autoClear = true
  }
  return { render, cam }
})()
