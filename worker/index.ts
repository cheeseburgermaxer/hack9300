// The ChatGPT Sites Worker: static app and /presentation/ from ASSETS, the live-bus proxy,
// and the multiplayer and staff APIs (D1 binding DB, secrets ADMIN_KEY and GEMINI_API_KEY).

import { handleAdmin } from './admin'
import { handlePlayer } from './api'
import type { Env } from './store'
import { handleTransit, TRANSIT_PREFIX } from './transit'

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith(`${TRANSIT_PREFIX}/`)) return handleTransit(request, pathname)
    if (pathname.startsWith('/api/mp/')) return handlePlayer(request, env, pathname.slice('/api/mp'.length))
    if (pathname.startsWith('/api/admin/')) return handleAdmin(request, env, pathname.slice('/api/admin'.length))
    if (pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
    if (!env.ASSETS) return new Response('Not found', { status: 404 })
    return env.ASSETS.fetch(request)
  },
}
