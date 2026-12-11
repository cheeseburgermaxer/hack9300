import { DISTRICT_ALIASES, DISTRICT_IDS, districtMoods, districtName, districtOf, type DistrictId, type DistrictMood } from '../game/districts'
import { weatherKind, type Weather } from '../hooks/useWeather'
import type { TKey } from '../i18n'
import { searchKey } from '../searchText'
import type { InfoView, Issue, IssueCategory, Lang, Place, Role } from '../types'
import { CATEGORY_IDEA, COST_LABEL, GUIDES, IDEAS, type Guide, type Idea } from './knowledge'

// Dobri's offline brain: no internet, no key. It reads the question, the live reports in the
// app and the weather, and answers from the ideas and guides in knowledge.ts.
// Answers are short Markdown (## headings, lists, **bold**), drawn by AssistantDialog.

export type AssistantAction =
  | { kind: 'issue'; id: string; label: string }
  | { kind: 'district'; id: DistrictId; label: string }
  | { kind: 'report'; category: IssueCategory; label: string }
  | { kind: 'view'; view: InfoView; label: string }

export interface Reply {
  text: string
  actions: AssistantAction[]
  /** Questions the resident can ask next, shown as buttons */
  followUps: string[]
  /** The idea this answer is about, remembered for "how?" and "write a letter" */
  ideaId?: string
}

export interface CityContext {
  issues: Issue[]
  places: Place[]
  weather: Weather | null
  role: Role
  lang: Lang
  t: (key: TKey) => string
  issueTitle: (issue: Issue) => string
}

/** Numbers about the city right now, shared with the Claude prompt. */
export interface CitySnapshot {
  open: number
  working: number
  fixed: number
  byCategory: { category: IssueCategory; open: number; votes: number }[]
  loudest: Issue[]
  districts: DistrictMood[]
  placesByKind: Record<string, number>
  access: { known: number; yes: number; limited: number; no: number }
}

export function snapshotOf(issues: Issue[], places: Place[]): CitySnapshot {
  const waiting = issues.filter((issue) => issue.status === 'new')
  const counts = new Map<IssueCategory, { open: number; votes: number }>()
  for (const issue of waiting) {
    const row = counts.get(issue.category) ?? { open: 0, votes: 0 }
    row.open += 1
    row.votes += issue.votes
    counts.set(issue.category, row)
  }
  const placesByKind: Record<string, number> = {}
  const access = { known: 0, yes: 0, limited: 0, no: 0 }
  for (const place of places) {
    placesByKind[place.kind] = (placesByKind[place.kind] ?? 0) + 1
    if (place.wheelchair === 'yes' || place.wheelchair === 'limited' || place.wheelchair === 'no') {
      access.known += 1
      access[place.wheelchair] += 1
    }
  }
  return {
    open: waiting.length,
    working: issues.filter((issue) => issue.status === 'in_progress').length,
    fixed: issues.filter((issue) => issue.status === 'fixed').length,
    byCategory: [...counts].map(([category, row]) => ({ category, ...row })).sort((a, b) => b.votes + b.open * 3 - (a.votes + a.open * 3)),
    loudest: [...waiting].sort((a, b) => b.votes - a.votes).slice(0, 3),
    districts: districtMoods(issues),
    placesByKind,
    access,
  }
}

// ---------- Understanding the question ----------

type Keyed<T> = { item: T; keys: string[] }
const keyed = <T extends { keywords: string[] }>(items: T[]): Keyed<T>[] =>
  items.map((item) => ({ item, keys: item.keywords.map(searchKey).filter(Boolean) }))

const IDEA_KEYS = keyed(IDEAS)
const GUIDE_KEYS = keyed(GUIDES)
const words = (list: string[]) => list.map(searchKey)

const OVERVIEW = words(['приоритет', 'най-голем', 'най голям', 'най-важн', 'статист', 'състоян', 'анализ', 'данни', 'положени', 'какво чака', 'какво да се', 'какво трябва', 'какво става', 'overview', 'priorit', 'biggest', 'worst', 'statistic', 'situation', 'analy', 'data', 'status', 'what needs', 'most import'])
const PROBLEM = words(['проблем', 'problem', 'issue'])
const HOW = words(['как', 'how', 'стъпк', 'step', 'план', 'plan', 'започн', 'start'])
const GREETING = words(['здравей', 'здрасти', 'привет', 'добър ден', 'добро утро', 'добър вечер', 'хей', 'hello', 'hi', 'hey', 'good morning', 'good evening'])
const HELP = words(['какво можеш', 'какво умееш', 'помощ', 'кой си', 'what can you', 'who are you', 'help'])
const THANKS = words(['благодар', 'мерси', 'супер', 'страхот', 'thank', 'thanks', 'great', 'cool'])
const RANDOM = words(['изненад', 'случайн', 'нова идея', 'някаква идея', 'дай идея', 'дай ми идея', 'идея', 'surprise', 'random', 'any idea', 'an idea', 'idea'])
const LETTER = words(['писмо', 'заявлени', 'шаблон', 'образец', 'напиши', 'letter', 'template', 'draft', 'write'])
const WEATHER = words(['времет', 'прогноз', 'сняг', 'заледен', 'поледиц', 'студено', 'жега', 'горещ', 'буря', 'weather', 'forecast', 'snow', 'icy', 'cold', 'heat', 'hot', 'storm'])
const MAYOR = words(['кмет', 'мандат', 'одобрени', 'играта', 'игра', 'mayor', 'approval', 'the game', 'game', 'term'])
const MORE = words(['още', 'друга', 'друг', 'следващ', 'more', 'another', 'other', 'next'])

const DISTRICT_KEYS: Keyed<DistrictId>[] = DISTRICT_IDS.map((id) => ({
  item: id,
  // Very short aliases (ЦГЧ) would match the start of too many words.
  keys: DISTRICT_ALIASES[id].map(searchKey).filter((key) => key.length >= 4),
}))

/** How many keys start a word in the question. */
function hits(question: string, keys: string[]) {
  const text = ` ${question} `
  let n = 0
  for (const key of keys) if (key && text.includes(` ${key}`)) n += key.includes(' ') ? 2 : 1
  return n
}

function best<T>(question: string, list: Keyed<T>[]) {
  let top: { item: T; score: number } | null = null
  for (const entry of list) {
    const score = hits(question, entry.keys)
    if (score > 0 && (!top || score > top.score)) top = { item: entry.item, score }
  }
  return top
}

function ranked(question: string, list: Keyed<Idea>[]) {
  return list
    .map((entry) => ({ idea: entry.item, score: hits(question, entry.keys) }))
    .filter((row) => row.score > 0)
    .sort((a, b) => b.score - a.score)
    .map((row) => row.idea)
}

// ---------- Answers ----------

const pick = (lang: Lang, bg: string, en: string) => (lang === 'bg' ? bg : en)
/** "1 сигнал", "3 сигнала"; "1 report", "3 reports". Forms: [bg one, bg many, en one, en many]. */
const NOUNS = {
  report: ['сигнал', 'сигнала', 'report', 'reports'],
  waiting: ['чакащ сигнал', 'чакащи сигнала', 'waiting report', 'waiting reports'],
  vote: ['глас', 'гласа', 'vote', 'votes'],
  problem: ['чакащ проблем', 'чакащи проблема', 'problem waiting', 'problems waiting'],
  repair: ['ремонт', 'ремонта', 'repair', 'repairs'],
} as const
const count = (lang: Lang, n: number, noun: keyof typeof NOUNS) => {
  const [bgOne, bgMany, enOne, enMany] = NOUNS[noun]
  return `${n} ${lang === 'bg' ? (n === 1 ? bgOne : bgMany) : (n === 1 ? enOne : enMany)}`
}
const ideaById = (id: string | undefined) => IDEAS.find((idea) => idea.id === id)
const list = (items: string[], ordered = false) => items.map((item, i) => `${ordered ? `${i + 1}.` : '-'} ${item}`).join('\n')

function ideaPlan(idea: Idea, ctx: CityContext, snap: CitySnapshot): Reply {
  const { lang, t } = ctx
  const related = snap.byCategory.filter((row) => idea.categories.includes(row.category))
  const evidence = related.length
    ? pick(lang, '**Какво казват данните:** ', '**What the data says:** ') + related
      .map((row) => `${t(`cat_${row.category}`)} — ${count(lang, row.open, 'waiting')}, ${count(lang, row.votes, 'vote')}`)
      .join('; ') + '.'
    : ''
  const text = [
    `## ${idea.title[lang]}`,
    idea.pitch[lang],
    `**${pick(lang, 'Защо в Добрич', 'Why in Dobrich')}:** ${idea.why[lang]}`,
    evidence,
    `**${pick(lang, 'Как да стане — стъпка по стъпка', 'How to make it happen, step by step')}:**`,
    list(idea.steps[lang], true),
    `**${pick(lang, 'Какво можеш да направиш ти', 'What you can do')}:** ${idea.resident[lang]}`,
    `**${pick(lang, 'Цена', 'Cost')}:** ${COST_LABEL[idea.cost][lang]} · **${pick(lang, 'Срок', 'Time')}:** ${idea.time[lang]}`,
  ].filter(Boolean).join('\n\n')

  const actions: AssistantAction[] = []
  const loudest = snap.loudest.find((issue) => idea.categories.includes(issue.category)) ??
    ctx.issues.filter((issue) => issue.status === 'new' && idea.categories.includes(issue.category)).sort((a, b) => b.votes - a.votes)[0]
  if (loudest) actions.push({ kind: 'issue', id: loudest.id, label: ctx.issueTitle(loudest) })
  if (idea.view) actions.push({ kind: 'view', view: idea.view, label: t(`view_${idea.view}`) })
  if (ctx.role === 'resident' && idea.categories[0] !== 'other') {
    actions.push({ kind: 'report', category: idea.categories[0], label: `${pick(lang, 'Подай сигнал', 'Report')}: ${t(`cat_${idea.categories[0]}`)}` })
  }
  return {
    text,
    actions,
    ideaId: idea.id,
    followUps: [
      pick(lang, 'Напиши писмо до общината за тази идея', 'Write a letter to the municipality about this idea'),
      pick(lang, 'Откъде да намерим пари?', 'Where can we find the money?'),
      pick(lang, 'Дай ми друга идея', 'Give me another idea'),
    ],
  }
}

function guideAnswer(guide: Guide, ctx: CityContext, lastIdea?: Idea): Reply {
  const { lang } = ctx
  const text = [
    `## ${guide.title[lang]}`,
    guide.intro[lang],
    list(guide.steps[lang], true),
    `*${guide.tip[lang]}*`,
  ].join('\n\n')
  const followUps = guide.id === 'proposal'
    ? [pick(lang, 'Напиши писмо', 'Write a letter'), pick(lang, 'Откъде да намерим пари?', 'Where can we find the money?')]
    : guide.id === 'funding'
      ? [pick(lang, 'Как да внеса идея в общината?', 'How do I take an idea to the municipality?'), pick(lang, 'Как да създам инициативна група?', 'How do I start a civic group?')]
      : [pick(lang, 'Как да внеса идея в общината?', 'How do I take an idea to the municipality?'), pick(lang, 'Какви са най-големите проблеми сега?', 'What are the biggest problems right now?')]
  if (lastIdea && guide.id !== 'report') followUps.push(pick(lang, `Още за „${lastIdea.title.bg}“`, `More on “${lastIdea.title.en}”`))
  const actions: AssistantAction[] = guide.id === 'report' && ctx.role === 'resident'
    ? [{ kind: 'report', category: 'other', label: pick(lang, 'Подай сигнал сега', 'Report a problem now') }]
    : []
  return { text, actions, followUps, ideaId: lastIdea?.id }
}

function overview(ctx: CityContext, snap: CitySnapshot): Reply {
  const { lang, t } = ctx
  if (!ctx.issues.length) {
    return {
      text: pick(lang, 'В приложението още няма сигнали. Започни с идея — например зелени коридори или безопасен път до училище.', 'There are no reports in the app yet. Start with an idea, such as green corridors or safe routes to school.'),
      actions: [],
      followUps: [pick(lang, 'Изненадай ме с идея', 'Surprise me with an idea')],
    }
  }
  const lines = [
    `## ${pick(lang, 'Пулсът на Добрич сега', 'Dobrich’s pulse right now')}`,
    list([
      pick(lang, `**${count(lang, snap.open, 'waiting')}**, **${snap.working}** в работа, **${snap.fixed}** решени.`, `**${snap.open}** reports waiting, **${snap.working}** in progress, **${snap.fixed}** solved.`),
      ...snap.byCategory.slice(0, 3).map((row) => `${t(`cat_${row.category}`)}: ${count(lang, row.open, 'report')}, ${count(lang, row.votes, 'vote')}`),

    ]),
  ]
  const actions: AssistantAction[] = []
  const top = snap.loudest[0]
  if (top) {
    lines.push(pick(lang, `**Най-подкрепеният проблем:** ${ctx.issueTitle(top)} (${count(lang, top.votes, 'vote')}).`, `**Most supported problem:** ${ctx.issueTitle(top)} (${count(lang, top.votes, 'vote')}).`))
    actions.push({ kind: 'issue', id: top.id, label: ctx.issueTitle(top) })
  }
  const worst = snap.districts[0]
  if (worst && worst.open > 0) {
    lines.push(pick(lang,
      `**Най-недоволен квартал:** ${t(districtName(worst.id))} — настроение ${worst.mood} %, ${count(lang, worst.open, 'problem')}.`,
      `**Unhappiest district:** ${t(districtName(worst.id))}: mood ${worst.mood}%, ${count(lang, worst.open, 'problem')}.`))
    actions.push({ kind: 'district', id: worst.id, label: `${pick(lang, 'Покажи', 'Show')} ${t(districtName(worst.id))}` })
  }
  const idea = ideaById(CATEGORY_IDEA[snap.byCategory[0]?.category ?? 'other'])
  if (idea) {
    lines.push(pick(lang, `**Моето предложение:** ${idea.title.bg}. ${idea.pitch.bg}`, `**My suggestion:** ${idea.title.en}. ${idea.pitch.en}`))
  }
  return {
    text: lines.join('\n\n'),
    actions,
    ideaId: idea?.id,
    followUps: [
      ...(idea ? [pick(lang, 'Как да стане това?', 'How do we make it happen?')] : []),
      ...(worst && worst.open > 0 ? [pick(lang, `Какво да направим за ${t(districtName(worst.id))}?`, `What can we do for ${t(districtName(worst.id))}?`)] : []),
      pick(lang, 'Как да подам сигнал, който да бъде решен?', 'How do I file a report that gets solved?'),
    ],
  }
}

function districtAnswer(id: DistrictId, ctx: CityContext, snap: CitySnapshot): Reply {
  const { lang, t } = ctx
  const name = t(districtName(id))
  const mood = snap.districts.find((row) => row.id === id)
  const local = ctx.issues.filter((issue) => issue.status === 'new' && districtOf(issue) === id)
  const counts = new Map<IssueCategory, number>()
  for (const issue of local) counts.set(issue.category, (counts.get(issue.category) ?? 0) + issue.votes + 3)
  const topCategory = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0]
  const idea = ideaById(topCategory ? CATEGORY_IDEA[topCategory] : 'pocket-parks')!
  const lines = [`## ${name}`]
  if (mood && (mood.open || mood.working)) {
    lines.push(list([
      pick(lang, `Настроение: **${mood.mood} %**`, `Mood: **${mood.mood}%**`),
      pick(lang, `${count(lang, mood.open, 'problem')} (${count(lang, mood.votes, 'vote')}), ${count(lang, mood.working, 'repair')} в момента`, `${count(lang, mood.open, 'problem')} (${count(lang, mood.votes, 'vote')}), ${count(lang, mood.working, 'repair')} underway`),
      ...(topCategory ? [pick(lang, `Най-често: ${t(`cat_${topCategory}`)}`, `Most common: ${t(`cat_${topCategory}`)}`)] : []),
    ]))
  } else {
    lines.push(pick(lang, 'В този квартал сега няма чакащи сигнали — добро време за идея, която го прави още по-приятен.', 'No reports are waiting in this district right now: a good time for an idea that makes it even nicer.'))
  }
  lines.push(pick(lang, `**Идея за ${name}:** ${idea.title.bg}. ${idea.pitch.bg}`, `**An idea for ${name}:** ${idea.title.en}. ${idea.pitch.en}`))
  const actions: AssistantAction[] = [{ kind: 'district', id, label: `${pick(lang, 'Покажи на картата', 'Show on the map')}: ${name}` }]
  if (mood?.loudest) actions.push({ kind: 'issue', id: mood.loudest.id, label: ctx.issueTitle(mood.loudest) })
  return {
    text: lines.join('\n\n'),
    actions,
    ideaId: idea.id,
    followUps: [
      pick(lang, 'Как да стане това?', 'How do we make it happen?'),
      pick(lang, 'Как да създам инициативна група?', 'How do I start a civic group?'),
    ],
  }
}

function weatherAnswer(ctx: CityContext): Reply {
  const { lang, weather } = ctx
  if (!weather) {
    return { text: pick(lang, 'В момента нямам данни за времето в Добрич (няма връзка с услугата).', 'I have no weather data for Dobrich right now (the service is unreachable).'), actions: [], followUps: [] }
  }
  const kind = weatherKind(weather.code)
  const temp = Math.round(weather.temperature)
  const head = pick(lang, `## Времето в Добрич: ${temp} °C`, `## Weather in Dobrich: ${temp} °C`)
  let tips: string[]
  let category: IssueCategory | null = null
  if (kind === 'snow' || temp <= 0) {
    category = 'road'
    tips = lang === 'bg'
      ? ['Сигнализирай заледени тротоари и спирки — категория „Пътна настилка“.', 'Провери дали възрастните ти съседи имат нужда от помощ с пазаруване.', 'Почисти снега пред входа си — това е задължение на собствениците и помага на всички.', '**Идея:** „Снежни патрули“ от доброволци за почистване на пътеките до училищата.']
      : ['Report icy pavements and bus stops: category “Road surface”.', 'Check whether your older neighbours need help with shopping.', 'Clear the snow in front of your entrance: it is the owners’ duty and helps everyone.', '**Idea:** volunteer “snow patrols” that clear the paths to schools.']
  } else if (kind === 'rain' || kind === 'storm') {
    category = 'water'
    tips = lang === 'bg'
      ? ['Отбележи наводнените улици и запушените шахти — категория „ВиК и шахти“.', 'При буря стой далеч от дървета и стълбове; паднали клони сигнализирай веднага.', '**Идея:** дъждовни градини, които поемат водата — попитай ме „Как да стане?“.']
      : ['Mark flooded streets and blocked drains: category “Water and drains”.', 'In a storm, keep away from trees and poles; report fallen branches straight away.', '**Idea:** rain gardens that soak up the water. Ask me “How do we make it happen?”.']
  } else if (temp >= 28) {
    category = 'greenery'
    tips = lang === 'bg'
      ? ['Пий вода и търси сянка — парк „Свети Георги“ е най-хладното място в града.', 'Полей младите дървета пред блока — едно ведро вечер ги спасява.', '**Идея:** зелени коридори и чешми за пиене по главните улици.']
      : ['Drink water and look for shade: St George Park is the coolest place in the city.', 'Water the young trees in front of your block: one bucket in the evening saves them.', '**Idea:** green corridors and drinking fountains along the main streets.']
  } else {
    tips = lang === 'bg'
      ? ['Хубав ден за разходка из квартала — забележи какво липсва и го отбележи в приложението.', '**Идея:** организирай почистване или засаждане този уикенд. Попитай ме „Как да организирам почистване?“.']
      : ['A good day for a walk around the district: notice what is missing and mark it in the app.', '**Idea:** organise a clean-up or a planting day this weekend. Ask me “How do I organise a clean-up?”.']
  }
  const actions: AssistantAction[] = category && ctx.role === 'resident'
    ? [{ kind: 'report', category, label: `${pick(lang, 'Подай сигнал', 'Report')}: ${ctx.t(`cat_${category}`)}` }]
    : []
  return {
    text: `${head}\n\n${list(tips)}`,
    actions,
    ideaId: kind === 'rain' || kind === 'storm' ? 'rainwater' : temp >= 28 ? 'green-corridors' : undefined,
    followUps: [pick(lang, 'Как да организирам почистване?', 'How do I organise a clean-up?')],
  }
}

function letterAnswer(idea: Idea | undefined, ctx: CityContext, snap: CitySnapshot): Reply {
  const { lang, t } = ctx
  if (!idea) {
    return {
      text: pick(lang, 'С удоволствие — за коя идея да е писмото? Избери тема или ме попитай за идея първо.', 'Gladly. Which idea should the letter be about? Pick a topic or ask me for an idea first.'),
      actions: [],
      followUps: [pick(lang, 'Изненадай ме с идея', 'Surprise me with an idea'), pick(lang, 'Какви са най-големите проблеми сега?', 'What are the biggest problems right now?')],
    }
  }
  const related = snap.byCategory.filter((row) => idea.categories.includes(row.category))
  const evidence = related.length
    ? related.map((row) => pick(lang, `${count(lang, row.open, 'report')} за „${t(`cat_${row.category}`)}“ с ${count(lang, row.votes, 'vote')}`, `${row.open} “${t(`cat_${row.category}`)}” ${row.open === 1 ? 'report' : 'reports'} with ${count(lang, row.votes, 'vote')}`)).join(', ')
    : ''
  const steps = idea.steps[lang].slice(0, 3).map((step) => `- ${step}`).join('\n')
  const text = lang === 'bg'
    ? [
      '## Шаблон: предложение до Община град Добрич',
      'Копирай текста, попълни скобите и го внеси в деловодството или по имейл.',
      '---',
      '**До:** Кмета на Община град Добрич\n**Копие:** Председателя на Общински съвет – Добрич',
      `**Относно:** Предложение „${idea.title.bg}“`,
      'Уважаеми господин/госпожо Кмет,',
      `Ние, жители на [квартал / улица], предлагаме: ${idea.pitch.bg}`,
      `${idea.why.bg}${evidence ? ` Според платформата „Пулс на Добрич“ в момента има ${evidence}.` : ''}`,
      `Предлагаме следните първи стъпки:\n${steps}`,
      'Готови сме да помогнем с доброволен труд и да съберем подкрепа от живущите. Прилагаме снимки и [брой] подписа.',
      'Моля да ни отговорите писмено и да ни посочите отговорно лице.',
      'С уважение,\n[Име, фамилия, телефон, имейл]\n[Дата]',
    ].join('\n\n')
    : [
      '## Template: a proposal to the Municipality of Dobrich',
      'Copy the text, fill in the brackets and file it at the reception desk or by email. (Official letters are usually written in Bulgarian.)',
      '---',
      '**To:** The Mayor of the Municipality of Dobrich\n**Copy:** The Chair of the Dobrich City Council',
      `**Subject:** Proposal: “${idea.title.en}”`,
      'Dear Mayor,',
      `We, residents of [district / street], propose: ${idea.pitch.en}`,
      `${idea.why.en}${evidence ? ` According to the Dobrich Pulse platform there are currently ${evidence}.` : ''}`,
      `We propose these first steps:\n${steps}`,
      'We are ready to help with volunteer work and to gather support from residents. We attach photos and [number] signatures.',
      'Please reply in writing and name a contact person.',
      'Yours sincerely,\n[Name, phone, email]\n[Date]',
    ].join('\n\n')
  return {
    text,
    actions: [],
    ideaId: idea.id,
    followUps: [pick(lang, 'Как да събера подписи и подкрепа?', 'How do I gather signatures and support?'), pick(lang, 'Откъде да намерим пари?', 'Where can we find the money?')],
  }
}

function mayorAnswer(ctx: CityContext, snap: CitySnapshot): Reply {
  const { lang } = ctx
  const tips = lang === 'bg'
    ? ['Ремонтирай първо сигналите с **най-много гласове за всяко евро** — те вдигат одобрението най-бързо.', 'Гледай кварталите: под 30 % настроение и 3+ проблема значи риск от протест.', 'Изпълнявай целта на съвета всяка седмица — носи пари и политическа сила.', 'От ниво 3 избери политики: „Чист град“ и „LED осветление“ намаляват сигналите.', 'Вера, съветничката ти, подсказва кога нещо има нужда от внимание.']
    : ['Repair the reports with the **most votes per euro** first: they raise approval fastest.', 'Watch the districts: below 30% mood with 3+ problems means a protest risk.', 'Meet the council goal every week: it pays money and political power.', 'From level 3 choose policies: “Clean city” and “LED lighting” reduce reports.', 'Vera, your advisor, tells you when something needs attention.']
  const top = snap.loudest[0]
  return {
    text: `## ${pick(lang, 'Съвети за кмета', 'Tips for the mayor')}\n\n${list(tips)}`,
    actions: top ? [{ kind: 'issue', id: top.id, label: ctx.issueTitle(top) }] : [],
    followUps: [pick(lang, 'Какви са най-големите проблеми сега?', 'What are the biggest problems right now?')],
  }
}

function helpAnswer(ctx: CityContext): Reply {
  const { lang } = ctx
  const text = lang === 'bg'
    ? ['## Здравей, аз съм Добри 👋', 'Помагам с идеи как Добрич да стане по-добро място — и обяснявам как да се случат. Мога да:', list([
      '**предложа идея** за зеленина, транспорт, осветление, отпадъци, деца, достъпност, култура, енергия…',
      '**дам план стъпка по стъпка** — кой, какво, колко струва, колко време;',
      '**разчета данните** от приложението: кои проблеми и квартали чакат най-много;',
      '**обясня как да участваш** — сигнал, предложение до общината, доброволческа акция, финансиране;',
      '**напиша писмо** до общината за избрана идея.',
    ]), 'Питай ме свободно или избери тема отдолу.'].join('\n\n')
    : ['## Hi, I’m Dobri 👋', 'I help with ideas to make Dobrich a better place, and I explain how to make them happen. I can:', list([
      '**suggest an idea** for greenery, transport, lighting, waste, children, accessibility, culture, energy…',
      '**give a step-by-step plan**: who, what, how much it costs, how long it takes;',
      '**read the data** in the app: which problems and districts wait the most;',
      '**explain how to take part**: reports, proposals to the municipality, volunteer actions, funding;',
      '**write a letter** to the municipality about an idea.',
    ]), 'Ask me anything, or pick a topic below.'].join('\n\n')
  return { text, actions: [], followUps: starterQuestions(lang) }
}

export function starterQuestions(lang: Lang) {
  return lang === 'bg'
    ? ['Какви са най-големите проблеми сега?', 'Изненадай ме с идея', 'Как да внеса идея в общината?']
    : ['What are the biggest problems right now?', 'Surprise me with an idea', 'How do I take an idea to the municipality?']
}

/** Topics on the welcome screen: a label and the question it asks. */
export const TOPICS: { id: string; icon: 'trees' | 'bike' | 'lightbulb' | 'recycle' | 'baby' | 'accessibility' | 'landmark' | 'vote'; question: { bg: string; en: string }; label: { bg: string; en: string } }[] = [
  { id: 'green', icon: 'trees', label: { bg: 'Зеленина', en: 'Greenery' }, question: { bg: 'Как да има повече дървета и зеленина?', en: 'How can we get more trees and greenery?' } },
  { id: 'mobility', icon: 'bike', label: { bg: 'Транспорт', en: 'Getting around' }, question: { bg: 'Как да е по-лесно с колело и автобус?', en: 'How can cycling and buses be easier?' } },
  { id: 'light', icon: 'lightbulb', label: { bg: 'Осветление', en: 'Lighting' }, question: { bg: 'Как да оправим тъмните улици?', en: 'How do we fix the dark streets?' } },
  { id: 'waste', icon: 'recycle', label: { bg: 'Чистота', en: 'Clean city' }, question: { bg: 'Как да има по-малко боклук и повече рециклиране?', en: 'How do we get less litter and more recycling?' } },
  { id: 'kids', icon: 'baby', label: { bg: 'Деца и младежи', en: 'Kids and youth' }, question: { bg: 'Идеи за децата и младите хора', en: 'Ideas for children and young people' } },
  { id: 'access', icon: 'accessibility', label: { bg: 'Достъпност', en: 'Accessibility' }, question: { bg: 'Как градът да е достъпен за всички?', en: 'How can the city be accessible for everyone?' } },
  { id: 'culture', icon: 'landmark', label: { bg: 'Култура', en: 'Culture' }, question: { bg: 'Как да привлечем туристи и култура?', en: 'How do we attract visitors and culture?' } },
  { id: 'civic', icon: 'vote', label: { bg: 'Участие', en: 'Take part' }, question: { bg: 'Как да внеса идея в общината?', en: 'How do I take an idea to the municipality?' } },
]

/**
 * Answers one question. `lastIdeaId` is the idea from the previous answer, so "how?" and
 * "write a letter" know what we were talking about; `seen` keeps "another idea" from repeating.
 */
export function answer(question: string, ctx: CityContext, lastIdeaId?: string, seen: string[] = []): Reply {
  const q = searchKey(question)
  const snap = snapshotOf(ctx.issues, ctx.places)
  const lastIdea = ideaById(lastIdeaId)
  const { lang } = ctx
  if (!q) return helpAnswer(ctx)

  const wordCount = q.split(' ').length
  const greet = hits(q, GREETING)
  if (hits(q, HELP)) return helpAnswer(ctx)
  if (hits(q, THANKS) && wordCount <= 4) {
    return { text: pick(lang, 'Моля! Добрич става по-добър с всеки, който се включи. 🌱', 'You’re welcome! Dobrich gets better with everyone who joins in. 🌱'), actions: [], followUps: starterQuestions(lang), ideaId: lastIdeaId }
  }

  if (hits(q, LETTER)) return letterAnswer(ranked(q, IDEA_KEYS)[0] ?? lastIdea, ctx, snap)

  const guide = best(q, GUIDE_KEYS)
  const ideas = ranked(q, IDEA_KEYS)
  const ideaScore = ideas.length ? hits(q, IDEA_KEYS.find((entry) => entry.item === ideas[0])!.keys) : 0

  // A district with a topic ("trees in Druzhba", "a clean-up in Balik") answers the topic.
  const district = best(q, DISTRICT_KEYS)
  if (district) {
    if (guide && guide.score >= ideaScore) return guideAnswer(guide.item, ctx, lastIdea)
    return ideas.length ? ideaPlan(ideas[0], ctx, snap) : districtAnswer(district.item, ctx, snap)
  }
  const overviewScore = hits(q, OVERVIEW) * 2 + (hits(q, PROBLEM) && !guide ? 1 : 0)
  const weatherScore = hits(q, WEATHER)

  if (ctx.role === 'mayor' && hits(q, MAYOR) && !ideas.length) return mayorAnswer(ctx, snap)
  if (overviewScore >= 2 && overviewScore >= ideaScore) return overview(ctx, snap)
  if (weatherScore > ideaScore && !guide) return weatherAnswer(ctx)
  if (guide && guide.score >= ideaScore) return guideAnswer(guide.item, ctx, lastIdea)
  if (ideas.length) return ideaPlan(ideas.find((idea) => !seen.includes(idea.id)) ?? ideas[0], ctx, snap)
  if (overviewScore) return overview(ctx, snap)

  // "How?" / "more" right after an idea: its full plan, or the next idea.
  if (lastIdea && hits(q, HOW)) return ideaPlan(lastIdea, ctx, snap)
  if (hits(q, RANDOM) || hits(q, MORE)) {
    const fresh = IDEAS.filter((idea) => !seen.includes(idea.id) && idea.id !== lastIdeaId)
    const pool = fresh.length ? fresh : IDEAS
    return ideaPlan(pool[Math.floor(Math.random() * pool.length)], ctx, snap)
  }
  if (greet) return helpAnswer(ctx)

  return {
    text: pick(lang,
      'Не съм сигурен, че разбрах. Аз съм офлайн съветник и знам най-добре за идеи за града, данните в приложението и как да участваш. Опитай с тема — например „дървета“, „велоалеи“, „Дружба“ или „как да внеса предложение“.',
      'I’m not sure I understood. I’m an offline advisor and know best about ideas for the city, the data in the app and how to take part. Try a topic, such as “trees”, “bike lanes”, “Druzhba” or “how do I submit a proposal”.'),
    actions: [],
    followUps: starterQuestions(lang),
    ideaId: lastIdeaId,
  }
}
