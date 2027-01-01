import { useEffect, useState } from 'react';
import { RotateCcw } from 'lucide-react';

interface UndoToastProps {
  toastKey: string;
  message: string;
  subMessage?: string;
  durationSeconds?: number;
  onUndo: () => void;
  onExpire: () => void;
}

const RADIUS = 14;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function UndoToast({
  toastKey,
  message,
  subMessage,
  durationSeconds = 5,
  onUndo,
  onExpire,
}: UndoToastProps) {
  const [secondsLeft, setSecondsLeft] = useState(durationSeconds);

  useEffect(() => {
    setSecondsLeft(durationSeconds);
    const interval = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    const timeout = window.setTimeout(() => {
      onExpire();
    }, durationSeconds * 1000);

    return () => {
      window.clearInterval(interval);
      window.clearTimeout(timeout);
    };
  }, [toastKey, durationSeconds, onExpire]);

  return (
    <div
      key={toastKey}
      role="status"
      aria-live="polite"
      className="anim-stagger-rise fixed right-5 bottom-5 z-50 flex w-[calc(100vw-2.5rem)] max-w-sm items-center gap-3.5 rounded-2xl border border-slate-200/70 bg-white/95 px-4 py-3.5 shadow-xl shadow-slate-900/10 backdrop-blur-lg"
    >
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center">
        <svg className="h-9 w-9 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
          <circle
            cx="18"
            cy="18"
            r={RADIUS}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth="2.5"
          />
          <circle
            key={toastKey}
            cx="18"
            cy="18"
            r={RADIUS}
            fill="none"
            stroke="#4f46e5"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            className="anim-ring-drain"
          />
        </svg>
        <span className="absolute font-mono text-xs font-semibold text-[#0B1329] tabular-nums">
          {Math.max(0, secondsLeft)}
        </span>
      </div>

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-[#0B1329]">{message}</p>
        {subMessage && <p className="truncate font-mono text-xs text-slate-500 tabular-nums">{subMessage}</p>}
      </div>

      <button
        type="button"
        onClick={onUndo}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-[#0B1329] shadow-2xs transition-colors hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
      >
        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
        Undo
      </button>
    </div>
  );
}
