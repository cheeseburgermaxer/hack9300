// Live buses: Bulgaria's National Access Point sends no CORS header, so the browser asks it through
// this Worker (src/transit/liveVehicles.ts). Only known realtime feed paths are forwarded.

export const TRANSIT_PREFIX = '/bgnap-api'
const feedPath = /^\/subsets\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}\/realtime-download$/i

export async function handleTransit(request: Request, pathname: string): Promise<Response> {
  const path = pathname.slice(TRANSIT_PREFIX.length)
  if (!feedPath.test(path)) return new Response('Not found', { status: 404 })
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET, HEAD' } })
  }

  try {
    const feed = await fetch(`https://sipbg.gov.bg/bgnap/portal/api/catalog${path}`, {
      method: request.method,
      headers: { 'User-Agent': 'dobrich-pulse (public transport map)' },
      redirect: 'manual',
      signal: AbortSignal.timeout(7000),
    })
    if (feed.status >= 300 && feed.status < 400) {
      return new Response('Unexpected transit feed redirect', { status: 502 })
    }
    const headers = new Headers({ 'Cache-Control': 'no-store' })
    const contentType = feed.headers.get('Content-Type')
    if (contentType) headers.set('Content-Type', contentType)
    return new Response(feed.body, { status: feed.status, headers })
  } catch {
    return new Response('Transit feed unavailable', { status: 502 })
  }
}
