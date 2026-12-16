// Keyboard, gamepad and touch input mapped to flight controls.
'use strict'
const Input = (() => {
  const keys = {}, pressed = new Set()
  const axes = { pitch: 0, roll: 0, yaw: 0 }
  const state = { throttle: 0, brake: false, fire: false, look: { x: 0, y: 0 }, zoom: 0 }
  let detentHold = 0, touchStick = null, touchThrottle = null, gamepadActive = false, enabled = false
  let touch = matchMedia('(pointer:coarse)').matches

  const codeMap = {
    KeyW: 'push', ArrowUp: 'push', KeyS: 'pull', ArrowDown: 'pull', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
    KeyQ: 'yawL', KeyE: 'yawR', ShiftLeft: 'thrUp', ShiftRight: 'thrUp', Equal: 'thrUp', NumpadAdd: 'thrUp', PageUp: 'thrUp',
    KeyZ: 'thrDn', Minus: 'thrDn', NumpadSubtract: 'thrDn', PageDown: 'thrDn', KeyB: 'brake', Space: 'fire',
    KeyG: 'gear', KeyR: 'weapon', KeyT: 'lock', KeyF: 'flare', KeyC: 'camera', Escape: 'pause', KeyP: 'pause', KeyH: 'hud', KeyM: 'mute',
    KeyX: 'thrIdle', Tab: 'lock', KeyV: 'camera', KeyL: 'eject'
  }
  // Inside a portal iframe, Space / arrows / Page keys would scroll the host page: never let them.
  const SCROLL_KEYS = /^(Space|Arrow|Page|Home|End)/
  const typing = t => t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')
  addEventListener('keydown', e => {
    if (SCROLL_KEYS.test(e.code) && !typing(e.target) && !(e.code === 'Space' && !enabled && e.target && e.target.tagName === 'BUTTON')) e.preventDefault()
    const a = codeMap[e.code]; if (!a) return
    // In flight, game keys must never activate a focused page button (e.g. Space re-clicking Pause).
    if (enabled && (e.code === 'Space' || e.code === 'Enter' || e.code.startsWith('Arrow') || e.code === 'Tab' || (e.target && e.target.tagName === 'BUTTON'))) e.preventDefault()
    if (!keys[a]) pressed.add(a)
    keys[a] = true
  })
  addEventListener('keyup', e => { const a = codeMap[e.code]; if (a) keys[a] = false })
  addEventListener('blur', () => { for (const k in keys) keys[k] = false })
  // Mouse wheel / touch overscroll must not scroll the host page; real scroll areas still scroll.
  addEventListener('wheel', e => { let el = e.target; while (el && el !== document.body) { if (el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return; if (el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return; el = el.parentElement } e.preventDefault() }, { passive: false })
  addEventListener('contextmenu', e => { if (!typing(e.target)) e.preventDefault() })

  // Mouse: drag to look around; wheel to zoom the external camera.
  let drag = null
  addEventListener('pointerdown', e => { if (enabled && e.target.id === 'view') drag = { x: e.clientX, y: e.clientY } })
  addEventListener('pointermove', e => { if (drag) { state.look.x += (e.clientX - drag.x) * .005; state.look.y = clamp(state.look.y + (e.clientY - drag.y) * .005, -1.2, 1.2); drag.x = e.clientX; drag.y = e.clientY } })
  addEventListener('pointerup', () => drag = null)
  addEventListener('wheel', e => { if (enabled) state.zoom = clamp(state.zoom + sign(e.deltaY) * .1, -.6, 1.5) }, { passive: true })

  // Touch controls.
  function setupTouch() {
    const stick = $('#stick'), knob = $('#knob'), thr = $('#thrTrack'), thrKnob = $('#thrKnob')
    if (!stick) return
    stick.addEventListener('pointerdown', e => { e.preventDefault(); stick.setPointerCapture(e.pointerId); touchStick = { id: e.pointerId, r: stick.getBoundingClientRect() }; moveStick(e) })
    stick.addEventListener('pointermove', e => { if (touchStick && e.pointerId === touchStick.id) moveStick(e) })
    const endStick = () => { touchStick = null; knob.style.transform = ''; axes.touchPitch = axes.touchRoll = 0 }
    stick.addEventListener('lostpointercapture', endStick)
    function moveStick(e) {
      const r = touchStick.r, cx = r.left + r.width / 2, cy = r.top + r.height / 2, R = r.width / 2
      let dx = (e.clientX - cx) / R, dy = (e.clientY - cy) / R; const l = hypot(dx, dy); if (l > 1) { dx /= l; dy /= l }
      knob.style.transform = `translate(${dx * R * .55}px,${dy * R * .55}px)`
      axes.touchRoll = dx; axes.touchPitch = dy * (save.invertPitch ? -1 : 1)
    }
    thr.addEventListener('pointerdown', e => { e.preventDefault(); thr.setPointerCapture(e.pointerId); touchThrottle = e.pointerId; moveThr(e) })
    thr.addEventListener('pointermove', e => { if (touchThrottle === e.pointerId) moveThr(e) })
    thr.addEventListener('lostpointercapture', () => touchThrottle = null)
    function moveThr(e) { const r = thr.getBoundingClientRect(); state.throttle = clamp((r.bottom - e.clientY) / r.height * 1.15, 0, 1.15) }
    for (const b of document.querySelectorAll('[data-act]')) {
      const act = b.dataset.act
      b.addEventListener('pointerdown', e => { e.preventDefault(); b.setPointerCapture(e.pointerId); if (!keys[act]) pressed.add(act); keys[act] = true; b.classList.add('down') })
      b.addEventListener('lostpointercapture', () => { keys[act] = false; b.classList.remove('down') })
    }
  }

  function poll(dt) {
    // Gamepad.
    const pads = navigator.getGamepads ? navigator.getGamepads() : []
    let gp = null
    for (const p of pads) if (p && p.connected) { gp = p; break }
    let gPitch = 0, gRoll = 0, gYaw = 0
    if (gp) {
      const dz = v => abs(v) < .12 ? 0 : (v - sign(v) * .12) / .88
      gRoll = dz(gp.axes[0] || 0); gPitch = dz(gp.axes[1] || 0); gYaw = dz(gp.axes[2] || 0)
      const b = i => gp.buttons[i] && gp.buttons[i].pressed
      const map = { 0: 'fire', 1: 'flare', 2: 'weapon', 3: 'lock', 8: 'camera', 9: 'pause', 12: 'gear', 13: 'brake' }
      for (const i in map) { const a = map[i], on = b(+i); if (on && !keys['gp' + a]) pressed.add(a); keys['gp' + a] = on }
      if (b(4)) gYaw = -1; if (b(5)) gYaw = 1
      const rt = gp.buttons[7] ? gp.buttons[7].value : 0, lt = gp.buttons[6] ? gp.buttons[6].value : 0
      if (rt > .05 || lt > .05) state.throttle = clamp(state.throttle + (rt - lt) * dt * .7, 0, 1.15)
      if (gRoll || gPitch || gYaw || rt || lt) gamepadActive = true
      const lx = dz(gp.axes[2] || 0), ly = dz(gp.axes[3] || 0)
      if (lx || ly) { state.look.x += lx * dt * 2; state.look.y = clamp(state.look.y + ly * dt * 2, -1.2, 1.2); gYaw = 0 }
    }
    // Keyboard axes with ramp-in so taps give small corrections.
    const sens = save.sensitivity
    const kp = (keys.pull ? 1 : 0) - (keys.push ? 1 : 0), kr = (keys.right ? 1 : 0) - (keys.left ? 1 : 0), ky = (keys.yawR ? 1 : 0) - (keys.yawL ? 1 : 0)
    const ramp = (v, target) => approach(v, target, target === 0 ? 10 : 3.2 * sens, dt)
    axes.kPitch = ramp(axes.kPitch || 0, kp * (save.invertPitch ? -1 : 1))
    axes.kRoll = ramp(axes.kRoll || 0, kr); axes.kYaw = ramp(axes.kYaw || 0, ky)
    axes.pitch = clamp(axes.kPitch + gPitch * (save.invertPitch ? 1 : -1) * -1 + (axes.touchPitch || 0), -1, 1)
    axes.roll = clamp(axes.kRoll + gRoll + (axes.touchRoll || 0), -1, 1)
    axes.yaw = clamp(axes.kYaw + gYaw, -1, 1)
    // Throttle with a military-power detent before afterburner.
    if (keys.thrUp) {
      if (state.throttle < 1) { state.throttle = min(1, state.throttle + dt * .55); detentHold = 0 }
      else { detentHold += dt; if (detentHold > .35) state.throttle = min(1.15, state.throttle + dt * .6) }
    } else detentHold = 0
    if (keys.thrDn) state.throttle = max(0, state.throttle - dt * .6)
    if (take('thrIdle')) state.throttle = 0
    state.brake = !!(keys.brake || keys.gpbrake)
    state.fire = !!(keys.fire || keys.gpfire)
  }

  function take(action) { const had = pressed.has(action); pressed.delete(action); return had }
  function clearPressed() { pressed.clear() }
  function press(a) { pressed.add(a) }
  return { axes, state, keys, poll, take, press, clearPressed, setupTouch, get touch() { return touch }, setTouch(v) { touch = !!v }, set enabled(v) { enabled = v }, get gamepad() { return gamepadActive } }
})()
