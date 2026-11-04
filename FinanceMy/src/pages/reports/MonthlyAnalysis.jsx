import { useEffect, useRef, useState } from 'react'
import { Sparkles } from 'lucide-react'
import { useAuth } from '../../context/AuthContext'
import { useFinance } from '../../context/FinanceContext'
import { requestMonthlyAnalysis } from '../../services/monthlyAnalysisService'
import { monthlyAnalysisData } from '../../utils/monthlyAnalysisData'

export default function MonthlyAnalysis({ period, hiddenAmounts }) {
  const { user } = useAuth()
  const { transactions } = useFinance()
  const source = JSON.stringify(monthlyAnalysisData(transactions, period))
  const identity = `${user?.uid}:${source}`
  const [state, setState] = useState({ status: 'loading' })
  const activeRequest = useRef(null)
  const currentIdentity = useRef(identity)
  const isDemo = Boolean(user?.isDemo)

  useEffect(() => {
    currentIdentity.current = identity
    const controller = new AbortController()
    activeRequest.current?.abort()
    activeRequest.current = controller
    if (!isDemo && !hiddenAmounts) {
      requestMonthlyAnalysis(period, { signal: controller.signal }).then((result) => {
        if (!controller.signal.aborted) setState({ ...result, identity })
      }).catch((error) => {
        if (!controller.signal.aborted) setState({ status: 'error', error: error.message, identity })
      })
    }
    return () => { controller.abort(); activeRequest.current?.abort() }
  }, [identity, isDemo, period, hiddenAmounts])

  const generate = async () => {
    if (isDemo || hiddenAmounts) return
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setState({ status: 'generating', identity })
    try {
      const result = await requestMonthlyAnalysis(period, { generate: true, signal: controller.signal })
      if (!controller.signal.aborted && currentIdentity.current === identity) setState({ ...result, identity })
    } catch (error) {
      if (!controller.signal.aborted && currentIdentity.current === identity) setState({ status: 'error', error: error.message, identity })
    }
  }
  const result = state.identity === identity ? state : { status: 'loading' }
  const busy = ['loading', 'generating'].includes(result.status)
  return <section className="monthly-ai" aria-labelledby="monthly-ai-title">
    <div className="monthly-ai-heading"><Sparkles size={19}/><div><h3 id="monthly-ai-title">Analisis AI Myoui</h3><p>Penjelasan dan langkah praktis dari Kenari, langsung di web tanpa WhatsApp.</p></div></div>
    {hiddenAmounts ? <p className="monthly-ai-status">Tampilkan nominal untuk membaca atau membuat analisis AI.</p> : isDemo ? <p className="monthly-ai-status">Mode demo tidak memanggil AI. Login dengan akun FinanceMy untuk menganalisis laporanmu.</p> : <>
      <div aria-live="polite" aria-busy={busy}>
        {busy && <p className="monthly-ai-status">{result.status === 'generating' ? 'Myoui sedang menganalisis laporanmu…' : 'Memeriksa analisis tersimpan…'}</p>}
        {result.status === 'missing' && <p className="monthly-ai-status">Belum ada analisis AI untuk bulan ini.</p>}
        {result.status === 'empty' && <p className="monthly-ai-status">Belum ada transaksi arus kas pada bulan ini. Analisis tersedia setelah ada data.</p>}
        {result.status === 'stale' && <p className="monthly-ai-status">Data laporan berubah. Perbarui analisis agar sesuai dengan transaksi terbaru.</p>}
        {result.status === 'error' && <p className="monthly-ai-error" role="alert">{result.error}</p>}
        {result.status === 'ready' && <><p className="monthly-ai-result">{result.text}</p><p className="monthly-ai-status">Dibuat {new Date(result.generatedAt).toLocaleString('id-ID', { timeZone: 'Asia/Jakarta', dateStyle: 'medium', timeStyle: 'short' })} WIB · Hasil tersimpan</p></>}
      </div>
      {!['ready', 'empty'].includes(result.status) && <button className="primary-btn" onClick={generate} disabled={busy}><Sparkles size={16}/>{result.status === 'generating' ? 'Menganalisis…' : result.status === 'stale' ? 'Perbarui analisis AI' : result.status === 'error' ? 'Coba analisis lagi' : 'Analisis dengan AI'}</button>}
      <p className="monthly-ai-privacy">Saat kamu meminta analisis, ringkasan angka dan kategori bulan ini serta bulan pembanding dikirim ke Kenari. Nama akun, judul, dan catatan transaksi tidak dikirim. Maksimal 5 analisis per hari, dengan jeda 60 detik; hasil tersimpan digunakan kembali.</p>
      <p className="monthly-ai-disclaimer">Analisis AI dapat keliru dan hanya berdasarkan transaksi tercatat, bukan nasihat keuangan profesional. Periksa kembali dengan ringkasan angka di atas.</p>
    </>}
  </section>
}
