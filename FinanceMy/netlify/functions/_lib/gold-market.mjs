import { goldDateKey, isGoldBuybackQuote, isGoldPrice, MAX_GOLD_WEIGHT_MG } from '../../../src/utils/goldPortfolio.js'

const UBS_PRICE_URL = 'https://api.zapi.ink/v1/finance:ubs/price'

function marketRef(db) {
  return db.collection('goldMarkets').doc('ubs')
}

export async function readGoldMarket(db) {
  const market = marketRef(db)
  const [state, history] = await Promise.all([market.get(), market.collection('quotes').orderBy('date', 'desc').get()])
  const quotes = history.docs.map((entry) => entry.data()).filter(isGoldBuybackQuote)
  return { quotes, syncStatus: state.data()?.syncStatus ?? 'waiting' }
}

async function fetchUbsQuote(apiKey, now) {
  const response = await fetch(UBS_PRICE_URL, {
    headers: { Accept: 'application/json', 'x-api-key': apiKey },
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
  })
  if (!response.ok) {
    const error = new Error(`Zapi returned HTTP ${response.status}.`)
    error.providerStatus = response.status
    throw error
  }
  const payload = await response.json().catch(() => null)
  const data = payload?.data
  if (data?.provider !== 'ubs' || data.currency !== 'IDR' || !Array.isArray(data.items)) {
    throw new Error('Zapi did not return the UBS price board in rupiah.')
  }

  const buyPriceByWeightMg = {}
  const buybackByWeightMg = {}
  for (const item of data.items) {
    const weightMg = Math.round(item?.weightGram * 1000)
    if (!Number.isFinite(item?.weightGram) || weightMg <= 0 || weightMg > MAX_GOLD_WEIGHT_MG) continue
    if (isGoldPrice(item.buyPrice)) buyPriceByWeightMg[weightMg] = item.buyPrice
    if (isGoldPrice(item.buybackPrice)) buybackByWeightMg[weightMg] = item.buybackPrice
  }
  const quote = {
    date: data.asOf,
    buybackPerGram: buybackByWeightMg[1000],
    buyPriceByWeightMg,
    buybackByWeightMg,
    source: 'feed',
    observedAt: now.toISOString(),
  }
  if (!isGoldBuybackQuote(quote) || quote.date > goldDateKey(now)) throw new Error('Invalid UBS buyback quote.')
  return quote
}

async function finishSync(db, market, day, quote) {
  await db.runTransaction(async (transaction) => {
    const state = (await transaction.get(market)).data()
    if (state?.lastAttemptOn !== day) return
    if (quote) transaction.set(market.collection('quotes').doc(quote.date), quote)
    transaction.set(market, { syncStatus: quote ? 'ready' : 'failed' }, { merge: true })
  })
}

export async function synchronizeGoldMarket(db, apiKey, now = new Date()) {
  const day = goldDateKey(now)
  const market = marketRef(db)
  const claimed = await db.runTransaction(async (transaction) => {
    const state = (await transaction.get(market)).data()
    if (state?.lastAttemptOn >= day) return false
    transaction.set(market, { lastAttemptOn: day, syncStatus: 'running' }, { merge: true })
    return true
  })
  if (!claimed) return null

  try {
    const quote = await fetchUbsQuote(apiKey, now)
    await finishSync(db, market, day, quote)
    return quote
  } catch (error) {
    await finishSync(db, market, day, null)
    throw error
  }
}
