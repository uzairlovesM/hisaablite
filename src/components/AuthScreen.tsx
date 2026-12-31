import React, { useEffect, useState } from 'react';
import { Globe, Lock, Mail, MapPin, ShieldCheck, Sparkles, Store, User } from 'lucide-react';

export interface AuthUser {
  id: string;
  email: string;
  shopName: string;
  ownerName: string;
  city: string;
  currency: string;
  defaultTaxPct: number;
  lowStockDefault: number;
}

interface AuthScreenProps {
  workerUrl: string;
  onAuthenticated: (token: string, user: AuthUser) => void;
}

export default function AuthScreen({ workerUrl, onAuthenticated }: AuthScreenProps) {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [city, setCity] = useState('');
  const [currency, setCurrency] = useState('USD');
  const [detectedLabel, setDetectedLabel] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const base = workerUrl.replace(/\/$/, '');
    if (!base) return;
    fetch(`${base}/geo`)
      .then((r) => r.json())
      .then((geo: { city?: string; country?: string; currency?: string }) => {
        if (geo.city) {
          setCity(geo.city);
          setDetectedLabel([geo.city, geo.country].filter(Boolean).join(', '));
        }
        if (geo.currency) setCurrency(geo.currency);
      })
      .catch(() => {});
  }, [workerUrl]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const base = workerUrl.replace(/\/$/, '');
      const path = mode === 'signup' ? '/auth/signup' : '/auth/login';
      const body =
        mode === 'signup'
          ? { email, password, shopName, ownerName, city, currency }
          : { email, password };
      const res = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { token?: string; user?: AuthUser; error?: string };
      if (!res.ok || !data.token || !data.user) {
        throw new Error(data.error || 'Authentication failed');
      }
      onAuthenticated(data.token, data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to connect to cloud server.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-950 app-mesh text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md animate-pop-in bg-slate-900/85 backdrop-blur-xl border border-slate-800/90 rounded-3xl p-7 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="w-13 h-13 w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-emerald-400 via-emerald-500 to-cyan-600 grid place-items-center font-extrabold text-xl text-slate-950 shadow-lg shadow-emerald-900/50">
            HL
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight bg-gradient-to-r from-white to-emerald-300 bg-clip-text text-transparent">
            HisaabLite Pro
          </h1>
          <p className="text-xs text-slate-400">
            Global Cloud Commerce OS · Real-Time Sync · HisaabAI Built-in
          </p>
          {detectedLabel && (
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-[11px] font-semibold">
              <Globe className="w-3 h-3" /> Auto-detected: {detectedLabel} ({currency})
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-800/90">
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(''); }}
            className={`py-2 rounded-lg text-xs font-bold transition ${mode === 'signup' ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow' : 'text-slate-300 hover:text-white'}`}
          >
            Create Account
          </button>
          <button
            type="button"
            onClick={() => { setMode('login'); setError(''); }}
            className={`py-2 rounded-lg text-xs font-bold transition ${mode === 'login' ? 'bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow' : 'text-slate-300 hover:text-white'}`}
          >
            Sign In
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 text-xs font-medium animate-fade-up">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          {mode === 'signup' && (
            <>
              <div className="relative">
                <Store className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
                <input
                  required
                  value={shopName}
                  onChange={(e) => setShopName(e.target.value)}
                  placeholder="Business Name (e.g. Main Street Market)"
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-sm outline-none focus:border-emerald-500 transition"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Your Name"
                    className="w-full pl-9 pr-2.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-sm outline-none focus:border-emerald-500 transition"
                  />
                </div>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="Detecting city…"
                    className="w-full pl-9 pr-2.5 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-sm outline-none focus:border-emerald-500 transition"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="text-[11px] text-slate-400 flex items-center pl-1">Default Currency</label>
                <select
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value)}
                  className="px-3 py-2 rounded-xl bg-slate-800/80 border border-slate-700 text-xs font-bold outline-none focus:border-emerald-500"
                >
                  {['USD', 'EUR', 'GBP', 'CAD', 'AUD', 'AED', 'SAR', 'INR', 'PKR', 'SGD', 'JPY'].map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </>
          )}

          <div className="relative">
            <Mail className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              required
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-sm outline-none focus:border-emerald-500 transition"
            />
          </div>

          <div className="relative">
            <Lock className="w-4 h-4 text-slate-400 absolute left-3.5 top-3" />
            <input
              required
              type="password"
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 6 characters)"
              className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700 text-sm outline-none focus:border-emerald-500 transition"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 hover:from-emerald-400 hover:to-teal-400 text-slate-950 disabled:opacity-50 font-extrabold text-sm transition shadow-lg shadow-emerald-900/40 flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4" />
            {loading ? 'Connecting…' : mode === 'signup' ? 'Launch My Workspace' : 'Sign In'}
          </button>
        </form>

        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400 pt-2 border-t border-slate-800">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          Global Edge Database · Auto-Synced Across Devices
        </div>
      </div>
    </div>
  );
}
