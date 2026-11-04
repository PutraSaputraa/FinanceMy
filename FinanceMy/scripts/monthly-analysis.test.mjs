import assert from 'node:assert/strict'
import test from 'node:test'
import { createMonthlyAnalysisHandler } from '../netlify/functions/_lib/monthly-analysis.mjs'
import { monthlyAnalysisData } from '../src/utils/monthlyAnalysisData.js'

function setup() {
  const rows = new Map([
    ['users/a', { status: 'active' }], ['users/b', { status: 'active' }],
    ['users/a/transactions/in', { type: 'income', amount: 5000000, date: '2026-09-01', title: 'PRIVATE TITLE', accountName: 'PRIVATE ACCOUNT', note: 'PRIVATE NOTE' }],
    ['users/a/transactions/out', { type: 'expense', amount: 1000000, date: '2026-09-02', category: 'Makan' }],
    ['users/a/transactions/refund', { type: 'refund', amount: 100000, date: '2026-09-03', category: 'Makan' }],
    ['users/a/transactions/transfer', { type: 'transfer', amount: 3000000, adminFee: 2500, date: '2026-09-04' }],
    ['users/a/transactions/previous', { type: 'expense', amount: 800000, date: '2026-08-03', category: 'Makan' }],
    ['users/b/transactions/private', { type: 'income', amount: 999, date: '2026-09-01', title: 'OTHER USER' }],
  ])
  const snapshot = (ref) => ({ exists: rows.has(ref.path), data: () => structuredClone(rows.get(ref.path)) })
  let lock = Promise.resolve()
  const db = {
    doc: (path) => ({ path, get: async () => snapshot({ path }) }),
    collection: (path) => ({ get: async () => ({ docs: [...rows].filter(([key]) => key.startsWith(`${path}/`)).map(([, value]) => ({ data: () => structuredClone(value) })) }) }),
    runTransaction: (fn) => {
      const result = lock.then(async () => {
        const writes = []
        const value = await fn({ get: async (ref) => snapshot(ref), set: (ref, data) => writes.push([ref.path, structuredClone(data)]) })
        for (const [path, data] of writes) rows.set(path, data)
        return value
      })
      lock = result.catch(() => {})
      return result
    },
  }
  let instant = new Date('2026-10-03T03:00:00Z')
  let configured = true
  let callback = async () => 'Kondisi bulan ini\nArus kas positif.\nLangkah berikutnya\nPeriksa pengeluaran.'
  const calls = []
  const handler = createMonthlyAnalysisHandler({
    db, now: () => instant, configured: () => configured,
    auth: { verifyIdToken: async (token, revoked) => { assert.equal(revoked, true); if (!['a', 'b'].includes(token)) throw new Error('bad token'); return { uid: token } } },
    complete: async (...args) => { calls.push(args); return callback(...args) },
  })
  const request = async (method = 'POST', period = '2026-09', uid = 'a', extras = {}) => {
    const result = await handler(new Request(`http://localhost/api?period=${period}`, {
      method, headers: uid ? { authorization: `Bearer ${uid}` } : {},
      ...(['GET', 'HEAD'].includes(method) ? {} : { body: JSON.stringify({ period, ...extras }) }),
    }))
    return { code: result.status, body: await result.json(), cache: result.headers.get('cache-control') }
  }
  return { rows, calls, request, handler, setComplete: (fn) => { callback = fn }, setConfigured: (value) => { configured = value }, advance: (ms) => { instant = new Date(instant.getTime() + ms) } }
}

test('requires verified active owner and a completed valid month', async () => {
  const s = setup()
  for (const uid of [null, 'invalid']) assert.equal((await s.request('POST', '2026-09', uid)).code, 401)
  s.rows.set('users/a', { status: 'disabled' })
  assert.equal((await s.request()).code, 403)
  s.rows.delete('users/a')
  assert.equal((await s.request()).code, 403)
  s.rows.set('users/a', { status: 'active' })
  for (const period of ['2026-10', '2027-01', '1899-12', '2026-13', '../a', '']) assert.equal((await s.request('POST', period)).code, 400)
  assert.equal((await s.request('PUT')).code, 405)
  assert.equal(s.calls.length, 0)
})

test('server calculates totals, excludes private fields, and isolates cache per owner', async () => {
  const s = setup()
  assert.equal((await s.request('GET')).body.status, 'missing')
  const response = await s.request('POST', '2026-09', 'a', { uid: 'b', income: 123 })
  assert.equal(response.code, 200)
  assert.equal(response.cache, 'no-store')
  const payload = JSON.parse(s.calls[0][0][1].content)
  assert.equal(payload.current.income, 5000000)
  assert.equal(payload.current.expense, 902500)
  assert.equal(payload.current.net, 4097500)
  assert.equal(payload.previous.expense, 800000)
  assert.doesNotMatch(JSON.stringify(payload), /PRIVATE|OTHER USER|account|title|note|recurring/)
  assert.ok(s.rows.get('monthlyAnalyses/a/months/2026-09'))
  assert.equal(s.rows.get('monthlyAnalyses/b/months/2026-09'), undefined)
  assert.equal((await s.request('GET', '2026-09', 'b')).body.status, 'missing')
})

test('cache hits never spend quota; changes in current or previous month mark results stale', async () => {
  const s = setup()
  await s.request()
  assert.equal((await s.request()).body.status, 'ready')
  assert.equal(s.calls.length, 1)
  assert.equal(s.rows.get('monthlyAnalyses/a').count, 1)
  s.setConfigured(false)
  assert.equal((await s.request()).body.status, 'ready')
  s.setConfigured(true)
  s.rows.get('users/a/transactions/in').title = 'irrelevant edit'
  assert.equal((await s.request('GET')).body.status, 'ready')
  s.rows.get('users/a/transactions/previous').amount = 900000
  assert.equal((await s.request('GET')).body.status, 'stale')
  assert.equal((await s.request()).code, 429)
  s.advance(61000)
  assert.equal((await s.request()).body.status, 'ready')
  s.rows.get('users/a/transactions/out').amount = 1200000
  assert.equal((await s.request('GET')).body.status, 'stale')
})

test('empty months and missing configuration do not call provider', async () => {
  const s = setup()
  assert.equal((await s.request('POST', '2025-01')).body.status, 'empty')
  s.setConfigured(false)
  assert.equal((await s.request()).code, 503)
  assert.equal(s.calls.length, 0)
})

test('provider errors are safe, release lease and retain cooldown', async () => {
  const s = setup()
  s.setComplete(async () => { throw new Error('SECRET API KEY') })
  const response = await s.request()
  assert.equal(response.code, 502)
  assert.doesNotMatch(response.body.error, /SECRET/)
  assert.equal(s.rows.get('monthlyAnalyses/a').leaseUntil, 0)
  assert.equal((await s.request()).code, 429)
  s.advance(61000)
  s.setComplete(async () => 'Analisis sukses')
  assert.equal((await s.request()).code, 200)
})

test('concurrent requests have one provider call and cannot overwrite a newer lease', async () => {
  const s = setup()
  let release
  let started
  const entered = new Promise((resolve) => { started = resolve })
  s.setComplete(() => { started(); return new Promise((resolve) => { release = resolve }) })
  const first = s.request()
  await entered
  assert.equal((await s.request()).code, 429)
  s.rows.set('monthlyAnalyses/a', { ...s.rows.get('monthlyAnalyses/a'), leaseToken: 'newer' })
  release('Old result')
  assert.equal((await first).code, 409)
  assert.equal(s.rows.get('monthlyAnalyses/a/months/2026-09'), undefined)
  assert.equal(s.rows.get('monthlyAnalyses/a').leaseToken, 'newer')
})

test('data changing during generation is rejected instead of saved as current', async () => {
  const s = setup()
  s.setComplete(async () => { s.rows.get('users/a/transactions/out').amount = 2; return 'Outdated' })
  assert.equal((await s.request()).code, 409)
  assert.equal(s.rows.get('monthlyAnalyses/a/months/2026-09'), undefined)
  assert.equal(s.rows.get('monthlyAnalyses/a').leaseUntil, 0)
})

test('five daily requests maximum and next WIB day resets quota', async () => {
  const s = setup()
  for (let index = 0; index < 5; index++) {
    s.rows.get('users/a/transactions/out').amount += 1
    assert.equal((await s.request()).code, 200)
    s.advance(61000)
  }
  s.rows.get('users/a/transactions/out').amount += 1
  assert.equal((await s.request()).code, 429)
  assert.equal(s.calls.length, 5)
  s.advance(86400000)
  assert.equal((await s.request()).code, 200)
})

test('category grouping preserves totals and comparison fingerprint is deterministic', () => {
  const transactions = Array.from({ length: 30 }, (_, index) => ({ type: 'expense', date: '2026-09-01', amount: index + 1, category: `Kategori ${index}` }))
  const report = monthlyAnalysisData(transactions, '2026-09')
  assert.equal(report.current.categories.length, 21)
  assert.equal(report.current.categories.reduce((sum, item) => sum + item.value, 0), report.current.expense)
  assert.deepEqual(monthlyAnalysisData([...transactions].reverse(), '2026-09'), report)
})
