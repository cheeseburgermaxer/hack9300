export interface TermRecap {
  lang: 'bg' | 'en'
  term: number
  /** Approval at the start and at the end of every week */
  history: number[]
  fixed: number
  goals: number
  /** The headline result: "Dobrich re-elected you", "Kosta Corner wins"… */
  result: string
  impeached: boolean
  legacy: string
}

/** A plain-text summary of a finished term, for pasting into a chat or a post. */
export function termRecap({ lang, term, history, fixed, goals, result, impeached, legacy }: TermRecap) {
  const text = electionText[lang]
  const weeks = history.map((value) => Math.round(value)).join(' → ')
  return [
    text.recapTitle(term),
    `${text.recapResult}: ${impeached ? text.recapRemoved : result}`,
    ...(history.length ? [`${text.recapApproval}: ${weeks} %`] : []),
    text.recapRepairs(fixed, goals),
    `${text.remember}: ${legacy}`,
  ].join('\n')
}

export const electionText = {
  bg: {
    channel: 'Добрич 24',
    live: 'На живо',
    term: (term: number) => `Мандат ${term}`,
    headline: 'Изборна нощ',
    byElection: 'Частични избори за кмет',
    removed: 'Общинският съвет те отстрани. Добрич избира кмет без твое участие.',
    precincts: 'Обработени секции',
    results: 'Изборни резултати',
    you: 'Ти',
    incumbent: 'Досегашен кмет',
    outOfRace: 'Извън бюлетината',
    others: 'Други кандидати',
    victory: 'Добрич те преизбра',
    defeat: (name: string) => `Победа за ${name}`,
    remember: 'Градът ще те запомни като',
    winLegacy: 'Добрич ти повери още един мандат.',
    lossLegacy: 'Добрич избра нов кмет. Твоят мандат остава част от историята на града.',
    removalLegacy: 'След предсрочния край на мандата ти Добрич избра нов кмет.',
    approval: 'Одобрение по седмици',
    approvalChart: (first: string, last: string) => `Одобрение по седмици: от ${first} до ${last}.`,
    skip: 'Пропусни броенето',
    continue: 'Продължи',
    copyRecap: 'Копирай обобщението',
    recapCopied: 'Обобщението е копирано',
    recapFailed: 'Копирането не успя',
    recapTitle: (term: number) => `Твоят Добрич · Мандат ${term}`,
    recapResult: 'Резултат',
    recapRemoved: 'отстранен от общинския съвет',
    recapApproval: 'Одобрение по седмици',
    recapRepairs: (fixed: number, goals: number) => `Завършени ремонти: ${fixed} · Изпълнени цели на съвета: ${goals}`,
    rivals: [
      { name: 'Коста Корнера', role: 'Пенсиониран футболен треньор', slogan: 'Нов стадион и трибуна на сянка за гостите.' },
      { name: 'Мая Козуначева', role: 'Пекарка със собствен канал в TikTok', slogan: 'Топла баница на пазара и след осем сутринта.' },
      { name: 'Иво Светофаров', role: 'Автоинструктор', slogan: 'Зелена вълна по булеварда, дори без да бързаш.' },
      { name: 'Биляна Листова', role: 'Градинарка', slogan: 'Дърво до всяка пейка. И пейка до всяко голямо дърво.' },
      { name: 'Неда Читалнята', role: 'Библиотекарка', slogan: 'Библиотеката ще работи и в неделя. Ще има и кафе.' },
      { name: 'Владо Вело', role: 'Майстор на велосипеди', slogan: 'Велоалея до парка и помпа накрая.' },
      { name: 'Рая Разписанието', role: 'Шофьорка на градски автобус', slogan: 'Последният автобус ще изчаква края на представлението.' },
      { name: 'Тони Семенаров', role: 'Продавач на семена', slogan: 'Слънчогледи на всеки вход на града, та и гостите да знаят къде са.' },
    ],
  },
  en: {
    channel: 'Добрич 24',
    live: 'Live',
    term: (term: number) => `Term ${term}`,
    headline: 'Election night',
    byElection: 'Mayoral by-election',
    removed: 'The city council removed you. Dobrich is choosing a mayor without you on the ballot.',
    precincts: 'Precincts reporting',
    results: 'Election results',
    you: 'You',
    incumbent: 'Incumbent mayor',
    outOfRace: 'Off the ballot',
    others: 'Other candidates',
    victory: 'Dobrich re-elected you',
    defeat: (name: string) => `${name} wins`,
    remember: 'The city will remember you as',
    winLegacy: 'Dobrich has entrusted you with another term.',
    lossLegacy: 'Dobrich chose a new mayor. Your term is part of the city’s history.',
    removalLegacy: 'With your term cut short, Dobrich has chosen a new mayor.',
    approval: 'Weekly approval',
    approvalChart: (first: string, last: string) => `Weekly approval: from ${first} to ${last}.`,
    skip: 'Skip count',
    continue: 'Continue',
    copyRecap: 'Copy recap',
    recapCopied: 'Recap copied',
    recapFailed: 'Could not copy',
    recapTitle: (term: number) => `Your Dobrich · Term ${term}`,
    recapResult: 'Result',
    recapRemoved: 'removed by the city council',
    recapApproval: 'Weekly approval',
    recapRepairs: (fixed: number, goals: number) => `Repairs finished: ${fixed} · Council goals met: ${goals}`,
    rivals: [
      { name: 'Kosta Corner', role: 'Retired football coach', slogan: 'A new stadium, with shade for the away fans too.' },
      { name: 'Maya Kozunacheva', role: 'TikTok baker', slogan: 'Hot banitsa at the market, even after eight.' },
      { name: 'Ivo Svetofarov', role: 'Driving instructor', slogan: 'Green lights all the way down the boulevard, even at an easy pace.' },
      { name: 'Bilyana Listova', role: 'Gardener', slogan: 'A tree by every bench. And a bench by every big tree.' },
      { name: 'Neda Chitalnyata', role: 'Librarian', slogan: 'The library will open on Sundays. There’ll be coffee, too.' },
      { name: 'Vlado Velo', role: 'Bicycle mechanic', slogan: 'A bike lane to the park, with a pump at the end.' },
      { name: 'Raya Razpisanieto', role: 'City bus driver', slogan: 'The last bus will wait for the curtain call.' },
      { name: 'Toni Semenarov', role: 'Seed seller', slogan: 'Sunflowers at every road into town, so visitors know they’ve arrived.' },
    ],
  },
}
