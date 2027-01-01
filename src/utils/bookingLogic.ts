import type { BookingRecord, SlotLockRecord, TimestampValue, UserRole } from '../types';
import { extractReferencePrefix } from './codes';

export type EffectiveSlotStatus = 'FREE' | 'HELD' | 'CONFIRMED';

export function timestampToMillis(value: TimestampValue): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (value instanceof Date) {
    return value.getTime();
  }
  if (typeof value === 'string') {
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (typeof value === 'object' && typeof value.toMillis === 'function') {
    return value.toMillis();
  }
  return null;
}

/**
 * Canonical slot lock document ID for Auditorium and Library/Sports ONLY.
 * Counseling MUST never create or reference slotLocks.
 */
export function makeSlotLockId(facilityId: string, date: string, slotId: string): string {
  return `${facilityId}_${date}_${slotId}`;
}

/**
 * Lazy expiry rule: a HELD lock whose holdExpiresAt <= nowMs is treated as FREE
 * and immediately overwritable by the slot grid and Firestore transaction.
 */
export function isLockActive(
  lock: Pick<SlotLockRecord, 'status' | 'holdExpiresAt'> | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!lock) {
    return false;
  }
  if (lock.status === 'CONFIRMED') {
    return true;
  }
  if (lock.status === 'HELD') {
    const expiresAtMs = timestampToMillis(lock.holdExpiresAt);
    return expiresAtMs !== null && expiresAtMs > nowMs;
  }
  return false;
}

export function getEffectiveSlotStatus(
  lock: Pick<SlotLockRecord, 'status' | 'holdExpiresAt'> | null | undefined,
  nowMs: number = Date.now()
): EffectiveSlotStatus {
  if (!lock) {
    return 'FREE';
  }
  if (lock.status === 'CONFIRMED') {
    return 'CONFIRMED';
  }
  if (lock.status === 'HELD') {
    const expiresAtMs = timestampToMillis(lock.holdExpiresAt);
    if (expiresAtMs !== null && expiresAtMs > nowMs) {
      return 'HELD';
    }
    return 'FREE';
  }
  return 'FREE';
}

export function getRemainingSeconds(holdExpiresAt: TimestampValue, nowMs: number = Date.now()): number {
  const expiresAtMs = timestampToMillis(holdExpiresAt);
  if (expiresAtMs === null) {
    return 0;
  }
  return Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000));
}

export function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const minutes = Math.floor(clamped / 60);
  const seconds = clamped % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

export function getTodayDateString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatCurrencyINR(amount: number): string {
  return `₹${amount.toLocaleString('en-IN')}`;
}

/**
 * Enforces strict check-in visibility isolation:
 * - STAFF may ONLY look up / check in AUD, SPT, and LIB codes. Entering CNS-* MUST behave as Booking Not Found.
 * - COUNSELOR may ONLY look up / check in CNS-* codes.
 * - STUDENT cannot perform check-in.
 */
export function canRoleAccessCodeForCheckIn(role: UserRole, referenceCode: string): boolean {
  const prefix = extractReferencePrefix(referenceCode);
  if (!prefix) {
    return false;
  }
  if (role === 'STAFF') {
    return prefix === 'AUD' || prefix === 'SPT' || prefix === 'LIB';
  }
  if (role === 'COUNSELOR') {
    return prefix === 'CNS';
  }
  return false;
}

export function canRoleCheckInBooking(
  role: UserRole,
  booking: Pick<BookingRecord, 'moduleType' | 'status'> | null
): boolean {
  if (!booking) {
    return false;
  }
  if (role === 'STAFF') {
    return booking.moduleType !== 'COUNSELING';
  }
  if (role === 'COUNSELOR') {
    return booking.moduleType === 'COUNSELING';
  }
  return false;
}

export function formatStatusLabel(status: string): string {
  switch (status) {
    case 'HELD':
      return 'Payment hold';
    case 'PENDING_APPROVAL':
      return 'Pending approval';
    case 'CONFIRMED':
      return 'Confirmed';
    case 'EXPIRED':
      return 'Expired';
    case 'REJECTED':
      return 'Rejected';
    case 'CHECKED_IN':
      return 'Checked in';
    default:
      return status;
  }
}

export function formatModuleLabel(moduleType: string): string {
  switch (moduleType) {
    case 'AUDITORIUM':
      return 'Auditorium';
    case 'LIBRARY_SPORTS':
      return 'Library & Sports';
    case 'COUNSELING':
      return 'Counseling';
    default:
      return moduleType;
  }
}

function parseHourFromTime(hhmm: string): number | null {
  const match = hhmm.trim().match(/^(\d{2}):(\d{2})$/);
  if (!match) return null;
  const hour = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hour) || minutes !== 0 || hour < 0 || hour > 24) {
    return null;
  }
  return hour;
}

/**
 * Expands a single or multi-hour slot range ID (e.g. "10:00-13:00")
 * into its underlying 1-hour lock slot IDs (["10:00-11:00", "11:00-12:00", "12:00-13:00"]).
 */
export function expandSlotRangeToHourlyIds(slotRangeId: string): string[] {
  const parts = slotRangeId.trim().split('-');
  if (parts.length !== 2) {
    return [slotRangeId];
  }
  const startHour = parseHourFromTime(parts[0]);
  const endHour = parseHourFromTime(parts[1]);
  if (startHour === null || endHour === null || endHour <= startHour) {
    return [slotRangeId];
  }
  const ids: string[] = [];
  for (let h = startHour; h < endHour; h++) {
    const from = `${String(h).padStart(2, '0')}:00`;
    const to = `${String(h + 1).padStart(2, '0')}:00`;
    ids.push(`${from}-${to}`);
  }
  return ids;
}

export function buildSlotRangeId(startSlotId: string, durationHours: number): string {
  const parts = startSlotId.trim().split('-');
  const startHour = parts.length === 2 ? parseHourFromTime(parts[0]) : null;
  if (startHour === null) {
    return startSlotId;
  }
  const safeDuration = Math.max(1, Math.min(8, Math.floor(durationHours)));
  const endHour = Math.min(24, startHour + safeDuration);
  return `${String(startHour).padStart(2, '0')}:00-${String(endHour).padStart(2, '0')}:00`;
}

export function getDurationHoursFromSlotId(slotRangeId: string): number {
  const parts = slotRangeId.trim().split('-');
  if (parts.length !== 2) return 1;
  const startHour = parseHourFromTime(parts[0]);
  const endHour = parseHourFromTime(parts[1]);
  if (startHour === null || endHour === null || endHour <= startHour) {
    return 1;
  }
  return endHour - startHour;
}

export function calculateAuditoriumTotalFee(hourlyRate: number, durationHours: number): number {
  const safeRate = Math.max(0, Number.isFinite(hourlyRate) ? hourlyRate : 0);
  const safeHours = Math.max(1, Math.min(8, Math.floor(durationHours)));
  return safeRate * safeHours;
}

export function getMaxContiguousAvailableHours(params: {
  startSlotId: string;
  allSlotIds: readonly string[];
  facilityId: string;
  date: string;
  locksById: Record<string, Pick<SlotLockRecord, 'status' | 'holdExpiresAt'> | undefined>;
  nowMs?: number;
}): number {
  const startIndex = params.allSlotIds.indexOf(params.startSlotId);
  if (startIndex < 0) return 0;
  const now = params.nowMs ?? Date.now();
  let count = 0;
  for (let i = startIndex; i < params.allSlotIds.length && count < 8; i++) {
    const lockId = makeSlotLockId(params.facilityId, params.date, params.allSlotIds[i]);
    if (getEffectiveSlotStatus(params.locksById[lockId], now) === 'FREE') {
      count += 1;
    } else {
      break;
    }
  }
  return count;
}

export function normalizeNameForComparison(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export function isDateInPast(dateStr: string, todayStr: string = getTodayDateString()): boolean {
  const clean = dateStr.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return true;
  }
  return clean < todayStr;
}

export function canUserCancelBooking(
  role: UserRole,
  booking: Pick<BookingRecord, 'requesterUid' | 'status'>,
  currentUid: string
): boolean {
  if (!booking || !currentUid) {
    return false;
  }
  if (role === 'COUNSELOR') {
    return false;
  }
  if (booking.requesterUid !== currentUid) {
    return false;
  }
  return (
    booking.status === 'HELD' ||
    booking.status === 'PENDING_APPROVAL' ||
    booking.status === 'CONFIRMED'
  );
}

export function checkAuditoriumRangeOverlap(params: {
  startSlotId: string;
  durationHours: number;
  allSlotIds: readonly string[];
  facilityId: string;
  date: string;
  locksById: Record<string, Pick<SlotLockRecord, 'status' | 'holdExpiresAt'> | undefined>;
  nowMs?: number;
}): {
  hasConflict: boolean;
  conflictingHourIds: string[];
  exceedsSchedule: boolean;
  slotRangeId: string;
} {
  const safeDuration = Math.max(1, Math.min(8, Math.floor(params.durationHours)));
  const slotRangeId = buildSlotRangeId(params.startSlotId, safeDuration);
  const requestedHours = expandSlotRangeToHourlyIds(slotRangeId);
  const now = params.nowMs ?? Date.now();
  const allowedSet = new Set(params.allSlotIds);
  const conflictingHourIds: string[] = [];
  let exceedsSchedule = false;

  for (const hourId of requestedHours) {
    if (!allowedSet.has(hourId)) {
      exceedsSchedule = true;
      continue;
    }
    const lockId = makeSlotLockId(params.facilityId, params.date, hourId);
    if (getEffectiveSlotStatus(params.locksById[lockId], now) !== 'FREE') {
      conflictingHourIds.push(hourId);
    }
  }

  return {
    hasConflict: exceedsSchedule || conflictingHourIds.length > 0,
    conflictingHourIds,
    exceedsSchedule,
    slotRangeId,
  };
}
