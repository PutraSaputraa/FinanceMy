const DEFAULT_MODEL = 'agnes-2-5-flash:free'
const DEFAULT_FALLBACK_MODEL = 'kenari-free'

function errorCode(payload) {
  const code = payload?.error?.code || payload?.error?.type || payload?.code || ''
  return typeof code === 'string' && /^[a-z0-9_-]{1,80}$/i.test(code) ? code : ''
}

class KenariError extends Error {
  constructor(message, code, status) {
    super(message)
    this.name = 'KenariError'
    this.code = code
    this.status = status
  }
}

function retryableStatus(status, code) {
  return status === undefined || [402, 404, 408, 429].includes(status) || status >= 500
    || (status === 400 && code === 'model_not_found')
    || (status === 403 && code === 'subscribers_only')
}

export async function kenariCompletion(messages, {
  apiKey = process.env.KENARI_API_KEY,
  model = process.env.KENARI_MODEL || DEFAULT_MODEL,
  fallbackModel = process.env.KENARI_FALLBACK_MODEL || DEFAULT_FALLBACK_MODEL,
  maxTokens = 300,
  plugins,
  reasoning,
  timeoutMs = 25_000,
  fetchImpl = fetch,
} = {}) {
  if (!apiKey) throw new Error('KENARI_API_KEY belum dikonfigurasi')

  const models = [...new Set([model, fallbackModel].map((value) => value?.trim()).filter(Boolean))]
  const deadline = Date.now() + timeoutMs
  let lastError = null

  for (const [index, candidate] of models.entries()) {
    const remainingMs = deadline - Date.now()
    if (remainingMs <= 0) break

    const hasFallback = index < models.length - 1
    // A slow primary must leave time for the fallback within the same deadline.
    const signal = AbortSignal.timeout(Math.max(1, Math.floor(remainingMs / (models.length - index))))
    try {
      const result = await fetchImpl('https://kenari.id/v1/chat/completions', {
        method: 'POST',
        headers: { authorization: `Bearer ${apiKey}`, 'content-type': 'application/json' },
        body: JSON.stringify({
          model: candidate,
          stream: false,
          temperature: 0,
          max_tokens: maxTokens,
          messages,
          ...(plugins ? { plugins } : {}),
          ...(reasoning ? { reasoning } : {}),
        }),
        signal,
      })

      if (!result.ok) {
        let code = ''
        try { code = errorCode(await result.json()) } catch { /* Error bodies may be plain text. */ }
        throw new KenariError(`Kenari HTTP ${result.status}${code ? ` (${code})` : ''}`, code, result.status)
      }

      const data = await result.json()
      const choice = data?.choices?.[0]
      if (choice?.finish_reason === 'content_filter') throw new KenariError('Respons Kenari dibatasi', 'content_filter', 400)
      if (choice?.finish_reason === 'length') throw new KenariError('Respons Kenari terpotong', 'incomplete_response')
      const content = choice?.message?.content
      if (typeof content !== 'string' || !content.trim()) throw new KenariError('Respons Kenari kosong', 'empty_response')
      return content
    } catch (error) {
      lastError = error instanceof KenariError ? error : signal.aborted
        ? new KenariError('Waktu pemrosesan Kenari habis', 'timeout')
        : new KenariError('Respons Kenari tidak dapat dibaca', 'connection_or_response_error')
      if (!hasFallback || !retryableStatus(lastError.status, lastError.code)) throw lastError
      console.warn('Kenari mencoba model cadangan.', { model: candidate, status: lastError.status, code: lastError.code })
    }
  }

  throw lastError || new Error('Waktu pemrosesan Kenari habis')
}
