// Serves build/ on the local network for testing on a phone or tablet: node dev/serve.cjs [port]
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os')
const root = path.join(__dirname, '..', 'build'), port = +(process.argv[2] || 8080)
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.txt': 'text/plain', '.json': 'application/json', '.webmanifest': 'application/manifest+json' }
http.createServer((q, r) => {
  let u = decodeURIComponent(q.url.split('?')[0]); if (u.endsWith('/')) u += 'index.html'
  const f = path.join(root, u)
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.statusCode = 404; return r.end('not found') }
  r.setHeader('content-type', types[path.extname(f)] || 'application/octet-stream'); r.setHeader('cache-control', 'no-cache')
  fs.createReadStream(f).pipe(r)
}).listen(port, '0.0.0.0', () => {
  const ips = Object.values(os.networkInterfaces()).flat().filter(i => i && i.family === 'IPv4' && !i.internal).map(i => i.address)
  console.log('Serving build/ on port ' + port); for (const ip of ips) console.log('  http://' + ip + ':' + port)
})
