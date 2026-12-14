import { useEffect, useState } from 'react'
import { isGoldBuybackQuote } from './goldPortfolio'

export function useGoldBuyback(enabled = true) {
  const [request, setRequest] = useState(0)
  const [result, setResult] = useState({ request: -1, quote: null, configured: false, error: false })

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()

    async function load() {
      try {
        const response = await fetch('/.netlify/functions/gold-buyback', {
          cache: request ? 'no-cache' : 'default',
          signal: controller.signal,
        })
        const { configured, quote } = await response.json()
        if (controller.signal.aborted) return
        if (configured === false && response.ok) {
          setResult({ request, quote: null, configured: false, error: false })
        } else if (response.ok && isGoldBuybackQuote(quote) && quote.source === 'feed' &&
            typeof quote.observedAt === 'string' && Number.isFinite(Date.parse(quote.observedAt))) {
          setResult({ request, quote, configured: true, error: false })
        } else {
          setResult((previous) => ({ ...previous, request, configured: configured === true, error: true }))
        }
      } catch {
        if (!controller.signal.aborted) setResult((previous) => ({ ...previous, request, error: true }))
      }
    }

    load()
    return () => controller.abort()
  }, [enabled, request])

  return {
    quote: result.quote,
    configured: result.configured,
    loading: enabled && result.request !== request,
    error: result.error && result.request === request,
    refresh: () => setRequest((current) => current + 1),
  }
}
