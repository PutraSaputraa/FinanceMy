import { useState } from 'react'
import { ArrowLeft, Coins, Pencil, Plus, Trash2 } from 'lucide-react'
import { Link } from 'react-router-dom'
import Modal from '../../components/common/Modal'
import PageTitle from '../../components/common/PageTitle'
import GoldHoldingForm from '../../components/forms/GoldHoldingForm'
import { useFinance } from '../../context/FinanceContext'
import { useTheme } from '../../context/ThemeContext'
import { formatCurrency, formatDateKey } from '../../utils/formatters'
import { formatGoldWeight } from '../../utils/goldPortfolio'
import { useGoldInvestment } from '../../utils/useGoldInvestment'
import UbsPricePanel from './UbsPricePanel'
import './investments.css'

function GoldStat({ label, value, note, tone = '' }) {
  return <div className="card gold-stat">
    <dt>{label}</dt>
    <dd className={tone}>{value}</dd>
    {note && <dd className="gold-stat-note">{note}</dd>}
  </div>
}

export default function GoldInvestmentPage() {
  const { goldHoldingsLoading, goldHoldingsError, saveGoldHolding, removeGoldHolding } = useFinance()
  const { hiddenAmounts } = useTheme()
  const investment = useGoldInvestment()
  const { portfolio, priceLoading } = investment
  const [dialog, setDialog] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const canManage = !goldHoldingsLoading && !goldHoldingsError
  const hasHoldings = portfolio.items.length > 0
  const valuesReady = canManage && hasHoldings
  const missingValue = '–'
  const amount = (value) => hiddenAmounts ? 'Rp ••••••••' : formatCurrency(value)
  const showAmount = (value) => valuesReady && value != null ? amount(value) : missingValue
  let estimateNote = 'Estimasi bruto sebelum potongan'
  if (goldHoldingsLoading) estimateNote = 'Memuat kepemilikan...'
  else if (goldHoldingsError) estimateNote = 'Data kepemilikan belum tersedia'
  else if (!hasHoldings) estimateNote = 'Tambahkan kepemilikan untuk melihat nilainya'
  else if (portfolio.estimate == null) estimateNote = priceLoading ? 'Memuat acuan harga...' : 'Catat harga buyback UBS untuk menilai emasmu'

  const openDialog = (type, holding = null) => {
    setError('')
    setDialog({ type, holding })
  }
  const closeDialog = () => {
    if (!busy) setDialog(null)
  }
  const save = async (record) => {
    setError('')
    setBusy(true)
    try {
      await saveGoldHolding(record, dialog.holding?.id)
      setDialog(null)
    } catch {
      setError('Catatan emas gagal disimpan. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }
  const remove = async () => {
    setError('')
    setBusy(true)
    try {
      await removeGoldHolding(dialog.holding.id)
      setDialog(null)
    } catch {
      setError('Catatan emas gagal dihapus. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="investment-page">
    <Link className="link-inline investment-back" to="/investasi"><ArrowLeft size={16} aria-hidden="true"/>Semua investasi</Link>
    <PageTitle title="Emas UBS" subtitle="Emas batangan fisik"
      action={<button className="primary-btn" onClick={() => openDialog('add')} disabled={!canManage}><Plus/>Tambah emas</button>}/>

    <section className="gold-overview" aria-label="Ringkasan investasi emas">
      <div className="gold-estimate">
        <div className="gold-estimate-heading"><span>Estimasi nilai jual</span><Coins size={22} aria-hidden="true"/></div>
        <strong>{showAmount(portfolio.estimate)}</strong>
        <p>{estimateNote}</p>
      </div>
      <dl className="gold-stats">
        <GoldStat label="Berat total" value={canManage ? formatGoldWeight(portfolio.totalWeightMg) : missingValue}
          note={canManage ? `${portfolio.items.length} catatan` : null}/>
        <GoldStat label="Total modal" value={showAmount(portfolio.totalCost)}
          note={valuesReady && portfolio.totalCost == null ? 'Lengkapi modal setiap catatan' : null}/>
        <GoldStat label="Untung/rugi estimasi" value={showAmount(portfolio.profit)}
          tone={portfolio.profit != null && !hiddenAmounts ? (portfolio.profit >= 0 ? 'gold-gain' : 'gold-loss') : ''}/>
      </dl>
    </section>

    <UbsPricePanel investment={investment} amount={amount}/>

    <section className="card gold-holdings" aria-labelledby="gold-holdings-title">
      <div className="section-head"><div><h2 id="gold-holdings-title">Kepemilikan</h2></div></div>
      {goldHoldingsLoading && <p className="gold-holdings-message" role="status">Memuat catatan emas...</p>}
      {goldHoldingsError && <p className="gold-holdings-message" role="alert">Catatan emas gagal dimuat. Muat ulang halaman untuk mencoba lagi.</p>}
      {canManage && (hasHoldings ? <ul className="gold-holding-list">
        {portfolio.items.map((item) => {
          const label = `emas UBS ${formatGoldWeight(item.weightMg)}`
          return <li key={item.id} className="gold-holding">
            <div className="gold-holding-name">
              <strong>UBS · {formatGoldWeight(item.weightMg)}</strong>
              <small>{item.quantity} keping{item.purchaseDate && ` · Dibeli ${formatDateKey(item.purchaseDate)}`}</small>
            </div>
            <div className="gold-holding-value"><small>Modal</small><strong>{item.cost != null ? amount(item.cost) : missingValue}</strong></div>
            <div className="gold-holding-value">
              <small>Estimasi nilai jual</small>
              <strong>{item.estimate != null ? amount(item.estimate) : missingValue}</strong>
              {item.priceDate && <small>{item.usesManualPrice || item.usesDenominationPrice ? 'Harga UBS per keping' : 'Acuan UBS 1 g'} · {formatDateKey(item.priceDate)}</small>}
            </div>
            <div className="gold-holding-actions">
              <button className="icon-btn" onClick={() => openDialog('edit', item)} aria-label={`Edit ${label}`}><Pencil size={16}/></button>
              <button className="icon-btn gold-remove" onClick={() => openDialog('delete', item)} aria-label={`Hapus ${label}`}><Trash2 size={16}/></button>
            </div>
          </li>
        })}
      </ul> : <div className="empty-state gold-empty"><Coins aria-hidden="true"/><h3>Belum ada emas tercatat</h3><p>Mulai dengan memasukkan berat, jumlah keping, dan modal pembelianmu.</p></div>)}
    </section>

    {dialog && <Modal open onClose={closeDialog} title={dialog.type === 'delete' ? 'Hapus catatan emas?' : dialog.type === 'edit' ? 'Edit catatan emas' : 'Tambah emas UBS'}>
      {dialog.type === 'delete' ? <div className="confirm-account-action">
        <p>Catatan {dialog.holding.quantity} keping UBS {formatGoldWeight(dialog.holding.weightMg)} akan dihapus dari portofoliomu.</p>
        {error && <p className="form-feedback error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="secondary-btn" onClick={closeDialog} disabled={busy}>Batal</button>
          <button className="danger-btn" onClick={remove} disabled={busy}>{busy ? 'Menghapus...' : 'Hapus catatan'}</button>
        </div>
      </div> : <GoldHoldingForm holding={dialog.holding} onSave={save} onClose={closeDialog} busy={busy} error={error}/>}
    </Modal>}
  </div>
}
