import { useEffect, useState } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { format } from 'date-fns'
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight } from 'lucide-react'
import { useFinance } from '../../context/FinanceContext'
import { budgetIdForTransaction, budgetsForDate } from '../../utils/budgets'
import { categoryNames } from '../../utils/taxonomy'
import AmountInput from './AmountInput'
import '../../pages/settings/category-settings.css'

export default function TransactionForm({ onDone, transaction }) {
  const [type, setType] = useState(transaction?.type || 'expense')
  const [submitError, setSubmitError] = useState('')
  const { accounts, budgetRecords, categories, tags, addDemoTransaction, editTransaction } = useFinance()
  const incomeCategories = categoryNames(categories, 'income')
  const expenseCategories = categoryNames(categories, 'expense')
  const [selectedTags, setSelectedTags] = useState(transaction?.tags || [])
  const availableTags = [...new Set([...tags.filter((tag) => tag.isActive !== false).map((tag) => tag.name), ...selectedTags])]
  const transactionTime = transaction?.transactionDate?.toDate?.() || (transaction?.transactionDate instanceof Date ? transaction.transactionDate : null)
  const sourceId = transaction?.accountId || accounts.find((account) => account.name === transaction?.account)?.id
  const destinationId = transaction?.destinationAccountId || accounts.find((account) => account.name === transaction?.destinationAccount)?.id
  const availableAccounts = accounts.filter((account) => account.isActive !== false || account.id === sourceId || account.id === destinationId)
  const initialDate = transaction?.date || format(new Date(), 'yyyy-MM-dd')
  const initialBudgets = budgetsForDate(budgetRecords, new Date(`${initialDate}T12:00`))
  const { register, handleSubmit, setValue, watch, control, formState: { errors, isSubmitting } } = useForm({
    defaultValues: {
      title: transaction?.title || '',
      amount: transaction?.amount || '',
      accountId: sourceId || availableAccounts[0]?.id || '',
      destinationAccountId: destinationId || '',
      category: transaction?.category || transaction?.categoryName || (type === 'income' ? incomeCategories[0] : expenseCategories[0]),
      budgetId: transaction ? budgetIdForTransaction(transaction, initialBudgets) || '' : '',
      date: initialDate,
      time: transaction?.time || (transactionTime ? format(transactionTime, 'HH:mm') : format(new Date(), 'HH:mm')),
      needType: transaction?.needType || 'kebutuhan',
      adminFee: transaction?.adminFee || 0,
      note: transaction?.note || '',
    },
  })
  const source = watch('accountId')
  const transactionDate = watch('date')
  const chosenBudgetId = watch('budgetId')
  const availableBudgets = budgetsForDate(budgetRecords, new Date(`${transactionDate}T12:00`))
  useEffect(() => {
    if (chosenBudgetId && !availableBudgets.some((budget) => budget.id === chosenBudgetId)) setValue('budgetId', '')
  }, [availableBudgets, chosenBudgetId, setValue])
  const categoryOptions = categoryNames(categories, type, transaction?.type === type ? transaction?.category || transaction?.categoryName : '')
  const selectedCategory = watch('category')
  useEffect(() => {
    if (type !== 'transfer' && categoryOptions.length && !categoryOptions.includes(selectedCategory)) setValue('category', categoryOptions[0])
  }, [type, categoryOptions, selectedCategory, setValue])
  const changeType = (nextType) => {
    setType(nextType)
    if (nextType !== 'transfer') setValue('category', nextType === 'income' ? incomeCategories[0] : expenseCategories[0])
    if (nextType !== 'expense' && nextType !== 'refund') setValue('budgetId', '')
  }

  const submit = async (values) => {
    setSubmitError('')
    const destinationName = accounts.find((account) => account.id === values.destinationAccountId)?.name
    const record = {
      ...values,
      type,
      tags: selectedTags,
      title: type === 'transfer' ? `Transfer ke ${destinationName}` : values.title.trim(),
      category: type === 'transfer' ? 'Transfer' : values.category,
      destinationAccountId: type === 'transfer' ? values.destinationAccountId : null,
      adminFee: type === 'transfer' ? values.adminFee : 0,
    }
    try {
      if (transaction) await editTransaction(transaction.id, record)
      else await addDemoTransaction(record)
      onDone()
    } catch (error) {
      setSubmitError(error.message || 'Transaksi gagal disimpan. Coba lagi.')
    }
  }

  return <form className="finance-form" onSubmit={handleSubmit(submit)}>
    <div className="type-tabs"><button type="button" className={type === 'expense' ? 'active expense' : ''} onClick={() => changeType('expense')}><ArrowUpRight/>Pengeluaran</button><button type="button" className={type === 'income' ? 'active income' : ''} onClick={() => changeType('income')}><ArrowDownLeft/>Pemasukan</button><button type="button" className={type === 'transfer' ? 'active transfer' : ''} onClick={() => changeType('transfer')}><ArrowLeftRight/>Transfer</button>{transaction?.type === 'refund' && <button type="button" className={type === 'refund' ? 'active income' : ''} onClick={() => changeType('refund')}><ArrowDownLeft/>Refund</button>}</div>
    {type !== 'transfer' && <label className="full">Nama {type === 'income' ? 'pemasukan' : type === 'refund' ? 'refund' : 'pengeluaran'}<input autoFocus placeholder={type === 'income' ? 'Contoh: Gaji bulanan' : 'Contoh: Makan siang'} {...register('title', { validate: (value) => type === 'transfer' || Boolean(value?.trim()) || 'Nama transaksi wajib diisi.' })}/>{errors.title && <small className="field-error">{errors.title.message}</small>}</label>}
    <label className={type === 'transfer' ? 'full' : ''}>Nominal (Rp)<Controller name="amount" control={control} rules={{ required: 'Nominal wajib diisi.', validate: (value) => Number(value) > 0 || 'Nominal harus lebih dari nol.' }} render={({ field }) => <AmountInput {...field} placeholder="0"/>}/>{errors.amount && <small className="field-error">{errors.amount.message}</small>}</label>
    <div className="form-grid">
      <label>{type === 'income' || type === 'refund' ? 'Akun tujuan' : 'Akun pembayaran'}<select {...register('accountId', { required: 'Pilih akun.' })}>{availableAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}{account.isActive === false ? ' (nonaktif)' : ''}</option>)}</select>{errors.accountId && <small className="field-error">{errors.accountId.message}</small>}</label>
      {type === 'transfer' && <label>Akun tujuan<select {...register('destinationAccountId', { validate: (value) => Boolean(value) && value !== source || 'Pilih akun tujuan yang berbeda.' })}><option value="">Pilih akun</option>{availableAccounts.map((account) => <option key={account.id} value={account.id}>{account.name}{account.isActive === false ? ' (nonaktif)' : ''}</option>)}</select>{errors.destinationAccountId && <small className="field-error">{errors.destinationAccountId.message}</small>}</label>}
      {type !== 'transfer' && <label>Kategori<select {...register('category', { required: 'Pilih kategori.' })}>{categoryOptions.map((item) => <option key={item}>{item}</option>)}</select>{errors.category && <small className="field-error">{errors.category.message}</small>}</label>}
      {(type === 'expense' || type === 'refund') && availableBudgets.length > 0 && <label>Budget (opsional)<select {...register('budgetId')}><option value="">Tanpa budget</option>{availableBudgets.map((budget) => <option key={budget.id} value={budget.id}>{budget.name}</option>)}</select></label>}
      <div className="form-grid form-date-time full"><label>Tanggal<input type="date" {...register('date', { required: 'Tanggal wajib diisi.' })}/>{errors.date && <small className="field-error">{errors.date.message}</small>}</label><label>Waktu<input type="time" {...register('time', { required: 'Waktu wajib diisi.' })}/>{errors.time && <small className="field-error">{errors.time.message}</small>}</label></div>
      {type === 'expense' && <fieldset className="need-type-field full"><legend>Label</legend><Controller name="needType" control={control} render={({ field }) => <div className="need-type-chips">{[['wajib','Wajib'],['kebutuhan','Kebutuhan'],['keinginan','Keinginan'],['tidak-terduga','Tidak terduga']].map(([value, label]) => <button key={value} type="button" aria-pressed={field.value === value} className={`need-chip ${field.value === value ? 'active' : ''}`} onClick={() => field.onChange(value)}>{label}</button>)}</div>}/></fieldset>}
      {type === 'transfer' && <label>Biaya admin (Rp)<Controller name="adminFee" control={control} rules={{ validate: (value) => Number(value) >= 0 || 'Biaya admin tidak valid.' }} render={({ field }) => <AmountInput {...field}/>}/>{errors.adminFee && <small className="field-error">{errors.adminFee.message}</small>}</label>}
      <label className="full">Catatan<textarea rows="3" placeholder="Opsional" {...register('note')}/></label>
      <fieldset className="transaction-tags full"><legend>Tag (opsional)</legend><div className="tag-chips">{availableTags.map((tag) => <button key={tag} type="button" aria-pressed={selectedTags.includes(tag)} className={`tag-chip ${selectedTags.includes(tag) ? 'active' : ''}`} onClick={() => setSelectedTags((current) => current.includes(tag) ? current.filter((item) => item !== tag) : [...current, tag])}>{tag}</button>)}</div><small>{availableTags.length ? 'Ketuk untuk memilih tag.' : 'Tambahkan tag melalui Pengaturan → Kategori & tag.'}</small></fieldset>
    </div>
    {submitError && <p className="form-feedback error" role="alert">{submitError}</p>}
    <div className="form-actions"><button type="button" className="secondary-btn" onClick={onDone} disabled={isSubmitting}>Batal</button><button className="primary-btn" disabled={isSubmitting}>{isSubmitting ? 'Menyimpan...' : transaction ? 'Simpan perubahan' : 'Simpan transaksi'}</button></div>
  </form>
}
