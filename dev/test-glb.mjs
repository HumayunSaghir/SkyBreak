// Builds a crude test aircraft glb (length along -X/+X, fin at -X, Y up) to exercise the model pipeline.
import fs from 'fs'; import { Document, NodeIO } from '@gltf-transform/core'
const doc = new Document(), buf = doc.createBuffer()
const box = (cx, cy, cz, sx, sy, sz) => { const p = [], ix = []; const c = [[-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],[-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]]; for (const [x,y,z] of c) p.push(cx + x*sx/2, cy + y*sy/2, cz + z*sz/2); for (const f of [[0,1,2,0,2,3],[4,6,5,4,7,6],[0,4,5,0,5,1],[3,2,6,3,6,7],[0,3,7,0,7,4],[1,5,6,1,6,2]]) ix.push(...f); return [p, ix] }
const parts = [box(0, 0, 0, 15, 1.2, 1.2), box(-6, 1.6, 0, 2.5, 2.6, .15), box(.5, 0, 0, 4, .12, 9), box(4, .7, 0, 2.5, .5, .6)]
const names = ['Fuselage', 'Fin', 'Wing', 'Canopy_glass']
const scene = doc.createScene()
parts.forEach(([p, ix], i) => {
  const mat = doc.createMaterial(names[i]).setBaseColorFactor(i === 3 ? [.2, .3, .4, 1] : [.6, .62, .66, 1]).setMetallicFactor(.3).setRoughnessFactor(.5)
  const prim = doc.createPrimitive().setMaterial(mat)
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(p)).setBuffer(buf))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(ix)).setBuffer(buf))
  scene.addChild(doc.createNode(names[i]).setMesh(doc.createMesh(names[i]).addPrimitive(prim)))
})
fs.mkdirSync('models-raw', { recursive: true })
await new NodeIO().write('models-raw/f16c.glb', doc); console.log('ok')
