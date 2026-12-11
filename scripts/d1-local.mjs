// A small stand-in for the Cloudflare D1 API on Node's built-in SQLite, for local runs and tests.
// Same calls the Worker uses: prepare().bind().first/all/run and an atomic batch().
import { DatabaseSync } from 'node:sqlite'

export function localD1(file = ':memory:') {
  const sqlite = new DatabaseSync(file)
  sqlite.exec('PRAGMA journal_mode = WAL')
  const normalize = (values) => values.map((v) => (v === undefined ? null : typeof v === 'boolean' ? Number(v) : v))
  // D1 answers asynchronously; yielding here lets concurrent requests interleave like on the real thing.
  const later = () => new Promise((resolve) => setImmediate(resolve))

  function statement(sql, values = []) {
    const exec = () => {
      const stmt = sqlite.prepare(sql)
      if (/^\s*(SELECT|WITH|PRAGMA)/i.test(sql)) return { results: stmt.all(...normalize(values)), meta: { changes: 0 } }
      const info = stmt.run(...normalize(values))
      return { results: [], meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) } }
    }
    return {
      sql,
      bind: (...next) => statement(sql, next),
      async first() {
        await later()
        return exec().results[0] ?? null
      },
      async all() {
        await later()
        return exec()
      },
      async run() {
        await later()
        return exec()
      },
      exec,
    }
  }

  return {
    sqlite,
    prepare: (sql) => statement(sql),
    async batch(statements) {
      await later()
      sqlite.exec('BEGIN')
      try {
        const results = statements.map((s) => s.exec())
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  }
}
