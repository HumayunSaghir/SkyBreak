// Particles (smoke, fire, sparks, vapour), afterburner flames, tracers, explosions and debris.
'use strict'
const Effects = (() => {
  let scene, smoke, fire, tracers, flash, debris = [], wrecks = [], flames = [], projScale = 600, quality = 2
  let frags = [], shocks = [], pending = [], onBlast = null
  const fragGeo = new T.BoxGeometry(1, 1, 1), shockGeo = new T.SphereGeometry(1, 24, 12)
  const fragMats = ['#3b3e42', '#5c6066', '#24262a', '#7a7d80'].map(c => new T.MeshStandardMaterial({ color: c, metalness: .6, roughness: .55 }))

  function sprite(soft) {
    return canvasTexture(64, 64, (g) => {
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
      if (soft) { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.45, 'rgba(255,255,255,.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)') }
      else { gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.25, 'rgba(255,255,255,.8)'); gr.addColorStop(1, 'rgba(255,255,255,0)') }
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
      if (soft) for (let i = 0; i < 200; i++) { g.fillStyle = 'rgba(0,0,0,.05)'; g.beginPath(); g.arc(16 + Math.random() * 32, 16 + Math.random() * 32, 2 + Math.random() * 6, 0, TAU); g.fill() }
    }, false)
  }

  class Particles {
    constructor(cap, additive, tex) {
      this.cap = cap; this.n = 0; this.head = 0
      this.p = new Float32Array(cap * 3); this.v = new Float32Array(cap * 3); this.c = new Float32Array(cap * 4)
      this.s = new Float32Array(cap); this.life = new Float32Array(cap); this.max = new Float32Array(cap)
      this.grow = new Float32Array(cap); this.c0 = new Float32Array(cap * 4); this.c1 = new Float32Array(cap * 4); this.drag = new Float32Array(cap); this.buoy = new Float32Array(cap)
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.BufferAttribute(this.p, 3).setUsage(T.DynamicDrawUsage))
      g.setAttribute('color', new T.BufferAttribute(this.c, 4).setUsage(T.DynamicDrawUsage))
      g.setAttribute('size', new T.BufferAttribute(this.s, 1).setUsage(T.DynamicDrawUsage))
      this.mat = new T.ShaderMaterial({
        transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending, fog: true,
        uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, { map: { value: tex }, scale: { value: 600 }, maxPx: { value: 250 } }]),
        vertexShader: `attribute float size; attribute vec4 color; varying vec4 vC; uniform float scale, maxPx;
          #include <fog_pars_vertex>
          void main(){ vC=color; vec4 mvPosition=modelViewMatrix*vec4(position,1.);
            // Sprites are capped at a quarter of the screen height and fade as they reach it: a zoomed flyby
            // camera used to blow the exhaust smoke up to 900 px sprites stacked over the screen (stutter).
            float raw=size*scale/max(.1,-mvPosition.z); gl_PointSize=min(maxPx,raw); vC.a*=clamp(1.5-raw/maxPx*.5,0.,1.); gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
          }`,
        fragmentShader: `uniform sampler2D map; varying vec4 vC;
          #include <fog_pars_fragment>
          void main(){ vec4 t=texture2D(map,gl_PointCoord); gl_FragColor=vec4(vC.rgb,vC.a*t.a); if(gl_FragColor.a<.004)discard;
          #include <fog_fragment>
          }`
      })
      this.points = new T.Points(g, this.mat); this.points.frustumCulled = false; this.points.renderOrder = additive ? 7 : 6
      this.g = g
    }
    emit(pos, vel, life, size, grow, c0, c1, drag = .5, buoy = 0) {
      const i = this.head; this.head = (this.head + 1) % this.cap; this.n = min(this.cap, this.n + 1)
      this.p[i * 3] = pos.x; this.p[i * 3 + 1] = pos.y; this.p[i * 3 + 2] = pos.z
      this.v[i * 3] = vel.x; this.v[i * 3 + 1] = vel.y; this.v[i * 3 + 2] = vel.z
      this.life[i] = 0; this.max[i] = life; this.s[i] = size; this.grow[i] = grow; this.drag[i] = drag; this.buoy[i] = buoy
      this.c0.set(c0, i * 4); this.c1.set(c1, i * 4)
    }
    update(dt) {
      for (let i = 0; i < this.cap; i++) {
        if (this.max[i] <= 0) continue
        const l = (this.life[i] += dt), t = l / this.max[i]
        if (t >= 1) { this.max[i] = 0; this.c[i * 4 + 3] = 0; this.s[i] = 0; continue }
        const d = exp(-this.drag[i] * dt)
        this.v[i * 3] *= d; this.v[i * 3 + 1] = this.v[i * 3 + 1] * d + this.buoy[i] * dt; this.v[i * 3 + 2] *= d
        this.p[i * 3] += this.v[i * 3] * dt; this.p[i * 3 + 1] += this.v[i * 3 + 1] * dt; this.p[i * 3 + 2] += this.v[i * 3 + 2] * dt
        this.s[i] += this.grow[i] * dt
        for (let k = 0; k < 4; k++) this.c[i * 4 + k] = lerp(this.c0[i * 4 + k], this.c1[i * 4 + k], t)
        this.c[i * 4 + 3] *= t < .1 ? t / .1 : 1
      }
      for (const n of ['position', 'color', 'size']) this.g.attributes[n].needsUpdate = true
    }
    clear() { this.max.fill(0); this.c.fill(0); this.s.fill(0) }
  }

  // ---- Exhaust plume -------------------------------------------------------------------------
  // Unit-length lathe (radius 1 at the nozzle, z from 0 to 1 aft) shared by every layer.
  const plumeGeo = (() => {
    const prof = [[.84, 0], [.92, .05], [.9, .16], [.8, .32], [.64, .5], [.44, .68], [.25, .84], [.09, .96], [.01, 1]]
    return new T.LatheGeometry(prof.map(([r, z]) => new T.Vector2(r, z)), 28).rotateX(PI / 2)
  })()
  const plumeShader = {
    vertexShader: `varying float vZ; varying vec3 vN, vV;
      void main(){ vZ=position.z; vec4 mv=modelViewMatrix*vec4(position,1.); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 colA,colB; uniform float alpha,diamonds,nD,time,seed,fade;
      varying float vZ; varying vec3 vN, vV;
      void main(){
        float z=vZ;
        float rim=abs(dot(normalize(vN),normalize(vV)));
        float soft=pow(rim,1.6);                       // soft silhouette: no hard tube edge
        float along=smoothstep(0.,.05,z)*pow(1.-z,fade);
        float t=time*1.7+seed;
        float flick=.82+.1*sin(t*41.+z*27.)+.08*sin(t*67.-z*49.);
        float dia=1.+diamonds*pow(.5+.5*cos(z*nD*6.2832),14.)*(1.-z*.9);
        vec3 col=mix(colA,colB,smoothstep(0.,1.,z));
        float a=alpha*soft*along*flick*dia;
        gl_FragColor=vec4(col*a,a);
      }`
  }
  const plumeLayer = (colA, colB, alpha, diamonds, fade, additive = true) => new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: additive ? T.AdditiveBlending : T.NormalBlending, premultipliedAlpha: true, fog: false,
    uniforms: { colA: { value: new T.Color(colA) }, colB: { value: new T.Color(colB) }, alpha: { value: alpha }, diamonds: { value: diamonds }, nD: { value: 5 }, time: { value: 0 }, seed: { value: Math.random() * 100 }, fade: { value: fade } },
    vertexShader: plumeShader.vertexShader, fragmentShader: plumeShader.fragmentShader
  })
  const glowTex = (() => canvasTexture(64, 64, g => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.2, 'rgba(255,255,255,.55)'); gr.addColorStop(.5, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64)
  }, false))()

  function attachFlames(model) {
    const out = []
    for (const n of model.userData.parts.nozzles) {
      const grp = new T.Group(); grp.position.set(n.x, n.y, n.z - .05)
      if (n.flat) grp.scale.set(1.3, .55, 1)
      // Layers: outer envelope, main body, hot core.
      const layers = [
        { m: new T.Mesh(plumeGeo, plumeLayer('#ffa64a', '#ff5a1a', .35, .2, 1.4, false)), r: 1.0, l: 1.0 },
        { m: new T.Mesh(plumeGeo, plumeLayer('#ffd27a', '#ff8a2a', .55, 1.4, 1.1)), r: .8, l: .8 },
        { m: new T.Mesh(plumeGeo, plumeLayer('#bfd8ff', '#ffc890', .9, 2.2, 1.0)), r: .52, l: .42 }
      ]
      for (const L of layers) { L.m.renderOrder = 8; L.m.frustumCulled = false; grp.add(L.m) }
      // Hot nozzle interior and a camera-facing glow.
      const disc = new T.Mesh(new T.CircleGeometry(n.r * .8, 24), new T.MeshBasicMaterial({ color: '#ff6a1a', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false }))
      disc.position.set(n.x, n.y, n.cap ? n.z + .015 : n.z - .45); if (n.flat) disc.scale.set(1.3, .55, 1)
      const glow = new T.Sprite(new T.SpriteMaterial({ map: glowTex, color: '#ffb066', transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, fog: false }))
      glow.position.set(n.x, n.y, n.z + n.r * .6); glow.renderOrder = 9
      model.add(grp, disc, glow)
      out.push({ grp, layers, disc, glow, r: n.r })
    }
    model.userData.flames = out
    flames.push(model)
  }

  // a.ab: afterburner level 0..1 (staged by the engine model), a.rpm: spool.
  function updateFlames(model, a, t) {
    const tod = World.state.tod, night = tod ? tod.night : 0
    const day = 1 - night * .75
    const sigma = atmosphere(a.pos.y).sigma
    const mil = clamp((a.rpm - .9) / .1, 0, 1), ab = a.ab
    for (const f of model.userData.flames || []) {
      // Plume length (in nozzle radii): grows with afterburner stage and with altitude (under-expanded jet).
      const altK = 1 + (1 - sigma) * .7, wide = 1 + (1 - sigma) * .35
      const L = f.r * (ab > .02 ? (5 + 9 * ab) * altK : 2.2) * (1 + (Math.random() - .5) * .06)
      const R = f.r * (ab > .02 ? wide : .8)
      const vis = ab > .02 ? (.35 + .65 * ab) * (night ? 1.25 : .9) : mil * .12 * (night ? 1 : .25)
      f.grp.visible = vis > .01
      for (let i = 0; i < f.layers.length; i++) {
        const Ly = f.layers[i], u = Ly.m.material.uniforms
        Ly.m.scale.set(R * Ly.r, R * Ly.r, L * Ly.l)
        u.time.value = t
        u.nD.value = L * Ly.l / (f.r * 2.1)            // diamond spacing ~1 nozzle diameter
        u.diamonds.value = [.2, 1.4, 2.2][i] * smooth(.3, 1, ab) * (.4 + .6 * sigma)
        u.alpha.value = [.55, 1.0, 1.4][i] * vis * (i === 2 ? smooth(.1, .6, ab) : 1)
      }
      f.disc.material.opacity = clamp(.25 * mil + .9 * ab, 0, 1) * (night ? 1 : .8)
      f.disc.material.color.setRGB(1, .35 + .45 * ab, .1 + .5 * ab)
      const gs = f.r * (1.1 + 2.4 * ab) * (night ? 1.4 : 1)
      f.glow.scale.set(gs, gs, 1)
      f.glow.material.opacity = (ab * .55 + mil * .05) * (night ? 1 : .5)
    }
  }

  function init(sc, q) {
    if (smoke) return
    scene = sc; quality = q
    const soft = sprite(true), hot = sprite(false)
    smoke = new Particles([1500, 3000, 4500, 6000][q], false, soft)
    fire = new Particles([800, 1500, 2200, 3000][q], true, hot)
    scene.add(smoke.points, fire.points)
    const tg = new T.BufferGeometry(), tp = new Float32Array(600 * 6)
    tg.setAttribute('position', new T.BufferAttribute(tp, 3).setUsage(T.DynamicDrawUsage))
    tracers = new T.LineSegments(tg, new T.LineBasicMaterial({ color: '#ffd27a', transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false }))
    tracers.frustumCulled = false; tracers.userData = { list: [], buf: tp }
    scene.add(tracers)
    flash = new T.PointLight('#ffaa55', 0, 900, 1.6); scene.add(flash)
  }
  function resize(h, fov) { projScale = h / (2 * tan(fov * DEG / 2)); if (smoke) { for (const s of [smoke, fire]) { s.mat.uniforms.scale.value = projScale; s.mat.uniforms.maxPx.value = h * .25 } } }

  const tmpV = new V3(), tmpP = new V3()
  const C = {
    smokeDark: [.13, .12, .12, .75], smokeDarkEnd: [.35, .34, .33, 0], smokeGrey: [.55, .55, .56, .55], smokeGreyEnd: [.7, .7, .72, 0],
    white: [.95, .96, 1, .5], whiteEnd: [1, 1, 1, 0], fire: [1, .75, .35, 1], fireEnd: [.6, .12, .03, 0], spark: [1, .9, .55, 1], sparkEnd: [1, .4, .1, 0],
    flare: [1, .95, .8, 1], flareEnd: [1, .6, .3, 0], water: [.9, .95, 1, .8], waterEnd: [.9, .95, 1, 0], dust: [.55, .5, .42, .6], dustEnd: [.6, .55, .5, 0]
  }

  // Burning fragments: small tumbling pieces on ballistic paths trailing fire and smoke.
  function fragments(pos, vel, n, speed = 60, burn = .6) {
    for (let i = 0; i < n; i++) {
      const m = new T.Mesh(fragGeo, fragMats[i % 4]), sz = rand(.15, .9)
      m.scale.set(sz * rand(.6, 2.2), sz * rand(.05, .3), sz * rand(.6, 1.8)); m.position.copy(pos); m.castShadow = true
      scene.add(m)
      frags.push({ m, v: tmpV.set(rand(-1, 1), rand(-.3, 1.1), rand(-1, 1)).normalize().multiplyScalar(rand(.3, 1) * speed).addScaledVector(vel, .6).clone(), w: new V3(rand(-12, 12), rand(-12, 12), rand(-12, 12)), t: 0, life: rand(2.5, 6), burn: Math.random() < burn, drag: rand(.4, 1.4) })
    }
  }
  // Fireball sequence: blast flash, expanding shock sphere, main fireball, rolling smoke,
  // secondary blasts (fuel cells, ammunition) and a shower of burning fragments.
  function explosion(pos, vel, size = 1, ground = false, secondary = true) {
    const k = size
    // Brief white-orange flash (a fraction of a second), not a glowing dome.
    for (let i = 0; i < 6 * k; i++) { tmpV.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(4 * k).addScaledVector(vel, .3); fire.emit(pos, tmpV, rand(.08, .16), rand(7, 11) * k, 18 * k, [1, .95, .8, 1], [1, .55, .2, 0], 0, 0) }
    // Fuel fireball: short-lived, rolls outward then up, darkening into soot.
    for (let i = 0; i < 26 * k; i++) {
      tmpV.set(rand(-1, 1), rand(-.5, 1), rand(-1, 1)).normalize().multiplyScalar(rand(5, 24) * k).addScaledVector(vel, .4)
      fire.emit(pos, tmpV, rand(.45, 1.1), rand(4, 9) * k, rand(5, 11) * k, [1, .68, .3, .95], [.45, .1, .03, 0], 2.6, 5)
    }
    // Heavy black/brown smoke that lingers and drifts up.
    for (let i = 0; i < 34 * k; i++) {
      tmpV.set(rand(-1, 1), rand(-.2, 1), rand(-1, 1)).normalize().multiplyScalar(rand(3, 14) * k).addScaledVector(vel, .25)
      smoke.emit(pos, tmpV, rand(4, 9), rand(6, 11) * k, rand(4, 8) * k, [.1, .09, .08, .8], [.32, .3, .29, 0], 1.2, 2)
    }
    // A few sparks and pieces of debris.
    for (let i = 0; i < 24; i++) {
      tmpV.set(rand(-1, 1), rand(-.3, 1), rand(-1, 1)).normalize().multiplyScalar(rand(30, 90)).addScaledVector(vel, .5)
      fire.emit(pos, tmpV, rand(.4, 1.2), rand(.4, .9), 0, C.spark, C.sparkEnd, 1.2, -9.8)
    }
    fragments(pos, vel, round(rand(4, 8) * k), 45 * k, .6)
    if (secondary && k >= .8 && Math.random() < .6) pending.push({ t: rand(.3, .9), pos: pos.clone().add(tmpV.set(rand(-1, 1), rand(-.5, 1), rand(-1, 1)).multiplyScalar(4 * k)), vel: vel.clone().multiplyScalar(.5), k: k * rand(.25, .4) })
    if (ground) for (let i = 0; i < 24 * k; i++) { tmpV.set(rand(-1, 1), rand(.2, 1.2), rand(-1, 1)).multiplyScalar(rand(8, 24)); smoke.emit(pos, tmpV, rand(3, 6), 8, 8, C.dust, C.dustEnd, 1.2, 1) }
    if (onBlast) onBlast(pos, k * .6)
    flash.position.copy(pos); flash.color.set('#ffaa55'); flash.intensity = 6e4 * k; flash.userData.t = 0
  }
  function splash(pos) { for (let i = 0; i < 80; i++) { tmpV.set(rand(-1, 1) * 8, rand(15, 45), rand(-1, 1) * 8); smoke.emit(pos, tmpV, rand(1.5, 3.5), 4, 6, C.water, C.waterEnd, .8, -9.8) } }
  function sparks(pos, vel, n = 10) { for (let i = 0; i < n; i++) { tmpV.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(30).addScaledVector(vel, .8); fire.emit(pos, tmpV, rand(.2, .6), .5, 0, C.spark, C.sparkEnd, 1, -9.8) } }
  function puff(pos, vel, kind, size = 1) {
    if (kind === 'missile') smoke.emit(pos, vel, rand(4, 7), 1.8 * size, 2.2, [.9, .9, .91, .42], [.92, .92, .94, 0], .6, .3)
    else if (kind === 'missileFire') fire.emit(pos, vel, .12, 1.6 * size, -4, [1, .8, .5, 1], [1, .4, .1, 0], 0, 0)
    else if (kind === 'damage') smoke.emit(pos, vel, rand(2, 4), 2 * size, 4, C.smokeDark, C.smokeDarkEnd, .4, 1)
    else if (kind === 'fire') fire.emit(pos, vel, rand(.3, .7), 2.2 * size, 1, C.fire, C.fireEnd, .3, 2)
    else if (kind === 'contrail') smoke.emit(pos, vel, rand(5, 9), 1.2 * size, 1.6, [1, 1, 1, .35], [1, 1, 1, 0], .05, 0)
    else if (kind === 'vortex') smoke.emit(pos, vel, rand(.4, .9), .35 * size, .6, [1, 1, 1, .45], [1, 1, 1, 0], .2, 0)
    else if (kind === 'vapor') smoke.emit(pos, vel, rand(.15, .35), 1.6 * size, 5, [1, 1, 1, .25], [1, 1, 1, 0], .5, 0)
    else if (kind === 'flare') fire.emit(pos, vel, .25, 2.5 * size, -2, C.flare, C.flareEnd, 0, 0)
    else if (kind === 'flareSmoke') smoke.emit(pos, vel, rand(1.5, 3), .8, 2.5, [.9, .9, .9, .5], [.9, .9, .9, 0], .3, 0)
    else if (kind === 'dust') smoke.emit(pos, vel, rand(1, 2), 2 * size, 4, C.dust, C.dustEnd, 1.5, .5)
    else if (kind === 'tyre') smoke.emit(pos, vel, rand(.8, 1.6), 1.2, 3, [.8, .8, .8, .5], [.85, .85, .85, 0], 1.5, .2)
  }

  // Decoy flare visuals: white-hot magnesium core with a flickering halo, dripping sparks and a
  // dense white smoke trail laid continuously along its path. Physics lives in Weapons.
  let flareTex = null, flareHaloTex = null
  function flareVisual(d, dt, burn) {
    if (!d.fx) {
      // Crisp white-hot core (sharp edge, small) and a separate tight warm glow.
      if (!flareTex) flareTex = canvasTexture(64, 64, g => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.16, 'rgba(255,255,250,1)'); gr.addColorStop(.26, 'rgba(255,244,214,.75)'); gr.addColorStop(.4, 'rgba(255,214,150,.14)'); gr.addColorStop(.62, 'rgba(255,190,120,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64) }, false)
      if (!flareHaloTex) flareHaloTex = canvasTexture(64, 64, g => { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,230,190,.9)'); gr.addColorStop(.3, 'rgba(255,200,140,.3)'); gr.addColorStop(1, 'rgba(255,170,100,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64) }, false)
      const mk = (tex, col, op) => { const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, color: col, transparent: true, opacity: op, depthWrite: false, blending: T.AdditiveBlending, fog: false })); scene.add(sp); return sp }
      d.fx = { core: mk(flareTex, '#ffffff', 1), halo: mk(flareHaloTex, '#ffb070', .2), prev: d.pos.clone() }
    }
    const fx = d.fx, night = World.state.tod && World.state.tod.night
    const fl = .9 + .2 * Math.random()
    fx.core.position.copy(d.pos); fx.halo.position.copy(d.pos)
    fx.core.scale.setScalar(2.1 * burn * fl); fx.core.material.opacity = min(1, burn * 1.3)
    fx.halo.scale.setScalar((night ? 9 : 4.5) * burn * (.92 + .16 * Math.random())); fx.halo.material.opacity = (night ? .45 : .16) * burn
    if (burn > .05) {
      // Fire tail: short-lived hot particles shed backwards along the flare's motion relative to the air.
      const n = min(6, max(1, ceil(dt * 240)))
      for (let i = 0; i < n; i++) fire.emit(tmpV.copy(fx.prev).lerp(d.pos, i / n), _fv.copy(d.vel).multiplyScalar(.82), rand(.08, .16), rand(.5, .85) * burn, -1.5, [1, .93, .75, .95], [1, .55, .2, 0], 2.5, 0)
      // Smoke trail: dense white puffs every ≤1 m along the path, slightly shaded so they read against the ground.
      const seg = tmpP.copy(d.pos).sub(fx.prev), L = seg.length(), m = min(18, max(1, ceil(L / 1)))
      for (let i = 1; i <= m; i++) smoke.emit(tmpV.copy(fx.prev).addScaledVector(seg, i / m), _fv.set(rand(-.5, .5), rand(.2, .8), rand(-.5, .5)), rand(4, 7), (1.3 + rand(0, .6)) * (.6 + .4 * burn), 2.6, [.93, .93, .95, .85 * burn], [.86, .87, .9, 0], .4, .35)
      if (Math.random() < dt * 16 * burn) fire.emit(d.pos, _fv.set(rand(-3, 3), rand(-6, -1), rand(-3, 3)), rand(.3, .6), .35, -.3, C.spark, C.sparkEnd, .8, -9.8)
    }
    fx.prev.copy(d.pos)
    if (night && flash.intensity < 2e3 * burn) { flash.position.copy(d.pos); flash.color.set('#ffe2b8'); flash.intensity = 2e3 * burn }
  }
  function flareRemove(d) { if (!d.fx) return; for (const sp of [d.fx.core, d.fx.halo]) { scene.remove(sp); sp.material.dispose() } d.fx = null }
  const _fv = new V3()

  // Gun rounds: tracers with ballistic drop; returns ids for hit tests.
  function tracer(pos, vel, owner) { tracers.userData.list.push({ p: pos.clone(), v: vel.clone(), t: 0, owner }) }

  // Breakaway debris from a destroyed aircraft model.
  function breakUp(model, vel, burning = true) {
    const parts = []
    model.updateMatrixWorld(true)
    const detach = (obj, spin) => {
      const wpos = new V3(), wq = new Q4(), ws = new V3()
      obj.matrixWorld.decompose(wpos, wq, ws)
      obj.removeFromParent(); scene.add(obj)
      obj.position.copy(wpos); obj.quaternion.copy(wq); obj.scale.copy(ws)
      parts.push({ obj, v: vel.clone().add(new V3(rand(-1, 1), rand(-.2, 1), rand(-1, 1)).multiplyScalar(spin)), w: new V3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(rand(2, 7)), t: 0, burning: burning && Math.random() < .6, rest: false })
    }
    const P = model.userData.parts
    if (P.glbRoot) {
      const semi = model.userData.spec ? model.userData.spec.semi : 5, cands = []
      P.glbRoot.traverse(o => { if (o.isMesh && o.visible) { const c = new T.Box3().setFromObject(o).getCenter(new V3()); model.worldToLocal(c); if (abs(c.x) > semi * .4 || c.z > 3.5) cands.push(o) } })
      for (const o of cands.slice(0, 14)) if (Math.random() < .75) detach(o, 22)
    }
    for (const m of [...P.wingMeshes, ...P.stabs, ...P.canards, ...P.finMeshes, ...P.wings]) if (m.parent) detach(m, 18)
    for (const m of P.stores) if (m.parent) detach(m, 10)
    detach(model, 4)
    parts.at(-1).w.multiplyScalar(.6)
    fragments(parts.at(-1).obj.position, vel, 16, 45, .8)
    parts.at(-1).burning = true; parts.at(-1).main = true
    debris.push(...parts)
  }

  function wreck(pos) {
    wrecks.push({ pos: pos.clone(), t: 0 })
    const scorch = new T.Mesh(new T.CircleGeometry(14, 20), new T.MeshBasicMaterial({ color: '#141210', transparent: true, opacity: .75, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }))
    scorch.rotation.x = -PI / 2; scorch.position.set(pos.x, World.surfaceAt(pos.x, pos.z) + .3, pos.z); scene.add(scorch)
    wrecks.at(-1).scorch = scorch
  }

  // ---- Missile smoke trails ------------------------------------------------------------------
  // A continuous camera-facing ribbon through points laid every few metres. Each point remembers
  // when it was laid, so the smoke widens, rises a little and thins out with age.
  const TRAIL_CAP = 1200, TRAIL_LIFE = 14
  let trails = [], trailNow = 0, trailIndex = null
  const trailMat = () => new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide, fog: true,
    uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, { now: { value: 0 }, life: { value: TRAIL_LIFE }, w0: { value: 1.8 }, grow: { value: 1.5 }, alpha: { value: .82 }, sunDir: { value: new V3(0, 1, 0) }, lit: { value: new T.Color(1, 1, 1) }, shade: { value: new T.Color('#8f9cad') } }]),
    vertexShader: `attribute vec3 tang; attribute float side, birth, dist; uniform float now, w0, grow, life;
      varying float vSide, vAge, vDist; varying vec3 vN;
      #include <fog_pars_vertex>
      void main(){
        float age = max(0., now - birth);
        vec3 p = position + vec3(0., .35 * age, 0.);
        vec3 v = normalize(cameraPosition - p);
        vec3 o = normalize(cross(tang, v) + vec3(1e-5));
        float w = w0 + grow * age + .04 * age * age;
        p += o * side * w * .5;
        vSide = side; vAge = age / life; vDist = dist;
        // Normal of the smoke column at this point across the ribbon: toward the viewer in the middle, sideways at the edges.
        vN = normalize(v * (1. - abs(side)) * .6 + o * side);
        vec4 mvPosition = viewMatrix * vec4(p, 1.);
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float alpha; uniform vec3 sunDir, lit, shade; varying float vSide, vAge, vDist; varying vec3 vN;
      #include <fog_pars_fragment>
      float h(float x){ return fract(sin(x * 12.9898) * 43758.5453); }
      float n1(float x){ float i = floor(x), f = fract(x); f = f * f * (3. - 2. * f); return mix(h(i), h(i + 1.), f); }
      void main(){
        float edge = 1. - vSide * vSide; edge = edge * (1.5 - .5 * edge);
        float lumpy = .55 + .45 * n1(vDist * .045) * (.55 + .45 * n1(vDist * .17 + 7.));
        float fade = (1. - smoothstep(.0, 1., vAge)) * smoothstep(0., .015, vAge);
        float a = alpha * edge * lumpy * fade;
        if (a < .004) discard;
        // Sunlit side white, shadow side blue-grey (sky-lit); thinning old smoke greys toward the shadow tone.
        float sunK = clamp(dot(normalize(vN), sunDir) * .5 + .5, 0., 1.);
        vec3 col = mix(shade, lit, sunK * (1. - .35 * vAge));
        gl_FragColor = vec4(col * .96, a);
        #include <fog_fragment>
      }`
  })
  function trailStart(kind) {
    if (!trailIndex) { const ix = new Uint32Array((TRAIL_CAP - 1) * 6); for (let i = 0; i < TRAIL_CAP - 1; i++) ix.set([i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2], i * 6); trailIndex = new T.BufferAttribute(ix, 1) }
    const g = new T.BufferGeometry(), V = TRAIL_CAP * 2
    const att = (n, k) => { const a = new T.BufferAttribute(new Float32Array(V * k), k).setUsage(T.DynamicDrawUsage); g.setAttribute(n, a); return a }
    const t = { pos: att('position', 3), tang: att('tang', 3), side: att('side', 1), birth: att('birth', 1), dist: att('dist', 1), n: 0, last: null, len: 0, ended: false, endT: 0 }
    for (let i = 0; i < V; i++) t.side.array[i] = i % 2 ? 1 : -1
    t.side.needsUpdate = true
    g.setIndex(trailIndex); g.setDrawRange(0, 0)
    t.mesh = new T.Mesh(g, trailMat()); t.mesh.frustumCulled = false; t.mesh.renderOrder = 5
    if (kind === 'rdr') { t.mesh.material.uniforms.w0.value = 2.1; t.mesh.material.uniforms.alpha.value = .75 }
    scene.add(t.mesh); trails.push(t)
    return t
  }
  function trailPush(t, p) {
    if (t.ended || t.n >= TRAIL_CAP) return
    if (t.last && t.last.distanceToSquared(p) < 36) return            // one point every 6 m
    const i = t.n
    if (t.last) {
      const d = tmpV.copy(p).sub(t.last), l = d.length(); t.len += l; d.divideScalar(l || 1)
      for (const k of [i * 2 - 2, i * 2 - 1, i * 2, i * 2 + 1]) if (k >= 0) t.tang.setXYZ(k, d.x, d.y, d.z)
      t.last.copy(p)
    } else t.last = p.clone()
    for (const k of [i * 2, i * 2 + 1]) { t.pos.setXYZ(k, p.x, p.y, p.z); t.birth.setX(k, trailNow); t.dist.setX(k, t.len) }
    t.n++
    t.pos.needsUpdate = t.tang.needsUpdate = t.birth.needsUpdate = t.dist.needsUpdate = true
    if (t.n > 1) t.mesh.geometry.setDrawRange(0, (t.n - 1) * 6)
  }
  function trailEnd(t) { if (t && !t.ended) { t.ended = true; t.endT = trailNow } }
  function trailsUpdate(dt) {
    trailNow += dt
    for (let i = trails.length - 1; i >= 0; i--) {
      const t = trails[i], u = t.mesh.material.uniforms; u.now.value = trailNow
      const L = World.state.smokeLight; if (L) { u.sunDir.value.copy(L.sunDir); u.lit.value.copy(L.lit); u.shade.value.copy(L.shade) }
      if (t.ended && trailNow - t.endT > TRAIL_LIFE) { scene.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose(); trails.splice(i, 1) }
    }
  }
  function trailsClear() { for (const t of trails) { scene.remove(t.mesh); t.mesh.geometry.dispose(); t.mesh.material.dispose() } trails = [] }

  function update(dt, camPos, hitTest) {
    smoke.update(dt); fire.update(dt); trailsUpdate(dt)
    for (let i = pending.length - 1; i >= 0; i--) { const p = pending[i]; p.t -= dt; p.pos.addScaledVector(p.vel, dt); if (p.t <= 0) { pending.splice(i, 1); explosion(p.pos, p.vel, p.k, false, false); Sound.fx.explosion(p.pos.distanceTo(camPos), p.k) } }
    for (let i = shocks.length - 1; i >= 0; i--) { const s = shocks[i]; s.t += dt; s.m.scale.setScalar((2 + s.t * 220) * s.k); s.m.material.opacity = .55 * max(0, 1 - s.t / .22); if (s.t > .22) { scene.remove(s.m); s.m.material.dispose(); shocks.splice(i, 1) } }
    for (let i = frags.length - 1; i >= 0; i--) {
      const f = frags[i]; f.t += dt
      f.v.y -= G0 * dt; f.v.multiplyScalar(1 - f.drag * .25 * dt); f.m.position.addScaledVector(f.v, dt)
      const w = f.w.length(); f.m.quaternion.multiply(_qf.setFromAxisAngle(tmpV.copy(f.w).divideScalar(w), w * dt))
      if (f.burn && f.t < f.life * .8 && Math.random() < dt * 40) { puff(f.m.position, tmpV.set(0, 1, 0), 'fire', .5); if (Math.random() < .5) smoke.emit(f.m.position, tmpV.set(0, 1.5, 0), rand(1.5, 3), 1.2, 3, C.smokeDark, C.smokeDarkEnd, .3, 1) }
      const g = World.surfaceAt(f.m.position.x, f.m.position.z)
      if (f.m.position.y < g + .1) { f.m.position.y = g + .1; if (f.v.length() > 8) { puff(f.m.position, tmpV.set(0, 3, 0), 'dust', .8); f.v.y = abs(f.v.y) * .3; f.v.multiplyScalar(.45); f.w.multiplyScalar(.5) } else { f.v.set(0, 0, 0); f.w.set(0, 0, 0) } }
      if (f.t > f.life + 20) { scene.remove(f.m); frags.splice(i, 1) }
    }
    if (flash.intensity > 0) { flash.userData.t += dt; flash.intensity = max(0, flash.intensity * exp(-dt * 7)); if (flash.intensity < 50) flash.intensity = 0 }
    // Tracers.
    const L = tracers.userData.list, buf = tracers.userData.buf
    let n = 0
    for (let i = L.length - 1; i >= 0; i--) {
      const r = L[i]
      r.t += dt
      tmpP.copy(r.p)
      r.v.y -= G0 * dt; r.v.multiplyScalar(1 - .12 * dt)
      r.p.addScaledVector(r.v, dt)
      let dead = r.t > 3 || r.p.y < World.surfaceAt(r.p.x, r.p.z)
      if (!dead && hitTest && hitTest(tmpP, r.p, r.owner)) dead = true
      if (dead) { if (r.t <= 3 && !r.hitAir) { const g = World.surfaceAt(r.p.x, r.p.z); if (r.p.y < g + 1) { puff(r.p.setY(g + .5), tmpV.set(0, 4, 0), 'dust', .6) } } L.splice(i, 1); continue }
      if (n < 600) { const tail = tmpV.copy(r.v).multiplyScalar(-.022); buf.set([r.p.x, r.p.y, r.p.z, r.p.x + tail.x, r.p.y + tail.y, r.p.z + tail.z], n * 6); n++ }
    }
    buf.fill(0, n * 6)
    tracers.geometry.attributes.position.needsUpdate = true
    tracers.geometry.setDrawRange(0, n * 2)
    // Debris physics.
    for (const d of debris) {
      if (d.rest) { if (d.burning && Math.random() < dt * 8) puff(d.obj.position, tmpV.set(rand(-1, 1), 6, rand(-1, 1)), 'damage', 2.5); continue }
      d.t += dt
      d.v.y -= G0 * dt; d.v.multiplyScalar(1 - .25 * dt)
      d.obj.position.addScaledVector(d.v, dt)
      const w = d.w.length(); if (w > 0) d.obj.quaternion.multiply(new Q4().setFromAxisAngle(tmpV.copy(d.w).divideScalar(w), w * dt))
      if (d.burning && Math.random() < dt * 30) { puff(d.obj.position, tmpV.set(0, 2, 0), 'damage', 1.8); puff(d.obj.position, tmpV.set(0, 1, 0), 'fire', 1.2) }
      const g = World.surfaceAt(d.obj.position.x, d.obj.position.z)
      if (d.obj.position.y < g + .5) {
        if (World.isWater(d.obj.position.x, d.obj.position.z)) { splash(d.obj.position); d.obj.visible = false; d.rest = true; d.burning = false; continue }
        d.obj.position.y = g + .5
        if (d.v.length() > 15) { if (d.main) { explosion(d.obj.position, tmpV.set(0, 0, 0), 1.3, true); Sound.fx.explosion(d.obj.position.distanceTo(camPos), 1.3); wreck(d.obj.position) } d.v.y = abs(d.v.y) * .25; d.v.multiplyScalar(.35); d.w.multiplyScalar(.4) }
        else { d.rest = true }
      }
    }
    for (const w of wrecks) { w.t += dt; if (w.t < 90 && Math.random() < dt * 10) { puff(w.pos, tmpV.set(rand(-2, 2), 7, rand(-2, 2)), 'damage', 4); if (w.t < 25 && Math.random() < .5) puff(w.pos, tmpV.set(0, 3, 0), 'fire', 2.5) } }
  }

  function clear() {
    smoke && smoke.clear(); fire && fire.clear(); trailsClear()
    if (tracers) tracers.userData.list.length = 0
    for (const d of debris) { scene.remove(d.obj); disposeTree(d.obj) }
    for (const f of frags) scene.remove(f.m)
    for (const s of shocks) { scene.remove(s.m); s.m.material.dispose() }
    frags = []; shocks = []; pending = []
    for (const w of wrecks) if (w.scorch) { scene.remove(w.scorch); w.scorch.geometry.dispose() }
    debris = []; wrecks = []; flames = []
  }

  const _qf = new Q4()
  return { trailStart, trailPush, trailEnd, flareVisual, flareRemove, set onBlast(f) { onBlast = f }, fragments, init, resize, update, explosion, splash, sparks, puff, tracer, breakUp, wreck, attachFlames, updateFlames, clear, get tracerList() { return tracers.userData.list } }
})()
