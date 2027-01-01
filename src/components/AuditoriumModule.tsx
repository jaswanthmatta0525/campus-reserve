import { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, Check, ChevronDown, Clock, Lock } from 'lucide-react';
import { AUDITORIUM_TIME_SLOTS } from '../constants/campus';
import {
  confirmAuditoriumPayment,
  createAuditoriumHold,
  expireAuditoriumHold,
  subscribeSlotLocksForDate,
} from '../firebase/bookingService';
import type { BookingRecord, FacilityRecord, SlotLockRecord, UserProfile } from '../types';
import {
  buildSlotRangeId,
  calculateAuditoriumTotalFee,
  checkAuditoriumRangeOverlap,
  expandSlotRangeToHourlyIds,
  formatCountdown,
  formatCurrencyINR,
  getEffectiveSlotStatus,
  getMaxContiguousAvailableHours,
  getRemainingSeconds,
  getTodayDateString,
  isDateInPast,
  makeSlotLockId,
} from '../utils/bookingLogic';
import { NoticeBanner } from './NoticeBanner';
import { PaymentModal, type PaymentMethod } from './PaymentModal';

interface AuditoriumModuleProps {
  user: UserProfile;
  facilities: FacilityRecord[];
  activeHoldFromParent: BookingRecord | null;
  onClearParentHold: () => void;
  onSeedPrompt: () => void;
}

const ALL_AUDITORIUM_SLOT_IDS = AUDITORIUM_TIME_SLOTS.map((slot) => slot.id);

export function AuditoriumModule({
  user,
  facilities,
  activeHoldFromParent,
  onClearParentHold,
  onSeedPrompt,
}: AuditoriumModuleProps) {
  const auditoriumFacilities = useMemo(
    () => facilities.filter((f) => f.moduleType === 'AUDITORIUM'),
    [facilities]
  );

  const [selectedFacilityId, setSelectedFacilityId] = useState<string>('');
  const [date, setDate] = useState<string>(() => getTodayDateString());
  const [selectedStartSlotId, setSelectedStartSlotId] = useState<string>('');
  const [durationHours, setDurationHours] = useState<number>(1);
  const [locksById, setLocksById] = useState<Record<string, SlotLockRecord>>({});
  const [loadingLocks, setLoadingLocks] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [holding, setHolding] = useState(false);
  const [modalBusy, setModalBusy] = useState(false);
  const [activeHold, setActiveHold] = useState<BookingRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const selectedFacility =
    auditoriumFacilities.find((f) => f.id === selectedFacilityId) ?? auditoriumFacilities[0] ?? null;

  useEffect(() => {
    if (activeHoldFromParent) {
      setActiveHold(activeHoldFromParent);
      setModalError(null);
      onClearParentHold();
    }
  }, [activeHoldFromParent, onClearParentHold]);

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!selectedFacility) {
      setLocksById({});
      return;
    }
    setLoadingLocks(true);
    setSelectedStartSlotId('');
    setDurationHours(1);
    setError(null);
    const unsubscribe = subscribeSlotLocksForDate(
      selectedFacility.id,
      date,
      (nextLocks) => {
        setLocksById(nextLocks);
        setLoadingLocks(false);
      },
      (err) => {
        setError(err.message);
        setLoadingLocks(false);
      }
    );
    return unsubscribe;
  }, [selectedFacility, date]);

  const maxAvailableDuration = useMemo(() => {
    if (!selectedFacility || !selectedStartSlotId) return 8;
    return getMaxContiguousAvailableHours({
      startSlotId: selectedStartSlotId,
      allSlotIds: ALL_AUDITORIUM_SLOT_IDS,
      facilityId: selectedFacility.id,
      date,
      locksById,
      nowMs,
    });
  }, [selectedFacility, selectedStartSlotId, date, locksById, nowMs]);

  useEffect(() => {
    if (selectedStartSlotId && maxAvailableDuration > 0 && durationHours > maxAvailableDuration) {
      setDurationHours(maxAvailableDuration);
    }
  }, [selectedStartSlotId, maxAvailableDuration, durationHours]);

  // Count how many confirmed hours share the same bookingId so we can show "Confirmed · N hours"
  const confirmedSpanByBookingId = useMemo(() => {
    const counts: Record<string, number> = {};
    if (!selectedFacility) return counts;
    for (const slot of AUDITORIUM_TIME_SLOTS) {
      const lock = locksById[makeSlotLockId(selectedFacility.id, date, slot.id)];
      if (lock && lock.status === 'CONFIRMED' && lock.bookingId) {
        counts[lock.bookingId] = (counts[lock.bookingId] ?? 0) + 1;
      }
    }
    return counts;
  }, [selectedFacility, date, locksById]);

  const effectiveDuration =
    selectedStartSlotId && maxAvailableDuration > 0
      ? Math.min(durationHours, maxAvailableDuration)
      : durationHours;

  const selectedRangeId = selectedStartSlotId
    ? buildSlotRangeId(selectedStartSlotId, effectiveDuration)
    : '';
  const selectedRangeHourIds = useMemo(
    () => (selectedRangeId ? expandSlotRangeToHourlyIds(selectedRangeId) : []),
    [selectedRangeId]
  );

  const requestedOverlap = useMemo(() => {
    if (!selectedFacility || !selectedStartSlotId) return null;
    return checkAuditoriumRangeOverlap({
      startSlotId: selectedStartSlotId,
      durationHours: effectiveDuration,
      allSlotIds: ALL_AUDITORIUM_SLOT_IDS,
      facilityId: selectedFacility.id,
      date,
      locksById,
      nowMs,
    });
  }, [selectedFacility, selectedStartSlotId, effectiveDuration, date, locksById, nowMs]);

  const handleHoldReservation = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDateInPast(date)) {
      setError('Past dates cannot be booked. Select today or a future date.');
      return;
    }
    if (!selectedFacility || !selectedStartSlotId) {
      setError('Select an available start time slot first.');
      return;
    }
    if (maxAvailableDuration < 1 || requestedOverlap?.hasConflict) {
      const conflicts = requestedOverlap?.conflictingHourIds ?? [];
      setError(
        conflicts.length > 0
          ? `Selected window overlaps an unavailable hour (${conflicts.join(', ')}). Choose a shorter duration or another start time.`
          : `Only ${maxAvailableDuration} contiguous hour${maxAvailableDuration === 1 ? '' : 's'} available from ${selectedStartSlotId}.`
      );
      return;
    }

    setError(null);
    setSuccessMessage(null);
    setModalError(null);
    setHolding(true);
    try {
      const result = await createAuditoriumHold({
        facility: selectedFacility,
        date,
        startSlotId: selectedStartSlotId,
        durationHours: effectiveDuration,
        requesterUid: user.uid,
      });
      setActiveHold(result.booking);
      setSelectedStartSlotId('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to lock selected hours.');
    } finally {
      setHolding(false);
    }
  };

  const handleConfirmPayment = async (_method: PaymentMethod): Promise<string> => {
    if (!activeHold) {
      throw new Error('No active auditorium hold found.');
    }
    setModalBusy(true);
    setModalError(null);
    try {
      const referenceCode = await confirmAuditoriumPayment({
        bookingId: activeHold.id,
        facilityId: activeHold.facilityId,
        date: activeHold.date,
        slotId: activeHold.slotId,
      });
      setSuccessMessage(
        `Payment confirmed for ${activeHold.facilityName} on ${activeHold.date} (${activeHold.slotId}). Reference code: ${referenceCode}`
      );
      return referenceCode;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Payment confirmation failed.';
      setModalError(message);
      throw err;
    } finally {
      setModalBusy(false);
    }
  };

  const handleExpire = useCallback(
    async (reasonMessage: string) => {
      if (!activeHold) return;
      setModalBusy(true);
      setModalError(null);
      try {
        await expireAuditoriumHold({
          bookingId: activeHold.id,
          facilityId: activeHold.facilityId,
          date: activeHold.date,
          slotId: activeHold.slotId,
        });
        setActiveHold(null);
        setError(reasonMessage);
      } catch (err) {
        setModalError(err instanceof Error ? err.message : 'Could not release hold.');
      } finally {
        setModalBusy(false);
      }
    },
    [activeHold]
  );

  if (!selectedFacility) {
    return (
      <div className="rounded-2xl border border-slate-200/60 bg-white p-10 text-center shadow-sm">
        <h2 className="text-base font-semibold text-[#0B1329]">No auditorium facilities found</h2>
        <p className="mt-2 text-sm text-slate-500">
          {user.role === 'STAFF'
            ? 'Seed the demo database to add Main Auditorium and campus facilities into Firestore.'
            : 'Ask campus staff to seed the facility directory before reserving the auditorium.'}
        </p>
        {user.role === 'STAFF' && (
          <button
            type="button"
            onClick={onSeedPrompt}
            className="mt-5 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-medium text-white shadow-md shadow-indigo-600/20 transition-all hover:from-indigo-700 hover:to-violet-700"
          >
            Seed Demo Data
          </button>
        )}
      </div>
    );
  }

  const todayStr = getTodayDateString();
  const totalFee = calculateAuditoriumTotalFee(selectedFacility.feeAmount, effectiveDuration);
  const displayWindow = selectedRangeId.replace('-', ' – ');
  const holdMinutes = selectedFacility.holdMinutes || 5;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-[#0B1329] sm:text-[1.75rem]">
              {selectedFacility.name} Reservation
            </h1>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50/90 px-3 py-1 text-xs font-medium text-emerald-800 shadow-2xs">
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              <span className="tabular-nums">
                Live availability · {formatCurrencyINR(selectedFacility.feeAmount)} / hr
              </span>
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-500">
            Adjustable 1–8 hour bookings protected by a{' '}
            <span className="font-mono font-medium text-[#1E293B] tabular-nums">
              {holdMinutes}-minute
            </span>{' '}
            transactional hold. Expired holds release automatically.
          </p>
        </div>
      </div>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
      {successMessage && (
        <NoticeBanner
          tone="success"
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      <section className="rounded-2xl border border-slate-200/60 bg-white/95 p-6 shadow-sm ring-1 ring-inset ring-slate-900/[0.03] backdrop-blur-sm transition-shadow duration-300 hover:shadow-md sm:p-7">
        <form onSubmit={handleHoldReservation} className="space-y-6">
          <div className="grid gap-5 md:grid-cols-12">
            {auditoriumFacilities.length > 1 && (
              <div className="md:col-span-3">
                <label
                  htmlFor="auditorium-facility"
                  className="mb-1.5 block text-xs font-medium tracking-tight text-[#1E293B]"
                >
                  Facility
                </label>
                <div className="relative">
                  <select
                    id="auditorium-facility"
                    value={selectedFacility.id}
                    onChange={(e) => setSelectedFacilityId(e.target.value)}
                    className="h-11 w-full appearance-none rounded-xl border border-slate-200/90 bg-slate-50/60 py-2 pr-9 pl-3.5 text-sm font-medium text-[#0B1329] shadow-2xs outline-none transition-all duration-200 hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
                  >
                    {auditoriumFacilities.map((facility) => (
                      <option key={facility.id} value={facility.id}>
                        {facility.name}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  />
                </div>
              </div>
            )}

            <div className={auditoriumFacilities.length > 1 ? 'md:col-span-3' : 'md:col-span-4'}>
              <label
                htmlFor="auditorium-date"
                className="mb-1.5 block text-xs font-medium tracking-tight text-[#1E293B]"
              >
                Event date
              </label>
              <div className="relative">
                <Calendar
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
                <input
                  id="auditorium-date"
                  type="date"
                  min={todayStr}
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setError(null);
                  }}
                  className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/60 py-2 pr-3.5 pl-10 font-mono text-sm font-medium text-[#0B1329] tabular-nums shadow-2xs outline-none transition-all duration-200 hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
                />
              </div>
            </div>

            <div className={auditoriumFacilities.length > 1 ? 'md:col-span-3' : 'md:col-span-4'}>
              <label
                htmlFor="auditorium-start-slot"
                className="mb-1.5 block text-xs font-medium tracking-tight text-[#1E293B]"
              >
                Start time
              </label>
              <div className="relative">
                <select
                  id="auditorium-start-slot"
                  value={selectedStartSlotId}
                  onChange={(e) => {
                    setSelectedStartSlotId(e.target.value);
                    setError(null);
                  }}
                  className="h-11 w-full appearance-none rounded-xl border border-slate-200/90 bg-slate-50/60 py-2 pr-9 pl-3.5 font-mono text-sm font-medium text-[#0B1329] tabular-nums shadow-2xs outline-none transition-all duration-200 hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
                >
                  <option value="">Choose a start time</option>
                  {AUDITORIUM_TIME_SLOTS.map((slot) => {
                    const lockId = makeSlotLockId(selectedFacility.id, date, slot.id);
                    const status = getEffectiveSlotStatus(locksById[lockId], nowMs);
                    const startTime = slot.id.split('-')[0];
                    return (
                      <option key={slot.id} value={slot.id} disabled={status !== 'FREE'}>
                        {startTime}
                        {status === 'FREE' ? '' : ` (${status})`}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
              </div>
            </div>

            <div className={auditoriumFacilities.length > 1 ? 'md:col-span-3' : 'md:col-span-4'}>
              <label
                htmlFor="auditorium-duration"
                className="mb-1.5 block text-xs font-medium tracking-tight text-[#1E293B]"
              >
                Duration (1 to 8 hours)
              </label>
              <div className="relative">
                <select
                  id="auditorium-duration"
                  value={effectiveDuration}
                  onChange={(e) => setDurationHours(Number(e.target.value))}
                  className="h-11 w-full appearance-none rounded-xl border border-slate-200/90 bg-slate-50/60 py-2 pr-9 pl-3.5 font-mono text-sm font-medium text-[#0B1329] tabular-nums shadow-2xs outline-none transition-all duration-200 hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
                >
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((hrs) => {
                    const unavailable = selectedStartSlotId !== '' && hrs > maxAvailableDuration;
                    return (
                      <option key={hrs} value={hrs} disabled={unavailable}>
                        {hrs} {hrs === 1 ? 'hour' : 'hours'} —{' '}
                        {formatCurrencyINR(
                          calculateAuditoriumTotalFee(selectedFacility.feeAmount, hrs)
                        )}
                        {unavailable ? ' (unavailable)' : ''}
                      </option>
                    );
                  })}
                </select>
                <ChevronDown
                  aria-hidden="true"
                  className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                />
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500">
                {selectedStartSlotId
                  ? `Up to ${maxAvailableDuration} contiguous hour${maxAvailableDuration === 1 ? '' : 's'} free from ${selectedStartSlotId.split('-')[0]}.`
                  : 'Total fee updates automatically with selected duration.'}
              </p>
            </div>
          </div>

          <div className="flex flex-col justify-between gap-4 border-t border-slate-100 pt-5 sm:flex-row sm:items-center">
            {selectedStartSlotId ? (
              <div className="inline-flex flex-wrap items-center gap-2 rounded-full border border-indigo-100 bg-indigo-50/75 px-4 py-2 text-sm text-indigo-950">
                <span className="text-indigo-700/90">Window:</span>
                <span className="font-mono font-semibold text-indigo-950 tabular-nums">
                  {displayWindow}
                </span>
                <span className="text-indigo-300" aria-hidden="true">
                  •
                </span>
                <span className="text-indigo-700/90">Total fee:</span>
                <span className="font-mono text-[15px] font-semibold text-indigo-950 tabular-nums">
                  {formatCurrencyINR(totalFee)}
                </span>
              </div>
            ) : (
              <p className="text-sm text-slate-500">
                Select an available start hour below or from the menu above to preview your window
                and fee.
              </p>
            )}

            <button
              type="submit"
              disabled={
                !selectedStartSlotId ||
                holding ||
                loadingLocks ||
                maxAvailableDuration < 1 ||
                Boolean(requestedOverlap?.hasConflict)
              }
              className="inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-6 py-3 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-all duration-200 ease-out hover:-translate-y-0.5 hover:from-indigo-700 hover:to-violet-700 hover:shadow-lg hover:shadow-indigo-600/30 disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
            >
              <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
              {holding
                ? 'Locking hours...'
                : loadingLocks
                  ? 'Loading availability...'
                  : selectedStartSlotId
                    ? `Hold & Pay ${formatCurrencyINR(totalFee)}`
                    : 'Select start slot'}
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-slate-200/60 bg-white shadow-sm transition-shadow duration-300 hover:shadow-md">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-6 py-4 text-xs">
          <span className="inline-flex items-center gap-2.5 text-slate-600">
            <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            <span>
              Live availability for{' '}
              <span className="font-mono font-semibold text-[#0B1329] tabular-nums">{date}</span>{' '}
              <span className="font-mono text-slate-500 tabular-nums">(09:00 – 17:00)</span>
            </span>
          </span>

          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-emerald-200/70 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
              Available
            </span>
            <span className="rounded-full border border-amber-200/70 bg-amber-50 px-2.5 py-0.5 text-[11px] font-medium text-amber-800">
              Hold
            </span>
            <span className="rounded-full border border-slate-800 bg-[#0B1329] px-2.5 py-0.5 text-[11px] font-medium text-slate-100">
              Confirmed
            </span>
          </div>
        </div>

        {loadingLocks ? (
          <div
            aria-label="Loading auditorium availability"
            className="grid gap-3.5 p-6 sm:grid-cols-2 lg:grid-cols-4"
          >
            {AUDITORIUM_TIME_SLOTS.map((slot) => (
              <div
                key={`skel-${slot.id}`}
                className="flex min-h-[108px] flex-col justify-between rounded-xl border border-slate-200/60 bg-slate-50/70 p-4"
              >
                <div className="skeleton-shimmer h-4 w-24 rounded-md" />
                <div className="mt-4 flex items-center justify-between gap-2">
                  <div className="skeleton-shimmer h-5 w-16 rounded-full" />
                  <div className="skeleton-shimmer h-3.5 w-12 rounded-md" />
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div
            key={`${selectedFacility.id}-${date}`}
            className="anim-fade-in grid gap-3.5 p-6 sm:grid-cols-2 lg:grid-cols-4"
          >
            {AUDITORIUM_TIME_SLOTS.map((slot, index) => {
              const lockId = makeSlotLockId(selectedFacility.id, date, slot.id);
              const lock = locksById[lockId];
              const status = getEffectiveSlotStatus(lock, nowMs);
              const isFree = status === 'FREE';
              const isHeld = status === 'HELD';
              const remaining = isHeld ? getRemainingSeconds(lock?.holdExpiresAt ?? null, nowMs) : 0;
              const isInSelectedRange = selectedRangeHourIds.includes(slot.id);
              const spanHours = lock?.bookingId ? confirmedSpanByBookingId[lock.bookingId] ?? 1 : 1;
              const staggerClass = `stagger-${Math.min(index, 8)}`;

              return (
                <button
                  key={slot.id}
                  type="button"
                  disabled={!isFree || holding || loadingLocks}
                  onClick={() => {
                    setSelectedStartSlotId(slot.id);
                    setError(null);
                  }}
                  className={`anim-stagger-rise ${staggerClass} group flex min-h-[108px] flex-col justify-between rounded-xl border p-4 text-left transition-all duration-200 ${
                    isInSelectedRange
                      ? 'border-indigo-600 bg-gradient-to-br from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/20'
                      : isFree
                        ? 'border-slate-200/80 bg-white text-[#0B1329] shadow-2xs hover:-translate-y-0.5 hover:border-indigo-300 hover:bg-indigo-50/30 hover:shadow-md'
                        : isHeld
                          ? 'border-amber-200/90 bg-amber-50/75 text-amber-950'
                          : 'border-[#0B1329] bg-[#0B1329] text-white shadow-sm'
                  } disabled:cursor-not-allowed`}
                >
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {slot.label}
                    </span>
                    {isHeld && (
                      <Clock className="h-3.5 w-3.5 shrink-0 text-amber-700" aria-hidden="true" />
                    )}
                    {!isFree && !isHeld && (
                      <span
                        aria-hidden="true"
                        className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-white/10 text-slate-300"
                      >
                        <Lock className="h-3 w-3" />
                      </span>
                    )}
                  </div>

                  <div className="mt-5 flex w-full items-center justify-between gap-2 text-xs">
                    {isInSelectedRange ? (
                      <>
                        <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                          {slot.id === selectedStartSlotId ? 'Start hour' : 'Selected'}
                        </span>
                        <span className="font-mono font-medium text-indigo-100 tabular-nums">
                          {formatCurrencyINR(selectedFacility.feeAmount)}
                        </span>
                      </>
                    ) : isFree ? (
                      <>
                        <span className="rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                          Available
                        </span>
                        <span className="font-mono font-semibold text-[#1E293B] tabular-nums">
                          {formatCurrencyINR(selectedFacility.feeAmount)}
                        </span>
                      </>
                    ) : isHeld ? (
                      <>
                        <span className="rounded-full border border-amber-200 bg-amber-100/90 px-2.5 py-0.5 text-[11px] font-medium text-amber-900">
                          Hold
                        </span>
                        <span className="font-mono font-semibold text-amber-900 tabular-nums">
                          {formatCountdown(remaining)}
                        </span>
                      </>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-200">
                        <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                        Confirmed · {spanHours} {spanHours === 1 ? 'hour' : 'hours'}
                      </span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {activeHold && (
        <PaymentModal
          booking={activeHold}
          facility={
            facilities.find((f) => f.id === activeHold.facilityId) ?? selectedFacility
          }
          busy={modalBusy}
          error={modalError}
          onConfirmPayment={handleConfirmPayment}
          onSimulateFail={() =>
            handleExpire(
              'Payment simulated as failed. The booking was marked EXPIRED and all held hours were freed.'
            )
          }
          onAutoExpire={() =>
            handleExpire(
              'Payment hold expired after 5 minutes. All held hours are now free.'
            )
          }
          onClose={() => setActiveHold(null)}
        />
      )}
    </div>
  );
}
