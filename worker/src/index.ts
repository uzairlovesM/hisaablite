export interface Env {
  IFM_API_KEY: string;
  GEMINI_API_KEY: string;
  IFM_BASE_URL?: string;
  IFM_MODEL?: string;
  GEMINI_LIVE_MODEL?: string;
  ALLOWED_ORIGIN?: string;
}

interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

function corsHeaders(origin = '*'): HeadersInit {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Session-ID',
    'Content-Type': 'application/json',
  };
}

function jsonResponse(body: unknown, status = 200, origin = '*'): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders(origin),
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = env.ALLOWED_ORIGIN || '*';

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    // 1. Health & configuration check (never leaks secret values)
    if (url.pathname === '/health' && request.method === 'GET') {
      return jsonResponse(
        {
          ok: true,
          service: 'HisaabLite AI Worker',
          ifmConfigured: Boolean(env.IFM_API_KEY),
          ifmModel: env.IFM_MODEL || 'IFM/K2-Horizon-375B-A23B',
          geminiConfigured: Boolean(env.GEMINI_API_KEY),
          geminiLiveModel: env.GEMINI_LIVE_MODEL || 'models/gemini-4-live',
          endpoints: ['GET /health', 'POST /ai/chat', 'POST /ai/live-token'],
        },
        200,
        origin
      );
    }

    // 2. Text-to-Text AI Shop Advisor powered by IFM API (docs.ifm.ai)
    //    Base URL: https://api.ifm.ai/v1/chat/completions
    //    Model:    IFM/K2-Horizon-375B-A23B (recommended temp 1.0, top_p 0.95)
    if (url.pathname === '/ai/chat' && request.method === 'POST') {
      if (!env.IFM_API_KEY) {
        return jsonResponse(
          { error: 'IFM_API_KEY secret is not configured in Cloudflare Worker.' },
          500,
          origin
        );
      }

      try {
        const payload = (await request.json()) as {
          messages?: ChatMessage[];
          shopContext?: Record<string, unknown>;
          lang?: 'en' | 'ur';
          sessionId?: string;
        };

        const lang = payload.lang === 'ur' ? 'ur' : 'en';
        const baseUrl = (env.IFM_BASE_URL || 'https://api.ifm.ai/v1').replace(/\/$/, '');
        const model = env.IFM_MODEL || 'IFM/K2-Horizon-375B-A23B';
        const sessionId = payload.sessionId || request.headers.get('X-Session-ID') || 'hisaablite-default';

        const systemPrompt =
          lang === 'ur'
            ? `Aap HisaabLite Pro ke AI Shop Advisor hain. Chhote Pakistani dukaandar ko saaf, chhote aur practical Roman Urdu jawab dein. Sirf neeche diye gaye real shop data par mabni mashwara dein — koi fake numbers na banayein.\nShop Data: ${JSON.stringify(payload.shopContext || {})}`
            : `You are HisaabLite Pro's AI Shop Advisor for small neighborhood retail stores in Pakistan. Give clear, concise, actionable advice grounded strictly in the shop metrics provided below. Never fabricate numbers.\nShop Data: ${JSON.stringify(payload.shopContext || {})}`;

        const incoming = Array.isArray(payload.messages) ? payload.messages : [];
        const messages: ChatMessage[] = [
          { role: 'system', content: systemPrompt },
          ...incoming.slice(-12),
        ];

        const ifmRes = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${env.IFM_API_KEY}`,
            'Content-Type': 'application/json',
            'X-Session-ID': sessionId,
          },
          body: JSON.stringify({
            model,
            messages,
            temperature: 1.0,
            top_p: 0.95,
            max_tokens: 700,
          }),
        });

        const data = (await ifmRes.json()) as {
          choices?: Array<{ message?: { content?: string; reasoning_content?: string } }>;
          usage?: Record<string, unknown>;
          error?: { message?: string };
        };

        if (!ifmRes.ok) {
          return jsonResponse(
            { error: data?.error?.message || `IFM API error (${ifmRes.status})` },
            ifmRes.status,
            origin
          );
        }

        const reply = data.choices?.[0]?.message?.content?.trim() || 'No response received.';
        return jsonResponse({ ok: true, model, reply, usage: data.usage ?? null }, 200, origin);
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Unexpected worker error' },
          500,
          origin
        );
      }
    }

    // 3. Mint short-lived ephemeral token for Gemini 4 Live Voice Chat (BidiGenerateContentConstrained)
    //    Per https://aistudio.google.com/docs/live-api/ephemeral-tokens
    if (url.pathname === '/ai/live-token' && request.method === 'POST') {
      if (!env.GEMINI_API_KEY) {
        return jsonResponse(
          { error: 'GEMINI_API_KEY secret is not configured in Cloudflare Worker.' },
          500,
          origin
        );
      }

      try {
        const body = (await request.json().catch(() => ({}))) as {
          lang?: 'en' | 'ur';
          shopContext?: Record<string, unknown>;
        };
        const model = env.GEMINI_LIVE_MODEL || 'models/gemini-4-live';
        const now = Date.now();
        const expireTime = new Date(now + 30 * 60 * 1000).toISOString();
        const newSessionExpireTime = new Date(now + 60 * 1000).toISOString();

        const systemInstruction =
          body.lang === 'ur'
            ? `Aap HisaabLite Pro ke Voice AI Shop Advisor hain. Short, friendly Urdu/Roman Urdu mein baat karein. Shop data: ${JSON.stringify(body.shopContext || {})}`
            : `You are HisaabLite Pro's Voice AI Shop Advisor. Speak concisely and naturally in English or Urdu as the shopkeeper prefers. Shop data: ${JSON.stringify(body.shopContext || {})}`;

        const tokenRes = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/auth_tokens',
          {
            method: 'POST',
            headers: {
              'x-goog-api-key': env.GEMINI_API_KEY,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              uses: 1,
              expireTime,
              newSessionExpireTime,
              liveConnectConstraints: {
                model,
                config: {
                  sessionResumption: {},
                  responseModalities: ['AUDIO'],
                  systemInstruction: { parts: [{ text: systemInstruction }] },
                },
              },
            }),
          }
        );

        const tokenData = (await tokenRes.json()) as { name?: string; error?: { message?: string } };
        if (!tokenRes.ok || !tokenData.name) {
          return jsonResponse(
            { error: tokenData?.error?.message || `Gemini token error (${tokenRes.status})` },
            tokenRes.status || 500,
            origin
          );
        }

        const wsUrl = `wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContentConstrained?access_token=${encodeURIComponent(tokenData.name)}`;
        return jsonResponse(
          {
            ok: true,
            model,
            token: tokenData.name,
            wsUrl,
            expireTime,
          },
          200,
          origin
        );
      } catch (err) {
        return jsonResponse(
          { error: err instanceof Error ? err.message : 'Failed to mint Gemini Live token' },
          500,
          origin
        );
      }
    }

    return jsonResponse({ error: 'Not found. Available: GET /health, POST /ai/chat, POST /ai/live-token' }, 404, origin);
  },
};
