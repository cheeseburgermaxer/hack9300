// Text that players type: nicknames, report comments, survey comments and the mayor's reasons.

const EMAIL = /[\p{L}\p{N}._%+-]+@[\p{L}\p{N}.-]+\.[\p{L}]{2,}/giu
const URL_LIKE = /\b(?:https?:\/\/|www\.)\S+|\b[\p{L}\p{N}-]+\.(?:com|net|org|bg|eu|info|io|me|app|site)\b\S*/giu
// Phone numbers and other long digit runs (IDs, card numbers): 6+ digits, spaces and dashes allowed between them.
const DIGITS = /\+?\d(?:[\s.\-/()]*\d){5,}/g
const HANDLE = /(^|\s)@[\p{L}\p{N}_.]{2,}/gu

export const NOTE_MAX = 280
export const REASON_MAX = 200

/**
 * Removes contact details and other identifying patterns from free text, then trims it.
 * Moderators still review comments before they are shared beyond their author.
 */
export function scrub(text: unknown, max = NOTE_MAX): string {
  if (typeof text !== 'string') return ''
  return text
    .normalize('NFC')
    // oxlint-disable-next-line no-control-regex -- control characters are exactly what is removed
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(EMAIL, '[…]')
    .replace(URL_LIKE, '[…]')
    .replace(DIGITS, '[…]')
    .replace(HANDLE, '$1[…]')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max)
}

/** 2–20 letters, digits, spaces, dots, dashes or underscores. */
export function cleanNick(raw: unknown): string | null {
  if (typeof raw !== 'string') return null
  const nick = raw.normalize('NFC').replace(/\s+/g, ' ').trim()
  if (!/^[\p{L}\p{N} _.-]{2,20}$/u.test(nick)) return null
  if (/^(admin|mayor|кмет|moderator|модератор|system)$/iu.test(nick)) return null
  return nick
}

export const nickKey = (nick: string) => nick.toLocaleLowerCase('bg').replace(/\s+/g, ' ')
