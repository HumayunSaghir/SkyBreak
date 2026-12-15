// Verifies curated Sketchfab picks (licence, downloadable, sizes) and writes build/models/sources.json.
const fs = require('fs'), path = require('path')
const PICKS = {
  f22: '7e7b3c372e374dda98e70208d09cfdcf', f35: 'db911de503c74285a8d506951df786d6', f16c: 'd54c72e055a647ad9173e01548e50db3',
  f15e: '4b8a5abf87a34373af4b0c8adaf18b11', fa18e: 'f71e9fea01e24fea9b1b380161d21d38', f14: '9d2d0c87539046aa8c2198fcc47cdcf8',
  j10c: 'aa7c517fbded47439a526cafb78b4618', j20: 'b9e81062c94545ffb0232d3ac6b7adc5', j35: '23dbff530e21491299ac67bbab42b553',
  jf17: 'da222e5aad9e4f249f2042063f3acfb8', rafale: 'fabb8472bc2e413282c80406b13ff1a7', typhoon: '84c33660f1824d14babc9267967af865',
  gripen: 'a2b70c2f92af45d18d95f02b60621dbf', su57: '09d546b4355c4fa6882ca46e05069bee', su35: 'c98cf9b3b3e04017a04732798a31888a',
  su30mki: '92ca062c90fd45ffb6ce8144dc46004a', mig29: '824b341826474fa483dcbc0fa3b15fb0', m2000: '808fc97e2cc640ea90b8401348e82c5e',
  f4e: '1ea38a66a59048529d27b24a570c5e07', mig21: '18927e007c3b47ed9e676f88b4adb578'
}
;(async () => {
  const out = {}
  for (const [id, uid] of Object.entries(PICKS)) {
    try {
      const j = await (await fetch('https://api.sketchfab.com/v3/models/' + uid)).json()
      const glb = j.archives && j.archives.glb
      out[id] = { uid, title: j.name, author: j.user.displayName || j.user.username, profile: j.user.profileUrl, url: j.viewerUrl, license: j.license && j.license.label, downloadable: j.isDownloadable, faces: j.faceCount, glbMB: glb ? +(glb.size / 1048576).toFixed(1) : null, textures: glb ? glb.textureCount : null }
      console.log(id.padEnd(8), (out[id].license || '?').padEnd(30), String(out[id].glbMB).padStart(6), 'MB', out[id].faces, out[id].title)
    } catch (e) { console.log(id, 'ERR', e.message) }
    await new Promise(r => setTimeout(r, 300))
  }
  fs.writeFileSync(path.join(__dirname, '../build/models/sources.json'), JSON.stringify(out, null, 1))
})()
