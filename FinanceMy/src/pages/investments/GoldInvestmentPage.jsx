import { useState } from 'react'
import { ArrowLeft, ArrowRight, Coins, Pencil, Plus, Trash2 } from 'lucide-react'
import { Link, useSearchParams } from 'react-router-dom'
import Modal from '../../components/common/Modal'
import PageTitle from '../../components/common/PageTitle'
import GoldHoldingForm from '../../components/forms/GoldHoldingForm'
import { useFinance } from '../../context/FinanceContext'
import { useTheme } from '../../context/ThemeContext'
import { formatCurrency, formatDateKey } from '../../utils/formatters'
import { formatGoldWeight } from '../../utils/goldPortfolio'
import { GOLD_PURCHASE_CATEGORY } from '../../utils/goldPurchase'
import { useGoldInvestment } from '../../utils/useGoldInvestment'
import GoldTrend from './GoldTrend'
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
  const { accounts, goldHoldingsLoading, goldHoldingsError, saveGoldHolding, removeGoldHolding } = useFinance()
  const { hiddenAmounts } = useTheme()
  const investment = useGoldInvestment()
  const { portfolio, priceLoading } = investment
  const [params, setParams] = useSearchParams()
  const [localDialog, setLocalDialog] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const editId = params.get('edit')
  const linkedHolding = portfolio.items.find(({ id }) => id === editId)
  const dialog = localDialog ?? (linkedHolding ? { type: 'edit', id: linkedHolding.id, holding: linkedHolding } : null)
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
    setLocalDialog({ type, holding, id: holding?.id ?? crypto.randomUUID() })
  }
  const dismissDialog = () => {
    setLocalDialog(null)
    setError('')
    if (editId) {
      const next = new URLSearchParams(params)
      next.delete('edit')
      setParams(next, { replace: true })
    }
  }
  const closeDialog = () => {
    if (!busy) dismissDialog()
  }
  const persist = async (record) => {
    if (busy || !dialog) return
    const deleting = dialog.type === 'delete'
    setError('')
    setBusy(true)
    try {
      if (deleting) await removeGoldHolding(dialog.id)
      else await saveGoldHolding(record, dialog.id, dialog.type === 'add')
      dismissDialog()
    } catch (failure) {
      const fallback = deleting ? 'Catatan emas gagal dihapus. Coba lagi.' : 'Catatan emas gagal disimpan. Coba lagi.'
      setError(failure.code ? fallback : failure.message || fallback)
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
      <div className="section-head">
        <div><h2 id="gold-holdings-title">Kepemilikan</h2></div>
        {portfolio.items.some((item) => item.purchaseAccountId) && <Link className="link-inline"
          to={`/transaksi?${new URLSearchParams({ category: GOLD_PURCHASE_CATEGORY })}`}>Riwayat pembelian <ArrowRight size={16} aria-hidden="true"/></Link>}
      </div>
      {goldHoldingsLoading && <p className="gold-holdings-message" role="status">Memuat catatan emas...</p>}
      {goldHoldingsError && <p className="gold-holdings-message" role="alert">Catatan emas gagal dimuat. Muat ulang halaman untuk mencoba lagi.</p>}
      {canManage && (hasHoldings ? <ul className="gold-holding-list">
        {portfolio.items.map((item) => {
          const label = `emas UBS ${formatGoldWeight(item.weightMg)}`
          const paymentAccount = accounts.find((account) => account.id === item.purchaseAccountId)
          return <li key={item.id} className="gold-holding">
            <div className="gold-holding-name">
              <strong>UBS · {formatGoldWeight(item.weightMg)}</strong>
              <small>{item.quantity} keping{item.purchaseDate && ` · Dibeli ${formatDateKey(item.purchaseDate)}`}</small>
              {paymentAccount && <small>Dibayar dari {paymentAccount.name}</small>}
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
      </ul> : <div className="empty-state gold-empty"><Coins aria-hidden="true"/><h3>Belum ada emas tercatat</h3><p>Catat berat, harga beli, dan akun pembayaran pembelian pertamamu.</p></div>)}
    </section>

    <section className="card gold-market-card" aria-labelledby="gold-market-title">
      <h2 id="gold-market-title">Grafik buyback UBS</h2>
      <GoldTrend investment={investment} marketOnly/>
    </section>

    {dialog && <Modal open onClose={closeDialog} title={dialog.type === 'delete' ? 'Hapus catatan emas?' : dialog.type === 'edit' ? 'Edit catatan emas' : 'Tambah emas UBS'}>
      {dialog.type === 'delete' ? <div className="confirm-account-action">
        <p>Catatan {dialog.holding.quantity} keping UBS {formatGoldWeight(dialog.holding.weightMg)} akan dihapus dari portofoliomu.</p>
        {dialog.holding.purchaseAccountId && <p>Transaksi pembelian ikut terhapus dan {amount(dialog.holding.cost)} dikembalikan ke saldo akun pembayaran.</p>}
        {error && <p className="form-feedback error" role="alert">{error}</p>}
        <div className="form-actions">
          <button className="secondary-btn" onClick={closeDialog} disabled={busy}>Batal</button>
          <button className="danger-btn" onClick={() => persist(null)} disabled={busy}>{busy ? 'Menghapus...' : 'Hapus catatan'}</button>
        </div>
      </div> : <GoldHoldingForm key={dialog.id} holding={dialog.holding} accounts={accounts}
        priceBoards={investment.purchasePriceBoards} pricesLoading={investment.purchasePricesLoading}
        onSave={persist} onClose={closeDialog} busy={busy} error={error}/>}
    </Modal>}
  </div>
}
