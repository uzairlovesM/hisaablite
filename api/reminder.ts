interface ApiReq {
  method?: string;
  body?: {
    shopName?: string;
    customerName?: string;
    balance?: number;
    overdueDays?: number;
    phone?: string;
    lang?: 'en' | 'ur';
    currency?: string;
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
    return res.status(405).json({ error: 'Use POST /api/reminder' });
  }

  const shopName = String(req.body?.shopName || 'HisaabLite Shop');
  const customerName = String(req.body?.customerName || 'Customer');
  const balance = Number(req.body?.balance || 0);
  const overdueDays = Number(req.body?.overdueDays || 0);
  const currency = String(req.body?.currency || 'PKR');
  const lang = req.body?.lang === 'ur' ? 'ur' : 'en';
  const cleanPhone = String(req.body?.phone || '').replace(/[^\d]/g, '');

  const amt = `${currency} ${Math.round(balance).toLocaleString('en-PK')}`;
  let tone: 'gentle' | 'followup' | 'urgent' = 'gentle';
  let message = '';

  if (overdueDays > 30) {
    tone = 'urgent';
    message =
      lang === 'ur'
        ? `Assalam-o-Alaikum ${customerName} sahib, ${shopName} ke khate mein ${amt} (${overdueDays} din se) baqi hain. Barae mehrbani jald clear kar dein taake hisaab update ho sake. Shukriya!`
        : `Assalam-o-Alaikum ${customerName}, this is a respectful follow-up from ${shopName} regarding your pending balance of ${amt} (${overdueDays} days overdue). Kindly settle at your earliest convenience. Thank you!`;
  } else if (overdueDays > 7) {
    tone = 'followup';
    message =
      lang === 'ur'
        ? `Assalam-o-Alaikum ${customerName} sahib, chhoti si yaad-dihani thi ke ${shopName} mein ${amt} pending hain (${overdueDays} din). Jab sahulat ho ada kar dein. Shukriya!`
        : `Assalam-o-Alaikum ${customerName}, gentle reminder from ${shopName} that ${amt} is pending (${overdueDays} days). Please clear whenever convenient. Thank you!`;
  } else {
    tone = 'gentle';
    message =
      lang === 'ur'
        ? `Assalam-o-Alaikum ${customerName} sahib! ${shopName} ke khate mein aapka balance ${amt} darj hai. Aapke bharosay ka shukriya!`
        : `Assalam-o-Alaikum ${customerName}! Just sharing your current balance of ${amt} at ${shopName}. Thank you for shopping with us!`;
  }

  const whatsappUrl = cleanPhone
    ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(message)}`
    : `https://wa.me/?text=${encodeURIComponent(message)}`;

  return res.status(200).json({
    ok: true,
    tone,
    message,
    whatsappUrl,
  });
}
