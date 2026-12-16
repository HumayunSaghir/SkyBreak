// 20 real-world fighters. Performance values are approximate figures from public sources
// (manufacturer fact sheets, air force fact files, Jane's-style references). Chinese and some
// Russian figures are public estimates. Geometry is a simplified procedural model in metres.
//
// Geometry conventions: s = distance aft of the nose (m). x = right, y = up.
//   body:   [s, halfWidth, top, bottom, nTop, nBottom]  (superellipse cross sections)
//   duct:   [s, x, y, halfWidth, halfHeight, n]          (intakes / engine nacelles, mirrored if x != 0)
//   wing/htail/canard/lex: sections [x, sLE, chord, y]   (mirrored)
//   fin:    {x, y, cant(deg), sec: [[height, sLE, chord], ...]}
'use strict'
const PAINT = {
  usGrey: ['#8f989f', '#7c858c', '#a2a9ae'], usDark: ['#6d747b', '#5f666c', '#7a8188'], stealth: ['#7d838a', '#727880', '#878d93'],
  gunship: ['#5d6369', '#545a60', '#666c72'], navy: ['#9aa2a9', '#8b939a', '#aab1b6'], gull: ['#b7bec4', '#a9b0b6', '#c4cacf'],
  plaGrey: ['#9ea8af', '#8c969d', '#b0b8bd'], plaDark: ['#5f666e', '#545b62', '#6b7279'], paf: ['#8e999d', '#7d888c', '#a0a9ad'],
  rafale: ['#7e8790', '#737c85', '#8a929a'], euro: ['#9ba4aa', '#8d969c', '#a9b0b5'], gripen: ['#8a9399', '#7e878d', '#979fa5'],
  ruBlue: ['#8fa4b5', '#6f8aa0', '#b8c6d0'], su57: ['#7d8f99', '#5e6f79', '#a5b3ba'], iaf: ['#8c9aa4', '#76858f', '#a2aeb6'],
  fulcrum: ['#9aa29e', '#7f8a86', '#b5bcb8'], mirage: ['#8d96a0', '#7a8590', '#9ea6ae'], sea: ['#6f7454', '#4f5b3c', '#9a8a66'],
  fishbed: ['#a9b0b5', '#959ca1', '#bcc2c6']
}

const AIRCRAFT = [
  {
    id: 'f22', name: 'F-22A Raptor', country: 'USA', role: 'Air superiority', crew: 1, paint: PAINT.stealth,
    length: 18.92, span: 13.56, wingArea: 78.04, empty: 19700, mtow: 38000, fuel: 8200,
    engines: 2, dryThrust: 116, abThrust: 156, maxMach: 2.25, ceiling: 19800, gMax: 9, gMin: -3,
    aoaMax: 60, clMax: 1.9, rollRate: 190, fbw: true, tvc: 'pitch', stealth: true, gun: 480, ir: 2, rdr: 6,
    vApproach: 72, tone: 1.0,
    body: [[0, 0, 0, 0], [1, .32, .22, .2, 1.6, 1.6], [2.5, .6, .42, .35, 1.7, 1.6], [4, .78, .62, .42, 1.8, 1.6], [6, .85, .64, .5, 2.2, 1.8], [9, 1.05, .62, .55, 2.5, 2], [13, 1.15, .56, .5, 2.5, 2], [15.5, 1.1, .45, .45, 2.6, 2], [17.2, 1, .36, .36, 3, 3]],
    ducts: [[[5.6, 1.12, -.15, .36, .58, 1.6], [7, 1.3, -.15, .46, .64, 1.7], [10, 1.35, -.12, .48, .6, 2], [13.5, 1.15, -.08, .45, .5, 2.2], [15.5, .95, 0, .4, .4, 2.5]]],
    wing: { sec: [[1.5, 8, 7.8, 0], [6.78, 12.66, 1.5, .05]], t: .045 },
    htail: { sec: [[1.4, 15, 3.1, 0], [4.35, 16.9, 1.2, 0]], t: .04, pivot: .35 },
    fins: [{ x: 1.7, y: .35, cant: 28, sec: [[0, 12.6, 3.7], [2.7, 14.6, 1.5]] }],
    nozzles: [{ x: .72, y: 0, s: 17.1, r: .5, len: 1.6, type: '2d' }],
    canopy: { s: 2.9, len: 4.1, w: .5, h: .55, seats: 1 },
    gear: { nose: 4.8, main: [1.55, 10.6], h: 2.05 }, tipRail: false, pylons: []
  },
  {
    id: 'f35', name: 'F-35A Lightning II', country: 'USA', role: 'Stealth multirole', crew: 1, paint: PAINT.usDark,
    length: 15.67, span: 10.7, wingArea: 42.7, empty: 13290, mtow: 31800, fuel: 8278,
    engines: 1, dryThrust: 125, abThrust: 191, maxMach: 1.6, ceiling: 15240, gMax: 9, gMin: -3,
    aoaMax: 50, clMax: 1.75, rollRate: 180, fbw: true, stealth: true, gun: 182, ir: 2, rdr: 4,
    vApproach: 75, tone: .9,
    body: [[0, 0, 0, 0], [1, .3, .25, .22, 1.7, 1.7], [2.3, .55, .45, .38, 1.8, 1.7], [3.6, .72, .66, .45, 2, 1.8], [5.5, .98, .78, .62, 2.2, 2], [8, 1.22, .78, .72, 2.5, 2.2], [11, 1.15, .72, .66, 2.4, 2.2], [13.5, .9, .62, .56, 2.4, 2.4], [14.6, .66, .54, .54, 2, 2]],
    ducts: [[[4.9, 1.02, .05, .3, .5, 1.7], [6.2, 1.12, .02, .42, .58, 1.8], [8.5, 1.05, 0, .38, .5, 2]]],
    wing: { sec: [[1.3, 7, 5.6, -.05], [5.35, 9.73, 1.8, 0]], t: .05 },
    htail: { sec: [[1.05, 12.7, 2.7, .05], [3.35, 14.4, 1.0, .05]], t: .04, pivot: .35 },
    fins: [{ x: 1.15, y: .62, cant: 25, sec: [[0, 10.6, 3.1], [2.25, 12.4, 1.3]] }],
    nozzles: [{ x: 0, y: 0, s: 14.5, r: .62, len: 1.2, type: 'round' }],
    canopy: { s: 2.8, len: 3.6, w: .48, h: .52, seats: 1 },
    gear: { nose: 4.2, main: [1.35, 8.6], h: 2.0 }, tipRail: false, pylons: []
  },
  {
    id: 'f16c', name: 'F-16C Fighting Falcon', country: 'USA', role: 'Multirole', crew: 1, paint: PAINT.usGrey,
    length: 15.06, span: 9.96, wingArea: 27.87, empty: 8570, mtow: 19200, fuel: 3200,
    engines: 1, dryThrust: 76, abThrust: 129, maxMach: 2.05, ceiling: 15240, gMax: 9, gMin: -3,
    aoaMax: 25, clMax: 1.65, rollRate: 240, fbw: true, gun: 511, ir: 2, rdr: 4,
    vApproach: 72, tone: 1.05,
    // Long ogive radome, cockpit section, chin intake blended into the belly, wide blended strakes.
    body: [[0, 0, 0, 0], [.5, .13, .13, .13], [1.2, .26, .27, .26], [2.0, .37, .39, .36], [2.8, .45, .48, .43, 2.2, 2.2], [3.8, .51, .55, .49, 2.4, 2.4], [4.8, .58, .58, .55, 2.6, 2.8], [6.0, .7, .6, .6, 2.9, 3.2], [7.2, .84, .6, .64, 3.3, 3.5], [8.6, .9, .58, .64, 3.5, 3.5], [10.0, .84, .55, .6, 3, 3.2], [11.5, .72, .52, .55, 2.8, 2.8], [12.8, .62, .5, .5, 2.4, 2.4], [13.9, .56, .46, .46]],
    ducts: [[[4.35, 0, -.9, .5, .38, 2.6], [5.2, 0, -.88, .56, .4, 2.8], [6.6, 0, -.8, .6, .38, 3], [8.2, 0, -.7, .58, .3, 3], [9.6, 0, -.62, .5, .18, 3], [10.8, 0, -.56, .38, .07, 2.5]]],
    wing: { sec: [[.75, 7.3, 5.0, -.05], [4.55, 10.45, 1.1, -.05]], t: .042 },
    lex: { sec: [[.42, 3.6, 4.4, -.02], [.72, 4.9, 3.0, -.03], [1.0, 6.3, 1.5, -.04]], t: .03 },
    htail: { sec: [[.72, 12.1, 2.7, -.1], [2.85, 13.55, .95, -.46]], t: .04, pivot: .4 },
    fins: [{ x: 0, y: .42, cant: 0, sec: [[0, 10.2, 4.0], [.5, 10.75, 3.3], [2.75, 13.05, 1.25]] }],
    ventral: { x: .55, s: 11.4, chord: 1.4, h: .6, cant: 15 },
    nozzles: [{ x: 0, y: 0, s: 13.75, r: .55, len: 1.3, type: 'round' }],
    canopy: { s: 2.75, len: 3.8, w: .45, h: .68, seats: 1 },
    spine: [5.8, 10.6, .42, .18],
    gear: { nose: 4.9, main: [1.15, 8.8], h: 1.75 }, tipRail: true, pylons: [.62, .8]
  },
  {
    id: 'f15e', name: 'F-15E Strike Eagle', country: 'USA', role: 'Strike fighter', crew: 2, paint: PAINT.gunship,
    length: 19.43, span: 13.05, wingArea: 56.5, empty: 14300, mtow: 36700, fuel: 5950,
    engines: 2, dryThrust: 79, abThrust: 129, maxMach: 2.5, ceiling: 18200, gMax: 9, gMin: -3,
    aoaMax: 30, clMax: 1.6, rollRate: 180, fbw: true, gun: 512, ir: 4, rdr: 4,
    vApproach: 75, tone: .95,
    body: [[0, 0, 0, 0], [1.2, .32, .32, .3], [3, .55, .55, .5], [4.5, .62, .72, .55], [7, .78, .76, .62, 2.4, 2.4], [10, 1.0, .62, .56, 3, 2.5], [14, 1.25, .56, .55, 3, 3], [17, 1.2, .5, .5, 3, 3], [18.2, 1.15, .45, .45, 3, 3]],
    ducts: [[[5.3, 1.28, -.1, .5, .78, 6], [7, 1.38, -.12, .55, .8, 5], [10, 1.5, -.15, .6, .7, 4], [12.5, 1.45, -.1, .5, .55, 3]], [[8.5, 1.75, .25, .25, .28, 2], [9.5, 1.95, .25, .32, .3, 2.4], [14, 1.95, .2, .32, .3, 2.4], [15.5, 1.85, .2, .2, .2, 2]]],
    wing: { sec: [[1.9, 9.3, 6.5, 0], [6.52, 13.9, 1.9, -.05]], t: .05 },
    htail: { sec: [[1.6, 16.0, 3.0, -.15], [4.3, 17.8, 1.4, -.15]], t: .04, pivot: .4 },
    fins: [{ x: 1.55, y: .5, cant: 2, sec: [[0, 13.6, 3.2], [3.0, 16.4, 1.5]] }],
    nozzles: [{ x: .62, y: 0, s: 18.0, r: .57, len: 1.35, type: 'round' }],
    canopy: { s: 3.1, len: 5.0, w: .52, h: .66, seats: 2 },
    gear: { nose: 5.6, main: [1.4, 11.2], h: 2.2 }, tipRail: false, pylons: [.55, .72]
  },
  {
    id: 'fa18e', name: 'F/A-18E Super Hornet', country: 'USA', role: 'Carrier multirole', crew: 1, paint: PAINT.navy,
    length: 18.31, span: 13.62, wingArea: 46.45, empty: 14552, mtow: 29937, fuel: 6780,
    engines: 2, dryThrust: 62, abThrust: 98, maxMach: 1.8, ceiling: 15000, gMax: 7.5, gMin: -3,
    aoaMax: 50, clMax: 1.95, rollRate: 220, fbw: true, gun: 412, ir: 2, rdr: 6,
    vApproach: 68, tone: 1.0,
    body: [[0, 0, 0, 0], [1.2, .3, .3, .28], [3, .52, .55, .48], [4.5, .6, .7, .52], [7, .75, .62, .6], [10, .95, .56, .6, 2.6, 2.4], [14, 1.1, .5, .55, 2.8, 2.6], [16.8, .98, .45, .45, 2.6, 2.6]],
    ducts: [[[7.4, 1.0, -.5, .38, .5, 3.5], [8.5, 1.08, -.5, .44, .56, 3], [11.5, 1.0, -.45, .42, .5, 2.6], [14, .8, -.3, .35, .35, 2]]],
    wing: { sec: [[1.4, 9.4, 4.8, -.1], [6.81, 11.4, 1.6, -.05]], t: .05 },
    lex: { sec: [[.55, 3.0, 6.6, .05], [1.45, 7.6, 1.9, -.05]], t: .03 },
    htail: { sec: [[1.3, 15.2, 2.9, -.15], [3.7, 16.4, 1.4, -.25]], t: .04, pivot: .35 },
    fins: [{ x: 1.25, y: .45, cant: 20, sec: [[0, 11.8, 3.4], [2.9, 14.4, 1.6]] }],
    nozzles: [{ x: .55, y: 0, s: 16.7, r: .52, len: 1.45, type: 'round' }],
    canopy: { s: 2.9, len: 3.7, w: .46, h: .58, seats: 1 },
    gear: { nose: 4.5, main: [1.6, 10.5], h: 2.0 }, tipRail: true, pylons: [.5, .7]
  },
  {
    id: 'f14', name: 'F-14 Tomcat', country: 'USA', role: 'Fleet interceptor', crew: 2, paint: PAINT.gull,
    length: 19.1, span: 19.55, wingArea: 52.5, empty: 19838, mtow: 33720, fuel: 7348,
    engines: 2, dryThrust: 61, abThrust: 125, maxMach: 2.34, ceiling: 16150, gMax: 7.5, gMin: -3,
    aoaMax: 30, clMax: 1.8, rollRate: 150, fbw: false, swing: true, gun: 675, ir: 2, rdr: 4,
    vApproach: 70, tone: .85,
    body: [[0, 0, 0, 0], [1.5, .33, .34, .32], [3.5, .58, .6, .54], [5.5, .66, .76, .58], [8, .72, .62, .52, 2.4, 2.2], [10.5, 1.85, .34, .3, 4.5, 4], [16, 1.9, .3, .25, 4.5, 4], [18.4, 1.5, .24, .2, 4, 4]],
    ducts: [[[6.1, 1.45, -.4, .55, .72, 5], [7.5, 1.55, -.4, .62, .75, 4.5], [11, 1.6, -.38, .62, .68, 3], [15, 1.6, -.3, .58, .58, 2.2], [17.4, 1.6, -.25, .55, .55, 2]]],
    glove: { sec: [[.6, 5.6, 9.0, 0], [2.6, 9.6, 4.6, 0]], t: .04 },
    wing: { sec: [[2.5, 9.9, 3.6, 0], [9.75, 12.4, 1.45, 0]], t: .05, pivot: [2.6, 10.9] },
    htail: { sec: [[1.9, 15.4, 3.4, -.25], [5.0, 17.6, 1.4, -.25]], t: .04, pivot: .35 },
    fins: [{ x: 1.6, y: .3, cant: 5, sec: [[0, 13.2, 3.4], [3.0, 16.0, 1.6]] }],
    ventral: { x: 1.4, s: 14.5, chord: 1.6, h: .7, cant: 10 },
    nozzles: [{ x: 1.6, y: -.25, s: 17.4, r: .55, len: 1.4, type: 'round' }],
    canopy: { s: 3.2, len: 5.0, w: .52, h: .64, seats: 2 },
    gear: { nose: 4.6, main: [2.4, 11.6], h: 2.35 }, tipRail: false, pylons: [], bodyPylons: [[1.0, 8.2], [1.0, 12.4]]
  },
  {
    id: 'j10c', name: 'J-10C', country: 'China', role: 'Multirole', crew: 1, paint: PAINT.plaGrey,
    length: 16.9, span: 9.75, wingArea: 39, empty: 8850, mtow: 19277, fuel: 4500,
    engines: 1, dryThrust: 79, abThrust: 125, maxMach: 1.8, ceiling: 18000, gMax: 9, gMin: -3,
    aoaMax: 30, clMax: 1.55, rollRate: 240, fbw: true, gun: 200, ir: 2, rdr: 4,
    vApproach: 75, tone: 1.08,
    body: [[0, 0, 0, 0], [1, .25, .25, .25], [2.5, .45, .48, .42], [4, .55, .66, .48, 2.2, 2.2], [6, .62, .6, .58], [9, .72, .55, .64], [12, .68, .54, .6], [14.8, .55, .5, .5], [15.5, .5, .46, .46]],
    ducts: [[[5.0, 0, -.98, .6, .38, 3.2], [5.8, 0, -.98, .62, .42, 3], [8.5, 0, -.82, .55, .38, 3], [11, 0, -.6, .4, .2, 2]]],
    wing: { sec: [[.9, 7.6, 7.3, -.2], [4.87, 12.65, 1.6, -.25]], t: .04 },
    canard: { sec: [[.6, 5.0, 1.9, .3], [2.55, 6.5, .75, .38]], t: .04, pivot: .45 },
    fins: [{ x: 0, y: .5, cant: 0, sec: [[0, 10.6, 4.0], [2.9, 13.8, 1.3]] }],
    ventral: { x: .5, s: 13.2, chord: 1.6, h: .7, cant: 25 },
    nozzles: [{ x: 0, y: 0, s: 15.3, r: .56, len: 1.5, type: 'round' }],
    canopy: { s: 2.9, len: 3.4, w: .43, h: .6, seats: 1 },
    gear: { nose: 5.3, main: [1.15, 9.8], h: 1.85 }, tipRail: false, pylons: [.5, .72]
  },
  {
    id: 'j20', name: 'J-20', country: 'China', role: 'Stealth air superiority', crew: 1, paint: PAINT.plaDark,
    length: 20.3, span: 12.88, wingArea: 73, empty: 17000, mtow: 37000, fuel: 12000,
    engines: 2, dryThrust: 90, abThrust: 142, maxMach: 2.0, ceiling: 20000, gMax: 9, gMin: -3,
    aoaMax: 40, clMax: 1.75, rollRate: 180, fbw: true, stealth: true, gun: 0, ir: 2, rdr: 4,
    vApproach: 78, tone: .92,
    body: [[0, 0, 0, 0], [1.3, .3, .25, .22, 1.6, 1.6], [3, .58, .48, .38, 1.7, 1.6], [5, .75, .68, .45, 1.9, 1.7], [7.5, .95, .66, .55, 2.2, 1.8], [11, 1.15, .6, .55, 2.4, 2], [15, 1.2, .55, .5, 2.5, 2], [18, 1.05, .45, .42, 2.6, 2.2], [19.3, .95, .4, .4, 2.8, 2.4]],
    ducts: [[[6.0, 1.2, -.1, .35, .6, 1.7], [7.5, 1.32, -.12, .45, .7, 1.7], [11, 1.3, -.1, .46, .62, 2], [14, 1.15, -.05, .42, .5, 2.2]]],
    wing: { sec: [[1.6, 11, 7.3, 0], [6.44, 15.84, 1.5, -.05]], t: .04 },
    lex: { sec: [[1.0, 7.4, 4.2, .1], [1.7, 10.2, 1.6, .05]], t: .03 },
    canard: { sec: [[1.15, 6.6, 2.6, .25], [3.6, 8.8, .9, .38]], t: .035, pivot: .4 },
    fins: [{ x: 1.5, y: .4, cant: 25, sec: [[0, 15.6, 2.8], [1.9, 17.0, 1.2]], moving: true }],
    ventral: { x: 1.35, s: 16.6, chord: 1.8, h: .75, cant: 30 },
    nozzles: [{ x: .62, y: 0, s: 19.2, r: .55, len: 1.4, type: 'round' }],
    canopy: { s: 3.1, len: 4.2, w: .48, h: .56, seats: 1 },
    gear: { nose: 5.6, main: [1.5, 12.6], h: 2.15 }, tipRail: false, pylons: []
  },
  {
    id: 'j35', name: 'J-35', country: 'China', role: 'Stealth multirole', crew: 1, paint: PAINT.plaGrey,
    length: 17.3, span: 11.5, wingArea: 50, empty: 17000, mtow: 28000, fuel: 8000,
    engines: 2, dryThrust: 72, abThrust: 110, maxMach: 1.8, ceiling: 16000, gMax: 9, gMin: -3,
    aoaMax: 45, clMax: 1.75, rollRate: 190, fbw: true, stealth: true, gun: 0, ir: 2, rdr: 4,
    vApproach: 74, tone: .98,
    body: [[0, 0, 0, 0], [1.1, .3, .25, .22, 1.6, 1.6], [2.6, .58, .46, .38, 1.7, 1.6], [4.2, .75, .66, .45, 1.9, 1.7], [6.5, .95, .66, .55, 2.2, 1.8], [10, 1.15, .6, .55, 2.4, 2], [13.5, 1.1, .55, .5, 2.5, 2], [16.2, .95, .42, .42, 2.6, 2.2]],
    ducts: [[[5.2, 1.1, -.05, .3, .52, 1.7], [6.6, 1.2, -.06, .4, .6, 1.8], [9.5, 1.15, -.05, .4, .52, 2]]],
    wing: { sec: [[1.4, 8, 6.4, 0], [5.75, 11.65, 1.8, 0]], t: .045 },
    htail: { sec: [[1.3, 14.0, 2.7, .05], [3.6, 15.7, 1.0, .05]], t: .04, pivot: .35 },
    fins: [{ x: 1.35, y: .45, cant: 26, sec: [[0, 11.8, 3.0], [2.2, 13.6, 1.2]] }],
    nozzles: [{ x: .6, y: 0, s: 16.1, r: .52, len: 1.1, type: 'round' }],
    canopy: { s: 2.9, len: 3.8, w: .48, h: .54, seats: 1 },
    gear: { nose: 4.6, main: [1.45, 10.0], h: 2.0 }, tipRail: false, pylons: []
  },
  {
    id: 'jf17', name: 'JF-17 Thunder Block III', country: 'Pakistan / China', role: 'Light multirole', crew: 1, paint: PAINT.paf,
    length: 14.93, span: 9.45, wingArea: 24.4, empty: 6586, mtow: 12700, fuel: 2330,
    engines: 1, dryThrust: 49, abThrust: 84, maxMach: 1.6, ceiling: 16920, gMax: 8.5, gMin: -3,
    aoaMax: 26, clMax: 1.6, rollRate: 220, fbw: true, gun: 200, ir: 2, rdr: 2,
    vApproach: 70, tone: 1.12,
    body: [[0, 0, 0, 0], [1, .25, .25, .25], [2.4, .43, .46, .4], [3.8, .52, .63, .45, 2.2, 2.2], [5.8, .62, .58, .55], [8.5, .7, .5, .6], [11.5, .62, .48, .5], [13.4, .5, .45, .45]],
    ducts: [[[4.9, .82, -.18, .28, .5, 2.2], [5.6, .9, -.2, .33, .55, 2.2], [8.5, .8, -.2, .32, .5, 2.2], [10.5, .6, -.15, .25, .35, 2]]],
    wing: { sec: [[.85, 7.3, 3.9, -.1], [4.55, 10.09, 1.2, -.12]], t: .045 },
    lex: { sec: [[.6, 4.2, 4.0, -.05], [1.0, 7.0, .8, -.08]], t: .03 },
    htail: { sec: [[.6, 11.3, 2.3, 0], [2.4, 12.6, 1.0, -.05]], t: .04, pivot: .4 },
    fins: [{ x: 0, y: .45, cant: 0, sec: [[0, 9.8, 3.4], [2.5, 12.6, 1.2]] }],
    ventral: { x: .45, s: 11.6, chord: 1.4, h: .55, cant: 20 },
    nozzles: [{ x: 0, y: 0, s: 13.3, r: .48, len: 1.4, type: 'round' }],
    canopy: { s: 2.8, len: 3.2, w: .42, h: .6, seats: 1 },
    gear: { nose: 4.4, main: [1.05, 8.4], h: 1.7 }, tipRail: true, pylons: [.6]
  },
  {
    id: 'rafale', name: 'Dassault Rafale C', country: 'France', role: 'Omnirole', crew: 1, paint: PAINT.rafale,
    length: 15.27, span: 10.9, wingArea: 45.7, empty: 9850, mtow: 24500, fuel: 4700,
    engines: 2, dryThrust: 50, abThrust: 75, maxMach: 1.8, ceiling: 15835, gMax: 9, gMin: -3.6,
    aoaMax: 32, clMax: 1.7, rollRate: 270, fbw: true, gun: 125, ir: 2, rdr: 4,
    vApproach: 64, tone: 1.15,
    body: [[0, 0, 0, 0], [1, .25, .26, .24], [2.5, .45, .5, .4], [4, .55, .66, .48, 2.2, 2.2], [6, .64, .6, .55], [9, .85, .52, .6, 2.4, 2.4], [12, .86, .5, .55, 2.5, 2.5], [14.1, .78, .45, .45, 2.5, 2.5]],
    ducts: [[[5.2, .82, -.58, .34, .45, 2.2], [6, .9, -.6, .4, .5, 2.2], [9, .85, -.55, .4, .45, 2.4], [11.5, .7, -.4, .3, .3, 2]]],
    wing: { sec: [[.8, 7.6, 6.6, -.35], [5.45, 12.76, 1.4, -.3]], t: .04 },
    canard: { sec: [[.85, 5.3, 2.0, .05], [2.85, 6.8, .8, .2]], t: .035, pivot: .45 },
    fins: [{ x: 0, y: .5, cant: 0, sec: [[0, 10.4, 3.8], [2.4, 13.3, 1.2]] }],
    nozzles: [{ x: .45, y: 0, s: 14.1, r: .45, len: 1.1, type: 'round' }],
    canopy: { s: 2.7, len: 3.3, w: .43, h: .6, seats: 1 },
    probe: [.38, .5, .6, 3.4],
    gear: { nose: 4.4, main: [1.35, 9.2], h: 1.8 }, tipRail: true, pylons: [.55, .75]
  },
  {
    id: 'typhoon', name: 'Eurofighter Typhoon', country: 'Europe', role: 'Air superiority / swing-role', crew: 1, paint: PAINT.euro,
    length: 15.96, span: 10.95, wingArea: 51.2, empty: 11000, mtow: 23500, fuel: 5000,
    engines: 2, dryThrust: 60, abThrust: 90, maxMach: 2.0, ceiling: 19812, gMax: 9, gMin: -3,
    aoaMax: 28, clMax: 1.65, rollRate: 250, fbw: true, gun: 150, ir: 2, rdr: 4,
    vApproach: 70, tone: 1.1,
    body: [[0, 0, 0, 0], [1, .25, .26, .24], [2.5, .45, .5, .42], [4, .55, .66, .48, 2.2, 2.2], [6, .66, .6, .55], [9, .86, .52, .55, 2.4, 2.4], [12.5, .88, .5, .5, 2.5, 2.5], [14.9, .8, .45, .45, 2.5, 2.5]],
    ducts: [[[5.2, 0, -.92, .8, .36, 3.2], [6, 0, -.92, .84, .42, 3], [9, 0, -.8, .78, .38, 3], [11.5, 0, -.55, .55, .2, 2]]],
    wing: { sec: [[.85, 7.6, 7.0, -.4], [5.47, 13.6, 1.2, -.4]], t: .04 },
    canard: { sec: [[.5, 3.4, 1.6, -.05], [2.25, 4.8, .6, .05]], t: .035, pivot: .45 },
    fins: [{ x: 0, y: .5, cant: 0, sec: [[0, 11, 3.9], [2.6, 14.0, 1.2]] }],
    nozzles: [{ x: .47, y: 0, s: 14.9, r: .47, len: 1.1, type: 'round' }],
    canopy: { s: 2.7, len: 3.4, w: .44, h: .6, seats: 1 },
    gear: { nose: 3.6, main: [1.2, 9.6], h: 1.8 }, tipRail: false, pylons: [.5, .7, .88]
  },
  {
    id: 'gripen', name: 'Saab Gripen E', country: 'Sweden', role: 'Multirole', crew: 1, paint: PAINT.gripen,
    length: 15.2, span: 8.6, wingArea: 30, empty: 8000, mtow: 16500, fuel: 3400,
    engines: 1, dryThrust: 62, abThrust: 98, maxMach: 2.0, ceiling: 16000, gMax: 9, gMin: -3,
    aoaMax: 28, clMax: 1.6, rollRate: 250, fbw: true, gun: 120, ir: 2, rdr: 4,
    vApproach: 66, tone: 1.12,
    body: [[0, 0, 0, 0], [1, .24, .25, .23], [2.4, .42, .46, .38], [3.8, .5, .62, .45, 2.2, 2.2], [5.8, .58, .55, .52], [8.5, .62, .5, .52], [12, .58, .48, .5], [14.1, .48, .42, .42]],
    ducts: [[[4.8, .7, -.15, .28, .48, 2.2], [5.5, .78, -.16, .32, .52, 2.2], [8.5, .72, -.15, .3, .48, 2.2], [10.5, .55, -.1, .22, .3, 2]]],
    wing: { sec: [[.75, 7.6, 6.0, -.2], [4.3, 11.15, 1.3, -.2]], t: .04 },
    canard: { sec: [[.7, 5.2, 1.8, .2], [2.45, 6.6, .7, .3]], t: .035, pivot: .45 },
    fins: [{ x: 0, y: .45, cant: 0, sec: [[0, 10.4, 3.4], [2.3, 13.0, 1.1]] }],
    nozzles: [{ x: 0, y: 0, s: 14.0, r: .47, len: 1.2, type: 'round' }],
    canopy: { s: 2.6, len: 3.2, w: .42, h: .58, seats: 1 },
    gear: { nose: 3.8, main: [1.0, 8.9], h: 1.65 }, tipRail: true, pylons: [.6]
  },
  {
    id: 'su57', name: 'Su-57', country: 'Russia', role: 'Stealth air superiority', crew: 1, paint: PAINT.su57,
    length: 20.1, span: 14.1, wingArea: 78.8, empty: 18000, mtow: 35000, fuel: 10300,
    engines: 2, dryThrust: 88, abThrust: 142, maxMach: 2.0, ceiling: 20000, gMax: 9, gMin: -3,
    aoaMax: 70, clMax: 1.9, rollRate: 200, fbw: true, tvc: '3d', stealth: true, gun: 150, ir: 2, rdr: 4,
    vApproach: 72, tone: .9,
    body: [[0, 0, 0, 0], [1.4, .32, .28, .24, 1.7, 1.7], [3.2, .6, .5, .4, 1.8, 1.7], [5.2, .72, .72, .45, 2, 1.8], [8, .92, .6, .45, 2.2, 2], [11, 1.75, .44, .34, 3.5, 3], [15, 1.85, .38, .3, 3.5, 3], [18, 1.3, .3, .26, 3, 3], [20.1, .35, .2, .18, 2.5, 2.5]],
    ducts: [[[7.6, 1.5, -.48, .5, .58, 3], [9, 1.55, -.46, .6, .62, 2.8], [13, 1.58, -.42, .6, .6, 2.3], [17, 1.58, -.36, .58, .58, 2], [19, 1.58, -.34, .56, .56, 2]]],
    wing: { sec: [[2.2, 10.4, 6.2, -.1], [7.05, 15.67, 1.6, -.1]], t: .04 },
    lex: { sec: [[1.2, 6.6, 4.0, -.02], [2.4, 9.2, 1.5, -.08]], t: .03 },
    htail: { sec: [[2.0, 17.0, 3.0, -.3], [4.9, 18.8, 1.3, -.3]], t: .04, pivot: .35 },
    fins: [{ x: 1.8, y: .2, cant: 26, sec: [[0, 14.4, 3.3], [2.6, 16.4, 1.6]], moving: true }],
    nozzles: [{ x: 1.58, y: -.34, s: 19.0, r: .55, len: 1.4, type: 'round' }],
    canopy: { s: 3.2, len: 4.1, w: .5, h: .6, seats: 1 },
    gear: { nose: 5.2, main: [1.75, 12.2], h: 2.1 }, tipRail: false, pylons: []
  },
  {
    id: 'su35', name: 'Su-35S', country: 'Russia', role: 'Air superiority', crew: 1, paint: PAINT.ruBlue,
    length: 21.9, span: 15.3, wingArea: 62, empty: 18400, mtow: 34500, fuel: 11500,
    engines: 2, dryThrust: 86, abThrust: 142, maxMach: 2.25, ceiling: 18000, gMax: 9, gMin: -3,
    aoaMax: 60, clMax: 1.85, rollRate: 200, fbw: true, tvc: '3d', gun: 150, ir: 2, rdr: 6,
    vApproach: 72, tone: .88,
    body: [[0, 0, 0, 0], [1.5, .32, .32, .3], [3.5, .55, .56, .48], [5.5, .68, .86, .55, 2.2, 2.2], [8, .8, .76, .5], [10.5, 1.2, .55, .36, 3, 3], [14, 1.55, .42, .3, 3.5, 3], [18, 1.25, .35, .26, 3, 3], [20, .6, .3, .25, 2.5, 2.5], [21.9, .22, .2, .18]],
    ducts: [[[7.8, 1.25, -.78, .5, .6, 4.5], [9.5, 1.32, -.72, .6, .64, 3.5], [14, 1.4, -.6, .62, .62, 2.6], [19.8, 1.42, -.45, .56, .56, 2]]],
    wing: { sec: [[2.0, 10.8, 5.8, -.15], [7.3, 15.57, 1.5, -.15]], t: .045 },
    lex: { sec: [[.85, 5.4, 5.6, .05], [2.05, 9.6, 1.6, -.1]], t: .03 },
    htail: { sec: [[2.0, 17.4, 3.4, -.5], [5.0, 19.6, 1.4, -.5]], t: .04, pivot: .35 },
    fins: [{ x: 2.05, y: .12, cant: 0, sec: [[0, 14.0, 3.6], [3.5, 17.2, 1.6]] }],
    ventral: { x: 1.45, s: 15.6, chord: 1.6, h: .75, cant: 8 },
    nozzles: [{ x: 1.42, y: -.45, s: 19.9, r: .56, len: 1.4, type: 'round' }],
    canopy: { s: 3.3, len: 4.0, w: .5, h: .66, seats: 1 },
    gear: { nose: 6.0, main: [2.15, 13.4], h: 2.25 }, tipRail: true, pylons: [.55, .72]
  },
  {
    id: 'su30mki', name: 'Su-30MKI', country: 'India', role: 'Air superiority / strike', crew: 2, paint: PAINT.iaf,
    length: 21.94, span: 14.7, wingArea: 62, empty: 18400, mtow: 38800, fuel: 9640,
    engines: 2, dryThrust: 75, abThrust: 123, maxMach: 2.0, ceiling: 17300, gMax: 9, gMin: -3,
    aoaMax: 60, clMax: 1.9, rollRate: 190, fbw: true, tvc: '3d', gun: 150, ir: 2, rdr: 6,
    vApproach: 72, tone: .86,
    body: [[0, 0, 0, 0], [1.5, .32, .32, .3], [3.5, .55, .56, .48], [5.5, .68, .86, .55, 2.2, 2.2], [8, .8, .78, .5], [10.5, 1.2, .55, .36, 3, 3], [14, 1.55, .42, .3, 3.5, 3], [18, 1.25, .35, .26, 3, 3], [20, .6, .3, .25, 2.5, 2.5], [21.9, .22, .2, .18]],
    ducts: [[[7.8, 1.25, -.78, .5, .6, 4.5], [9.5, 1.32, -.72, .6, .64, 3.5], [14, 1.4, -.6, .62, .62, 2.6], [19.8, 1.42, -.45, .56, .56, 2]]],
    wing: { sec: [[2.0, 10.8, 5.8, -.15], [7.0, 15.3, 1.6, -.15]], t: .045 },
    lex: { sec: [[.85, 5.4, 5.6, .05], [2.05, 9.6, 1.6, -.1]], t: .03 },
    canard: { sec: [[1.0, 6.6, 1.8, .25], [3.0, 7.8, .8, .3]], t: .035, pivot: .45 },
    htail: { sec: [[2.0, 17.4, 3.4, -.5], [5.0, 19.6, 1.4, -.5]], t: .04, pivot: .35 },
    fins: [{ x: 2.05, y: .12, cant: 0, sec: [[0, 14.0, 3.6], [3.5, 17.2, 1.6]] }],
    ventral: { x: 1.45, s: 15.6, chord: 1.6, h: .75, cant: 8 },
    nozzles: [{ x: 1.42, y: -.45, s: 19.9, r: .56, len: 1.4, type: 'round' }],
    canopy: { s: 3.2, len: 5.4, w: .52, h: .66, seats: 2 },
    gear: { nose: 6.0, main: [2.15, 13.4], h: 2.25 }, tipRail: true, pylons: [.55, .72]
  },
  {
    id: 'mig29', name: 'MiG-29', country: 'Russia', role: 'Air superiority', crew: 1, paint: PAINT.fulcrum,
    length: 17.37, span: 11.36, wingArea: 38, empty: 11000, mtow: 18000, fuel: 3500,
    engines: 2, dryThrust: 50, abThrust: 81, maxMach: 2.25, ceiling: 18000, gMax: 9, gMin: -3,
    aoaMax: 26, clMax: 1.7, rollRate: 200, fbw: false, gun: 150, ir: 4, rdr: 2,
    vApproach: 72, tone: 1.02,
    body: [[0, 0, 0, 0], [1.3, .28, .28, .27], [3, .48, .5, .42], [4.5, .58, .76, .45, 2.2, 2.2], [6.5, .66, .66, .45], [9, 1.15, .45, .3, 3, 3], [13, 1.38, .38, .28, 3.5, 3], [15.5, 1.0, .32, .25, 3, 3], [17.2, .35, .2, .18]],
    ducts: [[[6.2, .98, -.76, .4, .48, 4.5], [7.5, 1.02, -.72, .48, .54, 3.8], [12, 1.1, -.56, .52, .55, 2.6], [15.9, 1.1, -.42, .46, .46, 2]]],
    wing: { sec: [[1.65, 9.4, 4.6, -.1], [5.68, 13.0, 1.4, -.1]], t: .045 },
    lex: { sec: [[.7, 4.4, 5.0, .05], [1.7, 8.6, 1.0, -.05]], t: .03 },
    htail: { sec: [[1.6, 14.4, 2.6, -.42], [3.9, 15.9, 1.1, -.42]], t: .04, pivot: .35 },
    fins: [{ x: 1.6, y: .08, cant: 6, sec: [[0, 11.6, 3.0], [2.6, 14.4, 1.2]] }],
    nozzles: [{ x: 1.1, y: -.42, s: 15.9, r: .47, len: 1.2, type: 'round' }],
    canopy: { s: 2.9, len: 3.2, w: .44, h: .62, seats: 1 },
    gear: { nose: 4.4, main: [1.6, 10.8], h: 1.95 }, tipRail: false, pylons: [.45, .62, .78]
  },
  {
    id: 'm2000', name: 'Mirage 2000C', country: 'France', role: 'Interceptor', crew: 1, paint: PAINT.mirage,
    length: 14.36, span: 9.13, wingArea: 41, empty: 7500, mtow: 17000, fuel: 3160,
    engines: 1, dryThrust: 64, abThrust: 95, maxMach: 2.2, ceiling: 17060, gMax: 9, gMin: -3.2,
    aoaMax: 29, clMax: 1.45, rollRate: 270, fbw: true, gun: 250, ir: 2, rdr: 2,
    vApproach: 78, tone: 1.06,
    body: [[0, 0, 0, 0], [1.2, .24, .25, .24], [2.6, .42, .46, .4], [3.8, .5, .63, .45, 2.2, 2.2], [5.5, .56, .56, .5], [8.5, .62, .5, .55], [11.5, .62, .48, .5], [13.4, .55, .45, .45]],
    ducts: [[[4.5, .72, -.05, .3, .45, 2], [5.4, .78, -.06, .34, .5, 2], [8.5, .72, -.05, .32, .46, 2], [10, .6, -.05, .2, .3, 2]]],
    cones: [[.72, -.05, 4.5, .22, .6]],
    wing: { sec: [[.7, 5.8, 7.6, -.3], [4.56, 11.9, .7, -.3]], t: .04 },
    lex: { sec: [[.95, 5.0, 1.3, .1], [1.5, 5.9, .4, .1]], t: .02 },
    fins: [{ x: 0, y: .45, cant: 0, sec: [[0, 9.0, 4.2], [2.6, 12.6, 1.2]] }],
    nozzles: [{ x: 0, y: 0, s: 13.3, r: .5, len: 1.1, type: 'round' }],
    canopy: { s: 2.7, len: 3.0, w: .42, h: .58, seats: 1 },
    probe: [.32, .5, .4, 3.1],
    gear: { nose: 3.9, main: [1.3, 8.4], h: 1.75 }, tipRail: false, pylons: [.62]
  },
  {
    id: 'f4e', name: 'F-4E Phantom II', country: 'USA', role: 'Fighter-bomber', crew: 2, paint: PAINT.sea, camo: true,
    length: 19.2, span: 11.7, wingArea: 49.2, empty: 13757, mtow: 28030, fuel: 5600,
    engines: 2, dryThrust: 53, abThrust: 80, maxMach: 2.23, ceiling: 18300, gMax: 8.5, gMin: -3,
    aoaMax: 22, clMax: 1.35, rollRate: 140, fbw: false, gun: 640, ir: 4, rdr: 4,
    vApproach: 78, tone: .8,
    body: [[0, 0, 0, 0], [1.5, .3, .32, .3], [3.5, .5, .55, .5], [5, .56, .72, .5, 2.2, 2.2], [7, .75, .7, .6, 2.5, 2.5], [10, 1.05, .62, .62, 3, 3], [13, 1.0, .58, .62, 3, 3], [15.5, .7, .62, .45], [17.5, .45, .62, .3], [19.2, .18, .4, .12]],
    ducts: [[[5.6, .92, -.1, .34, .62, 5], [6.5, .98, -.12, .4, .66, 4.5], [9.5, 1.0, -.18, .42, .62, 3.5], [12, .85, -.3, .35, .5, 3], [14.6, .62, -.42, .5, .5, 2]]],
    wing: { sec: [[1.2, 8.6, 5.6, -.45], [4.2, 11.6, 2.7, -.45], [5.85, 13.25, 1.6, -.1]], t: .05 },
    htail: { sec: [[.5, 15.6, 2.8, .65], [3.0, 17.4, 1.2, -.4]], t: .04, pivot: .35 },
    fins: [{ x: 0, y: .6, cant: 0, sec: [[0, 13.4, 4.0], [2.6, 16.5, 1.6]] }],
    nozzles: [{ x: .62, y: -.42, s: 14.6, r: .5, len: 1.3, type: 'round' }],
    canopy: { s: 3.4, len: 5.4, w: .5, h: .64, seats: 2 },
    gear: { nose: 4.6, main: [2.6, 10.8], h: 2.15 }, tipRail: false, pylons: [.62], bodyPylons: [[.8, 8.4], [.8, 11.8]]
  },
  {
    id: 'mig21', name: 'MiG-21bis', country: 'USSR', role: 'Interceptor', crew: 1, paint: PAINT.fishbed,
    length: 14.5, span: 7.15, wingArea: 23, empty: 5846, mtow: 10400, fuel: 2390,
    engines: 1, dryThrust: 40, abThrust: 70, maxMach: 2.05, ceiling: 17500, gMax: 8.5, gMin: -3,
    aoaMax: 28, clMax: 1.35, rollRate: 170, fbw: false, gun: 200, ir: 4, rdr: 0,
    vApproach: 82, tone: 1.18,
    body: [[0, .42, .42, .42], [1.5, .5, .5, .5], [3.2, .55, .62, .55], [4.6, .58, .76, .55, 2.2, 2], [6.5, .6, .72, .58], [9, .6, .62, .58], [11.5, .55, .55, .55], [12.9, .5, .5, .5]],
    cones: [[0, 0, -.9, .32, 1.3]],
    wing: { sec: [[.55, 6.4, 6.0, -.25], [3.58, 10.99, .9, -.25]], t: .04 },
    htail: { sec: [[.5, 10.5, 1.9, -.2], [2.6, 12.0, .8, -.2]], t: .04, pivot: .35 },
    fins: [{ x: 0, y: .5, cant: 0, sec: [[0, 9.2, 3.6], [2.4, 12.2, 1.0]] }],
    ventral: { x: 0, s: 11.2, chord: 1.4, h: .65, cant: 0 },
    nozzles: [{ x: 0, y: 0, s: 12.8, r: .5, len: .9, type: 'round' }],
    canopy: { s: 3.5, len: 2.4, w: .38, h: .44, seats: 1 },
    gear: { nose: 3.4, main: [1.4, 8.0], h: 1.7 }, tipRail: false, pylons: [.45, .7]
  }
]

// Derived constants used by the flight model.
for (const a of AIRCRAFT) {
  a.semi = a.span / 2
  a.aspect = a.span * a.span / a.wingArea
  a.cgS = a.length * 0.55
  a.mass0 = a.empty + a.fuel * 0.75 + 450
  a.totalDry = a.dryThrust * a.engines
  a.totalAB = a.abThrust * a.engines
  a.speedLabel = 'Mach ' + a.maxMach.toFixed(2)
}
const AIRCRAFT_BY_ID = Object.fromEntries(AIRCRAFT.map(a => [a.id, a]))
// Unlock order for progression: first six are free.
const STARTERS = ['f16c', 'mig21', 'mig29', 'f4e', 'm2000', 'jf17']
// Hangar prices in coins (F-16 free). Roughly: one decent combat run buys an early jet; the
// fifth-generation fighters are long-term goals.
const JET_COST = { f16c: 0, mig21: 300, f4e: 400, jf17: 500, m2000: 600, mig29: 800, gripen: 1000, fa18e: 1300, j10c: 1600, rafale: 2000, typhoon: 2400, f14: 2800, f15e: 3200, su30mki: 3600, su35: 4200, j35: 4800, f35: 5500, j20: 6200, su57: 7000, f22: 8000 }
// Alternative: unlock by watching rewarded ads (progress is kept between sessions).
// Rewarded ads: one ad = one reward (portal rule). Cheap jets unlock for good; the rest can be tried for one flight.
const AD_UNLOCK_MAX = 800
const adUnlocks = id => JET_COST[id] <= AD_UNLOCK_MAX
const UNLOCK_XP = { f16c: 0, mig21: 0, mig29: 0, f4e: 0, m2000: 0, jf17: 0, gripen: 600, fa18e: 900, j10c: 1200, rafale: 1600, typhoon: 2000, f14: 2400, f15e: 2900, su30mki: 3400, su35: 4000, j35: 4700, f35: 5400, j20: 6200, su57: 7000, f22: 8000 }
