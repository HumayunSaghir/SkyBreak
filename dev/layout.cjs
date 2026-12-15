// Menu layout check at several viewports: screenshots + whether the jet's projected bounds stay in #stage.
const { chromium } = require('playwright'), path = require('path'), { pathToFileURL } = require('url')
const url = pathToFileURL(path.join(__dirname, '..', 'build', 'index.html')).href
const sizes = (process.argv[2] || '1920x1080,1275x580,1366x768,1024x700,844x390,390x844').split(',')
;(async () => {
  const b = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] })
  for (const sz of sizes) {
    const [w, h] = sz.split('x').map(Number), errs = []
    const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: w < 900 || h < 500 })
    p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()) })
    await p.goto(url); await p.addStyleTag({ content: '*{transition:none!important}' }); await p.waitForTimeout(2500)
    if (process.env.AC) { await p.click('#fleetList button[data-id="' + process.env.AC + '"]'); await p.mouse.move(600, 200); await p.waitForTimeout(1200) }
    const r = await p.evaluate(() => {
      const st = document.querySelector('#stage').getBoundingClientRect(), o = document.querySelector('#mission').getBoundingClientRect(), i = document.querySelector('#info').getBoundingClientRect()
      return { stage: [st.left, st.top, st.width, st.height].map(Math.round), info: [i.left, i.right, i.bottom].map(Math.round), mission: [o.left, o.right, o.bottom].map(Math.round), menuScroll: document.querySelector('#menu').scrollHeight }
    })
    console.log(sz, JSON.stringify(r), errs.length ? 'ERR ' + errs.join(' | ') : '')
    await p.screenshot({ path: path.join(__dirname, 'lay-' + sz + (process.env.AC ? '-' + process.env.AC : '') + '.jpg'), quality: 75 })
    await p.close()
  }
  await b.close()
})()
