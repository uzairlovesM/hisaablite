import React, { useEffect, useRef, useState } from 'react';
import { Bot, Mic, MicOff, Send, Sparkles, Volume2, X } from 'lucide-react';
import type { Language } from '../types/index.ts';

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  reasoning_content?: string;
}

interface AiAdvisorPanelProps {
  workerUrl: string;
  shopContext: Record<string, unknown>;
  lang: Language;
  onClose?: () => void;
}

function floatTo16BitPCM(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary);
}

export default function AiAdvisorPanel({
  workerUrl,
  shopContext,
  lang,
  onClose,
}: AiAdvisorPanelProps) {
  const [mode, setMode] = useState<'chat' | 'voice'>('chat');
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      role: 'assistant',
      content:
        lang === 'ur'
          ? 'Assalam-o-Alaikum! Main HisaabAI hoon — aapka smart business advisor. Apni sale, udhaar ya stock ke baare mein kuch bhi poochein!'
          : 'Hello! I am HisaabAI — your smart shop advisor. Ask anything about your sales, pending credit, or restock plan.',
      reasoning_content: '',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [sessionId] = useState(() => `hl-${Date.now()}`);
  const endRef = useRef<HTMLDivElement>(null);

  // Voice Live state (HisaabAI Live Voice)
  const [voiceState, setVoiceState] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [voiceLog, setVoiceLog] = useState<string>('');
  const wsRef = useRef<WebSocket | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const nextPlayTimeRef = useRef<number>(0);

  const cleanBase = workerUrl.replace(/\/$/, '');

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    return () => stopVoice();
  }, []);

  async function sendText(e?: React.FormEvent, preset?: string) {
    if (e) e.preventDefault();
    const text = (preset ?? input).trim();
    if (!text || loading) return;
    if (!cleanBase) {
      setMessages((m) => [
        ...m,
        { role: 'user', content: text },
        { role: 'assistant', content: 'Backend URL is not configured in Settings.', reasoning_content: '' },
      ]);
      setInput('');
      return;
    }

    const userMsg: ChatMsg = { role: 'user', content: text };
    const historyToSend = [...messages, userMsg].map((m) =>
      m.role === 'assistant'
        ? { role: 'assistant', content: m.content, reasoning_content: m.reasoning_content ?? '' }
        : { role: 'user', content: m.content }
    );

    setMessages((prev) => [...prev, userMsg, { role: 'assistant', content: '', reasoning_content: '' }]);
    setInput('');
    setLoading(true);
    setThinking(true);

    try {
      const res = await fetch(`${cleanBase}/ai/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Session-ID': sessionId,
        },
        body: JSON.stringify({
          messages: historyToSend,
          shopContext,
          lang,
          sessionId,
          stream: true,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(errData.error || `HisaabAI error (${res.status})`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let streamedText = '';
      let finalReasoning = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';
        for (const ev of events) {
          const line = ev.trim();
          if (!line.startsWith('data:')) continue;
          const payload = JSON.parse(line.slice(5).trim()) as {
            token?: string;
            thinking?: boolean;
            done?: boolean;
            content?: string;
            reasoning_content?: string;
            error?: string;
          };
          if (payload.error) throw new Error(payload.error);
          if (payload.thinking && !streamedText) setThinking(true);
          if (payload.token) {
            setThinking(false);
            streamedText += payload.token;
            const snapshot = streamedText;
            setMessages((prev) => {
              const copy = [...prev];
              copy[copy.length - 1] = {
                role: 'assistant',
                content: snapshot,
                reasoning_content: finalReasoning,
              };
              return copy;
            });
          }
          if (payload.done) {
            finalReasoning = typeof payload.reasoning_content === 'string' ? payload.reasoning_content : finalReasoning;
            const finalContent = payload.content || streamedText || 'No response received.';
            setMessages((prev) => {
              const copy = [...prev];
              copy[copy.length - 1] = {
                role: 'assistant',
                content: finalContent,
                reasoning_content: finalReasoning,
              };
              return copy;
            });
          }
        }
      }
    } catch (err) {
      setMessages((prev) => {
        const copy = [...prev];
        copy[copy.length - 1] = {
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Unable to reach HisaabAI right now.',
          reasoning_content: '',
        };
        return copy;
      });
    } finally {
      setThinking(false);
      setLoading(false);
    }
  }

  function playPcm24k(base64Audio: string) {
    if (!playCtxRef.current) {
      playCtxRef.current = new AudioContext({ sampleRate: 24000 });
      nextPlayTimeRef.current = playCtxRef.current.currentTime;
    }
    const ctx = playCtxRef.current;
    const raw = atob(base64Audio);
    const bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    const pcm16 = new Int16Array(bytes.buffer);
    const float32 = new Float32Array(pcm16.length);
    for (let i = 0; i < pcm16.length; i++) float32[i] = pcm16[i] / 0x8000;

    const buffer = ctx.createBuffer(1, float32.length, 24000);
    buffer.copyToChannel(float32, 0);
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const startAt = Math.max(ctx.currentTime, nextPlayTimeRef.current);
    source.start(startAt);
    nextPlayTimeRef.current = startAt + buffer.duration;
  }

  async function startVoice() {
    if (!cleanBase) {
      setVoiceState('error');
      setVoiceLog('Configure your cloud backend URL in Settings first.');
      return;
    }
    setVoiceState('connecting');
    setVoiceLog('Starting secure HisaabAI Live Voice session…');
    try {
      const tokenRes = await fetch(`${cleanBase}/ai/live-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang, shopContext }),
      });
      const tokenData = (await tokenRes.json()) as { wsUrl?: string; error?: string };
      if (!tokenRes.ok || !tokenData.wsUrl) {
        throw new Error(tokenData.error || 'Could not start voice session');
      }

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      const ws = new WebSocket(tokenData.wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setVoiceState('live');
        setVoiceLog('Live! Speak naturally about your shop in Urdu or English.');

        const ctx = new AudioContext({ sampleRate: 16000 });
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor(4096, 1, 1);
        proc.onaudioprocess = (ev) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const pcm = floatTo16BitPCM(ev.inputBuffer.getChannelData(0));
          ws.send(
            JSON.stringify({
              realtimeInput: {
                mediaChunks: [
                  {
                    mimeType: 'audio/pcm;rate=16000',
                    data: int16ToBase64(pcm),
                  },
                ],
              },
            })
          );
        };
        src.connect(proc);
        proc.connect(ctx.destination);
      };

      ws.onmessage = async (event) => {
        try {
          const text = event.data instanceof Blob ? await event.data.text() : String(event.data);
          const msg = JSON.parse(text) as {
            serverContent?: {
              modelTurn?: {
                parts?: Array<{ text?: string; inlineData?: { data?: string; mimeType?: string } }>;
              };
            };
          };
          const parts = msg.serverContent?.modelTurn?.parts || [];
          for (const part of parts) {
            if (part.inlineData?.data && part.inlineData.mimeType?.includes('audio/pcm')) {
              playPcm24k(part.inlineData.data);
            }
            if (part.text) setVoiceLog(part.text);
          }
        } catch {
          // Ignore non-JSON frames
        }
      };

      ws.onerror = () => {
        setVoiceState('error');
        setVoiceLog('Voice stream error. Check microphone permission and retry.');
      };
      ws.onclose = () => stopVoice();
    } catch (err) {
      setVoiceState('error');
      setVoiceLog(err instanceof Error ? err.message : 'Microphone or connection error.');
      stopVoice();
    }
  }

  function stopVoice() {
    wsRef.current?.close();
    wsRef.current = null;
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    audioCtxRef.current?.close().catch(() => {});
    audioCtxRef.current = null;
    setVoiceState((prev) => (prev === 'error' ? 'error' : 'idle'));
  }

  const quickPrompts =
    lang === 'ur'
      ? ['Mera net munafa kaisa hai?', 'Kis se udhaar jaldi lena chahiye?', 'Low stock budget estimate?']
      : ['How is my net cash margin?', 'Who should I remind first?', 'Summarize low-stock priority'];

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl shadow-2xl overflow-hidden flex flex-col h-[540px]">
      <div className="px-4 py-3 bg-slate-900 text-white flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-emerald-400" />
          <span className="font-bold text-sm">HisaabAI Advisor</span>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setMode('chat')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${mode === 'chat' ? 'bg-emerald-600' : 'bg-slate-800 text-slate-300'}`}
          >
            Text
          </button>
          <button
            onClick={() => setMode('voice')}
            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${mode === 'voice' ? 'bg-emerald-600' : 'bg-slate-800 text-slate-300'}`}
          >
            Voice
          </button>
          {onClose && (
            <button onClick={onClose} className="p-1 text-slate-400 hover:text-white">
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {mode === 'chat' ? (
        <>
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`p-3 rounded-xl text-xs leading-relaxed whitespace-pre-wrap max-w-[88%] ${
                  m.role === 'user'
                    ? 'ml-auto bg-emerald-600 text-white'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-100'
                }`}
              >
                {m.content || (loading && idx === messages.length - 1 ? (
                  <span className="text-slate-500 animate-pulse">
                    {thinking ? 'HisaabAI is thinking…' : 'HisaabAI is typing…'}
                  </span>
                ) : '')}
              </div>
            ))}
            <div ref={endRef} />
          </div>

          <div className="px-3 pb-2 flex gap-1.5 overflow-x-auto">
            {quickPrompts.map((q) => (
              <button
                key={q}
                onClick={() => sendText(undefined, q)}
                className="shrink-0 text-[11px] px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 font-semibold"
              >
                <Sparkles className="w-3 h-3 inline mr-1" />
                {q}
              </button>
            ))}
          </div>

          <form onSubmit={sendText} className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={lang === 'ur' ? 'HisaabAI se sawal poochein…' : 'Ask HisaabAI anything…'}
              className="flex-1 px-3 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs"
            />
            <button type="submit" disabled={loading} className="px-3 py-2 rounded-xl bg-emerald-600 disabled:opacity-50 text-white font-bold text-xs">
              <Send className="w-4 h-4" />
            </button>
          </form>
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-4">
          <div
            className={`w-24 h-24 rounded-full grid place-items-center transition ${
              voiceState === 'live'
                ? 'bg-emerald-500 text-white animate-pulse shadow-lg shadow-emerald-500/40'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
            }`}
          >
            {voiceState === 'live' ? <Volume2 className="w-10 h-10" /> : <Mic className="w-10 h-10" />}
          </div>
          <div>
            <h4 className="font-extrabold text-sm">
              {voiceState === 'live'
                ? 'HisaabAI Live Voice'
                : voiceState === 'connecting'
                ? 'Connecting…'
                : 'HisaabAI Voice Advisor'}
            </h4>
            <p className="text-xs text-slate-500 mt-1 max-w-xs">
              {voiceLog || 'Speak naturally in English or Urdu for real-time advice on your shop.'}
            </p>
          </div>
          {voiceState === 'live' || voiceState === 'connecting' ? (
            <button
              onClick={stopVoice}
              className="px-5 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-2"
            >
              <MicOff className="w-4 h-4" /> End Voice Call
            </button>
          ) : (
            <button
              onClick={startVoice}
              className="px-5 py-2.5 rounded-xl bg-emerald-600 text-white text-xs font-bold flex items-center gap-2"
            >
              <Mic className="w-4 h-4" /> Start Voice Chat
            </button>
          )}
        </div>
      )}
    </div>
  );
}
