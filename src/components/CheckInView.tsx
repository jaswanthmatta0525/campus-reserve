import { useState } from 'react';
import { CheckCircle2, Lock, Search } from 'lucide-react';
import { lookupBookingForCheckIn, performCheckIn } from '../firebase/bookingService';
import type { BookingRecord, UserProfile } from '../types';
import {
  formatModuleLabel,
  formatStatusLabel,
  getDurationHoursFromSlotId,
} from '../utils/bookingLogic';
import { normalizeReferenceCode } from '../utils/codes';
import { NoticeBanner } from './NoticeBanner';

interface CheckInViewProps {
  user: UserProfile;
}

export function CheckInView({ user }: CheckInViewProps) {
  const [codeInput, setCodeInput] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);
  const [result, setResult] = useState<BookingRecord | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  if (user.role === 'STUDENT') {
    return (
      <div className="rounded-2xl border border-slate-200/60 bg-white p-10 text-center shadow-sm">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-[#0B1329]">
          Desk check-in is role restricted
        </h1>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
          This area is only available to authorized Staff and Counselor accounts.
        </p>
      </div>
    );
  }

  const handleLookup = async (event: React.FormEvent) => {
    event.preventDefault();
    const cleaned = normalizeReferenceCode(codeInput);
    if (!cleaned) return;
    setLookingUp(true);
    setResult(null);
    setNotFound(false);
    setError(null);
    setSuccessMessage(null);

    try {
      const booking = await lookupBookingForCheckIn({
        rawCode: cleaned,
        role: user.role,
      });
      if (!booking) {
        setNotFound(true);
      } else {
        setResult(booking);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to look up reference code.');
    } finally {
      setLookingUp(false);
    }
  };

  const handleCheckIn = async () => {
    if (!result) return;
    setCheckingIn(true);
    setError(null);
    setSuccessMessage(null);

    try {
      await performCheckIn({
        bookingId: result.id,
        checkedInBy: user.uid,
        role: user.role,
      });
      setResult({
        ...result,
        status: 'CHECKED_IN',
        checkedInBy: user.uid,
      });
      setSuccessMessage(`Booking ${result.referenceCode} has been checked in.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setCheckingIn(false);
    }
  };

  const allowedLabel =
    user.role === 'STAFF'
      ? 'AUD-XXXX, SPT-XXXX, and LIB-XXXX'
      : 'CNS-XXXX counseling codes only';

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0B1329] sm:text-[1.75rem]">
          Reference Code Check-In
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          {user.role === 'STAFF' ? 'Facility Staff Desk' : 'Counselor Desk'} · Authorized scope:{' '}
          <span className="font-mono font-medium text-[#1E293B]">{allowedLabel}</span>
        </p>
      </div>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
      {successMessage && (
        <NoticeBanner
          tone="success"
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      <section className="max-w-2xl rounded-2xl border border-slate-200/60 bg-white/95 p-6 shadow-sm ring-1 ring-inset ring-slate-900/[0.03] transition-shadow duration-300 hover:shadow-md sm:p-8">
        <form onSubmit={handleLookup} className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label
              htmlFor="checkin-code"
              className="mb-1.5 block text-xs font-medium tracking-tight text-[#1E293B]"
            >
              Booking reference code
            </label>
            <input
              id="checkin-code"
              type="text"
              required
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder={user.role === 'STAFF' ? 'e.g. AUD-2345 or SPT-7K9P' : 'e.g. CNS-4M8Q'}
              className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/60 px-4 font-mono text-sm font-medium tracking-wider text-[#0B1329] uppercase placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 shadow-2xs outline-none transition-all hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>
          <button
            type="submit"
            disabled={lookingUp}
            className="inline-flex h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-all hover:-translate-y-0.5 hover:from-indigo-700 hover:to-violet-700 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Search className="h-4 w-4" aria-hidden="true" />
            {lookingUp ? 'Searching...' : 'Look Up Code'}
          </button>
        </form>

        {notFound && (
          <div
            role="alert"
            className="mt-6 rounded-xl border border-rose-200/80 bg-rose-50/90 px-4 py-4 text-sm text-rose-900"
          >
            <p className="font-semibold">Booking Not Found</p>
            <p className="mt-0.5 text-xs leading-relaxed text-rose-800">
              No accessible confirmed booking matches{' '}
              <span className="font-mono font-semibold">{normalizeReferenceCode(codeInput)}</span>.
            </p>
          </div>
        )}

        {result && (
          <div className="mt-6 rounded-xl border border-slate-200/80 bg-slate-50/60 p-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <p className="font-mono text-xs font-semibold text-indigo-700">
                  {result.referenceCode}
                </p>
                <h2 className="mt-1 text-lg font-semibold text-[#0B1329]">{result.facilityName}</h2>
                <p className="mt-0.5 font-mono text-xs text-slate-500 tabular-nums">
                  {formatModuleLabel(result.moduleType)} · {result.date} · {result.slotId} (
                  {getDurationHoursFromSlotId(result.slotId)} hr
                  {getDurationHoursFromSlotId(result.slotId) > 1 ? 's' : ''})
                </p>
              </div>
              <span
                className={`rounded-full px-3 py-1 text-xs font-semibold ${
                  result.status === 'CHECKED_IN'
                    ? 'border border-emerald-200/80 bg-emerald-50 text-emerald-700'
                    : result.status === 'CONFIRMED'
                      ? 'border border-slate-800 bg-[#0B1329] text-white'
                      : 'border border-rose-200/80 bg-rose-50 text-rose-700'
                }`}
              >
                {formatStatusLabel(result.status)}
              </span>
            </div>

            {result.participantIds.length > 0 && (
              <div className="mt-4 rounded-xl border border-slate-200/80 bg-white px-4 py-3">
                <p className="text-xs font-medium text-slate-500">
                  Verified Student IDs ({result.participantIds.length})
                </p>
                <p className="mt-1 font-mono text-xs font-medium text-[#0B1329]">
                  {result.participantIds.join(', ')}
                </p>
              </div>
            )}

            <div className="mt-5 flex justify-end">
              {result.status === 'CONFIRMED' ? (
                <button
                  type="button"
                  disabled={checkingIn}
                  onClick={handleCheckIn}
                  className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-all hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  {checkingIn ? 'Checking in...' : 'Confirm Check-In'}
                </button>
              ) : result.status === 'CHECKED_IN' ? (
                <p className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                  <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                  Checked in successfully
                </p>
              ) : (
                <p className="text-xs text-slate-500">
                  Only confirmed bookings can be checked in.
                </p>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
