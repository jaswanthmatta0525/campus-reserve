import { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, Check, CheckCircle2, Lock, Plus, Trash2, Users } from 'lucide-react';
import { DAILY_TIME_SLOTS } from '../constants/campus';
import {
  createLibrarySportsBooking,
  fetchStudentsDirectory,
  subscribeSlotLocksForDate,
  verifyStudentIds,
} from '../firebase/bookingService';
import type {
  FacilityRecord,
  SlotLockRecord,
  StudentRecord,
  UserProfile,
} from '../types';
import {
  getEffectiveSlotStatus,
  getTodayDateString,
  isDateInPast,
  makeSlotLockId,
} from '../utils/bookingLogic';
import { getPrefixForFacility } from '../utils/codes';
import {
  normalizeStudentIds,
  resolveMinStudentIds,
  type StudentValidationResult,
} from '../utils/studentIds';
import { NoticeBanner } from './NoticeBanner';
import { UnderlineInput } from './UnderlineField';
import { useElasticPill } from '../hooks/useElasticPill';

interface LibrarySportsModuleProps {
  user: UserProfile;
  facilities: FacilityRecord[];
  onSeedPrompt: () => void;
}

function buildInitialIdFields(count: number, firstStudentId: string | null): string[] {
  const safeCount = Math.max(1, count);
  return Array.from({ length: safeCount }, (_, index) =>
    index === 0 && firstStudentId ? firstStudentId : ''
  );
}

export function LibrarySportsModule({
  user,
  facilities,
  onSeedPrompt,
}: LibrarySportsModuleProps) {
  const moduleFacilities = useMemo(
    () => facilities.filter((f) => f.moduleType === 'LIBRARY_SPORTS'),
    [facilities]
  );

  const [selectedFacilityId, setSelectedFacilityId] = useState<string>('');
  const [date, setDate] = useState<string>(() => getTodayDateString());
  const [selectedSlotId, setSelectedSlotId] = useState<string>('');
  const [locksById, setLocksById] = useState<Record<string, SlotLockRecord>>({});
  const [loadingLocks, setLoadingLocks] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [studentIdFields, setStudentIdFields] = useState<string[]>([]);
  const [validationState, setValidationState] = useState<StudentValidationResult | null>(null);
  const [verifiedStudentsById, setVerifiedStudentsById] = useState<Map<string, StudentRecord>>(
    () => new Map()
  );
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [showDirectory, setShowDirectory] = useState(false);
  const [directory, setDirectory] = useState<StudentRecord[]>([]);
  const [directoryLoaded, setDirectoryLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const selectedFacility =
    moduleFacilities.find((f) => f.id === selectedFacilityId) ?? moduleFacilities[0] ?? null;
  const minRequired = selectedFacility ? resolveMinStudentIds(selectedFacility) : 0;
  const facilityTabContainerRef = useRef<HTMLDivElement | null>(null);
  const facilityTabRefs = useRef<Record<string, HTMLElement | null>>({});
  const facilityTabPillRef = useRef<HTMLSpanElement | null>(null);

  useElasticPill({
    activeKey: selectedFacility?.id ?? '',
    containerRef: facilityTabContainerRef,
    itemRefs: facilityTabRefs,
    pillRef: facilityTabPillRef,
  });

  useEffect(() => {
    const interval = window.setInterval(() => setNowMs(Date.now()), 5000);
    return () => window.clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!selectedFacility) {
      setLocksById({});
      return;
    }
    const minCount = resolveMinStudentIds(selectedFacility);
    setLoadingLocks(true);
    setSelectedSlotId('');
    setStudentIdFields(buildInitialIdFields(minCount, user.studentId));
    setValidationState(null);
    setVerifiedStudentsById(new Map());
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
  }, [selectedFacility, date, user.studentId]);

  const cleanedEntries = useMemo(
    () => studentIdFields.map((val) => val.trim().toUpperCase()),
    [studentIdFields]
  );

  const duplicateCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const id of cleanedEntries) {
      if (!id) continue;
      counts.set(id, (counts.get(id) ?? 0) + 1);
    }
    return counts;
  }, [cleanedEntries]);

  const handleFieldChange = (index: number, value: string) => {
    setStudentIdFields((prev) => {
      const next = [...prev];
      next[index] = value.toUpperCase();
      return next;
    });
    setValidationState(null);
  };

  const handleAddField = () => {
    if (studentIdFields.length >= 12) return;
    setStudentIdFields((prev) => [...prev, '']);
    setValidationState(null);
  };

  const handleRemoveField = (index: number) => {
    if (studentIdFields.length <= minRequired) return;
    setStudentIdFields((prev) => prev.filter((_, idx) => idx !== index));
    setValidationState(null);
  };

  const handleVerify = async () => {
    if (!selectedFacility) return;
    setVerifying(true);
    setError(null);
    setSuccessMessage(null);
    try {
      const result = await verifyStudentIds(selectedFacility, studentIdFields);
      setValidationState(result.validation);
      const nextMap = new Map<string, StudentRecord>();
      for (const student of result.foundStudents) {
        nextMap.set(student.studentId, student);
      }
      setVerifiedStudentsById(nextMap);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to verify Student IDs.');
    } finally {
      setVerifying(false);
    }
  };

  const handleConfirmBooking = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isDateInPast(date)) {
      setError('Past dates cannot be booked. Select today or a future date.');
      return;
    }
    if (!selectedFacility || !selectedSlotId) {
      setError('Select a free time slot before confirming your reservation.');
      return;
    }

    const emptyIndices = cleanedEntries
      .map((val, idx) => (!val ? idx + 1 : null))
      .filter((n): n is number => n !== null);
    if (emptyIndices.length > 0 && cleanedEntries.filter(Boolean).length < minRequired) {
      setError(
        `Complete all ${minRequired} required Student ID fields (missing: ${emptyIndices
          .slice(0, 3)
          .map((n) => `Student ${n} ID`)
          .join(', ')}).`
      );
      return;
    }

    setSubmitting(true);
    setError(null);
    setSuccessMessage(null);

    try {
      const { booking, validation } = await createLibrarySportsBooking({
        facility: selectedFacility,
        date,
        slotId: selectedSlotId,
        requesterUid: user.uid,
        rawStudentIdsInput: studentIdFields,
      });
      setValidationState(validation);
      setSuccessMessage(
        `Confirmed ${booking.facilityName} on ${booking.date} (${booking.slotId}) for ${booking.participantIds.length} verified students. Reference code: ${booking.referenceCode}`
      );
      setSelectedSlotId('');
    } catch (err) {
      try {
        const recheck = await verifyStudentIds(selectedFacility, studentIdFields);
        setValidationState(recheck.validation);
        const nextMap = new Map<string, StudentRecord>();
        for (const student of recheck.foundStudents) {
          nextMap.set(student.studentId, student);
        }
        setVerifiedStudentsById(nextMap);
      } catch {
        // Primary error is displayed below
      }
      setError(err instanceof Error ? err.message : 'Could not complete reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleDirectory = async () => {
    const nextOpen = !showDirectory;
    setShowDirectory(nextOpen);
    if (nextOpen && !directoryLoaded) {
      try {
        const list = await fetchStudentsDirectory();
        setDirectory(list);
        setDirectoryLoaded(true);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load student directory.');
      }
    }
  };

  const fillNextEmptyField = (studentId: string) => {
    const normalized = normalizeStudentIds(studentIdFields).uniqueIds;
    if (normalized.includes(studentId)) return;
    const emptyIdx = studentIdFields.findIndex((entry) => !entry.trim());
    if (emptyIdx >= 0) {
      handleFieldChange(emptyIdx, studentId);
    } else if (studentIdFields.length < 12) {
      setStudentIdFields((prev) => [...prev, studentId]);
      setValidationState(null);
    }
  };

  const getFieldFeedback = (rawId: string): { helper?: string; error?: string } => {
    if (!rawId) return {};
    if ((duplicateCounts.get(rawId) ?? 0) > 1) {
      return { error: 'Duplicate ID — each participant must be unique.' };
    }
    if (!validationState) return {};
    if (validationState.invalidFormatIds.includes(rawId)) {
      return { error: 'Must be exactly 10 alphanumeric characters (e.g. 26CR010101).' };
    }
    if (validationState.missingIds.includes(rawId)) {
      return { error: 'Not found in the authorized campus student roster.' };
    }
    if (validationState.inactiveIds.includes(rawId)) {
      return { error: 'Account is inactive and cannot be booked.' };
    }
    const found = verifiedStudentsById.get(rawId);
    if (found && found.isActive) {
      return { helper: `Verified · ${found.name} (${found.department})` };
    }
    return {};
  };

  if (!selectedFacility) {
    return (
      <div className="rounded-2xl border border-slate-200/60 bg-white p-10 text-center shadow-sm">
        <h2 className="text-base font-semibold text-[#0B1329]">
          No library or sports facilities found
        </h2>
        <p className="mt-2 text-sm text-slate-500">
          {user.role === 'STAFF'
            ? 'Seed the demo database to add Badminton Court 1, Cricket Ground, and Study Room A.'
            : 'Ask campus staff to seed the facility directory before booking.'}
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

  const codePrefix = getPrefixForFacility(selectedFacility);
  const enteredCount = cleanedEntries.filter(Boolean).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-[#0B1329] sm:text-[1.75rem]">
              Library &amp; Sports Courts
            </h1>
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50/90 px-3 py-1 text-xs font-medium text-emerald-800 shadow-2xs">
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              Free · Issues <span className="font-mono">{codePrefix}-XXXX</span>
            </span>
          </div>
          <p className="mt-1.5 text-sm text-slate-500">
            Enter each participant&apos;s Student ID individually below for live Firestore
            verification.
          </p>
        </div>

        <div className="w-full sm:w-56">
          <label
            htmlFor="lib-sports-date"
            className="mb-1.5 block text-xs font-medium tracking-tight text-[#1E293B]"
          >
            Booking date
          </label>
          <div className="relative">
            <Calendar
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
            />
            <input
              id="lib-sports-date"
              type="date"
              min={getTodayDateString()}
              value={date}
              onChange={(e) => {
                setDate(e.target.value);
                setError(null);
              }}
              className="h-11 w-full rounded-xl border border-slate-200/90 bg-white py-2 pr-3.5 pl-10 font-mono text-sm font-medium text-[#0B1329] tabular-nums shadow-2xs outline-none transition-all hover:border-slate-300 focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/15"
            />
          </div>
        </div>
      </div>

      <div
        ref={facilityTabContainerRef}
        className="relative inline-flex flex-wrap items-center gap-1 rounded-full border border-slate-200/60 bg-slate-100/80 p-1"
        role="tablist"
        aria-label="Library and sports facilities"
      >
        <span
          ref={facilityTabPillRef}
          aria-hidden="true"
          className="pointer-events-none absolute z-0 rounded-full bg-indigo-50 opacity-0 ring-1 ring-inset ring-indigo-200/70 will-change-[left,right,transform]"
        />
        {moduleFacilities.map((facility) => {
          const minCount = resolveMinStudentIds(facility);
          const active = facility.id === selectedFacility.id;
          return (
            <button
              key={facility.id}
              ref={(node) => {
                facilityTabRefs.current[facility.id] = node;
              }}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedFacilityId(facility.id)}
              className={`relative z-10 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-medium transition-colors duration-200 ${
                active
                  ? 'text-indigo-700'
                  : 'text-[#1E293B]/75 hover:text-[#0B1329]'
              }`}
            >
              {facility.name}
              <span
                className={`ml-2 font-mono text-xs tabular-nums ${
                  active ? 'text-indigo-500' : 'text-slate-400'
                }`}
              >
                {minCount} min
              </span>
            </button>
          );
        })}
      </div>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
      {successMessage && (
        <NoticeBanner
          tone="success"
          message={successMessage}
          onDismiss={() => setSuccessMessage(null)}
        />
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <section className="rounded-2xl border border-slate-200/60 bg-white shadow-sm transition-shadow duration-300 hover:shadow-md lg:col-span-7">
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-6 py-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0B1329]">
                1. Choose an available time slot
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                {selectedFacility.name} ·{' '}
                <span className="font-mono tabular-nums">{date}</span> · Minimum {minRequired}{' '}
                unique active Student IDs
              </p>
            </div>
            <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
              <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              Live availability
            </span>
          </div>
          {loadingLocks ? (
            <div
              aria-label="Loading court and study room availability"
              className="grid gap-3 p-6 sm:grid-cols-2"
            >
              {DAILY_TIME_SLOTS.map((slot) => (
                <div
                  key={`skel-${slot.id}`}
                  className="flex h-[56px] items-center justify-between rounded-xl border border-slate-200/60 bg-slate-50/70 px-4"
                >
                  <div className="skeleton-shimmer h-4 w-24 rounded-md" />
                  <div className="skeleton-shimmer h-5 w-16 rounded-full" />
                </div>
              ))}
            </div>
          ) : (
            <div
              key={`${selectedFacility.id}-${date}`}
              className="anim-fade-in grid gap-3 p-6 sm:grid-cols-2"
            >
              {DAILY_TIME_SLOTS.map((slot, index) => {
                const lockId = makeSlotLockId(selectedFacility.id, date, slot.id);
                const status = getEffectiveSlotStatus(locksById[lockId], nowMs);
                const isFree = status === 'FREE';
                const isSelected = selectedSlotId === slot.id;
                const staggerClass = `stagger-${Math.min(index, 8)}`;

                return (
                  <button
                    key={slot.id}
                    type="button"
                    disabled={!isFree}
                    onClick={() => {
                      setSelectedSlotId(slot.id);
                      setError(null);
                    }}
                    className={`anim-stagger-rise ${staggerClass} flex items-center justify-between rounded-xl border px-4 py-3.5 text-left transition-all duration-200 ${
                      isSelected
                        ? 'border-indigo-600 bg-gradient-to-r from-indigo-600 to-violet-600 text-white shadow-md shadow-indigo-600/20'
                        : isFree
                          ? 'border-slate-200/80 bg-white text-[#0B1329] shadow-2xs hover:-translate-y-0.5 hover:border-indigo-300 hover:bg-indigo-50/30 hover:shadow-md'
                          : 'border-[#0B1329] bg-[#0B1329] text-slate-200'
                    } disabled:cursor-not-allowed`}
                  >
                    <span className="font-mono text-sm font-semibold tabular-nums">
                      {slot.label}
                    </span>
                    {isSelected ? (
                      <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-[11px] font-medium text-white">
                        Selected
                      </span>
                    ) : isFree ? (
                      <span className="rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                        Available
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-200">
                        <Lock className="h-3 w-3 text-slate-400" aria-hidden="true" />
                        <Check className="h-3 w-3 text-emerald-400" aria-hidden="true" />
                        Confirmed
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-slate-200/60 bg-white shadow-sm transition-shadow duration-300 hover:shadow-md lg:col-span-5">
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-6 py-4">
            <div>
              <h2 className="text-sm font-semibold text-[#0B1329]">2. Participant Student IDs</h2>
              <p className="mt-0.5 text-xs text-slate-500">
                <span className="font-mono tabular-nums">{enteredCount}</span> entered ·{' '}
                <span className="font-mono tabular-nums">{minRequired}</span> required
              </p>
            </div>
            <button
              type="button"
              onClick={handleToggleDirectory}
              className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1 text-xs font-medium text-[#1E293B] transition-colors hover:border-indigo-200 hover:bg-indigo-50/50 hover:text-indigo-700"
            >
              <Users className="h-3.5 w-3.5" aria-hidden="true" />
              {showDirectory ? 'Hide list' : 'Directory'}
            </button>
          </div>

          <form onSubmit={handleConfirmBooking} className="space-y-6 p-6">
            {showDirectory && (
              <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200/80 bg-slate-50/70">
                <div className="divide-y divide-slate-200/70 text-xs">
                  {directory.length === 0 ? (
                    <p className="p-3 text-slate-500">No students found in directory.</p>
                  ) : (
                    directory.map((student) => (
                      <div
                        key={student.studentId}
                        className="flex items-center justify-between gap-2 px-3 py-2"
                      >
                        <div className="min-w-0 truncate">
                          <span className="font-mono font-semibold text-[#0B1329]">
                            {student.studentId}
                          </span>
                          <span className="mx-1.5 text-slate-300">·</span>
                          <span className="text-slate-600">{student.name}</span>
                          {!student.isActive && (
                            <span className="ml-1.5 font-medium text-rose-700">(inactive)</span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => fillNextEmptyField(student.studentId)}
                          className="shrink-0 font-medium text-indigo-600 hover:text-indigo-800"
                        >
                          Fill
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            <div className="space-y-5">
              {studentIdFields.map((value, index) => {
                const cleaned = value.trim().toUpperCase();
                const feedback = getFieldFeedback(cleaned);
                const isOptionalExtra = index >= minRequired;
                return (
                  <div key={index} className="flex items-end gap-3">
                    <div className="flex-1">
                      <UnderlineInput
                        id={`participant-student-id-${index + 1}`}
                        label={`Student ${index + 1} ID${index < minRequired ? ' *' : ''}`}
                        type="text"
                        mono
                        maxLength={10}
                        value={value}
                        onChange={(e) => handleFieldChange(index, e.target.value)}
                        placeholder={`26CR0101${String(Math.min(index + 1, 10)).padStart(2, '0')}`}
                        className="uppercase"
                        helperText={feedback.helper}
                        errorText={feedback.error}
                      />
                    </div>
                    {isOptionalExtra && (
                      <button
                        type="button"
                        onClick={() => handleRemoveField(index)}
                        aria-label={`Remove Student ${index + 1} ID`}
                        className="mb-2 rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-rose-50 hover:text-rose-700"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {studentIdFields.length < 12 && (
              <button
                type="button"
                onClick={handleAddField}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-indigo-600 transition-colors hover:text-indigo-800"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add another student ID
              </button>
            )}

            {validationState && (
              <div
                className={`rounded-xl border p-3.5 text-xs ${
                  validationState.valid
                    ? 'border-emerald-200/80 bg-emerald-50/90 text-emerald-900'
                    : 'border-rose-200/80 bg-rose-50/90 text-rose-900'
                }`}
              >
                {validationState.valid ? (
                  <div className="flex items-center gap-2 font-medium">
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
                    All {validationState.normalizedIds.length} Student IDs verified active in
                    Firestore.
                  </div>
                ) : (
                  <ul className="space-y-1">
                    {validationState.errors.map((err, idx) => (
                      <li key={`${err.code}-${idx}`} className="leading-relaxed">
                        {err.message}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="flex flex-col gap-2.5 border-t border-slate-100 pt-4 sm:flex-row">
              <button
                type="button"
                disabled={verifying || enteredCount === 0}
                onClick={handleVerify}
                className="flex-1 whitespace-nowrap rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-sm font-medium text-[#0B1329] shadow-2xs transition-colors hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {verifying ? 'Checking...' : 'Verify IDs'}
              </button>
              <button
                type="submit"
                disabled={submitting || !selectedSlotId}
                className="flex-1 whitespace-nowrap rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-all hover:from-indigo-700 hover:to-violet-700 disabled:cursor-not-allowed disabled:opacity-50 disabled:shadow-none"
              >
                {submitting ? 'Booking...' : 'Confirm Booking'}
              </button>
            </div>
          </form>
        </section>
      </div>
    </div>
  );
}
