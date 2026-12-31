interface ApiReq {
  method?: string;
}
interface ApiRes {
  setHeader: (key: string, val: string) => void;
  status: (code: number) => ApiRes;
  json: (body: unknown) => void;
}

export default function handler(req: ApiReq, res: ApiRes) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');

  if (req.method === 'OPTIONS') {
    return res.status(200).json({ ok: true });
  }

  return res.status(200).json({
    ok: true,
    service: 'HisaabLite Pro Serverless API',
    version: '2.1.0',
    runtime: 'Vercel Edge/Node TypeScript',
    timestamp: new Date().toISOString(),
    endpoints: [
      'GET  /api/health',
      'POST /api/insights',
      'POST /api/reminder',
      'POST /api/restock-plan',
    ],
    privacy: 'Stateless compute — zero customer data stored on server.',
  });
}
