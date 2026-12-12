// Multiplayer end to end: the Sites Worker on Node's SQLite (a D1 stand-in), with real HTTP calls.
// Elections, votes and vote changes, concurrency and retries, the week, surveys, staff access and briefings.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { after, before, describe, test } from 'node:test'
import { localD1 } from '../scripts/d1-local.mjs'
import { startLocal } from '../scripts/mp-local.mjs'

const ADMIN_KEY = 'test-owner-key-0123456789'
let base
let server
let db
const realFetch = globalThis.fetch
let gemini = { mode: 'ok', calls: 0, prompts: [] }
let gateway = { requests: [], useAlternate: false }
// Open-Meteo is mocked too: calm by default, snow when a test asks for it.
const weatherNow = { temperature: 8, code: 1 }

before(async () => {
  // Gemini is mocked: the Worker runs in this process, so its fetch is ours.
  globalThis.fetch = async (url, init) => {
    if (String(url) === 'https://openrouter.ai/api/v1/chat/completions') {
      const request = JSON.parse(init.body)
      assert.equal(init.headers.Authorization, 'Bearer test-openrouter-key')
      assert.equal(init.redirect, 'error')
      gateway.requests.push(request)
      return Response.json({
        model: request.models[gateway.useAlternate ? 1 : 0],
        choices: [{ message: { content: 'Pick a district and support a local report.' } }],
      })
    }
    if (String(url).startsWith('https://generativelanguage.googleapis.com/')) {
      gemini.calls += 1
      gemini.prompts.push(init.body)
      if (gemini.mode === 'fail') return new Response('{"error":"quota"}', { status: 429 })
      const model = new URL(url).pathname.split('/').at(-1).split(':')[0]
      gemini.models?.push(model)
      const failure = gemini.failures?.[model]
      if (failure === 'timeout') throw new DOMException('Timed out', 'TimeoutError')
      if (failure) return new Response(null, { status: failure })
      const asked = String(init.body)
      const reply = (value) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }] }), { status: 200 })
      if (asked.includes('The Dobrich Pulse')) {
        return reply({ headline: 'Добрич избра пътищата', subhead: 'Седмица на ремонти', stories: [{ title: 'Ремонти', text: 'Екипите работиха.' }, { title: 'Време', text: 'Слънчево.' }, { title: 'Бюджет', text: 'Стабилен.' }], quote: { text: 'Най-сетне!', who: 'пенсионерка от Дружба' } })
      }
      if (asked.includes('municipal analyst for the town of Dobrich')) {
        return reply({
          headline: 'Градът чака ремонти в Център.', situation: 'Жителите подкрепят най-много ВиК сигналите.',
          problems: [{ text: 'ВиК в Център', refs: ['O-1', 'D-999999'] }], residents: [{ text: 'Искат пътища.', refs: [] }],
          trend: [{ text: 'Одобрението пада.', refs: [] }], risks: [{ text: 'Протест.', refs: [] }],
          actions: [{ text: 'Започнете ремонт.', when: 'now', refs: [] }, { text: 'Говорете с хората.', when: 'whenever', refs: [] }],
          caveats: 'Малка извадка.',
        })
      }
      if (asked.includes('spoken command')) return reply({ actions: [{ type: 'advanceWeek' }, { type: 'repair', issueId: 'does-not-exist' }] })
      const text = JSON.stringify({
        direct: [{ text: 'Approval follows the open reports.', refs: ['O-1', 'D-999999'] }],
        links: [{ text: 'Possible link.', refs: [] }],
        uncertainty: [{ text: 'Few weeks of data.', refs: [] }],
        options: [{ text: 'Consider the top report.', refs: [] }],
      })
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 })
    }
    if (String(url).startsWith('https://api.open-meteo.com/')) {
      return new Response(JSON.stringify({ current: { temperature_2m: weatherNow.temperature, weather_code: weatherNow.code, wind_speed_10m: 5 } }), { status: 200 })
    }
    return realFetch(url, init)
  }
  db = localD1()
  const started = await startLocal({
    port: 0,
    db,
    env: {
      ADMIN_KEY,
      GEMINI_API_KEY: undefined,
      MP_ELECTION_SECONDS: '3',
      MP_MIN_VOTE_SECONDS: '3',
      MP_AI_CANDIDATE: '0',
      MP_MAYOR_TIMEOUT_SECONDS: '600',
      MP_HANDOVER_SECONDS: '600',
    },
  })
  server = started.server
  base = `http://127.0.0.1:${started.port}`
})

after(() => {
  globalThis.fetch = realFetch
  server?.close()
})

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
let ipCounter = 0
async function call(method, path, { token, body, ip } = {}) {
  const response = await realFetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'x-test-ip': ip ?? `10.0.0.${(ipCounter++ % 200) + 1}` },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const text = await response.text()
  let data
  try {
    data = JSON.parse(text)
  } catch {
    data = text
  }
  return { status: response.status, data, headers: response.headers }
}
const join = async (nick) => {
  const r = await call('POST', '/api/mp/join', { body: { nick } })
  assert.equal(r.status, 200, JSON.stringify(r.data))
  return r.data
}
let opSeq = 0
const act = (player, action, opId = `op${Date.now().toString(36)}${opSeq++}`) => call('POST', '/api/mp/action', { token: player.token, body: { opId, action } })
const view = async (player) => (await call('GET', '/api/mp/state', { token: player?.token })).data

/** Polls until the city reaches a condition (timers close elections on the next request). */
async function until(player, check, ms = 6000) {
  const end = Date.now() + ms
  for (;;) {
    const v = await view(player)
    if (check(v)) return v
    if (Date.now() > end) assert.fail(`timed out; phase ${v.phase}`)
    await sleep(150)
  }
}

describe('multiplayer', () => {
  const p = {}

  test('players join with nicknames, names are unique, and a token reconnects', async () => {
    p.ana = await join('Ana')
    p.boris = await join('Борис')
    p.vera = await join('Vera')
    assert.equal((await call('POST', '/api/mp/join', { body: { nick: 'ana' } })).data.error, 'nickTaken')
    assert.equal((await call('POST', '/api/mp/join', { body: { nick: 'x' } })).data.error, 'nickInvalid')
    assert.equal((await call('POST', '/api/mp/join', { body: { nick: 'admin' } })).data.error, 'nickInvalid')
    const again = await view(p.ana)
    assert.equal(again.me.nick, 'Ana')
    assert.equal(again.simulation, true)
    assert.equal((await call('GET', '/api/mp/state', { token: 'x'.repeat(43) })).status, 401)
    const guest = await view(null)
    assert.equal(guest.me, null)
  })

  test('nominations, a timed election with one ballot per player, a runoff on a tie', async () => {
    p.dima = await join('Dima')
    let v = await view(p.ana)
    assert.equal(v.phase, 'nominating')
    assert.equal((await act(p.ana, { type: 'nominate' })).status, 200)
    assert.equal((await act(p.boris, { type: 'nominate' })).status, 200)
    // Four online players and two candidates: the election opens.
    v = await until(p.vera, (x) => x.phase === 'election')
    assert.equal(v.election.round, 1)
    assert.equal(v.election.candidates.length, 2)
    await act(p.ana, { type: 'ballot', candidate: p.ana.id })
    await act(p.boris, { type: 'ballot', candidate: p.boris.id })
    // Vera votes Ana, then changes her ballot to Boris: still one ballot each.
    await act(p.vera, { type: 'ballot', candidate: p.ana.id })
    await act(p.vera, { type: 'ballot', candidate: p.boris.id })
    await act(p.dima, { type: 'ballot', candidate: p.ana.id })
    v = await view(p.vera)
    assert.equal(v.election.ballots, 4)
    assert.equal(v.election.myBallot, p.boris.id)
    assert.deepEqual(v.election.candidates.map((c) => c.votes), [2, 2])
    // 2 : 2 → a runoff between the tied candidates
    v = await until(p.vera, (x) => x.phase === 'election' && x.election.round === 2)
    assert.equal(v.election.candidates.length, 2)
    assert.equal(v.election.myBallot, null)
    await act(p.ana, { type: 'ballot', candidate: p.ana.id })
    await act(p.vera, { type: 'ballot', candidate: p.ana.id })
    await act(p.boris, { type: 'ballot', candidate: p.boris.id })
    v = await until(p.vera, (x) => x.phase === 'governing')
    assert.equal(v.mayor.id, p.ana.id)
    assert.equal(v.lastElection.runnerUp.id, p.boris.id)
    assert.equal((await view(p.ana)).me.isMayor, true)
  })

  test('residents vote on priorities, change and withdraw votes, and see totals and their own vote', async () => {
    const v = await view(p.boris)
    const open = v.issues.filter((i) => i.status === 'new')
    const [first, second] = open
    await act(p.boris, { type: 'votePriority', issueId: first.id })
    await act(p.vera, { type: 'votePriority', issueId: first.id })
    await act(p.vera, { type: 'votePriority', issueId: second.id })
    await act(p.dima, { type: 'votePriority', issueId: second.id })
    await act(p.dima, { type: 'votePriority', issueId: null })
    const after = await view(p.vera)
    assert.equal(after.ballot.myPriority, second.id)
    assert.deepEqual(after.ballot.priority.map((x) => x.votes).sort(), [1, 1])
    assert.equal(after.ballot.priorityVoters, 2)
    // A resident cannot see who voted what: only totals and their own vote.
    assert.ok(!JSON.stringify(after).includes(p.boris.token))
    const raw = JSON.stringify(after.ballot)
    assert.ok(!raw.includes(p.boris.id) && !raw.includes(p.dima.id))
  })

  test('concurrent supports from 20 players all count, and a retried operation applies once', async () => {
    const crowd = await Promise.all(Array.from({ length: 20 }, (_, i) => join(`Crowd ${i}`)))
    const target = (await view(p.vera)).issues.find((i) => i.status === 'new')
    const results = await Promise.all(crowd.map((c) => act(c, { type: 'support', issueId: target.id, on: true })))
    assert.ok(results.every((r) => r.status === 200), JSON.stringify(results.find((r) => r.status !== 200)?.data))
    const v = await view(p.vera)
    assert.equal(v.issues.find((i) => i.id === target.id).votes, target.votes + 20)

    // The same request sent three times at once (a flaky network retrying): one support, one decision.
    const retry = 'retry-op-12345'
    const before = (await view(p.vera)).issues.find((i) => i.id === target.id).votes
    const same = await Promise.all([1, 2, 3].map(() => act(p.vera, { type: 'support', issueId: target.id, on: true }, retry)))
    assert.ok(same.every((r) => r.status === 200))
    assert.equal(same.filter((r) => r.data.replayed).length, 2)
    const now = (await view(p.vera)).issues.find((i) => i.id === target.id)
    assert.equal(now.votes, before + 1)
    assert.equal(now.supported, true)
    const n = db.sqlite.prepare("SELECT COUNT(*) AS n FROM mp_decisions WHERE kind = 'report.supported' AND payload LIKE ?").get(`%${target.id}%`).n
    assert.equal(n, 21)
    // Revisions only move forward one write at a time
    const rev = db.sqlite.prepare('SELECT revision FROM mp_city').get().revision
    const distinct = db.sqlite.prepare('SELECT COUNT(DISTINCT revision) AS n FROM mp_decisions').get().n
    assert.ok(rev >= distinct)
  })

  test('only the elected mayor governs; repairs record reasons; the week advances after voting', async () => {
    const v = await view(p.ana)
    const issue = v.issues.find((i) => i.status === 'new' && i.category === 'trash') ?? v.issues.find((i) => i.status === 'new')
    assert.equal((await act(p.boris, { type: 'repair', issueId: issue.id, urgent: false })).data.error, 'notMayor')
    const repaired = await act(p.ana, { type: 'repair', issueId: issue.id, urgent: false, reason: 'Most votes. Call me at +359 888 123 456' })
    assert.equal(repaired.status, 200, JSON.stringify(repaired.data))
    const log = repaired.data.view.log.find((d) => d.kind === 'mayor.repair')
    assert.ok(log.reason.includes('Most votes'))
    assert.ok(!log.reason.includes('888'), 'phone numbers are removed from reasons')
    assert.equal(repaired.data.view.issues.find((i) => i.id === issue.id).status, 'in_progress')
    // Policies need level 3: the game's own rule answers
    assert.equal((await act(p.ana, { type: 'policy', policy: 'lights' })).data.error, 'locked')

    await sleep(3100)
    const budget = repaired.data.view.game.budget
    const advanced = await act(p.ana, { type: 'advanceWeek', reason: 'Votes are in' })
    assert.equal(advanced.status, 200, JSON.stringify(advanced.data))
    const w = advanced.data.view
    assert.equal(w.game.week, 2)
    assert.notEqual(w.game.budget, budget)
    assert.equal(w.ballot.week, 2)
    assert.equal(w.ballot.myPriority, null)
    // Every player sees the same shared outcome
    const seen = await view(p.dima)
    assert.equal(seen.game.week, 2)
    assert.equal(seen.game.budget, w.game.budget)
    assert.ok(seen.log.some((d) => d.kind === 'ballot.closed'))
    // Ending the next week too soon is refused until the residents had time to vote
    assert.equal((await act(p.ana, { type: 'advanceWeek' })).data.error, 'tooSoon')
  })

  test('a short survey after the week; answers can change; totals and counts are public', async () => {
    const v = await view(p.vera)
    const survey = v.surveys.find((s) => s.kind === 'week')
    assert.ok(survey)
    await act(p.vera, { type: 'survey', surveyId: survey.id, answers: { rating: 2 } })
    await act(p.vera, { type: 'survey', surveyId: survey.id, answers: { rating: 4 } })
    await act(p.boris, { type: 'survey', surveyId: survey.id, answers: { rating: 5 } })
    assert.equal((await act(p.boris, { type: 'survey', surveyId: survey.id, answers: { rating: 9 } })).data.error, 'badRequest')
    const s = (await view(p.vera)).surveys.find((x) => x.id === survey.id)
    assert.equal(s.responses, 2)
    assert.deepEqual(s.totals.rating, [0, 0, 0, 1, 1])
    assert.equal(s.mine.rating, 4)
  })

  test('residents file reports with scrubbed comments, shown to others only after moderation', async () => {
    const filed = await act(p.vera, { type: 'fileReport', category: 'streetlight', district: 'center', note: 'Dark street, write to vera@example.com' })
    assert.equal(filed.status, 200, JSON.stringify(filed.data))
    const id = filed.data.result.issueId
    const mine = filed.data.view.issues.find((i) => i.id === id)
    assert.ok(mine.mine && mine.note.includes('Dark street') && !mine.note.includes('@'))
    const other = (await view(p.boris)).issues.find((i) => i.id === id)
    assert.equal(other.note, undefined)
    p.reportId = id
  })

  test('admin endpoints refuse requests without a valid staff session', async () => {
    for (const [method, path] of [
      ['GET', '/api/admin/overview'], ['GET', '/api/admin/decisions'], ['GET', '/api/admin/decisions/D-1'], ['GET', '/api/admin/outcomes'],
      ['GET', '/api/admin/moderation'], ['POST', '/api/admin/moderate'], ['GET', '/api/admin/export'], ['POST', '/api/admin/briefing'],
      ['GET', '/api/admin/staff'], ['POST', '/api/admin/staff'], ['POST', '/api/admin/config'], ['POST', '/api/admin/logout'],
    ]) {
      const none = await call(method, path, { body: method === 'POST' ? {} : undefined })
      assert.equal(none.status, 401, `${method} ${path}`)
      // A player's token is not a staff session
      const player = await call(method, path, { token: p.ana.token, body: method === 'POST' ? {} : undefined })
      assert.equal(player.status, 401, `${method} ${path} with a player token`)
    }
  })

  test('unlock attempts are rate-limited per address', async () => {
    const ip = '172.16.0.9'
    for (let i = 0; i < 5; i++) assert.equal((await call('POST', '/api/admin/unlock', { ip, body: { key: `wrong-key-number-${i}` } })).status, 401)
    assert.equal((await call('POST', '/api/admin/unlock', { ip, body: { key: ADMIN_KEY } })).status, 429)
  })

  test('the anonymous dashboard: priorities, outcomes, surveys, decisions without nicknames, export, moderation', async () => {
    const unlocked = await call('POST', '/api/admin/unlock', { ip: '172.16.0.10', body: { key: ADMIN_KEY } })
    assert.equal(unlocked.status, 200)
    const token = unlocked.data.token
    assert.ok(unlocked.data.expiresAt > Date.now())
    const overview = await call('GET', '/api/admin/overview', { token })
    assert.equal(overview.status, 200)
    assert.equal(overview.data.simulation, true)
    assert.ok(overview.data.outcomes.series.length >= 2)
    assert.ok(overview.data.surveys.open[0].responses >= 2)
    const decisions = await call('GET', '/api/admin/decisions?limit=200', { token })
    const text = JSON.stringify(decisions.data)
    for (const name of ['Ana', 'Борис', 'Vera', 'Dima', 'Crowd']) assert.ok(!text.includes(name), `no nickname ${name} in decisions`)
    for (const player of [p.ana, p.boris, p.vera]) assert.ok(!text.includes(player.id), 'no player ids in decisions')
    const changed = decisions.data.decisions.find((d) => d.kind === 'vote.priority_changed')
    assert.ok(changed.reverses)
    const detail = await call('GET', `/api/admin/decisions/${changed.ref}`, { token })
    assert.equal(detail.data.replaces.ref, changed.reverses)
    const exported = await call('GET', '/api/admin/export', { token })
    assert.match(exported.headers.get('content-disposition'), /attachment/)
    const exportText = JSON.stringify(exported.data)
    for (const name of ['Ana', 'Vera', p.ana.id, p.ana.token, ADMIN_KEY]) assert.ok(!exportText.includes(name))
    assert.ok(exported.data.totals.decisions > 10)

    // Moderation: approve the comment, mute the author (no more reports), hide a report
    const queue = await call('GET', '/api/admin/moderation', { token })
    const report = queue.data.reports.find((r) => r.id === p.reportId)
    assert.equal(report.author.nick, 'Vera')
    assert.equal((await call('POST', '/api/admin/moderate', { token, body: { action: 'approveNote', issueId: p.reportId } })).status, 200)
    assert.ok((await view(p.boris)).issues.find((i) => i.id === p.reportId).note)
    assert.equal((await call('POST', '/api/admin/moderate', { token, body: { action: 'mute', playerId: p.vera.id, reason: 'spam' } })).status, 200)
    assert.equal((await act(p.vera, { type: 'fileReport', category: 'trash', district: 'center' })).data.error, 'muted')
    assert.equal((await call('POST', '/api/admin/moderate', { token, body: { action: 'hideReport', issueId: p.reportId } })).status, 200)
    assert.ok(!(await view(p.boris)).issues.some((i) => i.id === p.reportId))
    const modlog = await call('GET', '/api/admin/moderation', { token })
    assert.ok(modlog.data.log.some((l) => l.action === 'mute') && modlog.data.log.some((l) => l.action === 'hideReport'))

    // Staff keys: the owner creates one, staff can read but not manage staff
    const staff = await call('POST', '/api/admin/staff', { token, body: { action: 'create', label: 'City hall analyst' } })
    const staffSession = await call('POST', '/api/admin/unlock', { ip: '172.16.0.11', body: { key: staff.data.key } })
    assert.equal(staffSession.data.role, 'staff')
    assert.equal((await call('GET', '/api/admin/overview', { token: staffSession.data.token })).status, 200)
    assert.equal((await call('GET', '/api/admin/staff', { token: staffSession.data.token })).status, 403)
    await call('POST', '/api/admin/staff', { token, body: { action: 'disable', id: staff.data.id } })
    assert.equal((await call('GET', '/api/admin/overview', { token: staffSession.data.token })).status, 401)
    // Logging out ends the session
    await call('POST', '/api/admin/logout', { token })
    assert.equal((await call('GET', '/api/admin/overview', { token })).status, 401)
    p.adminIp = '172.16.0.12'
  })

  test('briefings: built-in without a key, Gemini when configured, cached by revision, retry after failure', async () => {
    assert.equal((await call('POST', '/api/mp/briefing', { token: p.boris.token, body: { lang: 'en' } })).data.error, 'notMayor')
    const builtin = await call('POST', '/api/mp/briefing', { token: p.ana.token, body: { lang: 'en' } })
    assert.equal(builtin.data.source, 'builtin')
    assert.equal(builtin.data.notice, 'noKey')
    assert.ok(builtin.data.direct.length && builtin.data.options.length)
  })

  test('removing the mayor offers the office to the runner-up; declining opens a new election', async () => {
    const unlocked = await call('POST', '/api/admin/unlock', { ip: '172.16.0.13', body: { key: ADMIN_KEY } })
    const token = unlocked.data.token
    await view(p.boris)
    assert.equal((await call('POST', '/api/admin/moderate', { token, body: { action: 'remove', playerId: p.ana.id } })).status, 200)
    let v = await view(p.boris)
    assert.equal(v.phase, 'handover')
    assert.equal(v.handover.to.id, p.boris.id)
    assert.equal((await call('GET', '/api/mp/state', { token: p.ana.token })).status, 403)
    assert.equal((await act(p.vera, { type: 'acceptHandover' })).data.error, 'closed')
    await act(p.boris, { type: 'declineHandover' })
    v = await view(p.boris)
    assert.equal(v.phase, 'nominating')
    assert.equal(v.mayor, null)
  })
})

describe('council report and open data', () => {
  test('the mayor and staff get a Gemini report with measured numbers; residents cannot; open data is anonymous', async () => {
    const d1 = localD1()
    const local = await startLocal({ port: 0, db: d1, env: { ADMIN_KEY, GEMINI_API_KEY: 'test-gemini-key', MP_ELECTION_SECONDS: '1', MP_MIN_VOTE_SECONDS: '0', MP_MIN_PLAYERS: '1', MP_AI_CANDIDATE: '0' } })
    const url = `http://127.0.0.1:${local.port}`
    const post = async (path, body, token) => {
      const r = await realFetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'x-test-ip': '192.168.7.7' }, body: JSON.stringify(body) })
      return { status: r.status, data: await r.json() }
    }
    try {
      const mayor = (await post('/api/mp/join', { nick: 'Radostina' })).data
      const resident = (await post('/api/mp/join', { nick: 'Kaloyan' })).data
      await post('/api/mp/action', { opId: 'nominate-r', action: { type: 'nominate' } }, mayor.token)
      const get = async () => (await (await realFetch(`${url}/api/mp/state`, { headers: { Authorization: `Bearer ${mayor.token}` } })).json())
      await get()
      await post('/api/mp/action', { opId: 'ballot-r', action: { type: 'ballot', candidate: mayor.id } }, mayor.token)
      for (let i = 0; i < 40 && (await get()).phase !== 'governing'; i++) await sleep(100)

      assert.equal((await post('/api/mp/report', { lang: 'bg' }, resident.token)).status, 403, 'only the mayor')
      gemini = { mode: 'ok', calls: 0, prompts: [] }
      const report = await post('/api/mp/report', { lang: 'bg' }, mayor.token)
      assert.equal(report.status, 200, JSON.stringify(report.data))
      assert.equal(report.data.source, 'gemini')
      assert.equal(report.data.text.headline, 'Градът чака ремонти в Център.')
      assert.ok(report.data.text.problems[0].refs.every((r) => r !== 'D-999999'), 'invented refs are dropped')
      assert.equal(report.data.text.actions[1].when, 'soon', 'an unknown timing falls back to soon')
      // The numbers are measured, not written by the AI
      const city = await get()
      assert.equal(report.data.data.open, city.issues.filter((i) => i.status === 'new').length)
      assert.equal(report.data.data.districts.length > 0, true)
      assert.equal((await post('/api/mp/report', { lang: 'bg' }, mayor.token)).data.cached, true)
      assert.equal(gemini.calls, 1)
      for (const sent of gemini.prompts) assert.ok(!sent.includes('Radostina') && !sent.includes('Kaloyan') && !sent.includes(mayor.id) && !sent.includes('test-gemini-key'))

      // Staff: the full report; without a session, refused
      assert.equal((await post('/api/admin/report', { lang: 'en' })).status, 401)
      const admin = await post('/api/admin/unlock', { key: ADMIN_KEY })
      const full = await post('/api/admin/report', { lang: 'en' }, admin.data.token)
      assert.equal(full.data.scope, 'full')

      // Open data: every visible report, no authors, supporters or comments
      const geo = await (await realFetch(`${url}/api/open/reports.geojson`)).json()
      assert.equal(geo.type, 'FeatureCollection')
      assert.equal(geo.features.length, city.issues.length)
      const text = JSON.stringify(geo)
      assert.ok(!text.includes('Radostina') && !text.includes(mayor.id) && !text.includes('supporters') && !text.includes('authorId'))
      const csv = await (await realFetch(`${url}/api/open/reports.csv`)).text()
      assert.ok(csv.includes('id,category,district,status,votes,createdAt,lat,lon'))
    } finally {
      local.server.close()
    }
  })
})

describe('the live city: real reports', () => {
  test('residents report with a photo, everyone sees it, photos wait for approval, staff set the status', async () => {
    const photo = 'data:image/jpeg;base64,' + Buffer.from('fake-jpeg-bytes').toString('base64')
    const voterA = 'device-aaaaaaaaaaaa'
    const voterB = 'device-bbbbbbbbbbbb'
    // Outside Dobrich, or an unknown category: refused
    assert.equal((await call('POST', '/api/real/reports', { body: { category: 'road', lat: 42.69, lon: 23.32, voter: voterA } })).status, 400)
    assert.equal((await call('POST', '/api/real/reports', { body: { category: 'bombs', lat: 43.57, lon: 27.83, voter: voterA } })).status, 400)
    const sent = await call('POST', '/api/real/reports', { body: { category: 'road', lat: 43.5683, lon: 27.8341, note: 'Дупка, звънни на 0888 123 456', photo, voter: voterA } })
    assert.equal(sent.status, 200, JSON.stringify(sent.data))
    const id = sent.data.report.id
    // The public see the place and category at once; the photo and note after approval
    let list = (await call('GET', '/api/real/reports')).data
    let mine = list.reports.find((r) => r.id === id)
    assert.ok(mine && mine.category === 'road' && mine.district === 'center' && mine.votes === 1)
    assert.equal(mine.photo, null)
    assert.equal(mine.note, undefined)
    assert.equal((await call('GET', `/api/real/photo/${id}`)).status, 403)
    // One vote per device
    await call('POST', '/api/real/vote', { body: { id, voter: voterB } })
    await call('POST', '/api/real/vote', { body: { id, voter: voterB } })
    await call('POST', '/api/real/vote', { body: { id, voter: voterA } })
    list = (await call('GET', '/api/real/reports')).data
    assert.equal(list.reports.find((r) => r.id === id).votes, 2)
    // Only staff change the status
    assert.equal((await call('POST', '/api/real/status', { body: { id, status: 'in_progress' } })).status, 401)
    const admin = await call('POST', '/api/admin/unlock', { body: { key: ADMIN_KEY } })
    const staff = admin.data.token
    const forStaff = (await call('GET', '/api/real/reports', { token: staff })).data
    assert.equal(forStaff.staff, true)
    const pending = forStaff.reports.find((r) => r.id === id)
    assert.equal(pending.review, 'pending')
    assert.ok(pending.note.includes('[…]') && !pending.note.includes('0888'), 'phone numbers are scrubbed')
    assert.equal((await realFetch(base + pending.photo)).status, 200, 'staff see the photo before approval')
    assert.equal((await call('POST', '/api/real/status', { token: staff, body: { id, status: 'in_progress', message: 'Ремонтът започва в понеделник', review: 'approved' } })).status, 200)
    mine = (await call('GET', '/api/real/reports')).data.reports.find((r) => r.id === id)
    assert.equal(mine.status, 'in_progress')
    assert.equal(mine.message, 'Ремонтът започва в понеделник')
    assert.ok(mine.photo)
    const image = await realFetch(base + mine.photo)
    assert.equal(image.status, 200)
    assert.equal(image.headers.get('content-type'), 'image/jpeg')
    // Hidden reports disappear for the public
    await call('POST', '/api/real/status', { token: staff, body: { id, hidden: true } })
    assert.equal((await call('GET', '/api/real/reports')).data.reports.some((r) => r.id === id), false)
  })
})

describe('Gemini briefing', () => {
  test('uses the key server-side, sends no player names, caches, and can be retried after a failure', async () => {
    const d1 = localD1()
    const local = await startLocal({ port: 0, db: d1, env: { ADMIN_KEY, GEMINI_API_KEY: 'test-gemini-key', MP_ELECTION_SECONDS: '1', MP_MIN_VOTE_SECONDS: '0', MP_MIN_PLAYERS: '1', MP_AI_CANDIDATE: '0' } })
    const url = `http://127.0.0.1:${local.port}`
    const post = async (path, body, token) => {
      const r = await realFetch(url + path, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), 'x-test-ip': '192.168.5.5' }, body: JSON.stringify(body) })
      return { status: r.status, data: await r.json() }
    }
    try {
      const mayor = (await post('/api/mp/join', { nick: 'Zornitsa' })).data
      await post('/api/mp/action', { opId: 'nominate-1', action: { type: 'nominate' } }, mayor.token)
      const get = async () => (await (await realFetch(`${url}/api/mp/state`, { headers: { Authorization: `Bearer ${mayor.token}` } })).json())
      await get()
      await post('/api/mp/action', { opId: 'ballot-1', action: { type: 'ballot', candidate: mayor.id } }, mayor.token)
      for (let i = 0; i < 40 && (await get()).phase !== 'governing'; i++) await sleep(100)
      gemini = { mode: 'ok', calls: 0, prompts: [] }
      const first = await post('/api/mp/briefing', { lang: 'bg' }, mayor.token)
      assert.equal(first.data.source, 'gemini', JSON.stringify(first.data))
      assert.ok(first.data.direct[0].refs.every((r) => r !== 'D-999999'), 'invented refs are dropped')
      const again = await post('/api/mp/briefing', { lang: 'bg' }, mayor.token)
      assert.equal(again.data.cached, true)
      assert.equal(gemini.calls, 1)
      for (const sent of gemini.prompts) {
        assert.ok(!sent.includes('Zornitsa') && !sent.includes(mayor.id) && !sent.includes(mayor.token) && !sent.includes('test-gemini-key'))
      }
      // A new revision with Gemini failing: the built-in briefing, flagged, and a retry works once Gemini is back
      await post('/api/mp/action', { opId: 'support-1', action: { type: 'votePriority', issueId: (await get()).issues.find((i) => i.status === 'new').id } }, mayor.token)
      gemini.mode = 'fail'
      const failed = await post('/api/mp/briefing', { lang: 'bg' }, mayor.token)
      assert.equal(failed.data.source, 'builtin')
      assert.equal(failed.data.notice, 'failed')
      gemini.mode = 'ok'
      const retried = await post('/api/mp/briefing', { lang: 'bg' }, mayor.token)
      assert.equal(retried.data.source, 'gemini')
      // Staff get the full anonymous recap
      const admin = await post('/api/admin/unlock', { key: ADMIN_KEY })
      const full = await post('/api/admin/briefing', { lang: 'en' }, admin.data.token)
      assert.equal(full.data.scope, 'full')
      assert.ok(!gemini.prompts.at(-1).includes('Zornitsa'))
    } finally {
      local.server.close()
    }
  })
})

test('the packaged D1 migration matches the schema the Worker creates', async () => {
  const { SCHEMA } = await import('../worker/schema.ts')
  const migration = ['0000_multiplayer.sql', '0001_chat.sql', '0002_real.sql', '0003_gemini_settings.sql', '0004_dobri_provider.sql'].map((f) => readFileSync(new URL(`../drizzle/${f}`, import.meta.url), 'utf8')).join('\n')
  const statements = (text) => text.replace(/^--.*$/gm, '').split(';').map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean)
  assert.deepEqual(statements(migration), statements(SCHEMA))
})

describe('terms and inactivity', () => {
  let local
  let url
  before(async () => {
    local = await startLocal({ port: 0, db: localD1(), env: { ADMIN_KEY, MP_ELECTION_SECONDS: '1', MP_MIN_VOTE_SECONDS: '0', MP_MIN_PLAYERS: '2', MP_MAYOR_TIMEOUT_SECONDS: '2', MP_HANDOVER_SECONDS: '30', MP_AI_CANDIDATE: '0' } })
    url = `http://127.0.0.1:${local.port}`
  })
  after(() => local?.server.close())
  let n = 0
  const req = async (method, path, token, body) => {
    const r = await realFetch(url + path, { method, headers: { 'Content-Type': 'application/json', 'x-test-ip': `10.9.0.${++n % 200}`, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
    return { status: r.status, data: await r.json() }
  }
  const doAct = (p, action) => req('POST', '/api/mp/action', p.token, { opId: `t${Date.now()}${++n}`, action })
  const look = async (p) => (await req('GET', '/api/mp/state', p.token)).data
  const wait = async (p, check) => {
    for (let i = 0; i < 60; i++) {
      const v = await look(p)
      if (check(v)) return v
      await sleep(100)
    }
    assert.fail('timed out')
  }

  test('a 12-week term ends with a recap and a term survey, then a fresh term starts in the same city', async () => {
    const a = (await req('POST', '/api/mp/join', null, { nick: 'Teo' })).data
    const b = (await req('POST', '/api/mp/join', null, { nick: 'Lia' })).data
    await doAct(a, { type: 'nominate' })
    await doAct(b, { type: 'nominate' })
    await wait(a, (v) => v.phase === 'election')
    await doAct(a, { type: 'ballot', candidate: a.id })
    await doAct(b, { type: 'ballot', candidate: a.id })
    await wait(b, (v) => v.phase === 'governing')
    let v
    for (let week = 1; week <= 12; week++) {
      await look(b)
      const r = await doAct(a, { type: 'advanceWeek' })
      assert.equal(r.status, 200, JSON.stringify(r.data))
      v = r.data.view
    }
    assert.equal(v.phase, 'termEnd')
    assert.equal(v.recaps[0].term, 1)
    assert.equal(v.recaps[0].weeks, 12)
    const survey = v.surveys.find((s) => s.kind === 'term')
    const answered = await doAct(b, { type: 'survey', surveyId: survey.id, answers: { rating: 3, focus: 'road', reelect: 'yes', comment: 'More roads please' } })
    assert.equal(answered.status, 200)
    const fresh = await doAct(b, { type: 'freshTerm' })
    assert.equal(fresh.data.view.game.term, 2)
    assert.equal(fresh.data.view.game.week, 1)
    assert.equal(fresh.data.view.phase, 'nominating')
    // The term survey stays open into the new term
    assert.ok(fresh.data.view.surveys.some((s) => s.id === survey.id))
    p2.a = a
    p2.b = b
  })

  const p2 = {}
  test('an inactive mayor: the office is offered to the runner-up, who can accept', async () => {
    const { a, b } = p2
    await doAct(a, { type: 'nominate' })
    await doAct(b, { type: 'nominate' })
    await wait(a, (v) => v.phase === 'election')
    await doAct(a, { type: 'ballot', candidate: a.id })
    await doAct(b, { type: 'ballot', candidate: a.id })
    let v = await wait(b, (x) => x.phase === 'governing')
    assert.equal(v.mayor.id, a.id)
    assert.equal(v.lastElection.runnerUp.id, b.id)
    // The mayor does nothing for longer than the timeout (2 s); the runner-up keeps polling.
    v = await wait(b, (x) => x.phase === 'handover')
    assert.equal(v.handover.to.id, b.id)
    const accepted = await doAct(b, { type: 'acceptHandover' })
    assert.equal(accepted.data.view.mayor.id, b.id)
    assert.equal(accepted.data.view.me.isMayor, true)
    assert.ok(accepted.data.view.log.some((d) => d.kind === 'mayor.inactive'))
    assert.ok(accepted.data.view.log.some((d) => d.kind === 'handover.accepted'))
  })
})

describe('Dobri on Gemini', () => {
  test('Dobri falls back from Gemini to OpenRouter and lets only the owner choose Haiku first', async () => {
    const local = await startLocal({
      port: 0, db: localD1(),
      env: { ADMIN_KEY, GEMINI_API_KEY: 'test-gemini-key', HACKATHON_AI_API_KEY: 'test-openrouter-key' },
    })
    const url = `http://127.0.0.1:${local.port}`
    const post = (path, body, token) => realFetch(url + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-ip': '10.7.2.1', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    })
    const ask = () => post('/api/assistant/chat', { history: [{ role: 'user', text: 'Help with a report? Contact me at amy@example.com.' }] })
    try {
      gemini = { mode: 'fail', calls: 0, prompts: [] }
      gateway = { requests: [], useAlternate: false }
      assert.deepEqual(await (await realFetch(url + '/api/assistant/status')).json(), { gemini: true, openRouter: true })
      assert.equal((await post('/api/admin/dobri-provider', { provider: 'haiku' })).status, 401)
      const fallback = await ask()
      assert.equal(fallback.status, 200)
      assert.equal((await fallback.json()).model, 'deepseek/deepseek-v4.1-flash-1017')
      assert.ok(gemini.calls > 0)
      assert.deepEqual(gateway.requests[0].models, ['deepseek/deepseek-v4.1-flash-1017', 'anthropic/claude-haiku-4.5'])
      assert.ok(!JSON.stringify(gateway.requests[0]).includes('amy@example.com'))

      const owner = await (await post('/api/admin/unlock', { key: ADMIN_KEY })).json()
      const staff = await (await post('/api/admin/staff', { action: 'create', label: 'Analyst' }, owner.token)).json()
      const staffSession = await (await post('/api/admin/unlock', { key: staff.key })).json()
      assert.equal((await post('/api/admin/dobri-provider', { provider: 'haiku' }, staffSession.token)).status, 403)
      assert.equal((await post('/api/admin/dobri-provider', { provider: 'arbitrary' }, owner.token)).status, 400)
      assert.equal((await post('/api/admin/dobri-provider', { provider: 'haiku' }, owner.token)).status, 200)

      gemini.calls = 0
      const selected = await ask()
      assert.equal(selected.status, 200)
      assert.equal((await selected.json()).model, 'anthropic/claude-haiku-4.5')
      assert.equal(gemini.calls, 0)
      assert.deepEqual(gateway.requests.at(-1).models, ['anthropic/claude-haiku-4.5', 'deepseek/deepseek-v4.1-flash-1017'])
      gateway.useAlternate = true
      assert.equal((await (await ask()).json()).model, 'deepseek/deepseek-v4.1-flash-1017')
    } finally {
      gemini = { mode: 'ok', calls: 0, prompts: [] }
      gateway = { requests: [], useAlternate: false }
      local.server.close()
    }
  })

  test('the owner can change the model and Dobri tries alternatives after quota and timeout failures', async () => {
    const local = await startLocal({ port: 0, db: localD1(), env: { ADMIN_KEY, GEMINI_API_KEY: 'test-gemini-key', GEMINI_MODEL: 'gemini-3.6-flash' } })
    const url = `http://127.0.0.1:${local.port}`
    const post = (path, body, token) => realFetch(url + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-test-ip': '10.7.1.1', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    })
    const ask = () => post('/api/assistant/chat', { history: [{ role: 'user', text: 'Ideas for parks?' }] })
    try {
      assert.equal((await post('/api/admin/gemini-model', { model: 'gemini-3.5-flash-lite' })).status, 401)
      const { token } = await (await post('/api/admin/unlock', { key: ADMIN_KEY })).json()
      assert.equal((await post('/api/admin/gemini-model', { model: 'https://example.com' }, token)).status, 400)
      const staff = await (await post('/api/admin/staff', { action: 'create', label: 'Analyst' }, token)).json()
      const staffSession = await (await post('/api/admin/unlock', { key: staff.key })).json()
      assert.equal((await post('/api/admin/gemini-model', { model: 'gemini-3.5-flash-lite' }, staffSession.token)).status, 403)

      gemini = { mode: 'ok', calls: 0, prompts: [], models: [], failures: { 'gemini-3.6-flash': 429, 'gemini-3.1-flash-lite': 'timeout' } }
      const reply = await ask()
      assert.equal(reply.status, 200)
      assert.equal((await reply.json()).model, 'gemini-3.5-flash-lite')
      assert.deepEqual(gemini.models, ['gemini-3.6-flash', 'gemini-3.1-flash-lite', 'gemini-3.5-flash-lite'])
      assert.equal(JSON.parse(gemini.prompts.at(-1)).generationConfig.thinkingConfig.thinkingLevel, 'MINIMAL')
      gemini.models.length = 0
      assert.equal((await ask()).status, 200)
      assert.deepEqual(gemini.models, ['gemini-3.5-flash-lite'])

      const saved = await post('/api/admin/gemini-model', { model: 'models/gemini-3.5-flash-lite' }, token)
      assert.equal(saved.status, 200)
      assert.deepEqual(await saved.json(), { override: 'gemini-3.5-flash-lite', models: ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'] })
      gemini.models.length = 0
      gemini.failures = { 'gemini-3.5-flash-lite': 403 }
      assert.equal((await ask()).status, 502)
      assert.deepEqual(gemini.models, ['gemini-3.5-flash-lite'])

      const reset = await post('/api/admin/gemini-model', { model: '' }, token)
      assert.equal((await reset.json()).models[0], 'gemini-3.6-flash')
    } finally {
      gemini = { mode: 'ok', calls: 0, prompts: [] }
      local.server.close()
    }
  })

  test('answers through the server with the Site key, rate-limited, and says when Gemini is not set up', async () => {
    const withKey = await startLocal({ port: 0, db: localD1(), env: { GEMINI_API_KEY: 'test-gemini-key' } })
    const without = await startLocal({ port: 0, db: localD1(), env: { GEMINI_API_KEY: undefined } })
    const post = (port, body, ip = '10.7.0.1') => realFetch(`http://127.0.0.1:${port}/api/assistant/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'x-test-ip': ip }, body: JSON.stringify(body),
    })
    try {
      assert.deepEqual(await (await realFetch(`http://127.0.0.1:${withKey.port}/api/assistant/status`)).json(), { gemini: true })
      assert.deepEqual(await (await realFetch(`http://127.0.0.1:${without.port}/api/assistant/status`)).json(), { gemini: false })
      assert.equal((await post(without.port, { history: [{ role: 'user', text: 'Hi' }] })).status, 503)

      gemini = { mode: 'ok', calls: 0, prompts: [] }
      const ok = await post(withKey.port, { lang: 'en', role: 'resident', city: 'Reports: 3 waiting. Call me at +359 888 123 456', history: [{ role: 'user', text: 'Ideas for parks?' }] })
      assert.equal(ok.status, 200)
      assert.ok((await ok.json()).text)
      const sent = gemini.prompts.at(-1)
      assert.ok(!sent.includes('test-gemini-key') && !sent.includes('888 123'), 'no key and no phone number in the prompt')
      assert.equal((await post(withKey.port, { history: [{ role: 'assistant', text: 'only me' }] })).status, 400)

      // 20 questions per address per 10 minutes
      let limited = 0
      for (let i = 0; i < 22; i++) if ((await post(withKey.port, { history: [{ role: 'user', text: `q${i}` }] }, '10.7.0.2')).status === 429) limited++
      assert.ok(limited >= 2)
      gemini.mode = 'fail'
      assert.equal((await post(withKey.port, { history: [{ role: 'user', text: 'again' }] }, '10.7.0.3')).status, 429)
      gemini.mode = 'ok'
    } finally {
      withKey.server.close()
      without.server.close()
    }
  })
})

describe('debate, weather, badges, chat and live updates', () => {
  let local
  let url
  let n = 0
  before(async () => {
    local = await startLocal({ port: 0, db: localD1(), env: { MP_ELECTION_SECONDS: '1', MP_MIN_VOTE_SECONDS: '0', MP_MIN_PLAYERS: '2', MP_AI_CANDIDATE: '0' } })
    url = `http://127.0.0.1:${local.port}`
  })
  after(() => local?.server.close())
  const req = async (method, path, token, body) => {
    const r = await realFetch(url + path, { method, headers: { 'Content-Type': 'application/json', 'x-test-ip': `10.8.0.${++n % 200}`, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
    return { status: r.status, data: await r.json() }
  }
  const doAct = (p, action) => req('POST', '/api/mp/action', p.token, { opId: `d${Date.now()}${++n}`, action })
  const look = async (p) => (await req('GET', '/api/mp/state', p?.token)).data
  const p = {}

  test('the budget debate: votes change until week 2 ends, then the winning area repairs cost 25% less', async () => {
    p.a = (await req('POST', '/api/mp/join', null, { nick: 'Mira' })).data
    p.b = (await req('POST', '/api/mp/join', null, { nick: 'Kalin' })).data
    let v = await look(p.a)
    assert.equal(v.debate.open, true)
    await doAct(p.a, { type: 'voteBudget', area: 'roads' })
    await doAct(p.b, { type: 'voteBudget', area: 'parks' })
    await doAct(p.b, { type: 'voteBudget', area: 'roads' })
    v = await look(p.a)
    assert.equal(v.debate.totals.roads, 2)
    assert.equal(v.debate.myVote, 'roads')
    assert.ok(v.me.badges.includes('debater') && v.me.badges.includes('firstVote'))
    // Elect Mira and end weeks 1 and 2: the debate closes for roads.
    await doAct(p.a, { type: 'nominate' })
    for (let i = 0; i < 40 && (await look(p.b)).phase !== 'election'; i++) await sleep(100)
    await doAct(p.b, { type: 'ballot', candidate: p.a.id })
    for (let i = 0; i < 40 && (await look(p.b)).phase !== 'governing'; i++) await sleep(100)
    v = await look(p.b)
    assert.ok(v.me.badges.includes('kingmaker'))
    assert.ok((await look(p.a)).me.badges.includes('elected'))
    await doAct(p.a, { type: 'advanceWeek' })
    const second = await doAct(p.a, { type: 'advanceWeek' })
    v = second.data.view
    assert.equal(v.debate.open, false)
    assert.equal(v.debate.result, 'roads')
    assert.ok(v.log.some((d) => d.kind === 'budget.decided'))
    assert.equal((await doAct(p.b, { type: 'voteBudget', area: 'parks' })).data.error, 'closed')
    const road = v.issues.find((i) => i.status === 'new' && (i.category === 'road' || i.category === 'traffic'))
    if (road) {
      const before = v.game.budget
      const full = road.category === 'road' ? 2200 : 900
      const r = await doAct(p.a, { type: 'repair', issueId: road.id, urgent: false })
      assert.equal(r.status, 200, JSON.stringify(r.data))
      assert.equal(before - r.data.view.game.budget, full - Math.round(full * 0.25))
    }
  })

  test("the real weather shapes the week: snow adds road reports and a cost, recorded as a decision", async () => {
    weatherNow.temperature = -1
    weatherNow.code = 73
    const before = await look(p.a)
    const r = await doAct(p.a, { type: 'advanceWeek' })
    weatherNow.temperature = 8
    weatherNow.code = 1
    assert.equal(r.status, 200, JSON.stringify(r.data))
    const v = r.data.view
    assert.equal(v.weather.kind, 'snow')
    const record = v.log.find((d) => d.kind === 'weather.week')
    assert.equal(record.summary.weather, 'snow')
    assert.equal(record.summary.cost, 600)
    assert.ok(record.summary.newReports >= 3)
    assert.ok(['winter', 'spring', 'summer', 'autumn'].includes(v.season))
    assert.ok(v.issues.length > before.issues.length)
  })

  test('chat: post, read, flag three times to hide, muted players cannot post, rate-limited', async () => {
    p.c = (await req('POST', '/api/mp/join', null, { nick: 'Petya' })).data
    p.d = (await req('POST', '/api/mp/join', null, { nick: 'Ivo' })).data
    const posted = await req('POST', '/api/mp/chat', p.a.token, { text: 'Hello city! mail me at mira@example.com' })
    assert.equal(posted.status, 200)
    let list = (await req('GET', '/api/mp/chat?after=0', p.b.token)).data
    const msg = list.messages.at(-1)
    assert.ok(msg.text.startsWith('Hello city!') && !msg.text.includes('@'))
    assert.equal(msg.mine, false)
    assert.ok((await look(p.b)).chatSeq >= msg.seq)
    assert.equal((await req('POST', '/api/mp/chat/flag', p.a.token, { seq: msg.seq })).status, 400, 'no flagging your own message')
    for (const who of [p.b, p.b, p.c, p.d]) await req('POST', '/api/mp/chat/flag', who.token, { seq: msg.seq })
    list = (await req('GET', '/api/mp/chat?after=0', p.b.token)).data
    assert.ok(!list.messages.some((m) => m.seq === msg.seq), 'three different players hide it')
    let limited = 0
    for (let i = 0; i < 7; i++) if ((await req('POST', '/api/mp/chat', p.c.token, { text: `msg ${i}` })).status === 429) limited++
    assert.ok(limited >= 2)
    local.db.sqlite.prepare("UPDATE mp_players SET status = 'muted' WHERE id = ?").run(p.d.id)
    assert.equal((await req('POST', '/api/mp/chat', p.d.token, { text: 'hi' })).data.error, 'muted')
  })

  test('the live stream sends the revision, and again when the city changes', async () => {
    const controller = new AbortController()
    const response = await realFetch(`${url}/api/mp/stream`, { signal: controller.signal })
    assert.match(response.headers.get('content-type'), /text\/event-stream/)
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let text = ''
    let pendingRead = null
    const readUntil = async (pattern) => {
      for (let i = 0; i < 40 && !pattern.test(text); i++) {
        // Keep one read in flight across timeouts, so no chunk is lost.
        pendingRead ??= reader.read()
        const result = await Promise.race([pendingRead, sleep(300).then(() => null)])
        if (!result) continue
        pendingRead = null
        if (result.done) break
        text += decoder.decode(result.value)
      }
    }
    await readUntil(/event: rev/)
    const first = Number(/"revision":(\d+)/.exec(text)?.[1])
    assert.ok(first > 0)
    await doAct(p.b, { type: 'votePriority', issueId: (await look(p.b)).issues.find((i) => i.status === 'new').id })
    text = ''
    await readUntil(/event: rev/)
    assert.ok(Number(/"revision":(\d+)/.exec(text)?.[1]) > first)
    controller.abort()
  })
})

describe('Dobri, the AI candidate', () => {
  test('runs with a platform, can win, then governs on its own with reasons in both languages', async () => {
    const local = await startLocal({ port: 0, db: localD1(), env: { MP_ELECTION_SECONDS: '1', MP_MIN_VOTE_SECONDS: '0', MP_MIN_PLAYERS: '2', MP_AI_WEEK_SECONDS: '4' } })
    const url = `http://127.0.0.1:${local.port}`
    let n = 0
    const req = async (method, path, token, body) => {
      const r = await realFetch(url + path, { method, headers: { 'Content-Type': 'application/json', 'x-test-ip': `10.6.0.${++n % 200}`, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
      return { status: r.status, data: await r.json() }
    }
    const act = (p, action) => req('POST', '/api/mp/action', p.token, { opId: `ai${Date.now()}${++n}`, action })
    const look = async (p) => (await req('GET', '/api/mp/state', p.token)).data
    try {
      const a = (await req('POST', '/api/mp/join', null, { nick: 'Lora' })).data
      const b = (await req('POST', '/api/mp/join', null, { nick: 'Nikola' })).data
      await act(a, { type: 'nominate' })
      let v
      for (let i = 0; i < 40 && (v = await look(b)).phase !== 'election'; i++) await sleep(100)
      const ai = v.election.candidates.find((c) => c.id === v.ai.id)
      assert.ok(ai, 'Dobri is on the ballot')
      assert.ok(v.ai.promises.some((p) => p.kind === 'listen'))
      const target = v.issues.filter((i) => i.status === 'new').sort((x, y) => y.votes - x.votes).at(-1)
      await act(a, { type: 'ballot', candidate: ai.id })
      await act(b, { type: 'ballot', candidate: ai.id })
      for (let i = 0; i < 40 && !(v = await look(b)).ai.isMayor; i++) await sleep(100)
      assert.equal(v.mayor.id, v.ai.id)
      // Residents put a cheap report first: the AI repairs it and says why.
      await act(b, { type: 'votePriority', issueId: target.id })
      for (let i = 0; i < 60 && (v = await look(b)).issues.find((x) => x.id === target.id).status === 'new'; i++) await sleep(100)
      assert.equal(v.issues.find((x) => x.id === target.id).status, 'in_progress')
      const repair = v.log.find((d) => d.kind === 'mayor.repair' && d.summary.issueId === target.id)
      assert.ok(repair.reasonI18n.bg && repair.reasonI18n.en.includes('residents put it first'))
      // It ends the week by itself after its voting time.
      for (let i = 0; i < 80 && (v = await look(b)).game.week === 1; i++) await sleep(100)
      assert.equal(v.game.week, 2)
      assert.ok(v.log.some((d) => d.kind === 'week.advanced' && d.reasonI18n))
      // A player is not the AI's mayor: governing actions stay refused for humans.
      assert.equal((await act(a, { type: 'advanceWeek' })).data.error, 'notMayor')
    } finally {
      local.server.close()
    }
  })
})

describe('newspaper and voice', () => {
  test('a front page every week, a cached Gemini edition for everyone, and voice commands checked against the city', async () => {
    const local = await startLocal({ port: 0, db: localD1(), env: { GEMINI_API_KEY: 'test-gemini-key', MP_ELECTION_SECONDS: '1', MP_MIN_VOTE_SECONDS: '0', MP_MIN_PLAYERS: '1', MP_AI_CANDIDATE: '0' } })
    const url = `http://127.0.0.1:${local.port}`
    let n = 0
    const req = async (method, path, token, body) => {
      const r = await realFetch(url + path, { method, headers: { 'Content-Type': 'application/json', 'x-test-ip': `10.5.0.${++n % 200}`, ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: body && JSON.stringify(body) })
      return { status: r.status, data: await r.json() }
    }
    const act = (p, action) => req('POST', '/api/mp/action', p.token, { opId: `np${Date.now()}${++n}`, action })
    const look = async (p) => (await req('GET', '/api/mp/state', p.token)).data
    try {
      const mayor = (await req('POST', '/api/mp/join', null, { nick: 'Desi' })).data
      const reader = (await req('POST', '/api/mp/join', null, { nick: 'Stoyan' })).data
      await act(mayor, { type: 'nominate' })
      let v
      for (let i = 0; i < 40 && (v = await look(mayor)).phase !== 'election'; i++) await sleep(100)
      await act(mayor, { type: 'ballot', candidate: mayor.id })
      for (let i = 0; i < 40 && (v = await look(mayor)).phase !== 'governing'; i++) await sleep(100)
      const cheap = v.issues.filter((i) => i.status === 'new').find((i) => i.category === 'trash' || i.category === 'streetlight')
      if (cheap) await act(mayor, { type: 'repair', issueId: cheap.id, urgent: false })
      v = (await act(mayor, { type: 'advanceWeek' })).data.view
      const paper = v.papers[0]
      assert.equal(paper.id, 'P-1-1')
      assert.ok(paper.lead.kind && paper.numbers.approvalAfter >= 0)
      if (cheap) assert.ok(paper.spots.some((s) => Math.abs(s.lat - cheap.lat) < 1e-9))

      assert.equal((await req('GET', `/api/mp/paper?id=${paper.id}&lang=bg`)).data.edition, null)
      assert.equal((await req('POST', '/api/mp/paper', reader.token, { id: paper.id, lang: 'bg' })).data.error, 'notMayor')
      gemini = { mode: 'ok', calls: 0, prompts: [] }
      const written = await req('POST', '/api/mp/paper', mayor.token, { id: paper.id, lang: 'bg' })
      assert.equal(written.status, 200, JSON.stringify(written.data))
      assert.equal(written.data.edition.headline, 'Добрич избра пътищата')
      const again = await req('GET', `/api/mp/paper?id=${paper.id}&lang=bg`)
      assert.equal(again.data.edition.headline, 'Добрич избра пътищата', 'everyone reads the cached edition')
      assert.equal(gemini.calls, 1)
      assert.ok(!gemini.prompts[0].includes(reader.id) && !gemini.prompts[0].includes('Stoyan'))

      const heard = await req('POST', '/api/mp/voice', mayor.token, { text: 'приключи седмицата и оправи нещо', lang: 'bg' })
      assert.deepEqual(heard.data.actions, [{ type: 'advanceWeek' }], 'only actions that exist in the city')
      assert.equal((await req('POST', '/api/mp/voice', reader.token, { text: 'end week' })).data.error, 'notMayor')
    } finally {
      local.server.close()
    }
  })
})
