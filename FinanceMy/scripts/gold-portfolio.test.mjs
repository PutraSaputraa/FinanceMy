import assert from 'node:assert/strict'
import { test } from 'node:test'
import goldBuyback from '../netlify/functions/gold-buyback.mjs'
import { goldDateKey, goldPortfolio, goldPortfolioHistory, mergeGoldPrices, parseGoldWeight } from '../src/utils/goldPortfolio.js'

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
  assert.deepEqual(mergeGoldPrices([manual, savedFeed, future], feed, quote.date), [savedFeed, manual])
  assert.deepEqual(mergeGoldPrices([savedFeed], feed, quote.date), [savedFeed, feed])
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

test('uses the authorized UBS price board only when configured and accepts the 1 g buyback column', async (t) => {
  const request = new Request('http://localhost/.netlify/functions/gold-buyback')
  const updated = goldDateKey()
  const providerData = { asOf: updated, currency: 'IDR', provider: 'ubs' }
  const fetch = t.mock.method(globalThis, 'fetch', async () => Response.json({
    data: { ...providerData, items: [
      { weightGram: 0.5, buyPrice: 1_200_000, buybackPrice: 1_050_000 },
      { weightGram: 1, buyPrice: 2_340_000, buybackPrice: 2_100_000 },
    ] },
  }))
  const disabled = await goldBuyback(request, { apiKey: '' })
  assert.deepEqual(await disabled.json(), { configured: false, quote: null })
  assert.equal(fetch.mock.callCount(), 0)
  const options = { apiKey: 'local-test-key' }
  const response = await goldBuyback(request, options)
  assert.equal(response.status, 200)
  const data = await response.json()
  assert.deepEqual(data, {
    configured: true,
    quote: { date: updated, buybackPerGram: 2_100_000, source: 'feed', observedAt: data.quote.observedAt },
  })
  assert.equal(fetch.mock.calls[0].arguments[0], 'https://api.zapi.ink/v1/finance:ubs/price?denomination=1')
  assert.equal(fetch.mock.calls[0].arguments[1].headers['x-api-key'], options.apiKey)

  for (const invalid of [
    { ...providerData, asOf: '2026-02-31', items: [{ weightGram: 1, buybackPrice: 2_100_000 }] },
    { ...providerData, items: [{ weightGram: 1, buybackPrice: 0 }] },
    { ...providerData, items: [{ weightGram: 0.5, buybackPrice: 1_050_000 }] },
    { ...providerData, provider: 'other', items: [{ weightGram: 1, buybackPrice: 2_100_000 }] },
  ]) {
    fetch.mock.mockImplementation(async () => Response.json({ data: invalid }))
    const failure = await goldBuyback(request, options)
    assert.equal(failure.status, 503)
    assert.equal(failure.headers.get('Cache-Control'), 'no-store')
  }
  fetch.mock.mockImplementation(async () => { throw new Error('Provider offline') })
  assert.equal((await goldBuyback(request, options)).status, 503)
  assert.equal((await goldBuyback(new Request(request.url, { method: 'POST' }))).status, 405)
})
