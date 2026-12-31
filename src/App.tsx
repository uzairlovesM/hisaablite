import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  Bot,
  CheckCircle2,
  ClipboardCopy,
  Cloud,
  Download,
  FileSpreadsheet,
  LayoutDashboard,
  LogOut,
  MessageCircle,
  Minus,
  Moon,
  Package,
  Plus,
  Printer,
  Receipt,
  Search,
  Settings,
  ShoppingCart,
  Sun,
  Trash2,
  Upload,
  Users,
  Wallet,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import AiAdvisorPanel from './components/AiAdvisorPanel.tsx';
import AuthScreen, { type AuthUser } from './components/AuthScreen.tsx';
import type {
  ActiveTab,
  AppState,
  CartItem,
  Customer,
  ExpenseCategory,
  InvoiceReceipt,
  Language,
  Product,
  Theme,
  Transaction,
  TxType,
} from './types/index.ts';
import {
  CATEGORY_LABELS,
  buildWhatsAppMessage,
  computeCashflowSeries,
  computeCustomerBalances,
  computeExpenseBreakdown,
  daysAgoISO,
  exportFullBackupJSON,
  exportTransactionsCSV,
  formatMoney,
  todayISO,
} from './utils/analytics.ts';
import { DICT } from './utils/i18n.ts';

const TOKEN_KEY = 'hisaablite_auth_token';
const WORKER_URL_KEY = 'hisaablite_ai_worker_url';
const DEFAULT_WORKER_URL = 'https://hisaablite-ai-worker.waheed786dar.workers.dev';

function emptyState(): AppState {
  return {
    products: [],
    customers: [],
    transactions: [],
    settings: {
      shopName: 'My Shop',
      ownerName: '',
      city: 'Pindi Bhattian',
      phone: '',
      currency: 'PKR',
      defaultTaxPct: 0,
      lowStockDefault: 8,
    },
  };
}

export default function App() {
  const [workerUrl, setWorkerUrl] = useState<string>(
    () => localStorage.getItem(WORKER_URL_KEY) || DEFAULT_WORKER_URL
  );
  const [authToken, setAuthToken] = useState<string>(() => localStorage.getItem(TOKEN_KEY) || '');
  const [authUser, setAuthUser] = useState<AuthUser | null>(null);
  const [booting, setBooting] = useState<boolean>(() => Boolean(localStorage.getItem(TOKEN_KEY)));
  const [syncStatus, setSyncStatus] = useState<'synced' | 'syncing' | 'offline'>('synced');
  const hydratedRef = useRef(false);

  const [state, setState] = useState<AppState>(emptyState);
  const [tab, setTab] = useState<ActiveTab>('dashboard');
  const [lang, setLang] = useState<Language>('en');
  const [theme, setTheme] = useState<Theme>('light');
  const [toast, setToast] = useState<string | null>(null);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState('');
  const [aiOpen, setAiOpen] = useState(false);

  // POS State
  const [cart, setCart] = useState<CartItem[]>([]);
  const [posSearch, setPosSearch] = useState('');
  const [posCat, setPosCat] = useState('All');
  const [posDiscount, setPosDiscount] = useState(0);
  const [posCustomerId, setPosCustomerId] = useState('');
  const [posMethod, setPosMethod] = useState<'cash' | 'udhaar' | 'easypaisa' | 'jazzcash'>('cash');
  const [activeReceipt, setActiveReceipt] = useState<InvoiceReceipt | null>(null);

  // Udhaar CRM State
  const [udhaarSearch, setUdhaarSearch] = useState('');
  const [agingFilter, setAgingFilter] = useState<'all' | '0-7' | '8-30' | '30+'>('all');
  const [repayModal, setRepayModal] = useState<{ customerId: string; name: string; max: number } | null>(null);
  const [repayAmount, setRepayAmount] = useState('');
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState({ name: '', phone: '', area: '', creditLimit: '5000', note: '' });

  // Inventory State
  const [invSearch, setInvSearch] = useState('');
  const [invCat, setInvCat] = useState('All');
  const [showAddProduct, setShowAddProduct] = useState(false);
  const [newProduct, setNewProduct] = useState({
    sku: '',
    name: '',
    category: 'Grains',
    costPrice: '',
    sellPrice: '',
    qty: '',
    minAlert: '8',
    unit: 'pc',
  });

  // Expenses State
  const [expSearch, setExpSearch] = useState('');
  const [expTypeFilter, setExpTypeFilter] = useState<'all' | TxType>('all');
  const [newExp, setNewExp] = useState({
    customerName: '',
    amount: '',
    category: 'restock' as ExpenseCategory,
    date: todayISO(),
    note: '',
  });

  // Reports State
  const [reportRange, setReportRange] = useState<'7' | '30' | 'all'>('30');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const t = DICT[lang];
  const cur = state.settings.currency || 'PKR';
  const cleanBase = workerUrl.replace(/\/$/, '');

  useEffect(() => {
    localStorage.setItem(WORKER_URL_KEY, workerUrl);
  }, [workerUrl]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  // Restore session & load real shop state from Cloudflare D1
  useEffect(() => {
    if (!authToken) {
      setBooting(false);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const meRes = await fetch(`${cleanBase}/auth/me`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        if (!meRes.ok) throw new Error('Session expired');
        const meData = (await meRes.json()) as { user: AuthUser };

        const stRes = await fetch(`${cleanBase}/data/state`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const stData = (await stRes.json()) as { state?: AppState };
        if (!cancelled) {
          setAuthUser(meData.user);
          if (stData.state) setState(stData.state);
          hydratedRef.current = true;
          setSyncStatus('synced');
        }
      } catch {
        if (!cancelled) {
          localStorage.removeItem(TOKEN_KEY);
          setAuthToken('');
          setAuthUser(null);
        }
      } finally {
        if (!cancelled) setBooting(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [authToken, cleanBase]);

  // Auto-sync real shop changes to Cloudflare D1
  useEffect(() => {
    if (!authToken || !authUser || !hydratedRef.current) return;
    const timer = setTimeout(async () => {
      setSyncStatus('syncing');
      try {
        const res = await fetch(`${cleanBase}/data/state`, {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(state),
        });
        setSyncStatus(res.ok ? 'synced' : 'offline');
      } catch {
        setSyncStatus('offline');
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [state, authToken, authUser, cleanBase]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setCmdOpen(false);
        setActiveReceipt(null);
        setRepayModal(null);
        setAiOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2400);
  }

  async function handleLogout() {
    try {
      await fetch(`${cleanBase}/auth/logout`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${authToken}` },
      });
    } catch {
      // Ignore network errors on logout
    }
    localStorage.removeItem(TOKEN_KEY);
    hydratedRef.current = false;
    setAuthToken('');
    setAuthUser(null);
    setState(emptyState());
  }

  // Computed analytics
  const customerBalances = useMemo(() => computeCustomerBalances(state), [state]);
  const cashflow14 = useMemo(() => computeCashflowSeries(state.transactions, 14), [state.transactions]);
  const expenseMix = useMemo(() => computeExpenseBreakdown(state.transactions), [state.transactions]);

  const categories = useMemo(
    () => ['All', ...Array.from(new Set(state.products.map((p) => p.category)))],
    [state.products]
  );

  const kpis = useMemo(() => {
    const sales = state.transactions
      .filter((x) => x.type === 'sale' || x.type === 'repay')
      .reduce((s, x) => s + x.amount, 0);
    const expenses = state.transactions
      .filter((x) => x.type === 'expense')
      .reduce((s, x) => s + x.amount, 0);
    const profit = sales - expenses;
    const margin = sales > 0 ? Math.round((profit / sales) * 100) : 0;
    const totalGiven = state.transactions
      .filter((x) => x.type === 'udhaar')
      .reduce((s, x) => s + x.amount, 0);
    const totalRepaid = state.transactions
      .filter((x) => x.type === 'repay')
      .reduce((s, x) => s + x.amount, 0);
    const pendingUdhaar = customerBalances.reduce((s, c) => s + c.balance, 0);
    const overdueCount = customerBalances.filter((c) => c.overdueDays >= 7).length;
    const lowStockCount = state.products.filter((p) => p.qty <= p.minAlert).length;
    const stockValue = state.products.reduce((s, p) => s + p.qty * p.costPrice, 0);
    const collectionRate = totalGiven > 0 ? Math.round((totalRepaid / totalGiven) * 100) : 100;
    return {
      sales,
      expenses,
      profit,
      margin,
      pendingUdhaar,
      overdueCount,
      lowStockCount,
      stockValue,
      collectionRate,
    };
  }, [state, customerBalances]);

  const aiShopContext = useMemo(
    () => ({
      shopName: state.settings.shopName,
      city: state.settings.city,
      currency: cur,
      totalCashCollected: kpis.sales,
      totalExpenses: kpis.expenses,
      netCashProfit: kpis.profit,
      marginPct: kpis.margin,
      pendingUdhaar: kpis.pendingUdhaar,
      overdueCustomersCount: kpis.overdueCount,
      collectionRatePct: kpis.collectionRate,
      lowStockCount: kpis.lowStockCount,
      stockValueCost: kpis.stockValue,
      topDebtors: customerBalances
        .filter((c) => c.balance > 0)
        .slice(0, 5)
        .map((c) => ({ name: c.customer.name, balance: c.balance, overdueDays: c.overdueDays })),
      lowStockItems: state.products
        .filter((p) => p.qty <= p.minAlert)
        .map((p) => ({ sku: p.sku, name: p.name, qty: p.qty, minAlert: p.minAlert, costPrice: p.costPrice })),
    }),
    [state.settings, state.products, cur, kpis, customerBalances]
  );

  const reportData = useMemo(() => {
    const cutoff = reportRange === 'all' ? '0000-00-00' : daysAgoISO(Number(reportRange));
    const filtered = state.transactions.filter((tx) => tx.date >= cutoff);
    const cashSales = filtered.filter((tx) => tx.type === 'sale').reduce((s, x) => s + x.amount, 0);
    const creditSales = filtered.filter((tx) => tx.type === 'udhaar').reduce((s, x) => s + x.amount, 0);
    const repayments = filtered.filter((tx) => tx.type === 'repay').reduce((s, x) => s + x.amount, 0);
    const restock = filtered
      .filter((tx) => tx.type === 'expense' && tx.category === 'restock')
      .reduce((s, x) => s + x.amount, 0);
    const opex = filtered
      .filter((tx) => tx.type === 'expense' && tx.category !== 'restock')
      .reduce((s, x) => s + x.amount, 0);
    const grossRevenue = cashSales + repayments;
    const netProfit = grossRevenue - restock - opex;
    return { count: filtered.length, cashSales, creditSales, repayments, restock, opex, grossRevenue, netProfit };
  }, [state.transactions, reportRange]);

  // POS Helpers
  const cartSubtotal = useMemo(
    () => cart.reduce((s, item) => s + item.product.sellPrice * item.qty, 0),
    [cart]
  );
  const cartTax = Math.round(((cartSubtotal - posDiscount) * state.settings.defaultTaxPct) / 100);
  const cartTotal = Math.max(0, cartSubtotal - posDiscount + cartTax);

  function addToCart(product: Product) {
    if (product.qty <= 0) {
      notify('Out of stock!');
      return;
    }
    setCart((prev) => {
      const existing = prev.find((i) => i.product.id === product.id);
      if (existing) {
        if (existing.qty >= product.qty) {
          notify(`Max stock available: ${product.qty}`);
          return prev;
        }
        return prev.map((i) =>
          i.product.id === product.id ? { ...i, qty: i.qty + 1 } : i
        );
      }
      return [...prev, { product, qty: 1 }];
    });
  }

  function updateCartQty(productId: string, delta: number) {
    setCart((prev) =>
      prev
        .map((i) => {
          if (i.product.id !== productId) return i;
          const next = i.qty + delta;
          if (next > i.product.qty) return i;
          return { ...i, qty: next };
        })
        .filter((i) => i.qty > 0)
    );
  }

  function handleCheckout() {
    if (cart.length === 0) return;
    if (posMethod === 'udhaar' && !posCustomerId) {
      notify('Select a customer for Udhaar checkout!');
      return;
    }
    const cust = state.customers.find((c) => c.id === posCustomerId);
    const items = cart.map((i) => ({
      productId: i.product.id,
      name: i.product.name,
      qty: i.qty,
      unitPrice: i.product.sellPrice,
      costPrice: i.product.costPrice,
    }));
    const txId = `INV-${Date.now().toString().slice(-5)}`;
    const newTx: Transaction = {
      id: txId,
      date: todayISO(),
      timestamp: new Date().toISOString(),
      type: posMethod === 'udhaar' ? 'udhaar' : 'sale',
      customerId: cust?.id,
      customerName: cust ? cust.name : 'Walk-in POS Customer',
      amount: cartTotal,
      discount: posDiscount,
      tax: cartTax,
      note: `${cart.length} item(s) POS checkout`,
      items,
      paymentMethod: posMethod,
    };
    const nextProducts = state.products.map((p) => {
      const bought = cart.find((i) => i.product.id === p.id);
      return bought ? { ...p, qty: Math.max(0, p.qty - bought.qty) } : p;
    });
    setState((prev) => ({
      ...prev,
      products: nextProducts,
      transactions: [newTx, ...prev.transactions],
    }));
    setActiveReceipt({
      id: txId,
      date: todayISO(),
      customerName: newTx.customerName,
      paymentMethod: posMethod.toUpperCase(),
      items,
      subtotal: cartSubtotal,
      discount: posDiscount,
      tax: cartTax,
      total: cartTotal,
    });
    setCart([]);
    setPosDiscount(0);
    notify(`Bill ${txId} saved to cloud!`);
  }

  function handleRepaySubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!repayModal) return;
    const amt = Number(repayAmount);
    if (!amt || amt <= 0) return;
    const tx: Transaction = {
      id: `REP-${Date.now().toString().slice(-5)}`,
      date: todayISO(),
      timestamp: new Date().toISOString(),
      type: 'repay',
      customerId: repayModal.customerId,
      customerName: repayModal.name,
      amount: Math.min(amt, repayModal.max),
      note: 'Udhaar repayment',
      paymentMethod: 'cash',
    };
    setState((prev) => ({ ...prev, transactions: [tx, ...prev.transactions] }));
    setRepayModal(null);
    setRepayAmount('');
    notify('Payment recorded!');
  }

  function handleAddCustomer(e: React.FormEvent) {
    e.preventDefault();
    if (!newCustomer.name.trim()) return;
    const cust: Customer = {
      id: `c-${Date.now()}`,
      name: newCustomer.name.trim(),
      phone: newCustomer.phone.trim(),
      area: newCustomer.area.trim() || state.settings.city,
      creditLimit: Number(newCustomer.creditLimit) || 5000,
      note: newCustomer.note.trim(),
    };
    setState((prev) => ({ ...prev, customers: [cust, ...prev.customers] }));
    setNewCustomer({ name: '', phone: '', area: '', creditLimit: '5000', note: '' });
    setShowAddCustomer(false);
    notify('Customer saved!');
  }

  function handleAddProduct(e: React.FormEvent) {
    e.preventDefault();
    if (!newProduct.name.trim()) return;
    const prod: Product = {
      id: `p-${Date.now()}`,
      sku: newProduct.sku.trim() || `SKU-${Math.floor(100 + Math.random() * 900)}`,
      name: newProduct.name.trim(),
      category: newProduct.category,
      costPrice: Number(newProduct.costPrice) || 0,
      sellPrice: Number(newProduct.sellPrice) || 0,
      qty: Number(newProduct.qty) || 0,
      minAlert: Number(newProduct.minAlert) || state.settings.lowStockDefault,
      unit: newProduct.unit || 'pc',
    };
    setState((prev) => ({ ...prev, products: [prod, ...prev.products] }));
    setNewProduct({ sku: '', name: '', category: 'Grains', costPrice: '', sellPrice: '', qty: '', minAlert: '8', unit: 'pc' });
    setShowAddProduct(false);
    notify('Product saved!');
  }

  function adjustProductQty(id: string, delta: number) {
    setState((prev) => ({
      ...prev,
      products: prev.products.map((p) =>
        p.id === id ? { ...p, qty: Math.max(0, p.qty + delta) } : p
      ),
    }));
  }

  function handleAddExpense(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(newExp.amount);
    if (!newExp.customerName.trim() || amt <= 0) return;
    const tx: Transaction = {
      id: `EXP-${Date.now().toString().slice(-5)}`,
      date: newExp.date,
      timestamp: new Date().toISOString(),
      type: 'expense',
      customerName: newExp.customerName.trim(),
      amount: amt,
      category: newExp.category,
      note: newExp.note.trim(),
      paymentMethod: 'cash',
    };
    setState((prev) => ({ ...prev, transactions: [tx, ...prev.transactions] }));
    setNewExp({ customerName: '', amount: '', category: 'restock', date: todayISO(), note: '' });
    notify('Expense saved!');
  }

  function handleDeleteTx(id: string) {
    setState((prev) => ({ ...prev, transactions: prev.transactions.filter((x) => x.id !== id) }));
    notify('Entry deleted');
  }

  function handleImportJSON(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result)) as AppState;
        if (parsed.products && parsed.transactions && parsed.customers) {
          setState(parsed);
          notify('Backup restored & syncing!');
        } else {
          notify('Invalid backup file format.');
        }
      } catch {
        notify('Could not parse JSON file.');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-slate-950 text-white grid place-items-center text-sm font-semibold">
        Loading your shop from cloud…
      </div>
    );
  }

  if (!authToken || !authUser) {
    return (
      <AuthScreen
        workerUrl={workerUrl}
        onAuthenticated={(token, user) => {
          localStorage.setItem(TOKEN_KEY, token);
          setAuthToken(token);
          setAuthUser(user);
          setState((s) => ({
            ...s,
            settings: {
              ...s.settings,
              shopName: user.shopName,
              ownerName: user.ownerName,
              city: user.city,
              currency: user.currency,
              defaultTaxPct: user.defaultTaxPct,
              lowStockDefault: user.lowStockDefault,
            },
          }));
          hydratedRef.current = false;
        }}
      />
    );
  }

  const navItems: { id: ActiveTab; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }[] = [
    { id: 'dashboard', label: t.navDashboard, icon: LayoutDashboard },
    { id: 'pos', label: t.navPos, icon: ShoppingCart, badge: cart.reduce((s, i) => s + i.qty, 0) || undefined },
    { id: 'udhaar', label: t.navUdhaar, icon: Users, badge: kpis.overdueCount || undefined },
    { id: 'inventory', label: t.navInventory, icon: Package, badge: kpis.lowStockCount || undefined },
    { id: 'expenses', label: t.navExpenses, icon: Wallet },
    { id: 'reports', label: t.navReports, icon: BarChart3 },
    { id: 'settings', label: t.navSettings, icon: Settings },
  ];

  const posProducts = state.products.filter(
    (p) =>
      (posCat === 'All' || p.category === posCat) &&
      (p.name.toLowerCase().includes(posSearch.toLowerCase()) ||
        p.sku.toLowerCase().includes(posSearch.toLowerCase()))
  );
  const filteredCustomers = customerBalances.filter(
    (cb) =>
      cb.customer.name.toLowerCase().includes(udhaarSearch.toLowerCase()) &&
      (agingFilter === 'all' || (cb.balance > 0 && cb.agingBucket === agingFilter))
  );
  const filteredProducts = state.products.filter(
    (p) =>
      (invCat === 'All' || p.category === invCat) &&
      (p.name.toLowerCase().includes(invSearch.toLowerCase()) ||
        p.sku.toLowerCase().includes(invSearch.toLowerCase()))
  );
  const filteredLedger = state.transactions.filter(
    (tx) =>
      (expTypeFilter === 'all' || tx.type === expTypeFilter) &&
      (tx.customerName.toLowerCase().includes(expSearch.toLowerCase()) ||
        tx.note.toLowerCase().includes(expSearch.toLowerCase()))
  );

  const cmdMatches = (() => {
    const q = cmdQuery.toLowerCase();
    const aiCmd = { label: 'Open HisaabAI Advisor (Text + Voice)', sub: 'AI Assistant', action: () => setAiOpen(true) };
    const pages = navItems
      .filter((n) => n.label.toLowerCase().includes(q))
      .map((n) => ({ label: `Go to ${n.label}`, sub: 'Navigation', action: () => setTab(n.id) }));
    const custs = state.customers
      .filter((c) => c.name.toLowerCase().includes(q))
      .slice(0, 4)
      .map((c) => ({ label: c.name, sub: 'Customer Udhaar', action: () => { setUdhaarSearch(c.name); setTab('udhaar'); } }));
    const prods = state.products
      .filter((p) => p.name.toLowerCase().includes(q))
      .slice(0, 4)
      .map((p) => ({ label: p.name, sub: `${p.sku} · ${formatMoney(p.sellPrice, cur)}`, action: () => { setPosSearch(p.name); setTab('pos'); } }));
    return [aiCmd, ...pages, ...custs, ...prods].slice(0, 10);
  })();

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Desktop Sidebar */}
      <aside className="no-print hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-slate-900 text-slate-100 border-r border-slate-800 z-30">
        <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-emerald-500 to-emerald-700 grid place-items-center font-extrabold text-white shadow-lg shadow-emerald-900/40">
            HL
          </div>
          <div className="min-w-0">
            <h1 className="font-extrabold text-base tracking-tight truncate">{t.appName}</h1>
            <p className="text-[11px] text-emerald-400 font-medium truncate">Real Cloud Shop OS</p>
          </div>
        </div>
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                  active ? 'bg-emerald-600 text-white shadow-sm' : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="w-4 h-4" />
                  {item.label}
                </span>
                {item.badge ? (
                  <span className={`text-[11px] px-2 py-0.5 rounded-full font-bold ${active ? 'bg-white/20 text-white' : 'bg-rose-500/20 text-rose-300'}`}>
                    {item.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
          <button
            onClick={() => setAiOpen(true)}
            className="w-full mt-2 flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-bold bg-gradient-to-r from-emerald-600 to-teal-600 text-white hover:opacity-95 shadow-sm"
          >
            <Bot className="w-4 h-4" />
            HisaabAI Advisor
          </button>
        </nav>
        <div className="p-4 border-t border-slate-800 text-xs text-slate-400 space-y-1.5">
          <div className="font-semibold text-slate-200 truncate">{state.settings.shopName}</div>
          <div className="truncate">{authUser.email}</div>
          <button onClick={handleLogout} className="mt-1 inline-flex items-center gap-1.5 text-rose-400 hover:text-rose-300 font-semibold">
            <LogOut className="w-3.5 h-3.5" /> Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Topbar */}
        <header className="no-print sticky top-0 z-20 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200 dark:border-slate-800 px-4 lg:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="lg:hidden w-8 h-8 rounded-lg bg-emerald-600 text-white font-extrabold text-xs grid place-items-center shrink-0">
              HL
            </div>
            <button
              onClick={() => setCmdOpen(true)}
              className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 dark:text-slate-400 text-xs sm:text-sm hover:bg-slate-200 dark:hover:bg-slate-700 transition max-w-xs sm:max-w-sm truncate"
            >
              <Search className="w-4 h-4 shrink-0" />
              <span className="truncate">{t.searchPlaceholder}</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <span className={`hidden md:inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold ${
              syncStatus === 'synced' ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300' :
              syncStatus === 'syncing' ? 'bg-amber-100 text-amber-700' : 'bg-rose-100 text-rose-700'
            }`}>
              <Cloud className="w-3 h-3" />
              {syncStatus === 'synced' ? 'Synced' : syncStatus === 'syncing' ? 'Syncing…' : 'Offline'}
            </span>
            <button
              onClick={() => setAiOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-lg bg-slate-900 dark:bg-emerald-600 text-white text-xs font-bold hover:opacity-90"
            >
              <Bot className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">HisaabAI</span>
            </button>
            <button
              onClick={() => setLang((l) => (l === 'en' ? 'ur' : 'en'))}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              {lang === 'en' ? 'Roman Urdu' : 'English'}
            </button>
            <button
              onClick={() => setTheme((th) => (th === 'light' ? 'dark' : 'light'))}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
              aria-label="Toggle theme"
            >
              {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
            </button>
            <button
              onClick={handleLogout}
              className="lg:hidden p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-rose-500"
              aria-label="Sign out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </header>

        {/* Page Content */}
        <main className="flex-1 p-4 lg:p-6 pb-24 lg:pb-8 max-w-7xl w-full mx-auto space-y-5">
          {/* 1. DASHBOARD */}
          {tab === 'dashboard' && (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-xl lg:text-2xl font-extrabold tracking-tight">{state.settings.shopName}</h2>
                  <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                    {state.settings.city} · Live cloud-synced ledger · HisaabAI ready
                  </p>
                </div>
                <div className="flex gap-2">
                  <button
                    onClick={() => setAiOpen(true)}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 dark:bg-slate-800 text-white text-sm font-bold hover:opacity-90 shadow-sm"
                  >
                    <Bot className="w-4 h-4 text-emerald-400" /> Ask HisaabAI
                  </button>
                  <button
                    onClick={() => setTab('pos')}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold hover:bg-emerald-700 shadow-sm"
                  >
                    <Plus className="w-4 h-4" /> New POS Bill
                  </button>
                </div>
              </div>

              {state.products.length === 0 && state.transactions.length === 0 && (
                <div className="bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 rounded-2xl p-6 text-center space-y-3">
                  <h3 className="text-lg font-extrabold text-emerald-800 dark:text-emerald-300">
                    Welcome to your real cloud shop, {authUser.ownerName}!
                  </h3>
                  <p className="text-xs sm:text-sm text-emerald-700/90 dark:text-emerald-200/80 max-w-lg mx-auto">
                    Your account starts clean with zero fake data. Add your first product, customer, or expense — everything syncs privately to your cloud database.
                  </p>
                  <div className="flex flex-wrap justify-center gap-2 pt-1">
                    <button onClick={() => { setShowAddProduct(true); setTab('inventory'); }} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold">
                      + Add First Product
                    </button>
                    <button onClick={() => { setShowAddCustomer(true); setTab('udhaar'); }} className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-emerald-300 dark:border-emerald-800 text-xs font-bold">
                      + Add First Customer
                    </button>
                  </div>
                </div>
              )}

              {/* 6-Card Bento KPI Grid */}
              <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
                {[
                  { label: t.kpiRevenue, val: formatMoney(kpis.sales, cur), sub: 'Cash + Repaid', color: 'text-emerald-600 dark:text-emerald-400', icon: ArrowUpRight },
                  { label: t.kpiExpense, val: formatMoney(kpis.expenses, cur), sub: 'Restock + OpEx', color: 'text-rose-600 dark:text-rose-400', icon: ArrowDownRight },
                  { label: t.kpiProfit, val: formatMoney(kpis.profit, cur), sub: `${t.kpiMargin}: ${kpis.margin}%`, color: kpis.profit >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600', icon: BarChart3 },
                  { label: t.kpiUdhaar, val: formatMoney(kpis.pendingUdhaar, cur), sub: `${kpis.overdueCount} overdue`, color: 'text-amber-600 dark:text-amber-400', icon: Users },
                  { label: t.kpiStockVal, val: formatMoney(kpis.stockValue, cur), sub: `${kpis.lowStockCount} low stock`, color: 'text-blue-600 dark:text-blue-400', icon: Package },
                  { label: t.kpiCollection, val: `${kpis.collectionRate}%`, sub: 'Udhaar recovered', color: 'text-indigo-600 dark:text-indigo-400', icon: CheckCircle2 },
                ].map((card) => {
                  const Icon = card.icon;
                  return (
                    <div key={card.label} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 shadow-sm">
                      <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        <span className="truncate">{card.label}</span>
                        <Icon className="w-4 h-4 shrink-0 opacity-70" />
                      </div>
                      <div className={`text-lg xl:text-xl font-extrabold mt-2 tabular-nums ${card.color}`}>
                        {card.val}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{card.sub}</div>
                    </div>
                  );
                })}
              </div>

              {/* Charts Row */}
              <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <div className="xl:col-span-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                  <h3 className="font-bold text-sm mb-4">{t.chartCashflow}</h3>
                  <div className="h-64 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={cashflow14} margin={{ top: 5, right: 12, left: -12, bottom: 0 }}>
                        <defs>
                          <linearGradient id="gSales" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#059669" stopOpacity={0.35} />
                            <stop offset="95%" stopColor="#059669" stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="gExp" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#e11d48" stopOpacity={0.3} />
                            <stop offset="95%" stopColor="#e11d48" stopOpacity={0} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" strokeOpacity={0.2} />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} stroke="#64748b" />
                        <YAxis tick={{ fontSize: 11 }} stroke="#64748b" />
                        <Tooltip />
                        <Area type="monotone" dataKey="sales" name="Sales" stroke="#059669" strokeWidth={2.5} fill="url(#gSales)" />
                        <Area type="monotone" dataKey="expenses" name="Expenses" stroke="#e11d48" strokeWidth={2} fill="url(#gExp)" />
                      </AreaChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                  <h3 className="font-bold text-sm mb-3">{t.chartExpenseMix}</h3>
                  {expenseMix.length === 0 ? (
                    <p className="text-xs text-slate-500 py-16 text-center">No expenses recorded yet.</p>
                  ) : (
                    <>
                      <div className="h-48 w-full">
                        <ResponsiveContainer width="100%" height="100%">
                          <PieChart>
                            <Pie data={expenseMix} dataKey="value" nameKey="label" innerRadius={48} outerRadius={78} paddingAngle={3}>
                              {expenseMix.map((entry) => (
                                <Cell key={entry.category} fill={entry.color} />
                              ))}
                            </Pie>
                            <Tooltip />
                          </PieChart>
                        </ResponsiveContainer>
                      </div>
                      <div className="space-y-1.5 mt-2">
                        {expenseMix.slice(0, 4).map((e) => (
                          <div key={e.category} className="flex items-center justify-between text-xs">
                            <span className="flex items-center gap-2">
                              <span className="w-2.5 h-2.5 rounded-full" style={{ background: e.color }} />
                              {e.label}
                            </span>
                            <span className="font-bold tabular-nums">{formatMoney(e.value, cur)}</span>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </div>

              {/* Priority Debtors & Smart Alerts */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-bold text-sm">{t.topDebtors}</h3>
                    <button onClick={() => setTab('udhaar')} className="text-xs font-bold text-emerald-600 hover:underline">
                      View All →
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {customerBalances.filter((c) => c.balance > 0).slice(0, 4).map((cb) => (
                      <div key={cb.customer.id} className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60">
                        <div className="min-w-0">
                          <div className="font-bold text-sm truncate">{cb.customer.name}</div>
                          <div className="text-[11px] text-slate-500 dark:text-slate-400">
                            {cb.overdueDays}d overdue · {cb.customer.area}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-extrabold text-sm text-amber-600 dark:text-amber-400 tabular-nums">
                            {formatMoney(cb.balance, cur)}
                          </div>
                          <button
                            onClick={() => {
                              const msg = buildWhatsAppMessage(state.settings.shopName, cb.customer.name, cb.balance, cur, lang);
                              window.open(`https://wa.me/${cb.customer.phone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(msg)}`, '_blank');
                            }}
                            className="text-[11px] font-bold text-emerald-600 hover:underline"
                          >
                            Send Reminder
                          </button>
                        </div>
                      </div>
                    ))}
                    {customerBalances.filter((c) => c.balance > 0).length === 0 && (
                      <p className="text-xs text-slate-500 py-4 text-center">No pending credit balances.</p>
                    )}
                  </div>
                </div>

                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm">
                  <h3 className="font-bold text-sm mb-3">{t.smartAlerts}</h3>
                  <div className="space-y-2.5">
                    {kpis.overdueCount > 0 && (
                      <div className="flex gap-3 p-3.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs">
                        <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold text-rose-700 dark:text-rose-300">{kpis.overdueCount} overdue credit accounts</div>
                          <p className="text-rose-600/90 dark:text-rose-300/80 mt-0.5">
                            Recovering {formatMoney(kpis.pendingUdhaar, cur)} boosts shop cashflow immediately.
                          </p>
                        </div>
                      </div>
                    )}
                    {kpis.lowStockCount > 0 && (
                      <div className="flex gap-3 p-3.5 rounded-xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs">
                        <Package className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <div className="font-bold text-amber-700 dark:text-amber-300">{kpis.lowStockCount} SKUs below reorder alert</div>
                          <p className="text-amber-600/90 dark:text-amber-300/80 mt-0.5">
                            Open Inventory to restock before peak hours.
                          </p>
                        </div>
                      </div>
                    )}
                    <div className="flex gap-3 p-3.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 text-xs">
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                      <div>
                        <div className="font-bold text-emerald-700 dark:text-emerald-300">Cloud Sync + HisaabAI Active</div>
                        <p className="text-emerald-600/90 dark:text-emerald-300/80 mt-0.5">
                          Your records sync securely to the cloud, and HisaabAI supports real-time streaming chat and live voice.
                        </p>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </>
          )}

          {/* 2. POS BILLING */}
          {tab === 'pos' && (
            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
              <div className="xl:col-span-2 space-y-3">
                <div className="flex flex-wrap gap-2">
                  <input value={posSearch} onChange={(e) => setPosSearch(e.target.value)} placeholder="Search SKU or product name…" className="flex-1 min-w-[200px] px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
                  <select value={posCat} onChange={(e) => setPosCat(e.target.value)} className="px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                    {categories.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </div>
                {posProducts.length === 0 ? (
                  <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
                    No products yet. Add your first item in <strong>Inventory</strong>.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {posProducts.map((p) => (
                      <button key={p.id} onClick={() => addToCart(p)} className="text-left bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 hover:border-emerald-500 rounded-2xl p-3.5 shadow-sm transition active:scale-[0.98]">
                        <div className="flex items-center justify-between text-[10px] font-bold text-slate-400">
                          <span>{p.sku}</span>
                          <span className={p.qty <= p.minAlert ? 'text-rose-500' : 'text-emerald-600'}>{p.qty} {p.unit}</span>
                        </div>
                        <div className="font-bold text-sm mt-1 line-clamp-2 min-h-[2.5rem]">{p.name}</div>
                        <div className="mt-2 font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">{formatMoney(p.sellPrice, cur)}</div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm h-fit sticky top-20">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="font-extrabold text-base flex items-center gap-2"><ShoppingCart className="w-4 h-4 text-emerald-600" /> {t.cartTitle}</h3>
                  {cart.length > 0 && <button onClick={() => setCart([])} className="text-xs text-rose-500 font-semibold">Clear</button>}
                </div>
                {cart.length === 0 ? (
                  <p className="text-xs text-slate-500 py-8 text-center">{t.cartEmpty}</p>
                ) : (
                  <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                    {cart.map((item) => (
                      <div key={item.product.id} className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/70">
                        <div className="min-w-0">
                          <div className="text-xs font-bold truncate">{item.product.name}</div>
                          <div className="text-[11px] text-slate-500">{formatMoney(item.product.sellPrice, cur)} × {item.qty}</div>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <button onClick={() => updateCartQty(item.product.id, -1)} className="w-6 h-6 rounded bg-slate-200 dark:bg-slate-700 grid place-items-center"><Minus className="w-3 h-3" /></button>
                          <span className="w-6 text-center text-xs font-bold">{item.qty}</span>
                          <button onClick={() => updateCartQty(item.product.id, 1)} className="w-6 h-6 rounded bg-emerald-600 text-white grid place-items-center"><Plus className="w-3 h-3" /></button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="mt-4 pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                  <div className="flex justify-between"><span className="text-slate-500">{t.subtotal}</span><span className="font-bold tabular-nums">{formatMoney(cartSubtotal, cur)}</span></div>
                  <div className="flex items-center justify-between gap-2"><span className="text-slate-500">{t.discount} ({cur})</span><input type="number" min={0} value={posDiscount} onChange={(e) => setPosDiscount(Math.max(0, Number(e.target.value) || 0))} className="w-24 px-2 py-1 text-right rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent font-bold" /></div>
                  <div className="flex justify-between"><span className="text-slate-500">{t.tax} ({state.settings.defaultTaxPct}%)</span><span className="font-bold tabular-nums">{formatMoney(cartTax, cur)}</span></div>
                  <div className="flex justify-between text-base font-extrabold pt-2 border-t border-slate-200 dark:border-slate-800"><span>{t.total}</span><span className="text-emerald-600 tabular-nums">{formatMoney(cartTotal, cur)}</span></div>
                </div>
                <div className="mt-4 space-y-2">
                  <select value={posMethod} onChange={(e) => setPosMethod(e.target.value as 'cash' | 'udhaar' | 'easypaisa' | 'jazzcash')} className="w-full px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-semibold">
                    <option value="cash">Cash Payment (Naqad)</option>
                    <option value="udhaar">Udhaar (Credit Ledger)</option>
                    <option value="easypaisa">EasyPaisa</option>
                    <option value="jazzcash">JazzCash</option>
                  </select>
                  {posMethod === 'udhaar' && (
                    <select value={posCustomerId} onChange={(e) => setPosCustomerId(e.target.value)} className="w-full px-3 py-2 rounded-xl border border-amber-400 bg-amber-50 dark:bg-amber-950/30 text-xs font-semibold">
                      <option value="">-- Select Customer --</option>
                      {state.customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  )}
                  <button disabled={cart.length === 0} onClick={handleCheckout} className="w-full py-2.5 rounded-xl bg-emerald-600 disabled:opacity-40 text-white font-bold text-sm hover:bg-emerald-700 flex items-center justify-center gap-2">
                    <Receipt className="w-4 h-4" /> {t.addSale}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* 3. UDHAAR CRM */}
          {tab === 'udhaar' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2 flex-1">
                  <input value={udhaarSearch} onChange={(e) => setUdhaarSearch(e.target.value)} placeholder="Search customer…" className="flex-1 min-w-[180px] max-w-sm px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
                  {(['all', '0-7', '8-30', '30+'] as const).map((b) => (
                    <button key={b} onClick={() => setAgingFilter(b)} className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${agingFilter === b ? 'bg-slate-900 text-white border-slate-900 dark:bg-emerald-600' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'}`}>
                      {b === 'all' ? 'All Aging' : `${b}d`}
                    </button>
                  ))}
                </div>
                <button onClick={() => setShowAddCustomer((v) => !v)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 flex items-center gap-1.5">
                  <Plus className="w-4 h-4" /> Add Customer
                </button>
              </div>
              {showAddCustomer && (
                <form onSubmit={handleAddCustomer} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input required placeholder="Full Name" value={newCustomer.name} onChange={(e) => setNewCustomer({ ...newCustomer, name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                  <input placeholder="Phone (92300...)" value={newCustomer.phone} onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                  <input placeholder="Area / Mohalla" value={newCustomer.area} onChange={(e) => setNewCustomer({ ...newCustomer, area: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                  <div className="flex gap-2">
                    <input type="number" placeholder="Credit Limit" value={newCustomer.creditLimit} onChange={(e) => setNewCustomer({ ...newCustomer, creditLimit: e.target.value })} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                    <button type="submit" className="px-4 rounded-lg bg-emerald-600 text-white font-bold text-xs">Save</button>
                  </div>
                </form>
              )}
              {filteredCustomers.length === 0 ? (
                <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-10 text-center text-sm text-slate-500">
                  No customers yet. Click <strong>Add Customer</strong> to start tracking credit.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {filteredCustomers.map((cb) => {
                    const msg = buildWhatsAppMessage(state.settings.shopName, cb.customer.name, cb.balance, cur, lang);
                    return (
                      <div key={cb.customer.id} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm flex flex-col justify-between gap-4">
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h4 className="font-extrabold text-sm">{cb.customer.name}</h4>
                              <p className="text-[11px] text-slate-500">{cb.customer.area} · Limit {formatMoney(cb.customer.creditLimit, cur)}</p>
                            </div>
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${cb.balance === 0 ? 'bg-emerald-100 text-emerald-700' : cb.overdueDays > 30 ? 'bg-rose-100 text-rose-700' : cb.overdueDays > 7 ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>
                              {cb.balance === 0 ? 'Cleared' : `${cb.overdueDays}d (${cb.agingBucket})`}
                            </span>
                          </div>
                          <div className="mt-4 flex items-baseline justify-between">
                            <span className="text-xs text-slate-500">Pending Balance</span>
                            <span className="text-xl font-extrabold text-amber-600 dark:text-amber-400 tabular-nums">{formatMoney(cb.balance, cur)}</span>
                          </div>
                          <div className="mt-2 h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className={`h-full rounded-full ${cb.utilizationPct > 80 ? 'bg-rose-500' : cb.utilizationPct > 50 ? 'bg-amber-500' : 'bg-emerald-500'}`} style={{ width: `${cb.utilizationPct}%` }} />
                          </div>
                        </div>
                        {cb.balance > 0 && (
                          <div className="flex flex-wrap gap-2">
                            <button onClick={() => { setRepayModal({ customerId: cb.customer.id, name: cb.customer.name, max: cb.balance }); setRepayAmount(String(cb.balance)); }} className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700">{t.payReceived}</button>
                            <button onClick={() => window.open(`https://wa.me/${cb.customer.phone.replace(/[^\d]/g, '')}?text=${encodeURIComponent(msg)}`, '_blank')} className="px-3 py-2 rounded-xl bg-green-600 text-white text-xs font-bold hover:bg-green-700 flex items-center gap-1"><MessageCircle className="w-3.5 h-3.5" /> {t.waRemind}</button>
                            <button onClick={() => { navigator.clipboard?.writeText(msg); notify('Reminder copied!'); }} className="p-2 rounded-xl border border-slate-200 dark:border-slate-700"><ClipboardCopy className="w-3.5 h-3.5" /></button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* 4. INVENTORY */}
          {tab === 'inventory' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-2 flex-1">
                  <input value={invSearch} onChange={(e) => setInvSearch(e.target.value)} placeholder="Search SKU or product…" className="flex-1 min-w-[180px] max-w-sm px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm" />
                  <select value={invCat} onChange={(e) => setInvCat(e.target.value)} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                    {categories.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </div>
                <button onClick={() => setShowAddProduct((v) => !v)} className="px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 flex items-center gap-1.5">
                  <Plus className="w-4 h-4" /> Add Product
                </button>
              </div>
              {showAddProduct && (
                <form onSubmit={handleAddProduct} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <input placeholder="SKU (auto)" value={newProduct.sku} onChange={(e) => setNewProduct({ ...newProduct, sku: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
                  <input required placeholder="Product Name" value={newProduct.name} onChange={(e) => setNewProduct({ ...newProduct, name: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
                  <input placeholder="Category" value={newProduct.category} onChange={(e) => setNewProduct({ ...newProduct, category: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
                  <input required type="number" placeholder="Cost Price" value={newProduct.costPrice} onChange={(e) => setNewProduct({ ...newProduct, costPrice: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
                  <input required type="number" placeholder="Sell Price" value={newProduct.sellPrice} onChange={(e) => setNewProduct({ ...newProduct, sellPrice: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
                  <input required type="number" placeholder="Stock Qty" value={newProduct.qty} onChange={(e) => setNewProduct({ ...newProduct, qty: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
                  <input type="number" placeholder="Alert At" value={newProduct.minAlert} onChange={(e) => setNewProduct({ ...newProduct, minAlert: e.target.value })} className="px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-xs" />
                  <button type="submit" className="rounded-lg bg-emerald-600 text-white font-bold text-xs py-2">Save Product</button>
                </form>
              )}
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] uppercase tracking-wider text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Product / SKU</th>
                        <th className="px-4 py-3 text-right">Cost</th>
                        <th className="px-4 py-3 text-right">Sell</th>
                        <th className="px-4 py-3 text-right">Margin</th>
                        <th className="px-4 py-3 text-right">Stock</th>
                        <th className="px-4 py-3">Status</th>
                        <th className="px-4 py-3">Restock</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredProducts.map((p) => {
                        const margin = p.sellPrice > 0 ? Math.round(((p.sellPrice - p.costPrice) / p.sellPrice) * 100) : 0;
                        const low = p.qty <= p.minAlert;
                        return (
                          <tr key={p.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                            <td className="px-4 py-3"><div className="font-bold">{p.name}</div><div className="text-[11px] text-slate-500">{p.sku} · {p.category}</div></td>
                            <td className="px-4 py-3 text-right tabular-nums">{formatMoney(p.costPrice, cur)}</td>
                            <td className="px-4 py-3 text-right font-bold tabular-nums">{formatMoney(p.sellPrice, cur)}</td>
                            <td className="px-4 py-3 text-right text-emerald-600 font-bold">{margin}%</td>
                            <td className="px-4 py-3 text-right font-extrabold tabular-nums">{p.qty} {p.unit}</td>
                            <td className="px-4 py-3"><span className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${low ? 'bg-rose-100 text-rose-700' : 'bg-emerald-100 text-emerald-700'}`}>{low ? t.lowStock : t.healthy}</span></td>
                            <td className="px-4 py-3"><div className="flex gap-1"><button onClick={() => adjustProductQty(p.id, -1)} className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold">-1</button><button onClick={() => adjustProductQty(p.id, 5)} className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-bold">+5</button></div></td>
                          </tr>
                        );
                      })}
                      {filteredProducts.length === 0 && (
                        <tr><td colSpan={7} className="px-4 py-8 text-center text-slate-500 text-xs">No products found.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 5. EXPENSES & CASHBOOK */}
          {tab === 'expenses' && (
            <div className="space-y-4">
              <form onSubmit={handleAddExpense} className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-5 shadow-sm grid grid-cols-1 sm:grid-cols-5 gap-3">
                <input required placeholder="Expense / Supplier Name" value={newExp.customerName} onChange={(e) => setNewExp({ ...newExp, customerName: e.target.value })} className="sm:col-span-2 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                <input required type="number" min={1} placeholder={`Amount (${cur})`} value={newExp.amount} onChange={(e) => setNewExp({ ...newExp, amount: e.target.value })} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                <select value={newExp.category} onChange={(e) => setNewExp({ ...newExp, category: e.target.value as ExpenseCategory })} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                  {(Object.keys(CATEGORY_LABELS) as ExpenseCategory[]).map((cat) => <option key={cat} value={cat}>{CATEGORY_LABELS[cat]}</option>)}
                </select>
                <button type="submit" className="rounded-xl bg-rose-600 text-white font-bold text-sm py-2 hover:bg-rose-700">+ Log Expense</button>
              </form>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl overflow-hidden shadow-sm">
                <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap gap-2">
                  <input value={expSearch} onChange={(e) => setExpSearch(e.target.value)} placeholder="Search all cashbook entries…" className="flex-1 min-w-[180px] px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-sm" />
                  <select value={expTypeFilter} onChange={(e) => setExpTypeFilter(e.target.value as 'all' | TxType)} className="px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm">
                    <option value="all">All Types</option>
                    <option value="sale">Cash Sale</option>
                    <option value="expense">Expense</option>
                    <option value="udhaar">Udhaar Given</option>
                    <option value="repay">Repayment</option>
                  </select>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 dark:bg-slate-800/80 text-[11px] uppercase text-slate-500">
                      <tr><th className="px-4 py-3">Date</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Description</th><th className="px-4 py-3 text-right">Amount</th><th className="px-4 py-3 text-right">Del</th></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                      {filteredLedger.map((tx) => (
                        <tr key={tx.id}>
                          <td className="px-4 py-2.5 text-xs text-slate-500">{tx.date}</td>
                          <td className="px-4 py-2.5"><span className={`px-2 py-0.5 rounded-full text-[11px] font-bold uppercase ${tx.type === 'sale' ? 'bg-emerald-100 text-emerald-700' : tx.type === 'expense' ? 'bg-rose-100 text-rose-700' : tx.type === 'udhaar' ? 'bg-amber-100 text-amber-700' : 'bg-blue-100 text-blue-700'}`}>{tx.type}</span></td>
                          <td className="px-4 py-2.5"><div className="font-semibold">{tx.customerName}</div>{tx.note && <div className="text-[11px] text-slate-500">{tx.note}</div>}</td>
                          <td className="px-4 py-2.5 text-right font-bold tabular-nums">{formatMoney(tx.amount, cur)}</td>
                          <td className="px-4 py-2.5 text-right"><button onClick={() => handleDeleteTx(tx.id)} className="text-rose-500 hover:text-rose-700 p-1"><Trash2 className="w-4 h-4" /></button></td>
                        </tr>
                      ))}
                      {filteredLedger.length === 0 && (
                        <tr><td colSpan={5} className="px-4 py-8 text-center text-slate-500 text-xs">No transactions logged yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* 6. P&L REPORTS */}
          {tab === 'reports' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 no-print">
                <div className="flex gap-2">
                  {(['7', '30', 'all'] as const).map((r) => (
                    <button key={r} onClick={() => setReportRange(r)} className={`px-3.5 py-1.5 rounded-xl text-xs font-bold border ${reportRange === r ? 'bg-slate-900 text-white border-slate-900 dark:bg-emerald-600' : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700'}`}>
                      {r === 'all' ? 'All Time' : `Last ${r} Days`}
                    </button>
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  <button onClick={() => { exportTransactionsCSV(state); notify('CSV exported!'); }} className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-1.5"><FileSpreadsheet className="w-3.5 h-3.5" /> {t.exportCsv}</button>
                  <button onClick={() => { exportFullBackupJSON(state); notify('JSON backup saved!'); }} className="px-3 py-1.5 rounded-xl bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5"><Download className="w-3.5 h-3.5" /> {t.exportJson}</button>
                  <button onClick={() => fileInputRef.current?.click()} className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5"><Upload className="w-3.5 h-3.5" /> {t.importJson}</button>
                  <input ref={fileInputRef} type="file" accept=".json" onChange={handleImportJSON} className="hidden" />
                  <button onClick={() => window.print()} className="px-3 py-1.5 rounded-xl border border-slate-300 dark:border-slate-700 text-xs font-bold flex items-center gap-1.5"><Printer className="w-3.5 h-3.5" /> {t.printReport}</button>
                </div>
              </div>
              <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm">
                <h3 className="text-lg font-extrabold mb-1">Profit &amp; Loss Statement</h3>
                <p className="text-xs text-slate-500 mb-4">{state.settings.shopName} · {reportData.count} entries analyzed</p>
                <table className="w-full text-sm">
                  <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                    <tr><td className="py-2.5">Cash &amp; Mobile Wallet Sales</td><td className="py-2.5 text-right font-bold tabular-nums">{formatMoney(reportData.cashSales, cur)}</td></tr>
                    <tr><td className="py-2.5">Udhaar Repayments Collected</td><td className="py-2.5 text-right font-bold tabular-nums">{formatMoney(reportData.repayments, cur)}</td></tr>
                    <tr className="bg-emerald-50 dark:bg-emerald-950/30"><td className="py-2.5 font-extrabold">Total Cash Inflow</td><td className="py-2.5 text-right font-extrabold text-emerald-700 dark:text-emerald-400 tabular-nums">{formatMoney(reportData.grossRevenue, cur)}</td></tr>
                    <tr><td className="py-2.5">Cost of Goods / Restock</td><td className="py-2.5 text-right font-bold text-rose-600 tabular-nums">- {formatMoney(reportData.restock, cur)}</td></tr>
                    <tr><td className="py-2.5">Operating Expenses (Utilities, Rent, Wages)</td><td className="py-2.5 text-right font-bold text-rose-600 tabular-nums">- {formatMoney(reportData.opex, cur)}</td></tr>
                    <tr className="bg-slate-100 dark:bg-slate-800 text-base"><td className="py-3 font-extrabold">Net Cash Profit</td><td className="py-3 text-right font-extrabold tabular-nums">{formatMoney(reportData.netProfit, cur)}</td></tr>
                    <tr><td className="py-2.5 text-amber-600">Credit Sales Issued (Memo — pending collection)</td><td className="py-2.5 text-right font-bold text-amber-600 tabular-nums">{formatMoney(reportData.creditSales, cur)}</td></tr>
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* 7. SETTINGS */}
          {tab === 'settings' && (
            <div className="max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
              <h3 className="text-lg font-extrabold">Shop &amp; Cloud Configuration</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                <div><label className="text-xs font-bold text-slate-500">Shop Name</label><input value={state.settings.shopName} onChange={(e) => setState((s) => ({ ...s, settings: { ...s.settings, shopName: e.target.value } }))} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent" /></div>
                <div><label className="text-xs font-bold text-slate-500">Owner Name</label><input value={state.settings.ownerName} onChange={(e) => setState((s) => ({ ...s, settings: { ...s.settings, ownerName: e.target.value } }))} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent" /></div>
                <div><label className="text-xs font-bold text-slate-500">City</label><input value={state.settings.city} onChange={(e) => setState((s) => ({ ...s, settings: { ...s.settings, city: e.target.value } }))} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent" /></div>
                <div><label className="text-xs font-bold text-slate-500">Currency</label><input value={state.settings.currency} onChange={(e) => setState((s) => ({ ...s, settings: { ...s.settings, currency: e.target.value.toUpperCase() } }))} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent" /></div>
                <div><label className="text-xs font-bold text-slate-500">Default Tax %</label><input type="number" min={0} max={50} value={state.settings.defaultTaxPct} onChange={(e) => setState((s) => ({ ...s, settings: { ...s.settings, defaultTaxPct: Number(e.target.value) || 0 } }))} className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent" /></div>
                <div className="sm:col-span-2"><label className="text-xs font-bold text-slate-500">Cloud API Endpoint</label><input value={workerUrl} onChange={(e) => setWorkerUrl(e.target.value)} className="w-full mt-1 px-3 py-2 rounded-xl border border-emerald-400 dark:border-emerald-700 bg-transparent text-xs font-mono" /></div>
              </div>
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex flex-wrap gap-3">
                <button onClick={() => { if (confirm('Wipe all records from your cloud shop?')) { setState((s) => ({ ...s, products: [], customers: [], transactions: [] })); notify('Cloud records cleared.'); } }} className="px-4 py-2 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-1.5">
                  <Trash2 className="w-3.5 h-3.5" /> Wipe Cloud Records
                </button>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Floating HisaabAI Button */}
      <button onClick={() => setAiOpen((v) => !v)} className="no-print fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-40 p-3.5 rounded-full bg-gradient-to-br from-emerald-600 to-teal-700 text-white shadow-xl shadow-emerald-900/30 hover:scale-105 transition" aria-label="Open HisaabAI">
        <Bot className="w-6 h-6" />
      </button>

      {/* HisaabAI Drawer */}
      {aiOpen && (
        <div className="no-print fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-end sm:items-center justify-center sm:justify-end p-2 sm:p-6" onClick={() => setAiOpen(false)}>
          <div className="w-full max-w-md" onClick={(e) => e.stopPropagation()}>
            <AiAdvisorPanel workerUrl={workerUrl} shopContext={aiShopContext} lang={lang} onClose={() => setAiOpen(false)} />
          </div>
        </div>
      )}

      {/* Mobile Bottom Nav */}
      <nav className="no-print lg:hidden fixed bottom-0 inset-x-0 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 z-30 flex justify-around px-1 py-1.5">
        {navItems.slice(0, 6).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button key={item.id} onClick={() => setTab(item.id)} className={`flex flex-col items-center gap-0.5 px-2 py-1 rounded-xl text-[10px] font-bold ${active ? 'text-emerald-600 dark:text-emerald-400' : 'text-slate-500'}`}>
              <Icon className="w-4 h-4" />
              <span className="truncate max-w-[54px]">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {/* Command Palette */}
      {cmdOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-start justify-center pt-20 p-4" onClick={() => setCmdOpen(false)}>
          <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 px-4 py-3 border-b border-slate-200 dark:border-slate-800">
              <Search className="w-4 h-4 text-slate-400" />
              <input autoFocus value={cmdQuery} onChange={(e) => setCmdQuery(e.target.value)} placeholder="Jump to page, customer, or SKU…" className="flex-1 bg-transparent outline-none text-sm" />
              <button onClick={() => setCmdOpen(false)}><X className="w-4 h-4 text-slate-400" /></button>
            </div>
            <div className="max-h-72 overflow-y-auto p-2 space-y-1">
              {cmdMatches.map((m, idx) => (
                <button key={`${m.label}-${idx}`} onClick={() => { m.action(); setCmdOpen(false); setCmdQuery(''); }} className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-between">
                  <span className="text-sm font-semibold">{m.label}</span>
                  <span className="text-[11px] text-slate-400">{m.sub}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Repayment Modal */}
      {repayModal && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setRepayModal(null)}>
          <form onSubmit={handleRepaySubmit} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-2xl p-5 space-y-4 border border-slate-200 dark:border-slate-800 shadow-2xl">
            <h3 className="font-extrabold text-base">Receive Payment — {repayModal.name}</h3>
            <p className="text-xs text-slate-500">Maximum pending: {formatMoney(repayModal.max, cur)}</p>
            <input required type="number" min={1} max={repayModal.max} value={repayAmount} onChange={(e) => setRepayAmount(e.target.value)} className="w-full px-3 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent font-bold text-lg" />
            <div className="flex gap-2">
              <button type="button" onClick={() => setRepayModal(null)} className="flex-1 py-2 rounded-xl border border-slate-300 dark:border-slate-700 text-sm font-bold">Cancel</button>
              <button type="submit" className="flex-1 py-2 rounded-xl bg-emerald-600 text-white text-sm font-bold">Confirm</button>
            </div>
          </form>
        </div>
      )}

      {/* Printable Receipt Modal */}
      {activeReceipt && (
        <div className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4" onClick={() => setActiveReceipt(null)}>
          <div onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-white text-slate-900 rounded-2xl p-5 shadow-2xl space-y-3">
            <div className="text-center border-b border-dashed border-slate-300 pb-3">
              <h3 className="font-extrabold text-lg">{state.settings.shopName}</h3>
              <p className="text-xs text-slate-500">{state.settings.city} · Receipt {activeReceipt.id}</p>
              <p className="text-xs text-slate-500">{activeReceipt.date} · {activeReceipt.customerName}</p>
            </div>
            <div className="space-y-1 text-xs">
              {activeReceipt.items.map((it) => (
                <div key={it.productId} className="flex justify-between">
                  <span>{it.name} × {it.qty}</span>
                  <span className="font-bold tabular-nums">{formatMoney(it.unitPrice * it.qty, cur)}</span>
                </div>
              ))}
            </div>
            <div className="border-t border-dashed border-slate-300 pt-2 space-y-1 text-xs">
              <div className="flex justify-between"><span>Subtotal</span><span>{formatMoney(activeReceipt.subtotal, cur)}</span></div>
              {activeReceipt.discount > 0 && <div className="flex justify-between"><span>Discount</span><span>- {formatMoney(activeReceipt.discount, cur)}</span></div>}
              {activeReceipt.tax > 0 && <div className="flex justify-between"><span>Tax</span><span>{formatMoney(activeReceipt.tax, cur)}</span></div>}
              <div className="flex justify-between font-extrabold text-base pt-1"><span>TOTAL ({activeReceipt.paymentMethod})</span><span>{formatMoney(activeReceipt.total, cur)}</span></div>
            </div>
            <div className="flex gap-2 pt-2 no-print">
              <button onClick={() => window.print()} className="flex-1 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center gap-1.5"><Printer className="w-3.5 h-3.5" /> {t.printReceipt}</button>
              <button onClick={() => setActiveReceipt(null)} className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-bold">Close</button>
            </div>
          </div>
        </div>
      )}

      {/* Toast */}
      {toast && (
        <div className="fixed top-16 right-4 z-50 bg-slate-900 dark:bg-emerald-600 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-xl">
          {toast}
        </div>
      )}
    </div>
  );
}
