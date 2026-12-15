const {chromium}=require('playwright'),fs=require('fs'),path=require('path'),{pathToFileURL}=require('url')
;(async()=>{const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']})
try{const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error')errs.push(m.text())})
await p.goto(pathToFileURL(path.join(__dirname,'preview.html')).href)
const views=(process.argv[2]||'top,side,front,iso').split(','),ids=process.argv[3]?process.argv[3].split(','):null
for(const v of views){const d=await p.evaluate(([v,ids])=>sheet(v,ids||AIRCRAFT.map(a=>a.id)),[v,ids]);fs.writeFileSync(path.join(__dirname,'out-'+v+'.jpg'),Buffer.from(d.split(',')[1],'base64'))}
if(errs.length)console.log('ERRORS',errs.join('\n'));else console.log('ok')}finally{await b.close()}})()
