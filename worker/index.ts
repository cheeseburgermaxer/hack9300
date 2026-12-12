// The ChatGPT Sites Worker: static app and /presentation/ from ASSETS, the live-bus proxy,
// the multiplayer and staff APIs and Dobri's Gemini answers (D1 binding DB, secrets ADMIN_KEY and GEMINI_API_KEY).

import { handleAdmin } from './admin'
import { handleAssistant } from './assistant'
import { handleOpen } from './report'
import { handleReal } from './real'
import { handlePlayer } from './api'
import type { Env } from './store'
import { handleTransit, TRANSIT_PREFIX } from './transit'

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url)
    if (pathname.startsWith(`${TRANSIT_PREFIX}/`)) return handleTransit(request, pathname)
    if (pathname.startsWith('/api/mp/')) return handlePlayer(request, env, pathname.slice('/api/mp'.length))
    if (pathname.startsWith('/api/admin/')) return handleAdmin(request, env, pathname.slice('/api/admin'.length))
    if (pathname.startsWith('/api/real/')) return handleReal(request, env, pathname.slice('/api/real'.length))
    if (pathname.startsWith('/api/open/')) return handleOpen(request, env, pathname.slice('/api/open'.length))
    if (pathname.startsWith('/api/assistant/')) return handleAssistant(request, env, pathname.slice('/api/assistant'.length))
    if (pathname.startsWith('/api/')) return new Response('Not found', { status: 404 })
    if (!env.ASSETS) return new Response('Not found', { status: 404 })
    return env.ASSETS.fetch(request)
  },
}
