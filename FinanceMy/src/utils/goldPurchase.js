import { formatGoldWeight, goldDateKey, isGoldDateKey, isGoldPrice, MAX_GOLD_QUANTITY } from './goldPortfolio.js'
import { balanceChanges } from './transactionBalances.js'

export const GOLD_PURCHASE_CATEGORY = 'Investasi Emas'

export function goldPurchaseReference(priceBoards, date, weightMg, quantity) {
  if (!isGoldDateKey(date) || weightMg == null || !Number.isInteger(quantity) || quantity < 1 || quantity > MAX_GOLD_QUANTITY) return null
  const quote = priceBoards.find((board) => board.date === date && isGoldPrice(board.buyPriceByWeightMg?.[weightMg]))
  if (!quote) return null
  const unitPrice = quote.buyPriceByWeightMg[weightMg]
  const total = unitPrice * quantity
  return isGoldPrice(total) ? { unitPrice, total, source: quote.source } : null
}

export function goldPurchaseChanges(holdingId, previousPurchase, holding, accounts) {
  let purchase = null
  if (holding) {
    const account = accounts.find((item) => item.id === holding.purchaseAccountId)
    if (!account || (account.isActive === false && previousPurchase?.accountId !== account.id)) {
      throw new Error('Pilih akun pembayaran yang aktif.')
    }
    if (!isGoldPrice(holding.cost)) throw new Error('Isi total harga beli antara Rp1 dan Rp1 triliun.')
    if (!isGoldDateKey(holding.purchaseDate) || holding.purchaseDate > goldDateKey()) {
      throw new Error('Pilih tanggal pembelian yang valid.')
    }

    purchase = {
      goldHoldingId: holdingId,
      type: 'expense',
      title: `Pembelian emas UBS · ${holding.quantity} × ${formatGoldWeight(holding.weightMg)}`,
      amount: holding.cost,
      accountId: account.id,
      accountName: account.name,
      account: account.name,
      categoryName: GOLD_PURCHASE_CATEGORY,
      category: GOLD_PURCHASE_CATEGORY,
      budgetId: null,
      date: holding.purchaseDate,
      transactionDate: new Date(`${holding.purchaseDate}T12:00:00+07:00`),
    }
  }

  const changes = balanceChanges(previousPurchase, purchase).map((change) => {
    const account = accounts.find((item) => item.id === change.accountId)
    if (!account) throw new Error('Akun pembayaran sebelumnya tidak ditemukan.')
    const balance = Number(account.currentBalance) + change.delta
    if (!Number.isFinite(balance)) throw new Error('Saldo akun pembayaran tidak valid.')
    if (change.delta < 0 && balance < 0 && account.allowNegative !== true) throw new Error('Saldo akun tidak mencukupi.')
    return { ...change, balance }
  })
  return { purchase, changes }
}
