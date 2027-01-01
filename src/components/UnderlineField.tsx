import type { InputHTMLAttributes, SelectHTMLAttributes } from 'react';
import { ChevronDown } from 'lucide-react';

interface UnderlineInputProps extends InputHTMLAttributes<HTMLInputElement> {
  id: string;
  label: string;
  helperText?: string;
  errorText?: string;
  mono?: boolean;
}

export function UnderlineInput({
  id,
  label,
  helperText,
  errorText,
  mono = false,
  className = '',
  ...props
}: UnderlineInputProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium tracking-tight text-slate-700">
        {label}
      </label>
      <input
        id={id}
        className={`w-full rounded-none border-0 border-b bg-transparent px-0 py-2.5 text-sm text-[#0F172A] placeholder:text-slate-400 outline-none transition-colors duration-200 focus:ring-0 ${
          errorText
            ? 'border-rose-500 focus:border-rose-600'
            : 'border-slate-200 hover:border-slate-300 focus:border-indigo-600'
        } ${mono ? 'font-mono' : ''} ${className}`}
        {...props}
      />
      {errorText ? (
        <p className="text-xs leading-relaxed text-rose-700">{errorText}</p>
      ) : helperText ? (
        <p className="text-xs leading-relaxed text-slate-500">{helperText}</p>
      ) : null}
    </div>
  );
}

interface UnderlineSelectProps extends SelectHTMLAttributes<HTMLSelectElement> {
  id: string;
  label: string;
  helperText?: string;
  mono?: boolean;
}

export function UnderlineSelect({
  id,
  label,
  helperText,
  mono = false,
  className = '',
  children,
  ...props
}: UnderlineSelectProps) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-xs font-medium tracking-tight text-slate-700">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          className={`w-full appearance-none rounded-none border-0 border-b border-slate-200 bg-transparent py-2.5 pr-7 pl-0 text-sm text-[#0F172A] outline-none transition-colors duration-200 hover:border-slate-300 focus:border-indigo-600 focus:ring-0 ${
            mono ? 'font-mono' : ''
          } ${className}`}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-0 h-4 w-4 -translate-y-1/2 text-slate-400"
        />
      </div>
      {helperText && <p className="text-xs leading-relaxed text-slate-500">{helperText}</p>}
    </div>
  );
}
