import { useState } from 'react'
import { ExternalLink, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react'
import Modal from '../../components/common/Modal'
import AmountInput from '../../components/forms/AmountInput'
import { useFinance } from '../../context/FinanceContext'
import { formatDateKey } from '../../utils/formatters'
import { isGoldBuybackQuote } from '../../utils/goldPortfolio'

const sourceLabel = { manual: 'Catatan manual', feed: 'UBS via Zapi', archive: 'Arsip UBS Lifestyle', demo: 'Data demo' }

function UbsPriceForm({ price, today, onSave, onClose, busy }) {
  const [date, setDate] = useState(price?.date ?? today)
  const [amount, setAmount] = useState(String(price?.buybackPerGram ?? ''))
  const [error, setError] = useState('')

  const submit = (event) => {
    event.preventDefault()
    const quote = { date, buybackPerGram: Number(amount) }
    if (!isGoldBuybackQuote(quote) || date > today) {
      setError('Pilih tanggal harga dan isi nominal antara Rp1 dan Rp1 triliun.')
      return
    }
    setError('')
    onSave(quote)
  }

  return <form className="finance-form gold-form" onSubmit={submit}>
    <div className="form-grid">
      <label>Tanggal harga
        <input type="date" value={date} onChange={(event) => setDate(event.target.value)} max={today} required readOnly={!!price}/>
      </label>
      <label>Buyback UBS 1 g (Rp)
        <AmountInput autoFocus value={amount} onChange={setAmount} required placeholder="Harga dari UBS"/>
      </label>
    </div>
    <p className="gold-field-note">Gunakan kolom Harga Jual (Buyback) untuk keping 1 gram. Harga baru menggantikan catatan pada tanggal yang sama.</p>
    {error && <p className="form-feedback error" role="alert">{error}</p>}
    <div className="form-actions">
      <button type="button" className="secondary-btn" onClick={onClose} disabled={busy}>Batal</button>
      <button type="submit" className="primary-btn" disabled={busy}>{busy ? 'Menyimpan...' : 'Simpan harga'}</button>
    </div>
  </form>
}

export default function UbsPricePanel({ investment, amount }) {
  const { goldPricesLoading, goldPricesError, saveGoldPrice, removeGoldPrice } = useFinance()
  const { quote, prices, date, priceLoading, priceFeedConfigured, priceFeedError, archiveAvailable, archiveLoading, archiveError, refresh } = investment
  const [dialog, setDialog] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canManage = !goldPricesLoading && !goldPricesError
  const records = prices.filter((price) => price.source !== 'archive').reverse()

  const openDialog = (price = null, deleting = false) => {
    setDialog({ price, deleting })
    setError('')
  }
  const closeDialog = () => {
    if (!busy) setDialog(null)
  }
  const save = async (record) => {
    setError('')
    setBusy(true)
    try {
      if (dialog.deleting) await removeGoldPrice(dialog.price.date)
      else await saveGoldPrice(record)
      setDialog(null)
    } catch {
      setError('Perubahan harga gagal disimpan. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return <section className="card gold-price" aria-labelledby="gold-price-title">
    <div className="gold-price-main">
      <div>
        <h2 id="gold-price-title">Buyback UBS 1 gram</h2>
        <a href="https://ubslifestyle.com/harga-buyback-hari-ini/" target="_blank" rel="noreferrer">Harga resmi UBS Lifestyle <ExternalLink size={12} aria-hidden="true"/></a>
      </div>
      <div className="gold-current-price" aria-live="polite">
        {quote && <strong>{amount(quote.buybackPerGram)} <small>/ g</small></strong>}
        <span>{quote ? `${formatDateKey(quote.date)} · ${sourceLabel[quote.source]}` : priceLoading ? 'Memuat harga...' : 'Harga belum tercatat'}</span>
      </div>
      <div className="gold-price-actions">
        {(priceFeedConfigured || priceFeedError || archiveAvailable || archiveError) && <button className="secondary-btn gold-refresh" onClick={refresh}
          disabled={priceLoading || archiveLoading} aria-label="Muat ulang harga UBS tersimpan"><RefreshCw size={16}/></button>}
        <button className="secondary-btn" onClick={() => openDialog()} disabled={!canManage}><Plus size={16}/>Catat harga</button>
      </div>
    </div>
    {priceFeedError && <p className="gold-field-note" role="status">Pembaruan harga UBS belum berhasil.</p>}
    {priceFeedConfigured && !quote && !priceLoading && !priceFeedError && <p className="gold-field-note" role="status">Menunggu sinkronisasi otomatis pertama.</p>}
    {goldPricesError && <p className="gold-field-note" role="alert">Riwayat harga gagal dimuat. Muat ulang halaman untuk mencoba lagi.</p>}
    {records.length > 0 && <details className="gold-price-history">
      <summary>Harga tersimpan ({records.length})</summary>
      <ul>
        {records.map((record) => <li key={record.date}>
          <div><strong>{formatDateKey(record.date)}</strong><small>{sourceLabel[record.source]}</small></div>
          <span>{amount(record.buybackPerGram)}</span>
          {record.source === 'manual' && <div className="gold-holding-actions">
            <button className="icon-btn" onClick={() => openDialog(record)} aria-label={`Edit harga ${formatDateKey(record.date)}`}><Pencil size={16}/></button>
            <button className="icon-btn gold-remove" onClick={() => openDialog(record, true)} aria-label={`Hapus harga ${formatDateKey(record.date)}`}><Trash2 size={16}/></button>
          </div>}
        </li>)}
      </ul>
    </details>}
    {dialog && <Modal open onClose={closeDialog} title={dialog.deleting ? 'Hapus catatan harga?' : 'Catat buyback UBS'}>
      {dialog.deleting ? <div className="confirm-account-action">
        <p>Harga UBS 1 gram untuk {formatDateKey(dialog.price.date)} akan dihapus dari catatan.</p>
        <div className="form-actions">
          <button className="secondary-btn" onClick={closeDialog} disabled={busy}>Batal</button>
          <button className="danger-btn" onClick={() => save()} disabled={busy}>{busy ? 'Menghapus...' : 'Hapus harga'}</button>
        </div>
      </div> : <UbsPriceForm price={dialog.price} today={date} onSave={save} onClose={closeDialog} busy={busy}/>}
      {error && <p className="form-feedback error" role="alert">{error}</p>}
    </Modal>}
  </section>
}
