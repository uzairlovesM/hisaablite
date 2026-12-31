import React, { useEffect, useRef, useState } from 'react';
import {
  Bot,
  Check,
  Copy,
  ExternalLink,
  Globe,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Volume2,
  X,
} from 'lucide-react';
import type { Language } from '../types/index.ts';

interface SourceItem {
  title: string;
  url: string;
}

interface ChatMsg {
  role: 'user' | 'assistant';
  content: string;
  reasoning_content?: string;
  sources?: SourceItem[];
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

// Lightweight safe Markdown renderer for executive AI responses (headings, bold, links, lists, inline code)
function renderInline(text: string): React.ReactNode[] {
  const parts = text.split(/(\[[^\]]+\]\(https?:\/\/[^)]+\)|\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, i) => {
    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (linkMatch) {
      return (
        <a
          key={i}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-emerald-600 dark:text-emerald-400 underline decoration-emerald-500/40 underline-offset-2 font-semibold inline-flex items-center gap-0.5"
        >
          {linkMatch[1]}
          <ExternalLink className="w-2.5 h-2.5 inline" />
        </a>
      );
    }
    if (part.startsWith('**') && part.endsWith('**')) {
      return <strong key={i} className="font-bold text-slate-900 dark:text-white">{part.slice(2, -2)}</strong>;
    }
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={i} className="px-1.5 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700/80 font-mono text-[11px]">{part.slice(1, -1)}</code>;
    }
    return <React.Fragment key={i}>{part}</React.Fragment>;
  });
}

function FormattedMessage({ content, streaming }: { content: string; streaming?: boolean }) {
  const lines = content.split('\n');
  return (
    <div className={`space-y-1.5 text-[12.5px] leading-relaxed ${streaming ? 'streaming-cursor' : ''}`}>
      {lines.map((raw, idx) => {
        const line = raw.trim();
        if (!line) return <div key={idx} className="h-1" />;
        if (line.startsWith('### ')) {
          return <h4 key={idx} className="font-extrabold text-[13px] text-emerald-700 dark:text-emerald-300 pt-1">{renderInline(line.slice(4))}</h4>;
        }
        if (line.startsWith('## ')) {
          return <h3 key={idx} className="font-extrabold text-sm text-slate-900 dark:text-white pt-1.5">{renderInline(line.slice(3))}</h3>;
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={idx} className="flex gap-2 pl-1">
              <span className="text-emerald-500 font-bold mt-0.5">•</span>
              <span>{renderInline(line.slice(2))}</span>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={idx} className="flex gap-2 pl-1">
              <span className="text-emerald-600 dark:text-emerald-400 font-bold tabular-nums">{numMatch[1]}.</span>
              <span>{renderInline(numMatch[2])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInline(line)}</p>;
      })}
    </div>
  );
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
        '### Welcome to HisaabAI\nI analyze your live sales, receivables, inventory margins, and can **search the live web** for market trends, pricing, and supplier ideas.\n- Try asking about your **net margin** or **overdue risk**\n- Or ask for **live market prices** worldwide',
      reasoning_content: '',
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [sessionId] = useState(() => `hl-${Date.now()}`);
  const endRef = useRef<HTMLDivElement>(null);

  // Voice Live state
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
  }, [messages, loading, statusText]);

  useEffect(() => {
    return () => stopVoice();
  }, []);

  async function sendText(e?: React.FormEvent, preset?: string) {
    if (e) e.preventDefault();
    const text = (preset ?? input).trim();
    if (!text || loading) return;

    const userMsg: ChatMsg = { role: 'user', content: text };
    const historyToSend = [...messages, userMsg].map((m) =>
      m.role === 'assistant'
        ? { role: 'assistant', content: m.content, reasoning_content: m.reasoning_content ?? '' }
        : { role: 'user', content: m.content }
    );

    setMessages((prev) => [...prev, userMsg, { role: 'assistant', content: '', reasoning_content: '', sources: [] }]);
    setInput('');
    setLoading(true);
    setStatusText('HisaabAI is thinking…');

    try {
      const res = await fetch(`${cleanBase}/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Session-ID': sessionId },
        body: JSON.stringify({ messages: historyToSend, shopContext, lang, sessionId }),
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
      let sources: SourceItem[] = [];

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
            status?: string;
            toolStatus?: string;
            sources?: SourceItem[];
            done?: boolean;
            content?: string;
            reasoning_content?: string;
            error?: string;
          };
          if (payload.error) throw new Error(payload.error);
          if (payload.status) setStatusText(payload.status);
          if (payload.toolStatus) setStatusText(payload.toolStatus);
          if (payload.sources) {
            sources = payload.sources;
            setMessages((prev) => {
              const copy = [...prev];
              copy[copy.length - 1] = { ...copy[copy.length - 1], sources };
              return copy;
            });
          }
          if (payload.token) {
            setStatusText('');
            streamedText += payload.token;
            const snap = streamedText;
            setMessages((prev) => {
              const copy = [...prev];
              copy[copy.length - 1] = {
                role: 'assistant',
                content: snap,
                reasoning_content: finalReasoning,
                sources,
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
                sources: payload.sources || sources,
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
          content: `**Error:** ${err instanceof Error ? err.message : 'Unable to reach HisaabAI right now.'}`,
          reasoning_content: '',
        };
        return copy;
      });
    } finally {
      setStatusText('');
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
    setVoiceState('connecting');
    setVoiceLog('Opening encrypted HisaabAI Live Voice channel…');
    try {
      const tokenRes = await fetch(`${cleanBase}/ai/live-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ lang, shopContext }),
      });
      const tokenData = (await tokenRes.json()) as { wsUrl?: string; error?: string };
      if (!tokenRes.ok || !tokenData.wsUrl) throw new Error(tokenData.error || 'Could not start voice session');

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      const ws = new WebSocket(tokenData.wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        setVoiceState('live');
        setVoiceLog('Live — speak naturally about your business.');
        const ctx = new AudioContext({ sampleRate: 16000 });
        audioCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const proc = ctx.createScriptProcessor(4096, 1, 1);
        proc.onaudioprocess = (ev) => {
          if (ws.readyState !== WebSocket.OPEN) return;
          const pcm = floatTo16BitPCM(ev.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ realtimeInput: { mediaChunks: [{ mimeType: 'audio/pcm;rate=16000', data: int16ToBase64(pcm) }] } }));
        };
        src.connect(proc);
        proc.connect(ctx.destination);
      };

      ws.onmessage = async (event) => {
        try {
          const text = event.data instanceof Blob ? await event.data.text() : String(event.data);
          const msg = JSON.parse(text) as { serverContent?: { modelTurn?: { parts?: Array<{ text?: string; inlineData?: { data?: string; mimeType?: string } }> } } };
          for (const part of msg.serverContent?.modelTurn?.parts || []) {
            if (part.inlineData?.data && part.inlineData.mimeType?.includes('audio/pcm')) playPcm24k(part.inlineData.data);
            if (part.text) setVoiceLog(part.text);
          }
        } catch {}
      };
      ws.onerror = () => { setVoiceState('error'); setVoiceLog('Voice stream interrupted. Please retry.'); };
      ws.onclose = () => stopVoice();
    } catch (err) {
      setVoiceState('error');
      setVoiceLog(err instanceof Error ? err.message : 'Microphone error.');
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

  const quickPrompts = [
    'Analyze my net cash margin',
    'Who is my highest credit risk?',
    'Search small retail pricing trends 2026',
  ];

  return (
    <div className="animate-pop-in bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl border border-slate-200 dark:border-slate-700/80 rounded-3xl shadow-2xl overflow-hidden flex flex-col h-[580px]">
      <div className="px-4 py-3.5 bg-gradient-to-r from-slate-950 via-slate-900 to-emerald-950 text-white flex items-center justify-between border-b border-slate-800">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 grid place-items-center shadow">
            <Bot className="w-4 h-4" />
          </div>
          <div>
            <div className="font-extrabold text-sm leading-tight">HisaabAI</div>
            <div className="text-[10px] text-emerald-300 flex items-center gap-1">
              <Globe className="w-2.5 h-2.5" /> Live Web + Business Data
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button onClick={() => setMode('chat')} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${mode === 'chat' ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'}`}>Text</button>
          <button onClick={() => setMode('voice')} className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition ${mode === 'voice' ? 'bg-emerald-500 text-slate-950' : 'bg-white/10 text-slate-200 hover:bg-white/20'}`}>Voice</button>
          {onClose && <button onClick={onClose} className="p-1 text-slate-400 hover:text-white"><X className="w-4 h-4" /></button>}
        </div>
      </div>

      {mode === 'chat' ? (
        <>
          <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
            {messages.map((m, idx) => (
              <div key={idx} className={`animate-fade-up flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}>
                <div
                  className={`relative group rounded-2xl px-4 py-3 max-w-[92%] shadow-sm ${
                    m.role === 'user'
                      ? 'bg-gradient-to-br from-emerald-600 to-teal-600 text-white rounded-br-md text-xs font-medium'
                      : 'bg-slate-100/90 dark:bg-slate-800/90 border border-slate-200/70 dark:border-slate-700/70 text-slate-800 dark:text-slate-100 rounded-bl-md'
                  }`}
                >
                  {m.role === 'assistant' ? (
                    <>
                      {m.content ? (
                        <FormattedMessage content={m.content} streaming={loading && idx === messages.length - 1} />
                      ) : (
                        <div className="flex items-center gap-2 text-xs text-emerald-600 dark:text-emerald-400 font-semibold">
                          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                          <span>{statusText || 'HisaabAI is thinking…'}</span>
                        </div>
                      )}

                      {m.sources && m.sources.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-slate-200 dark:border-slate-700 flex flex-wrap gap-1.5">
                          {m.sources.slice(0, 4).map((s) => (
                            <a key={s.url} href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:border-emerald-500 max-w-[180px] truncate">
                              <Globe className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{s.title}</span>
                            </a>
                          ))}
                        </div>
                      )}

                      {m.content && (
                        <button
                          onClick={() => {
                            navigator.clipboard?.writeText(m.content);
                            setCopiedIdx(idx);
                            setTimeout(() => setCopiedIdx(null), 1500);
                          }}
                          className="absolute -bottom-2.5 right-2 opacity-0 group-hover:opacity-100 transition bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-full px-2 py-0.5 text-[10px] font-bold flex items-center gap-1 shadow"
                        >
                          {copiedIdx === idx ? <Check className="w-2.5 h-2.5 text-emerald-500" /> : <Copy className="w-2.5 h-2.5" />}
                          {copiedIdx === idx ? 'Copied' : 'Copy'}
                        </button>
                      )}
                    </>
                  ) : (
                    <span>{m.content}</span>
                  )}
                </div>
              </div>
            ))}
            {loading && statusText && messages[messages.length - 1]?.content && (
              <div className="text-[11px] text-emerald-600 font-semibold flex items-center gap-1.5 px-1">
                <Globe className="w-3 h-3 animate-spin" /> {statusText}
              </div>
            )}
            <div ref={endRef} />
          </div>

          <div className="px-3 pb-2 flex gap-1.5 overflow-x-auto">
            {quickPrompts.map((q) => (
              <button key={q} onClick={() => sendText(undefined, q)} className="shrink-0 text-[11px] px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/70 font-semibold hover:bg-emerald-100 transition">
                <Sparkles className="w-3 h-3 inline mr-1" />{q}
              </button>
            ))}
          </div>

          <form onSubmit={sendText} className="p-3 border-t border-slate-200 dark:border-slate-800 flex gap-2">
            <input value={input} onChange={(e) => setInput(e.target.value)} placeholder="Ask HisaabAI or search live web…" className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-transparent text-xs outline-none focus:border-emerald-500" />
            <button type="submit" disabled={loading} className="px-3.5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 disabled:opacity-50 text-white font-bold text-xs shadow hover:opacity-95 transition">
              <Send className="w-4 h-4" />
            </button>
          </form>
        </>
      ) : (
        <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-5">
          <div className={`w-28 h-28 rounded-full grid place-items-center transition ${voiceState === 'live' ? 'bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 animate-pulse-ring' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
            {voiceState === 'live' ? <Volume2 className="w-12 h-12" /> : <Mic className="w-12 h-12" />}
          </div>
          <div>
            <h4 className="font-extrabold text-base">{voiceState === 'live' ? 'HisaabAI Live Voice' : voiceState === 'connecting' ? 'Connecting…' : 'Real-Time Voice Advisor'}</h4>
            <p className="text-xs text-slate-500 mt-1 max-w-xs">{voiceLog || 'Hands-free voice conversation grounded in your live business numbers.'}</p>
          </div>
          {voiceState === 'live' || voiceState === 'connecting' ? (
            <button onClick={stopVoice} className="px-6 py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold flex items-center gap-2 shadow-lg"><MicOff className="w-4 h-4" /> End Call</button>
          ) : (
            <button onClick={startVoice} className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-500 text-slate-950 text-xs font-extrabold flex items-center gap-2 shadow-lg"><Mic className="w-4 h-4" /> Start Voice Chat</button>
          )}
        </div>
      )}
    </div>
  );
}
