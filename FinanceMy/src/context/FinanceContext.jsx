import { createContext, useContext, useEffect, useState } from 'react'
import { addDays, format } from 'date-fns'
import { demoAccounts, demoBudgets, demoDebtRecords, demoGoals, demoTransactions, upcomingBills } from '../constants/demoData'
import { useAuth } from './AuthContext'
import { addAccount, addBudget, addUserRecord, createTransaction, deleteBudget, deleteGoal as deleteGoalRecord, deleteRecurring as deleteRecurringRecord, deleteTransaction, markBillPaid, payRecurring as payRecurringRecord, reconcileAccount, setAccountActive, subscribeCollection, updateGoal as saveGoalRecord, updateRecurring as saveRecurringRecord, updateTransaction } from '../services/financeService'
import { budgetMonthKey, budgetsForDate, monthlyBudgets } from '../utils/budgets'
import { buildRecurringPayment, recurringCategory, recurringDateKey, recurringDueDate } from '../utils/recurring'
import { balanceChanges } from '../utils/transactionBalances'
import { categoryNames, mergeCategories, taxonomyRecord } from '../utils/taxonomy'
import { goldDateKey, shiftGoldDateKey } from '../utils/goldPortfolio'
import { goldPurchaseChanges } from '../utils/goldPurchase'
import { changeGoldHolding, createTaxonomyRecord, deleteManualGoldPrice, saveManualGoldPrice, saveUserSettings, setTaxonomyActive } from '../services/financeService'

const FinanceContext = createContext(null)
const collectionKeys = ['accounts', 'transactions', 'budgets', 'bills', 'recurringTransactions', 'goals', 'debts', 'receivables', 'installments', 'categories', 'tags', 'settings']

function emptyFirebaseData(ownerUid = null) {
  return {
    ownerUid,
    categories: [], tags: [], settings: [],
    accounts: [],
    transactions: [],
    budgets: [],
    bills: [],
    recurringTransactions: [],
    goals: [],
    goldHoldings: [],
    goldHoldingsError: null,
    goldPrices: [],
    goldPricesError: null,
    debts: [],
    receivables: [],
    installments: [],
    loaded: {},
    error: null,
  }
}

function initialDemoData() {
  const date = goldDateKey()
  const goldPrices = [2_128_000, 2_072_000, 2_159_000, 2_135_000, 2_199_000, 2_181_000, 2_240_000].map((buybackPerGram, index) => {
    const priceDate = shiftGoldDateKey(date, (index - 6) * 7)
    return { id: priceDate, date: priceDate, buybackPerGram, source: 'demo', observedAt: null }
  })
  return {
    categories: [], tags: [], settings: [],
    accounts: demoAccounts,
    transactions: demoTransactions,
    budgets: demoBudgets,
    bills: upcomingBills,
    recurringTransactions: upcomingBills.map((bill, index) => ({ ...bill, name: bill.title, nextDate: format(addDays(new Date(), [3, 7, 10][index]), 'yyyy-MM-dd'), frequency: 'Bulanan', type: bill.title === 'Netflix' ? 'Langganan' : 'Tagihan' })),
    goals: demoGoals,
    goldHoldings: [
      { id: 'demo-gold-1', weightMg: 1000, quantity: 2, cost: 4_180_000, purchaseDate: shiftGoldDateKey(date, -42) },
      { id: 'demo-gold-2', weightMg: 500, quantity: 1, cost: 1_150_000, purchaseDate: shiftGoldDateKey(date, -24) },
    ],
    goldPrices,
    debts: demoDebtRecords.utang,
    receivables: demoDebtRecords.piutang,
    installments: demoDebtRecords.cicilan,
  }
}

function selectedBudgetId(type, budgetId, budgets, date) {
  if (type !== 'expense' && type !== 'refund') return null
  if (!budgetId) return null
  if (!budgetsForDate(budgets, date).some((budget) => budget.id === budgetId)) {
    throw new Error('Budget tidak tersedia untuk bulan transaksi ini. Pilih budget lain atau Tanpa budget.')
  }
  return budgetId
}

function transactionValues(values, accounts, budgets) {
  const source = accounts.find((account) => account.id === values.accountId || account.name === values.account)
  const destination = values.type === 'transfer'
    ? accounts.find((account) => account.id === values.destinationAccountId || account.name === values.destinationAccount)
    : null
  if (!source) throw new Error('Akun transaksi tidak ditemukan.')
  if (values.type === 'transfer' && !destination) throw new Error('Akun tujuan tidak ditemukan.')
  if (destination?.id === source.id) throw new Error('Akun sumber dan tujuan harus berbeda.')
  const amount = Number(values.amount)
  const adminFee = values.type === 'transfer' ? Number(values.adminFee || 0) : 0
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Nominal harus lebih dari nol.')
  if (!Number.isFinite(adminFee) || adminFee < 0) throw new Error('Biaya admin tidak valid.')
  const transactionDate = new Date(`${values.date}T${values.time || '12:00'}`)
  if (Number.isNaN(transactionDate.getTime())) throw new Error('Tanggal transaksi tidak valid.')
  const budgetId = selectedBudgetId(values.type, values.budgetId, budgets, transactionDate)
  return {
    ...values, amount, adminFee, budgetId, accountId: source.id, accountName: source.name, account: source.name,
    destinationAccountId: destination?.id || null,
    destinationAccountName: destination?.name || null,
    destinationAccount: destination?.name || null,
    categoryName: values.category,
    transactionDate,
  }
}

function applyDemoBalanceChanges(accounts, changes) {
  return accounts.map((account) => ({
    ...account,
    currentBalance: Number(account.currentBalance) + changes
      .filter((change) => change.accountId === account.id || (!change.accountId && change.accountName === account.name))
      .reduce((total, change) => total + change.delta, 0),
  }))
}

export function FinanceProvider({ children }) {
  const { user } = useAuth()
  const [firebaseData, setFirebaseData] = useState(() => emptyFirebaseData())
  const [demoData, setDemoData] = useState(initialDemoData)
  const [toast, setToast] = useState(null)
  const [today, setToday] = useState(() => new Date())
  const isDemo = Boolean(user?.isDemo)
  const ownsFirebaseData = Boolean(user && !isDemo && firebaseData.ownerUid === user.uid)
  const activeData = isDemo ? demoData : ownsFirebaseData ? firebaseData : emptyFirebaseData()
  const loading = Boolean(user && !isDemo && (!ownsFirebaseData || collectionKeys.some((key) => !firebaseData.loaded[key])))
  const error = ownsFirebaseData ? firebaseData.error : null

  useEffect(() => {
    const now = new Date()
    const nextDay = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
    const timer = window.setTimeout(() => setToday(new Date()), nextDay.getTime() - now.getTime() + 1000)
    return () => window.clearTimeout(timer)
  }, [today])

  useEffect(() => {
    if (!user || user.isDemo) return undefined
    const userId = user.uid
    const update = (key, data, extra = {}) => setFirebaseData((current) => {
      const base = current.ownerUid === userId ? current : emptyFirebaseData(userId)
      return { ...base, ...extra, [key]: data, loaded: { ...base.loaded, [key]: true } }
    })
    const fail = (key) => (firestoreError) => setFirebaseData((current) => {
      const base = current.ownerUid === userId ? current : emptyFirebaseData(userId)
      return { ...base, error: firestoreError, loaded: { ...base.loaded, [key]: true } }
    })
    const unsubscribers = [
      subscribeCollection(userId, 'accounts', (data) => update('accounts', data), undefined, fail('accounts')),
      subscribeCollection(userId, 'transactions', (data) => update('transactions', data.map((item) => {
        const timestamp = item.transactionDate?.toDate?.()
        const date = timestamp && !item.goldHoldingId ? format(timestamp, 'yyyy-MM-dd') : item.date
        return {
          ...item,
          date: date || format(item.createdAt?.toDate?.() ?? new Date(), 'yyyy-MM-dd'),
          account: item.accountName || 'Akun',
          category: item.categoryName || item.category || 'Lainnya',
        }
      })), 'createdAt', fail('transactions')),
      subscribeCollection(userId, 'budgets', (data) => update('budgets', data.map((item) => ({ ...item, color: item.color || '#087f5b' }))), undefined, fail('budgets')),
      subscribeCollection(userId, 'bills', (data) => update('bills', data.map((item) => ({
        ...item,
        title: item.title || item.name,
        account: item.accountName || item.account || 'Akun',
        date: item.dueDate?.toDate ? item.dueDate.toDate().toISOString().slice(0, 10) : item.date,
      }))), 'dueDate', fail('bills')),
      subscribeCollection(userId, 'recurringTransactions', (data) => update('recurringTransactions', data), undefined, fail('recurringTransactions')),
      subscribeCollection(userId, 'goals', (data) => update('goals', data), undefined, fail('goals')),
      subscribeCollection(userId, 'goldHoldings',
        (data) => update('goldHoldings', data, { goldHoldingsError: null }), 'createdAt',
        (goldHoldingsError) => update('goldHoldings', [], { goldHoldingsError })),
      subscribeCollection(userId, 'goldPrices',
        (data) => update('goldPrices', data, { goldPricesError: null }), 'date',
        (goldPricesError) => update('goldPrices', [], { goldPricesError })),
      subscribeCollection(userId, 'debts', (data) => update('debts', data), undefined, fail('debts')),
      subscribeCollection(userId, 'receivables', (data) => update('receivables', data), undefined, fail('receivables')),
      subscribeCollection(userId, 'installments', (data) => update('installments', data), undefined, fail('installments')),
      ...['categories', 'tags', 'settings'].map((key) => subscribeCollection(userId, key, (data) => update(key, data), undefined, fail(key))),
    ]
    return () => unsubscribers.forEach((unsubscribe) => unsubscribe())
  }, [user])

  const notify = (message, tone = 'success') => {
    setToast({ message, tone })
    window.setTimeout(() => setToast(null), 3000)
  }

  const categories = mergeCategories(activeData.categories)
  const addTaxonomy = async (kind, values) => {
    const key = kind === 'tag' ? 'tags' : 'categories'
    const record = taxonomyRecord(values, kind === 'tag' ? activeData.tags : categories, kind)
    if (!isDemo) await createTaxonomyRecord(user.uid, key, record)
    else setDemoData((current) => ({ ...current, [key]: [...current[key], record] }))
    notify(kind === 'tag' ? 'Tag berhasil ditambahkan' : 'Kategori berhasil ditambahkan')
  }
  const toggleTaxonomy = async (kind, record, isActive) => {
    const key = kind === 'tag' ? 'tags' : 'categories'
    if (kind !== 'tag' && !isActive && categoryNames(categories, record.type).length <= 1) throw new Error('Sisakan minimal satu kategori aktif untuk jenis ini.')
    if (!isDemo) await setTaxonomyActive(user.uid, key, record, isActive)
    else setDemoData((current) => ({ ...current, [key]: [...current[key].filter((item) => item.id !== record.id), { ...record, isActive }] }))
    notify(isActive ? 'Berhasil diaktifkan' : 'Berhasil dinonaktifkan')
  }
  const saveAssistantSettings = async (values) => {
    if (!isDemo) await saveUserSettings(user.uid, 'assistant', values)
    else setDemoData((current) => ({ ...current, settings: [...current.settings.filter((item) => item.id !== 'assistant'), { id: 'assistant', ...values }] }))
    notify('Pengaturan asisten tersimpan')
  }

  const addDemoTransaction = async (values) => {
    const record = transactionValues(values, activeData.accounts, activeData.budgets)
    if (user && !user.isDemo) {
      await createTransaction(user.uid, {
        ...record,
        idempotencyKey: crypto.randomUUID(),
      })
      notify('Transaksi berhasil ditambahkan')
      return
    }
    const transaction = { ...record, id: crypto.randomUUID() }
    setDemoData((current) => ({
      ...current,
      transactions: [transaction, ...current.transactions],
      accounts: applyDemoBalanceChanges(current.accounts, balanceChanges(null, transaction)),
    }))
    notify('Transaksi berhasil ditambahkan')
  }

  const editTransaction = async (transactionId, values) => {
    const previous = activeData.transactions.find((item) => item.id === transactionId)
    if (!previous) throw new Error('Transaksi tidak ditemukan.')
    if (previous.goldHoldingId) throw new Error('Kelola transaksi pembelian ini dari halaman Emas UBS.')
    if (previous.type === 'adjustment') throw new Error('Penyesuaian saldo hanya dapat dihapus.')
    const record = transactionValues(values, activeData.accounts, activeData.budgets)
    if (user && !user.isDemo) await updateTransaction(user.uid, transactionId, record)
    else {
      const next = { ...previous, ...record }
      const changes = balanceChanges(previous, next)
      setDemoData((current) => ({
        ...current,
        transactions: current.transactions.map((item) => item.id === transactionId ? next : item),
        accounts: applyDemoBalanceChanges(current.accounts, changes),
      }))
    }
    notify('Transaksi berhasil diperbarui')
  }

  const removeTransaction = async (transactionId) => {
    const previous = activeData.transactions.find((item) => item.id === transactionId)
    if (!previous) throw new Error('Transaksi tidak ditemukan.')
    if (previous.goldHoldingId) throw new Error('Kelola transaksi pembelian ini dari halaman Emas UBS.')
    if (user && !user.isDemo) await deleteTransaction(user.uid, transactionId)
    else {
      const changes = balanceChanges(previous, null)
      setDemoData((current) => ({
        ...current,
        transactions: current.transactions.filter((item) => item.id !== transactionId),
        accounts: applyDemoBalanceChanges(current.accounts, changes),
      }))
    }
    notify('Transaksi berhasil dihapus')
  }

  const addDemoAccount = async (values) => {
    if (user && !user.isDemo) await addAccount(user.uid, values)
    else setDemoData((current) => ({ ...current, accounts: [...current.accounts, { ...values, id: crypto.randomUUID(), currentBalance: Number(values.initialBalance), initialBalance: Number(values.initialBalance), isActive: true }] }))
    notify('Akun berhasil dibuat')
  }

  const addDemoBudget = async (values) => {
    const name = values.name?.trim()
    const amount = Number(values.amount)
    if (!name || name.length > 120) throw new Error('Nama budget harus berisi 1–120 karakter.')
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Nominal budget harus lebih dari nol.')
    if (budgetsForDate(activeData.budgets, today).some((budget) => budget.name.toLocaleLowerCase('id-ID') === name.toLocaleLowerCase('id-ID'))) {
      throw new Error('Nama budget ini sudah dipakai bulan ini.')
    }
    const record = { ...values, name, amount, trackingMode: 'manual' }
    if (user && !user.isDemo) await addBudget(user.uid, record)
    else setDemoData((current) => ({ ...current, budgets: [...current.budgets, { ...record, id: crypto.randomUUID(), periodKey: budgetMonthKey() }] }))
    notify('Budget berhasil dibuat')
  }

  const removeBudget = async (budgetId) => {
    if (user && !user.isDemo) await deleteBudget(user.uid, budgetId)
    else setDemoData((current) => ({ ...current, budgets: current.budgets.filter((budget) => budget.id !== budgetId) }))
    notify('Budget berhasil dihapus')
  }

  const reconcileBalance = async (accountId, actualBalance) => {
    const balance = Number(actualBalance)
    if (!Number.isFinite(balance) || balance < 0) throw new Error('Saldo nyata harus berupa angka nol atau lebih.')
    if (user && !user.isDemo) {
      const adjusted = await reconcileAccount(user.uid, accountId, balance)
      if (adjusted) notify('Saldo berhasil direkonsiliasi')
      return adjusted
    }
    const account = demoData.accounts.find((item) => item.id === accountId)
    if (!account) throw new Error('Akun tidak ditemukan.')
    const difference = balance - Number(account.currentBalance)
    if (difference === 0) return false
    const now = new Date()
    setDemoData((current) => ({
      ...current,
      accounts: current.accounts.map((item) => item.id === accountId ? { ...item, currentBalance: balance } : item),
      transactions: [{
        id: crypto.randomUUID(), title: `Penyesuaian saldo ${account.name}`, type: 'adjustment',
        amount: Math.abs(difference), adjustmentDelta: difference, accountId, account: account.name,
        category: 'Penyesuaian saldo', date: format(now, 'yyyy-MM-dd'),
      }, ...current.transactions],
    }))
    notify('Saldo berhasil direkonsiliasi')
    return true
  }

  const toggleAccountActive = async (accountId, isActive) => {
    if (user && !user.isDemo) await setAccountActive(user.uid, accountId, isActive)
    else setDemoData((current) => ({
      ...current,
      accounts: current.accounts.map((account) => account.id === accountId ? { ...account, isActive } : account),
    }))
    notify(isActive ? 'Akun berhasil diaktifkan kembali' : 'Akun berhasil dinonaktifkan')
  }

  const recurringValues = (values, previous = null) => {
    const account = activeData.accounts.find((item) => item.id === values.accountId && item.isActive !== false)
    const amount = Number(values.amount)
    const nextDate = recurringDateKey(values.nextDate)
    if (!values.name?.trim()) throw new Error('Nama transaksi rutin wajib diisi.')
    if (!['Langganan', 'Tagihan', 'Cicilan', 'Pemasukan rutin'].includes(values.type)) throw new Error('Jenis transaksi rutin tidak valid.')
    if (!Number.isFinite(amount) || amount <= 0) throw new Error('Nominal harus lebih dari nol.')
    if (!account) throw new Error('Pilih akun yang masih aktif.')
    if (!nextDate) throw new Error('Tanggal berikutnya tidak valid.')
    if (!['Mingguan', 'Bulanan', 'Tahunan'].includes(values.frequency)) throw new Error('Frekuensi tidak valid.')
    const scheduleChanged = !previous || recurringDueDate(previous) !== nextDate || (previous.frequency || 'Bulanan') !== values.frequency
    return {
      name: values.name.trim(), type: values.type, amount, frequency: values.frequency,
      nextDate, anchorDate: scheduleChanged ? nextDate : previous.anchorDate || nextDate,
      accountId: account.id, accountName: account.name,
      categoryName: recurringCategory(values.type, values.categoryName),
    }
  }

  const addRecurring = async (values) => {
    const record = { ...recurringValues(values), isActive: true }
    if (user && !user.isDemo) await addUserRecord(user.uid, 'recurringTransactions', record)
    else setDemoData((current) => ({ ...current, recurringTransactions: [...current.recurringTransactions, { ...record, id: crypto.randomUUID() }] }))
    notify('Transaksi rutin berhasil dibuat')
  }

  const editRecurring = async (recurringId, values) => {
    const previous = activeData.recurringTransactions.find((item) => item.id === recurringId)
    if (!previous) throw new Error('Transaksi rutin tidak ditemukan.')
    const record = recurringValues(values, previous)
    if (user && !user.isDemo) await saveRecurringRecord(user.uid, recurringId, record)
    else setDemoData((current) => ({ ...current, recurringTransactions: current.recurringTransactions.map((item) => item.id === recurringId ? { ...item, ...record } : item) }))
    notify('Transaksi rutin berhasil diperbarui')
  }

  const removeRecurring = async (recurringId) => {
    if (user && !user.isDemo) await deleteRecurringRecord(user.uid, recurringId)
    else setDemoData((current) => ({ ...current, recurringTransactions: current.recurringTransactions.filter((item) => item.id !== recurringId) }))
    notify('Jadwal rutin dihentikan')
  }

  const recordRecurringPayment = async (recurringId, expectedDueDate, accountId, amount, budgetId) => {
    const item = activeData.recurringTransactions.find((entry) => entry.id === recurringId)
    if (!item || item.isActive === false) throw new Error('Jadwal rutin tidak ditemukan atau sudah berhenti.')
    if (recurringDueDate(item) !== expectedDueDate) throw new Error('Jadwal telah berubah. Muat ulang halaman.')
    const chosenBudgetId = selectedBudgetId(item.type === 'Pemasukan rutin' ? 'income' : 'expense', budgetId, activeData.budgets, new Date())
    if (user && !user.isDemo) await payRecurringRecord(user.uid, recurringId, expectedDueDate, accountId, Number(amount), chosenBudgetId)
    else {
      const account = activeData.accounts.find((entry) => entry.id === accountId)
      const payment = buildRecurringPayment(recurringId, item, account, amount, new Date(), chosenBudgetId)
      const transaction = { ...payment.transaction, id: crypto.randomUUID() }
      setDemoData((current) => ({
        ...current,
        recurringTransactions: current.recurringTransactions.map((entry) => entry.id === recurringId ? { ...entry, nextDate: payment.nextDate, lastPaidDate: transaction.date } : entry),
        transactions: [transaction, ...current.transactions],
        accounts: applyDemoBalanceChanges(current.accounts, balanceChanges(null, transaction)),
      }))
    }
    notify(item.type === 'Pemasukan rutin' ? 'Pemasukan rutin berhasil dicatat' : 'Pembayaran berhasil dicatat')
  }

  const goalValues = (values, previous = null) => {
    const name = values.name?.trim()
    const target = Number(values.target)
    const account = activeData.accounts.find((item) => item.id === values.accountId && item.isActive !== false)
    if (!name || name.length > 120) throw new Error('Nama target harus berisi 1–120 karakter.')
    if (!Number.isFinite(target) || target <= 0) throw new Error('Nominal target harus lebih dari nol.')
    if (!/^\d{4}-\d{2}-\d{2}$/.test(values.deadline || '') || Number.isNaN(new Date(`${values.deadline}T12:00:00`).getTime())) {
      throw new Error('Deadline target tidak valid.')
    }
    if (!account) throw new Error('Pilih akun tujuan yang masih aktif.')
    const duplicate = activeData.goals.find((item) => item.id !== previous?.id && item.accountId === account.id)
    if (duplicate) throw new Error(`Akun ${account.name} sudah dipakai oleh target ${duplicate.name}.`)
    return {
      name,
      target,
      deadline: values.deadline,
      priority: values.priority || 'Sedang',
      accountId: account.id,
      accountName: account.name,
      status: 'Aktif',
      color: previous?.color || values.color || account.color || '#087f5b',
      icon: previous?.icon || values.icon || 'shield',
    }
  }

  const addGoal = async (values) => {
    const record = goalValues(values)
    if (user && !user.isDemo) await addUserRecord(user.uid, 'goals', record)
    else setDemoData((current) => ({ ...current, goals: [...current.goals, { ...record, id: crypto.randomUUID() }] }))
    notify('Target keuangan berhasil dibuat')
  }

  const editGoal = async (goalId, values) => {
    const previous = activeData.goals.find((item) => item.id === goalId)
    if (!previous) throw new Error('Target keuangan tidak ditemukan.')
    const record = goalValues(values, previous)
    if (user && !user.isDemo) await saveGoalRecord(user.uid, goalId, record)
    else setDemoData((current) => ({
      ...current,
      goals: current.goals.map((item) => item.id === goalId ? { ...item, ...record, saved: undefined } : item),
    }))
    notify('Target keuangan berhasil diperbarui')
  }

  const removeGoal = async (goalId) => {
    if (!activeData.goals.some((item) => item.id === goalId)) throw new Error('Target keuangan tidak ditemukan.')
    if (user && !user.isDemo) await deleteGoalRecord(user.uid, goalId)
    else setDemoData((current) => ({ ...current, goals: current.goals.filter((item) => item.id !== goalId) }))
    notify('Target keuangan berhasil dihapus')
  }

  const changeGoldRecord = async (holdingId, record, create = false) => {
    if (!isDemo) return changeGoldHolding(user.uid, holdingId, record, create)

    const previous = activeData.goldHoldings.find((item) => item.id === holdingId)
    if (create && previous) return
    if (!create && !previous) throw new Error('Catatan emas tidak ditemukan.')
    const previousPurchase = activeData.transactions.find((item) => item.goldHoldingId === holdingId)
    const { purchase, changes } = create || previous.purchaseAccountId
      ? goldPurchaseChanges(holdingId, previousPurchase, record, activeData.accounts)
      : { purchase: null, changes: [] }
    const createdAt = new Date()

    setDemoData((current) => {
      if (create && current.goldHoldings.some((item) => item.id === holdingId)) return current
      const goldHoldings = create
        ? [{ id: holdingId, createdAt, ...record }, ...current.goldHoldings]
        : current.goldHoldings.flatMap((item) => item.id !== holdingId ? [item] : record ? [{ ...item, ...record }] : [])
      const transactions = create
        ? [{ id: holdingId, createdAt, ...purchase }, ...current.transactions]
        : current.transactions.flatMap((item) => item.goldHoldingId !== holdingId ? [item] : purchase ? [{ ...item, ...purchase }] : [])
      return { ...current, goldHoldings, transactions, accounts: applyDemoBalanceChanges(current.accounts, changes) }
    })
  }

  const saveGoldHolding = async (record, holdingId, create) => {
    await changeGoldRecord(holdingId, record, create)
    notify(create ? 'Pembelian emas berhasil dicatat' : 'Catatan emas diperbarui')
  }

  const removeGoldHolding = async (holdingId) => {
    await changeGoldRecord(holdingId, null)
    notify('Catatan emas dihapus')
  }

  const saveGoldPrice = async (record) => {
    if (isDemo) {
      const price = { ...record, id: record.date, source: 'manual', observedAt: null }
      setDemoData((current) => ({
        ...current, goldPrices: [...current.goldPrices.filter((item) => item.date !== price.date), price],
      }))
    } else {
      await saveManualGoldPrice(user.uid, record)
    }
    notify('Harga buyback UBS tersimpan')
  }

  const removeGoldPrice = async (date) => {
    if (isDemo) {
      setDemoData((current) => ({
        ...current, goldPrices: current.goldPrices.filter((price) => price.date !== date),
      }))
    } else {
      await deleteManualGoldPrice(user.uid, date)
    }
    notify('Catatan harga UBS dihapus')
  }

  const addDebtRecord = async (kind, values) => {
    const collectionName = kind === 'piutang' ? 'receivables' : kind === 'cicilan' ? 'installments' : 'debts'
    const key = collectionName
    const record = { ...values, total: Number(values.total || 0), remaining: Number(values.remaining || values.total || 0), monthly: Number(values.monthly || 0), interest: Number(values.interest || 0), status: values.status || 'Aktif' }
    if (user && !user.isDemo) await addUserRecord(user.uid, collectionName, record)
    else setDemoData((current) => ({ ...current, [key]: [...current[key], { ...record, id: crypto.randomUUID() }] }))
    notify('Data berhasil ditambahkan')
  }

  const payBill = async (id) => {
    if (user && !user.isDemo) {
      const bill = activeData.bills.find((item) => item.id === id)
      await markBillPaid(user.uid, id, bill.accountId)
    } else setDemoData((current) => ({ ...current, bills: current.bills.map((bill) => bill.id === id ? { ...bill, status: 'Sudah dibayar', tone: 'success' } : bill) }))
    notify('Tagihan berhasil dibayar')
  }

  const value = {
    ...activeData,
    goldHoldingsLoading: Boolean(user && !isDemo && (!ownsFirebaseData || !firebaseData.loaded.goldHoldings)),
    goldPricesLoading: Boolean(user && !isDemo && (!ownsFirebaseData || !firebaseData.loaded.goldPrices)),
    categories,
    assistantSettings: activeData.settings.find((item) => item.id === 'assistant') || {},
    addTaxonomy,
    toggleTaxonomy,
    saveAssistantSettings,
    budgets: monthlyBudgets(activeData.budgets, activeData.transactions, today),
    budgetRecords: activeData.budgets,
    loading,
    error,
    isDemo,
    toast,
    today,
    notify,
    addDemoTransaction,
    editTransaction,
    removeTransaction,
    addDemoAccount,
    addDemoBudget,
    removeBudget,
    reconcileBalance,
    toggleAccountActive,
    addRecurring,
    editRecurring,
    removeRecurring,
    recordRecurringPayment,
    addGoal,
    editGoal,
    removeGoal,
    saveGoldHolding,
    removeGoldHolding,
    saveGoldPrice,
    removeGoldPrice,
    addDebtRecord,
    payBill,
  }
  return <FinanceContext.Provider value={value}>{children}</FinanceContext.Provider>
}

export const useFinance = () => useContext(FinanceContext)
