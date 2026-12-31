interface ProductPayload {
  sku: string;
  name: string;
  costPrice: number;
  sellPrice: number;
  qty: number;
  minAlert: number;
  unit?: string;
}

interface ApiReq {
  method?: string;
  body?: { products?: ProductPayload[] };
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
    return res.status(405).json({ error: 'Use POST /api/restock-plan' });
  }

  const products = Array.isArray(req.body?.products) ? req.body!.products! : [];
  const plan = products
    .filter((p) => Number(p.qty) <= Number(p.minAlert))
    .map((p) => {
      const targetQty = Math.max(Number(p.minAlert) * 2, Number(p.minAlert) + 5);
      const orderQty = Math.max(1, targetQty - Number(p.qty));
      const estimatedCost = orderQty * Number(p.costPrice);
      const projectedRevenue = orderQty * Number(p.sellPrice);
      return {
        sku: p.sku,
        name: p.name,
        unit: p.unit || 'pc',
        inStock: Number(p.qty),
        minAlert: Number(p.minAlert),
        orderQty,
        estimatedCost,
        projectedProfit: projectedRevenue - estimatedCost,
      };
    })
    .sort((a, b) => b.projectedProfit - a.projectedProfit);

  const totalBudgetRequired = plan.reduce((s, x) => s + x.estimatedCost, 0);
  const totalProjectedProfit = plan.reduce((s, x) => s + x.projectedProfit, 0);

  return res.status(200).json({
    ok: true,
    generatedAt: new Date().toISOString(),
    itemCount: plan.length,
    totalBudgetRequired,
    totalProjectedProfit,
    items: plan,
  });
}
