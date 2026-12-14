import { useState } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { Link } from 'react-router-dom'
import AmountInput from './AmountInput'
import { formatCurrency, formatDateKey } from '../../utils/formatters'
import {
  goldDateKey, isGoldDateKey, MAX_GOLD_AMOUNT, MAX_GOLD_QUANTITY, parseGoldWeight, UBS_ARCHIVE_PAGE,
} from '../../utils/goldPortfolio'
import { goldPurchaseReference } from '../../utils/goldPurchase'

const validAmount = (value, min) => {
  const amount = Number(value)
  return value === '' || (Number.isSafeInteger(amount) && amount >= min && amount <= MAX_GOLD_AMOUNT)
}

export default function GoldHoldingForm({ holding, accounts, priceBoards, pricesLoading, onSave, onClose, busy, error }) {
  const today = goldDateKey()
  const [autoPrice, setAutoPrice] = useState(false)
  const recordsPayment = !holding || Boolean(holding.purchaseAccountId)
  const paymentAccounts = accounts.filter((account) => account.isActive !== false || account.id === holding?.purchaseAccountId)
  const { control, register, handleSubmit, clearErrors, formState: { errors } } = useForm({
    defaultValues: {
      weight: holding ? String(holding.weightMg / 1000).replace('.', ',') : '',
      quantity: holding?.quantity ?? 1,
      cost: String(holding?.cost ?? ''),
      purchaseDate: holding ? holding.purchaseDate ?? '' : today,
      purchaseAccountId: holding?.purchaseAccountId ?? '',
      manualBuybackPerBar: String(holding?.manualBuybackPerBar ?? ''),
      manualBuybackDate: holding?.manualBuybackDate ?? today,
    },
  })
  const [weight, quantity, purchaseDate, manualPrice] = useWatch({
    control, name: ['weight', 'quantity', 'purchaseDate', 'manualBuybackPerBar'],
  })
  const validDate = (value) => (isGoldDateKey(value) && value <= today) || 'Pilih tanggal yang valid.'
  const reference = autoPrice ? goldPurchaseReference(priceBoards, purchaseDate, parseGoldWeight(weight), Number(quantity)) : null

  const submit = (values) => {
    const weightMg = parseGoldWeight(values.weight)
    const count = Number(values.quantity)
    const cost = values.cost === '' ? null : Number(values.cost)
    const autoTotal = autoPrice ? goldPurchaseReference(priceBoards, values.purchaseDate, weightMg, count)?.total : null
    if (autoPrice && autoTotal == null) return
    return onSave({
      weightMg,
      quantity: count,
      cost: autoTotal ?? cost,
      purchaseDate: values.purchaseDate || null,
      ...(recordsPayment && { purchaseAccountId: values.purchaseAccountId }),
      manualBuybackPerBar: values.manualBuybackPerBar === '' ? null : Number(values.manualBuybackPerBar),
      manualBuybackDate: values.manualBuybackPerBar === '' ? null : values.manualBuybackDate,
    })
  }

  return <form className="finance-form gold-form" onSubmit={handleSubmit(submit)} noValidate>
    <div className="form-grid">
      <label>Berat per keping (gram)
        <input autoFocus inputMode="decimal" placeholder="Misalnya 0,5" aria-invalid={!!errors.weight}
          {...register('weight', { validate: (value) => parseGoldWeight(value) != null || 'Isi berat 0,001 sampai 1.000 gram dengan maksimal tiga angka desimal.' })}/>
        {errors.weight && <small className="field-error">{errors.weight.message}</small>}
      </label>
      <label>Jumlah keping
        <input type="number" inputMode="numeric" min="1" max={MAX_GOLD_QUANTITY} step="1" aria-invalid={!!errors.quantity}
          {...register('quantity', { validate: (value) => {
            const quantity = Number(value)
            return (Number.isInteger(quantity) && quantity >= 1 && quantity <= MAX_GOLD_QUANTITY) || 'Isi 1 sampai 1.000 keping.'
          } })}/>
        {errors.quantity && <small className="field-error">{errors.quantity.message}</small>}
      </label>
      <label>Total harga beli (Rp)
        <Controller name="cost" control={control} rules={{
          required: recordsPayment && !autoPrice ? 'Isi total harga beli.' : false,
          validate: (value) => autoPrice || validAmount(value, recordsPayment ? 1 : 0)
            || (recordsPayment ? 'Isi total harga beli antara Rp1 dan Rp1 triliun.' : 'Total harga beli maksimal Rp1 triliun.'),
        }} render={({ field }) => <AmountInput {...field} value={autoPrice ? String(reference?.total ?? '') : field.value}
          readOnly={autoPrice} placeholder={recordsPayment ? '0' : 'Opsional'} aria-invalid={!!errors.cost}/>}/>
        <small className={errors.cost ? 'field-error' : 'gold-field-note'}>{errors.cost?.message || (autoPrice ? 'Harga acuan UBS untuk semua keping.' : 'Jumlah yang kamu bayar untuk semua keping ini.')}</small>
      </label>
      <label>Tanggal beli
        <input type="date" max={today} aria-invalid={!!errors.purchaseDate}
          {...register('purchaseDate', { validate: (value) => (!recordsPayment && value === '') || validDate(value) })}/>
        {errors.purchaseDate && <small className="field-error">{errors.purchaseDate.message}</small>}
      </label>
    </div>
    <div className="gold-auto-price">
      <button className="gold-price-switch" type="button" role="switch" aria-checked={autoPrice}
        aria-describedby="gold-auto-price-note" disabled={busy} onClick={() => {
          clearErrors('cost')
          setAutoPrice(!autoPrice)
        }}>
        <span aria-hidden="true"/>Isi otomatis dari harga UBS
      </button>
      <p className="gold-field-note" id="gold-auto-price-note" role="status">
        {!autoPrice ? 'Gunakan harga acuan sesuai tanggal beli dan berat per keping.' : reference
          ? <>{formatCurrency(reference.unitPrice)} per keping pada {formatDateKey(purchaseDate)}{' · '}
            {reference.source === 'archive' ? <a href={UBS_ARCHIVE_PAGE} target="_blank" rel="noreferrer">Arsip UBS Lifestyle via Momen Emas</a> : 'UBS via Zapi'}</>
          : pricesLoading ? 'Memuat harga UBS...' : 'Harga acuan belum tersedia untuk tanggal dan berat ini. Matikan isian otomatis untuk memasukkan harga sendiri.'}
      </p>
    </div>
    {recordsPayment && <div className="gold-payment-fields">
      <label>Akun pembayaran
        <select aria-invalid={!!errors.purchaseAccountId}
          {...register('purchaseAccountId', { validate: (id) => paymentAccounts.some((account) => account.id === id) || 'Pilih akun pembayaran.' })}>
          <option value="" disabled>Pilih akun pembayaran</option>
          {paymentAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}{account.isActive === false ? ' (nonaktif)' : ''}</option>)}
        </select>
        {errors.purchaseAccountId && <small className="field-error">{errors.purchaseAccountId.message}</small>}
      </label>
      <p className="gold-field-note">{paymentAccounts.length === 0
        ? <><Link to="/akun">Tambah akun</Link> untuk mencatat pembayaran.</>
        : holding ? 'Perubahan harga beli atau akun akan menyesuaikan saldo pembayaran.' : 'Harga beli akan mengurangi saldo akun dan masuk ke riwayat transaksi.'}</p>
    </div>}
    <div className="gold-manual-fields">
      <div className="form-grid">
        <label>Buyback manual per keping (Rp)
          <Controller name="manualBuybackPerBar" control={control}
            rules={{ validate: (value) => validAmount(value, 1) || 'Isi harga buyback antara Rp1 dan Rp1 triliun.' }}
            render={({ field }) => <AmountInput {...field} placeholder="Opsional" aria-invalid={!!errors.manualBuybackPerBar}/>}/>
          {errors.manualBuybackPerBar && <small className="field-error">{errors.manualBuybackPerBar.message}</small>}
        </label>
        {manualPrice && <label>Tanggal harga buyback
          <input type="date" max={today} aria-invalid={!!errors.manualBuybackDate}
            {...register('manualBuybackDate', { validate: validDate })}/>
          {errors.manualBuybackDate && <small className="field-error">{errors.manualBuybackDate.message}</small>}
        </label>}
      </div>
      <p className="gold-field-note">Estimasi nilai jual mengikuti buyback UBS terbaru. Isi harga manual jika kamu memiliki acuan khusus untuk keping ini. <a href="https://ubslifestyle.com/harga-buyback-hari-ini/" target="_blank" rel="noreferrer">Lihat harga UBS Lifestyle</a></p>
    </div>
    {error && <p className="form-feedback error" role="alert">{error}</p>}
    <div className="form-actions">
      <button type="button" className="secondary-btn" disabled={busy} onClick={onClose}>Batal</button>
      <button type="submit" className="primary-btn" disabled={busy || (autoPrice && !reference) || (recordsPayment && paymentAccounts.length === 0)}>{busy ? 'Menyimpan...' : recordsPayment ? 'Simpan pembelian' : 'Simpan emas'}</button>
    </div>
  </form>
}
