// Terrain, sky, clouds, water, lighting, time of day and weather.
'use strict'
const MAPS = [
  { name: 'Alpine', desc: 'Valley airbase ringed by 2,500 m peaks', sky: '#8fb8de', ground: '#4d6b3f' },
  { name: 'Canyon', desc: 'Desert mesas and deep canyons', sky: '#c9d6e6', ground: '#b5764a' },
  { name: 'Islands', desc: 'Tropical island chain over open ocean', sky: '#86c3ea', ground: '#3f7d43' },
  { name: 'Arctic', desc: 'Snowfields, frozen ridges and low sun', sky: '#bcd2ea', ground: '#e8eef2' }
]
const TIMES = [
  { name: 'Dawn', sunEl: 7, sunAz: 80, light: '#ffc79a', intensity: 1.6, amb: .55, sky: ['#f4b38d', '#3d5d8c'], fog: '#e7bfa2', night: 0 },
  { name: 'Day', sunEl: 52, sunAz: 150, light: '#fff4e2', intensity: 3.0, amb: 1.0, sky: ['#cfe3f2', '#2e63a3'], fog: '#c6d9e8', night: 0 },
  { name: 'Sunset', sunEl: 4, sunAz: 250, light: '#ff9a52', intensity: 1.5, amb: .5, sky: ['#ffab6a', '#3c4c86'], fog: '#e9a77d', night: 0 },
  { name: 'Night', sunEl: 35, sunAz: 200, light: '#8fa5d6', intensity: .35, amb: .18, sky: ['#141d33', '#03060f'], fog: '#0e1424', night: 1 }
]
const WEATHER = [
  { name: 'Clear', clouds: .25, fog: 1, wind: 3, gust: .3 },
  { name: 'Scattered', clouds: .55, fog: 1.25, wind: 7, gust: 1.2 },
  { name: 'Overcast', clouds: .9, fog: 2.0, wind: 11, gust: 2.5 }
]

const World = (() => {
  const R = 45000
  // Height function, mirrored exactly in GLSL below.
  const OCT = 6
  function noise(x, z) {
    let h = 0, a = 1, f = 1 / 5200, px = x, pz = z, ridge = 0
    for (let i = 0; i < OCT; i++) {
      const v = sin(px * f + 1.7 * i) * sin(pz * f * 1.13 + 2.3 * i)
      h += a * v; ridge += a * (1 - abs(v))
      const nx = px * .8 - pz * .6, nz = px * .6 + pz * .8
      px = nx + 913; pz = nz - 471; f *= 2.07; a *= .47
    }
    return [h, ridge]
  }
  let mapIndex = 0
  function baseMask(x, z) {
    // 0 at the airbase, 1 in the open terrain.
    const dx = max(0, abs(x + 120) - 420), dz = max(0, abs(z) - 2400)
    return smooth(700, 3800, hypot(dx, dz))
  }
  function corridor(x, z) {
    // Approach valleys along the runway axis: 0 inside, 1 outside.
    const az = abs(z), w = 600 + az * .06
    return max(smooth(w, w + 1800, abs(x + 60)), smooth(16000, 22000, az))
  }
  function heightAt(x, z) {
    const [n, r] = noise(x, z), m = baseMask(x, z)
    let h
    switch (mapIndex) {
      case 0: h = 260 + max(0, r - .95) * 1550 + n * 180; break
      case 1: { const raw = 140 + n * 330 + max(0, r - 1.2) * 300; const step = floor(raw / 110) * 110; h = step + smooth(.84, 1, (raw - step) / 110) * 110; break }
      case 2: h = n * 330 - 120 + max(0, r - 1.25) * 380; break
      default: h = 120 + n * 230 + max(0, r - 1.0) * 1250
    }
    const cap = max(0, (abs(z) - 1500) * .022)
    h = lerp(min(h, cap), h, corridor(x, z))
    return lerp(mapIndex === 2 ? 4 : 0, h, m)
  }
  const glslHeight = `
    uniform float mapIndex;
    vec2 tnoise(vec2 p){
      float h=0.,a=1.,f=1./5200.,ridge=0.;
      for(int i=0;i<${OCT};i++){
        float fi=float(i);
        float v=sin(p.x*f+1.7*fi)*sin(p.y*f*1.13+2.3*fi);
        h+=a*v; ridge+=a*(1.-abs(v));
        p=vec2(p.x*.8-p.y*.6+913.,p.x*.6+p.y*.8-471.);
        f*=2.07; a*=.47;
      }
      return vec2(h,ridge);
    }
    float smoothRange(float a,float b,float x){float t=clamp((x-a)/(b-a),0.,1.);return t*t*(3.-2.*t);}
    float baseMask(vec2 p){float dx=max(0.,abs(p.x+120.)-420.),dz=max(0.,abs(p.y)-2400.);return smoothRange(700.,3800.,length(vec2(dx,dz)));}
    float corridor(vec2 p){float az=abs(p.y),w=600.+az*.06;return max(smoothRange(w,w+1800.,abs(p.x+60.)),smoothRange(16000.,22000.,az));}
    float terrainHeight(vec2 p){
      vec2 nr=tnoise(p); float n=nr.x,r=nr.y,h;
      if(mapIndex<.5) h=260.+max(0.,r-.95)*1550.+n*180.;
      else if(mapIndex<1.5){float raw=140.+n*330.+max(0.,r-1.2)*300.;float st=floor(raw/110.)*110.;h=st+smoothRange(.84,1.,(raw-st)/110.)*110.;}
      else if(mapIndex<2.5) h=n*330.-120.+max(0.,r-1.25)*380.;
      else h=120.+n*230.+max(0.,r-1.)*1250.;
      float cap=max(0.,(abs(p.y)-1500.)*.022);
      h=mix(min(h,cap),h,corridor(p));
      return mix(mapIndex>1.5&&mapIndex<2.5?4.:0.,h,baseMask(p));
    }`

  let sunGlow = null
  // Sun glow: a soft halo with a hot core, drawn 50 km out towards the sun. Depth-tested, so hills
  // and clouds hide it; strongest at dawn and sunset, faint through overcast, off at night.
  function makeSunGlow() {
    const tex = canvasTexture(128, 128, (g, W, H) => {
      const r = g.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W / 2)
      for (const [x, a] of [[0, 1], [.04, .9], [.1, .42], [.25, .14], [.5, .04], [1, 0]]) r.addColorStop(x, 'rgba(255,255,255,' + a + ')')
      g.fillStyle = r; g.fillRect(0, 0, W, H)
    })
    tex.wrapS = tex.wrapT = T.ClampToEdgeWrapping
    const sp = new T.Sprite(new T.SpriteMaterial({ map: tex, transparent: true, blending: T.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }))
    sp.renderOrder = -5; sp.frustumCulled = false
    return sp
  }
  let scene, sun, hemi, terrain, water, sky, clouds, trees, stars, detailTex, cloudTex, noiseData, state = {}
  const uniforms = { mapIndex: { value: 0 }, detail: { value: null }, snowLine: { value: 1e5 }, palette: { value: [] }, time: { value: 0 }, wet: { value: 0 }, fields: { value: 0 }, forestAmt: { value: 0 }, hazeBase: { value: 0 } }

  // Tileable value-noise fBm, 4 independent channels:
  // R fine fBm, G medium fBm, B large blotches, A ridged (rock streaks).
  const NS = 256
  function genNoise() {
    const chans = [[8, 5, false], [4, 5, false], [3, 4, false], [6, 5, true]]
    seed = 4242
    return chans.map(([base, oct, ridged]) => {
      const f = new Float32Array(NS * NS)
      let amp = 1
      for (let o = 0; o < oct; o++) {
        const c = base << o, lat = new Float32Array(c * c)
        for (let i = 0; i < c * c; i++) lat[i] = rng()
        for (let y = 0; y < NS; y++) {
          const v = y / NS * c, j0 = floor(v), fv = v - j0, sv = fv * fv * (3 - 2 * fv), j1 = (j0 + 1) % c
          for (let x = 0; x < NS; x++) {
            const u = x / NS * c, i0 = floor(u), fu = u - i0, su = fu * fu * (3 - 2 * fu), i1 = (i0 + 1) % c
            const a = lat[j0 * c + i0], b = lat[j0 * c + i1], cc = lat[j1 * c + i0], d = lat[j1 * c + i1]
            let val = a + (b - a) * su + (cc - a + (a - b - cc + d) * su) * sv
            if (ridged) val = 1 - abs(2 * val - 1)
            f[y * NS + x] += val * amp
          }
        }
        amp *= ridged ? .55 : .5
      }
      let lo = 1e9, hi = -1e9
      for (const v of f) { lo = min(lo, v); hi = max(hi, v) }
      for (let i = 0; i < f.length; i++) f[i] = (f[i] - lo) / (hi - lo)
      return f
    })
  }
  // Bilinear sample matching the GPU's repeat-wrapped texture lookups (uv = xz / scale).
  function sampleN(ch, x, z, scale) {
    const d = noiseData[ch], u = (x / scale) * NS - .5, v = (z / scale) * NS - .5
    const i0 = floor(u), j0 = floor(v), fu = u - i0, fv = v - j0
    const w = (i, j) => d[(((j % NS) + NS) % NS) * NS + (((i % NS) + NS) % NS)]
    return lerp(lerp(w(i0, j0), w(i0 + 1, j0), fu), lerp(w(i0, j0 + 1), w(i0 + 1, j0 + 1), fu), fv)
  }

  function textures() {
    if (detailTex) return
    noiseData = genNoise()
    const px = new Uint8Array(NS * NS * 4)
    for (let i = 0; i < NS * NS; i++) for (let c = 0; c < 4; c++) px[i * 4 + c] = noiseData[c][i] * 255
    detailTex = new T.DataTexture(px, NS, NS, T.RGBAFormat)
    detailTex.wrapS = detailTex.wrapT = T.RepeatWrapping
    detailTex.magFilter = T.LinearFilter; detailTex.minFilter = T.LinearMipmapLinearFilter
    detailTex.generateMipmaps = true; detailTex.anisotropy = 8; detailTex.needsUpdate = true
    detailTex.userData.shared = true
    // Cloud puff: soft sphere eroded by noise, alpha only.
    const CS = 128, cp = new Uint8Array(CS * CS * 4)
    for (let y = 0; y < CS; y++) for (let x = 0; x < CS; x++) {
      const dx = (x + .5) / CS * 2 - 1, dy = (y + .5) / CS * 2 - 1, r = hypot(dx, dy)
      const n = sampleN(0, x * 2, y * 2, NS) * .6 + sampleN(1, x * 2, y * 2, NS) * .4
      const a = clamp((1 - r) * 1.6 - (1 - n) * .9, 0, 1)
      const i = (y * CS + x) * 4
      cp[i] = cp[i + 1] = cp[i + 2] = 255; cp[i + 3] = a * a * (3 - 2 * a) * 255
    }
    cloudTex = new T.DataTexture(cp, CS, CS, T.RGBAFormat)
    cloudTex.magFilter = T.LinearFilter; cloudTex.minFilter = T.LinearMipmapLinearFilter; cloudTex.generateMipmaps = true
    cloudTex.wrapS = cloudTex.wrapT = T.RepeatWrapping; cloudTex.needsUpdate = true
    cloudTex.userData.shared = true
  }

  // Terrain: CDLOD. Square patches of one shared grid, laid on a quadtree that is fixed to the world
  // (patches never slide, so the ground never "swims"), finer near the camera. Each vertex blends
  // ("morphs") to the next coarser grid before its patch meets a coarser neighbour, in two stages, so
  // the surface is continuous and crack-free at every distance.
  const TER = { N: 32, s0: 10, levels: 7, r0: 0, max: 1024 }
  function makeTerrain(quality) {
    TER.N = [16, 16, 32, 32][quality]; TER.s0 = [24, 14, 11, 9][quality]
    const P0 = TER.N * TER.s0; TER.r0 = 3.4 * P0
    TER.levels = 1; while (TER.r0 * 2 ** (TER.levels - 1) < R) TER.levels++
    const base = new T.PlaneGeometry(1, 1, TER.N, TER.N); base.rotateX(-PI / 2); base.translate(.5, 0, .5)
    const g = new T.InstancedBufferGeometry()
    g.index = base.index; g.setAttribute('position', base.attributes.position)
    const nodes = new T.InstancedBufferAttribute(new Float32Array(TER.max * 4), 4); nodes.setUsage(T.DynamicDrawUsage)
    g.setAttribute('iNode', nodes); g.instanceCount = 0
    uniforms.uN = { value: TER.N }; uniforms.uR0 = { value: TER.r0 }; uniforms.uAGL = { value: 0 }
    const mat = new T.MeshLambertMaterial({ color: '#ffffff' })
    // Per-pixel normals (Ultra) were dropped: lighting the exact surface on the coarse far triangles
    // drew visible facets, and three extra height evaluations per pixel cost a lot of frame time.
    const fragN = false
    mat.onBeforeCompile = sh => {
      Object.assign(sh.uniforms, uniforms)
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\n' + glslHeight + '\nvarying vec3 vWorld; varying vec3 vNW; attribute vec4 iNode; uniform float uN,uR0,uAGL;')
        .replace('#include <beginnormal_vertex>', `
          // CDLOD morph: odd grid vertices slide onto the next coarser grid as the patch nears its range.
          vec2 gi=floor(position.xz*uN+.5);
          vec2 wq=iNode.xy+gi/uN*iNode.z;
          float rl=uR0*exp2(iNode.w), dd=length(vec2(length(wq-cameraPosition.xz),uAGL));
          float k1=clamp((dd-.72*rl)/(.2*rl),0.,1.), k2=clamp((dd-1.44*rl)/(.4*rl),0.,1.);
          gi-=mod(gi,2.)*k1;
          vec2 gr=floor(gi+.5); gi-=step(1.5,mod(gr,4.))*2.*k2*k1;
          vec2 wp=iNode.xy+gi/uN*iNode.z;
          // Normal step grows with distance (vertex spacing grows too) to avoid aliasing.
          float e=max(6.,length(wp-cameraPosition.xz)*.012);
          float h0=terrainHeight(wp),hx=terrainHeight(wp+vec2(e,0.)),hz=terrainHeight(wp+vec2(0.,e));
          vec3 objectNormal=normalize(vec3(h0-hx,e,h0-hz)); vNW=objectNormal;`)
        .replace('#include <begin_vertex>', 'vec3 transformed=vec3(wp.x,h0,wp.y); vWorld=vec3(wp.x,h0,wp.y);\n// Sea floor drawn well below the water plane so depth precision never lets it flicker through at altitude (water shading computes true depth itself).\nif(mapIndex>1.5&&mapIndex<2.5&&h0<0.) transformed.y=h0*1.5-6.*smoothstep(0.,-1.5,h0);')
      sh.fragmentShader = (fragN ? '#define FRAG_N\n' : '') + sh.fragmentShader
        .replace('#include <common>', `#include <common>
          ${glslHeight}
          uniform sampler2D detail; uniform float snowLine,wet,fields,forestAmt,hazeBase; uniform vec3 palette[8];
          vec4 texS(vec2 uv){ vec2 x=uv*256.+.5, i=floor(x), f=x-i; f=f*f*f*(f*(f*6.-15.)+10.); return texture2D(detail,(i+f-.5)/256.); }
          varying vec3 vWorld; varying vec3 vNW;`)
        .replace('#include <color_fragment>', `
          vec3 P=vWorld; float h=P.y, dist=length(P-cameraPosition);
          #ifdef FRAG_N
            float ee=clamp(dist*.003,1.5,40.);
            float g0=terrainHeight(P.xz),gx=terrainHeight(P.xz+vec2(ee,0.)),gz=terrainHeight(P.xz+vec2(0.,ee));
            vec3 wN=normalize(vec3(g0-gx,ee,g0-gz));
          #else
            vec3 wN=normalize(vNW);
          #endif
          vec4 t1=texture2D(detail,P.xz/53.), t2=texS(P.xz/611.), t3=texS(P.xz/4700.), t4=texture2D(detail,P.xz/13.);
          float farK=smoothstep(1500.,12000.,dist);
          float nearK=1.-smoothstep(250.,1400.,dist);
          // Fine bump and grain only where they can be seen (saves texture fetches on most of the screen).
          if(nearK>0.){ float bx=texture2D(detail,(P.xz+vec2(2.,0.))/53.).r, bz=texture2D(detail,(P.xz+vec2(0.,2.))/53.).r;
          wN=normalize(wN+vec3(t1.r-bx,0.,t1.r-bz)*3.*nearK); }
          float slope=1.-wN.y;
          bool islands=mapIndex>1.5&&mapIndex<2.5;
          // Ground cover: meadow with dry patches.
          // Large soft variation (dry/lush areas) instead of 50 m blotches; subtle hue drift.
          vec3 col=mix(palette[0],palette[7],smoothstep(.42,.8,t3.b*.55+t2.b*.45)*.55);
          col*=.92+.16*t3.r;
          col*=vec3(1.+(t3.g-.5)*.1,1.,1.-(t3.g-.5)*.12);
          col*=.96+.08*t1.g;
          // Forest stands.
          float fw=.04+.07*farK; float forest=forestAmt*smoothstep(.54-fw,.54+fw,t3.g*.65+t2.b*.35+slope*.25)*(1.-smoothstep(snowLine-500.,snowLine-150.,h))*(1.-smoothstep(.45,.6,slope));
          if(islands) forest*=smoothstep(8.,25.,h);
          col=mix(col,palette[1]*(.7+.6*t4.r*t1.g),forest);
          // Farmland patchwork on flat lowland.
          float flatm=1.-smoothstep(.03,.09,slope);
          vec2 fp=mat2(.94,-.34,.34,.94)*P.xz+(t3.rg-.5)*520.+(t2.gb-.5)*26.; vec2 fsz=vec2(260.,180.); vec2 cell=floor(fp/fsz), fr=fract(fp/fsz);
          float hs=fract(sin(dot(cell,vec2(12.9898,78.233)))*43758.5453);
          vec3 fc=hs<.3?palette[5]:hs<.6?palette[6]:hs<.85?mix(palette[0],palette[5],.5):palette[7];
          fc*=.9+.18*fract(hs*13.7);
          fc=mix(fc,col,.3);
          // Far away the hard-edged field cells alias into noise: blend them toward their average tone.
          fc=mix(fc,mix(mix(palette[5],palette[6],.5),col,.45),smoothstep(2500.,9000.,dist));
          fc*=1.+.07*sin((hs>.5?fr.x*fsz.x:fr.y*fsz.y)*.9)*(1.-smoothstep(150.,700.,dist));
          float edge=min(min(fr.x,1.-fr.x)*fsz.x,min(fr.y,1.-fr.y)*fsz.y);
          float hedge=(1.-smoothstep(2.,6.,edge))*(1.-smoothstep(1200.,4000.,dist));
          float fm=fields*flatm*(1.-forest)*smoothstep(.42,.55,t3.r)*(1.-smoothstep(hazeBase+250.,hazeBase+450.,h));
          if(islands) fm*=smoothstep(10.,20.,h);
          col=mix(col,mix(fc,palette[1]*.8,hedge),fm);
          // Rock on steep ground, with strata.
          float rock=smoothstep(.22,.42,slope+(t2.r-.5)*.25+(t1.a-.5)*.1);
          vec3 rc=palette[2]*(.72+.5*t1.a*t2.g)*(.9+.14*sin(h*.11+t2.g*5.));
          col=mix(col,rc,rock);
          // Snow: ragged line, sheds from steep faces, thin in forests.
          float sw=70.+dist*.015; float sn=smoothstep(snowLine-sw,snowLine+sw,h+(t2.g-.5)*420.+(t1.r-.5)*50.-slope*380.)*(1.-smoothstep(.5,.72,slope))*(1.-forest*.85);
          col=mix(col,palette[3]*(.93+.07*t1.r),sn);
          // Beach: the sand band widens with distance (so it never thins below a pixel and sparkles along
          // far coasts) and the wet sand blends in smoothly instead of a hard 1.5 m step.
          if(islands){ float bw=min(dist*.0012,24.); float b=max(smoothstep(3.+bw*.3,9.+bw,h+(t1.r-.5)*5.),1.-baseMask(P.xz)); col=mix(palette[4]*(.88+.2*t1.r)*mix(.78,1.,smoothstep(.8,2.2+bw*.2,h)),col,b); }
          if(mapIndex>.5&&mapIndex<1.5){
            // Canyon: banded sedimentary strata on every cliff and terrace face; varnished caprock.
            float band=h/34.+t2.g*.5+t1.r*.15, bw=.5+.5*sin(band*6.2832);
            vec3 strata=mix(mix(palette[2]*.9,palette[1],smoothstep(.15,.7,bw)),palette[6]*1.05,smoothstep(.8,1.,bw)*.45);
            strata*=.88+.24*t1.a;
            col=mix(col,strata,smoothstep(.1,.28,slope));
            col*=1.-.18*smoothstep(.6,.9,t3.g)*(1.-smoothstep(.03,.1,slope));
          }
          if(mapIndex>2.5){
            // Arctic: wind-blown snow sheds off ridges and steep faces, exposing dark rock; sastrugi texture.
            float bare=smoothstep(.09,.2,slope+(t2.r-.5)*.12)+smoothstep(.66,.76,t3.b*.7+t2.g*.3)*.7;
            col=mix(col,palette[2]*(.55+.45*t1.a),clamp(bare,0.,1.)*.9);
            col*=mix(vec3(1.),vec3(.9,.95,1.04),smoothstep(.4,.7,t2.b));
          }
          col*=mix(1.,.93+.14*t4.r,nearK);
          // Close-up grain: grass/soil texture that only resolves at low level.
          float closeK=1.-smoothstep(40.,320.,dist);
          if(closeK>0.){ vec4 t5=texture2D(detail,P.xz/3.7), t6=texture2D(detail,P.xz/1.13);
          col*=mix(1.,(.9+.2*t5.g)*(.94+.12*t6.r),closeK); }
          diffuseColor.rgb*=col;`)
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n normal=normalize((viewMatrix*vec4(wN,0.)).xyz);')
        .replace('#include <fog_fragment>', `
          #ifdef USE_FOG
            float fogF=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
            // Valley haze: denser near the ground, gives depth to the landscape from altitude.
            fogF=max(fogF,(1.-exp(-vFogDepth*.00009))*exp(-max(vWorld.y-hazeBase,0.)/380.)*.42);
            gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fogF);
          #endif`)
    }
    const m = new T.Mesh(g, mat)
    m.frustumCulled = false; m.receiveShadow = true
    base.dispose()
    return m
  }
  // Quadtree selection, matching the shader's distance (horizontal distance + height above ground).
  const _fr = new T.Frustum(), _pm = new T.Matrix4(), _bx = new T.Box3()
  function selectTerrain(camPos, camera) {
    const g = terrain.geometry, arr = g.attributes.iNode.array, agl = max(0, camPos.y - surfaceAt(camPos.x, camPos.z))
    uniforms.uAGL.value = agl
    const cull = !!camera
    if (cull) { camera.updateMatrixWorld(); _pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); _fr.setFromProjectionMatrix(_pm) }
    let n = 0
    const range = l => TER.r0 * 2 ** l
    const dist = (x, z, size) => { const dx = max(0, x - camPos.x, camPos.x - x - size), dz = max(0, z - camPos.z, camPos.z - z - size); return hypot(hypot(dx, dz), agl) }
    const add = (x, z, size, l) => {
      if (n >= TER.max) return
      if (cull) { _bx.min.set(x, -900, z); _bx.max.set(x + size, 3400, z + size); if (!_fr.intersectsBox(_bx)) return }
      arr[n * 4] = x; arr[n * 4 + 1] = z; arr[n * 4 + 2] = size; arr[n * 4 + 3] = l; n++
    }
    const sel = (x, z, size, l) => {
      if (dist(x, z, size) > range(l)) return false
      if (l === 0 || dist(x, z, size) > range(l - 1)) { add(x, z, size, l); return true }
      const h = size / 2
      for (const [cx, cz] of [[x, z], [x + h, z], [x, z + h], [x + h, z + h]]) if (!sel(cx, cz, h, l - 1)) add(cx, cz, h, l - 1)
      return true
    }
    const L = TER.levels - 1, root = TER.N * TER.s0 * 2 ** L, rr = range(L)
    for (let ix = floor((camPos.x - rr) / root); ix <= floor((camPos.x + rr) / root); ix++)
      for (let iz = floor((camPos.z - rr) / root); iz <= floor((camPos.z + rr) / root); iz++) sel(ix * root, iz * root, root, L)
    g.instanceCount = n; g.attributes.iNode.needsUpdate = true; g.attributes.iNode.addUpdateRange ? (g.attributes.iNode.clearUpdateRanges(), g.attributes.iNode.addUpdateRange(0, n * 4)) : 0
    TER.count = n
  }

  // meadow, forest, rock, snow, sand, fieldA, fieldB, dry
  const PALETTES = [
    ['#5b7a3c', '#2c4728', '#6e6a62', '#f4f7fa', '#cdbb8c', '#8a9a45', '#a8955a', '#7b7a48'],
    ['#c08a56', '#a86c43', '#8e573a', '#efe6d8', '#d9bf8f', '#b98552', '#c99a63', '#9c6a44'],
    ['#4f8a3f', '#2b5a2a', '#6c6a5e', '#ffffff', '#e6d6a3', '#7fa04a', '#a3ae58', '#6f8a45'],
    ['#e4ebf1', '#2b3d33', '#6f7881', '#f7fafc', '#c9d2d8', '#d6e0e8', '#cfd9e2', '#b9c5cf']
  ]
  const MAPCFG = [
    { fields: 1, forest: 1, haze: 200 }, { fields: 0, forest: 0, haze: 100 },
    { fields: .6, forest: 1, haze: 0 }, { fields: 0, forest: .45, haze: 60 }
  ]
  // Same forest mask as the terrain shader (for tree placement).
  function forestAt(x, z, slope) {
    const h = heightAt(x, z), cfg = MAPCFG[mapIndex], sl = uniforms.snowLine.value
    let f = cfg.forest * smooth(.5, .58, sampleN(1, x, z, 4700) * .65 + sampleN(2, x, z, 611) * .35 + slope * .25)
    f *= (1 - smooth(sl - 500, sl - 150, h)) * (1 - smooth(.45, .6, slope))
    if (mapIndex === 2) f *= smooth(8, 25, h)
    return f
  }

  function makeSky() {
    const mat = new T.ShaderMaterial({
      side: T.BackSide, depthWrite: false, fog: false,
      uniforms: { sunDir: { value: new V3() }, horizon: { value: new T.Color() }, zenith: { value: new T.Color() }, sunColor: { value: new T.Color() }, night: { value: 0 }, cover: { value: .3 }, cloudMap: { value: cloudTex }, time: { value: 0 }, murk: { value: 0 }, murkCol: { value: new T.Color() } },
      vertexShader: 'varying vec3 vDir;void main(){vDir=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}',
      fragmentShader: `uniform vec3 sunDir,horizon,zenith,sunColor,murkCol;uniform float night,cover,time,murk;uniform sampler2D cloudMap;varying vec3 vDir;
        float hash(vec3 p){return fract(sin(dot(p,vec3(12.9898,78.233,45.164)))*43758.5453);}
        void main(){
          vec3 d=normalize(vDir); float y=d.y;
          vec3 col=mix(horizon,zenith,pow(clamp(y,0.,1.),.55));
          col=mix(col,horizon*.55,smoothstep(0.,-.25,y));
          float s=max(dot(d,sunDir),0.);
          col+=sunColor*(pow(s,8.)*.25+pow(s,64.)*.5)*(1.-night*.8);
          col+=sunColor*smoothstep(.9994,.9997,s)*(night>.5?1.2:6.);
          // High cirrus layer.
          vec2 uv=d.xz/(y+.12)*.35+vec2(time*.002,0.);
          float c=texture2D(cloudMap,uv).a*texture2D(cloudMap,uv*2.3+.3).a*2.;
          col=mix(col,mix(vec3(1.),sunColor,.25)*(1.-night*.85),clamp(c*cover,0.,.8)*smoothstep(0.,.15,y));
          if(night>.5){ float st=step(.9985,hash(floor(d*600.)))*smoothstep(0.,.3,y); col+=vec3(st*.9); }
          col=mix(col,murkCol,murk);   // inside the cloud deck
          gl_FragColor=vec4(col,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    })
    const m = new T.Mesh(new T.SphereGeometry(1000, 32, 16), mat)
    m.frustumCulled = false; m.renderOrder = -10
    return m
  }

  // Sea: depth-aware colour (turquoise shallows over sand, deep blue offshore), multi-scale waves
  // whose detail fades with distance, Schlick Fresnel sky reflection, sun glitter, lapping shore
  // foam and wind whitecaps. Depth comes from the same height function as the terrain.
  function makeWater() {
    const mat = new T.ShaderMaterial({
      fog: true, transparent: false,
      uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, { time: { value: 0 }, sunDir: { value: new V3() }, sunColor: { value: new T.Color() }, deep: { value: new T.Color('#123c52') }, shallow: { value: new T.Color('#2b9aa3') }, sand: { value: new T.Color('#d8c79a') }, skyCol: { value: new T.Color() }, skyTop: { value: new T.Color() }, detail: { value: detailTex }, night: { value: 0 }, wind: { value: 0 } }]),
      vertexShader: `varying vec3 vW;
        #include <fog_pars_vertex>
        void main(){vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;vec4 mvPosition=viewMatrix*w;gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
        }`,
      fragmentShader: `uniform float time,night,wind;uniform vec3 sunDir,sunColor,deep,shallow,sand,skyCol,skyTop;uniform sampler2D detail;varying vec3 vW;
        ${glslHeight}
        #include <fog_pars_fragment>
        void main(){
          vec2 p=vW.xz; vec3 v=normalize(cameraPosition-vW); float dist=length(cameraPosition-vW);
          // The coastline is decided here, per pixel, from the same height function as the terrain:
          // land pixels are not drawn at all, so land and sea never compete in the depth buffer
          // (a 1-2 m beach against the water plane flickered along every coast, worst from far away).
          float th=terrainHeight(p); if(th>0.) discard;
          float depth=-th;
          // Wave detail by distance band: ripples near, wind waves mid, glassy sheen far away.
          float nearK=1.-smoothstep(150.,1200.,dist), midK=1.-smoothstep(800.,7000.,dist);
          // Broad wind patches ("cat's paws"): rougher, darker zones drifting over the sea.
          float wpatch=texture2D(detail,p/5200.+vec2(time*.0006,0.)).g;
          float rough=(.55+.9*smoothstep(.35,.75,wpatch))*(.7+wind*.6);
          vec4 d1=texture2D(detail,p/143.+vec2(time*.011,time*.006)), d2=texture2D(detail,p/47.-vec2(time*.017,-time*.01)), d3=texture2D(detail,p/11.+vec2(time*.035,time*.027));
          vec2 dn=vec2(d1.r-.5,d1.g-.5)*.22*midK+vec2(d2.r-.5,d2.b-.5)*.16*nearK+vec2(d3.g-.5,d3.r-.5)*.09*(1.-smoothstep(40.,300.,dist));
          dn*=rough;
          // Swell: long rolling waves moving across the sea (normal-only, analytic), visible out to
          // several km, so the whole sea moves, not just the ripples under the jet.
          // Each wave fades out before a pixel spans a fifth of its length (no moire far away).
          float fp=length(fwidth(p));
          vec2 k1=vec2(.104,.03),k2=vec2(-.05,.16),k3=vec2(.21,-.09);
          vec2 sw=k1*cos(dot(p,k1)-time*1.0)*.5*(1.-smoothstep(4.,11.,fp))+k2*cos(dot(p,k2)-time*1.25)*.28*(1.-smoothstep(2.5,7.,fp))+k3*cos(dot(p,k3)-time*1.43)*.14*(1.-smoothstep(1.8,5.,fp));
          dn+=sw*(.6+wind*.8)*smoothstep(.5,6.,depth);
          vec3 n=normalize(vec3(dn.x,1.,dn.y));
          float NdV=max(dot(n,v),0.), F=.02+.98*pow(1.-NdV,5.);
          vec3 r=reflect(-v,n); r.y=abs(r.y);
          vec3 sky=mix(skyCol,skyTop,pow(clamp(r.y,0.,1.),.5));
          sky+=sunColor*pow(max(dot(r,sunDir),0.),10.)*.35*(1.-night);   // the bright sky around the sun, mirrored
          // Water body: light absorbed with depth; sand shows through in the shallows.
          float clear=exp(-depth/3.);
          vec3 body=mix(deep,shallow,exp(-depth/12.)*.85);
          body=mix(body,sand*.8,clear*.7);
          body*=.9+.1*wpatch;
          vec3 col=mix(body,sky,F*.9);
          // Sun: tight glints near, broad soft sun path farther out.
          vec3 h=normalize(sunDir+v); float NH=max(dot(n,h),0.);
          // Sun glitter: sharp glints near; farther out, many sub-pixel waves spread it into a wide,
          // shimmering sun path (energy-normalised lobe that widens with distance).
          float far=smoothstep(150.,6000.,dist), ex=mix(900.,70.,far);
          float tw=mix(smoothstep(.45,.75,d3.b*.6+d2.g*.4)*1.6+.2,1.,far);   // near: twinkling points
          col+=sunColor*(pow(NH,ex)*(ex+2.)*.0045*tw+pow(NH,40.)*.05)*(1.-night)*(1.-wind*.25);
          // Light through the wave tops: a little turquoise where waves face the viewer.
          col+=shallow*.12*smoothstep(.02,.12,dn.x*v.x+dn.y*v.z)*(1.-far)*(1.-night);
          // Shore: lapping foam line and wet-sand darkening; rare whitecaps only in real wind.
          float band=sin(depth*4.-time*1.3+d1.r*3.)*.5+.5;
          float foam=(1.-smoothstep(.05,1.,depth))*smoothstep(.55,.9,band*.6+d2.g*.5)*(1.-smoothstep(300.,2500.,dist))*.8;
          // Waterline: at least ~2 pixels wide (fwidth) so it never thins below a pixel and sparkles as
          // the view moves; fades out with distance, where the sandy shallows meet the beach softly.
          float wl=max(.1,fwidth(depth)*2.2);
          foam=max(foam,(1.-smoothstep(0.,wl,depth))*.35*(1.-smoothstep(1200.,5000.,dist)));
          float caps=smoothstep(.5,.9,wind)*smoothstep(.86,.96,d1.b*.55+d2.r*.45)*smoothstep(6.,20.,depth)*nearK*.5;
          col=mix(col,vec3(.9,.94,.95)*(1.-night*.75),clamp(foam+caps,0.,1.));
          gl_FragColor=vec4(col,1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`
    })
    Object.assign(mat.uniforms, { mapIndex: uniforms.mapIndex })
    // Where there is sea, the water wins against the (lowered) sea floor beneath it.
    mat.polygonOffset = true; mat.polygonOffsetFactor = -2; mat.polygonOffsetUnits = -4
    const m = new T.Mesh(new T.PlaneGeometry(2 * R, 2 * R, 1, 1).rotateX(-PI / 2), mat)
    m.frustumCulled = false
    return m
  }

  // Cumulus: each cloud is a cluster of lit billboard puffs with a flat base.
  // ---- Cloud deck: a stratocumulus layer at a realistic 3.2-3.7 km. Climbing out you break through it
  // into sunshine over a sea of cloud tops. Coverage follows the weather (Clear: broken with big gaps,
  // Overcast: solid). Drawn before the terrain with depth writes, so every covered pixel skips the
  // terrain shading behind it; above a solid deck the land is not drawn at all.
  // The deck is real relief, not a sheet: a grid whose height follows the cloud's thickness, so tops
  // rise into rolling domes, edges curve down into the gaps and the underside sags where it is thick.
  // Heights come from the same noise in JS and GLSL, so the in-cloud fog matches what is drawn.
  const DECK = { mid: 3420, base: 3150, top: 3900 }
  function deckNoise(x, z) {
    let n = 0, a = .5, px = x / 6500, pz = z / 6500
    for (let i = 0; i < 4; i++) { n += a * sin(px + 1.3 * i) * sin(pz * 1.17 + .7 * i); const qx = px * .8 - pz * .6 + 3.1, qz = px * .6 + pz * .8 - 1.7; px = qx * 2.03; pz = qz * 2.03; a *= .5 }
    return n
  }
  // Medium swells (~1.5 km): the domes on top of the deck.
  function deckSwell(x, z) {
    let n = 0, a = .55, px = x / 1500 + 7.3, pz = z / 1500 - 2.9
    for (let i = 0; i < 3; i++) { n += a * sin(px + 2.1 * i) * sin(pz * 1.21 + 1.4 * i); const qx = px * .6 - pz * .8 + 1.9, qz = px * .8 + pz * .6 + .4; px = qx * 1.97; pz = qz * 1.97; a *= .5 }
    return n * .5 + .5
  }
  const deckGLSL = `float deckNoise(vec2 p){ float n=0.,a=.5; p/=6500.; for(int i=0;i<4;i++){ float fi=float(i); n+=a*sin(p.x+1.3*fi)*sin(p.y*1.17+.7*fi); p=vec2(p.x*.8-p.y*.6+3.1,p.x*.6+p.y*.8-1.7)*2.03; a*=.5; } return n; }
    float deckSwell(vec2 p){ float n=0.,a=.55; p=p/1500.+vec2(7.3,-2.9); for(int i=0;i<3;i++){ float fi=float(i); n+=a*sin(p.x+2.1*fi)*sin(p.y*1.21+1.4*fi); p=vec2(p.x*.6-p.y*.8+1.9,p.x*.8+p.y*.6+.4)*1.97; a*=.5; } return n*.5+.5; }
    float deckThick(float n,float th){ return clamp((n-th)/.32,0.,1.); }
    float deckTopY(vec2 p,float th){ float t=deckThick(deckNoise(p),th); float sw=deckSwell(p); return ${DECK.mid.toFixed(1)}+(50.+400.*t*t*(3.-2.*t))*(.3+.7*sw*sw); }
    float deckBaseY(vec2 p,float th){ float t=deckThick(deckNoise(p),th); return ${DECK.mid.toFixed(1)}-(30.+230.*t)*(.65+.35*deckSwell(p*1.7)); }`
  const deckTh = cover => cover >= .85 ? -9 : .32 - cover * .95   // Clear: broken, Scattered: mostly closed, Overcast: solid
  const deckThick = n => clamp((n - state.deckTh) / .32, 0, 1)
  function deckTopY(x, z) { const t = deckThick(deckNoise(x, z)), sw = deckSwell(x, z); return DECK.mid + (50 + 400 * t * t * (3 - 2 * t)) * (.3 + .7 * sw * sw) }
  function deckBaseY(x, z) { const t = deckThick(deckNoise(x, z)); return DECK.mid - (30 + 230 * t) * (.65 + .35 * deckSwell(x * 1.7, z * 1.7)) }
  function deckDensity(x, z) { return smooth(state.deckTh - .1, state.deckTh + .1, deckNoise(x, z)) }
  const DECK_N = 176, DECK_CELL = 320
  function makeDeck() {
    // Two passes over one grid: an opaque core (depth-writing, so it hides the land or sky behind it)
    // and a blended soft edge. Alpha-to-coverage did both in one pass but drew a square dither grid and
    // stepped bands on many GPUs with anti-aliasing on.
    const U = T.UniformsUtils.merge([T.UniformsLib.fog, { map: { value: cloudTex }, th: { value: 0 }, above: { value: 1 }, sunDir: { value: new V3() }, lit: { value: new T.Color() }, shade: { value: new T.Color() }, time: { value: 0 }, edgeOnly: { value: 1 } }])
    const mk = core => new T.ShaderMaterial({
      fog: true, side: T.DoubleSide, transparent: !core, depthWrite: core, defines: core ? { CORE: 1 } : {},
      uniforms: U,
      vertexShader: `uniform float th,above; varying vec3 vW,vN; varying float vBig,vT,vH;
        ${deckGLSL}
        #include <fog_pars_vertex>
        void main(){
          vec4 w=modelMatrix*vec4(position,1.); vec2 p=w.xz;
          float big=deckNoise(p); vBig=big; float t=deckThick(big,th); vT=t;
          // Height from thickness x swell; the normal follows the swell (the main relief), so only the
          // cheap swell noise is evaluated again for it.
          float y, yx, yz, e=80.;
          if(above>.5){ float a=50.+400.*t*t*(3.-2.*t); float s0=deckSwell(p), s1=deckSwell(p+vec2(e,0.)), s2=deckSwell(p+vec2(0.,e));
            y=${DECK.mid.toFixed(1)}+a*(.3+.7*s0*s0); yx=${DECK.mid.toFixed(1)}+a*(.3+.7*s1*s1); yz=${DECK.mid.toFixed(1)}+a*(.3+.7*s2*s2); }
          else { float a=30.+230.*t; y=${DECK.mid.toFixed(1)}-a*(.65+.35*deckSwell(p*1.7)); yx=y; yz=y; }
          vN=normalize(vec3(y-yx,e,y-yz));
          w.y=y; vW=w.xyz; vH=clamp((y-${DECK.mid.toFixed(1)})/450.,0.,1.);
          vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D map; uniform float th,above,time,edgeOnly; uniform vec3 sunDir,lit,shade; varying vec3 vW,vN; varying float vBig,vT,vH;
        #include <fog_pars_fragment>
        void main(){
          vec2 p=vW.xz; float dist=length(cameraPosition-vW);
          float fd=1.-smoothstep(4000.,22000.,dist);
          vec2 u1=p/2600.+vec2(time*.0009,0.), u2=p/780.-vec2(0.,time*.0014);
          float b1=texture2D(map,u1).a, b2=above>.5?texture2D(map,u2).a:.5;
          float n=vBig+((b1-.5)*.42+(b2-.5)*.2)*fd;
          float dens=smoothstep(th-.16,th+.16,n);
          float alpha=smoothstep(.25,.85,dens);
          #ifdef CORE
            if(alpha<.985) discard;
          #else
            if(alpha<.02||(edgeOnly>.5&&alpha>=.985)) discard;
          #endif
          vec3 col;
          if(above>.5){
            float e=.015; float gx=texture2D(map,u1+vec2(e,0.)).a-b1, gz=texture2D(map,u1+vec2(0.,e)).a-b1;
            vec3 nrm=normalize(vN+vec3(-gx*7.*fd,0.,-gz*7.*fd));
            // Wrapped sun light (clouds scatter light round their sides) + sky light from above.
            // Direct sun on the slopes, cool sky light in the hollows, and height shading: crowns bright,
            // troughs between domes grey-blue, so the relief reads even under a high sun.
            float sunL=max(dot(nrm,sunDir),0.), crown=smoothstep(.05,.95,vH+(b1-.5)*.25);
            float l=clamp(.18+.72*sunL+.28*crown,0.,1.15);
            col=mix(shade*.9,lit*.95,l)*mix(.78,1.,dens)*mix(.86,1.,vT);
            vec3 v=normalize(vW-cameraPosition); col+=lit*pow(max(dot(v,sunDir),0.),8.)*.22*(1.-vT*.5);
          } else {
            col=mix(lit*.9,shade*.6,smoothstep(.2,1.,vT)*(.6+.4*b1));
          }
          gl_FragColor=vec4(col,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`
    })
    // Grid of cells; the outermost ring is stretched to the horizon so the deck has no visible edge.
    const g = new T.PlaneGeometry(DECK_N * DECK_CELL, DECK_N * DECK_CELL, DECK_N, DECK_N).rotateX(-PI / 2)
    const pa = g.attributes.position, half = DECK_N * DECK_CELL / 2
    for (let i = 0; i < pa.count; i++) { const x = pa.getX(i), z = pa.getZ(i); if (abs(x) >= half - 1 || abs(z) >= half - 1) { const k = R * 1.3 / max(abs(x), abs(z)); pa.setX(i, x * k); pa.setZ(i, z * k) } }
    const core = new T.Mesh(g, mk(true)), edge = new T.Mesh(g, mk(false))
    core.frustumCulled = edge.frustumCulled = false; edge.renderOrder = 2
    const grp = new T.Group(); grp.add(core, edge); grp.userData = { core, edge, u: U }
    return grp
  }
  let deck = null; const _murk = new T.Color()

  function makeClouds(cover, quality) {
    const nClouds = floor([16, 28, 44, 64][quality] * (.35 + cover * 1.3))
    const per = [7, 10, 13, 16][quality]
    const geo = new T.PlaneGeometry(1, 1)
    const mat = new T.ShaderMaterial({
      transparent: true, depthWrite: false, fog: true,
      uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, { map: { value: cloudTex }, lit: { value: new T.Color() }, shade: { value: new T.Color() }, center: { value: new V3() }, sunDir: { value: new V3() } }]),
      vertexShader: `attribute vec4 cloud; attribute vec4 info; uniform vec3 center,sunDir; varying vec2 vUv; varying float vShade, vFade, vSun;
        #include <fog_pars_vertex>
        void main(){
          vec3 c=cloud.xyz;
          vec2 base=info.zw;
          vec2 wc=center.xz+mod(base-center.xz+30000.,60000.)-30000.;
          c.xz+=wc-base;
          vec4 mvPosition=viewMatrix*vec4(c,1.);
          float s=cloud.w;
          // Rotate the sprite a little per puff to break repetition.
          float r=info.y*6.283; vec2 q=mat2(cos(r),-sin(r),sin(r),cos(r))*position.xy;
          mvPosition.xy+=q*s;
          vUv=uv; vUv=(mat2(cos(r),-sin(r),sin(r),cos(r))*(uv-.5))+.5;
          float d=length(mvPosition.xyz);
          vFade=smoothstep(s*.45,s*1.6,d);
          vShade=clamp(info.x+position.y*.35,0.,1.);
          vec3 vd=normalize(c-cameraPosition);
          vSun=pow(max(dot(vd,sunDir),0.),6.);
          gl_Position=projectionMatrix*mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `uniform sampler2D map; uniform vec3 lit,shade; varying vec2 vUv; varying float vShade, vFade, vSun;
        #include <fog_pars_fragment>
        void main(){ float a=texture2D(map,vUv).a*vFade; if(a<.01)discard;
          vec3 col=mix(shade,lit,vShade);
          col+=lit*vSun*.35*(1.-a);                // silver lining when looking toward the sun
          gl_FragColor=vec4(col,a*.92);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`
    })
    const inst = new T.InstancedBufferGeometry().copy(geo)
    const count = nClouds * per
    const data = new Float32Array(count * 4), info = new Float32Array(count * 4)
    const sd = state.sunDir
    seed = 1234
    let k = 0
    for (let i = 0; i < nClouds; i++) {
      const cx = (rng() - .5) * 60000, cz = (rng() - .5) * 60000
      const base = 1500 + rng() * 900 + cover * 300, w = 450 + rng() * 900, tall = 250 + rng() * 450 * (.5 + cover)
      for (let j = 0; j < per; j++) {
        const u = rng(), ang = rng() * TAU, rr = sqrt(rng()) * w
        const ox = cos(ang) * rr, oz = sin(ang) * rr * .7
        // Taller towers near the middle, flat base below.
        const top = tall * (1 - rr / w * .7)
        const y = base + rng() * top
        const size = (200 + rng() * 260) * (1 - rr / w * .35) * (y - base < 80 ? 1.25 : 1)
        data.set([cx + ox, max(y, base + size * .3), cz + oz, size], k * 4)
        // info: vertical shade (0 base .. 1 top), rotation seed, cluster centre.
        const vs = clamp((y - base) / max(1, top), 0, 1)
        const sunSide = (ox * sd.x + oz * sd.z) / w * .25
        info.set([clamp(.25 + vs * .65 + sunSide, 0, 1), u, cx, cz], k * 4); k++
      }
    }
    inst.setAttribute('cloud', new T.InstancedBufferAttribute(data, 4))
    inst.setAttribute('info', new T.InstancedBufferAttribute(info, 4))
    inst.instanceCount = count
    const m = new T.Mesh(inst, mat)
    m.frustumCulled = false; m.renderOrder = 5
    return m
  }

  // Forests: conifers and broadleaf trees placed by the same forest mask as the terrain shader.
  function makeTrees(quality) {
    if (mapIndex === 1) return null
    const count = [3000, 8000, 12000, 15000][quality], area = [16000, 21000, 25000, 30000][quality]
    // Conifer: trunk + three jagged tiers, shaded darker at the base. Broadleaf: trunk + a lumpy
    // crown of overlapping blobs. Vertex colours carry the shading; instance colour the species tint.
    const jag = (g, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); if (y < .49) p.setXYZ(i, p.getX(i) * (1 + (Math.sin(i * 12.9) * .5) * k), y, p.getZ(i) * (1 + (Math.cos(i * 7.3) * .5) * k)) } return g }
    const M = (x, y, z, sc = 1) => new T.Matrix4().compose(new V3(x, y, z), new T.Quaternion(), new V3(sc, sc, sc))
    const cb = new Models.Builder()
    cb.addGeometry(new T.CylinderGeometry(.035, .05, .2, 5, 1, true).translate(0, .1, 0), '#4a3626', false)
    cb.addGeometry(jag(new T.ConeGeometry(.42, .5, 7, 1, true), .35), '#b9c4b6', false, M(0, .38, 0))
    cb.addGeometry(jag(new T.ConeGeometry(.33, .42, 7, 1, true), .3), '#dde6d8', false, M(0, .6, 0))
    cb.addGeometry(jag(new T.ConeGeometry(.21, .36, 6, 1, true), .25), '#ffffff', false, M(0, .82, 0))
    const conGeo = cb.geometry()
    const bb = new Models.Builder()
    bb.addGeometry(new T.CylinderGeometry(.04, .07, .4, 5, 1, true).translate(0, .2, 0), '#55402c', false)
    bb.addGeometry(new T.IcosahedronGeometry(.36, 0), '#c3cdb8', false, M(-.14, .55, .05))
    bb.addGeometry(new T.IcosahedronGeometry(.33, 0), '#d7e0cc', false, M(.16, .58, -.08))
    bb.addGeometry(new T.IcosahedronGeometry(.34, 0), '#ffffff', false, M(0, .78, .04))
    const broGeo = bb.geometry()
    // Far LOD: a single shaded cone / octahedron (a few triangles) for tiles away from the camera.
    const fc = new Models.Builder(); fc.addGeometry(new T.ConeGeometry(.36, .95, 5, 1, true).translate(0, .55, 0), '#d0dacb', false); const conFar = fc.geometry()
    const fb = new Models.Builder(); fb.addGeometry(new T.OctahedronGeometry(.42, 0).scale(1, .85, 1).translate(0, .64, 0), '#dde5d2', false); const broFar = fb.geometry()
    const mat = new T.MeshLambertMaterial({ color: '#ffffff', vertexColors: true })
    // Trees are grouped into map tiles so tiles outside the view are culled and far tiles use the LOD.
    const TN = 6, tile = area / TN, list = []
    const tmp = new T.Object3D(), c = new T.Color()
    seed = 77
    let nc = 0, nb = 0
    for (let i = 0; i < count * 8 && nc + nb < count; i++) {
      // Half the trees within ~6 km of the base, where most of the flying happens.
      const span = i % 2 ? area : min(area, 12000), x = (rng() - .5) * span, z = (rng() - .5) * span
      if ((abs(x + 120) < 560 && abs(z) < 2700) || (abs(x) < 220 && abs(z) < 5500)) continue
      const h = heightAt(x, z)
      if (mapIndex === 2 && h < 6) continue
      const slope = 1 - 6 / hypot(heightAt(x + 6, z) - h, 6, heightAt(x, z + 6) - h)
      const f = forestAt(x, z, slope)
      // Dense in forests, sparse single trees elsewhere (none on the snowfields of the arctic).
      // Groves around the airfield boundary (outside the cleared strip) so the base sits in a landscape.
      const nearBase = mapIndex !== 3 && abs(x + 120) < 1400 && abs(z) < 3600 ? .55 * smooth(.48, .56, sampleN(2, x, z, 300)) : 0
      if (rng() > f * .95 + nearBase + (mapIndex === 3 ? 0 : .06)) continue
      const conifer = mapIndex === 3 || (mapIndex === 0 && (h > 450 || rng() < .55))
      const s = (conifer ? 8 : 7) + rng() * (conifer ? 14 : 9)
      tmp.position.set(x, h - .8, z); tmp.rotation.y = rng() * TAU
      if (conifer) tmp.scale.set(s * .85, s * 1.7, s * .85); else tmp.scale.set(s * 1.1, s * 1.05, s * 1.1)
      tmp.updateMatrix()
      if (conifer) c.set(mapIndex === 3 ? '#33493a' : '#304d2f').multiplyScalar(.75 + rng() * .45)
      else c.set(mapIndex === 2 ? '#4c7a34' : '#4f6e34').offsetHSL((rng() - .5) * .04, 0, 0).multiplyScalar(.75 + rng() * .45)
      list.push({ conifer, m: tmp.matrix.clone(), c: c.clone(), tx: clamp(floor((x / area + .5) * TN), 0, TN - 1), tz: clamp(floor((z / area + .5) * TN), 0, TN - 1) })
      conifer ? nc++ : nb++
    }
    const grp = new T.Group(); grp.userData.tiles = []
    for (let tx = 0; tx < TN; tx++) for (let tz = 0; tz < TN; tz++) for (const conifer of [true, false]) {
      const items = list.filter(t => t.tx === tx && t.tz === tz && t.conifer === conifer)
      if (!items.length) continue
      const im = new T.InstancedMesh(conifer ? conGeo : broGeo, mat, items.length)
      items.forEach((t, i) => { im.setMatrixAt(i, t.m); im.setColorAt(i, t.c) })
      im.computeBoundingSphere()
      im.userData = { near: conifer ? conGeo : broGeo, far: conifer ? conFar : broFar, center: new V3(((tx + .5) / TN - .5) * area, 0, ((tz + .5) / TN - .5) * area), half: tile / 2 }
      grp.add(im); grp.userData.tiles.push(im)
    }
    for (const g of [conGeo, broGeo, conFar, broFar]) g.userData.shared = true
    grp.userData.dispose = () => { for (const g of [conGeo, broGeo, conFar, broFar]) g.dispose(); mat.dispose() }
    return grp
  }
  // Tree LOD: full trees in tiles near the camera, simple shapes beyond ~2.5 km.
  function updateTrees(camPos) {
    if (!trees) return
    for (const im of trees.userData.tiles) {
      const u = im.userData, dx = max(0, abs(camPos.x - u.center.x) - u.half), dz = max(0, abs(camPos.z - u.center.z) - u.half)
      const g = hypot(dx, dz, camPos.y * .5) < 2500 ? u.near : u.far
      if (im.geometry !== g) im.geometry = g
    }
  }

  function build(sc, map, time, weather, quality) {
    scene = sc; mapIndex = map; textures()
    const tod = TIMES[time], wx = WEATHER[weather]
    state = { map, time, weather, tod, wx, wind: new V3(), gustT: 0, gust: new V3() }
    uniforms.mapIndex.value = map; uniforms.detail.value = detailTex
    uniforms.snowLine.value = [1150, 1e5, 1e5, -200][map]
    uniforms.palette.value = PALETTES[map].map(c => new T.Color(c))
    uniforms.fields.value = MAPCFG[map].fields; uniforms.forestAmt.value = MAPCFG[map].forest; uniforms.hazeBase.value = MAPCFG[map].haze

    const sunDir = new V3().setFromSphericalCoords(1, PI / 2 - tod.sunEl * DEG, tod.sunAz * DEG)
    state.sunDir = sunDir
    sun = new T.DirectionalLight(tod.light, tod.intensity * (1 - wx.clouds * .35))
    sun.castShadow = quality >= 2
    if (sun.castShadow) {
      // The shadow frustum only spans ~90 m around the aircraft: 1024 px is ~9 cm a texel at High.
      const s = quality === 3 && !(typeof Input !== 'undefined' && Input.touch) ? 2048 : 1024
      sun.shadow.mapSize.set(s, s)
      const cam = sun.shadow.camera; cam.left = cam.bottom = -45; cam.right = cam.top = 45; cam.near = 1; cam.far = 600
      sun.shadow.bias = -.0004; sun.shadow.normalBias = .04
    }
    scene.add(sun, sun.target)
    hemi = new T.HemisphereLight(new T.Color(tod.sky[0]).lerp(new T.Color('#ffffff'), .3), PALETTES[map][0], tod.amb * (1.1 + wx.clouds * .3))
    scene.add(hemi)

    const fogCol = new T.Color(tod.fog).lerp(new T.Color('#9aa3ab'), wx.clouds > .8 ? .4 : 0)
    scene.fog = new T.FogExp2(fogCol, .000034 * wx.fog * (map === 3 ? 1.3 : 1))
    scene.background = fogCol
    // Jets reflect this sky: its colours, the map's ground and the sun where it really is.
    if (typeof Models !== 'undefined' && Models.setSky) Models.setSky({ zenith: tod.sky[1], horizon: '#' + fogCol.getHexString(), ground: PALETTES[map][map === 3 ? 2 : 0], sunDir, sun: tod.light, night: tod.night, clouds: wx.clouds })

    terrain = makeTerrain(quality); scene.add(terrain)
    sky = makeSky()
    const su = sky.material.uniforms
    su.sunDir.value.copy(sunDir); su.horizon.value.copy(fogCol); su.zenith.value.set(tod.sky[1]); su.sunColor.value.set(tod.light)
    su.night.value = tod.night; su.cover.value = wx.clouds
    if (wx.clouds > .8) { su.zenith.value.lerp(new T.Color('#7d8792'), .7) }
    scene.add(sky)
    if (!sunGlow) sunGlow = makeSunGlow()
    { const low = tod.sunEl < 12, k = tod.night ? 0 : (low ? .75 : .5) * (wx.clouds > .8 ? .15 : 1 - wx.clouds * .4)
      sunGlow.material.color.set(tod.light).multiplyScalar(k); sunGlow.visible = k > 0; sunGlow.userData.size = low ? 30000 : 22000; scene.add(sunGlow) }
    water = null
    if (map === 2) {
      water = makeWater(); scene.add(water)
      const wu = water.material.uniforms
      wu.sunDir.value.copy(sunDir); wu.sunColor.value.set(tod.light); wu.skyCol.value.copy(fogCol); wu.night.value = tod.night
      wu.skyTop.value.set(tod.sky[1]).lerp(fogCol, .35); wu.wind.value = clamp(wx.wind / 12 + .1, 0, 1)
      if (tod.night) { wu.deep.value.set('#02070d'); wu.shallow.value.set('#071820') }
    }
    clouds = makeClouds(wx.clouds, quality); scene.add(clouds)
    const cu = clouds.material.uniforms
    cu.lit.value.set(tod.night ? '#3a4255' : '#ffffff').lerp(new T.Color(tod.light), .3); cu.shade.value.set(tod.night ? '#151a26' : wx.clouds > .8 ? '#6f7782' : '#8f9cad').lerp(new T.Color(tod.fog), .25); cu.sunDir.value.copy(sunDir)
    // Lighting for smoke trails: same sunlit / shadow colours as the clouds.
    state.smokeLight = { sunDir: sunDir.clone(), lit: cu.lit.value.clone(), shade: cu.shade.value.clone() }
    trees = makeTrees(quality); if (trees) scene.add(trees)
    deck = makeDeck(); scene.add(deck)
    { const du = deck.userData.u; state.deckTh = deckTh(wx.clouds); du.th.value = state.deckTh; du.sunDir.value.copy(sunDir); du.lit.value.copy(cu.lit.value); du.shade.value.copy(cu.shade.value)
      state.fogD = scene.fog.density; state.fogC = scene.fog.color.clone(); state.murkC = cu.shade.value.clone().lerp(cu.lit.value, .55); su.murkCol.value.copy(state.murkC) }

    // Wind: constant direction with gusts (turbulence) scaled by weather.
    const wdir = rand(0, TAU)
    state.wind.set(sin(wdir), 0, cos(wdir)).multiplyScalar(wx.wind * rand(.6, 1))
    return state
  }

  function update(dt, camPos, focus, camera) {
    if (!terrain) return
    selectTerrain(camPos, camera)
    sky.position.copy(camPos)
    if (sunGlow && sunGlow.visible) { sunGlow.position.copy(camPos).addScaledVector(state.sunDir, 50000); sunGlow.scale.setScalar(sunGlow.userData.size) }
    sky.material.uniforms.time.value += dt
    if (water) { water.position.set(camPos.x, 0, camPos.z); water.material.uniforms.time.value += dt }
    clouds.material.uniforms.center.value.copy(camPos)
    if (deck) {
      const above = camPos.y > DECK.mid, du = deck.userData.u
      // Snapped to whole cells: vertices land where the previous ones were, so the shapes never swim.
      deck.position.set(Math.round(camPos.x / DECK_CELL) * DECK_CELL, 0, Math.round(camPos.z / DECK_CELL) * DECK_CELL); du.above.value = above ? 1 : 0; du.time.value += dt
      // Above: opaque core first (the land it covers is never shaded) + soft edges blended after; over
      // a solid deck there are no edges. Below: one blended pass (it only covers the cheap sky).
      const ud = deck.userData, solid = state.deckTh < -5
      ud.core.visible = above; ud.core.renderOrder = -1
      ud.edge.visible = !(above && solid); du.edgeOnly.value = above ? 1 : 0
      // Inside the cloud: thick mist, not a white-out. Visibility ~1 km at the core, thinner near the
      // surfaces, and patchy (denser and thinner puffs drift past); brighter towards the sunlit top.
      const cx = camPos.x, cz = camPos.z, ty = deckTopY(cx, cz), by = deckBaseY(cx, cz)
      const depth = min(camPos.y - by, ty - camPos.y)
      const t0 = state.tCloud = (state.tCloud || 0) + dt
      const patch = .5 + .5 * sin(cx / 420 + t0 * .35) * sin(cz / 530 - t0 * .27)
      const inside = deckDensity(cx, cz) * smooth(-30, 160, depth) * (.55 + .45 * patch)
      scene.fog.density = state.fogD + inside * .0017
      const up = clamp((camPos.y - by) / max(1, ty - by), 0, 1)
      _murk.copy(state.murkC).lerp(du.lit.value, up * .5)
      scene.fog.color.copy(state.fogC).lerp(_murk, min(1, inside * 1.3)); scene.background = scene.fog.color
      sky.material.uniforms.murk.value = inside * .9; sky.material.uniforms.murkCol.value.copy(_murk); if (water) water.material.uniforms.skyCol.value.copy(scene.fog.color)
      // Above a solid deck nothing below can show: skip the land, sea, trees and low clouds entirely.
      const hide = state.deckTh < -5 && camPos.y > DECK.top + 120
      terrain.visible = !hide; clouds.visible = !hide; if (trees) trees.visible = !hide; if (water) water.visible = !hide
    }
    updateTrees(camPos)
    if (sun.castShadow) {
      sun.position.copy(focus).addScaledVector(state.sunDir, 300); sun.target.position.copy(focus)
    } else { sun.position.copy(state.sunDir).multiplyScalar(1000); sun.target.position.set(0, 0, 0) }
    // Gusts.
    state.gustT -= dt
    if (state.gustT <= 0) { state.gustT = rand(.4, 2); state.gustTarget = new V3(rand(-1, 1), rand(-.4, .4), rand(-1, 1)).multiplyScalar(state.wx.gust * 3) }
    state.gust.lerp(state.gustTarget || state.gust, 1 - exp(-dt * 1.5))
  }

  function windAt(p, out) {
    // Wind grows with altitude; turbulence near terrain.
    const h = max(0, p.y)
    out.copy(state.wind).multiplyScalar(.55 + min(1.6, h / 3000)).add(state.gust)
    return out
  }

  function clear() {
    if (trees) { scene.remove(trees); trees.userData.dispose() }
    for (const o of [terrain, sky, water, clouds, deck, sun, hemi]) if (o) { scene.remove(o); o.traverse(c => { if (c.isMesh) { c.geometry.dispose(); c.material.dispose() } }) }
    if (sun) scene.remove(sun.target)
    if (sunGlow) scene.remove(sunGlow)
    terrain = sky = water = clouds = trees = deck = null
  }

  const surfaceAt = (x, z) => { const h = heightAt(x, z); return mapIndex === 2 ? max(h, 0) : h }
  const isWater = (x, z) => mapIndex === 2 && heightAt(x, z) < 0
  return { get _ter() { return TER }, build, update, clear, heightAt, surfaceAt, isWater, windAt, get state() { return state }, get sun() { return sun }, get mapIndex() { return mapIndex } }
})()
