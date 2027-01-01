import { useEffect, useMemo, useState } from 'react';
import { Calendar, ChevronDown, Lock } from 'lucide-react';
import { DAILY_TIME_SLOTS } from '../constants/campus';
import {
  decideCounselingRequest,
  submitCounselingRequest,
  subscribeCounselingQueue,
  subscribeMyCounselingRequests,
} from '../firebase/bookingService';
import type { BookingRecord, FacilityRecord, UserProfile } from '../types';
import { formatStatusLabel, getTodayDateString, isDateInPast } from '../utils/bookingLogic';
import { CopyCodeButton } from './CopyCodeButton';
import { NoticeBanner } from './NoticeBanner';

interface CounselingModuleProps {
  user: UserProfile;
  facilities: FacilityRecord[];
}

export function CounselingModule({ user, facilities }: CounselingModuleProps) {
  const counselingFacility = useMemo(
    () => facilities.find((f) => f.moduleType === 'COUNSELING') ?? null,
    [facilities]
  );

  const [date, setDate] = useState<string>(() => getTodayDateString());
  const [slotId, setSlotId] = useState<string>(DAILY_TIME_SLOTS[0].id);
  const [requests, setRequests] = useState<BookingRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [actingId, setActingId] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isCounselor = user.role === 'COUNSELOR';
  const isStudent = user.role === 'STUDENT';

  useEffect(() => {
    setError(null);
    if (user.role === 'STAFF') {
      setRequests([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    const unsubscribe = isCounselor
      ? subscribeCounselingQueue(
          (items) => {
            setRequests(items);
            setLoading(false);
          },
          (err) => {
            setError(err.message);
            setLoading(false);
          }
        )
      : subscribeMyCounselingRequests(
          user.uid,
          (items) => {
            setRequests(items);
            setLoading(false);
          },
          (err) => {
            setError(err.message);
            setLoading(false);
          }
        );

    return unsubscribe;
  }, [user.uid, user.role, isCounselor]);

  const handleSubmitRequest = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!counselingFacility) return;
    if (isDateInPast(date)) {
      setError('Past dates cannot be requested. Select today or a future date.');
      return;
    }
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await submitCounselingRequest({
        facility: counselingFacility,
        date,
        slotId,
        requesterUid: user.uid,
      });
      setNotice(
        `Private request submitted for ${date} (${slotId}). A counselor will review and issue a CNS reference code upon approval.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit counseling request.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDecision = async (bookingId: string, decision: 'APPROVE' | 'REJECT') => {
    setActingId(bookingId);
    setError(null);
    setNotice(null);
    try {
      const code = await decideCounselingRequest({
        bookingId,
        counselorUid: user.uid,
        decision,
      });
      if (decision === 'APPROVE') {
        setNotice(`Request approved. Issued confidential reference code: ${code}`);
      } else {
        setNotice('Counseling request marked as rejected.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update request.');
    } finally {
      setActingId(null);
    }
  };

  if (user.role === 'STAFF') {
    return (
      <div className="rounded-2xl border border-slate-200/60 bg-white p-10 text-center shadow-sm">
        <span className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
          <Lock className="h-5 w-5" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-lg font-semibold text-[#0B1329]">Restricted counseling module</h1>
        <p className="mx-auto mt-1.5 max-w-md text-sm text-slate-500">
          Private counseling sessions are isolated from general staff accounts and never appear in
          public availability grids or slot locks.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-[#0B1329] sm:text-[1.75rem]">
            {isCounselor ? 'Counseling Approval Queue' : 'Private Counseling Requests'}
          </h1>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200/80 bg-white px-3 py-1 text-xs font-medium text-[#1E293B] shadow-2xs">
            <Lock className="h-3 w-3 text-slate-500" aria-hidden="true" />
            Confidential
          </span>
        </div>
        <p className="mt-1.5 text-sm text-slate-500">
          {isCounselor
            ? 'Review pending requests and issue confidential CNS reference codes. Staff accounts cannot access these records.'
            : 'Submit a private time-slot request. Only you and the assigned counselor can view your requests.'}
        </p>
      </div>

      {error && <NoticeBanner tone="error" message={error} onDismiss={() => setError(null)} />}
      {notice && <NoticeBanner tone="success" message={notice} onDismiss={() => setNotice(null)} />}

      {isStudent && (
        <section className="rounded-2xl border border-slate-200/60 bg-white/95 p-6 shadow-sm ring-1 ring-inset ring-slate-900/[0.03] transition-shadow duration-300 hover:shadow-md sm:p-7">
          {!counselingFacility ? (
            <div className="text-center">
              <p className="text-sm text-slate-600">
                Counseling Room has not been seeded yet. Ask campus staff to initialize the facility
                directory.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmitRequest} className="grid gap-5 md:grid-cols-12 md:items-end">
              <div className="md:col-span-4">
                <label
                  htmlFor="counseling-date"
                  className="mb-1.5 block text-xs font-medium tracking-tight text-[#1E293B]"
                >
                  Preferred date
                </label>
                <div className="relative">
                  <Calendar
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-slate-400"
                  />
                  <input
                    id="counseling-date"
                    type="date"
                    required
                    min={getTodayDateString()}
                    value={date}
                    onChange={(e) => {
                      setDate(e.target.value);
                      setError(null);
                    }}
                    className="h-11 w-full rounded-xl border border-slate-200/90 bg-slate-50/60 py-2 pr-3.5 pl-10 font-mono text-sm font-medium text-[#0B1329] tabular-nums shadow-2xs outline-none transition-all hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
                  />
                </div>
              </div>

              <div className="md:col-span-5">
                <label
                  htmlFor="counseling-slot"
                  className="mb-1.5 block text-xs font-medium tracking-tight text-[#1E293B]"
                >
                  Preferred time window
                </label>
                <div className="relative">
                  <select
                    id="counseling-slot"
                    value={slotId}
                    onChange={(e) => setSlotId(e.target.value)}
                    className="h-11 w-full appearance-none rounded-xl border border-slate-200/90 bg-slate-50/60 py-2 pr-9 pl-3.5 font-mono text-sm font-medium text-[#0B1329] tabular-nums shadow-2xs outline-none transition-all hover:border-slate-300 focus:border-indigo-500 focus:bg-white focus:ring-2 focus:ring-indigo-500/15"
                  >
                    {DAILY_TIME_SLOTS.map((slot) => (
                      <option key={slot.id} value={slot.id}>
                        {slot.label}
                      </option>
                    ))}
                  </select>
                  <ChevronDown
                    aria-hidden="true"
                    className="pointer-events-none absolute top-1/2 right-3 h-4 w-4 -translate-y-1/2 text-slate-400"
                  />
                </div>
              </div>

              <div className="md:col-span-3">
                <button
                  type="submit"
                  disabled={submitting}
                  className="h-11 w-full whitespace-nowrap rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition-all hover:-translate-y-0.5 hover:from-indigo-700 hover:to-violet-700 hover:shadow-lg disabled:translate-y-0 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? 'Submitting...' : 'Request Session'}
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      <section className="overflow-hidden rounded-2xl border border-slate-200/60 bg-white shadow-sm transition-shadow duration-300 hover:shadow-md">
        <div className="border-b border-slate-100 px-6 py-4">
          <h2 className="text-sm font-semibold text-[#0B1329]">
            {isCounselor ? 'Incoming & processed requests' : 'Your counseling requests'}
          </h2>
        </div>

        {loading ? (
          <div aria-label="Loading counseling records" className="divide-y divide-slate-100">
            {[0, 1, 2].map((row) => (
              <div
                key={row}
                className="flex items-center justify-between gap-4 px-6 py-4"
              >
                <div className="skeleton-shimmer h-4 w-36 rounded-md" />
                <div className="skeleton-shimmer h-3.5 w-28 rounded-md" />
                <div className="skeleton-shimmer h-5 w-20 rounded-full" />
              </div>
            ))}
          </div>
        ) : requests.length === 0 ? (
          <div className="anim-fade-in p-12 text-center">
            <p className="text-sm font-medium text-[#1E293B]">No counseling requests yet</p>
            <p className="mt-1 text-xs text-slate-500">
              {isCounselor
                ? 'Private requests submitted by students will appear here.'
                : 'Use the form above to request a confidential session.'}
            </p>
          </div>
        ) : (
          <div className="anim-fade-in divide-y divide-slate-100">
            <div className="hidden grid-cols-12 gap-4 border-b border-slate-100 bg-slate-50/70 px-6 py-3 text-xs font-medium text-slate-500 md:grid">
              <div className="col-span-4">Date &amp; Slot</div>
              <div className="col-span-3">Reference Code</div>
              <div className="col-span-2">Status</div>
              <div className="col-span-3 text-right">{isCounselor ? 'Action' : 'Details'}</div>
            </div>

            {requests.map((req, index) => {
              const isExpanded = expandedId === req.id;
              const staggerClass = `stagger-${Math.min(index, 8)}`;

              return (
                <div key={req.id} className={`anim-stagger-rise ${staggerClass}`}>
                  <div
                    role="button"
                    tabIndex={0}
                    aria-expanded={isExpanded}
                    onClick={() => setExpandedId(isExpanded ? null : req.id)}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        setExpandedId(isExpanded ? null : req.id);
                      }
                    }}
                    className="grid cursor-pointer grid-cols-1 items-center gap-3 px-6 py-4 transition-colors hover:bg-slate-50/80 md:grid-cols-12 md:gap-4"
                  >
                    <div className="flex items-center gap-2.5 md:col-span-4">
                      <ChevronDown
                        aria-hidden="true"
                        className={`h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200 ${
                          isExpanded ? 'rotate-180 text-[#0B1329]' : 'rotate-0'
                        }`}
                      />
                      <span className="font-mono text-xs font-medium text-[#0B1329] tabular-nums">
                        {req.date} · {req.slotId}
                      </span>
                    </div>

                    <div
                      className="flex items-center gap-2 pl-6 md:col-span-3 md:pl-0"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <span className="font-mono text-xs font-semibold text-[#0B1329]">
                        {req.referenceCode ?? 'Pending issuance'}
                      </span>
                      {req.referenceCode && <CopyCodeButton value={req.referenceCode} size="sm" />}
                    </div>

                    <div className="pl-6 md:col-span-2 md:pl-0">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                          req.status === 'CONFIRMED' || req.status === 'CHECKED_IN'
                            ? 'border border-emerald-200/80 bg-emerald-50 text-emerald-700'
                            : req.status === 'PENDING_APPROVAL'
                              ? 'border border-amber-200/80 bg-amber-50 text-amber-800'
                              : 'border border-rose-200/80 bg-rose-50 text-rose-700'
                        }`}
                      >
                        {formatStatusLabel(req.status)}
                      </span>
                    </div>

                    <div
                      className="pl-6 md:col-span-3 md:pl-0 md:text-right"
                      onClick={(event) => event.stopPropagation()}
                    >
                      {isCounselor && req.status === 'PENDING_APPROVAL' ? (
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            disabled={actingId === req.id}
                            onClick={() => handleDecision(req.id, 'REJECT')}
                            className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1E293B] shadow-2xs transition-colors hover:border-rose-300 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-50"
                          >
                            Reject
                          </button>
                          <button
                            type="button"
                            disabled={actingId === req.id}
                            onClick={() => handleDecision(req.id, 'APPROVE')}
                            className="rounded-lg bg-gradient-to-r from-indigo-600 to-violet-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm shadow-indigo-600/20 transition-all hover:from-indigo-700 hover:to-violet-700 disabled:opacity-50"
                          >
                            Approve
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">
                          {isCounselor ? 'Processed' : isExpanded ? 'Hide details' : 'View details'}
                        </span>
                      )}
                    </div>
                  </div>

                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                      isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="border-t border-slate-100 bg-slate-50/70 px-6 py-4 text-xs md:pl-12">
                        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                          <div>
                            <dt className="font-medium text-slate-500">Request ID</dt>
                            <dd className="mt-1 break-all font-mono text-[#1E293B]">{req.id}</dd>
                          </div>
                          <div>
                            <dt className="font-medium text-slate-500">Requester UID</dt>
                            <dd className="mt-1 font-mono text-[#1E293B]">
                              {req.requesterUid.slice(0, 12)}...
                            </dd>
                          </div>
                          <div>
                            <dt className="font-medium text-slate-500">Privacy &amp; Visibility</dt>
                            <dd className="mt-1 text-slate-600">
                              Strictly private — excluded from public slot locks and staff accounts.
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
    </div>
  );
}
