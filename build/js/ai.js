// AI pilot. Flies the same flight model as the player through stick and throttle inputs.
'use strict'
const DIFFICULTY = [
  { name: 'Rookie', g: .55, react: .9, aim: 4.5, irCool: 16, rdrCool: 30, useRadar: false, flareSkill: .35, gunRange: 650 },
  { name: 'Veteran', g: .8, react: .45, aim: 2.4, irCool: 10, rdrCool: 20, useRadar: true, flareSkill: .7, gunRange: 900 },
  { name: 'Ace', g: 1, react: .2, aim: 1.4, irCool: 7, rdrCool: 14, useRadar: true, flareSkill: .95, gunRange: 1100 }
]

class AIPilot {
  constructor(aircraft, difficulty) {
    this.a = aircraft; this.d = DIFFICULTY[difficulty]
    this.target = null; this.mode = 'intercept'; this.think = 0; this.cool = { ir: rand(4, 8), rdr: rand(6, 12), flare: 0 }
    this.desired = new V3(0, 0, -1); this.jitter = new V3(); this.firing = false; this.evadeSide = 1
    this.minSep = rand(1100, 1700)   // breaks off and extends when closer than this
  }

  steer(dir, gScale = 1) {
    const a = this.a, d = dir.clone().normalize()
    const local = d.clone().applyQuaternion(_q1.copy(a.quat).invert())
    const off = acos(clamp(-local.z, -1, 1))
    let rollErr = atan2(local.x, local.y)
    // Near the nose, fine-aim with small bank and rudder rather than rolling around.
    if (off < 8 * DEG) rollErr *= off / (8 * DEG)
    // Avoid rolling inverted near the ground.
    const agl = a.pos.y - World.surfaceAt(a.pos.x, a.pos.z)
    if (agl < 600 && abs(rollErr) > 2.2) rollErr = sign(rollErr) * 1.2
    a.input.roll = clamp(rollErr * 2.4, -1, 1)
    const pitchErr = atan2(local.y, -local.z)
    const align = clamp(1 - abs(rollErr) / 1.3, .15, 1)
    a.input.pitch = clamp(pitchErr * 3.5 * align, -.35, 1) * this.d.g * gScale
    a.input.yaw = clamp(local.x * 3, -1, 1) * (off < 10 * DEG ? 1 : 0)
    return off
  }

  update(dt, ctx) {
    const a = this.a
    if (a.crashed) return
    const t = this.target
    this.think -= dt
    for (const k in this.cool) this.cool[k] -= dt
    const pos = a.pos, fwd = a.axis(FWD, new V3())
    const agl = pos.y - World.surfaceAt(pos.x, pos.z)
    let gScale = 1, throttle = 1

    // Threat assessment.
    const threats = Weapons.threatsTo(a).filter(m => m.pos.distanceTo(pos) < 9000)
    if (threats.length) this.mode = 'defend'
    else if (this.mode === 'defend') this.mode = 'attack'
    this.extendT = (this.extendT || 0) + (this.mode === 'extend' ? dt : 0)

    let dir
    if (!t || t.crashed) { dir = new V3(-pos.x, 0, -pos.z).normalize().add(new V3(0, .05, 0)); throttle = .85 }
    else {
      const r = t.pos.clone().sub(pos), dist = r.length(), los = r.clone().divideScalar(dist)
      const tFwd = t.axis(FWD, new V3())
      const closure = -t.vel.clone().sub(a.vel).dot(los)
      if (this.mode === 'defend') {
        // Put the missile on the beam (3/9 o'clock), dive toward the notch and dispense countermeasures.
        const m = threats[0], toM = m.pos.clone().sub(pos).normalize()
        const beam = new V3().crossVectors(toM, new V3(0, 1, 0)).normalize().multiplyScalar(this.evadeSide)
        dir = beam.add(new V3(0, agl > 2500 ? -.25 : .05, 0))
        throttle = m.kind === 'ir' ? .9 : 1.15
        if (this.cool.flare <= 0 && Math.random() < this.d.flareSkill) { Weapons.dispense(a); this.cool.flare = rand(.6, 1.4) }
        if (Math.random() < dt * .3) this.evadeSide *= -1
      } else if (this.mode === 'extend' || dist < this.minSep) {
        // Boom and zoom: after closing in, break away (offset, slightly climbing, full power) until well
        // out, then turn back in. Bandits stay at lockable ranges (1.5-5 km) instead of sitting in a
        // turning fight on the player's tail, out of sight.
        if (this.mode !== 'extend') {
          this.mode = 'extend'; this.extendT = 0; this.extendTo = rand(3500, 5000)
          const away = pos.clone().sub(t.pos).setY(0).normalize(), side = Math.random() < .5 ? -1 : 1
          this.extendDir = away.applyAxisAngle(new V3(0, 1, 0), side * rand(20, 40) * DEG).add(new V3(0, agl < 1500 ? .15 : .04, 0))
        }
        dir = this.extendDir.clone(); throttle = 1.15; this.firing = false
        if (dist > this.extendTo || this.extendT > 25) { this.mode = 'attack'; this.minSep = rand(1100, 1700) }
      } else {
        // Pursuit: lead for guns, pure for missiles, lag when overshooting.
        const tof = dist / (a.gunDef.muzzle + max(0, closure))
        const lead = t.pos.clone().addScaledVector(t.vel, dist < 1800 ? tof : 0).add(new V3(0, .5 * G0 * tof * tof, 0))
        if (this.think <= 0) { this.think = this.d.react; this.jitter.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(this.d.aim * DEG * dist) }
        let aim = lead.add(this.jitter.clone().multiplyScalar(dist < 1500 ? .3 : 1))
        if (dist < 600 && closure > 80) aim = t.pos.clone().addScaledVector(t.vel, -2.5) // lag to avoid overshoot
        dir = aim.sub(pos)
        // Energy management.
        throttle = dist > 5000 ? 1.15 : closure > 120 && dist < 1500 ? .75 : a.ias < 180 ? 1.15 : 1
        // Weapons.
        const off = acos(clamp(los.dot(fwd), -1, 1))
        const aspectRear = tFwd.dot(los) > .3
        if (dist < this.d.gunRange && off < 4 * DEG) { this.firing = true } else this.firing = false
        if (a.stores.ir > 0 && this.cool.ir <= 0 && dist < MISSILE.ir.range * (aspectRear ? .9 : .5) && dist > 900 && Weapons.irSeeker(a, t) === 2) {
          Weapons.fireMissile(a, 'ir', t); this.cool.ir = this.d.irCool; ctx.onLaunch && ctx.onLaunch(a, 'ir')
        }
        if (this.d.useRadar && a.stores.rdr > 0 && this.cool.rdr <= 0 && dist < MISSILE.rdr.range * .7 && dist > 4000 && Weapons.canRadarLock(a, t)) {
          Weapons.fireMissile(a, 'rdr', t); this.cool.rdr = this.d.rdrCool; ctx.onLaunch && ctx.onLaunch(a, 'rdr')
        }
        this.radarLocked = this.d.useRadar && dist < 40000 && Weapons.canRadarLock(a, t)
      }
    }

    // Ground avoidance has priority: look ahead along the velocity vector.
    const ahead = pos.clone().addScaledVector(a.vel, 6)
    const ground = max(World.surfaceAt(ahead.x, ahead.z), World.surfaceAt(pos.x, pos.z))
    if (ahead.y < ground + 350 || agl < 250) { dir = fwd.clone().setY(0).normalize().add(new V3(0, 1.2, 0)); gScale = 1.1; throttle = 1.15 }
    // Stay within the area.
    if (hypot(pos.x, pos.z) > 38000) dir = new V3(-pos.x, 0, -pos.z).normalize().lerp(dir, .3)

    this.steer(dir, gScale)
    a.input.throttle = throttle
    a.gearDown = false
    if (this.firing && t) Weapons.fireGun(a, dt)
  }
}
