import React, { useEffect, useRef, useState } from 'react';
import { Bot, Check, Copy, Globe, Mic, MicOff, Send, Square, Volume2, X } from 'lucide-react';
import type { Language } from '../types/index.ts';

interface SourceItem {
  title: string;
  url: string;
}

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  reasoning?: string;
  sources?: SourceItem[];
  toolStatus?: string;
  streaming?: boolean;
}

interface AiAdvisorPanelProps {
  workerUrl: string;
  shopContext: Record<string, unknown>;
  lang?: Language;
  onClose?: () => void;
}

// Downsample Float32 PCM from device rate to 16kHz Int16 LE
function downsampleToInt16(buffer: Float32Array, inputRate: number, outputRate = 16000): Int16Array {
  if (inputRate === outputRate) {
    const out = new Int16Array(buffer.length);
    for (let i = 0; i < buffer.length; i++) {
      const s = Math.max(-1, Math.min(1, buffer[i]));
      out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
    }
    return out;
  }
  const ratio = inputRate / outputRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Int16Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    const sample = count > 0 ? Math.max(-1, Math.min(1, accum / count)) : 0;
    result[offsetResult] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function int16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer);
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToFloat32(b64: string): Float32Array {
  const binary = atob(b64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) bytes[i] = binary.charCodeAt(i);
  const int16 = new Int16Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 2));
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i++) float32[i] = int16[i] / 0x8000;
  return float32;
}

// Lightweight safe Markdown renderer for AI messages
function FormattedMessage({ text }: { text: string }) {
  const lines = text.split('\n');

  const renderInline = (line: string, keyPrefix: string) => {
    const parts = line.split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/g);
    return parts.map((part, idx) => {
      if (part.startsWith('**') && part.endsWith('**')) {
        return (
          <strong key={`${keyPrefix}-${idx}`} className="font-bold text-white">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith('`') && part.endsWith('`')) {
        return (
          <code
            key={`${keyPrefix}-${idx}`}
            className="rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] text-emerald-300"
          >
            {part.slice(1, -1)}
          </code>
        );
      }
      const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
      if (linkMatch) {
        return (
          <a
            key={`${keyPrefix}-${idx}`}
            href={linkMatch[2]}
            target="_blank"
            rel="noreferrer"
            className="underline decoration-emerald-400/60 text-emerald-300 hover:text-emerald-200"
          >
            {linkMatch[1]}
          </a>
        );
      }
      return <React.Fragment key={`${keyPrefix}-${idx}`}>{part}</React.Fragment>;
    });
  };

  return (
    <div className="space-y-1.5 leading-relaxed">
      {lines.map((raw, i) => {
        const line = raw.trim();
        if (!line) return <div key={i} className="h-1" />;
        if (line.startsWith('### ')) {
          return (
            <h4 key={i} className="pt-1 text-xs font-extrabold uppercase tracking-wide text-emerald-300">
              {line.slice(4)}
            </h4>
          );
        }
        if (line.startsWith('## ')) {
          return (
            <h3 key={i} className="pt-1 text-sm font-extrabold text-white">
              {line.slice(3)}
            </h3>
          );
        }
        if (line.startsWith('- ') || line.startsWith('* ')) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400" />
              <span>{renderInline(line.slice(2), `b-${i}`)}</span>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="font-mono text-[11px] font-bold text-emerald-400">{numMatch[1]}.</span>
              <span>{renderInline(numMatch[2], `n-${i}`)}</span>
            </div>
          );
        }
        return <p key={i}>{renderInline(line, `p-${i}`)}</p>;
      })}
    </div>
  );
}

export default function AiAdvisorPanel({ workerUrl, shopContext, onClose }: AiAdvisorPanelProps) {
  const cleanBase = workerUrl.replace(/\/$/, '');
  const [mode, setMode] = useState<'text' | 'voice'>('text');

  // Text Chat state
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      role: 'assistant',
      content:
        "Hello! I'm **HisaabAI**, your global business advisor. Ask about margins, overdue receivables, cashflow forecasts, restock planning, or live market lookups.",
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  // Voice Live state
  const [voiceState, setVoiceState] = useState<'idle' | 'connecting' | 'live' | 'error'>('idle');
  const [voiceStatusText, setVoiceStatusText] = useState('Tap Start to begin a live voice session');
  const [muted, setMuted] = useState(false);
  const [assistantSpeaking, setAssistantSpeaking] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const setupCompleteRef = useRef(false);
  const mutedRef = useRef(false);
  const nextPlayTimeRef = useRef(0);
  const intentionalCloseRef = useRef(false);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, sending]);

  useEffect(() => {
    return () => {
      stopVoiceSession(true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stopVoiceSession(silent = false) {
    intentionalCloseRef.current = true;
    setupCompleteRef.current = false;
    setAssistantSpeaking(false);

    try {
      if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
        try {
          wsRef.current.send(JSON.stringify({ realtimeInput: { audioStreamEnd: true } }));
        } catch {}
        wsRef.current.close(1000, 'User ended session');
      }
    } catch {}
    wsRef.current = null;

    if (processorRef.current) {
      try {
        processorRef.current.disconnect();
      } catch {}
      processorRef.current = null;
    }
    if (sourceNodeRef.current) {
      try {
        sourceNodeRef.current.disconnect();
      } catch {}
      sourceNodeRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (playCtxRef.current) {
      playCtxRef.current.close().catch(() => {});
      playCtxRef.current = null;
    }
    nextPlayTimeRef.current = 0;

    if (!silent) {
      setVoiceState('idle');
      setVoiceStatusText('Session ended. Tap Start to talk again.');
    }
  }

  function schedulePcmPlayback(b64: string) {
    try {
      if (!playCtxRef.current) {
        playCtxRef.current = new AudioContext({ sampleRate: 24000 });
      }
      const ctx = playCtxRef.current;
      if (ctx.state === 'suspended') {
        ctx.resume().catch(() => {});
      }
      const float32 = base64ToFloat32(b64);
      if (float32.length === 0) return;

      const audioBuffer = ctx.createBuffer(1, float32.length, 24000);
      audioBuffer.copyToChannel(float32 as Float32Array<ArrayBuffer>, 0);

      const src = ctx.createBufferSource();
      src.buffer = audioBuffer;
      src.connect(ctx.destination);

      const now = ctx.currentTime;
      const startAt = Math.max(now + 0.02, nextPlayTimeRef.current);
      src.start(startAt);
      nextPlayTimeRef.current = startAt + audioBuffer.duration;

      setAssistantSpeaking(true);
      src.onended = () => {
        if (playCtxRef.current && playCtxRef.current.currentTime >= nextPlayTimeRef.current - 0.05) {
          setAssistantSpeaking(false);
        }
      };
    } catch {
      // ignore malformed chunk safely
    }
  }

  async function startVoiceSession() {
    stopVoiceSession(true);
    intentionalCloseRef.current = false;
    setVoiceState('connecting');
    setVoiceStatusText('Requesting secure voice channel…');

    try {
      // Resume/create AudioContexts directly inside user gesture for mobile Chrome/Safari
      const micCtx = new AudioContext();
      await micCtx.resume();
      audioCtxRef.current = micCtx;

      const playbackCtx = new AudioContext({ sampleRate: 24000 });
      await playbackCtx.resume();
      playCtxRef.current = playbackCtx;
      nextPlayTimeRef.current = 0;

      // Request microphone access
      setVoiceStatusText('Allow microphone access…');
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      // Mint short-lived voice token from Cloudflare Worker
      setVoiceStatusText('Connecting to HisaabAI Live…');
      const tokRes = await fetch(`${cleanBase}/ai/live-token`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ shopContext }),
      });
      const tokData = (await tokRes.json().catch(() => ({}))) as { wsUrl?: string; error?: string };
      if (!tokRes.ok || !tokData.wsUrl) {
        throw new Error(tokData.error || `Voice token failed (${tokRes.status})`);
      }

      const ws = new WebSocket(tokData.wsUrl);
      wsRef.current = ws;

      ws.onopen = () => {
        // Wait for server setupComplete (send empty setup to trigger constrained session handshake)
        try {
          ws.send(JSON.stringify({ setup: {} }));
        } catch {}
        setVoiceStatusText('Handshaking live audio…');
      };

      ws.onmessage = async (event) => {
        try {
          const text = event.data instanceof Blob ? await event.data.text() : String(event.data);
          const msg = JSON.parse(text) as {
            setupComplete?: Record<string, unknown>;
            serverContent?: {
              modelTurn?: {
                parts?: Array<{ inlineData?: { mimeType?: string; data?: string }; text?: string }>;
              };
              interrupted?: boolean;
            };
          };

          if (msg.setupComplete && !setupCompleteRef.current) {
            setupCompleteRef.current = true;
            setVoiceState('live');
            setVoiceStatusText('Live! Start speaking naturally.');

            // Start streaming 16kHz signed Int16 PCM from microphone
            if (audioCtxRef.current && streamRef.current) {
              const source = audioCtxRef.current.createMediaStreamSource(streamRef.current);
              const processor = audioCtxRef.current.createScriptProcessor(4096, 1, 1);
              sourceNodeRef.current = source;
              processorRef.current = processor;

              processor.onaudioprocess = (ev) => {
                if (!setupCompleteRef.current || mutedRef.current) return;
                if (!wsRef.current || wsRef.current.readyState !== WebSocket.OPEN) return;
                const input = ev.inputBuffer.getChannelData(0);
                const pcm16 = downsampleToInt16(input, ev.inputBuffer.sampleRate, 16000);
                const b64 = int16ToBase64(pcm16);
                wsRef.current.send(
                  JSON.stringify({
                    realtimeInput: {
                      audio: {
                        data: b64,
                        mimeType: 'audio/pcm;rate=16000',
                      },
                    },
                  })
                );
              };

              source.connect(processor);
              processor.connect(audioCtxRef.current.destination);
            }
          }

          if (msg.serverContent?.interrupted) {
            nextPlayTimeRef.current = playCtxRef.current?.currentTime || 0;
            setAssistantSpeaking(false);
          }

          const parts = msg.serverContent?.modelTurn?.parts || [];
          for (const part of parts) {
            if (part.inlineData?.data) {
              schedulePcmPlayback(part.inlineData.data);
            }
          }
        } catch {
          // ignore non-JSON frame safely
        }
      };

      ws.onerror = () => {
        if (!intentionalCloseRef.current) {
          setVoiceState('error');
          setVoiceStatusText('Voice connection encountered a network error. Please retry.');
        }
      };

      ws.onclose = (ev) => {
        setupCompleteRef.current = false;
        setAssistantSpeaking(false);
        if (!intentionalCloseRef.current) {
          const reason = ev.reason ? ` — ${ev.reason}` : '';
          setVoiceState('error');
          setVoiceStatusText(`Session closed (${ev.code})${reason}. Tap Start to retry.`);
          if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
          }
        }
      };
    } catch (err) {
      stopVoiceSession(true);
      setVoiceState('error');
      setVoiceStatusText(err instanceof Error ? err.message : 'Unable to start voice session.');
    }
  }

  async function handleSendText(e: React.FormEvent) {
    e.preventDefault();
    const prompt = input.trim();
    if (!prompt || sending) return;
    setInput('');
    setSending(true);

    const history = messages
      .filter((m) => !m.streaming)
      .map((m) => ({
        role: m.role,
        content: m.content,
        ...(m.role === 'assistant' ? { reasoning_content: m.reasoning || '' } : {}),
      }));

    const userMsg: ChatMessage = { role: 'user', content: prompt };
    setMessages((prev) => [...prev, userMsg, { role: 'assistant', content: '', streaming: true }]);

    try {
      const res = await fetch(`${cleanBase}/ai/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: [...history, { role: 'user', content: prompt }],
          shopContext,
          stream: true,
        }),
      });

      if (!res.ok || !res.body) {
        const errData = await res.json().catch(() => ({ error: `Request failed (${res.status})` }));
        throw new Error(errData.error || `HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accContent = '';
      let accReasoning = '';
      let accSources: SourceItem[] = [];
      let toolStatus = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const ev of events) {
          const line = ev.split('\n').find((l) => l.startsWith('data:'));
          if (!line) continue;
          const payload = line.replace(/^data:\s*/, '').trim();
          if (payload === '[DONE]') continue;
          try {
            const parsed = JSON.parse(payload) as {
              type?: string;
              delta?: string;
              content?: string;
              reasoning?: string;
              tool?: string;
              status?: string;
              sources?: SourceItem[];
              error?: string;
            };
            if (parsed.error) throw new Error(parsed.error);
            if (parsed.type === 'tool' || parsed.tool) {
              toolStatus = parsed.status || `Using ${parsed.tool}…`;
            } else if (parsed.sources) {
              accSources = parsed.sources;
              toolStatus = '';
            } else {
              if (parsed.reasoning) accReasoning += parsed.reasoning;
              if (parsed.delta) accContent += parsed.delta;
              else if (parsed.content) accContent += parsed.content;
            }
            setMessages((prev) => {
              const next = [...prev];
              next[next.length - 1] = {
                role: 'assistant',
                content: accContent,
                reasoning: accReasoning,
                sources: accSources,
                toolStatus,
                streaming: true,
              };
              return next;
            });
          } catch {
            // ignore partial SSE chunk
          }
        }
      }

      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = {
          role: 'assistant',
          content: accContent || 'No response received. Please try again.',
          reasoning: accReasoning,
          sources: accSources,
          streaming: false,
        };
        return next;
      });
    } catch (err) {
      setMessages((prev) => {
        const next = [...prev];
        next[next.length - 1] = {
          role: 'assistant',
          content: `**Error:** ${err instanceof Error ? err.message : 'Unable to reach HisaabAI.'}`,
          streaming: false,
        };
        return next;
      });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="glass-card flex h-[560px] max-h-[85vh] w-full flex-col overflow-hidden rounded-3xl border border-white/15 bg-slate-950/95 text-slate-100 shadow-2xl animate-pop-in">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <div className="grid h-9 w-9 place-items-center rounded-xl bg-gradient-to-br from-emerald-400 to-cyan-500 text-slate-950 shadow">
            <Bot className="h-5 w-5" />
          </div>
          <div>
            <h3 className="text-sm font-extrabold">HisaabAI Advisor</h3>
            <p className="text-[10px] text-emerald-400 font-semibold">Live Web + Voice Intelligence</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => {
              stopVoiceSession(true);
              setMode('text');
            }}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
              mode === 'text' ? 'bg-emerald-500 text-slate-950' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            Text
          </button>
          <button
            onClick={() => setMode('voice')}
            className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition ${
              mode === 'voice' ? 'bg-cyan-400 text-slate-950' : 'bg-white/5 text-slate-300 hover:bg-white/10'
            }`}
          >
            Voice
          </button>
          {onClose && (
            <button onClick={() => { stopVoiceSession(true); onClose(); }} className="ml-1 rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white">
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* TEXT MODE */}
      {mode === 'text' ? (
        <>
          <div className="flex-1 space-y-3 overflow-y-auto p-4 text-xs">
            {messages.map((m, idx) => (
              <div key={idx} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 ${
                    m.role === 'user'
                      ? 'bg-gradient-to-br from-emerald-500 to-teal-500 font-semibold text-slate-950'
                      : 'border border-white/10 bg-slate-900/90 text-slate-200'
                  }`}
                >
                  {m.toolStatus && (
                    <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full bg-cyan-500/15 px-2 py-0.5 text-[10px] font-semibold text-cyan-300">
                      <Globe className="h-3 w-3 animate-spin" />
                      {m.toolStatus}
                    </div>
                  )}
                  {m.role === 'assistant' ? (
                    <>
                      <FormattedMessage text={m.content} />
                      {m.streaming && <span className="streaming-cursor" />}
                      {m.sources && m.sources.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5 pt-2 border-t border-white/10">
                          {m.sources.map((s, si) => (
                            <a
                              key={si}
                              href={s.url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 rounded-full bg-white/5 px-2 py-0.5 text-[10px] text-emerald-300 hover:bg-white/10"
                            >
                              <Globe className="h-2.5 w-2.5" />
                              <span className="max-w-[140px] truncate">{s.title}</span>
                            </a>
                          ))}
                        </div>
                      )}
                      {!m.streaming && m.content && (
                        <button
                          onClick={() => {
                            navigator.clipboard?.writeText(m.content);
                            setCopiedIdx(idx);
                            setTimeout(() => setCopiedIdx(null), 1500);
                          }}
                          className="mt-1.5 inline-flex items-center gap-1 text-[10px] text-slate-400 hover:text-emerald-300"
                        >
                          {copiedIdx === idx ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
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
            <div ref={bottomRef} />
          </div>

          <form onSubmit={handleSendText} className="flex gap-2 border-t border-white/10 p-3">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask HisaabAI anything…"
              className="flex-1 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs text-white outline-none focus:border-emerald-400"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="grid h-9 w-9 place-items-center rounded-xl bg-emerald-500 text-slate-950 disabled:opacity-40 hover:bg-emerald-400 transition"
              aria-label="Send"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </>
      ) : (
        /* VOICE MODE */
        <div className="flex flex-1 flex-col items-center justify-center gap-5 p-6 text-center">
          <div
            className={`relative grid h-28 w-28 place-items-center rounded-full transition-all duration-300 ${
              voiceState === 'live'
                ? assistantSpeaking
                  ? 'bg-gradient-to-br from-cyan-400 to-emerald-400 shadow-[0_0_50px_rgba(34,211,238,0.6)] scale-105'
                  : 'bg-gradient-to-br from-emerald-400 to-teal-500 shadow-[0_0_36px_rgba(16,185,129,0.5)] animate-pulse-ring'
                : voiceState === 'connecting'
                ? 'bg-amber-500/30 border border-amber-400/60 animate-pulse'
                : voiceState === 'error'
                ? 'bg-rose-500/20 border border-rose-400/60'
                : 'bg-white/10 border border-white/15'
            }`}
          >
            {assistantSpeaking ? (
              <Volume2 className="h-11 w-11 text-slate-950" />
            ) : (
              <Mic className={`h-11 w-11 ${voiceState === 'live' ? 'text-slate-950' : 'text-white'}`} />
            )}
          </div>

          <div className="space-y-1 max-w-xs">
            <div className="text-sm font-extrabold">
              {voiceState === 'live'
                ? assistantSpeaking
                  ? 'HisaabAI is speaking…'
                  : muted
                  ? 'Microphone muted'
                  : 'Listening live…'
                : voiceState === 'connecting'
                ? 'Connecting…'
                : voiceState === 'error'
                ? 'Voice Error'
                : 'Real-Time Voice Advisor'}
            </div>
            <p className={`text-xs ${voiceState === 'error' ? 'text-rose-300' : 'text-slate-400'}`}>
              {voiceStatusText}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {voiceState === 'live' ? (
              <>
                <button
                  onClick={() => setMuted((m) => !m)}
                  className={`inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold transition ${
                    muted ? 'bg-amber-500 text-slate-950' : 'bg-white/10 text-white hover:bg-white/20'
                  }`}
                >
                  {muted ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  {muted ? 'Unmute' : 'Mute'}
                </button>
                <button
                  onClick={() => stopVoiceSession(false)}
                  className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-xs font-bold text-white hover:bg-rose-500"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                  End
                </button>
              </>
            ) : (
              <button
                onClick={startVoiceSession}
                disabled={voiceState === 'connecting'}
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-400 px-6 py-3 text-xs font-extrabold text-slate-950 shadow-lg hover:opacity-95 disabled:opacity-50"
              >
                <Mic className="h-4 w-4" />
                {voiceState === 'connecting' ? 'Starting…' : 'Start Live Voice'}
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
