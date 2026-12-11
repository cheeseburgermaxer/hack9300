// Packages the ChatGPT Sites build: the Worker (worker/index.ts with the game rules it reuses)
// bundled into dist/server/index.js, its wrangler.json, and the hosting manifest with the D1 migration.
import { cp, mkdir, writeFile } from 'node:fs/promises'
import { build } from 'rolldown'

const root = new URL('../', import.meta.url)
const server = new URL('dist/server/', root)
await mkdir(server, { recursive: true })

await build({
  input: new URL('worker/index.ts', root).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
  platform: 'neutral',
  logLevel: 'warn',
  output: { file: new URL('index.js', server).pathname.replace(/^\/([A-Za-z]:)/, '$1'), format: 'esm', minify: false },
})

await writeFile(new URL('wrangler.json', server), JSON.stringify({
  main: 'index.js',
  compatibility_date: '2026-12-11',
  assets: { directory: '../client', binding: 'ASSETS' },
}, null, 2) + '\n')

// Sites reads the manifest (D1 binding "DB") and applies packaged migrations before traffic moves.
await mkdir(new URL('dist/.openai/', root), { recursive: true })
await cp(new URL('.openai/hosting.json', root), new URL('dist/.openai/hosting.json', root))
await cp(new URL('drizzle/', root), new URL('dist/.openai/drizzle/', root), { recursive: true })
