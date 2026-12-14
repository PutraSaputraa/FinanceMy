import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readGoldMarket, synchronizeGoldMarket } from '../netlify/functions/_lib/gold-market.mjs'
import goldBuyback from '../netlify/functions/gold-buyback.mjs'
import goldHistory from '../netlify/functions/gold-history.mjs'
import { config as syncConfig } from '../netlify/functions/gold-buyback-sync.mjs'
import { goldBuybackHistory, goldBuybackWeights, goldDateKey, goldPortfolio, goldPortfolioHistory, mergeGoldPrices, parseGoldWeight } from '../src/utils/goldPortfolio.js'
import { goldPurchaseChanges, goldPurchaseReference } from '../src/utils/goldPurchase.js'
import { transactionTime } from '../src/utils/transactionHistory.js'

const quote = { date: '2026-12-14', buybackPerGram: 2_100_000 }
const halfGram = { weightMg: 500, quantity: 2, cost: 2_300_000 }
const manualBar = {
  weightMg: 250, quantity: 2, cost: 950_000,
  manualBuybackPerBar: 485_000, manualBuybackDate: '2026-12-14',
}

test('accepts fractional grams with either decimal separator and validates the range', () => {
  assert.equal(parseGoldWeight('0,05'), 50)
  assert.equal(parseGoldWeight('0.125'), 125)
  assert.equal(parseGoldWeight('1000'), 1_000_000)
  for (const invalid of ['', '0', '0.0001', '1000,001', '-1', '1e2']) {
    assert.equal(parseGoldWeight(invalid), null)
  }
  assert.equal(goldDateKey(new Date('2026-12-13T17:00:00Z')), '2026-12-14')
})

test('values each holding from its total weight or manual per-piece quote', () => {
  const result = goldPortfolio([halfGram, manualBar], quote, quote.date)
  assert.equal(result.totalWeightMg, 1_500)
  assert.equal(result.totalCost, 3_250_000)
  assert.equal(result.estimate, 3_070_000)
  assert.equal(result.profit, -180_000)
  assert.equal(result.oldestPriceDate, quote.date)
})

test('leaves incomplete totals and profit unavailable and retains manual valuations', () => {
  const withoutQuote = goldPortfolio([halfGram, manualBar], null, quote.date)
  assert.equal(withoutQuote.estimate, null)
  assert.equal(withoutQuote.items[1].estimate, 970_000)
  assert.equal(goldPortfolio([manualBar], null, quote.date).estimate, 970_000)
  const withoutCost = goldPortfolio([{ ...halfGram, cost: null }], quote)
  assert.equal(withoutCost.estimate, 2_100_000)
  assert.equal(withoutCost.totalCost, null)
  assert.equal(withoutCost.profit, null)
  assert.equal(goldPortfolio([{ ...halfGram, cost: 0 }], quote).profit, 2_100_000)
})

test('keeps manual references on the same date and prefers the newer date for valuations', () => {
  const feed = { ...quote, date: '2026-12-13', source: 'feed', observedAt: '2026-12-13T10:00:00.000Z' }
  const manual = { ...feed, source: 'manual', buybackPerGram: 1_980_000, observedAt: null }
  const future = { ...manual, date: '2026-12-15' }
  const savedFeed = { ...feed, date: '2026-12-10', observedAt: '2026-12-10T09:00:00.000Z' }
  assert.deepEqual(mergeGoldPrices([manual, savedFeed, future], [feed], quote.date), [savedFeed, manual])
  assert.deepEqual(mergeGoldPrices([savedFeed], [feed], quote.date), [savedFeed, feed])
  const oldPerPiecePrice = { ...manualBar, manualBuybackDate: '2026-12-11' }
  assert.equal(goldPortfolio([oldPerPiecePrice], quote, quote.date).estimate, 1_050_000)
})

test('charts dated known holdings without treating purchases or later prices as prior value', () => {
  const prices = [
    { date: '2026-12-03', buybackPerGram: 1_900_000 },
    { date: '2026-12-05', buybackPerGram: 2_000_000 },
    { date: '2026-12-07', buybackPerGram: 2_080_000 },
    quote,
  ]
  const holdings = [
    { ...halfGram, purchaseDate: '2026-12-04' },
    { ...manualBar, purchaseDate: null, createdAt: new Date('2026-12-06T17:00:00Z') },
  ]
  assert.deepEqual(goldPortfolioHistory(holdings, prices, quote.date), [
    { date: '2026-12-05', value: 2_000_000, cost: 2_300_000 },
    { date: '2026-12-07', value: 3_120_000, cost: 3_250_000 },
    { date: '2026-12-14', value: 3_070_000, cost: 3_250_000 },
  ])
  assert.deepEqual(goldPortfolioHistory([{ ...manualBar, purchaseDate: '2026-12-01' }], [], quote.date),
    [{ date: quote.date, value: 970_000, cost: 950_000 }])
})

test('uses the exact UBS bar price for the holding and keeps the manual override for the same date', () => {
  const bar = { weightMg: 3000, quantity: 2, cost: 13_000_000 }
  const board = { ...quote, buybackPerGram: 2_174_000, buybackByWeightMg: { 3000: 6_524_000 } }
  assert.equal(goldPortfolio([bar], board, quote.date).estimate, 13_048_000)
  assert.equal(goldPortfolio([bar], board, quote.date).items[0].usesDenominationPrice, true)
  const override = { ...bar, manualBuybackPerBar: 6_510_000, manualBuybackDate: quote.date }
  assert.equal(goldPortfolio([override], board, quote.date).estimate, 13_020_000)
})

test('uses published prices for each weight in the UBS chart', () => {
  const prices = [
    { ...quote, date: '2026-12-12', buybackPerGram: 2_050_000 },
    { ...quote, date: '2026-12-13', buybackByWeightMg: { 500: 1_052_000, 3000: 6_322_000 } },
    { ...quote, buybackByWeightMg: { 3000: 6_524_000, 5000: 0 } },
  ]
  assert.deepEqual(goldBuybackWeights(prices), [500, 1000, 3000])
  assert.deepEqual(goldBuybackHistory(prices, 3000), [
    { date: '2026-12-13', value: 6_322_000 },
    { date: '2026-12-14', value: 6_524_000 },
  ])
  assert.equal(goldBuybackHistory(prices, 1000).length, 3)
})

test('serves UBS history by exact date and weight without using a Zapi key', async (t) => {
  const archive = {
    source: 'ubslifestyle', brand: 'ubs', product: 'gold_bar', fields: ['date', 'variant', 'w', 'sell', 'buyback'],
    rows: [
      ['2023-11-20', '', 1, null, 972_000],
      ['2026-12-10', '2026', 1, 2_300_000, null],
      ['2026-12-11', '2026', 1, 2_308_700, 2_170_000],
      ['2026-12-11', '2025', 3, 6_800_000, 6_450_000],
      ['2026-12-11', '2026', 3, 6_891_200, 6_512_000],
      ['2026-12-12', '2026', 1, 2_335_100, 2_193_000],
      ['2026-12-12', '2026', 3, 6_970_300, 6_581_000],
      ['2026-12-15', '2026', 1, 3_000_000, 2_500_000],
      ['2026-02-30', '2026', 1, 3_000_000, 2_500_000],
    ],
  }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json(archive))
  const url = 'http://localhost/.netlify/functions/gold-history'
  const now = new Date('2026-12-14T10:00:00Z')
  const db = testMarketDb()
  const options = { now, getDb: async () => db }
  const response = await goldHistory(new Request(url), options)
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Netlify-CDN-Cache-Control'), /durable/)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(fetch.mock.calls[0].arguments[0], 'https://gold.hafidznrg.my.id/data/series/ubslifestyle-ubs.json')
  assert.equal(fetch.mock.calls[0].arguments[1].headers['x-api-key'], undefined)

  const { quotes, storedAt } = await response.json()
  assert.equal(storedAt, now.toISOString())
  assert.deepEqual(quotes.map(({ date }) => date), ['2023-11-20', '2026-12-10', '2026-12-11', '2026-12-12'])
  assert.deepEqual(goldBuybackHistory(quotes, 3000), [
    { date: '2026-12-11', value: 6_512_000 },
    { date: '2026-12-12', value: 6_581_000 },
  ])
  const daily = { ...quotes.at(-1), source: 'feed', observedAt: now.toISOString(), buyPriceByWeightMg: { 3000: 6_975_000 } }
  const manual = { date: '2026-12-11', buybackPerGram: 2_000_000, source: 'manual', observedAt: null }
  assert.deepEqual(mergeGoldPrices([manual], [daily], '2026-12-14', quotes), [quotes[0], manual, daily])
  const boards = [daily, ...quotes]
  assert.deepEqual(goldPurchaseReference(boards, '2026-12-11', 3000, 2), {
    source: 'archive', unitPrice: 6_891_200, total: 13_782_400,
  })
  assert.equal(goldPurchaseReference(boards, '2026-12-12', 3000, 1).unitPrice, 6_975_000)
  assert.equal(goldPurchaseReference(boards, '2026-12-10', 1000, 1).unitPrice, 2_300_000)
  assert.equal(goldPurchaseReference(boards, '2026-12-13', 3000, 1), null)
  assert.equal(goldPurchaseReference(boards, '2023-11-20', 1000, 1), null)
  assert.equal(goldPurchaseReference(boards, '2026-12-11', 2000, 1), null)
  assert.equal(goldPurchaseReference(boards, '2026-12-11', 3000, 0), null)

  fetch.mock.mockImplementation(async () => new Response(null, { status: 502 }))
  const cached = await goldHistory(new Request(url), { ...options, now: new Date('2026-12-15T10:00:00Z') })
  assert.deepEqual(await cached.json(), { quotes, storedAt })
  assert.equal((await goldHistory(new Request(url, { method: 'POST' }), options)).status, 405)
  assert.equal(fetch.mock.callCount(), 1)
  const unavailable = await goldHistory(new Request(url), { ...options, getDb: async () => testMarketDb() })
  assert.equal(unavailable.status, 503)
  assert.equal(unavailable.headers.get('Cache-Control'), 'no-store')
})

test('records the actual dated purchase and adjusts only the change in what each account paid', () => {
  const cash = { id: 'cash', name: 'Tunai', currentBalance: 800_000 }
  const bank = { id: 'bank', name: 'Bank', currentBalance: 2_000_000 }
  const holding = { weightMg: 500, quantity: 1, cost: 650_000, purchaseDate: '2026-01-31', purchaseAccountId: cash.id }
  const { purchase, changes } = goldPurchaseChanges('gold-1', null, holding, [cash, bank])
  assert.equal(purchase.type, 'expense')
  assert.equal(purchase.goldHoldingId, 'gold-1')
  assert.equal(purchase.amount, holding.cost)
  assert.equal(purchase.date, holding.purchaseDate)
  assert.equal(goldDateKey(purchase.transactionDate), holding.purchaseDate)
  assert.equal(transactionTime(purchase), '')
  assert.equal(changes[0].balance, 150_000)

  const afterPurchase = [{ ...cash, currentBalance: 150_000 }, bank]
  const correction = goldPurchaseChanges('gold-1', purchase, { ...holding, cost: 700_000 }, afterPurchase)
  assert.equal(correction.changes[0].delta, -50_000)
  assert.deepEqual(goldPurchaseChanges('gold-1', purchase, holding, afterPurchase).changes, [])
  const switchAccount = goldPurchaseChanges('gold-1', purchase, { ...holding, purchaseAccountId: bank.id }, afterPurchase)
  assert.deepEqual(switchAccount.changes.map(({ accountId, balance }) => [accountId, balance]), [[cash.id, 800_000], [bank.id, 1_350_000]])
  assert.equal(goldPurchaseChanges('gold-1', purchase, null, afterPurchase).changes[0].balance, 800_000)
  assert.throws(() => goldPurchaseChanges('gold-1', purchase, { ...holding, cost: 900_000 }, afterPurchase), /Saldo akun tidak mencukupi/)
  assert.throws(() => goldPurchaseChanges('gold-1', null, holding, [{ ...cash, isActive: false }]), /akun pembayaran yang aktif/)
  assert.equal(goldPurchaseChanges('gold-1', null, holding, [{ ...cash, currentBalance: 0, allowNegative: true }]).changes[0].balance, -650_000)
})

function testMarketDb() {
  const documents = new Map()
  let activeTransaction = Promise.resolve()
  const docRef = (path) => ({
    path,
    get: async () => ({ data: () => documents.get(path) }),
    collection: (name) => collectionRef(`${path}/${name}`),
  })
  const collectionRef = (path) => ({
    doc: (id) => docRef(`${path}/${id}`),
    orderBy: () => ({
      get: async () => ({
        docs: [...documents.entries()].filter(([key]) => key.startsWith(`${path}/`))
          .map(([, entry]) => entry).sort((left, right) => right.date.localeCompare(left.date))
          .map((entry) => ({ data: () => entry })),
      }),
    }),
  })
  return {
    collection: collectionRef,
    runTransaction: (callback) => {
      const result = activeTransaction.then(async () => {
        const writes = []
        const value = await callback({
          get: (ref) => ref.get(),
          set: (ref, data, { merge } = {}) => writes.push({ ref, data, merge }),
        })
        for (const { ref, data, merge } of writes) {
          documents.set(ref.path, merge ? { ...documents.get(ref.path), ...data } : data)
        }
        return value
      })
      activeTransaction = result.catch(() => {})
      return result
    },
  }
}

test('fetches the full UBS board once per Jakarta date even with concurrent or repeated invocations', async (t) => {
  const day = new Date('2026-12-14T10:00:00.000Z')
  const next = new Date('2026-12-14T17:00:00.000Z')
  const sample = {
    asOf: goldDateKey(day), currency: 'IDR', provider: 'ubs',
    items: [
      { weightGram: 0.5, buyPrice: 1_200_000, buybackPrice: 1_050_000 },
      { weightGram: 1, buyPrice: 2_340_000, buybackPrice: 2_174_000 },
      { weightGram: 3, buyPrice: 6_900_000, buybackPrice: 6_524_000 },
    ],
  }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({ data: sample }))
  const db = testMarketDb()
  const runs = await Promise.all(Array.from({ length: 4 }, () => synchronizeGoldMarket(db, 'local-test-key', day)))
  assert.equal(syncConfig.schedule, '0 10 * * *')
  assert.equal(runs.filter(Boolean).length, 1)
  assert.equal(fetch.mock.callCount(), 1)
  assert.equal(fetch.mock.calls[0].arguments[0], 'https://api.zapi.ink/v1/finance:ubs/price')
  assert.equal(fetch.mock.calls[0].arguments[1].headers['x-api-key'], 'local-test-key')

  const stored = await readGoldMarket(db)
  assert.equal(stored.syncStatus, 'ready')
  assert.equal(stored.quotes[0].buybackPerGram, 2_174_000)
  assert.equal(stored.quotes[0].buyPriceByWeightMg[3000], 6_900_000)
  assert.equal(stored.quotes[0].buybackByWeightMg[3000], 6_524_000)
  fetch.mock.mockImplementation(async () => new Response(null, { status: 429 }))
  await assert.rejects(synchronizeGoldMarket(db, 'local-test-key', next), /HTTP 429/)
  assert.equal(await synchronizeGoldMarket(db, 'local-test-key', next), null)
  assert.equal(fetch.mock.callCount(), 2)
  assert.deepEqual(await readGoldMarket(db), { quotes: stored.quotes, syncStatus: 'failed' })
})

test('serves saved prices even after a failed sync and never calls Zapi from a dashboard request', async (t) => {
  const request = new Request('http://localhost/.netlify/functions/gold-buyback')
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('Unexpected upstream request.') })
  const disabled = await goldBuyback(request, { apiKey: '' })
  assert.deepEqual(await disabled.json(), { configured: false, quote: null, quotes: [] })
  const board = { ...quote, buybackByWeightMg: { 3000: 6_300_000 }, source: 'feed' }
  const options = { apiKey: 'local-test-key', readPrices: async () => ({ quotes: [board], syncStatus: 'failed' }) }
  const response = await goldBuyback(request, options)
  assert.equal(response.status, 200)
  assert.deepEqual(await response.json(), { configured: true, quote: board, quotes: [board], syncStatus: 'failed' })
  assert.equal((await goldBuyback(new Request(request.url, { method: 'POST' }))).status, 405)
  assert.equal(fetch.mock.callCount(), 0)
})
