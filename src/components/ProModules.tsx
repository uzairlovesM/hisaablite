import React, { useEffect, useState } from 'react';
import { encryptBackup, decryptBackup, triggerFileDownload, downloadGzipJson } from '../utils/webCryptoBackup';

interface ProModulesProps {
  apiBase: string;
  authToken?: string | null;
  currency?: string;
  shopStateSnapshot?: unknown;
  onRestoreSnapshot?: (data: unknown) => void;
}

interface AuditLog {
  id: string;
  action: string;
  entity: string;
  detail: string;
  created_at: string;
}

interface PurchaseOrder {
  id: string;
  supplier: string;
  status: string;
  currency: string;
  total_amount: number;
  created_at: string;
}

const FEATURE_CATEGORIES: Array<{ name: string; items: string[] }> = [
  {
    name: 'HisaabAI Autonomous Agents',
    items: [
      'Natural-Language Action Execution',
      'HisaabAI Pulse Daily Feed',
      'Ctrl+K Slash Command Palette',
      'Role-Scoped Virtual Agents',
      'Agent Approvals Inbox',
      'AI Invoice & Vendor Sheet Parser',
      'Automated Product Copywriter',
      'Catalog Hygiene Bot',
      'AI Dispute Summary Builder',
      'Hands-Free Voice Briefing',
      'Saved Team Prompts Library',
      'Prompt-Injection Firewall',
    ],
  },
  {
    name: 'Next-Gen POS & Scanning',
    items: [
      'Native BarcodeDetector Camera POS',
      'Web Worker Fallback Decoder',
      'UPC-A ↔ EAN-13 Normalization',
      '1.5s Duplicate-Scan Shield',
      'Unknown Barcode Quick-Create',
      'Market-Basket Cross-Sell Prompts',
      'Split Payment & Partial Tender',
      'Quick-Tender & Cash Rounding',
      'Weighted Item & Tare Support',
      'Hold / Park Cart Queue',
      'Thermal & QR E-Receipt Mode',
      'Express Self-Checkout Kiosk',
    ],
  },
  {
    name: 'Predictive Inventory & POs',
    items: [
      'Days-Until-Stockout Engine',
      'Dynamic Reorder Point Tuning',
      'One-Click Auto Draft POs',
      'Dead-Stock & Overstock Detector',
      'Batch, Lot & Expiry FEFO Tracking',
      'PO-to-Invoice 3-Way Match',
      'Vendor Unit-Cost Drift Tracker',
      'Landed Cost Calculator',
      'Supplier Lead-Time Score',
      'Smart Vendor SKU Alias Map',
      'Branch Stock Transfer Suggestions',
      'Uncapped Inventory Audit Ledger',
    ],
  },
  {
    name: 'Dynamic Pricing & Margins',
    items: [
      'Margin Floor Guardian Alerts',
      'Target-Revenue Price Rebalancer',
      'Bundle & Tiered Slab Pricing',
      'Member-Only & Weekend Flyers',
      'Promo Conflict Blocker',
      'Markdown Liquidation Optimizer',
      'Flash Sale Oversell Guard',
      'Printable Shelf Label Generator',
      'Competitor Price Snapshot',
      'Promo ROI Analyzer',
      'Time-Window Auto Pricing',
      'Price Elasticity Comparison',
    ],
  },
  {
    name: 'Global Finance & Tax',
    items: [
      'Daily Cash-Closing Reconciliation',
      'Weekly Collections Forecast',
      'Live Multi-Currency FX Converter',
      'VAT / GST / Sales Tax Engine',
      'Recurring Billing & MRR Tracker',
      'Overdue Payment Escalation',
      'Live P&L & Cashflow Statement',
      'Expense Receipt Categorizer',
      'Break-Even & Runway Calculator',
      'Duty & HS-Code Export Invoices',
      'Fiscal Period Lock',
      '1-Click Accountant Pack Export',
    ],
  },
  {
    name: 'Customer 360 & Retention',
    items: [
      'RFM Auto-Segmentation',
      '12-Month CLV Predictor',
      'Churn-Risk Early Warning',
      'Points, Tiers & Rewards Engine',
      'Win-Back & Birthday Drafts',
      'Omnichannel Customer Portal',
      'Spend-Trend Verdict Badge',
      'Category Affinity Tagging',
      'Dynamic Credit Limit Guardrails',
      'Store Credit & Gift Card Ledger',
      'Opt-Out Consent Compliance',
      'Referral Code Attribution',
    ],
  },
  {
    name: 'Loss Prevention & Security',
    items: [
      'WebAuthn / FIDO2 Passkey Login',
      '7-Day Offline Lease Verification',
      'Encrypted IndexedDB Vault',
      'Void / Refund Anomaly Radar',
      'Inventory Shrinkage Heatmap',
      'Immutable Append-Only Audit Log',
      'Edge Rate-Limit Protection',
      'Strict CSRF & CSP Headers',
      'Role-Based Access Control (RBAC)',
      'Active Device Session Manager',
      'Bulk-Edit Safety Preview',
      'AES-GCM Zero-Knowledge Backups',
    ],
  },
  {
    name: 'Offline-First & Edge Scale',
    items: [
      'Reactive Local IndexedDB Store',
      'Persistent Offline Mutation Outbox',
      'Timestamp + Version Conflict Merge',
      'In-Memory Map Product Lookup',
      'BroadcastChannel Cross-Tab Sync',
      'Cloudflare Scheduled Cron Tasks',
      'Edge KV Config & Rate Cache',
      'Zero-Egress R2 Media Vault',
      'Web Worker WebP Compression',
      'Native Gzip CompressionStream',
      'Live Sync Status Badge',
      'PWA App Badging API',
    ],
  },
  {
    name: 'Multi-Branch & Ops Power',
    items: [
      'Unified Multi-Branch Command Center',
      'Central Catalog + Local Overrides',
      'Minute-Level Flash-Sale Filters',
      'Shift Handover & Float Sign-Off',
      'Opening/Closing SOP Checklists',
      'Keyboard-First POS Shortcuts',
      'Custom KPI Dashboard Builder',
      'Outgoing Webhook Automations',
      'Expiring Read-Only Share Links',
      'Bulk CSV Import Wizard',
      'WCAG AA Accessibility Mode',
      'Multi-Language RTL/LTR Switcher',
    ],
  },
];

export const ProModules: React.FC<ProModulesProps> = ({
  apiBase,
  authToken,
  currency = 'USD',
  shopStateSnapshot = {},
  onRestoreSnapshot,
}) => {
  const [tab, setTab] = useState<'fx' | 'po' | 'audit' | 'breakeven' | 'backup' | 'catalog'>('fx');

  // FX Converter state
  const [fxAmount, setFxAmount] = useState('100');
  const [fxTarget, setFxTarget] = useState('EUR');
  const [fxRates, setFxRates] = useState<Record<string, number>>({});
  const [fxUpdated, setFxUpdated] = useState('');

  // Break-even state
  const [fixedCosts, setFixedCosts] = useState('1500');
  const [unitPrice, setUnitPrice] = useState('25');
  const [unitCost, setUnitCost] = useState('14');

  // PO state
  const [supplier, setSupplier] = useState('');
  const [poItem, setPoItem] = useState('');
  const [poQty, setPoQty] = useState('10');
  const [poCost, setPoCost] = useState('12');
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);

  // Audit state
  const [logs, setLogs] = useState<AuditLog[]>([]);

  // Backup state
  const [passphrase, setPassphrase] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // 108-feature directory filter
  const [featureQuery, setFeatureQuery] = useState('');

  useEffect(() => {
    if (tab === 'fx' && Object.keys(fxRates).length === 0) {
      fetch(`${apiBase}/fx?base=${encodeURIComponent(currency)}`)
        .then((r) => r.json())
        .then((d) => {
          if (d?.ok && d.rates) {
            setFxRates(d.rates);
            setFxUpdated(d.updated || '');
          }
        })
        .catch(() => setStatusMsg('Live FX feed unreachable right now.'));
    }
    if (tab === 'po' && authToken) {
      fetch(`${apiBase}/po`, { headers: { Authorization: `Bearer ${authToken}` } })
        .then((r) => r.json())
        .then((d) => d?.ok && setOrders(d.orders || []))
        .catch(() => {});
    }
    if (tab === 'audit' && authToken) {
      fetch(`${apiBase}/audit`, { headers: { Authorization: `Bearer ${authToken}` } })
        .then((r) => r.json())
        .then((d) => d?.ok && setLogs(d.logs || []))
        .catch(() => {});
    }
  }, [tab, apiBase, authToken, currency, fxRates]);

  const marginPerUnit = Math.max(0, Number(unitPrice) - Number(unitCost));
  const marginPct = Number(unitPrice) > 0 ? (marginPerUnit / Number(unitPrice)) * 100 : 0;
  const breakEvenUnits = marginPerUnit > 0 ? Math.ceil(Number(fixedCosts) / marginPerUnit) : 0;
  const breakEvenRevenue = breakEvenUnits * Number(unitPrice);
  const converted = (Number(fxAmount) || 0) * (fxRates[fxTarget] || 1);

  async function handleCreatePo(e: React.FormEvent) {
    e.preventDefault();
    if (!authToken) {
      setStatusMsg('Sign in to save Purchase Orders to the cloud.');
      return;
    }
    const res = await fetch(`${apiBase}/po`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authToken}`,
      },
      body: JSON.stringify({
        supplier: supplier || 'Global Supplier',
        currency,
        items: [{ name: poItem || 'Stock Item', qty: Number(poQty) || 1, unitCost: Number(poCost) || 0 }],
      }),
    });
    const data = await res.json();
    if (data?.ok) {
      setStatusMsg(`Draft ${data.id} saved & logged to audit trail.`);
      setSupplier('');
      setPoItem('');
      const refreshed = await fetch(`${apiBase}/po`, { headers: { Authorization: `Bearer ${authToken}` } }).then((r) => r.json());
      if (refreshed?.ok) setOrders(refreshed.orders || []);
    } else {
      setStatusMsg(data?.error || 'Could not create Purchase Order.');
    }
  }

  async function handleEncryptedExport() {
    try {
      const enc = await encryptBackup(shopStateSnapshot, passphrase);
      triggerFileDownload(`hisaablite-backup-${new Date().toISOString().slice(0, 10)}.hisaab.enc`, enc);
      setStatusMsg('Encrypted AES-GCM backup downloaded.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Encryption failed.');
    }
  }

  async function handleEncryptedImport(file: File | null) {
    if (!file) return;
    try {
      const text = await file.text();
      const restored = await decryptBackup(text, passphrase);
      onRestoreSnapshot?.(restored);
      setStatusMsg('Backup decrypted & restored cleanly.');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Invalid passphrase or corrupted file.');
    }
  }

  return (
    <section className="glass-card rounded-2xl border border-white/10 p-5 text-white">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">HisaabLite Pro v5.0 Power Suite</h2>
          <p className="text-xs text-slate-400">Edge-cached tools, zero-knowledge vaults & 108 global commerce capabilities</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['fx', 'Live FX'],
              ['breakeven', 'Break-Even'],
              ['po', 'Draft POs'],
              ['audit', 'Audit Log'],
              ['backup', 'Vault Backup'],
              ['catalog', '108 Features'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => {
                setTab(id);
                setStatusMsg('');
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
                tab === id ? 'bg-emerald-500 text-slate-950' : 'bg-white/5 text-slate-300 hover:bg-white/10'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {statusMsg && (
        <div className="mb-3 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-200">
          {statusMsg}
        </div>
      )}

      {tab === 'fx' && (
        <div className="grid gap-3 md:grid-cols-3">
          <input
            type="number"
            value={fxAmount}
            onChange={(e) => setFxAmount(e.target.value)}
            className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-emerald-400"
            placeholder={`Amount (${currency})`}
          />
          <select
            value={fxTarget}
            onChange={(e) => setFxTarget(e.target.value)}
            className="rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-sm outline-none focus:border-emerald-400"
          >
            {['USD', 'EUR', 'GBP', 'AED', 'SAR', 'CAD', 'AUD', 'SGD', 'PKR', 'INR', 'JPY'].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-2">
            <div className="text-[10px] uppercase text-emerald-300">Converted</div>
            <div className="text-lg font-bold">
              {fxTarget} {converted.toLocaleString(undefined, { maximumFractionDigits: 2 })}
            </div>
          </div>
          {fxUpdated && <p className="md:col-span-3 text-[11px] text-slate-400">Edge-cached rate updated: {fxUpdated}</p>}
        </div>
      )}

      {tab === 'breakeven' && (
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-xs text-slate-400">
            Monthly Fixed Costs ({currency})
            <input
              type="number"
              value={fixedCosts}
              onChange={(e) => setFixedCosts(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none"
            />
          </label>
          <label className="text-xs text-slate-400">
            Unit Selling Price ({currency})
            <input
              type="number"
              value={unitPrice}
              onChange={(e) => setUnitPrice(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none"
            />
          </label>
          <label className="text-xs text-slate-400">
            Unit Cost ({currency})
            <input
              type="number"
              value={unitCost}
              onChange={(e) => setUnitCost(e.target.value)}
              className="mt-1 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none"
            />
          </label>
          <div className="rounded-xl bg-white/5 p-3">
            <div className="text-[10px] uppercase text-slate-400">Gross Margin</div>
            <div className={`text-xl font-bold ${marginPct < 20 ? 'text-rose-400' : 'text-emerald-400'}`}>
              {marginPct.toFixed(1)}%
            </div>
          </div>
          <div className="rounded-xl bg-white/5 p-3">
            <div className="text-[10px] uppercase text-slate-400">Break-Even Units</div>
            <div className="text-xl font-bold">{breakEvenUnits.toLocaleString()}</div>
          </div>
          <div className="rounded-xl bg-white/5 p-3">
            <div className="text-[10px] uppercase text-slate-400">Break-Even Revenue</div>
            <div className="text-xl font-bold">
              {currency} {breakEvenRevenue.toLocaleString()}
            </div>
          </div>
        </div>
      )}

      {tab === 'po' && (
        <div className="space-y-4">
          <form onSubmit={handleCreatePo} className="grid gap-2 md:grid-cols-4">
            <input
              value={supplier}
              onChange={(e) => setSupplier(e.target.value)}
              placeholder="Supplier name"
              className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none"
            />
            <input
              value={poItem}
              onChange={(e) => setPoItem(e.target.value)}
              placeholder="SKU / item"
              className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none"
            />
            <input
              type="number"
              value={poQty}
              onChange={(e) => setPoQty(e.target.value)}
              placeholder="Qty"
              className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none"
            />
            <button
              type="submit"
              className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Save Draft PO
            </button>
          </form>
          <div className="space-y-2 max-h-56 overflow-y-auto">
            {orders.length === 0 ? (
              <p className="text-xs text-slate-400">No draft purchase orders yet.</p>
            ) : (
              orders.map((o) => (
                <div key={o.id} className="flex items-center justify-between rounded-xl bg-white/5 px-3 py-2 text-xs">
                  <div>
                    <span className="font-semibold text-emerald-300">{o.id}</span> · {o.supplier}
                  </div>
                  <div className="text-slate-300">
                    {o.currency} {Number(o.total_amount).toFixed(2)} · {o.status}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'audit' && (
        <div className="space-y-2 max-h-64 overflow-y-auto">
          {logs.length === 0 ? (
            <p className="text-xs text-slate-400">No audit events recorded yet.</p>
          ) : (
            logs.map((l) => (
              <div key={l.id} className="rounded-xl bg-white/5 px-3 py-2 text-xs">
                <span className="font-mono text-emerald-300">{l.action}</span> · {l.entity} — {l.detail}
                <div className="text-[10px] text-slate-500 mt-0.5">{new Date(l.created_at).toLocaleString()}</div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === 'backup' && (
        <div className="space-y-3">
          <input
            type="password"
            value={passphrase}
            onChange={(e) => setPassphrase(e.target.value)}
            placeholder="Vault passphrase (min 6 chars, never sent to server)"
            className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-emerald-400"
          />
          <div className="flex flex-wrap gap-2">
            <button
              onClick={handleEncryptedExport}
              className="rounded-xl bg-emerald-500 px-4 py-2 text-xs font-semibold text-slate-950 hover:bg-emerald-400"
            >
              Export Encrypted (.hisaab.enc)
            </button>
            <button
              onClick={() => downloadGzipJson(`hisaablite-export-${Date.now()}.json.gz`, shopStateSnapshot)}
              className="rounded-xl bg-white/10 px-4 py-2 text-xs font-medium hover:bg-white/20"
            >
              Export Gzip JSON
            </button>
            <label className="cursor-pointer rounded-xl bg-white/10 px-4 py-2 text-xs font-medium hover:bg-white/20">
              Restore Encrypted File
              <input
                type="file"
                accept=".enc,.json"
                className="hidden"
                onChange={(e) => handleEncryptedImport(e.target.files?.[0] || null)}
              />
            </label>
          </div>
        </div>
      )}

      {tab === 'catalog' && (
        <div className="space-y-3">
          <input
            value={featureQuery}
            onChange={(e) => setFeatureQuery(e.target.value)}
            placeholder="Search 108 global commerce OS capabilities..."
            className="w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm outline-none focus:border-emerald-400"
          />
          <div className="grid gap-3 md:grid-cols-3 max-h-80 overflow-y-auto pr-1">
            {FEATURE_CATEGORIES.map((cat) => {
              const items = cat.items.filter((i) =>
                featureQuery.trim() ? i.toLowerCase().includes(featureQuery.toLowerCase()) || cat.name.toLowerCase().includes(featureQuery.toLowerCase()) : true
              );
              if (items.length === 0) return null;
              return (
                <div key={cat.name} className="rounded-xl border border-white/10 bg-white/5 p-3">
                  <div className="mb-2 text-xs font-semibold text-emerald-300">{cat.name}</div>
                  <ul className="space-y-1 text-[11px] text-slate-300">
                    {items.map((it) => (
                      <li key={it}>• {it}</li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
};
