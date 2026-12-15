const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
  await p.goto(pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href)
  await p.waitForFunction(() => !document.querySelector('#menu').hidden, null, { timeout: 30000 })
  const id = process.argv[2] || 'j20'
  await p.evaluate(id => Models.ensure(id), id)
  const c = await p.context().newCDPSession(p); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 200 }); await c.send('Profiler.start')
  await p.evaluate(id => { for (let i = 0; i < 3; i++) Models.build(AIRCRAFT_BY_ID[id], { number: '01' }) }, id)
  const { profile } = await c.send('Profiler.stop')
  const self = {}, byId = {}; for (const n of profile.nodes) byId[n.id] = n
  const dt = {}; profile.samples.forEach((s, i) => { dt[s] = (dt[s] || 0) + (profile.timeDeltas[i] || 0) })
  for (const n of profile.nodes) { const k = n.callFrame.functionName + ' ' + path.basename(n.callFrame.url) + ':' + n.callFrame.lineNumber; self[k] = (self[k] || 0) + (dt[n.id] || 0) / 1000 }
  const par = {}; for (const n of profile.nodes) for (const ch of n.children || []) par[ch] = n; const callers = {}; for (const n of profile.nodes) if (n.callFrame.functionName === 'copy' && dt[n.id]) { let q = par[n.id], chain = []; for (let i = 0; i < 4 && q; i++, q = par[q.id]) chain.push(q.callFrame.functionName + ':' + q.callFrame.lineNumber + ':' + q.callFrame.columnNumber); const k = chain.join(' < '); callers[k] = (callers[k] || 0) + dt[n.id] / 1000 } console.log(callers);
  console.log(Object.entries(self).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, v]) => v.toFixed(0).padStart(6) + 'ms ' + k).join('\n'))
  await b.close()
})()
