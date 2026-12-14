import { useEffect, useState } from 'react'
import { isGoldBuybackQuote, isGoldDateKey } from './goldPortfolio'

export function useGoldBuyback(enabled = true) {
  const [request, setRequest] = useState(0)
  const [result, setResult] = useState({ request: -1, quotes: [], configured: false, error: false })
  const [archive, setArchive] = useState({ request: -1, quotes: [], error: false })

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    const options = { cache: request ? 'no-cache' : 'default', signal: controller.signal }

    async function load() {
      try {
        const response = await fetch('/.netlify/functions/gold-buyback', options)
        const { configured, quote, quotes, syncStatus } = await response.json()
        if (controller.signal.aborted) return
        if (response.ok && typeof configured === 'boolean') {
          const prices = configured ? (Array.isArray(quotes) ? quotes : [quote]).filter(isGoldBuybackQuote) : []
          setResult({ request, quotes: prices, configured, error: syncStatus === 'failed' })
        } else {
          setResult((previous) => ({ ...previous, request, configured: configured === true, error: true }))
        }
      } catch {
        if (!controller.signal.aborted) setResult((previous) => ({ ...previous, request, error: true }))
      }
    }

    async function loadArchive() {
      try {
        const response = await fetch('/.netlify/functions/gold-history', options)
        if (!response.ok) throw new Error('Arsip harga gagal dimuat.')
        const { quotes } = await response.json()
        if (!Array.isArray(quotes)) throw new Error('Format arsip harga tidak valid.')
        if (!controller.signal.aborted) setArchive({ request, quotes: quotes.filter((quote) => isGoldDateKey(quote?.date)), error: false })
      } catch {
        if (!controller.signal.aborted) setArchive((previous) => ({ ...previous, request, error: true }))
      }
    }

    load()
    loadArchive()
    return () => controller.abort()
  }, [enabled, request])

  return {
    quotes: enabled ? result.quotes : [],
    configured: enabled && result.configured,
    loading: enabled && result.request !== request,
    error: enabled && result.error && result.request === request,
    archiveQuotes: enabled ? archive.quotes : [],
    archiveLoading: enabled && archive.request !== request,
    archiveError: enabled && archive.error && archive.request === request,
    refresh: () => setRequest((current) => current + 1),
  }
}
