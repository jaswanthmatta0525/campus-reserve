import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2, Trash2 } from 'lucide-react';

interface HoldToConfirmButtonProps {
  label: string;
  holdingLabel?: string;
  busyLabel?: string;
  holdDurationMs?: number;
  busy?: boolean;
  disabled?: boolean;
  onConfirm: () => void;
}

export function HoldToConfirmButton({
  label,
  holdingLabel = 'Keep holding...',
  busyLabel = 'Resetting...',
  holdDurationMs = 1500,
  busy = false,
  disabled = false,
  onConfirm,
}: HoldToConfirmButtonProps) {
  const [holding, setHolding] = useState(false);
  const timerRef = useRef<number | null>(null);
  const triggeredRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => clearTimer();
  }, [clearTimer]);

  const startHold = useCallback(() => {
    if (busy || disabled || holding) return;
    triggeredRef.current = false;
    setHolding(true);
    clearTimer();
    timerRef.current = window.setTimeout(() => {
      triggeredRef.current = true;
      setHolding(false);
      timerRef.current = null;
      onConfirm();
    }, holdDurationMs);
  }, [busy, disabled, holding, clearTimer, holdDurationMs, onConfirm]);

  const cancelHold = useCallback(() => {
    if (triggeredRef.current) {
      triggeredRef.current = false;
      return;
    }
    clearTimer();
    setHolding(false);
  }, [clearTimer]);

  const isDisabled = busy || disabled;

  return (
    <button
      type="button"
      disabled={isDisabled}
      aria-label={`${label} (press and hold to confirm)`}
      title="Press and hold for 1.5 seconds to confirm"
      onPointerDown={(event) => {
        if (event.button !== 0 && event.pointerType === 'mouse') return;
        startHold();
      }}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={(event) => {
        if ((event.key === ' ' || event.key === 'Enter') && !event.repeat) {
          event.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(event) => {
        if (event.key === ' ' || event.key === 'Enter') {
          event.preventDefault();
          cancelHold();
        }
      }}
      onBlur={cancelHold}
      className="relative inline-flex select-none items-center gap-1.5 overflow-hidden whitespace-nowrap rounded-lg border border-rose-200/90 bg-white px-3 py-1.5 text-xs font-medium text-rose-700 shadow-2xs transition-colors hover:border-rose-300 hover:bg-rose-50 disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 origin-left bg-rose-600 transition-transform ${
          holding
            ? 'scale-x-100 duration-[1500ms] ease-linear'
            : 'scale-x-0 duration-150 ease-out'
        }`}
      />
      <span
        className={`relative z-10 inline-flex items-center gap-1.5 transition-colors duration-200 ${
          holding ? 'text-white' : 'text-rose-700'
        }`}
      >
        {busy ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {busy ? busyLabel : holding ? holdingLabel : label}
      </span>
    </button>
  );
}
