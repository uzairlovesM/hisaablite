import type { AppState } from '../types/index.ts';

function isoDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().split('T')[0];
}

export function createSeedState(): AppState {
  return {
    settings: {
      shopName: 'Madina General Store (Demo)',
      ownerName: 'M. Waheed',
      city: 'Pindi Bhattian',
      phone: '923000000000',
      currency: 'PKR',
      defaultTaxPct: 0,
      lowStockDefault: 8,
    },
    products: [
      { id: 'p1', sku: 'GR-101', name: 'Wheat Flour (Atta) 10kg', category: 'Grains', costPrice: 1220, sellPrice: 1350, qty: 18, minAlert: 6, unit: 'bag' },
      { id: 'p2', sku: 'GR-102', name: 'Sugar (Cheeni) 1kg', category: 'Grains', costPrice: 138, sellPrice: 155, qty: 4, minAlert: 15, unit: 'kg' },
      { id: 'p3', sku: 'GR-103', name: 'Basmati Rice Super 1kg', category: 'Grains', costPrice: 295, sellPrice: 340, qty: 24, minAlert: 10, unit: 'kg' },
      { id: 'p4', sku: 'OL-201', name: 'Cooking Oil 1L Pouch', category: 'Oils', costPrice: 495, sellPrice: 540, qty: 5, minAlert: 12, unit: 'pouch' },
      { id: 'p5', sku: 'OL-202', name: 'Banaspati Ghee 1kg', category: 'Oils', costPrice: 485, sellPrice: 530, qty: 14, minAlert: 8, unit: 'pack' },
      { id: 'p6', sku: 'BV-301', name: 'Tapal Danedar Tea 450g', category: 'Beverages', costPrice: 780, sellPrice: 860, qty: 11, minAlert: 5, unit: 'box' },
      { id: 'p7', sku: 'BV-302', name: 'Milk Tetra Pack 1L', category: 'Dairy', costPrice: 265, sellPrice: 295, qty: 6, minAlert: 18, unit: 'pack' },
      { id: 'p8', sku: 'PC-401', name: 'Bath Soap 3-Pack', category: 'Household', costPrice: 340, sellPrice: 390, qty: 16, minAlert: 6, unit: 'pack' },
      { id: 'p9', sku: 'PC-402', name: 'Washing Powder 1kg', category: 'Household', costPrice: 440, sellPrice: 510, qty: 3, minAlert: 8, unit: 'bag' },
      { id: 'p10', sku: 'SN-501', name: 'Biscuit Family Pack', category: 'Snacks', costPrice: 110, sellPrice: 130, qty: 28, minAlert: 10, unit: 'pack' },
      { id: 'p11', sku: 'ST-601', name: 'Register Notebook 200pg', category: 'Stationery', costPrice: 160, sellPrice: 210, qty: 22, minAlert: 8, unit: 'pc' },
      { id: 'p12', sku: 'DR-303', name: 'Eggs (Dozen)', category: 'Dairy', costPrice: 310, sellPrice: 360, qty: 2, minAlert: 8, unit: 'doz' },
    ],
    customers: [
      { id: 'c1', name: 'Tariq Mahmood (Demo)', phone: '', area: 'Main Bazaar', creditLimit: 10000, note: 'Monthly salary settlement' },
      { id: 'c2', name: 'Salman Bhatti (Demo)', phone: '', area: 'Mohalla Sharifpura', creditLimit: 6000, note: 'Weekly Friday payment' },
      { id: 'c3', name: 'Ayesha Clinic Tea (Demo)', phone: '', area: 'College Road', creditLimit: 8000, note: 'Daily tea & milk order' },
      { id: 'c4', name: 'Kamran Electrician (Demo)', phone: '', area: 'Lahore Road', creditLimit: 5000, note: 'Frequent morning stops' },
      { id: 'c5', name: 'Nadeem Tuition Center (Demo)', phone: '', area: 'Model Town', creditLimit: 12000, note: 'Stationery bulk credit' },
      { id: 'c6', name: 'Haji Akram (Demo)', phone: '', area: 'Station Road', creditLimit: 7500, note: 'Trusted long-term neighbor' },
    ],
    transactions: [
      { id: 'tx-1', date: isoDaysAgo(34), timestamp: new Date().toISOString(), type: 'udhaar', customerId: 'c4', customerName: 'Kamran Electrician (Demo)', amount: 3400, note: 'Monthly grocery credit (Demo)', paymentMethod: 'udhaar' },
      { id: 'tx-2', date: isoDaysAgo(21), timestamp: new Date().toISOString(), type: 'udhaar', customerId: 'c1', customerName: 'Tariq Mahmood (Demo)', amount: 6800, note: 'Atta, oil & tea monthly pack', paymentMethod: 'udhaar' },
      { id: 'tx-3', date: isoDaysAgo(18), timestamp: new Date().toISOString(), type: 'repay', customerId: 'c1', customerName: 'Tariq Mahmood (Demo)', amount: 1500, note: 'Partial cash repayment', paymentMethod: 'cash' },
      { id: 'tx-4', date: isoDaysAgo(13), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Morning Sales', amount: 12400, note: 'Grocery retail sales', paymentMethod: 'cash' },
      { id: 'tx-5', date: isoDaysAgo(13), timestamp: new Date().toISOString(), type: 'expense', customerName: 'Wholesale Mandi Restock', amount: 9800, category: 'restock', note: 'Flour & rice bags', paymentMethod: 'cash' },
      { id: 'tx-6', date: isoDaysAgo(12), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 14650, note: 'Weekend peak retail', paymentMethod: 'cash' },
      { id: 'tx-7', date: isoDaysAgo(11), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 9800, note: 'Daily grocery', paymentMethod: 'easypaisa' },
      { id: 'tx-8', date: isoDaysAgo(11), timestamp: new Date().toISOString(), type: 'expense', customerName: 'Electricity Bill (FESCO)', amount: 4200, category: 'utilities', note: 'Shop meter bill', paymentMethod: 'bank' },
      { id: 'tx-9', date: isoDaysAgo(10), timestamp: new Date().toISOString(), type: 'udhaar', customerId: 'c2', customerName: 'Salman Bhatti (Demo)', amount: 3250, note: 'Oil, ghee & sugar', paymentMethod: 'udhaar' },
      { id: 'tx-10', date: isoDaysAgo(10), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 11200, note: 'Mixed counter sales', paymentMethod: 'cash' },
      { id: 'tx-11', date: isoDaysAgo(9), timestamp: new Date().toISOString(), type: 'expense', customerName: 'Delivery Rickshaw Fare', amount: 950, category: 'transport', note: 'Stock loading from mandi', paymentMethod: 'cash' },
      { id: 'tx-12', date: isoDaysAgo(9), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 13100, note: 'Daily counter sales', paymentMethod: 'cash' },
      { id: 'tx-13', date: isoDaysAgo(8), timestamp: new Date().toISOString(), type: 'udhaar', customerId: 'c5', customerName: 'Nadeem Tuition Center (Demo)', amount: 5250, note: '25 Register notebooks', paymentMethod: 'udhaar' },
      { id: 'tx-14', date: isoDaysAgo(8), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 10900, note: 'Retail sales', paymentMethod: 'jazzcash' },
      { id: 'tx-15', date: isoDaysAgo(7), timestamp: new Date().toISOString(), type: 'expense', customerName: 'Shop Rent Share', amount: 8500, category: 'rent', note: 'Half-month advance', paymentMethod: 'cash' },
      { id: 'tx-16', date: isoDaysAgo(6), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 15800, note: 'Strong evening rush', paymentMethod: 'cash' },
      { id: 'tx-17', date: isoDaysAgo(6), timestamp: new Date().toISOString(), type: 'repay', customerId: 'c2', customerName: 'Salman Bhatti (Demo)', amount: 1200, note: 'Friday repayment', paymentMethod: 'easypaisa' },
      { id: 'tx-18', date: isoDaysAgo(5), timestamp: new Date().toISOString(), type: 'expense', customerName: 'Dairy & Cooking Oil', amount: 11200, category: 'restock', note: 'Supplier restock', paymentMethod: 'cash' },
      { id: 'tx-19', date: isoDaysAgo(5), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 13450, note: 'Counter sales', paymentMethod: 'cash' },
      { id: 'tx-20', date: isoDaysAgo(4), timestamp: new Date().toISOString(), type: 'udhaar', customerId: 'c3', customerName: 'Ayesha Clinic Tea (Demo)', amount: 2150, note: 'Weekly milk & tea supply', paymentMethod: 'udhaar' },
      { id: 'tx-21', date: isoDaysAgo(4), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 12900, note: 'Grocery + household', paymentMethod: 'cash' },
      { id: 'tx-22', date: isoDaysAgo(3), timestamp: new Date().toISOString(), type: 'expense', customerName: 'Helper Wage', amount: 3000, category: 'staff', note: 'Weekly shop helper payout', paymentMethod: 'cash' },
      { id: 'tx-23', date: isoDaysAgo(3), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 16200, note: 'Evening family shopping', paymentMethod: 'cash' },
      { id: 'tx-24', date: isoDaysAgo(2), timestamp: new Date().toISOString(), type: 'udhaar', customerId: 'c6', customerName: 'Haji Akram (Demo)', amount: 1950, note: 'Rice & washing powder', paymentMethod: 'udhaar' },
      { id: 'tx-25', date: isoDaysAgo(2), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 14100, note: 'Retail sales', paymentMethod: 'jazzcash' },
      { id: 'tx-26', date: isoDaysAgo(2), timestamp: new Date().toISOString(), type: 'expense', customerName: 'Tea & Packaging Bags', amount: 2450, category: 'misc', note: 'Shopper bags & supplies', paymentMethod: 'cash' },
      { id: 'tx-27', date: isoDaysAgo(1), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Walk-in Sales', amount: 17300, note: 'Full-day grocery', paymentMethod: 'cash' },
      { id: 'tx-28', date: isoDaysAgo(1), timestamp: new Date().toISOString(), type: 'repay', customerId: 'c5', customerName: 'Nadeem Tuition Center (Demo)', amount: 2000, note: 'Bank transfer partial', paymentMethod: 'bank' },
      { id: 'tx-29', date: isoDaysAgo(1), timestamp: new Date().toISOString(), type: 'expense', customerName: 'Bakery & Egg Stock', amount: 4600, category: 'restock', note: 'Daily morning restock', paymentMethod: 'cash' },
      { id: 'tx-30', date: isoDaysAgo(0), timestamp: new Date().toISOString(), type: 'sale', customerName: 'Morning Counter Sales', amount: 11850, note: 'Opening rush sales', paymentMethod: 'cash' },
      { id: 'tx-31', date: isoDaysAgo(0), timestamp: new Date().toISOString(), type: 'expense', customerName: 'Ice & Generator Fuel', amount: 1200, category: 'utilities', note: 'Load-shedding backup', paymentMethod: 'cash' },
    ],
  };
}
