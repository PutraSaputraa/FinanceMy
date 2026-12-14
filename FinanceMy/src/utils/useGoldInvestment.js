import { useEffect } from 'react'
import { useAuth } from '../context/AuthContext'
import { useFinance } from '../context/FinanceContext'
import { rememberGoldPrice } from '../services/financeService'
import { goldDateKey, goldPortfolio, mergeGoldPrices } from './goldPortfolio'
import { useGoldBuyback } from './useGoldBuyback'

export function useGoldInvestment() {
  const { user } = useAuth()
  const { goldHoldings, goldPrices, goldPricesLoading, goldPricesError, today } = useFinance()
  const { quote: liveQuote, configured, loading, error, refresh } = useGoldBuyback(Boolean(user && !user.isDemo))
  const date = goldDateKey(today)
  const owner = user && !user.isDemo ? user.uid : null
  const saved = goldPrices.find((price) => price.date === liveQuote?.date)
  const needsSave = Boolean(liveQuote && liveQuote.date <= date && !goldPricesLoading && !goldPricesError &&
    saved?.source !== 'manual' && (!saved || saved.observedAt < liveQuote.observedAt))

  useEffect(() => {
    if (owner && needsSave) rememberGoldPrice(owner, liveQuote).catch(() => {})
  }, [owner, liveQuote, needsSave])

  const prices = mergeGoldPrices(goldPrices, liveQuote, date)
  const quote = prices.at(-1) ?? null
  return {
    quote,
    prices,
    date,
    portfolio: goldPortfolio(goldHoldings, quote, date),
    priceFeedConfigured: configured,
    priceLoading: loading || goldPricesLoading,
    priceFeedError: error,
    refresh,
  }
}
