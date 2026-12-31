interface TxPayload {
  type: 'sale' | 'expense' | 'udhaar' | 'repay';
  amount: number;
  date: string;
  category?: string;
  customerName?: string;
}

interface ProductPayload {
  sku: string;
  name: string;
  costPrice: number;
  sellPrice: number;
  qty: number;
  minAlert: number;
}

interface ApiReq {
  method?: string;
  body?: {
    transactions?: TxPayload[];
    products?: ProductPayload[];
    lang?: 'en' | 'ur';
  };
}

interface ApiRes {
  setHeader: (key: string, val: string) => void;
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
}

export default function handler(req: ApiReq, res: ApiRes) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') return res.status(200).json({ ok: true });
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Use POST /api/insights with transactions and products.' });
  }

  const transactions = Array.isArray(req.body?.transactions) ? req.body!.transactions! : [];
  const products = Array.isArray(req.body?.products) ? req.body!.products! : [];
  const lang = req.body?.lang === 'ur' ? 'ur' : 'en';

  const cashIn = transactions
    .filter((t) => t.type === 'sale' || t.type === 'repay')
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const expenses = transactions
    .filter((t) => t.type === 'expense')
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const udhaarGiven = transactions
    .filter((t) => t.type === 'udhaar')
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const udhaarRepaid = transactions
    .filter((t) => t.type === 'repay')
    .reduce((s, t) => s + Number(t.amount || 0), 0);

  const pendingUdhaar = Math.max(0, udhaarGiven - udhaarRepaid);
  const netCash = cashIn - expenses;
  const marginPct = cashIn > 0 ? Math.round((netCash / cashIn) * 100) : 0;
  const collectionRatePct = udhaarGiven > 0 ? Math.round((udhaarRepaid / udhaarGiven) * 100) : 100;

  const lowStock = products.filter((p) => Number(p.qty) <= Number(p.minAlert));
  const stockValueCost = products.reduce((s, p) => s + Number(p.qty) * Number(p.costPrice), 0);

  // Shop Health Score (0 - 100)
  let healthScore = 100;
  if (marginPct < 10) healthScore -= 25;
  else if (marginPct < 20) healthScore -= 10;
  if (collectionRatePct < 50) healthScore -= 25;
  else if (collectionRatePct < 75) healthScore -= 10;
  healthScore -= Math.min(25, lowStock.length * 5);
  healthScore = Math.max(10, Math.min(100, healthScore));

  const riskLevel = healthScore >= 75 ? 'HEALTHY' : healthScore >= 50 ? 'WATCH' : 'HIGH_RISK';

  const recommendations: string[] = [];
  if (pendingUdhaar > 0) {
    recommendations.push(
      lang === 'ur'
        ? `Pending udhaar PKR ${pendingUdhaar.toLocaleString('en-PK')} hai — late gahakon ko aaj naram WhatsApp reminder bhejein.`
        : `PKR ${pendingUdhaar.toLocaleString('en-PK')} is tied up in pending credit (udhaar). Send polite WhatsApp reminders to boost liquidity.`
    );
  }
  if (lowStock.length > 0) {
    recommendations.push(
      lang === 'ur'
        ? `${lowStock.length} items kam stock mein hain — shaam ke rush se pehle restock mangwa lein.`
        : `${lowStock.length} SKU(s) are below minimum alert threshold. Prioritize restocking top sellers first.`
    );
  }
  if (marginPct < 15) {
    recommendations.push(
      lang === 'ur'
        ? `Cash margin ${marginPct}% hai — kharchay aur wholesale rates dobara check karein.`
        : `Net cash margin is ${marginPct}%. Review operating expenses and fast-moving SKU pricing.`
    );
  } else {
    recommendations.push(
      lang === 'ur'
        ? `Behtareen! Net cash margin ${marginPct}% strong hai — backup JSON download rakhna na bhoolen.`
        : `Strong ${marginPct}% net cash margin. Maintain weekly JSON backups to protect records.`
    );
  }

  return res.status(200).json({
    ok: true,
    computedAt: new Date().toISOString(),
    metrics: {
      cashIn,
      expenses,
      netCash,
      marginPct,
      pendingUdhaar,
      collectionRatePct,
      lowStockCount: lowStock.length,
      stockValueCost,
      healthScore,
      riskLevel,
    },
    recommendations,
    privacy: 'Computed statelessly in memory; zero data persisted.',
  });
}
