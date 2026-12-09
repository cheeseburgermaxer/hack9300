const KEY = 'dobrich.accessibility.suggestions.v1'
export const ACCESS_OPTIONS = ['yes', 'limited', 'no'] as const
export type AccessOption = (typeof ACCESS_OPTIONS)[number]

interface AccessibilitySuggestion {
  placeId: string
  access: AccessOption
  note: string
  submittedAt: string
}

export function isAccessOption(value: unknown): value is AccessOption {
  return value === 'yes' || value === 'limited' || value === 'no'
}

export function readAccessibilitySuggestions(): AccessibilitySuggestion[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(value) ? value.filter(isSuggestion) : []
  } catch {
    return []
  }
}

function isSuggestion(value: unknown): value is AccessibilitySuggestion {
  if (!value || typeof value !== 'object') return false
  const item = value as Partial<AccessibilitySuggestion>
  return typeof item.placeId === 'string' && item.placeId.length > 0 && isAccessOption(item.access) &&
    typeof item.note === 'string' && item.note.length <= 280 &&
    typeof item.submittedAt === 'string' && Number.isFinite(Date.parse(item.submittedAt))
}

export function saveAccessibilitySuggestion(input: Omit<AccessibilitySuggestion, 'submittedAt'>) {
  const suggestion = { ...input, note: input.note.trim(), submittedAt: new Date().toISOString() }
  if (!isSuggestion(suggestion)) throw new TypeError('Invalid accessibility suggestion')
  const next = [suggestion, ...readAccessibilitySuggestions().filter((item) => item.placeId !== input.placeId)]
  localStorage.setItem(KEY, JSON.stringify(next))
  return next
}
