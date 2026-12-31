import React, { useEffect, useRef, useState } from 'react';

interface BarcodeScannerModalProps {
  open: boolean;
  onClose: () => void;
  onDetected: (code: string) => void;
}

interface NativeBarcodeDetector {
  detect(source: ImageBitmapSource): Promise<Array<{ rawValue: string; format: string }>>;
}

declare global {
  interface Window {
    BarcodeDetector?: new (opts?: { formats?: string[] }) => NativeBarcodeDetector;
  }
}

export function normalizeBarcode(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, '');
  // Normalize 12-digit UPC-A to 13-digit EAN-13 with leading zero so scans match across devices
  if (/^\d{12}$/.test(cleaned)) return '0' + cleaned;
  return cleaned;
}

export const BarcodeScannerModal: React.FC<BarcodeScannerModalProps> = ({ open, onClose, onDetected }) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const lastScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const [manualCode, setManualCode] = useState('');
  const [status, setStatus] = useState<'idle' | 'scanning' | 'unsupported' | 'error'>('idle');
  const [message, setMessage] = useState('');

  useEffect(() => {
    if (!open) return;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let active = true;

    async function start() {
      if (!window.BarcodeDetector || !navigator.mediaDevices?.getUserMedia) {
        setStatus('unsupported');
        setMessage('Native camera barcode detection is unavailable on this browser. Enter or paste a barcode below.');
        return;
      }
      try {
        setStatus('scanning');
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
          audio: false,
        });
        if (!active || !videoRef.current) return;
        videoRef.current.srcObject = stream;
        await videoRef.current.play();

        const detector = new window.BarcodeDetector({
          formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'],
        });

        const loop = async () => {
          if (!active || !videoRef.current) return;
          try {
            if (videoRef.current.readyState >= 2) {
              const codes = await detector.detect(videoRef.current);
              if (codes.length > 0 && codes[0].rawValue) {
                const normalized = normalizeBarcode(codes[0].rawValue);
                const now = Date.now();
                // 1.5s duplicate scan shield
                if (normalized !== lastScanRef.current.code || now - lastScanRef.current.at > 1500) {
                  lastScanRef.current = { code: normalized, at: now };
                  if (navigator.vibrate) navigator.vibrate(40);
                  onDetected(normalized);
                }
              }
            }
          } catch {
            // frame decode skipped safely
          }
          rafId = requestAnimationFrame(loop);
        };
        rafId = requestAnimationFrame(loop);
      } catch (err) {
        setStatus('error');
        setMessage(err instanceof Error ? err.message : 'Camera permission denied.');
      }
    }

    start();

    return () => {
      active = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [open, onDetected]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="glass-card w-full max-w-md rounded-2xl border border-white/10 p-5 text-white shadow-2xl">
        <div className="mb-3 flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold">Express Barcode & QR Scanner</h3>
            <p className="text-xs text-slate-400">UPC-A / EAN-13 normalized · 1.5s duplicate shield</p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg bg-white/10 px-3 py-1 text-xs font-medium hover:bg-white/20"
          >
            Close
          </button>
        </div>

        <div className="relative overflow-hidden rounded-xl bg-slate-950 aspect-video mb-4 flex items-center justify-center border border-white/10">
          {status === 'scanning' ? (
            <>
              <video ref={videoRef} className="h-full w-full object-cover" muted playsInline />
              <div className="pointer-events-none absolute inset-8 rounded-xl border-2 border-emerald-400/80 shadow-[0_0_24px_rgba(16,185,129,0.45)]" />
            </>
          ) : (
            <p className="px-6 text-center text-xs text-slate-300">{message || 'Initializing camera...'}</p>
          )}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!manualCode.trim()) return;
            onDetected(normalizeBarcode(manualCode));
            setManualCode('');
          }}
          className="flex gap-2"
        >
          <input
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="Manual barcode or QR value..."
            className="flex-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-sm outline-none focus:border-emerald-400"
          />
          <button
            type="submit"
            className="rounded-xl bg-emerald-500 px-4 py-2 text-sm font-semibold text-slate-950 hover:bg-emerald-400"
          >
            Add
          </button>
        </form>
      </div>
    </div>
  );
};
