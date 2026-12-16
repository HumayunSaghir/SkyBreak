// Meshopt-compresses the embedded aircraft models in place (EXT_meshopt_compression).
// The runtime decodes them with js/meshopt_decoder.js. Usage: node dev/compress-models.mjs [ids]
import fs from 'fs'; import path from 'path'; import vm from 'vm'; import { fileURLToPath } from 'url'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { meshopt, dedup, prune } from '@gltf-transform/functions'
import { MeshoptEncoder, MeshoptDecoder } from 'meshoptimizer'
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'build', 'models')
await MeshoptEncoder.ready; await MeshoptDecoder.ready
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })
const ids = process.argv.slice(2).length ? process.argv.slice(2) : fs.readdirSync(dir).filter(f => /^[a-z0-9]+\.js$/.test(f) && f !== 'manifest.js').map(f => f.slice(0, -3))
let before = 0, after = 0
for (const id of ids) {
  const file = path.join(dir, id + '.js'), src = fs.readFileSync(file, 'utf8'), ctx = { window: {} }
  vm.runInNewContext(src, ctx)
  const glb = Buffer.from(ctx.window.MODEL_DATA[id], 'base64')
  const doc = await io.readBinary(new Uint8Array(glb))
  if (doc.getRoot().listExtensionsUsed().some(e => e.extensionName === 'EXT_meshopt_compression')) { console.log(id, 'already compressed'); continue }
  await doc.transform(dedup(), prune({ keepAttributes: true, keepLeaves: true }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }))
  const out = Buffer.from(await io.writeBinary(doc))
  fs.writeFileSync(file, `(window.MODEL_DATA = window.MODEL_DATA || {})[${JSON.stringify(id)}] = '${out.toString('base64')}'\n`)
  before += glb.length; after += out.length
  console.log(id.padEnd(8), (glb.length / 1e6).toFixed(2), '->', (out.length / 1e6).toFixed(2), 'MB')
}
console.log('total', (before / 1e6).toFixed(1), '->', (after / 1e6).toFixed(1), 'MB')
