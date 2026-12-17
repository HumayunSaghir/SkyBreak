// Game session: modes, main loop, cameras, combat waves, scoring.
'use strict'
const MODES = [
  { id: 'free', name: 'Free flight', desc: 'Take off from the base, fly anywhere and land back on the runway.' },
  { id: 'combat', name: 'Combat', desc: 'Scramble and fight stage after stage: 1 bandit, then 2, then 3… Any of the 20 jets may come at you. You are rearmed in the air between stages.' },
  { id: 'landing', name: 'Landing', desc: 'Start on a 10 km final approach. Follow the ILS and PAPI lights and touch down gently.' },
  { id: 'school', name: 'Flight school', desc: 'Step-by-step lessons: take-off, turning, thrust, guns, missiles and flares, then lock and shoot down a practice target.' }
]
const RANKS = [[0, 'Cadet'], [500, 'Lieutenant'], [1500, 'Captain'], [3000, 'Major'], [5000, 'Lt. Colonel'], [7500, 'Colonel'], [10000, 'Ace']]

const Game = (() => {
  const canvas = $('#view')
  const renderer = new T.WebGLRenderer({ canvas, antialias: save.quality > 0, powerPreference: 'high-performance', alpha: true })
  Models.setRenderer(renderer)
  renderer.outputColorSpace = T.SRGBColorSpace
  // Colour grade: filmic ACES, then vibrance and a soft S-curve in display space
  // (richer greens, deeper sea, cleaner highlights). Runs inside every shader's tone-mapping step: free.
  T.ShaderChunk.tonemapping_pars_fragment = T.ShaderChunk.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }',
    `vec3 CustomToneMapping( vec3 color ) {
      vec3 c = ACESFilmicToneMapping( color );
      float l = dot( c, vec3( .2126, .7152, .0722 ) );
      float mx = max( c.r, max( c.g, c.b ) ), sat = ( mx - min( c.r, min( c.g, c.b ) ) ) / ( mx + 1e-4 );
      c = max( mix( vec3( l ), c, 1. + .24 * ( 1. - smoothstep( .15, .7, sat ) ) ), 0. );   // vibrance: lifts muted haze, sea and sky, leaves strong greens alone
      vec3 p = sqrt( c ); p = mix( p, p * p * ( 3. - 2. * p ), .24 );
      return clamp( p * p, 0., 1. );
    }`)
  renderer.toneMapping = T.CustomToneMapping
  renderer.shadowMap.type = T.PCFShadowMap   // PCF soft sampled the map many times on every lit pixel (~20% of an Ultra frame)
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(62, 1, 1.5, 90000)
  const menuScene = new T.Scene(), menuCam = new T.PerspectiveCamera(30, 1, .5, 600)
  let previewId = null, state = 'menu', S = null, last = performance.now(), preview = null, orbit = { yaw: 2.3, pitch: .25, auto: true }, fpsAcc = [0, 0], fps = 60

  // ---- Menu preview scene ----
  menuScene.add(new T.HemisphereLight('#dbe8ff', '#4b4134', .9))
  const key = new T.DirectionalLight('#ffd6a8', 2.9); key.position.set(-30, 25, -20); key.castShadow = true
  // Bias against self-shadow acne: thin surfaces (tail fins) otherwise flicker as the jet turns.
  key.shadow.bias = -.0006; key.shadow.normalBias = .035
  key.shadow.mapSize.set(2048, 2048); Object.assign(key.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 120 })
  menuScene.add(key)
  const rim = new T.DirectionalLight('#8fb7ff', 1.4); rim.position.set(25, 10, 30); menuScene.add(rim)
  const catcher = new T.Mesh(new T.CircleGeometry(60, 64), new T.ShadowMaterial({ opacity: .35 })); catcher.rotation.x = -PI / 2; catcher.receiveShadow = true; menuScene.add(catcher)
  // Display turntable: brushed-metal disc with engraved rings, glowing edge, slow rotation.
  const turntable = new T.Group(); menuScene.add(turntable)
  const DISC_H = .32
  const discTop = canvasTexture(1024, 1024, (g, W) => {
    const c = W / 2
    const gr = g.createRadialGradient(c, c, 0, c, c, c); gr.addColorStop(0, '#3a4049'); gr.addColorStop(.85, '#2a2f36'); gr.addColorStop(1, '#1d2127')
    g.fillStyle = gr; g.fillRect(0, 0, W, W)
    for (let i = 0; i < 360; i++) { g.strokeStyle = 'rgba(255,255,255,' + (.015 + Math.random() * .02) + ')'; g.beginPath(); g.arc(c, c, 20 + i * 1.35, 0, TAU); g.stroke() }   // brushed
    g.lineWidth = 2; g.strokeStyle = 'rgba(255,255,255,.09)'
    for (const rr of [.35, .7, .93]) { g.beginPath(); g.arc(c, c, rr * c, 0, TAU); g.stroke() }
    g.strokeStyle = 'rgba(255,255,255,.08)'; g.lineWidth = 2
    for (let k = 0; k < 24; k++) { const a = k / 24 * TAU; g.beginPath(); g.moveTo(c + cos(a) * c * .72, c + sin(a) * c * .72); g.lineTo(c + cos(a) * c * .92, c + sin(a) * c * .92); g.stroke() }
    g.fillStyle = 'rgba(240,164,58,.55)'; for (let k = 0; k < 4; k++) { const a = k / 4 * TAU; g.fillRect(c + cos(a) * c * .81 - 6, c + sin(a) * c * .81 - 6, 12, 12) }
  })
  const discMat = [new T.MeshStandardMaterial({ color: '#2b3038', metalness: .8, roughness: .35 }), new T.MeshStandardMaterial({ map: discTop, metalness: .55, roughness: .45 }), new T.MeshStandardMaterial({ color: '#111' })]
  const disc = new T.Mesh(new T.CylinderGeometry(1, 1.03, DISC_H, 96), discMat); disc.position.y = DISC_H / 2; disc.receiveShadow = true; turntable.add(disc)
  const glowRing = new T.Mesh(new T.TorusGeometry(1.032, .012, 8, 160), new T.MeshBasicMaterial({ color: '#59616b', toneMapped: false })); glowRing.rotation.x = PI / 2; glowRing.position.y = DISC_H * .55; turntable.add(glowRing)
  const glowRing2 = new T.Mesh(new T.TorusGeometry(1.0, .006, 6, 160), new T.MeshBasicMaterial({ color: '#f0a43a', toneMapped: false })); glowRing2.rotation.x = PI / 2; glowRing2.position.y = DISC_H + .002; turntable.add(glowRing2)
  const halo = new T.Mesh(new T.RingGeometry(1.03, 1.6, 96), new T.MeshBasicMaterial({ map: canvasTexture(256, 8, (g, W, H) => { const gr = g.createLinearGradient(0, 0, W, 0); gr.addColorStop(0, 'rgba(210,220,232,.13)'); gr.addColorStop(1, 'rgba(210,220,232,0)'); g.fillStyle = gr; g.fillRect(0, 0, W, H) }), transparent: true, depthWrite: false, toneMapped: false }))
  { const uv = halo.geometry.attributes.uv, p = halo.geometry.attributes.position; for (let i = 0; i < uv.count; i++) uv.setXY(i, (hypot(p.getX(i), p.getY(i)) - 1.03) / .57, .5) }
  halo.rotation.x = -PI / 2; halo.position.y = .01; menuScene.add(halo)
  const spot = new T.SpotLight('#ffffff', 42, 0, .5, .6, 1.2); spot.position.set(0, 26, 6); spot.target.position.set(0, 0, 0); menuScene.add(spot, spot.target)

  // Only finished models are ever shown: while a jet's model streams in, the previous one stays
  // on the turntable with a loading note, then the new one swaps in. Neighbours preload.
  function showPreview(id, fallback) {
    const spec = AIRCRAFT_BY_ID[id]
    previewId = id
    const note = $('#stage .hint')
    if (!Models.ready(id) && !fallback && Models.hasModel(id)) {
      if (note) note.textContent = 'Loading ' + spec.name + '…'
      Models.ensure(id).then(ok => { if (previewId === id) showPreview(id, !ok) })
      return
    }
    if (note) note.textContent = 'Drag to rotate'
    // Decode neighbouring models one at a time, only once the player has paused on a jet.
    clearTimeout(showPreview.idle)
    const queue = [1, -1, 2, -2].map(d => AIRCRAFT[(AIRCRAFT.indexOf(spec) + d + AIRCRAFT.length) % AIRCRAFT.length].id).filter(x => !Models.ready(x))
    const next = () => { const x = queue.shift(); if (x && previewId === id) showPreview.idle = setTimeout(() => (window.requestIdleCallback || setTimeout)(() => Models.ensure(x).then(next)), 700) }
    next()
    const nx = Models.build(spec, { number: '01' })
    Models.animate(nx, { pitch: 0, roll: 0, gear: 1 })
    nx.position.y = spec.gear.h + DISC_H
    nx.traverse(o => { if (o.isMesh) o.castShadow = true })
    // Models replaced while another background compile is still polling must not be disposed yet.
    const drop = m => { if (showPreview.busy > 0) (showPreview.trash = showPreview.trash || []).push(m); else disposeTree(m) }
    const swap = () => {
      if (showPreview.busy > 0 && --showPreview.busy === 0 && showPreview.trash) { showPreview.trash.forEach(disposeTree); showPreview.trash = null }
      menuScene.remove(nx); nx.position.set(0, spec.gear.h + DISC_H, 0)
      if (previewId !== id) { drop(nx); return }
      if (preview) { turntable.remove(preview); drop(preview) }
      preview = nx
      const R = spec.length * .6 + 1.6
      disc.scale.set(R, 1, R); glowRing.scale.set(R, R, 1); glowRing2.scale.set(R, R, 1); halo.scale.set(R, R, 1)
      catcher.position.y = DISC_H + .005; catcher.scale.setScalar(R / 60)
      turntable.add(preview); turntable.add(catcher)
    }
    // Compile the new jet's shaders in the background (parallel compile where supported) while the
    // current one keeps turning, then swap: no hitch on selection.
    if (preview && renderer.compileAsync) { nx.position.set(0, -2000, 0); menuScene.add(nx); showPreview.busy = (showPreview.busy || 0) + 1; renderer.compileAsync(menuScene, menuCam).then(swap, swap) }
    else swap()
  }

  // ---- Resize / quality ----
  function resize() {
    // High renders at CSS-pixel resolution with MSAA (measured: integrated GPUs hold 60+ fps);
    // Ultra goes to the display's native density.
    // Phones and tablets pack 2-3 device pixels into each CSS pixel: rendering at 1 CSS pixel there
    // stretches a ~900x400 image over the whole screen (blurry). Touch devices render at real screen
    // density, capped per quality so mid-range phones keep their frame rate (dynamic resolution still
    // steps down on slow GPUs, never below 1 CSS pixel).
    const dpr = devicePixelRatio || 1, touch = isTouch()
    let pr
    if (touch) {
      // Density cap and pixel budget per quality (megapixels), so large tablets and older phones
      // (e.g. Pixel 3 XL, 3.5x screen) are not asked for 2+ MP every frame.
      const cap = [1.25, 1.5, 1.75, 2][save.quality], budget = [.6, .85, 1.1, 1.5][save.quality] * 1e6
      const fit = Math.sqrt(budget / (innerWidth * innerHeight))
      pr = max(min(dpr, 1), min(dpr, cap, fit) * dynScale)
    } else pr = [.75, 1, min(1.25, dpr), min(1.75, dpr)][save.quality] * dynScale   // High: native on 125%-scaled laptops (1x looked soft); Ultra: 1.75x is ~25% fewer pixels than 2x on Retina, still sharp
    renderer.setPixelRatio(pr); renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = menuCam.aspect = innerWidth / innerHeight
    camera.updateProjectionMatrix(); menuCam.updateProjectionMatrix()
    HUD.resize(); Effects.resize(innerHeight, camera.fov)
  }
  addEventListener('resize', resize)
  // Dynamic resolution: on slow GPUs the render scale drops (down to 55%) until the frame rate
  // holds ~40+ fps, and climbs back when there is headroom. A flight that needed the minimum
  // lowers the default quality one step for next time (unless the player picked it by hand).
  let dynScale = 1, dynWin = [0, 0], dynGood = 0, dynLow = 0, dynCeil = 1
  function isTouch() { return Input.touch || matchMedia('(pointer:coarse)').matches }
  function dynRes(rawDt) {
    if (window.__fixedRes) return // capture tools (dev/video.cjs) keep full resolution
    if (state !== 'flying') { dynWin[0] = dynWin[1] = 0; return }
    dynWin[0] += rawDt; dynWin[1]++
    if (dynWin[0] < 1.5) return
    const f = dynWin[1] / dynWin[0]; dynWin[0] = dynWin[1] = 0
    // Phones aim for a steady 60 (below ~50 fps a touch screen feels stuttery); desktops for 40+.
    // A scale that proved too slow becomes the ceiling, so the resolution does not flip back and forth.
    const lowF = isTouch() || save.quality === 3 ? 50 : 38
    if (f < lowF && dynScale > .56) { dynCeil = dynScale * .97; dynScale = max(.55, dynScale * .85); dynGood = 0; resize() }
    else if (f > 56 && dynScale < dynCeil) { if (++dynGood >= 3) { dynScale = min(dynCeil, dynScale * 1.1); dynGood = 0; resize() } }
    else dynGood = 0
    if (dynScale <= .56 && f < lowF) dynLow++
  }
  function autoQuality() {
    if (dynLow >= 4 && !save.qualityManual && save.quality > 0) { save.quality--; store(); UI.toast('Graphics set to ' + ['Low', 'Medium', 'High'][save.quality] + ' for smoother flying', 3500) }
    dynLow = 0; dynCeil = 1; if (dynScale !== 1) { dynScale = 1; resize() }
  }
  // Lost GPU context (driver reset, tab in background on mobile): recover instead of a frozen screen.
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (state === 'flying') pause() }, false)
  canvas.addEventListener('webglcontextrestored', () => { location.reload() }, false)
  renderer.shadowMap.enabled = true

  // Drag-to-rotate in the hangar.
  let drag = null
  // Hangar: drag to turn the jet. On phones the browser used to claim the swipe as a page scroll and cancel
  // the touch (pointercancel, no pointerup): the drag stayed half-open, the jet froze and auto-spin only
  // resumed after some later tap. Now the canvas captures the pointer, takes no browser gestures
  // (touch-action: none) and every way a touch can end (up, cancel, lost capture) closes the drag.
  let spinTimer = 0
  canvas.addEventListener('pointerdown', e => {
    if (state !== 'menu') return
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; orbit.auto = false; clearTimeout(spinTimer)
    try { canvas.setPointerCapture(e.pointerId) } catch (_) { }
  })
  canvas.addEventListener('pointermove', e => { if (drag && drag.id === e.pointerId && state === 'menu') { orbit.yaw -= (e.clientX - drag.x) * .008; orbit.pitch = clamp(orbit.pitch + (e.clientY - drag.y) * .005, .02, 1.2); drag.x = e.clientX; drag.y = e.clientY } })
  const endDrag = e => { if (!drag || (e && e.pointerId !== drag.id)) return; drag = null; clearTimeout(spinTimer); spinTimer = setTimeout(() => { if (!drag) orbit.auto = true }, 2500) }
  for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(ev, endDrag)

  function renderMenu(dt) {
    if (!preview) return
    if (orbit.auto) orbit.yaw += dt * .22
    turntable.rotation.y = -orbit.yaw
    // Frame the turntable inside the free stage area between the menu panels (measured from the
    // DOM every frame, so it holds at any window size, zoom level or orientation).
    const spec = preview.userData.spec, W = innerWidth, H = innerHeight
    const st = $('#stage').getBoundingClientRect()
    const sw = st.width > 40 ? st.width : W, sh = st.height > 40 ? st.height : H
    const cx = st.width > 40 ? st.left + sw / 2 : W / 2, cy = st.height > 40 ? st.top + sh / 2 : H / 2
    const R = spec.length * .6 + 1.6, k = 2 * Math.tan(menuCam.fov * DEG / 2) / H
    const ext = Math.max(2 * R, spec.span), hgt = 2 * R * sin(orbit.pitch) + (spec.gear.h + 3.5) * cos(orbit.pitch)
    const d = Math.max(ext / .94 / (k * sw), hgt / .86 / (k * sh))
    const tgt = new V3(0, DISC_H + (spec.gear.h + 1.2) * .5, 0)
    menuCam.position.setFromSphericalCoords(d, PI / 2 - orbit.pitch, 0).add(tgt)
    menuCam.lookAt(tgt)
    menuCam.setViewOffset(W, H, W / 2 - cx, H / 2 - cy, W, H)
    renderer.setClearColor(0x000000, 0)
    renderer.toneMappingExposure = 1
    renderer.render(menuScene, menuCam)
  }

  // ---- Session ----
  // Launch: fade to a cover, build the world and pre-compile shaders behind it, then fade picture
  // and sound in together, so nothing is heard or half-built before the flight is on screen.
  let starting = false
  const nextFrame = () => new Promise(r => requestAnimationFrame(() => r()))
  async function start(opts) {
    if (starting) return
    starting = true
    const cover = $('#cover'), spec = AIRCRAFT_BY_ID[opts.aircraft]
    try {
      cover.querySelector('b').textContent = spec.name
      cover.querySelector('small').textContent = ['Alpine', 'Canyon', 'Islands', 'Arctic'][opts.map] + ' · ' + (opts.mode === 'landing' ? 'Approach' : opts.mode === 'combat' ? 'Combat air patrol' : opts.mode === 'school' ? 'Flight school' : 'Free flight')
      cover.classList.add('on')
      const fresh = !Sound.ctx
      Sound.init(); Sound.fade(0, fresh ? 0 : .3)   // created inside the click, so autoplay rules allow it
      await new Promise(r => setTimeout(r, 320)); await nextFrame()
      if (!Models.ready(opts.aircraft)) await Models.ensure(opts.aircraft)
      startNow(opts)
      if (S.mode === 'combat') {
        S.rosters = { 1: pickRoster(1) }; S.prepared = []
        await Promise.all(S.rosters[1].map(sp => Models.ensure(sp.id)))
        for (const sp of S.rosters[1]) { const model = Models.build(sp, { number: String(10 + floor(Math.random() * 80)) }); model.position.set(0, -20000, 0); scene.add(model); S.prepared.push({ id: sp.id, model, ready: true }) }
      }
      updateCamera(1 / 60)
      try { if (renderer.compileAsync) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera) } catch (e) { }
      if (S.prepared) for (const p of S.prepared) { scene.remove(p.model); warmModel(p.model) }
      renderer.render(scene, camera)
      await nextFrame(); await nextFrame()
      last = performance.now()
    } finally {
      cover.classList.remove('on'); starting = false
      if (!Sound.muted) Sound.fade(save.volume, 1.4)
    }
  }
  function startNow(opts) {
    Sound.init()
    clearSession()
    const spec = AIRCRAFT_BY_ID[opts.aircraft]
    const quality = save.quality
    World.build(scene, opts.map, opts.time, opts.weather, quality)
    if (Sound.setTerrain) Sound.setTerrain(opts.map)   // echo: rolling in mountains, short over the sea
    const elev = opts.map === 2 ? 4 : 0
    Base.build(scene, opts.time === 3, elev, World.state.sunDir)
    Effects.init(scene, quality); Weapons.init(scene)
    Effects.onBlast = (p, k) => { if (S) { const d = p.distanceTo(camera.position); S.cam.shake = max(S.cam.shake, clamp(k * .8 * (1 - d / (700 * k)), 0, .7)) } }
    renderer.shadowMap.enabled = quality >= 2
    renderer.toneMappingExposure = opts.time === 3 ? .85 : 1
    camera.clearViewOffset()

    const a = new Aircraft(spec); a.gunDef = Weapons.gunFor(spec)
    const model = Models.build(spec, { number: String(10 + floor(Math.random() * 80)) })
    scene.add(model); a.model = model; Effects.attachFlames(model)
    a.onHitSound = () => { Sound.fx.hit(); HUD.message('HIT', '#ff4a3a', 1) }
    S = {
      opts, mode: opts.mode, player: a, model, enemies: [], view: 'chase', weapon: 'gun', locked: null,
      coins: 0, revived: false, stage: 0, stageState: 'takeoff', stageTimer: 0, stagesCleared: 0, queue: [], spawned: 0, kills: 0, time: 0, airTime: 0, xp: 0, landings: 0, bestLanding: null, rearm: 0,
      cam: { q: new Q4(), pos: new V3(), flyby: null, prev: new V3(), vel: new V3(), shake: 0 },
      endT: 0, ended: false, result: null, tutorial: opts.mode === 'school' ? 0 : -1, elev, touchdownT: 0, stoppedT: 0
    }
    if (opts.mode === 'landing') {
      const d = 10000, h = elev + d * tan(3 * DEG) + 3
      a.reset(new V3(0, h, Base.RUNWAY.halfLength + d), 0, spec.vApproach + 6, false)
      a.gearDown = true; a.gear = 1; a.flaps = 1; a.rpm = .86
      a.quat.setFromEuler(new T.Euler(2 * DEG, 0, 0, 'YXZ')); a.vel.set(0, -(spec.vApproach + 6) * tan(3 * DEG), -(spec.vApproach + 6))
      a.vhatPrev.copy(a.vel).normalize()
      Input.state.throttle = .62
    } else {
      a.reset(new V3(0, elev + spec.gear.h, Base.RUNWAY.halfLength - 110), 0, 0, true)
      a.settle(elev)
      Input.state.throttle = 0
    }
    a.events.length = 0
    S.cam.q.copy(a.quat)
    Sound.buildEngine(spec)
    Input.enabled = true; Input.clearPressed()
    HUD.clear()
    document.body.className = Input.touch ? 'touch' : ''
    $('#menu').hidden = true; $('#flight').hidden = false
    $('#tutorial').hidden = S.tutorial < 0
    renderer.setClearColor(0x000000, 1)
    state = 'flying'
    Portal.gameplay(true)
    resize()
    HUD.message(opts.mode === 'landing' ? 'Final approach · follow the ILS' : opts.mode === 'combat' ? 'Scramble! Take off — bandits expected' : 'Cleared for take-off, runway 36', '#59ff8a', 5)
    if (!Input.touch) HUD.message('Shift / Z throttle · Space fire · R weapon · T target · G gear', '#cfe8ff', 7)
    save.flights++; store()
  }

  function clearSession() {
    if (!S) return
    bankEarnings()   // leaving mid-flight (exit to hangar, restart) keeps what was earned
    for (const pm of S.prepared || []) { if (pm.model.parent) scene.remove(pm.model); disposeTree(pm.model) }
    for (const e of S.enemies) { Sound.removeEnemy(e.id); if (e.model.parent) { scene.remove(e.model); disposeTree(e.model) } }
    if (S.model.parent) { scene.remove(S.model) }
    disposeTree(S.model)
    Effects.clear(); Weapons.clear(); World.clear(); Base.clear(scene)
    Sound.silence(); Sound.stopEngine()
    S = null
  }

  // ---- Combat: endless stages ----
  // Stage n sends n bandits (at most 6 airborne at once; the rest join as others fall). Between stages
  // the player keeps flying: weapons, countermeasures and fuel are replenished in the air, the next
  // stage is announced, and its jets appear far ahead and close in.
  const MAX_AIRBORNE = 6
  function stageLoadout(a, n) {
    const sp = a.spec, rdr = sp.rdr > 0 ? max(sp.rdr, n + 2) : 0
    Object.assign(a.stores, { ir: max(sp.ir, 2 * n + 2 + (rdr ? 0 : n)), rdr, gun: sp.gun, flares: 60, chaff: 60 })
    S.fullLoad = { ir: a.stores.ir, rdr: a.stores.rdr, gun: a.stores.gun }
    a.fuel = max(a.fuel, a.spec.fuel * .85)
    // Field repair between stages: airframe, engine and any fire.
    for (const k in a.health) a.health[k] = 100; a.fire = 0; a.smoke = 0
    for (const s of S.model.userData.parts.stores) s.visible = !s.userData.lost
  }
  // Any of the twenty jets, as varied as possible within a stage.
  function pickRoster(n) { const bag = AIRCRAFT.slice().sort(() => Math.random() - .5); return Array.from({ length: n }, (_, i) => bag[i % bag.length]) }
  // Enemy jets are built and their shaders compiled BEFORE they are needed: a jet type's first draw
  // compiles its materials' shaders, which froze the game for 0.2-1 s per type (2.3 s for three)
  // the moment a stage's bandits appeared. Stage 1 is prepared behind the loading screen; later
  // stages one mesh per frame during the quiet gap after the previous stage is cleared.
  // The work is a queue of small jobs, at most one heavy job per frame, spread over the quiet gap
  // between stages: load one jet's file, build its model, compile its shaders, upload its textures
  // one per frame, then upload each mesh's geometry with its first draw one mesh per frame. Doing a
  // whole roster at once (several builds plus every upload in one frame) froze the game 0.1-0.3 s.
  function prepareRoster(roster) {
    S.prepared = S.prepared || []; S.prepJobs = S.prepJobs || []
    for (const sp of roster) S.prepJobs.push({ k: 'load', sp })
  }
  const WARM_LAYER = 31
  // First draw of one mesh only (its geometry buffers and textures are uploaded), clipped to one pixel.
  function warmMesh(mesh, model) {
    const fwd = new V3(0, 0, -1).applyQuaternion(camera.quaternion)
    model.position.copy(camera.position).addScaledVector(fwd, 60); model.updateMatrixWorld(true); scene.add(model)
    const lights = []; scene.traverse(o => { if (o.isLight) { lights.push(o); o.layers.enable(WARM_LAYER) } })
    const cull = mesh.frustumCulled; mesh.frustumCulled = false; mesh.layers.enable(WARM_LAYER); camera.layers.set(WARM_LAYER)
    try { renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true); renderer.render(scene, camera) } catch (e) { }
    finally { renderer.setScissorTest(false); camera.layers.set(0); mesh.layers.disable(WARM_LAYER); mesh.frustumCulled = cull; for (const l of lights) l.layers.disable(WARM_LAYER); scene.remove(model); model.position.set(0, 0, 0) }
  }
  function warmModel(model) {
    const fwd = new V3(0, 0, -1).applyQuaternion(camera.quaternion), culled = []
    model.position.copy(camera.position).addScaledVector(fwd, 60); scene.add(model)
    model.traverse(o => { if (o.isMesh && o.frustumCulled) { culled.push(o); o.frustumCulled = false } })
    try { renderer.setScissor(0, 0, 1, 1); renderer.setScissorTest(true); renderer.render(scene, camera) } catch (e) { } finally { renderer.setScissorTest(false) }
    for (const o of culled) o.frustumCulled = true
    scene.remove(model); model.position.set(0, 0, 0)
  }
  const TEX_KEYS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap']
  function prepareStep() {
    const J = S.prepJobs
    if (!J || !J.length || S.prepBusy) return
    if (S.prepWait > 0) { S.prepWait--; return }
    const job = J[0]
    if (job.k === 'load') {
      if (Models.ready(job.sp.id) || job.loaded) { J[0] = { k: 'build', sp: job.sp }; S.prepWait = 2; return }
      if (!job.started) { job.started = true; Models.ensure(job.sp.id).then(() => { job.loaded = true }, () => { job.loaded = true }) }
      return
    }
    if (job.k === 'build') {
      J.shift()
      if (!S || (S.mode !== 'combat' && S.mode !== 'school')) return
      const model = Models.build(job.sp, { number: String(10 + floor(Math.random() * 80)) })
      const entry = { id: job.sp.id, model, ready: false }; S.prepared.push(entry)
      const meshes = [], texs = new Set()
      model.traverse(o => { if (o.isMesh) { meshes.push(o); for (const m of [].concat(o.material)) for (const k of TEX_KEYS) if (m[k]) texs.add(m[k]) } })
      J.unshift({ k: 'compile', entry, meshes }, ...[...texs].map(t => ({ k: 'tex', t })), ...meshes.map(m => ({ k: 'mesh', m, entry })), { k: 'done', entry })
      S.prepWait = 3; return
    }
    if (job.k === 'compile') {
      J.shift()
      if (renderer.compileAsync && renderer.extensions.has('KHR_parallel_shader_compile')) {
        // Shaders compile in the background; only the final link check costs the main thread.
        const grp = new T.Group(); grp.add(job.entry.model); S.prepBusy = true
        renderer.compileAsync(grp, camera, scene).catch(() => { }).then(() => { grp.remove(job.entry.model); if (S) S.prepBusy = false })
      } else {
        // One mesh's shaders per frame (a few ms each).
        const rest = job.meshes.slice(1); try { renderer.compile(job.meshes[0], camera, scene) } catch (e) { }
        if (rest.length) J.unshift({ k: 'compile', entry: job.entry, meshes: rest })
      }
      return
    }
    if (job.k === 'tex') { J.shift(); try { renderer.initTexture(job.t) } catch (e) { } S.prepWait = 1; return }
    if (job.k === 'mesh') { J.shift(); warmMesh(job.m, job.entry.model); return }
    if (job.k === 'done') { J.shift(); job.entry.ready = true; return }
  }
  function takePrepared(id) {
    const i = (S.prepared || []).findIndex(p => p.id === id && p.ready)
    return i < 0 ? null : S.prepared.splice(i, 1)[0].model
  }
  function beginStage(n) {
    S.stage = n; S.stageState = 'announce'; S.stageTimer = n === 1 ? 3 : 7
    S.queue = S.rosters && S.rosters[n] ? S.rosters[n] : pickRoster(n)
    for (const sp of S.queue) Models.ensure(sp.id)
    if (n > 1) { stageLoadout(S.player, n); HUD.message('Rearmed, refuelled and repaired', '#59ff8a', 4) }
    else stageLoadout(S.player, n)
    HUD.message(`STAGE ${n} — ${n} bandit${n > 1 ? 's' : ''} inbound`, '#ffc24a', 6)
    Sound.fx.beep(700, .2)
  }
  function spawnEnemy(spec) {
    const p = S.player, i = S.spawned++
    // Ahead of the player (within 50° of the nose), 9-13 km out, near the player's altitude, heading in.
    const hdg = atan2(-p.vel.x, -p.vel.z) || 0, brg = hdg + rand(-50, 50) * DEG, dist = rand(9000, 13000)
    let x = p.pos.x - sin(brg) * dist, z = p.pos.z - cos(brg) * dist
    // Keep the fight inside the theatre.
    const rr = hypot(x, z); if (rr > 30000) { x *= 30000 / rr; z *= 30000 / rr }
    const pos = new V3(x, 0, z)
    pos.y = max(World.surfaceAt(x, z) + 1500, clamp(p.pos.y + rand(-800, 800), 2000, 7000))
    const a = new Aircraft(spec, { ai: true }); a.gunDef = Weapons.gunFor(spec)
    const heading = atan2(-(p.pos.x - pos.x), -(p.pos.z - pos.z))
    a.reset(pos, heading, 240, false); a.gearDown = false; a.gear = 0; a.flaps = 0; a.rpm = .95; a.throttle = 1
    const model = takePrepared(spec.id) || Models.build(spec, { number: String(10 + i % 80) }); scene.add(model); a.model = model; Effects.attachFlames(model)
    const pilot = new AIPilot(a, S.opts.difficulty); pilot.target = p
    S.enemies.push({ id: 'e' + S.stage + '_' + i, a, model, pilot, gone: 0 })
  }
  function combatUpdate(dt) {
    prepareStep()
    const p = S.player
    if (p.crashed) return
    const alive = S.enemies.filter(e => !e.a.crashed).length
    if (S.stageState === 'takeoff') {
      if ((!p.onGround && S.airTime > 4) || S.time > 90) beginStage(1)
    } else if (S.stageState === 'announce') {
      S.stageTimer -= dt
      // Wait for the models to finish loading (up to 10 s extra) so bandits arrive fully detailed.
      if (S.stageTimer <= 0 && ((S.queue.every(sp => Models.ready(sp.id)) && !(S.prepJobs && S.prepJobs.length)) || S.stageTimer < -10)) {
        S.stageState = 'fight'
        HUD.message('Bandits ahead — engage!', '#ffc24a', 4); Sound.fx.beep(900, .15)
      }
    } else if (S.stageState === 'fight') {
      while (S.queue.length && alive + (S.spawnedNow || 0) < MAX_AIRBORNE) { spawnEnemy(S.queue.shift()); S.spawnedNow = (S.spawnedNow || 0) + 1 }
      S.spawnedNow = 0
      if (!S.queue.length && !S.enemies.some(e => !e.a.crashed)) {
        S.stageState = 'cleared'; S.stageTimer = 4; S.stagesCleared = S.stage
        S.rosters = S.rosters || {}; S.rosters[S.stage + 1] = pickRoster(S.stage + 1); prepareRoster(S.rosters[S.stage + 1])
        HUD.message(`STAGE ${S.stage} CLEARED`, '#59ff8a', 4); Sound.fx.beep(1100, .25)
        S.xp += 80 * S.stage; S.coins += 40 * S.stage
        HUD.message(`+${40 * S.stage} coins`, '#ffd257', 4)
        if (S.stage > (save.bestStage || 0)) { save.bestStage = S.stage; store() }
        if (S.stage % 2 === 0) Portal.happy()
      }
    } else if (S.stageState === 'cleared') {
      S.stageTimer -= dt
      if (S.stageTimer <= 0) beginStage(S.stage + 1)
    }
  }

  // An emptied weapon is restocked in the air after a short reload (missiles reappear on the pylons).
  const RELOAD = 6, WNAME = { ir: 'IR missiles', rdr: 'Radar missiles', gun: 'Gun ammunition' }
  function restock(a, dt) {
    const full = S.fullLoad || { ir: a.spec.ir, rdr: a.spec.rdr, gun: a.spec.gun }
    S.reload = S.reload || {}
    for (const k of ['ir', 'rdr', 'gun']) {
      if (!(full[k] > 0)) continue
      if (a.stores[k] > 0) { S.reload[k] = 0; continue }
      if (!S.reload[k]) { S.reload[k] = RELOAD; HUD.message(WNAME[k] + ' empty — reloading', '#ffc24a', 2.5) }
      S.reload[k] -= dt
      if (S.reload[k] <= 0) {
        a.stores[k] = full[k]; S.reload[k] = 0
        if (k !== 'gun') for (const st of S.model.userData.parts.stores) if (st.userData.kind === k && !st.userData.lost) st.visible = true
        HUD.message(WNAME[k] + ' reloaded', '#59ff8a', 2.5); Sound.fx.click()
      }
    }
  }

  function onEnemyDown(e) {
    const a = e.a
    Effects.explosion(a.pos, a.vel, 1.2); Sound.fx.explosion(a.pos.distanceTo(camera.position), 1.2)
    Effects.breakUp(e.model, a.vel)
    Sound.removeEnemy(e.id)
    if (S.locked === a) S.locked = null
    if (a.killedBy === S.player) {
      S.kills++; S.xp += [100, 150, 220][S.opts.difficulty]; if (S.mode !== 'school') S.coins += 25
      const left = S.enemies.filter(x => !x.a.crashed).length + (S.queue ? S.queue.length : 0)
      HUD.message('SPLASH ONE — ' + a.spec.name + (left ? ` · ${left} left` : ''), '#ffc24a', 4)
    }
  }

  // ---- Player actions ----
  function handleActions() {
    const a = S.player
    if (Input.take('pause')) return pause()
    if (Input.take('camera')) { const v = ['chase', 'cockpit', 'orbit', 'flyby']; S.view = v[(v.indexOf(S.view) + 1) % v.length]; S.cam.flyby = null; Input.state.look.x = Input.state.look.y = 0; HUD.message('View: ' + S.view, '#59ff8a', 1.2) }
    if (Input.take('hud')) HUD.visible = !HUD.visible
    if (Input.take('mute')) { if (Portal.cgMuted) HUD.message('Sound is muted in the CrazyGames settings', '#cfe8ff', 2); else Sound.setMuted(!Sound.muted) }
    if (a.crashed) return
    if (Input.take('gear')) {
      if (a.onGround) HUD.message('Gear handle locked on the ground', '#ffc24a', 2)
      else { a.gearDown = !a.gearDown; Sound.fx.gear(a.gearDown); HUD.message(a.gearDown ? 'Gear down' : 'Gear up', '#59ff8a', 1.5) }
    }
    if (Input.take('weapon')) {
      const order = ['gun', 'ir', 'rdr'].filter(w => w === 'gun' ? a.spec.gun > 0 : a.spec[w] > 0)
      S.weapon = order[(order.indexOf(S.weapon) + 1) % order.length] || 'gun'
      Sound.fx.click()
    }
    if (Input.take('lock')) lockTarget()
    if (Input.take('flare')) {
      if (a.flareCD > 0) HUD.message('Flares reloading — ' + Math.ceil(a.flareCD) + ' s', '#ffc24a', 1)
      // Three flare bursts, then a 5 s reload. A short gap lets each burst's program finish.
      else if (!(a.flareGap > 0)) {
        if (!(a.flareBursts > 0)) a.flareBursts = 3
        a.stores.flares = max(a.stores.flares, 6)
        if (Weapons.dispense(a)) { S.flareCount = (S.flareCount || 0) + 1; Sound.fx.flare(); a.flareGap = .6; a.stores.flares = 6; a.stores.chaff = max(a.stores.chaff, 6); if (--a.flareBursts <= 0) a.flareCD = 5 }
      }
    }
    if (Input.take('eject') && (a.health.hull < 60 || a.fire)) { HUD.message('EJECT! EJECT!', '#ff4a3a', 3); a.crash('Ejected', true); S.ejected = true }
    if (Input.take('fire') && S.weapon !== 'gun') fireMissile()
  }

  // Locking: a bandit that comes into view (within 30° of the nose, 15 km) is locked automatically;
  // TGT (touch) / T switches to the next target, nearest the nose first.
  function autoLock() {
    const a = S.player, fwd = a.axis(FWD, _v3)
    let best = null, bc = cos(30 * DEG)
    for (const e of S.enemies) {
      const t = e.a; if (t.crashed) continue
      const r = _v1.copy(t.pos).sub(a.pos), d = r.length(); if (d > 15000) continue
      const c = r.divideScalar(d).dot(fwd); if (c > bc) { bc = c; best = t }
    }
    if (best) { S.locked = best; Sound.fx.beep(1200, .06) }
  }
  function lockTarget() {
    const a = S.player, fwd = a.axis(FWD, new V3())
    const cands = S.enemies.filter(e => !e.a.crashed && (Weapons.canRadarLock(a, e.a) || e.a.pos.distanceTo(a.pos) < 9000)).map(e => e.a)
    if (!cands.length) { S.locked = null; HUD.message('No target in range', '#ffc24a', 1.2); return }
    cands.sort((x, y) => _v1.copy(y.pos).sub(a.pos).normalize().dot(fwd) - _v2.copy(x.pos).sub(a.pos).normalize().dot(fwd))
    const i = S.locked ? cands.indexOf(S.locked) : -1
    if (i >= 0 && cands.length === 1) { HUD.message('Only one target', '#cfe8ff', 1); return }
    S.locked = cands[(i + 1) % cands.length]
    HUD.message('LOCKED · ' + fmt.dist(S.locked.pos.distanceTo(a.pos)), '#ffc24a', 1.2)
    Sound.fx.beep(1200, .06)
  }

  function fireMissile() {
    const a = S.player, kind = S.weapon, t = S.locked
    if (a.stores[kind] <= 0) { HUD.message('No ' + MISSILE[kind].name + ' left', '#ffc24a', 1.5); return }
    if (kind === 'ir') {
      const tgt = seekerTarget()
      // Without a tone the missile still launches and flies unguided along the boresight.
      const tone = tgt && Weapons.irSeeker(a, tgt) >= 2
      // No tone yet: a target inside the missile's own 70° gimbal and within reach is still taken.
      const alt = tone ? tgt : launchTarget(a, MISSILE.ir.range * 1.2, MISSILE.ir.minRange * .5)
      Weapons.fireMissile(a, 'ir', alt); HUD.message(alt ? 'FOX 2' : 'FOX 2 — no target', alt ? '#59ff8a' : '#ffc24a', 1.5)
    } else {
      const tg = t && Weapons.canRadarLock(a, t) ? t : launchTarget(a, MISSILE.rdr.range, MISSILE.rdr.minRange * .5)
      if (tg && tg.pos.distanceTo(a.pos) < MISSILE.rdr.minRange * .5) { HUD.message('TOO CLOSE — use IR or gun', '#ffc24a', 1.2); return }
      Weapons.fireMissile(a, 'rdr', tg); HUD.message(tg ? 'FOX 3' : 'FOX 3 — no target', tg ? '#59ff8a' : '#ffc24a', 1.5)
    }
    Sound.fx.missile()
  }
  // Best enemy for a launch without a lock/tone: the locked one if suitable, else the one nearest the nose.
  function launchTarget(a, range, minR) {
    const fwd = a.axis(FWD, new V3()); let best = null, bs = -1
    for (const e of S.enemies) { const t = e.a; if (t.crashed) continue; const r = _v1.copy(t.pos).sub(a.pos), d = r.length(); if (d > range || d < minR) continue; const c = r.divideScalar(d).dot(fwd); if (c < cos(70 * DEG)) continue; const sc = c + (t === S.locked ? 1 : 0); if (sc > bs) { bs = sc; best = t } }
    return best
  }
  function seekerTarget() {
    const a = S.player
    // The IR seeker is slaved to the locked target (WPN only changes weapon).
    return S.locked && !S.locked.crashed && Weapons.irSeeker(a, S.locked) ? S.locked : null
  }

  // ---- Camera ----
  const lookQ = new Q4(), tmpE = new T.Euler()
  function updateCamera(dt) {
    const a = S.player, c = S.cam, look = Input.state.look, spec = a.spec
    let fov = 62
    S.model.visible = true; S.model.userData.glass.visible = true; S.model.userData.setCockpit && S.model.userData.setCockpit(false)
    if (S.ended) {
      // Slow orbit around the crash site.
      c.crashYaw = (c.crashYaw || a.heading) + dt * .15
      const center = S.crashPos || a.pos, r = 60
      camera.position.set(center.x + sin(c.crashYaw) * r, max(center.y, World.surfaceAt(center.x, center.z)) + 22, center.z + cos(c.crashYaw) * r)
      camera.up.set(0, 1, 0); camera.lookAt(center)
    } else if (S.view === 'chase') {
      const dist = (spec.length * 1.2 + 7) * (1 + Input.state.zoom), up = dist * .22
      lookQ.setFromEuler(tmpE.set(-look.y * .8, -look.x, 0, 'YXZ'))
      const target = a.quat.clone().multiply(lookQ)
      c.q.slerp(target, 1 - exp(-dt * 8))
      const off = new V3(0, up, dist).applyQuaternion(c.q)
      camera.position.copy(a.pos).add(off)
      // Camera roll follows the jet's bank smoothly (not every small gust), like a steady chase pilot.
      if (!c.upS) c.upS = new V3(0, 1, 0)
      c.upS.lerp(_v2.set(0, 1, 0).applyQuaternion(c.q), 1 - exp(-dt * 3)).normalize()
      camera.up.copy(c.upS)
      camera.lookAt(_v1.copy(a.pos).add(new V3(0, up * .45, 0).applyQuaternion(c.q)))
      fov = 60 + 10 * clamp(a.ias / 450, 0, 1)
    } else if (S.view === 'cockpit') {
      const eye = S.model.userData.eye.clone().applyQuaternion(a.quat)
      camera.position.copy(a.pos).add(eye)
      lookQ.setFromEuler(tmpE.set(-look.y * .8 - 4 * DEG, -look.x, 0, 'YXZ'))
      camera.quaternion.copy(a.quat).multiply(lookQ)
      S.model.userData.glass.visible = false; S.model.userData.setCockpit && S.model.userData.setCockpit(true)
      fov = 72
    } else if (S.view === 'orbit') {
      const dist = (spec.length * 1.6 + 10) * (1 + Input.state.zoom)
      camera.position.copy(a.pos).add(new V3().setFromSphericalCoords(dist, PI / 2 - .25 - look.y, PI + a.heading - look.x))
      camera.up.set(0, 1, 0); camera.lookAt(a.pos)
    } else if (S.view === 'flyby') {
      // Spectator spot well ahead of the jet: hear it approach, pass close by, and roar away.
      // Long dwell: approach for ~5 s, pass, then keep tracking as it flies away.
      const spd = max(a.vel.length(), 60)
      if (!c.flyby || c.flyby.distanceTo(a.pos) > 2600 || _v1.copy(a.pos).sub(c.flyby).dot(a.vel) > 0 && c.flyby.distanceTo(a.pos) > clamp(spd * 4.5, 500, 1400)) {
        const right = a.axis(RIGHT, new V3()), ahead = clamp(1100 / spd, 3.5, 7)
        c.flyby = a.pos.clone().addScaledVector(a.vel, ahead).addScaledVector(right, (22 + a.spec.semi + spd * .05) * (Math.random() < .5 ? -1 : 1)).add(new V3(0, 3 + Math.random() * 8, 0))
        c.flyby.y = max(c.flyby.y, a.groundHeight(c.flyby.x, c.flyby.z) + 3)
      }
      camera.position.copy(c.flyby); camera.up.set(0, 1, 0)
      // Aim straight at the jet; the zoom (fov) keeps it a steady size on screen.
      if (!c.aim) c.aim = a.pos.clone()
      c.aim.copy(a.pos); camera.lookAt(c.aim)
      fov = clamp(30 * 260 / (c.flyby.distanceTo(a.pos) + 80), 12, 60)
    }
    // Shake from buffet, runway roll and the gun.
    // Smoothed (band-limited) shake: runway rumble grows with speed, buffet, gun, impacts.
    const ext = S.view === 'cockpit' ? 1 : .35
    const shake = (a.buffet * (S.view === 'cockpit' ? .03 : .06) + (a.onGround ? min(a.groundSpeed, 90) * .00012 * ext : 0) + (S.gunFiring ? .012 : 0) + c.shake) * (S.ended ? 0 : 1)
    if (!c.sv) c.sv = new V3(), c.st = new V3()
    if (Math.random() < dt * 14) c.st.set(rand(-1, 1), rand(-1, 1), rand(-1, 1))
    c.sv.lerp(c.st, 1 - exp(-dt * 18))
    if (shake > 0) camera.position.addScaledVector(c.sv, shake)
    c.shake *= exp(-dt * 4)
    // Keep the camera above ground.
    const gh = World.surfaceAt(camera.position.x, camera.position.z) + 1
    if (camera.position.y < gh) camera.position.y = gh
    if (abs(camera.fov - fov) > .05) { camera.fov = lerp(camera.fov, fov, 1 - exp(-dt * 4)); camera.updateProjectionMatrix(); Effects.resize(innerHeight, camera.fov) }
    c.vel.copy(camera.position).sub(c.prev).divideScalar(max(dt, 1e-3)); c.prev.copy(camera.position)
  }

  // ---- Visual effects for an aircraft ----
  function aircraftFX(a, model, dt) {
    if (a.crashed) return
    Effects.updateFlames(model, a, S.time)
    const q = a.quat, sp = a.spec
    const P = model.userData.parts, wt = sp.wing.sec.at(-1)
    const tip = P.tip || { x: sp.semi - .1, y: wt[3] || 0, z: wt[1] + wt[2] * .5 - sp.cgS }
    if (a.pos.y > 8200 && Math.random() < .9) for (const n of model.userData.parts.nozzles) Effects.puff(_v1.set(n.x, n.y, n.z + 4).applyQuaternion(q).add(a.pos), _v2.set(0, 0, 0), 'contrail', 1)
    // Air condensing in the low-pressure cores of the wingtip vortices and over the wing under load:
    // strongest in humid low-level air, with G and angle of attack; continuous trails, not dots.
    const humid = clamp(1 - a.pos.y / 6000, 0, 1) * (World.state.weather > 0 ? 1.3 : 1)
    const load = !a.onGround && a.ias > 60 ? max(smooth(3.5, 7.5, a.gLoad), smooth(10 * DEG, 22 * DEG, abs(a.alpha))) : 0
    const tipK = load * humid
    if (tipK > .05) {
      const n = min(6, ceil(a.vel.length() * dt / 3))
      for (const s of [-1, 1]) for (let i = 0; i < n; i++) Effects.puff(_v1.set(s * tip.x, tip.y, tip.z + i * 3).applyQuaternion(q).add(a.pos).addScaledVector(a.vel, -i / n * dt), _v2.copy(a.vel).multiplyScalar(.97), 'vortex', .5 + tipK)
    }
    if (P.vapor) {
      const trans = a.mach > .9 && a.mach < 1.05 ? smooth(.9, .97, a.mach) * (1 - smooth(1.01, 1.05, a.mach)) : 0
      const k = clamp(max(load * smooth(4.5, 8.5, max(a.gLoad, abs(a.alpha) / DEG / 2.5)), trans) * (.35 + humid), 0, 1)
      P.vapor.visible = k > .02; P.vapor.material.uniforms.k.value += (k - P.vapor.material.uniforms.k.value) * min(1, dt * 8); P.vapor.material.uniforms.t.value = S.time
    }
    if (P.nav) { const night = World.state.tod && World.state.tod.night, ph = (S.time + (a.ai ? 0.37 : 0)) % 1.2; for (const L of P.nav) { const on = L.userData.strobe ? (ph < .06 || (ph > .16 && ph < .2)) : true; L.visible = on; L.scale.setScalar(L.userData.strobe ? (night ? 1.1 : .6) : (night ? .55 : .3)); L.material.opacity = L.userData.strobe ? (night ? .9 : .7) : (night ? .85 : .45) } }
    if (a.smoke > 0 && Math.random() < a.smoke * 1.5) Effects.puff(_v1.set(0, 0, sp.length * .35).applyQuaternion(q).add(a.pos), _v2.copy(a.vel).multiplyScalar(.2), 'damage', 1)
    if (a.fire > 0) { Effects.puff(_v1.set(0, 0, sp.length * .3).applyQuaternion(q).add(a.pos), _v2.copy(a.vel).multiplyScalar(.6), 'fire', 1.3) }
  }

  // ---- Warnings / HUD state ----
  function computeILS(a) {
    if (a.onGround) return null
    const L = Base.RUNWAY.halfLength, e = S.elev
    const hd = a.heading
    let d, ok = false
    if (cos(hd) > .5) { d = a.pos.z - L; ok = d > 150 }         // landing north on runway 36
    else if (cos(hd) < -.5) { d = -L - a.pos.z; ok = d > 150 }  // landing south on runway 18
    if (!ok || d > 22000 || abs(a.pos.x) > d * .35 + 400) return null
    if (!(S.mode === 'landing' || a.gearDown)) return null
    const sx = cos(hd) > 0 ? 1 : -1
    const loc = -a.pos.x * sx / max(60, d * .045)
    const want = e + d * tan(3 * DEG), gs = (a.pos.y - want) / max(8, d * .013)
    const v = a.ias, va = a.spec.vApproach
    const advice = !a.gearDown ? 'GEAR' : v > va + 15 ? 'FAST' : v < va - 8 ? 'SLOW' : 'ON SPEED'
    return { loc, gs, dist: d, advice }
  }

  function warnings(a) {
    const agl = a.pos.y - a.groundHeight(a.pos.x, a.pos.z)
    const ahead = _v1.copy(a.pos).addScaledVector(a.vel, 5), gAhead = a.groundHeight(ahead.x, ahead.z)
    const landing = a.gearDown && Base.onRunway(ahead.x, ahead.z, 200)
    const threats = Weapons.threatsTo(a)
    return {
      stall: !a.onGround && a.ias > 25 && abs(a.alpha) > a.aStall * .88,
      pullUp: !a.onGround && !landing && (ahead.y < gAhead + 30 || (a.vel.y < -25 && agl / -a.vel.y < 6)),
      gear: !a.onGround && !a.gearDown && agl < 180 && a.ias < 110 && a.vel.y < -1,
      bingo: a.fuel < a.spec.fuel * .12,
      missile: threats.some(m => m.pos.distanceTo(a.pos) < 15000),
      deployFlares: threats.some(m => { const r = _v2.copy(a.pos).sub(m.pos), d = r.length(), vc = -_v3.copy(a.vel).sub(m.vel).dot(r) / max(1, d); return vc > 50 && d / vc < 5.5 }),
      locked: S.enemies.some(e => !e.a.crashed && e.pilot.radarLocked),
      radarLock: S.weapon === 'rdr' && S.locked && Weapons.canRadarLock(a, S.locked),
      seeker: S.weapon === 'ir' && a.stores.ir > 0 ? (S.seekerState || 0) : 0
    }
  }

  // ---- Tutorial ----
  // Flight school: take-off, turning, thrust, each weapon, flares, then a practice target to lock and
  // destroy. Each step: [keyboard text, touch text, check(a, st), start(a, st)]; st is the step's own state.
  const hdgDir = a => _v1.set(a.vel.x, 0, a.vel.z).normalize()
  const turned = (a, st) => { const f = hdgDir(a), f0 = st.f0; return atan2(f0.z * f.x - f0.x * f.z, f0.x * f.x + f0.z * f.z) / DEG }  // + = left
  const LESSON = [
    ['Bring the throttle to <b>100%</b>: hold <b>Shift</b>.', 'Slide the <b>THR</b> slider (right) up to <b>100%</b>.', a => a.input.throttle >= .98],
    ['Accelerate down the runway. At about <b>280 km/h</b> gently pull back with <b>S</b> to lift off.', 'Accelerate down the runway. At about <b>280 km/h</b> gently pull the <b>stick</b> back to lift off.', a => !a.onGround && a.pos.y - S.elev > 15],
    ['Raise the landing gear with <b>G</b>.', 'Raise the landing gear: tap <b>GEAR</b>.', a => !a.gearDown && a.gear < .5],
    ['Climb to <b>1,000 m</b>. Keep a moderate pitch.', 'Climb to <b>1,000 m</b>. Keep a moderate pitch.', a => a.pos.y - S.elev > 1000],
    ['Turn <b>left</b>: roll with <b>A</b>, then pull <b>S</b> to tighten the turn. Turn 90°.', 'Turn <b>left</b>: push the <b>stick</b> left to bank, then pull it back to tighten the turn. Turn 90°.', (a, st) => turned(a, st) > 80, (a, st) => { st.f0 = hdgDir(a).clone() }],
    ['Now turn <b>right</b>: roll with <b>D</b> and pull <b>S</b>. Turn 90°.', 'Now turn <b>right</b>: push the <b>stick</b> right and pull it back. Turn 90°.', (a, st) => turned(a, st) < -80, (a, st) => { st.f0 = hdgDir(a).clone() }],
    ['More thrust: keep holding <b>Shift</b> past 100% to light the <b>afterburner</b>.', 'More thrust: slide <b>THR</b> to the very top to light the <b>afterburner</b>.', a => a.ab > .5],
    ['Less thrust: hold <b>Z</b> to bring the throttle below <b>70%</b>.', 'Less thrust: slide <b>THR</b> down below <b>70%</b>.', a => a.input.throttle < .7],
    ['Fire the gun: hold <b>Space</b> for a short burst.', 'Fire the gun: hold <b>FIRE</b> for a short burst.', (a, st) => st.g0 - a.stores.gun >= 15, (a, st) => { S.weapon = 'gun'; a.stores.gun = max(a.stores.gun, a.spec.gun); st.g0 = a.stores.gun }],
    ['Switch weapon with <b>R</b> to a missile.', 'Switch weapon: tap <b>WPN</b> to select a missile.', a => S.weapon !== 'gun', () => schoolTarget('prepare')],
    ['Fire the missile with <b>Space</b>.', 'Fire the missile: tap <b>FIRE</b>.', (a, st) => a.stores.ir + a.stores.rdr < st.m0, (a, st) => { a.stores.ir = max(a.stores.ir, 1); st.m0 = a.stores.ir + a.stores.rdr }],
    ['Release <b>flares</b> with <b>F</b>: they decoy heat-seeking missiles fired at you.', 'Release <b>flares</b>: tap <b>FLR</b>. They decoy heat-seeking missiles fired at you.', (a, st) => (S.flareCount || 0) > st.n0, (a, st) => { st.n0 = S.flareCount || 0 }],
    ['A practice target is ahead! Turn towards it: it <b>locks automatically</b> when it is in front of your nose (<b>T</b> switches targets).', 'A practice target is ahead! Turn towards it: it <b>locks automatically</b> when it is in front of your nose (<b>TGT ▸</b> switches targets).', a => schoolTarget('check') && S.locked === S.drone.a, (a, st) => { Object.assign(a.stores, { gun: a.spec.gun, ir: max(2, a.spec.ir), rdr: a.spec.rdr }); S.weapon = 'ir'; schoolTarget('spawn') }],
    ['Destroy it! Get behind it, wait for the missile <b>tone</b> and fire with <b>Space</b> (or close in and use the gun with <b>R</b>). Keep firing until it blasts!', 'Destroy it! Get behind it, wait for the missile <b>tone</b> and tap <b>FIRE</b> (or close in and use the gun via <b>WPN</b>). Keep firing until it blasts!', a => schoolTarget('check') && S.drone.a.crashed]
  ]
  // Tips shown when a lesson takes long: [keyboard, touch, seconds before the tip].
  const HINTS = [
    ['hold <b>Shift</b> until THR (bottom left) shows 100%.', 'drag the <b>THR</b> slider all the way up.', 12],
    ['first let the speed (left box) reach about 280 km/h, then hold <b>S</b> gently until the wheels leave the ground.', 'first let the speed (left box) reach about 280 km/h, then drag the <b>stick</b> down (towards you) and hold it until the wheels leave the ground.', 35],
    ['press <b>G</b> once. The gear only moves in the air.', 'tap <b>GEAR</b> once. The gear only moves in the air.', 12],
    ['hold <b>S</b> a little to raise the nose; watch the altitude (right box) climb. Keep above 400 km/h.', 'drag the <b>stick</b> down a little to raise the nose; watch the altitude (right box) climb. Keep above 400 km/h.', 45],
    ['hold <b>A</b> until the wings tilt left, then hold <b>S</b>. The compass at the top turns.', 'push the <b>stick</b> left until the wings tilt, then down-left to pull round. The compass at the top turns.', 25],
    ['hold <b>D</b> until the wings tilt right, then hold <b>S</b>.', 'push the <b>stick</b> right until the wings tilt, then down-right to pull round.', 25],
    ['keep holding <b>Shift</b>: at the very top THR shows AB and flames appear.', 'slide <b>THR</b> to the very top: it turns AB and flames appear.', 15],
    ['hold <b>Z</b> until THR is under 70%.', 'drag <b>THR</b> down to below 70%.', 15],
    ['hold <b>Space</b> for a second, don\'t just tap it.', 'press and hold <b>FIRE</b> for a second.', 15],
    ['press <b>R</b> once; the weapon panel shows IR or RDR.', 'tap <b>WPN</b> once; the weapon panel shows IR or RDR.', 12],
    ['press <b>Space</b> once with the missile selected.', 'tap <b>FIRE</b> once with the missile selected.', 12],
    ['press <b>F</b> once.', 'tap <b>FLR</b> once.', 12],
    ['find the target on the radar (bottom right) and turn until it is straight ahead.', 'find the target on the radar (top left) and turn until it is straight ahead.', 30],
    ['stay behind the target with your nose on it. When the box turns red and you hear the tone, press <b>Space</b>. No missiles left? Press <b>R</b> for the gun and fire when closer than 1 km.', 'stay behind the target with your nose on it. When the box turns red and you hear the tone, tap <b>FIRE</b>. No missiles left? Tap <b>WPN</b> for the gun and fire when closer than 1 km.', 45]
  ]
  // The practice target: a slow, unarmed MiG-21 flying gentle circles ahead of the player.
  const DRONE_SPEC = () => AIRCRAFT_BY_ID.mig21
  function schoolTarget(what) {
    const p = S.player
    if (what === 'prepare') { if (!S.dronePrep) { S.dronePrep = true; prepareRoster([DRONE_SPEC()]) } return }
    if (what === 'spawn') { S.droneWant = true; return }
    if (S.droneWant && !S.drone) {
      if (!Models.ready(DRONE_SPEC().id)) { Models.ensure(DRONE_SPEC().id); return false }
      const f = hdgDir(p), pos = p.pos.clone().addScaledVector(f, 3500)
      pos.y = max(p.pos.y, World.surfaceAt(pos.x, pos.z) + 900)
      const a = new Aircraft(DRONE_SPEC(), { ai: true }); a.gunDef = Weapons.gunFor(a.spec)
      a.reset(pos, atan2(-f.x, -f.z), 170, false); a.gearDown = false; a.gear = 0; a.flaps = 0; a.rpm = .7; a.throttle = .6
      Object.assign(a.stores, { gun: 0, ir: 0, rdr: 0, flares: 0, chaff: 0 })
      const model = takePrepared(a.spec.id) || Models.build(a.spec, { number: '01' }); scene.add(model); a.model = model; Effects.attachFlames(model)
      const pilot = new AIPilot(a, 0), alt0 = pos.y
      // Unarmed, no evasion: steers a slow, wide circle and holds its altitude.
      pilot.update = () => {
        if (a.crashed) return
        const d = hdgDir(a).applyAxisAngle(_v2.set(0, 1, 0), 7 * DEG); d.y = clamp((alt0 - a.pos.y) / 900, -.2, .2)
        pilot.steer(d, .6); a.input.throttle = .6; a.gearDown = false
      }
      S.drone = { id: 'drone', a, model, pilot, gone: 0 }; S.enemies.push(S.drone)
      HUD.message('Practice target ahead', '#ffc24a', 3); Sound.fx.beep(900, .15)
    }
    // Lost far behind: bring it back in front.
    if (S.drone && !S.drone.a.crashed && S.drone.a.pos.distanceTo(p.pos) > 18000) {
      const f = hdgDir(p), pos = p.pos.clone().addScaledVector(f, 4000); pos.y = max(p.pos.y, World.surfaceAt(pos.x, pos.z) + 900)
      S.drone.a.reset(pos, atan2(-f.x, -f.z), 170, false); S.drone.a.gearDown = false; S.drone.a.gear = 0
    }
    return !!S.drone
  }
  function tutorialUpdate() {
    // After completion the message stays a few seconds, then the lesson box goes away.
    if (S.tutDoneT > 0) { S.tutDoneT -= S.dtLast || 0; if (S.tutDoneT <= 0) $('#tutorial').hidden = true }
    if (S.tutorial < 0 || S.tutorial >= LESSON.length) return
    if (S.prepJobs && S.prepJobs.length) prepareStep()
    const [text, touch, check, start] = LESSON[S.tutorial], a = S.player
    if (!S.tutStep || S.tutStep.i !== S.tutorial) { S.tutStep = { i: S.tutorial, t: 0 }; if (start) start(a, S.tutStep) }
    const st = S.tutStep; st.t += S.dtLast || 0
    // Stuck for a while: a simpler, more specific tip appears under the lesson.
    const [hk, ht, wait = 25] = HINTS[S.tutorial] || []
    const tip = st.t > wait && hk ? `<div class="tip">Tip: ${Input.touch ? ht : hk}</div>` : ''
    const html = `<small>LESSON ${S.tutorial + 1}/${LESSON.length}</small><br>${Input.touch ? touch : text}${tip}`
    if (html !== S.tutHTML) { $('#tutorial').innerHTML = html; S.tutHTML = html }
    if (check(a, S.tutStep)) {
      S.tutorial++; Sound.fx.beep(1100, .1); S.xp += 30
      // Progress is remembered: after a crash or exit the next school flight resumes here (the
      // take-off lessons 1-4 are always flown, then it jumps to the saved lesson).
      if (S.tutorial < LESSON.length && S.tutorial > (save.schoolStep || 0)) { save.schoolStep = S.tutorial; store() }
      if (S.tutorial === 4 && (save.schoolStep || 0) > 4 && !S.resumed) { S.resumed = true; S.tutorial = save.schoolStep; if (S.tutorial >= 9) schoolTarget('prepare'); HUD.message('Welcome back · continuing from lesson ' + (S.tutorial + 1), '#59ff8a', 4) }
      if (S.tutorial >= LESSON.length) {
        const first = !save.tutorialDone
        save.tutorialDone = true; save.schoolStep = 0; if (first) { S.xp += 150; S.coins += 20 } store()
        // The flight carries on as a free flight: no forced ending, the player keeps flying.
        S.mode = 'free'; S.opts = { ...S.opts, mode: 'free' }; S.tutorial = -1; S.tutDoneT = 9
        $('#tutorial').innerHTML = '<small>FLIGHT SCHOOL COMPLETE</small><br>Great flying! <b>You are ready for Combat mode.</b><br>You are now in <b>Free flight</b>: fly anywhere, land back at the base, or pause to exit.'
        HUD.message(first ? 'Flight school complete! +150 XP · +20 coins' : 'Flight school complete!', '#ffc24a', 6)
        Sound.fx.beep(1400, .2)
      }
    }
  }

  // ---- Main step ----
  function step(dt) {
    const a = S.player
    S.time += dt; S.dtLast = dt
    Input.poll(dt)
    if (state === 'flying') handleActions()
    if (state !== 'flying' && state !== 'ending') return
    // Controls.
    if (!a.crashed) {
      a.input.pitch = Input.axes.pitch; a.input.roll = Input.axes.roll; a.input.yaw = Input.axes.yaw
      a.input.throttle = Input.state.throttle; a.input.brake = Input.state.brake
      if (S.opts.assisted) {
        const agl = a.pos.y - a.groundHeight(a.pos.x, a.pos.z)
        if (!a.onGround && a.gearDown && agl > 60 && a.vel.y > 2 && a.ias > 90 && S.tutorial < 0 && S.time - (S.liftoffT ?? -99) < 40) { a.gearDown = false; Sound.fx.gear(false); HUD.message('Auto gear up', '#59ff8a', 1.5) }
        if (!a.onGround && !a.gearDown && agl < 300 && a.ias < 125 && a.vel.y < -1 && hypot(a.pos.x, a.pos.z) < 12000) { a.gearDown = true; Sound.fx.gear(true); HUD.message('Auto gear down', '#59ff8a', 1.5) }
      }
    }
    // AI decisions once per frame, physics in fixed sub-steps.
    for (const e of S.enemies) e.pilot.update(dt, { onLaunch: (x, k) => { if (x.pos.distanceTo(camera.position) < 6000) Sound.fx.missile() } })
    const env = { assisted: S.opts.assisted, wind: true, infiniteFuel: S.mode === 'school' }
    const n = clamp(ceil(dt * 120), 1, 8), h = dt / n
    for (let i = 0; i < n; i++) { a.update(h, env); for (const e of S.enemies) e.a.update(h, env) }
    // Player events.
    for (const ev of a.events) playerEvent(ev)
    a.events.length = 0
    for (const e of S.enemies) {
      for (const ev of e.a.events) if (ev.type === 'crash') onEnemyDown(e)
      e.a.events.length = 0
    }
    // Gun.
    const gunOn = S.weapon === 'gun' && Input.state.fire && !a.crashed && a.stores.gun > 0
    if (gunOn) { Weapons.fireGun(a, dt); Sound.startGun(a.gunDef.rate) } else Sound.stopGun()
    S.gunFiring = gunOn
    if (a.flareCD > 0) { a.flareCD = max(0, a.flareCD - dt); if (a.flareCD === 0) a.flareBursts = 3 }
    if (a.flareGap > 0) a.flareGap -= dt
    if (!a.crashed && !a.onGround) restock(a, dt)
    // Sensors.
    if (S.locked && (S.locked.crashed || S.locked.pos.distanceTo(a.pos) > 25000 || _v1.copy(S.locked.pos).sub(a.pos).normalize().dot(a.axis(FWD, _v2)) < cos(100 * DEG))) S.locked = null
    if (!S.locked && S.enemies.length) autoLock()
    if (!S.lockHint && !S.locked && S.enemies.some(e => !e.a.crashed && e.a.pos.distanceTo(a.pos) < 20000)) { S.lockHint = true; HUD.message(Input.touch ? 'Bandits! They lock automatically in view · TGT switches target' : 'Bandits! They lock automatically in view · T switches target', '#ffc24a', 4) }
    const st = S.weapon === 'ir' ? seekerTarget() : null
    S.seekerTarget = st; S.seekerState = st ? Weapons.irSeeker(a, st) : 0
    // Target the selected missile can hit right now (red box + lock tone).
    let shoot = null
    if (S.weapon === 'ir' && a.stores.ir > 0 && S.seekerState === 2) shoot = st
    else if (S.weapon === 'rdr' && a.stores.rdr > 0 && S.locked && Weapons.canRadarLock(a, S.locked)) { const d = S.locked.pos.distanceTo(a.pos); if (d < MISSILE.rdr.range && d > MISSILE.rdr.minRange * .5) shoot = S.locked }
    if (shoot && shoot !== S.shootTarget) Sound.fx.beep(1650, .09)
    S.shootTarget = shoot
    const all = [a, ...S.enemies.map(e => e.a)]
    Weapons.update(dt, all, camera.position, ev => { if (ev.target === a) { S.cam.shake = .4; HUD.message('MISSILE HIT', '#ff4a3a', 2) } })
    Effects.update(dt, camera.position, Weapons.bulletHit(all))
    // Models follow physics.
    if (!a.crashed) { S.model.position.copy(a.pos); S.model.quaternion.copy(a.quat); Models.animate(S.model, { pitch: a.input.pitch, roll: a.input.roll, gear: a.gear, aoa: a.alpha, sweep: a.sweep }) }
    aircraftFX(a, S.model, dt)
    for (const e of S.enemies) {
      if (!e.a.crashed) { e.model.position.copy(e.a.pos); e.model.quaternion.copy(e.a.quat); Models.animate(e.model, { pitch: e.a.input.pitch, roll: e.a.input.roll, gear: 0, aoa: e.a.alpha, sweep: e.a.sweep }); aircraftFX(e.a, e.model, dt); Sound.enemy(e.id, e.a, camera.position, S.cam.vel, dt) }
    }
    if (S.mode === 'combat') combatUpdate(dt)
    if (!a.onGround && !a.crashed) S.airTime += dt
    // Rearm / refuel / repair when stopped at the base.
    if (a.onGround && !a.crashed && a.groundSpeed < 1 && Base.onPavement(a.pos.x, a.pos.z) && S.landings > 0) {
      S.rearm += dt
      if (S.rearm > 4 && S.rearm - dt <= 4) {
        Object.assign(a.stores, { ir: a.spec.ir, rdr: a.spec.rdr, gun: a.spec.gun, flares: 30, chaff: 30 }); a.fuel = a.spec.fuel * .9
        for (const k in a.health) a.health[k] = 100; a.fire = 0
        for (const s of S.model.userData.parts.stores) s.visible = !s.userData.lost
        HUD.message('Rearmed, refuelled and repaired', '#59ff8a', 4)
        if (S.mode === 'landing') end('Landing complete', true)
      }
    } else S.rearm = 0
    tutorialUpdate()
    // Out-of-area warning.
    if (hypot(a.pos.x, a.pos.z) > 40000 && !a.crashed && (S.time * 2 | 0) % 6 === 0) HUD.message('Leaving the area — turn back', '#ffc24a', .6)
    if (S.ended) { S.endT += dt; if (S.endT > 3.5 && !S.result) { if (canRevive()) offerRevive(); else showResults() } }
  }

  function playerEvent(ev) {
    const a = S.player
    if (ev.type === 'abOn') Sound.fx.abLight()
    if (ev.type === 'gearLocked') Sound.fx.gearLock()
    if (ev.type === 'liftoff') { HUD.message('Airborne', '#59ff8a', 2); S.liftoffT = S.time }
    if (ev.type === 'touchdown') {
      Sound.fx.touchdown(ev.vy, ev.speed)
      for (const s of [-1, 1]) for (let i = 0; i < 8; i++) Effects.puff(_v1.set(s * a.spec.gear.main[0], -a.spec.gear.h, a.spec.gear.main[1] - a.spec.cgS).applyQuaternion(a.quat).add(a.pos), _v2.set(rand(-2, 2), 1, rand(0, 4)), 'tyre')
      const fpm = save.units === 'metric' ? (-ev.vy).toFixed(1) + ' m/s' : round(-ev.vy * 196.85) + ' fpm'
      HUD.message(`Touchdown: ${ev.grade} (${fpm})`, ev.grade.startsWith('Hard') ? '#ffc24a' : '#59ff8a', 5)
      if (S.airTime > 20 || S.mode === 'landing') {
        S.landings++; save.landings++
        const bonus = { Butter: 150, Smooth: 110, Good: 70, Firm: 35 }[ev.grade.split(' ')[0]] || 10
        S.xp += bonus; S.coins += { Butter: 40, Smooth: 30, Good: 20, Firm: 10 }[ev.grade.split(' ')[0]] || 0; S.bestLanding = S.bestLanding == null ? ev.vy : max(S.bestLanding, ev.vy)
      }
      S.cam.shake = clamp(-ev.vy * .08, .05, .5)
    }
    if (ev.type === 'tailstrike') { HUD.message('TAIL STRIKE', '#ffc24a', 2.5); Sound.fx.touchdown(-2, 60); S.cam.shake = .3 }
    if (ev.type === 'belly') { HUD.message('Belly landing!', '#ff4a3a', 3); S.cam.shake = .8 }
    if (ev.type === 'excursion') { HUD.message('RUNWAY EXCURSION', '#ff4a3a', 3); Sound.fx.touchdown(-3, ev.speed); S.cam.shake = max(S.cam.shake, .5) }
    if (ev.type === 'gearCollapse') { HUD.message('Gear collapsed!', '#ff4a3a', 3); Sound.fx.touchdown(-4, 60); S.cam.shake = .8 }
    if (ev.type === 'stopped' && !S.ended) end(ev.excursion ? 'Runway overrun — landing failed, aircraft damaged' : 'Belly landing — aircraft damaged', false)
    if (ev.type === 'crash') {
      S.crashPos = a.pos.clone()
      if (ev.explode) {
        const water = World.isWater(a.pos.x, a.pos.z)
        if (water) Effects.splash(a.pos)
        Effects.explosion(a.pos, a.vel, 1.5, a.pos.y - a.groundHeight(a.pos.x, a.pos.z) < 15)
        Sound.fx.explosion(5, 1.6)
        Effects.breakUp(S.model, a.vel)
      }
      S.cam.shake = .6
      end(S.ejected ? 'Ejected safely' : ev.reason, false)
    }
  }

  function end(reason, success) {
    if (S.ended) return
    S.ended = true; S.endT = 0; S.result = null; S.reason = reason; S.success = success
    state = 'ending'
    Sound.stopGun()
    if (!success) Sound.silence()
    Portal.gameplay(false)
  }

  // Adds the flight's XP and coins (plus flight-time pay) to the save, exactly once per flight.
  function bankEarnings() {
    if (!S || S.banked) return
    S.banked = true
    const air = round(S.airTime)
    S.xp += floor(air / 10); S.coins += min(60, floor(air / 20))
    save.xp += S.xp; save.coins += S.coins; save.kills += S.kills; save.best = max(save.best, S.kills); store()
  }
  function showResults() {
    S.result = true
    const a = S.player
    const air = round(S.airTime)
    if (S.success && S.mode === 'landing') { S.xp += 50; S.coins += 60 }
    const before = save.coins
    bankEarnings()
    const unlocked = AIRCRAFT.filter(x => JET_COST[x.id] > before && JET_COST[x.id] <= save.coins && !save.unlocked.includes(x.id))
    state = 'over'
    UI.results({ reason: S.reason, success: S.success, air, kills: S.kills, landings: S.landings, xp: S.xp, coins: S.coins, wave: S.stagesCleared, best: S.bestLanding, gPeak: a.gPeak, unlocked, mode: S.mode })
  }

  // ---- Revive (combat, once per run, rewarded ad) ----
  function canRevive() { return Portal.rewardOK && S.mode === 'combat' && !S.success && !S.revived && S.stage > 0 && !S.ejectedByChoice }
  function offerRevive() {
    S.result = 'revive'
    UI.revive(S.stage, async () => {
      const ok = await Portal.rewarded()
      if (ok && S) reviveNow(); else if (S) showResults()
    }, () => { if (S) showResults() })
  }
  function reviveNow() {
    const a = S.player, sp = a.spec, at = S.crashPos || a.pos
    S.revived = true; S.ended = false; S.endT = 0; S.result = null; S.reason = null; S.ejected = false
    // Fresh airframe above the fight, heading toward the nearest bandit.
    const foe = S.enemies.filter(e => !e.a.crashed).sort((x, y) => x.a.pos.distanceTo(at) - y.a.pos.distanceTo(at))[0]
    const pos = new V3(at.x, max(World.surfaceAt(at.x, at.z) + 1500, 3000), at.z)
    const hdg = foe ? atan2(-(foe.a.pos.x - pos.x), -(foe.a.pos.z - pos.z)) : 0
    a.reset(pos, hdg, 250, false); a.gearDown = false; a.gear = 0; a.flareCD = 0; a.flareBursts = 3
    stageLoadout(a, S.stage); Input.state.throttle = 1
    if (S.model.parent) scene.remove(S.model)
    S.model = Models.build(sp, { number: String(10 + floor(Math.random() * 80)) }); scene.add(S.model); a.model = S.model; Effects.attachFlames(S.model)
    Weapons.clear()
    Sound.buildEngine(sp)
    S.cam.q.copy(a.quat); S.cam.flyby = null; S.cam.crashYaw = 0; S.crashPos = null; S.cam.shake = 0; S.view = 'chase'
    state = 'flying'; Input.enabled = true; Input.clearPressed(); Portal.gameplay(true)
    HUD.message('REVIVED — back in the fight!', '#59ff8a', 4)
  }

  // ---- Pause ----
  function pause() {
    if (state !== 'flying') return
    state = 'paused'; Sound.suspend(); Portal.gameplay(false); Input.enabled = false
    UI.pauseMenu()
  }
  function resume() {
    if (state !== 'paused') return
    state = 'flying'; Sound.resume(); Portal.gameplay(true); Input.enabled = true; Input.clearPressed(); last = performance.now()
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur()
  }
  // Phones and tablets are landscape-only: portrait shows a rotate prompt and pauses a flight.
  function checkOrientation() {
    const portrait = Input.touch && innerHeight > innerWidth * 1.05, el = $('#rotate')
    if (!el) return
    el.hidden = !portrait
    if (portrait && state === 'flying') pause()
    if (!portrait && document.fullscreenElement && screen.orientation && screen.orientation.lock) screen.orientation.lock('landscape').catch(() => { })
  }
  addEventListener('resize', checkOrientation); addEventListener('orientationchange', () => setTimeout(checkOrientation, 200))
  // Switching tabs: freeze silently while hidden and carry on when the player returns.
  let autoPaused = false
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (state === 'flying') { state = 'paused'; autoPaused = true; Sound.suspend(); Portal.gameplay(false, true); Input.enabled = false }
      else Sound.suspend()
    } else {
      last = performance.now()
      if (autoPaused && state === 'paused') { autoPaused = false; resume(); UI.toast('Resumed', 1200) }
      else if (state !== 'paused') Sound.resume()
    }
  })

  function toMenu() {
    clearSession(); state = 'menu'; Input.enabled = false; autoQuality()
    $('#flight').hidden = true; $('#menu').hidden = false; document.body.className = 'menu'
    HUD.clear(); Portal.gameplay(false)
    renderer.shadowMap.enabled = true
    renderer.toneMappingExposure = 1
    // The hangar shows the jets under a neutral daylight sky, whatever the last flight's time of day.
    Models.setSky({ zenith: '#2e63a3', horizon: '#cfe3f2', ground: '#55584f', sunDir: new T.Vector3(.45, .62, .64).normalize(), sun: '#fff4e2', night: 0, clouds: .3 })
    resize()
  }

  // ---- Frame loop ----
  function frame(now) {
    requestAnimationFrame(frame)          // schedule first: one bad frame must never stop the loop
    try { frameBody(now) } catch (e) { console.error(e) }
  }
  function frameBody(now) {
    const rawDt = (now - last) / 1000, dt = clamp(rawDt, 0, .05); last = now
    if (rawDt > 0 && rawDt < .5) dynRes(rawDt)
    fpsAcc[0] += dt; fpsAcc[1]++; if (fpsAcc[0] > .5) { fps = fpsAcc[1] / fpsAcc[0]; fpsAcc[0] = fpsAcc[1] = 0 }
    if (state === 'menu') renderMenu(dt)
    else if (S) {
      // Opt-in profiler (window.__prof = {}): accumulated ms per subsystem.
      const P = window.__prof, tk = P ? (k, t0) => { const d = performance.now() - t0; P[k] = (P[k] || 0) + d; if (P.cur) P.cur[k] = d; return performance.now() } : () => 0
      if (P) { if (P.cur) (P.log = P.log || []).push(P.cur); P.cur = { dt: dt * 1000 } }
      let t0 = P ? performance.now() : 0
      if (state === 'flying' || state === 'ending' || state === 'over') step(state === 'over' ? dt * .5 : dt)
      t0 = tk('step', t0)
      if (S) {
        updateCamera(dt)
        if (window.__camHook) window.__camHook(camera)   // test tools: fixed camera views
        World.update(dt, camera.position, S.player.pos, camera)
        Base.update(camera.position)
        Sound.listener(camera)
        Sound.update(dt, S.player, S.view, state === 'flying' && !S.player.crashed ? warnings(S.player) : {})
        if (S.view !== 'cockpit' && Sound.thunder > .05) S.cam.shake = max(S.cam.shake, Sound.thunder * .22)   // a close pass shakes the air
        t0 = tk('world+sound', t0)
        renderer.render(scene, camera)
        t0 = tk('render', t0)
        if (S.view === 'cockpit' && !S.ended) Cockpit.render(renderer, camera, S.player, hudState(), Input.state.look, dt, -4 * DEG)
        HUD.draw(dt, S.ended ? { player: null } : hudState())
        t0 = tk('hud', t0); if (P) P.frames = (P.frames || 0) + 1
        if (Input.touch) { const t = min(1.15, Input.state.throttle) / 1.15; $('#thrFill').style.height = t * 100 + '%'; $('#thrKnob').style.bottom = `calc(${t * 100}% - 3px)` }
      }
    }
  }
  function hudState() {
    const a = S.player, w = S.weapon
    const rl = S.reload && S.reload[w] > 0 ? '  RELOAD ' + Math.ceil(S.reload[w]) + 's' : ''
    const weapon = { mode: w, label: (w === 'gun' ? (a.gunDef.name + ' ' + a.stores.gun) : MISSILE[w].name + ' ' + a.stores[w]) + rl, seeker: S.seekerState, seekerTarget: S.seekerTarget }
    if (w === 'ir') { weapon.status = S.seekerState === 2 ? 'TONE · SHOOT' : S.seekerState === 1 ? 'SEEKING' : !S.locked ? 'NO LOCK' : 'NO TGT'; weapon.statusColor = S.seekerState === 2 ? '#ffc24a' : undefined }
    if (w === 'rdr') { const ok = S.locked && Weapons.canRadarLock(a, S.locked); const d = ok ? S.locked.pos.distanceTo(a.pos) : 0; weapon.status = !ok ? 'NO LOCK' : d < MISSILE.rdr.range ? 'IN RNG ' + fmt.dist(d) : 'OUT OF RNG'; weapon.statusColor = ok && d < MISSILE.rdr.range ? '#ffc24a' : undefined }
    if (w === 'gun' && S.locked) weapon.status = 'RNG ' + fmt.dist(S.locked.pos.distanceTo(a.pos))
    weapon.ready = S.shootTarget
    return {
      player: a, camera, view: S.view, weapon, locked: S.locked, contacts: S.enemies.map(e => e.a), threats: Weapons.threatsTo(a),
      warn: warnings(a), ils: computeILS(a), banner: S.mode === 'combat' && S.stage > 0 ? { title: 'STAGE ' + S.stage, sub: S.stageState === 'fight' ? (S.enemies.filter(e => !e.a.crashed).length + S.queue.length) + ' bandits left' : S.stageState === 'announce' ? 'bandits inbound' : 'stage cleared' } : null, radarRange: w === 'rdr' ? 40000 : 20000, fps: save.fps ? fps : 0
    }
  }

  function boot() { resize(); requestAnimationFrame(frame) }
  return { _orbit: (y, p) => { orbit.yaw = y; orbit.pitch = p; orbit.auto = false }, _orbitYaw: () => orbit.yaw, _ils: () => S && computeILS(S.player), _step: dt => { if (S) { step(dt); updateCamera(dt) } }, start, toMenu, pause, resume, boot, checkOrientation, showPreview, resize, renderer, get state() { return state }, get session() { return S }, get _camera() { return camera }, get _menuScene() { return menuScene }, get _preview() { return preview && preview.userData.spec.id }, get _previewId() { return previewId }, end }
})()
