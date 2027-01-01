import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';

interface NoticeBannerProps {
  tone: 'error' | 'success' | 'info' | 'warning';
  title?: string;
  message: string;
  onDismiss?: () => void;
}

const TONE_CLASSES: Record<NoticeBannerProps['tone'], string> = {
  error: 'border-rose-200/80 bg-rose-50/90 text-rose-900',
  success: 'border-emerald-200/80 bg-emerald-50/90 text-emerald-900',
  info: 'border-indigo-100 bg-indigo-50/70 text-indigo-900',
  warning: 'border-amber-200/80 bg-amber-50/90 text-amber-900',
};

const ICON_COLOR: Record<NoticeBannerProps['tone'], string> = {
  error: 'text-rose-600',
  success: 'text-emerald-600',
  info: 'text-indigo-600',
  warning: 'text-amber-600',
};

export function NoticeBanner({ tone, title, message, onDismiss }: NoticeBannerProps) {
  const Icon = tone === 'success' ? CheckCircle2 : tone === 'info' ? Info : AlertCircle;

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 text-sm shadow-2xs ${TONE_CLASSES[tone]}`}
    >
      <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${ICON_COLOR[tone]}`} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        {title && <p className="font-semibold text-[#0B1329]">{title}</p>}
        <p className={title ? 'mt-0.5 leading-relaxed' : 'leading-relaxed'}>{message}</p>
      </div>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notice"
          className="shrink-0 rounded-lg p-1 text-slate-500 transition-colors hover:bg-black/5 hover:text-[#0B1329]"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      )}
    </div>
  );
}
