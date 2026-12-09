// Search keys that ignore case, accents and alphabet, so "Dobrich", "dobric" and
// "добрич" all find „Добрич“, and "stariya orekh" finds „Стария орех“.

const CYRILLIC: Record<string, string> = {
  а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
  н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sht',
  ъ: 'a', ь: 'y', ю: 'yu', я: 'ya', ё: 'yo', э: 'e', ы: 'i',
}

// Latin spellings people use for the same Bulgarian sounds, folded to one form.
const LOOSE: [RegExp, string][] = [
  [/q/g, 'ya'], [/sht/g, 'st'], [/kh/g, 'h'], [/zh/g, 'z'], [/t[sz]/g, 'c'], [/ch/g, 'c'], [/sh/g, 's'],
  [/[yij]u/g, 'u'], [/[yij]a/g, 'a'], [/[yj]/g, 'i'], [/w/g, 'v'], [/x/g, 'ks'],
  // Doubled letters ("Dobrichh") count once.
  [/(\p{L})\1+/gu, '$1'],
]

/** Lower case, no accents, Cyrillic written in Latin letters, similar spellings merged. */
export function searchKey(text: string) {
  let key = text.toLocaleLowerCase().normalize('NFD').replace(/\p{M}/gu, '')
  key = key.replace(/[а-яёэы]/g, (c) => CYRILLIC[c] ?? c)
  for (const [pattern, to] of LOOSE) key = key.replace(pattern, to)
  return key.replace(/[^\p{L}\p{N}]+/gu, ' ').trim()
}
