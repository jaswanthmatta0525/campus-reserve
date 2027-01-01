import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CROCKFORD_ALPHABET,
  generateReferenceCode,
  getPrefixForFacility,
  isValidReferenceCodeFormat,
} from './codes';
import {
  normalizeStudentIds,
  resolveMinStudentIds,
  validateStudentIdsForFacility,
} from './studentIds';
import {
  buildSlotRangeId,
  calculateAuditoriumTotalFee,
  canRoleAccessCodeForCheckIn,
  canRoleCheckInBooking,
  canUserCancelBooking,
  checkAuditoriumRangeOverlap,
  expandSlotRangeToHourlyIds,
  formatCountdown,
  getDurationHoursFromSlotId,
  getEffectiveSlotStatus,
  getMaxContiguousAvailableHours,
  getRemainingSeconds,
  isDateInPast,
  isLockActive,
  makeSlotLockId,
  normalizeNameForComparison,
} from './bookingLogic';
import {
  assertValidStudentLoginShape,
  verifyStaffCredentials,
  verifyStudentNameMatches,
} from './rosterValidation';
import { SEED_STUDENTS, STAFF_ACCOUNTS } from '../constants/campus';
import type { StudentRecord } from '../types';

test('generateReferenceCode omits ambiguous characters 0, O, 1, I, L', () => {
  for (const banned of ['0', 'O', '1', 'I', 'L']) {
    assert.equal(CROCKFORD_ALPHABET.includes(banned), false);
  }
  for (const prefix of ['AUD', 'SPT', 'LIB', 'CNS'] as const) {
    const code = generateReferenceCode(prefix);
    assert.match(code, new RegExp(`^${prefix}-[23456789ABCDEFGHJKMNPQRSTVWXYZ]{4}$`));
    assert.equal(isValidReferenceCodeFormat(code), true);
  }
});

test('getPrefixForFacility maps auditorium, sports, library, and counseling accurately', () => {
  assert.equal(
    getPrefixForFacility({ id: 'main-auditorium', name: 'Main Auditorium', moduleType: 'AUDITORIUM' }),
    'AUD'
  );
  assert.equal(
    getPrefixForFacility({ id: 'badminton-court-1', name: 'Badminton Court 1', moduleType: 'LIBRARY_SPORTS' }),
    'SPT'
  );
  assert.equal(
    getPrefixForFacility({ id: 'study-room-a', name: 'Study Room A', moduleType: 'LIBRARY_SPORTS' }),
    'LIB'
  );
  assert.equal(
    getPrefixForFacility({ id: 'counseling-room', name: 'Counseling Room', moduleType: 'COUNSELING' }),
    'CNS'
  );
});

test('lazy expiry treats expired HELD locks as FREE and overwritable', () => {
  const now = 1_700_000_000_000;
  assert.equal(getEffectiveSlotStatus(null, now), 'FREE');
  assert.equal(getEffectiveSlotStatus({ status: 'HELD', holdExpiresAt: now - 1 }, now), 'FREE');
  assert.equal(getEffectiveSlotStatus({ status: 'HELD', holdExpiresAt: now }, now), 'FREE');
  assert.equal(isLockActive({ status: 'HELD', holdExpiresAt: now }, now), false);

  assert.equal(getEffectiveSlotStatus({ status: 'HELD', holdExpiresAt: now + 60_000 }, now), 'HELD');
  assert.equal(isLockActive({ status: 'HELD', holdExpiresAt: now + 60_000 }, now), true);

  assert.equal(getEffectiveSlotStatus({ status: 'CONFIRMED', holdExpiresAt: null }, now), 'CONFIRMED');
  assert.equal(isLockActive({ status: 'CONFIRMED', holdExpiresAt: null }, now), true);
});

test('countdown formatting computes remaining mm:ss safely', () => {
  const now = 1_000_000;
  assert.equal(getRemainingSeconds(now + 300_000, now), 300);
  assert.equal(formatCountdown(300), '05:00');
  assert.equal(formatCountdown(65), '01:05');
  assert.equal(formatCountdown(0), '00:00');
  assert.equal(getRemainingSeconds(now - 5000, now), 0);
});

test('exact 10-student roster and 3-staff roster definitions match requirements', () => {
  assert.equal(SEED_STUDENTS.length, 10);
  assert.equal(SEED_STUDENTS[0].studentId, '26CR010101');
  assert.equal(SEED_STUDENTS[0].name, 'Aarav Sharma');
  assert.equal(SEED_STUDENTS[9].studentId, '26CR010110');
  assert.equal(SEED_STUDENTS[9].name, 'Kavya Joshi');

  assert.equal(STAFF_ACCOUNTS.length, 3);
  assert.deepEqual(
    STAFF_ACCOUNTS.map((a) => [a.id, a.role]),
    [
      ['STF2601001', 'STAFF'],
      ['STF2601002', 'STAFF'],
      ['CNS2601001', 'COUNSELOR'],
    ]
  );
});

test('normalizeStudentIds trims, uppercases, deduplicates, and flags duplicates', () => {
  const parsed = normalizeStudentIds(' 26cr010101, 26CR010102 ,26cr010101\n26cr010103 ');
  assert.deepEqual(parsed.uniqueIds, ['26CR010101', '26CR010102', '26CR010103']);
  assert.deepEqual(parsed.duplicateIds, ['26CR010101']);
});

test('validateStudentIdsForFacility enforces 10-student roster, format, duplicates, existence, and min count', () => {
  const directory = new Map<string, StudentRecord | null>([
    ['26CR010101', { studentId: '26CR010101', name: 'Aarav Sharma', department: 'Campus Roster', isActive: true }],
    ['26CR010102', { studentId: '26CR010102', name: 'Diya Reddy', department: 'Campus Roster', isActive: true }],
    ['STU2027001', { studentId: 'STU2027001', name: 'Legacy Dummy', department: 'Old', isActive: true }],
    ['26CR999999', null],
  ]);

  const belowMin = validateStudentIdsForFacility(normalizeStudentIds('26CR010101'), 2, directory);
  assert.equal(belowMin.valid, false);
  assert.ok(belowMin.errors.some((e) => e.code === 'BELOW_MINIMUM'));

  const withDup = validateStudentIdsForFacility(normalizeStudentIds('26CR010101, 26CR010101, 26CR010102'), 2, directory);
  assert.equal(withDup.valid, false);
  assert.ok(withDup.errors.some((e) => e.code === 'DUPLICATE'));

  // Old legacy ID MUST be rejected even if still sitting in Firestore
  const withLegacy = validateStudentIdsForFacility(normalizeStudentIds('26CR010101, STU2027001'), 2, directory);
  assert.equal(withLegacy.valid, false);
  assert.ok(withLegacy.errors.some((e) => e.code === 'NOT_FOUND'));

  const withShort = validateStudentIdsForFacility(normalizeStudentIds('26CR010101, 12345'), 2, directory);
  assert.equal(withShort.valid, false);
  assert.ok(withShort.errors.some((e) => e.code === 'INVALID_FORMAT'));

  const withMissing = validateStudentIdsForFacility(normalizeStudentIds('26CR010101, 26CR999999'), 2, directory);
  assert.equal(withMissing.valid, false);
  assert.ok(withMissing.errors.some((e) => e.code === 'NOT_FOUND'));

  const valid = validateStudentIdsForFacility(normalizeStudentIds(' 26cr010101 , 26cr010102 '), 2, directory);
  assert.equal(valid.valid, true);
  assert.deepEqual(valid.errors, []);
});

test('strict Student and Staff/Counselor login validation rejects fake, legacy, or mismatched credentials', () => {
  const validShape = assertValidStudentLoginShape({ name: '  aarav   sharma ', studentId: ' 26cr010101 ' });
  assert.equal(validShape.cleanId, '26CR010101');
  assert.equal(validShape.cleanName, 'aarav sharma');
  assert.doesNotThrow(() => verifyStudentNameMatches(validShape.cleanName, 'Aarav Sharma', validShape.cleanId));
  assert.throws(() => verifyStudentNameMatches('Diya Reddy', 'Aarav Sharma', '26CR010101'));
  assert.throws(() => assertValidStudentLoginShape({ name: 'Aarav Mehta', studentId: 'STU2027001' }));
  assert.throws(() => assertValidStudentLoginShape({ name: 'Fake User', studentId: '999' }));

  const staff = verifyStaffCredentials({ staffId: ' stf2601001 ', password: 'staff@2601' });
  assert.equal(staff.name, 'Rajesh Kumar');
  assert.equal(staff.role, 'STAFF');

  const counselor = verifyStaffCredentials({ staffId: 'cns2601001', password: 'counsel@2601' });
  assert.equal(counselor.name, 'Dr. Sunita Desai');
  assert.equal(counselor.role, 'COUNSELOR');

  assert.throws(() => verifyStaffCredentials({ staffId: 'STF2601001', password: 'wrongpassword' }));
  assert.throws(() => verifyStaffCredentials({ staffId: 'STF9999999', password: 'staff@2601' }));
  assert.throws(() => verifyStaffCredentials({ staffId: '26CR010101', password: 'staff@2601' }));
});

test('resolveMinStudentIds supports Badminton (2), Cricket (5), Volleyball (6), Study Room (3)', () => {
  assert.equal(resolveMinStudentIds({ id: 'badminton-court-1', name: 'Badminton Court 1', minStudentIds: 0 }), 2);
  assert.equal(resolveMinStudentIds({ id: 'cricket-ground', name: 'Cricket Ground', minStudentIds: 0 }), 5);
  assert.equal(resolveMinStudentIds({ id: 'volleyball-court', name: 'Volleyball Court', minStudentIds: 0 }), 6);
  assert.equal(resolveMinStudentIds({ id: 'study-room-a', name: 'Study Room A', minStudentIds: 0 }), 3);
  assert.equal(resolveMinStudentIds({ id: 'custom-room', name: 'Custom', minStudentIds: 4 }), 4);
});

test('slotLock ID format and role-based check-in gating isolate counseling codes', () => {
  assert.equal(makeSlotLockId('main-auditorium', '2027-01-01', '10:00-11:00'), 'main-auditorium_2027-01-01_10:00-11:00');

  assert.equal(canRoleAccessCodeForCheckIn('STAFF', 'AUD-2345'), true);
  assert.equal(canRoleAccessCodeForCheckIn('STAFF', 'SPT-6789'), true);
  assert.equal(canRoleAccessCodeForCheckIn('STAFF', 'LIB-ABCD'), true);
  assert.equal(canRoleAccessCodeForCheckIn('STAFF', 'CNS-EFGH'), false);

  assert.equal(canRoleAccessCodeForCheckIn('COUNSELOR', 'CNS-EFGH'), true);
  assert.equal(canRoleAccessCodeForCheckIn('COUNSELOR', 'AUD-2345'), false);
  assert.equal(canRoleAccessCodeForCheckIn('COUNSELOR', 'SPT-6789'), false);
  assert.equal(canRoleAccessCodeForCheckIn('COUNSELOR', 'LIB-ABCD'), false);

  assert.equal(canRoleAccessCodeForCheckIn('STUDENT', 'AUD-2345'), false);
  assert.equal(canRoleAccessCodeForCheckIn('STUDENT', 'CNS-EFGH'), false);

  assert.equal(canRoleCheckInBooking('STAFF', { moduleType: 'COUNSELING', status: 'CONFIRMED' }), false);
  assert.equal(canRoleCheckInBooking('STAFF', { moduleType: 'AUDITORIUM', status: 'CONFIRMED' }), true);
  assert.equal(canRoleCheckInBooking('COUNSELOR', { moduleType: 'COUNSELING', status: 'CONFIRMED' }), true);
  assert.equal(canRoleCheckInBooking('COUNSELOR', { moduleType: 'LIBRARY_SPORTS', status: 'CONFIRMED' }), false);
});

test('multi-hour auditorium ranges expand hourly, compute dynamic fees, and respect active/expired locks', () => {
  assert.equal(buildSlotRangeId('10:00-11:00', 3), '10:00-13:00');
  assert.equal(buildSlotRangeId('09:00-10:00', 8), '09:00-17:00');
  assert.deepEqual(expandSlotRangeToHourlyIds('10:00-13:00'), [
    '10:00-11:00',
    '11:00-12:00',
    '12:00-13:00',
  ]);
  assert.equal(getDurationHoursFromSlotId('10:00-13:00'), 3);
  assert.equal(getDurationHoursFromSlotId('09:00-10:00'), 1);
  assert.equal(calculateAuditoriumTotalFee(1500, 4), 6000);

  const now = 1_700_000_000_000;
  const slots = ['09:00-10:00', '10:00-11:00', '11:00-12:00', '12:00-13:00'];
  const locksById = {
    'main-auditorium_2027-01-01_10:00-11:00': { status: 'HELD' as const, holdExpiresAt: now - 5000 },
    'main-auditorium_2027-01-01_11:00-12:00': { status: 'CONFIRMED' as const, holdExpiresAt: null },
  };
  assert.equal(
    getMaxContiguousAvailableHours({
      startSlotId: '09:00-10:00',
      allSlotIds: slots,
      facilityId: 'main-auditorium',
      date: '2027-01-01',
      locksById,
      nowMs: now,
    }),
    2
  );
});

test('normalizeNameForComparison trims and collapses whitespace case-insensitively', () => {
  assert.equal(normalizeNameForComparison('  Aarav   Sharma '), 'aarav sharma');
  assert.equal(normalizeNameForComparison('KAVYA JOSHI'), 'kavya joshi');
});

test('past-date blocking rejects yesterday and malformed dates while allowing today and future', () => {
  assert.equal(isDateInPast('2026-12-31', '2027-01-01'), true);
  assert.equal(isDateInPast('2027-01-01', '2027-01-01'), false);
  assert.equal(isDateInPast('2027-01-02', '2027-01-01'), false);
  assert.equal(isDateInPast('', '2027-01-01'), true);
  assert.equal(isDateInPast('invalid', '2027-01-01'), true);
});

test('cancellation eligibility only allows booking owner to cancel active non-checked-in bookings', () => {
  assert.equal(canUserCancelBooking('STUDENT', { requesterUid: 'u1', status: 'CONFIRMED' }, 'u1'), true);
  assert.equal(canUserCancelBooking('STUDENT', { requesterUid: 'u1', status: 'HELD' }, 'u1'), true);
  assert.equal(canUserCancelBooking('STUDENT', { requesterUid: 'u1', status: 'PENDING_APPROVAL' }, 'u1'), true);
  assert.equal(canUserCancelBooking('STUDENT', { requesterUid: 'u1', status: 'CHECKED_IN' }, 'u1'), false);
  assert.equal(canUserCancelBooking('STUDENT', { requesterUid: 'u1', status: 'EXPIRED' }, 'u1'), false);
  assert.equal(canUserCancelBooking('STUDENT', { requesterUid: 'u2', status: 'CONFIRMED' }, 'u1'), false);
  assert.equal(canUserCancelBooking('COUNSELOR', { requesterUid: 'u1', status: 'CONFIRMED' }, 'u1'), false);
});

test('overlapping Auditorium booking check blocks 10:00 for 3 hours when 11:00–14:00 is confirmed', () => {
  const allSlots = [
    '09:00-10:00',
    '10:00-11:00',
    '11:00-12:00',
    '12:00-13:00',
    '13:00-14:00',
    '14:00-15:00',
    '15:00-16:00',
    '16:00-17:00',
  ];
  const locksById = {
    'main-auditorium_2027-01-02_11:00-12:00': { status: 'CONFIRMED' as const, holdExpiresAt: null },
    'main-auditorium_2027-01-02_12:00-13:00': { status: 'CONFIRMED' as const, holdExpiresAt: null },
    'main-auditorium_2027-01-02_13:00-14:00': { status: 'CONFIRMED' as const, holdExpiresAt: null },
  };

  const overlap = checkAuditoriumRangeOverlap({
    startSlotId: '10:00-11:00',
    durationHours: 3,
    allSlotIds: allSlots,
    facilityId: 'main-auditorium',
    date: '2027-01-02',
    locksById,
  });
  assert.equal(overlap.hasConflict, true);
  assert.deepEqual(overlap.conflictingHourIds, ['11:00-12:00', '12:00-13:00']);

  const freeOneHour = checkAuditoriumRangeOverlap({
    startSlotId: '10:00-11:00',
    durationHours: 1,
    allSlotIds: allSlots,
    facilityId: 'main-auditorium',
    date: '2027-01-02',
    locksById,
  });
  assert.equal(freeOneHour.hasConflict, false);

  const freeAfternoon = checkAuditoriumRangeOverlap({
    startSlotId: '14:00-15:00',
    durationHours: 3,
    allSlotIds: allSlots,
    facilityId: 'main-auditorium',
    date: '2027-01-02',
    locksById,
  });
  assert.equal(freeAfternoon.hasConflict, false);

  const pastEndOfDay = checkAuditoriumRangeOverlap({
    startSlotId: '15:00-16:00',
    durationHours: 3,
    allSlotIds: allSlots,
    facilityId: 'main-auditorium',
    date: '2027-01-02',
    locksById,
  });
  assert.equal(pastEndOfDay.hasConflict, true);
  assert.equal(pastEndOfDay.exceedsSchedule, true);
});

