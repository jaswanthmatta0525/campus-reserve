import { useEffect, useRef, useState } from 'react';
import { Check, Copy } from 'lucide-react';

interface CopyCodeButtonProps {
  value: string;
  showLabel?: boolean;
  size?: 'sm' | 'md';
  className?: string;
}

export function CopyCodeButton({
  value,
  showLabel = false,
  size = 'sm',
  className = '',
}: CopyCodeButtonProps) {
  const [copied, setCopied] = useState(false);
  const resetTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const handleCopy = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(value);
      } else {
        const helper = document.createElement('textarea');
        helper.value = value;
        helper.setAttribute('readonly', '');
        helper.className = 'fixed opacity-0 pointer-events-none';
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        document.body.removeChild(helper);
      }
    } catch {
      // Fallback silently in sandboxed contexts; still give tactile visual feedback
    }

    setCopied(true);
    if (resetTimerRef.current !== null) {
      window.clearTimeout(resetTimerRef.current);
    }
    resetTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      resetTimerRef.current = null;
    }, 2000);
  };

  const iconSize = size === 'md' ? 'h-4 w-4' : 'h-3.5 w-3.5';
  const paddingClass = showLabel
    ? size === 'md'
      ? 'px-3 py-1.5 text-xs'
      : 'px-2.5 py-1 text-[11px]'
    : size === 'md'
      ? 'p-2'
      : 'p-1.5';

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? 'Copied reference code' : `Copy reference code ${value}`}
      className={`inline-flex items-center gap-1.5 rounded-lg border shadow-2xs transition-all duration-200 ${
        copied
          ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
          : 'border-slate-200/80 bg-white text-slate-600 hover:border-indigo-200 hover:bg-indigo-50/50 hover:text-indigo-700'
      } ${paddingClass} ${className}`}
    >
      <span className={`relative inline-flex ${iconSize} items-center justify-center`}>
        <Copy
          aria-hidden="true"
          className={`absolute inset-0 ${iconSize} transition-all duration-200 ${
            copied ? 'scale-50 -rotate-90 opacity-0' : 'scale-100 rotate-0 opacity-100'
          }`}
        />
        <Check
          aria-hidden="true"
          className={`absolute inset-0 ${iconSize} text-emerald-600 transition-all duration-200 ${
            copied ? 'scale-100 rotate-0 opacity-100' : 'scale-50 rotate-90 opacity-0'
          }`}
        />
      </span>
      {showLabel && (
        <span className="font-medium transition-opacity duration-200">
          {copied ? 'Copied' : 'Copy'}
        </span>
      )}
    </button>
  );
}
