import { useAuth } from '../context/AuthContext'
import { useFinance } from '../context/FinanceContext'
import { goldDateKey, goldPortfolio, mergeGoldPrices } from './goldPortfolio'
import { useGoldBuyback } from './useGoldBuyback'

export function useGoldInvestment() {
  const { user } = useAuth()
  const { goldHoldings, goldPrices, goldPricesLoading, today } = useFinance()
  const { quotes: feedQuotes, configured, loading, error, refresh } = useGoldBuyback(Boolean(user && !user.isDemo))
  const date = goldDateKey(today)
  const prices = mergeGoldPrices(goldPrices, feedQuotes, date)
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
