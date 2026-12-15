// Finds downloadable, commercially usable (CC-BY / CC0) Sketchfab models for every jet.
// Usage: node dev/sketchfab.cjs  -> writes models/CANDIDATES.md
const fs = require('fs'), path = require('path')
const Q = {
  f22: 'F-22 Raptor', f35: 'F-35 Lightning', f16c: 'F-16 Fighting Falcon', f15e: 'F-15E Strike Eagle', fa18e: 'F/A-18E Super Hornet',
  f14: 'F-14 Tomcat', j10c: 'J-10', j20: 'J-20', j35: 'J-35 FC-31', jf17: 'JF-17 Thunder', rafale: 'Dassault Rafale',
  typhoon: 'Eurofighter Typhoon', gripen: 'Gripen', su57: 'Su-57', su35: 'Su-35', su30mki: 'Su-30MKI', mig29: 'MiG-29',
  m2000: 'Mirage 2000', f4e: 'F-4 Phantom', mig21: 'MiG-21'
}
const sleep = ms => new Promise(r => setTimeout(r, ms))
;(async () => {
  const ids = fs.readFileSync(path.join(__dirname, '../build/js/aircraft.js'), 'utf8').match(/id: '([a-z0-9]+)'/g).map(s => s.slice(5, -1))
  let md = '# Candidate 3D models (Sketchfab, downloadable, CC-BY or CC0)\n\nCC-BY needs credit in the game (shown on the Credits screen). Download the **glTF (.glb)** format and save it as `build/models/<id>.glb`, then run `node dev/import-models.cjs`.\n'
  for (const id of ids) {
    const all = []
    for (const lic of ['by', 'cc0']) {
      const url = `https://api.sketchfab.com/v3/search?type=models&downloadable=true&license=${lic}&count=24&q=${encodeURIComponent(Q[id] || id)}`
      try { const j = await (await fetch(url)).json(); all.push(...(j.results || []).map(r => ({ ...r, lic }))) } catch (e) { }
      await sleep(400)
    }
    const good = all.filter(r => r.faceCount > 3000 && r.faceCount < 400000)
      .sort((a, b) => (b.likeCount * 3 + b.viewCount / 200) - (a.likeCount * 3 + a.viewCount / 200)).slice(0, 5)
    md += `\n## ${id} — ${Q[id] || id}\n`
    if (!good.length) md += '_No suitable free model found; procedural model stays._\n'
    for (const r of good) md += `- [${r.name}](${r.viewerUrl}) — ${r.user.displayName || r.user.username}, ${r.lic === 'cc0' ? 'CC0' : 'CC-BY 4.0'}, ${(r.faceCount / 1000).toFixed(0)}k faces, ${r.likeCount} likes\n`
    console.log(id, good.length)
  }
  fs.mkdirSync(path.join(__dirname, '../build/models'), { recursive: true })
  fs.writeFileSync(path.join(__dirname, '../build/models/CANDIDATES.md'), md)
})()
