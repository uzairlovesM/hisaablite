import React, { useState } from 'react';
import { Lock, Mail, MapPin, ShieldCheck, Store, User } from 'lucide-react';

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
  const [mode, setMode] = useState<'login' | 'signup'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [shopName, setShopName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [city, setCity] = useState('Pindi Bhattian');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const base = workerUrl.replace(/\/$/, '');
      const path = mode === 'signup' ? '/auth/signup' : '/auth/login';
      const body =
        mode === 'signup'
          ? { email, password, shopName, ownerName, city }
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
    <div className="min-h-screen bg-slate-950 text-white flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-slate-900 border border-slate-800 rounded-3xl p-7 shadow-2xl space-y-6">
        <div className="text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 grid place-items-center font-extrabold text-xl shadow-lg shadow-emerald-900/40">
            HL
          </div>
          <h1 className="text-2xl font-extrabold tracking-tight">HisaabLite Pro</h1>
          <p className="text-xs text-slate-400">
            Real Cloud Shop OS · Private database sync across phone &amp; desktop
          </p>
        </div>

        <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-800">
          <button
            type="button"
            onClick={() => { setMode('signup'); setError(''); }}
            className={`py-2 rounded-lg text-xs font-bold transition ${mode === 'signup' ? 'bg-emerald-600 text-white' : 'text-slate-300'}`}
          >
            Create Shop Account
          </button>
          <button
            type="button"
            onClick={() => { setMode('login'); setError(''); }}
            className={`py-2 rounded-lg text-xs font-bold transition ${mode === 'login' ? 'bg-emerald-600 text-white' : 'text-slate-300'}`}
          >
            Sign In
          </button>
        </div>

        {error && (
          <div className="p-3 rounded-xl bg-rose-950/70 border border-rose-800 text-rose-200 text-xs font-medium">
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
                  placeholder="Shop Name (e.g. Al-Noor Kiryana)"
                  className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm outline-none focus:border-emerald-500"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    required
                    value={ownerName}
                    onChange={(e) => setOwnerName(e.target.value)}
                    placeholder="Owner Name"
                    className="w-full pl-9 pr-2.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
                <div className="relative">
                  <MapPin className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder="City"
                    className="w-full pl-9 pr-2.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm outline-none focus:border-emerald-500"
                  />
                </div>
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
              placeholder="Email address"
              className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm outline-none focus:border-emerald-500"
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
              className="w-full pl-10 pr-3 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm outline-none focus:border-emerald-500"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 font-bold text-sm transition shadow-lg shadow-emerald-900/30"
          >
            {loading
              ? 'Please wait…'
              : mode === 'signup'
              ? 'Create Real Shop Account'
              : 'Sign In to My Shop'}
          </button>
        </form>

        <div className="flex items-center justify-center gap-2 text-[11px] text-slate-400 pt-2 border-t border-slate-800">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          Encrypted PBKDF2 Auth · Isolated Cloud Database · HisaabAI Built-in
        </div>
      </div>
    </div>
  );
}
