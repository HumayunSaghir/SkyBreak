// Guns, missiles, countermeasures and sensors.
'use strict'
const GUNS = {
  USA: { rate: 100, muzzle: 1030, dmg: 4.5, name: '20mm M61' }, 'Pakistan / China': { rate: 58, muzzle: 950, dmg: 6, name: '23mm GSh-23' },
  China: { rate: 58, muzzle: 950, dmg: 6, name: '23mm GSh-23' }, France: { rate: 36, muzzle: 1000, dmg: 10, name: '30mm' },
  Europe: { rate: 28, muzzle: 1025, dmg: 9, name: '27mm BK-27' }, Sweden: { rate: 28, muzzle: 1025, dmg: 9, name: '27mm BK-27' },
  Russia: { rate: 25, muzzle: 860, dmg: 11, name: '30mm GSh-30-1' }, India: { rate: 25, muzzle: 860, dmg: 11, name: '30mm GSh-30-1' },
  USSR: { rate: 55, muzzle: 930, dmg: 6, name: '23mm GSh-23L' }
}
const MISSILE = {
  ir: { name: 'IR SRM', motor: 5, accel: 230, maxG: 40, seeker: 45 * DEG, range: 11000, minRange: 400, life: 26, fuze: 10, drag: .00013, pk: .85 },
  rdr: { name: 'RADAR MRM', motor: 8, accel: 165, maxG: 32, seeker: 55 * DEG, range: 42000, minRange: 1200, life: 60, fuze: 13, drag: .00008, pk: .8 }
}

const Weapons = (() => {
  let scene, missiles = [], decoys = [], idSeq = 1
  const geoCache = {}

  function gunFor(spec) {
    const g = GUNS[spec.country] || GUNS.USA
    if (spec.id === 'f35') return { rate: 55, muzzle: 1050, dmg: 6.5, name: '25mm GAU-22/A' }
    return g
  }

  function fireGun(a, dt) {
    if (a.stores.gun <= 0) return 0
    a.gunAcc = (a.gunAcc || 0) + dt * a.gunDef.rate
    let fired = 0
    const fwd = a.axis(FWD, new V3()), up = a.axis(UP, new V3())
    const muzzle = a.pos.clone().addScaledVector(fwd, a.spec.length * .4).addScaledVector(up, .3)
    while (a.gunAcc >= 1 && a.stores.gun > 0) {
      a.gunAcc -= 1; a.stores.gun--; fired++
      const spread = .0035
      const d = fwd.clone().add(new V3(rand(-spread, spread), rand(-spread, spread), rand(-spread, spread))).normalize()
      Effects.tracer(muzzle.clone().addScaledVector(d, rand(0, 8)), a.vel.clone().addScaledVector(d, a.gunDef.muzzle), a)
    }
    return fired
  }

  // Sensors ---------------------------------------------------------------
  function detectRange(target) { return target.spec.stealth ? 22000 : 65000 }
  function canRadarLock(a, t) {
    if (!t || t.crashed || t === a) return false
    const r = _v1.copy(t.pos).sub(a.pos), d = r.length()
    if (d > detectRange(t) * (a.spec.id === 'mig21' || a.spec.id === 'f4e' ? .55 : 1)) return false
    return r.normalize().dot(a.axis(FWD, _v2)) > cos(60 * DEG)
  }
  // IR seeker: 0 nothing, 1 heat in field of view (growl), 2 tracking.
  function irSeeker(a, t) {
    if (!t || t.crashed) return 0
    const r = _v1.copy(t.pos).sub(a.pos), d = r.length(); r.divideScalar(d)
    const tf = t.axis(FWD, _v2), rear = -r.dot(tf) < 0 ? 1 : .45 // looking at the tailpipe gives more heat
    const range = MISSILE.ir.range * (rear > .5 ? 1 : .55) * (.6 + .4 * t.rpm + .4 * t.ab)
    if (d > range * 1.3) return 0
    const off = acos(clamp(r.dot(a.axis(FWD, _v3)), -1, 1))
    const hobs = ['f22', 'f35', 'f16c', 'fa18e', 'typhoon', 'rafale', 'gripen', 'j10c', 'j20', 'j35', 'jf17', 'su57', 'su35', 'su30mki'].includes(a.spec.id) ? 60 * DEG : 25 * DEG
    if (off > hobs) return 0
    return d < range && d > MISSILE.ir.minRange ? 2 : 1
  }

  function missileMesh(kind) {
    const m = new T.Mesh(Models.missileGeometry(kind), Models.missileMaterial)
    const flame = new T.Mesh(new T.SphereGeometry(.25, 8, 6), new T.MeshBasicMaterial({ color: '#ffd28a', blending: T.AdditiveBlending, transparent: true, depthWrite: false }))
    flame.scale.set(1, 1, 3); flame.position.z = kind === 'ir' ? 1.7 : 2.1; m.add(flame); m.userData.flame = flame
    return m
  }

  function fireMissile(a, kind, target) {
    if (a.stores[kind] <= 0) return null
    a.stores[kind]--
    const def = MISSILE[kind], fwd = a.axis(FWD, new V3()), down = a.axis(UP, new V3()).negate()
    // Remove a visible store from the launching aircraft model.
    let start = a.pos.clone().addScaledVector(down, 1.2)
    const model = a.model
    if (model) {
      const st = model.userData.parts.stores.find(s => s.userData.kind === kind && s.visible)
      if (st) { st.visible = false; st.getWorldPosition(start) }
      else if (model.userData.parts.bay) { model.updateMatrixWorld(); start = model.userData.parts.bay.clone().applyMatrix4(model.matrixWorld) }
    }
    if (start.distanceTo(a.pos) > 40) start = a.pos.clone().addScaledVector(down, 1.2)   // model not yet synced
    const mesh = missileMesh(kind); scene.add(mesh)
    const m = {
      id: idSeq++, kind, def, owner: a, target, mesh, pos: start, vel: a.vel.clone().addScaledVector(down, 6),
      t: 0, speed: a.vel.length(), dir: fwd.clone(), dead: false, lost: false,
      // Player shots: modern wide-gimbal seekers, radar missiles fire-and-forget (own seeker from launch).
      player: !a.ai, active: kind === 'ir' || !a.ai
    }
    missiles.push(m)
    if (target) target.incoming = true
    return m
  }

  function dispense(a) {
    if (a.stores.flares <= 0) return false
    // Dispense program: three pairs, 0.2 s apart, fired down and outboard from the rear fuselage.
    const pairs = min(3, ceil(a.stores.flares / 2))
    a.stores.flares = max(0, a.stores.flares - pairs * 2); a.stores.chaff = max(0, a.stores.chaff - 1)
    for (let p = 0; p < pairs; p++) for (const s of [-1, 1]) decoys.push({ type: 'flare', pos: a.pos.clone(), vel: a.vel.clone(), t: 0, owner: a, side: s, wait: p * .2 + (s > 0 ? .04 : 0), ejected: false })
    decoys.push({ type: 'chaff', pos: a.pos.clone(), vel: a.vel.clone().multiplyScalar(.3), t: 0, owner: a })
    // Each missile tracking this aircraft may be seduced.
    const salvo = decoys.filter(x => x.type === 'flare' && x.owner === a && x.t === 0)
    for (const m of missiles) {
      if (m.target !== a || m.dead) continue
      const d = m.pos.distanceTo(a.pos)
      if (!a.ai) {
        const r = _v1.copy(a.pos).sub(m.pos), vc = -_v2.copy(a.vel).sub(m.vel).dot(r) / max(1, d)
        if (d < 4500 || (vc > 50 && d / vc < 6)) { m.target = { decoy: salvo[floor(Math.random() * salvo.length)] }; m.decoyed = true }
        continue
      }
      if (m.kind === 'ir' && d < 5000) {
        const modern = ['f22', 'f35', 'su57', 'j20', 'j35', 'typhoon', 'rafale', 'gripen', 'f16c', 'fa18e'].includes(m.owner.spec.id)
        if (Math.random() < (modern ? .22 : .42) * (a.ab > .1 ? .5 : 1) * (m.player ? .3 : 1)) { m.target = { decoy: decoys.at(-2) } }
      }
      if (m.kind === 'rdr' && d < 9000) {
        const los = _v1.copy(a.pos).sub(m.pos).normalize(), radial = abs(a.vel.dot(los))
        if (Math.random() < (radial < 60 ? .55 : .12) * (m.player ? .25 : 1)) m.lost = true
      }
    }
    return true
  }

  function damage(t, amount, by, part) {
    if (t.crashed) return
    const parts = ['hull', 'hull', 'engine', 'wingL', 'wingR', 'tail']
    const p = part || parts[floor(Math.random() * parts.length)]
    t.health[p] = max(0, t.health[p] - amount * (p === 'hull' ? 1 : 1.6))
    t.health.hull = max(0, t.health.hull - amount * (p === 'hull' ? 0 : .5))
    if (t.health.engine < 25 && Math.random() < .3) t.fire = 1
    t.lastHitBy = by; t.hitFlash = 1
    if (t.health.hull <= 0 || (t.health.wingL <= 0 && t.health.wingR <= 0)) { t.killedBy = by; t.crash('Shot down', true) }
    else if (t.health.wingL <= 0 || t.health.wingR <= 0) { t.killedBy = by; t.crash('Wing destroyed', true) }
  }

  // Gun rounds vs aircraft (segment–sphere test).
  function bulletHit(list) {
    return (p0, p1, owner) => {
      for (const t of list) {
        if (t === owner || t.crashed) continue
        const r = max(3.5, t.spec.semi * .55)
        const d = p1.clone().sub(p0), f = p0.clone().sub(t.pos)
        const a = d.dot(d), b = 2 * f.dot(d), c = f.dot(f) - r * r
        const disc = b * b - 4 * a * c
        if (disc < 0) continue
        const s = (-b - sqrt(disc)) / (2 * a)
        if (s >= 0 && s <= 1 && Math.random() < .7) {
          damage(t, owner.gunDef ? owner.gunDef.dmg : 5, owner)
          Effects.sparks(p0.clone().addScaledVector(d, s), t.vel, 6)
          if (t.onHitSound) t.onHitSound()
          return true
        }
      }
      return false
    }
  }

  function update(dt, aircraft, camPos, onEvent) {
    // Decoys.
    for (let i = decoys.length - 1; i >= 0; i--) {
      const d = decoys[i]; d.t += dt
      if (d.type === 'flare') {
        if (d.wait > 0) { d.wait -= dt; d.t = 0; d.pos.copy(d.owner.pos); d.vel.copy(d.owner.vel); continue }
        if (!d.ejected) {
          // Ejected from the dispenser bay: under the rear fuselage, kicked down and outboard.
          const a = d.owner, fwd = a.axis(FWD, _v1), down = a.axis(UP, _v2).negate(), right = a.axis(RIGHT, _v3)
          d.pos.copy(a.pos).addScaledVector(fwd, -a.spec.length * .28).addScaledVector(down, .9).addScaledVector(right, d.side * .5)
          d.vel.copy(a.vel).addScaledVector(down, rand(7, 11)).addScaledVector(right, d.side * rand(20, 28)).addScaledVector(fwd, -rand(2, 6))
          d.ejected = true
        }
        // MJU-7-class cartridge (~0.4 kg, ~13 cm² frontal): quadratic drag, ~9 g of deceleration at
        // 240 m/s, so it trails back over a second or two while gravity bends it down.
        const sp = d.vel.length(); d.vel.multiplyScalar(1 / (1 + .0016 * sp * dt)); d.vel.y -= G0 * dt; d.pos.addScaledVector(d.vel, dt)
        const burn = smooth(0, .08, d.t) * (1 - smooth(3.1, 3.9, d.t))
        Effects.flareVisual(d, dt, burn)
        if (d.t > 4) { Effects.flareRemove(d); decoys.splice(i, 1) }
        continue
      }
      d.vel.y -= G0 * dt * .6; d.vel.multiplyScalar(1 - 1.2 * dt); d.pos.addScaledVector(d.vel, dt)
      if (d.t > 6) decoys.splice(i, 1)
    }
    // Missiles: guidance and flight integrated at up to 240 Hz (at ~1000 m/s a frame is 17 m,
    // coarser than the fuze radius), smoke once per frame.
    const sub = clamp(ceil(dt * 240), 1, 12), h = dt / sub
    for (const m of missiles) {
      if (m.dead) continue
      const p0 = m.pos.clone()
      for (let s = 0; s < sub && !m.dead; s++) stepMissile(m, h, camPos, onEvent)
      if (m.dead) { if (m.trail) Effects.trailEnd(m.trail); continue }
      m.mesh.position.copy(m.pos)
      m.mesh.quaternion.setFromUnitVectors(_v1.set(0, 0, -1), m.vel.clone().normalize())
      const motor = m.t < m.def.motor
      m.mesh.userData.flame.visible = motor
      if (motor) {
        if (!m.trail) m.trail = Effects.trailStart(m.kind)
        Effects.trailPush(m.trail, m.pos)
        // A few billowing puffs along the frame's path give the trail body; the ribbon gives continuity.
        if (Math.random() < .5) Effects.puff(p0.lerp(m.pos, Math.random()), _v1.set(rand(-1.5, 1.5), rand(-1, 1.5), rand(-1.5, 1.5)), 'missile', 1)
        Effects.puff(m.pos, _v1.copy(m.vel).multiplyScalar(.6), 'missileFire', .8)
      } else if (m.trail) { Effects.trailEnd(m.trail); m.trail = null }
    }
    for (let i = missiles.length - 1; i >= 0; i--) if (missiles[i].dead) missiles.splice(i, 1)
    // Flag aircraft that have a guided missile inbound.
    for (const a of aircraft) a.incoming = missiles.some(m => !m.dead && !m.lost && m.target === a)
  }

  function stepMissile(m, dt, camPos, onEvent) {
    m.t += dt
    const def = m.def, atm = atmosphere(m.pos.y)
    const motor = m.t < def.motor
    // Target point.
    let tp = null, tv = null
    if (m.target && m.target.decoy) { tp = m.target.decoy.pos; tv = m.target.decoy.vel; if (!decoys.includes(m.target.decoy)) m.lost = true }
    else if (m.target && !m.target.crashed) {
      tp = m.target.pos; tv = m.target.vel
      if (m.kind === 'rdr' && !m.active) {
        if (m.pos.distanceTo(tp) < 12000) m.active = true
        else if (!canRadarLock(m.owner, m.target) || m.owner.crashed) m.lost = true
      }
    }
    const speed = m.vel.length() || 1
    const dir = m.vel.clone().divideScalar(speed)
    let acmd = new V3()
    if (tp && !m.lost) {
      const r = tp.clone().sub(m.pos), dist = r.length()
      const seen = r.clone().divideScalar(dist).dot(dir) > cos(m.player ? 75 * DEG : def.seeker)
      if (!seen && m.t > .6) m.lost = true
      else {
        const vr = tv.clone().sub(m.vel)
        const omega = new V3().crossVectors(r, vr).divideScalar(dist * dist)
        const closing = -vr.dot(r) / dist
        // Augmented proportional navigation: a = N·Vc·(Ω × LOS) + N/2 · target manoeuvre.
        acmd = new V3().crossVectors(omega, r.clone().divideScalar(dist)).multiplyScalar(4 * max(closing, 200))
        if (m.tvPrev) { const at = tv.clone().sub(m.tvPrev).divideScalar(dt); if (at.length() < 150) acmd.addScaledVector(at, 2) }
        m.tvPrev = (m.tvPrev || new V3()).copy(tv)
        acmd.addScaledVector(dir, -acmd.dot(dir))
        acmd.y += G0 * .8
        // Proximity fuze: closest approach during this step.
        const rel = vr.clone().multiplyScalar(dt), tc = clamp(-r.dot(rel) / max(1e-6, rel.lengthSq()), 0, 1)
        const miss = r.clone().addScaledVector(rel, tc).length()
        if (miss < def.fuze && m.target && !m.target.decoy) { detonate(m, miss, camPos, onEvent); return }
        if (m.target && m.target.decoy && dist < 25) { detonate(m, 99, camPos, onEvent); return }
      }
    }
    // Turning capability falls with dynamic pressure.
    const qf = clamp(.5 * atm.density * speed * speed / 60000, .08, 1)
    const amax = def.maxG * G0 * qf
    if (acmd.length() > amax) acmd.setLength(amax)
    // Speed: motor thrust, drag and energy lost by pulling g.
    const lat = acmd.length()
    const accel = (motor ? def.accel : 0) - def.drag * atm.sigma * speed * speed - lat * .045 - G0 * dir.y
    const newSpeed = max(50, speed + accel * dt)
    m.vel.addScaledVector(acmd, dt); m.vel.y -= (m.lost || !tp) ? G0 * dt * .9 : 0
    m.vel.setLength(newSpeed)
    m.pos.addScaledVector(m.vel, dt)
    const g = World.surfaceAt(m.pos.x, m.pos.z)
    if (m.pos.y < g) { Effects.explosion(m.pos.setY(g + 1), _v1.set(0, 0, 0), .7, true); Sound.fx.explosion(m.pos.distanceTo(camPos), .7); kill(m) }
    else if (m.t > def.life || (newSpeed < 180 && !motor)) { Effects.explosion(m.pos, m.vel, .4); kill(m) }
  }

  function detonate(m, miss, camPos, onEvent) {
    const t = m.target
    Effects.explosion(m.pos, t && t.vel ? t.vel : m.vel, .9)
    if (t && !t.decoy && miss < 25) Effects.fragments(t.pos, t.vel, 6, 40, .5)
    Sound.fx.explosion(m.pos.distanceTo(camPos), .9)
    if (t && !t.decoy) {
      // The player's warheads are lethal inside the fuze radius; incoming ones may leave you limping home.
      const dmg = m.player ? 160 : miss < 4 ? 140 : lerp(110, 35, (miss - 4) / (m.def.fuze - 4)) * (Math.random() < m.def.pk ? 1 : .5)
      damage(t, dmg, m.owner, 'hull')
      if (onEvent) onEvent({ type: 'missileHit', missile: m, target: t, dmg })
    }
    kill(m)
  }
  function kill(m) { if (m.trail) { Effects.trailEnd(m.trail); m.trail = null } m.dead = true; scene.remove(m.mesh); m.mesh.children.forEach(c => c.geometry.dispose()) }

  function threatsTo(a) { return missiles.filter(m => !m.dead && !m.lost && m.target === a) }
  function init(sc) { scene = sc }
  function clear() { for (const m of missiles) kill(m); for (const d of decoys) Effects.flareRemove(d); missiles = []; decoys = [] }
  return { init, clear, update, fireGun, fireMissile, dispense, canRadarLock, irSeeker, gunFor, bulletHit, threatsTo, damage, get missiles() { return missiles }, get decoys() { return decoys } }
})()
