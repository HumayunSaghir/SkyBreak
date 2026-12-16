// Six-degree-of-freedom flight model shared by the player and AI aircraft.
//
// Forces: thrust (altitude/Mach lapse, spool dynamics, afterburner), lift from angle of attack with
// a lift curve that peaks at the stall and falls off beyond it, parasitic drag with transonic wave
// drag rise, induced drag, gear/flap/airbrake drag, gravity and landing-gear ground forces.
// Rotation: control laws turn stick input into a commanded load factor / angle of attack (FBW
// aircraft) or a commanded AoA (mechanical aircraft). Control authority scales with dynamic pressure,
// so the aircraft is sluggish when slow and crisp at corner speed. Thrust vectoring adds authority.
'use strict'
const _v1 = new V3(), _v2 = new V3(), _v3 = new V3(), _q1 = new Q4(), _e = new T.Euler()
const FWD = new V3(0, 0, -1), UP = new V3(0, 1, 0), RIGHT = new V3(1, 0, 0)

function waveDrag(M) {
  if (M < .78) return 1
  if (M < 1.04) return 1 + 1.75 * smooth(.78, 1.04, M)
  return 2.75 - .85 * smooth(1.04, 2.1, M)
}

class Aircraft {
  constructor(spec, opts = {}) {
    this.spec = spec
    this.ai = !!opts.ai
    this.pos = new V3(); this.vel = new V3(); this.quat = new Q4(); this.omega = new V3()
    this.input = { pitch: 0, roll: 0, yaw: 0, throttle: 0, brake: 0 }
    this.S = spec.wingArea
    this.ar = spec.aspect
    this.cla0 = TAU * this.ar / (2 + sqrt(this.ar * this.ar + 4)); this.cla = this.cla0
    this.aStall = clamp(spec.aoaMax + 4, 22, 38) * DEG
    this.k0 = 1 / (PI * .82 * this.ar)
    const g = spec.gear
    this.wheels = [new V3(0, -g.h, g.nose - spec.cgS), new V3(-g.main[0], -g.h, g.main[1] - spec.cgS), new V3(g.main[0], -g.h, g.main[1] - spec.cgS)]
    this.wheelBase = g.main[1] - g.nose
    this.extent = { nose: -spec.cgS, tail: spec.length - spec.cgS, span: spec.semi }
    this.cd0 = this.calibrateCd0()
    this.reset(new V3(), 0, 0, true)
  }

  // Choose the zero-lift drag so that the published top speed is reached at 11 km in afterburner.
  calibrateCd0() {
    const sp = this.spec, atm = atmosphere(11000), V = sp.maxMach * atm.sound, q = .5 * atm.density * V * V
    const T = sp.totalAB * 1000 * pow(atm.sigma, .75) * (1 + .32 * sp.maxMach) * .96
    const W = (sp.empty + sp.fuel * .5 + 600) * G0, cl = W / (q * this.S)
    const k = this.k0 * (1 + .6 * max(0, sp.maxMach - 1))
    return clamp((T / (q * this.S) - k * cl * cl) / waveDrag(sp.maxMach), .012, .045)
  }

  reset(pos, heading, speed, onGround) {
    this.excursion = false
    const sp = this.spec
    this.pos.copy(pos); this.nCmdF = undefined; this.turb = null
    this.quat.setFromEuler(_e.set(0, heading, 0, 'YXZ'))
    this.vel.copy(FWD).applyQuaternion(this.quat).multiplyScalar(speed)
    this.omega.set(0, 0, 0)
    this.onGround = onGround
    this.fuel = sp.fuel * .8
    this.rpm = onGround ? .62 : .9; this.ab = 0; this.throttle = onGround ? 0 : .8
    this.gear = onGround ? 1 : 0; this.gearDown = onGround; this.gearBroken = false
    this.flaps = onGround ? 1 : 0; this.airbrake = 0; this.wheelBrake = 0
    this.alpha = 0; this.beta = 0; this.mach = 0; this.ias = speed; this.tas = speed; this.gLoad = 1; this.gPeak = 1
    this.crashed = false; this.events = []; this.thrust = 0; this.lift = 0; this.qdyn = 0
    this.vhatPrev = new V3().copy(FWD).applyQuaternion(this.quat)
    this.stores = { ir: sp.ir, rdr: sp.rdr, gun: sp.gun, flares: 30, chaff: 30 }
    this.health = { hull: 100, engine: 100, wingL: 100, wingR: 100, tail: 100 }
    this.fire = 0; this.smoke = 0; this.overG = 0; this.gStress = 0; this.blackout = 0
    this.groundSpeed = speed; this.aglPrev = 0; this.verticalSpeed = 0; this.buffet = 0
    this.sweep = 0; this.landedTime = 0; this.weightOnWheels = onGround
  }

  get mass() {
    const s = this.stores
    return this.spec.empty + this.fuel + 100 + s.ir * 86 + s.rdr * 158 + s.gun * .25
  }
  get forward() { return _v1.copy(FWD).applyQuaternion(this.quat) }
  axis(base, out) { return out.copy(base).applyQuaternion(this.quat) }
  euler() { return _e.setFromQuaternion(this.quat, 'YXZ') }
  get heading() { const e = this.euler(); return e.y }
  get pitchAngle() { return this.euler().x }
  get bank() { return -this.euler().z }

  // Lift coefficient for angle of attack a (radians), including Mach effect.
  cl(a) {
    const sgn = sign(a) || 1, x = abs(a), clMax = this.spec.clMax * (1 + this.flaps * .1)
    const cla = this.cla, a1 = .85 * clMax / cla, as = max(this.aStall, a1 + .05)
    let c
    if (x < a1) c = cla * x
    else if (x < as) c = .85 * clMax + .15 * clMax * sin(PI / 2 * (x - a1) / (as - a1))
    else c = clMax * (.55 + .45 * exp(-(x - as) * 5)) * pow(cos(min(PI / 2, x - as)), 1.6)
    // Trailing-edge flaps shift the whole lift curve up (camber), mostly lost past the stall.
    return sgn * c + this.flaps * .24 * (x < as ? 1 : .4)
  }
  alphaFor(cl) {
    const clMax = this.spec.clMax * (1 + this.flaps * .1)
    cl -= this.flaps * .24
    const cla = this.cla, a1 = .85 * clMax / cla, as = max(this.aStall, a1 + .05), x = abs(cl), s = sign(cl) || 1
    if (x < .85 * clMax) return s * x / cla
    return s * (a1 + (as - a1) * asin(clamp((x - .85 * clMax) / (.15 * clMax), 0, 1)) * 2 / PI)
  }

  groundHeight(x, z) { return Base.onPavement(x, z) ? Base.elevation : World.surfaceAt(x, z) }

  update(dt, env) {
    if (this.crashed) return
    this.clock = (this.clock || 0) + dt
    const sp = this.spec, ev = this.events, m = this.mass
    const atm = atmosphere(this.pos.y)
    const wind = env.wind ? World.windAt(this.pos, _v3) : _v3.set(0, 0, 0)
    const vAir = _v2.copy(this.vel).sub(wind)
    const V = vAir.length(), vhat = V > .5 ? vAir.clone().divideScalar(V) : this.axis(FWD, new V3())
    const fwd = this.axis(FWD, new V3()), up = this.axis(UP, new V3()), right = this.axis(RIGHT, new V3())
    const qInv = _q1.copy(this.quat).invert()
    const vb = vAir.clone().applyQuaternion(qInv)
    this.alpha = V > 2 ? atan2(-vb.y, -vb.z) : 0
    this.beta = V > 2 ? asin(clamp(vb.x / V, -1, 1)) : 0
    this.mach = V / atm.sound; this.tas = V
    this.qdyn = .5 * atm.density * V * V
    this.ias = sqrt(2 * this.qdyn / 1.225)
    const M = this.mach, q = this.qdyn
    this.cla = this.cla0 * (M < .85 ? 1 / sqrt(1 - M * M) ** .5 : M < 1.15 ? 1.15 : max(.55, 1.15 - (M - 1.15) * .45))

    // ---- Engine ----
    const t = this.input.throttle, dryCmd = min(1, t), abCmd = t > 1.01 ? clamp((t - 1.01) / .14, 0, 1) : 0
    const flameout = this.fuel <= 0 || this.health.engine <= 0
    const rpmTarget = flameout ? .18 + min(.25, V / 900) : .62 + .38 * dryCmd
    const spoolRate = rpmTarget > this.rpm ? .45 + 1.35 * clamp((this.rpm - .6) / .4, 0, 1) : .9
    this.rpm = approach(this.rpm, rpmTarget, spoolRate, dt)
    const abBefore = this.ab
    // Afterburner: ignition delay, then zone-by-zone staging (~2 s to full); cuts quickly.
    const abWant = !flameout && this.rpm > .96 ? abCmd : 0
    if (abWant > .01 && this.ab < .01) { this.abIgn = (this.abIgn || 0) + dt } else if (abWant <= .01) this.abIgn = 0
    if (abWant > this.ab) { if (this.ab > .01 || this.abIgn > .35) this.ab = min(abWant, max(this.ab, .08) + dt * .5) }
    else this.ab = max(abWant, this.ab - dt * 2.5)
    if (abBefore < .08 && this.ab >= .08) ev.push({ type: 'abOn' })
    const n = clamp((this.rpm - .62) / .38, 0, 1)
    // Idle: a few percent of static thrust, eaten by inlet ram drag as airspeed builds.
    const dry = sp.totalDry * 1000 * (.05 * max(0, 1 - M * 1.6) + .95 * pow(n, 2.5))
    let thrust = (flameout ? 0 : dry + this.ab * (sp.totalAB - sp.totalDry) * 1000)
    thrust *= pow(atm.sigma, .75) * (1 + M * (this.ab > .05 ? .32 : .12)) * (.4 + .6 * this.health.engine / 100)
    this.thrust = thrust
    if (!flameout) this.fuel = max(0, this.fuel - thrust / G0 * (this.ab > .05 ? lerp(.85, 1.95, this.ab) : .78) / 3600 * dt * (env.infiniteFuel ? 0 : 1))

    // ---- Configuration ----
    if (this.gearBroken) this.gearDown = false
    const gearBefore = this.gear
    this.gear = clamp(this.gear + (this.gearDown ? dt : -dt) / 4.5, 0, 1)
    if (gearBefore < 1 && this.gear >= 1) ev.push({ type: 'gearLocked', down: true })
    if (gearBefore > 0 && this.gear <= 0) ev.push({ type: 'gearLocked', down: false })
    const flapCmd = this.gearDown && this.ias < 135 ? 1 : 0
    this.flaps = approach(this.flaps, flapCmd, 1.2, dt)
    this.airbrake = approach(this.airbrake, this.input.brake ? 1 : 0, 3, dt)
    if (sp.swing) this.sweep = clamp((M - .55) * 1.2, 0, 1) * (48 * DEG)

    // ---- Aerodynamics ----
    const agl = this.pos.y - this.groundHeight(this.pos.x, this.pos.z)
    const groundEffect = 1 + .12 * clamp(1 - agl / sp.semi, 0, 1)
    const swingLift = sp.swing ? 1 - this.sweep / (48 * DEG) * .2 : 1
    const CL = this.cl(this.alpha) * groundEffect * swingLift * (.55 + .45 * min(this.health.wingL, this.health.wingR) / 100)
    const k = this.k0 * (1 + .6 * max(0, M - 1)) / groundEffect
    const CD = this.cd0 * waveDrag(M) * (1 + this.stores.ir * .02 + this.stores.rdr * .025) + k * CL * CL
      + 1.05 * pow(abs(sin(this.alpha)), 3) + this.gear * .022 + this.flaps * .02 + this.airbrake * .085
    const L = q * this.S * CL, D = q * this.S * CD
    this.lift = L
    const F = new V3()
    if (V > .5) {
      const liftDir = new V3().crossVectors(right, vhat).normalize()
      F.addScaledVector(liftDir, L).addScaledVector(vhat, -D)
      F.addScaledVector(right, -q * this.S * .9 * this.beta * .35)
    }
    F.addScaledVector(fwd, thrust)
    const aeroThrustAccel = F.clone().divideScalar(m)
    this.gLoad = aeroThrustAccel.dot(up) / G0
    F.y -= m * G0

    // Stall buffet and departure tendency.
    const aAbs = abs(this.alpha)
    this.buffet = smooth(this.aStall * .65, this.aStall * 1.05, aAbs) * min(1, q / 3000) + smooth(.9, 1, M) * (1 - smooth(1, 1.08, M)) * .5

    if (this.onGround) this.groundUpdate(dt, env, F, m, fwd, up, right, vhat, V, atm)
    else this.airUpdate(dt, env, F, m, fwd, up, right, vhat, V, q, atm, qInv)

    // Damage-driven effects.
    this.smoke = this.health.hull < 60 || this.health.engine < 50 ? 1 - min(this.health.hull, this.health.engine) / 60 : 0
    if (this.fire > 0) { this.health.hull -= dt * 2.5; this.health.engine -= dt * 4 }
    if (this.health.hull <= 0 && !this.crashed) this.crash('Aircraft destroyed', true)
    this.verticalSpeed = this.vel.y
  }

  airUpdate(dt, env, F, m, fwd, up, right, vhat, V, q, atm, qInv) {
    const sp = this.spec, assisted = env.assisted && !this.ai || this.ai
    // Angular rate of the velocity vector, used as feed-forward so the nose follows the flight path.
    const wv = new V3().crossVectors(this.vhatPrev, vhat).divideScalar(max(dt, 1e-4)).applyQuaternion(qInv)
    this.vhatPrev.copy(vhat)
    const auth = clamp(q / 9000, .02, 1)
    const tvc = sp.tvc ? clamp(this.thrust / (sp.totalAB * 1000), 0, 1) * (sp.tvc === '3d' ? .75 : .6) : 0
    const authP = clamp(auth + tvc * (1 - auth), 0, 1)
    const e = this.euler(), bank = -e.z, pitch = e.x
    const fbw = sp.fbw || assisted
    const W = m * G0, qS = max(1, q * this.S)
    const gMax = sp.gMax * (this.health.wingL < 50 || this.health.wingR < 50 ? .6 : 1)
    let pin = this.input.pitch

    // Pilot G-induced loss of consciousness (realistic mode, player only).
    if (!this.ai && !env.assisted) {
      const stress = this.gLoad > 6.5 ? (this.gLoad - 6.5) / 4 : this.gLoad < -2.5 ? (-2.5 - this.gLoad) / 2 : -0.6
      this.gStress = clamp(this.gStress + stress * dt * .22, 0, 1.4)
      this.blackout = smooth(.7, 1.3, this.gStress)
      if (this.blackout > .98) pin *= .1
    } else this.blackout = smooth(8.5, 12, this.gLoad) * .28

    let aCmd
    if (fbw) {
      const nNeutral = env.assisted || this.ai ? clamp(cos(this.flightPath) / max(.35, cos(bank)), .3, 3) : 1
      // Takeoff/landing gains with the gear down: gentle G authority (real FBW switches modes).
      const gCap = this.gear > .5 ? min(gMax, 2.6) : gMax
      const nCmd = pin >= 0 ? lerp(nNeutral, gCap, pin) : lerp(nNeutral, max(sp.gMin, this.gear > .5 ? 0 : sp.gMin), -pin)
      let lim = sp.tvc && !env.assisted ? sp.aoaMax * DEG : min(sp.aoaMax * DEG, this.aStall * .92)
      if (env.assisted && !sp.tvc) lim = min(lim, this.aStall * .85)
      // G-onset limiting (~12 G/s), as flight control laws do to protect pilot and airframe.
      if (this.nCmdF === undefined) this.nCmdF = nCmd
      this.nCmdF += clamp(nCmd - this.nCmdF, -12 * dt, 12 * dt)
      aCmd = clamp(this.alphaFor(this.nCmdF * W / qS), -12 * DEG, lim)
    } else {
      const trim = clamp(this.alphaFor(W / qS), -5 * DEG, this.aStall * .9)
      aCmd = pin >= 0 ? lerp(trim, this.aStall * 1.35, pin) : lerp(trim, -14 * DEG, -pin)
    }
    let maxRate = .1 + 1.0 * authP
    if (this.gear > .5) maxRate = min(maxRate, 11 * DEG)          // ~10 deg/s pitch rate in takeoff/landing
    let pitchRate = clamp(wv.x + 3.2 * (aCmd - this.alpha), -maxRate, maxRate)
    // Assisted: tail-strike protection just after liftoff / before touchdown.
    const aglNow = this.pos.y - this.groundHeight(this.pos.x, this.pos.z) - this.spec.gear.h
    if (env.assisted && !this.ai && aglNow < 6 && this.gear > .5) pitchRate = min(pitchRate, (11 * DEG - pitch) * 2.5 + .02)
    this.omega.x = approach(this.omega.x, pitchRate, 1.5 + 7 * authP, dt)

    // Roll: rate command, reduced at low dynamic pressure and beyond the stall.
    const storesK = 1 - .04 * (this.stores.ir + this.stores.rdr) / 2
    const rollAuth = clamp(q / 6000, .04, 1) * (abs(this.alpha) > this.aStall ? .35 : 1) * (.4 + .6 * this.health.tail / 100) * storesK
    let rollCmd = this.input.roll * sp.rollRate * DEG * rollAuth
    // Rudder turns: sideslip rolls the jet toward the nose (dihedral effect), so the flight path follows
    // the nose instead of the jet crabbing sideways. Assisted: rudder alone rolls into a gentle 30° bank
    // and the flight controls fly a coordinated turn; wings are levelled only when no rudder is held.
    if (env.assisted && !this.ai && abs(this.input.roll) < .05 && abs(this.input.yaw) > .05 && abs(pitch) < 60 * DEG) rollCmd = clamp(this.input.yaw * 30 * DEG - bank, -.6, .6) * 1.6 * rollAuth
    else if (env.assisted && !this.ai && abs(this.input.roll) < .05 && abs(bank) < 50 * DEG && abs(pitch) < 60 * DEG) rollCmd = -bank * .9 * rollAuth
    else rollCmd += -this.beta * 2.2 * rollAuth
    // Asymmetric wing damage induces a roll.
    rollCmd += (this.health.wingR - this.health.wingL) / 100 * .6
    this.omega.z = approach(this.omega.z, -rollCmd, 3 + 6 * rollAuth, dt)

    // Yaw: sideslip command with weathervane stability and turn coordination.
    // Adverse yaw: without fly-by-wire the down-going aileron drags the nose away from the turn.
    // Positive yaw input (E / right pedal) swings the nose right, the same as nosewheel steering on the ground.
    const betaCmd = -this.input.yaw * 7 * DEG + (fbw ? 0 : this.input.roll * 2.2 * DEG * clamp(abs(this.alpha) / (10 * DEG), .3, 1.5))
    const yawRate = wv.y - 2.6 * clamp(auth * 1.5, .1, 1) * (this.beta - betaCmd)
    this.omega.y = approach(this.omega.y, clamp(yawRate, -1, 1), 4, dt)

    // Departure from controlled flight for mechanical aircraft beyond the stall.
    if (!fbw && abs(this.alpha) > this.aStall * 1.05) {
      const x = (abs(this.alpha) - this.aStall) * 4
      this.omega.z += (Math.random() - .5) * x * 9 * dt + sign(this.beta || 1) * x * 1.5 * dt
      this.omega.y += sign(this.beta || 1) * x * .8 * dt
    }

    // Atmospheric turbulence: Ornstein-Uhlenbeck rotational gusts, strongest low and fast in rough weather.
    if (env.wind && World.state.wx) {
      const agl = this.pos.y - (this.groundHeight(this.pos.x, this.pos.z) || 0)
      const gust = World.state.wx.gust, low = 1 - smooth(300, 2500, agl) * .6
      // Calm during the take-off roll and initial climb so the jet lifts off cleanly.
      const climbOut = this.onGround ? 0 : .25 + .75 * smooth(150, 600, agl)
      const sigma = gust * low * climbOut * clamp(q / 15000, .1, 1.2) * .14 * (env.assisted && !this.ai ? .5 : 1)
      if (!this.turb) this.turb = new V3()
      const kk = 1 - exp(-dt * 2.2), rn = () => (Math.random() * 2 - 1) * Math.sqrt(3)
      this.turb.x += (-this.turb.x) * kk + rn() * sigma * sqrt(dt) * .9
      this.turb.y += (-this.turb.y) * kk + rn() * sigma * sqrt(dt) * .15
      this.turb.z += (-this.turb.z) * kk + rn() * sigma * sqrt(dt) * 1.4
      this.omega.addScaledVector(this.turb, dt * 3)
    }

    // Integrate attitude in body axes.
    const w = this.omega.length()
    if (w > 1e-6) { _q1.setFromAxisAngle(_v1.copy(this.omega).divideScalar(w), w * dt); this.quat.multiply(_q1).normalize() }

    // Integrate translation.
    this.vel.addScaledVector(F, dt / m)
    this.pos.addScaledVector(this.vel, dt)
    this.gPeak = max(this.gPeak, this.gLoad)

    // Structural over-G (realistic mode).
    if (!env.assisted && !this.ai && this.gLoad > sp.gMax * 1.5) { this.overG += dt; if (this.overG > .25) { this.health.wingL = 0; this.crash('Structural failure (over-G)', true); return } }
    else this.overG = max(0, this.overG - dt)

    this.collisions(env)
  }

  get flightPath() { const v = this.vel.length(); return v > 1 ? asin(clamp(this.vel.y / v, -1, 1)) : 0 }

  collisions(env) {
    const p = this.pos, g = this.groundHeight(p.x, p.z), sp = this.spec
    // Wheels.
    const wheelsY = this.wheels.map(w => _v1.copy(w).applyQuaternion(this.quat).y + p.y)
    const mainY = min(wheelsY[1], wheelsY[2])
    const gearOK = this.gear > .97 && !this.gearBroken
    const vy = this.vel.y
    if (gearOK && mainY <= g) {
      // Bounce/skip right after lift-off is not a new landing.
      if (this.clock - (this.liftoffAt || -9) < 3 && vy > -2) { this.onGround = true; this.weightOnWheels = true; this.vel.y = 0; this.settle(g); return }
      this.touchdown(env, g, vy); return
    }
    // Other airframe points: nose, tail, wingtips, belly.
    // Airframe clearances are tuned against the nominal gear height; a model with its own (shorter) gear
    // shifts the origin, not the clearances.
    const dy = sp.gear.h0 !== undefined ? sp.gear.h0 - sp.gear.h : 0
    const pts = [[0, dy - .2, this.extent.nose], [0, dy, this.extent.tail], [-sp.semi, dy, 0], [sp.semi, dy, 0], [0, dy - 1, 0]]
    for (const [x, y, z] of pts) {
      const wp = _v1.set(x, y, z).applyQuaternion(this.quat).add(p)
      const gh = this.groundHeight(wp.x, wp.z)
      if (wp.y <= gh) {
        // Tail scrape at rotation or flare: damage, not destruction.
        if (z === this.extent.tail && vy > -3 && Base.onPavement(p.x, p.z) && this.vel.length() < 140) {
          p.y += gh - wp.y; this.vel.y = max(0, this.vel.y); this.omega.x = min(this.omega.x, 0)
          if (this.clock - (this.scrapeAt || -9) > 1.5) { this.health.hull -= 8; this.events.push({ type: 'tailstrike' }) }
          this.scrapeAt = this.clock
          // The tail hitting first slams the main gear down.
          if (gearOK) { const e = this.euler(); this.quat.setFromEuler(_e.set(min(e.x, 13 * DEG), e.y, 0, 'YXZ')); this.touchdown(env, g, min(vy, -1.5)); return }
          continue
        }
        if (!gearOK && Base.onRunway(p.x, p.z) && vy > -4 && abs(this.bank) < .2 && this.vel.length() < 110 && y === -1) return this.belly(g)
        const water = World.isWater(wp.x, wp.z)
        return this.crash(water ? 'Ditched in the sea' : vy < -40 ? 'Ground impact' : 'Collision with terrain', this.vel.length() > 25)
      }
    }
    if (Base.hit(p, sp.semi * .4)) this.crash('Collision with airfield structure', true)
  }

  touchdown(env, g, vy) {
    const sp = this.spec, ev = this.events, bank = this.bank, pitch = this.pitchAngle, V = this.vel.length()
    const paved = Base.onPavement(this.pos.x, this.pos.z)
    const limit = sp.id === 'fa18e' || sp.id === 'f14' ? -7.5 : -5.5
    if (!paved && V > 75) return this.crash('Landed off the runway', true)
    if (abs(bank) > 11 * DEG) return this.crash('Wingtip struck the runway', true)
    if (pitch < -3 * DEG) { this.gearBroken = true; return this.crash('Nose gear collapsed', V > 40) }
    if (vy < limit * 1.5) return this.crash('Hard impact', true)
    let grade = vy > -.9 ? 'Butter' : vy > -1.8 ? 'Smooth' : vy > -3 ? 'Good' : vy > limit ? 'Firm' : 'Hard'
    if (vy <= limit) { this.health.hull -= 25; grade = 'Hard — gear damaged' }
    if (pitch > 13.5 * DEG) { this.health.hull -= 10; grade += ' · tail strike' }
    this.onGround = true; this.weightOnWheels = true; this.landedTime = 0
    ev.push({ type: 'touchdown', vy, grade, speed: V, paved })
    this.vel.y = 0
    this.settle(g)
  }

  belly(g) {
    this.gearBroken = true; this.onGround = true; this.events.push({ type: 'belly' })
    this.health.hull = min(this.health.hull, 30); this.vel.y = 0
  }

  settle(g) {
    // Place the aircraft so the main wheels rest on the ground.
    const wy = this.gearBroken ? -1.0 + (this.spec.gear.h0 !== undefined ? this.spec.gear.h0 - this.spec.gear.h : 0) : _v1.copy(this.wheels[1]).applyQuaternion(this.quat).y
    this.pos.y = g - wy
  }

  groundUpdate(dt, env, F, m, fwd, up, right, vhat, V, atm) {
    const sp = this.spec, p = this.pos
    const e = this.euler()
    let pitch = e.x, heading = e.y
    const g = this.groundHeight(p.x, p.z)
    const paved = Base.onPavement(p.x, p.z)
    this.landedTime += dt
    // Horizontal frame.
    const fh = new V3(-sin(heading), 0, -cos(heading)), rh = new V3(cos(heading), 0, -sin(heading))
    let vf = this.vel.dot(fh), vl = this.vel.dot(rh)
    const W = m * G0, Ly = F.y + W // vertical aero + thrust force
    const normal = max(0, W - Ly)
    // Rolling friction, wheel brakes with anti-skid, sliding on the belly.
    // Off the paved surface the wheels plough through grass and soil.
    const braking = this.gearBroken ? (paved ? .45 : .6) : .022 + (this.input.brake ? .5 : 0) + (paved ? 0 : .22)
    const ax = (F.dot(fh)) / m - sign(vf) * braking * normal / m
    const before = vf
    vf += ax * dt
    if (sign(vf) !== sign(before) && abs(before) > 0 && !(F.dot(fh) / m > braking * G0)) vf = 0
    vl *= exp(-dt * (this.gearBroken ? 2 : 9))
    // Nosewheel steering (fades out with speed) and rudder.
    const steer = (this.input.yaw || this.input.roll) * clamp(1 - abs(vf) / 40, .08, 1) * 34 * DEG
    const yawRate = this.gearBroken ? 0 : vf * tan(steer) / this.wheelBase + this.input.yaw * clamp(abs(vf) / 60, 0, 1) * .12
    heading -= yawRate * dt
    // Rotation: elevator effectiveness grows with speed.
    const vRot = sqrt(2 * W / (atm.density * this.S * this.spec.clMax * .62))
    const rotAuth = smooth(.7 * vRot, vRot, this.ias)
    let pitchRate
    if (this.input.pitch > .05 && !this.gearBroken) pitchRate = this.input.pitch * rotAuth * 4.5 * DEG
    else pitchRate = -max(0, pitch) * (this.ias < .7 * vRot ? 2.5 : .5) + (this.input.pitch < 0 ? 0 : 0)
    pitch = clamp(pitch + pitchRate * dt, 0, 14 * DEG)
    this.quat.setFromEuler(_e.set(pitch, heading, 0, 'YXZ'))
    this.omega.set(pitchRate, -yawRate, 0)
    // Integrate.
    this.vel.copy(fh).multiplyScalar(vf).addScaledVector(rh, vl)
    p.addScaledVector(this.vel, dt)
    this.settle(g)
    this.vhatPrev.copy(vhat)
    this.groundSpeed = abs(vf)
    // Leaving the runway: rough ground damages the aircraft and may fold the gear; only a really
    // fast excursion destroys it.
    if (!paved && abs(vf) > 3) {
      const gs = abs(vf)
      if (!this.excursion) { this.excursion = true; this.events.push({ type: 'excursion', speed: gs }) }
      if (gs > 75) { this.crash('Runway excursion at high speed', true); return }
      this.health.hull = max(5, this.health.hull - gs * .08 * dt)
      if (!this.gearBroken && gs > 25 && Math.random() < dt * (gs - 20) / 25) { this.gearBroken = true; this.gearDown = false; this.health.hull -= 12; this.events.push({ type: "gearCollapse" }) }
    }
    if ((this.gearBroken || this.excursion) && abs(vf) < 1) this.events.push({ type: 'stopped', belly: this.gearBroken, excursion: !!this.excursion })
    if (Base.hit(p, 2)) { this.crash('Collision with airfield structure', abs(vf) > 25); return }
    // Lift-off when the wings carry the aircraft.
    if (Ly > W * 1.01 && !this.gearBroken) {
      this.onGround = false; this.weightOnWheels = false; this.nCmdF = undefined
      this.vel.y = (Ly - W) / m * dt
      if (this.clock - (this.liftoffAt || -9) > 3) this.events.push({ type: 'liftoff', speed: this.ias })
      this.liftoffAt = this.clock
    }
  }

  crash(reason, explode) {
    if (this.crashed) return
    this.crashed = true
    this.events.push({ type: 'crash', reason, explode })
  }
}
