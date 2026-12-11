export const MUSIC_CREDIT = { en: 'Viktor Dimitrov', bg: 'Виктор Димитров' }

export const TRACKS = [
  { id: 'main-menu', group: 'city', en: 'Main Menu', bg: 'Главно меню' },
  { id: 'mayor-mode', group: 'city', en: 'Mayor Mode', bg: 'Режим „Кмет“' },
  { id: 'dusk-night', group: 'city', en: 'Dusk & Night', bg: 'Здрач и нощ' },
  { id: 'city-festival', group: 'city', en: 'City Festival', bg: 'Градски фестивал' },
  { id: 'shared-city', group: 'city', en: 'Shared City', bg: 'Общ град' },
  { id: 'vote-count', group: 'election', en: 'Vote Count', bg: 'Преброяване на гласовете' },
  { id: 'election-victory', group: 'election', en: 'Election Victory', bg: 'Изборна победа' },
  { id: 'election-defeat', group: 'election', en: 'Election Defeat', bg: 'Изборна загуба' },
  { id: 'removed-from-office', group: 'election', en: 'Removed from Office', bg: 'Отстраняване от длъжност' },
  { id: 'mayor-mode-rock', group: 'alternates', en: 'Mayor Mode Rock', bg: 'Режим „Кмет“ — рок' },
  { id: 'city-under-pressure', group: 'alternates', en: 'City Under Pressure', bg: 'Градът под напрежение' },
  { id: 'city-under-pressure-rock', group: 'alternates', en: 'City Under Pressure Rock', bg: 'Градът под напрежение — рок' },
  { id: 'reelected-rock', group: 'alternates', en: 'Reelected Rock', bg: 'Преизбран — рок' },
  { id: 'training-montage', group: 'training', en: 'Training Montage', bg: 'Тренировъчен монтаж' },
  { id: 'dark-tragic-training-cover', group: 'training', en: 'Dark Tragic Training Cover', bg: 'Тъмна и трагична тренировка' },
  { id: 'dojo-montage', group: 'training', en: 'Dojo Montage', bg: 'Тренировка в доджото' },
] as const

export type TrackId = (typeof TRACKS)[number]['id']
export type TrackGroup = (typeof TRACKS)[number]['group']

/** Soundtrack style the jury can switch: Rock plays the rock version of a scene where one exists. */
export type MusicStyle = 'normal' | 'rock'
export const ROCK_VERSIONS: Partial<Record<TrackId, TrackId>> = {
  'mayor-mode': 'mayor-mode-rock',
  'city-under-pressure': 'city-under-pressure-rock',
  'election-victory': 'reelected-rock',
}
