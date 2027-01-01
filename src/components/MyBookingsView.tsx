import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { cancelBooking, subscribeMyBookings } from '../firebase/bookingService';
import type { BookingRecord, UserProfile } from '../types';
import {
  canUserCancelBooking,
  formatCountdown,
  formatModuleLabel,
  formatStatusLabel,
  getDurationHoursFromSlotId,
  getRemainingSeconds,
} from '../utils/bookingLogic';
import { CopyCodeButton } from './CopyCodeButton';
import { NoticeBanner } from './NoticeBanner';
import { UndoToast } from './UndoToast';

interface MyBookingsViewProps {
  user: UserProfile;
  onResumeAuditoriumHold: (hold: BookingRecord) => void;
}

export function MyBookingsView({ user, onResumeAuditoriumHold }: MyBookingsViewProps) {
  const [bookings, setBookings] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [pendingCancel, setPendingCancel] = useState<BookingRecord | null>(null);
  const pendingCancelRef = useRef<BookingRecord | null>(null);

  useEffect(() => {
    pendingCancelRef.current = pendingCancel;
  }, [pendingCancel]);

  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    setLoading(true);
    setError(null);
    const unsubscribe = subscribeMyBookings(
      user.uid,
      (items) => {
        setBookings(items);
        setLoading(false);
      },
      (err) => {
        setError(err.message);
        setLoading(false);
      }
    );
    return unsubscribe;
  }, [user.uid]);

  const commitCancel = useCallback(
    async (target: BookingRecord) => {
      setError(null);
      try {
        const result = await cancelBooking({
          bookingId: target.id,
          requesterUid: user.uid,
        });
        setNotice(
          `Canceled ${result.facilityName} on ${result.date} (${result.slotId}).${
            result.releasedLocks > 0 ? ' The slot is now available again.' : ''
          }`
        );
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to cancel booking.');
      }
    },
    [user.uid]
  );

  // If the user leaves My Bookings during the 5-second undo window, commit the pending cancel
  useEffect(() => {
    return () => {
      if (pendingCancelRef.current) {
        void commitCancel(pendingCancelRef.current);
      }
    };
  }, [commitCancel]);

  const handleRequestCancel = (booking: BookingRecord) => {
    if (pendingCancel && pendingCancel.id !== booking.id) {
      void commitCancel(pendingCancel);
    }
    setNotice(null);
    setError(null);
    if (expandedId === booking.id) {
      setExpandedId(null);
    }
    setPendingCancel(booking);
  };

  const handleUndoCancel = () => {
    setPendingCancel(null);
    setNotice('Cancellation undone. Your booking remains active.');
  };

  const handleExpireCancel = useCallback(() => {
    const target = pendingCancelRef.current;
    setPendingCancel(null);
    if (target) {
      void commitCancel(target);
    }
  }, [commitCancel]);

  const visibleBookings = pendingCancel
    ? bookings.filter((item) => item.id !== pendingCancel.id)
    : bookings;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[#0B1329] sm:text-[1.75rem]">
          My Bookings
        </h1>
        <p className="mt-1.5 text-sm text-slate-500">
          Expand any reservation to inspect pass details, copy reference codes, or cancel active
          slots.
        </p>
      </div>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <NoticeBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />}

      <section className="overflow-hidden rounded-2xl border border-slate-200/60 bg-white shadow-sm transition-shadow duration-300 hover:shadow-md">
        {loading ? (
          <div aria-label="Loading your bookings" className="divide-y divide-slate-100">
            {[0, 1, 2, 3].map((row) => (
              <div
                key={row}
                className="flex flex-wrap items-center justify-between gap-4 px-6 py-4"
              >
                <div className="space-y-2">
                  <div className="skeleton-shimmer h-4 w-40 rounded-md" />
                  <div className="skeleton-shimmer h-3 w-28 rounded-md" />
                </div>
                <div className="skeleton-shimmer h-3.5 w-32 rounded-md" />
                <div className="skeleton-shimmer h-6 w-24 rounded-full" />
                <div className="skeleton-shimmer h-3.5 w-20 rounded-md" />
              </div>
            ))}
          </div>
        ) : visibleBookings.length === 0 ? (
          <div className="anim-fade-in p-12 text-center">
            <p className="text-sm font-medium text-[#1E293B]">No bookings recorded yet</p>
            <p className="mt-1 text-xs text-slate-500">
              Reserve an auditorium slot, court, study room, or counseling request to see it here.
            </p>
          </div>
        ) : (
          <div className="anim-fade-in divide-y divide-slate-100">
            <div className="hidden grid-cols-12 gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-3 text-xs font-medium text-slate-500 md:grid">
              <div className="col-span-3">Facility</div>
              <div className="col-span-3">Date &amp; Slot</div>
              <div className="col-span-2">Reference</div>
              <div className="col-span-2">Status</div>
              <div className="col-span-2 text-right">Action</div>
            </div>

            {visibleBookings.map((booking, index) => {
              const isActiveHold =
                booking.moduleType === 'AUDITORIUM' &&
                booking.status === 'HELD' &&
                getRemainingSeconds(booking.holdExpiresAt, nowMs) > 0;
              const effectiveStatus =
                booking.status === 'HELD' && !isActiveHold ? 'EXPIRED' : booking.status;
              const hrs = getDurationHoursFromSlotId(booking.slotId);
              const canCancel =
                canUserCancelBooking(user.role, booking, user.uid) &&
                effectiveStatus !== 'EXPIRED';
              const isExpanded = expandedId === booking.id;
              const staggerClass = `stagger-${Math.min(index, 8)}`;

              return (
                <div key={booking.id} className={`anim-stagger-rise ${staggerClass}`}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : booking.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setExpandedId(isExpanded ? null : booking.id);
                      }
                    }}
                    className="grid cursor-pointer grid-cols-1 items-center gap-3 px-6 py-4 transition-colors hover:bg-slate-50/80 md:grid-cols-12 md:gap-4"
                  >
                    <div className="flex items-center gap-2.5 md:col-span-3">
                      <ChevronDown
                        aria-hidden="true"
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180 text-[#0B1329]' : 'rotate-0'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-[#0B1329]">
                          {booking.facilityName}
                        </p>
                        <p className="text-xs text-slate-500">
                          {formatModuleLabel(booking.moduleType)} · {hrs} hr{hrs > 1 ? 's' : ''}
                        </p>
                      </div>
                    </div>

                    <div className="pl-6 font-mono text-xs font-medium text-[#1E293B] tabular-nums md:col-span-3 md:pl-0">
                      {booking.date} · {booking.slotId}
                    </div>

                    <div
                      className="flex items-center gap-2 pl-6 md:col-span-2 md:pl-0"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <span className="font-mono text-xs font-semibold text-[#0B1329]">
                        {booking.referenceCode ?? '—'}
                      </span>
                      {booking.referenceCode && (
                        <CopyCodeButton value={booking.referenceCode} size="sm" />
                      )}
                    </div>

                    <div className="pl-6 md:col-span-2 md:pl-0">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          effectiveStatus === 'CONFIRMED' || effectiveStatus === 'CHECKED_IN'
                            ? 'border border-emerald-200/80 bg-emerald-50 text-emerald-700'
                            : effectiveStatus === 'HELD' || effectiveStatus === 'PENDING_APPROVAL'
                              ? 'border border-amber-200/80 bg-amber-50 text-amber-800'
                              : 'border border-rose-200/80 bg-rose-50 text-rose-700'
                        }`}
                      >
                        {formatStatusLabel(effectiveStatus)}
                        {isActiveHold
                          ? ` (${formatCountdown(getRemainingSeconds(booking.holdExpiresAt, nowMs))})`
                          : ''}
                      </span>
                    </div>

                    <div
                      className="flex flex-wrap items-center gap-2 pl-6 md:col-span-2 md:justify-end md:pl-0"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {isActiveHold && (
                        <button
                          type="button"
                          onClick={() => onResumeAuditoriumHold(booking)}
                          className="whitespace-nowrap rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-all hover:from-indigo-700 hover:to-violet-700"
                        >
                          Pay now
                        </button>
                      )}
                      {canCancel ? (
                        <button
                          type="button"
                          onClick={() => handleRequestCancel(booking)}
                          className="whitespace-nowrap rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-medium text-[#1E293B] shadow-2xs transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800"
                        >
                          Cancel
                        </button>
                      ) : !isActiveHold ? (
                        <span className="text-xs text-slate-400">Details</span>
                      ) : null}
                    </div>
                  </div>

                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                      isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-4 text-xs md:pl-12">
                        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                          <div>
                            <dt className="font-medium text-slate-500">Booking ID</dt>
                            <dd className="mt-1 break-all font-mono text-[#1E293B]">
                              {booking.id}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-medium text-slate-500">Module &amp; Duration</dt>
                            <dd className="mt-1 text-[#1E293B]">
                              {formatModuleLabel(booking.moduleType)} · {hrs} hour
                              {hrs > 1 ? 's' : ''}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-medium text-slate-500">Verified Student IDs</dt>
                            <dd className="mt-1 font-mono text-[#1E293B]">
                              {booking.participantIds.length > 0
                                ? booking.participantIds.join(', ')
                                : 'Individual reservation'}
                            </dd>
                          </div>
                          <div>
                            <dt className="font-medium text-slate-500">Reference Pass</dt>
                            <dd className="mt-1 flex items-center gap-2">
                              <span className="font-mono font-semibold text-[#0B1329]">
                                {booking.referenceCode ?? 'Not issued yet'}
                              </span>
                              {booking.referenceCode && (
                                <CopyCodeButton value={booking.referenceCode} showLabel size="sm" />
                              )}
                            </dd>
                          </div>
                        </dl>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {pendingCancel && (
        <UndoToast
          toastKey={pendingCancel.id}
          message={`Canceling ${pendingCancel.facilityName}`}
          subMessage={`${pendingCancel.date} · ${pendingCancel.slotId}`}
          durationSeconds={5}
          onUndo={handleUndoCancel}
          onExpire={handleExpireCancel}
        />
      )}
    </div>
  );
}
