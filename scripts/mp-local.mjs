// Runs the Sites Worker locally on Node: multiplayer and admin APIs on a local SQLite file,
// the transit proxy, and the built app from dist/client. `npm run dev` proxies /api here.
//
//   npm run mp:local            (ADMIN_KEY and GEMINI_API_KEY are read from the environment)
import { createServer } from 'node:http'
import { mkdir, readFile } from 'node:fs/promises'
import { extname } from 'node:path'
import { build } from 'rolldown'
import { localD1 } from './d1-local.mjs'

const root = new URL('../', import.meta.url)
const tmp = new URL('node_modules/.tmp/', root)
await mkdir(tmp, { recursive: true })
const path = (url) => url.pathname.replace(/^\/([A-Za-z]:)/, '$1')

export async function bundleWorker() {
  const out = new URL(`worker-local-${process.pid}.mjs`, tmp)
  await build({ input: path(new URL('worker/index.ts', root)), platform: 'neutral', logLevel: 'warn', output: { file: path(out), format: 'esm' } })
  return (await import(out.href)).default
}

// Only for this local server; the deployed Worker reads ADMIN_KEY from the Site's secrets.
const LOCAL_ADMIN_KEY = 'local-admin-key-9300'

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.wasm': 'application/wasm', '.pbf': 'application/x-protobuf', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' }

const assets = {
  async fetch(request) {
    let { pathname } = new URL(request.url)
    if (pathname.endsWith('/')) pathname += 'index.html'
    try {
      const file = new URL(`dist/client${decodeURIComponent(pathname)}`, root)
      return new Response(await readFile(file), { headers: { 'Content-Type': TYPES[extname(pathname)] ?? 'application/octet-stream' } })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  },
}

export async function startLocal({ port = 8787, db = localD1(process.env.MP_DB ?? path(new URL('mp-local.sqlite', tmp))), env = {} } = {}) {
  const worker = await bundleWorker()
  const fullEnv = { DB: db, ASSETS: assets, ADMIN_KEY: process.env.ADMIN_KEY ?? LOCAL_ADMIN_KEY, GEMINI_API_KEY: process.env.GEMINI_API_KEY, GEMINI_MODEL: process.env.GEMINI_MODEL, ...env }
  const server = createServer(async (req, res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    const headers = new Headers()
    for (const [k, v] of Object.entries(req.headers)) if (typeof v === 'string') headers.set(k, v)
    headers.set('CF-Connecting-IP', req.headers['x-test-ip'] ?? req.socket.remoteAddress ?? 'local')
    const aborted = new AbortController()
    res.on('close', () => aborted.abort())
    const request = new Request(`http://localhost:${port}${req.url}`, {
      signal: aborted.signal,
      method: req.method,
      headers,
      body: req.method === 'GET' || req.method === 'HEAD' ? undefined : Buffer.concat(chunks),
    })
    try {
      const response = await worker.fetch(request, fullEnv)
      res.writeHead(response.status, Object.fromEntries(response.headers))
      if (!response.body) return res.end()
      // Stream the body as it comes, so server-sent events reach the browser at once.
      const reader = response.body.getReader()
      req.on('close', () => reader.cancel().catch(() => {}))
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        res.write(Buffer.from(value))
      }
      res.end()
    } catch (error) {
      console.error(error)
      res.writeHead(500).end('error')
    }
  })
  await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
  return { server, db, port: server.address().port }
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('mp-local.mjs')) {
  const { port } = await startLocal({ port: Number(process.env.PORT ?? 8787) })
  console.log(`Multiplayer API on http://127.0.0.1:${port} (admin key: ${process.env.ADMIN_KEY ? 'from ADMIN_KEY' : LOCAL_ADMIN_KEY})`)
}
