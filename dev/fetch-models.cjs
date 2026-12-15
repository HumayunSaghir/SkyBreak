// Downloads the curated models (build/models/sources.json) as .glb using YOUR Sketchfab API token.
// Get the token at https://sketchfab.com/settings/password (API Token). It is only sent to sketchfab.com.
// Usage (PowerShell):  $env:SKETCHFAB_TOKEN="..."; node dev/fetch-models.cjs [ids]
const fs = require('fs'), path = require('path')
const token = process.env.SKETCHFAB_TOKEN
if (!token) { console.log('Set SKETCHFAB_TOKEN first (see header of this file).'); process.exit(1) }
const src = JSON.parse(fs.readFileSync(path.join(__dirname, '../build/models/sources.json'), 'utf8'))
const only = process.argv[2] ? process.argv[2].split(',') : null
const rawDir = path.join(__dirname, '../models-raw'); fs.mkdirSync(rawDir, { recursive: true })
;(async () => {
  for (const [id, s] of Object.entries(src)) {
    if (only && !only.includes(id)) continue
    const file = path.join(rawDir, id + '.glb')
    if (fs.existsSync(file)) { console.log(id, 'already downloaded'); continue }
    const r = await fetch(`https://api.sketchfab.com/v3/models/${s.uid}/download`, { headers: { Authorization: 'Token ' + token } })
    if (!r.ok) { console.log(id, 'download refused', r.status); continue }
    const j = await r.json()
    if (!j.glb) { console.log(id, 'no glb archive offered'); continue }
    const buf = Buffer.from(await (await fetch(j.glb.url)).arrayBuffer())
    fs.writeFileSync(file, buf); console.log(id, (buf.length / 1048576).toFixed(1) + ' MB')
  }
})()
