// Synthesised jet audio (Web Audio). No samples are downloaded; every sound is generated so the
// build stays small. Layers follow how real fighter jets sound: compressor/fan whine that tracks
// spool speed, broadband combustion roar, exhaust blast, afterburner rumble and crackle, airflow
// noise that rises with dynamic pressure, buffet, runway rumble, tyre chirp, gear hydraulics and
// cockpit warning tones. External sources are spatialised with Doppler shift.
'use strict'
const Sound = (() => {
  let ctx = null, master, comp, buffers = {}, eng = null, warn = null, gun = null, enemies = new Map(), muted = false, inCockpit = false
  const P = (p, v, tc = .05) => p.setTargetAtTime(v, ctx.currentTime, tc)

  // Noise buffers loop seamlessly: the tail is cross-faded into the head (an abrupt jump at the
  // loop point - large for brown noise - clicked every few seconds).
  function noiseBuffer(kind, seconds = 3) {
    const len = floor(ctx.sampleRate * seconds), X = floor(ctx.sampleRate * .25), raw = new Float32Array(len + X)
    let last = 0, b0 = 0, b1 = 0, b2 = 0, pop = 0, popK = 0
    for (let i = 0; i < len + X; i++) {
      const w = Math.random() * 2 - 1
      if (kind === 'white') raw[i] = w
      else if (kind === 'pink') { b0 = .99765 * b0 + w * .099046; b1 = .963 * b1 + w * .2965164; b2 = .57 * b2 + w * 1.0526913; raw[i] = (b0 + b1 + b2 + w * .1848) * .2 }
      else if (kind === 'brown') { last = (last + .02 * w) / 1.02; raw[i] = last * 3.5 }
      else if (kind === 'crackle') {
        // Jet crackle: dense short bursts of noise (each ~0.5-2 ms, decaying), not single-sample spikes.
        if (Math.random() < .0035) { pop = (.35 + Math.random() * .65) * (Math.random() < .5 ? -1 : 1); popK = Math.exp(-1 / (ctx.sampleRate * (.0004 + Math.random() * .0012))) }
        raw[i] = pop * (.5 + .5 * w) + w * .03; pop *= popK
      } else if (kind === 'tear') {
        // Exhaust roughness: noise with a fast-wandering (~40 Hz) random envelope - the rough "tearing"
        // of afterburner noise from behind, without any impulses (impulses were heard as ticking).
        b0 += ((Math.random() < .5 ? 0 : 1) - b0) * .006; b1 += (b0 - b1) * .006
        raw[i] = w * (.35 + 1.3 * b1)
      }
    }
    const b = ctx.createBuffer(1, len, ctx.sampleRate), d = b.getChannelData(0)
    for (let i = 0; i < len; i++) d[i] = i < X ? raw[len + i] * (1 - i / X) + raw[i] * (i / X) : raw[i]
    return b
  }
  function loop(buffer, rate = 1) { const s = ctx.createBufferSource(); s.buffer = buffer; s.loop = true; s.playbackRate.value = rate; s.loopStart = Math.random(); s.start(0, Math.random() * buffer.duration); return s }
  function filter(type, f, q = .7) { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n }
  function gain(v = 0) { const g = ctx.createGain(); g.gain.value = v; return g }
  function osc(type, f) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o }
  function chain(...nodes) { for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]); return nodes.at(-1) }

  function makePanner(ref) {
    const p = ctx.createPanner()
    // Equal-power panning: Chrome's HRTF panner swaps ear filters as a fast source moves, which was
    // heard as a stream of ticks behind a receding jet (striped spectrum after every flyby).
    p.panningModel = 'equalpower'; p.distanceModel = 'inverse'
    p.refDistance = ref; p.rolloffFactor = ref >= 100 ? .8 : 1; p.maxDistance = 40000
    return p
  }
  // Ground reflection: an image source below the ground (second delay + panner). Interference
  // between the direct and reflected sound gives the sweeping 'phasing' of a real flyby.
  function addReflection(node, dest) {
    node.rGain = gain(.28); node.rF = filter('lowpass', 1800, .5); node.delay2 = ctx.createDelay(MAXD); node.pan2 = makePanner(40)
    chain(node.absorb, node.rF, node.rGain, node.delay2, node.pan2, dest)
  }
  let camRef = null, lastView = null, camJump = false, echo = null, echoIn = null, echoOut = null
  // Send level into the echo: falls with distance far more slowly than the direct sound.
  const echoLevel = d => 1 / (1 + d / 1500)
  const prevCam = new V3()
  const SOUND = 343, LEAD = .12
  // Delay automation: the delay glides toward the distance-based value with setTargetAtTime, which
  // always continues from the value actually playing (no jump = no click), with the target led by
  // the closing speed so the glide tracks a moving source without lag. Re-planning a ramp from an
  // estimated value each frame (the old way) left tiny steps in the delay: ~9 clicks/s in flybys.
  const TC = .08
  // Propagation delay for a distance: exact (d / c) up to 2 km, then growing ever more slowly towards
  // ~10 s. A hard cap (the old 7.5 s, ~2.6 km) froze the Doppler shift beyond it, so the pitch jumped by
  // ~70% the moment a jet crossed 2.6 km; with a smooth knee the pitch eases instead.
  const MAXD = 10.2
  const delayFor = d => (d < 2000 ? d : 2000 + 1400 * Math.tanh((d - 2000) / 1400)) / SOUND
  const delaySlope = d => d < 2000 ? 1 : 1 - Math.tanh((d - 2000) / 1400) ** 2
  function trackDelay(node, key, param, target, slope, hard, t) {
    const st = node[key] || (node[key] = {})
    if (hard || st.cur == null) { param.cancelScheduledValues(t); param.setValueAtTime(target, t); st.cur = st.tgt = target; st.t = t; return }
    st.cur += (st.tgt - st.cur) * (1 - Math.exp(-max(0, t - st.t) / TC))
    // Delay may shrink at most ~0.9 s per second (a source closing near the speed of sound).
    st.tgt = max(clamp(target + slope * TC, .0005, MAXD - .1), st.cur - .9 * TC); st.t = t
    param.setTargetAtTime(st.tgt, t, TC)
  }
  // Physical propagation: delay = distance / c. Changing the delay continuously produces the
  // correct Doppler shift; a source approaching faster than sound is silent until it passes.
  function propagate(node, src, cam, dt, snap) {
    const t = ctx.currentTime, rel = _v1.copy(src.pos).sub(cam.position), d = rel.length() || 1
    snap = snap || camJump
    const vr = node.lastD == null || snap ? 0 : (d - node.lastD) / max(dt, 1e-3)
    node.vr = (node.vr || 0) * .8 + (isFinite(vr) ? vr : 0) * .2
    const target = delayFor(d), hard = snap || node.lastD == null
    trackDelay(node, 'dl1', node.delay.delayTime, target, node.vr * delaySlope(d) / SOUND, hard, t)
    node.lastD = d
    if (node.delay2) {
      const gy = World.surfaceAt(cam.position.x, cam.position.z)
      const ry = 2 * gy - src.pos.y, d2 = Math.hypot(src.pos.x - cam.position.x, ry - cam.position.y, src.pos.z - cam.position.z)
      const t2 = delayFor(d2), h2 = hard || !node.dl2
      const vr2 = h2 || node.lastD2 == null ? 0 : (d2 - node.lastD2) / max(dt, 1e-3); node.vr2 = (node.vr2 || 0) * .8 + (isFinite(vr2) ? vr2 : 0) * .2; node.lastD2 = d2
      trackDelay(node, 'dl2', node.delay2.delayTime, t2, node.vr2 * delaySlope(d2) / SOUND, h2, t)
      const p2 = node.pan2
      if (p2.positionX) { p2.positionX.setTargetAtTime(src.pos.x, t, .02); p2.positionY.setTargetAtTime(ry, t, .02); p2.positionZ.setTargetAtTime(src.pos.z, t, .02) }
      // Reflection fades when the source is high above (grazing angle gets steep, ground absorbs).
      P(node.rGain.gain, .28 * clamp(1 - (src.pos.y - gy) / 900, .15, 1), .1)
    }
    const p = node.pan
    if (p.positionX) { p.positionX.setTargetAtTime(src.pos.x, t, .02); p.positionY.setTargetAtTime(src.pos.y, t, .02); p.positionZ.setTargetAtTime(src.pos.z, t, .02) }
    // Directivity relative to the source's nose.
    const fwd = src.axis(FWD, _v2), cosA = -fwd.dot(rel) / d
    const tailAng = acos(clamp(-cosA, -1, 1))
    // Measured fighter-jet directivity: jet mixing noise (the roar) peaks ~125-150 deg from the nose and is
    // ~18 dB weaker straight ahead; ahead of the jet you mostly hear the inlet whine and shock hiss.
    // 'peak' is the narrow thunder lobe (~140 deg) that arrives just after the jet has gone by.
    const aft = .12 + .88 * exp(-pow((tailAng - .7) / .75, 2)), front = .35 + .65 * pow(max(0, cosA), 2)
    const peak = exp(-pow((tailAng - .72) / .42, 2)), shock = .3 + .7 * smooth(-.5, .7, cosA)
    node.aftK = aft
    // Atmospheric turbulence: the level wavers (two random drifts, ~0.4 and ~3 Hz), more with distance.
    // This is the 'rolling' of a jet heard from afar and of the rumble after a pass.
    const sq = Math.sqrt(max(dt, 1e-3))
    node.tu1 = clamp((node.tu1 || 0) * exp(-dt * 2.5) + (Math.random() - .5) * sq * 3.2, -1.6, 1.6)
    node.tu2 = clamp((node.tu2 || 0) * exp(-dt * 18) + (Math.random() - .5) * sq * 7, -1.6, 1.6)
    const turb = exp((node.tu1 + .45 * node.tu2) * .42 * smooth(120, 2500, d))
    P(node.absorb.frequency, clamp(19000 / (1 + d / 900), 700, 19000), .05)
    // Supersonic approach: no sound reaches the listener until the shock passes.
    const silent = 1 - smooth(.93, 1.02, -node.vr / SOUND)
    if (src.mach > 1.02 && node.vr < -50) node.boomArmed = true
    if (node.boomArmed && node.vr > 0) { node.boomArmed = false; if (d < 6000) fx.boom(d, src.spec.length / 15) }
    return { d, aft, front, peak, shock, turb, silent }
  }

  // Soft clipper: drives the sub-bass roar into harmonics a phone or laptop speaker can reproduce,
  // so the thunder is felt even where 40-80 Hz is inaudible.
  let shaperCurve = null
  function shaper() {
    if (!shaperCurve) { shaperCurve = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 511.5 - 1; shaperCurve[i] = Math.tanh(x * 3.2) / Math.tanh(3.2) } }
    const w = ctx.createWaveShaper(); w.curve = shaperCurve; w.oversample = 'none'; return w
  }
  // Echo of the surroundings: a decaying tail plus rolls (reflections off hills arriving late and
  // smeared). Long and rolling in mountains and canyons, short over open sea.
  function makeIR(tau, rolls, len) {
    const n = Math.floor(ctx.sampleRate * len), ir = ctx.createBuffer(2, n, ctx.sampleRate)
    const bumps = []; for (let k = 0; k < rolls; k++) bumps.push([.35 + Math.random() * (len * .55), .12 + Math.random() * .35, .5 + Math.random() * .9])
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c); let lp = 0
      for (let i = 0; i < n; i++) {
        const t = i / ctx.sampleRate; lp += (Math.random() * 2 - 1 - lp) * .15
        let env = Math.exp(-t / tau) * (t < .08 ? t / .08 : 1)
        for (const [bt, bw, ba] of bumps) env += ba * Math.exp(-t / (tau * 1.6)) * Math.exp(-pow((t - bt - c * .03) / bw, 2))
        d[i] = lp * env * .9
      }
    }
    return ir
  }
  function setTerrain(map) {
    if (!ctx || !echo) return
    // Kept short (reverb cost grows with its length and competes with the game for the CPU); the
    // rolls carry the rolling character within it.
    const [tau, rolls, len] = [[1.15, 5, 3.4], [1.35, 6, 3.4], [.7, 1, 2.4], [1, 3, 3]][map] || [1, 3, 3]
    echo.buffer = makeIR(tau, rolls, len)
  }

  function init() {
    if (ctx) { if (ctx.state === 'suspended' && !muted) ctx.resume(); return }
    ctx = new (window.AudioContext || window.webkitAudioContext)()
    comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = .004; comp.release.value = .25
    master = gain(save.volume); master.connect(comp); comp.connect(ctx.destination)
    for (const k of ['white', 'pink', 'brown', 'crackle', 'tear']) buffers[k] = noiseBuffer(k)
    const len = ctx.sampleRate * 3.6, ir = ctx.createBuffer(2, len, ctx.sampleRate)
    for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let lp = 0; for (let i = 0; i < len; i++) { const t = i / ctx.sampleRate; lp += (Math.random() * 2 - 1 - lp) * .18; d[i] = lp * Math.exp(-t / 1.05) * (t < .06 ? t / .06 : 1) * (1 + .6 * Math.exp(-pow((t - .35) / .08, 2))) } }
    echo = ctx.createConvolver(); echo.buffer = ir; echoIn = gain(1); echoOut = gain(1.6); chain(echoIn, filter('lowpass', 2200, .5), echo, echoOut, master)
  }

  // Player engine + airframe sound graph.
  function buildEngine(spec) {
    stopEngine()
    const twin = spec.engines === 2, e = { spec, nodes: [] }
    const white = loop(buffers.white), pink = loop(buffers.pink, .9), brown = loop(buffers.brown), crackle = loop(buffers.tear)
    e.nodes.push(white, pink, brown, crackle)
    // Two radiators: inlet (fan/compressor whine, forward) and exhaust (jet noise, aft).
    e.out = gain(1); e.out.connect(master)
    e.front = gain(1); e.aft = gain(1); e.bus = e.aft
    // Cockpit path: muffled through the canopy and airframe.
    e.view = filter('lowpass', 1300, .5); e.cock = gain(0); e.front.connect(e.view); e.aft.connect(e.view); chain(e.view, e.cock, e.out)
    // External path: directivity -> air absorption -> propagation delay (Doppler) -> 3D panner.
    e.gF = gain(1); e.gA = gain(1); e.front.connect(e.gF); e.aft.connect(e.gA)
    e.absorb = filter('lowpass', 18000, .5); e.gF.connect(e.absorb); e.gA.connect(e.absorb)
    e.delay = ctx.createDelay(MAXD); e.pan = makePanner(110); e.ext = gain(0)
    chain(e.absorb, e.delay, e.pan, e.ext, e.out)
    e.echo = gain(0); e.delay.connect(e.echo); e.echo.connect(echoIn)
    addReflection(e, e.ext)
    // Thunder: deep roar driven into harmonics, plus the tearing crackle, both in the narrow lobe
    // behind the jet (gT), so they burst in just after it passes. Shock hiss (gS) radiates forward.
    e.gT = gain(0); e.gT.connect(e.absorb); e.gS = gain(0); e.gS.connect(e.absorb)
    e.thF = filter('lowpass', 110, .8); e.thD = gain(0); e.thO = filter('lowpass', 900, .5); e.th = gain(0)
    chain(brown, e.thF, e.thD, shaper(), e.thO, e.th, e.gT)
    e.crkX = gain(0); e.crkXF = filter('bandpass', 1600, .5); chain(crackle, e.crkXF, e.crkX, e.gT)
    e.bbF = filter('bandpass', 2200, 1.1); e.bb = gain(0); chain(white, e.bbF, e.bb, e.gS)
    e.airExt = gain(0); e.airExt.connect(e.absorb)
    e.lastD = null; e.vr = 0; e.boomArmed = false
    // Combustion roar: deep, broadband.
    e.roarF = filter('lowpass', 300, .5); e.roar = gain(0); chain(brown, e.roarF, e.roar, e.bus)
    e.roar2F = filter('lowpass', 900, .3); e.roar2 = gain(0); chain(pink, e.roar2F, e.roar2, e.bus)
    // Exhaust blast: mid-band jet noise.
    e.blastF = filter('bandpass', 600, .55); e.blast = gain(0); chain(white, e.blastF, e.blast, e.bus)
    // Turbine/compressor whine; two slightly detuned spools on twin-engine jets produce beating.
    e.whine = gain(0); e.whineF = filter('bandpass', 2500, 2.5); chain(e.whineF, e.whine, e.front)
    e.spools = [osc('sine', 1800), osc('triangle', 3600), osc('sine', 7100)]
    if (twin) e.spools.push(osc('sine', 1800 * 1.007))
    const sg = [.6, .25, .12, .55]
    e.spools.forEach((o, i) => { const g = gain(sg[i]); o.connect(g); g.connect(e.whineF) })
    // Low fan buzz.
    e.buzzO = osc('sawtooth', 70); e.buzzF = filter('lowpass', 260, 1); e.buzz = gain(0); chain(e.buzzO, e.buzzF, e.buzz, e.front)
    // Afterburner: heavy low rumble + crackle.
    e.abF = filter('lowpass', 220, .6); e.ab = gain(0); chain(brown, e.abF, e.ab, e.bus)
    e.ab2F = filter('bandpass', 140, .8); e.ab2 = gain(0); chain(pink, e.ab2F, e.ab2, e.bus)
    e.crF = filter('highpass', 900, .5); e.cr = gain(0); chain(crackle, e.crF, e.cr, e.bus)
    // Airflow: rushing air and canopy hiss.
    e.windF = filter('bandpass', 500, .45); e.wind = gain(0); chain(white, e.windF, e.wind); e.windC = gain(0); e.wind.connect(e.windC); e.windC.connect(e.out); e.wind.connect(e.airExt)
    e.hissF = filter('highpass', 3200, .4); e.hiss = gain(0); chain(white, e.hissF, e.hiss, e.windC)
    // Buffet and runway rumble.
    e.buffF = filter('lowpass', 55, 1.2); e.buff = gain(0); chain(brown, e.buffF, e.buff, e.windC)
    e.rumF = filter('lowpass', 140, .9); e.rum = gain(0); chain(brown, e.rumF, e.rum, e.windC)
    e.seam = 0
    eng = e
    buildWarnings()
  }
  function stopEngine() {
    if (!eng) return
    for (const n of eng.nodes) try { n.stop() } catch (e) { }
    for (const o of eng.spools) try { o.stop() } catch (e) { }
    try { eng.buzzO.stop() } catch (e) { }
    eng.out.disconnect(); if (eng.echo) eng.echo.disconnect(); eng = null
    stopWarnings(); stopGun()
  }

  // Cockpit warning tones.
  function buildWarnings() {
    stopWarnings()
    const w = {}
    const tone = (type, f) => { const o = osc(type, f), g = gain(0); o.connect(g); g.connect(master); return { o, g } }
    w.stall = tone('square', 1050); w.stall.f = filter('lowpass', 2500); w.stall.g.disconnect(); chain(w.stall.g, w.stall.f, master)
    w.mlw = tone('square', 1450)
    w.lock = tone('sine', 1020)
    w.rwr = tone('square', 2400)
    w.pull = tone('triangle', 820)
    w.fuel = tone('sine', 620)
    // IR seeker growl: tone amplitude-modulated by low-passed noise.
    w.growl = tone('triangle', 760)
    const mod = loop(buffers.white), mf = filter('lowpass', 38, .7), mg = gain(.0)
    chain(mod, mf, mg); mg.connect(w.growl.g.gain); w.growlMod = mg; w.growlSrc = mod
    warn = w
  }
  function stopWarnings() {
    if (!warn) return
    for (const k in warn) { const t = warn[k]; if (t && t.o) { try { t.o.stop() } catch (e) { } t.g.disconnect() } }
    try { warn.growlSrc.stop() } catch (e) { }
    warn = null
  }
  const beep = (t, rate, duty) => (t * rate) % 1 < duty ? 1 : 0

  // Gun: rate-of-fire buzz plus mechanical noise.
  function startGun(rate) {
    if (gun) return
    const g = {}
    g.o = osc('sawtooth', rate); g.f = filter('lowpass', 1400, 1.5); g.g = gain(0)
    g.n = loop(buffers.white); g.nf = filter('bandpass', 1100, .8); g.ng = gain(0)
    g.lfo = osc('square', rate); g.lg = gain(.5); chain(g.lfo, g.lg); g.lg.connect(g.ng.gain)
    chain(g.o, g.f, g.g, master); chain(g.n, g.nf, g.ng, master)
    P(g.g.gain, .5 * (rate > 60 ? .7 : 1), .02); P(g.ng.gain, .55, .02)
    gun = g
  }
  function stopGun() {
    if (!gun) return
    const g = gun; gun = null
    P(g.g.gain, 0, .03); P(g.ng.gain, 0, .03)
    setTimeout(() => { for (const n of [g.o, g.n, g.lfo]) try { n.stop() } catch (e) { } }, 300)
  }

  // One-shot effects.
  function burst({ kind = 'white', dur = 1, f0 = 2000, f1 = 80, q = .7, type = 'lowpass', vol = 1, delay = 0, to = master }) {
    if (!ctx) return
    const s = ctx.createBufferSource(); s.buffer = buffers[kind]
    const fl = filter(type, f0, q), g = gain(0), t = ctx.currentTime + delay
    chain(s, fl, g, to)
    fl.frequency.setValueAtTime(f0, t); fl.frequency.exponentialRampToValueAtTime(max(20, f1), t + dur)
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .01); g.gain.exponentialRampToValueAtTime(.0008, t + dur)
    s.start(t, Math.random() * 1.5, dur + .05)
  }
  function thump(f = 60, dur = .4, vol = 1, delay = 0) {
    if (!ctx) return
    const o = ctx.createOscillator(), g = gain(0), t = ctx.currentTime + delay
    o.frequency.setValueAtTime(f * 1.8, t); o.frequency.exponentialRampToValueAtTime(f * .6, t + dur)
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur)
    chain(o, g, master); o.start(t); o.stop(t + dur + .05)
  }

  const fx = {
    abLight() { burst({ kind: 'brown', dur: .9, f0: 400, f1: 60, vol: 1.6 }); thump(45, .5, .6) },
    touchdown(vy, speed) {
      const k = clamp(-vy / 4, .15, 1.2)
      burst({ kind: 'white', dur: .35, f0: 2200, f1: 1400, q: 3, type: 'bandpass', vol: .8 * k })
      burst({ kind: 'white', dur: .25, f0: 1700, f1: 1100, q: 4, type: 'bandpass', vol: .5 * k, delay: .08 })
      thump(55, .35, .9 * k)
    },
    gear(down) {
      if (!ctx) return
      const o = osc('sawtooth', 150), f = filter('bandpass', 420, 2), g = gain(0), t = ctx.currentTime
      chain(o, f, g, master); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.07, t + .3); g.gain.setValueAtTime(.07, t + 3.6); g.gain.linearRampToValueAtTime(0, t + 4.2)
      o.frequency.setValueAtTime(150, t); o.frequency.linearRampToValueAtTime(175, t + 4)
      o.stop(t + 4.3)
      burst({ kind: 'brown', dur: .25, f0: 600, f1: 90, vol: .7, delay: .1 })
    },
    gearLock() { thump(80, .18, .8); burst({ kind: 'white', dur: .08, f0: 3000, f1: 1200, type: 'bandpass', q: 2, vol: .4 }) },
    missile() { burst({ kind: 'white', dur: 1.6, f0: 6000, f1: 400, type: 'bandpass', q: .5, vol: 1.2 }); burst({ kind: 'brown', dur: 2.2, f0: 300, f1: 40, vol: 1.6 }) },
    // Countermeasure salvo: per cartridge a pyrotechnic crack, the dispenser's mechanical thunk
    // through the airframe, then the magnesium flare's ignition hiss fading as it falls away.
    flare() {
      for (let i = 0; i < 3; i++) {
        const d = i * .11 + Math.random() * .02
        burst({ kind: 'white', dur: .045, f0: 3200, f1: 1400, q: 1.2, type: 'bandpass', vol: .75, delay: d })
        thump(150, .07, .55, d); thump(62, .14, .4, d + .005)
        burst({ kind: 'pink', dur: .7, f0: 7000, f1: 2600, type: 'highpass', vol: .16, delay: d + .03 })
        burst({ kind: 'crackle', dur: .5, f0: 5000, f1: 1500, type: 'bandpass', vol: .1, delay: d + .05 })
      }
    },
    hit() { burst({ kind: 'white', dur: .18, f0: 2500, f1: 300, vol: 1.2 }); thump(110, .15, .6) },
    explosion(dist = 0, size = 1) {
      const d = max(1, dist), delay = min(2.5, d / 343), vol = clamp(size * 2.2 * 300 / (d + 300), .03, 2.2), lp = clamp(5000 * 400 / (d + 400), 250, 5000)
      // Sharp blast front, a deep body, then rolling rumble and crackling debris.
      burst({ kind: 'white', dur: .09, f0: min(9000, lp * 1.8), f1: 900, vol: vol * .9, delay })
      thump(46, .5, vol, delay); thump(28, 1.8, vol * .8, delay + .02)
      burst({ kind: 'brown', dur: 3.2 * size, f0: lp, f1: 35, vol: vol * .9, delay: delay + .03 })
      burst({ kind: 'pink', dur: 1.2, f0: lp, f1: 180, vol: vol * .45, delay: delay + .05 })
      burst({ kind: 'crackle', dur: 1.6 * size, f0: min(6000, lp), f1: 400, type: 'bandpass', vol: vol * .35, delay: delay + .25 })
    },
    boom(dist = 500, size = 1) {
      // N-wave: two sharp pressure jumps ~0.1-0.2 s apart, followed by rumble.
      const vol = clamp(size * 2.5 * 800 / (dist + 800), .2, 2.4)
      thump(32, .5, vol); thump(30, .5, vol * .9, .14)
      burst({ kind: 'brown', dur: 1.6, f0: 900, f1: 40, vol: vol * .8 })
      burst({ kind: 'white', dur: .12, f0: 4000, f1: 600, vol: vol * .5 }); burst({ kind: 'white', dur: .12, f0: 4000, f1: 600, vol: vol * .45, delay: .14 })
    },
    click() { burst({ kind: 'white', dur: .04, f0: 3500, f1: 2500, type: 'bandpass', q: 3, vol: .25 }) },
    beep(f = 900, d = .12) { if (!ctx) return; const o = osc('sine', f), g = gain(0), t = ctx.currentTime; chain(o, g, master); g.gain.setValueAtTime(.18, t); g.gain.setValueAtTime(0, t + d); o.stop(t + d + .02) }
  }

  // Per-frame update for the player's aircraft and cockpit warnings.
  function update(dt, a, view, w) {
    if (!ctx || !eng) return
    const t = ctx.currentTime
    inCockpit = view === 'cockpit'
    // Mix between the cockpit path and the external 3D path.
    if (camRef) {
      const snap = view !== lastView; lastView = view
      const pr = propagate(eng, a, camRef, dt, snap); eng.camD = pr.d
      const ext = inCockpit ? 0 : 1.7 * pr.silent * pr.turb
      if (snap || camJump) { eng.ext.gain.cancelScheduledValues(t); eng.ext.gain.setValueAtTime(0, t); eng.ext.gain.setTargetAtTime(ext, t + .05, .08) }
      else P(eng.ext.gain, ext, .05)
      P(eng.cock.gain, inCockpit ? 1 : 0, .05); P(eng.windC.gain, inCockpit ? 1 : 0, .05)
      P(eng.gF.gain, pr.front, .05); P(eng.gA.gain, pr.aft, .05); P(eng.gT.gain, pr.peak, .05); P(eng.gS.gain, pr.shock, .05)
      const nT = clamp((a.rpm - .6) / .4, 0, 1)
      P(eng.thD.gain, 2.2 + 2.5 * nT + 3 * a.ab, .1)
      P(eng.th.gain, inCockpit ? 0 : (.12 + .5 * nT * nT + .55 * a.ab) * pr.silent, .05)
      P(eng.crkX.gain, inCockpit ? 0 : (smooth(.85, 1, a.rpm) * .2 + a.ab * .45) * pr.silent, .05)
      P(eng.bb.gain, inCockpit ? 0 : (.05 * nT * nT + .08 * a.ab) * pr.silent, .05)
      noteThunder(pr, (.3 + .7 * nT * nT + .6 * a.ab) * (inCockpit ? 0 : 1))
      P(eng.airExt.gain, inCockpit ? 0 : .5, .05)
      P(eng.echo.gain, inCockpit ? 0 : .16 * echoLevel(pr.d) * pr.silent * (.25 + .75 * pr.aft), .25)
    }
    const rpm = a.rpm, n = clamp((rpm - .6) / .4, 0, 1), V = a.tas, q = a.qdyn, ab = a.ab
    const tone = a.spec.tone || 1
    // Spool frequencies follow rpm. External view from behind hears more roar; cockpit hears whine.
    const fWhine = (1150 + 2600 * rpm) * tone
    eng.spools[0].frequency.setTargetAtTime(fWhine, t, .08)
    eng.spools[1].frequency.setTargetAtTime(fWhine * 2.01, t, .08)
    eng.spools[2].frequency.setTargetAtTime(fWhine * 4.13 + 900, t, .08)
    if (eng.spools[3]) eng.spools[3].frequency.setTargetAtTime(fWhine * 1.0065, t, .08)
    P(eng.whineF.frequency, fWhine * 1.2, .1)
    const thrustFrac = a.thrust / max(1, a.spec.totalAB * 1000)
    P(eng.whine.gain, (inCockpit ? .045 : .07) * (.35 + .9 * rpm) * (1 - .45 * n) * (a.health.engine > 0 ? 1 : .3))
    P(eng.roarF.frequency, 160 + 650 * n + 300 * ab)
    P(eng.roar.gain, (inCockpit ? .45 : .9) * (.12 + 1.1 * n * n))
    P(eng.roar2F.frequency, 500 + 1400 * n)
    P(eng.roar2.gain, (inCockpit ? .12 : .38) * n * n)
    P(eng.blastF.frequency, 380 + 900 * n + 400 * ab)
    P(eng.blast.gain, (inCockpit ? .05 : .28) * pow(thrustFrac, 1.3) * 2.2)
    eng.buzzO.frequency.setTargetAtTime(45 + 75 * rpm, t, .1)
    P(eng.buzz.gain, .05 * rpm * (inCockpit ? .6 : 1))
    // Afterburner flutter: a slow random drift (a new random gain every frame was a frame-rate rattle).
    eng.flut = (eng.flut || 0) * exp(-dt * 2) + (Math.random() - .5) * min(1, dt * 2) * 2.2
    P(eng.ab.gain, (inCockpit ? .9 : 2.1) * ab * (1 + clamp(eng.flut, -.5, .5) * .16), .25)
    P(eng.ab2.gain, (inCockpit ? .4 : 1.1) * ab, .05)
    P(eng.cr.gain, (inCockpit ? .08 : .5) * ab)
    // Air: wind roar grows with dynamic pressure; AoA and sideslip make it rougher.
    const air = clamp(pow(q / 45000, .65), 0, 1.4)
    P(eng.windF.frequency, 260 + V * 3.2 + abs(a.alpha) * 900)
    P(eng.wind.gain, (inCockpit ? .5 : .32) * air * (1 + abs(a.beta) * 4))
    P(eng.hiss.gain, (inCockpit ? .16 : .04) * air)
    P(eng.buff.gain, 2.4 * a.buffet + (a.gear > .5 ? .25 * clamp(q / 15000, 0, 1) : 0) + a.airbrake * .4 * clamp(q / 20000, 0, 1))
    // Runway rumble with expansion-joint thumps.
    const rolling = a.onGround ? clamp(a.groundSpeed / 50, 0, 1.3) : 0
    P(eng.rum.gain, rolling * (inCockpit ? 1.1 : .7))
    if (rolling > 0 && Base.onPavement(a.pos.x, a.pos.z)) {
      eng.seam += a.groundSpeed * dt
      if (eng.seam > 7.5) { eng.seam = 0; thump(70, .09, .25 * rolling * (inCockpit ? 1 : .55 / (1 + (eng.camD || 0) / 40))) }
    }
    P(eng.out.gain, muted ? 0 : 1, .05)

    // Warnings (cockpit tones).
    const wv = warn, on = (tn, v, tc = .008) => P(tn.g.gain, muted ? 0 : v, tc)
    on(wv.stall, w.stall ? .06 * beep(t, 6, .5) : 0)
    on(wv.mlw, w.missile ? .07 * beep(t, 9, .55) : 0)
    wv.mlw.o.frequency.setTargetAtTime(beep(t, 4.5, .5) ? 1450 : 1150, t, .005)
    on(wv.rwr, w.locked && !w.missile ? .035 * beep(t, 2.2, .7) * beep(t, 18, .5) : 0)
    on(wv.pull, w.pullUp ? .08 * beep(t, 2.5, .6) : 0)
    on(wv.fuel, w.bingo ? .05 * beep(t, .7, .25) : 0)
    on(wv.lock, w.radarLock ? .035 : 0, .02)
    // IR seeker: growl while searching on target, steady high tone when tracking.
    if (w.seeker) {
      wv.growl.o.frequency.setTargetAtTime(w.seeker > 1 ? 1180 : 760, t, .05)
      P(wv.growlMod.gain, w.seeker > 1 ? .01 : .09)
      on(wv.growl, w.seeker > 1 ? .07 : .02, .03)
    } else { on(wv.growl, 0, .03); P(wv.growlMod.gain, 0) }
  }

  // Positional audio for other aircraft: exhaust roar, afterburner rumble and turbine whine,
  // propagated with the same delay/Doppler/directivity model as the player's jet.
  function enemy(id, a, camPos, camVel, dt = 1 / 60) {
    if (!ctx || !camRef) return
    let s = enemies.get(id)
    if (!s) {
      s = { aftSrc: loop(buffers.pink), abSrc: loop(buffers.brown), wo: osc('sine', 2400) }
      s.f = filter('bandpass', 450, .55); s.g = gain(0); s.abF = filter('lowpass', 260, .6); s.abG = gain(0); s.wg = gain(0)
      s.gA = gain(1); s.gF = gain(1)
      chain(s.aftSrc, s.f, s.g, s.gA); chain(s.abSrc, s.abF, s.abG, s.gA); chain(s.wo, s.wg, s.gF)
      s.absorb = filter('lowpass', 18000, .5); s.delay = ctx.createDelay(MAXD); s.pan = makePanner(110); s.out = gain(1)
      s.gA.connect(s.absorb); s.gF.connect(s.absorb); chain(s.absorb, s.delay, s.pan, s.out, master)
      s.gT = gain(0); s.gT.connect(s.absorb); s.thF = filter('lowpass', 110, .8); s.thD = gain(3); s.thO = filter('lowpass', 900, .5); s.th = gain(0)
      chain(s.abSrc, s.thF, s.thD, shaper(), s.thO, s.th, s.gT)
      addReflection(s, s.out)
      s.echo = gain(0); s.delay.connect(s.echo); s.echo.connect(echoIn)
      enemies.set(id, s)
    }
    const pr = propagate(s, a, camRef, dt, false)
    P(s.f.frequency, 320 + 420 * a.ab + 260 * a.rpm)
    P(s.g.gain, a.crashed ? 0 : 1.5 * (.35 + a.rpm * a.rpm) * pr.silent)
    P(s.abG.gain, a.crashed ? 0 : 2.2 * a.ab * pr.silent)
    s.wo.frequency.setTargetAtTime(1150 + 2600 * a.rpm, ctx.currentTime, .05)
    P(s.wg.gain, a.crashed ? 0 : .05 * pr.silent)
    P(s.gA.gain, pr.aft); P(s.gF.gain, pr.front); P(s.gT.gain, pr.peak); P(s.out.gain, pr.turb)
    const nT = clamp((a.rpm - .6) / .4, 0, 1)
    P(s.thD.gain, 2.5 + 2.5 * nT + 3 * a.ab, .1); P(s.th.gain, a.crashed ? 0 : (.15 + .6 * nT * nT + .6 * a.ab) * pr.silent, .05)
    if (!a.crashed) noteThunder(pr, .3 + .7 * nT * nT + .6 * a.ab)
    P(s.echo.gain, a.crashed ? 0 : .13 * echoLevel(pr.d) * pr.silent * (.25 + .75 * pr.aft), .25)
  }
  // How hard the loudest jet's thunder is hitting the listener right now (0..1), for camera shake.
  let thunderLvl = 0, thunderT = 0
  function noteThunder(pr, power) {
    const t = ctx.currentTime; if (t - thunderT > .05) { thunderLvl *= exp(-(t - thunderT) * 4); thunderT = t }
    thunderLvl = max(thunderLvl, clamp(power * pr.peak * pr.silent * (1 - pr.d / 450), 0, 1))
  }
  function removeEnemy(id) {
    const s = enemies.get(id); if (!s) return
    try { s.aftSrc.stop(); s.abSrc.stop(); s.wo.stop() } catch (e) { }
    s.out.disconnect(); if (s.echo) s.echo.disconnect(); enemies.delete(id)
  }
  function listener(cam) {
    camRef = cam
    camJump = prevCam.distanceToSquared(cam.position) > 60 * 60; prevCam.copy(cam.position)
    if (!ctx) return
    const l = ctx.listener, t = ctx.currentTime, f = cam.getWorldDirection(_v1), u = _v2.set(0, 1, 0).applyQuaternion(cam.quaternion)
    if (l.positionX) {
      l.positionX.setTargetAtTime(cam.position.x, t, .02); l.positionY.setTargetAtTime(cam.position.y, t, .02); l.positionZ.setTargetAtTime(cam.position.z, t, .02)
      l.forwardX.setTargetAtTime(f.x, t, .02); l.forwardY.setTargetAtTime(f.y, t, .02); l.forwardZ.setTargetAtTime(f.z, t, .02)
      l.upX.setTargetAtTime(u.x, t, .02); l.upY.setTargetAtTime(u.y, t, .02); l.upZ.setTargetAtTime(u.z, t, .02)
    }
  }

  function silence() {
    if (!ctx) return
    stopGun()
    if (eng) P(eng.out.gain, 0, .05)
    if (warn) for (const k in warn) if (warn[k] && warn[k].g) P(warn[k].g.gain, 0, .02)
    for (const [id] of enemies) removeEnemy(id)
  }
  function setVolume(v) { if (master) P(master.gain, v, .05) }
  // Master fade for scene transitions (0 = silent).
  function fade(to, sec) { if (!master) return; const g = master.gain, t = ctx.currentTime; g.cancelScheduledValues(t); g.setValueAtTime(sec > 0 ? g.value : to, t); if (sec > 0) g.linearRampToValueAtTime(to, t + sec) }
  function setMuted(m) { muted = m; if (!ctx) return; if (m) ctx.suspend(); else ctx.resume() }
  function suspend() { if (ctx) ctx.suspend() }
  function resume() { if (ctx && !muted) ctx.resume() }

  return { get thunder() { return ctx && ctx.currentTime - thunderT < .3 ? thunderLvl : 0 }, setTerrain, get _eng() { return eng }, init, fade, buildEngine, stopEngine, update, startGun, stopGun, fx, enemy, removeEnemy, listener, silence, setVolume, setMuted, suspend, resume, get ctx() { return ctx }, get muted() { return muted } }
})()
