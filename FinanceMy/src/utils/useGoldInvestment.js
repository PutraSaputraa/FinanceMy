import { useAuth } from '../context/AuthContext'
import { useFinance } from '../context/FinanceContext'
import { goldDateKey, goldPortfolio, mergeGoldPrices } from './goldPortfolio'
import { useGoldBuyback } from './useGoldBuyback'

export function useGoldInvestment() {
  const { user } = useAuth()
  const { goldHoldings, goldPrices, goldPricesLoading, today } = useFinance()
  const {
    quotes: feedQuotes, configured, loading, error, refresh, archiveQuotes, archiveLoading, archiveError,
  } = useGoldBuyback(Boolean(user && !user.isDemo))
  const date = goldDateKey(today)
  const prices = mergeGoldPrices(goldPrices, feedQuotes, date, archiveQuotes)
  const quote = prices.at(-1) ?? null
  return {
    quote,
    prices,
    date,
    portfolio: goldPortfolio(goldHoldings, quote, date),
    purchasePriceBoards: [...feedQuotes, ...archiveQuotes],
    purchasePricesLoading: loading || archiveLoading,
    archiveAvailable: archiveQuotes.length > 0,
    archiveLoading,
    archiveError,
    priceFeedConfigured: configured,
    priceLoading: loading || goldPricesLoading || (!quote && archiveLoading),
    priceFeedError: error,
    refresh,
  }
}
