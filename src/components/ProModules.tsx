import React, { useMemo, useState } from 'react';
import { encryptBackup, decryptBackup, triggerFileDownload } from '../utils/webCryptoBackup.ts';

interface ProductLike {
  id: string;
  sku: string;
  name: string;
  costPrice: number;
  sellPrice: number;
  qty: number;
  minAlert: number;
}

interface TransactionLike {
  id: string;
  date: string;
  type: string;
  amount: number;
  discount?: number;
}

interface ShopSnapshot {
  products?: ProductLike[];
  transactions?: TransactionLike[];
  settings?: {
    shopName?: string;
    currency?: string;
  };
}

interface ProModulesProps {
  apiBase: string;
  authToken?: string | null;
  currency?: string;
  shopStateSnapshot?: unknown;
  onRestoreSnapshot?: (data: unknown) => void;
}

type ToolTab = 'leaks' | 'closing' | 'restock' | 'runway';

export const ProModules: React.FC<ProModulesProps> = ({
  apiBase,
  authToken,
  currency = 'USD',
  shopStateSnapshot = {},
  onRestoreSnapshot,
}) => {
  const [tab, setTab] = useState<ToolTab>('leaks');
  const [notice, setNotice] = useState('');

  // Tool 2: Daily Z-Report / Cash Closing
  const [openingFloat, setOpeningFloat] = useState('0');
  const [countedCash, setCountedCash] = useState('');

  // Tool 3: Supplier Restock Message Builder
  const [supplierName, setSupplierName] = useState('');
  const [orderMultiplier, setOrderMultiplier] = useState(2);

  // Tool 4: Cash Runway & Break-Even Planner
  const [cashInBank, setCashInBank] = useState('5000');
  const [monthlyFixed, setMonthlyFixed] = useState('1200');
  const [targetMargin, setTargetMargin] = useState('30');

  // Vault quick action
  const [vaultOpen, setVaultOpen] = useState(false);
  const [passphrase, setPassphrase] = useState('');

  const snapshot = (shopStateSnapshot || {}) as ShopSnapshot;
  const products = useMemo(() => (Array.isArray(snapshot.products) ? snapshot.products : []), [snapshot.products]);
  const transactions = useMemo(
    () => (Array.isArray(snapshot.transactions) ? snapshot.transactions : []),
    [snapshot.transactions]
  );

  // 1. PROFIT-LEAK RADAR: silent margin & dead-stock leaks
  const leakReport = useMemo(() => {
    const lowMargin = products
      .filter((p) => p.sellPrice > 0 && p.costPrice > 0)
      .map((p) => {
        const marginPct = ((p.sellPrice - p.costPrice) / p.sellPrice) * 100;
        const idealPrice = p.costPrice / 0.72; // 28% healthy margin floor
        return { ...p, marginPct, idealPrice, gapPerUnit: Math.max(0, idealPrice - p.sellPrice) };
      })
      .filter((p) => p.marginPct < 20)
      .sort((a, b) => a.marginPct - b.marginPct);

    const discountLeak = transactions.reduce((s, t) => s + Math.max(0, Number(t.discount || 0)), 0);
    const lowStock = products.filter((p) => p.qty <= p.minAlert);

    return { lowMargin, discountLeak, lowStock };
  }, [products, transactions]);

  // 2. DAILY CASH CLOSING (Z-Report)
  const todayStr = new Date().toISOString().slice(0, 10);
  const zReport = useMemo(() => {
    const todays = transactions.filter((t) => t.date === todayStr);
    const cashIn = todays
      .filter((t) => t.type === 'sale' || t.type === 'repay')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const cashOut = todays
      .filter((t) => t.type === 'expense')
      .reduce((s, t) => s + Number(t.amount || 0), 0);
    const expected = (Number(openingFloat) || 0) + cashIn - cashOut;
    const actual = countedCash === '' ? null : Number(countedCash);
    const variance = actual === null ? 0 : actual - expected;
    return { cashIn, cashOut, expected, actual, variance, txCount: todays.length };
  }, [transactions, todayStr, openingFloat, countedCash]);

  // 3. SUPPLIER RESTOCK MESSAGE
  const restockDraft = useMemo(() => {
    const items = products
      .filter((p) => p.qty <= p.minAlert)
      .map((p) => {
        const orderQty = Math.max(1, (p.minAlert * orderMultiplier) - p.qty);
        return { name: p.name, sku: p.sku, orderQty, unitCost: p.costPrice, lineTotal: orderQty * p.costPrice };
      });
    const total = items.reduce((s, i) => s + i.lineTotal, 0);
    const shop = snapshot.settings?.shopName || 'Our Store';
    const text =
      items.length === 0
        ? ''
        : `Hi ${supplierName || 'Supplier'},\n\nPlease prepare this restock order for ${shop}:\n` +
          items.map((i) => `- ${i.name} (${i.sku}): ${i.orderQty} units`).join('\n') +
          `\n\nEstimated total: ${currency} ${total.toFixed(2)}\nPlease confirm availability and delivery time.`;
    return { items, total, text };
  }, [products, supplierName, orderMultiplier, currency, snapshot.settings?.shopName]);

  // 4. RUNWAY & DAILY TARGET
  const runway = useMemo(() => {
    const bank = Number(cashInBank) || 0;
    const fixed = Math.max(1, Number(monthlyFixed) || 0);
    const mPct = Math.max(1, Number(targetMargin) || 1) / 100;
    const monthsRunway = bank / fixed;
    const monthlySalesNeeded = fixed / mPct;
    const dailySalesNeeded = monthlySalesNeeded / 30;
    return { monthsRunway, monthlySalesNeeded, dailySalesNeeded };
  }, [cashInBank, monthlyFixed, targetMargin]);

  function flash(msg: string) {
    setNotice(msg);
    setTimeout(() => setNotice(''), 3000);
  }

  async function saveClosingAudit() {
    if (!authToken) {
      flash('Sign in to save closing reports.');
      return;
    }
    const status = zReport.variance === 0 ? 'EXACT' : zReport.variance > 0 ? 'SURPLUS' : 'SHORTAGE';
    const res = await fetch(`${apiBase}/audit`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        action: 'Z_REPORT_CLOSE',
        entity: 'CASH_DRAWER',
        detail: `${todayStr} · Expected ${currency} ${zReport.expected.toFixed(2)} vs Counted ${currency} ${(zReport.actual ?? 0).toFixed(2)} (${status} ${zReport.variance.toFixed(2)})`,
      }),
    });
    if (res.ok) flash('Daily closing saved to cloud audit log.');
    else flash('Could not save closing report.');
  }

  async function saveDraftPo() {
    if (!authToken || restockDraft.items.length === 0) {
      flash(authToken ? 'No low-stock items to order.' : 'Sign in to save Draft POs.');
      return;
    }
    const res = await fetch(`${apiBase}/po`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authToken}` },
      body: JSON.stringify({
        supplier: supplierName || 'Primary Supplier',
        currency,
        items: restockDraft.items.map((i) => ({ name: i.name, qty: i.orderQty, unitCost: i.unitCost })),
      }),
    });
    const d = await res.json().catch(() => ({}));
    if (d?.ok) flash(`Saved ${d.id} to cloud!`);
    else flash('Could not save Draft PO.');
  }

  async function handleVaultExport() {
    try {
      const enc = await encryptBackup(shopStateSnapshot, passphrase);
      triggerFileDownload(`hisaablite-vault-${todayStr}.hisaab.enc`, enc);
      flash('Encrypted backup downloaded.');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Encryption error.');
    }
  }

  async function handleVaultImport(file: File | null) {
    if (!file) return;
    try {
      const restored = await decryptBackup(await file.text(), passphrase);
      onRestoreSnapshot?.(restored);
      flash('Vault decrypted & restored.');
    } catch {
      flash('Wrong passphrase or invalid file.');
    }
  }

  const tabs: Array<{ id: ToolTab; label: string; badge?: number }> = [
    { id: 'leaks', label: 'Profit Leaks', badge: leakReport.lowMargin.length || undefined },
    { id: 'closing', label: 'Daily Close' },
    { id: 'restock', label: 'Auto Restock', badge: restockDraft.items.length || undefined },
    { id: 'runway', label: 'Cash Runway' },
  ];

  return (
    <section className="glass-card rounded-3xl border border-slate-200/80 dark:border-white/10 p-6 sm:p-7 space-y-6">
      {/* Calm Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-white">
            Smart Business Tools
          </h2>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Four focused tools built to protect cash, stop silent losses, and save daily closing time.
          </p>
        </div>
        <button
          onClick={() => setVaultOpen((v) => !v)}
          className="self-start sm:self-auto rounded-xl border border-slate-200 dark:border-white/15 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-white/5 transition"
        >
          {vaultOpen ? 'Hide Vault Backup' : 'Encrypted Backup'}
        </button>
      </div>

      {/* Simple Pill Tabs */}
      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
              tab === t.id
                ? 'bg-emerald-500 text-slate-950 shadow-sm'
                : 'bg-slate-100 dark:bg-white/5 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-white/10'
            }`}
          >
            {t.label}
            {t.badge ? (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[11px] font-bold tabular-nums ${
                  tab === t.id ? 'bg-slate-950/15 text-slate-950' : 'bg-rose-500/15 text-rose-500'
                }`}
              >
                {t.badge}
              </span>
            ) : null}
          </button>
        ))}
      </div>

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-sm font-medium text-emerald-700 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {/* Optional Vault Drawer */}
      {vaultOpen && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 p-4 flex flex-col sm:flex-row gap-3">
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Secret passphrase (min 6 chars)"
            className="flex-1 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-3.5 py-2 text-sm outline-none focus:border-emerald-500"
          />
          <button
            onClick={handleVaultExport}
            className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Download Encrypted File
          </button>
          <label className="cursor-pointer rounded-xl border border-slate-300 dark:border-white/15 px-4 py-2 text-sm font-semibold text-center hover:bg-slate-100 dark:hover:bg-white/10">
            Restore File
            <input type="file" accept=".enc,.json" className="hidden" onChange={(e) => handleVaultImport(e.target.files?.[0] || null)} />
          </label>
        </div>
      )}

      {/* 1. PROFIT-LEAK RADAR */}
      {tab === 'leaks' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-slate-100/80 dark:bg-white/5 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Thin-Margin Products (&lt;20%)</div>
              <div className="mt-2 text-3xl font-bold tabular-nums text-rose-500">{leakReport.lowMargin.length}</div>
            </div>
            <div className="rounded-2xl bg-slate-100/80 dark:bg-white/5 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Total Discounts Given</div>
              <div className="mt-2 text-3xl font-bold tabular-nums">
                {currency} {leakReport.discountLeak.toLocaleString()}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-100/80 dark:bg-white/5 p-5">
              <div className="text-xs font-medium text-slate-500 dark:text-slate-400">Stockout Risk Items</div>
              <div className="mt-2 text-3xl font-bold tabular-nums text-amber-500">{leakReport.lowStock.length}</div>
            </div>
          </div>

          {leakReport.lowMargin.length === 0 ? (
            <p className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-4 text-sm text-emerald-700 dark:text-emerald-300">
              No margin leaks detected right now. Add products with cost &amp; sell prices to monitor profitability automatically.
            </p>
          ) : (
            <div className="space-y-2">
              {leakReport.lowMargin.slice(0, 6).map((p) => (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 dark:border-white/10 px-4 py-3 text-sm"
                >
                  <div>
                    <div className="font-semibold">{p.name}</div>
                    <div className="text-xs text-slate-500 font-mono">
                      Cost {currency} {p.costPrice} → Sell {currency} {p.sellPrice} ({p.marginPct.toFixed(1)}% margin)
                    </div>
                  </div>
                  <div className="rounded-xl bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-600 dark:text-emerald-300 tabular-nums">
                    Fix to {currency} {p.idealPrice.toFixed(2)} for 28% margin
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. DAILY CASH CLOSING (Z-Report) */}
      {tab === 'closing' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">
              Opening Cash in Drawer ({currency})
              <input
                type="number"
                value={openingFloat}
                onChange={(e) => setOpeningFloat(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-4 py-2.5 text-base font-semibold tabular-nums outline-none focus:border-emerald-500"
              />
            </label>
            <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">
              Actual Cash Counted Tonight ({currency})
              <input
                type="number"
                value={countedCash}
                onChange={(e) => setCountedCash(e.target.value)}
                placeholder="Count notes & enter total"
                className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-4 py-2.5 text-base font-semibold tabular-nums outline-none focus:border-emerald-500"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-slate-100/80 dark:bg-white/5 p-5">
              <div className="text-xs text-slate-500">Expected in Drawer</div>
              <div className="mt-1.5 text-2xl font-bold tabular-nums">
                {currency} {zReport.expected.toFixed(2)}
              </div>
              <div className="mt-1 text-xs text-slate-500">{zReport.txCount} transaction(s) today</div>
            </div>
            <div className="rounded-2xl bg-slate-100/80 dark:bg-white/5 p-5">
              <div className="text-xs text-slate-500">Today In / Out</div>
              <div className="mt-1.5 text-sm font-semibold tabular-nums text-emerald-500">+{currency} {zReport.cashIn.toFixed(2)}</div>
              <div className="text-sm font-semibold tabular-nums text-rose-500">-{currency} {zReport.cashOut.toFixed(2)}</div>
            </div>
            <div className="rounded-2xl bg-slate-100/80 dark:bg-white/5 p-5">
              <div className="text-xs text-slate-500">Difference</div>
              <div
                className={`mt-1.5 text-2xl font-bold tabular-nums ${
                  zReport.actual === null
                    ? 'text-slate-400'
                    : zReport.variance === 0
                    ? 'text-emerald-500'
                    : 'text-rose-500'
                }`}
              >
                {zReport.actual === null
                  ? '—'
                  : zReport.variance === 0
                  ? 'Exact Match'
                  : `${zReport.variance > 0 ? '+' : ''}${currency} ${zReport.variance.toFixed(2)}`}
              </div>
            </div>
          </div>

          <button
            onClick={saveClosingAudit}
            disabled={zReport.actual === null}
            className="rounded-xl bg-emerald-500 px-5 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400 disabled:opacity-40 transition"
          >
            Save Today&apos;s Closing to Cloud
          </button>
        </div>
      )}

      {/* 3. AUTO RESTOCK MESSAGE BUILDER */}
      {tab === 'restock' && (
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <input
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              placeholder="Supplier name (optional)"
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
            />
            <select
              value={orderMultiplier}
              onChange={(e) => setOrderMultiplier(Number(e.target.value))}
              className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
            >
              <option value={2}>Order target: 2× minimum alert</option>
              <option value={3}>Order target: 3× minimum alert</option>
              <option value={4}>Order target: 4× minimum alert</option>
            </select>
          </div>

          {restockDraft.items.length === 0 ? (
            <p className="rounded-2xl bg-emerald-500/10 border border-emerald-500/20 p-4 text-sm text-emerald-700 dark:text-emerald-300">
              All products are above their low-stock threshold. Nothing to reorder right now.
            </p>
          ) : (
            <>
              <pre className="whitespace-pre-wrap rounded-2xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-900/90 p-4 font-mono text-xs leading-relaxed text-slate-800 dark:text-slate-200">
                {restockDraft.text}
              </pre>
              <div className="flex flex-wrap gap-3">
                <button
                  onClick={() => {
                    navigator.clipboard?.writeText(restockDraft.text);
                    flash('Order message copied!');
                  }}
                  className="rounded-xl bg-slate-900 dark:bg-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90"
                >
                  Copy Order Message
                </button>
                <button
                  onClick={() => window.open(`https://wa.me/?text=${encodeURIComponent(restockDraft.text)}`, '_blank')}
                  className="rounded-xl bg-green-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-green-500"
                >
                  Send via WhatsApp
                </button>
                <button
                  onClick={saveDraftPo}
                  className="rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
                >
                  Save Draft PO to Cloud
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* 4. CASH RUNWAY & DAILY TARGET */}
      {tab === 'runway' && (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-3">
            <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">
              Cash on Hand ({currency})
              <input
                type="number"
                value={cashInBank}
                onChange={(e) => setCashInBank(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-4 py-2.5 text-base font-semibold tabular-nums outline-none"
              />
            </label>
            <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">
              Monthly Fixed Costs ({currency})
              <input
                type="number"
                value={monthlyFixed}
                onChange={(e) => setMonthlyFixed(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-4 py-2.5 text-base font-semibold tabular-nums outline-none"
              />
            </label>
            <label className="block text-sm font-medium text-slate-600 dark:text-slate-300">
              Average Gross Margin (%)
              <input
                type="number"
                value={targetMargin}
                onChange={(e) => setTargetMargin(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-slate-900 px-4 py-2.5 text-base font-semibold tabular-nums outline-none"
              />
            </label>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl bg-slate-100/80 dark:bg-white/5 p-5">
              <div className="text-xs text-slate-500">Survival Runway</div>
              <div className="mt-1.5 text-3xl font-bold tabular-nums text-emerald-500">
                {runway.monthsRunway.toFixed(1)} mo
              </div>
            </div>
            <div className="rounded-2xl bg-slate-100/80 dark:bg-white/5 p-5">
              <div className="text-xs text-slate-500">Daily Sales Needed</div>
              <div className="mt-1.5 text-3xl font-bold tabular-nums">
                {currency} {Math.round(runway.dailySalesNeeded).toLocaleString()}
              </div>
            </div>
            <div className="rounded-2xl bg-slate-100/80 dark:bg-white/5 p-5">
              <div className="text-xs text-slate-500">Monthly Break-Even</div>
              <div className="mt-1.5 text-3xl font-bold tabular-nums">
                {currency} {Math.round(runway.monthlySalesNeeded).toLocaleString()}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};
