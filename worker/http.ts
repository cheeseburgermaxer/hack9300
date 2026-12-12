// Small helpers for JSON responses and request bodies.

import { GameError } from './game'
import type { MpErrorCode } from '../src/multiplayer/protocol'

const STATUS: Partial<Record<MpErrorCode, number>> = {
  badRequest: 400,
  nickInvalid: 400,
  unauthorized: 401,
  forbidden: 403,
  banned: 403,
  muted: 403,
  notMayor: 403,
  notFound: 404,
  nickTaken: 409,
  busy: 503,
  rateLimited: 429,
  notConfigured: 503,
}

export function json(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      ...headers,
    },
  })
}

export const error = (code: MpErrorCode, status = STATUS[code] ?? 409) => json({ error: code }, status)

export async function body<T>(request: Request, max = 16_384): Promise<T> {
  const text = await request.text()
  if (text.length > max) throw new GameError('badRequest')
  try {
    const value = JSON.parse(text || '{}') as unknown
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new GameError('badRequest')
    return value as T
  } catch {
    throw new GameError('badRequest')
  }
}

export function bearer(request: Request) {
  const header = request.headers.get('Authorization') ?? ''
  const match = /^Bearer ([A-Za-z0-9_-]{20,200})$/.exec(header)
  return match ? match[1] : null
}

/** Turns thrown game errors into JSON answers. */
export async function guarded(run: () => Promise<Response>) {
  try {
    return await run()
  } catch (e) {
    if (e instanceof GameError) return error(e.code)
    console.error('multiplayer error', e instanceof Error ? e.stack ?? e.message : e)
    return json({ error: 'server' }, 500)
  }
}
