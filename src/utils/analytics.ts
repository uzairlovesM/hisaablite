import type {
  AppState,
  CustomerBalance,
  DailyCashflowPoint,
  ExpenseBreakdownPoint,
  ExpenseCategory,
  Language,
  Transaction,
} from '../types/index.ts';

export const CATEGORY_COLORS: Record<ExpenseCategory, string> = {
  restock: '#047857',
  utilities: '#2563eb',
  rent: '#7c3aed',
  staff: '#d97706',
  transport: '#0891b2',
  misc: '#64748b',
};

export const CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  restock: 'Stock Restock',
  utilities: 'Utilities & Fuel',
  rent: 'Shop Rent',
  staff: 'Staff Wages',
  transport: 'Transport',
  misc: 'Miscellaneous',
};

export function todayISO(): string {
  return new Date().toISOString().split('T')[0];
}

export function daysAgoISO(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

export function daysSince(dateStr: string): number {
  const diff = new Date(todayISO()).getTime() - new Date(dateStr).getTime();
  return Math.max(0, Math.floor(diff / (1000 * 60 * 60 * 24)));
}

export function formatMoney(amount: number, currency = 'PKR'): string {
  return `${currency} ${Math.round(Number(amount) || 0).toLocaleString('en-PK')}`;
}

export function computeCustomerBalances(state: AppState): CustomerBalance[] {
  return state.customers
    .map((customer) => {
      const txs = state.transactions.filter(
        (t) =>
          (t.customerId === customer.id ||
            t.customerName.toLowerCase() === customer.name.toLowerCase()) &&
          (t.type === 'udhaar' || t.type === 'repay')
      );
      const totalGiven = txs
        .filter((t) => t.type === 'udhaar')
        .reduce((s, t) => s + t.amount, 0);
      const totalRepaid = txs
        .filter((t) => t.type === 'repay')
        .reduce((s, t) => s + t.amount, 0);
      const balance = Math.max(0, totalGiven - totalRepaid);
      const udhaarDates = txs.filter((t) => t.type === 'udhaar').map((t) => t.date).sort();
      const allDates = txs.map((t) => t.date).sort();
      const oldestUnpaidDate = udhaarDates[0] ?? todayISO();
      const lastDate = allDates[allDates.length - 1] ?? todayISO();
      const overdueDays = balance > 0 ? daysSince(oldestUnpaidDate) : 0;
      const agingBucket: '0-7' | '8-30' | '30+' =
        overdueDays > 30 ? '30+' : overdueDays > 7 ? '8-30' : '0-7';
      const utilizationPct =
        customer.creditLimit > 0
          ? Math.min(100, Math.round((balance / customer.creditLimit) * 100))
          : 0;
      return {
        customer,
        balance,
        totalGiven,
        totalRepaid,
        lastDate,
        oldestUnpaidDate,
        overdueDays,
        agingBucket,
        utilizationPct,
      };
    })
    .sort((a, b) => b.balance - a.balance);
}

export function computeCashflowSeries(
  transactions: Transaction[],
  days = 14
): DailyCashflowPoint[] {
  const points: DailyCashflowPoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const iso = daysAgoISO(i);
    const sales = transactions
      .filter((t) => t.date === iso && (t.type === 'sale' || t.type === 'repay'))
      .reduce((s, t) => s + t.amount, 0);
    const expenses = transactions
      .filter((t) => t.date === iso && t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    points.push({
      date: iso,
      label: iso.slice(5),
      sales,
      expenses,
      net: sales - expenses,
    });
  }
  return points;
}

export function computeExpenseBreakdown(
  transactions: Transaction[]
): ExpenseBreakdownPoint[] {
  const map: Partial<Record<ExpenseCategory, number>> = {};
  transactions
    .filter((t) => t.type === 'expense')
    .forEach((t) => {
      const cat: ExpenseCategory = t.category ?? 'misc';
      map[cat] = (map[cat] ?? 0) + t.amount;
    });
  return (Object.keys(map) as ExpenseCategory[])
    .map((category) => ({
      category,
      label: CATEGORY_LABELS[category],
      value: map[category] ?? 0,
      color: CATEGORY_COLORS[category],
    }))
    .sort((a, b) => b.value - a.value);
}

export function buildWhatsAppMessage(
  shopName: string,
  customerName: string,
  balance: number,
  currency: string,
  lang: Language
): string {
  const amt = formatMoney(balance, currency);
  if (lang === 'ur') {
    return `Assalam-o-Alaikum ${customerName} sahib! ${shopName} se chhoti si naram yaad-dihani hai ke aapke khate mein ${amt} baqi hain. Jab sahulat ho ada kar dein. Shukriya!`;
  }
  return `Assalam-o-Alaikum ${customerName}! Friendly reminder from ${shopName}: your current pending ledger balance is ${amt}. Please clear whenever convenient. Thank you!`;
}

export function downloadFile(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 500);
}

export function exportTransactionsCSV(state: AppState): void {
  const header = 'Date,Type,Customer/Note,Category,PaymentMethod,Amount';
  const rows = state.transactions.map((t) =>
    [
      t.date,
      t.type,
      `"${(t.customerName + (t.note ? ` - ${t.note}` : '')).replace(/"/g, '""')}"`,
      t.category ?? '',
      t.paymentMethod,
      t.amount,
    ].join(',')
  );
  downloadFile(
    `hisaablite-ledger-${todayISO()}.csv`,
    [header, ...rows].join('\n'),
    'text/csv;charset=utf-8;'
  );
}

export function exportFullBackupJSON(state: AppState): void {
  downloadFile(
    `hisaablite-backup-${todayISO()}.json`,
    JSON.stringify(state, null, 2),
    'application/json'
  );
}
