import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { test } from 'node:test'

registerHooks({
  resolve(specifier, context, next) {
    if (specifier.startsWith('.') && context.parentURL) {
      const tsUrl = new URL(specifier + '.ts', context.parentURL)
      if (existsSync(tsUrl)) return next(tsUrl.href, context)
    }
    return next(specifier, context)
  },
})

const data = new Map()
let refuseWrites = false
Object.defineProperty(globalThis, 'localStorage', {
  value: {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      if (refuseWrites) throw new Error('QuotaExceededError')
      data.set(key, value)
    },
  },
})
// The module listens for changes from other tabs only when a window exists.
data.set('dobrich.sentToCity.v1', JSON.stringify({
  kept: { at: '2026-11-01T09:00:00Z', channel: 'email' },
  broken: { at: 'yesterday', channel: 'pigeon' },
}))

const city = await import('../src/data/sendToCity.ts')

const facts = {
  category: 'Пътна настилка',
  lat: 43.567891,
  lon: 27.830123,
  landmark: { name: 'Спирка „Христо Ботев“', meters: 40 },
  address: 'бул. Русия 59',
  note: 'Дълбока дупка на пешеходната пътека',
  votes: 7,
  createdAt: '2026-12-01T10:00:00Z',
  hasPhoto: true,
  reportUrl: 'https://example.org/#issue=abc',
}

test('the complaint names the problem, the place, the evidence and asks for a reference number', () => {
  const { subject, body } = city.composeSignal(facts)
  assert.equal(subject, 'Сигнал: Пътна настилка край „Спирка „Христо Ботев““, гр. Добрич')
  assert.match(body, /^До Кмета на Община град Добрич/)
  assert.match(body, /близо до „Спирка „Христо Ботев““ \(около 40 м\), около адрес бул\. Русия 59/)
  assert.match(body, /Координати: 43\.56789, 27\.83012 \(https:\/\/www\.openstreetmap\.org\/\?mlat=43\.56789&mlon=27\.83012/)
  assert.match(body, /Описание: Дълбока дупка/)
  assert.match(body, /7 гласа от жители/)
  assert.match(body, /Прилагам снимка/)
  assert.match(body, /Сигналът онлайн: https:\/\/example\.org/)
  assert.match(body, /входящия номер/)
  assert.match(body, /\[Име и фамилия\]/)
})

test('a lone report with no photo, link or landmark says only what is known', () => {
  const { subject, body } = city.composeSignal({ ...facts, landmark: undefined, address: undefined, note: undefined, votes: 1, hasPhoto: false, reportUrl: null })
  assert.equal(subject, 'Сигнал: Пътна настилка, гр. Добрич')
  assert.match(body, /Място: гр\. Добрич\n/)
  for (const missing of [/гласа/, /снимка/, /онлайн/, /Описание/]) assert.doesNotMatch(body, missing)
})

test('the reminder quotes the first date and the reference number', () => {
  const { subject, body } = city.composeReminder(facts, { at: '2026-11-01T09:00:00Z', channel: 'portal', ref: '94-00-123' }, new Date('2026-12-12T09:00:00Z'))
  assert.match(subject, /^Напомняне за сигнал с вх\. № 94-00-123 от 1\.11\.2026/)
  assert.match(body, /все още не е отстранен/)
  assert.match(body, /12\.12\.2026/)
})

test('the email link encodes Cyrillic and uses CRLF line breaks', () => {
  const url = city.mailtoUrl('dobrich@dobrich.bg', 'Сигнал & тест', 'ред 1\nред 2')
  assert.ok(url.startsWith('mailto:dobrich@dobrich.bg?subject='))
  assert.ok(url.includes('%26'), 'an & in the subject must not start a new field')
  assert.ok(url.includes('%0D%0A'))
  const parsed = new URL(url)
  assert.equal(parsed.searchParams.get('body'), 'ред 1\r\nред 2')
})

test('report links go into the letter only when someone else can open them', () => {
  assert.equal(city.publicReportUrl('https://dobrich.example.org/#issue=1'), 'https://dobrich.example.org/#issue=1')
  for (const local of ['http://localhost:5173/#a', 'https://localhost/#a', 'http://192.168.1.20:5173/', 'https://10.0.0.5/', 'https://172.20.1.1/', 'https://127.0.0.1/', 'http://example.org/', 'not a url']) {
    assert.equal(city.publicReportUrl(local), null, local)
  }
})

test('saved marks are validated, and a reminder is due after 30 days', () => {
  assert.deepEqual(Object.keys(city.sentToCity.all()), ['kept'])
  const now = new Date('2026-12-12T09:00:00Z')
  const kept = city.sentToCity.get('kept')
  assert.equal(city.followUpDue(kept, now), true)
  assert.equal(city.followUpDue(kept, new Date('2026-11-20T09:00:00Z')), false)

  city.sentToCity.markReminder('kept', now)
  assert.equal(city.followUpDue(city.sentToCity.get('kept'), now), false)
  assert.equal(city.sentToCity.get('kept').channel, 'email')

  city.sentToCity.mark('new', 'portal', '  ' + 'x'.repeat(60) + '  ', now)
  assert.equal(city.sentToCity.get('new').ref.length, city.REF_MAX)
  city.sentToCity.mark('blank', 'desk', '   ', now)
  assert.equal('ref' in city.sentToCity.get('blank'), false)

  city.sentToCity.clear('blank')
  assert.equal(city.sentToCity.get('blank'), undefined)
  assert.ok(JSON.parse(data.get('dobrich.sentToCity.v1')).new)
})

test('a refused write keeps the previous marks', () => {
  const before = city.sentToCity.all()
  refuseWrites = true
  try {
    assert.throws(() => city.sentToCity.mark('lost', 'email', undefined))
  } finally {
    refuseWrites = false
  }
  assert.equal(city.sentToCity.all(), before)
  assert.equal(city.sentToCity.get('lost'), undefined)
})
