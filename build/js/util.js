// Shared helpers, constants and saved settings.
'use strict'
const T = THREE, V3 = THREE.Vector3, Q4 = THREE.Quaternion
const { sin, cos, tan, abs, min, max, sqrt, atan2, asin, acos, PI, exp, pow, round, floor, ceil, sign, hypot } = Math
const TAU = PI * 2, DEG = PI / 180, G0 = 9.81
const KMH = 3.6, KT = 1.94384, FT = 3.28084
const clamp = (x, a, b) => x < a ? a : x > b ? b : x
const lerp = (a, b, t) => a + (b - a) * t
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
const approach = (x, target, rate, dt) => x + (target - x) * (1 - exp(-rate * dt))
const wrapPi = a => { a = (a + PI) % TAU; if (a < 0) a += TAU; return a - PI }
const $ = s => document.querySelector(s)

// Deterministic random numbers (repeatable scenery).
let seed = 7
function rng() { seed = (Math.imul(1664525, seed) + 1013904223) >>> 0; return seed / 4294967296 }
const rand = (a = 0, b = 1) => a + Math.random() * (b - a)

// International standard atmosphere (troposphere + lower stratosphere).
function atmosphere(h) {
  h = clamp(h, -500, 30000)
  const tempK = h < 11000 ? 288.15 - 0.0065 * h : 216.65
  const pressure = h < 11000 ? 101325 * pow(tempK / 288.15, 5.2559) : 22632 * exp(-(h - 11000) / 6341.6)
  const density = pressure / (287.05 * tempK)
  return { density, sigma: density / 1.225, sound: sqrt(1.4 * 287.05 * tempK), tempK }
}

// Persistent settings and progression.
const save = {
  quality: matchMedia('(pointer:coarse)').matches ? 1 : 2,
  volume: 0.8, music: 0.5, units: 'metric', model: 'assisted', difficulty: 1,
  invertPitch: false, mouseAim: false, fps: false, sensitivity: 1,
  xp: 0, kills: 0, flights: 0, landings: 0, best: 0, unlocked: [], coins: 0, adProg: {}, aircraft: 'rafale', map: 0, time: 1, weather: 0,
  tutorialDone: false, starter: 'rafale'
}
// Saves made before the Rafale became the free starter jet (no 'starter' field) keep the F-16 they flew.
function adoptSave(o) {
  if (!o || typeof o !== 'object') return
  const old = !o.starter && Object.keys(o).length > 0
  Object.assign(save, o)
  if (old) { save.unlocked = Array.isArray(save.unlocked) ? save.unlocked : []; if (!save.unlocked.includes('f16c')) save.unlocked.push('f16c'); save.starter = 'rafale' }
}
try { adoptSave(JSON.parse(localStorage.getItem('skybreak2') || '{}')) } catch (e) { }
function store() { const j = JSON.stringify(save); try { localStorage.setItem('skybreak2', j) } catch (e) { } if (typeof Portal !== 'undefined') Portal.persist(j) }

// Canvas texture helper.
function canvasTexture(w, h, draw, srgb = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  draw(c.getContext('2d'), w, h)
  const t = new T.CanvasTexture(c)
  t.wrapS = t.wrapT = T.RepeatWrapping
  if (srgb) t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  return t
}

function disposeTree(obj) {
  obj.traverse(m => {
    if (m.geometry && !m.geometry.userData.shared) m.geometry.dispose()
    if (m.material) for (const mat of [].concat(m.material)) { if (mat.userData.shared) continue; if (mat.map && !mat.map.userData.shared) mat.map.dispose(); mat.dispose() }
  })
}

const fmt = {
  speed: ms => save.units === 'metric' ? round(ms * KMH) : round(ms * KT),
  speedUnit: () => save.units === 'metric' ? 'km/h' : 'kt',
  alt: m => save.units === 'metric' ? round(m) : round(m * FT),
  altUnit: () => save.units === 'metric' ? 'm' : 'ft',
  dist: m => save.units === 'metric' ? (m / 1000).toFixed(1) + ' km' : (m / 1852).toFixed(1) + ' nm'
}
