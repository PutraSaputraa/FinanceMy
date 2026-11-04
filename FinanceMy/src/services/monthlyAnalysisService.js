import { auth } from '../firebase/config'

export async function requestMonthlyAnalysis(period, { generate = false, signal } = {}) {
  if (!auth.currentUser) throw new Error('Login ke akun FinanceMy untuk menggunakan analisis AI.')
  const token = await auth.currentUser.getIdToken()
  const response = await fetch(`/.netlify/functions/monthly-analysis${generate ? '' : `?period=${encodeURIComponent(period)}`}`, {
    method: generate ? 'POST' : 'GET',
    headers: { authorization: `Bearer ${token}`, ...(generate ? { 'content-type': 'application/json' } : {}) },
    ...(generate ? { body: JSON.stringify({ period }) } : {}),
    signal,
  })
  const result = await response.json().catch(() => null)
  if (!response.ok || !result || !['empty', 'missing', 'stale', 'ready'].includes(result.status)) {
    const error = new Error(result?.error || 'Analisis AI belum dapat dimuat. Pastikan layanan Netlify sudah tersedia, lalu coba lagi.')
    const retryAfter = response.headers.get('retry-after')
    const retryAt = Date.parse(result?.retryAt)
    const retryAfterAt = retryAfter === null ? NaN : /^\d+$/.test(retryAfter) ? Date.now() + Number(retryAfter) * 1000 : Date.parse(retryAfter)
    error.retryAt = Number.isFinite(retryAt) ? retryAt : retryAfterAt
    throw error
  }
  return result
}
