import type { Transaction } from '@/constants/types';
import { dayKey } from './financialDate';

export class PossiblePurchaseDuplicateError extends Error {
  constructor() { super('Existe um lançamento parecido. Confira a possível duplicata antes de confirmar.'); this.name = 'PossiblePurchaseDuplicateError'; }
}

/** Equal purchases are sent to review, never silently merged. Includes manually entered expenses. */
export function findPotentialPurchaseDuplicate(transactions: Transaction[], purchase: { accountId: string; amount: number; date: string; notificationImportId?: string }) {
  const totals = new Map<string, number>();
  for (const item of transactions) if (item.groupId && item.totalInstallments) totals.set(item.groupId, (totals.get(item.groupId) || 0) + Math.round(item.amount * 100));
  const cents = Math.round(purchase.amount * 100), date = Date.parse(dayKey(purchase.date) + 'T12:00:00Z');
  return transactions.find(item => item.type === 'despesa' && !item.isAdjustment && item.accountId === purchase.accountId &&
    (!purchase.notificationImportId || item.notificationImportId !== purchase.notificationImportId) &&
    (item.groupId && item.totalInstallments ? totals.get(item.groupId) : Math.round(item.amount * 100)) === cents &&
    Math.abs(Date.parse(dayKey(item.purchaseDate || item.date) + 'T12:00:00Z') - date) <= 86400000);
}
