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
      const m = new T.Mesh(g, new T.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }))
      m.renderOrder = 2; m.receiveShadow = true; group.add(m)
    }
    decals = new Map()
  }
  const white = paint(8, 8, g => { g.fillStyle = '#f2f2ee'; g.fillRect(0, 0, 8, 8) })
  const yellow = paint(8, 8, g => { g.fillStyle = '#e6b52e'; g.fillRect(0, 0, 8, 8) })

  function box(x, y, z, w, h, d, color, solid = true, mat) {
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat || new T.MeshStandardMaterial({ color, roughness: .85 }))
    m.position.set(x, y + h / 2, z); m.castShadow = true; m.receiveShadow = true; group.add(m)
    if (solid) solids.push({ min: new V3(x - w / 2, y, z - d / 2), max: new V3(x + w / 2, y + h, z + d / 2) })
    return m
  }

  let elevation = 0
  function build(scene, night, elev = 0) {
    group.clear(); solids.length = 0; papi = []; elevation = elev; group.position.y = elev
    const L = RUNWAY.halfLength, W = RUNWAY.halfWidth
    // Shoulders and runway.
    const tex = asphalt(); tex.repeat.set(1, 2 * L / 60)
    const runway = new T.Mesh(new T.PlaneGeometry(2 * W, 2 * L), new T.MeshStandardMaterial({ map: tex, roughness: .9 }))
    runway.rotation.x = -PI / 2; runway.position.y = .04; runway.receiveShadow = true; group.add(runway)
    const shoulder = new T.Mesh(new T.PlaneGeometry(2 * W + 30, 2 * L + 240), new T.MeshStandardMaterial({ color: '#5e5f5a', roughness: 1 }))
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
    const taxi = new T.Mesh(new T.PlaneGeometry(23, 2 * L - 200), new T.MeshStandardMaterial({ map: tex.clone(), roughness: .9 }))
    taxi.rotation.x = -PI / 2; taxi.position.set(-150, .03, 0); taxi.receiveShadow = true; group.add(taxi)
    decal(yellow, -150, 0, .3, 2 * L - 220)
    for (const z of [-L + 160, -500, 500, L - 160]) {
      const link = new T.Mesh(new T.PlaneGeometry(130, 20), taxi.material); link.rotation.x = -PI / 2; link.position.set(-87, .035, z); group.add(link)
      decal(yellow, -87, z, 128, .3, PI / 2)
    }
    const apron = new T.Mesh(new T.PlaneGeometry(240, 900), new T.MeshStandardMaterial({ color: '#7a7b76', roughness: .95 }))
    apron.rotation.x = -PI / 2; apron.position.set(-290, apronY - .02, 200); apron.receiveShadow = true; group.add(apron)

    // Hardened aircraft shelters.
    const shelterMat = new T.MeshStandardMaterial({ color: '#7e7a6f', roughness: .95 })
    for (let i = 0; i < 7; i++) {
      const z = -250 + i * 110, g = new T.CylinderGeometry(14, 14, 32, 18, 1, false, 0, PI)
      const m = new T.Mesh(g, shelterMat); m.rotation.set(0, 0, PI / 2); m.position.set(-370, 0, z); m.castShadow = m.receiveShadow = true; group.add(m)
      const door = new T.Mesh(new T.PlaneGeometry(22, 11), new T.MeshStandardMaterial({ color: '#3d4247', roughness: .7 }))
      door.position.set(-353.9, 5.5, z); door.rotation.y = PI / 2; group.add(door)
      solids.push({ min: new V3(-386, 0, z - 14), max: new V3(-354, 14, z + 14) })
    }
    // Control tower and buildings.
    box(-250, 0, -420, 9, 30, 9, '#c9c4b5')
    const cab = box(-250, 30, -420, 14, 6, 14, '#2c3a46'); cab.material.metalness = .6; cab.material.roughness = .2
    box(-250, 36, -420, 15, 1, 15, '#d7d2c4')
    box(-300, 0, -560, 60, 14, 34, '#b8b2a2'); box(-300, 0, -640, 40, 9, 26, '#a39d8d')
    for (let i = 0; i < 4; i++) box(-420, 0, 600 + i * 70, 48, 16, 52, '#8e9297')
    // Fuel tanks.
    for (let i = 0; i < 3; i++) { const t = new T.Mesh(new T.CylinderGeometry(9, 9, 10, 20), new T.MeshStandardMaterial({ color: '#d8d6ce', roughness: .6 })); t.position.set(-470, 5, -200 + i * 25); t.castShadow = true; group.add(t); solids.push({ min: new V3(-479, 0, -209 + i * 25), max: new V3(-461, 10, -191 + i * 25) }) }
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
    scene.add(group)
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
