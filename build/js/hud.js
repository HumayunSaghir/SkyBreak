// Head-up display and flight instruments drawn on a 2D canvas over the 3D view.
// Cockpit view: collimated HUD (conformal pitch ladder centred on the flight path marker,
// speed/altitude tapes, heading tape, bank scale) clipped to the combiner.
// External views: compact game HUD with tapes, attitude indicator and instrument panels.
'use strict'
const HUD = (() => {
  let cv, g, W = 0, H = 0, dpr = 1, msgs = [], visible = true, mob = false
  const GREEN = '#7dffa2', GLOW = 'rgba(70,255,140,.55)', AMBER = '#ffc44d', RED = '#ff5040', CYAN = '#8fd8ff', WHITE = '#e8f0f6'
  const v1 = new V3(), v2 = new V3(), v3 = new V3(), q1 = new Q4()
  const FONT = '"Consolas","Menlo","DejaVu Sans Mono",monospace'

  function init() { cv = $('#hudCanvas'); g = cv.getContext('2d'); resize() }
  function resize() {
    if (!cv) return
    dpr = min(2, devicePixelRatio || 1); W = innerWidth; H = innerHeight
    cv.width = W * dpr; cv.height = H * dpr; cv.style.width = W + 'px'; cv.style.height = H + 'px'
  }
  // Project a world direction from the camera (collimated symbology) or a world point.
  function dirToScreen(dir, cam, out = {}) {
    v3.copy(cam.position).addScaledVector(dir, 5000).project(cam)
    out.x = (v3.x + 1) / 2 * W; out.y = (1 - v3.y) / 2 * H; out.front = v3.z < 1 && v3.z > -1
    return out
  }
  function pointToScreen(p, cam, out = {}) {
    v3.copy(p).project(cam)
    out.x = (v3.x + 1) / 2 * W; out.y = (1 - v3.y) / 2 * H; out.front = v3.z < 1 && v3.z > -1
    return out
  }
  function message(text, color = GREEN, time = 3) { msgs = msgs.filter(m => m.text !== text); msgs.push({ text, color, t: time }); if (msgs.length > 4) msgs.shift() }

  function font(size, weight = 600) { g.font = `${weight} ${size}px ${FONT}` }
  function text(s, x, y, size = 14, align = 'center', color = GREEN) {
    font(size); g.textAlign = align; g.textBaseline = 'alphabetic'; g.fillStyle = color; g.fillText(s, x, y)
  }
  function line(x0, y0, x1, y1) { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke() }
  function setStroke(c, w = 1.5) { g.strokeStyle = c; g.fillStyle = c; g.lineWidth = w }
  const glowOn = (c = GLOW, b = 5) => { g.shadowColor = c; g.shadowBlur = b }
  const glowOff = () => { g.shadowBlur = 0 }

  // ---------------------------------------------------------------- symbols shared by both views
  function fpm(x, y, r, c = GREEN, ghost = false) {
    setStroke(c, 1.8)
    g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke()
    line(x - r, y, x - r * 2.4, y); line(x + r, y, x + r * 2.4, y); line(x, y - r, x, y - r * 1.9)
    if (ghost) { line(x - r, y - r, x + r, y + r); line(x - r, y + r, x + r, y - r) }
  }
  function gunCross(x, y) { setStroke(GREEN, 1.6); line(x - 9, y, x - 3, y); line(x + 3, y, x + 9, y); line(x, y - 9, x, y - 3); line(x, y + 3, x, y + 9) }

  // Conformal pitch ladder: rungs are placed by projecting real world directions, slid along
  // their own axis to stay centred on the flight path marker, and rotated with the horizon.
  function ladder(a, cam, cx, clip, ppd) {
    const vel = a.vel.lengthSq() > 25 ? a.vel : a.axis(FWD, new V3())
    const hdg = atan2(-vel.x, -vel.z)
    const fwdH = new V3(-sin(hdg), 0, -cos(hdg)), rightH = new V3(cos(hdg), 0, -sin(hdg))
    const p0 = dirToScreen(fwdH, cam), p1 = dirToScreen(v2.copy(fwdH).addScaledVector(rightH, .02).normalize(), cam)
    const ang = atan2(p1.y - p0.y, p1.x - p0.x)
    const pitchV = asin(clamp(vel.y / (vel.length() || 1), -1, 1))
    const half = ppd * 2.4
    g.save(); g.beginPath(); g.rect(clip.x, clip.y, clip.w, clip.h); g.clip()
    for (let p = -90; p <= 90; p += 5) {
      if (abs(p - pitchV / DEG) > 22) continue
      const th = p * DEG
      const d = v2.copy(fwdH).multiplyScalar(cos(th)).add(v3.set(0, sin(th), 0)).normalize()
      const s = dirToScreen(d, cam)
      if (!s.front) continue
      const along = (cx - s.x) / (abs(cos(ang)) > .2 ? cos(ang) : 1e9)
      const x = s.x + cos(ang) * along, y = s.y + sin(ang) * along
      g.save(); g.translate(x, y); g.rotate(ang)
      setStroke(GREEN, 1.6)
      if (p === 0) {
        line(-half * 2.6, 0, -half * .45, 0); line(half * .45, 0, half * 2.6, 0)
      } else {
        const gap = half * .42, tick = p > 0 ? 7 : -7
        g.setLineDash(p < 0 ? [7, 5] : [])
        line(-half, 0, -gap, 0); line(gap, 0, half, 0)
        g.setLineDash([])
        line(-half, 0, -half, tick); line(half, 0, half, tick)
        const lbl = String(abs(p))
        text(lbl, -half - 6, 4, 12, 'right'); text(lbl, half + 6, 4, 12, 'left')
      }
      g.restore()
    }
    g.restore()
  }

  // Vertical tape (speed or altitude). side -1 = numbers to the left of the scale.
  function tape(x, y, h, value, step, major, fmtv, side, label, boxW) {
    const ppu = h / (step * 8)
    g.save(); g.beginPath(); g.rect(x - 70, y - h / 2, 140, h); g.clip()
    setStroke(GREEN, 1.3)
    const v0 = floor((value - step * 5) / step) * step
    for (let v = v0; v <= value + step * 5; v += step) {
      if (v < 0 && side < 0) continue
      const yy = y - (v - value) * ppu, maj = round(v / step) % round(major / step) === 0
      line(x, yy, x + side * (maj ? 10 : 5), yy)
      if (maj && abs(yy - y) > 14) text(fmtv(v), x + side * 14, yy + 4, 11, side > 0 ? 'left' : 'right')
    }
    g.restore()
    const bw = boxW, bx = side > 0 ? x - 4 : x - bw + 4
    g.fillStyle = 'rgba(0,18,8,.6)'; g.fillRect(bx, y - 11, bw, 22)
    setStroke(GREEN, 1.5); g.strokeRect(bx, y - 11, bw, 22)
    text(String(round(value)), bx + bw / 2, y + 5.5, 15, 'center')
    text(label, x, y - h / 2 - 7, 11, 'center')
  }

  function headingTape(cx, y, w, hdgDeg, pxPerDeg) {
    g.save(); g.beginPath(); g.rect(cx - w / 2, y - 26, w, 40); g.clip()
    setStroke(GREEN, 1.3)
    for (let k = -60; k <= 60; k += 5) {
      const h = round(hdgDeg / 5) * 5 + k, x = cx + (h - hdgDeg) * pxPerDeg
      const major = ((h % 10) + 10) % 10 === 0
      line(x, y, x, y - (major ? 9 : 5))
      if (major) text(String((((h % 360) + 360) % 360) / 10 | 0).padStart(2, '0'), x, y - 13, 11)
    }
    g.restore()
    setStroke(GREEN, 1.5); g.beginPath(); g.moveTo(cx, y + 2); g.lineTo(cx - 5, y + 10); g.lineTo(cx + 5, y + 10); g.closePath(); g.stroke()
  }
  function bankScale(cx, cy, r, bank) {
    setStroke(GREEN, 1.3)
    for (const d of [-60, -45, -30, -20, -10, 0, 10, 20, 30, 45, 60]) {
      const t = d * DEG + PI / 2, l = d % 30 === 0 ? 9 : 5
      line(cx + cos(t) * r, cy + sin(t) * r, cx + cos(t) * (r + l), cy + sin(t) * (r + l))
    }
    const t = bank + PI / 2
    g.beginPath(); g.moveTo(cx + cos(t) * (r - 2), cy + sin(t) * (r - 2))
    g.lineTo(cx + cos(t + .07) * (r - 11), cy + sin(t + .07) * (r - 11)); g.lineTo(cx + cos(t - .07) * (r - 11), cy + sin(t - .07) * (r - 11)); g.closePath(); g.stroke()
  }
  function weaponLine(s) { const w = s.weapon; return w.status ? w.label.split(' ')[0] + ' ' + w.status : w.label }

  // ---------------------------------------------------------------- cockpit HUD
  function cockpitHUD(s, a, cam) {
    const ppd = (H / 2) / tan(cam.fov * DEG / 2) * DEG
    const bore = dirToScreen(a.axis(FWD, new V3()), cam)
    if (!bore.front) return null
    // HUD field of view: 32 x 27 degrees, centred 3 degrees below the boresight.
    const hw = 32 * ppd, hh = 27 * ppd, hx = bore.x, hy = bore.y + 3 * ppd
    const clip = { x: hx - hw / 2, y: hy - hh / 2, w: hw, h: hh }
    glowOn()
    let fx = hx, fy = hy, ghost = false
    if (a.vel.length() > 15) {
      const f = dirToScreen(v2.copy(a.vel).normalize(), cam)
      fx = clamp(f.x, clip.x + 40, clip.x + clip.w - 40); fy = clamp(f.y, clip.y + 30, clip.y + clip.h - 40)
      ghost = abs(fx - f.x) > .5 || abs(fy - f.y) > .5 || !f.front
    }
    const tH = hh * .5, metric = save.units === 'metric'
    // Ladder window: between the tapes, below the heading tape, above the data blocks.
    const ladTop = clip.y + 34, ladBot = hy + tH / 2 + 8
    ladder(a, cam, fx, { x: clip.x + 96, y: ladTop, w: clip.w - 192, h: ladBot - ladTop }, ppd)
    fpm(fx, fy, 7, GREEN, ghost)
    gunCross(bore.x, bore.y)
    tape(clip.x + 46, hy, tH, fmt.speed(a.ias), metric ? 10 : 5, metric ? 50 : 20, v => String(v), -1, metric ? 'KM/H' : 'KTS', 54)
    tape(clip.x + clip.w - 46, hy, tH, fmt.alt(a.pos.y), metric ? 50 : 100, metric ? 250 : 500, v => metric ? String(v) : (v / 1000).toFixed(1), 1, metric ? 'M' : 'FT', 64)
    const hdg = ((-a.heading / DEG) % 360 + 360) % 360
    headingTape(hx, clip.y + 22, hw * .46, hdg, ppd * 1.4)
    const lx = clip.x + 10, rx = clip.x + clip.w - 10, by = hy + tH / 2 + 24
    text('M ' + a.mach.toFixed(2), lx, by, 13, 'left')
    text('G ' + a.gLoad.toFixed(1), lx, by + 16, 13, 'left', a.gLoad > a.spec.gMax * .95 ? RED : GREEN)
    text(a.gPeak.toFixed(1), lx + 62, by + 16, 11, 'left')
    text('α ' + (a.alpha / DEG).toFixed(1), lx, by + 32, 13, 'left', abs(a.alpha) > a.aStall * .85 ? AMBER : GREEN)
    const agl = a.pos.y - a.groundHeight(a.pos.x, a.pos.z)
    if (agl < 1500) text('R ' + fmt.alt(agl), rx, by, 13, 'right')
    text('VV ' + (metric ? a.vel.y.toFixed(0) : round(a.vel.y * 196.85)), rx, by + 16, 13, 'right')
    text(weaponLine(s), rx, by + 32, 12, 'right', s.weapon.statusColor || GREEN)
    if (a.ab > .05) text('AB', lx, clip.y + 50, 13, 'left', AMBER)
    if (a.gear > .02) text(a.gear > .98 ? 'GEAR' : 'GEAR ···', rx, clip.y + 50, 13, 'right', a.gear > .98 ? GREEN : AMBER)
    bankScale(hx, by - 26, hh * .15, a.bank)
    glowOff()
    return { clip, bore, ppd }
  }

  // ---------------------------------------------------------------- external-view HUD
  function panel(x, y, w, h) {
    g.fillStyle = 'rgba(6,14,22,.58)'; g.strokeStyle = 'rgba(160,200,230,.22)'; g.lineWidth = 1
    g.beginPath(); g.roundRect(x, y, w, h, 8); g.fill(); g.stroke()
  }
  function bar(x, y, w, h, f, col, mark) {
    g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, y, w, h)
    g.fillStyle = col; g.fillRect(x, y, w * clamp(f, 0, 1), h)
    if (mark != null) { g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(x + w * mark - 1, y - 2, 2, h + 4) }
  }
  function adi(cx, cy, r, pitch, bank) {
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.clip()
    g.translate(cx, cy); g.rotate(-bank)
    const off = pitch / DEG * r / 30
    g.fillStyle = '#2f6fae'; g.fillRect(-r * 2, -r * 4 + off, r * 4, r * 4)
    g.fillStyle = '#6b4a2b'; g.fillRect(-r * 2, off, r * 4, r * 4)
    g.strokeStyle = '#fff'; g.lineWidth = 1.5; line(-r * 2, off, r * 2, off)
    g.lineWidth = 1; g.strokeStyle = 'rgba(255,255,255,.8)'
    for (const p of [-20, -10, 10, 20]) { const y = off - p * r / 30, l = r * (abs(p) === 10 ? .25 : .4); line(-l, y, l, y) }
    g.restore()
    g.strokeStyle = 'rgba(180,210,230,.6)'; g.lineWidth = 2; g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.stroke()
    g.strokeStyle = AMBER; g.lineWidth = 3; line(cx - r * .55, cy, cx - r * .18, cy); line(cx + r * .18, cy, cx + r * .55, cy)
    g.fillStyle = AMBER; g.fillRect(cx - 2, cy - 2, 4, 4)
  }

  // Room for the speed/altitude tapes between the touch stick and the throttle slider (re-measured on resize).
  let roomKey = '', room = 1e9, sl = 0, sr = 0
  function touchRoom() {
    const k = W + 'x' + H
    if (k !== roomKey) {
      roomKey = k; room = 1e9
      // Notch / rounded-corner safe areas (iPhone landscape).
      const pr = document.createElement('div'); pr.style.cssText = 'position:fixed;visibility:hidden;padding-left:env(safe-area-inset-left,0px);padding-right:env(safe-area-inset-right,0px)'; document.body.appendChild(pr)
      const cs = getComputedStyle(pr); sl = parseFloat(cs.paddingLeft) || 0; sr = parseFloat(cs.paddingRight) || 0; pr.remove()
      const st = document.getElementById('stick'), th = document.getElementById('thrTrack')
      if (st && st.offsetParent) room = min(room, W / 2 - st.getBoundingClientRect().right - 75)
      if (th && th.offsetParent) room = min(room, th.getBoundingClientRect().left - W / 2 - 75)
      room = max(room, W * .1)
    }
    return room
  }
  const flrText = a => a.flareCD > 0 ? 'FLR RELOAD ' + Math.ceil(a.flareCD) + 's' : 'FLR ' + (a.flareBursts > 0 ? a.flareBursts : 3) + '/3'
  function externalHUD(s, a, cam) {
    const cx = W / 2, cy = H / 2, sc = clamp(H / 900, .72, 1.3), metric = save.units === 'metric'
    glowOn('rgba(0,0,0,.7)', 3)
    if (a.vel.length() > 15 && !a.onGround) {
      const f = dirToScreen(v2.copy(a.vel).normalize(), cam)
      if (f.front && f.x > 0 && f.x < W && f.y > 0 && f.y < H) fpm(f.x, f.y, 6)
    }
    const tH = mob ? min(200 * sc, H * .42) : 200 * sc, off = mob ? min(250 * sc, W * .17, touchRoom()) : 250 * sc, lo = mob ? 0 : 1
    tape(cx - off, cy, tH, fmt.speed(a.ias), metric ? 10 : 5, metric ? 50 : 20, v => String(v), -1, metric ? 'KM/H' : 'KTS', 56)
    tape(cx + off, cy, tH, fmt.alt(a.pos.y), metric ? 50 : 100, metric ? 250 : 500, v => metric ? String(v) : (v / 1000).toFixed(1), 1, metric ? 'ALT M' : 'ALT FT', 66)
    text('M ' + a.mach.toFixed(2) + '  G ' + a.gLoad.toFixed(1), cx - off - 24 * lo, cy + tH / 2 + 18, 12.5, 'center', a.gLoad > a.spec.gMax * .95 ? RED : GREEN)
    const agl = a.pos.y - a.groundHeight(a.pos.x, a.pos.z)
    text((agl < 1500 ? 'R ' + fmt.alt(agl) + '  ' : '') + 'VS ' + (metric ? a.vel.y.toFixed(0) : round(a.vel.y * 196.85)), cx + off + 28 * lo, cy + tH / 2 + 18, 12.5, 'center')
    const hdg = ((-a.heading / DEG) % 360 + 360) % 360
    headingTape(cx, mob ? 46 : 60 * sc, 320 * sc, hdg, 4 * sc)
    glowOff()
    const w = s.weapon
    if (!mob) {
      // Instrument panel: attitude, throttle, rpm, fuel, configuration.
      const pw = 280, ph = 120, px = 16, py = H - ph - 16
      panel(px, py, pw, ph)
      adi(px + 60, py + ph / 2, 46, a.pitchAngle, a.bank)
      const x0 = px + 122, w0 = pw - 136, thr = min(1, a.input.throttle)
      text('THR', x0, py + 22, 11, 'left', WHITE)
      text(a.ab > .05 ? 'AB ' + round(a.ab * 100) + '%' : round(thr * 100) + '%', x0 + w0, py + 22, 11, 'right', a.ab > .05 ? AMBER : WHITE)
      bar(x0, py + 27, w0, 5, a.input.throttle / 1.15, a.ab > .05 ? AMBER : '#59d98a', 1 / 1.15)
      text('RPM ' + round(a.rpm * 100) + '%', x0, py + 50, 11, 'left', WHITE)
      text(round(a.thrust / 1000) + ' kN', x0 + w0, py + 50, 11, 'right', WHITE)
      const ff = a.fuel / a.spec.fuel
      text('FUEL', x0, py + 72, 11, 'left', WHITE); text(round(a.fuel) + ' kg', x0 + w0, py + 72, 11, 'right', ff < .15 ? AMBER : WHITE)
      bar(x0, py + 77, w0, 5, ff, ff < .15 ? AMBER : CYAN)
      const dim = 'rgba(255,255,255,.25)'
      const cfg = [['GEAR', a.gear > .98 ? '#59d98a' : a.gear > .02 ? AMBER : dim], ['FLAP', a.flaps > .5 ? '#59d98a' : dim], ['BRK', (a.airbrake > .3 || (a.input.brake && a.onGround)) ? AMBER : dim]]
      cfg.forEach(([t, c], i) => text(t, x0 + i * (w0 / 3), py + 104, 11, 'left', c))
      // Weapons panel.
      const qw = 236, qh = 76, qx = W - qw - 16 - 172, qy = H - qh - 16
      panel(qx, qy, qw, qh)
      text(w.label, qx + 12, qy + 22, 13, 'left', WHITE)
      text('GUN ' + a.stores.gun + '  IR ' + a.stores.ir + '  RDR ' + a.stores.rdr, qx + 12, qy + 42, 11, 'left', 'rgba(232,240,246,.75)')
      text(flrText(a), qx + 12, qy + 60, 11, 'left', a.flareCD > 0 ? AMBER : 'rgba(232,240,246,.75)')
      if (w.status) text(w.status, qx + qw - 12, qy + 60, 12, 'right', w.statusColor || '#59d98a')
    } else {
      const thr = min(1, a.input.throttle)
      text((a.ab > .05 ? 'AB ' + round(a.ab * 100) : 'THR ' + round(thr * 100)) + '%  FUEL ' + round(a.fuel), 12 + sl, 18, 11, 'left', a.ab > .05 ? AMBER : WHITE)
      text((a.gear > .98 ? 'GEAR DN' : a.gear > .02 ? 'GEAR ···' : 'GEAR UP') + (a.flaps > .5 ? '  FLAPS' : '') + (a.airbrake > .3 ? '  SPDBRK' : ''), 12 + sl, 33, 11, 'left', a.gear > .02 && a.gear < .98 ? AMBER : WHITE)
      text(w.label + (w.status ? '  ' + w.status : ''), 12 + sl, 48, 11, 'left', w.statusColor || WHITE)
      text('IR ' + a.stores.ir + ' RDR ' + a.stores.rdr + ' ' + flrText(a), 12 + sl, 63, 11, 'left', WHITE)
    }
  }

  // ---------------------------------------------------------------- targets, threats, guidance
  function targets(s, a, cam) {
    const cx = W / 2, cy = H / 2
    for (const t of s.contacts) {
      if (t.crashed) continue
      const sp = pointToScreen(t.pos, cam), dist = t.pos.distanceTo(a.pos), locked = t === s.locked
      const ready = t === s.weapon.ready, col = ready ? RED : locked ? AMBER : GREEN
      if (sp.front && sp.x > 8 && sp.x < W - 8 && sp.y > 8 && sp.y < H - 8) {
        setStroke(col, 1.6)
        const r = clamp(2400 / dist * 14, 9, 22)
        if (locked || ready) {
          if (ready) g.lineWidth = 2.4
          g.strokeRect(sp.x - r, sp.y - r, r * 2, r * 2)
          if (ready) text('LOCKED', sp.x, sp.y + r + 28, 11, 'center', RED)
          line(sp.x - r - 6, sp.y, sp.x - r, sp.y); line(sp.x + r, sp.y, sp.x + r + 6, sp.y)
          text(t.spec.name.split(' ')[0], sp.x, sp.y - r - 7, 11, 'center', col)
        } else { g.beginPath(); g.moveTo(sp.x, sp.y - r); g.lineTo(sp.x + r, sp.y); g.lineTo(sp.x, sp.y + r); g.lineTo(sp.x - r, sp.y); g.closePath(); g.stroke() }
        text(fmt.dist(dist), sp.x, sp.y + r + 14, 11, 'center', col)
      } else {
        const v = v1.copy(t.pos).sub(cam.position).applyQuaternion(q1.copy(cam.quaternion).invert())
        const ang = atan2(-v.y, v.x), R = min(W, H) * .4
        const ex = cx + cos(ang) * R, ey = cy + sin(ang) * R
        g.fillStyle = col
        g.beginPath(); g.moveTo(ex + cos(ang) * 13, ey + sin(ang) * 13); g.lineTo(ex + cos(ang + 2.5) * 9, ey + sin(ang + 2.5) * 9); g.lineTo(ex + cos(ang - 2.5) * 9, ey + sin(ang - 2.5) * 9); g.fill()
        text(fmt.dist(dist), ex - cos(ang) * 22, ey - sin(ang) * 22 + 4, 10.5, 'center', col)
      }
    }
    const w = s.weapon
    if (w.mode === 'gun' && s.locked && !s.locked.crashed) {
      const t = s.locked, dist = t.pos.distanceTo(a.pos)
      if (dist < 2500) {
        const tof = dist / (a.gunDef.muzzle + 100)
        const aim = v2.copy(t.pos).addScaledVector(t.vel, tof).addScaledVector(a.vel, -tof).add(v3.set(0, .5 * G0 * tof * tof, 0)).sub(a.pos).normalize()
        const p = dirToScreen(aim, cam)
        if (p.front) {
          setStroke(AMBER, 1.6); g.beginPath(); g.arc(p.x, p.y, 13, 0, TAU); g.stroke()
          g.lineWidth = 3.5; g.beginPath(); g.arc(p.x, p.y, 13, -PI / 2, -PI / 2 + TAU * clamp(1 - dist / 2500, 0, 1)); g.stroke()
          g.beginPath(); g.arc(p.x, p.y, 1.8, 0, TAU); g.fill()
        }
      }
    }
    if (w.mode === 'ir') {
      const tg = w.seekerTarget
      const p = tg ? pointToScreen(tg.pos, cam) : dirToScreen(a.axis(FWD, new V3()), cam)
      setStroke(w.seeker === 2 ? RED : GREEN, w.seeker === 2 ? 2.2 : 1.6)
      g.beginPath(); g.arc(p.x, p.y, w.seeker === 2 ? 18 : 26, 0, TAU); g.stroke()
    }
    for (const m of s.threats) {
      const sp = pointToScreen(m.pos, cam)
      if (sp.front && sp.x > 0 && sp.x < W && sp.y > 0 && sp.y < H) { setStroke(RED, 2); g.beginPath(); g.arc(sp.x, sp.y, 9, 0, TAU); g.stroke(); line(sp.x - 5, sp.y - 5, sp.x + 5, sp.y + 5) }
    }
  }

  function ils(s, cx, cy, k) {
    if (!s.ils) return
    const { loc, gs } = s.ils
    setStroke('#ff7cf5', 1.8)
    line(cx + clamp(loc, -1, 1) * k, cy - k, cx + clamp(loc, -1, 1) * k, cy + k)
    line(cx - k, cy + clamp(gs, -1, 1) * k, cx + k, cy + clamp(gs, -1, 1) * k)
    setStroke('rgba(255,124,245,.5)', 1)
    for (const d of [-1, -.5, .5, 1]) { g.beginPath(); g.arc(cx + d * k, cy + k + 8, 2.2, 0, TAU); g.stroke(); g.beginPath(); g.arc(cx + k + 8, cy + d * k, 2.2, 0, TAU); g.stroke() }
    text('ILS ' + fmt.dist(s.ils.dist) + '  ' + s.ils.advice, cx, cy - k - 14, 12, 'center', '#ffa3f8')
  }

  function warnings(s, a, y) {
    const warn = []
    if (s.warn.pullUp) warn.push(['PULL UP', RED])
    if (s.warn.stall) warn.push(['STALL', RED])
    if (s.warn.deployFlares) warn.push([a.flareCD > 0 ? 'FLARES RELOADING' : Input.touch ? 'DEPLOY FLARES — FLR' : 'DEPLOY FLARES — F', RED])
    if (s.warn.missile) warn.push(['MISSILE', RED])
    else if (s.warn.locked) warn.push(['LOCK', AMBER])
    if (s.warn.gear) warn.push(['GEAR', AMBER])
    if (s.warn.bingo) warn.push(['BINGO FUEL', AMBER])
    if (a.fire > 0) warn.push(['ENGINE FIRE', RED])
    if (a.gLoad > a.spec.gMax) warn.push(['OVER-G', RED])
    const blink = (performance.now() / 280 | 0) % 2
    warn.forEach(([t, c], i) => {
      if (!blink && c === RED) return
      font(16, 800); const w = g.measureText(t).width + 18
      g.fillStyle = c === RED ? 'rgba(90,0,0,.55)' : 'rgba(70,45,0,.5)'; g.fillRect(W / 2 - w / 2, y + i * 26 - 17, w, 23)
      text(t, W / 2, y + i * 26, 16, 'center', c)
    })
  }

  function drawRadar(s, a) {
    const R = mob ? 36 : 74, x = mob ? 14 + R + sl : W - R - 16, y = mob ? 76 + R : H - R - 16
    g.fillStyle = 'rgba(4,16,12,.62)'; g.beginPath(); g.arc(x, y, R, 0, TAU); g.fill()
    g.strokeStyle = 'rgba(125,255,162,.35)'; g.lineWidth = 1
    g.beginPath(); g.arc(x, y, R, 0, TAU); g.stroke(); g.beginPath(); g.arc(x, y, R / 2, 0, TAU); g.stroke()
    line(x, y - R, x, y + R); line(x - R, y, x + R, y)
    const sw = performance.now() / 1000 * 2.2 % TAU
    g.strokeStyle = 'rgba(125,255,162,.5)'; line(x, y, x + cos(sw) * R, y + sin(sw) * R)
    const range = s.radarRange, hd = a.heading, c = cos(hd), sn = sin(hd)
    const plot = (p, col, size, square) => {
      const dx = p.x - a.pos.x, dz = p.z - a.pos.z
      const rx = dx * c - dz * sn, rz = dx * sn + dz * c
      const px = x + rx / range * R, py = y + rz / range * R
      if (hypot(px - x, py - y) > R) return
      g.fillStyle = col
      if (square) g.fillRect(px - 4, py - 4, 8, 8); else { g.beginPath(); g.arc(px, py, size, 0, TAU); g.fill() }
    }
    plot(v1.set(0, 0, 0), CYAN, 0, true)
    for (const t of s.contacts) if (!t.crashed) plot(t.pos, t === s.locked ? AMBER : GREEN, 3.5)
    for (const m of s.threats) plot(m.pos, RED, 2.5)
    g.fillStyle = GREEN; g.beginPath(); g.moveTo(x, y - 6); g.lineTo(x - 4, y + 4); g.lineTo(x + 4, y + 4); g.fill()
    text(fmt.dist(range), x, y + R - 6, 10, 'center', 'rgba(125,255,162,.8)')
  }

  function drawVignette(a) {
    if (!a) return
    const k = a.blackout || 0, red = a.gLoad < -2.5 ? smooth(2.5, 4, -a.gLoad) : 0
    if (k > .02) {
      const gr = g.createRadialGradient(W / 2, H / 2, min(W, H) * (.72 - k * .42), W / 2, H / 2, max(W, H) * .8)
      gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${min(.92, k * 1.05)})`)
      g.fillStyle = gr; g.fillRect(0, 0, W, H)
      if (k > .96) { g.fillStyle = `rgba(0,0,0,${(k - .96) * 20})`; g.fillRect(0, 0, W, H) }
    }
    if (red > 0) { g.fillStyle = `rgba(140,0,0,${red * .3})`; g.fillRect(0, 0, W, H) }
    if (a.hitFlash > 0) { g.fillStyle = `rgba(255,60,30,${a.hitFlash * .18})`; g.fillRect(0, 0, W, H); a.hitFlash = max(0, a.hitFlash - .05) }
  }

  function draw(dt, s) {
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, W, H)
    const a = s.player, cam = s.camera
    for (let i = msgs.length - 1; i >= 0; i--) { msgs[i].t -= dt; if (msgs[i].t <= 0) msgs.splice(i, 1) }
    if (!a) return
    if (!visible) return drawVignette(a)
    // Touch devices (phones and tablets) use the compact HUD that leaves room for the on-screen controls.
    mob = Input.touch
    g.lineCap = 'round'; g.lineJoin = 'round'
    const cockpit = s.view === 'cockpit'
    let anchor = { x: W / 2, y: H / 2 }
    if (cockpit) { const r = cockpitHUD(s, a, cam); if (r) anchor = { x: r.bore.x, y: r.bore.y + 3 * r.ppd } }
    else externalHUD(s, a, cam)
    glowOn(cockpit ? GLOW : 'rgba(0,0,0,.6)', cockpit ? 5 : 3)
    targets(s, a, cam)
    // ILS needles belong to the pilot's view (centred on the nose); in flyby / orbit views the screen
    // centre is unrelated to the jet, so only the ILS distance and advice are shown, under the compass.
    if (cockpit || s.view === 'chase') ils(s, anchor.x, anchor.y, cockpit ? 70 : 64)
    else if (s.ils) text('ILS ' + fmt.dist(s.ils.dist) + '  ' + s.ils.advice, W / 2, mob ? 92 : 78, 12, 'center', '#ffa3f8')
    glowOff()
    warnings(s, a, mob ? H * .3 : H * .22)
    // Short frames (small portal iframes): the stack grows upward so it never covers the bottom panels.
    const small = !mob && H < 620, lh = small ? 24 : 28
    let my = mob ? H / 2 - 60 : cockpit ? H * .12 : small ? min(H * .72, H - 150 - (msgs.length - 1) * lh) : H * .72
    for (const m of msgs) {
      g.globalAlpha = min(1, m.t * 1.5)
      const fs = small ? 13 : 15; font(fs, 700); const w = g.measureText(m.text).width + 22
      g.fillStyle = 'rgba(4,12,20,.55)'; g.beginPath(); g.roundRect(W / 2 - w / 2, my - fs - 2, w, fs + 9, 6); g.fill()
      text(m.text, W / 2, my, fs, 'center', m.color === '#59ff8a' ? WHITE : m.color)
      my += lh
    }
    g.globalAlpha = 1
    if (s.banner) { const y = mob ? 68 : H < 620 ? 62 : 30; text(s.banner.title, W / 2, y, mob ? 15 : 17, 'center', '#ffc24a'); text(s.banner.sub, W / 2, y + 17, 12, 'center', WHITE) }
    drawRadar(s, a)
    if (s.fps) text(round(s.fps) + ' FPS', mob ? W / 2 : 14, mob ? H - 8 : 20, 12, mob ? 'center' : 'left', CYAN)
    drawVignette(a)
  }

  function clear() { if (g) { g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H) } msgs = [] }
  return { init, resize, draw, message, clear, set visible(v) { visible = v }, get visible() { return visible } }
})()
