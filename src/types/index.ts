export type Language = 'en' | 'ur';
export type Theme = 'light' | 'dark';
export type ActiveTab =
  | 'dashboard'
  | 'pos'
  | 'udhaar'
  | 'inventory'
  | 'expenses'
  | 'reports'
  | 'settings';

export type TxType = 'sale' | 'expense' | 'udhaar' | 'repay';
export type ExpenseCategory =
  | 'restock'
  | 'utilities'
  | 'rent'
  | 'staff'
  | 'transport'
  | 'misc';

export interface Product {
  id: string;
  sku: string;
  name: string;
  category: string;
  costPrice: number;
  sellPrice: number;
  qty: number;
  minAlert: number;
  unit: string;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  area: string;
  creditLimit: number;
  note: string;
}

export interface TransactionItem {
  productId: string;
  name: string;
  qty: number;
  unitPrice: number;
  costPrice: number;
}

export interface Transaction {
  id: string;
  date: string; // YYYY-MM-DD
  timestamp: string; // ISO
  type: TxType;
  customerId?: string;
  customerName: string;
  amount: number;
  discount?: number;
  tax?: number;
  category?: ExpenseCategory;
  note: string;
  items?: TransactionItem[];
  paymentMethod: 'cash' | 'udhaar' | 'easypaisa' | 'jazzcash' | 'bank';
}

export interface CartItem {
  product: Product;
  qty: number;
}

export interface ShopSettings {
  shopName: string;
  ownerName: string;
  city: string;
  phone: string;
  currency: string;
  defaultTaxPct: number;
  lowStockDefault: number;
}

export interface AppState {
  products: Product[];
  customers: Customer[];
  transactions: Transaction[];
  settings: ShopSettings;
}

export interface CustomerBalance {
  customer: Customer;
  balance: number;
  totalGiven: number;
  totalRepaid: number;
  lastDate: string;
  oldestUnpaidDate: string;
  overdueDays: number;
  agingBucket: '0-7' | '8-30' | '30+';
  utilizationPct: number;
}

export interface DailyCashflowPoint {
  date: string;
  label: string;
  sales: number;
  expenses: number;
  net: number;
}

export interface ExpenseBreakdownPoint {
  category: ExpenseCategory;
  label: string;
  value: number;
  color: string;
}

export interface InvoiceReceipt {
  id: string;
  date: string;
  customerName: string;
  paymentMethod: string;
  items: TransactionItem[];
  subtotal: number;
  discount: number;
  tax: number;
  total: number;
}
