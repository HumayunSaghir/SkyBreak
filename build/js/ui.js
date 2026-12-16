// Menus: hangar, mission setup, settings, pause and results.
'use strict'
const UI = (() => {
  const dlg = $('#dlg')
  const sel = { mode: 'free' }
  const JET = '<svg viewBox="0 0 40 40"><path d="M20 2l2.4 9 .6 7 13 7v3l-13-3-.6 7 4.6 4v2l-7-2-7 2v-2l4.6-4-.6-7-13 3v-3l13-7 .6-7z"/></svg>'

  // Development builds (any URL with ?dev) have every aircraft unlocked for testing.
  const DEV = /[?&]dev\b/.test(location.search) && (location.protocol === 'file:' || /^(localhost|127\.0\.0\.1)$/.test(location.hostname))
  const isUnlocked = id => DEV || !JET_COST[id] || save.unlocked.includes(id)
  const coinFmt = n => Math.round(n).toLocaleString('en-US')
  function unlockJet(id, how) { if (!save.unlocked.includes(id)) save.unlocked.push(id); store(); refreshRank(); showAircraft(); toast(AIRCRAFT_BY_ID[id].name + ' unlocked' + (how ? ' — ' + how : '') + '!'); Sound.fx.beep && Sound.fx.beep(1100, .15) }
  const rank = () => { let r = RANKS[0]; for (const x of RANKS) if (save.xp >= x[0]) r = x; return r }

  function toast(text, ms = 2600) { const t = $('#toast'); t.textContent = text; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms) }

  const LOCK = '<svg viewBox="0 0 24 24"><path d="M7 10V7a5 5 0 0 1 10 0v3h1.5v11h-13V10zm2 0h6V7a3 3 0 0 0-6 0z"/></svg>'
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])

  // Top-view silhouette drawn from the aircraft's own geometry data (fuselage widths, intakes,
  // wing, tail, canard and strake sections), nose up.
  const planCache = {}
  function planform(a) {
    if (planCache[a.id]) return planCache[a.id]
    const P = [], L = a.length
    const poly = pts => P.push('M' + pts.map(([x, y]) => x.toFixed(2) + ' ' + y.toFixed(2)).join('L') + 'Z')
    const both = pts => { poly(pts); poly(pts.map(([x, y]) => [-x, y])) }
    const body = a.body.map(st => [st[1], st[0]])
    poly([...body, ...body.slice().reverse().map(([x, y]) => [-x, y])])
    for (const d of a.ducts || []) {
      const outer = d.map(st => [abs(st[1]) + st[3], st[0]]), inner = d.map(st => [max(0, abs(st[1]) - st[3]), st[0]])
      both([...outer, ...inner.reverse()])
    }
    const surf = def => {
      if (!def) return
      const sec = def.sec
      for (let i = 0; i < sec.length - 1; i++) { const p = sec[i], q = sec[i + 1]; both([[p[0], p[1]], [q[0], q[1]], [q[0], q[1] + q[2]], [p[0], p[1] + p[2]]]) }
    }
    surf(a.wing); surf(a.htail); surf(a.canard); surf(a.lex); surf(a.glove)
    const m = max(L, a.span) * .54
    const vb = [-m, L / 2 - m, 2 * m, 2 * m].map(v => v.toFixed(2)).join(' ')
    return (planCache[a.id] = '<svg class="pf" viewBox="' + vb + '"><path d="' + P.join('') + '"/></svg>')
  }

  function seg(el, items, current, onPick) {
    el.innerHTML = ''
    items.forEach((it, i) => {
      const b = document.createElement('button')
      if (it.html) b.innerHTML = it.html; else b.textContent = it.name
      if (it.bg) b.style.backgroundImage = it.bg
      if (it.id === current || i === current) b.classList.add('on')
      b.onclick = () => { Sound.init(); Sound.fx.click(); onPick(it.id ?? i); }
      el.appendChild(b)
    })
  }

  // ---- Main menu ----
  function refreshRank() {
    const r = rank(), i = RANKS.indexOf(r), next = RANKS[i + 1]
    $('#rankName').textContent = r[1]
    $('#xpBar').style.width = next ? ((save.xp - r[0]) / (next[0] - r[0]) * 100) + '%' : '100%'
    $('#xpText').textContent = save.xp + ' XP' + (next ? ' · next ' + next[0] : '')
    $('#coinText').textContent = coinFmt(save.coins)
  }
  // Segmented readouts (12 ticks) with the real figure alongside.
  function statBars(a) {
    const tw = a.totalAB * 1000 / (a.mass0 * G0)
    const rows = [
      ['Top speed', 'M ' + a.maxMach.toFixed(2), (a.maxMach - .9) / 1.6],
      ['Thrust / weight', tw.toFixed(2), (tw - .5) / .9],
      ['Load factor', '+' + a.gMax + ' G', (a.gMax - 6) / 3.5],
      ['Roll rate', a.rollRate + ' °/s', (a.rollRate - 120) / 200],
      ['Low observability', a.stealth ? 'Stealth' : 'Conventional', a.stealth ? 1 : .1]
    ]
    return rows.map(([n, val, v]) => {
      const k = round(clamp(v, .05, 1) * 12)
      let ticks = ''
      for (let i = 0; i < 12; i++) ticks += '<i class="' + (i < k ? 'on' : '') + (i < k && k >= 10 ? ' hi' : '') + '"></i>'
      return '<div class="stat">' + n + '<b>' + val + '</b><div class="ticks">' + ticks + '</div></div>'
    }).join('')
  }
  // Fleet order follows the unlock path, so the strip reads as a progression.
  const FLEET = AIRCRAFT.slice().sort((a, b) => JET_COST[a.id] - JET_COST[b.id] || AIRCRAFT.indexOf(a) - AIRCRAFT.indexOf(b))
  const shortName = a => a.name.replace(/^(Dassault|Saab|Eurofighter)\s+/, '').replace(/\s+(Fighting Falcon|Strike Eagle|Super Hornet|Lightning II|Phantom II|Tomcat|Raptor|Thunder Block III)$/, '')
  // Bottom strip with every aircraft as a silhouette card.
  function fleet() {
    const el = $('#fleetList')
    if (!el.children.length) {
      el.innerHTML = FLEET.map(a => '<button data-id="' + a.id + '" title="' + esc(a.name) + (JET_COST[a.id] ? ' (' + coinFmt(JET_COST[a.id]) + ' coins)' : '') + '">' + planform(a) + '<span></span></button>').join('')
      el.querySelectorAll('button').forEach(b => b.onclick = () => { Sound.init(); Sound.fx.click(); save.aircraft = b.dataset.id; store(); showAircraft() })
    }
    el.querySelectorAll('button').forEach(b => {
      const a = AIRCRAFT_BY_ID[b.dataset.id], lock = !isUnlocked(a.id)
      b.classList.toggle('on', a.id === save.aircraft); b.classList.toggle('locked', lock)
      b.querySelector('span').innerHTML = lock ? '<span class="lock">' + LOCK + esc(shortName(a)) + ' · ' + coinFmt(JET_COST[a.id]) + '</span>'
        : esc(shortName(a))
      if (a.id === save.aircraft) {
        const r = el.getBoundingClientRect(), br = b.getBoundingClientRect()
        if (br.left < r.left || br.right > r.right) el.scrollLeft += br.left - r.left - (r.width - br.width) / 2
      }
    })
  }
  function showAircraft() {
    const a = AIRCRAFT_BY_ID[save.aircraft]
    $('#acCountry').textContent = a.country + ' / ' + (a.crew > 1 ? 'Two-seat' : 'Single-seat')
    $('#acName').textContent = a.name
    $('#acRole').textContent = a.role
    $('#acStats').innerHTML = statBars(a)
    const tw = a.totalAB * 1000 / (a.mass0 * G0)
    $('#acSpecs').innerHTML = [
      ['Max speed', 'Mach ' + a.maxMach.toFixed(2)], ['Ceiling', fmt.alt(a.ceiling) + ' ' + fmt.altUnit()],
      ['Engines', `${a.engines} × ${a.abThrust} kN (AB)`], ['T/W (combat)', tw.toFixed(2)],
      ['Wing span', a.span.toFixed(1) + ' m'], ['Length', a.length.toFixed(1) + ' m'],
      ['G limits', `+${a.gMax} / ${a.gMin}`], ['Armament', `Gun ${a.gun} · ${a.ir} IR · ${a.rdr} radar`],
      ['Controls', a.fbw ? (a.tvc ? 'FBW + thrust vectoring' : 'Fly-by-wire') : 'Hydro-mechanical']
    ].map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')
    const locked = !isUnlocked(a.id), fb = $('#fly'), cost = JET_COST[a.id], can = save.coins >= cost
    fb.classList.toggle('locked', locked && !can); fb.classList.toggle('buy', locked && can)
    fb.innerHTML = !locked ? `<span>Launch</span>${Input.touch ? '' : '<kbd>Enter</kbd>'}`
      : can ? `<span>Unlock · ${coinFmt(cost)} coins<small>You have ${coinFmt(save.coins)} coins</small></span>${LOCK}`
      : `<span>${coinFmt(cost)} coins to unlock<small>You have ${coinFmt(save.coins)} · earn coins in Combat, landings and flights</small></span>${LOCK}`
    const ab = $('#adUnlock'), trial = sel.trial === a.id
    ab.hidden = !locked || !Portal.rewardOK
    if (locked && trial) { fb.classList.remove('locked', 'buy'); fb.innerHTML = `<span>Launch trial flight<small>One flight in the ${a.name} · unlock it for good with coins</small></span>${Input.touch ? '' : '<kbd>Enter</kbd>'}`; ab.hidden = true }
    else if (locked) ab.innerHTML = adUnlocks(a.id) ? `<span>🎬 Watch an ad to unlock<small>Free · yours to keep</small></span>` : `<span>🎬 Watch an ad to try it<small>Free · fly it for one flight</small></span>`
    fleet()
    Game.showPreview(a.id)
  }
  function step(d) {
    const i = FLEET.findIndex(a => a.id === save.aircraft)
    save.aircraft = FLEET[(i + d + FLEET.length) % FLEET.length].id; store(); showAircraft()
  }
  function mission() {
    seg($('#modeSeg'), MODES.map(m => ({ id: m.id, html: `<b>${m.name}</b><small>${m.desc}</small>` })), sel.mode, id => { sel.mode = id; mission() })
    $('#modeDesc').textContent = MODES.find(m => m.id === sel.mode).desc
    seg($('#mapSeg'), MAPS.map((m, i) => ({ html: '<span>' + m.name + '</span>', bg: 'url(img/map-' + i + '.jpg), ' + mapThumb(i) })), save.map, i => { save.map = i; store(); mission() })
    seg($('#timeSeg'), TIMES, save.time, i => { save.time = i; store(); mission() })
    seg($('#wxSeg'), WEATHER, save.weather, i => { save.weather = i; store(); mission() })
    seg($('#fmSeg'), [{ id: 'assisted', name: 'Assisted' }, { id: 'realistic', name: 'Realistic' }], save.model, id => { save.model = id; store(); mission() })
    seg($('#diffSeg'), DIFFICULTY, save.difficulty, i => { save.difficulty = i; store(); mission() })
    $('#diffBox').style.display = sel.mode === 'combat' ? '' : 'none'
  }

  // Map thumbnails: rendered views of each theatre (img/map-N.jpg, made by dev/thumbs.cjs); the painted palette view is the fallback.
  const thumbCache = {}
  function mapThumb(i) {
    if (thumbCache[i]) return thumbCache[i]
    const pal = [['#8fb1cc', '#4f6b3a', '#38512d', '#e9eef2'], ['#c9b9a3', '#b67a4c', '#8e553a', '#d9bf8f'], ['#8cc3e0', '#2b8fa0', '#3f7d43', '#e3d3a0'], ['#b7c7d6', '#dfe7ee', '#7d8790', '#f7fafc']][i]
    const c = document.createElement('canvas'); c.width = 240; c.height = 90
    const g = c.getContext('2d'), sky = g.createLinearGradient(0, 0, 0, 55)
    sky.addColorStop(0, pal[0]); sky.addColorStop(1, '#dfe6ea'); g.fillStyle = sky; g.fillRect(0, 0, 240, 90)
    seed = 300 + i * 17
    const ridge = (base, amp, col, rough, f) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, 90)
      for (let x = 0; x <= 240; x += 5) g.lineTo(x, base - amp * (.5 + .5 * sin(x * f + base)) - rng() * rough)
      g.lineTo(240, 90); g.fill()
    }
    if (i === 2) { g.fillStyle = pal[1]; g.fillRect(0, 60, 240, 30); ridge(70, 14, pal[2], 3, .04) }
    else if (i === 1) { ridge(56, 20, pal[1], 2, .03); ridge(72, 12, pal[2], 1, .05) }
    else { ridge(54, 22, pal[3], 6, .028); ridge(66, 14, pal[1], 4, .035); ridge(78, 9, pal[2], 3, .05) }
    const shade = g.createLinearGradient(0, 40, 0, 90); shade.addColorStop(0, '#0000'); shade.addColorStop(1, '#000a')
    g.fillStyle = shade; g.fillRect(0, 0, 240, 90)
    return (thumbCache[i] = 'url(' + c.toDataURL() + ')')
  }

  async function fly() {
    Sound.init()
    const id = save.aircraft
    const trial = !isUnlocked(id) && sel.trial === id
    if (!isUnlocked(id) && !trial) {
      const cost = JET_COST[id]
      if (save.coins < cost) return toast(`Need ${coinFmt(cost - save.coins)} more coins`)
      save.coins -= cost; unlockJet(id, coinFmt(cost) + ' coins spent')
      return
    }
    if (trial) sel.trial = null
    // No ad before the very first flight of a visit: players land in gameplay straight away.
    if (sel.flown) await Portal.commercialBreak()
    sel.flown = true
    if (sel.mode === 'school' && !['f16c', 'mig29', 'm2000', 'jf17', 'mig21', 'f4e'].includes(id) && !save.tutorialDone) toast('Tip: flight school works with any aircraft')
    Game.start({ aircraft: id, mode: sel.mode, map: save.map, time: save.time, weather: save.weather, assisted: save.model === 'assisted', difficulty: save.difficulty })
  }

  async function adUnlock() {
    Sound.init()
    const id = save.aircraft; if (isUnlocked(id)) return
    const ok = await Portal.rewarded()
    if (!ok) { showAircraft(); return toast(Portal.rewardOK ? 'No ad available right now — try again in a moment' : 'Ads are not available right now') }
    Sound.fx.beep && Sound.fx.beep(1320, .12)
    if (adUnlocks(id)) unlockJet(id, 'thanks for watching')
    else { sel.trial = id; showAircraft(); toast(`${AIRCRAFT_BY_ID[id].name} ready for a trial flight`, 2500) }
  }

  // Combat revive: offered once per run when the player goes down mid-stage.
  function revive(stage, onYes, onNo) {
    let left = 9, done = false
    const finish = f => { if (done) return; done = true; clearInterval(h); dlg.close(); f() }
    open(`<div class="revive"><h2>Shot down in stage ${stage}</h2><p style="color:#c7d3df">Watch a short ad to get back in the fight: full repair, rearmed, same stage.</p><div class="big" id="rvT">${left}</div>
      <div class="actions" style="justify-content:center"><button id="rvNo">No thanks</button><button id="rvYes">🎬 Revive</button></div></div>`, () => {
      $('#rvYes').onclick = () => finish(onYes); $('#rvNo').onclick = () => finish(onNo)
    })
    dlg.oncancel = e => e.preventDefault()
    const h = setInterval(() => { left--; const t = $('#rvT'); if (t) t.textContent = left; if (left <= 0) finish(onNo) }, 1000)
  }

  // ---- Dialogs ----
  function open(html, onReady) { dlg.innerHTML = html; if (!dlg.open) dlg.showModal(); onReady && onReady(); dlg.querySelectorAll('[data-close]').forEach(b => b.onclick = () => dlg.close()) }
  // While paused: Esc / P on the pause menu resumes; on a sub-page (settings, controls) Esc goes back.
  dlg.addEventListener('cancel', e => { if (Game.state === 'paused') { e.preventDefault(); if ($('#pResume')) { dlg.close(); Game.resume() } else dlg.close() } })
  dlg.addEventListener('keydown', e => { if (e.code === 'KeyP' && Game.state === 'paused' && $('#pResume')) { e.preventDefault(); dlg.close(); Game.resume() } })

  function hangar() {
    const cards = AIRCRAFT.map(a => {
      const lock = !isUnlocked(a.id)
      return `<button data-id="${a.id}" class="${a.id === save.aircraft ? 'on' : ''} ${lock ? 'locked' : ''}">${JET}<span><b>${a.name}</b>        <small>${lock ? '🔒 ' + coinFmt(JET_COST[a.id]) + ' coins' : a.country + ' · M' + a.maxMach.toFixed(1)}</small></span></button>`
    }).join('')
    open(`<h2>Hangar</h2><p style="color:#9fb2c6;margin-top:0">${coinFmt(save.coins)} coins · Earn coins in combat, landings and flights.</p><div class="grid">${cards}</div><div class="actions"><button data-close>Close</button></div>`, () => {
      dlg.querySelectorAll('.grid button').forEach(b => b.onclick = () => { save.aircraft = b.dataset.id; store(); showAircraft(); dlg.close() })
    })
  }

  function settings(inFlight) {
    const q = ['Low', 'Medium', 'High', 'Ultra']
    open(`<h2>Settings</h2>
      <div class="setrow">Graphics quality<select id="sQ">${q.map((n, i) => `<option value="${i}" ${save.quality === i ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div class="setrow">Units<select id="sU"><option value="metric">Metric (km/h, m)</option><option value="imperial" ${save.units === 'imperial' ? 'selected' : ''}>Aviation (kt, ft)</option></select></div>
      <div class="setrow">Master volume<input id="sV" type="range" min="0" max="1" step=".05" value="${save.volume}"></div>
      <div class="setrow">Stick sensitivity<input id="sS" type="range" min=".4" max="1.6" step=".05" value="${save.sensitivity}"></div>
      <div class="setrow">Invert pitch<input id="sI" type="checkbox" ${save.invertPitch ? 'checked' : ''}></div>
      <div class="setrow">Show FPS<input id="sF" type="checkbox" ${save.fps ? 'checked' : ''}></div>
      <p style="color:#9fb2c6;font-size:12px">${inFlight ? 'Graphics quality changes apply on the next flight.' : 'High and Ultra enable shadows, denser terrain and more effects.'}</p>
      <div class="actions"><button id="sReset">Reset progress</button><button class="primary" data-close>Done</button></div>`, () => {
      $('#sQ').onchange = e => { save.quality = +e.target.value; save.qualityManual = true; store(); Game.resize() }
      $('#sU').onchange = e => { save.units = e.target.value; store(); if (!inFlight) showAircraft() }
      $('#sV').oninput = e => { save.volume = +e.target.value; store(); Sound.setVolume(save.volume) }
      $('#sS').oninput = e => { save.sensitivity = +e.target.value; store() }
      $('#sI').onchange = e => { save.invertPitch = e.target.checked; store() }
      $('#sF').onchange = e => { save.fps = e.target.checked; store() }
      $('#sReset').onclick = e => { const b = e.currentTarget; if (!b.dataset.armed) { b.dataset.armed = 1; b.textContent = 'Tap again to erase all progress'; b.style.color = '#ff6a5a'; setTimeout(() => { if (b.isConnected) { delete b.dataset.armed; b.textContent = 'Reset progress'; b.style.color = '' } }, 4000); return } { Object.assign(save, { xp: 0, kills: 0, unlocked: [], best: 0, landings: 0, flights: 0, coins: 0, adProg: {} }); store(); refreshRank(); showAircraft(); dlg.close() } }
      if (inFlight) dlg.addEventListener('close', pauseMenu, { once: true })
    })
  }

  function credits() {
    const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
    const m = typeof MODEL_MANIFEST !== 'undefined' ? Object.entries(MODEL_MANIFEST) : []
    const rows = m.map(([id, x]) => `<tr><td>${esc(AIRCRAFT_BY_ID[id] ? AIRCRAFT_BY_ID[id].name : id)}</td><td>"${esc(x.title)}" by ${esc(x.author)} (${esc(x.license)})</td></tr>`).join('')
    open(`<h2>Credits</h2><p>Skybreak: flight model, terrain, audio and procedural aircraft built in-house.</p>
      ${rows ? '<h3>3D aircraft models (Sketchfab, CC Attribution 4.0)</h3><table>' + rows + '</table>' : ''}
      <p style="color:#9fb2c6;font-size:12px">Rendering: three.js (MIT).</p><div class="actions"><button class="primary" data-close>OK</button></div>`)
  }
  function controls(inFlight) {
    const rows = Input.touch ? [
      ['Left stick', 'Pitch and roll'], ['THR slider', 'Throttle (top = afterburner)'], ['FIRE', 'Gun / missile'], ['WPN', 'Change weapon'], ['TGT ▸', 'Switch target (bandits in view lock automatically)'], ['FLR', 'Flares + chaff'], ['GEAR / BRK', 'Landing gear / brakes + airbrake'], ['◁R R▷', 'Rudder'], ['Drag right side', 'Look around']
    ] : [
      ['W / S  or  ↑ / ↓', 'Pitch down / pull up'], ['A / D  or  ← / →', 'Roll'], ['Q / E', 'Rudder (yaw)'], ['Shift / Z', 'Throttle up / down (hold Shift at 100% for afterburner)'], ['X', 'Idle'],
      ['Mouse drag / wheel', 'Look around / zoom'], ['Space', 'Fire'], ['R', 'Change weapon (gun / IR / radar)'], ['T or Tab', 'Switch target (bandits in view lock automatically)'], ['F', 'Flares and chaff'],
      ['G', 'Landing gear'], ['B', 'Wheel brakes / airbrake'], ['C', 'Change camera (chase, cockpit, orbit, flyby)'], ['H', 'Toggle HUD'], ['M', 'Mute'], ['L', 'Eject (when damaged)'], ['Esc / P', 'Pause'], ['Gamepad', 'Supported (sticks, triggers = throttle)']
    ]
    open(`<h2>Controls</h2><table>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>
      <p style="color:#9fb2c6;font-size:12px">Tip: rotate at about 1.2 × stall speed, keep the flight path marker on the runway threshold and land with the PAPI showing two white and two red lights.</p>
      <div class="actions"><button class="primary" data-close>OK</button></div>`, () => { if (inFlight) dlg.addEventListener('close', pauseMenu, { once: true }) })
  }

  function pauseMenu() {
    if (Game.state !== 'paused') return
    open(`<h2>Paused</h2><div class="actions" style="flex-direction:column;align-items:stretch">
      <button class="primary" id="pResume">Resume</button><button id="pRestart">Restart flight</button><button id="pCtl">Controls</button><button id="pSet">Settings</button><button id="pMenu">Exit to hangar</button></div>`, () => {
      $('#pResume').onclick = () => { dlg.close(); Game.resume() }
      $('#pRestart').onclick = () => { dlg.close(); const o = Game.session.opts; Game.start(o) }
      $('#pCtl').onclick = () => controls(true)
      $('#pSet').onclick = () => settings(true)
      $('#pMenu').onclick = () => { dlg.close(); exitToMenu() }
    })
  }

  function exitToMenu() { Game.toMenu(); refreshRank(); showAircraft() }

  function results(r) {
    const title = r.success ? (r.mode === 'landing' ? 'Good landing!' : 'Mission complete') : r.reason === 'Ejected safely' ? 'Ejected' : 'Mission over'
    const best = r.best == null ? '—' : (save.units === 'metric' ? (-r.best).toFixed(1) + ' m/s' : round(-r.best * 196.85) + ' fpm')
    const unl = r.unlocked.length ? `<p style="color:#ffc24a"><b>Now affordable:</b> ${r.unlocked.map(a => a.name).join(', ')}</p>` : ''
    open(`<h2>${title}</h2><p style="color:#c7d3df">${r.reason}</p>
      <div class="result"><span>Flight time</span><b>${floor(r.air / 60)}:${String(r.air % 60).padStart(2, '0')}</b>
      ${r.mode === 'combat' ? `<span>Kills</span><b>${r.kills}</b><span>Stages cleared</span><b>${r.wave}</b>` : ''}
      <span>Landings</span><b>${r.landings}</b><span>Softest touchdown</span><b>${best}</b>
      <span>Peak G</span><b>${r.gPeak.toFixed(1)} G</b><span>XP earned</span><b>+${r.xp}</b>
      <span>Coins earned</span><b style="color:#ffc24a" id="rCoins">+${coinFmt(r.coins)}</b><span>Total coins</span><b id="rTotal">${coinFmt(save.coins)}</b></div>${unl}
      <div class="actions"><button id="rMenu">Hangar</button>${isUnlocked(Game.session.opts.aircraft) ? '<button class="primary" id="rAgain">Fly again</button>' : ''}${r.coins > 0 && Portal.rewardOK ? '<button id="rDouble">🎬 Double coins</button>' : ''}</div>`, () => {
      if ($('#rDouble')) $('#rDouble').onclick = async e => { const b = e.currentTarget; b.disabled = true; const ok = await Portal.rewarded(); if (!ok) { if (Portal.rewardOK) b.disabled = false; else b.remove(); return toast('No ad available right now') } Sound.fx.beep && Sound.fx.beep(1320, .12); save.coins += r.coins; store(); refreshRank(); $('#rCoins').textContent = '+' + coinFmt(r.coins * 2); $('#rTotal').textContent = coinFmt(save.coins); b.textContent = 'Coins doubled ✓' }
      $('#rMenu').onclick = () => { dlg.close(); exitToMenu() }
      if ($('#rAgain')) $('#rAgain').onclick = async () => { dlg.close(); const o = Game.session.opts; await Portal.commercialBreak(); Game.start(o) }
    })
    dlg.oncancel = e => e.preventDefault()
  }

  // ---- Boot ----
  async function boot() {
    const bar = $('#loadBar'), txt = $('#loadText')
    bar.style.width = '20%'; txt.textContent = 'Starting…'
    await Portal.init()
    bar.style.width = '50%'; txt.textContent = 'Preparing hangar…'
    await new Promise(r => setTimeout(r, 30))
    Input.setupTouch(); HUD.init(); Game.boot(); Game.checkOrientation()
    // Outside a portal (own site / local test) phones go full screen on the first touch anywhere (stick,
    // buttons, menu: browsers allow full screen only in response to a touch, never on page load), and again on
    // the next touch if the player left full screen. Listening in the capture phase on touchend / pointerup
    // means controls that cancel their pointerdown (stick, throttle, buttons) still trigger it.
    // On Poki and CrazyGames the platform handles full screen (custom full-screen buttons are not allowed there).
    if (Portal.platform === 'standalone' && Input.touch) {
      const goFull = () => {
        const d = document.documentElement
        if (document.fullscreenElement || !d.requestFullscreen) return
        d.requestFullscreen({ navigationUI: 'hide' }).then(() => screen.orientation && screen.orientation.lock && screen.orientation.lock('landscape').catch(() => { })).catch(() => { })
      }
      for (const ev of ['touchend', 'pointerup', 'click']) addEventListener(ev, goFull, true)
    }
    $('#prevAc').onclick = () => step(-1); $('#nextAc').onclick = () => step(1)
    $('#fleetList').addEventListener('wheel', e => { if (abs(e.deltaY) > abs(e.deltaX)) { e.preventDefault(); const el = e.currentTarget; el.style.scrollBehavior = 'auto'; el.scrollLeft += e.deltaY; el.style.scrollBehavior = '' } }, { passive: false })
    $('#fly').onclick = fly
    $('#adUnlock').onclick = adUnlock
    document.querySelectorAll('[data-open]').forEach(b => b.onclick = () => ({ settings, controls, credits })[b.dataset.open](false))
    $('#pauseBtn').onclick = e => { e.currentTarget.blur(); Game.pause() }
    $('#camBtn').onclick = () => Input.press('camera')
    if (!AIRCRAFT_BY_ID[save.aircraft]) save.aircraft = 'f16c'
    if (!save.tutorialDone) sel.mode = 'school'
    showAircraft(); mission(); refreshRank()
    if (DEV) $('#rank').insertAdjacentHTML('beforeend', '<small style="color:var(--amber)">Dev build · all aircraft unlocked</small>')
    // Have the selected aircraft's real model ready before the hangar appears.
    bar.style.width = '75%'; txt.textContent = 'Loading aircraft…'
    await Promise.race([Models.ensure(save.aircraft), new Promise(r => setTimeout(r, 15000))])
    Game.showPreview(save.aircraft)
    bar.style.width = '100%'
    await new Promise(r => setTimeout(r, 200))
    $('#loading').hidden = true; if (Game.state === 'menu') $('#menu').hidden = false
    Portal.loaded()
    addEventListener('keydown', e => { if (Game.state === 'menu' && !dlg.open) { if (e.key === 'ArrowLeft') step(-1); if (e.key === 'ArrowRight') step(1); if (e.key === 'Enter') fly() } })
  }
  boot()
  return { results, pauseMenu, toast, open, revive }
})()
