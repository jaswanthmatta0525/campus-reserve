import { useEffect, useRef, useState } from 'react';
import {
  Building2,
  Check,
  Clock,
  CreditCard,
  Loader2,
  Lock,
  Smartphone,
  X,
} from 'lucide-react';
import type { BookingRecord, FacilityRecord } from '../types';
import {
  calculateAuditoriumTotalFee,
  formatCountdown,
  formatCurrencyINR,
  getDurationHoursFromSlotId,
  getRemainingSeconds,
} from '../utils/bookingLogic';
import { CopyCodeButton } from './CopyCodeButton';
import { UnderlineInput, UnderlineSelect } from './UnderlineField';
import { useElasticPill } from '../hooks/useElasticPill';

export type PaymentMethod = 'UPI' | 'Card' | 'NetBanking';

interface PaymentModalProps {
  booking: BookingRecord;
  facility: FacilityRecord;
  busy: boolean;
  error: string | null;
  onConfirmPayment: (method: PaymentMethod) => Promise<string>;
  onSimulateFail: () => void;
  onAutoExpire: () => void;
  onClose: () => void;
}

const NETBANKING_BANKS = [
  'HDFC Bank',
  'ICICI Bank',
  'State Bank of India',
  'Axis Bank',
  'Kotak Mahindra Bank',
] as const;

export function PaymentModal({
  booking,
  facility,
  busy,
  error,
  onConfirmPayment,
  onSimulateFail,
  onAutoExpire,
  onClose,
}: PaymentModalProps) {
  const [stage, setStage] = useState<'form' | 'processing' | 'receipt'>('form');
  const [method, setMethod] = useState<PaymentMethod>('UPI');
  const [upiId, setUpiId] = useState('student@okaxis');
  const [cardNumber, setCardNumber] = useState('4532 •••• •••• 4242');
  const [cardExpiry, setCardExpiry] = useState('08/29');
  const [cardCvv, setCardCvv] = useState('482');
  const [cardName, setCardName] = useState('Campus Student Club');
  const [selectedBank, setSelectedBank] = useState<string>(NETBANKING_BANKS[0]);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [receiptCode, setReceiptCode] = useState<string | null>(null);
  const [receiptTxnId, setReceiptTxnId] = useState<string>('');

  const [remainingSeconds, setRemainingSeconds] = useState(() =>
    getRemainingSeconds(booking.holdExpiresAt)
  );
  const [autoExpiredTriggered, setAutoExpiredTriggered] = useState(false);
  const methodTabContainerRef = useRef<HTMLDivElement | null>(null);
  const methodTabRefs = useRef<Record<string, HTMLElement | null>>({});
  const methodTabPillRef = useRef<HTMLSpanElement | null>(null);

  useElasticPill({
    activeKey: stage === 'form' ? method : '',
    containerRef: methodTabContainerRef,
    itemRefs: methodTabRefs,
    pillRef: methodTabPillRef,
  });

  const durationHours = getDurationHoursFromSlotId(booking.slotId);
  const totalFee = calculateAuditoriumTotalFee(facility.feeAmount, durationHours);
  const displaySlotRange = booking.slotId.replace('-', ' – ');

  useEffect(() => {
    if (stage === 'receipt') return;
    const tick = () => {
      const seconds = getRemainingSeconds(booking.holdExpiresAt);
      setRemainingSeconds(seconds);
      if (seconds <= 0 && !autoExpiredTriggered && stage === 'form') {
        setAutoExpiredTriggered(true);
        onAutoExpire();
      }
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [booking.holdExpiresAt, autoExpiredTriggered, onAutoExpire, stage]);

  useEffect(() => {
    const canDismiss = stage !== 'processing' && !busy;
    if (!canDismiss) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [stage, busy, onClose]);

  const handleBackdropClick = (event: React.MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget && stage !== 'processing' && !busy) {
      onClose();
    }
  };

  const handlePaymentSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setValidationError(null);

    if (method === 'UPI' && !upiId.trim().includes('@')) {
      setValidationError('Enter a valid UPI ID (for example, student@okaxis).');
      return;
    }
    if (
      method === 'Card' &&
      (!cardName.trim() || cardNumber.trim().length < 8 || cardCvv.trim().length < 3)
    ) {
      setValidationError('Complete cardholder name, card number, and 3-digit CVV.');
      return;
    }

    setStage('processing');

    try {
      await new Promise((resolve) => window.setTimeout(resolve, 1500));
      const code = await onConfirmPayment(method);
      const txnSuffix = Math.floor(100000 + Math.random() * 899999);
      setReceiptTxnId(`SBX-${method.toUpperCase()}-${txnSuffix}`);
      setReceiptCode(code);
      setStage('receipt');
    } catch {
      setStage('form');
    }
  };

  const isExpiringSoon = remainingSeconds <= 60;
  const methodDisplay =
    method === 'NetBanking' ? `NetBanking (${selectedBank}) – Sandbox` : `${method} – Sandbox`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#0B1329]/55 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="payment-modal-title"
      onClick={handleBackdropClick}
    >
      <div className="anim-stagger-rise flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-slate-200/70 bg-white shadow-2xl shadow-slate-900/20">
        {stage === 'receipt' ? (
          <>
            <div className="relative shrink-0 bg-gradient-to-b from-emerald-50 to-emerald-50/40 px-6 pt-5 pb-5">
              <button
                type="button"
                onClick={onClose}
                disabled={busy}
                aria-label="Close receipt modal"
                className="absolute top-4 right-4 rounded-lg p-1.5 text-emerald-900/60 transition-colors hover:bg-emerald-100/80 hover:text-emerald-950 disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/90 bg-white px-3 py-1 text-xs font-semibold text-emerald-700 shadow-2xs">
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                Payment Confirmed
              </span>

              <h2
                id="payment-modal-title"
                className="mt-3 text-xl font-semibold tracking-tight text-[#0B1329]"
              >
                Digital Campus Pass
              </h2>
              <p className="mt-1 text-xs text-emerald-900/75">
                Present this reference code at the auditorium desk for check-in.
              </p>

              <div className="mt-4 flex flex-col items-center justify-center rounded-xl border border-emerald-200/70 bg-white/95 px-5 py-4 text-center shadow-2xs">
                <p className="font-mono text-[10px] font-semibold tracking-[0.2em] text-slate-400 uppercase">
                  Reference Code
                </p>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-3">
                  <span
                    className="font-mono text-2xl font-bold tracking-[0.14em] text-[#0B1329] tabular-nums sm:text-[1.75rem]"
                    data-testid="receipt-reference-code"
                  >
                    {receiptCode}
                  </span>
                  {receiptCode && <CopyCodeButton value={receiptCode} showLabel size="md" />}
                </div>
              </div>
            </div>

            <div className="relative flex shrink-0 items-center bg-white">
              <span
                aria-hidden="true"
                className="-ml-2.5 h-5 w-5 shrink-0 rounded-full border border-slate-200/80 bg-[#0B1329]/55"
              />
              <div className="w-full border-t-2 border-dashed border-slate-200" />
              <span
                aria-hidden="true"
                className="-mr-2.5 h-5 w-5 shrink-0 rounded-full border border-slate-200/80 bg-[#0B1329]/55"
              />
            </div>

            <div className="overflow-y-auto px-6 py-3">
              <dl className="divide-y divide-slate-100 text-sm">
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-slate-500">Facility</dt>
                  <dd className="text-right font-medium text-[#0B1329]">{booking.facilityName}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-slate-500">Date &amp; time</dt>
                  <dd className="text-right font-mono text-[#0B1329] tabular-nums">
                    {booking.date} · {displaySlotRange}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-slate-500">Duration</dt>
                  <dd className="text-right font-mono text-[#0B1329] tabular-nums">
                    {durationHours} {durationHours === 1 ? 'hour' : 'hours'}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-slate-500">Payment method</dt>
                  <dd className="text-right text-[#0B1329]">{methodDisplay}</dd>
                </div>
                <div className="flex items-center justify-between gap-4 py-2.5">
                  <dt className="text-slate-500">Transaction ID</dt>
                  <dd className="text-right font-mono text-xs text-slate-600 tabular-nums">
                    {receiptTxnId}
                  </dd>
                </div>
                <div className="flex items-center justify-between gap-4 pt-3 pb-1.5">
                  <dt className="font-semibold text-[#0B1329]">Total paid</dt>
                  <dd className="font-mono text-lg font-bold text-[#0B1329] tabular-nums">
                    {formatCurrencyINR(totalFee)}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="flex shrink-0 justify-end border-t border-slate-100 bg-slate-50/70 px-6 py-4">
              <button
                type="button"
                onClick={onClose}
                className="w-full rounded-xl bg-[#0B1329] px-7 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#1E293B] sm:w-auto"
              >
                Done
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex shrink-0 items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
              <div>
                <p className="text-xs font-medium text-slate-500">
                  Sandbox checkout · Auditorium hold
                </p>
                <h2
                  id="payment-modal-title"
                  className="mt-0.5 text-lg font-semibold tracking-tight text-[#0B1329]"
                >
                  {stage === 'processing' ? 'Processing payment...' : 'Complete payment'}
                </h2>
              </div>
              {stage !== 'processing' && (
                <button
                  type="button"
                  onClick={onClose}
                  disabled={busy}
                  aria-label="Close payment modal"
                  className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-[#0B1329] disabled:opacity-50"
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </div>

            {stage === 'processing' ? (
              <div className="flex flex-col items-center justify-center px-6 py-16 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-50 text-indigo-600">
                  <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
                </span>
                <p className="mt-4 text-base font-semibold text-[#0B1329]">Processing payment...</p>
                <p className="mt-1.5 max-w-xs text-sm text-slate-500">
                  Authorizing{' '}
                  <span className="font-mono font-semibold text-[#0B1329] tabular-nums">
                    {formatCurrencyINR(totalFee)}
                  </span>{' '}
                  via {method} and locking your {durationHours}-hour auditorium reservation.
                </p>
              </div>
            ) : (
              <form onSubmit={handlePaymentSubmit} className="flex min-h-0 flex-1 flex-col">
                <div className="space-y-5 overflow-y-auto px-6 py-5">
                  <div
                    className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
                      isExpiringSoon
                        ? 'border-rose-200 bg-rose-50 text-rose-900'
                        : 'border-amber-200/80 bg-amber-50/90 text-amber-900'
                    }`}
                  >
                    <span className="flex items-center gap-2 text-sm font-medium">
                      <Clock className="h-4 w-4 shrink-0" aria-hidden="true" />
                      Hold expires in
                    </span>
                    <span
                      className="font-mono text-lg font-semibold tabular-nums"
                      data-testid="payment-countdown"
                    >
                      {formatCountdown(remainingSeconds)}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-slate-100 pb-4 text-sm">
                    <div>
                      <p className="font-semibold text-[#0B1329]">{booking.facilityName}</p>
                      <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                        {booking.date} · {displaySlotRange} ({durationHours} hr
                        {durationHours > 1 ? 's' : ''} × {formatCurrencyINR(facility.feeAmount)})
                      </p>
                    </div>
                    <p className="font-mono text-lg font-bold text-[#0B1329] tabular-nums">
                      {formatCurrencyINR(totalFee)}
                    </p>
                  </div>

                  <div
                    ref={methodTabContainerRef}
                    className="relative grid grid-cols-3 gap-1 rounded-full border border-slate-200/60 bg-slate-100/80 p-1"
                    role="tablist"
                    aria-label="Payment method"
                  >
                    <span
                      ref={methodTabPillRef}
                      aria-hidden="true"
                      className="pointer-events-none absolute z-0 rounded-full bg-indigo-50 opacity-0 ring-1 ring-inset ring-indigo-200/70 will-change-[left,right,transform]"
                    />
                    {(
                      [
                        { id: 'UPI', label: 'UPI', icon: Smartphone },
                        { id: 'Card', label: 'Card', icon: CreditCard },
                        { id: 'NetBanking', label: 'NetBanking', icon: Building2 },
                      ] as const
                    ).map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        ref={(node) => {
                          methodTabRefs.current[id] = node;
                        }}
                        type="button"
                        role="tab"
                        aria-selected={method === id}
                        onClick={() => {
                          setMethod(id);
                          setValidationError(null);
                        }}
                        className={`relative z-10 inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium transition-colors duration-200 ${
                          method === id
                            ? 'text-indigo-700'
                            : 'text-[#1E293B]/75 hover:text-[#0B1329]'
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        {label}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-5 pt-1">
                    {method === 'UPI' && (
                      <UnderlineInput
                        id="sandbox-upi-id"
                        label="UPI ID"
                        type="text"
                        required
                        mono
                        value={upiId}
                        onChange={(e) => setUpiId(e.target.value)}
                        placeholder="name@okaxis"
                        helperText="Sandbox mode — no real bank debit will occur."
                      />
                    )}

                    {method === 'Card' && (
                      <>
                        <UnderlineInput
                          id="sandbox-card-name"
                          label="Cardholder name"
                          type="text"
                          required
                          value={cardName}
                          onChange={(e) => setCardName(e.target.value)}
                          placeholder="Name on card"
                        />
                        <UnderlineInput
                          id="sandbox-card-number"
                          label="Card number"
                          type="text"
                          required
                          mono
                          value={cardNumber}
                          onChange={(e) => setCardNumber(e.target.value)}
                          placeholder="4532 0000 0000 4242"
                        />
                        <div className="grid grid-cols-2 gap-6">
                          <UnderlineInput
                            id="sandbox-card-expiry"
                            label="Expiry (MM/YY)"
                            type="text"
                            required
                            mono
                            value={cardExpiry}
                            onChange={(e) => setCardExpiry(e.target.value)}
                            placeholder="08/29"
                          />
                          <UnderlineInput
                            id="sandbox-card-cvv"
                            label="CVV"
                            type="password"
                            required
                            mono
                            maxLength={4}
                            value={cardCvv}
                            onChange={(e) => setCardCvv(e.target.value)}
                            placeholder="482"
                          />
                        </div>
                      </>
                    )}

                    {method === 'NetBanking' && (
                      <UnderlineSelect
                        id="sandbox-netbanking-bank"
                        label="Select bank"
                        value={selectedBank}
                        onChange={(e) => setSelectedBank(e.target.value)}
                        helperText="Simulated bank authorization completes inside this modal."
                      >
                        {NETBANKING_BANKS.map((bank) => (
                          <option key={bank} value={bank}>
                            {bank}
                          </option>
                        ))}
                      </UnderlineSelect>
                    )}
                  </div>

                  {(validationError || error) && (
                    <div
                      role="alert"
                      className="rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800"
                    >
                      {validationError || error}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 flex-col gap-2.5 border-t border-slate-100 bg-slate-50/70 px-6 py-4 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={onClose}
                    disabled={busy}
                    className="whitespace-nowrap rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-sm font-medium text-[#1E293B] shadow-2xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Close
                  </button>
                  <button
                    type="button"
                    onClick={onSimulateFail}
                    disabled={busy}
                    className="whitespace-nowrap rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-sm font-medium text-[#1E293B] shadow-2xs transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Simulate Fail
                  </button>
                  <button
                    type="submit"
                    disabled={busy || remainingSeconds <= 0}
                    className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-all hover:from-indigo-700 hover:to-violet-700 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Lock className="h-3.5 w-3.5" aria-hidden="true" />
                    Pay {formatCurrencyINR(totalFee)}
                  </button>
                </div>
              </form>
            )}
          </>
        )}
      </div>
    </div>
  );
}
