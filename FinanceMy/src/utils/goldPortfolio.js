export const MAX_GOLD_WEIGHT_MG = 1_000_000
export const MAX_GOLD_QUANTITY = 1_000
export const MAX_GOLD_AMOUNT = 1_000_000_000_000
export const UBS_ARCHIVE_PAGE = 'https://gold.hafidznrg.my.id/data'

const gramFormatter = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 3 })
const jakartaDateFormatter = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Jakarta', year: 'numeric', month: '2-digit', day: '2-digit',
})

export function goldDateKey(date = new Date()) {
  return jakartaDateFormatter.format(date)
}

export function isGoldDateKey(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(value)
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function shiftGoldDateKey(date, days) {
  const shifted = new Date(date)
  shifted.setUTCDate(shifted.getUTCDate() + days)
  return shifted.toISOString().slice(0, 10)
}

export function parseGoldWeight(input) {
  const text = input.trim()
  if (!/^\d{1,4}(?:[.,]\d{1,3})?$/.test(text)) return null
  const milligrams = Math.round(Number(text.replace(',', '.')) * 1000)
  return milligrams > 0 && milligrams <= MAX_GOLD_WEIGHT_MG ? milligrams : null
}

export function formatGoldWeight(milligrams) {
  return `${gramFormatter.format(milligrams / 1000)} g`
}

export function isGoldPrice(value) {
  return Number.isSafeInteger(value) && value > 0 && value <= MAX_GOLD_AMOUNT
}

export function isGoldBuybackQuote(quote) {
  return isGoldDateKey(quote?.date) && isGoldPrice(quote.buybackPerGram)
}

export function goldBuybackWeights(prices) {
  const weights = new Set([1000])
  for (const { buybackByWeightMg } of prices) {
    for (const [key, price] of Object.entries(buybackByWeightMg ?? {})) {
      const weight = Number(key)
      if (Number.isInteger(weight) && weight > 0 && weight <= MAX_GOLD_WEIGHT_MG && isGoldPrice(price)) weights.add(weight)
    }
  }
  return [...weights].sort((left, right) => left - right)
}

export function goldBuybackHistory(prices, weight) {
  return prices.map((quote) => ({
    date: quote.date,
    value: weight === 1000 ? quote.buybackPerGram : quote.buybackByWeightMg?.[weight],
  })).filter((point) => isGoldPrice(point.value))
}

export function mergeGoldPrices(savedPrices, feedQuotes, today, archiveQuotes = []) {
  const prices = new Map([...archiveQuotes, ...savedPrices].filter((price) => isGoldBuybackQuote(price) && price.date <= today)
    .map((price) => [price.date, price]))
  for (const quote of feedQuotes) {
    if (!isGoldBuybackQuote(quote) || quote.date > today) continue
    const saved = prices.get(quote.date)
    if (!saved || saved.source === 'archive' || (saved.source !== 'manual' && saved.observedAt <= quote.observedAt)) {
      prices.set(quote.date, quote)
    }
  }
  return [...prices.values()].sort((left, right) => left.date.localeCompare(right.date))
}

export function goldPortfolio(holdings, quote, asOf = goldDateKey()) {
  const items = holdings.map((holding) => {
    const totalWeightMg = holding.weightMg * holding.quantity
    const usesManualPrice = holding.manualBuybackPerBar != null && isGoldDateKey(holding.manualBuybackDate) &&
      holding.manualBuybackDate <= asOf && (!quote || holding.manualBuybackDate >= quote.date)
    const pricePerBar = quote?.buybackByWeightMg?.[holding.weightMg]
    const usesDenominationPrice = !usesManualPrice && isGoldPrice(pricePerBar)
    let estimate = null
    let priceDate = null
    if (usesManualPrice) {
      estimate = holding.manualBuybackPerBar * holding.quantity
      priceDate = holding.manualBuybackDate
    } else if (quote) {
      estimate = usesDenominationPrice
        ? pricePerBar * holding.quantity
        : Math.round(totalWeightMg / 1000 * quote.buybackPerGram)
      priceDate = quote.date
    }
    return { ...holding, totalWeightMg, estimate, priceDate, usesManualPrice, usesDenominationPrice }
  })
  const totalWeightMg = items.reduce((sum, item) => sum + item.totalWeightMg, 0)
  const totalCost = items.every((item) => item.cost != null)
    ? items.reduce((sum, item) => sum + item.cost, 0) : null
  const estimate = items.every((item) => item.estimate != null)
    ? items.reduce((sum, item) => sum + item.estimate, 0) : null
  const profit = totalCost != null && estimate != null ? estimate - totalCost : null
  const oldestPriceDate = items.reduce((earliest, { priceDate }) => {
    return priceDate && (!earliest || priceDate < earliest) ? priceDate : earliest
  }, null)
  return { items, totalWeightMg, totalCost, estimate, profit, oldestPriceDate }
}

export function goldPortfolioHistory(holdings, prices, today) {
  const datedHoldings = holdings.map((holding) => {
    if (isGoldDateKey(holding.purchaseDate)) return { holding, date: holding.purchaseDate }
    const created = holding.createdAt?.toDate?.() ?? holding.createdAt
    const date = created instanceof Date && Number.isFinite(created.getTime()) ? goldDateKey(created) : today
    return { holding, date }
  })
  const pricesByDate = new Map(prices.map((quote) => [quote.date, quote]))
  const dates = new Set(pricesByDate.keys())
  for (const { holding, date } of datedHoldings) {
    const quotedOn = holding.manualBuybackDate
    if (holding.manualBuybackPerBar != null && isGoldDateKey(quotedOn) && quotedOn >= date && quotedOn <= today) {
      dates.add(quotedOn)
    }
  }

  let latestQuote = null
  const history = []
  for (const date of [...dates].sort()) {
    latestQuote = pricesByDate.get(date) || latestQuote
    const active = datedHoldings.filter((entry) => entry.date <= date).map((entry) => entry.holding)
    if (!active.length) continue
    const { estimate, totalCost } = goldPortfolio(active, latestQuote, date)
    if (estimate != null) history.push({ date, value: estimate, cost: totalCost })
  }
  return history
}
